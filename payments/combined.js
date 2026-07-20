// Combined payment coordinator: let a client pay EITHER x402 or MPP against the
// same route, and advertise BOTH on the unpaid 402. Enable with
// PAYMENT_MODE=combined (requires both rails configured). Without the flag the
// service keeps its existing single-rail-at-a-time behavior, so this is additive.
//
// How a request resolves:
//   PAYMENT-SIGNATURE header      -> x402 rail  (run x402; MPP skips downstream)
//   Authorization: Payment header -> MPP rail   (skip x402; per-route MPP runs)
//   no credential                 -> one 402 advertising BOTH challenges
//
// The double-gate this fixes: with both rails on, x402 (app-level) used to 402
// first, and after an x402 payment the per-route MPP middleware would 402 again,
// forcing the client to pay twice. Rail routing makes the two mutually exclusive.

import { mppCharge, mppEnabled } from './mpp.js';
import { PRICES } from '../config/prices.js';

export function railFromRequest(req) {
  if (req.get('PAYMENT-SIGNATURE')) return 'x402';
  const authz = req.get('Authorization') || '';
  if (/^Payment(\s|$)/i.test(authz)) return 'mpp';
  return null;
}

function routeKeyFor(req) {
  const path = (req.baseUrl || '') + (req.path || '');
  return `${req.method} ${path}`;
}

const lower = (obj) => {
  const o = {};
  for (const k of Object.keys(obj || {})) o[k.toLowerCase()] = obj[k];
  return o;
};

// Run the per-route MPP middleware against a throwaway response to capture the
// WWW-Authenticate challenge it would emit, without sending anything. Returns
// the header value, or null if MPP produced none (advertisement degrades to
// x402-only in that case, which is safe).
function captureMppChallenge(req) {
  return new Promise((resolve) => {
    const routeKey = routeKeyFor(req);
    if (!PRICES[routeKey]) return resolve(null);
    let mw;
    try { mw = mppCharge(routeKey); } catch { return resolve(null); }

    let done = false;
    const headers = {};
    const finish = () => { if (!done) { done = true; resolve(headers['www-authenticate'] || null); } };
    const fakeRes = {
      statusCode: 200,
      headersSent: false,
      setHeader(n, v) { headers[String(n).toLowerCase()] = v; },
      getHeader(n) { return headers[String(n).toLowerCase()]; },
      removeHeader(n) { delete headers[String(n).toLowerCase()]; },
      set(n, v) { if (n && typeof n === 'object') Object.assign(headers, lower(n)); else headers[String(n).toLowerCase()] = v; return this; },
      header(n, v) { return this.set(n, v); },
      status(c) { this.statusCode = c; return this; },
      json() { finish(); return this; },
      send() { finish(); return this; },
      end() { finish(); return this; },
      writeHead(c, h) { this.statusCode = c; if (h) Object.assign(headers, lower(h)); return this; },
    };

    try { mw(req, fakeRes, finish); } catch { finish(); }
    setTimeout(finish, 800); // safety net if the middleware is async
  });
}

// Coordinator middleware; mount where the app-level x402 middleware would go.
export function createCombinedPayment(x402mw) {
  return async (req, res, next) => {
    req.rail = railFromRequest(req);
    if (req.rail === 'mpp') return next();                    // MPP rail: skip x402
    if (req.rail === 'x402') return x402mw(req, res, next);   // x402 rail: MPP skips downstream

    // No credential: advertise both. Pre-set the MPP challenge so it rides along
    // on the 402 that x402 is about to emit for this route.
    if (mppEnabled()) {
      try {
        const mppHeader = await captureMppChallenge(req);
        if (mppHeader && !res.headersSent) res.setHeader('WWW-Authenticate', mppHeader);
      } catch { /* advertise x402 only */ }
    }
    return x402mw(req, res, next);
  };
}
