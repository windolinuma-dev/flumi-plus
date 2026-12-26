'use strict';

const fs = require('fs');
const path = require('path');

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

let cachedLogoDataUri = '';
function getLogoDataUri() {
  if (cachedLogoDataUri) return cachedLogoDataUri;
  try {
    const p = path.resolve(__dirname, '..', '..', 'assets', 'logo.png');
    cachedLogoDataUri = 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
  } catch {
    cachedLogoDataUri = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#1a73e8"/></svg>');
  }
  return cachedLogoDataUri;
}

const BASE_CSS = `
:root {
  --bg: #ffffff;
  --bg-elevated: #ffffff;
  --bg-secondary: #f8f9fa;
  --bg-input: #f1f3f4;
  --bg-hover: #f1f3f4;
  --bg-selected: #e8f0fe;
  --text: #202124;
  --text-secondary: #5f6368;
  --text-muted: #80868b;
  --border: #dadce0;
  --border-light: #e8eaed;
  --accent: #0b57d0;
  --accent-hover: #0847a8;
  --accent-soft: #d3e3fd;
  --danger: #d93025;
  --green: #188038;
  --shadow-card: 0 1px 3px rgba(60,64,67,0.1), 0 2px 6px rgba(60,64,67,0.06);
  --shadow-menu: 0 4px 20px rgba(60,64,67,0.2);
}
html[data-theme="dark"] {
  --bg: #202124;
  --bg-elevated: #292a2d;
  --bg-secondary: #202124;
  --bg-input: #303134;
  --bg-hover: #3c4043;
  --bg-selected: #0842a0;
  --text: #e8eaed;
  --text-secondary: #bdc1c6;
  --text-muted: #9aa0a6;
  --border: #5f6368;
  --border-light: #3c4043;
  --accent: #8ab4f8;
  --accent-hover: #aecbfa;
  --accent-soft: #0842a0;
  --danger: #f28b82;
  --green: #81c995;
  --shadow-card: none;
}
html[data-theme="flumi"] {
  --bg: #0f1d30;
  --bg-elevated: #162a45;
  --bg-secondary: #0c1828;
  --bg-input: #1d3557;
  --bg-hover: #24456e;
  --bg-selected: #1b4b82;
  --text: #e6f0ff;
  --text-secondary: #9fb8d8;
  --text-muted: #7b96ba;
  --border: #2d4d77;
  --border-light: #1f3a5f;
  --accent: #5ca9ff;
  --accent-hover: #8cc4ff;
  --accent-soft: #1b4b82;
  --shadow-card: 0 2px 10px rgba(0,0,0,0.25);
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); font-family: 'Segoe UI', Roboto, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', Arial, sans-serif; font-size: 14px; -webkit-font-smoothing: antialiased; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
button { font-family: inherit; cursor: pointer; }
.btn-primary { background: var(--accent); color: #fff; border: none; border-radius: 20px; height: 36px; padding: 0 22px; font-size: 14px; font-weight: 500; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
html[data-theme="dark"] .btn-primary, html[data-theme="flumi"] .btn-primary { color: #062f6b; }
.btn-primary:hover { filter: brightness(0.95); }
.btn-outline { background: transparent; color: var(--accent); border: 1px solid var(--border); border-radius: 20px; height: 36px; padding: 0 18px; font-size: 14px; font-weight: 500; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
.btn-outline:hover { background: var(--bg-hover); }
.btn-text { background: transparent; color: var(--accent); border: none; border-radius: 16px; height: 32px; padding: 0 10px; font-size: 13px; font-weight: 500; }
.btn-text:hover { background: var(--bg-hover); }
.btn-danger-text { background: transparent; color: var(--danger); border: none; border-radius: 16px; height: 32px; padding: 0 10px; font-size: 13px; font-weight: 500; }
.btn-danger-text:hover { background: rgba(217,48,37,0.08); }
input[type="text"], input[type="search"], input[type="number"], select, textarea {
  background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 6px; padding: 8px 12px; font-size: 14px; font-family: inherit; outline: none;
}
input:focus, select:focus, textarea:focus { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-thumb { background: rgba(128,134,139,0.45); border-radius: 5px; border: 2px solid transparent; background-clip: content-box; }
.card { background: var(--bg-elevated); border: 1px solid var(--border-light); border-radius: 16px; margin-bottom: 24px; box-shadow: var(--shadow-card); overflow: hidden; }
.row { padding: 16px 24px; border-bottom: 1px solid var(--border-light); display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.row:last-child { border-bottom: none; }
.row-col { padding: 16px 24px; border-bottom: 1px solid var(--border-light); }
.row-col:last-child { border-bottom: none; }
.row-title { font-size: 14px; color: var(--text); font-weight: 400; }
.row-sub { font-size: 12.5px; color: var(--text-secondary); margin-top: 4px; line-height: 1.5; }
.radio-line { display: flex; align-items: flex-start; gap: 12px; padding: 10px 0; cursor: pointer; }
.radio-line input[type="radio"] { margin-top: 2px; accent-color: var(--accent); width: 16px; height: 16px; }
.switch { position: relative; width: 34px; height: 20px; display: inline-block; flex-shrink: 0; }
.switch input { opacity: 0; width: 0; height: 0; }
.slider { position: absolute; inset: 0; background: #9aa0a6; border-radius: 12px; transition: .15s; }
.slider:before { position: absolute; content: ''; height: 16px; width: 16px; left: 2px; top: 2px; background: white; border-radius: 50%; transition: .15s; }
.switch input:checked + .slider { background: var(--accent); }
.switch input:checked + .slider:before { transform: translateX(14px); }
.toast { position: fixed; bottom: 28px; left: 50%; transform: translateX(-50%) translateY(20px); background: #323232; color: #fff; padding: 11px 20px; border-radius: 8px; font-size: 13px; box-shadow: 0 4px 14px rgba(0,0,0,0.25); opacity: 0; pointer-events: none; transition: all .2s; z-index: 999; }
.toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
.muted { color: var(--text-secondary); }
.mono { font-family: Consolas, 'Courier New', monospace; font-size: 12.5px; }
.pill-badge { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 500; padding: 2px 10px; border-radius: 12px; background: var(--bg-input); color: var(--text-secondary); }
.dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.dot.green { background: #34a853; }
.dot.red { background: #ea4335; }
.dot.gray { background: #9aa0a6; }
.dot.amber { background: #fbbc04; }
.icon-btn { background: transparent; border: none; color: var(--text-secondary); width: 32px; height: 32px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 16px; }
.icon-btn:hover { background: var(--bg-hover); color: var(--text); }
`;

function themeBootstrapScript() {
  return `<script>
(function() {
  function applyTheme(mode) {
    var t = mode || 'light';
    try { localStorage.setItem('flumi_last_theme', t); } catch(e) {}
    if (t === 'system') t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
  }
  var cached = 'system';
  try { cached = localStorage.getItem('flumi_last_theme') || 'system'; } catch(e) {}
  applyTheme(cached);
  if (window.flumiApi) {
    window.flumiApi.invoke('settings:get').then(function(s) {
      if (s && s.theme) applyTheme(s.theme);
    }).catch(function(){});
  }
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function() {
    if (window.flumiApi) window.flumiApi.invoke('settings:get').then(function(s) { applyTheme(s ? s.theme : 'system'); });
  });
  window.__applyFlumiTheme = applyTheme;
})();
</script>`;
}

function toastScript() {
  return `<div id="toast" class="toast"></div>
<script>
window.showToast = function(msg) {
  var t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(function() { t.classList.remove('show'); }, 2400);
};
</script>`;
}

const SVG_ICONS = {
  tune: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z"/></svg>',
  globe: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/></svg>',
  shield: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/></svg>',
  search: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>',
  palette: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"/></svg>',
  lock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"/></svg>',
  download: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>',
  server: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M20 13H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1v-6c0-.55-.45-1-1-1zM7 19c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm13-9H4c-.55 0-1 .45-1 1v4c0 .55.45 1 1 1h16c.55 0 1-.45 1-1v-4c0-.55-.45-1-1-1zM7 16c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm13-9H4c-.55 0-1 .45-1 1v4c0 .55.45 1 1 1h16c.55 0 1-.45 1-1V8c0-.55-.45-1-1-1zM7 13c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zM21 3H3c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM7 8C5.9 8 5 7.1 5 6s.9-2 2-2 2 .9 2 2-.9 2-2 2z" transform="scale(0.9) translate(1.3,-1)"/></svg>',
  info: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>',
  person: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>'
};

// ---------------------------------------------------------------------------
// New Tab Page (Chrome style)
// ---------------------------------------------------------------------------

