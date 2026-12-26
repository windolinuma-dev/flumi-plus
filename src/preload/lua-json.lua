-- Pure Lua JSON encoder/decoder for Fengari (Lua 5.3 compatible)
-- Exposes global JSON table with JSON.parse(str) -> data, err and JSON.stringify(value) -> string

local JSON = {}
_G.JSON = JSON

local function utf8_char(code)
    if code < 0x80 then
        return string.char(code)
    elseif code < 0x800 then
        return string.char(0xC0 + math.floor(code / 0x40), 0x80 + (code % 0x40))
    elseif code < 0x10000 then
        return string.char(0xE0 + math.floor(code / 0x1000), 0x80 + (math.floor(code / 0x40) % 0x40), 0x80 + (code % 0x40))
    else
        return string.char(
            0xF0 + math.floor(code / 0x40000),
            0x80 + (math.floor(code / 0x1000) % 0x40),
            0x80 + (math.floor(code / 0x40) % 0x40),
            0x80 + (code % 0x40)
        )
    end
end

local ESCAPES = {
    ['"'] = '\\"',
    ['\\'] = '\\\\',
    ['\b'] = '\\b',
    ['\f'] = '\\f',
    ['\n'] = '\\n',
    ['\r'] = '\\r',
    ['\t'] = '\\t'
}

local function encode_string(s)
    local out = s:gsub('[%c\\"]', function(ch)
        if ESCAPES[ch] then return ESCAPES[ch] end
        return string.format('\\u%04x', string.byte(ch))
    end)
    return '"' .. out .. '"'
end

local encode_value

local function is_array(t)
    local n = 0
    for k, _ in pairs(t) do
        if type(k) ~= 'number' or k < 1 or k % 1 ~= 0 then
            return false, 0
        end
        if k > n then n = k end
    end
    if n ~= 0 and n > 0 then
        for i = 1, n do
            if t[i] == nil then return false, 0 end
        end
        return true, n
    end
    return false, 0
end

