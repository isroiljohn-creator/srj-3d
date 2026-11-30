/* =====================================================================
   VAZIRA 3D — umumiy dvigatel (Three.js)
   Realistik muzqaymoq modellari: qog'oz ochilishi, kesim, qatlamlar.
   Barcha teksturalar protsedurali (canvas) — tashqi model fayllari yo'q.
   ===================================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

export { THREE, OrbitControls };
export const ASSET = (p) => new URL('../assets/' + p, import.meta.url).href;

/* ---------------- math ---------------- */
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  outQuint: (t) => 1 - Math.pow(1 - t, 5),
  outBack: (t) => { const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
};

/* ---------------- noise ---------------- */
function hash2(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x, y, p, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const m = (a) => ((a % p) + p) % p;
  const a = hash2(m(xi), m(yi), s), b = hash2(m(xi + 1), m(yi), s);
  const c = hash2(m(xi), m(yi + 1), s), d = hash2(m(xi + 1), m(yi + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function vnoise3(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const h = (a, b, c) => hash2(a, b * 131 + c * 977, s);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), w);
}
export function fbm3(x, y, z, oct = 3, seed = 1) {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let o = 0; o < oct; o++) { s += amp * vnoise3(x * f, y * f, z * f, seed + o * 13); n += amp; amp *= 0.5; f *= 2.03; }
  return s / n;
}
export function fbm(x, y, period, oct = 4, seed = 1) {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let o = 0; o < oct; o++) { s += amp * vnoise(x * f, y * f, Math.max(1, Math.round(period * f)), seed + o * 17); n += amp; amp *= 0.5; f *= 2; }
  return s / n;
}

/* ---------------- canvas textures ---------------- */
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toTex(c, { srgb = false, rx = 1, ry = 1 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function field(size, fn, h = size) {
  const c = cnv(size, h), ctx = c.getContext('2d'), img = ctx.createImageData(size, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < size; x++) {
    const v = fn(x, y), i = (y * size + x) * 4;
    if (typeof v === 'number') { const g = clamp(v) * 255; d[i] = d[i + 1] = d[i + 2] = g; }
    else { d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; }
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
const _cache = new Map();
const memo = (k, f) => { if (!_cache.has(k)) _cache.set(k, f()); return _cache.get(k); };
function texFrom(key, make, opts = {}) {
  const c = memo(key, make);
  return toTex(c, opts);
}

/* ice-cream micro structure: soft lumps + air pores of several sizes */
function poreField(size, seed) {
  const f = new Float32Array(size * size).fill(0);
  let sd = seed; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const count = size * size / 700;
  for (let k = 0; k < count; k++) {
    const cx = rnd() * size, cy = rnd() * size, r = 0.6 + Math.pow(rnd(), 4) * 3.2;
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
      const d = Math.hypot(dx, dy) / r; if (d > 1) continue;
      const X = ((Math.floor(cx + dx) % size) + size) % size, Y = ((Math.floor(cy + dy) % size) + size) % size;
      f[Y * size + X] = Math.max(f[Y * size + X], Math.sqrt(1 - d * d));
    }
  }
  return f;
}
const creamCanvas = () => {
  const S = 512, pores = memo('pores', () => poreField(S, 1234));
  return field(S, (x, y) => {
    const n = fbm(x / S * 14, y / S * 14, 14, 4, 3);
    const m = fbm(x / S * 48, y / S * 48, 48, 2, 6);
    return 0.55 + (n - 0.5) * 0.45 + (m - 0.5) * 0.18 - pores[y * S + x] * 0.3;
  });
};
const creamColorCanvas = () => {
  const S = 512, pores = memo('pores', () => poreField(S, 1234));
  return field(S, (x, y) => {
    const n = fbm(x / S * 6, y / S * 6, 6, 3, 41);
    const p = pores[y * S + x];
    const k = 1 - p * 0.05 + (n - 0.5) * 0.035;
    return [255 * k, 250 * k * (1 - p * 0.02), 238 * k * (1 - p * 0.05)];
  });
};
const glazeCanvas = () => field(512, (x, y) => {
  const n = fbm(x / 512 * 4, y / 512 * 4, 4, 5, 21);
  const r = fbm(x / 512 * 26, y / 512 * 26, 26, 2, 5);
  return 0.5 + (n - 0.5) * 0.8 + (r - 0.5) * 0.08;
});
const crinkleCanvas = () => field(1024, (x, y) => {
  const n = fbm(x / 1024 * 7, y / 1024 * 7, 7, 5, 11);
  const k = 1 - Math.abs(n - 0.5) * 2;
  const n2 = fbm(x / 1024 * 3, y / 1024 * 3, 3, 3, 4);
  return 0.35 + Math.pow(k, 6) * 0.45 + n2 * 0.2;
});
const woodCanvas = () => field(512, (x, y) => {
  const n = fbm(x / 512 * 2, y / 512 * 24, 2, 4, 33);
  const g = 0.5 + 0.5 * Math.sin((y / 512) * 90 + n * 9);
  const k = 0.86 + g * 0.1 + (n - 0.5) * 0.12;
  return [226 * k, 192 * k, 142 * k];
}, 128);

/** waffle: diamond = rojok konus, grid = stakan/vafli list */
function waffleCanvases(kind = 'diamond', size = 1024, cells = 8) {
  const col = cnv(size, size), bmp = cnv(size, size);
  const c1 = col.getContext('2d'), c2 = bmp.getContext('2d');
  const i1 = c1.createImageData(size, size), i2 = c2.createImageData(size, size);
  const cell = size / cells;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let u, v;
    if (kind === 'diamond') { u = (x + y) / cell; v = (x - y) / cell; }
    else if (kind === 'rings') { v = y / (cell * 1.0); u = x / (cell * 2); }
    else { u = x / cell; v = y / cell; }
    const fu = u - Math.floor(u), fv = v - Math.floor(v);
    const du = Math.min(fu, 1 - fu), dv = Math.min(fv, 1 - fv);
    const d = Math.min(du, dv);
    const groove = kind === 'rings' ? 1 - sstep(0.02, 0.1, d) : 1 - sstep(0.035, 0.12, d);
    const pillow = sstep(0.0, 0.5, Math.min(du, dv) * 2);
    const n = fbm(x / size * 16, y / size * 16, 16, 3, 7);
    const toast = fbm(x / size * 3, y / size * 3, 3, 3, 8);
    const h = (1 - groove) * (0.62 + 0.3 * pillow) + (n - 0.5) * 0.18;
    const tone = 0.82 + h * 0.22 - groove * 0.1 + (toast - 0.5) * 0.25;
    const k = (y * size + x) * 4;
    const base = kind === 'diamond' ? [205, 140, 66] : kind === 'rings' ? [236, 190, 128] : [236, 184, 112];
    i1.data[k] = clamp(base[0] * tone / 255) * 255;
    i1.data[k + 1] = clamp(base[1] * tone * (1 - groove * 0.08) / 255) * 255;
    i1.data[k + 2] = clamp(base[2] * tone * (1 - groove * 0.2) / 255) * 255;
    i1.data[k + 3] = 255;
    const b = clamp(h) * 255;
    i2.data[k] = i2.data[k + 1] = i2.data[k + 2] = b; i2.data[k + 3] = 255;
  }
  c1.putImageData(i1, 0, 0); c2.putImageData(i2, 0, 0);
  return { col, bmp };
}

/* ---------------- materials ---------------- */
export const MAT = {
  plombir(o = {}) {
    const rep = o.rep ?? 3;
    return new THREE.MeshPhysicalMaterial({
      color: o.color ?? 0xfbf5e8, roughness: o.roughness ?? 0.46,
      map: texFrom('creamCol', creamColorCanvas, { srgb: true, rx: rep, ry: rep }),
      sheen: 0.55, sheenRoughness: 0.5, sheenColor: new THREE.Color(o.sheen ?? 0xfff4e2),
      emissive: new THREE.Color(o.glow ?? 0x1c1710), clearcoat: 0.18, clearcoatRoughness: 0.45,
      bumpMap: texFrom('cream', creamCanvas, { rx: rep, ry: rep }), bumpScale: o.bump ?? 1.1,
    });
  },
  choc(o = {}) {
    return new THREE.MeshPhysicalMaterial({
      color: o.color ?? 0x2a140a, roughness: o.roughness ?? 0.3, metalness: 0,
      clearcoat: 0.85, clearcoatRoughness: 0.16, sheen: 0.25, sheenColor: new THREE.Color(0x7a4a2a),
      bumpMap: texFrom('glaze', glazeCanvas, { rx: 1.5, ry: 2 }), bumpScale: o.bump ?? 1.4,
    });
  },
  caramel(o = {}) {
    return new THREE.MeshPhysicalMaterial({
      color: o.color ?? 0xa9520f, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04,
      emissive: new THREE.Color(0x3a1400), emissiveIntensity: 0.35, sheen: 0.3, sheenColor: new THREE.Color(0xffa040),
      bumpMap: texFrom('glaze', glazeCanvas, { rx: 1, ry: 1 }), bumpScale: 0.6,
    });
  },
  waffle(kind = 'diamond', rx = 6, ry = 6) {
    const w = memo('waffle-' + kind, () => waffleCanvases(kind));
    const map = toTex(w.col, { srgb: true, rx, ry }), bmp = toTex(w.bmp, { rx, ry });
    return new THREE.MeshPhysicalMaterial({ map, bumpMap: bmp, bumpScale: 6, roughness: 0.78, sheen: 0.3, sheenColor: new THREE.Color(0xffd9a0) });
  },
  wood() {
    return new THREE.MeshStandardMaterial({ map: texFrom('wood', woodCanvas, { srgb: true }), roughness: 0.82, bumpMap: texFrom('wood', woodCanvas), bumpScale: 1.5 });
  },
  nut() {
    return new THREE.MeshPhysicalMaterial({ color: 0xb98a4f, roughness: 0.55, clearcoat: 0.3, bumpMap: texFrom('cream', creamCanvas, { rx: 1, ry: 1 }), bumpScale: 3 });
  },
  foil(color = 0xdedede) {
    return new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: 0.28, bumpMap: texFrom('crinkle', crinkleCanvas, { rx: 1, ry: 1 }), bumpScale: 3, side: THREE.BackSide });
  },
  wrapper(art, o = {}) {
    return new THREE.MeshPhysicalMaterial({
      map: art.map, metalnessMap: art.metal, metalness: 1, roughness: o.roughness ?? 0.32,
      clearcoat: o.clearcoat ?? 0.7, clearcoatRoughness: 0.18,
      bumpMap: texFrom('crinkle', crinkleCanvas, { rx: 1, ry: 1 }), bumpScale: o.bump ?? 2.2, side: THREE.FrontSide,
    });
  },
};

