// Uji kedalaman: mencari 8 kertas yang segaris, dan menempelkan titik yang diketuk ke tepi kertas.
import { workGray, pixels, candidates, refine } from './walldetect.js';
import { LETTERS } from './depthcalc.js';

/**
 * Kertas yang berdiri pada satu garis lurus memberi pola pasti di foto: panjang kertas dan tinggi letaknya
 * berubah lurus terhadap posisi mendatar. Benda putih lain jarang memenuhi pola itu.
 */
function alignedSet(c) {
  let best = [], bs = Infinity;
  for (let i = 0; i < c.length; i++) for (let j = 0; j < c.length; j++) {
    const p = c[i], q = c[j], dx = q.cx - p.cx;
    if (dx < p.W) continue;
    const R = (p.L / p.W + q.L / q.W) / 2, fit = [];
    for (const o of c) {
      const t = (o.cx - p.cx) / dx, L = p.L + t * (q.L - p.L), y = p.cy + t * (q.cy - p.cy);
      const e = Math.abs(o.L / L - 1);
      if (L > 0 && e < 0.06 && Math.abs(o.cy - y) < 0.2 * L && Math.abs(o.L / o.W / R - 1) < 0.15) fit.push({ o, e: e + Math.abs(o.cy - y) / L });
    }
    fit.sort((a, b) => a.e - b.e);
    const use = fit.slice(0, 8), s = use.reduce((a, f) => a + f.e, 0);
    if (use.length > best.length || (use.length === best.length && s < bs)) { best = use.map(f => f.o); bs = s; }
  }
  return best;
}

/** Bila kurang dari 8 terbaca, huruf dicocokkan lewat jarak: panjang x jarak harus hampir tetap. */
function matchLetters(ls, dist) {
  if (ls.length === 8) return LETTERS;
  if (ls.length < 3 || LETTERS.some(l => !(dist[l] > 0))) return null;
  let best = null, bs = Infinity, second = Infinity;
  const go = (from, pick) => {
    if (pick.length === ls.length) {
      const p = pick.map((l, i) => dist[l] * ls[i]), m = p.reduce((a, v) => a + v, 0) / p.length;
      const s = Math.max(...p.map(v => Math.abs(v / m - 1)));
      if (s < bs) { second = bs; bs = s; best = pick; } else if (s < second) second = s;
      return;
    }
    for (let i = from; i < 8; i++) go(i + 1, [...pick, LETTERS[i]]);
  };
  go(0, []);
  return bs < 0.02 && second > 1.5 * bs ? best : null; // ragu-ragu: serahkan ke pengguna
}

/** @returns {{points:Object, found:number, labelled:boolean}} */
export function detectDepth(bmp, dist = {}) {
  const { gray, w, h, k } = workGray(bmp);
  const c = candidates(gray, w, h, { minArea: 0.00015, limit: 40, shape: r => r > 1.25 && r < 4.2 ? 0 : 1 });
  // tepi dibaca dulu pada foto asli, baru diurutkan dari kertas terbesar (paling depan)
  const set = alignedSet(c).map(q => ({ x: q.cx, L: q.L, e: refine(bmp, q, k) })).filter(q => q.e).sort((a, b) => a.x - b.x);
  const points = {};
  if (set.length < 2) return { points, found: 0, labelled: false };
  if (set[0].L < set[set.length - 1].L) set.reverse();
  const names = matchLetters(set.map(q => Math.hypot(q.e[0].x - q.e[1].x, q.e[0].y - q.e[1].y)), dist);
  if (names) set.forEach((q, i) => { points[names[i] + '1'] = q.e[0]; points[names[i] + '2'] = q.e[1]; });
  return { points, found: set.length, labelled: !!names };
}

/**
 * Tempelkan titik ketukan ke tepi atas (top) atau bawah kertas, dan ke tengah lebarnya.
 * tol = jangkauan cari (piksel foto). Bila tepi tidak jelas, titik dikembalikan apa adanya.
 */
export function snapEdge(bmp, p, top, tol) {
  const R = Math.round(Math.max(8, Math.min(60, tol))), half = 160, B = 12;
  const x0 = Math.round(p.x) - half, y0 = Math.round(p.y) - R - B, w = 2 * half + 1, h = 2 * (R + B) + 1;
  const g = pixels(bmp, x0, y0, w, h, w, h), dir = top ? 1 : -1; // arah ke dalam kertas
  const row = (y, x = half, n = 4) => { let s = 0; for (let i = -n; i <= n; i++) s += g[y * w + x + i]; return s / (2 * n + 1); };
  const grad = y => (row(y + dir) + row(y + 2 * dir) - row(y - dir) - row(y - 2 * dir)) / 2;
  let by = 0, bs = 0;
  for (let y = B; y < h - B; y++) { const s = grad(y) * (1 - 0.5 * Math.abs(y - R - B) / R); if (s > bs) { bs = s; by = y; } }
  if (grad(by) < 10) return p;
  const a = grad(by - 1), b = grad(by), c = grad(by + 1), den = a - 2 * b + c;
  const y = y0 + by + 0.5 + (den < 0 ? Math.max(-1, Math.min(1, 0.5 * (a - c) / den)) : 0);
  // tengah lebar kertas, dibaca pada baris sedikit di dalam tepi
  const yi = by + 6 * dir, mid = (row(yi) + row(by - 6 * dir)) / 2;
  const walk = s => { for (let i = 1; i < half - 2; i++) if (row(yi, half + s * i, 1) < mid) return i; return null; };
  const l = walk(-1), r = walk(1);
  return { x: l && r ? Math.round(p.x) + 0.5 + (r - l) / 2 : p.x, y, snapped: true };
}
