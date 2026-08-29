import tls from "node:tls";
import { createFinding } from "@/lib/scanner/findings";
import { validateTarget } from "@/lib/scanner/target-policy";
import type { SecurityFinding } from "@/lib/scanner/types";

interface TlsSnapshot {
  authorized: boolean;
  authorizationError?: string;
  protocol?: string | null;
  validFrom?: string;
  validTo?: string;
  issuer?: string;
}

async function inspectTls(
  hostname: string,
  address: string,
  port: number,
  timeoutMs: number
): Promise<TlsSnapshot> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host: address,
      port,
      servername: hostname,
      rejectUnauthorized: false,
    });

    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new Error("TLS handshake timed out"));
    }, timeoutMs);

    socket.once("secureConnect", () => {
      clearTimeout(timeout);
      const certificate = socket.getPeerCertificate();
      const authorizationError = socket.authorizationError instanceof Error
        ? socket.authorizationError.message
        : socket.authorizationError
          ? String(socket.authorizationError)
          : undefined;
      const issuerValue = certificate.issuer?.O || certificate.issuer?.CN;
      const result: TlsSnapshot = {
        authorized: socket.authorized,
        authorizationError,
        protocol: socket.getProtocol(),
        validFrom: certificate.valid_from,
        validTo: certificate.valid_to,
        issuer: Array.isArray(issuerValue) ? issuerValue.join(", ") : issuerValue,
      };
      socket.end();
      resolve(result);
    });

    socket.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });
}

export async function checkTls(
  target: URL,
  timeoutMs = 8_000,
  originalHostname = target.hostname
): Promise<SecurityFinding[]> {
  if (target.protocol !== "https:") {
    return [
      createFinding({
        ruleId: "BW-TLS-001",
        title: "Website is not using HTTPS",
        description: "The requested website uses unencrypted HTTP.",
        severity: "high",
        confidence: "high",
        category: "Transport",
        affectedUrl: target.toString(),
        evidence: `Observed protocol: ${target.protocol}`,
        impact: "Network intermediaries may be able to observe or modify traffic.",
        remediation:
          "Install a trusted TLS certificate, redirect HTTP to HTTPS and update every internal resource URL.",
        validation: "Confirm the entire website is available through HTTPS with no certificate warning.",
        owaspCategory: "A04:2025 Cryptographic Failures",
        cwe: "CWE-319",
      }),
    ];
  }

  let snapshot: TlsSnapshot;
  try {
    const resolvedAddresses = await validateTarget(target, originalHostname);
    const resolved =
      resolvedAddresses.find(({ family }) => family === 4) ?? resolvedAddresses[0];
    snapshot = await inspectTls(
      target.hostname,
      resolved.address,
      Number(target.port || 443),
      timeoutMs
    );
  } catch (error) {
    return [
      createFinding({
        ruleId: "BW-TLS-002",
        title: "TLS handshake could not be validated",
        description: "BreachWise could not complete its independent TLS certificate inspection.",
        severity: "medium",
        confidence: "medium",
        category: "Transport",
        affectedUrl: target.toString(),
        evidence: error instanceof Error ? error.message : "TLS inspection failed",
        impact: "Visitors may experience connection failures or certificate warnings.",
        remediation:
          "Check the certificate chain, hostname coverage, certificate dates and server TLS configuration.",
        validation: "Connect with a standard browser and independent TLS checker without warnings.",
        owaspCategory: "A04:2025 Cryptographic Failures",
        cwe: "CWE-295",
      }),
    ];
  }

  const findings: SecurityFinding[] = [];
  if (!snapshot.authorized) {
    findings.push(
      createFinding({
        ruleId: "BW-TLS-003",
        title: "TLS certificate is not trusted",
        description: "The certificate did not pass Node.js trust and hostname validation.",
        severity: "high",
        confidence: "high",
        category: "Transport",
        affectedUrl: target.toString(),
        evidence: snapshot.authorizationError || "Certificate authorization failed",
        impact: "Visitors may receive warnings and cannot reliably authenticate the website.",
        remediation: "Install a valid certificate with a complete trusted chain for this hostname.",
        validation: "Confirm a clean TLS connection from current browsers and independent clients.",
        owaspCategory: "A04:2025 Cryptographic Failures",
        cwe: "CWE-295",
      })
    );
  }

  if (snapshot.validTo) {
    const expiresAt = new Date(snapshot.validTo);
    const daysRemaining = Math.floor((expiresAt.getTime() - Date.now()) / 86_400_000);
    if (daysRemaining < 0) {
      findings.push(
        createFinding({
          ruleId: "BW-TLS-004",
          title: "TLS certificate has expired",
          description: "The certificate validity period has ended.",
          severity: "high",
          confidence: "high",
          category: "Transport",
          affectedUrl: target.toString(),
          evidence: `Certificate expiry: ${expiresAt.toISOString()}`,
          impact: "Browsers will warn or block visitors from connecting securely.",
          remediation: "Renew and deploy the certificate immediately, then verify the full chain.",
          validation: "Confirm the deployed certificate has a future expiration date.",
          owaspCategory: "A04:2025 Cryptographic Failures",
          cwe: "CWE-298",
        })
      );
    } else if (daysRemaining <= 30) {
      findings.push(
        createFinding({
          ruleId: "BW-TLS-005",
          title: "TLS certificate expires soon",
          description: "The certificate will expire within 30 days.",
          severity: "low",
          confidence: "high",
          category: "Transport",
          affectedUrl: target.toString(),
          evidence: `${daysRemaining} days remain; expiry ${expiresAt.toISOString()}`,
          impact: "A missed renewal can cause a sudden visitor-facing outage and certificate warnings.",
          remediation: "Confirm automatic renewal and deployment are functioning before expiration.",
          validation: "Verify the renewed certificate is served by every production endpoint.",
          owaspCategory: "A04:2025 Cryptographic Failures",
          cwe: "CWE-298",
        })
      );
    }
  }

  if (snapshot.protocol && !new Set(["TLSv1.2", "TLSv1.3"]).has(snapshot.protocol)) {
    findings.push(
      createFinding({
        ruleId: "BW-TLS-006",
        title: "An outdated TLS protocol was negotiated",
        description: "The connection negotiated a protocol older than TLS 1.2.",
        severity: "high",
        confidence: "high",
        category: "Transport",
        affectedUrl: target.toString(),
        evidence: `Negotiated protocol: ${snapshot.protocol}`,
        impact: "Older TLS protocols have known design weaknesses and should not protect modern traffic.",
        remediation: "Disable TLS 1.0 and 1.1 at the server, proxy or hosting provider.",
        validation: "Confirm clients can negotiate only TLS 1.2 or TLS 1.3.",
        owaspCategory: "A04:2025 Cryptographic Failures",
        cwe: "CWE-326",
      })
    );
  }

  return findings;
}
