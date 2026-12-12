// =====================================================================
//  KENAPA-ADA SHORTS — toon 3D engine (Three.js) — browser side
//  Meniru gaya referensi: karakter kepala bulat + badan kapsul, outline
//  tebal ungu-tua, toon shading 3 tingkat, cahaya matahari hangat keras,
//  bayangan jendela, grading oranye-coklat, vignette berat, grain, debu.
// =====================================================================
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// MODE: "3d" (default, PBR + wajah 3D + AO + DOF + teks/ikon/partikel 3D) atau "toon" (tampilan referensi lama)
let STYLE3D = true, OUTLINE3D = 0;

const W = window.RENDER_W || 720, H = window.RENDER_H || 1280;   // render 3D
const OW = 1080, OH = 1920;                                       // output
const INK = 0x1c1022;            // warna garis outline (ungu-hitam)
const INK_CSS = '#1c1022';
const SKIN = '#f2e4c4';          // krem kepala

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.UnsignedByteType });
rt.texture.colorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, W / H, 0.05, 200);

// ---------------------------------------------------------------- materials
const grad = (() => {
  const d = new Uint8Array([150, 150, 150, 255, 205, 205, 205, 255, 240, 240, 240, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const matCache = {};
function toon(color, extra = {}) {
  const k = color + JSON.stringify(extra);
  if (!extra.map && matCache[k]) return matCache[k];
  const m = STYLE3D
    ? new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.6, metalness: 0.0, envMapIntensity: 0.55, ...extra })
    : new THREE.MeshToonMaterial({ color: new THREE.Color(color), gradientMap: grad, ...extra });
  if (!extra.map) matCache[k] = m;
  return m;
}
const outlineMat = (th) => {
  const m = new THREE.ShaderMaterial({
    uniforms: { th: { value: th } },
    vertexShader: `uniform float th; void main(){ vec3 p = position + normal*th; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0);} `,
    fragmentShader: `void main(){ gl_FragColor = vec4(${Math.pow(((INK >> 16) & 255) / 255,2.2)},${Math.pow(((INK >> 8) & 255) / 255,2.2)},${Math.pow((INK & 255) / 255,2.2)},1.0);} `,
    side: THREE.BackSide,
  });
  return m;
};
const OUT = { s: outlineMat(0.011), m: outlineMat(0.018), l: outlineMat(0.026) };

// mesh + outline (normal-extrusion, untuk bentuk bulat)
function mk(geo, color, { out = 'm', shadow = true, recv = true, mat } = {}) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, mat || toon(color));
  m.castShadow = shadow; m.receiveShadow = recv;
  g.add(m);
  if (out && (!STYLE3D || OUTLINE3D)) { const o = new THREE.Mesh(geo, OUT[out]); g.add(o); }
  g.userData.mesh = m;
  return g;
}
// kotak + outline (scale-based, rapi di sudut)
function box(w, h, d, color, { out = 0.018, mat, shadow = true, recv = true } = {}) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat || toon(color)); m.castShadow = shadow; m.receiveShadow = recv; g.add(m);
  if (out && (!STYLE3D || OUTLINE3D)) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w + out * 2, h + out * 2, d + out * 2),
      new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
    g.add(o);
  }
  g.userData.mesh = m;
  return g;
}
function cyl(rt_, rb, h, color, opt = {}) { return mk(new THREE.CylinderGeometry(rt_, rb, h, 40), color, opt); }
function sph(r, color, opt = {}) { return mk(new THREE.SphereGeometry(r, 40, 28), color, opt); }

// ---------------------------------------------------------------- canvas textures
function canvasTex(w, h, draw, { repeat, nearest } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
function rnd(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// papan kayu: garis papan horizontal + paku + serat
function woodTex(base = '#8a3f1e', { planks = 6, vertical = false, seed = 7, nails = true } = {}) {
  return canvasTex(512, 512, (x, w, h) => {
    const r = rnd(seed);
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      const c = new THREE.Color(base); c.offsetHSL(0, 0, (r() - 0.5) * 0.06);
      x.fillStyle = '#' + c.getHexString(); x.fillRect(0, i * ph, w, ph);
      x.strokeStyle = 'rgba(40,12,5,0.35)'; x.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) { const yy = i * ph + r() * ph; x.beginPath(); x.moveTo(r() * w * 0.5, yy); x.lineTo(w * (0.5 + r() * 0.5), yy + (r() - 0.5) * 4); x.stroke(); }
      x.fillStyle = INK_CSS; x.fillRect(0, i * ph - 2, w, 4);
      const jx = r() * w; x.fillRect(jx, i * ph, 4, ph);
      if (nails) { x.beginPath(); x.arc(jx + 18, i * ph + ph / 2, 5, 0, 7); x.fill(); x.beginPath(); x.arc(jx - 14, i * ph + ph / 2, 5, 0, 7); x.fill(); }
    }
    if (vertical) { const d = x.getImageData(0, 0, w, h); x.putImageData(d, 0, 0); }
  });
}
function brickTex(base = '#d9c7a0') {
  return canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    const r = rnd(3); const bh = 42, bw = 128;
    for (let row = 0; row * bh < h; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col * bw < w; col++) {
        const c = new THREE.Color(base); c.offsetHSL(0, 0, (r() - 0.5) * 0.07);
        x.fillStyle = '#' + c.getHexString(); x.fillRect(col * bw + off, row * bh, bw, bh);
        x.strokeStyle = 'rgba(60,40,20,0.45)'; x.lineWidth = 3; x.strokeRect(col * bw + off, row * bh, bw, bh);
      }
    }
  });
}
function grassTex() {
  return canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = '#4f8a2a'; x.fillRect(0, 0, w, h);
    const r = rnd(11); x.strokeStyle = 'rgba(30,70,15,0.7)'; x.lineWidth = 3;
    for (let i = 0; i < 160; i++) { const px = r() * w, py = r() * h; x.beginPath(); x.moveTo(px - 6, py - 8); x.lineTo(px, py); x.lineTo(px + 6, py - 8); x.stroke(); }
  });
}
function textTex(lines, { bg = '#f3c64a', fg = '#c0281e', w = 512, h = 256, border = true, font = '900 70px Poppins' } = {}) {
  return canvasTex(w, h, (x) => {
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    if (border) { x.strokeStyle = INK_CSS; x.lineWidth = 14; x.strokeRect(7, 7, w - 14, h - 14); }
    x.fillStyle = fg; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
    lines.forEach((l, i) => x.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * parseInt(font.match(/(\d+)px/)[1]) * 1.1));
  });
}

// ---------------------------------------------------------------- faces
// Wajah digambar 2D di patch bola depan kepala — ekspresi seperti referensi.
function drawFace(x, expr, s) {
  const S = 512; x.clearRect(0, 0, S, S);
  x.strokeStyle = INK_CSS; x.fillStyle = INK_CSS; x.lineCap = 'round'; x.lineJoin = 'round';
  const L = 196, R = 316, EY = 250, MY = 345;
  const dotEye = (cx, cy, rx = 17, ry = 24) => { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); };
  const brow = (cx, cy, ang, len = 46) => { x.lineWidth = 11; x.beginPath(); x.moveTo(cx - len / 2 * Math.cos(ang), cy - len / 2 * Math.sin(ang)); x.lineTo(cx + len / 2 * Math.cos(ang), cy + len / 2 * Math.sin(ang)); x.stroke(); };
  const sweat = () => { x.fillStyle = '#5fb3e6'; x.strokeStyle = INK_CSS; x.lineWidth = 5; x.beginPath(); x.moveTo(380, 160); x.quadraticCurveTo(410, 215, 392, 228); x.quadraticCurveTo(360, 232, 368, 205); x.closePath(); x.fill(); x.stroke(); x.fillStyle = INK_CSS; };
  const squig = (y, w = 110) => { x.lineWidth = 9; x.beginPath(); for (let i = 0; i <= 6; i++) { const px = 256 - w / 2 + i * w / 6; const py = y + (i % 2 ? -12 : 12); i ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); };
  switch (expr) {
    case 'smile': dotEye(L, EY); dotEye(R, EY); x.lineWidth = 10; x.beginPath(); x.arc(256, MY - 40, 52, 0.25 * Math.PI, 0.75 * Math.PI); x.stroke(); break;
    case 'happy': // ^^ + mulut terbuka
      x.lineWidth = 11; [L, R].forEach(cx => { x.beginPath(); x.arc(cx, EY + 12, 30, 1.15 * Math.PI, 1.85 * Math.PI); x.stroke(); });
      x.beginPath(); x.moveTo(200, MY - 20); x.quadraticCurveTo(256, MY + 70, 312, MY - 20); x.closePath(); x.fillStyle = '#5a1020'; x.fill(); x.stroke();
      x.fillStyle = '#e45a6a'; x.beginPath(); x.ellipse(256, MY + 18, 26, 12, 0, 0, 7); x.fill(); x.fillStyle = INK_CSS; break;
    case 'content': // ^^ senyum tipis
      x.lineWidth = 11; [L, R].forEach(cx => { x.beginPath(); x.arc(cx, EY + 12, 30, 1.15 * Math.PI, 1.85 * Math.PI); x.stroke(); });
      x.lineWidth = 10; x.beginPath(); x.arc(256, MY - 40, 46, 0.28 * Math.PI, 0.72 * Math.PI); x.stroke(); break;
    case 'worried': dotEye(L, EY + 10, 15, 21); dotEye(R, EY + 10, 15, 21); brow(L, EY - 50, -0.35); brow(R, EY - 50, 0.35); squig(MY + 5); if (s && s.sweat !== false) sweat(); break;
    case 'nervous': dotEye(L, EY + 10, 15, 21); dotEye(R, EY + 10, 15, 21); squig(MY + 5, 90); sweat(); break;
    case 'annoyed': // kelopak setengah, mulut cemberut
      x.lineWidth = 12; [L, R].forEach(cx => { x.beginPath(); x.moveTo(cx - 40, EY - 4); x.lineTo(cx + 40, EY - 4); x.stroke(); x.beginPath(); x.ellipse(cx, EY + 8, 30, 13, 0, 0, Math.PI); x.fill(); });
      brow(L, EY - 50, 0.12); brow(R, EY - 50, -0.12);
      x.lineWidth = 10; x.beginPath(); x.arc(256, MY + 40, 40, 1.25 * Math.PI, 1.75 * Math.PI); x.stroke(); break;
    case 'flat': // datar, bosan
      x.lineWidth = 12; [L, R].forEach(cx => { x.beginPath(); x.moveTo(cx - 40, EY - 4); x.lineTo(cx + 40, EY - 4); x.stroke(); x.beginPath(); x.ellipse(cx, EY + 8, 30, 13, 0, 0, Math.PI); x.fill(); });
      x.lineWidth = 10; x.beginPath(); x.moveTo(226, MY); x.lineTo(286, MY); x.stroke(); break;
    case 'shock':
      [L - 6, R + 6].forEach(cx => { x.fillStyle = '#fff'; x.lineWidth = 9; x.beginPath(); x.arc(cx, EY - 6, 46, 0, 7); x.fill(); x.stroke(); x.fillStyle = INK_CSS; x.beginPath(); x.arc(cx + 6, EY - 2, 18, 0, 7); x.fill(); });
      x.fillStyle = '#6a0f1c'; x.lineWidth = 9; x.beginPath(); x.ellipse(256, MY + 25, 30, 42, 0, 0, 7); x.fill(); x.stroke(); x.fillStyle = INK_CSS; break;
    case 'dizzy':
      x.lineWidth = 8; [L, R].forEach(cx => { x.beginPath(); for (let a = 0; a < 14; a += 0.2) { const rr = 3 + a * 2.6; x.lineTo(cx + Math.cos(a) * rr, EY + Math.sin(a) * rr); } x.stroke(); });
      squig(MY + 15); break;
    case 'sleepy': x.lineWidth = 11; [L, R].forEach(cx => { x.beginPath(); x.arc(cx, EY - 6, 28, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke(); }); x.beginPath(); x.ellipse(256, MY + 10, 14, 18, 0, 0, 7); x.stroke(); break;
    case 'blink': x.lineWidth = 10; [L, R].forEach(cx => { x.beginPath(); x.moveTo(cx - 22, EY); x.lineTo(cx + 22, EY); x.stroke(); }); x.lineWidth = 10; x.beginPath(); x.moveTo(230, MY); x.lineTo(282, MY); x.stroke(); break;
    case 'mouthOnly': x.lineWidth = 13; x.beginPath(); x.moveTo(222, MY + 40); x.lineTo(290, MY + 40); x.stroke(); break;
    case 'mouthSmile': x.lineWidth = 12; x.beginPath(); x.arc(256, MY - 5, 52, 0.25 * Math.PI, 0.75 * Math.PI); x.stroke(); break;
    case 'mouthOpen': x.fillStyle = '#5a1020'; x.lineWidth = 10; x.beginPath(); x.moveTo(205, MY + 20); x.quadraticCurveTo(256, MY + 100, 307, MY + 20); x.closePath(); x.fill(); x.stroke(); x.fillStyle = INK_CSS; break;
    case 'talk': dotEye(L, EY); dotEye(R, EY); x.fillStyle = '#5a1020'; x.lineWidth = 9; x.beginPath(); x.ellipse(256, MY + 5, 28, 20, 0, 0, 7); x.fill(); x.stroke(); x.fillStyle = INK_CSS; break;
    default: // neutral
      dotEye(L, EY); dotEye(R, EY); x.lineWidth = 10; x.beginPath(); x.moveTo(232, MY); x.lineTo(280, MY); x.stroke();
  }
}

// ---------------------------------------------------------------- characters
// spec: {body, hair:'bowl'|'cover'|'hijab'|'peci'|'caping'|'grey'|'cap', hairColor, hijab, collar, bag, glasses, scale}
const chars = {};
function makeChar(id, spec) {
  const root = new THREE.Group(); root.name = id;
  const S = spec.scale || 1;
  const rig = new THREE.Group(); root.add(rig); rig.scale.setScalar(S);
  const bodyCol = spec.body || '#8a5a2b';
  const limbCol = spec.limb || '#1f2550';
  // kaki
  const legs = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(sx * 0.11, 0.62, 0);
    const leg = cyl(0.026, 0.026, 0.6, limbCol, { out: 's' }); leg.position.y = -0.3; hip.add(leg);
    const foot = sph(0.05, limbCol, { out: 's' }); foot.position.set(0, -0.6, 0.02); foot.scale.set(1, 0.75, 1.3); hip.add(foot);
    rig.add(hip); legs.push(hip);
  }
  // badan telur/kapsul
  const prof = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI; const r = Math.sin(a) * (0.30 + 0.04 * Math.cos(a) * -1); prof.push(new THREE.Vector2(Math.max(r, 0.0001), -Math.cos(a) * 0.48)); }
  const stripeMat = spec.stripes ? toon('#ffffff', { map: canvasTex(512, 64, (x, w, h) => { for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? spec.stripes : bodyCol; x.fillRect(i * w / 12, 0, w / 12 + 1, h); } }) }) : null;
  const body = mk(new THREE.LatheGeometry(prof, 48), bodyCol, { out: 'm', mat: stripeMat }); body.position.y = 1.02; rig.add(body);
  if (spec.belly) { const bl = mk(new THREE.SphereGeometry(0.235, 40, 28), bodyCol, { out: 'm', mat: stripeMat }); bl.position.set(0, 0.9, 0.17); bl.scale.set(1.02, 0.95, 1); rig.add(bl); }
  if (spec.shorts) legs.forEach(h => { const sh = cyl(0.075, 0.085, 0.2, spec.shorts, { out: 's' }); sh.position.y = -0.06; h.add(sh); });
  if (spec.number) { const nt = canvasTex(128, 128, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = spec.numColor || '#ffffff'; x.font = '900 96px Poppins'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(spec.number), w / 2, h / 2 + 6); });
    const nm = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshStandardMaterial({ map: nt, transparent: true, roughness: 0.6 })); nm.position.set(0, 1.12, -0.305); nm.rotation.y = Math.PI; rig.add(nm); }
  // kancing
  if (spec.buttons !== false) for (let i = 0; i < 4; i++) {
    const yy = 1.2 - i * 0.14; const zz = Math.sqrt(Math.max(0.0001, 0.30 ** 2 * (1 - ((yy - 1.02) / 0.48) ** 2))) + 0.005;
    const b = sph(0.026, '#f0dca0', { out: 's', shadow: false }); b.position.set(0, yy, zz); rig.add(b);
  }
  // kerah / syal
  if (spec.collar) { const c = mk(new THREE.TorusGeometry(0.2, 0.075, 16, 40), spec.collar, { out: 'm' }); c.rotation.x = Math.PI / 2; c.position.y = 1.45; c.scale.set(1.15, 1.15, 1); rig.add(c); }
  // tas selempang
  if (spec.bag) {
    const strap = cyl(0.012, 0.012, 0.95, '#3a2010', { out: 's' }); strap.position.set(0, 1.08, 0.27); strap.rotation.z = 0.75; rig.add(strap);
    const pouch = sph(0.15, spec.bag === true ? '#6b3a17' : spec.bag, { out: 'm' }); pouch.scale.set(1, 0.85, 0.45); pouch.position.set(0.26, 0.82, 0.24); rig.add(pouch);
  }
  // lengan
  const arms = [];
  for (const sx of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(sx * 0.27, 1.3, 0.0);
    const arm = cyl(0.022, 0.022, 0.5, limbCol, { out: 's' }); arm.position.y = -0.25; sh.add(arm);
    const hand = sph(0.045, limbCol, { out: 's' }); hand.position.y = -0.5; sh.add(hand);
    sh.rotation.z = sx * 0.18; rig.add(sh); arms.push(sh);
  }
  // kepala
  const head = new THREE.Group(); head.position.y = 1.78; rig.add(head);
  const HR = 0.36;
  const skull = mk(new THREE.SphereGeometry(HR, 72, 54), spec.skin || SKIN, { out: 'l' }); head.add(skull);
  // wajah (patch bola)
  const fc = document.createElement('canvas'); fc.width = fc.height = 512;
  const ftex = new THREE.CanvasTexture(fc); ftex.colorSpace = THREE.SRGBColorSpace;
  const faceGeo = new THREE.SphereGeometry(HR * 1.012, 48, 36, Math.PI / 2 - 0.95, 1.9, Math.PI / 2 - 0.95, 1.9);
  const face = new THREE.Mesh(faceGeo, new THREE.MeshToonMaterial({ map: ftex, alphaTest: 0.4, gradientMap: grad }));
  face.renderOrder = 2; head.add(face);
  // rambut / penutup kepala
  const hc = spec.hairColor || '#1b1838';
  const hair = spec.hair || 'bowl';
  if (hair === 'bowl' || hair === 'cover') {
    const th = hair === 'cover' ? 1.58 : 1.25; // cover = poni menutup mata
    const cap = mk(new THREE.SphereGeometry(HR * 1.06, 40, 24, 0, Math.PI * 2, 0, th), hc, { out: 'l' });
    cap.rotation.x = hair === 'cover' ? 0.2 : 0.18; head.add(cap);
    if (hair === 'cover') { const rim = mk(new THREE.TorusGeometry(HR * 0.98, 0.03, 10, 48, Math.PI * 2), '#2c2a55', { out: false }); rim.rotation.x = Math.PI / 2 - 0.32 + 0.0; rim.position.set(0, -0.017, 0.0); rim.scale.set(1.0, 1.0, 1); }
  } else if (hair === 'peci') {
    const p = cyl(HR * 0.86, HR * 0.9, 0.2, '#1a1626', { out: 'm' }); p.position.y = HR * 0.74; p.rotation.x = -0.12; head.add(p);
  } else if (hair === 'cap') { // topi
    const cap = mk(new THREE.SphereGeometry(HR * 1.07, 40, 24, 0, Math.PI * 2, 0, 1.2), hc, { out: 'l' }); cap.rotation.x = 0.15; head.add(cap);
    const brim = cyl(0.22, 0.22, 0.02, hc, { out: 's' }); brim.scale.set(1, 1, 0.8); brim.position.set(0, HR * 0.38, HR * 0.85); brim.rotation.x = 0.25; head.add(brim);
  } else if (hair === 'caping') {
    const c = mk(new THREE.ConeGeometry(0.62, 0.32, 48, 1, true), '#e8c25a', { out: 'm' }); c.position.y = HR * 0.82; head.add(c);
    c.userData.mesh.material = toon('#e8c25a', { side: THREE.DoubleSide });
  } else if (hair === 'grey') {
    const cap = mk(new THREE.SphereGeometry(HR * 1.045, 40, 24, 0, Math.PI * 2, 0, 1.0), '#9a9aa4', { out: 'l' }); cap.rotation.x = 0.1; head.add(cap);
  } else if (hair === 'hijab') {
    const hj = spec.hijab || '#12aac2';
    const hood = mk(new THREE.SphereGeometry(HR * 1.15, 48, 32), hj, { out: 'l' }); hood.position.set(0, 0.0, -0.08); head.add(hood);
    const ring = mk(new THREE.TorusGeometry(0.325, 0.07, 18, 64), hj, { out: 'm' }); ring.position.set(0, 0.0, 0.175); head.add(ring);
    skull.position.z = 0.03; face.position.z = 0.03;
    const drape = mk(new THREE.CylinderGeometry(0.3, 0.42, 0.34, 40, 1, true), spec.collar2 || '#3b4fb0', { out: 'm' }); drape.position.y = 1.47; rig.add(drape);
    drape.userData.mesh.material = toon(spec.collar2 || '#3b4fb0', { side: THREE.DoubleSide });
  } else if (hair === 'bun') { // sanggul Tiongkok: rambut rapi ke belakang + sanggul tinggi + tusuk konde emas
    const cap = mk(new THREE.SphereGeometry(HR * 1.06, 40, 24, 0, Math.PI * 2, 0, 1.25), hc, { out: 'l' }); cap.rotation.x = -0.25; head.add(cap);
    const bun = sph(HR * 0.42, hc, { out: 'm' }); bun.position.set(0, HR * 1.12, -HR * 0.25); bun.scale.set(1.15, 0.85, 1); head.add(bun);
    for (const sx of [-1, 1]) { const pin = cyl(0.008, 0.008, 0.34, '#f2c230', { out: false }); pin.rotation.z = sx * 1.2; pin.position.set(sx * 0.08, HR * 1.15, -HR * 0.22); head.add(pin);
      const gem = sph(0.022, sx < 0 ? '#d0302a' : '#2e9a8a', { out: false }); gem.position.set(sx * 0.22, HR * 1.22, -HR * 0.22); head.add(gem); }
  } else if (hair === 'spike') { // rambut jabrik pakai gel (gaya 2000-an)
    const cap = mk(new THREE.SphereGeometry(HR * 1.05, 40, 24, 0, Math.PI * 2, 0, 1.05), hc, { out: 'l' }); cap.rotation.x = 0.12; head.add(cap);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, rr2 = i % 2 ? 0.55 : 0.3; const sp = mk(new THREE.ConeGeometry(0.075, 0.2, 10), hc, { out: 's' });
      const nx = Math.cos(a) * rr2, nz = Math.sin(a) * rr2 + 0.08, ny = Math.sqrt(Math.max(0, 1 - nx * nx - nz * nz));
      sp.position.set(nx * HR * 0.95, ny * HR * 0.95 + 0.04, nz * HR * 0.95); sp.lookAt(nx * 3, ny * 3 + 0.04, nz * 3); sp.rotateX(Math.PI / 2); head.add(sp); }
    { const sp = mk(new THREE.ConeGeometry(0.09, 0.26, 10), hc, { out: 's' }); sp.position.set(0, HR * 1.05, 0.05); sp.rotation.x = 0.35; head.add(sp); }
  } else if (hair === 'pony') { // kuncir kuda (pemain wanita)
    const cap = mk(new THREE.SphereGeometry(HR * 1.07, 40, 24, 0, Math.PI * 2, 0, 1.5), hc, { out: 'l' }); cap.rotation.x = -0.42; cap.position.z = -0.015; head.add(cap);
    const tail = sph(HR * 0.3, hc, { out: 'm' }); tail.position.set(0, HR * 0.25, -HR * 1.12); tail.scale.set(0.8, 1.6, 0.8); head.add(tail);
    const tie = mk(new THREE.TorusGeometry(HR * 0.17, 0.025, 8, 20), spec.tie || '#f2c230', { out: false }); tie.position.set(0, HR * 0.55, -HR * 1.0); tie.rotation.x = 1.2; head.add(tie);
  } else if (hair === 'bob') { // rambut bob wanita (Bu Sari)
    const cap = mk(new THREE.SphereGeometry(HR * 1.08, 40, 24, 0, Math.PI * 2, 0, 1.75), hc, { out: 'l' }); cap.rotation.x = -0.35; cap.position.z = -0.02; head.add(cap);
    const fr = mk(new THREE.SphereGeometry(HR * 1.075, 40, 16, Math.PI / 2 - 0.9, 1.8, 0, 0.82), hc, { out: false }); head.add(fr);
  }
  if (spec.glasses) {
    for (const sx of [-1, 1]) { const g = mk(new THREE.TorusGeometry(0.07, 0.012, 8, 30), INK_CSS, { out: false, shadow: false }); g.position.set(sx * 0.065, 0.03, HR * 0.95); head.add(g); }
  }
  if (spec.bodyScale) body.scale.set(...spec.bodyScale);
  const ch = { id, root, rig, head, legs, arms, face, ftex, fc, spec, expr: null, body, base: { y: 0 } };
  if (STYLE3D) { face.visible = false; buildFace3D(ch, head, HR, spec, hair === 'hijab' ? 0.03 : 0); }
  else ch.setExpr = (e) => { if (ch.expr === e) return; ch.expr = e; drawFace(fc.getContext('2d'), e, spec); ftex.needsUpdate = true; };
  ch.setExpr(spec.expr || 'neutral');
  root.traverse(o => { if (o.isMesh && o.material.isMeshToonMaterial) o.castShadow = true; });
  chars[id] = ch; return ch;
}

// ---------------------------------------------------------------- wajah 3D (mode 3d)
// Fitur wajah = mesh 3D yang menempel di permukaan bola kepala (bukan tekstur):
// mata hitam mengilap + titik pantul, kelopak, alis kapsul, mulut torus/setengah-bola, keringat 3D.
const F3 = {};
function f3mat() {
  if (F3.ink) return F3;
  F3.ink = new THREE.MeshStandardMaterial({ color: '#1a1220', roughness: 0.18, metalness: 0.0, envMapIntensity: 1.2 });
  F3.white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, envMapIntensity: 0.8 });
  F3.hi = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  F3.mouth = new THREE.MeshStandardMaterial({ color: '#5a1022', roughness: 0.45 });
  F3.tongue = new THREE.MeshStandardMaterial({ color: '#e0606e', roughness: 0.5 });
  F3.sweat = new THREE.MeshPhysicalMaterial({ color: '#7cc8f0', roughness: 0.05, transmission: 0.0, clearcoat: 1.0, envMapIntensity: 1.5 });
  return F3;
}
const _Z = new THREE.Vector3(0, 0, 1);
function buildFace3D(ch, head, HR, spec, dz) {
  const M = f3mat(); const root = new THREE.Group(); root.position.z = dz; head.add(root);
  const cover = spec.hair === 'cover';
  const place = (o, x, y, lift = 0.003, rotZ = 0) => {
    const z = Math.sqrt(Math.max(0.0001, HR * HR - x * x - y * y)); const n = new THREE.Vector3(x, y, z).normalize();
    o.position.copy(n).multiplyScalar(HR + lift); o.quaternion.setFromUnitVectors(_Z, n); if (rotZ) o.rotateZ(rotZ); root.add(o); return o; };
  const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = false; return m; };
  const EX = 0.082, EY = 0.012, BY = 0.085, MY = cover ? -0.165 : -0.115;
  const P = {};
  // mata titik (ellipsoid mengilap) + pantulan
  for (const [k, sx] of [['L', -1], ['R', 1]]) {
    const eye = new THREE.Group(); const e = mesh(new THREE.SphereGeometry(0.036, 24, 16), M.ink); e.scale.set(0.72, 1, 0.42); eye.add(e);
    const h = mesh(new THREE.SphereGeometry(0.0085, 10, 8), M.hi); h.position.set(0.008, 0.014, 0.014); eye.add(h);
    P['eye' + k] = place(eye, sx * EX, EY, 0.002);
    // mata ^^ (senang): busur torus
    const hp = mesh(new THREE.TorusGeometry(0.03, 0.0075, 10, 24, Math.PI * 0.8), M.ink); hp.rotation.z = Math.PI * 0.1;
    const hg = new THREE.Group(); hg.add(hp); P['hap' + k] = place(hg, sx * EX, EY - 0.008, 0.004);
    // mata kaget: bola putih + pupil
    const sg = new THREE.Group(); const sw = mesh(new THREE.SphereGeometry(0.05, 24, 16), M.white); sw.scale.set(1, 1, 0.55); sg.add(sw);
    const pu = mesh(new THREE.SphereGeometry(0.02, 16, 12), M.ink); pu.position.set(0.006, 0.002, 0.026); pu.scale.set(1, 1, 0.5); sg.add(pu);
    P['shk' + k] = place(sg, sx * (EX + 0.006), EY + 0.005, 0.004);
    // mata spiral (pusing)
    const pts = []; for (let a = 0; a < 14; a += 0.35) { const r = 0.004 + a * 0.0028; pts.push(new THREE.Vector3(Math.cos(a) * r * sx, Math.sin(a) * r, 0)); }
    const sp = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.005, 6), M.ink); const spg = new THREE.Group(); spg.add(sp); P['spi' + k] = place(spg, sx * EX, EY, 0.004);
    // kelopak setengah (annoyed/flat): mata dipipihkan + garis kelopak
    const lid = mesh(new THREE.CapsuleGeometry(0.007, 0.07, 4, 8), M.ink); lid.rotation.z = Math.PI / 2; const lg = new THREE.Group(); lg.add(lid); P['lid' + k] = place(lg, sx * EX, EY + 0.012, 0.005);
    // alis
    const br = mesh(new THREE.CapsuleGeometry(0.008, 0.052, 4, 8), M.ink); br.rotation.z = Math.PI / 2; const bg = new THREE.Group(); bg.add(br); P['brw' + k] = place(bg, sx * EX, BY, 0.005);
  }
  // mulut
  const ml = mesh(new THREE.CapsuleGeometry(0.0085, 0.05, 4, 8), M.ink); ml.rotation.z = Math.PI / 2; const mlg = new THREE.Group(); mlg.add(ml); P.mLine = place(mlg, 0, MY, 0.004);
  const smi = mesh(new THREE.TorusGeometry(0.045, 0.0085, 10, 28, Math.PI * 0.62), M.ink); smi.rotation.z = Math.PI + Math.PI * 0.19; const smg = new THREE.Group(); smg.add(smi); P.mSmile = place(smg, 0, MY + 0.035, 0.004);
  const fr = mesh(new THREE.TorusGeometry(0.035, 0.008, 10, 24, Math.PI * 0.6), M.ink); fr.rotation.z = Math.PI * 0.2; const frg = new THREE.Group(); frg.add(fr); P.mFrown = place(frg, 0, MY - 0.03, 0.004);
  // mulut tertawa "D": setengah elips diekstrusi + lidah
  const hs = new THREE.Shape(); hs.moveTo(-0.058, 0); hs.lineTo(0.058, 0); hs.absellipse(0, 0, 0.058, 0.05, 0, Math.PI, true);
  const od = new THREE.Group(); const odm = mesh(new THREE.ExtrudeGeometry(hs, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 20 }), M.mouth); od.add(odm);
  const tg = mesh(new THREE.SphereGeometry(0.024, 16, 10), M.tongue); tg.scale.set(1.25, 0.55, 0.3); tg.position.set(0, -0.032, 0.008); od.add(tg); P.mOpen = place(od, 0, MY + 0.03, 0.0);
  const mo = mesh(new THREE.SphereGeometry(0.03, 20, 14), M.mouth); mo.scale.set(0.8, 1.15, 0.35); const mog = new THREE.Group(); mog.add(mo); P.mO = place(mog, 0, MY - 0.005, 0.0);
  const zz = []; for (let i = 0; i <= 6; i++) zz.push(new THREE.Vector3(-0.05 + i * 0.0167, (i % 2 ? 0.011 : -0.011), 0));
  const sq = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(zz, false, 'catmullrom', 0.1), 40, 0.007, 6), M.ink); const sqg = new THREE.Group(); sqg.add(sq); P.mSquig = place(sqg, 0, MY, 0.004);
  // keringat 3D
  const dr = new THREE.Group(); const db = mesh(new THREE.SphereGeometry(0.03, 16, 12), M.sweat); dr.add(db); const dc = mesh(new THREE.ConeGeometry(0.026, 0.05, 16), M.sweat); dc.position.y = 0.032; dr.add(dc);
  P.sweat = place(dr, 0.25, 0.17, spec.hair === 'hijab' ? 0.11 : 0.03);
  const all = Object.values(P);
  const EXPR = {
    neutral: ['eyeL', 'eyeR', 'mLine'], smile: ['eyeL', 'eyeR', 'mSmile'], happy: ['hapL', 'hapR', 'mOpen'], content: ['hapL', 'hapR', 'mSmile'],
    worried: ['eyeL', 'eyeR', 'brwL', 'brwR', 'mSquig', 'sweat'], nervous: ['eyeL', 'eyeR', 'mSquig', 'sweat'],
    annoyed: ['eyeL', 'eyeR', 'lidL', 'lidR', 'brwL', 'brwR', 'mFrown'], flat: ['eyeL', 'eyeR', 'lidL', 'lidR', 'mLine'],
    shock: ['shkL', 'shkR', 'mO'], dizzy: ['spiL', 'spiR', 'mSquig'], sleepy: ['lidL', 'lidR', 'mO'], blink: ['lidL', 'lidR', 'mLine'],
    mouthOnly: ['mLine'], mouthSmile: ['mSmile'], mouthOpen: ['mOpen'], talk: ['eyeL', 'eyeR', 'mO'],
  };
  ch.setExpr = (e) => {
    if (ch.expr === e) return; ch.expr = e; const on = new Set(EXPR[e] || EXPR.neutral);
    if (cover) ['eyeL', 'eyeR', 'hapL', 'hapR', 'shkL', 'shkR', 'spiL', 'spiR', 'lidL', 'lidR', 'brwL', 'brwR'].forEach(k => on.delete(k));
    for (const k in P) P[k].visible = on.has(k);
    // pose per ekspresi
    const half = e === 'annoyed' || e === 'flat';
    for (const k of ['eyeL', 'eyeR']) { const g = P[k].children[0]; g.scale.set(0.72, half ? 0.42 : (e === 'worried' || e === 'nervous') ? 0.85 : 1, 0.42); g.position.y = half ? -0.01 : 0; }
    const ang = e === 'worried' ? -0.35 : e === 'annoyed' ? 0.28 : 0;   // khawatir: ujung dalam naik · kesal: ujung dalam turun
    P.brwL.children[0].rotation.z = Math.PI / 2 - ang; P.brwR.children[0].rotation.z = Math.PI / 2 + ang;
  };
  ch.face3 = P;
}

