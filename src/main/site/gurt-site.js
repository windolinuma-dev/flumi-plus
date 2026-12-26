'use strict';

/**
 * GURT protocol pages for gurt://flumiplus.com
 * Rendered through Flumi Plus's GURT engine (Utility CSS + custom CSS + Fengari Lua 5.3).
 */

const { SITE_VERSION, SITE_DOMAIN, REPO_URL, RELEASE_URL, ACTIONS_RUN_URL, RELEASE_ASSETS, FEATURES, SCREENSHOTS } = require('./data');
const { escapeHtml, escapeAttr } = require('../transpiler');

const GURT_SITE_CSS = `
body { background-color: #f1f5f9; color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
a { text-decoration: none; }
.fp-wrap { max-width: 1120px; margin: 0 auto; padding: 0 24px 64px; }
.fp-nav { position: sticky; top: 0; z-index: 30; background-color: rgba(255,255,255,0.96); border-bottom: 1px solid #e2e8f0; box-shadow: 0 1px 4px rgba(15,23,42,0.04); }
.fp-nav-inner { max-width: 1120px; margin: 0 auto; padding: 12px 24px; display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.fp-brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 18px; color: #0f172a; letter-spacing: -0.3px; }
.fp-links { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-left: auto; }
.fp-links a { color: #475569; font-size: 14px; font-weight: 600; padding: 7px 12px; border-radius: 8px; }
.fp-links a:hover { background-color: #f1f5f9; color: #0f172a; }
.fp-links a.fp-active { background-color: #eff6ff; color: #1d4ed8; }
.proto-switch { display: flex; align-items: center; gap: 4px; background-color: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 999px; padding: 3px; }
.proto-pill { font-size: 12px; font-weight: 700; padding: 5px 11px; border-radius: 999px; font-family: ui-monospace, Consolas, monospace; }
.proto-pill-on { background-color: #0ea5e9; color: #ffffff !important; box-shadow: 0 1px 3px rgba(14,165,233,0.35); }
.proto-pill-off { color: #475569; background-color: transparent; }
.fp-hero { margin-top: 28px; border-radius: 24px; padding: 44px 42px 38px; background: linear-gradient(135deg, #0b1220 0%, #172554 52%, #155e75 100%); color: #f8fafc; box-shadow: 0 20px 50px -20px rgba(15,23,42,0.45); }
.fp-eyebrow { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 999px; background-color: rgba(14,165,233,0.18); color: #7dd3fc; border: 1px solid rgba(125,211,252,0.28); }
.fp-h1 { font-size: 50px; font-weight: 800; line-height: 1.1; margin: 18px 0 12px; letter-spacing: -1.6px; color: #ffffff; }
.fp-hero-sub { font-size: 17px; line-height: 1.7; color: #cbd5e1; max-width: 740px; margin: 0 0 26px; }
.fp-btn-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.fp-btn { display: inline-flex; align-items: center; justify-content: center; padding: 11px 20px; border-radius: 10px; font-size: 14px; font-weight: 700; cursor: pointer; border: 1px solid transparent; }
.fp-btn-primary { background-color: #38bdf8; color: #082f49 !important; }
.fp-btn-primary:hover { background-color: #7dd3fc; }
.fp-btn-white { background-color: #ffffff; color: #0f172a !important; }
.fp-btn-white:hover { background-color: #e0f2fe; }
.fp-btn-ghost-dark { background-color: rgba(255,255,255,0.1); color: #f8fafc !important; border-color: rgba(255,255,255,0.25); }
.fp-btn-ghost-dark:hover { background-color: rgba(255,255,255,0.18); }
.fp-btn-blue { background-color: #2563eb; color: #ffffff !important; }
.fp-btn-blue:hover { background-color: #1d4ed8; }
.fp-btn-outline { background-color: #ffffff; color: #334155 !important; border-color: #cbd5e1; }
.fp-btn-outline:hover { background-color: #f8fafc; border-color: #94a3b8; }
.fp-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin: 20px 0 28px; }
.fp-stat { background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px 18px; }
.fp-stat-num { font-size: 26px; font-weight: 800; color: #0369a1; letter-spacing: -0.5px; }
.fp-stat-label { font-size: 12px; color: #64748b; margin-top: 3px; font-weight: 600; }
.fp-section-title { font-size: 26px; font-weight: 800; color: #0f172a; margin: 34px 0 6px; letter-spacing: -0.5px; }
.fp-section-sub { color: #64748b; font-size: 14px; margin: 0 0 18px; }
.fp-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
.fp-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.fp-card { background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 22px; box-shadow: 0 2px 6px rgba(15,23,42,0.03); }
.fp-card h3 { margin: 8px 0 8px; font-size: 19px; color: #0f172a; }
.fp-muted { color: #64748b; font-size: 13.5px; line-height: 1.65; }
.fp-tag { display: inline-block; font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; background-color: #e0f2fe; color: #0369a1; }
.fp-tag-green { background-color: #dcfce7; color: #15803d; }
.fp-tag-purple { background-color: #f3e8ff; color: #7e22ce; }
.fp-tag-amber { background-color: #fef3c7; color: #b45309; }
.fp-code { font-family: ui-monospace, Consolas, monospace; font-size: 12.5px; background-color: #f1f5f9; padding: 2px 6px; border-radius: 5px; color: #0f172a; word-break: break-all; }
pre.fp-pre { background-color: #0f172a; color: #e2e8f0; border-radius: 12px; padding: 14px 16px; font-size: 12.5px; line-height: 1.6; overflow-x: hidden; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, Consolas, monospace; }
.fp-step { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; border-radius: 10px; background-color: #f8fafc; border: 1px solid #e2e8f0; margin-bottom: 8px; font-size: 13px; }
.fp-step-ok { background-color: #ecfdf5; border-color: #a7f3d0; color: #065f46; }
.fp-shot-card { background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; }
.fp-shot-img { width: 100%; height: 210px; object-fit: cover; object-position: top left; display: block; background-color: #e2e8f0; }
.fp-shot-body { padding: 14px 16px; }
.fp-shot-title { font-size: 14.5px; font-weight: 700; color: #0f172a; margin-bottom: 4px; }
.fp-table { width: 100%; border-collapse: collapse; font-size: 13px; background-color: #ffffff; }
.fp-table th { background-color: #f8fafc; text-align: left; padding: 10px 12px; border-bottom: 2px solid #e2e8f0; color: #334155; }
.fp-table td { padding: 11px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
.fp-banner { border-radius: 16px; padding: 18px 22px; background: linear-gradient(90deg, #ecfeff, #eff6ff); border: 1px solid #bae6fd; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-top: 22px; }
.fp-footer { margin-top: 44px; padding-top: 22px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; font-size: 12.5px; color: #64748b; }
@media (max-width: 900px) {
  .fp-grid-2, .fp-grid-3 { grid-template-columns: 1fr; }
  .fp-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .fp-h1 { font-size: 38px; }
}
`;

