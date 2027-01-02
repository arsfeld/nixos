// How everything is lit. One small set of shaders shares the sun, sky, fog, clouds and lamps, so a
// creature, a roof and a hillside always belong to the same afternoon. Colours go out through one
// tone curve; there is no post-processing, which slow graphics chips could not afford.
import * as THREE from './three.module.min.js';
import { hash, rng, noise, fbm } from './util.js';
export { THREE };
const C = (h) => new THREE.Color(h), v = (value) => ({ value });
export const LAMPS = 4;
export const U = {
  uTime: v(0), uSun: v(new THREE.Vector3(.4, .8, .45).normalize()), uSunCol: v(C('#ffe2b0')), uSky: v(C('#9db9e8')), uGnd: v(C('#7a7350')), uFog: v(C('#bcd6ee')), uFogSun: v(C('#ffe7c0')), uFogD: v(new THREE.Vector4(40, 420, .9, 0)), uCloud: v(.5), uWind: v(1), uHero: v(new THREE.Vector4(0, 0, 0, .6)), uNight: v(0), uNoise: v(null), uExpo: v(.58),
  uLamp: v(Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -999, 0, 1))), uLampCol: v(Array.from({ length: LAMPS }, () => new THREE.Vector3())), uSee: v(new THREE.Vector4(0, 0, 0, 0)), uEye: v(new THREE.Vector3()), uFlat: v(new THREE.Vector4(0, 0, 8, 0)),
};
// a tiling noise texture: r soft, g finer, b cells
export function noiseTex(n = 128) { const d = new Uint8Array(n * n * 4), per = (x, y, f, s) => { const X = x / n * f, Y = y / n * f, w = (a) => ((a % f) + f) % f, i = Math.floor(X), j = Math.floor(Y), h = (p, q) => noise(w(p) + .5 * 0, w(q), s), fx = X - i, fy = Y - j, a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; }; const R = rng(5), pts = Array.from({ length: 90 }, () => [R() * n, R() * n]); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4, a = per(x, y, 4, 1) * .55 + per(x, y, 8, 2) * .3 + per(x, y, 16, 3) * .2, b = per(x, y, 16, 4) * .5 + per(x, y, 32, 5) * .4 + per(x, y, 64, 6) * .25; let m = 1e9; for (const p of pts) { let dx = Math.abs(p[0] - x), dy = Math.abs(p[1] - y); dx = Math.min(dx, n - dx); dy = Math.min(dy, n - dy); m = Math.min(m, dx * dx + dy * dy); } d[o] = 128 + a * 127; d[o + 1] = 128 + b * 127; d[o + 2] = Math.min(255, Math.sqrt(m) / n * 9 * 127); d[o + 3] = 255; } const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }

