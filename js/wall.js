// Halaman Uji dinding: foto tiga kertas A4, periksa keseragaman skala, ukur jarak dua titik di dinding.
import { db, settings } from './db.js';
import { openCamera } from './camera.js';
import { openEditor, drawPoints } from './editor.js';
import { detectWall } from './walldetect.js';
import { WALL_POINTS, PAPERS, LIMIT_PCT, computeWall, compareTape } from './wallcalc.js';

const sign = (v, n) => (v > 0 ? '+' : '') + v.toFixed(n);

export function drawWall(g, pts, u, opt = {}) {
  const line = (a, b, col, text) => {
    if (!a || !b) return;
    g.strokeStyle = col; g.lineWidth = u * 1.2;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    if (!text) return;
    g.font = `bold ${u * 6}px sans-serif`; g.lineWidth = u * 1.8; g.strokeStyle = 'rgba(255,255,255,.95)';
    const x = (a.x + b.x) / 2 + u * 4, y = (a.y + b.y) / 2 + u * 2;
    g.strokeText(text, x, y); g.fillStyle = col; g.fillText(text, x, y);
  };
  const r = computeWall(pts), show = opt.labels !== false;
  for (const p of r.papers) line(pts[p.a], pts[p.b], '#E36414', show && p.px ? `${p.key} ${p.px.toFixed(1)} px` : '');
  line(pts.P1, pts.P2, '#1565c0', show && r.mm != null ? `${r.mm.toFixed(1)} mm` : '');
  // nama hanya untuk titik 1 dan 2; tepi kertas sudah diberi keterangan pada garisnya
  drawPoints(g, WALL_POINTS.slice(0, 6), pts, u, { ...opt, labels: false });
  drawPoints(g, WALL_POINTS.slice(6), pts, u, { ...opt, labels: show });
}

function verdict(r) {
  if (r.spreadPct == null) return '<b style="color:#ef6c00">Tandai dulu tepi atas dan bawah ketiga kertas.</b>';
  return r.uniform
    ? `<b style="color:#2e7d32">Beda antarkertas ${r.spreadPct.toFixed(2)}% → SERAGAM ✓</b>`
    : `<b style="color:#c62828">Beda antarkertas ${r.spreadPct.toFixed(2)}% → BELUM SERAGAM</b>`;
}
function resultHtml(r) {
  const n = (v, d) => v == null ? '–' : v.toFixed(d);
  return `<div>${verdict(r)}</div>
    <table class="dims"><tr><th>Kertas</th><th class="n">Panjang (piksel)</th><th class="n">mm per piksel</th></tr>
    ${r.papers.map(p => `<tr><td>${p.name}</td><td class="n">${n(p.px, 1)}</td><td class="n">${n(p.scale, 4)}</td></tr>`).join('')}
    <tr><td><b>Titik 1 ke titik 2</b></td><td class="n">${n(r.px, 1)}</td><td class="n">${r.mm == null ? '–' : r.mm.toFixed(1) + ' mm'}</td></tr></table>`;
}

export async function renderWall(rec) {
  const bmp = await createImageBitmap(rec.blob), c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); bmp.close?.();
  drawWall(g, rec.points, Math.max(c.width, c.height) / 900);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
}

