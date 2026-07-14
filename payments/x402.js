// x402 payment layer. Builds the InFlow-backed payment middleware from the
// shared CATALOG so pricing never diverges from MPP (see config/prices.js).
//
// Starts on the `balance` scheme only (inflow:1) — instant, no gas, account to
// account. Add 'exact' later to accept on-chain testnet payments too.

import { paymentMiddlewareFromConfig } from '@x402/express';
import {
  createInflowFacilitator,
  createInflowSellerClient,
  inflowAccepts,
  inflowSchemeRegistrations,
} from '@inflowpayai/x402-seller';
import { CATALOG } from '../config/prices.js';

const ENV = process.env.INFLOW_ENVIRONMENT || 'production';
const SCHEMES = ['balance'];

export async function createX402Middleware() {
  const apiKey = process.env.INFLOW_API_KEY;
  if (!apiKey) throw new Error('INFLOW_API_KEY is not set');

  // Boot-time calls to InFlow: fetch seller config + declare supported scheme/network pairs.
  const facilitator = createInflowFacilitator({ environment: ENV, apiKey });
  const client = await createInflowSellerClient({ environment: ENV, apiKey });

  const routes = {};
  for (const s of CATALOG) {
    routes[`${s.method} ${s.path}`] = {
      accepts: await inflowAccepts(client, { price: s.price, schemes: SCHEMES }),
    };
  }

  return paymentMiddlewareFromConfig(
    routes,
    [facilitator],
    await inflowSchemeRegistrations(client),
  );
}
