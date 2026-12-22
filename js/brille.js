// Gemeinsame Technik für VR-Spiele ohne Kamera: Kopfverfolgung, Bild für beide Augen, Menü per Blick
import * as THREE from './three.module.min.js';
const $ = id => document.getElementById(id), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), PI = Math.PI;
export const RAD = PI / 180, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, wrap = a => ((a % 360) + 540) % 360 - 180;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const DEF = {ipd:63, k1:.24, k2:.06, field:72, scrW:154.1, sound:true, ofix:1, oview:0, obest:0, odist:0};
export let S = {...DEF}; try { Object.assign(S, JSON.parse(localStorage.getItem('vrDurchblick') || '{}')); } catch(e) {}
export const save = () => { try { localStorage.setItem('vrDurchblick', JSON.stringify({...JSON.parse(localStorage.getItem('vrDurchblick') || '{}'), ...S})); } catch(e) {} };
const FOCAL = 42;
export const vr = {app:null, running:false, mono:false, wait:0, board:null, time:0};

// ---------- Kopf ----------
let ori = null, flip = 0, movedT = 0, still = null, yaw0 = 0, oriOK = false; export const drag = {yaw:0, pitch:0, key:0};
export const head = {q:new THREE.Quaternion(), pos:V(), base:V(), f:V(0, 0, -1), yaw:0, pitch:0, roll:0};
function onOri(e){ if (e.alpha == null && e.beta == null) return; ori = [e.alpha || 0, e.beta || 0, e.gamma || 0]; const q = devQ(); if (!still || Math.abs(q.dot(still)) < .99998) { still = q; movedT = performance.now(); } }
async function askOri(){ if (oriOK) return true; try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return false; } catch(e) { return false; } addEventListener('deviceorientation', onOri); return oriOK = true; }
const scrA = () => (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0);
function devQ(){ const [a, b, g] = ori.map(x => x * RAD), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  const M = [ca*cg - sa*sb*sg, -cb*sa, cg*sa*sb + ca*sg, cg*sa + ca*sb*sg, ca*cb, sa*sg - ca*cg*sb, -cb*sg, sb, cb*cg], col = (x, y) => V(M[0]*x + M[1]*y, M[6]*x + M[7]*y, -(M[3]*x + M[4]*y));
  const mk = t => [col(Math.cos(t * RAD), -Math.sin(t * RAD)), col(Math.sin(t * RAD), Math.cos(t * RAD))]; let [r, u] = mk(scrA() + flip); if (u.y < -.3) { flip = (flip + 180) % 360; [r, u] = mk(scrA() + flip); }
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, V(M[2], M[8], -M[5]))); }
const QY = new THREE.Quaternion(), YUP = V(0, 1, 0);
export function updateHead(){ const q = ori ? devQ().premultiply(QY.setFromAxisAngle(YUP, -yaw0 * RAD)) : new THREE.Quaternion().setFromEuler(new THREE.Euler(drag.pitch * RAD, drag.yaw * RAD, 0, 'YXZ'));
  head.q.slerp(q, clamp(.35 + head.q.angleTo(q) * 14, 0, 1)); head.f.set(0, 0, -1).applyQuaternion(head.q); head.yaw = Math.atan2(-head.f.x, -head.f.z) / RAD; head.pitch = Math.asin(clamp(head.f.y, -1, 1)) / RAD;
  const r = V(1, 0, 0).applyQuaternion(head.q); head.roll = Math.asin(clamp(r.y, -1, 1)) / RAD; head.pos.set(0, .05, -.07).applyQuaternion(head.q).add(head.base); }
export function recenter(){ if (ori) { const f = V(0, 0, -1).applyQuaternion(devQ()); yaw0 = Math.atan2(-f.x, -f.z) / RAD; } else drag.yaw = 0; }

