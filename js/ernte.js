// Obstgarten: Spiel, Stereo-Bild, Handerkennung, Menü per Blick
import * as THREE from './three.module.min.js';
import {buildWorld, fruitMesh, KINDS, ground, SUN} from './garten.js';
import * as K from './klang.js';
const LIB = window.VR_LIB || 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const HAND = window.VR_MODEL || 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const $ = id => document.getElementById(id), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), PI = Math.PI, RAD = PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, wrap = a => ((a % 360) + 540) % 360 - 180;

// ================= Einstellungen (gemeinsam mit den anderen Apps) =================
const DEF = {ipd:63, k1:.24, k2:.06, field:72, scrW:154.1, height:178, lag:60, sound:true, gcam:'', gfov:0, gbest:0};
let S = {...DEF}; try { Object.assign(S, JSON.parse(localStorage.getItem('vrDurchblick') || '{}')); } catch(e) {}
const save = () => { try { localStorage.setItem('vrDurchblick', JSON.stringify({...JSON.parse(localStorage.getItem('vrDurchblick') || '{}'), ...S})); } catch(e) {} };
const FOCAL = 42; // Linsenbrennweite in mm: bestimmt den Blickwinkel

// ================= Kopf: Lage des Handys =================
let ori = null, flip = 0, movedT = 0, still = null, yaw0 = 0, drag = {yaw:0, pitch:0};
const head = {q:new THREE.Quaternion(), pos:V(0, 1.66, 0), f:V(0, 0, -1), u:V(0, 1, 0), yaw:0, pitch:0, hist:[]};
function onOri(e){ if (e.alpha == null && e.beta == null) return; ori = [e.alpha || 0, e.beta || 0, e.gamma || 0]; const q = devQ(); if (!still || Math.abs(q.dot(still)) < .99998) { still = q; movedT = performance.now(); } }
let oriOK = false;
async function askOri(){ if (oriOK) return true; try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return false; } catch(e) { return false; } addEventListener('deviceorientation', onOri); return oriOK = true; }
const scrA = () => (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0);
function devQ(){ // Gerät -> Garten (x rechts, y oben, -z vorn)
  const [a, b, g] = ori.map(x => x * RAD), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  const M = [ca*cg - sa*sb*sg, -cb*sa, cg*sa*sb + ca*sg, cg*sa + ca*sb*sg, ca*cb, sa*sg - ca*cg*sb, -cb*sg, sb, cb*cg];
  const col = (x, y) => V(M[0]*x + M[1]*y, M[6]*x + M[7]*y, -(M[3]*x + M[4]*y)), back = V(M[2], M[8], -M[5]);
  const mk = t => [col(Math.cos(t * RAD), -Math.sin(t * RAD)), col(Math.sin(t * RAD), Math.cos(t * RAD))];
  let [r, u] = mk(scrA() + flip); if (u.y < -.3) { flip = (flip + 180) % 360; [r, u] = mk(scrA() + flip); }
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, back));
}
const QY = new THREE.Quaternion(), YUP = V(0, 1, 0);
const yawOf = q => { const f = V(0, 0, -1).applyQuaternion(q); return Math.atan2(-f.x, -f.z) / RAD; };
function updateHead(now){
  let q; if (ori) q = devQ().premultiply(QY.setFromAxisAngle(YUP, -yaw0 * RAD)); else q = new THREE.Quaternion().setFromEuler(new THREE.Euler(drag.pitch * RAD, drag.yaw * RAD, 0, 'YXZ'));
  const a = head.q.angleTo(q); head.q.slerp(q, clamp(.35 + a * 14, 0, 1)); // ruhig bei Stillstand, sofort bei Bewegung
  head.f.set(0, 0, -1).applyQuaternion(head.q); head.u.set(0, 1, 0).applyQuaternion(head.q); head.yaw = Math.atan2(-head.f.x, -head.f.z) / RAD; head.pitch = Math.asin(clamp(head.f.y, -1, 1)) / RAD;
  const H = Math.max(1.05, (S.height - 12) / 100); head.pos.set(0, .06, -.08).applyQuaternion(head.q).add(V(0, H - .06, 0));
  head.hist.push({t:now, q:head.q.clone(), p:head.pos.clone()}); if (head.hist.length > 40) head.hist.shift();
}
const headAt = t => { const h = head.hist; for (let i = h.length - 1; i >= 0; i--) if (h[i].t <= t) return h[i]; return h[0]; };
const recenter = () => { if (ori) { yaw0 = yawOf(devQ()); head.hist.length = 0; } };

// ================= Kamera und Hände =================
const video = $('cam'); let stream = null, lib = null, tracker = null, handState = 'aus', lastVT = -1, ultra = false, opening = false;
async function openCam(){
  if (!navigator.mediaDevices?.getUserMedia) return false;
  const get = id => navigator.mediaDevices.getUserMedia({audio:false, video:{...(id ? {deviceId:{exact:id}} : {facingMode:{ideal:'environment'}}), width:{ideal:640}, height:{ideal:480}, frameRate:{ideal:30}}});
  try { stream = await get(S.gcam); } catch(e) { if (!S.gcam) return false; S.gcam = ''; try { stream = await get(); } catch(e2) { return false; } }
  if (!S.gcam) try { // Ultra-Weitwinkel bevorzugen: sieht die Hände auch weiter außen
    const d = (await navigator.mediaDevices.enumerateDevices()).find(d => d.kind === 'videoinput' && /ultra/i.test(d.label) && !/front|vorder/i.test(d.label));
    if (d) { const old = stream; old.getTracks().forEach(t => t.stop()); try { stream = await get(d.deviceId); S.gcam = d.deviceId; } catch(e) { stream = await get(); } }
  } catch(e) {}
  ultra = /ultra/i.test(stream.getVideoTracks()[0]?.label || ''); video.srcObject = stream; try { await video.play(); } catch(e) {} return true;
}
function closeCam(){ stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }
async function loadHands(){ if (tracker) return; handState = 'lädt';
  try { lib ||= await import(LIB + '/vision_bundle.mjs'); const f = await lib.FilesetResolver.forVisionTasks(LIB + '/wasm'), o = d => ({baseOptions:{modelAssetPath:HAND, delegate:d}, runningMode:'VIDEO', numHands:2, minHandDetectionConfidence:.5, minHandPresenceConfidence:.5, minTrackingConfidence:.45});
    try { tracker = await lib.HandLandmarker.createFromOptions(f, o('GPU')); } catch(e) { tracker = await lib.HandLandmarker.createFromOptions(f, o('CPU')); } handState = 'bereit';
  } catch(e) { console.warn(e); handState = 'fehlt'; } }
