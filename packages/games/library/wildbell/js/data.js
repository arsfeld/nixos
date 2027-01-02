// The numbers and words of Wildbell: voices (elements), moves, the 150 kith, and what is in the bag.
// No page needed: the tests play battles with it.
export const ELEMENTS = { plain: ['Plain', '#a99a86'], ember: ['Ember', '#e8632c'], tide: ['Tide', '#2f86c9'], leaf: ['Leaf', '#4f9a3f'], stone: ['Stone', '#93754f'], gale: ['Gale', '#6aa9b8'], spark: ['Spark', '#d9a514'], frost: ['Frost', '#5cb3d9'], gloom: ['Gloom', '#67539c'], chime: ['Chime', '#d8699b'], bane: ['Bane', '#8a9a2c'] };
// what each is strong and weak against when it attacks
const CHART = { plain: ['', 'gloom'], ember: ['leaf frost bane', 'ember tide stone'], tide: ['ember stone', 'tide leaf'], leaf: ['tide stone', 'leaf ember gale bane'], stone: ['ember spark bane', 'leaf gale'], gale: ['leaf bane', 'stone spark'], spark: ['tide gale', 'spark leaf stone'], frost: ['leaf gale', 'frost ember tide'], gloom: ['spark plain', 'gloom chime'], chime: ['gloom frost', 'stone chime'], bane: ['leaf chime', 'stone bane gloom'] };
export const STRONG = Object.fromEntries(Object.entries(CHART).map(([k, v]) => [k, v.map((s) => s.split(' ').filter(Boolean))]));
export const match = (el, against) => against.reduce((m, e) => m * (STRONG[el][0].includes(e) ? 1.6 : STRONG[el][1].includes(e) ? .625 : 1), 1);

