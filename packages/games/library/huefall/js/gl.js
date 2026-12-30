// WebGL2 renderer. Knows how to draw a backdrop, bottles, streams and sprites; nothing about the rules.
{
  const HF = globalThis.HF;
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  // letter -> colour. First eight are the most distinct.
  HF.INKS = {
    a: '#ff2f45', b: '#ffd21f', c: '#2272ff', d: '#19b45a', e: '#ff8416', f: '#a63cf2', g: '#27d9e3', h: '#ff78bd',
    i: '#97e01c', j: '#8d4a26', k: '#e9ecf7', l: '#1c2f9c',
  };
  HF.INK_NAMES = { a: 'red', b: 'yellow', c: 'blue', d: 'green', e: 'orange', f: 'purple', g: 'aqua', h: 'pink', i: 'lime', j: 'brown', k: 'pearl', l: 'navy' };
  HF.RGB = Object.fromEntries(Object.entries(HF.INKS).map(([k, v]) => [k, hex(v)]));
  const LET = 'abcdefghijkl';

  function glyphAtlas() {
    const c = document.createElement('canvas'), S = 128;
    c.width = c.height = S * 4;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = x.strokeStyle = '#fff'; x.lineJoin = x.lineCap = 'round';
    const poly = (n, r, rot = -Math.PI / 2, r2 = 0) => {
      x.beginPath();
      const m = r2 ? n * 2 : n;
      for (let i = 0; i < m; i++) { const a = rot + (i * 2 * Math.PI) / m, q = r2 && i % 2 ? r2 : r; x.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
      x.closePath(); x.fill();
    };
    const draw = [
      () => { x.beginPath(); x.arc(0, 0, 36, 0, 7); x.fill(); },
      () => poly(5, 46, -Math.PI / 2, 20),
      () => { x.beginPath(); x.moveTo(0, -46); x.bezierCurveTo(10, -22, 32, -4, 32, 14); x.arc(0, 14, 32, 0, Math.PI); x.bezierCurveTo(-32, -4, -10, -22, 0, -46); x.fill(); },
      () => poly(3, 44),
      () => x.fillRect(-31, -31, 62, 62),
      () => poly(4, 44),
      () => { x.lineWidth = 15; x.beginPath(); x.arc(0, 0, 30, 0, 7); x.stroke(); },
      () => { x.beginPath(); x.moveTo(0, 38); x.bezierCurveTo(-66, -8, -30, -54, 0, -22); x.bezierCurveTo(30, -54, 66, -8, 0, 38); x.fill(); },
      () => { x.fillRect(-12, -40, 24, 80); x.fillRect(-40, -12, 80, 24); },
      () => poly(6, 40),
      () => { x.beginPath(); x.arc(0, 0, 38, 0.9, 5.4); x.arc(16, 0, 28, 5.0, 1.28, true); x.fill(); },
      () => { x.beginPath(); for (const [a, b] of [[8, -46], [-28, 8], [-4, 8], [-10, 46], [28, -10], [4, -10]]) x.lineTo(a, b); x.closePath(); x.fill(); },
      () => {}, () => {}, () => {},
      () => { x.font = '900 112px "Titan One", "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', 0, 6); },
    ];
    draw.forEach((f, i) => { x.save(); x.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2); f(); x.restore(); });
    return c;
  }

  HF.createRenderer = (canvas) => {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const G = HF.GLSL;
    let P, quad, vaoQuad, vaoSprite, instBuf, shapeTex, glyphTex, world, worldKey = '';
    const MAXS = 900, inst = new Float32Array(MAXS * 12);
    let count = 0;

    const compile = (vs, fs) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(t);
        gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(p, sh);
        p['s' + t] = sh;
      }
      gl.bindAttribLocation(p, 0, 'a');
      ['i0', 'i1', 'i2'].forEach((n, i) => gl.bindAttribLocation(p, i + 1, n));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) + gl.getShaderInfoLog(p['s' + gl.FRAGMENT_SHADER]) + gl.getShaderInfoLog(p['s' + gl.VERTEX_SHADER]));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm.replace('[0]', '')] = gl.getUniformLocation(p, nm); }
      return { p, u };
    };
    const texture = (min, mag = gl.LINEAR) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const target = (w, h, mip) => {
      const t = texture(mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w, h };
    };
    const init = () => {
      P = { bottle: compile(G.BOTTLE_V, G.BOTTLE_F), stream: compile(G.STREAM_V, G.STREAM_F), sprite: compile(G.SPRITE_V, G.SPRITE_F), scene: compile(G.FULL, G.SCENE_F), blur: compile(G.FULL, G.BLUR_F), comp: compile(G.FULL, G.COMP_F) };
      quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      vaoQuad = gl.createVertexArray(); gl.bindVertexArray(vaoQuad);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      vaoSprite = gl.createVertexArray(); gl.bindVertexArray(vaoSprite);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      instBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      shapeTex = {};
      glyphTex = texture(gl.LINEAR_MIPMAP_LINEAR);
      api.refreshGlyphs();
      world = null; worldKey = '';
    };
    const full = (prog, fbo, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); gl.useProgram(prog.p); };
    const tri = () => { gl.bindVertexArray(vaoQuad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };

    const lv = new Float32Array(7), ch = new Float32Array(14), co = new Float32Array(28), sy = new Float32Array(7), tmp = [0, 0];

    const api = {
      gl, W: 1, H: 1, dpr: 1,
      refreshGlyphs() {
        gl.bindTexture(gl.TEXTURE_2D, glyphTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, glyphAtlas());
        gl.generateMipmap(gl.TEXTURE_2D);
      },
      resize(w, h, dpr) {
        api.W = w; api.H = h; api.dpr = dpr;
        const cw = Math.round(w * dpr), chh = Math.round(h * dpr);
        if (canvas.width !== cw || canvas.height !== chh) { canvas.width = cw; canvas.height = chh; }
      },
      // Paints a world into its texture. Costs one heavy draw, so it runs only when the world or the window shape changes.
      paint(w) {
        const k = Math.min(1, 1500 / Math.max(canvas.width, canvas.height));
        const tw = Math.max(64, Math.round((canvas.width * k) / 32) * 32), th = Math.max(64, Math.round((canvas.height * k) / 32) * 32);
        const key = w + ':' + tw + 'x' + th;
        if (key === worldKey) return;
        worldKey = key;
        if (world) for (const q of [world.a, world.b, world.c]) { gl.deleteTexture(q.t); gl.deleteFramebuffer(q.f); }
        const bw = tw >> 2, bh = th >> 2;
        world = { id: w, a: target(tw, th, true), b: target(bw, bh), c: target(bw, bh) };
        gl.disable(gl.BLEND);
        full(P.scene, world.a.f, tw, th);
        gl.uniform1i(P.scene.u.uW, w); gl.uniform1f(P.scene.u.uAsp, canvas.width / canvas.height);
        gl.enable(gl.SCISSOR_TEST); // tiles keep each draw short on slow phones
        gl.bindVertexArray(vaoQuad);
        for (let y = 0; y < th; y += 256) for (let x = 0; x < tw; x += 256) { gl.scissor(x, y, 256, 256); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.flush(); }
        gl.disable(gl.SCISSOR_TEST);
        gl.bindTexture(gl.TEXTURE_2D, world.a.t); gl.generateMipmap(gl.TEXTURE_2D);
        const pass = (src, dst, dx, dy) => { full(P.blur, dst.f, bw, bh); bind(0, src.t); gl.uniform1i(P.blur.u.uT, 0); gl.uniform2f(P.blur.u.uD, dx, dy); tri(); };
        const px = 0.8 / Math.min(bw, bh) * Math.min(bw, bh) / 260;
        const asp = bw / bh;
        pass(world.a, world.c, px / Math.max(asp, 0.4), 0); pass(world.c, world.b, 0, px);
        gl.enable(gl.BLEND);
      },
      backdrop(o) {
        full(P.comp, null, canvas.width, canvas.height);
        gl.disable(gl.BLEND);
        const u = P.comp.u;
        bind(0, world.a.t); bind(1, world.b.t);
        gl.uniform1i(u.uT, 0); gl.uniform1i(u.uB, 1); gl.uniform1i(u.uW, world.id);
        gl.uniform1f(u.uBlur, o.blur); gl.uniform1f(u.uFill, o.fill); gl.uniform1f(u.uRim, o.rim); gl.uniform1f(u.uTime, o.time); gl.uniform1f(u.uDark, o.dark);
        gl.uniform1f(u.uAsp, api.W / api.H); gl.uniform2f(u.uPar, o.px, o.py);
        tri();
        gl.enable(gl.BLEND);
      },
      beginBottles(o) {
        gl.useProgram(P.bottle.p); gl.bindVertexArray(vaoQuad);
        const u = P.bottle.u;
        gl.uniform2f(u.uRes, api.W, api.H); gl.uniform1f(u.uTime, o.time); gl.uniform1i(u.uShape, 0); gl.uniform1i(u.uGlyph, 1);
        gl.uniform1i(u.uStyle, o.style); gl.uniform1f(u.uSymOn, o.symbols ? 1 : 0); gl.uniform3fv(u.uSky, o.sky);
        bind(1, glyphTex);
      },
      bottle(b) {
        const s = b.shape, u = P.bottle.u;
        let t = shapeTex[s.id];
        if (!t) {
          gl.activeTexture(gl.TEXTURE0);
          t = shapeTex[s.id] = texture(gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, s.TW, s.TH, 0, gl.RGBA, gl.FLOAT, s.tex);
        }
        bind(0, t);
        const g = b.ang + b.phi;
        let n = 0, vol = 0;
        for (const seg of b.segs) {
          if (seg.v < 0.004 || n >= 7) continue;
          vol += seg.v;
          const L = s.levelAt(g, vol);
          s.chord(g, L, tmp);
          lv[n] = L; ch[2 * n] = tmp[0]; ch[2 * n + 1] = tmp[1];
          const c = HF.RGB[seg.c];
          co[4 * n] = c[0]; co[4 * n + 1] = c[1]; co[4 * n + 2] = c[2]; co[4 * n + 3] = seg.hid;
          sy[n] = LET.indexOf(seg.c);
          n++;
        }
        gl.uniform1i(u.uN, n);
        if (n) { gl.uniform1fv(u.uLevel, lv); gl.uniform2fv(u.uChord, ch); gl.uniform4fv(u.uCol, co); gl.uniform1fv(u.uSym, sy); }
        gl.uniform1f(u.uBase, s.levelAt(g, 0));
        gl.uniform4f(u.uMap, s.XMAX, s.YMIN, s.ySpan, s.facet);
        gl.uniform2f(u.uPos, b.x, b.y); gl.uniform1f(u.uS, b.s); gl.uniform1f(u.uAng, b.ang); gl.uniform1f(u.uH, s.H); gl.uniform1f(u.uPx, 1 / (b.s * api.dpr));
        gl.uniform1f(u.uG, g); gl.uniform1f(u.uWave, b.wave); gl.uniform1f(u.uCap, b.cap); gl.uniform1f(u.uGlow, b.glow); gl.uniform1f(u.uSeed, b.seed);
        gl.uniform1f(u.uAlpha, b.alpha); gl.uniform1f(u.uMouth, s.mouth); gl.uniform1f(u.uFlash, b.flash); gl.uniform1f(u.uDim, b.dim);
        gl.uniform3fv(u.uGlowCol, b.glowCol); gl.uniform3fv(u.uCapCol, b.capCol);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      stream(o) {
        gl.useProgram(P.stream.p); gl.bindVertexArray(vaoQuad);
        const u = P.stream.u, m = o.w * 2.5;
        gl.uniform2f(u.uRes, api.W, api.H);
        gl.uniform4f(u.uBox, Math.min(o.x0, o.x1) - m, o.y0 - 1, Math.max(o.x0, o.x1) + m, o.y1 + 2);
        gl.uniform4f(u.uP, o.x0, o.y0, o.x1, o.y1); gl.uniform2f(u.uHT, o.head, o.tail); gl.uniform1f(u.uW, o.w); gl.uniform1f(u.uTime, o.time);
        gl.uniform3fv(u.uC, HF.RGB[o.c]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      // type: 0 glow, 1 drop, 2 confetti, 3 spark, 4 petal, 5 ring, 6 bubble, 7 soft disc, 8 shelf. add: 1 = additive.
      sprite(x, y, w, h, rot, type, add, r, g, b, a) {
        if (count >= MAXS || a <= 0.003) return;
        const i = count++ * 12;
        inst[i] = x; inst[i + 1] = y; inst[i + 2] = w; inst[i + 3] = h; inst[i + 4] = rot; inst[i + 5] = type; inst[i + 6] = add; inst[i + 7] = 0;
        inst[i + 8] = r; inst[i + 9] = g; inst[i + 10] = b; inst[i + 11] = a;
      },
      flush() {
        if (!count) return;
        gl.useProgram(P.sprite.p); gl.bindVertexArray(vaoSprite); gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst.subarray(0, count * 12));
        gl.uniform2f(P.sprite.u.uRes, api.W, api.H);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        count = 0;
      },
    };
    // Draws into an offscreen picture and returns a canvas, for shop and map thumbnails.
    api.snapshot = (w, h, draw) => {
      const t = target(w, h), keep = [api.W, api.H, api.dpr];
      api.W = w; api.H = h; api.dpr = 1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      draw(t.f);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.f);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
      [api.W, api.H, api.dpr] = keep;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const x = c.getContext('2d'), im = x.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
        const a = ((h - 1 - y) * w + i) * 4, b = (y * w + i) * 4, al = px[a + 3];
        for (let k = 0; k < 3; k++) im.data[b + k] = al ? Math.min(255, (px[a + k] * 255) / al) : 0;
        im.data[b + 3] = al;
      }
      x.putImageData(im, 0, 0);
      return c;
    };
    api.worldThumb = (w, tw, th) => api.snapshot(tw, th, (f) => {
      full(P.scene, f, tw, th);
      gl.disable(gl.BLEND);
      gl.uniform1i(P.scene.u.uW, w); gl.uniform1f(P.scene.u.uAsp, tw / th); tri();
      gl.enable(gl.BLEND);
    });
    init();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); api.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { init(); api.lost = false; api.onrestore?.(); });
    return api;
  };
}