/** ui: fungsi bersama dari app.js */
export function wallPages({ view, setTitle, toast, busy, loadBitmap, rotateBlob }) {
  async function edit(id) {
    const rec = await db.get('wall', id), bmp = await loadBitmap(rec.blob);
    const r = await openEditor({
      bmp, points: rec.points, title: 'Uji dinding',
      custom: { defs: WALL_POINTS, draw: drawWall, panel: pts => resultHtml(computeWall(pts)) },
      onRedetect: async pts => {
        const d = detectWall(bmp);
        toast(`${d.found} dari 3 kertas terbaca`);
        return { ...d.points, ...(pts.P1 && { P1: pts.P1 }), ...(pts.P2 && { P2: pts.P2 }) };
      },
    });
    bmp.close?.();
    if (r.saved) { rec.points = r.points; rec.edited = true; await db.put('wall', rec); }
  }

  async function add(blob, meta) {
    const b = busy('Mencari tiga kertas…');
    let rec;
    try {
      await new Promise(r => setTimeout(r, 50)); // beri waktu tulisan tampil
      let bmp = await loadBitmap(blob);
      if (meta.video_h > meta.video_w && bmp.width > bmp.height) { blob = await rotateBlob(blob, 90); bmp.close?.(); bmp = await loadBitmap(blob); meta.rotated = 90; }
      const d = detectWall(bmp), now = new Date().toISOString(), s = await settings();
      rec = { id: now.replace(/\D/g, '').slice(0, 17), created: now, blob, w: bmp.width, h: bmp.height, meta, found: d.found, points: d.points, autoPoints: d.points, distance_m: s.wall_distance_m, tape_mm: null };
      bmp.close?.();
      await db.put('wall', rec);
    } catch (e) { toast('Foto tidak dapat dibaca: ' + (e?.message || e), 5000); return; } finally { b.done(); }
    toast(rec.found === 3 ? '3 kertas terbaca. Sekarang ketuk titik 1 dan titik 2.' : `Baru ${rec.found} dari 3 kertas terbaca. Ketuk tepi kertas yang diminta.`);
    await edit(rec.id);
    location.hash = '#/wall/' + rec.id;
  }

  async function list() {
    setTitle('Uji dinding', true);
    const all = (await db.all('wall')).sort((a, b) => b.id.localeCompare(a.id));
    view.innerHTML = `
      <div class="card"><h2>Tiga kertas A4 di dinding</h2>
        <ol class="small" style="margin:0 0 10px;padding-left:20px">
          <li>Tempel tiga kertas A4 <b>tegak</b>: atas, tengah, bawah. Dinding putih: beri alas karton gelap yang sedikit lebih lebar. Kertas bawah minimal 5 cm di atas lantai atau lis.</li>
          <li>Pasang HP di tripod, <b>menghadap lurus</b> ke dinding, lensa 1×.</li>
          <li>Ambil foto, lalu ketuk dua titik di dinding yang ingin diukur.</li></ol>
        <button class="btn block" id="shot">📷 Ambil foto dinding</button>
        <button class="btn sec block" id="pick" style="margin-top:8px">Pilih foto yang sudah ada</button>
        <input type="file" id="file" accept="image/*" class="hide"></div>
      <div class="card list">${all.map(x => {
        const r = computeWall(x.points);
        const chip = r.spreadPct == null ? '<span class="chip warn">belum lengkap</span>' : `<span class="chip ${r.uniform ? 'ok' : 'warn'}">beda ${r.spreadPct.toFixed(2)}%</span>`;
        return `<div class="item" data-id="${x.id}"><span class="grow">${new Date(x.created).toLocaleString('id-ID')}<br>${chip}${r.mm == null ? '' : `<span class="chip">2 titik: ${r.mm.toFixed(1)} mm</span>`}</span><span>›</span></div>`;
      }).join('') || '<div class="muted">Belum ada foto uji.</div>'}</div>`;
    view.querySelectorAll('[data-id]').forEach(el => el.onclick = () => location.hash = '#/wall/' + el.dataset.id);
    const file = document.getElementById('file');
    document.getElementById('pick').onclick = () => file.click();
    file.onchange = () => { if (file.files[0]) add(file.files[0], { method: 'galeri', name: file.files[0].name }); };
    document.getElementById('shot').onclick = async () => {
      const s = await settings();
      const r = await openCamera({ view: 'wall', title: 'Uji dinding', limit: s.level_limit_deg, strict: false });
      if (r) await add(r.blob, { ...r.meta, settings: { phone_model: s.phone_model, lens_note: s.lens_note, roll_offset: s.roll_offset, pitch_offset: s.pitch_offset } });
    };
  }

  async function detail(id) {
    const rec = await db.get('wall', id);
    if (!rec) { location.hash = '#/wall'; return; }
    setTitle('Hasil uji dinding', true);
    const r = computeWall(rec.points), url = URL.createObjectURL(await renderWall(rec)), m = rec.meta;
    view.innerHTML = `
      <div class="card">${resultHtml(r)}
        <p class="small muted">${r.k ? `Jarak dua titik = piksel × skala rata-rata (${r.k.toFixed(4)} mm per piksel). ` : ''}Batas seragam: beda di bawah ${LIMIT_PCT}%.</p>
        ${r.uniform === false ? '<p class="small"><b>Periksa berurutan:</b> (1) titik tepat di tepi kertas, (2) HP tidak miring dan dinding tegak, (3) lensa 1×, bukan ultrawide. Bila semuanya benar, berarti lensanya melengkungkan gambar.</p>' : ''}
        <button class="btn ok block" id="edit">Periksa / ubah titik</button></div>
      <div class="card"><h2>Bandingkan dengan meteran</h2>
        <label class="f">Jarak titik 1 ke titik 2 menurut meteran (mm)</label><input type="number" inputmode="decimal" step="any" min="0" id="tape" value="${rec.tape_mm ?? ''}">
        <div id="cmp" style="margin-top:8px"></div>
        <label class="f">Jarak lensa ke dinding (m), hanya untuk catatan</label><input type="number" inputmode="decimal" step="any" min="0" id="dist" value="${rec.distance_m ?? ''}"></div>
      <div class="card"><img src="${url}" style="width:100%;display:block" alt="Foto dinding bertanda">
        <p class="small muted">${rec.w} × ${rec.h} piksel · roll ${m.roll ?? '–'}° · pitch ${m.pitch ?? '–'}°</p></div>
      <button class="btn bad sm" id="del">Hapus uji ini</button>`;
    addEventListener('hashchange', () => URL.revokeObjectURL(url), { once: true });
    const $ = i => document.getElementById(i);
    const num = i => { const v = parseFloat($(i).value); return v > 0 ? v : null; };
    const cmp = () => {
      const c = compareTape(r.mm, num('tape'));
      $('cmp').innerHTML = c ? `Foto ${r.mm.toFixed(1)} mm · selisih <b>${sign(c.diff, 1)} mm (${sign(c.pct, 2)}%)</b>`
        : `<span class="muted">${r.mm == null ? 'Tandai dulu titik 1 dan titik 2.' : 'Isi angka meteran untuk melihat selisihnya.'}</span>`;
    };
    cmp();
    $('tape').oninput = cmp;
    $('tape').onchange = async () => { rec.tape_mm = num('tape'); await db.put('wall', rec); };
    $('dist').onchange = async () => {
      rec.distance_m = num('dist'); await db.put('wall', rec);
      await db.put('kv', { k: 'wall_distance_m', v: rec.distance_m }); // jadi isian awal foto berikutnya
    };
    $('edit').onclick = async () => { await edit(id); URL.revokeObjectURL(url); detail(id); };
    $('del').onclick = async () => { if (!confirm('Hapus foto dan hasil uji ini?')) return; await db.del('wall', id); location.hash = '#/wall'; };
  }
  return { list, detail };
}

