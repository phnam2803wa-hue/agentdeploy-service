// Thin wrapper over the Netlify API. This is the "infrastructure that already
// exists" — AgentDeploy's job is to make it payable by an agent, not to rebuild it.
//
// Uses the file-digest deploy method (no zip dependency): declare each file by its
// SHA1, upload only the files Netlify says it needs, return the live URL.

import { createHash } from 'node:crypto';

const API = 'https://api.netlify.com/api/v1';

export function isConfigured() {
  return Boolean(process.env.NETLIFY_AUTH_TOKEN);
}

function authHeaders(extra = {}) {
  return {
    Authorization: `Bearer ${process.env.NETLIFY_AUTH_TOKEN}`,
    ...extra,
  };
}

async function api(path, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(`${API}${path}`, { method, headers: authHeaders(headers), body });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(`Netlify ${method} ${path} failed: ${res.status} ${text}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const sha1 = (content) => createHash('sha1').update(content).digest('hex');
const normalizePath = (p) => (p.startsWith('/') ? p : `/${p}`);

// Create a brand new Netlify site. Each deploy gets its own site (and its own
// URL) so concurrent deploys never overwrite each other. Callers that want to
// update an existing deploy pass an explicit siteId to deployFiles instead.
async function createSite() {
  const site = await api('/sites', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  return site.id;
}

async function waitForReady(deployId, { attempts = 20, intervalMs = 1500 } = {}) {
  for (let i = 0; i < attempts; i++) {
    const deploy = await api(`/deploys/${deployId}`);
    if (deploy.state === 'ready') return deploy;
    if (deploy.state === 'error') throw new Error(`Netlify deploy ${deployId} errored`);
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return null; // timed out — caller returns the URL anyway
}

// files: { "index.html": "<content>", "style.css": "<content>", ... }
// opts.siteId (optional): deploy into an existing site to update it. Omit to
// create a fresh site for this deploy (the default, so deploys never collide).
export async function deployFiles(files, { siteId } = {}) {
  const targetSiteId = siteId || (await createSite());

  const digest = {};
  const bySha = {};
  for (const [rawPath, content] of Object.entries(files)) {
    const path = normalizePath(rawPath);
    const hash = sha1(content);
    digest[path] = hash;
    bySha[hash] = content;
  }

  const deploy = await api(`/sites/${targetSiteId}/deploys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files: digest }),
  });

  const required = deploy.required || [];
  for (const [path, hash] of Object.entries(digest)) {
    if (!required.includes(hash)) continue;
    await api(`/deploys/${deploy.id}/files${encodeURI(path)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: bySha[hash],
    });
  }

  const ready = await waitForReady(deploy.id);
  return {
    siteId: targetSiteId,
    deployId: deploy.id,
    url: (ready || deploy).ssl_url || (ready || deploy).url,
    state: (ready || deploy).state,
  };
}

// Renames the site, which sets its <name>.netlify.app subdomain.
export async function setSiteName(siteId, name) {
  const site = await api(`/sites/${siteId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  return { siteId: site.id, name: site.name, url: site.ssl_url || `https://${site.name}.netlify.app` };
}
