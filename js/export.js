// Ekspor semua data ke satu file ZIP: CSV angka, CSV titik, foto asli, foto bertanda, metadata.
import { db } from './db.js';
import { DIMS, DEPTH_DIMS, POINTS, computeDims, correctedDims } from './dims.js';
import { drawOverlay } from './editor.js';
import { renderWall, wallRows } from './wall.js';
import { renderMarked, depthTables } from './depth.js';

export const dimOpts = ph => ({ refMarkerMm: ph?.meta?.settings?.ref_marker_mm ?? 25 });
/** Koreksi jarak dari sepasang foto. Jarak hanya dipakai bila benar-benar diisi dari meteran. */
export function pairCorrected(side, front) {
  const q = ph => ph && { points: ph.points, w: ph.w, h: ph.h, distance: ph.meta?.settings?.distance_set ? ph.meta.settings.distance_m * 1000 : null };
  return correctedDims(q(side), q(front), dimOpts(side));
}
let jszipP = null;
function loadJSZip() {
  jszipP ??= new Promise((res, rej) => {
    if (window.JSZip) return res(window.JSZip);
    const s = document.createElement('script'); s.src = new URL('../vendor/jszip.min.js', import.meta.url).href;
    s.onload = () => res(window.JSZip); s.onerror = rej; document.head.appendChild(s);
  });
  return jszipP;
}

