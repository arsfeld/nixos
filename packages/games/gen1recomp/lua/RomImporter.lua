-- Stands in for the project's launcher, which is not free software and is not part of this build.
-- The page is the launcher; this only reads a ROM into the game's private files, tells the page
-- how far it is, and starts the game. Based on the Pokemon Gen 1 Recompilation Project by BOIS
-- CLUB GAMES, LLC (https://github.com/bryanthaboi/gen1recomp).
local CacheContract = require("src.import.CacheContract")
local GameVersion = require("src.core.GameVersion")

local RomImporter = {}
RomImporter.__index = RomImporter

-- The page starts again from its list of games whenever this one ends.
local quit = love.quit
function love.quit(...)
  if quit and quit(...) then return true end
  web_tell("quit")
  return false
end
local onerror = love.errorhandler
function love.errorhandler(msg)
  web_tell("error", tostring(msg) .. "\n" .. debug.traceback())
  return onerror and onerror(msg)
end

-- The first picture that is the game's own.
local importing = false
local draw = love.draw
function love.draw(...)
  draw(...)
  if importing then return end
  love.draw = draw
  web_tell("playing")
end

function RomImporter.isReady(version)
  return CacheContract.isReady(version or "red", require("src.import.CacheFs"))
end

function RomImporter.new(onComplete)
  return setmetatable({ onComplete = onComplete }, RomImporter)
end

function RomImporter:startLaunchRom(path, version, onImported)
  local file = assert(io.open(path, "rb"))
  local rom = file:read("*a")
  file:close()
  os.remove(path)
  local sha1 = love.data.encode("string", "hex", love.data.hash("sha1", rom))
  if GameVersion.forSha1(sha1) ~= version then error("That ROM is not " .. version .. ".") end
  local info, CacheFs = GameVersion.info(version), require("src.import.CacheFs")
  importing = true
  self.worker = coroutine.create(function()
    CacheFs.prefix = info.cachePrefix
    local Extractor = require(GameVersion.generation(version) == 2
      and "src.import.RomExtractorGen2" or "src.import.RomExtractor")
    local manifest = require("src.import.RomManifest").decode(version)
    Extractor.new(rom, manifest, function(done, total, stage)
      self.progress, self.stage = done / total, stage
      coroutine.yield()
    end, sha1, version):run()
    CacheFs.prefix = ""
    rom = nil
    assert(CacheContract.publish(version, CacheFs, sha1))
    web_tell("imported", version)
    return true
  end)
  self.onImported = function() return onImported(version) end
end

function RomImporter:update()
  if not self.worker then
    -- Nothing to import: the game asked for the launcher.
    if not self.told then self.told = true; web_tell("quit") end
    return
  end
  local stop = love.timer.getTime() + 0.05
  repeat
    local ok, done = coroutine.resume(self.worker)
    if not ok then error(debug.traceback(self.worker, done), 0) end
    if done == true then
      self.worker, importing = nil, false
      return self.onImported()
    end
  until love.timer.getTime() >= stop
  web_tell("progress", ("%.3f %s"):format(self.progress or 0, self.stage or ""))
end

-- main.lua hands the launcher every input event; none of them mean anything here.
for _, name in ipairs({ "draw", "focus", "filedropped", "keypressed", "textinput", "wheelmoved",
  "mousepressed", "mousereleased", "mousemoved", "touchpressed", "touchmoved", "touchreleased",
  "gamepadpressed", "gamepadreleased", "gamepadaxis", "joystickpressed", "joystickreleased",
  "joystickaxis", "joystickhat", "ignoreReturningPointer", "resumeAfterOverlay" }) do
  RomImporter[name] = function() end
end

return RomImporter
