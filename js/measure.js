// Size and volume of a dish, in cm and ml. No 3D library needed.
const clamp = (v, a, b, d) => Math.min(b, Math.max(a, Number.isFinite(+v) ? +v : d));
export const BASE = 0.5;                                   // bowl: flat bottom is half as wide as the rim
export function dims(dish){
  const D = clamp(dish.diameter, 8, 60, 27), H = clamp(dish.height, 0, 15, 0), depth = clamp(dish.depth, 2, 20, 7);
  return { D, H, depth, k: clamp(dish.cover, 25, 100, 65) / 100, bowl: dish.vessel === 'bowl' };
}
export const rimT = k => k <= BASE ? 0 : Math.min(1, Math.asin(Math.min(1, (k - BASE) / (1 - BASE))) * 2 / Math.PI);

export function volumeMl(dish){
  const { D, H, depth, k, bowl } = dims(dish), R = D / 2;
  let ml = H >= 0.5 ? Math.PI * (R * k) ** 2 * H / 1.55 : 0;   // mound
  if (bowl) { const tf = rimT(k); for (let i = 0; i < 200; i++) { const r = R * (BASE + (1 - BASE) * Math.sin(tf * (i + .5) / 200 * Math.PI / 2)); ml += Math.PI * r * r * depth * tf / 200; } }
  return Math.round(ml / 10) * 10;
}
