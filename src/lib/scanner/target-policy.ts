import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { Agent, buildConnector, fetch as safeFetch } from "undici";
import type { PageSnapshot } from "@/lib/scanner/types";

const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_RESPONSE_BYTES = 1_000_000;
const MAX_REDIRECTS = 3;

export interface ResolvedTargetAddress {
  address: string;
  family: 4 | 6;
}

export class ScanTargetError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ScanTargetError";
    this.status = status;
  }
}

function canonicalHostname(hostname: string): string {
  return hostname
    .trim()
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^\[(.*)]$/, "$1");
}

function allowedHosts(): Set<string> {
  return new Set(
    (process.env.SCAN_ALLOWED_HOSTS ?? "")
      .split(",")
      .map(canonicalHostname)
      .filter(Boolean)
  );
}

function isPrivateAddress(address: string): boolean {
  try {
    const parsed = ipaddr.parse(address);
    if (parsed.kind() === "ipv6") {
      const ipv6 = parsed as ipaddr.IPv6;
      if (ipv6.isIPv4MappedAddress()) {
        return isPrivateAddress(ipv6.toIPv4Address().toString());
      }
    }

    return parsed.range() !== "unicast";
  } catch {
    return true;
  }
}

function hostMatchesAllowlist(hostname: string, allowlist: Set<string>): boolean {
  return [...allowlist].some((allowed) => {
    if (allowed.startsWith("*.")) {
      const parent = allowed.slice(2);
      return Boolean(parent) && hostname !== parent && hostname.endsWith(`.${parent}`);
    }
    return hostname === allowed;
  });
}

export function normalizeTargetInput(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 2_048) {
    throw new ScanTargetError("Enter a valid website address.");
  }

  const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let target: URL;
  try {
    target = new URL(withProtocol);
  } catch {
    throw new ScanTargetError("The website address could not be parsed.");
  }

  if (!new Set(["http:", "https:"]).has(target.protocol)) {
    throw new ScanTargetError("Only HTTP and HTTPS websites can be scanned.");
  }

  if (target.username || target.password) {
    throw new ScanTargetError("Website URLs containing credentials are not accepted.");
  }

  target.hash = "";
  target.search = "";
  return target;
}

export async function validateTarget(
  target: URL,
  originalHostname = target.hostname
): Promise<ResolvedTargetAddress[]> {
  const hostname = canonicalHostname(target.hostname);
  const expectedHostname = canonicalHostname(originalHostname);

  if (target.username || target.password) {
    throw new ScanTargetError("Website URLs containing credentials are not accepted.");
  }

  if (target.port && !new Set(["80", "443"]).has(target.port)) {
    const allowDevelopmentPort =
      process.env.NODE_ENV !== "production" &&
      process.env.SCAN_ALLOW_PRIVATE_TARGETS === "true";
    if (!allowDevelopmentPort) {
      throw new ScanTargetError("Only standard HTTP and HTTPS ports are allowed.");
    }
  }

  const allowlist = allowedHosts();
  // Public/production deployments must always use an operator-controlled allowlist.
  // The environment flag only opts local development into the same protection.
  const requireAllowlist =
    process.env.NODE_ENV === "production" || process.env.SCAN_REQUIRE_ALLOWLIST === "true";

  const isOriginalHost = hostname === expectedHostname;
  const isAuthorizedRedirect =
    requireAllowlist &&
    hostMatchesAllowlist(expectedHostname, allowlist) &&
    hostMatchesAllowlist(hostname, allowlist);

  if (!isOriginalHost && !isAuthorizedRedirect) {
    throw new ScanTargetError("The scan cannot leave the authorized hostname set.");
  }

  if (requireAllowlist && !hostMatchesAllowlist(hostname, allowlist)) {
    throw new ScanTargetError(
      "This domain is not verified for scanning. Add it to SCAN_ALLOWED_HOSTS after confirming ownership.",
      403
    );
  }

  let addresses: ResolvedTargetAddress[];
  if (ipaddr.isValid(hostname)) {
    addresses = [
      {
        address: hostname,
        family: ipaddr.parse(hostname).kind() === "ipv4" ? 4 : 6,
      },
    ];
  } else {
    try {
      const resolved = await lookup(hostname, { all: true, verbatim: true });
      addresses = resolved.map(({ address, family }) => ({
        address,
        family: family === 6 ? 6 : 4,
      }));
    } catch {
      throw new ScanTargetError("The website hostname could not be resolved.");
    }
  }

  if (!addresses.length) {
    throw new ScanTargetError("The website hostname did not resolve to an address.");
  }

  const privateTargetsAllowed =
    process.env.NODE_ENV !== "production" &&
    process.env.SCAN_ALLOW_PRIVATE_TARGETS === "true";

  if (!privateTargetsAllowed && addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new ScanTargetError(
      "Private, local, reserved and cloud-internal network targets are blocked.",
      403
    );
  }

  return addresses;
}

