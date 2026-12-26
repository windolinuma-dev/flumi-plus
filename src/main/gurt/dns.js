'use strict';

const net = require('net');
const { GurtClient, GurtError } = require('./client');

const DEFAULT_DNS_SERVER = '135.125.163.131:4878';

function parseDnsServer(str) {
  let s = String(str || DEFAULT_DNS_SERVER).trim();
  s = s.replace(/^gurt:\/\//i, '');
  s = s.split('/')[0];
  let host, port;
  if (s.startsWith('[')) {
    const end = s.indexOf(']');
    host = s.slice(1, end);
    const rest = s.slice(end + 1);
    port = rest.startsWith(':') ? parseInt(rest.slice(1), 10) : 4878;
  } else {
    const idx = s.lastIndexOf(':');
    if (idx !== -1 && s.indexOf(':') === idx) {
      host = s.slice(0, idx);
      port = parseInt(s.slice(idx + 1), 10);
    } else {
      host = s;
      port = 4878;
    }
  }
  if (!port || isNaN(port)) port = 4878;
  return { host, port: Number(port) };
}

class GurtDnsResolver {
  constructor(options = {}) {
    this.certificateStore = options.certificateStore || null;
    this.dnsServer = options.dnsServer || DEFAULT_DNS_SERVER;
    this.fallbackServers = Array.isArray(options.fallbackServers) ? options.fallbackServers : [];
    this.timeoutMs = options.timeoutMs || 9000;
    this.cache = new Map(); // key -> { ip, type, expiresAt, records, source }
    this.pending = new Map(); // domain -> Promise
    this.overrides = new Map(); // domain -> ip
    this.stats = { queries: 0, cacheHits: 0, failures: 0, lastUpstreamOk: null, lastUpstreamError: null, lastUpstreamMs: null };
    this.proxyGetter = options.getProxy || null;
    this.getOverrides = options.getOverrides || null;
    this._dnsClients = new Map();
  }

  _getClientForServer(serverHost, serverPort, proxy) {
    // DNS client per proxy config; pool enabled so multiple DNS queries reuse TLS connection
    const key = proxy ? JSON.stringify(proxy) : 'direct';
    if (!this._dnsClients.has(key)) {
      if (this._dnsClients.size > 8) {
        for (const old of this._dnsClients.values()) old.closeAll();
        this._dnsClients.clear();
      }
      const c = new GurtClient({
        timeoutMs: this.timeoutMs,
        connectTimeoutMs: Math.min(6000, this.timeoutMs),
        handshakeTimeoutMs: Math.min(5000, this.timeoutMs),
        certificateStore: this.certificateStore,
        enablePool: true,
        maxPerHost: 4,
        getProxy: proxy ? (async () => proxy) : null
      });
      this._dnsClients.set(key, c);
    }
    const c = this._dnsClients.get(key);
    c.setOption('certificateStore', this.certificateStore);
    void serverHost; void serverPort;
    return c;
  }

  closeAll() {
    for (const c of this._dnsClients.values()) c.closeAll();
    this._dnsClients.clear();
    this.cache.clear();
  }

  setDnsServer(serverStr) {
    this.dnsServer = serverStr || DEFAULT_DNS_SERVER;
    this.cache.clear();
    this.stats.lastUpstreamOk = null;
    this.stats.lastUpstreamError = null;
  }

  clearCache() {
    this.cache.clear();
  }

  getCachedEntries() {
    const out = [];
    const now = Date.now();
    for (const [k, v] of this.cache.entries()) {
      if (v.expiresAt > now) out.push({ domain: k, ip: v.ip, type: v.type, expiresInSec: Math.round((v.expiresAt - now) / 1000), source: v.source });
    }
    return out;
  }

  _lookupOverride(domain) {
    const obj = {};
    for (const [k, v] of this.overrides.entries()) obj[k.toLowerCase()] = String(v);
    if (this.getOverrides) {
      const o = this.getOverrides() || {};
      for (const [k, v] of Object.entries(o)) {
        if (v !== null && v !== undefined && String(v).trim() !== '') obj[k.toLowerCase()] = String(v).trim();
      }
    }
    if (Object.prototype.hasOwnProperty.call(obj, domain)) return obj[domain];
    // Wildcard match (*.example.web)
    const labels = domain.split('.');
    for (let i = 1; i < labels.length - 1; i++) {
      const wild = '*.' + labels.slice(i).join('.');
      if (Object.prototype.hasOwnProperty.call(obj, wild)) return obj[wild];
    }
    return null;
  }

  /**
   * Resolve a domain to an IP string (IPv4 or IPv6).
   */
  async resolve(domainInput, options = {}) {
    let domain = String(domainInput || '').trim().toLowerCase().replace(/\.$/, '');
    if (domain.startsWith('[') && domain.endsWith(']')) domain = domain.slice(1, -1);
    if (!domain) throw new GurtError('ERR_INVALID_URL', 'Empty domain');
    if (net.isIP(domain)) return domain;
    if (domain === 'localhost') return '127.0.0.1';

    if (!options.ignoreOverrides) {
      const ov = this._lookupOverride(domain);
      if (ov) return ov;
    }

    const cached = this.cache.get(domain);
    if (cached && cached.expiresAt > Date.now() && !options.bypassCache) {
      this.stats.cacheHits++;
      return cached.ip;
    }

    if (this.pending.has(domain)) return this.pending.get(domain);

    const p = this._resolveUpstreamWithChain(domain, options)
      .then((res) => {
        this.pending.delete(domain);
        return res;
      })
      .catch((err) => {
        this.pending.delete(domain);
        throw err;
      });
    this.pending.set(domain, p);
    return p;
  }

  async _resolveUpstreamWithChain(domain, options) {
    let current = domain;
    const seen = new Set([domain]);
    let lastErr = null;

    for (let hop = 0; hop < 5; hop++) {
      // Check override on CNAME target too
      const ov = !options.ignoreOverrides && this._lookupOverride(current);
      if (ov && current !== domain) return ov;

      try {
        const info = await this._queryServer(current, options);
        // Search A then AAAA records
        const recs = Array.isArray(info.records) ? info.records : [];
        const aRec = recs.find(r => (r.type || '').toUpperCase() === 'A' && net.isIP(String(r.value).replace(/^\[|\]$/g, '')) === 4);
        const aaaaRec = recs.find(r => (r.type || '').toUpperCase() === 'AAAA' && net.isIP(String(r.value).replace(/^\[|\]$/g, '')) === 6);

        if (aRec || aaaaRec) {
          const rec = aRec || aaaaRec;
          const ip = String(rec.value).replace(/^\[|\]$/g, '');
          const ttl = Math.min(Math.max(Number(rec.ttl) || 60, 15), 300);
          this.cache.set(current, { ip, type: aRec ? 'A' : 'AAAA', expiresAt: Date.now() + ttl * 1000, records: recs, source: options.viaDnsServer || this.dnsServer });
          if (current !== domain) this.cache.set(domain, { ip, type: 'CNAME->' + (aRec ? 'A' : 'AAAA'), expiresAt: Date.now() + Math.min(ttl, 60) * 1000, records: recs, source: options.viaDnsServer || this.dnsServer });
          this.stats.lastUpstreamOk = Date.now();
          this.stats.lastUpstreamError = null;
          return ip;
        }

        // Direct ip field fallback
        if (info && typeof info.ip === 'string' && net.isIP(info.ip)) {
          this.cache.set(current, { ip: info.ip, type: 'A', expiresAt: Date.now() + 60 * 1000, records: recs, source: options.viaDnsServer || this.dnsServer });
          return info.ip;
        }

        // Follow CNAME
        const cname = recs.find(r => (r.type || '').toUpperCase() === 'CNAME' && r.value);
        if (cname) {
          const target = String(cname.value).trim().toLowerCase().replace(/\.$/, '');
          if (!target || seen.has(target)) {
            throw new GurtError('ERR_NAME_NOT_RESOLVED', `CNAME loop or invalid CNAME target for ${domain}`);
          }
          seen.add(target);
          current = target;
          continue;
        }

        throw new GurtError('ERR_NAME_NOT_RESOLVED', `No A record found for domain ${domain}`);
      } catch (err) {
        lastErr = err;
        // If upstream query itself timed out / failed, don't try following CNAME on empty result
        if (err.code === 'ERR_CONNECTION_TIMED_OUT' || err.code === 'ERR_CONNECTION_CLOSED' || err.code === 'ERR_CONNECTION_FAILED' || err.code === 'ERR_CONNECTION_REFUSED' || err.code === 'ERR_HANDSHAKE_TIMEOUT' || err.code === 'ERR_TLS_TIMEOUT') {
          break;
        }
        if (err.code === 'ERR_NAME_NOT_RESOLVED') break;
        // Other protocol errors -> try next fallback server if configured
      }
      break;
    }

    // Fallback servers if upstream failed at transport level and no fallback tried yet
    if (!options._triedFallback && this.fallbackServers.length > 0) {
      for (const fb of this.fallbackServers) {
        try {
          return await this._resolveViaSpecificServer(domain, fb, options);
        } catch {}
      }
    }

    this.stats.failures++;
    const msg = lastErr ? lastErr.message : `Domain not found: ${domain}`;
    this.stats.lastUpstreamError = msg;
    const e = new GurtError('ERR_NAME_NOT_RESOLVED', `Domain not found or DNS server is not responding for "${domain}" (${msg})`);
    e.causeMessage = msg;
    throw e;
  }

  async _resolveViaSpecificServer(domain, serverStr, options) {
    const parsed = parseDnsServer(serverStr);
    const directIp = await this._queryServerAt(domain, parsed.host, parsed.port, options);
    const a = (directIp.records || []).find(r => (r.type || '').toUpperCase() === 'A');
    if (a) {
      this.cache.set(domain, { ip: a.value, type: 'A', expiresAt: Date.now() + 60000, records: directIp.records, source: serverStr });
      return a.value;
    }
    throw new GurtError('ERR_NAME_NOT_RESOLVED', `No A record for ${domain} on fallback DNS ${serverStr}`);
  }

  async _queryServer(domain, options) {
    if (options._serverOverride) {
      const p = parseDnsServer(options._serverOverride);
      return this._queryServerAt(domain, p.host, p.port, options);
    }
    const p = parseDnsServer(this.dnsServer);
    return this._queryServerAt(domain, p.host, p.port, options);
  }

  async _queryServerAt(domain, dnsHost, dnsPort, options) {
    this.stats.queries++;
    const t0 = Date.now();
    let proxy = null;
    if (this.proxyGetter) {
      try { proxy = await this.proxyGetter(`gurt://${dnsHost}:${dnsPort}/`); } catch { proxy = null; }
    }
    const client = this._getClientForServer(dnsHost, dnsPort, proxy);
    client.setOption('getProxy', proxy ? (async () => proxy) : null);

    const body = JSON.stringify({ domain });
    // Connect directly to DNS IP (DNS server itself is addressed by IP or hostname)
    let dnsConnectHost = dnsHost;
    if (!net.isIP(dnsHost) && dnsHost !== 'localhost') {
      dnsConnectHost = await require('dns').promises.lookup(dnsHost).then(r => r.address).catch(() => dnsHost);
    }

    // Build gurt:// URL for DNS server (if dnsHost is an IP, direct; else resolve system DNS for DNS bootstrap)
    const urlHost = net.isIPv6(dnsConnectHost) ? `[${dnsConnectHost}]` : dnsConnectHost;
    const url = `gurt://${urlHost}${dnsPort !== 4878 ? ':' + dnsPort : ''}/resolve-full`;

    try {
      const resp = await client.request(url, {
        method: 'POST',
        headers: {
          host: dnsHost,
          'content-type': 'application/json',
          'user-agent': 'GURT-Client/1.0.0'
        },
        body,
        timeoutMs: options.timeoutMs || this.timeoutMs,
        connectTimeoutMs: Math.min(6000, options.timeoutMs || this.timeoutMs),
        handshakeTimeoutMs: Math.min(5000, options.timeoutMs || this.timeoutMs),
        enablePool: options.enablePool !== undefined ? options.enablePool : true
      });
      this.stats.lastUpstreamMs = Date.now() - t0;
      if (resp.statusCode !== 200) {
        throw new GurtError('ERR_NAME_NOT_RESOLVED', `DNS resolution failed for ${domain}: ${resp.statusCode} ${resp.statusMessage}`);
      }
      let data;
      try { data = JSON.parse(resp.body.toString('utf8')); }
      catch (e) { throw new GurtError('ERR_DNS_INVALID_RESPONSE', `Invalid DNS response JSON: ${e.message}`); }
      return data;
    } catch (err) {
      this.stats.lastUpstreamMs = Date.now() - t0;
      throw err;
    }
  }
}

module.exports = { GurtDnsResolver, DEFAULT_DNS_SERVER, parseDnsServer };
