// The picture: a 3D scene drawn small, given drawn outlines, and enlarged so every pixel shows.
//
// One shader draws almost everything. Colours are used as written (no colour management): light is
// counted in steps, as a painter of sprites would. The scene goes into a small target together with
// normals and depth; `compose` finds edges in those, adds mist, light shafts and the hour's colour;
// `present` enlarges it by a whole number and adds the glow.
import * as T from './three.module.min.js';
T.ColorManagement.enabled = false;

export const PPU = 22;                    // small pixels per metre
const PITCH = 35 * Math.PI / 180, DIST = 60;
export const RIGHT = new T.Vector3(1, 0, -1).normalize();
export const BACK = new T.Vector3(Math.cos(PITCH) * Math.SQRT1_2, Math.sin(PITCH), Math.cos(PITCH) * Math.SQRT1_2); // towards the eye
export const UP = new T.Vector3().crossVectors(BACK, RIGHT).normalize();

// Shared by every material.
export const U = {
  uTime: { value: 0 }, uSun: { value: new T.Vector3(.5, .7, .2) }, uSunCol: { value: new T.Color(1, 1, 1) },
  uSky: { value: new T.Color(.5, .5, .6) }, uGround: { value: new T.Color(.4, .4, .4) },
  uPL: { value: Array.from({ length: 10 }, () => new T.Vector4(0, -99, 0, 1)) }, uPC: { value: Array.from({ length: 10 }, () => new T.Vector3()) },
  uCloud: { value: .5 }, uWind: { value: 1 }, uMirror: { value: 0 }, uWater: { value: -50 },
  uFocus: { value: new T.Vector4(0, 0, 0, 0) }, uRes: { value: new T.Vector2(1, 1) }, uFeet: { value: new T.Vector3() },
  uFrost: { value: 0 }, uBody: { value: 1 }, uEdge4: { value: new T.Vector4(-99, -99, 999, 999) },
};
const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float bayer(vec2 p){ivec2 q=ivec2(mod(p,4.));int i=q.x+q.y*4;int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);return (float(m[i])+.5)/16.;}
`;
const VERT = `
#include <common>
#include <shadowmap_pars_vertex>
attribute vec4 fx; // sway, glow, outline (1 full, .5 leaves, 0 ground), hides the hero (1)
varying vec3 vCol,vN,vW; varying vec4 vFx; varying vec2 vUv2;
uniform float uTime,uWind,uMirror,uWater; uniform vec3 uFeet;
#ifdef BONES
attribute float bone; uniform mat4 uB[BONES];
#endif
#ifdef GRASS
attribute vec4 iPos; attribute vec4 iCol; 
#endif
void main(){
  vec3 p=position,n=normal; vCol=color; vFx=fx; vUv2=uv;
  #ifdef BONES
  mat4 bm=uB[int(bone+.5)]; p=(bm*vec4(p,1.)).xyz; n=normalize(mat3(bm)*n);
  #endif
  #ifdef GRASS
  float gh=p.y; p=iPos.xyz+vec3(p.x,0.,-p.x)*.7071*iPos.w+vec3(0.,p.y*iPos.w*iCol.a,0.); n=vec3(0.,1.,0.);
  vCol=iCol.rgb*mix(.93,1.16,gh); 
  vec2 away=p.xz-uFeet.xz; float near=smoothstep(.75,.1,length(away))*step(abs(uFeet.y-iPos.y),.8);
  p.xz+=normalize(away+.001)*near*gh*.35; p.y-=near*gh*.16;
  #endif
  #ifdef USE_INSTANCING
  p=(instanceMatrix*vec4(p,1.)).xyz; n=normalize(mat3(instanceMatrix)*n);
  #ifdef USE_INSTANCING_COLOR
  vCol*=instanceColor;
  #endif
  #endif
  vec4 worldPosition=modelMatrix*vec4(p,1.);
  vN=normalize(mat3(modelMatrix)*n);
  if(fx.x>0.){ float t=uTime*1.5+worldPosition.x*.35+worldPosition.z*.22; float s=(sin(t)+.5*sin(t*2.3+worldPosition.z))*.5+.35*sin(uTime*4.+worldPosition.x*3.); worldPosition.xz+=vec2(.12,.07)*fx.x*s*uWind; }
  vW=worldPosition.xyz;
  vec3 transformedNormal=normalMatrix*n;
  #include <shadowmap_vertex>
  if(uMirror>.5) worldPosition.y=2.*uWater-worldPosition.y;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
}`;
const FRAG = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
layout(location=1) out vec4 gN;
varying vec3 vCol,vN,vW; varying vec4 vFx; varying vec2 vUv2;
uniform float uBody,uTime,uCloud,uMirror,uWater,uFlash,uFade,uOpacity,uFrost; uniform vec3 uSun,uSunCol,uSky,uGround,uTint,uRim,uPC[10]; uniform vec4 uPL[10],uFocus; uniform vec2 uRes; uniform vec4 uFlashCol,uEdge4;
${NOISE}
#ifdef LAND
uniform sampler2D uMap; uniform vec2 uSize; uniform vec3 uCliffA,uCliffB,uCliffC; uniform float uBase;
#endif
void main(){
  if(uMirror>.5&&vW.y<uWater+.02) discard;
  { float e=min(min(vW.x-uEdge4.x,vW.z-uEdge4.y),min(uEdge4.z-vW.x,uEdge4.w-vW.z)); if(e<3.&&bayer(gl_FragCoord.xy)*3.>e+(vn(vW.xz*.6)-.5)*2.) discard; }
  if(uFade<1.&&bayer(gl_FragCoord.xy)>=uFade) discard;
  #ifdef CROWN
  { vec2 q=vUv2-.5; if(dot(q,q)>.25) discard; }
  #endif
  if(vFx.w>.5&&uFocus.w>0.&&uMirror<.5){ // open a window on the hero behind roofs and trees
    float d=length((gl_FragCoord.xy-uFocus.xy)*vec2(1.,.85))/uFocus.w;
    if(gl_FragCoord.z<uFocus.z&&d<1.&&bayer(gl_FragCoord.xy)>d*d*d*.95+.12) discard;
  }
  vec3 N=normalize(vN),base=vCol; float glow=vFx.y;
  #ifdef LAND
  if(N.y>.72){ vec4 m=texture(uMap,vW.xz/uSize); base=m.rgb; if(vW.y<uWater) base*=mix(vec3(1.),vec3(.45,.62,.66),clamp((uWater-vW.y)*1.4,0.,1.)); glow=m.a<.5?1.:0.; }
  else {
    float along=dot(vW.xz,normalize(vec2(-N.z,N.x)+1e-4));
    float y=vW.y+vn(vec2(along*.7,vW.y*.4))*.5, row=floor(y*2.2), off=h21(vec2(row,3.))*7.;
    float cell=floor((along+off)*(.7+.5*h21(vec2(row,9.)))), r=h21(vec2(cell,row));
    float fy=fract(y*2.2), fxx=fract((along+off)*(.7+.5*h21(vec2(row,9.))));
    base=r<.4?uCliffA:r<.8?uCliffB:mix(uCliffA,uCliffC,.5);
    base*=mix(1.,.72,step(fy,.14)); base*=mix(1.,.8,step(fxx,.07)); base=mix(base,uCliffC,step(.86,fy)*.55);
    base*=mix(.62,1.,smoothstep(uBase-3.,uBase+1.5,vW.y));
    N=normalize(N+vec3(r-.5,(fy-.4)*.6,h21(vec2(row,cell))-.5)*.55);
  }
  #endif
  base*=uTint;
  float sh=getShadowMask();
  float cl=mix(1.,smoothstep(.36,.44,vn(vW.xz*.09+vW.y*.05+uTime*vec2(.05,.03))*.7+vn(vW.xz*.23-uTime*.04)*.3),uCloud);
  float nl=dot(N,uSun);
  #ifdef CROWN
  nl=nl*.75+.2;
  #endif
  float l=nl*min(sh,cl*.75+.25); l=l<.06?0.:l<.34?.42:l<.7?.78:1.;
  vec3 light=mix(uGround,uSky,N.y*.5+.5)+uSunCol*l;
  float bd=(bayer(gl_FragCoord.xy)-.5)*.16;
  for(int i=0;i<10;i++){ vec3 d=uPL[i].xyz-vW; float r=length(d)/uPL[i].w; if(r<1.){ float a=(1.-r)*(1.-r)*(.45+.55*max(0.,dot(N,d/max(length(d),.01)))); a=floor(a*7.+.5+bd*4.)/7.; light+=uPC[i]*a; } }
  #ifdef BONES
  light=mix(light,vec3(dot(light,vec3(.33))),.4)*uBody; // people stay readable at any hour
  #endif
  vec3 c=base*light;
  c+=uRim*pow(1.-max(0.,dot(N,normalize(cameraPosition))),3.)*step(.3,1.-abs(dot(N,normalize(vec3(.7071,.0,.7071)))));
  c=mix(c,base*1.45,glow>1.?1.:glow); if(glow>1.) c=base*glow;
  float g=dot(c,vec3(.33)); c=mix(c,vec3(g)*vec3(.86,.95,1.06)+.03,uFrost);
  c=mix(c,uFlashCol.rgb,uFlash);
  gl_FragColor=vec4(c,uOpacity);
  gN=vec4(N*.5+.5,vFx.z);
}`;
const DEPTHF = `
#include <packing>
varying vec2 vZ; uniform float uFade;
void main(){ if(uFade<.5) discard; gl_FragColor=packDepthToRGBA(.5*vZ.x/vZ.y+.5); }`;

