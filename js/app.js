import { db, settings, setSetting, getSetting, storageInfo, requestPersist, DEFAULTS } from './db.js';
import { setOffset, startLevel, onLevel, sampleRaw, state as levelState } from './level.js';
import { openCamera } from './camera.js';
import { autoDetect, sharpness } from './detect.js';
import { openEditor } from './editor.js';
import { DIMS, DEPTH_DIMS, ACROMION_DIMS, computeDims } from './dims.js';
import { buildExport, dimOpts, pairCorrected } from './export.js';
import { wallPages } from './wall.js';
import { depthPages } from './depth.js';

export const VERSION = '0.4.0';
const view = document.getElementById('view'), titleEl = document.getElementById('title'), backBtn = document.getElementById('back');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = v => v == null ? '–' : v.toFixed(1);
const VNAME = { side: 'samping', front: 'depan' };

function toast(t, ms = 2500) {
  const el = document.getElementById('toast'); el.textContent = t; el.classList.remove('hide');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.add('hide'), ms);
}
function busy(text) {
  const d = document.createElement('div'); d.className = 'toast'; d.style.bottom = '50%'; d.textContent = text;
  document.body.appendChild(d); return { set: t => { d.textContent = t; }, done: () => d.remove() };
}
function setTitle(t, back) { titleEl.textContent = t; backBtn.classList.toggle('hide', !back); }
backBtn.onclick = () => history.back();
function netBadge() { document.getElementById('net').textContent = navigator.onLine ? 'daring' : 'luring'; }
addEventListener('online', netBadge); addEventListener('offline', netBadge); netBadge();

