// The numbers and words of Pokébell: types (elements), moves, the 150 Kanto Pokémon, and what is in the bag.
// No page needed: the tests play battles with it.
export const ELEMENTS = { plain: ['Normal', '#a99a86'], ember: ['Fire', '#e8632c'], tide: ['Water', '#2f86c9'], leaf: ['Grass', '#4f9a3f'], stone: ['Rock', '#93754f'], gale: ['Flying', '#6aa9b8'], spark: ['Electric', '#d9a514'], frost: ['Ice', '#5cb3d9'], gloom: ['Ghost', '#67539c'], chime: ['Psychic', '#d8699b'], bane: ['Poison', '#8a9a2c'] };
// what each type is strong and weak against when it attacks
const CHART = { plain: ['', 'gloom'], ember: ['leaf frost bane', 'ember tide stone'], tide: ['ember stone', 'tide leaf'], leaf: ['tide stone', 'leaf ember gale bane'], stone: ['ember spark bane', 'leaf gale'], gale: ['leaf bane', 'stone spark'], spark: ['tide gale', 'spark leaf stone'], frost: ['leaf gale', 'frost ember tide'], gloom: ['spark plain', 'gloom chime'], chime: ['gloom frost', 'stone chime'], bane: ['leaf chime', 'stone bane gloom'] };
export const STRONG = Object.fromEntries(Object.entries(CHART).map(([k, v]) => [k, v.map((s) => s.split(' ').filter(Boolean))]));
export const match = (el, against) => against.reduce((m, e) => m * (STRONG[el][0].includes(e) ? 1.6 : STRONG[el][1].includes(e) ? .625 : 1), 1);