const lightU = () => T.UniformsUtils.clone(T.UniformsLib.lights);
export function material(opt = {}) {
  const defines = {}; if (opt.bones) defines.BONES = opt.bones; if (opt.land) defines.LAND = 1; if (opt.grass) defines.GRASS = 1; if (opt.crown) defines.CROWN = 1;
  const uniforms = { ...lightU(), uTint: { value: new T.Color(1, 1, 1) }, uFlash: { value: 0 }, uFlashCol: { value: new T.Vector4(1, 1, 1, 1) }, uFade: { value: 1 }, uOpacity: { value: 1 }, uRim: { value: new T.Vector3() }, ...U, ...(opt.uniforms || {}) };
  const m = new T.ShaderMaterial({ defines, uniforms, vertexShader: VERT, fragmentShader: FRAG, lights: true, vertexColors: true, side: T.DoubleSide, transparent: !!opt.transparent, depthWrite: !opt.transparent });
  return m;
}
export function depthMaterial(m) {
  const v = m.defines.BONES ? `attribute float bone; uniform mat4 uB[${m.defines.BONES}]; varying vec2 vZ; void main(){ gl_Position=projectionMatrix*modelViewMatrix*uB[int(bone+.5)]*vec4(position,1.); vZ=gl_Position.zw; }` : 'varying vec2 vZ; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); vZ=gl_Position.zw; }';
  return new T.ShaderMaterial({ uniforms: { uB: m.uniforms.uB || { value: [] }, uFade: m.uniforms.uFade }, vertexShader: v, fragmentShader: DEPTHF, side: T.DoubleSide });
}

