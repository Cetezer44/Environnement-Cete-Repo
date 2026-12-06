/* Environnement Cete — fond dégradé généré en code (WebGL).
   Le dégradé se déforme lentement en boucle (LOOP secondes) et porte un grain fin qui suit la déformation.
   Sans WebGL, ou si l'utilisateur demande moins d'animations, le repli est le dégradé CSS fixe du body. */
(() => {
'use strict';
const LOOP = 30;      // durée d'une boucle complète, en secondes
const FPS = 24;       // le mouvement est très lent : inutile de dessiner plus souvent
const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `
precision mediump float;
uniform vec2 u_res;
uniform float u_phase;   // 0 → 2π sur une boucle
uniform float u_light;
uniform float u_dpr;   // pixels physiques par pixel CSS (écrans Retina)   // 0 = fond sombre des écrans, 1 = version claire du panneau de connexion

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
float fbm(vec2 p){ return .6 * noise(p) + .3 * noise(p * 2.1 + 7.3) + .1 * noise(p * 4.3 + 2.9); }
float blob(vec2 uv, vec2 c, vec2 r){ vec2 d = (uv - c) / r; return 1. - smoothstep(.12, 1., dot(d, d)); }

void main(){
  vec2 uv = gl_FragCoord.xy / u_res; uv.y = 1. - uv.y;
  // Déformation : un champ de bruit parcouru en cercle, donc sans raccord visible en fin de boucle.
  vec2 orbit = vec2(cos(u_phase), sin(u_phase)) * .95;
  vec2 warp = vec2(fbm(uv * 1.1 + orbit), fbm(uv * 1.1 - orbit + 4.7)) - .5;
  vec2 q = uv + warp * .34;
  // Les masses dérivent aussi doucement sur une ellipse, pour un mouvement lisible à l'œil.
  vec2 drift = vec2(cos(u_phase), sin(u_phase));

  vec3 walnut = mix(vec3(.118, .090, .071), vec3(.200, .153, .118), u_light);
  vec3 taupe  = mix(vec3(.435, .365, .306), vec3(.675, .580, .502), u_light);
  vec3 forest = mix(vec3(.130, .165, .118), vec3(.200, .250, .180), u_light);
  vec3 night  = vec3(.039, .039, .043);

  vec3 col = mix(walnut, night, smoothstep(.15, 1.05, q.y) * .75);
  col = mix(col, taupe, blob(q, vec2(.50, -.12) + drift * vec2(.10, .05), vec2(.95, .62)) * .95);       // nappe claire en haut
  col = mix(col, taupe, blob(q, vec2(1.12, .62) + drift.yx * vec2(-.06, .10), vec2(.42, .70)) * .85);       // lueur du bord droit
  col = mix(col, forest, blob(q, vec2(.02, .10) + drift * vec2(.05, .08), vec2(.36, .50)) * .85);       // pointe de forest green
  col = mix(col, night, blob(q, vec2(.62, .68) - drift * vec2(.09, .06), vec2(.52, .60)) * .97);        // masse sombre centrale
  col = mix(col, night, blob(q, vec2(1.02, -.02), vec2(.26, .30)) * .9);       // angle haut droit

  // Grain : attaché au champ déformé, il glisse et se tord avec lui au lieu de scintiller.
  vec2 g = floor(gl_FragCoord.xy / u_dpr + warp * 90.);
  float grain = hash(g) + hash(g * 1.7 + 11.) - 1.;
  col += grain * (.030 + .050 * dot(col, vec3(.33)));
  gl_FragColor = vec4(col, 1.);
}`;

function mount(canvas, light = 0) {
  if (!canvas || canvas.dataset.bg) return;
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
  const vs = shader(gl.VERTEX_SHADER, VERT), fs = shader(gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram();
  if (!vs || !fs) return;
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(prog, 'u_res'), uPhase = gl.getUniformLocation(prog, 'u_phase'), uLight = gl.getUniformLocation(prog, 'u_light'), uDpr = gl.getUniformLocation(prog, 'u_dpr');
  canvas.dataset.bg = 'on';

  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let last = 0, wasConnected = false;
  const draw = (now) => {
    // Dessin à la résolution réelle de l'écran (×2 sur Retina, plafonné) : sinon le navigateur agrandit l'image et le fond paraît flou.
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4.5e6 / Math.max(1, canvas.clientWidth * canvas.clientHeight)));
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    canvas.dataset.size = `${canvas.clientWidth}x${canvas.clientHeight}`;
    gl.uniform2f(uRes, w, h);
    gl.uniform1f(uPhase, still.matches ? 0 : (now / 1000 % LOOP) / LOOP * 6.2831853);
    gl.uniform1f(uLight, light);
    gl.uniform1f(uDpr, w / Math.max(1, canvas.clientWidth));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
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
