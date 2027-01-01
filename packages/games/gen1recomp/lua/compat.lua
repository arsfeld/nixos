-- What the game expects of LuaJIT that plain Lua 5.1 lacks or does differently.
bit = require("web.bit")
package.loaded.bit = bit

local select, type, tostring, unpack = select, type, tostring, unpack

-- %s takes anything, not only strings.
local format = string.format
function string.format(f, ...)
  local n = select("#", ...)
  if n == 0 or type(f) ~= "string" then return format(f, ...) end
  local args, i, changed = { ... }, 0, false
  for kind in f:gsub("%%%%", ""):gmatch("%%[-+ #0]*%d*%.?%d*(%a)") do
    i = i + 1
    if kind == "s" and i <= n and type(args[i]) ~= "string" then args[i], changed = tostring(args[i]), true end
  end
  if changed then return format(f, unpack(args, 1, n)) end
  return format(f, ...)
end

local rep = string.rep
function string.rep(s, n, sep)
  if not sep or sep == "" or n < 2 then return rep(s, n) end
  return rep(s .. sep, n - 1) .. s
end

local log = math.log
function math.log(x, base) return base and log(x) / log(base) or log(x) end

local load51 = load
function load(chunk, name, _, env)
  local f, err
  if type(chunk) == "string" then f, err = loadstring(chunk, name or chunk) else f, err = load51(chunk, name) end
  if f and env then setfenv(f, env) end
  return f, err
end

-- LuaJIT can yield from inside a pcall, which the importer and scripts rely on. Here, a pcall
-- made inside a coroutine runs its function in a coroutine of its own and passes yields along.
-- `owner` keeps coroutine.running() answering with the one the game made.
local create, resume, yield, status, running = coroutine.create, coroutine.resume, coroutine.yield, coroutine.status, coroutine.running
local owner = setmetatable({}, { __mode = "kv" })
local pcall51, xpcall51 = pcall, xpcall
-- LÖVE runs the whole game in one coroutine, which only ever yields between frames.
local main = running()
function coroutine.running()
  local co = running()
  while co and owner[co] do co = owner[co] end
  return co
end

local function finish(co, handler, ok, ...)
  if ok and status(co) == "suspended" then return finish(co, handler, resume(co, yield(...))) end
  if not ok and handler then return false, handler((...), co) end
  return ok, ...
end
local function guarded(handler, f, ...)
  -- A coroutine can only start with a Lua function, and f may be C, or a table that can be called.
  local lua, co = pcall51(create, f)
  if not lua then co = create(function(...) return f(...) end) end
  owner[co] = running()
  return finish(co, handler, resume(co, ...))
end
function pcall(f, ...)
  if running() == main then return pcall51(f, ...) end
  return guarded(nil, f, ...)
end
function xpcall(f, handler, ...)
  if running() ~= main then return guarded(handler, f, ...) end
  local n = select("#", ...)
  if n == 0 then return xpcall51(f, handler) end
  local args = { ... }
  return xpcall51(function() return f(unpack(args, 1, n)) end, handler)
end
