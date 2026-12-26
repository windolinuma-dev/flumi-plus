'use strict';

const net = require('net');
const tls = require('tls');
const { URL } = require('url');
const { EventEmitter } = require('events');

const GURT_VERSION = '1.0.0';
const DEFAULT_PORT = 4878;
const GURT_ALPN = 'GURT/1.0';
const MAX_HEADER_BYTES = 256 * 1024;
const DEFAULT_MAX_BODY = 64 * 1024 * 1024; // 64 MB safety ceiling (spec minimum is 10 MB)

class GurtError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'GurtError';
    this.code = code;
    Object.assign(this, extra);
  }
}

function isIP(host) {
  return net.isIP(host) !== 0;
}

function parseGurtUrl(input) {
  let raw = String(input || '').trim();
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) raw = 'gurt://' + raw;
  let u;
  try { u = new URL(raw); } catch (e) {
    throw new GurtError('ERR_INVALID_URL', `Invalid URL: ${input}`);
  }
  if (u.protocol !== 'gurt:') {
    throw new GurtError('ERR_INVALID_URL', `URL must use gurt:// scheme (got ${u.protocol})`);
  }
  const host = (u.hostname.startsWith('[') && u.hostname.endsWith(']') ? u.hostname.slice(1, -1) : u.hostname).toLowerCase();
  if (!host) throw new GurtError('ERR_INVALID_URL', 'URL must include a host');
  const port = u.port ? parseInt(u.port, 10) : DEFAULT_PORT;
  if (!port || port < 1 || port > 65535) throw new GurtError('ERR_INVALID_URL', `Invalid port in URL: ${input}`);
  const pathWithQuery = (u.pathname || '/') + (u.search || '');
  return { host, port, path: pathWithQuery, url: `gurt://${host.includes(':') ? '[' + host + ']' : host}${port !== DEFAULT_PORT ? ':' + port : ''}${pathWithQuery}` };
}

function resolveGurtUrl(baseUrl, relativeUrl) {
  const rel = String(relativeUrl || '').trim();
  if (/^(gurt|https?|file|data|blob):/i.test(rel)) return rel;
  if (!baseUrl) return rel;
  try {
    return new URL(rel, baseUrl).href;
  } catch {
    try {
      const base = String(baseUrl).replace(/\/+$/, '');
      if (rel.startsWith('/')) return base + rel;
      return base + '/' + rel;
    } catch { return rel; }
  }
}

/**
 * Serialize a GURT request according to spec (HTTP-like syntax, lowercase headers, CRLF framing).
 */
function serializeRequest(method, pathWithQuery, headers = {}, body = Buffer.alloc(0)) {
  const m = String(method || 'GET').toUpperCase();
  let p = pathWithQuery || '/';
  if (!p.startsWith('/')) p = '/' + p;
  const bodyBuf = Buffer.isBuffer(body) ? body : Buffer.from(String(body || ''), 'utf8');

  const h = new Map();
  for (const [k, v] of Object.entries(headers || {})) {
    if (v === undefined || v === null) continue;
    h.set(String(k).toLowerCase(), String(v));
  }
  if (!h.has('user-agent')) h.set('user-agent', `GURT-Client/${GURT_VERSION}`);
  if (!h.has('connection')) h.set('connection', 'keep-alive');
  h.set('content-length', String(bodyBuf.length));

  let head = `${m} ${p} GURT/${GURT_VERSION}\r\n`;
  for (const [k, v] of h.entries()) {
    head += `${k}: ${v}\r\n`;
  }
  head += '\r\n';
  return Buffer.concat([Buffer.from(head, 'utf8'), bodyBuf]);
}

function parseHeaderBlock(headBuf) {
  const text = headBuf.toString('utf8');
  const lines = text.split('\r\n');
  const statusLine = lines[0] || '';
  const parts = statusLine.split(' ');
  if (!parts[0] || !parts[0].includes('/')) {
    throw new GurtError('ERR_INVALID_RESPONSE', `Invalid response status line: ${statusLine}`);
  }
  const version = parts[0];
  const statusCode = parseInt(parts[1] || '0', 10) || 0;
  const statusMessage = parts.slice(2).join(' ') || '';
  const headers = {};
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) break;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (Object.prototype.hasOwnProperty.call(headers, key)) headers[key] = headers[key] + ', ' + val;
    else headers[key] = val;
  }
  return { version, statusCode, statusMessage, headers };
}

