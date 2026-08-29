# BreachWise

BreachWise combines a safe website security posture scanner with the existing interactive incident-response simulator. It helps a site owner move from **find** to **explain**, **fix**, **re-scan** and **practise**.

The scanner is deliberately non-destructive: it observes public HTTP responses and HTML, then gives evidence-backed remediation and validation steps. It does not attempt to exploit a target.

## Website scanner MVP

The `/scanner` flow currently checks:

- HTTPS, certificate trust/expiry and negotiated TLS protocol
- Content Security Policy, HSTS, clickjacking, MIME sniffing, Referrer-Policy and Permissions-Policy
- Cookie `Secure`, `HttpOnly` and `SameSite` attributes
- CORS reflection and wildcard policies using a harmless unrelated `Origin`
- Mixed content, insecure password-form destinations and public source-map references
- `/.well-known/security.txt` availability
- A bounded, GET-only crawl of up to eight same-host HTML pages
- Evidence, severity, confidence, OWASP/CWE mapping, impact, remediation and validation for each finding
- A posture score/grade, filtering/search, JSON/PDF export and the latest ten reports stored on the device

The original training scenarios remain available from the simulator, so findings can still lead into incident-response practice.

## Safety model

Only scan websites you own or have explicit permission to assess. The server enforces a production hostname allowlist, accepts only HTTP/HTTPS with standard ports, limits redirects to the authorized host set, resolves DNS and blocks private/reserved/link-local/cloud-metadata addresses, pins requests to the resolved address, caps response size/time/pages, rate-limits scans, and never submits forms. Query-string, download and potentially state-changing links are excluded from crawling.

The authorization checkbox is a user acknowledgement; it is not proof of ownership. A future public multi-tenant service should add cryptographic domain verification before allowing a user-configurable target.

## Local setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000/scanner`. The existing Supabase and AI setup is documented in [SETUP_GUIDE.md](SETUP_GUIDE.md).

Validation commands:

```bash
npm run test:scanner
npm run lint
npm run build
npm audit --audit-level=high
```

`npm run test:scanner` starts a local fixture, verifies private-target blocking, checks the passive findings and confirms that a logout link is not crawled.

## Scanner environment

| Variable | Purpose |
| --- | --- |
| `SCAN_ALLOWED_HOSTS` | Exact hostnames, or explicit `*.example.com` subdomain entries. Keep this limited to authorized domains. |
| `SCAN_REQUIRE_ALLOWLIST` | Set `true` for every public deployment. |
| `SCAN_ALLOW_PRIVATE_TARGETS` | Local fixture testing only; never enable in production. |

The sample deployment is configured for `breachwise-gray.vercel.app`. If the deployment URL or authorized target changes, update the Vercel environment variable and create a new deployment.

## Architecture

- Next.js 16, React 19 and TypeScript
- Node.js scanner route with Cheerio, pinned Undici requests, DNS/IP policy and Node TLS inspection
- Supabase authentication/database, Tailwind CSS and the existing AI mentor flows
- Local browser storage for scanner report history in this MVP

The score starts at 100 and deducts the strongest observation for each rule once, weighted by severity and confidence. This keeps repeated pages from overwhelming the result; it is a prioritization aid, not a compliance certification.

## Known scope limits

This release is an unauthenticated passive configuration assessment. It does not test authenticated areas, source code, dependency vulnerabilities, API schemas, cloud/IAM/database settings, business-logic authorization, SQL injection, XSS payloads or brute force. A clean report is not proof that an application is vulnerability-free.