// ---------------------------------------------------------------- props
const props = {};
function prop(id, obj) { obj.name = id; props[id] = obj; return obj; }
const P = {
  coinJar() { const g = new THREE.Group(); const b = cyl(0.17, 0.17, 0.26, '#1f6e8c'); b.position.y = 0.13; g.add(b); const l = cyl(0.18, 0.18, 0.05, '#f2b630'); l.position.y = 0.285; g.add(l); return g; },
  candyJar() { const g = new THREE.Group();
    const t = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#b9a98a'; x.fillRect(0, 0, w, h); const cs = ['#d63a2f', '#2f8a3a', '#e3b52a', '#c04a7a']; const r = rnd(5); for (let i = 0; i < 9; i++) { x.fillStyle = cs[i % 4]; x.beginPath(); x.arc(r() * w, 20 + r() * (h - 40), 14, 0, 7); x.fill(); x.strokeStyle = INK_CSS; x.lineWidth = 3; x.stroke(); } });
    const b = mk(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 40), null, { mat: toon('#ffffff', { map: t }) }); b.position.y = 0.15; g.add(b);
    const l = cyl(0.16, 0.16, 0.04, '#c4352a'); l.position.y = 0.32; g.add(l);
    for (let i = 0; i < 7; i++) { const s = sph(0.045, ['#e04a3a', '#3fa04a', '#f0c53a', '#e86fa0'][i % 4], { out: 's' }); s.position.set(Math.cos(i) * 0.08, 0.36, Math.sin(i * 1.7) * 0.06); g.add(s); }
    return g; },
  coins(n = 40, seed = 2) { const g = new THREE.Group(); const r = rnd(seed); for (let i = 0; i < n; i++) { const c = cyl(0.03, 0.03, 0.008, '#e9d6a6', { out: 's', shadow: true }); c.position.set((r() - 0.5) * 0.22, 0.005 + r() * 0.05, (r() - 0.5) * 0.14); c.rotation.set((r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.6); g.add(c); } return g; },
  coin() { const c = cyl(0.05, 0.05, 0.012, '#e7c45a', { out: 's' }); return c; },
  note(color = '#5d84b0') { const g = new THREE.Group(); const b = box(0.32, 0.006, 0.15, color, { out: 0.006 }); g.add(b); const b2 = box(0.12, 0.007, 0.12, '#9fc0d8', { out: 0.004 }); b2.position.x = 0.07; g.add(b2); return g; },
  noteRed() { const g = new THREE.Group(); const b = box(0.3, 0.008, 0.14, '#f3e2c4', { out: 0.006 }); g.add(b); const b2 = box(0.09, 0.009, 0.14, '#d8342a', { out: 0.004 }); b2.position.x = -0.1; g.add(b2); return g; },
  candy() { const g = new THREE.Group(); const b = sph(0.05, '#f0b030', { out: 's' }); b.scale.set(1.4, 1, 1); g.add(b); for (const s of [-1, 1]) { const w = mk(new THREE.ConeGeometry(0.04, 0.06, 12), '#f0b030', { out: 's' }); w.rotation.z = s * Math.PI / 2; w.position.x = s * 0.09; g.add(w); } return g; },
  glass(fill = '#f08a1c') { const g = new THREE.Group(); const b = cyl(0.075, 0.06, 0.22, fill); b.position.y = 0.11; g.add(b); const top = cyl(0.078, 0.078, 0.05, '#f6e6c6', { out: 's' }); top.position.y = 0.2; g.add(top); return g; },
  cardbox(c = '#f2a531', w = 0.6, h = 0.4, d = 0.45) { const g = new THREE.Group(); const b = box(w, h, d, c); b.position.y = h / 2; g.add(b); const t = box(w * 1.002, 0.03, 0.05, '#c98a2a', { out: 0.004 }); t.position.y = h; g.add(t); return g; },
  calendar() { const g = new THREE.Group(); const p = box(0.5, 0.62, 0.01, '#f5e3c8', { out: 0.01 }); g.add(p); const r = box(0.5, 0.12, 0.012, '#d8342a', { out: 0.006 }); r.position.y = 0.25; g.add(r); return g; },
  sign(lines, opt = {}) { const w = opt.gw || 1.4, h = opt.gh || 0.7; const t = textTex(lines, opt); const g = new THREE.Group(); const b = box(w, h, 0.04, '#ffffff', { mat: toon('#ffffff', { map: t }) }); g.add(b); return g; },
  lamp() { const g = new THREE.Group(); const cord = cyl(0.006, 0.006, 1.2, '#222', { out: false }); cord.position.y = 0.6; g.add(cord);
    const shade = mk(new THREE.ConeGeometry(0.28, 0.16, 32, 1, true), '#2f8a4a', { out: 'm' }); shade.userData.mesh.material = toon('#2f8a4a', { side: THREE.DoubleSide }); g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), new THREE.MeshBasicMaterial({ color: '#fff1c4' })); bulb.position.y = -0.07; g.add(bulb); return g; },
  bottle(c) { const g = new THREE.Group(); const b = cyl(0.06, 0.06, 0.22, c); b.position.y = 0.11; g.add(b); const n = cyl(0.025, 0.04, 0.08, c, { out: 's' }); n.position.y = 0.26; g.add(n); return g; },
  shelf(w = 2.6, rows = 3, seed = 4) { const g = new THREE.Group(); const r = rnd(seed); const cols = ['#c0392b', '#2e6f9e', '#d4a23a', '#3f8f4f', '#7b3f8c', '#e07a2f', '#e9e1c8', '#244a7a'];
    for (let i = 0; i < rows; i++) { const y = 0.5 + i * 0.55; const b = box(w, 0.04, 0.32, '#6e3418'); b.position.y = y; g.add(b);
      let x = -w / 2 + 0.1; while (x < w / 2 - 0.12) { const c = cols[Math.floor(r() * cols.length)]; let o; const k = r();
        if (k < 0.45) { o = P.bottle(c); x += 0.08; o.position.set(x, y + 0.02, 0); x += 0.1; }
        else { const bw = 0.12 + r() * 0.12, bh = 0.25 + r() * 0.2; o = box(bw, bh, 0.2, c, { out: 0.01 }); x += bw / 2; o.position.set(x, y + 0.02 + bh / 2, 0); x += bw / 2 + 0.03; }
        g.add(o); } }
    for (const sx of [-1, 1]) { const s = box(0.05, rows * 0.55 + 0.4, 0.32, '#5a2a12'); s.position.set(sx * w / 2, (rows * 0.55 + 0.4) / 2 + 0.2, 0); g.add(s); }
    return g; },
  counter(w = 2.2, h = 1.05, d = 0.9, base = '#a4532a') { const g = new THREE.Group(); const t = woodTex(base, { planks: 5, seed: 9 });
    const b = box(w, h, d, base, { mat: toon('#ffffff', { map: t }) }); b.position.y = h / 2; g.add(b);
    const tt = woodTex(base, { planks: 5, seed: 21 }); const top = box(w + 0.1, 0.06, d + 0.1, base, { mat: toon('#ffffff', { map: tt }) }); top.position.y = h + 0.03; g.add(top); g.userData.top = h + 0.06; return g; },
  table(w = 1.2, h = 0.8, d = 0.8, c = '#c9741f') { const g = new THREE.Group(); const top = box(w, 0.05, d, c); top.position.y = h; g.add(top);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = box(0.05, h, 0.05, '#7a4216', { out: 0.01 }); l.position.set(sx * (w / 2 - 0.06), h / 2, sz * (d / 2 - 0.06)); g.add(l); } g.userData.top = h + 0.025; return g; },
  stool(c = '#c63a2a') { const g = new THREE.Group(); const s = cyl(0.2, 0.2, 0.06, c); s.position.y = 0.5; g.add(s); const l = cyl(0.03, 0.05, 0.5, '#444', { out: 's' }); l.position.y = 0.25; g.add(l); return g; },
  fan() { const g = new THREE.Group(); const b = cyl(0.25, 0.28, 0.05, '#2f6b45'); g.add(b); const p = cyl(0.025, 0.025, 1.3, '#cfc7b0', { out: 's' }); p.position.y = 0.65; g.add(p);
    const ring = mk(new THREE.TorusGeometry(0.32, 0.02, 8, 40), '#2f6b45', { out: 's' }); ring.position.y = 1.4; g.add(ring); return g; },
  newspaper() { const t = canvasTex(256, 192, (x, w, h) => { x.fillStyle = '#f3e7cc'; x.fillRect(0, 0, w, h); x.fillStyle = '#222'; x.fillRect(16, 14, w - 32, 26); x.fillStyle = '#a89a86'; for (let i = 0; i < 6; i++) { x.fillRect(16, 56 + i * 20, w / 2 - 28, 7); x.fillRect(w / 2 + 12, 56 + i * 20, w / 2 - 28, 7); } });
    return box(0.6, 0.42, 0.01, '#fff', { mat: toon('#ffffff', { map: t }), out: 0.008 }); },
  bucket(c = '#7f9bb0') { const g = new THREE.Group(); const b = mk(new THREE.CylinderGeometry(0.17, 0.13, 0.3, 32, 1, true), c, { out: 'm' }); b.userData.mesh.material = toon(c, { side: THREE.DoubleSide }); b.position.y = 0.15; g.add(b); const bot = cyl(0.13, 0.13, 0.01, c, { out: false }); g.add(bot); const h = mk(new THREE.TorusGeometry(0.17, 0.012, 8, 30, Math.PI), '#8a5a2a', { out: 's' }); h.position.y = 0.3; g.add(h); return g; },
  umbrellaOpen(c = '#2f6fc0') { const g = new THREE.Group();
    const can = mk(new THREE.SphereGeometry(0.55, 32, 12, 0, Math.PI * 2, 0, 1.15), c, { out: 'm' }); can.userData.mesh.material = toon(c, { side: THREE.DoubleSide }); can.position.y = 0.55; can.scale.y = 0.75; g.add(can);
    const stick = cyl(0.012, 0.012, 1.0, '#3a2a20', { out: 's' }); stick.position.y = 0.3; g.add(stick);
    const tip = sph(0.025, '#3a2a20', { out: 's' }); tip.position.y = 0.98; g.add(tip);
    const hk = mk(new THREE.TorusGeometry(0.05, 0.012, 8, 20, Math.PI), '#3a2a20', { out: 's' }); hk.position.set(0.05, -0.2, 0); hk.rotation.z = Math.PI; g.add(hk); return g; },
  umbrellaClosed(c = '#2f6fc0') { const g = new THREE.Group();
    const b = mk(new THREE.ConeGeometry(0.07, 0.7, 16), c, { out: 's' }); b.rotation.x = Math.PI; b.position.y = 0.45; g.add(b);
    const st = cyl(0.01, 0.01, 0.25, '#3a2a20', { out: 's' }); st.position.y = 0.92; g.add(st);
    const hk = mk(new THREE.TorusGeometry(0.05, 0.013, 8, 20, Math.PI), '#3a2a20', { out: 's' }); hk.position.set(0.05, 1.05, 0); g.add(hk); return g; },
  umbrellaRack(n = 5, colors = ['#2f6fc0', '#d0402f', '#3f9a4a', '#e3b52a', '#7a3f9c']) { const g = new THREE.Group();
    const bar = cyl(0.02, 0.02, 1.4, '#5a2a12', { out: 's' }); bar.rotation.z = Math.PI / 2; bar.position.y = 1.15; g.add(bar);
    for (const sx of [-1, 1]) { const p = box(0.06, 1.2, 0.06, '#5a2a12'); p.position.set(sx * 0.72, 0.6, 0); g.add(p); }
    g.userData.items = [];
    for (let i = 0; i < n; i++) { const u = P.umbrellaClosed(colors[i % colors.length]); u.position.set(-0.55 + i * 1.1 / Math.max(1, n - 1), 0.07, 0); g.add(u); g.userData.items.push(u); }
    return g; },
  longBag(c = '#3d5a3a') { const g = new THREE.Group(); const b = cyl(0.09, 0.09, 1.0, c); b.rotation.z = 0.25; g.add(b); const cap = cyl(0.095, 0.095, 0.06, '#2a3a28', { out: 's' }); cap.position.set(-0.12, 0.48, 0); cap.rotation.z = 0.25; g.add(cap); return g; },
  dusPayung(c = '#2f6fc0') { const g = new THREE.Group(); const w = 0.8, h = 0.35, d = 0.5;
    const bot = box(w, 0.02, d, '#d9973a', { out: 0.01 }); bot.position.y = 0.01; g.add(bot);
    for (const [x, z, ww, dd] of [[0, d / 2, w, 0.02], [0, -d / 2, w, 0.02], [w / 2, 0, 0.02, d], [-w / 2, 0, 0.02, d]]) { const sd = box(ww, h, dd, '#e8a540', { out: 0.01 }); sd.position.set(x, h / 2, z); g.add(sd); }
    for (const [x, sgn] of [[0, 1], [0, -1]]) { const f = box(w, 0.015, 0.22, '#e8a540', { out: 0.008 }); f.position.set(0, h + 0.07, sgn * (d / 2 + 0.07)); f.rotation.x = sgn * 1.1; g.add(f); }
    for (let i = 0; i < 6; i++) { const u = P.umbrellaClosed(c); u.scale.setScalar(0.66); u.rotation.z = Math.PI / 2; u.position.set(0.4, 0.1 + (i % 2) * 0.08, -0.19 + i * 0.075); g.add(u); }
    return g; },
  phone(c = '#222a38') { const g = new THREE.Group(); const b = box(0.09, 0.012, 0.17, c, { out: 0.006 }); g.add(b); const sc = box(0.075, 0.013, 0.15, '#6fc3e8', { out: 0 }); sc.position.y = 0.001; g.add(sc); return g; },
  powerbank(c = '#2b2f3a') { const g = new THREE.Group(); const b = box(0.11, 0.035, 0.19, c, { out: 0.007 }); b.position.y = 0.018; g.add(b); for (let i = 0; i < 4; i++) { const l = box(0.012, 0.01, 0.012, i < 3 ? '#5fd35a' : '#555', { out: 0 }); l.position.set(-0.03 + i * 0.02, 0.037, 0.07); g.add(l); } return g; },
  pbPile(n = 20, seed = 4) { const g = new THREE.Group(); const r = rnd(seed); const cs = ['#2b2f3a', '#c0392b', '#2e6f9e', '#e8e3d0', '#3f8f4f']; for (let i = 0; i < n; i++) { const p = P.powerbank(cs[i % cs.length]); p.position.set((i % 5 - 2) * 0.13 + (r() - 0.5) * 0.03, Math.floor(i / 5) * 0.04, (r() - 0.5) * 0.05); p.rotation.y = (r() - 0.5) * 0.3; g.add(p); } return g; },
  cable(len = 0.8, c = '#f1ede2') { const g = new THREE.Group(); const k = cyl(0.008, 0.008, len, c, { out: 's' }); k.rotation.z = Math.PI / 2; g.add(k); return g; },
  termos(c = '#c0392b') { const g = new THREE.Group(); const b = cyl(0.13, 0.13, 0.42, c); b.position.y = 0.21; g.add(b); const t = cyl(0.09, 0.11, 0.08, '#e8e3d0'); t.position.y = 0.46; g.add(t); const sp = cyl(0.02, 0.02, 0.1, '#e8e3d0', { out: 's' }); sp.rotation.z = Math.PI / 2; sp.position.set(0.15, 0.3, 0); g.add(sp); return g; },
  socket() { const g = new THREE.Group(); const b = box(0.16, 0.22, 0.04, '#efe6d2', { out: 0.008 }); g.add(b); for (const sx of [-1, 1]) { const h = cyl(0.012, 0.012, 0.05, '#222', { out: false }); h.rotation.x = Math.PI / 2; h.position.set(sx * 0.03, 0.02, 0.01); g.add(h); } return g; },
  lakban() { const b = box(0.3, 0.12, 0.01, '#c9a35a', { out: 0.006 }); b.rotation.z = 0.5; return b; },
  gorengan(c = '#d9922a') { const g = new THREE.Group(); const pl = cyl(0.16, 0.12, 0.03, '#e8e3d0'); g.add(pl); for (let i = 0; i < 3; i++) { const f = sph(0.06, c, { out: 's' }); f.scale.set(1.4, 0.6, 1); f.position.set(-0.06 + i * 0.06, 0.04, (i % 2) * 0.03); g.add(f); } return g; },
  envelope() { const g = new THREE.Group(); const b = box(0.28, 0.01, 0.16, '#f1e4c6', { out: 0.006 }); g.add(b); const f = box(0.2, 0.011, 0.06, '#d8c9a4', { out: 0.004 }); f.position.z = -0.04; g.add(f); return g; },
  bill() { const t = canvasTex(256, 360, (x, w, h) => { x.fillStyle = '#f5efe0'; x.fillRect(0, 0, w, h); x.fillStyle = '#2e6f9e'; x.fillRect(0, 0, w, 50); x.fillStyle = '#fff'; x.font = '800 30px Poppins'; x.fillText('LISTRIK', 60, 36); x.fillStyle = '#9a9080'; for (let i = 0; i < 6; i++) x.fillRect(20, 80 + i * 30, 150 + (i % 3) * 25, 8); x.fillStyle = '#c0392b'; x.font = '800 40px Poppins'; x.fillText('Rp500.000', 22, 320); });
    return box(0.26, 0.005, 0.36, '#fff', { mat: toon('#ffffff', { map: t }), out: 0.006 }); },
  coffee() { const g = new THREE.Group(); const b = cyl(0.06, 0.05, 0.12, '#f1ede2'); b.position.y = 0.06; g.add(b); const c = cyl(0.055, 0.055, 0.01, '#4a2a14', { out: false }); c.position.y = 0.115; g.add(c); return g; },
  crown(c = '#f2c230', s = 1) { const g = new THREE.Group(); const b = mk(new THREE.CylinderGeometry(0.2 * s, 0.22 * s, 0.12 * s, 24, 1, true), c, { out: 's' }); b.userData.mesh.material = toon(c, { side: THREE.DoubleSide }); g.add(b);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const sp = mk(new THREE.ConeGeometry(0.045 * s, 0.13 * s, 8), c, { out: 's' }); sp.position.set(Math.sin(a) * 0.2 * s, 0.11 * s, Math.cos(a) * 0.2 * s); g.add(sp); const j = sph(0.022 * s, i % 2 ? '#d0302a' : '#2e6fd0', { out: false }); j.position.set(Math.sin(a) * 0.212 * s, 0.0, Math.cos(a) * 0.212 * s); g.add(j); }
    return g; },
  chefHat() { const g = new THREE.Group(); const b = cyl(0.2, 0.2, 0.18, '#f4f0e6'); g.add(b); [[-0.1, 0], [0.1, 0], [0, 0.08], [0, -0.08]].forEach(([x, z]) => { const p = sph(0.15, '#f4f0e6', { out: 'm' }); p.position.set(x, 0.18, z); g.add(p); }); return g; },
  vial(c = '#5fd35a') { const g = new THREE.Group(); const b = sph(0.045, c, { out: 's' }); b.position.y = 0.045; g.add(b); const n = cyl(0.015, 0.018, 0.06, c, { out: 's' }); n.position.y = 0.11; g.add(n); const k = cyl(0.02, 0.02, 0.025, '#8a5a2a', { out: 's' }); k.position.y = 0.15; g.add(k); return g; },
  soup() { const g = new THREE.Group(); const b = mk(new THREE.SphereGeometry(0.16, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#e8e3d0', { out: 'm' }); b.userData.mesh.material = toon('#e8e3d0', { side: THREE.DoubleSide }); b.position.y = 0.15; g.add(b); const s2 = cyl(0.15, 0.15, 0.01, '#d9822a', { out: false }); s2.position.y = 0.13; g.add(s2); return g; },
  teacup() { const g = new THREE.Group(); const b = cyl(0.06, 0.045, 0.08, '#f1ede2'); b.position.y = 0.04; g.add(b); const t = cyl(0.055, 0.055, 0.005, '#8a4a1a', { out: false }); t.position.y = 0.078; g.add(t); const pl = cyl(0.1, 0.1, 0.01, '#f1ede2', { out: 's' }); g.add(pl); return g; },
  cake() { const g = new THREE.Group(); const b = cyl(0.16, 0.16, 0.12, '#e8b0c0'); b.position.y = 0.06; g.add(b); const t = cyl(0.165, 0.165, 0.03, '#f4f0e6'); t.position.y = 0.13; g.add(t); const c = sph(0.03, '#d0302a', { out: 's' }); c.position.y = 0.17; g.add(c); return g; },
  pot() { const g = new THREE.Group(); const b = mk(new THREE.CylinderGeometry(0.3, 0.26, 0.4, 32, 1, true), '#3a3a44', { out: 'm' }); b.userData.mesh.material = toon('#3a3a44', { side: THREE.DoubleSide }); b.position.y = 0.2; g.add(b); const s2 = cyl(0.28, 0.28, 0.01, '#d9822a', { out: false }); s2.position.y = 0.34; g.add(s2); return g; },
  chest() { const g = new THREE.Group(); const b = box(0.7, 0.4, 0.45, '#7a3a1a'); b.position.y = 0.2; g.add(b); const band = box(0.72, 0.06, 0.47, '#f2c230', { out: 0.006 }); band.position.y = 0.3; g.add(band);
    const gold = P.coinsGold(30); gold.position.y = 0.4; g.add(gold); return g; },
  coinsGold(n = 30) { const g = new THREE.Group(); const r = rnd(9); for (let i = 0; i < n; i++) { const c = cyl(0.045, 0.045, 0.01, '#f2c230', { out: 's' }); c.position.set((r() - 0.5) * 0.55, r() * 0.08, (r() - 0.5) * 0.32); c.rotation.set((r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7); g.add(c); } return g; },
  jahe() { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const b = sph(0.05, '#c9a060', { out: 's' }); b.scale.set(1.5, 0.8, 0.9); b.position.set(i * 0.07, 0.03 + (i % 2) * 0.02, (i % 2) * 0.03); b.rotation.z = i * 0.6; g.add(b); } return g; },
  hood(c = '#3a2a4a') { const h = mk(new THREE.SphereGeometry(0.44, 40, 24, 0, Math.PI * 2, 0, 2.2), c, { out: 'l' }); h.userData.mesh.material = toon(c, { side: THREE.DoubleSide }); h.rotation.x = 0.55; return h; },
  // --- tembok rumah yang bisa berganti warna (kusam / putih / pink)
  paintWall(color = '#f4f1ea', kusam = false, w = 6.5, h = 3.2) { const g = new THREE.Group();
    const t = canvasTex(1024, 512, (x, W2, H2) => { x.fillStyle = color; x.fillRect(0, 0, W2, H2); const r = rnd(kusam ? 17 : 5);
      for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(0,0,0,${r() * (kusam ? 0.07 : 0.018)})`; x.fillRect(r() * W2, r() * H2, 4, 4); }
      if (kusam) { for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(${70 + r() * 40},${66 + r() * 30},${55 + r() * 25},${0.25 + r() * 0.35})`; x.beginPath(); x.ellipse(r() * W2, r() * H2, 20 + r() * 90, 10 + r() * 50, r() * 3, 0, 7); x.fill(); }
        x.strokeStyle = 'rgba(60,50,40,0.6)'; x.lineWidth = 3; for (let i = 0; i < 14; i++) { x.beginPath(); let px = r() * W2, py = r() * H2; x.moveTo(px, py); for (let k = 0; k < 5; k++) { px += (r() - 0.5) * 60; py += r() * 40; x.lineTo(px, py); } x.stroke(); }
        for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(40,30,20,0.35)'; x.fillRect(r() * W2, H2 - r() * 60, 3, 20 + r() * 40); } }
      x.fillStyle = kusam ? '#6a6058' : '#8a7a6a'; x.fillRect(0, H2 * 0.9, W2, H2 * 0.1); });
    const wall = box(w, h, 0.25, '#fff', { mat: toon('#ffffff', { map: t }) }); wall.position.y = h / 2; g.add(wall);
    const door = box(0.95, 2.05, 0.06, '#7a4a24'); door.position.set(-w * 0.32, 1.03, 0.15); g.add(door);
    const knob = sph(0.035, '#d9b04a', { out: false }); knob.position.set(-w * 0.32 + 0.35, 1.0, 0.2); g.add(knob);
    const win = box(1.1, 0.9, 0.06, '#2a3040'); win.position.set(w * 0.3, 1.7, 0.15); g.add(win);
    for (const [dx, dy, ww, hh] of [[0, 0.48, 1.22, 0.07], [0, -0.48, 1.22, 0.07], [-0.58, 0, 0.07, 1.0], [0.58, 0, 0.07, 1.0], [0, 0, 0.05, 0.9]]) { const f = box(ww, hh, 0.08, '#f1ede2'); f.position.set(w * 0.3 + dx, 1.7 + dy, 0.18); g.add(f); }
    const eave = box(w + 0.6, 0.18, 0.9, '#8a3a24'); eave.position.set(0, h + 0.05, 0.25); eave.rotation.x = 0.12; g.add(eave);
    const step = box(w, 0.12, 0.5, '#9a8a78'); step.position.set(0, 0.06, 0.35); g.add(step);
    return g; },
  paintStripe(c = '#f6f4ee', w = 0.9, h = 2.9) { const g = new THREE.Group(); const b = box(w, h, 0.02, c, { out: 0 }); b.position.y = h / 2; g.add(b); return g; },
  roller(c = '#ffffff') { const g = new THREE.Group(); const h = cyl(0.018, 0.018, 0.75, '#3a3a44'); h.position.y = -0.35; g.add(h);
    const grip = cyl(0.028, 0.028, 0.2, '#d0402f'); grip.position.y = -0.75; g.add(grip);
    const arm = cyl(0.012, 0.012, 0.16, '#3a3a44'); arm.rotation.z = Math.PI / 2; arm.position.set(0.08, 0.02, 0); g.add(arm);
    const r = cyl(0.05, 0.05, 0.24, c); r.rotation.z = Math.PI / 2; r.position.set(0.16, 0.02, 0); g.add(r); return g; },
  paintCan(c = '#ffffff') { const g = new THREE.Group(); const b = cyl(0.16, 0.16, 0.26, '#c8ccd2'); b.position.y = 0.13; g.add(b);
    const lab = cyl(0.162, 0.162, 0.12, c); lab.position.y = 0.13; g.add(lab); const top = cyl(0.15, 0.15, 0.012, c, { out: false }); top.position.y = 0.262; g.add(top); return g; },
  ladder() { const g = new THREE.Group(); for (const sx of [-1, 1]) { const r = box(0.05, 2.4, 0.05, '#c9a04a'); r.position.set(sx * 0.22, 1.2, 0); g.add(r); }
    for (let i = 0; i < 7; i++) { const st = box(0.44, 0.04, 0.05, '#c9a04a'); st.position.set(0, 0.25 + i * 0.32, 0); g.add(st); } g.rotation.x = -0.18; return g; },
  // --- proyektor 3D bentuk GOBOOX HY320PRO+ (kotak hitam membulat, lensa besar, kisi-kisi, dudukan U yg bisa diputar)
  projector() { const g = new THREE.Group(); const dark = STYLE3D ? new THREE.MeshStandardMaterial({ color: '#1c1d22', roughness: 0.45, metalness: 0.2 }) : toon('#1c1d22');
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.26, 0.3, 4, 0.05), dark); body.castShadow = true; body.position.y = 0.36; g.add(body);
    const grillT = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#1c1d22'; x.fillRect(0, 0, w, h); x.fillStyle = '#0c0c10'; for (let i = 0; i < 22; i++) x.fillRect(10, 8 + i * 11, w - 20, 5); });
    const grill = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.22), STYLE3D ? new THREE.MeshStandardMaterial({ map: grillT, roughness: 0.6 }) : toon('#ffffff', { map: grillT })); grill.position.set(0, 0.36, 0.151); g.add(grill);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.06, 40), dark); ring.rotation.x = Math.PI / 2; ring.position.set(-0.02, 0.37, 0.17); g.add(ring);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.065, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#203a8a', roughness: 0.05, metalness: 0.3, clearcoat: 1, emissive: '#3060ff', emissiveIntensity: 0.6 }));
    lens.rotation.x = Math.PI / 2; lens.position.set(-0.02, 0.37, 0.195); g.add(lens);
    const logoT = canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#1c1d22'; x.fillRect(0, 0, w, h); x.fillStyle = '#e8e8ec'; x.font = '800 40px Poppins'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('GOBOOX', w / 2, h / 2); });
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), new THREE.MeshBasicMaterial({ map: logoT })); logo.rotation.y = Math.PI / 2; logo.position.set(0.171, 0.43, 0.0); g.add(logo);
    for (const sx of [-1, 1]) { const arm = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.3, 0.08, 2, 0.012), dark); arm.position.set(sx * 0.185, 0.22, 0); g.add(arm); const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 24), dark); knob.rotation.z = Math.PI / 2; knob.position.set(sx * 0.2, 0.36, 0); g.add(knob); }
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.04, 0.26, 3, 0.015), dark); base.position.y = 0.06; base.castShadow = true; g.add(base);
    const glow = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.006, 8, 40), new THREE.MeshBasicMaterial({ color: '#4a8aff' })); glow.rotation.x = Math.PI / 2; glow.position.y = 0.04; glow.scale.set(1.25, 0.75, 1); g.add(glow);
    return g; },
  // --- sorot cahaya proyektor (kerucut tembus pandang) — dari origin ke arah -z sepanjang len
  beam(len = 5, w = 3.2, h = 1.8) { const geo = new THREE.CylinderGeometry(0.01, 1, len, 4, 1, true); geo.rotateY(Math.PI / 4); geo.translate(0, -len / 2, 0); geo.rotateX(Math.PI / 2); geo.scale(w / 1.414, h / 1.414, 1);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#d8ecff', transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); const g = new THREE.Group(); g.add(m); return g; },
  // --- layar pertandingan bola (tekstur kanvas beranimasi, memancarkan cahaya)
  screen(w = 3.2, h = 1.8, label = 'IDN 1 - 0 JPN') { const g = new THREE.Group(); const c = document.createElement('canvas'); c.width = 640; c.height = 360; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); g.add(m);
    const light = new THREE.PointLight('#cfe8ff', 0, 7, 1.2); light.position.set(0, 0, 1.2); g.add(light);
    const pl = [[0.3, 0.4, '#d0302a'], [0.4, 0.6, '#d0302a'], [0.45, 0.3, '#d0302a'], [0.6, 0.5, '#2e6fd0'], [0.65, 0.35, '#2e6fd0'], [0.55, 0.7, '#2e6fd0'], [0.2, 0.5, '#f0c030']];
    g.userData.update = (lt, T) => { const x = c.getContext('2d'); const W2 = c.width, H2 = c.height;
      for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#2f8a3a' : '#35963f'; x.fillRect(i * W2 / 8, 0, W2 / 8, H2); }
      x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 3; x.strokeRect(20, 20, W2 - 40, H2 - 40); x.beginPath(); x.moveTo(W2 / 2, 20); x.lineTo(W2 / 2, H2 - 20); x.stroke(); x.beginPath(); x.arc(W2 / 2, H2 / 2, 45, 0, 7); x.stroke();
      x.strokeRect(20, H2 / 2 - 70, 70, 140); x.strokeRect(W2 - 90, H2 / 2 - 70, 70, 140);
      const bx = W2 * (0.5 + 0.3 * Math.sin(T * 0.9)), by = H2 * (0.5 + 0.28 * Math.sin(T * 1.7 + 1));
      pl.forEach(([px, py, col], i) => { const ax = W2 * px + Math.sin(T * 1.3 + i) * 30 + (bx - W2 * px) * 0.25, ay = H2 * py + Math.cos(T * 1.1 + i * 2) * 20 + (by - H2 * py) * 0.25;
        x.fillStyle = col; x.beginPath(); x.arc(ax, ay, 9, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); });
      x.fillStyle = '#fff'; x.beginPath(); x.arc(bx, by, 6, 0, 7); x.fill();
      x.font = '800 22px Poppins'; const lw = Math.max(150, x.measureText(label).width + 20); x.fillStyle = 'rgba(10,10,20,0.85)'; x.fillRect(24, 24, lw, 34); x.fillStyle = '#fff'; x.fillText(label, 32, 48);
      x.fillStyle = '#f4c430'; x.fillRect(30 + lw, 24, 60, 34); x.fillStyle = '#111'; x.fillText(String(67 + Math.floor(T / 10)) + "'", 38 + lw, 48);
      tex.needsUpdate = true; light.intensity = 3.5; };
    return g; },
  plasticChair(c = '#d0302a') { const g = new THREE.Group(); const m = STYLE3D ? new THREE.MeshStandardMaterial({ color: c, roughness: 0.35 }) : toon(c);
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.05, 0.44, 2, 0.02), m); seat.position.y = 0.45; seat.castShadow = true; g.add(seat);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.42, 0.04, 2, 0.02), m); back.position.set(0, 0.68, -0.21); back.rotation.x = -0.12; g.add(back);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.45, 10), m); l.position.set(sx * 0.19, 0.22, sz * 0.18); g.add(l); } return g; },
  tikar(w = 2.6, d = 1.8) { const t = canvasTex(256, 256, (x, W2, H2) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#d84a3a' : '#f1e4c6'; x.fillRect(i * 32, j * 32, 32, 32); } });
    return box(w, 0.015, d, '#fff', { mat: toon('#ffffff', { map: t }) }); },
  kopiCart() { const g = new THREE.Group(); const tb = box(1.3, 0.06, 0.6, '#a4632a'); tb.position.y = 0.85; g.add(tb);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = box(0.05, 0.85, 0.05, '#6a3a18'); l.position.set(sx * 0.6, 0.42, sz * 0.26); g.add(l); }
    const ter = P.termos('#2e6f9e'); ter.position.set(-0.45, 0.88, 0); g.add(ter);
    for (let i = 0; i < 4; i++) { const c = P.coffee(); c.position.set(-0.15 + i * 0.13, 0.88, 0.12); g.add(c); }
    const gor = P.gorengan(); gor.position.set(0.4, 0.89, -0.05); g.add(gor);
    const sign = P.sign(['KOPI 5RB', 'GORENGAN 2RB'], { bg: '#f4c430', fg: '#7a1a10', w: 512, h: 256, font: '900 64px Poppins', gw: 1.2, gh: 0.55 }); sign.position.set(0, 1.45, -0.25); g.add(sign);
    for (const sx of [-1, 1]) { const p = cyl(0.02, 0.02, 0.6, '#6a3a18', { out: 's' }); p.position.set(sx * 0.55, 1.15, -0.25); g.add(p); }
    return g; },
  // --- motor bebek tua (menghadap +z): ban, spakbor, jok, setang, lampu, bagasi belakang
  motor(c = '#3a6a8a', dusty = false) { const g = new THREE.Group(); const R = (geo, col, o = {}) => { const m = new THREE.Mesh(geo, STYLE3D ? new THREE.MeshStandardMaterial({ color: col, roughness: o.r ?? 0.5, metalness: o.m ?? 0.1 }) : toon(col)); m.castShadow = true; return m; };
    const col = dusty ? new THREE.Color(c).lerp(new THREE.Color('#9a8a78'), 0.45).getStyle() : c;
    for (const z of [0.52, -0.52]) { const w = R(new THREE.TorusGeometry(0.24, 0.07, 14, 28), '#1a1a1e', { r: 0.8 }); w.rotation.y = Math.PI / 2; w.position.set(0, 0.31, z); if (dusty) w.scale.set(1, 0.86, 1); g.add(w);
      const hub = R(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 16), '#b8bcc4', { m: 0.7, r: 0.3 }); hub.rotation.z = Math.PI / 2; hub.position.set(0, 0.31, z); g.add(hub); }
    const body = R(new RoundedBoxGeometry(0.34, 0.36, 0.9, 3, 0.1), col); body.position.set(0, 0.58, -0.12); g.add(body);
    const step = R(new RoundedBoxGeometry(0.36, 0.08, 0.5, 2, 0.03), '#2a2a30'); step.position.set(0, 0.36, 0.12); g.add(step);
    const front = R(new RoundedBoxGeometry(0.3, 0.7, 0.2, 3, 0.08), col); front.position.set(0, 0.72, 0.42); front.rotation.x = -0.25; g.add(front);
    const fender = R(new THREE.TorusGeometry(0.27, 0.05, 8, 20, Math.PI), col); fender.rotation.y = Math.PI / 2; fender.position.set(0, 0.33, 0.52); g.add(fender);
    const seat = R(new RoundedBoxGeometry(0.3, 0.1, 0.6, 3, 0.04), dusty ? '#5a5048' : '#221f22', { r: 0.7 }); seat.position.set(0, 0.82, -0.2); g.add(seat);
    const bar = R(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 10), '#b8bcc4', { m: 0.7 }); bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.12, 0.55); g.add(bar);
    for (const sx of [-1, 1]) { const gr = R(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), '#1a1a1e'); gr.rotation.z = Math.PI / 2; gr.position.set(sx * 0.33, 1.12, 0.55); g.add(gr);
      const mir = R(new THREE.CylinderGeometry(0.05, 0.05, 0.015, 16), '#c8ccd4', { m: 0.8, r: 0.15 }); mir.rotation.x = Math.PI / 2; mir.position.set(sx * 0.2, 1.34, 0.5); g.add(mir); }
    const lamp = R(new THREE.SphereGeometry(0.08, 16, 12), '#fff1c4', { r: 0.1 }); lamp.position.set(0, 1.02, 0.66); lamp.scale.set(1, 0.8, 0.6); g.add(lamp);
    const rack = R(new RoundedBoxGeometry(0.32, 0.05, 0.26, 2, 0.02), '#2a2a30'); rack.position.set(0, 0.9, -0.62); g.add(rack);
    if (dusty) for (let i = 0; i < 18; i++) { const d = R(new THREE.SphereGeometry(0.02, 6, 4), '#8a7a68'); const a = i * 2.4; d.position.set(Math.sin(a) * 0.12, 0.88, -0.2 + Math.cos(a * 1.3) * 0.25); d.scale.y = 0.3; g.add(d); }
    return g; },
  // --- mobil sedan kartun (menghadap +z)
  car(c = '#e8e4dc') { const g = new THREE.Group(); const M = (col, o = {}) => STYLE3D ? new THREE.MeshPhysicalMaterial({ color: col, roughness: o.r ?? 0.25, metalness: o.m ?? 0.3, clearcoat: o.cc ?? 1 }) : toon(col);
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.6, 3.9, 4, 0.22), M(c)); body.position.y = 0.6; body.castShadow = true; g.add(body);
    const cab = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.55, 2.0, 4, 0.22), M(c)); cab.position.set(0, 1.12, -0.2); cab.castShadow = true; g.add(cab);
    const glass = M('#22303e', { r: 0.05, m: 0.1 });
    for (const [w, h, d, x, y, z, rx] of [[1.36, 0.42, 0.05, 0, 1.13, 0.82, -0.5], [1.36, 0.4, 0.05, 0, 1.13, -1.22, 0.5], [0.05, 0.38, 1.6, 0.76, 1.14, -0.2, 0], [0.05, 0.38, 1.6, -0.76, 1.14, -0.2, 0]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glass); p.position.set(x, y, z); p.rotation.x = rx; g.add(p); }
    for (const sx of [-1, 1]) for (const z of [1.25, -1.25]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 24), M('#18181c', { r: 0.8, m: 0, cc: 0 })); w.rotation.z = Math.PI / 2; w.position.set(sx * 0.78, 0.34, z); w.castShadow = true; g.add(w);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.27, 16), M('#c8ccd4', { r: 0.2, m: 0.9 })); hub.rotation.z = Math.PI / 2; hub.position.set(sx * 0.79, 0.34, z); g.add(hub); }
    for (const sx of [-1, 1]) { const hl = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshBasicMaterial({ color: '#fff4d0' })); hl.scale.set(1.3, 0.7, 0.4); hl.position.set(sx * 0.55, 0.68, 1.95); g.add(hl);
      const tl2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.04), new THREE.MeshBasicMaterial({ color: '#d0302a' })); tl2.position.set(sx * 0.55, 0.7, -1.96); g.add(tl2); }
    const grill = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.04), M('#2a2a30', { r: 0.4 })); grill.position.set(0, 0.55, 1.96); g.add(grill);
    return g; },
  // --- bus kota: panjang di sumbu x (depan = +x), sisi pintu menghadap +z. doorOpen = pintu terbuka.
  bus(c = '#2e7fd0', label = 'BUS KOTA', doorOpen = false) { const g = new THREE.Group(); const M = (col, o = {}) => STYLE3D ? new THREE.MeshPhysicalMaterial({ color: col, roughness: o.r ?? 0.3, metalness: o.m ?? 0.2, clearcoat: o.cc ?? 0.8 }) : toon(col);
    const L = 7.2, H = 2.6, W = 2.3; const body = new THREE.Mesh(new RoundedBoxGeometry(L, 1.1, W, 4, 0.2), M(c)); body.position.y = 0.45 + 0.55; body.castShadow = true; g.add(body);
    const top = new THREE.Mesh(new RoundedBoxGeometry(L, 0.5, W, 4, 0.2), M(c)); top.position.y = 0.45 + H - 0.25; top.castShadow = true; g.add(top);
    for (let i = 0; i < 7; i++) for (const sz of [-1, 1]) { const pl = box(0.12, 1.1, 0.08, c, { out: 0.004 }); pl.position.set(-3.45 + i * 1.05, 2.1, sz * (W / 2 - 0.02)); g.add(pl); }
    for (const sx of [-1, 1]) { const ew = box(0.1, 1.1, W, c, { out: 0.004 }); ew.position.set(sx * (L / 2 - 0.05), 2.1, 0); g.add(ew); }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(L + 0.02, 0.22, W + 0.02), M('#f2c230')); stripe.position.y = 1.05; g.add(stripe);
    const roof = new THREE.Mesh(new RoundedBoxGeometry(L - 0.4, 0.18, W - 0.4, 2, 0.06), M('#e8e8ee')); roof.position.y = 0.45 + H + 0.05; g.add(roof);
    const glass = M('#22303e', { r: 0.05, m: 0.1, cc: 1 }); const sglass = STYLE3D ? new THREE.MeshPhysicalMaterial({ color: '#9ec8e8', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false }) : toon('#9ec8e8', { transparent: true, opacity: 0.3 });
    for (const sz of [-1, 1]) for (let i = 0; i < 6; i++) { const x = -2.9 + i * 1.05; if (sz > 0 && i === 5) continue; const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.95, 0.05), sglass); p2.position.set(x, 2.05, sz * (W / 2 + 0.01)); g.add(p2); }
    const ws = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.3, W - 0.3), glass); ws.position.set(L / 2 + 0.01, 1.95, 0); g.add(ws); const rw = ws.clone(); rw.position.x = -L / 2 - 0.01; rw.scale.y = 0.7; rw.position.y = 2.15; g.add(rw);
    const dp = new THREE.Group(); const d1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.1, 0.06), glass); d1.position.set(0.475, 0, 0); dp.add(d1); const fr = box(0.97, 0.1, 0.07, '#c0c4cc', { out: false }); fr.position.set(0.475, 0.5, 0.01); dp.add(fr);
    dp.position.set(L / 2 - 1.55, 1.55, W / 2 + 0.03); if (doorOpen) dp.rotation.y = -1.6; g.add(dp);
    const sg = textTex([label], { bg: '#111', fg: '#ffb020', w: 512, h: 96, font: '900 64px Poppins' }); const sn = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.32), new THREE.MeshBasicMaterial({ map: sg, toneMapped: false })); sn.position.set(L / 2 + 0.04, 2.8, 0); sn.rotation.y = Math.PI / 2; g.add(sn);
    const side = textTex([label], { bg: c, fg: '#ffffff', w: 1024, h: 128, font: '900 96px Poppins' }); const sd = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.45), new THREE.MeshBasicMaterial({ map: side, toneMapped: false, transparent: true })); sd.position.set(-0.8, 1.35, W / 2 + 0.03); g.add(sd);
    for (const sz of [-1, 1]) for (const x of [2.3, -2.3]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.34, 24), M('#18181c', { r: 0.8, m: 0, cc: 0 })); w.rotation.x = Math.PI / 2; w.position.set(x, 0.48, sz * (W / 2 - 0.1)); w.castShadow = true; g.add(w);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.36, 16), M('#c8ccd4', { r: 0.2, m: 0.9 })); hub.rotation.x = Math.PI / 2; hub.position.copy(w.position); g.add(hub); }
    for (const sz of [-1, 1]) { const hl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), new THREE.MeshBasicMaterial({ color: '#fff4d0' })); hl.scale.set(0.4, 0.8, 1.2); hl.position.set(L / 2 + 0.02, 0.95, sz * 0.8); g.add(hl);
      const arm = box(0.5, 0.05, 0.05, '#222', { out: false }); arm.position.set(L / 2 - 0.05, 2.4, sz * (W / 2 + 0.25)); g.add(arm); const mir = box(0.08, 0.4, 0.25, '#222', { out: 0.004 }); mir.position.set(L / 2 + 0.2, 2.2, sz * (W / 2 + 0.45)); mir.name = 'spion'; g.add(mir); }
    return g; },
  // --- truk derek dishub: kabin di +x, bak + lengan derek di -x
  towTruck(c = '#f07a1a') { const g = new THREE.Group(); const M = (col, o = {}) => STYLE3D ? new THREE.MeshPhysicalMaterial({ color: col, roughness: o.r ?? 0.3, metalness: o.m ?? 0.2, clearcoat: o.cc ?? 0.8 }) : toon(col);
    const cab = new THREE.Mesh(new RoundedBoxGeometry(1.8, 1.8, 2.2, 4, 0.2), M(c)); cab.position.set(1.6, 1.45, 0); cab.castShadow = true; g.add(cab);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 1.9), M('#22303e', { r: 0.05 })); ws.position.set(2.51, 1.85, 0); g.add(ws);
    for (const sz of [-1, 1]) { const sw = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.05), M('#22303e', { r: 0.05 })); sw.position.set(1.7, 1.85, sz * 1.11); g.add(sw); }
    const bed = new THREE.Mesh(new RoundedBoxGeometry(3.4, 0.4, 2.2, 2, 0.08), M('#3a3a42')); bed.position.set(-1.1, 0.85, 0); bed.castShadow = true; g.add(bed);
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.3, 2.8, 2, 0.06), M('#f2c230')); arm.rotation.y = Math.PI / 2; arm.rotation.z = 0.5; arm.position.set(-1.6, 1.7, 0); arm.castShadow = true; g.add(arm);
    const hook = mk(new THREE.TorusGeometry(0.12, 0.035, 8, 16, Math.PI * 1.4), '#c0c4cc', { out: 's' }); hook.position.set(-3.0, 1.6, 0); g.add(hook); const chain = cyl(0.015, 0.015, 0.8, '#888', { out: false }); chain.position.set(-2.95, 2.05, 0); g.add(chain);
    const bc = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffb020' })); bc.position.set(1.6, 2.45, 0); g.add(bc);
    const tx = textTex(['DEREK'], { bg: c, fg: '#ffffff', w: 512, h: 128, font: '900 100px Poppins' }); for (const sz of [-1, 1]) { const t = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.35), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false })); t.position.set(1.5, 1.1, sz * 1.115); if (sz < 0) t.rotation.y = Math.PI; g.add(t); }
    for (const sz of [-1, 1]) for (const x of [1.7, -0.6, -1.9]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 24), M('#18181c', { r: 0.8, m: 0, cc: 0 })); w.rotation.x = Math.PI / 2; w.position.set(x, 0.42, sz * 1.0); w.castShadow = true; g.add(w); }
    return g; },
  // --- satu gorengan untuk dilempar: kind = bakwan | tahu | cireng (ukuran dibesarkan agar terbaca di layar)
  goreng(kind = 'bakwan') { const g = new THREE.Group();
    if (kind === 'tahu') { const t = mk(new THREE.ConeGeometry(0.16, 0.13, 3), '#e0a03a', { out: 's' }); t.rotation.x = Math.PI / 2; t.scale.set(1, 1, 0.9); g.add(t); const f = sph(0.05, '#6a9a3a', { out: false }); f.position.set(0, 0.02, 0.05); f.scale.set(1.4, 0.5, 0.6); g.add(f); }
    else if (kind === 'cireng') { const c = sph(0.13, '#efe2c4', { out: 's' }); c.scale.set(1.3, 0.35, 0.9); g.add(c); const rr = rnd(3); for (let i = 0; i < 6; i++) { const d = sph(0.025, '#d8bf8a', { out: false }); d.position.set(-0.1 + rr() * 0.2, 0.04, -0.06 + rr() * 0.12); g.add(d); } }
    else { const r = rnd(7); for (let i = 0; i < 7; i++) { const b = sph(0.08, i % 3 ? '#c9862a' : '#b06a1e', { out: 's' }); b.scale.set(1.2, 0.45, 1.0); b.position.set((r() - 0.5) * 0.16, (r() - 0.5) * 0.03, (r() - 0.5) * 0.14); g.add(b); }
      for (let i = 0; i < 5; i++) { const c = cyl(0.012, 0.012, 0.08, '#f07a2a', { out: false }); c.rotation.z = Math.PI / 2; c.rotation.y = r() * 3; c.position.set((r() - 0.5) * 0.16, 0.04, (r() - 0.5) * 0.12); g.add(c); } }
    return g; },
  // --- gerobak gorengan: meja + kaca etalase + wajan
  gerobakGoreng() { const g = new THREE.Group(); const t = box(1.6, 0.9, 0.8, '#3a7ac0', { out: 0.01 }); t.position.y = 0.45; g.add(t);
    const gl = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 0.6), STYLE3D ? new THREE.MeshPhysicalMaterial({ color: '#cfe8f0', transparent: true, opacity: 0.3, roughness: 0.05 }) : toon('#cfe8f0')); gl.position.y = 1.15; g.add(gl);
    for (let i = 0; i < 9; i++) { const f = sph(0.07, i % 2 ? '#c9862a' : '#e0a03a', { out: 's' }); f.scale.set(1.3, 0.5, 1); f.position.set(-0.55 + (i % 5) * 0.27, 0.96, -0.12 + Math.floor(i / 5) * 0.22); g.add(f); }
    const w = mk(new THREE.SphereGeometry(0.35, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#2a2a2e', { out: 's' }); w.position.set(0.55, 1.25, 0.0); g.add(w); const oil = cyl(0.33, 0.33, 0.01, '#e0b040', { out: false }); oil.position.set(0.55, 1.12, 0); g.add(oil);
    const sg = textTex(['GORENGAN'], { bg: '#f2c230', fg: '#c0281e', w: 512, h: 128, font: '900 90px Poppins' }); const sn = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), new THREE.MeshBasicMaterial({ map: sg, toneMapped: false })); sn.position.set(0, 0.6, 0.41); g.add(sn);
    for (const sx of [-1, 1]) { const wh = cyl(0.18, 0.18, 0.06, '#222', { out: 's' }); wh.rotation.x = Math.PI / 2; wh.position.set(sx * 0.6, 0.18, 0.42); g.add(wh); }
    return g; },
  cone() { const g = new THREE.Group(); const m = STYLE3D ? new THREE.MeshStandardMaterial({ color: '#f07a1a', roughness: 0.45 }) : toon('#f07a1a');
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.55, 24), m); c.position.y = 0.3; c.castShadow = true; g.add(c);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.1, 24), STYLE3D ? new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.3 }) : toon('#f4f4f0')); band.position.y = 0.33; g.add(band);
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.04, 0.36, 2, 0.01), m); base.position.y = 0.02; g.add(base); return g; },
  vest() { const g = new THREE.Group(); const m = STYLE3D ? new THREE.MeshStandardMaterial({ color: '#f07a1a', roughness: 0.5, side: THREE.DoubleSide }) : toon('#f07a1a', { side: THREE.DoubleSide });
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.5, 32, 1, true), m); v.position.y = 1.18; g.add(v);
    for (const y of [1.05, 1.25]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.322, 0.332, 0.05, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#f0f0e0', side: THREE.DoubleSide })); st.position.y = y; g.add(st); } return g; },
  money(c = '#c0392b') { const g = new THREE.Group(); const b = box(0.3, 0.01, 0.14, c, { out: 0.005 }); g.add(b); const w = box(0.1, 0.012, 0.1, '#f1ede2', { out: 0 }); w.position.x = 0.07; g.add(w); return g; },
  // ===== tema kekaisaran Tiongkok
  guanHat() { const g = new THREE.Group(); const b = cyl(0.3, 0.34, 0.22, '#141218'); g.add(b); const t = sph(0.22, '#141218', { out: 'm' }); t.position.set(0, 0.12, -0.05); t.scale.set(1, 0.7, 0.9); g.add(t);
    for (const sx of [-1, 1]) { const w = box(0.36, 0.06, 0.012, '#141218', { out: 0.006 }); w.position.set(sx * 0.46, 0.06, -0.12); w.rotation.z = sx * 0.1; g.add(w); } return g; },
  phoenixCrown() { const g = new THREE.Group(); const b = mk(new THREE.CylinderGeometry(0.26, 0.3, 0.2, 32, 1, true), '#f2c230', { out: 's' }); b.userData.mesh.material = toon('#f2c230', { side: THREE.DoubleSide, metalness: 0.6, roughness: 0.3 }); g.add(b);
    for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.32; const w = mk(new THREE.ConeGeometry(0.05, 0.3, 6), '#f2c230', { out: 's' }); w.position.set(Math.sin(a) * 0.26, 0.2, Math.cos(a) * 0.26); w.rotation.set(Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3); g.add(w);
      const pearl = sph(0.025, i % 2 ? '#d0302a' : '#f4f0e6', { out: false }); pearl.position.set(Math.sin(a) * 0.28, 0.02, Math.cos(a) * 0.28); g.add(pearl); }
    const ph = mk(new THREE.ConeGeometry(0.07, 0.32, 5), '#d0302a', { out: 's' }); ph.position.set(0, 0.32, 0.1); ph.rotation.x = 0.5; g.add(ph); return g; },
  helmCN(c = '#5a2a2a') { const g = new THREE.Group(); const h = mk(new THREE.SphereGeometry(0.4, 32, 16, 0, Math.PI * 2, 0, 1.3), c, { out: 'm' }); g.add(h); const sp = mk(new THREE.ConeGeometry(0.05, 0.3, 10), '#d0302a', { out: 's' }); sp.position.y = 0.48; g.add(sp); return g; },
  spear() { const g = new THREE.Group(); const sh = cyl(0.018, 0.018, 2.2, '#7a4a24', { out: 's' }); sh.position.y = 1.1; g.add(sh); const tip = mk(new THREE.ConeGeometry(0.05, 0.25, 4), '#c8ccd4', { out: 's' }); tip.position.y = 2.32; g.add(tip);
    const tas = mk(new THREE.ConeGeometry(0.06, 0.14, 10), '#d0302a', { out: false }); tas.position.y = 2.14; tas.rotation.x = Math.PI; g.add(tas); return g; },
  spearPile(n = 14) { const g = new THREE.Group(); const r = rnd(41); for (let i = 0; i < n; i++) { const sp2 = P.spear(); sp2.rotation.set(Math.PI / 2 + (r() - 0.5) * 0.1, 0, (r() - 0.5) * 0.3); sp2.position.set((r() - 0.5) * 0.6, 0.05 + Math.floor(i / 5) * 0.06, 1.1 + (r() - 0.5) * 0.2); sp2.position.z -= 1.1; g.add(sp2); } return g; },
  bow() { const g = new THREE.Group(); const arc = mk(new THREE.TorusGeometry(0.45, 0.02, 8, 24, Math.PI * 0.8), '#6a3a18', { out: 's' }); arc.rotation.z = Math.PI * 0.6; g.add(arc); const str = cyl(0.004, 0.004, 0.86, '#f1ede2', { out: false }); str.position.x = -0.13; g.add(str); return g; },
  riceSack(c = '#e8dcc0') { const g = new THREE.Group(); const b = sph(0.32, c, { out: 'm' }); b.scale.set(1, 1.15, 0.8); b.position.y = 0.34; g.add(b); const tie = cyl(0.08, 0.12, 0.12, '#c9a04a', { out: 's' }); tie.position.y = 0.72; g.add(tie);
    const lab = box(0.25, 0.18, 0.01, '#d0302a', { out: 0 }); lab.position.set(0, 0.38, 0.26); g.add(lab); return g; },
  silverChest() { const g = new THREE.Group(); const b = box(0.7, 0.4, 0.45, '#5a2a12'); b.position.y = 0.2; g.add(b); const band = box(0.72, 0.06, 0.47, '#c8ccd4', { out: 0.006 }); band.position.y = 0.3; g.add(band);
    const r = rnd(13); for (let i = 0; i < 16; i++) { const ing = mk(new THREE.CapsuleGeometry(0.035, 0.08, 4, 10), '#e4e8ee', { out: 's' }); ing.userData.mesh.material = toon('#e4e8ee', { metalness: 0.9, roughness: 0.2 }); ing.rotation.z = Math.PI / 2; ing.position.set((r() - 0.5) * 0.5, 0.42 + r() * 0.06, (r() - 0.5) * 0.3); g.add(ing); }
    return g; },
  horse(c = '#8a5a3a') { const g = new THREE.Group(); const body = mk(new THREE.CapsuleGeometry(0.28, 0.75, 6, 16), c, { out: 'm' }); body.rotation.x = Math.PI / 2; body.position.y = 1.05; g.add(body);
    const neck = mk(new THREE.CapsuleGeometry(0.15, 0.4, 4, 12), c, { out: 'm' }); neck.position.set(0, 1.42, 0.55); neck.rotation.x = 0.6; g.add(neck);
    const head = mk(new THREE.CapsuleGeometry(0.13, 0.32, 4, 12), c, { out: 'm' }); head.position.set(0, 1.68, 0.8); head.rotation.x = 1.25; g.add(head);
    for (const sx of [-1, 1]) { const ear = mk(new THREE.ConeGeometry(0.04, 0.12, 6), c, { out: 's' }); ear.position.set(sx * 0.06, 1.86, 0.66); g.add(ear);
      const eye = sph(0.025, '#141218', { out: false }); eye.position.set(sx * 0.1, 1.74, 0.82); g.add(eye); }
    const mane = mk(new THREE.CapsuleGeometry(0.05, 0.45, 4, 8), '#2a1a12', { out: 's' }); mane.position.set(0, 1.62, 0.48); mane.rotation.x = 0.6; g.add(mane);
    for (const [x, z] of [[-0.16, 0.42], [0.16, 0.42], [-0.16, -0.42], [0.16, -0.42]]) { const l = cyl(0.05, 0.045, 0.85, c, { out: 's' }); l.position.set(x, 0.45, z); g.add(l); const hf = cyl(0.06, 0.06, 0.08, '#2a1a12', { out: 's' }); hf.position.set(x, 0.04, z); g.add(hf); }
    const tail = mk(new THREE.CapsuleGeometry(0.05, 0.45, 4, 8), '#2a1a12', { out: 's' }); tail.position.set(0, 0.95, -0.72); tail.rotation.x = -0.5; g.add(tail);
    const saddle = box(0.5, 0.06, 0.4, '#d0302a', { out: 0.008 }); saddle.position.set(0, 1.34, 0.05); g.add(saddle); return g; },
  carriage() { const g = new THREE.Group(); const cab = box(1.2, 1.0, 1.4, '#8a2a20'); cab.position.y = 1.0; g.add(cab); const roof = mk(new THREE.ConeGeometry(1.1, 0.5, 4), '#3a2a1a', { out: 'm' }); roof.rotation.y = Math.PI / 4; roof.position.y = 1.75; roof.scale.set(1, 1, 1.15); g.add(roof);
    const win = box(0.5, 0.4, 0.02, '#f2c230', { out: 0.006 }); win.position.set(0, 1.1, 0.71); g.add(win);
    for (const sx of [-1, 1]) { const w = mk(new THREE.TorusGeometry(0.38, 0.05, 8, 20), '#5a3a20', { out: 's' }); w.rotation.y = Math.PI / 2; w.position.set(sx * 0.66, 0.38, 0); g.add(w); }
    for (const sx of [-1, 1]) { const sh2 = cyl(0.025, 0.025, 1.6, '#5a3a20', { out: 's' }); sh2.rotation.x = Math.PI / 2; sh2.position.set(sx * 0.4, 0.7, 1.4); g.add(sh2); } return g; },
  ropeCoil() { const g = new THREE.Group(); for (let i = 0; i < 4; i++) { const t = mk(new THREE.TorusGeometry(0.16 - i * 0.01, 0.022, 8, 24), '#c9a060', { out: 's' }); t.rotation.x = Math.PI / 2; t.position.y = 0.03 + i * 0.04; g.add(t); } return g; },
  swing() { const g = new THREE.Group(); for (const sx of [-1, 1]) { const r = cyl(0.012, 0.012, 1.6, '#c9a060', { out: 's' }); r.position.set(sx * 0.35, 1.3, 0); g.add(r); }
    const seat = box(0.85, 0.05, 0.28, '#8a5a2a'); seat.position.y = 0.5; g.add(seat); const branch = cyl(0.06, 0.06, 1.6, '#5a3a20'); branch.rotation.z = Math.PI / 2; branch.position.y = 2.1; g.add(branch); return g; },
  lanternCN(c = '#d0302a') { const g = new THREE.Group(); const b = sph(0.2, c, { out: 's' }); b.scale.set(1, 0.85, 1); b.userData.mesh.material = STYLE3D ? new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6, roughness: 0.5 }) : toon(c); g.add(b);
    for (const y of [-0.17, 0.17]) { const cp = cyl(0.08, 0.08, 0.04, '#f2c230', { out: false }); cp.position.y = y; g.add(cp); } const ts = cyl(0.01, 0.01, 0.18, '#f2c230', { out: false }); ts.position.y = -0.28; g.add(ts); return g; },
  bakpao(n = 3) { const g = new THREE.Group(); const st = cyl(0.26, 0.24, 0.12, '#c89a5a'); st.position.y = 0.06; g.add(st);
    const rim = mk(new THREE.TorusGeometry(0.255, 0.018, 8, 28), '#a87a3a', { out: false }); rim.rotation.x = Math.PI / 2; rim.position.y = 0.12; g.add(rim);
    const pts = [[0, 0], [-0.1, 0.07], [0.1, 0.07], [-0.06, -0.09], [0.08, -0.08]].slice(0, n);
    for (const [x, z] of pts) { const b = sph(0.075, '#fbf4e6', { out: 's' }); b.scale.set(1, 0.72, 1); b.position.set(x, 0.17, z); g.add(b); const d = sph(0.012, '#d0302a', { out: false }); d.position.set(x, 0.225, z); g.add(d); }
    return g; },
  flagCN(c = '#d0302a', h = 2.4) { const g = new THREE.Group(); const pole = cyl(0.025, 0.03, h, '#5a3a20', { out: 's' }); pole.position.y = h / 2; g.add(pole);
    const tip = sph(0.05, '#f2c230', { out: false }); tip.position.y = h + 0.03; g.add(tip);
    const fl = new THREE.Group(); fl.position.set(0.03, h - 0.08, 0); g.add(fl); g.userData.flag = fl;
    const ban = box(0.8, 0.55, 0.02, c, { out: 0.006 }); ban.position.set(0.4, -0.28, 0); fl.add(ban);
    const em = cyl(0.13, 0.13, 0.03, '#f2c230', { out: false }); em.rotation.x = Math.PI / 2; em.position.set(0.4, -0.28, 0.012); fl.add(em);
    g.userData.update = (t) => { fl.rotation.y = Math.sin(t * 3.1) * 0.25; }; return g; },
  broom() { const g = new THREE.Group(); const st = cyl(0.018, 0.018, 1.3, '#a87a3a', { out: 's' }); st.position.y = 0.75; g.add(st);
    const br = mk(new THREE.ConeGeometry(0.16, 0.3, 16), '#d8b860', { out: 's' }); br.position.y = 0.12; g.add(br); return g; },
  army(rows = 8, cols = 16, c = '#3a2a3a', gap = 0.9) { const g = new THREE.Group(); const n = rows * cols; const r = rnd(11);
    const parts = [[new THREE.CylinderGeometry(0.2, 0.26, 0.9, 10), c, 0.75], [new THREE.SphereGeometry(0.22, 12, 8), '#f1e2c4', 1.4], [new THREE.ConeGeometry(0.26, 0.32, 10), '#5a2a2a', 1.66]];
    const off = []; for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) off.push([(j - (cols - 1) / 2) * gap + (r() - 0.5) * 0.2, -i * gap * 1.1 + (r() - 0.5) * 0.2]);
    const m4 = new THREE.Matrix4();
    for (const [geo, col, y] of parts) { const im = new THREE.InstancedMesh(geo, toon(col), n); im.castShadow = true; im.receiveShadow = true;
      off.forEach(([x, z], k) => { m4.makeTranslation(x, y, z); im.setMatrixAt(k, m4); }); g.add(im); }
    const sp = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.015, 2.2, 5), toon('#7a4a24'), n);
    off.forEach(([x, z], k) => { m4.makeTranslation(x + 0.3, 1.1, z); sp.setMatrixAt(k, m4); }); g.add(sp);
    for (let i = 0; i < 6; i++) { const f = P.flagCN('#2a2a3a', 3.4); f.position.set((i - 2.5) * cols * gap / 6, 0, -r() * rows * gap); g.add(f); }
    g.userData.update = (t) => g.children.forEach(ch => ch.userData.update && ch.userData.update(t + ch.position.x)); return g; },
  scroll() { const g = new THREE.Group(); const p2 = box(0.5, 0.005, 0.32, '#f2e6c4', { out: 0.005 }); g.add(p2); for (const sx of [-1, 1]) { const r = cyl(0.025, 0.025, 0.36, '#d0302a', { out: 's' }); r.rotation.x = Math.PI / 2; r.position.x = sx * 0.26; g.add(r); } return g; },
  curtainCN(open = false) { const g = new THREE.Group(); const t = canvasTex(256, 512, (x, w, h) => { const gr = x.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#8a1a1a'); gr.addColorStop(0.5, '#c0302a'); gr.addColorStop(1, '#8a1a1a'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 6; for (let i = 0; i < 10; i++) { x.beginPath(); x.moveTo(i * 26, 0); x.lineTo(i * 26 + 6, h); x.stroke(); } x.fillStyle = '#f2c230'; x.fillRect(0, 0, w, 24); });
    for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3.2), STYLE3D ? new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, side: THREE.DoubleSide, transparent: true, opacity: 0.93 }) : toon('#ffffff', { map: t, side: THREE.DoubleSide }));
      m.position.set(sx * (open ? 1.9 : 0.7), 1.6, 0); if (open) m.scale.x = 0.5; g.add(m); }
    const rod = cyl(0.04, 0.04, 3.4, '#f2c230', { out: 's' }); rod.rotation.z = Math.PI / 2; rod.position.y = 3.22; g.add(rod); return g; },
  silverOre() { const g = new THREE.Group(); const r = rnd(7); for (let i = 0; i < 7; i++) { const c = mk(new THREE.OctahedronGeometry(0.12 + r() * 0.1, 0), '#dfe6f0', { out: 's' }); c.userData.mesh.material = STYLE3D ? new THREE.MeshStandardMaterial({ color: '#e8eef6', metalness: 0.95, roughness: 0.12, emissive: '#9ab0d0', emissiveIntensity: 0.25 }) : toon('#dfe6f0');
    c.position.set((r() - 0.5) * 0.7, 0.1 + r() * 0.25, (r() - 0.5) * 0.4); c.rotation.set(r() * 3, r() * 3, 0); c.scale.y = 1.4; g.add(c); } return g; },
  torch() { const g = new THREE.Group(); const st = cyl(0.03, 0.035, 1.2, '#5a3a20', { out: 's' }); st.position.y = 0.6; g.add(st);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 10), new THREE.MeshBasicMaterial({ color: '#ffb030' })); fl.position.y = 1.32; g.add(fl); const fl2 = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 10), new THREE.MeshBasicMaterial({ color: '#fff0a0' })); fl2.position.y = 1.28; g.add(fl2);
    const li = new THREE.PointLight('#ff9a40', 2.2, 5, 1.4); li.position.y = 1.4; g.add(li); return g; },
  kresek() { const g = new THREE.Group(); const b = mk(new THREE.SphereGeometry(0.42, 32, 20, 0, Math.PI * 2, 0, 1.7), '#f1ede2', { out: 'm' }); b.userData.mesh.material = toon('#f1ede2', { side: THREE.DoubleSide }); b.scale.set(1, 0.95, 1); g.add(b);
    for (const sx of [-1, 1]) { const e = mk(new THREE.TorusGeometry(0.07, 0.018, 8, 20), '#f1ede2', { out: 's' }); e.position.set(sx * 0.2, 0.42, 0); e.rotation.z = -sx * 0.4; g.add(e); } return g; },
  helmet(c = '#2a4fa0') { const g = new THREE.Group(); const h = mk(new THREE.SphereGeometry(0.4, 32, 20, 0, Math.PI * 2, 0, 1.5), c, { out: 'm' }); g.add(h); const v = mk(new THREE.SphereGeometry(0.405, 32, 10, Math.PI / 2 - 0.8, 1.6, 0.9, 0.5), '#d9e6ee', { out: false }); g.add(v); return g; },
  tree(s = 1) { const g = new THREE.Group(); const t = cyl(0.1 * s, 0.14 * s, 1.4 * s, '#6b3a1a'); t.position.y = 0.7 * s; g.add(t);
    [[0, 1.9, 0, 0.75], [0.45, 1.6, 0.1, 0.55], [-0.45, 1.65, 0, 0.55], [0.1, 2.3, 0, 0.5]].forEach(([x, y, z, r]) => { const b = mk(new THREE.IcosahedronGeometry(r * s, 1), '#3e7d2c', { out: 'm' }); b.position.set(x * s, y * s, z * s); g.add(b); }); return g; },
};

