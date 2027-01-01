/* A small WebGL2 renderer: painted sky, instanced light-shapes, sprites, bloom and grading.
   Colours are authored as display colours; anything above 1 feeds the bloom. */
const K = { GLOW: 0, BEAD: 1, STAR: 2, CHARM: 3, WANDER: 4, BAR: 5, BALL: 6, LINE: 7, RING: 8, PLANET: 9, WELL: 10, DOT: 11, STREAK: 12, FLARE: 13, SHADE: 14, FIELD: 15, ARM: 16, STREAM: 17, CRUST: 18, PETAL: 19, DRUM: 20, ICE: 21 };

const NOISE = `
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
float jag(float x,float s){float a=0.,k=1.,w=.62;for(int i=0;i<4;i++){float u=x*k+s*(1.+float(i)),c=floor(u),f=fract(u);float pk=.3+.4*h1(c+s);float hh=.45+.55*h1(c*1.7+s+3.);a+=w*hh*(f<pk?f/pk:(1.-f)/(1.-pk));k*=2.3;w*=.38;}return a;}
float ridge(float x,float s){return n1(x+s)*.55+n1(x*2.3+s*3.)*.27+n1(x*5.1+s*7.)*.12+n1(x*12.+s)*.06;}
`;
const VS_FULL = `#version 300 es
out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0,1);}`;

