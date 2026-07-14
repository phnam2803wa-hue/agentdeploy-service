// status_check — real HTTP probe of a URL. Works with no external account.

import { Router } from 'express';
import { mppCharge } from '../payments/mpp.js';

const router = Router();

router.get('/status', mppCharge('GET /api/status'), async (req, res, next) => {
  try {
    const target = req.query.url;
    if (!target || typeof target !== 'string') {
      return res.status(400).json({ error: 'missing_url', hint: 'Provide ?url=https://example.com' });
    }
    let parsed;
    try {
      parsed = new URL(target);
    } catch {
      return res.status(400).json({ error: 'invalid_url', hint: 'Must be an absolute http(s) URL.' });
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return res.status(400).json({ error: 'unsupported_protocol', hint: 'Only http and https.' });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const started = performance.now();
    try {
      let resp = await fetch(target, { method: 'HEAD', redirect: 'follow', signal: controller.signal });
      // Some servers reject HEAD — fall back to a lightweight GET.
      if (resp.status === 405 || resp.status === 501) {
        resp = await fetch(target, { method: 'GET', redirect: 'follow', signal: controller.signal });
      }
      const latencyMs = Math.round(performance.now() - started);
      res.json({
        service: 'status_check',
        url: target,
        up: resp.ok,
        statusCode: resp.status,
        finalUrl: resp.url,
        https: new URL(resp.url).protocol === 'https:',
        server: resp.headers.get('server') || null,
        latencyMs,
      });
    } catch (err) {
      const latencyMs = Math.round(performance.now() - started);
      res.json({
        service: 'status_check',
        url: target,
        up: false,
        error: err.name === 'AbortError' ? 'timeout' : 'unreachable',
        latencyMs,
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    next(err);
  }
});

export default router;
