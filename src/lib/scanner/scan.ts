import { randomUUID } from "node:crypto";
import { checkCookies } from "@/lib/scanner/checks/cookies";
import { checkCors, TEST_ORIGIN } from "@/lib/scanner/checks/cors";
import { checkSecurityHeaders } from "@/lib/scanner/checks/headers";
import { checkHtmlContent, extractSameOriginLinks } from "@/lib/scanner/checks/html";
import { checkTls } from "@/lib/scanner/checks/tls";
import { createFinding, deduplicateFindings } from "@/lib/scanner/findings";
import {
  calculatePostureScore,
  scoreGrade,
  summarizeFindings,
} from "@/lib/scanner/scoring";
import {
  normalizeTargetInput,
  safeFetchPage,
  validateTarget,
} from "@/lib/scanner/target-policy";
import type {
  PageSnapshot,
  ScanOptions,
  ScanReport,
  ScannedPage,
  SecurityFinding,
} from "@/lib/scanner/types";

const DEFAULT_MAX_PAGES = 8;
const MAX_MAX_PAGES = 12;

const checksPerformed = [
  "HTTPS and TLS certificate",
  "Content Security Policy",
  "HTTP Strict Transport Security",
  "Clickjacking protection",
  "MIME sniffing protection",
  "Referrer and browser permissions policy",
  "Cookie security attributes",
  "Cross-origin resource sharing",
  "Mixed content and insecure forms",
  "Technology and source-map disclosure",
  "Security contact file",
];

function pageRecord(page: PageSnapshot): ScannedPage {
  return {
    url: page.finalUrl,
    status: page.status,
    contentType: page.contentType,
  };
}

async function checkSecurityContact(
  origin: URL,
  originalHostname: string,
  timeoutMs: number,
  maxResponseBytes: number
): Promise<SecurityFinding[]> {
  const securityTxtUrl = new URL("/.well-known/security.txt", origin.origin);

  try {
    const response = await safeFetchPage(securityTxtUrl, {
      originalHostname,
      timeoutMs,
      maxResponseBytes: Math.min(maxResponseBytes, 100_000),
    });

    if (response.status >= 200 && response.status < 300 && /contact\s*:/i.test(response.body)) {
      return [];
    }

    return [
      createFinding({
        ruleId: "BW-OPS-001",
        title: "No valid security contact file was detected",
        description:
          "The standard /.well-known/security.txt location did not return a successful file containing a Contact field.",
        severity: "info",
        confidence: "high",
        category: "Security operations",
        affectedUrl: securityTxtUrl.toString(),
        evidence: `HTTP ${response.status}; Contact field ${/contact\s*:/i.test(response.body) ? "present" : "not found"}`,
        impact:
          "Security researchers may have difficulty finding an approved channel for responsible vulnerability reports.",
        remediation:
          "Publish /.well-known/security.txt with a monitored Contact value and an expiration date.",
        validation: "Request the standard path and confirm a valid Contact field is returned.",
        owaspCategory: "A09:2025 Security Logging and Alerting Failures",
        cwe: "CWE-1059",
        references: ["https://www.rfc-editor.org/rfc/rfc9116"],
      }),
    ];
  } catch {
    return [
      createFinding({
        ruleId: "BW-OPS-001",
        title: "No security contact file could be verified",
        description: "BreachWise could not verify the standard security.txt location.",
        severity: "info",
        confidence: "medium",
        category: "Security operations",
        affectedUrl: securityTxtUrl.toString(),
        evidence: "The security.txt request did not complete successfully.",
        impact:
          "Security researchers may have difficulty finding an approved reporting channel.",
        remediation: "Publish and maintain /.well-known/security.txt.",
        validation: "Request the standard path and confirm a valid Contact field is returned.",
        owaspCategory: "A09:2025 Security Logging and Alerting Failures",
        cwe: "CWE-1059",
      }),
    ];
  }
}