// one painted backdrop per world, in the order of SKIES; each is compiled when it is first needed
const PAINT = `
// distance haze: far things take the colour of the horizon
vec3 shore(vec2 p,vec2 q){
  float hz=.2;vec3 c=mix(vec3(.86,.45,.4),vec3(.6,.22,.4),smoothstep(hz,.36,p.y));
  c=mix(c,vec3(.33,.15,.38),smoothstep(.28,.62,p.y));c=mix(c,vec3(.13,.08,.25),smoothstep(.55,1.,p.y));
  float cl=fbm(vec2(q.x*1.4+t*.008,p.y*9.))*smoothstep(.2,.3,p.y)*smoothstep(.75,.3,p.y);
  c=mix(c,vec3(.95,.5,.45),smoothstep(.42,.75,cl)*.5);c=mix(c,vec3(.25,.1,.33),smoothstep(.5,.8,fbm(vec2(q.x*1.1-t*.005+9.,p.y*7.+4.)))*.5*smoothstep(.22,.5,p.y));
  float h=hz+.018+ridge(q.x*1.3,3.)*.085*smoothstep(-.5,.9,abs(q.x-.1));c=mix(c,vec3(.52,.23,.4),smoothstep(.0025,-.0025,p.y-h));
  if(p.y<hz){float d=(hz-p.y)/hz;vec3 r=mix(vec3(.72,.36,.4),vec3(.2,.11,.32),pow(d,.6));
    float sh=vn(vec2(q.x*(10.-6.*d)+sin(t*.3)*.3,pow(d,.6)*46.-t*.9));r+=vec3(1.,.55,.4)*smoothstep(.72,.95,sh)*(1.-d)*.34*exp(-abs(q.x)*1.1);
    r+=vec3(.9,.85,1.)*smoothstep(.8,.97,sh)*.12;c=r;}
  float hx=q.x+.02;float hh=.075+ridge(hx*1.1,21.)*.13*smoothstep(-.1,.75,abs(hx))+.0;
  // the harbour town keeps to the headlands
  float cell=floor(hx*34.),fx=fract(hx*34.);float bh=hh+(.01+.026*h1(cell+3.))*step(.35,h1(cell))*smoothstep(.12,.3,abs(hx));
  float roof=bh+.009*(1.-abs(fx-.5)*2.);float m=smoothstep(.0015,-.0015,p.y-max(hh,roof*step(.35,h1(cell))));
  vec3 land=mix(vec3(.12,.06,.2),vec3(.24,.1,.27),smoothstep(0.,.18,p.y));c=mix(c,land,m);
  vec2 wv=vec2(fx,fract(p.y*62.));float on=step(.45,h2(vec2(cell,floor(p.y*62.))))*step(hh+.004,p.y)*step(p.y,bh-.003);
  c+=vec3(1.,.66,.3)*m*on*smoothstep(.3,.42,wv.x)*smoothstep(.72,.6,wv.x)*smoothstep(.2,.35,wv.y)*smoothstep(.8,.65,wv.y)*(.6+wake*.9);
  return c;}
vec3 pines(vec2 p,vec2 q){
  vec3 c=mix(vec3(.12,.42,.44),vec3(.05,.2,.32),smoothstep(.15,.45,p.y));c=mix(c,vec3(.03,.07,.18),smoothstep(.4,.95,p.y));
  for(int i=0;i<3;i++){float f=float(i);float x=q.x*(1.2+f*.3)+f*4.+sin(p.y*3.+t*.07+f)*.25;float cu=n1(x*1.7+t*.05+n1(x*4.+t*.09)*.8);
    float base=.42+f*.13+.12*n1(q.x*1.5+f*9.+t*.03);float v=smoothstep(base-.02,base+.05,p.y)*exp(-(p.y-base)*(5.-f));float ray=.6+.4*n1(x*26.+t*.35);
    c+=mix(vec3(.1,.85,.55),vec3(.55,.25,.75),smoothstep(0.,.32,p.y-base))*v*cu*cu*ray*(1.05+wake*.7);}
  float h=.23+ridge(q.x*1.1,5.)*.13;c=mix(c,vec3(.1,.27,.36),smoothstep(.003,-.003,p.y-h));
  h=.15+ridge(q.x*1.5,11.)*.12;c=mix(c,mix(vec3(.3,.58,.62),vec3(.13,.33,.42),smoothstep(0.,.09,h-p.y)),smoothstep(.003,-.003,p.y-h));
  for(int k=0;k<2;k++){float f=float(k);float g=.12-f*.075+ridge(q.x*1.3,31.+f*9.)*.07;float n=26.-f*10.;float x=q.x*n+f*3.7;float ce=floor(x),fx=fract(x)-.5+(h1(ce+f*5.)-.5)*.3;
    float th=(.05+.05*h1(ce+f*31.))*(1.+f*.9);float y=(p.y-g+.01)/th;float saw=fract(y*5.);float wd=(1.-y)*.42*(1.-.35*saw);float tr=step(0.,y)*smoothstep(.04,-.04,abs(fx)-wd)*step(y,1.);
    vec3 tc=mix(vec3(.04,.15,.22),vec3(.02,.07,.13),f);tc+=vec3(.16,.3,.34)*(1.-f*.5)*smoothstep(.62,.1,saw)*smoothstep(.0,.3,y)*step(fx,.08);
    c=mix(c,tc,max(tr,0.));c=mix(c,mix(vec3(.17,.38,.46),vec3(.04,.12,.2),clamp(f*.75+(g-p.y)*6.,0.,1.)),smoothstep(.003,-.003,p.y-g));}
  return c;}
vec3 peaks(vec2 p,vec2 q){
  vec3 c=mix(vec3(.78,.42,.72),vec3(.4,.2,.6),smoothstep(.18,.42,p.y));c=mix(c,vec3(.11,.06,.27),smoothstep(.36,.95,p.y));
  float b=dot(q,vec2(.55,.83))-.12;float mw=exp(-b*b*16.)*fbm(q*vec2(3.,5.)+3.);c+=vec3(.5,.38,.8)*mw*(.5+wake*.45);c-=vec3(.09)*exp(-b*b*90.)*fbm(q*8.);
  float cl=fbm(vec2(q.x*1.3+t*.012,p.y*8.+2.));c=mix(c,vec3(1.,.68,.78),smoothstep(.5,.78,cl)*.5*smoothstep(.16,.26,p.y)*smoothstep(.5,.3,p.y));
  for(int i=0;i<4;i++){float f=float(i);float x=q.x*(1.5+f*.45)+f*5.7+.9;float bs=.17-f*.05,am=.2-f*.018;float h=bs+jag(x,f*13.)*am;float d=h-p.y;
    float wob=(vn(vec2(x*9.,p.y*26.))-.5);float xs=x+max(d,0.)*(.9+wob*.5)+wob*.02;float sl=jag(xs+.03,f*13.)-jag(xs-.03,f*13.);float lit=smoothstep(.025,-.025,sl);lit=mix(lit,.45,smoothstep(.05,.2,d));
    vec3 far=vec3(.62,.36,.68),near=vec3(.13,.07,.27);float nr=f/3.;vec3 rock=mix(far,near,sqrt(nr));rock*=mix(.72,1.18,lit);
    vec3 snow=mix(vec3(.6,.46,.86),vec3(1.,.8,.86),lit)*mix(1.,.62,nr);float line=.03+.045*jag(x*4.3,f*7.)+wob*.03;float sn=smoothstep(.004,-.004,d-line)*smoothstep(bs+am*.3,bs+am*.42,h)*(1.-step(2.5,f));
    vec3 m=mix(rock,snow,sn);float fog=smoothstep(.13,0.,p.y-bs+.09)*(1.-nr)*.85;m=mix(m,mix(vec3(.9,.56,.74),vec3(.45,.26,.6),nr),fog*(.55+.6*vn(vec2(x*2.-t*.05,p.y*9.))));c=mix(c,m,smoothstep(-.0018,.0018,d));}
  return c;}
vec3 dawn(vec2 p,vec2 q,vec2 q0){
  float hz=.17;vec3 c=mix(vec3(.88,.56,.48),vec3(.76,.4,.47),smoothstep(hz,.28,p.y));c=mix(c,vec3(.27,.36,.52),smoothstep(.24,.5,p.y));c=mix(c,vec3(.07,.17,.31),smoothstep(.45,.95,p.y));
  vec2 g=q0-vec2(min(.34,asp*.36),.6);float r=length(g);float pl=smoothstep(.172,.169,r);vec3 pc=mix(vec3(.3,.45,.58),vec3(.62,.6,.66),smoothstep(-.1,.17,-g.y+g.x*.2+.03*sin(g.y*70.+fbm(q*6.)*4.)));
  c=mix(c,pc,pl*.42);vec2 rg=vec2(g.x+g.y*.35,(g.y-g.x*.35)*4.2);float rr=length(rg);float ring=smoothstep(.22,.23,rr)*smoothstep(.33,.32,rr)*(.55+.45*sin(rr*190.));c=mix(c,vec3(.8,.68,.7),ring*.4*(1.-pl*step(0.,g.y-g.x*.35)));
  float cl=fbm(vec2(q.x*1.2-t*.01,p.y*11.));c=mix(c,vec3(1.,.8,.68),smoothstep(.5,.8,cl)*.6*smoothstep(.62,.25,p.y));
  float h=hz+.01+ridge(q.x*1.2,8.)*.06;c=mix(c,vec3(.6,.42,.53),smoothstep(.003,-.003,p.y-h));
  if(p.y<hz){float d=(hz-p.y)/hz;vec3 w=mix(vec3(.74,.48,.48),vec3(.12,.24,.36),pow(d,.5));float sh=vn(vec2(q.x*(9.-5.*d),pow(d,.6)*38.-t*.6));w+=vec3(1.,.8,.65)*smoothstep(.75,.96,sh)*(1.-d)*.22;
    float isl=smoothstep(.56,.6,fbm(vec2(q.x*2.2+5.,d*5.)));c=mix(w,vec3(.12,.2,.27)*(1.1-d*.5),isl);}
  for(int k=0;k<2;k++){float f=float(k);float n=38.-f*14.;float x=q.x*n+f*9.;float ce=floor(x);float s=h1(ce+f*77.);float ht=(.05+.1*s)*(1.+f*.5)*(.35+.65*smoothstep(.1,.75,abs(q.x+.05*f)));float y=p.y/ht;
    float bend=(s-.5)*.7*y*y+sin(t*.7+ce)*.09*y*y;float fx=fract(x)-.5+bend;float stem=smoothstep(.05,.02,abs(fx)-.03*(1.-y))*step(y,1.);float head=step(.35,s)*smoothstep(.02,-.02,length(vec2(fx*1.1,(y-.9)*1.1*ht*n*.35))-.13);
    c=mix(c,mix(vec3(.13,.17,.27),vec3(.05,.09,.17),f),clamp(stem+head,0.,1.));}
  c+=vec3(1.,.7,.5)*exp(-abs(p.y-hz)*22.)*.07*(1.+wake);return c;}
vec3 dunes(vec2 p,vec2 q){
  vec3 c=mix(vec3(.93,.66,.5),vec3(.42,.58,.6),smoothstep(.2,.42,p.y));c=mix(c,vec3(.09,.3,.4),smoothstep(.36,.66,p.y));c=mix(c,vec3(.04,.12,.24),smoothstep(.6,1.,p.y));
  float cl=fbm(vec2(q.x*1.1-t*.008,p.y*13.));c=mix(c,vec3(.98,.74,.6),smoothstep(.52,.8,cl)*.5*smoothstep(.2,.32,p.y)*smoothstep(.62,.36,p.y));
  float cx=q.x*3.2+.4,cc=floor(cx),cf=fract(cx)-.5;float cw=.13+.2*h1(cc+4.),ct=.24+.075*h1(cc);float rock=smoothstep(.02,-.02,abs(cf)-cw-(ct-p.y)*.55)*smoothstep(.002,-.002,p.y-ct-.006*vn(q*60.));c=mix(c,mix(vec3(.5,.38,.45),vec3(.66,.48,.48),step(cf,-.02)),rock*step(.35,h1(cc+9.)));
  for(int i=0;i<4;i++){float f=float(i);float x=q.x*(1.5-f*.17)+f*3.3;float b=.215-f*.052;float h=b+.06*sin(x*2.1+f)+.03*sin(x*4.7+f*2.)+.03*n1(x*1.4+f);float d=h-p.y;
    float crest=.5+.5*sin(x*2.1+f+1.2+d*9.);float side=smoothstep(.42,.58,crest+(vn(vec2(x*6.,p.y*20.))-.5)*.05);vec3 lit=mix(vec3(.93,.58,.4),vec3(.62,.29,.27),f/3.),sh=mix(vec3(.6,.35,.41),vec3(.24,.11,.2),f/3.);
    vec3 m=mix(sh,lit,side);m*=1.+.05*sin((d*170.+sin(x*7.)*3.)*(1.-f*.14))*side;m=mix(m,vec3(.95,.7,.55),exp(-d*60.)*.3*side);m*=1.-smoothstep(.05,.24,d)*.35;c=mix(c,m,smoothstep(-.0018,.0018,d));}
  return c;}
vec3 reef(vec2 p,vec2 q){
  vec3 c=mix(vec3(.03,.1,.27),vec3(.06,.33,.52),smoothstep(.05,.62,p.y));c=mix(c,vec3(.25,.72,.74),smoothstep(.55,1.08,p.y));
  float ra=q.x*.9+(1.-p.y)*.32;float ry=n1(ra*7.+t*.12)*n1(ra*15.-t*.09+4.);c+=vec3(.3,.62,.6)*ry*smoothstep(.12,1.,p.y)*(.75+wake*.5);
  c+=vec3(.6,.95,.9)*smoothstep(.62,.9,vn(vec2(q.x*7.+t*.2,p.y*34.-t*.3)))*smoothstep(.86,1.02,p.y)*.35;
  for(int i=0;i<3;i++){float f=float(i);float x=q.x*(1.2+f*.2)+f*5.1;float h=.25-f*.085+ridge(x,41.+f*13.)*.15*(.4+smoothstep(.0,.6,abs(q.x)))-.02;float d=h-p.y;vec3 m=mix(vec3(.08,.3,.47),vec3(.05,.08,.23),f*.5);m+=vec3(.1,.2,.2)*exp(-d*34.)*(1.-f*.3);c=mix(c,m,smoothstep(-.002,.002,d));
    float n=17.-f*4.;float kx=q.x*n+f*2.3;float ce=floor(kx);float s=h1(ce+f*51.);float kh=(.1+.22*s)*(.55+.6*smoothstep(.05,.5,abs(q.x)));float y=(p.y-h+.03)/kh;float sway=sin(y*3.+t*.8+ce*1.7)*.16*y;float fx=fract(kx)-.5+sway;
    if(s>.36&&s<.74){float leaf=.045+.13*abs(sin(y*17.+ce))*(1.-y*.6);float k=step(0.,y)*step(y,1.)*smoothstep(.03,-.03,abs(fx)-leaf);c=mix(c,mix(vec3(.12,.46,.5),vec3(.06,.2,.3),f*.5)+vec3(.05,.12,.08)*y,k);}
    else if(s>=.74){vec2 g=vec2(fx/n*1.,p.y-h);float br=0.;for(int j=0;j<5;j++){float a=(float(j)-2.)*.36;vec2 e=vec2(sin(a),cos(a));float l=clamp(dot(g,e),0.,.07+.02*s);br=max(br,smoothstep(.0055,.0035,length(g-e*l)));}c=mix(c,mix(vec3(.92,.45,.5),vec3(.5,.2,.42),f*.5),br);}}
  return c;}
vec3 city(vec2 p,vec2 q,vec2 q0){
  vec3 c=mix(vec3(.94,.68,.36),vec3(.55,.46,.36),smoothstep(.12,.42,p.y));c=mix(c,vec3(.17,.27,.31),smoothstep(.34,.68,p.y));c=mix(c,vec3(.06,.11,.19),smoothstep(.6,1.,p.y));
  float cl=fbm(vec2(q.x*1.5+t*.014,p.y*6.));c=mix(c,vec3(.8,.62,.42),smoothstep(.48,.8,cl)*.38*smoothstep(.75,.3,p.y));
  // the clock tower
  vec2 k=q0-vec2(-min(.55,asp*.27),.35);float tw=step(abs(k.x),.052)*step(p.y,.42)+step(abs(k.x),.064)*step(abs(p.y-.42),.007);float sp=step(abs(k.x),.054*(1.-(p.y-.425)/.095))*step(.425,p.y);vec3 tc=mix(vec3(.3,.25,.27),vec3(.4,.32,.29),step(k.x,-.01));c=mix(c,tc,clamp(tw+sp,0.,1.));
  float r=length(k);float a=atan(k.x,k.y);float fc=smoothstep(.041,.039,r);vec3 dial=vec3(1.,.86,.55)*(1.+wake*.25);float tick=smoothstep(.006,.002,abs(fract(a/6.2832*12.+.5)-.5)*r*.52)*smoothstep(.029,.031,r)*smoothstep(.037,.035,r);
  float a1=t*.1,a2=t*.0083+2.;vec2 e1=vec2(sin(a1),cos(a1)),e2=vec2(sin(a2),cos(a2));float hd=smoothstep(.0028,.0012,length(k-e1*clamp(dot(k,e1),0.,.029)))+smoothstep(.0036,.002,length(k-e2*clamp(dot(k,e2),0.,.019)));c=mix(c,mix(dial,vec3(.25,.14,.16),clamp(tick+hd,0.,1.)),fc);c+=vec3(1.,.7,.35)*exp(-r*r*260.)*.22*(1.-fc);
  for(int i=0;i<3;i++){float f=float(i);float n=8.5-f*1.7;float x=q.x*n+f*3.4;float ce=floor(x),fx=fract(x);float s=h1(ce+f*23.),s2=h1(ce*1.3+f*7.+2.);float w=1./n;float top=.245-f*.07+.09*s;float pk=(.03+.06*s2)*(1.+f*.2);float rf=top+pk*(1.-abs(fx-(.35+.3*s))/(fx<.35+.3*s?.35+.3*s:.65-.3*s));
    float chx=.18+.6*s2;float ch=step(abs(fx-chx),.055)*step(p.y,top+pk+.018);vec3 wall=mix(vec3(.45,.35,.33),vec3(.08,.08,.15),pow(f/2.,.7)),roof=mix(vec3(.34,.25,.3),vec3(.05,.05,.11),pow(f/2.,.7));float body=step(p.y,rf);
    vec3 m=mix(wall,roof,step(top,p.y));m=mix(m,m*1.25,step(top,p.y)*step(fx,.35+.3*s));vec2 wv=vec2(fx*4.,(top-p.y)/w*4.4);vec2 wi=floor(wv),wf=fract(wv);float on=step(.52,h2(wi+ce*3.7+f*11.))*step(p.y,top)*step(.25,wf.x)*step(wf.x,.75)*step(.2,wf.y)*step(wf.y,.8)*step(.5,wi.x)*step(wi.x,2.5);
    m=mix(m,vec3(1.,.73,.36)*(.8+.35*wake),on);m*=1.-smoothstep(.0,.2,top-p.y)*.45;float edge=step(.985,max(fx,1.-fx));m*=1.-edge*.3;c=mix(c,roof*.9,ch*(1.-body));c=mix(c,m,body);
    float sm=smoothstep(.35,.9,fbm(vec2((fx-chx)*3.+ce,p.y*9.-t*.25)))*exp(-pow((fx-chx-(p.y-top)*1.4)*6.,2.))*step(top+pk,p.y)*smoothstep(top+pk+.2,top+pk,p.y)*step(.45,s);c=mix(c,vec3(.75,.62,.5),sm*.5*(1.-f*.3));}
  return c;}
vec3 isles(vec2 p,vec2 q){
  float hz=.19;vec3 c=mix(vec3(.98,.42,.2),vec3(.62,.12,.18),smoothstep(hz,.36,p.y));c=mix(c,vec3(.24,.05,.14),smoothstep(.3,.6,p.y));c=mix(c,vec3(.07,.03,.1),smoothstep(.52,1.,p.y));
  float cl=fbm(vec2(q.x*1.7+t*.012,p.y*5.+t*.006));c=mix(c,vec3(.13,.04,.1),smoothstep(.42,.72,cl)*.75*smoothstep(.24,.5,p.y));c+=vec3(.8,.2,.08)*smoothstep(.5,.42,cl)*smoothstep(.36,.44,cl)*.22*smoothstep(.75,.3,p.y);
  for(int i=0;i<3;i++){float f=float(i);float px=i==0?-.33:i==1?.36:.02;float ht=i==0?.2:i==1?.15:.085;float bw=i==0?.3:i==1?.25:.16;float dx=q.x-px;float cone=ht*exp(-abs(dx)/bw*2.2);float h=hz+min(cone,ht*.86)+.008*(vn(vec2(q.x*40.,f))-.5);float d=h-p.y;
    float gl=exp(-(dx*dx*70.+pow(max(p.y-hz-ht*.86,0.)*7.,2.)))*(.75+.25*sin(t*1.3+f*2.))*step(d,0.);c+=vec3(1.,.36,.1)*gl*.3*(1.+wake*.5);
    vec3 m=mix(vec3(.3,.08,.15),vec3(.13,.04,.1),smoothstep(-.06,.06,dx+(vn(vec2(q.x*25.,p.y*30.))-.5)*.06));float lv=abs(dx-sin(p.y*34.+f*2.)*.013-(f-1.)*.03*(ht-p.y+hz)*4.);m+=vec3(1.,.42,.1)*smoothstep(.008,.001,lv)*smoothstep(hz,hz+ht*.8,p.y)*1.1;c=mix(c,m,smoothstep(-.0018,.0018,d)*step(hz,p.y));}
  if(p.y<hz){float d=(hz-p.y)/hz;vec3 w=mix(vec3(.72,.24,.17),vec3(.09,.03,.1),pow(d,.55));float sh=vn(vec2(q.x*(9.-5.*d)+sin(t*.25)*.3,pow(d,.6)*42.-t*.7));w+=vec3(1.,.42,.14)*smoothstep(.7,.95,sh)*(1.-d*.8)*.5;c=w;}
  float h=.055+ridge(q.x*1.5,61.)*.11*smoothstep(-.1,.7,abs(q.x));float d=h-p.y;vec3 g=vec3(.06,.025,.07);float cr=smoothstep(.045,.0,abs(vn(q*vec2(16.,30.))-.5))*smoothstep(.0,.05,d);g+=vec3(1.,.33,.08)*cr*(.3+.15*sin(t+q.x*9.));c=mix(c,g,smoothstep(-.0018,.0018,d));
  vec2 e=vec2(q.x*13.+sin(p.y*8.+t*.5)*.5,p.y*13.-t*.5);vec2 ei=floor(e),ef=fract(e)-.5;float er=h2(ei);if(er>.82)c+=vec3(1.,.5,.16)*smoothstep(.09,.0,length(ef-(vec2(h2(ei+2.),h2(ei+5.))-.5)*.6))*smoothstep(.95,.2,p.y)*(.6+.4*sin(t*5.+er*60.));
  return c;}
vec3 blossom(vec2 p,vec2 q){
  vec3 c=mix(vec3(.96,.66,.62),vec3(.68,.42,.6),smoothstep(.2,.4,p.y));c=mix(c,vec3(.24,.27,.47),smoothstep(.34,.64,p.y));c=mix(c,vec3(.07,.15,.29),smoothstep(.58,1.,p.y));
  float cl=fbm(vec2(q.x*1.2+t*.008,p.y*10.));c=mix(c,vec3(1.,.78,.74),smoothstep(.5,.8,cl)*.5*smoothstep(.24,.34,p.y)*smoothstep(.66,.38,p.y));
  // far hills, then flooded terraces cut into the near ones
  float h=.27+ridge(q.x*1.2,71.)*.13;c=mix(c,mix(vec3(.72,.46,.6),vec3(.86,.6,.64),smoothstep(0.,.12,h-p.y)),smoothstep(.0025,-.0025,p.y-h));
  vec2 k=vec2(q.x-.27,p.y-.285);float pg=0.;for(int i=0;i<4;i++){float f=float(i);float y=k.y-f*.03;float w=.05-f*.009;pg=max(pg,step(0.,y)*step(y,.03)*step(abs(k.x),w*.55));float rf=w*(1.-clamp(y-.018,0.,.012)/.012*.45)+.008*smoothstep(.022,.016,y);pg=max(pg,step(.016,y)*step(y,.03)*step(abs(k.x),rf));}pg=max(pg,step(.12,k.y)*step(k.y,.16)*step(abs(k.x),.0022));
  float lamp=step(abs(k.x),.006)*step(fract(k.y/.03),.42)*step(.1,fract(k.y/.03))*step(0.,k.y)*step(k.y,.12);c=mix(c,vec3(.34,.17,.33),pg);c+=vec3(1.,.68,.34)*lamp*(.7+wake*.5);
  for(int i=0;i<3;i++){float f=float(i);float hill=.29-f*.085+(ridge(q.x*(1.1+f*.2)+f*3.,80.+f*9.)-.5)*.16;float n=34.-f*7.;float dd=hill-p.y;
    float st=(p.y+.012*sin(q.x*(5.+f*2.)+f*2.)+.02*(ridge(q.x*2.,f*5.+3.)-.5))*n;float s=fract(st),id=floor(st);vec3 water=mix(vec3(.74,.46,.54),vec3(.27,.26,.46),clamp(f*.36+dd*2.,0.,1.));water+=vec3(.16,.1,.1)*smoothstep(.7,.95,vn(vec2(q.x*16.+id*7.,p.y*60.+t*.3)));
    vec3 bank=mix(vec3(.3,.47,.45),vec3(.07,.17,.22),clamp(f*.4+dd*1.6,0.,1.));vec3 m=mix(bank,water,smoothstep(.34,.42,s)*(1.-step(.97,s)*.6));m=mix(m,bank*1.35,smoothstep(.34,.3,s)*smoothstep(.2,.3,s));c=mix(c,m,smoothstep(-.002,.002,dd));
    // blossom trees
    float tn=5.5-f*1.2;float tx=q.x*tn+f*2.7+.3;float ce=floor(tx);float r=h1(ce+f*61.);float gx=(ce+.5-f*2.7-.3)/tn;float gy=.29-f*.085+(ridge(gx*(1.1+f*.2)+f*3.,80.+f*9.)-.5)*.16-.02;
    float keep=step(.3,r)*smoothstep(.06,.2,abs(gx)+f*.02-.04);vec2 g=vec2(q.x-gx,p.y-gy)/(1.+f*.55);float tr=smoothstep(.0035,.0015,abs(g.x+sin(g.y*60.)*.002)-.0015)*step(0.,g.y)*step(g.y,.045);c=mix(c,vec3(.25,.12,.22),tr*keep);
    float cr=1.;for(int j=0;j<5;j++){float a=float(j)*1.2566+r*6.;vec2 o2=vec2(cos(a)*.024,sin(a)*.012+.056);cr=min(cr,length(g-o2)-.019);}cr+=(vn(g*330.)-.5)*.012;float lt=clamp(.5+(g.y-.055)*16.-g.x*9.+(vn(g*150.+r*9.)-.5)*.9,0.,1.);c=mix(c,mix(vec3(.72,.32,.5),vec3(1.,.76,.8),lt)*(1.-f*.14),smoothstep(.002,-.002,cr)*keep);}
  // petals on the wind
  for(int i=0;i<2;i++){float f=float(i);vec2 e=vec2(q.x*(9.-f*3.)+t*.35+sin(p.y*5.+t*.4+f)*.5,p.y*(9.-f*3.)+t*(.32+f*.1));vec2 ei=floor(e),ef=fract(e)-.5;float r=h2(ei+f*17.);if(r>.74){vec2 d=ef-(vec2(h2(ei+2.),h2(ei+5.))-.5)*.6;float a=t*(.8+r)+r*40.;d=vec2(d.x*cos(a)-d.y*sin(a),d.x*sin(a)+d.y*cos(a));d.y*=1.8+sin(a*1.3);c=mix(c,vec3(1.,.77,.83),smoothstep(.065,.045,length(d))*.72);}}
  return c;}
vec3 fair(vec2 p,vec2 q,vec2 q0){
  vec3 c=mix(vec3(.72,.26,.5),vec3(.32,.14,.44),smoothstep(.14,.38,p.y));c=mix(c,vec3(.1,.08,.29),smoothstep(.32,.66,p.y));c=mix(c,vec3(.035,.04,.16),smoothstep(.6,1.,p.y));
  float cl=fbm(vec2(q.x*1.4-t*.01,p.y*7.+3.));c=mix(c,vec3(.55,.2,.5),smoothstep(.5,.8,cl)*.4*smoothstep(.7,.32,p.y));
  // fireworks a long way off
  for(int i=0;i<3;i++){float f=float(i);float T=t*.16+f*.37;float n=floor(T),u=fract(T);vec2 o2=vec2((h1(n*3.+f*11.)-.5)*min(asp,1.5)*.95,.62+.27*h1(n*5.+f*7.));vec2 d=q0-o2;d.y+=u*u*.05;float r=length(d),R=.17*(1.-exp(-u*5.))*(.7+.5*h1(n+f));float a=atan(d.y,d.x);float sp=17.+floor(h1(n+f*2.)*8.);float ry=pow(.5+.5*cos(a*sp),9.);
    vec3 fc=.55+.45*cos(6.283*(h1(n*1.7+f)+vec3(0.,.33,.67)));float fd=smoothstep(.0,.04,u)*smoothstep(.75,.12,u);c+=fc*(exp(-pow((r-R)*52.,2.))*ry*1.1+exp(-pow((r-R*.6)*60.,2.))*ry*.4+exp(-r*r*60.)*.1)*fd*(.5+wake*.4);}
  // the big wheel
  float B=.05;vec2 w=q0-vec2(min(.5,asp*.3),.335);float r=length(w);float a=atan(w.y,w.x)+t*.06;float R=.155;float seg=6.28318/12.;float ca=mod(a+seg*.5,seg)-seg*.5;vec3 st=vec3(.42,.2,.5);
  float leg=smoothstep(.0035,.0015,abs(abs(w.x)+w.y*.36)-.002)*step(w.y,0.)*step(.05,p.y);c=mix(c,st*.7,leg);c=mix(c,st,smoothstep(.0035,.0015,abs(r-R)));c=mix(c,st*.9,smoothstep(.0025,.001,abs(r-R*.9)));c=mix(c,st*.85,smoothstep(.0022,.0008,abs(sin(ca)*r))*step(r,R));
  vec2 rp=vec2(cos(ca),sin(ca))*r-vec2(R,0.);float ci=floor((a+seg*.5)/seg);vec3 cc=.62+.38*cos(6.283*(ci/3.)+vec3(0.,2.1,4.2));c=mix(c,mix(c,cc,.5)*.72,smoothstep(.0135,.0115,length(rp)));c+=cc*exp(-dot(rp,rp)*1500.)*(.05+wake*.16);
  float bb=mod(a*24./6.28318*2.,1.)-.5;c+=vec3(1.,.8,.5)*exp(-pow(bb*3.,2.))*smoothstep(.006,.0,abs(r-R))*(.2+.14*sin(t*3.+floor(a*24./6.28318*2.)*2.));c+=vec3(1.,.75,.5)*exp(-r*r*900.)*.22;
  // striped tents, far row and near row
  for(int i=0;i<2;i++){float f=float(i);float n=3.4-f*1.1;float x=q.x*n+f*1.37+.2;float ce=floor(x),fx=fract(x)-.5;float s=h1(ce*1.9+f*13.+4.);float bw=.34+.1*s;float top=.15-f*.05+.03*s;float pk=(.07+.05*s)*(1.+f*.25);float ax=abs(fx)/bw;
    float roof=top+pk*(1.-pow(clamp(ax,0.,1.),.62));float in1=step(ax,1.);float body=in1*step(p.y,roof);float onr=step(top,p.y);float u=onr>.5?fx/max(.02,bw*pow(clamp(1.-(p.y-top)/pk,0.,1.),1.61)):fx/bw;float sr=step(.5,fract(u*3.5+.25));
    vec3 A=s<.33?vec3(.88,.27,.4):s<.66?vec3(.25,.56,.68):vec3(.93,.6,.26);vec3 m=mix(vec3(.96,.86,.78),A,sr)*mix(.62,.36,f);m*=.72+.5*(.5-fx/bw*.5);m*=onr>.5?1.1:.82;m+=vec3(1.,.6,.3)*exp(-max(top-p.y,0.)*26.)*.2*(1.-onr);
    float sc=top-.008-.007*abs(sin(u*11.));m=mix(m,A*.75,(1.-onr)*step(sc,p.y));c=mix(c,m,body);float pole=step(abs(fx),.006*n*.4)*step(top+pk-.01,p.y)*step(p.y,top+pk+.03);c=mix(c,vec3(.5,.3,.45),pole);vec2 fl=vec2(fx/n,p.y-(top+pk+.024));c=mix(c,A,step(0.,fl.x)*step(abs(fl.y+sin(fl.x*200.-t*4.)*.001),.006*(1.-fl.x/.022))*step(fl.x,.022));}
  c=mix(c,vec3(.07,.035,.13),smoothstep(.002,-.002,p.y-B-.012*n1(q.x*6.)));
  // strings of bulbs
  for(int i=0;i<2;i++){float f=float(i);float sx=q.x*(1.7-f*.4)+f*.4;float u=fract(sx)-.5;float y=.225-f*.085+u*u*.2;float wi=smoothstep(.0016,.0004,abs(p.y-y));c=mix(c,vec3(.12,.06,.18),wi*.8);float n=11.;float id=floor(u*n);vec2 d=vec2((fract(u*n)-.5)/n/(1.7-f*.4),p.y-(.225-f*.085+pow((id+.5)/n,2.)*.2)+.005);float on=.65+.35*sin(t*2.+id*2.4+f);vec3 bc=.68+.32*cos(6.283*(id*.27+f*.2)+vec3(0.,2.1,4.2));c+=bc*(smoothstep(.0052,.003,length(d))*.9+exp(-dot(d,d)*7000.)*.3)*on*(.75+wake*.5);}
  return c;}
vec3 glacier(vec2 p,vec2 q,vec2 q0){
  float hz=.2;vec3 c=mix(vec3(.66,.78,.88),vec3(.36,.53,.75),smoothstep(hz,.44,p.y));c=mix(c,vec3(.15,.27,.52),smoothstep(.38,.7,p.y));c=mix(c,vec3(.05,.11,.28),smoothstep(.62,1.,p.y));
  // a winter moon with its halo
  vec2 m=q0-vec2(-min(.3,asp*.3),.825);float mr=length(m);c+=vec3(.55,.7,.9)*exp(-mr*mr*26.)*.3;c+=vec3(.7,.82,1.)*(exp(-pow((mr-.2)*55.,2.))*.13+exp(-pow((mr-.212)*80.,2.))*.06)*(1.+wake*.6);float md=smoothstep(.0425,.04,mr);c=mix(c,vec3(.8,.87,.95)*(.86+.14*smoothstep(.35,.6,fbm(m*22.+4.))),md*.92);
  float cl=fbm(vec2(q.x*1.1+t*.006,p.y*13.));c=mix(c,vec3(.8,.88,.96),smoothstep(.52,.8,cl)*.42*smoothstep(hz,.34,p.y)*smoothstep(.66,.38,p.y));
  float far=hz+jag(q.x*1.9+.3,91.)*.085;c=mix(c,mix(vec3(.58,.71,.84),vec3(.7,.81,.9),smoothstep(0.,.07,far-p.y)),smoothstep(.002,-.002,p.y-far));
  float wd=(hz-p.y)/hz;if(p.y<hz){c=mix(vec3(.5,.67,.8),vec3(.07,.2,.38),pow(wd,.6));float sh=vn(vec2(q.x*(11.-7.*wd)+sin(t*.25)*.2,pow(wd,.6)*44.-t*.5));c+=vec3(.6,.75,.85)*smoothstep(.72,.95,sh)*(1.-wd*.7)*.26;}
  for(int i=0;i<3;i++){float f=float(i);float n=1.9-f*.5;float x=q.x*n+f*1.63+.35+sin(t*.05+f)*.01;float ce=floor(x),fx=fract(x)-.5;float s=h1(ce*2.3+f*19.+1.);float b=hz-.012-f*.062;float bw=.3+.14*s;float prof=max(0.,1.-pow(abs(fx)/bw,1.8));float tp=(.06+.15*s)*(1.+f*.16)*(.3+.7*smoothstep(.02,.34,abs(q.x)+f*.03))*prof*(.5+.75*jag(x*2.6,f*23.+5.));float h=b+tp+sin(t*.5+ce+f)*.0012;
    float on=step(.24,s)*step(abs(fx),bw);float d=h-p.y;float sl=jag(x*2.6+max(d,0.)*3.2+.05,f*23.+5.)-jag(x*2.6+max(d,0.)*3.2-.05,f*23.+5.);float lit=smoothstep(.05,-.05,sl);vec3 ic=mix(vec3(.24,.45,.68),vec3(.78,.9,.97),lit)*(1.-f*.1);ic=mix(ic,vec3(.95,.98,1.),exp(-max(d,0.)*120.)*.55);ic=mix(ic,vec3(.14,.5,.68),smoothstep(.045,.0,p.y-b)*.62);ic*=.9+.2*vn(vec2(x*22.,p.y*90.+x*30.));
    c=mix(c,ic,on*smoothstep(-.0015,.0015,d)*step(b,p.y));float rf=b-(p.y-b)*-1.;float ry=b*2.-p.y;float rd=(h-b)-(b-p.y)*1.4;c=mix(c,vec3(.42,.66,.8),on*step(p.y,b)*smoothstep(0.,.02,rd)*(.34+.16*sin(p.y*420.+t*1.6))*.8);c+=vec3(.7,.85,.95)*on*smoothstep(.0022,.0006,abs(p.y-b))*.35*step(abs(fx),bw*.96);}
  float sb=.035+ridge(q.x*1.3,97.)*.07*smoothstep(-.1,.6,abs(q.x));float sd=sb-p.y;c=mix(c,mix(vec3(.62,.75,.9),vec3(.2,.34,.56),smoothstep(0.,.07,sd)),smoothstep(-.002,.002,sd));
  for(int i=0;i<3;i++){float f=float(i);float n=10.-f*2.6;vec2 e=vec2(q.x*n+sin(t*.3+p.y*4.+f*2.)*.5,p.y*n+t*(.35+f*.14));vec2 ei=floor(e),ef=fract(e)-.5;float r=h2(ei+f*31.);if(r>.55)c+=vec3(.85,.93,1.)*smoothstep(.07,.0,length(ef-(vec2(h2(ei+2.),h2(ei+5.))-.5)*.7))*(.34+.1*f);}
  return c;}
vec3 farside(vec2 p,vec2 q,vec2 q0){
  vec3 c=mix(vec3(.13,.15,.3),vec3(.03,.035,.11),smoothstep(.18,.6,p.y));c=mix(c,vec3(.012,.012,.05),smoothstep(.55,1.,p.y));
  float b=dot(q,vec2(.72,-.7))+.52;float mw=exp(-b*b*15.)*fbm(q*vec2(4.,4.)+6.);c+=mix(vec3(.2,.3,.62),vec3(.55,.3,.62),vn(q*3.))*mw*(.6+wake*.5);c-=vec3(.1)*exp(-b*b*80.)*fbm(q*9.+2.);
  // home, seen from a long way away
  vec2 g=q0-vec2(-min(.36,asp*.33),.815);float R=.1;float r=length(g)/R;float in1=smoothstep(1.,.985,r);vec3 n=vec3(g/R,sqrt(max(0.,1.-r*r)));vec2 sp=vec2(n.x/(.55+n.z)+t*.012,n.y/(.55+n.z));float land=smoothstep(.5,.56,fbm(sp*2.3+4.));float cls=smoothstep(.5,.72,fbm(sp*vec2(3.,5.)+vec2(t*.01,9.)));
  vec3 e=mix(mix(vec3(.05,.27,.58),vec3(.12,.5,.72),n.z),mix(vec3(.24,.5,.32),vec3(.64,.56,.36),vn(sp*6.)),land);e=mix(e,vec3(.95,.97,1.),cls*.8);float df=max(dot(n,normalize(vec3(.62,.5,.6))),0.);e*=.06+1.05*smoothstep(0.,.75,df);e+=vec3(.3,.6,1.)*pow(1.-n.z,2.6)*smoothstep(0.,.5,df)*.9;c=mix(c,e,in1);c+=vec3(.2,.5,1.)*exp(-max(r-1.,0.)*9.)*(1.-in1)*.5*smoothstep(-.7,.9,dot(g/R,vec2(.78,.62)));
  // silver ground, lit low from the right
  for(int i=0;i<4;i++){float f=float(i);float x=q.x*(1.5-f*.14)+f*4.3;float bs=.2-f*.047;float h=bs+(i==0?jag(x*1.3,f*11.+7.)*.1:(ridge(x,110.+f*7.)-.35)*.12);float d=h-p.y;float dh=i==0?jag(x*1.3+.04,7.)-jag(x*1.3-.04,7.):(ridge(x+.05,110.+f*7.)-ridge(x-.05,110.+f*7.))*1.5;float lit=clamp(.55-dh*3.2,0.,1.);
    vec3 m=mix(vec3(.2,.21,.33),vec3(.72,.73,.8),lit)*(1.-f*.17);m*=.86+.28*fbm(vec2(x*9.,p.y*50.+f*5.));m*=1.-smoothstep(.0,.16,d)*.42;
    if(i>0){float cn=3.2-f*.5;vec2 cp=vec2(x*cn,(d*(15.-f*3.)));vec2 ci=floor(cp),cf=fract(cp)-.5;float cs=h2(ci+f*41.);if(cs>.42&&ci.y>=0.){vec2 cd=(cf-vec2(0.,.0))*vec2(1.,1.25);float cr=.16+.2*fract(cs*9.);float l=length(cd)/cr;float sid=cd.x/cr;m=mix(m,m*mix(1.25,.34,smoothstep(-.7,.7,sid)),smoothstep(1.,.86,l));m=mix(m,m*1.5+.04,smoothstep(.2,.05,abs(l-1.02))*smoothstep(.5,-.8,sid)*.6);}}
    m=mix(m,vec3(.8,.82,.92),exp(-max(d,0.)*190.)*.35);c=mix(c,m,smoothstep(-.0015,.0015,d));}
  // the first visitor left a flag and a lander
  vec2 l=q-vec2(.25,.212);float ld=step(abs(l.x),.021)*step(abs(l.y-.021),.008)+step(abs(l.x),.014-(l.y-.029)*.3)*step(.029,l.y)*step(l.y,.047);float lg=smoothstep(.0022,.0008,abs(abs(l.x)-.018-(.016-l.y)*.55))*step(-.012,l.y)*step(l.y,.016);c=mix(c,mix(vec3(.55,.42,.28),vec3(.95,.8,.5),step(0.,l.x)),clamp(ld,0.,1.)*.9);c=mix(c,vec3(.6,.6,.7),lg);c+=vec3(1.,.8,.4)*exp(-dot(l-vec2(0.,.036),l-vec2(0.,.036))*9000.)*(.5+wake);
  return c;}
`;
const SKY_CALL = ['shore(p,q)', 'pines(p,q)', 'peaks(p,q)', 'dawn(p,q,q0)', 'dunes(p,q)', 'reef(p,q)', 'city(p,q,q0)', 'isles(p,q)', 'blossom(p,q)', 'fair(p,q,q0)', 'glacier(p,q,q0)', 'farside(p,q,q0)'];
const PAINTS = PAINT.split(/^(?=vec3 )/m).slice(1);
const FS_SKY = i => `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform float t,asp,wake,fade;${NOISE}
${PAINTS[i]}
void main(){vec2 p=uv;vec2 q0=vec2((p.x-.5)*asp,p.y),q=vec2((p.x-.5)*max(asp,.95),p.y);
  vec3 c=${SKY_CALL[i]};
  // stars: three sizes, slow twinkle
  float up=smoothstep(.3,.62,p.y);for(int i=0;i<3;i++){float s=34.+float(i)*30.;vec2 g=q0*s,id=floor(g);vec2 f=fract(g)-.5;float r=h2(id+float(i)*7.);if(r>.82){vec2 o2=(vec2(h2(id+3.),h2(id+9.))-.5)*.6;float tw=.55+.45*sin(t*(.6+r*2.)+r*40.);c+=vec3(.95,.92,1.)*smoothstep(.13,.0,length(f-o2))*tw*up*(.8-.2*float(i))*(.7+wake*.6);}}
  c*=1.+wake*.16;o=vec4(c*fade,fade);}`;

