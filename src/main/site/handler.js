'use strict';

/**
 * Shared request router for the official Flumi Plus site.
 * Handles static files and JSON APIs; delegates HTML page rendering to
 * gurt-site.js (GURT protocol) or https-site.js (standard HTTPS).
 */

const fs = require('fs');
const { SITE_VERSION, SITE_DOMAIN, isSiteHost, staticDir, assetsDir } = require('./data');
const { renderGurtPage } = require('./gurt-site');
const { renderHttpsPage } = require('./https-site');

const STATIC_FILES = {
  '/site.css': { file: 'site.css', type: 'text/css; charset=utf-8' },
  '/site.js': { file: 'site.js', type: 'application/javascript; charset=utf-8' },
  '/logo.png': { file: 'logo.png', type: 'image/png' },
  '/logo-small.png': { file: 'logo-small.png', type: 'image/png' },
  '/favicon.ico': { file: 'logo-small.png', type: 'image/png' },
  '/icon.png': { file: 'logo.png', type: 'image/png' }
};

const SCREENSHOT_NAMES = new Set([
  'newtab-dark.png', 'newtab-light.png', 'lua-lab.png', 'devtools-console.png',
  'devtools-network.png', 'devtools-security.png', 'ringle-home.png', 'dns-console.png', 'settings.png'
]);

function loadSiteCredentials() {
  const keyPath = assetsDir('dev-certs', 'flumiplus-server.key');
  const crtPath = assetsDir('dev-certs', 'flumiplus-server.crt');
  return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(crtPath) };
}

function loadDevCaPem() {
  return fs.readFileSync(assetsDir('dev-certs', 'dev-ca.crt'), 'utf8');
}

function readBodyBuffer(body) {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  return Buffer.from(String(body), 'utf8');
}

/**
 * reqLike: { method, path, query, headers, body, host, protocol ('gurt'|'https'), tls }
 * Returns { status, headers, body (Buffer|string), handled: true } or { handled: false }
 */