function protoSwitchHtml(currentPath) {
  const suffix = currentPath === '/' ? '' : currentPath;
  return `<div class="proto-switch">
    <a class="proto-pill proto-pill-on" href="gurt://${SITE_DOMAIN}${escapeAttr(suffix)}" title="当前：GURT 加密协议">gurt://flumiplus.com</a>
    <a class="proto-pill proto-pill-off" href="https://${SITE_DOMAIN}${escapeAttr(suffix)}" title="切换到标准 HTTPS 访问">https://…</a>
  </div>`;
}

function navHtml(active, currentPath) {
  const links = [
    ['home', '首页', '/'],
    ['features', '功能特性', '/features'],
    ['download', '下载', '/download'],
    ['docs', '文档', '/docs']
  ];
  return `<div class="fp-nav"><div class="fp-nav-inner">
    <a class="fp-brand" href="/"><img src="/logo-small.png" width="28" height="28" style="width:28px;height:28px;border-radius:6px" alt="Flumi">Flumi Plus <span class="fp-tag">v${SITE_VERSION}</span></a>
    <div class="fp-links">
      ${links.map(([k, label, href]) => `<a href="${href}" class="${k === active ? 'fp-active' : ''}">${label}</a>`).join('')}
    </div>
    ${protoSwitchHtml(currentPath)}
  </div></div>`;
}

function pageShell({ title, active = '', currentPath = '/', body, scripts = '' }) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<icon src="/logo-small.png">
<style>${GURT_SITE_CSS}</style>
</head>
<body>
${navHtml(active, currentPath)}
<div class="fp-wrap">
${body}
<div class="fp-footer">
  <div>© Flumi Plus Contributors · 官方站点同时运行于 <span class="fp-code">gurt://flumiplus.com</span> 与 <span class="fp-code">https://flumiplus.com</span></div>
  <div style="display:flex;gap:14px;flex-wrap:wrap">
    <a href="${REPO_URL}" target="_blank" style="color:#2563eb">GitHub 仓库 ↗</a>
    <a href="${RELEASE_URL}" target="_blank" style="color:#2563eb">Release v${SITE_VERSION} ↗</a>
    <a href="gurt://gurted.web" style="color:#2563eb">GURT 协议指南</a>
    <a href="flumi://settings" style="color:#2563eb">浏览器设置</a>
  </div>