// A move: name, element, kind (m: body, s: song, x: neither), power, tempo it costs, chance to land, what else it does
// fx: status:chance, +stat/-stat (self/foe) by stages, drain, heal, first, crit, twice, guard
const MOVES = `bump|Tackle|plain|m|40|0|100|
yelp|Growl|plain|s|40|0|100|
swipe|Quick Attack|plain|m|38|0|100|first
headlong|Take Down|plain|m|70|1|95|
ballad|Echoed Voice|plain|s|65|1|100|
stampede|Body Slam|plain|m|95|2|90|
uproar|Uproar|plain|s|95|2|95|
allin|Double-Edge|plain|m|125|3|90|recoil
brace|Defense Curl|plain|x|0|0|100|+guard
showoff|Swords Dance|plain|x|0|1|100|+might +swift
catnap|Recover|plain|x|0|2|100|heal
scowl|Leer|plain|x|0|0|100|-might
singe|Ember|ember|m|42|0|100|scorch:10
sparkler|Incinerate|ember|s|42|0|100|scorch:10
flarekick|Fire Punch|ember|m|70|1|95|scorch:15
embersong|Flame Burst|ember|s|70|1|100|scorch:15
furnace|Flame Wheel|ember|m|98|2|90|scorch:20
wildfire|Flamethrower|ember|s|98|2|92|scorch:20
sunburst|Fire Blast|ember|s|130|3|88|scorch:30
kindling|Sunny Day|ember|x|0|1|100|+might +song
splash|Water Gun|tide|m|42|0|100|
ripple|Bubble|tide|s|42|0|100|
finslap|Aqua Jet|tide|m|70|1|95|
undertow|Bubble Beam|tide|s|68|1|100|-swift:30
breaker|Aqua Tail|tide|m|98|2|92|
floodsong|Surf|tide|s|98|2|95|
maelstrom|Water Spout|tide|s|130|3|88|-swift:50
soak|Aqua Ring|tide|x|0|2|100|heal
leaflash|Vine Whip|leaf|m|42|0|100|
rustle|Absorb|leaf|s|40|0|100|
bramblebash|Razor Leaf|leaf|m|70|1|95|
sapsong|Mega Drain|leaf|s|60|1|100|drain
timber|Wood Hammer|leaf|m|98|2|90|
bloomburst|Petal Dance|leaf|s|98|2|92|-poise:20
oldgrowth|Power Whip|leaf|m|128|3|88|drain
pollen|Sleep Powder|leaf|x|0|1|75|drowse:100
pebble|Rock Throw|stone|m|42|0|100|
grumblestone|Mud-Slap|stone|s|42|0|100|
rockroll|Rollout|stone|m|70|1|95|
echo|Ancient Power|stone|s|68|1|100|
landslide|Rock Slide|stone|m|100|2|90|
quake|Earthquake|stone|s|98|2|95|
mountainfall|Stone Edge|stone|m|130|3|86|
stonewall|Iron Defense|stone|x|0|1|100|+guard +guard
gust|Gust|gale|s|42|0|100|
wingbeat|Wing Attack|gale|m|42|0|100|
swoop|Aerial Ace|gale|m|68|1|100|first
slipstream|Agility|gale|s|68|1|100|+swift:30
skydive|Fly|gale|m|100|2|90|
whirlwind|Twister|gale|s|98|2|92|
tempest|Hurricane|gale|s|130|3|86|
tailwind|Tailwind|gale|x|0|1|100|+swift +swift
zap|Thunder Shock|spark|s|42|0|100|numb:10
jolt|Spark|spark|m|42|0|100|numb:10
coilstrike|Thunder Punch|spark|m|68|1|95|numb:20
crackle|Shock Wave|spark|s|70|1|100|numb:20
thunderclap|Thunderbolt|spark|m|98|2|92|numb:20
arclight|Discharge|spark|s|98|2|94|numb:25
fullcharge|Zap Cannon|spark|s|130|3|86|numb:30
static|Thunder Wave|spark|x|0|1|90|numb:100
nip|Ice Shard|frost|m|42|0|100|chill:15
icynote|Powder Snow|frost|s|42|0|100|chill:15
sleetslash|Ice Punch|frost|m|70|1|95|chill:20
snowsong|Icy Wind|frost|s|70|1|100|chill:20
avalanche|Avalanche|frost|m|100|2|90|chill:20
glacier|Ice Beam|frost|s|98|2|92|chill:30
whiteout|Blizzard|frost|s|130|3|84|chill:50
snowcoat|Mist|frost|x|0|1|100|+guard +guard
lurk|Shadow Sneak|gloom|m|42|0|100|first
murmur|Lick|gloom|s|42|0|100|
nightclaw|Shadow Claw|gloom|m|70|1|100|crit
duskdirge|Confuse Ray|gloom|s|70|1|100|-guard:20
pounceofnight|Night Slash|gloom|m|98|2|94|crit
nocturne|Hypnosis|gloom|s|98|2|95|drowse:15
lastlight|Shadow Ball|gloom|s|130|3|88|
lullaby|Sing|gloom|x|0|1|80|drowse:100
ting|Disarming Voice|chime|s|42|0|100|
clang|Fake Out|chime|m|42|0|100|
chord|Confusion|chime|s|70|1|100|
cymbalcrash|Zen Headbutt|chime|m|70|1|95|
fanfare|Psybeam|chime|s|98|2|95|+song:30
drumroll|Psyshock|chime|m|50|2|95|twice
grandfinale|Psychic|chime|s|130|3|88|
encore|Calm Mind|chime|x|0|1|100|+song +swift
refrain|Soft-Boiled|chime|x|0|2|100|heal
sting|Poison Sting|bane|m|42|0|100|wilt:15
spores|Poison Powder|bane|s|42|0|100|wilt:15
barb|Poison Jab|bane|m|70|1|95|wilt:25
drone|Poison Gas|bane|s|68|1|100|wilt:20
swarm|Pin Missile|bane|m|48|2|95|twice
sourcloud|Sludge|bane|s|98|2|92|wilt:30
venombloom|Sludge Bomb|bane|s|128|3|86|wilt:60
webbing|String Shot|bane|x|0|0|100|-swift -swift
wishbell|Fairy Wind|chime|s|55|0|100|
twinkle|Dazzling Gleam|chime|m|80|1|100|first
duet|Moonblast|chime|s|150|0|100|duet
dawnsong|Morning Sun|ember|s|120|2|100|heal:30
duskfall|Dream Eater|gloom|m|120|2|100|drain
deeppsalm|Hydro Pump|tide|s|120|2|100|-might:50
grandpause|Perish Song|gloom|s|125|2|100|-song:50
eighttones|Psystrike|chime|s|135|2|100|+song:50`;
export const MOVE = {}; for (const l of MOVES.split('\n')) { const [id, name, el, kind, pow, cost, acc, fx] = l.split('|'); MOVE[id] = { id, name, el, kind, pow: +pow, cost: +cost, acc: +acc, fx: (fx || '').split(' ').filter(Boolean) }; }
// what each type learns: [body, song] at rising levels, then its special
const LADDER = { plain: [['bump', 'yelp'], ['headlong', 'ballad'], ['stampede', 'uproar'], ['allin', 'uproar'], 'brace'], ember: [['singe', 'sparkler'], ['flarekick', 'embersong'], ['furnace', 'wildfire'], ['furnace', 'sunburst'], 'kindling'], tide: [['splash', 'ripple'], ['finslap', 'undertow'], ['breaker', 'floodsong'], ['breaker', 'maelstrom'], 'soak'], leaf: [['leaflash', 'rustle'], ['bramblebash', 'sapsong'], ['timber', 'bloomburst'], ['oldgrowth', 'bloomburst'], 'pollen'], stone: [['pebble', 'grumblestone'], ['rockroll', 'echo'], ['landslide', 'quake'], ['mountainfall', 'quake'], 'stonewall'], gale: [['wingbeat', 'gust'], ['swoop', 'slipstream'], ['skydive', 'whirlwind'], ['skydive', 'tempest'], 'tailwind'], spark: [['jolt', 'zap'], ['coilstrike', 'crackle'], ['thunderclap', 'arclight'], ['thunderclap', 'fullcharge'], 'static'], frost: [['nip', 'icynote'], ['sleetslash', 'snowsong'], ['avalanche', 'glacier'], ['avalanche', 'whiteout'], 'snowcoat'], gloom: [['lurk', 'murmur'], ['nightclaw', 'duskdirge'], ['pounceofnight', 'nocturne'], ['pounceofnight', 'lastlight'], 'lullaby'], chime: [['clang', 'ting'], ['cymbalcrash', 'chord'], ['drumroll', 'fanfare'], ['drumroll', 'grandfinale'], 'encore'], bane: [['sting', 'spores'], ['barb', 'drone'], ['swarm', 'sourcloud'], ['swarm', 'venombloom'], 'webbing'] };

