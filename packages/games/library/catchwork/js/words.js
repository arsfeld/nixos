// The names of things: places, sixty farms, and the windmills.
globalThis.LAND = {
  PLACES: [
    { name: 'Meadow', about: 'One windmill for every row, column and field.', on: '#1f3310', tone: '#a9cf74' },
    { name: 'Hilltop', about: 'Weathervanes point the way to a windmill.', on: '#2c3310', tone: '#ccd486', meet: 'vane' },
    { name: 'Barn Valley', about: 'Every barn counts the windmills around it.', on: '#fff6e6', tone: '#47793a', meet: 'barn' },
    { name: 'Heath', about: 'Nothing new, but the farms are bigger.', on: '#fff0dd', tone: '#7d5a70' },
    { name: 'Seaside', about: 'Two windmills to every row, column and field.', on: '#33270f', tone: '#ecd9a8', meet: 'two' },
    { name: 'Moonlit Moor', about: 'Weathervanes, barns and very large farms, after dark.', on: '#fff0dd', tone: '#2b4550' },
  ],
  NAMES: [
    'Clover Bank', 'Buttercup Farm', 'Daisy Lea', 'Larkfield', 'Primrose End', 'Skylark Acre', 'Foxglove Farm', 'Cowslip Corner', 'Honeysuckle Lane', 'Maytree Farm',
    'Breezy Knoll', 'Kestrel Hill', 'High Barrow', 'Windy Ridge', 'Beacon Farm', 'Swallow Top', 'Three Gates', 'Cloudberry Rise', 'Long View', 'Gale End',
    'Thresher’s Yard', 'Haywain Farm', 'Millstone Dale', 'Barley Bottom', 'Cider Orchard', 'The Old Granary', 'Brook Farm', 'Applecross', 'Harvest Home', 'Tithe Barn',
    'Heather Croft', 'Gorse End', 'Juniper Farm', 'Broomfield', 'Stonechat Farm', 'Curlew Common', 'Adder’s Acre', 'Birch Hollow', 'Bracken Edge', 'Drover’s Rest',
    'Saltmarsh Farm', 'Gull Point', 'Samphire Sands', 'Driftwood Farm', 'Dune End', 'Two Lighthouses', 'Shingle Street', 'Oyster Bank', 'Marram Farm', 'Harbour Lea',
    'Barn Owl Farm', 'Moth Hollow', 'Nightjar End', 'Lantern Farm', 'Moonrise', 'Foxfire Fen', 'Silver Birches', 'Starling Down', 'Midnight Acre', 'Last Light',
  ],
  // When each is built, in farms finished, and what there is to know about them.
  MILLS: [
    ['dorrit', 'Dorrit', 0, 'The first one up, and still the straightest.'], ['bram', 'Bram', 0, 'Has a balcony and never invites anyone.'], ['tilly', 'Tilly', 0, 'Turns in the slightest breeze. Turns indoors, probably.'],
    ['otto', 'Otto', 0, 'The whole house swings round to face the wind.'], ['agnes', 'Agnes', 0, 'Built from the stones that were in the way.'], ['wick', 'Wick', 0, 'Shutters for sails. Rattles before rain.'],
    ['flora', 'Flora', 1, 'Six petals, and bees who should know better.'], ['hamish', 'Hamish', 3, 'Mossy on the north side and proud of it.'], ['pim', 'Pim', 5, 'Small. Grinds just enough for pancakes.'],
    ['greta', 'Greta', 8, 'Paints her balcony every spring.'], ['soot', 'Soot', 11, 'Had a small fire once. Kept the look.'], ['marguerite', 'Marguerite', 15, 'He loves me, he loves me not, and round again.'],
    ['barnaby', 'Barnaby', 20, 'Used to be a barn. Wanted to see further.'], ['saltmarsh', 'Pearl', 25, 'Smells of the sea on a west wind.'], ['clover', 'Clover', 31, 'Three leaves. Still looking for the fourth.'],
    ['rosalind', 'Rosalind', 38, 'Makes only the flour for birthday cakes.'], ['wester', 'Wester', 46, 'Knows tomorrow’s weather and won’t say.'], ['moonraker', 'Moonraker', 55, 'Works nights.'],
    ['patch', 'Patch', 65, 'Mended so often that nothing matches.'], ['queen', 'Wilhelmina', 80, 'Built last, and gilded to make the point.'],
  ].map(([id, name, at, about]) => ({ id, name, at, about })),
  DAYS: ['A gentle one', 'A middling one', 'Weathervanes', 'Barns', 'A big one', 'Vanes and barns', 'Two of everything'],
  SCRAPS: [['Small', 'Six by six'], ['Medium', 'Eight by eight'], ['Large', 'Nine or ten across'], ['Double', 'Two windmills to everything']],
};
