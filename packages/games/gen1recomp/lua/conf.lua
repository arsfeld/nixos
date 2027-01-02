-- Runs before everything else: makes LÖVE in a browser (love.js: Lua 5.1, no LuaJIT, no threads)
-- look enough like the desktop for the game to run unchanged, then hands over to its own conf.lua.
require("web.compat")
require("web.guard").files(love.filesystem)

-- The page writes this file: { game settings the desktop takes from the environment }.
local env = {}
local chunk = loadfile("/web-env.lua")
if chunk then env = chunk() end
local getenv = os.getenv
os.getenv = function(name) return env[name] or getenv(name) end

-- A browser already waits for the screen between frames; sleeping here would only burn time.
love.timer = love.timer or require("love.timer")
love.timer.sleep = function() end

-- love.js has the thread module but starting one ends the program. Without it the game does the
-- same work on the main thread, a slice at a time.
require("love.thread").newThread = nil

-- Errors have to reach the page, which shows them.
function web_tell(what, text) print("@web " .. what .. " " .. tostring(text or ""):gsub("\n", "\\n")) end

local theirs = assert(love.filesystem.load("conf_game.lua"))
theirs()
local conf = love.conf
function love.conf(t)
  conf(t)
  t.window.width = tonumber(env.WEB_WIDTH) or 1024
  t.window.height = tonumber(env.WEB_HEIGHT) or 768
  t.window.minwidth, t.window.minheight = 1, 1
  -- Retina web canvases: LÖVE's window is sized in CSS units and draws at devicePixelRatio.
  t.window.resizable, t.window.highdpi = true, true
  t.modules.sensor = nil
end
