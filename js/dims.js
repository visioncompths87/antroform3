// Definisi 13 dimensi dan perhitungannya dari titik di foto. Satuan keluaran: mm.
// Skala: 297 mm dibagi panjang kertas A4 di foto (piksel).

export const A4_MM = 297;

// Titik per jenis foto. Tidak ada stiker di badan: letak awal dari pose dan siluet, lalu diperiksa di layar penandaan.
// Id tetap sama dengan versi lama supaya data lama tetap terbaca. depth = hanya untuk membaca jarak titik ke kamera
// samping (koreksi jarak), tidak ikut diukur, dan boleh tidak ada pada foto lama.
export const POINTS = {
  side: [
    { id: 'A4a', label: 'Kertas atas', name: 'Ujung atas kertas di kaki' },
    { id: 'A4b', label: 'Kertas bawah', name: 'Ujung bawah kertas di kaki' },
    { id: 'FL1', label: 'Lantai 1', name: 'Lantai (penanda biru 1)' },
    { id: 'FL2', label: 'Lantai 2', name: 'Lantai (penanda biru 2)' },
    { id: 'SD1', label: 'Bangku 1', name: 'Dudukan (penanda biru 1)' },
    { id: 'SD2', label: 'Bangku 2', name: 'Dudukan (penanda biru 2)' },
    { id: 'S8', label: 'Popliteal', name: 'Lipatan belakang lutut kanan' },
    { id: 'S7', label: 'Depan lutut', name: 'Titik terdepan lutut kanan' },
    { id: 'S6', label: 'Atas lutut', name: 'Puncak lutut kanan' },
    { id: 'S9', label: 'Paha', name: 'Titik tertinggi paha kanan' },
    { id: 'BUT', label: 'Bokong', name: 'Bokong terbelakang' },
    { id: 'S3', label: 'Siku', name: 'Bawah siku kanan' },
    { id: 'S1', label: 'Bahu', name: 'Akromion kanan (ujung tulang bahu)' },
    { id: 'EYE', label: 'Mata', name: 'Sudut luar mata' },
    { id: 'VTX', label: 'Kepala', name: 'Puncak kepala' },
  ],
  front: [
    { id: 'A4a', label: 'Kertas atas', name: 'Ujung atas kertas di lengan' },
    { id: 'A4b', label: 'Kertas bawah', name: 'Ujung bawah kertas di lengan' },
    { id: 'S1', label: 'Bahu ka', name: 'Akromion kanan (ujung tulang bahu)' },
    { id: 'S2', label: 'Bahu ki', name: 'Akromion kiri (ujung tulang bahu)' },
    { id: 'DLR', label: 'Lengan ka', name: 'Sisi terluar otot bahu kanan' },
    { id: 'DLL', label: 'Lengan ki', name: 'Sisi terluar otot bahu kiri' },
    { id: 'S4', label: 'Siku ka', name: 'Sisi luar siku kanan' },
    { id: 'S5', label: 'Siku ki', name: 'Sisi luar siku kiri' },
    { id: 'HPR', label: 'Pinggul ka', name: 'Sisi pinggul kanan' },
    { id: 'HPL', label: 'Pinggul ki', name: 'Sisi pinggul kiri' },
    { id: 'ZK', label: 'Kertas kaki', name: 'Tepi kertas di kaki kanan (untuk koreksi jarak)', depth: true },
    { id: 'ZL', label: 'Lutut', name: 'Tengah lutut kanan (untuk koreksi jarak)', depth: true },
    { id: 'ZM', label: 'Mata ka', name: 'Mata kanan (untuk koreksi jarak)', depth: true },
    { id: 'ZP', label: 'Tengah kepala', name: 'Tengah kepala (untuk koreksi jarak)', depth: true },
  ],
};
export const labelOf = (view, id) => POINTS[view].find(d => d.id === id)?.label ?? id;

