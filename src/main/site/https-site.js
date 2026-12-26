'use strict';

/**
 * Standard HTTPS pages for https://flumiplus.com
 * Served with regular HTML5 + modern CSS + vanilla JS (works in Chromium and any standard browser).
 */

const { SITE_VERSION, SITE_DOMAIN, REPO_URL, RELEASE_URL, RELEASE_DL_BASE, ACTIONS_RUN_URL, RELEASE_ASSETS, FEATURES, SCREENSHOTS } = require('./data');

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function lockIcon() {
  return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="2.4" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>';
}

function protoSwitch(currentPath) {
  const suffix = currentPath === '/' ? '/' : currentPath;
  return `<div class="proto-switch" title="本站同时支持 GURT 与 HTTPS 两种协议">
    <a class="proto-tab" href="gurt://${SITE_DOMAIN}${esc(suffix)}" data-proto-link="gurt" title="切换到 GURT 加密网络打开本页"><span class="proto-dot" style="color:#34d399"></span>gurt://flumiplus.com</a>
    <a class="proto-tab active-https" href="https://${SITE_DOMAIN}${esc(suffix)}" data-proto-link="https" title="当前正在通过 HTTPS 访问"><span class="proto-dot"></span>https://flumiplus.com</a>
  </div>`;
}

function navHtml(active, currentPath) {
  const items = [
    ['home', '首页', '/'],
    ['features', '功能特性', '/features'],
    ['download', '下载', '/download'],
    ['docs', '文档', '/docs']
  ];
  return `<header class="nav"><div class="wrap nav-inner">
    <a class="brand" href="/"><img src="/logo.png" alt="Flumi Plus Logo">Flumi Plus <span class="ver-pill">v${SITE_VERSION}</span></a>
    <nav class="nav-links">${items.map(([k, label, href]) => `<a href="${href}" class="${k === active ? 'active' : ''}">${label}</a>`).join('')}</nav>
    ${protoSwitch(currentPath)}
  </div></header>`;
}

function footerHtml() {
  return `<div class="wrap"><footer class="footer">
    <div>
      <div style="font-weight:700;color:#e2e8f0;margin-bottom:4px">Flumi Plus — GURT:// Wayfinder</div>
      <div>同一网站双协议服务：<span class="inline-code">gurt://flumiplus.com</span> &amp; <span class="inline-code">https://flumiplus.com</span></div>
    </div>
    <div class="footer-links">
      <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub 仓库 ↗</a>
      <a href="${RELEASE_URL}" target="_blank" rel="noopener">Release v${SITE_VERSION} ↗</a>
      <a href="${ACTIONS_RUN_URL}" target="_blank" rel="noopener">CI 构建记录 ↗</a>
      <a href="gurt://gurted.web" target="_blank" rel="noopener">GURT 开发指南 ↗</a>
      <a href="gurt://search.web" target="_blank" rel="noopener">Ringle 搜索 ↗</a>
    </div>
  </footer></div>`;
}

function pageShell({ title, desc = '', active = '', currentPath = '/', body, extraScript = '' }) {
  return `<!DOCTYPE html>
<html lang="zh-CN" data-protocol="https">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(desc || 'Flumi Plus — 支持 gurt:// 协议的 Chrome 风格浏览器，支持 Windows、macOS、Linux。')}">
<meta name="theme-color" content="#070b16">
<title>${esc(title)}</title>
<link rel="icon" type="image/png" href="/logo.png">
<link rel="stylesheet" href="/site.css">
</head>
<body>
${navHtml(active, currentPath)}
<main>
${body}
</main>
${footerHtml()}
<div class="lightbox" id="lightbox"><button class="btn btn-ghost lightbox-close" type="button">关闭 Esc</button><img id="lightbox-img" src="/screenshots/newtab-dark.png" alt="预览大图"></div>
<div class="toast" id="toast" role="status">已复制</div>
<script src="/site.js"></script>
${extraScript ? `<script>${extraScript}</script>` : ''}
</body>
</html>`;
}