const VS_INST = `#version 300 es
layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec4 c;layout(location=3) in vec2 d;
uniform vec4 view;uniform vec2 res;out vec2 p;out vec4 col;flat out vec2 pr;flat out float kind;flat out vec2 sz;flat out float px;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;p=q;col=c;pr=d;kind=b.y;sz=a.zw;px=1./view.z;float s=sin(b.x),k=cos(b.x);vec2 w=q*a.zw;w=vec2(w.x*k-w.y*s,w.x*s+w.y*k)+a.xy;
 vec2 g=(w*view.z+view.xy)/res*2.-1.;gl_Position=vec4(g.x,-g.y,0,1);}`;
const FS_INST = `#version 300 es
precision highp float;in vec2 p;in vec4 col;flat in vec2 pr;flat in float kind;flat in vec2 sz;flat in float px;out vec4 o;uniform float t;${NOISE}
float star(vec2 q,float n,float k){float a=atan(q.x,-q.y),s=6.28318/n;a=mod(a+s*.5,s)-s*.5;vec2 v=vec2(cos(a),abs(sin(a)))*length(q);vec2 A=vec2(1.,0.),B=vec2(cos(s*.5),sin(s*.5))*k;vec2 e=B-A,w=v-A;float d=(e.x*w.y-e.y*w.x)/length(e);return -d;}
vec4 over(vec4 a,vec4 b){return a+b*(1.-a.a);}
void main(){int k=int(kind+.5);float r=length(p);float aa=px*1.2/sz.x;vec3 L=normalize(vec3(-.45,-.65,.62));o=vec4(0);
 if(k==0){float g=exp(-r*r*4.5)-.011;o=vec4(col.rgb*max(g,0.)*col.a,0);}
 else if(k==14){float g=smoothstep(1.,.2,r);o=vec4(col.rgb*g*col.a,g*col.a);}
 else if(k==11){float m=smoothstep(1.,1.-aa*2.,r);o=vec4(col.rgb,1.)*m*col.a;}
 else if(k==12){float g=exp(-p.y*p.y*5.)*(1.-r*r>0.?1.:0.);float l=smoothstep(-1.,.8,p.x)*smoothstep(1.,.75,p.x);o=vec4(col.rgb*g*l*col.a,0);}
 else if(k==13){float g=exp(-abs(p.x)*5.)*exp(-abs(p.y)*42.)+exp(-abs(p.y)*5.)*exp(-abs(p.x)*42.)+exp(-r*r*26.)*.7;g*=smoothstep(1.,.5,r);o=vec4(col.rgb*g*col.a,0);}
 else if(k==8){float d=abs(r-(1.-pr.x-.02));float g=smoothstep(pr.x,0.,d);o=vec4(col.rgb*g*g*col.a,0);}
 else if(k==7){float y=abs(p.y)*sz.y;float core=smoothstep(pr.x+px,pr.x-px*.3,y);float gl=exp(-y*y/(sz.y*sz.y)*5.)*.34;float fl=.8+.2*sin(p.x*sz.x*.8-t*3.);o=vec4(col.rgb*(core*fl+gl)*col.a,core*col.a*.4);}
 else if(k==15){float g=smoothstep(1.,.99,r);float w=.5+.5*sin(r*20.+t*2.2);o=vec4(col.rgb*g*(.035+.05*w*w*w)*col.a*(1.-r*.5),0);}
 else if(k==1||k==2||k==3||k==4){ // glass beads; the shape set inside tells them apart
  float lit=pr.x,sd=pr.y;vec2 q=p*1.45;float R=length(q);float m=smoothstep(1.,1.-aa*1.8,R);vec3 n=vec3(q,sqrt(max(0.,1.-R*R)));float df=max(dot(n,L),0.),fr=pow(1.-n.z,2.4);
  vec3 b=col.rgb;vec3 deep=b*.24+vec3(.02,.02,.07);vec3 c;
  if(k==1){c=mix(deep*1.5,b*.86,.28+.6*df);c+=b*pow(max(dot(n,normalize(vec3(.5,.7,.35))),0.),3.)*.35;}
  else{c=mix(deep*.7,deep*2.1,df);}
  c+=b*fr*(k==1?.4:.9);float in1=0.;
  if(k==2){float s=star(q/.8,5.,.5);float a2=atan(q.x,-q.y);float fac=.74+.26*sign(sin(a2*5.));in1=smoothstep(aa*2.,-aa*2.,s*.8);vec3 g=mix(b*1.12+.03,b*1.5+.12,lit)*fac*(1.-.2*R);g+=lit*vec3(1.,.8,.5)*.6*(1.-R);c=mix(c,g,in1);}
  if(k==3){float s=abs(q.x)*1.25+abs(q.y)*.85-.62;in1=smoothstep(aa*2.,-aa*2.,s);float fac=(q.x*1.25<0.?.72:1.)*(q.y<0.?1.18:.86);c=mix(c,b*fac*(1.05+lit*.7),in1);}
  if(k==4){vec2 g=vec2(q.x*.92+q.y*.4,(q.y*.92-q.x*.4)*3.);float gr=length(g);float rg=smoothstep(.1,.04,abs(gr-.82));float d=smoothstep(.44+aa*2.,.44-aa*2.,R);c=mix(c,b*(1.1-.7*length(q-vec2(-.15,-.2))),d);c=mix(c,vec3(1.,.93,.86),rg*(d>.5&&g.y<0.?0.:1.));}
  c+=b*lit*(k==1?.42:.35)*(1.3-R*.9);
  float sp=smoothstep(.3,.08,length((q-vec2(-.36,-.46))*vec2(1.,1.25)));c+=vec3(1.)*sp*(k==1?.85:.65);c+=vec3(.8,.9,1.)*smoothstep(.09,.02,abs(R-.86))*max(0.,dot(normalize(q+1e-4),vec2(.55,.83)))*.45;
  float sh=smoothstep(1.45,.8,length(p*1.45-vec2(.05,.16)))*.42*(1.-lit);o=over(vec4(c,1.)*m,vec4(vec3(.03,.01,.08)*sh,sh))*col.a;
  o.rgb+=b*lit*exp(-R*R*1.1)*.3*(1.-m)*col.a;}
 else if(k==5){vec2 q=p*sz;float hl=sz.x-sz.y;q.x-=clamp(q.x,-hl,hl);float R=length(q)/(sz.y/1.5);float m=smoothstep(1.,1.-px*2./sz.y,R);float up=q.y/(sz.y/1.5);float ny=up;float nz=sqrt(max(0.,1.-R*R));vec2 nr=vec2(pr.y,-1.);
  vec3 b=col.rgb;float df=.5-.5*ny*sign(cos(pr.y));vec3 c=mix(b*.3+vec3(.02,.02,.08),b*.85,df*.85);c+=vec3(1.)*smoothstep(.3,.0,abs(ny*sign(cos(pr.y))+.5))*.42*smoothstep(1.,.7,abs(p.x));c+=b*pow(1.-nz,2.)*.5+b*pr.x*.95;
  float sh=smoothstep(1.5,.7,R)*.4;o=over(vec4(c,1.)*m,vec4(vec3(.03,.01,.08)*sh,sh))*col.a;}
 else if(k==6){vec2 q=p*2.6;float R=length(q);float m=smoothstep(1.,.86,R);float a=atan(q.y,q.x)+pr.x;float s=.5+.5*cos(a*5.);vec3 c=mix(vec3(1.,.97,.9),col.rgb,smoothstep(.15,1.,R));float gl=exp(-R*R*.55);o=vec4(c*1.5*m+col.rgb*gl*(.55+.18*s),m)*col.a;}
 else if(k==9){vec2 q=p*1.22;float R=length(q);float m=smoothstep(1.,1.-aa*1.5,R);vec3 n=vec3(q,sqrt(max(0.,1.-R*R)));float df=max(dot(n,L),0.);float band=sin((q.y+q.x*.3)*9.+fbm(vec2(q.x*2.+t*.08+pr.x,q.y*3.))*5.);
  vec3 c=mix(col.rgb*.62,col.rgb*1.12,.5+.5*band);c=mix(c*.2+vec3(.05,.05,.13),c,smoothstep(0.,.9,df));c+=vec3(1.,.75,.6)*pow(1.-n.z,3.)*.7;float at=exp(-max(R-1.,0.)*9.)*.45*(1.-m)*smoothstep(1.22,1.,R);o=vec4(c*m+col.rgb*at,m)*col.a;}
 else if(k==16){vec2 q=p*sz;float hl=sz.x-sz.y;float x=q.x-clamp(q.x,-hl,hl);float w=sz.y*(.62-.16*abs(q.x)/hl);float R=length(vec2(x,q.y));float m=smoothstep(w,w-px*1.5,R);float ny=q.y/w;vec3 c=mix(col.rgb*.35,col.rgb*1.1,.5-.5*ny*sign(cos(pr.y)));c+=smoothstep(.3,0.,abs(ny*sign(cos(pr.y))+.35))*.4;float hub=length(q);c=mix(c,vec3(.16,.09,.14),smoothstep(px,-px,hub-sz.y*.36));float sh=smoothstep(w*1.7,w*.7,R)*.4;o=over(vec4(c,1.)*m,vec4(vec3(.03,.01,.08)*sh,sh))*col.a;}
 else if(k==17){vec2 q=p*sz;float e=smoothstep(1.,.82,abs(p.x))*smoothstep(1.,.86,abs(p.y));vec2 dr=vec2(cos(pr.x),sin(pr.x)),u=vec2(dot(q,dr),dot(q,vec2(-dr.y,dr.x)));float n=vn(vec2(u.x*.12-t*2.6,u.y*.9));float n2=vn(vec2(u.x*.2-t*3.4,u.y*1.7+7.));float s=smoothstep(.55,.9,n)*.5+smoothstep(.66,.95,n2)*.6;o=vec4(col.rgb*(s+.1)*e*col.a,.02*e);}
 else if(k==18){vec2 q=p*1.45;float R=length(q);float m=smoothstep(1.06,1.02,R);float cr=smoothstep(.05,.015,abs(vn(q*3.4+pr.y)-.5));vec3 n=vec3(q,sqrt(max(0.,1.-min(R*R,1.))));float df=max(dot(n,L),0.);vec3 c=col.rgb*(.3+.85*df)*(.8+.35*vn(q*7.+pr.y));c=mix(c,vec3(1.,.62,.18)*1.35,cr*(pr.x>.5?1.:.85)*step(R,.95));float hole=pr.x>.5?smoothstep(.44,.5,vn(q*2.4+pr.y*1.7)):1.;o=vec4(c*m*hole,m*hole)*col.a;}
 else if(k==19){ // a flower: pr.x is how far it has opened
  float a=atan(p.x,-p.y)+pr.y;float op=pr.x;float lob=.5+.5*cos(a*6.);float R1=mix(.34,.98,op)*(.66+.34*sqrt(lob));float m=smoothstep(R1,R1-aa*2.2,r);float vein=smoothstep(.2,0.,1.-lob)*.16;vec3 c=mix(col.rgb*.62,col.rgb*1.12+.05,smoothstep(.3,.95,r/max(R1,.01)));c+=vein;c*=.82+.18*lob;c=mix(c,c*.7,(1.-op)*.5);float sh=smoothstep(R1+.16,R1-.1,length(p-vec2(.03,.07)))*.3;o=over(vec4(c,1.)*m,vec4(vec3(.05,.01,.08)*sh,sh))*col.a;}
 else if(k==20){ // a fairground drum: pr.x is the kick of the last hit
  vec2 q=p*1.3;float R=length(q);float m=smoothstep(1.,1.-aa*1.8,R);float a=atan(q.y,q.x);float w=sin(a*6.+pr.y);vec3 c=mix(col.rgb,vec3(1.,.93,.84),smoothstep(-aa*9.,aa*9.,w));c*=.78+.34*dot(normalize(vec3(q*.7,.8)),L);float rim=smoothstep(.76,.79,R);vec3 br=mix(vec3(.5,.24,.3),vec3(1.,.84,.52),.5-.5*dot(q,vec2(.6,.75)));c=mix(c,br,rim);float in1=smoothstep(.5,.47,R);c=mix(c,mix(vec3(.98,.9,.78),vec3(1.,.97,.9),.5-q.y*.5),in1);float s=star(q/.36,5.,.5);c=mix(c,col.rgb*.95,smoothstep(aa*3.,-aa*3.,s*.36));
  float ba=mod(a+.19635,.3927)-.19635;vec2 bp=vec2(cos(ba),sin(ba))*R-vec2(.885,0.);float bl=.5+.5*sin(floor((a+.19635)/.3927)*3.1416+t*5.);c+=vec3(1.,.86,.55)*smoothstep(.07,.03,length(bp))*(.35+.7*bl);c+=pr.x*vec3(.6,.5,.35);float sh=smoothstep(1.3,.85,length(q-vec2(.04,.12)))*.42;o=over(vec4(c,1.)*m,vec4(vec3(.03,.01,.08)*sh,sh))*col.a;o.rgb+=col.rgb*exp(-R*R*.9)*(.16+pr.x*.8)*(1.-m)*col.a;}
 else if(k==21){ // an icicle, broad above and pointed below
  float y=p.y*.5+.5;float w=.72*pow(max(1.-y,0.),.72)*(1.-.12*sin(y*16.));float cap=smoothstep(0.,.1,y);float m=smoothstep(w,w-aa*2.4,abs(p.x))*cap;float fx=p.x/max(w,.02);vec3 c=mix(col.rgb*.42,col.rgb*1.05,smoothstep(.5,-.6,fx));c=mix(c,vec3(1.),smoothstep(.16,.0,abs(fx+.38))*.72);c+=vec3(.1,.16,.2)*smoothstep(.5,1.,y);float sh=smoothstep(w+.3,w-.1,abs(p.x-.06))*cap*.26*(1.-y*.5);o=over(vec4(c,1.)*m*.94,vec4(vec3(.02,.02,.09)*sh,sh))*col.a;}
 else if(k==10){float a=atan(p.y,p.x);float s=sin(a*3.+log(max(r,.02))*7.*pr.x-t*3.*pr.x);float ring=exp(-pow((r-.62)*6.5,2.));float hole=smoothstep(.62,.42,r);vec3 c=col.rgb*(ring*(.72+.3*s)+smoothstep(.62,.1,r)*max(s,0.)*.35);float g=exp(-pow(max(r-.6,0.)*5.,2.))*.3*smoothstep(1.,.8,r);o=vec4(c+col.rgb*g,clamp(hole*.92+ring*.5,0.,1.))*col.a;}
}`;