// Water: the scene mirrored, bent by ripples, with foam where the land's height map says it is shallow.
const WATERF = `
layout(location=1) out vec4 gN;
varying vec3 vW; uniform sampler2D uRefl,uLand; uniform vec2 uRes,uSize; uniform float uTime,uWater,uFrost,uFlow; uniform vec3 uDeep,uShal,uFoam,uSunCol,uSky; uniform float uGlow; uniform vec4 uEdge4;
${NOISE}
void main(){
  { float e=min(min(vW.x-uEdge4.x,vW.z-uEdge4.y),min(uEdge4.z-vW.x,uEdge4.w-vW.z)); if(e<3.&&bayer(gl_FragCoord.xy)*3.>e+(vn(vW.xz*.6)-.5)*2.) discard; }
  vec2 w=vW.xz; float t=uTime*(1.-uFrost); vec2 pw=floor(w*16.)/16.;
  float in1=step(0.,w.x)*step(0.,w.y)*step(w.x,uSize.x)*step(w.y,uSize.y);
  float land=mix(uWater-1.4,texture(uLand,w/uSize).r,in1), dep=uWater-land;
  vec2 fl=vec2(uFlow*t,0.);
  float r1=vn(vec2(pw.x*1.1+pw.y*.4,pw.y*2.6-pw.x*.5)+t*.5+fl), r2=vn(vec2(pw.x*2.3-pw.y,pw.y*4.+pw.x)-t*.6+fl*1.5);
  vec2 uv=gl_FragCoord.xy/uRes; uv.x+=(r1-.5)*.018; uv.y+=(r2-.5)*.012;
  vec3 refl=texture(uRefl,uv).rgb;
  vec3 wl=uSky+uSunCol*.62; vec3 body=mix(uShal,uDeep,smoothstep(.1,1.1,dep))*mix(wl,vec3(dot(wl,vec3(.33))),.55)*1.08;
  vec3 c=mix(body,refl,.27+.14*smoothstep(.3,1.,dep));
  float line=r1*.6+r2*.4; if(line>.7) c+=(uSky+uSunCol)*.13; if(line>.79) c+=(uSky+uSunCol)*.2;
  if(line<.24) c*=.9;
  float sh=.13+.07*sin(t*1.3+vn(w*1.2)*6.28)+(vn(pw*3.+t*.2)-.5)*.16;
  if(dep<sh) c=uFoam*(uSky*.8+uSunCol*.7); else if(dep<sh+.16&&dep>sh+.08) c=mix(c,uFoam*(uSky*.8+uSunCol*.6),.45);
  c+=uDeep*uGlow;
  gl_FragColor=vec4(c,1.); gN=vec4(.5,1.,.5,0.);
}`;
const FSQ = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const COMPOSE = `
varying vec2 vUv; uniform sampler2D tC,tN,tD,tBg; uniform vec2 uRes,uOrigin; uniform float uTime,uShaft,uMist,uMistY,uSat,uCon,uFrost,uDark,uAlarm; uniform vec3 uMistCol,uShaftCol,uLow,uHigh,uSunCol,uEdge; uniform mat4 uInv; uniform float uSpan;
${NOISE}
float dep(vec2 o){ return texture(tD,vUv+o/uRes).r*uSpan; }
vec4 nor(vec2 o){ return texture(tN,vUv+o/uRes); }
void main(){
  vec4 src=texture(tC,vUv); vec3 c=src.rgb; float d=dep(vec2(0)); vec4 n0=nor(vec2(0)); vec3 n=n0.xyz*2.-1.;
  bool bg=d>uSpan*.999;
  if(!bg&&n0.a>.2){
    float far=0.,crease=0.; vec2 o[4]=vec2[4](vec2(1,0),vec2(-1,0),vec2(0,1),vec2(0,-1));
    for(int i=0;i<4;i++){ float e=dep(o[i])-d; vec4 m=nor(o[i]); vec3 mn=m.xyz*2.-1.; far=max(far,e);
      if(n0.a>.8&&abs(e)<.22&&m.a>.8){ float k=dot(n-mn,vec3(.5,.9,.35)); crease=max(crease,step(.35,k)*step(.12,1.-dot(n,mn))); } }
    float th=n0.a>.8?.28:.75;
    if(far>th) c=mix(c*vec3(.34,.32,.42),uEdge*dot(c,vec3(.4)),.25)*(n0.a>.8?1.:1.5); else if(crease>0.) c*=1.22;
  }
  vec4 wp=uInv*vec4(vUv*2.-1.,(d/uSpan)*2.-1.,1.); vec3 w=wp.xyz/wp.w;
  if(!bg){ float dr=vn(w.xz*.16+uTime*vec2(.05,.02))*.6+vn(w.xz*.4-uTime*.05)*.4; float f=uMist*smoothstep(uMistY+2.6,uMistY-1.2,w.y+dr*2.4-1.2); f=floor(f*14.+bayer(gl_FragCoord.xy)*.7)/14.; c=mix(c,uMistCol,clamp(f,0.,.94)); }
  if(uShaft>0.){ vec2 q=(gl_FragCoord.xy+uOrigin)/uRes.y; float a=q.x*.86-q.y*.5; float s=vn(vec2(a*5.+uTime*.02,uTime*.05))*.65+vn(vec2(a*14.-uTime*.03,3.))*.35; s=smoothstep(.5,.82,s)*mix(.35,1.,vUv.y); s=floor(s*9.+bayer(gl_FragCoord.xy)*.8)/9.; c+=uShaftCol*s*uShaft; }
  c=mix(vec3(dot(c,vec3(.3,.55,.15))),c,uSat*(1.-uFrost*.0)); float l=dot(c,vec3(.33)); c*=mix(uLow,uHigh,smoothstep(.0,.8,l)); c=(c-.5)*uCon+.5;
  c=mix(c,c*vec3(.2,.18,.32),uDark);
  gl_FragColor=vec4(max(c,0.),1.);
}`;
const PRESENT = `
varying vec2 vUv; uniform sampler2D tC,tB1,tB2; uniform vec2 uRes,uOut,uOff; uniform float uScale,uGlow,uVig,uWhite,uWarp,uTime; uniform vec3 uWipe; uniform vec4 uWhiteCol;
${NOISE}
void main(){
  vec2 px=gl_FragCoord.xy; vec2 uv=vUv-.5; 
  if(uWarp>0.){ float r=length(uv); px+=normalize(uv+1e-5)*sin(r*38.-uTime*14.)*uWarp*26.*smoothstep(0.,.25,r); }
  vec2 q=floor((px+uOff)/uScale)+1.; vec2 t=(q+.5)/uRes;
  vec3 c=texture(tC,t).rgb;
  vec2 s=((px+uOff)/uScale+1.)/uRes; vec3 b=texture(tB1,s).rgb*.55+texture(tB2,s).rgb*.75;
  c+=b*uGlow; c=mix(c,1.-exp(-c*1.6),smoothstep(.8,1.6,max(c.r,max(c.g,c.b)))*.6);
  float v=smoothstep(.95,.35,length(uv*vec2(1.,.95))); c*=mix(1.,v,uVig);
  c=mix(c,uWhiteCol.rgb,uWhite);
  if(uWipe.z>0.){ vec2 a=(gl_FragCoord.xy/uOut-uWipe.xy)*vec2(uOut.x/uOut.y,1.); float r=(1.-uWipe.z)*1.35; float e=length(a)-r; if(e>0.) c=vec3(.035,.03,.06); else if(e>-.012) c=mix(c,vec3(1.,.86,.55),.8); }
  gl_FragColor=vec4(c,1.);
}`;
const BLUR = `varying vec2 vUv; uniform sampler2D tC; uniform vec2 uDir; uniform float uCut; void main(){ vec3 s=vec3(0.); float w[5]=float[5](.227,.195,.122,.054,.016); for(int i=-4;i<=4;i++){ vec3 c=texture(tC,vUv+uDir*float(i)).rgb; if(uCut>0.) c=max(c-uCut,0.); s+=min(c,vec3(2.5))*w[abs(i)]; } gl_FragColor=vec4(s,1.); }`;

