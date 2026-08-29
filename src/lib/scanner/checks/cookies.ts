import { createFinding } from "@/lib/scanner/findings";
import type { PageSnapshot, SecurityFinding } from "@/lib/scanner/types";

function getSetCookieHeaders(headers: Headers): string[] {
  const extended = headers as Headers & { getSetCookie?: () => string[] };
  const individual = extended.getSetCookie?.();
  if (individual?.length) return individual;

  const combined = headers.get("set-cookie");
  return combined ? [combined] : [];
}

export function checkCookies(page: PageSnapshot): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  const cookies = getSetCookieHeaders(page.headers);

  for (const rawCookie of cookies) {
    const [nameValue] = rawCookie.split(";", 1);
    const cookieName = nameValue.split("=", 1)[0]?.trim() || "unnamed cookie";
    const attributes = rawCookie.toLowerCase();
    const safeEvidence = `Cookie ${cookieName} attributes: ${rawCookie
      .split(";")
      .slice(1)
      .map((part) => part.trim().split("=")[0])
      .filter(Boolean)
      .join(", ") || "none"}`;

    if (page.finalUrl.startsWith("https://") && !attributes.includes("; secure")) {
      findings.push(
        createFinding({
          ruleId: "BW-COOKIE-001",
          title: `Cookie ${cookieName} is missing the Secure flag`,
          description: "A cookie set over HTTPS was not marked Secure.",
          severity: "medium",
          confidence: "high",
          category: "Cookies",
          affectedUrl: page.finalUrl,
          evidence: safeEvidence,
          impact:
            "The browser may send the cookie over an unencrypted HTTP connection if such a path becomes available.",
          remediation: `Set the Secure attribute when creating ${cookieName}.`,
          validation: "Inspect the Set-Cookie response and confirm the Secure attribute is present.",
          owaspCategory: "A04:2025 Cryptographic Failures",
          cwe: "CWE-614",
        })
      );
    }

    if (!attributes.includes("; httponly")) {
      findings.push(
        createFinding({
          ruleId: "BW-COOKIE-002",
          title: `Cookie ${cookieName} is accessible to JavaScript`,
          description:
            "The cookie does not include HttpOnly. This is especially important for session or authentication cookies.",
          severity: "medium",
          confidence: "medium",
          category: "Cookies",
          affectedUrl: page.finalUrl,
          evidence: safeEvidence,
          impact:
            "If client-side script injection occurs, JavaScript may be able to read this cookie.",
          remediation:
            `Add HttpOnly to ${cookieName} unless application JavaScript has a documented requirement to read it.`,
          validation: "Inspect the Set-Cookie response and confirm the HttpOnly attribute is present.",
          owaspCategory: "A07:2025 Authentication Failures",
          cwe: "CWE-1004",
        })
      );
    }

    const sameSiteMatch = attributes.match(/;\s*samesite\s*=\s*(strict|lax|none)/i);
    if (!sameSiteMatch) {
      findings.push(
        createFinding({
          ruleId: "BW-COOKIE-003",
          title: `Cookie ${cookieName} has no explicit SameSite policy`,
          description: "The cookie relies on browser defaults for cross-site requests.",
          severity: "low",
          confidence: "medium",
          category: "Cookies",
          affectedUrl: page.finalUrl,
          evidence: safeEvidence,
          impact:
            "The cookie may be included in cross-site navigation or requests more broadly than intended.",
          remediation:
            `Set SameSite=Lax or SameSite=Strict for ${cookieName}. Use None only when cross-site behavior is required and pair it with Secure.`,
          validation: "Inspect Set-Cookie and confirm the intended SameSite attribute is present.",
          owaspCategory: "A01:2025 Broken Access Control",
          cwe: "CWE-1275",
        })
      );
    } else if (sameSiteMatch[1].toLowerCase() === "none" && !attributes.includes("; secure")) {
      findings.push(
        createFinding({
          ruleId: "BW-COOKIE-004",
          title: `Cookie ${cookieName} uses SameSite=None without Secure`,
          description: "Cross-site cookies using SameSite=None should also be restricted to HTTPS.",
          severity: "high",
          confidence: "high",
          category: "Cookies",
          affectedUrl: page.finalUrl,
          evidence: safeEvidence,
          impact: "The cookie configuration may permit unintended cross-site and unencrypted exposure.",
          remediation: `Add Secure to ${cookieName} or choose a stricter SameSite value.`,
          validation: "Confirm SameSite=None cookies also include Secure.",
          owaspCategory: "A07:2025 Authentication Failures",
          cwe: "CWE-614",
        })
      );
    }
  }

  return findings;
}
