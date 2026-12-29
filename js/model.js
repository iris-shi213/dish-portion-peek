// Builds the true-to-scale dish. 1 unit = 1 metre, so AR shows it at real size.
// dish.photo is already cropped to the plate's outer edge, so the plate fills the square.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { dims, rimT, BASE } from './measure.js';

const loadImage = src => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('The dish photo could not be loaded')); i.src = src; });

function planarUV(geo, R){                          // one top-down photo shared by plate and food
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i*2] = (p.getX(i) / R + 1) / 2; uv[i*2+1] = (p.getZ(i) / R + 1) / 2; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
}
function mound(Rf, H, R, y0){
  const N = 28, M = 96, pos = [0, y0 + H, 0], idx = [];
  for (let i = 1; i <= N; i++) { const r = Rf * i / N, y = y0 + H * Math.pow(Math.max(0, 1 - (r / Rf) ** 2), .55);
    for (let j = 0; j < M; j++) { const a = j / M * Math.PI * 2; pos.push(Math.cos(a) * r, y, Math.sin(a) * r); } }
  for (let j = 0; j < M; j++) idx.push(0, 1 + (j + 1) % M, 1 + j);
  for (let i = 1; i < N; i++) { const a = 1 + (i - 1) * M, b = 1 + i * M;
    for (let j = 0; j < M; j++) { const n = (j + 1) % M; idx.push(a + j, a + n, b + j, a + n, b + n, b + j); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  planarUV(g, R); g.computeVertexNormals(); return g;
}
const disc = (r, y, R) => { const g = new THREE.CircleGeometry(r, 128); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return planarUV(g, R); };

export async function buildModel(dish){
  const img = await loadImage(dish.photo), { D, H, depth, k, bowl } = dims(dish), R = D / 200, scene = new THREE.Scene();
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 1024, 1024);
  const edge = g.getImageData(24, 512, 1, 1).data;  // rim colour, so the outside of the vessel matches the photo
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace;
  const photo = new THREE.MeshStandardMaterial({ map: tex, roughness: .75, side: THREE.DoubleSide });
  const plain = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(edge[0]/255, edge[1]/255, edge[2]/255, THREE.SRGBColorSpace), roughness: .5, side: THREE.DoubleSide });
  const add = (geo, mat) => scene.add(new THREE.Mesh(geo, mat));
  const rim = .015; let food = rim + .0008;
  if (!bowl) {
    add(disc(R, rim, R), photo);
    const side = new THREE.CylinderGeometry(R, R * .82, rim, 128, 1, true); side.translate(0, rim / 2, 0); add(side, plain);
    const under = new THREE.CircleGeometry(R * .82, 64); under.rotateX(Math.PI / 2); add(under, plain);
  } else {
    const d = depth / 100, foot = .006, wall = .004, S = 40;
    const rIn = t => R * (BASE + (1 - BASE) * Math.sin(t * Math.PI / 2)), yIn = t => foot + d * t, V = (x, y) => new THREE.Vector2(x, y);
    const inner = [V(0, foot)], outer = [V(0, 0), V(R * BASE * .85, 0)];
    for (let i = 0; i <= S; i++) { const t = i / S; inner.push(V(rIn(t), yIn(t))); outer.push(V(rIn(t) + wall * (1 - t), (foot + d) * t)); }
    add(planarUV(new THREE.LatheGeometry(inner, 128), R), photo); add(new THREE.LatheGeometry(outer, 128), plain);
    const tf = rimT(k); food = yIn(tf) + .0008;
    if (tf > 0) add(disc(rIn(tf) * .995, food, R), photo);
  }
  if (H >= .5) add(mound(R * k, H / 100, R, food), photo);
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
  scene.traverse(o => o.geometry?.dispose()); tex.dispose();
  return URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
}
