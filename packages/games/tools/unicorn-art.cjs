// Draws the unicorn, the bunny, the clouds and the prizes of library/unicorn into its js/art.js.
// Run it after changing a drawing: node tools/unicorn-art.cjs
let seed=7;const R=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const rs=s=>{seed=s};const r=(a,b)=>a+(b-a)*R();const f=n=>+n.toFixed(1);
// tapered brush stroke along a cubic
function brush(p,w,fill,{t0=.25,t1=.02,mid=.4,extra=''}={}){
 const [x0,y0,x1,y1,x2,y2,x3,y3]=p,L=[],Q=[],N=26;
 for(let i=0;i<=N;i++){const t=i/N,u=1-t;
  const x=u*u*u*x0+3*u*u*t*x1+3*u*t*t*x2+t*t*t*x3,y=u*u*u*y0+3*u*u*t*y1+3*u*t*t*y2+t*t*t*y3;
  let dx=3*u*u*(x1-x0)+6*u*t*(x2-x1)+3*t*t*(x3-x2),dy=3*u*u*(y1-y0)+6*u*t*(y2-y1)+3*t*t*(y3-y2);
  const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;
  const k=t<mid?t0+(1-t0)*Math.sin(t/mid*Math.PI/2):t1+(1-t1)*Math.cos((t-mid)/(1-mid)*Math.PI/2);
  const h=w/2*k;L.push([x-dy*h,y+dx*h]);Q.unshift([x+dy*h,y-dx*h]);}
 return `<path d="M${[...L,...Q].map(a=>f(a[0])+' '+f(a[1])).join('L')}Z" fill="${fill}" stroke-linejoin="round" ${extra}/>`;}
// bumpy closed blob (cloud / fluff)
function puff(cx,cy,rx,ry,n,fill,{j=.12,extra='',rot=0}={}){
 const P=[];for(let i=0;i<n;i++){const a=rot+i/n*2*Math.PI+r(-j,j);const k=1+r(-j,j)*.6;P.push([cx+Math.cos(a)*rx*k,cy+Math.sin(a)*ry*k]);}
 let d=`M${f(P[0][0])} ${f(P[0][1])}`;
 for(let i=0;i<n;i++){const a=P[i],b=P[(i+1)%n];const q=Math.hypot(a[0]-b[0],a[1]-b[1])*.56;d+=`A${f(q)} ${f(q)} 0 0 1 ${f(b[0])} ${f(b[1])}`;}
 return `<path d="${d}Z" fill="${fill}" ${extra}/>`;}
function candy(cx,cy,s,{c=['#ff8fc4','#ffb3d9','#ffd3ea'],cone='#fff',stripe='#ff9ccb',ex='',coneEx=''}={}){
 const k=s/100;
 return `<g transform="translate(${cx} ${cy}) scale(${k})"><path d="M-26 60L26 60L5 205Q0 212 -5 205Z" fill="${cone}" ${coneEx}/><path d="M-20 92L22 74L18 100L-15 115ZM-11 140L14 126L10 152L-7 162Z" fill="${stripe}"/>${puff(0,0,88,84,11,c[0],{extra:ex})}${puff(-8,-12,66,58,9,c[1])}${puff(-20,-30,36,28,7,c[2])}<path d="M-50 32Q0 66 54 24M-62 2Q-52 18 -36 22M30 -46Q58 -30 56 -4" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="6" stroke-linecap="round"/></g>`;}
function carrot(cx,cy,s,rot=0,{o='#ff8a3d',d='#e56a1f',g='#4fb35e',g2='#74cf7a',ex=''}={}){
 return `<g transform="translate(${cx} ${cy}) rotate(${rot}) scale(${s/100})"><g ${ex}>${brush([0,-70,-20,-110,-60,-130,-74,-160],34,g)}${brush([0,-70,20,-110,54,-126,70,-152],34,g)}${brush([0,-66,-6,-120,8,-150,0,-190],36,g2)}<path d="M-46 -62C-30 -86 30 -86 46 -62C58 -30 22 70 4 118Q0 126 -4 118C-22 70 -58 -30 -46 -62Z" fill="${o}"/></g><path d="M-44 -36Q-24 -28 -8 -34M42 -8Q26 0 14 -4M-29 18Q-16 26 -4 20M22 46Q14 52 6 48" fill="none" stroke="${d}" stroke-width="7" stroke-linecap="round"/><path d="M-28 -58Q-34 -40 -28 -20" stroke="#fff" stroke-opacity=".5" stroke-width="8" fill="none" stroke-linecap="round"/></g>`;}
