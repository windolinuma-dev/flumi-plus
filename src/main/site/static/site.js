/* Flumi Plus official website — standard HTTPS client script (vanilla JS) */
(function () {
  'use strict';
  document.documentElement.dataset.siteJs = 'ok';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(window.__flumiToastTimer);
    window.__flumiToastTimer = setTimeout(function () { el.classList.remove('show'); }, 2100);
  }

  function copyText(text, label) {
    var done = function () { toast((label || '内容') + '已复制到剪贴板 ✔'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, cb) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); cb(); } catch (_) { toast('复制失败，请手动选择复制'); }
    document.body.removeChild(ta);
  }

  // Copy buttons (data-copy attribute or target selector)
  $all('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      copyText(btn.getAttribute('data-copy'), btn.getAttribute('data-copy-label') || '');
    });
  });
  $all('.copy-code-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      var pre = btn.parentElement ? btn.parentElement.querySelector('pre') : null;
      if (pre) copyText(pre.textContent || '', '代码');
    });
  });

  // OS tabs on download page / section
  function activateOs(os, updateHero) {
    $all('.os-tab').forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-os') === os);
    });
    $all('.os-panel').forEach(function (p) {
      p.classList.toggle('active', p.getAttribute('data-os-panel') === os);
    });
    if (updateHero !== false) updateHeroDownload(os);
  }

  function detectOs() {
    var ua = navigator.userAgent || '';
    if (/Mac OS X|Macintosh/i.test(ua)) return 'mac';
    if (/Linux|X11/i.test(ua) && !/Windows/i.test(ua)) return 'linux';
    return 'windows';
  }

  var heroBtnInit = $('#hero-download-btn');
  var initHref = heroBtnInit ? (heroBtnInit.getAttribute('href') || '') : '';
  var dlBase = initHref.replace(/\/[^\/]+$/, '');
  var verMatch = dlBase.match(/\/v(\d+\.\d+\.\d+)$/);
  var siteVer = verMatch ? verMatch[1] : '';
  var HERO_DOWNLOADS = {
    windows: { label: '下载 Windows 安装版 (v' + siteVer + ')', url: dlBase + '/Flumi-Plus-' + siteVer + '-win-x64.exe' },
    mac: { label: '下载 macOS Apple 芯片版 (DMG)', url: dlBase + '/Flumi-Plus-' + siteVer + '-mac-arm64.dmg' },
    linux: { label: '下载 Linux AppImage (v' + siteVer + ')', url: dlBase + '/Flumi-Plus-' + siteVer + '-linux-x86_64.AppImage' }
  };

  function updateHeroDownload(os) {
    var btn = $('#hero-download-btn');
    if (!btn) return;
    var d = HERO_DOWNLOADS[os] || HERO_DOWNLOADS.windows;
    btn.textContent = d.label;
    btn.setAttribute('href', d.url);
  }

  $all('.os-tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      activateOs(tab.getAttribute('data-os'));
    });
  });
  activateOs(detectOs(), true);

  // Preview browser mockup switcher
  var PREVIEWS = {
    newtab: { img: '/screenshots/newtab-dark.png', title: '新标签页', scheme: '', url: 'flumi://newtab' },
    lua: { img: '/screenshots/lua-lab.png', title: 'Lua 实验室', scheme: 'gurt://', url: 'lua.web' },
    net: { img: '/screenshots/devtools-network.png', title: 'DevTools · Network', scheme: 'gurt://', url: 'flumiplus.com/download' },
    sec: { img: '/screenshots/devtools-security.png', title: 'DevTools · Security', scheme: 'gurt://', url: 'flumiplus.com' },
    dns: { img: '/screenshots/dns-console.png', title: 'GURT DNS 控制台', scheme: 'flumi://', url: 'dns' }
  };
  $all('.preview-chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      var key = chip.getAttribute('data-preview');
      var d = PREVIEWS[key];
      if (!d) return;
      $all('.preview-chip').forEach(function (c) { c.classList.toggle('active', c === chip); });
      var img = $('#mock-shot');
      if (img) img.src = d.img;
      var t = $('#mock-tab-title');
      if (t) t.textContent = d.title;
      var omni = $('#mock-omni-text');
      if (omni) omni.textContent = d.scheme + d.url;
    });
  });

  // Live API test on HTTPS page
  var apiBtn = $('#btn-live-api');
  if (apiBtn) {
    apiBtn.addEventListener('click', function () {
      var out = $('#live-api-out');
      var t0 = performance.now();
      if (out) out.textContent = '正在通过 fetch("/api/time") 发起 HTTPS 请求…';
      fetch('/api/time', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          var ms = Math.round(performance.now() - t0);
          if (out) out.textContent = '✔ HTTPS 200 OK · 耗时 ' + ms + ' ms\n\n' + JSON.stringify(data, null, 2);
        })
        .catch(function (err) {
          if (out) out.textContent = '请求失败: ' + String(err);
        });
    });
  }

  // Load live connection info
  if ($('#conn-cipher') || $('#conn-tls-live')) {
    fetch('/api/connection', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.tls) return;
        var tlsVer = $('#conn-tls-ver');
        if (tlsVer) tlsVer.textContent = (d.tls.protocol || 'TLSv1.3').replace('TLSv', 'TLS ') + ' · 已验证证书';
        var cipher = $('#conn-cipher');
        if (cipher) cipher.textContent = d.tls.cipher || '-';
        var alpn = $('#conn-alpn');
        if (alpn) alpn.textContent = d.tls.alpn || 'http/1.1';
      })
      .catch(function () {});
  }

  // Screenshot lightbox
  var lb = $('#lightbox');
  if (lb) {
    $all('.shot-item').forEach(function (item) {
      item.addEventListener('click', function () {
        var src = item.getAttribute('data-full');
        var full = $('#lightbox-img');
        if (src && full) { full.src = src; lb.classList.add('open'); }
      });
    });
    lb.addEventListener('click', function () { lb.classList.remove('open'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') lb.classList.remove('open'); });
  }

  window.__flumiSite = { activateOs: activateOs, detectOs: detectOs, copyText: copyText };
})();
