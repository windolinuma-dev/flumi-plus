'use strict';

/**
 * Flumi Plus webview preload.
 * - On flumi:// internal pages: exposes a safe allowlisted `window.flumiApi` bridge via contextBridge.
 * - On gurt:// (and local file:// HTML): runs a Fengari Lua VM in the isolated world and bridges
 *   gurt.* / trace / Time / JSON / Regex / WebSocket / fetch / Clipboard to the real DOM & main process.
 * - Intercepts link clicks and form submissions to implement Chrome-like GURT navigation.
 */

const { ipcRenderer, contextBridge } = require('electron');
const path = require('path');
const fs = require('fs');

const proto = window.location.protocol;

const INTERNAL_API_CHANNELS = new Set([
  'settings:get', 'settings:set', 'settings:update',
  'bookmarks:list', 'bookmarks:add', 'bookmarks:remove', 'bookmarks:update', 'bookmarks:toggle',
  'history:list', 'history:remove', 'history:clear',
  'downloads:list', 'downloads:clear', 'downloads:open', 'downloads:openPath', 'downloads:showInFolder', 'downloads:cancel',
  'dns:status', 'dns:records:get', 'dns:records:set', 'dns:records:add', 'dns:records:remove',
  'dns:resolveTest', 'dns:cache:clear', 'dns:cache:list', 'dns:upstream:test', 'dns:mode:set',
  'localserver:status', 'localserver:restart', 'localserver:toggle',
  'certs:list', 'certs:importDialog', 'certs:importPem', 'certs:remove', 'certs:bypass:list', 'certs:bypass:clear',
  'app:version', 'app:openExternal', 'app:openPath', 'dialog:chooseDirectory',
  'search:index:clear'
]);

if (proto === 'flumi:') {
  contextBridge.exposeInMainWorld('flumiApi', {
    invoke: (channel, ...args) => {
      if (!INTERNAL_API_CHANNELS.has(channel)) return Promise.reject(new Error('IPC channel not allowed: ' + channel));
      return ipcRenderer.invoke(channel, ...args);
    }
  });
} else {
  setupPageEnvironment();
}

