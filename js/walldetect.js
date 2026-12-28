// Uji dinding: mencari tiga kertas A4 tegak di dinding, lalu membaca tepinya sampai pecahan piksel.
// Bekerja pada kanal warna terkecil, sehingga kertas putih tetap menonjol di dinding berwarna.
import { components } from './detect.js';
import { PAPERS } from './wallcalc.js';

const WORK_MAX = 1600, RATIO = 297 / 210;

function minChannel(img) {
  const d = img.data, out = new Uint8Array(img.width * img.height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = Math.min(d[p], d[p + 1], d[p + 2]);
  return out;
}
export function pixels(bmp, sx, sy, sw, sh, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
  return minChannel(g.getImageData(0, 0, w, h));
}

/** Bidang terang berbentuk A4 tegak, dicari pada banyak ambang karena pencahayaan dinding tidak rata. */
export function candidates(gray, w, h, { minArea = 0.0004, limit = 14, shape = r => Math.abs(r / RATIO - 1) } = {}) {
  const list = [], mask = new Uint8Array(w * h);
  for (let th = 88; th <= 248; th += 8) {
    for (let i = 0; i < mask.length; i++) mask[i] = gray[i] >= th ? 1 : 0;
    for (const c of components(mask, w, h, minArea * w * h, 0.08 * w * h)) {
      const bw = c.maxx - c.minx + 1, bh = c.maxy - c.miny + 1;
      if (c.minx === 0 || c.miny === 0 || c.maxx === w - 1 || c.maxy === h - 1) continue; // terpotong
      const L = Math.sqrt(12 * c.vyy), W = Math.sqrt(12 * c.vxx);
      const err = shape(L / W), fill = c.area / (bw * bh);
      if (err > 0.1 || fill < 0.85) continue;
      const q = { cx: c.cx, cy: c.cy, L, W, lean: c.vxy / c.vyy, score: err + (1 - fill) };
      const same = list.findIndex(o => Math.hypot(o.cx - q.cx, o.cy - q.cy) < 0.2 * L);
      if (same < 0) list.push(q); else if (q.score < list[same].score) list[same] = q;
    }
  }
  return list.sort((a, b) => a.score - b.score).slice(0, limit).sort((a, b) => a.cy - b.cy);
}

/** Tiga bidang yang ukurannya mirip dan tersusun dari atas ke bawah. */
function bestTriple(c) {
  let best = null, bs = Infinity;
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) for (let k = j + 1; k < c.length; k++) {
    const t = [c[i], c[j], c[k]], Ls = t.map(q => q.L), mx = Math.max(...Ls), mn = Math.min(...Ls);
    if (mx / mn > 1.12 || t[1].cy - t[0].cy < mx || t[2].cy - t[1].cy < mx) continue;
    const xs = t.map(q => q.cx), side = (Math.max(...xs) - Math.min(...xs)) / mx;
    if (side > 1.5) continue;
    const s = t.reduce((a, q) => a + q.score, 0) + 3 * (mx / mn - 1) + 0.2 * side;
    if (s < bs) { bs = s; best = t; }
  }
  return best;
}

/** Garis x = a + b*t melalui titik-titik tepi, membuang yang menyimpang. */
function fitLine(ps) {
  let use = ps, r = null;
  for (let it = 0; it < 3; it++) {
    const n = use.length;
    if (n < 8) return null;
    const mt = use.reduce((s, p) => s + p.t, 0) / n, mv = use.reduce((s, p) => s + p.v, 0) / n;
    const b = use.reduce((s, p) => s + (p.t - mt) * (p.v - mv), 0) / use.reduce((s, p) => s + (p.t - mt) ** 2, 0);
    r = { a: mv - b * mt, b };
    const res = ps.map(p => Math.abs(p.v - r.a - r.b * p.t)), med = [...res].sort((x, y) => x - y)[ps.length >> 1];
    use = ps.filter((_, i) => res[i] <= Math.max(0.5, 3 * med));
  }
  return r;
}

