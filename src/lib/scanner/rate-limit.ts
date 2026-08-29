interface RateRecord {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 10 * 60 * 1_000;
const MAX_REQUESTS = 5;
const rateRecords = new Map<string, RateRecord>();

function removeExpiredRecords(now: number): void {
  if (rateRecords.size < 1_000) return;
  for (const [key, record] of rateRecords) {
    if (record.resetAt <= now) rateRecords.delete(key);
  }
}

export function consumeScanAllowance(key: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  removeExpiredRecords(now);
  const existing = rateRecords.get(key);

  if (!existing || existing.resetAt <= now) {
    rateRecords.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }

  if (existing.count >= MAX_REQUESTS) {
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1_000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfter: 0 };
}
