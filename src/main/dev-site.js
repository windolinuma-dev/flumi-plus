'use strict';

/**
 * Built-in local GURT development & demo server.
 * Listens on 127.0.0.1 using the bundled Flumi Dev CA certificate (already trusted by Flumi Plus).
 * Serves virtual hosts: search.web / ringle.web, lua.web / demo.web / test.web,
 * gurted.web (docs), dns.web, api.web, plus any domain pointed to 127.0.0.1.
 */

const fs = require('fs');
const path = require('path');
const tls = require('tls');
const { GurtServer } = require('./gurt/server');
const { GURT_ALPN } = require('./gurt/client');
const { escapeHtml, escapeAttr } = require('./transpiler');
const { createGurtSiteMiddleware, loadSiteCredentials } = require('./site/handler');
const { isSiteHost } = require('./site/data');

function assetPath(...parts) {
  return path.resolve(__dirname, '..', '..', 'assets', ...parts);
}

const SHARED_CSS = `
body { background-color: #f8fafc; color: #0f172a; }
.wrap { max-width: 1040px; margin: 0 auto; padding: 32px 24px 64px; }
.nav { background: #ffffff; border-bottom: 1px solid #e2e8f0; position: sticky; top: 0; z-index: 20; }
.nav-inner { max-width: 1040px; margin: 0 auto; padding: 12px 24px; display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
.nav-brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 17px; color: #0f172a; text-decoration: none; }
.nav-links { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-left: auto; }
.nav-links a { color: #475569; text-decoration: none; font-size: 14px; font-weight: 500; padding: 6px 11px; border-radius: 8px; }
.nav-links a:hover { background: #f1f5f9; color: #0f172a; }
.nav-links a.active { background: #eff6ff; color: #1d4ed8; }
.card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 22px; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04); }
.card h3 { font-size: 19px; margin: 0 0 6px; }
.muted { color: #64748b; font-size: 13px; }
.grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
.grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
@media (max-width: 760px) { .grid-2, .grid-3 { grid-template-columns: 1fr; } }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; background: #1b1b1b; color: #ffffff; border: 1px solid #1b1b1b; border-radius: 8px; padding: 8px 15px; font-size: 14px; font-weight: 500; cursor: pointer; text-decoration: none; }
.btn:hover { background: #333333; color: #ffffff; }
.btn-primary { background: #2563eb; border-color: #2563eb; color: #ffffff; }
.btn-primary:hover { background: #1d4ed8; border-color: #1d4ed8; color: #ffffff; }
.btn-ghost { background: #ffffff; color: #334155; border-color: #cbd5e1; }
.btn-ghost:hover { background: #f1f5f9; color: #0f172a; }
.pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #ecfdf5; color: #047857; }
.pill-blue { background: #eff6ff; color: #1d4ed8; }
.pill-gray { background: #f1f5f9; color: #475569; }
.dot { width: 8px; height: 8px; border-radius: 999px; background: #10b981; display: inline-block; }
.hero-badge { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: #1d4ed8; background: #eff6ff; border: 1px solid #dbeafe; padding: 4px 11px; border-radius: 999px; }
input[type="text"], input[type="search"], input:not([type]) { width: 100%; padding: 9px 12px; font-size: 14px; border: 1px solid #cbd5e1; border-radius: 8px; }
label.lbl { display: block; font-size: 13px; font-weight: 600; color: #334155; margin-bottom: 6px; }
.code-inline { font-family: ui-monospace, Consolas, monospace; font-size: 0.88em; background: #f1f5f9; padding: 2px 6px; border-radius: 4px; color: #0f172a; }
.todo-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 8px; background: #f8fafc; }
.result-item { display: block; text-decoration: none; color: inherit; padding: 16px 18px; border-radius: 12px; margin-bottom: 10px; border: 1px solid transparent; }
.result-item:hover { background: #ffffff; border-color: #e2e8f0; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05); }
.result-title { color: #1a0dab; font-size: 19px; font-weight: 500; text-decoration: none; margin-bottom: 3px; }
.result-url { color: #0f766e; font-size: 13px; margin-bottom: 5px; font-family: ui-monospace, Consolas, monospace; }
.result-snippet { color: #475569; font-size: 14px; line-height: 1.55; }
.kv { display: grid; grid-template-columns: 170px 1fr; gap: 8px 14px; font-size: 14px; }
.kv div:nth-child(odd) { color: #64748b; font-weight: 500; }
.kv div:nth-child(even) { font-family: ui-monospace, Consolas, monospace; word-break: break-all; }
`;

const EXTERNAL_CSS = `
.ext-card { background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 12px; padding: 16px 20px; color: #312e81; }
.ext-title { color: #4338ca; font-weight: 700; margin-bottom: 4px; }
`;

function navHtml(active) {
  const items = [
    ['search', 'Ringle 搜索', 'gurt://search.web'],
    ['lua', 'Lua 实验室', 'gurt://lua.web'],
    ['guide', 'GURT 指南', 'gurt://gurted.web'],
    ['html', 'HTML', 'gurt://gurted.web/html'],
    ['css', 'CSS', 'gurt://gurted.web/css'],
    ['lua-doc', 'Lua API', 'gurt://gurted.web/lua'],
    ['protocol', '协议', 'gurt://gurted.web/protocol'],
    ['dns', 'DNS 状态', 'gurt://dns.web']
  ];
  return `<div class="nav"><div class="nav-inner">
    <a class="nav-brand" href="gurt://search.web"><img src="/logo-small.png" alt="Flumi" width="24" height="24" style="width:24px;height:24px">Flumi Plus <span class="pill-blue" style="font-size:11px;padding:2px 7px;border-radius:6px">GURT 网络</span></a>
    <div class="nav-links">${items.map(([k, label, href]) => `<a href="${href}"${k === active ? ' class="active"' : ''}>${label}</a>`).join('')}</div>
  </div></div>`;
}

function pageShell({ title, icon = '/icon.png', active = '', css = '', body = '', scripts = '' }) {
  return `<!DOCTYPE html>
<html>
<head>
<title>${escapeHtml(title)}</title>
<icon src="${icon}">
<style src="/styles.css"></style>
<style>${SHARED_CSS}\n${css}</style>
</head>
<body>
${navHtml(active)}
<div class="wrap">
${body}
</div>
${scripts}
</body>
</html>`;
}

