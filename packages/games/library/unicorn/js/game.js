{
const $=i=>document.getElementById(i),uni=$('uni'),bunny=$('bunny'),bubble=$('bubble'),gifts=$('gifts'),pal=$('pal'),box=$('box'),dance=$('dance'),dressBtn=$('dress');let guest=null,palMouth=null;
const back=$('back').getContext('2d'),fx=$('fx').getContext('2d'),calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const NEED=8,STRIPES=7,TAU=Math.PI*2,rnd=(a,b)=>a+Math.random()*(b-a),pick=a=>a[Math.random()*a.length|0];
// colour, its light, its shade
const COL={pink:['#ff8fc4','#ffc4e0'],purple:['#b494ff','#dccbff'],blue:['#6fc3ff','#bfe5ff'],mint:['#6fdcb6','#bff3de'],yellow:['#ffd35c','#ffedb0'],orange:['#ffa269','#ffd3b5'],red:['#ff6f8c','#ffb6c3']};
const names=Object.keys(COL);
const SKY=[['#a99bf0','#e2a9ea','#ffbcd0','#ffe0bf'],['#7cc4f7','#a9dcfb','#d3effb','#fff3d6'],['#2a2468','#4c3b9b','#8a5cc0','#e79ac8'],['#ff9f8f','#ffbd9a','#ffd9a8','#fff0c4'],['#6fd0c8','#a5e6d2','#dcf7d6','#fff6cf'],['#ff8fc0','#ffb3d6','#ffd3e6','#fff0f5']];
const HILL=[['#f9b5d8','#ffcbe4','#d3bdfb','#e4d5ff'],['#cfe6fb','#e9f5ff','#d9dcfb','#eef0ff'],['#7b62c4','#9a80dc','#6a55b4','#8a74d0'],['#ffc7b0','#ffdcc9','#ffd3c0','#ffe6d8'],['#c5efdb','#e4faee','#cfe8f5','#e8f6fc'],['#ffc0dc','#ffdcec','#e6c6fa','#f3e2ff']];

// ---- saved between visits
const KEY='cotton-candy-unicorn';let save={stripes:[],rounds:0,wear:{},sound:true,have:null,friends:[],flies:[]};
try{const s=JSON.parse(localStorage.getItem(KEY));if(s&&Array.isArray(s.stripes))save={...save,...s,stripes:s.stripes.filter(c=>COL[c]).slice(0,STRIPES)}}catch{}
const keep=()=>{try{localStorage.setItem(KEY,JSON.stringify(save))}catch{}};

// Everything she has won stays in the dress-up box. Saves from before there was one know only what she wears.
save.have=[...new Set(['mane-pink',...(save.have||[]),...Object.values(save.wear)])].filter(k=>ART.items[k]);

// ---- drawings
uni.innerHTML=`<defs>${ART.defs}</defs>${ART.uni}`;bunny.innerHTML=ART.bunny;bubble.innerHTML=`<g>${ART.bubble}</g>`;$('front').innerHTML=ART.front;
const dress=()=>{for(const g of uni.querySelectorAll('[data-slot]'))g.innerHTML=ART.items[save.wear[g.dataset.slot]]?.art||'';
 const m=ART.items[save.wear.mane]?.cols||ART.items['mane-pink'].cols;m.forEach((c,i)=>uni.style.setProperty('--m'+(i+1),c))};
dress();
const carrotImg=new Image();carrotImg.src='data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="640" viewBox="0 0 200 320">${ART.carrot}</svg>`);

let W,H,S,dpr,uw,uh,mouth,bun;// S: the size everything on the canvas is measured in
function size(){W=innerWidth;H=innerHeight;dpr=Math.min(2,devicePixelRatio||1);
 for(const c of[back,fx]){c.canvas.width=W*dpr;c.canvas.height=H*dpr}
 S=Math.max(.62,Math.min(W/390,H/720,1.700));
 uh=Math.min(H*.54,W*.98*900/780);uw=uh*780/900;const ux=(W-uw)/2+Math.min(W*.03,20),uy=H-uh-H*.06;
 Object.assign(uni.style,{left:ux+'px',top:uy+'px',width:uw+'px',height:uh+'px'});
 mouth={x:ux+uw*.5,y:uy+uh*(750-235)/900};
 const bh=uh*.36,bw=bh*230/420;bun={x:Math.max(bw*.55,ux-bw*.1),y:H-H*.085-bh*.68};
 Object.assign(bunny.style,{left:bun.x-bw/2+'px',top:H-bh-H*.085+'px',width:bw+'px',height:bh+'px'});
 seat();paintBack();if(!box.hidden)layBox()}

// A friend's place is beside her head; the thought bubble belongs to whoever is hungry.
function seat(){const w=Math.min(uw*.34,110*S),h=w*300/250,x=Math.min(W-w*.52,mouth.x+uw*.62),y=mouth.y-uh*.2;
 Object.assign(pal.style,{width:w+'px',height:h+'px',left:x-w/2+'px',top:y-h/2+'px'});palMouth={x,y:y-h*.01};
 const q=uh*.25,r=uni.getBoundingClientRect();Object.assign(bubble.style,{width:q+'px',height:q*290/260+'px'});
 if(guest)Object.assign(bubble.style,{left:Math.min(W-q-4,x-q*.6)+'px',top:y-h*.5-q*1.050+'px'});
 else Object.assign(bubble.style,{left:Math.min(W-q-4,mouth.x+uw*.3)+'px',top:mouth.y-uh*515/900-q*.35+'px'});
 bubble.firstElementChild.setAttribute('transform',guest?'translate(0 -6) scale(-1 1)':'')}

// ---- back: sky and the rainbow
let grow=1;const stars=Array.from({length:46},()=>[Math.random(),Math.random()*.7,rnd(.8,2.400)]);
function lump(c,x,y,r,flat,fill){c.fillStyle=fill;c.beginPath();for(let i=0;i<7;i++){const a=i/7*TAU;c.moveTo(x+Math.cos(a)*r*.62+r*.48,y+Math.sin(a)*r*.62*flat);c.arc(x+Math.cos(a)*r*.62,y+Math.sin(a)*r*.62*flat,r*.48,0,TAU)}c.moveTo(x+r*.6,y);c.ellipse(x,y,r*.7,r*.7*flat,0,0,TAU);c.fill()}
function paintBack(){const c=back,k=save.rounds%SKY.length,sky=SKY[k];c.setTransform(dpr,0,0,dpr,0,0);const g=c.createLinearGradient(0,0,0,H);sky.forEach((s,i)=>g.addColorStop([0,.35,.65,1][i],s));c.fillStyle=g;c.fillRect(0,0,W,H);
 const gx=c.createRadialGradient(W/2,H*.55,0,W/2,H*.55,H*.45);gx.addColorStop(0,'rgba(255,246,214,.7)');gx.addColorStop(1,'rgba(255,230,200,0)');c.fillStyle=gx;c.fillRect(0,0,W,H);
 c.fillStyle='#fff';for(const[x,y,r]of stars){const s=r*(k===2?2.600:1.700);c.globalAlpha=k===2?.95:.6;c.beginPath();c.moveTo(x*W,y*H-s*1.600);c.quadraticCurveTo(x*W,y*H,x*W+s*1.600,y*H);c.quadraticCurveTo(x*W,y*H,x*W,y*H+s*1.600);c.quadraticCurveTo(x*W,y*H,x*W-s*1.600,y*H);c.quadraticCurveTo(x*W,y*H,x*W,y*H-s*1.600);c.fill()}
 const lw=Math.min(W,H)*.036,rx=Math.min(W*.49,H*.95)-lw/2,ry=H*.66,cy=H*.84;c.lineWidth=lw+.8;c.globalAlpha=.9;
 for(let i=0;i<STRIPES;i++){const n=save.stripes[i],e=[W/2,cy,Math.max(1,rx-i*lw),ry-i*lw,0,Math.PI];
  if(!n){if(i===save.stripes.length){c.globalAlpha=.4;c.strokeStyle='#fff';c.setLineDash([2,lw*.9]);c.lineCap='round';c.lineWidth=lw*.3;c.beginPath();c.ellipse(...e,TAU);c.stroke();c.setLineDash([]);c.lineCap='butt'}break}
  c.strokeStyle=COL[n][0];c.beginPath();c.ellipse(...e,Math.PI+Math.PI*(i===save.stripes.length-1?grow:1));c.stroke()}
 c.globalAlpha=1;const h=HILL[k];const q=Math.min(W*.3,H*.24);lump(c,W*.06,H*.93,q,.75,h[0]);lump(c,W*.06,H*.96,q*.9,.7,h[1]);lump(c,W*.95,H*.92,q*1.070,.75,h[2]);lump(c,W*.95,H*.955,q*.93,.7,h[3])}

// ---- cloud pictures, drawn once
let art={};function sprites(){art={};for(const n of names){const r=46*S,p=document.createElement('canvas');p.width=p.height=r*3*dpr;const c=p.getContext('2d');c.setTransform(dpr,0,0,dpr,r*1.500*dpr,r*1.500*dpr);
 lump(c,0,r*.05,r*1.050,.66,'#fff');lump(c,0,r*.05,r*.95,.62,COL[n][0]);lump(c,-r*.08,-r*.12,r*.66,.5,COL[n][1]);
 c.strokeStyle='#fff';c.lineWidth=r*.07;c.lineCap='round';c.beginPath();c.arc(r*.3,r*.02,r*.26,-.6,2.200);c.stroke();c.beginPath();c.arc(-r*.36,r*.12,r*.17,.6,3);c.stroke();art[n]=p}
 // the lucky one: three colours at once
 const r=46*S,p=document.createElement('canvas');p.width=p.height=r*3*dpr;const c=p.getContext('2d');c.setTransform(dpr,0,0,dpr,r*1.500*dpr,r*1.500*dpr);lump(c,0,r*.05,r*1.080,.68,'#fff');
 const g=c.createLinearGradient(-r,0,r,0);['red','orange','yellow','mint','blue','purple'].forEach((n,i)=>g.addColorStop(i/5,COL[n][0]));lump(c,0,r*.05,r*.95,.62,g);c.fillStyle='#fff';
 for(const[x,y,s]of[[-.3,-.1,.26],[.25,.12,.32],[.42,-.24,.18]]){c.beginPath();c.moveTo(x*r,(y-s)*r);c.quadraticCurveTo(x*r,y*r,(x+s)*r,y*r);c.quadraticCurveTo(x*r,y*r,x*r,(y+s)*r);c.quadraticCurveTo(x*r,y*r,(x-s)*r,y*r);c.quadraticCurveTo(x*r,y*r,x*r,(y-s)*r);c.fill()}
 art.rainbow=p}

// ---- state
const cone={x:0,y:0,tx:0,ty:0,held:false,spin:0,wob:0,full:0,eating:false,idle:0};let bits=[],clouds=[],carrots=[],dust=[],played=false,face0='sad',faceT=0,mode='catch',carrotIn=5,clock=0;
const homeX=()=>W-58*S,homeY=()=>H-74*S;
const candyR=()=>bits.length?(20+bits.length*4.600)*S:0;
const base=()=>cone.full?'want':save.stripes.length+save.rounds*2>=1?'smile':'sad';
function face(n,s){uni.dataset.face=n;faceT=s}
const jump=()=>{uni.classList.remove('jump');void uni.getBoundingClientRect();uni.classList.add('jump')};
uni.addEventListener('animationend',e=>{if(e.target===uni)uni.classList.remove('jump')});
function puffs(x,y,n,cols,sp=150,kind='dot'){if(calm)n=Math.ceil(n/3);for(let i=0;i<n&&dust.length<260;i++){const a=rnd(0,TAU),v=rnd(.3,1)*sp*S;dust.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-(kind==='heart'?80*S:0),t:0,life:rnd(.6,1.300)*(kind==='confetti'?2.200:1),r:rnd(4,9)*S,c:pick(cols),kind,a:rnd(0,TAU)})}}
function newCloud(first){const left=Math.random()<.5,z=rnd(.85,1.200),top=70*S,bot=Math.max(top+90*S,H*.56);let y=rnd(top,bot);for(let k=0;k<6&&clouds.some(c=>Math.abs(c.y-y)<44*S&&(first||Math.abs(c.x-(left?0:W))<90*S));k++)y=rnd(top,bot);
 clouds.push({x:first?rnd(W*.1,W*.9):left?-60*S:W+60*S,y,v:(left?1:-1)*rnd(16,34)*S,n:Math.random()<.07&&!clouds.some(c=>c.n==='rainbow')?'rainbow':Math.random()<.45?wish:pick(names),z,p:rnd(0,TAU),got:0})}