encode_value = function(v, depth, seen)
    local t = type(v)
    if t == 'nil' then
        return 'null'
    elseif t == 'boolean' then
        return v and 'true' or 'false'
    elseif t == 'number' then
        if v ~= v or v == math.huge or v == -math.huge then return 'null' end
        if math.type and math.type(v) == 'integer' then return string.format('%d', v) end
        return string.format('%.14g', v)
    elseif t == 'string' then
        return encode_string(v)
    elseif t == 'table' then
        if depth > 64 then error('JSON.stringify: max nesting depth exceeded') end
        if seen[v] then error('JSON.stringify: circular reference') end
        seen[v] = true
        local arr, n = is_array(v)
        local parts = {}
        if arr then
            for i = 1, n do
                parts[#parts + 1] = encode_value(v[i], depth + 1, seen)
            end
            seen[v] = nil
            return '[' .. table.concat(parts, ',') .. ']'
        else
            local keys = {}
            for k, _ in pairs(v) do
                if type(k) == 'string' or type(k) == 'number' then keys[#keys + 1] = k end
            end
            table.sort(keys, function(a, b) return tostring(a) < tostring(b) end)
            for _, k in ipairs(keys) do
                parts[#parts + 1] = encode_string(tostring(k)) .. ':' .. encode_value(v[k], depth + 1, seen)
            end
            seen[v] = nil
            return '{' .. table.concat(parts, ',') .. '}'
        end
    end
    error('JSON.stringify: unsupported type ' .. t)
end

function JSON.stringify(data)
    return encode_value(data, 0, {})
end

-- Decoder
local function skip_ws(s, pos)
    local _, e = s:find('^[ \t\r\n]*', pos)
    return (e or (pos - 1)) + 1
end

local parse_value

local function parse_string(s, pos)
    -- pos points at opening quote
    local i = pos + 1
    local out = {}
    local n = #s
    while i <= n do
        local ch = s:sub(i, i)
        if ch == '"' then
            return table.concat(out), i + 1
        elseif ch == '\\' then
            i = i + 1
            if i > n then break end
            local esc = s:sub(i, i)
            if esc == '"' then out[#out + 1] = '"'
            elseif esc == '\\' then out[#out + 1] = '\\'
            elseif esc == '/' then out[#out + 1] = '/'
            elseif esc == 'b' then out[#out + 1] = '\b'
            elseif esc == 'f' then out[#out + 1] = '\f'
            elseif esc == 'n' then out[#out + 1] = '\n'
            elseif esc == 'r' then out[#out + 1] = '\r'
            elseif esc == 't' then out[#out + 1] = '\t'
            elseif esc == 'u' then
                local hex = s:sub(i + 1, i + 4)
                if #hex < 4 or not hex:match('^%x%x%x%x$') then
                    return nil, nil, 'Invalid unicode escape at position ' .. tostring(i)
                end
                local code = tonumber(hex, 16)
                i = i + 4
                if code >= 0xD800 and code <= 0xDBFF and s:sub(i + 1, i + 2) == '\\u' then
                    local hex2 = s:sub(i + 3, i + 6)
                    if hex2:match('^%x%x%x%x$') then
                        local low = tonumber(hex2, 16)
                        if low >= 0xDC00 and low <= 0xDFFF then
                            code = 0x10000 + (code - 0xD800) * 0x400 + (low - 0xDC00)
                            i = i + 6
                        end
                    end
                end
                out[#out + 1] = utf8_char(code)
            else
                return nil, nil, 'Invalid escape character: ' .. esc
            end
        else
            out[#out + 1] = ch
        end
        i = i + 1
    end
    return nil, nil, 'Unterminated string in JSON'
end

parse_value = function(s, pos, depth)
    if depth > 128 then return nil, pos, 'JSON max nesting exceeded' end
    pos = skip_ws(s, pos)
    local ch = s:sub(pos, pos)
    if ch == '' then return nil, pos, 'Unexpected end of JSON input' end

    if ch == '"' then
        local val, nextPos, err = parse_string(s, pos)
        if err then return nil, nextPos or pos, err end
        return val, nextPos, nil
    elseif ch == '{' then
        local obj = {}
        pos = skip_ws(s, pos + 1)
        if s:sub(pos, pos) == '}' then return obj, pos + 1, nil end
        while true do
            pos = skip_ws(s, pos)
            if s:sub(pos, pos) ~= '"' then
                return nil, pos, 'Expected string key in JSON object at position ' .. tostring(pos)
            end
            local key, nextPos, err = parse_string(s, pos)
            if err then return nil, nextPos or pos, err end
            pos = skip_ws(s, nextPos)
            if s:sub(pos, pos) ~= ':' then
                return nil, pos, 'Expected ":" after object key at position ' .. tostring(pos)
            end
            local val, nextPos2, verr = parse_value(s, pos + 1, depth + 1)
            if verr then return nil, nextPos2, verr end
            obj[key] = val
            pos = skip_ws(s, nextPos2)
            local sep = s:sub(pos, pos)
            if sep == '}' then return obj, pos + 1, nil end
            if sep ~= ',' then return nil, pos, 'Expected "," or "}" in object at position ' .. tostring(pos) end
            pos = pos + 1
        end
    elseif ch == '[' then
        local arr = {}
        pos = skip_ws(s, pos + 1)
        if s:sub(pos, pos) == ']' then return arr, pos + 1, nil end
        while true do
            local val, nextPos, err = parse_value(s, pos, depth + 1)
            if err then return nil, nextPos, err end
            arr[#arr + 1] = val
            pos = skip_ws(s, nextPos)
            local sep = s:sub(pos, pos)
            if sep == ']' then return arr, pos + 1, nil end
            if sep ~= ',' then return nil, pos, 'Expected "," or "]" in array at position ' .. tostring(pos) end
            pos = pos + 1
        end
    elseif s:sub(pos, pos + 3) == 'true' then
        return true, pos + 4, nil
    elseif s:sub(pos, pos + 4) == 'false' then
        return false, pos + 5, nil
    elseif s:sub(pos, pos + 3) == 'null' then
        return nil, pos + 4, nil
    else
        local numStr = s:sub(pos):match('^-?%d+%.?%d*[eE]?[+-]?%d*')
        if numStr and numStr ~= '' and numStr ~= '-' then
            local n = tonumber(numStr)
            if n then return n, pos + #numStr, nil end
        end
        return nil, pos, 'Unexpected token at position ' .. tostring(pos) .. ': "' .. s:sub(pos, pos + 10) .. '"'
    end
end

function JSON.parse(str)
    if type(str) ~= 'string' then
        return nil, 'JSON.parse expects a string, got ' .. type(str)
    end
    local ok, res, nextPos, err = pcall(parse_value, str, 1, 0)
    if not ok then
        return nil, 'JSON parse error: ' .. tostring(res)
    end
    if err then return nil, err end
    nextPos = skip_ws(str, nextPos)
    if nextPos <= #str then
        return nil, 'Unexpected trailing characters in JSON at position ' .. tostring(nextPos)
    end
    return res, nil
end

return JSON
