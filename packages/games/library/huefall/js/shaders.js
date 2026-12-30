// All GLSL lives here.
{
  const HF = globalThis.HF;
  const HEAD = `#version 300 es
precision highp float; precision highp int;
#define sat(x) clamp(x,0.,1.)
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
`;
  const FULL = `#version 300 es
in vec2 a; out vec2 uv; void main(){uv=a*.5+.5;gl_Position=vec4(a,0,1);}`;

  // ---------- Bottles ----------
  const BOTTLE_V = `#version 300 es
precision highp float;
in vec2 a; uniform vec2 uRes,uPos; uniform float uS,uAng,uH; out vec2 p;
void main(){
  p=vec2(a.x*1.0,mix(-.5,uH+1.05,a.y*.5+.5));
  float c=cos(uAng),s=sin(uAng);
  vec2 w=vec2(p.x*c+p.y*s,-p.x*s+p.y*c);
  vec2 q=vec2(uPos.x+uS*w.x,uPos.y-uS*w.y);
  gl_Position=vec4(q.x/uRes.x*2.-1.,1.-q.y/uRes.y*2.,0,1);
}`;
  const BOTTLE_F = HEAD + `
in vec2 p; out vec4 o;
uniform sampler2D uShape,uGlyph;
uniform vec4 uMap; // xmax, ymin, yspan, facet
uniform float uH,uPx,uG,uTime,uWave,uCap,uGlow,uSeed,uAlpha,uMouth,uFlash,uSymOn,uDim;
uniform vec3 uGlowCol,uCapCol,uSky;
uniform int uN,uStyle;
uniform float uLevel[7]; uniform vec2 uChord[7]; uniform vec4 uCol[7]; uniform float uSym[7]; uniform float uBase;
float box(vec2 q,vec2 b,float r){q=abs(q)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec4 over(vec4 a,vec4 b){return b+a*(1.-b.a);} // b on top of a, premultiplied
float glyph(vec2 q,float id){ if(abs(q.x)>.5||abs(q.y)>.5) return 0.; vec2 c=vec2(mod(id,4.),floor(id/4.)); return texture(uGlyph,(c+vec2(q.x+.5,.5-q.y))/4.).r; }
void main(){
  float ax=abs(p.x), px=uPx*.8;
  vec4 S=texture(uShape,vec2(ax/uMap.x,(p.y-uMap.y)/uMap.z));
  float r=max(S.b,.08), nx=clamp(p.x/r,-1.,1.);
  if(uMap.w>.5){ float f=(floor(nx*2.5+.5))/2.5; nx=mix(nx,f,.82); }
  float nz=sqrt(max(0.,1.-nx*nx)), ny=-S.a*.8;
  // the mouth is an ellipse seen from slightly above
  float rl=uMouth+.05, ry=.075;
  vec2 mq=vec2(p.x/rl,(p.y-uH)/ry); float ml=length(mq);
  float dO=min(S.r, p.y>uH-.1? (ml-1.)*ry*mix(1.,rl/ry,sat(abs(mq.x)/max(ml,.01)*abs(mq.x))):9.);
  dO+=max(ax-uMap.x,0.)+max(uMap.y-p.y,0.)+max(p.y-uMap.y-uMap.z,0.);
  float aO=smoothstep(px,-px,dO), aI=smoothstep(px,-px,S.g)*step(p.y,uH+.02);
  o=vec4(0);
  // halo
  float halo=exp(-max(dO,0.)*9.)*uGlow*(1.-smoothstep(.2,.4,max(dO,0.)))*mix(1.,.12,aO);
  o=vec4(uGlowCol*halo*.85,halo*.25);
  // back of the glass
  float fres=pow(1.-nz,2.2);
  vec4 back=vec4(mix(uSky*.55,vec3(1),.18+.3*fres),1.)*(.13+.24*fres);
  o=over(o,back*aO);
  // back half of the lip
  float ring=abs(ml-.86); float lipA=smoothstep(.2,.05,ring)*step(uH-.12,p.y);
  o=over(o,vec4(1)*lipA*.32*step(0.,mq.y));

  // ---- liquid ----
  if(uN>0 && aI>0.){
    vec2 up=vec2(-sin(uG),cos(uG)), tn=vec2(cos(uG),sin(uG));
    float s=dot(p,up), t=dot(p,tn);
    float topL=uLevel[uN-1]; vec2 tc=uChord[uN-1];
    float u=clamp((t-tc.x)/tc.y,-1.,1.), arc=sqrt(1.-u*u);
    float rip=uWave*(sin(t*9.-uTime*11.)*.6+sin(t*15.+uTime*8.)*.4)*.045;
    float e=min(.09,.17*tc.y);
    float front=topL-e*arc+rip, backE=topL+e*arc+rip*.6;
    float body=smoothstep(px,-px,s-front), disc=smoothstep(px,-px,s-backE)*(1.-body);
    vec3 c=uCol[0].rgb; float hid=uCol[0].a, lo=uBase, hi=uLevel[0]; vec2 ch=uChord[0]; float sy=uSym[0], edge=0.;
    for(int i=1;i<uN;i++){
      vec2 q=uChord[i-1]; float uu=clamp((t-q.x)/q.y,-1.,1.);
      float b=uLevel[i-1]-min(.09,.17*q.y)*sqrt(1.-uu*uu)*.9+uWave*sin(t*7.+uTime*6.+float(i))*.012;
      float k=smoothstep(-px,px,s-b);
      c=mix(c,uCol[i].rgb,k); hid=mix(hid,uCol[i].a,k);
      if(k>.5){lo=uLevel[i-1];hi=uLevel[i];ch=uChord[i];sy=uSym[i];}
      edge+=exp(-abs(s-b)*42.)*(s<b?1.:.35);
    }
    // hidden layers: smoky slate
    float smoke=fbm(p*3.2+vec2(uTime*.12,-uTime*.1)+uSeed);
    vec3 slate=mix(vec3(.13,.15,.25),vec3(.33,.37,.53),smoke);
    vec3 base=mix(c,slate,hid);
    // styles
    float live=1.-hid; vec3 glint=vec3(0);
    if(uStyle==1){ // stardust
      for(int k=0;k<2;k++){ float sc=11.+7.*float(k); vec2 g=p*sc+vec2(0,-uTime*.5*(1.+float(k)*.6))+uSeed*3.; vec2 id=floor(g); vec2 f=fract(g)-.5; vec2 h=h22(id)-.5; float d=length(f-h*.6);
        float tw=pow(.5+.5*sin(uTime*(2.+4.*h21(id+3.))+h.x*40.),6.); glint+=vec3(1.,.96,.85)*smoothstep(.16,.02,d)*tw*1.1; }
    } else if(uStyle==3){ // nebula
      vec2 q=p*2.1+uSeed; float w=fbm(q+vec2(fbm(q+uTime*.09),fbm(q-uTime*.07+4.))*1.9);
      base=mix(base*.8,mix(base,vec3(1),.38),smoothstep(.34,.7,w)*live+.4*hid);
      vec2 g=p*14.+uSeed; vec2 id=floor(g); glint+=smoothstep(.13,.0,length(fract(g)-.5-(h22(id)-.5)*.6))*step(.72,h21(id))*(.4+.6*sin(uTime*2.+h21(id)*30.));
    } else if(uStyle==4){ // pearl
      vec2 q=p*vec2(2.2,3.4)+uSeed; float w=sin((q.y+fbm(q+uTime*.1)*2.6)*4.2);
      base=mix(base,mix(base,vec3(1),.55),smoothstep(.1,.95,w)*.6*live);
      base+=.09*live*vec3(sin(nx*6.+w),sin(nx*6.+2.+w),sin(nx*6.+4.+w));
    }
    // volume lighting: deep colour at the rim, light passing through and gathering on the far side
    float lx=clamp(p.x/max(r-.062,.05),-1.,1.); if(uMap.w>.5) lx=mix(lx,nx,.6); float lz=sqrt(max(0.,1.-lx*lx));
    vec3 deep=base*base*.5+base*.12;
    vec3 col=mix(deep,base*1.04,smoothstep(.05,.86,lz));
    float gather=pow(sat(lx*.7+.36+ny*.2),2.6)*smoothstep(1.,.7,abs(lx));
    col=mix(col,mix(base,vec3(1),.46),gather*.66); col=mix(col,mix(base,vec3(1),.3),exp(-pow((lx+.12)*3.2,2.))*.22);
    col*=.9+.2*sat((s-lo)/max(hi-lo,.05));
    col=mix(col,mix(base,vec3(1),.5),sat(edge)*.34);
    col+=base*.18*exp(-(p.y-.1)*3.5); // light pooling in the base
    // bubbles
    { float dens=uStyle==2?.62:.16; float sc=uStyle==2?8.:6.; vec2 g=vec2(p.x*sc,(p.y-uTime*(uStyle==2?.55:.2))*sc)+uSeed; vec2 id=floor(g); vec2 h=h22(id);
      if(h.x<dens){ vec2 f=fract(g)-.5-(h-.5)*.5; f.x+=sin(uTime*2.+h.y*20.)*.08; float R=.07+.13*h21(id+9.); float d=length(f);
        float b=smoothstep(R,R-.05,d); float rim=b*smoothstep(R*.45,R,d); float hl=smoothstep(R*.4,0.,length(f-vec2(-.3,.3)*R));
        col+=(rim*.24+hl*.65*b)*live*(uStyle==2?1.:.7); } }
    col+=glint*live;
    // symbols
    float thick=hi-lo, gs=min(.44,thick*.78);
    if(hid>.02||uSymOn>.5){
      vec2 q=vec2(t-ch.x,s-(lo+hi)*.5+.05);
      if(hid>.02) col=mix(col,vec3(.86,.9,1.),glyph(q/max(gs,.01),15.)*hid*.85);
      if(uSymOn>.5&&hid<.98&&sy>-.5){ float gl=glyph(q/max(gs*.86,.01),sy); float lum=dot(base,vec3(.3,.59,.11)); col=mix(col,lum>.55?vec3(.08,.07,.18):vec3(1),gl*.72*live); }
    }
    // surface disc
    vec3 top=uCol[uN-1].rgb; float th=uCol[uN-1].a; top=mix(top,slate,th);
    vec2 dq=vec2(u,(s-topL)/max(e,.001)); float dl=length(vec2((t-tc.x)/tc.y,dq.y));
    vec3 dc=mix(mix(top,vec3(1),.34),mix(top,vec3(1),.1),sat(.5+dq.y*.5));
    dc+=uWave*.5*sin(dl*16.-uTime*15.)*exp(-dl*1.2)*.4;
    dc=mix(dc,mix(top,vec3(1),.72),smoothstep(.8,.97,dl)*.65);
    vec4 L=vec4(mix(col,dc,disc),1.)*sat(body+disc)*aI;
    float lineF=exp(-abs(s-front)*55.)*(1.-abs(u)*.4); L.rgb+=lineF*.3*mix(top,vec3(1),.7)*aI*step(s,front+.03);
    o=over(o,L*.985);
    // the thick base picks up the lowest colour
    vec3 bc=mix(uCol[0].rgb,slate,uCol[0].a);
    float bA=aO*(1.-aI)*smoothstep(.55,.0,p.y);
    o=over(o,vec4(mix(bc,vec3(1),.25+.4*sat(nx*.7+.2)),1.)*bA*.6);
  }
  // ---- front of the glass ----
  float wall=aO*(1.-smoothstep(px,-px,S.g+.004))*step(p.y,uH-.02);
  o=over(o,vec4(mix(uSky,vec3(1),.62),1.)*wall*(.2+.22*sat(-nx)+.1*sat(nx)));
  float rimL=smoothstep(.035,.0,abs(dO+.02)); o=over(o,vec4(1)*rimL*aO*(.26+.3*sat(-nx+.1)));
  float yy=smoothstep(.34,.62,p.y)*smoothstep(uH-.3,uH-.55,p.y);
  float k1=smoothstep(.12,.04,abs(nx+.6))*yy, k2=smoothstep(.04,.01,abs(nx+.36))*smoothstep(.9,1.2,p.y)*smoothstep(uH-.5,uH-.9,p.y);
  float k3=smoothstep(.055,.01,abs(nx-.8))*smoothstep(.3,.8,p.y)*smoothstep(uH-.6,uH-1.3,p.y);
  o=over(o,vec4(1)*aO*sat(k1*.6+k2*.26+k3*.32));
  float shoulder=sat(-ny*.0+S.a*-.9)*smoothstep(uH*.55,uH*.8,p.y)*smoothstep(uH-.12,uH-.3,p.y); o=over(o,vec4(1)*aO*shoulder*.16*smoothstep(-.2,-.7,nx));
  // front lip
  float lf=lipA*step(mq.y,0.); o=over(o,vec4(1)*lf*(.42+.35*smoothstep(.5,-.7,mq.x)));
  o.rgb+=uFlash*aO*vec3(1.)*(.55+.45*nz)*o.a;
  // ---- stopper ----
  if(uCap>.001){
    float off=(1.-uCap)*.95; vec2 q=p-vec2(0,uH+off); float w=uMouth*.93;
    float neck=box(q-vec2(0,-.1),vec2(w*.92,.14),.04), col=box(q-vec2(0,.07),vec2(w*1.16+.02,.075),.06);
    float R=clamp(w*.72,.2,.3); vec2 bq=q-vec2(0,.12+R*.86); float ball=length(bq)-R;
    float A=sat(uCap*3.);
    float n1=clamp(q.x/(w*1.16),-1.,1.);
    vec3 gold=mix(vec3(.55,.30,.10),vec3(1.,.83,.45),.5+.5*sin(n1*2.6-.9+1.4*0.)); gold=mix(gold,vec3(1.,.97,.82),smoothstep(.16,.0,abs(n1+.45))*.9);
    vec3 cork=mix(vec3(.62,.42,.26),vec3(.88,.68,.46),.5+.5*sqrt(max(0.,1.-n1*n1)))*(.86+.24*vn(q*40.));
    o=over(o,vec4(cork,1.)*smoothstep(px,-px,neck)*A*.95);
    vec3 N=vec3(bq/R,0.); N.z=sqrt(max(0.,1.-dot(N.xy,N.xy)));
    vec3 g=mix(uCapCol*uCapCol*.7,uCapCol,smoothstep(0.,.8,N.z)); g=mix(g,vec3(1),.5*pow(sat(dot(N,normalize(vec3(.55,-.6,.35)))),2.5));
    g+=smoothstep(.93,.985,dot(N,normalize(vec3(-.45,.55,.7))))*.9;
    o=over(o,vec4(g,1.)*smoothstep(px,-px,ball)*A);
    o=over(o,vec4(gold,1.)*smoothstep(px,-px,col)*A);
  }
  o*=uAlpha; o.rgb*=uDim;
}`;

  // ---------- Falling stream ----------
  const STREAM_V = `#version 300 es
precision highp float; in vec2 a; uniform vec2 uRes; uniform vec4 uBox; out vec2 q;
void main(){q=mix(uBox.xy,uBox.zw,a*.5+.5);gl_Position=vec4(q.x/uRes.x*2.-1.,1.-q.y/uRes.y*2.,0,1);}`;
  const STREAM_F = HEAD + `
in vec2 q; out vec4 o; uniform vec4 uP; uniform vec2 uHT; uniform float uW,uTime,uHidden; uniform vec3 uC;
void main(){
  float k=(q.y-uP.y)/max(uP.w-uP.y,1.); if(k<0.||k>1.02) discard;
  float x=mix(uP.x,uP.z,sqrt(sat(k)));
  float len=uP.w-uP.y;
  float w=uW*(1.-.34*sqrt(sat(k)))*(1.+.1*sin(q.y/uW*1.5-uTime*26.)+.06*sin(q.y/uW*3.1-uTime*39.));
  w*=smoothstep(0.,.55*uW/len+.001,uHT.x-k)*smoothstep(-.001,.8*uW/len,k-uHT.y+.02*step(uHT.y,.001));
  x+=sin(q.y/uW*.8-uTime*18.)*uW*.05*k;
  float n=(q.x-x)/max(w,.01), aa=1.2/max(w,1.);
  float A=smoothstep(1.+aa,1.-aa,abs(n)); if(A<=0.) discard;
  float z=sqrt(max(0.,1.-n*n));
  vec3 c=mix(uC*uC*.7+uC*.15,uC,smoothstep(0.,.7,z)); c=mix(c,vec3(1),.5*pow(sat(n*.6+.4),3.)); c+=smoothstep(.2,.05,abs(n+.42))*.55;
  o=vec4(c,1.)*A;
}`;

  // ---------- Sprites ----------
  const SPRITE_V = `#version 300 es
precision highp float; in vec2 a; in vec4 i0,i1; in vec4 i2; uniform vec2 uRes; out vec2 q; out vec4 c; flat out vec2 k;
void main(){float s=sin(i1.x),d=cos(i1.x);vec2 v=a*i0.zw;v=vec2(v.x*d-v.y*s,v.x*s+v.y*d)+i0.xy;q=a;c=i2;k=i1.yz;gl_Position=vec4(v.x/uRes.x*2.-1.,1.-v.y/uRes.y*2.,0,1);}`;
  const SPRITE_F = HEAD + `
in vec2 q; in vec4 c; flat in vec2 k; out vec4 o;
void main(){
  float d=length(q), A=0.; vec3 col=c.rgb; int t=int(k.x+.5);
  if(t==0){A=pow(sat(1.-d),2.2);}
  else if(t==1){A=smoothstep(1.,.86,d);float z=sqrt(max(0.,1.-d*d));col=mix(col*col*.8+col*.1,col,z);col+=smoothstep(.34,.1,length(q-vec2(-.34,-.38)))*.8;col=mix(col,vec3(1),.35*pow(sat(dot(q,vec2(.6,.6))),2.));}
  else if(t==2){A=smoothstep(1.,.9,max(abs(q.x),abs(q.y)));col*=.82+.3*(q.x*.5+.5);}
  else if(t==3){vec2 a=abs(q);float r=pow(a.x,.5)+pow(a.y,.5);A=smoothstep(1.,.55,r)+pow(sat(1.-d),4.)*.8;A=sat(A);col=mix(col,vec3(1),sat(1.-d*1.7));}
  else if(t==4){vec2 p=q*vec2(1.,1.25);float e=length(vec2(p.x,p.y+.18*p.x*p.x))-(.78-.28*smoothstep(-.1,.95,p.y));A=smoothstep(.06,-.06,e);col=mix(col*.86,mix(col,vec3(1),.35),q.y*.5+.5);}
  else if(t==5){A=smoothstep(.12,.0,abs(d-.84))*smoothstep(1.,.95,d);}
  else if(t==6){float rim=smoothstep(.2,.0,abs(d-.84));A=smoothstep(1.,.93,d)*(.13+rim*.6)+smoothstep(.22,.08,length(q-vec2(-.38,-.42)))*.75;A=sat(A);}
  else if(t==7){A=smoothstep(1.,.0,d);A*=A*(3.-2.*A);}
  else if(t==8){ // glass shelf
    float y=q.y; float ex=smoothstep(1.,.93,abs(q.x)); float top=smoothstep(-1.,-.7,y)*smoothstep(-.1,-.35,y); float face=smoothstep(-.42,-.3,y)*smoothstep(.55,.3,y);
    A=ex*sat(top*.32+face*.5+smoothstep(.12,.0,abs(y+.34))*.7); col=mix(col,vec3(1),smoothstep(.12,.0,abs(y+.34))*.8);}
  A*=c.a; o=vec4(col*A,A*(1.-k.y));
}`;

  // ---------- Painted worlds (drawn once into a texture) ----------
  const SCENE_F = HEAD + `
in vec2 uv; out vec4 o; uniform int uW; uniform float uAsp;
float tri(float x){return abs(fract(x)-.5)*2.;}
float r1(float x,float s){return vn(vec2(x,s))*.55+vn(vec2(x*2.3,s+3.))*.27+vn(vec2(x*5.1,s+7.))*.12+vn(vec2(x*11.,s+9.))*.06;}
float peaks(float x,float s){float v=0.,a=.55;for(int i=0;i<6;i++){float n=vn(vec2(x,s+float(i)*3.1));v+=a*(1.-abs(n*2.-1.));x=x*2.07+4.1;a*=.47;}return v;}
float pines(float x,float n,float s){float v=0.;for(int k=-2;k<=2;k++){float id=floor(x*n)+float(k);float c=(id+.5+(h11(id+s)-.5)*.8)/n;float h=.4+.6*h11(id*1.7+s);float d=abs(x-c)*n/(.85*h);float t=1.-d;v=max(v,h*(d<1.?t+.11*sin(t*30.)*(1.-t):0.));}return v;}
float karst(float x,float s,float w){float v=0.;for(int k=-1;k<=1;k++){float id=floor(x/w)+float(k);float c=(id+.5+(h11(id*3.1+s)-.5)*.6)*w;float h=h11(id*1.3+s*2.);float ww=w*(.26+.3*h11(id+s+8.));float d=abs(x-c)/ww;v=max(v,h*exp(-pow(d,3.2)*.9));}return v;}
float mesa(float x,float s,float w){float n=r1(x/w,s);return smoothstep(.44,.5,n)*.55+smoothstep(.56,.6,n)*.35+smoothstep(.36,.42,n)*.18;}
vec3 cloud(vec3 c,vec2 p,vec2 sun,vec3 lit,vec3 dark,float cov,float sc){float n=fbm(p*vec2(1.,2.3)*sc+3.);float m=fbm(p*vec2(1.,2.3)*sc+3.+(sun-p)*.13);float a=smoothstep(cov,cov+.24,n);float l=sat(.55+(n-m)*3.6);return mix(c,mix(dark,lit,l),a*.88);}
vec3 stars(vec2 p,float d){vec3 c=vec3(0);for(int i=0;i<3;i++){float sc=34.+30.*float(i);vec2 g=p*sc,id=floor(g),h=h22(id+float(i)*17.);float r=h21(id+5.);if(r<d){float s=length(fract(g)-.5-(h-.5)*.8);c+=smoothstep(.11,.0,s)*(.35+.65*h.x)*mix(vec3(.75,.85,1.),vec3(1.,.9,.75),h.y);}}return c;}
const float KO=0.,KS=9.;
vec3 lagoon(vec2 p){
  vec2 sun=vec2(.06,.24); float d=length(p-sun), h=sat(p.y);
  vec3 c=mix(vec3(1.,.66,.45),vec3(.97,.47,.50),smoothstep(0.,.22,h)); c=mix(c,vec3(.45,.34,.62),smoothstep(.15,.5,h)); c=mix(c,vec3(.13,.21,.46),smoothstep(.42,.95,h));
  c=cloud(c,p+vec2(.0,.1),sun,vec3(1.,.80,.62),vec3(.55,.33,.55),.5,2.1);
  c+=vec3(1.,.62,.32)*exp(-d*4.2)*.75; c=mix(c,vec3(1.,.95,.78),smoothstep(.083,.078,d));
  for(int i=0;i<4;i++){float f=float(i); float y=karst(p.x+f*.37+KO,2.+f*3.7+KS,.30-.02*f)*(.33-.035*f)+.012*vn(vec2(p.x*46.,f))+.012*r1(p.x*9.,f)+.006;
    float a=smoothstep(.003,-.003,p.y-y); vec3 far=vec3(.83,.50,.55), near=vec3(.07,.20,.27); vec3 m=mix(far,near,pow(f/3.,.75));
    float l=karst(p.x+.02+f*.37+KO,2.+f*3.7+KS,.30-.02*f)*(.33-.035*f)-y+.012; m+=vec3(.42,.22,.1)*sat(l*9.)*(1.-f*.12);
    m*=.82+.36*fbm(vec2(p.x*22.,p.y*9.+f*4.)); m=mix(m,vec3(1.,.62,.48),(1.-f*.2)*.75*exp(-p.y*17.)); c=mix(c,m,a);}
  return c;}
vec3 blossom(vec2 p){
  vec2 sun=vec2(-.16,.60); float d=length(p-sun),h=sat(p.y);
  vec3 c=mix(vec3(1.,.84,.82),vec3(.62,.80,.95),smoothstep(.05,.45,h)); c=mix(c,vec3(.22,.46,.82),smoothstep(.35,1.,h));
  c=cloud(c,p*vec2(1.3,1.5)+vec2(.3,.6),sun,vec3(1.,.98,.96),vec3(.84,.76,.90),.52,2.6); c+=vec3(1.,.9,.7)*exp(-d*4.)*.3;
  { float x=p.x-.05, ax=abs(x); float y=.45*exp(-ax*3.6)-.04*smoothstep(.045,.0,ax)+.010*r1(p.x*22.,1.); float a=smoothstep(.002,-.002,p.y-y);
    float gul=peaks(x*9./(1.1-p.y)+3.,2.); float lit=sat(.55-x*5.+(gul-.5)*.9); vec3 m=mix(vec3(.30,.38,.66),vec3(.58,.62,.84),lit);
    float sn=smoothstep(-.012,.012,p.y-.25-.16*(gul-.42)); m=mix(m,mix(vec3(.70,.77,.95),vec3(1.,.985,.97),lit),sn); m=mix(m,vec3(.98,.84,.88),exp(-p.y*8.5)); c=mix(c,m,a);}
  for(int i=0;i<5;i++){float f=float(i); float y=.10+r1(p.x*(3.+f*.8)+f*5.3,f+2.)*(.15-.012*f)-.032*f; float sc=62.-8.*f; float cl=fbm(p*sc+f*9.); float bl=vn(p*sc*.42+f*3.); y+=.022*bl+.014*cl; float a=smoothstep(.002,-.002,p.y-y);
    float tuft=sat(.5+(cl-.5)*1.5+(fbm(p*sc+f*9.+vec2(-.5,.7))-cl)*-2.2+(bl-.5)*.7); vec3 pk=mix(vec3(.80,.34,.56),vec3(1.,.83,.89),tuft); vec3 gr=mix(vec3(.16,.42,.36),vec3(.62,.80,.44),tuft); vec3 m=mix(gr,pk,smoothstep(.36,.46,vn(vec2(p.x*9.+f*4.,p.y*14.+f*2.))));
    m*=.70+.5*smoothstep(-.10,.0,p.y-y); m=mix(m,vec3(.98,.84,.90),(1.-f*.24)*.5); c=mix(c,m,a);}
  return c;}
vec3 canyon(vec2 p){
  vec2 sun=vec2(-.1,.3); float d=length(p-sun),h=sat(p.y);
  vec3 c=mix(vec3(1.,.78,.42),vec3(.98,.46,.30),smoothstep(.05,.42,h)); c=mix(c,vec3(.55,.17,.32),smoothstep(.35,.95,h));
  c=cloud(c,p*vec2(1.,1.4)+vec2(.7,.2),sun,vec3(1.,.72,.42),vec3(.72,.26,.30),.53,1.8);
  c+=vec3(1.,.6,.2)*exp(-d*3.4)*.6; c=mix(c,vec3(1.,.93,.70),smoothstep(.155,.15,d));
  for(int i=0;i<4;i++){float f=float(i); float amp=.33-.05*f, w=.17+.05*f, q=p.x+f*.71; q+=.006*vn(vec2(p.y*60.,f)); float y=mesa(q,f*4.3+1.,w)*amp+.03+.018*r1(p.x*14.,f); float a=smoothstep(.002,-.002,p.y-y);
    vec3 m=mix(vec3(.98,.58,.38),vec3(.36,.08,.16),pow(f/3.,.8)); float st=vn(vec2(p.x*4.,p.y*95.))*.6+vn(vec2(p.x*12.,p.y*210.))*.4; m*=.74+.5*st;
    float sh=peaks(p.x*13.+f*7.+.3*vn(p*40.),p.y*1.3+f); m*=.62+.75*smoothstep(.25,.75,sh); m+=vec3(.55,.26,.08)*smoothstep(.012,.0,abs(p.y-y))*.7; m+=vec3(.35,.13,.02)*sat((mesa(q+.012,f*4.3+1.,w)*amp-mesa(q-.012,f*4.3+1.,w)*amp)*5.*sign(-.1-p.x+.0001)); m=mix(m,vec3(1.,.66,.40),(1.-f*.2)*.75*exp(-p.y*10.)); c=mix(c,m,a);}
  return c;}
vec3 fjord(vec2 p){
  float h=sat(p.y); vec3 c=mix(vec3(.10,.36,.46),vec3(.05,.12,.30),smoothstep(0.,.45,h)); c=mix(c,vec3(.02,.03,.12),smoothstep(.4,1.,h)); c+=stars(p+3.,.34)*smoothstep(.1,.45,h);
  for(int i=0;i<3;i++){float f=float(i); float b=.30+.14*f+.09*sin(p.x*(3.4+f)+f*2.+vn(vec2(p.x*3.,f))*3.); float y=p.y-b; float ray=.35+.8*vn(vec2(p.x*46.+f*9.+y*5.,f))*vn(vec2(p.x*9.+f*4.,f+3.))*1.7; float g=smoothstep(-.10,.03,y)*exp(-max(y,0.)*(5.-f))*ray; c+=mix(vec3(.12,1.,.62),vec3(.62,.25,1.),sat(y*3.2+f*.12))*g*(.75-.17*f);}
  { vec2 m=vec2(-.15,.70); float d=length(p-m); c+=vec3(.5,.7,.9)*exp(-d*9.)*.4; c=mix(c,vec3(.95,.97,1.)*(.82+.28*fbm(p*30.)),smoothstep(.045,.043,d)); }
  for(int i=0;i<5;i++){float f=float(i); float y; vec3 m; if(i<3){float fr=2.3+.9*f, amp=.46-.09*f, o1=f*3.3+.35, o2=f*5.+2.; y=peaks(p.x*fr+o1,o2)*amp-.10-.02*f;
      float gx=(peaks((p.x-.006)*fr+o1,o2)-peaks((p.x+.006)*fr+o1,o2))*amp; float rk=peaks(p.x*fr*3.+p.y*5.+f,p.y*4.+f); float l=sat(.45+gx*22.+(rk-.5)*1.1);
      m=mix(vec3(.10,.24,.38),vec3(.03,.10,.18),f*.5); float sn=smoothstep(-.02,.02,(y-p.y)*-.55+.055+.16*(rk-.45)+(p.y-.1)*.35); m=mix(m,mix(vec3(.16,.34,.55),vec3(.80,.97,.98),l),sn*(.95-.12*f)); m=mix(m,vec3(.12,.44,.50),(1.-f*.25)*.7*exp(-max(p.y,0.)*10.));}
    else {y=(i==3?.035:.012)+.03*r1(p.x*5.,f)+pines(p.x,i==3?46.:26.,f*3.)*(i==3?.055:.11); m=i==3?vec3(.03,.13,.19):vec3(.008,.035,.07);}
    c=mix(c,m,smoothstep(.002,-.002,p.y-y));}
  return c;}
vec3 reef(vec2 p){
  float y=p.y+.42; vec3 c=mix(vec3(.02,.20,.42),vec3(.04,.52,.70),smoothstep(.1,.8,y)); c=mix(c,vec3(.55,.95,.92),smoothstep(.75,1.45,y));
  { vec2 q=p-vec2(.12,1.25); float an=atan(q.x,-q.y); float ray=vn(vec2(an*15.,1.))*.6+vn(vec2(an*37.,4.))*.4; c+=vec3(.35,.75,.70)*smoothstep(.42,.9,ray)*exp(-length(q)*.75)*.75; }
  for(int i=0;i<5;i++){float f=float(i); float b=.16+r1(p.x*(1.4+.3*f)+f*7.,f)*.34-.055*f; float a=0.; vec3 m=vec3(0);
    float w=.23-.018*f; for(int k=-1;k<=1;k++){float id=floor((p.x+f*.13)/w)+float(k); float cx=(id+.5+(h11(id*2.+f)-.5)*.5)*w-f*.13; float ty=h11(id*5.3+f*2.); vec2 q=vec2(p.x-cx,y-b+.05);
      float R=w*(.36+.3*h11(id+f*9.)); float s; if(ty<.36){float an=atan(q.x,q.y);float rr=length(q);s=rr-R*1.9*(.72+.28*abs(sin(an*9.+sin(rr*50.))));s=max(s,-q.y);} else if(ty<.7){s=length(q*vec2(1.,1.15)-vec2(0,R*.4))-R*.85+.012*sin(q.x*140.)*sin(q.y*120.);} else {float wv=sin(q.y*16.+id)*.02;s=1.;for(int j=-2;j<=2;j++){float jj=float(j);s=min(s,max(abs(q.x-jj*R*.33*(1.+q.y*2.)+wv)-.013*(1.-q.y*1.6),q.y-R*(2.1+.5*sin(jj*2.+id))));}}
      float m2=smoothstep(.004,-.004,s); if(m2>a){a=m2; float hu=h11(id*7.7+f); vec3 cc=hu<.25?vec3(1.,.42,.45):hu<.45?vec3(1.,.66,.28):hu<.65?vec3(.86,.38,.82):hu<.82?vec3(.98,.80,.42):vec3(.35,.85,.70); m=cc*(.62+.55*sat(q.y/R*.8))*(.8+.4*vn(q*90.));}}
    float g=smoothstep(.004,-.004,y-b-.014*fbm(p*20.+f)); if(g>a){a=g;m=mix(vec3(.42,.32,.44),vec3(.74,.60,.56),fbm(p*16.+f*3.))*.8;} m*=.55+.5*smoothstep(-.2,.05,y-b); float dep=1.-f*.23; c=mix(c,mix(m,vec3(.05,.46,.64),sat(dep)*.86),a);}
  { vec2 q=vec2(p.x,y)*7.; float ca=0.; for(int i=0;i<2;i++){q+=vec2(sin(q.y*1.3),cos(q.x*1.2));ca+=1./(1.+22.*abs(sin(q.x)*cos(q.y)));} c+=vec3(.4,.8,.75)*ca*.07*smoothstep(.9,.0,y); }
  return c;}
float isle(vec2 q,float s,out float top){top=1.;if(abs(q.x)>s)return 1.; float e=1.-abs(q.x)/s; float n=peaks(q.x/s*2.2+s*50.,1.); float t=.20*s*pow(e,.45)*(.8+.4*vn(vec2(q.x/s*3.,s*90.))); top=q.y-t; float tr=pines(q.x/s,9.,s*90.)*s*.42*smoothstep(.12,.35,e); float bot=-s*(pow(e,1.1)*1.15*(.45+.9*n)); return max(q.y-t-tr,bot-q.y);}
vec3 skyisles(vec2 p){
  float X=min(uAsp,1.3)*.5; float h=sat(p.y+.15); vec3 c=mix(vec3(1.,.70,.66),vec3(.74,.46,.80),smoothstep(.05,.45,h)); c=mix(c,vec3(.20,.20,.58),smoothstep(.38,1.05,h)); c+=stars(p,.22)*smoothstep(.45,.9,h);
  { vec2 m=vec2(.22*X,.52); float R=.155; vec2 q=(p-m)/R; float d=length(q); c+=vec3(1.,.70,.66)*exp(-max(d-1.,0.)*2.2)*.34; float z=sqrt(max(0.,1.-d*d)); float l=sat(dot(vec3(q,z),normalize(vec3(-.65,.4,.45)))); vec2 rq=mat2(.94,.34,-.34,.94)*q; vec3 pl=mix(vec3(.50,.32,.70),vec3(1.,.89,.78),l)*(.80+.36*fbm(vec2(rq.x*1.2,rq.y*7.)+2.)); c=mix(c,pl,smoothstep(1.,.985,d)*.95);
    float rr=length(rq*vec2(1.,4.4)); float ring=smoothstep(1.32,1.36,rr)*smoothstep(1.92,1.88,rr)*(.6+.4*sin(rr*46.)); if(!(d<1.&&rq.y>0.)) c=mix(c,vec3(1.,.90,.86),ring*.78); }
  c=cloud(c,p*vec2(1.3,1.5)+vec2(.5,.35),vec2(-.4,.6),vec3(1.,.90,.86),vec3(.70,.50,.78),.54,2.);
  for(int i=0;i<5;i++){float f=float(i); vec2 q=p-vec2((i==0?-.55:i==1?.62:i==2?-.62:i==3?.52:-.2)*X,i==0?.40:i==1?.30:i==2?.21:i==3?.12:.015); float s=(i==0?.05:i==1?.065:i==2?.10:i==3?.13:.155); float t; float d=isle(q,s,t); float a=smoothstep(.002,-.002,d);
    float rk=peaks(q.x/s*3.+q.y*9.,f)+.3*vn(q*90.); vec3 rock=mix(vec3(.30,.20,.44),vec3(.95,.70,.68),sat(.35-q.x/s*.45+(rk-.55)*1.1)); vec3 gr=mix(vec3(.12,.38,.42),vec3(.66,.86,.52),sat(.5-q.x/s*.45+.9*(vn(q*110.)-.5))); vec3 m=mix(rock,gr,smoothstep(-.10*s,-.02*s,t+.05*s*vn(q*80.))); m=mix(m,vec3(.90,.62,.80),(1.-f*.22)*.5); c=mix(c,m,a);}
  for(int i=0;i<6;i++){float f=float(i); float y=.02-.085*f+.13*fbm(vec2(p.x*(3.4+f*.3)+f*5.,f))+.05*fbm(p*vec2(12.,16.)+f*3.); float a=smoothstep(.012,-.02,p.y-y); vec2 cp=p*vec2(8.,12.)+f*7.; float n=fbm(cp); float l=sat(.5+(n-fbm(cp+vec2(-.35,.5)))*3.); vec3 m=mix(mix(vec3(.66,.42,.74),vec3(.52,.32,.66),f/5.),vec3(1.,.90,.86),sat(smoothstep(-.10,.0,p.y-y)*.55+l*.5)); c=mix(c,m,a*(.86+.02*f));}
  return c;}
vec3 world(vec2 p){ if(uW==0)return lagoon(p); if(uW==1)return blossom(p); if(uW==2)return canyon(p); if(uW==3)return fjord(p); if(uW==4)return reef(p); return skyisles(p); }
void main(){
  // Height is the unit; the horizon sits at 42% of the picture. Wide screens simply see more of the land.
  vec2 p=vec2((uv.x-.5)*uAsp,uv.y-.42)*1.3; vec3 c;
  if(p.y<0.&&uW<4){
    float dp=-p.y; float w=fbm(vec2(p.x*5./(dp*3.+.22),dp*60./(dp*2.+.35)))-.47; vec2 r=vec2(p.x+w*(.03+dp*.16),dp*.92+w*.07); c=world(r); if(uW==0) c*=vec3(1.,.80,.92);
    if(uW==2){ // desert floor
      vec3 sand=mix(vec3(.97,.60,.36),vec3(.47,.13,.18),smoothstep(0.,.5,dp)); float du=sin(p.y*42./(dp+.32)+fbm(vec2(p.x*2.2,dp*4.))*8.); sand*=.88+.16*smoothstep(-.5,.9,du); sand+=vec3(.3,.16,.05)*fbm(vec2(p.x*20.,dp*60.))*.35; c=sand;
    } else { vec3 deep=uW==0?vec3(.20,.17,.38):uW==1?vec3(.18,.47,.62):vec3(.01,.08,.16); c=mix(c,deep,.22+.5*smoothstep(.0,.5,dp)); float gl=smoothstep(.12,.26,w)*(uW==0?exp(-abs(p.x-.06)*6.):.3); c+=(uW==0?vec3(1.,.72,.46):uW==1?vec3(.9):vec3(.3,.9,.75))*gl*.5; c+=vec3(1.)*exp(-dp*90.)*.12; }
  } else c=world(p);
  c=pow(max(c,0.),vec3(1.04)); c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.12);
  c+=(h21(gl_FragCoord.xy)-.5)/200.; o=vec4(sat(c),1);
}`;

  const BLUR_F = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D uT; uniform vec2 uD;
void main(){vec3 c=vec3(0);float w=0.;for(int i=-9;i<=9;i++){float f=float(i),g=exp(-f*f/34.);c+=texture(uT,uv+uD*f).rgb*g;w+=g;}o=vec4(c/w,1);}`;

  // ---------- Backdrop: blur, colour flood, light ----------
  const COMP_F = HEAD + `
in vec2 uv; out vec4 o; uniform sampler2D uT,uB; uniform float uBlur,uFill,uRim,uTime,uDark,uAsp; uniform vec2 uPar; uniform int uW;
void main(){
  vec2 q=(uv-.5)*.955+.5+uPar*.012;
  if(uW<4&&uW!=2){ float dp=.42-q.y; if(dp>0.) q.x+=sin(dp*180./(dp*4.+.4)+uTime*1.5)*.0035*sat(dp*9.); }
  if(uW==4) q+=vec2(sin(q.y*9.+uTime*.8),cos(q.x*7.+uTime*.7))*.003;
  vec3 c=mix(texture(uT,q).rgb,texture(uB,q).rgb,uBlur);
  float l=dot(c,vec3(.3,.59,.11));
  vec3 g=mix(vec3(.13,.145,.23),vec3(.80,.83,.92),l*.92+.02);
  float d=length((uv-vec2(.5,.36))*vec2(uAsp,1.))/length(vec2(uAsp*.5,.64));
  float th=d*.86+(vn(uv*vec2(uAsp,1.)*4.+uTime*.05)*.62+vn(uv*vec2(uAsp,1.)*11.-uTime*.04)*.38-.5)*.3;
  float f=uFill*1.3-.12, k=smoothstep(f+.05,f-.07,th);
  c=mix(g,c,k*.93+.07*step(.001,uFill));
  float rim=exp(-abs(th-f+.01)*24.)*uRim; c+=rim*mix(vec3(1.,.95,.8),c,.3);
  float v=length((uv-vec2(.5,.52))*vec2(.9,1.)); c*=1.-uDark*(.30+.65*v*v); c*=1.-.28*v*v;
  c+=(h21(gl_FragCoord.xy+fract(uTime)*61.)-.5)/160.;
  o=vec4(c,1);
}`;
  HF.GLSL = { FULL, BOTTLE_V, BOTTLE_F, STREAM_V, STREAM_F, SPRITE_V, SPRITE_F, SCENE_F, BLUR_F, COMP_F };
}