// She would like one colour more than the others. Any candy is fine; that one brings a butterfly.
let wish='pink';function newWish(){wish=pick(names.filter(n=>n!==wish));bubble.style.setProperty('--w1',COL[wish][0]);bubble.style.setProperty('--w2',COL[wish][1])}
// At two and at five stripes a friend floats in, hungry too, and stays until fed.
function visit(){const n=save.stripes.length;if(guest||(n!==2&&n!==5))return;const k=Object.keys(ART.pals),left=k.filter(x=>!save.friends.includes(x));guest=pick(left.length?left:k);
 pal.innerHTML=ART.pals[guest];pal.classList.add('away');pal.removeAttribute('hidden');void pal.getBoundingClientRect();pal.classList.remove('away');seat();Sound.giggle()}
function bye(){guest=null;pal.classList.remove('yum');pal.classList.add('away')}
const hungry=()=>guest?palMouth:mouth;

function reset(){cone.x=cone.tx=homeX();cone.y=cone.ty=homeY();cone.held=false}
addEventListener('resize',()=>{const o=W;size();sprites();if(o)for(const c of clouds)c.x*=W/o;if(!cone.held)reset()});
newWish();size();sprites();reset();visit();for(let i=0;i<7;i++)newCloud(true);face(base(),0);

// ---- fingers
// The way back to the other games shows before the first touch and after a while without one.
const cv=$('fx');let lead=null,quiet=0;
cv.addEventListener('pointerdown',e=>{Sound.wake();document.body.dataset.s='play';quiet=0;if(mode==='dress')return openBox(false);if(lead!==null||mode!=='catch')return;
 lead=e.pointerId;try{cv.setPointerCapture(lead)}catch{}
 const tap=!cone.full&&inside(uni,e,.5);cone.press={x:e.clientX,y:e.clientY,t:clock,uni:inside(uni,e,.62),bun:inside(bunny,e,1)};
 if(cone.eating)return;cone.held=true;played=true;aim(e);if(tap)bubble.classList.remove('gone')});