const mkHand = () => ({J:Array.from({length:21}, () => V()), t:-1e9, on:false, pinch:false, d:0, palm:V(), vel:V(), click:false}), HANDS = [mkHand(), mkHand()];
const camTan = () => { const vw = video.videoWidth || 640, vh = video.videoHeight || 480, L = Math.tan((S.gfov || (ultra ? 104 : 67)) * RAD / 2); return vw >= vh ? [L, L * vh / vw] : [L * vw / vh, L]; };
const tmp = V();
function onHands(res, now){ // Bildpunkte + Handmodell in Metern -> 3D-Punkte im Garten
  const lm = res.landmarks || [], wl = res.worldLandmarks || [], [tx, ty] = camTan(), h = headAt(now - S.lag) || head.hist[0], got = [];
  lm.forEach((L, n) => { const W = wl[n]; if (!W || !h) return; const P = L.map(p => [(p.x - .5) * 2 * tx, (.5 - p.y) * 2 * ty]); let mx = 0, my = 0, wx = 0, wy = 0; for (let i = 0; i < 21; i++) { mx += P[i][0] / 21; my += P[i][1] / 21; wx += W[i].x / 21; wy += W[i].y / 21; }
    let a = 0, b = 0; for (let i = 0; i < 21; i++) { a += (P[i][0] - mx) ** 2 + (P[i][1] - my) ** 2; b += (W[i].x - wx) ** 2 + (W[i].y - wy) ** 2; }
    const D = clamp(Math.sqrt(b / Math.max(a, 1e-9)), .16, .95), J = P.map(([x, y], i) => { const d = D + W[i].z; return V(x * d, y * d, -d - .06).applyQuaternion(h.q).add(h.p); }); got.push({J, D}); });
  const free = new Set(HANDS); // Zuordnung: nächste bekannte Hand
  got.sort((a, b) => Math.min(...HANDS.map(H => H.on ? H.J[9].distanceTo(a.J[9]) : 9)) - Math.min(...HANDS.map(H => H.on ? H.J[9].distanceTo(b.J[9]) : 9)));
  for (const g of got) { let H = null, m = 1e9; for (const f of free) { const d = f.on ? f.J[9].distanceTo(g.J[9]) : .6; if (d < m) { m = d; H = f; } } if (!H) break; free.delete(H);
    const k = H.on && m < .35 ? .62 : 1; for (let i = 0; i < 21; i++) H.J[i].lerp(g.J[i], k); H.on = true; H.t = now;
    const r = H.J[4].distanceTo(H.J[8]) / Math.max(.03, H.J[0].distanceTo(H.J[5])), p = H.pinch ? r < .5 : r < .27; H.click = p && !H.pinch; H.pinch = p; H.palm.copy(H.J[5]).add(H.J[9]).add(H.J[13]).add(H.J[17]).multiplyScalar(.25); }
}
let lastHand = -1e9;
function trackHands(now){
  if (tracker && video.readyState >= 2 && video.currentTime !== lastVT) { lastVT = video.currentTime; try { onHands(tracker.detectForVideo(video, now), now); } catch(e) {} }
  for (const H of HANDS) { if (H.on && now - H.t > 260) { H.on = false; H.pinch = false; } if (H.on) lastHand = now; }
}

// ================= Bild: zwei Augen, Linsenausgleich, Farbstimmung =================
let R3, W, cams = [], RT = [], post, pcam, mono = false, q = .72, vtex; const pass = {v:0, to:0, end:0};
function initGL(){
  if (R3) return; R3 = new THREE.WebGLRenderer({canvas:$('gl'), antialias:false, alpha:false, powerPreference:'high-performance'}); R3.toneMapping = THREE.NoToneMapping; R3.info.autoReset = false;
  vtex = new THREE.VideoTexture(video); vtex.colorSpace = THREE.NoColorSpace;
  post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({depthTest:false, depthWrite:false, uniforms:{A:{value:null}, B:{value:null}, vid:{value:vtex}, uRes:{value:new THREE.Vector2()}, uPx:{value:1}, uIpd:{value:63}, uK:{value:new THREE.Vector2()}, uField:{value:72}, uMono:{value:0}, uPass:{value:0}, uTan:{value:.857}, uCam:{value:new THREE.Vector2(1, 1)}, uFade:{value:1}, uFlash:{value:new THREE.Vector4()}},
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader:`uniform sampler2D A,B,vid;uniform vec2 uRes,uK,uCam;uniform float uPx,uIpd,uField,uMono,uPass,uTan,uFade;uniform vec4 uFlash;
    vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    vec3 smp(vec2 u,float e,float l){return e<0.?textureLod(A,u,l).rgb:textureLod(B,u,l).rgb;}
    void main(){vec2 f=gl_FragCoord.xy,uv;float e=-1.,ed=1.;
      if(uMono>.5)uv=f/uRes;else{e=f.x<uRes.x*.5?-1.:1.;vec2 p=(f-vec2(uRes.x*.5+e*uIpd*uPx*.5,uRes.y*.5))/uPx;float r=dot(p,p)/625.;uv=p*(1.+uK.x*r+uK.y*r*r)/uField+.5;ed=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));if(ed<0.){gl_FragColor=vec4(0,0,0,1);return;}}
      vec3 c=smp(uv,e,0.);vec3 bl=smp(uv,e,3.)*.3+smp(uv,e,4.5)*.35+smp(uv,e,6.)*.35;c+=max(bl-.75,0.)*.30+bl*.035;
      c*=vec3(1.05,1.,.93)*.92;c=aces(c);c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.08);
      c=pow(c,vec3(.4545));c=mix(c,c*c*(3.-2.*c),.22);
      if(uPass>0.){vec2 t=(uv-.5)*2.*uTan;vec2 v=.5+t/(2.*uCam);c=mix(c,(v.x<0.||v.y<0.||v.x>1.||v.y>1.)?vec3(0.):texture2D(vid,v).rgb,uPass);}
      c=mix(c,uFlash.rgb,uFlash.a*smoothstep(.15,.75,length(uv-.5)));
      vec2 d=uv-.5;c*=1.-dot(d,d)*(uMono>.5?.45:.25);c*=smoothstep(0.,.03,ed)*uFade;gl_FragColor=vec4(c,1.);}`}));
  post.frustumCulled = false; pcam = new THREE.Camera(); cams = [new THREE.PerspectiveCamera(80, 1, .04, 420), new THREE.PerspectiveCamera(80, 1, .04, 420)];
}
function size(){ if (!R3) return; const d = Math.min(devicePixelRatio || 1, 2); R3.setPixelRatio(1); R3.setSize(Math.round(innerWidth * d), Math.round(innerHeight * d), false); makeRT(); $('rot').style.display = running && !mono && innerHeight > innerWidth ? 'grid' : 'none'; }
function makeRT(){ RT.forEach(t => t.dispose()); const w = $('gl').width, h = $('gl').height, px = w / S.scrW, n = Math.round(clamp(S.field * px * 1.12 * q, 380, 1200)); const o = {type:THREE.HalfFloatType, samples:4, generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter};
  RT = mono ? [new THREE.WebGLRenderTarget(Math.round(w * Math.min(1, q * 1.15)), Math.round(h * Math.min(1, q * 1.15)), o)] : [new THREE.WebGLRenderTarget(n, n, o), new THREE.WebGLRenderTarget(n, n, o)]; }