// d = nomor dimensi (sama dengan gambar 13 dimensi)
export const DIMS = [
  { d: 1, key: 'tinggi_popliteal', name: 'Tinggi popliteal', view: 'side', fn: 'perp', p: 'S8', line: ['FL1', 'FL2'] },
  { d: 2, key: 'panjang_bokong_popliteal', name: 'Panjang bokong–popliteal', view: 'side', fn: 'along', a: 'BUT', b: 'S8', line: ['FL1', 'FL2'] },
  { d: 3, key: 'panjang_bokong_lutut', name: 'Panjang bokong–lutut', view: 'side', fn: 'along', a: 'BUT', b: 'S7', line: ['FL1', 'FL2'] },
  { d: 4, key: 'tinggi_lutut', name: 'Tinggi lutut', view: 'side', fn: 'perp', p: 'S6', line: ['FL1', 'FL2'] },
  { d: 5, key: 'tebal_paha', name: 'Tebal paha', view: 'side', fn: 'perp', p: 'S9', line: ['SD1', 'SD2'] },
  { d: 6, key: 'tinggi_siku_duduk', name: 'Tinggi siku duduk', view: 'side', fn: 'perp', p: 'S3', line: ['SD1', 'SD2'] },
  { d: 7, key: 'tinggi_bahu_duduk', name: 'Tinggi bahu duduk', view: 'side', fn: 'perp', p: 'S1', line: ['SD1', 'SD2'] },
  { d: 8, key: 'tinggi_mata_duduk', name: 'Tinggi mata duduk', view: 'side', fn: 'perp', p: 'EYE', line: ['SD1', 'SD2'] },
  { d: 9, key: 'tinggi_duduk', name: 'Tinggi duduk', view: 'side', fn: 'perp', p: 'VTX', line: ['SD1', 'SD2'] },
  { d: 10, key: 'lebar_pinggul_duduk', name: 'Lebar pinggul duduk', view: 'front', fn: 'dist', a: 'HPR', b: 'HPL' },
  { d: 11, key: 'lebar_bahu_biakromial', name: 'Lebar bahu (biakromial)', view: 'front', fn: 'dist', a: 'S1', b: 'S2' },
  { d: 12, key: 'lebar_bahu_bideltoid', name: 'Lebar bahu (bideltoid)', view: 'front', fn: 'dist', a: 'DLR', b: 'DLL' },
  { d: 13, key: 'lebar_antarsiku', name: 'Lebar antarsiku', view: 'front', fn: 'dist', a: 'S4', b: 'S5' },
];

const ok = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && !p.missing;

export function scaleMmPerPx(pts) {
  const a = pts.A4a, b = pts.A4b;
  if (!ok(a) || !ok(b)) return null;
  const px = Math.hypot(a.x - b.x, a.y - b.y);
  return px > 20 ? { k: A4_MM / px, a4px: px } : null;
}

function lineOf(p1, p2) {
  const dx = p2.x - p1.x, dy = p2.y - p1.y, L = Math.hypot(dx, dy) || 1;
  return { p: p1, ux: dx / L, uy: dy / L };
}
const perp = (q, l) => Math.abs((q.x - l.p.x) * l.uy - (q.y - l.p.y) * l.ux);
const along = (a, b, l) => Math.abs((b.x - a.x) * l.ux + (b.y - a.y) * l.uy);

/**
 * Hitung dimensi satu jenis foto. Mengembalikan {dims:{key: mm | null}, scale}.
 * opts.refMarkerMm: sisi penanda biru (mm). Penanda lantai ditempel tegak dengan tepi bawah di lantai
 * (pusatnya setengah sisi di atas lantai); penanda dudukan ditempel di sisi dudukan dengan tepi atas rata
 * permukaan dudukan (pusatnya setengah sisi di bawah dudukan). Koreksi hanya dipakai bila titik garis berasal
 * dari penanda yang terdeteksi (ref = true).
 */
export function computeDims(view, pts, opts = {}) {
  const half = (opts.refMarkerMm ?? 25) / 2;
  const s = scaleMmPerPx(pts), out = {};
  for (const D of DIMS.filter(x => x.view === view)) {
    let px = null;
    if (s) {
      if (D.fn === 'dist' && ok(pts[D.a]) && ok(pts[D.b])) px = Math.hypot(pts[D.a].x - pts[D.b].x, pts[D.a].y - pts[D.b].y);
      if ((D.fn === 'perp' || D.fn === 'along') && ok(pts[D.line[0]]) && ok(pts[D.line[1]])) {
        const l = lineOf(pts[D.line[0]], pts[D.line[1]]);
        if (D.fn === 'perp' && ok(pts[D.p])) px = perp(pts[D.p], l);
        if (D.fn === 'along' && ok(pts[D.a]) && ok(pts[D.b])) px = along(pts[D.a], pts[D.b], l);
      }
    }
    let mm = px == null ? null : px * s.k;
    if (mm != null && D.fn === 'perp') {
      const isRef = pts[D.line[0]]?.ref && pts[D.line[1]]?.ref;
      if (isRef) mm += D.line[0] === 'FL1' ? half : -half;
    }
    out[D.key] = mm == null ? null : Math.round(mm * 10) / 10;
  }
  return { dims: out, scale: s };
}