/* ---------------- wrapper artwork ---------------- */
const IMG = {};
function img(name) {
  if (!IMG[name]) { const i = new Image(); i.src = ASSET('brand/' + name); IMG[name] = i; }
  return IMG[name];
}
const ready = (i) => i.complete && i.naturalWidth > 0;
function goldGrad(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  [[0, '#7a5518'], [0.28, '#f6dc86'], [0.5, '#a97c26'], [0.74, '#ffefb0'], [1, '#7a5518']].forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}
function txt(ctx, s, x, y, { font, fill = '#fff', stroke, lw = 0, align = 'center', base = 'middle', sx = 1, rot = 0 }) {
  ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.scale(sx, 1);
  ctx.font = font; ctx.textAlign = align; ctx.textBaseline = base; ctx.lineJoin = 'round';
  if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.strokeText(s, 0, 0); }
  ctx.fillStyle = fill; ctx.fillText(s, 0, 0); ctx.restore();
}
/** draws an element both on colour and metal mask (for real gold foil) */
function both(ctx, m, fn) { fn(ctx, false); if (m) fn(m, true); }

const ART = {
  moskva(ctx, m, W, H, B) {
    const Y = (f) => B.y0 + f * (B.y1 - B.y0), cx = W / 2;
    ctx.fillStyle = '#141414'; ctx.fillRect(0, 0, W, H);
    // subtle paper grain
    ctx.globalAlpha = 0.05; for (let i = 0; i < 4000; i++) { ctx.fillStyle = i % 2 ? '#fff' : '#000'; ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2); } ctx.globalAlpha = 1;
    // top scalloped band
    for (let x = 0; x < W; x += 30) { ctx.fillStyle = '#e02a26'; ctx.beginPath(); ctx.ellipse(x + 15, Y(0.06), 14, 9, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = '#f2d41c'; ctx.setLineDash([10, 8]); ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, Y(0.035)); ctx.lineTo(W, Y(0.035)); ctx.stroke(); ctx.setLineDash([]);
    // crest
    const L = img('homeLogoVazira.png');
    if (ready(L)) { const w = 400, h = w * L.naturalHeight / L.naturalWidth; ctx.drawImage(L, cx - w / 2, Y(0.09), w, h * 0.62); }
    txt(ctx, 'ICE CREAM', cx, Y(0.405), { font: '600 48px Arial', fill: '#fff' });
    // yellow band
    ctx.fillStyle = '#4aa6e2'; ctx.fillRect(0, Y(0.45) - 10, W, Y(0.65) - Y(0.45) + 20);
    const g = ctx.createLinearGradient(0, Y(0.45), 0, Y(0.65)); g.addColorStop(0, '#f7e33a'); g.addColorStop(0.5, '#fff27a'); g.addColorStop(1, '#e8c512');
    ctx.fillStyle = g; ctx.fillRect(0, Y(0.45), W, Y(0.65) - Y(0.45));
    txt(ctx, 'МОСКОВСКОЕ', cx, Y(0.505), { font: '900 104px "Arial Black", Arial', fill: '#e3262b', stroke: '#fff', lw: 14, sx: 0.92 });
    txt(ctx, 'ЭСКИМО', cx, Y(0.6), { font: '900 112px "Arial Black", Arial', fill: '#e3262b', stroke: '#fff', lw: 14, sx: 0.95 });
    // gold kremlin-ish skyline (stylised)
    both(ctx, m, (c, mask) => {
      c.fillStyle = mask ? '#fff' : goldGrad(c, cx - 300, 0, cx + 300, 0);
      const by = Y(0.86);
      const dome = (x, w, h) => { c.beginPath(); c.moveTo(x - w, by - h * 0.55); c.quadraticCurveTo(x - w, by - h, x, by - h * 1.18); c.quadraticCurveTo(x + w, by - h, x + w, by - h * 0.55); c.closePath(); c.fill(); c.fillRect(x - w * 0.8, by - h * 0.56, w * 1.6, h * 0.56); c.fillRect(x - 3, by - h * 1.4, 6, h * 0.24); };
      [[-220, 34, 120], [-120, 46, 190], [0, 60, 250], [120, 44, 170], [220, 30, 110]].forEach(([dx, w, h]) => dome(cx + dx, w, h));
      c.fillRect(cx - 300, by - 20, 600, 20);
    });
    // bottom red stripes
    ctx.fillStyle = '#d8232a'; ctx.fillRect(0, Y(0.9), W, 16); ctx.fillRect(0, Y(0.93), W, 6);
    // back side small text
    txt(ctx, 'VAZIRA  •  MOSKVA ESKIMOSI  •  90 g', 0, Y(0.25), { font: '600 34px Arial', fill: '#bbb' });
    txt(ctx, 'VAZIRA  •  MOSKVA ESKIMOSI  •  90 g', W, Y(0.25), { font: '600 34px Arial', fill: '#bbb' });
  },

  goldblack(ctx, m, W, H, B) {
    const Y = (f) => B.y0 + f * (B.y1 - B.y0), cx = W / 2;
    ctx.fillStyle = '#0c0d0d'; ctx.fillRect(0, 0, W, H);
    // quilted diamonds
    const s = 110;
    for (let y = -s; y < H + s; y += s) for (let x = -s; x < W + s; x += s) {
      const ox = ((y / s) % 2) * s / 2;
      const gx = x + ox, gy = y;
      const gr = ctx.createRadialGradient(gx, gy, 5, gx, gy, s * 0.7);
      gr.addColorStop(0, '#2b2e2e'); gr.addColorStop(1, '#090a0a');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(gx, gy - s / 2); ctx.lineTo(gx + s / 2, gy); ctx.lineTo(gx, gy + s / 2); ctx.lineTo(gx - s / 2, gy); ctx.closePath(); ctx.fill();
      both(ctx, m, (c, mask) => { c.fillStyle = mask ? '#fff' : '#d8b25a'; c.beginPath(); c.arc(gx, gy - s / 2, 5, 0, Math.PI * 2); c.fill(); });
    }
    // knurled gold bands either side of label
    both(ctx, m, (c, mask) => {
      for (const side of [-1, 1]) {
        const x0 = cx + side * 330 - 70;
        c.fillStyle = mask ? '#fff' : goldGrad(c, x0, 0, x0 + 140, 0); c.fillRect(x0, Y(0.08), 140, Y(0.62) - Y(0.08));
        if (!mask) { c.strokeStyle = 'rgba(60,40,10,.55)'; c.lineWidth = 3; for (let k = -20; k < 40; k++) { c.beginPath(); c.moveTo(x0, Y(0.08) + k * 28); c.lineTo(x0 + 140, Y(0.08) + k * 28 + 140); c.stroke(); c.beginPath(); c.moveTo(x0 + 140, Y(0.08) + k * 28); c.lineTo(x0, Y(0.08) + k * 28 + 140); c.stroke(); } }
      }
    });
    // label
    ctx.fillStyle = '#111'; ctx.fillRect(cx - 250, Y(0.16), 500, Y(0.6) - Y(0.16));
    both(ctx, m, (c, mask) => { c.strokeStyle = mask ? '#fff' : goldGrad(c, cx - 250, 0, cx + 250, 0); c.lineWidth = 8; c.strokeRect(cx - 236, Y(0.17), 472, Y(0.59) - Y(0.17)); c.lineWidth = 3; c.strokeRect(cx - 222, Y(0.18), 444, Y(0.58) - Y(0.18)); });
    // GB monogram
    both(ctx, m, (c, mask) => txt(c, 'GB', cx, Y(0.1), { font: '900 150px Georgia, serif', fill: mask ? '#fff' : goldGrad(c, cx - 90, 0, cx + 90, 0), stroke: mask ? null : '#5a3b0a', lw: 4 }));
    const silver = ctx.createLinearGradient(0, Y(0.22), 0, Y(0.48)); silver.addColorStop(0, '#ffffff'); silver.addColorStop(0.5, '#b9bec2'); silver.addColorStop(1, '#f4f4f4');
    txt(ctx, 'ЧЕРНОЕ', cx, Y(0.28), { font: '900 118px Impact, "Arial Black"', fill: silver, stroke: '#000', lw: 6, sx: 0.95 });
    txt(ctx, 'ЗОЛОТО', cx, Y(0.41), { font: '900 118px Impact, "Arial Black"', fill: silver, stroke: '#000', lw: 6, sx: 0.95 });
    ctx.fillStyle = '#1f7a72'; ctx.fillRect(cx - 200, Y(0.49), 400, 58);
    txt(ctx, 'СТАНДАРТНЫЙ', cx, Y(0.49) + 30, { font: '700 40px Arial', fill: '#f3dd8a' });
    both(ctx, m, (c, mask) => {
      txt(c, 'Gold Black', cx, Y(0.68), { font: 'italic 80px "Brush Script MT", "Segoe Script", cursive', fill: mask ? '#fff' : goldGrad(c, cx - 200, 0, cx + 200, 0) });
      txt(c, 'GOLD 999.9', cx, Y(0.78), { font: '900 96px Georgia, serif', fill: mask ? '#fff' : goldGrad(c, cx - 260, 0, cx + 260, 0) });
    });
  },

  wifi(ctx, m, W, H, B) {
    const Y = (f) => B.y0 + f * (B.y1 - B.y0), cx = W / 2;
    ctx.fillStyle = '#f4f6f8'; ctx.fillRect(0, 0, W, H);
    const cols = ['#e83e8c', '#18b4e8', '#7ac943', '#ffcc29', '#8e44ad', '#ff6a3d'];
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 46; i++) { ctx.globalAlpha = 0.55; ctx.fillStyle = cols[i % cols.length]; ctx.beginPath(); ctx.arc(rnd() * W, rnd() * H, 70 + rnd() * 130, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    // purple cloud
    ctx.fillStyle = '#8c3fb0';
    for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 300, Y(0.48) + Math.sin(a) * 170, 95, 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.ellipse(cx, Y(0.48), 320, 190, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(cx, Y(0.48), 290, 165, 0, 0, Math.PI * 2); ctx.fill();
    // wifi arcs
    ctx.lineCap = 'round';
    [[150, 26], [110, 24], [70, 22]].forEach(([r, lw]) => { ctx.strokeStyle = '#7ac943'; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx - 150, Y(0.47) + 40, r, -Math.PI * 0.85, -Math.PI * 0.15); ctx.stroke(); });
    ctx.fillStyle = '#7ac943'; ctx.beginPath(); ctx.arc(cx - 150, Y(0.47) + 40, 18, 0, Math.PI * 2); ctx.fill();
    txt(ctx, 'Wi-Fi', cx + 40, Y(0.5), { font: '900 210px "Arial Black", Arial', fill: '#1b2a6e', stroke: '#fff', lw: 22, sx: 0.9 });
    txt(ctx, 'ПЛОМБИР', cx, Y(0.3), { font: '900 64px "Arial Black", Arial', fill: '#8c3fb0', stroke: '#fff', lw: 10 });
    // caramel ribbon
    ctx.save(); ctx.translate(cx + 280, Y(0.7)); ctx.rotate(-0.08);
    ctx.fillStyle = '#e2401f'; ctx.fillRect(-230, -42, 460, 84);
    txt(ctx, 'с карамелью', 0, 0, { font: '700 56px Arial', fill: '#fff' }); ctx.restore();
    // lollipop swirl
    const lx = cx + 420, ly = Y(0.42);
    ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.arc(lx, ly, 110, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 22; ctx.beginPath(); for (let a = 0; a < Math.PI * 7; a += 0.1) { const r = 6 + a * 4.6; ctx.lineTo(lx + Math.cos(a) * r, ly + Math.sin(a) * r); } ctx.stroke();
    const L = img('homeLogoVazira.png'); if (ready(L)) ctx.drawImage(L, cx - 470, Y(0.66), 170, 170 * L.naturalHeight / L.naturalWidth);
  },

  cupLid(ctx, m, W) {
    const c = W / 2;
    ctx.fillStyle = '#0e0e0e'; ctx.fillRect(0, 0, W, W);
    const g = ctx.createRadialGradient(c, c * 0.8, 50, c, c, c); g.addColorStop(0, '#2a2a2a'); g.addColorStop(1, '#050505');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, c, 0, Math.PI * 2); ctx.fill();
    both(ctx, m, (x, mask) => { x.strokeStyle = mask ? '#fff' : goldGrad(x, 0, 0, W, W); x.lineWidth = 14; x.beginPath(); x.arc(c, c, c * 0.93, 0, Math.PI * 2); x.stroke(); x.lineWidth = 4; x.beginPath(); x.arc(c, c, c * 0.86, 0, Math.PI * 2); x.stroke(); });
    const L = img('homeLogoVazira.png'); if (ready(L)) { const w = W * 0.5; ctx.drawImage(L, c - w / 2, c - w * 0.62, w, w * L.naturalHeight / L.naturalWidth); }
    // circular text
    ctx.save(); ctx.translate(c, c); ctx.font = '700 40px Arial'; ctx.fillStyle = '#f3dd8a'; ctx.textAlign = 'center';
    const s = 'VAFLI STAKANCHIK  •  PLOMBIR  •  80 g  •  VAZIRA  •  ';
    for (let i = 0; i < s.length; i++) { ctx.save(); ctx.rotate(-Math.PI / 2 + (i / s.length) * Math.PI * 2 - 1.2); ctx.fillText(s[i], 0, -c * 0.76); ctx.restore(); }
    ctx.restore();
  },

  kremBrule(ctx, m, W, H) {
    // W along the length (x), H around (u). top sheet uses whole canvas.
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0f6fb8'); g.addColorStop(0.45, '#2bb3ea'); g.addColorStop(1, '#0d5fa6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // speed lines
    ctx.save(); ctx.translate(W * 0.32, H * 0.5);
    for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2; ctx.strokeStyle = i % 3 ? 'rgba(120,255,90,.55)' : 'rgba(255,255,255,.35)'; ctx.lineWidth = 3 + (i % 4) * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 160, Math.sin(a) * 160); ctx.lineTo(Math.cos(a) * 1400, Math.sin(a) * 1400); ctx.stroke(); }
    ctx.restore();
    // wafer illustration
    ctx.save(); ctx.translate(W * 0.66, H * 0.5); ctx.rotate(-0.12);
    ctx.fillStyle = '#e9b265'; ctx.fillRect(-420, -120, 840, 70); ctx.fillRect(-420, 60, 840, 70);
    ctx.fillStyle = '#fff7e8'; ctx.fillRect(-420, -50, 840, 110);
    ctx.fillStyle = '#c66a1d'; ctx.beginPath(); ctx.moveTo(-420, 10); for (let x = -420; x <= 420; x += 40) ctx.quadraticCurveTo(x + 20, 30 + (x % 80 ? 10 : -10), x + 40, 10); ctx.lineTo(420, 30); ctx.lineTo(-420, 30); ctx.fill();
    ctx.strokeStyle = 'rgba(150,90,30,.6)'; ctx.lineWidth = 4; for (let x = -420; x <= 420; x += 46) { ctx.beginPath(); ctx.moveTo(x, -120); ctx.lineTo(x, -50); ctx.moveTo(x, 60); ctx.lineTo(x, 130); ctx.stroke(); }
    ctx.restore();
    txt(ctx, 'КРЕМ-', W * 0.3, H * 0.4, { font: '900 190px Impact, "Arial Black"', fill: '#f4fff0', stroke: '#0b3d1c', lw: 16, rot: -0.1 });
    txt(ctx, 'БРЮЛЕ', W * 0.3, H * 0.62, { font: '900 190px Impact, "Arial Black"', fill: '#f4fff0', stroke: '#0b3d1c', lw: 16, rot: -0.1 });
    txt(ctx, 'MEGA', W * 0.8, H * 0.2, { font: '900 120px Impact, "Arial Black"', fill: '#8dff3a', stroke: '#0b3d1c', lw: 10 });
    txt(ctx, 'с супер карамелью', W * 0.7, H * 0.82, { font: '700 64px Arial', fill: '#fff', stroke: '#0b4f86', lw: 8 });
    const L = img('homeLogoVazira.png'); if (ready(L)) ctx.drawImage(L, W * 0.06, H * 0.1, 200, 200 * L.naturalHeight / L.naturalWidth);
    // crimp ends
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(0, 0, W * 0.07, H); ctx.fillRect(W * 0.93, 0, W * 0.07, H);
    ctx.strokeStyle = 'rgba(0,60,110,.35)'; ctx.lineWidth = 6;
    for (let y = 0; y < H; y += 22) { for (const x0 of [0, W * 0.93]) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + W * 0.07, y); ctx.stroke(); } }
  },
};

