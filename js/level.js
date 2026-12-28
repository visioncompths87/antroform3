// Kedataran HP dari sensor gravitasi (akselerometer). Berjalan tanpa jaringan.
// roll  = HP miring ke kiri/kanan; pitch = HP mendongak/menunduk. 0° = HP tegak sempurna (potret).
const listeners = new Set();
let g = null, last = [], started = false, granted = false, offset = { roll: 0, pitch: 0 };

export function setOffset(o) { offset = { roll: +o.roll || 0, pitch: +o.pitch || 0 }; }

function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null) return;
  const k = 0.15; // filter lolos-rendah
  g = g ? { x: g.x + k * (a.x - g.x), y: g.y + k * (a.y - g.y), z: g.z + k * (a.z - g.z) } : { x: a.x, y: a.y, z: a.z };
  const s = state();
  const t = performance.now();
  last.push({ t, roll: s.roll, pitch: s.pitch });
  while (last.length && t - last[0].t > 1000) last.shift();
  listeners.forEach(f => f(s));
}

/** Sudut mentah (sebelum koreksi) dari vektor gravitasi. */
export function rawAngles(v = g) {
  if (!v) return null;
  let { x, y, z } = v;
  if (y < 0) { x = -x; y = -y; z = -z; } // samakan arah: sumbu-y layar ke atas
  const roll = Math.atan2(x, y) * 180 / Math.PI;
  const pitch = Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI;
  return { roll, pitch };
}

export function state() {
  const r = rawAngles();
  if (!r) return { available: false };
  const roll = r.roll - offset.roll, pitch = r.pitch - offset.pitch;
  let stable = false;
  if (last.length > 5 && last[last.length - 1].t - last[0].t > 800) {
    const rs = last.map(q => q.roll), ps = last.map(q => q.pitch);
    stable = (Math.max(...rs) - Math.min(...rs)) < 0.3 && (Math.max(...ps) - Math.min(...ps)) < 0.3;
  }
  return { available: true, roll, pitch, stable, raw: r };
}

export async function startLevel() {
  if (!started) { window.addEventListener('devicemotion', onMotion); started = true; }
  if (granted) return true;
  // Sebagian browser (iPhone, Chrome terbaru) meminta izin gerak lebih dulu. Izin hanya muncul setelah layar
  // disentuh, jadi bila belum diberikan, diminta lagi setiap kali kamera atau Pengaturan dibuka.
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      granted = await DeviceMotionEvent.requestPermission() === 'granted';
      return granted;
    }
  } catch { return false; }
  granted = true;
  return true;
}
export function onLevel(f) { listeners.add(f); return () => listeners.delete(f); }

/** Rata-rata sudut mentah selama ms milidetik (untuk koreksi sensor). */
export function sampleRaw(ms = 2000) {
  return new Promise(res => {
    const rs = [], ps = [];
    const off = onLevel(() => { const r = rawAngles(); if (r) { rs.push(r.roll); ps.push(r.pitch); } });
    setTimeout(() => {
      off();
      if (!rs.length) return res(null);
      const m = a => a.reduce((s, v) => s + v, 0) / a.length;
      res({ roll: m(rs), pitch: m(ps), n: rs.length });
    }, ms);
  });
}
