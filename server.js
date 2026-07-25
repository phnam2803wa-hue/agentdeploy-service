// AgentDeploy — Express seller service (Phase 2 skeleton, no payments yet).
// Catalog: deploy_site, provision_subdomain, status_check.
// Phase 3 wires x402 + MPP payment middleware against config/prices.js.

import express from 'express';
import { CATALOG } from './config/prices.js';
import { idempotency } from './middleware/idempotency.js';
import { rateLimit } from './middleware/rateLimit.js';
import { freeTier } from './middleware/freeTier.js';
import deployRoute from './routes/deploy.js';
import subdomainRoute from './routes/subdomain.js';
import statusRoute from './routes/status.js';

const app = express();
// Trust the first proxy hop (Render) so req.ip is the real client, not the proxy.
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

// Rate limit the paid routes first, before payment, so a flood is cut off early.
// Free routes (/, /catalog, /healthz) are not limited so health checks and
// discovery stay open.
app.use('/api', rateLimit());

// Idempotency BEFORE the payment layer: a retry with the same Idempotency-Key
// returns the cached success without a second 402, payment, or deploy.
app.use(idempotency());

// First-deploy-free: a new client's first deploy skips payment (try-before-buy).
// Sets req.freeDeploy so the payment layer below passes it through.
app.use('/api', freeTier());

// Root — what this service is.
app.get('/', (req, res) => {
  res.json({
    service: 'AgentDeploy',
    description: 'Deploy-hosting an AI agent can buy: ship a site, get a live URL, pay per use.',
    discover: '/catalog',
    health: '/healthz',
  });
});

// Free discovery endpoint — lets an agent see what it can buy and for how much.
app.get('/catalog', (req, res) => {
  res.json({ service: 'AgentDeploy', catalog: CATALOG });
});

app.get('/healthz', (req, res) => res.json({ ok: true }));

// x402 payment layer (app-level, Phase 3). MPP is wired per-route in the route files.
// Toggle x402 off with X402_ENABLED=false to surface MPP challenges alone (x402's
// app-level 402 would otherwise short-circuit before the per-route MPP middleware).
const { mppEnabled } = await import('./payments/mpp.js');
if (process.env.INFLOW_API_KEY && process.env.X402_ENABLED !== 'false') {
  const { createX402Middleware } = await import('./payments/x402.js');
  const x402mw = await createX402Middleware();
  // PAYMENT_MODE=combined: advertise x402 + MPP together and accept either,
  // instead of the default single-rail-at-a-time behavior. Requires both rails.
  let payMw;
  if (process.env.PAYMENT_MODE === 'combined' && mppEnabled()) {
    const { createCombinedPayment } = await import('./payments/combined.js');
    payMw = createCombinedPayment(x402mw);
    console.log(`payment mode: combined — x402 + MPP, accept either (env=${process.env.INFLOW_ENVIRONMENT || 'production'})`);
  } else {
    payMw = x402mw;
    console.log(`x402 enabled (env=${process.env.INFLOW_ENVIRONMENT || 'production'})`);
  }
  // A granted free deploy (req.freeDeploy) bypasses the payment layer entirely.
  app.use((req, res, next) => (req.freeDeploy ? next() : payMw(req, res, next)));
} else {
  console.log(`x402 disabled${process.env.INFLOW_API_KEY ? ' (X402_ENABLED=false)' : ' (no INFLOW_API_KEY)'}`);
}
console.log(mppEnabled() ? 'MPP enabled (per-route)' : 'MPP disabled (no INFLOW_API_KEY/MPP_SECRET_KEY)');

// Catalog routes (payment middleware layers on top of these in Phase 3).
app.use('/api', deployRoute);
app.use('/api', subdomainRoute);
app.use('/api', statusRoute);

// 404
app.use((req, res) => res.status(404).json({ error: 'not_found', path: req.path }));

// Error handler — keep the service from falling over under a demo.
app.use((err, req, res, next) => {
  console.error('[error]', err.message);
  res.status(err.status && err.status >= 400 && err.status < 600 ? err.status : 500).json({
    error: 'internal_error',
    message: err.message,
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`AgentDeploy listening on http://localhost:${PORT}`);
});

export default app;
