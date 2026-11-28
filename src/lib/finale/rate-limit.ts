// Best-effort brake on guessing: counts attempts per key in this server instance's memory.
// Serverless instances don't share it, so it slows a script down rather than stopping it; the
// real protection is that every check needs details only the team has.

const buckets = new Map<string, { count: number; reset: number }>();

export function allow(key: string, max: number, windowMs: number) {
  const now = Date.now();
  if (buckets.size > 5000) for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
  const bucket = buckets.get(key);
  if (!bucket || bucket.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  bucket.count++;
  return bucket.count <= max;
}

export const clientIp = (request: Request) =>
  request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
