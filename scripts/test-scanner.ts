import { createServer } from "node:http";
import { once } from "node:events";
import { scanWebsite } from "@/lib/scanner/scan";
import {
  normalizeTargetInput,
  ScanTargetError,
  validateTarget,
} from "@/lib/scanner/target-policy";

process.env.SCAN_REQUIRE_ALLOWLIST = "false";

async function main() {
  delete process.env.SCAN_ALLOW_PRIVATE_TARGETS;

  let privateTargetBlocked = false;
  try {
    await validateTarget(new URL("http://127.0.0.1"));
  } catch (error) {
    privateTargetBlocked = error instanceof ScanTargetError && error.status === 403;
  }
  if (!privateTargetBlocked) {
    throw new Error("Expected private targets to be blocked by default");
  }

  const env = process.env as Record<string, string | undefined>;
  const originalNodeEnv = env.NODE_ENV;
  env.NODE_ENV = "production";
  delete process.env.SCAN_ALLOWED_HOSTS;
  let productionAllowlistEnforced = false;
  try {
    await validateTarget(new URL("https://example.com"));
  } catch (error) {
    productionAllowlistEnforced = error instanceof ScanTargetError && error.status === 403;
  } finally {
    if (originalNodeEnv === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = originalNodeEnv;
  }
  if (!productionAllowlistEnforced) {
    throw new Error("Expected production scans to require the configured allowlist");
  }

  const normalized = normalizeTargetInput("https://example.com/path?token=secret#section");
  if (normalized.search || normalized.hash) {
    throw new Error("Expected query strings and fragments to be removed from scan targets");
  }

  process.env.SCAN_ALLOW_PRIVATE_TARGETS = "true";
  let unsafeLinkRequested = false;
  const server = createServer((request, response) => {
    if (request.url?.startsWith("/logout")) unsafeLinkRequested = true;

    if (request.url === "/.well-known/security.txt") {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Set-Cookie": "session=test-value; Path=/",
      "X-Powered-By": "FixtureServer",
    });
    response.end(`<!doctype html>
      <html><head><title>Fixture</title></head><body>
        <a href="/login">Login</a>
        <a href="/logout?token=fixture-secret">Sign out</a>
        <img src="http://cdn.example.test/image.png" alt="fixture">
        <form action="http://example.test/login" method="post">
          <input type="password" name="password">
        </form>
      </body></html>`);
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Fixture server did not start");

  try {
    const report = await scanWebsite(`http://127.0.0.1:${address.port}`, {
      maxPages: 3,
      requestTimeoutMs: 3_000,
    });

    const expectedRules = [
      "BW-TLS-001",
      "BW-HDR-001",
      "BW-HDR-004",
      "BW-COOKIE-002",
      "BW-CONTENT-002",
      "BW-OPS-001",
    ];
    const observedRules = new Set(report.findings.map((finding) => finding.ruleId));
    const missingRules = expectedRules.filter((ruleId) => !observedRules.has(ruleId));

    if (missingRules.length) throw new Error(`Expected rules were missing: ${missingRules.join(", ")}`);
    if (report.pages.length < 2) throw new Error("Expected the scanner to crawl the same-origin login page");
    if (unsafeLinkRequested) throw new Error("The crawler requested a state-changing logout link");
    if (report.score >= 100) throw new Error("Expected the insecure fixture to score below 100");

    console.log(
      JSON.stringify(
        {
          passed: true,
          score: report.score,
          grade: report.grade,
          pages: report.pages.length,
          findings: report.summary,
        },
        null,
        2
      )
    );
  } finally {
    server.close();
    await once(server, "close");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