const aim=e=>{cone.tx=Math.max(10,Math.min(W-10,e.clientX));cone.ty=Math.max(72*S+candyR()*1.750,Math.min(H-10,e.clientY))};
cv.addEventListener('pointermove',e=>{if(e.pointerId===lead&&cone.held)aim(e)});
const up=e=>{if(e.pointerId!==lead)return;lead=null;cone.held=false;cone.idle=0;Sound.wake();const p=cone.press;
 if(p&&clock-p.t<.35&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<14){if(p.bun){Sound.giggle();yum(.9)}else if(p.uni&&!cone.eating){Sound.giggle();face('joy',1.200);jump();puffs(mouth.x,mouth.y-uh*.3,8,['#ff5f9e','#ff9cc8'],140,'heart')}}};
cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
function inside(el,e,k){const r=el.getBoundingClientRect(),cx=r.x+r.width/2;return Math.abs(e.clientX-cx)<r.width/2*k&&e.clientY>r.y&&e.clientY<r.bottom}
document.addEventListener('gesturestart',e=>e.preventDefault());document.addEventListener('touchmove',e=>e.preventDefault(),{passive:false});
const snd=$('sound'),showSnd=()=>{snd.setAttribute('aria-pressed',save.sound);Sound.set(save.sound)};snd.onclick=()=>{save.sound=!save.sound;Sound.wake();showSnd();keep()};showSnd();
let yumT=0;function yum(s){yumT=s;bunny.classList.add('yum')}