// ---------------------------------------------------------------- sets
const sets = {};
let sun, hemi, fill, lampLight;
function lights() {
  hemi = new THREE.HemisphereLight(0xfff2e2, 0x5a3a28, 0.9); scene.add(hemi);
  fill = new THREE.AmbientLight(0x8a6a58, 0.6); scene.add(fill);
  sun = new THREE.DirectionalLight(0xffeedb, 3.2);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  const c = sun.shadow.camera; c.left = -9; c.right = 9; c.top = 9; c.bottom = -9; c.near = 0.5; c.far = 40;
  scene.add(sun); scene.add(sun.target);
  lampLight = new THREE.PointLight(0xffc070, 0, 6, 1.6); scene.add(lampLight);
}
function windowFrame(w = 2.4, h = 1.8, cols = 3, rows = 2) { // bingkai jendela → bayangan kisi di dinding
  const g = new THREE.Group(); const t = 0.09;
  for (let i = 0; i <= cols; i++) { const b = box(t, h, t, '#5a2a12', { out: 0 }); b.position.x = -w / 2 + i * w / cols; g.add(b); }
  for (let j = 0; j <= rows; j++) { const b = box(w, t, t, '#5a2a12', { out: 0 }); b.position.y = -h / 2 + j * h / rows; g.add(b); }
  return g;
}
function buildWarung() { // interior warung kayu (referensi 1 & 2)
  const g = new THREE.Group(); g.name = 'warung';
  const floorT = woodTex('#9a5426', { planks: 8, seed: 31, nails: true }); floorT.wrapS = floorT.wrapT = THREE.RepeatWrapping; floorT.repeat.set(3, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), toon('#ffffff', { map: floorT })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wallT = woodTex('#7e4a24', { planks: 10, seed: 41, nails: false }); wallT.wrapS = wallT.wrapT = THREE.RepeatWrapping; wallT.repeat.set(2, 1.4);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), toon('#ffffff', { map: wallT })); back.position.set(0, 3, -3); back.receiveShadow = true; g.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), toon('#ffffff', { map: wallT })); left.position.set(-5, 3, 2); left.rotation.y = Math.PI / 2; left.receiveShadow = true; g.add(left);
  const right = left.clone(); right.position.set(5, 3, 2); right.rotation.y = -Math.PI / 2; g.add(right);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), toon('#3a1a0c')); ceil.position.y = 4.2; ceil.rotation.x = Math.PI / 2; g.add(ceil);
  // tiang & balok
  for (const x of [-2.6, 0.2, 2.9]) { const p = box(0.18, 4.2, 0.18, '#4e2410'); p.position.set(x, 2.1, -2.85); g.add(p); }
  const beam = box(10, 0.16, 0.16, '#4e2410'); beam.position.set(0, 2.45, -2.85); g.add(beam);
  // rak barang di dinding belakang
  const sh = P.shelf(4.6, 4, 6); sh.position.set(-0.3, 0.9, -2.75); g.add(sh);
  const lamp = P.lamp(); lamp.position.set(0.3, 3.3, -1.2); g.add(lamp);
  const cal = P.calendar(); cal.position.set(2.2, 2.0, -2.94); g.add(cal);
  // jendela di kanan → cahaya sore masuk
  const wf = windowFrame(2.2, 1.6, 3, 2); wf.position.set(4.95, 2.4, 0.3); wf.rotation.y = -Math.PI / 2; g.add(wf);
  // etalase / meja kasir
  const counter = P.counter(2.4, 1.05, 0.95); counter.position.set(0, 0, 0); g.add(counter);
  g.userData = { interior: true, lampPos: [0.3, 3.0, -1.0], sun: [9, 6.5, 2.2], sunTarget: [-1, 0.6, -1], sunI: 3.0, hemi: 1.15, amb: 0.8, lamp: 0.0, bg: '#2a1206', counterTop: counter.userData.top };
  return g;
}
function buildStreet() { // gang pasar dengan deret warung & BANK di ujung (referensi 1)
  const g = new THREE.Group(); g.name = 'street';
  const groundT = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#b08a4a'; x.fillRect(0, 0, w, h); const r = rnd(8); for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(${90 + r() * 60},${60 + r() * 40},${20 + r() * 20},0.5)`; x.fillRect(r() * w, r() * h, 3, 3); } }, { repeat: [2, 8] });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6, 40), toon('#ffffff', { map: groundT })); ground.rotation.x = -Math.PI / 2; ground.position.z = -14; ground.receiveShadow = true; g.add(ground);
  const sideT = brickTex('#cbb68a');
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const z = -i * 4.2; const st = new THREE.Group();
      const wallB = box(0.3, 3.4, 4.0, '#d9c7a0', { mat: toon('#ffffff', { map: sideT }) }); wallB.position.set(sx * 3.4, 1.7, z); st.add(wallB);
      const sh = P.shelf(2.6, 3, 10 + i + (sx > 0 ? 20 : 0)); sh.rotation.y = -sx * Math.PI / 2; sh.position.set(sx * 3.15, 0.2, z); st.add(sh);
      const cnt = box(0.7, 0.9, 3.4, '#7a3a1a', { mat: toon('#ffffff', { map: woodTex('#7a3a1a', { planks: 4, seed: i }) }) }); cnt.position.set(sx * 2.55, 0.45, z); st.add(cnt);
      // atap/terpal garis
      const at = canvasTex(256, 128, (x, w, h) => { const cs = [['#f0f0e8', '#e47b2a'], ['#f0f0e8', '#2f7fbf'], ['#f0f0e8', '#3a9a4a'], ['#f0f0e8', '#d24a3a']][(i + (sx > 0 ? 1 : 0)) % 4]; for (let k = 0; k < 8; k++) { x.fillStyle = cs[k % 2]; x.fillRect(k * w / 8, 0, w / 8, h); } });
      const aw = box(1.3, 0.05, 3.8, '#fff', { mat: toon('#ffffff', { map: at }), out: 0.012 }); aw.position.set(sx * 2.45, 2.55, z); aw.rotation.z = sx * 0.38; st.add(aw);
      const sg = P.sign(['WARUNG'], { bg: '#f1e4c6', fg: '#b3261e', w: 512, h: 128, font: '800 70px Poppins' }); sg.scale.set(0.9, 0.36, 1); sg.rotation.y = -sx * Math.PI / 2; sg.position.set(sx * 3.2, 2.95, z); st.add(sg);
      g.add(st);
    }
  }
  // gedung bank di ujung
  const bank = box(7, 4.2, 0.6, '#ddd0ae', { mat: toon('#ffffff', { map: brickTex('#e2d6b6') }) }); bank.position.set(0, 2.1, -29); g.add(bank);
  const bs = P.sign(['BANK'], { bg: '#2c6fb0', fg: '#ffffff', w: 512, h: 128, font: '800 80px Poppins' }); bs.scale.set(1.6, 0.6, 1); bs.position.set(0, 3.4, -28.65); g.add(bs);
  const door = box(1.6, 1.0, 0.1, '#3a2418'); door.position.set(0, 2.0, -28.66); g.add(door);
  const skyM = new THREE.MeshBasicMaterial({ color: '#9ec7dc' }); const sky = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), skyM); sky.position.set(0, 10, -32); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [6, 9, 4], sunTarget: [0, 0, -8], sunI: 3.2, hemi: 1.0, amb: 0.45, lamp: 0, bg: '#9ec7dc' };
  return g;
}
function buildBank() { // loket bank (dinding bata krem, lubang loket gelap)
  const g = new THREE.Group(); g.name = 'bank';
  const floorT = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#b8955a'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(70,40,10,0.4)'; x.lineWidth = 3; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, h); x.moveTo(0, i * 64); x.lineTo(w, i * 64); x.stroke(); } }, { repeat: [6, 6] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), toon('#ffffff', { map: floorT })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wt = brickTex('#e6d8b4'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(3, 2);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), toon('#ffffff', { map: wt })); wall.position.set(0, 3, -1); wall.receiveShadow = true; g.add(wall);
  const hole = box(1.7, 1.3, 0.05, '#2a1a10', { out: 0.02 }); hole.position.set(0, 1.85, -0.95); g.add(hole);
  const sill = box(2.0, 0.08, 0.5, '#6e3418'); sill.position.set(0, 1.2, -0.75); g.add(sill);
  const post = box(0.06, 2.4, 0.06, '#8a8a90'); post.position.set(-1.05, 1.2, -0.7); g.add(post);
  const wf = windowFrame(2.4, 1.8, 2, 2); wf.position.set(4.5, 2.5, 3); wf.rotation.y = -Math.PI / 3; g.add(wf);
  g.userData = { interior: true, lampPos: [0, 3.2, 0.5], sun: [7, 6, 6], sunTarget: [0, 1, -1], sunI: 3.0, hemi: 0.9, amb: 0.5, lamp: 0, bg: '#2a1206', sillTop: 1.24 };
  return g;
}