/** Baris CSV untuk ekspor. */
export function wallRows(recs) {
  const f = (v, n) => v == null ? null : +v.toFixed(n);
  const rows = [['id', 'waktu', ...PAPERS.flatMap(p => [`${p.key}_px`, `${p.key}_mm_per_px`]), 'beda_persen', 'seragam', 'skala_rata2_mm_per_px',
    'dua_titik_px', 'dua_titik_mm', 'meteran_mm', 'selisih_mm', 'selisih_persen', 'jarak_lensa_m', 'roll', 'pitch', 'lebar_foto_px', 'tinggi_foto_px',
    ...WALL_POINTS.flatMap(p => [`${p.id}_x`, `${p.id}_y`])]];
  for (const x of recs) {
    const r = computeWall(x.points), c = compareTape(r.mm, x.tape_mm);
    rows.push([x.id, x.created, ...r.papers.flatMap(p => [f(p.px, 2), f(p.scale, 5)]), f(r.spreadPct, 3), r.uniform == null ? null : +r.uniform, f(r.k, 5),
      f(r.px, 2), f(r.mm, 1), x.tape_mm, f(c?.diff, 1), f(c?.pct, 2), x.distance_m, x.meta.roll ?? null, x.meta.pitch ?? null, x.w, x.h,
      ...WALL_POINTS.flatMap(p => [f(x.points[p.id]?.x, 2), f(x.points[p.id]?.y, 2)])]);
  }
  return rows;
}
