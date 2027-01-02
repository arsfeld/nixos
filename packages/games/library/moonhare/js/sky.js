// The sky is painted once for each world, onto the inside of a cube, so it can be as rich as it
// likes and still cost one texture read a pixel.
import { T } from './render.js';
const c = (h) => { const k = new T.Color(h); return new T.Vector3(k.r, k.g, k.b); };
const FRAG = `
varying vec3 vD; uniform vec3 top, mid, low, sun, sunC, cloud; uniform float clouds, stars, aurora; uniform vec4 mp[3]; uniform vec3 ma[3], mb[3]; uniform float mr[3];
float h3(vec3 p){ p = fract(p * vec3(.1031, .103, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * n3(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
void main(){
  vec3 d = normalize(vD); float y = d.y; vec3 q = vec3(d.x, d.y * 1.6, d.z);
  float w = fbm(q * 1.6 + 3.); float e = y + (w - .5) * .5; vec3 deep = mix(top, mid, .42) * .92; vec3 col = mix(low, mid, smoothstep(-.06, .34, e)); col = mix(col, top, smoothstep(.2, 1., e)); col = mix(col, mix(low, mid, .55), smoothstep(-.04, -.24, e)); col = mix(col, deep, smoothstep(-.16, -.62, e));
  vec3 g = floor(d * 190.), fr = fract(d * 190.) - .5; float s = h3(g); float tw = step(.9965, s) * smoothstep(.42, .0, length(fr)); vec3 g2 = floor(d * 90.), f2 = fract(d * 90.) - .5; float s2 = h3(g2 + 9.); tw += step(.9982, s2) * smoothstep(.34, .0, length(f2)) * 1.6; col += vec3(1., .95, .9) * tw * (stars + smoothstep(.1, .9, e) * stars) ;
  float glow = 0.; float sd = max(dot(d, sun), 0.); 
  for (int i = 0; i < 3; i++) { vec3 m = mp[i].xyz; float r = mp[i].w; float c = dot(d, m); if (c > .5) { vec3 o = d / c - m; float l = length(o) / r; vec3 up = normalize(vec3(.25, 1., .1) - m * dot(vec3(.25, 1., .1), m)), rt = cross(up, m); vec2 p = vec2(dot(o, rt), dot(o, up)) / r;
      float soft = .0035 / r; if (l < 1. + soft) { vec3 was = col; float z = sqrt(max(0., 1. - l * l)); vec3 n = normalize(rt * p.x + up * p.y - m * z); float li = smoothstep(-.15, .8, dot(n, sun)); float b = fbm(vec3(p.x * 1.2, p.y * 4., z) * 2. + float(i) * 9.); vec3 k = mix(mb[i], ma[i], smoothstep(.3, .7, b + p.y * .15)); k = mix(k * .35 + mid * .35, k * 1.1, li); k += sunC * pow(1. - z, 3.) * .3 * li; col = mix(was, mix(k, mix(mid, low, .4), .22), smoothstep(1. + soft, 1. - soft, l)); } else col += ma[i] * .12 * exp(-(l - 1.) * 5.);
      if (mr[i] > .5) { vec2 t = vec2(p.x, p.y * 3.4 + p.x * .5); float a = length(t); if (a > 1.35 && a < 2.2 && (l > 1. || p.y * 3.4 + p.x * .5 < 0.)) { float band = .55 + .45 * sin(a * 26.); float al = smoothstep(1.35, 1.42, a) * smoothstep(2.2, 2.1, a) * (.35 + .5 * band); col = mix(col, ma[i] * 1.05, al * .8); } } } }
  float cl = fbm(q * 2.3 + vec3(w * 1.6, 0., w)); float cb = fbm(q * 2.3 + vec3(w * 1.6, .14, w) + sun * .12); float dens = smoothstep(.62 - clouds * .22, .86 - clouds * .2, cl); float edge = clamp((cl - cb) * 3. + .55, 0., 1.); float belt = smoothstep(.75, .1, abs(y + .12)); col = mix(col, mix(cloud * .55 + mid * .25, cloud * 1.05 + sunC * .1, edge), dens * (.35 + .6 * belt) * .9);
  float wisp = smoothstep(.5, .8, fbm(vec3(d.x * 2., d.y * 9., d.z * 2.) + w * 2.)); col += cloud * wisp * .1;
  if (aurora > 0.) { float a = atan(d.x, d.z); for (int i = 0; i < 2; i++) { float k = float(i); float ln = .32 + k * .2 + .13 * sin(a * 2. + k * 2.) + .06 * sin(a * 5. + k); float v = (y - ln) ; float cu = exp(-max(v, 0.) * 7.) * smoothstep(-.03, .02, v); float ray = .5 + .5 * n3(vec3(a * 16., k, y * 2.)); col += mix(vec3(.1, .9, .6), vec3(.5, .3, .9), clamp(v * 3.2, 0., 1.)) * cu * ray * .55; } }
  float disc = smoothstep(.9975, .9985, sd); col += sunC * (pow(sd, 6.) * .16 + pow(sd, 60.) * .4 + pow(sd, 400.) * .7); col = mix(col, vec3(1.35, 1.28, 1.1), disc); glow = disc + pow(sd, 300.) * .5;
  col = clamp(col, 0., 1.); gl_FragColor = vec4(sqrt(col), glow * .8);
}`;
export class Sky {
  constructor(r) {
    this.r = r; this.size = Pace.weak ? 512 : 1024; const geo = new T.BoxGeometry(2, 2, 2);
    this.paint = new T.ShaderMaterial({ side: T.BackSide, depthTest: false, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: FRAG, uniforms: { top: { value: c(0) }, mid: { value: c(0) }, low: { value: c(0) }, sun: { value: new T.Vector3(0, 1, 0) }, sunC: { value: c(0) }, cloud: { value: c(0) }, clouds: { value: .5 }, stars: { value: 0 }, aurora: { value: 0 }, mp: { value: [0, 1, 2].map(() => new T.Vector4(0, 1, 0, .001)) }, ma: { value: [0, 1, 2].map(() => c(0)) }, mb: { value: [0, 1, 2].map(() => c(0)) }, mr: { value: [0, 0, 0] } } });
    this.scene = new T.Scene(); this.scene.add(new T.Mesh(geo, this.paint)); this.rt = null; this.mesh = new T.Mesh(geo, new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, depthTest: false, uniforms: { t: { value: null }, uPost: { value: 0 } }, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }', fragmentShader: 'varying vec3 vD; uniform samplerCube t; uniform float uPost; void main(){ vec4 c = textureCube(t, vD); gl_FragColor = vec4(c.rgb, mix(1., c.a, uPost)); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
  }
  set(name, s) {
    if (this.name === name) return; this.name = name; const u = this.paint.uniforms; for (const k of ['top', 'mid', 'low', 'sunC', 'cloud']) u[k].value.copy(c(s[k])); u.sun.value.set(...s.sun).normalize(); u.clouds.value = s.clouds; u.stars.value = s.stars * 2.2; u.aurora.value = s.aurora || 0;
    [0, 1, 2].forEach((i) => { const m = s.moons[i]; if (!m) { u.mp.value[i].set(0, -1, 0, .001); return; } const d = new T.Vector3(m[0], m[1], m[2]).normalize(); u.mp.value[i].set(d.x, d.y, d.z, m[3]); u.ma.value[i].copy(c(m[4])); u.mb.value[i].copy(c(m[5])); u.mr.value[i] = m[6]; });
    if (!this.rt) { this.rt = new T.WebGLCubeRenderTarget(this.size, { generateMipmaps: false, minFilter: T.LinearFilter }); this.cam = new T.CubeCamera(.1, 10, this.rt); this.mesh.material.uniforms.t.value = this.rt.texture; } const was = this.r.getRenderTarget(); this.cam.update(this.r, this.scene); this.r.setRenderTarget(was);
  }
}
