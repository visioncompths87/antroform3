// Halaman Uji kedalaman: 8 kertas A4 segaris (A paling depan sampai H), jarak diisi manual, lalu model
// jarak = K / piksel dipakai untuk membaca beda kedalaman kertas tangan dan kertas kaki.
import { db, settings } from './db.js';
import { openCamera } from './camera.js';
import { openEditor, drawPoints } from './editor.js';
import { detectDepth, snapEdge } from './depthdetect.js';
import { LETTERS, DEPTH_POINTS, PAIR_POINTS, computeDepth, computePair, distances, lengthPx, lineOf, sameSize } from './depthcalc.js';

const n = (v, d = 0) => v == null ? '–' : v.toFixed(d);
const sign = (v, d = 0) => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(d);
const newId = () => new Date().toISOString().replace(/\D/g, '').slice(0, 17);
const LINE = { 1: 'garis 1 (A di kiri)', 2: 'garis 2 (A di kanan)' };

function drawPapers(defs) {
  return (g, pts, u, opt = {}) => {
    for (let i = 0; i < defs.length; i += 2) {
      const a = pts[defs[i].id], b = pts[defs[i + 1].id];
      if (!a || !b) continue;
      g.strokeStyle = '#E36414'; g.lineWidth = u * 1.2;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      if (opt.labels === false) continue;
      const t = defs[i].label.split(' ')[0];
      g.font = `bold ${u * 7}px sans-serif`; g.textAlign = 'center'; g.lineWidth = u * 1.8; g.strokeStyle = 'rgba(255,255,255,.95)';
      g.strokeText(t, a.x, a.y - u * 8); g.fillStyle = '#E36414'; g.fillText(t, a.x, a.y - u * 8); g.textAlign = 'start';
    }
    drawPoints(g, defs, pts, u, { ...opt, labels: false });
  };
}
export const drawDepth = drawPapers(DEPTH_POINTS), drawPair = drawPapers(PAIR_POINTS);

export async function renderMarked(rec) {
  const bmp = await createImageBitmap(rec.blob), c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); bmp.close?.();
  (rec.type === 'dua' ? drawPair : drawDepth)(g, rec.points, Math.max(c.width, c.height) / 900);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
}

/** Semua rekaman satu uji: data uji, foto 8 kertas, dan foto tangan-kaki. */
export function groupDepth(all) {
  const by = (a, b) => a.id.localeCompare(b.id);
  return all.filter(x => x.type === 'uji').sort(by).map(u => ({
    uji: u, photos: all.filter(x => x.type === 'foto' && x.uji === u.id).sort(by), pairs: all.filter(x => x.type === 'dua' && x.uji === u.id).sort(by),
  }));
}
const modelOf = s => computeDepth(distances(s.uji.input, s.uji.mode), s.photos);

