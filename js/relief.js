// Reads the height of every part of the dish from its photo, once, on the merchant's device.
// The result is a small greyscale picture (white = highest) that travels with the photo; guests never load the depth model.
import { loadImage } from './ui.js';

const N = 518, WAIT = 120000;
let worker, seq = 0;
function depthOf(px){
  worker ??= new Worker(new URL('./relief.worker.js', import.meta.url), { type: 'module' });
  const w = worker, id = ++seq;
  return new Promise((ok, no) => {
    const stop = () => { clearTimeout(timer); w.removeEventListener('message', got); w.removeEventListener('error', bad); };
    const bad = e => { stop(); w.terminate(); if (worker === w) worker = null; no(new Error(e?.message || 'The depth model did not run')); };
    const got = ({ data }) => { if (data.id !== id) return; stop(); data.error ? no(new Error(data.error)) : ok(data.depth); };
    const timer = setTimeout(() => bad(new Error('The depth model took too long')), WAIT);
    w.addEventListener('message', got); w.addEventListener('error', bad);
    w.postMessage({ id, px, n: N });
  });
}

// The rim of a plate is level. Fit a plane to it and subtract, so a photo taken at a slight angle doesn't tip the dish.
function level(d){
  let pts = [];
  for (let i = 0; i < 360; i++) for (const r of [.93, .95, .97]) { const u = Math.cos(i * Math.PI / 180) * r, v = Math.sin(i * Math.PI / 180) * r; pts.push([u, v, d[Math.round((v + 1) / 2 * (N - 1)) * N + Math.round((u + 1) / 2 * (N - 1))]]); }
  let a = 0, b = 0, c = 0;
  for (let pass = 0; pass < 3; pass++) {            // on a full ring u, v and 1 are independent, so each fit is a plain average
    const res = pts.map(p => p[2] - a * p[0] - b * p[1] - c), cut = pass ? 2 * [...res].map(Math.abs).sort((x, y) => x - y)[res.length >> 1] + 1e-6 : Infinity;
    let sa = 0, sb = 0, sc = 0;                     // food or cutlery over the rim counts as zero error after the first pass
    pts.forEach((p, i) => { const e = Math.max(-cut, Math.min(cut, res[i])); sa += e * p[0]; sb += e * p[1]; sc += e; });
    const n = pts.length; a += 2 * sa / n / .9025; b += 2 * sb / n / .9025; c += sc / n;
  }
  return Float32Array.from(d, (z, i) => z - a * ((i % N) / (N - 1) * 2 - 1) - b * (Math.floor(i / N) / (N - 1) * 2 - 1));
}

