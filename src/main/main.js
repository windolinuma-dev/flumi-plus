'use strict';

const { app, BrowserWindow, protocol, session, ipcMain, shell, dialog, clipboard, Menu, webContents, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const { pathToFileURL } = require('url');

const { Store, BUILTIN_LOCAL_DOMAINS } = require('./store');
const { CertificateStore } = require('./gurt/certs');
const { GurtClient, GurtError, parseGurtUrl, resolveGurtUrl, GURT_VERSION, DEFAULT_PORT, GURT_ALPN } = require('./gurt/client');
const { GurtDnsResolver, parseDnsServer, DEFAULT_DNS_SERVER } = require('./gurt/dns');
const { GurtDnsServer } = require('./gurt/dns-server');
const { transpileGurtHtml } = require('./transpiler');
const { renderInternalPage, renderGurtErrorPage, renderViewSourceHtml } = require('./internal-pages');
const { createLocalDevServer } = require('./dev-site');
const { LocalSiteService } = require('./site/service');
const { isSiteHost: isFlumiplusSiteHost } = require('./site/data');

app.setName('Flumi Plus');
if (process.platform === 'win32') {
  try { app.setAppUserModelId('com.gurted.flumiplus'); } catch {}
}

// Must run before app ready
protocol.registerSchemesAsPrivileged([
  {
    // standard: false is required so Chromium's GURL keeps non-default ports (:39999 etc.)
    // on non-special schemes. location.host/port/pathname, relative links/subresources and fetch all work.
    scheme: 'gurt',
    privileges: { standard: false, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, allowServiceWorkers: false }
  },
  {
    scheme: 'flumi',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }
]);

// Single instance lock (allow smoke tests to run isolated)
if (process.env.FLUMI_SMOKE !== '1') {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  }
}
if (process.env.FLUMI_USER_DATA_DIR) {
  try { app.setPath('userData', path.resolve(process.env.FLUMI_USER_DATA_DIR)); } catch (e) { console.error('set userData failed:', e); }
}

const isDev = !app.isPackaged;
const preloadDir = __dirname.includes('app.asar')
  ? path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), '..', 'preload')
  : path.join(__dirname, '..', 'preload');
const shellPreloadPath = path.join(preloadDir, 'shell-preload.js');
const gurtPreloadPath = path.join(preloadDir, 'gurt-preload.js');
const webviewPreloadUrl = pathToFileURL(gurtPreloadPath).toString();
const rendererHtmlPath = path.join(__dirname, '..', 'renderer', 'index.html');
const iconPngPath = path.resolve(__dirname, '..', '..', 'build', 'icon.png');

