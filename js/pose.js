// MediaPipe Pose Landmarker (berkas lokal di vendor/, berjalan di HP tanpa jaringan).
// Dipakai untuk: (1) pemeriksaan siap foto, (2) letak awal titik ukur dan siluet tubuh. Titiknya diperiksa dan digeser sendiri sebelum dipakai mengukur.
let lmk = null, mode = null, loading = null;
const base = new URL('../vendor/', import.meta.url).href;

export async function loadPose() {
  if (lmk) return lmk;
  loading ??= (async () => {
    const { FilesetResolver, PoseLandmarker } = await import('../vendor/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks(base + 'wasm');
    const opts = d => ({
      baseOptions: { modelAssetPath: base + 'pose_landmarker_full.task', delegate: d },
      runningMode: 'VIDEO', numPoses: 1, outputSegmentationMasks: true,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { lmk = await PoseLandmarker.createFromOptions(files, opts('GPU')); }
    catch { lmk = await PoseLandmarker.createFromOptions(files, opts('CPU')); }
    mode = 'VIDEO';
    return lmk;
  })();
  try { return await loading; } catch (e) { loading = null; throw e; }
}
async function setMode(m) { const l = await loadPose(); if (mode !== m) { await l.setOptions({ runningMode: m }); mode = m; } return l; }

const pack = r => r?.landmarks?.[0]?.map(p => ({ x: p.x, y: p.y, z: p.z, v: Math.min(p.visibility ?? 0, p.presence ?? 1) })) || null;

export async function detectVideo(video, t) {
  const l = await setMode('VIDEO');
  const r = l.detectForVideo(video, t);
  const out = pack(r);
  r.segmentationMasks?.forEach(m => m.close());
  return out;
}

/** Foto diam: titik tubuh + topeng siluet (Float32, 0..1) pada ukuran kanvas yang diberikan. */
export async function detectImage(canvas) {
  const l = await setMode('IMAGE');
  const r = l.detect(canvas);
  const lm = pack(r);
  let mask = null;
  const m = r.segmentationMasks?.[0];
  if (m) { mask = { w: m.width, h: m.height, data: m.getAsFloat32Array().slice() }; }
  r.segmentationMasks?.forEach(q => q.close());
  return { lm, mask };
}

export const CONNECTIONS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [28, 30], [0, 2], [0, 5]];
const ang = (a, b, c, asp) => {
  const ux = (a.x - b.x) * asp, uy = a.y - b.y, vx = (c.x - b.x) * asp, vy = c.y - b.y;
  const d = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / d))) * 180 / Math.PI;
};
const tiltFromVertical = (a, b, asp) => Math.abs(Math.atan2((b.x - a.x) * asp, b.y - a.y) * 180 / Math.PI);
const tiltFromHorizontal = (a, b, asp) => { const t = Math.abs(Math.atan2(b.y - a.y, (b.x - a.x) * asp) * 180 / Math.PI); return Math.min(t, 180 - t); };

/** Pemeriksaan postur dan bingkai. view: 'side' (sisi KANAN menghadap kamera) | 'front'. asp = lebar/tinggi gambar. */
export function poseCheck(lm, view, prev, asp, strict = true) {
  const items = [];
  const add = (ok, text) => items.push({ ok, text });
  if (!lm) { add(false, 'Tubuh belum terdeteksi'); return { ready: false, items }; }
  const v = i => lm[i]?.v ?? 0;
  const R = [12, 14, 24, 26, 28], L = [11, 13, 23, 25, 27];
  const ids = view === 'front' ? [...R, ...L] : R;
  add(ids.every(i => v(i) >= 0.6), view === 'front' ? 'Kedua sisi tubuh terlihat' : 'Sisi kanan tubuh terlihat');
  const all = [0, ...ids];
  add(all.every(i => lm[i].x > 0.04 && lm[i].x < 0.96) && lm[0].y > 0.1 && Math.max(lm[27].y, lm[28].y) < 0.95, 'Seluruh tubuh di dalam bingkai');
  const torso = Math.abs((lm[11].y + lm[12].y) / 2 - (lm[23].y + lm[24].y) / 2) || 0.01;
  const sw = Math.abs(lm[11].x - lm[12].x) * asp / torso;
  add(view === 'front' ? sw > 0.55 : sw < 0.45, view === 'front' ? 'Menghadap kamera' : 'Tepat menyamping');
  if (strict) {
    if (view === 'side') {
      const knee = ang(lm[24], lm[26], lm[28], asp), elbow = ang(lm[12], lm[14], lm[16], asp);
      add(knee > 75 && knee < 105, `Lutut ±90° (${knee.toFixed(0)}°)`);
      add(elbow > 70 && elbow < 110, `Siku ±90° (${elbow.toFixed(0)}°)`);
      add(tiltFromHorizontal(lm[24], lm[26], asp) < 15, 'Paha mendatar');
      add(tiltFromVertical(lm[12], lm[14], asp) < 15, 'Lengan atas tegak');
      add(tiltFromHorizontal(lm[8], lm[6], asp) < 20 || v(8) < 0.3, 'Kepala lurus');
    } else {
      add(tiltFromHorizontal(lm[11], lm[12], asp) < 5, 'Bahu sejajar');
      add(tiltFromVertical(lm[11], lm[13], asp) < 15 && tiltFromVertical(lm[12], lm[14], asp) < 15, 'Lengan atas tegak');
    }
  }
  const motion = prev ? Math.max(...all.map(i => Math.hypot(lm[i].x - prev[i].x, lm[i].y - prev[i].y))) : 1;
  add(motion < 0.01, 'Diam');
  return { ready: items.every(x => x.ok), items };
}