function buildHalte() { // halte bis di pinggir jalan saat hujan sore
  const g = new THREE.Group(); g.name = 'halte';
  const roadT = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#4a3a34'; x.fillRect(0, 0, w, h); x.fillStyle = '#e8d9a0'; x.fillRect(w / 2 - 6, 0, 12, h / 2); }, { repeat: [1, 6] });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(8, 40), toon('#ffffff', { map: roadT })); road.rotation.x = -Math.PI / 2; road.position.set(0, 0, -10); road.receiveShadow = true; g.add(road);
  const walk = box(4, 0.15, 40, '#b8a07a', { out: 0.01 }); walk.position.set(-6, 0.075, -10); g.add(walk);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(40, 8), toon('#ffffff', { map: brickTex('#c9a878') })); back.position.set(-8, 4, -10); back.rotation.y = Math.PI / 2; g.add(back);
  // halte
  const roofC = '#2f7fbf'; const roof = box(3.2, 0.1, 1.6, roofC); roof.position.set(-5.2, 2.6, 0); roof.rotation.z = 0.08; g.add(roof);
  for (const z of [-0.7, 0.7]) { const p = box(0.08, 2.6, 0.08, '#9a9aa4'); p.position.set(-6.5, 1.3, z); g.add(p); const p2 = box(0.08, 2.4, 0.08, '#9a9aa4'); p2.position.set(-3.9, 1.2, z); g.add(p2); }
  const bench = box(2.0, 0.08, 0.4, '#c9741f'); bench.position.set(-6.0, 0.6, 0); g.add(bench);
  const hs = P.sign(['HALTE'], { bg: '#2f7fbf', fg: '#ffffff', w: 512, h: 128, font: '800 80px Poppins', border: true }); hs.scale.set(0.9, 0.36, 1); hs.position.set(-5.2, 2.95, 0.6); g.add(hs);
  for (let i = 0; i < 4; i++) { const t = P.tree(0.9); t.position.set(-7.4, 0, -6 - i * 6); g.add(t); }
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), new THREE.MeshBasicMaterial({ color: '#8a7d78' })); sky.position.set(0, 10, -30); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [6, 9, 5], sunTarget: [-5, 0, 0], sunI: 1.4, hemi: 1.0, amb: 0.7, lamp: 0, bg: '#8a7d78' };
  return g;
}

function buildIstana() { // ruang makan/tahta istana: dinding batu krem, karpet merah, tiang, jendela tinggi
  const g = new THREE.Group(); g.name = 'istana';
  const ft = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#b89a6a'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(60,40,15,0.5)'; x.lineWidth = 4; for (let i = 0; i <= 2; i++) { x.beginPath(); x.moveTo(i * 128, 0); x.lineTo(i * 128, h); x.moveTo(0, i * 128); x.lineTo(w, i * 128); x.stroke(); } }, { repeat: [7, 7] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), toon('#ffffff', { map: ft })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const carpet = box(1.6, 0.02, 12, '#a8222a', { out: 0.01 }); carpet.position.set(0, 0.01, 1); g.add(carpet);
  const wt = brickTex('#d8c49a'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(3, 1.6);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(16, 8), toon('#ffffff', { map: wt })); back.position.set(0, 4, -4); back.receiveShadow = true; g.add(back);
  for (const sx of [-1, 1]) { const side = new THREE.Mesh(new THREE.PlaneGeometry(16, 8), toon('#ffffff', { map: wt })); side.position.set(sx * 6, 4, 2); side.rotation.y = -sx * Math.PI / 2; side.receiveShadow = true; g.add(side); }
  for (const x of [-3.4, -1.7, 1.7, 3.4]) { const p = cyl(0.22, 0.25, 5, '#e8dcc0', { out: 'm' }); p.position.set(x, 2.5, -3.5); g.add(p); }
  const banner = box(1.0, 2.2, 0.03, '#a8222a', { out: 0.012 }); banner.position.set(-2.55, 3.3, -3.95); g.add(banner); const banner2 = banner.clone(); banner2.position.x = 2.55; g.add(banner2);
  // tahta
  const th = new THREE.Group(); const seat = box(1.0, 0.5, 0.8, '#d4a020'); seat.position.y = 0.25; th.add(seat); const backr = box(1.0, 1.6, 0.15, '#d4a020'); backr.position.set(0, 1.0, -0.35); th.add(backr); const cush = box(0.8, 1.2, 0.05, '#a8222a', { out: 0.008 }); cush.position.set(0, 1.0, -0.26); th.add(cush);
  th.position.set(0, 0, -3.1); g.add(th);
  // meja makan panjang
  const tbl = P.table(3.2, 0.85, 1.0, '#8a4a1e'); tbl.position.set(0, 0, 0); g.add(tbl);
  const cloth = box(3.25, 0.02, 0.6, '#f1e4c6', { out: 0.006 }); cloth.position.set(0, 0.885, 0); g.add(cloth);
  for (const x of [-1.2, 1.2]) { const c = P.bottle('#f2c230'); c.position.set(x, 0.9, -0.2); g.add(c); }
  const wf = windowFrame(1.8, 2.4, 2, 3); wf.position.set(5.95, 3.0, 0.5); wf.rotation.y = -Math.PI / 2; g.add(wf);
  g.userData = { interior: true, lampPos: [0, 3.6, 0.5], sun: [10, 7, 2.5], sunTarget: [-1, 0.6, -0.5], sunI: 3.0, hemi: 1.1, amb: 0.75, lamp: 0, bg: '#2a1206', tableTop: 0.895 };
  return g;
}
function buildTaman() { // taman istana: rumput, pagar tanaman, pohon, tembok istana
  const g = new THREE.Group(); g.name = 'taman';
  const gt = grassTex(); gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(8, 8);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), toon('#ffffff', { map: gt })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  const wall = box(30, 4, 0.6, '#d8c49a', { mat: toon('#ffffff', { map: brickTex('#d8c49a') }) }); wall.position.set(0, 2, -6); g.add(wall);
  for (let i = -3; i <= 3; i++) { const t = P.tree(1.1); t.position.set(i * 2.6, 0, -4.6 + (i % 2) * 0.4); g.add(t); }
  for (const sx of [-1, 1]) { const hedge = box(0.6, 0.7, 8, '#3e7d2c'); hedge.position.set(sx * 2.4, 0.35, 0); g.add(hedge); }
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), new THREE.MeshBasicMaterial({ color: '#f0c890' })); sky.position.set(0, 10, -12); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [6, 8, 6], sunTarget: [0, 0, 0], sunI: 3.0, hemi: 1.0, amb: 0.5, lamp: 0, bg: '#f0c890' };
  return g;
}

function paintTex(base = '#d9b98a', trim = '#8a5a30') { // dinding cat + lis kayu bawah
  return canvasTex(512, 512, (x, w, h) => { x.fillStyle = base; x.fillRect(0, 0, w, h); const r = rnd(12);
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(0,0,0,${r() * 0.04})`; x.fillRect(r() * w, r() * h, 3, 3); }
    x.fillStyle = trim; x.fillRect(0, h * 0.78, w, h * 0.22); x.fillStyle = INK_CSS; x.fillRect(0, h * 0.78 - 3, w, 6);
    x.strokeStyle = 'rgba(30,10,0,0.5)'; x.lineWidth = 3; for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(i * w / 8, h * 0.78); x.lineTo(i * w / 8, h); x.stroke(); } });
}
function house(wallC = '#e6d3a8', roofC = '#b5462a', w = 3, d = 3, h = 2.2) { // rumah kampung: dinding + atap limas + pintu + jendela
  const g = new THREE.Group(); const b = box(w, h, d, wallC); b.position.y = h / 2; g.add(b);
  const roof = mk(new THREE.ConeGeometry(Math.max(w, d) * 0.82, 1.3, 4), roofC, { out: 'm' }); roof.rotation.y = Math.PI / 4; roof.position.y = h + 0.65; roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d)); g.add(roof);
  const door = box(0.7, 1.4, 0.05, '#6b3a1a'); door.position.set(-w * 0.2, 0.7, d / 2 + 0.02); g.add(door);
  const win = box(0.7, 0.6, 0.05, '#3a2a40'); win.position.set(w * 0.22, 1.35, d / 2 + 0.02); g.add(win);
  const frame = box(0.8, 0.07, 0.07, '#f1ede2', { out: 0.006 }); frame.position.set(w * 0.22, 1.35, d / 2 + 0.05); g.add(frame);
  return g;
}
function palm(s = 1) { const g = new THREE.Group(); const t = cyl(0.07 * s, 0.1 * s, 3.2 * s, '#8a6a3a'); t.position.y = 1.6 * s; t.rotation.z = 0.12; g.add(t);
  for (let i = 0; i < 6; i++) { const lf = mk(new THREE.ConeGeometry(0.16 * s, 1.5 * s, 6), '#3e8a2c', { out: 's' }); lf.position.set(0.2 * s, 3.2 * s, 0); lf.rotation.set(0, i * Math.PI / 3, 1.9); const piv = new THREE.Group(); piv.add(lf); piv.rotation.y = i * Math.PI / 3; piv.position.x = 0.15 * s; g.add(piv); }
  return g; }
function buildRumah() { // ruang tamu rumah: dinding cat, sofa, TV, jendela bergorden, karpet, foto, jam
  const g = new THREE.Group(); g.name = 'rumah';
  const ft = woodTex('#b07a48', { planks: 8, seed: 61, nails: false }); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(3, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), toon('#ffffff', { map: ft })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wt = paintTex('#d9b98a', '#8a5a30'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(2.5, 1);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 4.2), toon('#ffffff', { map: wt })); back.position.set(0, 2.1, -3); back.receiveShadow = true; g.add(back);
  for (const sx of [-1, 1]) { const sw = new THREE.Mesh(new THREE.PlaneGeometry(14, 4.2), toon('#ffffff', { map: wt })); sw.position.set(sx * 4.5, 2.1, 2); sw.rotation.y = -sx * Math.PI / 2; sw.receiveShadow = true; g.add(sw); }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), toon('#4a3020')); ceil.position.y = 4.2; ceil.rotation.x = Math.PI / 2; g.add(ceil);
  const rug = box(3.2, 0.015, 2.2, '#8a2a3a', { out: 0.01 }); rug.position.set(0, 0.008, 0.6); g.add(rug);
  const rug2 = box(2.6, 0.017, 1.6, '#c9a04a', { out: 0 }); rug2.position.set(0, 0.01, 0.6); g.add(rug2);
  // sofa
  const sofa = new THREE.Group(); const sb = box(2.4, 0.45, 0.9, '#3a6a8a'); sb.position.y = 0.3; sofa.add(sb); const sbk = box(2.4, 0.7, 0.25, '#3a6a8a'); sbk.position.set(0, 0.75, -0.35); sofa.add(sbk);
  for (const sx of [-1, 1]) { const arm = box(0.25, 0.6, 0.9, '#2f5a76'); arm.position.set(sx * 1.2, 0.45, 0); sofa.add(arm); }
  sofa.position.set(0, 0, -2.3); g.add(sofa);
  const ct = P.table(1.2, 0.45, 0.6, '#7a4a24'); ct.position.set(0, 0, -0.9); g.add(ct);
  // TV + lemari
  const cab = box(1.6, 0.6, 0.5, '#6e3e1c'); cab.position.set(-3.6, 0.3, 0.8); cab.rotation.y = Math.PI / 2; g.add(cab);
  const tv = box(1.2, 0.75, 0.08, '#1a1a22'); tv.position.set(-3.6, 1.0, 0.8); tv.rotation.y = Math.PI / 2; g.add(tv);
  // jendela bergorden
  const wf = windowFrame(1.6, 1.4, 2, 2); wf.position.set(4.45, 2.0, 0.2); wf.rotation.y = -Math.PI / 2; g.add(wf);
  for (const sz of [-1, 1]) { const cu = box(0.06, 1.9, 0.5, '#c0392b'); cu.position.set(4.4, 2.0, 0.2 + sz * 1.05); g.add(cu); }
  const clock = cyl(0.25, 0.25, 0.04, '#f1ede2'); clock.rotation.x = Math.PI / 2; clock.position.set(1.8, 2.8, -2.97); g.add(clock);
  const hand = box(0.02, 0.18, 0.01, '#222', { out: 0 }); hand.position.set(1.8, 2.87, -2.94); g.add(hand);
  for (const [x, c] of [[-1.4, '#e2b04a'], [-0.6, '#7ab0d0']]) { const fr = box(0.55, 0.42, 0.03, '#5a3218', { out: 0.01 }); fr.position.set(x, 2.5, -2.97); g.add(fr); const ph = box(0.45, 0.32, 0.035, c, { out: 0 }); ph.position.set(x, 2.5, -2.96); g.add(ph); }
  const pot = cyl(0.2, 0.15, 0.4, '#b5462a'); pot.position.set(3.6, 0.2, -2.4); g.add(pot); const pl = mk(new THREE.IcosahedronGeometry(0.45, 1), '#3e8a2c', { out: 'm' }); pl.position.set(3.6, 0.8, -2.4); g.add(pl);
  const lamp = P.lamp(); lamp.position.set(0, 3.5, -0.5); g.add(lamp);
  g.userData = { interior: true, lampPos: [0, 3.2, -0.3], sun: [9, 4.5, 0.5], sunTarget: [-1, 0.5, -0.5], sunI: 3.0, hemi: 1.1, amb: 0.8, lamp: 0, bg: '#2a1206' };
  return g;
}
function buildRuangTV() { // ruang keluarga: sofa menghadap dinding TV (z=-3), lemari TV rendah, dinding putih krem polos utk proyeksi, jendela kanan, pintu di dinding depan
  const g = new THREE.Group(); g.name = 'ruangTV';
  const ft = woodTex('#a8703e', { planks: 8, seed: 71, nails: false }); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(3, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), toon('#ffffff', { map: ft })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wt = paintTex('#efe6d6', '#8a5a30'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(2, 1);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.6), toon('#ffffff', { map: wt })); back.position.set(0, 1.8, -3); back.receiveShadow = true; g.add(back);
  const st = paintTex('#d9c29a', '#8a5a30'); st.wrapS = st.wrapT = THREE.RepeatWrapping; st.repeat.set(2, 1);
  for (const sx of [-1, 1]) { const sw = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.6), toon('#ffffff', { map: st })); sw.position.set(sx * 3.6, 1.8, 1.0); sw.rotation.y = -sx * Math.PI / 2; sw.receiveShadow = true; g.add(sw); }
  const front = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.6), toon('#ffffff', { map: st })); front.position.set(0, 1.8, 5.2); front.rotation.y = Math.PI; front.receiveShadow = true; g.add(front);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), toon('#4a3020')); ceil.position.y = 3.6; ceil.rotation.x = Math.PI / 2; g.add(ceil);
  const rug = box(2.8, 0.015, 2.0, '#2a4a7a', { out: 0.01 }); rug.position.set(0, 0.008, 0.2); g.add(rug); const rug2 = box(2.3, 0.017, 1.5, '#c9a04a', { out: 0 }); rug2.position.set(0, 0.01, 0.2); g.add(rug2);
  const cab = box(2.2, 0.5, 0.45, '#6e3e1c'); cab.position.set(0, 0.25, -2.72); g.add(cab);
  for (const sx of [-0.55, 0.55]) { const d = box(0.9, 0.36, 0.02, '#8a5228', { out: 0.004 }); d.position.set(sx, 0.25, -2.49); g.add(d); }
  const sofa = new THREE.Group(); const sb = box(2.3, 0.45, 0.9, '#a83a2a'); sb.position.y = 0.3; sofa.add(sb); const sbk = box(2.3, 0.7, 0.25, '#a83a2a'); sbk.position.set(0, 0.75, -0.35); sofa.add(sbk);
  for (const sx of [-1, 1]) { const arm = box(0.25, 0.6, 0.9, '#8a2e22'); arm.position.set(sx * 1.15, 0.45, 0); sofa.add(arm); }
  sofa.position.set(0, 0, 2.0); sofa.rotation.y = Math.PI; g.add(sofa);
  const ct = P.table(1.0, 0.42, 0.55, '#7a4a24'); ct.position.set(0, 0, 0.75); g.add(ct);
  const wf = windowFrame(1.5, 1.3, 2, 2); wf.position.set(3.55, 1.9, -0.6); wf.rotation.y = -Math.PI / 2; g.add(wf);
  for (const sz of [-1, 1]) { const cu = box(0.06, 1.8, 0.45, '#2e6a8a'); cu.position.set(3.5, 1.9, -0.6 + sz * 0.98); g.add(cu); }
  const door = box(0.95, 2.1, 0.06, '#7a4a24'); door.position.set(-1.6, 1.05, 5.15); g.add(door);
  for (const [x, c] of [[0.6, '#d0302a'], [1.5, '#e2b04a']]) { const fr = box(0.55, 0.42, 0.03, '#5a3218', { out: 0.01 }); fr.position.set(x, 1.8, 5.16); fr.rotation.y = Math.PI; g.add(fr); const ph = box(0.45, 0.32, 0.035, c, { out: 0 }); ph.position.set(x, 1.8, 5.14); ph.rotation.y = Math.PI; g.add(ph); }
  const clock = cyl(0.22, 0.22, 0.04, '#f1ede2'); clock.rotation.z = Math.PI / 2; clock.position.set(-3.57, 2.5, -1.2); g.add(clock);
  const pot = cyl(0.2, 0.15, 0.4, '#b5462a'); pot.position.set(-2.9, 0.2, -2.5); g.add(pot); const pl = mk(new THREE.IcosahedronGeometry(0.45, 1), '#3e8a2c', { out: 'm' }); pl.position.set(-2.9, 0.8, -2.5); g.add(pl);
  const pot2 = pot.clone(); pot2.position.set(2.9, 0.2, -2.5); g.add(pot2); const pl2 = pl.clone(); pl2.position.set(2.9, 0.8, -2.5); g.add(pl2);
  const lamp = P.lamp(); lamp.position.set(0, 3.0, 0.6); g.add(lamp);
  g.userData = { interior: true, lampPos: [0, 2.8, 0.6], sun: [8, 4.2, -0.6], sunTarget: [-1, 0.5, 0], sunI: 2.6, hemi: 1.1, amb: 0.85, lamp: 0, bg: '#2a1206' };
  return g;
}
function buildKampung() { // jalan desa: tanah, rumah-rumah atap genteng, pagar bambu, kelapa, sawah, gunung
  const g = new THREE.Group(); g.name = 'kampung';
  const gt = grassTex(); gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(10, 10);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), toon('#ffffff', { map: gt })); ground.rotation.x = -Math.PI / 2; ground.position.z = -15; ground.receiveShadow = true; g.add(ground);
  const rt2 = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#b08a52'; x.fillRect(0, 0, w, h); const r = rnd(4); for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(${80 + r() * 50},${55 + r() * 30},${25 + r() * 20},0.5)`; x.fillRect(r() * w, r() * h, 3, 3); } }, { repeat: [1, 10] });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 60), toon('#ffffff', { map: rt2 })); road.rotation.x = -Math.PI / 2; road.position.set(0, 0.01, -15); road.receiveShadow = true; g.add(road);
  const cols = [['#e6d3a8', '#b5462a'], ['#cfe0c0', '#8a3a24'], ['#f0d6c0', '#a8502a'], ['#d8d0f0', '#7a3a2a']];
  for (let i = 0; i < 5; i++) { const [wc, rc] = cols[i % 4]; const h1 = house(wc, rc); h1.position.set(-4.6, 0, -2 - i * 6); h1.rotation.y = Math.PI / 2; g.add(h1); }
  // sawah di kanan
  const st = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#6aa83a'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(40,90,20,0.8)'; x.lineWidth = 3; for (let i = 0; i < 16; i++) { x.beginPath(); x.moveTo(0, i * 16); x.lineTo(w, i * 16); x.stroke(); } }, { repeat: [4, 8] });
  const sawah = new THREE.Mesh(new THREE.PlaneGeometry(18, 40), toon('#ffffff', { map: st })); sawah.rotation.x = -Math.PI / 2; sawah.position.set(11.5, 0.02, -14); sawah.receiveShadow = true; g.add(sawah);
  for (let z = 2; z > -34; z -= 1.2) { const pole = cyl(0.03, 0.03, 0.9, '#d9b04a', { out: 's' }); pole.position.set(2.3, 0.45, z); g.add(pole); }
  for (const y of [0.35, 0.75]) { const rail = cyl(0.022, 0.022, 36, '#d9b04a', { out: 's' }); rail.rotation.x = Math.PI / 2; rail.position.set(2.3, y, -16); g.add(rail); }
  for (let i = 0; i < 6; i++) { const pm = palm(1 + (i % 2) * 0.2); pm.position.set(i % 2 ? 4.5 : -2.6, 0, -4 - i * 5.5); g.add(pm); }
  for (const [x, z, s2] of [[-14, -42, 9], [2, -46, 12], [18, -44, 10]]) { const m = mk(new THREE.ConeGeometry(s2, s2 * 0.8, 6), '#5a8a8a', { out: 'l', shadow: false }); m.position.set(x, s2 * 0.4, z); g.add(m); }
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(140, 60), new THREE.MeshBasicMaterial({ color: '#f0c08a', fog: false })); sky.position.set(0, 18, -50); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [7, 8, 5], sunTarget: [0, 0, -4], sunI: 3.1, hemi: 1.0, amb: 0.5, lamp: 0, bg: '#f0c08a', lampPos: [-2.2, 3.0, -1] };
  return g;
}
function buildPasar() { // pasar/lorong kios beratap terpal dengan lampu gantung (cantik untuk malam)
  const g = new THREE.Group(); g.name = 'pasar';
  const ft = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#8a7a6a'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(40,30,20,0.4)'; x.lineWidth = 3; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, h); x.moveTo(0, i * 64); x.lineTo(w, i * 64); x.stroke(); } }, { repeat: [4, 20] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 50), toon('#ffffff', { map: ft })); floor.rotation.x = -Math.PI / 2; floor.position.z = -15; floor.receiveShadow = true; g.add(floor);
  const fruitC = ['#e04a3a', '#f0b030', '#3fa04a', '#e86fa0', '#f07a2a'];
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) {
    const z = -i * 3.4; const st = new THREE.Group();
    const tbl = box(1.2, 0.8, 2.8, '#8a4a1e'); tbl.position.set(sx * 2.0, 0.4, z); st.add(tbl);
    const r = rnd(i * 7 + (sx > 0 ? 3 : 1));
    for (let k = 0; k < 14; k++) { const f = sph(0.09, fruitC[Math.floor(r() * 5)], { out: 's' }); f.position.set(sx * 2.0 + (r() - 0.5) * 0.9, 0.88, z + (r() - 0.5) * 2.4); st.add(f); }
    const tc = [['#d63a2f', '#f1e4c6'], ['#2f7fbf', '#f1e4c6'], ['#3a9a4a', '#f1e4c6']][(i + (sx > 0 ? 1 : 0)) % 3];
    const tt = canvasTex(256, 128, (x, w, h) => { for (let k = 0; k < 8; k++) { x.fillStyle = tc[k % 2]; x.fillRect(k * w / 8, 0, w / 8, h); } });
    const tarp = box(1.8, 0.05, 3.2, '#fff', { mat: toon('#ffffff', { map: tt }), out: 0.012 }); tarp.position.set(sx * 2.1, 2.5, z); tarp.rotation.z = sx * 0.3; st.add(tarp);
    for (const pz of [-1.4, 1.4]) { const pole = cyl(0.035, 0.035, 2.5, '#5a3a20', { out: 's' }); pole.position.set(sx * 1.35, 1.25, z + pz); st.add(pole); }
    g.add(st);
  }
  // untaian lampu di atas lorong
  for (let i = 0; i < 26; i++) { const z = 1.5 - i * 0.75; const y = 3.0 - Math.abs(Math.sin(i * 0.9)) * 0.25;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: ['#ffd27a', '#ff9a6a', '#fff0b0'][i % 3] })); b.position.set(Math.sin(i * 1.7) * 0.4, y, z); g.add(b); }
  const wire = cyl(0.008, 0.008, 20, '#222', { out: false }); wire.rotation.x = Math.PI / 2; wire.position.set(0, 3.05, -8); g.add(wire);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 8), toon('#ffffff', { map: brickTex('#b89a7a') })); back.position.set(0, 4, -22); g.add(back);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), new THREE.MeshBasicMaterial({ color: '#f0b07a', fog: false })); sky.position.set(0, 14, -30); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [6, 9, 4], sunTarget: [0, 0, -5], sunI: 3.0, hemi: 1.0, amb: 0.55, lamp: 0, bg: '#f0b07a', lampPos: [0, 2.8, 0.5] };
  return g;
}

