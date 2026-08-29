import * as cheerio from "cheerio";
import { createFinding } from "@/lib/scanner/findings";
import type { PageSnapshot, SecurityFinding } from "@/lib/scanner/types";

function shortEvidence(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 260);
}

const nonHtmlExtension = /\.(?:7z|avi|avif|css|csv|docx?|gif|gz|ico|jpe?g|js|json|map|mov|mp3|mp4|pdf|png|pptx?|rar|svg|tar|txt|webm|webp|xlsx?|xml|zip)$/i;
const actionPath = /(?:^|\/)(?:delete|destroy|logout|log-out|remove|revoke|signout|sign-out|unsubscribe)(?:\/|$)/i;

export function extractSameOriginLinks(page: PageSnapshot, allowedOrigin: string): URL[] {
  if (!page.body || !page.contentType.includes("html")) return [];

  const $ = cheerio.load(page.body);
  const links = new Map<string, URL>();

  $("a[href]").each((_, element) => {
    const href = $(element).attr("href");
    if (!href || href.startsWith("#")) return;

    try {
      const resolved = new URL(href, page.finalUrl);
      if (
        new Set(["http:", "https:"]).has(resolved.protocol) &&
        resolved.origin === allowedOrigin &&
        !resolved.username &&
        !resolved.password &&
        !resolved.search &&
        !nonHtmlExtension.test(resolved.pathname) &&
        !actionPath.test(resolved.pathname)
      ) {
        resolved.hash = "";
        links.set(resolved.toString(), resolved);
      }
    } catch {
      // Ignore malformed links discovered in page markup.
    }
  });

  return [...links.values()];
}

export function checkHtmlContent(page: PageSnapshot): SecurityFinding[] {
  if (!page.body || !page.contentType.includes("html")) return [];

  const findings: SecurityFinding[] = [];
  const $ = cheerio.load(page.body);

  const insecureResources: string[] = [];
  $("[src], [href], form[action]").each((_, element) => {
    for (const attribute of ["src", "href", "action"]) {
      const value = $(element).attr(attribute);
      if (value?.trim().toLowerCase().startsWith("http://")) {
        insecureResources.push(`${element.tagName}[${attribute}=${shortEvidence(value)}]`);
      }
    }
  });

  if (page.finalUrl.startsWith("https://") && insecureResources.length) {
    findings.push(
      createFinding({
        ruleId: "BW-CONTENT-001",
        title: "HTTPS page references insecure HTTP resources",
        description:
          "The page includes resource or navigation references using unencrypted HTTP.",
        severity: "medium",
        confidence: "high",
        category: "Content",
        affectedUrl: page.finalUrl,
        evidence: insecureResources.slice(0, 4).join("; "),
        impact:
          "Browsers may block the resource, or an untrusted network may alter content loaded without HTTPS.",
        remediation:
          "Serve every referenced resource over HTTPS and replace hard-coded http:// addresses with verified HTTPS URLs.",
        validation: "Reload the page and confirm no HTTP requests or references remain.",
        owaspCategory: "A04:2025 Cryptographic Failures",
        cwe: "CWE-319",
      })
    );
  }

  const insecurePasswordForms: string[] = [];
  $("form").each((_, form) => {
    const hasPassword = $(form).find('input[type="password"]').length > 0;
    if (!hasPassword) return;

    const action = $(form).attr("action") || page.finalUrl;
    try {
      const resolved = new URL(action, page.finalUrl);
      if (resolved.protocol !== "https:") insecurePasswordForms.push(shortEvidence(action));
    } catch {
      insecurePasswordForms.push(shortEvidence(action));
    }
  });

  if (insecurePasswordForms.length) {
    findings.push(
      createFinding({
        ruleId: "BW-CONTENT-002",
        title: "Password form may submit without HTTPS",
        description: "A form containing a password field resolves to a non-HTTPS destination.",
        severity: "high",
        confidence: "high",
        category: "Transport",
        affectedUrl: page.finalUrl,
        evidence: `Observed form action: ${insecurePasswordForms[0]}`,
        impact: "Credentials submitted over HTTP can be observed or modified in transit.",
        remediation:
          "Serve the page and form destination exclusively over HTTPS, then enable HSTS after verifying all routes.",
        validation: "Submit only test credentials and confirm every request remains on HTTPS.",
        owaspCategory: "A04:2025 Cryptographic Failures",
        cwe: "CWE-319",
      })
    );
  }

  const sourceMaps = new Set<string>();
  $('script[src$=".map"], link[href$=".map"]').each((_, element) => {
    const path = $(element).attr("src") || $(element).attr("href");
    if (path) sourceMaps.add(path);
  });
  for (const match of page.body.matchAll(/sourceMappingURL\s*=\s*([^\s"'<>]+)/gi)) {
    sourceMaps.add(match[1]);
  }

  if (sourceMaps.size) {
    findings.push(
      createFinding({
        ruleId: "BW-DISC-003",
        title: "Client source-map references were exposed",
        description:
          "The page references source maps that may reveal readable client source code and original file paths.",
        severity: "low",
        confidence: "medium",
        category: "Information disclosure",
        affectedUrl: page.finalUrl,
        evidence: [...sourceMaps].slice(0, 3).map(shortEvidence).join(", "),
        impact:
          "Source maps can simplify reconnaissance and reveal implementation details that were not intended for production visitors.",
        remediation:
          "Disable public production source maps or upload them only to a private error-monitoring service.",
        validation: "Confirm production pages and scripts no longer publicly reference source-map files.",
        owaspCategory: "A02:2025 Security Misconfiguration",
        cwe: "CWE-200",
      })
    );
  }

  return findings;
}