addEventListener('resize', size);
function draw(){
  const t = S.field / 2 / FOCAL, U = post.material.uniforms, w = $('gl').width, h = $('gl').height; R3.info.reset();
  (mono ? [0] : [-1, 1]).forEach((s, i) => { const c = cams[i]; c.fov = mono ? (w > h ? 62 : 78) : 2 * Math.atan(t) / RAD; c.aspect = mono ? w / h : 1; c.updateProjectionMatrix(); c.quaternion.copy(head.q); c.position.set(s * S.ipd / 2000, 0, 0).applyQuaternion(head.q).add(head.pos); R3.setRenderTarget(RT[i]); R3.render(W.scene, c); });
  R3.setRenderTarget(null); U.A.value = RT[0].texture; U.B.value = RT[1]?.texture || RT[0].texture; U.uRes.value.set(w, h); U.uPx.value = w / S.scrW; U.uIpd.value = S.ipd; U.uK.value.set(S.k1, S.k2); U.uField.value = S.field; U.uMono.value = mono ? 1 : 0; U.uTan.value = t; U.uCam.value.set(...camTan()); U.uPass.value = pass.v; R3.render(post, pcam);
}

// ================= Gegenstände: Handschuhe, Korb, Schilder =================
const CH = [[0,1],[1,2],[2,3],[3,4],[5,6],[6,7],[7,8],[9,10],[10,11],[11,12],[13,14],[14,15],[15,16],[17,18],[18,19],[19,20],[0,5],[0,9],[0,13],[0,17],[5,9],[9,13],[13,17],[1,5],[0,2],[2,5]];
const RADI = [.027,.0235,.0205,.0175,.0155,.0195,.0165,.0150,.0140,.0198,.0168,.0153,.0142,.0193,.0162,.0148,.0138,.0178,.0148,.0136,.0126];
let gl, board, ret, hud, disc, headBasket, arrow, blobs = [], pops = [], sparks, M4, Q4 = new THREE.Quaternion();
function text(g, t, x, y, px, col, w = '700', font = 'Georgia,serif'){ g.font = `${w} ${px}px ${font}`; g.fillStyle = col; g.fillText(t, x, y); }
function wood(g, w, h, r = 26){ // Holztafel zeichnen
  g.save(); g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, r); g.clip(); g.drawImage(plank, 0, 0, w, h); const G = g.createRadialGradient(w / 2, h / 2, h * .2, w / 2, h / 2, w * .65); G.addColorStop(0, 'rgba(255,225,170,.18)'); G.addColorStop(1, 'rgba(40,18,0,.42)'); g.fillStyle = G; g.fillRect(0, 0, w, h); g.restore(); g.lineWidth = 7; g.strokeStyle = 'rgba(58,32,12,.9)'; g.beginPath(); g.roundRect(5, 5, w - 10, h - 10, r); g.stroke(); }
