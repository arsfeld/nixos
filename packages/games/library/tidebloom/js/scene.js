// The reef as a place: water, light, what has been planted, and who swims by.
import * as THREE from './three.module.min.js';
import * as M from './models.js';
import { CORALS, FISH } from './core.js';

const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const col = (h) => new THREE.Color(h);

// top and deep are the water above and below; sun lights the reef; fill is what comes from all round.
const LOOK = {
  jade: { top: '#5fe0b0', mid: '#118a78', deep: '#04303a', sun: '#fff0c4', sunI: 3.3, fill: '#7fe8cf', low: '#1c5a55', fillI: 1.5, fog: 0.078, ray: 0.34, caus: 1.0, sand: '#c9dcc0', mote: '#fff6c9' },
  kelp: { top: '#e9d26a', mid: '#6d8a1c', deep: '#14301a', sun: '#ffe08a', sunI: 3.6, fill: '#d6e07a', low: '#3a4a18', fillI: 1.25, fog: 0.087, ray: 0.5, caus: 0.8, sand: '#e8d6a0', mote: '#fff0a0' },
  ember: { top: '#c8553a', mid: '#5c1c33', deep: '#1a0a1e', sun: '#ffb27a', sunI: 2.5, fill: '#ff8a6a', low: '#5a1830', fillI: 1.35, fog: 0.09, ray: 0.12, caus: 0.35, sand: '#7a5058', mote: '#ff9a4a' },
  frost: { top: '#e6fbff', mid: '#6cbfe0', deep: '#1f5c8c', sun: '#ffffff', sunI: 3.0, fill: '#cdf0ff', low: '#5a9ac0', fillI: 1.7, fog: 0.072, ray: 0.4, caus: 0.7, sand: '#eef8ff', mote: '#ffffff' },
  violet: { top: '#5b48c8', mid: '#2a1c78', deep: '#0b0730', sun: '#b8b0ff', sunI: 1.7, fill: '#8f7cff', low: '#2a1c6a', fillI: 1.35, fog: 0.082, ray: 0.14, caus: 0.25, sand: '#8a80c0', mote: '#8ffff0', glow: 1.9 },
  whaleroad: { top: '#4a86c8', mid: '#123a72', deep: '#050f2c', sun: '#d8e8ff', sunI: 2.5, fill: '#7fb0f0', low: '#16305e', fillI: 1.15, fog: 0.066, ray: 0.42, caus: 0.55, sand: '#b8c8e0', mote: '#d8f0ff', glow: 1.5, moon: 1 },
};
const NIGHT = { top: '#26408c', mid: '#0c1c50', deep: '#030820' };

// How big each coral stands, how much room it wants, how many ever show, and where it likes to be.
const PLACE = {
  anemone: { size: 0.72, room: 0.36, max: 16, high: 0.4 }, sponge: { size: 0.86, room: 0.36, max: 13, high: 0.3 }, staghorn: { size: 0.95, room: 0.46, max: 14, high: 0.8 },
  brain: { size: 0.92, room: 0.5, max: 11, high: 0.2 }, fan: { size: 1.0, room: 0.44, max: 12, high: 0.5, face: 1 }, clam: { size: 0.86, room: 0.5, max: 9, high: 0.05, face: 1 },
  table: { size: 1.15, room: 0.62, max: 9, high: 0.7 }, star: { size: 0.86, room: 0.4, max: 11, high: 1 }, jelly: { size: 0.95, room: 0, max: 13 }, lantern: { size: 0.95, room: 0.42, max: 12, high: 0.6 },
};
// How many of a fish there are, how long they are, how fast, and how they keep to their coral.
const SCHOOL = {
  clown: [4, 0.46, 0.5, 0.9], damsel: [5, 0.42, 0.7, 1.6], cardinal: [5, 0.46, 0.35, 1.5], goby: [4, 0.42, 0.5, 1.1], chromis: [14, 0.36, 0.75, 2.3], butterfly: [2, 0.66, 0.5, 2.8], wrasse: [4, 0.6, 0.9, 2.8], puffer: [1, 0.74, 0.3, 2.4],
  anthias: [12, 0.4, 0.8, 2.4], gramma: [4, 0.42, 0.5, 1.4], tang: [3, 0.7, 0.7, 3.1], mandarin: [2, 0.5, 0.3, 1.1], angel: [1, 0.88, 0.45, 3], sweetlips: [3, 0.72, 0.35, 2], idol: [2, 0.78, 0.5, 3.1], hawk: [2, 0.52, 0.3, 1.3],
  fusilier: [12, 0.5, 1.2, 4.2], trigger: [1, 0.86, 0.5, 3.3], flash: [8, 0.4, 0.45, 2.2], dragon: [3, 0.52, 0.45, 1.8],
};
const shown = (n, max) => (n <= 5 ? Math.min(n, max) : Math.min(max, 5 + Math.floor((max - 5) * Math.pow(Math.min(1, (n - 5) / 95), 0.62))));

