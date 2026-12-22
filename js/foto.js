// Rundumfotos: laden, speichern und auswerten (Himmel, Grün, Entfernung)
const RAD = Math.PI / 180, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, wrap = a => ((a % 360) + 540) % 360 - 180, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const EYE = 1.65, SKY = 220, AW = 1024, AH = 512;
const FOTO = id => 'https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/' + id + '.jpg';
// far: [Bildstelle 0..1, Entfernung in Metern], abgelesen an der Stelle, wo Büsche und Bäume den Boden berühren
export const ORTE = [
  {id:'meadow_2', n:'Sommerwiese', by:'Sergej Majboroda', mb:51.2, u0:.36, sun:[.6003, 27], grade:[1.10, 1.08, 1.0], cloud:1.6, shade:0, fluff:1, raptor:0,
    far:[[0, 22], [.03, 22], [.05, 28], [.12, 27], [.14, 36], [.28, 42], [.31, 75], [.37, 75], [.385, 42], [.47, 38], [.485, 12], [.55, 9.8], [.63, 11], [.665, 16], [.70, 17], [.715, 14.5], [.85, 14.5], [.88, 19], [1, 22]], mood:{wind:.8, bee:.7, far:3, gap:1, cric:1}},
  {id:'golden_gate_hills', n:'Hochland', by:'Dimitrios Savva, Jarod Guest', mb:42.4, frei:13, u0:.42, sun:[.6003, 42], grade:[1.06, 1.06, 1.0], cloud:4, shade:.13, fluff:.35, raptor:1,
    far:[[0, 90], [.28, 110], [.45, 170], [1, 150]], mood:{wind:1.7, bee:0, far:3, gap:2.2, cric:.6}}];
// ---------- Foto holen: einmal laden, danach aus dem Speicher des Browsers ----------
export const klar = t => Object.assign(new Error(t), {klar:true});
export async function holen(o, prog){ const url = FOTO(o.id); let ca = null; try { ca = await caches.open('vr-fotos'); const r = await ca.match(url); if (r) { prog(1); return await r.blob(); } } catch(e) {}
  const ab = new AbortController(); let dog; const pet = () => { clearTimeout(dog); dog = setTimeout(() => ab.abort(), 30000); }; pet();
  try { const r = await fetch(url, {signal:ab.signal, mode:'cors', credentials:'omit'}); if (!r.ok) throw 0; const all = +r.headers.get('content-length') || o.mb * 1e6, parts = [], rd = r.body.getReader(); let n = 0; for (;;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); n += value.length; prog(Math.min(.99, n / all)); pet(); }
    const b = new Blob(parts, {type:'image/jpeg'}); try { await ca?.put(url, new Response(b)); } catch(e) {} return b; }
  catch(e) { throw klar('Das Foto ließ sich nicht laden. Prüfe die Internetverbindung (am besten WLAN) und versuch es noch einmal.'); } finally { clearTimeout(dog); } }
export const note = v => { try { if (v === undefined) return localStorage.getItem('vrFotoGr'); localStorage.setItem('vrFotoGr', v); } catch(e) { return null; } };
addEventListener('pagehide', () => { if (note() === 'versuch') note('ok'); }); // normales Verlassen ist kein Absturz
// Volle Auflösung (8192 × 4096). Brach das Laden beim letzten Mal ab, nimmt die App beim nächsten Start die halbe.
export async function bild(blob, R3){ const max = R3.capabilities.maxTextureSize; if (note() === 'versuch') note('klein'); const klein = max < 8192 || note() === 'klein'; if (!klein) note('versuch');
  try { if (!klein) { const b = await createImageBitmap(blob); if (b.width >= 2048) return b; } } catch(e) { note('klein'); }
  try { const b = await createImageBitmap(blob, {resizeWidth:4096, resizeHeight:2048, resizeQuality:'high'}); if (b.width === 4096) return b; b.close(); } catch(e) {}
  const im = new Image(), u = URL.createObjectURL(blob); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = 4096; c.height = 2048; c.getContext('2d').drawImage(im, 0, 0, 4096, 2048); URL.revokeObjectURL(u); return c; }

// ---------- Aus dem Foto lesen: Was ist Himmel, was ist Grün, wie weit ist es weg? ----------
function blur(a, r){ const n = AW * AH, t = new Float32Array(n), k = 1 / (2 * r + 1); for (let y = 0; y < AH; y++) { const o = y * AW; let s = 0; for (let i = -r; i <= r; i++) s += a[o + ((i + AW) % AW)]; for (let x = 0; x < AW; x++) { t[o + x] = s * k; s += a[o + (x + r + 1) % AW] - a[o + (x - r + AW) % AW]; } }
  const q = new Float32Array(n), cy = y => clamp(y, 0, AH - 1) * AW; for (let x = 0; x < AW; x++) { let s = 0; for (let i = -r; i <= r; i++) s += t[cy(i) + x]; for (let y = 0; y < AH; y++) { q[y * AW + x] = s * k; s += t[cy(y + r + 1) + x] - t[cy(y - r) + x]; } } return q; }
const weit = (o, u) => { const F = o.far; u = ((u % 1) + 1) % 1; for (let i = 1; i < F.length; i++) if (u <= F[i][0]) return lerp(F[i - 1][1], F[i][1], smooth(F[i - 1][0], F[i][0], u)); return F[0][1]; };
export function lesen(img, o){ const c = document.createElement('canvas'); c.width = AW; c.height = AH; const g = c.getContext('2d', {willReadFrequently:true}); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, AW, AH); const d = g.getImageData(0, 0, AW, AH).data, n = AW * AH, sky = new Float32Array(n), gr = new Float32Array(n);
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) { const i = y * AW + x, r = d[i * 4], q = d[i * 4 + 1], b = d[i * 4 + 2], l = r * .3 + q * .59 + b * .11, el = 90 - (y + .5) / AH * 180;
    sky[i] = el > 0 && (el > (o.frei || 62) || (b > q * .97 && (b - r > 42 || l > 135)) || l > 225) ? 1 : 0; gr[i] = (1 - sky[i]) * clamp((q - Math.max(r * .97, b)) / 16, 0, 1); }
  const s1 = blur(sky, 1), s8 = blur(blur(sky, 9), 9), g3 = blur(blur(gr, 3), 3), m = new Uint8Array(n * 4), [su, se] = o.sun;
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) { const i = y * AW + x, el = 90 - (y + .5) / AH * 180, da = wrap(((x + .5) / AW - su) * 360) * Math.cos(se * RAD), ds = Math.hypot(da, el - se); m[i * 4] = 255 * smooth(.72, 1, s8[i]) * smooth(3, 16, el) * smooth(6, 20, ds) * (1 - smooth(66, 84, el)); m[i * 4 + 1] = 255 * g3[i]; m[i * 4 + 2] = 255 * s1[i]; m[i * 4 + 3] = 255; }
  // Tiefe je Blickrichtung: Boden als Ebene, darüber Pflanzen und Hügel in ihrer Entfernung, dahinter der Himmel
  const tief = (u, v) => { const el = (90 - v * 180) * RAD, D = weit(o, u), x = Math.min(AW - 1, Math.floor((((u % 1) + 1) % 1) * AW)), y = clamp(Math.floor(v * AH), 0, AH - 1), i = y * AW + x; if (el < 0) return Math.min(EYE / Math.sin(-el), D / Math.cos(el)); const s = s1[i], rund = D * (1.10 - .2 * smooth(0, 1, 1 - s8[i])); return s > .5 ? SKY : Math.min(SKY * .9, rund / Math.max(.35, Math.cos(el))); };
  return {m, tief}; }