// ---------- Bild ----------
let R3, W, cams, RT = [], post, pcam, q = .74; export const fx = {flash:new THREE.Vector4(), fade:0};
function initGL(){ if (R3) return; R3 = new THREE.WebGLRenderer({canvas:$('gl'), antialias:false, alpha:false, powerPreference:'high-performance'}); R3.toneMapping = THREE.NoToneMapping; R3.info.autoReset = false; vr.R3 = R3;
  post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({depthTest:false, depthWrite:false, uniforms:{A:{value:null}, B:{value:null}, uRes:{value:new THREE.Vector2()}, uPx:{value:1}, uIpd:{value:63}, uK:{value:new THREE.Vector2()}, uField:{value:72}, uMono:{value:0}, uFade:{value:1}, uFlash:{value:fx.flash}, uGrade:{value:new THREE.Vector3(...(vr.app.grade || [1, 1, 1]))}}, vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader:`uniform sampler2D A,B;uniform vec2 uRes,uK;uniform float uPx,uIpd,uField,uMono,uFade;uniform vec4 uFlash;uniform vec3 uGrade;
    vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    vec3 smp(vec2 u,float e,float l){return e<0.?textureLod(A,u,l).rgb:textureLod(B,u,l).rgb;}
    void main(){vec2 f=gl_FragCoord.xy,uv;float e=-1.,ed=1.;
      if(uMono>.5)uv=f/uRes;else{e=f.x<uRes.x*.5?-1.:1.;vec2 p=(f-vec2(uRes.x*.5+e*uIpd*uPx*.5,uRes.y*.5))/uPx;float r=dot(p,p)/625.;uv=p*(1.+uK.x*r+uK.y*r*r)/uField+.5;ed=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));if(ed<0.){gl_FragColor=vec4(0,0,0,1);return;}}
      vec3 c=smp(uv,e,0.),b=smp(uv,e,3.)*.3+smp(uv,e,4.5)*.35+smp(uv,e,6.)*.35;c+=max(b-.6,0.)*.4+b*.05;c=aces(c*uGrade);c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.1);c=pow(c,vec3(.4545));c=mix(c,c*c*(3.-2.*c),.25);
      vec2 d=uv-.5;c=mix(c,uFlash.rgb,uFlash.a*smoothstep(.12,.7,length(d)));c*=1.-dot(d,d)*(uMono>.5?.55:.3);c*=smoothstep(0.,.03,ed)*uFade;gl_FragColor=vec4(c,1.);}`}));
  post.frustumCulled = false; pcam = new THREE.Camera(); cams = [0, 1].map(() => new THREE.PerspectiveCamera(80, 1, .05, 260)); }
function size(){ if (!R3) return; const d = Math.min(devicePixelRatio || 1, 2); R3.setPixelRatio(1); R3.setSize(Math.round(innerWidth * d), Math.round(innerHeight * d), false); makeRT(); $('rot').style.display = vr.running && !vr.mono && innerHeight > innerWidth ? 'grid' : 'none'; }
export function makeRT(){ RT.forEach(t => t.dispose()); const w = $('gl').width, h = $('gl').height, n = Math.round(clamp(S.field * w / S.scrW * 1.12 * q, 380, 1200)), k = Math.min(1, q * 1.15), o = {type:THREE.HalfFloatType, samples:4, generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter}; RT = vr.mono ? [new THREE.WebGLRenderTarget(Math.round(w * k), Math.round(h * k), o)] : [0, 1].map(() => new THREE.WebGLRenderTarget(n, n, o)); }
addEventListener('resize', size);
export function draw(){ const t = S.field / 2 / FOCAL, U = post.material.uniforms, w = $('gl').width, h = $('gl').height, m = vr.mono; R3.info.reset(); vr.app.pre?.(R3);
  (m ? [0] : [-1, 1]).forEach((s, i) => { const c = cams[i]; c.fov = m ? (w > h ? 64 : 82) : 2 * Math.atan(t) / RAD; c.aspect = m ? w / h : 1; c.updateProjectionMatrix(); c.quaternion.copy(head.q); c.position.set(s * S.ipd / 2000, 0, 0).applyQuaternion(head.q).add(head.pos); R3.setRenderTarget(RT[i]); R3.render(W.scene, c); });
  R3.setRenderTarget(null); U.A.value = RT[0].texture; U.B.value = (RT[1] || RT[0]).texture; U.uRes.value.set(w, h); U.uPx.value = w / S.scrW; U.uIpd.value = S.ipd; U.uK.value.set(S.k1, S.k2); U.uField.value = S.field; U.uMono.value = m ? 1 : 0; U.uFade.value = fx.fade; R3.render(post, pcam); }

