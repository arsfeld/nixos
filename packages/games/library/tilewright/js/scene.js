/* The wall and the tiles on it, drawn with WebGL 2. Units are CSS pixels.
   One pass paints the wall, the slab and the empty sockets; a second draws the tiles, each a
   lit, glazed block that can drop in, lift out or turn over to its other colour. */
globalThis.Scene = (() => {
  const COMMON = `#version 300 es
precision highp float; precision highp int;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
`;
  const FULL = `#version 300 es
in vec2 q;void main(){gl_Position=vec4(q*2.-1.,0,1);}`;
  const WALL = COMMON + `
uniform vec2 R;uniform float D,T,Q;uniform vec4 S,B;uniform vec2 N;uniform vec3 W,L;uniform sampler2D M;out vec4 o;
float pane(vec2 q){ // sun through a window with four panes, soft at the edges
  float e=.05;vec2 a=abs(q);float w=smoothstep(e,-e,max(a.x-.42,a.y-.62));
  return w*smoothstep(-e*.3,e*1.1,a.x-.03)*smoothstep(-e*.3,e*1.1,abs(q.y+.12)-.03);}
void main(){
  vec2 p=vec2(gl_FragCoord.x,R.y*D-gl_FragCoord.y)/D;
  vec2 c=(p-R*vec2(.5,.42))/max(R.x*.62,R.y*.5);
  float grain=noise(p*.05)*.5+noise(p*.21+7.)*.3+noise(p*.9)*.2;
  float slope=noise((p+vec2(2.))*.12)-noise(p*.12);
  vec2 s=vec2(c.x+c.y*.55,c.y-c.x*.10);float sun=pane(s*.92+vec2(-.22+sin(T*.05)*.03,.02));
  vec3 k=mix(W,L,sun*.85+.10*(1.-smoothstep(0.,1.5,length(c+vec2(.5,.7)))));
  k*=.95+.09*grain+slope*.05;k*=1.-.16*smoothstep(.5,1.7,length(c));
  if(S.z>1.){
    vec2 m=p-S.xy-S.zw*.5;float r=min(14.,B.z*.6);
    float sh=smoothstep(34.,-14.,box(m-vec2(9.,18.),S.zw*.5,r+10.)),near=smoothstep(6.,-2.,box(m-vec2(2.,4.),S.zw*.5,r));
    k*=1.-.34*sh;k*=1.-.35*near;
    float d=box(m,S.zw*.5,r);vec3 sl=vec3(.915,.94,.968)*(.975+.05*noise(p*.35))+.03*sun;
    float up=box(m+vec2(1.2,1.6),S.zw*.5,r)-d; // which way the rim faces
    sl+=smoothstep(-3.2,-.4,d)*(up<0.?-.13:.10)*clamp(abs(up)*.8,0.,1.);
    vec2 g=(p-B.xy)/B.z;
    if(B.w>.01&&all(greaterThan(g,vec2(0)))&&all(lessThan(g,N))){
      ivec2 id=ivec2(g);vec2 f=fract(g)-.5;float a=1.2/B.z,e=box(f,vec2(.455),.10);vec4 t=texelFetch(M,id,0);
      vec3 so=vec3(.785,.825,.88)*(.97+.05*noise(p*.6+20.));so=mix(so,vec3(.99,.88,.52),t.g*.8);
      float in1=smoothstep(.16,-.02,-box(f-vec2(.035,.055),vec2(.455),.10));so*=1.-.24*in1;
      so+=.09*smoothstep(-.04,0.,e)*step(0.,f.x+f.y);
      float x=min(abs(f.x-f.y),abs(f.x+f.y))*.7071,sz=mix(.05,.205,smoothstep(0.,1.,t.r)*(1.-.28*t.b));
      float mk=smoothstep(a,-a,x-.036)*smoothstep(a,-a,max(abs(f.x),abs(f.y))-sz)*min(1.,t.r*2.);
      so=mix(so,mix(vec3(.30,.38,.53),vec3(.47,.55,.67),t.b),mk);
      sl=mix(sl,so,smoothstep(a,-a,e)*B.w);
      vec2 l=abs(g-round(g/5.)*5.);vec2 on=step(.5,round(g/5.))*step(round(g/5.)*5.,N-.5);
      float ln=max(smoothstep(.036+a*.7,.036-a*.3,l.x)*on.x,smoothstep(.036+a*.7,.036-a*.3,l.y)*on.y);sl=mix(sl,vec3(.20,.33,.60),ln*.85*Q);
    }
    k=mix(k,sl,smoothstep(.7,-.7,d));
  }
  k+=(hash(gl_FragCoord.xy)-.5)/200.;o=vec4(k,1);
}`;
  // a: x y size seed | b: lift turn grey shine | front, back colours
  const TILEV = `#version 300 es
precision highp float;in vec2 q;in vec4 a;in vec4 b;in vec3 f;in vec3 k;uniform vec2 R;uniform float SH;
out vec2 v;out vec3 c;out vec4 w;out vec2 z;out float lift;
void main(){float t=b.y,co=cos(t),si=sin(t),up=b.x+abs(si)*.35;v=(q-.5)*1.5;c=co>=0.?f:k;lift=up;
  float s=a.z*(1.+up*.30);vec2 l=v*s;l.x*=max(abs(co),.02);l.y*=1.+l.x*si*.0018;
  vec2 p=a.xy+l;if(SH>.5)p+=vec2(.05+up*.32,.08+up*.5)*a.z;
  w=vec4(a.w,si,b.z,b.w);z=p;gl_Position=vec4(p.x/R.x*2.-1.,1.-p.y/R.y*2.,0,1);}`;
  const TILEF = COMMON + `
in vec2 v;in vec3 c;in vec4 w;in vec2 z;in float lift;uniform vec4 E;uniform float SH,T,A;out vec4 o;
float sash(vec2 q){float e=.05;vec2 a=abs(q);return smoothstep(e,-e,max(a.x-.36,a.y-.46))*smoothstep(-.01,.05,a.x-.02)*smoothstep(-.01,.05,a.y-.02);}
void main(){
  float d=box(v,vec2(.462),.095);
  if(SH>.5){float s=.05+lift*.22;o=vec4(.03,.07,.20,(.46-lift*.24)*smoothstep(s,-s,d)*w.z);return;}
  float aa=E.z,al=smoothstep(aa,-aa,d);if(al<.004)discard;
  vec2 h=vec2(.004,0),gr=vec2(box(v+h.xy,vec2(.462),.095)-d,box(v+h.yx,vec2(.462),.095)-d)/.004;
  float t=clamp(-d/.115,0.,1.),bev=(1.-t)*(1.-t);
  vec2 n=gr*bev*.95+(vec2(noise(v*3.1+w.x*91.),noise(v*3.1+w.x*57.+9.))-.5)*.05+(vec2(hash(vec2(w.x,1.3)),hash(vec2(w.x,7.7)))-.5)*.10;n.x+=w.y*.6;
  vec3 N=normalize(vec3(n,1.)),Ld=normalize(vec3(-.45,-.62,.85));
  float df=dot(N,Ld);vec3 col=c*c*(.62+.62*df);
  col*=.93+.14*noise(v*2.3+w.x*31.)+.05*(hash(vec2(w.x,3.1))-.5);
  col=mix(col,col*1.22+.045,bev*step(gr.x+gr.y,.2)*.8);col*=1.-.30*bev*step(.0,gr.x*.6+gr.y)*smoothstep(0.,1.,gr.x*.6+gr.y);
  vec2 e=(z-E.xy)/A;float re=sash((e+n*1.3)*1.15+vec2(.26+sin(T*.11)*.10,.34+cos(T*.09)*.05));
  float fr=.045+.35*pow(1.-N.z,2.);col+=(re*.115+fr*.22)*vec3(.93,.97,1.);
  col+=.75*pow(max(dot(N,normalize(Ld+vec3(0,0,1))),0.),190.)*vec3(1.,.98,.93)*smoothstep(.0,.3,t+.1);
  col+=w.w*vec3(.55,.52,.40);
  o=vec4(sqrt(clamp(col,0.,1.))*al,al);o*=w.z;
}`;
  const FL = 14, hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const compile = (gl, vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); } gl.bindAttribLocation(p, 0, 'q'); ['a', 'b', 'f', 'k'].forEach((n, i) => gl.bindAttribLocation(p, i + 1, n)); return p; };

  return class {
    constructor(cv) {
      this.cv = cv; const gl = this.gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' }); if (!gl) throw Error('no WebGL 2');
      this.wall = [.5, .6, .7]; this.lit = [.7, .8, .9]; this.slab = [0, 0, 0, 0]; this.board = [0, 0, 10, 0]; this.n = [1, 1]; this.list = []; this.marks = new Uint8Array(4); this.glass = [0, 0, 400]; this.build();
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); cv.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); this.onrestore?.(); });
    }
    build() {
      const gl = this.gl, ps = [compile(gl, FULL, WALL), compile(gl, TILEV, TILEF)]; ps.forEach((p) => gl.linkProgram(p));
      for (const p of ps) if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('\n'));
      [this.pw, this.pt] = ps; this.u = ps.map((p) => new Proxy({}, { get: (o, k) => (k in o ? o[k] : o[k] = gl.getUniformLocation(p, k)) }));
      const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
      this.vw = gl.createVertexArray(); gl.bindVertexArray(this.vw); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      this.vt = gl.createVertexArray(); gl.bindVertexArray(this.vt); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); let at = 0; [4, 4, 3, 3].forEach((n, i) => { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, n, gl.FLOAT, false, FL * 4, at * 4); gl.vertexAttribDivisor(i + 1, 1); at += n; });
      this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    }
    resize(W, H) { this.W = W; this.H = H; this.d = Math.min(2, devicePixelRatio || 1); const w = Math.round(W * this.d), h = Math.round(H * this.d); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } }
    // tiles: [x, y, size, seed, lift, turn, alpha, shine, r, g, b, r, g, b] each
    draw(t, tiles, count) {
      const gl = this.gl; if (this.lost || !this.W) return; const [w, u] = this.u, d = this.d; gl.viewport(0, 0, this.cv.width, this.cv.height); gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.n[0], this.n[1], 0, gl.RGBA, gl.UNSIGNED_BYTE, this.marks);
      gl.useProgram(this.pw); gl.uniform2f(w.R, this.W, this.H); gl.uniform1f(w.D, d); gl.uniform1f(w.T, t); gl.uniform4fv(w.S, this.slab); gl.uniform4fv(w.B, this.board); gl.uniform2f(w.N, ...this.n); gl.uniform1f(w.Q, this.lines ?? 1); gl.uniform3fv(w.W, this.wall); gl.uniform3fv(w.L, this.lit); gl.bindVertexArray(this.vw); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!count) return; gl.enable(gl.BLEND); gl.useProgram(this.pt); gl.bindVertexArray(this.vt); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, tiles.subarray(0, count * FL), gl.DYNAMIC_DRAW);
      gl.uniform2f(u.R, this.W, this.H); gl.uniform1f(u.T, t); gl.uniform4f(u.E, this.glass[0], this.glass[1], .8 / Math.max(6, this.board[2]), 0); gl.uniform1f(u.A, this.glass[2]);
      gl.uniform1f(u.SH, 1); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.uniform1f(u.SH, 0); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    static hex = hex; static FL = FL;
  };
})();

/* A small still of a picture, for the album: tiles without the light on them. */
globalThis.thumb = (cv, p, st, blank) => {
  const px = Math.min(3, devicePixelRatio || 1), box = cv.clientWidth || 100, c = Math.max(3, Math.floor(box * px / Math.max(p.w, p.h))), g = cv.getContext('2d'); cv.width = c * p.w; cv.height = c * p.h;
  for (let i = 0; i < p.w * p.h; i++) {
    const x = (i % p.w) * c, y = ((i / p.w) | 0) * c, on = st ? st[i] === 1 : !blank, s = c - Math.max(1, c * .09);
    g.fillStyle = on ? (st ? '#2347b5' : p.ink[i]) : blank ? '#ffffff38' : '#c9d3e2'; g.fillRect(x, y, s, s); if (!on) continue;
    g.fillStyle = '#ffffff40'; g.fillRect(x, y, s, s * .14); g.fillRect(x, y, s * .14, s); g.fillStyle = '#06103030'; g.fillRect(x, y + s * .86, s, s * .14); g.fillRect(x + s * .86, y, s * .14, s);
  }
};
