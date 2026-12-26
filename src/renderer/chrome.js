'use strict';

/* global chromeApi */
(function () {
  const params = new URLSearchParams(window.location.search);
  const isIncognito = params.get('incognito') === '1';
  const partition = params.get('partition') || 'persist:flumi';
  const preloadUrl = params.get('preload') || '';
  const platform = params.get('platform') || chromeApi.platform || 'win32';

  document.body.classList.toggle('incognito', isIncognito);
  document.body.classList.add('platform-' + platform);

  // Logo asset URL (packaged-safe relative path inside app.asar)
  const logoFileUrl = new URL('../../assets/logo.png', window.location.href).toString();

  const $ = (id) => document.getElementById(id);

  const state = {
    tabs: [],
    activeTabId: null,
    closedTabs: [],
    settings: {
      theme: 'system', showBookmarksBar: true, searchEngineUrl: 'gurt://search.web?q=',
      openHttpExternal: false, verifyTls: true, dnsMode: 'local', luaEnabled: true
    },
    bookmarks: [],
    downloads: [],
    activeDownloads: 0,
    historyCache: [],
    dnsStatus: null,
    devtoolsOpen: false,
    devtoolsHeight: 300,
    devtoolsTab: 'console',
    networkRows: [],
    selectedNetKey: null,
    netFilter: '',
    findOpen: false,
    zoomTimer: null,
    omniSuggestions: [],
    omniSelected: -1,
    omniOpen: false,
    omniSuppress: false,
    activeMenuEl: null,
    subMenuCloseTimer: null,
    tabDragId: null
  };

  let tabSeq = 1;

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function normalizeCompareUrl(u) {
    return String(u || '').replace(/\/$/, '');
  }

  function safeParseUrl(str) {
    try { return new URL(String(str || '')); } catch { return null; }
  }

  function applySearchTemplate(q) {
    const tpl = state.settings.searchEngineUrl || 'gurt://search.web?q=';
    const encoded = encodeURIComponent(q);
    return tpl.includes('%s') ? tpl.replace(/%s/g, encoded) : tpl + encoded;
  }

  const COMMON_HTTPS_TLDS = new Set(['com', 'org', 'net', 'cn', 'io', 'dev', 'app', 'edu', 'gov', 'me', 'co', 'uk', 'us', 'jp', 'de', 'ru', 'cc', 'top', 'xyz', 'online', 'site', 'info', 'biz', 'tv', 'ai']);

  function normalizeInput(raw) {
    let s = String(raw || '').trim();
    if (!s) return 'flumi://newtab';

    if (/^view-source:/i.test(s)) {
      return 'flumi://view-source?url=' + encodeURIComponent(s.replace(/^view-source:/i, ''));
    }
    if (/^about:blank$/i.test(s)) return 'flumi://newtab';
    if (/^about:/i.test(s)) {
      const sub = s.slice(6);
      return mapInternalUrl('flumi://' + sub);
    }
    if (/^chrome:\/\//i.test(s)) return mapInternalUrl('flumi://' + s.slice(9));
    if (/^edge:\/\//i.test(s)) return mapInternalUrl('flumi://' + s.slice(7));

    if (/^(gurt|https?|file|flumi):\/\//i.test(s)) return s;

    // IPv4 / IPv6 / localhost -> GURT
    if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(s)) return 'gurt://' + s;
    if (/^localhost(:\d+)?(\/.*)?$/i.test(s)) return 'gurt://' + s;
    if (/^\[[0-9a-fA-F:]+\](:\d+)?(\/.*)?$/.test(s)) return 'gurt://' + s;

    // Domain-like with no spaces
    if (!/\s/.test(s) && s.includes('.')) {
      const hostPart = s.split('/')[0].split(':')[0].toLowerCase();
      const lastLabel = hostPart.split('.').pop();
      if (hostPart.endsWith('.web') || !COMMON_HTTPS_TLDS.has(lastLabel)) return 'gurt://' + s;
      return 'https://' + s;
    }

    // Words with spaces or single non-domain token -> search
    return applySearchTemplate(s);
  }

  function mapInternalUrl(u) {
    const map = {
      'flumi://newtab': 'flumi://newtab',
      'flumi://settings': 'flumi://settings',
      'flumi://history': 'flumi://history',
      'flumi://downloads': 'flumi://downloads',
      'flumi://bookmarks': 'flumi://bookmarks',
      'flumi://version': 'flumi://version',
      'flumi://about': 'flumi://version',
      'flumi://dns': 'flumi://dns'
    };
    const clean = u.split('#')[0].replace(/\/+$/, '');
    const hash = u.includes('#') ? '#' + u.split('#')[1] : '';
    const base = map[clean.toLowerCase()] || u;
    return base + hash;
  }

  function displayUrl(url) {
    const s = String(url || '');
    if (!s || /^flumi:\/\/newtab\/?$/i.test(s)) return '';
    try {
      const u = new URL(s);
      if (u.protocol === 'flumi:') {
        const clean = s.replace(/^flumi:\/\/([^/?#]+)\/(?=[#?]|$)/i, 'flumi://$1');
        return /^flumi:\/\/newtab\/?$/i.test(clean) ? '' : clean;
      }
      if ((u.protocol === 'gurt:' || u.protocol === 'http:' || u.protocol === 'https:') &&
          u.pathname === '/' && !u.search && !u.hash) {
        return s.replace(/\/+$/, '');
      }
    } catch (_) {}
    return s;
  }

  function traceNav(action, detail) {
    if (!window.__FLUMI_TRACE_NAV) return;
    try {
      (window.__flumiNavTrace = window.__flumiNavTrace || []).push({
        t: Date.now(),
        action,
        detail,
        stack: String((new Error().stack || '').split('\n').slice(2, 7).join(' | ')).slice(0, 900)
      });
    } catch (_) {}
  }

  function getActiveTab() {
    return state.tabs.find(t => t.id === state.activeTabId) || null;
  }

  function faviconLetter(url, title) {
    const t = String(title || '').trim();
    if (t) return t[0].toUpperCase();
    const u = safeParseUrl(url);
    const h = u ? (u.hostname || 'G') : 'G';
    return h[0].toUpperCase();
  }

  function letterColor(seed) {
    const colors = ['#1a73e8', '#188038', '#9333ea', '#d93025', '#e8710a', '#00897b', '#5c6bc0'];
    let h = 0;
    for (let i = 0; i < String(seed).length; i++) h = (h * 31 + String(seed).charCodeAt(i)) | 0;
    return colors[Math.abs(h) % colors.length];
  }

  function faviconHtml(tab) {
    if (tab.favicon) return `<img src="${escapeHtml(tab.favicon)}" alt="" data-fav-fallback="1">`;
    return `<div class="default-favicon" style="background:${letterColor(tab.url || tab.title || '')}">${escapeHtml(faviconLetter(tab.url, tab.title))}</div>`;
  }

  // ---------------------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------------------

  function createWebviewElement(initialUrl) {
    const wv = document.createElement('webview');
    wv.setAttribute('partition', partition);
    if (preloadUrl) wv.setAttribute('preload', preloadUrl);
    wv.setAttribute('webpreferences', 'contextIsolation=yes, sandbox=no, nodeIntegration=no, backgroundThrottling=no');
    wv.setAttribute('src', initialUrl || 'flumi://newtab');
    wv.style.width = '100%';
    wv.style.height = '100%';
    return wv;
  }

  function openTab(rawUrl, opts = {}) {
    const url = normalizeInput(rawUrl || 'flumi://newtab');
    const active = opts.active !== false;
    const pinned = !!opts.pinned;

    const wrapper = document.createElement('div');
    wrapper.className = 'webview-item' + (active ? '' : ' inactive');
    const wv = createWebviewElement(url);
    wrapper.appendChild(wv);
    $('webview-area').appendChild(wrapper);

    const tab = {
      id: 'tab-' + (tabSeq++) + '-' + Date.now().toString(36),
      el: wv,
      wrapper,
      title: '正在加载…',
      url,
      favicon: '',
      loading: true,
      canBack: false,
      canForward: false,
      zoom: 1,
      pinned,
      bookmarked: false,
      logs: [],
      historyRecordedUrl: '',
      createdAt: Date.now()
    };
    bindWebviewEvents(tab);
    state.tabs.push(tab);

    // Insert pinned tabs before non-pinned tabs
    if (pinned) {
      const firstUnpinned = state.tabs.findIndex(t => !t.pinned);
      if (firstUnpinned !== -1 && state.tabs.indexOf(tab) > firstUnpinned) {
        state.tabs.splice(state.tabs.indexOf(tab), 1);
        state.tabs.splice(firstUnpinned, 0, tab);
      }
    }

    if (active) activateTab(tab.id, { focusOmnibox: !!opts.focusOmnibox });
    else renderTabStrip();
    return tab;
  }

  function activateTab(tabId, opts = {}) {
    const target = state.tabs.find(t => t.id === tabId);
    if (!target) return;
    state.activeTabId = tabId;

    for (const t of state.tabs) {
      t.wrapper.classList.toggle('inactive', t.id !== tabId);
    }
    closeMenus();
    if (!opts.keepOmni) closeOmniDropdown(true);
    closeBubble('security-bubble');
    closeBubble('star-bubble');
    renderTabStrip();
    updateToolbarForActiveTab();
    renderBookmarksBar();
    if (state.devtoolsOpen) refreshDevToolsForTabSwitch();
    if (state.findOpen && target.el) target.el.focus();

    if (opts.focusOmnibox) {
      focusOmnibox();
    }
  }

  function closeTab(tabId, opts = {}) {
    const idx = state.tabs.findIndex(t => t.id === tabId);
    if (idx === -1) return;
    const tab = state.tabs[idx];

    if (state.tabs.length === 1 && !opts.keepEmpty) {
      // Closing the last tab closes the window in Chrome
      // (Unless smoke test closes tabs, keep window if opts.keepWindow set)
      if (!opts.keepWindow) {
        if (tab.url && tab.url !== 'flumi://newtab') {
          state.closedTabs.unshift({ url: tab.url, title: tab.title, favicon: tab.favicon, pinned: tab.pinned });
        }
        if (state.closedTabs.length > 20) state.closedTabs.length = 20;
        try { tab.el.stop(); } catch {}
        tab.wrapper.remove();
        state.tabs.splice(idx, 1);
        chromeApi.invoke('win:close');
        return;
      }
    }

    if (!opts.keepWindow) {
      if (tab.url && tab.url !== 'flumi://newtab') {
        state.closedTabs.unshift({ url: tab.url, title: tab.title, favicon: tab.favicon, pinned: tab.pinned });
      }
      if (state.closedTabs.length > 20) state.closedTabs.length = 20;
    }

    try { tab.el.stop(); } catch {}
    tab.wrapper.remove();
    state.tabs.splice(idx, 1);

    if (state.activeTabId === tabId) {
      const next = state.tabs[Math.min(idx, state.tabs.length - 1)];
      if (next) activateTab(next.id);
      else state.activeTabId = null;
    }
    renderTabStrip();
    updateToolbarForActiveTab();
    if (state.devtoolsOpen) refreshDevToolsForTabSwitch();
  }

  function closeOtherTabs(tabId) {
    for (const t of state.tabs.slice()) {
      if (t.id !== tabId && !t.pinned) closeTab(t.id, { keepWindow: true });
    }
  }

  function closeTabsToRight(tabId) {
    const idx = state.tabs.findIndex(t => t.id === tabId);
    if (idx === -1) return;
    for (const t of state.tabs.slice(idx + 1)) closeTab(t.id, { keepWindow: true });
  }

  function reopenClosedTab() {
    const last = state.closedTabs.shift();
    if (last) openTab(last.url, { active: true, pinned: last.pinned });
  }

  function navigateTab(tab, rawUrl, opts = {}) {
    if (!tab) return;
    const url = normalizeInput(rawUrl);
    traceNav('navigateTab', { tabId: tab.id, from: tab.url, to: url });
    try {
      const p = tab.el.loadURL(url);
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          const msg = String((err && err.message) || err || '');
          if (!/ERR_ABORTED/i.test(msg)) {
            addTabLog(tab, { level: 'error', text: '导航失败: ' + msg, timestamp: Date.now() });
          }
        });
      }
    } catch {
      try { tab.el.setAttribute('src', url); } catch (_) {}
    }
    tab.url = url;
    if (tab.id === state.activeTabId && !opts.keepOmni) {
      const omni = $('omnibox');
      if (document.activeElement !== omni) omni.value = displayUrl(url);
      closeOmniDropdown();
    }
    updateToolbarForActiveTab();
  }

  function duplicateTab(tab) {
    if (!tab) return;
    let url = tab.url;
    try { url = tab.el.getURL() || tab.url; } catch {}
    openTab(url, { active: true });
  }

  function togglePinTab(tab) {
    if (!tab) return;
    tab.pinned = !tab.pinned;
    // Reorder pinned to left
    state.tabs.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    renderTabStrip();
  }

  function bindWebviewEvents(tab) {
    const wv = tab.el;

    wv.addEventListener('did-start-loading', () => {
      tab.loading = true;
      renderTabStrip();
      if (tab.id === state.activeTabId) updateToolbarForActiveTab();
    });

    wv.addEventListener('did-stop-loading', () => {
      tab.loading = false;
      updateNavState(tab);
      renderTabStrip();
      if (tab.id === state.activeTabId) updateToolbarForActiveTab();
    });

    const syncNav = () => {
      updateNavState(tab);
      if (tab.id === state.activeTabId) updateToolbarForActiveTab();
    };

    wv.addEventListener('did-navigate', (e) => {
      tab.url = e.url || tab.url;
      syncNav();
      if (tab.id === state.activeTabId) {
        if (document.activeElement !== $('omnibox')) $('omnibox').value = displayUrl(tab.url);
        refreshBookmarkStarForTab(tab);
        updateSecurityIcon();
      }
      recordHistory(tab);
      renderTabStrip();
    });

    wv.addEventListener('did-navigate-in-page', (e) => {
      if (e.isMainFrame !== false) {
        tab.url = e.url || tab.url;
        if (tab.id === state.activeTabId && document.activeElement !== $('omnibox')) {
          $('omnibox').value = displayUrl(tab.url);
        }
      }
      syncNav();
    });

    wv.addEventListener('page-title-updated', (e) => {
      if (e.title) tab.title = e.title;
      if (tab.id === state.activeTabId) updateWindowTitle(tab);
      renderTabStrip();
      refreshBookmarkStarForTab(tab);
    });

    wv.addEventListener('page-favicon-updated', (e) => {
      if (e.favicons && e.favicons.length) tab.favicon = e.favicons[0];
      renderTabStrip();
    });

    wv.addEventListener('did-attach', () => {
      try { tab.el.setZoomFactor(tab.zoom || 1); } catch {}
    });

    wv.addEventListener('found-in-page', (e) => {
      const r = e.result || {};
      if (state.findOpen) {
        $('find-count').textContent = r.matches != null && r.matches > 0 ? `${r.activeMatchOrdinal || 0}/${r.matches}` : (r.finalUpdate ? '0/0' : '');
      }
    });

    wv.addEventListener('ipc-message', (e) => {
      const arg = e.args && e.args[0];
      switch (e.channel) {
        case 'lua-log':
          if (arg) addTabLog(tab, { level: arg.level || 'log', text: String(arg.text || ''), timestamp: arg.timestamp || Date.now() });
          break;
        case 'lua-repl-result':
          if (arg) {
            addTabLog(tab, { level: arg.ok ? 'result' : 'error', text: String(arg.text != null ? arg.text : ''), timestamp: Date.now() });
          }
          break;
        case 'gurt-page-ready':
          if (arg && arg.url) {
            tab.url = arg.url;
            if (arg.title) tab.title = arg.title;
            if (tab.id === state.activeTabId) {
              if (document.activeElement !== $('omnibox')) $('omnibox').value = displayUrl(tab.url);
              updateWindowTitle(tab);
              updateSecurityIcon();
              refreshBookmarkStarForTab(tab);
            }
            renderTabStrip();
            recordHistory(tab, true);
          }
          break;
        case 'gurt:open-tab':
          if (typeof arg === 'string') openTab(arg, { active: true });
          break;
        case 'gurt:external-link': {
          const targetUrl = e.args[0];
          const newTab = !!e.args[1];
          if (!targetUrl) break;
          if (state.settings.openHttpExternal) chromeApi.invoke('app:openExternal', targetUrl);
          else if (newTab) openTab(targetUrl, { active: true });
          else navigateTab(tab, targetUrl);
          break;
        }
        case 'gurt:post-navigated':
          if (arg && arg.url) {
            tab.url = arg.url;
            if (arg.title) tab.title = arg.title;
            if (tab.id === state.activeTabId) {
              if (document.activeElement !== $('omnibox')) $('omnibox').value = displayUrl(tab.url);
              updateWindowTitle(tab);
            }
            renderTabStrip();
            recordHistory(tab, true);
          }
          break;
        default:
          break;
      }
    });

    wv.addEventListener('did-fail-load', (e) => {
      if (!e.isMainFrame || e.errorCode === -3) return;
      traceNav('did-fail-load', { tabId: tab.id, errorCode: e.errorCode, errorDescription: e.errorDescription, url: e.validatedURL });
      addTabLog(tab, { level: 'error', text: `页面加载失败: ${e.errorDescription} (${e.errorCode})`, timestamp: Date.now() });
      tab.loading = false;
      renderTabStrip();
      if (tab.id === state.activeTabId) updateToolbarForActiveTab();
    });

    wv.addEventListener('render-process-gone', (e) => {
      traceNav('render-process-gone', { tabId: tab.id, reason: e && e.reason });
      tab.loading = false;
      addTabLog(tab, { level: 'error', text: `渲染进程已退出: ${(e && e.reason) || 'unknown'}`, timestamp: Date.now() });
      renderTabStrip();
    });

    wv.addEventListener('dom-ready', () => {
      try { tab.el.setZoomFactor(tab.zoom || 1); } catch {}
    });
  }

  function updateNavState(tab) {
    try { tab.canBack = tab.el.canGoBack(); } catch {}
    try { tab.canForward = tab.el.canGoForward(); } catch {}
  }

  function recordHistory(tab, force) {
    if (isIncognito || !tab.url) return;
    if (!/^(gurt|https?):\/\//i.test(tab.url)) return;
    const key = tab.url + '|' + (tab.title || '');
    if (!force && tab.historyRecordedUrl === key) return;
    if (tab.historyRecordedUrl && tab.historyRecordedUrl.split('|')[0] === tab.url && !force) return;
    tab.historyRecordedUrl = key;
    chromeApi.invoke('history:add', { url: tab.url, title: tab.title && tab.title !== '正在加载…' ? tab.title : tab.url, favicon: tab.favicon || '' })
      .then(() => { state.historyCacheStale = true; })
      .catch(() => {});
  }

  function updateWindowTitle(tab) {
    if (!tab) { document.title = isIncognito ? 'Flumi Plus（无痕模式）' : 'Flumi Plus'; return; }
    const t = tab.title || tab.url || 'Flumi Plus';
    document.title = (t === '新标签页' || tab.url === 'flumi://newtab' ? '新标签页' : t) + (isIncognito ? '（无痕） - Flumi Plus' : ' - Flumi Plus');
  }

  // ---------------------------------------------------------------------------
  // Tab Strip Rendering & Drag/Drop & Context Menu
  // ---------------------------------------------------------------------------

  function renderTabStrip() {
    const container = $('tabs-container');
    const prevScroll = container.scrollLeft || 0;
    document.body.classList.toggle('has-many-tabs', state.tabs.length > 6);
    container.innerHTML = '';

    state.tabs.forEach((tab, idx) => {
      const el = document.createElement('div');
      el.className = 'tab' + (tab.id === state.activeTabId ? ' active' : '') + (tab.pinned ? ' pinned' : '') +
        (idx > 0 && state.tabs[idx - 1].id === state.activeTabId ? ' active-neighbor' : '');
      el.dataset.tabId = tab.id;
      el.setAttribute('role', 'tab');
      el.setAttribute('aria-selected', tab.id === state.activeTabId ? 'true' : 'false');
      el.title = tab.title ? `${tab.title}\n${tab.url}` : tab.url;

      if (tab.pinned && !tab.loading && !tab.favicon) {
        el.innerHTML = `<div class="tab-inner"><div class="favicon-wrap">${faviconHtml(tab)}</div><div class="foot-l"></div><div class="foot-r"></div></div>`;
      } else {
        const iconHtml = tab.loading ? '<div class="spinner"></div>' : faviconHtml(tab);
        el.innerHTML = `
          <div class="tab-inner">
            <div class="favicon-wrap">${iconHtml}</div>
            ${tab.pinned ? '' : `<span class="tab-title">${escapeHtml(tab.title || tab.url || '新标签页')}</span>
            <span class="tab-close" title="关闭标签页 (Ctrl+W)" data-close="1">
              <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M2 2l8 8M10 2l-8 8"/></svg>
            </span>`}
          </div>
          <div class="foot-l"></div><div class="foot-r"></div>`;
      }

      el.addEventListener('mousedown', (ev) => {
        if (ev.button === 1) {
          ev.preventDefault();
          closeTab(tab.id);
          return;
        }
        if (ev.button === 0 && !ev.target.closest('[data-close]')) {
          if (state.activeTabId !== tab.id) activateTab(tab.id);
        }
      });

      el.querySelectorAll('[data-close]').forEach(btn => {
        btn.addEventListener('click', (ev) => { ev.stopPropagation(); closeTab(tab.id); });
      });

      el.addEventListener('dblclick', (ev) => {
        if (!ev.target.closest('[data-close]')) togglePinTab(tab);
      });

      el.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        showTabContextMenu(tab, ev.clientX, ev.clientY);
      });

      // HTML5 drag reorder
      el.draggable = true;
      el.addEventListener('dragstart', (ev) => {
        state.tabDragId = tab.id;
        try { ev.dataTransfer.setData('text/plain', tab.id); ev.dataTransfer.effectAllowed = 'move'; } catch {}
      });
      el.addEventListener('dragover', (ev) => {
        if (!state.tabDragId || state.tabDragId === tab.id) return;
        ev.preventDefault();
        const rect = el.getBoundingClientRect();
        const after = ev.clientX > rect.left + rect.width / 2;
        el.classList.toggle('drop-end', after);
        el.classList.toggle('drag-over', !after);
      });
      el.addEventListener('dragleave', () => { el.classList.remove('drag-over', 'drop-end'); });
      el.addEventListener('drop', (ev) => {
        ev.preventDefault();
        el.classList.remove('drag-over', 'drop-end');
        const fromId = state.tabDragId || (ev.dataTransfer && ev.dataTransfer.getData('text/plain'));
        if (!fromId || fromId === tab.id) return;
        const fromIdx = state.tabs.findIndex(t => t.id === fromId);
        const toIdx = state.tabs.findIndex(t => t.id === tab.id);
        if (fromIdx === -1 || toIdx === -1) return;
        const [moved] = state.tabs.splice(fromIdx, 1);
        const rect = el.getBoundingClientRect();
        const after = ev.clientX > rect.left + rect.width / 2;
        let insertAt = state.tabs.findIndex(t => t.id === tab.id);
        if (after) insertAt += 1;
        state.tabs.splice(insertAt, 0, moved);
        renderTabStrip();
        state.tabDragId = null;
        void toIdx;
      });
      el.addEventListener('dragend', () => { state.tabDragId = null; });

      container.appendChild(el);
    });

    // Fallback favicon img errors
    container.querySelectorAll('img[data-fav-fallback]').forEach(img => {
      img.onerror = () => {
        const wrap = img.parentElement;
        if (wrap) wrap.innerHTML = '<div class="default-favicon" style="background:#5f6368">G</div>';
      };
    });
    void prevScroll;
  }

  function showTabContextMenu(tab, x, y) {
    const items = [
      { label: '新建标签页', shortcut: 'Ctrl+T', action: () => openTab('flumi://newtab') },
      { label: '重新加载', shortcut: 'Ctrl+R', action: () => { try { tab.el.reload(); } catch {} } },
      { type: 'sep' },
      { label: tab.pinned ? '取消固定' : '固定标签页', action: () => togglePinTab(tab) },
      { label: '复制标签页', action: () => duplicateTab(tab) },
      { type: 'sep' },
      { label: '关闭标签页', shortcut: 'Ctrl+W', action: () => closeTab(tab.id) },
      { label: '关闭其他标签页', disabled: state.tabs.length <= 1, action: () => closeOtherTabs(tab.id) },
      { label: '关闭右侧标签页', disabled: state.tabs.findIndex(t => t.id === tab.id) === state.tabs.length - 1, action: () => closeTabsToRight(tab.id) },
      { type: 'sep' },
      { label: '重新打开已关闭的标签页', shortcut: 'Ctrl+Shift+T', disabled: state.closedTabs.length === 0, action: () => reopenClosedTab() }
    ];
    showContextMenu(items, x, y);
  }

  // ---------------------------------------------------------------------------
  // Toolbar & Omnibox
  // ---------------------------------------------------------------------------

  function updateToolbarForActiveTab() {
    const tab = getActiveTab();
    $('btn-back').disabled = !tab || !tab.canBack;
    $('btn-forward').disabled = !tab || !tab.canForward;
    $('reload-icon').style.display = tab && tab.loading ? 'none' : '';
    $('stop-icon').style.display = tab && tab.loading ? '' : 'none';
    $('btn-reload').title = tab && tab.loading ? '停止加载 (Esc)' : '重新加载 (Ctrl+R)';

    if (tab && document.activeElement !== $('omnibox')) {
      $('omnibox').value = displayUrl(tab.url);
    }
    refreshBookmarkStarForTab(tab);
    updateSecurityIcon();
    if (tab) updateWindowTitle(tab);
  }

  function refreshBookmarkStarForTab(tab) {
    const bm = tab && tab.url ? isBookmarkedUrl(tab.url) : false;
    if (tab) tab.bookmarked = bm;
    const active = getActiveTab();
    const on = !!(active && active.bookmarked);
    $('star-outline').style.display = on ? 'none' : '';
    $('star-filled').style.display = on ? '' : 'none';
    $('star-btn').classList.toggle('star-active', on);
    $('star-btn').title = on ? '修改书签 (Ctrl+D)' : '为此页添加书签 (Ctrl+D)';
  }

  function isBookmarkedUrl(url) {
    const norm = normalizeCompareUrl(url);
    return state.bookmarks.some(b => normalizeCompareUrl(b.url) === norm);
  }

  function updateSecurityIcon() {
    const tab = getActiveTab();
    const url = tab ? tab.url || '' : '';
    const isGurt = url.startsWith('gurt:');
    const isHttps = url.startsWith('https:');
    const isInternal = url.startsWith('flumi:') || url.startsWith('file:') || url.startsWith('about:') || !url;

    $('sec-icon-lock').style.display = (isGurt || isHttps) ? '' : 'none';
    $('sec-icon-info').style.display = isInternal ? '' : 'none';
    $('sec-icon-warn').style.display = (!isGurt && !isHttps && !isInternal) ? '' : 'none';
    $('security-btn').title = isGurt ? 'GURT 连接安全性信息' : isHttps ? 'HTTPS 连接安全性信息' : isInternal ? 'Flumi Plus 内部页面' : '网站连接信息';
  }

  function focusOmnibox() {
    const omni = $('omnibox');
    const tab = getActiveTab();
    if (!omni.value && tab && tab.url && !/^flumi:\/\/newtab\/?$/i.test(tab.url)) {
      omni.value = tab.url;
    }
    omni.focus();
    omni.select();
    openOmniDropdown();
  }

  function buildOmniSuggestions(query) {
    const q = String(query || '').trim();
    const ql = q.toLowerCase();
    const out = [];
    const normUrl = q ? normalizeInput(q) : '';
    const isSearch = q && (normUrl.includes('/search') || normUrl.includes('search?q=') || normUrl.includes('?q=')) && normUrl.includes(encodeURIComponent(q).slice(0, 2)) && !/^gurt:\/\//i.test(q);

    if (q) {
      if (/^(gurt|https?|file|flumi):/i.test(q) || q.includes('.') || /\s/.test(q) === false) {
        if (!q.includes(' ') && (q.includes('.') || /^(\d{1,3}\.){3}\d/.test(q) || /^(gurt|https?|localhost)/i.test(q))) {
          out.push({ kind: 'url', icon: 'url', primary: q, url: normUrl, label: '直接访问' });
        }
      }
      out.push({ kind: 'search', icon: 'search', primary: q, url: applySearchTemplate(q), label: '搜索' });
      void isSearch;
    }

    // Domain suggestions from local records
    const pushItem = (primary, sub, url, label, icon, favicon) => {
      if (!url) return;
      if (out.some(o => o.url === url)) return;
      out.push({ kind: icon, primary, sub, url, label, icon, favicon });
    };

    if (ql) {
      // Match local GURT domains
      (state.dnsRecordsCache || []).forEach(d => {
        if (d.toLowerCase().includes(ql)) pushItem(d, '', 'gurt://' + d.replace(/^\*\./, ''), '本地域名', 'globe');
      });
      state.bookmarks.forEach(b => {
        if ((b.title || '').toLowerCase().includes(ql) || (b.url || '').toLowerCase().includes(ql)) {
          pushItem(b.title || b.url, b.url, b.url, '书签', 'star');
        }
      });
      state.historyCache.forEach(h => {
        if (out.length > 9) return;
        if ((h.title || '').toLowerCase().includes(ql) || (h.url || '').toLowerCase().includes(ql)) {
          pushItem(h.title || h.url, h.url, h.url, '历史记录', 'history');
        }
      });
    } else {
      // Zero-state: show top bookmarks & local demo sites
      pushItem('Ringle — GURT 搜索', 'gurt://search.web', 'gurt://search.web', '常用', 'globe');
      pushItem('Lua 实验室 — GURT Lua 演示', 'gurt://lua.web', 'gurt://lua.web', '常用', 'globe');
      pushItem('GURT 开发指南', 'gurt://gurted.web', 'gurt://gurted.web', '常用', 'globe');
      state.bookmarks.slice(0, 4).forEach(b => pushItem(b.title || b.url, b.url, b.url, '书签', 'star'));
      state.historyCache.slice(0, 3).forEach(h => pushItem(h.title || h.url, h.url, h.url, '最近访问', 'history'));
    }

    return out.slice(0, 9);
  }

  function suggestionIconSvg(s) {
    if (s.favicon) return `<img src="${escapeHtml(s.favicon)}" alt="">`;
    switch (s.icon) {
      case 'star': return '<svg width="16" height="16" viewBox="0 0 24 24" fill="#fbbc04" stroke="#fbbc04"><path d="M12 3l2.8 5.6 6.2.9-4.5 4.4 1 6.1L12 17l-5.5 3 1-6.1L3 9.5l6.2-.9L12 3z"/></svg>';
      case 'history': return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
      case 'globe': return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18z"/></svg>';
      case 'url': return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/></svg>';
      default: return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';
    }
  }

  function openOmniDropdown() {
    const omni = $('omnibox');
    const q = omni.value === displayUrl((getActiveTab() || {}).url) ? '' : omni.value;
    state.omniSuggestions = buildOmniSuggestions(q);
    state.omniSelected = q ? 0 : -1;
    renderOmniDropdown();
  }

  function renderOmniDropdown() {
    const dd = $('omni-dropdown');
    if (!state.omniOpen || !state.omniSuggestions.length) {
      dd.style.display = 'none';
      return;
    }
    dd.style.display = 'block';
    dd.innerHTML = state.omniSuggestions.map((s, i) => `
      <div class="omni-item${i === state.omniSelected ? ' selected' : ''}" data-idx="${i}">
        <div class="omni-item-icon">${suggestionIconSvg(s)}</div>
        <span class="omni-item-primary">${escapeHtml(s.primary)}</span>
        ${s.sub ? `<span class="omni-item-sub">${escapeHtml(s.sub)}</span>` : ''}
        <span class="omni-item-type">${escapeHtml(s.label || '')}</span>
      </div>`).join('');

    dd.querySelectorAll('.omni-item').forEach(el => {
      const idx = Number(el.dataset.idx);
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const s = state.omniSuggestions[idx];
        if (!s) return;
        closeOmniDropdown();
        if (s.kind === 'star' && s.url.startsWith('gurt:')) {
          // bookmarks open in current tab on click (standard Chrome omnibox)
        }
        navigateTab(getActiveTab(), s.url);
        $('omnibox').blur();
      });
      el.addEventListener('mouseenter', () => {
        state.omniSelected = idx;
        dd.querySelectorAll('.omni-item').forEach(x => x.classList.toggle('selected', Number(x.dataset.idx) === state.omniSelected));
      });
    });
  }

  function closeOmniDropdown(restoreValue) {
    state.omniOpen = false;
    $('omni-dropdown').style.display = 'none';
    $('omnibox-wrap').classList.remove('focused');
    if (restoreValue) {
      const tab = getActiveTab();
      state.omniSuppress = true;
      $('omnibox').value = tab ? displayUrl(tab.url) : '';
      setTimeout(() => { state.omniSuppress = false; }, 0);
    }
  }

  function refreshBookmarks() {
    return chromeApi.invoke('bookmarks:list').then(list => {
      state.bookmarks = list || [];
      renderBookmarksBar();
      refreshBookmarkStarForTab(getActiveTab());
    }).catch(() => {});
  }

  function refreshHistoryCache() {
    return chromeApi.invoke('history:list').then(list => {
      state.historyCache = list || [];
    }).catch(() => {});
  }

  // ---------------------------------------------------------------------------
  // Star / Bookmark Bubble
  // ---------------------------------------------------------------------------

  function openBookmarkBubble(editExisting) {
    const tab = getActiveTab();
    if (!tab || !tab.url) return;
    if (isIncognito && false) {}
    const norm = normalizeCompareUrl(tab.url);
    const existing = state.bookmarks.find(b => normalizeCompareUrl(b.url) === norm);
    const bub = $('star-bubble');

    const folders = [''];
    state.bookmarks.forEach(b => { if (b.folder && !folders.includes(b.folder)) folders.push(b.folder); });

    const positionBelowOmniRight = () => {
      const rect = $('omnibox-wrap').getBoundingClientRect();
      bub.style.left = Math.max(12, rect.right - 300) + 'px';
      bub.style.top = (rect.bottom + 8) + 'px';
    };

    if (existing || editExisting) {
      const bm = existing || state.bookmarks[0];
      if (!bm) return;
      bub.innerHTML = `
        <h4 class="star-bub-title">编辑书签</h4>
        <div class="star-field"><label>名称</label><input type="text" id="bm-edit-title" value="${escapeHtml(bm.title)}"></div>
        <div class="star-field"><label>文件夹</label>
          <select id="bm-edit-folder">
            ${folders.map(f => `<option value="${escapeHtml(f)}"${(bm.folder || '') === f ? ' selected' : ''}>${f || '书签栏'}</option>`).join('')}
          </select>
        </div>
        <div class="star-bub-actions">
          <button class="ch-btn" id="bm-remove-btn">移除</button>
          <div style="display:flex;gap:8px">
            <button class="ch-btn" id="bm-cancel-btn">取消</button>
            <button class="ch-btn primary" id="bm-save-btn">完成</button>
          </div>
        </div>`;
      bub.style.display = 'block';
      positionBelowOmniRight();
      $('bm-edit-title').focus();
      $('bm-cancel-btn').onclick = () => closeBubble('star-bubble');
      $('bm-remove-btn').onclick = () => chromeApi.invoke('bookmarks:remove', bm.id).then(() => { closeBubble('star-bubble'); refreshBookmarks(); });
      $('bm-save-btn').onclick = () => {
        chromeApi.invoke('bookmarks:update', { id: bm.id, patch: { title: $('bm-edit-title').value.trim() || bm.title, folder: $('bm-edit-folder').value } })
          .then(() => { closeBubble('star-bubble'); refreshBookmarks(); });
      };
    } else {
      bub.innerHTML = `
        <h4 class="star-bub-title">添加书签</h4>
        <div class="star-field"><label>名称</label><input type="text" id="bm-add-title" value="${escapeHtml(tab.title && tab.title !== '正在加载…' ? tab.title : tab.url)}"></div>
        <div class="star-field"><label>文件夹</label>
          <select id="bm-add-folder">
            ${folders.map(f => `<option value="${escapeHtml(f)}">${f || '书签栏'}</option>`).join('')}
            <option value="__new__">新建文件夹…</option>
          </select>
        </div>
        <div class="star-bub-actions">
          <span></span>
          <div style="display:flex;gap:8px">
            <button class="ch-btn" id="bm-cancel-btn">取消</button>
            <button class="ch-btn primary" id="bm-add-btn">完成</button>
          </div>
        </div>`;
      bub.style.display = 'block';
      positionBelowOmniRight();
      $('bm-add-title').focus();
      $('bm-add-title').select();
      $('bm-cancel-btn').onclick = () => closeBubble('star-bubble');
      const doAdd = () => {
        let folder = $('bm-add-folder').value;
        if (folder === '__new__') {
          folder = prompt('输入新文件夹名称：', 'GURT 收藏') || '';
        }
        chromeApi.invoke('bookmarks:add', { title: $('bm-add-title').value.trim() || tab.url, url: tab.url, folder })
          .then(() => { closeBubble('star-bubble'); refreshBookmarks(); });
      };
      $('bm-add-btn').onclick = doAdd;
      $('bm-add-title').onkeydown = (e) => { if (e.key === 'Enter') doAdd(); };
    }
  }

  // ---------------------------------------------------------------------------
  // Security Bubble
  // ---------------------------------------------------------------------------

  function toggleSecurityBubble() {
    const bub = $('security-bubble');
    if (bub.style.display === 'block') { closeBubble('security-bubble'); return; }
    closeMenus();
    closeBubble('star-bubble');
    closeBubble('downloads-bubble');

    const tab = getActiveTab();
    const url = tab ? tab.url : '';
    chromeApi.invoke('tab:securityInfo', { url }).then(info => {
      info = info || { title: '连接信息', description: '' };
      const good = info.secure !== false && info.type !== 'http';
      const lockSvg = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${good ? '#188038' : '#d93025'}" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>`;
      const warnSvg = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#d93025" stroke-width="2"><path d="M12 3L2 20h20L12 3z"/><path d="M12 9v5M12 17h.01"/></svg>`;
      const tls = info.tls || {};
      const cert = tls.peerCert || {};

      const hasTlsDetail = (info.type === 'gurt' || info.type === 'https') && !!tls.protocol;
      let extraRows = '';
      if (info.type === 'gurt') {
        extraRows = `
          <div class="sec-bub-row"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/></svg><span>GURT 加密协议 · TLS ${escapeHtml((tls.protocol || 'TLSv1.3').replace('TLSv', ''))} · ALPN ${escapeHtml(tls.alpn || 'GURT/1.0')}</span></div>
          <div class="sec-bub-row"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v16M20 4v16M4 8h16M4 16h16"/></svg><span>证书由受信任 CA 签发（${info.verified !== false ? '已验证' : '未验证/已手动放行'}）</span></div>`;
      } else if (info.type === 'https' && hasTlsDetail) {
        extraRows = `
          <div class="sec-bub-row"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/></svg><span>HTTPS 加密连接 · ${escapeHtml(tls.protocol)} · ALPN ${escapeHtml(tls.alpn || 'http/1.1')}</span></div>
          <div class="sec-bub-row"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v16M20 4v16M4 8h16M4 16h16"/></svg><span>证书域名与信任链校验已通过</span></div>`;
      }

      bub.innerHTML = `
        <div class="sec-bub-header">${good ? lockSvg : warnSvg}<span>${escapeHtml(info.title || '连接信息')}</span></div>
        <div class="sec-bub-desc">${escapeHtml(info.description || '')}</div>
        <div class="sec-bub-rows">
          ${(info.type === 'gurt' || (info.type === 'https' && hasTlsDetail)) ? `<div class="sec-bub-row"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="3"/></svg><span>证书 ${good ? '有效' : '未通过校验'}</span></div>` : ''}
          ${extraRows}
          <div class="sec-bub-row"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span>${info.type === 'https' ? '连接方式：HTTPS / 标准 TLS' : 'GURT DNS 模式：' + escapeHtml(state.settings.dnsMode || 'local')}</span></div>
        </div>
        ${hasTlsDetail ? `
        <div class="sec-bub-detail" id="sec-cert-detail" style="display:none">
          <div class="kv">
            <span class="muted">协议版本</span><span class="mono">${escapeHtml(tls.protocol || '-')}</span>
            <span class="muted">ALPN</span><span class="mono">${escapeHtml(tls.alpn || '-')}</span>
            <span class="muted">加密套件</span><span class="mono">${escapeHtml(tls.cipher || '-')}</span>
            <span class="muted">服务器地址</span><span class="mono">${escapeHtml(tls.remoteAddress || '-')}</span>
            <span class="muted">颁发给</span><span>${escapeHtml(cert.subject || '-')}</span>
            <span class="muted">颁发者</span><span>${escapeHtml(cert.issuer || '-')}</span>
            <span class="muted">SAN</span><span class="mono">${escapeHtml(cert.subjectAltName || '-')}</span>
            <span class="muted">有效期</span><span>${escapeHtml(cert.validFrom || '')} ~ ${escapeHtml(cert.validTo || '')}</span>
            <span class="muted">SHA-256 指纹</span><span class="mono" style="font-size:10.5px">${escapeHtml(cert.fingerprint256 || '-')}</span>
          </div>
        </div>` : ''}
        <div class="sec-bub-footer">
          ${hasTlsDetail ? '<button class="ch-btn" id="sec-show-cert">证书信息</button>' : ''}
          <button class="ch-btn primary" id="sec-close">关闭</button>
        </div>`;

      bub.style.display = 'block';
      const rect = $('omnibox-wrap').getBoundingClientRect();
      bub.style.left = Math.max(8, rect.left - 40) + 'px';
      bub.style.top = (rect.bottom + 8) + 'px';

      $('sec-close').onclick = () => closeBubble('security-bubble');
      const certBtn = $('sec-show-cert');
      if (certBtn) certBtn.onclick = () => {
        const d = $('sec-cert-detail');
        d.style.display = d.style.display === 'none' ? 'block' : 'none';
      };
    });
  }

  function closeBubble(id) {
    const el = $(id);
    if (el) el.style.display = 'none';
  }

  function closeAllBubbles() {
    ['security-bubble', 'star-bubble', 'downloads-bubble'].forEach(closeBubble);
  }

  // ---------------------------------------------------------------------------
  // Downloads
  // ---------------------------------------------------------------------------

  function refreshDownloadsUI() {
    const badge = $('dl-badge');
    const btn = $('downloads-btn');
    if (state.activeDownloads > 0) {
      badge.style.display = 'block';
      badge.textContent = String(Math.min(99, state.activeDownloads));
      btn.classList.add('has-active');
    } else {
      badge.style.display = 'none';
      btn.classList.remove('has-active');
    }
    if ($('downloads-bubble').style.display === 'block') renderDownloadsBubble();
  }

  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }

  function renderDownloadsBubble() {
    const bub = $('downloads-bubble');
    const items = state.downloads.slice(0, 12);
    bub.innerHTML = `
      <div class="dl-bub-header"><span>最近下载记录</span>
        <button class="ch-btn" id="dl-open-folder-btn" title="打开下载内容页">全部显示</button>
      </div>
      <div class="dl-bub-list">
        ${items.length ? items.map(d => {
          const sub = d.state === 'progressing'
            ? `下载中 · ${fmtBytes(d.receivedBytes)}${d.totalBytes ? ' / ' + fmtBytes(d.totalBytes) : ''}`
            : (d.state === 'completed' ? fmtBytes(d.totalBytes || d.receivedBytes) + ' · 已完成' : '已取消或中断');
          const pct = d.totalBytes ? Math.min(100, Math.round(d.receivedBytes / d.totalBytes * 100)) : 50;
          return `<div class="dl-item" data-dl-id="${escapeHtml(d.id)}">
            <div class="dl-file-icon">↓</div>
            <div class="dl-item-main">
              <div class="dl-item-name" title="${escapeHtml(d.filename)}">${escapeHtml(d.filename || '下载文件')}</div>
              <div class="dl-item-sub">${escapeHtml(sub)}</div>
              ${d.state === 'progressing' ? `<div class="dl-track"><div class="dl-fill" style="width:${pct}%"></div></div>` : ''}
            </div>
          </div>`;
        }).join('') : '<div style="padding:32px;text-align:center;color:var(--menu-sub);font-size:13px">近期没有下载记录</div>'}
      </div>
      <div class="dl-bub-footer">
        <button class="ch-btn" id="dl-clear-bubble">清除列表</button>
        <button class="ch-btn primary" id="dl-more-btn">查看全部下载内容</button>
      </div>`;

    $('dl-more-btn').onclick = () => { closeBubble('downloads-bubble'); openTab('flumi://downloads'); };
    $('dl-open-folder-btn').onclick = () => { closeBubble('downloads-bubble'); openTab('flumi://downloads'); };
    $('dl-clear-bubble').onclick = () => chromeApi.invoke('downloads:clear').then(list => { state.downloads = list || []; renderDownloadsBubble(); });
    bub.querySelectorAll('[data-dl-id]').forEach(el => {
      el.addEventListener('click', () => {
        const d = state.downloads.find(x => x.id === el.dataset.dlId);
        if (d && d.state === 'completed') { chromeApi.invoke('downloads:open', d.id); closeBubble('downloads-bubble'); }
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Bookmarks Bar
  // ---------------------------------------------------------------------------

  function renderBookmarksBar() {
    const bar = $('bookmarks-bar');
    const show = state.settings.showBookmarksBar !== false;
    bar.classList.toggle('hidden', !show);
    if (!show) return;

    bar.innerHTML = '';
    const folders = new Map();
    const rootItems = [];
    state.bookmarks.forEach(b => {
      const f = b.folder || '';
      if (f) {
        if (!folders.has(f)) folders.set(f, []);
        folders.get(f).push(b);
      } else rootItems.push(b);
    });

    folders.forEach((items, name) => {
      const btn = document.createElement('button');
      btn.className = 'bm-item';
      btn.innerHTML = `<span class="bm-folder-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/></svg></span><span class="bm-label">${escapeHtml(name)}</span><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M7 10l5 5 5-5"/></svg>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeMenus();
        const r = btn.getBoundingClientRect();
        showBookmarkFolderMenu(items, r.left, r.bottom + 3);
      });
      bar.appendChild(btn);
    });

    rootItems.forEach(b => {
      const btn = document.createElement('button');
      btn.className = 'bm-item';
      btn.title = `${b.title}\n${b.url}`;
      const inner = b.favicon
        ? `<img src="${escapeHtml(b.favicon)}" alt="">`
        : `<span class="bm-fav-letter" style="background:${letterColor(b.url)}">${escapeHtml(faviconLetter(b.url, b.title))}</span>`;
      btn.innerHTML = `${inner}<span class="bm-label">${escapeHtml(b.title || b.url)}</span>`;
      btn.addEventListener('click', () => openTab(b.url, { active: true }));
      btn.addEventListener('auxclick', (e) => { if (e.button === 1) openTab(b.url, { active: true }); });
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        closeMenus();
        showContextMenu([
          { label: '在新标签页中打开', action: () => openTab(b.url, { active: true }) },
          { label: '在当前标签页中打开', action: () => navigateTab(getActiveTab(), b.url) },
          { type: 'sep' },
          { label: '修改书签…', action: () => { closeMenus(); showEditBookmarkPrompt(b); } },
          { label: '删除书签', action: () => chromeApi.invoke('bookmarks:remove', b.id).then(refreshBookmarks) }
        ], e.clientX, e.clientY);
      });
      bar.appendChild(btn);
    });

    const mgr = document.createElement('button');
    mgr.className = 'bm-apps';
    mgr.title = '打开书签管理器';
    mgr.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M4 5h7v7H4V5zm9 0h7v7h-7V5zM4 14h7v7H4v-7zm9 0h7v7h-7v-7z"/></svg> 管理书签';
    mgr.onclick = () => openTab('flumi://bookmarks', { active: true });
    bar.appendChild(mgr);
  }

  function showEditBookmarkPrompt(b) {
    const t = prompt('修改书签名称：', b.title || '');
    if (t === null) return;
    chromeApi.invoke('bookmarks:update', { id: b.id, patch: { title: t || b.title } }).then(refreshBookmarks);
  }

  function showBookmarkFolderMenu(items, x, y) {
    const menuItems = items.map(b => ({
      label: b.title || b.url,
      iconHtml: `<span class="bm-fav-letter" style="background:${letterColor(b.url)};display:inline-flex">${escapeHtml(faviconLetter(b.url, b.title))}</span>`,
      action: () => openTab(b.url, { active: true })
    }));
    menuItems.push({ type: 'sep' }, { label: '打开书签管理器…', action: () => openTab('flumi://bookmarks') });
    showContextMenu(menuItems, x, y);
  }

  // ---------------------------------------------------------------------------
  // Context Menus (Three-dot, Puzzle, Tab, Guest, Submenus)
  // ---------------------------------------------------------------------------

  const ICON_SVG = {
    plus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>',
    window: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg>',
    incog: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 11h18M5 11l2-6h10l2 6M4 11l2 7h12l2-7"/><circle cx="8.5" cy="13" r="1.5"/><circle cx="15.5" cy="13" r="1.5"/></svg>',
    history: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    download: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
    star: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l2.8 5.6 6.2.9-4.5 4.4 1 6.1L12 17l-5.5 3 1-6.1L3 9.5l6.2-.9L12 3z"/></svg>',
    print: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 9V3h12v6M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><path d="M6 14h12v7H6z"/></svg>',
    find: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    settings: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
    devtools: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/></svg>',
    full: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/></svg>',
    info: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
    link: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.5 1.5M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.5-1.5"/></svg>',
    copy: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>',
    cut: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.12 15.88M14.47 14.48L20 20M8.12 8.12L12 12"/></svg>',
    reload: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 11a8 8 0 10-2.34 5.66M20 4v7h-7"/></svg>',
    back: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>',
    forward: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    source: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 5h16M4 12h16M4 19h10"/></svg>',
    globe: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/></svg>',
    server: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 7h.01M7 17h.01"/></svg>'
  };

  function closeMenus() {
    $('context-menu').style.display = 'none';
    $('sub-menu').style.display = 'none';
    clearTimeout(state.subMenuCloseTimer);
    document.querySelectorAll('.tool-btn.menu-open').forEach(b => b.classList.remove('menu-open'));
    document.querySelectorAll('.cm-item.sub-hover').forEach(b => b.classList.remove('sub-hover'));
  }

  function showContextMenu(items, x, y) {
    closeMenus();
    const menu = $('context-menu');
    renderMenuItems(menu, items, false);
    menu.style.display = 'block';
    positionMenuInViewport(menu, x, y);
    state.activeMenuEl = menu;
  }

  function renderMenuItems(menu, items, isSub) {
    menu.innerHTML = '';
    items.forEach(item => {
      if (!item) return;
      if (item.type === 'sep') {
        const sep = document.createElement('div');
        sep.className = 'cm-sep';
        menu.appendChild(sep);
        return;
      }
      if (item.type === 'zoom') {
        const tab = getActiveTab();
        const pct = Math.round((tab ? tab.zoom : 1) * 100);
        const row = document.createElement('div');
        row.className = 'cm-item';
        row.style.justifyContent = 'space-between';
        row.innerHTML = `<span>${escapeHtml(item.label || '缩放')}</span><span class="cm-zoom-row">
          <button class="cm-zoom-btn" data-z="-1">−</button><span class="cm-zoom-val" id="cm-zoom-pct">${pct}%</span><button class="cm-zoom-btn" data-z="1">+</button>
        </span>`;
        row.querySelector('[data-z="-1"]').addEventListener('click', (e) => { e.stopPropagation(); changeZoom(-0.1); const cur = getActiveTab(); $('cm-zoom-pct').textContent = Math.round((cur ? cur.zoom : 1) * 100) + '%'; });
        row.querySelector('[data-z="1"]').addEventListener('click', (e) => { e.stopPropagation(); changeZoom(0.1); const cur = getActiveTab(); $('cm-zoom-pct').textContent = Math.round((cur ? cur.zoom : 1) * 100) + '%'; });
        menu.appendChild(row);
        return;
      }

      const row = document.createElement('div');
      row.className = 'cm-item' + (item.disabled ? ' disabled' : '') + (item.submenu ? ' has-sub' : '');
      let iconHtml = '';
      if (item.checked !== undefined) iconHtml = `<span class="cm-check">${item.checked ? '✓' : ''}</span>`;
      else if (item.iconHtml) iconHtml = `<span class="cm-icon">${item.iconHtml}</span>`;
      else if (item.icon && ICON_SVG[item.icon]) iconHtml = `<span class="cm-icon">${ICON_SVG[item.icon]}</span>`;
      else iconHtml = `<span class="cm-icon"></span>`;

      row.innerHTML = `${iconHtml}<span class="cm-label">${escapeHtml(item.label)}</span>` +
        (item.shortcut ? `<span class="cm-shortcut">${escapeHtml(item.shortcut)}</span>` : '') +
        (item.submenu ? '<span class="cm-arrow">▸</span>' : '');

      if (!item.disabled) {
        row.addEventListener('click', (e) => {
          if (item.submenu) { e.stopPropagation(); openSubmenu(row, item.submenu); return; }
          e.stopPropagation();
          closeMenus();
          try { if (item.action) item.action(); } catch (err) { console.error(err); }
        });
        if (item.submenu) {
          row.addEventListener('mouseenter', () => {
            clearTimeout(state.subMenuCloseTimer);
            document.querySelectorAll('.cm-item.sub-hover').forEach(x => x.classList.remove('sub-hover'));
            row.classList.add('sub-hover');
            openSubmenu(row, item.submenu);
          });
        } else {
          row.addEventListener('mouseenter', () => {
            if (!isSub) scheduleSubmenuClose();
          });
        }
      }
      menu.appendChild(row);
    });
  }

  function openSubmenu(anchorRow, subItems) {
    const sub = $('sub-menu');
    renderMenuItems(sub, subItems, true);
    sub.style.display = 'block';
    const r = anchorRow.getBoundingClientRect();
    positionMenuInViewport(sub, r.right - 2, r.top - 5);
  }

  function scheduleSubmenuClose() {
    clearTimeout(state.subMenuCloseTimer);
    state.subMenuCloseTimer = setTimeout(() => {
      const sub = $('sub-menu');
      if (sub.matches(':hover')) return;
      sub.style.display = 'none';
      document.querySelectorAll('.cm-item.sub-hover').forEach(x => x.classList.remove('sub-hover'));
    }, 250);
  }

  function positionMenuInViewport(menu, x, y) {
    menu.style.maxHeight = (window.innerHeight - 12) + 'px';
    menu.style.overflowY = 'auto';
    menu.style.left = '0px';
    menu.style.top = '0px';
    const rect = menu.getBoundingClientRect();
    const nx = Math.max(4, Math.min(x, window.innerWidth - rect.width - 6));
    const ny = Math.max(4, Math.min(y, window.innerHeight - rect.height - 6));
    menu.style.left = nx + 'px';
    menu.style.top = ny + 'px';
  }

  function toggleMainMenu(anchorBtn) {
    const menu = $('context-menu');
    if (menu.style.display === 'block' && menu.dataset.menuKind === 'main') {
      closeMenus();
      menu.dataset.menuKind = '';
      return;
    }
    closeAllBubbles();
    closeOmniDropdown();
    closeMenus();

    const items = [
      { label: '新建标签页', icon: 'plus', shortcut: 'Ctrl+T', action: () => openTab('flumi://newtab', { active: true }) },
      { label: '新建窗口', icon: 'window', shortcut: 'Ctrl+N', action: () => chromeApi.invoke('win:new', { incognito: false }) },
      { label: '新建无痕窗口', icon: 'incog', shortcut: 'Ctrl+Shift+N', action: () => chromeApi.invoke('win:new', { incognito: true }) },
      { type: 'sep' },
      { label: '历史记录', icon: 'history', shortcut: 'Ctrl+H', action: () => openTab('flumi://history', { active: true }) },
      { label: '下载内容', icon: 'download', shortcut: 'Ctrl+J', action: () => openTab('flumi://downloads', { active: true }) },
      {
        label: '书签', icon: 'star',
        submenu: [
          { label: '书签管理器', shortcut: 'Alt+Shift+B', action: () => openTab('flumi://bookmarks') },
          { label: '显示书签栏', checked: state.settings.showBookmarksBar !== false, shortcut: 'Ctrl+Shift+B', action: () => toggleBookmarksBar() },
          { type: 'sep' },
          ...state.bookmarks.slice(0, 6).map(b => ({ label: b.title || b.url, action: () => openTab(b.url) }))
        ]
      },
      { type: 'sep' },
      { type: 'zoom', label: '缩放' },
      { label: '打印…', icon: 'print', shortcut: 'Ctrl+P', action: () => doPrint() },
      { label: '查找…', icon: 'find', shortcut: 'Ctrl+F', action: () => openFindBar() },
      { label: '全屏', icon: 'full', shortcut: 'F11', action: () => toggleFullscreen() },
      { type: 'sep' },
      {
        label: '更多工具', icon: 'server',
        submenu: [
          { label: '查看网页源代码', shortcut: 'Ctrl+U', action: () => openViewSource() },
          { label: 'GURT DNS 控制台', icon: 'globe', action: () => openTab('flumi://dns') },
          { label: '本地 GURT 服务器状态', action: () => openTab('flumi://settings#server') },
          { label: '重启本地 GURT 服务器', action: () => chromeApi.invoke('localserver:restart', {}).then(() => alertToast('本地 GURT 服务器已重启')) },
          { label: '清除 DNS 缓存', action: () => chromeApi.invoke('dns:cache:clear').then(() => alertToast('DNS 缓存已清除')) }
        ]
      },
      { label: 'Flumi 开发者工具 (Lua)', icon: 'devtools', shortcut: 'F12', action: () => toggleDevTools() },
      { label: 'Chromium 开发者工具', icon: 'devtools', shortcut: 'Ctrl+Shift+I', action: () => openNativeDevTools() },
      { type: 'sep' },
      { label: '设置', icon: 'settings', action: () => openTab('flumi://settings') },
      { label: '关于 Flumi Plus', icon: 'info', action: () => openTab('flumi://version') }
    ];
    renderMenuItems(menu, items, false);
    menu.dataset.menuKind = 'main';
    menu.style.display = 'block';
    const r = anchorBtn.getBoundingClientRect();
    positionMenuInViewport(menu, r.right - 300, r.bottom + 4);
    if (anchorBtn && anchorBtn.classList.contains('tool-btn')) anchorBtn.classList.add('menu-open');
  }

  function togglePuzzleMenu(anchorBtn) {
    closeAllBubbles();
    closeMenus();
    const items = [
      { label: 'Flumi Lua 开发者工具', shortcut: 'F12', action: () => toggleDevTools() },
      { label: 'Chromium DevTools', shortcut: 'Ctrl+Shift+I', action: () => openNativeDevTools() },
      { type: 'sep' },
      { label: '网络请求监控 (Network)', action: () => { openDevToolsTab('network'); } },
      { label: 'TLS 证书详情 (Security)', action: () => { openDevToolsTab('security'); } },
      { type: 'sep' },
      { label: 'GURT DNS 控制台', icon: 'globe', action: () => openTab('flumi://dns') },
      { label: '打开本地 GURT 服务器设置', icon: 'settings', action: () => openTab('flumi://settings#server') },
      { label: '运行本地服务器 (独立目录模式)', action: () => alertToast('在项目目录运行：npm run server -- --dir ./site') }
    ];
    const menu = $('context-menu');
    renderMenuItems(menu, items, false);
    menu.dataset.menuKind = 'puzzle';
    menu.style.display = 'block';
    const r = anchorBtn.getBoundingClientRect();
    positionMenuInViewport(menu, r.right - 275, r.bottom + 4);
    anchorBtn.classList.add('menu-open');
  }

  function showGuestContextMenu(p, rectLeft, rectTop) {
    const mx = rectLeft + (p.x || 0);
    const my = rectTop + (p.y || 0);
    const tab = state.tabs.find(t => {
      try { return t.el.getWebContentsId() === p.webContentsId; } catch { return false; }
    }) || getActiveTab();
    const wv = tab ? tab.el : null;
    const items = [];

    if (p.linkURL) {
      items.push(
        { label: '在新标签页中打开链接', icon: 'link', action: () => openTab(p.linkURL) },
        { label: '在后台新标签页中打开链接', action: () => openTab(p.linkURL, { active: false }) },
        { label: '在新窗口中打开链接', action: () => chromeApi.invoke('win:new', { url: p.linkURL }) },
        { label: '复制链接地址', icon: 'copy', shortcut: 'Alt+Shift+C', action: () => chromeApi.clipboard.writeText(p.linkURL) }
      );
      if (/^https?:/i.test(p.linkURL)) items.push({ label: '在系统默认浏览器中打开', icon: 'globe', action: () => chromeApi.invoke('app:openExternal', p.linkURL) });
      items.push({ type: 'sep' });
    }

    if (p.srcURL && p.mediaType === 'image') {
      items.push(
        { label: '在新标签页中打开图片', action: () => openTab(p.srcURL) },
        { label: '复制图片地址', icon: 'copy', action: () => chromeApi.clipboard.writeText(p.srcURL) },
        { type: 'sep' }
      );
    }

    const ef = p.editFlags || {};
    if (p.isEditable) {
      items.push(
        { label: '撤销', shortcut: 'Ctrl+Z', disabled: ef.canUndo === false, action: () => { if (wv) wv.undo(); } },
        { label: '重做', shortcut: 'Ctrl+Y', disabled: ef.canRedo === false, action: () => { if (wv) wv.redo(); } },
        { type: 'sep' },
        { label: '剪切', icon: 'cut', shortcut: 'Ctrl+X', disabled: ef.canCut === false, action: () => { if (wv) wv.cut(); } },
        { label: '复制', icon: 'copy', shortcut: 'Ctrl+C', disabled: ef.canCopy === false, action: () => { if (wv) wv.copy(); } },
        { label: '粘贴', shortcut: 'Ctrl+V', disabled: ef.canPaste === false, action: () => { if (wv) wv.paste(); } },
        { label: '全选', shortcut: 'Ctrl+A', disabled: ef.canSelectAll === false, action: () => { if (wv) wv.selectAll(); } },
        { type: 'sep' }
      );
    } else if (p.selectionText && p.selectionText.trim()) {
      items.push({ label: '复制', icon: 'copy', shortcut: 'Ctrl+C', action: () => { if (wv) wv.copy(); } }, { type: 'sep' });
    }

    items.push(
      { label: '返回', icon: 'back', disabled: !p.canGoBack, action: () => { if (wv) wv.goBack(); } },
      { label: '前进', icon: 'forward', disabled: !p.canGoForward, action: () => { if (wv) wv.goForward(); } },
      { label: '重新加载', icon: 'reload', shortcut: 'Ctrl+R', action: () => { if (wv) wv.reload(); } },
      { type: 'sep' },
      { label: '在此页面上查找…', icon: 'find', shortcut: 'Ctrl+F', action: () => { if (tab && tab.id !== state.activeTabId) activateTab(tab.id); openFindBar(); } },
      { label: '查看网页源代码', icon: 'source', shortcut: 'Ctrl+U', action: () => openTab('flumi://view-source?url=' + encodeURIComponent(p.pageURL || tab && tab.url || '')) },
      { label: '检查（Flumi Lua 调试）', icon: 'devtools', shortcut: 'F12', action: () => { if (tab && tab.id !== state.activeTabId) activateTab(tab.id); openDevToolsTab('console'); } },
      { label: 'Chromium 开发者工具', icon: 'devtools', action: () => chromeApi.invoke('devtools:openNative', p.webContentsId || (wv ? wv.getWebContentsId() : 0)) }
    );

    showContextMenu(items, mx, my);
  }

  // ---------------------------------------------------------------------------
  // Find Bar, Zoom, Print, Fullscreen, View Source, DevTools Native
  // ---------------------------------------------------------------------------

  function openFindBar() {
    state.findOpen = true;
    $('find-bar').style.display = 'flex';
    const inp = $('find-input');
    inp.focus();
    inp.select();
  }

  function closeFindBar() {
    state.findOpen = false;
    $('find-bar').style.display = 'none';
    const tab = getActiveTab();
    if (tab) {
      try { tab.el.stopFindInPage('clearSelection'); } catch {}
      try { tab.el.focus(); } catch {}
    }
    $('find-count').textContent = '';
  }

  function runFind(forward, findNext) {
    const text = $('find-input').value;
    const tab = getActiveTab();
    if (!tab || !text) { $('find-count').textContent = ''; return; }
    try { tab.el.findInPage(text, { forward: forward !== false, findNext: !!findNext }); } catch {}
  }

  function changeZoom(delta) {
    const tab = getActiveTab();
    if (!tab) return;
    if (delta === 0) tab.zoom = 1;
    else tab.zoom = Math.max(0.25, Math.min(3, Math.round((tab.zoom + delta) * 100) / 100));
    try { tab.el.setZoomFactor(tab.zoom); } catch {}
    showZoomBubble();
  }

  function showZoomBubble() {
    const tab = getActiveTab();
    if (!tab) return;
    $('zoom-text').textContent = Math.round(tab.zoom * 100) + '%';
    $('zoom-bubble').style.display = 'flex';
    clearTimeout(state.zoomTimer);
    state.zoomTimer = setTimeout(() => { $('zoom-bubble').style.display = 'none'; }, 2200);
  }

  function doPrint() {
    const tab = getActiveTab();
    if (tab) { try { tab.el.print(); } catch {} }
  }

  function toggleFullscreen() {
    const el = document.documentElement;
    if (!document.fullscreenElement) el.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
  }

  function openViewSource() {
    const tab = getActiveTab();
    const url = tab ? tab.url : '';
    if (!url) return;
    openTab('flumi://view-source?url=' + encodeURIComponent(url));
  }

  function openNativeDevTools() {
    const tab = getActiveTab();
    if (!tab) return;
    let id;
    try { id = tab.el.getWebContentsId(); } catch {}
    if (id) chromeApi.invoke('devtools:openNative', id);
  }

  function toggleBookmarksBar() {
    const next = !(state.settings.showBookmarksBar !== false);
    state.settings.showBookmarksBar = next;
    renderBookmarksBar();
    chromeApi.invoke('settings:set', { showBookmarksBar: next });
  }

  function alertToast(msg) {
    const div = document.createElement('div');
    div.textContent = msg;
    div.style.cssText = 'position:fixed;bottom:28px;left:50%;transform:translateX(-50%);background:#323232;color:#fff;padding:10px 20px;border-radius:8px;font-size:13px;z-index:500;box-shadow:0 4px 14px rgba(0,0,0,.3)';
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 2600);
  }

  // ---------------------------------------------------------------------------
  // Flumi DevTools Drawer
  // ---------------------------------------------------------------------------

  function toggleDevTools(forceState) {
    state.devtoolsOpen = forceState !== undefined ? !!forceState : !state.devtoolsOpen;
    const drawer = $('devtools-drawer');
    drawer.style.display = state.devtoolsOpen ? 'flex' : 'none';
    drawer.style.height = state.devtoolsHeight + 'px';
    if (state.devtoolsOpen) refreshDevToolsForTabSwitch();
  }

  function openDevToolsTab(tabName) {
    state.devtoolsTab = tabName || 'console';
    document.querySelectorAll('.dt-tab').forEach(el => el.classList.toggle('active', el.dataset.dtTab === state.devtoolsTab));
    ['console', 'network', 'security'].forEach(k => {
      $('dt-' + k).classList.toggle('active', k === state.devtoolsTab);
    });
    $('dt-filter').style.display = state.devtoolsTab === 'network' ? '' : 'none';
    if (!state.devtoolsOpen) toggleDevTools(true);
    if (state.devtoolsTab === 'network') loadNetworkRows();
    if (state.devtoolsTab === 'security') renderDevToolsSecurity();
    if (state.devtoolsTab === 'console') $('dt-repl-input').focus();
  }

  function refreshDevToolsForTabSwitch() {
    openDevToolsTab(state.devtoolsTab);
    renderConsoleLogs();
  }

  function addTabLog(tab, entry) {
    if (!tab.logs) tab.logs = [];
    tab.logs.push(entry);
    if (tab.logs.length > 600) tab.logs.splice(0, tab.logs.length - 600);
    if (state.devtoolsOpen && tab.id === state.activeTabId && state.devtoolsTab === 'console') {
      appendConsoleRow(entry, $('dt-console-output'));
      $('dt-console-output').scrollTop = $('dt-console-output').scrollHeight;
    }
    updateDevToolsBadge();
  }

  function updateDevToolsBadge() {
    const tab = getActiveTab();
    const errs = tab && tab.logs ? tab.logs.filter(l => l.level === 'error').length : 0;
    const badge = $('dt-err-badge');
    if (errs > 0 && state.devtoolsTab !== 'console') {
      badge.textContent = errs > 99 ? '99+' : String(errs);
      badge.style.display = 'inline-block';
    } else badge.style.display = 'none';
  }

  function formatLogText(text) {
    return escapeHtml(text).replace(/\n/g, '\n');
  }

  function appendConsoleRow(entry, container) {
    if (!container) return;
    const row = document.createElement('div');
    row.className = 'dt-log-row ' + (entry.level || 'log');
    const d = new Date(entry.timestamp || Date.now());
    const ts = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    row.innerHTML = `<span class="dt-log-time">${ts}</span><span class="dt-log-text">${formatLogText(entry.text)}</span>`;
    container.appendChild(row);
  }

  function renderConsoleLogs() {
    const box = $('dt-console-output');
    box.innerHTML = '';
    const tab = getActiveTab();
    if (!tab) return;
    if (!tab.logs || !tab.logs.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'color:#80868b;padding:14px 12px;font-family:Consolas,monospace;font-size:12px';
      empty.textContent = tab.url && tab.url.startsWith('gurt:')
        ? '// Flumi Lua Console — 页面 Lua trace 输出会显示在这里，也可以直接在下方输入 Lua 表达式执行。'
        : '// 提示：Lua REPL 仅在 gurt:// 页面中生效（当前页面为 ' + (tab.url || '') + '）。请打开 gurt://lua.web 体验。';
      box.appendChild(empty);
    } else {
      tab.logs.forEach(entry => appendConsoleRow(entry, box));
    }
    box.scrollTop = box.scrollHeight;
    updateDevToolsBadge();
  }

  function loadNetworkRows() {
    chromeApi.invoke('network:log').then(rows => {
      state.networkRows = rows || [];
      renderNetworkTable();
    }).catch(() => {});
  }

  function renderNetworkTable() {
    const tb = $('dt-net-body');
    const filter = (state.netFilter || '').toLowerCase();
    const rows = state.networkRows.slice().reverse().filter(r => !filter || (r.url || '').toLowerCase().includes(filter)).slice(0, 300);
    tb.innerHTML = rows.map((r) => {
      const key = r.id || (r.timestamp + ':' + r.url);
      const st = r.status || 0;
      const stClass = st >= 200 && st < 300 ? 'st-ok' : st >= 300 && st < 400 ? 'st-redir' : st === 0 ? 'st-err' : '';
      let shortUrl = r.url || '';
      try { const u = new URL(shortUrl); shortUrl = (u.pathname + u.search) || '/'; if (shortUrl === '/') shortUrl = u.host; } catch {}
      const typeLabel = ({ document: 'document', style: 'stylesheet', image: 'image', script: 'script', font: 'font', fetch: 'fetch', xhr: 'xhr', '': 'other' }[String(r.type || '').toLowerCase()] || r.type || 'other');
      return `<tr data-net-key="${escapeHtml(key)}" class="${key === state.selectedNetKey ? 'selected' : ''}">
        <td title="${escapeHtml(r.url)}">${escapeHtml(shortUrl)}</td>
        <td>${escapeHtml(r.method || 'GET')}</td>
        <td class="${stClass}">${st || 'ERR'}</td>
        <td>${escapeHtml(typeLabel)}</td>
        <td>${escapeHtml(r.protocol || 'GURT/1.0')}</td>
        <td>${fmtBytes(r.size || 0)}</td>
        <td>${(r.timeMs != null ? r.timeMs + ' ms' : '-')}</td>
      </tr>`;
    }).join('');

    tb.querySelectorAll('tr[data-net-key]').forEach(tr => {
      tr.addEventListener('click', () => {
        state.selectedNetKey = tr.dataset.netKey;
        renderNetworkTable();
        renderNetworkDetail(rows.find(r => (r.id || (r.timestamp + ':' + r.url)) === state.selectedNetKey));
      });
    });
  }

  function renderNetworkDetail(r) {
    const box = $('dt-net-detail');
    if (!r) { box.innerHTML = '<div class="dt-empty">点击左侧请求查看标头、TLS 证书与响应预览</div>'; return; }
    const headers = r.headers || {};
    const tls = r.tlsInfo || {};
    const cert = tls.peerCert || {};
    box.innerHTML = `
      <h4>常规 (General)</h4>
      <div class="kv-row"><span>Request URL</span><span>${escapeHtml(r.url)}</span></div>
      <div class="kv-row"><span>Request Method</span><span>${escapeHtml(r.method || 'GET')}</span></div>
      <div class="kv-row"><span>Status Code</span><span>${r.status || 0} ${escapeHtml(r.statusText || r.error || '')}</span></div>
      <div class="kv-row"><span>Remote Address</span><span>${escapeHtml(r.remoteAddress || '-')}</span></div>
      <div class="kv-row"><span>Protocol</span><span>${escapeHtml(r.protocol || 'GURT/1.0')}</span></div>
      <div class="kv-row"><span>耗时 / 大小</span><span>${r.timeMs || 0} ms / ${fmtBytes(r.size || 0)}</span></div>
      ${tls.protocol ? `<h4>GURT TLS 安全信息</h4>
      <div class="kv-row"><span>TLS Version</span><span>${escapeHtml(tls.protocol)}</span></div>
      <div class="kv-row"><span>ALPN</span><span>${escapeHtml(tls.alpn || '')}</span></div>
      <div class="kv-row"><span>Cipher</span><span>${escapeHtml(tls.cipher || '')}</span></div>
      <div class="kv-row"><span>Subject</span><span>${escapeHtml(cert.subject || '')}</span></div>
      <div class="kv-row"><span>Issuer</span><span>${escapeHtml(cert.issuer || '')}</span></div>` : ''}
      ${Object.keys(headers).length ? `<h4>响应标头 (Response Headers)</h4>${Object.entries(headers).map(([k, v]) => `<div class="kv-row"><span>${escapeHtml(k)}</span><span>${escapeHtml(v)}</span></div>`).join('')}` : ''}
      ${r.bodyPreview ? `<h4>响应预览 (Preview)</h4><div class="dt-preview">${escapeHtml(r.bodyPreview)}</div>` : ''}`;
  }

  function renderDevToolsSecurity() {
    const tab = getActiveTab();
    const box = $('dt-security-content');
    chromeApi.invoke('tab:securityInfo', { url: tab ? tab.url : '' }).then(info => {
      info = info || {};
      const tls = info.tls || {};
      const cert = tls.peerCert || {};
      const ok = info.secure !== false && info.type !== 'http';
      const col = ok ? '#81c995' : '#f28b82';
      box.innerHTML = `
        <div class="dt-sec-card">
          <div class="dt-sec-top">
            <div style="color:${col};font-size:26px">${ok ? '🔒' : '⚠️'}</div>
            <div>
              <div class="dt-sec-title" style="color:${col}">${escapeHtml(info.title || '连接安全信息')}</div>
              <div class="dt-sec-sub">${escapeHtml(info.description || '')}</div>
            </div>
          </div>
          <div class="dt-sec-grid">
            <span class="k">来源 Origin</span><span class="v">${escapeHtml(info.origin || (tab && tab.url) || '-')}</span>
            ${tls.protocol ? `
            <span class="k">TLS 协议版本</span><span class="v">${escapeHtml(tls.protocol)}</span>
            <span class="k">ALPN 协商协议</span><span class="v">${escapeHtml(tls.alpn || '-')}</span>
            <span class="k">加密套件 Cipher</span><span class="v">${escapeHtml(tls.cipher || '-')}</span>
            <span class="k">TLS 握手耗时</span><span class="v">${tls.tlsMs != null ? tls.tlsMs + ' ms' : '-'}</span>
            <span class="k">远端地址</span><span class="v">${escapeHtml(tls.remoteAddress || '-')}</span>
            <span class="k">证书 Subject</span><span class="v">${escapeHtml(cert.subject || '-')}</span>
            <span class="k">证书颁发者 Issuer</span><span class="v">${escapeHtml(cert.issuer || '-')}</span>
            <span class="k">主题备用名称 SAN</span><span class="v">${escapeHtml(cert.subjectAltName || '-')}</span>
            <span class="k">有效期 From</span><span class="v">${escapeHtml(cert.validFrom || '-')}</span>
            <span class="k">有效期 To</span><span class="v">${escapeHtml(cert.validTo || '-')}</span>
            <span class="k">SHA-256 指纹</span><span class="v">${escapeHtml(cert.fingerprint256 || '-')}</span>
            <span class="k">手动放行证书错误</span><span class="v">${info.bypassed ? '是（已对当前主机临时放行）' : '否'}</span>` : '<span class="k">说明</span><span class="v">此页面为内置页面或非 GURT 页面，未使用 GURT TLS 通道。</span>'}
            <span class="k">受信任的 GURT CA</span><span class="v">GurtCA (gurted-ca.crt) · ArsonCA · Flumi Plus Local Dev CA · 用户导入的根 CA · 系统根证书</span>
          </div>
        </div>`;
    });
  }

  const replHistory = [];
  let replHistoryIdx = -1;

  function submitRepl() {
    const inp = $('dt-repl-input');
    const code = inp.value.trim();
    if (!code) return;
    inp.value = '';
    replHistory.push(code);
    replHistoryIdx = replHistory.length;

    const tab = getActiveTab();
    if (!tab) return;
    addTabLog(tab, { level: 'command', text: code, timestamp: Date.now() });
    let wcId = 0;
    try { wcId = tab.el.getWebContentsId(); } catch {}
    chromeApi.invoke('lua:eval', { webContentsId: wcId, code }).then(r => {
      if (r && !r.ok) addTabLog(tab, { level: 'error', text: r.error || 'REPL 执行失败', timestamp: Date.now() });
    });
    // Safety timeout feedback if page never answers (e.g. non-gurt page)
    setTimeout(() => {}, 50);
  }

  // ---------------------------------------------------------------------------
  // Shortcuts from main
  // ---------------------------------------------------------------------------

  function handleShortcut(action, arg) {
    const tab = getActiveTab();
    switch (action) {
      case 'new-tab': openTab('flumi://newtab', { active: true }); break;
      case 'close-tab': if (tab) closeTab(tab.id); break;
      case 'new-window': chromeApi.invoke('win:new', { incognito: false }); break;
      case 'new-incognito-window': chromeApi.invoke('win:new', { incognito: true }); break;
      case 'reopen-closed-tab': reopenClosedTab(); break;
      case 'focus-omnibox': focusOmnibox(); break;
      case 'reload': if (tab) { if (tab.loading) { try { tab.el.stop(); } catch {} } else { try { tab.el.reload(); } catch {} } } break;
      case 'hard-reload': if (tab) { try { tab.el.reloadIgnoringCache(); } catch {} } break;
      case 'bookmark': if (tab) openBookmarkBubble(true); break;
      case 'find': openFindBar(); break;
      case 'history': openTab('flumi://history'); break;
      case 'downloads': openTab('flumi://downloads'); break;
      case 'view-source': openViewSource(); break;
      case 'print': doPrint(); break;
      case 'toggle-bookmarks-bar': toggleBookmarksBar(); break;
      case 'devtools-chromium': openNativeDevTools(); break;
      case 'devtools-flumi': toggleDevTools(); break;
      case 'fullscreen': toggleFullscreen(); break;
      case 'back': if (tab) { try { tab.el.goBack(); } catch {} } break;
      case 'forward': if (tab) { try { tab.el.goForward(); } catch {} } break;
      case 'home': if (tab) navigateTab(tab, 'flumi://newtab'); break;
      case 'next-tab': {
        if (state.tabs.length > 1) {
          const i = state.tabs.findIndex(t => t.id === state.activeTabId);
          activateTab(state.tabs[(i + 1) % state.tabs.length].id);
        }
        break;
      }
      case 'prev-tab': {
        if (state.tabs.length > 1) {
          const i = state.tabs.findIndex(t => t.id === state.activeTabId);
          activateTab(state.tabs[(i - 1 + state.tabs.length) % state.tabs.length].id);
        }
        break;
      }
      case 'switch-tab-index': {
        const t = state.tabs[arg];
        if (t) activateTab(t.id);
        break;
      }
      case 'zoom-in': changeZoom(0.1); break;
      case 'zoom-out': changeZoom(-0.1); break;
      case 'zoom-reset': changeZoom(0); break;
      case 'open-url-new-tab': if (arg) openTab(arg, { active: true }); break;
      case 'open-in-new-window': if (arg) chromeApi.invoke('win:new', { url: arg, incognito: false }); break;
      default: break;
    }
  }

  // ---------------------------------------------------------------------------
  // Theme & DNS status indicator
  // ---------------------------------------------------------------------------

  function applyTheme() {
    let t = state.settings.theme || 'system';
    if (t === 'system') t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.body.dataset.theme = t;
  }

  function refreshDnsIndicator() {
    chromeApi.invoke('dns:status').then(st => {
      state.dnsStatus = st;
      const dot = $('dns-dot');
      dot.className = 'dns-dot';
      if (!st) return;
      if (st.mode === 'local' && st.localRunning) dot.classList.add('ok');
      else if (st.upstream && st.upstream.ok) dot.classList.add('ok');
      else dot.classList.add('warn');
      $('dns-indicator-btn').title = `GURT DNS：${st.mode === 'local' ? '内置本地解析器' : st.effectiveServer}${st.localServerRunning ? ' · 本地服务器运行中 (端口 ' + st.localServerPort + ')' : ''}`;
    }).catch(() => {});
  }

  // ---------------------------------------------------------------------------
  // UI Bindings
  // ---------------------------------------------------------------------------

  function bindUiEvents() {
    // Window controls
    $('win-min').addEventListener('click', () => chromeApi.invoke('win:minimize'));
    $('win-max').addEventListener('click', () => chromeApi.invoke('win:maximize'));
    $('win-close').addEventListener('click', () => chromeApi.invoke('win:close'));
    $('tabstrip').addEventListener('dblclick', (e) => { if (!e.target.closest('.tab, button')) chromeApi.invoke('win:maximize'); });

    $('new-tab-btn').addEventListener('click', () => openTab('flumi://newtab', { active: true }));

    // Navigation buttons
    $('btn-back').addEventListener('click', () => { const t = getActiveTab(); if (t) try { t.el.goBack(); } catch {} });
    $('btn-forward').addEventListener('click', () => { const t = getActiveTab(); if (t) try { t.el.goForward(); } catch {} });
    $('btn-reload').addEventListener('click', () => {
      const t = getActiveTab();
      if (!t) return;
      if (t.loading) { try { t.el.stop(); } catch {} }
      else { try { t.el.reload(); } catch {} }
    });

    // Security button, Star, Downloads, Menu
    $('security-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleSecurityBubble(); });
    $('star-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const bub = $('star-bubble');
      if (bub.style.display === 'block') closeBubble('star-bubble');
      else openBookmarkBubble(false);
    });
    $('downloads-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const bub = $('downloads-bubble');
      if (bub.style.display === 'block') { closeBubble('downloads-bubble'); return; }
      closeAllBubbles();
      closeMenus();
      chromeApi.invoke('downloads:list').then(list => {
        state.downloads = list || [];
        renderDownloadsBubble();
        bub.style.display = 'block';
        const r = $('downloads-btn').getBoundingClientRect();
        bub.style.right = (window.innerWidth - r.right - 6) + 'px';
        bub.style.top = (r.bottom + 8) + 'px';
        bub.style.left = 'auto';
      });
    });
    $('menu-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleMainMenu($('menu-btn')); });
    $('puzzle-btn').addEventListener('click', (e) => { e.stopPropagation(); togglePuzzleMenu($('puzzle-btn')); });
    $('dns-indicator-btn').addEventListener('click', () => openTab('flumi://dns'));

    // Omnibox input behavior
    const omni = $('omnibox');
    omni.addEventListener('focus', () => {
      $('omnibox-wrap').classList.add('focused');
      state.omniOpen = true;
      openOmniDropdown();
      setTimeout(() => { if (document.activeElement === omni) omni.select(); }, 0);
    });
    omni.addEventListener('blur', () => {
      // Delay slightly so mousedown on dropdown can run
      setTimeout(() => {
        if (!state.omniOpen) return;
        if (!document.activeElement || !document.activeElement.closest || (!document.activeElement.closest('#omnibox-wrap') && !document.activeElement.closest('#omni-dropdown'))) {
          closeOmniDropdown(true);
        }
      }, 120);
    });
    omni.addEventListener('input', () => {
      if (state.omniSuppress) return;
      state.omniOpen = true;
      state.omniSuggestions = buildOmniSuggestions(omni.value);
      state.omniSelected = omni.value.trim() ? 0 : -1;
      renderOmniDropdown();
    });
    omni.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!state.omniOpen) openOmniDropdown();
        else if (state.omniSuggestions.length) {
          state.omniSelected = (state.omniSelected + 1) % state.omniSuggestions.length;
          renderOmniDropdown();
          const sel = state.omniSuggestions[state.omniSelected];
          if (sel) omni.value = sel.primary;
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (state.omniOpen && state.omniSuggestions.length) {
          state.omniSelected = (state.omniSelected - 1 + state.omniSuggestions.length) % state.omniSuggestions.length;
          renderOmniDropdown();
          const sel = state.omniSuggestions[state.omniSelected];
          if (sel) omni.value = sel.primary;
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        let targetUrl = omni.value;
        if (state.omniOpen && state.omniSelected >= 0 && state.omniSuggestions[state.omniSelected]) {
          targetUrl = state.omniSuggestions[state.omniSelected].url;
        }
        closeOmniDropdown();
        omni.blur();
        if (e.altKey) openTab(normalizeInput(targetUrl), { active: true });
        else navigateTab(getActiveTab(), targetUrl);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeOmniDropdown(true);
        omni.blur();
      }
    });

    // Global mousedown to close popups
    document.addEventListener('mousedown', (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (!t.closest('#context-menu') && !t.closest('#sub-menu') && !t.closest('#menu-btn') && !t.closest('#puzzle-btn') && !t.closest('.bm-item')) {
        closeMenus();
      }
      if (!t.closest('#security-bubble') && !t.closest('#security-btn')) closeBubble('security-bubble');
      if (!t.closest('#star-bubble') && !t.closest('#star-btn')) closeBubble('star-bubble');
      if (!t.closest('#downloads-bubble') && !t.closest('#downloads-btn')) closeBubble('downloads-bubble');
      if (!t.closest('#omnibox-wrap') && !t.closest('#omni-dropdown')) {
        if (state.omniOpen) closeOmniDropdown(true);
      }
    });

    window.addEventListener('blur', () => {
      closeMenus();
    });

    // Find bar
    $('find-input').addEventListener('input', () => runFind(true, false));
    $('find-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); runFind(!e.shiftKey, true); }
      if (e.key === 'Escape') { e.preventDefault(); closeFindBar(); }
    });
    $('find-next').addEventListener('click', () => runFind(true, true));
    $('find-prev').addEventListener('click', () => runFind(false, true));
    $('find-close').addEventListener('click', closeFindBar);

    // Zoom bubble buttons
    document.querySelectorAll('.zoom-btn').forEach(b => b.addEventListener('click', () => changeZoom(b.dataset.zoom === '+' ? 0.1 : -0.1)));

    // DevTools controls
    document.querySelectorAll('.dt-tab').forEach(btn => btn.addEventListener('click', () => openDevToolsTab(btn.dataset.dtTab)));
    $('dt-close-btn').addEventListener('click', () => toggleDevTools(false));
    $('dt-native-btn').addEventListener('click', openNativeDevTools);
    $('dt-clear-btn').addEventListener('click', () => {
      if (state.devtoolsTab === 'network') {
        state.networkRows = [];
        chromeApi.invoke('network:clear').then(() => renderNetworkTable());
      } else {
        const tab = getActiveTab();
        if (tab) tab.logs = [];
        renderConsoleLogs();
      }
    });
    $('dt-filter').addEventListener('input', (e) => { state.netFilter = e.target.value; renderNetworkTable(); });
    $('dt-repl-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submitRepl(); }
      else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (replHistory.length) { replHistoryIdx = Math.max(0, replHistoryIdx - 1); $('dt-repl-input').value = replHistory[replHistoryIdx] || ''; }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        replHistoryIdx = Math.min(replHistory.length, replHistoryIdx + 1);
        $('dt-repl-input').value = replHistory[replHistoryIdx] || '';
      }
    });
    $('dt-resizer').addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startY = e.clientY;
      const startH = state.devtoolsHeight;
      const onMove = (ev) => {
        const h = Math.max(140, Math.min(window.innerHeight * 0.78, startH + (startY - ev.clientY)));
        state.devtoolsHeight = h;
        $('devtools-drawer').style.height = h + 'px';
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    // Global keydown in shell (for find bar Esc, fullscreen Esc, zoom via Ctrl)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.findOpen) closeFindBar();
      if (e.key === 'F12') { e.preventDefault(); toggleDevTools(); }
    });

    // IPC events from main
    chromeApi.on('shortcut', (action, arg) => handleShortcut(action, arg));
    chromeApi.on('downloads:event', (payload) => {
      if (!payload) return;
      state.downloads = payload.downloads || [];
      state.activeDownloads = payload.activeCount || 0;
      refreshDownloadsUI();
    });
    chromeApi.on('settings:changed', (s) => {
      if (!s) return;
      const prevBar = state.settings.showBookmarksBar;
      state.settings = Object.assign({}, state.settings, s);
      applyTheme();
      if (prevBar !== state.settings.showBookmarksBar) renderBookmarksBar();
      refreshDnsIndicator();
    });
    chromeApi.on('network-event', (entry) => {
      if (!entry) return;
      state.networkRows.push(entry);
      if (state.networkRows.length > 600) state.networkRows.splice(0, state.networkRows.length - 600);
      if (state.devtoolsOpen && state.devtoolsTab === 'network') renderNetworkTable();
    });
    chromeApi.on('guest-context-menu', (payload) => {
      // Locate webview element by webContentsId
      let targetTab = null;
      for (const t of state.tabs) {
        try { if (t.el.getWebContentsId() === payload.webContentsId) { targetTab = t; break; } } catch {}
      }
      const wv = targetTab ? targetTab.el : (getActiveTab() ? getActiveTab().el : null);
      const rect = wv ? wv.getBoundingClientRect() : { left: 0, top: 110 };
      showGuestContextMenu(payload, rect.left, rect.top);
    });

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (state.settings.theme === 'system') applyTheme();
    });

    // Refresh bookmark state & history cache periodically
    setInterval(() => {
      refreshBookmarks();
      refreshHistoryCache();
      refreshDnsIndicator();
      if (state.historyCacheStale) { state.historyCacheStale = false; refreshHistoryCache(); }
    }, 5000);
  }

  // ---------------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------------

  async function init() {
    try {
      state.settings = Object.assign(state.settings, await chromeApi.invoke('settings:get'));
    } catch {}
    applyTheme();
    bindUiEvents();
    renderBookmarksBar();
    refreshDownloadsUI();

    await Promise.all([
      refreshBookmarks(),
      refreshHistoryCache(),
      chromeApi.invoke('dns:records:get').then(d => {
        if (d && d.all) state.dnsRecordsCache = Object.keys(d.all);
      }).catch(() => {}),
      chromeApi.invoke('downloads:list').then(list => {
        state.downloads = list || [];
        state.activeDownloads = state.downloads.filter(d => d.state === 'progressing').length;
        refreshDownloadsUI();
      }).catch(() => {})
    ]);

    const initialUrl = params.get('url') || 'flumi://newtab';
    openTab(initialUrl, { active: true });
    refreshDnsIndicator();
  }

  // Expose debug/smoke interface
  window.__flumiShell = {
    state,
    openTab: (url, opts) => openTab(url, opts),
    closeTab: (id) => closeTab(id, { keepWindow: true }),
    activateTab,
    navigateActiveTab: (url) => navigateTab(getActiveTab(), url),
    getActiveTab: () => {
      const t = getActiveTab();
      return t ? { id: t.id, url: t.url, title: t.title, loading: t.loading, logsCount: (t.logs || []).length } : null;
    },
    getTabs: () => state.tabs.map(t => ({ id: t.id, url: t.url, title: t.title, loading: t.loading, pinned: t.pinned })),
    getWebview: (tabId) => {
      const t = state.tabs.find(x => x.id === (tabId || state.activeTabId));
      return t ? t.el : null;
    },
    toggleDevTools: (v) => toggleDevTools(v),
    openDevToolsTab: (t) => openDevToolsTab(t),
    focusOmnibox,
    handleShortcut
  };

  init();
})();
