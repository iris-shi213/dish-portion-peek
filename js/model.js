// Builds the true-to-scale dish. 1 unit = 1 metre, so AR shows it at real size.
// dish.photo is already cropped to the plate's outer edge, so the plate fills the square.
// dish.relief (see relief.js) gives the food its shape; the merchant's measurements set the scale. Without it the food is a smooth mound.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { dims, rimT, BASE } from './measure.js';
import { loadImage } from './ui.js';

const RINGS = 150, SPOKES = 300, EDGE = .975;       // the photo's outermost 2.5% may show the table, so the rim reuses what's just inside
const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

function photoUV(geo, R){                           // one top-down photo shared by plate and food
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / R, z = p.getZ(i) / R, k = Math.min(1, EDGE / (Math.hypot(x, z) || 1)); uv[i*2] = (x * k + 1) / 2; uv[i*2+1] = (z * k + 1) / 2; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
}
// A round sheet whose height at (x, z) is y(x, z)
function sheet(radius, R, y){
  const pos = [0, y(0, 0), 0], idx = [];
  for (let i = 1; i <= RINGS; i++) for (let j = 0; j < SPOKES; j++) { const r = radius * i / RINGS, a = j / SPOKES * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, y(x, z), z); }
  for (let j = 0; j < SPOKES; j++) idx.push(0, 1 + (j + 1) % SPOKES, 1 + j);
  for (let i = 1; i < RINGS; i++) { const a = 1 + (i - 1) * SPOKES, b = a + SPOKES;
    for (let j = 0; j < SPOKES; j++) { const n = (j + 1) % SPOKES; idx.push(a + j, a + n, b + j, a + n, b + n, b + j); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  photoUV(g, R); g.computeVertexNormals(); return g;
}

// The lowest (or highest) value around each pixel, over an octagon about r pixels in radius
function spread(src, n, r, pick){
  const run = (v, dx, dy, w) => { const out = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let m = v[y * n + x]; for (let k = -w; k <= w; k++) { const X = x + k * dx, Y = y + k * dy; if (X >= 0 && Y >= 0 && X < n && Y < n) m = pick(m, v[Y * n + X]); } out[y * n + x] = m; } return out; };
  const a = Math.round(r * .42), b = Math.round(r * .29);
  return run(run(run(run(src, 1, 0, a), 0, 1, a), 1, 1, b), 1, -1, b);
}
// Average over a (2w+1) square
function blur(src, n, w){
  const run = (v, dx, dy) => { const out = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let t = 0, c = 0; for (let k = -w; k <= w; k++) { const X = x + k * dx, Y = y + k * dy; if (X >= 0 && Y >= 0 && X < n && Y < n) { t += v[Y * n + X]; c++; } } out[y * n + x] = t / c; } return out; };
  return run(run(src, 1, 0), 0, 1);
}

// Height of the food at (x, z), 0 at the plate to 1 at its tallest point
async function foodShape(relief, Rf, R){
  const edge = r => ease((1 - r / Rf) / .06), dome = (x, z) => { const r = Math.hypot(x, z); return Math.pow(Math.max(0, 1 - (r / Rf) ** 2), .55); };
  const img = relief && await loadImage(relief).catch(() => null);
  if (!img) return dome;
  const n = 384, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, n, n);
  const d = g.getImageData(0, 0, n, n).data, v = new Float32Array(n * n), s = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) v[i] = d[i * 4];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {       // soften: a greyscale picture has only 256 steps
    let t = 0, w = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= n || Y >= n) continue; const k = (2 - Math.abs(a)) * (2 - Math.abs(b)); t += v[Y * n + X] * k; w += k; } s[y * n + x] = t / w; }
  // A photo from above can't show that a leaf is thin, so anything narrow would become a solid column. Lay narrow things on what's under them.
  const w = Math.round(n * .06), under = blur(spread(spread(s, n, w, Math.min), n, w, Math.max), n, 3), most = [...s].reduce((a, b) => Math.max(a, b)) * .1;
  for (let i = 0; i < n * n; i++) s[i] = under[i] + most * Math.tanh(Math.max(0, s[i] - under[i]) / most);
  const at = (x, z) => { const u = Math.min(n - 1.001, Math.max(0, (x / R + 1) / 2 * (n - 1))), w = Math.min(n - 1.001, Math.max(0, (z / R + 1) / 2 * (n - 1))), i = u | 0, j = w | 0, p = u - i, q = w - j, o = j * n + i;
    return (s[o] * (1 - p) + s[o + 1] * p) * (1 - q) + (s[o + n] * (1 - p) + s[o + n + 1] * p) * q; };
  const seen = [];
  for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) if (Math.hypot(x / (n - 1) * 2 - 1, y / (n - 1) * 2 - 1) * R < Rf * .97) seen.push(s[y * n + x]);
  seen.sort((a, b) => a - b);
  const lo = seen[Math.floor(seen.length * .03)], hi = seen[Math.floor(seen.length * .997)];
  if (!(hi - lo > 4)) return dome;                  // nothing to go on
  // Depth models flatten broad mounds, so lift the middle a little wherever there is food
  const raw = (x, z) => { const h = Math.max(0, Math.min(1, (at(x, z) - lo) / (hi - lo))); return (h * .75 + .25 * dome(x, z) * ease(h / .3)) * edge(Math.hypot(x, z)); };
  let peak = 0; for (let y = -100; y <= 100; y++) for (let x = -100; x <= 100; x++) if (Math.hypot(x, y) < 100) peak = Math.max(peak, raw(x / 100 * Rf, y / 100 * Rf));
  return (x, z) => Math.min(1, raw(x, z) / peak);   // the tallest point is exactly the height the merchant measured
}

