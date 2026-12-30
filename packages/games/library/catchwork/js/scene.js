/* The land, the farm and the light on them. The ground is worked out once per farm into two textures
   (colour, and slope with shade); each frame then only lights them, so clouds can drift over and sails
   can throw turning shadows for very little work. */
(() => {
  const VS = '#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const HEAD = `#version 300 es
precision highp float;precision highp int;
uniform vec2 uRes;uniform vec2 uAt;uniform float uCell;uniform float uN;uniform float uRot;uniform float uDpr;
const float BW=.30;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.55+vn(p*2.03+17.)*.28+vn(p*4.1+31.)*.17;}
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
// from screen pixels (y down) to squares of the farm
vec2 toQ(vec2 px){return rot(px-uAt,-uRot)/uCell+uN*.5;}
float boxd(vec2 q,float r){vec2 d=abs(q-uN*.5)-(uN*.5+BW)+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
`;
  const BAKE = HEAD + `
uniform highp sampler2D uMap;uniform vec3 uA[12];uniform vec3 uB[12];uniform vec3 uC[12];uniform int uT[12];uniform int uFloor;uniform vec3 uF1;uniform vec3 uF2;uniform vec3 uBind;uniform float uSeed;
layout(location=0) out vec4 oCol;layout(location=1) out vec4 oNor;
int reg(vec2 c){if(c.x<0.||c.y<0.||c.x>=uN||c.y>=uN)return -1;return int(texelFetch(uMap,ivec2(c),0).r*255.+.5);}
vec2 h2(vec2 p){return vec2(h1(p),h1(p+37.7));}
// round lumps packed together, as leaves and bushes are: x how high, y which one
vec2 lumps(vec2 p){vec2 i=floor(p),f=p-i;float m=9.,id=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y);float d=length(g+.5+(h2(i+g)-.5)*.7-f);if(d<m){m=d;id=h1(i+g+5.);}}return vec2(sqrt(max(0.,1.-m*m*1.45)),id);}
// how far to the nearest hedge, in squares; below nothing is inside it
float hedge(vec2 q){
  q+=(vec2(vn(q*5.+3.),vn(q*5.+43.))-.5)*.05;vec2 k=abs(q-uN*.5)-uN*.5;float o=max(k.x,k.y);float ring=length(max(k-.02,0.));ring=o>0.?abs(max(ring,o)-.12)-.145:9.;if(o>0.)return ring;
  vec2 c=floor(q),f=q-c,ed=.5-abs(f-.5),sd=vec2(f.x<.5?-1.:1.,f.y<.5?-1.:1.);int r=reg(c);float e=9.;if(reg(c+vec2(sd.x,0.))!=r)e=ed.x;if(reg(c+vec2(0.,sd.y))!=r)e=min(e,ed.y);if(reg(c+sd)!=r)e=min(e,length(ed));return e-.082;
}
// what grows in a field: its colour, and how high it stands
vec3 crop(int t,vec2 q,vec3 a,vec3 b,vec3 c,out float h){
  vec3 k=a;
  if(t==1){float x=q.x*4.,u=fract(x)-.5,i=floor(x);vec2 l=lumps(vec2(x*1.5,q.y*7.+i*3.7));float row=smoothstep(.47,.30,abs(u));k=mix(b*(.8+.4*vn(q*30.)),mix(a*.82,a*1.12+.03,l.y),row*smoothstep(.12,.4,l.x));k=mix(k,c,row*smoothstep(.90,.99,l.x)*.55);h=row*(.03+.055*l.x);}
  else if(t==2){float u=abs(fract(q.x*5.)-.5);float n=fbm(q*vec2(16.,7.));k=mix(b,a,smoothstep(.42,.12,u))*(.84+.34*n);h=.07*smoothstep(.5,.05,u)+.035*n;}
  else if(t==3){float s=step(.5,fract(q.x*1.));float n=fbm(q*13.);k=mix(a,b,s*.45+.25*n);vec2 l=lumps(q*5.);k=mix(k,c,smoothstep(.955,.985,l.x)*step(.62,l.y));h=.035*vn(q*26.)+.02*n;}
  else if(t==4){vec2 p=q*3.;p.x+=.5*mod(floor(p.y),2.);vec2 i=floor(p),f=fract(p)-.5;float r=length(f),an=atan(f.y,f.x)+h1(i)*6.;float w=.40+.035*sin(an*5.);float in1=smoothstep(w+.03,w-.05,r);float leaf=.5+.5*sin(an*5.+r*15.);k=mix(b*(.8+.4*vn(q*25.)),mix(a*.78,a*1.15+.02,leaf*.5+.5*smoothstep(.4,.0,r)),in1);k=mix(k,c,smoothstep(.17,.05,r)*.7);h=in1*(.05+.07*sqrt(max(0.,1.-r*r*5.))+.014*leaf);}
  else if(t==5){float n=vn(q*vec2(34.,8.))*.6+vn(q*vec2(17.,30.)+9.)*.4;float tr=min(abs(fract(q.x)-.40),abs(fract(q.x)-.60));float cut=smoothstep(.035,.016,tr);k=mix(b,a,.25+.95*n);k=mix(k,b*.72,cut*.8);h=(.075+.05*n)*(1.-cut*.8);}
  else if(t==6){float x=q.x*3.,u=fract(x)-.5,i=floor(x);vec2 l=lumps(vec2(x*2.6,q.y*8.4+i*2.3));float row=smoothstep(.49,.33,abs(u));k=mix(b*(.85+.3*vn(q*22.)),mix(a*.80,mix(a,c,.55),l.y*l.x),row*smoothstep(.0,.3,l.x));h=row*(.05*sqrt(max(0.,1.-u*u*4.))+.05*l.x+.02);}
  else if(t==7){vec2 l=lumps(q*7.5);float on=smoothstep(.28,.5,l.x)*step(.10,l.y);k=mix(b*(.85+.3*vn(q*24.)),mix(a*.88,a*1.08+.02,l.y),on);k=mix(k,c,smoothstep(.93,.985,l.x)*on);h=.03+.055*l.x*on;}
  else{vec2 p=q*2.6;p.x+=.5*mod(floor(p.y),2.);vec2 i=floor(p),f=fract(p)-.5+(h2(i)-.5)*.2;float r=length(f),an=atan(f.y,f.x);float in1=smoothstep(.36,.32,r);vec2 l=lumps(q*9.);k=mix(b*.75,b*1.15,l.y*l.x);k=mix(k,a*(.80+.28*abs(sin(an*4.+h1(i)*6.))),in1);k=mix(k,c,smoothstep(.075,.05,r));h=max(.035*l.x,in1*.13*sqrt(max(0.,1.-r*r*7.)));}
  return k;
}
float paths(vec2 q){vec2 e=.5-abs(fract(q)-.5);return smoothstep(.034,.016,min(e.x,e.y));}
float cropsAt(vec2 q,out vec3 k){vec2 c=clamp(floor(q),0.,uN-1.);int r=max(reg(c),0);float h;float an=floor(h1(vec2(float(r)+2.,uSeed))*4.)*.785+(h1(vec2(float(r),uSeed+3.))-.5)*.3;k=crop(uT[r],rot(q+(vec2(vn(q*.9+float(r)*9.),vn(q*.9+40.))-.5)*.22,uT[r]==4||uT[r]>6?0.:an)+float(r)*.37,uA[r],uB[r],uC[r],h);return h;}
float height(vec2 q){float d=hedge(q);if(d<0.){float w=clamp(-d/.075,0.,1.);return .10+.13*sqrt(w)+.10*lumps(q*8.5).x;}vec3 k;return cropsAt(q,k)*(1.-.8*paths(q));}
// round things strewn about, none cut off by its neighbour: x how high, y which one. some: how many of the places are taken
vec2 strew(vec2 p,float some){vec2 i=floor(p),r=vec2(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=i+vec2(x,y);float z=h1(g+21.);if(z>some)continue;float w=.20+.26*h1(g+2.),an=0.;vec2 v=p-g-.5-(h2(g)-.5)*.6;an=atan(v.y,v.x);float d=length(v)/(w*(1.+.13*sin(an*3.+z*60.)+.07*sin(an*7.+z*90.)));if(d<1.){float h=sqrt(1.-d*d);if(h>r.x)r=vec2(h,z/some);}}return r;}
// the land around the farm, in css pixels: its colour, and how high it stands
vec3 land(vec2 p,out float h){
  float n=fbm(p*.012+uSeed),g=vn(rot(p,.6)*.47)*.55+vn(rot(p,-.4)*.21+9.)*.45;vec3 k=mix(uF1,uF2,smoothstep(.32,.68,n)*.75+.25*g);h=g*1.7+n*22.;
  if(uFloor==0){vec2 l=lumps(p*.055);float f=smoothstep(.965,.985,l.x)*step(.58,l.y)*smoothstep(.42,.6,vn(p*.011+4.));k=mix(k,l.y>.86?vec3(1.,.86,.36):l.y>.72?vec3(1.,.97,.9):vec3(.95,.62,.66),f);}
  else if(uFloor==1){vec2 l=strew(p*.021,.10);float s=smoothstep(.0,.25,l.x);k=mix(k,vec3(.80,.78,.71)*(.8+.35*vn(p*.12)),s);h+=8.*l.x*(.8+.4*vn(p*.12));}
  else if(uFloor==2){float u=abs(fract(rot(p,.35).x/26.)-.5);k*=.94+.10*smoothstep(.2,.34,u);}
  else if(uFloor==3){vec2 l=lumps(p*.105);float s=smoothstep(.42,.60,vn(p*.016+2.)*.72+vn(p*.05)*.18+l.y*.16);k=mix(k*(.93+.12*l.x),mix(vec3(.50,.32,.50),vec3(.74,.50,.68),l.y*.6+.4*l.x),s);h+=(1.5+s*3.5)*l.x;}
  else if(uFloor==4){float w=sin(p.x*.09+sin(p.y*.035)*2.2+n*14.);h+=w*1.1;k*=.985+.025*w;vec2 l=strew(p*.026,.13),b=lumps(p*.15);float s=smoothstep(.0,.3,l.x);k=mix(k,mix(vec3(.55,.62,.36),vec3(.74,.78,.50),b.y),s);h+=s*(5.*l.x+2.5*b.x);
    float e=dot(p-uRes*.5/uDpr*vec2(-1.,1.),normalize(vec2(1.,-.62)))-min(uRes.x,uRes.y)/uDpr*.30+9.*sin(p.y*.021+p.x*.012)+16.*(vn(p*.013)-.5);float sea=smoothstep(4.,-4.,e);vec3 wt=mix(vec3(.35,.66,.70),vec3(.13,.40,.52),smoothstep(0.,-120.,e));wt+=.10*smoothstep(.72,.9,vn(p*vec2(.03,.085)+3.));wt=mix(wt,vec3(.97),smoothstep(5.,1.,abs(e+7.+4.*vn(p*.08)))*.85);k=mix(k*mix(1.,.80,smoothstep(26.,4.,e)),wt,sea);h=mix(h,0.,sea);}
  else{vec2 l=strew(p*.03,.22),b=lumps(p*.13);float s=smoothstep(.0,.35,l.x);k=mix(k,mix(vec3(.20,.36,.30),vec3(.33,.52,.40),b.y),s);h+=s*(4.*l.x+2.5*b.x);}
  return k;
}
// trees stand about where the farm and the shore leave room; returns how high, and how deep in shade the ground is
float trees(vec2 p,out vec3 k,out float sh){
  float top=0.;sh=0.;k=vec3(0.);if(uFloor==4)return 0.;float G=uFloor==2?84.:118.;vec2 i=floor(p/G);
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=i+vec2(x,y);float z=h1(g+uSeed*.7+11.);if(z>(uFloor==2?.62:uFloor==0?.42:.26))continue;float r=(uFloor==2?17.:16.)+16.*h1(g+3.);vec2 c=(g+.5+(h2(g+uSeed)-.5)*(uFloor==2?.25:.6))*G;vec2 q=toQ((c+uRes*.5/uDpr)*uDpr);if(boxd(q,0.)*uCell/uDpr<r+5.)continue;
    float d=length(p-c),w=r*(1.+.09*sin(atan(p.y-c.y,p.x-c.x)*7.+z*40.));sh=max(sh,smoothstep(w+7.,w-7.,length(p-c-vec2(.62,.70)*r)));if(d<w){vec2 l=lumps((p-c)/r*3.2+z*50.);top=r*.75*sqrt(max(0.,1.-d*d/(w*w)))+r*.30*l.x;float a=h1(g+8.);k=mix(uFloor==5?vec3(.12,.24,.22):vec3(.24,.42,.20),uFloor==5?vec3(.18,.32,.27):vec3(.42,.58,.26),l.y*.6+.4*a);if(uFloor==0&&a>.72)k=mix(vec3(.90,.62,.68),vec3(1.,.84,.86),l.y);if(uFloor==2)k=mix(k,vec3(.86,.24,.18),step(.80,fract(l.y*7.))*smoothstep(.90,.97,l.x));if(uFloor==3)k=mix(k,vec3(.70,.56,.24),.6*a);}}
  return top;
}
float around(vec2 p,out vec3 k,out float sh){float h,t;vec3 kt;k=land(p,h);t=trees(p,kt,sh);if(t>0.){k=kt;sh*=.25;return h+8.+t;}return h;}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);vec2 q=toQ(px),p=(px-uRes*.5)/uDpr;float e=1.15/uCell;float d=boxd(q+(vec2(vn(q*5.+3.),vn(q*5.+43.))-.5)*.05,.12);float cover=smoothstep(e,-e,d+.06);
  vec3 col,t;float s,s2,ao;vec2 n;
  {float h0=around(p,col,s),hx=around(p+vec2(1.2,0.),t,s2),hy=around(p+vec2(0.,1.2),t,s2);n=-clamp(vec2(hx-h0,hy-h0)/1.2,-1.6,1.6)*.8;ao=(1.-.42*s)*(1.-.45*smoothstep(.34,-.10,boxd(q-vec2(.15,.19),.2)));}
  if(cover>0.){
    float k=.008+.6/uCell;vec2 g=vec2(height(q+vec2(k,0.))-height(q-vec2(k,0.)),height(q+vec2(0.,k))-height(q-vec2(0.,k)))/(2.*k);vec3 cl;float hd=hedge(q),cao=1.;
    if(hd<0.){vec2 l=lumps(q*8.5);cl=mix(vec3(.17,.33,.13),vec3(.36,.55,.22),l.y*.55+.45*l.x);vec2 m=abs(q-uN*.5)-uN*.5;if(max(m.x,m.y)>0.)cl=mix(cl,uBind,step(.80,l.y)*smoothstep(.90,.95,l.x));cl*=uFloor==5?vec3(.78,.9,.95):vec3(1.);cao=.66+.34*smoothstep(0.,.05,-hd);}
    else{cropsAt(q,cl);vec2 c=floor(q);int r=max(reg(c),0);float w=paths(q);cl=mix(cl,mix(uA[r]*.42,vec3(.42,.30,.17),.45),w*.72);cao=1.-.34*smoothstep(.075,.0,hd);cao*=1.-.40*smoothstep(.03,-.03,hedge(q-vec2(.055,.075)));}
    n=mix(n,-clamp(g,-2.,2.)*.62,cover);col=mix(col,cl,cover);ao=mix(ao,cao,cover);
  }
  oCol=vec4(clamp(col,0.,1.),cover);oNor=vec4(n*.22+.5,ao,1.);
}`;
  const LIGHT = HEAD + `
