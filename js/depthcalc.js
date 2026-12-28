// Uji kedalaman: hitungan murni (tanpa layar). Sama dengan lembar Model_Kedalaman_8_Kertas.xlsx.
// Model: jarak lensa ke kertas = K / panjang kertas di foto (piksel).
import { PAPER_MM } from './wallcalc.js';

export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
export const BUILD = ['A', 'C', 'E', 'G']; // membentuk K
export const TEST = ['B', 'D', 'F', 'H'];  // hanya menguji model

export const DEPTH_POINTS = LETTERS.flatMap(l => [
  { id: l + '1', label: l + ' ↑', name: `Kertas ${l}, tengah tepi atas` },
  { id: l + '2', label: l + ' ↓', name: `Kertas ${l}, tengah tepi bawah` },
]);
export const PAIR_POINTS = [
  { id: 'T1', label: 'tangan ↑', name: 'Kertas TANGAN, tengah tepi atas' },
  { id: 'T2', label: 'tangan ↓', name: 'Kertas TANGAN, tengah tepi bawah' },
  { id: 'K1', label: 'kaki ↑', name: 'Kertas KAKI, tengah tepi atas' },
  { id: 'K2', label: 'kaki ↓', name: 'Kertas KAKI, tengah tepi bawah' },
];

const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
export const lengthPx = (pts, key) => {
  const a = pts[key + '1'], b = pts[key + '2'], d = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  return d > 0 ? d : null;
};

/** Garis 1 = kertas depan di kiri foto, garis 2 = di kanan. null bila belum cukup titik. */
export function lineOf(pts) {
  const ls = LETTERS.filter(l => lengthPx(pts, l));
  if (ls.length < 2) return null;
  return pts[ls[0] + '1'].x < pts[ls[ls.length - 1] + '1'].x ? 1 : 2;
}

/** Jarak tiap kertas dari lensa. mode 'antar': isian A dari lensa, isian lain dari kertas sebelumnya. */
export function distances(input, mode) {
  const out = {};
  let sum = 0;
  for (const l of LETTERS) {
    const v = input[l] > 0 ? input[l] : null;
    if (mode === 'antar') { sum = v == null || sum == null ? null : sum + v; out[l] = sum; } else out[l] = v;
  }
  return out;
}

/** Foto hanya boleh digabung bila ukuran pikselnya sama, karena K ikut berubah bersama ukuran foto. */
export const sameSize = (a, b) => a.w === b.w && a.h === b.h;

/**
 * photos: [{ points, w, h }]. Foto yang ukurannya berbeda dari foto pertama tidak ikut dihitung (skipped).
 * Piksel tiap kertas = rata-rata garis 1 dan garis 2, supaya pengaruh HP yang sedikit menoleh saling menghapus.
 */
export function computeDepth(dist, photos) {
  const used = photos.filter(p => sameSize(p, photos[0]));
  const rows = LETTERS.map((l, i) => {
    const by = { 1: [], 2: [] };
    for (const p of used) { const v = lengthPx(p.points, l), g = lineOf(p.points) ?? 1; if (v) by[g].push(v); }
    const px = mean([mean(by[1]), mean(by[2])].filter(v => v != null)), d = dist[l] ?? null, prev = i ? dist[LETTERS[i - 1]] ?? null : null;
    return { l, build: BUILD.includes(l), dist: d, gap: d != null && prev != null ? d - prev : null, px, prod: px && d ? px * d : null, model: null, err: null };
  });
  const K = mean(rows.filter(r => r.build && r.prod).map(r => r.prod));
  for (const r of rows) if (K && r.px) { r.model = K / r.px; if (r.dist != null) r.err = r.model - r.dist; }
  const test = rows.filter(r => !r.build && r.err != null), pairs = [];
  for (let i = 0; i < test.length; i++) for (let j = i + 1; j < test.length; j++) {
    const real = test[j].dist - test[i].dist, model = test[j].model - test[i].model;
    pairs.push({ a: test[i].l, b: test[j].l, real, model, err: model - real });
  }
  const abs = test.map(r => Math.abs(r.err)), ds = rows.map(r => r.dist).filter(v => v != null);
  return {
    rows, K, nBuild: rows.filter(r => r.build && r.prod).length, pairs, lines: [...new Set(used.map(p => lineOf(p.points)).filter(Boolean))], used: used.length, skipped: photos.length - used.length,
    size: used[0] ? { w: used[0].w, h: used[0].h } : null,
    meanErr: mean(abs), maxErr: abs.length ? Math.max(...abs) : null, pairErr: mean(pairs.map(p => Math.abs(p.err))),
    ordered: ds.every((v, i) => !i || v > ds[i - 1]), min: ds.length ? Math.min(...ds) : null, max: ds.length ? Math.max(...ds) : null,
  };
}

/**
 * Jarak satu kertas pada peserta. tilt (derajat): + bila ujung atas lebih dekat ke kamera.
 * v = letak tengah kertas dari tengah foto (piksel), + bila di atas tengah.
 */
export function paperDistance(K, px, tilt = 0, v = 0) {
  if (!K || !px) return null;
  const t = (tilt || 0) * Math.PI / 180;
  return K / px * (Math.cos(t) + v * PAPER_MM / K * Math.sin(t));
}

/** Beda kedalaman kertas tangan dan kaki; + berarti kertas kaki lebih jauh dari kamera. */
export function computePair(model, rec) {
  const one = (key, tilt) => {
    const px = lengthPx(rec.points, key), a = rec.points[key + '1'], b = rec.points[key + '2'];
    const d = paperDistance(model.K, px, tilt, a && b ? rec.h / 2 - (a.y + b.y) / 2 : 0);
    return { px, dist: d, scale: d ? d * PAPER_MM / model.K : null };
  };
  const ok = !model.size || sameSize(model.size, rec);
  const hand = one('T', rec.tilt_hand), foot = one('K', rec.tilt_foot);
  if (!ok) { hand.dist = foot.dist = hand.scale = foot.scale = null; }
  const diff = hand.dist != null && foot.dist != null ? foot.dist - hand.dist : null;
  const inRange = diff == null || model.min == null ? null : Math.min(hand.dist, foot.dist) >= model.min && Math.max(hand.dist, foot.dist) <= model.max;
  return { hand, foot, diff, inRange, sizeOk: ok };
}