export const PARS = `
uniform float uTime, uCloud, uNight, uExpo; uniform vec3 uSun, uSunCol, uSky, uGnd, uFog, uFogSun, uEye; uniform vec4 uFogD; uniform sampler2D uNoise; uniform vec4 uLamp[${LAMPS}]; uniform vec3 uLampCol[${LAMPS}];
vec3 lin(vec3 c) { return c * (c * (c * .305306011 + .682171111) + .012522878); }
float clouds(vec3 p) { if (uCloud < .01) return 1.; float n = texture2D(uNoise, p.xz * .0042 + uTime * vec2(.0035, .0016)).r; return 1. - uCloud * smoothstep(.5, .66, n); }
vec3 lamps(vec3 p, vec3 n) { vec3 o = vec3(0.); for (int i = 0; i < ${LAMPS}; i++) { vec3 d = uLamp[i].xyz - p; float q = dot(d, d) / (uLamp[i].w * uLamp[i].w); if (q < 1.) { float a = 1. - q; o += uLampCol[i] * a * a * (.45 + .55 * max(0., dot(n, normalize(d)))); } } return o; }
vec3 lit(vec3 alb, vec3 n, float sh, vec3 p, float wrapd) {
  float d = (dot(n, uSun) + wrapd) / (1. + wrapd); d = clamp(d, 0., 1.); d = mix(d, smoothstep(0., .62, d), .55); float s = min(sh, clouds(p));
  vec3 amb = mix(uGnd, uSky, n.y * .5 + .5); vec3 warm = mix(vec3(1.), vec3(1.16, .94, .84), (1. - smoothstep(.0, .5, d)) * step(.001, d));
  return alb * (amb + uSunCol * warm * d * s + lamps(p, n));
}
vec3 haze(vec3 c, vec3 p) { vec3 d = p - uEye; float l = length(d), f = 1. - exp(-pow(max(0., l - uFogD.x) / uFogD.y, 1.35)); f *= uFogD.z; f *= clamp(1. - (p.y - 30.) * .0032, .35, 1.); float s = pow(max(0., dot(d / max(l, .001), uSun)), 6.); return mix(c, mix(uFog, uFogSun, s * .7), f); }
vec3 tone(vec3 c) { c *= uExpo; c = (c * (2.51 * c * .62 + .05)) / (c * (2.43 * c * .62 + .5) + .12); c = clamp(c, 0., 1.); return mix(1.055 * pow(c, vec3(.41666)) - .055, 12.92 * c, step(c, vec3(.0031308))); }
`;
const SHV = '#include <common>\n#include <shadowmap_pars_vertex>\n', SHF = '#include <common>\n#include <packing>\n#include <bsdfs>\n#include <lights_pars_begin>\n#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\n';
export function shader({ vertex, fragment, uniforms = {}, lights = true, ...o }) {
  const m = new THREE.ShaderMaterial({ uniforms: { ...(lights ? THREE.UniformsUtils.clone(THREE.UniformsLib.lights) : {}), ...U, ...uniforms }, lights, vertexShader: (lights ? SHV : '#include <common>\n') + 'uniform float uTime, uWind; uniform vec4 uHero, uSee, uFlat; uniform sampler2D uNoise; uniform vec3 uEye;\nvec3 lin(vec3 c) { return c * (c * (c * .305306011 + .682171111) + .012522878); }\n' + vertex, fragmentShader: (lights ? SHF : '#include <common>\n') + PARS + fragment, ...o });
  return m;
}
const SHADOW = 'vec3 transformedNormal = normalize((viewMatrix * vec4(wn, 0.)).xyz); vec4 worldPosition = vec4(wp, 1.);\n#include <shadowmap_vertex>\n';

// ---- creatures and people: clay with crisp markings, a soft rim of sky, and eyes laid on top
const SKINV = `
#include <skinning_pars_vertex>
attribute vec4 tint, mark1, mark2; varying vec3 vN, vP, vCol, vC1, vC2; varying vec3 vK; uniform float uBreath;
void main() { vec3 transformed = position, objectNormal = normal;
#include <skinbase_vertex>
#include <skinning_vertex>
  mat4 sm = mat4(0.); sm += skinWeight.x * boneMatX; sm += skinWeight.y * boneMatY; sm += skinWeight.z * boneMatZ; sm += skinWeight.w * boneMatW; objectNormal = (bindMatrixInverse * sm * bindMatrix * vec4(objectNormal, 0.)).xyz;
  vec3 wp = (modelMatrix * vec4(transformed, 1.)).xyz, wn = normalize((modelMatrix * vec4(objectNormal, 0.)).xyz); ${SHADOW}
  vN = wn; vP = wp; vCol = lin(tint.rgb); vC1 = lin(mark1.rgb); vC2 = lin(mark2.rgb); vK = vec3(tint.a, mark1.a, mark2.a); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); }`;
