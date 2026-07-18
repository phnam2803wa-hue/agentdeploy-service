// Idempotency for paid, mutating routes. A client sends an Idempotency-Key
// header; if a request with that key already succeeded, the cached response is
// returned as-is. Mounted BEFORE the payment middleware, so a retry never sees
// a second 402 and never pays twice for work already done.
//
// Only 2xx responses are cached: a failed attempt stays retryable (and its
// payment reverts on the non-2xx replay path). In-memory store — resets on
// restart and is per-instance; move to Redis/DB before multi-instance scale.

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24h

export function idempotency({ ttlMs = DEFAULT_TTL_MS } = {}) {
  const store = new Map(); // key -> { status, body, expires }

  const prune = () => {
    const now = Date.now();
    for (const [k, v] of store) if (v.expires < now) store.delete(k);
  };

  return (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const key = req.get('Idempotency-Key');
    if (!key) return next();

    prune();
    const hit = store.get(key);
    if (hit) {
      res.set('Idempotency-Replay', 'true');
      return res.status(hit.status).json(hit.body);
    }

    const json = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        store.set(key, { status: res.statusCode, body, expires: Date.now() + ttlMs });
      }
      return json(body);
    };
    next();
  };
}
