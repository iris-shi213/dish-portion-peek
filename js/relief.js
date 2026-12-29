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
