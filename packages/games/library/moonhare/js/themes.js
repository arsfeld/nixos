// The look and the planting of each world. Colours are hex. `ground` and the rest are
// [main, second, spots]; flora is [model, how many on 100 square units, smallest, largest, room it
// needs, { tiny: only a tuft, solid: how wide to bump into }].
export const THEMES = {
  meadow: {
    sky: { top: 0x3f8fd0, mid: 0x8fd0e4, low: 0xffe3b0, sun: [.5, .62, .6], sunC: 0xffe9b0, cloud: 0xffffff, clouds: .62, stars: .12, moons: [[-.7, .25, .6, .16, 0xf2c9a0, 0xc98a86, 1], [.9, -.15, -.35, .1, 0xb7dcc0, 0x6fa8a0, 0], [.2, .5, -.8, .07, 0xffe0c8, 0xd89a90, 0]] },
    light: { sun: [1.62, 1.42, 1.08], sky: [.66, .84, .98], low: [.36, .36, .5], rim: [.62, .74, .7], fog: 0xa6d8e6, fogK: .0062 },
    ground: [0x6cba4a, 0x93d158, 0xc8e074], stone: [0x9a8f9c, 0xb9adb0, 0x78b04e], plank: [0xc98d55, 0xe0ab70], panel: [0xd9a050, 0xc88a40, 0xffe0a0], trim: [0xf0d9a8, 0xd9ac6a, 0x5f9a48],
    flora: [['tuft', 44, .6, 1.3, .1, { tiny: 1, max: 420 }], ['daisy', 7, .7, 1.1, .1, { tiny: 1, max: 60 }], ['poppy', 4, .7, 1.05, .1, { tiny: 1, max: 40 }], ['oak', .55, .7, 1.05, 1.2, { solid: .34, clear: .5 }], ['poplar', .4, .7, 1.1, .8, { solid: .26, clear: .4 }], ['bush', .8, .7, 1.2, .5, { solid: .42, tall: .4 }], ['rock', .5, .6, 1.2, .6, { solid: .5, tall: .3 }]],
    spike: 'urchin', song: 'meadow',
  },
  shoals: {
    sky: { top: 0x1f6fb8, mid: 0x4fc4cf, low: 0xffd9c0, sun: [-.45, .5, .7], sunC: 0xfff0c8, cloud: 0xfff4ee, clouds: .5, stars: .1, moons: [[.75, .3, .5, .2, 0xff9f92, 0xb85a86, 1], [-.85, .05, -.4, .09, 0xbfeee0, 0x4fa0b0, 0]] },
    light: { sun: [1.66, 1.46, 1.15], sky: [.6, .86, .95], low: [.34, .38, .56], rim: [.6, .85, .85], fog: 0x8fdbe0, fogK: .006 },
    ground: [0xf3dfae, 0xf9ecc8, 0xe2bf86], stone: [0xe39a86, 0xf5bfa2, 0xffe2c8], plank: [0xb98a62, 0xd8ad80], panel: [0xe8f4f0, 0xbfe0e0, 0xff8f7a], trim: [0xfff3e0, 0xf7cdb0, 0xff7f6a], water: [0x1f9fc0, 0x5fd6d8, 0xe8ffff],
    flora: [['starfish', 2.4, .6, 1, .2, { tiny: 1, max: 26 }], ['shell', 2.2, .6, 1, .2, { tiny: 1, max: 24 }], ['palm', .6, .75, 1.1, 1, { solid: .2, clear: .5 }], ['coral', 1.1, .7, 1.2, .5, { solid: .32, tall: .6 }], ['fan', 1, .7, 1.2, .5]],
    spike: 'urchin', song: 'shoals',
  },
  cogs: {
    sky: { top: 0x3b3a6e, mid: 0xc9785a, low: 0xffd08a, sun: [.7, .35, .5], sunC: 0xffdca0, cloud: 0xe8a080, clouds: .7, stars: .25, moons: [[-.6, .35, .65, .17, 0xe0a860, 0x8a5a4a, 2], [.5, -.2, -.8, .1, 0xb0b8d0, 0x6a6a90, 0]] },
    light: { sun: [1.7, 1.34, .92], sky: [.78, .68, .74], low: [.38, .28, .44], rim: [.95, .68, .45], fog: 0xe0a27c, fogK: .0062 },
    ground: [0xc98a4a, 0xdfa55c, 0xf3cd86], stone: [0x6d6580, 0x8a829c, 0xb9a98c], plank: [0x8a5a40, 0xa8744e], panel: [0xc98a42, 0xe0a654, 0xffe2a0], trim: [0xa9b6c6, 0x8294a8, 0xe0a040], alt: 'panel',
    flora: [['lamp', .55, .85, 1.1, .6, { solid: .16, tall: 2 }], ['pipes', .6, .7, 1.1, .8, { solid: .55 }], ['boiler', .3, .7, 1, 1.1, { solid: .72, tall: 1.6, clear: .4 }], ['spring', .5, .6, .9, .6, { solid: .36 }], ['clock', .25, .8, 1, .8, { solid: .45, tall: 2.4 }]],
    spike: 'urchin', song: 'cogs',
  },
  ember: {
    sky: { top: 0x1c1636, mid: 0x7a2a4a, low: 0xff8a4a, sun: [-.6, .28, .65], sunC: 0xffb070, cloud: 0xa04a50, clouds: .75, stars: .5, moons: [[.7, .4, .45, .18, 0xff8a4a, 0x8a2a3a, 0], [-.4, .15, -.85, .08, 0xd0a0a8, 0x704058, 1]] },
    light: { sun: [1.6, 1.12, .8], sky: [.7, .5, .66], low: [.52, .26, .3], rim: [1.1, .52, .3], fog: 0xa8455a, fogK: .0058 },
    ground: [0x5c4258, 0x74546a, 0xa0707a], stone: [0x4a3850, 0x66506a, 0xc86a4a], plank: [0x6a4a4a, 0x86605a], panel: [0x8a6a7a, 0xa88494, 0xffb070], trim: [0xc8a49a, 0x94706e, 0xff8a3a], lava: [0xff7a1e, 0x5a2430, 0xffd24a],
    flora: [['firelily', 6, .7, 1.1, .1, { tiny: 1, max: 50 }], ['spike', .7, .6, 1.1, .8, { solid: .55 }], ['charred', .6, .7, 1.1, .8, { solid: .24, tall: 1.6 }], ['vent', .4, .7, 1, .8, { solid: .6, tall: .5 }], ['ribs', .16, .8, 1.2, 1.3, { solid: .3 }]],
    spike: 'urchin', song: 'ember',
  },
  frost: {
    sky: { top: 0x14244e, mid: 0x3f7fae, low: 0xd8c8f0, sun: [.3, .45, -.75], sunC: 0xe8f4ff, cloud: 0xbfe0f0, clouds: .45, stars: .6, aurora: 1, moons: [[-.65, .3, .6, .17, 0xe8f0ff, 0x8aa0d0, 1], [.85, .1, .4, .07, 0xc8b0e8, 0x7a6ab0, 0]] },
    light: { sun: [1.36, 1.36, 1.46], sky: [.62, .76, 1.02], low: [.38, .36, .66], rim: [.7, .85, 1.1], fog: 0x86aede, fogK: .006 },
    ground: [0xe6f0fa, 0xf8fcff, 0xbfd8f0], stone: [0x6f86b0, 0x93aad0, 0xf0f8ff], plank: [0x8a6a6a, 0xa8847e], panel: [0x9ab0d0, 0xb8cce4, 0xffe2a0], trim: [0xf6dce2, 0xd890a8, 0xffffff], ice: [0x6cb8e4, 0xa0dcf4, 0xf0fcff],
    flora: [['snowbell', 5, .8, 1.2, .1, { tiny: 1, max: 44 }], ['pine', .8, .7, 1.2, 1, { solid: .3, clear: .4 }], ['shard', .7, .6, 1.1, .7, { solid: .4 }], ['drift', .8, .7, 1.3, .6]],
    spike: 'shard', song: 'frost',
  },
  nest: {
    sky: { top: 0x120c2c, mid: 0x3a2468, low: 0x9a5aa8, sun: [.55, .5, .5], sunC: 0xe8d8ff, cloud: 0x6a4a9a, clouds: .7, stars: .9, moons: [[-.5, .42, .7, .26, 0xfff0d8, 0xb09ac0, 0], [.8, -.1, -.5, .08, 0x8a7ad0, 0x4a3a80, 1]] },
    light: { sun: [1.34, 1.26, 1.5], sky: [.56, .54, .92], low: [.34, .24, .52], rim: [.72, .56, 1.1], fog: 0x50387e, fogK: .0055 },
    ground: [0x4f4478, 0x6a5a98, 0x8a78b8], stone: [0x453a62, 0x62548a, 0x9a84c8], plank: [0x6a4a6a, 0x8a6484], panel: [0xb08a3a, 0xd8ae52, 0xfff0b0], trim: [0xc8b8dc, 0x8a74b0, 0xf0c860], weave: [0x5a4468, 0x9a7a8a, 0xd8b0a0],
    flora: [['feather', 2.2, .6, 1.1, .3, { tiny: 1, max: 24 }], ['briar', .7, .7, 1.1, .9, { solid: .6 }], ['trinkets', .4, .7, 1.1, 1, { solid: .75, tall: .2 }], ['perch', .4, .8, 1.1, .8, { solid: .16, tall: 2 }], ['mirror', .25, .8, 1.1, .7, { solid: .3 }]],
    spike: 'urchin', song: 'nest',
  },
};
// Home is the meadow in the evening.
THEMES.home = { ...THEMES.meadow, sky: { top: 0x28407e, mid: 0xd08aa0, low: 0xffd8a0, sun: [-.5, .38, .6], sunC: 0xffe0a8, cloud: 0xffc8b0, clouds: .6, stars: .35, moons: [[.6, .38, .6, .2, 0xfff0d0, 0xd0a8a0, 0], [-.8, .1, -.4, .09, 0xa0c8d8, 0x6080a8, 1]] }, light: { sun: [1.68, 1.32, .98], sky: [.72, .72, .92], low: [.42, .32, .5], rim: [.95, .7, .6], fog: 0xe0a8b0, fogK: .005 }, ground: [0x6fae52, 0x95c65e, 0xd0d878], song: 'home', flora: THEMES.meadow.flora.map((f) => (f[0] === 'oak' || f[0] === 'poplar' ? [f[0], .35, ...f.slice(2)] : f)) };
