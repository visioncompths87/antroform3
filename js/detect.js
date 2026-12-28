// Deteksi otomatis tanpa stiker di badan: penanda biru (lantai & dudukan), kertas A4 lipat, titik siluet
// (kepala, bokong, lutut, paha, pinggul, deltoid, siku), dan perkiraan dari pose. Semua hasil dapat digeser manual.
import { detectImage } from './pose.js';
import { POINTS } from './dims.js';

const WORK_MAX = 3000, POSE_MAX = 1024;

function drawScaled(bmp, maxSide) {
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height);
  return { c, k };
}

// ---------- komponen terhubung ----------
export function components(mask, w, h, minArea, maxArea) {
  const out = [], stack = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) continue;
    const seed = i;
    let area = 0, minx = w, maxx = 0, miny = h, maxy = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    stack.push(i); mask[i] = 0;
    while (stack.length) {
      const j = stack.pop(), x = j % w, y = (j / w) | 0;
      area++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
      if (x > 0 && mask[j - 1]) { mask[j - 1] = 0; stack.push(j - 1); }
      if (x < w - 1 && mask[j + 1]) { mask[j + 1] = 0; stack.push(j + 1); }
      if (y > 0 && mask[j - w]) { mask[j - w] = 0; stack.push(j - w); }
      if (y < h - 1 && mask[j + w]) { mask[j + w] = 0; stack.push(j + w); }
    }
    if (area >= minArea && area <= maxArea) {
      const cx = sx / area, cy = sy / area;
      out.push({ seed, area, minx, maxx, miny, maxy, cx, cy, vxx: sxx / area - cx * cx, vyy: syy / area - cy * cy, vxy: sxy / area - cx * cy });
    }
  }
  return out;
}

function classify(img) {
  const { data, width: w, height: h } = img, n = w * h;
  const blu = new Uint8Array(n), wht = new Uint8Array(n), drk = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
    if (b > 110 && b - r > 60 && b - g > 15 && r < 130) blu[i] = 1;
    else if (mn > 165 && mx - mn < 45) wht[i] = 1;
    if (mx < 80) drk[i] = 1;
  }
  return { blu, wht, drk };
}

function darkAround(drk, w, h, c, half) {
  let best = 0;
  for (const f of [1.12, 1.22, 1.32]) {
    let n = 0, d = 0;
    const r = half * f;
    for (let k = 0; k < 40; k++) {
      const t = (k / 40) * 4, s = t % 1;
      let x, y;
      if (t < 1) { x = -r + 2 * r * s; y = -r; } else if (t < 2) { x = r; y = -r + 2 * r * s; }
      else if (t < 3) { x = r - 2 * r * s; y = r; } else { x = -r; y = r - 2 * r * s; }
      const X = Math.round(c.x + x), Y = Math.round(c.y + y);
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      n++; d += drk[Y * w + X];
    }
    if (n) best = Math.max(best, d / n);
  }
  return best;
}

function findBlueMarkers(cls, w, h) {
  const res = [];
  for (const c of components(cls.blu, w, h, 10, 0.002 * w * h)) {
    const bw = c.maxx - c.minx + 1, bh = c.maxy - c.miny + 1;
    if (bw < 3 || bh < 3 || bw / bh > 2.5 || bh / bw > 2.5) continue;
    if (c.area / (bw * bh) < 0.45) continue;
    const ctr = { x: (c.minx + c.maxx) / 2, y: (c.miny + c.maxy) / 2 };
    const ring = darkAround(cls.drk, w, h, ctr, Math.max(bw, bh) / 2);
    if (ring < 0.4) continue;
    res.push({ x: ctr.x, y: ctr.y, size: Math.max(bw, bh), score: ring });
  }
  return res;
}