function featureCardsHtml() {
  const icons = {
    chrome: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M12 3a9 9 0 017.8 4.5H12M3.5 8h8.5M12 20.5l4-7"/></svg>',
    gurt: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>',
    lua: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 4h10l-4 6 4 4H7l4-4-4-6z"/><circle cx="17.5" cy="16.5" r="2.5"/></svg>',
    dns: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 010 18M12 3a15 15 0 000 18"/></svg>',
    devtools: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16"/></svg>',
    cross: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>'
  };
  return FEATURES.map(f => `<div class="card">
    <div class="card-icon">${icons[f.key] || icons.chrome}</div>
    <div class="card-tag">${esc(f.tag)}</div>
    <h3>${esc(f.title)}</h3>
    <p>${esc(f.desc)}</p>
  </div>`).join('');
}

function previewMockHtml(initialUrlLabel) {
  return `<div>
    <div class="browser-mock">
      <div class="mock-top">
        <div class="mock-lights">
          <span class="mock-light" style="background:#ff5f57"></span>
          <span class="mock-light" style="background:#febc2e"></span>
          <span class="mock-light" style="background:#28c840"></span>
        </div>
        <div class="mock-tabs">
          <div class="mock-tab active"><img src="/logo-small.png" alt=""><span id="mock-tab-title">Flumi Plus 新标签页</span></div>
          <div class="mock-tab" style="opacity:.55">Lua 实验室</div>
        </div>
      </div>
      <div class="mock-omni-row">
        <span style="display:inline-flex">${lockIcon()}</span>
        <div class="mock-omni"><span class="scheme" id="mock-omni-text">${initialUrlLabel || 'https://flumiplus.com'}</span></div>
      </div>
      <div class="mock-shot-wrap"><img id="mock-shot" src="/screenshots/newtab-dark.png" alt="Flumi Plus 界面预览"></div>
    </div>
    <div class="preview-switch">
      <button class="preview-chip active" type="button" data-preview="newtab">深色新标签页</button>
      <button class="preview-chip" type="button" data-preview="lua">Lua 实验室</button>
      <button class="preview-chip" type="button" data-preview="net">Network 抓包</button>
      <button class="preview-chip" type="button" data-preview="sec">Security 证书</button>
      <button class="preview-chip" type="button" data-preview="dns">DNS 控制台</button>
    </div>
  </div>`;
}

function liveConnectionCardHtml() {
  return `<section class="section" style="padding-top:10px">
    <div class="conn-panel">
      <div class="conn-left">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
          <span class="badge-live"><span class="proto-dot"></span> 连接已加密</span>
          <span style="font-family:ui-monospace,Consolas,monospace;font-size:12.5px;color:#7dd3fc">https://flumiplus.com</span>
        </div>
        <h3 style="margin:0 0 8px;font-size:24px;color:#fff">此刻你正通过 HTTPS 访问本站</h3>
        <p style="margin:0;color:var(--muted);font-size:14px">地址栏保持标准 <span class="inline-code">https://</span> 与锁形图标，所有 CSS、JavaScript 与 <span class="inline-code">fetch()</span> 请求均走真实本机回环 TLS 1.3 通道，证书链与域名严格校验通过。</p>
        <dl class="kv-grid" id="conn-tls-live">
          <dt>TLS 版本</dt><dd id="conn-tls-ver">TLS 1.3 · 已验证证书</dd>
          <dt>加密套件</dt><dd id="conn-cipher">TLS_AES_256_GCM_SHA384（加载中…）</dd>
          <dt>ALPN</dt><dd id="conn-alpn">http/1.1</dd>
          <dt>证书颁发给</dt><dd>CN=flumiplus.com · SAN *.flumiplus.com</dd>
        </dl>
      </div>
      <div class="conn-right">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap">
          <b style="font-size:14px;color:#e2e8f0">实时 API 测试</b>
          <button class="btn btn-ghost btn-sm" type="button" id="btn-live-api">fetch('/api/time')</button>
        </div>
        <pre class="code-block" id="live-api-out" style="margin:0;min-height:150px;font-size:12px">点击右上角按钮，测试当前 HTTPS 页面内的 fetch 请求…</pre>
      </div>
    </div>
  </section>`;
}