const csvCell = v => {
  if (v == null) return '';
  const s = String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function toCSV(rows, sep = ',', decComma = false) {
  return rows.map(r => r.map(v => (decComma && typeof v === 'number') ? String(v).replace('.', ',') : v).map(csvCell).join(sep)).join('\r\n');
}

export async function renderAnnotated(photo, corrected = null) {
  const bmp = await createImageBitmap(photo.blob);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
  const u = Math.max(bmp.width, bmp.height) / 900;
  drawOverlay(g, photo.view, photo.points, u);
  const r = computeDims(photo.view, photo.points, dimOpts(photo));
  const lines = [`${photo.code} – foto ${photo.view === 'side' ? 'samping' : 'depan'}`,
    r.scale ? `skala ${r.scale.k.toFixed(4)} mm/px` : 'skala: -',
    ...DIMS.filter(d => d.view === photo.view).map(d => `${d.d}. ${d.name}: ${r.dims[d.key] == null ? '-' : r.dims[d.key].toFixed(1) + ' mm'}${corrected?.[d.key] != null && photo.view === 'side' ? ` (dikoreksi ${corrected[d.key].toFixed(1)} mm)` : ''}`)];
  g.font = `${u * 7}px sans-serif`;
  const bw = Math.max(...lines.map(l => g.measureText(l).width)) + u * 10, bh = lines.length * u * 9 + u * 6;
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(u * 4, u * 4, bw, bh);
  g.fillStyle = '#111'; lines.forEach((l, i) => g.fillText(l, u * 9, u * 4 + (i + 1) * u * 9));
  bmp.close?.();
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
}

export async function buildExport(progress = () => { }) {
  const JSZip = await loadJSZip();
  const zip = new JSZip();
  const parts = (await db.all('participants')).sort((a, b) => a.code.localeCompare(b.code));
  const photos = await db.all('photos');
  const byId = Object.fromEntries(photos.map(p => [p.id, p]));
  const settings = await db.all('kv');

  const head = ['kode', 'tanggal', 'baju_longgar', 'rok', 'jilbab', 'catatan',
    ...DIMS.map(d => `d${d.d}_${d.key}_mm`),
    'skala_samping_mm_per_px', 'skala_depan_mm_per_px', 'a4_px_samping', 'a4_px_depan',
    'roll_samping', 'pitch_samping', 'roll_depan', 'pitch_depan', 'siap_otomatis_samping', 'siap_otomatis_depan',
    'ketajaman_samping', 'ketajaman_depan', 'foto_ulang', 'durasi_foto_detik', 'durasi_tandai_samping_detik', 'durasi_tandai_depan_detik',
    'titik_perkiraan', 'titik_digeser',
    ...DIMS.filter(d => DEPTH_DIMS.includes(d.key)).map(d => `d${d.d}_${d.key}_dikoreksi_mm`), 'jarak_kamera_samping_m', 'jarak_kamera_depan_m', 'kertas_depan_di'];
  const rows = [head], ptRows = [['kode', 'foto', 'titik', 'nama', 'x_otomatis', 'y_otomatis', 'sumber_otomatis', 'x_akhir', 'y_akhir', 'sumber_akhir', 'geser_px']];
  const meta = [];
  let i = 0;
  for (const p of parts) {
    const s = byId[`${p.code}_side`], f = byId[`${p.code}_front`];
    const rs = s ? computeDims('side', s.points, dimOpts(s)) : null, rf = f ? computeDims('front', f.points, dimOpts(f)) : null;
    const dims = { ...(rs?.dims || {}), ...(rf?.dims || {}) };
    const cor = pairCorrected(s, f).dims, distOf = ph => ph?.meta?.settings?.distance_set ? ph.meta.settings.distance_m : null;
    let est = 0, moved = 0;
    for (const ph of [s, f]) {
      if (!ph) continue;
      for (const d of POINTS[ph.view]) {
        const a = ph.auto?.points?.[d.id], b = ph.points?.[d.id];
        if (!b) continue;
        if (b.src === 'perkiraan') est++;
        const mv = a ? Math.hypot(a.x - b.x, a.y - b.y) : null;
        if (b.src === 'manual') moved++;
        ptRows.push([p.code, ph.view === 'side' ? 'samping' : 'depan', d.id, d.name, a ? +a.x.toFixed(1) : null, a ? +a.y.toFixed(1) : null, a?.src,
          +b.x.toFixed(1), +b.y.toFixed(1), b.src, mv == null ? null : +mv.toFixed(1)]);
      }
    }
    const dur = p.times?.photoStart && p.times?.photoEnd ? Math.round((new Date(p.times.photoEnd) - new Date(p.times.photoStart)) / 1000) : null;
    rows.push([p.code, p.created?.slice(0, 10), p.clothing?.longgar ? 1 : 0, p.clothing?.rok ? 1 : 0, p.clothing?.jilbab ? 1 : 0, p.notes || '',
      ...DIMS.map(d => dims[d.key] ?? null),
      rs?.scale ? +rs.scale.k.toFixed(5) : null, rf?.scale ? +rf.scale.k.toFixed(5) : null,
      rs?.scale ? +rs.scale.a4px.toFixed(1) : null, rf?.scale ? +rf.scale.a4px.toFixed(1) : null,
      s?.meta?.roll ?? null, s?.meta?.pitch ?? null, f?.meta?.roll ?? null, f?.meta?.pitch ?? null,
      s ? (s.meta?.ready ? 1 : 0) : null, f ? (f.meta?.ready ? 1 : 0) : null, s?.sharp ?? null, f?.sharp ?? null,
      p.retakes || 0, dur, s?.editSeconds ?? null, f?.editSeconds ?? null, est, moved,
      ...DIMS.filter(d => DEPTH_DIMS.includes(d.key)).map(d => cor?.[d.key] ?? null), distOf(s), distOf(f), f?.auto?.info?.a4_limb ?? null]);
    for (const ph of [s, f]) {
      if (!ph) continue;
      const nm = `${p.code}_${ph.view === 'side' ? 'samping' : 'depan'}`;
      zip.file(`foto_asli/${nm}.jpg`, ph.blob);
      progress(`Menggambar ${nm}…`, ++i / Math.max(1, parts.length * 2));
      zip.file(`foto_ditandai/${nm}_ditandai.jpg`, await renderAnnotated(ph, cor));
      const { blob, ...rest } = ph;
      meta.push(rest);
    }
  }
  const walls = (await db.all('wall')).sort((a, b) => a.id.localeCompare(b.id)), wallMeta = [];
  for (const x of walls) {
    zip.file(`uji_dinding/${x.id}.jpg`, x.blob);
    zip.file(`uji_dinding/${x.id}_ditandai.jpg`, await renderWall(x));
    const { blob, ...rest } = x; wallMeta.push(rest);
  }
  if (walls.length) {
    zip.file('uji_dinding.csv', '﻿' + toCSV(wallRows(walls)));
    zip.file('uji_dinding_excel_id.csv', '﻿' + toCSV(wallRows(walls), ';', true));
  }
  const depth = await db.all('depth'), depthMeta = [];
  for (const { blob, ...rest } of depth) {
    depthMeta.push(rest);
    if (!blob) continue;
    const nm = `uji_kedalaman/${rest.uji}_${rest.type === 'dua' ? 'tangan_kaki' : '8kertas'}_${rest.id}`;
    zip.file(`${nm}.jpg`, blob);
    zip.file(`${nm}_ditandai.jpg`, await renderMarked({ blob, ...rest }));
  }
  if (depth.length) {
    const t = depthTables(depth);
    for (const [nm, rows] of [['uji_kedalaman_model', t.model], ['uji_kedalaman_piksel', t.px], ['uji_kedalaman_tangan_kaki', t.pair]]) {
      zip.file(`${nm}.csv`, '﻿' + toCSV(rows));
      zip.file(`${nm}_excel_id.csv`, '﻿' + toCSV(rows, ';', true));
    }
  }
  zip.file('data_ukuran.csv', '﻿' + toCSV(rows));
  zip.file('data_ukuran_excel_id.csv', '﻿' + toCSV(rows, ';', true));
  zip.file('titik.csv', '﻿' + toCSV(ptRows));
  zip.file('metadata.json', JSON.stringify({ app: 'AntroForm3', exported: new Date().toISOString(), participants: parts, photos: meta, wall: wallMeta, depth: depthMeta, settings }, null, 1));
  zip.file('BACA.txt', [
    'Ekspor AntroForm3',
    'data_ukuran.csv           : satu baris per peserta, 13 dimensi (mm), skala, kedataran, waktu',
    '                            kolom *_dikoreksi_mm: 4 dimensi (2, 3, 8, 9) dengan koreksi jarak; kosong bila datanya belum lengkap',
    '                            tinggi bahu duduk (7) dan biakromial (11) memakai perkiraan letak akromion, tanpa stiker',
    'data_ukuran_excel_id.csv  : sama, pemisah titik koma dan koma desimal (Excel bahasa Indonesia)',
    'titik.csv                 : posisi setiap titik (otomatis dan akhir), dalam piksel foto asli',
    'uji_dinding.csv           : uji tiga kertas di dinding dan jarak dua titik (bila ada); fotonya di uji_dinding/',
    'uji_kedalaman_*.csv       : uji 8 kertas: model, piksel tiap foto, dan beda kedalaman tangan-kaki (bila ada)',
    'foto_asli/                : foto tanpa tanda',
    'foto_ditandai/            : foto dengan titik, garis acuan, dan hasil ukur',
    'metadata.json             : semua catatan (sensor, deteksi, pengaturan)',
  ].join('\r\n'));
  progress('Mengemas ZIP…', 1);
  return zip.generateAsync({ type: 'blob', compression: 'STORE' });
}
