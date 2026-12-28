// Definisi 13 dimensi dan perhitungannya dari titik di foto. Satuan keluaran: mm.
// Skala: 297 mm dibagi panjang kertas A4 di foto (piksel).

export const A4_MM = 297;

// Titik per jenis foto. src menentukan cara deteksi otomatis.
export const POINTS = {
  side: [
    { id: 'A4a', name: 'Ujung atas kertas A4', kind: 'a4' },
    { id: 'A4b', name: 'Ujung bawah kertas A4', kind: 'a4' },
    { id: 'FL1', name: 'Lantai (penanda biru 1)', kind: 'ref' },
    { id: 'FL2', name: 'Lantai (penanda biru 2)', kind: 'ref' },
    { id: 'SD1', name: 'Dudukan (penanda biru 1)', kind: 'ref' },
    { id: 'SD2', name: 'Dudukan (penanda biru 2)', kind: 'ref' },
    { id: 'S1', name: 'S1 Akromion kanan', kind: 'sticker' },
    { id: 'S3', name: 'S3 Bawah siku kanan', kind: 'sticker' },
    { id: 'S6', name: 'S6 Puncak lutut kanan', kind: 'sticker' },
    { id: 'S7', name: 'S7 Depan lutut kanan', kind: 'sticker' },
    { id: 'S8', name: 'S8 Sisi lutut, setinggi lipatan popliteal', kind: 'sticker' },
    { id: 'S9', name: 'S9 Puncak paha kanan', kind: 'sticker' },
    { id: 'EYE', name: 'Sudut luar mata', kind: 'pose' },
    { id: 'VTX', name: 'Puncak kepala', kind: 'silhouette' },
    { id: 'BUT', name: 'Bokong terbelakang', kind: 'silhouette' },
  ],
  front: [
    { id: 'A4a', name: 'Ujung atas kertas A4', kind: 'a4' },
    { id: 'A4b', name: 'Ujung bawah kertas A4', kind: 'a4' },
    { id: 'S1', name: 'S1 Akromion kanan', kind: 'sticker' },
    { id: 'S2', name: 'S2 Akromion kiri', kind: 'sticker' },
    { id: 'S4', name: 'S4 Sisi luar siku kanan', kind: 'sticker' },
    { id: 'S5', name: 'S5 Sisi luar siku kiri', kind: 'sticker' },
    { id: 'HPR', name: 'Sisi pinggul kanan', kind: 'silhouette' },
    { id: 'HPL', name: 'Sisi pinggul kiri', kind: 'silhouette' },
    { id: 'DLR', name: 'Sisi bahu (deltoid) kanan', kind: 'silhouette' },
    { id: 'DLL', name: 'Sisi bahu (deltoid) kiri', kind: 'silhouette' },
  ],
};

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
