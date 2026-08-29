import { createFinding } from "@/lib/scanner/findings";
import type { PageSnapshot, SecurityFinding } from "@/lib/scanner/types";

export function checkSecurityHeaders(page: PageSnapshot): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  const { headers } = page;
  const url = page.finalUrl;
  const csp = headers.get("content-security-policy");

  if (!csp) {
    findings.push(
      createFinding({
        ruleId: "BW-HDR-001",
        title: "Content Security Policy is missing",
        description:
          "The response does not define a Content-Security-Policy header to restrict which resources the browser may load.",
        severity: "medium",
        confidence: "high",
        category: "Security headers",
        affectedUrl: url,
        evidence: "Content-Security-Policy response header was not present.",
        impact:
          "If an injection weakness exists elsewhere, the browser has fewer restrictions limiting malicious scripts or untrusted content.",
        remediation:
          "Define a restrictive Content-Security-Policy at the web server or framework layer. Begin with default-src 'self' and explicitly allow only required sources.",
        validation:
          "Request the page again and confirm that the Content-Security-Policy header is present and does not rely on broad wildcards.",
        owaspCategory: "A02:2025 Security Misconfiguration",
        cwe: "CWE-693",
        references: ["https://developer.mozilla.org/docs/Web/HTTP/CSP"],
      })
    );
  } else {
    const weakCsp = /(?:default-src|script-src)[^;]*(?:\*|unsafe-eval)/i.test(csp);
    if (weakCsp) {
      findings.push(
        createFinding({
          ruleId: "BW-HDR-002",
          title: "Content Security Policy contains broad directives",
          description:
            "A CSP is present, but wildcard or unsafe-eval directives reduce the protection it provides.",
          severity: "medium",
          confidence: "medium",
          category: "Security headers",
          affectedUrl: url,
          evidence: `Observed CSP: ${csp.slice(0, 320)}`,
          impact:
            "Broad script permissions can make client-side injection weaknesses easier to abuse.",
          remediation:
            "Remove wildcard and unsafe-eval allowances where possible. Prefer nonces or hashes for scripts and explicitly list required origins.",
          validation:
            "Re-test the application after tightening CSP and confirm all required application functionality still works.",
          owaspCategory: "A02:2025 Security Misconfiguration",
          cwe: "CWE-693",
        })
      );
    }
  }

  if (page.finalUrl.startsWith("https://") && !headers.has("strict-transport-security")) {
    findings.push(
      createFinding({
        ruleId: "BW-HDR-003",
        title: "HTTP Strict Transport Security is missing",
        description:
          "The HTTPS response does not instruct supporting browsers to use HTTPS for future connections.",
        severity: "medium",
        confidence: "high",
        category: "Transport",
        affectedUrl: url,
        evidence: "Strict-Transport-Security response header was not present.",
        impact:
          "A visitor who follows an HTTP link may be more exposed to connection downgrade or interception on an untrusted network.",
        remediation:
          "After confirming the entire site works over HTTPS, add Strict-Transport-Security with an appropriate max-age. Add includeSubDomains only when every subdomain supports HTTPS.",
        validation:
          "Confirm an HTTPS response includes Strict-Transport-Security and that HTTP requests redirect directly to HTTPS.",
        owaspCategory: "A04:2025 Cryptographic Failures",
        cwe: "CWE-319",
      })
    );
  }

  const frameOptions = headers.get("x-frame-options");
  const hasFrameAncestors = Boolean(csp && /(?:^|;)\s*frame-ancestors\s+/i.test(csp));
  if (!frameOptions && !hasFrameAncestors) {
    findings.push(
      createFinding({
        ruleId: "BW-HDR-004",
        title: "Clickjacking protection was not detected",
        description:
          "Neither X-Frame-Options nor the CSP frame-ancestors directive was detected.",
        severity: "medium",
        confidence: "high",
        category: "Security headers",
        affectedUrl: url,
        evidence: "X-Frame-Options and CSP frame-ancestors were both absent.",
        impact:
          "Another website may be able to embed the page in a frame and visually trick a user into clicking unintended controls.",
        remediation:
          "Prefer a Content-Security-Policy frame-ancestors directive. Use 'none' when framing is unnecessary or list only trusted parent origins.",
        validation:
          "Confirm the page can no longer be framed by an unrelated origin and that the chosen framing policy is returned in HTTP headers.",
        owaspCategory: "A02:2025 Security Misconfiguration",
        cwe: "CWE-1021",
      })
    );
  }

  if (headers.get("x-content-type-options")?.toLowerCase() !== "nosniff") {
    findings.push(
      createFinding({
        ruleId: "BW-HDR-005",
        title: "MIME sniffing protection is missing",
        description: "The response does not include X-Content-Type-Options: nosniff.",
        severity: "low",
        confidence: "high",
        category: "Security headers",
        affectedUrl: url,
        evidence: `X-Content-Type-Options value: ${headers.get("x-content-type-options") ?? "not present"}`,
        impact:
          "Some browsers may interpret a resource as a different content type than the server declared.",
        remediation: "Return X-Content-Type-Options: nosniff for application responses.",
        validation: "Request the page and confirm X-Content-Type-Options is exactly nosniff.",
        owaspCategory: "A02:2025 Security Misconfiguration",
        cwe: "CWE-16",
      })
    );
  }

  if (!headers.has("referrer-policy")) {
    findings.push(
      createFinding({
        ruleId: "BW-HDR-006",
        title: "Referrer Policy is not explicitly configured",
        description:
          "The application relies on the browser default for information included in outbound Referer headers.",
        severity: "low",
        confidence: "high",
        category: "Security headers",
        affectedUrl: url,
        evidence: "Referrer-Policy response header was not present.",
        impact:
          "URL paths or parameters may be shared with another origin when a user follows an external link.",
        remediation:
          "Set an explicit policy such as strict-origin-when-cross-origin or a stricter value appropriate for the application.",
        validation: "Confirm the response includes the intended Referrer-Policy value.",
        owaspCategory: "A02:2025 Security Misconfiguration",
        cwe: "CWE-200",
      })
    );
  }

  if (!headers.has("permissions-policy")) {
    findings.push(
      createFinding({
        ruleId: "BW-HDR-007",
        title: "Browser feature permissions are not restricted",
        description:
          "No Permissions-Policy header was detected to restrict access to browser capabilities.",
        severity: "info",
        confidence: "high",
        category: "Security headers",
        affectedUrl: url,
        evidence: "Permissions-Policy response header was not present.",
        impact:
          "Embedded or future content may receive browser capabilities that the application does not require.",
        remediation:
          "Define a Permissions-Policy that disables unused capabilities such as camera, microphone and geolocation.",
        validation: "Confirm the response contains a Permissions-Policy matching required features.",
        owaspCategory: "A02:2025 Security Misconfiguration",
        cwe: "CWE-16",
      })
    );
  }

  for (const header of ["server", "x-powered-by"]) {
    const value = headers.get(header);
    if (value) {
      findings.push(
        createFinding({
          ruleId: `BW-DISC-${header === "server" ? "001" : "002"}`,
          title: `${header} technology information is exposed`,
          description:
            "The response exposes implementation information that is not required by normal visitors.",
          severity: "low",
          confidence: "high",
          category: "Information disclosure",
          affectedUrl: url,
          evidence: `${header}: ${value.slice(0, 160)}`,
          impact:
            "Technology disclosure can help an attacker narrow reconnaissance toward framework- or server-specific weaknesses.",
          remediation:
            `Remove or generalize the ${header} response header at the application, reverse proxy or hosting layer.`,
          validation: `Confirm the ${header} header is no longer returned to unauthenticated clients.`,
          owaspCategory: "A02:2025 Security Misconfiguration",
          cwe: "CWE-200",
        })
      );
    }
  }

  return findings;
}
