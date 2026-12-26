'use strict';

/**
 * Automated GUI smoke test (enabled only via FLUMI_SMOKE=1).
 * Drives the real Chrome shell + <webview> guests, verifies GURT/Lua/CSS/Internal pages,
 * captures PNG screenshots for visual review, writes a JSON report and exits cleanly.
 */

const fs = require('fs');
const path = require('path');
const { webContents } = require('electron');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function waitFor(label, fn, timeoutMs = 20000, intervalMs = 200) {
  const t0 = Date.now();
  let lastErr = null;
  while (Date.now() - t0 < timeoutMs) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) { lastErr = e; }
    await sleep(intervalMs);
  }
  throw new Error(`等待超时 (${timeoutMs}ms): ${label}${lastErr ? ' — ' + lastErr.message : ''}`);
}

async function runSmoke({ app, BrowserWindow, state }) {
  const projectRoot = path.resolve(__dirname, '..', '..');
  const outDir = path.resolve(process.env.FLUMI_SMOKE_OUT || path.join(projectRoot, 'test', 'screenshots'));
  const resultPath = path.resolve(process.env.FLUMI_SMOKE_RESULT || path.join(projectRoot, 'test', 'smoke-result.json'));
  fs.mkdirSync(outDir, { recursive: true });

  const steps = [];
  const consoleErrors = [];
  const navEvents = [];
  const screenshots = [];
  let finished = false;

  const writeResult = (ok, fatalError) => {
    const report = {
      ok,
      packaged: app.isPackaged,
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      time: new Date().toISOString(),
      fatalError: fatalError || null,
      steps,
      consoleErrors: consoleErrors.slice(0, 120),
      navEvents: navEvents.slice(-160),
      screenshots
    };
    try { fs.writeFileSync(resultPath, JSON.stringify(report, null, 2), 'utf8'); } catch (e) { console.error('write result failed:', e); }
  };

  const hardTimer = setTimeout(() => {
    if (finished) return;
    finished = true;
    steps.push({ name: '硬超时兜底', ok: false, error: 'Smoke test exceeded 320s hard limit' });
    writeResult(false, 'hard timeout');
    app.exit(3);
  }, 320000);
  if (hardTimer.unref) hardTimer.unref();

  // Collect console errors & navigation events from shell and guest renderers
  const attachConsole = (wc) => {
    if (!wc || wc.__flumiSmokeAttached) return;
    wc.__flumiSmokeAttached = true;
    wc.on('console-message', (_e, level, message, line, sourceId) => {
      // Electron 37 passes an event object as 2nd arg in newer signature too
      const lvl = typeof level === 'object' && level ? level.level : level;
      const msg = typeof level === 'object' && level ? level.message : message;
      if (lvl === 3 || lvl === 'error') {
        consoleErrors.push({ type: wc.getType(), url: (wc.getURL() || '').slice(0, 120), message: String(msg || message).slice(0, 500), line, sourceId });
      }
    });
    if (wc.getType() === 'webview') {
      wc.on('did-navigate', (_e, url) => navEvents.push({ t: Date.now(), ev: 'did-navigate', wcId: wc.id, url }));
      wc.on('did-navigate-in-page', (_e, url, isMainFrame) => { if (isMainFrame !== false) navEvents.push({ t: Date.now(), ev: 'in-page', wcId: wc.id, url }); });
      wc.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (isMainFrame !== false && errorCode !== -3) navEvents.push({ t: Date.now(), ev: 'fail-load', wcId: wc.id, errorCode, errorDescription, url: validatedURL });
      });
      wc.on('render-process-gone', (_e, details) => navEvents.push({ t: Date.now(), ev: 'gone', wcId: wc.id, reason: details && details.reason }));
      wc.on('page-title-updated', (_e, title) => navEvents.push({ t: Date.now(), ev: 'title', wcId: wc.id, title, url: (wc.getURL() || '').slice(0, 120) }));
    }
  };
  for (const wc of webContents.getAllWebContents()) attachConsole(wc);
  app.on('web-contents-created', (_e, wc) => attachConsole(wc));

  const win = BrowserWindow.getAllWindows()[0];
  if (win && !win.isDestroyed()) {
    try { win.setIgnoreMouseEvents(true); } catch (_) {}
  }

  async function shellEval(code) {
    return win.webContents.executeJavaScript(code, true);
  }

  function findGuestWc(matchFn) {
    const list = webContents.getAllWebContents().filter(wc => wc.getType() === 'webview' && !wc.isDestroyed());
    for (let i = list.length - 1; i >= 0; i--) {
      const wc = list[i];
      if (matchFn(wc, wc.getURL() || '')) return wc;
    }
    return null;
  }

  async function activeGuestWc() {
    const id = await shellEval(`(() => { const wv = window.__flumiShell.getWebview(); return wv ? wv.getWebContentsId() : 0; })()`);
    return id ? webContents.fromId(id) : null;
  }

  async function guestEval(wcOrNull, code) {
    const wc = wcOrNull || (await activeGuestWc());
    if (!wc || wc.isDestroyed()) throw new Error('Guest webContents not available');
    return wc.executeJavaScript(code, true);
  }

  async function screenshot(name) {
    await shellEval(`(() => { for (const id of ['context-menu','sub-menu','omni-dropdown']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; } })()`);
    win.show();
    win.focus();
    await sleep(350);
    const img = await win.webContents.capturePage();
    const file = path.join(outDir, name + '.png');
    fs.writeFileSync(file, img.toPNG());
    screenshots.push(file);
    console.log('[SMOKE] screenshot saved:', file);
    return file;
  }

  async function step(name, fn) {
    const t0 = Date.now();
    try { await shellEval('window.__FLUMI_TRACE_NAV = true; window.__flumiNavTrace = []; true'); } catch (_) {}
    try {
      const detail = await fn();
      steps.push({ name, ok: true, ms: Date.now() - t0, detail: detail === undefined ? null : detail });
      console.log(`[SMOKE] PASS ${name} (${Date.now() - t0}ms)`);
    } catch (err) {
      const msg = err && err.stack ? err.stack : String(err);
      let diag = null;
      try {
        diag = await shellEval(`({ trace: window.__flumiNavTrace || [], activeTabId: window.__flumiShell.state.activeTabId, tabs: window.__flumiShell.getTabs() })`);
      } catch (_) {}
      steps.push({ name, ok: false, ms: Date.now() - t0, error: msg, diag });
      console.error(`[SMOKE] FAIL ${name}: ${msg}`, diag ? JSON.stringify(diag.tabs) : '');
      try { await screenshot('error-' + steps.length); } catch (_) {}
    }
  }

  try {
    // 1. New tab page & Chrome shell chrome
    await step('Chrome 外壳与新标签页 (flumi://newtab)', async () => {
      await waitFor('shell __flumiShell ready', () => win && !win.isDestroyed() && win.webContents.getURL().includes('index.html'), 45000);
      await waitFor('window.__flumiShell defined', async () => {
        try { return await shellEval('!!window.__flumiShell'); } catch { return false; }
      }, 45000);
      await waitFor('newtab webview loaded', () => findGuestWc((_wc, u) => u.startsWith('flumi://newtab')), 45000);
      const wc = await waitFor('active guest is newtab', async () => {
        const g = await activeGuestWc();
        return g && (g.getURL() || '').startsWith('flumi://newtab') ? g : null;
      }, 45000);
      await waitFor('newtab DOM & flumiApi bridge', async () => {
        return guestEval(wc, `document.readyState === 'complete' && typeof window.flumiApi === 'object' && document.body && document.body.innerText.length > 20`);
      }, 45000);
      const shellInfo = await shellEval(`({
        tabs: document.querySelectorAll('.tab').length,
        activeTabs: document.querySelectorAll('.tab.active').length,
        omnibox: !!document.getElementById('omnibox'),
        bookmarksBarVisible: !!document.getElementById('bookmarks-bar') && getComputedStyle(document.getElementById('bookmarks-bar')).display !== 'none',
        chromeTitle: document.querySelector('.tab.active .tab-title') && document.querySelector('.tab.active .tab-title').textContent
      })`);
      if (shellInfo.tabs !== 1 || shellInfo.activeTabs !== 1) throw new Error('初始标签数量异常: ' + JSON.stringify(shellInfo));
      if (!shellInfo.omnibox || !shellInfo.bookmarksBarVisible) throw new Error('工具栏或书签栏缺失');
      await sleep(500);
      await screenshot('01-newtab');
      return shellInfo;
    });

    // 2. GURT Lua lab: inline + external Lua, CSS utilities, click handler, fetch coroutine, crumbs
    await step('GURT 站点渲染与 Lua 引擎 (gurt://lua.web)', async () => {
      await shellEval(`window.__flumiShell.openTab('gurt://lua.web')`);
      const wc = await waitFor('lua.web guest created', () => findGuestWc((_wc, u) => u.startsWith('gurt://lua.web') || u.startsWith('gurt://lua.web/')), 20000);
      await waitFor('inline Lua executed (#lua-status === LUA_OK)', async () => {
        return guestEval(wc, `!!document.getElementById('lua-status') && document.getElementById('lua-status').textContent === 'LUA_OK'`);
      }, 30000, 250);
      await waitFor('external Lua executed (#ext-lua-badge)', async () => {
        return guestEval(wc, `!!document.getElementById('ext-lua-badge') && document.getElementById('ext-lua-badge').textContent.includes('外链 Lua 已执行')`);
      }, 15000, 250);

      const beforeCount = await guestEval(wc, `document.getElementById('count-val').textContent`);
      await guestEval(wc, `document.getElementById('btn-inc').click(); document.getElementById('btn-inc').click(); true`);
      await sleep(500);
      const afterCount = await guestEval(wc, `document.getElementById('count-val').textContent`);
      if (beforeCount === afterCount) throw new Error(`Lua click 计数未变化: ${beforeCount} -> ${afterCount}`);

      await guestEval(wc, `document.getElementById('btn-fetch-time').click(); true`);
      await waitFor('Lua fetch() coroutine result rendered', async () => {
        return guestEval(wc, `(() => {
          const el = document.getElementById('fetch-out');
          if (!el) return false;
          const t = el.textContent || '';
          return t.includes('timestamp') || t.includes('formatted') || t.includes('Flumi Plus Local');
        })()`);
      }, 12000, 300);

      // Verify GURT utility CSS and native inline style CSS actually applied by Chromium CSS engine
      const computed = await guestEval(wc, `(() => {
        const btn = document.getElementById('btn-inc');
        const cs = getComputedStyle(btn);
        const badge = getComputedStyle(document.getElementById('lua-status'));
        const cnt = getComputedStyle(document.getElementById('count-val'));
        const logo = document.querySelector('.nav-brand img');
        const logoRect = logo ? logo.getBoundingClientRect() : { width: 0, height: 0 };
        const extBadge = getComputedStyle(document.getElementById('ext-lua-badge'));
        return {
          cursor: cs.cursor,
          display: getComputedStyle(document.body).display,
          fontFamily: cs.fontFamily.slice(0, 30),
          logoSize: [logoRect.width, logoRect.height],
          badgeRadius: badge.borderRadius,
          badgeBg: badge.backgroundColor,
          countFontSize: cnt.fontSize,
          extBadgeBg: extBadge.backgroundColor
        };
      })()`);
      if (computed.logoSize[0] !== 24 || computed.logoSize[1] !== 24) throw new Error('logo 尺寸未保持 24x24: ' + JSON.stringify(computed.logoSize));
      if (computed.badgeRadius !== '999px') throw new Error('内联 border-radius:999px 未生效: ' + JSON.stringify(computed));
      if (computed.countFontSize !== '32px') throw new Error('内联 font-size:32px 未生效: ' + computed.countFontSize);

      const secInfo = await shellEval(`window.chromeApi.invoke('tab:securityInfo', { url: 'gurt://lua.web' })`);
      if (!secInfo || secInfo.type !== 'gurt' || !secInfo.tls || secInfo.tls.protocol !== 'TLSv1.3' || secInfo.tls.alpn !== 'GURT/1.0') {
        throw new Error('GURT TLS 安全信息不符合预期: ' + JSON.stringify(secInfo));
      }
      if (!secInfo.secure) throw new Error('受信 Dev CA 连接应显示 secure=true: ' + JSON.stringify(secInfo));

      const luaErrors = await shellEval(`window.__flumiShell.state.tabs.filter(t => t.url.startsWith('gurt://lua.web')).flatMap(t => (t.logs || []).filter(l => l.level === 'error').map(l => l.text))`);
      if (luaErrors.length) throw new Error('页面出现 Lua 错误日志: ' + luaErrors.join(' | '));

      await screenshot('02-lua-lab');
      return { beforeCount, afterCount, computed, tls: { protocol: secInfo.tls.protocol, alpn: secInfo.tls.alpn, cipher: secInfo.tls.cipher } };
    });

    // 3. Flumi DevTools: Lua REPL + Console + Network monitor + Security panel
    await step('Flumi DevTools（Lua REPL、Console、Network、Security）', async () => {
      const wc = await activeGuestWc();
      await shellEval(`window.__flumiShell.openDevToolsTab('console')`);
      await shellEval(`(() => {
        const inp = document.getElementById('dt-repl-input');
        inp.value = "gurt.select('#lua-status').text = 'REPL_OK'; return 6 * 7";
        inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      })()`);
      await waitFor('REPL Lua changed page DOM', async () => {
        return guestEval(wc, `document.getElementById('lua-status') && document.getElementById('lua-status').textContent === 'REPL_OK'`);
      }, 10000, 250);
      await waitFor('REPL result shown in console', async () => {
        return shellEval(`(document.getElementById('dt-console-output').textContent || '').includes('42')`);
      }, 8000, 200);
      const replText = await shellEval(`(document.getElementById('dt-console-output').textContent || '')`);
      if (/42\s+nil\b/.test(replText)) throw new Error('REPL 返回值包含多余的 nil: ' + JSON.stringify(replText.slice(-200)));
      await screenshot('03-devtools-console');

      await shellEval(`window.__flumiShell.openDevToolsTab('network')`);
      await sleep(900);
      const netInfo = await shellEval(`({
        rows: document.querySelectorAll('#dt-net-body tr').length,
        text: (document.getElementById('dt-network').textContent || '').slice(0, 120)
      })`);
      if (netInfo.rows < 1) throw new Error('Network 监控未捕获到 GURT 请求: ' + JSON.stringify(netInfo));
      // Click first row to show headers detail
      await shellEval(`(() => { const tr = document.querySelector('#dt-net-body tr'); if (tr) tr.click(); })()`);
      await sleep(400);
      await screenshot('04-devtools-network');

      await shellEval(`window.__flumiShell.openDevToolsTab('security')`);
      await waitFor('Security TLS panel populated', async () => {
        return shellEval(`(() => { const t = document.getElementById('dt-security-content').textContent || ''; return t.includes('TLS') || t.includes('GURT'); })()`);
      }, 8000);
      await sleep(400);
      await screenshot('05-devtools-security');
      await shellEval(`window.__flumiShell.toggleDevTools(false)`);
      return netInfo;
    });

    // 4. Ringle search (GURT) and query results
    await step('Ringle 搜索 (gurt://search.web) 与查询结果', async () => {
      await shellEval(`window.__flumiShell.navigateActiveTab('gurt://search.web')`);
      const wc = await waitFor('search.web guest ready', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('gurt://search.web')) return null;
        const ok = await guestEval(g, `document.readyState === 'complete' && document.body && document.body.innerText.includes('Ringle')`);
        return ok ? g : null;
      }, 20000);
      await sleep(500);
      await screenshot('06-ringle-home');

      await shellEval(`window.__flumiShell.navigateActiveTab('gurt://search.web/?q=Lua')`);
      await waitFor('search query results for Lua', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').includes('q=Lua')) return false;
        return guestEval(g, `document.body && document.body.innerText.includes('Lua') && document.body.innerText.length > 150`);
      }, 15000);
      await sleep(500);
      await screenshot('07-ringle-results');
      if (!state.rawHtmlCache || state.rawHtmlCache.size < 1) throw new Error('GURT HTML 源码缓存未写入（view-source 将无源码）');
      return { url: await guestEval(wc, 'location.href'), rawCacheSize: state.rawHtmlCache.size };
    });

    // 5. GURT Developer Guide (external CSS + rich utility styling)
    await step('GURT 开发指南文档页 (gurt://gurted.web/css)', async () => {
      await shellEval(`window.__flumiShell.navigateActiveTab('gurt://gurted.web/css')`);
      await waitFor('docs css page loaded', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('gurt://gurted.web/css')) return false;
        return guestEval(g, `document.readyState === 'complete' && document.body && document.body.innerText.includes('CSS') && !document.title.includes('ERR_')`);
      }, 20000);
      await sleep(500);
      await screenshot('08-gurt-docs-css');
    });

    // 6. Internal pages: Settings, DNS console, Bookmarks, History
    await step('内部页面：设置 / DNS 控制台 / 书签 / 历史', async () => {
      await shellEval(`window.__flumiShell.navigateActiveTab('flumi://settings')`);
      const settingsWc = await waitFor('settings webview', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('flumi://settings')) return null;
        const ok = await guestEval(g, `typeof window.flumiApi === 'object' && document.body && document.body.innerText.includes('DNS')`);
        return ok ? g : null;
      }, 15000);
      await waitFor('settings data loaded via flumiApi', async () => {
        return guestEval(settingsWc, `(document.body.innerText || '').length > 400`);
      }, 10000);
      await sleep(600);
      await screenshot('09-settings');

      await shellEval(`window.__flumiShell.navigateActiveTab('flumi://dns')`);
      const dnsWc = await waitFor('dns console webview', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('flumi://dns')) return null;
        const ok = await guestEval(g, `typeof window.flumiApi === 'object' && document.readyState === 'complete'`);
        return ok ? g : null;
      }, 15000);
      await waitFor('DNS status loaded from main process', async () => {
        return guestEval(dnsWc, `(() => { const t = document.body.innerText || ''; return t.includes('14878') || t.includes('127.0.0.1') || t.includes('本地'); })()`);
      }, 12000);
      await sleep(600);
      await screenshot('10-dns-console');

      await shellEval(`window.__flumiShell.openTab('flumi://bookmarks')`);
      await waitFor('bookmarks page', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('flumi://bookmarks')) return false;
        return guestEval(g, `document.body && document.body.innerText.includes('Lua')`);
      }, 12000);
      await shellEval(`window.__flumiShell.openTab('flumi://history')`);
      await waitFor('history page records browsing', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('flumi://history')) return false;
        return guestEval(g, `document.body && (document.body.innerText.includes('gurt://') || document.body.innerText.includes('lua.web'))`);
      }, 12000);
      await sleep(500);
      await screenshot('11-history');
    });

    // 7. Explicit non-default port server + error page (connection refused) + dark theme new tab
    await step('GURT 非默认端口直连、错误页样式与深色主题', async () => {
      // 7a. Spin up a real GURT server on an OS-assigned non-4878 port and load gurt://127.0.0.1:<port>/lab
      const { GurtServer } = require('./gurt/server');
      const creds = state.certStore.loadDevServerCredentials();
      const extra = new GurtServer({ key: creds.key, cert: creds.cert, allowFallbackPort: false });
      extra.get('/port-logo.svg', (req, res) => {
        res.header('content-type', 'image/svg+xml').send('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" rx="8" fill="#3b82f6"/><text x="20" y="25" font-size="16" text-anchor="middle" fill="#fff" font-family="sans-serif">G</text></svg>');
      });
      extra.get('/lab', (req, res) => {
        const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Custom Port Lab</title></head>' +
          '<body class="bg-slate-100 p-8">' +
          '<div class="max-w-xl mx-auto bg-white rounded-xl shadow-lg p-6">' +
          '<div class="inline-block px-3 py-1 rounded bg-blue-500 text-white text-xs font-bold">EXPLICIT PORT</div>' +
          '<h1 class="text-3xl font-bold mt-4">自定义端口 GURT 站点</h1>' +
          '<p class="mt-2">服务器监听端口：<b id="srv-port">' + extra.port + '</b></p>' +
          '<div id="lua-out" class="mt-4 p-4 bg-blue-500 text-white rounded">LUA_PENDING</div>' +
          '<div class="mt-4 flex items-center gap-4">' +
          '<img id="port-img" src="port-logo.svg" width="40" height="40">' +
          '<a id="port-link" href="/hello?x=1" class="text-blue-600">站内链接</a>' +
          '</div></div>' +
          '<script>gurt.select("#lua-out").text = "PORT_LUA_OK @ " .. gurt.location.href</script>' +
          '</body></html>';
        res.html(html);
      });
      extra.get('/hello', (req, res) => {
        res.html('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Sub Page</title></head><body><h1 id="sub-ok">SUB_OK:' + req.path + '</h1></body></html>');
      });

      let customPortInfo = null;
      let refusedUrl = '';
      try {
        const listenRes = await extra.listen(0, '127.0.0.1', { allowFallbackPort: false });
        const customUrl = `gurt://127.0.0.1:${listenRes.port}/lab`;
        await shellEval(`window.__flumiShell.navigateActiveTab(${JSON.stringify(customUrl)})`);
        await waitFor('custom port GURT site + Lua rendered', async () => {
          const g = await activeGuestWc();
          if (!g || g.getURL() !== customUrl) return false;
          return guestEval(g, `(() => {
            const out = document.getElementById('lua-out');
            const img = document.getElementById('port-img');
            return out && out.textContent.startsWith('PORT_LUA_OK') && out.textContent.includes(':${listenRes.port}/') &&
              img && img.complete && img.naturalWidth > 0;
          })()`);
        }, 20000);

        // Test relative in-site link click on explicit non-default port
        await guestEval(await activeGuestWc(), `document.getElementById('port-link').click()`);
        const subUrl = `gurt://127.0.0.1:${listenRes.port}/hello?x=1`;
        await waitFor('custom port relative link navigation', async () => {
          const g = await activeGuestWc();
          if (!g || g.getURL() !== subUrl) return false;
          return guestEval(g, `document.getElementById('sub-ok') && document.getElementById('sub-ok').textContent === 'SUB_OK:/hello'`);
        }, 15000);

        // Navigate back to /lab for screenshot & omnibox check
        await shellEval(`window.__flumiShell.navigateActiveTab(${JSON.stringify(customUrl)})`);
        await waitFor('back on custom port lab', async () => {
          const g = await activeGuestWc();
          if (!g || g.getURL() !== customUrl) return false;
          return guestEval(g, `document.getElementById('lua-out') && document.getElementById('lua-out').textContent.startsWith('PORT_LUA_OK')`);
        }, 15000);
        await sleep(600);
        const guestInfo = await guestEval(await activeGuestWc(), `({
          boxBg: getComputedStyle(document.getElementById('lua-out')).backgroundColor,
          href: location.href,
          host: location.host,
          port: location.port
        })`);
        const omniVal = await shellEval(`document.getElementById('omnibox').value`);
        if (guestInfo.boxBg !== 'rgb(59, 130, 246)') throw new Error('原子类背景色异常: ' + guestInfo.boxBg);
        if (!omniVal.includes(':' + listenRes.port)) throw new Error('地址栏未保留自定义端口: ' + omniVal);
        await screenshot('11c-custom-port-site');
        customPortInfo = Object.assign({}, guestInfo, { omniVal });
      } finally {
        try { await extra.close(); } catch (_) {}
      }

      // 7b. Connection refused on explicit port 39999 -> Flumi GURT error page (port must stay in URL)
      await shellEval(`window.__flumiShell.navigateActiveTab('gurt://127.0.0.1:39999/')`);
      await waitFor('GURT connection error page rendered', async () => {
        const g = await activeGuestWc();
        if (!g) return false;
        return guestEval(g, `document.body && (document.body.innerText.includes('ERR_CONNECTION_REFUSED') || document.body.innerText.includes('无法访问'))`);
      }, 25000);
      refusedUrl = await shellEval(`window.__flumiShell.getActiveTab().url`);
      if (!refusedUrl.includes(':39999')) throw new Error('错误页标签 URL 丢失端口: ' + refusedUrl);
      await sleep(400);
      await screenshot('12-gurt-error-page');

      // Dark theme new tab
      await shellEval(`window.chromeApi.invoke('settings:update', { theme: 'dark' })`);
      await shellEval(`window.__flumiShell.openTab('flumi://newtab')`);
      const darkWc = await waitFor('dark newtab loaded', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('flumi://newtab')) return null;
        return (await guestEval(g, `document.readyState === 'complete' && document.documentElement.getAttribute('data-theme') === 'dark' && getComputedStyle(document.body).backgroundColor !== 'rgb(255, 255, 255)'`)) ? g : null;
      }, 15000);
      await sleep(900);
      const darkCheck = await guestEval(darkWc, `({ bg: getComputedStyle(document.body).backgroundColor, theme: document.documentElement.getAttribute('data-theme') })`);
      if (darkCheck.bg === 'rgb(255, 255, 255)') throw new Error('深色新标签页背景仍为白色');
      await screenshot('13-dark-newtab');

      // Light theme GURT page + light new tab page (classic Chrome light chrome)
      await shellEval(`window.chromeApi.invoke('settings:update', { theme: 'light' })`);
      await shellEval(`window.__flumiShell.navigateActiveTab('gurt://lua.web')`);
      await waitFor('light lua.web loaded', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('gurt://lua.web')) return null;
        return guestEval(g, `document.getElementById('lua-status') && document.getElementById('lua-status').textContent === 'LUA_OK'`);
      }, 15000);
      await sleep(700);
      await screenshot('14-light-lua');

      await shellEval(`window.__flumiShell.openTab('flumi://newtab')`);
      await waitFor('light newtab ready', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('flumi://newtab')) return null;
        return guestEval(g, `document.readyState === 'complete' && document.body && document.body.innerText.length > 20`);
      }, 15000);
      await sleep(700);
      const lightOmnibox = await shellEval(`document.getElementById('omnibox').value`);
      if (lightOmnibox !== '') throw new Error('新标签页地址栏应为空，实际为: ' + lightOmnibox);
      await screenshot('15-light-newtab');

      await shellEval(`window.chromeApi.invoke('settings:update', { theme: 'system' })`);
      return { darkCheck, lightOmnibox, customPortInfo, refusedUrl };
    });

    // 8. Official site over GURT protocol: gurt://flumiplus.com
    await step('官网 GURT 版（gurt://flumiplus.com · Lua 5.3 + 原子 CSS + TLS 1.3 严格验证）', async () => {
      const siteErrStart = consoleErrors.length;
      await shellEval(`window.chromeApi.invoke('settings:update', { theme: 'dark' })`);
      await shellEval(`window.__flumiShell.navigateActiveTab('gurt://flumiplus.com')`);

      const gurtWc = await waitFor('gurt://flumiplus.com 首页加载且 Lua 执行完成', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('gurt://flumiplus.com')) return null;
        const ok = await guestEval(g, `(() => {
          const b = document.getElementById('lua-badge');
          return !!(b && b.textContent.includes('LUA_OK') && document.title.includes('Flumi Plus'));
        })()`);
        return ok ? g : null;
      }, 35000, 300);

      const layoutInfo = await guestEval(gurtWc, `(() => {
        const hero = document.querySelector('.fp-hero');
        const h1 = document.querySelector('.fp-h1');
        return {
          href: location.href,
          title: document.title,
          badge: document.getElementById('lua-badge').textContent,
          visits: document.getElementById('visit-count').textContent,
          heroRadius: hero ? getComputedStyle(hero).borderTopLeftRadius : '',
          h1Size: h1 ? getComputedStyle(h1).fontSize : '',
          hasScriptType: !!document.querySelector('script[type="gurt-lua"]')
        };
      })()`);
      if (!layoutInfo.href.startsWith('gurt://flumiplus.com')) throw new Error('GURT 页面 href 异常: ' + layoutInfo.href);
      if (layoutInfo.href.includes(':4878') || /:\d+/.test(new URL(layoutInfo.href).host)) throw new Error('地址栏泄漏内部端口号: ' + layoutInfo.href);
      if (layoutInfo.heroRadius !== '24px') throw new Error('GURT 自定义 CSS 未生效，heroRadius=' + layoutInfo.heroRadius);
      if (!layoutInfo.hasScriptType) throw new Error('Lua script[type=gurt-lua] 标签缺失');

      const omniVal = await shellEval(`document.getElementById('omnibox').value`);
      if (omniVal !== 'gurt://flumiplus.com') throw new Error('地址栏应保持干净的 gurt://flumiplus.com，实际: ' + omniVal);

      // Subresource images over GURT must load
      await waitFor('GURT 页面内截图资源加载完成', () => guestEval(gurtWc, `(() => {
        const imgs = Array.from(document.querySelectorAll('.fp-shot-img'));
        return imgs.length >= 6 && imgs.slice(0, 3).every(i => i.complete && i.naturalWidth > 0);
      })()`), 15000, 300);

      // Lua handshake simulator click
      const hsRes = await guestEval(gurtWc, `(() => {
        document.getElementById('btn-hs-run').click();
        const st = document.getElementById('hs-status').textContent;
        const row1 = document.querySelector('[data-step="1"]');
        const label1 = document.getElementById('step-state-1');
        return { st, rowBg: row1 ? getComputedStyle(row1).backgroundColor : '', label1: label1 ? label1.textContent : '' };
      })()`);
      if (!hsRes.st.includes('握手完成')) throw new Error('Lua 握手模拟按钮未生效: ' + hsRes.st);
      if (hsRes.rowBg !== 'rgb(236, 253, 245)') throw new Error('Lua setAttribute(style) 未生效: ' + hsRes.rowBg);
      if (!hsRes.label1.includes('已完成')) throw new Error('Lua 未更新步骤状态文字: ' + hsRes.label1);

      // Lua fetch('/api/time') coroutine
      await guestEval(gurtWc, `document.getElementById('btn-api-time').click()`);
      await waitFor('Lua fetch /api/time 返回 JSON', () => guestEval(gurtWc, `(() => {
        const t = document.getElementById('gurt-api-out').textContent;
        return t.includes('timestamp') && t.includes('GURT');
      })()`), 15000, 250);

      // Lua fetch POST /api/echo
      await guestEval(gurtWc, `document.getElementById('btn-api-echo').click()`);
      await waitFor('Lua fetch POST /api/echo 回显', () => guestEval(gurtWc, `(() => {
        return document.getElementById('gurt-api-out').textContent.includes('POST over GURT');
      })()`), 15000, 250);

      await guestEval(gurtWc, `document.getElementById('gurt-api-out').textContent`);

      // Shell lock icon + security info IPC
      const secState = await shellEval(`({
        lock: getComputedStyle(document.getElementById('sec-icon-lock')).display !== 'none',
        warn: getComputedStyle(document.getElementById('sec-icon-warn')).display === 'none'
      })`);
      if (!secState.lock || !secState.warn) throw new Error('GURT 官网地址栏锁图标状态错误: ' + JSON.stringify(secState));

      const secInfo = await shellEval(`window.chromeApi.invoke('tab:securityInfo', { url: 'gurt://flumiplus.com/' })`);
      if (!secInfo || secInfo.type !== 'gurt' || !secInfo.secure || !secInfo.tls || secInfo.tls.protocol !== 'TLSv1.3' || secInfo.tls.alpn !== 'GURT/1.0') {
        throw new Error('GURT tab:securityInfo 校验失败: ' + JSON.stringify(secInfo));
      }

      // Scroll to interactive cards and capture
      await guestEval(gurtWc, `document.getElementById('btn-hs-run').scrollIntoView({ block: 'center' })`);
      await sleep(300);
      await guestEval(gurtWc, `document.getElementById('btn-api-time').click()`);
      await waitFor('重新渲染 API 时间结果', () => guestEval(gurtWc, `document.getElementById('gurt-api-out').textContent.includes('timestamp')`), 10000, 200);
      await screenshot('16b-site-gurt-lua-interactive');

      await guestEval(gurtWc, `window.scrollTo(0, 0)`);
      await sleep(300);
      await screenshot('16-site-gurt-home');

      // Subpage navigation via real link click
      await guestEval(gurtWc, `document.querySelector('.fp-hero .fp-btn-primary').click()`).catch(() => null);
      await waitFor('GURT /download 子页面加载', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('gurt://flumiplus.com/download')) return false;
        return guestEval(g, `document.body && document.body.innerText.includes('Flumi-Plus-') && document.body.innerText.includes('-win-x64.exe') && document.body.innerText.includes('AppImage')`);
      }, 20000, 300);
      await sleep(400);
      await screenshot('16c-site-gurt-download');

      const newErrs = consoleErrors.slice(siteErrStart);
      if (newErrs.length) throw new Error('GURT 官网产生控制台错误: ' + JSON.stringify(newErrs.slice(0, 3)));
      return { omniVal, layoutInfo, hsRes, tls: { protocol: secInfo.tls.protocol, alpn: secInfo.tls.alpn, cipher: secInfo.tls.cipher } };
    });

    // 9. Official site over HTTPS: https://flumiplus.com + bidirectional cross-protocol switching
    await step('官网 HTTPS 版与双协议互跳（https://flumiplus.com · TLS 严格验证 · 安全气泡）', async () => {
      const siteErrStart = consoleErrors.length;
      await shellEval(`window.__flumiShell.navigateActiveTab('https://flumiplus.com')`);

      const httpsWc = await waitFor('https://flumiplus.com 加载且 site.js 执行', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('https://flumiplus.com')) return null;
        const ok = await guestEval(g, `document.documentElement.dataset.siteJs === 'ok' && document.title.includes('Flumi Plus')`);
        return ok ? g : null;
      }, 30000, 300);

      const pageInfo = await guestEval(httpsWc, `(() => ({
        href: location.href,
        host: location.host,
        bg: getComputedStyle(document.body).backgroundColor
      }))()`);
      if (!pageInfo.href.startsWith('https://flumiplus.com')) throw new Error('HTTPS 页 URL 被改写为: ' + pageInfo.href);
      if (pageInfo.host !== 'flumiplus.com') throw new Error('HTTPS host 不应包含端口，实际: ' + pageInfo.host);
      if (pageInfo.bg !== 'rgb(7, 11, 22)') throw new Error('HTTPS site.css 未生效，body 背景色为: ' + pageInfo.bg);

      // Subresources (images) over HTTPS bridge
      await waitFor('HTTPS 图片资源通过 TLS 加载完成', () => guestEval(httpsWc, `(() => {
        const img = document.getElementById('mock-shot');
        return img && img.complete && img.naturalWidth > 0;
      })()`), 15000, 300);

      // Live /api/connection fetched by site.js over HTTPS
      await waitFor('HTTPS /api/connection 填充真实 TLS 信息', () => guestEval(httpsWc, `(() => {
        const c = document.getElementById('conn-cipher');
        const v = document.getElementById('conn-tls-ver');
        return c && v && !c.textContent.includes('加载中') && c.textContent.trim().length > 5 && v.textContent.includes('TLS 1.3');
      })()`), 15000, 250);
      const liveTls = await guestEval(httpsWc, `({
        ver: document.getElementById('conn-tls-ver').textContent,
        cipher: document.getElementById('conn-cipher').textContent,
        alpn: document.getElementById('conn-alpn').textContent
      })`);

      // OS tabs switching
      const osSwitch = await guestEval(httpsWc, `(() => {
        document.querySelector('.os-tab[data-os="mac"]').click();
        const macActive = document.querySelector('[data-os-panel="mac"]').classList.contains('active');
        const winInactive = !document.querySelector('[data-os-panel="windows"]').classList.contains('active');
        const heroMac = document.getElementById('hero-download-btn').getAttribute('href').includes('mac-arm64.dmg');
        document.querySelector('.os-tab[data-os="linux"]').click();
        const linuxActive = document.querySelector('[data-os-panel="linux"]').classList.contains('active');
        document.querySelector('.os-tab[data-os="windows"]').click();
        const winBack = document.querySelector('[data-os-panel="windows"]').classList.contains('active');
        return { macActive, winInactive, heroMac, linuxActive, winBack };
      })()`);
      if (!osSwitch.macActive || !osSwitch.winInactive || !osSwitch.heroMac || !osSwitch.linuxActive || !osSwitch.winBack) {
        throw new Error('平台下载选项卡切换异常: ' + JSON.stringify(osSwitch));
      }

      // Preview switcher
      const previewSw = await guestEval(httpsWc, `(() => {
        document.querySelector('.preview-chip[data-preview="lua"]').click();
        const t1 = document.getElementById('mock-tab-title').textContent;
        const s1 = document.getElementById('mock-shot').getAttribute('src');
        const u1 = document.getElementById('mock-omni-text').textContent;
        document.querySelector('.preview-chip[data-preview="newtab"]').click();
        return { t1, s1, u1 };
      })()`);
      if (previewSw.t1 !== 'Lua 实验室' || !previewSw.s1.endsWith('/screenshots/lua-lab.png')) throw new Error('预览切换器异常: ' + JSON.stringify(previewSw));

      // Live fetch button
      await guestEval(httpsWc, `document.getElementById('btn-live-api').click()`);
      await waitFor('HTTPS fetch /api/time 成功', () => guestEval(httpsWc, `(() => {
        const t = document.getElementById('live-api-out').textContent;
        return t.includes('HTTPS 200 OK') && t.includes('timestamp');
      })()`), 15000, 250);

      // Security icon + IPC
      const secState = await shellEval(`({
        lock: getComputedStyle(document.getElementById('sec-icon-lock')).display !== 'none',
        warn: getComputedStyle(document.getElementById('sec-icon-warn')).display === 'none'
      })`);
      if (!secState.lock || !secState.warn) throw new Error('HTTPS 官网地址栏锁图标状态错误: ' + JSON.stringify(secState));

      const secInfo = await shellEval(`window.chromeApi.invoke('tab:securityInfo', { url: 'https://flumiplus.com/' })`);
      if (!secInfo || secInfo.type !== 'https' || !secInfo.secure || !secInfo.tls || secInfo.tls.protocol !== 'TLSv1.3' || !secInfo.tls.peerCert) {
        throw new Error('HTTPS tab:securityInfo 缺少严格 TLS 详情: ' + JSON.stringify(secInfo));
      }

      // Security bubble UI
      await shellEval(`document.getElementById('security-btn').click()`);
      await waitFor('HTTPS 安全气泡弹出', () => shellEval(`(() => {
        const b = document.getElementById('security-bubble');
        return b && b.style.display === 'block' && b.textContent.includes('HTTPS');
      })()`), 10000, 200);
      await screenshot('17-site-https-security');
      await shellEval(`(() => { const b = document.getElementById('sec-show-cert'); if (b) b.click(); })()`);
      await sleep(250);
      await screenshot('17d-site-https-security-cert');
      await shellEval(`document.getElementById('sec-close').click()`);
      const bubClosed = await shellEval(`document.getElementById('security-bubble').style.display === 'none'`);
      if (!bubClosed) throw new Error('安全气泡关闭按钮未生效');

      // Scroll to live connection panel for a screenshot, then back to top
      await guestEval(httpsWc, `document.getElementById('conn-tls-live').scrollIntoView({ block: 'center' })`);
      await sleep(300);
      await screenshot('17b-site-https-live-tls');
      await guestEval(httpsWc, `window.scrollTo(0, 0)`);
      await sleep(300);
      await screenshot('18-site-https-home');

      // Cross-protocol jump 1: click "通过 gurt:// 打开本站" button on HTTPS page
      await guestEval(httpsWc, `document.querySelector('.hero-actions a[data-gurt-switch]').click()`).catch(() => null);
      await waitFor('HTTPS 页面点击跳转到 gurt://flumiplus.com', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('gurt://flumiplus.com')) return false;
        return guestEval(g, `(() => { const b = document.getElementById('lua-badge'); return !!(b && b.textContent.includes('LUA_OK')); })()`);
      }, 30000, 300);
      const omniAfterGurt = await shellEval(`document.getElementById('omnibox').value`);
      if (!omniAfterGurt.startsWith('gurt://flumiplus.com')) throw new Error('跨协议跳转后地址栏未更新为 gurt: ' + omniAfterGurt);

      // Cross-protocol jump 2: click proto pill on GURT page to go back to https://flumiplus.com
      const gBack = await activeGuestWc();
      await guestEval(gBack, `document.querySelector('.proto-switch a[href^="https://flumiplus.com"]').click()`).catch(() => null);
      await waitFor('GURT 页面点击切换回 https://flumiplus.com', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('https://flumiplus.com')) return false;
        return guestEval(g, `document.documentElement.dataset.siteJs === 'ok'`);
      }, 30000, 300);

      // Relative link navigation on HTTPS page -> /download
      const hAgain = await activeGuestWc();
      await guestEval(hAgain, `document.querySelector('.nav-links a[href="/download"]').click()`).catch(() => null);
      await waitFor('HTTPS 站内跳转 /download', async () => {
        const g = await activeGuestWc();
        if (!g || !(g.getURL() || '').startsWith('https://flumiplus.com/download')) return false;
        return guestEval(g, `!!document.querySelector('.os-tabs') && document.title.includes('下载')`);
      }, 20000, 300);
      await sleep(500);
      await screenshot('19-site-https-download');

      const newErrs = consoleErrors.slice(siteErrStart);
      if (newErrs.length) throw new Error('HTTPS 官网或跨协议切换产生控制台错误: ' + JSON.stringify(newErrs.slice(0, 3)));

      return {
        pageInfo, liveTls, osSwitch,
        httpsTls: { protocol: secInfo.tls.protocol, cipher: secInfo.tls.cipher, san: secInfo.tls.peerCert.subjectAltName },
        omniAfterGurt
      };
    });
  } catch (fatal) {
    steps.push({ name: '未捕获的冒烟测试异常', ok: false, error: fatal.stack || String(fatal) });
  }

  // Flush persistence & close servers before exiting
  try { if (state.store) state.store.flushAll(); } catch (_) {}
  try { if (state.gurtClient) state.gurtClient.closeAll(); } catch (_) {}
  try { if (state.dnsResolver) state.dnsResolver.closeAll(); } catch (_) {}
  try { if (state.localDevServer) await state.localDevServer.stop(); } catch (_) {}
  try { if (state.localDnsServer) await state.localDnsServer.close(); } catch (_) {}
  try { if (state.siteService) await state.siteService.close(); } catch (_) {}

  finished = true;
  clearTimeout(hardTimer);
  const failedSteps = steps.filter(s => !s.ok);
  writeResult(failedSteps.length === 0, failedSteps.length ? null : null);
  console.log(`[SMOKE] Finished: ${steps.length - failedSteps.length}/${steps.length} steps passed. Report: ${resultPath}`);
  app.exit(failedSteps.length ? 1 : 0);
}

module.exports = { runSmoke };
