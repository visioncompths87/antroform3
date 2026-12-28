// Layar penandaan: titik hasil deteksi otomatis dapat digeser dengan jari (geser relatif + kaca pembesar),
// zoom dua jari, dan geser halus per piksel.
import { POINTS, DIMS, DEPTH_DIMS, computeDims, labelOf } from './dims.js';

export const SRC_COL = { stiker: '#2e7d32', penanda: '#1565c0', a4: '#E36414', siluet: '#6a1b9a', pose: '#00838f', perkiraan: '#ef6c00', manual: '#111111' };
export const SRC_NAME = { penanda: 'penanda biru', a4: 'kertas A4', siluet: 'siluet', pose: 'pose', perkiraan: 'perkiraan – cek!', manual: 'digeser manual' };

const LINES = { side: [['FL1', 'FL2', '#1565c0', 'lantai'], ['SD1', 'SD2', '#1565c0', 'dudukan']], front: [] };

/** Gambar penanda di atas konteks (dipakai di layar dan untuk ekspor foto bertanda). u = ukuran dasar piksel. */
export function drawOverlay(g, view, pts, u, opt = {}) {
  const P = id => pts[id];
  // garis acuan (diperpanjang)
  for (const [a, b, col, lab] of LINES[view]) {
    const p = P(a), q = P(b);
    if (!p || !q) continue;
    const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1, ext = 0.6 * L;
    g.strokeStyle = col; g.lineWidth = u * 0.9; g.setLineDash([u * 4, u * 3]);
    g.beginPath(); g.moveTo(p.x - dx / L * ext, p.y - dy / L * ext); g.lineTo(q.x + dx / L * ext, q.y + dy / L * ext); g.stroke();
    g.setLineDash([]);
    if (opt.labels !== false) { g.fillStyle = col; g.font = `${u * 6}px sans-serif`; g.fillText(lab, q.x + dx / L * ext + u * 3, q.y + dy / L * ext); }
  }
  // kertas A4
  if (P('A4a') && P('A4b')) {
    g.strokeStyle = '#E36414'; g.lineWidth = u * 1.2;
    g.beginPath(); g.moveTo(P('A4a').x, P('A4a').y); g.lineTo(P('A4b').x, P('A4b').y); g.stroke();
  }
  drawPoints(g, POINTS[view], pts, u, opt);
}

export function drawPoints(g, defs, pts, u, opt = {}) {
  for (const d of defs) {
    const p = pts[d.id];
    if (!p) continue;
    const col = SRC_COL[p.src] || '#111', r = u * 3.2;
    g.lineWidth = u * 0.9;
    g.strokeStyle = '#fff'; g.beginPath(); g.arc(p.x, p.y, r + u * 0.8, 0, 7); g.stroke();
    g.strokeStyle = col; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(p.x - r * 1.8, p.y); g.lineTo(p.x - r * 0.4, p.y); g.moveTo(p.x + r * 0.4, p.y); g.lineTo(p.x + r * 1.8, p.y);
    g.moveTo(p.x, p.y - r * 1.8); g.lineTo(p.x, p.y - r * 0.4); g.moveTo(p.x, p.y + r * 0.4); g.lineTo(p.x, p.y + r * 1.8); g.stroke();
    if (p.src === 'perkiraan') { g.setLineDash([u * 1.5, u * 1.5]); g.beginPath(); g.arc(p.x, p.y, r * 2.4, 0, 7); g.stroke(); g.setLineDash([]); }
    if (opt.labels !== false) {
      g.font = `bold ${u * 5}px sans-serif`;
      g.lineWidth = u * 1.6; g.strokeStyle = 'rgba(255,255,255,.9)';
      g.strokeText(d.label ?? d.id, p.x + r * 2, p.y - r * 1.2);
      g.fillStyle = col; g.fillText(d.label ?? d.id, p.x + r * 2, p.y - r * 1.2);
    }
    if (opt.selected === d.id) { g.strokeStyle = '#ffeb3b'; g.lineWidth = u * 1.2; g.beginPath(); g.arc(p.x, p.y, r * 3, 0, 7); g.stroke(); }
  }
}