function findA4(cls, w, h, roi) {
  const cands = [];
  for (const c of components(cls.wht.slice(), w, h, Math.max(80, 0.00015 * w * h), 0.03 * w * h)) {
    const tr = c.vxx + c.vyy, det = c.vxx * c.vyy - c.vxy * c.vxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    const l1 = tr / 2 + disc, l2 = Math.max(1e-6, tr / 2 - disc);
    const L = Math.sqrt(12 * l1), W = Math.sqrt(12 * l2);
    if (L / W < 2 || L / W > 10) continue;
    const fill = c.area / (L * W);
    if (fill < 0.55 || fill > 1.3) continue;
    let ux, uy;
    if (Math.abs(c.vxy) > 1e-9) { ux = l1 - c.vyy; uy = c.vxy; } else if (c.vxx >= c.vyy) { ux = 1; uy = 0; } else { ux = 0; uy = 1; }
    const n = Math.hypot(ux, uy); ux /= n; uy /= n;
    if (uy < 0) { ux = -ux; uy = -uy; } // arah ke bawah
    const tilt = Math.abs(Math.atan2(ux, uy) * 180 / Math.PI);
    if (tilt > 35) continue;
    // ujung kertas = ujung daerah putih di sepanjang sumbu (pada pita tengah, bukan sudut)
    let tmin = Infinity, tmax = -Infinity;
    const m2 = cls.wht.slice(), st = [c.seed]; m2[c.seed] = 0;
    while (st.length) {
      const j = st.pop(), x = j % w, y = (j / w) | 0;
      const t = (x - c.cx) * ux + (y - c.cy) * uy, q = -(x - c.cx) * uy + (y - c.cy) * ux;
      if (Math.abs(q) < W / 4) { if (t < tmin) tmin = t; if (t > tmax) tmax = t; }
      if (x > 0 && m2[j - 1]) { m2[j - 1] = 0; st.push(j - 1); }
      if (x < w - 1 && m2[j + 1]) { m2[j + 1] = 0; st.push(j + 1); }
      if (y > 0 && m2[j - w]) { m2[j - w] = 0; st.push(j - w); }
      if (y < h - 1 && m2[j + w]) { m2[j + w] = 0; st.push(j + w); }
    }
    if (!Number.isFinite(tmin)) continue;
    tmin -= 0.5; tmax += 0.5;
    const ends = [{ x: c.cx + ux * tmin, y: c.cy + uy * tmin }, { x: c.cx + ux * tmax, y: c.cy + uy * tmax }];
    const len = Math.hypot(ends[0].x - ends[1].x, ends[0].y - ends[1].y);
    let score = 1;
    if (roi) {
      const d = Math.hypot(c.cx - roi.x, c.cy - roi.y) / roi.H;
      if (len < 0.1 * roi.H || len > 0.5 * roi.H) continue;
      if (d > 0.2) continue; // kertas di anggota badan lain tidak sebidang, jangan dipakai
      score = 1 / (0.05 + d);
    } else score = len;
    cands.push({ a: ends[0], b: ends[1], len, width: W, score });
  }
  cands.sort((p, q) => q.score - p.score);
  return cands[0] || null;
}

// ---------- siluet dari topeng MediaPipe ----------
function maskAt(mask, x, y) { // x,y dalam koordinat topeng
  const X = Math.round(x), Y = Math.round(y);
  if (X < 0 || Y < 0 || X >= mask.w || Y >= mask.h) return 0;
  return mask.data[Y * mask.w + X];
}
function rowExtent(mask, y, x0, x1) {
  let l = -1, r = -1;
  for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(mask.w - 1, Math.ceil(x1)); x++) {
    if (maskAt(mask, x, y) > 0.5) { if (l < 0) l = x; r = x; }
  }
  return l < 0 ? null : { l, r };
}