function decodeChunked(buf) {
  let pos = 0;
  const out = [];
  while (pos < buf.length) {
    const lineEnd = buf.indexOf('\r\n', pos);
    if (lineEnd === -1) return null; // incomplete
    const line = buf.slice(pos, lineEnd).toString('ascii').trim();
    const size = parseInt(line.split(';')[0], 16);
    if (isNaN(size)) throw new GurtError('ERR_INVALID_RESPONSE', 'Invalid chunk size');
    pos = lineEnd + 2;
    if (size === 0) {
      // optional trailers until CRLFCRLF or immediate CRLF
      if (buf.length < pos + 2) return null;
      return { data: Buffer.concat(out), consumed: pos + 2 };
    }
    if (buf.length < pos + size + 2) return null;
    out.push(buf.slice(pos, pos + size));
    pos += size + 2;
  }
  return null;
}

/**
 * Wraps an established TLS socket with a single persistent data buffer and promise-based frame reader.
 */
class ManagedConnection {
  constructor(sock, meta) {
    this.sock = sock;
    this.meta = meta; // { connectHost, port, host, servername }
    this.buf = Buffer.alloc(0);
    this.closed = false;
    this.closeReason = null;
    this.waiters = new Set();
    this.lastUsed = Date.now();
    this.createdAt = Date.now();
    this.inUse = false;

    sock.on('data', (chunk) => {
      this.buf = Buffer.concat([this.buf, chunk]);
      for (const w of this.waiters) w();
    });
    const onClose = (reason) => {
      if (this.closed) return;
      this.closed = true;
      this.closeReason = reason || 'Connection closed';
      for (const w of this.waiters) w();
      this.waiters.clear();
    };
    sock.on('close', () => onClose('Connection closed'));
    sock.on('end', () => onClose('Connection ended by peer'));
    sock.on('error', (err) => onClose(err.message || String(err)));
    sock.setTimeout(0);
  }

  _waitFor(predicate, timeoutMs, label, quietMs = 0) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let timer = null;
      let quietTimer = null;

      const finish = (err, val) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (quietTimer) clearTimeout(quietTimer);
        this.waiters.delete(check);
        if (err) reject(err); else resolve(val);
      };

      const check = () => {
        if (settled) return;
        let res;
        try { res = predicate(); } catch (e) { finish(e); return; }
        if (res !== null && res !== undefined && res !== false) {
          finish(null, res);
          return;
        }
        if (this.closed) {
          finish(new GurtError('ERR_CONNECTION_CLOSED', this.closeReason || 'Connection closed unexpectedly', { partialBuffer: this.buf }));
          return;
        }
        if (quietMs > 0) {
          if (quietTimer) clearTimeout(quietTimer);
          quietTimer = setTimeout(() => finish(null, predicate(true)), quietMs);
        }
      };

      timer = setTimeout(() => {
        finish(new GurtError('ERR_CONNECTION_TIMED_OUT', `Timed out waiting for ${label || 'response'} after ${timeoutMs}ms`));
      }, timeoutMs);

      this.waiters.add(check);
      check();
    });
  }

  async readResponse(options = {}) {
    const timeoutMs = options.timeoutMs || 30000;
    const method = (options.method || 'GET').toUpperCase();

    const headInfo = await this._waitFor(() => {
      const idx = this.buf.indexOf('\r\n\r\n');
      if (idx === -1) {
        if (this.buf.length > MAX_HEADER_BYTES) {
          throw new GurtError('ERR_INVALID_RESPONSE', 'Response headers too large');
        }
        return null;
      }
      return { end: idx + 4, head: this.buf.slice(0, idx) };
    }, options.handshakeTimeoutMs || timeoutMs, 'response headers');

    const parsed = parseHeaderBlock(headInfo.head);
    const bodyStart = headInfo.end;
    let body = Buffer.alloc(0);

    const noBodyStatus = (parsed.statusCode >= 100 && parsed.statusCode < 200) || parsed.statusCode === 204 || parsed.statusCode === 304;
    const noBody = options.isHead || noBodyStatus || options.expectBody === false;

    if (!noBody) {
      const te = (parsed.headers['transfer-encoding'] || '').toLowerCase();
      const cl = parsed.headers['content-length'];
      if (te.includes('chunked')) {
        const chunkedRes = await this._waitFor(() => {
          const decoded = decodeChunked(this.buf.slice(bodyStart));
          if (!decoded) return null;
          return { decoded };
        }, timeoutMs, 'chunked response body');
        body = chunkedRes.decoded.data;
        const consumed = bodyStart + chunkedRes.decoded.consumed;
        this.buf = this.buf.subarray(consumed);
      } else if (cl !== undefined && cl !== '') {
        const len = Math.max(0, parseInt(cl, 10) || 0);
        if (len > DEFAULT_MAX_BODY) throw new GurtError('ERR_RESPONSE_TOO_LARGE', `Response body ${len} bytes exceeds limit`);
        await this._waitFor(() => {
          if (this.buf.length < bodyStart + len) return null;
          return true;
        }, timeoutMs, 'response body');
        body = Buffer.from(this.buf.subarray(bodyStart, bodyStart + len));
        this.buf = this.buf.subarray(bodyStart + len);
      } else {
        // No content-length: collect until socket close or a quiet window after data starts arriving.
        const startLen = this.buf.length;
        let lastLen = startLen;
        let lastChange = Date.now();
        const deadline = Date.now() + Math.min(timeoutMs, 8000);
        await new Promise((resolve) => {
          const tick = () => {
            const now = Date.now();
            if (this.buf.length !== lastLen) { lastLen = this.buf.length; lastChange = now; }
            const quietFor = now - lastChange;
            if (this.closed || (lastLen > startLen && quietFor >= 250) || now >= deadline) { resolve(); return; }
            setTimeout(tick, 25);
          };
          tick();
        });
        const end = this.buf.length;
        body = Buffer.from(this.buf.subarray(bodyStart, end));
        this.buf = Buffer.alloc(0);
      }
    }

    // If server had surplus non-response garbage, keep in this.buf for next request.
    if (this.buf.length > 0 && parsed.headers['connection'] !== 'close') {
      // Check if leftover is another response (pipelining); otherwise discard junk
      if (!this.buf.slice(0, 5).toString('ascii').includes('/') && !this.buf.toString('ascii', 0, Math.min(this.buf.length, 8)).startsWith('GURT') && !this.buf.toString('ascii', 0, Math.min(this.buf.length, 5)).startsWith('HTTP')) {
        this.buf = Buffer.alloc(0);
      }
    }

    this.lastUsed = Date.now();
    const connHeader = (parsed.headers['connection'] || '').toLowerCase();
    const closeAfter = connHeader.includes('close') || this.closed;

    return {
      version: parsed.version,
      statusCode: parsed.statusCode,
      statusMessage: parsed.statusMessage,
      headers: parsed.headers,
      body,
      closeAfter
    };
  }

  write(buf) {
    if (this.closed || this.sock.destroyed) throw new GurtError('ERR_CONNECTION_CLOSED', 'Socket is closed');
    this.sock.write(buf);
    this.lastUsed = Date.now();
  }

  destroy() {
    this.closed = true;
    try { this.sock.destroy(); } catch {}
  }
}