</div>
</div>
${scripts}
</body>
</html>`;
}

function packageLink(a) {
  return `<a href="${escapeAttr(a.url)}" target="_blank" class="fp-code" style="color:#1d4ed8;background:#eff6ff" title="从 GitHub Release 下载 ${escapeAttr(a.file)}">${escapeHtml(a.file)} ↗</a>`;
}

function homePage() {
  const quickCards = [
    { os: 'Windows', tag: 'x64 · Win 10/11', desc: 'NSIS 安装程序与免安装便携版可选，基于 Chromium 37 原生构建。', asset: RELEASE_ASSETS[0], second: RELEASE_ASSETS[1] },
    { os: 'macOS', tag: 'Apple Silicon / Intel', desc: '分别提供 arm64 与 x64 的 DMG 与 ZIP，首次右键打开即可。', asset: RELEASE_ASSETS[2], second: RELEASE_ASSETS[4] },
    { os: 'Linux', tag: 'AppImage / deb / tar.gz', desc: '覆盖 Ubuntu、Debian 与通用 AppImage 免安装运行方式。', asset: RELEASE_ASSETS[6], second: RELEASE_ASSETS[7] }
  ];

  const body = `
  <div class="fp-hero">
    <div class="fp-eyebrow"><span id="lua-badge">LUA_INIT</span> · 正在通过 GURT:// 加密协议访问 flumiplus.com</div>
    <h1 class="fp-h1">Flumi Plus</h1>
    <p style="font-size:21px;font-weight:700;color:#7dd3fc;margin:0 0 12px">GURT:// Wayfinder · 为 GURT 网络而生的 Chrome 风格浏览器</p>
    <p class="fp-hero-sub">同一个官网，两种协议同时在线。你此刻看到的是通过 <b style="color:#fff">HANDSHAKE → 101 → TLS 1.3 (ALPN GURT/1.0)</b> 加载、由 <b style="color:#fff">Lua 5.3 + 原子 CSS</b> 渲染的页面；点击右上角也可无缝切换到标准 HTTPS。</p>
    <div class="fp-btn-row">
      <a class="fp-btn fp-btn-primary" href="/download">立即下载 v${SITE_VERSION}</a>
      <a class="fp-btn fp-btn-white" href="https://flumiplus.com/">切换到 https://flumiplus.com →</a>
      <a class="fp-btn fp-btn-ghost-dark" href="gurt://gurted.web">GURT 开发指南</a>
    </div>
  </div>

  <div class="fp-stats">
    <div class="fp-stat"><div class="fp-stat-num">3 大平台</div><div class="fp-stat-label">Windows · macOS · Linux</div></div>
    <div class="fp-stat"><div class="fp-stat-num">9 个安装包</div><div class="fp-stat-label">全部由 GitHub Actions 原生构建</div></div>
    <div class="fp-stat"><div class="fp-stat-num">TLS 1.3</div><div class="fp-stat-label">ALPN GURT/1.0 · 强制加密</div></div>
    <div class="fp-stat"><div class="fp-stat-num" id="visit-count">—</div><div class="fp-stat-label">本机 Crumbs 累计访问次数</div></div>
  </div>

  <div class="fp-banner">
    <div>
      <div style="font-weight:800;font-size:15px;color:#0c4a6e">两种入口，同一个 Flumi Plus 官网</div>
      <div class="fp-muted" style="margin-top:4px">GURT 地址：<span class="fp-code">gurt://flumiplus.com</span> · HTTPS 地址：<span class="fp-code">https://flumiplus.com</span>（均已内置解析，无需修改 hosts）</div>
    </div>
    <a class="fp-btn fp-btn-blue" href="https://flumiplus.com/">打开 HTTPS 版本</a>
  </div>

  <h2 class="fp-section-title">交互体验 · 由 GURT Lua 实时驱动</h2>
  <p class="fp-section-sub">下面的组件没有一行 JavaScript，全部由 GURT 页面内的 Lua 5.3 协程与 gurt.* DOM API 运行。</p>
  <div class="fp-grid-2">
    <div class="fp-card">
      <span class="fp-tag">协议模拟器 · Lua DOM</span>
      <h3>GURT 三段式安全建连</h3>
      <p class="fp-muted">点击按钮逐步推进或一键跑完 GURT 握手流程，直观查看每一步在做什么。</p>
      <div style="margin:14px 0 12px">
        <div class="fp-step" data-step="1"><span>1. TCP 连接目标端口（默认 4878）</span><b class="step-state" id="step-state-1">待执行</b></div>
        <div class="fp-step" data-step="2"><span>2. 发送明文 HANDSHAKE / GURT/1.0</span><b class="step-state" id="step-state-2">待执行</b></div>
        <div class="fp-step" data-step="3"><span>3. 服务端返回 101 SWITCHING_PROTOCOLS</span><b class="step-state" id="step-state-3">待执行</b></div>
        <div class="fp-step" data-step="4"><span>4. 升级 TLS 1.3（ALPN: GURT/1.0）并校验证书</span><b class="step-state" id="step-state-4">待执行</b></div>
        <div class="fp-step" data-step="5"><span>5. 在加密通道内收发 GURT 报文</span><b class="step-state" id="step-state-5">待执行</b></div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
        <button id="btn-hs-run" class="fp-btn fp-btn-blue" type="button">▶ 一键完整握手</button>
        <button id="btn-hs-next" class="fp-btn fp-btn-outline" type="button">单步推进</button>
        <button id="btn-hs-reset" class="fp-btn fp-btn-outline" type="button">重置</button>
      </div>
      <div id="hs-status" style="margin-top:12px;font-size:13px;font-weight:700;color:#0369a1">就绪 — 点击按钮开始演示</div>
    </div>

    <div class="fp-card">
      <span class="fp-tag fp-tag-green">fetch 协程 · GURT JSON API</span>
      <h3>在 Lua 中直接请求本站接口</h3>
      <p class="fp-muted">通过 GURT 长连接池请求当前域名 <span class="code-inline fp-code">flumiplus.com</span> 的接口，无需手动管理 socket。</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:14px 0 12px">
        <button id="btn-api-time" class="fp-btn fp-btn-blue" type="button">GET /api/time</button>
        <button id="btn-api-echo" class="fp-btn fp-btn-outline" type="button">POST /api/echo</button>
        <a class="fp-btn fp-btn-outline" href="/api/connection" target="_blank">查看 /api/connection</a>
      </div>
      <pre id="gurt-api-out" class="fp-pre" style="min-height:150px;margin:0"><code>点击上方按钮通过 GURT 发起真实网络请求…</code></pre>
      <div class="fp-muted" style="margin-top:10px">当前页面 URL：<span class="fp-code" id="cur-href">-</span> · 视口：<span class="fp-code" id="vp-size">-</span></div>
    </div>
  </div>

  <h2 class="fp-section-title">三平台安装包，开箱即用</h2>
  <p class="fp-section-sub">点击文件名即可在新标签页从 GitHub Release 下载对应安装包。</p>
  <div class="fp-grid-3">
    ${quickCards.map(c => `<div class="fp-card">
      <div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">${c.os}</h3><span class="fp-tag">${c.tag}</span></div>
      <p class="fp-muted" style="margin:10px 0 14px">${c.desc}</p>
      <div style="display:flex;flex-direction:column;gap:8px;align-items:flex-start">
        ${packageLink(c.asset)}
        ${packageLink(c.second)}
      </div>
    </div>`).join('')}
  </div>

  <h2 class="fp-section-title">浏览器实拍</h2>
  <p class="fp-section-sub">真实 Chromium 渲染与 Flumi DevTools 运行截图。</p>
  <div class="fp-grid-3">
    ${SCREENSHOTS.slice(0, 6).map(s => `<a class="fp-shot-card" href="/features">
      <img class="fp-shot-img" src="/screenshots/${s.file}" alt="${escapeAttr(s.title)}" style="height:210px">
      <div class="fp-shot-body"><div class="fp-shot-title">${escapeHtml(s.title)}</div><div class="fp-muted">${escapeHtml(s.desc)}</div></div>
    </a>`).join('')}
  </div>
  `;

  const scripts = `<script>
