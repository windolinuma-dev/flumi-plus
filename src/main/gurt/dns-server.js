'use strict';

/**
 * Local GURT-over-TLS DNS resolver server.
 * Speaks the official GURT DNS API: POST /resolve-full with JSON { "domain": "..." }
 * and response { name, tld, records: [{ id, type, name, value, ttl, priority }] }.
 *
 * Resolution order:
 *   1. Built-in / user local records (exact + wildcard, A/AAAA/CNAME values)
 *   2. In-memory upstream cache
 *   3. Upstream GURT DNS server (default 135.125.163.131:4878) with short timeout
 */

const net = require('net');
const { GurtServer } = require('./server');
const { GurtClient, GurtError } = require('./client');
const { parseDnsServer, DEFAULT_DNS_SERVER } = require('./dns');

function makeRecord(domain, value, ttl = 300) {
  const val = String(value).trim();
  if (net.isIP(val) === 4) {
    return { id: 1, type: 'A', name: domain, value: val, ttl, priority: null };
  }
  if (net.isIP(val) === 6) {
    return { id: 1, type: 'AAAA', name: domain, value: val, ttl, priority: null };
  }
  if (val.toLowerCase().startsWith('cname:')) {
    return { id: 1, type: 'CNAME', name: domain, value: val.slice(6).trim().replace(/\.$/, ''), ttl, priority: null };
  }
  // Non-IP hostname -> CNAME alias
  return { id: 1, type: 'CNAME', name: domain, value: val.replace(/\.$/, ''), ttl, priority: null };
}

function buildDnsPayload(domain, records) {
  const clean = domain.toLowerCase().replace(/\.$/, '');
  const labels = clean.split('.');
  const tld = labels.length > 1 ? labels[labels.length - 1] : clean;
  return { name: clean, tld, records };
}

