// Fixed-window rate limiter for the paid API routes. A paid endpoint open to
// anyone's agent needs a ceiling on request volume per client. Dependency-free
// and in-memory: per-instance, resets on restart. Move to a shared store
// (Redis) before running more than one instance.
//
// Client is keyed by IP (set `trust proxy` so this is the real client behind
// Render, not the proxy). IP-based limits can be evaded by rotating IPs; this
// is a floor against accidental hammering and casual abuse, not a hard shield.

const WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000;
const MAX = Number(process.env.RATE_LIMIT_MAX) || 60;

export function rateLimit({ windowMs = WINDOW_MS, max = MAX } = {}) {
  const hits = new Map(); // clientId -> { count, resetAt }

  return (req, res, next) => {
    const now = Date.now();
    const clientId = req.ip || req.socket?.remoteAddress || 'unknown';

    let entry = hits.get(clientId);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(clientId, entry);
    }
    entry.count += 1;

    const resetSec = Math.ceil((entry.resetAt - now) / 1000);
    res.set('RateLimit-Limit', String(max));
    res.set('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    res.set('RateLimit-Reset', String(resetSec));

    if (entry.count > max) {
      res.set('Retry-After', String(resetSec));
      return res.status(429).json({
        error: 'rate_limited',
        hint: `Too many requests. Retry in ${resetSec}s.`,
      });
    }

    // Bound the map: drop expired buckets when it grows.
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }

    next();
  };
}