// ---- a candy is eaten, a stripe grows, a rainbow is finished
const wait=s=>new Promise(r=>{timers.push([clock+s,r])});let timers=[];
async function eat(who){const at=who==='pal'?palMouth:mouth;cone.at=at;cone.eating=true;cone.held=false;bubble.classList.add('gone');const count={};let top=bits[0];for(const b of bits){count[b]=(count[b]||0)+1;if(count[b]>=(count[top]||0))top=b}
 if(who==='pal'){pal.classList.add('yum');face('smile',9)}else face('chew',9);while(bits.length){const g=bits.splice(-3);Sound.munch();puffs(at.x,at.y,10,g.map(n=>COL[n][0]),150);await wait(.42)}
 cone.full=0;face('joy',2.600);Sound.giggle();jump();puffs(at.x,at.y-uh*(who==='pal'?.08:.25),14,['#ff5f9e','#ff9cc8','#fff'],190,'heart');
 const granted=(count[wish]||0)>=count[top];if(granted)top=wish;save.stripes.push(top);if(granted){save.flies=[...save.flies,wish].slice(-STRIPES);puffs(at.x,at.y-uh*.2,16,['#ffe27a','#fff',COL[wish][0]],230,'star');Sound.wish()}
 if(who==='pal'&&!save.friends.includes(guest))save.friends.push(guest);keep();grow=0;Sound.full();await wait(1.500);
 cone.eating=false;cone.tx=homeX();cone.ty=homeY();if(lead!==null&&save.stripes.length<STRIPES)cone.held=true;// a finger that came down while she ate counts
 if(save.stripes.length>=STRIPES)party();else{if(who==='pal')bye();newWish();await wait(1);visit();seat();bubble.classList.remove('gone')}}