// ---------- Tafel, Zeiger, Menüscheibe ----------
export const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; return [c, g]; };
export const flat = (c, extra) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.MeshBasicMaterial({map:t, transparent:true, fog:false, ...extra}); };
export const text = (g, t, x, y, px, col, w = 700) => { g.font = `${w} ${px}px system-ui,-apple-system,sans-serif`; g.fillStyle = col; g.fillText(t, x, y); };
let board, ret, disc, dwell = null, latch = null, discOn = false, si = 0, back = 'start';
function initUI(){ const sc = W.scene; { const [c, g] = cv(1024, 680); board = vr.board = {c, g, m:new THREE.Mesh(new THREE.PlaneGeometry(1.72, 1.142), flat(c, {depthTest:false})), page:'', btn:[], key:''}; board.m.visible = false; board.m.renderOrder = 20; sc.add(board.m); }
  ret = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({transparent:true, depthTest:false, depthWrite:false, uniforms:{k:{value:0}}, vertexShader:'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader:'varying vec2 u;uniform float k;void main(){float r=length(u),a=fract(atan(u.x,u.y)/6.28318+1.);float d=smoothstep(.2,.14,r),g=smoothstep(.5,.56,r)*smoothstep(.86,.8,r);gl_FragColor=vec4(vec3(1.7,1.35,.5),max(d*.95,g*(a<k?1.:.25)));}'})); ret.renderOrder = 24; ret.visible = false; sc.add(ret);
  const [c, g] = cv(256, 256), G = g.createRadialGradient(100, 90, 10, 128, 128, 124); G.addColorStop(0, '#ffffff'); G.addColorStop(.5, '#d8ecf2'); G.addColorStop(1, '#7fb3c4'); g.fillStyle = G; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill(); text(g, 'Menü', 128, 130, 64, '#0b3a4c', 800); disc = new THREE.Mesh(new THREE.CircleGeometry(.12, 40), flat(c, {depthTest:false})); disc.visible = false; disc.renderOrder = 21; sc.add(disc); }
export const closeBoard = () => { if (!board) return; board.m.visible = false; board.page = ''; ret.visible = false; dwell = null; };
export function openBoard(p, keep){ board.page = p; if (!keep) { const d = V(head.f.x, 0, head.f.z); if (d.lengthSq() < .01) d.set(0, 0, -1); d.normalize(); board.m.position.set(head.pos.x + d.x * 1.75, head.pos.y - .04, head.pos.z + d.z * 1.75); board.m.lookAt(head.pos.x, head.pos.y - .04, head.pos.z); } board.m.scale.setScalar(vr.mono && innerHeight > innerWidth ? .68 : 1); board.m.visible = true; dwell = null; latch = keep ? latch : null; board.key = ''; }
export const two = (...b) => b.map(([id, t], i) => ({id, t, x:i % 2 ? 730 : 294, y:b.length > 4 ? 330 + Math.floor(i / 2) * 118 : 392 + Math.floor(i / 2) * 134, w:396, h:b.length > 4 ? 98 : 110}));
function pageDef(p){ if (p === 'frage') return {t:'Spiel verlassen?', s:['Zum Neustart musst du das Handy herausnehmen.'], b:two(['back', 'Bleiben'], ['quit', 'Beenden'])};
  if (p === 'set') { const L = vr.app.sets, s = L[si]; return {t:'Einstellungen', s:[s.n + ': ' + s.f(S[s.k])], b:[['prev', '‹', 160, 372, 150], ['minus', '−', 394, 372, 210], ['plus', '+', 630, 372, 210], ['next', '›', 864, 372, 150], ['sound', S.sound ? 'Ton: an' : 'Ton: aus', 200, 532, 290], ['reset', 'Standard', 512, 532, 290], ['back', 'Zurück', 824, 532, 290]].map(([id, t, x, y, w]) => ({id, t, x, y, w, h:112}))}; }
  return vr.app.page(p); }
function paint(hot){ const d = pageDef(board.page), key = board.page + JSON.stringify(d) + (hot || ''); if (key === board.key) return; board.key = key; const {g} = board; g.clearRect(0, 0, 1024, 680); const G = g.createLinearGradient(0, 0, 0, 680); G.addColorStop(0, 'rgba(8,74,98,.93)'); G.addColorStop(1, 'rgba(3,28,48,.95)'); g.fillStyle = G; g.beginPath(); g.roundRect(5, 5, 1014, 670, 46); g.fill(); g.lineWidth = 5; g.strokeStyle = 'rgba(150,226,236,.65)'; g.stroke();
  text(g, d.t, 512, 104, board.page === 'start' ? 100 : 82, '#fff', 800); d.s.forEach((t, i) => text(g, t, 512, (board.page === 'set' ? 236 : 200) + i * 52, board.page === 'set' ? 52 : 36, '#c8eef4', 600));
  for (const b of d.b) { const h = b.id === hot; g.beginPath(); g.roundRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 26); g.fillStyle = h ? '#ffd15c' : 'rgba(226,247,250,.92)'; g.fill(); text(g, b.t, b.x, b.y + 2, b.t.length < 2 ? 76 : 42, '#06293c', 700); } board.btn = d.b; board.m.material.map.needsUpdate = true; }
export function act(id){ vr.app.click?.(); const L = vr.app.sets;
  if (id === 'set' || id === 'endask') { back = board.page; openBoard(id === 'set' ? 'set' : 'frage', true); } else if (id === 'back') openBoard(back, true); else if (id === 'prev' || id === 'next') si = (si + (id === 'next' ? 1 : L.length - 1)) % L.length;
  else if (id === 'minus' || id === 'plus') { const s = L[si]; S[s.k] = +clamp(S[s.k] + (id === 'plus' ? s.st : -s.st), s.lo, s.hi).toFixed(3); save(); if (s.k === 'field') makeRT(); } else if (id === 'sound') { S.sound = !S.sound; save(); vr.app.sound?.(S.sound); }
  else if (id === 'reset') { for (const s of L) S[s.k] = DEF[s.k]; save(); makeRT(); } else if (id === 'center') { recenter(); for (let i = 0; i < 20; i++) updateHead(); openBoard('pause'); } else if (id === 'quit') stop(); else vr.app.act(id); }
const REP = new Set(['minus', 'plus']), RC = new THREE.Raycaster(), aim = m => { RC.set(head.pos, head.f); m.updateMatrixWorld(); return RC.intersectObject(m, false)[0]; };
const btnAt = u => { const x = u.x * 1024, y = (1 - u.y) * 680; return board.btn.find(b => Math.abs(x - b.x) < b.w / 2 && Math.abs(y - b.y) < b.h / 2); };
export function menu(now){ ret.visible = false; const place = (h, m, s) => { ret.visible = true; ret.position.copy(h.point).addScaledVector(head.f, -.02); ret.quaternion.copy(m.quaternion); ret.scale.setScalar(s); };
  if (board.m.visible) { const h = aim(board.m); let hot = null; const b = h && btnAt(h.uv); if (h) { place(h, board.m, .085); if (latch && latch.distanceTo(h.point) > .09) latch = null; }
    if (b && !latch) { hot = b.id; if (!dwell || dwell.id !== b.id) dwell = {id:b.id, t:now, n:0}; const k = (now - dwell.t) / (dwell.n ? 520 : 1250); ret.material.uniforms.k.value = k; if (k >= 1) { const r = REP.has(b.id); latch = r ? null : h.point.clone(); dwell = r ? {id:b.id, t:now, n:1} : null; act(b.id); } } else { dwell = null; ret.material.uniforms.k.value = 0; }
    if (board.m.visible) paint(hot); disc.visible = discOn = vr.disc = false; return; }
  if (!vr.app.playing() || head.pitch > -36) { disc.visible = discOn = vr.disc = false; dwell = null; return; }
  if (!discOn) { discOn = true; disc.userData.y = head.yaw * RAD; } vr.disc = true; const a = disc.userData.y; disc.position.set(head.pos.x - Math.sin(a) * .62, head.pos.y - 1, head.pos.z - Math.cos(a) * .62); disc.lookAt(head.pos); disc.visible = true;
  const h = aim(disc); if (h) { place(h, disc, .07); if (!dwell || dwell.id !== 'disc') dwell = {id:'disc', t:now}; const k = (now - dwell.t) / 1000; ret.material.uniforms.k.value = k; if (k >= 1) { disc.visible = discOn = vr.disc = false; vr.app.click?.(); vr.app.pause(); openBoard('pause'); } } else dwell = null; }

// ---------- Ablauf ----------
let lastT = 0, goodT = 0, fr = 0, slow = .016;
export function step(now, dt){ updateHead(); if (vr.wait) { const ok = ori && innerWidth > innerHeight && head.pitch < 32 && head.pitch > -40; if (!ok || now - vr.wait < 5000) goodT = 0; else if (!goodT) goodT = now; else if (now - goodT > 1800) { vr.wait = 0; recenter(); for (let i = 0; i < 20; i++) updateHead(); openBoard('start'); vr.app.click?.(); } }
  vr.app.step(now, dt); updateHead(); if (!vr.wait) menu(now); fx.fade = Math.min(1, fx.fade + dt * .8); fx.flash.w = Math.max(0, fx.flash.w - dt * 1.4); }
function frame(now){ if (!vr.running) return; requestAnimationFrame(frame); fr++; const raw = (now - lastT) / 1000; lastT = now; step(now, clamp(raw, .001, .05)); if (!vr.running) return; draw();
  if (fr > 90 && raw < .3) { slow = slow * .97 + raw * .03; if (fr % 60 === 0) { if (slow > .024 && q > .46) { q = Math.max(.46, q - .08); makeRT(); } else if (slow > .024) vr.app.lighter?.(); else if (slow < .0176 && q < .82 && fr % 600 === 0) { q += .05; makeRT(); } } } }
let wake = null, busy = false; async function keep(){ if (!vr.running || document.visibilityState !== 'visible') return; if (!vr.mono && performance.now() - movedT > 60000) { try { wake?.release(); } catch(e) {} wake = null; return; } if (wake || busy || !navigator.wakeLock) return; busy = true; try { const w = await navigator.wakeLock.request('screen'); if (!vr.running) w.release(); else { wake = w; w.addEventListener('release', () => { wake = null; }); } } catch(e) {} busy = false; }
setInterval(() => { if (vr.running && document.visibilityState === 'visible') { keep(); vr.app.heal?.(); } }, 2000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible' && vr.running) { vr.app.hush?.(); if (vr.app.playing()) { vr.app.pause(); openBoard('pause'); } } });
async function play(m){ $('msg').textContent = ''; $('go').disabled = $('mono').disabled = true; vr.mono = m; movedT = performance.now(); vr.app.audio(); const end = t => { if (t) $('msg').textContent = t; $('go').disabled = $('mono').disabled = false; $('load').style.display = 'none'; };
  const o = await askOri(); if (!o && !m) return end('Ohne Bewegungssensor geht es nicht. Schließe die App, öffne sie neu und erlaube den Zugriff.');
  try { initGL(); if (!W) { $('load').style.display = 'grid'; await new Promise(r => setTimeout(r, 30)); W = await vr.app.build(R3, async (p, t) => { $('bar').firstElementChild.style.width = p * 100 + '%'; $('lt').textContent = t; await new Promise(r => setTimeout(r, 0)); }); initUI(); } } catch(e) { console.error(e); return end('Grafikfehler: ' + e.message); }
  end(); $('setup').style.display = 'none'; $('vr').style.display = 'block'; vr.running = true; fr = 0; slow = .016; fx.fade = 0; size(); updateHead(); vr.app.ready(); updateHead(); if (m) { vr.wait = 0; recenter(); for (let i = 0; i < 20; i++) updateHead(); openBoard('start'); } else { closeBoard(); vr.wait = performance.now(); goodT = 0; } keep(); lastT = performance.now(); if (!window.VR_STILL) requestAnimationFrame(frame); }
export function stop(){ vr.running = false; save(); vr.app.hush?.(); closeBoard(); try { wake?.release(); } catch(e) {} wake = null; for (const i of ['vr', 'quit', 'rot']) $(i).style.display = 'none'; $('setup').style.display = 'block'; }
export function launch(app){ vr.app = app; $('go').addEventListener('click', () => play(false)); $('mono').addEventListener('click', () => play(true)); $('quit').addEventListener('click', stop);
  let lt = 0, qt = 0, dg = null; const el = $('vr'); el.addEventListener('pointerdown', e => { const n = performance.now(); if (n - lt < 350 && !board?.m.visible) { $('quit').style.display = 'block'; clearTimeout(qt); qt = setTimeout(() => $('quit').style.display = 'none', 4000); } lt = n; dg = [e.clientX, e.clientY];
    if (vr.mono && board.m.visible) { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), cams[0]); const h = r.intersectObject(board.m)[0], b = h && btnAt(h.uv); if (b) act(b.id); } });
  el.addEventListener('pointermove', e => { if (!dg || !vr.mono) return; const dx = (e.clientX - dg[0]) * .2, dy = (e.clientY - dg[1]) * .2; dg = [e.clientX, e.clientY]; if (ori) yaw0 += dx; else { drag.yaw = clamp(drag.yaw - dx, -60, 60); drag.pitch = clamp(drag.pitch - dy, -80, 80); } }); for (const e of ['pointerup', 'pointercancel']) el.addEventListener(e, () => dg = null);
  addEventListener('keydown', e => { if (e.key === 'ArrowLeft') drag.key = 1; if (e.key === 'ArrowRight') drag.key = -1; }); addEventListener('keyup', e => { if (e.key.startsWith('Arrow')) drag.key = 0; }); }