// A move: name, element, kind (m: body, s: song, x: neither), power, tempo it costs, chance to land, what else it does
// fx: status:chance, +stat/-stat (self/foe) by stages, drain, heal, first, crit, twice, guard
const MOVES = `bump|Bump|plain|m|40|0|100|
yelp|Yelp|plain|s|40|0|100|
swipe|Quick Swipe|plain|m|38|0|100|first
headlong|Headlong|plain|m|70|1|95|
ballad|Ballad|plain|s|65|1|100|
stampede|Stampede|plain|m|95|2|90|
uproar|Uproar|plain|s|95|2|95|
allin|All In|plain|m|125|3|90|recoil
brace|Brace|plain|x|0|0|100|+guard
showoff|Show Off|plain|x|0|1|100|+might +swift
catnap|Catnap|plain|x|0|2|100|heal
scowl|Scowl|plain|x|0|0|100|-might
singe|Singe|ember|m|42|0|100|scorch:10
sparkler|Sparkler|ember|s|42|0|100|scorch:10
flarekick|Flare Kick|ember|m|70|1|95|scorch:15
embersong|Embersong|ember|s|70|1|100|scorch:15
furnace|Furnace Rush|ember|m|98|2|90|scorch:20
wildfire|Wildfire|ember|s|98|2|92|scorch:20
sunburst|Sunburst|ember|s|130|3|88|scorch:30
kindling|Kindling|ember|x|0|1|100|+might +song
splash|Splashback|tide|m|42|0|100|
ripple|Ripple|tide|s|42|0|100|
finslap|Fin Slap|tide|m|70|1|95|
undertow|Undertow|tide|s|68|1|100|-swift:30
breaker|Breaker|tide|m|98|2|92|
floodsong|Floodsong|tide|s|98|2|95|
maelstrom|Maelstrom|tide|s|130|3|88|-swift:50
soak|Long Soak|tide|x|0|2|100|heal
leaflash|Leaf Lash|leaf|m|42|0|100|
rustle|Rustle|leaf|s|40|0|100|
bramblebash|Bramble Bash|leaf|m|70|1|95|
sapsong|Sapsong|leaf|s|60|1|100|drain
timber|Timber|leaf|m|98|2|90|
bloomburst|Bloomburst|leaf|s|98|2|92|-poise:20
oldgrowth|Old Growth|leaf|m|128|3|88|drain
pollen|Sleepy Pollen|leaf|x|0|1|75|drowse:100
pebble|Pebble Toss|stone|m|42|0|100|
grumblestone|Low Grumble|stone|s|42|0|100|
rockroll|Rock Roll|stone|m|70|1|95|
echo|Cave Echo|stone|s|68|1|100|
landslide|Landslide|stone|m|100|2|90|
quake|Deep Quake|stone|s|98|2|95|
mountainfall|Mountainfall|stone|m|130|3|86|
stonewall|Stonewall|stone|x|0|1|100|+guard +guard
gust|Gust|gale|s|42|0|100|
wingbeat|Wingbeat|gale|m|42|0|100|
swoop|Swoop|gale|m|68|1|100|first
slipstream|Slipstream|gale|s|68|1|100|+swift:30
skydive|Skydive|gale|m|100|2|90|
whirlwind|Whirlwind|gale|s|98|2|92|
tempest|Tempest|gale|s|130|3|86|
tailwind|Tailwind|gale|x|0|1|100|+swift +swift
zap|Zap|spark|s|42|0|100|numb:10
jolt|Jolt|spark|m|42|0|100|numb:10
coilstrike|Coil Strike|spark|m|68|1|95|numb:20
crackle|Crackle|spark|s|70|1|100|numb:20
thunderclap|Thunderclap|spark|m|98|2|92|numb:20
arclight|Arclight|spark|s|98|2|94|numb:25
fullcharge|Full Charge|spark|s|130|3|86|numb:30
static|Static Hum|spark|x|0|1|90|numb:100
nip|Frost Nip|frost|m|42|0|100|chill:15
icynote|Icy Note|frost|s|42|0|100|chill:15
sleetslash|Sleet Slash|frost|m|70|1|95|chill:20
snowsong|Snowsong|frost|s|70|1|100|chill:20
avalanche|Avalanche|frost|m|100|2|90|chill:20
glacier|Glacier Hymn|frost|s|98|2|92|chill:30
whiteout|Whiteout|frost|s|130|3|84|chill:50
snowcoat|Snow Coat|frost|x|0|1|100|+guard +guard
lurk|Lurk|gloom|m|42|0|100|first
murmur|Murmur|gloom|s|42|0|100|
nightclaw|Nightclaw|gloom|m|70|1|100|crit
duskdirge|Duskdirge|gloom|s|70|1|100|-guard:20
pounceofnight|Midnight Pounce|gloom|m|98|2|94|crit
nocturne|Nocturne|gloom|s|98|2|95|drowse:15
lastlight|Last Light|gloom|s|130|3|88|
lullaby|Lullaby|gloom|x|0|1|80|drowse:100
ting|Ting|chime|s|42|0|100|
clang|Clang|chime|m|42|0|100|
chord|Bright Chord|chime|s|70|1|100|
cymbalcrash|Cymbal Crash|chime|m|70|1|95|
fanfare|Fanfare|chime|s|98|2|95|+song:30
drumroll|Drum Roll|chime|m|50|2|95|twice
grandfinale|Grand Finale|chime|s|130|3|88|
encore|Encore|chime|x|0|1|100|+song +swift
refrain|Soft Refrain|chime|x|0|2|100|heal
sting|Sting|bane|m|42|0|100|wilt:15
spores|Spore Puff|bane|s|42|0|100|wilt:15
barb|Barbed Jab|bane|m|70|1|95|wilt:25
drone|Drone|bane|s|68|1|100|wilt:20
swarm|Swarm|bane|m|48|2|95|twice
sourcloud|Sour Cloud|bane|s|98|2|92|wilt:30
venombloom|Venom Bloom|bane|s|128|3|86|wilt:60
webbing|Webbing|bane|x|0|0|100|-swift -swift
wishbell|Bellbud|chime|s|55|0|100|
twinkle|Twinkle Rush|chime|m|80|1|100|first
duet|Duet|chime|s|150|0|100|duet
dawnsong|Dawnsong|ember|s|120|2|100|heal:30
duskfall|Duskfall|gloom|m|120|2|100|drain
deeppsalm|Deep Psalm|tide|s|120|2|100|-might:50
grandpause|Grand Pause|gloom|s|125|2|100|-song:50
eighttones|The Eight Tones|chime|s|135|2|100|+song:50`;
export const MOVE = {}; for (const l of MOVES.split('\n')) { const [id, name, el, kind, pow, cost, acc, fx] = l.split('|'); MOVE[id] = { id, name, el, kind, pow: +pow, cost: +cost, acc: +acc, fx: (fx || '').split(' ').filter(Boolean) }; }
// what each voice learns: [body, song] at rising levels, then its special
const LADDER = { plain: [['bump', 'yelp'], ['headlong', 'ballad'], ['stampede', 'uproar'], ['allin', 'uproar'], 'brace'], ember: [['singe', 'sparkler'], ['flarekick', 'embersong'], ['furnace', 'wildfire'], ['furnace', 'sunburst'], 'kindling'], tide: [['splash', 'ripple'], ['finslap', 'undertow'], ['breaker', 'floodsong'], ['breaker', 'maelstrom'], 'soak'], leaf: [['leaflash', 'rustle'], ['bramblebash', 'sapsong'], ['timber', 'bloomburst'], ['oldgrowth', 'bloomburst'], 'pollen'], stone: [['pebble', 'grumblestone'], ['rockroll', 'echo'], ['landslide', 'quake'], ['mountainfall', 'quake'], 'stonewall'], gale: [['wingbeat', 'gust'], ['swoop', 'slipstream'], ['skydive', 'whirlwind'], ['skydive', 'tempest'], 'tailwind'], spark: [['jolt', 'zap'], ['coilstrike', 'crackle'], ['thunderclap', 'arclight'], ['thunderclap', 'fullcharge'], 'static'], frost: [['nip', 'icynote'], ['sleetslash', 'snowsong'], ['avalanche', 'glacier'], ['avalanche', 'whiteout'], 'snowcoat'], gloom: [['lurk', 'murmur'], ['nightclaw', 'duskdirge'], ['pounceofnight', 'nocturne'], ['pounceofnight', 'lastlight'], 'lullaby'], chime: [['clang', 'ting'], ['cymbalcrash', 'chord'], ['drumroll', 'fanfare'], ['drumroll', 'grandfinale'], 'encore'], bane: [['sting', 'spores'], ['barb', 'drone'], ['swarm', 'sourcloud'], ['swarm', 'venombloom'], 'webbing'] };