export async function makeScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, 0.1, 90);
  const U = {
    time: { value: 0 }, top: { value: col('#5fe0b0') }, mid: { value: col('#118a78') }, deep: { value: col('#04303a') }, fogK: { value: 0.05 }, fogAt: { value: 8 }, res: { value: new THREE.Vector2(1, 1) },
    caus: { value: null }, causK: { value: 1 }, glowK: { value: 1 }, sunC: { value: col('#fff') }, ray: { value: 0.3 }, moon: { value: 0 }, night: { value: 0 }, horizon: { value: 0.5 }, poke: { value: new THREE.Vector4(0, -99, 0, 0) },
  };
  const sun = new THREE.DirectionalLight('#fff', 3); sun.position.set(-3.5, 11, 5.5); sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536); Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 1, far: 26 }); sun.shadow.normalBias = 0.035; sun.shadow.bias = -0.0006; sun.shadow.radius = 3;
  const fill = new THREE.HemisphereLight('#fff', '#333', 1.2); scene.add(sun, fill);

  // ---- light through a moving surface, drawn once and scrolled in two layers ----
  U.caus.value = (() => {
    const N = 256, d = new Uint8Array(N * N * 4), R = M.rng(11), pts = Array.from({ length: 26 }, () => [R(), R()]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, a = u + 0.025 * Math.sin(TAU * (v * 2 + 0.1)) + 0.012 * Math.sin(TAU * 5 * v), b = v + 0.025 * Math.sin(TAU * (u * 2 + 0.6)) + 0.012 * Math.sin(TAU * 4 * u);
      let d1 = 9, d2 = 9; for (const [px, py] of pts) { let dx = Math.abs(a - px) % 1, dy = Math.abs(b - py) % 1; if (dx > 0.5) dx = 1 - dx; if (dy > 0.5) dy = 1 - dy; const q = Math.hypot(dx, dy); if (q < d1) { d2 = d1; d1 = q; } else if (q < d2) d2 = q; }
      const e = Math.pow(1 - clamp((d2 - d1) * 13), 3) * 0.85 + 0.3 * Math.pow(clamp(1 - (d2 - d1) * 5), 2), i = (y * N + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255 * clamp(e); d[i + 3] = 255;
    }
    const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  })();

  const WATER = `uniform float time,ray,moon,night,horizon; uniform vec2 res; uniform vec3 top,mid,deep;
    vec3 water(vec2 q){ float h=q.y-horizon; return mix(mix(mid,deep,smoothstep(.12,-.62,h)),top,smoothstep(-.02,.52,h)*.92); }`;

  // One material for everything solid: the usual lighting, plus the current, ripple light, a
  // rim where water light wraps round, own glow, and the water between it and the eye.
  const patch = (m, { swim = 0, flap = 0, still = false, rough = false } = {}) => {
    m.onBeforeCompile = (h) => {
      Object.assign(h.uniforms, U, { swimK: { value: swim }, flapK: { value: flap } }, m.userData.u || {});
      h.vertexShader = h.vertexShader.replace('#include <common>', `#include <common>
        attribute float flex,glow; ${swim ? 'attribute float beat;' : ''} varying float vGlow,vRock; varying vec3 vW; uniform float time,swimK,flapK; uniform vec4 poke;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vGlow=glow; vRock=flex; float sc=1.; vec3 root=vec3(0.);
          #ifdef USE_INSTANCING
            root=instanceMatrix[3].xyz; sc=length(instanceMatrix[1].xyz);
          #endif
          ${swim ? `float bt=time*(5.+swimK*9.)+beat*6.283; float bk=.5-position.z; transformed.x+=sin(bt-bk*3.6)*(.012+.085*bk*bk);`
            : flap ? 'float fl=sin(time*1.9-abs(position.x)*1.3); transformed.y+=flex*fl*flapK; transformed.z-=flex*.12*cos(time*1.9);'
            : still ? '' : `float ph=root.x*.8+root.z*.6; float dp=distance(root.xz,poke.xz); float kick=poke.w*exp(-dp*dp*1.1);
          transformed.x+=flex*(.085*sin(time*.9+ph+position.y*1.6)+.05*sin(time*2.1+ph*2.+position.z*3.)+kick*.32*sin(time*13.));
          transformed.z+=flex*(.07*cos(time*.75+ph*1.3+position.x*2.)+kick*.2*cos(time*11.)); transformed.y+=kick*.05*sin(time*17.)*position.y;`}`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 wq=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            wq=instanceMatrix*wq;
          #endif
          vW=(modelMatrix*wq).xyz;`);
      h.fragmentShader = h.fragmentShader.replace('#include <common>', `#include <common>
        varying float vGlow,vRock; varying vec3 vW; uniform sampler2D caus;${rough ? 'float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);} float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}' : ''} uniform float causK,glowK,fogK,fogAt; uniform vec3 sunC; ${WATER}
        ${m.userData.head || ''}`)
        .replace('#include <emissivemap_fragment>', `${rough ? 'float pit=smoothstep(.22,.8,vn3(vW*2.6)*.45+vn3(vW*6.5+4.)*.33+vn3(vW*17.)*.22); diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.5,.46,.56),vec3(1.32,1.2,1.16),pit),vRock);' : ''} ${still ? 'diffuseColor.rgb*=mix(1.,.3,smoothstep(3.6,10.,length(vW.xz)));' : ''} totalEmissiveRadiance+=vGlow*glowK*diffuseColor.rgb; ${m.userData.emit || ''}`)
        .replace('#include <opaque_fragment>', `
          vec3 wn=inverseTransformDirection(normal,viewMatrix); vec2 cq=vW.xz*.16+vW.y*.05;
          float ca=min(texture2D(caus,cq+time*vec2(.013,.009)).r,texture2D(caus,cq*1.13-time*vec2(.011,.014)+.37).r)*1.5;
          outgoingLight+=diffuseColor.rgb*sunC*ca*causK*(.25+.75*max(wn.y,0.))*(1.-night*.8);
          float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
          outgoingLight+=top*rim*.34*(.4+.6*max(wn.y,0.));
          #include <opaque_fragment>`)
        .replace('#include <fog_fragment>', '')
        .replace('#include <colorspace_fragment>', `float fd=max(0.,length(vViewPosition)-fogAt); float ff=max(1.-exp(-pow(fd*fogK,1.35)),smoothstep(12.,24.,fd));
          gl_FragColor.rgb=mix(gl_FragColor.rgb,water(gl_FragCoord.xy/res),clamp(ff,0.,1.)*step(.0001,fogK));
          #include <colorspace_fragment>`);
    };
    m.customProgramCacheKey = () => `${swim > 0}|${flap > 0}|${still}|${rough}|${m.userData.head ? 1 : 0}`;
    return m;
  };
  const solid = (o = {}, p) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, ...o }), p);
  const folds = await new THREE.TextureLoader().loadAsync(new URL('../img/folds.webp', import.meta.url).href);
  folds.wrapS = folds.wrapT = THREE.RepeatWrapping; folds.anisotropy = 4;
  U.folds = { value: folds };
  const mats = { reef: solid(), still: solid({ roughness: 0.9, side: THREE.FrontSide }, { still: true, rough: true }), plain: solid({}, { still: true }) };
  mats.brain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, bumpMap: folds, bumpScale: 5 });
  Object.assign(mats.brain.userData, { head: 'uniform sampler2D folds;', emit: 'float fo=texture2D(folds,vBumpMapUv).r; diffuseColor.rgb*=mix(vec3(.05,.3,.2),vec3(.98,.78,.2),smoothstep(.1,.75,fo)); totalEmissiveRadiance+=diffuseColor.rgb*.06;' });
  patch(mats.brain, { still: true });
  mats.jelly = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U },
    vertexShader: `attribute float flex,glow; attribute vec3 color; varying vec3 vC,vN,vP; varying float vG; uniform float time;
      void main(){ vec3 p=position; float ph=instanceMatrix[3].x*3.+instanceMatrix[3].z*2.; float b=sin(time*2.1+ph); float k=clamp(flex,0.,1.);
        p.xz*=1.-.16*k*(b*.5+.5); p.y+=.05*k*b; p.x+=max(flex-.8,0.)*.13*sin(time*1.4+ph+p.y*4.); p.z+=max(flex-.8,0.)*.1*cos(time*1.2+ph+p.y*3.);
        vC=color; vG=glow; vec4 q=modelViewMatrix*instanceMatrix*vec4(p,1.); vP=q.xyz; vN=normalMatrix*mat3(instanceMatrix)*normal; gl_Position=projectionMatrix*q; }`,
    fragmentShader: `varying vec3 vC,vN,vP; varying float vG; uniform float fogK,fogAt,glowK; ${WATER}
      void main(){ vec3 n=normalize(vN); float r=pow(1.-abs(dot(n,normalize(vP))),1.7); vec3 c=vC*(.55+.6*r)+vC*vG*.55*glowK; float a=clamp(.13+.6*r+vG*.55,0.,.92);
        float ff=(1.-exp(-pow(max(0.,length(vP)-fogAt)*fogK,1.35)))*step(.0001,fogK); c=mix(c,water(gl_FragCoord.xy/res),ff); gl_FragColor=vec4(c,a*(1.-ff*.6)); 
        #include <colorspace_fragment>
      }`,
  });

  // ---- the water itself ----
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: U, vertexShader: 'varying vec2 q; void main(){ q=uv; gl_Position=vec4(position.xy,1.,1.); }',
    fragmentShader: `varying vec2 q; uniform sampler2D caus; ${WATER}
      void main(){ vec3 c=water(q); float asp=res.x/res.y; vec2 s=vec2((q.x-.36)*asp,1.18-q.y);
        float an=atan(s.x,s.y); float r=texture2D(caus,vec2(an*.42+time*.006,.31+time*.003)).r*.6+texture2D(caus,vec2(an*.8-time*.009,.72)).r*.5;
        c+=top*r*ray*smoothstep(1.15,.05,length(s))*(1.-night*.75);
        float sf=smoothstep(horizon+.28,1.05,q.y); vec2 w=vec2((q.x-.5)*asp/(1.35-q.y),1./(1.35-q.y)); float sh=texture2D(caus,w*.35+time*vec2(.012,.02)).r; c+=top*sh*sf*.5*(1.-night*.6);
        vec2 mo=vec2((q.x-.5)*asp,q.y-.86); float md=length(mo)+.0035*sin(q.y*70.+time*1.6)+.002*sin(q.y*160.-time*2.3); c+=vec3(.85,.92,1.)*moon*(smoothstep(.078,.066,md)*(.62-.3*smoothstep(.02,.012,length(mo-vec2(-.02,.018)))*.5-.12*smoothstep(.026,.016,length(mo-vec2(.02,-.012)))-.12*smoothstep(.014,.008,length(mo-vec2(-.018,-.028))))+exp(-max(md-.06,0.)*9.)*.5+.35*exp(-abs(mo.x)*7.)*smoothstep(.1,-.8,mo.y)*smoothstep(-1.,-.1,mo.y));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }` }));
  backdrop.frustumCulled = false; backdrop.renderOrder = -10; scene.add(backdrop);
  const shafts = new THREE.Group();
  const shaftM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: U,
    vertexShader: 'attribute float seed; varying vec2 q; varying float s; void main(){ q=uv; s=seed; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 q; varying float s; uniform float time,ray,night; uniform vec3 top,sunC; void main(){ float e=pow(sin(q.x*3.14159),2.); float a=e*smoothstep(0.,.5,q.y)*smoothstep(1.,.8,q.y)*(.5+.5*sin(time*.35+s*7.))*ray*.42*(1.-night*.6); gl_FragColor=vec4(mix(top,sunC,.5)*a,a); }` });
  { const p = [], uv = [], se = [], R = M.rng(4); for (let k = 0; k < 9; k++) { const x = -5 + 10 * R(), z = -5 + 7 * R(), w = 0.5 + R() * 1.1, dx = 2.6, a = [x - w, -0.2, z], b = [x + w, -0.2, z], c = [x - w * 0.5 - dx, 9, z - 2], d = [x + w * 0.5 - dx, 9, z - 2]; p.push(...a, ...b, ...c, ...b, ...d, ...c); uv.push(0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1); for (let j = 0; j < 6; j++) se.push(R() * 0 + k); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('seed', new THREE.Float32BufferAttribute(se, 1)); const m = new THREE.Mesh(g, shaftM); m.renderOrder = 5; m.frustumCulled = false; shafts.add(m); scene.add(shafts); }

  // ---- the ground, and what stands around it ----
  const land = new THREE.Mesh(M.ground(), mats.still); land.receiveShadow = true; land.castShadow = true; scene.add(land);
  const dummy = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), tq = new THREE.Quaternion();
  const scatter = (geo, mat, list, shadow = true) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, y, z, s, ry = 0, sy = s], k) => { dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(s, sy, s); dummy.updateMatrix(); m.setMatrixAt(k, dummy.matrix); }); m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; };
  const R0 = M.rng(77);
  scatter(M.boulder(1), mats.still, Array.from({ length: 16 }, () => { const a = R0() * TAU, d = 4.6 + R0() * 2.6, x = Math.cos(a) * d, z = Math.sin(a) * d, s = 0.16 + R0() * 0.36; return [x, M.floor(x, z) + s * 0.1, z, s, R0() * 6]; }));
  // far pillars, almost lost in the water
  const pillars = scatter(M.boulder(2, 3), mats.still, [[-9, 0.5, -10, 3.2, 1, 5.5], [-5.5, 0, -13, 2.6, 2, 3.4], [8.5, 1, -11, 3.6, 3, 6.6], [13, 0, -8, 3, 4, 3.4], [2.5, -0.4, -16, 4.4, 5, 3.6], [-14, 0, -6, 3.6, 0, 4.4], [-10, -0.5, 7, 2.4, 2, 1.8], [11, -0.4, 6, 2.6, 2, 2]], false);
  const grass = scatter(M.weed(false), mats.reef, Array.from({ length: 34 }, (_, k) => { const a = (k / 34) * TAU * 3 + R0(), d = 4.3 + R0() * 2.8, x = Math.cos(a) * d, z = Math.sin(a) * d; return [x, M.floor(x, z) - 0.03, z, 0.7 + R0() * 0.7, R0() * 6]; }), false);
  const kelp = scatter(M.weed(true), mats.reef, Array.from({ length: 17 }, (_, k) => { const a = 2.75 + (k / 17) * 3.7 + R0() * 0.25, d = 5.0 + R0() * 5, x = Math.cos(a) * d, z = Math.sin(a) * d; return [x, M.floor(x, z) - 0.1, z, 0.8 + R0() * 0.5, R0() * 6]; }), false);
  const ice = scatter(M.boulder(6), solid({ roughness: 0.25, color: '#e8fbff', emissive: '#7fcdf0', emissiveIntensity: 0.35 }, { still: true }), Array.from({ length: 13 }, (_, k) => { const a = (k / 13) * TAU + R0() * 0.4, d = 5.2 + R0() * 4, x = Math.cos(a) * d, z = Math.sin(a) * d, s = 0.35 + R0() * 0.7; return [x, M.floor(x, z), z, s * 0.55, R0() * 6, s * 1.9]; }), false);
  // vents: chimneys of black rock with a hot throat
  const vents = scatter((() => { const g = M.coral('sponge', 9); const c = g.attributes.color.array, gl = g.attributes.glow.array, y = g.attributes.position.array; for (let k = 0; k < gl.length; k++) { const lum = c[k * 3] + c[k * 3 + 1] + c[k * 3 + 2], hot = lum < 0.32 || lum > 2 ? 1 : 0; const t = clamp(y[k * 3 + 1]); c[k * 3] = hot ? 1 : 0.2 + t * 0.3; c[k * 3 + 1] = hot ? 0.28 : 0.1 + t * 0.05; c[k * 3 + 2] = hot ? 0.06 : 0.12; gl[k] = hot ? 2.4 : 0.1; } return g; })(), mats.still, [[-4.4, 0, -2.4, 2.1, 0, 2.6], [4.9, 0, -2.6, 1.7, 1, 2.2], [5.1, 0, 1.6, 1.0, 3, 1.2], [-5.0, 0, 1.4, 1.2, 4, 1.4], [0.6, 0, -5.2, 2.0, 5, 3.0]].map((v) => { v[1] = M.floor(v[0], v[2]) - 0.1; return v; }));

  // ---- where things grow ----
  const slots = CORALS.map(() => []);
  {
    const taken = [], R = M.rng(2027), most = Math.max(...Object.values(PLACE).map((p) => p.max));
    const order = [2, 0, 1, 4, 3, 7, 6, 5, 9];
    for (let k = 0; k < most; k++) for (const i of order) {
      const P = PLACE[CORALS[i].id]; if (k >= P.max) continue;
      let best = null;
      for (let j = 0; j < 260; j++) {
        const a = R() * TAU, d = Math.sqrt(R()) * (1.4 + k * 0.33), x = Math.cos(a) * d * 1.05, z = Math.sin(a) * d * 0.95 + 0.25, y = M.floor(x, z), n = M.steep(x, z, 0.2);
        if (y < (P.high < 0.15 ? -0.4 : 0.12) || n.y < 0.52) continue;
        let gap = 9; for (const t of taken) gap = Math.min(gap, Math.hypot(t.x - x, (t.z - z) * 1.05, (t.y - y) * 0.8) - (t.r + P.room));
        const ease = -0.03 - 0.006 * k; if (gap < ease) continue;
        const score = -d * 0.5 - Math.abs(y / 2.1 - P.high) * 0.9 + n.y * 0.4 + (z > 0 ? 0.25 : -0.15) * (P.high < 0.4 ? 1.4 : 0.4) + R() * 0.35 - Math.min(gap, 0.6) * 0.5;
        if (!best || score > best.score) best = { x, y, z, n, r: P.room, score };
      }
      if (!best) continue;
      taken.push(best);
      const s = P.size * (0.82 + 0.34 * R()) * (1 + Math.max(0, 3 - k) * 0.05);
      slots[i].push({ ...best, s, ry: P.face ? (R() - 0.5) * 1.1 : R() * TAU, v: R() < 0.5 ? 0 : 1, tint: R() });
    }
    const jr = M.rng(5); for (let k = 0; k < PLACE.jelly.max; k++) { const a = k * 2.4 + 0.6, d = 1.3 + jr() * 2.6; slots[8].push({ x: Math.cos(a) * d, y: 3.0 + jr() * 2.1, z: Math.sin(a) * d - 0.3, n: up, s: PLACE.jelly.size * (0.6 + 0.6 * jr()), ry: jr() * 6, v: k & 1, tint: jr(), ph: jr() * 9 }); }
  }
  const beds = CORALS.map((c, i) => {
    const mat = c.id === 'jelly' ? mats.jelly : c.id === 'brain' ? mats.brain : mats.reef;
    return [0, 1].map((v) => {
      const m = new THREE.InstancedMesh(M.coral(c.id, v + 1), mat, PLACE[c.id].max); m.count = 0; m.frustumCulled = false;
      if (c.id !== 'jelly') { m.castShadow = m.receiveShadow = true; const t = new Float32Array(m.instanceMatrix.count * 3).fill(1); m.instanceColor = new THREE.InstancedBufferAttribute(t, 3); }
      else m.renderOrder = 4;
      scene.add(m); return m;
    });
  });
  const live = CORALS.map(() => []); // what stands now: { slot, age, dying }
  let settling = 0;
  const swell = (a) => (a >= 1 ? 1 : a <= 0 ? 0.001 : 1 - Math.pow(2, -9 * a) * Math.cos(a * 11)); // overshoots, then rests
  const tint = new THREE.Color();
  function lay(i) {
    const n = [0, 0], g = grown[i];
    for (const p of live[i]) {
      const m = beds[i][p.slot.v], k = n[p.slot.v]++, q = p.slot, s = q.s * swell(p.age) * g;
      if (i === 8) { const t = U.time.value, y = q.y + 0.35 * Math.sin(t * 0.32 + q.ph); dummy.position.set(q.x + 0.5 * Math.sin(t * 0.11 + q.ph * 2), y, q.z + 0.5 * Math.cos(t * 0.09 + q.ph)); dummy.rotation.set(0.14 * Math.sin(t * 0.4 + q.ph), q.ry, 0.14 * Math.cos(t * 0.33 + q.ph)); }
      else {
        dummy.position.set(q.x, q.y - 0.05 * q.s, q.z); tmp.copy(up).lerp(q.n, i === 6 || i === 4 ? 0.12 : 0.55).normalize(); dummy.quaternion.setFromUnitVectors(up, tmp); dummy.quaternion.multiply(tq.setFromAxisAngle(up, q.ry));
        tint.setHSL((q.tint * 0.09 + 1 - 0.045) % 1, 0.5, 0.5); const b = 0.86 + q.tint * 0.24; m.instanceColor.setXYZ(k, b * (0.94 + tint.r * 0.1), b * (0.94 + tint.g * 0.1), b * (0.94 + tint.b * 0.12)); m.instanceColor.needsUpdate = true;
      }
      dummy.scale.setScalar(s); dummy.updateMatrix(); m.setMatrixAt(k, dummy.matrix);
    }
    beds[i].forEach((m, v) => { m.count = n[v]; m.instanceMatrix.needsUpdate = true; });
  }
  const grown = CORALS.map(() => 1), girth = (n) => 1 + 0.045 * Math.min(7, Math.log2(1 + n / 10));

  // ---- soft lights over whatever glows ----
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(0.25, '#fffb'); q.addColorStop(0.55, '#fff3'); q.addColorStop(1, '#fff0'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const cloud = (n, blend = THREE.AdditiveBlending) => {
    const g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), C = new Float32Array(n * 4), S = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('tint', new THREE.BufferAttribute(C, 4)); g.setAttribute('size', new THREE.BufferAttribute(S, 1));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: blend, uniforms: { dot: { value: dot }, res: U.res },
      vertexShader: 'attribute vec4 tint; attribute float size; varying vec4 c; uniform vec2 res; void main(){ c=tint; vec4 q=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*q; gl_PointSize=max(1.,size*projectionMatrix[1][1]*res.y*.5/-q.z); }',
      fragmentShader: `uniform sampler2D dot; varying vec4 c; void main(){ float a=texture2D(dot,gl_PointCoord).a*c.a; gl_FragColor=vec4(c.rgb,a);
        #include <colorspace_fragment>
      }` }));
    m.frustumCulled = false; m.renderOrder = 6; scene.add(m);
    return { P, C, S, n, flush() { g.attributes.position.needsUpdate = g.attributes.tint.needsUpdate = g.attributes.size.needsUpdate = true; }, g, m };
  };
  const halos = cloud(26);

  // ---- plankton: some always adrift, more when stirred or caught ----
  const drift = cloud(230), dr = M.rng(9), D = Array.from({ length: 230 }, () => ({ x: (dr() - 0.5) * 15, y: dr() * 8 - 0.6, z: (dr() - 0.5) * 12, s: 0.02 + 0.07 * dr() ** 3, p: dr() * 9 }));
  const sparks = cloud(620), live2 = []; let mote = col('#fff');
  const spark = (o) => { if (live2.length < sparks.n) live2.push({ vx: 0, vy: 0, vz: 0, life: 1, age: 0, s: 0.09, c: mote, drag: 1.5, ...o }); };
  const anySpot = () => { const L = live.flatMap((l, i) => l.map((p) => [i, p])); if (!L.length) return [0, 2.1, 0.3]; const [i, p] = L[(Math.random() * L.length) | 0]; return [p.slot.x, p.slot.y + p.slot.s * 0.6, p.slot.z]; };

  // ---- fish ----
  const schools = new Map();
  const fishM = solid({ roughness: 0.42 }, { swim: 1 });
  function school(f) {
    const [n, len, sp, rad] = SCHOOL[f.id], g = M.fish(f.id), R = M.rng(f.id.length * 97 + f.c * 13 + f.at), m = new THREE.InstancedMesh(g, fishM, n), beat = new Float32Array(n).map(() => R());
    g.setAttribute('beat', new THREE.InstancedBufferAttribute(beat, 1)); m.frustumCulled = false; scene.add(m);
    const big = n >= 8;
    return { f, m, len, sp, rad, big, age: 0, fish: Array.from({ length: n }, (_, k) => ({ a: big ? 0.0 : R() * TAU, off: big ? [(R() - 0.5) * 1.7, (R() - 0.5) * 0.9, (R() - 0.5) * 1.5] : [0, 0, 0], p: [R() * TAU, R() * TAU, R() * TAU], s: 0.82 + R() * 0.34, k, yaw: 0, pitch: 0 })), way: R() < 0.5 ? 1 : -1, ph: R() * 50, h: 0.4 + R() * 1.1 };
  }
  const swimAt = (S, q, t, out) => {
    const slow = t * S.sp * 0.34 * S.way + S.ph, a = slow / Math.max(0.8, S.rad * 0.55) + q.a, w = S.rad * (0.82 + 0.26 * Math.sin(slow * 0.7 + q.p[0])), c = S.f.id === 'fusilier' ? [0, 0] : S.at;
    out.x = c[0] + Math.cos(a) * w * 1.1 + q.off[0] * (1 + 0.25 * Math.sin(t * 0.6 + q.p[1])); out.z = c[1] + Math.sin(a) * w * 0.85 + q.off[2] * (1 + 0.25 * Math.cos(t * 0.5 + q.p[2]));
    const fl = Math.max(0, M.floor(out.x, out.z)); out.y = Math.max(fl + 0.55, lerp(fl, 1.4, 0.45) + S.h + q.off[1] + 0.3 * Math.sin(t * 0.5 * S.sp + q.p[1])); return out;
  };
  const pa = new THREE.Vector3(), pb = new THREE.Vector3();
  function moveFish(S, t, dt) {
    S.age += dt; const home = live[S.f.c][0]?.slot; S.at = home ? [home.x * 0.6, home.z * 0.6 + 0.35] : [0, 0.35];
    const come = 1 - Math.pow(1 - clamp(S.age / 3.2), 3), go = S.gone ? clamp((S.gone += dt) / 2) : 0;
    for (const q of S.fish) {
      swimAt(S, q, t, pa); swimAt(S, q, t + 0.12, pb); const far = (1 - come) * 11 * S.way + go * 13 * S.way;
      const dx = pb.x - pa.x - (come < 1 ? S.way * 0.12 * (1 - come) * 6 : 0) + (go ? S.way * 0.3 : 0), dy = pb.y - pa.y, dz = pb.z - pa.z;
      const yaw = Math.atan2(dx, dz); let dq = yaw - q.yaw; dq = ((dq + Math.PI * 3) % TAU) - Math.PI; q.yaw += dq * Math.min(1, dt * 5); q.pitch += (clamp(dy / (Math.hypot(dx, dz) + 0.01), -0.5, 0.5) * -0.6 - q.pitch) * Math.min(1, dt * 4);
      dummy.position.set(pa.x + far, pa.y + Math.abs(far) * 0.12, pa.z); dummy.rotation.set(q.pitch, q.yaw, clamp(-dq * 0.5, -0.4, 0.4), 'YXZ'); dummy.scale.setScalar(S.len * q.s); dummy.updateMatrix(); S.m.setMatrixAt(q.k, dummy.matrix);
    }
    dummy.rotation.order = 'XYZ'; S.m.instanceMatrix.needsUpdate = true;
  }

  // ---- visitors ----
  const VIS = { turtle: { s: 1.0, t: 19, flap: 0.4 }, manta: { s: 1.35, t: 17, flap: 0.42 }, sunfish: { s: 1.25, t: 22, flap: 0.001 }, whale: { s: 1.75, t: 24, flap: 0 } }, visGeo = {};
  let guest = null;
  function sendGuest(id) {
    if (guest) scene.remove(guest.m);
    plane.set(tmp.set(0, 0, 1), -0.6); cast(...view.over); view.hover = ray.ray.intersectPlane(plane, pa) ? clamp(pa.y, 2.6, 9) : 4;
    const v = VIS[id], g = (visGeo[id] ||= M.visitor(id));
    let mat;
    if (id === 'whale') { if (!g.attributes.beat) g.setAttribute('beat', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count), 1)); mat = solid({ roughness: 0.5 }, { swim: 0.0001 }); } else mat = solid({ roughness: 0.5 }, { flap: v.flap });
    const m = new THREE.Mesh(g, mat); m.scale.setScalar(v.s); m.frustumCulled = false; scene.add(m);
    guest = { id, m, v, t: 0, way: Math.random() < 0.5 ? 1 : -1, met: 0 };
  }
  function moveGuest(dt) {
    if (!guest) return;
    guest.t += dt / guest.v.t * (guest.met ? 1.5 : 1); const g = guest, p = g.t, wide = clamp(view.dist * view.aspect * 0.36, 3.2, 8.5) + 2.6, at = (q, o) => o.set((q * 2 - 1) * wide * g.way, view.hover + 0.4 * Math.sin(q * 5), 1.0 - 3.4 * (q - 0.5) ** 2 * 2 + 0.9 * Math.cos(q * 4));
    at(p, g.m.position); at(p + 0.01, pb); g.m.up.set(0, 1, 0); g.m.lookAt(pb); g.m.rotateZ(0.22 * Math.sin(p * 9)); if (g.met && g.met < 1) { g.met = Math.min(1, g.met + dt * 0.8); g.m.rotateZ(TAU * smooth(0, 1, g.met) * (g.id === 'whale' ? 0 : 1)); }
    if (p > 1) { scene.remove(g.m); g.m.material.dispose(); guest = null; }
  }

  // ---- the gardener ----
  const crab = new THREE.Mesh(M.crab(), mats.reef); crab.castShadow = false; crab.scale.setScalar(0.8); crab.visible = false; scene.add(crab);
  const cw = { a: 1.2, to: 1.2, r: 2.6 };
  function moveCrab(t, dt) {
    if (!crab.visible) return;
    const d = cw.to - cw.a; if (Math.abs(d) < 0.02) { if (Math.random() < dt * 0.35) cw.to = 0.25 + Math.random() * 2.5; } else cw.a += Math.sign(d) * dt * 0.16;
    const go = Math.abs(d) >= 0.02, r = 2.5 + 0.55 * Math.sin(cw.a * 3.1), x = Math.cos(cw.a) * r, z = Math.sin(cw.a) * r; crab.position.set(x, M.floor(x, z) + 0.01 + (go ? Math.abs(Math.sin(t * 13)) * 0.03 : 0), z); tmp.copy(M.steep(x, z)).lerp(up, 0.4).normalize(); crab.quaternion.setFromUnitVectors(up, tmp).multiply(tq.setFromAxisAngle(up, Math.PI / 2 - cw.a + (go ? Math.sin(t * 9) * 0.06 : 0)));
  }

  // ---- camera ----
  const view = { w: 1, h: 1, pad: { l: 0, r: 0, t: 0, b: 0 }, yaw: 0, yawV: 0, tilt: 0.34, zoom: 1, zoomTo: 1, size: 3.0, sizeTo: 3.0, dist: 9, aspect: 1, hover: 3, lift: 0, pr: 1, pads: [0, 0, 0, 0] };
  function resize(w, h, pad, snap) {
    view.w = w; view.h = h; view.pad = pad; renderer.setPixelRatio(view.pr); renderer.setSize(w, h, false); renderer.getDrawingBufferSize(U.res.value); if (snap) view.pads = [pad.l, pad.r, pad.t, pad.b];
  }
  function aim(dt) {
    const T = [view.pad.l, view.pad.r, view.pad.t, view.pad.b], e = Math.min(1, dt * 6); view.pads = view.pads.map((v, k) => v + (T[k] - v) * e);
    const [l, r, t, b] = view.pads, aw = Math.max(120, view.w - l - r), ah = Math.max(120, view.h - t - b); view.aspect = aw / ah;
    view.size += (view.sizeTo - view.size) * Math.min(1, dt * 1.1); view.zoom += (view.zoomTo - view.zoom) * Math.min(1, dt * 7); view.yaw += view.yawV * dt; view.yawV *= Math.exp(-dt * 3.2);
    camera.fov = 34; const tan = Math.tan((34 * Math.PI) / 360), need = view.size / view.zoom, k = view.h / ah; // the reef fits the free part of the window
    const fitH = (need * 0.92 * k) / tan, fitW = (need * 0.98 * k) / tan / Math.min(view.aspect, 1.5); view.dist = Math.max(fitH, fitW); U.fogAt.value = view.dist - view.size * 0.9;
    camera.aspect = view.w / view.h; camera.setViewOffset(view.w, view.h, (r - l) / 2, (b - t) / 2, view.w, view.h);
    const yaw = view.yaw + Math.sin(U.time.value * 0.07) * 0.16, ty = 1.15 + view.size * 0.1 + view.lift, tl = view.tilt;
    camera.position.set(Math.sin(yaw) * Math.cos(tl) * view.dist, ty + Math.sin(tl) * view.dist, Math.cos(yaw) * Math.cos(tl) * view.dist); camera.lookAt(0, ty, 0.1); camera.near = 0.3; camera.updateProjectionMatrix();
    camera.updateMatrixWorld(); view.over = [l + aw / 2, t + ah * 0.25];
    U.horizon.value = 1 - (t + ah * 0.42) / view.h;
  }

  // ---- looks ----
  const now = {}, setLook = (id) => { look = LOOK[id]; paint(U.night.value); kelp.visible = id === 'kelp'; ice.visible = id === 'frost'; vents.visible = id === 'ember'; grass.visible = id === 'jade' || id === 'kelp' || id === 'whaleroad'; land.material.color.set(id === 'ember' ? '#b08a90' : look.sand); renderer.shadowMap.needsUpdate = true; };
  let look = LOOK.jade;
  function paint(n) {
    U.night.value = n; for (const k of ['top', 'mid', 'deep']) U[k].value.set(look[k]).lerp(tint.set(NIGHT[k]), n);
    U.fogK.value = look.fog; U.ray.value = look.ray * (1 - n * 0.4); U.causK.value = look.caus * 0.55; U.glowK.value = (look.glow || 1) * (1 + n * 1.4); U.moon.value = Math.max(look.moon ? 0.55 : 0, n); U.sunC.value.set(look.sun);
    sun.color.set(look.sun).lerp(tint.set('#a8c4ff'), n); sun.intensity = look.sunI * (1 - n * 0.55); fill.color.set(look.fill).lerp(tint.set('#5a7ad8'), n); fill.groundColor.set(look.low); fill.intensity = look.fillI * (1 - n * 0.35); mote = col(look.mote);
  }

  // ---- the spawning ----
  let show = null;
  const eggs = cloud(1500, THREE.NormalBlending);
  function startSpawn(onDusk, onDark, onDone) { // corals let go of their eggs; the camera follows them up to the moon
    const src = live.flatMap((l, i) => (i === 8 ? [] : l.map((p) => p.slot))), pick = src.length ? src : [{ x: 0, y: 2, z: 0, s: 1 }];
    show = { t: 0, onDusk, onDark, onDone, dark: false, eggs: Array.from({ length: eggs.n }, () => { const p = pick[(Math.random() * pick.length) | 0], a = Math.random() * TAU, d = Math.random() * p.s * 0.4; return { x: p.x + Math.cos(a) * d, y: p.y + 0.15 + Math.random() * p.s * 0.6, z: p.z + Math.sin(a) * d, at: 1.1 + Math.random() ** 0.8 * 3.4, v: 0.75 + Math.random() * 0.8, w: Math.random() * TAU, s: 0.1 + Math.random() * 0.1, c: Math.random() < 0.75 ? [1, 0.3, 0.4] : [1, 0.62, 0.42] }; }) };
  }
  function runSpawn(dt) {
    if (!show) return; const s = show; s.t += dt; const T = s.t;
    if (!s.dark) {
      paint(smooth(0, 1.6, T)); view.lift = 5.2 * smooth(3.2, 6.6, T) ** 1.4; view.tilt = lerp(0.34, -0.12, smooth(2.8, 6.2, T));
      for (let k = 0; k < eggs.n; k++) { const e = s.eggs[k], a = Math.max(0, T - e.at), y = e.y + a * e.v + a * a * 0.12; eggs.P[k * 3] = e.x + 0.25 * Math.sin(a * 1.1 + e.w) * Math.min(1, a); eggs.P[k * 3 + 1] = y; eggs.P[k * 3 + 2] = e.z + 0.25 * Math.cos(a * 0.9 + e.w) * Math.min(1, a); eggs.S[k] = e.s * Math.min(1, a * 3); eggs.C.set([...e.c, a > 0 ? 0.95 : 0], k * 4); } eggs.flush();
      if (T > 6.1 && s.onDusk) { s.onDusk(); s.onDusk = null; }
      if (T > 7.1) { s.dark = true; s.t = 0; s.onDark(); for (let k = 0; k < eggs.n; k++) eggs.S[k] = eggs.C[k * 4 + 3] = 0; eggs.flush(); view.size = view.sizeTo; view.lift = 3; view.yaw = 0; view.tilt = 0.34; }
    } else { const q = smooth(0, 3, T); paint(1 - q); view.lift = 3 * (1 - q); if (T > 3) { view.lift = 0; paint(0); const f = s.onDone; show = null; f(); } }
  }

  // ---- each frame ----
  let slow = 0, frames = 0;
  function frame(dt) {
    const t = (U.time.value += dt);
    U.poke.value.w *= Math.exp(-dt * 2.6);
    let moved = false;
    live.forEach((l, i) => { let ch = i === 8 && l.length > 0; for (const p of l) if (p.age < 1) { p.age = Math.min(1, p.age + dt * (p.wait > 0 ? 0 : 0.85)); if (p.wait > 0) p.wait -= dt; ch = moved = true; } const g = grownTo[i]; if (Math.abs(g - grown[i]) > 0.0005) { grown[i] += (g - grown[i]) * Math.min(1, dt * 4); ch = moved = true; } if (ch) lay(i); });
    if (moved && (settling += dt) > 0.05) { settling = 0; renderer.shadowMap.needsUpdate = true; stale = true; } else if (!moved && stale) { stale = false; renderer.shadowMap.needsUpdate = true; }
    for (const [id, S] of schools) { moveFish(S, t, dt); if (S.gone > 2) { scene.remove(S.m); S.m.geometry.dispose(); S.m.dispose(); schools.delete(id); } }
    moveGuest(dt); moveCrab(t, dt);
    // lights over lantern corals and flashlight fish
    let h = 0; const am = tint.set('#ffb040');
    for (const p of live[9]) { if (h >= halos.n) break; const q = p.slot; halos.P.set([q.x, q.y + q.s * 0.75, q.z], h * 3); halos.C.set([am.r, am.g, am.b, (0.3 + 0.07 * Math.sin(t * 1.3 + q.x * 5)) * (look.glow ? 1.25 : 0.8) * Math.min(1, p.age)], h * 4); halos.S[h++] = q.s * 2.3; }
    for (; h < halos.n; h++) halos.S[h] = halos.C[h * 4 + 3] = 0; halos.flush();
    const ember = look === LOOK.ember;
    D.forEach((p, k) => { const y = ((p.y + (ember ? t * 0.35 : -t * 0.035) * (0.5 + p.p * 0.1) + 0.6 + 800) % 8) - 0.6; drift.P[k * 3] = p.x + 0.5 * Math.sin(t * 0.13 + p.p) ; drift.P[k * 3 + 1] = y; drift.P[k * 3 + 2] = p.z + 0.5 * Math.cos(t * 0.1 + p.p * 2); drift.S[k] = p.s; drift.C[k * 4] = mote.r; drift.C[k * 4 + 1] = mote.g; drift.C[k * 4 + 2] = mote.b; drift.C[k * 4 + 3] = (0.3 + 0.35 * Math.sin(t * 0.7 + p.p * 3) ** 2) * smooth(7.4, 6, y) * smooth(-0.6, 0.3, y); }); drift.flush();
    let n = 0;
    for (let k = live2.length - 1; k >= 0; k--) {
      const p = live2[k]; p.age += dt; if (p.age >= p.life) { live2.splice(k, 1); continue; } const u = p.age / p.life;
      if (p.to) { const pull = smooth(0.15, 1, u) * 9; p.vx += (p.to[0] - p.x) * pull * dt * 2.4; p.vy += (p.to[1] - p.y) * pull * dt * 2.4; p.vz += (p.to[2] - p.z) * pull * dt * 2.4; }
      const f = Math.exp(-dt * p.drag); p.vx *= f; p.vy = p.vy * f + (p.rise || 0) * dt; p.vz *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    for (const p of live2) { const u = p.age / p.life; sparks.P[n * 3] = p.x; sparks.P[n * 3 + 1] = p.y; sparks.P[n * 3 + 2] = p.z; sparks.C[n * 4] = p.c.r; sparks.C[n * 4 + 1] = p.c.g; sparks.C[n * 4 + 2] = p.c.b; sparks.C[n * 4 + 3] = Math.min(1, u * 9) * (1 - u) ** 0.7; sparks.S[n++] = p.s; }
    sparks.g.setDrawRange(0, n); sparks.flush();
    runSpawn(dt); aim(dt); renderer.render(scene, camera);
    // Fewer pixels on a machine that cannot keep up. Never fewer things.
    if (dt < 0.2 && !document.hidden) { slow = lerp(slow, dt, 0.05); if (++frames > 90 && slow > 0.027 && view.pr > 0.8) { view.pr = Math.max(0.8, view.pr * 0.8); frames = 0; slow = 0.016; resize(view.w, view.h, view.pad); } }
  }
  let stale = true; const grownTo = CORALS.map(() => 1);

  // ---- what the game asks for ----
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), v2 = new THREE.Vector2();
  const cast = (x, y) => { v2.set((x / view.w) * 2 - 1, 1 - (y / view.h) * 2); ray.setFromCamera(v2, camera); };
  const api = {
    look: (id) => setLook(id), view, resize, frame,
    get busy() { return !!show; },
    /** Make the reef match these counts. Anything new grows in unless `instant`. */
    set(counts, fish, instant) {
      let total = 0;
      counts.forEach((n, i) => {
        const want = Math.min(shown(n, PLACE[CORALS[i].id].max), slots[i].length), l = live[i], had = l.length; let k = 0;
        while (l.length < want) l.push({ slot: slots[i][l.length], age: instant ? 1 : 0, wait: k++ * 0.09 }); if (l.length > want) l.length = want;
        grownTo[i] = girth(n); if (instant) grown[i] = grownTo[i]; if (instant || l.length !== had) lay(i); if (i !== 8) total += want;
      });
      view.sizeTo = lerp(2.0, 4.55, Math.pow(clamp(total / 88), 0.6)); if (instant) { view.size = view.sizeTo; renderer.shadowMap.needsUpdate = true; }
      const here = new Set(fish.map((f) => f.id));
      for (const f of fish) if (!schools.has(f.id) || schools.get(f.id).gone) { if (schools.has(f.id)) { const o = schools.get(f.id); scene.remove(o.m); } const S = school(f); if (instant) S.age = 9; schools.set(f.id, S); }
      for (const [id, S] of schools) if (!here.has(id)) { if (instant) { scene.remove(S.m); S.m.geometry.dispose(); S.m.dispose(); schools.delete(id); } else S.gone ||= 0.001; }
    },
    /** A burst where coral i last grew. */
    cheer(i, strong) {
      const l = live[i], p = l[l.length - 1]?.slot; if (!p) return;
      const c = i === 9 || i === 7 ? col('#ffd070') : i === 5 || i === 8 ? col('#8fe8ff') : col('#ffd9ea');
      for (const q of strong ? l : [p]) for (let k = 0; k < (strong ? 12 : 9); k++) { const a = Math.random() * TAU, s = 0.5 + Math.random() * 0.9; spark({ x: q.x, y: q.y + q.s * 0.35, z: q.z, vx: Math.cos(a) * s, vy: 0.8 + Math.random() * 1.6, vz: Math.sin(a) * s, life: 0.9 + Math.random() * 0.9, s: 0.05 + Math.random() * 0.09, c, rise: 0.8 }); }
      U.poke.value.set(p.x, p.y, p.z, 0.8);
    },
    crab(on) { crab.visible = on; },
    crabTo(i) { const p = live[i][live[i].length - 1]?.slot; if (p) cw.to = clamp(Math.atan2(Math.max(p.z, 0.2), p.x), 0.25, 2.8); },
    /** Stir the water at a point on the screen. */
    stir(x, y, big) {
      cast(x, y); camera.getWorldDirection(tmp); plane.setFromNormalAndCoplanarPoint(tmp.negate(), pa.set(0, 1.3, 0.8)); const p = ray.ray.intersectPlane(plane, pb); if (!p) return;
      const gy = M.floor(p.x, p.z); U.poke.value.set(p.x, gy, p.z, 1);
      for (let k = 0; k < (big ? 26 : 11); k++) { const a = Math.random() * TAU, s = 0.8 + Math.random() * 1.7; spark({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: (Math.random() - 0.5) * s, life: 0.9 + Math.random() * 0.6, s: 0.06 + Math.random() * 0.1, to: anySpot() }); }
    },
    /** Now and then a coral catches something by itself. */
    sip() { const to = anySpot(), a = Math.random() * TAU; spark({ x: to[0] + Math.cos(a) * 1.7, y: to[1] + 0.7 + Math.random(), z: to[2] + Math.sin(a) * 1.4, life: 1.7, s: 0.07, to, drag: 3 }); },
    rain(n = 90) { for (let k = 0; k < n; k++) { const to = anySpot(); spark({ x: (Math.random() - 0.5) * 7, y: 3.5 + Math.random() * 2.5, z: (Math.random() - 0.5) * 4, life: 1.6 + Math.random() * 1.1, s: 0.06 + Math.random() * 0.12, to, drag: 2.4 }); } },
    turn(dx, dy) { view.yaw -= dx * 0.0055; view.yawV = clamp(-dx * 0.12, -2.5, 2.5); view.tilt = clamp(view.tilt + dy * 0.0035, 0.1, 0.85); }, pinch(k) { view.zoomTo = clamp(view.zoomTo * k, 0.7, 2.6); },
    get guest() { return guest && !guest.met ? guest : null; }, sendGuest,
    meet() { if (!guest) return; guest.met = 0.01; const p = guest.m.position; for (let k = 0; k < 60; k++) { const a = Math.random() * TAU, s = 0.6 + Math.random() * 2.4; spark({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: (Math.random() - 0.5) * s, life: 1.4 + Math.random(), s: 0.07 + Math.random() * 0.12, to: Math.random() < 0.7 ? anySpot() : null, c: col('#ffe39a') }); } },
    where(o = guest?.m) { if (!o) return null; pa.copy(o.position).project(camera); return [((pa.x + 1) / 2) * view.w, ((1 - pa.y) / 2) * view.h]; },
    spawn: startSpawn,
    bloom(k) { U.ray.value = look.ray * (1 + 1.2 * k); U.glowK.value = (look.glow || 1) * (1 + 0.8 * k); },
    /** Portraits for the lists, drawn with the reef's own materials. */
    portraits(list, px = 132) {
      const out = {}, s2 = new THREE.Scene(), c2 = new THREE.PerspectiveCamera(26, 1, 0.1, 60), k = new THREE.DirectionalLight('#fff3dc', 2.9), h = new THREE.HemisphereLight('#f2fff8', '#2c5a62', 1.9); k.position.set(-2, 5, 4); s2.add(k, h);
      const keep = { fog: U.fogK.value, ca: U.causK.value, gl: U.glowK.value, top: U.top.value.clone(), t: U.time.value }; U.fogK.value = 0; U.causK.value = 0; U.glowK.value = 1; U.top.value.set('#9ff0dc'); const old = view.pr; renderer.setPixelRatio(1); renderer.setSize(px, px, false);
      const sh = renderer.shadowMap.enabled;
      for (const [id, kind] of list) {
        let m; const big = kind === 'coral' ? beds[CORALS.findIndex((c) => c.id === id)][0] : null;
        if (big) { m = new THREE.InstancedMesh(big.geometry, big.material, 1); m.setMatrixAt(0, dummy.matrix.identity()); if (big.instanceColor) m.setColorAt(0, tint.set('#fff')); }
        else if (kind === 'fish') { m = new THREE.InstancedMesh(M.fish(id), fishM, 1); m.geometry.setAttribute('beat', new THREE.InstancedBufferAttribute(new Float32Array([0.3]), 1)); m.setMatrixAt(0, dummy.matrix.identity()); }
        else m = new THREE.Mesh(kind === 'crab' ? crab.geometry : (visGeo[id] ||= M.visitor(id)), mats.plain);
        m.frustumCulled = false; s2.add(m); m.geometry.computeBoundingSphere(); const b = m.geometry.boundingSphere, d = kind === 'coral' ? pa.set(0.25, 0.42, 1) : kind === 'fish' ? pa.set(-1, 0.12, 0.34) : pa.set(-1, 0.55, 0.85); c2.position.copy(b.center).addScaledVector(d.normalize(), b.radius * (kind === 'coral' ? 4.5 : kind === 'fish' ? 3.5 : 3.7)); c2.lookAt(b.center);
        renderer.setClearColor(0, 0); renderer.setRenderTarget(null); U.res.value.set(px, px); renderer.render(s2, c2);
        const cv = document.createElement('canvas'); cv.width = cv.height = px; cv.getContext('2d').drawImage(canvas, 0, 0); out[id] = cv.toDataURL('image/webp', 0.9); s2.remove(m);
      }
      renderer.shadowMap.enabled = sh; U.fogK.value = keep.fog; U.causK.value = keep.ca; U.glowK.value = keep.gl; U.top.value.copy(keep.top); view.pr = old; resize(view.w, view.h, view.pad); renderer.shadowMap.needsUpdate = true; return out;
    },
    renderer, U, LOOK,
  };
  view.pr = Math.min(devicePixelRatio || 1, 2);
  setLook('jade');
  return api;
}
