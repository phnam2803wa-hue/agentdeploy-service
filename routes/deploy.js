// deploy_site — accept site files, deploy to Netlify, return a live HTTPS URL.

import { Router } from 'express';
import { isConfigured, deployFiles } from '../providers/netlify.js';
import { mppCharge } from '../payments/mpp.js';

const router = Router();

router.post('/deploy', mppCharge('POST /api/deploy'), async (req, res, next) => {
  try {
    if (!isConfigured()) {
      return res.status(503).json({
        error: 'hosting_not_configured',
        hint: 'Set NETLIFY_AUTH_TOKEN in .env to enable real deploys.',
      });
    }

    // Accept either { files: { path: content } } or the shorthand { html }.
    // Optional siteId updates an existing deploy; omit it for a fresh site.
    let { files, html, siteId } = req.body || {};
    if (!files && typeof html === 'string') files = { 'index.html': html };

    if (!files || typeof files !== 'object' || Object.keys(files).length === 0) {
      return res.status(400).json({
        error: 'no_files',
        hint: 'Provide { files: { "index.html": "<html>" } } or { html: "<html>" }.',
      });
    }
    for (const [path, content] of Object.entries(files)) {
      if (typeof content !== 'string') {
        return res.status(400).json({ error: 'invalid_file', path, hint: 'File content must be a string.' });
      }
    }

    const result = await deployFiles(files, { siteId });
    res.json({ service: 'deploy_site', ...result });
  } catch (err) {
    next(err);
  }
});

export default router;