// id | name | voices | heart might song guard swift | grows into @ level | manner | extra moves | its page in the songbook
const KITH = `tintle|Tintle|chime|60 62 72 58 82||bold|3:wishbell 16:twinkle|The bud on its tail rings by itself when someone it loves comes home. No two ring the same note.
fipple|Fipple|plain gale|42 46 40 38 52|piccolark@14|curious||It hatches already humming. The holes in its beak are for breathing and, mostly, for showing off.
piccolark|Piccolark|plain gale|58 62 52 52 74|flautagle@30|bold||It practises one tune a year. By autumn the whole valley is whistling it without knowing why.
flautagle|Flautagle|plain gale|78 88 68 70 96||bold||It dives in silence and sings only on the way back up. Shepherds set their days by it.
loamy|Loamy|stone|48 52 30 50 30|loambard@20|shy||It wears the first clod of earth it ever dug, and waters it every morning.
loambard|Loambard|stone|82 92 42 84 38||calm|22:bramblebash|Its tunnels are tuned. Put an ear to the ground and you may hear it rehearsing.
nibbin|Nibbin|leaf bane|42 34 36 36 40|snugpod@8|calm||It eats exactly one leaf a day and describes it to its friends for the other six.
snugpod|Snugpod|leaf bane|50 28 40 66 20|gauzemoth@14|calm||It is not asleep. It is deciding on colours.
gauzemoth|Gauzemoth|leaf bane|64 42 86 56 82||shy|18:gust|Its wings are as thin as a held breath. It lands on sleeping foreheads to borrow a dream.
bramblet|Bramblet|leaf|46 48 38 56 36|thistlehog@16|shy||It curls into a hedge when startled, and has been pruned by mistake.
thistlehog|Thistlehog|leaf|62 66 50 76 46|briarback@34|calm||A thistle on its back blooms for every friend it has made.
briarback|Briarback|leaf bane|86 94 62 100 54||bold||Roses grow where it sleeps. Gardeners leave out tea for it and never mention the slugs.
thumpet|Thumpet|plain|48 46 34 40 62|timpanhare@22|shy||It drums one foot when it is worried and both when it is not.
timpanhare|Timpanhare|plain chime|74 86 52 64 88||bold||Two of them on neighbouring hills can keep up a conversation all night. Nobody sleeps.
foalk|Foalk|plain|52 54 46 46 62|gallopera@26|curious||It follows travellers for a mile or two, to hear how the story ends.
gallopera|Gallopera|plain ember|78 88 72 68 98||bold||It never gallops without an audience, and the audience is usually another Gallopera.
pilfur|Pilfur|plain gloom|44 50 40 38 60|raccoup@24|curious||It takes only left socks. It has a system.
raccoup|Raccoup|gloom|70 84 62 62 92||bold||It has overthrown three larders and a bakery. The bakery asked it to stay.
bodger|Bodger|plain stone|54 54 32 58 38|badgerdier@25|calm||It mends fences at night. Badly, but with real feeling.
badgerdier|Badgerdier|plain stone|88 92 46 98 50||bold||It guards whatever is behind it, and turns round often to make sure there is something there.
honklet|Honklet|plain gale|44 48 40 42 54|honkestra@21|bold||It is not afraid of you. It is not afraid of anything. It is the size of a loaf.
honkestra|Honkestra|plain gale|76 84 66 74 74||bold||A flock in flight plays four parts. All of them are the brass.
minnim|Minnim|tide|40 38 42 38 56|semibream@18|shy||A shoal of them swims in two-four time.
semibream|Semibream|tide|68 62 78 66 70||calm||It is worth four Minnims, and is careful to say so.
ottle|Ottle|tide|50 54 46 46 62|riverend@24|curious||It keeps a favourite pebble in a pocket under one arm, and will let you hold it if you ask nicely.
riverend|Riverend|tide|80 82 78 72 78||calm|26:refrain|It has married more rivers to more seas than anyone living.
sporkin|Sporkin|leaf bane|46 36 50 50 32|morelord@23|shy||Step over them, not on them: they are listening to the roots.
morelord|Morelord|leaf bane|82 56 92 80 40||calm|26:sapsong|It gives advice when asked. It gives the same advice when not asked.
fawnd|Fawnd|leaf|48 44 48 42 64|antlarbor@27|shy||The buds on its head open the first time it is brave.
antlarbor|Antlarbor|leaf|80 78 84 70 86||calm||Birds nest in it. It walks more carefully in spring.
smudgekin|Smudgekin|ember|46 52 50 42 56|pandember@22|curious||It naps in hearths and comes out a different colour.
pandember|Pandember|ember|76 88 82 68 80||bold|25:nightclaw|It juggles its own sparks and has only once dropped one on a haystack.
snoozel|Snoozel|gloom gale|54 36 50 46 38|drowsowl@23|calm||It wakes at dusk, looks at the night, and very often decides against it.
drowsowl|Drowsowl|gloom gale|86 60 90 74 58||calm|20:lullaby|Its feathers hold the last of the daylight. Children who see it forget what they were afraid of.
flittern|Flittern|gloom gale|40 46 42 36 66|eavesdrop@22|curious||It hears a pin drop and brings the pin back.
eavesdrop|Eavesdrop|gloom gale|68 76 82 58 98||bold||It knows everything said under every roof in town, and is far too polite to repeat it. Twice.
burlet|Burlet|stone|54 56 30 58 32|grizzlith@28|calm||It sharpens its claws on cliffs. The cliffs have started to lean.
grizzlith|Grizzlith|stone|96 104 44 102 44||bold||It sleeps one winter in three and is a hill for the other two.
pebbadillo|Pebbadillo|stone|46 44 34 66 40|geodillo@26|shy||It rolls downhill for fun and walks back up for the view.
geodillo|Geodillo|stone|74 72 66 112 48||calm|30:fanfare|Tap its crystals gently and each one answers with a different note.
cairnlet|Cairnlet|stone|50 48 32 60 26|cairnoch@20|calm||Walkers add a stone to it for luck. It is delighted every time.
cairnoch|Cairnoch|stone leaf|72 74 42 86 32|monolord@36|calm||It stands at crossroads and points the way. Not always the same way.
monolord|Monolord|stone leaf|100 104 62 118 36||calm||The rings on its chest are older than the road, and the road is older than the hills.
billet|Billet|stone plain|48 54 36 50 50|capriccihorn@27|bold||It has eaten a signpost, and since then it always knows where it is.
capriccihorn|Capriccihorn|stone plain|80 96 52 84 74||bold||It climbs on a whim and comes down on another.
pangolute|Pangolute|stone chime|72 68 74 96 48||shy|12:chord 24:stonewall|It strums its own belly when it is sure nobody is near. Somebody is always near.
croakus|Croakus|leaf tide|50 42 52 48 44|bullfrond@24|calm||Its flower opens when it sings, and its eyes close.
bullfrond|Bullfrond|leaf tide|90 70 86 82 46||calm||It holds the lowest note in the region. Ponds tremble, politely.
conchetto|Conchetto|tide chime|48 34 54 62 24|sousashell@26|shy||It carries a small sea about with it and hums along.
sousashell|Sousashell|tide chime|82 56 94 100 32||calm||One blast clears a harbour. It apologises at length, also loudly.
clackle|Clackle|tide stone|44 58 28 60 44|castanclaw@25|bold||It snaps its claws to the rhythm of the waves and is annoyed when they lose count.
castanclaw|Castanclaw|tide stone|70 102 42 98 62||bold|28:drumroll|It dances sideways with terrible dignity.
dripplet|Dripplet|tide|46 34 54 42 48|brollyfish@22|calm||It rises from the sea on damp mornings, in case of rain.
brollyfish|Brollyfish|tide spark|74 50 94 68 74||calm||Walk beneath one in a storm and you will stay dry. Mind the sparks.
pluckelp|Pluckelp|tide chime|44 36 54 46 54|harpocampus@25|shy||It holds on to a strand of weed with its tail and will not say why.
harpocampus|Harpocampus|tide chime|70 52 100 74 84||calm|28:refrain|The sea plays it more than it plays itself.
humble|Humble|tide|66 44 50 50 34|humpbellow@32|curious||It apologises to every boat it meets.
humpbellow|Humpbellow|tide chime|124 78 98 86 44||calm||Its song crosses the whole ocean and comes back with an answer.
gullet|Gullet|gale tide|42 50 42 40 60|squallbatross@28|bold||Anything can be a sandwich if it is quick enough.
squallbatross|Squallbatross|gale tide|76 84 80 66 98||bold||It sleeps on the wing above the weather and wakes up in another country.
platypuddle|Platypuddle|tide|74 70 66 72 62||curious|10:undertow 20:barb|Scholars have met to settle what it is. It attended, and enjoyed the cake.
inklet|Inklet|tide gloom|44 46 52 42 54|calamaestro@27|curious||It signs everything it touches.
calamaestro|Calamaestro|tide gloom|72 70 104 68 78||bold|30:fanfare|It conducts the tides with eight arms and will not start until everyone is quiet.
bagpuffer|Bagpuffer|tide chime|76 62 88 82 46||bold|14:chord 22:sourcloud|When frightened it swells to twice its size and plays a march.
cumulamb|Cumulamb|gale|54 36 50 50 48|nimburam@26|calm||It is light enough to be counted from either side of the fence.
nimburam|Nimburam|gale spark|84 72 92 84 64||bold||It butts heads with the weather and generally wins.
vanelet|Vanelet|gale|46 48 42 44 56|weathervain@24|curious||It always faces the wind, which makes conversation difficult.
weathervain|Weathervain|gale ember|72 86 72 70 88||bold||It announces the dawn as though it had arranged it.
skimlet|Skimlet|gale bane|40 44 42 36 70|dragonfleet@25|curious||It is never quite where you are looking.
dragonfleet|Dragonfleet|gale bane|66 90 64 58 112||bold||Four wings, four winds, no patience.
grumble|Grumble|spark gale|48 42 56 46 44|grumbolt@28|bold||It is not angry. It is just a cloud.
grumbolt|Grumbolt|spark gale|82 68 106 74 66||bold||It rains only on the people who deserve it, and is happy to explain why.
drumble|Drumble|bane gale|44 46 44 42 54|bumbassoon@22|calm||It hums the same note all day and is very proud of it.
bumbassoon|Bumbassoon|bane chime|76 70 84 72 62||calm||Its lowest notes make the flowers open early.
stoatling|Stoatling|frost|44 50 42 40 64|erminter@26|curious||It is brown until somebody mentions snow.
erminter|Erminter|frost|70 88 72 64 96||bold||It wears winter like a coat with a good lining.
blubble|Blubble|frost tide|62 46 46 54 32|walrime@29|calm||It slides everywhere, including to conclusions.
walrime|Walrime|frost tide|106 82 72 94 42||calm||Icicles grow on its back. It snaps one off when it needs to make a point.
shagglet|Shagglet|frost|56 54 36 58 34|yakalanche@32|shy||Under all that hair there is a smaller, more worried animal.
yakalanche|Yakalanche|frost stone|98 104 52 100 42||calm||Do not shout in the mountains. It takes it as an invitation.
tingsicle|Tingsicle|frost chime|42 34 56 44 56|celestice@30|shy||It hangs from eaves and rings when someone walks beneath.
celestice|Celestice|frost chime|68 48 110 70 88||calm||On the coldest night it plays one note that the whole snowfield remembers till spring.
wuffle|Wuffle|spark plain|50 54 46 46 56|subwoofer@26|bold||It hears its dinner two valleys away.
subwoofer|Subwoofer|spark plain|84 94 74 78 72||bold|29:uproar|You do not hear its bark. You feel it, in your knees.
skiffray|Skiffray|spark tide|46 44 54 44 62|mantempest@31|curious||It glides over the grass as if the sea had only just left.
mantempest|Mantempest|spark tide|82 72 104 74 92||calm||Sailors steer by the lights on its wings, and arrive somewhere better than they meant to.
ticklet|Ticklet|spark stone|42 48 36 62 42|tockade@27|calm||It is right twice a minute.
tockade|Tockade|spark stone|70 90 60 104 54||bold||It wakes at six. Everyone wakes at six.
filamint|Filamint|leaf spark|46 34 58 44 48|chandelion@28|curious||It gets an idea about once an hour and lights up the whole glasshouse.
chandelion|Chandelion|leaf spark|72 52 106 70 76||bold||It blooms for parties. It has never yet found out whose.
pitchling|Pitchling|spark chime|42 40 54 50 52|diapazon@29|shy||Strike it and it gives you an A. It expects one back.
diapazon|Diapazon|spark chime|70 62 108 76 70||calm||Everything in the region is very slightly out of tune, and it knows by how much.
purrl|Purrl|chime|46 42 52 42 62|purrlude@25|curious||It purrs in a major key unless the milk is late.
purrlude|Purrlude|chime gloom|70 66 92 62 94||bold||Every evening it plays the first bar of something wonderful and then leaves.
stringlet|Stringlet|bane chime|42 48 46 46 50|arachnocord@26|shy||It is more afraid of you, but it has written you a song about it.
arachnocord|Arachnocord|bane chime|70 88 84 72 70||calm||Its webs are harps. On windy nights the whole wood has dinner music.
blinkit|Blinkit|bane spark|42 38 50 40 58|beaconfly@24|curious||It blinks hello. That is the only word it knows, and it means it every time.
beaconfly|Beaconfly|bane spark|68 58 94 62 88||bold||On foggy coasts it takes the lighthouse's night off.
taptle|Taptle|stone chime|52 42 42 66 26|tortimpani@30|calm||Rain on its shell sounds like applause. It bows.
tortimpani|Tortimpani|stone chime|92 74 82 114 30||calm|32:drumroll|It walks into town once a year and the parade forms up behind it.
clashimp|Clashimp|plain chime|46 54 42 42 62|cymbaboon@27|bold||It was given cymbals. Nobody will say who did it.
cymbaboon|Cymbaboon|plain chime|76 100 70 68 86||bold|30:cymbalcrash|It waits through the whole piece for its one crash, and it is worth it.
trumplet|Trumplet|plain chime|60 52 52 56 36|elephanfare@33|curious||It practises behind the barn so as not to bother anyone. The barn has moved.
elephanfare|Elephanfare|plain chime|112 92 92 92 48||calm||It never forgets a tune, a face, or a bun.
axolittle|Axolittle|ember tide|50 44 54 44 46|axolava@28|calm||It lives in hot springs and cannot see what the fuss is about.
axolava|Axolava|ember stone|80 76 98 76 58||bold||It bathes in the crater and comes out looking rested.
calfire|Calfire|ember|56 60 38 54 44|crucibull@32|bold||Its tail is lit so that its mother can find it in the dark.
crucibull|Crucibull|ember stone|94 116 60 96 58||bold||Smiths used to ask it to warm the forge. It would only do it for a please.
sootling|Sootling|ember gale|42 44 52 40 58|egrember@29|curious||It is grey with ash and a little proud of it.
egrember|Egrember|ember gale|70 74 104 62 96||calm||It stands on one leg in the embers, thinking about the sea.
coalala|Coalala|ember leaf|58 50 46 54 34|eucalypyre@29|calm||It sleeps twenty hours a day and smoulders for the other four.
eucalypyre|Eucalypyre|ember leaf|90 88 84 82 44||bold||It is slow to anger. It is slow to everything, but anger especially.
prickadee|Prickadee|leaf gale|46 48 42 50 54|saguardian@30|shy||It would love a hug.
saguardian|Saguardian|leaf stone|88 92 62 100 46||calm||It has stood watch over the same well for a hundred years and has never asked what is in it.
coralto|Coralto|tide chime|50 36 54 56 32|choralreef@30|shy||It sings a third below everyone else and only the sea notices.
choralreef|Choralreef|tide chime|84 58 102 92 46||calm||Every fish in the reef has a part. Latecomers sing from the sand.
joeybop|Joeybop|plain|52 54 38 44 62|kangaroove@28|bold||It cannot walk past a rhythm.
kangaroove|Kangaroove|plain spark|82 102 58 72 92||bold||It found the beat years ago and has been polite enough to share it.
dozle|Dozle|leaf plain|64 44 42 54 18|mossloth@30|calm||It is on its way. It set out on Tuesday.
mossloth|Mossloth|leaf plain|116 88 72 92 24||calm|32:catnap|Sit beside it for an afternoon and the moss will start on you too.
yowlkin|Yowlkin|gloom|48 52 46 42 60|serenight@29|curious||It practises on puddles until it is ready for the moon.
serenight|Serenight|gloom chime|78 94 84 66 94||calm||It sings to whoever is awake and lonely. You will not see it, but you will sleep.
rubato|Rubato|chime ember|52 54 52 46 50|roarchestra@34|bold||It comes in a little late, on purpose.
roarchestra|Roarchestra|chime ember|88 98 100 80 78||bold||When it roars there are violins in it.
cygnote|Cygnote|tide chime|46 40 52 44 52|swansong@32|shy||It was told it was plain. It has made a note of who said so.
swansong|Swansong|tide chime|78 62 110 74 86||calm||It has never sung its last song. It says it is still revising.
hueleon|Hueleon|plain|66 62 74 64 66||shy|12:ting 18:sapsong 26:crackle|It turns the colour of whatever you are thinking about.
lampkit|Lampkit|gloom ember|46 44 54 42 62|foxglow@28|curious||It carries a light on its tail so the dark will not feel left out.
foxglow|Foxglow|gloom ember|72 68 102 62 96||bold||Follow its three lanterns and you will get where you ought to be going.
tollwisp|Tollwisp|gloom chime|48 34 54 50 42|knellgeist@30|shy||The ghost of a bell that was never hung. It would only like to be rung once.
knellgeist|Knellgeist|gloom chime|76 60 106 82 56||calm||It tolls for lost things. Quite often, somebody then finds them.
snaplog|Snaplog|leaf tide|54 58 32 56 34|barkodile@30|calm||Ducks sit on it all day. It has never told them.
barkodile|Barkodile|leaf tide|88 104 52 94 48||bold||It is patient as timber, and has been sat on by kings.
wickwisp|Wickwisp|gloom leaf|42 36 56 40 60|willowraith@31|curious||It leads travellers off the path, to show them the good mushrooms.
willowraith|Willowraith|gloom leaf|78 64 108 80 58||calm||It weeps because it is happy. It has explained this many times.
hissop|Hissop|bane leaf|46 52 46 44 56|viperbena@28|shy||It smells of summer and minds being stepped on.
viperbena|Viperbena|bane leaf|72 84 90 66 82||bold||The flowers are a welcome. The teeth are a second opinion.
cawper|Cawper|gloom gale|42 50 44 42 58|scarecrown@26|curious||It was hired to guard a field from crows, and has kept very quiet about it.
scarecrown|Scarecrown|gloom gale|72 90 80 66 84||bold||It was crowned by the field it was meant to rob.
glimlure|Glimlure|tide gloom|52 48 52 50 36|abyssinger@33|calm||It reads by its own light, mostly cookbooks.
abyssinger|Abyssinger|tide gloom|90 84 104 82 48||bold||Down where no light goes, it has never had an empty seat.
pandorette|Pandorette|gloom chime|68 54 98 82 62||curious|16:chord 24:lullaby|Turn the handle and it will dance. Stop turning and it will wait.
scalette|Scalette|chime gale|50 52 54 48 48|arpegon@32|curious||It climbs everything one step at a time and falls off at the seventh.
arpegon|Arpegon|chime gale|70 74 76 66 68|crescendrake@46|bold||It has found the eighth step, and with it, wings.
crescendrake|Crescendrake|chime gale|98 106 112 90 92||bold||It starts so softly that you think it is the wind. It is not the wind.
aubadeer|Aubadeer|ember chime|100 90 124 90 106||calm|1:dawnsong|The first light follows it over the hill. It has never once been late.
nocturnyx|Nocturnyx|gloom gale|96 122 94 86 118||calm|1:duskfall|Night is the shadow it leaves behind when it goes out walking.
abyssalm|Abyssalm|tide chime|124 90 118 104 80||calm|1:deeppsalm|It was singing at the bottom of the Mere before there was a Mere.
tacet|Tacet|gloom|110 92 122 106 92||calm|1:grandpause|The rest between two notes. Without it there would be no music, only noise.
carilleon|Carilleon|chime|116 112 126 108 108||calm|1:eighttones|Eight bells hang in its mane. The first people here heard them and built a town to stay and listen.`;
export const SPECIES = [], BY = {}, BEFORE = {};
KITH.split('\n').forEach((l, i) => {
  const [id, name, els, st, evo, manner, extra, text] = l.split('|'), [hp, might, song, guard, swift] = st.split(' ').map(Number), el = els.split(' '), q = might > song + 4 ? 0 : 1, [to, at] = evo.split('@');
  const k = { n: i + 1, id, name, el, base: { hp, might, song, guard, swift }, grow: to ? { to, at: +at } : null, manner, text, great: i >= 145 }, A = LADDER[el[0]], B = el[1] ? LADDER[el[1]] : null, learn = [];
  const add = (lv, m) => { if (!learn.some((z) => z[1] === m)) learn.push([lv, m]); };
  for (const [lv, m] of extra.split(' ').filter(Boolean).map((z) => z.split(':'))) add(+lv, m);
  add(1, el[0] === 'plain' ? (i % 2 ? 'swipe' : LADDER.plain[0][q]) : i % 3 ? LADDER.plain[0][q] : 'swipe'); add(el[0] === 'plain' ? 1 : 4, A[0][q]); if (B) add(7, B[0][q]); add(11, i % 4 === 0 ? 'brace' : i % 4 === 1 ? 'scowl' : A[4]); add(15, A[1][q]); if (B) add(20, B[1][q]); add(24, A[4]); add(29, A[2][q]); if (B) add(35, B[2][q]); add(40, i % 2 ? 'showoff' : B ? B[4] : 'catnap'); add(46, A[3][q]); add(52, LADDER[el[0]][2][1 - q]);
  k.learn = learn.sort((a, b) => a[0] - b[0]); SPECIES.push(k); BY[id] = k; if (to) BEFORE[to] = id;
});
export const family = (id) => { let a = id; while (BEFORE[a]) a = BEFORE[a]; const o = [a]; while (BY[a].grow) o.push(a = BY[a].grow.to); return o; };

