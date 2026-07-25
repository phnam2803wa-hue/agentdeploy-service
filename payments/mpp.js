// MPP payment layer. Per-route Express middleware, prices mirrored from config/prices.js
// so MPP and x402 never diverge (inflow-technical-reference.md §8.3).
//
// Uses the mppx EXPRESS adapter: Mppx.create(...).charge({amount,currency}) returns a real
// Express RequestHandler that emits a 402 WWW-Authenticate challenge when unpaid and calls
// next() once a valid Authorization: Payment credential is redeemed (POST /v1/mpp/redeem).
// NOTE: the raw `inflowChargesNodeListener` is a Node http listener — it does NOT chain to
// Express route handlers (it hangs after redeem), so the framework adapter is required here.

import { Mppx } from 'mppx/express';
import { inflow } from '@inflowpayai/mpp-seller';
import { PRICES } from '../config/prices.js';

const ENV = process.env.INFLOW_ENVIRONMENT || 'production';

let mppx = null;
function getMppx() {
  if (!mppx) {
    mppx = Mppx.create({
      methods: [inflow({ apiKey: process.env.INFLOW_API_KEY, environment: ENV })],
      secretKey: process.env.MPP_SECRET_KEY,
    });
  }
  return mppx;
}

export function mppEnabled() {
  return Boolean(
    process.env.INFLOW_API_KEY &&
    process.env.MPP_SECRET_KEY &&
    process.env.MPP_ENABLED !== 'false',
  );
}

// "0.05 USDC" -> { amount: "0.05", currency: "USDC" }
function parsePrice(priceStr) {
  const [amount, currency] = String(priceStr).trim().split(/\s+/);
  return { amount, currency };
}

// Per-route MPP middleware for a "METHOD /path" catalog key.
// No-op passthrough when MPP isn't configured, so the service still runs.
// In combined mode (see payments/combined.js), skip when the client is paying
// via x402 so the same request is never charged on both rails.
export function mppCharge(routeKey) {
  if (!mppEnabled()) return (req, res, next) => next();
  const price = PRICES[routeKey];
  if (!price) throw new Error(`No price configured for route ${routeKey}`);
  const { amount, currency } = parsePrice(price);
  const charge = getMppx().charge({ amount, currency });
  return (req, res, next) => {
    if (req.freeDeploy) return next();     // first-deploy-free bypasses payment
    if (req.rail === 'x402') return next();
    return charge(req, res, next);
  };
}