/**
 * Open raw TCP socket optionally via HTTP CONNECT or SOCKS5 proxy.
 */
function openTcpSocket(host, port, options = {}, timeoutMs = 10000) {
  const proxy = options.proxy || null; // { type: 'http'|'socks5', host, port, username, password }
  const connectHost = proxy ? proxy.host : host;
  const connectPort = proxy ? proxy.port : port;

  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host: connectHost, port: connectPort, keepAlive: true, keepAliveInitialDelay: 30000 });
    let settled = false;
    const timer = setTimeout(() => fail(new GurtError('ERR_CONNECTION_TIMED_OUT', `Connection to ${connectHost}:${connectPort} timed out`)), timeoutMs);
    function cleanup() { clearTimeout(timer); sock.off('error', onEarlyErr); }
    function fail(e) {
      if (settled) return;
      settled = true;
      cleanup();
      try { sock.destroy(); } catch {}
      reject(e instanceof GurtError ? e : new GurtError(e && e.code === 'ECONNREFUSED' ? 'ERR_CONNECTION_REFUSED' : 'ERR_CONNECTION_FAILED', e.message || String(e), { originalError: e }));
    }
    function onEarlyErr(e) { fail(e); }
    sock.once('error', onEarlyErr);

    sock.once('connect', async () => {
      if (!proxy) {
        settled = true;
        cleanup();
        resolve(sock);
        return;
      }
      sock.off('error', onEarlyErr);
      try {
        if (proxy.type === 'http') {
          await httpConnectTunnel(sock, host, port, proxy, timeoutMs);
        } else if (proxy.type === 'socks5') {
          await socks5Handshake(sock, host, port, proxy, timeoutMs);
        } else {
          throw new GurtError('ERR_PROXY_UNSUPPORTED', `Unsupported proxy type: ${proxy.type}`);
        }
        settled = true;
        cleanup();
        resolve(sock);
      } catch (e) { fail(e); }
    });
  });
}