/** Baca keempat tepi pada foto ukuran penuh; hasilnya titik tengah tepi atas dan tepi bawah. */
export function refine(bmp, q, k) {
  const cx = q.cx / k, cy = q.cy / k, L = q.L / k, W = q.W / k;
  const R = Math.max(5, 0.05 * L), pad = R + 4 + Math.abs(q.lean) * L;
  const x0 = Math.max(0, Math.floor(cx - W / 2 - pad)), y0 = Math.max(0, Math.floor(cy - L / 2 - pad));
  const w = Math.min(bmp.width, Math.ceil(cx + W / 2 + pad)) - x0, h = Math.min(bmp.height, Math.ceil(cy + L / 2 + pad)) - y0;
  const gray = pixels(bmp, x0, y0, w, h, w, h);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? NaN : gray[y * w + x];
  const ox = cx - x0, oy = cy - y0;
  // vertical = tepi kiri/kanan. sgn = arah keluar kertas. Posisi memakai pusat piksel + 0,5.
  const edge = (vertical, sgn) => {
    const half = (vertical ? W : L) / 2, span = (vertical ? L : W) * 0.4, rows = [];
    for (let t = Math.ceil(-span); t <= span; t++) {
      const mid = vertical ? ox + sgn * half + q.lean * t : oy + sgn * half - q.lean * t;
      const fixed = Math.round((vertical ? oy : ox) + t - 0.5);
      const val = i => vertical ? at(i, fixed) : at(fixed, i);
      rows.push({ fixed, mid: Math.floor(mid), grad: i => (val(i - 1) - val(i + 1)) * sgn }); // terang di dalam, gelap di luar
    }
    // Rata-rata sepanjang tepi, dari dalam ke luar: puncak pertama yang jelas adalah tepi kertas.
    // Puncak berikutnya (lantai, lis, tepi karton) tidak boleh menang walaupun lebih kuat.
    const n = Math.ceil(R), prof = [];
    for (let o = -n; o <= n; o++) {
      let sum = 0, m = 0;
      for (const r of rows) { const v = r.grad(r.mid + sgn * o); if (Number.isFinite(v)) { sum += v; m++; } }
      prof.push(m > rows.length / 2 ? sum / m : 0);
    }
    const top = Math.max(...prof);
    if (top < 3) return null;
    const pk = prof.findIndex((v, i) => i > 0 && v >= Math.max(3, 0.12 * top) && v >= prof[i - 1] && v > (prof[i + 1] ?? 0));
    if (pk < 0) return null;
    const ps = [];
    for (const r of rows) {
      const c = r.mid + sgn * (pk - n);
      let bi = c, bg = 0;
      for (let i = c - 1; i <= c + 1; i++) { const v = r.grad(i); if (v > bg) { bg = v; bi = i; } }
      const g0 = r.grad(bi - 1), g2 = r.grad(bi + 1), den = g0 - 2 * bg + g2;
      if (bg <= 0 || !(den < 0)) continue;
      ps.push({ t: r.fixed + 0.5, v: bi + 0.5 + Math.max(-1, Math.min(1, 0.5 * (g0 - g2) / den)) });
    }
    return ps.length > span ? fitLine(ps) : null;
  };
  const l = edge(true, -1), r = edge(true, 1), t = edge(false, -1), b = edge(false, 1);
  if (!l || !r || !t || !b) return null;
  const cross = (v, hz) => { const y = (hz.a + hz.b * v.a) / (1 - hz.b * v.b); return { x: v.a + v.b * y, y }; };
  const mid = hz => { const p = cross(l, hz), s = cross(r, hz); return { x: x0 + (p.x + s.x) / 2, y: y0 + (p.y + s.y) / 2, src: 'a4' }; };
  return [mid(t), mid(b)];
}

/** Foto diperkecil untuk mencari kertas; k = perbandingan terhadap foto asli. */
export function workGray(bmp) {
  const k = Math.min(1, WORK_MAX / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  return { gray: pixels(bmp, 0, 0, bmp.width, bmp.height, w, h), w, h, k };
}

/** @returns {{points:Object, found:number}} titik tepi kertas dalam piksel foto asli */
export function detectWall(bmp) {
  const { gray, w, h, k } = workGray(bmp), t = bestTriple(candidates(gray, w, h));
  const points = {}; let found = 0;
  if (t) PAPERS.forEach((p, i) => {
    const e = refine(bmp, t[i], k);
    if (e) { points[p.a] = e[0]; points[p.b] = e[1]; found++; }
  });
  return { points, found };
}
