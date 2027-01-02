// The Belfry: where she lives, and where the six skies can be reached from. What is said and what
// stands here depends on `o`: open (worlds that can be gone to), bells, beaten (worlds whose thief
// has been seen off), ended.
import { WORLDS } from '../levels.js';
const SAY = [
  ['There you are. Six bells in the Carillon, and not one left on its hook.', 'Without them the little worlds forget where to go round. The Long Meadow is drifting already.', 'Go by the ring with the windmill light in it. I would come, but my knees are a hundred and four.'],
  ['You hear that? One voice back. The sea has started keeping time again.', 'It was Pica, the magpie. I knew her when she was an egg. Mind how you go.'],
  ['Two. I had forgotten how they sound against one another.', 'The Great Clock next, I should think. Take something to eat.'],
  ['Three! I wound my watch this morning and it simply went.', 'Ember Reach is a hot walk. Do not stand still on it.'],
  ['Four. Did you know you hum when you come home? You are in tune, too.', 'The Hush will be cold. Somebody in there does not care for noise.'],
  ['Five of them. There is only one place left to look.', 'When you find her, listen first. Nobody steals a bell because they like the metal.'],
  ['Six. All six, and all in step. Hark at them.', 'You are the bell keeper now. I only dust.'],
];
const PICA = ['They were so loud when they were happy, and nobody ever asked me to come and hear them.', 'Your hedgehog says I may ring the small one on Thursdays. I have been practising.'];
export const DOORS = [205, 155, 262, 98, 318, 42];
export default {
  id: 'home', world: 'home', name: 'The Belfry', build(w, o = {}) {
    const A = w.ball([0, 0, 0], 12, { flora: .75, hills: [[[-20, 60], 30, 1.3], [[-30, 250], 32, 1.5]] }), open = o.open || ['meadow'], n = (o.beaten || []).length;
    w.start(A.at([34, 180])); const top = A.at([90, 0], { yaw: 180 }); w.prop('belfry', top, { r: 2.1, h: 5, fade: 0 }); w.keep.push([top.p, 4]); const hung = o.intro ? 6 : n; for (let i = 0; i < hung; i++) { const a = i / 6 * 6.283, t = w.put('hung', A.at([90, 0], { into: [Math.sin(a) * 1.05, 6.05, Math.cos(a) * 1.05] }), { ph: i * 1.3 }); t.s = null; }
    WORLDS.forEach((q, i) => w.put('door', A.at([DOORS[i] > 140 && DOORS[i] < 220 ? 46 : 40, DOORS[i]], { yaw: 0 }), { world: q.id, name: q.name, open: open.includes(q.id), need: null, fresh: o.fresh === q.id }));
    if (o.intro !== 1) w.npc('quill', A.at([58, 180], { yaw: 180 }), SAY[Math.min(6, n)], { name: 'Quill' }); if (n > 0) w.npc('snail', A.at([16, 150], { yaw: 180 }), ['The post goes everywhere the bells can be heard. My round is getting longer again. Good.'], { name: 'Pom' }); if (n > 2) w.npc('mole', A.at([22, 218], { yaw: 180 }), ['I fixed your gatepost. It was perfectly all right, but now it is fixed.'], { name: 'Delver' }); if (o.ended || o.intro) w.npc('pica', A.at([52, 120], { yaw: 180 }), PICA, { name: 'Pica', scale: .62, r: 3.6 });
    w.prop('burrow', A.at([8, 120], { yaw: 180 }), { r: 1.7, h: 1.6 }); w.prop('windmill', A.at([6, 245], { yaw: 180 }), { r: .9, h: 3 }); w.prop('sign', A.at([26, 196], { yaw: 180 })); w.prop('sunflower', A.at([12, 104])); w.prop('sunflower', A.at([4, 108], { yaw: 40 })); w.hint(A.at([27, 180]), 'Walk into a ring of light to leave for its world.', { once: 1 });
    w.drum(A.at([-8, 180]), 22); const M = w.ball([0, -4, -23], 3.2); w.prop('oak', M.at([80, 0]), { r: .34, scale: .8 }); w.crate(M.at([10, 90]), 5); w.crate(M.at([10, -90]), 5); w.hoop(M.at([-50, 0]), 1, 6); w.drum(M.at([10, 180]), 20, {}); w.line(A, [[30, 170], [-20, 150], [-60, 180]], 5); w.hoop(A.at([-60, 0]), 1.6, 9); w.crate(A.at([-40, 130]), 3); w.crate(A.at([-36, 138]), 3); w.boulder && 0;
    w.way.length = 0;
  },
};