async function party(){mode='party';if(guest)bye();bubble.classList.add('gone');dance.innerHTML=save.friends.map(k=>`<svg viewBox="-125 -130 250 300">${ART.pals[k]}</svg>`).join('');face('joy',99);Sound.party();for(let i=0;i<5;i++){puffs(rnd(W*.15,W*.85),rnd(H*.15,H*.4),26,names.map(n=>COL[n][0]),260,'confetti');jump();yum(1);await wait(.62)}offer()}
function offer(){const pool=Object.keys(ART.items).filter(k=>!save.have.includes(k)).sort(()=>Math.random()-.5).slice(0,3);if(!pool.length)return again();
 gifts.innerHTML=pool.map(k=>`<button data-k="${k}" aria-label="${k.replace('-',' ')}"><svg viewBox="${ART.items[k].box}">${ART.items[k].art}</svg></button>`).join('');gifts.hidden=false;Sound.full()}
gifts.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||gifts.hidden)return;Sound.wake();gifts.hidden=true;const k=b.dataset.k;save.wear[ART.items[k].slot]=k;save.have.push(k);dress();again();dressBtn.classList.remove('new');void dressBtn.getBoundingClientRect();dressBtn.classList.add('new')});
async function again(){save.stripes=[];save.flies=[];save.rounds++;keep();newWish();seat();
 Sound.full();Sound.giggle();jump();puffs(mouth.x,mouth.y-uh*.3,40,['#ffe27a','#fff','#ff9cc8'],280,'star');face('joy',2.500);paintBack();await wait(1);dance.innerHTML='';mode='catch';bubble.classList.remove('gone')}

// ---- the dress-up box: what she has won, and the shapes of what is still to win
function layBox(){const n=box.children.length,top=box.offsetTop||12,bw=Math.min(W-84,760),bh=Math.max(150,H*.42);let best=0,cols=1;for(let c=3;c<=n;c++){const s=Math.min((bw-16)/c-6,(bh-16)/Math.ceil(n/c)-6,84);if(s>best){best=s;cols=c}}
 Object.assign(box.style,{gridTemplateColumns:`repeat(${cols},${best|0}px)`,gridAutoRows:(best|0)+'px',width:bw+'px',left:Math.max(12,(W-64-bw)/2)+'px',top:'calc(env(safe-area-inset-top,0px) + 12px)'})}
const marks=()=>{for(const b of box.children){const i=ART.items[b.dataset.k];b.setAttribute('aria-pressed',i.slot==='mane'?(save.wear.mane||'mane-pink')===b.dataset.k:save.wear[i.slot]===b.dataset.k)}};
function openBox(on){if(on&&(mode!=='catch'||cone.eating))return;mode=on?'dress':'catch';box.hidden=!on;dressBtn.setAttribute('aria-expanded',on);dressBtn.classList.remove('new');bubble.classList.toggle('gone',on);if(!on)return;cone.held=false;lead=null;document.body.dataset.s='play';
 const order=['mane','head','eyes','neck','back'],all=Object.keys(ART.items).sort((a,b)=>order.indexOf(ART.items[a].slot)-order.indexOf(ART.items[b].slot));
 box.innerHTML=all.map(k=>`<button data-k="${k}" aria-label="${k.replace('-',' ')}" ${save.have.includes(k)?'':'disabled'}><svg viewBox="${ART.items[k].box}">${ART.items[k].art}</svg></button>`).join('');layBox();marks()}
dressBtn.onclick=()=>{Sound.wake();quiet=0;Sound.pop(4);openBox(box.hidden)};
box.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;quiet=0;const k=b.dataset.k,s=ART.items[k].slot;if(save.wear[s]===k&&s!=='mane')delete save.wear[s];else save.wear[s]=k;keep();dress();marks();Sound.pop(2+Math.random()*5|0);face('joy',1);puffs(mouth.x,mouth.y-uh*.25,8,['#ffe27a','#fff','#ff9cc8'],170,'star')});