function dualProtocolSectionHtml() {
  return `<section class="section">
    <div class="sec-head">
      <div class="sec-kicker">Dual Protocol</div>
      <h2 class="sec-title">一个域名，两种协议</h2>
      <p class="sec-sub">Flumi Plus 内置了对 <span class="inline-code">flumiplus.com</span> 的双协议解析支持。你可以像切换标签一样，在 GURT 加密网络与标准 HTTPS 之间无缝切换。</p>
    </div>
    <div class="grid-2">
      <div class="card" style="border-color:rgba(52,211,153,0.28)">
        <span class="card-tag" style="color:#6ee7b7;background:rgba(16,185,129,0.12)">GURT 原生协议 · 默认端口 4878</span>
        <h3 style="font-family:ui-monospace,Consolas,monospace;font-size:22px;color:#6ee7b7">gurt://flumiplus.com</h3>
        <p>通过 <b>HANDSHAKE → 101 → TLS 1.3 (ALPN GURT/1.0)</b> 传输，页面使用 GURT 原子 CSS 与 Fengari Lua 5.3 渲染交互组件，无 JavaScript 也能运行丰富逻辑。</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:20px">
          <a class="btn btn-emerald btn-sm" href="gurt://flumiplus.com/">在 GURT 中打开 ↗</a>
          <button class="btn btn-ghost btn-sm" type="button" data-copy="gurt://flumiplus.com" data-copy-label="GURT 地址">复制地址</button>
        </div>
      </div>
      <div class="card" style="border-color:rgba(56,189,248,0.4)">
        <span class="card-tag">标准 HTTPS · TLS 1.3</span>
        <h3 style="font-family:ui-monospace,Consolas,monospace;font-size:22px;color:#7dd3fc">https://flumiplus.com</h3>
        <p>标准 HTML5 + 现代 CSS + 原生 JavaScript，遵循互联网通用 HTTPS 规范。部署到公网服务器并签发 CA 证书后，任何主流浏览器都能直接访问。</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:20px">
          <a class="btn btn-primary btn-sm" href="https://flumiplus.com/">刷新当前 HTTPS 页</a>
          <button class="btn btn-ghost btn-sm" type="button" data-copy="https://flumiplus.com" data-copy-label="HTTPS 地址">复制地址</button>
        </div>
      </div>
    </div>
  </section>`;
}

function downloadPanelsHtml() {
  const metas = [
    { os: 'windows', label: 'Windows', note: 'Windows 10 / 11（x64）。推荐 NSIS 安装版；便携版免安装、不写注册表。首次运行若出现 SmartScreen 提示，点击“更多信息”→“仍要运行”。' },
    { os: 'mac', label: 'macOS', note: 'Apple M1/M2/M3/M4 芯片请选择 arm64（M 系列），Intel 芯片选择 x64。安装包未做 Apple 开发者公证，首次请右键 → 打开，或执行 xattr 命令。' },
    { os: 'linux', label: 'Linux', note: 'AppImage 通用于各大发行版（下载后 chmod +x 即可运行）；Debian / Ubuntu 推荐 .deb 包；tar.gz 保留完整权限可直接解压使用。' }
  ];
  return `<div class="os-tabs" role="tablist">
    ${metas.map(m => `<button class="os-tab" type="button" role="tab" data-os="${m.os}">${m.label}</button>`).join('')}
  </div>
  ${metas.map(m => `<div class="os-panel" data-os-panel="${m.os}">
    <div class="os-note">${m.note}</div>
    <div class="grid-3">
      ${RELEASE_ASSETS.filter(a => a.os === m.os).map(a => `<div class="pkg-card ${a.recommended ? 'rec' : ''}">
        <div class="pkg-head">
          <h3 class="pkg-name">${esc(a.name)}</h3>
          ${a.recommended ? '<span class="card-tag" style="margin:0">推荐</span>' : ''}
        </div>
        <div class="pkg-file">${esc(a.file)}</div>
        <div class="pkg-desc">${esc(a.desc)}</div>
        <div class="pkg-meta"><span>${esc(a.arch)} · ${esc(a.size)}</span><span>SHA-256 可校验</span></div>
        <a class="btn ${a.recommended ? 'btn-primary' : 'btn-ghost'} btn-sm" style="width:100%;margin-top:4px" href="${esc(a.url)}" target="_blank" rel="noopener" data-pkg-id="${esc(a.id)}">下载 ${esc(a.format)} ↗</a>
      </div>`).join('')}
    </div>
  </div>`).join('')}`;
}