// ---------------- foto ----------------
async function loadBitmap(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { return createImageBitmap(blob); }
}
async function rotateBlob(blob, deg = 90) {
  const b = await loadBitmap(blob), c = document.createElement('canvas');
  c.width = b.height; c.height = b.width;
  const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(deg * Math.PI / 180); g.drawImage(b, -b.width / 2, -b.height / 2);
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.95));
}
async function analyzePhoto(code, v, blob, meta, extra = {}) {
  const b = busy('Memproses foto…');
  try {
    let bmp = await loadBitmap(blob);
    // HP tegak tetapi foto melebar: putar agar sesuai pratinjau
    if (meta?.video_h > meta?.video_w && bmp.width > bmp.height) {
      blob = await rotateBlob(blob, 90); bmp = await loadBitmap(blob); meta.rotated = 90;
    }
    b.set('Menilai ketajaman…');
    const sharp = sharpness(bmp);
    b.set('Mencari kertas A4, siluet, dan titik ukur…');
    const auto = await autoDetect(bmp, v);
    bmp.close?.();
    return { id: `${code}_${v}`, code, view: v, blob, w: auto.info.w, h: auto.info.h, meta, sharp, auto, points: auto.points, edited: false, editSeconds: null, created: new Date().toISOString(), ...extra };
  } finally { b.done(); }
}
async function savePhoto(rec, countRetake = true) {
  const old = await db.get('photos', rec.id);
  await db.put('photos', rec);
  if (old && countRetake) { const p = await db.get('participants', rec.code); p.retakes = (p.retakes || 0) + 1; await db.put('participants', p); }
}
async function processPhoto(code, v, blob, meta, extra = {}) {
  const rec = await analyzePhoto(code, v, blob, meta, extra); await savePhoto(rec); return rec;
}
const EXPECT_BLUE = 4, LIMB = { side: 'kaki', front: 'lengan' };
function confirmPreview(rec) {
  return new Promise(res => {
    const url = URL.createObjectURL(rec.blob), d = document.createElement('div'), i = rec.auto.info;
    const est = Object.values(rec.points).filter(q => q.src === 'perkiraan').length;
    const mark = (n, m) => n >= m ? `<b style="color:#2e7d32">${n}/${m} ✓</b>` : `<b style="color:#c62828">${n}/${m}</b>`;
    d.className = 'ed';
    d.innerHTML = `<div class="cv" style="display:flex;align-items:center;justify-content:center"><img src="${url}" style="max-width:100%;max-height:100%"></div>
      <div class="panel small">Kertas di ${LIMB[rec.view]} ${i.a4 ? '<b style="color:#2e7d32">✓</b>' : '<b style="color:#c62828">✗ tidak terbaca</b>'}${rec.view === 'side' ? ` · penanda biru ${mark(i.blue, EXPECT_BLUE)}` : ''}
      · pose ${i.pose ? '✓' : '✗'} · ketajaman ${rec.sharp} · roll ${rec.meta.roll ?? '–'}° pitch ${rec.meta.pitch ?? '–'}°<br>
      ${est ? `<b style="color:#ef6c00">${est} titik berupa perkiraan.</b> Bisa digeser nanti di Periksa titik. Foto ulang hanya bila kertas, penanda biru, atau tepi tubuh tertutup.` : 'Letak awal semua titik terbaca. Periksa dulu sebelum dipakai.'}</div>
      <div class="tools"><button class="btn bad" data-a="no">Ulang</button><span class="grow"></span><button class="btn ok" data-a="yes">Pakai foto ini</button></div>`;
    document.body.appendChild(d);
    const end = v => { URL.revokeObjectURL(url); d.remove(); res(v); };
    d.querySelector('[data-a=no]').onclick = () => end(false);
    d.querySelector('[data-a=yes]').onclick = () => end(true);
  });
}
async function takePhoto(code, v) {
  const s = await settings(), distSet = (await getSetting('distance_m', null)) != null; // jarak bawaan 4 m bukan hasil meteran
  const p = await db.get('participants', code);
  if (!p.times?.photoStart) { p.times = { ...(p.times || {}), photoStart: new Date().toISOString() }; await db.put('participants', p); }
  for (; ;) {
    const r = await openCamera({ view: v, title: `${code} – foto ${VNAME[v]}`, limit: s.level_limit_deg, strict: s.strict_pose });
    if (!r) return false;
    r.meta.settings = { distance_m: s.distance_m, distance_set: distSet, cam_height_mm: s.cam_height_mm, phone_model: s.phone_model, lens_note: s.lens_note, roll_offset: s.roll_offset, pitch_offset: s.pitch_offset, ref_marker_mm: s.ref_marker_mm };
    const rec = await analyzePhoto(code, v, r.blob, r.meta);
    if (await confirmPreview(rec)) {
      await savePhoto(rec);
      if (v === 'front') { const q = await db.get('participants', code); q.times.photoEnd = new Date().toISOString(); await db.put('participants', q); }
      return true;
    }
    const q = await db.get('participants', code); q.retakes = (q.retakes || 0) + 1; await db.put('participants', q);
  }
}
async function editPhoto(code, v) {
  const ph = await db.get('photos', `${code}_${v}`);
  if (!ph) return;
  const bmp = await loadBitmap(ph.blob), front = v === 'side' ? await db.get('photos', `${code}_front`) : null;
  const r = await openEditor({
    bmp, view: v, points: ph.points, title: `${code} ${VNAME[v]}`, opts: dimOpts(ph),
    corrected: pts => pairCorrected({ ...ph, points: pts }, front).dims,
    onRedetect: async () => { const a = await autoDetect(bmp, v); ph.auto = a; return a.points; },
  });
  if (r.saved) {
    ph.points = r.points; ph.edited = true; ph.editSeconds = (ph.editSeconds || 0) + r.seconds; ph.editedAt = new Date().toISOString();
    await db.put('photos', ph); toast('Titik disimpan');
  }
  bmp.close?.();
}

