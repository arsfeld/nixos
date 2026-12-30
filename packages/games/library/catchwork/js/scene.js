/* The floor, the quilt and the light on them. The cloth is worked out once per quilt into two
   textures (colour, and slope with shade); each frame then only lights them, so leaves can sway
   across the window and a cat can press its dent into the padding for very little work. */
(() => {
  const VS = '#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const HEAD = `#version 300 es
precision highp float;precision highp int;
uniform vec2 uRes;uniform vec2 uAt;uniform float uCell;uniform float uN;uniform float uRot;uniform float uDpr;
const float BW=.34;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.55+vn(p*2.03+17.)*.28+vn(p*4.1+31.)*.17;}
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
// from screen pixels (y down) to quilt squares
vec2 toQ(vec2 px){return rot(px-uAt,-uRot)/uCell+uN*.5;}
float boxd(vec2 q,float r){vec2 d=abs(q-uN*.5)-(uN*.5+BW)+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
`;
  const BAKE = HEAD + `
uniform highp sampler2D uMap;uniform vec3 uA[12];uniform vec3 uB[12];uniform vec3 uC[12];uniform int uT[12];uniform int uFloor;uniform vec3 uF1;uniform vec3 uF2;uniform vec3 uBind;uniform float uSeed;
layout(location=0) out vec4 oCol;layout(location=1) out vec4 oNor;
int reg(vec2 c){if(c.x<0.||c.y<0.||c.x>=uN||c.y>=uN)return -1;return int(texelFetch(uMap,ivec2(c),0).r*255.+.5);}
float aa;
float st(float d){return smoothstep(aa,-aa,d);} // inside where d<0
vec2 cellp(vec2 p,out vec2 id){id=floor(p);return fract(p)-.5;}
vec3 print(int t,vec2 q,vec3 a,vec3 b,vec3 c){
  vec3 k=a;vec2 id;
  if(t==1){vec2 s=step(.5,fract(q*3.));float w=s.x+s.y;k=w<.5?c:(w<1.5?mix(a,b,.72):a);k=mix(k,a,.12);}
  else if(t==2){vec2 f=cellp(rot(q,.785)*3.1,id);k=mix(a,b,st(length(f)-.21));}
  else if(t==3){float x=fract(q.x*4.);k=mix(a,b,st(abs(x-.5)-.24));k=mix(k,c,st(abs(abs(x-.5)-.36)-.03)*.8);}
  else if(t==4){vec2 f=cellp(q*2.05+vec2(0.,.5*mod(floor(q.x*2.05),2.)),id);f+=(vec2(h1(id),h1(id+9.))-.5)*.24;float an=atan(f.y,f.x)+h1(id+3.)*6.;float r=length(f);
    vec2 g=rot(f-vec2(.17,.19),.7);k=mix(k,c,st(length(g*vec2(1.,2.3))-.13)*.9);g=rot(f+vec2(.2,-.15),-.5);k=mix(k,c,st(length(g*vec2(1.,2.3))-.12)*.9);
    k=mix(k,b,st(r-.155-.05*cos(an*5.)));k=mix(k,vec3(.95,.72,.25),st(r-.055));}
  else if(t==5){vec2 f=abs(fract(q*1.5)-.5);k=mix(k,b,.55*st(f.x-.13));k=mix(k,b,.55*st(f.y-.13));k=mix(k,c,.6*st(abs(f.x-.3)-.035));k=mix(k,c,.6*st(abs(f.y-.3)-.035));k=mix(k,vec3(1.,.86,.6),.5*st(abs(f.x-.42)-.012)+.5*st(abs(f.y-.42)-.012));}
  else if(t==6){vec2 p=q*vec2(3.,3.4);float d=9.;for(int j=1;j>=0;j--){float y=floor(p.y)+float(j);vec2 z=vec2(fract(p.x+.5*mod(y,2.))-.5,p.y-y);float r=length(z);if(r<.56){d=r;if(j==1)break;}}k=mix(a,b,st(abs(d-.46)-.045));k=mix(k,b,.75*st(abs(d-.27)-.04));k=mix(k,c,.4*st(d-.12));}
  else if(t==7){vec2 f=cellp(rot(q,.785)*3.,id);float d=min(max(abs(f.x)-.2,abs(f.y)-.055),max(abs(f.y)-.2,abs(f.x)-.055));k=mix(a,b,st(d)*.92);}
  else if(t==8){vec2 f=cellp(q*2.6+vec2(.5*mod(floor(q.y*2.6),2.),0.),id);f=rot(f,h1(id)*6.28);float s=st(abs(f.x)-.02)*st(abs(f.y)-.24);for(int i=0;i<3;i++){float y=float(i)*.14-.14;s=max(s,st(length(vec2(abs(f.x)-.08,f.y-y)*vec2(1.,1.5))-.065));}k=mix(a,b,s*.85);k=mix(k,c,st(length(f-vec2(0.,.27))-.06));}
  else if(t==9){vec2 f=cellp(rot(q,.5)*2.5+vec2(0.,.5*mod(floor(rot(q,.5).x*2.5),2.)),id);f=rot(f,.6*sin(id.x*7.+id.y*3.));float w=.17*(1.-pow(abs(f.y)/.4,2.));float d=abs(f.x)-w;k=mix(a,mix(b,c,step(.5,h1(id))),st(d)*.9);k=mix(k,a,st(abs(f.x)-.014)*st(abs(f.y)-.33));}
  else if(t==10){vec2 f=cellp(q*2.7+vec2(.5*mod(floor(q.y*2.7),2.),0.),id);f=rot(f,h1(id)*1.2);float an=atan(f.x,-f.y);float m=.6283185;an=mod(an+m,2.*m)-m;vec2 z=length(f)*vec2(cos(an),abs(sin(an)));float d=dot(z-vec2(.2,0.),normalize(vec2(.62,.80)));k=mix(a,b,st(d*1.1));}
  else if(t==11){vec2 p=q*3.2;float z=abs(fract(p.x)-.5)*1.;float s=fract((p.y+z*1.)*2.);k=mix(a,b,st(abs(s-.5)-.2)*.8);k=mix(k,a*.7,st(abs(fract(p.x*2.)-.5)-.47)*0.);}
  else if(t==12){float x=fract(q.x*3.);k=mix(a,b,.75*st(abs(x-.5)-.035)*(.6+.4*step(.4,fract(q.y*9.))));float z=fract(q.x*3.+.5);k=mix(k,b,.35*st(abs(z-.5)-.02));}
  return k;
}
float prof(float e){float x=clamp(1.-e*2.,0.,1.);return 1.-pow(x,2.7);}
// how high the cloth or floor stands, in squares
float height(vec2 q,float d){
  if(d>0.){return -.55;}
  vec2 g=clamp(q,0.,uN);float inside=max(max(-q.x,q.x-uN),max(-q.y,q.y-uN));
  if(inside>0.){float w=clamp(-d/BW,0.,1.);float s=w*(1.-w)*4.;float along=(abs(q.x-uN*.5)>uN*.5)?q.y:q.x;return .02+.24*pow(max(s,0.),.55)+.02*sin(along*8.+3.*vn(q*2.));}
  vec2 c=floor(q);vec2 f=q-c;vec2 sd=vec2(f.x<.5?-1.:1.,f.y<.5?-1.:1.);vec2 e=.5-abs(f-.5);int r=reg(c);
  float dx=reg(c+vec2(sd.x,0.))==r?.42:1.,dy=reg(c+vec2(0.,sd.y))==r?.42:1.;
  float hx=1.-dx*(1.-prof(e.x)),hy=1.-dy*(1.-prof(e.y));float h=hx*hy*.30;
  // puckers: the cloth gathers along every line of stitching
  float px=(vn(vec2(q.y*8.5+c.x*13.,c.x*7.+sd.x*3.))-.5)*exp(-e.x*6.5)*dx,py=(vn(vec2(q.x*8.5+c.y*11.,c.y*5.+sd.y*3.))-.5)*exp(-e.y*6.5)*dy;
  h+=(px*min(1.,e.x*14.)+py*min(1.,e.y*14.))*.105;
  h+=(fbm(q*2.1+uSeed)-.5)*.10;
  return h;
}
float boards(vec2 p,float w,float len,out vec2 id){float x=p.x/w;id.x=floor(x);float o=h1(vec2(id.x,3.))*len;float y=(p.y+o)/len;id.y=floor(y);vec2 f=vec2(fract(x),fract(y));return min(min(f.x,1.-f.x)*w,min(f.y,1.-f.y)*len);}
vec3 wood(vec2 p,vec2 id,vec3 a,vec3 b){float t=h1(id*1.7+4.);vec2 g=vec2(p.x*1.+t*40.,p.y*.055+t*9.);float ring=fbm(g*vec2(.055,.6)*1.6);float grain=vn(vec2(p.x*.9+t*70.,p.y*.03));float line=sin((ring*22.+t*6.));vec3 c=mix(a,b,.28+.34*t+.16*line*ring+.16*(grain-.5));return c*(.94+.1*vn(vec2(p.x*2.6,p.y*.10)));}
vec4 floorAt(vec2 px,out float gap){ // px in css pixels
  vec2 id;gap=0.;vec3 c;
  if(uFloor==0||uFloor==3||uFloor==5){vec2 p=rot(px,uFloor==0?-.16:(uFloor==3?.12:-.09));float e=boards(p,uFloor==3?58.:66.,uFloor==5?620.:470.,id);c=wood(p,id,uF1,uF2);gap=smoothstep(2.4,.2,e);if(uFloor!=0){float wear=smoothstep(.60,.74,fbm(p*vec2(.05,.012)+id*3.));c=mix(uF1*(.93+.14*h1(id))*(.96+.08*vn(p*vec2(1.6,.06))),uF2,wear*.30);}}
  else if(uFloor==1){vec2 p=rot(px,.5)/74.;id=floor(p);vec2 f=fract(p);float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y))*74.;c=mod(id.x+id.y,2.)<.5?uF1:uF2;c*=.95+.09*h1(id)+.06*(fbm(p*4.+id*5.)-.5);gap=smoothstep(2.2,.4,e);c=mix(c,uF1*.55,gap*.5);}
  else if(uFloor==2){vec2 p=rot(px,.785)/36.;float w=4.;vec2 i=floor(p);float k=mod(i.x+i.y,2.*w);bool hor=mod(i.x-i.y,2.*w)<w; // herringbone
    vec2 u;if(hor){float s=mod(i.x-i.y,2.*w);id=vec2(i.x-s,i.y);u=vec2(p.y-i.y,(p.x-id.x)/w);}else{float s=mod(i.x-i.y,2.*w)-w;float t=w-1.-s;id=vec2(i.x,i.y-t)+.37;u=vec2(p.x-i.x,(p.y-(i.y-t))/w);}
    float e=min(min(u.x,1.-u.x)*36.,min(u.y,1.-u.y)*36.*w);c=wood(vec2(u.x*50.,u.y*180.),id,uF1,uF2);gap=smoothstep(1.8,.2,e);}
  else{vec2 p=px/62.;p.x+=.5*mod(floor(p.y),2.);id=floor(p);vec2 f=fract(p);float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y))*62.;c=mix(uF1,uF2,h1(id));c*=.9+.2*fbm(p*3.+id*7.);gap=smoothstep(3.4,1.,e);c=mix(c,uF1*.62+.12,gap*.8);}
  return vec4(c,1.);
}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);vec2 q=toQ(px);aa=.0;
  q+=(vec2(vn(q*1.3+5.),vn(q*1.3+25.))-.5)*.10*smoothstep(uN*.5-.1,uN*.5+BW,max(abs(q.x-uN*.5),abs(q.y-uN*.5)));
  float d=boxd(q,.16),e=1.15/uCell;float cover=smoothstep(e,-e,d);
  float gap;vec4 fl=floorAt((px-uRes*.5)/uDpr,gap);vec3 col=fl.rgb*(1.-.45*gap);
  // the quilt keeps light off the floor beside it, more to the lower right
  float sh=boxd(q-vec2(.20,.26),.3),near=boxd(q,.2);float ao=1.-.46*smoothstep(.85,-.25,sh)-.22*smoothstep(.22,-.02,near);
  vec2 n=vec2(0.);float hv=0.;
  if(cover>0.){
    float k=.012+.6/uCell;float h0=height(q,d);float hx=height(q+vec2(k,0.),boxd(q+vec2(k,0.),.16)),hy=height(q+vec2(0.,k),boxd(q+vec2(0.,k),.16)),hx2=height(q-vec2(k,0.),boxd(q-vec2(k,0.),.16)),hy2=height(q-vec2(0.,k),boxd(q-vec2(0.,k),.16));
    vec2 g=vec2(hx-hx2,hy-hy2)/(2.*k);g=clamp(g,-2.2,2.2);vec3 cl;float cao=1.;
    float inside=max(max(-q.x,q.x-uN),max(-q.y,q.y-uN));vec2 weave=q*uCell/uDpr*.9;float wv=sin(weave.x*3.14159)*sin(weave.y*3.14159);
    if(inside>0.){bool side=abs(q.x-uN*.5)>uN*.5&&abs(q.x-uN*.5)>abs(q.y-uN*.5);float al=side?q.y:q.x;aa=2.2*e;cl=mix(uBind,uBind*1.28+.03,.6*st(abs(fract(al*2.3+(side?q.x:q.y)*1.4)-.5)-.2));cao=.72+.28*smoothstep(.0,.12,inside);}
    else{
      vec2 c=floor(q),f=q-c;int r=reg(c);aa=e*(uT[r]==4||uT[r]==10?2.6:3.2)*.9;vec3 A=uA[r],B=uB[r],C=uC[r];
      vec2 w=q+(vec2(vn(q*1.7+float(r)*9.),vn(q*1.7+40.+float(r)*9.))-.5)*.10;cl=print(uT[r],rot(w,(h1(vec2(float(r),uSeed))-.5)*.12)+float(r)*.37,A,B,C);
      vec2 ed=.5-abs(f-.5);vec2 sd=vec2(f.x<.5?-1.:1.,f.y<.5?-1.:1.);bool bx=reg(c+vec2(sd.x,0.))!=r,by=reg(c+vec2(0.,sd.y))!=r;
      float dx=bx?1.:.42,dy=by?1.:.42;cao=1.-.50*dx*exp(-ed.x*(bx?15.:22.))-.50*dy*exp(-ed.y*(by?15.:22.));
      // stitching: a run of thread in the ditch, and a bright top-stitch just inside each patch
      float lum=dot(A,vec3(.3,.59,.11));vec3 th=lum>.55?A*.52:mix(A,vec3(1.,.95,.84),.80);float P=8.;
      for(int i=0;i<2;i++){float al=i==0?q.y:q.x,x=i==0?ed.x:ed.y;bool b=i==0?bx:by;float off=b?.082:.0;float dd=abs(x-off);float u=abs(fract(al*P+.25*float(r))-.5)/P;float s=max(dd-(b?.0135:.010),u-.0385);float m=smoothstep(e,-e,s);float other=i==0?ed.y:ed.x;bool ob=i==0?by:bx;if(ob&&other<off)m=0.;cl=mix(cl,b?th:mix(A,th,.55),m*(b?.95:.6));if(m>0.){cao=mix(cao,1.,m*.4);}float sh2=max(abs(x-off-.012)-.02,u-.043);cl*=1.-.16*smoothstep(2.*e,-e,sh2)*(1.-m);}
      // corner diagonals: a stitch can also meet a patch that touches only at the corner
      cl*=.975+.05*vn(q*uCell/uDpr*.35);
    }
    cl*=1.+.045*wv*smoothstep(28.,44.,uCell/uDpr);
    n=mix(n,-g,cover);col=mix(col,cl,cover);ao=mix(ao,cao,cover);hv=h0;
  }else{n=vec2(gap*.0);}
  oCol=vec4(col,cover);oNor=vec4(n*.22+.5,ao,clamp(hv+.5,0.,1.));
}`;
  const LIGHT = HEAD + `