function buildSearchPage(store, q, netStatus) {
  const query = String(q || '').trim();
  const results = store.searchIndexQuery(query, 25);
  const suggestions = ['Lua', 'CSS', '协议', 'DNS', '实验室', '指南'];
  const resultsHtml = query || results.length
    ? `<div class="muted" style="margin:14px 0 10px">${query ? `找到 ${results.length} 条与 “${escapeHtml(query)}” 相关的结果` : '热门推荐页面'}（本地实时索引 · 浏览 GURT 页面会自动收录）</div>` +
      (results.length ? results.map(r => `
        <a class="result-item" href="${escapeAttr(r.url)}">
          <div class="result-url">${escapeHtml(r.url)}</div>
          <div class="result-title">${escapeHtml(r.title)}</div>
          <div class="result-snippet">${escapeHtml(r.snippet || '')}</div>
        </a>`).join('') : `<div class="card" style="text-align:center;padding:38px">
          <h3>没有找到匹配的 GURT 页面</h3>
          <p class="muted">本地搜索索引包含内置站点与你在本浏览器访问过的 GURT 页面。<br>如果你知道目标站点的 IP，可以直接访问 <span class="code-inline">gurt://IP:端口</span>。</p>
          <a class="btn btn-primary" href="gurt://lua.web">去 Lua 实验室看看</a>
        </div>`)
    : '';

  const body = `
  <div style="max-width:760px;margin:14px auto 26px;text-align:center">
    <div class="hero-badge" style="margin-bottom:14px"><span class="dot"></span> 已连接 GURT 加密协议 · TLS 1.3 · ALPN GURT/1.0</div>
    <div style="display:flex;align-items:center;justify-content:center;gap:14px;margin-bottom:8px">
      <img src="/logo.png" alt="Ringle" style="width:58px;height:58px">
      <h1 style="font-size:52px;margin:0;letter-spacing:-1.5px;background:linear-gradient(90deg,#2563eb,#7c3aed,#06b6d4);-webkit-background-clip:text;background-clip:text;color:transparent">Ringle</h1>
    </div>
    <p class="muted" style="font-size:15px;margin-bottom:22px">GURT 加密网络的搜索引擎 · 由本地 GURT 服务器提供</p>
    <form action="/" method="GET" style="display:flex;gap:10px;align-items:center">
      <input type="search" name="q" value="${escapeAttr(query)}" placeholder="搜索 GURT 网站、文档或关键字…" style="flex:1;padding:13px 20px;font-size:16px;border-radius:999px;border:1px solid #cbd5e1;box-shadow:0 2px 8px rgba(15,23,42,0.06)" autofocus>
      <button type="submit" class="btn btn-primary" style="border-radius:999px;padding:12px 24px;font-size:15px">GURT 搜索</button>
    </form>
    <div style="margin-top:14px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
      ${suggestions.map(s => `<a href="/?q=${encodeURIComponent(s)}" style="font-size:12px;text-decoration:none;color:#475569;background:#fff;border:1px solid #e2e8f0;border-radius:999px;padding:4px 12px">${s}</a>`).join('')}
    </div>
  </div>
  <div style="max-width:760px;margin:0 auto">
    ${resultsHtml}
    <separator>
    <div class="grid-3" style="margin-top:16px">
      <a class="card" href="gurt://lua.web" style="text-decoration:none;color:inherit">
        <span class="pill pill-blue">Lua 5.3</span>
        <h3 style="margin-top:10px">Lua 实验室</h3>
        <p class="muted" style="margin:0">DOM 操作、事件、协程 fetch、Canvas、Tween、Crumbs 全交互演示。</p>
      </a>
      <a class="card" href="gurt://gurted.web" style="text-decoration:none;color:inherit">
        <span class="pill">文档</span>
        <h3 style="margin-top:10px">GURT 开发指南</h3>
        <p class="muted" style="margin:0">协议握手、HTML 扩展标签、原子 CSS 与 Lua API 中文参考。</p>
      </a>
      <a class="card" href="flumi://dns" style="text-decoration:none;color:inherit">
        <span class="pill pill-gray">内置页</span>
        <h3 style="margin-top:10px">GURT DNS 控制台</h3>
        <p class="muted" style="margin:0">解析测试、本地域名映射、上游 DNS 连通性检测与缓存管理。</p>
      </a>
    </div>
  </div>`;
  void netStatus;
  return pageShell({ title: query ? `${query} — Ringle GURT 搜索` : 'Ringle — GURT 搜索引擎', active: 'search', body });
}