/** ui: fungsi bersama dari app.js */
export function depthPages({ view, setTitle, toast, busy, loadBitmap, rotateBlob, esc }) {
  const load = async id => groupDepth(await db.all('depth')).find(s => s.uji.id === id);

  async function upright(blob, meta) {
    const bmp = await loadBitmap(blob);
    if (!(meta.video_h > meta.video_w && bmp.width > bmp.height)) return { blob, bmp };
    bmp.close?.(); meta.rotated = 90;
    const b = await rotateBlob(blob, 90);
    return { blob: b, bmp: await loadBitmap(b) };
  }
  async function shoot(title, guide) {
    const s = await settings();
    const r = await openCamera({ view: 'depth', title, guide, limit: s.level_limit_deg, strict: false });
    return r && { blob: r.blob, meta: { ...r.meta, settings: { phone_model: s.phone_model, lens_note: s.lens_note, roll_offset: s.roll_offset, pitch_offset: s.pitch_offset } } };
  }

  async function edit(rec, model) {
    const bmp = await loadBitmap(rec.blob), pair = rec.type === 'dua', defs = pair ? PAIR_POINTS : DEPTH_POINTS;
    const panel = pair
      ? pts => pairHtml(computePair(model, { ...rec, points: pts }))
      : pts => {
        const done = LETTERS.filter(l => lengthPx(pts, l)), g = lineOf(pts);
        return `<div><b style="color:${done.length === 8 ? '#2e7d32' : '#ef6c00'}">${done.length} dari 8 kertas ditandai</b>${g ? ` · ${LINE[g]}` : ''}</div>
          <table class="dims"><tr><th>Kertas</th>${LETTERS.slice(0, 4).map(l => `<th class="n">${l}</th>`).join('')}</tr><tr><td>piksel</td>${LETTERS.slice(0, 4).map(l => `<td class="n">${n(lengthPx(pts, l), 1)}</td>`).join('')}</tr>
          <tr><th>Kertas</th>${LETTERS.slice(4).map(l => `<th class="n">${l}</th>`).join('')}</tr><tr><td>piksel</td>${LETTERS.slice(4).map(l => `<td class="n">${n(lengthPx(pts, l), 1)}</td>`).join('')}</tr></table>`;
      };
    const r = await openEditor({
      bmp, points: rec.points, title: 'Uji kedalaman',
      custom: {
        defs, draw: pair ? drawPair : drawDepth, panel, snap: (id, p, tol) => snapEdge(bmp, p, id.endsWith('1'), tol),
        redetectText: 'Cari ulang kedelapan kertas? Semua titik akan diganti.', noRedetect: pair,
      },
      onRedetect: async pts => {
        const d = detectDepth(bmp, distances(model.input, model.mode));
        toast(d.labelled ? `${d.found} kertas terbaca` : 'Kertas tidak terbaca lengkap, titik tidak diubah');
        return d.labelled ? d.points : pts;
      },
    });
    bmp.close?.();
    if (r.saved) { rec.points = r.points; rec.edited = true; await db.put('depth', rec); }
    return r.saved;
  }

  async function addPhotos(uji, items) {
    for (const it of items) {
      const b = busy('Mencari 8 kertas…');
      let rec, d;
      try {
        await new Promise(r => setTimeout(r, 50));
        const u = await upright(it.blob, it.meta);
        d = detectDepth(u.bmp, distances(uji.input, uji.mode));
        rec = { id: newId(), type: 'foto', uji: uji.id, created: new Date().toISOString(), blob: u.blob, w: u.bmp.width, h: u.bmp.height, meta: it.meta, points: d.points, autoPoints: d.points };
        u.bmp.close?.();
        await db.put('depth', rec);
      } catch (e) { toast('Foto tidak dapat dibaca: ' + (e?.message || e), 5000); continue; } finally { b.done(); }
      if (Object.keys(d.points).length === 16) { toast('8 kertas terbaca ✓'); continue; }
      toast(d.labelled ? `${d.found} dari 8 kertas terbaca. Ketuk tepi kertas yang diminta.` : 'Kertas belum terbaca lengkap. Ketuk tepi kertas yang diminta.', 3500);
      await edit(rec, uji);
    }
  }

  function modelHtml(m) {
    if (!m.K) return '<p class="muted small">Model muncul setelah jarak diisi dan minimal satu foto selesai ditandai.</p>';
    return `<div>K = <b>${m.K.toFixed(0)}</b> <span class="muted small">mm × piksel, dari kertas A, C, E, G${m.nBuild < 4 ? ` (baru ${m.nBuild} dari 4)` : ''}</span></div>
      <div style="margin:4px 0 8px"><b>Jarak = ${m.K.toFixed(0)} ÷ panjang kertas di foto (piksel)</b></div>
      <table class="dims"><tr><th></th><th class="n">Piksel</th><th class="n">Meteran</th><th class="n">Model</th><th class="n">Selisih</th></tr>
      ${m.rows.map(r => `<tr><td><b>${r.l}</b> <span class="muted small">${r.build ? 'K' : 'uji'}</span></td><td class="n">${n(r.px, 1)}</td><td class="n">${n(r.dist)}</td><td class="n">${n(r.model)}</td><td class="n">${sign(r.err, 1)}</td></tr>`).join('')}</table>
      ${m.meanErr == null ? '' : `<p class="small">Kertas uji B, D, F, H: kesalahan jarak rata-rata <b>${n(m.meanErr, 1)} mm</b>, terbesar ${n(m.maxErr, 1)} mm.</p>`}
      ${m.pairs.length ? `<table class="dims"><tr><th>Beda kedalaman</th><th class="n">Meteran</th><th class="n">Model</th><th class="n">Selisih</th></tr>
        ${m.pairs.map(p => `<tr><td>${p.a} ke ${p.b}</td><td class="n">${n(p.real)}</td><td class="n">${n(p.model)}</td><td class="n">${sign(p.err, 1)}</td></tr>`).join('')}</table>
        <p class="small">Kesalahan beda kedalaman rata-rata <b>${n(m.pairErr, 1)} mm</b>. Ini perkiraan ketelitian untuk kertas tangan dan kaki.</p>` : ''}
      <p class="muted small">Satuan mm. ${m.used} foto dipakai.</p>
      ${m.lines.length === 1 ? `<p class="small" style="color:#ef6c00">Baru ${LINE[m.lines[0]]}. Tambahkan foto dengan arah serong sebaliknya, jaraknya sama, supaya kesalahan karena HP sedikit menoleh saling menghapus.</p>` : ''}`;
  }
  function pairHtml(r) {
    if (!r.sizeOk) return '<b style="color:#c62828">Ukuran foto ini berbeda dari foto 8 kertas, jadi modelnya tidak berlaku. Pakai kamera dan resolusi yang sama.</b>';
    return `<div>${r.diff == null ? '<b style="color:#ef6c00">Tandai tepi atas dan bawah kedua kertas.</b>'
      : `Beda kedalaman <b>${n(Math.abs(r.diff), 1)} mm</b>: kertas kaki ${r.diff >= 0 ? 'lebih jauh dari' : 'lebih dekat ke'} kamera`}</div>
      <table class="dims"><tr><th>Kertas</th><th class="n">Piksel</th><th class="n">Jarak (mm)</th><th class="n">mm per piksel</th></tr>
      <tr><td>Tangan</td><td class="n">${n(r.hand.px, 1)}</td><td class="n">${n(r.hand.dist)}</td><td class="n">${n(r.hand.scale, 4)}</td></tr>
      <tr><td>Kaki</td><td class="n">${n(r.foot.px, 1)}</td><td class="n">${n(r.foot.dist)}</td><td class="n">${n(r.foot.scale, 4)}</td></tr></table>
      ${r.inRange === false ? '<p class="small" style="color:#ef6c00">Jaraknya di luar rentang kertas A sampai H, jadi ketelitiannya belum teruji.</p>' : ''}`;
  }

  async function list() {
    setTitle('Uji kedalaman', true);
    const all = groupDepth(await db.all('depth')).reverse();
    view.innerHTML = `
      <div class="card"><h2>8 kertas A4 dari depan ke belakang</h2>
        <ol class="small" style="margin:0 0 10px;padding-left:20px">
          <li>Dirikan kertas <b>A (paling depan) sampai H (paling belakang)</b> pada satu garis lurus yang serong, supaya tidak saling menutupi. Jaraknya bebas.</li>
          <li>Kertas tegak dan menghadap HP. Boleh dilipat dua memanjang. Latarnya jangan putih.</li>
          <li>Isi jarak tiap kertas, ambil 3 foto. Lebih baik lagi: balik arah serongnya dengan jarak yang sama, lalu 3 foto lagi.</li></ol>
        <button class="btn block" id="new">+ Buat uji baru</button></div>
      <div class="card list">${all.map(s => {
        const m = modelOf(s);
        return `<div class="item" data-id="${s.uji.id}"><span class="grow">${new Date(s.uji.created).toLocaleString('id-ID')}<br><span class="chip">${s.photos.length} foto</span>${m.K ? `<span class="chip ok">K ${m.K.toFixed(0)}</span>` : '<span class="chip warn">belum ada model</span>'}${m.pairErr == null ? '' : `<span class="chip">beda ±${n(m.pairErr, 1)} mm</span>`}</span><span>›</span></div>`;
      }).join('') || '<div class="muted">Belum ada uji.</div>'}</div>`;
    view.querySelectorAll('[data-id]').forEach(el => el.onclick = () => location.hash = '#/depth/' + el.dataset.id);
    document.getElementById('new').onclick = async () => {
      const id = newId();
      await db.put('depth', { id, type: 'uji', created: new Date().toISOString(), mode: 'lensa', input: {} });
      location.hash = '#/depth/' + id;
    };
  }

  async function detail(id) {
    const s = await load(id);
    if (!s) { location.hash = '#/depth'; return; }
    const { uji, photos, pairs } = s, y = scrollY, again = () => detail(id);
    const people = (await db.all('photos')).filter(p => p.view === 'side').sort((a, b) => a.id.localeCompare(b.id));
    setTitle('Uji kedalaman', true);
    const first = photos[0], zoom = p => p.meta?.track?.zoom, cam = p => p.meta?.track?.deviceId;
    const lensDiff = p => first && [zoom, cam].some(f => f(p) != null && f(first) != null && f(p) !== f(first));
    view.innerHTML = `
      <div class="card"><h2>1. Jarak tiap kertas (mm)</h2>
        <select id="mode"><option value="lensa">Diukur dari lensa ke tiap kertas</option><option value="antar">A dari lensa, lalu jarak dari kertas sebelumnya</option></select>
        <div class="grid8">${LETTERS.map(l => `<label><span id="lb-${l}"></span><input type="number" inputmode="decimal" step="any" min="0" data-d="${l}" value="${uji.input[l] ?? ''}"></label>`).join('')}</div>
        <div id="dinfo" class="small"></div>
        <p class="muted small" style="margin-bottom:0">Ukur lurus ke depan searah kamera, bukan panjang miring di sepanjang garis kertas.</p></div>
      <div class="card"><h2>2. Foto 8 kertas</h2>
        <div class="list">${photos.map((p, i) => {
          const c = LETTERS.filter(l => lengthPx(p.points, l)).length, g = lineOf(p.points);
          return `<div class="item"><span class="grow" data-photo="${p.id}"><b>Foto ${i + 1}</b> <span class="small muted">${g ? LINE[g] : ''}</span><br><span class="chip ${c === 8 ? 'ok' : 'warn'}">${c}/8 kertas</span>
            ${sameSize(p, first) ? '' : '<span class="chip warn">ukuran foto beda, tidak dipakai</span>'}${lensDiff(p) ? '<span class="chip warn">lensa/zoom beda</span>' : ''}</span>
            <button class="btn sm sec" data-photo="${p.id}">Periksa</button><button class="btn sm bad" data-del="${p.id}" aria-label="Hapus foto">✕</button></div>`;
        }).join('')}</div>
        <button class="btn block" id="shot">📷 Ambil foto 8 kertas</button>
        <button class="btn sec block" id="pick" style="margin-top:8px">Pilih foto yang sudah ada</button><input type="file" id="file" accept="image/*" multiple class="hide"></div>
      <div class="card"><h2>3. Model kedalaman</h2><div id="model"></div></div>
      <div class="card"><h2>4. Pakai model: kertas tangan dan kaki</h2>
        <p class="small muted">Foto samping peserta dengan HP, lensa, dan zoom yang sama seperti foto 8 kertas.</p>
        <button class="btn block" id="pshot">📷 Ambil foto dua kertas</button>
        <button class="btn sec block" id="ppick" style="margin-top:8px">Pilih foto yang sudah ada</button><input type="file" id="pfile" accept="image/*" class="hide">
        ${people.length ? `<select id="person" style="margin-top:8px"><option value="">Atau pakai foto samping peserta…</option>${people.map(p => `<option value="${esc(p.id)}">${esc(p.code)}</option>`).join('')}</select>` : ''}
        <div id="pairs"></div></div>
      <button class="btn bad sm" id="del">Hapus uji ini</button>`;
    scrollTo(0, y);
    const $ = i => document.getElementById(i);
    $('mode').value = uji.mode;

    const refresh = () => {
      const antar = uji.mode === 'antar', dist = distances(uji.input, uji.mode), m = computeDepth(dist, photos);
      LETTERS.forEach((l, i) => { $('lb-' + l).textContent = antar && i ? `${LETTERS[i - 1]} → ${l}` : `lensa → ${l}`; });
      const left = LETTERS.filter(l => dist[l] == null);
      $('dinfo').innerHTML = !m.ordered ? '<b style="color:#c62828">Jarak harus makin besar dari A ke H. Periksa angkanya.</b>'
        : left.length ? `<span class="muted">Belum diisi: ${left.join(', ')}</span>`
          : antar ? `Dari lensa: ${LETTERS.map(l => `${l} ${n(dist[l])}`).join(' · ')}` : `Antar kertas: ${m.rows.slice(1).map((r, i) => `${LETTERS[i]}–${r.l} ${n(r.gap)}`).join(' · ')}`;
      $('model').innerHTML = modelHtml(m);
      for (const id of ['pshot', 'ppick', 'person']) if ($(id)) $(id).disabled = !m.K;
      $('pairs').innerHTML = pairs.slice().reverse().map(p => `<div style="border-top:1px solid var(--line);margin-top:12px;padding-top:10px">
        <b>${p.code ? esc(p.code) : new Date(p.created).toLocaleString('id-ID')}</b>${m.K ? pairHtml(computePair(m, p)) : ''}
        <div class="row"><label class="small grow">Condong tangan (°)<input type="number" step="any" data-tilt="tilt_hand" data-id="${p.id}" value="${p.tilt_hand ?? ''}"></label>
        <label class="small grow">Condong kaki (°)<input type="number" step="any" data-tilt="tilt_foot" data-id="${p.id}" value="${p.tilt_foot ?? ''}"></label></div>
        <p class="muted small">Kosongkan bila kertas tegak. Isi + bila ujung atasnya lebih dekat ke kamera.</p>
        <button class="btn sm sec" data-pair="${p.id}">Periksa titik</button> <button class="btn sm bad" data-del="${p.id}">Hapus</button></div>`).join('');
      $('pairs').querySelectorAll('[data-tilt]').forEach(i => i.onchange = async () => {
        const p = pairs.find(x => x.id === i.dataset.id), v = parseFloat(i.value);
        p[i.dataset.tilt] = Number.isFinite(v) ? v : null; await db.put('depth', p); refresh();
      });
      $('pairs').querySelectorAll('[data-pair]').forEach(b => b.onclick = async () => { await edit(pairs.find(p => p.id === b.dataset.pair), m); again(); });
      view.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (!confirm('Hapus foto ini?')) return; await db.del('depth', b.dataset.del); again(); });
      return m;
    };
    refresh();

    $('mode').onchange = async e => {
      // angka yang sudah diisi diubah ke cara isi yang baru, bukan dihapus
      const d = distances(uji.input, uji.mode); uji.mode = e.target.value;
      LETTERS.forEach((l, i) => { const v = d[l] == null ? null : uji.mode === 'antar' && i ? (d[LETTERS[i - 1]] == null ? null : d[l] - d[LETTERS[i - 1]]) : d[l]; uji.input[l] = v; });
      view.querySelectorAll('[data-d]').forEach(i => { i.value = uji.input[i.dataset.d] ?? ''; });
      await db.put('depth', uji); refresh();
    };
    view.querySelectorAll('[data-d]').forEach(i => {
      i.oninput = () => { const v = parseFloat(i.value); uji.input[i.dataset.d] = v > 0 ? v : null; refresh(); };
      i.onchange = () => db.put('depth', uji);
    });
    view.querySelectorAll('[data-photo]').forEach(b => b.onclick = async () => { await edit(photos.find(p => p.id === b.dataset.photo), uji); again(); });
    $('shot').onclick = async () => { const r = await shoot(`Foto 8 kertas ke-${photos.length + 1}`, 'semua kertas A–H harus terlihat'); if (r) { await addPhotos(uji, [r]); again(); } };
    $('pick').onclick = () => $('file').click();
    $('file').onchange = async () => { await addPhotos(uji, [...$('file').files].map(f => ({ blob: f, meta: { method: 'galeri', name: f.name } }))); again(); };

    const addPair = async (it, code) => {
      try {
        const u = await upright(it.blob, it.meta);
        const rec = { id: newId(), type: 'dua', uji: id, created: new Date().toISOString(), blob: u.blob, w: u.bmp.width, h: u.bmp.height, meta: it.meta, points: {}, code: code || null, tilt_hand: null, tilt_foot: null };
        u.bmp.close?.();
        if (await edit(rec, refresh())) toast('Tersimpan');
      } catch (e) { toast('Foto tidak dapat dibaca: ' + (e?.message || e), 5000); }
      again();
    };
    $('pshot').onclick = async () => { const r = await shoot('Foto dua kertas', 'kertas tangan dan kaki harus terlihat'); if (r) addPair(r); };
    $('ppick').onclick = () => $('pfile').click();
    $('pfile').onchange = () => { const f = $('pfile').files[0]; if (f) addPair({ blob: f, meta: { method: 'galeri', name: f.name } }); };
    if ($('person')) $('person').onchange = e => { const p = people.find(x => x.id === e.target.value); if (p) addPair({ blob: p.blob, meta: { ...p.meta, video_w: 0, video_h: 0, method: 'foto peserta' } }, p.code); };
    $('del').onclick = async () => {
      if (!confirm('Hapus uji ini beserta semua fotonya?')) return;
      for (const x of [...photos, ...pairs, uji]) await db.del('depth', x.id);
      location.hash = '#/depth';
    };
  }
  return { list, detail };
}