function downloadSectionHtml() {
  return `<section class="section" id="download">
    <div class="sec-head">
      <div class="sec-kicker">Downloads</div>
      <h2 class="sec-title">下载 Flumi Plus v${SITE_VERSION}</h2>
      <p class="sec-sub">9 个官方安装包全部由 GitHub Actions 在 Windows / macOS / Linux 原生环境中构建，点击任意安装包在新标签页从 GitHub Release 下载。</p>
    </div>
    ${downloadPanelsHtml()}
  </section>`;
}

function homePage() {
  const body = `<div class="wrap">
    <section class="hero">
      <div>
        <div class="eyebrow"><span class="eyebrow-dot"></span> v${SITE_VERSION} 正式发布 · GURT:// 加密网络浏览器</div>
        <h1 class="hero-title">Flumi Plus</h1>
        <p class="hero-subtitle">用 Chrome 的方式，打开 GURT 新世界。</p>
        <p class="hero-desc">一款专为 <code>gurt://</code> 协议打造的现代浏览器：原汁原味 Chrome 界面、完整的 GURT 协议栈与加密 DNS、内置 Lua 5.3 与原子 CSS 引擎，原生支持 Windows、macOS 与 Linux。</p>
        <div class="hero-actions">
          <a class="btn btn-primary" id="hero-download-btn" href="${RELEASE_DL_BASE}/Flumi-Plus-${SITE_VERSION}-win-x64.exe" target="_blank" rel="noopener">下载 Flumi Plus (v${SITE_VERSION})</a>
          <a class="btn btn-emerald" href="gurt://flumiplus.com/" data-gurt-switch>通过 gurt:// 打开本站 ↗</a>
          <a class="btn btn-ghost" href="#download">查看全部平台</a>
        </div>
        <div class="hero-meta">
          <span>✔ 三平台原生安装包</span>
          <span>✔ TLS 1.3 强制加密</span>
          <span>✔ 全套后端测试通过</span>
          <span>✔ 开源可审计（AGPL-3.0）</span>
        </div>
      </div>
      ${previewMockHtml('https://flumiplus.com')}
    </section>

    <div class="stats-grid">
      <div class="stat-card"><div class="stat-num">3 平台</div><div class="stat-label">Windows · macOS · Linux</div></div>
      <div class="stat-card"><div class="stat-num">9 个安装包</div><div class="stat-label">CI 原生构建 + Release 发布</div></div>
      <div class="stat-card"><div class="stat-num">GURT/1.0.0</div><div class="stat-label">HANDSHAKE → 101 → TLS 1.3</div></div>
      <div class="stat-card"><div class="stat-num">Lua 5.3</div><div class="stat-label">Fengari 沙箱 + 原子 CSS 引擎</div></div>
    </div>

    ${liveConnectionCardHtml()}
    ${dualProtocolSectionHtml()}

    <section class="section">
      <div class="sec-head">
        <div class="sec-kicker">Why Flumi Plus</div>
        <h2 class="sec-title">不仅是浏览器，更是完整的 GURT 生态</h2>
        <p class="sec-sub">从底层 socket 协议到顶层 Chrome 交互界面，全部自研实现并经过真实环境验证。</p>
      </div>
      <div class="grid-3">${featureCardsHtml()}</div>
    </section>

    ${downloadSectionHtml()}

    <section class="section">
      <div class="sec-head">
        <div class="sec-kicker">Gallery</div>
        <h2 class="sec-title">界面实拍（点击放大）</h2>
      </div>
      <div class="shot-grid">
        ${SCREENSHOTS.slice(0, 6).map(s => `<div class="shot-item" data-full="/screenshots/${esc(s.file)}">
          <img src="/screenshots/${esc(s.file)}" alt="${esc(s.title)}" loading="lazy">
          <div class="shot-cap"><div class="shot-cap-t">${esc(s.title)}</div><div class="shot-cap-d">${esc(s.desc)}</div></div>
        </div>`).join('')}
      </div>
      <div style="margin-top:18px;text-align:center"><a class="btn btn-ghost btn-sm" href="/features">查看完整功能与 9 张截图 →</a></div>
    </section>
  </div>`;
  return pageShell({ title: 'Flumi Plus 官方网站 — GURT:// 协议浏览器（Windows / macOS / Linux）', desc: 'Flumi Plus 是专为 gurt:// 协议打造的 Chrome 风格三平台浏览器，内置完整 GURT 协议栈、加密 DNS、Lua 与原子 CSS 引擎。', active: 'home', currentPath: '/', body });
}