// ---------------- halaman ----------------
async function pageHome() {
  setTitle('AntroForm3', false);
  const parts = (await db.all('participants')).sort((a, b) => a.code.localeCompare(b.code));
  const photos = await db.all('photos'), has = id => photos.find(p => p.id === id);
  const st = await storageInfo(), lastExp = await getSetting('last_export', null);
  view.innerHTML = `
    <div class="card">
      <div class="row"><input type="text" id="newcode" placeholder="Kode peserta, mis. P01" class="grow" style="flex:1"><button class="btn" id="add">+ Peserta</button></div>
      <div class="muted small" style="margin-top:6px">${parts.length} peserta · penyimpanan ${(st.usage / 1e6).toFixed(0)} MB${st.persisted ? ' (permanen)' : ''}
      · ekspor terakhir: ${lastExp ? new Date(lastExp).toLocaleString('id-ID') : 'belum pernah'}</div>
    </div>
    <div class="card list">${parts.map(p => {
      const s = has(`${p.code}_side`), f = has(`${p.code}_front`);
      const chip = (ph, n) => `<span class="chip ${ph ? (ph.edited ? 'ok' : 'warn') : ''}">${n} ${ph ? (ph.edited ? '✓' : '•') : '–'}</span>`;
      return `<div class="item" data-code="${esc(p.code)}"><span class="code">${esc(p.code)}</span><span class="grow">${chip(s, 'Samping')}${chip(f, 'Depan')}</span><span>›</span></div>`;
    }).join('') || '<div class="muted">Belum ada peserta.</div>'}</div>
    <div class="row"><button class="btn sec grow" id="go-set">⚙ Pengaturan</button><button class="btn grow" id="go-exp">⇩ Ekspor</button></div>
    <p class="muted small">Chip oranye = sudah difoto, belum diperiksa. Hijau = titik sudah diperiksa dan disimpan. Versi ${VERSION}.</p>
    <details class="small muted"><summary>Uji tambahan (tidak wajib)</summary>
    <button class="btn sec block" id="go-wall" style="margin:8px 0">▤ Uji dinding (3 kertas, ukur 2 titik)</button>
    <button class="btn sec block" id="go-depth">▥ Uji kedalaman (8 kertas A–H)</button></details>`;
  view.querySelectorAll('.item[data-code]').forEach(el => el.onclick = () => location.hash = '#/p/' + encodeURIComponent(el.dataset.code));
  document.getElementById('add').onclick = async () => {
    const code = document.getElementById('newcode').value.trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9_-]{1,20}$/.test(code)) return toast('Kode hanya huruf, angka, - atau _');
    if (await db.get('participants', code)) return toast('Kode sudah ada');
    await db.put('participants', { code, created: new Date().toISOString(), clothing: {}, notes: '', times: {}, retakes: 0 });
    location.hash = '#/p/' + code;
  };
  document.getElementById('go-wall').onclick = () => location.hash = '#/wall';
  document.getElementById('go-depth').onclick = () => location.hash = '#/depth';
  document.getElementById('go-set').onclick = () => location.hash = '#/set';
  document.getElementById('go-exp').onclick = () => location.hash = '#/exp';
}