// ---- each frame
function step(dt){clock+=dt;if(lead===null&&mode!=='dress'&&(quiet+=dt)>8)document.body.dataset.s='title';for(let i=timers.length;i--;)if(timers[i][0]<=clock)timers.splice(i,1)[0][1]();
 if(faceT>0&&(faceT-=dt)<=0)uni.dataset.face=base();if(yumT>0&&(yumT-=dt)<=0)bunny.classList.remove('yum');
 if(grow<1){grow=Math.min(1,grow+dt/1.200);paintBack()}
 if(cone.eating){cone.tx=cone.at.x+6*S;cone.ty=cone.at.y+candyR()*.9+44*S}
 else if(!cone.held){cone.idle+=dt;if(cone.full&&cone.idle>2.500){const m=hungry();cone.tx=m.x;cone.ty=m.y+candyR()+30*S}else if(cone.idle>.25){cone.tx=homeX();cone.ty=homeY()-(cone.full?20*S:0)}}
 const f=1-Math.exp(-dt*(cone.held?22:5)),ox=cone.x;cone.x+=(cone.tx-cone.x)*f;cone.y+=(cone.ty-cone.y)*f;cone.wob+=((cone.x-ox)/Math.max(dt,.001)*.0006-cone.wob)*.15;cone.wob=Math.max(-.5,Math.min(.5,cone.wob));cone.spin*=Math.exp(-dt*2.500);cone.ang=(cone.ang||0)+cone.spin*dt;
 // the middle of the candy, a stick's length above the finger
 const hx=cone.x+Math.sin(cone.wob)*60*S,hy=cone.y-62*S-candyR()*.75;cone.hx=hx;cone.hy=hy;
 if(cone.full&&!cone.eating){cone.full+=dt;if(guest&&Math.hypot(hx-palMouth.x,hy-palMouth.y)<candyR()+30*S)eat('pal');else if(Math.hypot(hx-mouth.x,hy-mouth.y)<candyR()+(guest?24:58)*S)eat();else if(Math.random()<dt*9)puffs(hx+rnd(-1,1)*candyR(),hy+rnd(-1,1)*candyR(),1,['#fff','#ffe27a'],40,'star')}
 const reach=candyR()+34*S,can=mode==='catch'&&cone.held&&!cone.full&&!cone.eating;
 for(let i=clouds.length;i--;){const c=clouds[i];c.p+=dt;
  if(c.got){c.got+=dt*2.800;c.a+=dt*9;const k=Math.max(0,1-c.got+1),r=c.d*k;c.x=hx+Math.cos(c.a)*r;c.y=hy+Math.sin(c.a)*r*.8;if(c.got>=2){clouds.splice(i,1);if(bits.length<NEED&&!cone.eating){if(c.n==='rainbow')for(let j=0;j<2&&bits.length<NEED-1;j++)bits.push(pick(names));if(c.n==='rainbow')puffs(hx,hy,16,['#ffe27a','#fff'],240,'star');bits.push(c.n==='rainbow'?pick(names):c.n);c.n=bits[bits.length-1];cone.spin+=7;Sound.pop(bits.length-1);puffs(hx,hy,7,[COL[c.n][0],'#fff'],130);if(bits.length>=NEED){cone.full=.001;face('want',99);Sound.full();puffs(hx,hy,18,['#fff','#ffe27a'],220,'star')}}}continue}
  c.x+=c.v*dt;const d=Math.hypot(c.x-hx,c.y-hy);if(can&&d<reach+c.z*26*S&&bits.length+clouds.filter(q=>q.got).length<NEED){c.got=1;c.d=d;c.a=Math.atan2((c.y-hy)/.8,c.x-hx)}
  if(c.x<-80*S||c.x>W+80*S)clouds.splice(i,1)}
 while(clouds.filter(c=>!c.got).length<(W>H?11:8))newCloud(false);
 carrotIn-=dt;if(carrotIn<0&&mode==='catch'&&carrots.length<2){carrotIn=rnd(7,13);const l=Math.random()<.5;carrots.push({x:l?-40*S:W+40*S,y:rnd(H*.16,H*.5),v:(l?1:-1)*rnd(28,42)*S,a:rnd(0,TAU),t:0,go:0})}
 for(let i=carrots.length;i--;){const c=carrots[i];c.t+=dt;if(c.go){c.go+=dt*1.300;const k=Math.min(1,c.go-1);c.x=c.sx+(bun.x-c.sx)*k;c.y=c.sy+(bun.y-c.sy)*k-Math.sin(k*Math.PI)*H*.16;c.a+=dt*9;if(k>=1){carrots.splice(i,1);yum(1.700);[0,.2,.4,.6].forEach(t=>Sound.crunch(t,2400,.22));puffs(bun.x,bun.y,8,['#ff8a3d','#ffb27a'],110)}continue}
  c.x+=c.v*dt;c.a+=dt*.7*Math.sign(c.v);if(mode==='catch'&&cone.held&&Math.hypot(c.x-hx,c.y-hy)<reach+14*S||Math.hypot(c.x-cone.x,c.y-cone.y)<34*S&&cone.held){c.go=1;c.sx=c.x;c.sy=c.y;Sound.ick();if(!cone.eating)face('ick',1.300);puffs(c.x,c.y,6,['#fff'],140)}
  if(c.x<-70*S||c.x>W+70*S)carrots.splice(i,1)}
 for(let i=dust.length;i--;){const p=dust[i];p.t+=dt;if(p.t>p.life){dust.splice(i,1);continue}p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=1-dt*1.500;p.vy=p.vy*(1-dt*1.500)+(p.kind==='confetti'?190:p.kind==='heart'?-60:60)*S*dt;p.a+=dt*4}
 // she watches the stick, or a carrot
 const w=carrots[0]&&!cone.held?carrots[0]:{x:hx,y:hy},ex=mouth.x,ey=mouth.y-uh*.13,l=Math.hypot(w.x-ex,w.y-ey)||1;for(const p of eyes)p.setAttribute('transform',`translate(${((w.x-ex)/l*6).toFixed(1)} ${((w.y-ey)/l*7).toFixed(1)})`)}
