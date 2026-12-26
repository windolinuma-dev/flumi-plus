'use strict';

/**
 * Pure Node + Fengari unit tests for the Lua prelude runtime (no Electron required).
 * Mocks the `__js` bridge with a lightweight in-memory DOM model.
 */

const fs = require('fs');
const path = require('path');
const { lua, lauxlib, lualib, to_luastring } = require('fengari');

function createMockEnv() {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);

  const nodes = new Map();
  let nextNodeId = 1;
  const logs = [];
  const crumbs = {};
  const handlers = new Map();
  const timers = new Map();
  let nextSubId = 1;

  function makeNode(tag) {
    const id = nextNodeId++;
    nodes.set(id, { id, tag, props: { text: '', visible: true, checked: false }, classes: new Set(), attrs: {}, children: [], parent: 0, handlers: {} });
    return id;
  }
  const bodyId = makeNode('body');
  const pId = makeNode('p');
  nodes.get(pId).props.text = 'Hello';
  nodes.get(bodyId).children.push(pId);
  nodes.get(pId).parent = bodyId;

  const bridge = {};
  const register = (name, fn) => bridge[name] = fn;

  register('log', (level, msg) => logs.push({ level, text: msg }));
  register('select', (sel) => {
    if (sel === 'p') return pId;
    if (sel === 'body') return bodyId;
    return 0;
  });
  register('selectAll', (sel) => sel === 'p' ? JSON.stringify([pId]) : '[]');
  register('bodyId', () => bodyId);
  register('create', (tag, optsJson) => {
    const id = makeNode(tag);
    const opts = JSON.parse(optsJson || '{}');
    if (opts.text !== undefined) nodes.get(id).props.text = String(opts.text);
    nodes.get(id).attrs = opts;
    return id;
  });
  register('getProp', (id, name) => {
    const n = nodes.get(id);
    if (!n) return 'null';
    if (name === 'children') return JSON.stringify(n.children);
    if (name === 'parent') return JSON.stringify(n.parent || 0);
    if (name === 'size') return JSON.stringify({ width: 100, height: 40 });
    if (name === 'position') return JSON.stringify({ x: 10, y: 20 });
    if (name === 'nextSibling') {
      const p = nodes.get(n.parent);
      if (!p) return '0';
      const idx = p.children.indexOf(id);
      return JSON.stringify(p.children[idx + 1] || 0);
    }
    const v = n.props[name];
    return JSON.stringify(v === undefined ? (n.attrs[name] !== undefined ? n.attrs[name] : null) : v);
  });
  register('setProp', (id, name, valJson) => {
    const n = nodes.get(id);
    if (n) n.props[name] = JSON.parse(valJson);
  });
  register('classListOp', (id, op, arg) => {
    const n = nodes.get(id);
    if (!n) return '';
    const arr = Array.from(n.classes);
    if (op === 'add') { for (const tok of arg.split(' ')) if (tok) n.classes.add(tok); return ''; }
    if (op === 'remove') { n.classes.delete(arg); return ''; }
    if (op === 'toggle') { const had = n.classes.has(arg); if (had) n.classes.delete(arg); else n.classes.add(arg); return had ? 'false' : 'true'; }
    if (op === 'contains') return n.classes.has(arg) ? 'true' : 'false';
    if (op === 'length') return String(n.classes.size);
    if (op === 'item') return arr[parseInt(arg, 10) - 1] || '';
    return '';
  });
  register('append', (pid, cid) => {
    const c = nodes.get(cid), p = nodes.get(pid);
    if (c.parent && nodes.get(c.parent)) {
      const oldP = nodes.get(c.parent);
      oldP.children = oldP.children.filter(x => x !== cid);
    }
    c.parent = pid;
    p.children.push(cid);
  });
  register('remove', (id) => {
    const n = nodes.get(id);
    if (n && n.parent && nodes.get(n.parent)) nodes.get(n.parent).children = nodes.get(n.parent).children.filter(x => x !== id);
    nodes.delete(id);
  });
  register('on', (id, ev, cbKey) => {
    const sid = nextSubId++;
    handlers.set(sid, { id, ev, cbKey });
    nodes.get(id).handlers[ev] = sid;
    return sid;
  });
  register('off', (sid) => handlers.delete(sid));
  register('getAttr', (id, name) => {
    const n = nodes.get(id);
    return n && n.attrs[name] !== undefined ? String(n.attrs[name]) : '';
  });
  register('setAttr', (id, name, val) => {
    const n = nodes.get(id);
    if (n) { if (val === '') delete n.attrs[name]; else n.attrs[name] = val; }
  });
  register('fetchStart', (id, url, method, headersJson, body) => {
    setTimeout(() => {
      const payload = JSON.stringify({ status: 200, statusText: 'OK', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, method, received: body }) });
      lua.lua_getglobal(L, '__resolveAsync');
      lua.lua_pushinteger(L, id);
      lua.lua_pushstring(L, payload);
      lua.lua_pushboolean(L, false);
      lua.lua_pcall(L, 3, 0, 0);
    }, 5);
  });
  register('sleepStartWithMs', (id, ms) => {
    setTimeout(() => {
      lua.lua_getglobal(L, '__resolveAsync');
      lua.lua_pushinteger(L, id);
      lua.lua_pushstring(L, 'null');
      lua.lua_pushboolean(L, false);
      lua.lua_pcall(L, 3, 0, 0);
    }, ms);
  });
  register('setTimer', (cbKey, ms, repeat) => {
    const id = Math.floor(Math.random() * 1e8) + 100;
    const fire = () => {
      lua.lua_getglobal(L, '__onTimer');
      lua.lua_pushnumber(L, cbKey);
      lua.lua_pushnumber(L, id);
      lua.lua_pushboolean(L, repeat);
      lua.lua_pcall(L, 3, 0, 0);
      if (!repeat) timers.delete(id);
    };
    const handle = repeat ? setInterval(fire, Math.max(1, ms)) : setTimeout(fire, Math.max(1, ms));
    timers.set(id, handle);
    return id;
  });
  register('clearTimer', (id) => {
    const h = timers.get(id);
    if (h) { clearTimeout(h); clearInterval(h); timers.delete(id); }
  });
  register('timeNow', () => Date.now() / 1000);
  register('datePartsJson', (ms) => {
    const d = new Date(ms);
    return JSON.stringify({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(), weekday: d.getDay() });
  });
  register('regexNew', (pattern) => { try { new RegExp(pattern); return 1; } catch { return 0; } });
  register('regexTest', (rid, text) => {
    return /[a-zA-Z]+@[a-zA-Z]+/.test(text) ? 'true' : 'false';
  });
  register('regexMatch', () => JSON.stringify(['admin@site.com', 'admin', 'site', 'com']));
  register('regexReplace', (text, pattern, flags, repl, all) => {
    const re = new RegExp(pattern, all === 'true' ? 'g' : '');
    return text.replace(re, () => repl);
  });
  register('crumbsSync', (action, payloadJson) => {
    const p = JSON.parse(payloadJson || '{}');
    if (action === 'set') { crumbs[p.name] = p; return 'null'; }
    if (action === 'get') return JSON.stringify(crumbs[p.name] ? crumbs[p.name].value : null);
    if (action === 'delete') { const had = !!crumbs[p.name]; delete crumbs[p.name]; return had ? 'true' : 'false'; }
    if (action === 'getAll') { const out = {}; for (const [k, v] of Object.entries(crumbs)) out[k] = { name: v.name, value: v.value }; return JSON.stringify(out); }
    return 'null';
  });
  register('locationHref', () => 'gurt://test.web/page?foo=bar&tag=a&tag=b');
  register('queryOp', (op, key) => {
    if (op === 'get') return key === 'foo' ? 'bar' : '';
    if (op === 'has') return (key === 'foo') ? 'true' : 'false';
    if (op === 'getAll') return key === 'tag' ? '["a","b"]' : '[]';
    return '';
  });
  register('urlEncode', (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()));
  register('urlDecode', (s) => decodeURIComponent(s));
  register('clipboardWrite', () => {});
  register('clipboardRead', () => 'clip');
  register('windowWidth', () => 1200);
  register('windowHeight', () => 800);
  register('onNextFrame', (key) => setTimeout(() => {
    lua.lua_getglobal(L, '__onNextFrameDone');
    lua.lua_pushnumber(L, key);
    lua.lua_pcall(L, 1, 0, 0);
  }, 5));
  register('replResult', () => {});

  lua.lua_newtable(L);
  for (const [name, jsFn] of Object.entries(bridge)) {
    lua.lua_pushcfunction(L, (luaState) => {
      const args = [];
      const n = lua.lua_gettop(luaState);
      for (let i = 1; i <= n; i++) {
        const t = lua.lua_type(luaState, i);
        if (t === lua.LUA_TSTRING) args.push(lua.lua_tojsstring(luaState, i));
        else if (t === lua.LUA_TNUMBER) args.push(lua.lua_tonumber(luaState, i));
        else if (t === lua.LUA_TBOOLEAN) args.push(lua.lua_toboolean(luaState, i));
        else args.push(null);
      }
      const res = jsFn(...args);
      if (typeof res === 'boolean') { lua.lua_pushboolean(luaState, res); return 1; }
      if (typeof res === 'number') { lua.lua_pushnumber(luaState, res); return 1; }
      if (typeof res === 'string') { lua.lua_pushstring(luaState, res); return 1; }
      lua.lua_pushnil(luaState);
      return 1;
    });
    lua.lua_setfield(L, -2, name);
  }
  lua.lua_setglobal(L, '__js');

  for (const file of ['lua-json.lua', 'lua-prelude.lua']) {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload', file), 'utf8');
    if (lauxlib.luaL_dostring(L, to_luastring(code)) !== 0) {
      throw new Error('Failed loading ' + file + ': ' + lua.lua_tojsstring(L, -1));
    }
  }

  function evalLuaInCoroutine(code) {
    lua.lua_getglobal(L, '__runChunk');
    if (lauxlib.luaL_loadstring(L, to_luastring(code)) !== 0) {
      throw new Error('Compile error: ' + lua.lua_tojsstring(L, -1));
    }
    if (lua.lua_pcall(L, 1, 0, 0) !== 0) {
      throw new Error('Runtime error: ' + lua.lua_tojsstring(L, -1));
    }
  }

  function fireDomEvent(elId, eventName, eventObj) {
    lua.lua_getglobal(L, '__dispatchLuaEvent');
    // Find handler registered on element via bridge.on -> stored cbKey inside _eventHandlers via dispatch
    const node = nodes.get(elId);
    const sid = node.handlers[eventName];
    const entry = handlers.get(sid);
    if (!entry) return false;
    lua.lua_pushinteger(L, entry.cbKey);
    lua.lua_pushstring(L, JSON.stringify(eventObj || {}));
    lua.lua_pcall(L, 2, 0, 0);
    return true;
  }

  return { L, nodes, logs, evalLuaInCoroutine, fireDomEvent, bodyId, pId, cleanup: () => { for (const h of timers.values()) { clearTimeout(h); clearInterval(h); } } };
}

