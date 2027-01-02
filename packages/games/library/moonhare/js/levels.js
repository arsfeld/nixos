// Every world and level, in the order they are met. A save names levels by `id`: never change one.
import { Build } from './build.js';
import meadow from './levels/meadow.js';
import shoals from './levels/shoals.js';
import cogs from './levels/cogs.js';
import ember from './levels/ember.js';
import frost from './levels/frost.js';
import nest from './levels/nest.js';
import home from './levels/home.js';
import { PARS } from './levels/pars.js';
// need: how many bells open the way there
export const WORLDS = [
  { id: 'meadow', name: 'The Long Meadow', need: 0, levels: meadow, about: 'Soft ground and windmills' },
  { id: 'shoals', name: 'Lantern Shoals', need: 4, levels: shoals, about: 'Warm water, and what lives in it' },
  { id: 'cogs', name: 'The Great Clock', need: 10, levels: cogs, about: 'Everything here keeps time' },
  { id: 'ember', name: 'Ember Reach', need: 18, levels: ember, about: 'Mind your feet' },
  { id: 'frost', name: 'The Hush', need: 27, levels: frost, about: 'Ice, and a great deal of quiet' },
  { id: 'nest', name: 'The Thieving Nest', need: 36, levels: nest, about: 'Where the bells went' },
];
export const LEVELS = WORLDS.flatMap((w) => w.levels.map((l) => Object.assign(l, { world: w.id, par: PARS[l.id] || 120, special: !!(l.trial || l.boss) })));
export const level = (id) => LEVELS.find((l) => l.id === id);
export function make(id, o = {}) { const l = id === 'home' ? home : level(id), w = new Build(l.world); w.id = id; w.level = l; w.opts = o; l.build(w, o); w.finish(); if (l.trial) w.trial = { ...l.trial }; return w; }