function buildDapur() { // dapur istana: dinding batu, tungku menyala, panci besar, meja kerja, rak toples, wajan gantung
  const g = new THREE.Group(); g.name = 'dapur';
  const ft = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#8a6a4a'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(40,25,10,0.5)'; x.lineWidth = 4; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, h); x.moveTo(0, i * 64); x.lineTo(w, i * 64); x.stroke(); } }, { repeat: [6, 6] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), toon('#ffffff', { map: ft })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wt = brickTex('#a89070'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(3, 1.5);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), toon('#ffffff', { map: wt })); back.position.set(0, 3, -3); back.receiveShadow = true; g.add(back);
  for (const sx of [-1, 1]) { const sw = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), toon('#ffffff', { map: wt })); sw.position.set(sx * 4.6, 3, 2); sw.rotation.y = -sx * Math.PI / 2; sw.receiveShadow = true; g.add(sw); }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), toon('#3a2414')); ceil.position.y = 4.2; ceil.rotation.x = Math.PI / 2; g.add(ceil);
  for (const x of [-2.5, 0, 2.5]) { const bm = box(0.2, 0.2, 7, '#4e2a12'); bm.position.set(x, 4.0, 0); g.add(bm); }
  // tungku bata dengan api
  const hearth = new THREE.Group(); const hb = box(1.8, 1.0, 1.0, '#8a4a2a', { mat: toon('#ffffff', { map: brickTex('#a8563a') }) }); hb.position.y = 0.5; hearth.add(hb);
  const hole = box(0.9, 0.5, 0.05, '#1a0a04', { out: 0.01 }); hole.position.set(0, 0.4, 0.51); hearth.add(hole);
  for (let i = 0; i < 5; i++) { const fl = new THREE.Mesh(new THREE.ConeGeometry(0.08 + (i % 2) * 0.04, 0.3 + (i % 3) * 0.08, 8), new THREE.MeshBasicMaterial({ color: i % 2 ? '#ffb030' : '#ff6a1a' })); fl.position.set(-0.3 + i * 0.15, 0.32, 0.45); hearth.add(fl); }
  const chim = box(1.2, 3.0, 0.4, '#7a5a40', { mat: toon('#ffffff', { map: brickTex('#9a7a5a') }) }); chim.position.set(0, 2.7, -0.32); hearth.add(chim);
  const bigpot = P.pot(); bigpot.position.set(0, 1.0, 0.05); hearth.add(bigpot);
  hearth.position.set(-2.2, 0, -2.4); g.add(hearth);
  // meja kerja (setara etalase warung: permukaan y=1.0)
  const wtb = woodTex('#a4632a', { planks: 4, seed: 71 }); const table = box(2.4, 0.08, 1.0, '#a4632a', { mat: toon('#ffffff', { map: wtb }) }); table.position.set(0, 0.96, 0); g.add(table);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const lg = box(0.08, 0.92, 0.08, '#6a3a18', { out: 0.01 }); lg.position.set(sx * 1.1, 0.46, sz * 0.42); g.add(lg); }
  const veg = [['#e04a3a', 0.09], ['#f07a2a', 0.07], ['#3fa04a', 0.1], ['#d9c060', 0.08]]; veg.forEach(([c, r], i) => { const v = sph(r, c, { out: 's' }); v.position.set(0.6 + (i % 2) * 0.2, 1.0 + r, -0.25 + Math.floor(i / 2) * 0.2); g.add(v); });
  const board = box(0.5, 0.03, 0.32, '#d9b07a', { out: 0.006 }); board.position.set(0.7, 1.015, 0.15); g.add(board);
  // rak toples & wajan gantung
  const sh = P.shelf(2.6, 3, 33); sh.position.set(1.6, 0.6, -2.75); g.add(sh);
  for (let i = 0; i < 4; i++) { const pan = cyl(0.17 + i * 0.02, 0.15 + i * 0.02, 0.06, '#3a3a44'); pan.rotation.x = Math.PI / 2 - 0.1; pan.position.set(-0.9 + i * 0.5, 2.6, -2.9); g.add(pan); const hk = cyl(0.01, 0.01, 0.3, '#222', { out: false }); hk.position.set(-0.9 + i * 0.5, 2.9, -2.92); g.add(hk); }
  const wf = windowFrame(1.6, 1.4, 2, 2); wf.position.set(4.55, 2.4, 0.3); wf.rotation.y = -Math.PI / 2; g.add(wf);
  const door = box(1.0, 2.1, 0.08, '#5a3218'); door.position.set(-4.55, 1.05, 1.2); door.rotation.y = Math.PI / 2; g.add(door);
  g.userData = { interior: true, lampAlways: 1.3, lampPos: [-2.0, 1.4, -1.4], sun: [9, 5.5, 1.5], sunTarget: [-1, 0.6, -1], sunI: 3.0, hemi: 1.05, amb: 0.75, lamp: 0, bg: '#2a1206', tableTop: 1.0 };
  return g;
}

function buildTeras() { // halaman depan rumah kampung kota: paving, pagar, tiang lampu, pohon, rumah tetangga. Tembok rumah = prop paintWall (warnanya bisa berganti)
  const g = new THREE.Group(); g.name = 'teras';
  const pt = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#9a9086'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(50,40,30,0.45)'; x.lineWidth = 3; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.strokeRect(i * 32 + (j % 2) * 16, j * 32, 32, 32); } }, { repeat: [10, 10] });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), toon('#ffffff', { map: pt })); ground.rotation.x = -Math.PI / 2; ground.position.z = 4; ground.receiveShadow = true; g.add(ground);
  for (const sx of [-1, 1]) { const nb = house(sx < 0 ? '#cfe0c0' : '#e6d3a8', '#8a3a24', 3.2, 3.2, 2.6); nb.position.set(sx * 5.4, 0, -3.6); g.add(nb); }
  for (let i = -6; i <= 6; i++) { if (Math.abs(i) < 1) continue; const p = box(0.06, 0.9, 0.06, '#e8e3d0'); p.position.set(i * 0.5, 0.45, 3.8); g.add(p); }
  for (const y of [0.3, 0.75]) { for (const sx of [-1, 1]) { const r = box(2.6, 0.05, 0.05, '#e8e3d0'); r.position.set(sx * 1.85, y, 3.8); g.add(r); } }
  const pole = cyl(0.05, 0.06, 4.2, '#5a5a62'); pole.position.set(3.4, 2.1, 2.6); g.add(pole);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe2a0' })); lamp.position.set(3.1, 4.1, 2.6); g.add(lamp);
  const t1 = P.tree(1.2); t1.position.set(-3.6, 0, 2.4); g.add(t1);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), new THREE.MeshBasicMaterial({ color: '#f0b07a', fog: false })); sky.position.set(0, 14, -14); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [7, 8, 7], sunTarget: [0, 0, -1], sunI: 3.0, hemi: 1.0, amb: 0.55, lamp: 0, bg: '#f0b07a', lampPos: [3.1, 3.9, 2.4] };
  return g;
}

function buildParkiran() { // halaman parkir depan pasar: gedung pasar + plang + pintu masuk, garis parkir, pohon, gerobak
  const g = new THREE.Group(); g.name = 'parkiran';
  const at = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#6a6a70'; x.fillRect(0, 0, w, h); const r = rnd(23); for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${r() < 0.5 ? 30 : 150},${r() < 0.5 ? 30 : 150},${r() < 0.5 ? 34 : 150},0.12)`; x.fillRect(r() * w, r() * h, 3, 3); } }, { repeat: [6, 6] });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), toon('#ffffff', { map: at })); ground.rotation.x = -Math.PI / 2; ground.position.z = 4; ground.receiveShadow = true; g.add(ground);
  // garis parkir (slot depan pintu = x 0)
  for (let i = -4; i <= 4; i++) { const ln = box(0.07, 0.006, 2.6, '#f4f2e8', { out: 0 }); ln.position.set(i * 1.3 + 0.65, 0.005, 0.6); g.add(ln); }
  const front = box(11.8, 0.006, 0.07, '#f4f2e8', { out: 0 }); front.position.set(0, 0.005, -0.7); g.add(front);
  // gedung pasar
  const wt = brickTex('#d8c49a'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(4, 1.5);
  const bld = box(16, 5, 1, '#fff', { mat: toon('#ffffff', { map: wt }) }); bld.position.set(0, 2.5, -2.6); g.add(bld);
  const door = box(2.4, 2.6, 0.1, '#2a2018'); door.position.set(0, 1.3, -2.06); g.add(door);
  const canopy = box(3.4, 0.12, 1.4, '#c0392b'); canopy.position.set(0, 2.8, -1.5); canopy.rotation.x = 0.1; g.add(canopy);
  const sign = P.sign(['PASAR', 'SENTOSA'], { bg: '#2e6f9e', fg: '#ffffff', w: 512, h: 256, font: '900 86px Poppins', gw: 3.0, gh: 1.1 }); sign.position.set(0, 3.9, -2.02); g.add(sign);
  for (const sx of [-1, 1]) { const shop = box(3.2, 2.2, 0.1, sx < 0 ? '#3f8f4f' : '#d4a23a'); shop.position.set(sx * 4.2, 1.1, -2.05); g.add(shop);
    const aw = canvasTex(256, 64, (x, w, h) => { for (let k = 0; k < 8; k++) { x.fillStyle = k % 2 ? '#f1ede2' : (sx < 0 ? '#2f7fbf' : '#d0402f'); x.fillRect(k * 32, 0, 32, h); } });
    const awn = box(3.4, 0.08, 1.0, '#fff', { mat: toon('#ffffff', { map: aw }) }); awn.position.set(sx * 4.2, 2.5, -1.6); awn.rotation.x = 0.25; g.add(awn); }
  for (const x of [-6.8, 6.8]) { const t = P.tree(1.3); t.position.set(x, 0, 1.8); g.add(t); }
  // gerobak (tempat Pak Darmo ngintip)
  const cart = new THREE.Group(); const cb = box(1.4, 0.8, 0.8, '#a4632a'); cb.position.y = 0.9; cart.add(cb); const roof = box(1.6, 0.06, 1.0, '#2f7fbf'); roof.position.y = 1.9; cart.add(roof);
  for (const sx of [-1, 1]) { const p2 = cyl(0.03, 0.03, 1.0, '#5a3a20'); p2.position.set(sx * 0.7, 1.4, 0); cart.add(p2); const wh = cyl(0.25, 0.25, 0.06, '#2a2a30'); wh.rotation.z = Math.PI / 2; wh.position.set(sx * 0.72, 0.25, 0); cart.add(wh); }
  cart.position.set(-4.6, 0, 2.6); g.add(cart);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(90, 40), new THREE.MeshBasicMaterial({ color: '#f0b07a', fog: false })); sky.position.set(0, 14, -14); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [7, 9, 8], sunTarget: [0, 0, 0], sunI: 3.0, hemi: 1.0, amb: 0.55, lamp: 0, bg: '#f0b07a', lampPos: [0, 3.2, -1.0] };
  return g;
}

function cnRoof(w, d, c = '#3a4a5a') { // atap Tiongkok: limas lebar dengan ujung melengkung naik
  const g = new THREE.Group(); const r = mk(new THREE.ConeGeometry(Math.hypot(w, d) * 0.58, 0.9, 4, 1), c, { out: 'm' }); r.rotation.y = Math.PI / 4; r.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d)); g.add(r);
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { const tip = mk(new THREE.ConeGeometry(0.06, 0.4, 6), c, { out: 's' }); tip.position.set(sx * w * 0.56, -0.25, sz * d * 0.56); tip.rotation.set(sz * 0.9, 0, -sx * 0.9); g.add(tip); }
  const ridge = box(w * 0.5, 0.12, 0.14, '#2a2a30'); ridge.position.y = 0.42; g.add(ridge); return g;
}
function cnHouse(w = 3, d = 2.6, h = 2.4, wall = '#a83228') {
  const g = new THREE.Group(); const b = box(w, h, d, wall); b.position.y = h / 2; g.add(b);
  for (const sx of [-1, 1]) { const p2 = cyl(0.09, 0.09, h, '#6a1a14'); p2.position.set(sx * (w / 2 - 0.1), h / 2, d / 2 + 0.1); g.add(p2); }
  const door = box(0.9, 1.6, 0.06, '#3a1a10'); door.position.set(0, 0.8, d / 2 + 0.03); g.add(door);
  const win = box(0.8, 0.6, 0.06, '#f2d090'); win.position.set(w * 0.28, 1.5, d / 2 + 0.03); g.add(win);
  const roof = cnRoof(w + 0.9, d + 0.9); roof.position.y = h + 0.4; g.add(roof); return g;
}
function buildKotaCN() { // jalan kota kekaisaran: rumah merah beratap lengkung, lampion, gerbang paifang di ujung
  const g = new THREE.Group(); g.name = 'kotaCN';
  const st = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#9a9086'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(40,30,20,0.4)'; x.lineWidth = 3; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) x.strokeRect(i * 43 + (j % 2) * 20, j * 43, 43, 43); }, { repeat: [4, 20] });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(16, 60), toon('#ffffff', { map: st })); ground.rotation.x = -Math.PI / 2; ground.position.z = -18; ground.receiveShadow = true; g.add(ground);
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) { const hh = cnHouse(3.0, 2.6, 2.3 + (i % 2) * 0.4, i % 3 === 1 ? '#8a3a2a' : '#a83228'); hh.position.set(sx * 3.8, 0, -i * 4.0); hh.rotation.y = -sx * Math.PI / 2; g.add(hh);
    const ln = P.lanternCN(); ln.position.set(sx * 2.3, 2.6, -i * 4.0 + 1.0); g.add(ln); }
  const gate = new THREE.Group(); for (const sx of [-1, 1]) { const p2 = cyl(0.16, 0.18, 4.2, '#a83228'); p2.position.set(sx * 1.7, 2.1, 0); gate.add(p2); }
  const beam = box(4.4, 0.35, 0.4, '#1a5a4a'); beam.position.y = 3.9; gate.add(beam); const r2 = cnRoof(4.8, 1.0); r2.position.y = 4.4; gate.add(r2);
  const plq = P.sign(['城'], { bg: '#1a3a5a', fg: '#f2c230', w: 256, h: 256, font: '900 170px serif', gw: 0.9, gh: 0.9 }); plq.position.set(0, 3.3, 0.22); gate.add(plq);
  gate.position.z = -24; g.add(gate);
  for (let i = 0; i < 3; i++) { const t = P.tree(1.3); t.position.set(i % 2 ? 6 : -6, 0, -10 - i * 7); g.add(t); }
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(90, 45), new THREE.MeshBasicMaterial({ color: '#f0b07a', fog: false })); sky.position.set(0, 16, -40); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [6, 9, 5], sunTarget: [0, 0, -6], sunI: 3.0, hemi: 1.0, amb: 0.55, lamp: 0, bg: '#f0b07a', lampPos: [0, 2.8, 0] };
  return g;
}
function buildYamen() { // kantor bupati: lantai kayu, pilar merah, meja hakim, layar lukisan gunung, papan nama
  const g = new THREE.Group(); g.name = 'yamen';
  const ft = woodTex('#8a5a32', { planks: 8, seed: 88, nails: false }); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(3, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), toon('#ffffff', { map: ft })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wt = paintTex('#d8c49a', '#6a1a14'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(2.5, 1);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), toon('#ffffff', { map: wt })); back.position.set(0, 2.5, -3); back.receiveShadow = true; g.add(back);
  for (const sx of [-1, 1]) { const sw = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), toon('#ffffff', { map: wt })); sw.position.set(sx * 4.6, 2.5, 2); sw.rotation.y = -sx * Math.PI / 2; g.add(sw); }
  for (const x of [-3.2, -1.6, 1.6, 3.2]) { const p2 = cyl(0.16, 0.18, 4.4, '#a83228'); p2.position.set(x, 2.2, -2.3); g.add(p2); }
  const scrT = canvasTex(512, 256, (x, w, h) => { x.fillStyle = '#efe4c8'; x.fillRect(0, 0, w, h); x.fillStyle = '#5a6a6a'; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(i * 110 - 20, h); x.lineTo(i * 110 + 50, 70 + (i % 2) * 40); x.lineTo(i * 110 + 130, h); x.fill(); } x.fillStyle = '#d0302a'; x.beginPath(); x.arc(400, 60, 26, 0, 7); x.fill(); });
  const scr = box(3.0, 1.6, 0.06, '#fff', { mat: toon('#ffffff', { map: scrT }) }); scr.position.set(0, 1.7, -2.85); g.add(scr);
  const plq = P.sign(['明 鏡 高 懸'], { bg: '#1a1a1a', fg: '#f2c230', w: 512, h: 128, font: '900 80px serif', gw: 2.4, gh: 0.55 }); plq.position.set(0, 3.25, -2.85); g.add(plq);
  const desk = box(2.2, 0.9, 0.9, '#7a2418'); desk.position.set(0, 0.45, -1.4); g.add(desk); const cloth = box(2.25, 0.5, 0.02, '#d0302a', { out: 0.006 }); cloth.position.set(0, 0.6, -0.94); g.add(cloth);
  const wf = windowFrame(1.4, 1.4, 3, 3); wf.position.set(4.55, 2.2, 0.4); wf.rotation.y = -Math.PI / 2; g.add(wf);
  g.userData = { interior: true, lampPos: [0, 3.4, 0], sun: [9, 4.5, 1], sunTarget: [-1, 0.5, -1], sunI: 3.0, hemi: 1.05, amb: 0.75, lamp: 0, bg: '#2a1206', deskTop: 0.9 };
  return g;
}
function buildTembok() { // tembok kota bergerigi + gerbang + obor (adegan serangan malam)
  const g = new THREE.Group(); g.name = 'tembok';
  const gt = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#7a6a52'; x.fillRect(0, 0, w, h); const r = rnd(3); for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(40,30,20,${r() * 0.2})`; x.fillRect(r() * w, r() * h, 4, 4); } }, { repeat: [10, 10] });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), toon('#ffffff', { map: gt })); ground.rotation.x = -Math.PI / 2; ground.position.z = 6; ground.receiveShadow = true; g.add(ground);
  const wt = brickTex('#8a8070'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(6, 1.5);
  for (const sx of [-1, 1]) { const w = box(9, 4.5, 1.4, '#fff', { mat: toon('#ffffff', { map: wt }) }); w.position.set(sx * 6.2, 2.25, -2); g.add(w);
    for (let i = 0; i < 9; i++) { const m = box(0.5, 0.5, 1.4, '#8a8070'); m.position.set(sx * 6.2 - 4.2 + i * 1.05, 4.75, -2); g.add(m); } }
  const gh = box(3.4, 1.2, 1.6, '#fff', { mat: toon('#ffffff', { map: wt }) }); gh.position.set(0, 3.9, -2); g.add(gh);
  const doorG = new THREE.Group(); doorG.name = 'gateClosed'; g.add(doorG);
  const door = box(3.0, 3.3, 0.2, '#5a2a14'); door.position.set(0, 1.65, -1.6); doorG.add(door);
  const leaves = new THREE.Group(); leaves.name = 'gateOpen'; leaves.visible = false; g.add(leaves);   // shot.gate = 'open' → gerbang terbuka lebar
  for (const sx of [-1, 1]) { const lf = box(1.5, 3.3, 0.16, '#5a2a14'); lf.position.set(sx * 1.5 + sx * 0.08, 1.65, -1.6 + 0.75); lf.rotation.y = sx * Math.PI / 2; leaves.add(lf); }
  const tun = box(3.0, 3.3, 0.05, '#2a1a10'); tun.position.set(0, 1.65, -2.75); tun.visible = false; tun.name = 'gateDark'; g.add(tun);
  for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) { const st2 = sph(0.05, '#f2c230', { out: false }); st2.position.set(-1.1 + k * 0.73, 0.6 + j * 0.75, -1.45); doorG.add(st2); }
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {   // rumah-rumah kota di balik tembok (terlihat lewat gerbang terbuka)
    const hs = new THREE.Group(); const hb = box(2.4, 2.2, 2.2, '#a83228'); hb.position.y = 1.1; hs.add(hb); const hr = cnRoof(3.0, 2.8); hr.position.y = 2.2; hs.add(hr);
    hs.position.set(sx * 2.9, 0, -5.5 - i * 3.0); hs.rotation.y = sx * Math.PI / 2; g.add(hs);
    const ln = P.lanternCN('#d0302a'); ln.position.set(sx * 1.6, 2.4, -5.5 - i * 3.0); g.add(ln); }
  const tw = new THREE.Group(); const twb = box(3.8, 1.4, 2.0, '#a83228'); twb.position.y = 0.7; tw.add(twb); const twr = cnRoof(4.6, 2.8); twr.position.y = 1.75; tw.add(twr); tw.position.set(0, 4.5, -2); g.add(tw);
  for (const sx of [-1, 1]) { const t = P.torch(); t.position.set(sx * 2.0, 0, -1.2); g.add(t); }
  const bal = box(3.8, 0.16, 1.5, '#8a8070'); bal.position.set(0, 4.42, -0.55); g.add(bal);   // balkon gerbang (tempat berdiri di atas tembok, y=4.5)
  for (const sx of [-1, 1]) { const rl = box(0.08, 0.35, 1.5, '#a83228'); rl.position.set(sx * 1.86, 4.67, -0.55); g.add(rl); }
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(90, 45), new THREE.MeshBasicMaterial({ color: '#f0b07a', fog: false })); sky.position.set(0, 16, -30); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [6, 9, 8], sunTarget: [0, 0, 0], sunI: 3.0, hemi: 1.0, amb: 0.55, lamp: 0, bg: '#f0b07a', lampPos: [0, 3.0, 1.0] };
  return g;
}
function buildTambang() { // bukit batu dengan mulut gua tambang, rel, gerobak, kilau bijih perak
  const g = new THREE.Group(); g.name = 'tambang';
  const gt = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#8a7a62'; x.fillRect(0, 0, w, h); const r = rnd(5); for (let i = 0; i < 1200; i++) { x.fillStyle = `rgba(50,40,30,${r() * 0.25})`; x.fillRect(r() * w, r() * h, 5, 5); } }, { repeat: [8, 8] });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), toon('#ffffff', { map: gt })); ground.rotation.x = -Math.PI / 2; ground.position.z = 4; ground.receiveShadow = true; g.add(ground);
  const hill = mk(new THREE.IcosahedronGeometry(5, 1), '#7a6a58', { out: 'l' }); hill.position.set(0, 1.0, -6.5); hill.scale.set(1.6, 0.9, 1); g.add(hill);
  const cave = new THREE.Mesh(new THREE.CircleGeometry(1.3, 24, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#0c0806' })); cave.position.set(0, 0.01, -2.15); g.add(cave);
  for (const sx of [-1, 1]) { const p2 = box(0.18, 2.0, 0.18, '#6a4a2a'); p2.position.set(sx * 1.1, 1.0, -2.0); g.add(p2); } const lt = box(2.5, 0.18, 0.2, '#6a4a2a'); lt.position.set(0, 2.05, -2.0); g.add(lt);
  for (const sx of [-1, 1]) { const rail = box(0.05, 0.04, 8, '#5a5a62', { out: 0 }); rail.position.set(sx * 0.35, 0.02, 1.6); g.add(rail); }
  for (let i = 0; i < 12; i++) { const sl = box(1.0, 0.05, 0.12, '#6a4a2a', { out: 0 }); sl.position.set(0, 0.01, -1.6 + i * 0.6); g.add(sl); }
  const cartM = new THREE.Group(); const cb = box(0.9, 0.5, 0.7, '#5a5a62'); cb.position.y = 0.45; cartM.add(cb); const ore = P.silverOre(); ore.position.set(0, 0.6, 0); ore.scale.setScalar(0.8); cartM.add(ore); cartM.position.set(0, 0, 0.8); g.add(cartM);
  for (const [x, z] of [[-2.4, -1.2], [2.2, -0.9], [-1.6, 0.6]]) { const o = P.silverOre(); o.position.set(x, 0, z); g.add(o); }
  for (const x of [-7, 7]) { const t = P.tree(1.2); t.position.set(x, 0, 0); g.add(t); }
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(90, 45), new THREE.MeshBasicMaterial({ color: '#f0b07a', fog: false })); sky.position.set(0, 16, -25); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [6, 9, 7], sunTarget: [0, 0, 0], sunI: 3.0, hemi: 1.0, amb: 0.55, lamp: 0, bg: '#f0b07a', lampPos: [0, 2.6, -1.2] };
  return g;
}
function buildIstanaCN() { // istana kaisar: lantai emas-merah, pilar merah berukir, tangga ke singgasana naga emas, layar naga
  const g = new THREE.Group(); g.name = 'istanaCN';
  const ft = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#7a3a1a'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(242,194,48,0.35)'; x.lineWidth = 3; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, h); x.moveTo(0, i * 64); x.lineTo(w, i * 64); x.stroke(); } }, { repeat: [7, 7] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), toon('#ffffff', { map: ft })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const carpet = box(1.8, 0.02, 10, '#b8222a', { out: 0.01 }); carpet.position.set(0, 0.01, 2); g.add(carpet);
  const wt = paintTex('#8a1a14', '#3a0a08'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(3, 1);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(16, 7), toon('#ffffff', { map: wt })); back.position.set(0, 3.5, -4); back.receiveShadow = true; g.add(back);
  for (const sx of [-1, 1]) { const sw = new THREE.Mesh(new THREE.PlaneGeometry(16, 7), toon('#ffffff', { map: wt })); sw.position.set(sx * 6, 3.5, 2); sw.rotation.y = -sx * Math.PI / 2; g.add(sw); }
  for (const x of [-4.2, -2.4, 2.4, 4.2]) { const p2 = cyl(0.25, 0.28, 6, '#b8222a'); p2.position.set(x, 3, -2.6); g.add(p2);
    const dr = mk(new THREE.TorusGeometry(0.3, 0.06, 8, 24), '#f2c230', { out: 's' }); dr.rotation.x = Math.PI / 2; dr.position.set(x, 2.2, -2.6); g.add(dr); const dr2 = dr.clone(); dr2.position.y = 3.6; g.add(dr2); }
  for (let i = 0; i < 3; i++) { const st2 = box(4.0 - i * 0.5, 0.2, 0.6, '#f2c230'); st2.position.set(0, 0.1 + i * 0.2, -1.5 - i * 0.5); g.add(st2); }
  const plat = box(3.4, 0.6, 1.6, '#f2c230'); plat.position.set(0, 0.3, -3.1); g.add(plat);
  const th = new THREE.Group(); const seat = box(1.4, 0.5, 0.9, '#f2c230'); seat.position.y = 0.85; th.add(seat); const bk = box(1.6, 1.8, 0.2, '#f2c230'); bk.position.set(0, 1.7, -0.4); th.add(bk);
  const cush = box(1.2, 1.3, 0.06, '#d0302a', { out: 0.008 }); cush.position.set(0, 1.6, -0.28); th.add(cush); th.position.set(0, 0, -3.1); g.add(th);
  const scrT = canvasTex(512, 256, (x, w, h) => { x.fillStyle = '#f2c230'; x.fillRect(0, 0, w, h); x.strokeStyle = '#8a1a14'; x.lineWidth = 16; x.beginPath(); for (let k = 0; k < 60; k++) { const t2 = k / 59; x.lineTo(30 + t2 * (w - 60), h / 2 + Math.sin(t2 * 12) * 60); } x.stroke(); x.fillStyle = '#8a1a14'; x.beginPath(); x.arc(w - 50, h / 2 + Math.sin(12) * 60, 26, 0, 7); x.fill(); });
  const scr = box(4.4, 2.2, 0.08, '#fff', { mat: toon('#ffffff', { map: scrT }) }); scr.position.set(0, 3.6, -3.92); g.add(scr);
  for (const x of [-3.2, 3.2]) { const ln = P.lanternCN('#d0302a'); ln.position.set(x, 4.6, -1.0); g.add(ln); }
  const wf = windowFrame(1.6, 2.4, 2, 3); wf.position.set(5.95, 3.0, 0.5); wf.rotation.y = -Math.PI / 2; g.add(wf);
  g.userData = { interior: true, lampPos: [0, 4.0, 0], sun: [10, 7, 2.5], sunTarget: [-1, 0.6, -0.5], sunI: 3.0, hemi: 1.1, amb: 0.75, lamp: 0, bg: '#2a1206' };
  return g;
}
function buildHutan() { // hutan lebat: banyak pohon, rumput, semak, bulan besar (untuk malam)
  const g = new THREE.Group(); g.name = 'hutan';
  const gt = grassTex(); gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(10, 10);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), toon('#ffffff', { map: gt })); ground.rotation.x = -Math.PI / 2; ground.position.z = -4; ground.receiveShadow = true; g.add(ground);
  const r = rnd(61);
  for (let i = 0; i < 26; i++) { let x = (r() - 0.5) * 20, z = -2 - r() * 18; if (Math.abs(x) < 2.2 && z > -8) x += Math.sign(x || 1) * 3; const t = P.tree(1.0 + r() * 0.6); t.position.set(x, 0, z); t.rotation.y = r() * 6; g.add(t); }
  for (let i = 0; i < 10; i++) { const b = mk(new THREE.IcosahedronGeometry(0.4 + r() * 0.3, 1), '#3e7d2c', { out: 'm' }); b.position.set((r() - 0.5) * 12, 0.3, 2 - r() * 8); if (Math.abs(b.position.x) < 1.5) b.position.x += 3; g.add(b); }
  const big = P.tree(1.8); big.position.set(-2.2, 0, -1.6); g.add(big);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.8, 32, 20), new THREE.MeshBasicMaterial({ color: '#fff4d0', fog: false })); moon.position.set(4, 19, -31); moon.name = 'moon'; g.add(moon);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(90, 45), new THREE.MeshBasicMaterial({ color: '#f0b07a', fog: false })); sky.position.set(0, 16, -34); sky.name = 'sky'; g.add(sky);
  g.userData = { sun: [6, 9, 5], sunTarget: [0, 0, -2], sunI: 2.8, hemi: 1.0, amb: 0.6, lamp: 0, bg: '#f0b07a', lampPos: [0, 3.2, 1.0] };
  return g;
}