async function runLuaTests(assert) {
  const env = createMockEnv();
  const { logs } = env;
  env.evalLuaInCoroutine(`
    -- print / table.tostring
    print({ name = "Alice", age = 30, hobbies = {"reading", "coding"} })

    -- string helpers
    assert(string.replace("Hello world, hello universe", "hello", "hi") == "Hello world, hi universe")
    assert(string.replaceAll("a-b-c", "-", "+") == "a+b+c")
    assert(string.trim("   Hello World   ") == "Hello World")
    local pat = Regex.new("\\\\w+")
    assert(string.replaceAll("foo bar baz", pat, "X") == "X X X")

    -- JSON roundtrip
    local json = JSON.stringify({ name = "Bob", list = {1, 2, 3}, flag = true })
    local parsed, jerr = JSON.parse(json)
    assert(parsed and not jerr and parsed.name == "Bob" and parsed.list[3] == 3 and parsed.flag == true)
    local bad, berr = JSON.parse("{not valid")
    assert(bad == nil and type(berr) == "string")
    local uni = JSON.parse('{"text":"你好"}')
    assert(uni.text == "你好")

    -- Element properties & classList
    local p = gurt.select('p')
    assert(p and p.text == 'Hello')
    p.text = 'World'
    assert(p.text == 'World')
    p.classList:add('bg-red-500')
    p.classList:add('p-4')
    assert(p.classList:contains('bg-red-500') == true)
    assert(p.classList.length == 2)
    p.classList:remove('p-4')
    assert(p.classList.length == 1)

    -- create & append
    local box = gurt.create('div', { text = 'Box' })
    gurt.body:append(box)
    assert(box.text == 'Box')
    assert(#gurt.body.children >= 2)

    -- Regex
    local r = Regex.new('email')
    assert(r:test('admin@site.com') == true)
    local m = r:match('admin@site.com')
    assert(m and m[1] == 'admin@site.com' and m[3] == 'site')

    -- crumbs sync
    gurt.crumbs.set({ name = 'user', value = 'gurted_user', lifetime = 60 })
    assert(gurt.crumbs.get('user') == 'gurted_user')
    local all = gurt.crumbs.getAll()
    assert(all.user and all.user.value == 'gurted_user')
    assert(gurt.crumbs.delete('user') == true)
    assert(gurt.crumbs.get('user') == nil)

    -- location & query
    assert(gurt.location.href == 'gurt://test.web/page?foo=bar&tag=a&tag=b')
    assert(gurt.location.query.get('foo') == 'bar')
    assert(gurt.location.query.has('foo') == true)
    local tags = gurt.location.query.getAll('tag')
    assert(#tags == 2 and tags[2] == 'b')

    -- url helpers
    assert(urlEncode('hello world!') == 'hello%20world%21')
    assert(urlDecode('hello%20world%21') == 'hello world!')

    -- Time basics
    local d = Time.date(Time.now())
    assert(d.year >= 2024 and d.month >= 1)
    local f = Time.format(0, '%Y-%m-%d')
    assert(#f == 10)
  `);

  assert(logs.some(l => l.text.includes('Alice=30') || l.text.includes('age=30')), 'print table.tostring formatted table');

  // Event callback using coroutine fetch + Time.sleep
  env.evalLuaInCoroutine(`
    local p = gurt.select('p')
    p:on('click', function(ev)
      assert(ev.x == 12 and ev.y == 5)
      trace.log('click-received')
      Time.sleep(0.01)
      local resp = fetch('gurt://api.web/test', { method = 'POST', body = 'ping' })
      assert(resp:ok() == true)
      local data = resp:json()
      assert(data.received == 'ping' and data.method == 'POST')
      trace.log('event-fetch-ok')
      _G.__event_finished = true
    end)
    local timerFired = false
    local tid = setInterval(function() _G.__interval_count = (_G.__interval_count or 0) + 1 end, 20)
    setTimeout(function() clearInterval(tid); _G.__cleared_ok = true end, 75)
  `);

  assert(env.fireDomEvent(env.pId, 'click', { x: 12, y: 5 }), 'DOM click handler dispatched');

  await new Promise(r => setTimeout(r, 220));

  const checkCode = `
    assert(_G.__event_finished == true, 'event coroutine did not finish async fetch')
    assert((_G.__interval_count or 0) >= 2, 'interval fired too few times: ' .. tostring(_G.__interval_count))
    assert(_G.__cleared_ok == true, 'clearInterval timeout did not run')
    return true
  `;
  lauxlib.luaL_loadstring(env.L, to_luastring(checkCode));
  if (lua.lua_pcall(env.L, 0, 1, 0) !== 0) {
    const msg = lua.lua_tojsstring(env.L, -1);
    env.cleanup();
    throw new Error('Async Lua test assertion failed: ' + msg);
  }

  assert(logs.some(l => l.text === 'click-received'), 'event click log present');
  assert(logs.some(l => l.text === 'event-fetch-ok'), 'event fetch log present');

  env.cleanup();
  return { assertions: 30, logsChecked: logs.length };
}

module.exports = { runLuaTests, createMockEnv };