function featuresPage() {
  const body = `<div class="wrap">
    <section class="sub-hero">
      <div class="eyebrow">Features · Chrome 体验 × GURT 灵魂</div>
      <h1>每个细节都为 GURT 网络而设计</h1>
      <p>熟悉的多标签 Chrome 体验背后，是完全自研的 GURT 网络协议栈、加密 DNS 解析器与 Lua 脚本运行时。</p>
    </section>
    <div class="grid-3" style="margin-top:28px">${featureCardsHtml()}</div>

    <section class="section">
      <div class="sec-head"><div class="sec-kicker">Deep Dive</div><h2 class="sec-title">底层协议栈架构</h2></div>
      <div class="code-wrap">
        <button class="copy-code-btn" type="button">复制</button>
        <pre class="code-block"><code>Flumi Plus 网络栈
├── Chrome Shell (HTML/CSS/JS · 标签栏 / Omnibox / 书签 / 下载气泡 / 菜单)
├── GURT Scheme Handler (ses.protocol.handle('gurt'))
│   ├── GurtClient 连接池 (keep-alive / 重试 / 代理隧道)
│   ├── 三段式建连: TCP → HANDSHAKE → 101 → TLS 1.3 (ALPN GURT/1.0)
│   ├── GurtHtmlTranspiler (HTML 标签扩展 + 原子 CSS 编译)
│   └── Fengari Lua 5.3 运行时 (gurt.* DOM API / fetch 协程 / Crumbs / Canvas)
└── GURT DNS 层
    ├── 内置本地 GURT DNS 服务器 (127.0.0.1:14878)
    ├── 上游加密 DNS (默认 135.125.163.131:4878, POST /resolve-full)
    └── 本地自定义记录 (A / CNAME / 通配符 *.mysite.web)</code></pre>
      </div>
    </section>

    <section class="section">
      <div class="sec-head"><div class="sec-kicker">Screenshots</div><h2 class="sec-title">全部实拍截图（点击放大）</h2></div>
      <div class="shot-grid">
        ${SCREENSHOTS.map(s => `<div class="shot-item" data-full="/screenshots/${esc(s.file)}">
          <img src="/screenshots/${esc(s.file)}" alt="${esc(s.title)}" loading="lazy">
          <div class="shot-cap"><div class="shot-cap-t">${esc(s.title)}</div><div class="shot-cap-d">${esc(s.desc)}</div></div>
        </div>`).join('')}
      </div>
    </section>

    <section class="section">${liveConnectionCardHtml()}</section>
  </div>`;
  return pageShell({ title: '功能特性 — Flumi Plus 官方网站', active: 'features', currentPath: '/features', body });
}

