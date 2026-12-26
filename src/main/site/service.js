'use strict';

/**
 * LocalSiteService — runs the official website over real HTTPS on loopback
 * with a certificate issued for flumiplus.com (SAN flumiplus.com, *.flumiplus.com)
 * signed by the browser's bundled FlumiPlus Local Dev CA.
 *
 * Flumi Plus's session HTTPS protocol handler forwards https://flumiplus.com
 * requests to this server using strict Node TLS verification (rejectUnauthorized,
 * servername = flumiplus.com), so real TLS 1.3 encryption and X.509 verification
 * happen on every request without requiring admin rights, hosts-file edits or port 443.
 */

const https = require('https');
const { createNodeSiteListener, loadSiteCredentials, loadDevCaPem } = require('./handler');
const { SITE_DOMAIN } = require('./data');

function formatDn(obj) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  return Object.entries(obj).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(', ') : v}`).join(', ');
}

class LocalSiteService {
  constructor(options = {}) {
    this.certificateStore = options.certificateStore || null;
    this.preferredPort = Number(options.preferredPort) || 18443;
    this.host = options.host || '127.0.0.1';
    this.server = null;
    this.port = 0;
    this.running = false;
    this.sockets = new Set();
    this.tlsInfoByOrigin = new Map();
    this._caPem = null;
  }

  getDevCaPem() {
    if (this.certificateStore) {
      const builtins = this.certificateStore.getBuiltinCAs() || [];
      const dev = builtins.find(b => b.localDev || b.id === 'flumi-dev-ca');
      if (dev && dev.pem) return dev.pem;
    }
    if (!this._caPem) this._caPem = loadDevCaPem();
    return this._caPem;
  }

  async start(preferredPort) {
    if (this.running && this.server) return { port: this.port, host: this.host };
    if (preferredPort !== undefined && preferredPort !== null) this.preferredPort = Number(preferredPort);

    const creds = loadSiteCredentials();
    const tlsOpts = {
      key: creds.key,
      cert: creds.cert,
      minVersion: 'TLSv1.3',
      maxVersion: 'TLSv1.3',
      ALPNProtocols: ['http/1.1']
    };

    this.server = https.createServer(tlsOpts, createNodeSiteListener({ protocol: 'https', forceProtocol: 'https' }));
    this.server.on('connection', (sock) => {
      this.sockets.add(sock);
      sock.once('close', () => this.sockets.delete(sock));
    });

    const p0 = Number(this.preferredPort) || 0;
    const candidates = Array.from(new Set([p0, p0 + 1, p0 + 113, p0 + 1009, 0].map(n => (n >= 0 && n <= 65535 ? n : 0))));

    const result = await new Promise((resolve, reject) => {
      let idx = 0;
      const tryNext = () => {
        const p = candidates[idx++];
        const onErr = (err) => {
          if (idx < candidates.length && ['EADDRINUSE', 'EACCES', 'EADDRNOTAVAIL'].includes(err.code)) {
            tryNext();
          } else reject(err);
        };
        this.server.once('error', onErr);
        this.server.listen(p, this.host, () => {
          this.server.off('error', onErr);
          this.server.on('error', () => {});
          this.port = this.server.address().port;
          resolve({ port: this.port, host: this.host });
        });
      };
      tryNext();
    });

    this.running = true;
    return result;
  }

  getTlsInfo(origin) {
    return this.tlsInfoByOrigin.get(origin) || null;
  }

  /**
   * Make a real TLS request to our local HTTPS server verifying flumiplus.com's certificate.
   * @param {URL} u target URL (https://flumiplus.com/...)
   * @param {object} opts { method, headers, body, timeoutMs }
   */
  fetchViaHttps(u, opts = {}) {
    if (!this.running || !this.server) return Promise.reject(new Error('LocalSiteService 尚未启动'));
    const method = String(opts.method || 'GET').toUpperCase();
    const timeoutMs = opts.timeoutMs || 20000;

    const fwd = {};
    const skip = new Set(['host', 'connection', 'content-length', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection', 'http2-settings']);
    const rawHeaders = opts.headers || {};
    if (rawHeaders && typeof rawHeaders.entries === 'function') {
      for (const [k, v] of rawHeaders.entries()) {
        if (!skip.has(String(k).toLowerCase())) fwd[String(k).toLowerCase()] = String(v);
      }
    } else {
      for (const [k, v] of Object.entries(rawHeaders)) {
        if (v !== undefined && v !== null && !skip.has(String(k).toLowerCase())) fwd[String(k).toLowerCase()] = String(v);
      }
    }
    fwd['host'] = u.host || SITE_DOMAIN;
    fwd['connection'] = 'close';

    let bodyBuf = null;
    if (opts.body !== undefined && opts.body !== null && method !== 'GET' && method !== 'HEAD') {
      bodyBuf = Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(opts.body);
      fwd['content-length'] = String(bodyBuf.length);
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let capturedTls = null;
      const req = https.request({
        hostname: this.host,
        port: this.port,
        path: (u.pathname || '/') + (u.search || ''),
        method,
        servername: u.hostname || SITE_DOMAIN,
        headers: fwd,
        ca: [this.getDevCaPem()],
        rejectUnauthorized: true,
        minVersion: 'TLSv1.3',
        maxVersion: 'TLSv1.3',
        ALPNProtocols: ['http/1.1'],
        agent: false,
        timeout: timeoutMs
      }, (res) => {
        const sock = res.socket;
        if (sock && sock.encrypted) {
          const pc = sock.getPeerCertificate ? sock.getPeerCertificate(true) : null;
          const cipher = sock.getCipher ? sock.getCipher() : null;
          capturedTls = {
            protocol: sock.getProtocol ? sock.getProtocol() : 'TLSv1.3',
            alpn: sock.alpnProtocol || 'http/1.1',
            cipher: cipher ? cipher.name : '',
            verified: true,
            remoteAddress: sock.remoteAddress || '127.0.0.1',
            remotePort: sock.remotePort || this.port,
            peerCert: pc && pc.subject ? {
              subject: formatDn(pc.subject),
              issuer: formatDn(pc.issuer),
              subjectAltName: pc.subjectaltname || '',
              validFrom: pc.valid_from || '',
              validTo: pc.valid_to || '',
              fingerprint256: pc.fingerprint256 || ''
            } : null
          };
        }

        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const outHeaders = {};
          for (const [k, v] of Object.entries(res.headers || {})) {
            if (k.toLowerCase() === 'transfer-encoding' || k.toLowerCase() === 'connection') continue;
            outHeaders[k] = Array.isArray(v) ? v.join(', ') : String(v);
          }
          if (capturedTls) {
            const originKey = u.origin || `https://${SITE_DOMAIN}`;
            const prev = this.tlsInfoByOrigin.get(originKey);
            if (prev && prev.peerCert && !capturedTls.peerCert) capturedTls.peerCert = prev.peerCert;
            this.tlsInfoByOrigin.set(originKey, capturedTls);
          }
          resolve({
            statusCode: res.statusCode || 200,
            statusMessage: res.statusMessage || '',
            headers: outHeaders,
            body: Buffer.concat(chunks),
            tlsInfo: capturedTls
          });
        });
        res.on('error', (e) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(e);
        });
      });

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { req.destroy(new Error('HTTPS 请求超时')); } catch (_) {}
        reject(new Error('HTTPS 请求超时'));
      }, timeoutMs);

      req.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const code = (err && err.code) || '';
        if (code.includes('CERT') || code.includes('ALT') || code.includes('SELF_SIGNED')) {
          err.code = code.startsWith('ERR_') ? code : 'ERR_CERT_INVALID';
        }
        reject(err);
      });

      if (bodyBuf) req.write(bodyBuf);
      req.end();
    });
  }

  async close() {
    this.running = false;
    for (const s of this.sockets) { try { s.destroy(); } catch (_) {} }
    this.sockets.clear();
    if (!this.server) return;
    try { if (this.server.closeAllConnections) this.server.closeAllConnections(); } catch (_) {}
    await new Promise((resolve) => { try { this.server.close(() => resolve()); } catch (_) { resolve(); } });
    this.server = null;
  }
}

module.exports = { LocalSiteService };
