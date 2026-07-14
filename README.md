# AgentDeploy — service (Phase 2 skeleton)

Express seller service. Wraps Netlify hosting and exposes a small catalog an agent can buy. Payments (x402 + MPP) are wired in Phase 3.

## Run

```bash
npm install
cp .env.example .env      # fill in NETLIFY_AUTH_TOKEN for real deploys
npm run dev               # http://localhost:3000  (auto-reload)
```

Node 22+ required. `.env` is loaded via Node's `--env-file-if-exists`, no dotenv dependency.

## Endpoints

| Method | Path | Service | Price | Needs token? |
|--------|------|---------|-------|--------------|
| GET | `/` | info | free | no |
| GET | `/catalog` | discovery (lists services + prices) | free | no |
| GET | `/healthz` | health | free | no |
| GET | `/api/status?url=` | `status_check` — probe a URL (up, status, latency, TLS) | 0.01 USDC | no |
| POST | `/api/deploy` | `deploy_site` — deploy files, get live URL | 0.05 USDC | yes |
| POST | `/api/subdomain` | `provision_subdomain` — claim name.netlify.app | 0.10 USDC | yes |

Prices are declared once in [`config/prices.js`](config/prices.js) and will drive both x402 and MPP in Phase 3 (they do not sync automatically).

## Examples

```bash
# status_check (works with no Netlify token)
curl "http://localhost:3000/api/status?url=https://example.com"

# deploy_site (needs NETLIFY_AUTH_TOKEN)
curl -X POST http://localhost:3000/api/deploy \
  -H 'Content-Type: application/json' \
  -d '{"html":"<h1>Shipped by an agent</h1>"}'

# provision_subdomain (needs NETLIFY_AUTH_TOKEN + a siteId from a deploy)
curl -X POST http://localhost:3000/api/subdomain \
  -H 'Content-Type: application/json' \
  -d '{"siteId":"<id>","name":"my-agent-site"}'
```

## Structure

```
src/
├── server.js            Express app, catalog + health, route mounting, error handling
├── config/prices.js     CATALOG + PRICES (single source of truth for pricing)
├── providers/netlify.js Thin Netlify API wrapper (digest deploy, site rename)
└── routes/
    ├── deploy.js        deploy_site
    ├── subdomain.js     provision_subdomain
    └── status.js        status_check
```

## Not done yet (Phase 3)
- x402 + MPP payment middleware (`@inflowpayai/x402-seller`, `@inflowpayai/mpp-seller`) on the paid routes.
- Needs a sandbox InFlow API key (from sandbox.inflowpay.ai) in `INFLOW_API_KEY`.
