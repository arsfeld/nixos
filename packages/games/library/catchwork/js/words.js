// The names of things: rooms, sixty old quilt patterns, and the cats.
globalThis.HOUSE = {
  ROOMS: [
    { name: 'Sunroom', about: 'One cat for every row, column and patch.', on: '#2e1a0c', tone: '#c98f4f' },
    { name: 'Kitchen', about: 'There are mice, and they know where the cats are.', on: '#17302c', tone: '#5f9a93', meet: 'mouse' },
    { name: 'Sewing room', about: 'Loose yarn counts the cats around it.', on: '#fff6e6', tone: '#3f6b55', meet: 'yarn' },
    { name: 'Library', about: 'Nothing new, but the quilts are bigger.', on: '#fff0dd', tone: '#6f3821' },
    { name: 'Guest room', about: 'Two cats to every row, column and patch.', on: '#14263a', tone: '#7fa6c4', meet: 'two' },
    { name: 'Attic', about: 'Mice, yarn and very large quilts, after dark.', on: '#fff0dd', tone: '#41456e' },
  ],
  NAMES: [
    'Nine Patch', 'Shoofly', 'Churn Dash', 'Friendship Star', 'Puss in the Corner', 'Pinwheel', 'Bow Tie', 'Broken Dishes', 'Sawtooth Star', 'Rail Fence',
    'Flying Geese', 'Hole in the Barn Door', 'Cake Stand', 'Corn and Beans', 'Honeycomb', 'Broken Window', 'Hen and Chickens', 'Old Maid’s Puzzle', 'Crazy Ann', 'Jacob’s Ladder',
    'Spools', 'Needle and Thread', 'Card Trick', 'Dutchman’s Puzzle', 'Windmill', 'Monkey Wrench', 'Anvil', 'Buzzard’s Roost', 'Twist and Turn', 'Pine Tree',
    'Log Cabin', 'Courthouse Steps', 'Bear Paw', 'Ohio Star', 'Evening Star', 'Storm at Sea', 'Drunkard’s Path', 'Delectable Mountains', 'Goose Tracks', 'Lost Ships',
    'Double Wedding Ring', 'Steps to the Altar', 'Two by Two', 'Whig Rose', 'Double Pinwheel', 'Lovers’ Knot', 'Mariner’s Compass', 'Kansas Troubles', 'Rocky Road', 'Tumbling Blocks',
    'Ocean Waves', 'Robbing Peter to Pay Paul', 'Wild Goose Chase', 'Carpenter’s Wheel', 'Crown of Thorns', 'Lone Star', 'Queen Charlotte’s Crown', 'Winding Ways', 'Feathered Star', 'Grandmother’s Dream',
  ],
  // When each moves in, in quilts finished, and what there is to know about them.
  CATS: [
    ['marmalade', 'Marmalade', 0, 'Was here first and mentions it often.'], ['domino', 'Domino', 0, 'Dressed for dinner at all hours.'], ['mochi', 'Mochi', 0, 'Soft, round, and mostly asleep.'],
    ['juniper', 'Juniper', 0, 'Checks every room before choosing one.'], ['suki', 'Suki', 0, 'Has opinions. Will share them at five in the morning.'], ['pepper', 'Pepper', 0, 'Only visible when the eyes are open.'],
    ['clementine', 'Clementine', 1, 'Falls over sideways to be admired.'], ['fig', 'Fig', 3, 'Two cats’ worth of colours in one cat.'], ['biscuit', 'Biscuit', 5, 'Kneads the quilt for ten minutes, then leaves.'],
    ['button', 'Button', 8, 'Sleeps in the sewing box if you let it.'], ['wren', 'Wren', 11, 'Talks to birds through the window.'], ['ash', 'Ash', 15, 'Follows the warm spot across the floor.'],
    ['saffron', 'Saffron', 20, 'No two patches alike, much like the quilts.'], ['nutmeg', 'Nutmeg', 25, 'Smells faintly of toast.'], ['pickle', 'Pickle', 31, 'Has never once been in trouble and not deserved it.'],
    ['moth', 'Moth', 38, 'So quiet you will sit on this one.'], ['maple', 'Maple', 46, 'Turns redder every autumn.'], ['dumpling', 'Dumpling', 55, 'Needs a whole square. Would like two.'],
    ['truffle', 'Truffle', 65, 'White socks, never clean.'], ['pudding', 'Pudding', 80, 'Arrived last and took the best cushion.'],
  ].map(([id, name, at, about]) => ({ id, name, at, about })),
  DAYS: ['A gentle one', 'A middling one', 'Mice about', 'Loose yarn', 'A big one', 'Mice and yarn', 'Two of everything'],
  SCRAPS: [['Small', 'Six by six'], ['Medium', 'Eight by eight'], ['Large', 'Nine or ten across'], ['Double', 'Two cats to everything']],
};
