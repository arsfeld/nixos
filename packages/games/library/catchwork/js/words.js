// The names of things: six skies, sixty constellations, and the stars.
globalThis.SKY = {
  PLACES: [
    { name: 'First Light', about: 'One star for every row, column and region.', tone: '#152153' },
    { name: 'Comet Season', about: 'Each comet flies towards a star.', tone: '#0f2350' },
    { name: 'Moonlit Woods', about: 'Every moon counts the stars around it.', tone: '#1c2157' },
    { name: 'Red Desert', about: 'Nothing new, but the skies are bigger.', tone: '#241a4e' },
    { name: 'Twin Seas', about: 'Two stars to every row, column and region.', tone: '#0f2a57' },
    { name: 'Northern Lights', about: 'Comets, moons and the largest skies of all.', tone: '#0b1d42' },
  ],
  NAMES: [
    'The Acorn', 'The Kite', 'The Wren', 'The Lantern', 'The Snail', 'The Teacup', 'The Key', 'The Rabbit', 'The Bellflower', 'The Little Boat',
    'The Arrow', 'The Swallow', 'The Fox', 'The Weathercock', 'The Archer', 'The Hare', 'The Falcon', 'The Heron', 'The Long Road', 'The Chariot',
    'The Owl', 'The Fern', 'The Moth', 'The Badger', 'The Hidden Well', 'The Stag', 'The Lantern Bearer', 'The Mushroom Ring', 'The Woodcutter', 'The Sleeping Bear',
    'The Lizard', 'The Water Jar', 'The Camel', 'The Scorpion', 'The Vulture', 'The Caravan', 'The Broken Gate', 'The Rattlesnake', 'The Coyote', 'The Lost City',
    'The Two Swans', 'The Anchor', 'The Seahorse', 'The Lighthouse', 'The Dolphins', 'The Oars', 'The Mermaid', 'The Great Ship', 'The Tides', 'The Leviathan',
    'The Snow Goose', 'The Reindeer', 'The Sledge', 'The White Wolf', 'The Ice Bridge', 'The Hunter', 'The Whale', 'The Giant', 'The Crown', 'The Last Lamp',
  ],
  // When each is found, in puzzles finished, and what there is to know about them: all of it true.
  // c the colour of its glow, r how many long rays, s how many short ones between, big how large.
  STARS: [
    ['Polaris', 0, 'The one that stays put while the sky turns round it.', '#ffdf9a', 4, 4, 1], ['Vega', 0, 'Was the north star once, and will be again.', '#a9c8ff', 4, 0, 1], ['Arcturus', 0, 'The brightest star in the northern half of the sky.', '#ffb45e', 6, 0, 1],
    ['Altair', 0, 'Spins so fast that it bulges in the middle.', '#e4ecff', 4, 4, .92], ['Capella', 0, 'Looks like one star. It’s four.', '#ffe27a', 5, 0, 1], ['Spica', 0, 'Two hot blue stars, circling every four days.', '#8fb4ff', 6, 6, .94],
    ['Sirius', 1, 'The brightest star of the night.', '#d6e6ff', 4, 4, 1.12], ['Aldebaran', 3, 'The bull’s eye, and it glows orange.', '#ffb27a', 5, 5, 1], ['Mizar', 5, 'Look closely and it has a companion, Alcor.', '#cfe0ff', 8, 0, .92],
    ['Castor', 8, 'Six stars in a family, holding hands.', '#f2f5ff', 6, 0, .96], ['Pollux', 11, 'Castor’s twin, and the brighter of the two.', '#ffc27a', 6, 6, 1], ['Regulus', 15, 'The little king, at the heart of the lion.', '#a4c0ff', 5, 0, 1.02],
    ['Deneb', 20, 'One of the farthest stars you can see with your own eyes.', '#c4d8ff', 8, 8, 1], ['Bellatrix', 25, 'Her name means the warrior.', '#8dabff', 3, 3, 1.02], ['Algol', 31, 'Dims every three days, as if it winks.', '#ffe9c4', 7, 0, .98],
    ['Mira', 38, 'Fades from sight for months, then comes back.', '#ffb08a', 7, 7, 1], ['Canopus', 46, 'Spacecraft steer by it.', '#fff3cf', 8, 0, 1.1], ['Antares', 55, 'Hundreds of times as wide as the Sun.', '#ff9d6b', 6, 6, 1.14],
    ['Rigel', 65, 'The bright blue foot of Orion.', '#7fa4ff', 4, 8, 1.12], ['Betelgeuse', 80, 'Will explode one day, and be seen in daylight.', '#ffa862', 9, 9, 1.18],
  ].map(([name, at, about, c, r, s, big]) => ({ name, at, about, c, r, s, big })),
  DAYS: ['A gentle one', 'A middling one', 'Comets', 'Moons', 'A big one', 'Comets and moons', 'Two of everything'],
  SCRAPS: [['Small', 'Six by six'], ['Medium', 'Eight by eight'], ['Large', 'Nine or ten across'], ['Double', 'Two stars to everything']],
};
