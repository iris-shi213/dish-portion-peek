// Supabase. Guests use plain fetch; the merchant tool loads the client library for sign-in and uploads.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const cloudOn = !!(SUPABASE_URL && SUPABASE_KEY);
export const isUuid = s => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s || '');
const root = SUPABASE_URL.replace(/\/+$/, ''), BUCKET = 'dish-photos';
const photoUrl = p => `${root}/storage/v1/object/public/${BUCKET}/${p.split('/').map(encodeURIComponent).join('/')}`;
const reliefPath = p => p.replace(/\.jpg$/, '-relief.jpg');   // sits next to its photo; older dishes have none
const fromRow = r => ({ ...r, photo: photoUrl(r.photo_path), relief: photoUrl(reliefPath(r.photo_path)), side: r.tall?.path ? photoUrl(r.tall.path) : null, hadSide: r.tall?.path ?? null, confirmed: true });

/* ---------- guests ---------- */
async function rows(table, query){
  const r = await fetch(`${root}/rest/v1/${table}?${new URLSearchParams(query)}`, { headers: { apikey: SUPABASE_KEY } });
  if (!r.ok) throw new Error(`${table}: ${r.status}`);
  return r.json();
}
// Give a restaurant id, or the id of one of its dishes. null: no such restaurant, or the dish isn't live.
export async function guestMenu({ restaurant, dish }){
  if (!restaurant) restaurant = (await rows('dishes', { select: 'restaurant_id', id: `eq.${dish}`, live: 'is.true' }))[0]?.restaurant_id;
  if (!restaurant) return null;
  const [who, dishes] = await Promise.all([
    rows('restaurants', { select: 'id,name', id: `eq.${restaurant}` }),
    rows('dishes', { select: '*', restaurant_id: `eq.${restaurant}`, live: 'is.true', order: 'created_at' }),
  ]);
  return who[0] ? { restaurant: who[0], dishes: dishes.map(fromRow) } : null;
}

/* ---------- merchant ---------- */
let client, user = null;
const need = async p => { const { data, error } = await p; if (error) throw error; return data; };
async function lib(){
  if (!client) {
    if (!window.supabase) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('The sign-in library did not load')); }; document.head.append(s); });
    client = window.supabase.createClient(root, SUPABASE_KEY);
  }
  return client;
}
export async function currentUser(){ const { session } = await need((await lib()).auth.getSession()); return user = session?.user ?? null; }
export async function signIn(email, password){ return user = (await need((await lib()).auth.signInWithPassword({ email, password }))).user; }
export async function signOut(){ user = null; await (await lib()).auth.signOut({ scope: 'local' }); }
export async function myRestaurant(){ return need((await lib()).from('restaurants').select('id,name').eq('id', user.id).maybeSingle()); }
export async function nameRestaurant(name){ return need((await lib()).from('restaurants').upsert({ id: user.id, name }).select('id,name').single()); }
export async function myDishes(){ return (await need((await lib()).from('dishes').select('*').eq('restaurant_id', user.id).order('created_at'))).map(fromRow); }

export async function publish(d){
  const c = await lib(), files = c.storage.from(BUCKET), old = d.photo_path;
  const send = async (p, url) => need(files.upload(p, await (await fetch(url)).blob(), { contentType: 'image/jpeg', cacheControl: '31536000' }));
  let path = old;
  if (d.photo.startsWith('data:')) {               // new photo gets a new name, so no phone keeps showing the old one
    path = `${user.id}/${d.id}-${Date.now()}.jpg`;
    await send(path, d.photo);
  }
  if (d.relief?.startsWith('data:')) await send(reliefPath(path), d.relief).catch(console.error);   // without it the dish still works, as a smooth mound
  let tall = null;
  if (d.tall && d.side) {
    tall = { ...d.tall };
    if (d.side.startsWith('data:')) { tall.path = `${user.id}/${d.id}-${Date.now()}-side.jpg`; await send(tall.path, d.side); }
  }
  const row = { id: d.id, restaurant_id: user.id, photo_path: path, live: true };
  for (const k of ['name', 'price', 'category', 'description', 'vessel', 'diameter', 'height', 'depth', 'cover']) row[k] = d[k];
  if (tall || d.hadSide) row.tall = tall;            // left out otherwise, so ordinary dishes publish even before setup.sql is updated
  let saved;
  try { saved = await need(c.from('dishes').upsert(row).select().single()); }
  catch (e) { if (tall && d.side.startsWith('data:')) await files.remove([tall.path]).catch(() => {}); if (path !== old) await files.remove([path, reliefPath(path)]).catch(() => {}); throw e; }
  if (d.hadSide && d.hadSide !== tall?.path) await files.remove([d.hadSide]).catch(console.error);
  if (old && old !== path) await files.remove([old, reliefPath(old)]).catch(console.error);   // a leftover file is harmless
  return fromRow(saved);
}
export async function setLive(id, live){ return fromRow(await need((await lib()).from('dishes').update({ live }).eq('id', id).select().single())); }