function dispatchSiteRequest(reqLike) {
  const method = String(reqLike.method || 'GET').toUpperCase();
  const rawPath = String(reqLike.path || '/');
  const pathname = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') || '/' : '/';
  const isGurt = reqLike.protocol === 'gurt' || rawPath === '__gurt__';
  const proto = isGurt ? 'gurt' : 'https';

  // 1. APIs (identical paths on both protocols, protocol-specific metadata in payload)
  if (pathname.startsWith('/api/')) {
    const now = new Date();
    if (pathname === '/api/time') {
      return json(200, {
        ok: true,
        site: SITE_DOMAIN,
        protocol: isGurt ? 'GURT/1.0.0' : 'HTTPS (HTTP/1.1)',
        transport: isGurt ? 'TLS 1.3 / ALPN GURT/1.0' : 'TLS 1.3 / HTTPS',
        timestamp: Math.floor(now.getTime() / 1000),
        iso: now.toISOString(),
        formatted: now.toLocaleString('zh-CN'),
        host: reqLike.host || SITE_DOMAIN
      });
    }
    if (pathname === '/api/connection') {
      const tls = reqLike.tls || {};
      return json(200, {
        ok: true,
        site: SITE_DOMAIN,
        version: SITE_VERSION,
        scheme: proto + ':',
        url: `${proto}://${SITE_DOMAIN}${pathname}`,
        transport: isGurt ? 'GURT 加密协议（HANDSHAKE → 101 → TLS 1.3）' : '标准 HTTPS（TLS 加密）',
        host: reqLike.host || SITE_DOMAIN,
        tls: {
          protocol: tls.protocol || (isGurt ? 'TLSv1.3' : 'TLSv1.3'),
          cipher: tls.cipher || '',
          alpn: tls.alpn || (isGurt ? 'GURT/1.0' : 'http/1.1'),
          verified: tls.verified !== false
        },
        serverTime: now.toISOString()
      });
    }
    if (pathname === '/api/echo') {
      const bodyText = readBodyBuffer(reqLike.body).toString('utf8');
      return json(200, {
        ok: true, method, path: rawPath,
        query: reqLike.query || {},
        body: bodyText.slice(0, 4096),
        headers: reqLike.headers || {},
        protocol: isGurt ? 'GURT/1.0.0' : 'HTTPS'
      });
    }
    return json(404, { ok: false, error: 'API_NOT_FOUND', message: `未知接口 ${pathname}` });
  }

  // 2. Static files (GET / HEAD only)
  if (method === 'GET' || method === 'HEAD') {
    let rel = null;
    let type = null;
    if (STATIC_FILES[pathname]) {
      rel = STATIC_FILES[pathname].file;
      type = STATIC_FILES[pathname].type;
    } else if (pathname.startsWith('/screenshots/')) {
      const base = pathname.slice('/screenshots/'.length);
      if (SCREENSHOT_NAMES.has(base)) {
        rel = 'screenshots/' + base;
        type = 'image/png';
      }
    }
    if (rel) {
      try {
        const buf = fs.readFileSync(staticDir(rel));
        return {
          status: 200,
          headers: {
            'content-type': type,
            'content-length': String(buf.length),
            'cache-control': 'public, max-age=3600',
            'x-site-domain': SITE_DOMAIN,
            'x-site-protocol': proto
          },
          body: buf
        };
      } catch (e) {
        return { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' }, body: 'Static asset read error: ' + e.message };
      }
    }
  }

  // 3. HTML pages
  if (method !== 'GET' && method !== 'HEAD') {
    if (pathname === '/form-echo' || pathname === '/hello') {
      const bodyText = readBodyBuffer(reqLike.body).toString('utf8');
      const html = isGurt
        ? `<html><head><title>提交成功 — Flumi Plus</title></head><body class="p-8"><h1 class="text-2xl font-bold">GURT 表单提交成功</h1><pre>${escapeHtml(bodyText)}</pre><a href="/">返回首页</a></body></html>`
        : `<html><head><title>提交成功 — Flumi Plus</title></head><body><h1>提交成功</h1><pre>${escapeHtml(bodyText)}</pre><a href="/">返回首页</a></body></html>`;
      return { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: html };
    }
    return { status: 405, headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  const cleanKey = pathname === '/index.html' ? '/' : pathname;
  const meta = {
    host: reqLike.host || SITE_DOMAIN,
    path: rawPath,
    query: reqLike.query || {},
    protocol: proto,
    tls: reqLike.tls || null
  };
  const result = isGurt
    ? renderGurtPage(cleanKey, meta)
    : renderHttpsPage(cleanKey, meta);

  if (!result) {
    const html = isGurt
      ? `<!DOCTYPE html><html><head><meta charset="utf-8"><title>404 — Flumi Plus</title><style>body{font-family:sans-serif;padding:48px;background:#0f172a;color:#f8fafc}a{color:#38bdf8}</style></head><body><h1>404 — 页面不存在</h1><p>路径 ${escapeHtml(cleanKey)} 在 flumiplus.com 上不存在。</p><p><a href="/">返回 gurt://flumiplus.com 首页</a></p></body></html>`
      : `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>404 — Flumi Plus</title><link rel="icon" href="/logo-small.png"><style>body{font-family:system-ui,sans-serif;padding:48px;background:#0b1220;color:#f8fafc}a{color:#60a5fa}</style></head><body><h1>404 — 页面不存在</h1><p>路径 ${escapeHtml(cleanKey)} 不存在。</p><p><a href="/">返回首页</a></p></body></html>`;
    return { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' }, body: html };
  }

  return {
    status: result.status || 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-cache',
      'x-site-domain': SITE_DOMAIN,
      'x-site-protocol': proto
    },
    body: result.html
  };
}

function json(status, obj) {
  const body = JSON.stringify(obj, null, 2);
  return {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body
  };
}

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * GurtServer middleware: handles any request whose Host matches flumiplus.com.
 * Other virtual hosts pass through via next().
 */
function createGurtSiteMiddleware(options = {}) {
  return async function flumiplusSiteMiddleware(req, res, next) {
    if (!isSiteHost(req.host)) return next();
    const out = dispatchSiteRequest({
      method: req.method,
      path: req.path,
      query: req.query || {},
      headers: req.headers || {},
      body: req.body,
      host: req.host,
      protocol: 'gurt',
      tls: { protocol: 'TLSv1.3', alpn: req.alpn || 'GURT/1.0', verified: true }
    });
    res.status(out.status).headers(out.headers);
    res.send(out.body);
    if (options.onRequest) options.onRequest(req, out.status);
  };
}

/**
 * Plain Node http/https server listener for standalone/public deployment.
 */
function createNodeSiteListener(options = {}) {
  return async function nodeSiteListener(req, res) {
    try {
      const hostHeader = String(req.headers.host || SITE_DOMAIN);
      const u = new URL(req.url || '/', 'https://' + hostHeader);
      const chunks = [];
      await new Promise((resolve, reject) => {
        req.on('data', c => {
          chunks.push(c);
          if (Buffer.concat(chunks).length > 8 * 1024 * 1024) { reject(new Error('payload too large')); req.destroy(); }
        });
        req.on('end', resolve);
        req.on('error', reject);
      });
      const query = {};
      for (const [k, v] of u.searchParams.entries()) query[k] = v;

      const sock = req.socket;
      const isTls = !!sock.encrypted;
      let protocol = options.protocol || 'https';
      if (!protocol && isTls) protocol = 'https';
      const tls = isTls ? {
        protocol: sock.getProtocol ? sock.getProtocol() : 'TLSv1.3',
        cipher: sock.getCipher ? (sock.getCipher() || {}).name : '',
        alpn: sock.alpnProtocol || 'http/1.1',
        verified: true
      } : { protocol: 'none', verified: false };

      // Force https scheme when serving TLS in standard mode unless explicit protocol override
      const effectiveProto = options.forceProtocol || (isTls ? 'https' : 'https');
      const out = dispatchSiteRequest({
        method: req.method,
        path: decodeURIComponent(u.pathname),
        query,
        headers: req.headers,
        body: Buffer.concat(chunks),
        host: u.hostname,
        protocol: effectiveProto,
        tls
      });
      res.writeHead(out.status, Object.assign({ 'access-control-allow-origin': '*' }, out.headers));
      if (req.method === 'HEAD') res.end();
      else res.end(Buffer.isBuffer(out.body) ? out.body : Buffer.from(String(out.body), 'utf8'));
    } catch (e) {
      try {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error: ' + e.message);
      } catch (_) {}
    }
  };
}

module.exports = {
  dispatchSiteRequest, createGurtSiteMiddleware, createNodeSiteListener,
  loadSiteCredentials, loadDevCaPem
};
