// Kamera langsung: sensor kedataran + pemeriksaan postur MediaPipe + hitung mundur otomatis.
import { loadPose, detectVideo, poseCheck, CONNECTIONS } from './pose.js';
import { startLevel, onLevel, state as levelState } from './level.js';

function beep(f = 880, ms = 120) {
  try {
    const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain();
    o.frequency.value = f; o.connect(g); g.connect(a.destination); g.gain.value = 0.15; o.start();
    setTimeout(() => { o.stop(); a.close(); }, ms);
  } catch { }
}

/**
 * @param {{view:'side'|'front'|'wall'|'depth', title:string, guide?:string, limit:number, strict:boolean}} o
 * @returns {Promise<null|{blob:Blob, meta:Object}>}
 */
export function openCamera(o) {
  const wall = o.view === 'wall' || o.view === 'depth'; // uji dinding dan uji kedalaman: tanpa model pose, rana selalu memakai hitung mundur
  return new Promise(resolve => {
    const root = document.createElement('div'); root.className = 'cam';
    root.innerHTML = `
      <div class="stage"><video playsinline muted autoplay></video><canvas class="ov"></canvas>
        <div class="hud"></div><div class="checks"></div>
        <div class="level"><div class="ring"></div><div class="dot"></div><div class="val"></div></div>
        <div class="count hide"></div></div>
      <div class="opts">
        <label class="${wall ? 'hide' : ''}"><input type="checkbox" data-a="auto" ${wall ? '' : 'checked'}> Otomatis 3-2-1</label>
        <span class="zoom hide">Zoom <input type="range" data-a="zoom" min="1" max="1" step="0.1" value="1"> <b class="zv">1×</b></span>
        <select data-a="cam" style="max-width:140px"></select>
      </div>
      <div class="bar">
        <button class="btn sm sec" data-a="close">✕ Batal</button>
        <button class="shutter" data-a="shot" aria-label="Ambil foto"></button>
        <span class="small" style="color:#aaa;width:80px;text-align:right" data-a="res"></span>
      </div>`;
    document.body.appendChild(root);
    const video = root.querySelector('video'), ov = root.querySelector('canvas.ov'), hud = root.querySelector('.hud'),
      checks = root.querySelector('.checks'), count = root.querySelector('.count'), dot = root.querySelector('.level .dot'),
      lval = root.querySelector('.level .val'), shutter = root.querySelector('.shutter');
    const $ = a => root.querySelector(`[data-a="${a}"]`);
    hud.textContent = o.title;
    let stream = null, track = null, closed = false, prev = null, readySince = 0, counting = false, lastRes = null, lastT = 0;

    const lvlOff = onLevel(s => {
      const lim = o.limit;
      const ok = Math.abs(s.roll) <= lim && Math.abs(s.pitch) <= lim;
      const cl = v => Math.max(-1, Math.min(1, v / (lim * 6)));
      dot.style.left = (42 + cl(s.roll) * 40) + 'px'; dot.style.top = (42 + cl(s.pitch) * 40) + 'px';
      dot.style.background = ok ? (s.stable ? '#2e7d32' : '#9ccc65') : '#c62828';
      lval.textContent = `roll ${s.roll.toFixed(1)}°  pitch ${s.pitch.toFixed(1)}°`;
    });

    async function listCams() {
      try {
        const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
        const sel = $('cam');
        sel.innerHTML = devs.map((d, i) => `<option value="${d.deviceId}">${d.label || 'Kamera ' + (i + 1)}</option>`).join('');
        if (track) sel.value = track.getSettings().deviceId || '';
      } catch { }
    }
    async function start(deviceId) {
      stream?.getTracks().forEach(t => t.stop());
      const v = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } };
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...v, width: { ideal: 4096 }, height: { ideal: 3072 } } });
      } catch (e) { hud.textContent = 'Kamera tidak dapat dibuka: ' + (e.name === 'NotAllowedError' ? 'izin ditolak.' : e.message); return; }
      track = stream.getVideoTracks()[0];
      video.srcObject = stream; await video.play().catch(() => { });
      const caps = track.getCapabilities?.() || {};
      if (caps.zoom && caps.zoom.max > caps.zoom.min) {
        root.querySelector('.zoom').classList.remove('hide');
        const z = $('zoom'); z.min = caps.zoom.min; z.max = caps.zoom.max; z.step = caps.zoom.step || 0.1; z.value = track.getSettings().zoom || caps.zoom.min;
        root.querySelector('.zv').textContent = (+z.value).toFixed(1) + '×';
      }
      listCams();
    }
    $('zoom').oninput = async e => { try { await track.applyConstraints({ advanced: [{ zoom: +e.target.value }] }); root.querySelector('.zv').textContent = (+e.target.value).toFixed(1) + '×'; } catch { } };
    $('cam').onchange = e => start(e.target.value);

    function rect() {
      const W = ov.clientWidth, H = ov.clientHeight, vw = video.videoWidth || 1, vh = video.videoHeight || 1, k = Math.min(W / vw, H / vh);
      return { x: (W - vw * k) / 2, y: (H - vh * k) / 2, w: vw * k, h: vh * k, W, H };
    }
    function drawOv(lm, ok) {
      const r = rect(), d = devicePixelRatio || 1; ov.width = r.W * d; ov.height = r.H * d;
      const g = ov.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, r.W, r.H);
      g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1; g.setLineDash([6, 6]);
      g.beginPath(); g.moveTo(r.x + r.w / 2, r.y); g.lineTo(r.x + r.w / 2, r.y + r.h);
      if (wall) { g.moveTo(r.x, r.y + r.h / 2); g.lineTo(r.x + r.w, r.y + r.h / 2); }
      g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '12px sans-serif'; g.fillText(wall ? (o.guide || 'silang → tengah kertas tengah') : 'garis tengah → titik tengah bangku', r.x + r.w / 2 + 6, r.y + 16);
      if (!lm) return;
      g.strokeStyle = ok ? '#66bb6a' : '#ffa726'; g.lineWidth = 3;
      for (const [a, b] of CONNECTIONS) {
        if ((lm[a].v ?? 0) < 0.4 || (lm[b].v ?? 0) < 0.4) continue;
        g.beginPath(); g.moveTo(r.x + lm[a].x * r.w, r.y + lm[a].y * r.h); g.lineTo(r.x + lm[b].x * r.w, r.y + lm[b].y * r.h); g.stroke();
      }
    }
    function lvlOk() { const s = levelState(); return s.available && Math.abs(s.roll) <= o.limit && Math.abs(s.pitch) <= o.limit && s.stable; }

    async function loop() {
      if (closed) return;
      const t = performance.now();
      if (video.readyState >= 2 && t - lastT > 90) {
        lastT = t;
        let lm = null;
        if (!wall) try { lm = await detectVideo(video, t); } catch { }
        const asp = (video.videoWidth || 1) / (video.videoHeight || 1);
        const res = wall ? { items: [] } : poseCheck(lm, o.view, prev, asp, o.strict); prev = lm;
        const ls = levelState();
        res.items.unshift({ ok: lvlOk(), text: ls.available ? `HP datar (≤ ${o.limit}°) dan stabil` : 'Sensor kedataran tidak tersedia' });
        res.ready = res.items.every(x => x.ok);
        lastRes = res;
        checks.innerHTML = res.items.map(x => `<div class="${x.ok ? 'v' : 'x'}">${x.ok ? '✓' : '✗'} ${x.text}</div>`).join('');
        shutter.classList.toggle('ready', res.ready);
        drawOv(lm, res.ready);
        if (res.ready) { if (!readySince) readySince = t; } else readySince = 0;
        if ($('auto').checked && readySince && t - readySince > 1000 && !counting) countdown();
      }
      requestAnimationFrame(loop);
    }

    async function countdown(auto = true) {
      counting = true; count.classList.remove('hide');
      for (const n of [3, 2, 1]) {
        count.textContent = n; beep(660);
        await new Promise(r => setTimeout(r, 1000));
        if (closed) return;
        if (auto && !lastRes?.ready) { count.textContent = '✗'; beep(220, 300); await new Promise(r => setTimeout(r, 600)); count.classList.add('hide'); counting = false; readySince = 0; return; }
      }
      count.textContent = '📷'; beep(1200, 150);
      await capture(auto);
      count.classList.add('hide'); counting = false;
    }

    async function capture(auto) {
      const ls = levelState();
      const meta = {
        view: o.view, time: new Date().toISOString(), auto, ready: !!lastRes?.ready,
        checks: lastRes?.items || [], roll: ls.available ? +ls.roll.toFixed(2) : null, pitch: ls.available ? +ls.pitch.toFixed(2) : null,
        level_stable: !!ls.stable, track: track?.getSettings?.() || {}, video_w: video.videoWidth, video_h: video.videoHeight,
      };
      let blob = null;
      try {
        if ('ImageCapture' in window && track) {
          const ic = new ImageCapture(track);
          blob = await ic.takePhoto();
          meta.method = 'takePhoto';
        }
      } catch (e) { meta.takePhotoError = String(e?.message || e); }
      if (!blob) {
        const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
        c.getContext('2d').drawImage(video, 0, 0);
        blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.95)); meta.method = 'videoFrame';
      }
      finish({ blob, meta });
    }
    function finish(v) {
      if (closed) return; closed = true;
      lvlOff(); stream?.getTracks().forEach(t => t.stop()); root.remove(); resolve(v);
    }
    shutter.onclick = () => {
      if (counting) return;
      if (!lastRes?.ready && !confirm('Belum semua syarat terpenuhi. Ambil foto tetap? (akan dicatat)')) return;
      if (wall) countdown(false); else capture(false); // hitung mundur memberi waktu getaran sentuhan reda
    };
    $('close').onclick = () => finish(null);

    (async () => {
      await startLevel();
      await start();
      if (wall) return loop();
      hud.textContent = o.title + ' – memuat model pose…';
      try { await loadPose(); hud.textContent = o.title; } catch { hud.textContent = o.title + ' (model pose gagal dimuat; foto manual tetap bisa)'; }
      loop();
    })();
  });
}