function httpConnectTunnel(sock, targetHost, targetPort, proxy, timeoutMs) {
  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0);
    const timer = setTimeout(() => { cleanup(); reject(new GurtError('ERR_PROXY_TIMEOUT', 'Proxy CONNECT timed out')); }, timeoutMs);
    function cleanup() { clearTimeout(timer); sock.off('data', onData); sock.off('error', onErr); }
    function onErr(e) { cleanup(); reject(e); }
    function onData(d) {
      buf = Buffer.concat([buf, d]);
      const idx = buf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      const statusLine = buf.slice(0, buf.indexOf('\r\n')).toString('latin1');
      const m = statusLine.match(/^HTTP\/\d\.\d\s+(\d+)/i);
      const code = m ? parseInt(m[1], 10) : 0;
      if (code !== 200) {
        cleanup();
        reject(new GurtError('ERR_PROXY_FAILED', `Proxy CONNECT failed: ${statusLine}`));
        return;
      }
      cleanup();
      const rest = buf.slice(idx + 4);
      if (rest.length) sock.unshift(rest);
      resolve();
    }
    sock.on('data', onData);
    sock.on('error', onErr);
    const hostHeader = net.isIPv6(targetHost) ? `[${targetHost}]` : targetHost;
    let req = `CONNECT ${hostHeader}:${targetPort} HTTP/1.1\r\nHost: ${hostHeader}:${targetPort}\r\nProxy-Connection: Keep-Alive\r\n`;
    if (proxy.username || proxy.password) {
      req += `Proxy-Authorization: Basic ${Buffer.from(`${proxy.username || ''}:${proxy.password || ''}`).toString('base64')}\r\n`;
    }
    req += '\r\n';
    sock.write(req);
  });
}

function socks5Handshake(sock, targetHost, targetPort, proxy, timeoutMs) {
  return new Promise((resolve, reject) => {
    let stage = 'greeting';
    let buf = Buffer.alloc(0);
    const timer = setTimeout(() => { cleanup(); reject(new GurtError('ERR_PROXY_TIMEOUT', 'SOCKS5 handshake timed out')); }, timeoutMs);
    function cleanup() { clearTimeout(timer); sock.off('data', onData); sock.off('error', onErr); }
    function onErr(e) { cleanup(); reject(e); }
    function onData(d) {
      buf = Buffer.concat([buf, d]);
      if (stage === 'greeting') {
        if (buf.length < 2) return;
        const method = buf[1];
        buf = buf.slice(2);
        if (method === 0x00) {
          stage = 'connect';
          sendConnectReq();
        } else if (method === 0x02) {
          stage = 'auth';
          const u = Buffer.from(proxy.username || '', 'utf8');
          const p = Buffer.from(proxy.password || '', 'utf8');
          sock.write(Buffer.concat([Buffer.from([1, u.length]), u, Buffer.from([p.length]), p]));
        } else {
          cleanup();
          reject(new GurtError('ERR_PROXY_AUTH', `SOCKS5 proxy requires unsupported auth method 0x${method.toString(16)}`));
        }
      } else if (stage === 'auth') {
        if (buf.length < 2) return;
        if (buf[1] !== 0) { cleanup(); reject(new GurtError('ERR_PROXY_AUTH', 'SOCKS5 username/password authentication failed')); return; }
        buf = buf.slice(2);
        stage = 'connect';
        sendConnectReq();
      } else if (stage === 'connect') {
        if (buf.length < 4) return;
        const atyp = buf[3];
        let need = -1;
        if (atyp === 1) need = 4 + 2;
        else if (atyp === 4) need = 16 + 2;
        else if (atyp === 3) { if (buf.length >= 5) need = 1 + 1 + buf[4] + 2; }
        if (need === -1 || buf.length < need) return;
        if (buf[1] !== 0) { cleanup(); reject(new GurtError('ERR_PROXY_FAILED', `SOCKS5 connect failed with code ${buf[1]}`)); return; }
        const rest = buf.slice(need);
        cleanup();
        if (rest.length) sock.unshift(rest);
        resolve();
      }
    }
    function sendConnectReq() {
      let addrPart;
      if (net.isIPv4(targetHost)) {
        addrPart = Buffer.concat([Buffer.from([1]), Buffer.from(targetHost.split('.').map(Number))]);
      } else if (net.isIPv6(targetHost)) {
        const hex = ipv6ToBytes(targetHost);
        addrPart = Buffer.concat([Buffer.from([4]), hex]);
      } else {
        const hb = Buffer.from(targetHost, 'utf8');
        addrPart = Buffer.concat([Buffer.from([3, hb.length]), hb]);
      }
      const pBuf = Buffer.alloc(2); pBuf.writeUInt16BE(targetPort, 0);
      sock.write(Buffer.concat([Buffer.from([5, 1, 0]), addrPart, pBuf]));
    }
    sock.on('data', onData);
    sock.on('error', onErr);
    const hasAuth = !!(proxy.username || proxy.password);
    sock.write(Buffer.from(hasAuth ? [5, 2, 0, 2] : [5, 1, 0]));
  });
}