function pinnedDispatcher(target: URL, resolved: ResolvedTargetAddress): Agent {
  const connector = buildConnector({});
  const hostname = canonicalHostname(target.hostname);
  const servername = ipaddr.isValid(hostname) ? undefined : hostname;

  return new Agent({
    connect(options, callback) {
      connector(
        {
          ...options,
          host: resolved.address,
          hostname: resolved.address,
          servername,
        },
        callback
      );
    },
  });
}

async function readLimitedBody(
  response: Awaited<ReturnType<typeof safeFetch>>,
  maxBytes: number
): Promise<string> {
  if (!response.body) return "";

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        throw new ScanTargetError(
          `The response exceeded the ${Math.round(maxBytes / 1_000)} KB scan limit.`,
          413
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}

export async function safeFetchPage(
  input: URL,
  options: {
    originalHostname?: string;
    timeoutMs?: number;
    maxResponseBytes?: number;
    headers?: Record<string, string>;
  } = {}
): Promise<PageSnapshot> {
  const originalHostname = options.originalHostname ?? input.hostname;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  let current = new URL(input);

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const resolvedAddresses = await validateTarget(current, originalHostname);
    const resolved =
      resolvedAddresses.find(({ family }) => family === 4) ?? resolvedAddresses[0];
    const dispatcher = pinnedDispatcher(current, resolved);

    let response: Awaited<ReturnType<typeof safeFetch>>;
    try {
      response = await safeFetch(current, {
        method: "GET",
        redirect: "manual",
        cache: "no-store",
        headers: {
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "User-Agent": "BreachWise-Safe-Scanner/2.0 (+defensive passive assessment)",
          ...options.headers,
        },
        signal: AbortSignal.timeout(timeoutMs),
        dispatcher,
      });
    } catch (error) {
      await dispatcher.close();
      const message = error instanceof Error ? error.message : "Network request failed";
      throw new ScanTargetError(`The website could not be reached: ${message}`, 502);
    }

    try {
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          throw new ScanTargetError("The website returned a redirect without a destination.", 502);
        }
        if (redirectCount === MAX_REDIRECTS) {
          throw new ScanTargetError("The website exceeded the safe redirect limit.", 508);
        }

        await response.body?.cancel();
        current = new URL(location, current);
        if (!new Set(["http:", "https:"]).has(current.protocol)) {
          throw new ScanTargetError("The website redirected to an unsupported protocol.");
        }
        continue;
      }

      const contentLength = Number(response.headers.get("content-length") ?? 0);
      if (contentLength > maxResponseBytes) {
        throw new ScanTargetError(
          `The response exceeded the ${Math.round(maxResponseBytes / 1_000)} KB scan limit.`,
          413
        );
      }

      const contentType = response.headers.get("content-type") ?? "";
      const body = contentType.includes("text/") || contentType.includes("html")
        ? await readLimitedBody(response, maxResponseBytes)
        : "";

      return {
        requestedUrl: input.toString(),
        finalUrl: current.toString(),
        status: response.status,
        headers: response.headers as unknown as Headers,
        body,
        contentType,
      };
    } finally {
      try {
        await response.body?.cancel();
      } catch {
        // The body may already be fully consumed or aborted.
      }
      await dispatcher.close();
    }
  }

  throw new ScanTargetError("The website could not be fetched safely.", 502);
}