export async function readRelief(photo){
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(await loadImage(photo), 0, 0, N, N);
  const img = g.getImageData(0, 0, N, N), z = level(await depthOf(img.data)), inside = [];
  for (let i = 0; i < N * N; i++) if (Math.hypot((i % N) / (N - 1) * 2 - 1, Math.floor(i / N) / (N - 1) * 2 - 1) < .95) inside.push(z[i]);
  inside.sort((p, q) => p - q);
  const lo = inside[Math.floor(inside.length * .002)], hi = inside[Math.floor(inside.length * .998)];
  if (!(hi > lo)) throw new Error('No height found in this photo');
  for (let i = 0; i < N * N; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = Math.max(0, Math.min(255, (z[i] - lo) / (hi - lo) * 255)); img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/jpeg', .92);
}

// Reads a tall item from a photo taken level with the table. box = {x, y, w, h} in photo pixels, tight around the item.
// Returns side: the item with its outline stretched to a rectangle, widths: its width at 64 heights from the top (1 = widest),
// and ratio: height divided by width.
export async function readSide(photo, box){
  const S = Math.max(box.w * 1.5, box.h * 1.3), x0 = box.x + box.w / 2 - S / 2, y0 = box.y + box.h / 2 - S / 2, ROWS = 64;
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#999'; g.fillRect(0, 0, N, N);
  g.drawImage(photo, -x0 / S * N, -y0 / S * N, photo.width / S * N, photo.height / S * N);
  const z = await depthOf(g.getImageData(0, 0, N, N).data), k = N / S, mid = l => l.sort((a, b) => a - b)[l.length >> 1];
  const col = x => (x - x0) * k, l0 = col(box.x), r0 = col(box.x + box.w), W = r0 - l0, wide = col(photo.width);
  const range = (y, a, b) => { const out = []; for (let x = Math.max(0, Math.ceil(col(0)), Math.round(a)); x <= Math.min(N - 1, wide - 1, Math.round(b)); x++) out.push(z[y * N + x]); return out; };
  const all = []; for (let i = 0; i < N * N; i += 7) all.push(z[i]); all.sort((a, b) => a - b);
  const span = all[Math.floor(all.length * .98)] - all[Math.floor(all.length * .02)];
  // One edge of one row: walk in from outside until the picture gets as near as the food
  const edge = (y, dir) => {
    const food = mid(range(y, l0 + W * .4, l0 + W * .6)), from = dir > 0 ? l0 - W * .2 : r0 + W * .2, strip = dir > 0 ? range(y, from, l0 - W * .03) : range(y, r0 + W * .03, from);
    if (strip.length < 4) return null; const back = mid(strip); if (food - back < span * .08) return null;
    for (let x = Math.round(dir > 0 ? l0 - 3 : r0 + 3), hit = 0; dir > 0 ? x < l0 + W / 2 : x > l0 + W / 2; x += dir) { hit = z[y * N + x] > back + (food - back) * .5 ? hit + 1 : 0; if (hit === 3) return Math.max(0, Math.min(1, (x - 2 * dir - l0) / W)); }
    return null;
  };
  const fill = (v, d) => { const seen = v.map((e, i) => e === null ? -1 : i).filter(i => i >= 0); if (seen.length < ROWS / 3) return null; return v.map((e, i) => e ?? v[seen.reduce((a, b) => Math.abs(b - i) < Math.abs(a - i) ? b : a)]); };
  const at = [...Array(ROWS)].map((_, i) => Math.max(0, Math.min(N - 1, Math.round((box.y + box.h * (i + .5) / ROWS - y0) * k))));
  const left = at.map(y => edge(y, 1)), right = at.map(y => edge(y, -1)), found = v => v.filter(e => e !== null).length / ROWS;
  const L = fill(left), Rr = fill(right);
  // A photo taken from an angle, or an item that isn't round, gives a patchy or jagged outline. Better no side than a wrong one.
  if (!L || !Rr || Math.min(found(left), found(right)) < .78) throw new Error('The outline could not be told from the background');
  for (let i = Math.round(ROWS * .8); i < ROWS; i++) { L[i] = Math.max(L[i], L[i - 1] - .012); Rr[i] = Math.min(Rr[i], Rr[i - 1] + .012); }   // a sudden flare at the bottom is the plate
  const lerp = (v, t) => { const f = Math.max(0, Math.min(ROWS - 1, t * ROWS - .5)), i = Math.min(ROWS - 2, f | 0); return v[i] + (v[i + 1] - v[i]) * (f - i); };
  const o = document.createElement('canvas'); o.width = 1024; o.height = Math.round(Math.max(128, Math.min(1024, 1024 * box.h / box.w))); const q = o.getContext('2d');
  for (let i = 0; i < o.height; i++) { const t = (i + .5) / o.height, a = lerp(L, t), b = lerp(Rr, t), pad = (b - a) * .02; q.drawImage(photo, box.x + (a + pad) * box.w, box.y + t * box.h - .5, Math.max(1, (b - a - 2 * pad) * box.w), 1, 0, i, o.width, 1); }
  const w = L.map((a, i) => Math.max(.05, Rr[i] - a)), most = Math.max(...w), jag = w.reduce((t, v, i) => i ? t + Math.abs(v - w[i - 1]) / most : 0, 0);
  if (jag > 2.1 || Math.min(...w.slice(6, 58)) / most < .3) throw new Error('The outline is not that of one round item');
  return { side: o.toDataURL('image/jpeg', .88), widths: w.map(v => +(v / most).toFixed(3)), ratio: +(box.h / box.w).toFixed(4) };
}