let plank; const flat = (c, extra) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.MeshBasicMaterial({map:t, transparent:true, fog:false, ...extra}); };
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; return [c, g]; };
function initThings(){
  M4 = new THREE.Matrix4(); plank = W.woodC(512, 320, 4, 1.05); const sc = W.scene;
  const gm = new THREE.MeshStandardMaterial({color:'#ffffff', roughness:.88, map:(() => { const [c, g] = cv(64, 64); g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(120,80,30,.13)'; for (let y = 0; y < 64; y += 4) for (let x = (y / 4 % 2) * 4; x < 64; x += 8) g.fillRect(x, y, 4, 3); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = THREE.SRGBColorSpace; return t; })()});
  gl = HANDS.map(() => { const G = new THREE.Group(), s = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), gm, 21), b = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), gm, CH.length), cuff = new THREE.Mesh(new THREE.LatheGeometry([[.030, 0], [.036, .02], [.044, .062], [.047, .066], [.045, .068], [.034, .02]].map(p => new THREE.Vector2(...p)), 24), new THREE.MeshStandardMaterial({color:'#4c6a34', roughness:.9, side:THREE.DoubleSide}));
    const c1 = new THREE.Color('#e8cf9d'), c2 = new THREE.Color('#b9582c'); for (let i = 0; i < 21; i++) s.setColorAt(i, i > 1 ? c2 : c1); CH.forEach(([a, z], i) => b.setColorAt(i, i > 0 && i < 16 ? c2 : c1)); s.frustumCulled = b.frustumCulled = false; G.add(s, b, cuff); G.visible = false; sc.add(G); return {G, s, b, cuff}; });
  headBasket = W.makeBasket(.14, .105); headBasket.visible = false; sc.add(headBasket);
  { const [c, g] = cv(1024, 680); board = {c, g, m:new THREE.Mesh(new THREE.PlaneGeometry(1.72, 1.142), flat(c)), page:'', btn:[], key:''}; board.m.visible = false; board.m.renderOrder = 5; sc.add(board.m); }
  ret = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({transparent:true, depthTest:false, depthWrite:false, uniforms:{k:{value:0}}, vertexShader:'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader:'varying vec2 u;uniform float k;void main(){float r=length(u),a=atan(u.x,u.y)/6.28318+.5;a=fract(a+.5);float dotv=smoothstep(.2,.14,r),ring=smoothstep(.5,.56,r)*smoothstep(.86,.8,r);vec3 c=vec3(1.7,1.2,.4);gl_FragColor=vec4(c,max(dotv*.95,ring*(a<k?1.:.22)));}'})); ret.renderOrder = 9; ret.visible = false; sc.add(ret);
  { const [c, g] = cv(768, 160); hud = {c, g, m:new THREE.Mesh(new THREE.PlaneGeometry(.86, .179), flat(c)), key:'', yaw:0}; hud.m.visible = false; hud.m.renderOrder = 4; sc.add(hud.m); }
  { const [c, g] = cv(256, 256); g.save(); g.beginPath(); g.arc(128, 128, 122, 0, 7); g.clip(); g.fillStyle = '#c99a5f'; g.fillRect(0, 0, 256, 256); g.strokeStyle = 'rgba(110,66,28,.55)'; for (let r = 12; r < 126; r += 8 + (r % 5)) { g.lineWidth = 2 + (r % 3); g.beginPath(); g.ellipse(128 + r % 4, 128, r, r * .97, r, 0, 7); g.stroke(); } g.restore(); g.lineWidth = 12; g.strokeStyle = '#4b2f18'; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.stroke(); text(g, 'Menü', 128, 130, 64, '#3a1e08'); disc = new THREE.Mesh(new THREE.CircleGeometry(.12, 40), flat(c, {side:THREE.DoubleSide})); disc.visible = false; disc.renderOrder = 6; sc.add(disc); }
  { const s = new THREE.Shape([[0, .5], [.8, 0], [0, -.5], [.22, 0]].map(p => new THREE.Vector2(...p))); arrow = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({color:new THREE.Color(1.6, 1.05, .3), transparent:true, opacity:.9, depthTest:false, fog:false, side:THREE.DoubleSide})); arrow.scale.setScalar(.07); arrow.renderOrder = 8; arrow.visible = false; sc.add(arrow); }
  { const [c, g] = cv(64, 64), G = g.createRadialGradient(32, 32, 2, 32, 32, 31); G.addColorStop(0, 'rgba(0,0,0,.6)'); G.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = G; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), flat(c, {depthWrite:false, fog:true})); m.visible = false; sc.add(m); blobs.push(m); } }
  for (let i = 0; i < 8; i++) { const [c, g] = cv(256, 112), m = new THREE.Mesh(new THREE.PlaneGeometry(.24, .105), flat(c, {depthTest:false})); m.visible = false; m.renderOrder = 7; sc.add(m); pops.push({m, c, g, t:9}); }
  { const n = 160, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('c', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); const m = new THREE.Points(g, new THREE.ShaderMaterial({transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, vertexShader:'attribute vec4 c;varying vec4 k;void main(){k=c;vec4 v=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(13.*c.a/-v.z,0.,34.);gl_Position=projectionMatrix*v;}', fragmentShader:'varying vec4 k;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(k.rgb*2.2,smoothstep(.5,.0,d)*k.a);}'})); m.frustumCulled = false; sc.add(m); sparks = {m, n, i:0, v:Array.from({length:n}, () => ({p:V(), v:V(), t:9, c:[1, 1, 1]}))}; }
}
function sparkle(p, col, n, sp = .9){ for (let i = 0; i < n; i++) { const s = sparks.v[sparks.i++ % sparks.n]; s.p.copy(p); s.v.set(Math.random() - .5, Math.random() * .9, Math.random() - .5).multiplyScalar(sp * (.5 + Math.random())); s.t = 0; s.c = col; } }
function pop(t, p, col){ const o = pops.reduce((a, b) => a.t > b.t ? a : b); o.g.clearRect(0, 0, 256, 112); o.g.lineWidth = 12; o.g.lineJoin = 'round'; o.g.strokeStyle = 'rgba(50,25,0,.85)'; o.g.font = `800 ${t.length > 7 ? 38 : 66}px system-ui,sans-serif`; o.g.strokeText(t, 128, 58); o.g.fillStyle = col; o.g.fillText(t, 128, 58); o.m.material.map.needsUpdate = true; o.t = 0; o.p = p.clone(); }
function drawGloves(){
  HANDS.forEach((H, n) => { const o = gl[n]; o.G.visible = H.on && pass.v < .5; if (!H.on) return;
    H.J.forEach((p, i) => { const r = RADI[i]; o.s.setMatrixAt(i, M4.compose(p, Q4.identity(), tmp.set(r, r, r))); });
    CH.forEach(([a, b], i) => { const A = H.J[a], B = H.J[b], d = B.clone().sub(A), l = d.length() || .001, r = i < 16 ? (RADI[a] + RADI[b]) / 2 * .99 : .021; o.b.setMatrixAt(i, M4.compose(A.clone().lerp(B, .5), Q4.setFromUnitVectors(YUP, d.divideScalar(l)), tmp.set(r, l, r))); });
    o.s.instanceMatrix.needsUpdate = o.b.instanceMatrix.needsUpdate = true; const d = H.J[0].clone().sub(H.J[9]).normalize(); o.cuff.position.copy(H.J[0]).addScaledVector(d, -.012); o.cuff.quaternion.setFromUnitVectors(YUP, d); });
}

