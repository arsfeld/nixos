-- In love.js an error raised inside LÖVE's own C++ code cannot be caught, and leaves the program
-- broken. The game often tries something to see whether it works (a file that may not be there, a
-- shader this graphics chip may refuse), so those are checked before LÖVE is asked.
local guard = {}
local registry = debug.getregistry()

local function missing(name) return "Could not open file " .. tostring(name) .. ". Does not exist." end

-- Runs before the game's conf.lua.
function guard.files(fs)
  local getInfo, read, load, lines, newFile, newFileData, real =
    fs.getInfo, fs.read, fs.load, fs.lines, fs.newFile, fs.newFileData, fs.getRealDirectory
  local function there(name) return getInfo(name, "file") ~= nil end

  function fs.read(a, b, c)
    local container = (a == "string" or a == "data") and type(b) == "string"
    local name = container and b or a
    if type(name) == "string" and not there(name) then return nil, missing(name) end
    if container then return read(a, b, c) end
    if b then return read(a, b) end
    return read(a)
  end
  function fs.load(name, ...)
    if not there(name) then return nil, missing(name) end
    return load(name, ...)
  end
  function fs.lines(name)
    if not there(name) then error(missing(name), 2) end
    return lines(name)
  end
  function fs.getRealDirectory(name)
    if not getInfo(name) then return nil, "File does not exist on disk." end
    return real(name)
  end
  function fs.newFileData(a, b, ...)
    if b ~= nil then return newFileData(a, b, ...) end
    if type(a) == "string" and not there(a) then return nil, missing(a) end
    return newFileData(a)
  end

  -- Writing goes around LÖVE, straight to its save directory.
  local function put(mode)
    return function(name, data, size)
      if type(data) ~= "string" then data = data:getString() end
      if size then data = data:sub(1, size) end
      local file, err = io.open(fs.getSaveDirectory() .. "/" .. name, mode)
      if not file then return nil, err end
      file:write(data)
      file:close()
      return true
    end
  end
  fs.write, fs.append = put("wb"), put("ab")

  local open = registry.File and registry.File.open
  if open then
    registry.File.open = function(file, mode)
      local name = file:getFilename()
      if mode == "r" then
        if not there(name) then return false, missing(name) end
      elseif mode ~= "c" then
        local test, err = io.open(fs.getSaveDirectory() .. "/" .. name, "ab")
        if not test then return false, err end
        test:close()
      end
      return open(file, mode)
    end
  end
  function fs.newFile(name, mode)
    local file = newFile(name)
    if not mode then return file end
    local ok, err = file:open(mode)
    if not ok then return nil, err end
    return file
  end
end

-- Runs once the rest of LÖVE is loaded, before the game is.
function guard.modules()
  -- Web reports the whole window as safe area; the page passes CSS env() insets so the touch
  -- overlay clears the status bar / Dynamic Island and home indicator.
  local function inset(name)
    local n = tonumber(os.getenv(name))
    return n and n > 0 and math.floor(n) or 0
  end
  local safeLeft, safeTop = inset("SAFE_LEFT"), inset("SAFE_TOP")
  local safeRight, safeBottom = inset("SAFE_RIGHT"), inset("SAFE_BOTTOM")
  if love.window and love.graphics and safeLeft + safeTop + safeRight + safeBottom > 0 then
    love.window.getSafeArea = function()
      local ww, wh = love.graphics.getDimensions()
      return safeLeft, safeTop,
        math.max(1, ww - safeLeft - safeRight), math.max(1, wh - safeTop - safeBottom)
    end
  end
  local there = function(name) return love.filesystem.getInfo(name, "file") ~= nil end
  local function named(module, ...)
    for _, name in ipairs({ ... }) do
      local f = module and module[name]
      if f then
        module[name] = function(what, ...)
          if type(what) == "string" and not there(what) then error(missing(what), 2) end
          return f(what, ...)
        end
      end
    end
  end
  named(love.image, "newImageData", "newCompressedData")
  named(love.graphics, "newImage", "newFont", "newImageFont")
  named(love.audio, "newSource")
  named(love.sound, "newDecoder", "newSoundData")

  -- An error before the game has its own way to show one.
  local onerror = love.errorhandler
  function love.errorhandler(msg)
    web_tell("error", tostring(msg) .. "\n" .. debug.traceback())
    return onerror and onerror(msg)
  end

  local decompress = love.data.decompress
  function love.data.decompress(container, format, data, ...)
    if type(format) == "string" then
      local raw = type(data) == "string" and data or data:getString()
      -- zlib and gzip say what they are in their first two bytes; lz4 (only mods use it) does not.
      local a, b = raw:byte(1, 2)
      local good = format == "deflate" or format == "zlib" and b and a % 16 == 8 and (a * 256 + b) % 31 == 0
        or format == "gzip" and a == 31 and b == 139
      if not good then error("Could not decompress " .. format .. "-formatted data.", 2) end
    end
    return decompress(container, format, data, ...)
  end

  local newShader = love.graphics.newShader
  function love.graphics.newShader(...)
    local ok, err = love.graphics.validateShader(true, ...)
    if not ok then error(err, 2) end
    return newShader(...)
  end
end

return guard