function buildLuaLabPage() {
  const body = `
  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:22px">
    <div>
      <div style="display:flex;align-items:center;gap:12px">
        <h1 style="font-size:36px;margin:0">Lua 实验室</h1>
        <span id="lua-status" style="font-size:13px;font-weight:700;padding:4px 12px;border-radius:999px;background:#fef3c7;color:#92400e">PENDING</span>
      </div>
      <p class="muted" style="margin:8px 0 0;font-size:14px">此页面完全由 GURT 协议加载，脚本在 Fengari (Lua 5.3) 沙箱中运行。按 <b>F12</b> 打开 Flumi DevTools 可查看 <span class="code-inline">trace.log</span> 输出并使用 Lua REPL。</p>
    </div>
    <div style="display:flex;gap:8px">
      <button id="btn-download" class="btn btn-ghost" type="button">下载测试文件</button>
      <a class="btn btn-ghost" href="gurt://gurted.web/lua">Lua API 文档</a>
    </div>
  </div>

  <div class="grid-2">
    <div class="card" style="margin-bottom:18px">
      <span class="pill pill-blue">DOM + Crumbs</span>
      <h3 style="margin-top:10px">1. 计数器与 Crumbs 持久化</h3>
      <p class="muted">数值会写入浏览器 Crumbs 存储（Flumi 兼容 JSON 文件），刷新页面后依然保留。</p>
      <div style="display:flex;align-items:center;gap:12px;margin:14px 0">
        <button id="btn-dec" class="btn btn-ghost" type="button">− 1</button>
        <span id="count-val" style="font-size:32px;font-weight:700;min-width:60px;text-align:center;color:#2563eb">0</span>
        <button id="btn-inc" class="btn btn-primary" type="button">+ 1</button>
        <button id="btn-reset" class="btn btn-ghost" type="button">重置</button>
      </div>
      <div class="muted">窗口尺寸: <span id="win-size" class="code-inline">-</span> · 当前 URL query 测试: <a href="?from=lua&tag=gurt">带参数刷新</a> <span id="query-info" class="code-inline"></span></div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <span class="pill pill-blue">fetch 协程</span>
      <h3 style="margin-top:10px">2. 异步网络请求（同步写法）</h3>
      <p class="muted">Lua 协程在等待 GURT 网络响应时挂起，收到结果后自动恢复。</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">
        <button id="btn-fetch-time" class="btn btn-primary" type="button">GET /api/time</button>
        <button id="btn-fetch-echo" class="btn" type="button">POST /api/echo</button>
        <button id="btn-fetch-fail" class="btn btn-ghost" type="button">测试 404 响应</button>
      </div>
      <pre id="fetch-out" style="min-height:110px;margin:0"><code>点击上方按钮发起 GURT 请求…</code></pre>
    </div>

    <div class="card" style="margin-bottom:18px">
      <span class="pill pill-blue">gurt.create</span>
      <h3 style="margin-top:10px">3. 动态创建与移除节点</h3>
      <div style="display:flex;gap:8px;margin-bottom:12px">
        <input id="todo-input" type="text" value="用 Flumi Plus 浏览 gurt:// 网站" placeholder="输入待办事项…">
        <button id="btn-add-todo" class="btn btn-primary" type="button" style="white-space:nowrap">添加</button>
      </div>
      <div id="todo-list"></div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <span class="pill pill-blue">表单事件</span>
      <h3 style="margin-top:10px">4. 表单提交、group 单选与 classList</h3>
      <form id="profile-form">
        <div style="margin-bottom:10px">
          <label class="lbl" for="username-input">昵称 (key="username")</label>
          <input id="username-input" type="text" key="username" name="username" value="GURT 探险家">
        </div>
        <div style="margin-bottom:10px;font-size:14px">
          <span class="lbl" style="display:inline;margin-right:10px">主题色 (group="color"):</span>
          <label style="margin-right:12px"><input type="radio" group="color" value="blue" checked="true"> 蓝色</label>
          <label style="margin-right:12px"><input type="radio" group="color" value="purple"> 紫色</label>
          <label><input type="radio" group="color" value="emerald"> 绿色</label>
        </div>
        <div style="display:flex;gap:14px;align-items:center;margin-bottom:12px;font-size:14px">
          <label><input type="checkbox" key="subscribe" name="subscribe" checked="true"> 订阅更新</label>
          <select key="role" name="role" style="padding:5px 10px">
            <option value="developer" selected="true">开发者</option>
            <option value="designer">设计师</option>
            <option value="student">学生</option>
          </select>
        </div>
        <button id="btn-submit-form" type="submit" class="btn btn-primary">提交表单（Lua 拦截）</button>
      </form>
      <div id="form-result" style="margin-top:12px;padding:10px 12px;border-radius:8px;background:#f8fafc;font-size:13px;color:#334155">尚未提交</div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <span class="pill pill-blue">Canvas 2D</span>
      <h3 style="margin-top:10px">5. Canvas 绘图与鼠标坐标</h3>
      <p class="muted">点击画布任意位置绘制彩色圆点。</p>
      <canvas id="demo-canvas" width="380" height="210" style="width:100%;max-width:380px;height:210px;border:1px solid #e2e8f0;border-radius:10px;background:#ffffff;cursor:crosshair"></canvas>
      <div id="canvas-info" class="muted" style="margin-top:6px">点击画布试试</div>
    </div>

    <div class="card" style="margin-bottom:18px">
      <span class="pill pill-blue">Tween + 原子 CSS</span>
      <h3 style="margin-top:10px">6. Tween 动画与工具类切换</h3>
      <div style="height:86px;position:relative;margin:10px 0">
        <div id="tween-box" style="width:56px;height:56px;background-color:#2563eb;border-radius:12px"></div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <button id="btn-tween" class="btn btn-primary" type="button">播放 Tween</button>
        <button id="btn-hover-style" class="btn btn-ghost" type="button">切换原子类 (bg-purple-600)</button>
      </div>
      <div style="font-size:14px;margin-bottom:6px"><b>Regex 邮箱校验</b></div>
      <div style="display:flex;gap:8px">
        <input id="email-input" type="text" value="hello@gurted.web">
        <button id="btn-regex" class="btn" type="button">校验</button>
      </div>
      <div id="regex-result" class="muted" style="margin-top:8px"></div>
    </div>
  </div>

  <div class="card">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
      <h3 style="margin:0">扩展标签展示：&lt;separator&gt;、&lt;ol type="zero-lead"&gt; 与外链 Lua 脚本</h3>
      <span id="ext-lua-badge" class="pill pill-gray">外链脚本未执行</span>
    </div>
    <separator>
    <ol type="zero-lead">
      <li>所有 <span class="code-inline">style="..."</span> 原子工具类已编译进 CSS，支持 <span class="code-inline">hover:bg-blue-600</span> 等伪类。</li>
      <li>外部样式表通过 <span class="code-inline">&lt;style src="/styles.css"&gt;</span> 由 GURT 协议异步拉取并转译。</li>
      <li>下方徽标由外部脚本 <span class="code-inline">&lt;script src="/external.lua"&gt;</span> 设置文本，验证外链 Lua 加载。</li>
    </ol>
  </div>`;

  const scripts = `<script src="/external.lua"></script>
<script>
gurt.select('#lua-status').text = 'LUA_OK'
trace.log('Lua 实验室启动成功, href = ' .. gurt.location.href)

-- 1. Counter + Crumbs
local saved = tonumber(gurt.crumbs.get('lua_demo_count') or '0') or 0
local countEl = gurt.select('#count-val')
local function renderCount()
  countEl.text = tostring(saved)
  gurt.crumbs.set({ name = 'lua_demo_count', value = tostring(saved), lifetime = -1 })
end
renderCount()
gurt.select('#btn-inc'):on('click', function() saved = saved + 1; renderCount() end)
gurt.select('#btn-dec'):on('click', function() saved = saved - 1; renderCount() end)
gurt.select('#btn-reset'):on('click', function() saved = 0; renderCount() end)
gurt.select('#win-size').text = tostring(gurt.width()) .. ' × ' .. tostring(gurt.height())
if gurt.location.query.has('from') then
  gurt.select('#query-info').text = 'from=' .. tostring(gurt.location.query.get('from'))
end

-- Download helper
gurt.select('#btn-download'):on('click', function()
  gurt.download('/download/sample.txt', 'gurt-sample.txt')
end)

-- 2. fetch coroutine
local fetchOut = gurt.select('#fetch-out')
gurt.select('#btn-fetch-time'):on('click', function()
  fetchOut.text = '请求中…'
  local res = fetch('/api/time')
  if res:ok() then
    local data = res:json()
    fetchOut.text = 'status: ' .. tostring(res.status) .. '\\n' .. JSON.stringify(data)
  else
    fetchOut.text = '请求失败: ' .. tostring(res.statusText)
  end
end)
gurt.select('#btn-fetch-echo'):on('click', function()
  fetchOut.text = 'POST 请求中…'
  local res = fetch('/api/echo', { method = 'POST', headers = { ['content-type'] = 'text/plain' }, body = 'Hello from Lua 协程! 时间=' .. tostring(Time.now()) })
  fetchOut.text = 'status: ' .. tostring(res.status) .. '\\n' .. res:text()
end)
gurt.select('#btn-fetch-fail'):on('click', function()
  local res = fetch('/api/not-found')
  fetchOut.text = 'HTTP ' .. tostring(res.status) .. ' (' .. tostring(res.statusText) .. ')\\n' .. res:text()
end)

-- 3. Dynamic list
local todoList = gurt.select('#todo-list')
local todoInput = gurt.select('#todo-input')
local function addTodo(text)
  if text == nil or text == '' then return end
  local row = gurt.create('div', { class = 'todo-row' })
  local label = gurt.create('span', { text = text })
  local del = gurt.create('button', { text = '删除', type = 'button', class = 'btn btn-ghost' })
  del:setAttribute('style', 'padding:3px 10px;font-size:12px')
  del:on('click', function() row:remove() end)
  row:append(label)
  row:append(del)
  todoList:append(row)
end
addTodo('学习 GURT 协议握手流程')
addTodo('体验原子 CSS 与 Lua DOM API')
gurt.select('#btn-add-todo'):on('click', function()
  local v = todoInput.value
  if v == nil or v == '' then v = '新的待办事项' end
  addTodo(tostring(v))
  todoInput.value = ''
end)

-- 4. Form submit
local formResult = gurt.select('#form-result')
gurt.select('#profile-form'):on('submit', function(e)
  local d = e.data or {}
  local colors = { blue = '#2563eb', purple = '#9333ea', emerald = '#10b981' }
  local bg = colors[d.color] or '#2563eb'
  formResult:setAttribute('style', 'margin-top:12px;padding:12px;border-radius:8px;color:#ffffff;font-size:13px;background-color:' .. bg)
  formResult.text = '你好, ' .. tostring(d.username) .. '! 角色: ' .. tostring(d.role) .. ', 订阅: ' .. tostring(d.subscribe)
  trace.log('表单提交数据: ' .. JSON.stringify(d))
end)

-- 5. Canvas
local canvas = gurt.select('#demo-canvas')
local ctx = canvas:withContext('2d')
local palette = { '#3b82f6', '#8b5cf6', '#ec4899', '#10b981', '#f59e0b', '#06b6d4' }
if ctx then
  local slices = { 40, 30, 20, 10 }
  local colors = { 'blue-500', 'purple-500', 'pink-500', 'amber-400' }
  local start = -math.pi / 2
  local total = 100
  for i = 1, #slices do
    local angle = (slices[i] / total) * math.pi * 2
    ctx:setFillStyle(colors[i])
    ctx:beginPath()
    ctx:moveTo(95, 105)
    ctx:arc(95, 105, 78, start, start + angle)
    ctx:closePath()
    ctx:fill()
    start = start + angle
  end
  ctx:setFont('14px sans-serif')
  ctx:drawText(195, 50, 'Canvas 2D 饼图', '#0f172a')
  ctx:drawCircle(200, 105, 44, '#fbbf24')
  ctx:drawCircle(186, 96, 5, '#1f2937')
  ctx:drawCircle(214, 96, 5, '#1f2937')
  ctx:setStrokeStyle('#1f2937')
  ctx:setLineWidth(3)
  ctx:beginPath()
  ctx:arc(200, 108, 22, 0.2, math.pi - 0.2)
  ctx:stroke()
  local clicks = 0
  canvas:on('click', function(ev)
    clicks = clicks + 1
    local c = palette[((clicks - 1) % #palette) + 1]
    ctx:drawCircle(ev.x, ev.y, 14, c)
    gurt.select('#canvas-info').text = '点击坐标: (' .. string.format('%.0f', ev.x) .. ', ' .. string.format('%.0f', ev.y) .. ')'
  end)
end

-- 6. Tween + classList + Regex
local tweenState = 0
gurt.select('#btn-tween'):on('click', function()
  tweenState = tweenState + 1
  local targetX = (tweenState % 2 == 1) and 200 or 0
  gurt.select('#tween-box'):createTween():to('x', targetX):to('rotation', tweenState * 180):to('backgroundColor', (tweenState % 2 == 1) and '#9333ea' or '#2563eb'):duration(1.1):transition('quad'):easing('inout'):play()
end)
gurt.select('#btn-hover-style'):on('click', function()
  local box = gurt.select('#tween-box')
  box.classList:toggle('rounded-full')
  box.classList:toggle('rounded-lg')
end)
gurt.select('#btn-regex'):on('click', function()
  local email = tostring(gurt.select('#email-input').value or '')
  local re = Regex.new('^[%w%.%-_]+@[%w%-]+%.[%a]+$')
  local ok = re:test(email)
  local out = gurt.select('#regex-result')
  out.text = ok and ('✔ ' .. email .. ' 是有效的邮箱地址') or ('✘ ' .. email .. ' 不是有效的邮箱地址')
  trace.log('Regex test: ' .. email .. ' -> ' .. tostring(ok))
end)
</script>`;

  return pageShell({ title: 'Lua 实验室 — GURT Lua 与原子 CSS 演示', active: 'lua', body, scripts });
}