// ================= Spiel =================
const G = {mode:'menu', relax:false, t:0, len:90, score:0, combo:0, best:0, n:0, miss:0, next:0, count:0, list:[], pile:0, cd:0};
const mult = () => 1 + Math.min(4, Math.floor(G.combo / 5));
let piles = [];
function hang(s, kind){ s.kind = kind; s.m = fruitMesh(kind); s.m.position.copy(s.p); s.m.rotation.y = Math.random() * 6; s.grow = 0; W.scene.add(s.m); }
function pickKind(){ const r = Math.random(), late = G.t / G.len; if (!G.relax && G.t > 25 && r < .13 + late * .06) return 'faul'; if (r > .935) return 'gold'; const k = ['apfel', 'apfel', 'gruen', 'birne', 'pflaume', 'pfirsich']; return k[Math.floor(Math.random() * k.length)]; }
function startRound(relax){ for (const f of G.list) W.scene.remove(f.m); piles.forEach(p => W.basket.remove(p)); piles = []; Object.assign(G, {mode:'count', relax, t:0, score:0, combo:0, best:0, n:0, miss:0, next:.4, list:[], count:3.99, cd:4}); hud.yaw = head.yaw; closeBoard(); lastHand = performance.now(); }
function drop(){
  const half = G.relax ? 48 : lerp(34, 82, clamp(G.t / G.len * 1.2, 0, 1)), c = W.slots.filter(s => !s.busy && s.kind && Math.abs(wrap(-s.a / RAD - 0)) < half); if (!c.length) return; const s = c[Math.floor(Math.random() * c.length)];
  const k = pickKind(); if (k !== s.kind && (k === 'gold' || k === 'faul')) { W.scene.remove(s.m); hang(s, k); s.grow = 1; } s.busy = true; const m = s.m; G.list.push({m, kind:s.kind, s, st:'shake', t:0, v:V(), r:KINDS[s.kind].r, w:V(Math.random() * 3 - 1.5, 0, Math.random() * 3 - 1.5), len:lerp(1.15, .7, G.relax ? 0 : G.t / G.len)}); K.rustle(s.p); for (let i = 0; i < 3; i++) W.dropLeaf(s.p.clone().add(V((Math.random() - .5) * .3, .1, (Math.random() - .5) * .3)));
}
function catchFruit(f, at){
  f.st = 'fly'; f.t = 0; f.from = f.m.position.clone(); f.hold = at; const P = KINDS[f.kind];
  if (f.kind === 'faul') { G.score = Math.max(0, G.score + P.pts); G.combo = 0; K.bad(); pop(P.pts + '', f.from, '#ff8a6a'); sparkle(f.from, [.35, .22, .08], 12); fl.set(.35, .08, 0, .5); return; }
  G.combo++; G.best = Math.max(G.best, G.combo); G.n++; const m = mult(), p = P.pts * m; G.score += p; pop('+' + p, f.from, f.kind === 'gold' ? '#ffe14a' : '#fff6d0');
  if (f.kind === 'gold') { K.gold(); sparkle(f.from, [1, .75, .2], 44, 1.5); fl.set(1, .8, .3, .4); } else { K.caught((G.combo - 1) % 10, f.from); sparkle(f.from, [1, .85, .5], 14); }
  if (G.combo % 5 === 0 && G.combo <= 20) pop(mult() + '-fach!', f.from.clone().add(V(0, .16, 0)), '#ffd23f');
}
const fl = new THREE.Vector4();
function basketTop(i){ const a = i * 2.4, r = .17 * Math.sqrt(((i % 13) + .5) / 13); return V(Math.cos(a) * r, .09 + Math.floor(i / 13) * .062, Math.sin(a) * r); }
function game(dt, now){
  for (const s of W.slots) { if (!s.kind) { s.wait = (s.wait ?? Math.random() * .5) - dt; if (s.wait <= 0) { s.wait = null; hang(s, pickKind() === 'gold' ? 'apfel' : ['apfel', 'gruen', 'birne', 'pflaume', 'pfirsich', 'apfel'][Math.floor(Math.random() * 6)]); } } if (s.m && s.grow < 1 && !s.busy) { s.grow = Math.min(1, s.grow + dt * 1.6); s.m.scale.setScalar(KINDS[s.kind].r * (.2 + .8 * s.grow)); } }
  if (G.mode === 'count') { const a = Math.ceil(G.count); G.count -= dt; if (Math.ceil(G.count) !== a) K.beep(G.count <= 0); if (G.count <= 0) G.mode = 'play'; }
  const live = G.mode === 'play';
  if (live) { G.t += dt; G.next -= dt; const rain = !G.relax && G.len - G.t < 12; if (G.next <= 0 && (G.relax || G.t < G.len - 1.5)) { drop(); G.next = G.relax ? 2.1 : rain ? .55 : lerp(2.0, .95, G.t / G.len) * (.75 + Math.random() * .5); }
    const l = G.len - G.t; if (!G.relax && l < 5.5 && Math.ceil(l) !== G.cd) { G.cd = Math.ceil(l); if (l > 0) K.beep(false); } if (!G.relax && G.t >= G.len && !G.list.some(f => f.st === 'shake' || f.st === 'fall')) finish(); }
  // Korb als Ersatz, wenn keine Hände zu sehen sind
  const useB = (G.mode === 'play' || G.mode === 'count') && now - lastHand > (tracker ? 3500 : 0), hb = headBasket;
  hb.visible = useB && pass.v < .5 && head.pitch > -36; if (useB) { const c = Math.cos(head.pitch * RAD) || .01, d = V(head.f.x, 0, head.f.z).normalize(), y = clamp(head.pos.y + head.f.y / Math.max(.35, c) * .53, .75, head.pos.y + .02) - .17; hb.position.lerp(V(d.x * .535, y, d.z * .535), 1 - Math.pow(.00001, dt)); hb.rotation.set(-head.f.z * 0, head.yaw * RAD, 0); }
  let bi = 0; blobs.forEach(b => b.visible = false);
  for (const f of G.list) { f.t += dt; const m = f.m, p = m.position;
    if (f.st === 'shake') { const k = f.t / f.len; m.position.copy(f.s.p); m.rotation.z = Math.sin(f.t * 34) * .22 * k; m.rotation.x = Math.cos(f.t * 29) * .18 * k; if (k >= 1) { f.st = 'fall'; f.t = 0; f.v.set(0, -.15, 0); f.s.kind = null; f.s.m = null; f.s.busy = false; f.s.wait = 2.5 + Math.random() * 2; } }
    else if (f.st === 'fall') { const gr = f.kind === 'gold' ? 1.5 : G.relax ? 1.6 : lerp(1.7, 2.7, G.t / G.len), y0 = p.y; f.v.y = Math.max(-4.2, f.v.y - gr * dt); p.addScaledVector(f.v, dt); m.rotation.x += f.w.x * dt; m.rotation.z += f.w.z * dt; if (f.kind === 'gold' && Math.random() < .5) sparkle(p, [1, .7, .2], 1, .2);
      let hit = null; const e = p.clone().sub(head.pos), de = e.length();
      for (const H of HANDS) if (H.on) { const h = H.palm.clone().sub(head.pos), dh = h.length(), ang = h.angleTo(e) / RAD; if (H.palm.distanceTo(p) < .125 || (ang < 8.5 && Math.abs(dh - de) < .27)) hit = H; else { const mid = H.J[12].clone().sub(head.pos); if (mid.angleTo(e) / RAD < 5 && Math.abs(mid.length() - de) < .24) hit = H; } }
      if (hit) catchFruit(f, hit); else if (hb.visible && y0 >= hb.position.y + .06 && p.y <= hb.position.y + .15 && Math.hypot(p.x - hb.position.x, p.z - hb.position.z) < .185) catchFruit(f, null);
      else { const gy = ground(p.x, p.z) + f.r; if (p.y < gy) { p.y = gy; if (f.v.y < -.8) { f.v.y *= -.32; f.v.x += p.x * .5; f.v.z += p.z * .5; if (!f.b) { f.b = 1; K.thud(p); if (f.kind !== 'faul') { G.miss++; if (G.combo >= 5) pop('Serie vorbei', p.clone().add(V(0, .45, 0)), '#ffd9b0'); G.combo = 0; } } } else { f.st = 'lie'; f.t = 0; } } } }
    else if (f.st === 'fly') { const d = .1, k = clamp((f.t - d) / .62, 0, 1), to = W.basket.position.clone().add(basketTop(piles.length)); if (f.t < d && f.hold?.on) f.from.lerp(f.hold.palm, .5); if (f.kind === 'faul') { m.scale.multiplyScalar(1 - dt * 5); if (f.t > .5) f.dead = true; } else { p.copy(f.from).lerp(to, k); p.y += Math.sin(k * PI) * .34; m.rotation.x += dt * 7; if (k >= 1) { f.dead = true; if (piles.length < 52) { const c = fruitMesh(f.kind); c.position.copy(basketTop(piles.length)); c.rotation.set(Math.random() * 6, Math.random() * 6, 0); W.basket.add(c); piles.push(c); } K.plop(to); } } }
    else if (f.st === 'lie' && f.t > 7) f.dead = true;
    if ((f.st === 'fall' || f.st === 'lie') && bi < blobs.length) { const b = blobs[bi++], gy = ground(p.x, p.z), h = p.y - gy, s = .11 + h * .10; b.visible = true; b.position.set(p.x, gy + .03, p.z); b.scale.set(s, 1, s); b.material.opacity = clamp(1 - h * .27, .22, 1); }
  }
  G.list = G.list.filter(f => { if (f.dead) W.scene.remove(f.m); return !f.dead; });
  // Pfeil am Bildrand, wenn eine Frucht außerhalb des Blickfelds fällt
  arrow.visible = false; const o = G.list.find(f => (f.st === 'shake' || f.st === 'fall') && f.kind !== 'faul' && Math.abs(wrap(Math.atan2(-f.m.position.x, -f.m.position.z) / RAD - head.yaw)) > 36);
  if (o && live) { const l = wrap(Math.atan2(-o.m.position.x, -o.m.position.z) / RAD - head.yaw) > 0; arrow.visible = true; arrow.quaternion.copy(head.q); if (l) arrow.quaternion.multiply(Q4.setFromAxisAngle(V(0, 0, 1), PI)); arrow.position.set((l ? -1 : 1) * (.36 + Math.sin(now / 130) * .012), 0, -1).applyQuaternion(head.q).add(head.pos); }
}
function finish(){ G.mode = 'menu'; const rec = G.score > S.gbest; if (rec) { S.gbest = G.score; save(); } G.rec = rec; K.fanfare(); if (rec) for (let i = 0; i < 4; i++) sparkle(head.pos.clone().addScaledVector(head.f, 1.2), [1, .8, .3], 30, 2); openBoard('ende'); }

