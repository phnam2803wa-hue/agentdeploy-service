// Single source of truth for the service catalog and metered pricing.
//
// Phase 3 note: x402 and MPP declare prices in two different places and do NOT
// sync automatically (confirmed in inflow-technical-reference.md §8.3). Both must
// read PRICES from here so a price change never diverges between protocols.

export const CATALOG = [
  {
    id: 'deploy_site',
    method: 'POST',
    path: '/api/deploy',
    price: '0.05 USDC',
    description: 'Deploy site files and get a live HTTPS URL back.',
  },
  {
    id: 'provision_subdomain',
    method: 'POST',
    path: '/api/subdomain',
    price: '0.10 USDC',
    description: 'Claim a custom name.netlify.app subdomain for a deployed site.',
  },
  {
    id: 'status_check',
    method: 'GET',
    path: '/api/status',
    price: '0.01 USDC',
    description: 'Probe a URL: up/down, HTTP status, latency, TLS.',
  },
];

// Keyed by "METHOD /path" — the shape the payment middleware wires against in Phase 3.
export const PRICES = Object.fromEntries(
  CATALOG.map((s) => [`${s.method} ${s.path}`, s.price]),
);