/** Isi ekspor: tiga tabel CSV. */
export function depthTables(all) {
  const f = (v, d) => v == null ? null : +v.toFixed(d);
  const model = [['uji', 'waktu', 'kertas', 'dipakai_untuk', 'jarak_meteran_mm', 'beda_dari_kertas_sebelumnya_mm', 'piksel_rata2', 'jarak_x_piksel', 'K', 'jarak_model_mm', 'selisih_mm', 'jumlah_foto']];
  const px = [['uji', 'foto', 'garis', 'kertas', 'panjang_px', 'atas_x', 'atas_y', 'bawah_x', 'bawah_y', 'lebar_foto_px', 'tinggi_foto_px', 'dipakai', 'roll', 'pitch', 'zoom']];
  const pair = [['uji', 'foto', 'peserta', 'tangan_px', 'kaki_px', 'condong_tangan_derajat', 'condong_kaki_derajat', 'jarak_tangan_mm', 'jarak_kaki_mm', 'beda_kedalaman_mm', 'skala_tangan_mm_per_px', 'skala_kaki_mm_per_px', 'dalam_rentang_uji']];
  for (const s of groupDepth(all)) {
    const m = modelOf(s);
    for (const r of m.rows) model.push([s.uji.id, s.uji.created, r.l, r.build ? 'cari K' : 'uji', r.dist, f(r.gap, 1), f(r.px, 2), f(r.prod, 0), f(m.K, 1), f(r.model, 1), f(r.err, 1), m.used]);
    for (const p of s.photos) for (const l of LETTERS) {
      const a = p.points[l + '1'], b = p.points[l + '2'];
      px.push([s.uji.id, p.id, lineOf(p.points), l, f(lengthPx(p.points, l), 2), f(a?.x, 2), f(a?.y, 2), f(b?.x, 2), f(b?.y, 2), p.w, p.h, +sameSize(p, s.photos[0]), p.meta?.roll ?? null, p.meta?.pitch ?? null, p.meta?.track?.zoom ?? null]);
    }
    for (const p of s.pairs) {
      const r = computePair(m, p);
      pair.push([s.uji.id, p.id, p.code, f(r.hand.px, 2), f(r.foot.px, 2), p.tilt_hand, p.tilt_foot, f(r.hand.dist, 1), f(r.foot.dist, 1), f(r.diff, 1), f(r.hand.scale, 5), f(r.foot.scale, 5), r.inRange == null ? null : +r.inRange]);
    }
  }
  return { model, px, pair };
}