async function pageParticipant(code) {
  const p = await db.get('participants', code);
  if (!p) { location.hash = '#/'; return; }
  setTitle(code, true);
  const ph = { side: await db.get('photos', `${code}_side`), front: await db.get('photos', `${code}_front`) };
  const urls = [];
  const thumb = x => { if (!x) return '<div class="thumb"></div>'; const u = URL.createObjectURL(x.blob); urls.push(u); return `<img class="thumb" src="${u}">`; };
  const dims = { ...(ph.side ? computeDims('side', ph.side.points, dimOpts(ph.side)).dims : {}), ...(ph.front ? computeDims('front', ph.front.points, dimOpts(ph.front)).dims : {}) };
  const cor = pairCorrected(ph.side, ph.front), dist = ['side', 'front'].map(v => ph[v]?.meta?.settings).find(m => m?.distance_set)?.distance_m ?? await getSetting('distance_m', null);
  const card = v => {
    const x = ph[v], i = x?.auto?.info;
    const est = x ? Object.values(x.points).filter(q => q.src === 'perkiraan').length : 0;
    return `<div class="card"><h2>Foto ${VNAME[v]}</h2><div class="row">${thumb(x)}<div class="grow small">
      ${x ? `roll ${x.meta?.roll ?? '–'}° · pitch ${x.meta?.pitch ?? '–'}° · ${x.meta?.ready ? 'siap otomatis ✓' : '<b style="color:#ef6c00">diambil manual</b>'}<br>
      Ketajaman ${x.sharp} · kertas ${LIMB[v]} ${i?.a4 ? '✓' : '✗'}${v === 'side' ? ` · penanda biru ${i?.blue ?? 0}` : ''} · pose ${i?.pose ? '✓' : '✗'}<br>
      ${est ? `<b style="color:#ef6c00">${est} titik perkiraan – periksa</b>` : 'Letak awal terbaca'} · ${x.edited ? '<b style="color:#2e7d32">sudah diperiksa</b>' : 'belum diperiksa'}` : 'Belum ada foto.'}
      </div></div>
      <div class="row" style="margin-top:8px">
        <button class="btn sm" data-a="shot-${v}">${x ? 'Foto ulang' : 'Ambil foto'}</button>
        ${x ? `<button class="btn sm ok" data-a="edit-${v}">Periksa titik</button><button class="btn sm sec" data-a="rot-${v}">⟳ Putar 90°</button>` : ''}
      </div></div>`;
  };
  const c = p.clothing || {};
  view.innerHTML = `
    <div class="card"><h2>Peserta ${esc(code)}</h2>
      <label class="chk"><input type="checkbox" data-c="longgar" ${c.longgar ? 'checked' : ''}> Baju longgar</label>
      <label class="chk"><input type="checkbox" data-c="rok" ${c.rok ? 'checked' : ''}> Rok</label>
      <label class="chk"><input type="checkbox" data-c="jilbab" ${c.jilbab ? 'checked' : ''}> Jilbab</label>
      <label class="f">Catatan</label><textarea id="notes" rows="2">${esc(p.notes)}</textarea>
      <details class="small"${ph.side || ph.front ? '' : ' open'}><summary><b>Sebelum foto</b> (tanpa stiker di badan)</summary><ul style="margin:6px 0;padding-left:18px">
        <li>Kertas <b>kaki</b>: sisi luar tungkai kanan, menghadap kamera samping.</li>
        <li>Kertas <b>lengan</b>: lipat L di lengan atas kanan, satu muka menghadap kamera depan.</li>
        <li>Penanda biru lantai dan sisi bangku <b>segaris dengan kertas kaki</b>, sama jauhnya dari kamera samping.</li>
        <li>Baju dan celana ketat supaya tepi lutut, paha, dan siku terlihat. Warnanya gelap, jangan putih atau pucat, supaya tidak menyatu dengan kertas.</li></ul></details>
      ${!ph.side || !ph.front ? `<button class="btn block" style="margin-top:10px" id="start">📷 Mulai foto (samping lalu depan)</button>` : ''}
    </div>
    ${card('side')}${card('front')}
    <div class="card"><h2>Hasil ukur (mm)</h2>
    <label class="f">Jarak kamera ke tengah bangku, dari meteran (m)</label><input type="number" step="0.01" min="0.5" id="dist" value="${dist ?? ''}" placeholder="mis. 4,00">
    <table class="dims"><tr><th></th><th>Dimensi</th><th class="n">Tanpa koreksi</th><th class="n">Dikoreksi</th></tr>${DIMS.map(d => `<tr><td>${d.d}</td><td>${d.name}${ACROMION_DIMS.includes(d.key) ? ' <span style="color:#ef6c00">≈</span>' : ''}</td><td class="n">${fmt(dims[d.key])}</td><td class="n">${DEPTH_DIMS.includes(d.key) ? fmt(cor.dims?.[d.key]) : ''}</td></tr>`).join('')}</table>
    <p class="small">Empat dimensi punya dua angka karena titiknya tidak sebidang dengan kertas kaki. ${cor.reason ? `<b style="color:#ef6c00">Angka koreksi belum ada: ${cor.reason}.</b>` : 'Angka koreksi memakai jarak kamera dan foto depan.'}<br>
    <span style="color:#ef6c00">≈</span> letak ujung tulang bahu hanya perkiraan dari foto.</p>
    <p class="muted small">Waktu foto: ${p.times?.photoStart && p.times?.photoEnd ? Math.round((new Date(p.times.photoEnd) - new Date(p.times.photoStart)) / 1000) + ' detik' : '–'} · foto ulang: ${p.retakes || 0}
    · waktu periksa: ${(ph.side?.editSeconds || 0) + (ph.front?.editSeconds || 0)} detik</p></div>
    <button class="btn bad sm" id="del">Hapus peserta</button>`;
  const save = async () => {
    const q = await db.get('participants', code);
    q.clothing = Object.fromEntries([...view.querySelectorAll('[data-c]')].map(i => [i.dataset.c, i.checked]));
    q.notes = document.getElementById('notes').value; await db.put('participants', q);
  };
  document.getElementById('dist').onchange = async e => {
    const v = +e.target.value;
    if (!(v >= 0.5 && v <= 20)) return toast('Isi jarak dalam meter, misalnya 4,00');
    await setSetting('distance_m', v); // dipakai juga untuk peserta berikutnya
    for (const k of ['side', 'front']) {
      const x = await db.get('photos', `${code}_${k}`);
      if (x) { x.meta = { ...x.meta, settings: { ...x.meta?.settings, distance_m: v, distance_set: true } }; await db.put('photos', x); }
    }
    await save(); toast('Jarak tersimpan'); rerender();
  };
  view.querySelectorAll('[data-c]').forEach(i => i.onchange = save);
  document.getElementById('notes').onchange = save;
  const rerender = () => { urls.forEach(URL.revokeObjectURL); pageParticipant(code); };
  document.getElementById('start')?.addEventListener('click', async () => {
    if (!ph.side && !(await takePhoto(code, 'side'))) return rerender();
    if (!(await db.get('photos', `${code}_front`))) await takePhoto(code, 'front');
    rerender();
  });
  for (const v of ['side', 'front']) {
    view.querySelector(`[data-a=shot-${v}]`).onclick = async () => { await takePhoto(code, v); rerender(); };
    const e = view.querySelector(`[data-a=edit-${v}]`); if (e) e.onclick = async () => { await editPhoto(code, v); rerender(); };
    const r = view.querySelector(`[data-a=rot-${v}]`);
    if (r) r.onclick = async () => {
      const x = await db.get('photos', `${code}_${v}`);
      const rec = await analyzePhoto(code, v, await rotateBlob(x.blob, 90), { ...x.meta, video_w: 0, video_h: 0, manualRotate: ((x.meta.manualRotate || 0) + 90) % 360 }, { created: x.created });
      await savePhoto(rec, false);
      rerender();
    };
  }
  document.getElementById('del').onclick = async () => {
    if (!confirm(`Hapus peserta ${code} beserta fotonya? Tidak bisa dibatalkan.`)) return;
    await db.del('photos', `${code}_side`); await db.del('photos', `${code}_front`); await db.del('participants', code);
    location.hash = '#/';
  };
}