uniform sampler2D uCol;uniform sampler2D uNor;uniform sampler2D uMills;uniform float uTime;uniform vec3 uSun;uniform vec3 uAmb;uniform vec3 uLamp;uniform float uCloud;uniform vec4 uWave;uniform float uCalm;uniform float uFade;
out vec4 o;
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);ivec2 ip=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(uCol,ip,0),b=texelFetch(uNor,ip,0);vec3 base=a.rgb*a.rgb*(a.rgb*.305+.695);vec2 n=(b.xy-.5)/.22;float ao=b.z;
  vec2 q=toQ(px);float shade=1.,lit=0.,time=uCalm>.5?2.:uTime;vec2 c=floor(q);
  // every windmill throws the shadow of its tower and its turning sails to the right
  if(c.x>=-1.&&c.y>=-1.&&c.x<=uN+1.&&c.y<=uN)for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 k=c+vec2(i,j);if(k.x<0.||k.y<0.||k.x>=uN||k.y>=uN)continue;float v=texelFetch(uMills,ivec2(k),0).r;if(v<=0.)continue;
    vec2 z=q-k-vec2(.5,.71),D=vec2(.46,.20);float t=clamp(dot(z,D)/dot(D,D),0.,1.);float m=smoothstep(.05,-.05,length((z-D*t)*vec2(1.,1.25))-mix(.31,.17,t));
    vec2 w=rot((z-D*1.02)*vec2(1.,1.12),time*1.05+k.x*1.7+k.y*2.3);w=abs(w.x)>abs(w.y)?w:vec2(w.y,-w.x);w*=sign(w.x);m=max(m,.85*smoothstep(.025,-.025,max(abs(w.y-.035)-.055,abs(w.x-.25)-.22)));shade*=1.-.50*v*m;lit+=v*exp(-dot(z,z)*4.5);}
  // a gust runs out over the crops when a farm is finished
  if(uWave.w>0.&&uWave.w<1.){vec2 d=q-uWave.xy;float r=length(d);float R=uWave.w*(uN*1.7);float g=exp(-pow((r-R)*1.3,2.))*(1.-uWave.w);n+=normalize(d+1e-4)*g*1.5*sin((r-R)*5.+vn(q*3.)*3.);shade*=1.+.28*g;}
  // and a breath of wind all the time
  n+=vec2(.10,.04)*sin(dot(q,vec2(2.1,.9))-time*1.3+3.*vn(q*.7+time*.1))*a.a;
  n=rot(n,uRot);vec3 N=normalize(vec3(n,1.35));vec3 L=normalize(vec3(-.52,-.60,.72));
  float m=min(uRes.x,uRes.y);vec2 s=(px-uRes*.5)/m;
  float cl=smoothstep(.50,.66,fbm(s*1.25+vec2(time*.012,time*.005)+4.));float sun=1.-uCloud*cl;
  float dif=max(dot(N,L),0.)/L.z;float up=.72+.28*N.z;
  vec3 col=base*(uAmb*up*ao+uSun*sun*dif*mix(ao,1.,.25))*shade;
  col+=base*uLamp*lit*1.5;
  col*=1.-.22*smoothstep(.45,1.25,length(s*vec2(uRes.x<uRes.y?1.25:.72,.78)));
  col=col/(1.+max(vec3(0.),col-.75)*.55);col=pow(max(col,0.),vec3(1./2.2));col+=(h1(px+fract(uTime))-.5)/255.;o=vec4(col*uFade,1.);
}`;

  // Places: the land, the light, and what flowers in the outer hedge.
  const hex = (h) => Crops.rgb(h).map((v) => v / 255);
  const PLACES = [
    { floor: 0, f1: '#8fbf5a', f2: '#6fa548', bind: '#f7c9d2', sun: [.98, .90, .72], amb: [.44, .48, .52], cloud: .34 },
    { floor: 1, f1: '#b9c56a', f2: '#8faa55', bind: '#fff3dc', sun: [1.0, .92, .74], amb: [.44, .48, .54], cloud: .46 },
    { floor: 2, f1: '#7db353', f2: '#5c9742', bind: '#e2574a', sun: [1.02, .88, .64], amb: [.42, .45, .50], cloud: .30 },
    { floor: 3, f1: '#b7a65c', f2: '#8d8a4a', bind: '#d58ac0', sun: [1.06, .84, .60], amb: [.42, .42, .50], cloud: .42 },
    { floor: 4, f1: '#efdcae', f2: '#e0c78f', bind: '#fff6e0', sun: [.98, .91, .78], amb: [.44, .48, .56], cloud: .26 },
    { floor: 5, f1: '#4f7a68', f2: '#39604f', bind: '#dfe6ff', sun: [.40, .50, .78], amb: [.22, .27, .42], lamp: [1.0, .62, .26], cloud: .5 },
  ];

  class Scene {
    constructor(cv) {
      this.cv = cv; const gl = (this.gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' })); if (!gl) throw new Error('no webgl2');
      const prog = (fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); } gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); const u = {}; return { p, u: (n) => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n))) }; };
      this.setup = () => {
        this.bakeP = prog(BAKE); this.lightP = prog(LIGHT); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
        this.tCol = tex(); this.tNor = tex(); this.tMap = tex(); this.tCats = tex(); this.fb = gl.createFramebuffer(); this.size = ''; this.dirty = true;
      };
      this.setup();
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
      cv.addEventListener('webglcontextrestored', () => { this.lost = false; this.setup(); });
      this.press = new Float32Array(256); this.goal = new Float32Array(256); this.room = 2; this.wave = [0, 0, 0, -1]; this.calm = false; this.fade = 1; this.rot = 0; this.seed = 0;
    }
    // q: the farm, crops: what grows in each field, at: centre in css px, cell: css px
    lay(q, crops, room, seed) { this.q = q; this.crops = crops; this.room = room; this.seed = (seed >>> 0) % 97; this.dirty = true; this.press.fill(0); this.goal.fill(0); this.wave[3] = -1; }
    place(x, y, cell, rot = 0) { if (x !== this.x || y !== this.y || cell !== this.cell || rot !== this.rot) { this.x = x; this.y = y; this.cell = cell; this.rot = rot; this.dirty = true; } }
    mills(list, now) { this.goal.fill(0); for (const c of list) this.goal[c] = 1; if (now) this.press.set(this.goal); }
    ripple(c) { const n = this.q.n; this.wave = [c % n + .5, ((c / n) | 0) + .5, 0, 0]; }
    get busy() { if (this.wave[3] >= 0) return true; for (let i = 0; i < this.q.n ** 2; i++) if (Math.abs(this.goal[i] - this.press[i]) > .004) return true; return false; }
    common(P) { const gl = this.gl, d = this.dpr; gl.useProgram(P.p); gl.uniform2f(P.u('uRes'), this.cv.width, this.cv.height); gl.uniform2f(P.u('uAt'), this.x * d, this.y * d); gl.uniform1f(P.u('uCell'), this.cell * d); gl.uniform1f(P.u('uN'), this.q.n); gl.uniform1f(P.u('uRot'), this.rot); gl.uniform1f(P.u('uDpr'), d); }
    bake() {
      const gl = this.gl, { width: w, height: h } = this.cv, { q, crops } = this, R = PLACES[this.room]; this.dirty = false;
      if (this.size !== w + 'x' + h) { this.size = w + 'x' + h; for (const t of [this.tCol, this.tNor]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); } gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tCol, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.tNor, 0); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.viewport(0, 0, w, h); const P = this.bakeP; this.common(P);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tMap); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, q.n, q.n, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(q.reg)); gl.uniform1i(P.u('uMap'), 0);
      const F = Array.from({ length: 12 }, (_, i) => Crops.CROPS[crops[i] ?? 0]); for (const [u, k] of [['uA', 'a'], ['uB', 'b'], ['uC', 'c']]) gl.uniform3fv(P.u(u), F.flatMap((f) => hex(f[k]))); gl.uniform1iv(P.u('uT'), F.map((f) => f.t));
      gl.uniform1i(P.u('uFloor'), R.floor); gl.uniform3fv(P.u('uF1'), hex(R.f1)); gl.uniform3fv(P.u('uF2'), hex(R.f2)); gl.uniform3fv(P.u('uBind'), hex(R.bind)); gl.uniform1f(P.u('uSeed'), this.seed); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    resize(w, h) { const d = (this.dpr = Math.min(devicePixelRatio || 1, Math.sqrt(3.4e6 / (w * h)), 2.5)); const W = Math.round(w * d), H = Math.round(h * d); if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; } this.dirty = true; }
    frame(t, dt) {
      const gl = this.gl; if (this.lost || !this.q || !this.cell) return; if (this.dirty) this.bake(); const n = this.q.n, R = PLACES[this.room], P = this.lightP;
      for (let i = 0; i < n * n; i++) { const g = this.goal[i] - this.press[i]; this.press[i] = Math.abs(g) < .004 ? this.goal[i] : this.press[i] + g * Math.min(1, dt * (g > 0 ? 11 : 6)); }
      if (this.wave[3] >= 0) { this.wave[3] += dt / 1.5; if (this.wave[3] >= 1) this.wave[3] = -1; }
      gl.viewport(0, 0, this.cv.width, this.cv.height); this.common(P); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tCol); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tNor); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.tCats); const px = new Uint8Array(n * n); for (let i = 0; i < n * n; i++) px[i] = this.press[i] * 255; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, px);
      gl.uniform1i(P.u('uCol'), 0); gl.uniform1i(P.u('uNor'), 1); gl.uniform1i(P.u('uMills'), 2); gl.uniform1f(P.u('uTime'), t % 1000); gl.uniform3fv(P.u('uSun'), R.sun); gl.uniform3fv(P.u('uAmb'), R.amb); gl.uniform3fv(P.u('uLamp'), R.lamp || [0, 0, 0]); gl.uniform1f(P.u('uCloud'), R.cloud); gl.uniform4fv(P.u('uWave'), this.wave); gl.uniform1f(P.u('uCalm'), +this.calm); gl.uniform1f(P.u('uFade'), this.fade); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  globalThis.Scene = Scene;
})();