const star=(x,y,s,fill,o=1)=>`<path transform="translate(${f(x)} ${f(y)}) scale(${f(s)})" opacity="${o}" d="M0-10Q1.6-1.6 10 0Q1.6 1.6 0 10Q-1.6 1.6-10 0Q-1.6-1.6 0-10Z" fill="${fill}"/>`;
const eye=(x,y,s,c,{lx=-.25,ly=-.35,lash=0}={})=>`<g transform="translate(${x} ${y}) scale(${s})"><ellipse rx="22" ry="28" fill="#33204a"/><ellipse cy="8" rx="17" ry="17" fill="${c}"/><ellipse cy="1" rx="12" ry="16" fill="#241436"/><circle cx="${lx*30}" cy="${ly*32}" r="8.5" fill="#fff"/><circle cx="${-lx*30}" cy="12" r="4.5" fill="#fff"/>${lash?`<path d="M${lash*17}-18q${lash*10}-4 ${lash*15}-13M${lash*21}-8q${lash*10}-1 ${lash*16}-7" stroke="#33204a" stroke-width="5" fill="none" stroke-linecap="round"/>`:''}</g>`;
const horn=(x,y,h,w,rot,a,b)=>`<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M${-w/2} 0Q0 ${w*.28} ${w/2} 0L4 ${-h}Q0 ${-h-7} -4 ${-h}Z" fill="${a}" data-o="1"/>${[.12,.34,.55,.74].map(t=>{const q=w/2*(1-t)*.95;return `<path d="M${f(-q)} ${f(-h*t)}Q${f(q*.3)} ${f(-h*t+4)} ${f(q*.92)} ${f(-h*(t+.09))}" stroke="${b}" stroke-width="${f(6-3*t)}" fill="none" stroke-linecap="round"/>`}).join('')}</g>`;
const svg=(body,defs='')=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1300"><defs>${defs}</defs>${body}</svg>`;
const lg=(id,st,x2=0,y2=1)=>`<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${st.map(([o,c,a])=>`<stop offset="${o}" stop-color="${c}" ${a!=null?`stop-opacity="${a}"`:''}/>`).join('')}</linearGradient>`;
const rg=(id,st,cx=.5,cy=.5,rr=.5)=>`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${rr}">${st.map(([o,c,a])=>`<stop offset="${o}" stop-color="${c}" ${a!=null?`stop-opacity="${a}"`:''}/>`).join('')}</radialGradient>`;
const fs=require('fs');rs(11);
const M=['var(--m1)','var(--m2)','var(--m3)'];// purple, pink, light pink
const B=(a,c,w,o)=>brush(a,w,c,o);const mir=(fn)=>[-1,1].map(s=>`<g transform="translate(450 0) scale(${s} 1)">${fn(s)}</g>`).join('');
const heart=(x,y,s,c)=>`<path transform="translate(${x} ${y}) scale(${s})" d="M0 9C-16-4-9-15 0-7C9-15 16-4 0 9Z" fill="${c}"/>`;
const flower=(x,y,s,c)=>`<g transform="translate(${x} ${y}) scale(${s})">${[0,1,2,3,4,5].map(i=>`<ellipse transform="rotate(${i*60})" cy="-20" rx="13" ry="19" fill="${c}"/>`).join('')}<circle r="12" fill="#ffd24a"/></g>`;
const items={
 crown:['head','300 310 300 170',`<path d="M352 462L334 352L396 404L450 330L504 404L566 352L548 462Q450 434 352 462Z" fill="#ffd24a" stroke="#eba52f" stroke-width="7" stroke-linejoin="round"/>${heart(450,412,2.1,'#ff5f9e')}<circle cx="388" cy="428" r="11" fill="#58cfe0"/><circle cx="512" cy="428" r="11" fill="#58cfe0"/><circle cx="334" cy="350" r="13" fill="#fff"/><circle cx="566" cy="350" r="13" fill="#fff"/><circle cx="450" cy="328" r="14" fill="#fff"/>`],
 bow:['head','200 360 230 180',`<g transform="translate(312 448) rotate(-18)"><path d="M0 0C-40-70-100-70-100-10C-100 56-40 56 0 0C40-70 100-70 100-10C100 56 40 56 0 0Z" fill="#ee3f7f"/><path d="M-14 -4Q-52 -24 -80 -20M-14 6Q-50 22 -74 20M14 -4Q52 -24 80 -20M14 6Q50 22 74 20" stroke="#c4235f" stroke-width="7" fill="none" stroke-linecap="round"/><rect x="-22" y="-26" width="44" height="52" rx="18" fill="#ff77a8"/></g>`],
 flowers:['head','265 370 370 200',[[292,524,.95,'#ff7fb0'],[340,464,1.05,'#fff'],[402,430,1.1,'#a68bf0'],[498,430,1.1,'#ff8b6a'],[560,464,1.05,'#fff'],[608,524,.95,'#6cc7f5']].map(a=>flower(...a)).join('')],
 glasses:['eyes','240 530 420 210',`<g stroke="#ee2f82" stroke-width="12" stroke-linejoin="round" fill="#ff77b4" fill-opacity=".38">${[345,555].map(x=>`<path d="M${x} 706C${x-104} 632 ${x-66} 548 ${x} 590C${x+66} 548 ${x+104} 632 ${x} 706Z"/>`).join('')}<path d="M424 618Q450 600 476 618" fill="none"/></g><path d="M302 604l16-10M512 604l16-10" stroke="#fff" stroke-width="9" stroke-linecap="round"/>`],
 necklace:['neck','330 770 240 150',`${[-4,-3,-2,-1,1,2,3,4].map(i=>`<circle cx="${450+i*25}" cy="${846-i*i*3.4}" r="13" fill="${i%2?'#7fd8f0':'#fff'}" stroke="#b9a5e6" stroke-width="3"/>`).join('')}${heart(450,860,3.4,'#ff5f9e')}`],
 wings:['back','30 640 840 420',mir(()=>`<path d="M120 900C190 700 320 650 400 690C420 730 400 770 380 780C400 800 380 850 340 850C350 880 320 910 290 905C260 950 170 960 120 960Z" fill="#fff" stroke="#c9b6f2" stroke-width="7" stroke-linejoin="round"/><path d="M160 900C220 800 300 750 370 730M170 920C230 850 290 820 345 812M180 935C230 895 260 880 296 872" stroke="#dccdf8" stroke-width="8" fill="none" stroke-linecap="round"/>`)]};