// ================= Tafel und Auswahl per Blick oder Fingertipp =================
const SETS = [['height', 'Körpergröße', 1, 100, 210, ' cm'], ['ipd', 'Augenabstand', .5, 54, 74, ' mm'], ['field', 'Bildgröße', 1, 45, 100, ' mm'], ['k1', 'Linsenausgleich', .02, 0, .7, ''], ['gfov', 'Kamerawinkel Hände', 2, 40, 120, '°'], ['lag', 'Handverzögerung', 10, 0, 200, ' ms']];
let si = 0, dwell = null, latch = null, back = 'start', discOn = false;
const val = () => { const [k, n, , , , u] = SETS[si]; let v = S[k]; if (k === 'gfov' && !v) v = ultra ? 104 : 67; return n + ': ' + String(+(+v).toFixed(2)).replace('.', ',') + u; };
const stars = () => G.score >= 1500 ? 'Meisterliche Ernte!' : G.score >= 800 ? 'Reiche Ernte!' : G.score >= 350 ? 'Schöne Ernte!' : 'Der Anfang ist gemacht.';
function pageDef(p){
  const two = (...b) => b.map(([id, t], i) => ({id, t, x:i % 2 ? 730 : 294, y:b.length > 4 ? 330 + Math.floor(i / 2) * 118 : 392 + Math.floor(i / 2) * 134, w:396, h:b.length > 4 ? 98 : 110}));
  if (p === 'start') return {t:'Obstgarten', s:['Fang die Früchte, bevor sie im Gras landen.', handState === 'bereit' ? 'Halte deine Hände vor dich.' : handState === 'lädt' ? 'Handerkennung lädt …' : 'Der Korb folgt deinem Blick.'], b:two(['play', 'Ernte (90 s)'], ['relax', 'Entspannt'], ['set', 'Einstellungen'], ['pass', 'Umgebung sehen'])};
  if (p === 'pause') return {t:'Pause', s:[], b:two(['go', 'Weiter'], ['play', 'Neu starten'], ['set', 'Einstellungen'], ['pass', 'Umgebung sehen'], ['center', 'Blick mittig'], ['endask', 'Beenden'])};
  if (p === 'ende') return {t:G.score + ' Punkte', s:[G.rec ? 'Neuer Rekord!  ' + stars() : stars() + '  Rekord: ' + S.gbest, G.n + ' gefangen  ·  ' + G.miss + ' verpasst  ·  beste Serie ' + G.best], b:two(['play', 'Noch einmal'], ['relax', 'Entspannt'], ['set', 'Einstellungen'], ['endask', 'Beenden'])};
  if (p === 'frage') return {t:'Garten verlassen?', s:['Zum Neustart musst du das Handy herausnehmen.'], b:two(['back', 'Bleiben'], ['quit', 'Beenden'])};
  return {t:'Einstellungen', s:[val()], b:[['prev', '‹', 160, 372, 150], ['minus', '−', 394, 372, 210], ['plus', '+', 630, 372, 210], ['next', '›', 864, 372, 150], ['sound', S.sound ? 'Ton: an' : 'Ton: aus', 200, 532, 290], ['reset', 'Standard', 512, 532, 290], ['back', 'Zurück', 824, 532, 290]].map(([id, t, x, y, w]) => ({id, t, x, y, w, h:112}))};
}
function openBoard(p, keep){ board.page = p; if (!keep) { const d = V(head.f.x, 0, head.f.z); if (d.lengthSq() < .01) d.set(0, 0, -1); d.normalize(); board.m.position.set(d.x * 1.75, head.pos.y - .04, d.z * 1.75); board.m.lookAt(head.pos.x, head.pos.y - .04, head.pos.z); } board.m.scale.setScalar(mono && innerHeight > innerWidth ? .68 : 1); board.m.visible = true; dwell = null; latch = keep ? latch : null; board.key = ''; }
function closeBoard(){ board.m.visible = false; board.page = ''; ret.visible = false; dwell = null; }
function paint(hot){ const d = pageDef(board.page), key = board.page + JSON.stringify(d) + (hot || ''); if (key === board.key) return; board.key = key; const {g} = board; g.clearRect(0, 0, 1024, 680); wood(g, 1024, 680, 34);
  g.shadowColor = 'rgba(255,235,190,.5)'; g.shadowOffsetY = 2; text(g, d.t, 512, 108, board.page === 'start' ? 104 : 84, '#43230a'); g.shadowColor = 'transparent'; g.shadowOffsetY = 0; d.s.forEach((t, i) => text(g, t, 512, (board.page === 'set' ? 236 : 200) + i * 52, board.page === 'set' ? 52 : 36, '#4a2a10', '600', 'system-ui,sans-serif'));
  for (const b of d.b) { const h = b.id === hot; g.beginPath(); g.roundRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 22); g.fillStyle = h ? '#ffd15c' : 'rgba(255,240,208,.86)'; g.fill(); g.lineWidth = h ? 7 : 4; g.strokeStyle = h ? '#8a4a08' : 'rgba(92,52,18,.75)'; g.stroke(); text(g, b.t, b.x, b.y + 2, b.t.length < 2 ? 76 : 42, '#3b1f08', '700', 'system-ui,sans-serif'); }
  board.btn = d.b; board.m.material.map.needsUpdate = true; }