// id | name | types | HP attack sp.atk defense speed | grows into @ level | manner | extra moves | its page in the songbook
const KITH = `bulbasaur|Bulbasaur|leaf bane|45 49 65 49 45|ivysaur@16|bold|3:wishbell 16:twinkle|A strange seed was planted on its back at birth. The plant sprouts and grows with this Pokémon.
ivysaur|Ivysaur|leaf bane|60 62 80 63 60|venusaur@32|bold||There is a plant bulb on its back. When it absorbs nutrients, the bulb is said to blossom into a large flower.
venusaur|Venusaur|leaf bane|80 82 100 83 80||calm||After a rainy day, the flower on its back smells stronger. The scent attracts other Pokémon.
charmander|Charmander|ember|39 52 60 43 65|charmeleon@16|curious||The flame on its tail indicates Charmander’s life force. If it is healthy, the flame burns brightly.
charmeleon|Charmeleon|ember|58 64 80 58 80|charizard@36|bold|25:nightclaw|It lashes about with its tail to knock down its foe. It then tears up the fallen opponent with sharp claws.
charizard|Charizard|ember gale|78 84 109 78 100||calm||Its wings can carry this Pokémon close to an altitude of 4,600 feet. It blows out fire at very high temperatures.
squirtle|Squirtle|tide|44 48 50 65 43|wartortle@16|curious||It hides in its shell to protect itself, then strikes back with spouts of water at every opportunity.
wartortle|Wartortle|tide|59 63 65 80 58|blastoise@36|calm||When tapped on its head, this Pokémon will pull it in, but its tail will still stick out a little bit.
blastoise|Blastoise|tide|79 83 85 100 78||calm||It crushes its foe under its heavy body to cause fainting. In a pinch, it will withdraw inside its shell.
caterpie|Caterpie|leaf|45 30 20 35 45|metapod@7|calm||It releases a stench from its red antennae to repel enemies. It grows by molting repeatedly.
metapod|Metapod|leaf|50 20 25 55 30|butterfree@10|bold||A steel-hard shell protects its tender body. The Pokémon quietly endures hardships while awaiting evolution.
butterfree|Butterfree|leaf gale|60 45 90 50 70||calm|20:lullaby|It loves the nectar of flowers and can locate flower patches that have even tiny amounts of pollen.
weedle|Weedle|leaf bane|40 35 20 30 50|kakuna@7|calm||Often found in forests and grasslands. It has a sharp, toxic barb of around two inches on top of its head.
kakuna|Kakuna|leaf bane|45 25 25 50 35|beedrill@10|calm||Almost incapable of moving, this Pokémon can only harden its shell to protect itself when it is in danger.
beedrill|Beedrill|leaf bane|65 90 45 40 75||shy|18:gust|They may appear in a swarm. Beedrill flies at violent speeds, all the while stabbing with the toxic stinger on its rear.
pidgey|Pidgey|plain gale|40 45 35 40 56|pidgeotto@18|curious||It is docile and prefers to avoid conflict. If disturbed, however, it can ferociously strike back.
pidgeotto|Pidgeotto|plain gale|63 60 50 55 71|pidgeot@36|bold||This Pokémon has a sprawling territory and will fiercely peck at any intruder.
pidgeot|Pidgeot|plain gale|83 80 70 75 101||bold||It flies over water as it hunts, skimming along the surface to catch Magikarp and other such prey.
rattata|Rattata|plain|30 56 25 35 72|raticate@20|bold||It’s cautious in the extreme, and its hardy vitality lets it live in any kind of environment.
raticate|Raticate|plain|55 81 50 60 97||bold||It whittles down its constantly growing fangs by gnawing on hard things. It can chew apart cinder block walls.
spearow|Spearow|plain gale|40 60 31 30 70|fearow@20|bold||It flaps its small wings busily to fly. Using its beak, it searches in grass for prey.
fearow|Fearow|plain gale|65 90 61 65 100||bold||It has the stamina to fly all day on its broad wings. It fights by using its sharp beak.
ekans|Ekans|bane|35 60 40 44 55|arbok@22|curious||As it matures, it grows longer. At night, it wraps its long body around tree branches to rest.
arbok|Arbok|bane|60 95 65 69 80||bold||To intimidate foes, it spreads its chest wide and makes eerie sounds by expelling air from its mouth.
pikachu|Pikachu|spark|35 55 50 40 90|raichu@36|bold||It has small electric sacs on both its cheeks. When in a tough spot, this Pokémon discharges electricity.
raichu|Raichu|spark|60 90 90 55 110||bold||When its electricity builds, its muscles are stimulated, and it becomes more aggressive than usual.
sandshrew|Sandshrew|stone|50 75 20 85 40|sandslash@22|shy|12:chord 24:stonewall|No matter how high a place it falls from, this Pokémon can save itself by rolling into a ball and bouncing.
sandslash|Sandslash|stone|75 100 45 110 65||bold||The spikes on its body are made up of its hardened hide. It rolls up and attacks foes with its spikes.
nidoran-f|Nidoran♀|bane|55 47 40 52 41|nidorina@16|curious||While this Pokémon does not prefer to fight, even one drop of the venom it secretes from its barbs can be fatal.
nidorina|Nidorina|bane|70 62 55 67 56|nidoqueen@36|bold||When it senses danger, it raises all the barbs on its body. These barbs grow more slowly than Nidorino’s.
nidoqueen|Nidoqueen|bane stone|90 92 75 87 76||calm|32:drumroll|Its entire body is armored with hard scales. It will protect the young in its burrow with its life.
nidoran-m|Nidoran♂|bane|46 57 40 40 50|nidorino@16|shy||It scans its surroundings by raising its ears out of the grass. Its toxic horn is for protection.
nidorino|Nidorino|bane|61 72 55 57 65|nidoking@36|calm||It has a violent disposition and stabs foes with its horn, which oozes venom upon impact.
nidoking|Nidoking|bane stone|81 102 85 77 85||calm||One swing of its mighty tail can snap a telephone pole as if it were a matchstick.
clefairy|Clefairy|chime|70 45 60 48 35|clefable@36|bold||The moonlight that it stores in the wings on its back apparently gives it the ability to float in midair.
clefable|Clefable|chime|95 70 95 73 60||bold||A timid fairy Pokémon that is rarely seen, it will run and hide the moment it senses people.
vulpix|Vulpix|ember|38 41 50 40 65|ninetales@36|curious||As its body grows larger, its six warm tails become more beautiful, with a more luxurious coat of fur.
ninetales|Ninetales|ember|73 76 81 75 100||bold||It has nine long tails and fur that gleams gold. It is said to live for 1,000 years.
jigglypuff|Jigglypuff|plain chime|115 45 45 20 20|wigglytuff@36|bold||If it inflates to sing a lullaby, it can perform longer and cause sure drowsiness in its audience.
wigglytuff|Wigglytuff|plain chime|140 70 85 45 45||bold|30:cymbalcrash|The rich, fluffy fur that covers its body feels so good that anyone who feels it can’t stop touching it.
zubat|Zubat|bane gale|40 45 30 35 55|golbat@22|curious||Makes its home in gloomy caves. Atrophied eyes have left this Pokémon blind, so it scans its surroundings via sound waves that it emits from its mouth as it flies.
golbat|Golbat|bane gale|75 80 65 70 90||bold||It sinks its sharp fangs into other creatures and slurps up their blood. A closer look at the fangs reveals that they are hollow and akin to straws.
oddish|Oddish|leaf bane|45 50 75 55 30|gloom@21|shy||When it is woken by moonlight, it wanders about. But during the day, it stays still underground.
gloom|Gloom|leaf bane|60 65 85 70 40|vileplume@36|calm||It secretes a sticky, drool-like nectar. Though sweet, it smells too repulsive to get very close.
vileplume|Vileplume|leaf bane|75 80 110 85 50||bold||It fiendishly scatters allergenic pollen from its petals, which are the largest in the world.
paras|Paras|leaf|35 70 45 55 25|parasect@24|curious||Sometimes seen at the foot of trees in humid forests. The mushrooms on its back—called tochukaso—are not present on infant specimens and instead emerge as Paras matures.
parasect|Parasect|leaf|60 95 60 80 30||calm||Mushroom-lacking specimens of this Pokémon lie unmoving in the forest, lending credence to the hypothesis that the large mushroom is in control of Parasect’s actions.
venonat|Venonat|leaf bane|60 55 40 50 45|venomoth@31|shy||Its eyes act as radar, enabling it to be active in darkness. The eyes can also shoot powerful beams.
venomoth|Venomoth|leaf bane|70 65 90 60 90||bold||When it attacks, it flaps its large wings violently to scatter its poisonous powder all around.
diglett|Diglett|stone|10 55 35 25 95|dugtrio@26|shy||Its skin is very thin. If it is exposed to light, its blood heats up, causing it to grow weak.
dugtrio|Dugtrio|stone|35 100 50 50 120||calm|30:fanfare|In battle, it digs through the ground and strikes the unsuspecting foe from an unexpected direction.
meowth|Meowth|plain|40 45 40 35 90|persian@28|bold||It loves things that sparkle. When it sees a shiny object, the gold coin on its head shines, too.
persian|Persian|plain|65 70 65 60 115||bold|29:uproar|It has a vicious temperament. Beware if it raises its tail straight up. This is a signal that it is about to pounce and bite.
psyduck|Psyduck|tide|50 52 65 48 55|golduck@33|curious|10:undertow 20:barb|If its chronic headache peaks, it may exhibit odd powers. It seems unable to recall such an episode.
golduck|Golduck|tide|80 82 95 78 85||calm||It swims gracefully along on the quiet, slow- moving rivers and lakes of which it is so fond.
mankey|Mankey|plain|40 80 35 35 70|primeape@28|bold||It is extremely quick to anger. It could be docile one moment, then thrashing away the next instant.
primeape|Primeape|plain|65 105 60 60 95||bold||Some researchers theorize that Primeape remains angry even when inside a Poké Ball.
growlithe|Growlithe|ember|55 70 70 45 60|arcanine@36|bold||It’s very friendly and faithful to people. It will try to repel enemies by barking and biting.
arcanine|Arcanine|ember|90 110 100 80 95||bold||Its magnificent bark conveys a sense of majesty. Anyone hearing it can’t help but grovel before it.
poliwag|Poliwag|tide|40 50 40 40 90|poliwhirl@25|curious||Its legs are newly grown, and it can’t walk very well. It seems to prefer swimming through the water instead.
poliwhirl|Poliwhirl|tide|65 65 50 65 90|poliwrath@36|calm||Its skin is moist all over its body. The skin on its belly spiral also feels smooth.
poliwrath|Poliwrath|tide plain|90 95 70 95 70||calm|26:refrain|It can use its well-developed arms and legs to run on the surface of the water for a split second.
abra|Abra|chime|25 20 105 15 90|kadabra@16|curious||It sleeps for 18 hours a day. It uses a variety of extrasensory powers even while asleep.
kadabra|Kadabra|chime|40 35 120 30 105|alakazam@36|bold||If it uses its abilities, it emits special alpha waves that cause machines to malfunction.
alakazam|Alakazam|chime|55 50 135 45 120||bold||Its brain cells multiply continually until it dies. As a result, it remembers everything.
machop|Machop|plain|70 80 35 50 35|machoke@28|calm||Its whole body is composed of muscles. Even though it’s the size of a human child, it can hurl 100 grown-ups.
machoke|Machoke|plain|80 100 50 70 45|machamp@36|bold||It can lift a dump truck with one hand. Using that kind of strength, it helps people do heavy jobs.
machamp|Machamp|plain|90 130 65 80 55||calm|32:catnap|It uses its four powerful arms to pin the limbs of its foe, then throws the victim over the horizon.
bellsprout|Bellsprout|leaf bane|50 75 70 35 40|weepinbell@21|shy||Even though its body is extremely skinny, it is blindingly fast when catching its prey.
weepinbell|Weepinbell|leaf bane|65 90 85 50 55|victreebel@36|calm|26:sapsong|It spits out Poison Powder to immobilize the enemy and then finishes it with a spray of acid.
victreebel|Victreebel|leaf bane|80 105 100 65 70||bold||Once taken into Victreebel’s body, even the hardest object will be melted into nothing by the Pokémon’s acid.
tentacool|Tentacool|tide bane|40 40 50 35 70|tentacruel@30|curious||Its eyes are as transparent as crystals. From them, it shoots mysterious beams of light.
tentacruel|Tentacruel|tide bane|80 70 80 65 100||calm||In battle, it extends all 80 of its tentacles to entrap its opponent inside a poisonous net.
geodude|Geodude|stone|40 80 30 100 20|graveler@25|calm||Most people may not notice, but a closer look should reveal that there are many Geodude around.
graveler|Graveler|stone|55 95 45 115 35|golem@36|calm||Moss-covered rocks are Graveler’s favorite food. It consumes over a ton of them a day, crunching loudly while it eats.
golem|Golem|stone|80 120 55 130 45||calm||It deliberately blows itself up, then uses this explosive force to jump from mountain to mountain.
ponyta|Ponyta|ember|50 85 65 55 90|rapidash@40|curious||These Pokémon live in herds out in the grassland. Newborn foals lack their fiery manes, which will develop about an hour after birth.
rapidash|Rapidash|ember|65 100 80 70 105||bold||Fiery mane aglow, Rapidash darts like an arrow across the land. This prodigiously swift creature can traverse the vast region of Hisui in a day and a half.
slowpoke|Slowpoke|tide chime|90 65 40 65 15|slowbro@37|shy||It lazes vacantly near water. If something bites its tail, it won’t even notice for a whole day.
slowbro|Slowbro|tide chime|95 75 100 110 30||calm||An attached Shellder won’t let go because of the tasty flavor that oozes out of Slowbro’s tail.
magnemite|Magnemite|spark stone|25 35 95 70 45|magneton@30|calm||It moves while constantly hovering. It discharges electromagnetic waves and so on from the units at its sides.
magneton|Magneton|spark stone|50 60 120 95 70||bold||They’re formed by several Magnemite linked together. They frequently appear when sunspots flare up.
farfetchd|Farfetch’d|plain gale|52 90 58 55 60||curious||It can’t live without the stalk it holds. That’s why it defends the stalk from attackers with its life.
doduo|Doduo|plain gale|35 85 35 45 75|dodrio@31|calm||Its heads never sleep at the same time—each one takes a turn keeping watch while the other sleeps, switching every hour or so.
dodrio|Dodrio|plain gale|60 110 60 70 110||calm||The strongest head with the thickest neck becomes the leader and gains primary control of the body.
seel|Seel|tide|65 45 45 55 45|dewgong@34|calm||The colder it gets, the better it feels. It joyfully swims around oceans so cold that they are filled with floating ice.
dewgong|Dewgong|tide frost|90 70 70 80 70||calm||It stores thermal energy in its body to fend off the cold. It swims at eight knots even in frigid waters.
grimer|Grimer|bane|80 80 40 50 25|muk@38|shy||When two of these Pokémon’s bodies are combined together, new poisons are created.
muk|Muk|bane|105 105 65 75 50||calm||It’s so stinky! Muk’s body contains toxic elements, and any plant will wilt when it passes by.
shellder|Shellder|tide|30 65 45 100 40|cloyster@36|calm||Clamping on to an opponent reveals its vulnerable parts, so it uses this move only as a last resort.
cloyster|Cloyster|tide frost|50 95 85 180 70||calm||When attacked, it launches its spikes in quick volleys. Its innards have never been seen.
gastly|Gastly|gloom bane|30 35 100 30 80|haunter@25|curious||It’s born from gases. Anyone would faint if engulfed by its gaseous body, which contains poison.
haunter|Haunter|gloom bane|45 50 115 45 95|gengar@36|bold||It licks with its gaseous tongue to steal its victim’s life force. It lurks in darkness, waiting for prey.
gengar|Gengar|gloom bane|60 65 130 60 110||bold||It hides in shadows. It is said that in rooms where Gengar is hiding, the temperature drops by nearly 10 degrees Fahrenheit.
onix|Onix|stone|35 45 30 160 70||calm||It usually lives underground. It searches for food while boring its way through the ground at 50 mph.
drowzee|Drowzee|chime|60 48 43 45 42|hypno@26|shy||When it twitches its nose, it can tell where someone is sleeping and what that person is dreaming about.
hypno|Hypno|chime|85 73 73 70 67||calm||Always holding a pendulum that it swings at a steady rhythm, it causes drowsiness in anyone nearby.
krabby|Krabby|tide|30 105 25 90 50|kingler@28|shy||It lives in burrows dug on sandy beaches. Its pincers fully grow back if they are lost in battle.
kingler|Kingler|tide|55 130 50 115 75||calm||The larger pincer has 10,000-horsepower strength. However, it is so heavy, it is difficult to aim.
voltorb|Voltorb|spark|40 30 55 50 100|electrode@30|shy||It’s usually found in power plants. Easily mistaken for a Poké Ball, it has zapped many people.
electrode|Electrode|spark|60 50 80 70 150||calm||It explodes in response to even minor stimuli. It is feared, with the nickname of the Bomb Ball.
exeggcute|Exeggcute|leaf chime|60 40 60 80 40|exeggutor@36|curious||Using telepathy only fellow Exeggcute can pick up on, they always form a cluster of six.
exeggutor|Exeggutor|leaf chime|95 95 125 85 55||bold||It is said that on rare occasions, one of its heads will drop off and continue on as an Exeggcute.
cubone|Cubone|stone|50 50 40 95 35|marowak@28|shy||When it thinks of its dead mother, it cries. Its crying makes the skull it wears rattle hollowly.
marowak|Marowak|stone|60 80 50 110 45||calm|22:bramblebash|The bones it uses have been in its possession since it was born. It has a ferocious nature.
hitmonlee|Hitmonlee|plain|50 120 35 53 87||curious||It has complete control over the ligaments in its legs, expanding and contracting them to double the reach of its kicks.
hitmonchan|Hitmonchan|plain|50 105 35 79 76||curious|16:chord 24:lullaby|Its fists are masses of muscle. It takes a break every three minutes to steady its breath and mood.
lickitung|Lickitung|plain|90 55 60 75 30||shy|12:ting 18:sapsong 26:crackle|Wields its long tongue deftly, as though it were an arm. The Pokémon’s viscous saliva, once it has been collected and boiled down, yields a strong and highly useful adhesive.
koffing|Koffing|bane|40 65 60 95 35|weezing@35|calm||The poisonous gases it contains are a little bit lighter than air. That’s why it’s always slightly airborne.
weezing|Weezing|bane|65 90 85 120 60||calm||When it inhales poisonous gases from garbage, its body expands, and its insides smell much worse.
rhyhorn|Rhyhorn|stone|80 85 30 95 25|rhydon@42|calm||Once it starts running, it won’t stop—even if it crashes through boulders. This disposition is what’s caused its habitat to expand.
rhydon|Rhydon|stone|105 130 45 120 40||bold||It evolved to walk using only its hind legs, which has allowed it to expand its habitat even onto steep mountains.
chansey|Chansey|plain|250 5 35 5 50||curious||It walks carefully to prevent its egg from breaking. However, it is extremely fast at running away.
tangela|Tangela|leaf|65 55 100 115 60||shy||It is cloaked entirely in blue vines, preventing any glimpse of its true identity. The vines impart a refreshing sensation when chewed—they’re useful as a spice.
kangaskhan|Kangaskhan|plain|105 95 40 80 90||shy||It raises its offspring in its belly pouch. It lets its baby out to play only when it feels safe to do so.
horsea|Horsea|tide|30 40 70 70 60|seadra@32|curious||It maintains balance using its tail, which is wound up like a coil. It may spray ink from its mouth.
seadra|Seadra|tide|55 65 95 95 85||bold|30:fanfare|Its fin tips leak poison. Its fins and bones are highly valued as ingredients in herbal medicine.
goldeen|Goldeen|tide|45 67 35 60 63|seaking@33|calm||It swims at a steady five knots. If it senses danger, it will strike back with its sharp horn.
seaking|Seaking|tide|80 92 65 65 68||bold||To protect its family, it will fight with its drill-sharp horn. It lives in hollowed rocks in streams.
staryu|Staryu|tide|30 45 70 55 85|starmie@36|shy||Even if its body is torn, it can regenerate as long as the glowing central core remains intact.
starmie|Starmie|tide chime|60 75 100 85 115||calm|28:refrain|At the center of its body is a red core that sends mysterious radio signals into the night sky.
mr-mime|Mr. Mime|chime|40 45 100 65 90||bold|14:chord 22:sourcloud|The behavior of this clown-like Pokémon reminds one of pantomime. It creates invisible walls using a force emitted from its fingertips.
scyther|Scyther|leaf gale|70 110 55 80 105||shy||It tears and shreds prey with its wickedly sharp scythes. It very rarely spreads its wings to fly.
jynx|Jynx|frost chime|65 50 115 35 95||shy||Its cries sound like human speech. However, it is impossible to tell what it is trying to say.
electabuzz|Electabuzz|spark|65 83 95 57 105||curious||Research is progressing on storing lightning in Electabuzz so this energy can be used at any time.
magmar|Magmar|ember|65 95 100 57 93||calm||Wavering flames similar to those of the sun appear on the surface of this Pokémon’s body.
pinsir|Pinsir|leaf|65 125 55 100 85||calm||It swings its long pincers wildly to attack. During cold periods, it hides deep in forests.
tauros|Tauros|plain|75 100 40 95 110||calm||They fight each other by locking horns. The herd’s protectors take pride in their battle-scarred horns.
magikarp|Magikarp|tide|20 10 15 55 80|gyarados@20|bold||It is virtually worthless in terms of both power and speed. It is the weakest and most pathetic Pokémon in the world.
gyarados|Gyarados|tide gale|95 125 60 79 81||bold||In ancient literature, there is a record of a Gyarados that razed a village when violence flared.
lapras|Lapras|tide frost|130 85 85 80 60||calm|1:deeppsalm|Able to understand human speech and very intelligent, it loves to swim in the sea with people on its back.
ditto|Ditto|plain|48 48 48 48 48||shy||It can freely recombine its own cellular structure to transform into other life-forms.
eevee|Eevee|plain|55 55 45 50 55|vaporeon@36|calm||Thanks to its unstable genetic makeup, this special Pokémon conceals many different possible evolutions.
vaporeon|Vaporeon|tide|130 65 110 60 65||calm||It has evolved to be suited for an aquatic life. It can become invisible when it melts away into water.
jolteon|Jolteon|spark|65 65 110 60 130||bold||It absorbs negative ions from the atmosphere to spit out 10,000 volts of electricity.
flareon|Flareon|ember|65 130 95 60 65||bold||It has a flame sac inside its body. After inhaling deeply, it blows out flames of nearly 3,000 degrees Fahrenheit.
porygon|Porygon|plain|65 60 85 70 40||curious||Porygon is an artificial Pokémon created using advanced scientific means. It can move freely through cyberspace.
omanyte|Omanyte|stone tide|35 40 90 100 35|omastar@40|bold||It’s a Pokémon that was resurrected from a fossil using modern science. It swam in ancient seas.
omastar|Omastar|stone tide|70 60 115 125 55||bold|28:drumroll|It is thought that this Pokémon became extinct because its spiral shell grew too large.
kabuto|Kabuto|stone tide|30 80 55 90 55|kabutops@40|shy||It is thought to have inhabited beaches 300 million years ago. It is protected by a sturdy shell.
kabutops|Kabutops|stone tide|60 115 65 105 80||calm||It is thought that this Pokémon came onto land because its prey adapted to life on land.
aerodactyl|Aerodactyl|stone gale|80 105 60 65 130||curious||It was regenerated from a pterosaur’s genetic matter that was found in amber. It flies with high- pitched cries.
snorlax|Snorlax|plain|160 110 65 65 30||calm||Its stomach’s digestive juices can dissolve any kind of poison. Eating things off the ground doesn’t bother it at all.
articuno|Articuno|frost gale|90 85 95 100 85||calm|1:duskfall|This legendary bird Pokémon can create blizzards by freezing moisture in the air.
zapdos|Zapdos|spark gale|90 90 125 85 100||calm|1:grandpause|This legendary Pokémon is said to live in thunderclouds. It freely controls lightning bolts.
moltres|Moltres|ember gale|90 100 125 90 90||calm|1:dawnsong|It is one of the legendary bird Pokémon. Its appearance is said to indicate the coming of spring.
dratini|Dratini|gale|41 64 50 45 50|dragonair@30|curious||This Pokémon is full of life energy. It continually sheds its skin and grows steadily larger.
dragonair|Dragonair|gale|61 84 70 65 70|dragonite@55|bold||Its crystalline orbs appear to give this Pokémon the power to freely control the weather.
dragonite|Dragonite|gale|91 134 100 95 80||bold||It is said to make its home somewhere in the sea. It guides wrecked ships to shore.
mewtwo|Mewtwo|chime|106 110 154 90 130||calm|1:eighttones|It was created by a scientist after years of horrific gene-splicing and DNA-engineering experiments.`;
export const GREAT_SET = new Set(["articuno", "lapras", "mewtwo", "moltres", "zapdos"]);
export const SPECIES = [], BY = {}, BEFORE = {};
KITH.split('\n').forEach((l, i) => {
  const [id, name, els, st, evo, manner, extra, text] = l.split('|'), [hp, might, song, guard, swift] = st.split(' ').map(Number), el = els.split(' '), q = might > song + 4 ? 0 : 1, [to, at] = evo.split('@');
  const k = { n: i + 1, id, name, el, base: { hp, might, song, guard, swift }, grow: to ? { to, at: +at } : null, manner, text, great: GREAT_SET.has(id) }, A = LADDER[el[0]], B = el[1] ? LADDER[el[1]] : null, learn = [];
  const add = (lv, m) => { if (!learn.some((z) => z[1] === m)) learn.push([lv, m]); };
  for (const [lv, m] of extra.split(' ').filter(Boolean).map((z) => z.split(':'))) add(+lv, m);
  add(1, el[0] === 'plain' ? (i % 2 ? 'swipe' : LADDER.plain[0][q]) : i % 3 ? LADDER.plain[0][q] : 'swipe'); add(el[0] === 'plain' ? 1 : 4, A[0][q]); if (B) add(7, B[0][q]); add(11, i % 4 === 0 ? 'brace' : i % 4 === 1 ? 'scowl' : A[4]); add(15, A[1][q]); if (B) add(20, B[1][q]); add(24, A[4]); add(29, A[2][q]); if (B) add(35, B[2][q]); add(40, i % 2 ? 'showoff' : B ? B[4] : 'catnap'); add(46, A[3][q]); add(52, LADDER[el[0]][2][1 - q]);
  k.learn = learn.sort((a, b) => a[0] - b[0]); SPECIES.push(k); BY[id] = k; if (to) BEFORE[to] = id;
});
export const family = (id) => { let a = id; while (BEFORE[a]) a = BEFORE[a]; const o = [a]; while (BY[a].grow) o.push(a = BY[a].grow.to); return o; };