function artTexture(name, W, H, box) {
  const c = cnv(W, H), mk = cnv(W, H);
  const ctx = c.getContext('2d'), m = mk.getContext('2d');
  const map = toTex(c, { srgb: true }), metal = toTex(mk);
  map.wrapT = metal.wrapT = THREE.ClampToEdgeWrapping;
  const draw = () => {
    m.fillStyle = '#000'; m.fillRect(0, 0, W, H);
    ART[name](ctx, m, W, H, box || { y0: 0, y1: H });
    map.needsUpdate = true; metal.needsUpdate = true;
  };
  draw();
  const L = img('homeLogoVazira.png');
  if (!ready(L)) L.addEventListener('load', draw, { once: true });
  return { map, metal };
}

/* ---------------- profile helpers ---------------- */
/** Profiles are [[r,y],...] from axis-bottom to axis-top. */
export function roundedCyl(R, y0, y1, rb, rt, dome = 0, n = 10) {
  const p = [[0, y0]];
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI / 2; p.push([R - rb + rb * Math.cos(a), y0 + rb + rb * Math.sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; p.push([R - rt + rt * Math.cos(a), y1 - rt + rt * Math.sin(a)]); }
  if (dome > 0) { const x0 = R - rt; for (let i = 1; i <= n; i++) { const t = i / n; p.push([x0 * (1 - t), y1 + dome * Math.sin(t * Math.PI / 2)]); } }
  else p.push([0, y1]);
  return p;
}
function resample(profile, N) {
  const seg = [], acc = [0];
  for (let i = 1; i < profile.length; i++) { const dx = profile[i][0] - profile[i - 1][0], dy = profile[i][1] - profile[i - 1][1]; seg.push(Math.hypot(dx, dy)); acc.push(acc[i - 1] + seg[i - 1]); }
  const L = acc[acc.length - 1], out = [];
  let k = 0;
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * L;
    while (k < seg.length - 1 && acc[k + 1] < s) k++;
    const t = seg[k] > 0 ? (s - acc[k]) / seg[k] : 0;
    out.push([lerp(profile[k][0], profile[k + 1][0], t), lerp(profile[k][1], profile[k + 1][1], t), s]);
  }
  return { pts: out, L };
}