function renderNewTabPage() {
  const logo = getLogoDataUri();
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>新标签页</title>
<link rel="icon" href="${logo}">
<style>
${BASE_CSS}
body { min-height: 100vh; overflow-x: hidden; display: flex; flex-direction: column; background: var(--ntp-bg, var(--bg)); }
.ntp-main { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 32px 20px 64px; }
.brand-row { display: flex; align-items: center; gap: 18px; margin-bottom: 28px; user-select: none; }
.brand-logo { width: 72px; height: 72px; }
.gurt-word { font-size: 72px; font-weight: 500; letter-spacing: -2.5px; font-family: 'Product Sans', 'Segoe UI', Roboto, sans-serif; }
.ntp-search-box { width: min(580px, 92vw); height: 50px; background: var(--bg-elevated); border-radius: 26px; box-shadow: 0 1px 6px rgba(32,33,36,0.14), 0 0 0 1px rgba(32,33,36,0.06); display: flex; align-items: center; padding: 0 18px; gap: 12px; transition: box-shadow .15s; }
.ntp-search-box:focus-within { box-shadow: 0 2px 10px rgba(32,33,36,0.2), 0 0 0 1px rgba(32,33,36,0.1); }
.ntp-search-box svg { color: var(--text-secondary); flex-shrink: 0; }
#ntp-input { flex: 1; border: none; background: transparent; box-shadow: none !important; font-size: 15.5px; color: var(--text); padding: 0; }
#ntp-input:focus { border: none; box-shadow: none; }
.ntp-badge { font-size: 11px; font-weight: 600; color: var(--text-secondary); background: var(--bg-input); padding: 3px 9px; border-radius: 10px; white-space: nowrap; }
.shortcuts { margin-top: 38px; display: flex; flex-wrap: wrap; justify-content: center; gap: 10px 14px; max-width: 640px; }
.sc-item { width: 104px; display: flex; flex-direction: column; align-items: center; padding: 12px 4px 10px; border-radius: 12px; cursor: pointer; position: relative; text-decoration: none; color: var(--text); }
.sc-item:hover { background: rgba(128,134,139,0.12); text-decoration: none; }
.sc-circle { width: 48px; height: 48px; border-radius: 50%; background: var(--bg-elevated); box-shadow: 0 1px 4px rgba(0,0,0,0.12); display: flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 600; overflow: hidden; margin-bottom: 9px; }
.sc-circle img { width: 28px; height: 28px; object-fit: contain; }
.sc-label { font-size: 12px; color: var(--text); max-width: 98px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center; }
.sc-del { position: absolute; top: 4px; right: 6px; width: 18px; height: 18px; border-radius: 50%; background: rgba(95,99,104,0.85); color: #fff; font-size: 12px; line-height: 18px; text-align: center; display: none; border: none; padding: 0; }
.sc-item:hover .sc-del { display: block; }
.ntp-footer { position: fixed; left: 0; right: 0; bottom: 0; padding: 16px 20px; display: flex; align-items: center; justify-content: space-between; pointer-events: none; }
.ntp-footer > * { pointer-events: auto; }
.dns-pill { display: inline-flex; align-items: center; gap: 8px; background: var(--bg-elevated); color: var(--text-secondary); border: 1px solid var(--border-light); box-shadow: 0 1px 4px rgba(0,0,0,0.08); padding: 7px 14px; border-radius: 18px; font-size: 12px; cursor: pointer; text-decoration: none; }
.dns-pill:hover { text-decoration: none; color: var(--text); }
.customize-btn { display: inline-flex; align-items: center; gap: 8px; background: var(--bg-elevated); color: var(--text); border: 1px solid var(--border-light); box-shadow: 0 1px 4px rgba(0,0,0,0.1); padding: 8px 16px; border-radius: 20px; font-size: 12.5px; font-weight: 500; }
.customize-btn:hover { background: var(--bg-hover); }
.popover { position: fixed; bottom: 64px; right: 20px; width: 320px; background: var(--bg-elevated); border: 1px solid var(--border-light); border-radius: 14px; box-shadow: var(--shadow-menu); padding: 18px; z-index: 50; display: none; }
.popover.open { display: block; }
.popover h4 { margin: 0 0 4px; font-size: 15px; font-weight: 500; }
.swatches { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 14px; }
.swatch { height: 48px; border-radius: 10px; cursor: pointer; border: 2px solid transparent; box-shadow: inset 0 0 0 1px rgba(0,0,0,0.1); }
.swatch.active { border-color: var(--accent); }
.modal-mask { position: fixed; inset: 0; background: rgba(0,0,0,0.32); display: none; align-items: center; justify-content: center; z-index: 100; }
.modal-mask.open { display: flex; }
.modal { background: var(--bg-elevated); border-radius: 14px; padding: 24px; width: 380px; box-shadow: var(--shadow-menu); }
.modal h3 { margin: 0 0 18px; font-size: 17px; font-weight: 500; }
.field { margin-bottom: 14px; }
.field label { display: block; font-size: 12px; color: var(--text-secondary); margin-bottom: 6px; }
.field input { width: 100%; }
</style>
</head>
<body>
<div class="ntp-main">
  <div class="brand-row">
    <img class="brand-logo" src="${logo}" alt="Flumi">
    <div>
      <div class="gurt-word"><span style="color:#4285f4">G</span><span style="color:#ea4335">U</span><span style="color:#fbbc05">R</span><span style="color:#4285f4">T</span><span style="color:#34a853;font-size:44px;margin-left:8px;letter-spacing:-0.5px">://</span></div>
      <div style="color:var(--text-secondary);font-size:12px;letter-spacing:2px;margin-top:-4px;margin-left:4px">FLUMI PLUS · CHROME EDITION</div>
    </div>
  </div>
  <form id="ntp-form" class="ntp-search-box" autocomplete="off">
    ${SVG_ICONS.search}
    <input id="ntp-input" type="text" placeholder="在 GURT 网络中搜索，或输入 gurt:// 地址" autofocus>
    <span class="ntp-badge">GURT</span>
  </form>
  <div id="shortcuts" class="shortcuts"></div>
</div>

<div class="ntp-footer">
  <a class="dns-pill" href="flumi://dns" id="dns-pill"><span class="dot gray" id="dns-dot"></span><span id="dns-text">正在读取 GURT DNS 状态…</span></a>
  <button class="customize-btn" id="btn-customize">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
    自定义 Chrome
  </button>
</div>

<div class="popover" id="custom-pop">
  <h4>背景</h4>
  <div class="muted" style="font-size:12px">选择新标签页的背景颜色</div>
  <div class="swatches" id="swatches"></div>
  <div style="margin-top:16px;display:flex;justify-content:space-between;align-items:center">
    <button class="btn-text" id="btn-toggle-theme">切换浅色 / 深色</button>
    <button class="btn-primary" style="height:32px;padding:0 16px;font-size:13px" id="btn-close-custom">完成</button>
  </div>
</div>

<div class="modal-mask" id="add-modal">
  <div class="modal">
    <h3>添加快捷方式</h3>
    <div class="field"><label>名称</label><input type="text" id="sc-name" placeholder="例如：我的 GURT 网站"></div>
    <div class="field"><label>网址</label><input type="text" id="sc-url" placeholder="gurt://example.web"></div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:20px">
      <button class="btn-outline" id="btn-cancel-add">取消</button>
      <button class="btn-primary" id="btn-save-add">完成</button>
    </div>
  </div>
</div>
${toastScript()}
<script>
(function() {
  var DEFAULT_SHORTCUTS = [
    { name: 'Ringle 搜索', url: 'gurt://search.web', letter: 'R', color: '#4285f4' },
    { name: 'Lua 实验室', url: 'gurt://lua.web', letter: 'L', color: '#9333ea' },
    { name: 'GURT 指南', url: 'gurt://gurted.web', letter: 'G', color: '#188038' },
    { name: 'DNS 控制台', url: 'flumi://dns', letter: 'D', color: '#0b57d0' },
    { name: '设置', url: 'flumi://settings', letter: '设', color: '#5f6368' }
  ];
  var settings = {};
  function loadShortcuts() {
    try { var s = JSON.parse(localStorage.getItem('flumi_ntp_shortcuts')); if (Array.isArray(s)) return s; } catch(e) {}
    return DEFAULT_SHORTCUTS.slice();
  }
  function saveShortcuts(arr) { localStorage.setItem('flumi_ntp_shortcuts', JSON.stringify(arr)); renderShortcuts(); }

  function normalizeUrl(raw) {
    var s = (raw || '').trim();
    if (!s) return '';
    if (/^(gurt|https?|file|flumi|about):/i.test(s)) {
      if (s.indexOf('chrome://') === 0) return 'flumi://' + s.slice(9);
      return s;
    }
    if (s.indexOf('chrome://') === 0) return 'flumi://' + s.slice(9);
    if (/^localhost(:\\d+)?(\\/.*)?$/i.test(s) || /^\\d{1,3}(\\.\\d{1,3}){3}(:\\d+)?(\\/.*)?$/.test(s) || /^\\[?[0-9a-fA-F:]+\\]?(:\\d+)?(\\/.*)?$/.test(s)) return 'gurt://' + s;
    if (s.indexOf(' ') === -1 && (s.indexOf('.') !== -1 || /\\.web$/i.test(s))) return 'gurt://' + s;
    var se = settings.searchEngineUrl || 'gurt://search.web?q=';
    var q = encodeURIComponent(s);
    return se.indexOf('%s') !== -1 ? se.replace('%s', q) : se + q;
  }

  function renderShortcuts() {
    var arr = loadShortcuts();
    var wrap = document.getElementById('shortcuts');
    wrap.innerHTML = '';
    arr.forEach(function(sc, idx) {
      var a = document.createElement('a');
      a.className = 'sc-item';
      a.href = sc.url;
      var circle = document.createElement('div');
      circle.className = 'sc-circle';
      if (/\\.(png|jpg|ico)$/i.test(sc.icon || '')) {
        var img = document.createElement('img'); img.src = sc.icon; circle.appendChild(img);
      } else {
        circle.style.color = sc.color || '#0b57d0';
        circle.textContent = sc.letter || (sc.name || 'G')[0].toUpperCase();
      }
      var lbl = document.createElement('div');
      lbl.className = 'sc-label';
      lbl.textContent = sc.name || sc.url;
      var del = document.createElement('button');
      del.className = 'sc-del';
      del.title = '移除快捷方式';
      del.textContent = '×';
      del.onclick = function(e) {
        e.preventDefault(); e.stopPropagation();
        var next = loadShortcuts(); next.splice(idx, 1); saveShortcuts(next);
      };
      a.appendChild(circle); a.appendChild(lbl); a.appendChild(del);
      wrap.appendChild(a);
    });
    var add = document.createElement('div');
    add.className = 'sc-item';
    add.style.cursor = 'pointer';
    add.innerHTML = '<div class="sc-circle" style="font-size:26px;font-weight:400;color:var(--text-secondary)">+</div><div class="sc-label">添加快捷方式</div>';
    add.onclick = function() {
      document.getElementById('sc-name').value = '';
      document.getElementById('sc-url').value = '';
      document.getElementById('add-modal').classList.add('open');
      document.getElementById('sc-name').focus();
    };
    wrap.appendChild(add);
  }

  document.getElementById('btn-cancel-add').onclick = function() { document.getElementById('add-modal').classList.remove('open'); };
  document.getElementById('btn-save-add').onclick = function() {
    var name = document.getElementById('sc-name').value.trim();
    var url = normalizeUrl(document.getElementById('sc-url').value);
    if (!url) { showToast('请输入有效网址'); return; }
    var arr = loadShortcuts();
    var palette = ['#0b57d0', '#9333ea', '#188038', '#d93025', '#e8710a'];
    arr.push({ name: name || url, url: url, letter: (name || url)[0].toUpperCase(), color: palette[arr.length % palette.length] });
    saveShortcuts(arr);
    document.getElementById('add-modal').classList.remove('open');
  };

  document.getElementById('ntp-form').addEventListener('submit', function(e) {
    e.preventDefault();
    var url = normalizeUrl(document.getElementById('ntp-input').value);
    if (url) location.href = url;
  });

  // Themes / customization
  var BGS = [
    { name: '默认', bg: '', dark: false },
    { name: '薄雾蓝', bg: 'linear-gradient(135deg,#d8e8fc,#eef5ff)', dark: false },
    { name: '薄荷绿', bg: 'linear-gradient(135deg,#d5f2e6,#f0fbf6)', dark: false },
    { name: '蜜桃粉', bg: 'linear-gradient(135deg,#f9dce5,#fff2f5)', dark: false },
    { name: '薰衣草', bg: 'linear-gradient(135deg,#e6defb,#f6f2ff)', dark: false },
    { name: '暖杏黄', bg: 'linear-gradient(135deg,#fbe7c6,#fff8eb)', dark: false },
    { name: '石墨灰', bg: '#dee1e6', dark: false },
    { name: '深邃夜', bg: '#202124', dark: true }
  ];
  function applyBg() {
    var key = localStorage.getItem('flumi_ntp_bg') || '';
    var item = BGS.filter(function(b){ return b.name === key; })[0] || BGS[0];
    if (item.dark) document.documentElement.setAttribute('data-theme', 'dark');
    else if (settings.theme === 'system' || !settings.theme) {
      document.documentElement.setAttribute('data-theme', window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    } else {
      document.documentElement.setAttribute('data-theme', settings.theme);
    }
    document.body.style.setProperty('--ntp-bg', item.bg || 'var(--bg)');
    renderSwatches();
  }
  function renderSwatches() {
    var key = localStorage.getItem('flumi_ntp_bg') || '';
    var wrap = document.getElementById('swatches');
    var isDarkNow = document.documentElement.getAttribute('data-theme') === 'dark';
    wrap.innerHTML = '';
    BGS.forEach(function(b) {
      var d = document.createElement('div');
      d.className = 'swatch' + (b.name === key ? ' active' : '');
      d.title = b.name;
      d.style.background = b.bg || (isDarkNow ? '#202124' : '#ffffff');
      d.onclick = function() { localStorage.setItem('flumi_ntp_bg', b.name); applyBg(); };
      wrap.appendChild(d);
    });
  }
  document.getElementById('btn-customize').onclick = function() { document.getElementById('custom-pop').classList.toggle('open'); };
  document.getElementById('btn-close-custom').onclick = function() { document.getElementById('custom-pop').classList.remove('open'); };
  document.getElementById('btn-toggle-theme').onclick = function() {
    var cur = document.documentElement.getAttribute('data-theme');
    var next = cur === 'dark' ? 'light' : 'dark';
    if (window.flumiApi) window.flumiApi.invoke('settings:set', { theme: next }).then(function() { document.documentElement.setAttribute('data-theme', next); });
  };

  // DNS status
  function refreshDns() {
    if (!window.flumiApi) return;
    window.flumiApi.invoke('dns:status').then(function(st) {
      if (!st) return;
      var dot = document.getElementById('dns-dot');
      var txt = document.getElementById('dns-text');
      if (st.mode === 'local' && st.localRunning) {
        dot.className = 'dot green';
        txt.textContent = '本地 GURT DNS 运行中 · 127.0.0.1:' + st.localPort;
      } else {
        dot.className = st.upstream && st.upstream.ok ? 'dot green' : 'dot amber';
        txt.textContent = st.effectiveServer + (st.upstream && st.upstream.ok ? ' · 上游正常' : ' · 上游未响应（本地缓存可用）');
      }
    }).catch(function() {
      document.getElementById('dns-text').textContent = 'GURT DNS';
    });
  }

  if (window.flumiApi) {
    window.flumiApi.invoke('settings:get').then(function(s) {
      settings = s || {};
      applyBg();
      setTimeout(function() { var inp = document.getElementById('ntp-input'); if (inp) inp.focus(); }, 60);
    }).catch(function(){ applyBg(); });
  } else { applyBg(); }
  renderShortcuts();
  refreshDns();
  setTimeout(function() { document.getElementById('ntp-input').focus(); }, 120);
})();
</script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Settings (chrome://settings style)
// ---------------------------------------------------------------------------

function renderSettingsPage() {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>设置 - Flumi Plus</title>
<link rel="icon" href="${getLogoDataUri()}">
<style>
${BASE_CSS}
.layout { display: flex; min-height: 100vh; }
.sidebar { width: 256px; flex-shrink: 0; padding: 22px 0 20px 0; border-right: 1px solid var(--border-light); position: sticky; top: 0; height: 100vh; }
.brand { display: flex; align-items: center; gap: 10px; padding: 0 24px 18px; font-size: 20px; font-weight: 400; color: var(--text); }
.brand img { width: 28px; height: 28px; }
.nav-item { display: flex; align-items: center; gap: 14px; margin: 2px 12px 2px 0; padding: 10px 24px; border-radius: 0 20px 20px 0; color: var(--text-secondary); cursor: pointer; font-size: 14px; }
.nav-item svg { width: 20px; height: 20px; flex-shrink: 0; }
.nav-item:hover { background: var(--bg-hover); color: var(--text); }
.nav-item.active { background: var(--bg-selected); color: var(--accent); font-weight: 500; }
html[data-theme="dark"] .nav-item.active, html[data-theme="flumi"] .nav-item.active { color: var(--text); }
.main { flex: 1; padding: 28px 40px 80px; }
.container { max-width: 680px; margin: 0 auto; }
.page-title { font-size: 22px; font-weight: 400; margin: 4px 0 22px; color: var(--text); }
.card-header { padding: 18px 24px 6px; font-size: 16px; font-weight: 500; color: var(--text); }
.badge-local { font-size: 11px; background: #e6f4ea; color: #188038; border-radius: 10px; padding: 2px 8px; margin-left: 8px; vertical-align: middle; }
html[data-theme="dark"] .badge-local { background: #0f3d26; color: #81c995; }
.panel { display: none; }
.panel.active { display: block; }
.inline-input-row { display: flex; gap: 10px; margin-top: 10px; }
.inline-input-row input { flex: 1; }
.dns-table { width: 100%; border-collapse: collapse; margin: 10px 0 0; font-size: 13px; }
.dns-table th { text-align: left; color: var(--text-secondary); font-weight: 500; font-size: 12px; padding: 8px 6px; border-bottom: 1px solid var(--border-light); }
.dns-table td { padding: 8px 6px; border-bottom: 1px solid var(--border-light); }
.crumb-box { background: var(--bg-input); border-radius: 8px; padding: 12px 14px; margin: 10px 24px 16px; font-size: 12.5px; color: var(--text-secondary); line-height: 1.6; }
</style>
</head>
<body>
<div class="layout">
  <aside class="sidebar">
    <div class="brand"><img src="${getLogoDataUri()}" alt="">Flumi Plus 设置</div>
    <div class="nav-item active" data-tab="gurt">${SVG_ICONS.globe}<span>GURT 网络</span></div>
    <div class="nav-item" data-tab="appearance">${SVG_ICONS.palette}<span>外观</span></div>
    <div class="nav-item" data-tab="search">${SVG_ICONS.search}<span>搜索引擎</span></div>
    <div class="nav-item" data-tab="privacy">${SVG_ICONS.shield}<span>隐私与安全</span></div>
    <div class="nav-item" data-tab="you">${SVG_ICONS.person}<span>用户与行为</span></div>
    <div class="nav-item" data-tab="downloads">${SVG_ICONS.download}<span>下载</span></div>
    <div class="nav-item" data-tab="server">${SVG_ICONS.server}<span>本地开发服务器</span></div>
    <div class="nav-item" data-tab="about">${SVG_ICONS.info}<span>关于 Flumi Plus</span></div>
  </aside>

  <main class="main"><div class="container">
    <h1 class="page-title" id="page-title">GURT 网络</h1>

    <!-- GURT 网络 -->
    <section class="panel active" id="panel-gurt">
      <div class="card">
        <div class="card-header">GURT 域名解析（DNS）</div>
        <div class="row-col">
          <label class="radio-line"><input type="radio" name="dnsMode" value="local"><div><div class="row-title">使用内置本地解析器（推荐）<span class="badge-local">开箱即用</span></div><div class="row-sub">在 127.0.0.1:14878 运行本地 GURT DNS 服务器：内置演示域名直接本地解析，其他域名自动通过加密 GURT 协议向上游转发查询。</div></div></label>
          <label class="radio-line"><input type="radio" name="dnsMode" value="public"><div><div class="row-title">官方公共 GURT DNS</div><div class="row-sub">直接向公共 DNS 服务器 <span class="mono" id="pub-dns-label">135.125.163.131:4878</span> 发送加密 DNS 请求（若上游当前无响应，解析将失败）。</div></div></label>
          <label class="radio-line"><input type="radio" name="dnsMode" value="custom"><div><div class="row-title">自定义 GURT DNS 服务器</div><div class="row-sub">格式：主机:端口（例如 127.0.0.1:14878）</div></div></label>
          <div class="inline-input-row" style="padding-left:28px">
            <input type="text" id="customDnsServer" placeholder="例如 135.125.163.131:4878">
            <button class="btn-primary" id="btn-save-custom-dns">保存</button>
          </div>
        </div>
        <div class="row-col">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
            <div>
              <div class="row-title">上游 GURT DNS 服务器（本地解析器转发目标）</div>
              <div class="row-sub">当前生效解析地址：<span class="mono" id="eff-dns-server">-</span></div>
            </div>
            <span class="pill-badge" id="upstream-pill"><span class="dot gray"></span>检测中…</span>
          </div>
          <div class="inline-input-row">
            <input type="text" id="upstreamDnsServer" placeholder="135.125.163.131:4878">
            <button class="btn-outline" id="btn-save-upstream">保存上游</button>
            <button class="btn-primary" id="btn-test-upstream">测试上游连通性</button>
          </div>
          <div class="row-sub" id="upstream-detail" style="margin-top:10px"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">本地域名解析记录（DNS 映射）</div>
        <div class="row-sub" style="padding:0 24px">将任意 <span class="mono">.web</span> 域名映射到 IP（A 记录）、目标域名（CNAME）或另一台 GURT 服务器 IP。优先于上游 DNS 生效。</div>
        <div style="padding:4px 24px 16px;max-height:320px;overflow-y:auto">
          <table class="dns-table">
            <thead><tr><th style="width:38%">域名</th><th>解析目标</th><th style="width:70px">来源</th><th style="width:50px"></th></tr></thead>
            <tbody id="dns-records-body"><tr><td colspan="4" class="muted">加载中…</td></tr></tbody>
          </table>
        </div>
        <div style="padding:0 24px 20px">
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input type="text" id="new-rec-domain" placeholder="域名，如 mysite.web" style="flex:1.2;min-width:140px">
            <input type="text" id="new-rec-value" placeholder="IP 如 192.168.1.5 或 cname:xxx.web" style="flex:1.4;min-width:170px">
            <button class="btn-primary" id="btn-add-record">添加记录</button>
          </div>
          <div class="row-sub" style="margin-top:8px">提示：指向 <span class="mono">127.0.0.1</span> 的自定义域名会直接由 Flumi Plus 本地 GURT 服务器接管（显示本地服务器默认页或对应虚拟主机）。支持通配符 <span class="mono">*.mysite.web</span>。</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">GURT 网络代理</div>
        <div class="row-col">
          <label class="radio-line"><input type="radio" name="proxyMode" value="system"><div class="row-title">跟随系统代理（推荐）</div></label>
          <label class="radio-line"><input type="radio" name="proxyMode" value="direct"><div><div class="row-title">直连（不使用代理）</div><div class="row-sub">仅本机回环地址（127.0.0.1 / localhost）不受代理影响，始终直连。</div></div></label>
          <label class="radio-line"><input type="radio" name="proxyMode" value="custom"><div class="row-title">手动代理服务器</div></label>
          <div class="inline-input-row" style="padding-left:28px">
            <input type="text" id="proxyUrl" placeholder="http://127.0.0.1:7890 或 socks5://127.0.0.1:1080">
            <button class="btn-primary" id="btn-save-proxy">保存代理</button>
          </div>
        </div>
      </div>
    </section>

    <!-- 外观 -->
    <section class="panel" id="panel-appearance">
      <div class="card">
        <div class="row">
          <div><div class="row-title">主题</div><div class="row-sub">自定义浏览器工具栏、标签页与内置页面的外观配色</div></div>
          <select id="themeSelect">
            <option value="system">跟随系统</option>
            <option value="light">浅色</option>
            <option value="dark">深色</option>
            <option value="flumi">Flumi 深海蓝</option>
          </select>
        </div>
        <div class="row">
          <div><div class="row-title">显示书签栏</div><div class="row-sub">快捷键 Ctrl+Shift+B</div></div>
          <label class="switch"><input type="checkbox" id="showBookmarksBar"><span class="slider"></span></label>
        </div>
        <div class="row">
          <div><div class="row-title">点击网页中的 http(s) 链接时使用系统默认浏览器打开</div><div class="row-sub">关闭时，Flumi Plus 会在浏览器内打开普通网页链接</div></div>
          <label class="switch"><input type="checkbox" id="openHttpExternal"><span class="slider"></span></label>
        </div>
      </div>
      <div class="card">
        <div class="card-header">地址栏 User-Agent</div>
        <div class="row-col">
          <label class="radio-line"><input type="radio" name="uaMode" value="browser"><div class="row-title">Chrome 浏览器标识 + Flumi 标识</div></label>
          <label class="radio-line"><input type="radio" name="uaMode" value="official"><div class="row-title">官方兼容标识 (GURT-Client/1.0.0)</div><div class="row-sub">部分严格校验 User-Agent 的 GURT 服务器建议开启此项。</div></label>
        </div>
      </div>
    </section>

    <!-- 搜索引擎 -->
    <section class="panel" id="panel-search">
      <div class="card">
        <div class="card-header">地址栏搜索使用的搜索引擎</div>
        <div class="row-col" id="se-list"></div>
        <div style="padding:0 24px 20px">
          <div class="row-title" style="margin-bottom:8px">自定义搜索引擎 URL</div>
          <div class="inline-input-row">
            <input type="text" id="searchEngineUrl" placeholder="gurt://search.web?q= 或 https://www.google.com/search?q=%s">
            <button class="btn-primary" id="btn-save-se">保存</button>
          </div>
          <div class="row-sub" style="margin-top:8px">支持 <span class="mono">%s</span> 占位符；不含 <span class="mono">%s</span> 时直接拼接到末尾。</div>
        </div>
      </div>
    </section>

    <!-- 隐私与安全 -->
    <section class="panel" id="panel-privacy">
      <div class="card">
        <div class="card-header">TLS 证书验证</div>
        <div class="row">
          <div><div class="row-title">强制验证服务器 TLS 证书</div><div class="row-sub">默认开启并信任系统根证书、GurtCA、ArsonCA 以及 Flumi 本地开发 CA。关闭后跳过证书链校验（不推荐）。</div></div>
          <label class="switch"><input type="checkbox" id="verifyTls"><span class="slider"></span></label>
        </div>
        <div class="row-col">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <div class="row-title">已临时放行证书错误的网站</div>
            <button class="btn-outline" id="btn-clear-bypass">全部清除</button>
          </div>
          <div id="bypass-list" class="row-sub" style="margin-top:10px">暂无放行记录</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">证书颁发机构（CA）管理</div>
        <div class="row-sub" style="padding:0 24px">导入你自己的根 CA 证书（PEM 格式）后，由该 CA 签发的 GURT 服务器证书将被直接信任。</div>
        <div id="ca-list" style="padding:8px 24px"></div>
        <div style="padding:0 24px 20px;display:flex;gap:10px">
          <button class="btn-primary" id="btn-import-ca">导入 CA 证书 (.crt / .pem)…</button>
        </div>
      </div>
      <div class="card">
        <div class="card-header">清除浏览数据</div>
        <div class="row">
          <div><div class="row-title">浏览历史记录</div><div class="row-sub">清除保存在本地的浏览历史</div></div>
          <a class="btn-outline" href="flumi://history" style="display:inline-flex;align-items:center;text-decoration:none">管理历史</a>
        </div>
        <div class="row">
          <div><div class="row-title">DNS 解析缓存</div><div class="row-sub">立即清空内存中的 GURT DNS 缓存</div></div>
          <button class="btn-outline" id="btn-clear-dns-cache">清除缓存</button>
        </div>
        <div class="row">
          <div><div class="row-title">本地搜索索引</div><div class="row-sub">重置 Ringle 搜索的页面索引</div></div>
          <button class="btn-outline" id="btn-clear-index">重置索引</button>
        </div>
      </div>
    </section>

    <!-- 用户与行为 -->
    <section class="panel" id="panel-you">
      <div class="card">
        <div class="row">
          <div><div class="row-title">启用 GURT Lua 脚本运行时</div><div class="row-sub">在 GURT 页面中执行 Lua 脚本（gurt.select、fetch 等）</div></div>
          <label class="switch"><input type="checkbox" id="luaEnabled"><span class="slider"></span></label>
        </div>
        <div class="row-col">
          <div class="row-title" style="margin-bottom:8px">启动 Flumi Plus 时</div>
          <label class="radio-line"><input type="radio" name="startupBehavior" value="newtab"><div class="row-title">打开新标签页（GURT 导航页）</div></label>
          <label class="radio-line"><input type="radio" name="startupBehavior" value="url"><div class="row-title">打开指定页面</div></label>
          <div class="inline-input-row" style="padding-left:28px">
            <input type="text" id="startupUrl" placeholder="gurt://search.web">
            <button class="btn-primary" id="btn-save-startup">保存</button>
          </div>
        </div>
      </div>
    </section>

    <!-- 下载 -->
    <section class="panel" id="panel-downloads">
      <div class="card">
        <div class="row">
          <div><div class="row-title">下载前询问每个文件的保存位置</div><div class="row-sub">关闭时将文件自动保存到下方目录</div></div>
          <label class="switch"><input type="checkbox" id="downloadConfirmation"><span class="slider"></span></label>
        </div>
        <div class="row">
          <div style="flex:1"><div class="row-title">位置</div><div class="row-sub mono" id="dl-dir-text">-</div></div>
          <button class="btn-outline" id="btn-choose-dl">更改…</button>
        </div>
        <div class="row">
          <div><div class="row-title">下载内容管理页</div></div>
          <a class="btn-outline" href="flumi://downloads">查看下载内容</a>
        </div>
      </div>
    </section>

    <!-- 本地开发服务器 -->
    <section class="panel" id="panel-server">
      <div class="card">
        <div class="row">
          <div><div class="row-title">启用内置本地 GURT 服务器</div><div class="row-sub">提供 search.web（Ringle）、lua.web、gurted.web、dns.web、api.web 等本地虚拟主机</div></div>
          <label class="switch"><input type="checkbox" id="localServerEnabled"><span class="slider"></span></label>
        </div>
        <div class="row">
          <div><div class="row-title">首选端口</div><div class="row-sub">默认 4878，若被占用会自动顺延到可用端口</div></div>
          <div style="display:flex;gap:8px">
            <input type="number" id="localServerPort" style="width:110px" min="1024" max="65535">
            <button class="btn-primary" id="btn-restart-server">保存并重启</button>
          </div>
        </div>
        <div class="row">
          <div><div class="row-title">服务器运行状态</div><div class="row-sub" id="localserver-status-text">读取中…</div></div>
          <button class="btn-outline" id="btn-refresh-server">刷新</button>
        </div>
      </div>
      <div class="card">
        <div class="card-header">快速打开本地演示站</div>
        <div style="padding:0 24px 20px;display:flex;gap:10px;flex-wrap:wrap">
          <a class="btn-outline" style="text-decoration:none" href="gurt://search.web">gurt://search.web</a>
          <a class="btn-outline" style="text-decoration:none" href="gurt://lua.web">gurt://lua.web</a>
          <a class="btn-outline" style="text-decoration:none" href="gurt://gurted.web">gurt://gurted.web</a>
          <a class="btn-outline" style="text-decoration:none" href="gurt://dns.web">gurt://dns.web</a>
        </div>
        <div class="crumb-box">想用自己的 GURT 网站目录测试？在项目根目录运行：<br><span class="mono">npm run server -- --dir ./mysite --domain hello.web --dns-port 14878</span><br>然后在上方添加本地记录 <span class="mono">hello.web → 127.0.0.1</span>，或者直接访问 <span class="mono">gurt://127.0.0.1:端口</span>。</div>
      </div>
    </section>

    <!-- 关于 -->
    <section class="panel" id="panel-about">
      <div class="card">
        <div class="row" style="padding:24px">
          <div style="display:flex;align-items:center;gap:18px">
            <img src="${getLogoDataUri()}" style="width:56px;height:56px" alt="">
            <div>
              <div style="font-size:22px;font-weight:500">Flumi Plus</div>
              <div class="row-sub">GURT:// Wayfinder · Chrome 界面三平台版</div>
            </div>
          </div>
        </div>
        <div class="row-col mono" id="version-info">版本加载中…</div>
        <div class="row">
          <div><div class="row-title">GURT 协议实现</div><div class="row-sub">兼容 outpoot/gurted 协议规范（GURT/1.0 · 端口 4878 · TLS 1.3 ALPN GURT/1.0）</div></div>
          <button class="btn-outline" id="btn-open-repo">访问官方仓库</button>
        </div>
      </div>
    </section>

  </div></main>
</div>
${toastScript()}
<script>
(function() {
  var TITLES = {
    gurt: 'GURT 网络', appearance: '外观', search: '搜索引擎', privacy: '隐私与安全',
    you: '用户与行为', downloads: '下载', server: '本地开发服务器', about: '关于 Flumi Plus'
  };
  var currentTab = (location.hash || '').replace('#', '') || 'gurt';
  if (!TITLES[currentTab]) currentTab = 'gurt';

  function switchTab(tab) {
    if (!TITLES[tab]) tab = 'gurt';
    currentTab = tab;
    document.querySelectorAll('.nav-item').forEach(function(el) {
      el.classList.toggle('active', el.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('.panel').forEach(function(el) {
      el.classList.toggle('active', el.id === 'panel-' + tab);
    });
    document.getElementById('page-title').textContent = TITLES[tab];
    history.replaceState(null, '', '#' + tab);
    if (tab === 'server') refreshLocalServer();
    if (tab === 'privacy') { refreshBypass(); refreshCAs(); }
  }
  document.querySelectorAll('.nav-item').forEach(function(el) {
    el.addEventListener('click', function() { switchTab(el.getAttribute('data-tab')); });
  });

  function $(id) { return document.getElementById(id); }
  function val(id) { return $(id).value; }
  function saveSettings(patch, msg) {
    return window.flumiApi.invoke('settings:set', patch).then(function(s) {
      if (s) applySettingsToForm(s);
      showToast(msg || '设置已保存');
      return s;
    });
  }

  var SE_PRESETS = [
    { name: 'Ringle（GURT 内置搜索）', url: 'gurt://search.web?q=' },
    { name: 'Google', url: 'https://www.google.com/search?q=%s' },
    { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
    { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
    { name: '百度', url: 'https://www.baidu.com/s?wd=%s' }
  ];

  function renderSePresets(curUrl) {
    var wrap = $('se-list');
    wrap.innerHTML = '';
    SE_PRESETS.forEach(function(p) {
      var label = document.createElement('label');
      label.className = 'radio-line';
      var checked = curUrl === p.url ? 'checked' : '';
      label.innerHTML = '<input type="radio" name="sePreset" value="' + p.url.replace(/"/g, '&quot;') + '" ' + checked + '><div class="row-title">' + p.name + '</div>';
      label.querySelector('input').addEventListener('change', function() {
        saveSettings({ searchEngineUrl: p.url }, '默认搜索引擎已更改为 ' + p.name);
      });
      wrap.appendChild(label);
    });
  }

  function applySettingsToForm(s) {
    document.querySelectorAll('input[name="dnsMode"]').forEach(function(r) { r.checked = r.value === s.dnsMode; });
    document.querySelectorAll('input[name="proxyMode"]').forEach(function(r) { r.checked = r.value === s.proxyMode; });
    document.querySelectorAll('input[name="uaMode"]').forEach(function(r) { r.checked = r.value === s.userAgentMode; });
    document.querySelectorAll('input[name="startupBehavior"]').forEach(function(r) { r.checked = r.value === s.startupBehavior; });
    $('customDnsServer').value = s.customDnsServer || '';
    $('upstreamDnsServer').value = s.upstreamDnsServer || '';
    $('proxyUrl').value = s.proxyUrl || '';
    $('themeSelect').value = s.theme || 'system';
    $('showBookmarksBar').checked = !!s.showBookmarksBar;
    $('openHttpExternal').checked = !!s.openHttpExternal;
    $('verifyTls').checked = s.verifyTls !== false;
    $('luaEnabled').checked = s.luaEnabled !== false;
    $('startupUrl').value = s.startupUrl || '';
    $('downloadConfirmation').checked = !!s.downloadConfirmation;
    $('dl-dir-text').textContent = s.downloadDir || '';
    $('localServerEnabled').checked = !!s.localServerEnabled;
    $('localServerPort').value = s.localServerPort || 4878;
    $('searchEngineUrl').value = s.searchEngineUrl || '';
    renderSePresets(s.searchEngineUrl || 'gurt://search.web?q=');
  }

  function refreshDnsStatus() {
    window.flumiApi.invoke('dns:status').then(function(st) {
      if (!st) return;
      $('eff-dns-server').textContent = st.effectiveServer || '-';
      var pill = $('upstream-pill');
      var det = $('upstream-detail');
      var up = st.upstream || {};
      if (up.checking) {
        pill.innerHTML = '<span class="dot amber"></span>正在检测…';
      } else if (up.ok) {
        pill.innerHTML = '<span class="dot green"></span>上游可达 · ' + (up.latencyMs || 0) + ' ms';
        det.textContent = '上次检测时间：' + new Date(up.checkedAt || Date.now()).toLocaleTimeString() + '。上游 GURT DNS 正常响应加密查询。';
      } else if (up.error) {
        pill.innerHTML = '<span class="dot red"></span>上游暂时无响应';
        det.textContent = '检测详情：' + up.error + '（若使用“内置本地解析器”，内置演示域名和本地记录仍可正常访问；可在上方启用代理后重试）。';
      }
      refreshRecords();
    }).catch(function(){});
  }

  function refreshRecords() {
    window.flumiApi.invoke('dns:records:get').then(function(data) {
      var user = (data && data.user) || {};
      var builtin = (data && data.builtin) || [];
      var rows = [];
      Object.keys(user).forEach(function(d) {
        rows.push({ domain: d, value: user[d], src: '用户', deletable: true });
      });
      builtin.forEach(function(d) {
        if (!Object.prototype.hasOwnProperty.call(user, d)) rows.push({ domain: d, value: '127.0.0.1', src: '内置', deletable: false });
      });
      var tb = $('dns-records-body');
      if (!rows.length) { tb.innerHTML = '<tr><td colspan="4" class="muted">暂无记录</td></tr>'; return; }
      tb.innerHTML = rows.map(function(r) {
        return '<tr><td class="mono">' + escHtml(r.domain) + '</td><td class="mono">' + escHtml(String(r.value)) + '</td><td class="muted" style="font-size:12px">' + r.src + '</td><td>' +
          (r.deletable ? '<button class="icon-btn" data-del-rec="' + escHtml(r.domain) + '" title="删除">×</button>' : '') + '</td></tr>';
      }).join('');
      tb.querySelectorAll('[data-del-rec]').forEach(function(b) {
        b.onclick = function() {
          window.flumiApi.invoke('dns:records:remove', b.getAttribute('data-del-rec')).then(function() {
            showToast('已删除解析记录');
            refreshRecords();
          });
        };
      });
    });
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function refreshLocalServer() {
    window.flumiApi.invoke('localserver:status').then(function(st) {
      if (!st) return;
      $('localserver-status-text').textContent = st.running
        ? ('运行中 · 监听 127.0.0.1:' + st.port + '（内置域名自动连接此端口）')
        : '未运行（可在上方开启）';
    });
  }

  function refreshBypass() {
    window.flumiApi.invoke('certs:bypass:list').then(function(list) {
      list = list || [];
      $('bypass-list').innerHTML = list.length ? list.map(function(h){ return '<div class="mono" style="padding:4px 0">• ' + escHtml(h) + '</div>'; }).join('') : '暂无放行记录';
    });
  }

  function refreshCAs() {
    window.flumiApi.invoke('certs:list').then(function(list) {
      list = list || [];
      $('ca-list').innerHTML = list.map(function(c) {
        return '<div style="padding:10px 0;border-bottom:1px solid var(--border-light);display:flex;align-items:center;justify-content:space-between;gap:10px">' +
          '<div style="min-width:0"><div style="font-size:13.5px;font-weight:500;word-break:break-all">' + escHtml(c.name) + '</div><div class="row-sub mono" style="margin-top:3px">有效期至 ' + escHtml(String(c.validTo || '').slice(0, 16)) + (c.builtin ? ' · 内置' : ' · 用户导入') + '</div></div>' +
          (c.builtin ? '<span class="pill-badge">内置信任</span>' : '<button class="btn-danger-text" data-ca-id="' + escHtml(c.id) + '">移除</button>') +
          '</div>';
      }).join('') || '<div class="row-sub">暂无 CA</div>';
      $('ca-list').querySelectorAll('[data-ca-id]').forEach(function(btn) {
        btn.onclick = function() {
          window.flumiApi.invoke('certs:remove', btn.getAttribute('data-ca-id')).then(function() { showToast('已移除证书'); refreshCAs(); });
        };
      });
    });
  }

  // Bindings
  document.querySelectorAll('input[name="dnsMode"]').forEach(function(r) {
    r.addEventListener('change', function() { if (r.checked) saveSettings({ dnsMode: r.value }, 'DNS 模式已切换').then(refreshDnsStatus); });
  });
  $('btn-save-custom-dns').onclick = function() { saveSettings({ dnsMode: 'custom', customDnsServer: val('customDnsServer').trim() }, '已保存自定义 DNS 服务器').then(refreshDnsStatus); };
  $('btn-save-upstream').onclick = function() { saveSettings({ upstreamDnsServer: val('upstreamDnsServer').trim() }, '已保存上游 DNS').then(refreshDnsStatus); };
  $('btn-test-upstream').onclick = function() {
    var pill = $('upstream-pill');
    pill.innerHTML = '<span class="dot amber"></span>正在连接测试…';
    window.flumiApi.invoke('dns:upstream:test', true).then(function(res) {
      if (res && res.ok) {
        pill.innerHTML = '<span class="dot green"></span>连接成功 · ' + res.latencyMs + ' ms';
        $('upstream-detail').textContent = '上游服务器响应正常，解析到 ' + (res.recordsCount || 0) + ' 条记录。';
      } else {
        pill.innerHTML = '<span class="dot red"></span>上游暂时无响应';
        $('upstream-detail').textContent = '连接失败原因：' + ((res && res.error) || '超时或被拒绝') + '。建议使用“内置本地解析器”并开启系统代理，或添加本地域名映射。';
      }
    });
  };
  $('btn-add-record').onclick = function() {
    var d = val('new-rec-domain').trim().toLowerCase().replace(/^gurt:\\/\\//, '').replace(/\\/.*/, '');
    var v = val('new-rec-value').trim();
    if (!d || !v) { showToast('请填写域名和解析目标'); return; }
    window.flumiApi.invoke('dns:records:add', { domain: d, value: v }).then(function() {
      $('new-rec-domain').value = ''; $('new-rec-value').value = '';
      showToast('已添加 DNS 记录 ' + d);
      refreshRecords();
    });
  };
  document.querySelectorAll('input[name="proxyMode"]').forEach(function(r) {
    r.addEventListener('change', function() { if (r.checked) saveSettings({ proxyMode: r.value }, '代理模式已更新'); });
  });
  $('btn-save-proxy').onclick = function() { saveSettings({ proxyUrl: val('proxyUrl').trim() }, '代理地址已保存'); };
  $('themeSelect').onchange = function() {
    var t = val('themeSelect');
    if (window.__applyFlumiTheme) window.__applyFlumiTheme(t);
    saveSettings({ theme: t });
  };
  $('showBookmarksBar').onchange = function() { saveSettings({ showBookmarksBar: $('showBookmarksBar').checked }); };
  $('openHttpExternal').onchange = function() { saveSettings({ openHttpExternal: $('openHttpExternal').checked }); };
  document.querySelectorAll('input[name="uaMode"]').forEach(function(r) {
    r.addEventListener('change', function() { if (r.checked) saveSettings({ userAgentMode: r.value }, 'User-Agent 模式已保存'); });
  });
  $('btn-save-se').onclick = function() {
    var u = val('searchEngineUrl').trim();
    if (!u) { showToast('请输入搜索 URL'); return; }
    saveSettings({ searchEngineUrl: u }, '搜索引擎已保存');
  };
  $('verifyTls').onchange = function() { saveSettings({ verifyTls: $('verifyTls').checked }, $('verifyTls').checked ? '已开启 TLS 证书验证' : '已关闭 TLS 证书验证'); };
  $('btn-clear-bypass').onclick = function() { window.flumiApi.invoke('certs:bypass:clear').then(function() { showToast('已清除放行记录'); refreshBypass(); }); };
  $('btn-import-ca').onclick = function() {
    window.flumiApi.invoke('certs:importDialog').then(function(res) {
      if (res && res.ok) { showToast('CA 证书导入成功'); refreshCAs(); }
      else if (res && res.error && res.error !== '已取消') showToast('导入失败：' + res.error);
    });
  };
  $('btn-clear-dns-cache').onclick = function() { window.flumiApi.invoke('dns:cache:clear').then(function() { showToast('DNS 缓存已清空'); }); };
  $('btn-clear-index').onclick = function() { window.flumiApi.invoke('search:index:clear').then(function() { showToast('搜索索引已重置'); }); };
  $('luaEnabled').onchange = function() { saveSettings({ luaEnabled: $('luaEnabled').checked }, 'Lua 运行时设置已更新（刷新生效）'); };
  document.querySelectorAll('input[name="startupBehavior"]').forEach(function(r) {
    r.addEventListener('change', function() { if (r.checked) saveSettings({ startupBehavior: r.value }); });
  });
  $('btn-save-startup').onclick = function() { saveSettings({ startupUrl: val('startupUrl').trim(), startupBehavior: 'url' }, '启动页已保存'); };
  $('downloadConfirmation').onchange = function() { saveSettings({ downloadConfirmation: $('downloadConfirmation').checked }); };
  $('btn-choose-dl').onclick = function() {
    window.flumiApi.invoke('dialog:chooseDirectory').then(function(dir) {
      if (dir) { $('dl-dir-text').textContent = dir; saveSettings({ downloadDir: dir }); }
    });
  };
  $('localServerEnabled').onchange = function() { saveSettings({ localServerEnabled: $('localServerEnabled').checked }, '本地服务器设置已更新').then(refreshLocalServer); };
  $('btn-restart-server').onclick = function() {
    var p = parseInt(val('localServerPort'), 10) || 4878;
    window.flumiApi.invoke('localserver:restart', { port: p, enabled: true }).then(function(st) {
      applySettingsToForm(Object.assign({}, { localServerPort: p }, {}));
      $('localServerPort').value = p;
      refreshLocalServer();
      showToast('本地 GURT 服务器已重启' + (st && st.port ? '（端口 ' + st.port + '）' : ''));
    });
  };
  $('btn-refresh-server').onclick = refreshLocalServer;
  $('btn-open-repo').onclick = function() { window.flumiApi.invoke('app:openExternal', 'https://github.com/outpoot/gurted'); };

  switchTab(currentTab);
  window.flumiApi.invoke('settings:get').then(applySettingsToForm).then(refreshDnsStatus);
  window.flumiApi.invoke('dns:upstream:test', false).then(function() { refreshDnsStatus(); });
  window.flumiApi.invoke('app:version').then(function(v) {
    if (v) $('version-info').innerHTML = '版本 ' + escHtml(v.version || '1.0.0') + '<br>Chromium ' + escHtml(v.chromium || '') + ' · Electron ' + escHtml(v.electron || '') + '<br>操作系统：' + escHtml(v.platform || '');
  });
})();
</script>
${themeBootstrapScript()}
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// History, Bookmarks, Downloads, DNS, Version, View Source
// ---------------------------------------------------------------------------

function subPageShell(title, subtitle, bodyHtml, extraCss = '', extraScript = '') {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${esc(title)} - Flumi Plus</title>
<link rel="icon" href="${getLogoDataUri()}">
<style>
${BASE_CSS}
.header { height: 64px; display: flex; align-items: center; padding: 0 24px; border-bottom: 1px solid var(--border-light); gap: 14px; background: var(--bg); position: sticky; top: 0; z-index: 10; }
.header-icon { width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; color: var(--accent); font-size: 20px; }
.header-title { font-size: 20px; font-weight: 400; color: var(--text); white-space: nowrap; }
.header-search { flex: 1; max-width: 560px; margin: 0 auto; position: relative; }
.header-search input { width: 100%; background: var(--bg-input); border: none; border-radius: 20px; padding: 9px 16px 9px 38px; font-size: 14px; box-shadow: none; }
.header-search input:focus { background: var(--bg-elevated); box-shadow: 0 1px 4px rgba(60,64,67,0.25); border-color: transparent; }
.header-search .s-icon { position: absolute; left: 12px; top: 9px; color: var(--text-secondary); font-size: 15px; }
.header-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.content { max-width: 860px; margin: 0 auto; padding: 22px 28px 60px; }
.section-label { font-size: 13px; font-weight: 500; color: var(--text-secondary); margin: 20px 4px 10px; }
.list-card { background: var(--bg-elevated); border: 1px solid var(--border-light); border-radius: 14px; overflow: hidden; }
.list-item { display: flex; align-items: center; gap: 14px; padding: 11px 16px; border-bottom: 1px solid var(--border-light); min-height: 52px; }
.list-item:last-child { border-bottom: none; }
.list-item:hover { background: var(--bg-secondary); }
.fav-circle { width: 28px; height: 28px; border-radius: 50%; background: var(--bg-input); display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 600; color: var(--text-secondary); flex-shrink: 0; overflow: hidden; }
.fav-circle img { width: 18px; height: 18px; }
.item-main { flex: 1; min-width: 0; cursor: pointer; }
.item-title { color: var(--text); font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.item-url { color: var(--text-secondary); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.item-time { color: var(--text-secondary); font-size: 12px; width: 92px; text-align: right; flex-shrink: 0; font-variant-numeric: tabular-nums; }
.empty { text-align: center; padding: 64px 20px; color: var(--text-secondary); }
.empty svg { width: 56px; height: 56px; color: var(--border); margin-bottom: 12px; }
${extraCss}
</style>
</head>
<body>
<div class="header">
  <div class="header-icon"><img src="${getLogoDataUri()}" style="width:26px;height:26px" alt=""></div>
  <div class="header-title">${esc(title)}</div>
  ${subtitle !== null ? `<div class="header-search"><span class="s-icon">⌕</span><input type="search" id="page-search" placeholder="搜索${esc(subtitle)}…"></div>` : '<div style="flex:1"></div>'}
  <div class="header-actions" id="header-actions"></div>
</div>
<div class="content">${bodyHtml}</div>
${themeBootstrapScript()}
${toastScript()}
<script>
function escHtml(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function openUrl(u, newTab) {
  if (newTab) { window.open(u, '_blank'); }
  else location.href = u;
}
</script>
${extraScript}
</body>
</html>`;
}

function renderHistoryPage() {
  return subPageShell('历史记录', '历史记录', `
    <div id="history-list"><div class="empty">加载中…</div></div>
  `, '', `<script>
(function() {
  var allItems = [];
  var query = '';
  var actions = document.getElementById('header-actions');
  var btnClear = document.createElement('button');
  btnClear.className = 'btn-outline';
  btnClear.textContent = '清除浏览数据';
  btnClear.onclick = function() {
    if (confirm('确定要清除全部浏览历史记录吗？此操作无法撤销。')) {
      window.flumiApi.invoke('history:clear').then(function() { load(); showToast('浏览历史已清除'); });
    }
  };
  actions.appendChild(btnClear);

  function fmtGroup(ts) {
    var d = new Date(ts), now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (day === today) return '今天';
    if (day === today - 86400000) return '昨天';
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function fmtTime(ts) {
    var d = new Date(ts);
    return String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
  }

  function render() {
    var wrap = document.getElementById('history-list');
    var filtered = allItems.filter(function(it) {
      if (!query) return true;
      return (it.url || '').toLowerCase().indexOf(query) !== -1 || (it.title || '').toLowerCase().indexOf(query) !== -1;
    });
    if (!filtered.length) {
      wrap.innerHTML = '<div class="empty">' + (query ? '没有匹配的历史记录' : '暂无浏览历史记录') + '<div style="margin-top:10px;font-size:12px">访问 gurt:// 网站后会自动显示在这里</div></div>';
      return;
    }
    var groups = {};
    var order = [];
    filtered.forEach(function(it) {
      var g = fmtGroup(it.visitTime);
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(it);
    });
    wrap.innerHTML = order.map(function(g) {
      return '<div class="section-label">' + escHtml(g) + '</div><div class="list-card">' + groups[g].map(function(it) {
        var letter = ((it.title || it.url || 'G').trim()[0] || 'G').toUpperCase();
        return '<div class="list-item">' +
          '<div class="fav-circle">' + (it.favicon ? '<img src="' + escHtml(it.favicon) + '" onerror="this.style.display=\\'none\\'">' : escHtml(letter)) + '</div>' +
          '<div class="item-main" data-url="' + escHtml(it.url) + '">' +
            '<div class="item-title">' + escHtml(it.title || it.url) + '</div>' +
            '<div class="item-url">' + escHtml(it.url) + '</div>' +
          '</div>' +
          '<div class="item-time">' + fmtTime(it.visitTime) + '</div>' +
          '<button class="icon-btn" data-rm="' + escHtml(it.id) + '" title="从历史记录中移除">×</button>' +
        '</div>';
      }).join('') + '</div>';
    }).join('');

    wrap.querySelectorAll('[data-url]').forEach(function(el) {
      el.onclick = function(e) { openUrl(el.getAttribute('data-url'), e.ctrlKey || e.metaKey); };
    });
    wrap.querySelectorAll('[data-rm]').forEach(function(b) {
      b.onclick = function() {
        window.flumiApi.invoke('history:remove', b.getAttribute('data-rm')).then(load);
      };
    });
  }
  function load() {
    window.flumiApi.invoke('history:list', query).then(function(items) { allItems = items || []; render(); });
  }
  document.getElementById('page-search').addEventListener('input', function(e) {
    query = e.target.value.trim().toLowerCase();
    render();
  });
  load();
  setInterval(load, 4000);
})();
</script>`);
}

function renderBookmarksPage() {
  return subPageShell('书签管理器', '书签', `
    <div id="bm-list"><div class="empty">加载中…</div></div>
  `, '', `<script>
(function() {
  var all = [];
  var query = '';
  var actions = document.getElementById('header-actions');
  var btnAdd = document.createElement('button');
  btnAdd.className = 'btn-outline';
  btnAdd.textContent = '+ 添加新书签';
  btnAdd.onclick = function() {
    var url = prompt('输入书签网址（如 gurt://lua.web）：', 'gurt://');
    if (!url) return;
    var title = prompt('输入书签名称：', url) || url;
    window.flumiApi.invoke('bookmarks:add', { title: title, url: url, folder: '' }).then(function() { load(); showToast('书签已添加'); });
  };
  actions.appendChild(btnAdd);

  function render() {
    var wrap = document.getElementById('bm-list');
    var filtered = all.filter(function(b) {
      if (!query) return true;
      return (b.title || '').toLowerCase().indexOf(query) !== -1 || (b.url || '').toLowerCase().indexOf(query) !== -1;
    });
    if (!filtered.length) { wrap.innerHTML = '<div class="empty">' + (query ? '没有匹配的书签' : '暂无书签，点击右上角“添加新书签”') + '</div>'; return; }
    var folders = {};
    var order = [];
    filtered.forEach(function(b) {
      var f = b.folder || '书签栏';
      if (!folders[f]) { folders[f] = []; order.push(f); }
      folders[f].push(b);
    });
    wrap.innerHTML = order.map(function(f) {
      return '<div class="section-label">📁 ' + escHtml(f) + ' (' + folders[f].length + ')</div><div class="list-card">' + folders[f].map(function(b) {
        var letter = ((b.title || b.url || 'B').trim()[0] || 'B').toUpperCase();
        return '<div class="list-item">' +
          '<div class="fav-circle" style="color:#0b57d0;font-weight:700">' + escHtml(letter) + '</div>' +
          '<div class="item-main" data-url="' + escHtml(b.url) + '"><div class="item-title">' + escHtml(b.title || b.url) + '</div><div class="item-url">' + escHtml(b.url) + '</div></div>' +
          '<button class="btn-text" data-edit="' + escHtml(b.id) + '">修改</button>' +
          '<button class="icon-btn" data-del="' + escHtml(b.id) + '" title="删除">×</button>' +
        '</div>';
      }).join('') + '</div>';
    }).join('');

    wrap.querySelectorAll('[data-url]').forEach(function(el) {
      el.onclick = function(e) { openUrl(el.getAttribute('data-url'), true || e.ctrlKey); };
    });
    wrap.querySelectorAll('[data-del]').forEach(function(b) {
      b.onclick = function() { window.flumiApi.invoke('bookmarks:remove', b.getAttribute('data-del')).then(load); };
    });
    wrap.querySelectorAll('[data-edit]').forEach(function(b) {
      b.onclick = function() {
        var id = b.getAttribute('data-edit');
        var item = all.find(function(x) { return x.id === id; });
        if (!item) return;
        var t = prompt('修改书签名称：', item.title);
        if (t === null) return;
        var u = prompt('修改书签网址：', item.url);
        if (u === null) return;
        window.flumiApi.invoke('bookmarks:update', { id: id, patch: { title: t || item.title, url: u || item.url } }).then(load);
      };
    });
  }
  function load() { window.flumiApi.invoke('bookmarks:list').then(function(items) { all = items || []; render(); }); }
  document.getElementById('page-search').addEventListener('input', function(e) { query = e.target.value.trim().toLowerCase(); render(); });
  load();
})();
</script>`);
}

function renderDownloadsPage() {
  return subPageShell('下载内容', '下载记录', `
    <div id="dl-list"><div class="empty">加载中…</div></div>
  `, `
  .progress-track { height: 4px; background: var(--bg-input); border-radius: 2px; overflow: hidden; margin-top: 6px; }
  .progress-bar { height: 100%; background: var(--accent); transition: width .2s; }
  `, `<script>
(function() {
  var items = [];
  var query = '';
  var actions = document.getElementById('header-actions');
  var btnClear = document.createElement('button');
  btnClear.className = 'btn-outline';
  btnClear.textContent = '全部清除';
  btnClear.onclick = function() { window.flumiApi.invoke('downloads:clear').then(function() { load(); showToast('已清除下载记录'); }); };
  actions.appendChild(btnClear);

  function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024*1024) return (n/1024).toFixed(1) + ' KB';
    return (n/1024/1024).toFixed(2) + ' MB';
  }
  function render() {
    var wrap = document.getElementById('dl-list');
    var filtered = items.filter(function(d) { return !query || (d.filename || '').toLowerCase().indexOf(query) !== -1 || (d.url || '').toLowerCase().indexOf(query) !== -1; });
    if (!filtered.length) { wrap.innerHTML = '<div class="empty">暂无下载记录<br><div style="font-size:12px;margin-top:8px">在 GURT 网页中点击下载链接即可开始下载</div></div>'; return; }
    wrap.innerHTML = '<div class="list-card">' + filtered.map(function(d) {
      var stText = d.state === 'progressing' ? '下载中…' : (d.state === 'completed' ? '已完成' : (d.state === 'cancelled' ? '已取消' : '已中断'));
      var stColor = d.state === 'completed' ? 'var(--green)' : (d.state === 'progressing' ? 'var(--accent)' : 'var(--danger)');
      var pct = d.totalBytes > 0 ? Math.min(100, Math.round(d.receivedBytes / d.totalBytes * 100)) : 0;
      return '<div class="list-item" style="align-items:flex-start;padding:14px 18px">' +
        '<div class="fav-circle" style="margin-top:2px">📄</div>' +
        '<div class="item-main">' +
          '<div style="display:flex;justify-content:space-between;gap:12px"><span class="item-title" style="font-weight:500">' + escHtml(d.filename || '未知文件') + '</span><span style="font-size:12px;color:' + stColor + ';font-weight:500">' + stText + (d.state === 'progressing' ? ' · ' + fmtSize(d.receivedBytes) + (d.totalBytes ? ' / ' + fmtSize(d.totalBytes) : '') : '') + '</span></div>' +
          '<div class="item-url">' + escHtml(d.url || '') + '</div>' +
          (d.state === 'progressing' ? '<div class="progress-track"><div class="progress-bar" style="width:' + pct + '%"></div></div>' : '') +
          '<div style="margin-top:8px;display:flex;gap:6px">' +
            (d.state === 'progressing' ? '<button class="btn-text" data-cancel="' + escHtml(d.id) + '">取消</button>' : '') +
            (d.state === 'completed' ? '<button class="btn-text" data-open="' + escHtml(d.id) + '">打开文件</button><button class="btn-text" data-folder="' + escHtml(d.id) + '">在文件夹中显示</button>' : '') +
            '<span class="muted" style="font-size:12px;margin-left:auto">' + fmtSize(d.totalBytes || d.receivedBytes) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('') + '</div>';

    wrap.querySelectorAll('[data-open]').forEach(function(b) { b.onclick = function() { window.flumiApi.invoke('downloads:open', b.getAttribute('data-open')); }; });
    wrap.querySelectorAll('[data-folder]').forEach(function(b) { b.onclick = function() { window.flumiApi.invoke('downloads:showInFolder', b.getAttribute('data-folder')); }; });
    wrap.querySelectorAll('[data-cancel]').forEach(function(b) { b.onclick = function() { window.flumiApi.invoke('downloads:cancel', b.getAttribute('data-cancel')); }; });
  }
  function load() { window.flumiApi.invoke('downloads:list').then(function(list) { items = list || []; render(); }); }
  document.getElementById('page-search').addEventListener('input', function(e) { query = e.target.value.trim().toLowerCase(); render(); });
  load();
  setInterval(load, 1200);
})();
</script>`);
}

function renderDnsPage() {
  return subPageShell('GURT DNS 控制台', null, `
    <div class="grid" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin-top:8px">
      <div class="card" style="margin-bottom:0">
        <div class="card-header" style="font-size:15px">本地解析器状态</div>
        <div class="row-col" id="dns-status-box" style="border-bottom:none"><div class="muted">读取中…</div></div>
      </div>
      <div class="card" style="margin-bottom:0">
        <div class="card-header" style="font-size:15px">上游公共 DNS 健康状态</div>
        <div class="row-col" style="border-bottom:none">
          <div id="upstream-box" class="muted">读取中…</div>
          <div style="margin-top:14px;display:flex;gap:8px">
            <button class="btn-primary" id="btn-probe-upstream">立即测试上游</button>
            <button class="btn-outline" id="btn-use-local">切换到内置解析器</button>
          </div>
          <div class="row-sub" style="margin-top:12px">官方公共 DNS 地址：<span class="mono">135.125.163.131:4878</span>。若直连不通，可在 <a href="flumi://settings#gurt">GURT 网络设置</a> 中配置代理或保持“内置本地解析器”模式。</div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:20px">
      <div class="card-header">域名解析测试器</div>
      <div class="row-col">
        <div style="display:flex;gap:10px">
          <input type="text" id="resolve-input" placeholder="输入要解析的域名，如 search.web 或 lua.web" value="search.web" style="flex:1">
          <button class="btn-primary" id="btn-resolve">解析</button>
          <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--text-secondary)"><input type="checkbox" id="resolve-ignore-ov">忽略本地覆盖</label>
        </div>
        <div id="resolve-result" style="margin-top:14px"></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">本地域名解析记录（增删即时生效）</div>
      <div style="padding:0 24px 16px;max-height:280px;overflow-y:auto">
        <table style="width:100%;border-collapse:collapse;font-size:13px" id="dns-rec-table"></table>
      </div>
      <div style="padding:0 24px 20px;display:flex;gap:8px;flex-wrap:wrap">
        <input type="text" id="rec-d" placeholder="域名 如 demo2.web" style="flex:1;min-width:140px">
        <input type="text" id="rec-v" placeholder="IP 或 cname:目标 或 域名" style="flex:1;min-width:150px">
        <button class="btn-primary" id="btn-add-rec">添加</button>
      </div>
    </div>

    <div class="card">
      <div class="row">
        <div><div class="card-header" style="padding:0;font-size:15px">DNS 缓存</div><div class="row-sub" id="cache-count-text">-</div></div>
        <button class="btn-outline" id="btn-clear-cache">清空 DNS 缓存</button>
      </div>
      <div id="cache-table" style="padding:0 24px 18px;max-height:220px;overflow-y:auto;font-size:12.5px"></div>
    </div>
  `, `
  @media (max-width: 820px) { .grid { grid-template-columns: 1fr !important; } }
  `, `<script>
(function() {
  function $(id){ return document.getElementById(id); }
  function escH(s){ return escHtml(s); }
  function fmtDur(ms){ return ms != null ? (ms + ' ms') : '-'; }

  function refreshAll() {
    window.flumiApi.invoke('dns:status').then(function(st) {
      if (!st) return;
      $('dns-status-box').innerHTML =
        '<div style="display:grid;grid-template-columns:130px 1fr;gap:8px;font-size:13px">' +
        '<span class="muted">当前模式</span><span>' + (st.mode === 'local' ? '内置本地解析器（推荐）' : st.mode === 'public' ? '官方公共 DNS' : '自定义 DNS') + '</span>' +
        '<span class="muted">当前生效地址</span><span class="mono">' + escH(st.effectiveServer) + '</span>' +
        '<span class="muted">本地 DNS 服务</span><span>' + (st.localRunning ? '<span class="dot green"></span> 运行中 (127.0.0.1:' + escH(st.localPort) + ')' : '<span class="dot gray"></span> 未启用') + '</span>' +
        '<span class="muted">本地 GURT 服务器</span><span>' + (st.localServerRunning ? '<span class="dot green"></span> 运行中 (端口 ' + escH(st.localServerPort) + ')' : '<span class="dot gray"></span> 未运行') + '</span>' +
        '<span class="muted">累计解析 / 缓存命中</span><span>' + (st.stats ? (st.stats.queries + ' / ' + st.stats.cacheHits) : '-') + '</span>' +
        '</div>';

      renderUpstream(st.upstream || {});
      refreshRecords();
      refreshCache();
    });
  }

  function renderUpstream(up) {
    var box = $('upstream-box');
    if (up.ok) {
      box.innerHTML = '<span class="pill-badge" style="background:rgba(52,168,83,0.14);color:var(--green)"><span class="dot green"></span>可达 · ' + (up.latencyMs || 0) + ' ms</span><div class="row-sub" style="margin-top:10px">最近检测：' + new Date(up.checkedAt || Date.now()).toLocaleTimeString() + '（返回 ' + (up.recordsCount || 0) + ' 条记录）</div>';
    } else if (up.error) {
      box.innerHTML = '<span class="pill-badge" style="color:var(--danger)"><span class="dot red"></span>当前无响应 / 超时</span><div class="row-sub" style="margin-top:10px">错误信息：<span class="mono">' + escH(up.error) + '</span></div><div class="row-sub">公共 DNS 端口若暂时关闭，本地解析器模式不受影响（内置域名正常访问）。</div>';
    } else {
      box.textContent = '尚未测试，点击“立即测试上游”开始检测。';
    }
  }

  $('btn-probe-upstream').onclick = function() {
    $('upstream-box').innerHTML = '<span class="pill-badge"><span class="dot amber"></span>正在通过 GURT 协议查询上游 DNS…</span>';
    window.flumiApi.invoke('dns:upstream:test', true).then(function(res) {
      renderUpstream(res || {});
    });
  };

  $('btn-use-local').onclick = function() {
    window.flumiApi.invoke('settings:set', { dnsMode: 'local' }).then(function() { showToast('已切换到内置本地解析器'); refreshAll(); });
  };

  function doResolve() {
    var d = $('resolve-input').value.trim();
    if (!d) return;
    $('resolve-result').innerHTML = '<div class="muted">正在查询…</div>';
    var t0 = performance.now();
    window.flumiApi.invoke('dns:resolveTest', { domain: d, ignoreOverrides: $('resolve-ignore-ov').checked }).then(function(r) {
      var dt = Math.round(performance.now() - t0);
      if (r && r.ok) {
        $('resolve-result').innerHTML = '<div style="background:rgba(52,168,83,0.09);border:1px solid rgba(52,168,83,0.3);border-radius:10px;padding:14px 16px">' +
          '<div style="font-size:15px;font-weight:600;color:var(--green)">解析成功</div>' +
          '<div style="margin-top:8px">IP 地址：<span class="mono" style="font-size:15px;font-weight:600">' + escH(r.ip) + '</span></div>' +
          '<div class="row-sub">耗时 ' + dt + ' ms · 来源：' + escH(r.source || 'resolver') + '</div>' +
          '<div style="margin-top:10px"><a href="gurt://' + escH(d) + '">访问 gurt://' + escH(d) + ' →</a></div>' +
          '</div>';
      } else {
        $('resolve-result').innerHTML = '<div style="background:rgba(217,48,37,0.08);border:1px solid rgba(217,48,37,0.28);border-radius:10px;padding:14px 16px">' +
          '<div style="font-size:14px;font-weight:600;color:var(--danger)">解析失败</div>' +
          '<div class="row-sub" style="margin-top:6px">' + escH((r && r.error) || '未找到域名记录') + '</div>' +
          '<div class="row-sub">提示：可在下方“本地域名解析记录”为该域名添加 A 记录或 CNAME 映射。</div>' +
          '</div>';
      }
    });
  }
  $('btn-resolve').onclick = doResolve;
  $('resolve-input').addEventListener('keydown', function(e){ if (e.key === 'Enter') doResolve(); });

  function refreshRecords() {
    window.flumiApi.invoke('dns:records:get').then(function(data) {
      var user = (data && data.user) || {};
      var builtin = (data && data.builtin) || [];
      var html = '<tr style="text-align:left;color:var(--text-secondary);font-size:12px"><th style="padding:6px 0">域名</th><th>解析目标</th><th>类型</th><th style="width:48px"></th></tr>';
      Object.keys(user).forEach(function(d) {
        html += '<tr><td class="mono" style="padding:6px 0">' + escH(d) + '</td><td class="mono">' + escH(String(user[d])) + '</td><td class="muted">用户</td><td><button class="icon-btn" data-rmrec="' + escH(d) + '">×</button></td></tr>';
      });
      builtin.forEach(function(d) {
        if (!Object.prototype.hasOwnProperty.call(user, d)) html += '<tr><td class="mono" style="padding:6px 0">' + escH(d) + '</td><td class="mono">127.0.0.1</td><td class="muted">内置</td><td></td></tr>';
      });
      $('dns-rec-table').innerHTML = html;
      $('dns-rec-table').querySelectorAll('[data-rmrec]').forEach(function(b) {
        b.onclick = function() { window.flumiApi.invoke('dns:records:remove', b.getAttribute('data-rmrec')).then(refreshRecords); };
      });
    });
  }
  $('btn-add-rec').onclick = function() {
    var d = $('rec-d').value.trim().toLowerCase();
    var v = $('rec-v').value.trim();
    if (!d || !v) { showToast('请填写完整域名和目标'); return; }
    window.flumiApi.invoke('dns:records:add', { domain: d, value: v }).then(function() {
      $('rec-d').value = ''; $('rec-v').value = '';
      showToast('已保存记录'); refreshRecords();
    });
  };

  function refreshCache() {
    window.flumiApi.invoke('dns:cache:list').then(function(list) {
      list = list || [];
      $('cache-count-text').textContent = '当前共有 ' + list.length + ' 条缓存记录';
      $('cache-table').innerHTML = list.length ? '<table style="width:100%;border-collapse:collapse"><tr style="text-align:left;color:var(--text-secondary)"><th style="padding:4px">域名</th><th>IP</th><th>剩余 TTL</th><th>来源</th></tr>' + list.map(function(c) {
        return '<tr><td class="mono" style="padding:4px">' + escH(c.domain) + '</td><td class="mono">' + escH(c.ip) + '</td><td>' + (c.expiresInSec || 0) + ' s</td><td class="mono">' + escH(c.source || '-') + '</td></tr>';
      }).join('') + '</table>' : '<div class="muted">缓存为空</div>';
    });
  }
  $('btn-clear-cache').onclick = function() { window.flumiApi.invoke('dns:cache:clear').then(function() { showToast('缓存已清空'); refreshCache(); }); };

  refreshAll();
})();
</script>`);
}

function renderVersionPage() {
  return subPageShell('关于 Flumi Plus', null, `
    <div class="card" style="margin-top:20px;padding:32px;text-align:center">
      <img src="${getLogoDataUri()}" style="width:88px;height:88px" alt="">
      <h1 style="font-size:28px;font-weight:500;margin:14px 0 6px">Flumi Plus</h1>
      <div class="muted" style="font-size:14px">GURT:// Wayfinder · Chrome UI 三合一版本（Windows / macOS / Linux）</div>
    </div>
    <div class="card">
      <div class="card-header">版本信息</div>
      <div class="row-col mono" id="ver-lines" style="line-height:2;font-size:13.5px">加载中…</div>
      <div class="row">
        <div><div class="row-title">官方 GURT 项目 (gurted)</div><div class="row-sub">https://github.com/outpoot/gurted</div></div>
        <button class="btn-outline" id="btn-repo">在浏览器中打开</button>
      </div>
      <div class="row">
        <div><div class="row-title">开源许可</div><div class="row-sub">AGPL-3.0 · 基于 Chromium / Electron、Fengari (Lua VM) 与 node-html-parser 构建</div></div>
      </div>
    </div>
  `, '', `<script>
(function() {
  window.flumiApi.invoke('app:version').then(function(v) {
    if (!v) return;
    document.getElementById('ver-lines').innerHTML =
      'Flumi Plus 版本：' + escHtml(v.version) + '<br>' +
      'GURT 协议版本：GURT/' + escHtml(v.gurt || '1.0.0') + '（ALPN GURT/1.0）<br>' +
      'Chromium 内核：' + escHtml(v.chromium) + '<br>' +
      'Electron：' + escHtml(v.electron) + ' · Lua VM：Fengari 0.1.4 (Lua 5.3)<br>' +
      '运行平台：' + escHtml(v.platform) + ' (' + escHtml(v.arch || '') + ')';
  });
  document.getElementById('btn-repo').onclick = function() { window.flumiApi.invoke('app:openExternal', 'https://github.com/outpoot/gurted'); };
})();
</script>`);
}

function renderViewSourceHtml(url, rawHtml) {
  const lines = String(rawHtml || '').split(/\r?\n/);
  const lineHtml = lines.map((l, i) => `<div class="code-line"><span class="ln">${i + 1}</span><span class="lc">${esc(l) || ' '}</span></div>`).join('\n');
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>源代码 - ${esc(url)}</title>
<link rel="icon" href="${getLogoDataUri()}">
<style>
body { margin: 0; background: #fff; color: #111; font-family: Consolas, Menlo, monospace; font-size: 12.5px; }
.topbar { position: sticky; top: 0; background: #f8f9fa; border-bottom: 1px solid #dadce0; padding: 10px 16px; font-family: 'Segoe UI', sans-serif; font-size: 13px; display: flex; gap: 12px; align-items: center; z-index: 5; }
.topbar a { color: #0b57d0; text-decoration: none; }
.code-wrap { padding: 12px 0 40px; }
.code-line { display: flex; line-height: 1.55; }
.code-line:hover { background: #f1f3f4; }
.ln { width: 64px; flex-shrink: 0; text-align: right; padding-right: 16px; color: #80868b; user-select: none; border-right: 1px solid #e8eaed; margin-right: 14px; }
.lc { white-space: pre; color: #1e1e1e; }
</style>
</head>
<body>
<div class="topbar"><strong>查看网页源代码</strong><span style="color:#5f6368">${esc(url)}</span><span style="margin-left:auto;color:#5f6368">${lines.length} 行 · 原始 GURT 响应</span><a href="${esc(url)}" target="_self">返回页面</a></div>
<div class="code-wrap">${lineHtml}</div>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// GURT Error Page (Chrome style, returned with status 200 so Chromium renders it)
// ---------------------------------------------------------------------------

function renderGurtErrorPage(info = {}) {
  const code = info.code || 'ERR_CONNECTION_FAILED';
  const host = info.host || '';
  const url = info.url || (host ? `gurt://${host}` : '');
  const isCert = code.indexOf('ERR_CERT_') === 0 || info.canBypassCert;

  let title = '无法访问此网站';
  let reason = '';
  const tips = [];
  let iconSvg = `<svg width="72" height="72" viewBox="0 0 72 72"><circle cx="36" cy="36" r="33" fill="#e8f0fe"/><path d="M22 42c4-5 8-5 14-2s10 3 14-2" stroke="#5f6368" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="26" cy="28" r="3" fill="#5f6368"/><circle cx="46" cy="28" r="3" fill="#5f6368"/></svg>`;

  if (isCert) {
    title = '您的连接不是私密连接';
    reason = `攻击者可能会试图从 <b>${esc(host)}</b> 窃取您的信息（例如密码、通讯内容或信用卡信息）。`;
    iconSvg = `<svg width="72" height="72" viewBox="0 0 72 72"><circle cx="36" cy="36" r="33" fill="#fce8e6"/><path d="M36 20 L53 49 H19 Z" fill="#d93025"/><rect x="34" y="29" width="4" height="11" rx="1.5" fill="#fff"/><circle cx="36" cy="44" r="2.2" fill="#fff"/></svg>`;
  } else if (code === 'ERR_NAME_NOT_RESOLVED' || code === 'ERR_DNS_INVALID_RESPONSE') {
    reason = `找不到 <b>${esc(host)}</b> 的 GURT 服务器 IP 地址，或 GURT DNS 服务器未响应。`;
    tips.push('在 Flumi Plus 的 <a href="flumi://dns">GURT DNS 控制台</a> 中添加该域名的本地解析记录');
    tips.push('确认 GURT DNS 模式设置为“内置本地解析器”，或在设置中切换 DNS 服务器');
    tips.push('如果知道服务器的 IP，直接访问 <span class="mono">gurt://IP地址:端口</span>（默认端口 4878）');
  } else if (code === 'ERR_CONNECTION_REFUSED') {
    reason = `<b>${esc(host)}</b> 拒绝了我们的连接请求，目标端口可能没有 GURT 服务在监听。`;
    tips.push('确认目标服务器已启动 GURT 服务并监听正确端口（默认 TCP 4878）');
    tips.push('如果是本地开发服务器，请确认已在 <a href="flumi://settings#server">设置 → 本地开发服务器</a> 中开启');
  } else if (code === 'ERR_CONNECTION_TIMED_OUT' || code === 'ERR_HANDSHAKE_TIMEOUT' || code === 'ERR_TLS_TIMEOUT' || code === 'ERR_CONNECTION_CLOSED') {
    reason = `与 <b>${esc(host)}</b> 的连接超时或握手失败，服务器响应时间过长。`;
    tips.push('检查您的互联网连接、代理服务器和防火墙（可在设置中配置 GURT 代理）');
    tips.push('确认目标 GURT 服务器当前在线，且网络链路允许非标准端口通信');
    tips.push('稍后重试，或访问内置演示站 <a href="gurt://search.web">gurt://search.web</a>');
  } else if (code === 'ERR_PROTOCOL_HANDSHAKE' || code === 'ERR_TLS_FAILED' || code === 'ERR_INVALID_RESPONSE') {
    reason = `<b>${esc(host)}</b> 未按 GURT 协议规范响应（需要明文 HANDSHAKE → 101 → TLS 1.3 ALPN GURT/1.0）。`;
    tips.push('确认目标地址运行的是 GURT 服务器，而不是普通 HTTP/HTTPS 网站');
    tips.push('普通网站请使用 <span class="mono">https://</span> 前缀访问');
  } else {
    reason = `无法连接到 <b>${esc(host || '目标服务器')}</b>。`;
    tips.push('检查网络连接和 URL 地址拼写');
    tips.push('检查 <a href="flumi://settings#gurt">GURT 网络设置</a>');
  }

  const certDetailHtml = isCert ? `
    <details id="advanced-details" open style="margin-top:18px;text-align:left">
      <summary style="cursor:pointer;color:#5f6368;font-size:14px;font-weight:500;padding:6px 0;outline:none">▸ 高级 / 证书详情</summary>
      <div style="margin-top:10px;padding:12px 14px;background:#f8f9fa;border-radius:8px;font-size:12.5px;color:#3c4043;line-height:1.65">
        <div><b>证书错误码：</b><span class="mono">${esc(code)}</span></div>
        <div style="word-break:break-word"><b>详情：</b>${esc(info.message || '服务器证书未被信任的 CA 签发，或域名与证书不匹配。')}</div>
        <div style="margin-top:8px">如果这是您自己搭建的开发服务器，可以在设置中导入自签名根 CA 证书，或点击下方的继续访问按钮仅对当前主机临时放行。</div>
        <div style="margin-top:14px"><button data-gurt-action="bypass-cert" style="background:#d93025;color:#fff;border:none;border-radius:4px;padding:9px 18px;font-size:13px;font-weight:500;cursor:pointer">仍然继续前往 ${esc(host)}（不安全）</button></div>
      </div>
    </details>` : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<link rel="icon" href="${getLogoDataUri()}">
<style>
body { margin: 0; background: #ffffff; color: #202124; font-family: 'Segoe UI', Roboto, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif; }
.wrap { max-width: 560px; margin: 11vh auto 40px; padding: 0 28px; }
h1 { font-size: 26px; font-weight: 500; margin: 24px 0 16px; letter-spacing: -0.2px; }
p.reason { font-size: 15px; color: #5f6368; line-height: 1.6; margin: 0 0 16px; }
p.reason b { color: #3c4043; font-weight: 600; }
.err-code { font-size: 13px; font-weight: 600; color: #80868b; letter-spacing: 0.2px; margin-bottom: 22px; }
.try-box { font-size: 14px; color: #5f6368; line-height: 1.85; margin-bottom: 28px; }
.try-box ul { margin: 6px 0 0; padding-left: 22px; }
.try-box li { margin: 4px 0; }
a { color: #0b57d0; text-decoration: none; }
a:hover { text-decoration: underline; }
.footer { display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #f1f3f4; padding-top: 20px; gap: 12px; }
.btn-reload { display: inline-flex; align-items: center; justify-content: center; background: #0b57d0; color: #ffffff !important; text-decoration: none !important; border-radius: 4px; padding: 9px 24px; font-size: 14px; font-weight: 500; border: none; cursor: pointer; }
.btn-reload:hover { background: #0a4db8; }
.btn-sub { display: inline-flex; align-items: center; justify-content: center; background: #fff; color: #0b57d0; text-decoration: none; border: 1px solid #dadce0; border-radius: 4px; padding: 8px 16px; font-size: 13px; }
.mono { font-family: Consolas, monospace; }
.host-tag { position: fixed; bottom: 14px; right: 20px; color: #bdc1c6; font-size: 11px; font-family: monospace; }
@media (prefers-color-scheme: dark) {
  body { background: #202124; color: #e8eaed; }
  p.reason { color: #bdc1c6; } p.reason b { color: #e8eaed; }
  .try-box { color: #bdc1c6; }
  .btn-sub { background: #292a2d; border-color: #5f6368; color: #8ab4f8; }
}
</style>
</head>
<body>
<div class="wrap">
  ${iconSvg}
  <h1>${esc(title)}</h1>
  <p class="reason">${reason}</p>
  <div class="err-code">${esc(code)}</div>
  ${!isCert ? `<div class="try-box">请尝试：<ul>${tips.map(t => `<li>${t}</li>`).join('')}</ul></div>` : certDetailHtml}
  <div class="footer">
    <div style="display:flex;gap:10px">
      <a class="btn-sub" href="flumi://dns">GURT DNS 设置</a>
      <a class="btn-sub" href="gurt://search.web">返回 Ringle 首页</a>
    </div>
    <a class="btn-reload" href="${esc(url || ('gurt://' + host))}">重新加载</a>
  </div>
</div>
<div class="host-tag">${esc(host)}</div>
<script>
(function() {
  // Fallback native click binding in case preload handler is not bound yet
  var btn = document.querySelector('[data-gurt-action="bypass-cert"]');
  if (btn) {
    btn.addEventListener('click', function() {
      // gurt-preload handles [data-gurt-action="bypass-cert"] and reloads; if flumiApi absent it's still handled there.
    });
  }
})();
</script>
</body>
</html>`;
}

function renderGenericInternalError(name) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>flumi://${esc(name)}</title><style>${BASE_CSS}body{padding:64px;text-align:center}</style></head>
  <body><h2>未知的 Flumi 内部页面：flumi://${esc(name)}</h2><p><a href="flumi://newtab">返回新标签页</a> · <a href="flumi://settings">打开设置</a></p>${themeBootstrapScript()}</body></html>`;
}

function renderInternalPage(name, query = {}, extraData = {}) {
  const clean = String(name || 'newtab').toLowerCase().replace(/\/+$/, '');
  switch (clean) {
    case 'newtab':
    case '':
      return renderNewTabPage();
    case 'settings':
      return renderSettingsPage();
    case 'history':
      return renderHistoryPage();
    case 'bookmarks':
      return renderBookmarksPage();
    case 'downloads':
      return renderDownloadsPage();
    case 'dns':
    case 'net-internals':
      return renderDnsPage();
    case 'version':
    case 'about':
      return renderVersionPage();
    case 'view-source':
      return renderViewSourceHtml(query.url || extraData.url || '', extraData.rawHtml || '');
    default:
      return renderGenericInternalError(clean);
  }
}

module.exports = { renderInternalPage, renderGurtErrorPage, renderViewSourceHtml };
