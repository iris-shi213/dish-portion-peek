// Dishes come from two places:
//   /dishes/*.json  published with the site, visible to every customer
//   IndexedDB       what the merchant saved on this device, visible on this device only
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
export const localDishes = () => tx('readonly', s => s.getAll()).catch(() => []);

export async function publishedDishes(){
  const base = new URL('dishes/', document.baseURI);
  const get = async f => { const r = await fetch(new URL(f, base)); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); };
  const ids = await get('index.json');
  const all = await Promise.allSettled(ids.map(async id => {
    const d = await get(encodeURIComponent(id) + '.json');
    return { ...d, id, photo: d.photo.startsWith('data:') ? d.photo : new URL(d.photo, base).href };
  }));
  all.filter(r => r.status === 'rejected').forEach(r => console.error('Dish skipped', r.reason));
  return all.filter(r => r.status === 'fulfilled').map(r => r.value);
}
// A dish is measurable once the merchant has confirmed it; only those reach the menu.
export async function menuDishes(){
  const [pub, mine] = await Promise.all([publishedDishes(), localDishes()]);
  const map = new Map(pub.map(d => [d.id, d]));
  mine.filter(d => d.confirmed).forEach(d => map.set(d.id, d));
  return [...map.values()];
}