/* ---------------- tween / product base ---------------- */
class Tweener {
  constructor() { this.list = []; }
  to(target, props, dur, fn = ease.inOut, onUpdate) {
    return new Promise((res) => {
      const from = {}; for (const k in props) from[k] = target[k];
      this.list = this.list.filter((t) => !(t.target === target && Object.keys(props).some((k) => k in t.props)));
      this.list.push({ target, props, from, dur, t: 0, fn, res, onUpdate });
    });
  }
  update(dt) {
    for (const tw of this.list) {
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const e = tw.fn(tw.t);
      for (const k in tw.props) tw.target[k] = lerp(tw.from[k], tw.props[k], e);
      tw.onUpdate && tw.onUpdate();
      if (tw.t >= 1) tw.done = true;
    }
    const done = this.list.filter((t) => t.done); this.list = this.list.filter((t) => !t.done);
    done.forEach((t) => t.res());
  }
}

export class Product {
  constructor(def) {
    this.def = def; this.name = def.name; this.root = new THREE.Group(); this.body = new THREE.Group();
    this.root.add(this.body); this.layers = []; this.s = { unwrap: 0, cut: 0, explode: 0 };
    this.tw = new Tweener(); this.stage = 0; this.busy = false; this.listeners = [];
  }
  on(fn) { this.listeners.push(fn); }
  emit() { this.listeners.forEach((f) => f(this.stage, this)); }
  setState(o) { Object.assign(this.s, o); this.apply(); }
  apply() { this.applyUnwrap(this.s.unwrap); this.applyCut(this.s.cut); this.applyExplode(this.s.explode); }
  animate(props, dur = 1.6, fn = ease.inOut) { return this.tw.to(this.s, props, dur, fn, () => this.apply()); }
  update(dt) { this.tw.update(dt); }
  async next() {
    if (this.busy) return; this.busy = true;
    if (this.stage === 0) { this.stage = 1; this.emit(); await this.animate({ unwrap: 1 }, this.def.unwrapDur ?? 2.2); }
    else if (this.stage === 1) { this.stage = 2; this.emit(); await this.animate({ cut: 1 }, 1.8, ease.inOut); }
    else { await this.reset(); }
    this.busy = false;
  }
  async reset() {
    this.stage = 0; this.emit();
    await this.animate({ cut: 0, explode: 0 }, 1.1);
    await this.animate({ unwrap: 0 }, 1.6);
  }
  get pickables() { return [this.root]; }
}

/* ---------------- lathe (rotational) layered product ---------------- */
function latheLayer(profile, mat, segs, phiStart, phiLen, N = 72, disp = null, cut = Math.PI / 2) {
  const { pts } = resample(profile, disp ? 140 : N);
  const v2 = pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y));
  v2[0].x = 0; v2[v2.length - 1].x = 0;
  const g = new THREE.LatheGeometry(v2, segs, phiStart, phiLen);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (phiStart + uv.getX(i) * phiLen) / (Math.PI * 2));
  if (disp) {
    // organic, natural surface: soft undulation, fading to zero at the cut faces so caps still match
    const p = g.attributes.position, n = g.attributes.normal, TAU = Math.PI * 2;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      let phi = Math.atan2(x, z); if (phi < 0) phi += TAU;
      const dmin = Math.min(phi, Math.abs(phi - cut), TAU - phi);
      const r = Math.hypot(x, z);
      const w = sstep(0.02, 0.22, dmin * Math.max(r, 0.05) * 4) * sstep(0.0, 0.06, r);
      const f = disp.freq ?? 6;
      let d = (fbm3(x * f, y * f * (disp.stretchY ?? 1), z * f, 3, disp.seed ?? 5) - 0.5) * 2;
      if (disp.drips && y < (disp.dripY ?? 0)) d += 0;
      const a = (disp.amp ?? 0.01) * d * w;
      p.setXYZ(i, x + n.getX(i) * a, y + n.getY(i) * a, z + n.getZ(i) * a);
    }
    g.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(g, mat); mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
function capMesh(profile, mat, phi) {
  const shape = new THREE.Shape(profile.map(([r, y]) => new THREE.Vector2(r, y)));
  const g = new THREE.ShapeGeometry(shape, 24);
  const m = new THREE.Mesh(g, mat); m.rotation.y = phi - Math.PI / 2; m.receiveShadow = true; m.castShadow = true;
  return m;
}