const state = {
  store: null,
  certStore: null,
  dnsResolver: null,
  gurtClient: null,
  localDnsServer: null,
  localDnsPort: 0,
  localDevServer: null,
  siteService: null,
  bypassHosts: new Set(),
  incognitoPartitions: new Set(),
  managedSessions: new Set(),
  tlsInfoByOrigin: new Map(), // originKey -> tls info + meta
  rawHtmlCache: new Map(), // normalized key -> raw html
  upstreamProbe: { result: null, time: 0, promise: null },
  windows: new Set(),
  activeDownloadItems: new Map(), // id -> DownloadItem
  incognitoCrumbsStore: null,
  quitting: false
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function gurtOrigin(u) {
  return u.protocol + '//' + String(u.host || '').toLowerCase();
}

function normalizeGurtKey(u) {
  return u.protocol + '//' + String(u.host || '').toLowerCase() + (u.pathname || '/') + (u.search || '');
}

function safeJsonUrl(u) {
  try { return new URL(String(u || '')); } catch { return null; }
}

function parseProxyUrl(proxyStr) {
  const s = String(proxyStr || '').trim();
  if (!s) return null;
  const withScheme = /^[a-z]+:\/\//i.test(s) ? s : 'http://' + s;
  try {
    const u = new URL(withScheme);
    const type = u.protocol.startsWith('socks') ? 'socks5' : 'http';
    const port = u.port ? parseInt(u.port, 10) : (type === 'socks5' ? 1080 : 80);
    const out = { type, host: u.hostname.replace(/^\[|\]$/g, ''), port };
    if (u.username) out.username = decodeURIComponent(u.username);
    if (u.password) out.password = decodeURIComponent(u.password);
    return out;
  } catch { return null; }
}

let cachedSystemProxy = { proxy: null, at: 0 };
async function getGurtProxy(url) {
  const s = state.store.getSettings();
  const u = safeJsonUrl(url);
  const host = u ? u.hostname.toLowerCase() : '';
  const bareHost = host.replace(/^\[|\]$/g, '');
  if (bareHost === 'localhost' || host.endsWith('.localhost') || net.isIP(bareHost)) return null;
  // Built-in local virtual hosts are served by the in-process local GURT server: always connect directly
  if (BUILTIN_LOCAL_DOMAINS.includes(host) && state.localDevServer && state.localDevServer.running) return null;
  if (s.proxyMode === 'direct') return null;
  if (s.proxyMode === 'custom') return parseProxyUrl(s.proxyUrl);
  // system
  if (Date.now() - cachedSystemProxy.at < 5000) return cachedSystemProxy.proxy;
  let proxy = null;
  try {
    const res = await session.defaultSession.resolveProxy(url || 'https://example.com/');
    if (res && typeof res === 'string') {
      const entries = res.split(';').map(x => x.trim()).filter(Boolean);
      for (const e of entries) {
        const m = e.match(/^(PROXY|HTTPS|SOCKS5|SOCKS)\s+([^\s]+)$/i);
        if (m) {
          const hp = m[2].replace(/^\[/, '').split(':');
          const isSocks = /^socks/i.test(m[1]);
          proxy = { type: isSocks ? 'socks5' : 'http', host: hp[0], port: parseInt(hp[1] || (isSocks ? '1080' : '80'), 10) };
          break;
        }
      }
    }
  } catch {}
  cachedSystemProxy = { proxy, at: Date.now() };
  return proxy;
}

function effectiveDnsServer() {
  const s = state.store.getSettings();
  if (s.dnsMode === 'public') return s.upstreamDnsServer || DEFAULT_DNS_SERVER;
  if (s.dnsMode === 'custom') return s.customDnsServer || s.upstreamDnsServer || DEFAULT_DNS_SERVER;
  // local mode
  if (state.localDnsServer && state.localDnsServer.server && state.localDnsServer.server.server && state.localDnsPort) {
    return `127.0.0.1:${state.localDnsPort}`;
  }
  if (state.localDnsServer && state.localDnsPort) return `127.0.0.1:${state.localDnsPort}`;
  return s.upstreamDnsServer || DEFAULT_DNS_SERVER;
}

async function applyProxyToSessions() {
  const s = state.store.getSettings();
  const sessions = new Set([session.defaultSession, ...state.managedSessions]);
  for (const ses of sessions) {
    try {
      if (s.proxyMode === 'direct') await ses.setProxy({ mode: 'direct' });
      else if (s.proxyMode === 'custom') {
        const pu = (s.proxyUrl || '').trim();
        if (pu) await ses.setProxy({ mode: 'fixed_servers', proxyRules: pu });
        else await ses.setProxy({ mode: 'system' });
      } else await ses.setProxy({ mode: 'system' });
    } catch {}
  }
}

function dedupeDownloadPath(dir, filename) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  const cleanName = String(filename || 'download').replace(/[\\/:*?"<>|]/g, '_');
  let candidate = path.join(dir, cleanName);
  const ext = path.extname(cleanName);
  const base = path.basename(cleanName, ext);
  let i = 1;
  while (fs.existsSync(candidate) && i < 1000) {
    candidate = path.join(dir, `${base} (${i})${ext}`);
    i++;
  }
  return candidate;
}

function notifyAllWindows(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    try { if (!win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, payload); } catch {}
  }
}

function notifyShellWindows(channel, payload) {
  for (const win of state.windows) {
    try { if (!win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, payload); } catch {}
  }
}

function pushDownloadsEvent() {
  const list = state.store.listDownloads();
  const activeCount = list.filter(d => d.state === 'progressing').length;
  notifyShellWindows('downloads:event', { downloads: list, activeCount });
}

function installDownloadHook(ses) {
  if (ses.__flumiDownloadHook) return;
  ses.__flumiDownloadHook = true;
  ses.on('will-download', (event, item, webContentsRef) => {
    const s = state.store.getSettings();
    let id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    if (!s.downloadConfirmation) {
      const dir = s.downloadDir || app.getPath('downloads');
      item.setSavePath(dedupeDownloadPath(dir, item.getFilename()));
    }
    state.activeDownloadItems.set(id, item);
    const entry = {
      id,
      filename: item.getFilename(),
      url: item.getURL(),
      savePath: item.getSavePath() || '',
      totalBytes: item.getTotalBytes() || 0,
      receivedBytes: item.getReceivedBytes() || 0,
      state: 'progressing',
      startTime: Date.now(),
      endTime: null
    };
    state.store.upsertDownload(entry);
    pushDownloadsEvent();

    item.on('updated', (_e, st) => {
      const cur = state.store.listDownloads().find(d => d.id === id) || entry;
      state.store.upsertDownload(Object.assign({}, cur, {
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        savePath: item.getSavePath() || cur.savePath,
        state: st === 'interrupted' ? 'interrupted' : 'progressing'
      }));
      pushDownloadsEvent();
    });
    item.once('done', (_e, st) => {
      const cur = state.store.listDownloads().find(d => d.id === id) || entry;
      state.store.upsertDownload(Object.assign({}, cur, {
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes() || item.getReceivedBytes(),
        savePath: item.getSavePath() || cur.savePath,
        state: st === 'completed' ? 'completed' : st === 'cancelled' ? 'cancelled' : 'interrupted',
        endTime: Date.now()
      }));
      state.activeDownloadItems.delete(id);
      pushDownloadsEvent();
    });
    void webContentsRef;
  });
}

function setupSession(ses, isIncognito) {
  if (!ses) return;
  state.managedSessions.add(ses);
  if (isIncognito) {
    try { state.incognitoPartitions.add(ses.getPartition()); } catch {}
  }
  try { ses.protocol.unhandle('gurt'); } catch {}
  try { ses.protocol.unhandle('flumi'); } catch {}
  try { ses.protocol.unhandle('https'); } catch {}
  ses.protocol.handle('gurt', (request) => handleGurtRequest(request, isIncognito));
  ses.protocol.handle('flumi', (request) => handleFlumiRequest(request, isIncognito));
  ses.protocol.handle('https', (request) => handleHttpsRequest(request));
  installDownloadHook(ses);
  applyProxyToSessionSingle(ses);
}

/**
 * HTTPS bridge:
 * - https://flumiplus.com (and *.flumiplus.com) is served by the built-in LocalSiteService
 *   over a genuine loopback TLS 1.3 connection with strict X.509 + hostname verification.
 * - All other https:// requests are passed straight through to Chromium's network stack.
 */
async function handleHttpsRequest(request) {
  const u = safeJsonUrl(request.url);
  if (u && u.protocol === 'https:' && isFlumiplusSiteHost(u.hostname)) {
    if (!state.siteService || !state.siteService.running) {
      try {
        if (!state.siteService) state.siteService = new LocalSiteService({ certificateStore: state.certStore, preferredPort: 18443 });
        await state.siteService.start();
      } catch (e) {
        return new Response('Flumi Plus 本地站点服务启动失败: ' + e.message, { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
    }
    try {
      const method = String(request.method || 'GET').toUpperCase();
      let body;
      if (method !== 'GET' && method !== 'HEAD') {
        try { body = Buffer.from(await request.arrayBuffer()); } catch (_) { body = Buffer.alloc(0); }
      }
      const resp = await state.siteService.fetchViaHttps(u, {
        method,
        headers: request.headers,
        body,
        timeoutMs: 20000
      });
      const headers = Object.assign({}, resp.headers || {});
      delete headers['content-length'];
      delete headers['transfer-encoding'];
      delete headers['connection'];
      headers['access-control-allow-origin'] = '*';
      const status = resp.statusCode >= 200 && resp.statusCode < 600 ? resp.statusCode : 200;
      const opts = { status, headers };
      if (status !== 204 && status !== 304) return new Response(resp.body, opts);
      return new Response(null, opts);
    } catch (err) {
      const msg = (err && err.message) || String(err);
      const html = '<!doctype html><html><head><meta charset="utf-8"><title>HTTPS 连接失败</title></head><body style="font-family:system-ui,sans-serif;padding:40px;background:#0f172a;color:#f8fafc"><h2 style="color:#f87171">无法通过 HTTPS 访问 flumiplus.com</h2><p>' + String(msg).replace(/</g, '&lt;') + '</p><p style="color:#94a3b8;font-size:13px">本页面由 Flumi Plus 本地 HTTPS 桥接返回，TLS 证书严格校验失败时会显示此提示。</p><p><a style="color:#38bdf8" href="gurt://flumiplus.com/">改用 gurt://flumiplus.com 访问</a></p></body></html>';
      return new Response(html, { status: 502, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
  }

  const { net: electronNet } = require('electron');
  try {
    return await electronNet.fetch(request, { bypassCustomProtocolHandlers: true });
  } catch (err) {
    throw err;
  }
}

async function applyProxyToSessionSingle(ses) {
  const s = state.store.getSettings();
  try {
    if (s.proxyMode === 'direct') await ses.setProxy({ mode: 'direct' });
    else if (s.proxyMode === 'custom' && s.proxyUrl) await ses.setProxy({ mode: 'fixed_servers', proxyRules: s.proxyUrl });
    else await ses.setProxy({ mode: 'system' });
  } catch {}
}

// ---------------------------------------------------------------------------
// GURT & Flumi Protocol Handlers
// ---------------------------------------------------------------------------

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Flumi/1.0 GURT/1.0.0';
const OFFICIAL_UA = `GURT-Client/${GURT_VERSION}`;

function buildForwardHeaders(request, s) {
  const out = {
    accept: request.headers.get('accept') || '*/*',
    'accept-language': request.headers.get('accept-language') || 'zh-CN,zh;q=0.9,en;q=0.8',
    'user-agent': s.userAgentMode === 'official' ? OFFICIAL_UA : BROWSER_UA
  };
  for (const k of ['content-type', 'range', 'if-none-match', 'if-modified-since', 'origin']) {
    const v = request.headers.get(k);
    if (v) out[k] = v;
  }
  return out;
}

function localConnectPortOverride(u) {
  if (u.port && Number(u.port) !== DEFAULT_PORT) return undefined;
  const host = u.hostname.toLowerCase();
  const isBuiltin = BUILTIN_LOCAL_DOMAINS.includes(host);
  if (!isBuiltin) return undefined;
  if (state.localDevServer && state.localDevServer.running && state.localDevServer.port && state.localDevServer.port !== DEFAULT_PORT) {
    return state.localDevServer.port;
  }
  return undefined;
}

async function fetchGurtTextForTranspiler(absUrl) {
  try {
    const u = safeJsonUrl(absUrl);
    if (!u || u.protocol !== 'gurt:') return null;
    const insecureTls = state.bypassHosts.has(u.hostname.toLowerCase());
    const resp = await state.gurtClient.request(u.href, {
      method: 'GET',
      followRedirects: true,
      insecureTls,
      connectPort: localConnectPortOverride(u),
      timeoutMs: 12000,
      headers: { accept: 'text/css,text/plain,*/*', 'user-agent': state.store.getSettings().userAgentMode === 'official' ? OFFICIAL_UA : BROWSER_UA }
    });
    if (resp.statusCode >= 200 && resp.statusCode < 300) return resp.text();
    return null;
  } catch { return null; }
}

async function fetchSubresourceHtml(url, followRedirects = false) {
  const u = safeJsonUrl(url);
  if (!u || u.protocol !== 'gurt:') throw new GurtError('ERR_INVALID_URL', '无效的 GURT 地址');
  const insecureTls = state.bypassHosts.has(u.hostname.toLowerCase()) || state.store.getSettings().verifyTls === false;
  return state.gurtClient.request(u.href, {
    method: 'GET',
    followRedirects,
    insecureTls,
    connectPort: localConnectPortOverride(u),
    timeoutMs: 20000,
    headers: { accept: 'text/html,*/*', 'user-agent': state.store.getSettings().userAgentMode === 'official' ? OFFICIAL_UA : BROWSER_UA }
  });
}

async function handleGurtRequest(request, isIncognito) {
  const u = safeJsonUrl(request.url);
  const t0 = Date.now();
  const s = state.store.getSettings();
  const secFetchDest = (request.headers.get('sec-fetch-dest') || '').toLowerCase();
  const acceptHeader = request.headers.get('accept') || '';
  const isDocumentReq = secFetchDest === 'document' || secFetchDest === 'iframe' || (!secFetchDest && acceptHeader.includes('text/html'));

  if (!u || u.protocol !== 'gurt:') {
    return new Response(renderGurtErrorPage({ code: 'ERR_INVALID_URL', message: '无效的 GURT URL', url: request.url, host: '' }), {
      status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }
    });
  }
  u.hash = '';
  const reqUrl = u.href;
  const hostLower = u.hostname.toLowerCase();
  const insecureTls = state.bypassHosts.has(hostLower);
  const method = String(request.method || 'GET').toUpperCase();
  if (process.env.FLUMI_SMOKE === '1') console.log('[GURT-REQ]', method, reqUrl, secFetchDest || '-');

  let bodyBuf = undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    try {
      const ab = await request.arrayBuffer();
      bodyBuf = Buffer.from(ab || new ArrayBuffer(0));
    } catch { bodyBuf = Buffer.alloc(0); }
  }

  const logEntry = (fields) => {
    const entry = Object.assign({
      url: reqUrl,
      method,
      type: secFetchDest || (isDocumentReq ? 'document' : 'other'),
      protocol: `GURT/${GURT_VERSION}`,
      timeMs: Date.now() - t0,
      timestamp: Date.now()
    }, fields);
    state.store.logNetwork(entry);
    const logged = state.store.networkLog[state.store.networkLog.length - 1] || entry;
    notifyShellWindows('network-event', logged);
  };

  try {
    const resp = await state.gurtClient.request(reqUrl, {
      method,
      headers: buildForwardHeaders(request, s),
      body: bodyBuf,
      followRedirects: false,
      insecureTls,
      connectPort: localConnectPortOverride(u),
      userAgent: s.userAgentMode === 'official' ? OFFICIAL_UA : BROWSER_UA,
      timeoutMs: 25000
    });

    // TLS info cached per origin for security bubble & DevTools Security tab
    const originKey = gurtOrigin(u);
    state.tlsInfoByOrigin.set(originKey, Object.assign({}, resp.tlsInfo || {}, {
      verified: !insecureTls && s.verifyTls !== false,
      bypassed: insecureTls || s.verifyTls === false,
      servername: u.hostname,
      remoteAddress: resp.remoteAddress || '',
      remotePort: resp.remotePort || resp.statusCode && (u.port ? Number(u.port) : DEFAULT_PORT),
      cachedAt: Date.now()
    }));

    const code = resp.statusCode || 200;
    const respHeaders = resp.headers || {};
    const location = respHeaders.location;

    // Redirect handling
    if (code >= 300 && code < 400 && location) {
      const absLoc = resolveGurtUrl(reqUrl, location);
      logEntry({ status: code, statusText: resp.statusMessage || 'Redirect', size: resp.body.length, redirectTo: absLoc });
      const validRedirectCodes = [301, 302, 303, 307, 308].includes(code) ? code : 302;
      return new Response(null, {
        status: validRedirectCodes,
        headers: { location: absLoc, 'access-control-allow-origin': '*' }
      });
    }

    const ct = respHeaders['content-type'] || '';
    const contentDisposition = respHeaders['content-disposition'] || '';
    const isAttachment = /attachment/i.test(contentDisposition);
    const rawText = resp.body.toString('utf8');
    const looksHtml = /text\/html|application\/xhtml/i.test(ct) ||
      (!ct && /^\s*<!doctype html|^\s*<html/i.test(rawText)) ||
      (/^\s*(<!doctype|<html|<head|<body|<title)/i.test(rawText) && !/application\/(json|octet-stream)/i.test(ct));

    if (isDocumentReq) {
      state.rawHtmlCache.set(normalizeGurtKey(u), rawText);
      if (state.rawHtmlCache.size > 120) {
        const firstKey = state.rawHtmlCache.keys().next().value;
        state.rawHtmlCache.delete(firstKey);
      }
    }

    logEntry({
      status: code,
      statusText: resp.statusMessage || '',
      size: resp.body.length,
      headers: respHeaders,
      remoteAddress: (resp.remoteAddress || '') + (resp.remotePort ? ':' + resp.remotePort : ''),
      tlsInfo: resp.tlsInfo || null,
      bodyPreview: looksHtml || /^text\/|json|javascript|xml/i.test(ct) ? rawText.slice(0, 4096) : `[二进制数据 ${resp.body.length} 字节]`
    });

    if (isAttachment) {
      return new Response(resp.body, {
        status: code >= 200 && code < 600 ? code : 200,
        headers: {
          'content-type': ct || 'application/octet-stream',
          'content-disposition': contentDisposition || 'attachment',
          'access-control-allow-origin': '*'
        }
      });
    }

    if (looksHtml && (isDocumentReq || !ct || !/json|image|font|audio|video|javascript|octet-stream|css/i.test(ct))) {
      const finalUrl = resp.url || reqUrl;
      try {
        const result = await transpileGurtHtml(rawText, finalUrl, fetchGurtTextForTranspiler);
        let html = result.html;
        if (!s.luaEnabled) html = html.replace(/<script type="gurt-lua"[^>]*>[\s\S]*?<\/script>/gi, '');
        if (!isIncognito && isDocumentReq) {
          try { state.store.indexPage({ url: reqUrl, title: result.title || u.hostname, snippet: result.textSnippet }); } catch {}
        }
        return new Response(html, {
          status: code >= 200 && code < 600 ? code : 200,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'access-control-allow-origin': '*',
            'cache-control': 'no-cache',
            'x-gurt-server': 'Flumi-Plus'
          }
        });
      } catch (transErr) {
        console.error('Transpile error for', reqUrl, transErr);
        return new Response(rawText, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'access-control-allow-origin': '*' } });
      }
    }

    const outHeaders = {
      'content-type': ct || (/\.png$/i.test(u.pathname) ? 'image/png' : /\.css$/i.test(u.pathname) ? 'text/css; charset=utf-8' : 'application/octet-stream'),
      'access-control-allow-origin': '*',
      'cache-control': 'public, max-age=30'
    };
    if (contentDisposition) outHeaders['content-disposition'] = contentDisposition;
    return new Response(resp.body, { status: code >= 200 && code < 600 ? code : 200, headers: outHeaders });
  } catch (err) {
    const code = (err && err.code) || 'ERR_CONNECTION_FAILED';
    const msg = (err && err.message) || String(err);
    if (process.env.FLUMI_SMOKE === '1') console.log('[GURT-ERR]', reqUrl, code, msg);
    logEntry({ status: 0, statusText: code, size: 0, error: msg });
    const isCert = code.indexOf('ERR_CERT_') === 0;
    const html = renderGurtErrorPage({
      code,
      message: msg,
      url: reqUrl,
      host: u.host || u.hostname,
      canBypassCert: isCert
    });
    return new Response(html, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
    });
  }
}

async function handleFlumiRequest(request) {
  const u = safeJsonUrl(request.url);
  const name = ((u && u.hostname) || (u && u.pathname ? u.pathname.replace(/\//g, '') : '') || 'newtab').toLowerCase();
  const query = {};
  if (u) for (const [k, v] of u.searchParams.entries()) query[k] = v;

  if (name === 'view-source') {
    const targetUrl = query.url || '';
    let rawHtml = '';
    try {
      const tu = safeJsonUrl(targetUrl);
      if (tu) {
        rawHtml = state.rawHtmlCache.get(normalizeGurtKey(tu)) || state.rawHtmlCache.get(tu.href) || '';
        if (!rawHtml && tu.protocol === 'gurt:') {
          const resp = await fetchSubresourceHtml(targetUrl, true);
          rawHtml = resp.body.toString('utf8');
        }
      }
      if (!rawHtml) rawHtml = `<!-- 暂无缓存源码：${targetUrl || '未指定 URL'} -->`;
    } catch (e) {
      rawHtml = `<!-- 获取源码失败: ${e.message} -->`;
    }
    return new Response(renderViewSourceHtml(targetUrl, rawHtml), {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
    });
  }

  try {
    const html = renderInternalPage(name, query, { settings: state.store.getSettings() });
    return new Response(html, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
    });
  } catch (e) {
    return new Response(`<h1>Internal page error</h1><pre>${e.message}</pre>`, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
}

// ---------------------------------------------------------------------------
// Local GURT services (DNS server + demo server)
// ---------------------------------------------------------------------------

async function startLocalDnsIfNeeded() {
  const s = state.store.getSettings();
  if (!s.localDnsEnabled) return;
  if (state.localDnsServer) return;
  const srv = new GurtDnsServer({
    certificateStore: state.certStore,
    getLocalRecords: () => state.store.getLocalDnsRecords(),
    getUpstreamDnsServer: () => state.store.getSettings().upstreamDnsServer || DEFAULT_DNS_SERVER,
    getProxy: (url) => getGurtProxy(url),
    upstreamTimeoutMs: 4200
  });
  try {
    const r = await srv.listen(s.localDnsPort || 14878, '127.0.0.1');
    state.localDnsServer = srv;
    state.localDnsPort = r.port;
  } catch (e) {
    console.error('Failed to start local GURT DNS server:', e.message);
    try { await srv.close(); } catch {}
  }
}

async function startLocalDevServerIfNeeded() {
  const s = state.store.getSettings();
  if (!s.localServerEnabled) return;
  if (state.localDevServer && state.localDevServer.running) return;
  state.localDevServer = createLocalDevServer({
    certificateStore: state.certStore,
    store: state.store,
    getUpstreamServer: () => state.store.getSettings().upstreamDnsServer,
    getUpstreamStatus: () => state.upstreamProbe.result || {},
    getDnsInfo: () => {
      const ds = state.store.getSettings();
      return {
        mode: ds.dnsMode,
        modeLabel: ds.dnsMode === 'local' ? '内置本地解析器' : ds.dnsMode === 'public' ? '官方公共 DNS' : '自定义 DNS',
        effectiveServer: effectiveDnsServer(),
        localPort: state.localDnsPort,
        localRunning: !!(state.localDnsServer && state.localDnsPort),
        localServerRunning: !!(state.localDevServer && state.localDevServer.running),
        localServerPort: state.localDevServer ? state.localDevServer.port : 0,
        cacheSize: state.dnsResolver.getCachedEntries().length
      };
    }
  });
  try {
    await state.localDevServer.start(s.localServerPort || DEFAULT_PORT);
  } catch (e) {
    console.error('Failed to start local GURT dev server:', e.message);
  }
}

async function applySettings(patch = {}) {
  const prev = state.store.getSettings();
  const next = state.store.updateSettings(patch);

  if (prev.verifyTls !== next.verifyTls || prev.proxyMode !== next.proxyMode || prev.proxyUrl !== next.proxyUrl || prev.dnsMode !== next.dnsMode) {
    state.gurtClient.closeAll();
    state.gurtClient.setOption('verifyTls', next.verifyTls);
  }

  // DNS changes
  const dnsKeys = ['dnsMode', 'customDnsServer', 'upstreamDnsServer', 'localDnsEnabled', 'localDnsPort'];
  if (dnsKeys.some(k => prev[k] !== next[k])) {
    if (!next.localDnsEnabled && state.localDnsServer) {
      try { await state.localDnsServer.close(); } catch {}
      state.localDnsServer = null;
      state.localDnsPort = 0;
    } else if (next.localDnsEnabled) {
      await startLocalDnsIfNeeded();
    }
    state.dnsResolver.setDnsServer(effectiveDnsServer());
    state.dnsResolver.clearCache();
    if (state.localDnsServer) state.localDnsServer.clearCaches();
    state.upstreamProbe.time = 0;
  }

  // Local dev server port change
  if (prev.localServerPort !== next.localServerPort && state.localDevServer && state.localDevServer.running) {
    try { await state.localDevServer.restart(next.localServerPort); } catch {}
  }
  if (next.localServerEnabled && (!state.localDevServer || !state.localDevServer.running)) {
    await startLocalDevServerIfNeeded();
  } else if (!next.localServerEnabled && state.localDevServer && state.localDevServer.running) {
    await state.localDevServer.stop();
  }

  if (prev.proxyMode !== next.proxyMode || prev.proxyUrl !== next.proxyUrl) {
    await applyProxyToSessions();
    cachedSystemProxy.at = 0;
  }

  notifyShellWindows('settings:changed', next);
  return next;
}

async function probeUpstreamDns(force = false) {
  const now = Date.now();
  if (!force && state.upstreamProbe.result && now - state.upstreamProbe.time < 45000) return state.upstreamProbe.result;
  if (state.upstreamProbe.promise && !force) return state.upstreamProbe.promise;

  const run = (async () => {
    const upstreamStr = state.store.getSettings().upstreamDnsServer || DEFAULT_DNS_SERVER;
    const parsed = parseDnsServer(upstreamStr);
    const urlHost = net.isIPv6(parsed.host) ? `[${parsed.host}]` : parsed.host;
    const url = `gurt://${urlHost}${parsed.port !== DEFAULT_PORT ? ':' + parsed.port : ''}/resolve-full`;
    const client = new GurtClient({
      certificateStore: state.certStore,
      verifyTls: state.store.getSettings().verifyTls,
      timeoutMs: 3600,
      connectTimeoutMs: 3600,
      handshakeTimeoutMs: 3000,
      enablePool: false,
      getProxy: (u) => getGurtProxy(u)
    });
    const t0 = Date.now();
    let result;
    try {
      const resp = await client.request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': OFFICIAL_UA },
        body: JSON.stringify({ domain: 'gurted.web' }),
        timeoutMs: 3600
      });
      const latencyMs = Date.now() - t0;
      if (resp.statusCode === 200) {
        let count = 0;
        try { const j = JSON.parse(resp.text()); count = Array.isArray(j.records) ? j.records.length : 0; } catch {}
        result = { ok: true, latencyMs, recordsCount: count, server: upstreamStr, checkedAt: Date.now() };
      } else {
        result = { ok: false, error: `上游返回 HTTP/GURT 状态码 ${resp.statusCode}`, latencyMs, server: upstreamStr, checkedAt: Date.now() };
      }
    } catch (e) {
      const msg = e && e.code ? `${e.code}` : String(e && e.message || e);
      result = { ok: false, error: msg.slice(0, 160), server: upstreamStr, checkedAt: Date.now() };
    } finally {
      client.closeAll();
    }
    state.upstreamProbe.result = result;
    state.upstreamProbe.time = Date.now();
    return result;
  })();

  state.upstreamProbe.promise = run;
  try { return await run; } finally { state.upstreamProbe.promise = null; }
}

// ---------------------------------------------------------------------------
// Windows & Shortcuts & Context Menu
// ---------------------------------------------------------------------------

function isShortcutInput(input) {
  if (input.type !== 'keyDown') return false;
  return true;
}

function attachShortcutHandler(wc, getHostWc) {
  if (process.env.FLUMI_SMOKE === '1') return; // Deterministic automated runs: ignore real user keyboard shortcuts
  if (wc.__flumiShortcutHook) return;
  wc.__flumiShortcutHook = true;
  wc.on('before-input-event', (event, input) => {
    if (!isShortcutInput(input)) return;
    const ctrl = input.control || input.meta;
    const key = String(input.key || '').toLowerCase();
    const code = String(input.code || '');

    const send = (action, arg) => {
      event.preventDefault();
      const hostWc = getHostWc();
      if (hostWc && !hostWc.isDestroyed()) hostWc.send('shortcut', action, arg);
    };

    if (key === 'f12') {
      if (input.shiftKey) return send('devtools-chromium');
      return send('devtools-flumi');
    }
    if (key === 'f11') return send('fullscreen');
    if (key === 'f5') return send(input.shiftKey || ctrl ? 'hard-reload' : 'reload');
    if (input.alt && !ctrl) {
      if (key === 'arrowleft' || code === 'ArrowLeft') return send('back');
      if (key === 'arrowright' || code === 'ArrowRight') return send('forward');
      if (key === 'home' || code === 'Home') return send('home');
    }
    if (!ctrl) return;

    // Never intercept edit clipboard/select-all shortcuts
    if (!input.shiftKey && !input.alt && ['a', 'c', 'v', 'x', 'z', 'y'].includes(key)) return;

    if (input.shiftKey) {
      switch (key) {
        case 't': return send('reopen-closed-tab');
        case 'n': return send('new-incognito-window');
        case 'b': return send('toggle-bookmarks-bar');
        case 'i': return send('devtools-chromium');
        case 'r': return send('hard-reload');
        case 'tab': return send('prev-tab');
        default: return;
      }
    }

    switch (key) {
      case 't': return send('new-tab');
      case 'w': return send('close-tab');
      case 'n': return send('new-window');
      case 'l': return send('focus-omnibox');
      case 'r': return send('reload');
      case 'd': return send('bookmark');
      case 'f': return send('find');
      case 'h': return send('history');
      case 'j': return send('downloads');
      case 'u': return send('view-source');
      case 'p': return send('print');
      case '=': case '+': return send('zoom-in');
      case '-': return send('zoom-out');
      case '0': return send('zoom-reset');
      case 'tab': return send('next-tab');
      default:
        if (/^[1-9]$/.test(key)) return send('switch-tab-index', parseInt(key, 10) - 1);
    }
  });
}

function setupWebContentsHooks() {
  app.on('web-contents-created', (_e, contents) => {
    const type = contents.getType();
    if (type === 'webview') {
      attachShortcutHandler(contents, () => contents.hostWebContents);

      contents.setWindowOpenHandler(({ url, disposition }) => {
        const hostWc = contents.hostWebContents;
        if (url && url !== 'about:blank' && hostWc && !hostWc.isDestroyed()) {
          if (disposition === 'new-window') hostWc.send('shortcut', 'open-in-new-window', url);
          else hostWc.send('shortcut', 'open-url-new-tab', url);
        }
        return { action: 'deny' };
      });

      contents.on('will-navigate', (event, url) => {
        if (/^(gurt|flumi|https?|file|about|data|blob):/i.test(url)) return;
        event.preventDefault();
        if (/^https?:/i.test(url)) shell.openExternal(url);
      });

      contents.on('context-menu', (_event, params) => {
        const hostWc = contents.hostWebContents;
        if (!hostWc || hostWc.isDestroyed()) return;
        hostWc.send('guest-context-menu', {
          x: params.x,
          y: params.y,
          linkURL: params.linkURL || '',
          srcURL: params.srcURL || '',
          mediaType: params.mediaType || '',
          selectionText: params.selectionText || '',
          isEditable: !!params.isEditable,
          pageURL: params.pageURL || contents.getURL() || '',
          frameURL: params.frameURL || '',
          editFlags: params.editFlags || null,
          canGoBack: contents.canGoBack(),
          canGoForward: contents.canGoForward(),
          webContentsId: contents.id
        });
      });

      // Certificate error on https/http subresources or pages (GURT handled by our own error page)
      contents.on('certificate-error', (event, url, error, _cert, callback) => {
        if (/^https?:/i.test(url)) {
          event.preventDefault();
          callback(false);
        } else {
          event.preventDefault();
          callback(true);
        }
      });
    } else if (type === 'window') {
      contents.setWindowOpenHandler(({ url }) => {
        if (/^https?:/i.test(url)) shell.openExternal(url);
        return { action: 'deny' };
      });
    }
  });
}

function createWindow(opts = {}) {
  const incognito = !!opts.incognito;
  const partition = incognito ? `incognito-${Date.now()}-${Math.floor(Math.random() * 1e5)}` : 'persist:flumi';
  if (incognito) state.incognitoPartitions.add(partition);

  // Ensure session for this partition has GURT handlers before webview loads
  const ses = session.fromPartition(partition);
  setupSession(ses, incognito);

  const win = new BrowserWindow({
    width: opts.width || 1366,
    height: opts.height || 860,
    minWidth: 760,
    minHeight: 520,
    frame: process.platform === 'darwin' ? true : false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : undefined,
    icon: iconPngPath,
    autoHideMenuBar: true,
    backgroundColor: '#dee1e6',
    show: process.env.FLUMI_SMOKE === '1' ? true : true,
    title: incognito ? 'Flumi Plus（无痕模式）' : 'Flumi Plus',
    webPreferences: {
      preload: shellPreloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
      spellcheck: false
    }
  });

  state.windows.add(win);
  win.on('closed', () => { state.windows.delete(win); });

  win.webContents.on('did-finish-load', () => {
    attachShortcutHandler(win.webContents, () => win.webContents);
    win.webContents.send('settings:changed', state.store.getSettings());
  });
  attachShortcutHandler(win.webContents, () => win.webContents);

  win.loadFile(rendererHtmlPath, {
    query: {
      incognito: incognito ? '1' : '0',
      partition,
      preload: webviewPreloadUrl,
      platform: process.platform,
      url: opts.url || ''
    }
  });

  return win;
}

// ---------------------------------------------------------------------------
// IPC Registration
// ---------------------------------------------------------------------------

function registerIpcHandlers() {
  const store = state.store;
  const certStore = state.certStore;
  const dns = state.dnsResolver;

  // Generic helpers
  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:update', (_e, patch) => applySettings(patch || {}));
  ipcMain.handle('settings:set', (_e, patch) => applySettings(patch || {}));

  // Bookmarks
  ipcMain.handle('bookmarks:list', () => store.listBookmarks());
  ipcMain.handle('bookmarks:add', (_e, bm) => { store.addBookmark(bm || {}); return store.listBookmarks(); });
  ipcMain.handle('bookmarks:remove', (_e, idOrUrl) => { store.removeBookmark(idOrUrl); return store.listBookmarks(); });
  ipcMain.handle('bookmarks:update', (_e, payload) => {
    const p = payload || {};
    if (p.id && p.patch) store.updateBookmark(p.id, p.patch);
    else if (p.id) { const { id, ...rest } = p; store.updateBookmark(id, rest); }
    return store.listBookmarks();
  });
  ipcMain.handle('bookmarks:toggle', (_e, { title, url } = {}) => {
    if (!url) return { bookmarked: false, bookmarks: store.listBookmarks() };
    if (store.isBookmarked(url)) {
      store.removeBookmark(url);
      return { bookmarked: false, bookmarks: store.listBookmarks() };
    }
    store.addBookmark({ title: title || url, url, folder: '' });
    return { bookmarked: true, bookmarks: store.listBookmarks() };
  });

  // History
  ipcMain.handle('history:list', (_e, filter) => store.listHistory(typeof filter === 'string' ? filter : undefined));
  ipcMain.handle('history:add', (_e, item) => {
    const it = item || {};
    // Merge rapid duplicate visits of the same URL (e.g. title update shortly after navigation)
    const now = Date.now();
    const dup = store.history.find(h => h.url === it.url && Math.abs(now - h.visitTime) < 5000);
    if (dup) {
      dup.title = it.title || dup.title;
      if (it.favicon) dup.favicon = it.favicon;
      dup.visitTime = now;
      store.history.sort((a, b) => b.visitTime - a.visitTime);
      store._debouncedWrite('history', store.historyFile, () => store.history);
      return dup;
    }
    return store.addHistory(it);
  });
  ipcMain.handle('history:remove', (_e, id) => { store.removeHistory(id); return true; });
  ipcMain.handle('history:clear', (_e, beforeTs) => { store.clearHistory(typeof beforeTs === 'number' ? beforeTs : undefined); return true; });

  // Downloads
  ipcMain.handle('downloads:list', () => store.listDownloads());
  ipcMain.handle('downloads:clear', () => { store.clearFinishedDownloads(); pushDownloadsEvent(); return store.listDownloads(); });
  const findDownload = (idOrObj) => {
    const id = typeof idOrObj === 'object' && idOrObj ? idOrObj.id : idOrObj;
    return store.listDownloads().find(d => d.id === id) || null;
  };
  const openDownload = (arg) => {
    const d = findDownload(arg);
    if (d && d.savePath && fs.existsSync(d.savePath)) shell.openPath(d.savePath);
  };
  ipcMain.handle('downloads:open', (_e, arg) => { openDownload(arg); return true; });
  ipcMain.handle('downloads:openPath', (_e, arg) => { openDownload(arg); return true; });
  ipcMain.handle('downloads:showInFolder', (_e, arg) => {
    const d = findDownload(arg);
    if (d && d.savePath && fs.existsSync(d.savePath)) shell.showItemInFolder(d.savePath);
    return true;
  });
  ipcMain.handle('downloads:cancel', (_e, arg) => {
    const id = typeof arg === 'object' && arg ? arg.id : arg;
    const item = state.activeDownloadItems.get(id);
    if (item) { try { item.cancel(); } catch {} }
    return true;
  });

  // DNS
  ipcMain.handle('dns:status', () => {
    const s = store.getSettings();
    return {
      mode: s.dnsMode,
      effectiveServer: effectiveDnsServer(),
      localEnabled: !!s.localDnsEnabled,
      localRunning: !!(state.localDnsServer && state.localDnsPort),
      localPort: state.localDnsPort,
      localServerRunning: !!(state.localDevServer && state.localDevServer.running),
      localServerPort: state.localDevServer ? state.localDevServer.port : 0,
      localServerEnabled: !!s.localServerEnabled,
      upstream: state.upstreamProbe.result,
      stats: dns.stats,
      localStats: state.localDnsServer ? state.localDnsServer.stats : null
    };
  });
  ipcMain.handle('dns:records:get', () => {
    const user = store.getUserDnsRecords();
    const all = store.getLocalDnsRecords();
    return { user, all, builtin: BUILTIN_LOCAL_DOMAINS.slice() };
  });
  ipcMain.handle('dns:records:set', (_e, payload) => {
    if (payload && typeof payload === 'object' && !payload.domain && !payload.key) {
      // Bulk replace user records
      store.userDnsRecords = Object.assign({}, payload);
      try { fs.writeFileSync(store.dnsRecordsFile, JSON.stringify(store.userDnsRecords, null, 2)); } catch {}
      dns.clearCache();
      if (state.localDnsServer) state.localDnsServer.clearCaches();
      return store.getUserDnsRecords();
    }
    const domain = (payload && (payload.domain || payload.key)) || '';
    const value = payload && (payload.value !== undefined ? payload.value : payload.ip);
    store.setUserDnsRecord(domain, value);
    dns.clearCache();
    if (state.localDnsServer) state.localDnsServer.clearCaches();
    return store.getUserDnsRecords();
  });
  ipcMain.handle('dns:records:add', (_e, payload) => {
    const p = typeof payload === 'string' ? { domain: payload } : (payload || {});
    const domain = p.domain || p.host || '';
    const value = p.value !== undefined ? p.value : p.ip;
    store.setUserDnsRecord(domain, value);
    dns.clearCache();
    if (state.localDnsServer) state.localDnsServer.clearCaches();
    return store.getUserDnsRecords();
  });
  ipcMain.handle('dns:records:remove', (_e, domain) => {
    store.removeUserDnsRecord(typeof domain === 'object' && domain ? domain.domain : domain);
    dns.clearCache();
    if (state.localDnsServer) state.localDnsServer.clearCaches();
    return store.getUserDnsRecords();
  });
  ipcMain.handle('dns:mode:set', (_e, mode) => applySettings({ dnsMode: mode }));
  ipcMain.handle('dns:resolveTest', async (_e, payload) => {
    const domain = typeof payload === 'string' ? payload : (payload && payload.domain) || '';
    const ignoreOverrides = !!(payload && payload.ignoreOverrides);
    try {
      const t0 = Date.now();
      const ip = await dns.resolve(domain, { ignoreOverrides, bypassCache: false });
      return { ok: true, ip, timeMs: Date.now() - t0, source: dns.dnsServer };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  });
  ipcMain.handle('dns:cache:clear', () => { dns.clearCache(); if (state.localDnsServer) state.localDnsServer.clearCaches(); return true; });
  ipcMain.handle('dns:cache:list', () => dns.getCachedEntries());
  ipcMain.handle('dns:upstream:test', (_e, force) => probeUpstreamDns(force !== false));

  // Local server
  const localServerStatus = () => ({
    enabled: store.getSettings().localServerEnabled,
    running: !!(state.localDevServer && state.localDevServer.running),
    port: state.localDevServer ? state.localDevServer.port : 0,
    preferredPort: store.getSettings().localServerPort
  });
  ipcMain.handle('localserver:status', localServerStatus);
  ipcMain.handle('localserver:toggle', async (_e, enabled) => {
    await applySettings({ localServerEnabled: enabled !== undefined ? !!enabled : !store.getSettings().localServerEnabled });
    return localServerStatus();
  });
  ipcMain.handle('localserver:restart', async (_e, opts) => {
    const p = opts && typeof opts === 'object' ? (Number(opts.port) || 4878) : (Number(opts) || 4878);
    await applySettings({ localServerEnabled: true, localServerPort: p });
    if (!state.localDevServer || !state.localDevServer.running) await startLocalDevServerIfNeeded();
    else await state.localDevServer.restart(p);
    return localServerStatus();
  });

  // Certificates
  ipcMain.handle('certs:list', () => {
    const out = [];
    const { X509Certificate } = require('crypto');
    for (const c of certStore.getCertInfoList()) out.push(c);
    for (const u of certStore.getUserCAList()) {
      let validFrom = '', validTo = u.validTo || '', fingerprint = u.id;
      try { const x = new X509Certificate(u.pem || ''); validFrom = x.validFrom; } catch {}
      out.push({ id: u.id, name: u.name || u.subject, subject: u.subject, issuer: u.issuer, validFrom, validTo: u.validTo || validTo, fingerprint, builtin: false });
    }
    return out;
  });
  ipcMain.handle('certs:importDialog', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, {
      title: '导入根 CA 证书',
      properties: ['openFile'],
      filters: [{ name: 'PEM 证书', extensions: ['crt', 'pem', 'cer'] }]
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, error: '已取消' };
    try {
      const pem = fs.readFileSync(r.filePaths[0], 'utf8');
      const entry = certStore.addUserCA(path.basename(r.filePaths[0]), pem);
      state.gurtClient.closeAll();
      return { ok: true, cert: entry };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('certs:importPem', (_e, { name, pem } = {}) => {
    try {
      const entry = certStore.addUserCA(name || 'Custom CA', pem);
      state.gurtClient.closeAll();
      return { ok: true, cert: entry };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('certs:remove', (_e, id) => {
    const sid = typeof id === 'object' && id ? id.id : id;
    certStore.removeUserCA(sid);
    state.gurtClient.closeAll();
    return true;
  });
  ipcMain.handle('certs:bypass:list', () => Array.from(state.bypassHosts.values()));
  ipcMain.handle('certs:bypass:clear', () => { state.bypassHosts.clear(); state.gurtClient.closeAll(); return true; });

  // App & shell
  ipcMain.handle('app:version', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8,
    gurt: GURT_VERSION,
    platform: process.platform,
    arch: process.arch
  }));
  ipcMain.handle('app:openExternal', (_e, url) => { if (/^https?:/i.test(url)) shell.openExternal(url); return true; });
  ipcMain.handle('shell:openExternal', (_e, url) => { if (/^https?:/i.test(url)) shell.openExternal(url); return true; });
  ipcMain.handle('app:openPath', (_e, p) => { if (p && fs.existsSync(p)) return shell.openPath(p); return 'not found'; });
  ipcMain.handle('shell:openPath', (_e, p) => { if (p && fs.existsSync(p)) return shell.openPath(p); return 'not found'; });
  ipcMain.handle('dialog:chooseDirectory', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
  });
  ipcMain.handle('search:index:clear', () => { store.clearSearchIndex(); return true; });

  // Window controls
  const getWin = (e) => BrowserWindow.fromWebContents(e.sender) || BrowserWindow.getFocusedWindow();
  ipcMain.handle('win:minimize', (e) => { const w = getWin(e); if (w) w.minimize(); return true; });
  ipcMain.handle('win:maximize', (e) => { const w = getWin(e); if (w) { if (w.isMaximized()) w.unmaximize(); else w.maximize(); } return w ? w.isMaximized() : false; });
  ipcMain.handle('win:close', (e) => { const w = getWin(e); if (w) w.close(); return true; });
  ipcMain.handle('win:isMaximized', (e) => { const w = getWin(e); return w ? w.isMaximized() : false; });
  ipcMain.handle('win:new', (_e, opts) => {
    createWindow({ incognito: !!(opts && opts.incognito), url: (opts && opts.url) || '' });
    return { ok: true };
  });

  // Security info for omnibox shield bubble
  ipcMain.handle('tab:securityInfo', (_e, payload) => {
    const urlStr = typeof payload === 'string' ? payload : (payload && payload.url) || '';
    const u = safeJsonUrl(urlStr);
    if (!u) return { type: 'empty' };
    if (u.protocol === 'flumi:' || urlStr.startsWith('about:')) {
      return { type: 'internal', title: 'Flumi Plus 内部页面', description: '此页面由浏览器本地生成，不传输外部数据。' };
    }
    if (u.protocol === 'https:') {
      const siteTls = state.siteService ? state.siteService.getTlsInfo(u.origin) : null;
      if (siteTls) {
        return {
          type: 'https',
          secure: true,
          verified: true,
          title: '连接是安全的',
          description: '您与此网站之间的连接使用 HTTPS（TLS 1.3 加密）保护，证书域名与信任链校验已通过。',
          origin: u.origin,
          tls: siteTls
        };
      }
      return { type: 'https', secure: true, title: '连接是安全的', description: '您与此网站之间的连接使用 HTTPS 加密保护。' };
    }
    if (u.protocol === 'http:') {
      return { type: 'http', secure: false, title: '连接不安全', description: '您与此网站之间的连接未加密（HTTP）。' };
    }
    if (u.protocol === 'gurt:') {
      const origin = gurtOrigin(u);
      const info = state.tlsInfoByOrigin.get(origin);
      const s = store.getSettings();
      if (info) {
        return {
          type: 'gurt',
          secure: !!info.verified,
          bypassed: !!info.bypassed,
          title: info.verified ? '连接是安全的' : (info.bypassed ? '证书未验证（已手动放行）' : '连接未验证'),
          description: 'GURT 协议强制使用 TLS 1.3 加密传输，ALPN 标识为 GURT/1.0。',
          origin,
          tls: info
        };
      }
      return {
        type: 'gurt',
        secure: s.verifyTls,
        title: s.verifyTls ? 'GURT 加密连接（TLS 1.3）' : 'GURT 连接（已关闭证书校验）',
        description: '加载完成后可查看完整的 TLS 证书详情。',
        origin
      };
    }
    return { type: 'other', title: u.protocol, description: urlStr };
  });

  // Lua REPL & Native DevTools & Network log
  ipcMain.handle('lua:eval', (_e, payload) => {
    const { webContentsId, code } = payload || {};
    const wc = webContents.fromId(Number(webContentsId));
    if (wc && !wc.isDestroyed()) {
      wc.send('gurt:eval-lua', String(code || ''));
      return { ok: true };
    }
    return { ok: false, error: '未找到页面渲染进程' };
  });
  ipcMain.handle('devtools:openNative', (_e, idOrPayload) => {
    const id = typeof idOrPayload === 'object' && idOrPayload ? (idOrPayload.webContentsId || idOrPayload.id) : idOrPayload;
    const wc = id ? webContents.fromId(Number(id)) : null;
    if (wc && !wc.isDestroyed()) wc.openDevTools({ mode: 'detach' });
    return true;
  });
  ipcMain.handle('network:log', (_e, sinceId) => store.getNetworkLog(sinceId));
  ipcMain.handle('network:clear', () => { store.clearNetworkLog(); return true; });

  // Page preload bridge channels (from gurt-preload.js inside webviews)
  ipcMain.handle('gurt:fetch', async (e, payload) => {
    const p = payload || {};
    try {
      const url = String(p.url || '');
      const u = safeJsonUrl(url);
      let resp;
      if (u && u.protocol === 'https:' && isFlumiplusSiteHost(u.hostname)) {
        if (!state.siteService) state.siteService = new LocalSiteService({ certificateStore: state.certStore, preferredPort: 18443 });
        if (!state.siteService.running) await state.siteService.start();
        const r = await state.siteService.fetchViaHttps(u, { method: p.method || 'GET', headers: p.headers || {}, body: p.body });
        const text = r.body.toString('utf8');
        return {
          ok: r.statusCode >= 200 && r.statusCode < 300,
          status: r.statusCode,
          statusText: r.statusMessage || '',
          headers: r.headers || {},
          body: text,
          bodyText: text,
          bodyBase64: r.body.toString('base64')
        };
      }
      if (u && (u.protocol === 'http:' || u.protocol === 'https:')) {
        // Fetch http(s) resources for GURT pages via Chromium's network stack (respects session proxy)
        const { net: electronNet } = require('electron');
        const m = String(p.method || 'GET').toUpperCase();
        const fetchOpts = { method: m, headers: p.headers || {} };
        if (m !== 'GET' && m !== 'HEAD' && p.body !== undefined && p.body !== '') fetchOpts.body = p.body;
        const r = await electronNet.fetch(url, fetchOpts);
        const buf = Buffer.from(await r.arrayBuffer());
        const text = buf.toString('utf8');
        const headers = {};
        r.headers.forEach((v, k) => { headers[k] = v; });
        return { ok: r.ok, status: r.status, statusText: r.statusText, headers, body: text, bodyText: text, bodyBase64: buf.toString('base64') };
      }
      const insecureTls = state.bypassHosts.has((u ? u.hostname.toLowerCase() : '')) || store.getSettings().verifyTls === false;
      resp = await state.gurtClient.request(url, {
        method: p.method || 'GET',
        headers: p.headers || {},
        body: p.body || '',
        followRedirects: true,
        insecureTls,
        connectPort: u ? localConnectPortOverride(u) : undefined,
        timeoutMs: 20000
      });
      const text = resp.text();
      const isText = /^text\/|json|xml|javascript|x-lua|html|svg/i.test(resp.headers['content-type'] || '') || !resp.headers['content-type'];
      return {
        ok: resp.isSuccess,
        status: resp.statusCode,
        statusText: resp.statusMessage || '',
        headers: resp.headers || {},
        body: isText ? text : resp.body.toString('base64'),
        bodyText: text,
        bodyBase64: resp.body.toString('base64')
      };
    } catch (err) {
      throw new Error((err && err.message) || String(err));
    }
  });

  ipcMain.handle('gurt:submit-form', async (_e, payload) => {
    const p = payload || {};
    try {
      const url = String(p.url || '');
      const u = safeJsonUrl(url);
      const insecureTls = u && state.bypassHosts.has(u.hostname.toLowerCase());
      const resp = await state.gurtClient.request(url, {
        method: p.method || 'POST',
        headers: { 'content-type': p.contentType || 'application/x-www-form-urlencoded', accept: 'text/html,*/*' },
        body: p.body || '',
        followRedirects: true,
        insecureTls: !!insecureTls,
        connectPort: u ? localConnectPortOverride(u) : undefined,
        timeoutMs: 20000
      });
      const finalUrl = resp.url || url;
      const raw = resp.text();
      state.rawHtmlCache.set(normalizeGurtKey(safeJsonUrl(finalUrl) || u), raw);
      const result = await transpileGurtHtml(raw, finalUrl, fetchGurtTextForTranspiler);
      state.store.indexPage({ url: finalUrl, title: result.title || finalUrl, snippet: result.textSnippet });
      return { ok: true, finalUrl, html: result.html, title: result.title, status: resp.statusCode };
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  });

  ipcMain.handle('gurt:bypass-cert', (_e, payload) => {
    const p = payload || {};
    const u = safeJsonUrl(p.url || '') || safeJsonUrl(p.origin || '');
    if (u && u.hostname) {
      state.bypassHosts.add(u.hostname.toLowerCase());
      state.gurtClient.closeAll();
    }
    return { ok: true };
  });

  ipcMain.on('clipboard:read-text', (e) => { e.returnValue = clipboard.readText(); });
  ipcMain.on('clipboard:write-text', (_e, text) => { clipboard.writeText(String(text || '')); });
  ipcMain.on('crumbs:sync', (e, action, payloadJson) => {
    let domain = 'default';
    try {
      const senderUrl = e.sender.getURL();
      const u = safeJsonUrl(senderUrl);
      if (u) domain = u.hostname || 'default';
    } catch {}
    try {
      let parts = 'default';
      try {
        const sess = e.sender.session;
        parts = sess.getPartition() || 'default';
      } catch {}
      if (parts.startsWith('incognito-')) {
        if (!state.incognitoCrumbsStore) state.incognitoCrumbsStore = new Store(path.join(app.getPath('userData'), 'crumbs-mem'), { incognito: true });
        e.returnValue = state.incognitoCrumbsStore.handleCrumbs(action, payloadJson, domain);
      } else {
        e.returnValue = store.handleCrumbs(action, payloadJson, domain);
      }
    } catch {
      e.returnValue = action === 'getAll' ? '{}' : 'null';
    }
  });
  ipcMain.on('gurt:download-url', (e, url, _filename) => {
    try {
      if (e.sender && !e.sender.isDestroyed()) e.sender.downloadURL(url);
    } catch {}
  });
  ipcMain.on('shell:print', (e) => { try { e.sender.print(); } catch {} });
}

// ---------------------------------------------------------------------------
// App Lifecycle
// ---------------------------------------------------------------------------

app.on('second-instance', (_e, argv) => {
  const win = Array.from(state.windows)[0] || BrowserWindow.getAllWindows()[0];
  const urlArg = (argv || []).find(a => /^(gurt|https?):\/\//i.test(a));
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
    if (urlArg) win.webContents.send('shortcut', 'open-url-new-tab', urlArg);
  } else if (app.isReady()) {
    createWindow({ url: urlArg || '' });
  }
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);

  const userDataDir = app.getPath('userData');
  state.store = new Store(userDataDir, { defaultDownloadDir: app.getPath('downloads') });
  state.store.localServerPortGetter = () => (state.localDevServer && state.localDevServer.port) || state.store.getSettings().localServerPort;
  state.certStore = new CertificateStore({ appDataDir: userDataDir, includeLocalDevCA: true });

  state.gurtClient = new GurtClient({
    certificateStore: state.certStore,
    verifyTls: state.store.getSettings().verifyTls,
    timeoutMs: 25000,
    connectTimeoutMs: 10000,
    handshakeTimeoutMs: 8000,
    enablePool: true,
    resolveDomain: (host) => state.dnsResolver.resolve(host),
    getProxy: (url) => getGurtProxy(url)
  });

  state.dnsResolver = new GurtDnsResolver({
    certificateStore: state.certStore,
    dnsServer: DEFAULT_DNS_SERVER,
    timeoutMs: 6000,
    getOverrides: () => {
      const base = {};
      for (const d of BUILTIN_LOCAL_DOMAINS) base[d] = '127.0.0.1';
      return Object.assign(base, state.store.getUserDnsRecords());
    },
    getProxy: (url) => getGurtProxy(url)
  });

  await startLocalDevServerIfNeeded();
  state.siteService = new LocalSiteService({ certificateStore: state.certStore, preferredPort: 18443 });
  try { await state.siteService.start(18443); } catch (e) { console.error('Failed to start local site HTTPS service:', e.message); }
  await startLocalDnsIfNeeded();
  state.dnsResolver.setDnsServer(effectiveDnsServer());

  // Protocol handlers on default session + persistent flumi session + future partitions
  setupSession(session.defaultSession, false);
  setupSession(session.fromPartition('persist:flumi'), false);
  app.on('session-created', (ses) => {
    let isIncog = false;
    try { const p = ses.getPartition() || ''; isIncog = p.startsWith('incognito-'); } catch {}
    setupSession(ses, isIncog);
  });

  setupWebContentsHooks();
  registerIpcHandlers();

  // Apply saved theme to nativeTheme
  const applyNativeTheme = (t) => {
    nativeTheme.themeSource = t === 'dark' || t === 'light' || t === 'system' ? t : 'system';
  };
  applyNativeTheme(state.store.getSettings().theme);
  state.store.onChange((type, data) => {
    if (type === 'settings' && data) applyNativeTheme(data.theme);
  });

  const argvUrl = process.argv.find(a => /^(gurt|https?):\/\//i.test(a));
  const s = state.store.getSettings();
  const initialUrl = argvUrl || (process.env.FLUMI_SMOKE === '1' ? 'flumi://newtab' : (s.startupBehavior === 'url' && s.startupUrl ? s.startupUrl : 'flumi://newtab'));
  const win = createWindow({ url: initialUrl });

  // Background upstream health probe (non-blocking)
  setTimeout(() => { probeUpstreamDns(false).catch(() => {}); }, 1200);

  if (process.env.FLUMI_SMOKE === '1') {
    try {
      const { runSmoke } = require('./smoke');
      runSmoke({ app, BrowserWindow, state, createWindow, webviewPreloadUrl }).catch((err) => {
        console.error('SMOKE RUNNER CRASHED:', err);
        app.exit(2);
      });
    } catch (err) {
      console.error('Failed to load smoke runner:', err);
      app.exit(3);
    }
  }
  void win;
});

app.on('before-quit', () => {
  state.quitting = true;
  try { if (state.store) state.store.flushAll(); } catch {}
  try { state.gurtClient && state.gurtClient.closeAll(); } catch {}
  try { state.dnsResolver && state.dnsResolver.closeAll(); } catch {}
  try { state.localDevServer && state.localDevServer.stop(); } catch {}
  try { state.siteService && state.siteService.close(); } catch {}
  try { state.localDnsServer && state.localDnsServer.close(); } catch {}
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && state.store) createWindow({ url: 'flumi://newtab' });
});