const EXTERNAL_LUA = `
local badge = gurt.select('#ext-lua-badge')
if badge then
  badge.text = '外链 Lua 已执行 ✔'
  badge:setAttribute('style', 'display:inline-flex;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600;background:#ecfdf5;color:#047857')
end
trace.log('外部 Lua 脚本 external.lua 已通过 GURT 加载执行')
`;

function buildDocsPage(section) {
  const pages = {
    '/': {
      key: 'guide', title: 'GURT 协议与开发指南', heading: 'GURT 网络开发指南',
      html: `<p style="font-size:16px;color:#475569">GURT（Get Universal Resource Transfer）是一种基于 TCP 握手升级与强制 TLS 1.3 的加密文档传输协议。Flumi Plus 内置完整的 GURT 协议栈、GURT 加密 DNS、原子 CSS 转译器与 Lua 运行时。</p>
      <div class="grid-3" style="margin-top:22px">
        <a class="card" href="gurt://gurted.web/html" style="text-decoration:none;color:inherit"><h3>HTML 扩展标签</h3><p class="muted">icon、font、separator、group、style 属性与标准 HTML 的结合方式。</p></a>
        <a class="card" href="gurt://gurted.web/css" style="text-decoration:none;color:inherit"><h3>原子 CSS 速查</h3><p class="muted">间距、尺寸、颜色、Flexbox、Grid 与 hover/active 伪类工具。</p></a>
        <a class="card" href="gurt://gurted.web/lua" style="text-decoration:none;color:inherit"><h3>Lua API 参考</h3><p class="muted">gurt 对象、元素属性与方法、事件、fetch、Time、Crumbs、Tween。</p></a>
        <a class="card" href="gurt://gurted.web/protocol" style="text-decoration:none;color:inherit"><h3>底层协议与证书</h3><p class="muted">HANDSHAKE → 101 → TLS 1.3 ALPN GURT/1.0，GurtCA / ArsonCA 与本地 CA。</p></a>
        <a class="card" href="gurt://lua.web" style="text-decoration:none;color:inherit"><h3>在线交互演示</h3><p class="muted">前往 Lua 实验室亲手体验所有运行时 API。</p></a>
        <a class="card" href="https://github.com/outpoot/gurted" style="text-decoration:none;color:inherit"><h3>官方源码仓库</h3><p class="muted">github.com/outpoot/gurted（http/https 链接由 Chrome 网络栈处理）。</p></a>
      </div>
      <div class="card" style="margin-top:20px">
        <h3>当前网络与解析模式</h3>
        <p style="font-size:14px;color:#334155">Flumi Plus 默认启用<b>内置本地 GURT DNS 解析器</b>（127.0.0.1:14878）。内置演示域名直接本地解析；其他域名通过加密的 GURT <span class="code-inline">POST /resolve-full</span> 接口向上游 DNS（默认 135.125.163.131:4878）转发查询，支持 HTTP CONNECT 与 SOCKS5 代理。</p>
        <p class="muted">提示：可在 <a href="flumi://settings">flumi://settings</a> 切换为官方公共 DNS 或自定义 DNS，也可在 <a href="flumi://dns">DNS 控制台</a> 为任意域名添加本地 A / CNAME 记录，或直接输入 <span class="code-inline">gurt://IP:端口</span> 访问。</p>
      </div>`
    },
    '/html': {
      key: 'html', title: 'GURT HTML 标签参考', heading: 'GURT HTML 与扩展标签',
      html: `<h3>1. &lt;icon src="..."&gt;</h3>
      <p>设置页面 favicon，等价于 <span class="code-inline">&lt;link rel="icon"&gt;</span>。本页顶部已使用 <span class="code-inline">&lt;icon src="/icon.png"&gt;</span>。</p>
      <h3>2. &lt;style src="..."&gt; 外链样式</h3>
      <p>支持从 GURT 服务器拉取外部样式表并内联编译。例如本页加载了 <span class="code-inline">&lt;style src="/styles.css"&gt;</span>。</p>
      <h3>3. &lt;separator&gt; 分隔线</h3>
      <p>水平分隔线 <span class="code-inline">&lt;separator&gt;</span>：</p>
      <separator>
      <p>垂直分隔线 <span class="code-inline">&lt;separator direction="vertical"&gt;</span>：<span>左侧文字</span> <separator direction="vertical"> <span>右侧文字</span></p>
      <h3>4. input group 属性</h3>
      <div class="card"><label><input type="radio" group="fruit" value="apple" checked="true"> 苹果</label> <label><input type="radio" group="fruit" value="banana"> 香蕉</label> <span class="muted">（group 自动转为 name，保证单选互斥）</span></div>
      <h3>5. ol type 列表样式</h3>
      <div class="grid-2">
        <div><b>zero-lead（前导零）</b><ol type="zero-lead"><li>Alpha</li><li>Beta</li><li>Gamma</li></ol></div>
        <div><b>lower-alpha</b><ol type="lower-alpha"><li>Alpha</li><li>Beta</li><li>Gamma</li></ol></div>
      </div>
      <h3>6. style 属性内写工具类</h3>
      <div style="background-color:#1e293b;color:white;padding:18px;border-radius:10px">这是一个深色卡片：style="background-color:#1e293b color:#ffffff p-4 rounded-[10px]"</div>`
    },
    '/css': {
      key: 'css', title: 'GURT 原子 CSS 工具类速查', heading: 'GURT 原子 CSS 工具类',
      html: `<p>GURT 元素通过 <span class="code-inline">style="..."</span> 组合工具类（utility classes）。Flumi Plus 将它们编译为真实 CSS 类并合并到元素的 <span class="code-inline">class</span> 中，因此支持伪类与 Lua <span class="code-inline">classList</span> 动态操作。</p>
      <h3>实时示例</h3>
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:20px">
        <div style="background-color:#3b82f6;color:#ffffff;padding:10px 16px;border-radius:8px;font-weight:600">bg-blue-500</div>
        <div style="background-color:#10b981;color:#ffffff;padding:12px 20px;border-radius:999px">rounded-full</div>
        <div style="background-color:#f59e0b;color:#1f2937;padding:10px 16px;font-size:20px;font-weight:700">text-xl</div>
        <div style="background-color:#1f2937;color:#f9fafb;padding:12px 16px;border:2px solid #ef4444">border-2</div>
        <button type="button" style="background-color:#2563eb;color:#ffffff;padding:10px 18px;border-radius:8px" class="hover:bg-purple-600">hover:bg-purple-600（悬停试试）</button>
      </div>
      <h3>常用工具类表</h3>
      <table>
        <tr><th>类别</th><th>示例 token</th><th>生成的 CSS 效果</th></tr>
        <tr><td>布局</td><td><code>flex</code>, <code>grid</code>, <code>block</code>, <code>hidden</code></td><td>display 模式</td></tr>
        <tr><td>方向与对齐</td><td><code>flex-col</code>, <code>items-center</code>, <code>justify-between</code></td><td>flex-direction / align-items / justify-content</td></tr>
        <tr><td>间距</td><td><code>p-4</code> (16px), <code>px-6</code>, <code>mt-2</code>, <code>gap-3</code></td><td>1 单位 = 4px，支持任意值 <code>p-[13px]</code></td></tr>
        <tr><td>尺寸</td><td><code>w-full</code>, <code>w-1/2</code>, <code>h-24</code>, <code>w-[320px]</code></td><td>width / height</td></tr>
        <tr><td>颜色</td><td><code>bg-red-500</code>, <code>text-slate-700</code>, <code>bg-[#ff6600]</code></td><td>完整 Tailwind 色板 + 十六进制/rgb</td></tr>
        <tr><td>字体与排版</td><td><code>text-xl</code>, <code>font-bold</code>, <code>text-center</code></td><td>字号、字重、对齐</td></tr>
        <tr><td>圆角与边框</td><td><code>rounded-lg</code>, <code>rounded-full</code>, <code>border</code></td><td>border-radius / border</td></tr>
        <tr><td>伪类</td><td><code>hover:bg-blue-600</code>, <code>active:scale-95</code></td><td>悬停/按下状态样式</td></tr>
        <tr><td>自定义 CSS 属性</td><td><code>background-color:#0f172a</code></td><td>标准 CSS 属性与工具类混写</td></tr>
      </table>`
    },
    '/lua': {
      key: 'lua-doc', title: 'GURT Lua API 参考', heading: 'GURT Lua API 参考',
      html: `<p>GURT 页面中的 <span class="code-inline">&lt;script&gt;</span> 默认运行 Lua 代码。Flumi Plus 使用 Fengari（Lua 5.3 VM）执行，并通过沙箱桥接真实 DOM。</p>
      <h3>DOM 查询与创建</h3>
      <pre><code>local el = gurt.select('#title')
el.text = '你好 GURT！'
el:setAttribute('class', 'text-xl font-bold')
el.classList:add('bg-blue-500')
el:on('click', function(ev)
  trace.log('点击了元素, x=' .. ev.x .. ', y=' .. ev.y)
end)

local list = gurt.select('ul')
local item = gurt.create('li', { text = '新列表项', style = 'p-2 text-blue-600' })
list:append(item)</code></pre>
      <h3>异步 fetch（协程无回调）</h3>
      <pre><code>local res = fetch('https://api.example.com/data', { method = 'GET' })
if res:ok() then
  local data = res:json()
  trace.log(JSON.stringify(data))
end</code></pre>
      <h3>Crumbs 持久化存储</h3>
      <pre><code>gurt.crumbs.set({ name = 'username', value = 'Alice', lifetime = 3600 })
local name = gurt.crumbs.get('username')
trace.log(name) -- "Alice"</code></pre>
      <h3>Tween 动画与 Canvas</h3>
      <pre><code>box:createTween():to('x', 100):to('opacity', 0.5):duration(0.8):transition('quad'):play()
local ctx = canvas:withContext('2d')
ctx:fillRect(10, 10, 80, 40, 'blue-500')
ctx:drawCircle(120, 30, 20, 'red-500')</code></pre>
      <p><a class="btn btn-primary" href="gurt://lua.web">打开 Lua 实验室亲手运行 →</a></p>`
    },
    '/protocol': {
      key: 'protocol', title: 'GURT 网络协议与 DNS 解析', heading: 'GURT 底层协议规范',
      html: `<h3>连接建立流程</h3>
      <ol type="zero-lead">
        <li><b>DNS 解析</b>：GURT 不使用传统 UDP DNS 解析 <span class="code-inline">.web</span> 域名，而是向 GURT DNS 服务器（默认端口 <span class="code-inline">4878</span>）通过 <span class="code-inline">POST /resolve-full</span> 发起加密查询。</li>
        <li><b>TCP 连接</b>：连接目标服务器 TCP 端口（默认 <span class="code-inline">4878</span>）。</li>
        <li><b>明文协议握手</b>：客户端发送 <span class="code-inline">HANDSHAKE / GURT/1.0</span>，服务端返回 <span class="code-inline">101 SWITCHING_PROTOCOLS</span>。</li>
        <li><b>强制 TLS 1.3 升级</b>：在同一 TCP 连接上立即开始 TLS 1.3 握手，ALPN 协议标识为 <span class="code-inline">GURT/1.0</span>。</li>
        <li><b>GURT 报文</b>：在加密通道内传输 HTTP 风格文本头（<span class="code-inline">METHOD /path GURT/1.0</span>，头字段小写，CRLF 分隔，支持 keep-alive 与 content-length / chunked）。</li>
      </ol>
      <h3>证书信任体系</h3>
      <p>Flumi Plus 信任以下根证书颁发机构：</p>
      <ul>
        <li>操作系统 / Chromium 系统根证书库</li>
        <li><b>GurtCA</b>（官方 GURT 网络 CA，<span class="code-inline">gurted-ca.crt</span>）</li>
        <li><b>ArsonCA</b>（社区 GURT CA，<span class="code-inline">arson-ca.crt</span>）</li>
        <li><b>Flumi Plus Local Dev CA</b>（仅用于本机 127.0.0.1 本地服务器，证书包含 <span class="code-inline">*.web</span> 与 <span class="code-inline">localhost</span> SAN）</li>
        <li>用户在设置中导入的自定义根 CA</li>
      </ul>
      <p>若遇到自签名证书错误（<span class="code-inline">ERR_CERT_AUTHORITY_INVALID</span>），Chrome 风格的错误页会提供“高级 → 仍然继续前往（不安全）”按钮，仅对当前域名临时放行。</p>
      <h3>打开网络面板观察真实流量</h3>
      <p>按 <b>F12</b> 打开 Flumi DevTools，切换到 <b>Network</b> 标签，然后刷新本页或点击其他链接，即可查看 GURT 请求的状态码、TLS 信息、远端地址与耗时。</p>`
    }
  };
  const p = pages[section] || pages['/'];
  const body = `
    <div class="muted" style="margin-bottom:12px"><a href="gurt://gurted.web">开发指南</a> / ${escapeHtml(p.title)}</div>
    <h1 style="font-size:34px;margin-bottom:14px">${escapeHtml(p.heading)}</h1>
    ${p.html}`;
  return pageShell({ title: p.title + ' — Flumi Plus', active: p.key, body });
}