/** Berjalan dari p (piksel foto) ke arah (dx,dy) sampai keluar dari siluet; null bila mulai di luar atau tepinya terlalu jauh. */
function exitEdge(mask, W, p, dx, dy, limit) {
  const mk = mask.w / W, n = Math.ceil(limit * mk);
  let x = p.x * mk, y = p.y * mk;
  if (maskAt(mask, x, y) <= 0.5) return null;
  for (let i = 0; i < n; i++) {
    if (maskAt(mask, x + dx, y + dy) <= 0.5) return { x: x / mk, y: y / mk };
    x += dx; y += dy;
  }
  return null;
}
/** Foto samping: lutut, paha, dan lipatan belakang lutut dari tepi siluet. */
function sideEdges(mask, W, P, f, H) {
  const out = {}, hip = P(24), knee = P(26), ank = P(28), step = W / mask.w;
  const thigh = t => ({ x: hip.x + (knee.x - hip.x) * t, y: hip.y + (knee.y - hip.y) * t });
  const highest = (t0, t1, limit) => { // titik tertinggi di atas garis tengah paha
    let best = null;
    for (let t = t0; t <= t1; t += 0.02) { const e = exitEdge(mask, W, thigh(t), 0, -1, limit); if (e && (!best || e.y < best.y)) best = e; }
    return best;
  };
  out.S6 = highest(0.9, 1.02, 0.09 * H);
  out.S9 = highest(0.45, 0.7, 0.11 * H);
  for (let y = knee.y - 0.04 * H; y <= knee.y + 0.05 * H; y += step) {
    const e = exitEdge(mask, W, { x: knee.x, y }, f, 0, 0.1 * H);
    if (e && (!out.S7 || (e.x - out.S7.x) * f > 0)) out.S7 = e;
  }
  // popliteal: tepi belakang betis tepat di bawah lutut, setinggi sisi bawah paha di belakangnya
  const calf = exitEdge(mask, W, { x: knee.x + (ank.x - knee.x) * 0.3, y: knee.y + (ank.y - knee.y) * 0.3 }, -f, 0, 0.1 * H);
  if (calf) {
    const x = calf.x - f * 0.015 * H, t = (x - hip.x) / ((knee.x - hip.x) || 1);
    const under = t > 0.3 && t < 1.1 ? exitEdge(mask, W, { x, y: thigh(t).y }, 0, 1, 0.09 * H) : null;
    if (under) out.S8 = { x: calf.x, y: under.y };
  }
  return out;
}
/** Foto depan: sisi luar siku dari tepi siluet. Kanan peserta = kiri gambar. */
function frontElbows(mask, W, P, H) {
  const outer = (p, dir) => {
    let best = null;
    for (let dy = -0.02; dy <= 0.03; dy += 0.005) {
      const e = exitEdge(mask, W, { x: p.x, y: p.y + dy * H }, dir, 0, 0.09 * H);
      if (e && (!best || (e.x - best.x) * dir > 0)) best = e;
    }
    return best;
  };
  return { S4: outer(P(14), -1), S5: outer(P(13), 1) };
}

/**
 * Deteksi lengkap pada satu foto.
 * @param {ImageBitmap} bmp foto ukuran penuh  @param {'side'|'front'} view
 * @returns {{points:Object, info:Object}} titik dalam piksel foto asli
 */
