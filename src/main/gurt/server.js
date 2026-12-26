'use strict';

/**
 * Pure Node.js GURT server implementation.
 * Protocol: TCP -> plaintext HANDSHAKE (101 SWITCHING_PROTOCOLS) -> TLS 1.3 (ALPN GURT/1.0)
 * Also accepts direct TLS ClientHello connections for convenience.
 * Zero Electron dependencies so it can be unit tested and run standalone via Node.
 */

const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { GURT_VERSION, DEFAULT_PORT, GURT_ALPN, parseHeaderBlock } = require('./client');

const STATUS_TEXT = {
  100: 'CONTINUE', 101: 'SWITCHING_PROTOCOLS',
  200: 'OK', 201: 'CREATED', 202: 'ACCEPTED', 204: 'NO_CONTENT',
  301: 'MOVED_PERMANENTLY', 302: 'FOUND', 303: 'SEE_OTHER', 304: 'NOT_MODIFIED',
  307: 'TEMPORARY_REDIRECT', 308: 'PERMANENT_REDIRECT',
  400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED', 408: 'REQUEST_TIMEOUT', 409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE', 415: 'UNSUPPORTED_MEDIA_TYPE', 418: "I'M_A_TEAPOT",
  429: 'TOO_MANY_REQUESTS', 500: 'INTERNAL_SERVER_ERROR', 501: 'NOT_IMPLEMENTED',
  502: 'BAD_GATEWAY', 503: 'SERVICE_UNAVAILABLE', 504: 'GATEWAY_TIMEOUT'
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.gurt': 'text/html; charset=utf-8', '.gurthtml': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.lua': 'text/x-lua; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.pdf': 'application/pdf', '.zip': 'application/zip', '.wasm': 'application/wasm'
};

function reasonPhrase(code) {
  return STATUS_TEXT[code] || (code >= 200 && code < 300 ? 'OK' : code >= 400 && code < 500 ? 'BAD_REQUEST' : 'INTERNAL_SERVER_ERROR');
}

function mimeFor(filePath) {
  return MIME_TYPES[path.extname(String(filePath)).toLowerCase()] || 'application/octet-stream';
}

function parseQuery(searchParams) {
  const out = {};
  for (const [k, v] of searchParams.entries()) {
    if (Object.prototype.hasOwnProperty.call(out, k)) {
      if (Array.isArray(out[k])) out[k].push(v);
      else out[k] = [out[k], v];
    } else out[k] = v;
  }
  return out;
}

class GurtResponseBuilder {
  constructor() {
    this._status = 200;
    this._headers = {};
    this._sent = false;
    this._body = null;
  }
  status(code) { this._status = Number(code) || 200; return this; }
  header(k, v) { this._headers[String(k).toLowerCase()] = String(v); return this; }
  headers(obj) { for (const [k, v] of Object.entries(obj || {})) if (v !== undefined && v !== null) this.header(k, v); return this; }
  type(ct) { return this.header('content-type', ct); }
  closeAfter() { this._close = true; return this; }
  send(body, status) {
    if (status !== undefined) this._status = status;
    if (body === undefined || body === null) this._body = Buffer.alloc(0);
    else this._body = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
    if (!this._headers['content-type']) {
      this._headers['content-type'] = Buffer.isBuffer(body) ? 'application/octet-stream' : 'text/html; charset=utf-8';
    }
    this._sent = true;
    return this;
  }
  html(html, status) { this.header('content-type', 'text/html; charset=utf-8'); return this.send(html, status); }
  text(text, status) { this.header('content-type', 'text/plain; charset=utf-8'); return this.send(text, status); }
  json(obj, status) { this.header('content-type', 'application/json; charset=utf-8'); return this.send(JSON.stringify(obj), status); }
  redirect(location, status = 302) { this.header('location', location); return this.send('', status); }
  _applyPayload(val) {
    if (this._sent || val === undefined || val === null) return;
    if (Buffer.isBuffer(val) || typeof val === 'string') { this.send(val); return; }
    if (typeof val === 'object') {
      if (val.status || val.statusCode) this._status = val.status || val.statusCode;
      if (val.headers) this.headers(val.headers);
      if (val.json !== undefined) { this.json(val.json); return; }
      if (val.html !== undefined) { this.html(val.html); return; }
      if (val.body !== undefined) {
        if (!this._headers['content-type']) this._headers['content-type'] = 'application/json; charset=utf-8';
        this.send(val.body);
        return;
      }
      this.json(val);
    }
  }
}