function act(id){ K.click();
  if (id === 'play') startRound(false); else if (id === 'relax') startRound(true); else if (id === 'go') { closeBoard(); G.mode = G.prev || 'play'; }
  else if (id === 'set') { back = board.page; openBoard('set', true); } else if (id === 'endask') { back = board.page; openBoard('frage', true); } else if (id === 'back') openBoard(back === 'set' ? 'start' : back, true);
  else if (id === 'prev' || id === 'next') si = (si + (id === 'next' ? 1 : SETS.length - 1)) % SETS.length;
  else if (id === 'minus' || id === 'plus') { const [k, , st, lo, hi] = SETS[si]; if (k === 'gfov' && !S.gfov) S.gfov = ultra ? 104 : 67; S[k] = +clamp(S[k] + (id === 'plus' ? st : -st), lo, hi).toFixed(3); save(); if (k === 'field') makeRT(); }
  else if (id === 'sound') { S.sound = !S.sound; save(); K.setOn(S.sound); } else if (id === 'reset') { for (const [k] of SETS) if (k !== 'height') S[k] = DEF[k]; save(); makeRT(); }
  else if (id === 'center') { recenter(); updateHead(performance.now()); openBoard('pause'); } else if (id === 'pass') { if (stream) { pass.to = 1; pass.end = performance.now() + 12000; } } else if (id === 'quit') stop(); }
const REP = new Set(['minus', 'plus']), RAYC = new THREE.Raycaster();
function aim(mesh, from, dir){ RAYC.set(from, dir); mesh.updateMatrixWorld(); return RAYC.intersectObject(mesh, false)[0] || null; }
function menu(now){
  ret.visible = false; const wait = now < pass.end;
  if (board.m.visible && !wait) { // Blick auf die Tafel
    const h = aim(board.m, head.pos, head.f); let hot = null; const find = u => { const x = u.x * 1024, y = (1 - u.y) * 680; return board.btn.find(b => Math.abs(x - b.x) < b.w / 2 && Math.abs(y - b.y) < b.h / 2); };
    let b = h && find(h.uv), via = null; for (const H of HANDS) if (H.on) { const p = H.J[4].clone().add(H.J[8]).multiplyScalar(.5), r = aim(board.m, head.pos, p.sub(head.pos).normalize()), bb = r && find(r.uv); if (bb && H.click) { via = bb; H.click = false; } }
    if (via) { act(via.id); return; }
    if (h) { ret.visible = true; ret.position.copy(h.point).addScaledVector(head.f, -.02); ret.quaternion.copy(board.m.quaternion); ret.scale.setScalar(.085); if (latch && latch.distanceTo(h.point) > .09) latch = null; }
    if (b && !latch) { hot = b.id; if (!dwell || dwell.id !== b.id) dwell = {id:b.id, t:now, n:0}; const L = dwell.n ? 520 : 1250, k = (now - dwell.t) / L; ret.material.uniforms.k.value = k; if (k >= 1) { const rep = REP.has(b.id); latch = rep ? null : h.point.clone(); dwell = rep ? {id:b.id, t:now, n:1} : null; act(b.id); } } else { dwell = null; ret.material.uniforms.k.value = 0; }
    if (board.m.visible) paint(hot); disc.visible = false; discOn = false; return;
  }
  // Holzscheibe am Boden öffnet das Menü
  const can = (G.mode === 'play' || G.mode === 'count') && !wait; if (!can || head.pitch > -34) { disc.visible = discOn = false; dwell = null; return; }
  if (!discOn) { discOn = true; const d = V(-Math.sin(head.yaw * RAD), 0, -Math.cos(head.yaw * RAD)); disc.position.set(d.x * .62, head.pos.y - 1.0, d.z * .62); disc.lookAt(head.pos); } disc.visible = true;
  const h = aim(disc, head.pos, head.f); if (h) { ret.visible = true; ret.position.copy(h.point).addScaledVector(head.f, -.02); ret.quaternion.copy(disc.quaternion); ret.scale.setScalar(.07); if (!dwell || dwell.id !== 'disc') dwell = {id:'disc', t:now, n:0}; const k = (now - dwell.t) / 1100; ret.material.uniforms.k.value = k; if (k >= 1) { G.prev = G.mode; G.mode = 'menu'; K.click(); disc.visible = discOn = false; openBoard('pause'); } } else dwell = null;
}
function hudUpdate(dt){ const on = (G.mode === 'play' || G.mode === 'count') && pass.v < .5; hud.m.visible = on; if (!on) return; const d = wrap(head.yaw - hud.yaw); if (Math.abs(d) > 14) hud.yaw += (d - Math.sign(d) * 14) * Math.min(1, dt * 5); const a = hud.yaw * RAD, y = head.pos.y + .56; hud.m.position.set(-Math.sin(a) * 1.5, y, -Math.cos(a) * 1.5); hud.m.lookAt(head.pos);
  const l = Math.max(0, Math.ceil(G.len - G.t)), t = G.mode === 'count' ? (G.count > .99 ? String(Math.floor(G.count)) : 'Los!') : G.relax ? G.n + (G.n === 1 ? ' Frucht' : ' Früchte') : Math.floor(l / 60) + ':' + String(l % 60).padStart(2, '0'), key = t + G.score + '|' + G.combo; if (key === hud.key) return; hud.key = key; const {g} = hud; g.clearRect(0, 0, 768, 160); wood(g, 768, 160, 30);
  if (G.mode === 'count') text(g, t, 384, 84, 104, '#43230a'); else { text(g, t, 150, 84, G.relax ? 44 : 78, !G.relax && l <= 10 ? '#a01c08' : '#43230a'); text(g, String(G.score), 390, 84, 88, '#43230a'); const m = mult(); text(g, m > 1 ? m + '-fach' : 'Serie', 630, 56, m > 1 ? 48 : 34, m > 1 ? '#7d2600' : '#5a3512'); for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(566 + i * 32, 112, 11, 0, 7); g.fillStyle = i < (G.combo >= 20 ? 5 : G.combo % 5) ? '#ffc21a' : 'rgba(60,30,8,.35)'; g.fill(); } } hud.m.material.map.needsUpdate = true; }
function effects(dt){
  for (const o of pops) { o.t += dt; o.m.visible = o.t < 1.1; if (o.m.visible) { o.m.position.copy(o.p).add(V(0, .05 + o.t * .22, 0)); o.m.quaternion.copy(head.q); o.m.material.opacity = clamp((1.1 - o.t) * 3, 0, 1); o.m.scale.setScalar(clamp(o.t * 9, .3, 1) * (1 + .15 * Math.max(0, .25 - o.t))); } }
  const P = sparks.m.geometry.attributes.position, C = sparks.m.geometry.attributes.c; sparks.v.forEach((s, i) => { s.t += dt; if (s.t < .9) { s.v.y -= 1.4 * dt; s.p.addScaledVector(s.v, dt); } P.setXYZ(i, s.p.x, s.p.y, s.p.z); C.setXYZW(i, s.c[0], s.c[1], s.c[2], clamp(1 - s.t / .9, 0, 1)); }); P.needsUpdate = C.needsUpdate = true;
  fl.w = Math.max(0, fl.w - dt * 1.5); post.material.uniforms.uFlash.value.copy(fl);
  if (pass.to && performance.now() > pass.end) pass.to = 0; pass.v = clamp(pass.v + (pass.to ? dt : -dt) * 2.5, 0, 1);
}

