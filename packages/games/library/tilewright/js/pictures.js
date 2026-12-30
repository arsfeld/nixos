/* The pictures. Each letter is a colour (INK); a capital is a square to fill, and a small letter
   or a dot is a gap, and so is every square of the colours in the last argument. The colours appear when the picture is finished. Every one can be solved a
   line at a time without guessing: run test_tilewright.mjs after changing any. Saves are kept by
   position, so never reorder them. */
globalThis.INK = { r: '#e0402f', q: '#9c2433', o: '#f0832b', y: '#f7c531', j: '#fbe38e', g: '#4fa24a', d: '#1f6b46', l: '#a5cf4b', t: '#1f9a94', c: '#7fd0dc', b: '#2f86d6', n: '#21398f', p: '#f59ab5', m: '#d6478a', v: '#7a55b8', k: '#2a2433', w: '#ffffff', e: '#f6e7c8', s: '#dcb277', u: '#a8653a', h: '#663a28', a: '#b4bcc6', z: '#68717f', f: '#f7c09b', i: '#d3ecf5' };
{
  const P = (name, bg, art, gaps = '') => { const rows = art.trim().split(/\s+/); return { name, bg, gaps, rows, w: rows[0].length, h: rows.length }; };
  globalThis.WALLS = [
    { name: 'Doorstep', note: 'Small ones to get the hang of it.', wall: '#6db3d8', lit: '#9fd3ea', on: '#10294a', pics: [
      P('Heart', 'i', `RR.RR RPRRR RRRRR .RRR. ..R..`),
      P('Mushroom', 'l', `.RRR. RRWRR RRRRR ..E.. .EEE.`, 'w'),
      P('Sailing boat', 'i', `..R.. .RRR. .RRRR UUUUU .UUU.`),
      P('Duckling', 'c', `.YY.. OKY.Y .YYYY .YYYY ..O..`),
      P('Tulip', 'j', `M.M.M MMMMM .MMM. G.G.. .GG..`),
      P('Little ghost', 'n', `..WWWW.. .WWWWWW. WWkWWkWW WWkWWkWW WWWWWWWW WWPWWPWW WWWWWWWW W.WW.WW.`, 'p'),
      P('Apple', 'j', `....UG.. ...UGG.. .RRURRR. RWRRRRRR RWRRRRRR RRRRRRRR .RRRRRQ. ..RR.RQ.`, 'w'),
      P('Rocket', 'n', `...RR... ..RWWR.. ..WWWW.. ..WbbW.. ..WbbW.. .RWWWWR. RRWWWWRR RR.OO.RR`),
      P('Crab', 'e', `R......R RR....RR .R.RR.R. .RRRRRR. RRkRRkRR .RRRRRR. RRRRRRRR R.R..R.R`),
      P('Cactus', 'f', `...GG... ...GG.G. G..GG.G. G.GGGGG. GGGGG... ...GG... .UUUUUU. ..UUUU..`),
    ] },
    { name: 'Kitchen', note: 'Ten squares by ten.', wall: '#f3c13c', lit: '#fbdc7c', on: '#43290a', pics: [
      P('Pineapple', 'i', `.G..G..G.. ..G.GG.G.. ..GGGG.... ..YYOYYO.. .YOYYOYYY. .YYYOYYOY. .YOYYYOYY. .YYYOYYYY. ..YOYYOY.. ...YYYY...`, 'o'),
      P('Toaster', 'l', `...EEEEE.. ..EEEEEEE. ..ESSSSSE. ..ESSSSSE. RRRRRRRRRR RRRWWWWRRR RRRRRRRRKK RRRYRRRRRR RRRRRRRRRR .KK....KK.`, 'swky'),
      P('Coffee', 'f', `..E..E.... ...E..E... ..E..E.... BBBBBBBB.. BHHHHHHBBB BBBBBBBB.B BWWWWWWB.B BBBBBBBBBB .BBBBBB... AAAAAAAAA.`, 'hw'),
      P('Teapot', 'i', `....YY.... ...TTTT... T.TTTTTTTT TTTWWWWT.T .TTTTTTT.T .TTWWWWTTT ..TTTTTTT. ..TTTTTT.. ...TTTT... ..YYYYYY..`, 'w'),
      P('Cupcake', 'c', `....RR.... ...PPPP... ..PPYPPP.. .PPPPPPCP. .PCPPPPPP. PPPPPYPPPP .SuSuSuSu. .SuSuSuSu. ..SuSuSS.. ..SSSSSS..`, 'yc'),
      P('Ice cream', 'p', `...EEEE... ..EEEEEE.. .EWEEEEEE. .EWEEEEEE. .MMEEMMEM. ..SSSSSS.. ..SUSUSS.. ...SSUS... ...SUSS... ....SS....`, 'wmu'),
      P('Cherries', 'j', `.....DD... ....DGGGG. ...DD.GGGG ...D.D.GGG ..DD..D... .RRR..DD.. RRWRR.RRR. RRRRRRRWRR RRRRRRRRRR .RRR..RRQ.`, 'w'),
      P('Avocado', 'p', `...DDDD... ..DLLLLD.. ..DLllLD.. .DLlllllD. .DLlUUlLD. DLlUHHUlLD DLlUHHUlLD DLLlUUlLLD .DLLLLLLD. ..DDDDDD..`),
      P('Watermelon', 'e', `.........G ........GG .......RGG ......RRGL .....RRkGL ....RRRRGL ...RkRRRGL ..RRRRkRGL .RRRRRRGLG GGGGGGGLG.`, 'kl'),
      P('Carrot', 'l', `......G.G. ....G.GGG. .....GGGGG ....OOGG.. ...OOOOGG. ..OOOOO... .OOUOOO... .OOOOU.... OOUOO..... OOO.......`, 'u'),
    ] },
    { name: 'Garden', note: 'A little taller.', wall: '#74b06a', lit: '#a5d28f', on: '#10321c', pics: [
      P('Hedgehog', 'l', `....UUUU.. ..UUHUHUU. .UHUUHUUHU .UUHUUHUUU FFUUHUUHUU FkFUUHUUHU KFFFFUUUUU .FFFFFFFF. ..F.F..F.F`, 'h'),
      P('Butterfly', 'i', `K........K .KK....KK. OOOK..KOOO OYOOKKOOYO OYYOKKOYYO OOOOKKOOOO .OOOKKOOO. .MMMKKMMM. MMYMKKMYMM MMMM..MMMM .MM....MM.`, 'y'),
      P('Watering can', 'f', `......BBB. .....B...B B...BBBB.B BB..BBBBBB .BB.BBBBB. ..BBBcBBB. ...BBcBBB. ....BcBBB. ....BBBBB. ....NNNNN.`),
      P('Birdhouse', 'i', `....RR.... ...RRRR... ..RRRRRR.. .RREEEERR. RREEEEEERR R.EEkkEE.R ..EEkkEE.. ..EEEEEE.. ..EEUUEE.. ..EEEEEE.. ....HH.... ....HH....`, 'u'),
      P('Snail', 'l', `...OOOO... ..OUUUUO.. .OUOOOOUO. .OUOUUOUOK .OUOUOOUOE .OUOOOOUEE ..OUUUUOEk ...OOOOEEE EEEEEEEEE. .EEEEEEEE.`, 'u'),
      P('Lily pond frog', 'c', `.LL....LL. LwkL..LkwL LkkLLLLkkL LLLLLLLLLL LLLLLLLLLL LRRRRRRRRL .LLLLLLLL. GLLEEEELLG GGLEEEELGG .GG.GG.GG.`, 're'),
      P('Pumpkin', 'v', `.....GG... ....GG.... ..OOGGOO.. .OOUOOUOO. OOUOOOOUOO OOkOOOOkOO OOUOOOOUOO OOkkOOkkOO .OOkkkkOO. ..OOOOOO..`, 'u'),
      P('Robin', 'i', `...UUUU... ..UUUUUU.. ..UkUUUUU. YYRRRUUUU. ..RRRRUUUU ..RRRRUUHU ..RRRUUHHH ...WWWWHHH ....WWW..H ....U.U...`, 'r'),
      P('Sunflower', 'c', `...YYYY... ..YYOOYY.. .YYUHHUYY. YYUHUUHUYY YYUUHHUUYY .YYUUUUYY. ..YYOOYY.. ...YGGY... ....GG.... GG..GG..GG .GGGGGGGG. ..GGGGGG..`, 'u'),
      P('Bee', 'j', `....II.II. ...IwwIwI. ...iwwiwi. ....iwiw.. ..KYYKKYK. YKYYKKYYKK YkYYYKKYYK YYYYYKKYYH .YYYYKKYK. ..H..H.H..`, 'k'),
    ] },
    { name: 'Harbour', note: 'Twelve across.', wall: '#e8765a', lit: '#f6a386', on: '#40110c', pics: [
      P('Lighthouse', 'n', `.....RR..... ....RRRR.... jj..YYYY..jj jjjjYYYYjjjj jj..YYYY..jj ...KKKKKK... ....WWWW.... ....RRRR.... ....WWWW.... ...RRRRRR... ...WWWWWW... ...RRRRRR... ..GGGGGGGG.. GGGGGGGGGGGG`, 'w'),
      P('Octopus', 'c', `...VVVVVV... ..VVVVVVVV.. ..VVVVVVVV.. ..VwkVVwkV.. ..VwkVVwkV.. ..VVVVVVVV.. V.VVVkkVVV.V VV.VVVVVV.VV .VVVVVVVVVV. ..VVV.VVVV.. VVV.V.V..VVV V...V.VV...V`),
      P('Anchor', 'c', `....NNNN.... ....N..N.... ....NNNN.... ..NNNNNNNN.. ..NNNNNNNN.. .....NN..... .....NN..... NNNN.NN.NNNN NNN..NN..NNN .NNN.NN.NNN. ..NNNNNNNN.. ....NNNN....`),
      P('Tugboat', 'j', `.......AA... ......AAAA.. .......RR... .......KK... ..WWWWWRR... ..WbWbWRR... ..WWWWWRR... .EEEEEEEEE.. RRRRRRRRRRRR RRwRRwRRwRR. .RRRRRRRRRR. bbKKKKKKKKbb bbbbbbbbbbbb`),
      P('Tropical fish', 'c', `.....YY..... ...YYYYYY... ..OOWOOWOO.O .OOOWOOWOOOO OkOOWOOWOOOO OOOOWOOWOOO. .OOOWOOWOOOO .OOOWOOWOOOO ..OOWOOWO..O ...YYYYY.... ....YY......`, 'w'),
      P('Turtle', 'i', `...GGGGGG... ..GDGGGGDG.. .GGDGGGGDGG. .GDDDGGDDDG. GGDGGDDGGDGG GGDGGDDGGDGG .GDDDGGDDDG. LLGDGGGGDGLL kLLLLLLLLLLL LL.LLL..LLL. ...LL....LL.`, 'd'),
      P('Whale', 'i', `...CC..CC... ....CCCC.... .....CC...BB ........BBBB ..BBBBB..BBB .BBBBBBB..BB BBBBBBBBB.BB BkBBBBBBBBBB BBBBBBBBBBBB WWWWBBBBBBB. .WWWWWBBBB.. ..WWWWWW....`, 'w'),
      P('Tall ship', 'i', `.....R.R.... .....HRR.... ..EEEHEEE... ..EEEHEEEE.. .EEEEHEEEE.. .EEEEHEEEE.. ..EE.H.EE... .....H.....H HH...H...HHH .UUUUUUUUUU. .UYUYUYUYU.. ..UUUUUUUU.. bbbbbbbbbbbb`, 'y'),
      P('Seahorse', 'n', `....OO.O.... ...OOOOO.... ..OOkOOO.... OOOOOOOOO... OO.OOOOO.... ....JOOOOO.. ...JJOOOOYY. ...JJOOOYYY. ...JJOOOOY.. ....JOOOO... .....OOO.... .OO..OOO.... .O.OOOO..... .OOOOO......`, 'j'),
      P('Seagull', 'b', `...WWW...... ..WWWWW..... OOWkWWW..... O.WWWWW..... ...WWWWWW... ...WWWWAAAA. ...WWWWAAAAK ...WWWWWAAAK ....WWWWWWW. .....WWWW... ......O.O... .....OO.OO..`, 'a'),
    ] },
    { name: 'Woods', note: 'Animals, mostly asleep by day.', wall: '#7a6bc0', lit: '#a99be0', on: '#ffffff', pics: [
      P('Rabbit', 'l', `..WW....WW.. ..WPW..WPW.. ..WPW..WPW.. ..WPW..WPW.. ..WWWWWWWW.. .WWWWWWWWWW. .WWkWWWWkWW. .WWkWWWWkWW. .WPWWPPWWPW. .WWWWWWWWWW. ..WWWWWWWW.. ....WWWW....`, 'p'),
      P('Fox', 'c', `O..........O OO........OO OKO......OKO OOOOOOOOOOOO OOOOOOOOOOOO OOkOOOOOOkOO OOOOOOOOOOOO WWWOOOOOOWWW .WWWWOOWWWW. ..WWWKKWWW.. ...WWWWWW... .....WW.....`, 'w'),
      P('Bear', 'l', `.UUU....UUU. UUSUUUUUUSUU UUUUUUUUUUUU .UUUUUUUUUU. .UUkUUUUkUU. UUUUUUUUUUUU UUUSSSSSSUUU UUUSSKKSSUUU .UUSSKKSSUU. .UUUSSSSUUU. ..UUUUUUUU.. ....UUUU....`, 's'),
      P('Squirrel', 'j', `.......OOO.. O.O...OOOOO. OOO..OOOUOOO OkOO.OOUOUOO OOOO.OOOOUOO KOOO..OOOUOO .OOOO..OOUOO UUOWOO.OOOO. UUWWOO.OOO.. .OWWOOOOO... ..WOOOOO.... .OOOOOO.....`, 'u'),
      P('Raccoon', 'l', `.ZZ......ZZ. ZWZZZZZZZZWZ ZZZZAZZAZZZZ .ZZAAZZAAZZ. .WWWAZZAWWW. WKKKWZZWKKKW KKwKKWWKKwKK KKKKWWWWKKKK .WKWWKKWWKW. ..WWWKKWWW.. ...WWWWWW... .....WW..... `, 'w'),
      P('Owl', 'n', `.H........H. .HHH....HHH. .UUUUUUUUUU. UUEEEUUEEEUU UEEKEUUEKEEU UEEKEOOEKEEU UUEEEOOEEEUU HUUUUUUUUUUH HHUEUEEUEUHH HHUUEUUEUUHH .HUEUEEUEUH. ..UUUUUUUU.. ...OO..OO... HHHHHHHHHHHH`, 'e'),
      P('Stag', 'i', `U.U......U.U U.UU....UU.U UUU.U..U.UUU ..UUU..UUU.. ...UU..UU... SSSSSSSSSSSS .SSSSSSSSSS. ...SkSSkS... ...SSSSSS... ...SSSSSS... ....SSSS.... ....EKKE.... .....EE..... `, 'e'),
      P('Ladybird', 'e', `..KK....KK.. ...K.KK.K... ....KKKK.... ...KwKKwK... ..RRRKKRRR.. .RRRRKKRRRR. RRkkRKKRkkRR RRkkRKKRkkRR RRRRRKKRRRRR .RkRRKKRRkR. .RRRRKKRRRR. ..RRRKKRRR..`),
      P('Toadstool house', 'c', `....RRRR.... ..RRRRWWRR.. .RWWRRWWRRR. .RWWRRRRRRR. RRRRRRRRRWWR RRRWWRRRRWWR RRRWWRRRRRRR .EEEEEEEEEE. ..EbbEEEEE.. ..EbbEUUUE.. ..EEEEUYUE.. ..EEEEUUUE.. GGEEEEUUUEGG GGGGGGGGGGGG`, 'wu'),
      P('Campfire', 'n', `.....R...... ....RR.R.... ....RRRR.... ...RROORR... ..RROOOORR.. ..ROOYYOOR.. ..ROYYYYOR.. ..ROYjjYOR.. ...OYjjYO... UU..YYYY..UU .UUUU..UUUU. ...UUUUUU... .UUUU..UUUU. UU........UU`, 'o'),
    ] },
    { name: 'Grand hall', note: 'Fifteen across. Take your time.', wall: '#2b4a8f', lit: '#5f86cc', on: '#ffffff', pics: [
      P('Castle', 'p', `.......R....... .......RR...... .......K....... ..R....K....R.. .RRR.A.A.A.RRR. RRRRRAAAAARRRRR .AAA.AAAAA.AAA. .AkA.AAkAA.AkA. .AAAAAAkAAAAAA. .AAAAAAAAAAAAA. .AAAZAAAAAZAAA. .AZAAAAUAAAAZA. .AAAAAUUUAAAAA. .AAAZAUYUAZAAA. GAAAAAUUUAAAAAG GGGGGGUUUGGGGGG`, 'z'),
      P('Steam train', 'i', `..AAA.......... .AAAAA......... ..AAA..KKKKKKKK ..KKK..KRRRRRRK ...K....RbbRbbR ...K..Y.RbbRbbR .GGGGGGGRbbRbbR GGGGGGGGRRRRRRR GYGGGGGGRRRRRRR GGGGGGGGRRRRRRR .GGGGGGGRRRRRRR KKKKKKKKKKKKKKK KYYK.KYYK.KYYKK KYYK.KYYK.KYYK. .KK...KK...KK..`, 'y'),
      P('Peacock', 'j', `...TT.TTT.TT... ..TNNTTNTTNNT.. .TTNNTNNNTNNTT. TTTTTTTNTTTTTTT TNNTGGGTGGGTNNT TNNTGGBBBGGTNNT TTTTGBBBBBGTTTT .TNTGBkBkBGTNT. .TTTGBBYBBGTTT. ..TTTGBBBGTTT.. ...TTGBBBGTT... ....TBBBBBT.... .....BBBBB..... .....BBBBB..... ......O.O......`, 'n'),
      P('Moonlit cottage', 'n', `..........YYY.. .AA......YYY... ..AA.....YY.... ...A.....YYY... ..UU......YYY.. ..UURRRRRRR.... ..URRRRRRRRR... ..RRRRRRRRRRR.. .RRRRRRRRRRRRR. ..EEEEEEEEEEE.. ..EyyEEHHEyyE.. G.EyyEEHHEyyE.G GGEEEEEHHEEEEGG GGGEEEEHHEEEGGG GGGGGGGSSGGGGGG`, 'h'),
      P('Bicycle', 'l', `...RRR...KKK... ....R.....K.K.. ....RRRRRRR.... ....R....RR.... ...RRR..RR.R... .KKRKKKRR.KRKK. KKaRaKKR.KKaRKK KaaRaaKR.KaaRaK KaaKRRRRRKaaKaK KaaaaaK..KaaaaK KKaaaKK..KKaaKK .KKKKK....KKKK.`),
      P('Toucan', 'l', `....KKKKK...... ...KKKKKKK..... ..KKWWWKKKK.... OOYYWkWWKKK.... OOOYYWWWKKKK... ROOOYWWWWKKK... RR.OYWWWWKKKK.. R...WWWWWKKKK.. ....WWWWKKKKKK. ....KWWKKKKKKK. .....KKKKKKKKK. ......KKKKKKKKK UUUUUOOUOOKKKUU UUUUUUUUUUKKKUU ...........KKK.`, 'w'),
      P('Elephant', 'j', `..AAA.....AAA.. .AAAAA...AAAAA. AAPPAAAAAAAPPAA AAPPAAAAAAAPPAA AAPPAAAAAAAPPAA AAPPAkAAAkAPPAA AAAPAAAAAAAPAAA .AAAAAAAAAAAAA. ..AAWAAAAAWAA.. ....W.AAA.W.... ....W.AAA.W.... ......AAA...... ......AAA.AA... ......AAAAAA... .......AAAA....`, 'p'),
      P('Astronaut', 'n', `....WWWWWWW.... ...WWWWWWWWW... ..WWbbbbbbbWW.. ..WbbcbbbbbbW.. .AWbcbbbbbbbWA. .AWbbbbbbbbbWA. ..WWbbbbbbbWW.. ...WWWWWWWWW... ....AAAAAAA.... ..WWWWWWWWWWW.. .WWWWRRYBBWWWW. .WW.WAAAAAW.WW. .WW.WWWWWWW.WW. .OO.WWWWWWW.OO. ....WWW.WWW.... ....OOO.OOO....`, 'a'),
      P('Dragon', 'e', `...........G.G. ..........GGGG. .........GGkGGG ..GG....GGGGGGG .GGGG...GGGGG.R GGGDGG..GGG.... GGDDDGG.GGGG... GDD.DDGGGGYG... .....DGGGGYYG.. ....GGGGGGYYG.. ...GGGGGGGYYG.. ..GGGGGGGYYGG.. G.GG.GGG.GGG... GGG..GG...GG... .GG..GGG..GGG..`, 'dy'),
      P('Hot-air balloon', 'c', `.....RRRRR..... ...RRYYWYYRR... ..RRYYWWWYYRR.. .RRYYYWWWYYYRR. .RRYYWWWWWYYRR. RRRYYWWWWWYYRRR RRRYYWWWWWYYRRR .RRYYWWWWWYYRR. .RRYYYWWWYYYRR. ..RRYYWWWYYRR.. ...RRYYWYYRR... ....RRYWYRR.... .....U...U..... .....UUUUU..... .....USUSU..... ......UUU......`, 'y'),
    ] },
  ];
  for (const w of WALLS) for (const p of w.pics) { p.sol = Uint8Array.from(p.rows.join(''), (c) => +(c >= 'A' && c <= 'Z' && !p.gaps.includes(c.toLowerCase()))); p.ink = [...p.rows.join('')].map((c) => INK[c === '.' ? p.bg : c.toLowerCase()]); }
}