gurt.select('#lua-badge').text = 'LUA_OK · Lua 5.3 运行中'
trace.log('Flumi Plus 官网 GURT 版加载完成: ' .. gurt.location.href)
gurt.select('#cur-href').text = tostring(gurt.location.href)
gurt.select('#vp-size').text = tostring(math.floor(tonumber(gurt.width()) or 0)) .. ' × ' .. tostring(math.floor(tonumber(gurt.height()) or 0))

-- Crumbs persistent visit counter
local visits = tonumber(gurt.crumbs.get('flumiplus_site_visits') or '0') or 0
visits = visits + 1
gurt.crumbs.set({ name = 'flumiplus_site_visits', value = tostring(visits), lifetime = -1 })
gurt.select('#visit-count').text = tostring(visits)

-- Handshake simulator
local stepsInfo = {
  'TCP 三次握手已建立到 127.0.0.1 的加密服务通道',
  '已发送明文 HANDSHAKE 请求（声明支持 GURT/1.0.0）',
  '收到 101 SWITCHING_PROTOCOLS，准备切换到 TLS 加密',
  'TLS 1.3 握手完成，协商 ALPN = GURT/1.0，证书链校验通过',
  '加密通道就绪：后续 GURT 请求与响应均在 TLS 1.3 内传输'
}
local curStep = 0
local function paintSteps()
  for i = 1, 5 do
    local row = gurt.select('[data-step="' .. tostring(i) .. '"]')
    local st = gurt.select('#step-state-' .. tostring(i))
    if i <= curStep then
      row:setAttribute('style', 'background-color:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;padding:10px 12px;border-radius:10px;margin-bottom:8px;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:12px')
      st.text = '✔ 已完成'
    else
      row:setAttribute('style', 'background-color:#f8fafc;border:1px solid #e2e8f0;color:#0f172a;padding:10px 12px;border-radius:10px;margin-bottom:8px;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:12px')
      st.text = '待执行'
    end
  end