const VS_TEX = `#version 300 es
uniform vec4 view;uniform vec2 res;uniform vec4 box;uniform float rot,wob,t;out vec2 uv;
void main(){int n=12;int c=gl_VertexID/6,v=gl_VertexID%6;vec2 k=v==0?vec2(0,0):v==1||v==3?vec2(1,0):v==2||v==5?vec2(0,1):vec2(1,1);vec2 g=(vec2(c%n,c/n)+k)/float(n);uv=g;vec2 q=g*2.-1.;
 q.x+=sin(q.y*2.6+t*1.3)*.018*wob;q.y+=sin(q.x*3.1+t*1.7)*.026*wob;q*=box.zw;float s=sin(rot),h=cos(rot);q=vec2(q.x*h-q.y*s,q.x*s+q.y*h)+box.xy;vec2 z=(q*view.z+view.xy)/res*2.-1.;gl_Position=vec4(z.x,-z.y,0,1);}`;
const FS_TEX = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D tex;uniform vec4 tint;uniform float rev,glow,t,gl2;${NOISE}
void main(){vec4 c=texture(tex,uv);if(gl2>.5){vec2 e=vec2(.018,0);float s=0.;for(int i=0;i<12;i++){float a=float(i)*.5236;s+=texture(tex,uv+vec2(cos(a),sin(a))*(.012+.016*float(i%3)),2.).a;}s/=12.;
  float n=fbm(uv*5.+vec2(t*.07,-t*.05));float m=smoothstep(0.,.22,rev*1.3-n-distance(uv,vec2(.5))*.35+.05);float edge=smoothstep(0.,.1,m)*smoothstep(1.,.35,m);
  float neb=fbm(uv*3.5+vec2(-t*.05,t*.03));vec3 k=c.rgb*(.74+.4*neb);k+=tint.rgb*edge*1.4*c.a;float st=step(.985,h2(floor(uv*70.)))*(.5+.5*sin(t*2.+h2(floor(uv*70.))*900.));vec2 f=fract(uv*70.)-.5;k+=c.a*st*smoothstep(.4,.0,length(f))*.8;
  o=vec4(k*m,c.a*m*.9)*tint.a;o.rgb+=tint.rgb*s*(1.-c.a)*m*glow*tint.a;}
 else o=vec4(c.rgb*tint.rgb*glow,c.a)*tint.a;}`;

const FS_DOWN = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D s;uniform vec2 px;uniform float first;
void main(){vec3 c=texture(s,uv).rgb*4.;c+=texture(s,uv+px*vec2(1,1)).rgb+texture(s,uv+px*vec2(-1,1)).rgb+texture(s,uv+px*vec2(1,-1)).rgb+texture(s,uv+px*vec2(-1,-1)).rgb;c/=8.;if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.86,1.5,l);}o=vec4(min(c,vec3(8.)),1);}`;
const FS_UP = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D s;uniform vec2 px;
void main(){vec3 c=vec3(0);c+=texture(s,uv+px*vec2(-1,0)).rgb+texture(s,uv+px*vec2(1,0)).rgb+texture(s,uv+px*vec2(0,1)).rgb+texture(s,uv+px*vec2(0,-1)).rgb;c*=2.;c+=texture(s,uv+px*vec2(1,1)).rgb+texture(s,uv+px*vec2(-1,1)).rgb+texture(s,uv+px*vec2(1,-1)).rgb+texture(s,uv+px*vec2(-1,-1)).rgb;o=vec4(c/12.,1);}`;
const FS_POST = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D s,b;uniform float t,asp,dim,flash,blur;uniform vec2 focus;uniform vec4 rip[4];${NOISE}
void main(){vec2 u=uv;for(int i=0;i<4;i++){vec4 r=rip[i];if(r.w<=0.)continue;vec2 d=(uv-r.xy)*vec2(asp,1.);float l=length(d);float w=exp(-pow((l-r.z)*16.,2.));u-=d/max(l,.001)*w*r.w*vec2(1./asp,1.);}
 vec3 c=texture(s,u).rgb;vec3 g=texture(b,u).rgb;
 float l2=distance((uv-focus)*vec2(asp,1.),vec2(0));float sp=smoothstep(.05,.42,l2);c*=1.-dim*sp*.72;
 c+=g*.85;c=mix(c,c*.35+g*.4,blur);c+=flash*vec3(1.,.95,.88);
 vec2 v=(uv-.5)*vec2(min(asp,1.2),1.);c*=1.-dot(v,v)*.42;
 vec3 x=max(c-.72,0.);c=min(c,.72)+x/(1.+x*2.1)*.62;c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.07);c+=(h2(uv*913.+fract(t))-.5)*.016;o=vec4(c,1);}`;