// The camera never saw steep sides, so the photo smears down them. Colour them like the food just above instead.
function calmSides(c, R, height){
  const m = 256, g = c.getContext('2d'), layer = document.createElement('canvas'); layer.width = layer.height = m;
  const q = layer.getContext('2d', { willReadFrequently: true }); q.drawImage(c, 0, 0, m, m);
  const px = q.getImageData(0, 0, m, m), d = px.data, h = new Float32Array(m * m), w = new Float32Array(m * m);
  for (let i = 0; i < m * m; i++) h[i] = height(((i % m) / (m - 1) * 2 - 1) * R, (Math.floor(i / m) / (m - 1) * 2 - 1) * R);
  const peak = spread(h, m, 14, Math.max), step = 2 * R / (m - 1);
  for (let i = 0; i < m * m; i++) w[i] = (peak[i] > 0 ? (h[i] / peak[i]) ** 6 : 0) + 1e-4;      // high spots count most
  const sum = blur(blur(w, m, 7), m, 4), col = [0, 1, 2].map(k => blur(blur(w.map((v, i) => v * d[i * 4 + k]), m, 7), m, 4));
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = y * m + x, l = y * m + Math.max(0, x - 1), r = y * m + Math.min(m - 1, x + 1), u = Math.max(0, y - 1) * m + x, b = Math.min(m - 1, y + 1) * m + x;
    const slope = Math.hypot(h[r] - h[l], h[b] - h[u]) / (2 * step), low = peak[i] > 0 ? h[i] / peak[i] : 1;
    for (let k = 0; k < 3; k++) d[i * 4 + k] = col[k][i] / sum[i] * (.72 + .28 * low);             // a little darker towards the plate
    d[i * 4 + 3] = 245 * ease((slope - .9) / 1.1); }
  q.putImageData(px, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(layer, 0, 0, c.width, c.width);
}

export async function buildModel(dish){
  const img = await loadImage(dish.photo), { D, H, depth, k, bowl } = dims(dish), R = D / 200, scene = new THREE.Scene();
  const px = Math.min(1536, Math.max(1024, img.naturalWidth)), c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'); g.drawImage(img, 0, 0, px, px);
  const rimPx = [0, 1, 2].map(() => []);            // the rim's typical colour, for the outside of the vessel
  for (let i = 0; i < 90; i++) { const a = i * Math.PI / 45, q = g.getImageData((Math.cos(a) * .965 + 1) / 2 * px, (Math.sin(a) * .965 + 1) / 2 * px, 1, 1).data; rimPx.forEach((l, j) => l.push(q[j])); }
  const rimColor = rimPx.map(l => l.sort((a, b) => a - b)[45] / 255);
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace;
  const photo = new THREE.MeshStandardMaterial({ map: tex, roughness: .6, side: THREE.DoubleSide });
  const plain = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...rimColor, THREE.SRGBColorSpace), roughness: .4, side: THREE.DoubleSide });
  const add = (geo, mat) => scene.add(new THREE.Mesh(geo, mat)), V = (x, y) => new THREE.Vector2(x, y);
  const Rf = R * k, top = H / 100, shape = H >= .5 ? await foodShape(dish.relief, Rf, R) : () => 0;
  const rise = (x, z) => Math.hypot(x, z) < Rf ? top * shape(x, z) : 0;
  if (dish.relief && H >= .5) calmSides(c, R, rise);
  if (!bowl) {
    const floor = .005, rim = .015, plate = r => floor + (rim - floor) * ease((r / R - .7) / .3);
    add(sheet(R, R, (x, z) => { const r = Math.hypot(x, z); return Math.max(plate(r), r < Rf ? floor + rise(x, z) : 0); }), photo);
    add(new THREE.LatheGeometry([V(0, 0), V(R * .6, 0), V(R * .64, .002), V(R * .85, .007), V(R * .985, rim - .003), V(R, rim - .001), V(R, rim)], 128), plain);
  } else {
    const d = depth / 100, foot = .006, wall = .004, S = 40;
    const rIn = t => R * (BASE + (1 - BASE) * Math.sin(t * Math.PI / 2)), yIn = t => foot + d * t;
    const inner = [V(0, foot)], outer = [V(0, 0), V(R * BASE * .85, 0)];
    for (let i = 0; i <= S; i++) { const t = i / S; inner.push(V(rIn(t), yIn(t))); outer.push(V(rIn(t) + wall * (1 - t), (foot + d) * t)); }
    add(photoUV(new THREE.LatheGeometry(inner, 128), R), photo); add(new THREE.LatheGeometry(outer, 128), plain);
    const tf = rimT(k), food = yIn(tf) + .0008, rf = tf > 0 ? rIn(tf) * .995 : Rf;
    add(sheet(rf, R, (x, z) => food + top * shape(x, z)), photo);
  }
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
  scene.traverse(o => o.geometry?.dispose()); tex.dispose();
  return URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
}