export const ITEMS = {
  brass: { name: 'Poké Ball', kind: 'chime', price: 100, k: 1, text: 'A small ball to toss. If a Pokémon likes the sound, it will come with you.' },
  silver: { name: 'Great Ball', kind: 'chime', price: 350, k: 1.6, text: 'A better ball. Harder to refuse.' },
  gold: { name: 'Ultra Ball', kind: 'chime', price: 850, k: 2.4, text: 'The best ball a ballfounder can make.' },
  first: { name: 'Master Ball', kind: 'chime', price: 0, k: 999, text: 'Cast from the same pour as the Carillon. No Pokémon has ever refused one. There is only one.' },
  plum: { name: 'Pecha Berry', kind: 'treat', price: 60, text: 'A Pokémon that eats one stops leaping about.' },
  honey: { name: 'Honey', kind: 'treat', price: 120, text: 'Makes a Pokémon much easier to befriend.' },
  pear: { name: 'Lum Berry', kind: 'treat', price: 400, text: 'Far easier to befriend, and it stays put.' },
  balm: { name: 'Potion', kind: 'heal', price: 120, hp: 30, text: 'Gives back 30 HP.' },
  salve: { name: 'Super Potion', kind: 'heal', price: 400, hp: 80, text: 'Gives back 80 HP.' },
  elixir: { name: 'Max Potion', kind: 'heal', price: 900, hp: 999, text: 'Restores all of its HP.' },
  tonic: { name: 'Full Heal', kind: 'cure', price: 200, text: 'Cures burns, poison, paralysis, freezing and sleep.' },
  salts: { name: 'Revive', kind: 'wake', price: 700, text: 'Brings a fainted Pokémon back with half its HP.' },
  drop: { name: 'Rare Candy', kind: 'level', price: 0, text: 'A sweet candy. Raises a Pokémon by one level.' },
};
export const HATS = { none: ['None', 0], ribbon: ['Red ribbon', 200], scarf: ['Wool scarf', 400], cap: ['Flat cap', 600], flower: ['Daisy crown', 800], glasses: ['Round glasses', 1000], bow: ['Bow tie', 900], tophat: ['Top hat', 2400], crown: ['Small crown', 6000] };