const SKINF = `varying vec3 vN, vP, vCol, vC1, vC2; varying vec3 vK; uniform vec4 uFlash; uniform vec3 uShift; uniform float uRim, uFade, uSheen;
vec3 turnHue(vec3 c, float a) { const vec3 k = vec3(.57735); float s = sin(a), q = cos(a); return max(vec3(0.), c * q + cross(k, c) * s + k * dot(k, c) * (1. - q)); }
void main() { if (uFade < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > uFade) discard;
  float w1 = max(fwidth(vK.y), .004), w2 = max(fwidth(vK.z), .004); vec3 c = vCol; if (vK.y > .01) c = mix(c, vC1, smoothstep(.502 - w1, .502 + w1, vK.y)); if (vK.z > .01) c = mix(c, vC2, smoothstep(.502 - w2, .502 + w2, vK.z));
  if (uShift.x != 0.) c = mix(vec3(dot(c, vec3(.3, .6, .1))), turnHue(c, uShift.x), uShift.y) * uShift.z;
  vec3 n = normalize(vN), v = normalize(uEye - vP); float sh = getShadowMask(), fr = 1. - max(0., dot(n, v)); vec3 o = lit(c, n, sh, vP, .42); float up = n.y * .5 + .5;
  o += (c * .7 + .3) * uSky * pow(fr, 3.2) * (.35 + .65 * up) * uRim; o += uSunCol * c * pow(fr, 2.5) * max(0., dot(n, uSun) + .25) * .32 * sh; o += c * (c * .5 + .5) * (uSunCol * .15 + uSky * .22 + .04) * max(0., dot(n, v)); vec3 h = normalize(uSun + v); o += uSunCol * uSheen * pow(max(0., dot(n, h)), 26.) * sh;
  o = mix(o, c * (1.15 + .25 * sin(uTime * 7. + vP.y * 9.)) * 1.5, vK.x); o = mix(o, uFlash.rgb, uFlash.a); gl_FragColor = vec4(tone(haze(o, vP)), 1.); }`;