function ipv6ToBytes(ip) {
  const out = new Uint8Array(16);
  let head = [], tail = [];
  const parts = ip.split('::');
  head = parts[0] ? parts[0].split(':') : [];
  tail = parts[1] !== undefined ? (parts[1] ? parts[1].split(':') : []) : null;
  let full = [];
  if (tail !== null) {
    const missing = 8 - head.length - tail.length;
    full = head.concat(new Array(missing).fill('0'), tail);
  } else {
    full = head;
  }
  for (let i = 0; i < 8; i++) {
    const n = parseInt(full[i] || '0', 16);
    out[i * 2] = n >> 8; out[i * 2 + 1] = n & 0xff;
  }
  return Buffer.from(out);
}

/**
 * Establish a GURT connection: TCP -> plaintext HANDSHAKE (101) -> TLS 1.3 with ALPN GURT/1.0.
 */
async function establishGurtConnection(connectHost, port, hostHeader, tlsServerName, options) {
  const timeoutConnect = options.connectTimeoutMs || 10000;
  const timeoutHs = options.handshakeTimeoutMs || 6000;
  const startTime = Date.now();

  const rawSock = await openTcpSocket(connectHost, port, { proxy: options.proxy }, timeoutConnect);
  rawSock.setNoDelay(true);

  try {
    if (options.requireHandshake !== false) {
      const hsReq = `HANDSHAKE / GURT/${GURT_VERSION}\r\nhost: ${hostHeader}\r\nuser-agent: ${options.userAgent || 'GURT-Client/' + GURT_VERSION}\r\ncontent-length: 0\r\n\r\n`;
      rawSock.write(hsReq);
      // Read plaintext 101 response on raw socket before TLS
      const hsResponse = await new Promise((resolve, reject) => {
        let buf = Buffer.alloc(0);
        const timer = setTimeout(() => { cleanup(); reject(new GurtError('ERR_HANDSHAKE_TIMEOUT', `GURT handshake timed out on ${connectHost}:${port}`)); }, timeoutHs);
        function cleanup() { clearTimeout(timer); rawSock.off('data', onData); rawSock.off('error', onErr); rawSock.off('close', onClose); }
        function onErr(e) { cleanup(); reject(new GurtError('ERR_CONNECTION_FAILED', `Handshake socket error: ${e.message}`)); }
        function onClose() { cleanup(); reject(new GurtError('ERR_CONNECTION_CLOSED', `Connection closed during GURT handshake (${connectHost}:${port})`)); }
        function onData(chunk) {
          buf = Buffer.concat([buf, chunk]);
          const idx = buf.indexOf('\r\n\r\n');
          if (idx !== -1) {
            cleanup();
            resolve(buf);
          }
        }
        rawSock.on('data', onData);
        rawSock.on('error', onErr);
        rawSock.on('close', onClose);
      });

      const headEnd = hsResponse.indexOf('\r\n\r\n');
      const hsHead = parseHeaderBlock(hsResponse.slice(0, headEnd));
      if (hsHead.statusCode !== 101) {
        throw new GurtError('ERR_PROTOCOL_HANDSHAKE', `Handshake failed: GURT ${hsHead.statusCode} ${hsHead.statusMessage}`);
      }
      const leftover = hsResponse.slice(headEnd + 4);
      if (leftover.length > 0) rawSock.unshift(leftover);
    }

    // Upgrade socket to TLS 1.3 (mandatory TLS)
    const tlsStart = Date.now();
    const ca = (options.certificateStore ? options.certificateStore.getCACertsArray() : null) || tls.rootCertificates;
    const rejectUnauthorized = options.verifyTls !== false && !options.insecureTls;
    const effectiveServerName = tlsServerName || hostHeader;

    // Rustls uses "localhost" as server name for 127.0.0.1 / localhost, and IP SAN for IPs otherwise.
    let sniName = effectiveServerName;
    let verifyName = effectiveServerName;
    if (effectiveServerName === '127.0.0.1' || effectiveServerName === 'localhost') {
      sniName = 'localhost';
      verifyName = options.localIpVerify ? effectiveServerName : 'localhost';
    }
    const isSniIP = isIP(sniName);

    const tlsSock = tls.connect({
      socket: rawSock,
      servername: isSniIP ? undefined : sniName,
      ALPNProtocols: [GURT_ALPN],
      minVersion: 'TLSv1.3',
      ca,
      rejectUnauthorized,
      session: undefined,
      checkServerIdentity: (servername, cert) => {
        const checkName = isSniIP ? verifyName : (servername || verifyName);
        const err = tls.checkServerIdentity(checkName, cert);
        if (err && (verifyName === 'localhost' || verifyName === '127.0.0.1')) {
          const alt = verifyName === 'localhost' ? '127.0.0.1' : 'localhost';
          const err2 = tls.checkServerIdentity(alt, cert);
          if (!err2) return undefined;
        }
        return err;
      }
    });
    tlsSock.setNoDelay(true);

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { cleanup(); reject(new GurtError('ERR_TLS_TIMEOUT', 'TLS handshake timed out')); }, timeoutHs);
      function cleanup() { clearTimeout(timer); tlsSock.off('secureConnect', onOk); tlsSock.off('error', onErr); }
      function onOk() { cleanup(); resolve(); }
      function onErr(e) {
        cleanup();
        const code = e.code || '';
        if (code.includes('CERT') || code.includes('SELF_SIGNED') || code.includes('UNABLE_TO_') || code.includes('ALT_NAME') || code.includes('HOSTNAME')) {
          reject(new GurtError('ERR_CERT_' + (code.includes('AUTHORITY') ? 'AUTHORITY_INVALID' : 'INVALID'), `Certificate verification failed: ${e.message}`, { certError: e, peerCert: tlsSock.getPeerCertificate(true) }));
        } else {
          reject(new GurtError('ERR_TLS_FAILED', `TLS handshake failed: ${e.message}`, { certError: e }));
        }
      }
      tlsSock.once('secureConnect', onOk);
      tlsSock.once('error', onErr);
    });

    const peerCert = tlsSock.getPeerCertificate(true);
    const cipher = tlsSock.getCipher();
    const tlsInfo = {
      protocol: tlsSock.getProtocol(),
      alpn: tlsSock.alpnProtocol,
      cipher: cipher ? cipher.name : '',
      tlsMs: Date.now() - tlsStart,
      totalConnectMs: Date.now() - startTime,
      peerCert: peerCert && peerCert.subject ? {
        subject: formatCertName(peerCert.subject),
        issuer: formatCertName(peerCert.issuer),
        subjectAltName: peerCert.subjectaltname || '',
        validFrom: peerCert.valid_from,
        validTo: peerCert.valid_to,
        fingerprint256: peerCert.fingerprint256 || ''
      } : null
    };

    return new ManagedConnection(tlsSock, { connectHost, port, host: hostHeader, tlsInfo });
  } catch (e) {
    try { rawSock.destroy(); } catch {}
    throw e;
  }
}