export async function autoDetect(bmp, view) {
  const W = bmp.width, H = bmp.height;
  const info = { pose: false, mask: false, blue: 0, a4: false, w: W, h: H };
  // pose + topeng
  let lm = null, mask = null, pk = 1;
  try {
    const p = drawScaled(bmp, POSE_MAX); pk = p.k;
    const r = await detectImage(p.c); lm = r.lm; mask = r.mask;
  } catch (e) { info.poseError = String(e?.message || e); }
  info.pose = !!lm; info.mask = !!mask;
  const P = i => lm ? { x: lm[i].x * W, y: lm[i].y * H, v: lm[i].v } : null;
  const bodyH = lm ? Math.abs(lm[0].y - Math.max(lm[27].y, lm[28].y)) * H * 1.15 : H * 0.7;
  const f = lm ? Math.sign(lm[0].x - lm[24].x) || 1 : 1; // arah hadap pada foto samping

  // warna (penanda biru, A4) pada resolusi kerja
  const wk = drawScaled(bmp, WORK_MAX);
  const img = wk.c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, wk.c.width, wk.c.height);
  const cls = classify(img);
  const toFull = q => ({ ...q, x: q.x / wk.k, y: q.y / wk.k });
  const blue = view === 'side' ? findBlueMarkers(cls, img.width, img.height).map(toFull) : [];
  info.blue = blue.length;

  // kertas yang sebidang: foto samping = tungkai kanan, foto depan = lengan kanan (lengan kiri bila di kanan tidak ada)
  const limbs = view === 'side' ? [[26, 28]] : [[12, 14], [11, 13]];
  let a4 = null, limb = limbs[0];
  if (lm) for (const l of limbs) {
    const a = P(l[0]), b = P(l[1]);
    a4 = findA4(cls, img.width, img.height, { x: (a.x + b.x) / 2 * wk.k, y: (a.y + b.y) / 2 * wk.k, H: bodyH * wk.k });
    if (a4) { limb = l; break; }
  } else a4 = findA4(cls, img.width, img.height, null);

  const pts = {};
  const set = (id, x, y, src) => { pts[id] = src === 'penanda' ? { x, y, src, ref: true } : { x, y, src }; };
  const add = (p, dx, dy) => p ? { x: p.x + dx * bodyH, y: p.y + dy * bodyH } : null;
  const tmpl = (rx, ry) => ({ x: rx * W, y: ry * H });

  // --- letak awal titik tubuh dari pose, lalu ditempelkan ke tepi siluet bila tepinya terbaca ---
  const guess = view === 'side'
    ? (lm ? {
      S1: add(P(12), 0, -0.03), S3: add(P(14), 0, 0.03), S6: add(P(26), 0, -0.04),
      S7: add(P(26), f * 0.045, 0), S8: add(P(26), -f * 0.02, 0.01),
      S9: add({ x: P(24).x + (P(26).x - P(24).x) * 0.45, y: P(24).y + (P(26).y - P(24).y) * 0.45 }, 0, -0.05),
    } : { S1: tmpl(.45, .3), S3: tmpl(.45, .5), S6: tmpl(.7, .6), S7: tmpl(.74, .64), S8: tmpl(.66, .66), S9: tmpl(.55, .6) })
    : (lm ? {
      S1: add(P(12), 0, -0.03), S2: add(P(11), 0, -0.03), S4: add(P(14), -0.03, 0), S5: add(P(13), 0.03, 0),
    } : { S1: tmpl(.38, .3), S2: tmpl(.62, .3), S4: tmpl(.3, .5), S5: tmpl(.7, .5) });
  for (const [id, e] of Object.entries(guess)) set(id, e.x, e.y, 'perkiraan');
  if (mask && lm) {
    const edge = view === 'side' ? sideEdges(mask, W, P, f, bodyH) : frontElbows(mask, W, P, bodyH);
    for (const [id, e] of Object.entries(edge)) if (e) set(id, e.x, e.y, 'siluet');
  }

  if (view === 'side') {
    // penanda biru: lantai (bawah) dan dudukan (atas)
    const midY = lm ? (P(26).y + P(28).y) / 2 : H * 0.75;
    const fl = blue.filter(b => b.y > midY).sort((a, b) => a.x - b.x);
    const sd = blue.filter(b => b.y <= midY).sort((a, b) => a.x - b.x);
    const pickTwo = arr => arr.length > 2 ? [arr[0], arr[arr.length - 1]] : arr;
    const [f1, f2] = pickTwo(fl), [s1, s2] = pickTwo(sd);
    const ank = lm ? P(28) : tmpl(.65, .92), hip = lm ? P(24) : tmpl(.5, .55);
    f1 ? set('FL1', f1.x, f1.y, 'penanda') : set('FL1', ank.x - 0.12 * bodyH, ank.y + 0.04 * bodyH, 'perkiraan');
    f2 ? set('FL2', f2.x, f2.y, 'penanda') : set('FL2', ank.x + 0.12 * bodyH, ank.y + 0.04 * bodyH, 'perkiraan');
    s1 ? set('SD1', s1.x, s1.y, 'penanda') : set('SD1', hip.x - 0.1 * bodyH, hip.y + 0.06 * bodyH, 'perkiraan');
    s2 ? set('SD2', s2.x, s2.y, 'penanda') : set('SD2', hip.x + 0.1 * bodyH, hip.y + 0.06 * bodyH, 'perkiraan');
    // mata
    const eye = lm ? (lm[6].v > 0.3 ? P(6) : P(5)) : tmpl(.5, .12);
    set('EYE', eye.x, eye.y, lm ? 'pose' : 'perkiraan');
    // siluet: puncak kepala & bokong
    let vtx = null, but = null;
    if (mask && lm) {
      const mk = mask.w / W, nose = P(0), hp = P(24);
      const x0 = (nose.x - 0.12 * bodyH) * mk, x1 = (nose.x + 0.12 * bodyH) * mk;
      for (let y = 0; y < mask.h && !vtx; y++) {
        const e = rowExtent(mask, y, x0, x1);
        if (e && e.r - e.l >= 2) vtx = { x: (e.l + e.r) / 2 / mk, y: y / mk };
      }
      const y0 = (hp.y - 0.02 * bodyH) * mk, y1 = (hp.y + 0.12 * bodyH) * mk;
      for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(mask.h - 1, y1); y++) {
        const e = rowExtent(mask, y, 0, mask.w - 1);
        if (!e) continue;
        const x = f > 0 ? e.l : e.r;
        if (!but || (f > 0 ? x < but.x * mk : x > but.x * mk)) but = { x: x / mk, y: y / mk };
      }
    }
    vtx ? set('VTX', vtx.x, vtx.y, 'siluet') : (lm ? set('VTX', P(0).x, P(0).y - 0.13 * bodyH, 'perkiraan') : set('VTX', W * .5, H * .05, 'perkiraan'));
    but ? set('BUT', but.x, but.y, 'siluet') : (lm ? set('BUT', P(24).x - f * 0.1 * bodyH, P(24).y + 0.05 * bodyH, 'perkiraan') : set('BUT', W * .35, H * .58, 'perkiraan'));
  } else {
    let hips = null, delt = null;
    if (mask && lm) {
      const mk = mask.w / W, hy = (P(23).y + P(24).y) / 2, sy = (P(11).y + P(12).y) / 2;
      const widest = (ya, yb) => {
        let best = null;
        for (let y = Math.max(0, Math.floor(ya * mk)); y <= Math.min(mask.h - 1, yb * mk); y++) {
          const e = rowExtent(mask, y, 0, mask.w - 1);
          if (e && (!best || e.r - e.l > best.r - best.l)) best = { ...e, y };
        }
        return best && { l: { x: best.l / mk, y: best.y / mk }, r: { x: best.r / mk, y: best.y / mk } };
      };
      hips = widest(hy - 0.03 * bodyH, hy + 0.08 * bodyH);
      delt = widest(sy, sy + 0.35 * (hy - sy));
    }
    // orang menghadap kamera: kanan peserta = kiri gambar
    if (hips) { set('HPR', hips.l.x, hips.l.y, 'siluet'); set('HPL', hips.r.x, hips.r.y, 'siluet'); }
    else { const a = lm ? P(24) : tmpl(.42, .58), b = lm ? P(23) : tmpl(.58, .58); set('HPR', a.x - 0.05 * bodyH, a.y, 'perkiraan'); set('HPL', b.x + 0.05 * bodyH, b.y, 'perkiraan'); }
    if (delt) { set('DLR', delt.l.x, delt.l.y, 'siluet'); set('DLL', delt.r.x, delt.r.y, 'siluet'); }
    else { const a = lm ? P(12) : tmpl(.38, .32), b = lm ? P(11) : tmpl(.62, .32); set('DLR', a.x - 0.04 * bodyH, a.y + 0.04 * bodyH, 'perkiraan'); set('DLL', b.x + 0.04 * bodyH, b.y + 0.04 * bodyH, 'perkiraan'); }
  }

  // kertas A4
  if (a4) {
    info.a4 = true; info.a4_limb = lm ? (view === 'side' ? 'kaki_kanan' : limb[0] === 12 ? 'lengan_kanan' : 'lengan_kiri') : null;
    const [p, q] = [toFull(a4.a), toFull(a4.b)].sort((u, v) => u.y - v.y);
    const src = lm ? 'a4' : 'perkiraan'; // tanpa pose tidak diketahui kertas ini ada di kaki atau di lengan
    set('A4a', p.x, p.y, src); set('A4b', q.x, q.y, src);
    if (view === 'front' && lm) {
      // kertas menonjol di sisi luar lengan dan bisa ikut terbaca sebagai siluet: pakai tepi dalam kertas
      const hw = a4.width / wk.k / 2, right = limb[0] === 12;
      for (const id of right ? ['DLR', 'S4'] : ['DLL', 'S5']) {
        const e = pts[id];
        if (e?.src !== 'siluet' || e.y < p.y || e.y > q.y) continue;
        const cx = p.x + (q.x - p.x) * (e.y - p.y) / ((q.y - p.y) || 1);
        if (Math.abs(e.x - cx) <= hw * 1.5) e.x = right ? cx + hw : cx - hw;
      }
    }
  } else {
    const a = lm ? P(limb[0]) : tmpl(.6, .6), b = lm ? P(limb[1]) : tmpl(.6, .8);
    set('A4a', a.x, a.y + 0.02 * bodyH, 'perkiraan'); set('A4b', b.x, b.y - 0.02 * bodyH, 'perkiraan');
  }
  if (view === 'front') {
    // titik untuk membaca jarak ke kamera samping; ketelitian sekitar 1 cm sudah cukup
    const src = lm ? 'pose' : 'perkiraan', k = lm ? P(26) : tmpl(.42, .68), an = lm ? P(28) : tmpl(.42, .88);
    const eye = lm ? P(6) : tmpl(.47, .15), ears = lm ? { x: (P(7).x + P(8).x) / 2, y: (P(7).y + P(8).y) / 2 } : tmpl(.5, .15);
    const shin = { x: (k.x + an.x) / 2, y: (k.y + an.y) / 2 };
    const outer = mask && lm ? exitEdge(mask, W, shin, -1, 0, 0.08 * bodyH) : null;
    outer ? set('ZK', outer.x, outer.y, 'siluet') : set('ZK', shin.x - 0.045 * bodyH, shin.y, src);
    set('ZL', k.x, k.y, src); set('ZM', eye.x, eye.y, src); set('ZP', ears.x, ears.y, src);
  }
  // pastikan semua titik ada
  for (const d of POINTS[view]) if (!pts[d.id]) set(d.id, W / 2, H / 2, 'perkiraan');
  info.landmarks = lm ? lm.map(p => [+p.x.toFixed(4), +p.y.toFixed(4), +p.v.toFixed(2)]) : null;
  return { points: pts, info };
}

/** Ukuran ketajaman (varian Laplacian) pada salinan kecil. */
export function sharpness(bmp) {
  const { c } = drawScaled(bmp, 800);
  const { data, width: w, height: h } = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
  const gray = new Float32Array(w * h);
  for (let i = 0, p = 0; i < w * h; i++, p += 4) gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
    s += v; s2 += v * v; n++;
  }
  return Math.round(s2 / n - (s / n) ** 2);
}