function loadModuleSafe(relOrPkg) {
  try { return require(relOrPkg); } catch (_) {}
  const candidates = [];
  if (relOrPkg.startsWith('.')) {
    candidates.push(path.resolve(__dirname, relOrPkg));
    candidates.push(path.resolve(__dirname.replace(/app\.asar\.unpacked/g, 'app.asar'), relOrPkg));
  } else {
    candidates.push(path.resolve(__dirname, '..', '..', 'node_modules', relOrPkg));
    candidates.push(path.resolve(__dirname.replace(/app\.asar\.unpacked/g, 'app.asar'), '..', '..', 'node_modules', relOrPkg));
  }
  let lastErr = null;
  for (const c of candidates) {
    try { return require(c); } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('Cannot load module ' + relOrPkg);
}

function setupPageEnvironment() {
  const { parseGurtUrl } = (() => {
    // Lightweight URL helpers without requiring main process modules with circular deps
    return { parseGurtUrl: null };
  })();
  void parseGurtUrl;

  const cssUtils = loadModuleSafe('../main/css-utils.js');
  const { smartSplit, isUtilityClass, buildUtilityClassCss, parseInlineGurtStyle } = cssUtils;

  let rt = null; // current Lua runtime context (rebuilt on document.write navigation)
  let compilingStyleFlag = false;

  function resolveUrl(u) {
    const s = String(u || '').trim();
    if (!s) return location.href;
    if (/^(gurt|https?|file|data|blob|ws|wss|flumi):/i.test(s)) return s;
    try { return new URL(s, location.href).href; } catch { return s; }
  }

  function ensureUtilityStyleEl() {
    let st = document.getElementById('gurt-utility-sheet');
    if (!st) {
      st = document.createElement('style');
      st.id = 'gurt-utility-sheet';
      (document.head || document.documentElement).appendChild(st);
    }
    return st;
  }

  function collectTokensFrom(root) {
    const tokens = new Set();
    const scanEl = (el) => {
      if (!el || !el.getAttribute) return;
      const cls = el.getAttribute('class');
      if (cls) for (const t of smartSplit(cls)) if (isUtilityClass(t)) tokens.add(t);
      const gs = el.getAttribute('data-gurt-style');
      if (gs) for (const t of smartSplit(gs)) if (isUtilityClass(t)) tokens.add(t);
      const rawStyle = el.getAttribute('style');
      if (rawStyle && !compilingStyleFlag) {
        const ps = parseInlineGurtStyle(rawStyle);
        if (ps.tokens.length) {
          translateRawStyleAttr(el, rawStyle);
          for (const t of ps.tokens) if (isUtilityClass(t)) tokens.add(t);
        }
      }
    };
    if (root.nodeType === 1) {
      scanEl(root);
      if (root.querySelectorAll) root.querySelectorAll('[class], [data-gurt-style], [style]').forEach(scanEl);
    } else if (root.querySelectorAll) {
      root.querySelectorAll('[class], [data-gurt-style], [style]').forEach(scanEl);
    }
    return tokens;
  }

  function compileTokens(tokens) {
    if (!rt) return;
    const fresh = [];
    for (const t of tokens) {
      if (!rt.compiledTokens.has(t)) { rt.compiledTokens.add(t); fresh.push(t); }
    }
    if (fresh.length) {
      const st = ensureUtilityStyleEl();
      st.textContent += '\n' + buildUtilityClassCss(fresh, rt.customFonts || []);
    }
  }

  function applyStyleTokens(el, tokenStr) {
    if (!el) return;
    const parsed = parseInlineGurtStyle(String(tokenStr == null ? '' : tokenStr));
    const prevTokens = smartSplit(el.getAttribute('data-gurt-style') || '');
    const nextSet = new Set(parsed.tokens);
    compilingStyleFlag = true;
    try {
      for (const t of prevTokens) {
        if (!nextSet.has(t) && el.classList.contains(t)) el.classList.remove(t);
      }
      const toAdd = parsed.tokens.filter(t => !el.classList.contains(t));
      if (toAdd.length) el.classList.add(...toAdd);
      if (parsed.tokens.length) el.setAttribute('data-gurt-style', parsed.tokens.join(' '));
      else el.removeAttribute('data-gurt-style');
      if (parsed.cssStyle) el.setAttribute('style', parsed.cssStyle);
      else el.removeAttribute('style');
    } finally {
      compilingStyleFlag = false;
    }
    compileTokens(parsed.tokens);
  }

  function translateRawStyleAttr(el, rawStyle) {
    applyStyleTokens(el, rawStyle);
  }

  // -------------------------------------------------------------------------
  // Fengari runtime lifecycle
  // -------------------------------------------------------------------------

  function startLuaRuntime() {
    destroyLuaRuntime();
    const fengari = loadModuleSafe('fengari');
    const { lua, lauxlib, lualib, to_luastring } = fengari;
    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);

    const context = {
      L, lua, lauxlib, to_luastring,
      idToEl: new Map(),
      elToId: new WeakMap(),
      nextElId: 1,
      compiledTokens: new Set(),
      eventSubs: new Map(), // subId -> { target, domEvent, listener, cbKey }
      submitSubs: new Map(), // formElId -> Map(subId, cbKey)
      wsMap: new Map(),
      regexMap: new Map(),
      nextRegexId: 1,
      nextWsId: 1,
      tweens: new Map(),
      destroyed: false,
      customFonts: []
    };
    rt = context;

    const elIdOf = (el) => {
      if (!el) return 0;
      let id = context.elToId.get(el);
      if (id && context.idToEl.get(id) === el) return id;
      id = context.nextElId++;
      context.idToEl.set(id, el);
      context.elToId.set(el, id);
      return id;
    };
    context.elIdOf = elIdOf;
    const elById = (id) => context.idToEl.get(Number(id)) || null;

    // Seed compiledTokens from existing stylesheet text (transpiler already emitted these rules)
    const stEl = document.getElementById('gurt-utility-sheet');
    if (stEl && stEl.textContent) {
      // We still allow rebuild; populate set conservatively by scanning DOM and letting append be idempotent
    }
    compileTokens(collectTokensFrom(document));
    // Collect custom font families from font-face style block
    document.querySelectorAll('style[data-flumi-fonts]').forEach(st => {
      const re = /font-family:\s*"([^"]+)"/g;
      let m;
      while ((m = re.exec(st.textContent))) context.customFonts.push(m[1].toLowerCase());
    });

    function pushBridgeStr(Lstate, s) { lua.lua_pushstring(Lstate || L, to_luastring(s == null ? '' : String(s))); }

    function callLuaGlobal(name, args) {
      if (context.destroyed) return;
      lua.lua_getglobal(L, to_luastring(name));
      for (const a of args || []) {
        if (typeof a === 'number') {
          if (Number.isInteger(a)) lua.lua_pushinteger(L, a); else lua.lua_pushnumber(L, a);
        } else if (typeof a === 'boolean') lua.lua_pushboolean(L, a);
        else if (a === null || a === undefined) lua.lua_pushnil(L);
        else pushBridgeStr(L, String(a));
      }
      if (lua.lua_pcall(L, (args || []).length, 0, 0) !== 0) {
        const err = lua.lua_tojsstring(L, -1);
        lua.lua_settop(L, 0);
        sendLuaLog('error', String(err));
      }
    }
    context.callLuaGlobal = callLuaGlobal;

    function sendLuaLog(level, text) {
      try {
        ipcRenderer.sendToHost('lua-log', { level, text, timestamp: Date.now() });
        if (level === 'error') console.error('[GURT Lua]', text);
        else if (level === 'warn') console.warn('[GURT Lua]', text);
        else console.log('[GURT Lua]', text);
      } catch (_) {}
    }

    // Convert a JS value to JSON safely (Buffers not expected here)
    const jstr = (v) => { try { return JSON.stringify(v === undefined ? null : v); } catch { return 'null'; } };

    // Register all __js bridge functions
    lua.lua_newtable(L);
    const bridgeFns = {
      log: (L2) => {
        const level = lua.lua_tojsstring(L2, 1) || 'log';
        const msg = lua.lua_tojsstring(L2, 2) || '';
        sendLuaLog(level, msg);
        return 0;
      },
      select: (L2) => {
        let el = null;
        try { el = document.querySelector(lua.lua_tojsstring(L2, 1)); } catch (_) {}
        lua.lua_pushinteger(L2, elIdOf(el));
        return 1;
      },
      selectAll: (L2) => {
        let els = [];
        try { els = Array.from(document.querySelectorAll(lua.lua_tojsstring(L2, 1))); } catch (_) {}
        pushBridgeStr(L2, jstr(els.map(elIdOf)));
        return 1;
      },
      bodyId: (L2) => { lua.lua_pushinteger(L2, elIdOf(document.body)); return 1; },
      create: (L2) => {
        const tag = (lua.lua_tojsstring(L2, 1) || 'div').toLowerCase();
        let opts = {};
        try { opts = JSON.parse(lua.lua_tojsstring(L2, 2) || '{}') || {}; } catch (_) {}
        let el;
        if (tag === 'separator') {
          el = document.createElement('div');
          el.className = (opts.direction || 'horizontal') === 'vertical' ? 'gurt-sep-v' : 'gurt-sep-h';
          el.setAttribute('role', 'separator');
        } else {
          try { el = document.createElement(tag); } catch { el = document.createElement('div'); }
        }
        if (tag === 'button' && !opts.type) el.type = 'button';
        for (const [k, v] of Object.entries(opts)) {
          if (k === 'direction' && tag === 'separator') continue;
          if (k === 'text') el.textContent = String(v == null ? '' : v);
          else if (k === 'style') applyStyleTokens(el, String(v || ''));
          else if (k === 'class' || k === 'className') {
            const toks = smartSplit(String(v));
            if (toks.length) el.classList.add(...toks);
          } else if (k === 'value') {
            if (el.type === 'checkbox' || el.type === 'radio') el.checked = !!v; else el.value = String(v);
          } else if (k === 'checked' || k === 'disabled' || k === 'readonly' || k === 'loop') {
            el[k === 'readonly' ? 'readOnly' : k] = !!v;
          } else if (k === 'group') {
            el.setAttribute('name', String(v));
          } else if (k === 'src' || k === 'href') {
            el.setAttribute(k, resolveUrl(v));
          } else if (k === 'width' || k === 'height') {
            el.setAttribute(k, String(v));
          } else if (v !== undefined && v !== null) {
            el.setAttribute(k, String(v));
          }
        }
        compileTokens(collectTokensFrom(el));
        lua.lua_pushinteger(L2, elIdOf(el));
        return 1;
      },
      getProp: (L2) => {
        const id = lua.lua_tonumber(L2, 1);
        const name = lua.lua_tojsstring(L2, 2) || '';
        const el = elById(id);
        if (!el) { lua.lua_pushnil(L2); return 1; }
        const tag = (el.tagName || '').toLowerCase();
        let val;
        switch (name) {
          case 'text': val = el.textContent || ''; break;
          case 'value':
            if (el.type === 'checkbox' || el.type === 'radio') val = !!el.checked;
            else if (tag === 'select') {
              const opt = el.selectedOptions && el.selectedOptions[0];
              val = opt ? (opt.getAttribute('value') !== null ? opt.getAttribute('value') : opt.textContent) : el.value;
            } else val = el.value !== undefined ? el.value : '';
            break;
          case 'checked': val = !!el.checked; break;
          case 'visible': val = el.style.display !== 'none' && !el.hidden && el.getClientRects().length > 0 || el.style.display !== 'none' && !el.hidden; break;
          case 'disabled': val = !!el.disabled; break;
          case 'width':
            val = tag === 'canvas' ? el.width : el.getBoundingClientRect().width;
            break;
          case 'height':
            val = tag === 'canvas' ? el.height : el.getBoundingClientRect().height;
            break;
          case 'size': {
            const r = el.getBoundingClientRect();
            val = { width: r.width, height: r.height };
            break;
          }
          case 'position':
            val = { x: el.offsetLeft || 0, y: el.offsetTop || 0 };
            break;
          case 'src': case 'href':
            val = el.getAttribute(name) || '';
            break;
          case 'duration': val = tag === 'audio' || tag === 'video' ? (el.duration || 0) : 0; break;
          case 'currentTime': val = el.currentTime !== undefined ? el.currentTime : 0; break;
          case 'volume': val = el.volume !== undefined ? el.volume : 1; break;
          case 'loop': val = !!el.loop; break;
          case 'paused': val = el.paused !== undefined ? !!el.paused : true; break;
          case 'playing': val = el.paused !== undefined ? !el.paused : false; break;
          case 'children': val = Array.from(el.children || []).map(elIdOf); break;
          case 'parent': val = elIdOf(el.parentElement); break;
          case 'nextSibling': val = elIdOf(el.nextElementSibling); break;
          case 'previousSibling': val = elIdOf(el.previousElementSibling); break;
          case 'firstChild': val = elIdOf(el.firstElementChild); break;
          case 'lastChild': val = elIdOf(el.lastElementChild); break;
          default: {
            if (name in el && !name.startsWith('on') && name !== 'style') {
              try { val = el[name]; } catch { val = null; }
            } else {
              const a = el.getAttribute(name);
              val = a === null ? null : a;
            }
          }
        }
        if (val === undefined || (typeof val === 'object' && val !== null && !Array.isArray(val) && !(name === 'size' || name === 'position'))) {
          pushBridgeStr(L2, 'null');
        } else {
          pushBridgeStr(L2, jstr(val));
        }
        return 1;
      },
      setProp: (L2) => {
        const id = lua.lua_tonumber(L2, 1);
        const name = lua.lua_tojsstring(L2, 2) || '';
        let v = null;
        try { v = JSON.parse(lua.lua_tojsstring(L2, 3) || 'null'); } catch { v = lua.lua_tojsstring(L2, 3); }
        const el = elById(id);
        if (!el) return 0;
        const tag = (el.tagName || '').toLowerCase();
        switch (name) {
          case 'text': el.textContent = v == null ? '' : String(v); break;
          case 'value':
            if (el.type === 'checkbox' || el.type === 'radio') el.checked = !!v; else el.value = v == null ? '' : String(v);
            break;
          case 'checked': el.checked = !!v; break;
          case 'disabled': el.disabled = !!v; break;
          case 'visible':
            el.style.display = v ? '' : 'none';
            break;
          case 'src': el.setAttribute('src', resolveUrl(v)); if (tag === 'img') el.src = resolveUrl(v); break;
          case 'href': el.setAttribute('href', resolveUrl(v)); break;
          case 'width': el.width = Number(v) || 0; break;
          case 'height': el.height = Number(v) || 0; break;
          case 'currentTime': try { el.currentTime = Number(v) || 0; } catch (_) {} break;
          case 'volume': el.volume = Math.max(0, Math.min(1, Number(v) || 0)); break;
          case 'loop': el.loop = !!v; break;
          default:
            if (name in el && typeof el[name] !== 'function') {
              try { el[name] = v; } catch { el.setAttribute(name, String(v)); }
            } else {
              el.setAttribute(name, String(v));
            }
        }
        return 0;
      },
      classListOp: (L2) => {
        const id = lua.lua_tonumber(L2, 1);
        const op = lua.lua_tojsstring(L2, 2) || '';
        const arg = lua.lua_tojsstring(L2, 3) || '';
        const el = elById(id);
        if (!el) { pushBridgeStr(L2, ''); return 1; }
        if (op === 'add') { const parts = smartSplit(arg); if (parts.length) el.classList.add(...parts); compileTokens(collectTokensFrom(el)); pushBridgeStr(L2, ''); return 1; }
        if (op === 'remove') { el.classList.remove(arg); pushBridgeStr(L2, ''); return 1; }
        if (op === 'toggle') { const added = el.classList.toggle(arg); compileTokens(collectTokensFrom(el)); pushBridgeStr(L2, added ? 'true' : 'false'); return 1; }
        if (op === 'contains') { pushBridgeStr(L2, el.classList.contains(arg) ? 'true' : 'false'); return 1; }
        if (op === 'length') { pushBridgeStr(L2, String(el.classList.length)); return 1; }
        if (op === 'item') { pushBridgeStr(L2, el.classList.item(Math.max(0, parseInt(arg, 10) - 1)) || ''); return 1; }
        pushBridgeStr(L2, '');
        return 1;
      },
      append: (L2) => {
        const p = elById(lua.lua_tonumber(L2, 1));
        const c = elById(lua.lua_tonumber(L2, 2));
        if (p && c) p.appendChild(c);
        return 0;
      },
      remove: (L2) => {
        const el = elById(lua.lua_tonumber(L2, 1));
        if (el && el.parentNode) el.parentNode.removeChild(el);
        return 0;
      },
      insertBefore: (L2) => {
        const p = elById(lua.lua_tonumber(L2, 1));
        const n = elById(lua.lua_tonumber(L2, 2));
        const ref = elById(lua.lua_tonumber(L2, 3));
        if (p && n && ref) p.insertBefore(n, ref);
        return 0;
      },
      insertAfter: (L2) => {
        const p = elById(lua.lua_tonumber(L2, 1));
        const n = elById(lua.lua_tonumber(L2, 2));
        const ref = elById(lua.lua_tonumber(L2, 3));
        if (p && n && ref) p.insertBefore(n, ref.nextSibling);
        return 0;
      },
      replace: (L2) => {
        const p = elById(lua.lua_tonumber(L2, 1));
        const oldEl = elById(lua.lua_tonumber(L2, 2));
        const newEl = elById(lua.lua_tonumber(L2, 3));
        if (p && oldEl && newEl) p.replaceChild(newEl, oldEl);
        return 0;
      },
      clone: (L2) => {
        const el = elById(lua.lua_tonumber(L2, 1));
        const deep = lua.lua_toboolean(L2, 2);
        if (!el) { lua.lua_pushinteger(L2, 0); return 1; }
        const c = el.cloneNode(deep);
        lua.lua_pushinteger(L2, elIdOf(c));
        return 1;
      },
      getAttr: (L2) => {
        const el = elById(lua.lua_tonumber(L2, 1));
        const name = lua.lua_tojsstring(L2, 2);
        if (!el) { pushBridgeStr(L2, ''); return 1; }
        const v = el.getAttribute(name);
        pushBridgeStr(L2, v === null ? '' : v);
        return 1;
      },
      setAttr: (L2) => {
        const el = elById(lua.lua_tonumber(L2, 1));
        const name = lua.lua_tojsstring(L2, 2) || '';
        const val = lua.lua_tojsstring(L2, 3) || '';
        if (!el) return 0;
        if (name === 'style') {
          applyStyleTokens(el, val);
          return 0;
        }
        if (val === '') el.removeAttribute(name);
        else {
          if ((name === 'src' || name === 'href') && val) el.setAttribute(name, resolveUrl(val));
          else el.setAttribute(name, val);
        }
        compileTokens(collectTokensFrom(el));
        return 0;
      },
      on: (L2) => {
        const id = lua.lua_tonumber(L2, 1);
        const evName = (lua.lua_tojsstring(L2, 2) || 'click').toLowerCase();
        const cbKey = lua.lua_tonumber(L2, 3);
        const el = elById(id);
        if (!el) { lua.lua_pushinteger(L2, 0); return 1; }

        const subId = Math.floor(Math.random() * 1e9) + 1;

        if (evName === 'submit') {
          let m = context.submitSubs.get(id);
          if (!m) { m = new Map(); context.submitSubs.set(id, m); }
          m.set(subId, cbKey);
          context.eventSubs.set(subId, { target: el, isSubmitSub: true, formId: id });
          lua.lua_pushinteger(L2, subId);
          return 1;
        }

        const domEvent = evName === 'mouseexit' ? 'mouseleave' : evName;
        const listener = (e) => {
          if (context.destroyed) return;
          const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : { left: 0, top: 0 };
          const hasClient = typeof e.clientX === 'number' && e.type !== 'keydown' && e.type !== 'keyup';
          const ev = {
            key: e.key || '',
            keycode: e.keyCode || e.which || 0,
            ctrl: !!e.ctrlKey,
            shift: !!e.shiftKey,
            alt: !!e.altKey,
            meta: !!e.metaKey,
            x: hasClient ? Math.round((e.clientX - rect.left) * 100) / 100 : 0,
            y: hasClient ? Math.round((e.clientY - rect.top) * 100) / 100 : 0,
            pageX: e.pageX || 0,
            pageY: e.pageY || 0,
            clientX: e.clientX || 0,
            clientY: e.clientY || 0,
            deltaX: e.deltaX || e.movementX || 0,
            deltaY: e.deltaY || e.movementY || 0,
            value: el.type === 'checkbox' || el.type === 'radio' ? !!el.checked : (el.value !== undefined ? el.value : ''),
            fileName: el.files && el.files[0] ? el.files[0].name : '',
            button: e.button || 0,
            type: e.type
          };
          callLuaGlobal('__dispatchLuaEvent', [cbKey, JSON.stringify(ev)]);
        };
        el.addEventListener(domEvent, listener);
        context.eventSubs.set(subId, { target: el, domEvent, listener, cbKey });
        lua.lua_pushinteger(L2, subId);
        return 1;
      },
      off: (L2) => {
        const subId = lua.lua_tonumber(L2, 1);
        const entry = context.eventSubs.get(subId);
        if (entry) {
          if (entry.isSubmitSub) {
            const m = context.submitSubs.get(entry.formId);
            if (m) m.delete(subId);
          } else {
            try { entry.target.removeEventListener(entry.domEvent, entry.listener); } catch (_) {}
          }
          context.eventSubs.delete(subId);
        }
        return 0;
      },
      focus: (L2) => { const el = elById(lua.lua_tonumber(L2, 1)); if (el && el.focus) el.focus(); return 0; },
      blur: (L2) => { const el = elById(lua.lua_tonumber(L2, 1)); if (el && el.blur) el.blur(); return 0; },
      mediaCall: (L2) => {
        const el = elById(lua.lua_tonumber(L2, 1));
        const op = lua.lua_tojsstring(L2, 2);
        if (!el) return 0;
        if (op === 'play') { const p = el.play(); if (p && p.catch) p.catch(err => sendLuaLog('warn', 'audio play: ' + err.message)); }
        else if (op === 'pause') el.pause();
        else if (op === 'stop') { el.pause(); try { el.currentTime = 0; } catch (_) {} }
        return 0;
      },
      getContext2d: (L2) => {
        const el = elById(lua.lua_tonumber(L2, 1));
        if (!el || !el.getContext) { lua.lua_pushinteger(L2, 0); return 1; }
        if (!el.__gurtCtx2d) {
          try { el.__gurtCtx2d = el.getContext('2d'); } catch (_) { el.__gurtCtx2d = null; }
        }
        if (!el.__gurtCtx2d) { lua.lua_pushinteger(L2, 0); return 1; }
        context.ctxEl = context.ctxEl || new Map();
        const ctxId = elIdOf(el);
        context.ctxEl.set(ctxId, el);
        lua.lua_pushinteger(L2, ctxId);
        return 1;
      },
      ctxCall: (L2) => {
        const id = lua.lua_tonumber(L2, 1);
        const method = lua.lua_tojsstring(L2, 2) || '';
        let args = [];
        try { args = JSON.parse(lua.lua_tojsstring(L2, 3) || '[]') || []; } catch (_) {}
        const el = (context.ctxEl && context.ctxEl.get(id)) || elById(id);
        if (!el || !el.__gurtCtx2d) { pushBridgeStr(L2, 'null'); return 1; }
        const ctx = el.__gurtCtx2d;
        const color = (c) => cssUtils.parseColor(String(c || '')) || String(c || '#000');
        try {
          switch (method) {
            case 'fillRect': {
              if (args.length >= 5 && args[4] !== undefined) ctx.fillStyle = color(args[4]);
              ctx.fillRect(Number(args[0]) || 0, Number(args[1]) || 0, Number(args[2]) || 0, Number(args[3]) || 0);
              break;
            }
            case 'strokeRect': {
              if (args.length >= 5 && args[4] !== undefined) ctx.strokeStyle = color(args[4]);
              if (args.length >= 6 && args[5] !== undefined) ctx.lineWidth = Number(args[5]) || 1;
              ctx.strokeRect(Number(args[0]) || 0, Number(args[1]) || 0, Number(args[2]) || 0, Number(args[3]) || 0);
              break;
            }
            case 'clearRect': ctx.clearRect(Number(args[0]) || 0, Number(args[1]) || 0, Number(args[2]) || 0, Number(args[3]) || 0); break;
            case 'drawCircle': {
              if (args.length >= 4 && args[3] !== undefined) {
                if (args[4] === false) ctx.strokeStyle = color(args[3]); else ctx.fillStyle = color(args[3]);
              }
              ctx.beginPath();
              ctx.arc(Number(args[0]) || 0, Number(args[1]) || 0, Number(args[2]) || 0, 0, Math.PI * 2, false);
              ctx.closePath();
              if (args[4] === false) ctx.stroke(); else ctx.fill();
              break;
            }
            case 'drawText': {
              if (args.length >= 4 && args[3] !== undefined) ctx.fillStyle = color(args[3]);
              ctx.fillText(String(args[2] !== undefined ? args[2] : ''), Number(args[0]) || 0, Number(args[1]) || 0);
              break;
            }
            case 'setFont': {
              const f = String(args[0] || '16px sans-serif');
              const m = f.match(/(\d+(?:\.\d+)?)(px|pt|em|rem)/);
              const size = m ? (m[2] === 'px' ? m[1] + 'px' : parseFloat(m[1]) * 16 + 'px') : '16px';
              ctx.font = size + ' sans-serif';
              break;
            }
            case 'measureText': pushBridgeStr(L2, jstr({ width: ctx.measureText(String(args[0] || '')).width })); return 1;
            case 'beginPath': ctx.beginPath(); break;
            case 'moveTo': ctx.moveTo(Number(args[0]) || 0, Number(args[1]) || 0); break;
            case 'lineTo': ctx.lineTo(Number(args[0]) || 0, Number(args[1]) || 0); break;
            case 'closePath': ctx.closePath(); break;
            case 'stroke': if (args[0]) ctx.strokeStyle = color(args[0]); ctx.stroke(); break;
            case 'fill': if (args[0]) ctx.fillStyle = color(args[0]); ctx.fill(); break;
            case 'arc': ctx.arc(Number(args[0]) || 0, Number(args[1]) || 0, Number(args[2]) || 0, Number(args[3]) || 0, Number(args[4]) || 0, !!args[5]); break;
            case 'quadraticCurveTo': ctx.quadraticCurveTo(Number(args[0]) || 0, Number(args[1]) || 0, Number(args[2]) || 0, Number(args[3]) || 0); break;
            case 'bezierCurveTo': ctx.bezierCurveTo(Number(args[0]) || 0, Number(args[1]) || 0, Number(args[2]) || 0, Number(args[3]) || 0, Number(args[4]) || 0, Number(args[5]) || 0); break;
            case 'setStrokeStyle': ctx.strokeStyle = color(args[0]); break;
            case 'setFillStyle': ctx.fillStyle = color(args[0]); break;
            case 'setLineWidth': ctx.lineWidth = Number(args[0]) || 1; break;
            case 'save': ctx.save(); break;
            case 'restore': ctx.restore(); break;
            case 'translate': ctx.translate(Number(args[0]) || 0, Number(args[1]) || 0); break;
            case 'rotate': ctx.rotate(Number(args[0]) || 0); break;
            case 'scale': ctx.scale(Number(args[0]) || 1, Number(args[1] !== undefined ? args[1] : (Number(args[0]) || 1))); break;
          }
        } catch (e) {
          sendLuaLog('warn', 'Canvas error: ' + e.message);
        }
        pushBridgeStr(L2, '{}');
        return 1;
      },
      playTween: (L2) => {
        const id = lua.lua_tonumber(L2, 1);
        let spec = {};
        try { spec = JSON.parse(lua.lua_tojsstring(L2, 2) || '{}'); } catch (_) {}
        const doneKey = lua.lua_tonumber(L2, 3) || 0;
        const el = elById(id);
        if (!el) { if (doneKey) callLuaGlobal('__onNextFrameDone', [doneKey]); return 0; }
        startTweenAnimation(el, spec, () => { if (doneKey) callLuaGlobal('__onNextFrameDone', [doneKey]); });
        return 0;
      },
      setTimer: (L2) => {
        const cbKey = lua.lua_tonumber(L2, 1);
        const ms = Math.max(0, lua.lua_tonumber(L2, 2) || 0);
        const repeat = lua.lua_toboolean(L2, 3);
        const timerId = Math.floor(Math.random() * 1e9) + 1;
        const cb = () => {
          if (context.destroyed) return;
          callLuaGlobal('__onTimer', [cbKey, timerId, repeat]);
          if (!repeat) context.timers.delete(timerId);
        };
        const handle = repeat ? setInterval(cb, Math.max(1, ms)) : setTimeout(cb, ms);
        if (!context.timers) context.timers = new Map();
        context.timers.set(timerId, handle);
        lua.lua_pushinteger(L2, timerId);
        return 1;
      },
      clearTimer: (L2) => {
        const timerId = lua.lua_tonumber(L2, 1);
        if (context.timers && context.timers.has(timerId)) {
          const h = context.timers.get(timerId);
          clearTimeout(h); clearInterval(h);
          context.timers.delete(timerId);
        }
        return 0;
      },
      onNextFrame: (L2) => {
        const cbKey = lua.lua_tonumber(L2, 1);
        requestAnimationFrame(() => { if (!context.destroyed) callLuaGlobal('__onNextFrameDone', [cbKey]); });
        return 0;
      },
      sleepStartWithMs: (L2) => {
        const id = lua.lua_tonumber(L2, 1);
        const ms = Math.max(0, lua.lua_tonumber(L2, 2) || 0);
        setTimeout(() => { if (!context.destroyed) callLuaGlobal('__resolveAsync', [id, 'null', false]); }, ms);
        return 0;
      },
      fetchStart: (L2) => {
        const id = lua.lua_tonumber(L2, 1);
        const url = resolveUrl(lua.lua_tojsstring(L2, 2) || '');
        const method = lua.lua_tojsstring(L2, 3) || 'GET';
        let headers = {};
        try { headers = JSON.parse(lua.lua_tojsstring(L2, 4) || '{}') || {}; } catch (_) {}
        const body = lua.lua_tojsstring(L2, 5) || '';
        ipcRenderer.invoke('gurt:fetch', { url, method, headers, body }).then((res) => {
          if (context.destroyed) return;
          callLuaGlobal('__resolveAsync', [id, jstr(res), false]);
        }).catch((err) => {
          if (context.destroyed) return;
          callLuaGlobal('__resolveAsync', [id, err.message || String(err), true]);
        });
        return 0;
      },
      regexNew: (L2) => {
        const pattern = lua.lua_tojsstring(L2, 1) || '';
        const flags = lua.lua_tojsstring(L2, 2) || '';
        try {
          new RegExp(pattern, flags);
          const rid = context.nextRegexId++;
          context.regexMap.set(rid, { pattern, flags: flags.replace(/g/g, '') });
          lua.lua_pushinteger(L2, rid);
        } catch (_) {
          lua.lua_pushinteger(L2, 0);
        }
        return 1;
      },
      regexTest: (L2) => {
        const r = context.regexMap.get(lua.lua_tonumber(L2, 1));
        const text = lua.lua_tojsstring(L2, 2) || '';
        pushBridgeStr(L2, r && new RegExp(r.pattern, r.flags).test(text) ? 'true' : 'false');
        return 1;
      },
      regexMatch: (L2) => {
        const r = context.regexMap.get(lua.lua_tonumber(L2, 1));
        const text = lua.lua_tojsstring(L2, 2) || '';
        if (!r) { pushBridgeStr(L2, 'null'); return 1; }
        const m = new RegExp(r.pattern, r.flags).exec(text);
        if (!m) pushBridgeStr(L2, 'null');
        else pushBridgeStr(L2, jstr(m.map(x => x === undefined ? '' : String(x))));
        return 1;
      },
      regexReplace: (L2) => {
        const text = lua.lua_tojsstring(L2, 1) || '';
        const pattern = lua.lua_tojsstring(L2, 2) || '';
        const flags = lua.lua_tojsstring(L2, 3) || '';
        const repl = lua.lua_tojsstring(L2, 4) || '';
        const all = lua.lua_toboolean(L2, 5);
        let f = flags.split('').filter(c => 'imsu'.includes(c)).join('');
        if (all) f += 'g';
        try { pushBridgeStr(L2, text.replace(new RegExp(pattern, f), () => repl)); }
        catch (_) { pushBridgeStr(L2, text); }
        return 1;
      },
      wsNew: (L2) => {
        const url = lua.lua_tojsstring(L2, 1) || '';
        let ws;
        try { ws = new WebSocket(url); } catch (e) { lua.lua_pushinteger(L2, 0); return 1; }
        const wsId = context.nextWsId++;
        context.wsMap.set(wsId, ws);
        ws.addEventListener('open', () => { if (!context.destroyed) callLuaGlobal('__onWsEvent', [wsId, 'open', '']); });
        ws.addEventListener('message', (ev) => { if (!context.destroyed) callLuaGlobal('__onWsEvent', [wsId, 'message', typeof ev.data === 'string' ? ev.data : String(ev.data)]); });
        ws.addEventListener('close', () => { if (!context.destroyed) callLuaGlobal('__onWsEvent', [wsId, 'close', '']); context.wsMap.delete(wsId); });
        ws.addEventListener('error', () => { if (!context.destroyed) callLuaGlobal('__onWsEvent', [wsId, 'error', 'WebSocket error']); });
        lua.lua_pushinteger(L2, wsId);
        return 1;
      },
      wsSend: (L2) => {
        const ws = context.wsMap.get(lua.lua_tonumber(L2, 1));
        const msg = lua.lua_tojsstring(L2, 2) || '';
        if (ws && ws.readyState === WebSocket.OPEN) { try { ws.send(msg); } catch (_) {} }
        return 0;
      },
      wsClose: (L2) => {
        const id = lua.lua_tonumber(L2, 1);
        const ws = context.wsMap.get(id);
        if (ws) { try { ws.close(); } catch (_) {} context.wsMap.delete(id); }
        return 0;
      },
      timeNow: (L2) => { lua.lua_pushnumber(L2, Date.now() / 1000); return 1; },
      datePartsJson: (L2) => {
        const d = new Date(lua.lua_tonumber(L2, 1));
        pushBridgeStr(L2, jstr({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(), weekday: d.getDay() }));
        return 1;
      },
      locationHref: (L2) => { pushBridgeStr(L2, location.href); return 1; },
      reload: () => { location.reload(); return 0; },
      gotoUrl: (L2) => {
        const raw = lua.lua_tojsstring(L2, 1) || '';
        const abs = resolveUrl(raw);
        if (/^https?:/i.test(abs)) ipcRenderer.sendToHost('gurt:external-link', abs, false);
        else location.href = abs;
        return 0;
      },
      queryOp: (L2) => {
        const op = lua.lua_tojsstring(L2, 1);
        const key = lua.lua_tojsstring(L2, 2) || '';
        let params;
        try { params = new URL(location.href).searchParams; } catch { params = new URLSearchParams(); }
        if (op === 'get') { const v = params.get(key); pushBridgeStr(L2, v === null ? '' : v); }
        else if (op === 'has') pushBridgeStr(L2, params.has(key) ? 'true' : 'false');
        else if (op === 'getAll') pushBridgeStr(L2, jstr(params.getAll(key)));
        else pushBridgeStr(L2, '');
        return 1;
      },
      windowWidth: (L2) => { lua.lua_pushnumber(L2, window.innerWidth || 0); return 1; },
      windowHeight: (L2) => { lua.lua_pushnumber(L2, window.innerHeight || 0); return 1; },
      clipboardWrite: (L2) => { ipcRenderer.send('clipboard:write-text', lua.lua_tojsstring(L2, 1) || ''); return 0; },
      clipboardRead: (L2) => { pushBridgeStr(L2, ipcRenderer.sendSync('clipboard:read-text') || ''); return 1; },
      crumbsSync: (L2) => {
        const action = lua.lua_tojsstring(L2, 1) || '';
        const payloadJson = lua.lua_tojsstring(L2, 2) || '{}';
        try {
          const res = ipcRenderer.sendSync('crumbs:sync', action, payloadJson);
          pushBridgeStr(L2, res || 'null');
        } catch (_) { pushBridgeStr(L2, 'null'); }
        return 1;
      },
      download: (L2) => {
        const url = resolveUrl(lua.lua_tojsstring(L2, 1) || '');
        const filename = lua.lua_tojsstring(L2, 2) || '';
        ipcRenderer.send('gurt:download-url', url, filename);
        pushBridgeStr(L2, 'dl-' + Date.now());
        return 1;
      },
      urlEncode: (L2) => {
        const s = lua.lua_tojsstring(L2, 1) || '';
        pushBridgeStr(L2, encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()));
        return 1;
      },
      urlDecode: (L2) => {
        const s = lua.lua_tojsstring(L2, 1) || '';
        try { pushBridgeStr(L2, decodeURIComponent(s)); } catch { pushBridgeStr(L2, s); }
        return 1;
      },
      replResult: (L2) => {
        const ok = lua.lua_toboolean(L2, 1);
        const text = lua.lua_tojsstring(L2, 2) || '';
        ipcRenderer.sendToHost('lua-repl-result', { ok, text });
        return 0;
      }
    };

    for (const [name, fn] of Object.entries(bridgeFns)) {
      lua.lua_pushcfunction(L, fn);
      lua.lua_setfield(L, -2, to_luastring(name));
    }
    lua.lua_setglobal(L, to_luastring('__js'));

    for (const file of ['lua-json.lua', 'lua-prelude.lua']) {
      let code;
      try {
        code = fs.readFileSync(path.join(__dirname, file), 'utf8');
      } catch (e) {
        sendLuaLog('error', `Cannot read ${file}: ${e.message}`);
        return null;
      }
      const status = lauxlib.luaL_dostring(L, to_luastring(code));
      if (status !== 0) {
        const err = lua.lua_tojsstring(L, -1);
        lua.lua_settop(L, 0);
        sendLuaLog('error', `Lua prelude error in ${file}: ${err}`);
        return null;
      }
      lua.lua_settop(L, 0); // clear any chunk return value (e.g. lua-json.lua returns JSON table)
    }

    // Default buttons inside pages act as non-submit buttons unless type specified (GURT convention)
    document.querySelectorAll('button:not([type])').forEach(b => { b.setAttribute('type', 'button'); });

    return context;
  }

  function destroyLuaRuntime() {
    if (!rt) return;
    const old = rt;
    rt = null;
    old.destroyed = true;
    if (old.timers) { for (const h of old.timers.values()) { clearTimeout(h); clearInterval(h); } }
    for (const entry of old.eventSubs.values()) {
      if (!entry.isSubmitSub && entry.listener) {
        try { entry.target.removeEventListener(entry.domEvent, entry.listener); } catch (_) {}
      }
    }
    for (const ws of old.wsMap.values()) { try { ws.close(); } catch (_) {} }
    for (const el of old.idToEl.values()) {
      if (old.tweens) {
        for (const t of old.tweens.values()) cancelAnimationFrame(t.rafId);
      }
      break;
    }
    if (old.tweens) for (const t of old.tweens.values()) cancelAnimationFrame(t.rafId);
    try { if (old.L) old.lua.lua_close(old.L); } catch (_) {}
  }

  // -------------------------------------------------------------------------
  // Tween animation engine (Web Animations / rAF driven)
  // -------------------------------------------------------------------------

  function easeFunction(trans, ease) {
    const base = (t) => {
      switch (trans) {
        case 'linear': return t;
        case 'quad': return t * t;
        case 'cubic': return t * t * t;
        case 'quart': return Math.pow(t, 4);
        case 'quint': return Math.pow(t, 6);
        case 'sine': return 1 - Math.cos((t * Math.PI) / 2);
        case 'expo': return t === 0 ? 0 : Math.pow(2, 10 * (t - 1));
        case 'circ': return 1 - Math.sqrt(1 - t * t);
        case 'back': { const s = 1.70158; return t * t * ((s + 1) * t - s); }
        case 'elastic': return t === 0 ? 0 : t === 1 ? 1 : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3));
        case 'bounce': {
          const n1 = 7.5625, d1 = 2.75;
          if (t < 1 / d1) return n1 * t * t;
          if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
          if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
          return n1 * (t -= 2.625 / d1) * t + 0.984375;
        }
        default: return t * t * (3 - 2 * t);
      }
    };
    if (ease === 'in' || !ease) return base;
    if (ease === 'out') return (t) => 1 - base(1 - t);
    if (ease === 'outin') return (t) => t < 0.5 ? (1 - base(1 - 2 * t)) / 2 : (base(2 * t - 1) + 1) / 2;
    // inout
    return (t) => t < 0.5 ? base(2 * t) / 2 : 1 - base(2 * (1 - t)) / 2;
  }

  function parseRgbCss(str) {
    if (!str) return [0, 0, 0, 1];
    const m = String(str).match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
    const hex = String(str).trim().replace('#', '');
    if (/^[0-9a-f]{6}$/i.test(hex)) return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), 1];
    return [0, 0, 0, 1];
  }

  function colorToHexRgb(c) {
    const hex = String(c || '#000').trim().replace('#', '');
    if (/^[0-9a-f]{6}$/i.test(hex)) return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
    if (/^[0-9a-f]{3}$/i.test(hex)) return hex.split('').map(x => parseInt(x + x, 16));
    const m = String(c).match(/\d+/g);
    if (m && m.length >= 3) return [Number(m[0]), Number(m[1]), Number(m[2])];
    return [0, 0, 0];
  }

  function startTweenAnimation(el, spec, onDone) {
    if (!rt || !rt.tweens) return;
    const duration = Math.max(0.05, Number(spec.duration) || 1) * 1000;
    const fn = easeFunction(spec.transition || 'quad', spec.easing || 'inout');
    const props = spec.props || {};
    const computed = window.getComputedStyle(el);
    const startBg = parseRgbCss(computed.backgroundColor);
    const st = el.__gurtTweenState || { x: 0, y: 0, scale: 1, rotation: 0 };
    const startProps = {
      opacity: parseFloat(computed.opacity || '1'),
      backgroundColor: startBg,
      x: st.x, y: st.y, scale: st.scale, rotation: st.rotation
    };
    const targetProps = {};
    for (const [k, v] of Object.entries(props)) {
      if (k === 'backgroundColor') targetProps[k] = colorToHexRgb(v);
      else targetProps[k] = Number(v);
    }
    const startTime = performance.now();
    const tweenObj = { rafId: 0 };
    rt.tweens.set(el, tweenObj);

    const tick = (now) => {
      if (!rt || !rt.tweens.has(el)) return;
      const t = Math.min(1, (now - startTime) / duration);
      const e = Math.max(0, Math.min(1.5, fn(t)));
      if (targetProps.opacity !== undefined) {
        el.style.opacity = String(startProps.opacity + (targetProps.opacity - startProps.opacity) * e);
      }
      if (targetProps.backgroundColor) {
        const c = startProps.backgroundColor, tc = targetProps.backgroundColor;
        const ch = i => Math.round(c[i] + (tc[i] - c[i]) * e);
        el.style.backgroundColor = `rgb(${ch(0)}, ${ch(1)}, ${ch(2)})`;
      }
      let transformDirty = false;
      for (const p of ['x', 'y', 'scale', 'rotation']) {
        if (targetProps[p] !== undefined) {
          st[p] = startProps[p] + (targetProps[p] - startProps[p]) * e;
          transformDirty = true;
        }
      }
      el.__gurtTweenState = st;
      if (transformDirty) {
        el.style.transform = `translate3d(${st.x}px, ${st.y}px, 0) scale(${st.scale}) rotate(${st.rotation}deg)`;
      }
      if (t < 1) tweenObj.rafId = requestAnimationFrame(tick);
      else {
        rt.tweens.delete(el);
        if (onDone) onDone();
      }
    };
    tweenObj.rafId = requestAnimationFrame(tick);
  }

  // -------------------------------------------------------------------------
  // Luau sugar preprocessing (+=, -=, etc.) + script execution
  // -------------------------------------------------------------------------

  function preprocessLua(code) {
    let s = String(code || '');
    // Simple compound assignments: name += expr  (line-local, non-table-index expressions)
    s = s.replace(/^(\s*)([A-Za-z_][\w\.]*)\s*([+\-*\/])=\s*([^\n]+)$/gm, '$1$2 = $2 $3 ($4)');
    return s;
  }

  function runLuaScriptInVm(code, chunkName) {
    if (!rt) return false;
    const { lua, lauxlib, to_luastring } = rt;
    const L = rt.L;
    const clean = preprocessLua(code);
    const buf = to_luastring(clean);
    if (lauxlib.luaL_loadbuffer(L, buf, buf.length, to_luastring(chunkName || 'gurt-script')) !== 0) {
      const err = lua.lua_tojsstring(L, -1);
      lua.lua_settop(L, 0);
      ipcRenderer.sendToHost('lua-log', { level: 'error', text: `Syntax error in ${chunkName}: ${err}`, timestamp: Date.now() });
      return false;
    }
    // Wrap chunk function with __runChunk so top-level fetch/Time.sleep yield coroutines cleanly
    lua.lua_getglobal(L, to_luastring('__runChunk'));
    lua.lua_insert(L, -2);
    if (lua.lua_pcall(L, 1, 0, 0) !== 0) {
      const err = lua.lua_tojsstring(L, -1);
      lua.lua_settop(L, 0);
      ipcRenderer.sendToHost('lua-log', { level: 'error', text: String(err), timestamp: Date.now() });
      return false;
    }
    return true;
  }

  async function executePageScripts() {
    if (!rt) return;
    const scripts = Array.from(document.querySelectorAll('script[type="gurt-lua"]'));
    for (const sc of scripts) {
      if (!rt) break;
      if (sc.dataset.executed === '1') continue;
      sc.dataset.executed = '1';
      const dataSrc = sc.getAttribute('data-src');
      if (dataSrc) {
        try {
          const res = await ipcRenderer.invoke('gurt:fetch', { url: dataSrc, method: 'GET', headers: {}, body: '' });
          if (res && res.bodyText) runLuaScriptInVm(res.bodyText, dataSrc);
          else ipcRenderer.sendToHost('lua-log', { level: 'warn', text: `External Lua script failed (${dataSrc}): status ${res && res.status}`, timestamp: Date.now() });
        } catch (e) {
          ipcRenderer.sendToHost('lua-log', { level: 'error', text: `Failed loading Lua script ${dataSrc}: ${e.message}`, timestamp: Date.now() });
        }
      } else {
        runLuaScriptInVm(sc.textContent || '', location.href + '#inline-script');
      }
    }
    ipcRenderer.sendToHost('gurt-page-ready', { url: location.href, title: document.title });
  }

  // -------------------------------------------------------------------------
  // REPL (from Flumi DevTools Console) & certificate bypass helpers
  // -------------------------------------------------------------------------

  ipcRenderer.on('gurt:eval-lua', (event, code) => {
    if (!rt) {
      ipcRenderer.sendToHost('lua-repl-result', { ok: false, text: 'Lua runtime is only active on GURT pages.' });
      return;
    }
    const { lua, lauxlib, to_luastring } = rt;
    lua.lua_getglobal(rt.L, to_luastring('__evalRepl'));
    lua.lua_pushstring(rt.L, String(code || ''));
    if (lua.lua_pcall(rt.L, 1, 0, 0) !== 0) {
      const err = lua.lua_tojsstring(rt.L, -1);
      lua.lua_settop(rt.L, 0);
      ipcRenderer.sendToHost('lua-repl-result', { ok: false, text: String(err) });
    }
  });

  ipcRenderer.on('gurt:bypass-cert-and-reload', () => {
    location.reload();
  });

  // -------------------------------------------------------------------------
  // Link navigation, form submission, dynamic utility CSS observer
  // -------------------------------------------------------------------------

  function setupNavigationInterceptors() {
    // Link clicks
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented) return;
      if (e.button !== 0 && e.button !== 1) return;
      const targetEl = e.target;
      if (!targetEl || !targetEl.closest) return;
      const a = targetEl.closest('a[href]');
      if (!a) return;
      const rawHref = a.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;

      const abs = resolveUrl(rawHref);
      if (abs.startsWith('gurt:') || abs.startsWith('flumi:')) {
        e.preventDefault();
        if (a.target === '_blank' || e.ctrlKey || e.metaKey || e.button === 1) {
          ipcRenderer.sendToHost('gurt:open-tab', abs);
        } else {
          location.href = abs;
        }
      } else if (abs.startsWith('http:') || abs.startsWith('https:')) {
        e.preventDefault();
        ipcRenderer.sendToHost('gurt:external-link', abs, a.target === '_blank' || e.ctrlKey || e.metaKey);
      } else if (abs.startsWith('file:')) {
        e.preventDefault();
        ipcRenderer.sendToHost('gurt:open-tab', abs);
      }
    }, false);

    // Form submissions
    document.addEventListener('submit', (e) => {
      const form = e.target;
      if (!form || !form.tagName || form.tagName.toLowerCase() !== 'form') return;
      e.preventDefault();
      e.stopPropagation();

      const formId = rt ? rt.elIdOf(form) : 0;
      const subsMap = rt ? rt.submitSubs.get(formId) : null;

      if (subsMap && subsMap.size > 0 && rt) {
        // Build event.data fields: key attr > name > id > tag name
        const data = {};
        for (const field of Array.from(form.elements || [])) {
          const ftag = (field.tagName || '').toLowerCase();
          if (!ftag || ftag === 'button' || field.type === 'submit' || field.type === 'button') continue;
          const key = field.getAttribute('key') || field.getAttribute('name') || field.id || ftag;
          if (field.type === 'checkbox') data[key] = !!field.checked;
          else if (field.type === 'radio') { if (field.checked) data[key] = field.value; else if (!(key in data)) data[key] = false; }
          else if (field.type === 'file') data[key] = field.files && field.files[0] ? field.files[0].name : '';
          else if (field.tagName.toLowerCase() === 'select') {
            const opt = field.selectedOptions && field.selectedOptions[0];
            data[key] = opt && opt.getAttribute('value') !== null ? opt.getAttribute('value') : (opt ? opt.textContent : field.value);
          } else data[key] = field.value;
        }
        for (const cbKey of Array.from(subsMap.values())) {
          rt.callLuaGlobal('__dispatchLuaEvent', [cbKey, JSON.stringify({ data, type: 'submit' })]);
        }
        return;
      }

      // Default form navigation (no Lua submit handler)
      const action = form.getAttribute('action') || location.href;
      const method = (form.getAttribute('method') || 'GET').toUpperCase();
      const params = new URLSearchParams();
      for (const field of Array.from(form.elements || [])) {
        if (!field.tagName || field.tagName.toLowerCase() === 'button') continue;
        if (field.type === 'submit' || field.type === 'button' || field.type === 'file' || field.type === 'reset') continue;
        const key = field.getAttribute('key') || field.getAttribute('name') || field.id || field.tagName.toLowerCase();
        if (field.type === 'checkbox') { if (field.checked) params.append(key, field.getAttribute('value') || 'true'); }
        else if (field.type === 'radio') { if (field.checked) params.append(key, field.getAttribute('value') || 'true'); }
        else {
          const v = field.value !== undefined ? String(field.value) : '';
          params.append(key, v);
        }
      }

      const actionUrl = resolveUrl(action);
      if (method === 'GET' || method === 'HEAD') {
        try {
          const u = new URL(actionUrl);
          for (const [k, v] of params.entries()) u.searchParams.append(k, v);
          location.href = u.href;
        } catch {
          location.href = actionUrl + (actionUrl.includes('?') ? '&' : '?') + params.toString();
        }
      } else {
        ipcRenderer.invoke('gurt:submit-form', {
          url: actionUrl,
          method,
          body: params.toString(),
          contentType: 'application/x-www-form-urlencoded'
        }).then((res) => {
          if (!res || !res.ok) {
            ipcRenderer.sendToHost('lua-log', { level: 'error', text: `Form submission failed: ${(res && res.error) || 'Unknown error'}`, timestamp: Date.now() });
            return;
          }
          destroyLuaRuntime();
          document.open();
          document.write(res.html);
          document.close();
          // New DOM after document.write: re-init runtime and execute scripts
          setTimeout(() => {
            try {
              startLuaRuntime();
              setupMutationObserver();
              executePageScripts();
            } catch (err) {
              ipcRenderer.sendToHost('lua-log', { level: 'error', text: 'Post navigation init error: ' + err.message, timestamp: Date.now() });
            }
          }, 0);
          ipcRenderer.sendToHost('gurt:post-navigated', { url: res.finalUrl || actionUrl, title: res.title || '' });
        }).catch((err) => {
          ipcRenderer.sendToHost('lua-log', { level: 'error', text: 'Form POST error: ' + err.message, timestamp: Date.now() });
        });
      }
    }, true);
  }

  let moStarted = false;
  function setupMutationObserver() {
    if (moStarted) {
      if (rt && rt.observer) { rt.observer.disconnect(); rt.observer = null; moStarted = false; }
    }
    if (!document.documentElement) return;
    moStarted = true;
    const pending = new Set();
    let scheduled = false;
    const flush = () => {
      scheduled = false;
      if (!rt) return;
      const batch = Array.from(pending);
      pending.clear();
      for (const node of batch) {
        if (node.isConnected || node.nodeType === 1) compileTokens(collectTokensFrom(node));
      }
    };
    const obs = new MutationObserver((mutations) => {
      if (compilingStyleFlag) return;
      for (const m of mutations) {
        if (m.type === 'attributes') pending.add(m.target);
        else m.addedNodes.forEach(n => { if (n.nodeType === 1) pending.add(n); });
      }
      if (pending.size && !scheduled) {
        scheduled = true;
        setTimeout(flush, 0);
      }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-gurt-style', 'style'] });
    if (rt) rt.observer = obs;
  }

  // Error page buttons (data-gurt-action="bypass-cert" / "dns-settings") handling
  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target.closest('[data-gurt-action]') : null;
    if (!t) return;
    const action = t.getAttribute('data-gurt-action');
    if (action === 'bypass-cert') {
      e.preventDefault();
      ipcRenderer.invoke('gurt:bypass-cert', { origin: location.origin, url: location.href }).then(() => {
        location.reload();
      });
    }
  });

  function boot() {
    setupNavigationInterceptors();
    if (proto === 'gurt:' || proto === 'file:') {
      try {
        startLuaRuntime();
        setupMutationObserver();
        executePageScripts().catch(e => {
          ipcRenderer.sendToHost('lua-log', { level: 'error', text: 'Lua execution error: ' + e.message, timestamp: Date.now() });
        });
      } catch (e) {
        console.error('GURT preload boot failed:', e);
        try { ipcRenderer.sendToHost('lua-log', { level: 'error', text: 'Lua runtime failed to start: ' + e.message, timestamp: Date.now() }); } catch (_) {}
      }
    }
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    setTimeout(boot, 0);
  }
}