// ---------------------------------------------------------------- overlay 2D (caption, callout, debu)
const out = document.createElement('canvas'); out.width = OW; out.height = OH; document.body.appendChild(out);
const ox = out.getContext('2d');
const dust = (() => { const r = rnd(99); return Array.from({ length: 38 }, () => ({ x: r() * OW, y: r() * OH, s: 1.5 + r() * 3, vx: (r() - 0.5) * 12, vy: -4 - r() * 10, ph: r() * 6 })); })();
function drawDust(t, k = 1) {
  for (const d of dust) {
    const x = (d.x + d.vx * t + Math.sin(t * 0.7 + d.ph) * 14 + OW * 10) % OW, y = (d.y + d.vy * t + OH * 10) % OH;
    const a = (0.25 + 0.35 * Math.abs(Math.sin(t * 0.9 + d.ph))) * k;
    ox.fillStyle = `rgba(255,236,200,${a})`; ox.fillRect(x, y, d.s, d.s);
  }
}
const CAP_Y = 1352;
const rainDrops = (() => { const r = rnd(77); return Array.from({ length: 140 }, () => ({ x: r() * OW, y: r() * OH, l: 40 + r() * 60, v: 1800 + r() * 900 })); })();
function drawRain(t, k = 1) {
  ox.save(); ox.strokeStyle = `rgba(220,225,235,${0.35 * k})`; ox.lineWidth = 2.2;
  for (const d of rainDrops) { const y = (d.y + d.v * t) % (OH + 200) - 100, x = (d.x - 0.18 * d.v * t % OW + OW * 4) % OW; ox.beginPath(); ox.moveTo(x, y); ox.lineTo(x - d.l * 0.18, y + d.l); ox.stroke(); }
  ox.restore();
}
function drawCaption(text, color, alpha, scale) {
  if (!text || alpha <= 0) return;
  ox.save(); ox.globalAlpha = alpha; ox.translate(OW / 2, CAP_Y); ox.scale(scale, scale);
  ox.font = '700 78px Poppins'; ox.textAlign = 'center'; ox.textBaseline = 'middle';
  ox.shadowColor = 'rgba(10,4,2,0.85)'; ox.shadowBlur = 18; ox.shadowOffsetY = 4;
  ox.fillStyle = color === 'y' ? '#f4c430' : '#ffffff';
  ox.fillText(text, 0, 0); ox.shadowBlur = 6; ox.fillText(text, 0, 0);
  ox.restore();
}
function project(v3) { const v = v3.clone().project(camera); return { x: (v.x * 0.5 + 0.5) * OW, y: (-v.y * 0.5 + 0.5) * OH, z: v.z }; }
function drawCallout(c, t) { // "50 RB" kuning + panah dua arah di bawahnya
  const p = c.at ? project(new THREE.Vector3(...c.at)) : { x: c.x, y: c.y };
  const k = Math.min(1, t / 0.18); const sc = 0.6 + 0.4 * (1 - Math.pow(1 - k, 3)) + (c.grow ? Math.min(0.25, t * 0.12) : 0);
  ox.save(); ox.translate(p.x, p.y); ox.scale(sc, sc); ox.globalAlpha = k;
  ox.font = `800 ${c.size || 84}px Poppins`; ox.textAlign = 'center'; ox.textBaseline = 'middle';
  ox.lineWidth = 10; ox.strokeStyle = '#2a1404'; ox.lineJoin = 'round'; ox.strokeText(c.text, 0, 0);
  ox.fillStyle = c.color || '#f4c430'; ox.fillText(c.text, 0, 0);
  if (c.arrow !== false) { const aw = (c.size || 84) * 1.35; ox.strokeStyle = c.color || '#f4c430'; ox.lineWidth = 3; ox.beginPath(); ox.moveTo(-aw, 62); ox.lineTo(aw, 62); ox.moveTo(-aw + 12, 54); ox.lineTo(-aw, 62); ox.lineTo(-aw + 12, 70); ox.moveTo(aw - 12, 54); ox.lineTo(aw, 62); ox.lineTo(aw - 12, 70); ox.stroke(); }
  ox.restore();
}
function drawMath(m, t) { // rumus kecil pojok kanan atas: "100 PERMEN × Rp200 → 20 RB"
  ox.save(); ox.textAlign = 'right'; ox.font = '800 34px Poppins'; ox.fillStyle = '#ffffff'; ox.shadowColor = 'rgba(0,0,0,0.8)'; ox.shadowBlur = 8;
  const x = OW - 60; let y = 150;
  m.lines.forEach((l, i) => { if (t > (m.at?.[i] ?? i * 0.35)) { ox.fillText(l, x, y); } y += 48; });
  if (m.result && t > (m.resultAt ?? m.lines.length * 0.35)) { ox.fillStyle = 'rgba(255,255,255,0.8)'; ox.fillRect(x - 210, y - 22, 210, 3); ox.font = '800 52px Poppins'; ox.fillStyle = m.resultColor || '#5fd35a'; ox.fillText(m.result, x - 20, y + 30); }
  ox.restore();
}
function drawIcon(ic, t) { // ikon 2D kecil: tetes keringat, Z, hati, "!" — melayang dekat kepala
  const p = ic.at ? project(new THREE.Vector3(...ic.at)) : { x: ic.x, y: ic.y };
  const bob = Math.sin(t * 4) * 6; ox.save(); ox.translate(p.x, p.y + bob); const k = Math.min(1, t / 0.2); ox.scale(k * (ic.size || 1), k * (ic.size || 1));
  ox.lineWidth = 6; ox.strokeStyle = INK_CSS;
  if (ic.type === 'drop') { ox.fillStyle = '#5fb3e6'; ox.beginPath(); ox.moveTo(0, -36); ox.quadraticCurveTo(26, 6, 0, 18); ox.quadraticCurveTo(-26, 6, 0, -36); ox.fill(); ox.stroke(); }
  if (ic.type === 'z') { ox.font = '900 80px Poppins'; ox.fillStyle = '#eee'; ox.strokeText('Z', 0, 0); ox.fillText('Z', 0, 0); }
  if (ic.type === 'heart') { ox.fillStyle = '#e8a0b0'; ox.beginPath(); ox.moveTo(0, 30); ox.bezierCurveTo(-50, -5, -25, -45, 0, -20); ox.bezierCurveTo(25, -45, 50, -5, 0, 30); ox.fill(); ox.stroke(); }
  if (ic.type === 'bang') { ox.font = '900 96px Poppins'; ox.fillStyle = '#f4c430'; ox.strokeText('!', 0, 0); ox.fillText('!', 0, 0); }
  if (ic.type === 'q') { ox.font = '900 96px Poppins'; ox.fillStyle = '#ffffff'; ox.strokeText('?', 0, 0); ox.fillText('?', 0, 0); }
  ox.restore();
}