class GL {
  constructor(cv) {
    this.cv = cv; const gl = this.gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.boot(); this.max = 1; this.quality = 1;
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.dead = true; });
    cv.addEventListener('webglcontextrestored', () => { this.boot(); this.dead = false; this.w = 0; this.onrestore && this.onrestore(); });
  }
  boot() {
    const gl = this.gl; gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float');
    this.pSky = []; this.pIn = this.prog(VS_INST, FS_INST); this.pTex = this.prog(VS_TEX, FS_TEX);
    this.pDown = this.prog(VS_FULL, FS_DOWN); this.pUp = this.prog(VS_FULL, FS_UP); this.pPost = this.prog(VS_FULL, FS_POST);
    this.N = 3000; this.data = new Float32Array(this.N * 14); this.n = 0;
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[0, 4, 0], [1, 4, 16], [2, 4, 32], [3, 2, 48]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 56, o); gl.vertexAttribDivisor(l, 1); });
    this.empty = gl.createVertexArray(); gl.bindVertexArray(null); this.rts = null; this.tx = {};
  }
  prog(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); }
    return { p, u };
  }
  skyProg(i) { return this.pSky[i] = this.pSky[i] || this.prog(VS_FULL, FS_SKY(i)); }
  rt(w, h, hdr = this.hdr) {
    const gl = this.gl; w = Math.max(2, w | 0); h = Math.max(2, h | 0); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    hdr ? gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null) : gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (hdr && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.hdr = false; return this.rt(w, h, false); }
    return { t, f, w, h };
  }
  size(w, h) {
    if (this.w === w && this.h === h && this.rts) return; const gl = this.gl; this.w = this.cv.width = w; this.h = this.cv.height = h;
    if (this.rts) [this.rts.sky, this.rts.main, ...this.rts.b].forEach(r => { gl.deleteTexture(r.t); gl.deleteFramebuffer(r.f); });
    const b = []; let bw = w / 2, bh = h / 2; for (let i = 0; i < 5 && Math.min(bw, bh) > 6; i++) { b.push(this.rt(bw, bh)); bw /= 2; bh /= 2; }
    const k = Math.min(1, Math.sqrt(420000 / (w * h))); this.rts = { sky: this.rt(w * k, h * k), main: this.rt(w, h), b };
  }
  to(r) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, r ? r.f : null); gl.viewport(0, 0, r ? r.w : this.w, r ? r.h : this.h); }
  use(p) { this.gl.useProgram(p.p); return p.u; }
  bind(unit, t) { this.gl.activeTexture(this.gl.TEXTURE0 + unit); this.gl.bindTexture(this.gl.TEXTURE_2D, t); }
  texture(id, canvas) {
    const gl = this.gl; if (this.tx[id]) gl.deleteTexture(this.tx[id]); const t = this.tx[id] = gl.createTexture(); this.bind(0, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  begin(sky, view, t) {
    const gl = this.gl; this.t = t; this.view = view; this.n = 0; gl.disable(gl.BLEND); gl.bindVertexArray(this.empty);
    // the sky moves slowly, so it is repainted every other frame
    this.tick = (this.tick | 0) + 1;
    if (this.tick % 2 || this.skyKey !== this.w + 'x' + this.h + sky.w0) {
      this.skyKey = this.w + 'x' + this.h + sky.w0; this.to(this.rts.sky);
      const paint = (i, fade) => { const u = this.use(this.skyProg(i)); gl.uniform1f(u.t, t); gl.uniform1f(u.asp, this.w / this.h); gl.uniform1f(u.wake, sky.wake); gl.uniform1f(u.fade, fade); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      paint(sky.w0, 1); if (sky.mix > 0) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); paint(sky.w1, Math.min(1, sky.mix)); gl.disable(gl.BLEND); }
    }
    this.to(this.rts.main); const d = this.use(this.pUp); this.bind(0, this.rts.sky.t); gl.uniform1i(d.s, 0); gl.uniform2f(d.px, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  q(kind, x, y, hw, hh, col, a = 1, rot = 0, p0 = 0, p1 = 0) {
    if (this.n >= this.N) this.flush(); const d = this.data; let i = this.n++ * 14;
    d[i++] = x; d[i++] = y; d[i++] = hw; d[i++] = hh; d[i++] = rot; d[i++] = kind; d[i++] = 0; d[i++] = 0; d[i++] = col[0]; d[i++] = col[1]; d[i++] = col[2]; d[i++] = a; d[i++] = p0; d[i] = p1;
  }
  seg(x0, y0, x1, y1, w, col, a, core = .12) { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy); if (l > .01) this.q(K.LINE, (x0 + x1) / 2, (y0 + y1) / 2, l / 2, w, col, a, Math.atan2(dy, dx), core); }
  flush() {
    if (!this.n) return; const gl = this.gl, u = this.use(this.pIn); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * 14);
    gl.uniform4f(u.view, ...this.view); gl.uniform2f(u.res, this.w, this.h); gl.uniform1f(u.t, this.t); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n); gl.bindVertexArray(this.empty); this.n = 0;
  }
  sprite(id, x, y, hw, hh, o = {}) {
    if (!this.tx[id]) return; this.flush(); const gl = this.gl, u = this.use(this.pTex), c = o.tint || [1, 1, 1]; this.bind(0, this.tx[id]); gl.uniform1i(u.tex, 0);
    gl.uniform4f(u.view, ...this.view); gl.uniform2f(u.res, this.w, this.h); gl.uniform4f(u.box, x, y, hw, hh); gl.uniform1f(u.rot, o.rot || 0); gl.uniform1f(u.wob, o.wob || 0); gl.uniform1f(u.t, this.t);
    gl.uniform4f(u.tint, c[0], c[1], c[2], o.a ?? 1); gl.uniform1f(u.rev, o.rev ?? 1); gl.uniform1f(u.glow, o.glow ?? 1); gl.uniform1f(u.gl2, o.light ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 864);
  }
  end(fx) {
    this.flush(); const gl = this.gl, { main, b } = this.rts; gl.disable(gl.BLEND); gl.bindVertexArray(this.empty);
    let u = this.use(this.pDown); gl.uniform1i(u.s, 0); let src = main;
    b.forEach((r, i) => { this.to(r); this.bind(0, src.t); gl.uniform2f(u.px, 1 / src.w, 1 / src.h); gl.uniform1f(u.first, i ? 0 : 1); gl.drawArrays(gl.TRIANGLES, 0, 3); src = r; });
    u = this.use(this.pUp); gl.uniform1i(u.s, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = b.length - 1; i > 0; i--) { this.to(b[i - 1]); this.bind(0, b[i].t); gl.uniform2f(u.px, 1 / b[i].w, 1 / b[i].h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.BLEND); this.to(null); u = this.use(this.pPost); this.bind(0, main.t); this.bind(1, b[0].t); gl.uniform1i(u.s, 0); gl.uniform1i(u.b, 1);
    gl.uniform1f(u.t, this.t % 10); gl.uniform1f(u.asp, this.w / this.h); gl.uniform1f(u.dim, fx.dim); gl.uniform1f(u.flash, fx.flash); gl.uniform1f(u.blur, fx.blur); gl.uniform2f(u.focus, fx.focus[0], fx.focus[1]);
    const r = new Float32Array(16); fx.rip.slice(-4).forEach((v, i) => r.set(v, i * 4)); gl.uniform4fv(u.rip, r); gl.drawArrays(gl.TRIANGLES, 0, 3); this.bind(0, null);
  }
}