export const ITEMS = {
  brass: { name: 'Brass chime', kind: 'chime', price: 100, k: 1, text: 'A small bell to toss. If a kith likes the sound, it will come with you.' },
  silver: { name: 'Silver chime', kind: 'chime', price: 350, k: 1.6, text: 'A clearer note. Harder to refuse.' },
  gold: { name: 'Gold chime', kind: 'chime', price: 850, k: 2.4, text: 'The best a bellfounder can cast.' },
  first: { name: 'First-cast chime', kind: 'chime', price: 0, k: 999, text: 'Cast from the same pour as the Carillon. No kith has ever refused one. There is only one.' },
  plum: { name: 'Lull plum', kind: 'treat', price: 60, text: 'A kith that eats one stops leaping about.' },
  honey: { name: 'Honeycomb', kind: 'treat', price: 120, text: 'Makes a kith much easier to befriend.' },
  pear: { name: 'Silver pear', kind: 'treat', price: 400, text: 'Far easier to befriend, and it stays put.' },
  balm: { name: 'Balm', kind: 'heal', price: 120, hp: 30, text: 'Gives back 30 heart.' },
  salve: { name: 'Salve', kind: 'heal', price: 400, hp: 80, text: 'Gives back 80 heart.' },
  elixir: { name: 'Hearthwater', kind: 'heal', price: 900, hp: 999, text: 'Gives back all of its heart.' },
  tonic: { name: 'Clear tonic', kind: 'cure', price: 200, text: 'Mends scorching, wilting, numbness, chill and drowsiness.' },
  salts: { name: 'Waking salts', kind: 'wake', price: 700, text: 'Brings a worn-out kith back with half its heart.' },
  drop: { name: 'Humdrop', kind: 'level', price: 0, text: 'A sweet that hums. Raises a kith by one level.' },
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
