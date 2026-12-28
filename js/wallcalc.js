// Uji dinding: hitungan murni (tanpa layar), dipakai di layar, ekspor, dan pengujian.
export const PAPER_MM = 297;   // sisi panjang kertas A4, dipasang tegak
export const LIMIT_PCT = 1;    // beda antarkertas di bawah nilai ini dianggap seragam

export const WALL_POINTS = [
  { id: 'KA1', label: 'atas ↑', name: 'Kertas ATAS, tengah tepi atas' },
  { id: 'KA2', label: 'atas ↓', name: 'Kertas ATAS, tengah tepi bawah' },
  { id: 'KT1', label: 'tengah ↑', name: 'Kertas TENGAH, tengah tepi atas' },
  { id: 'KT2', label: 'tengah ↓', name: 'Kertas TENGAH, tengah tepi bawah' },
  { id: 'KB1', label: 'bawah ↑', name: 'Kertas BAWAH, tengah tepi atas' },
  { id: 'KB2', label: 'bawah ↓', name: 'Kertas BAWAH, tengah tepi bawah' },
  { id: 'P1', label: 'titik 1', name: 'Titik 1 yang diukur' },
  { id: 'P2', label: 'titik 2', name: 'Titik 2 yang diukur' },
];
export const PAPERS = [
  { key: 'atas', name: 'Atas', a: 'KA1', b: 'KA2' },
  { key: 'tengah', name: 'Tengah', a: 'KT1', b: 'KT2' },
  { key: 'bawah', name: 'Bawah', a: 'KB1', b: 'KB2' },
];

const dist = (p, q) => (p && q) ? Math.hypot(p.x - q.x, p.y - q.y) : null;

/**
 * papers    : panjang (px) dan skala (mm/px) tiap kertas; null bila belum ditandai
 * spreadPct : (terpanjang - terpendek) / terpendek x 100; null bila belum lengkap tiga kertas
 * k         : skala rata-rata = 297 / rata-rata panjang ketiga kertas; null bila belum lengkap
 * mm        : jarak titik 1 ke titik 2 = piksel x k
 */
export function computeWall(pts) {
  const papers = PAPERS.map(p => {
    const d = dist(pts[p.a], pts[p.b]), px = d > 0 ? d : null;
    return { ...p, px, scale: px ? PAPER_MM / px : null };
  });
  const L = papers.map(p => p.px), full = L.every(v => v != null);
  const spreadPct = full ? (Math.max(...L) - Math.min(...L)) / Math.min(...L) * 100 : null;
  const k = full ? PAPER_MM * L.length / L.reduce((s, v) => s + v, 0) : null;
  const px = dist(pts.P1, pts.P2);
  return { papers, spreadPct, uniform: full ? spreadPct < LIMIT_PCT : null, k, px, mm: px != null && k ? px * k : null };
}

/** Selisih hasil foto terhadap meteran. */
export function compareTape(mm, tapeMm) {
  if (mm == null || !(tapeMm > 0)) return null;
  return { diff: mm - tapeMm, pct: (mm - tapeMm) / tapeMm * 100 };
}