// ---- levels
export const xpFor = (lv) => Math.floor(.82 * lv ** 3); export const MAXLV = 70;
export const statOf = (k, lv, gift = 8, what) => { const b = BY[k].base[what]; return what === 'hp' ? Math.floor((b * 2 + gift) * lv / 100) + lv + 10 : Math.floor((b * 2 + gift) * lv / 100) + 5; };
export const movesAt = (id, lv) => { const l = BY[id].learn.filter(([n]) => n <= lv).map(([, m]) => m), best = []; for (const m of l.reverse()) if (best.length < 4) best.push(m); if (!best.some((m) => MOVE[m].cost === 0 && MOVE[m].pow)) best[3 < best.length ? 3 : best.length] = l.find((m) => MOVE[m].cost === 0 && MOVE[m].pow) || 'bump'; return best.reverse(); };
let uid = 0;
export function newKith(id, lv, o = {}) { const r = o.rnd || Math.random; return { u: o.u || (Date.now().toString(36) + (uid++).toString(36) + Math.floor(r() * 1e6).toString(36)), id, lv, xp: xpFor(lv), g: o.g || ['hp', 'might', 'song', 'guard', 'swift'].map(() => Math.floor(r() * 16)), mv: o.mv || movesAt(id, lv), hp: null, st: null, ...(o.lus ? { lus: 1 } : {}), ...(o.nick ? { nick: o.nick } : {}), bond: o.bond || 0, at: o.at || '' }; }
export const KEYS = ['hp', 'might', 'song', 'guard', 'swift'];
export const stat = (k, what) => statOf(k.id, k.lv, k.g[KEYS.indexOf(what)] + Math.floor((k.bond || 0) / 16), what);
export const maxHp = (k) => stat(k, 'hp'); export const hpOf = (k) => (k.hp === null ? maxHp(k) : Math.min(k.hp, maxHp(k)));
export const nameOf = (k) => k.nick || BY[k.id].name;
export const worth = (id, lv) => { const b = BY[id].base; return Math.floor((b.hp + b.might + b.song + b.guard + b.swift) / 5 * lv / 4.2); };