// ================= Schleife =================
let running = false, lastT = 0, wait = 0, goodT = 0, fr = 0, slow = 0, fade = 0;
function step(now, dt){
  updateHead(now); if (!mono || stream) trackHands(now);
  if (wait) { const z = ori && innerWidth > innerHeight && head.pitch < 32 && head.pitch > -36; if (!z || now - wait < 5000) goodT = 0; else if (!goodT) goodT = now; else if (now - goodT > 1800) { wait = 0; recenter(); updateHead(now); openBoard('start'); K.beep(true); } }
  else { game(dt, now); menu(now); hudUpdate(dt); }
  drawGloves(); effects(dt); W.update(dt, head.pos); fade = Math.min(1, fade + dt * .8); post.material.uniforms.uFade.value = fade; K.listener(head.pos, head.f, head.u); if (fr % 20 === 0) K.tick();
}
function frame(now){
  if (!running) return; requestAnimationFrame(frame); fr++; const raw = (now - lastT) / 1000; lastT = now; const dt = clamp(raw, .001, .05); step(now, dt); if (!running) return; draw();
  // Auflösung an die Leistung des Handys anpassen
  if (fr > 90 && raw < .3) { slow = slow * .97 + raw * .03; if (fr % 60 === 0) { if (slow > .024 && q > .46) { q = Math.max(.46, q - .08); makeRT(); } else if (slow > .024 && W.grass.count > 4000) W.grass.count = Math.floor(W.grass.count * .75); else if (slow < .0176 && q < .8 && fr % 600 === 0) { q += .05; makeRT(); } } }
}
let wake = null, busy = false; const inUse = () => mono || performance.now() - movedT < 60000;
async function keep(){ // Bildschirm nur bei Benutzung anlassen; danach greift die normale Sperre
  if (!running || document.visibilityState !== 'visible') return; if (!inUse()) { try { wake?.release(); } catch(e) {} wake = null; return; } if (wake || busy || !navigator.wakeLock) return; busy = true; try { const w = await navigator.wakeLock.request('screen'); if (!running) w.release(); else { wake = w; w.addEventListener('release', () => { wake = null; }); } } catch(e) {} busy = false; }
let healing = false; async function heal(){ if (!running || document.visibilityState !== 'visible') return; keep(); K.heal(); if (healing || mono) return; const t = stream?.getVideoTracks()[0]; if (!t || t.readyState === 'ended') { healing = true; closeCam(); await openCam(); if (!running) closeCam(); healing = false; } else if (video.paused) video.play().catch(() => {}); }
setInterval(heal, 2000); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') heal(); else { K.suspend(); if (running && (G.mode === 'play' || G.mode === 'count')) { G.prev = G.mode; G.mode = 'menu'; openBoard('pause'); } } });
async function play(m){
  $('msg').textContent = ''; $('go').disabled = $('mono').disabled = true; mono = m; movedT = performance.now(); K.start(S.sound);
  const fail = t => { $('msg').textContent = t; $('go').disabled = $('mono').disabled = false; $('load').style.display = 'none'; };
  const o = await askOri(); if (!o && !m) return fail('Ohne Bewegungssensor geht es nicht. Schließe die App, öffne sie neu und erlaube den Zugriff.');
  let camOK = true; if (!m) { camOK = await openCam(); if (!camOK) $('msg').textContent = 'Ohne Kamera spielst du mit dem Korb.'; else loadHands(); }
  try { initGL(); if (!W) { $('load').style.display = 'grid'; await new Promise(r => setTimeout(r, 30)); W = await buildWorld(R3, (p, t) => { $('bar').firstElementChild.style.width = p * 100 + '%'; $('lt').textContent = 'Der Garten wächst … ' + t; }); initThings(); for (const s of W.slots) { hang(s, ['apfel', 'gruen', 'birne', 'pflaume', 'pfirsich', 'apfel'][Math.floor(Math.random() * 6)]); s.grow = 1; } } } catch(e) { console.error(e); return fail('Grafikfehler: ' + e.message); }
  $('load').style.display = 'none'; $('setup').style.display = 'none'; $('vr').style.display = 'block'; $('go').disabled = $('mono').disabled = false; running = true; fr = 0; fade = 0; slow = .016; pass.v = pass.to = pass.end = 0; G.mode = 'menu'; size(); updateHead(performance.now());
  if (m) { wait = 0; recenter(); head.q.identity(); updateHead(performance.now()); openBoard('start'); } else { closeBoard(); wait = performance.now(); goodT = 0; }
  keep(); lastT = performance.now(); if (!window.VR_STILL) requestAnimationFrame(frame);
}
function stop(){ running = false; save(); closeCam(); K.suspend(); closeBoard(); for (const f of G.list) W.scene.remove(f.m); G.list = []; G.mode = 'menu'; try { wake?.release(); } catch(e) {} wake = null; for (const i of ['vr', 'quit', 'rot']) $(i).style.display = 'none'; $('setup').style.display = 'block'; }
$('go').addEventListener('click', () => play(false)); $('mono').addEventListener('click', () => play(true)); $('quit').addEventListener('click', stop);
// Finger: ziehen zum Umsehen (nur ohne Brille und Sensor), Doppeltipp zeigt „Beenden“
let lt = 0, qt = 0, dg = null; $('vr').addEventListener('pointerdown', e => { const n = performance.now(); if (n - lt < 350) { $('quit').style.display = 'block'; clearTimeout(qt); qt = setTimeout(() => $('quit').style.display = 'none', 4000); } lt = n; dg = [e.clientX, e.clientY];
  if (mono && board.m.visible) { const c = cams[0], r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), c); const h = r.intersectObject(board.m)[0]; if (h) { const x = h.uv.x * 1024, y = (1 - h.uv.y) * 680, b = board.btn.find(b => Math.abs(x - b.x) < b.w / 2 && Math.abs(y - b.y) < b.h / 2); if (b) act(b.id); } } });
$('vr').addEventListener('pointermove', e => { if (!dg || !mono) return; const k = .22, dx = (e.clientX - dg[0]) * k, dy = (e.clientY - dg[1]) * k; dg = [e.clientX, e.clientY]; if (ori) yaw0 -= dx; else { drag.yaw += dx; drag.pitch = clamp(drag.pitch + dy, -85, 85); } });
for (const e of ['pointerup', 'pointercancel']) $('vr').addEventListener(e, () => dg = null);
window.__o = {S, G, HANDS, head, drag, get board(){ return board; }, step, draw, act, onHands, pass, get W(){ return W; }, get R3(){ return R3; }, get wait(){ return wait; }, get running(){ return running; }, get hb(){ return headBasket; }, setTracker(t){ tracker = t; handState = 'bereit'; }, get wake(){ return !!wake; }};