function compilePattern(pattern) {
  if (pattern instanceof RegExp) return { regex: pattern, keys: [] };
  const p = String(pattern || '/');
  if (p === '*' || p === '/*') return { regex: /^\/.*$/, keys: [] };
  if (!p.includes(':') && !p.includes('*')) {
    const norm = p.endsWith('/') && p.length > 1 ? p.slice(0, -1) : p;
    return { exact: norm, keys: [] };
  }
  const keys = [];
  const parts = p.split('/').map(seg => {
    if (seg.startsWith(':')) { keys.push(seg.slice(1)); return '([^/]+)'; }
    if (seg === '*') { keys.push('wildcard'); return '(.*)'; }
    return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return { regex: new RegExp('^' + parts.join('/') + '/?$'), keys };
}

function matchRoute(compiled, pathname) {
  if (compiled.exact !== undefined) {
    const p = pathname.endsWith('/') && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
    return p === compiled.exact ? {} : null;
  }
  const m = compiled.regex.exec(pathname);
  if (!m) return null;
  const params = {};
  compiled.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1] || ''); });
  return params;
}

function decodeChunkedBody(buf) {
  let pos = 0;
  const out = [];
  while (pos < buf.length) {
    const lineEnd = buf.indexOf('\r\n', pos);
    if (lineEnd === -1) return null;
    const size = parseInt(buf.slice(pos, lineEnd).toString('ascii').split(';')[0], 16);
    if (isNaN(size)) return { error: true };
    pos = lineEnd + 2;
    if (size === 0) {
      if (buf.length < pos + 2) return null;
      return { data: Buffer.concat(out), consumed: pos + 2 };
    }
    if (buf.length < pos + size + 2) return null;
    out.push(buf.slice(pos, pos + size));
    pos += size + 2;
  }
  return null;
}

