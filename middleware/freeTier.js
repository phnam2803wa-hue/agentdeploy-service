// First-deploy-free tier. A new client gets FREE_DEPLOYS deploys at no charge
// before payment kicks in — try-before-buy to lift conversion. Only the deploy
// route is free; status and subdomain always charge. The free credit is
// consumed only on a successful (2xx) deploy, so a failed attempt does not burn
// it. In-memory and IP-keyed: a conversion nudge, not a hard entitlement
// (rotating IPs resets it). Set FREE_DEPLOYS=0 to disable.

const DEFAULT_FREE = process.env.FREE_DEPLOYS === undefined ? 1 : Number(process.env.FREE_DEPLOYS);

export function freeTier({ path = '/api/deploy', method = 'POST', max = DEFAULT_FREE } = {}) {
  const used = new Map(); // clientId -> count

  return (req, res, next) => {
    if (!max || max <= 0) return next();
    if (req.method !== method) return next();
    const full = (req.baseUrl || '') + (req.path || '');
    if (full !== path) return next();

    const clientId = req.ip || req.socket?.remoteAddress || 'unknown';
    const count = used.get(clientId) || 0;
    if (count >= max) {
      res.setHeader('X-Free-Deploys-Remaining', '0');
      return next(); // free deploys spent -> normal payment
    }

    // Grant a free deploy: downstream payment middleware skips on req.freeDeploy.
    req.freeDeploy = true;
    res.setHeader('X-Free-Deploy', 'true');
    const json = res.json.bind(res);
    res.json = (body) => {
      const ok = res.statusCode >= 200 && res.statusCode < 300;
      const newCount = ok ? count + 1 : count; // only a real deploy consumes the credit
      if (ok) used.set(clientId, newCount);
      res.setHeader('X-Free-Deploys-Remaining', String(Math.max(0, max - newCount)));
      return json(body);
    };
    next();
  };
}