const skinBase = shader({ vertex: SKINV, fragment: SKINF, uniforms: { uFlash: v(new THREE.Vector4(1, 1, 1, 0)), uShift: v(new THREE.Vector3(0, 1, 1)), uRim: v(.9), uFade: v(1), uSheen: v(.05), uBreath: v(0) } });
const faceBase = shader({ lights: false, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  vertex: `#include <skinning_pars_vertex>\nattribute vec4 cell; varying vec2 vU; varying vec3 vN, vP; uniform vec4 uMood; void main() { vec3 transformed = position;\n#include <skinbase_vertex>\n#include <skinning_vertex>\n vec3 n = (bindMatrixInverse * boneMatX * bindMatrix * vec4(normal, 0.)).xyz; vN = normalize((modelMatrix * vec4(n, 0.)).xyz); vP = (modelMatrix * vec4(transformed, 1.)).xyz; float col = cell.y > 1.5 ? uMood.y : uMood.x; vU = (vec2(col, 2. - cell.y) + cell.zw * .98 + .01) / vec2(4., 3.); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
  fragment: `varying vec2 vU; varying vec3 vN, vP; uniform sampler2D map; uniform vec4 uFlash; uniform float uFade; void main() { if (uFade < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > uFade) discard; vec4 t = texture2D(map, vU); if (t.a < .02) discard; vec3 c = lin(t.rgb), n = normalize(vN); float d = clamp(dot(n, uSun) * .5 + .5, 0., 1.); vec3 o = c * (mix(uGnd, uSky, n.y * .5 + .5) + uSunCol * d * .8 * clouds(vP) + lamps(vP, n)) + c * .12; o = mix(o, uFlash.rgb, uFlash.a); gl_FragColor = vec4(tone(haze(o, vP)), t.a); }`,
  uniforms: { map: v(null), uMood: v(new THREE.Vector4(0, 0, 0, 0)), uFlash: v(new THREE.Vector4(1, 1, 1, 0)), uFade: v(1) } });
const own = (base, keys) => { const m = base.clone(); m.uniforms = { ...base.uniforms }; for (const k of keys) { const q = base.uniforms[k].value; m.uniforms[k] = v(q?.clone ? q.clone() : q); } for (const k in U) m.uniforms[k] = U[k]; return m; };
export const skinMat = () => own(skinBase, ['uFlash', 'uShift', 'uRim', 'uFade', 'uSheen', 'uBreath']);
export const faceMat = (map) => { const m = own(faceBase, ['uMood', 'uFlash', 'uFade']); m.uniforms.map = v(map); return m; };
// Textured Pokémon models: the same light, haze and flash as clay bodies, with an atlas texture.
const MODELV = `varying vec3 vN, vP; varying vec2 vUv;
void main() { vec4 wp4 = modelMatrix * vec4(position, 1.); vec3 wp = wp4.xyz, wn = normalize((modelMatrix * vec4(normal, 0.)).xyz); ${SHADOW} vN = wn; vP = wp; vUv = uv; gl_Position = projectionMatrix * viewMatrix * wp4; }`;
const MODELF = `varying vec3 vN, vP; varying vec2 vUv; uniform sampler2D map; uniform vec4 uFlash; uniform vec3 uShift; uniform float uRim, uFade, uSheen;
vec3 turnHue(vec3 c, float a) { const vec3 k = vec3(.57735); float s = sin(a), q = cos(a); return max(vec3(0.), c * q + cross(k, c) * s + k * dot(k, c) * (1. - q)); }
void main() { vec4 t = texture2D(map, vUv); if (t.a < .35) discard; if (uFade < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > uFade) discard;
  vec3 c = lin(t.rgb); if (uShift.x != 0.) c = mix(vec3(dot(c, vec3(.3, .6, .1))), turnHue(c, uShift.x), uShift.y) * uShift.z;
  vec3 n = normalize(vN), v = normalize(uEye - vP); float sh = getShadowMask(), fr = 1. - max(0., dot(n, v)); vec3 o = lit(c, n, sh, vP, .42); float up = n.y * .5 + .5;
  o += (c * .7 + .3) * uSky * pow(fr, 3.2) * (.35 + .65 * up) * uRim; o += uSunCol * c * pow(fr, 2.5) * max(0., dot(n, uSun) + .25) * .32 * sh; o += c * (c * .5 + .5) * (uSunCol * .15 + uSky * .22 + .04) * max(0., dot(n, v)); vec3 h = normalize(uSun + v); o += uSunCol * uSheen * pow(max(0., dot(n, h)), 26.) * sh;
  o = mix(o, uFlash.rgb, uFlash.a); gl_FragColor = vec4(tone(haze(o, vP)), 1.); }`;
const modelBase = shader({ vertex: MODELV, fragment: MODELF, side: THREE.DoubleSide, uniforms: { map: v(null), uFlash: v(new THREE.Vector4(1, 1, 1, 0)), uShift: v(new THREE.Vector3(0, 1, 1)), uRim: v(.65), uFade: v(1), uSheen: v(.05) } });
export const modelMat = (map) => { const m = own(modelBase, ['uFlash', 'uShift', 'uRim', 'uFade', 'uSheen']); m.uniforms.map = v(map); return m; };
// Shadows of anything skinned go through three's own depth material.

// ---- things that stand still: houses, rocks, trees. `sway` bends in the wind, `see` opens up when it hides the player
const STANDV = (inst, sway) => `attribute vec4 tint; varying vec3 vN, vP, vCol; varying vec2 vK; ${inst ? 'attribute vec4 iTint; varying float vSee;' : 'varying float vSee;'}
void main() { vec3 p = position, n = normal; vec4 t = tint; ${inst ? 'vec3 wp = (modelMatrix * instanceMatrix * vec4(p, 1.)).xyz; vec3 wn = normalize((modelMatrix * instanceMatrix * vec4(n, 0.)).xyz); vec3 root = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;' : 'vec3 wp = (modelMatrix * vec4(p, 1.)).xyz; vec3 wn = normalize((modelMatrix * vec4(n, 0.)).xyz); vec3 root = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;'}
  ${sway ? `float h = max(0., wp.y - root.y); float g = uTime * 1.3 + root.x * .13 + root.z * .17; wp.xz += vec2(sin(g) + .5 * sin(g * 2.3 + wp.y), cos(g * .8)) * h * h * ${sway} * uWind;` : ''}
  ${SHADOW} vSee = uSee.w; vN = wn; vP = wp; vCol = lin(t.rgb)${inst ? ' * iTint.rgb' : ''}; vK = vec2(t.a, ${inst ? 'iTint.a' : '0.'}); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); }`;
// tint.a: 0 to .5 is how much glow at night, .5 up is always glowing
const STANDF = (leafy, see = leafy) => `varying vec3 vN, vP, vCol; varying vec2 vK; varying float vSee; uniform vec4 uSee; uniform float uRough;
void main() { ${see ? `vec3 q = vP - uEye, s = uSee.xyz - uEye; float L = length(s), k = dot(q, s) / (L * L); if (uSee.w > .5 && vN.y < .93 && k > .02 && k < .93) { float d = length(q - s * k) / (1.1 + 1.2 * k); if (d < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > d * d) discard; }` : ''}
  vec3 n = normalize(vN); float g = texture2D(uNoise, vP.xz * .11 + vP.y * .07).g; vec3 c = vCol * (1. + (g - .5) * uRough); vec3 v = normalize(uEye - vP); float sh = getShadowMask(); vec3 o = lit(c, n, sh, vP, ${leafy ? '.5' : '.15'}); ${leafy ? 'o += c * uSunCol * .35 * pow(max(0., dot(-v, uSun)), 3.) * sh;' : ''} o += uSky * c * pow(1. - max(0., dot(n, v)), 4.) * .5;
  float gl = vK.x > .5 ? (vK.x - .5) * 2. : vK.x * 2. * uNight; o = mix(o, c * 1.9, clamp(gl, 0., 1.)); gl_FragColor = vec4(tone(haze(o, vP)), 1.); }`;
export const standMat = (o = {}) => shader({ vertex: STANDV(o.inst, o.sway), fragment: STANDF(o.leafy, o.leafy || o.see), uniforms: { uRough: v(o.rough ?? .35) }, side: o.double ? THREE.DoubleSide : THREE.FrontSide, shadowSide: THREE.DoubleSide });

// ---- textures for faces: eyes open, shut, smiling and wincing, and four mouths
export function faceTex(f) {
  const S = 128, c = document.createElement('canvas'); c.width = S * 4; c.height = S * 3; const g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round';
  const dark = f.dark || '#2a1a2c', iris = f.iris || '#4a2c22', st = f.style || 'round', white = f.white || '#fffdf6';
  const el = (x, y, a, b, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  const line = (w, col, f2) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); f2(); g.stroke(); };
  for (const r of [0, 1]) for (let q = 0; q < 4; q++) {
    g.save(); g.beginPath(); g.rect(q * S, r * S, S, S); g.clip(); g.translate(q * S + S / 2, r * S + S / 2); const o = r === 0 ? 1 : -1; // +1: the eye on the left of the creature, whose inner corner is on screen left
    const inn = -o; g.scale(.94, .94);
    const lid = (col) => line(9, col || dark, () => { g.moveTo(-40, 2); g.quadraticCurveTo(0, 34, 40, 2); });
    if (q === 1) { st === 'glow' ? line(10, f.iris, () => { g.moveTo(-34, 0); g.lineTo(34, 0); }) : lid(f.lid); }
    else if (q === 2) line(st === 'glow' ? 12 : 10, st === 'glow' ? f.iris : f.lid || dark, () => { g.moveTo(-40, 14); g.quadraticCurveTo(0, -38, 40, 14); });
    else if (q === 3) line(10, st === 'glow' ? f.iris : f.lid || dark, () => { g.moveTo(-30 * inn * -1, -26); g.lineTo(26 * inn, 2); g.lineTo(-30 * inn * -1, 28); });
    else if (st === 'dot') { el(0, 0, 40, 48, dark); el(-10, -18, 13, 15, '#fff'); el(14, 18, 7, 8, '#ffffff88'); }
    else if (st === 'glow') { const gr = g.createRadialGradient(0, 0, 4, 0, 0, 58); gr.addColorStop(0, '#fff'); gr.addColorStop(.42, f.iris); gr.addColorStop(.62, f.iris); gr.addColorStop(1, f.iris + '00'); g.fillStyle = gr; g.fillRect(-64, -64, 128, 128); }
    else {
      const sleepy = st === 'sleepy', fierce = st === 'fierce', a = f.wide || 46, b = f.high || 56; g.save();
      if (fierce) { g.beginPath(); g.moveTo(-60 * inn, -46); g.lineTo(60 * inn, -12); g.lineTo(60 * inn, 70); g.lineTo(-60 * inn, 70); g.closePath(); g.clip(); } if (sleepy) { g.beginPath(); g.rect(-64, -8, 128, 80); g.clip(); }
      el(0, 0, a + 5, b + 4, f.ring || dark); if (!f.noWhite) el(0, 0, a, b, white); const ix = 6 * inn, iw = f.small ? .56 : .8, gr = g.createLinearGradient(0, -b, 0, b); gr.addColorStop(0, dark); gr.addColorStop(.42, iris); gr.addColorStop(1, f.iris2 || lighten(iris, .45));
      g.beginPath(); g.ellipse(0, 0, a, b, 0, 0, 7); g.clip(); el(ix, 2, a * iw, b * iw * .98, gr); if (f.slit) el(ix, 2, 6, b * .62, dark); else el(ix, 3, a * iw * .5, b * iw * .5, dark); el(ix, b * .46, a * iw * .5, b * .2, '#ffffff30'); el(ix - 12, -b * .36, 12, 14, '#fff'); el(ix + 14, b * .24, 6, 7, '#ffffffcc'); g.restore();
      if (fierce) line(11, f.lid || dark, () => { g.moveTo(-50 * inn, -42); g.lineTo(50 * inn, -14); }); else if (sleepy) line(11, f.lid || dark, () => { g.moveTo(-46, -6); g.quadraticCurveTo(0, -18, 46, -6); });
      else if (f.lash) { line(8, dark, () => { g.moveTo(-44, -22); g.quadraticCurveTo(0, -66, 46, -20); }); line(6, dark, () => { g.moveTo(-42 * inn, -28); g.lineTo(-56 * inn, -42); }); }
    } g.restore();
  }
  const lip = f.lip || dark, M = f.mouth || 'smile'; for (let q = 0; q < 4; q++) {
    g.save(); g.beginPath(); g.rect(q * S, 2 * S, S, S); g.clip(); g.translate(q * S + S / 2, 2 * S + S / 2); const open = (w, h, y = 0) => { g.fillStyle = f.mouthCol || '#6d2438'; g.beginPath(); g.moveTo(-w, y); g.quadraticCurveTo(0, y + 8, w, y); g.bezierCurveTo(w * .9, y + h * 1.3, -w * .9, y + h * 1.3, -w, y); g.fill(); g.save(); g.clip(); el(0, y + h * .95, w * .6, h * .42, '#f0808a'); if (f.fangs) { g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * w * .62, y - 2); g.lineTo(s * w * .36, y + 4); g.lineTo(s * w * .48, y + 24); g.fill(); } } g.restore(); line(7, lip, () => { g.moveTo(-w, y); g.quadraticCurveTo(0, y + 8, w, y); }); };
    if (q === 0) { if (M === 'smile') line(8, lip, () => { g.moveTo(-34, -6); g.quadraticCurveTo(0, 26, 34, -6); }); else if (M === 'cat') line(8, lip, () => { g.moveTo(-36, -4); g.quadraticCurveTo(-18, 24, 0, -2); g.quadraticCurveTo(18, 24, 36, -4); }); else if (M === 'open') open(34, 40, -10); else if (M === 'flat') line(8, lip, () => { g.moveTo(-26, 2); g.lineTo(26, 2); }); else if (M === 'frown') line(8, lip, () => { g.moveTo(-32, 14); g.quadraticCurveTo(0, -12, 32, 14); }); else if (M === 'wide') line(8, lip, () => { g.moveTo(-54, -12); g.quadraticCurveTo(0, 30, 54, -12); }); else if (M === 'o') el(0, 0, 14, 18, f.mouthCol || '#6d2438'); else if (M === 'fang') { line(8, lip, () => { g.moveTo(-38, 0); g.quadraticCurveTo(0, 14, 38, 0); }); g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 28, 4); g.lineTo(s * 14, 8); g.lineTo(s * 20, 26); g.fill(); } } }
    else if (q === 1) open(M === 'wide' ? 52 : 36, 46, -16); else if (q === 2) line(8, lip, () => { g.moveTo(-32, 12); g.quadraticCurveTo(0, -14, 32, 12); }); else line(8, lip, () => { g.moveTo(-34, 2); g.quadraticCurveTo(-17, -14, 0, 2); g.quadraticCurveTo(17, 18, 34, 2); });
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
}
const lighten = (h, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - t) + 255 * t).toString(16).padStart(2, '0')).join('');