const eyes=[...uni.querySelectorAll('.pupil')];

function draw(){const c=fx;c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,H);
 for(const q of clouds){const r=46*S*3*q.z*(q.got?Math.max(.35,1-(q.got-1)*.65):1);c.drawImage(art[q.n],q.x-r/2,q.y-r/2+(q.got?0:Math.sin(q.p*1.300)*5*S),r,r)}
 save.flies.forEach((n,i)=>{const t=clock*(.34+i*.031)+i*2.100,x=W/2+Math.sin(t*1.300+i)*W*.4,y=H*.3+Math.sin(t*2.100)*H*.13+i*6*S,f=.35+.65*Math.abs(Math.sin(clock*9+i));c.save();c.translate(x,y);c.rotate(Math.cos(t*1.300+i)*.35);c.scale(1.500,1.500);c.strokeStyle='#fff';c.lineWidth=2.500*S;for(const s of[-1,1]){c.save();c.scale(s*f,1);for(const[a,b,w,h,col]of[[11,-7,11,10,0],[9,7,8,8,1]]){c.beginPath();c.ellipse(a*S,b*S,w*S,h*S,-.5,0,TAU);c.fillStyle=COL[n][col];c.fill();c.stroke()}c.restore()}c.fillStyle='#5b3a7a';c.beginPath();c.ellipse(0,0,2.800*S,11*S,0,0,TAU);c.fill();c.restore()});
 for(const q of carrots){const h=92*S;c.save();c.translate(q.x,q.y+(q.go?0:Math.sin(q.t*2)*6*S));c.rotate(q.a);if(carrotImg.complete&&carrotImg.naturalWidth)c.drawImage(carrotImg,-h*.31,-h*.55,h*.625,h);c.restore()}
 if(mode==='catch'){
 // stick
 const R=candyR();c.save();c.translate(cone.x,cone.y+(cone.held||cone.eating?0:Math.sin(clock*2.500)*4*S));c.rotate(cone.wob);
 if(cone.full&&!cone.eating){const g=c.createRadialGradient(0,-62*S-R*.75,R*.5,0,-62*S-R*.75,R*2);g.addColorStop(0,'rgba(255,255,255,.85)');g.addColorStop(1,'rgba(255,240,190,0)');c.fillStyle=g;c.fillRect(-R*2,-62*S-R*2.750,R*4,R*4)}
 c.beginPath();c.moveTo(-17*S,-64*S);c.lineTo(17*S,-64*S);c.lineTo(5*S,26*S);c.quadraticCurveTo(0,32*S,-5*S,26*S);c.closePath();c.fillStyle='#fff';c.fill();c.strokeStyle='#b79be0';c.lineWidth=3*S;c.lineJoin='round';c.stroke();
 c.save();c.clip();c.strokeStyle='#ff77b4';c.lineWidth=9*S;for(let i=0;i<4;i++){c.beginPath();c.moveTo(-24*S,(-44+i*24)*S);c.lineTo(24*S,(-60+i*24)*S);c.stroke()}c.restore();
 if(!R){c.beginPath();c.ellipse(0,-64*S,17*S,5*S,0,0,TAU);c.fillStyle='#e3d5f7';c.fill();c.lineWidth=2.500*S;c.strokeStyle='#b79be0';c.stroke()}
 else{c.translate(0,-62*S-R*.75);const p=cone.full?1+Math.sin(cone.full*7)*.035:1;c.scale(p,p);const at=i=>{const a=i*2.400+cone.ang,d=i?R*.5*Math.sqrt(i/NEED)+R*.12:0;return[Math.cos(a)*d,Math.sin(a)*d*.9]};
  const br=i=>R*(bits.length<3?.92:.66);bits.forEach((n,i)=>{const[x,y]=at(i);lump(c,x,y,br(i)+4*S,1,'#fff')});bits.forEach((n,i)=>{const[x,y]=at(i),b=br(i);lump(c,x,y,b,.96,COL[n][0]);lump(c,x-b*.12,y-b*.16,b*.6,.9,COL[n][1])});
  c.strokeStyle='rgba(255,255,255,.8)';c.lineWidth=4*S;c.lineCap='round';c.beginPath();c.arc(0,0,R*.62,.3+cone.ang*.5,1.900+cone.ang*.5);c.stroke();c.beginPath();c.arc(0,0,R*.34,3.400+cone.ang*.5,5.200+cone.ang*.5);c.stroke()}
 c.restore();
 // a hand shows what to do until the first touch
 if(!played){const k=(clock%2.600)/2.600,e=k<.7?1-(1-k/.7)**3:1,x=homeX()+(W*.42-homeX())*e,y=homeY()+(H*.36-homeY())*e;c.globalAlpha=k>.85?(1-k)/.15:Math.min(1,k*8);c.fillStyle='#fff';c.strokeStyle='#7a4b9a';c.lineWidth=3*S;c.lineJoin='round';c.save();c.translate(x,y);c.scale(S*1.300,S*1.300);c.beginPath();c.moveTo(-6,0);c.arc(0,0,6,Math.PI,0);c.lineTo(6,18);c.quadraticCurveTo(24,16,26,26);c.lineTo(24,42);c.quadraticCurveTo(20,54,6,54);c.quadraticCurveTo(-8,54,-14,40);c.lineTo(-20,28);c.quadraticCurveTo(-16,20,-6,28);c.closePath();c.fill();c.stroke();c.restore();c.globalAlpha=1}}
 for(const p of dust){c.globalAlpha=Math.min(1,(1-p.t/p.life)*2);c.fillStyle=p.c;c.save();c.translate(p.x,p.y);const r=p.r;c.beginPath();
  if(p.kind==='heart'){const h=r*1.700;c.moveTo(0,h);c.bezierCurveTo(-h*1.900,-h*.3,-h*.9,-h*1.500,0,-h*.5);c.bezierCurveTo(h*.9,-h*1.500,h*1.900,-h*.3,0,h)}
  else if(p.kind==='star'){const h=r*1.700;c.rotate(p.a*.3);c.moveTo(0,-h);c.quadraticCurveTo(0,0,h,0);c.quadraticCurveTo(0,0,0,h);c.quadraticCurveTo(0,0,-h,0);c.quadraticCurveTo(0,0,0,-h)}
  else if(p.kind==='confetti'){c.rotate(p.a);c.rect(-r,-r*.5,r*2,r)}else c.arc(0,0,r*(1-p.t/p.life*.6),0,TAU);c.fill();c.restore()}
 c.globalAlpha=1}
if(save.stripes.length>=STRIPES)party();
let last=0;requestAnimationFrame(function loop(t){const dt=Math.min(.05,(t-last)/1000||.016);last=t;step(dt);draw();Sound.music();requestAnimationFrame(loop)});
globalThis.game={hungry,guest:()=>guest,wish:()=>wish,clouds,carrots,cone,save,mouth:()=>mouth,mode:()=>mode,S:()=>S};
}