class GurtDnsServer {
  constructor(options = {}) {
    this.certificateStore = options.certificateStore;
    this.upstreamDnsServer = options.upstreamDnsServer || DEFAULT_DNS_SERVER;
    this.getUpstreamDnsServer = options.getUpstreamDnsServer || null;
    this.getLocalRecords = options.getLocalRecords || (() => ({}));
    this.getProxy = options.getProxy || null;
    this.upstreamTimeoutMs = options.upstreamTimeoutMs || 4500;
    this.upstreamCache = new Map(); // domain -> { payload, expiresAt }
    this.negativeCache = new Map(); // domain -> { expiresAt, error }
    this.stats = { queries: 0, localHits: 0, cacheHits: 0, upstreamHits: 0, upstreamMisses: 0 };

    const creds = options.key && options.cert ? { key: options.key, cert: options.cert } : this.certificateStore.loadDevServerCredentials();
    this.server = new GurtServer({
      key: creds.key,
      cert: creds.cert,
      allowFallbackPort: true,
      maxBodyBytes: 1024 * 1024
    });

    this.server.post(['/resolve-full', '/resolve'], async (req, res) => {
      this.stats.queries++;
      let domain = '';
      if (req.body && req.body.length) {
        const parsed = req.json();
        if (parsed && typeof parsed.domain === 'string') domain = parsed.domain;
        else if (parsed && typeof parsed.name === 'string') domain = parsed.name;
        else domain = req.text().trim();
      }
      if (!domain && req.query.domain) domain = String(req.query.domain);
      domain = domain.trim().toLowerCase().replace(/\.$/, '').replace(/^gurt:\/\//, '').split('/')[0].split(':')[0];
      if (!domain) return res.status(400).json({ error: 'Missing domain in request body' });

      const result = await this.resolveFull(domain);
      if (!result) return res.status(404).json({ name: domain, tld: domain.split('.').pop(), records: [], error: 'Domain not found' });
      return res.status(200).json(result);
    });

    this.server.get('/health', (req, res) => {
      res.status(200).json({
        ok: true,
        service: 'Flumi Plus Local GURT DNS',
        upstreamDnsServer: this._getUpstream(),
        stats: this.stats
      });
    });
  }

  _getUpstream() {
    return (this.getUpstreamDnsServer ? this.getUpstreamDnsServer() : null) || this.upstreamDnsServer || DEFAULT_DNS_SERVER;
  }

  _lookupLocal(domain) {
    const recordsMap = this.getLocalRecords() || {};
    const lookupKeys = [domain];
    const labels = domain.split('.');
    for (let i = 1; i < labels.length - 1; i++) lookupKeys.push('*.' + labels.slice(i).join('.'));
    for (const key of lookupKeys) {
      const lowerMapKey = Object.keys(recordsMap).find(k => k.toLowerCase() === key);
      if (lowerMapKey === undefined) continue;
      const entry = recordsMap[lowerMapKey];
      if (entry === null || entry === undefined || entry === false) continue;
      if (Array.isArray(entry)) {
        const recs = entry.map((r, idx) => {
          if (typeof r === 'string') return Object.assign({}, makeRecord(domain, r), { id: idx + 1 });
          return Object.assign({ id: idx + 1, name: domain, ttl: 300, priority: null }, r);
        });
        return buildDnsPayload(domain, recs);
      }
      if (typeof entry === 'object' && entry.value) {
        return buildDnsPayload(domain, [Object.assign({ id: 1, name: domain, ttl: 300, priority: null }, entry)]);
      }
      return buildDnsPayload(domain, [makeRecord(domain, String(entry))]);
    }
    return null;
  }

  async resolveFull(domain) {
    domain = String(domain || '').trim().toLowerCase().replace(/\.$/, '');
    if (!domain) return null;

    // Local records first (including special localhost / loopback conveniences)
    if (domain === 'localhost') return buildDnsPayload(domain, [makeRecord(domain, '127.0.0.1')]);
    const local = this._lookupLocal(domain);
    if (local) { this.stats.localHits++; return local; }

    const now = Date.now();
    const cached = this.upstreamCache.get(domain);
    if (cached && cached.expiresAt > now) { this.stats.cacheHits++; return cached.payload; }

    const neg = this.negativeCache.get(domain);
    if (neg && neg.expiresAt > now) {
      this.stats.upstreamMisses++;
      return null;
    }

    try {
      const upstream = parseDnsServer(this._getUpstream());
      let connectHost = upstream.host;
      if (!net.isIP(connectHost) && connectHost !== 'localhost') {
        connectHost = await require('dns').promises.lookup(connectHost).then(r => r.address).catch(() => connectHost);
      }
      const urlHost = net.isIPv6(connectHost) ? `[${connectHost}]` : connectHost;
      const url = `gurt://${urlHost}${upstream.port !== 4878 ? ':' + upstream.port : ''}/resolve-full`;
      const proxy = this.getProxy ? await this.getProxy(`gurt://${connectHost}:${upstream.port}/`) : null;
      const client = new GurtClient({
        certificateStore: this.certificateStore,
        timeoutMs: this.upstreamTimeoutMs,
        connectTimeoutMs: this.upstreamTimeoutMs,
        handshakeTimeoutMs: this.upstreamTimeoutMs,
        enablePool: false,
        proxy
      });
      try {
        const resp = await client.request(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': 'GURT-Client/1.0.0' },
          body: JSON.stringify({ domain }),
          timeoutMs: this.upstreamTimeoutMs,
          connectTimeoutMs: this.upstreamTimeoutMs,
          handshakeTimeoutMs: this.upstreamTimeoutMs
        });
        if (resp.statusCode !== 200) throw new GurtError('ERR_DNS_UPSTREAM', `Upstream DNS returned ${resp.statusCode}`);
        const data = JSON.parse(resp.body.toString('utf8'));
        const records = Array.isArray(data.records) ? data.records.filter(r => r && r.type && r.value) : [];
        if (!records.length) {
          this.negativeCache.set(domain, { expiresAt: Date.now() + 10000, error: 'Empty records' });
          this.stats.upstreamMisses++;
          return null;
        }
        const payload = { name: data.name || domain, tld: data.tld || domain.split('.').pop(), records };
        const minTtl = records.reduce((m, r) => Math.min(m, Number(r.ttl) || 60), 300);
        this.upstreamCache.set(domain, { payload, expiresAt: Date.now() + Math.min(Math.max(minTtl, 15), 300) * 1000 });
        this.stats.upstreamHits++;
        return payload;
      } finally {
        client.closeAll();
      }
    } catch (err) {
      this.negativeCache.set(domain, { expiresAt: Date.now() + 10000, error: err.message });
      this.stats.upstreamMisses++;
      return null;
    }
  }

  clearCaches() {
    this.upstreamCache.clear();
    this.negativeCache.clear();
  }

  setUpstream(serverStr) {
    this.upstreamDnsServer = serverStr || DEFAULT_DNS_SERVER;
    this.clearCaches();
  }

  async listen(port = 14878, host = '127.0.0.1') {
    const res = await this.server.listen(port, host, { allowFallbackPort: true });
    this.port = res.port;
    this.host = res.host;
    return res;
  }

  async close() {
    await this.server.close();
  }
}

module.exports = { GurtDnsServer, makeRecord, buildDnsPayload };
