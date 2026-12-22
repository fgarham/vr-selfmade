// Obstgarten: komplette Welt, alles im Code erzeugt (keine Bilddateien)
import * as THREE from './three.module.min.js';

export function rng(a){ return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const SUN = V(-.62, .50, -.60).normalize(); // tief stehende Nachmittagssonne, schräg von vorn
export const time = {value:0};

// ---------- Rauschen und Texturen ----------
const HN = new Float32Array(65536); { const r = rng(7); for (let i = 0; i < 65536; i++) HN[i] = r(); }
function vn(x, y, per){ // kachelbares Rauschen
  let xi = Math.floor(x), yi = Math.floor(y); const xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const h = (i, j) => { if (per) { i = ((i % per) + per) % per; j = ((j % per) + per) % per; } return HN[((i & 255) + ((j & 255) << 8)) & 65535]; };
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
}
function fbm(x, y, o = 4, per){ let s = 0, a = .5, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x + i * 17, y + i * 9, per); n += a; a *= .5; x *= 2; y *= 2; if (per) per *= 2; } return s / n; }
function canvas(w, h){ const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb = true, rx = 1, ry = 1){ const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
function pixels(w, h, f){ const [c, g] = canvas(w, h), im = g.createImageData(w, h); for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) { const p = f(x, y); im.data[k] = p[0]; im.data[k+1] = p[1]; im.data[k+2] = p[2]; im.data[k+3] = p[3] ?? 255; } g.putImageData(im, 0, 0); return c; }
function normalMap(w, h, f, s, rx, ry){ // Höhenfeld -> Normalen
  const H = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = f(x, y);
  return tex(pixels(w, h, (x, y) => { const dx = (H[y * w + (x + 1) % w] - H[y * w + (x + w - 1) % w]) * s, dy = (H[((y + 1) % h) * w + x] - H[((y + h - 1) % h) * w + x]) * s, l = Math.hypot(dx, dy, 1); return [(-dx / l * .5 + .5) * 255, (dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255]; }), false, rx, ry);
}
const barkH = (x, y) => { const w = fbm(x / 32, y / 64, 3, 8) * 1.6, r = Math.abs(Math.sin((x / 256 * 9 + w) * PI)); return Math.pow(r, .55) * .7 + fbm(x / 8, y / 21.333, 3, 24) * .35; };
function leafSpray(kind){ // ein Zweig voller Blätter
  const S = 512, [c, g] = canvas(S, S), r = rng(kind * 31 + 3);
  const leaf = (x, y, a, L, lum) => {
    const W = L * (kind === 1 ? .36 : .46); g.save(); g.translate(x, y); g.rotate(a);
    const hue = 78 + r() * 16 - (r() < .1 ? 20 : 0), G = g.createLinearGradient(0, 0, 0, -L), sat = 34 + r() * 12;
    G.addColorStop(0, `hsl(${hue},${sat}%,${lum * .72}%)`); G.addColorStop(1, `hsl(${hue - 5},${sat}%,${lum}%)`);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(W * .75, -L * .15, W * .62, -L * .72, 0, -L); g.bezierCurveTo(-W * .62, -L * .72, -W * .75, -L * .15, 0, 0); g.fillStyle = G; g.fill(); g.clip();
    g.fillStyle = `hsla(${hue},${sat}%,${lum * .55}%,.35)`; g.fillRect(0, -L, W, L); // eine Blatthälfte im Schatten
    g.strokeStyle = `hsla(${hue - 10},36%,${lum + 11}%,.6)`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L); g.stroke();
    g.lineWidth = .6; for (let i = 1; i < 7; i++) { const yy = -L * i / 7.5; g.beginPath(); g.moveTo(0, yy); g.quadraticCurveTo(W * .25, yy - L * .05, W * .5, yy - L * .14); g.moveTo(0, yy); g.quadraticCurveTo(-W * .25, yy - L * .05, -W * .5, yy - L * .14); g.stroke(); }
    g.restore();
  };
  g.strokeStyle = '#4b3a25'; g.lineCap = 'round';
  const tw = [[256, 505, 256, 120, 6]]; for (let i = 0; i < 6; i++) { const t = .2 + i * .13, s = i % 2 ? 1 : -1; tw.push([256, 505 - 385 * t, 256 + s * (150 - i * 12), 505 - 385 * t - 95 - r() * 40, 3.5]); }
  for (const [x0, y0, x1, y1, w] of tw) { g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  for (let pass = 0; pass < 3; pass++) for (const [x0, y0, x1, y1] of tw) { const n = x0 === x1 ? 15 : 10, base = Math.atan2(x1 - x0, -(y1 - y0)); for (let i = 0; i < n; i++) { const t = (i + r()) / n; leaf(lerp(x0, x1, t), lerp(y0, y1, t), base + (r() - .5) * 2.9, 42 + r() * 27, 23 + pass * 6 + r() * 8); } }
  // Farbe unter die durchsichtigen Ränder ziehen (keine dunklen Säume)
  const im = g.getImageData(0, 0, S, S), d = im.data; for (let k = 0; k < d.length; k += 4) if (d[k+3] < 40) { d[k] = 52; d[k+1] = 68; d[k+2] = 28; } g.putImageData(im, 0, 0);
  const t = new THREE.DataTexture(new Uint8Array(im.data.buffer.slice(0)), S, S); t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ---------- Gelände ----------
export function ground(x, z){ const d = Math.hypot(x, z); return (fbm(x / 9 + 40, z / 9 + 40, 3) - .5) * .5 * smooth(3, 16, d) + (fbm(x / 45 + 9, z / 45 + 9, 3) - .45) * 12 * smooth(28, 110, d) + smooth(70, 210, d) * 7; }

// ---------- Geometrie-Helfer ----------
class Geo { constructor(){ this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  v(p, n, u, v, c){ this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.c.push(...(c || [1, 1, 1])); return this.p.length / 3 - 1; }
  build(){ const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; }
  tube(pts, rad, seg){ // weiche Röhre entlang von Punkten
    let up = V(.3, .1, 1), base = [], len = 0;
    pts.forEach((p, k) => { const t = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]).normalize(), a = up.clone().sub(t.clone().multiplyScalar(up.dot(t))).normalize(), b = t.clone().cross(a); up = a; if (k) len += p.distanceTo(pts[k - 1]);
      base.push(this.p.length / 3); for (let s = 0; s <= seg; s++) { const w = s / seg * 2 * PI, n = a.clone().multiplyScalar(Math.cos(w)).addScaledVector(b, Math.sin(w)); this.v(p.clone().addScaledVector(n, rad[k]), n, s / seg * Math.max(1, Math.round(rad[0] * 14)), len * 1.1); } });
    for (let k = 0; k < pts.length - 1; k++) for (let s = 0; s < seg; s++) { const a = base[k] + s, b = base[k + 1] + s; this.i.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  card(p, dir, side, size, nrm, shade){ const up = dir.clone().multiplyScalar(size), s = side.clone().multiplyScalar(size / 2), o = this.p.length / 3; const c = [shade, shade, shade];
    this.v(p.clone().sub(s), nrm, 0, 0, c); this.v(p.clone().add(s), nrm, 1, 0, c); this.v(p.clone().add(s).add(up), nrm, 1, 1, c); this.v(p.clone().sub(s).add(up), nrm, 0, 1, c); this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
}
function randDir(r){ const z = r() * 2 - 1, a = r() * 2 * PI, q = Math.sqrt(1 - z * z); return V(q * Math.cos(a), z, q * Math.sin(a)); }

function makeTree(seed, cards){ const fern = cards < 700; // knorriger alter Obstbaum
  const r = rng(seed), wood = new Geo(), leaf = new Geo(), tips = [];
  const grow = (p, dir, L, rad, lvl) => {
    const n = lvl === 0 ? 7 : lvl === 1 ? 7 : 4, pts = [p.clone()], rs = [rad]; let d = dir.clone();
    for (let k = 1; k <= n; k++) { d.addScaledVector(randDir(r), lvl === 0 ? .13 : .24).add(V(0, lvl === 1 ? .035 : lvl > 1 ? -.03 : .03, 0)).normalize(); pts.push(pts[k - 1].clone().addScaledVector(d, L / n)); rs.push(lerp(rad, rad * (lvl === 0 ? .74 : .3), k / n)); }
    if (lvl === 0) { rs[0] *= 1.55; rs[1] *= 1.1; }
    if (!fern) wood.tube(pts, rs, [12, 8, 5, 3][lvl]); else if (lvl < 3) wood.tube(lvl === 2 ? [pts[0], pts[n]] : pts, lvl === 2 ? [rs[0], rs[n]] : rs, [7, 5, 3][lvl]);
    if (lvl === 0) { const m = 5; for (let i = 0; i < m; i++) { const a = i / m * 2 * PI + r() * .7, e = .42 + r() * .5; grow(pts[n - (i % 2)].clone(), V(Math.cos(a), e, Math.sin(a)).normalize(), 1.75 + r() * .8, rad * .6, 1); } grow(pts[n], V(r() * .3 - .15, 1, r() * .3 - .15).normalize(), 1.6, rad * .55, 1); return; }
    if (lvl < 3) { const m = lvl === 1 ? 8 : 4; for (let i = 0; i < m; i++) { const t = lerp(.28, 1, (i + r() * .6) / m), k = Math.min(n - 1, Math.floor(t * n)), q = pts[k].clone().lerp(pts[k + 1], t * n - k), nd = d.clone().multiplyScalar(.55).add(randDir(r)).add(V(0, .18, 0)).normalize(); grow(q, nd, L * (lvl === 1 ? .48 : .5) * (1.1 - t * .35), rs[k] * .5, lvl + 1); } }
    if (lvl >= 2) for (let k = 1; k <= n; k++) tips.push([pts[k], d.clone()]);
  };
  grow(V(0, -.12, 0), V(r() * .16 - .08, 1, r() * .16 - .08).normalize(), 1.55, .17, 0);
  const C = V(0, 2.95, 0), pickN = Math.min(cards, tips.length * 3);
  for (let i = 0; i < pickN; i++) { const [p, d] = tips[Math.floor(i / pickN * tips.length)], dir = d.clone().addScaledVector(randDir(r), .9).add(V(0, .12, 0)).normalize(), side = dir.clone().cross(randDir(r)).normalize();
    const o = p.clone().sub(C), k = clamp(o.length() / 2.5, 0, 1), nr = o.normalize().multiplyScalar(.75).add(V(0, .35, 0)).addScaledVector(randDir(r), .3).normalize(); leaf.card(p.clone().addScaledVector(dir, -.08), dir, side, (cards < 700 ? .74 : .5) * (.8 + r() * .45), nr, lerp(.62, 1.08, k * k) * (.88 + r() * .24) * lerp(.78, 1.24, smooth(.25, .75, vn(p.x * 1.5 + 50, p.z * 1.5 + p.y * 1.9 + 50)))); }
  return {wood:wood.build(), leaf:leaf.build(), tips:tips.map(t => t[0])};
}

// ---------- Früchte ----------
export const KINDS = {
  apfel:{name:'Apfel', r:.041, pts:10}, gruen:{name:'Grüner Apfel', r:.040, pts:10}, birne:{name:'Birne', r:.038, pts:15}, pflaume:{name:'Pflaume', r:.026, pts:20}, pfirsich:{name:'Pfirsich', r:.038, pts:15}, gold:{name:'Goldener Apfel', r:.045, pts:50}, faul:{name:'Faule Frucht', r:.039, pts:-20}
};
function fruitGeo(kind, N = 26, S = 28){
  const P = [];
  for (let i = 0; i <= N; i++) { const a = i / N * PI, s = Math.sin(a), c = -Math.cos(a); let x = s, y = c;
    if (kind === 'birne') { const t = (c + 1) / 2; x = s * lerp(1.04, .5, smooth(.35, .86, t)); y = c < 0 ? c * .95 : c * 1.75; }
    else if (kind === 'pflaume') { y = c * 1.22; } else { x = s * (1 + .05 * c); y = c * .92 - .36 * Math.exp(-x * x * 9) * (c > 0 ? 1 : -.45); }
    P.push(new THREE.Vector2(Math.max(x, .0001), y)); }
  const g = new THREE.LatheGeometry(P, S), p = g.attributes.position;
  if (kind !== 'birne') for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = kind === 'pfirsich' || kind === 'pflaume' ? 1 - .07 * Math.exp(-a * a * 26) : 1 + .022 * Math.cos(a * 5) * (.5 - y * .5); p.setX(i, x * k); p.setZ(i, z * k); }
  g.computeVertexNormals(); return g;
}
function fruitTex(kind){
  const W = 256, H = 256, [c, g] = [pixels(W, H, (x, y) => {
    const u = x / W, v = 1 - y / H, st = fbm(u * 64, v * 3, 3, 64), n = fbm(u * 6, v * 6, 4, 6), dots = Math.pow(vn(u * 48, v * 48, 48), 14); let a, b, t;
    if (kind === 'apfel') { a = [214, 170, 62]; b = [172, 20, 22]; t = clamp(.5 + (n - .42) * 2.6 + (st - .5) * 1.1 - Math.pow(Math.max(0, v - .8) * 4, 2), 0, 1); }
    else if (kind === 'gruen') { a = [166, 184, 58]; b = [116, 158, 38]; t = n; if (n > .62) { b = [196, 150, 62]; t = (n - .5) * 1.6; } }
    else if (kind === 'birne') { a = [204, 188, 74]; b = [158, 124, 48]; t = clamp((n - .45) * 2 + (st - .5) * .4, 0, .85); }
    else if (kind === 'pflaume') { a = [58, 34, 88]; b = [122, 122, 168]; t = clamp((n - .4) * 1.7, 0, .65); }
    else if (kind === 'pfirsich') { a = [240, 172, 84]; b = [204, 62, 48]; t = clamp((n - .4) * 2.7 + .1, 0, 1); }
    else if (kind === 'gold') { a = [255, 200, 70]; b = [255, 170, 30]; t = n; }
    else { a = [112, 78, 38]; b = [48, 32, 20]; t = clamp((n - .35) * 2.6, 0, 1); }
    const k = 1 + dots * .35 - (v > .93 ? (v - .93) * 6 : 0); return [0, 1, 2].map(i => clamp(lerp(a[i], b[i], t) * k, 0, 255));
  })]; return tex(c);
}
let FR = null;
export function fruitMesh(kind){ // Frucht mit Stiel (und Blatt)
  if (!FR) FR = {}; if (!FR[kind]) {
    const gold = kind === 'gold', rough = {apfel:.27, gruen:.27, birne:.45, pflaume:.42, pfirsich:.8, gold:.22, faul:.85}[kind];
    const m = new THREE.MeshStandardMaterial({map:fruitTex(kind), roughness:rough, metalness:gold ? .85 : 0, envMapIntensity:1.1}); if (gold) { m.emissive = new THREE.Color('#ffae20'); m.emissiveIntensity = .55; }
    FR[kind] = {g:fruitGeo(kind), m};
  }
  const G = new THREE.Group(), b = new THREE.Mesh(FR[kind].g, FR[kind].m); b.castShadow = false; G.add(b);
  if (!FR.stem) { const q = new Geo(); q.tube([V(0, .45, 0), V(.03, .85, 0), V(.12, 1.32, .03)], [.05, .04, .055], 5); FR.stem = q.build(); FR.stemM = new THREE.MeshStandardMaterial({color:'#5a4128', roughness:.9}); }
  const s = new THREE.Mesh(FR.stem, FR.stemM); s.position.y = kind === 'birne' ? 1.1 : kind === 'pflaume' ? .55 : 0; G.add(s); G.scale.setScalar(KINDS[kind].r); return G;
}
export function fruitParts(kind, far){ fruitMesh(kind); const f = FR[kind]; const k = far ? 'lo' : 'mid'; f[k] ||= far ? fruitGeo(kind, 5, 7) : fruitGeo(kind, 9, 10); return {g:f[k], m:f.m}; }

// ---------- Wind im Vertexshader ----------
function windy(mat, amp, leafy){
  mat.onBeforeCompile = sh => { sh.uniforms.uT = time; sh.uniforms.uSun = {value:SUN};
    sh.vertexShader = 'uniform float uT;varying vec3 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wq=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      wq=instanceMatrix*wq;
      #endif
      wq=modelMatrix*wq; vW=wq.xyz;
      float gst=.55+.45*sin(uT*.45+wq.x*.13+wq.z*.09);
      float fl=${leafy ? '(.35+uv.y)' : 'uv.y*uv.y'};
      vec3 wo=vec3(sin(uT*1.7+wq.x*1.3+wq.z*.7),.35*sin(uT*2.3+wq.z*2.1),cos(uT*1.4+wq.z*1.1))*${amp.toFixed(3)}*gst*fl;
      wo+=vec3(sin(uT*6.1+wq.x*9.+wq.y*7.),sin(uT*7.3+wq.z*8.),0.)*${(amp * .22).toFixed(4)}*gst*fl;
      transformed+=wo;`);
    sh.fragmentShader = 'uniform vec3 uSun;varying vec3 vW;\n' + sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
      .replace('#include <opaque_fragment>', `vec3 vd=normalize(vW-cameraPosition);${leafy ? 'if(abs(dot(normalize(cross(dFdx(vW),dFdy(vW))),vd))<.13)discard;' : ''}float tr=pow(clamp(dot(vd,uSun)*.5+.5,0.,1.),${leafy ? '5.' : '4.'});
      outgoingLight+=diffuseColor.rgb*vec3(1.5,1.2,.4)*tr*${leafy ? '.95*min(vColor.g*vColor.g,1.5)' : '.5'};
      #include <opaque_fragment>`); };
  return mat;
}

// ---------- Himmel ----------
const SKY = `varying vec3 vD;uniform vec3 uSun;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}
void main(){vec3 d=normalize(vD);float y=max(d.y,0.),s=max(dot(d,uSun),0.);
 vec3 c=mix(vec3(1.05,.86,.62),vec3(.42,.64,.92),smoothstep(0.,.26,y));c=mix(c,vec3(.13,.31,.68),smoothstep(.16,.95,y));
 c+=vec3(1.,.62,.28)*pow(s,7.)*.5+vec3(1.,.8,.5)*pow(s,60.)*1.1;
 vec2 q=d.xz/(d.y+.16)*1.05;float w=fb(q*.9+vec2(3.,1.)),k=smoothstep(.47,.8,fb(q*1.5+w*1.3)),k2=smoothstep(.47,.8,fb((q+uSun.xz*.10)*1.5+w*1.3));
 vec3 cl=mix(vec3(1.35,1.22,1.05),vec3(.62,.66,.78),clamp(k2*1.05,0.,1.))+vec3(1.,.7,.4)*pow(s,8.)*.7;
 float ci=smoothstep(.45,.95,fb(vec2(q.x*.55+q.y*.2,q.y*2.6)+7.))*.35;
 c=mix(c,vec3(1.2,1.1,1.),ci*smoothstep(.05,.3,y));c=mix(c,cl,k*smoothstep(.015,.2,d.y)*.92);
 c+=vec3(30.,24.,15.)*smoothstep(.99955,.9998,dot(d,uSun))*(1.-k);
 if(d.y<0.)c=mix(vec3(.75,.68,.5),vec3(.20,.24,.10),smoothstep(0.,-.18,d.y));gl_FragColor=vec4(c,1.);}`;

export async function buildWorld(renderer, progress){
  const scene = new THREE.Scene(), tick = async (p, t) => { progress?.(p, t); await new Promise(r => setTimeout(r, 0)); };
  await tick(.03, 'Himmel');
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), new THREE.ShaderMaterial({side:THREE.BackSide, depthWrite:false, uniforms:{uSun:{value:SUN}}, vertexShader:'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader:SKY}));
  const ss = new THREE.Scene(); ss.add(sky); const crt = new THREE.WebGLCubeRenderTarget(1024, {type:THREE.HalfFloatType, generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter}), cc = new THREE.CubeCamera(.1, 100, crt); cc.update(renderer, ss);
  scene.background = crt.texture; const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromCubemap(crt.texture).texture; scene.environmentIntensity = .62;
  scene.fog = new THREE.FogExp2(new THREE.Color(.86, .76, .58), .0125);
  const sun = new THREE.DirectionalLight(new THREE.Color(1, .80, .54), 4.6); sun.position.copy(SUN).multiplyScalar(40); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {left:-13, right:13, top:13, bottom:-13, near:5, far:80}); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; sun.shadow.radius = 2.5; scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(new THREE.Color(.62, .76, 1), new THREE.Color(.42, .42, .2), 2.1));

  await tick(.12, 'Wiese');
  // Boden
  const gt = tex(pixels(512, 512, (x, y) => { const n = fbm(x / 32, y / 32, 5, 16), f = fbm(x / 5.12, y / 2.56, 2, 100), e = smooth(.58, .72, fbm(x / 64 + 5, y / 64, 4, 8)); const a = [lerp(48, 104, f * .6 + n * .5), lerp(68, 122, f * .6 + n * .5), lerp(20, 42, f)]; return a.map((v, i) => lerp(v, [104, 82, 50][i] * (.6 + f * .6), e * .55)); }), true, 90, 90); gt.anisotropy = 8;
  const g0 = new THREE.PlaneGeometry(440, 440, 150, 150).rotateX(-PI / 2), gp = g0.attributes.position, col = [];
  for (let i = 0; i < gp.count; i++) { let x = gp.getX(i), z = gp.getZ(i); const k = Math.pow(Math.max(Math.abs(x), Math.abs(z)) / 220, 1.1) * .96 + .04; x *= k; z *= k; gp.setXYZ(i, x, ground(x, z), z); const m = fbm(x / 14 + 3, z / 14, 3), d = Math.hypot(x, z), mead = smooth(35, 90, d); col.push(lerp(.75 + m * .55, 1.35 + m * .5, mead), lerp(.8 + m * .45, 1.25 + m * .35, mead), lerp(.7 + m * .4, .85, mead)); g0.attributes.uv.setXY(i, x / 440, z / 440); }
  g0.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g0.computeVertexNormals();
  const gm = new THREE.Mesh(g0, new THREE.MeshLambertMaterial({map:gt, vertexColors:true})); gm.receiveShadow = true; scene.add(gm);
  // Gras
  const R = rng(5), blade = new Geo(), UP = V(0, 1, 0);
  for (let b = 0; b < 9; b++) { const a = R() * 2 * PI, o = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(R() * .055), h = .6 + R() * .5, w = .0042, s = V(Math.cos(a + 1.3), 0, Math.sin(a + 1.3)), ln = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(.12 + R() * .32), k = blade.p.length / 3, n = UP.clone().addScaledVector(ln, .7).normalize();
    [[0, 1], [.5, .8], [1, 0]].forEach(([t, ww]) => { const p = o.clone().addScaledVector(ln, t * t * h).add(V(0, t * h, 0)), c = [lerp(.38, 1.15, t), lerp(.45, 1.08, t), lerp(.35, .7, t)]; if (ww) { blade.v(p.clone().addScaledVector(s, -w * ww), n, 0, t, c); blade.v(p.clone().addScaledVector(s, w * ww), n, 1, t, c); } else blade.v(p, n, .5, 1, c); });
    blade.i.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 2, k + 3, k + 4); }
  const NG = 9800, grass = new THREE.InstancedMesh(blade.build(), windy(new THREE.MeshLambertMaterial({vertexColors:true, side:THREE.DoubleSide}), .16, false), NG), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), CO = new THREE.Color();
  for (let i = 0; i < NG; i++) { const d = .25 + Math.pow(R(), .72) * 17, a = R() * 2 * PI, x = Math.cos(a) * d, z = Math.sin(a) * d, lush = fbm(x / 2.2 + 9, z / 2.2, 3), h = (.07 + lush * .2) * (.7 + R() * .6) * (d < 1.2 ? .6 : 1); Q.setFromAxisAngle(UP, R() * 6.3); M4.compose(V(x, ground(x, z) - .01, z), Q, V(1.15 + d * .06, h, 1.15 + d * .06)); grass.setMatrixAt(i, M4); const y = R(); CO.setRGB(lerp(.17, .34, y * .6 + lush * .4), lerp(.24, .33, lush), lerp(.05, .09, y)); grass.setColorAt(i, CO); }
  grass.receiveShadow = true; grass.frustumCulled = false; scene.add(grass);
  // Blumen: Gänseblümchen, Löwenzahn, Mohn
  const petal = (c0, c1, n) => { const [c, g] = canvas(64, 64); g.translate(32, 32); g.fillStyle = c0; for (let i = 0; i < n; i++) { g.rotate(2 * PI / n); g.beginPath(); g.ellipse(0, -18, n > 8 ? 4.4 : 13, 13, 0, 0, 7); g.fill(); } g.fillStyle = c1; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); return tex(c); };
  for (const [c0, c1, n, N, s] of [['#fffdf4', '#f2b81c', 14, 330, .036], ['#ffcf1f', '#f0a800', 22, 170, .04], ['#e2381c', '#22160f', 4, 60, .07]]) { const g = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2 + .35), im = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({map:petal(c0, c1, n), alphaTest:.5, side:THREE.DoubleSide}), N);
    for (let i = 0; i < N; i++) { const d = .8 + Math.pow(R(), .7) * 13, a = Math.floor(R() * 14) / 14 * 6.3 + (R() - .5) * .8, x = Math.cos(a) * d, z = Math.sin(a) * d; Q.setFromAxisAngle(UP, R() * 6.3); M4.compose(V(x, ground(x, z) + .11 + R() * .12, z), Q, V(s, s, s)); im.setMatrixAt(i, M4); } im.receiveShadow = true; im.frustumCulled = false; scene.add(im); }

  await tick(.32, 'Bäume');
  const barkM = new THREE.MeshStandardMaterial({map:tex(pixels(256, 256, (x, y) => { const h = barkH(x, y), m = smooth(.55, .75, fbm(x / 32 + 3, y / 32, 4, 8)); return [lerp(44, 142, h), lerp(33, 120, h), lerp(24, 98, h)].map((v, i) => lerp(v, [104, 118, 62][i] * (.5 + h * .6), m * .5)); })), normalMap:normalMap(256, 256, barkH, 3.2), roughness:.95, envMapIntensity:.6});
  const leafM = [0, 1].map(k => windy(new THREE.MeshLambertMaterial({map:leafSpray(k), vertexColors:true, alphaTest:.42, side:THREE.DoubleSide, alphaToCoverage:true}), .045, true));
  // Reihen mit Obstbäumen; die vordersten stehen rund um den Spieler, ihre Kronen reichen über ihn
  const near = [[-2.7, -2.5], [2.9, -2.3], [2.8, 2.7], [-2.9, 2.6], [-4.9, -9.2], [-6.6, -5.8], [6.4, -6.2], [7.2, .5], [-7.3, -.4]], far = [];
  for (let i = -7; i <= 7; i++) for (let j = -9; j <= 6; j++) { const x = i * 5.6 + (R() - .5) * .9 + (j % 2) * .6, z = j * 5.8 + (R() - .5) * .9; if (Math.hypot(x, z) < 9.6 || Math.hypot(x, z) > 48 || (Math.abs(x) < 4.4 && z < -9)) continue; far.push([x, z]); } // Mittelgang bleibt frei: Blick ins Tal
  const place = (list, vs, sc) => { const by = vs.map(() => []); list.forEach((p, i) => by[i % vs.length].push(p)); const out = [];
    vs.forEach((t, k) => { const n = by[k].length; if (!n) return; const a = new THREE.InstancedMesh(t.wood, barkM, n), b = new THREE.InstancedMesh(t.leaf, leafM[k % 2], n); by[k].forEach(([x, z], i) => { const s = sc * (.92 + R() * .2), y = ground(x, z); Q.setFromAxisAngle(UP, R() * 6.3); M4.compose(V(x, y, z), Q, V(s, s, s)); a.setMatrixAt(i, M4); b.setMatrixAt(i, M4); out.push({m:M4.clone(), t, k}); const w = .9 + R() * .22; b.setColorAt(i, CO.setRGB(w * 1.02, w, w * .9)); }); for (const m of [a, b]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); } }); return out; };
  const nv = [11, 23, 37].map(s => makeTree(s, 1500)); await tick(.52, 'Bäume'); const fv = [53, 61, 71].map(s => makeTree(s, 430));
  // Laub direkt vor dem Gesicht entfernen (alles unter 2,15 m in 1,3 m Umkreis)
  const nearT = place(near, nv, 1); { const p = V(); for (const c of scene.children) if (c.isInstancedMesh && nv.some(t => t.leaf === c.geometry)) c.userData.near = 1; }
  for (const m of [...leafM]) { const f = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { f(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(length(vW.xz)<1.95&&vW.y<2.3)discard;'); }; }
  const farT = place(far, fv, 1.02);
  await tick(.7, 'Früchte');
  // Reife Früchte an den Bäumen und im Gras
  const kinds = ['apfel', 'birne', 'gruen', 'pflaume', 'pfirsich'], bag = {}; const put = (k, x, y, z, s = 1) => (bag[k] ||= []).push([x, y, z, s]);
  nearT.forEach((o, i) => { const k = ['apfel', 'pfirsich', 'gruen', 'apfel', 'birne', 'pflaume', 'apfel', 'gruen', 'apfel'][i % 9]; for (let j = 0; j < 150; j++) { const p = o.t.tips[Math.floor(R() * o.t.tips.length)].clone().applyMatrix4(o.m); if (Math.hypot(p.x, p.z) < 1 && p.y < 2.5) continue; put(k, p.x, p.y - .09, p.z); } for (let j = 0; j < 9; j++) { const a = R() * 6.3, d = .5 + R() * 1.7, x = o.m.elements[12] + Math.cos(a) * d, z = o.m.elements[14] + Math.sin(a) * d; if (Math.hypot(x, z) > .8) put(k, x, ground(x, z) + .035, z); } });
  farT.forEach((o, i) => { const k = kinds[i % 3]; if (Math.hypot(o.m.elements[12], o.m.elements[14]) < 26) for (let j = 0; j < 26; j++) { const p = o.t.tips[Math.floor(R() * o.t.tips.length)].clone().applyMatrix4(o.m); put(k + '~', p.x, p.y - .1, p.z, 1.25); } });
  for (const k in bag) { const kk = k.replace('~', ''), f = fruitParts(kk, kk !== k), im = new THREE.InstancedMesh(f.g, f.m, bag[k].length); bag[k].forEach(([x, y, z, s], i) => { Q.setFromEuler(new THREE.Euler((R() - .5) * .6, R() * 6, (R() - .5) * .6)); const q = KINDS[kk].r * s; M4.compose(V(x, y, z), Q, V(q, q, q)); im.setMatrixAt(i, M4); }); im.receiveShadow = true; im.frustumCulled = false; scene.add(im); }

  // Zweige mit den Fangfrüchten direkt über dem Spieler
  const slots = [], bw = new Geo(), bl = new Geo(), arc = [];
  const spray = (q, d, sz, sh) => { d = d.clone().normalize(); bl.card(q, d, d.clone().cross(randDir(R)).normalize(), sz, V((R() - .5) * .9, .5, (R() - .5) * .9).normalize(), sh); };
  const bough = (pts, r0, r1) => { const c = new THREE.CatmullRomCurve3(pts), P = c.getPoints(14).map((p, k) => k ? p.addScaledVector(randDir(R), .025) : p); bw.tube(P, P.map((_, k) => lerp(r0, r1, k / 14)), r0 > .04 ? 8 : 5); return P; };
  near.slice(0, 4).forEach(([x, z], t) => { const L = Math.hypot(x, z), sx = -z / L, sz = x / L, w = t % 2 ? .34 : -.3;
    const P = bough([V(x, 1.25, z), V(x * .86 + sx * w * .5, 2.5, z * .86 + sz * w * .5), V(x * .5 + sx * w, 3.22, z * .5 + sz * w), V(x * .16 + sx * w * .8, 3.42, z * .16 + sz * w * .8), V(-x * .13 + sx * w * .3, 3.3, -z * .13 + sz * w * .3)], .095, .014); arc.push(...P.slice(5));
    for (let k = 5; k < 15; k++) for (const s of [-1, 1]) { const o = P[k], q = V(sx * s, .05 + R() * .3, sz * s).addScaledVector(randDir(R), .55).normalize(), l = .45 + R() * .5, e = o.clone().addScaledVector(q, l).add(V(0, .06, 0)); arc.push(...bough([o, o.clone().lerp(e, .5).add(V(0, .07, 0)), e], .016, .004).filter((_, i) => i % 3 === 0));
      for (let c = 0; c < 8; c++) { const p = o.clone().lerp(e, .15 + c / 8); if (p.y < 2.85) p.y = 2.85 + R() * .2; spray(p, q.clone().addScaledVector(randDir(R), 1.1).add(V(0, .15, 0)), .3 + R() * .2, .75 + R() * .45); } } });
  for (let i = 0; i < 22; i++) { const a = (i / 22) * 2 * PI + (R() - .5) * .14, r = .46 + R() * .15, y = 2.62 + R() * .3, p = V(Math.sin(a) * r, y, -Math.cos(a) * r); slots.push({p, a, kind:null});
    let e = arc[0], b = 9; for (const q of arc) { const d = q.distanceTo(p) + (q.y < p.y + .2 ? 3 : 0); if (d < b) { b = d; e = q; } }
    const top = p.clone().add(V(0, .055, 0)); bough([e.clone(), e.clone().lerp(top, .5).add(V((R() - .5) * .08, .08, (R() - .5) * .08)), top], .0075, .0028);
    for (let c = 0; c < 6; c++) spray(e.clone().lerp(top, .25 + c / 6 * .7), randDir(R).add(V(0, .1, 0)), .2 + R() * .1, .85 + R() * .3); }
  { const a = new THREE.Mesh(bw.build(), barkM), b = new THREE.Mesh(bl.build(), leafM[0]); a.castShadow = b.castShadow = a.receiveShadow = b.receiveShadow = true; a.frustumCulled = b.frustumCulled = false; scene.add(a, b); }

  await tick(.82, 'Landschaft');
  // Holz, Korb, Kisten, Leiter, Zaun
  const woodC = (w, h, planks, tone = 1) => pixels(w, h, (x, y) => { const p = Math.floor(y / h * planks), f = (y / h * planks) % 1, n = fbm(x / 60 + p * 7, y / 5 + p * 13, 4), l = (.72 + n * .55 + (HN[p * 31] - .5) * .16) * (f < .03 || f > .97 ? .35 : 1) * tone; return [158 * l, 112 * l, 68 * l]; });
  const wood = new THREE.MeshStandardMaterial({map:tex(woodC(256, 256, 1)), roughness:.82}), old = new THREE.MeshStandardMaterial({map:tex(woodC(256, 256, 1, .82)), color:'#c9c2b4', roughness:.95});
  const box = (w, h, d, m, x, y, z, ry = 0, rx = 0, P = scene) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.set(rx, ry, 0); b.castShadow = b.receiveShadow = true; P.add(b); return b; };
  const wick = (x, y) => { const u = x / 256 * 32, v = y / 128 * 16, o = (Math.floor(v) & 1) ? .5 : 0; return Math.abs(Math.sin((u * .5 + o) * PI)) * .6 + Math.abs(Math.sin(v * PI)) * .55; };
  const wicker = new THREE.MeshStandardMaterial({map:tex(pixels(256, 128, (x, y) => { const h = clamp(wick(x, y), .12, 1); return [196 * h, 142 * h, 82 * h]; }), true, 3, 2), normalMap:normalMap(256, 128, wick, 2.4, 3, 2), roughness:.8, side:THREE.DoubleSide});
  const basket = (r, h) => { const G = new THREE.Group(), pr = [[.001, .01], [r * .72, .01], [r * .8, .03], [r * .95, h * .6], [r, h]].map(p => new THREE.Vector2(...p)), b = new THREE.Mesh(new THREE.LatheGeometry(pr, 36), wicker), t = new THREE.Mesh(new THREE.TorusGeometry(r, r * .065, 8, 40).rotateX(PI / 2), wicker); t.position.y = h; G.add(b, t); G.traverse(o => { o.castShadow = o.receiveShadow = true; }); return G; };
  const bk = basket(.27, .27); bk.position.set(.62, .01, -.95); scene.add(bk);
  const crate = (x, z, ry, k) => { const G = new THREE.Group(); G.position.set(x, ground(x, z), z); G.rotation.y = ry; for (const s of [-1, 1]) { for (const y of [.05, .15, .25]) box(.62, .075, .014, wood, 0, y, s * .2, 0, 0, G); for (const y of [.05, .15, .25]) box(.014, .075, .4, wood, s * .31, y, 0, 0, 0, G); for (const q of [-1, 1]) box(.03, .3, .03, wood, s * .29, .15, q * .18, 0, 0, G); } box(.6, .012, .39, wood, 0, .02, 0, 0, 0, G); const f = fruitParts(k), im = new THREE.InstancedMesh(f.g, f.m, 70); for (let i = 0; i < 70; i++) { const q = KINDS[k].r; Q.setFromEuler(new THREE.Euler(R() * 6, R() * 6, R())); M4.compose(V((i % 7 - 3) * .082 + (R() - .5) * .02, .1 + Math.floor(i / 35) * .07 + R() * .1, (Math.floor(i / 7) % 5 - 2) * .075), Q, V(q, q, q)); im.setMatrixAt(i, M4); } im.receiveShadow = true; G.add(im); scene.add(G); };
  crate(-1.35, -2.55, .35, 'apfel'); crate(-1.95, -3.05, -.3, 'birne'); crate(2.0, -3.1, -.5, 'gruen');
  { const G = new THREE.Group(); for (const s of [-1, 1]) box(.05, 3.1, .035, wood, s * .22, 1.5, 0, 0, 0, G); for (let i = 0; i < 9; i++) box(.46, .035, .035, wood, 0, .3 + i * .32, 0, 0, 0, G); G.position.set(2.15, -.02, -1.75 - .25); G.rotation.set(-.24, -.95, 0, 'YXZ'); scene.add(G); }
  for (let i = -14; i <= 14; i++) for (const s of [-1, 1]) { const x = i * 2.6, z = -36 * (s < 0 ? 1 : -.92); if (s < 0 && Math.abs(x) < 1.4) continue; const y = ground(x, z); box(.13, 1.25, .13, old, x, y + .55, z); for (const h of [.45, .85]) { const y2 = ground(x + 2.6, z), b = box(2.65, .1, .04, old, x + 1.3, (y + y2) / 2 + h, z); b.rotation.z = Math.atan2(y2 - y, 2.6); } }
  // Bauernhaus und Zypressen am Hang
  { const G = new THREE.Group(), x = 1.5, z = -58; G.position.set(x, ground(x, z) - .4, z); G.rotation.y = -.3; const wall = new THREE.MeshStandardMaterial({map:tex(pixels(128, 128, (x, y) => { const n = fbm(x / 16, y / 16, 4, 8); return [226 * (.8 + n * .3), 206 * (.8 + n * .3), 172 * (.8 + n * .3)]; })), roughness:1}), roof = new THREE.MeshStandardMaterial({map:tex(pixels(128, 128, (x, y) => { const k = .65 + .35 * Math.abs(Math.sin(x / 128 * 16 * PI)) * (.6 + .4 * ((y / 8) % 1)) + (vn(x / 8, y / 8, 16) - .5) * .3; return [176 * k, 84 * k, 54 * k]; }), true, 2, 1), roughness:.95}), dark = new THREE.MeshStandardMaterial({color:'#26313a', roughness:.25});
    box(12, 5, 7, wall, 0, 2.5, 0, 0, 0, G); box(5, 3.4, 6, wall, -8, 1.7, .4, 0, 0, G); for (const s of [-1, 1]) { const b = box(12.8, .2, 5, roof, 0, 6.05, s * 2.05, 0, s * .56, G), c = box(5.6, .2, 4.1, roof, -8, 4.35, .4 + s * 1.7, 0, s * .54, G); } const gb = new THREE.Shape([[-3.5, 0], [3.5, 0], [0, 2.35]].map(p => new THREE.Vector2(...p))); for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.ShapeGeometry(gb), new THREE.MeshStandardMaterial({color:'#dcc8a4', side:THREE.DoubleSide})); m.position.set(s * 6, 5, 0); m.rotation.y = PI / 2; G.add(m); } for (const wx of [-4, -1.4, 1.4, 4]) for (const y of [1.6, 3.8]) { box(.9, 1.2, .1, dark, wx, y, 3.52, 0, 0, G); for (const s of [-1, 1]) box(.38, 1.25, .08, new THREE.MeshStandardMaterial({color:'#4d6b4a'}), wx + s * .68, y, 3.55, 0, 0, G); } box(.9, 1.8, .9, wall, 3, 7.4, -.6, 0, 0, G); scene.add(G); }
  { const g = new THREE.ConeGeometry(1, 7, 9, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + (HN[i * 7] - .5) * .35; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); const im = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({color:'#2f4424'}), 60); for (let i = 0; i < 60; i++) { const a = R() * 6.3, d = 62 + R() * 90, x = i < 8 ? 6 + i * 3.2 : Math.cos(a) * d, z = i < 8 ? -70 - i * .8 : Math.sin(a) * d, s = .7 + R() * .8; M4.compose(V(x, ground(x, z) + 3 * s, z), Q.identity(), V(s * (i < 8 ? .8 : 2.2), s, s * (i < 8 ? .8 : 2.2))); im.setMatrixAt(i, M4); } scene.add(im); }
  // Berge im Dunst
  for (const [d, h, c, s] of [[150, 24, '#a8b096', 2], [190, 40, '#b4bcc0', 5], [235, 62, '#c6ccd8', 11]]) { const g = new Geo(), n = 160, cl = new THREE.Color(c); for (let i = 0; i <= n; i++) { const a = i / n * 2 * PI, y = 5 + h * Math.pow(fbm(i / n * 16 + s * 9, s, 5, 16), 1.25) * 1.5, q = V(Math.cos(a) * d, 0, Math.sin(a) * d); g.v(V(q.x, -12, q.z), UP, 0, 0); g.v(V(q.x, y, q.z), UP, 0, 1); if (i < n) g.i.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); } const m = new THREE.Mesh(g.build(), new THREE.ShaderMaterial({side:THREE.DoubleSide, uniforms:{c:{value:cl}}, vertexShader:'varying float vY;void main(){vY=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader:'varying float vY;uniform vec3 c;void main(){gl_FragColor=vec4(mix(vec3(.93,.80,.62),c*1.05,smoothstep(-2.,34.,vY)),1.);}'})); m.frustumCulled = false; scene.add(m); }

  await tick(.92, 'Leben');
  // Lichtstrahlen durch das Laub
  { const [c, g] = canvas(64, 256), G = g.createLinearGradient(0, 0, 64, 0); G.addColorStop(0, 'rgba(255,255,255,0)'); G.addColorStop(.5, 'rgba(255,255,255,1)'); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; g.fillRect(0, 0, 64, 256); const im = g.getImageData(0, 0, 64, 256); for (let y = 0; y < 256; y++) for (let x = 0; x < 64; x++) im.data[(y * 64 + x) * 4 + 3] *= Math.pow(Math.sin(y / 255 * PI), 1.2); g.putImageData(im, 0, 0); const t = tex(c);
    for (let i = 0; i < 11; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.18 + R() * .5, 6.5), new THREE.MeshBasicMaterial({map:t, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, color:new THREE.Color(1, .78, .45), opacity:.05 + R() * .055, side:THREE.DoubleSide, fog:false})); const a = -.6 + (R() - .5) * 2.6, d = 2.2 + R() * 3.4; m.position.set(Math.sin(a) * d, 1.7, -Math.cos(a) * d); const y = SUN.clone(), zc = V(0, 1.6, 0).sub(m.position), x = y.clone().cross(zc).normalize(), z = x.clone().cross(y); m.setRotationFromMatrix(new THREE.Matrix4().makeBasis(x, y, z)); m.userData.o = m.material.opacity; m.userData.f = R() * 6; scene.add(m); (scene.userData.rays ||= []).push(m); } }
  // Pollen im Gegenlicht
  { const n = 420, p = [], s = []; for (let i = 0; i < n; i++) { p.push((R() - .5) * 12, R() * 3.6, (R() - .5) * 12); s.push(R()); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('s', new THREE.Float32BufferAttribute(s, 1)); const m = new THREE.Points(g, new THREE.ShaderMaterial({transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, uniforms:{uT:time, uSun:{value:SUN}, uP:{value:900}}, vertexShader:'attribute float s;uniform float uT,uP;uniform vec3 uSun;varying float a;void main(){vec3 p=position;p.x+=sin(uT*.21+s*40.)*.5;p.y=mod(p.y+uT*.035*(s-.35)+sin(uT*.4+s*30.)*.12,3.6);p.z+=cos(uT*.17+s*50.)*.5;vec4 v=modelViewMatrix*vec4(p,1.);vec3 d=normalize((modelMatrix*vec4(p,1.)).xyz-cameraPosition);a=.10+.9*pow(max(dot(d,uSun),0.),3.);a*=smoothstep(.25,.7,-v.z)*(.6+.4*sin(uT*2.+s*90.));gl_PointSize=clamp(uP*(.004+.005*s)/-v.z,1.,14.);gl_Position=projectionMatrix*v;}', fragmentShader:'varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.,.86,.55)*1.4,a*smoothstep(.5,.05,d));}'})); m.frustumCulled = false; scene.add(m); }
  // Schmetterlinge und Vögel
  const flies = []; { const wing = (c1, c2) => { const [c, g] = canvas(64, 64); g.fillStyle = c1; g.beginPath(); g.moveTo(2, 34); g.bezierCurveTo(10, -6, 66, -4, 60, 22); g.bezierCurveTo(58, 34, 40, 34, 30, 35); g.bezierCurveTo(56, 40, 50, 66, 30, 60); g.bezierCurveTo(16, 56, 6, 44, 2, 34); g.fill(); g.strokeStyle = c2; g.lineWidth = 5; g.stroke(); g.fillStyle = c2; g.beginPath(); g.arc(44, 17, 5, 0, 7); g.arc(34, 50, 4, 0, 7); g.fill(); return tex(c); };
    for (let i = 0; i < 7; i++) { const G = new THREE.Group(), m = new THREE.MeshLambertMaterial({map:wing(['#ff9a2e', '#fff6d8', '#7fb7ff'][i % 3], ['#3a2010', '#6a5a30', '#1c2c55'][i % 3]), alphaTest:.5, side:THREE.DoubleSide}), W = [1, -1].map(s => { const g = new THREE.PlaneGeometry(.045, .045).translate(.0225, 0, 0).rotateX(-PI / 2), w = new THREE.Mesh(g, m), h = new THREE.Group(); if (s < 0) h.scale.x = -1; h.add(w); G.add(h); return w; }); scene.add(G); flies.push({G, W, s:R() * 100, r:1.4 + R() * 3, h:.5 + R() * 1.1}); } }
  const birds = []; { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -.12, 0, 0, .16, .6, 0, .06, 0, 0, -.12, -.6, 0, .06, 0, 0, .16], 3)); g.computeVertexNormals(); for (let i = 0; i < 8; i++) { const b = new THREE.Mesh(g.clone(), new THREE.MeshBasicMaterial({color:'#2c2a30', side:THREE.DoubleSide})); b.scale.setScalar(.9); scene.add(b); birds.push({b, s:i}); } }
  // Fallende Blätter
  const fall = []; { const [c, g] = canvas(64, 64); g.fillStyle = '#a8a13a'; g.beginPath(); g.moveTo(32, 62); g.bezierCurveTo(62, 44, 52, 14, 32, 2); g.bezierCurveTo(12, 14, 2, 44, 32, 62); g.fill(); g.strokeStyle = '#d8cf74'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 62); g.lineTo(32, 6); g.stroke(); const m = new THREE.MeshLambertMaterial({map:tex(c), alphaTest:.5, side:THREE.DoubleSide}); for (let i = 0; i < 26; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(.045, .06), m); l.visible = false; scene.add(l); fall.push({l, t:1e9, v:V(), s:R() * 9}); } }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  await tick(1, 'Fertig');
  let nextLeaf = 0;
  return {scene, slots, grass, basket:bk, makeBasket:basket, wood, woodC, tex, canvas, crt,
    dropLeaf(p){ const f = fall.find(f => f.t > 6) || fall[0]; f.t = 0; f.l.visible = true; f.l.position.copy(p); f.v.set((Math.random() - .5) * .3, -.45 - Math.random() * .2, (Math.random() - .5) * .3); },
    update(dt, eye){ time.value += dt; const t = time.value;
      for (const m of scene.userData.rays) m.material.opacity = m.userData.o * (.65 + .35 * Math.sin(t * .35 + m.userData.f));
      for (const f of flies) { const q = t * .28 + f.s, x = Math.sin(q) * f.r + Math.sin(q * 2.7) * .4, z = Math.cos(q * .83) * f.r - 1.2, y = f.h + Math.sin(q * 5.1) * .14 + Math.sin(t * 7 + f.s) * .02; f.G.rotation.y = Math.atan2(x - f.G.position.x, z - f.G.position.z); f.G.position.set(x, y + ground(x, z), z); const a = Math.sin(t * 19 + f.s) * .95 + .35; f.W[0].rotation.z = a; f.W[1].rotation.z = a; }
      for (const {b, s} of birds) { const a = t * .045 + s * .035, k = Math.sin(t * 6.5 + s * 1.7) * .22; b.position.set(Math.sin(a) * 70 + s * 2.1, 27 + Math.sin(t * .3 + s) * 1.5 + Math.abs(s - 4), -Math.cos(a) * 70); b.rotation.y = -a - PI / 2; const p = b.geometry.attributes.position; p.setY(2, k); p.setY(4, k); p.needsUpdate = true; }
      if (t > nextLeaf) { nextLeaf = t + 1.2 + Math.random() * 2.5; const a = Math.random() * 6.3, d = .8 + Math.random() * 3; this.dropLeaf(V(Math.cos(a) * d, 3 + Math.random(), Math.sin(a) * d)); }
      for (const f of fall) if (f.t < 7) { f.t += dt; const l = f.l; l.position.addScaledVector(f.v, dt); l.position.x += Math.sin(t * 2.6 + f.s) * .5 * dt; l.position.z += Math.cos(t * 2.1 + f.s) * .4 * dt; l.rotation.set(Math.sin(t * 2.3 + f.s) * 1.1, f.s + t, Math.cos(t * 2.9 + f.s) * .9); l.visible = !eye || l.position.distanceTo(eye) > .5; if (l.position.y < ground(l.position.x, l.position.z) + .08) { l.position.y = ground(l.position.x, l.position.z) + .08; l.rotation.set(-PI / 2 + .2, 0, f.s); f.v.set(0, 0, 0); } } }
  };
}
