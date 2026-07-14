// provision_subdomain — claim a custom <name>.netlify.app subdomain for a site.

import { Router } from 'express';
import { isConfigured, setSiteName } from '../providers/netlify.js';
import { mppCharge } from '../payments/mpp.js';

const router = Router();

const NAME_RE = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])?$/; // DNS-label safe

router.post('/subdomain', mppCharge('POST /api/subdomain'), async (req, res, next) => {
  try {
    if (!isConfigured()) {
      return res.status(503).json({
        error: 'hosting_not_configured',
        hint: 'Set NETLIFY_AUTH_TOKEN in .env to enable subdomain provisioning.',
      });
    }

    const { siteId, name } = req.body || {};
    if (!siteId || !name) {
      return res.status(400).json({ error: 'missing_params', hint: 'Provide { siteId, name }.' });
    }
    if (!NAME_RE.test(name)) {
      return res.status(400).json({
        error: 'invalid_name',
        hint: 'Use lowercase letters, digits, and hyphens (3-63 chars, no leading/trailing hyphen).',
      });
    }

    const result = await setSiteName(siteId, name);
    res.json({ service: 'provision_subdomain', ...result });
  } catch (err) {
    next(err);
  }
});

export default router;