/**
 * custom (opsional, dipakai uji dinding dan uji kedalaman): { defs, draw(g, pts, u, opt), panel(pts) => html }.
 * Tambahan bila perlu: snap(id, titik, jangkauan) menempelkan ketukan ke tepi; redetectText; noRedetect.
 * Dengan custom, titik boleh belum ada: ketuk tombol titik, lalu ketuk letaknya di foto.
 * Tanpa custom, tombol titik memperbesar foto ke titik itu. corrected(pts) => ukuran terkoreksi jarak atau null.
 */
export function openEditor({ bmp, view, points, title, onRedetect, opts = {}, custom = null, corrected = null }) {
  const defs = custom?.defs ?? POINTS[view];
  return new Promise(resolve => {
    const t0 = performance.now();
    let pts = JSON.parse(JSON.stringify(points));
    const root = document.createElement('div'); root.className = 'ed';
    root.innerHTML = `
      <div class="cv"><canvas class="main"></canvas><div class="loupe hide"><canvas class="lp" width="150" height="150"></canvas></div><div class="msg"></div></div>
      <div class="pick">${defs.map(d => `<button data-p="${d.id}">${d.label}</button>`).join('')}</div>
      <div class="panel"><div class="legend small"></div><table class="dims"></table><div class="pl small muted"></div></div>
      <div class="tools">
        <button class="btn sm sec" data-a="fit">⤢ Pas</button>
        <button class="btn sm sec" data-a="lab">Label</button>
        <button class="btn sm sec" data-a="re">↻ Deteksi ulang</button>
        <span class="grow"></span>
        <button class="btn sm sec" data-a="L">←</button><button class="btn sm sec" data-a="U">↑</button>
        <button class="btn sm sec" data-a="D">↓</button><button class="btn sm sec" data-a="R">→</button>
        <span class="grow"></span>
        <button class="btn sm bad" data-a="cancel">Batal</button>
        <button class="btn sm ok" data-a="save">Simpan</button>
      </div>`;
    document.body.appendChild(root);
    const cvWrap = root.querySelector('.cv'), cv = root.querySelector('canvas.main'), g = cv.getContext('2d');
    const loupe = root.querySelector('.loupe'), lp = root.querySelector('canvas.lp').getContext('2d');
    const msg = root.querySelector('.msg');
    const $ = a => root.querySelector(`[data-a="${a}"]`);
    let s = 1, tx = 0, ty = 0, labels = true, sel = null, dirty = true, armed = null, fitted = true;
    const dpr = () => devicePixelRatio || 1;

    function fit() {
      const W = cvWrap.clientWidth, H = cvWrap.clientHeight;
      s = Math.min(W / bmp.width, H / bmp.height); tx = (W - bmp.width * s) / 2; ty = (H - bmp.height * s) / 2; fitted = true; dirty = true;
    }
    function resize() { cv.width = cvWrap.clientWidth * dpr(); cv.height = cvWrap.clientHeight * dpr(); dirty = true; }
    const toImg = (sx, sy) => ({ x: (sx - tx) / s, y: (sy - ty) / s });

    const nextMissing = () => defs.find(d => !pts[d.id])?.id ?? null;
    function customPanel() {
      root.querySelector('.panel').innerHTML = custom.panel(pts);
      root.querySelectorAll('[data-p]').forEach(b => { b.className = b.dataset.p === armed ? 'arm' : pts[b.dataset.p] ? 'done' : ''; });
      root.querySelector('.pick .arm')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    }
    function panel() {
      if (custom) return customPanel();
      const r = computeDims(view, pts, opts);
      const c = view === 'side' ? corrected?.(pts) : null, n = v => v == null ? '–' : v.toFixed(1);
      const rows = DIMS.filter(d => d.view === view).map(d => `<tr><td>${d.d}</td><td>${d.name}</td><td class="n">${n(r.dims[d.key])}</td>${view === 'side' ? `<td class="n">${DEPTH_DIMS.includes(d.key) ? n(c?.[d.key]) : ''}</td>` : ''}</tr>`).join('');
      root.querySelector('table.dims').innerHTML = `<tr><th>No</th><th>Dimensi (mm)</th><th class="n">Hasil</th>${view === 'side' ? '<th class="n">Dikoreksi</th>' : ''}</tr>${rows}`;
      const est = POINTS[view].filter(d => pts[d.id]?.src === 'perkiraan').map(d => d.label);
      root.querySelectorAll('[data-p]').forEach(b => { const p = pts[b.dataset.p]; b.className = b.dataset.p === sel ? 'arm' : p && p.src !== 'perkiraan' ? 'done' : ''; });
      root.querySelector('.pl').innerHTML = (r.scale ? `Skala: ${r.scale.k.toFixed(3)} mm/piksel (A4 = ${r.scale.a4px.toFixed(0)} piksel). ` : 'Skala belum ada: tandai kedua ujung kertas A4. ')
        + (est.length ? `<b style="color:#ef6c00">Perlu dicek (perkiraan): ${est.join(', ')}</b>` : 'Periksa tiap titik: ketuk namanya di atas, lalu geser ke tepi tubuh.')
        + (sel ? `<br>Terpilih: <b>${labelOf(view, sel)}</b> – ${POINTS[view].find(d => d.id === sel)?.name}` : '');
      root.querySelector('.legend').innerHTML = Object.entries(SRC_NAME).map(([k, v]) => `<span><i style="background:${SRC_COL[k]}"></i>${v}</span>`).join('');
    }
    function draw() {
      if (!dirty) return requestAnimationFrame(draw);
      dirty = false;
      const k = dpr();
      g.setTransform(k, 0, 0, k, 0, 0);
      g.fillStyle = '#1b1f24'; g.fillRect(0, 0, cv.width, cv.height);
      g.setTransform(k * s, 0, 0, k * s, k * tx, k * ty);
      g.imageSmoothingEnabled = s < 2;
      g.drawImage(bmp, 0, 0);
      (custom ? custom.draw : (...a) => drawOverlay(a[0], view, ...a.slice(1)))(g, pts, 2.2 / s, { labels, selected: sel });
      msg.textContent = armed ? `Ketuk: ${defs.find(d => d.id === armed).name}` : `${(s * 100).toFixed(0)}%`;
      requestAnimationFrame(draw);
    }
    function showLoupe(p) {
      if (!p) { loupe.classList.add('hide'); return; }
      loupe.classList.remove('hide');
      const half = 20;
      lp.imageSmoothingEnabled = false;
      lp.fillStyle = '#000'; lp.fillRect(0, 0, 150, 150);
      lp.drawImage(bmp, p.x - half, p.y - half, half * 2, half * 2, 0, 0, 150, 150);
      lp.strokeStyle = '#ffeb3b'; lp.lineWidth = 1;
      lp.beginPath(); lp.moveTo(75, 0); lp.lineTo(75, 150); lp.moveTo(0, 75); lp.lineTo(150, 75); lp.stroke();
    }

    // ---------- sentuh / mouse ----------
    const ptrs = new Map();
    let mode = null, grab = null, pinch = null;
    cvWrap.addEventListener('pointerdown', e => {
      cvWrap.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (ptrs.size === 1) {
        let best = null, bd = 34;
        if (!armed) for (const d of defs) {
          const p = pts[d.id]; if (!p) continue;
          const dd = Math.hypot(p.x * s + tx - e.offsetX, p.y * s + ty - e.offsetY);
          if (dd < bd) { bd = dd; best = d.id; }
        }
        if (best) { mode = 'drag'; sel = best; grab = { sx: e.offsetX, sy: e.offsetY, px: pts[best].x, py: pts[best].y }; showLoupe(pts[best]); panel(); }
        else { mode = 'pan'; grab = { sx: e.offsetX, sy: e.offsetY, tx, ty }; }
      } else if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        mode = 'pinch'; showLoupe(null);
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, s, tx, ty };
      }
      dirty = true;
    });
    cvWrap.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (mode === 'drag' && sel) {
        if (custom && !grab.moved) { // sentuhan memilih titik tidak boleh ikut menggesernya
          if (Math.hypot(e.offsetX - grab.sx, e.offsetY - grab.sy) < 5) return;
          grab = { ...grab, sx: e.offsetX, sy: e.offsetY, moved: true };
        }
        // geser relatif: jari tidak perlu menutupi titik; gerakan diperhalus 1/2
        const f = 0.5 / s;
        pts[sel] = { ...pts[sel], x: grab.px + (e.offsetX - grab.sx) * f, y: grab.py + (e.offsetY - grab.sy) * f, src: 'manual' };
        showLoupe(pts[sel]);
      } else if (mode === 'pan') {
        tx = grab.tx + e.offsetX - grab.sx; ty = grab.ty + e.offsetY - grab.sy; fitted = false;
      } else if (mode === 'pinch' && ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const ns = Math.max(0.05, Math.min(20, pinch.s * d / pinch.d));
        const ix = (pinch.mx - pinch.tx) / pinch.s, iy = (pinch.my - pinch.ty) / pinch.s;
        s = ns; tx = mx - ix * s; ty = my - iy * s; fitted = false;
      }
      dirty = true;
    });
    const up = e => {
      ptrs.delete(e.pointerId);
      if (mode === 'drag') panel();
      if (mode === 'pan' && armed && e.type === 'pointerup' && Math.hypot(e.offsetX - grab.sx, e.offsetY - grab.sy) < 8) {
        const q = toImg(grab.sx, grab.sy);
        pts[armed] = { ...(custom.snap ? custom.snap(armed, q, 14 / s) : q), src: 'manual' }; sel = armed; armed = nextMissing(); panel();
      }
      if (ptrs.size === 0) { mode = null; showLoupe(null); }
      dirty = true;
    };
    cvWrap.addEventListener('pointerup', up);
    cvWrap.addEventListener('pointercancel', up);
    cvWrap.addEventListener('wheel', e => {
      e.preventDefault();
      const f = Math.exp(-e.deltaY * 0.0015), ix = (e.offsetX - tx) / s, iy = (e.offsetY - ty) / s;
      s = Math.max(0.05, Math.min(20, s * f)); tx = e.offsetX - ix * s; ty = e.offsetY - iy * s; fitted = false; dirty = true;
    }, { passive: false });

    const nudge = (dx, dy) => { if (!sel) return; pts[sel] = { ...pts[sel], x: pts[sel].x + dx, y: pts[sel].y + dy, src: 'manual' }; panel(); dirty = true; };
    $('L').onclick = () => nudge(-1, 0); $('R').onclick = () => nudge(1, 0); $('U').onclick = () => nudge(0, -1); $('D').onclick = () => nudge(0, 1);
    $('fit').onclick = fit;
    $('lab').onclick = () => { labels = !labels; dirty = true; };
    $('re').onclick = async () => {
      if (!onRedetect) return;
      if (!confirm(custom ? custom.redetectText ?? 'Cari ulang tepi ketiga kertas? Titik 1 dan 2 tidak berubah.' : 'Deteksi ulang akan mengganti semua titik. Lanjutkan?')) return;
      msg.textContent = 'Mendeteksi…';
      pts = await onRedetect(pts); if (custom) armed = nextMissing(); panel(); dirty = true;
    };
    root.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => {
      const id = b.dataset.p;
      if (custom) armed = armed === id ? null : id;
      else if (pts[id]) { // perbesar ke titik supaya mudah digeser
        sel = id; s = Math.max(s, 5 * Math.min(cvWrap.clientWidth / bmp.width, cvWrap.clientHeight / bmp.height)); fitted = false;
        tx = cvWrap.clientWidth / 2 - pts[id].x * s; ty = cvWrap.clientHeight / 2 - pts[id].y * s;
      }
      panel(); dirty = true;
    }; });
    if (custom) armed = nextMissing();
    if (custom?.noRedetect) $('re').classList.add('hide');
    const close = saved => { root.remove(); ro.disconnect(); resolve({ saved, points: pts, seconds: Math.round((performance.now() - t0) / 1000) }); };
    $('cancel').onclick = () => close(false);
    $('save').onclick = () => close(true);
    // Panel hasil dapat berubah tinggi, jadi kanvas mengikuti ukuran wadahnya, bukan hanya ukuran jendela.
    // Tanpa ini gambar tertarik dan ketukan meleset dari letak sebenarnya.
    const ro = new ResizeObserver(() => { resize(); if (fitted) fit(); });
    ro.observe(cvWrap);
    requestAnimationFrame(() => { resize(); fit(); panel(); draw(); });
  });
}