function buildDnsWebPage(store, dnsInfo) {
  const records = store.getLocalDnsRecords();
  const keys = Object.keys(records);
  const body = `
    <h1 style="font-size:34px;margin-bottom:10px">GURT DNS 服务状态</h1>
    <p class="muted" style="font-size:15px;margin-bottom:22px">此页面通过 GURT 协议（gurt://dns.web）提供，展示当前浏览器的 GURT 域名解析状态。</p>
    <div class="grid-2">
      <div class="card">
        <h3>本地解析器</h3>
        <div class="kv" style="margin-top:12px">
          <div>工作模式</div><div>${escapeHtml(dnsInfo.modeLabel || dnsInfo.mode || 'local')}</div>
          <div>当前上游/本地地址</div><div>${escapeHtml(dnsInfo.effectiveServer || '-')}</div>
          <div>内置本地 DNS 服务器</div><div>127.0.0.1:${escapeHtml(String(dnsInfo.localPort || 14878))} (${dnsInfo.localRunning ? '运行中' : '未启用'})</div>
          <div>已缓存条目数</div><div>${escapeHtml(String(dnsInfo.cacheSize || 0))}</div>
        </div>
      </div>
      <div class="card">
        <h3>本地 GURT 演示服务器</h3>
        <p class="muted">当前正在为你服务的本地 GURT 服务器监听在 127.0.0.1，支持任意指向 127.0.0.1 的自定义域名。</p>
        <p style="font-size:14px">当前请求 Host: <span class="code-inline">dns.web</span></p>
        <a class="btn btn-primary" href="flumi://dns">打开完整 DNS 控制台</a>
        <a class="btn btn-ghost" href="flumi://settings" style="margin-left:8px">网络设置</a>
      </div>
    </div>
    <div class="card" style="margin-top:18px">
      <h3>本地域名解析记录（${keys.length} 条）</h3>
      <table style="width:100%;margin-top:10px">
        <tr><th style="width:45%">域名</th><th>解析值（IP / CNAME 目标）</th></tr>
        ${keys.map(k => `<tr><td><a href="gurt://${escapeAttr(k.replace(/^\*\./, 'demo.'))}">${escapeHtml(k)}</a></td><td><code>${escapeHtml(String(records[k]))}</code></td></tr>`).join('')}
      </table>
    </div>`;
  return pageShell({ title: 'GURT DNS 状态', active: 'dns', body });
}