function formatCertName(subj) {
  if (!subj) return '';
  if (typeof subj === 'string') return subj;
  return Object.entries(subj).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(' + ') : v}`).join(', ');
}

class GurtClient {
  constructor(options = {}) {
    this.options = options;
    this.pool = new Map(); // poolKey -> ManagedConnection[]
    this.poolIdleMs = options.poolIdleMs || 30000;
    this.maxPerHost = options.maxPerHost || 6;
    this.emitter = new EventEmitter();
    this._cleanupTimer = setInterval(() => this.cleanupIdle(), 10000);
    if (this._cleanupTimer.unref) this._cleanupTimer.unref();
  }

  setOption(key, value) {
    this.options[key] = value;
  }

  cleanupIdle() {
    const now = Date.now();
    for (const [key, list] of this.pool.entries()) {
      const kept = [];
      for (const c of list) {
        if (c.closed || now - c.lastUsed > this.poolIdleMs) c.destroy();
        else kept.push(c);
      }
      if (kept.length) this.pool.set(key, kept); else this.pool.delete(key);
    }
  }

  _poolKey(resolvedHost, port, originalHost, insecure, proxy) {
    const p = proxy ? `${proxy.type}://${proxy.host}:${proxy.port}|` : '';
    return `${p}${insecure ? 'insecure|' : ''}${originalHost}:${port}|${resolvedHost}`;
  }

  _takeFromPool(key) {
    const list = this.pool.get(key);
    if (!list || !list.length) return null;
    while (list.length) {
      const c = list.pop();
      if (!c.closed && !c.sock.destroyed && c.buf.length === 0 && Date.now() - c.lastUsed < this.poolIdleMs) {
        c.inUse = true;
        return c;
      }
      c.destroy();
    }
    this.pool.delete(key);
    return null;
  }

  _returnToPool(key, conn) {
    conn.inUse = false;
    conn.lastUsed = Date.now();
    if (conn.closed || conn.sock.destroyed) return;
    let list = this.pool.get(key);
    if (!list) { list = []; this.pool.set(key, list); }
    if (list.length >= this.maxPerHost) { conn.destroy(); return; }
    list.push(conn);
  }

  /**
   * Perform a GURT request.
   * options: { method, headers, body, timeoutMs, connectTimeoutMs, handshakeTimeoutMs, maxRedirects, followRedirects, insecureTls, proxy, signal }
   */
  async request(urlInput, options = {}) {
    const startAll = Date.now();
    const parsed = parseGurtUrl(urlInput);
    const method = String(options.method || 'GET').toUpperCase();
    const timeoutMs = options.timeoutMs || this.options.timeoutMs || 30000;
    const followRedirects = options.followRedirects !== undefined ? options.followRedirects : true;
    const maxRedirects = options.maxRedirects !== undefined ? options.maxRedirects : 5;

    let bodyBuf = Buffer.alloc(0);
    if (options.body !== undefined && options.body !== null) {
      bodyBuf = Buffer.isBuffer(options.body) ? options.body : Buffer.from(String(options.body), 'utf8');
    }

    // Resolve domain to IP (via DNS resolver hook if provided)
    let resolvedHost = parsed.host;
    if (parsed.host === 'localhost') resolvedHost = '127.0.0.1';
    else if (!isIP(parsed.host) && this.options.resolveDomain) {
      resolvedHost = await this.options.resolveDomain(parsed.host);
    }

    const hostHeader = parsed.port !== DEFAULT_PORT ? `${parsed.host}:${parsed.port}` : parsed.host;
    const insecureTls = !!options.insecureTls || this.options.verifyTls === false;
    const proxy = options.proxy !== undefined ? options.proxy : (this.options.getProxy ? await this.options.getProxy(parsed.url) : this.options.proxy);

    let currentUrl = parsed.url;
    let currentMethod = method;
    let currentBody = bodyBuf;
    const timings = { dnsMs: 0, connectMs: 0, totalMs: 0 };

    for (let redirectCount = 0; ; redirectCount++) {
      const pUrl = parseGurtUrl(currentUrl);
      const curHostHeader = pUrl.port !== DEFAULT_PORT ? `${pUrl.host}:${pUrl.port}` : pUrl.host;
      // Re-resolve if redirected to different host
      let curResolved = resolvedHost;
      if (redirectCount > 0) {
        if (pUrl.host === 'localhost') curResolved = '127.0.0.1';
        else if (!isIP(pUrl.host) && this.options.resolveDomain) curResolved = await this.options.resolveDomain(pUrl.host);
      }
      const curProxy = redirectCount === 0 ? proxy : (this.options.getProxy ? await this.options.getProxy(pUrl.url) : proxy);
      const effectivePort = (redirectCount === 0 && options.connectPort) ? Number(options.connectPort) : pUrl.port;
      const curPoolKey = this._poolKey(curResolved, effectivePort, pUrl.host, insecureTls, curProxy);

      const headers = Object.assign({}, options.headers || {});
      // Remove accidental host override mismatch; always send current host
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'host') delete headers[k];
      headers.host = curHostHeader;

      let lastErr = null;
      const maxAttempts = 2; // 1 retry on stale pooled connection
      let response = null;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        let conn = null;
        let fromPool = false;
        try {
          if (options.enablePool !== false && this.options.enablePool !== false) {
            conn = this._takeFromPool(curPoolKey);
            fromPool = !!conn;
          }

          if (!conn) {
            const tlsHostForVerify = pUrl.host === 'localhost' ? 'localhost' : (pUrl.host === '127.0.0.1' ? 'localhost' : pUrl.host);
            // For direct IP access, verify certificate against IP SAN unless cert has localhost SAN (handled by checkServerIdentity fallback below)
            const connectOpts = Object.assign({}, this.options, options, {
              proxy: curProxy,
              insecureTls
            });
            // Direct IP verification: rustls uses ServerName::IpAddress for IPs (except 127.0.0.1 -> localhost above)
            if (isIP(pUrl.host) && pUrl.host !== '127.0.0.1') connectOpts.localIpVerify = false;
            conn = await establishGurtConnection(curResolved, effectivePort, curHostHeader, tlsHostForVerify, connectOpts);
            timings.connectMs = Date.now() - startAll;
          }

          const reqBuf = serializeRequest(currentMethod, pUrl.path, headers, currentBody);
          conn.write(reqBuf);

          const resp = await conn.readResponse({
            timeoutMs,
            handshakeTimeoutMs: timeoutMs,
            method: currentMethod,
            isHead: currentMethod === 'HEAD'
          });

          response = resp;
          response.reused = fromPool;
          response.remoteAddress = conn.sock.remoteAddress;
          response.remotePort = conn.sock.remotePort;
          response.tlsInfo = conn.meta.tlsInfo;

          if (resp.closeAfter || options.enablePool === false || this.options.enablePool === false) {
            conn.destroy();
          } else {
            this._returnToPool(curPoolKey, conn);
          }
          break;
        } catch (err) {
          lastErr = err;
          if (conn) {
            // Do not return errored connection to pool
            conn.destroy();
          }
          // Retry once only when failure occurred on a reused pooled connection without response data (stale keep-alive)
          if (attempt === 0 && fromPool && this._isRetryableStaleError(err)) {
            continue;
          }
          throw this._normalizeError(err, curHostHeader);
        }
      }

      // Redirect handling
      const isRedirect = response.statusCode >= 300 && response.statusCode < 400 && response.headers.location;
      if (isRedirect && followRedirects && redirectCount < maxRedirects) {
        const loc = resolveGurtUrl(currentUrl, response.headers.location);
        currentUrl = loc.startsWith('gurt://') ? loc : loc;
        // If redirected to non-gurt scheme, stop and return manual (caller handles http(s))
        if (!loc.startsWith('gurt://')) {
          response.finalUrl = currentUrl;
          response.redirectedToExternal = loc;
          return this._finalizeResponse(response, pUrl.url, startAll);
        }
        currentUrl = loc;
        if (response.statusCode === 303 || ((response.statusCode === 301 || response.statusCode === 302) && currentMethod !== 'GET' && currentMethod !== 'HEAD')) {
          currentMethod = 'GET';
          currentBody = Buffer.alloc(0);
        }
        continue;
      }

      return this._finalizeResponse(response, parsed.url, startAll, currentUrl);
    }
  }

  _isRetryableStaleError(err) {
    if (!err) return false;
    if (err.code === 'ERR_CERT_AUTHORITY_INVALID' || err.code === 'ERR_CERT_INVALID') return false;
    if (err.code === 'ERR_CONNECTION_CLOSED' || err.code === 'EPIPE' || err.code === 'ECONNRESET') return true;
    const msg = String(err.message || '');
    return /EPIPE|ECONNRESET|socket hang up|closed unexpectedly|connection closed/i.test(msg) && !err.originalError?.receivedData;
  }

  _normalizeError(err, hostHeader) {
    if (err instanceof GurtError) return err;
    const code = err && err.code ? String(err.code) : '';
    let mapped = 'ERR_UNKNOWN';
    if (code === 'ECONNREFUSED') mapped = 'ERR_CONNECTION_REFUSED';
    else if (code === 'ETIMEDOUT' || code === 'ENOTFOUND' || code === 'EHOSTUNREACH' || code === 'ENETUNREACH') mapped = 'ERR_CONNECTION_TIMED_OUT';
    return new GurtError(mapped, `GURT request to ${hostHeader} failed: ${err.message || err}`, { originalError: err });
  }

  _finalizeResponse(resp, requestedUrl, startAll, finalUrl) {
    resp.url = finalUrl || requestedUrl;
    resp.requestedUrl = requestedUrl;
    resp.isSuccess = resp.statusCode >= 200 && resp.statusCode < 300;
    resp.elapsedMs = Date.now() - startAll;
    resp.text = () => resp.body.toString('utf8');
    resp.json = () => JSON.parse(resp.body.toString('utf8'));
    resp.getHeader = (k) => resp.headers[String(k).toLowerCase()] || '';
    return resp;
  }

  closeAll() {
    for (const list of this.pool.values()) {
      for (const c of list) c.destroy();
    }
    this.pool.clear();
    if (this._cleanupTimer) clearInterval(this._cleanupTimer);
  }
}

module.exports = {
  GurtClient,
  GurtError,
  GurtResponse: null,
  parseGurtUrl,
  resolveGurtUrl,
  serializeRequest,
  parseHeaderBlock,
  establishGurtConnection,
  openTcpSocket,
  GURT_VERSION,
  DEFAULT_PORT,
  GURT_ALPN
};