end

gurt.select('#btn-hs-run'):on('click', function()
  curStep = 5
  paintSteps()
  gurt.select('#hs-status').text = '✔ 握手完成！TLS 1.3 / ALPN GURT/1.0 通道已建立，可以发送 GURT 请求。'
  trace.log('GURT 完整握手模拟完成')
end)

gurt.select('#btn-hs-next'):on('click', function()
  if curStep >= 5 then curStep = 0 end
  curStep = curStep + 1
  paintSteps()
  gurt.select('#hs-status').text = '第 ' .. tostring(curStep) .. ' 步：' .. stepsInfo[curStep]
end)

gurt.select('#btn-hs-reset'):on('click', function()
  curStep = 0
  paintSteps()
  gurt.select('#hs-status').text = '已重置 — 点击按钮开始演示'
end)

-- Real GURT fetch calls
local apiOut = gurt.select('#gurt-api-out')
gurt.select('#btn-api-time'):on('click', function()
  apiOut.text = 'GURT GET /api/time 请求中…'
  local res = fetch('/api/time')
  if res:ok() then
    local j = res:json()
    apiOut.text = 'HTTP ' .. tostring(res.status) .. ' 200 OK (over GURT)\\n\\n'
      .. 'protocol  = ' .. tostring(j.protocol) .. '\\n'
      .. 'host      = ' .. tostring(j.host) .. '\\n'
      .. 'transport = ' .. tostring(j.transport) .. '\\n'
      .. 'timestamp = ' .. tostring(j.timestamp) .. '\\n'
      .. 'time      = ' .. tostring(j.formatted)
  else
    apiOut.text = '请求失败: ' .. tostring(res.statusText)
  end
end)

gurt.select('#btn-api-echo'):on('click', function()
  apiOut.text = 'GURT POST /api/echo 请求中…'
  local payload = 'protocol=gurt&site=flumiplus.com&ts=' .. tostring(Time.now())
  local res = fetch('/api/echo', { method = 'POST', headers = { ['content-type'] = 'application/x-www-form-urlencoded' }, body = payload })
  local j = res:json()
  apiOut.text = 'HTTP ' .. tostring(res.status) .. ' (POST over GURT)\\n\\n'
    .. 'echo path     = ' .. tostring(j.path) .. '\\n'
    .. 'echo method   = ' .. tostring(j.method) .. '\\n'
    .. 'echo protocol = ' .. tostring(j.protocol) .. '\\n'
    .. 'echo body     = ' .. tostring(j.body)
end)
</script>`;

  return pageShell({ title: `Flumi Plus — GURT:// 协议浏览器（gurt://${SITE_DOMAIN}）`, active: 'home', currentPath: '/', body, scripts });
}