uniform sampler2D uCol;uniform sampler2D uNor;uniform sampler2D uCats;uniform float uTime;uniform vec3 uSun;uniform vec3 uAmb;uniform vec3 uLamp;uniform float uLeaf;uniform float uPane;uniform vec4 uWave;uniform float uCalm;uniform float uFade;
out vec4 o;
float leaves(vec2 p,float t){float w=sin(t*.5)*.05+sin(t*.23+2.)*.07;vec2 a=p+vec2(w*(1.+p.y*.3),w*.4);float n=vn(rot(a,.4)*2.2+7.)*.6+vn(rot(a,-.5)*4.6+vec2(sin(t*.9)*.08,3.))*.4;return smoothstep(.36,.62,n);}
void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);ivec2 ip=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(uCol,ip,0),b=texelFetch(uNor,ip,0);vec3 base=a.rgb*a.rgb*(a.rgb*.305+.695);vec2 n=(b.xy-.5)/.22;float ao=b.z;
  vec2 q=toQ(px);float shade=1.;
  vec2 c=floor(q);
  if(c.x>=-1.&&c.y>=-1.&&c.x<=uN&&c.y<=uN)for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 k=c+vec2(i,j);if(k.x<0.||k.y<0.||k.x>=uN||k.y>=uN)continue;float v=texelFetch(uCats,ivec2(k),0).r;if(v<=0.)continue;
    vec2 d=q-k-vec2(.5,.56);float r=length(d*vec2(1.,1.12));float g=exp(-r*r*5.2)*v;n+=d*g*3.4*smoothstep(.9,.5,r);vec2 s=q-k-vec2(.60,.70);float z=length(s*vec2(1.,1.25));shade*=1.-.52*v*smoothstep(.62,.16,z);}
  if(uWave.w>0.&&uWave.w<1.){vec2 d=q-uWave.xy;float r=length(d);float R=uWave.w*(uN*1.7);float g=exp(-pow((r-R)*1.5,2.))*(1.-uWave.w)*a.a;n+=normalize(d+1e-4)*g*1.5*sin((r-R)*3.)*1.2;shade*=1.+.22*g;}
  n=rot(n,uRot);vec3 N=normalize(vec3(n,1.35));vec3 L=normalize(vec3(-.52,-.60,.72));
  float m=min(uRes.x,uRes.y);vec2 s=(px-uRes*.5)/m;
  // the window: slanted panes of sun with leaves moving in them
  vec2 w=rot(s,-.42);w.x+=w.y*.25;vec2 pn=vec2(w.x*1.55+.12,w.y*1.15+.05);vec2 pf=abs(fract(pn)-.5);float pane=smoothstep(.485,.43,pf.x)*smoothstep(.488,.445,pf.y);
  pane=mix(1.,pane,uPane);float lf=mix(1.,leaves(s*1.5+3.,uCalm>.5?2.:uTime),uLeaf);float sun=mix(.34,1.,pane*lf);
  float dif=max(dot(N,L),0.)/L.z;dif=mix(dif,1.,.10);float up=.72+.28*N.z;
  float rim=pow(1.-N.z,2.)*.5*a.a;
  vec3 col=base*(uAmb*up*ao+uSun*sun*dif*mix(ao,1.,.35))*shade;
  col+=base*uSun*rim*sun*.35;
  // the lamp, for the attic
  float ld=length((s-vec2(.30,-.52))*vec2(1.,.85));col+=base*uLamp*exp(-ld*ld*2.3)*max(dot(N,normalize(vec3(.42,-.72,.75))),0.)*1.3*ao*shade;
  col*=1.-.30*smoothstep(.45,1.25,length(s*vec2(uRes.x<uRes.y?1.25:.72,.78)));
  col=col/(1.+max(vec3(0.),col-.75)*.55);col=pow(max(col,0.),vec3(1./2.2));col+=(h1(px+fract(uTime))-.5)/255.;o=vec4(col*uFade,1.);
}`;

  // Rooms: the floor, the light, and the ink that reads on that floor.
  const hex = (h) => Cloth.rgb(h).map((v) => v / 255);
  const ROOMS = [
    { floor: 0, f1: '#d9a566', f2: '#a86e3a', bind: '#c8503f', sun: [1.02, .90, .70], amb: [.40, .42, .48], leaf: .85, pane: 1 },
    { floor: 1, f1: '#e9ddc2', f2: '#5f9a93', bind: '#e0a23a', sun: [.96, .92, .82], amb: [.44, .47, .50], leaf: .35, pane: 1 },
    { floor: 3, f1: '#3f6b55', f2: '#b9a27c', bind: '#e8b9a0', sun: [1.06, .94, .74], amb: [.42, .46, .46], leaf: .95, pane: .9 },
    { floor: 2, f1: '#8a4a2c', f2: '#5b2c1b', bind: '#2c4a5e', sun: [1.10, .84, .58], amb: [.42, .40, .44], leaf: .25, pane: 1 },
    { floor: 3, f1: '#7fa6c4', f2: '#e9e1cf', bind: '#f3e4cd', sun: [1.0, .90, .80], amb: [.42, .45, .52], leaf: .6, pane: 1 },
    { floor: 5, f1: '#4a4c68', f2: '#75697f', bind: '#d79a4a', sun: [.36, .44, .66], amb: [.34, .35, .50], lamp: [1.0, .66, .34], leaf: .5, pane: 1 },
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
    // q: the quilt, fab: fabric of each patch, at: centre in css px, cell: css px
    lay(q, fab, room, seed) { this.q = q; this.fab = fab; this.room = room; this.seed = (seed >>> 0) % 97; this.dirty = true; this.press.fill(0); this.goal.fill(0); this.wave[3] = -1; }
    place(x, y, cell, rot = 0) { if (x !== this.x || y !== this.y || cell !== this.cell || rot !== this.rot) { this.x = x; this.y = y; this.cell = cell; this.rot = rot; this.dirty = true; } }
    cats(list, now) { this.goal.fill(0); for (const c of list) this.goal[c] = 1; if (now) this.press.set(this.goal); }
    ripple(c) { const n = this.q.n; this.wave = [c % n + .5, ((c / n) | 0) + .5, 0, 0]; }
    get busy() { if (this.wave[3] >= 0) return true; for (let i = 0; i < this.q.n ** 2; i++) if (Math.abs(this.goal[i] - this.press[i]) > .004) return true; return false; }
    common(P) { const gl = this.gl, d = this.dpr; gl.useProgram(P.p); gl.uniform2f(P.u('uRes'), this.cv.width, this.cv.height); gl.uniform2f(P.u('uAt'), this.x * d, this.y * d); gl.uniform1f(P.u('uCell'), this.cell * d); gl.uniform1f(P.u('uN'), this.q.n); gl.uniform1f(P.u('uRot'), this.rot); gl.uniform1f(P.u('uDpr'), d); }
    bake() {
      const gl = this.gl, { width: w, height: h } = this.cv, { q, fab } = this, R = ROOMS[this.room]; this.dirty = false;
      if (this.size !== w + 'x' + h) { this.size = w + 'x' + h; for (const t of [this.tCol, this.tNor]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); } gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tCol, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.tNor, 0); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.viewport(0, 0, w, h); const P = this.bakeP; this.common(P);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tMap); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, q.n, q.n, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(q.reg)); gl.uniform1i(P.u('uMap'), 0);
      const F = Array.from({ length: 12 }, (_, i) => Cloth.FABRICS[fab[i] ?? 0]); for (const [u, k] of [['uA', 'a'], ['uB', 'b'], ['uC', 'c']]) gl.uniform3fv(P.u(u), F.flatMap((f) => hex(f[k]))); gl.uniform1iv(P.u('uT'), F.map((f) => f.t));
      gl.uniform1i(P.u('uFloor'), R.floor); gl.uniform3fv(P.u('uF1'), hex(R.f1)); gl.uniform3fv(P.u('uF2'), hex(R.f2)); gl.uniform3fv(P.u('uBind'), hex(R.bind)); gl.uniform1f(P.u('uSeed'), this.seed); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    resize(w, h) { const d = (this.dpr = Math.min(devicePixelRatio || 1, Math.sqrt(3.4e6 / (w * h)), 2.5)); const W = Math.round(w * d), H = Math.round(h * d); if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; } this.dirty = true; }
    frame(t, dt) {
      const gl = this.gl; if (this.lost || !this.q || !this.cell) return; if (this.dirty) this.bake(); const n = this.q.n, R = ROOMS[this.room], P = this.lightP;
      for (let i = 0; i < n * n; i++) { const g = this.goal[i] - this.press[i]; this.press[i] = Math.abs(g) < .004 ? this.goal[i] : this.press[i] + g * Math.min(1, dt * (g > 0 ? 11 : 6)); }
      if (this.wave[3] >= 0) { this.wave[3] += dt / 1.5; if (this.wave[3] >= 1) this.wave[3] = -1; }
      gl.viewport(0, 0, this.cv.width, this.cv.height); this.common(P); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tCol); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tNor); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.tCats); const px = new Uint8Array(n * n); for (let i = 0; i < n * n; i++) px[i] = this.press[i] * 255; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, px);
      gl.uniform1i(P.u('uCol'), 0); gl.uniform1i(P.u('uNor'), 1); gl.uniform1i(P.u('uCats'), 2); gl.uniform1f(P.u('uTime'), t % 1000); gl.uniform3fv(P.u('uSun'), R.sun); gl.uniform3fv(P.u('uAmb'), R.amb); gl.uniform3fv(P.u('uLamp'), R.lamp || [0, 0, 0]); gl.uniform1f(P.u('uLeaf'), R.leaf); gl.uniform1f(P.u('uPane'), R.pane); gl.uniform4fv(P.u('uWave'), this.wave); gl.uniform1f(P.u('uCalm'), +this.calm); gl.uniform1f(P.u('uFade'), this.fade); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  globalThis.Scene = Scene;
})();
