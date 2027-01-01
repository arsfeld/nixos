-- LuaJIT's `bit` in plain Lua: 32-bit operations on signed results, a byte at a time by table.
local floor = math.floor
local AND, XOR = {}, {}
for a = 0, 255 do
  for b = 0, 255 do
    local x, y, bit, both, one = a, b, 1, 0, 0
    while x > 0 or y > 0 do
      local p, q = x % 2, y % 2
      if p + q == 2 then both = both + bit elseif p + q == 1 then one = one + bit end
      x, y, bit = (x - p) / 2, (y - q) / 2, bit * 2
    end
    AND[a * 256 + b], XOR[a * 256 + b] = both, one
  end
end

local function signed(n) return n >= 2147483648 and n - 4294967296 or n end
-- Like LuaJIT, whole numbers are expected and anything else is rounded.
local function word(n)
  n = tonumber(n) or error("number expected", 3)
  if n % 1 ~= 0 then n = floor(n + 0.5) end
  return n % 4294967296
end

local function by(T)
  return function(a, b)
    a, b = word(a), word(b)
    local a0, b0 = a % 256, b % 256
    if a < 256 and b < 256 then return T[a * 256 + b] end
    local n = T[a0 * 256 + b0]
    a, b = (a - a0) / 256, (b - b0) / 256
    a0, b0 = a % 256, b % 256
    n = n + T[a0 * 256 + b0] * 256
    a, b = (a - a0) / 256, (b - b0) / 256
    if a > 0 or b > 0 then
      a0, b0 = a % 256, b % 256
      n = n + T[a0 * 256 + b0] * 65536 + T[(a - a0) / 256 * 256 + (b - b0) / 256] * 16777216
    end
    return signed(n)
  end
end
local band2, bxor2 = by(AND), by(XOR)
local function bor2(a, b) return signed((word(a) + word(b) - band2(a, b)) % 4294967296) end

local function many(f)
  return function(a, b, ...)
    if b == nil then return signed(word(a)) end
    local n = f(a, b)
    for i = 1, select("#", ...) do n = f(n, (select(i, ...))) end
    return n
  end
end

local POW = {}
for i = 0, 32 do POW[i] = 2 ^ i end

local bit = {}
bit.band, bit.bor, bit.bxor = many(band2), many(bor2), many(bxor2)
function bit.tobit(a) return signed(word(a)) end
function bit.bnot(a) return signed(4294967295 - word(a)) end
function bit.lshift(a, n) n = n % 32; return signed(word(a) % POW[32 - n] * POW[n]) end
function bit.rshift(a, n) return signed(floor(word(a) / POW[n % 32])) end
function bit.arshift(a, n) return floor(signed(word(a)) / POW[n % 32]) end
function bit.rol(a, n)
  n = n % 32; a = word(a)
  local low = a % POW[32 - n]
  return signed(low * POW[n] + (a - low) / POW[32 - n])
end
function bit.ror(a, n) return bit.rol(a, -n) end
function bit.bswap(a)
  a = word(a)
  local b0 = a % 256; a = (a - b0) / 256
  local b1 = a % 256; a = (a - b1) / 256
  local b2 = a % 256
  return signed(b0 * 16777216 + b1 * 65536 + b2 * 256 + (a - b2) / 256)
end
function bit.tohex(a, n)
  n = n or 8
  local s = ("%08x"):format(word(a))
  if n < 0 then s, n = s:upper(), -n end
  return s:sub(-math.min(n, 8))
end
return bit
