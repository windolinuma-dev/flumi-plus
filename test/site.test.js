'use strict';

/**
 * Official website (flumiplus.com) backend tests — pure Node, offline loopback only.
 * Covers:
 *  - flumiplus.com TLS certificate (SAN, chain, validity) & built-in DNS/bookmark/search seeding
 *  - GURT protocol end-to-end via local dev server (SNI selection, strict TLS 1.3 + ALPN GURT/1.0,
 *    transpiler integration, Lua 5.3 syntax compilation, static assets, JSON APIs, virtual-host isolation)
 *  - HTTPS protocol end-to-end via LocalSiteService (TLS 1.3, strict CA + hostname verification,
 *    negative tests proving wrong hostname and untrusted CA are rejected)
 *  - Standalone dual-protocol server (tools/flumiplus-site-server.js)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const tls = require('tls');
const https = require('https');
const crypto = require('crypto');
const { X509Certificate } = crypto;

const { CertificateStore } = require('../src/main/gurt/certs');
const { GurtClient, GURT_ALPN } = require('../src/main/gurt/client');
const { Store, BUILTIN_LOCAL_DOMAINS } = require('../src/main/store');
const { createLocalDevServer } = require('../src/main/dev-site');
const { transpileGurtHtml } = require('../src/main/transpiler');
const { LocalSiteService } = require('../src/main/site/service');
const { isSiteHost, SITE_DOMAIN, SITE_VERSION } = require('../src/main/site/data');
const { loadDevCaPem } = require('../src/main/site/handler');
const { startDualSiteServer } = require('../tools/flumiplus-site-server');

function makeChecker(assert) {
  let count = 0;
  return {
    ok(cond, msg) { assert.ok(cond, msg); count++; },
    eq(a, b, msg) { assert.strictEqual(a, b, msg); count++; },
    includes(haystack, needle, msg) {
      assert.ok(String(haystack).includes(needle), (msg || 'includes') + ` — 期望包含 "${needle}"，实际片段: ${String(haystack).slice(0, 200)}`);
      count++;
    },
    get count() { return count; }
  };
}

function gurtHandshakeTls(port, servername, caPem, checkName) {
  return new Promise((resolve, reject) => {
    const raw = require('net').createConnection({ host: '127.0.0.1', port });
    let hsBuf = Buffer.alloc(0);
    let settled = false;
    const fail = (e) => { if (settled) return; settled = true; try { raw.destroy(); } catch (_) {} reject(e); };
    const timer = setTimeout(() => fail(new Error('GURT handshake timeout')), 6000);
    raw.on('error', fail);
    raw.on('connect', () => {
      raw.write(`HANDSHAKE / GURT/1.0.0\r\nhost: ${servername}\r\ncontent-length: 0\r\n\r\n`);
    });
    raw.on('data', (chunk) => {
      hsBuf = Buffer.concat([hsBuf, chunk]);
      const idx = hsBuf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      raw.removeAllListeners('data');
      const head = hsBuf.slice(0, idx).toString('utf8');
      if (!head.includes(' 101 ')) { clearTimeout(timer); return fail(new Error('Expected 101, got: ' + head.split('\r\n')[0])); }
      const leftover = hsBuf.slice(idx + 4);
      if (leftover.length) raw.unshift(leftover);

      const sock = tls.connect({
        socket: raw,
        servername,
        ALPNProtocols: [GURT_ALPN],
        minVersion: 'TLSv1.3',
        maxVersion: 'TLSv1.3',
        ca: [caPem],
        rejectUnauthorized: true,
        checkServerIdentity: (_sn, cert) => tls.checkServerIdentity(checkName || servername, cert)
      });
      sock.once('secureConnect', () => {
        if (settled) { sock.destroy(); return; }
        settled = true;
        clearTimeout(timer);
        const info = {
          protocol: sock.getProtocol(),
          alpn: sock.alpnProtocol,
          cert: new X509Certificate(sock.getPeerCertificate(true).raw)
        };
        sock.destroy();
        resolve(info);
      });
      sock.once('error', (e) => { clearTimeout(timer); try { sock.destroy(); } catch (_) {} if (!settled) { settled = true; reject(e); } });
    });
  });
}

function nodeHttpsGet(port, servername, caPem, pathOnly = '/') {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: '127.0.0.1',
      port,
      path: pathOnly,
      method: 'GET',
      servername,
      ca: caPem ? [caPem] : [],
      rejectUnauthorized: true,
      minVersion: 'TLSv1.3',
      maxVersion: 'TLSv1.3',
      timeout: 6000
    }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8'), socket: res.socket }));
    });
    req.on('timeout', () => req.destroy(new Error('HTTPS request timeout')));
    req.on('error', reject);
    req.end();
  });
}

function assertLuaCompiles(luaSource, assert) {
  const { lua, lauxlib, to_luastring } = require('fengari');
  const L = lauxlib.luaL_newstate();
  const status = lauxlib.luaL_loadstring(L, to_luastring(luaSource));
  if (status !== lua.LUA_OK) {
    const msg = lua.lua_tojsstring(L, -1);
    lua.lua_close(L);
    assert.fail('Lua 语法编译失败: ' + msg);
  }
  lua.lua_close(L);
}

// 1. Certificate, SAN, DNS & store seeding
async function testSiteCertAndDns(assert) {
  const c = makeChecker(assert);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flumi-site-cert-'));
  try {
    const root = path.resolve(__dirname, '..');
    const keyPem = fs.readFileSync(path.join(root, 'assets', 'dev-certs', 'flumiplus-server.key'), 'utf8');
    const crtPem = fs.readFileSync(path.join(root, 'assets', 'dev-certs', 'flumiplus-server.crt'), 'utf8');
    const caPem = loadDevCaPem();

    const x509 = new X509Certificate(crtPem);
    const ca = new X509Certificate(caPem);
    const privKeyObj = crypto.createPrivateKey(keyPem);

    c.ok(x509.verify(ca.publicKey), 'flumiplus-server 证书应由 FlumiPlus Local Dev CA 签发');
    const pubCheck = crypto.createPublicKey(privKeyObj).export({ type: 'spki', format: 'der' });
    const certPub = x509.publicKey.export({ type: 'spki', format: 'der' });
    c.ok(pubCheck.equals(certPub), 'flumiplus-server.key 与 .crt 公钥必须匹配');
    c.ok(x509.checkPrivateKey(privKeyObj), '证书与私钥配对');
    c.ok(x509.subjectAltName.includes('DNS:flumiplus.com'), 'SAN 必须包含 DNS:flumiplus.com');
    c.ok(x509.subjectAltName.includes('DNS:*.flumiplus.com'), 'SAN 必须包含 DNS:*.flumiplus.com');
    c.ok(!!x509.checkHost('flumiplus.com'), 'checkHost flumiplus.com 通过');
    c.ok(!!x509.checkHost('www.flumiplus.com'), 'checkHost www.flumiplus.com 通过');
    c.ok(!x509.checkHost('evil.flumiplus.com.evil.org'), 'checkHost 伪造后缀域名不应通过');
    c.ok(Date.now() > Date.parse(x509.validFrom) && Date.now() < Date.parse(x509.validTo), '证书当前在有效期内');

    // isSiteHost boundaries
    c.ok(isSiteHost('flumiplus.com'), 'flumiplus.com 命中');
    c.ok(isSiteHost('FLUMIPLUS.COM:18443'), '大写带端口命中');
    c.ok(isSiteHost('www.flumiplus.com.'), '末尾点 FQDN 命中');
    c.ok(isSiteHost('docs.flumiplus.com'), '子域名命中');
    c.ok(!isSiteHost('notflumiplus.com'), 'notflumiplus.com 不应命中');
    c.ok(!isSiteHost('flumiplus.com.evil.org'), 'flumiplus.com.evil.org 不应命中');
    c.ok(!isSiteHost('search.web'), 'search.web 不应命中');

    // Store local DNS records, bookmarks, search index
    c.ok(BUILTIN_LOCAL_DOMAINS.includes('flumiplus.com'), 'BUILTIN_LOCAL_DOMAINS 含 flumiplus.com');
    c.ok(BUILTIN_LOCAL_DOMAINS.includes('www.flumiplus.com'), 'BUILTIN_LOCAL_DOMAINS 含 www.flumiplus.com');
    const store = new Store(tmpDir, { defaultDownloadDir: tmpDir });
    store.localServerPortGetter = () => 4878;
    const dns = store.getLocalDnsRecords();
    c.eq(dns['flumiplus.com'], '127.0.0.1', '本地 DNS flumiplus.com → 127.0.0.1');
    c.eq(dns['www.flumiplus.com'], '127.0.0.1', '本地 DNS www.flumiplus.com → 127.0.0.1');
    c.eq(dns['search.web'], '127.0.0.1', '原有本地 DNS 不受影响');
    c.ok(store.listBookmarks().some(b => b.url === 'gurt://flumiplus.com'), '默认书签包含 gurt://flumiplus.com');
    c.ok(store.listBookmarks().some(b => b.url === 'https://flumiplus.com'), '默认书签包含 https://flumiplus.com');
    c.ok(store.searchIndexQuery('flumiplus.com').some(r => r.url.includes('flumiplus.com')), '搜索索引包含官网记录');

    const cs = new CertificateStore({ appDataDir: tmpDir, includeLocalDevCA: true });
    c.ok(cs.getCACertsArray().some(pem => String(pem).includes('BEGIN CERTIFICATE')), 'CertificateStore CA 列表非空');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return { assertions: c.count };
}

// 2. GURT end-to-end through local dev server with SNI
async function testGurtSiteServer(assert) {
  const c = makeChecker(assert);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flumi-site-gurt-'));
  const cs = new CertificateStore({ appDataDir: tmpDir, includeLocalDevCA: true });
  const store = new Store(tmpDir, { defaultDownloadDir: tmpDir });
  const dev = createLocalDevServer({ certificateStore: cs, store });
  let client = null;
  try {
    const { port } = await dev.start(0);
    c.ok(port > 0, '本地 GURT 服务器在随机空闲端口启动');

    const caPem = loadDevCaPem();
    // SNI flumiplus.com -> flumiplus cert; SNI lua.web -> dev-server cert (over standard GURT HANDSHAKE)
    const tSite = await gurtHandshakeTls(port, 'flumiplus.com', caPem);
    c.eq(tSite.protocol, 'TLSv1.3', 'SNI flumiplus.com 协商 TLS 1.3');
    c.eq(tSite.alpn, 'GURT/1.0', 'SNI flumiplus.com ALPN = GURT/1.0');
    c.includes(tSite.cert.subjectAltName, 'DNS:flumiplus.com', 'SNI flumiplus.com 返回专用证书');
    c.ok(!!tSite.cert.checkHost('flumiplus.com'), '证书匹配 flumiplus.com');

    const tOther = await gurtHandshakeTls(port, 'lua.web', caPem);
    c.includes(tOther.cert.subjectAltName, 'web', 'SNI lua.web 仍返回原 dev-server 证书（虚拟主机未受影响）');
    c.ok(!tOther.cert.subjectAltName.includes('flumiplus.com'), 'SNI lua.web 返回的证书 SAN 不含 flumiplus.com');

    // Negative: GURT SNI flumiplus.com but verify against wrong hostname must fail
    let wrongHostErr = null;
    try { await gurtHandshakeTls(port, 'flumiplus.com', caPem, 'evil.example.com'); } catch (e) { wrongHostErr = e; }
    c.ok(wrongHostErr !== null, 'GURT 证书主机名校验失败时必须拒绝握手');
    c.includes(String((wrongHostErr && (wrongHostErr.code || wrongHostErr.message)) || ''), 'ALT', '拒绝原因含 ALTNAME 不匹配');

    // Strictly verified GURT client (verifyTls: true)
    client = new GurtClient({
      certificateStore: cs,
      verifyTls: true,
      timeoutMs: 10000,
      connectTimeoutMs: 5000,
      handshakeTimeoutMs: 6000,
      enablePool: true,
      resolveDomain: (h) => {
        if (isSiteHost(h) || h === 'search.web' || h === 'lua.web') return Promise.resolve('127.0.0.1');
        return Promise.reject(new Error('unexpected DNS lookup: ' + h));
      }
    });
    const opts = { connectPort: port, timeoutMs: 10000 };

    const home = await client.request('gurt://flumiplus.com/', opts);
    c.eq(home.statusCode, 200, 'gurt://flumiplus.com/ 返回 200');
    c.includes(home.headers['content-type'], 'text/html', '首页 Content-Type 为 text/html');
    c.includes(home.headers['x-site-protocol'], 'gurt', '首页 x-site-protocol = gurt');
    const homeText = home.text();
    c.includes(homeText, 'Flumi Plus', '首页包含 Flumi Plus');
    c.includes(homeText, 'id="lua-badge"', '首页包含 Lua 状态徽标');
    c.includes(homeText, 'https://flumiplus.com/', '首页包含 HTTPS 切换链接');
    c.ok(home.tlsInfo && home.tlsInfo.protocol === 'TLSv1.3', 'GURT 传输层为 TLS 1.3');
    c.eq(home.tlsInfo.alpn, 'GURT/1.0', 'GURT ALPN 为 GURT/1.0');

    // Transpiler integration
    const fetcher = (absUrl) => client.request(absUrl, { connectPort: port }).then(r => r.text());
    const tr = await transpileGurtHtml(homeText, 'gurt://flumiplus.com/', fetcher);
    c.includes(tr.html, '<script type="gurt-lua"', '转译生成 gurt-lua 脚本标签');
    c.includes(tr.html, 'data-flumi-user="1"', '转译保留自定义样式表');
    c.includes(tr.html, 'href="gurt://flumiplus.com/download"', '相对链接 /download 解析为绝对 gurt:// 地址');
    c.includes(tr.html, 'src="gurt://flumiplus.com/screenshots/', '图片 src 解析为绝对 gurt:// 地址');
    c.includes(tr.title, 'Flumi Plus', '转译后 title 正确');

    // Compile embedded Lua 5.3 to guarantee zero syntax errors
    const scripts = [...tr.html.matchAll(/<script type="gurt-lua"[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
    c.ok(scripts.length >= 1, '首页至少包含一段 Lua 脚本');
    for (const s of scripts) assertLuaCompiles(s, assert);
    c.ok(true, '首页 Lua 5.3 脚本语法编译通过');

    // Other routes
    for (const [p, marker] of [
      ['/download', 'Flumi-Plus-' + SITE_VERSION + '-win-x64.exe'],
      ['/features', '功能'],
      ['/docs', 'Certbot']
    ]) {
      const r = await client.request('gurt://flumiplus.com' + p, opts);
      c.eq(r.statusCode, 200, `GURT ${p} 返回 200`);
      c.includes(r.text(), marker, `GURT ${p} 包含关键内容 ${marker}`);
    }

    // www subdomain
    const www = await client.request('gurt://www.flumiplus.com/', opts);
    c.eq(www.statusCode, 200, 'gurt://www.flumiplus.com/ 返回 200');

    // JSON APIs
    const apiTime = await client.request('gurt://flumiplus.com/api/time', opts);
    c.eq(apiTime.statusCode, 200, 'GURT /api/time 200');
    const jt = apiTime.json();
    c.eq(jt.protocol, 'GURT/1.0.0', '/api/time 协议字段为 GURT/1.0.0');
    c.ok(typeof jt.timestamp === 'number' && jt.timestamp > 1700000000, '/api/time timestamp 有效');

    const echo = await client.request('gurt://flumiplus.com/api/echo?from=test', Object.assign({ method: 'POST', body: 'hello-gurt', headers: { 'content-type': 'text/plain' } }, opts));
    c.eq(echo.statusCode, 200, 'POST /api/echo 200');
    c.eq(echo.json().body, 'hello-gurt', '/api/echo 正确回显 POST body');

    // Static images & CSS & 404
    const png = await client.request('gurt://flumiplus.com/screenshots/newtab-dark.png', opts);
    c.eq(png.statusCode, 200, '截图静态资源 200');
    c.includes(png.headers['content-type'], 'image/png', '截图为 image/png');
    c.ok(png.body.length > 1000, '截图字节非空');
    const headPng = await client.request('gurt://flumiplus.com/screenshots/newtab-dark.png', Object.assign({ method: 'HEAD' }, opts));
    c.eq(headPng.statusCode, 200, 'HEAD 请求 200');
    c.eq(headPng.body.length, 0, 'HEAD 响应无 body');

    const logo = await client.request('gurt://flumiplus.com/logo-small.png', opts);
    c.eq(logo.statusCode, 200, 'logo-small.png 200');

    const nf = await client.request('gurt://flumiplus.com/no-such-page-xyz', opts);
    c.eq(nf.statusCode, 404, '不存在路径返回 404');

    // Other local virtual hosts still work (middleware did not hijack them)
    const sr = await client.request('gurt://search.web/', opts);
    c.eq(sr.statusCode, 200, 'gurt://search.web 仍正常返回');
    c.ok(sr.headers['x-site-domain'] !== SITE_DOMAIN, 'search.web 未被官网中间件接管');
  } finally {
    if (client) client.closeAll();
    await dev.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return { assertions: c.count };
}

// 3. HTTPS end-to-end + negative strict TLS verification tests
async function testHttpsSiteService(assert) {
  const c = makeChecker(assert);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flumi-site-https-'));
  const cs = new CertificateStore({ appDataDir: tmpDir, includeLocalDevCA: true });
  const svc = new LocalSiteService({ certificateStore: cs, preferredPort: 0 });
  try {
    await svc.start(0);
    c.ok(svc.port > 0 && svc.running, 'LocalSiteService 在随机端口启动');

    for (const p of ['/', '/features', '/download', '/docs', '/site.css', '/site.js', '/logo.png', '/favicon.ico']) {
      const r = await svc.fetchViaHttps(new URL('https://flumiplus.com' + p));
      c.eq(r.statusCode, 200, `HTTPS ${p} 返回 200`);
      c.ok(r.tlsInfo && r.tlsInfo.protocol === 'TLSv1.3', `HTTPS ${p} TLS 协议为 ${r.tlsInfo && r.tlsInfo.protocol}`);
      c.ok(r.tlsInfo.verified === true && r.tlsInfo.cipher, `HTTPS ${p} 证书校验通过且 cipher 非空`);
    }

    const home = await svc.fetchViaHttps(new URL('https://flumiplus.com/'));
    const html = home.body.toString('utf8');
    c.includes(html, '/site.css', 'HTTPS 首页引用 /site.css');
    c.includes(html, '/site.js', 'HTTPS 首页引用 /site.js');
    c.includes(html, 'gurt://flumiplus.com/', 'HTTPS 首页包含跳转 gurt://flumiplus.com 的链接');
    c.ok(!html.includes('gurt-lua'), 'HTTPS 页面不包含 GURT Lua 脚本标签');
    c.ok(!html.includes(':18443'), 'HTTPS 页面链接不泄漏内部端口号');

    c.ok(home.tlsInfo.peerCert && home.tlsInfo.peerCert.subjectAltName.includes('flumiplus.com'), 'TLS 对端证书 SAN 含 flumiplus.com');
    c.ok(home.tlsInfo.cipher.includes('AES') || home.tlsInfo.cipher.includes('CHACHA'), '加密套件为 AEAD 强套件: ' + home.tlsInfo.cipher);
    c.ok(svc.getTlsInfo('https://flumiplus.com'), 'getTlsInfo 缓存了该 origin 的 TLS 信息');

    const api = await svc.fetchViaHttps(new URL('https://flumiplus.com/api/time'));
    const jd = JSON.parse(api.body.toString('utf8'));
    c.ok(jd.protocol && jd.protocol.startsWith('HTTPS'), '/api/time 在 HTTPS 下返回 HTTPS 协议标识: ' + jd.protocol);

    const conn = await svc.fetchViaHttps(new URL('https://flumiplus.com/api/connection'));
    c.eq(JSON.parse(conn.body.toString('utf8')).scheme, 'https:', '/api/connection scheme = https:');

    // NEGATIVE TEST 1: Wrong SNI / hostname must fail verification
    let wrongHostErr = null;
    try {
      await nodeHttpsGet(svc.port, 'evil.example.com', loadDevCaPem(), '/');
    } catch (e) { wrongHostErr = e; }
    c.ok(wrongHostErr !== null, 'SNI/主机名为 evil.example.com 时必须握手失败（未关闭域名校验）');
    c.ok(/ALTNAME|CERT|Hostname|hostname|IP address/i.test(String(wrongHostErr && (wrongHostErr.code || wrongHostErr.message))), '失败原因为证书域名不匹配: ' + (wrongHostErr && (wrongHostErr.code || wrongHostErr.message)));

    // NEGATIVE TEST 2: Untrusted CA (empty CA list) must fail chain verification
    let untrustedErr = null;
    try {
      await nodeHttpsGet(svc.port, 'flumiplus.com', null, '/');
    } catch (e) { untrustedErr = e; }
    c.ok(untrustedErr !== null, '不信任签发 CA 时握手必须失败（未跳过证书链校验）');
    c.ok(/CERT|SELF_SIGNED|ISSUER|UNABLE|AUTHORITY/i.test(String(untrustedErr && (untrustedErr.code || untrustedErr.message))), '失败原因为证书链不受信任: ' + (untrustedErr && (untrustedErr.code || untrustedErr.message)));

    // NEGATIVE TEST 3: TLS 1.2 client must be rejected (server requires TLS 1.3 minimum)
    let tls12Rejected = false;
    try {
      await new Promise((resolve, reject) => {
        const req = https.request({
          hostname: '127.0.0.1', port: svc.port, path: '/', servername: 'flumiplus.com',
          ca: [loadDevCaPem()], rejectUnauthorized: true,
          minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2'
        }, (res) => { res.resume(); res.on('end', resolve); });
        req.on('error', reject);
        req.end();
      });
    } catch (_) { tls12Rejected = true; }
    c.ok(tls12Rejected, '仅支持 TLS 1.2 的客户端被拒绝连接');
  } finally {
    await svc.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return { assertions: c.count };
}

// 4. Standalone dual-protocol server (tools/flumiplus-site-server.js)
async function testDualStandaloneServer(assert) {
  const c = makeChecker(assert);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flumi-site-dual-'));
  const cs = new CertificateStore({ appDataDir: tmpDir, includeLocalDevCA: true });
  let inst = null;
  let client = null;
  try {
    inst = await startDualSiteServer({ bind: '127.0.0.1', gurtPort: 0, httpsPort: 0, allowGurtFallback: false });
    c.ok(inst.gurtPort > 0 && inst.httpsPort > 0, '独立双协议服务器启动成功');

    client = new GurtClient({
      certificateStore: cs,
      verifyTls: true,
      enablePool: false,
      timeoutMs: 8000,
      resolveDomain: () => Promise.resolve('127.0.0.1')
    });
    const gr = await client.request('gurt://flumiplus.com/', { connectPort: inst.gurtPort });
    c.eq(gr.statusCode, 200, '独立服务器 GURT 访问 200');
    c.includes(gr.text(), 'LUA_INIT', 'GURT 返回 GURT 版本页面');

    // Also reachable via IP host header on GURT
    const ipGr = await client.request('gurt://127.0.0.1:' + inst.gurtPort + '/', {});
    c.eq(ipGr.statusCode, 200, 'GURT 通过 IP 直连同样可访问');

    const hr = await nodeHttpsGet(inst.httpsPort, 'flumiplus.com', loadDevCaPem(), '/download');
    c.eq(hr.statusCode, 200, '独立服务器 HTTPS 访问 /download 200');
    c.includes(hr.body, 'os-tab', 'HTTPS 返回标准 HTML/CSS 版本下载页');

    const post = await new Promise((resolve, reject) => {
      const r2 = https.request({
        hostname: '127.0.0.1', port: inst.httpsPort, path: '/api/echo', method: 'POST',
        servername: 'flumiplus.com', ca: [loadDevCaPem()], rejectUnauthorized: true,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength('{"hi":1}') }
      }, (res) => {
        const chunks = [];
        res.on('data', d => chunks.push(d));
        res.on('end', () => resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
      });
      r2.on('error', reject);
      r2.end('{"hi":1}');
    });
    c.eq(post.body, '{"hi":1}', 'HTTPS POST body 完整回显');
  } finally {
    if (client) client.closeAll();
    if (inst) await inst.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return { assertions: c.count };
}

module.exports = {
  testSiteCertAndDns,
  testGurtSiteServer,
  testHttpsSiteService,
  testDualStandaloneServer
};