function featuresPage() {
  const body = `
  <div class="fp-hero" style="padding:34px 38px">
    <div class="fp-eyebrow">Flumi Plus Features · GURT + Chrome</div>
    <h1 class="fp-h1" style="font-size:38px;margin-top:14px">为 GURT 网络，重塑浏览体验</h1>
    <p class="fp-hero-sub" style="margin-bottom:0">既保留了 Chromium 强大的网页渲染与安全沙箱，又原生实现了 GURT 协议栈、加密 DNS、Lua 运行时与原子 CSS 引擎。</p>
  </div>
  <div class="fp-grid-3" style="margin-top:22px">
    ${FEATURES.map(f => `<div class="fp-card">
      <span class="fp-tag">${escapeHtml(f.tag)}</span>
      <h3>${escapeHtml(f.title)}</h3>
      <p class="fp-muted" style="margin:0">${escapeHtml(f.desc)}</p>
    </div>`).join('')}
  </div>

  <h2 class="fp-section-title">全部功能截图</h2>
  <p class="fp-section-sub">点击下方任意截图可前往下载页获取对应平台安装包亲自体验。</p>
  <div class="fp-grid-3">
    ${SCREENSHOTS.map(s => `<a class="fp-shot-card" href="/download">
      <img class="fp-shot-img" src="/screenshots/${s.file}" alt="${escapeAttr(s.title)}" style="height:200px">
      <div class="fp-shot-body"><div class="fp-shot-title">${escapeHtml(s.title)}</div><div class="fp-muted">${escapeHtml(s.desc)}</div></div>
    </a>`).join('')}
  </div>

  <div class="fp-banner">
    <div><b>想看看这些页面用标准 HTTPS 打开是什么样？</b><div class="fp-muted" style="margin-top:4px">同一个功能介绍页，切换到 https://flumiplus.com/features 即可体验标准 HTML/CSS/JS 版本。</div></div>
    <a class="fp-btn fp-btn-blue" href="https://flumiplus.com/features">访问 HTTPS /features</a>
  </div>
  `;
  return pageShell({ title: '功能特性 — Flumi Plus 官方网站', active: 'features', currentPath: '/features', body });
}

function downloadPage() {
  const osSections = [
    { os: 'windows', title: 'Windows（Windows 10 / 11 x64）', note: '推荐下载 NSIS 安装版；不想安装可直接用便携版。首次运行如 SmartScreen 提示，选择“仍要运行”。', cmd: `:: 校验文件完整性（PowerShell / CMD 均可运行 certutil）\ncertutil -hashfile Flumi-Plus-${SITE_VERSION}-win-x64.exe SHA256` },
    { os: 'mac', title: 'macOS（Apple Silicon M 系列 或 Intel）', note: '请在  → 关于本机 中查看芯片类型：Apple M1/M2/M3/M4 选 arm64，Intel 选 x64。未做 Apple 公证，首次请右键 → 打开。', cmd: '# 若提示“已损坏”或无法验证开发者，在终端执行：\nxattr -dr com.apple.quarantine "/Applications/Flumi Plus.app"' },
    { os: 'linux', title: 'Linux（x86_64）', note: 'AppImage 跨发行版通用；Debian/Ubuntu 推荐 .deb；tar.gz 适合自定义解压目录运行。', cmd: `# AppImage 添加可执行权限后直接运行\nchmod +x Flumi-Plus-${SITE_VERSION}-linux-x86_64.AppImage\n./Flumi-Plus-${SITE_VERSION}-linux-x86_64.AppImage\n\n# Debian / Ubuntu 安装 deb\nsudo apt install ./Flumi-Plus-${SITE_VERSION}-linux-amd64.deb` }
  ];

  const body = `
  <div class="fp-hero" style="padding:34px 38px">
    <div class="fp-eyebrow">官方 Release v${SITE_VERSION} · 全部 CI 测试通过</div>
    <h1 class="fp-h1" style="font-size:38px;margin-top:14px">下载 Flumi Plus</h1>
    <p class="fp-hero-sub" style="margin-bottom:18px">所有安装包均由 GitHub Actions 在 Windows、macOS、Linux 原生 Runner 上构建，并通过三平台单元测试与真实 GUI 冒烟测试。</p>
    <div class="fp-btn-row">
      <a class="fp-btn fp-btn-primary" href="${RELEASE_URL}" target="_blank">打开 GitHub Release 页面 ↗</a>
      <a class="fp-btn fp-btn-ghost-dark" href="${ACTIONS_RUN_URL}" target="_blank">查看构建流水线记录 ↗</a>
      <a class="fp-btn fp-btn-white" href="https://flumiplus.com/download">HTTPS 版下载页</a>
    </div>
  </div>

  ${osSections.map(sec => `<div style="margin-top:30px">
    <h2 class="fp-section-title" style="margin-top:0">${sec.title}</h2>
    <p class="fp-section-sub">${sec.note}</p>
    <div class="fp-card" style="padding:0;overflow:hidden">
      <table class="fp-table">
        <tr><th style="width:210px">版本与格式</th><th>文件名（点击下载）</th><th style="width:100px">大小</th><th style="width:280px">说明</th></tr>
        ${RELEASE_ASSETS.filter(a => a.os === sec.os).map(a => `<tr>
          <td><b>${escapeHtml(a.name)}</b><br><span class="fp-tag" style="margin-top:4px">${escapeHtml(a.arch)}</span></td>
          <td>${packageLink(a)}</td>
          <td>${escapeHtml(a.size)}</td>
          <td class="fp-muted">${escapeHtml(a.desc)}</td>
        </tr>`).join('')}
      </table>
    </div>
    <pre class="fp-pre" style="margin-top:12px"><code>${escapeHtml(sec.cmd)}</code></pre>
  </div>`).join('')}
  `;
  return pageShell({ title: `下载 Flumi Plus v${SITE_VERSION} — Windows / macOS / Linux`, active: 'download', currentPath: '/download', body });
}

