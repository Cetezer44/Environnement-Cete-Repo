/* Environnement Cete — fond animé (WebGL), sur le modèle d'iverson.inc :
   noir profond, grain argentique qui change à chaque image, poussières et rayures de pellicule,
   et de fines particules lumineuses (halo + scintillement) qui dérivent dans un champ de bruit.
   Les particules portent une très légère teinte violette / bleue (palette du Dashboard).
   Sans WebGL, le repli est le fond CSS du body ; si l'utilisateur demande moins d'animations, une seule image fixe. */
(() => {
'use strict';
const FPS = 30;              // cadence du grain et des particules
const BASE = [0.024, 0.024, 0.027];   // #060607
const GRAIN = 0.085;         // intensité du grain
const DUST = 0.55;           // intensité des poussières / rayures
const TINTS = [[0.80, 0.77, 1.0], [0.74, 0.84, 1.0], [0.92, 0.92, 1.0]]; // violet pâle, bleu glacier, blanc froid

// ---------- Fond : base, grain, poussières, vignette ----------
const VERT_Q = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
const FRAG_Q = `
precision mediump float;
varying vec2 v;
uniform vec2 u_res;
uniform float u_seed;     // change à chaque image : le grain « bout »
uniform vec2 u_dustOff;   // décalage de la planche de poussières (saute de temps en temps, comme un film)
uniform float u_light;    // 1 = panneau de la page de connexion (halo violet / bleu)
uniform float u_dpr;
uniform sampler2D u_dust;
uniform vec3 u_base;
uniform float u_grain, u_dustAmt;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec3 col = u_base;
  // Vignette très douce : les bords tombent un peu plus au noir.
  vec2 c = v - .5; col *= 1. - dot(c, c) * .55;
  if (u_light > 0.) {
    col += u_light * vec3(.30, .25, .62) * smoothstep(.95, .0, length((v - vec2(.5, 1.08)) * vec2(.9, 1.25)));
    col += u_light * vec3(.08, .14, .38) * smoothstep(.85, .0, length((v - vec2(.0, .05)) * vec2(1.2, 1.5)));
  }
  // Poussières : planche générée une fois, échantillonnée en pixels CSS pour garder la finesse des traits.
  vec2 dp = (gl_FragCoord.xy / u_dpr) / 512. + u_dustOff;
  col += texture2D(u_dust, dp).r * u_dustAmt * .16;
  // Grain : un tirage par pixel CSS et par image, centré, plus marqué dans les zones sombres.
  vec2 g = floor(gl_FragCoord.xy / max(1., u_dpr * .75));
  float n = hash(g + u_seed * 17.13) + hash(g * 1.37 - u_seed * 9.71) - 1.;
  col += n * u_grain * .5 + u_grain * .12;
  gl_FragColor = vec4(col, 1.);
}`;

// ---------- Particules : points additifs avec cœur, halo et scintillement ----------
const VERT_P = `
attribute vec2 a_pos; attribute vec4 a_data; // x: taille, y: éclat, z: phase, w: teinte
uniform float u_time, u_dpr; uniform vec2 u_res;
varying float v_a; varying float v_t;
void main(){
  gl_Position = vec4(a_pos * 2. - 1., 0., 1.);
  float flick = .55 + .45 * sin(u_time * (1.3 + a_data.z * 2.1) + a_data.z * 40.);
  flick *= .85 + .15 * sin(u_time * 13. + a_data.z * 91.);
  v_a = a_data.y * flick; v_t = a_data.w;
  gl_PointSize = a_data.x * u_dpr * 7.;
}`;
const FRAG_P = `
precision mediump float;
varying float v_a; varying float v_t;
uniform vec3 u_t0, u_t1, u_t2;
void main(){
  float d = length(gl_PointCoord - .5) * 2.;
  if (d > 1.) discard;
  float core = smoothstep(.22, .0, d);
  float halo = exp(-d * d * 7.) * .35;     // halo façon bloom
  vec3 tint = v_t < .34 ? u_t0 : v_t < .67 ? u_t1 : u_t2;
  gl_FragColor = vec4(tint, (core + halo) * v_a);
}`;

// Bruit de valeur 3D (champ de vitesse des particules), calculé côté CPU : quelques milliers de points seulement.
const P = new Uint8Array(512);
{ const b = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } for (let i = 0; i < 512; i++) P[i] = b[i & 255]; }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
const h3 = (x, y, z) => P[(P[(P[x & 255] + y) & 255] + z) & 255] / 255;
function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const u = fade(x - X), v = fade(y - Y), w = fade(z - Z);
  return lerp(
    lerp(lerp(h3(X, Y, Z), h3(X + 1, Y, Z), u), lerp(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v),
    lerp(lerp(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), lerp(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v), w);
}

// Planche de poussières : rayures fines (surtout horizontales), cheveux courbes et petits points, sur fond noir.
function dustTexture() {
  const S = 512, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  const r = Math.random;
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {           // rayures : longues, presque horizontales, très fines
    const x = r() * S, y = r() * S, len = 40 + r() * 160, a = (r() - .5) * .25;
    g.strokeStyle = `rgba(255,255,255,${.25 + r() * .5})`; g.lineWidth = .4 + r() * .5;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * len / 2, y + Math.sin(a) * len / 2 + (r() - .5) * 6, x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
  }
  for (let i = 0; i < 7; i++) {            // cheveux : courts et courbés
    const x = r() * S, y = r() * S, k = 10 + r() * 30;
    g.strokeStyle = `rgba(255,255,255,${.35 + r() * .4})`; g.lineWidth = .5 + r() * .5;
    g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + (r() - .5) * k * 2, y + (r() - .5) * k * 2, x + (r() - .5) * k * 2, y + (r() - .5) * k * 2, x + (r() - .5) * k * 2, y + (r() - .5) * k * 2); g.stroke();
  }
  for (let i = 0; i < 140; i++) {          // poussières : points de 0,5 à 1,5 px
    g.fillStyle = `rgba(255,255,255,${.2 + r() * .6})`;
    g.beginPath(); g.arc(r() * S, r() * S, .3 + r() * r() * 1.2, 0, 6.2832); g.fill();
  }
  return cv;
}

function mount(canvas, light = 0) {
  if (!canvas || canvas.dataset.bg) return;
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', premultipliedAlpha: false });
  if (!gl) return;
  const compile = (vsrc, fsrc) => {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const vs = sh(gl.VERTEX_SHADER, vsrc), fs = sh(gl.FRAGMENT_SHADER, fsrc);
    if (!vs || !fs) return null;
    const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    return gl.getProgramParameter(pr, gl.LINK_STATUS) ? pr : null;
  };
  const quad = compile(VERT_Q, FRAG_Q), dots = compile(VERT_P, FRAG_P);
  if (!quad || !dots) return;
  canvas.dataset.bg = 'on';
  const U = (pr, n) => gl.getUniformLocation(pr, n);

  // Triangle plein écran
  const qBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, qBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const qLoc = gl.getAttribLocation(quad, 'p');

  // Texture de poussières (répétée)
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dustTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  gl.useProgram(quad);
  gl.uniform1i(U(quad, 'u_dust'), 0);
  gl.uniform3fv(U(quad, 'u_base'), BASE);
  gl.uniform1f(U(quad, 'u_grain'), GRAIN);
  gl.uniform1f(U(quad, 'u_dustAmt'), DUST);
  gl.uniform1f(U(quad, 'u_light'), light);
  gl.useProgram(dots);
  gl.uniform3fv(U(dots, 'u_t0'), TINTS[0]); gl.uniform3fv(U(dots, 'u_t1'), TINTS[1]); gl.uniform3fv(U(dots, 'u_t2'), TINTS[2]);

  // Particules : nombre proportionnel à la surface (400 à 1 600)
  let N = 0, pos = null, data = null;
  const pBuf = gl.createBuffer(), dBuf = gl.createBuffer();
  const aPos = gl.getAttribLocation(dots, 'a_pos'), aData = gl.getAttribLocation(dots, 'a_data');
  function seed(w, h) {
    N = Math.round(Math.min(1600, Math.max(light ? 160 : 400, (w * h) / 1300)));
    pos = new Float32Array(N * 2); data = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      pos[i * 2] = Math.random(); pos[i * 2 + 1] = Math.random();
      const big = Math.random() < .06;
      data[i * 4] = big ? 1.6 + Math.random() * .9 : .55 + Math.random() * .7;     // taille (px CSS du cœur ≈ ×1,5)
      data[i * 4 + 1] = (big ? .55 : .18) + Math.random() * (big ? .4 : .35);       // éclat
      data[i * 4 + 2] = Math.random();                                               // phase de scintillement
      data[i * 4 + 3] = Math.random();                                               // teinte
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, dBuf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  }
  const SCALE = 2.2, SPEED = 0.06, VEL = 0.00045;  // échelle du champ, vitesse d'évolution, vitesse des particules
  function step(t, dt, aspect) {
    const k = VEL * dt * 60;
    for (let i = 0; i < N; i++) {
      let x = pos[i * 2], y = pos[i * 2 + 1];
      const ang = noise3(x * SCALE * aspect, y * SCALE, t * SPEED) * 12.566;
      x += Math.cos(ang) * k / aspect + k * .25 / aspect;   // légère dérive vers la droite, comme les rayures
      y += Math.sin(ang) * k;
      pos[i * 2] = x < -.02 ? 1.02 : x > 1.02 ? -.02 : x;
      pos[i * 2 + 1] = y < -.02 ? 1.02 : y > 1.02 ? -.02 : y;
    }
  }

  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let last = 0, prev = 0, wasConnected = false, dustOff = [0, 0], dustT = 0, size = '';
  const draw = (now) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4.5e6 / Math.max(1, canvas.clientWidth * canvas.clientHeight)));
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    const key = `${canvas.clientWidth}x${canvas.clientHeight}`;
    if (!pos || (size !== key && Math.abs(N - Math.min(1600, canvas.clientWidth * canvas.clientHeight / 1300)) > 200)) seed(canvas.clientWidth, canvas.clientHeight);
    size = key; canvas.dataset.size = key;
    const t = now / 1000, dt = prev ? Math.min(.1, t - prev) : 1 / FPS; prev = t;
    if (!still.matches) step(t, dt, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    // La planche de poussières saute de place toutes les 0,6 à 2 s (comme une pellicule qui défile).
    if (t > dustT) { dustOff = [Math.random(), Math.random()]; dustT = t + .6 + Math.random() * 1.4; }

    gl.disable(gl.BLEND);
    gl.useProgram(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, qBuf);
    gl.enableVertexAttribArray(qLoc); gl.vertexAttribPointer(qLoc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(U(quad, 'u_res'), w, h);
    gl.uniform1f(U(quad, 'u_seed'), still.matches ? 1 : (t * FPS) % 997);
    gl.uniform2f(U(quad, 'u_dustOff'), dustOff[0], dustOff[1]);
    gl.uniform1f(U(quad, 'u_dpr'), dpr);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(qLoc);

    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(dots);
    gl.uniform1f(U(dots, 'u_time'), t); gl.uniform1f(U(dots, 'u_dpr'), dpr); gl.uniform2f(U(dots, 'u_res'), w, h);
    gl.bindBuffer(gl.ARRAY_BUFFER, pBuf); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, dBuf);
    gl.enableVertexAttribArray(aData); gl.vertexAttribPointer(aData, 4, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, N);
    gl.disableVertexAttribArray(aPos); gl.disableVertexAttribArray(aData);
  };
  const tick = (now) => {
    if (canvas.isConnected) wasConnected = true;
    else if (wasConnected) return;                    // l'écran a changé : la boucle s'arrête d'elle-même
    requestAnimationFrame(tick);
    if (document.hidden || now - last < 1000 / FPS) return;
    if (still.matches && last && canvas.dataset.size === `${canvas.clientWidth}x${canvas.clientHeight}`) return;
    last = now; draw(now);
  };
  draw(performance.now());
  requestAnimationFrame(tick);
}

window.ceteBackground = mount;
mount(document.getElementById('bg'));
})();