function downloadPage() {
  const body = `<div class="wrap">
    <section class="sub-hero">
      <div class="eyebrow">GitHub Actions 原生构建 · 已通过真实 GUI 冒烟测试</div>
      <h1>下载 Flumi Plus</h1>
      <p>选择适合你系统的版本。当前网页也会自动识别你的操作系统并高亮对应的安装包。</p>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:20px">
        <a class="btn btn-primary" href="${RELEASE_URL}" target="_blank" rel="noopener">打开 GitHub Release 页面 ↗</a>
        <a class="btn btn-emerald" href="gurt://flumiplus.com/download">在 GURT 网络中查看下载页 ↗</a>
      </div>
    </section>
    <section class="section" style="padding-top:24px">
      ${downloadPanelsHtml()}
    </section>
    <section class="section">
      <div class="sec-head"><div class="sec-kicker">Verify &amp; Install</div><h2 class="sec-title">安装提示与完整性校验</h2></div>
      <div class="grid-2">
        <div class="card">
          <h3>macOS 未签名应用打开方法</h3>
          <p>首次打开请右键点击应用图标选择“打开”。若提示“已损坏”或无法验证开发者，在终端运行：</p>
          <div class="code-wrap"><button class="copy-code-btn" type="button">复制</button><pre class="code-block"><code>xattr -dr com.apple.quarantine "/Applications/Flumi Plus.app"</code></pre></div>
        </div>
        <div class="card">
          <h3>SHA-256 哈希校验</h3>
          <p>下载后可核对文件完整性（与发布页构建产物一致）：</p>
          <div class="code-wrap"><button class="copy-code-btn" type="button">复制</button><pre class="code-block"><code># macOS / Linux
shasum -a 256 Flumi-Plus-${SITE_VERSION}-*.dmg Flumi-Plus-${SITE_VERSION}-*.AppImage

# Windows PowerShell
Get-FileHash .\\Flumi-Plus-${SITE_VERSION}-win-x64.exe -Algorithm SHA256</code></pre></div>
        </div>
      </div>
    </section>
  </div>`;
  return pageShell({ title: `下载 Flumi Plus v${SITE_VERSION}（Windows / macOS / Linux）`, active: 'download', currentPath: '/download', body });
}