function docsPage() {
  const body = `
  <div class="fp-hero" style="padding:34px 38px">
    <div class="fp-eyebrow">Documentation · 双协议架构说明</div>
    <h1 class="fp-h1" style="font-size:38px;margin-top:14px">flumiplus.com 网站与部署文档</h1>
    <p class="fp-hero-sub" style="margin-bottom:0">了解 gurt://flumiplus.com 与 https://flumiplus.com 的工作原理，以及如何把网站部署到公网服务器。</p>
  </div>

  <div class="fp-grid-2" style="margin-top:22px">
    <div class="fp-card">
      <span class="fp-tag">方式一 · GURT 网络</span>
      <h3><span class="fp-code">gurt://flumiplus.com</span></h3>
      <p class="fp-muted">Flumi Plus 内置了 <b>flumiplus.com</b> 和 <b>www.flumiplus.com</b> 的本地 GURT DNS 映射（A 记录指向 <span class="fp-code">127.0.0.1</span>），并自动将未指定端口的请求导向内置本地 GURT 服务器（默认 4878，被占用时自动选择空闲端口且地址栏保持干净域名）。</p>
      <p class="fp-muted">证书使用由 FlumiPlus Local Dev CA 签发的专用证书（SAN 包含 <span class="fp-code">flumiplus.com</span> 与 <span class="fp-code">*.flumiplus.com</span>），浏览器严格校验域名与证书链，锁形图标显示连接安全。</p>
      <p class="fp-muted" style="margin-bottom:0">前往 <a href="flumi://dns" style="color:#2563eb">flumi://dns</a> 可查看解析记录与缓存。</p>
    </div>
    <div class="fp-card">
      <span class="fp-tag fp-tag-green">方式二 · 标准 HTTPS</span>
      <h3><span class="fp-code">https://flumiplus.com</span></h3>
      <p class="fp-muted">Flumi Plus 在会话层拦截发往 <span class="fp-code">flumiplus.com</span> 的 HTTPS 请求，通过本机回环 TLS 1.3 连接到内置 HTTPS 服务器。客户端使用 Node.js <b>严格证书校验</b>（<span class="fp-code">rejectUnauthorized: true</span>、SNI/hostname 校验）验证 <span class="fp-code">flumiplus.com</span> 证书。</p>
      <p class="fp-muted">该方式<strong>不需要管理员权限</strong>、<strong>不修改系统 hosts</strong>、<strong>不需要绑定 443 端口</strong>，也不会影响其他普通 HTTPS 网站的访问（其他域名全部透传给 Chromium 网络栈）。</p>
      <p class="fp-muted" style="margin-bottom:0">试试看：<a href="https://flumiplus.com/" style="color:#2563eb">https://flumiplus.com/</a></p>
    </div>
  </div>

  <h2 class="fp-section-title">GURT 网站开发速览</h2>
  <p class="fp-section-sub">本站 GURT 版本就是使用下面这套语法编写的：原生 HTML 结构 + 原子 CSS + Lua 脚本。</p>
  <div class="fp-grid-2">
    <pre class="fp-pre"><code>&lt;!DOCTYPE html&gt;
&lt;html&gt;
&lt;head&gt;
  &lt;title&gt;My GURT Site&lt;/title&gt;
  &lt;icon src="/logo.png"&gt;
&lt;/head&gt;
&lt;body class="p-8 bg-slate-100"&gt;
  &lt;h1 class="text-3xl font-bold text-blue-600"&gt;Hello GURT&lt;/h1&gt;
  &lt;button id="hi" class="btn"&gt;点我&lt;/button&gt;
  &lt;span id="out"&gt;等待点击&lt;/span&gt;
  &lt;script&gt;
    gurt.select('#hi'):on('click', function()
      local res = fetch('/api/time')
      gurt.select('#out').text = res:text()
    )
  &lt;/script&gt;
&lt;/body&gt;
&lt;/html&gt;</code></pre>
    <div class="fp-card">
      <h3 style="margin-top:0">本地直接试玩 / 自建 GURT 站</h3>
      <p class="fp-muted">浏览器自带多个虚拟主机，点即可打开：</p>
      <ul style="font-size:14px;line-height:2;color:#334155">
        <li><a href="gurt://search.web" style="color:#2563eb">gurt://search.web</a> — Ringle 搜索</li>
        <li><a href="gurt://lua.web" style="color:#2563eb">gurt://lua.web</a> — Lua 全 API 实验室</li>
        <li><a href="gurt://gurted.web" style="color:#2563eb">gurt://gurted.web</a> — HTML / CSS / Lua 文档</li>
        <li><a href="gurt://dns.web" style="color:#2563eb">gurt://dns.web</a> — DNS 状态页</li>
      </ul>
      <p class="fp-muted" style="margin-bottom:0">也可以用项目自带工具启动你自己的站点目录：<br><span class="fp-code">npm run server -- --dir ./mysite --domain my.web</span></p>
    </div>
  </div>

  <h2 class="fp-section-title">部署到真正的公网 flumiplus.com</h2>
  <div class="fp-card">
    <p class="fp-muted" style="margin-top:0">当前公网域名 <span class="fp-code">flumiplus.com</span> 尚未被注册。如果希望全世界的浏览器（包括系统 Chrome、Safari）都能通过 <span class="fp-code">https://flumiplus.com</span> 访问，需要完成以下三步：</p>
    <ol style="font-size:14px;line-height:1.9;color:#334155">
      <li><b>注册域名</b>：在任意域名注册商（如 Cloudflare、Namecheap、阿里云、腾讯云）购买 <span class="fp-code">flumiplus.com</span>。</li>
      <li><b>准备云服务器与 DNS</b>：购买一台有公网 IPv4 的云主机（Ubuntu 22.04/24.04 等），在域名 DNS 后台添加 <span class="fp-code">A</span> 记录：<span class="fp-code">flumiplus.com</span> 与 <span class="fp-code">www.flumiplus.com</span> 均指向服务器公网 IP；同时开放安全组端口 <b>443</b>、<b>80</b> 和 <b>4878</b>（GURT 默认端口）。</li>
      <li><b>签发证书并启动双协议服务器</b>：服务器上安装 Node.js 22+ 与本项目代码后运行：</li>
    </ol>
    <pre class="fp-pre"><code># 1. 用 Certbot 签发 Let's Encrypt 免费证书
sudo apt install certbot -y
sudo certbot certonly --standalone -d flumiplus.com -d www.flumiplus.com

# 2. 启动 GURT (:4878) + HTTPS (:443) 双协议服务器
sudo node tools/flumiplus-site-server.js \\
  --bind 0.0.0.0 \\
  --gurt-port 4878 \\
  --https-port 443 \\
  --cert /etc/letsencrypt/live/flumiplus.com/fullchain.pem \\
  --key /etc/letsencrypt/live/flumiplus.com/privkey.pem</code></pre>
    <p class="fp-muted" style="margin-bottom:0">提示：GURT 客户端连接服务器时，会在 GURT DNS（默认 <span class="fp-code">135.125.163.131:4878</span>）或 Flumi Plus 自定义 DNS 记录中查询 <span class="fp-code">flumiplus.com</span>。要让外网用户通过 <span class="fp-code">gurt://flumiplus.com</span> 找到你的服务器，可以在 Flumi Plus 的 <span class="fp-code">flumi://dns</span> 中添加本地记录 <span class="fp-code">flumiplus.com → 你的服务器公网 IP</span>，或向 GURT 公共 DNS 运营方提交收录。</p>
  </div>
  `;
  return pageShell({ title: '文档与部署指南 — Flumi Plus', active: 'docs', currentPath: '/docs', body });
}

function renderGurtPage(pathname) {
  switch (pathname) {
    case '/': return { status: 200, html: homePage() };
    case '/features': return { status: 200, html: featuresPage() };
    case '/download': return { status: 200, html: downloadPage() };
    case '/docs': return { status: 200, html: docsPage() };
    default: return null;
  }
}

module.exports = { renderGurtPage };
