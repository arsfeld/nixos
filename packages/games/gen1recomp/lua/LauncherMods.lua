-- The launcher's mod manager is not in this build, so there are no mods to list.
local none = function() return {} end
return setmetatable({ translationStrings = function() end, list = none, modOptions = none },
  { __index = function(_, name) return function() return nil, name .. " is not in the browser version" end end })