/** Peel-sleeve wrapper: petals that curl outward like a banana peel. */
class PeelSleeve {
  constructor(profile, { petals = 4, hingeFrac = 0.1, art, inner, offset = 0.022, Ns = 110, Nphi = 30, bend = Math.PI * 1.15, phase = 0 }) {
    const { pts, L } = resample(profile, Ns);
    this.L = L; this.petals = petals; this.Ns = Ns; this.Nphi = Nphi; this.bend = bend; this.hinge = hingeFrac * L;
    this.r = pts.map((p) => p[0] + 0); this.y = pts.map((p) => p[1]); this.sv = pts.map((p) => p[2]);
    this.beta = pts.map((_, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      return Math.atan2(b[0] - a[0], b[1] - a[1]);
    });
    // push outward along normal by offset
    for (let i = 0; i <= Ns; i++) { const be = this.beta[i]; this.r[i] = Math.max(0, this.r[i] + Math.cos(be) * offset); this.y[i] += -Math.sin(be) * offset; }
    this.group = new THREE.Group();
    this.parts = [];
    for (let k = 0; k < petals; k++) {
      const g = new THREE.BufferGeometry();
      const n = (Ns + 1) * (Nphi + 1);
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const uv = new Float32Array(n * 2), idx = [];
      for (let i = 0; i <= Ns; i++) for (let j = 0; j <= Nphi; j++) {
        const q = i * (Nphi + 1) + j;
        uv[q * 2] = (k + j / Nphi) / petals; uv[q * 2 + 1] = this.sv[i] / L;
        if (i < Ns && j < Nphi) { const a = q, b = q + 1, c = q + Nphi + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
      const outer = new THREE.Mesh(g, art); const back = new THREE.Mesh(g, inner);
      outer.castShadow = true; outer.receiveShadow = true; back.castShadow = true;
      const pg = new THREE.Group(); pg.add(outer, back); this.group.add(pg);
      this.parts.push({ g, pg, phiC: phase + ((k + 0.5) / petals) * Math.PI * 2 - Math.PI, rnd: 0.85 + 0.3 * ((k * 0.618) % 1) });
    }
    this.set(0);
  }
  set(t) {
    const peel = sstep(0, 0.72, t), fall = sstep(0.6, 1, t);
    const half = Math.PI / this.petals;
    const { Ns, Nphi, r, y, beta } = this;
    for (const P of this.parts) {
      const pos = P.g.attributes.position.array;
      const gap = 0.035 * sstep(0, 0.15, t);
      // bent centre-line
      const bend = this.bend * P.rnd * peel;
      const span = this.L - this.hinge;
      const cr = new Float32Array(Ns + 1), cy = new Float32Array(Ns + 1), th = new Float32Array(Ns + 1);
      cr[0] = r[0]; cy[0] = y[0]; th[0] = beta[0];
      for (let i = 1; i <= Ns; i++) {
        const sMid = (this.sv[i] + this.sv[i - 1]) / 2;
        const a = sMid > this.hinge ? bend * ((sMid - this.hinge) / span) : 0;
        th[i] = beta[i] + a;
        const ds = this.sv[i] - this.sv[i - 1];
        const tm = (beta[i - 1] + beta[i]) / 2 + a;
        cr[i] = cr[i - 1] + Math.sin(tm) * ds; cy[i] = cy[i - 1] + Math.cos(tm) * ds;
      }
      const d = [Math.sin(P.phiC), Math.cos(P.phiC)], e = [Math.cos(P.phiC), -Math.sin(P.phiC)];
      for (let i = 0; i <= Ns; i++) {
        for (let j = 0; j <= Nphi; j++) {
          const del = -half + gap + (j / Nphi) * (2 * half - 2 * gap);
          const r0 = r[i];
          // exact (t=0) position
          const phi = P.phiC + del;
          let X = r0 * Math.sin(phi), Y = y[i], Z = r0 * Math.cos(phi);
          if (peel > 0) {
            const w = r0 * Math.sin(del), def = r0 * (Math.cos(del) - 1);
            // bent - unbent delta
            const nb = [Math.cos(th[i]), -Math.sin(th[i])], n0 = [Math.cos(beta[i]), -Math.sin(beta[i])];
            const radB = cr[i] + def * nb[0], yB = cy[i] + def * nb[1];
            const rad0 = r0 + def * n0[0], y0 = y[i] + def * n0[1];
            const dr = radB - rad0, dy = yB - y0;
            X += d[0] * dr; Z += d[1] * dr; Y += dy;
            void w; void e;
          }
          const q = (i * (Nphi + 1) + j) * 3;
          pos[q] = X; pos[q + 1] = Y; pos[q + 2] = Z;
        }
      }
      P.g.attributes.position.needsUpdate = true; P.g.computeVertexNormals(); P.g.computeBoundingSphere();
      P.pg.position.set(Math.sin(P.phiC) * fall * 0.9, -fall * 2.2, Math.cos(P.phiC) * fall * 0.9);
      P.pg.rotation.set(fall * 0.6 * Math.cos(P.phiC), 0, -fall * 0.6 * Math.sin(P.phiC));
    }
    this.group.visible = t < 0.999;
    this.setOpacity(1 - sstep(0.75, 1, t));
  }
  setOpacity(o) {
    this.group.traverse((m) => { if (m.material) { m.material.transparent = o < 1; m.material.opacity = o; m.material.depthWrite = o > 0.6; } });
  }
}

/** Paper/foil lid that curls up and flies away (cup). */
class CurlLid {
  constructor(R, y, { art, inner, rings = 28, segs = 96, tab = 0.12 }) {
    this.R = R; this.y = y;
    const g = new THREE.BufferGeometry(); const n = (rings + 1) * (segs + 1);
    const base = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2, rr = (i / rings);
      const tabR = 1 + tab * Math.pow(Math.max(0, Math.cos(a)), 24);
      const x = Math.cos(a) * rr * R * tabR, z = Math.sin(a) * rr * R * tabR;
      const q = i * (segs + 1) + j;
      base[q * 3] = x; base[q * 3 + 1] = 0; base[q * 3 + 2] = z;
      uv[q * 2] = 0.5 + x / (2 * R); uv[q * 2 + 1] = 0.5 - z / (2 * R);
      if (i < rings && j < segs) { const A = q, B = q + 1, C = q + segs + 1, D = C + 1; idx.push(A, B, C, B, D, C); }
    }
    g.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.base = base; this.g = g;
    const top = new THREE.Mesh(g, art); const bot = new THREE.Mesh(g, inner);
    top.castShadow = true; this.group = new THREE.Group(); this.group.add(top, bot); this.group.position.y = y;
    this.set(0);
  }
  set(t) {
    const peel = sstep(0, 0.7, t), fly = sstep(0.62, 1, t);
    const R = this.R * 1.15, cr = 0.13;
    const xh = R - peel * (2 * R + 0.5);
    const p = this.g.attributes.position.array, b = this.base;
    for (let q = 0; q < p.length; q += 3) {
      const x = b[q], z = b[q + 2];
      if (peel > 0 && x > xh) {
        const th = (x - xh) / cr;
        p[q] = xh + cr * Math.sin(th); p[q + 1] = cr * (1 - Math.cos(th)) + 0.002; p[q + 2] = z;
      } else { p[q] = x; p[q + 1] = 0; p[q + 2] = z; }
    }
    this.g.attributes.position.needsUpdate = true; this.g.computeVertexNormals(); this.g.computeBoundingSphere();
    this.group.position.set(-fly * 1.6, this.y + fly * 1.4, fly * 0.4);
    this.group.rotation.set(0, fly * 0.8, fly * 1.2);
    const o = 1 - sstep(0.8, 1, t);
    this.group.traverse((m) => { if (m.material) { m.material.transparent = o < 1; m.material.opacity = o; } });
    this.group.visible = t < 0.999;
  }
}

/**
 * Lathe product: layered solid, cut wedge, optional wrapper.
 * def.layers: [{key,title,text, profile, mat, explode, anchor:[r,y], side}]  outer -> inner (later wins in cut)
 */
export function buildLatheProduct(def) {
  const P = new Product(def);
  const cut = def.cutAngle ?? Math.PI / 2;
  const segs = 128;
  const segMain = Math.round(segs * (1 - cut / (Math.PI * 2))), segW = Math.max(8, segs - segMain);
  P.wedgeDir = new THREE.Vector3(Math.sin(cut / 2), 0, Math.cos(cut / 2));
  def.layers.forEach((Ld, i) => {
    const lg = new THREE.Group(); lg.name = Ld.key;
    const main = new THREE.Group(), wedge = new THREE.Group();
    const mMesh = latheLayer(Ld.profile, Ld.mat, segMain, cut, Math.PI * 2 - cut, Ld.N ?? 72, Ld.disp, cut);
    const wMat = Ld.mat.clone();
    const wMesh = latheLayer(Ld.profile, wMat, segW, 0, cut, Ld.N ?? 72, Ld.disp, cut);
    if (Ld.uvFn) [mMesh, wMesh].forEach((m) => {
      const pa = m.geometry.attributes.position, uv = m.geometry.attributes.uv;
      for (let k = 0; k < pa.count; k++) { const r = Ld.uvFn(pa.getX(k), pa.getY(k), pa.getZ(k), uv.getX(k)); uv.setXY(k, r[0], r[1]); }
      uv.needsUpdate = true;
    });
    main.add(mMesh); wedge.add(wMesh);
    const capMat = (Ld.capMat || Ld.mat).clone();
    capMat.side = THREE.DoubleSide; capMat.polygonOffset = true; capMat.polygonOffsetFactor = -(i + 1); capMat.polygonOffsetUnits = -(i + 1) * 4;
    if (capMat.map) { capMat.map = capMat.map.clone(); capMat.map.repeat.set(2.2, 2.2); capMat.map.needsUpdate = true; }
    if (capMat.bumpMap) { capMat.bumpMap = capMat.bumpMap.clone(); capMat.bumpMap.repeat.set(2.2, 2.2); capMat.bumpMap.needsUpdate = true; }
    const wCap = capMat.clone();
    if (!Ld.noCap) {
      main.add(capMesh(Ld.profile, capMat, 0), capMesh(Ld.profile, capMat, cut));
      wedge.add(capMesh(Ld.profile, wCap, 0), capMesh(Ld.profile, wCap, cut));
    }
    if (Ld.extra) { const ex = Ld.extra(cut); if (ex.main) main.add(ex.main); if (ex.wedge) wedge.add(ex.wedge); }
    lg.add(main, wedge);
    // label anchor on the cut face (phi = cut -> right face; phi = 0 -> left face)
    const a = new THREE.Object3D(); const phi = Ld.side === -1 ? 0.02 : cut - 0.02;
    const [ar, ay] = Ld.anchor || [0.1, 0];
    a.position.set(ar * Math.sin(phi), ay, ar * Math.cos(phi)); lg.add(a);
    P.body.add(lg);
    P.layers.push({ ...Ld, group: lg, main, wedge, anchor: a, wedgeMats: [] });
    wedge.traverse((m) => { if (m.material) P.layers[i].wedgeMats.push(m.material); });
  });
  if (def.stick) {
    const st = def.stick;
    const geo = new THREE.BoxGeometry(st.w, st.h, st.t, 2, 8, 1);
    // round the stick end
    const pa = geo.attributes.position; for (let i = 0; i < pa.count; i++) { const yy = pa.getY(i); if (yy < -st.h / 2 + 0.01) { const xx = pa.getX(i); pa.setY(i, yy + (st.w / 2 - Math.sqrt(Math.max(0, (st.w / 2) ** 2 - xx * xx))) * 0.9); } }
    geo.computeVertexNormals();
    const stick = new THREE.Mesh(geo, MAT.wood()); stick.position.y = st.y; stick.castShadow = true; stick.rotation.y = -cut / 2;
    P.body.add(stick); P.stick = stick;
    if (st.label) { const a = new THREE.Object3D(); a.position.set(0, st.y - st.h * 0.3, 0); stick.add(a); P.layers.push({ key: 'stick', title: st.label.title, text: st.label.text, anchor: a, side: st.label.side ?? 1, isStick: true }); }
  }
  // wrapper
  if (def.wrapper?.type === 'sleeve') {
    const w = def.wrapper;
    const { L } = resample(w.profile, 200);
    const sideR = Math.max(...w.profile.map((p) => p[0]));
    const H = Math.round(clamp(2048 * L / (2 * Math.PI * sideR), 512, 3072) / 8) * 8;
    const box = { y0: H * (1 - (w.artTop ?? 0.85)), y1: H * (1 - (w.artBottom ?? 0.1)) };
    const art = artTexture(w.art, 2048, H, box);
    P.sleeve = new PeelSleeve(w.profile, { petals: w.petals ?? 4, art: MAT.wrapper(art, w.mat || {}), inner: MAT.foil(w.innerColor), hingeFrac: w.hinge ?? 0.08, bend: w.bend });
    P.root.add(P.sleeve.group);
  }
  if (def.wrapper?.type === 'lid') {
    const w = def.wrapper; const art = artTexture(w.art, 1024, 1024);
    const m = MAT.wrapper(art, { roughness: 0.35, bump: 1.2 }); m.side = THREE.FrontSide;
    P.lid = new CurlLid(w.R, w.y, { art: m, inner: MAT.foil(0xf2f2f2) });
    P.lid.group.children[1].material.side = THREE.BackSide;
    P.root.add(P.lid.group);
  }
  P.applyUnwrap = (t) => { P.sleeve?.set(t); P.lid?.set(t); P.body.position.y = Math.sin(t * Math.PI) * 0.06; };
  P.applyCut = (t) => {
    const e = t;
    for (const L of P.layers) {
      if (!L.wedge) continue;
      L.wedge.position.copy(P.wedgeDir).multiplyScalar(e * 1.5); L.wedge.position.y = e * 0.25;
      L.wedge.rotation.y = e * 0.5;
      const o = 1 - sstep(0.55, 1, e);
      L.wedgeMats.forEach((m) => { m.transparent = o < 1; m.opacity = o; m.depthWrite = o > 0.5; });
      L.wedge.visible = e < 0.999;
    }
    P.body.rotation.y = -sstep(0, 1, e) * (cut / 2) * (def.turnToCut ?? 0.45);
  };
  P.applyExplode = (t) => { for (const L of P.layers) if (L.group && L.explode) L.group.position.y = L.explode * t; };
  P.apply();
  return P;
}

/* ---------------- products ---------------- */
const choc = () => MAT.choc();
export const PRODUCTS = {
  moskva: {
    name: '«Moskva Eskimosi»', weight: '90 g', category: 'Tayoqli',
    subtitle: 'Shokoladli qoplamadagi mayin qaymoqli muzqaymoq',
    build() {
      return buildLatheProduct({
        name: this.name,
        layers: [
          { key: 'glaze', title: 'Shokolad qoplama', text: 'Yaltiroq shokolad glazuri — tishlaganda qarsillaydi.', profile: roundedCyl(0.43, -1.02, 1.12, 0.1, 0.2, 0.04), mat: choc(), anchor: [0.415, 0.75], side: 1, explode: 0.9, disp: { amp: 0.008, freq: 4, stretchY: 0.6 } },
          { key: 'plombir', title: 'Qaymoqli plombir', text: 'Mayin, qaymoqli muzqaymoq — klassik eskimo ta’mi.', profile: roundedCyl(0.395, -0.985, 1.085, 0.08, 0.17, 0.03), mat: MAT.plombir(), anchor: [0.2, 0.1], side: 1, explode: 0 },
        ],
        stick: { w: 0.17, h: 2.3, t: 0.035, y: -0.98, label: { title: 'Yog‘och tayoqcha', text: 'Qo‘lda ushlash uchun qulay.', side: 1 } },
        wrapper: { type: 'sleeve', art: 'moskva', petals: 4, profile: [[0.09, -1.12], [0.3, -1.1], [0.43, -1.04], ...roundedCyl(0.43, -1.04, 1.14, 0.06, 0.22, 0.05).slice(6)], artTop: 0.88, artBottom: 0.08, hinge: 0.06 },
      });
    },
  },
  wifi: {
    name: '«Wi-Fi Karamel»', weight: '80 g', category: 'Tayoqli',
    subtitle: 'Qaymoqli muzqaymoq ichidagi suyuq karamel qatlami',
    build() {
      return buildLatheProduct({
        name: this.name,
        layers: [
          { key: 'plombir', title: 'Plombir', text: 'Oq, qaymoqli plombir qobig‘i.', profile: roundedCyl(0.4, -0.98, 1.05, 0.1, 0.24, 0.05), mat: MAT.plombir(), anchor: [0.33, 0.85], side: -1, explode: 0, disp: { amp: 0.012, freq: 7 } },
          { key: 'caramel', title: 'Suyuq karamel', text: 'Markazdagi oltinrang karamel yadrosi.', profile: roundedCyl(0.15, -0.55, 0.72, 0.08, 0.1, 0.06), mat: MAT.caramel(), anchor: [0.08, 0.1], side: 1, explode: 0.8 },
        ],
        stick: { w: 0.16, h: 2.2, t: 0.034, y: -0.95, label: { title: 'Tayoqcha', text: 'Yog‘och tayoqcha.', side: -1 } },
        wrapper: { type: 'sleeve', art: 'wifi', petals: 5, profile: [[0.09, -1.08], [0.3, -1.06], [0.42, -1.0], ...roundedCyl(0.42, -1.0, 1.08, 0.06, 0.26, 0.06).slice(6)], artTop: 0.86, artBottom: 0.08, mat: { roughness: 0.25 } },
      });
    },
  },
  goldblack: {
    name: '«Gold Black»', weight: '160 g', category: 'Vafli Konus',
    subtitle: 'Premium qora shokolad siri va boy qaymoqli lazzat',
    build() {
      const tip = -1.6, rimY = 0.5, R = 0.5;
      const coneP = (inset, top) => [[0, tip + inset * 2.2], [0.025, tip + inset * 2.2 + 0.03], [R - 0.03 - inset, rimY - 0.06], [R - inset, rimY], [R - inset + 0.012, top - 0.03], [R - inset - 0.02, top], [0, top]];
      const dome = (R0, y0, h, n = 14) => { const p = [[0, y0], [R0, y0]]; for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI / 2; p.push([R0 * Math.cos(a), y0 + h * Math.sin(a)]); } return p; };
      const plombirP = [[0, tip + 0.2], [0.03, tip + 0.23], [R - 0.08, rimY - 0.04], [R - 0.07, rimY + 0.12], ...dome(R - 0.07, rimY + 0.12, 0.38).slice(2)];
      const capP = dome(R + 0.02, rimY + 0.06, 0.48);
      const tipP = [[0, tip + 0.13], [0.025, tip + 0.17], [0.1, tip + 0.55], [0.07, tip + 0.6], [0, tip + 0.61]];
      const nutsMain = new THREE.Group(), nutsWedge = new THREE.Group();
      const nutGeo = new THREE.DodecahedronGeometry(0.028, 0); const nm = MAT.nut();
      let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 260; i++) {
        const phi = rnd() * Math.PI * 2, a = Math.acos(rnd() * 0.9 + 0.1) ;
        const rr = (R + 0.02) * Math.sin(a), yy = rimY + 0.06 + 0.48 * Math.cos(a);
        const m = new THREE.Mesh(nutGeo, nm); m.position.set(rr * Math.sin(phi), yy + 0.01, rr * Math.cos(phi));
        m.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); m.scale.set(0.6 + rnd(), 0.5 + rnd() * 0.6, 0.6 + rnd()); m.castShadow = true;
        (phi < Math.PI / 2 ? nutsWedge : nutsMain).add(m);
      }
      return buildLatheProduct({
        name: this.name,
        layers: [
          { key: 'waffle', title: 'Qarsildoq vafli konus', text: 'Oltinrang, qarsildoq vafli.', profile: coneP(0, rimY + 0.1), mat: MAT.waffle('diamond', 7, 5), anchor: [0.33, -0.55], side: -1, explode: 0 },
          { key: 'lining', title: 'Ichki shokolad qatlami', text: 'Vaflini namlikdan asraydi, qarsildoqligini saqlaydi.', profile: coneP(0.035, rimY + 0.1), mat: MAT.choc({ color: 0x3a1c0e }), anchor: [0.3, -0.25], side: 1, explode: 0.35 },
          { key: 'cap', title: 'Qora shokolad + yong‘oq', text: 'Premium qora shokolad siri, ustida maydalangan yong‘oq.', profile: capP, mat: MAT.choc({ color: 0x1f0e06 }), anchor: [0.35, rimY + 0.4], side: 1, explode: 1.3, disp: { amp: 0.014, freq: 6 }, extra: () => ({ main: nutsMain, wedge: nutsWedge }) },
          { key: 'plombir', title: 'Qaymoqli plombir', text: 'Boy, qaymoqli plombir — konusning yuragi.', profile: plombirP, mat: MAT.plombir(), anchor: [0.22, 0.1], side: -1, explode: 0.75 },
          { key: 'tip', title: 'Shokolad uchi', text: 'Konus tubidagi shirin shokolad — oxirgi luqma.', profile: tipP, mat: MAT.choc({ color: 0x2d150a }), anchor: [0.08, tip + 0.45], side: 1, explode: 0.15 },
        ],
        wrapper: { type: 'sleeve', art: 'goldblack', petals: 5, profile: [[0, tip - 0.06], [0.03, tip - 0.04], [R + 0.03, rimY + 0.02], [R + 0.05, rimY + 0.14], ...dome(R + 0.05, rimY + 0.14, 0.5, 12).slice(2)], artTop: 0.93, artBottom: 0.38, hinge: 0.05, bend: Math.PI * 1.05 },
      });
    },
  },
  stakanchik: {
    name: '«Vafli Stakanchik»', weight: '80 g', category: 'Vafli Konus',
    subtitle: 'Eng sevimli an’anaviy stakanchikdagi plombir',
    build() {
      const y0 = -0.62, y1 = 0.5;
      const cupP = [[0, y0], [0.33, y0], [0.37, y0 + 0.04], [0.48, y1 - 0.06], [0.505, y1 - 0.01], [0.49, y1 + 0.01], [0, y1 + 0.01]];
      const plP = [[0, y0 + 0.07], [0.3, y0 + 0.07], [0.43, y1 - 0.02], [0.44, y1 + 0.02], [0.3, y1 + 0.075], [0, y1 + 0.09]];
      const P = buildLatheProduct({
        name: this.name,
        layers: [
          { key: 'cup', title: 'Vafli stakan', text: 'Yupqa, qarsildoq vafli stakancha.', profile: cupP, mat: MAT.waffle('rings', 3, 0.9), anchor: [0.4, -0.3], side: -1, explode: 0 },
          { key: 'plombir', title: 'Plombir', text: 'Oq, qaymoqli an’anaviy plombir.', profile: plP, mat: MAT.plombir(), anchor: [0.2, 0.1], side: 1, explode: 0.7, disp: { amp: 0.018, freq: 9 } },
        ],
        wrapper: { type: 'lid', art: 'cupLid', R: 0.53, y: y1 + 0.1 },
      });
      return P;
    },
  },
  kremBrule: {
    name: 'Sandvich «Krem-Bryule»', weight: '80 g', category: 'Stakanli',
    subtitle: 'Pechenyelar orasidagi xushbo‘y krem-bryule',
    build() { return buildSandwich(this); },
  },
};