async function pageSettings() {
  setTitle('Pengaturan', true);
  const s = await settings(), st = await storageInfo();
  view.innerHTML = `
    <div class="card"><h2>Tata letak (dicatat bersama setiap foto)</h2>
      <label class="f">Jarak kamera ke titik tengah bangku (m)</label><input type="number" step="0.01" data-k="distance_m" value="${s.distance_m}">
      <label class="f">Tinggi kamera dari lantai (mm)</label><input type="number" data-k="cam_height_mm" value="${s.cam_height_mm}">
      <label class="f">Model HP</label><input type="text" data-k="phone_model" value="${esc(s.phone_model)}">
      <label class="f">Lensa / zoom yang dipakai</label><input type="text" data-k="lens_note" value="${esc(s.lens_note)}">
    </div>
    <div class="card"><h2>Syarat foto</h2>
      <label class="f">Batas kemiringan HP (°)</label><input type="number" step="0.1" data-k="level_limit_deg" value="${s.level_limit_deg}">
      <label class="chk"><input type="checkbox" data-k="strict_pose" ${s.strict_pose ? 'checked' : ''}> Periksa postur (lutut, siku, paha, lengan, kepala)</label>
      <label class="f">Sisi penanda biru lantai/dudukan (mm)</label><input type="number" data-k="ref_marker_mm" value="${s.ref_marker_mm}">
      <p class="muted small">Penanda lantai: tempel tegak pada balok kecil, tepi bawah rata lantai. Penanda dudukan: tempel di sisi bangku, tepi atas rata permukaan dudukan. Keduanya harus segaris dengan kertas kaki, sama jauhnya dari kamera samping. Aplikasi mengoreksi setengah sisi penanda.</p>
    </div>
    <div class="card"><h2>Koreksi sensor kedataran</h2>
      <p class="muted small">Sandarkan HP tegak pada permukaan yang tetap (misalnya penjepit tripod). Ikuti langkahnya. Koreksi sekarang: roll ${(+s.roll_offset).toFixed(2)}°, pitch ${(+s.pitch_offset).toFixed(2)}°.</p>
      <div id="live" class="small" style="font-variant-numeric:tabular-nums">Sensor: –</div>
      <div class="row" style="margin-top:8px"><button class="btn sm" id="cal-roll">Koreksi roll</button><button class="btn sm" id="cal-pitch">Koreksi pitch</button><button class="btn sm sec" id="cal-reset">Nol-kan</button></div>
      <div id="calmsg" class="small" style="margin-top:6px"></div>
    </div>
    <div class="card"><h2>Penyimpanan</h2>
      <p class="small">Dipakai ${(st.usage / 1e6).toFixed(0)} MB dari ${(st.quota / 1e9).toFixed(1)} GB. ${st.persisted ? 'Penyimpanan permanen aktif.' : 'Penyimpanan belum permanen.'}</p>
      <div class="row"><button class="btn sm" id="persist">Jadikan permanen</button><button class="btn sm bad" id="wipe">Hapus semua data</button></div>
    </div>`;
  view.querySelectorAll('[data-k]').forEach(i => i.onchange = async () => {
    const v = i.type === 'checkbox' ? i.checked : (i.type === 'number' ? +i.value : i.value);
    await setSetting(i.dataset.k, v); toast('Tersimpan');
  });
  await startLevel();
  const live = document.getElementById('live');
  const off = onLevel(x => { live.textContent = `Sensor (sudah dikoreksi): roll ${x.roll.toFixed(2)}°  pitch ${x.pitch.toFixed(2)}° ${x.stable ? '· stabil' : ''}`; });
  addEventListener('hashchange', off, { once: true });
  const msg = document.getElementById('calmsg');
  const wizard = async (axis, how) => {
    if (!confirm(`Langkah 1: HP tegak di permukaan tetap. Jangan disentuh setelah menekan OK (2 detik).`)) return;
    msg.textContent = 'Mengukur posisi 1…'; const a = await sampleRaw(2500);
    if (!a) { msg.textContent = 'Sensor tidak terbaca.'; return; }
    if (!confirm(`Langkah 2: ${how}, di permukaan yang sama. Tekan OK lalu jangan disentuh.`)) return;
    msg.textContent = 'Mengukur posisi 2…'; const b = await sampleRaw(2500);
    if (!b) { msg.textContent = 'Sensor tidak terbaca.'; return; }
    const o = (a[axis] + b[axis]) / 2;
    await setSetting(`${axis}_offset`, +o.toFixed(3));
    const s2 = await settings(); setOffset({ roll: s2.roll_offset, pitch: s2.pitch_offset });
    msg.textContent = `Koreksi ${axis} = ${o.toFixed(2)}° (posisi 1: ${a[axis].toFixed(2)}°, posisi 2: ${b[axis].toFixed(2)}°). Kemiringan permukaan ≈ ${((a[axis] - b[axis]) / 2).toFixed(2)}°.`;
  };
  document.getElementById('cal-roll').onclick = () => wizard('roll', 'Balik HP 180° (bagian atas HP menjadi di bawah)');
  document.getElementById('cal-pitch').onclick = () => wizard('pitch', 'Putar HP 180° sehingga kamera menghadap arah sebaliknya, tetap tegak');
  document.getElementById('cal-reset').onclick = async () => { await setSetting('roll_offset', 0); await setSetting('pitch_offset', 0); setOffset({ roll: 0, pitch: 0 }); toast('Koreksi dinolkan'); pageSettings(); };
  document.getElementById('persist').onclick = async () => { const ok = await requestPersist(); toast(ok ? 'Penyimpanan permanen aktif' : 'Browser menolak; instal aplikasi lalu coba lagi'); pageSettings(); };
  document.getElementById('wipe').onclick = async () => {
    if (!confirm('Hapus SEMUA peserta, foto, uji dinding, dan uji kedalaman di HP ini? Pastikan sudah diekspor. Tidak bisa dibatalkan.')) return;
    if (prompt('Ketik HAPUS untuk melanjutkan') !== 'HAPUS') return;
    await db.clear('photos'); await db.clear('participants'); await db.clear('wall'); await db.clear('depth'); toast('Semua data dihapus'); location.hash = '#/';
  };
}

