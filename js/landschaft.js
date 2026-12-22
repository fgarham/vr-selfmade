// Sommerblick: echte Rundumfotos mit räumlicher Tiefe, Wind, ziehenden Wolken und Naturklängen. Nur umsehen, nicht laufen.
import * as THREE from './three.module.min.js';
import {launch, head, S, save, vr, fx, drag, openBoard, closeBoard, two, recenter, step, draw, act, clamp, lerp, smooth, RAD, wrap} from './brille.js';
import * as K from './klang.js';
import {ORTE, AW, AH, holen, bild, note, klar, lesen} from './foto.js';
const PI = Math.PI, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const G = {on:false, ort:0, load:'', busy:false, t:0}; let W, scene, dome, mat, fluff, birds;

// ---------- Welt ----------
const NU = 384, NV = 192;
function formen(tief, u0){ const p = dome.geometry.attributes.position; let k = 0; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const u = i / NU, v = j / NV, a = (u - u0) * 2 * PI, e = (.5 - v) * PI, r = tief(u, clamp(v, .001, .999)); p.setXYZ(k++, Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r, -Math.cos(a) * Math.cos(e) * r); } p.needsUpdate = true; }
const U = {uF:{value:null}, uM:{value:null}, uT:{value:0}, uU0:{value:0}, uW:{value:1}, uCl:{value:1}, uSh:{value:0}, uSun:{value:V()}, uPix:{value:.001}};
function weltBauen(){ scene = new THREE.Scene(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NU + 1) * (NV + 1) * 3), 3)); const ix = []; for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); } g.setIndex(ix);
  mat = new THREE.ShaderMaterial({uniforms:U, side:THREE.DoubleSide, vertexShader:'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader:`precision highp float;varying vec3 vP;uniform sampler2D uF,uM;uniform float uT,uU0,uW,uCl,uSh;uniform vec3 uSun;uniform float uPix;
    float h1(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*4375.85);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
    void main(){vec3 d=normalize(vP);float r=length(vP);
      vec2 uv=vec2(uU0+atan(d.x,-d.z)/6.2831853,acos(clamp(d.y,-1.,1.))/3.14159265);
      vec4 m=textureLod(uM,uv,0.);float ce=max(.12,sqrt(max(0.,1.-d.y*d.y)));vec2 dx=vec2(uPix/6.2831853/ce,0.),dy=vec2(0.,uPix/3.14159265); // Bildschärfe aus dem Blickwinkel
      // Wind: Böen laufen über die Wiese, Blätter und Halme zittern um wenige Zentimeter
      float gust=.35+.9*vn(vP.xz*.09+vec2(uT*.32,uT*.13))+.25*sin(uT*.5+vP.x*.1);
      float tree=smoothstep(-.02,.06,d.y),am=(tree>0.?mix(.006,.024,tree):.004+.004*smoothstep(3.,12.,r))*m.g*gust*uW;
      vec3 q=vP*mix(5.,2.6,tree);vec2 s=vec2(sin(uT*2.3+q.x+q.y*.7)+.6*sin(uT*3.7+q.z*1.7-q.y*1.3),.5*sin(uT*2.9+q.z+q.x*.6)+.35*sin(uT*4.3+q.y*1.9))*am/max(r,1.5);
      // Wolken ziehen langsam
      s.x+=m.r*uCl*.01745*sin(uT*.0105);s.y+=m.r*uCl*.0035*sin(uT*.008+1.);
      vec2 w=uv+vec2(s.x/6.2831853/ce,s.y/3.14159265);
      vec3 c=textureGrad(uF,w,dx,dy).rgb;
      c*=1.+m.g*uW*.07*(vn(vP.xz*.35+vec2(uT*.9,uT*.3))-.5)*2.;
      float cs=smoothstep(.45,.75,vn(vP.xz*.035+vec2(uT*.05,uT*.02)));c*=1.-uSh*cs*(1.-m.b);
      float k=max(dot(d,uSun),0.);c+=vec3(1.,.93,.78)*(pow(k,1500.)*.6+pow(k,60.)*.05)*(.35+.65*m.b);
      if(!(dot(abs(c),vec3(1.))<100.))c=vec3(.4,.6,.8);
      gl_FragColor=vec4(c,1.);}`}); dome = new THREE.Mesh(g, mat); dome.frustumCulled = false; dome.onBeforeRender = (R, sc, cam) => { U.uPix.value = 1.7 * Math.tan(cam.fov * RAD / 2) / (R.getRenderTarget()?.height || innerHeight); mat.uniformsNeedUpdate = true; }; scene.add(dome);
  // Schwebende Samen im Gegenlicht: nah am Betrachter, dadurch deutlich räumlich
  { const n = 90, p = new Float32Array(n * 3), a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { p.set([Math.random() * 12, Math.random() * 3.6, Math.random() * 12], i * 3); a.set([Math.random() * 6.3, .5 + Math.random()], i * 2); } const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(p, 3)); fg.setAttribute('a', new THREE.BufferAttribute(a, 2));
    fluff = new THREE.Points(fg, new THREE.ShaderMaterial({transparent:true, depthWrite:false, uniforms:{uT:U.uT, uW:U.uW, uSun:U.uSun, uN:{value:1}, uH:{value:900}}, vertexShader:`attribute vec2 a;uniform float uT,uW,uN,uH;uniform vec3 uSun;varying float vA;void main(){vec3 p=position;p.x+=uT*.16*a.y*(.4+uW*.6);p.z+=uT*.07*a.y;p.y+=sin(uT*.35*a.y+a.x)*.25;p.x=mod(p.x,12.)-6.;p.z=mod(p.z,12.)-6.;p.y=mod(p.y,3.6)-1.45;p.xz+=.12*vec2(sin(uT*.8+a.x),cos(uT*.7+a.x*2.));vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;float l=length(p);gl_PointSize=clamp(uH*.0075*a.y/max(.3,-v.z),1.5,14.);vA=smoothstep(.7,1.3,l)*(1.-smoothstep(4.,6.,l))*(.28+.6*pow(max(dot(normalize(p),uSun),0.),6.))*step(fract(a.x*7.3),uN);}`, fragmentShader:'varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;float k=(1.-smoothstep(.1,1.,r))*.75+.25*(1.-smoothstep(0.,.35,r));gl_FragColor=vec4(vec3(1.,.98,.92),k*vA);}'})); fluff.frustumCulled = false; fluff.renderOrder = 5; scene.add(fluff); }
  // Vögel in der Ferne
  { const n = 6, P = [], A = []; for (let i = 0; i < n; i++) { const w = [[0, 0, -.22], [0, 0, .20], [.5, 0, .04], [0, 0, -.22], [-.5, 0, .04], [0, 0, .20], [.5, 0, .04], [.98, 0, .22], [.42, 0, -.09], [-.5, 0, .04], [-.42, 0, -.09], [-.98, 0, .22]]; for (const v of w) { P.push(...v); A.push(i); } } const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bg.setAttribute('i', new THREE.Float32BufferAttribute(A, 1));
    birds = new THREE.Mesh(bg, new THREE.ShaderMaterial({side:THREE.DoubleSide, uniforms:{uT:U.uT, uR:{value:0}}, vertexShader:`attribute float i;uniform float uT,uR;void main(){float k=i*1.7+.4,sp=mix(.16+.03*fract(i*.37),.055,uR),R=mix(26.+9.*fract(i*.61),30.+7.*i,uR),a=uT*sp+k;vec3 c=vec3(sin(k*2.1)*42.,mix(30.,44.,uR)+7.*sin(uT*.21+k),-cos(k*2.1)*42.-18.);
      vec3 p=position*mix(.55,1.15,uR);float f=mix(sin(uT*15.+k*3.)*smoothstep(-.2,.5,sin(uT*.9+k)),.12+.05*sin(uT*.8+k),uR);p.y+=abs(p.x)*f*.75;float b=.45;p.xy=mat2(cos(b),sin(b),-sin(b),cos(b))*p.xy;float h=-a;p.xz=mat2(cos(h),sin(h),-sin(h),cos(h))*p.xz;c+=R*vec3(cos(a),0.,sin(a));if(uR>.5&&i>1.5)p*=0.;gl_Position=projectionMatrix*viewMatrix*vec4(c+p,1.);}`, fragmentShader:'void main(){gl_FragColor=vec4(.035,.04,.05,1.);}'})); birds.frustumCulled = false; scene.add(birds); }
  return {scene}; }
async function ort(i, R3, prog){ const o = ORTE[i], blob = await holen(o, p => prog(p * .86, 'Foto „' + o.n + '“ wird geladen … ' + Math.round(p * 100) + ' %')); await prog(.9, 'Die Tiefe entsteht …'); U.uF.value?.dispose(); U.uF.value = null; const img = await bild(blob, R3).catch(() => { throw klar('Das Foto ließ sich nicht öffnen. Versuch es noch einmal.'); });
  const {m, tief} = lesen(img, o); await prog(.95, 'Gleich geht es los …'); const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = Math.min(8, R3.capabilities.getMaxAnisotropy()); t.needsUpdate = true; R3.initTexture(t); { const g = {width:img.width, height:img.height}; img.close?.(); t.image = g; }
  U.uM.value?.dispose(); const mt = new THREE.DataTexture(m, AW, AH); mt.wrapS = THREE.RepeatWrapping; mt.magFilter = mt.minFilter = THREE.LinearFilter; mt.needsUpdate = true; U.uM.value = mt; U.uF.value = t;
  formen(tief, o.u0); const a = (o.sun[0] - o.u0) * 2 * PI, e = o.sun[1] * RAD; U.uSun.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); U.uU0.value = o.u0; U.uCl.value = o.cloud; U.uSh.value = o.shade; fluff.material.uniforms.uN.value = o.fluff; birds.material.uniforms.uR.value = o.raptor; G.ort = i; S.land = i; save(); app.grade = o.grade; G.new = true; K.setMood(o.mood); setTimeout(() => { if (vr.running && note() === 'versuch') note('ok'); }, 3000); }

const pct = v => Math.round(v * 100) + ' %', mm = v => String(+(+v).toFixed(2)).replace('.', ',');
const app = {photo:true, free:true, low:-50, q:1, qmax:1.12, grade:[1, 1, 1],
  async build(R, p){ if (!W) W = weltBauen(); await ort(clamp(S.land | 0, 0, 1), R, p); return W; },
  ready(){ G.on = false; head.base.set(0, -.05, .07); },
  step(now, dt){ G.t += dt; U.uT.value = G.t; U.uW.value = S.lwind; if (drag.key) drag.yaw = wrap(drag.yaw + drag.key * dt * 60); fluff.material.uniforms.uH.value = vr.mono ? innerHeight : 900; K.listener(head.pos, head.f, V(0, 1, 0).applyQuaternion(head.q)); K.tick(); },
  playing:() => G.on, pause(){ G.on = false; }, lighter(){ fluff.visible = false; }, audio(){ K.start(S.sound); K.setMood(ORTE[clamp(S.land | 0, 0, 1)].mood); }, click:K.click, heal:K.heal, hush:K.suspend, sound:K.setOn,
  sets:[{k:'lwind', n:'Wind', st:.25, lo:0, hi:2, f:v => v ? pct(v) : 'aus'}, {k:'ipd', n:'Augenabstand', st:.5, lo:54, hi:74, f:v => mm(v) + ' mm'}, {k:'field', n:'Bildgröße', st:1, lo:45, hi:100, f:v => v + ' mm'}, {k:'k1', n:'Linsenausgleich', st:.02, lo:0, hi:.7, f:mm}],
  act(id){ if (id === 'go') { G.on = true; closeBoard(); } else if (id === 'place' && !G.busy) { G.busy = true; G.load = ''; openBoard('lade', true); const alt = G.ort; ort(1 - alt, vr.R3, async (p, t) => { G.load = t; await new Promise(r => setTimeout(r, 30)); }).then(() => { fx.fade = 0; vr.setGrade?.(app.grade); openBoard('start', true); }).catch(e => { G.load = ''; console.error(e); if (U.uF.value) openBoard('fehler', true); else ort(alt, vr.R3, async () => {}).then(() => openBoard('fehler', true), () => openBoard('fehler', true)); }).finally(() => { G.busy = false; }); } },
  page(p){ const o = ORTE[G.ort], x = ORTE[1 - G.ort].n; if (p === 'lade') return {t:'Moment …', s:[G.load, '', 'Bitte die Brille aufbehalten.'], b:[]}; if (p === 'fehler') return {t:'Nicht geladen', s:['Das andere Foto war nicht erreichbar.', 'Prüfe das WLAN oder bleib noch hier.'], b:two(['go', 'Hier bleiben'], ['place', 'Noch einmal'])};
    if (p === 'pause') return {t:o.n, s:[], b:two(['go', 'Weiter'], ['place', x], ['set', 'Einstellungen'], ['endask', 'Beenden'], ['center', 'Blick mittig'])};
    return {t:o.n, s:['Schau dich in Ruhe um, auch nach hinten.', 'Menü: nach unten zu den Füßen schauen.'], b:two(['go', 'Umsehen'], ['place', x], ['set', 'Einstellungen'], ['endask', 'Beenden'])}; } };
launch(app); window.__l = {G, S, U, head, drag, vr, step, draw, act, ORTE, app, get dome(){ return dome; }};