async function crawlPages(
  rootPage: PageSnapshot,
  maxPages: number,
  timeoutMs: number,
  maxResponseBytes: number
): Promise<{ pages: ScannedPage[]; findings: SecurityFinding[] }> {
  const rootUrl = new URL(rootPage.finalUrl);
  const hostname = rootUrl.hostname;
  const allowedOrigin = rootUrl.origin;
  const visited = new Set<string>([rootPage.finalUrl]);
  const queued = new Set<string>();
  const queue = extractSameOriginLinks(rootPage, allowedOrigin);
  queue.forEach((url) => queued.add(url.toString()));

  const pages: ScannedPage[] = [pageRecord(rootPage)];
  const findings: SecurityFinding[] = checkHtmlContent(rootPage);

  while (queue.length && pages.length < maxPages) {
    const next = queue.shift();
    if (!next) break;

    const normalized = next.toString();
    queued.delete(normalized);
    if (visited.has(normalized)) continue;
    visited.add(normalized);

    try {
      const page = await safeFetchPage(next, {
        originalHostname: hostname,
        timeoutMs,
        maxResponseBytes,
      });
      pages.push(pageRecord(page));
      findings.push(...checkHtmlContent(page));

      for (const link of extractSameOriginLinks(page, allowedOrigin)) {
        const key = link.toString();
        if (!visited.has(key) && !queued.has(key) && queue.length < maxPages * 4) {
          queued.add(key);
          queue.push(link);
        }
      }
    } catch {
      // A secondary page should not make the complete defensive scan fail.
    }
  }

  return { pages, findings };
}

export async function scanWebsite(input: string, options: ScanOptions = {}): Promise<ScanReport> {
  const startedAt = new Date();
  const target = normalizeTargetInput(input);
  const originalHostname = target.hostname;
  const maxPages = Math.max(
    1,
    Math.min(options.maxPages ?? DEFAULT_MAX_PAGES, MAX_MAX_PAGES)
  );
  const timeoutMs = options.requestTimeoutMs ?? 5_000;
  const maxResponseBytes = options.maxResponseBytes ?? 1_000_000;

  await validateTarget(target);
  const rootPage = await safeFetchPage(target, {
    originalHostname,
    timeoutMs,
    maxResponseBytes,
  });

  const finalTarget = new URL(rootPage.finalUrl);
  const findings: SecurityFinding[] = [];
  findings.push(...checkSecurityHeaders(rootPage));
  findings.push(...checkCookies(rootPage));

  if (rootPage.status >= 400) {
    findings.push(
      createFinding({
        ruleId: "BW-HTTP-001",
        title: "Target returned an unsuccessful HTTP status",
        description: "The starting page did not return a successful response.",
        severity: rootPage.status >= 500 ? "medium" : "low",
        confidence: "high",
        category: "Security operations",
        affectedUrl: rootPage.finalUrl,
        evidence: `HTTP status ${rootPage.status}`,
        impact:
          "Security coverage is reduced because the scanner could not observe the normal application entry page.",
        remediation: "Confirm the public URL is correct and the application is available before re-scanning.",
        validation: "Request the page and confirm a successful HTTP status.",
        owaspCategory: "A10:2025 Mishandling of Exceptional Conditions",
        cwe: "CWE-755",
      })
    );
  }

  const [tlsFindings, corsPage, securityContact, crawl] = await Promise.all([
    checkTls(finalTarget, timeoutMs, originalHostname),
    safeFetchPage(finalTarget, {
      originalHostname,
      timeoutMs,
      maxResponseBytes,
      headers: { Origin: TEST_ORIGIN },
    }).catch(() => null),
    checkSecurityContact(finalTarget, originalHostname, timeoutMs, maxResponseBytes),
    crawlPages(rootPage, maxPages, timeoutMs, maxResponseBytes),
  ]);

  findings.push(...tlsFindings, ...securityContact, ...crawl.findings);
  if (corsPage) findings.push(...checkCors(corsPage));

  const finalFindings = deduplicateFindings(findings);
  const score = calculatePostureScore(finalFindings);
  const completedAt = new Date();

  return {
    id: randomUUID(),
    targetUrl: target.toString(),
    finalUrl: rootPage.finalUrl,
    hostname: finalTarget.hostname,
    startedAt: startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    durationMs: completedAt.getTime() - startedAt.getTime(),
    score,
    grade: scoreGrade(score),
    summary: summarizeFindings(finalFindings),
    findings: finalFindings,
    pages: crawl.pages,
    checksPerformed,
    limitations: [
      "This is a non-destructive, unauthenticated passive assessment.",
      `Coverage was limited to ${maxPages} same-host HTML pages and standard browser-facing controls.`,
      "No forms were submitted and no SQL injection, XSS, brute-force or exploit payloads were sent.",
      "Query-string, download and potentially state-changing links were intentionally excluded from crawling.",
      "A clean report is not a guarantee that the application is free of vulnerabilities.",
    ],
  };
}