export class Painter {
  constructor(canvas) {
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    r.outputColorSpace = T.LinearSRGBColorSpace; r.autoClear = false; r.shadowMap.enabled = true; r.shadowMap.type = T.BasicShadowMap; r.info.autoReset = false;
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, DIST * 2.2); this.at = new T.Vector3(); this.zoom = 1; this.shake = 0;
    this.scene = new T.Scene(); this.scene.matrixWorldAutoUpdate = true;
    this.sun = new T.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(Pace.map(2048)); this.sun.shadow.bias = -.0012; this.sun.shadow.normalBias = .03;
    this.scene.add(this.sun, this.sun.target);
    const q = new T.PlaneGeometry(2, 2), pass = (f, u) => { const m = new T.ShaderMaterial({ vertexShader: FSQ, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false }); const s = new T.Scene(); const mesh = new T.Mesh(q, m); mesh.frustumCulled = false; s.add(mesh); return { s, u: m.uniforms, m }; };
    this.pc = pass(COMPOSE, { tC: { value: null }, tN: { value: null }, tD: { value: null }, uRes: U.uRes, uTime: U.uTime, uShaft: { value: 0 }, uMist: { value: 0 }, uMistY: { value: 0 }, uSat: { value: 1 }, uCon: { value: 1 }, uFrost: U.uFrost, uDark: { value: 0 }, uMistCol: { value: new T.Color() }, uShaftCol: { value: new T.Color() }, uLow: { value: new T.Color(1, 1, 1) }, uHigh: { value: new T.Color(1, 1, 1) }, uEdge: { value: new T.Color(.2, .2, .3) }, uInv: { value: new T.Matrix4() }, uSpan: { value: 1 }, uOrigin: { value: new T.Vector2() } });
    this.pp = pass(PRESENT, { tC: { value: null }, tB1: { value: null }, tB2: { value: null }, uRes: U.uRes, uOut: { value: new T.Vector2() }, uOff: { value: new T.Vector2() }, uScale: { value: 3 }, uGlow: { value: 1 }, uVig: { value: .5 }, uWhite: { value: 0 }, uWhiteCol: { value: new T.Vector4(1, 1, 1, 1) }, uWarp: { value: 0 }, uTime: U.uTime, uWipe: { value: new T.Vector3(.5, .5, 0) } });
    this.pb = pass(BLUR, { tC: { value: null }, uDir: { value: new T.Vector2() }, uCut: { value: 0 } });
    this.fs = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.water = null; this.sky = null; this.reflect = true;
  }
  resize(cssW, cssH, dpr) {
    const W = Math.round(cssW * dpr), H = Math.round(cssH * dpr);
    // Whole-number enlargement: about 300 small pixels across the short side, so a hero stands the
    // height of a thumb on a phone and of a hand on a monitor.
    const s = this.scale = Math.max(1, Math.round(Math.min(W, H) / (W > H ? 330 : 270)));
    this.r.setPixelRatio(1); this.r.setSize(W, H, false);
    const w = Math.ceil(W / s) + 3, h = Math.ceil(H / s) + 3; this.W = W; this.H = H; this.w = w; this.h = h; this.dpr = dpr;
    for (const k of ['a', 'b', 'm', 'g1', 'g2', 'g3', 'g4']) this[k]?.dispose();
    const near = { minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false }, half = { type: T.HalfFloatType };
    this.a = new T.WebGLRenderTarget(w, h, { ...near, ...half, count: 2 }); this.a.textures[1].type = T.UnsignedByteType;
    this.a.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType); this.a.depthTexture.minFilter = this.a.depthTexture.magFilter = T.NearestFilter;
    this.m = new T.WebGLRenderTarget(w, h, { ...near, count: 2 }); this.b = new T.WebGLRenderTarget(w, h, { ...near, ...half, depthBuffer: false });
    const g = (d) => new T.WebGLRenderTarget(Math.ceil(w / d), Math.ceil(h / d), { ...half, depthBuffer: false });
    this.g1 = g(2); this.g2 = g(2); this.g3 = g(6); this.g4 = g(6);
    U.uRes.value.set(w, h);
  }
  // Metres of ground across the screen.
  span() { return this.w / (PPU * this.zoom); }
  aim() {
    const c = this.cam, z = PPU * this.zoom, w = this.w / z / 2, h = this.h / z / 2;
    c.left = -w; c.right = w; c.top = h; c.bottom = -h; c.updateProjectionMatrix();
    // Snap the eye to the pixel grid; what is left over moves the finished picture instead.
    let x = this.at.dot(RIGHT), y = this.at.dot(UP);
    if (this.shake > 0) { const k = this.shake * .5; x += (Math.random() - .5) * k; y += (Math.random() - .5) * k; }
    const sx = Math.floor(x * z) / z, sy = Math.floor(y * z) / z;
    this.pp.u.uOff.value.set((x - sx) * z * this.scale, (y - sy) * z * this.scale);
    this.pc.u.uOrigin.value.set(sx * z, sy * z);
    c.position.copy(RIGHT).multiplyScalar(sx).addScaledVector(UP, sy).addScaledVector(BACK, DIST + this.at.dot(BACK));
    c.up.copy(UP); c.lookAt(c.position.clone().sub(BACK)); c.updateMatrixWorld();
    const half = Math.max(w, h * 1.5) + 7, s = this.sun, d = U.uSun.value; const cs = s.shadow.camera;
    if (cs.right !== half) { cs.left = cs.bottom = -half; cs.right = cs.top = half; cs.near = 1; cs.far = 140; cs.updateProjectionMatrix(); }
    const t = 2 * half / 2048, f = this.at.clone(); // steady shadows: move the light in whole texels
    const lx = new T.Vector3(0, 1, 0).cross(d).normalize(), ly = new T.Vector3().crossVectors(d, lx);
    const a = Math.round(f.dot(lx) / t) * t, b = Math.round(f.dot(ly) / t) * t, e = f.dot(d);
    f.set(0, 0, 0).addScaledVector(lx, a).addScaledVector(ly, b).addScaledVector(d, e);
    s.target.position.copy(f); s.position.copy(f).addScaledVector(d, 70); s.target.updateMatrixWorld(); s.updateMatrixWorld();
  }
  toScreen(v) { // world to css pixels
    const p = v.clone().project(this.cam), o = this.pp.u.uOff.value;
    return { x: ((p.x * .5 + .5) * this.w * this.scale - this.scale - o.x) / this.dpr, y: (this.H - ((p.y * .5 + .5) * this.h * this.scale - this.scale - o.y)) / this.dpr };
  }
  ray(cx, cy) { // css pixels to a line into the world
    const o = this.pp.u.uOff.value, x = ((cx * this.dpr + o.x) / this.scale + 1) / this.w * 2 - 1, y = (((this.H - cy * this.dpr) + o.y) / this.scale + 1) / this.h * 2 - 1;
    const p = new T.Vector3(x, y, -1).unproject(this.cam); return { o: p, d: BACK.clone().negate() };
  }
  draw() {
    const r = this.r; r.info.reset(); this.aim();
    const c = this.cam; U.uMirror.value = 0; const half = this.lite && (this.odd = !this.odd); if (half) r.shadowMap.autoUpdate = false;
    if (this.sky) { this.sky.position.copy(c.position).addScaledVector(BACK, -DIST * 2); this.sky.quaternion.copy(c.quaternion); this.sky.scale.set(c.right * 2.1, c.top * 2.1, 1); }
    if (this.water) {
      this.water.visible = false;
      if (this.reflect && !half) { U.uMirror.value = 1; const s = this.sky?.visible; if (this.sky) this.sky.visible = false; r.setRenderTarget(this.m); r.setClearColor(this.reflClear || 0x88aacc, 1); r.clear(); r.render(this.scene, c); r.shadowMap.autoUpdate = false; U.uMirror.value = 0; if (this.sky) this.sky.visible = s; }
      this.water.visible = true; this.water.material.uniforms.uRefl.value = this.m.textures[0];
    }
    r.setRenderTarget(this.a); r.setClearColor(0x000000, 1); r.clear(); r.render(this.scene, c); r.shadowMap.autoUpdate = true;
    const p = this.pc.u; p.tC.value = this.a.textures[0]; p.tN.value = this.a.textures[1]; p.tD.value = this.a.depthTexture; p.uSpan.value = c.far - c.near; p.uInv.value.multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse);
    r.setRenderTarget(this.b); r.render(this.pc.s, this.fs);
    const blur = (src, dst, x, y, cut) => { const u = this.pb.u; u.tC.value = src.texture; u.uDir.value.set(x, y); u.uCut.value = cut; r.setRenderTarget(dst); r.render(this.pb.s, this.fs); };
    blur(this.b, this.g1, 1 / this.w, 0, .92); blur(this.g1, this.g2, 0, 2 / this.h, 0); blur(this.g2, this.g3, 3 / this.w, 0, 0); blur(this.g3, this.g4, 0, 6 / this.h, 0);
    const q = this.pp.u; q.tC.value = this.b.texture; q.tB1.value = this.g2.texture; q.tB2.value = this.g4.texture; q.uScale.value = this.scale; q.uOut.value.set(this.W, this.H);
    r.setRenderTarget(null); r.setViewport(0, 0, this.W, this.H); r.render(this.pp.s, this.fs);
  }
}
export function waterMaterial(u) {
  return new T.ShaderMaterial({ vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: WATERF, uniforms: { ...U, uRefl: { value: null }, uFlow: { value: 0 }, uGlow: { value: 0 }, ...u } });
}
// What lies beyond the edge of a high or floating place.
export function skyMesh(u) {
  const m = new T.ShaderMaterial({ depthWrite: false, uniforms: { ...U, uTop: { value: new T.Color() }, uBot: { value: new T.Color() }, uStars: { value: 0 }, uClouds: { value: 0 }, uCl: { value: new T.Color(1, 1, 1) }, uAur: { value: 0 }, uShift: { value: new T.Vector2() }, ...u }, vertexShader: FSQ.replace('position.xy,0.,1.', '0.,0.,0.,1.').replace('gl_Position=vec4(0.,0.,0.,1.);', 'gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);'),
    fragmentShader: `layout(location=1) out vec4 gN; varying vec2 vUv; uniform vec3 uTop,uBot,uCl; uniform vec2 uRes,uShift; uniform float uStars,uClouds,uAur,uTime; ${NOISE}
    void main(){ vec2 p=gl_FragCoord.xy; float y=vUv.y; float q=floor((y+(bayer(p)-.5)*.09)*14.)/14.; vec3 c=mix(uBot,uTop,clamp(q,0.,1.));
      vec2 s=floor(p+uShift*.25); float h=h21(s); if(h>1.-.0035*uStars){ float tw=.6+.4*sin(uTime*2.+h*9000.); c+=vec3(.75,.85,1.)*tw*(h>1.-.0008*uStars?1.6:.7); }
      if(uAur>0.){ float a=vn(vec2(p.x*.012+uTime*.05,uTime*.08))*.5+.35; float b=smoothstep(.22,.0,abs(y-a-.1))*(.5+.5*vn(vec2(p.x*.09,uTime*.3))); c+=mix(vec3(.1,.9,.6),vec3(.5,.3,1.),y)*floor(b*5.+bayer(p))/5.*uAur*.55; }
      if(uClouds>0.){ vec2 w=(p+uShift*.6)*vec2(.011,.024); float n=vn(w+uTime*.03)*.55+vn(w*2.3-uTime*.02)*.3+vn(w*5.)*.15; float k=n+(.55-y)*.55; if(k>.52) c=mix(c,uCl,uClouds*(k>.72?1.:k>.62?.82:.6)); if(k>.52&&k<.55) c=mix(c,uCl*1.2,uClouds*.6); }
      gl_FragColor=vec4(c,1.); gN=vec4(.5,.5,1.,0.); }` });
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), m); mesh.frustumCulled = false; mesh.renderOrder = -10; return mesh;
}
export { T };