function docsPage() {
  const body = `<div class="wrap">
    <section class="sub-hero">
      <div class="eyebrow">Docs · 访问方式与公网部署指南</div>
      <h1>文档与部署</h1>
      <p>本站同时提供 <span class="inline-code">https://flumiplus.com</span> 与 <span class="inline-code">gurt://flumiplus.com</span> 两个入口。以下是它们的实现方式、本地测试方法与公网部署步骤。</p>
    </section>

    <section class="section">
      <div class="grid-2">
        <div class="card">
          <span class="card-tag">在 Flumi Plus 浏览器内</span>
          <h3>两个地址开箱即用</h3>
          <p>Flumi Plus 已内置以下能力，无需管理员权限、不修改系统 hosts 文件、不占用系统 443 端口：</p>
          <ul style="color:var(--muted-2);font-size:14px;line-height:1.9;padding-left:20px;margin:12px 0 0">
            <li><b>gurt://flumiplus.com</b>：内置本地 GURT DNS 记录指向 <span class="inline-code">127.0.0.1</span>，自动映射到本地 GURT 服务器端口，SNI 匹配专用证书（含 <span class="inline-code">flumiplus.com</span> SAN）。</li>
            <li><b>https://flumiplus.com</b>：会话层拦截该域名的 HTTPS 请求，通过 Node.js TLS 客户端连接本机 HTTPS 服务器，严格验证 <span class="inline-code">flumiplus.com</span> 证书链与域名，其余 HTTPS 网站原样透传。</li>
            <li>两个地址之间可以通过页面右上角的切换按钮互相跳转，也可以在地址栏直接输入。</li>
          </ul>
        </div>
        <div class="card">
          <span class="card-tag">在其他软件中本地测试</span>
          <h3>独立运行本网站服务器</h3>
          <p>项目附带 <span class="inline-code">tools/flumiplus-site-server.js</span>，无需打开浏览器即可在任意 Node.js 22+ 环境同时启动 GURT 与 HTTPS 服务：</p>
          <div class="code-wrap"><button class="copy-code-btn" type="button">复制</button><pre class="code-block"><code># 使用内置 flumiplus.com 本地开发证书启动
node tools/flumiplus-site-server.js

# 指定监听地址与端口（非特权端口示例）
node tools/flumiplus-site-server.js \\
  --bind 127.0.0.1 \\
  --gurt-port 14878 \\
  --https-port 18443 \\
  --domain flumiplus.com</code></pre></div>
          <p style="margin-top:12px;font-size:13px">注：未购买域名时，系统 Chrome/curl 若直接访问 <span class="inline-code">flumiplus.com</span>，仍需自行将域名解析到服务器 IP 并信任对应 CA 证书。</p>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="sec-head"><div class="sec-kicker">Public Deployment</div><h2 class="sec-title">上线到真正的公网 https://flumiplus.com</h2><p class="sec-sub">目前公网域名 flumiplus.com 尚未注册（RDAP 查询返回 404）。任何人都可以先注册它并部署到云服务器。</p></div>
      <div class="card">
        <h3>三步上线公网</h3>
        <ol style="color:var(--muted-2);line-height:1.95;padding-left:20px;margin:12px 0">
          <li><b>购买域名</b>：前往 Cloudflare / Namecheap / 阿里云 / 腾讯云 搜索并注册 <span class="inline-code">flumiplus.com</span>。</li>
          <li><b>解析 DNS 到服务器</b>：准备一台有公网 IP 的 Linux 服务器（如 Ubuntu 24.04），添加两条 <span class="inline-code">A</span> 记录：<span class="inline-code">@ → 服务器IP</span>、<span class="inline-code">www → 服务器IP</span>，并在防火墙/安全组放行 <span class="inline-code">80</span>（签发证书用）、<span class="inline-code">443</span>（HTTPS）和 <span class="inline-code">4878</span>（GURT 默认端口）。</li>
          <li><b>申请证书并启动</b>：在服务器上克隆仓库、执行 <span class="inline-code">npm ci --omit=dev</span>（GURT 服务端不依赖 Electron 窗口），然后运行以下命令：</li>
        </ol>
        <div class="code-wrap"><button class="copy-code-btn" type="button">复制</button><pre class="code-block"><code># 1. 安装 Certbot 并签发免费 Let's Encrypt 证书（到期自动续期可用 certbot renew）
sudo apt update &amp;&amp; sudo apt install -y certbot
sudo certbot certonly --standalone -d flumiplus.com -d www.flumiplus.com

# 2. 启动生产双协议服务器（GURT :4878 + HTTPS :443）
sudo node tools/flumiplus-site-server.js \\
  --bind 0.0.0.0 \\
  --domain flumiplus.com \\
  --gurt-port 4878 \\
  --https-port 443 \\
  --cert /etc/letsencrypt/live/flumiplus.com/fullchain.pem \\
  --key /etc/letsencrypt/live/flumiplus.com/privkey.pem</code></pre></div>
        <p style="margin:14px 0 0;font-size:13.5px;color:var(--muted)"><b>GURT 网络如何找到你的服务器？</b> GURT 协议使用自己的加密 DNS 而非传统 UDP DNS。外网 Flumi Plus 用户访问 <span class="inline-code">gurt://flumiplus.com</span> 时，需要在 GURT 公共 DNS 中收录该域名，或在各自浏览器的 <span class="inline-code">flumi://dns</span> 中添加本地记录 <span class="inline-code">flumiplus.com → 你的服务器公网 IP</span>（IP 直连时客户端按证书 SAN 校验域名，证书含 <span class="inline-code">flumiplus.com</span> 即可通过严格校验）。</p>
      </div>
    </section>

    <section class="section">
      <div class="conn-panel" style="display:block;padding:26px 30px">
        <h3 style="margin:0 0 8px;color:#fff">想体验 GURT 协议下的页面渲染与 Lua 运行时？</h3>
        <p style="margin:0 0 16px;color:var(--muted)">点击下方按钮跳转到 gurt://flumiplus.com，Flumi Plus 会自动切换协议处理器、地址栏锁形图标与渲染引擎。</p>
        <a class="btn btn-emerald" href="gurt://flumiplus.com/docs" data-gurt-switch>切换到 gurt://flumiplus.com/docs →</a>
      </div>
    </section>
  </div>`;
  return pageShell({ title: '文档与部署指南 — Flumi Plus 官方网站', active: 'docs', currentPath: '/docs', body });
}

function renderHttpsPage(pathname) {
  switch (pathname) {
    case '/': return { status: 200, html: homePage() };
    case '/features': return { status: 200, html: featuresPage() };
    case '/download': return { status: 200, html: downloadPage() };
    case '/docs': return { status: 200, html: docsPage() };
    default: return null;
  }
}

module.exports = { renderHttpsPage };