/* ---------------- sandwich (extruded slabs) ---------------- */
function halfRect(L, W, r, side) {
  // footprint half: x in [-L/2,0] (side -1) or [0,L/2] (side 1); rounded only at the outer end
  const s = new THREE.Shape(), h = W / 2, x0 = 0, x1 = side * L / 2;
  const sx = side;
  s.moveTo(x0, -h);
  s.lineTo(x1 - sx * r, -h);
  s.quadraticCurveTo(x1, -h, x1, -h + r);
  s.lineTo(x1, h - r);
  s.quadraticCurveTo(x1, h, x1 - sx * r, h);
  s.lineTo(x0, h);
  s.lineTo(x0, -h);
  return s;
}
class FlowPack {
  constructor({ L, W, H, art, inner, bottomMat }) {
    this.L = L; this.W = W; this.H = H; this.group = new THREE.Group();
    const Nx = 90, Nu = 40;
    const mk = (top) => {
      const g = new THREE.BufferGeometry(); const n = (Nx + 1) * (Nu + 1);
      const base = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [];
      const ext = L / 2 + 0.26;
      for (let i = 0; i <= Nx; i++) for (let j = 0; j <= Nu; j++) {
        const x = -ext + (i / Nx) * 2 * ext;
        const a = top ? Math.PI - (j / Nu) * Math.PI : Math.PI + (j / Nu) * Math.PI; // around (z,y)
        const pinch = 1 - sstep(L / 2 - 0.02, L / 2 + 0.2, Math.abs(x));
        // superellipse cross-section
        const ca = Math.cos(a), sa = Math.sin(a);
        const se = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.45);
        let z = (W / 2) * se(ca) * (1 + (1 - pinch) * 0.06);
        let y = (H / 2) * se(sa) * (0.06 + 0.94 * pinch);
        const q = i * (Nu + 1) + j;
        base[q * 3] = x; base[q * 3 + 1] = y; base[q * 3 + 2] = z;
        uv[q * 2] = i / Nx; uv[q * 2 + 1] = top ? j / Nu : 1 - j / Nu;
        if (i < Nx && j < Nu) { const A = q, B = q + 1, C = q + Nu + 1, D = C + 1; top ? idx.push(A, B, C, B, D, C) : idx.push(A, C, B, B, C, D); }
      }
      g.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      return { g, base };
    };
    this.top = mk(true); this.bot = mk(false);
    const tm = new THREE.Mesh(this.top.g, art), ti = new THREE.Mesh(this.top.g, inner);
    const bm = new THREE.Mesh(this.bot.g, bottomMat || art), bi = new THREE.Mesh(this.bot.g, inner);
    [tm, bm].forEach((m) => { m.castShadow = true; m.receiveShadow = true; });
    this.topG = new THREE.Group(); this.topG.add(tm, ti); this.botG = new THREE.Group(); this.botG.add(bm, bi);
    this.group.add(this.topG, this.botG);
  }
  set(t) {
    const peel = sstep(0, 0.7, t), fall = sstep(0.6, 1, t);
    const ext = this.L / 2 + 0.26, cr = 0.22, yTop = this.H / 2;
    const xh = ext - peel * (2 * ext + 0.9);
    const p = this.top.g.attributes.position.array, b = this.top.base;
    for (let q = 0; q < p.length; q += 3) {
      const x = b[q], y = b[q + 1], z = b[q + 2];
      if (peel > 0 && x > xh) {
        const th = (x - xh) / cr, h = yTop - y;
        p[q] = xh + (cr + h) * Math.sin(th); p[q + 1] = yTop + cr - (cr + h) * Math.cos(th); p[q + 2] = z;
      } else { p[q] = x; p[q + 1] = y; p[q + 2] = z; }
    }
    this.top.g.attributes.position.needsUpdate = true; this.top.g.computeVertexNormals(); this.top.g.computeBoundingSphere();
    this.topG.position.set(-fall * 1.2, fall * 1.6, -fall * 0.6); this.topG.rotation.z = fall * 0.9;
    this.botG.position.y = -fall * 1.4; this.botG.rotation.x = fall * 0.3;
    const o = 1 - sstep(0.78, 1, t);
    this.group.traverse((m) => { if (m.material) { m.material.transparent = o < 1; m.material.opacity = o; m.material.depthWrite = o > 0.6; } });
    this.group.visible = t < 0.999;
  }
}

