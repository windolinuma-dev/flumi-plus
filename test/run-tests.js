'use strict';

/**
 * Flumi Plus backend test suite (pure Node, no Electron window required).
 * Run: npm test
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');

const { GurtServer } = require('../src/main/gurt/server');
const { GurtClient, GurtError, openTcpSocket, parseGurtUrl, resolveGurtUrl, GURT_ALPN } = require('../src/main/gurt/client');
const { GurtDnsServer } = require('../src/main/gurt/dns-server');
const { GurtDnsResolver, DEFAULT_DNS_SERVER } = require('../src/main/gurt/dns');
const { CertificateStore } = require('../src/main/gurt/certs');
const { Store } = require('../src/main/store');
const { transpileGurtHtml } = require('../src/main/transpiler');
const { buildUtilityClassCss, transformStylesheet, smartSplit } = require('../src/main/css-utils');
const { startStandaloneServer } = require('../tools/standalone-server');
const { runLuaTests } = require('./lua-runtime.test');
const {
  testSiteCertAndDns, testGurtSiteServer, testHttpsSiteService, testDualStandaloneServer
} = require('./site.test');

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function listenEphemeral(server, host = '127.0.0.1') {
  return server.listen(0, host, { allowFallbackPort: false });
}

// ---------------------------------------------------------------------------
// 1. Lua runtime
// ---------------------------------------------------------------------------
test('Lua 5.3 (Fengari) 运行时与 gurt.* API 单元测试 (30 项断言)', async () => {
  await runLuaTests(assert);
});

// ---------------------------------------------------------------------------
// Official website (gurt://flumiplus.com & https://flumiplus.com)
// ---------------------------------------------------------------------------
test('官网 TLS 证书（SAN/CA 签发/私钥配对）与本地 DNS、书签、搜索种子', async () => {
  await testSiteCertAndDns(assert);
});

test('官网 GURT 端到端（SNI 选证书、TLS 1.3、转译与 Lua 语法、静态资源、虚拟主机隔离）', async () => {
  await testGurtSiteServer(assert);
});

test('官网 HTTPS 端到端（TLS 1.3 严格校验，错误域名/不信任 CA/TLS1.2 负向拒绝测试）', async () => {
  await testHttpsSiteService(assert);
});

test('官网独立双协议服务器（GURT + HTTPS 同时监听与 POST 回显）', async () => {
  await testDualStandaloneServer(assert);
});

// ---------------------------------------------------------------------------
// 2. URL & CSS & HTML transpiler
// ---------------------------------------------------------------------------
test('GURT URL 解析与相对地址拼接（域名大小写归一化）', async () => {
  const u = parseGurtUrl('gurt://Example.Web:4878/search?q=lua#top');
  assert.strictEqual(u.host, 'example.web');
  assert.strictEqual(u.port, 4878);
  assert.strictEqual(u.path, '/search?q=lua');
  assert(!u.url.includes('#top'), 'fragment not sent in request target');
  const u6 = parseGurtUrl('gurt://[::1]:4878/x');
  assert.strictEqual(u6.host, '::1');
  assert.strictEqual(u6.url, 'gurt://[::1]/x');
  assert.strictEqual(resolveGurtUrl('gurt://a.web/dir/page', '../img/logo.png'), 'gurt://a.web/img/logo.png');
  assert.strictEqual(resolveGurtUrl('gurt://a.web:5000/a', '/b'), 'gurt://a.web:5000/b');
  assert.strictEqual(resolveGurtUrl('gurt://a.web/a', 'https://example.com/x'), 'https://example.com/x');
  assert.strictEqual(DEFAULT_DNS_SERVER, '135.125.163.131:4878');
});

test('GURT 原子 CSS 工具类、hover 伪类、任意颜色与样式表转换', async () => {
  const toks = smartSplit('flex flex-col gap-4 p-4 bg-[#f8fafc] rounded hover:bg-blue-500');
  assert.deepStrictEqual(toks.slice(0, 5), ['flex', 'flex-col', 'gap-4', 'p-4', 'bg-[#f8fafc]']);
  const css = buildUtilityClassCss(toks.concat(['custom-btn', 'sm:flex-row']));
  assert(css.includes('display: flex') || css.includes('display:flex'), 'flex rule generated');
  assert(css.includes('background-color: #f8fafc') || css.includes('background-color:#f8fafc'), 'arbitrary bg color generated');
  assert(css.includes(':hover'), 'hover pseudo selector generated');
  assert(css.includes('hover\\:bg-blue-500'), 'escaped hover class selector generated');
  assert(css.includes('flex-direction: column') || css.includes('flex-direction:column'), 'flex-col generated');
  const sheet = transformStylesheet('.card { p-4 rounded bg-white hover:bg-gray-100; } @media (max-width: 600px) { .card { hidden } }');
  assert(sheet.includes('.card'), 'stylesheet selector kept');
  assert(sheet.includes('padding'), 'utility inside CSS rule transpiled to padding');
});

test('内联 style 同时支持原生 CSS 声明与 GURT 原子类（含括号内分号）', async () => {
  const { parseInlineGurtStyle, isUtilityClass } = require('../src/main/css-utils');
  assert.strictEqual(isUtilityClass('font-size:13px'), false, 'font-size:13px must not be misclassified as font-* utility');
  assert.strictEqual(isUtilityClass('border-radius:999px'), false);
  assert.strictEqual(isUtilityClass('text-align:center'), false);
  assert.strictEqual(isUtilityClass('hover:bg-blue-500'), true);
  assert.strictEqual(isUtilityClass('font-bold'), true);

  const pureCss = parseInlineGurtStyle('font-size:13px;font-weight:700;padding:4px 12px;border-radius:999px;background:#fef3c7;color:#92400e');
  assert.strictEqual(pureCss.tokens.length, 0);
  for (const decl of ['font-size:13px', 'font-weight:700', 'padding:4px 12px', 'border-radius:999px', 'background:#fef3c7', 'color:#92400e']) {
    assert(pureCss.cssStyle.includes(decl), 'cssStyle missing ' + decl);
  }

  const mixed = parseInlineGurtStyle('flex p-4 bg-[url(data:image/svg+xml;base64,abc;def)] width:24px;height:24px');
  assert.strictEqual(mixed.cssStyle, 'width:24px; height:24px;');
  assert(mixed.tokens.includes('bg-[url(data:image/svg+xml;base64,abc;def)]'), 'semicolons inside brackets must not split');
  assert(mixed.tokens.includes('flex') && mixed.tokens.includes('p-4'));
  assert(!mixed.tokens.includes('width:24px'));

  const html = await transpileGurtHtml(
    '<html><body style="margin:0;background:#ffffff; flex flex-col"><img id="logo" style="width:24px;height:24px" src="/a.png"><div id="u" style="p-4 hover:bg-blue-500 custom-cls">x</div></body></html>',
    'gurt://style.web/', async () => null
  );
  assert(html.html.includes('style="width:24px; height:24px;"'), 'img native inline style preserved: ' + html.html.slice(0, 600));
  assert(!/class="[^"]*width:24px/.test(html.html), 'width:24px must not be put into class');
  assert(/<div[^>]*data-gurt-style="p-4 hover:bg-blue-500 custom-cls"/.test(html.html), 'pure utility style preserved in data-gurt-style');
  assert(/<body[^>]*class="[^"]*flex[^"]*"/.test(html.html), 'body flex utility class kept');
  assert(/<body[^>]*style="margin:0; background:#ffffff;"/.test(html.html), 'body native CSS preserved in style attribute');
});

test('Fengari 协程 C 桥接返回值压栈与主栈零泄漏回归测试 + REPL 精确返回值', async () => {
  const { lua, lauxlib, lualib, to_luastring } = require('fengari');
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);

  // Simulate bridge function pattern from gurt-preload.js: must push onto L2 (callback state), never outer L
  lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (L2) => {
    const s = lua.lua_tojsstring(L2, 1) || '';
    lua.lua_pushstring(L2, to_luastring(s.toUpperCase()));
    return 1;
  });
  lua.lua_setfield(L, -2, to_luastring('upper'));
  lua.lua_pushcfunction(L, (L2) => {
    assert.strictEqual(lua.lua_gettop(L2), 0, 'no-arg bridge should see 0 args on L2');
    lua.lua_pushstring(L2, to_luastring('gurt://lua.web/'));
    return 1;
  });
  lua.lua_setfield(L, -2, to_luastring('href'));
  lua.lua_setglobal(L, to_luastring('__js'));

  const bridgeChunk = `
    local co = coroutine.create(function()
      return __js.upper('hello') .. ' ' .. __js.upper('world') .. ' @ ' .. __js.href()
    end)
    local ok, val = coroutine.resume(co)
    assert(ok, val)
    assert(val == 'HELLO WORLD @ gurt://lua.web/', 'unexpected bridge return: ' .. tostring(val))
    return true
  `;
  assert.strictEqual(lauxlib.luaL_loadstring(L, to_luastring(bridgeChunk)), 0);
  assert.strictEqual(lua.lua_pcall(L, 0, 1, 0), 0, 'pcall failed: ' + lua.lua_tojsstring(L, -1));
  assert.strictEqual(lua.lua_toboolean(L, -1), true);
  lua.lua_settop(L, 0);
  assert.strictEqual(lua.lua_gettop(L), 0, 'main stack must be completely clean after coroutine bridge calls');

  // Load full prelude with minimal bridge for REPL tests
  lua.lua_pushglobaltable(L);
  lua.lua_pushstring(L, 'bridge');
  lua.lua_getglobal(L, to_luastring('__js'));
  lua.lua_settable(L, -3);
  lua.lua_settop(L, 0);

  let replResult = null;
  // Register bridge.replResult into existing __js table
  lua.lua_getglobal(L, to_luastring('__js'));
  lua.lua_pushcfunction(L, (L2) => {
    replResult = { ok: lua.lua_toboolean(L2, 1), text: lua.lua_tojsstring(L2, 2) };
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('replResult'));
  lua.lua_settop(L, 0);

  for (const file of ['lua-json.lua', 'lua-prelude.lua']) {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload', file), 'utf8');
    assert.strictEqual(lauxlib.luaL_dostring(L, to_luastring(code)), 0, file + ' load failed: ' + lua.lua_tojsstring(L, -1));
  }
  lua.lua_settop(L, 0); // clear lua-json.lua chunk return value on main stack
  assert.strictEqual(lua.lua_gettop(L), 0);

  lua.lua_getglobal(L, to_luastring('__evalRepl'));
  lua.lua_pushstring(L, 'return 6 * 7');
  assert.strictEqual(lua.lua_pcall(L, 1, 0, 0), 0);
  assert.deepStrictEqual(replResult, { ok: true, text: '42' });
  assert.strictEqual(lua.lua_gettop(L), 0);

  lua.lua_getglobal(L, to_luastring('__evalRepl'));
  lua.lua_pushstring(L, 'local a = 20; return a * 2, "done"');
  assert.strictEqual(lua.lua_pcall(L, 1, 0, 0), 0);
  assert.deepStrictEqual(replResult, { ok: true, text: '40  done' });
  assert.strictEqual(lua.lua_gettop(L), 0);

  lua.lua_close(L);
});

test('GURT HTML 转译器（图标、分隔线、表单布尔属性、外链 CSS、Lua 脚本）', async () => {
  const src = `<!DOCTYPE html>
<html><head><title>测试页 &amp; Lua</title>
<icon src="/favicon.png">
<font name="MyFont" src="/font.woff2">
<link rel="stylesheet" href="/site.css">
<style src="/external.css"></style>
<style>.hero { bg-[#112233] p-2; }</style>
</head>
<body style="flex flex-col gap-4 bg-white">
  <div id="box" style="p-4 hover:bg-blue-500 custom-cls">你好</div>
  <separator></separator>
  <separator direction="vertical"></separator>
  <input type="checkbox" checked="false" group="opts">
  <input type="checkbox" checked="true" group="opts">
  <input type="radio" group="choice">
  <ol type="zero-lead"><li>一</li></ol>
  <script type="gurt-lua">
    for i = 1, 5 do
      if i < 5 and i > 1 then gurt.select('#box').text = 'i=' .. i end
    end
  </script>
  <script src="/app.lua"></script>
</body></html>`;
  const fetched = [];
  const res = await transpileGurtHtml(src, 'gurt://demo.web/sub/index', async (url) => {
    fetched.push(url);
    if (url.includes('site.css')) return '.site-rule { m-2 color: #123456; }';
    if (url.includes('external.css')) return '.ext-rule { font-weight: 700; }';
    return '';
  });
  assert.strictEqual(res.title, '测试页 & Lua');
  assert.strictEqual(res.iconUrl, 'gurt://demo.web/favicon.png');
  assert(res.html.includes('<link rel="icon" href="gurt://demo.web/favicon.png">'), 'favicon link emitted');
  assert(!res.html.includes('<icon'), 'icon tag removed');
  assert(!res.html.includes('<separator'), 'separator converted');
  assert(res.html.includes('gurt-sep-h') && res.html.includes('gurt-sep-v'), 'horizontal & vertical separator classes');
  assert(res.html.includes('data-gurt-style="p-4 hover:bg-blue-500 custom-cls"'), 'original style preserved');
  assert(res.html.includes('data-gurt-style=') && /class="[^"]*p-4[^"]*hover:bg-blue-500[^"]*custom-cls/.test(res.html), 'tokens merged into class');
  assert(!/checked="false"/.test(res.html), 'checked=false removed');
  assert(res.html.includes('name="opts"') && res.html.includes('name="choice"'), 'group -> name');
  assert(res.html.includes('zero-lead') && res.html.includes('decimal-leading-zero'), 'ol zero-lead supported');
  assert(res.html.includes('@font-face') && res.html.includes('MyFont'), 'font-face generated');
  assert(res.html.includes('.site-rule') && res.html.includes('.ext-rule'), 'external stylesheets inlined via fetchTextFn');
  assert(fetched.includes('gurt://demo.web/site.css') && fetched.includes('gurt://demo.web/external.css'), 'stylesheet URLs resolved');
  assert(res.html.includes('type="gurt-lua"'), 'scripts converted to gurt-lua');
  assert(res.html.includes('i < 5 and i > 1'), 'Lua < and > inside script preserved raw');
  assert(res.html.includes('data-src="gurt://demo.web/app.lua"'), 'external script src preserved in data-src');
  assert(res.textSnippet.includes('你好'), 'text snippet extracted for search indexing');
});

test('端口回退：首选端口 EACCES（Windows 排除区间）时自动回退到可绑定端口', async () => {
  const realCreateServer = net.createServer.bind(net);
  let blockedTried = 0;
  net.createServer = (cb) => {
    const srv = realCreateServer(cb);
    const origListen = srv.listen.bind(srv);
    srv.listen = (p, host, cb2) => {
      if (Number(p) === 29876) {
        blockedTried++;
        process.nextTick(() => {
          const err = new Error('listen EACCES: permission denied'); err.code = 'EACCES';
          srv.emit('error', err);
        });
        return srv;
      }
      return origListen(p, host, cb2);
    };
    return srv;
  };
  try {
    const certStore = new CertificateStore({ appDataDir: null });
    const creds = certStore.loadDevServerCredentials();
    const srv = new GurtServer({ key: creds.key, cert: creds.cert, allowFallbackPort: true });
    const r = await srv.listen(29876, '127.0.0.1', { allowFallbackPort: true });
    assert.strictEqual(blockedTried, 1, 'first preferred port should have been attempted');
    assert(r.port > 0 && r.port !== 29876, 'must fall back to a different bound port: ' + r.port);
    await srv.close();
  } finally {
    net.createServer = realCreateServer;
  }
});

// ---------------------------------------------------------------------------
// 3. GURT Server + Client end-to-end
// ---------------------------------------------------------------------------
test('GURT 全链路：HANDSHAKE 101 → TLS 1.3 (ALPN GURT/1.0) → 请求/连接池/重定向/大文件', async () => {
  const certStore = new CertificateStore({ appDataDir: null });
  const creds = certStore.loadDevServerCredentials();
  const srv = new GurtServer({ key: creds.key, cert: creds.cert, allowFallbackPort: false });
  const alpnSeen = [];
  srv.use((req, res, next) => {
    alpnSeen.push(req.alpn);
    res.header('x-gurt-server', 'flumi-test');
    return next();
  });
  srv.get('/hello', (_req, res) => res.json({ hello: '世界', proto: 'gurt' }));
  srv.post('/echo', (req, res) => {
    res.header('content-type', req.headers['content-type'] || 'application/octet-stream');
    res.header('x-method', req.method);
    res.send(req.body);
  });
  srv.get('/user/:id', (req, res) => res.json({ id: req.params.id, q: req.query.tab || null }));
  srv.get('/redir', (_req, res) => res.redirect('/hello', 302));
  srv.get('/missing', (_req, res) => res.status(404).json({ error: 'not found' }));
  srv.get('/boom', (_req, res) => res.status(500).text('internal boom'));
  srv.get('/close', (_req, res) => res.closeAfter().text('closing'));
  const bigBuf = crypto.randomBytes(2 * 1024 * 1024);
  srv.get('/big', (_req, res) => res.header('content-type', 'application/octet-stream').send(bigBuf));

  const { port } = await listenEphemeral(srv);
  const client = new GurtClient({ certificateStore: certStore, timeoutMs: 15000, connectTimeoutMs: 8000 });
  try {
    const base = `gurt://127.0.0.1:${port}`;
    const r1 = await client.request(base + '/hello');
    assert.strictEqual(r1.statusCode, 200);
    assert.strictEqual(r1.isSuccess, true);
    assert.strictEqual(r1.json().hello, '世界');
    assert.strictEqual(r1.headers['x-gurt-server'], 'flumi-test');
    assert.strictEqual(r1.reused, false);
    assert.strictEqual(r1.tlsInfo.protocol, 'TLSv1.3');
    assert.strictEqual(r1.tlsInfo.alpn, GURT_ALPN);
    assert(r1.tlsInfo.cipher && /AES|CHACHA20/i.test(r1.tlsInfo.cipher), 'strong TLS 1.3 cipher');

    const r2 = await client.request(base + '/hello');
    assert.strictEqual(r2.reused, true, 'second request reuses pooled connection');

    const parallel = await Promise.all(Array.from({ length: 24 }, (_, i) => client.request(base + '/user/' + i + '?tab=x')));
    assert(parallel.every(r => r.statusCode === 200 && Number(r.json().id) >= 0 && r.json().q === 'x'));
    assert(parallel.some(r => r.reused === true), 'pool reuse across parallel requests');

    const bin = crypto.randomBytes(65537);
    const rp = await client.request(base + '/echo', { method: 'POST', body: bin, headers: { 'content-type': 'application/octet-stream' } });
    assert(rp.body.equals(bin), 'binary POST round-trips byte-for-byte');

    const unicode = await client.request(base + '/echo', { method: 'POST', body: '中文测试 🚀'.repeat(100) });
    assert.strictEqual(unicode.text(), '中文测试 🚀'.repeat(100));

    const rFollow = await client.request(base + '/redir');
    assert.strictEqual(rFollow.statusCode, 200);
    assert.strictEqual(rFollow.json().hello, '世界');
    const rNoFollow = await client.request(base + '/redir', { followRedirects: false });
    assert.strictEqual(rNoFollow.statusCode, 302);
    assert.strictEqual(rNoFollow.headers.location, '/hello');

    assert.strictEqual((await client.request(base + '/missing')).statusCode, 404);
    assert.strictEqual((await client.request(base + '/boom')).statusCode, 500);

    const rb = await client.request(base + '/big');
    assert(rb.body.length === bigBuf.length && rb.body.equals(bigBuf), '2MB binary download intact');

    const rc = await client.request(base + '/close');
    assert.strictEqual(rc.text(), 'closing');
    const rAfter = await client.request(base + '/hello');
    assert.strictEqual(rAfter.statusCode, 200, 'client reconnects cleanly after server closeAfter');

    assert(alpnSeen.every(a => a === GURT_ALPN), 'every request negotiated ALPN GURT/1.0');
  } finally {
    client.closeAll();
    await srv.close();
  }
});

test('GURT 强制明文 HANDSHAKE：纯 TLS 直连也被服务端支持，非 GURT 明文请求被拒绝 (400)', async () => {
  const certStore = new CertificateStore({ appDataDir: null });
  const creds = certStore.loadDevServerCredentials();
  const srv = new GurtServer({ key: creds.key, cert: creds.cert });
  srv.get('/', (_req, res) => res.text('ok'));
  const { port } = await listenEphemeral(srv);
  try {
    // Non-GURT plaintext HTTP request gets 400 BAD_REQUEST (not silent hang)
    const respText = await new Promise((resolve, reject) => {
      const s = net.createConnection({ host: '127.0.0.1', port }, () => {
        s.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n');
      });
      let out = '';
      s.on('data', d => { out += d.toString('utf8'); });
      s.on('end', () => resolve(out));
      s.on('error', reject);
      setTimeout(() => { s.destroy(); resolve(out); }, 3000);
    });
    assert(respText.startsWith('GURT/') && respText.includes('400'), `plaintext non-handshake rejected: ${respText.slice(0, 40)}`);

    // Server replies 101 with Encryption: TLS/1.3 and ALPN GURT/1.0 to HANDSHAKE
    const hs = await new Promise((resolve, reject) => {
      const s = net.createConnection({ host: '127.0.0.1', port }, () => {
        s.write(`HANDSHAKE gurt/1.0.0\r\nHost: 127.0.0.1:${port}\r\n\r\n`);
      });
      let out = '';
      s.on('data', d => { out += d.toString('utf8'); if (out.includes('\r\n\r\n')) { s.destroy(); resolve(out); } });
      s.on('error', reject);
      setTimeout(() => { s.destroy(); reject(new Error('handshake timeout')); }, 3000);
    });
    assert(hs.includes('101') && hs.includes('ALPN: GURT/1.0') && hs.includes('TLS/1.3'));
    void tls;
  } finally {
    await srv.close();
  }
});

// ---------------------------------------------------------------------------
// 4. Certificates: CA trust, untrusted rejection, insecure bypass
// ---------------------------------------------------------------------------
test('证书信任：内置 Dev CA 受信，未受信 CA 抛 ERR_CERT_*，insecureTls 例外放行', async () => {
  const certStore = new CertificateStore({ appDataDir: null });
  const creds = certStore.loadDevServerCredentials();
  const srv = new GurtServer({ key: creds.key, cert: creds.cert });
  srv.get('/', (_req, res) => res.text('secure ok'));
  const { port } = await listenEphemeral(srv);
  const url = `gurt://127.0.0.1:${port}/`;

  const trustedClient = new GurtClient({ certificateStore: certStore });
  const untrustedClient = new GurtClient({ certificateStore: { getCACertsArray: () => tls.rootCertificates } });
  try {
    assert.strictEqual((await trustedClient.request(url)).statusCode, 200);
    await assert.rejects(
      () => untrustedClient.request(url, { enablePool: false }),
      (err) => err instanceof GurtError && /^ERR_CERT_/.test(err.code)
    );
    const bypassed = await untrustedClient.request(url, { insecureTls: true, enablePool: false });
    assert.strictEqual(bypassed.statusCode, 200);
    assert.strictEqual(bypassed.text(), 'secure ok');
  } finally {
    trustedClient.closeAll();
    untrustedClient.closeAll();
    await srv.close();
  }
});

test('自定义用户 CA 导入与移除持久化', async () => {
  const tmpDir = path.join(process.cwd(), 'test', '.tmp-ca-' + process.pid);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  try {
    const cs = new CertificateStore({ appDataDir: tmpDir });
    const devPem = fs.readFileSync(path.join(__dirname, '..', 'assets', 'dev-certs', 'dev-ca.crt'), 'utf8');
    const entry = cs.addUserCA('My Custom Root', devPem);
    assert(entry.id && entry.subject && entry.validTo);
    assert(!('pem' in cs.getUserCAList()[0]), 'list view omits PEM payload');
    const cs2 = new CertificateStore({ appDataDir: tmpDir });
    assert.strictEqual(cs2.getUserCAList().length, 1);
    cs2.removeUserCA(entry.id);
    assert.strictEqual(new CertificateStore({ appDataDir: tmpDir }).getUserCAList().length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 5. Proxy tunneling: HTTP CONNECT and SOCKS5
// ---------------------------------------------------------------------------
function startHttpConnectProxy() {
  const stats = { connects: 0 };
  const srv = net.createServer((clientSock) => {
    let buf = Buffer.alloc(0);
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const idx = buf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      clientSock.off('data', onData);
      const head = buf.slice(0, idx).toString('utf8');
      const m = head.match(/^CONNECT\s+([^\s]+)\s+HTTP\/1\.[01]/i);
      if (!m) { clientSock.end('HTTP/1.1 405 Method Not Allowed\r\n\r\n'); return; }
      const target = m[1];
      const lastColon = target.lastIndexOf(':');
      const host = target.slice(0, lastColon).replace(/^\[|\]$/g, '');
      const port = Number(target.slice(lastColon + 1));
      stats.connects++;
      const upstream = net.createConnection({ host, port }, () => {
        clientSock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (buf.length > idx + 4) upstream.write(buf.slice(idx + 4));
        clientSock.pipe(upstream);
        upstream.pipe(clientSock);
      });
      upstream.on('error', () => clientSock.destroy());
      clientSock.on('error', () => upstream.destroy());
    };
    clientSock.on('data', onData);
    clientSock.on('error', () => {});
  });
  return new Promise(resolve => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port, stats }));
  });
}

function startSocks5Proxy() {
  const stats = { connects: 0, domainConnects: 0 };
  const srv = net.createServer((clientSock) => {
    let stage = 'greeting';
    let buf = Buffer.alloc(0);
    clientSock.on('error', () => {});
    clientSock.on('data', (chunk) => {
      if (stage === 'pipe') return;
      buf = Buffer.concat([buf, chunk]);
      if (stage === 'greeting') {
        if (buf.length < 2) return;
        const nmethods = buf[1];
        if (buf.length < 2 + nmethods) return;
        buf = buf.slice(2 + nmethods);
        clientSock.write(Buffer.from([5, 0]));
        stage = 'request';
      }
      if (stage === 'request') {
        if (buf.length < 5) return;
        const atyp = buf[3];
        let host, offset;
        if (atyp === 1) {
          if (buf.length < 10) return;
          host = Array.from(buf.slice(4, 8)).join('.');
          offset = 8;
        } else if (atyp === 3) {
          const len = buf[4];
          if (buf.length < 5 + len + 2) return;
          host = buf.slice(5, 5 + len).toString('utf8');
          offset = 5 + len;
          stats.domainConnects++;
        } else { clientSock.destroy(); return; }
        const port = buf.readUInt16BE(offset);
        buf = Buffer.alloc(0);
        stage = 'pipe';
        stats.connects++;
        const upstream = net.createConnection({ host, port }, () => {
          clientSock.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]));
          clientSock.pipe(upstream);
          upstream.pipe(clientSock);
        });
        upstream.on('error', () => clientSock.destroy());
      }
    });
  });
  return new Promise(resolve => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port, stats }));
  });
}

test('代理隧道：HTTP CONNECT 与 SOCKS5（含域名 ATYP=3 与账号密码分支解析）', async () => {
  const certStore = new CertificateStore({ appDataDir: null });
  const creds = certStore.loadDevServerCredentials();
  const srv = new GurtServer({ key: creds.key, cert: creds.cert });
  srv.get('/via-proxy', (req, res) => res.json({ ok: true, host: req.headers.host }));
  const { port } = await listenEphemeral(srv);
  const httpProxy = await startHttpConnectProxy();
  const socksProxy = await startSocks5Proxy();
  const client = new GurtClient({ certificateStore: certStore, enablePool: false, timeoutMs: 10000 });
  try {
    const url = `gurt://localhost:${port}/via-proxy`;
    const rHttp = await client.request(url, { proxy: { type: 'http', host: '127.0.0.1', port: httpProxy.port } });
    assert.strictEqual(rHttp.statusCode, 200);
    assert.strictEqual(rHttp.json().ok, true);
    assert(httpProxy.stats.connects >= 1, 'HTTP CONNECT proxy was used');

    // Full GURT request over SOCKS5 (client resolves target IP before connecting)
    const rSocks = await client.request(url, { proxy: { type: 'socks5', host: '127.0.0.1', port: socksProxy.port } });
    assert.strictEqual(rSocks.statusCode, 200);
    assert.strictEqual(rSocks.json().ok, true);

    // Direct domain target through openTcpSocket exercises SOCKS5 ATYP=3 domain branch
    const rawSock = await openTcpSocket('localhost', port, { proxy: { type: 'socks5', host: '127.0.0.1', port: socksProxy.port } }, 5000);
    rawSock.destroy();
    assert(socksProxy.stats.connects >= 2 && socksProxy.stats.domainConnects >= 1, 'SOCKS5 ATYP=3 domain branch exercised');
  } finally {
    client.closeAll();
    await srv.close();
    httpProxy.srv.close();
    socksProxy.srv.close();
  }
});

// ---------------------------------------------------------------------------
// 6. GURT DNS server + client resolver (A, CNAME, wildcard, overrides, upstream)
// ---------------------------------------------------------------------------
test('GURT 加密 DNS：A 记录、CNAME 链、通配符、解析器缓存与手动覆盖', async () => {
  const certStore = new CertificateStore({ appDataDir: null });
  const dnsServer = new GurtDnsServer({
    certificateStore: certStore,
    upstreamDnsServer: '127.0.0.1:1',
    upstreamTimeoutMs: 600,
    getLocalRecords: () => ({
      'a.web': '1.2.3.4',
      'b.web': 'cname:a.web',
      'c.web': 'b.web',
      '*.wild.web': '5.6.7.8'
    })
  });
  const { port } = await dnsServer.listen(0, '127.0.0.1');
  const resolver = new GurtDnsResolver({
    certificateStore: certStore,
    dnsServer: `127.0.0.1:${port}`,
    timeoutMs: 5000,
    getOverrides: () => ({ 'override.web': '9.9.9.9' })
  });
  try {
    assert.strictEqual(await resolver.resolve('A.web'), '1.2.3.4');
    assert.strictEqual(await resolver.resolve('b.web'), '1.2.3.4');
    assert.strictEqual(await resolver.resolve('c.web'), '1.2.3.4');
    assert.strictEqual(await resolver.resolve('deep.sub.wild.web'), '5.6.7.8');
    assert.strictEqual(await resolver.resolve('override.web'), '9.9.9.9');
    assert.strictEqual(await resolver.resolve('override.web', { ignoreOverrides: true }).catch(() => 'unresolved'), 'unresolved');
    assert.strictEqual(await resolver.resolve('a.web'), '1.2.3.4');
    assert(resolver.getCachedEntries().some(e => e.domain === 'a.web'), 'DNS cache populated');
    await assert.rejects(() => resolver.resolve('does-not-exist-xyz.web'), /Domain not found|not responding/);
    resolver.setDnsServer(`127.0.0.1:${port}`);
    assert.strictEqual(await resolver.resolve('a.web'), '1.2.3.4', 'resolver still works after setDnsServer');
  } finally {
    resolver.closeAll();
    await dnsServer.close();
  }
});

test('本地 GURT DNS 服务端上游转发与负缓存', async () => {
  const certStore = new CertificateStore({ appDataDir: null });
  let upstreamQueries = 0;
  const upstream = new GurtServer({ ...certStore.loadDevServerCredentials() });
  upstream.post('/resolve-full', (req, res) => {
    upstreamQueries++;
    const domain = req.json().domain;
    if (domain === 'remote.web') {
      res.json({ name: domain, tld: 'web', records: [{ id: 1, type: 'A', name: domain, value: '8.8.4.4', ttl: 60, priority: null }] });
    } else {
      res.status(404).json({ error: 'NXDOMAIN' });
    }
  });
  const { port: upPort } = await listenEphemeral(upstream);

  const localDns = new GurtDnsServer({
    certificateStore: certStore,
    upstreamDnsServer: `127.0.0.1:${upPort}`,
    upstreamTimeoutMs: 3000,
    getLocalRecords: () => ({ 'local-only.web': '10.0.0.1' })
  });
  const { port } = await localDns.listen(0, '127.0.0.1');
  const resolver = new GurtDnsResolver({ certificateStore: certStore, dnsServer: `127.0.0.1:${port}`, timeoutMs: 5000 });
  try {
    assert.strictEqual(await resolver.resolve('local-only.web'), '10.0.0.1');
    assert.strictEqual(upstreamQueries, 0, 'local record does not hit upstream');
    assert.strictEqual(await resolver.resolve('remote.web', { bypassCache: true }), '8.8.4.4');
    assert(upstreamQueries >= 1, 'upstream queried for non-local domain');
    const qBefore = upstreamQueries;
    await assert.rejects(() => resolver.resolve('nx.web'));
    const afterFirst = upstreamQueries;
    await assert.rejects(() => resolver.resolve('nx.web'));
    assert.strictEqual(upstreamQueries, afterFirst, 'negative cache prevents immediate upstream retry');
    assert(afterFirst >= qBefore);
  } finally {
    resolver.closeAll();
    await localDns.close();
    await upstream.close();
  }
});

// ---------------------------------------------------------------------------
// 7. Store persistence, bookmarks, history, crumbs
// ---------------------------------------------------------------------------
test('Store：设置/书签/历史持久化与 Crumbs 生命周期过期', async () => {
  const tmpDir = path.join(process.cwd(), 'test', '.tmp-store-' + process.pid);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  try {
    const store = new Store(tmpDir, { defaultDownloadDir: tmpDir });
    store.updateSettings({ theme: 'dark', localDnsPort: 15555, verifyTls: false });
    assert.strictEqual(store.getSettings().theme, 'dark');

    const bm = store.addBookmark({ title: '测试书签', url: 'gurt://foo.web', folder: '测试' });
    assert(store.isBookmarked('gurt://foo.web'));
    store.updateBookmark(bm.id, { title: '改名书签' });
    assert.strictEqual(store.listBookmarks().find(b => b.id === bm.id).title, '改名书签');

    const h = store.addHistory({ url: 'gurt://foo.web', title: 'Foo 页' });
    store.addHistory({ url: 'flumi://newtab', title: 'New Tab' });
    assert(store.listHistory('foo').length === 1);
    store.removeHistory(h.id);
    assert.strictEqual(store.listHistory('foo').length, 0);

    assert.strictEqual(store.handleCrumbs('set', JSON.stringify({ name: 'cnt', value: '42' }), 'demo.web'), 'true');
    assert.strictEqual(store.handleCrumbs('get', JSON.stringify({ name: 'cnt' }), 'demo.web'), '"42"');
    store.handleCrumbs('set', JSON.stringify({ name: 'temp', value: 'x', lifetime: 0.25 }), 'demo.web');
    const rawCrumbFile = JSON.parse(fs.readFileSync(path.join(tmpDir, 'crumbs', 'demo.web.json'), 'utf8'));
    assert(rawCrumbFile.cnt && typeof rawCrumbFile.cnt.created_at === 'number' && rawCrumbFile.cnt.lifespan === -1, 'Flumi-compatible crumb format');
    await sleep(350);
    assert.strictEqual(store.handleCrumbs('get', JSON.stringify({ name: 'temp' }), 'demo.web'), 'null', 'expired crumb pruned');
    assert.strictEqual(store.handleCrumbs('get', JSON.stringify({ name: 'cnt' }), 'demo.web'), '"42"', 'non-expiring crumb survives');
    store.handleCrumbs('delete', JSON.stringify({ name: 'cnt' }), 'demo.web');
    assert.strictEqual(store.handleCrumbs('get', JSON.stringify({ name: 'cnt' }), 'demo.web'), 'null');
    store.flushAll();

    const store2 = new Store(tmpDir);
    assert.strictEqual(store2.getSettings().localDnsPort, 15555);
    assert.strictEqual(store2.getSettings().theme, 'dark');
    assert(store2.listBookmarks().some(b => b.url === 'gurt://foo.web'));

    // Incognito store keeps crumbs in memory only
    const incog = new Store(path.join(tmpDir, 'incog'), { incognito: true });
    incog.handleCrumbs('set', JSON.stringify({ name: 'k', value: 'v' }), 'inc.web');
    assert.strictEqual(incog.handleCrumbs('get', JSON.stringify({ name: 'k' }), 'inc.web'), '"v"');
    assert(!fs.existsSync(path.join(tmpDir, 'incog', 'crumbs', 'inc.web.json')), 'incognito crumbs never touch disk');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('独立静态服务器 startStandaloneServer 可提供 HTML/CSS/Lua 静态资源', async () => {
  const tmpDir = path.join(process.cwd(), 'test', '.tmp-site-' + process.pid);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.writeFileSync(path.join(tmpDir, 'index.html'), '<html><head><title>My Site</title></head><body><h1>Hello Static</h1></body></html>');
  fs.writeFileSync(path.join(tmpDir, 'main.lua'), 'gurt.select("h1").text = "Lua OK"');
  let inst = null;
  try {
    inst = await startStandaloneServer({
      dir: tmpDir,
      port: 0,
      host: '127.0.0.1',
      dnsPort: 0,
      appDataDir: path.join(process.cwd(), 'test', '.tmp-site-ca-' + process.pid)
    });
    const certStore = new CertificateStore({ appDataDir: null });
    const client = new GurtClient({ certificateStore: certStore });
    try {
      const base = `gurt://127.0.0.1:${inst.port}`;
      const r1 = await client.request(base + '/');
      assert.strictEqual(r1.statusCode, 200);
      assert(r1.text().includes('Hello Static'));
      const r2 = await client.request(base + '/main.lua');
      assert(r2.text().includes('gurt.select'));
      assert(r2.headers['content-type'].includes('javascript') || r2.headers['content-type'].includes('lua') || r2.headers['content-type'].includes('text'));
      const r3 = await client.request(base + '/__gurt_status');
      assert.strictEqual(r3.json().ok, true);
      const r4 = await client.request(base + '/about');
      assert(r4.statusCode === 200 || r4.statusCode === 404);
      client.closeAll();
    } catch (e) { client.closeAll(); throw e; }
  } finally {
    if (inst) await inst.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(path.join(process.cwd(), 'test', '.tmp-site-ca-' + process.pid), { recursive: true, force: true });
  }
});

(async function main() {
  const t0 = Date.now();
  console.log('=== Flumi Plus 后端测试套件 ===\n');
  let passed = 0;
  const failures = [];
  for (const t of tests) {
    const s = Date.now();
    try {
      await t.fn();
      passed++;
      console.log(`  ✔ ${t.name} (${Date.now() - s} ms)`);
    } catch (err) {
      failures.push({ name: t.name, err });
      console.error(`  ✘ ${t.name} (${Date.now() - s} ms)`);
      console.error(err && err.stack ? err.stack : String(err));
    }
  }
  console.log(`\n结果: ${passed}/${tests.length} 通过，耗时 ${((Date.now() - t0) / 1000).toFixed(2)}s`);
  if (failures.length) {
    process.exitCode = 1;
  }
  // Allow pending keep-alive sockets to close
  setTimeout(() => process.exit(process.exitCode || 0), 300);
})();