class GurtServer extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    let key = options.key, cert = options.cert;
    if (!key && options.keyPath) key = fs.readFileSync(options.keyPath);
    if (!cert && options.certPath) cert = fs.readFileSync(options.certPath);
    this.tlsOptions = {
      key, cert,
      ALPNProtocols: [GURT_ALPN],
      minVersion: 'TLSv1.3',
      maxVersion: 'TLSv1.3'
    };
    if (options.ca) this.tlsOptions.ca = options.ca;
    if (options.requestCert) {
      this.tlsOptions.requestCert = true;
      this.tlsOptions.rejectUnauthorized = false;
    }
    if (options.SNICallback) this.tlsOptions.SNICallback = options.SNICallback;

    this.maxBodyBytes = options.maxBodyBytes || 32 * 1024 * 1024;
    this.keepAliveTimeoutMs = options.keepAliveTimeoutMs || 60000;
    this.middlewares = [];
    this.routes = [];
    this.server = null;
    this._tlsServer = tls.createServer(this.tlsOptions, (sock) => this._onSecureSocket(sock));
    this._tlsServer.on('tlsClientError', (err, sock) => {
      this.emit('tlsError', err);
      try { sock.destroy(); } catch {}
    });
    this.connections = new Set();
    this.port = null;
    this.host = options.host || '127.0.0.1';
  }

  use(fn) { this.middlewares.push(fn); return this; }

  route(method, pattern, handler) {
    if (typeof method === 'function' && handler === undefined) {
      handler = pattern; pattern = method; method = '*';
    }
    const methods = Array.isArray(method) ? method.map(m => String(m).toUpperCase()) : [String(method || '*').toUpperCase()];
    const patterns = Array.isArray(pattern) ? pattern : [pattern];
    for (const p of patterns) {
      this.routes.push({ methods, compiled: compilePattern(p), handler });
    }
    return this;
  }

  get(p, h) { return this.route('GET', p, h); }
  post(p, h) { return this.route('POST', p, h); }
  put(p, h) { return this.route('PUT', p, h); }
  delete(p, h) { return this.route('DELETE', p, h); }

  /**
   * Serve static files from a directory under a URL prefix.
   */
  staticDir(prefix, dirPath) {
    const baseDir = path.resolve(dirPath);
    const cleanPrefix = '/' + String(prefix || '/').replace(/^\/+|\/+$/g, '');
    this.use(async (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (cleanPrefix !== '/' && req.path !== cleanPrefix && !req.path.startsWith(cleanPrefix + '/')) return next();
      let rel = cleanPrefix === '/' ? req.path.slice(1) : req.path.slice(cleanPrefix.length + 1);
      try { rel = decodeURIComponent(rel); } catch { return res.status(400).text('Bad path'); }
      let full = path.resolve(baseDir, rel || '.');
      if (full !== baseDir && !full.startsWith(baseDir + path.sep)) return res.status(403).text('Forbidden');
      try {
        let st = fs.statSync(full);
        if (st.isDirectory()) {
          const idx = ['index.html', 'index.gurt.html', 'index.gurt'].map(f => path.join(full, f)).find(f => fs.existsSync(f));
          if (!idx) return next();
          full = idx;
          st = fs.statSync(full);
        }
        const data = fs.readFileSync(full);
        res.header('content-type', mimeFor(full));
        res.header('content-length', String(st.size));
        res.header('cache-control', 'public, max-age=60');
        return res.send(data);
      } catch { return next(); }
    });
    return this;
  }

  listen(port = DEFAULT_PORT, host = this.host, options = {}) {
    const allowFallback = options.allowFallbackPort !== undefined ? options.allowFallbackPort : !!this.options.allowFallbackPort;
    const p0 = Number(port) || 0;
    // Windows reserves whole 100-port blocks for Hyper-V/WinNAT (EACCES, not EADDRINUSE).
    // Try preferred port, nearby ports, spread offsets, then OS-assigned free port (0).
    const candidates = allowFallback
      ? Array.from(new Set(
          [p0, p0 + 1, p0 + 2, p0 + 5, p0 + 113, p0 + 1009, p0 + 4099, 0]
            .map(n => (n > 65535 ? 0 : n))
            .filter(n => n >= 0)
        ))
      : [p0];
    this.host = host;

    return new Promise((resolve, reject) => {
      let attempt = 0;
      const tryNext = () => {
        const p = candidates[attempt];
        attempt++;
        const srv = net.createServer((raw) => this._onRawSocket(raw));
        this.server = srv;
        let settled = false;
        const onErr = (err) => {
          if (settled) return;
          settled = true;
          try { srv.close(); } catch {}
          if (attempt < candidates.length && ['EADDRINUSE', 'EACCES', 'EADDRNOTAVAIL'].includes(err.code)) {
            tryNext();
          } else {
            reject(err);
          }
        };
        srv.once('error', onErr);
        srv.listen(p, host, () => {
          if (settled) return;
          settled = true;
          srv.off('error', onErr);
          srv.on('error', (e) => this.emit('serverError', e));
          srv.on('connection', (s) => {
            this.connections.add(s);
            s.once('close', () => this.connections.delete(s));
          });
          this.port = srv.address().port;
          this.emit('listening', { port: this.port, host });
          resolve({ port: this.port, host });
        });
      };
      tryNext();
    });
  }

  _onRawSocket(raw) {
    raw.setNoDelay(true);
    raw.setTimeout(15000, () => { try { raw.destroy(); } catch {} });
    let buf = Buffer.alloc(0);
    let done = false;

    const cleanupListeners = () => {
      raw.off('data', onData);
      raw.off('error', onPlainErr);
      raw.off('close', onPlainClose);
      raw.off('timeout', onTimeout);
    };
    const onTimeout = () => { if (!done) { done = true; cleanupListeners(); try { raw.destroy(); } catch {} } };
    const onPlainErr = () => { if (!done) { done = true; cleanupListeners(); } };
    const onPlainClose = () => { if (!done) { done = true; cleanupListeners(); } };

    const upgradeToTls = () => {
      done = true;
      raw.setTimeout(0);
      raw.pause();
      raw.removeAllListeners('data');
      cleanupListeners();
      raw.removeAllListeners('close');
      if (buf.length) {
        raw.unshift(buf);
        buf = Buffer.alloc(0);
      }
      // Avoid unhandled 'error' crashes during handoff; TLS server attaches its own handlers.
      raw.on('error', () => {});
      this._tlsServer.emit('connection', raw);
      raw.resume();
    };

    const onData = (chunk) => {
      if (done) return;
      buf = Buffer.concat([buf, chunk]);
      if (buf.length > 65536) {
        done = true; cleanupListeners();
        try { raw.destroy(); } catch {}
        return;
      }
      // Direct TLS ClientHello (0x16 handshake record)
      if (buf.length >= 3 && buf[0] === 0x16 && (buf[1] === 0x03)) {
        upgradeToTls();
        return;
      }
      const idx = buf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      const head = buf.slice(0, idx).toString('utf8');
      const firstLine = head.split('\r\n')[0] || '';
      if (firstLine.startsWith('HANDSHAKE ')) {
        done = true;
        buf = buf.slice(idx + 4);
        const reply = `GURT/${GURT_VERSION} 101 ${reasonPhrase(101)}\r\nGURT-Version: ${GURT_VERSION}\r\nEncryption: TLS/1.3\r\nALPN: ${GURT_ALPN}\r\ncontent-length: 0\r\nconnection: keep-alive\r\n\r\n`;
        raw.write(reply, () => upgradeToTls());
      } else {
        const body = 'GURT protocol requires a plaintext HANDSHAKE request before TLS upgrade.';
        const resp = `GURT/${GURT_VERSION} 400 BAD_REQUEST\r\ncontent-type: text/plain; charset=utf-8\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`;
        raw.end(resp);
      }
    };

    raw.on('data', onData);
    raw.on('error', onPlainErr);
    raw.on('close', onPlainClose);
    raw.on('timeout', onTimeout);
  }

  _onSecureSocket(tlsSock) {
    tlsSock.setNoDelay(true);
    tlsSock.setTimeout(this.keepAliveTimeoutMs, () => { try { tlsSock.end(); } catch {} });
    tlsSock.on('error', () => {});
    let buf = Buffer.alloc(0);
    let queue = Promise.resolve();
    let closed = false;

    tlsSock.on('close', () => { closed = true; });

    tlsSock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (true) {
        const idx = buf.indexOf('\r\n\r\n');
        if (idx === -1) {
          if (buf.length > 256 * 1024) { try { tlsSock.destroy(); } catch {} }
          break;
        }
        const lines = buf.slice(0, idx).toString('utf8').split('\r\n');
        const reqParts = (lines[0] || '').split(' ');
        if (reqParts.length < 3 || !reqParts[2].startsWith('GURT/')) {
          try { tlsSock.end('GURT/1.0.0 400 BAD_REQUEST\r\ncontent-length: 0\r\nconnection: close\r\n\r\n'); } catch {}
          return;
        }
        const method = reqParts[0].toUpperCase();
        const rawPath = reqParts[1];
        const headers = {};
        for (let i = 1; i < lines.length; i++) {
          const c = lines[i].indexOf(':');
          if (c === -1) continue;
          const k = lines[i].slice(0, c).trim().toLowerCase();
          const v = lines[i].slice(c + 1).trim();
          headers[k] = headers[k] !== undefined ? headers[k] + ', ' + v : v;
        }
        const te = (headers['transfer-encoding'] || '').toLowerCase();
        let bodyLen = 0;
        let frameEnd = -1;
        let bodyBuf = null;
        if (te.includes('chunked')) {
          const dec = decodeChunkedBody(buf.subarray(idx + 4));
          if (!dec) break;
          if (dec.error) { try { tlsSock.destroy(); } catch {} return; }
          bodyBuf = dec.data;
          frameEnd = idx + 4 + dec.consumed;
        } else {
          bodyLen = Math.max(0, parseInt(headers['content-length'] || '0', 10) || 0);
          if (bodyLen > this.maxBodyBytes) {
            try { tlsSock.end('GURT/1.0.0 413 PAYLOAD_TOO_LARGE\r\ncontent-length: 0\r\nconnection: close\r\n\r\n'); } catch {}
            return;
          }
          if (buf.length < idx + 4 + bodyLen) break;
          bodyBuf = Buffer.from(buf.subarray(idx + 4, idx + 4 + bodyLen));
          frameEnd = idx + 4 + bodyLen;
        }
        const nextBuf = buf.subarray(frameEnd);
        const alpn = tlsSock.alpnProtocol;
        queue = queue.then(() => this._handleRequestOnTls(tlsSock, {
          method, rawPath, headers, body: bodyBuf, alpn,
          remoteAddress: tlsSock.remoteAddress,
          localPort: tlsSock.localPort
        })).catch(() => {});
        buf = nextBuf;
      }
    });
  }

  async _handleRequestOnTls(tlsSock, rawReq) {
    if (!rawReq || tlsSock.destroyed) return;
    let u;
    try { u = new URL(rawReq.rawPath, 'gurt://' + (rawReq.headers.host || 'localhost')); }
    catch { u = new URL('/', 'gurt://localhost'); }
    const hostHeader = rawReq.headers.host || ('localhost' + (rawReq.localPort && rawReq.localPort !== DEFAULT_PORT ? ':' + rawReq.localPort : ''));
    const colonIdx = hostHeader.startsWith('[') ? hostHeader.indexOf(']') : hostHeader.lastIndexOf(':');
    let hostOnly = hostHeader;
    if (hostHeader.startsWith('[')) hostOnly = hostHeader.slice(1, hostHeader.indexOf(']'));
    else if (colonIdx !== -1) hostOnly = hostHeader.slice(0, colonIdx);

    const req = {
      method: rawReq.method,
      path: decodeURIComponent(u.pathname),
      rawPath: rawReq.rawPath,
      query: parseQuery(u.searchParams),
      queryParams: u.searchParams,
      headers: rawReq.headers,
      body: rawReq.body || Buffer.alloc(0),
      host: hostOnly.toLowerCase(),
      hostHeader,
      port: rawReq.localPort,
      remoteAddress: rawReq.remoteAddress,
      tls: true,
      alpn: rawReq.alpn,
      params: {},
      text() { return this.body.toString('utf8'); },
      json() { try { return JSON.parse(this.text()); } catch { return null; } },
      getHeader(k) { return rawReq.headers[String(k).toLowerCase()] || ''; }
    };

    const res = new GurtResponseBuilder();

    try {
      await this._runPipeline(req, res);
    } catch (err) {
      this.emit('handlerError', err, req);
      if (!res._sent) res.status(500).json({ error: 'Internal Server Error', message: err.message });
    }

    if (!res._sent) {
      res.status(404).header('content-type', 'text/plain; charset=utf-8').send('404 Not Found');
    }

    const body = res._body || Buffer.alloc(0);
    const headers = Object.assign({}, res._headers);
    const connClose = res._close || /close/i.test(rawReq.headers.connection || '');
    if (body.length || (res._status !== 204 && res._status !== 304)) headers['content-length'] = String(body.length);
    headers['connection'] = connClose ? 'close' : 'keep-alive';
    if (!headers['server']) headers['server'] = `FlumiPlus-GURT/${GURT_VERSION}`;
    if (!headers['access-control-allow-origin']) headers['access-control-allow-origin'] = '*';

    let head = `GURT/${GURT_VERSION} ${res._status} ${reasonPhrase(res._status)}\r\n`;
    for (const [k, v] of Object.entries(headers)) head += `${k}: ${v}\r\n`;
    head += '\r\n';
    const headBuf = Buffer.from(head, 'utf8');
    const omitBody = req.method === 'HEAD' || res._status === 204 || res._status === 304 || res._status === 101;
    const out = omitBody ? headBuf : Buffer.concat([headBuf, body]);

    this.emit('request', { method: req.method, path: req.rawPath, host: req.host, status: res._status, bytes: body.length });

    await new Promise((resolve) => {
      if (tlsSock.destroyed || tlsSock.writableEnded) return resolve();
      tlsSock.write(out, () => {
        if (connClose) { try { tlsSock.end(); } catch {} }
        resolve();
      });
    });
  }

  async _runPipeline(req, res) {
    if (req.method === 'OPTIONS') {
      res.status(204).headers({ 'access-control-allow-methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS', 'access-control-allow-headers': '*' }).send('');
      return;
    }
    const chain = [];
    for (const fn of this.middlewares) chain.push({ fn, params: null, isMiddleware: true });
    for (const r of this.routes) {
      if (!r.methods.includes('*') && !r.methods.includes(req.method)) continue;
      const params = matchRoute(r.compiled, req.path);
      if (params !== null) chain.push({ fn: r.handler, params, isMiddleware: false });
    }

    let idx = 0;
    const next = async (err) => {
      if (err) throw err;
      if (res._sent) return;
      if (idx >= chain.length) return;
      const item = chain[idx++];
      if (item.params) req.params = Object.assign({}, req.params, item.params);
      let calledNext = false;
      const nextFn = () => { calledNext = true; return next(); };
      const ret = await item.fn(req, res, nextFn);
      if (!res._sent) {
        if (ret !== undefined) res._applyPayload(ret);
        else if (!calledNext && !item.isMiddleware) {
          // Route handler finished without responding -> continue to next matching route or 404
          await next();
        } else if (!calledNext && item.isMiddleware) {
          // Middleware neither responded nor called next -> continue chain to avoid hanging requests
          await next();
        }
      }
    };
    await next();
  }

  async close() {
    for (const s of this.connections) { try { s.destroy(); } catch {} }
    this.connections.clear();
    if (this._tlsServer) { try { this._tlsServer.close(); } catch {} }
    if (!this.server) return;
    await new Promise((resolve) => { try { this.server.close(() => resolve()); } catch { resolve(); } });
    this.server = null;
  }
}

module.exports = { GurtServer, GurtResponseBuilder, mimeFor, reasonPhrase, STATUS_TEXT };