function buildSandwich(meta) {
  const P = new Product({ name: meta.name, unwrapDur: 2.4 });
  const L = 1.8, W = 0.78;
  const wafer = () => { const m = MAT.waffle('grid', 1, 1); m.map.repeat.set(4.2, 4.2); m.bumpMap.repeat.set(4.2, 4.2); return m; };
  const spec = [
    { key: 'waferB', title: 'Vafli list (ost)', text: 'Qarsildoq vafli plastinka.', th: 0.07, inset: 0, mat: wafer(), explode: -0.35, bevel: true },
    { key: 'iceB', title: 'Krem-bryule muzqaymoq', text: 'Kuydirilgan shakar ta’mli mayin muzqaymoq.', th: 0.17, inset: 0.012, mat: MAT.plombir({ color: 0xf1dcb4, glow: 0x2a1a08 }), explode: -0.12 },
    { key: 'caramel', title: 'Super karamel', text: 'Ikki qavat muzqaymoq orasidagi karamel qatlami.', th: 0.055, inset: 0.05, mat: MAT.caramel(), explode: 0.08 },
    { key: 'iceT', title: 'Krem-bryule muzqaymoq', text: '', th: 0.17, inset: 0.012, mat: MAT.plombir({ color: 0xf1dcb4, glow: 0x2a1a08 }), explode: 0.28 },
    { key: 'waferT', title: 'Vafli list (ust)', text: 'Panjarali naqshli vafli.', th: 0.07, inset: 0, mat: wafer(), explode: 0.6, bevel: true },
  ];
  const total = spec.reduce((a, s) => a + s.th, 0);
  let y = -total / 2;
  P.halves = [new THREE.Group(), new THREE.Group()];
  P.body.add(...P.halves);
  spec.forEach((s, i) => {
    const lg = [];
    [-1, 1].forEach((side, hi) => {
      const shape = halfRect(L - s.inset * 2, W - s.inset * 2, 0.06, side);
      const g = new THREE.ExtrudeGeometry(shape, { depth: s.th, bevelEnabled: !!s.bevel, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 6 });
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, s.mat); m.position.y = y; m.castShadow = true; m.receiveShadow = true;
      const grp = new THREE.Group(); grp.add(m); P.halves[hi].add(grp); lg.push(grp);
    });
    const a = new THREE.Object3D(); a.position.set(0.0, y + s.th / 2, 0.12); P.halves[0].add(a);
    if (s.text) P.layers.push({ key: s.key, title: s.title, text: s.text, anchor: a, side: i % 2 ? 1 : -1, groups: lg, explode: s.explode });
    else P.layers.push({ key: s.key, groups: lg, explode: s.explode, hidden: true, anchor: a });
    y += s.th;
  });
  const art = artTexture('kremBrule', 2048, 1024);
  P.pack = new FlowPack({ L, W: W + 0.14, H: total + 0.16, art: MAT.wrapper(art, { roughness: 0.28 }), inner: MAT.foil() });
  P.root.add(P.pack.group);
  P.applyUnwrap = (t) => { P.pack.set(t); P.body.position.y = Math.sin(t * Math.PI) * 0.05; };
  P.applyCut = (t) => {
    const e = ease.inOut(t);
    P.halves[0].position.x = -e * 0.42; P.halves[1].position.x = e * 0.42;
    P.halves[0].rotation.y = -e * 0.55; P.halves[1].rotation.y = e * 0.55;
    P.halves[0].position.z = P.halves[1].position.z = e * 0.15;
  };
  P.applyExplode = (t) => { for (const L of P.layers) L.groups?.forEach((g) => (g.position.y = L.explode * t)); };
  P.apply();
  return P;
}

