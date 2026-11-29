/**
 * Small per-server rate limiter for public endpoints (login, register, forgot password, tracking, popups, WhatsApp, newsletter, contact).
 * Every refused request costs NO database read or write. Memory is per server instance, so this is a safety net against one script hammering
 * the shop (it cannot stop a distributed attack: add a Vercel Firewall rate-limit rule for that, see README).
 */
const buckets = new Map<string, { n: number; reset: number }>();

/** True when this key has used up its allowance for the window (and counts this call otherwise). */
export function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > 5000) for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
  const b = buckets.get(key);
  if (!b || b.reset < now) { buckets.set(key, { n: 1, reset: now + windowMs }); return false; }
  b.n++;
  return b.n > max;
}

export function clientIp(req: { headers: { get(n: string): string | null } }): string {
  const f = req.headers.get('x-forwarded-for');
  return (f ? f.split(',')[0].trim() : req.headers.get('x-real-ip') || 'unknown').slice(0, 64);
}

export function __resetRateLimit() { buckets.clear(); }