function createLocalDevServer(options = {}) {
  const certificateStore = options.certificateStore;
  const store = options.store;
  const getUpstreamStatus = options.getUpstreamStatus || (() => ({ ok: null, checkedAt: 0 }));
  const getDnsInfo = options.getDnsInfo || (() => ({}));

  const creds = certificateStore.loadDevServerCredentials();
  // SNI-based certificate selection: flumiplus.com gets its dedicated cert (SAN flumiplus.com, *.flumiplus.com),
  // while *.web / localhost keep the existing local dev certificate.
  const defaultSecureCtx = tls.createSecureContext({ key: creds.key, cert: creds.cert, minVersion: 'TLSv1.3', maxVersion: 'TLSv1.3', ALPNProtocols: [GURT_ALPN] });
  let siteSecureCtx = defaultSecureCtx;
  try {
    const siteCreds = loadSiteCredentials();
    siteSecureCtx = tls.createSecureContext({ key: siteCreds.key, cert: siteCreds.cert, minVersion: 'TLSv1.3', maxVersion: 'TLSv1.3', ALPNProtocols: [GURT_ALPN] });
  } catch (_) {}
  const server = new GurtServer({
    key: creds.key, cert: creds.cert, allowFallbackPort: true,
    SNICallback: (servername, cb) => {
      const sn = String(servername || '').toLowerCase();
      if (isSiteHost(sn)) cb(null, siteSecureCtx);
      else cb(null, defaultSecureCtx);
    }
  });
  // Route official website hosts before any demo virtual-host routes
  server.use(createGurtSiteMiddleware());
  let running = false;

  const readAsset = (name) => {
    try { return fs.readFileSync(assetPath(name)); } catch { return Buffer.alloc(0); }
  };

  // Common static & API routes for all virtual hosts
  server.get(['/icon.png', '/favicon.ico', '/logo.png'], (req, res) => {
    res.status(200).header('content-type', 'image/png').header('cache-control', 'public, max-age=3600').send(readAsset('logo.png'));
  });
  server.get('/logo-small.png', (req, res) => {
    res.status(200).header('content-type', 'image/png').header('cache-control', 'public, max-age=3600').send(readAsset('logo-small.png'));
  });
  server.get('/styles.css', (req, res) => {
    res.status(200).type('text/css; charset=utf-8').header('cache-control', 'no-cache').send(EXTERNAL_CSS);
  });
  server.get(['/external.lua', '/app.lua'], (req, res) => {
    res.status(200).type('text/x-lua; charset=utf-8').header('cache-control', 'no-cache').send(EXTERNAL_LUA);
  });
  server.get('/download/sample.txt', (req, res) => {
    const text = 'Hello from GURT!\r\nThis file was downloaded from a gurt:// server via Flumi Plus.\r\nProtocol: GURT/1.0 over TLS 1.3 (ALPN GURT/1.0)\r\n';
    res.status(200).header('content-type', 'application/octet-stream')
      .header('content-disposition', 'attachment; filename="gurt-sample.txt"')
      .send(text);
  });
  server.route(['GET', 'POST'], '/api/time', (req, res) => {
    const now = new Date();
    res.status(200).json({ timestamp: Math.floor(Date.now() / 1000), iso: now.toISOString(), formatted: now.toLocaleString('zh-CN'), server: 'Flumi Plus Local GURT Server' });
  });
  server.route(['GET', 'POST', 'PUT', 'DELETE'], '/api/echo', (req, res) => {
    res.status(200).json({
      method: req.method,
      path: req.path,
      query: req.query,
      host: req.host,
      headers: req.headers,
      body: req.text(),
      tls: 'TLSv1.3 / ALPN GURT/1.0'
    });
  });
  server.route(['GET', 'POST'], '/api/status', (req, res) => {
    const up = getUpstreamStatus() || {};
    res.status(200).json({
      ok: true,
      server: 'Flumi Plus Local GURT Server',
      port: server.port,
      upstreamDns: options.getUpstreamServer ? options.getUpstreamServer() : '135.125.163.131:4878',
      upstreamReachable: !!up.ok,
      upstreamLatencyMs: up.latencyMs || null,
      indexCount: store ? store.searchIndex.length : 0
    });
  });
  server.get('/api/search', (req, res) => {
    const q = String(req.query.q || '');
    res.status(200).json({ query: q, results: store ? store.searchIndexQuery(q) : [] });
  });
  server.get('/api/not-found', (req, res) => {
    res.status(404).json({ error: 'Not Found', message: '这是故意返回的 404 测试响应' });
  });
  server.route(['GET', 'POST'], '/form-echo', (req, res) => {
    const fields = {};
    if (req.method === 'POST') {
      for (const [k, v] of new URLSearchParams(req.text()).entries()) fields[k] = v;
    } else Object.assign(fields, req.query);
    const rows = Object.entries(fields).map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(Array.isArray(v) ? v.join(', ') : v)}</td></tr>`).join('');
    res.html(pageShell({
      title: '表单回显 — GURT',
      body: `<h1 style="font-size:30px">表单 ${req.method} 回显</h1>
        <div class="card"><p>以下数据通过 GURT 协议 ${req.method} 请求发送到服务器：</p>
        <table style="width:100%"><tr><th>字段</th><th>值</th></tr>${rows || '<tr><td colspan="2">无字段</td></tr>'}</table>
        <a class="btn btn-primary" href="gurt://lua.web">去 Lua 实验室</a> <a class="btn btn-ghost" href="gurt://search.web">去 Ringle 搜索</a></div>`
    }));
  });

  // Main host router
  server.route('*', '*', async (req, res, next) => {
    // Already handled by specific routes? Middleware order runs in registration order, so only unmatched paths reach here.
    const host = (req.host || '').toLowerCase();
    const p = req.path;

    if (host === 'search.web' || host === 'ringle.web') {
      if (p === '/' || p === '/search') {
        return res.html(buildSearchPage(store, req.query.q || '', null));
      }
      return res.status(404).html(pageShell({ title: '404 - Ringle', body: `<h1>404 NOT_FOUND</h1><p>页面不存在。</p><a href="/">返回 Ringle 首页</a>` }));
    }

    if (host === 'lua.web' || host === 'demo.web' || host === 'test.web') {
      if (p === '/' || p === '/index.html') return res.html(buildLuaLabPage());
      return res.status(404).html(pageShell({ title: '404', body: `<h1>404 NOT_FOUND</h1><p>${escapeHtml(p)} 不存在。</p><a href="/">返回实验室首页</a>` }));
    }

    if (host === 'gurted.web') {
      const key = p === '/' ? '/' : p.replace(/\/+$/, '');
      const known = ['/', '/html', '/css', '/lua', '/protocol'];
      if (known.includes(key)) return res.html(buildDocsPage(key));
      return res.status(404).html(pageShell({ title: '404 - 文档', body: `<h1>404 页面不存在</h1><p>文档路径 ${escapeHtml(p)} 不存在。</p><a class="btn btn-primary" href="/">返回指南首页</a>` }));
    }

    if (host === 'dns.web') {
      if (p === '/' || p === '/index.html') return res.html(buildDnsWebPage(store, getDnsInfo()));
      if (p === '/resolve-full' || p === '/resolve') {
        const domain = String(req.query.domain || '').trim();
        if (!domain) return res.status(400).json({ error: '缺少 domain 查询参数' });
        const records = store.getLocalDnsRecords();
        const val = records[domain.toLowerCase()];
        if (!val) return res.status(404).json({ name: domain, records: [], error: 'Not in local records' });
        const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(String(val));
        return res.status(200).json({ name: domain, tld: domain.split('.').pop(), records: [{ id: 1, type: isIp ? 'A' : 'CNAME', name: domain, value: isIp ? val : String(val).replace(/^cname:/, ''), ttl: 300 }] });
      }
    }

    if (host === 'api.web') {
      if (p === '/' || p === '/index.html') {
        return res.status(200).json({ service: 'GURT Demo API', endpoints: ['/api/time', '/api/echo', '/api/status', '/api/search?q=lua', '/api/not-found'] });
      }
    }

    // Generic landing page for direct IP access or custom local domains pointed at 127.0.0.1
    return res.html(pageShell({
      title: `本地 GURT 服务器 (${host || 'localhost'})`,
      body: `<div class="card" style="text-align:center;padding:40px">
        <img src="/logo.png" style="width:64px;height:64px;margin-bottom:12px">
        <h1 style="font-size:30px">Flumi Plus 本地 GURT 服务器</h1>
        <p class="muted" style="font-size:15px">请求成功到达本地服务器！当前请求的虚拟主机为 <b>${escapeHtml(host || '未知')}</b>，路径 <span class="code-inline">${escapeHtml(req.path)}</span>，端口 ${server.port}。</p>
        <p class="muted">如果你为这个域名添加了指向 <code>127.0.0.1</code> 的 DNS 记录，说明 GURT DNS 映射已经生效。本地服务器会为未专门配置虚拟主机的域名显示此默认页面。</p>
        <div style="display:flex;gap:10px;justify-content:center;margin-top:20px;flex-wrap:wrap">
          <a class="btn btn-primary" href="gurt://search.web">Ringle 搜索</a>
          <a class="btn btn-ghost" href="gurt://lua.web">Lua 实验室</a>
          <a class="btn btn-ghost" href="gurt://gurted.web">GURT 开发指南</a>
          <a class="btn btn-ghost" href="/api/echo">/api/echo JSON</a>
        </div>
      </div>`
    }));
    void next;
  });

  return {
    server,
    get port() { return server.port; },
    get running() { return running; },
    async start(preferredPort = 4878) {
      if (running) return { port: server.port, host: server.host };
      const p = preferredPort === undefined || preferredPort === null ? 4878 : Number(preferredPort);
      const usePort = Number.isFinite(p) && p >= 0 ? p : 4878;
      const r = await server.listen(usePort, '127.0.0.1', { allowFallbackPort: usePort !== 0 });
      running = true;
      return r;
    },
    async stop() {
      if (!running) return;
      running = false;
      await server.close();
    },
    async restart(preferredPort) {
      await this.stop();
      return this.start(preferredPort);
    }
  };
}

module.exports = { createLocalDevServer };
