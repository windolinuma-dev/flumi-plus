-- Flumi Plus Lua runtime prelude for GURT pages.
-- Runs in Fengari (Lua 5.3) inside the preload isolated world.
-- Communicates with JavaScript DOM/network via global table `__js`.

local bridge = __js

-- ---------------------------------------------------------------------------
-- Helpers: table.tostring, trace, print
-- ---------------------------------------------------------------------------

local function formatValue(v, depth, seen)
    local t = type(v)
    if t == 'string' then
        return '"' .. v:gsub('\\', '\\\\'):gsub('"', '\\"'):gsub('\n', '\\n') .. '"'
    elseif t == 'table' then
        if depth > 12 then return '{...}' end
        if seen[v] then return '<cycle>' end
        seen[v] = true
        local keys = {}
        for k, _ in pairs(v) do
            if type(k) ~= 'table' and type(k) ~= 'function' then keys[#keys + 1] = k end
        end
        table.sort(keys, function(a, b)
            local ta, tb = type(a), type(b)
            if ta == tb and (ta == 'number' or ta == 'string') then return a < b end
            return tostring(a) < tostring(b)
        end)
        local parts = {}
        for _, k in ipairs(keys) do
            local keyStr
            if type(k) == 'string' and k:match('^[%a_][%w_]*$') then
                keyStr = k
            elseif type(k) == 'string' then
                keyStr = '[' .. formatValue(k, depth + 1, seen) .. ']'
            else
                keyStr = '[' .. tostring(k) .. ']'
            end
            parts[#parts + 1] = keyStr .. '=' .. formatValue(v[k], depth + 1, seen)
        end
        seen[v] = nil
        return '{' .. table.concat(parts, ',') .. '}'
    elseif t == 'number' then
        if math.type and math.type(v) == 'integer' then return string.format('%d', v) end
        return string.format('%.14g', v)
    else
        return tostring(v)
    end
end

table.tostring = function(t)
    return formatValue(t, 0, {})
end

local function toDisplayString(v)
    if type(v) == 'table' then return table.tostring(v) end
    return tostring(v)
end

trace = {}
function trace.log(...)
    local args = { ... }
    local parts = {}
    for i = 1, select('#', ...) do parts[#parts + 1] = toDisplayString(args[i]) end
    bridge.log('log', table.concat(parts, '\t'))
end
function trace.warn(...)
    local args = { ... }
    local parts = {}
    for i = 1, select('#', ...) do parts[#parts + 1] = toDisplayString(args[i]) end
    bridge.log('warn', table.concat(parts, '\t'))
end
function trace.error(...)
    local args = { ... }
    local parts = {}
    for i = 1, select('#', ...) do parts[#parts + 1] = toDisplayString(args[i]) end
    bridge.log('error', table.concat(parts, '\t'))
end
function print(...)
    trace.log(...)
end

-- ---------------------------------------------------------------------------
-- string extensions (docs: string.replace, string.replaceAll, string.trim)
-- ---------------------------------------------------------------------------

function string.replace(text, search, replacement)
    text = tostring(text or '')
    replacement = tostring(replacement or '')
    if type(search) == 'table' and search.__isRegex then
        return bridge.regexReplace(text, search.pattern, search.flags or '', replacement, false)
    end
    local s = tostring(search or '')
    if s == '' then return text end
    local a, b = text:find(s, 1, true)
    if not a then return text end
    return text:sub(1, a - 1) .. replacement .. text:sub(b + 1)
end

function string.replaceAll(text, search, replacement)
    text = tostring(text or '')
    replacement = tostring(replacement or '')
    if type(search) == 'table' and search.__isRegex then
        return bridge.regexReplace(text, search.pattern, search.flags or '', replacement, true)
    end
    local s = tostring(search or '')
    if s == '' then return text end
    local out = {}
    local pos = 1
    while true do
        local a, b = text:find(s, pos, true)
        if not a then
            out[#out + 1] = text:sub(pos)
            break
        end
        out[#out + 1] = text:sub(pos, a - 1)
        out[#out + 1] = replacement
        pos = b + 1
    end
    return table.concat(out)
end

function string.trim(text)
    local s = tostring(text or '')
    s = s:gsub('^%s+', '')
    s = s:gsub('%s+$', '')
    return s
end

-- ---------------------------------------------------------------------------
-- Coroutine async scheduler
-- ---------------------------------------------------------------------------

local _async_co = {}
local _next_async_id = 1

local function resumeCo(co, okFlag, payload)
    local ok, err = coroutine.resume(co, okFlag, payload)
    if not ok then
        trace.error(tostring(err))
    end
    return ok
end

function __await(startFn)
    local co, isMain = coroutine.running()
    if not co or isMain then
        error('async operation must run inside a script or event coroutine', 2)
    end
    local id = _next_async_id
    _next_async_id = _next_async_id + 1
    _async_co[id] = co
    local ok, err = pcall(startFn, id)
    if not ok then
        _async_co[id] = nil
        error(err, 2)
    end
    local okFlag, payload = coroutine.yield()
    if okFlag == false then
        error(payload or 'async operation failed', 2)
    end
    return payload
end

function __resolveAsync(id, payload, isError)
    local co = _async_co[id]
    if not co then return false end
    _async_co[id] = nil
    return resumeCo(co, not isError, payload)
end

function __runChunk(fn, onDone)
    local co = coroutine.create(function()
        local results = table.pack(fn())
        if onDone then onDone(true, results) end
        return table.unpack(results, 1, results.n)
    end)
    local ok, err = coroutine.resume(co)
    if not ok then
        trace.error(tostring(err))
        if onDone then onDone(false, tostring(err)) end
    end
    return co
end

local _repl_pending = {}

local function formatReplResults(resTable)
    local parts = {}
    for i = 1, (resTable.n or #resTable) do
        parts[#parts + 1] = toDisplayString(resTable[i])
    end
    if #parts == 0 then return 'nil' end
    return table.concat(parts, '  ')
end

-- Used by REPL to evaluate an expression or statement string and report result text.
function __evalRepl(code)
    local loader, lerr = load('return ' .. code, 'repl', 't', _ENV)
    if not loader then
        loader, lerr = load(code, 'repl', 't', _ENV)
    end
    if not loader then
        bridge.replResult(false, tostring(lerr))
        return
    end
    local co = coroutine.create(loader)
    local packed = table.pack(coroutine.resume(co))
    local ok = table.remove(packed, 1)
    packed.n = packed.n - 1
    if not ok then
        bridge.replResult(false, tostring(packed[1]))
        return
    end
    if coroutine.status(co) == 'suspended' then
        _repl_pending[co] = true
        return
    end
    bridge.replResult(true, formatReplResults(packed))
end

function __replCollect(co)
    return nil
end

-- Wrap __resolveAsync so async REPL evaluations report their real results on completion
local _origResolveAsync = __resolveAsync
function __resolveAsync(id, payload, isError)
    local co = _async_co[id]
    if co and _repl_pending[co] then
        _async_co[id] = nil
        local packed = table.pack(coroutine.resume(co, not isError, payload))
        local ok = table.remove(packed, 1)
        packed.n = packed.n - 1
        if not ok then
            _repl_pending[co] = nil
            trace.error(tostring(packed[1]))
            bridge.replResult(false, tostring(packed[1]))
            return false
        end
        if coroutine.status(co) == 'dead' then
            _repl_pending[co] = nil
            bridge.replResult(true, formatReplResults(packed))
        end
        return true
    end
    return _origResolveAsync(id, payload, isError)
end

-- ---------------------------------------------------------------------------
-- Timers, sleep, next frame
-- ---------------------------------------------------------------------------

local _timer_cbs = {}
local _next_cb_key = 1

local function allocCbKey(fn)
    local k = _next_cb_key
    _next_cb_key = _next_cb_key + 1
    _timer_cbs[k] = fn
    return k
end

function setTimeout(fn, ms)
    local key = allocCbKey(fn)
    local id = bridge.setTimer(key, tonumber(ms) or 0, false)
    return id
end

function setInterval(fn, ms)
    local key = allocCbKey(fn)
    local id = bridge.setTimer(key, tonumber(ms) or 0, true)
    return id
end

function clearTimeout(id)
    bridge.clearTimer(tonumber(id) or 0)
end
clearInterval = clearTimeout

function __onTimer(cbKey, timerId, isRepeat)
    local cb = _timer_cbs[cbKey]
    if not cb then return end
    if not isRepeat then _timer_cbs[cbKey] = nil end
    __runChunk(function() cb() end)
end

function onNextFrame(fn)
    local key = allocCbKey(fn)
    bridge.onNextFrame(key)
end

function __onNextFrameDone(cbKey)
    local cb = _timer_cbs[cbKey]
    _timer_cbs[cbKey] = nil
    if cb then __runChunk(function() cb() end) end
end

function __sleepYieldDonePlaceholder() end


-- ---------------------------------------------------------------------------
-- Elements
-- ---------------------------------------------------------------------------

local _elCache = {}
local _eventHandlers = {}
local _eventCbCounter = 1

local function makeElement(elId)
    elId = tonumber(elId) or 0
    if elId == 0 then return nil end
    if _elCache[elId] then return _elCache[elId] end

    local el = { __id = elId }
    local mt = {}

    local Methods = {}

    function Methods:on(eventName, callback)
        if type(callback) ~= 'function' then return nil end
        local cbKey = _eventCbCounter
        _eventCbCounter = _eventCbCounter + 1
        _eventHandlers[cbKey] = callback
        local subId = bridge.on(elId, tostring(eventName), cbKey)
        local sub = { __subId = subId, __cbKey = cbKey }
        function sub.unsubscribe(a, b)
            local s = (type(a) == 'table' and a.__subId) and a or sub
            bridge.off(s.__subId)
            _eventHandlers[s.__cbKey] = nil
        end
        return sub
    end

    function Methods:append(child)
        if type(child) == 'table' and child.__id then bridge.append(elId, child.__id) end
        return self
    end

    function Methods:remove()
        bridge.remove(elId)
    end

    function Methods:insertBefore(newEl, refEl)
        if type(newEl) == 'table' and type(refEl) == 'table' then
            bridge.insertBefore(elId, newEl.__id, refEl.__id)
        end
        return self
    end

    function Methods:insertAfter(newEl, refEl)
        if type(newEl) == 'table' and type(refEl) == 'table' then
            bridge.insertAfter(elId, newEl.__id, refEl.__id)
        end
        return self
    end

    function Methods:replace(oldEl, newEl)
        if type(oldEl) == 'table' and type(newEl) == 'table' then
            bridge.replace(elId, oldEl.__id, newEl.__id)
        end
        return self
    end

    function Methods:clone(deep)
        local flag = deep
        if type(deep) == 'table' then flag = true end
        local newId = bridge.clone(elId, flag ~= false)
        return makeElement(newId)
    end

    function Methods:getAttribute(name)
        local v = bridge.getAttr(elId, tostring(name))
        if v == false then return nil end
        return v
    end

    function Methods:setAttribute(name, value)
        bridge.setAttr(elId, tostring(name), value == nil and '' or tostring(value))
    end

    function Methods:show()
        bridge.setProp(elId, 'visible', 'true')
    end

    function Methods:hide()
        bridge.setProp(elId, 'visible', 'false')
    end

    function Methods:focus()
        bridge.focus(elId)
    end

    function Methods:unfocus()
        bridge.blur(elId)
    end

    function Methods:play()
        bridge.mediaCall(elId, 'play')
    end

    function Methods:pause()
        bridge.mediaCall(elId, 'pause')
    end

    function Methods:stop()
        bridge.mediaCall(elId, 'stop')
    end

    function Methods:withContext(mode)
        local cached = rawget(self, "__ctx2d"); if cached then return cached end
        local ctxId = bridge.getContext2d(elId)
        if not ctxId or ctxId == 0 then return nil end
        local ctx = { __ctxId = ctxId }
        local ctxMethods = {
            'fillRect', 'strokeRect', 'clearRect', 'drawCircle', 'drawText',
            'setFont', 'measureText', 'beginPath', 'moveTo', 'lineTo', 'closePath',
            'stroke', 'fill', 'arc', 'quadraticCurveTo', 'bezierCurveTo',
            'setStrokeStyle', 'setFillStyle', 'setLineWidth',
            'save', 'restore', 'translate', 'rotate', 'scale'
        }
        local cmt = {}
        function cmt.__index(_, key)
            if ctxMethods[key] == nil and not table.concat then return nil end
            for _, m in ipairs(ctxMethods) do
                if m == key then
                    return function(a, b, c, d, e, f, g, h, ...)
                        -- Support both colon call (self is ctx table) and dot call
                        local startIdx = (type(a) == 'table' and a.__ctxId == ctxId) and 2 or 1
                        local rawArgs = { a, b, c, d, e, f, g, h, ... }
                        local outArgs = {}
                        for i = startIdx, #rawArgs do outArgs[#outArgs + 1] = rawArgs[i] end
                        local resJson = bridge.ctxCall(ctxId, key, JSON.stringify(outArgs))
                        if key == 'measureText' then
                            return JSON.parse(resJson or '{}')
                        end
                        return resJson
                    end
                end
            end
            return nil
        end
        setmetatable(ctx, cmt)
        rawset(el, "__ctx2d", ctx)
        return ctx
    end

    function Methods:createTween()
        local tw = { __elId = elId, __props = {}, __dur = 1.0, __ease = 'inout', __trans = 'quad' }
        function tw.to(a, b, c)
            local selfTw, prop, val
            if type(a) == 'table' and a.__props then selfTw, prop, val = a, b, c else selfTw, prop, val = tw, a, b end
            selfTw.__props[prop] = val
            return selfTw
        end
        function tw.duration(a, b)
            local selfTw, d = (type(a) == 'table' and a.__props) and a or tw, (type(a) == 'table' and b or a)
            selfTw.__dur = tonumber(d) or 1.0
            return selfTw
        end
        function tw.easing(a, b)
            local selfTw, e = (type(a) == 'table' and a.__props) and a or tw, (type(a) == 'table' and b or a)
            selfTw.__ease = tostring(e or 'inout')
            return selfTw
        end
        function tw.transition(a, b)
            local selfTw, t = (type(a) == 'table' and a.__props) and a or tw, (type(a) == 'table' and b or a)
            selfTw.__trans = tostring(t or 'quad')
            return selfTw
        end
        function tw.onComplete(a, b)
            local selfTw, fn = (type(a) == 'table' and a.__props) and a or tw, (type(a) == 'table' and b or a)
            if type(fn) == 'function' then selfTw.__doneKey = allocCbKey(fn) end
            return selfTw
        end
        function tw.play(a)
            local selfTw = (type(a) == 'table' and a.__props) and a or tw
            local spec = { props = selfTw.__props, duration = selfTw.__dur, easing = selfTw.__ease, transition = selfTw.__trans }
            bridge.playTween(elId, JSON.stringify(spec), selfTw.__doneKey or 0)
            return selfTw
        end
        return tw
    end

    mt.__index = function(_, key)
        local rv = rawget(el, key)
        if rv ~= nil then return rv end
        if Methods[key] then return Methods[key] end
        if key == 'classList' then
            if rawget(el, '__classList') then return rawget(el, '__classList') end
            local cl = {}
            local function opName(a, b) return (type(a) == 'string' and a or b) end
            function cl.add(a, b, ...) bridge.classListOp(elId, 'add', tostring(opName(a, b))) end
            function cl.remove(a, b) bridge.classListOp(elId, 'remove', tostring(opName(a, b))) end
            function cl.toggle(a, b) return bridge.classListOp(elId, 'toggle', tostring(opName(a, b))) == 'true' end
            function cl.contains(a, b) return bridge.classListOp(elId, 'contains', tostring(opName(a, b))) == 'true' end
            function cl.item(a, b) local idx = tonumber(type(a) == 'number' and a or b) or 1; local v = bridge.classListOp(elId, 'item', tostring(idx)); if v == '' then return nil end; return v end
            local clmt = {}
            function clmt.__index(_, k)
                if k == 'length' then return tonumber(bridge.classListOp(elId, 'length', '')) or 0 end
                return nil
            end
            setmetatable(cl, clmt)
            rawset(el, '__classList', cl)
            return cl
        end
        local resJson = bridge.getProp(elId, tostring(key))
        if resJson == nil or resJson == '' then return nil end
        local v = JSON.parse(resJson)
        if key == 'children' and type(v) == 'table' then
            local out = {}
            for i, id in ipairs(v) do out[i] = makeElement(id) end
            return out
        end
        if key == 'parent' or key == 'nextSibling' or key == 'previousSibling' or key == 'firstChild' or key == 'lastChild' then
            if type(v) == 'number' and v > 0 then return makeElement(v) end
            return nil
        end
        return v
    end

    mt.__newindex = function(_, key, val)
        if key == 'style' then
            bridge.setAttr(elId, 'style', tostring(val or ''))
            return
        end
        bridge.setProp(elId, tostring(key), JSON.stringify(val))
    end

    setmetatable(el, mt)
    _elCache[elId] = el
    return el
end

function __dispatchLuaEvent(cbKey, eventJson)
    local cb = _eventHandlers[cbKey]
    if not cb then return end
    local ev = JSON.parse(eventJson or '{}') or {}
    __runChunk(function() cb(ev) end)
end

-- ---------------------------------------------------------------------------
-- gurt global
-- ---------------------------------------------------------------------------

gurt = {}

function gurt.select(sel)
    local id = bridge.select(tostring(sel or ''))
    return makeElement(id)
end

function gurt.selectAll(sel)
    local jsonStr = bridge.selectAll(tostring(sel or ''))
    local ids = JSON.parse(jsonStr or '[]') or {}
    local out = {}
    for i, id in ipairs(ids) do out[i] = makeElement(id) end
    return out
end

function gurt.create(tagName, options)
    local optsJson = '{}'
    if type(options) == 'table' then
        local ok, s = pcall(JSON.stringify, options)
        if ok then optsJson = s end
    end
    local id = bridge.create(tostring(tagName or 'div'), optsJson)
    return makeElement(id)
end

-- gurt.body is a dynamic field so it stays valid if body replaced
local _gurt_mt = {}
function _gurt_mt.__index(_, key)
    if key == 'body' then return makeElement(bridge.bodyId()) end
    return nil
end
setmetatable(gurt, _gurt_mt)

local _location_mt = {}
local _queryTable = {}

local function queryArg(a, b)
    if type(a) == 'table' and b ~= nil then return tostring(b) end
    return tostring(a)
end
function _queryTable.get(a, b)
    local v = bridge.queryOp('get', queryArg(a, b))
    if v == false or v == '' then return v == false and nil or '' end
    return v
end
function _queryTable.has(a, b)
    return bridge.queryOp('has', queryArg(a, b)) == 'true'
end
function _queryTable.getAll(a, b)
    local s = bridge.queryOp('getAll', queryArg(a, b))
    return JSON.parse(s or '[]') or {}
end

function _location_mt.__index(_, key)
    if key == 'href' then return bridge.locationHref() end
    if key == 'reload' then return function() bridge.reload() end end
    if key == 'goto' then
        return function(a, b) local url = (type(a) == 'table' and b) and b or a; bridge.gotoUrl(tostring(url)) end
    end
    if key == 'query' then return _queryTable end
    return nil
end
function _location_mt.__newindex(_, key, val)
    if key == 'href' then bridge.gotoUrl(tostring(val)) end
end
gurt.location = setmetatable({}, _location_mt)

function gurt.width() return bridge.windowWidth() end
function gurt.height() return bridge.windowHeight() end

-- Crumbs (dot-call API in docs; support colon too)
local _crumbs = {}
function _crumbs.set(a, b)
    local opts = (type(a) == 'table' and type(a.name) == 'string') and a or b
    if type(opts) ~= 'table' then return false end
    bridge.crumbsSync('set', JSON.stringify(opts))
    return true
end
function _crumbs.get(a, b)
    local name = (type(a) == 'string' and a) or (type(b) == 'string' and b) or ''
    local res = bridge.crumbsSync('get', JSON.stringify({ name = name }))
    local v = JSON.parse(res or 'null')
    if type(v) == 'table' then return v.value end
    return v
end
function _crumbs.delete(a, b)
    local name = (type(a) == 'string' and a) or (type(b) == 'string' and b) or ''
    return bridge.crumbsSync('delete', JSON.stringify({ name = name })) == 'true'
end
function _crumbs.getAll()
    local res = bridge.crumbsSync('getAll', '{}')
    return JSON.parse(res or '{}') or {}
end
gurt.crumbs = _crumbs

-- Download helper
function gurt.download(url, filename)
    local fn = ''
    if type(filename) == 'string' then fn = filename end
    return bridge.download(tostring(url), fn)
end

-- ---------------------------------------------------------------------------
-- fetch API (async coroutine-backed, synchronous-looking in Lua)
-- ---------------------------------------------------------------------------

local function makeResponse(raw)
    raw = raw or {}
    local bodyStr = raw.body or ''
    local headers = raw.headers or {}
    local status = tonumber(raw.status) or 0
    local statusText = tostring(raw.statusText or '')
    local resp = {
        status = status,
        statusText = statusText,
        headers = headers,
        ok = function(self)
            if type(self) == 'table' and self.status then return self.status >= 200 and self.status < 300 end
            return status >= 200 and status < 300
        end,
        text = function(self)
            if type(self) == 'table' and self._body ~= nil then return self._body end
            return bodyStr
        end,
        json = function(self)
            local b = (type(self) == 'table' and self._body ~= nil) and self._body or bodyStr
            local data = JSON.parse(b)
            return data
        end,
        _body = bodyStr
    }
    return resp
end

function fetch(url, options)
    options = type(options) == 'table' and options or {}
    local method = tostring(options.method or 'GET')
    local headers = type(options.headers) == 'table' and options.headers or {}
    local body = options.body
    if body == nil then body = '' elseif type(body) ~= 'string' then body = tostring(body) end
    local ok, resJson = pcall(function()
        return __await(function(id)
            bridge.fetchStart(id, tostring(url), method, JSON.stringify(headers), body)
        end)
    end)
    if not ok then
        return makeResponse({ status = 0, statusText = tostring(resJson), headers = {}, body = '' })
    end
    local raw = JSON.parse(resJson)
    if not raw then
        return makeResponse({ status = 0, statusText = 'Invalid response from bridge', headers = {}, body = '' })
    end
    return makeResponse(raw)
end

-- ---------------------------------------------------------------------------
-- Time API
-- ---------------------------------------------------------------------------

Time = {}
function Time.now()
    return bridge.timeNow()
end

function Time.date(timestamp)
    local ts = tonumber(timestamp) or Time.now()
    local s = bridge.datePartsJson(ts * 1000)
    return JSON.parse(s)
end

local FULL_DAYS = { 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday' }
local ABBR_DAYS = { 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' }
local FULL_MONTHS = { 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December' }
local ABBR_MONTHS = { 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec' }

local function pad2(n) return string.format('%02d', math.floor(tonumber(n) or 0)) end

function Time.format(timestamp, fmt)
    local ts = tonumber(timestamp) or Time.now()
    if fmt == nil then fmt = tostring(timestamp); ts = Time.now() end
    local d = Time.date(ts)
    local hour24 = tonumber(d.hour) or 0
    local hour12 = hour24 % 12
    if hour12 == 0 then hour12 = 12 end
    local wday = tonumber(d.weekday) or 0
    local mon = tonumber(d.month) or 1
    local map = {
        ['%Y'] = string.format('%04d', tonumber(d.year) or 0),
        ['%y'] = pad2((tonumber(d.year) or 0) % 100),
        ['%m'] = pad2(mon),
        ['%d'] = pad2(d.day),
        ['%H'] = pad2(hour24),
        ['%I'] = pad2(hour12),
        ['%M'] = pad2(d.minute),
        ['%S'] = pad2(d.second),
        ['%p'] = hour24 < 12 and 'AM' or 'PM',
        ['%A'] = FULL_DAYS[wday + 1] or '',
        ['%a'] = ABBR_DAYS[wday + 1] or '',
        ['%B'] = FULL_MONTHS[mon] or '',
        ['%b'] = ABBR_MONTHS[mon] or ''
    }
    return (tostring(fmt):gsub('%%.', function(tok) return map[tok] or tok end))
end

function Time.sleep(seconds)
    local sec = tonumber(seconds) or 0
    __await(function(id)
        bridge.sleepStartWithMs(id, math.max(0, sec * 1000))
    end)
end

function Time.benchmark(fn)
    local t0 = Time.now()
    local r1, r2, r3 = fn()
    local t1 = Time.now()
    return t1 - t0, r1, r2, r3
end

function Time.timer()
    local start = Time.now()
    local t = {}
    function t.elapsed(a)
        local base = (type(a) == 'table' and a.__start) and a.__start or start
        return Time.now() - base
    end
    function t.reset(a)
        local target = (type(a) == 'table' and a.__start ~= nil) and a or t
        target.__start = Time.now()
        start = target.__start
    end
    t.__start = start
    return t
end

function Time.delay(seconds)
    local target = Time.now() + (tonumber(seconds) or 0)
    local d = { __target = target }
    function d.complete(a)
        local tg = (type(a) == 'table' and a.__target) and a.__target or target
        return Time.now() >= tg
    end
    function d.remaining(a)
        local tg = (type(a) == 'table' and a.__target) and a.__target or target
        local rem = tg - Time.now()
        if rem < 0 then return 0 end
        return rem
    end
    return d
end

-- ---------------------------------------------------------------------------
-- Regex API
-- ---------------------------------------------------------------------------

local _regexMethods = {}
local _regexMt = {
    __index = function(_, k)
        return _regexMethods[k]
    end
}
function _regexMethods.test(self, text)
    return bridge.regexTest(obj.__rid, tostring(text)) == 'true'
end
function _regexMethods.match(self, text)
    local res = bridge.regexMatch(self.__rid, tostring(text))
    if res == 'null' or res == '' then return nil end
    local arr = JSON.parse(res)
    if not arr or type(arr) ~= 'table' or arr.__none then return nil end
    return arr
end

Regex = {}
function Regex.new(pattern, flags)
    local rid = tonumber(bridge.regexNew(tostring(pattern or ''), tostring(flags or ''))) or 0
    if rid == 0 then error('Invalid regular expression: ' .. tostring(pattern), 2) end
    local obj = { __isRegex = true, __rid = rid, pattern = tostring(pattern or ''), flags = tostring(flags or '') }
    return setmetatable(obj, _regexMt)
end

-- ---------------------------------------------------------------------------
-- WebSocket API
-- ---------------------------------------------------------------------------

local _wsInstances = {}

function __onWsEvent(wsId, evName, rawStr)
    local ws = _wsInstances[wsId]
    if not ws then return end
    local handler = ws.__handlers[evName]
    if not handler then return end
    local payload = {}
    if evName == 'message' then payload = { data = rawStr or '' }
    elseif evName == 'error' then payload = { message = rawStr or '' }
    end
    __runChunk(function() handler(payload) end)
end

WebSocket = {}
function WebSocket.new(url)
    local wsId = tonumber(bridge.wsNew(tostring(url))) or 0
    local ws = { __wsId = wsId, __handlers = {} }
    function ws.on(a, b, c)
        local selfWs, evName, cb
        if type(a) == 'table' and a.__wsId then selfWs, evName, cb = a, b, c else selfWs, evName, cb = ws, a, b end
        selfWs.__handlers[tostring(evName)] = cb
        return selfWs
    end
    function ws.send(a, b)
        local id = (type(a) == 'table' and a.__wsId) and a.__wsId or wsId
        local msg = (type(a) == 'table') and b or a
        bridge.wsSend(id, tostring(msg or ''))
    end
    function ws.close(a)
        local id = (type(a) == 'table' and a.__wsId) and a.__wsId or wsId
        bridge.wsClose(id)
        _wsInstances[id] = nil
    end
    _wsInstances[wsId] = ws
    return ws
end

-- ---------------------------------------------------------------------------
-- Clipboard & URL helpers
-- ---------------------------------------------------------------------------

Clipboard = {}
function Clipboard.write(a, b)
    local text = (type(a) == 'table' and b ~= nil) and b or a
    bridge.clipboardWrite(tostring(text or ''))
end
function Clipboard.read()
    return bridge.clipboardRead()
end

function urlEncode(s) return bridge.urlEncode(tostring(s or '')) end
function urlDecode(s) return bridge.urlDecode(tostring(s or '')) end

-- Expose settings flags bridge expects to read
function __hasLuaScript()
    return true
end