async function pageExport() {
  setTitle('Ekspor', true);
  view.innerHTML = `<div class="card"><h2>Ekspor ke komputer</h2>
    <p class="small">Membuat satu file ZIP berisi CSV hasil ukur, CSV posisi titik, foto asli, foto bertanda, dan metadata.
    File tersimpan di folder <b>Download</b> HP. Pindahkan ke laptop dengan kabel USB.</p>
    <button class="btn block" id="go">Buat file ZIP</button><div id="pm" class="small muted" style="margin-top:8px"></div></div>
    <div class="card small muted">Lakukan ekspor setiap selesai pengambilan data hari itu. Data hanya tersimpan di HP ini.</div>`;
  document.getElementById('go').onclick = async () => {
    const pm = document.getElementById('pm'), btn = document.getElementById('go'); btn.disabled = true;
    try {
      const blob = await buildExport((t, f) => { pm.textContent = `${t} ${Math.round(f * 100)}%`; });
      const d = new Date(), pad = n => String(n).padStart(2, '0');
      const name = `AntroForm3_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.zip`;
      const url = URL.createObjectURL(blob);
      pm.innerHTML = `Selesai (${(blob.size / 1e6).toFixed(1)} MB). <a href="${url}" download="${name}">Unduh lagi</a>`;
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      await setSetting('last_export', d.toISOString());
      if (navigator.canShare?.({ files: [new File([blob], name, { type: 'application/zip' })] })) {
        const sh = document.createElement('button'); sh.className = 'btn sec block'; sh.style.marginTop = '8px'; sh.textContent = 'Bagikan file…';
        sh.onclick = () => navigator.share({ files: [new File([blob], name, { type: 'application/zip' })], title: name }).catch(() => { });
        pm.after(sh);
      }
    } catch (e) { pm.textContent = 'Gagal: ' + (e?.message || e); }
    btn.disabled = false;
  };
}

const wall = wallPages({ view, setTitle, toast, busy, loadBitmap, rotateBlob });
const depth = depthPages({ view, setTitle, toast, busy, loadBitmap, rotateBlob, esc });
async function route() {
  const h = location.hash || '#/';
  const m = h.match(/^#\/p\/(.+)$/);
  if (m) return pageParticipant(decodeURIComponent(m[1]));
  if (h === '#/wall') return wall.list();
  if (h.startsWith('#/wall/')) return wall.detail(h.slice(7));
  if (h === '#/depth') return depth.list();
  if (h.startsWith('#/depth/')) return depth.detail(h.slice(8));
  if (h === '#/set') return pageSettings();
  if (h === '#/exp') return pageExport();
  return pageHome();
}
addEventListener('hashchange', route);

(async () => {
  const s = await settings(); setOffset({ roll: s.roll_offset, pitch: s.pitch_offset });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const old = navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (old) toast('Versi baru sudah siap. Tutup aplikasi, lalu buka lagi.', 8000); });
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }
  requestPersist();
  route();
})();

// untuk pengujian
window.AF3 = { db, autoDetect, computeDims, buildExport, processPhoto, VERSION, levelState };