// ---------------------------------------------------------------- post-process (grading)
const postScene = new THREE.Scene(); const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const postMat = new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: rt.texture }, time: { value: 0 }, res: { value: new THREE.Vector2(W, H) }, vig: { value: 1.0 }, warm: { value: 1.0 }, exposure: { value: 1.0 }, aces: { value: 0.0 }, sat: { value: 1.0 }, tint: { value: new THREE.Vector3(1, 1, 1) }, lift: { value: new THREE.Vector3(0, 0, 0) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, vig, warm, exposure, aces, sat; uniform vec3 tint, lift; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    vec3 lin2srgb(vec3 c){ return pow(c, vec3(1.0/2.2)); }
    vec3 acesF(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
    void main(){
      vec2 px = 1.0/res;
      // sedikit lembut (seperti upscale referensi)
      vec3 c = texture2D(tDiffuse, vUv).rgb*0.6 + (texture2D(tDiffuse, vUv+vec2(px.x,0.)).rgb + texture2D(tDiffuse, vUv-vec2(px.x,0.)).rgb + texture2D(tDiffuse, vUv+vec2(0.,px.y)).rgb + texture2D(tDiffuse, vUv-vec2(0.,px.y)).rgb)*0.1;
      if (aces > 0.5) c = acesF(max(c,0.0) * exposure * 0.95); else c = max(c,0.0) * pow(exposure, 2.2);
      c = lin2srgb(c);                                   // RT linear -> sRGB (3D: ACES filmis)
      // grading hangat: biru ditekan, merah/oranye diangkat, hitam diremukkan ke coklat
      float l = dot(c, vec3(0.299,0.587,0.114));
      vec3 warmTint = vec3(1.03, 0.98, 0.90);
      c = mix(c, c*warmTint, warm);
      c.b = mix(c.b, c.b*c.b*1.15 + 0.0, 0.25*warm*(1.0-l));   // biru di bayangan ditekan
      c *= tint;                                         // warna suasana (malam biru, sedih pucat, dst.)
      l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(vec3(l), c, sat);                          // saturasi suasana
      c += lift*(1.0-l);                                 // angkat bayangan ke warna suasana
      c = clamp((c-0.03)/0.97, 0.0, 1.0);               // crush black
      c = c*c*(3.0-2.0*c)*0.4 + c*0.6;                  // kurva S
      c += vec3(0.03,0.01,0.0)*(1.0-l)*warm;            // bayangan coklat-kemerahan
      // vignette elips berat
      vec2 q = (vUv-0.5)*vec2(1.0, 1.25);
      float v = smoothstep(0.95, 0.3, length(q)*1.2);
      c *= mix(1.0, mix(0.38, 1.0, v), vig);
      // grain
      float g = hash(vUv*res + fract(time*7.3)*100.0) - 0.5;
      c += g*0.045;
      gl_FragColor = vec4(clamp(c,0.0,1.0), 1.0);
    }`,
  depthTest: false, depthWrite: false,
});
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));

// ---------------------------------------------------------------- suasana (mood)
// BASE = waktu/cuaca (mengatur cahaya & langit). MOD = emosi (mengubah grading). Gabung: "malam+tegang".
// Nilai *I dan exp/sat/vig adalah pengali terhadap nilai set; sore = tampilan referensi.
const MOOD_BASE = {
  sore:  { sunC: '#ffeedb', sunI: 1.0, el: null, hemiS: '#fff2e2', hemiG: '#5a3a28', hemiI: 1.0, ambC: '#8a6a58', ambI: 1.0, exp: 1.0, warm: 1.0, sat: 1.0, tint: [1, 1, 1], lift: [0, 0, 0], vig: 1.0, sky: null, fog: null, lamp: 0, dust: 1 },
  pagi:  { sunC: '#fff4e0', sunI: 0.85, el: 16, hemiS: '#f2f4ff', hemiG: '#6a5040', hemiI: 1.15, ambC: '#9a8a80', ambI: 1.0, exp: 1.06, warm: 0.5, sat: 0.95, tint: [1.0, 1.0, 1.04], lift: [0.01, 0.015, 0.03], vig: 0.8, sky: '#bfd9ea', fog: { c: '#e9e3d6', n: 22, f: 90 }, lamp: 0, dust: 1.2 },
  siang: { sunC: '#fffaf0', sunI: 1.1, el: 58, hemiS: '#f6f8ff', hemiG: '#6a5a40', hemiI: 1.25, ambC: '#a09080', ambI: 1.1, exp: 1.08, warm: 0.45, sat: 1.06, tint: [1, 1, 1], lift: [0, 0, 0], vig: 0.7, sky: '#8fc4e8', fog: null, lamp: 0, dust: 0.6 },
  malam: { sunC: '#a8b8ff', sunI: 0.45, el: 40, hemiS: '#7a86c0', hemiG: '#2a1c22', hemiI: 0.75, ambC: '#5a5070', ambI: 0.9, exp: 1.02, warm: 0.45, sat: 0.9, tint: [0.92, 0.94, 1.08], lift: [0.0, 0.005, 0.025], vig: 1.25, sky: '#151a38', fog: { c: '#151a38', n: 10, f: 42 }, lamp: 3.4, dust: 0.5 },
  hujan: { sunC: '#dfe6ee', sunI: 0.35, el: 50, hemiS: '#c8d0dc', hemiG: '#3a3a40', hemiI: 1.0, ambC: '#6a6a78', ambI: 1.0, exp: 0.86, warm: 0.35, sat: 0.75, tint: [0.95, 0.98, 1.05], lift: [0.0, 0.01, 0.02], vig: 1.15, sky: '#7a818d', fog: { c: '#7a818d', n: 7, f: 30 }, lamp: 1.2, rain: 1, dust: 0 },
  mendung: { sunC: '#e6e2da', sunI: 0.45, el: 45, hemiS: '#d6d6dc', hemiG: '#4a4038', hemiI: 1.05, ambC: '#7a7470', ambI: 1.0, exp: 0.92, warm: 0.45, sat: 0.8, tint: [0.98, 0.98, 1.02], lift: [0, 0, 0.01], vig: 1.1, sky: '#a4a6ad', fog: { c: '#a4a6ad', n: 12, f: 45 }, lamp: 0, dust: 0.4 },
};
const MOOD_MOD = {
  tegang:  { exp: 0.88, sat: 1.1, vig: 1.3, warmA: 0.1, tint: [1.06, 0.96, 0.92], sunI: 1.1 },
  sedih:   { exp: 0.9, sat: 0.6, vig: 1.25, warmA: -0.3, tint: [0.96, 0.98, 1.04], sunI: 0.8 },
  ceria:   { exp: 1.08, sat: 1.18, vig: 0.75, warmA: 0.05, tint: [1.02, 1.01, 0.98], sunI: 1.1, hemiI: 1.1 },
  misteri: { exp: 0.9, sat: 0.85, vig: 1.35, warmA: -0.15, tint: [0.95, 0.95, 1.06], sunI: 0.8, fogK: 0.7 },
  mewah:   { exp: 1.04, sat: 1.18, vig: 1.0, warmA: 0.15, tint: [1.06, 1.0, 0.86], sparkle: 1 },
  lega:    { exp: 1.04, sat: 1.0, vig: 0.85, warmA: 0.0, tint: [1.0, 1.0, 1.0], sunI: 1.05 },
};
function resolveMood(str) {
  const parts = (str || 'sore').split('+').map(x => x.trim());
  const base = { ...(MOOD_BASE[parts.find(x => MOOD_BASE[x])] || MOOD_BASE.sore) };
  base.tint = [...base.tint];
  for (const m of parts) { const d = MOOD_MOD[m]; if (!d) continue;
    base.exp *= d.exp ?? 1; base.sat *= d.sat ?? 1; base.vig *= d.vig ?? 1; base.warm = Math.max(0, base.warm + (d.warmA ?? 0));
    base.sunI *= d.sunI ?? 1; base.hemiI *= d.hemiI ?? 1; if (d.tint) base.tint = base.tint.map((v, i) => v * d.tint[i]);
    if (d.fogK && base.fog) base.fog = { ...base.fog, n: base.fog.n * d.fogK, f: base.fog.f * d.fogK };
    if (d.fogK && !base.fog) base.fog = { c: '#1a1630', n: 6, f: 24 };
    if (d.sparkle) base.sparkle = 1; }
  return base;
}
const _v = new THREE.Vector3();
function applyMood(s, setObj, tg) {
  const u = setObj.userData, m = resolveMood(s.mood);
  // matahari: arah horizontal dari set, ketinggian dari suasana (interior dibatasi agar cahaya tetap masuk jendela)
  if (s.sun) sun.position.set(...s.sun);
  else if (m.el == null) sun.position.set(...u.sun);
  else { const t0 = new THREE.Vector3(...u.sunTarget); _v.set(...u.sun).sub(t0); const dist = _v.length(); _v.y = 0; _v.normalize();
    const el = (u.interior ? Math.min(m.el, 30) : m.el) * Math.PI / 180; sun.position.copy(t0).addScaledVector(_v, Math.cos(el) * dist); sun.position.y = t0.y + Math.sin(el) * dist; }
  sun.color.set(s.sunColor || m.sunC); sun.intensity = s.sunI ?? u.sunI * m.sunI;
  hemi.color.set(m.hemiS); hemi.groundColor.set(m.hemiG); hemi.intensity = u.hemi * m.hemiI * (STYLE3D ? 0.5 : 1); fill.color.set(m.ambC); fill.intensity = u.amb * m.ambI * (STYLE3D ? 0.35 : 1);
  if (STYLE3D) sun.intensity *= 1.15;
  // langit / latar
  const sky = setObj.getObjectByName('sky'); const skyC = s.sky || m.sky;
  if (sky) { if (!sky.userData.c0) sky.userData.c0 = '#' + sky.material.color.getHexString(); sky.material.color.set(skyC || sky.userData.c0); }
  scene.background = new THREE.Color(u.interior ? (m.sky && m.lamp ? '#0c0a14' : u.bg) : (skyC || u.bg));
  scene.fog = m.fog && !s.noFog ? new THREE.Fog(m.fog.c, m.fog.n, m.fog.f) : null;
  // lampu praktis (malam/hujan): menyala di posisi lampu set atau di atas subjek
  const li = s.lamp ?? Math.max(m.lamp, u.lampAlways || 0);   // set dgn api/lampu selalu menyala (dapur) lampLight.intensity = li * 2.6; lampLight.decay = 1.0; if (li) { const lp = s.lampAt || u.lampPos || [tg[0], 2.9, tg[2] + 0.8]; lampLight.position.set(...lp); lampLight.distance = 10; lampLight.color.set(s.lampColor || '#ffc27a'); }
  // grading
  const U = postMat.uniforms;
  U.exposure.value = s.exposure ?? m.exp; U.warm.value = s.warm ?? m.warm; U.vig.value = s.vig ?? m.vig; U.sat.value = (s.sat ?? m.sat) * (STYLE3D ? 1.12 : 1);
  U.tint.value.set(...(s.tint || m.tint)); U.lift.value.set(...m.lift);
  return m;
}
const sparkles = (() => { const r = rnd(55); return Array.from({ length: 26 }, () => ({ x: r() * OW, y: r() * OH * 0.8, ph: r() * 6, s: 6 + r() * 10 })); })();
function drawSparkle(t) { ox.save(); for (const p of sparkles) { const a = Math.max(0, Math.sin(t * 3 + p.ph)); if (a < 0.2) continue; ox.globalAlpha = a * 0.8; ox.fillStyle = '#ffe9a0'; ox.translate(p.x, p.y); ox.rotate(Math.PI / 4); ox.fillRect(-p.s * a / 2, -1.5, p.s * a, 3); ox.fillRect(-1.5, -p.s * a / 2, 3, p.s * a); ox.setTransform(1, 0, 0, 1, 0, 0); } ox.restore(); }

// ---------------------------------------------------------------- mode 3D: pipeline render
let STORY_OPTS = {};
let composer = null, gtao = null, bokeh = null, rimLight = null, font3d = null;
const overlayScene = new THREE.Scene();
function setup3D() {
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.shadow.radius = 4; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004;
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;
  rimLight = new THREE.DirectionalLight(0xcfe0ff, 1.1); scene.add(rimLight); scene.add(rimLight.target);
  const RS = STORY_OPTS.scale ?? 0.82; const W3 = Math.round(W * RS / 2) * 2, H3 = Math.round(H * RS / 2) * 2;   // resolusi internal 3D (di-upscale ke 1080×1920)
  renderer.setSize(W3, H3); postMat.uniforms.res.value.set(W3, H3);
  const crt = new THREE.WebGLRenderTarget(W3, H3, { samples: 2, type: THREE.HalfFloatType });
  composer = new EffectComposer(renderer, crt); composer.setPixelRatio(1); composer.setSize(W3, H3);
  composer.addPass(new RenderPass(scene, camera));
  gtao = new GTAOPass(scene, camera, W3, H3); gtao.blendIntensity = 0.9;
  gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.0, scale: 1.0, samples: 8 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 4 });
  if (STORY_OPTS.ao !== false) composer.addPass(gtao);
  bokeh = new BokehPass(scene, camera, { focus: 3.0, aperture: 0.0018, maxblur: 0.006 }); if (STORY_OPTS.dof !== false) composer.addPass(bokeh);
  postMat.uniforms.aces.value = 1.0; composer.addPass(new ShaderPass(postMat));
  // cahaya untuk teks/ikon 3D (overlay, selalu di depan)
  overlayScene.add(new THREE.HemisphereLight(0xfff4e0, 0x5a3a28, 1.4)); const od = new THREE.DirectionalLight(0xffffff, 2.2); od.position.set(2, 4, 5); overlayScene.add(od);
  const pm2 = new THREE.PMREMGenerator(renderer); overlayScene.environment = pm2.fromScene(new RoomEnvironment(), 0.04).texture;
}
// ---- partikel 3D: debu melayang (Points) & hujan (garis jatuh) di sekitar kamera
const DUST_N = 420, RAIN_N = 900;
let dustPts = null, rainLines = null, sparkPts = null;
function makeParticles() {
  const r = rnd(321);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST_N * 3), 3));
  dg.userData.base = Array.from({ length: DUST_N }, () => [r() * 6 - 3, r() * 3.2, r() * 6 - 3, (r() - 0.5) * 0.15, 0.03 + r() * 0.08, (r() - 0.5) * 0.15, r() * 6]);
  dustPts = new THREE.Points(dg, new THREE.PointsMaterial({ color: '#ffe8c4', size: 0.022, transparent: true, opacity: 0.75, depthWrite: false, sizeAttenuation: true }));
  dustPts.frustumCulled = false; scene.add(dustPts);
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RAIN_N * 6), 3));
  rg.userData.base = Array.from({ length: RAIN_N }, () => [r() * 9 - 4.5, r() * 6, r() * 9 - 4.5, 7 + r() * 4]);
  rainLines = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#d8e2f0', transparent: true, opacity: 0.55, depthWrite: false }));
  rainLines.frustumCulled = false; scene.add(rainLines);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(60 * 3), 3));
  sg.userData.base = Array.from({ length: 60 }, () => [r() * 3 - 1.5, r() * 2.2, r() * 3 - 1.5, r() * 6]);
  sparkPts = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffe18a', size: 0.05, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  sparkPts.frustumCulled = false; overlayScene.add(sparkPts);
}
const wrap = (v, a, b) => a + ((((v - a) % (b - a)) + (b - a)) % (b - a));
function updateParticles(T, tg, dust, rain, sparkle) {
  dustPts.visible = dust > 0 && !rain; rainLines.visible = !!rain; sparkPts.visible = !!sparkle;
  const c = new THREE.Vector3(...tg);
  if (dustPts.visible) { const a = dustPts.geometry.attributes.position.array; dustPts.material.opacity = 0.55 * Math.min(1.4, dust);
    dustPts.geometry.userData.base.forEach(([x, y, z, vx, vy, vz, ph], i) => { a[i * 3] = c.x + wrap(x + vx * T + Math.sin(T * 0.6 + ph) * 0.08, -3, 3); a[i * 3 + 1] = wrap(y + vy * T, 0.05, 3.2); a[i * 3 + 2] = c.z + wrap(z + vz * T, -3, 3); });
    dustPts.geometry.attributes.position.needsUpdate = true; }
  if (rain) { const a = rainLines.geometry.attributes.position.array; rainLines.material.opacity = 0.45 * Math.min(1.5, rain);
    rainLines.geometry.userData.base.forEach(([x, y, z, v], i) => { const yy = wrap(y - v * T, 0, 6), xx = c.x + wrap(x - 0.04 * v * T, -4.5, 4.5), zz = c.z + z;
      a[i * 6] = xx; a[i * 6 + 1] = yy; a[i * 6 + 2] = zz; a[i * 6 + 3] = xx + 0.04; a[i * 6 + 4] = yy + 0.28; a[i * 6 + 5] = zz; });
    rainLines.geometry.attributes.position.needsUpdate = true; }
  if (sparkle) { const a = sparkPts.geometry.attributes.position.array;
    sparkPts.geometry.userData.base.forEach(([x, y, z, ph], i) => { a[i * 3] = c.x + x; a[i * 3 + 1] = 0.6 + y + Math.sin(T * 1.5 + ph) * 0.05; a[i * 3 + 2] = c.z + z; });
    sparkPts.material.opacity = 0.6 + 0.4 * Math.sin(T * 5); sparkPts.geometry.attributes.position.needsUpdate = true; }
}
// ---- teks & ikon 3D (callout angka, !, ?, Z, hati, keringat) — di overlayScene
const o3cache = {};
function text3D(str, color, depth = 0.22) {
  const k = 't|' + str + '|' + color; if (o3cache[k]) return o3cache[k];
  const g = new THREE.Group();
  const geo = new TextGeometry(str, { font: font3d, size: 1, depth, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 3 });
  geo.computeBoundingBox(); const bb = geo.boundingBox; geo.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, -depth / 2);
  const front = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.25, envMapIntensity: 1.0 })); g.add(front);
  const back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#2a1404', roughness: 0.6 })); back.scale.set(1.04, 1.06, 1); back.position.set(0.03, -0.05, -0.08); g.add(back);
  g.userData.w = bb.max.x - bb.min.x; o3cache[k] = g; overlayScene.add(g); return g;
}
function arrow3D(color) {
  const k = 'a|' + color; if (o3cache[k]) return o3cache[k];
  const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.2 });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2, 12), m); bar.rotation.z = Math.PI / 2; g.add(bar);
  for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 14), m); c.rotation.z = -sx * Math.PI / 2; c.position.x = sx * 1.05; g.add(c); }
  o3cache[k] = g; overlayScene.add(g); return g;
}
function icon3D(type) {
  const k = 'i|' + type; if (o3cache[k]) return o3cache[k];
  let g = new THREE.Group();
  if (type === 'drop') { const m = new THREE.MeshPhysicalMaterial({ color: '#7cc8f0', roughness: 0.05, clearcoat: 1 }); const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), m); g.add(b); const c = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.8, 24), m); c.position.y = 0.52; g.add(c); }
  else if (type === 'heart') { const sh = new THREE.Shape(); sh.moveTo(0, -0.6); sh.bezierCurveTo(-1.1, 0.1, -0.5, 0.9, 0, 0.35); sh.bezierCurveTo(0.5, 0.9, 1.1, 0.1, 0, -0.6);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 4 }); geo.center(); g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#f06a8a', roughness: 0.3 }))); }
  else { const map = { bang: ['!', '#f4c430'], q: ['?', '#ffffff'], z: ['Z', '#e8e8f0'] }[type] || ['!', '#f4c430']; const t = text3D(map[0], map[1]); delete o3cache['t|' + map[0] + '|' + map[1]]; g = t; }
  o3cache[k] = g; overlayScene.add(g); return g;
}
const _ndc = new THREE.Vector3();
function anchor3D(at, x, y, dDefault = 2.2) {   // posisi dunia: titik 3D, atau koordinat layar (px 1080x1920) di kedalaman dDefault
  if (at) { const v = new THREE.Vector3(...at); return { pos: v, d: camera.position.distanceTo(v) }; }
  _ndc.set(x / OW * 2 - 1, -(y / OH * 2 - 1), 0.5).unproject(camera); const dir = _ndc.sub(camera.position).normalize();
  return { pos: camera.position.clone().addScaledVector(dir, dDefault), d: dDefault };
}
const pxToWorld = (px, d) => px / OH * 2 * d * Math.tan(camera.fov * Math.PI / 360);
function photoCard(name) {
  const k = 'p|' + name; if (o3cache[k]) return o3cache[k];
  const tex = IMG[name]; const ar = tex.image.width / tex.image.height; const g = new THREE.Group();
  const front = new THREE.Mesh(new THREE.PlaneGeometry(ar, 1), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); front.position.z = 0.021; g.add(front);
  const frame = new THREE.Mesh(new RoundedBoxGeometry(ar + 0.06, 1.06, 0.04, 3, 0.02), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 })); g.add(frame);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(ar + 0.1, 1.1), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35 })); shadow.position.set(0.04, -0.05, -0.03); g.add(shadow);
  g.userData.ar = ar; o3cache[k] = g; overlayScene.add(g); return g;
}
function drawPhotos(s, lt) {   // foto produk: kartu 3D melayang (mode 3d) atau gambar 2D (mode toon)
  (s.photos || []).forEach((ph, i) => { const t = lt - (ph.t || 0); if (t < 0) return; const k = ease.o(Math.min(1, t / 0.35)); const pw = (ph.w || 760) * (0.6 + 0.4 * k);
    if (STYLE3D) { const g = photoCard(ph.img); const { pos, d } = anchor3D(ph.at, ph.x ?? 540, ph.y ?? 820, 2.0);
      const hW = pxToWorld(pw, d) / g.userData.ar; g.visible = true; g.position.copy(pos); g.quaternion.copy(camera.quaternion);
      g.rotateY((1 - k) * 1.2 + Math.sin(t * 1.2 + i) * (ph.tilt ?? 0.12)); g.rotateX(Math.sin(t * 0.9) * 0.05); g.scale.setScalar(hW); }
    else { const im = IMG[ph.img].image; const h = pw * im.height / im.width; ox.save(); ox.globalAlpha = k; ox.shadowColor = 'rgba(0,0,0,0.6)'; ox.shadowBlur = 30; ox.fillStyle = '#fff';
      ox.fillRect((ph.x ?? 540) - pw / 2 - 10, (ph.y ?? 820) - h / 2 - 10, pw + 20, h + 20); ox.shadowBlur = 0; ox.drawImage(im, (ph.x ?? 540) - pw / 2, (ph.y ?? 820) - h / 2, pw, h); ox.restore(); } });
}
function draw3DOverlays(s, lt) {
  for (const k in o3cache) o3cache[k].visible = false;
  drawPhotos(s, lt);
  (s.callouts || []).forEach((c, i) => { const t = lt - (c.t || 0); if (t < 0 && c.t !== -1) return; const tt = c.t === -1 ? 9 : t;
    const g = text3D(c.text, c.color || '#f4c430'); const { pos, d } = anchor3D(c.at, c.x, c.y);
    const k = Math.min(1, tt / 0.3); const pop = 1 + 0.18 * Math.sin(k * Math.PI); const sc = pxToWorld((c.size || 84) * 0.95, d) * (0.4 + 0.6 * ease.o(k)) * pop;
    g.visible = true; g.position.copy(pos); g.quaternion.copy(camera.quaternion); g.rotateY((1 - ease.o(k)) * 0.9 + Math.sin(tt * 1.8 + i) * 0.12); g.rotateX(-0.08); g.scale.setScalar(sc);
    if (c.arrow !== false && !/^[!?]$/.test(c.text)) { const a = arrow3D(c.color || '#f4c430'); a.visible = true; a.position.copy(pos).addScaledVector(new THREE.Vector3(0, -1, 0).applyQuaternion(camera.quaternion), sc * 0.85);
      a.quaternion.copy(camera.quaternion); a.scale.set(sc * g.userData.w * 0.55, sc, sc); } });
  (s.icons || []).forEach((ic, i) => { const t = lt - (ic.t || 0); if (t < 0 && ic.t !== -1) return; const tt = ic.t === -1 ? 9 : t;
    const g = icon3D(ic.type); const { pos, d } = anchor3D(ic.at, ic.x, ic.y); const k = ease.o(Math.min(1, tt / 0.25));
    g.visible = true; g.position.copy(pos).add(new THREE.Vector3(0, Math.sin(tt * 4) * 0.03, 0)); g.quaternion.copy(camera.quaternion); g.rotateY(Math.sin(tt * 2.5 + i) * 0.5);
    g.scale.setScalar(pxToWorld(80 * (ic.size || 1), d) * k); });
}

// ---------------------------------------------------------------- sepak bola: stadion, ruang ganti, bola, papan skor
// Lapangan: x ±17 (lebar), z ±27 (panjang), gawang di z = ±27 (mulut gawang menghadap tengah). 1 unit ≈ 1 m, tokoh ±2.2.
const FX = 17, FZ = 27;
function pitchTex() {
  const PX = 26; // piksel per meter
  return canvasTex((FX * 2 + 8) * PX, (FZ * 2 + 8) * PX, (x, w, h) => {
    const r = rnd(31); const cx = w / 2, cz = h / 2; const M = (v) => v * PX;
    for (let i = 0; i < 14; i++) { x.fillStyle = i % 2 ? '#3f8f34' : '#4c9e3c'; x.fillRect(0, i * h / 14, w, h / 14 + 1); }
    for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '20,60,10' : '140,200,90'},${r() * 0.12})`; x.fillRect(r() * w, r() * h, 2, 5); }
    x.strokeStyle = 'rgba(250,250,245,0.95)'; x.lineWidth = M(0.14);
    x.strokeRect(cx - M(FX), cz - M(FZ), M(FX * 2), M(FZ * 2));
    x.beginPath(); x.moveTo(cx - M(FX), cz); x.lineTo(cx + M(FX), cz); x.stroke();
    x.beginPath(); x.arc(cx, cz, M(4.6), 0, 7); x.stroke();
    for (const sz of [-1, 1]) {
      const gz = cz + sz * M(FZ);
      x.strokeRect(cx - M(10), Math.min(gz, gz - sz * M(8.5)), M(20), M(8.5));
      x.strokeRect(cx - M(4.6), Math.min(gz, gz - sz * M(3)), M(9.2), M(3));
      x.beginPath(); x.arc(cx, gz - sz * M(6.2), M(4.6), sz > 0 ? Math.PI * 1.22 : Math.PI * 0.22, sz > 0 ? Math.PI * 1.78 : Math.PI * 0.78); x.stroke();
      x.fillStyle = '#fafaf5'; x.beginPath(); x.arc(cx, gz - sz * M(6.2), M(0.16), 0, 7); x.fill();
    }
    x.fillStyle = '#fafaf5'; x.beginPath(); x.arc(cx, cz, M(0.18), 0, 7); x.fill();
  });
}
function goalFrame() { // gawang: tiang putih + jaring (mulut menghadap +z lokal)
  const g = new THREE.Group(); const W2 = 3.66, H2 = 2.6, D2 = 1.8;
  for (const sx of [-1, 1]) { const p2 = cyl(0.07, 0.07, H2, '#f8f8f4', { out: 's' }); p2.position.set(sx * W2, H2 / 2, 0); g.add(p2); }
  const bar = cyl(0.07, 0.07, W2 * 2 + 0.14, '#f8f8f4', { out: 's' }); bar.rotation.z = Math.PI / 2; bar.position.y = H2; g.add(bar);
  const nt = canvasTex(256, 256, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = 'rgba(245,245,245,0.9)'; x.lineWidth = 3; for (let i = 0; i <= 16; i++) { x.beginPath(); x.moveTo(i * 16, 0); x.lineTo(i * 16, h); x.stroke(); x.beginPath(); x.moveTo(0, i * 16); x.lineTo(w, i * 16); x.stroke(); } });
  nt.wrapS = nt.wrapT = THREE.RepeatWrapping;
  const nm = (w, h) => { const t = nt.clone(); t.needsUpdate = true; t.repeat.set(w / 1.2, h / 1.2); return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.9 }); };
  const back = new THREE.Mesh(new THREE.PlaneGeometry(W2 * 2, H2 * 0.8), nm(W2 * 2, H2)); back.position.set(0, H2 * 0.4, -D2); g.add(back);
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(W2 * 2, Math.hypot(D2, H2 * 0.2)), nm(W2 * 2, D2)); roof.position.set(0, H2 * 0.9, -D2 / 2); roof.rotation.x = -Math.PI / 2 + Math.atan2(H2 * 0.2, D2); g.add(roof);
  for (const sx of [-1, 1]) { const sg = new THREE.Shape(); sg.moveTo(0, 0); sg.lineTo(-D2, 0); sg.lineTo(-D2, H2 * 0.8); sg.lineTo(0, H2); sg.closePath();
    const sm = new THREE.Mesh(new THREE.ShapeGeometry(sg), nm(D2, H2)); sm.rotation.y = -Math.PI / 2; sm.position.x = sx * W2; g.add(sm); }
  return g;
}
const crowdCols = ['#c8102e', '#c8102e', '#e8e8e8', '#1b3f94', '#a50044', '#f2c230', '#2a2a2a', '#3a7ac8'];
function buildStadion() {
  const g = new THREE.Group(); g.name = 'stadion';
  const gt = pitchTex(); const ground = new THREE.Mesh(new THREE.PlaneGeometry(FX * 2 + 8, FZ * 2 + 8), toon('#ffffff', { map: gt, roughness: 0.95 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(140, 160), toon('#3a7a2e')); apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02; apron.receiveShadow = true; g.add(apron);
  for (const sz of [-1, 1]) { const gl = goalFrame(); gl.position.z = sz * FZ; gl.rotation.y = sz > 0 ? Math.PI : 0; g.add(gl); }
  // papan iklan keliling
  const adT = (a, b, c1, c2) => canvasTex(1024, 128, (x, w, h) => { x.fillStyle = c1; x.fillRect(0, 0, w, h); x.fillStyle = c2; x.font = '900 78px Poppins'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(a, w * 0.25, h / 2 + 4); x.fillText(b, w * 0.75, h / 2 + 4); });
  const ads = [adT('LIGA BOLA', 'KENAPA ADA?', '#1a2a6a', '#f2c230'), adT('SEPAK BOLA', 'LIGA BOLA', '#c8102e', '#ffffff'), adT('KENAPA ADA?', 'SEPAK BOLA', '#f2c230', '#1a1a1a')];
  let ai = 0;
  for (const sx of [-1, 1]) for (let z = -FZ; z < FZ; z += 9) { const b = box(0.12, 0.9, 9, '#fff', { mat: toon('#ffffff', { map: ads[ai++ % 3] }), out: 0.004 }); b.position.set(sx * (FX + 2.2), 0.45, z + 4.5); g.add(b); }
  for (const sz of [-1, 1]) for (let x = -FX; x < FX; x += 8.5) { const b = box(8.5, 0.9, 0.12, '#fff', { mat: toon('#ffffff', { map: ads[ai++ % 3] }), out: 0.004 }); b.position.set(x + 4.25, 0.45, sz * (FZ + 3.4)); g.add(b); }
  // tribun bertingkat + penonton (instanced)
  const TI = 11, step = 1.15, rise = 0.75; const tierM = toon('#7d828c'); const seats = [];
  const stand = (cx, cz, len, along, nx, nz, noRoof) => { // along: 'z' atau 'x'; (nx,nz) arah menjauh dari lapangan
    for (let k = 0; k < TI; k++) {
      const d = 4.2 + k * step, h = (k + 1) * rise;
      const bx = along === 'z' ? new THREE.BoxGeometry(step, h, len) : new THREE.BoxGeometry(len, h, step);
      const m = new THREE.Mesh(bx, tierM); m.receiveShadow = true; m.position.set(cx + nx * d, h / 2, cz + nz * d); g.add(m);
      for (let s = -len / 2 + 0.4; s < len / 2 - 0.3; s += 0.62) seats.push(along === 'z' ? [cx + nx * d, h, cz + s] : [cx + s, h, cz + nz * d]);
    }
    const back = new THREE.Mesh(along === 'z' ? new THREE.BoxGeometry(0.4, 3, len) : new THREE.BoxGeometry(len, 3, 0.4), toon('#5a5f6a')); back.position.set(cx + nx * (4.2 + TI * step), TI * rise + 1.5, cz + nz * (4.2 + TI * step)); g.add(back);
    const roof = new THREE.Mesh(along === 'z' ? new THREE.BoxGeometry(TI * step + 1, 0.3, len) : new THREE.BoxGeometry(len, 0.3, TI * step + 1), toon('#d8dce4')); roof.position.set(cx + nx * (4.2 + TI * step / 2), TI * rise + 3.2, cz + nz * (4.2 + TI * step / 2)); roof.castShadow = true; if (!noRoof) g.add(roof);
  };
  stand(FX, 0, FZ * 2 + 6, 'z', 1, 0); stand(-FX, 0, FZ * 2 + 6, 'z', -1, 0); stand(0, FZ, FX * 2 + 6, 'x', 0, 1); stand(0, -FZ, FX * 2 + 6, 'x', 0, -1, true);
  const r = rnd(77); const n = seats.length; const m4 = new THREE.Matrix4(); const col = new THREE.Color();
  const bodyI = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.32, 4, 8), new THREE.MeshStandardMaterial({ roughness: 0.7 }), n);
  const headI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 12, 8), toon('#f1e2c4'), n);
  const base = seats.map(([x, y, z]) => [x + (r() - 0.5) * 0.12, y, z, r() * 6.28]);
  base.forEach((b, k) => { col.set(crowdCols[Math.floor(r() * crowdCols.length)]); bodyI.setColorAt(k, col); });
  g.add(bodyI); g.add(headI); bodyI.castShadow = false; headI.castShadow = false;
  const placeCrowd = (t, jump) => { base.forEach(([x, y, z, ph], k) => { const j = jump ? Math.max(0, Math.sin(t * 9 + ph)) * 0.35 : Math.sin(t * 2 + ph) * 0.02; m4.makeTranslation(x, y + 0.36 + j, z); bodyI.setMatrixAt(k, m4); m4.makeTranslation(x, y + 0.82 + j, z); headI.setMatrixAt(k, m4); }); bodyI.instanceMatrix.needsUpdate = true; headI.instanceMatrix.needsUpdate = true; };
  placeCrowd(0, false);
  // menara lampu sorot di 4 sudut
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const tw = cyl(0.25, 0.35, 24, '#9aa0aa'); tw.position.set(sx * (FX + 14), 12, sz * (FZ + 12)); g.add(tw);
    const pn = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 0.4), new THREE.MeshStandardMaterial({ color: '#fffbe8', emissive: '#fff6d0', emissiveIntensity: 1.4 })); pn.position.set(sx * (FX + 14), 24.5, sz * (FZ + 12)); pn.lookAt(0, 0, 0); g.add(pn); }
  // papan skor raksasa di belakang gawang utara
  const sbC = document.createElement('canvas'); sbC.width = 1024; sbC.height = 384; const sbT = new THREE.CanvasTexture(sbC); sbT.colorSpace = THREE.SRGBColorSpace;
  const sb = new THREE.Mesh(new THREE.PlaneGeometry(13, 4.9), new THREE.MeshBasicMaterial({ map: sbT })); sb.position.set(0, 14.5, -(FZ + 4.2 + TI * step + 0.4)); g.add(sb);
  const sbF = box(13.6, 5.5, 0.4, '#1a1a1e'); sbF.position.set(0, 14.5, -(FZ + 4.2 + TI * step + 0.65)); g.add(sbF);
  const sbLeg = cyl(0.3, 0.3, 12, '#5a5f6a'); sbLeg.position.set(0, 6, -(FZ + 4.2 + TI * step + 0.8)); g.add(sbLeg);
  g.userData.drawScore = (sc, tm) => { const x = sbC.getContext('2d'), w = 1024, h = 384; x.fillStyle = '#0c0c12'; x.fillRect(0, 0, w, h);
    tm = tm || TEAMS_DEF;
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 70px Poppins';
    [[40, tm[0]], [604, tm[1]]].forEach(([x0, t]) => { const cs = t.c; if (t.split) cs.forEach((c, i) => { x.fillStyle = c; x.fillRect(x0 + i * 380 / cs.length, 40, 380 / cs.length, 92); });
      else { x.fillStyle = cs[0]; x.fillRect(x0, 40, 380, 92); cs.slice(1).forEach((c, i) => { x.fillStyle = c; x.fillRect(x0, 120 + i * 10, 380, 10); }); } });
    x.fillStyle = '#fff'; x.fillText(tm[0].long, 230, 90); x.fillText(tm[1].long, 794, 90);
    x.font = '900 190px Poppins'; x.fillStyle = '#ffd23a'; x.shadowColor = '#ff9a00'; x.shadowBlur = 24; x.fillText(String(sc[0]), 230, 270); x.fillText(String(sc[1]), 794, 270); x.fillText('-', 512, 262); x.shadowBlur = 0; sbT.needsUpdate = true; };
  g.userData.drawScore([0, 0]);
  // bangku cadangan di sisi timur
  for (const sz of [-1, 1]) { const bn = box(0.5, 0.45, 5, '#2a3a6a'); bn.position.set(FX + 2.9, 0.22, sz * 5); g.add(bn); const rf = mk(new THREE.CylinderGeometry(1.2, 1.2, 5.6, 24, 1, true, 0, Math.PI), '#d8eef8', { out: false }); rf.rotation.z = Math.PI / 2; rf.position.set(FX + 3.1, 0.6, sz * 5); rf.userData.mesh.material = new THREE.MeshStandardMaterial({ color: '#cfe8f4', transparent: true, opacity: 0.45, side: THREE.DoubleSide }); g.add(rf); }
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.MeshBasicMaterial({ color: '#9fd0f0', side: THREE.BackSide })); sky.name = 'sky'; g.add(sky);
  g.userData = { ...g.userData, sun: [14, 22, 10], sunTarget: [0, 0, 0], sunI: 3.0, hemi: 1.05, amb: 0.55, lamp: 0, bg: '#9fd0f0', followSun: true, shadow: 13,
    update: (T, s) => placeCrowd(T, !!s.crowdJump) };
  return g;
}
function buildKantor() { // ruang rapat kantor liga: lantai kayu gelap, meja rapat panjang, kursi, jendela kota malam, spanduk LIGA
  const g = new THREE.Group(); g.name = 'kantor';
  const ft = woodTex('#5a3a26', { planks: 10, seed: 71, nails: false }); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(3, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), toon('#ffffff', { map: ft, roughness: 0.4 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wt = paintTex('#2c3550', '#1a1f30'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(2.5, 1);
  for (const sx of [-1, 1]) { const sw = new THREE.Mesh(new THREE.PlaneGeometry(16, 4.6), toon('#ffffff', { map: wt })); sw.position.set(sx * 4.8, 2.3, 1); sw.rotation.y = -sx * Math.PI / 2; sw.receiveShadow = true; g.add(sw); }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), toon('#1a1a24')); ceil.position.y = 4.6; ceil.rotation.x = Math.PI / 2; g.add(ceil);
  // dinding belakang = kaca: langit kota malam + gedung berlampu
  const city = canvasTex(1024, 512, (x, w, h) => { const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1230'); gr.addColorStop(1, '#3a2a5a'); x.fillStyle = gr; x.fillRect(0, 0, w, h); const r = rnd(13);
    for (let i = 0; i < 26; i++) { const bw = 30 + r() * 60, bh = 120 + r() * 300, bx = r() * w; x.fillStyle = '#141a30'; x.fillRect(bx, h - bh, bw, bh); for (let yy = h - bh + 10; yy < h - 8; yy += 16) for (let xx = bx + 6; xx < bx + bw - 6; xx += 12) if (r() < 0.45) { x.fillStyle = r() < 0.8 ? '#ffd27a' : '#9ad8ff'; x.fillRect(xx, yy, 6, 8); } } });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 4.6), new THREE.MeshBasicMaterial({ map: city, toneMapped: false })); glass.position.set(0, 2.3, -3.6); glass.name = 'cityGlass'; g.add(glass);
  for (let i = -4; i <= 4; i += 2) { const mu = box(0.1, 4.6, 0.1, '#14161e', { out: 0.004 }); mu.position.set(i * 1.18, 2.3, -3.55); g.add(mu); }
  const sill = box(9.6, 0.12, 0.2, '#14161e'); sill.position.set(0, 0.06, -3.5); g.add(sill);
  // meja rapat panjang (sumbu z) + kursi
  const top = box(1.6, 0.08, 5.0, '#6a3a1c', { out: 0.01 }); top.position.set(0, 0.78, 0.6); g.add(top);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const lg = box(0.12, 0.74, 0.12, '#3a2010'); lg.position.set(sx * 0.6, 0.37, 0.6 + sz * 2.2); g.add(lg); }
  const chair = (x, z, ry) => { const c = new THREE.Group(); const st = box(0.5, 0.08, 0.5, '#1c1c24'); st.position.y = 0.48; c.add(st); const bk = box(0.5, 0.7, 0.08, '#1c1c24'); bk.position.set(0, 0.88, -0.22); c.add(bk); const pl = cyl(0.03, 0.03, 0.44, '#777', { out: false }); pl.position.y = 0.22; c.add(pl); c.position.set(x, 0, z); c.rotation.y = ry; g.add(c); };
  for (let i = 0; i < 4; i++) { chair(-1.15, -0.9 + i * 1.2, Math.PI / 2); chair(1.15, -0.9 + i * 1.2, -Math.PI / 2); }
  chair(0, -2.45, 0);
  // spanduk liga di dinding samping kiri
  const ban = canvasTex(512, 768, (x, w, h) => { x.fillStyle = '#3a0a5a'; x.fillRect(0, 0, w, h); x.fillStyle = '#f2c230'; x.beginPath(); x.moveTo(w / 2, 120); x.lineTo(w / 2 + 90, 300); x.lineTo(w / 2, 260); x.lineTo(w / 2 - 90, 300); x.closePath(); x.fill(); x.fillStyle = '#fff'; x.font = '900 120px Poppins'; x.textAlign = 'center'; x.fillText('LIGA', w / 2, 480); x.font = '800 60px Poppins'; x.fillText('INGGRIS', w / 2, 570); });
  const bn = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.1), toon('#ffffff', { map: ban })); bn.position.set(-4.75, 2.4, -1.6); bn.rotation.y = Math.PI / 2; g.add(bn);
  const bn2 = bn.clone(); bn2.position.set(4.75, 2.4, -1.6); bn2.rotation.y = -Math.PI / 2; g.add(bn2);
  for (const z of [-1.5, 1.5]) { const lp = cyl(0.5, 0.5, 0.06, '#fff4d8', { out: 0.004 }); lp.position.set(0, 4.55, z); g.add(lp); }
  g.userData = { interior: true, lampPos: [0, 3.8, 0.5], lampAlways: 0.7, sun: [3, 6, 5], sunTarget: [0, 0.6, 0], sunI: 1.6, hemi: 1.0, amb: 0.8, lamp: 0, bg: '#0b1230' };
  return g;
}
Object.assign(P, {
  // --- joran pancing: gagang di origin, ujung condong ke +z; senar + pelampung merah-putih
  rod(len = 2.2) { const g = new THREE.Group(); const r = cyl(0.012, 0.022, len, '#6a4a2a', { out: 's' }); r.rotation.x = 0.9; r.position.set(0, Math.cos(0.9) * len / 2, Math.sin(0.9) * len / 2); g.add(r);
    const tip = [0, Math.cos(0.9) * len, Math.sin(0.9) * len]; const ln = cyl(0.002, 0.002, tip[1], '#f0f0f0', { out: false }); ln.position.set(0, tip[1] / 2, tip[2]); g.add(ln);
    const bob = sph(0.04, '#d0302a', { out: 's' }); bob.position.set(0, 0.02, tip[2]); g.add(bob); const bw = sph(0.028, '#ffffff', { out: false }); bw.position.set(0, 0.06, tip[2]); g.add(bw); return g; },
  // --- buku catatan terbuka dengan coretan 2 kolom
  notebook() { const g = new THREE.Group(); const t = canvasTex(512, 320, (x, w, h) => { x.fillStyle = '#f6f1e2'; x.fillRect(0, 0, w, h); x.fillStyle = '#c8c0a8'; x.fillRect(w / 2 - 2, 0, 4, h);
      x.strokeStyle = '#b8cde0'; x.lineWidth = 2; for (let i = 1; i < 9; i++) { x.beginPath(); x.moveTo(0, i * 36); x.lineTo(w, i * 36); x.stroke(); }
      x.font = '800 30px Poppins'; x.fillStyle = '#c0281e'; x.fillText('NONTON', 30, 30); x.fillStyle = '#2e8a3a'; x.fillText('NGGAK', w / 2 + 30, 30);
      x.font = '700 30px Poppins'; for (let i = 0; i < 6; i++) { x.fillStyle = '#c0281e'; x.fillText('0-1  ✗', 40, 70 + i * 36); x.fillStyle = '#2e8a3a'; x.fillText('GOL ✓', w / 2 + 40, 70 + i * 36); } });
    const b = box(0.42, 0.02, 0.28, '#fff', { mat: toon('#ffffff', { map: t }), out: 0.006 }); b.position.y = 0.01; g.add(b); const cv = box(0.44, 0.012, 0.3, '#8a2a3a', { out: 0.004 }); cv.position.y = -0.002; g.add(cv);
    const pen = cyl(0.008, 0.008, 0.16, '#2a4ab0', { out: false }); pen.rotation.z = Math.PI / 2; pen.rotation.y = 0.5; pen.position.set(0.12, 0.03, 0.06); g.add(pen); return g; },
  // --- gembok besar (tempel di pintu)
  padlock() { const g = new THREE.Group(); const b = box(0.16, 0.14, 0.06, '#d9a92a', { out: 0.006 }); g.add(b); const sh = mk(new THREE.TorusGeometry(0.055, 0.014, 10, 24, Math.PI), '#b8bcc4', { out: 's' }); sh.position.y = 0.07; g.add(sh);
    const kh = cyl(0.012, 0.012, 0.01, '#3a2a10', { out: false }); kh.rotation.x = Math.PI / 2; kh.position.set(0, -0.01, 0.032); g.add(kh); return g; },
  // --- sarung penutup mata (pita kotak-kotak; pasang di depan mata)
  blindfold(c = '#2e5a9a') { const g = new THREE.Group(); const t = canvasTex(256, 64, (x, w, h) => { x.fillStyle = c; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < w; i += 32) x.fillRect(i, 0, 10, h); x.fillStyle = 'rgba(0,0,0,0.25)'; for (let j = 0; j < h; j += 32) x.fillRect(0, j, w, 10); });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.16, 40, 1, true), STYLE3D ? new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, side: THREE.DoubleSide }) : toon('#ffffff', { map: t })); m.castShadow = true; g.add(m); return g; },
  tire() { const g = new THREE.Group(); const t = mk(new THREE.TorusGeometry(0.28, 0.1, 16, 40), '#1c1c20', { out: 'm' }); t.rotation.x = Math.PI / 2; t.position.y = 0.1; g.add(t); return g; },
  // --- papan klasemen di kaki penyangga; covered=true → ditutup kain merah tua menjuntai
  standBoard(covered = true) { const g = new THREE.Group(); const W = 1.3, H = 1.6;
    for (const sx of [-1, 1]) { const l = box(0.05, 1.9, 0.05, '#6a4a2a'); l.position.set(sx * 0.55, 0.95, 0); l.rotation.z = sx * 0.06; g.add(l); }
    const t = canvasTex(400, 500, (x, w, h) => { x.fillStyle = '#16203a'; x.fillRect(0, 0, w, h); x.fillStyle = '#f2c230'; x.font = '900 40px Poppins'; x.textAlign = 'center'; x.fillText('KLASEMEN', w / 2, 52);
      for (let i = 0; i < 10; i++) { x.fillStyle = i === 0 ? '#c8102e' : i % 2 ? '#22305a' : '#1c2848'; x.fillRect(20, 76 + i * 40, w - 40, 36); x.fillStyle = '#fff'; x.font = '700 22px Poppins'; x.textAlign = 'left'; x.fillText(String(i + 1) + '.  ' + (i === 0 ? 'KING EMYU' : 'KLUB ' + 'ABCDEFGHIJ'[i]), 34, 102 + i * 40); } });
    const b = box(W, H, 0.04, '#fff', { mat: toon('#ffffff', { map: t }) }); b.position.set(0, 1.25, 0.04); g.add(b);
    if (covered) { const geo = new THREE.PlaneGeometry(W + 0.25, H + 0.45, 24, 24); const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); pos.setZ(i, 0.05 + Math.sin(x * 9 + y * 2) * 0.025 + (y < -H / 2 ? (-H / 2 - y) * 0.15 : 0)); }
      geo.computeVertexNormals(); const c = new THREE.Mesh(geo, STYLE3D ? new THREE.MeshStandardMaterial({ color: '#7a1420', roughness: 0.85, side: THREE.DoubleSide }) : toon('#7a1420')); c.castShadow = true; c.position.set(0, 1.2, 0.07); c.name = 'cloth'; g.add(c); }
    return g; },
  // --- TV layar datar: state 'on' (siaran bola beranimasi), 'off' (hitam mengilap), 'pecah' (kaca retak)
  tvSet(state = 'on', label = 'MU 0 - 2 LAWAN', w = 1.3, h = 0.76) { const g = new THREE.Group(); const dark = STYLE3D ? new THREE.MeshStandardMaterial({ color: '#141418', roughness: 0.35, metalness: 0.3 }) : toon('#141418');
    const bz = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.05, 3, 0.012), dark); bz.castShadow = true; bz.position.y = h / 2 + 0.12; g.add(bz);
    const neck = box(0.08, 0.12, 0.05, '#222228', { out: 0 }); neck.position.set(0, 0.07, -0.01); g.add(neck); const foot = box(0.46, 0.02, 0.22, '#222228', { out: 0.004 }); foot.position.y = 0.01; g.add(foot);
    const sw = w - 0.06, sh = h - 0.06;
    if (state === 'on') { const sc = P.screen(sw, sh, label); sc.position.set(0, h / 2 + 0.12, 0.027); sc.children[1].distance = 3; g.add(sc); g.userData.update = (lt, T) => sc.userData.update(lt, T); }
    else { const t = canvasTex(512, 300, (x, W2, H2) => { const gr = x.createLinearGradient(0, 0, W2, H2); gr.addColorStop(0, '#20242c'); gr.addColorStop(1, '#07080a'); x.fillStyle = gr; x.fillRect(0, 0, W2, H2);
        if (state === 'pecah') { const r = rnd(31); const cx = W2 * (0.35 + r() * 0.3), cy = H2 * (0.35 + r() * 0.3); x.strokeStyle = 'rgba(235,240,255,0.9)'; x.lineCap = 'round';
          for (let i = 0; i < 16; i++) { let a = i / 16 * 6.283 + r() * 0.3, px = cx, py = cy; x.lineWidth = 2.5; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 7; k++) { a += (r() - 0.5) * 0.5; px += Math.cos(a) * (25 + r() * 30); py += Math.sin(a) * (25 + r() * 30); x.lineTo(px, py); } x.stroke(); }
          for (let ring = 1; ring < 4; ring++) { x.lineWidth = 1.5; x.beginPath(); for (let i = 0; i <= 16; i++) { const a = i / 16 * 6.283, rr = ring * 38 + r() * 14; const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
          x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cy, 10, 0, 7); x.fill(); } else { x.fillStyle = 'rgba(255,255,255,0.08)'; x.beginPath(); x.moveTo(40, 0); x.lineTo(200, 0); x.lineTo(80, H2); x.lineTo(-80, H2); x.fill(); } });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), STYLE3D ? new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.15, clearcoat: 1 }) : toon('#ffffff', { map: t })); m.position.set(0, h / 2 + 0.12, 0.027); g.add(m); }
    return g; },
  tvPile(n = 12, seed = 9) { const g = new THREE.Group(); const r = rnd(seed); // gundukan TV rusak: tumpuk rebah + beberapa bersandar
    for (let i = 0; i < n; i++) { const t = P.tvSet(i % 3 ? 'pecah' : 'off'); const lay = Math.floor(i / 4), k = i % 4; const ang = k / 4 * 6.283 + lay * 0.8 + r() * 0.4, rad = Math.max(0, 1.1 - lay * 0.4) * (0.7 + r() * 0.3);
      t.position.set(Math.cos(ang) * rad, lay * 0.22, Math.sin(ang) * rad * 0.7); t.rotation.order = 'YXZ'; t.rotation.set(-(0.9 + r() * 0.6) + lay * 0.1, ang + Math.PI / 2 + (r() - 0.5), (r() - 0.5) * 0.4); t.scale.setScalar(0.85); g.add(t); } return g; },
  tvBox(w = 1.45, h = 0.95, d = 0.22) { const g = new THREE.Group(); const t = canvasTex(512, 340, (x, W2, H2) => { x.fillStyle = '#c99a5a'; x.fillRect(0, 0, W2, H2); x.fillStyle = '#1a1a22'; x.fillRect(W2 * 0.18, H2 * 0.18, W2 * 0.64, H2 * 0.5); x.fillStyle = '#3a8ad8'; x.fillRect(W2 * 0.2, H2 * 0.21, W2 * 0.6, H2 * 0.44);
      x.fillStyle = '#1a1a22'; x.font = '900 64px Poppins'; x.textAlign = 'center'; x.fillText('TV', W2 / 2, H2 * 0.88); x.fillStyle = '#a87a40'; x.fillRect(W2 / 2 - 20, 0, 40, H2); });
    const b = box(w, h, d, '#fff', { mat: STYLE3D ? new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }) : toon('#ffffff', { map: t }) }); b.position.y = h / 2; g.add(b); return g; },
  remote() { const g = new THREE.Group(); const b = box(0.06, 0.025, 0.2, '#1a1a22', { out: 0.004 }); g.add(b); const pw = cyl(0.01, 0.01, 0.01, '#d0302a', { out: false }); pw.position.set(0, 0.015, 0.07); g.add(pw);
    for (let i = 0; i < 6; i++) { const k = box(0.012, 0.008, 0.012, '#9aa0aa', { out: false }); k.position.set((i % 2 - 0.5) * 0.024, 0.014, 0.02 - Math.floor(i / 2) * 0.03); g.add(k); } return g; },
  // --- tembok retak + lubang jebol (pasang menempel di permukaan tembok, menghadap +z)
  wallHole(r = 0.55, hole = true) { const g = new THREE.Group(); const t = canvasTex(512, 512, (x, W2, H2) => { x.clearRect(0, 0, W2, H2); const R = rnd(44), cx = W2 / 2, cy = H2 / 2;
      x.strokeStyle = 'rgba(70,55,45,0.95)'; x.lineCap = 'round'; for (let i = 0; i < 14; i++) { let a = i / 14 * 6.283 + R() * 0.4, px = cx, py = cy; x.lineWidth = 6; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 6; k++) { a += (R() - 0.5) * 0.7; px += Math.cos(a) * (22 + R() * 22); py += Math.sin(a) * (22 + R() * 22); x.lineWidth = Math.max(1.5, 6 - k); x.lineTo(px, py); } x.stroke(); }
      if (hole) { x.fillStyle = '#b08a6a'; x.beginPath(); for (let i = 0; i <= 20; i++) { const a = i / 20 * 6.283, rr = 120 + R() * 40; const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.fill();
        x.save(); x.clip(); x.fillStyle = '#8a3a24'; x.fillRect(0, 0, W2, H2); x.fillStyle = '#c8b8a0'; for (let row = 0; row < 16; row++) x.fillRect(0, row * 34, W2, 5); for (let row = 0; row < 16; row++) for (let col = 0; col < 8; col++) x.fillRect(col * 72 + (row % 2) * 36, row * 34, 5, 34); x.restore();
        x.fillStyle = '#0b0806'; x.beginPath(); for (let i = 0; i <= 20; i++) { const a = i / 20 * 6.283, rr = 70 + R() * 30; const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.fill(); } });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.6, r * 2.6), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); g.add(m);
    return g; },
  rubble(n = 12) { const g = new THREE.Group(); const rr = rnd(7); for (let i = 0; i < n; i++) { const c = box(0.06 + rr() * 0.1, 0.04 + rr() * 0.06, 0.05 + rr() * 0.08, i % 3 ? '#e8e0d0' : '#9a4a2c', { out: 0.004 }); c.position.set((rr() - 0.5) * 0.9, 0.03, rr() * 0.6); c.rotation.set(rr() * 3, rr() * 3, rr() * 3); g.add(c); } return g; },
  // --- mini proyektor sesuai foto pengguna: kotak hitam, kisi speaker kiri, lensa besar berpendar biru-ungu kanan, HP di atas
  miniProj(phone = true) { const g = new THREE.Group(); const dark = STYLE3D ? new THREE.MeshStandardMaterial({ color: '#17181c', roughness: 0.4, metalness: 0.25 }) : toon('#17181c');
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.22, 0.3, 4, 0.03), dark); body.castShadow = true; body.position.y = 0.125; g.add(body);
    const grillT = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#141519'; x.fillRect(0, 0, w, h); x.fillStyle = '#050507'; for (let yy = 8; yy < h - 4; yy += 9) for (let xx = 8 + ((yy / 9) % 2) * 4; xx < w - 4; xx += 9) { x.beginPath(); x.arc(xx, yy, 2.6, 0, 7); x.fill(); } x.strokeStyle = '#2a2c34'; x.lineWidth = 4; x.beginPath(); x.roundRect(60, 46, 136, 36, 18); x.stroke(); });
    const grill = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.16), STYLE3D ? new THREE.MeshStandardMaterial({ map: grillT, roughness: 0.7 }) : toon('#ffffff', { map: grillT })); grill.position.set(-0.07, 0.125, 0.151); g.add(grill);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.03, 40), dark); ring.rotation.x = Math.PI / 2; ring.position.set(0.13, 0.125, 0.16); g.add(ring);
    const glow = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.008, 10, 40), new THREE.MeshBasicMaterial({ color: '#8a5cff' })); glow.position.set(0.13, 0.125, 0.176); g.add(glow);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.052, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#1a3aa0', roughness: 0.05, metalness: 0.3, clearcoat: 1, emissive: '#3a70ff', emissiveIntensity: 0.9 })); lens.rotation.x = Math.PI / 2; lens.position.set(0.13, 0.125, 0.172); g.add(lens);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const f = cyl(0.02, 0.02, 0.015, '#0a0a0c', { out: false }); f.position.set(sx * 0.18, 0.008, sz * 0.11); g.add(f); }
    if (phone) { const ph = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.008, 0.08, 2, 0.003), dark); ph.position.set(0.0, 0.24, -0.04); ph.rotation.x = -0.25; g.add(ph);
      const st = canvasTex(256, 128, (x, w, h) => { const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#6ab0f0'); gr.addColorStop(0.55, '#e8f4ff'); gr.addColorStop(0.6, '#2f7a3a'); gr.addColorStop(1, '#1f5a8a'); x.fillStyle = gr; x.fillRect(0, 0, w, h); x.fillStyle = '#f4f8ff'; x.beginPath(); x.moveTo(60, 72); x.lineTo(128, 18); x.lineTo(196, 72); x.fill(); });
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.158, 0.07), new THREE.MeshBasicMaterial({ map: st, toneMapped: false })); scr.rotation.x = -Math.PI / 2; ph.add(scr); scr.position.y = 0.0045; }
    return g; },
  trophy(c = '#f2c230', s = 1) { const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: c, metalness: 0.85, roughness: 0.25, emissive: c, emissiveIntensity: 0.12 });
    const base = box(0.2 * s, 0.1 * s, 0.2 * s, '#2a1a10'); base.position.y = 0.05 * s; g.add(base);
    const stem = mk(new THREE.CylinderGeometry(0.03 * s, 0.05 * s, 0.14 * s, 16), null, { mat: m, out: 's' }); stem.position.y = 0.17 * s; g.add(stem);
    const cup = mk(new THREE.CylinderGeometry(0.13 * s, 0.05 * s, 0.22 * s, 24), null, { mat: m, out: 's' }); cup.position.y = 0.35 * s; g.add(cup);
    for (const sx of [-1, 1]) { const h = mk(new THREE.TorusGeometry(0.06 * s, 0.014 * s, 8, 20), null, { mat: m, out: false }); h.position.set(sx * 0.14 * s, 0.36 * s, 0); g.add(h); } return g; },
  trophyCase(n = 22) { const g = new THREE.Group(); const fr = box(2.2, 2.4, 0.5, '#5a3218'); fr.position.y = 1.2; g.add(fr); const inn = box(2.0, 2.2, 0.02, '#2a1608', { out: 0 }); inn.position.set(0, 1.2, 0.24); g.add(inn);
    for (const y of [0.55, 1.15, 1.75]) { const sh = box(2.0, 0.05, 0.42, '#7a4a24', { out: 0.004 }); sh.position.set(0, y, 0.05); g.add(sh); }
    const r = rnd(5); for (let i = 0; i < n; i++) { const t = P.trophy(i % 7 ? '#f2c230' : '#d8d8e0', 0.9 + r() * 0.5); const row = i % 3; t.position.set(-0.85 + Math.floor(i / 3) * 0.27 + r() * 0.05, [0.58, 1.18, 1.78][row], 0.08 + r() * 0.1); t.rotation.y = r(); g.add(t); } return g; },
  gavel() { const g = new THREE.Group(); const hd = cyl(0.07, 0.07, 0.26, '#6a3a1c', { out: 's' }); hd.rotation.z = Math.PI / 2; hd.position.y = 0.3; g.add(hd); const hd2 = cyl(0.075, 0.075, 0.03, '#f2c230', { out: false }); hd2.rotation.z = Math.PI / 2; hd2.position.set(0.09, 0.3, 0); g.add(hd2);
    const hl = cyl(0.02, 0.022, 0.32, '#8a5a30', { out: 's' }); hl.position.set(0, 0.14, 0); g.add(hl); return g; },
  sound() { const g = new THREE.Group(); const b = cyl(0.16, 0.18, 0.06, '#6a3a1c', { out: 's' }); b.position.y = 0.03; g.add(b); return g; },
  deskPhone(c = '#1a1a22') { const g = new THREE.Group(); const b = box(0.24, 0.07, 0.2, c, { out: 0.006 }); b.position.y = 0.035; g.add(b); const hs = box(0.26, 0.05, 0.07, c, { out: 0.006 }); hs.position.set(0, 0.1, -0.04); hs.name = 'handset'; g.add(hs);
    const led = box(0.03, 0.01, 0.03, '#ff3a2a', { out: 0, mat: new THREE.MeshBasicMaterial({ color: '#ff3a2a', toneMapped: false }) }); led.position.set(0.08, 0.075, 0.06); g.add(led); return g; },
  adBoard(txt = 'SPONSOR', c = '#1b5fd0') { const g = new THREE.Group(); const t = canvasTex(512, 128, (x, w, h) => { x.fillStyle = c; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = '900 72px Poppins'; x.textAlign = 'center'; x.fillText(txt, w / 2, 92); });
    const b = box(3.0, 0.75, 0.08, '#fff', { mat: toon('#ffffff', { map: t, roughness: 0.4 }) }); b.position.y = 0.45; g.add(b); for (const sx of [-1, 1]) { const l = box(0.06, 0.4, 0.06, '#444', { out: 0.003 }); l.position.set(sx * 1.3, 0.1, -0.04); g.add(l); } return g; },
  scarf(c = '#c8102e') { const g = new THREE.Group(); const s1 = box(1.1, 0.16, 0.02, c, { out: 0.004 }); g.add(s1); for (let i = -2; i <= 2; i++) { const st = box(0.08, 0.16, 0.022, '#fff', { out: 0 }); st.position.x = i * 0.22; g.add(st); } return g; },
});
function buildRuangGanti() { // ruang ganti: lantai keramik, loker, bangku panjang, papan taktik di dinding belakang
  const g = new THREE.Group(); g.name = 'ruangGanti';
  const ft = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#c9ccd2'; x.fillRect(0, 0, w, h); x.strokeStyle = '#9aa0a8'; x.lineWidth = 4; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 128, 0); x.lineTo(i * 128, h); x.stroke(); x.beginPath(); x.moveTo(0, i * 128); x.lineTo(w, i * 128); x.stroke(); } }, { repeat: [5, 5] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), toon('#ffffff', { map: ft, roughness: 0.35 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wt = paintTex('#dfe7ee', '#2a3a5a'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(2.5, 1);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), toon('#ffffff', { map: wt })); back.position.set(0, 2.5, -3); back.receiveShadow = true; g.add(back);
  for (const sx of [-1, 1]) { const sw = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), toon('#ffffff', { map: wt })); sw.position.set(sx * 4.6, 2.5, 2); sw.rotation.y = -sx * Math.PI / 2; g.add(sw);
    for (let i = 0; i < 5; i++) { const lk = box(0.55, 2.2, 0.9, '#3a5a8a'); lk.position.set(sx * 4.25, 1.1, -2 + i * 1.0); g.add(lk); const hd = box(0.04, 0.3, 0.06, '#d8d8d8', { out: 0.004 }); hd.position.set(sx * 3.96, 1.2, -2 + i * 1.0 + 0.25); g.add(hd);
      const jr = box(0.05, 0.7, 0.6, i % 2 ? '#c8102e' : '#ffffff', { out: 0.006 }); jr.position.set(sx * 3.95, 1.6, -2 + i * 1.0); g.add(jr); } }
  for (const sx of [-1, 1]) { const bn = box(0.45, 0.42, 5, '#a8784a'); bn.position.set(sx * 3.3, 0.21, 0); g.add(bn); }
  const bn2 = box(4.2, 0.42, 0.45, '#a8784a'); bn2.position.set(0, 0.21, -2.3); g.add(bn2);
  const lt = box(3.2, 0.06, 0.6, '#fff8e8', { out: 0.004 }); lt.position.set(0, 4.9, 0); g.add(lt);
  g.userData = { interior: true, lampPos: [0, 4.2, 0.5], lampAlways: 0.55, sun: [3, 6, 5], sunTarget: [0, 0.5, -1], sunI: 2.0, hemi: 1.1, amb: 0.85, lamp: 0, bg: '#1a2030' };
  return g;
}
Object.assign(P, {
  ball() { const g = new THREE.Group(); const t = canvasTex(512, 256, (x, w, h) => { x.fillStyle = '#fbfbf8'; x.fillRect(0, 0, w, h); x.fillStyle = '#1a1a22'; const r = rnd(4);
      for (let i = 0; i < 12; i++) { const cx = (i % 6) * w / 6 + (i < 6 ? 0 : w / 12), cy = i < 6 ? h * 0.3 : h * 0.72; x.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283 - 1.57; x.lineTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 22); } x.closePath(); x.fill(); }
      x.fillRect(0, 0, w, 10); x.fillRect(0, h - 10, w, 10); });
    const b = mk(new THREE.SphereGeometry(0.17, 32, 20), null, { mat: new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 }), out: 's' }); b.name = 'spinner'; b.position.y = 0.17; g.add(b); return g; },
  tactics(mess = 0) { // papan taktik: lapangan + X/O; mess=1 → penuh coretan kacau
    const t = canvasTex(768, 512, (x, w, h) => { x.fillStyle = '#f6f6f2'; x.fillRect(0, 0, w, h); x.strokeStyle = '#3a8a3a'; x.lineWidth = 5; x.strokeRect(40, 40, w - 80, h - 80); x.beginPath(); x.moveTo(w / 2, 40); x.lineTo(w / 2, h - 40); x.stroke(); x.beginPath(); x.arc(w / 2, h / 2, 60, 0, 7); x.stroke();
      x.font = '800 44px Poppins'; x.textAlign = 'center'; const r = rnd(9);
      for (let i = 0; i < 7; i++) { x.fillStyle = '#c8102e'; x.fillText('X', 120 + r() * 230, 90 + r() * 330); x.fillStyle = '#1b3f94'; x.fillText('O', 420 + r() * 230, 90 + r() * 330); }
      if (mess) { for (let i = 0; i < 46; i++) { x.strokeStyle = ['#c8102e', '#1a1a1a', '#1b3f94'][i % 3]; x.lineWidth = 4 + r() * 5; x.beginPath(); x.moveTo(r() * w, r() * h); for (let k = 0; k < 4; k++) x.quadraticCurveTo(r() * w, r() * h, r() * w, r() * h); x.stroke(); }
        x.fillStyle = '#c8102e'; x.font = '900 72px Poppins'; x.save(); x.translate(w / 2, h / 2); x.rotate(-0.18); x.fillText('???', 0, 20); x.restore(); } });
    const g = new THREE.Group(); const b = box(2.6, 1.7, 0.06, '#fff', { mat: toon('#ffffff', { map: t, roughness: 0.3 }) }); g.add(b); const fr = box(2.72, 1.82, 0.04, '#9aa0a8', { out: 0.004 }); fr.position.z = -0.03; g.add(fr); return g; },
  portal(r = 2.2) { const g = new THREE.Group();   // portal waktu: cincin bercahaya + pusaran
    const ringM = new THREE.MeshStandardMaterial({ color: '#7ae8ff', emissive: '#3ad0ff', emissiveIntensity: 2.4 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.14, 20, 96), ringM); g.add(ring);
    const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
    const gr = x.createRadialGradient(256, 256, 10, 256, 256, 256); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, '#bff4ff'); gr.addColorStop(0.6, '#3a7aff'); gr.addColorStop(1, '#1a1060'); x.fillStyle = gr; x.fillRect(0, 0, 512, 512);
    x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 10; for (let i = 0; i < 5; i++) { x.beginPath(); for (let k = 0; k < 120; k++) { const a = k / 120 * Math.PI * 3 + i * 1.256, rr2 = k * 2.1; const px = 256 + Math.cos(a) * rr2, py = 256 + Math.sin(a) * rr2; k ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.97, 64), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.92, side: THREE.DoubleSide, toneMapped: false })); disc.name = 'spinner'; g.add(disc);
    const pl = new THREE.PointLight('#7ad8ff', 6, 9); pl.position.z = 0.6; g.add(pl); return g; },
  ringLight() { const g = new THREE.Group(); const st = cyl(0.018, 0.022, 1.6, '#222', { out: 's' }); st.position.y = 0.8; g.add(st);
    for (const a of [0, 2.1, 4.2]) { const l = cyl(0.012, 0.012, 0.5, '#222', { out: false }); l.position.set(Math.cos(a) * 0.18, 0.18, Math.sin(a) * 0.18); l.rotation.set(Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8); g.add(l); }
    const rg = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 12, 48), new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#fff4e0', emissiveIntensity: 2.2 })); rg.position.y = 1.72; g.add(rg);
    const ph = P.phone(); ph.rotation.x = Math.PI / 2; ph.position.y = 1.72; g.add(ph); return g; },
  tablet(dead = false) { const g = new THREE.Group(); const b = box(0.34, 0.016, 0.25, '#202430', { out: 0.006 }); g.add(b);
    const c = document.createElement('canvas'); c.width = 256; c.height = 190; const x = c.getContext('2d');
    if (dead) { x.fillStyle = '#050508'; x.fillRect(0, 0, 256, 190); x.strokeStyle = '#e03a2a'; x.lineWidth = 8; x.strokeRect(78, 70, 90, 46); x.fillStyle = '#e03a2a'; x.fillRect(168, 84, 10, 18); x.fillRect(86, 78, 10, 30); }
    else { x.fillStyle = '#0d1a2e'; x.fillRect(0, 0, 256, 190); x.strokeStyle = '#3ae07a'; x.lineWidth = 6; x.beginPath(); [[10, 160], [60, 120], [110, 135], [160, 70], [246, 30]].forEach(([a, b2], i) => i ? x.lineTo(a, b2) : x.moveTo(a, b2)); x.stroke();
      x.fillStyle = '#f2c230'; for (let i = 0; i < 5; i++) x.fillRect(20 + i * 46, 175 - (i * 23 + 20), 28, i * 23 + 20); x.fillStyle = '#fff'; x.font = '700 26px Poppins'; x.fillText('xG 4.2', 14, 34); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.22), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); sc.rotation.x = -Math.PI / 2; sc.position.y = 0.009; g.add(sc); return g; },
  whistle() { const g = new THREE.Group(); const b = cyl(0.04, 0.04, 0.1, '#d8d8de', { out: 's' }); b.rotation.z = Math.PI / 2; g.add(b); return g; },
});
const TEAMS_DEF = [{ short: 'MU', long: 'MAN UTD', c: ['#c8102e'] }, { short: 'BAR', long: 'BARCELONA', c: ['#1b3f94', '#a50044'], split: true }];
// skor yang berubah di tengah shot: s.scoreAt = [[t, a, b], ...] (waktu lokal) → menimpa s.score & s.bug.s
function scoreNow(s, lt) { let sc = s.score; if (s.scoreAt) for (const [t, a, b] of s.scoreAt) if (lt >= t) sc = [a, b]; return sc; }
function setScore(s, lt = 0) { const st = sets.stadion; const sc = scoreNow(s, lt); if (!st || !sc) return; const k = sc.join('-') + (s.teams ? s.teams[0].long : ''); if (st.userData._sc === k) return; st.userData._sc = k; st.userData.drawScore(sc, s.teams); }
// papan skor siaran TV di pojok kiri atas (digambar ke frame 2D)
function drawBug(b, tm, sc) { tm = tm || TEAMS_DEF; sc = sc || b.s; const x0 = 44, y0 = 70; ox.save(); ox.globalAlpha = 0.96;
  ox.font = '800 36px Poppins'; ox.textBaseline = 'middle'; ox.textAlign = 'left';
  const wL = Math.max(64, ox.measureText(tm[0].short).width), wR = Math.max(64, ox.measureText(tm[1].short).width);
  const xS = x0 + 34 + wL + 70, xR = xS + 70, xT = xR + 18 + wR + 14, W = xT - x0 + 100;
  ox.fillStyle = '#101018'; rr(ox, x0, y0, W, 72, 14); ox.fill();
  const bar = (x, cs) => cs.forEach((c, i) => { ox.fillStyle = c; ox.fillRect(x + i * 12 / cs.length, y0 + 12, 12 / cs.length, 48); });
  bar(x0 + 12, tm[0].c); bar(xR - 2, tm[1].c);
  ox.fillStyle = '#fff'; ox.fillText(tm[0].short, x0 + 34, y0 + 37); ox.fillText(tm[1].short, xR + 18, y0 + 37);
  ox.fillStyle = '#ffd23a'; ox.textAlign = 'center'; ox.fillText(`${sc[0]} - ${sc[1]}`, xS, y0 + 37);
  ox.fillStyle = '#2a2a36'; rr(ox, xT, y0 + 12, 88, 48, 8); ox.fill(); ox.fillStyle = '#fff'; ox.font = '700 30px Poppins'; ox.fillText(b.t || '', xT + 44, y0 + 37); ox.restore(); }
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
// path keyframe: [[t, x, z] ...] (aktor) atau [[t, x, y, z, lengkung] ...] (prop) → posisi linear + lengkung parabola per segmen
function pathAt(path, lt, dim) {
  if (lt <= path[0][0]) return [path[0].slice(1, 1 + dim), [0, 0, 0]];
  for (let i = 0; i < path.length - 1; i++) { const a = path[i], b = path[i + 1]; if (lt < b[0]) { const k = (lt - a[0]) / (b[0] - a[0]); const p = []; for (let d = 1; d <= dim; d++) p.push(a[d] + (b[d] - a[d]) * k);
    if (dim === 3 && b[4]) p[1] += 4 * b[4] * k * (1 - k); const v = []; for (let d = 1; d <= dim; d++) v.push((b[d] - a[d]) / (b[0] - a[0])); return [p, v]; } }
  const l = path[path.length - 1]; return [l.slice(1, 1 + dim), [0, 0, 0]];
}