const curl=c=>`<g>${B([20,30,60,0,95,40,70,95],c[0],34,{t0:.5})}${B([12,42,40,20,72,50,48,98],c[1],30,{t0:.5})}${B([6,54,24,44,46,66,26,98],c[2],26,{t0:.5})}</g>`;
const manes={rainbow:['#4aa8f0','#ff5d6c','#ffd84a'],ice:['#5a8cf5','#5fd6ee','#b8f1f7'],sunset:['#8f4fe0','#ff7a3d','#ffc84a'],pink:['#c9a4ff','#ff7fb8','#ffa8d0']};
const Z='<g data-slot="';
let u='';
u+=Z+'back"></g><g id="tail">'+[0,1,2].map(i=>{const o=i*26;return B([600,1040-o*.5,770-o*.6,1050-o,840-o*.7,900,730-o*.3,800+o*.9],[M[1],M[2],M[0]][i],74,{mid:.5})}).join('')+'</g>';
u+=`<path d="M450 730C590 730 645 890 640 1000C636 1090 560 1120 450 1120C340 1120 264 1090 260 1000C255 890 310 730 450 730Z" fill="url(#bod)"/><ellipse cx="450" cy="985" rx="112" ry="112" fill="#fff" opacity=".8"/>`;
u+=mir(()=>`<ellipse cx="150" cy="1082" rx="82" ry="62" fill="#fff6fb"/><ellipse cx="172" cy="1090" rx="47" ry="46" fill="#ffb7d8"/><ellipse cx="172" cy="1094" rx="26" ry="25" fill="#ff94c4"/>`);
u+=mir(()=>B([92,884,110,955,82,1000,46,1022],'#ead3ec',92,{t0:.05,t1:.8,mid:.6})+B([98,880,120,950,88,992,52,1008],'#fff6fb',88,{t0:.8,t1:.8})+`<ellipse cx="48" cy="1010" rx="42" ry="38" fill="#ffb7d8"/>`);
u+=Z+'neck"></g><g id="head">';
u+=mir(()=>[[150,470,290,520,250,700,300,800,M[0],110],[130,460,260,560,190,720,240,840,M[1],112],[140,480,230,560,170,690,190,790,M[2],90]].map(a=>B(a.slice(0,8),a[8],a[9],{t0:.5,mid:.5})).join(''));
u+=mir(()=>`<g class="ear"><path d="M88 470C90 390 150 340 176 350C196 370 190 450 156 500Z" fill="#fff6fb"/><path d="M112 462C116 412 146 382 162 384C170 402 166 440 146 474Z" fill="#ffb7d8"/></g>`);
u+=`<path d="M450 430C590 430 655 520 655 620C655 740 570 800 450 800C330 800 245 740 245 620C245 520 310 430 450 430Z" fill="url(#hd)"/>`+horn(450,452,190,76,0,'url(#gold)','#e79a2c');
u+=[[455,440,360,440,300,500,268,590,M[1],86],[450,436,420,470,380,520,330,560,M[2],78],[448,438,540,440,600,500,632,580,M[0],84],[452,438,480,470,520,510,570,540,M[1],70]].map(a=>B(a.slice(0,8),a[8],a[9],{t0:.55,mid:.35})).join('');
u+=`<ellipse cx="288" cy="700" rx="38" ry="24" fill="#ff9cc8" opacity=".65"/><ellipse cx="612" cy="700" rx="38" ry="24" fill="#ff9cc8" opacity=".65"/><ellipse cx="450" cy="722" rx="128" ry="76" fill="#ffdcec"/><ellipse cx="408" cy="700" rx="9" ry="12" fill="#d987b2"/><ellipse cx="492" cy="700" rx="9" ry="12" fill="#d987b2"/>`;
// eyes
const L='stroke="#33204a" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"';
u+=`<g class="f e-open"><g id="lids">${[345,555].map((x,i)=>`<g transform="translate(${x} 632) scale(1.45)"><ellipse rx="22" ry="28" fill="#33204a"/><g class="pupil"><ellipse cy="6" rx="16" ry="18" fill="#a56bff"/><ellipse cy="2" rx="11" ry="14" fill="#241436"/><circle cx="6" cy="-11" r="8" fill="#fff"/><circle cx="-7" cy="12" r="4.5" fill="#fff"/></g><path d="M${i?17:-17}-18q${i?10:-10}-4 ${i?15:-15}-13M${i?21:-21}-8q${i?10:-10}-1 ${i?16:-16}-7" stroke="#33204a" stroke-width="5" fill="none" stroke-linecap="round"/></g>`).join('')}</g></g>`;
u+=`<g class="f e-joy"><path d="M310 646Q345 596 380 646M520 646Q555 596 590 646" ${L}/></g><g class="f e-ick"><path d="M318 606L372 634L318 662M582 606L528 634L582 662" ${L}/></g>`;
u+=`<g class="f b-sad"><path d="M306 568q30-26 66-8M594 568q-30-26-66-8" stroke="#c58bb4" stroke-width="8" fill="none" stroke-linecap="round"/></g>`;
// mouths
const ML='stroke="#9b4a7c" stroke-width="9" fill="none" stroke-linecap="round"';
u+=`<g class="f m-sad"><path d="M416 762Q450 732 484 762" ${ML}/></g><g class="f m-smile"><path d="M404 742Q450 784 496 742" ${ML}/></g><g class="f m-open"><ellipse cx="450" cy="756" rx="42" ry="36" fill="#8d2f5f"/><ellipse cx="450" cy="776" rx="27" ry="15" fill="#ff7d9d"/></g><g class="f m-joy"><path d="M398 736Q450 754 502 736Q496 796 450 796Q404 796 398 736Z" fill="#8d2f5f"/><path d="M420 778Q450 758 480 778Q470 794 450 794Q430 794 420 778Z" fill="#ff7d9d"/></g><g class="f m-chew"><ellipse id="chew" cx="450" cy="758" rx="26" ry="14" fill="#8d2f5f"/></g><g class="f m-ick"><path d="M408 752Q429 738 450 752T492 752" ${ML}/><path d="M446 752Q444 796 466 796Q488 796 482 754Z" fill="#ff7d9d"/></g>`;
u+=Z+'eyes"></g>'+Z+'head"></g></g>';
const defs=rg('bod',[[0,'#fff'],[.7,'#fdf0f8'],[1,'#ecd0ea']],.5,.4,.65)+rg('hd',[[0,'#fff'],[.72,'#fff6fb'],[1,'#f0d5ec']],.5,.42,.62)+lg('gold',[[0,'#ffe98a'],[1,'#ffc048']]);
const bunny=`<g id="bears"><path d="M-52-128C-86-220-72-280-48-284C-20-280-12-210-18-130Z" fill="#c98f62"/><path d="M52-128C86-220 90-276 62-284C36-284 16-210 18-130Z" fill="#c98f62"/><path d="M-46-146C-64-210-58-250-46-254C-32-250-26-200-28-146ZM46-146C62-210 68-248 60-254C44-252 30-200 28-146Z" fill="#ffc3b5"/></g><ellipse cy="92" rx="104" ry="118" fill="#c98f62"/><ellipse cy="110" rx="66" ry="84" fill="#f6dfc4"/><ellipse cy="-60" rx="106" ry="96" fill="#d69d6f"/><ellipse cy="-26" rx="54" ry="42" fill="#f6dfc4"/><g class="beye"><circle cx="-44" cy="-68" r="13" fill="#3a2417"/><circle cx="44" cy="-68" r="13" fill="#3a2417"/><circle cx="-48" cy="-73" r="4.500" fill="#fff"/><circle cx="40" cy="-73" r="4.500" fill="#fff"/></g><path class="bjoy" d="M-60-62Q-44-84-28-62M28-62Q44-84 60-62" stroke="#3a2417" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M-11-44h22q-3 13-11 13t-11-13z" fill="#e8747c"/><g id="bmouth"><path d="M0-31v9M-24-24Q-12-8 0-22Q12-8 24-24" stroke="#7d4b2f" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M-10-14h20v17h-20z" fill="#fff"/></g><circle cx="-76" cy="-34" r="17" fill="#ff9d8d" opacity=".6"/><circle cx="76" cy="-34" r="17" fill="#ff9d8d" opacity=".6"/>`;
const bubble=puff(0,0,104,100,10,'#fff')+candy(0,-30,60,{cone:'#cfc2ff',stripe:'#fff'})+'<circle cx="-84" cy="112" r="17" fill="#fff"/><circle cx="-112" cy="146" r="10" fill="#fff"/>';
const front=[[100,150,220,110,'#ffe3f0'],[800,155,240,110,'#f1e6ff'],[450,190,330,110,'#fff3f9']].map(a=>puff(a[0],a[1],a[2],a[3],10,a[4])+puff(a[0],a[1]+34,a[2]*.86,a[3]*.8,9,'#fff')).join('');
const it={};for(const k in items)it[k]={slot:items[k][0],box:items[k][1],art:items[k][2]};
for(const k in manes)it['mane-'+k]={slot:'mane',box:'0 0 100 100',art:curl(manes[k]),cols:manes[k]};
fs.writeFileSync(require('path').join(__dirname,'../library/unicorn/js/art.js'),'// Generated by tools/unicorn-art.cjs: the drawings, as SVG text.\nconst ART='+JSON.stringify({defs,uni:u,bunny,bubble,front,carrot:carrot(100,190,100,0),items:it},null,1)+';\n');