export function buildProduct(key) { const d = PRODUCTS[key]; const p = d.build(); p.key = key; p.meta = d; return p; }

/* ---------------- stage ---------------- */
export function createStage(container, o = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: o.alpha ?? true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, o.maxDpr ?? 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.exposure ?? 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  Object.assign(renderer.domElement.style, { width: '100%', height: '100%', display: 'block', touchAction: 'none' });

  const scene = new THREE.Scene();
  if (o.background) scene.background = new THREE.Color(o.background);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = o.envIntensity ?? 0.9;
  if (o.hdr !== false) {
    new RGBELoader().load(ASSET('hdr/' + (o.hdr ?? 'studio_small_09') + '.hdr'), (t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(t).texture; t.dispose();
      if (o.envRotation) scene.environmentRotation.set(0, o.envRotation, 0);
    });
  }

  const camera = new THREE.PerspectiveCamera(o.fov ?? 30, 1, 0.05, 100);
  camera.position.set(...(o.camPos ?? [0, 0.6, 7.2]));

  const key = new THREE.DirectionalLight(o.keyColor ?? 0xfff1de, o.key ?? 2.6);
  key.position.set(3.5, 6, 4.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 1; key.shadow.camera.far = 20;
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 }); key.shadow.radius = 6; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  const rim = new THREE.DirectionalLight(o.rimColor ?? 0xcfe2ff, o.rim ?? 2.0); rim.position.set(-4, 3, -5);
  const fill = new THREE.DirectionalLight(o.fillColor ?? 0xffe0f0, o.fill ?? 0.6); fill.position.set(-5, 1, 3);
  scene.add(key, rim, fill);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: o.shadow ?? 0.25 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = o.groundY ?? -2.1; ground.receiveShadow = true; scene.add(ground);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.07; controls.enablePan = false;
  controls.minDistance = o.minDist ?? 3.5; controls.maxDistance = o.maxDist ?? 11; controls.target.set(...(o.target ?? [0, 0, 0]));
  controls.minPolarAngle = 0.25; controls.maxPolarAngle = Math.PI * 0.62;
  if (o.zoom === false) controls.enableZoom = false;

  const size = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    // keep product framed on narrow screens
    camera.zoom = Math.min(1, (w / h) / (o.fitAspect ?? 0.8)); camera.updateProjectionMatrix();
  };
  new ResizeObserver(size).observe(container); size();

  const frames = [], products = [];
  const clock = new THREE.Clock();
  let render = () => renderer.render(scene, camera);
  const loop = () => {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    controls.update(); products.forEach((p) => p.update(dt)); frames.forEach((f) => f(dt, t));
    render();
  };
  renderer.setAnimationLoop(loop);

  // click (not drag) picking
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
  const pickHandlers = [];
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY, performance.now()]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down) return; const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]); const dtm = performance.now() - down[2]; down = null;
    if (moved > 7 || dtm > 600) return;
    const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const h of pickHandlers) { const hit = ray.intersectObjects(h.objects(), true).find((x) => x.object.visible && (x.object.material?.opacity ?? 1) > 0.3); if (hit) { h.cb(hit, e); break; } else if (h.miss) h.miss(e); }
  });
  // hover cursor
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!pickHandlers.length) return;
    const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const over = pickHandlers.some((h) => ray.intersectObjects(h.objects(), true).some((x) => x.object.visible));
    renderer.domElement.style.cursor = over ? 'pointer' : 'grab';
  });

  return {
    renderer, scene, camera, controls, key, rim, fill, ground, pmrem,
    onFrame: (f) => frames.push(f),
    pause: () => renderer.setAnimationLoop(null),
    resume: () => { clock.getDelta(); renderer.setAnimationLoop(loop); },
    add: (p) => { scene.add(p.root || p); if (p.update) products.push(p); return p; },
    remove: (p) => { scene.remove(p.root || p); const i = products.indexOf(p); if (i >= 0) products.splice(i, 1); },
    onPick: (objects, cb, miss) => pickHandlers.push({ objects: typeof objects === 'function' ? objects : () => objects, cb, miss }),
    setRender: (fn) => { render = fn; },
    resize: size,
  };
}

/* ---------------- labels (HTML overlay with leader lines) ---------------- */
export class Labels {
  constructor(container, camera, items, o = {}) {
    this.c = container; this.cam = camera; this.o = o; this.items = items.filter((i) => i.title && !i.hidden);
    this.el = document.createElement('div'); this.el.className = 'v3d-labels';
    Object.assign(this.el.style, { position: 'absolute', inset: '0', pointerEvents: 'none', opacity: '0', transition: 'opacity .5s' });
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); Object.assign(this.svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible' });
    this.el.appendChild(this.svg);
    this.nodes = this.items.map((it, i) => {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'); line.setAttribute('class', 'v3d-line'); line.setAttribute('fill', 'none'); this.svg.appendChild(line);
      const dot = document.createElement('div'); dot.className = 'v3d-dot'; dot.textContent = i + 1; Object.assign(dot.style, { position: 'absolute', transform: 'translate(-50%,-50%)' });
      const card = document.createElement('div'); card.className = 'v3d-card'; card.style.position = 'absolute';
      card.innerHTML = `<b>${String(i + 1).padStart(2, '0')}</b><p class="v3d-t">${it.title}</p>${it.text ? `<p class="v3d-x">${it.text}</p>` : ''}`;
      this.el.append(dot, card); return { it, line, dot, card };
    });
    container.appendChild(this.el); this.v = new THREE.Vector3(); this.shown = false;
  }
  show(on) { this.shown = on; this.el.style.opacity = on ? '1' : '0'; }
  update() {
    if (!this.shown) return;
    const w = this.c.clientWidth, h = this.c.clientHeight, narrow = w < 700;
    const placed = [];
    this.nodes.forEach((n) => {
      n.it.anchor.getWorldPosition(this.v); this.v.project(this.cam);
      const x = (this.v.x + 1) / 2 * w, y = (1 - this.v.y) / 2 * h;
      const side = narrow ? (x > w / 2 ? 1 : -1) : (n.it.side || 1);
      const off = this.o.offset ?? (narrow ? 60 : 150);
      let cx = side > 0 ? Math.max(x + off, w * 0.5 + (this.o.minGap ?? 120)) : Math.min(x - off, w * 0.5 - (this.o.minGap ?? 120));
      let cy = y;
      for (const p of placed) if (p.side === side && Math.abs(p.y - cy) < 74) cy = p.y + (cy >= p.y ? 74 : -74);
      placed.push({ side, y: cy });
      const cw = n.card.offsetWidth;
      cx = side > 0 ? Math.min(cx, w - cw - 12) : Math.max(cx, cw + 12);
      n.dot.style.left = x + 'px'; n.dot.style.top = y + 'px';
      n.card.style.top = cy + 'px'; n.card.style.left = (side > 0 ? cx : cx - cw) + 'px'; n.card.style.transform = 'translateY(-50%)';
      n.card.dataset.side = side;
      const ex = side > 0 ? cx - 6 : cx + 6;
      n.line.setAttribute('points', `${x},${y} ${x + (ex - x) * 0.35},${cy} ${ex},${cy}`);
    });
  }
}

/* ---------------- small helpers for pages ---------------- */
export function floatIdle(obj, t, amp = 0.06, speed = 1) { obj.position.y = Math.sin(t * speed * 1.3) * amp; obj.rotation.z = Math.sin(t * speed * 0.7) * 0.03; }
export const BRAND = {
  about: 'Vazira — 20 yildan beri faoliyat yuritayotgan muzqaymoq brendi.',
  tagline: 'Mehr bilan yaratilgan.',
  phone: '+998 71 290 8888', mobile: '+998 99 600 8888',
  address: 'Toshkent sh., Yashnobod tumani, Uysozlar ko‘chasi, 7-uy',
  site: 'vazira.uz',
  categories: [['Tayoqli', 16], ['Siroklar', 19], ['Vafli Konus', 9], ['Stakanli', 7], ['0,5 kg va 1 kg', 25], ['Polufabrikatlar', 10]],
};
