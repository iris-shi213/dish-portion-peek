// Where dishes live:
//   Supabase        what merchants publish (see cloud.js), once js/config.js is filled in
//   IndexedDB       drafts on this device
//   /dishes/*.json  sample dishes, shown when the link names no restaurant
import { cloudOn, isUuid, guestMenu } from './cloud.js';

const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('dish-portion-peek', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('dishes', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function tx(mode, run){
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction('dishes', mode), q = run(t.objectStore('dishes'));
    t.oncomplete = () => { db.close(); ok(q.result); };
    t.onerror = t.onabort = () => { db.close(); no(t.error); };
  });
}
export const saveDish = d => tx('readwrite', s => s.put(d));
export const dropDish = id => tx('readwrite', s => s.delete(id));
export const localDishes = () => tx('readonly', s => s.getAll()).catch(() => []);

export async function publishedDishes(){
  const base = new URL('dishes/', document.baseURI);
  const get = async f => { const r = await fetch(new URL(f, base)); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); };
  const ids = await get('index.json');
  const all = await Promise.allSettled(ids.map(async id => {
    const d = await get(encodeURIComponent(id) + '.json');
    const abs = u => !u || u.startsWith('data:') ? u : new URL(u, base).href;
    return { ...d, id, photo: abs(d.photo), relief: abs(d.relief), side: abs(d.side) };
  }));
  all.filter(r => r.status === 'rejected').forEach(r => console.error('Dish skipped', r.reason));
  return all.filter(r => r.status === 'fulfilled').map(r => r.value);
}

// Everything a guest's link leads to. null: the link names something that isn't there.
export async function loadMenu({ restaurant, dish }){
  if (cloudOn && (isUuid(restaurant) || isUuid(dish))) return guestMenu({ restaurant: isUuid(restaurant) ? restaurant : null, dish });
  const [pub, mine] = await Promise.all([publishedDishes(), cloudOn ? [] : localDishes()]);
  const map = new Map(pub.map(d => [d.id, d]));
  mine.filter(d => d.confirmed).forEach(d => map.set(d.id, d));
  return { restaurant: null, dishes: [...map.values()] };
}