// ---------- koreksi jarak untuk 4 dimensi yang titiknya tidak sebidang dengan kertas kaki ----------
export const DEPTH_DIMS = ['panjang_bokong_popliteal', 'panjang_bokong_lutut', 'tinggi_mata_duduk', 'tinggi_duduk'];
// Tanpa stiker, letak akromion hanya perkiraan dari foto (tulangnya tidak terlihat).
export const ACROMION_DIMS = ['tinggi_bahu_duduk', 'lebar_bahu_biakromial'];

/**
 * Skala di titik = skala kertas x (jarak titik ke kamera / jarak kertas ke kamera).
 * Jarak kamera ke tengah bangku dari meteran; letak kiri-kanan titik (s) dibaca dari foto depan, letak depan-belakang (d)
 * dari foto samping. Anggapan: kedua kamera mengarah ke tengah bangku, HP datar, dan penanda lantai serta bangku
 * sebidang dengan kertas kaki.
 * @param side,front {points,w,h,distance} distance dalam mm (null bila belum diisi)
 * @returns {{dims:Object|null, reason:string|null, s:Object}} dims: mm terkoreksi untuk DEPTH_DIMS
 */
export function correctedDims(side, front, opts = {}) {
  const no = reason => ({ dims: null, reason });
  if (!side || !front) return no('perlu foto samping dan foto depan');
  if (!(side.distance > 0) || !(front.distance > 0)) return no('jarak kamera belum diisi');
  const A = side.points, B = front.points, raw = computeDims('side', A, opts), kA = raw.scale?.k, kB = scaleMmPerPx(B)?.k;
  if (!kA || !kB) return no('kertas belum ditandai di kedua foto');
  if (!['ZK', 'ZL', 'ZM', 'ZP', 'HPR', 'HPL'].every(i => ok(B[i])) || !['BUT', 'S1', 'S7', 'S8', 'EYE', 'VTX'].every(i => ok(A[i]))) return no('titik jarak belum ada; buka Periksa titik foto depan, lalu Deteksi ulang');
  if (['A4a', 'A4b', 'ZK', 'ZL', 'ZM', 'ZP'].some(i => B[i].src === 'perkiraan') || A.A4a.src === 'perkiraan' || A.A4b.src === 'perkiraan') return no('kertas atau titik jarak masih perkiraan; periksa dulu');
  const f = Math.sign(A.S7.x - A.BUT.x) || 1;
  const d = p => f * (p.x - side.w / 2) * kA; // mm ke depan dari tengah bangku
  const dArm = d(A.S1); // kertas lengan sejajar bahu
  // mm ke kanan peserta (kiri gambar foto depan); benda yang lebih dekat ke kamera depan tampak lebih besar
  const sOf = (x, dp) => (front.w / 2 - x) * kB * (front.distance - dp) / (front.distance - dArm);
  const s = {
    kertas: sOf(B.ZK.x, d({ x: (A.A4a.x + A.A4b.x) / 2 })),
    lutut: sOf(B.ZL.x, d(A.S7)), mata: sOf(B.ZM.x, d(A.EYE)), kepala: sOf(B.ZP.x, d(A.VTX)),
    bokong: sOf((B.HPR.x + (B.HPR.x + B.HPL.x) / 2) / 2, dArm), // tengah belahan bokong kanan
  };
  const r = k => (side.distance - s[k]) / (side.distance - s.kertas); // perbandingan jarak titik dan kertas
  // selisih ukuran = jarak titik dari tengah foto (tempat sumbu kamera) x (r - 1)
  const up = p => (side.h / 2 - p.y) * kA, D = raw.dims, dims = {};
  const add = (key, v) => { dims[key] = D[key] == null ? null : Math.round((D[key] + v) * 10) / 10; };
  const but = d(A.BUT) * (r('bokong') - 1);
  add('panjang_bokong_popliteal', d(A.S8) * (r('lutut') - 1) - but);
  add('panjang_bokong_lutut', d(A.S7) * (r('lutut') - 1) - but);
  add('tinggi_mata_duduk', up(A.EYE) * (r('mata') - 1));
  add('tinggi_duduk', up(A.VTX) * (r('kepala') - 1));
  return { dims, reason: null, s };
}
