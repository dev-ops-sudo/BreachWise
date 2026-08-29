import { createFinding } from "@/lib/scanner/findings";
import type { PageSnapshot, SecurityFinding } from "@/lib/scanner/types";

const TEST_ORIGIN = "https://breachwise.invalid";

export function checkCors(page: PageSnapshot): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  const allowOrigin = page.headers.get("access-control-allow-origin");
  const allowCredentials = page.headers.get("access-control-allow-credentials")?.toLowerCase();

  if (allowOrigin === TEST_ORIGIN && allowCredentials === "true") {
    findings.push(
      createFinding({
        ruleId: "BW-CORS-001",
        title: "Untrusted origins may receive credentialed responses",
        description:
          "The server reflected an unrelated Origin value while allowing browser credentials.",
        severity: "high",
        confidence: "high",
        category: "Cross-origin policy",
        affectedUrl: page.finalUrl,
        evidence: `Access-Control-Allow-Origin: ${allowOrigin}; Access-Control-Allow-Credentials: true`,
        impact:
          "A malicious website may be able to make authenticated cross-origin requests and read sensitive responses in a victim's browser.",
        remediation:
          "Use an exact allowlist of trusted origins. Never reflect arbitrary Origin values when credentials are enabled.",
        validation:
          "Send a request with an unrelated Origin and confirm it is not returned in Access-Control-Allow-Origin.",
        owaspCategory: "A01:2025 Broken Access Control",
        cwe: "CWE-942",
      })
    );
  } else if (allowOrigin === "*" && allowCredentials === "true") {
    findings.push(
      createFinding({
        ruleId: "BW-CORS-002",
        title: "Wildcard CORS is combined with credentials",
        description:
          "The response combines a wildcard allowed origin with credential support.",
        severity: "medium",
        confidence: "high",
        category: "Cross-origin policy",
        affectedUrl: page.finalUrl,
        evidence: "Access-Control-Allow-Origin: *; Access-Control-Allow-Credentials: true",
        impact:
          "Browsers reject this combination for credentialed reads, but the conflicting policy can hide an incorrect cross-origin trust design.",
        remediation:
          "Replace the wildcard with an exact allowlist and return credentials only for explicitly trusted origins.",
        validation: "Confirm untrusted origins receive no credentialed CORS permission.",
        owaspCategory: "A01:2025 Broken Access Control",
        cwe: "CWE-942",
      })
    );
  } else if (allowOrigin === "*") {
    findings.push(
      createFinding({
        ruleId: "BW-CORS-003",
        title: "Resource is readable from any origin",
        description:
          "The endpoint returns Access-Control-Allow-Origin: *. This may be intentional for public resources.",
        severity: "info",
        confidence: "high",
        category: "Cross-origin policy",
        affectedUrl: page.finalUrl,
        evidence: "Access-Control-Allow-Origin: *",
        impact:
          "Any website can read non-credentialed responses. This becomes a concern if the response contains data assumed to be origin-restricted.",
        remediation:
          "Confirm the resource is intentionally public. Otherwise replace the wildcard with an exact origin allowlist.",
        validation: "Review the endpoint data classification and test with an unrelated Origin.",
        owaspCategory: "A01:2025 Broken Access Control",
        cwe: "CWE-942",
      })
    );
  }

  return findings;
}

export { TEST_ORIGIN };
