'use strict';

/**
 * Persistent JSON storage for Flumi Plus:
 * settings, bookmarks, history, downloads, crumbs (Flumi-compatible format),
 * local GURT search index and network log ring buffer.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function readJson(file, fallback) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    return JSON.parse(raw);
  } catch { return fallback; }
}

function writeJsonAtomic(file, data) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (e) {
    // ignore disk write errors to avoid crashing browser
  }
}

function uid() {
  return crypto.randomBytes(8).toString('hex');
}

const DEFAULT_BOOKMARKS = [
  { id: 'bm-flumiplus', title: 'Flumi Plus 官网 (GURT)', url: 'gurt://flumiplus.com', folder: 'Flumi Plus', dateAdded: Date.now() },
  { id: 'bm-flumiplus-https', title: 'Flumi Plus 官网 (HTTPS)', url: 'https://flumiplus.com', folder: 'Flumi Plus', dateAdded: Date.now() },
  { id: 'bm-ringle', title: 'Ringle 搜索 (GURT)', url: 'gurt://search.web', folder: 'GURT', dateAdded: Date.now() },
  { id: 'bm-lua', title: 'Lua 实验室', url: 'gurt://lua.web', folder: 'GURT', dateAdded: Date.now() },
  { id: 'bm-guide', title: 'GURT 开发指南', url: 'gurt://gurted.web', folder: 'GURT', dateAdded: Date.now() },
  { id: 'bm-docs', title: 'Gurted 官方文档', url: 'https://docs.gurted.com', folder: 'GURT', dateAdded: Date.now() },
  { id: 'bm-dns', title: 'GURT DNS 控制台', url: 'flumi://dns', folder: '', dateAdded: Date.now() },
  { id: 'bm-local-dns', title: 'DNS 服务状态 (GURT)', url: 'gurt://dns.web', folder: '', dateAdded: Date.now() }
];

const BUILTIN_LOCAL_DOMAINS = ['search.web', 'lua.web', 'demo.web', 'gurted.web', 'api.web', 'dns.web', 'ringle.web', 'test.web', 'flumiplus.com', 'www.flumiplus.com'];

class Store {
  constructor(userDataDir, options = {}) {
    this.dir = userDataDir;
    this.incognito = !!options.incognito;
    this.crumbsDir = path.join(userDataDir, 'crumbs');
    this.defaultDownloadDir = options.defaultDownloadDir || userDataDir;

    this.settingsFile = path.join(userDataDir, 'settings.json');
    this.bookmarksFile = path.join(userDataDir, 'bookmarks.json');
    this.historyFile = path.join(userDataDir, 'history.json');
    this.downloadsFile = path.join(userDataDir, 'downloads.json');
    this.searchIndexFile = path.join(userDataDir, 'search-index.json');
    this.dnsRecordsFile = path.join(userDataDir, 'dns-records.json');

    this.listeners = new Set();

    const defaultSettings = {
      dnsMode: 'local', // local | public | custom
      customDnsServer: '',
      localDnsEnabled: true,
      localDnsPort: 14878,
      upstreamDnsServer: '135.125.163.131:4878',
      searchEngineUrl: 'gurt://search.web?q=',
      proxyMode: 'system', // system | direct | custom
      proxyUrl: 'http://127.0.0.1:7888',
      verifyTls: true,
      userAgentMode: 'browser', // browser | official
      theme: 'system', // light | dark | flumi | system
      showBookmarksBar: true,
      downloadConfirmation: false,
      downloadDir: this.defaultDownloadDir,
      openHttpExternal: false,
      startupBehavior: 'newtab',
      startupUrl: 'gurt://search.web',
      localServerEnabled: true,
      localServerPort: 4878,
      luaEnabled: true
    };
    this.settings = Object.assign({}, defaultSettings, this.incognito ? {} : readJson(this.settingsFile, {}));
    if (!this.settings.downloadDir) this.settings.downloadDir = this.defaultDownloadDir;

    this.bookmarks = this.incognito ? DEFAULT_BOOKMARKS.slice() : readJson(this.bookmarksFile, null);
    if (!Array.isArray(this.bookmarks)) this.bookmarks = DEFAULT_BOOKMARKS.slice();

    this._timers = new Map();
    this.history = this.incognito ? [] : (readJson(this.historyFile, []) || []);
    this.downloads = this.incognito ? [] : (readJson(this.downloadsFile, []) || []);
    this.searchIndex = this.incognito ? [] : (readJson(this.searchIndexFile, null) || []);
    if (!Array.isArray(this.searchIndex)) this.searchIndex = [];
    if (!this.searchIndex.length && !this.incognito) this._seedSearchIndex();

    this.userDnsRecords = this.incognito ? {} : (readJson(this.dnsRecordsFile, {}) || {});

    this.networkLog = []; // ring buffer, in-memory only
    if (!this.incognito) {
      fs.mkdirSync(this.crumbsDir, { recursive: true });
    }
  }

  _seedSearchIndex() {
    const now = Date.now();
    const seed = [
      { url: 'gurt://flumiplus.com', title: 'Flumi Plus 官方网站 — GURT 协议浏览器', snippet: 'Flumi Plus 官方主页，支持 gurt://flumiplus.com 与 https://flumiplus.com 双协议访问，提供 Windows、macOS、Linux 安装包下载。' },
      { url: 'https://flumiplus.com', title: 'Flumi Plus 官方网站 (HTTPS)', snippet: 'Flumi Plus 官网标准 HTTPS 版本，介绍 GURT 协议、Lua 5.3、原子 CSS 与 Chrome 风格界面。' },
      { url: 'gurt://search.web', title: 'Ringle — GURT 搜索引擎', snippet: '搜索 GURT 加密网络中的网站、文档与页面。支持实时索引浏览过的 GURT 页面。' },
      { url: 'gurt://lua.web', title: 'Lua 实验室 — GURT Lua 与原子 CSS 演示', snippet: '体验 gurt.select、gurt.create、事件监听、fetch 协程、Canvas 绘图、Tween 动画、Crumbs 持久化与表单提交。' },
      { url: 'gurted://placeholder', title: '', snippet: '' },
      { url: 'gurt://gurted.web', title: 'GURT 协议与开发指南', snippet: 'GURT 协议、加密 DNS、HTML 标签、Utility CSS 工具类与 Lua API 完整中文参考文档。' },
      { url: 'gurt://gurted.web/html', title: 'GURT HTML 标签参考', snippet: 'icon、font、separator、input group、ol type 以及常用 HTML 标签在 GURT 中的用法。' },
      { url: 'gurt://gurted.web/css', title: 'GURT 原子 CSS 工具类速查', snippet: 'flex、grid、gap、p-4、bg-blue-500、text-xl、rounded、hover: 等原子样式说明。' },
      { url: 'gurt://gurted.web/lua', title: 'GURT Lua API 参考', snippet: 'gurt 对象、DOM 元素方法、classList、事件、Tween、Time、fetch、WebSocket、Regex、Crumbs。' },
      { url: 'gurt://gurted.web/protocol', title: 'GURT 网络协议与 DNS 解析', snippet: 'TCP 4878 端口、HANDSHAKE 明文握手、101 切换协议、强制 TLS 1.3、ALPN GURT/1.0、GurtCA 证书。' },
      { url: 'gurt://api.web/api/time', title: 'GURT JSON 时间 API', snippet: '返回当前 Unix 时间戳与格式化时间的 JSON 接口。' }
    ].filter(x => x.title);
    this.searchIndex = seed.map(s => ({ ...s, updatedAt: now }));
    this._saveSearchIndex();
  }

  _saveSearchIndex() {
    if (this.incognito) return;
    this._debouncedWrite('searchIndex', this.searchIndexFile, () => this.searchIndex.slice(0, 2000));
  }

  _debouncedWrite(key, file, getter, delay = 200) {
    if (this.incognito) return;
    if (this._timers.has(key)) clearTimeout(this._timers.get(key));
    const t = setTimeout(() => { this._timers.delete(key); writeJsonAtomic(file, getter()); }, delay);
    this._timers.set(key, t);
  }

  _emit(type, data) {
    for (const fn of this.listeners) {
      try { fn(type, data); } catch {}
    }
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  getSettings() { return Object.assign({}, this.settings); }

  updateSettings(patch) {
    const next = Object.assign({}, this.settings, patch || {});
    this.settings = next;
    if (!this.incognito) writeJsonAtomic(this.settingsFile, this.settings);
    this._emit('settings', this.getSettings());
    return this.getSettings();
  }

  // Bookmarks
  listBookmarks() { return this.bookmarks.slice(); }
  isBookmarked(url) { return this.bookmarks.some(b => b.url === url); }

  addBookmark({ title, url, folder = '' }) {
    const existing = this.bookmarks.find(b => b.url === url);
    if (existing) { existing.title = title || existing.title; existing.folder = folder; }
    else this.bookmarks.push({ id: uid(), title: title || url, url, folder: folder || '', dateAdded: Date.now() });
    writeJsonAtomic(this.bookmarksFile, this.bookmarks);
    this._emit('bookmarks', this.listBookmarks());
    return this.bookmarks.find(b => b.url === url);
  }

  updateBookmark(id, patch) {
    const b = this.bookmarks.find(x => x.id === id);
    if (b) { Object.assign(b, patch); writeJsonAtomic(this.bookmarksFile, this.bookmarks); this._emit('bookmarks', this.listBookmarks()); }
    return b;
  }

  removeBookmark(idOrUrl) {
    const before = this.bookmarks.length;
    this.bookmarks = this.bookmarks.filter(b => b.id !== idOrUrl && b.url !== idOrUrl);
    if (this.bookmarks.length !== before) {
      writeJsonAtomic(this.bookmarksFile, this.bookmarks);
      this._emit('bookmarks', this.listBookmarks());
    }
    return this.bookmarks.length !== before;
  }

  // History
  addHistory({ url, title, favicon = '', visitTime }) {
    if (!url || url.startsWith('flumi://newtab') || url === 'flumi://newtab' || url.startsWith('flumi://view-source')) return;
    const entry = { id: uid(), url, title: title || url, favicon: favicon || '', visitTime: visitTime || Date.now() };
    this.history.unshift(entry);
    if (this.history.length > 5000) this.history.length = 5000;
    this._debouncedWrite('history', this.historyFile, () => this.history);
    return entry;
  }

  listHistory(filter) {
    if (!filter) return this.history.slice(0, 2000);
    const q = String(filter).toLowerCase();
    return this.history.filter(h => (h.url || '').toLowerCase().includes(q) || (h.title || '').toLowerCase().includes(q)).slice(0, 2000);
  }

  removeHistory(id) {
    this.history = this.history.filter(h => h.id !== id);
    writeJsonAtomic(this.historyFile, this.history);
  }

  clearHistory(beforeTs) {
    if (beforeTs) this.history = this.history.filter(h => h.visitTime > beforeTs);
    else this.history = [];
    writeJsonAtomic(this.historyFile, this.history);
  }

  // Downloads metadata
  upsertDownload(entry) {
    const idx = this.downloads.findIndex(d => d.id === entry.id);
    if (idx !== -1) Object.assign(this.downloads[idx], entry);
    else this.downloads.unshift(entry);
    if (this.downloads.length > 500) this.downloads.length = 500;
    this._debouncedWrite('downloads', this.downloadsFile, () => this.downloads);
  }

  listDownloads() { return this.downloads.slice(); }
  clearFinishedDownloads() {
    this.downloads = this.downloads.filter(d => d.state === 'progressing');
    writeJsonAtomic(this.downloadsFile, this.downloads);
  }

  // Search index
  indexPage({ url, title, snippet }) {
    if (!url || !url.startsWith('gurt://')) return;
    if (url.includes('__post__')) return;
    const now = Date.now();
    const existing = this.searchIndex.find(e => e.url === url);
    const cleanTitle = (title || '').trim() || url;
    const cleanSnippet = (snippet || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (existing) {
      existing.title = cleanTitle;
      if (cleanSnippet) existing.snippet = cleanSnippet;
      existing.updatedAt = now;
      this.searchIndex.sort((a, b) => b.updatedAt - a.updatedAt);
    } else {
      this.searchIndex.unshift({ url, title: cleanTitle, snippet: cleanSnippet, updatedAt: now });
      if (this.searchIndex.length > 2000) this.searchIndex.length = 2000;
    }
    this._saveSearchIndex();
  }

  searchIndexQuery(q, limit = 25) {
    const query = String(q || '').trim().toLowerCase();
    if (!query) return this.searchIndex.slice(0, limit).map(e => ({ ...e, score: 1 }));
    const terms = query.split(/\s+/).filter(Boolean);
    const results = [];
    for (const e of this.searchIndex) {
      const title = (e.title || '').toLowerCase();
      const url = (e.url || '').toLowerCase();
      const snippet = (e.snippet || '').toLowerCase();
      let score = 0;
      if (title.includes(query)) score += 50;
      if (url.includes(query)) score += 30;
      if (snippet.includes(query)) score += 15;
      for (const t of terms) {
        if (title.includes(t)) score += 20;
        if (url.includes(t)) score += 12;
        if (snippet.includes(t)) score += 6;
      }
      if (score > 0) results.push({ ...e, score });
    }
    results.sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt);
    return results.slice(0, limit);
  }

  clearSearchIndex() {
    this.searchIndex = [];
    if (!this.incognito) this._seedSearchIndex();
  }

  // DNS records: merges built-in local domain defaults with user overrides
  getLocalDnsRecords() {
    const port = (this.localServerPortGetter ? this.localServerPortGetter() : this.settings.localServerPort) || 4878;
    void port;
    const out = {};
    for (const d of BUILTIN_LOCAL_DOMAINS) out[d] = '127.0.0.1';
    for (const [k, v] of Object.entries(this.userDnsRecords)) {
      const key = String(k).toLowerCase();
      if (v === null || v === '' || v === undefined || v === false) delete out[key];
      else out[key] = v;
    }
    return out;
  }

  getUserDnsRecords() { return Object.assign({}, this.userDnsRecords); }

  setUserDnsRecord(domain, value) {
    const key = String(domain || '').trim().toLowerCase();
    if (!key) return this.getUserDnsRecords();
    if (value === null || value === '' || value === undefined) delete this.userDnsRecords[key];
    else this.userDnsRecords[key] = String(value).trim();
    writeJsonAtomic(this.dnsRecordsFile, this.userDnsRecords);
    this._emit('dnsRecords', this.getUserDnsRecords());
    return this.getUserDnsRecords();
  }

  removeUserDnsRecord(domain) {
    return this.setUserDnsRecord(domain, null);
  }

  // Crumbs (Flumi-compatible storage format)
  _crumbFileForDomain(domain) {
    const safe = String(domain || 'default').replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(this.crumbsDir, safe + '.json');
  }

  _loadCrumbs(domain) {
    return readJson(this._crumbFileForDomain(domain), {}) || {};
  }

  _pruneCrumbs(data) {
    const now = Date.now() / 1000;
    let changed = false;
    for (const [k, v] of Object.entries(data)) {
      if (!v || typeof v !== 'object') { delete data[k]; changed = true; continue; }
      const life = Number(v.lifespan);
      if (!isNaN(life) && life >= 0 && now > (Number(v.created_at) || 0) + life) {
        delete data[k]; changed = true;
      }
    }
    return changed;
  }

  handleCrumbs(action, payloadJson, domain) {
    if (this.incognito) {
      this._memCrumbs = this._memCrumbs || {};
      this._memCrumbs[domain] = this._memCrumbs[domain] || {};
      const store = this._memCrumbs[domain];
      const p = safeParse(payloadJson, {});
      const now = Date.now() / 1000;
      for (const [k, v] of Object.entries(store)) if (v.lifespan >= 0 && now > v.created_at + v.lifespan) delete store[k];
      if (action === 'set') { if (p.name) store[p.name] = { name: p.name, value: String(p.value ?? ''), created_at: now, lifespan: p.lifetime !== undefined ? Number(p.lifetime) : -1 }; return 'true'; }
      if (action === 'get') return store[p.name] ? JSON.stringify(store[p.name].value) : 'null';
      if (action === 'delete') { const had = !!store[p.name]; delete store[p.name]; return had ? 'true' : 'false'; }
      if (action === 'getAll') { const out = {}; for (const [k, v] of Object.entries(store)) out[k] = v.lifespan >= 0 ? { name: v.name, value: v.value, expiry: v.created_at + v.lifespan } : { name: v.name, value: v.value }; return JSON.stringify(out); }
      return 'null';
    }

    const file = this._crumbFileForDomain(domain);
    const data = this._loadCrumbs(domain);
    const pruned = this._pruneCrumbs(data);
    const p = safeParse(payloadJson, {});
    const now = Date.now() / 1000;

    if (action === 'set') {
      if (p && p.name !== undefined && p.name !== null) {
        const life = p.lifetime !== undefined && p.lifetime !== null ? Number(p.lifetime) : -1;
        data[String(p.name)] = { name: String(p.name), value: String(p.value ?? ''), created_at: now, lifespan: isNaN(life) ? -1 : life };
        writeJsonAtomic(file, data);
      }
      return 'true';
    }
    if (action === 'get') {
      if (pruned) writeJsonAtomic(file, data);
      const entry = data[String(p.name)];
      return entry ? JSON.stringify(entry.value) : 'null';
    }
    if (action === 'delete') {
      const key = String(p.name);
      const had = Object.prototype.hasOwnProperty.call(data, key);
      delete data[key];
      if (had || pruned) writeJsonAtomic(file, data);
      return had ? 'true' : 'false';
    }
    if (action === 'getAll') {
      if (pruned) writeJsonAtomic(file, data);
      const out = {};
      for (const [k, v] of Object.entries(data)) {
        if (v && typeof v === 'object') {
          if (Number(v.lifespan) >= 0) out[k] = { name: v.name, value: v.value, expiry: Number(v.created_at) + Number(v.lifespan) };
          else out[k] = { name: v.name, value: v.value };
        }
      }
      return JSON.stringify(out);
    }
    return 'null';
  }

  // Network log (in-memory ring buffer for DevTools Network panel)
  logNetwork(entry) {
    this.networkLog.push(Object.assign({ id: uid(), timestamp: Date.now() }, entry));
    if (this.networkLog.length > 800) this.networkLog.splice(0, this.networkLog.length - 800);
  }

  getNetworkLog(sinceId) {
    if (!sinceId) return this.networkLog.slice(-200);
    const idx = this.networkLog.findIndex(e => e.id === sinceId);
    return idx === -1 ? this.networkLog.slice(-200) : this.networkLog.slice(idx + 1);
  }

  clearNetworkLog() { this.networkLog = []; }

  flushAll() {
    if (this.incognito) return;
    writeJsonAtomic(this.settingsFile, this.settings);
    writeJsonAtomic(this.bookmarksFile, this.bookmarks);
    writeJsonAtomic(this.historyFile, this.history);
    writeJsonAtomic(this.downloadsFile, this.downloads);
    writeJsonAtomic(this.searchIndexFile, this.searchIndex.slice(0, 2000));
    writeJsonAtomic(this.dnsRecordsFile, this.userDnsRecords);
  }
}

function safeParse(s, fb) {
  try { return typeof s === 'string' ? JSON.parse(s) : s; } catch { return fb; }
}

module.exports = { Store, DEFAULT_BOOKMARKS, BUILTIN_LOCAL_DOMAINS };