// ---------------------------------------------------------------- timeline
let STORY = null; let curSet = null; let CUR_T = 0; const IMG = {};
const ease = { io: (t) => 0.5 - 0.5 * Math.cos(Math.PI * t), o: (t) => 1 - Math.pow(1 - t, 3), i: (t) => t * t * t, l: (t) => t };
const lerp3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

function setGate(s) {   // gerbang tembok: s.gate = 'open' | 'closed' (default)
  const t = sets.tembok; if (!t) return; const open = s.gate === 'open';
  const c = t.getObjectByName('gateClosed'), o = t.getObjectByName('gateOpen'); if (c) c.visible = !open; if (o) o.visible = open;
}
function useSet(name) {
  if (curSet === name) return; curSet = name;
  for (const k in sets) sets[k].visible = k === name;
  const u = sets[name].userData;
  sun.position.set(...u.sun); sun.target.position.set(...u.sunTarget); sun.intensity = u.sunI;
  hemi.intensity = u.hemi; fill.intensity = u.amb; scene.background = new THREE.Color(u.bg);
  if (u.sunColor) sun.color.set(u.sunColor); else sun.color.set(0xffeedb);
  const sc = sun.shadow.camera, sz = u.shadow || 9; sc.left = -sz; sc.right = sz; sc.top = sz; sc.bottom = -sz; sc.far = u.shadow ? 80 : 40; sc.updateProjectionMatrix();
}

function applyActor(ch, a, lt, dur) {
  const r = ch.root; r.visible = a.show !== false;
  let pos = a.pos || [0, 0, 0];
  let walking = false;
  if (a.to) { const k = Math.min(1, Math.max(0, (lt - (a.toStart || 0)) / (a.toDur || dur))); walking = k > 0 && k < 1; pos = lerp3(a.pos, a.to, a.toEase ? ease[a.toEase](k) : k); }
  let pathRot = null;
  if (a.path) { const [pp, v] = pathAt(a.path, lt, 2); pos = [pp[0], 0, pp[1]]; if (Math.hypot(v[0], v[1]) > 0.05) { walking = !a.anim; if (a.face === 'path') pathRot = Math.atan2(v[0], v[1]); } }
  r.position.set(...pos); r.rotation.y = pathRot ?? (a.rot || 0) * Math.PI / 180;
  // ekspresi (bisa berubah di tengah shot: exprAt: [[t,'expr'],...])
  let e = a.expr || ch.spec.expr || 'neutral'; if (a.exprAt) for (const [tt, ee] of a.exprAt) if (lt >= tt) e = ee;
  // kedip otomatis untuk mata titik
  if ((e === 'neutral' || e === 'smile') && !a.noBlink) { const bt = (lt + (ch.id.length * 0.37)) % 3.1; if (bt > 2.95) e = e === 'neutral' ? 'blink' : 'content'; }
  ch.setExpr(e);
  // animasi
  const t = lt + ch.id.length;
  const rig = ch.rig; rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); ch.head.rotation.set(0, 0, 0);
  const breath = Math.sin(t * 2.4) * 0.012; rig.scale.set(ch.spec.scale || 1, (ch.spec.scale || 1) * (1 + breath), ch.spec.scale || 1);
  ch.legs.forEach(l => l.rotation.set(0, 0, 0)); ch.arms.forEach((s, i) => s.rotation.set(0, 0, (i ? 1 : -1) * 0.18));
  const anim = a.anim || 'idle';
  if (walking || anim === 'walk') { const p = t * 9; ch.legs[0].rotation.x = Math.sin(p) * 0.5; ch.legs[1].rotation.x = -Math.sin(p) * 0.5; rig.position.y = Math.abs(Math.sin(p)) * 0.04; ch.arms[0].rotation.x = -Math.sin(p) * 0.4; ch.arms[1].rotation.x = Math.sin(p) * 0.4; }
  if (anim === 'nod') ch.head.rotation.x = Math.max(0, Math.sin(lt * 7)) * 0.18;
  if (anim === 'shake') ch.head.rotation.y = Math.sin(lt * 12) * 0.2;
  if (anim === 'laugh') { rig.position.y = Math.abs(Math.sin(lt * 14)) * 0.03; ch.head.rotation.z = Math.sin(lt * 7) * 0.06; }
  if (anim === 'jump') { rig.position.y = Math.max(0, Math.sin(Math.min(lt, 0.5) * Math.PI / 0.5)) * 0.3; }
  if (anim === 'tremble') { rig.position.x = Math.sin(lt * 60) * 0.008; }
  if (anim === 'lean') rig.rotation.x = 0.12;
  if (anim === 'pushup') { const k = Math.max(0, Math.sin(lt * 6)); rig.rotation.x = 1.3; rig.position.set(0, 0.42 + k * 0.12, -0.6); ch.arms.forEach(a2 => { a2.rotation.x = -1.3; }); }
  if (anim === 'run') { const p2 = lt * 14; ch.legs[0].rotation.x = Math.sin(p2) * 0.9; ch.legs[1].rotation.x = -Math.sin(p2) * 0.9; rig.position.y = Math.abs(Math.sin(p2)) * 0.08; ch.arms[0].rotation.x = -Math.sin(p2) * 0.8; ch.arms[1].rotation.x = Math.sin(p2) * 0.8; rig.rotation.x = 0.12; }
  if (anim === 'jog') { const p2 = t * 9; ch.legs[0].rotation.x = Math.sin(p2) * 0.55; ch.legs[1].rotation.x = -Math.sin(p2) * 0.55; rig.position.y = Math.abs(Math.sin(p2)) * 0.035; ch.arms[1].rotation.x = Math.sin(p2) * 0.4; }
  if (anim === 'lie') { rig.rotation.x = -1.5; rig.position.set(0, 0.32, -0.9); ch.arms.forEach((a2, i) => a2.rotation.z = (i ? 1 : -1) * 1.3); ch.legs.forEach((l, i) => l.rotation.z = (i ? 1 : -1) * 0.25); ch.head.rotation.x = 0.25; }
  if (anim === 'celebrate') { rig.position.y = Math.max(0, Math.sin(lt * 9)) * 0.22; ch.arms.forEach((a2, i) => a2.rotation.z = (i ? 1 : -1) * (2.6 + Math.sin(lt * 9) * 0.2)); }
  if (anim === 'clap') { ch.arms.forEach((a2, i) => { a2.rotation.x = -1.2; a2.rotation.z = (i ? -1 : 1) * (0.35 + Math.abs(Math.sin(lt * 10)) * 0.2); }); }
  if (anim === 'point') { ch.arms[1].rotation.set(-1.5, 0, 0.2); }
  if (anim === 'throw') { const k = Math.min(1, lt / 0.28), k2 = Math.max(0, Math.min(1, (lt - 0.28) / 0.14)); ch.arms[1].rotation.set(-2.9 * k + 1.8 * k2, 0, 0.15); rig.rotation.x = -0.08 * k + 0.22 * k2; }
  if (anim === 'punch') { const k = ease.o(Math.max(0, Math.min(1, (lt - 0.15) / 0.12))); ch.arms[1].rotation.set(-0.6 - 1.0 * k, 0, 0.1); ch.arms[0].rotation.set(-0.9, 0, 0.3); rig.rotation.x = 0.04 + 0.16 * k; rig.position.z = 0.12 * k; }
  if (anim === 'fist') { ch.arms.forEach((a2, i) => a2.rotation.set(-0.9 - Math.abs(Math.sin(lt * 30)) * 0.05, 0, (i ? -1 : 1) * 0.35)); rig.position.x = Math.sin(lt * 50) * 0.01; }
  if (anim === 'salto') { const k = Math.max(0, Math.min(1, lt / 0.7)); const th = -k * Math.PI * 2; rig.rotation.x = th; rig.position.y = Math.sin(k * Math.PI) * 1.0 + 0.95 * (1 - Math.cos(th)); ch.legs[0].rotation.x = -1.2 * Math.sin(k * Math.PI); ch.legs[1].rotation.x = 0.9 * Math.sin(k * Math.PI * 2); ch.arms.forEach((a2, i) => a2.rotation.z = (i ? 1 : -1) * 1.2); }
  if (anim === 'kneel') { rig.position.y = -0.42; ch.legs.forEach(l => l.rotation.x = 1.35); rig.rotation.x = 0.28; ch.head.rotation.x = 0.35; ch.arms.forEach(a2 => a2.rotation.x = -0.25); }
  if (anim === 'slam') { const k = Math.max(0, Math.sin(Math.min(lt, 0.9) * Math.PI / 0.45)); ch.arms.forEach(a2 => a2.rotation.x = -0.6 - k * 1.6); rig.rotation.x = 0.1 + (1 - k) * 0.1; }
  if (a.kickAt != null) { const d = lt - a.kickAt, L = ch.legs[1];   // tendangan kaki kanan: ayun belakang → tendang depan
    if (d > -0.28 && d <= 0) L.rotation.x = 0.8 * ease.io((d + 0.28) / 0.28); else if (d > 0 && d < 0.14) L.rotation.x = 0.8 - 2.2 * ease.o(d / 0.14); else if (d >= 0.14 && d < 0.6) L.rotation.x = -1.4 * (1 - ease.io((d - 0.14) / 0.46));
    if (d > -0.28 && d < 0.6) { ch.arms[0].rotation.z = -0.8; ch.arms[1].rotation.z = 0.5; rig.rotation.x = -0.08; } }
  if (a.headAt != null) { const d = lt - a.headAt; if (d > -0.35 && d < 0.35) { const k = 1 - Math.abs(d) / 0.35; rig.position.y += 0.55 * k; ch.head.rotation.x = d > 0 ? 0.5 * Math.sin(Math.min(1, d / 0.15) * Math.PI) : 0; ch.arms.forEach((a2, i) => a2.rotation.z = (i ? 1 : -1) * 0.9 * k); } }
  if (a.diveAt != null && lt > a.diveAt) { const k = ease.o(Math.min(1, (lt - a.diveAt) / 0.4)), dr = a.diveDir || 1; rig.rotation.z = -dr * 1.4 * k; rig.position.x = dr * 1.1 * k; rig.position.y = 0.5 * Math.sin(Math.PI * Math.min(1, k * 1.2)) + 0.25 * k; ch.arms.forEach(a2 => a2.rotation.z = dr * 2.8 * k); }
  if (a.flipAt != null && lt > a.flipAt) { const d = lt - a.flipAt, k = Math.min(1, d / 0.55), k2 = d > 0.55 ? ease.o(Math.min(1, (d - 0.55) / 0.3)) : 0;   // tendangan salto: berputar di pinggul
    const th = -2.7 * ease.o(k) + 1.2 * k2, hipY = 1.0 + 0.9 * Math.sin(Math.PI * k) - 0.75 * k2, H = 1.0;
    rig.rotation.x = th; rig.position.y = hipY - H * Math.cos(th); rig.position.z = -H * Math.sin(th);
    ch.legs[0].rotation.x = -1.2 * Math.sin(Math.PI * k); ch.arms.forEach((a2, i) => a2.rotation.z = (i ? 1 : -1) * 1.6); }
  if (a.slipAt != null && lt > a.slipAt) { const k = ease.o(Math.min(1, (lt - a.slipAt) / 0.35)); rig.rotation.x = -1.45 * k; rig.position.y = 0.3 * k; rig.position.z = -0.7 * k; ch.legs.forEach(l => l.rotation.x = -0.9 * k); ch.arms.forEach((a2, i) => a2.rotation.z = (i ? 1 : -1) * 2.2 * k); }
  if (anim === 'sit') { ch.legs.forEach(l => l.rotation.x = -1.45); ch.arms.forEach(a2 => a2.rotation.x = -0.5); }
  if (anim === 'turn') r.rotation.y = ((a.rot || 0) + ((a.rot2 ?? 0) - (a.rot || 0)) * ease.io(Math.min(1, lt / 0.5))) * Math.PI / 180;
  if (a.headTilt) ch.head.rotation.z = a.headTilt;
  if (a.headTurn) ch.head.rotation.y = a.headTurn;
  // lengan: armR / armL = [x,z] radian; "give" = mengulurkan tangan ke depan
  if (a.armR) ch.arms[1].rotation.set(a.armR[0], 0, a.armR[1]);
  if (a.armL) ch.arms[0].rotation.set(a.armL[0], 0, a.armL[1]);
  if (a.belly) { ch.arms[0].rotation.set(-0.95, 0, 0.62); if (a.belly === 2) ch.arms[1].rotation.set(-0.95, 0, -0.62); }
  if (a.give) { const k = ease.o(Math.min(1, lt / 0.4)); ch.arms[1].rotation.x = -1.3 * k; }
  if (a.wave) { ch.arms[1].rotation.z = 2.4 + Math.sin(lt * 10) * 0.35; }
}

function applyProp(o, s, lt, dur) {
  o.visible = s.show !== false;
  let pos = s.pos || [0, 0, 0];
  if (s.to) { const k = Math.min(1, Math.max(0, (lt - (s.toStart || 0)) / (s.toDur || dur))); pos = lerp3(s.pos, s.to, ease[s.toEase || 'io'](k)); }
  let vel = null; if (s.path) { const [pp, v] = pathAt(s.path, lt, 3); pos = pp; vel = v; }
  o.position.set(...pos);
  if (o.userData.update) o.userData.update(lt, CUR_T);
  o.rotation.set(...(s.rot || [0, 0, 0]).map(d => d * Math.PI / 180));
  if (s.spin) o.rotation.y += lt * s.spin;
  const spn = o.getObjectByName('spinner'); if (spn && s.path) { // bola menggelinding: putar sesuai jarak tempuh
    let dist = 0, ax = 0, az = 1; for (let i = 0; i < s.path.length - 1; i++) { const a = s.path[i], b = s.path[i + 1]; const k = Math.max(0, Math.min(1, (lt - a[0]) / (b[0] - a[0]))); dist += Math.hypot(b[1] - a[1], b[3] - a[3]) * k; if (lt >= a[0]) { ax = b[1] - a[1]; az = b[3] - a[3]; } }
    const L = Math.hypot(ax, az) || 1; spn.rotation.set(0, 0, 0); spn.rotateOnWorldAxis(new THREE.Vector3(az / L, 0, -ax / L), dist / 0.17); }
  else if (spn && s.swirl) spn.rotation.z = -CUR_T * s.swirl;   // pusaran portal
  if (s.osc) o.position.y += Math.sin(lt * (s.osc[1] || 6)) * s.osc[0];          // gerak naik-turun (mis. roller cat)
  const sc = s.scale ?? 1; if (s.grow) { const k = ease.o(Math.min(1, lt / s.grow)); o.scale.setScalar(sc * Math.max(0.001, k)); } else o.scale.setScalar(sc);
  if (s.growY) o.scale.y *= Math.max(0.001, Math.min(1, (lt - (s.growStart || 0)) / s.growY));   // sapuan cat tumbuh ke atas
}

function shotAt(T) { let acc = 0, i = 0; for (const s of STORY.shots) { if (T < acc + s.dur) return [s, T - acc, i]; acc += s.dur; i++; } const l = STORY.shots[STORY.shots.length - 1]; return [l, l.dur, i - 1]; }
function capAt(T) { for (const c of STORY.captions) if (T >= c.s && T < c.e) return c; return null; }

window.renderAt = function (T) {
  const [s, lt, si] = shotAt(T); CUR_T = T;
  useSet(s.set);
  // aktor
  for (const id in chars) { const a = s.actors?.[id]; if (!a) { chars[id].root.visible = false; continue; } applyActor(chars[id], a, lt, s.dur); }
  for (const id in props) { const p = s.props?.[id]; if (!p) { props[id].visible = false; continue; } applyProp(props[id], p, lt, s.dur); }
  // kamera: dolly pelan p→p2, target t→t2 (gaya referensi: push-in lambat terus-menerus)
  const c = s.cam; const k = ease[c.ease || 'l'](Math.min(1, lt / s.dur));
  const p = c.p2 ? lerp3(c.p, c.p2, k) : c.p; const tg = c.t2 ? lerp3(c.t, c.t2, k) : c.t;
  const shake = c.shake ? Math.sin(lt * 40) * c.shake * Math.max(0, 1 - lt / 0.35) : 0;
  let pp = p;
  const arcDeg = c.arc ?? (STYLE3D ? (si % 2 ? 1 : -1) * 4 : 0);   // busur pelan → parallax 3D
  if (arcDeg) { const a = arcDeg * Math.PI / 180 * (k - 0.5), dx = p[0] - tg[0], dz = p[2] - tg[2]; pp = [tg[0] + dx * Math.cos(a) + dz * Math.sin(a), p[1], tg[2] - dx * Math.sin(a) + dz * Math.cos(a)]; }
  camera.position.set(pp[0] + shake, pp[1] + shake * 0.6, pp[2]); camera.lookAt(...tg);
  camera.fov = c.fov2 ? c.fov + (c.fov2 - c.fov) * k : (c.fov || 35); camera.updateProjectionMatrix();
  if (c.roll) camera.rotation.z += c.roll;
  // suasana → cahaya, langit, kabut, lampu, grading
  setGate(s); setScore(s, lt);
  const md = applyMood(s, sets[s.set], tg);
  const su = sets[s.set].userData;
  if (su.followSun) { sun.position.x += tg[0] - su.sunTarget[0]; sun.position.z += tg[2] - su.sunTarget[2]; sun.target.position.set(tg[0], 0, tg[2]); sun.target.updateMatrixWorld(); }
  if (su.update) su.update(T, s);
  postMat.uniforms.time.value = T;
  if (STYLE3D) {
    // rim light dari belakang subjek (memisahkan karakter dari latar → kesan volume)
    const back = new THREE.Vector3(...tg).sub(camera.position).setY(0).normalize();
    rimLight.position.set(tg[0] + back.x * 4, tg[1] + 3, tg[2] + back.z * 4); rimLight.target.position.set(...tg); rimLight.intensity = 1.1 * (md.sunI ?? 1);
    updateParticles(T, tg, s.dust ?? md.dust, s.rain ?? (sets[s.set].userData.interior ? 0 : md.rain), md.sparkle || s.sparkle);
    bokeh.uniforms.focus.value = camera.position.distanceTo(new THREE.Vector3(...tg)); bokeh.uniforms.aperture.value = s.dof ?? 0.0018;
    composer.render();
    draw3DOverlays(s, lt);
    renderer.autoClear = false; renderer.clearDepth(); renderer.render(overlayScene, camera); renderer.autoClear = true;
  } else {
    renderer.setRenderTarget(rt); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.render(postScene, postCam);
  }
  // komposit 2D
  ox.imageSmoothingQuality = 'high'; ox.drawImage(renderer.domElement, 0, 0, OW, OH);
  if (!STYLE3D) drawPhotos(s, lt);
  if (!STYLE3D) {   // mode toon: efek 2D lama
    const rain = s.rain ?? (sets[s.set].userData.interior ? 0 : md.rain);   // hujan otomatis hanya di eksterior
    if (rain) drawRain(T, rain); else drawDust(T, s.dust ?? md.dust);
    if (md.sparkle || s.sparkle) drawSparkle(T);
    (s.icons || []).forEach(ic => { if (lt >= (ic.t || 0)) drawIcon(ic, lt - (ic.t || 0)); });
    (s.callouts || []).forEach(co => { if (lt >= (co.t || 0)) drawCallout(co, lt - (co.t || 0)); });
  }
  if (s.bug) drawBug(s.bug, s.teams, s.scoreAt ? scoreNow(s, lt) : s.bug.s);
  const HF = STORY.finish === 'hyperframes';     // caption & rumus digambar oleh HyperFrames (HTML/GSAP), bukan engine
  if (s.math && !HF) drawMath(s.math, lt);
  const cap = capAt(T);
  if (cap && !HF) { const a = Math.min(1, (T - cap.s) / 0.12, (cap.e - T) / 0.1); const sc = 1; drawCaption(cap.text, cap.c, Math.max(0, a), sc); }
  // fade dari/ke hitam di awal & akhir
  const fin = Math.min(1, T / 0.25), fout = Math.min(1, (STORY.total - T) / 0.6);
  const f = Math.min(fin, fout); if (f < 1) { ox.fillStyle = `rgba(0,0,0,${1 - f})`; ox.fillRect(0, 0, OW, OH); }
  return true;
};
window.frameJPEG = () => out.toDataURL('image/jpeg', 0.93);

window.loadStory = async function (story) {
  await document.fonts.load('700 78px Poppins'); await document.fonts.load('800 84px Poppins'); await document.fonts.load('900 80px Poppins');
  STYLE3D = (story.style || '3d') !== 'toon'; OUTLINE3D = story.outline ?? 0; STORY_OPTS = { ao: story.ao, dof: story.dof, scale: story.scale };
  for (const [k, url] of Object.entries(story.images || {})) { const t = await new THREE.TextureLoader().loadAsync(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; IMG[k] = t; }
  if (STYLE3D) font3d = new FontLoader().parse(await (await fetch('/assets/poppins_800.typeface.json')).json());
  lights();
  if (STYLE3D) { setup3D(); makeParticles(); }
  sets.warung = buildWarung(); sets.street = buildStreet(); sets.bank = buildBank(); sets.halte = buildHalte(); sets.istana = buildIstana(); sets.taman = buildTaman(); sets.rumah = buildRumah(); sets.dapur = buildDapur(); sets.teras = buildTeras(); sets.parkiran = buildParkiran(); sets.kotaCN = buildKotaCN(); sets.yamen = buildYamen(); sets.tembok = buildTembok(); sets.tambang = buildTambang(); sets.istanaCN = buildIstanaCN(); sets.hutan = buildHutan(); sets.kampung = buildKampung(); sets.pasar = buildPasar(); sets.stadion = buildStadion(); sets.ruangGanti = buildRuangGanti(); sets.kantor = buildKantor(); sets.ruangTV = buildRuangTV();
  sets.bank.position.set(0, 0, 60); sets.street.position.set(60, 0, 0);
  for (const k in sets) scene.add(sets[k]);
  // offset world agar set terpisah: shot memakai koordinat lokal set → kita geser kamera/aktor via parent
  STORY = story;
  for (const [id, spec] of Object.entries(story.cast)) { const ch = makeChar(id, spec); scene.add(ch.root); }
  for (const [id, def] of Object.entries(story.props || {})) { const o = prop(id, P[def.type](...(def.args || []))); scene.add(o); }
  STORY.total = STORY.shots.reduce((a, s) => a + s.dur, 0);
  // posisi set: semua set di origin, hanya satu yang terlihat (lebih sederhana untuk penulisan shot)
  for (const k in sets) sets[k].position.set(0, 0, 0);
  return STORY.total;
};
