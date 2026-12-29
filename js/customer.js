// Customer site. The menu's QR code opens index.html?d=<dish id>; nothing to install.
import { icon, esc, money, cut } from './ui.js';
import { loadMenu } from './store.js';
import { volumeMl, dims } from './measure.js';
import { showModel, viewer } from './viewer.js';

const app = document.getElementById('app');
let dishes = [], restaurant = null, cat = 'All', obj = 'phone', inch = false;
const byId = id => dishes.find(d => d.id === id);

/* cart: one per restaurant, kept for this browser tab, so the next guest on a shared phone starts empty */
let cart = {};
const cartKey = () => 'cart:' + (restaurant?.id ?? 'sample');
function loadCart(){ try { cart = JSON.parse(sessionStorage.getItem(cartKey())) || {}; } catch {} for (const id in cart) if (!byId(id)) delete cart[id]; }
const count = () => Object.values(cart).reduce((a, b) => a + b, 0);
function setQty(id, n){ if (n > 0) cart[id] = n; else delete cart[id]; try { sessionStorage.setItem(cartKey(), JSON.stringify(cart)); } catch {} syncCart(); }
function syncCart(){
  document.querySelectorAll('[data-count]').forEach(e => { e.textContent = count(); e.hidden = !count(); });
  document.querySelectorAll('[data-buy]').forEach(e => { const n = cart[e.dataset.buy]; e.textContent = n ? `Added, ${n} in cart` : `Add to cart, ${money(byId(e.dataset.buy).price)}`; });
}
const home = () => restaurant ? '?r=' + restaurant.id : './';
const cartBtn = () => `<a class="round" href="${restaurant ? home() + '&' : '?'}v=cart" aria-label="Open cart">${icon('cart')}<span class="count" data-count hidden></span></a>`;
const buy = d => `<button type="button" class="btn primary" data-add="${esc(d.id)}" data-buy="${esc(d.id)}"></button>`;
const link = (id, v) => `?d=${encodeURIComponent(id)}${v ? '&v=' + v : ''}`;
const len = cm => inch ? (cm / 2.54).toFixed(1) + ' in' : cm + ' cm';
const vessel = d => d.vessel === 'bowl' ? 'bowl' : 'plate';

function menu(){
  const cats = ['All', ...new Set(dishes.map(d => d.category).filter(Boolean))]; if (!cats.includes(cat)) cat = 'All';
  const big = Math.max(...dishes.map(d => dims(d).D), 1);           // one scale for every card
  app.className = 'app';
  app.innerHTML = `<div class="top"><div class="grow" style="font-size:18px;font-weight:500">${esc(restaurant?.name)}</div>${cartBtn()}</div>
  <h1 class="pad" style="padding-top:12px">Every dish, <em>shown to<br>scale with the others</em></h1>
  ${cats.length < 3 ? '' : `<div class="chips">${cats.map(c => `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${c === cat}">${esc(c)}</button>`).join('')}</div>`}
  <div class="menu">${dishes.filter(d => cat === 'All' || d.category === cat).map(d => `<div class="card">
    <a href="${link(d.id)}"><span class="pic">${cut(d, Math.round(138 * dims(d).D / big))}</span><span class="name">${esc(d.name)}</span><span class="size">${dims(d).D} cm ${vessel(d)}</span></a>
    <div class="buy"><span>${money(d.price)}</span><button type="button" class="add" data-add="${esc(d.id)}" aria-label="Add ${esc(d.name)} to cart">${icon('plus')}</button></div>
    <a class="peek" href="${link(d.id, 'size')}" aria-label="See ${esc(d.name)} at real size" title="See real size">${icon('cube')}</a></div>`).join('') || '<p class="muted">No dishes yet.</p>'}</div>`;
}

function dish(d){
  const m = dims(d), ml = volumeMl(d);
  app.className = 'app tint';
  app.innerHTML = `<div class="top"><a class="round" href="${home()}" aria-label="Back to the menu">${icon('back')}</a><div class="grow"></div>${cartBtn()}</div>
  <div class="stage">${viewer()}</div>
  <section class="sheet"><div><div class="titlerow"><h1>${esc(d.name)}</h1><span class="price">${money(d.price)}</span></div>
  <p class="muted" style="margin-top:8px">${esc(d.description)}${ml ? ` About ${ml} ml of food.` : ''}</p></div>
  <div class="stats"><div class="stat"><b>${m.D} <small>cm</small></b>${m.bowl ? 'Bowl' : 'Plate'}</div><div class="stat"><b>${Math.round(m.D * m.k)} <small>cm</small></b>Food width</div>${m.bowl ? `<div class="stat"><b>${m.depth} <small>cm</small></b>Bowl depth</div>` : `<div class="stat"><b>${m.H} <small>cm</small></b>Food height</div>`}</div>
  <div class="row"><a class="btn small" href="${link(d.id, 'size')}">${icon('cube')}Real size</a><a class="btn small" href="${link(d.id, 'compare')}">${icon('ruler')}Compare</a></div>
  <div class="row">${buy(d)}</div></section>`;
  model(d);
}

function size(d){
  const others = dishes.slice(0, 4); if (!others.includes(d)) others[3 % others.length] = d;
  const m = dims(d);
  app.className = 'app tint';
  app.innerHTML = `<div class="top"><a class="round" href="${home()}" aria-label="Back to the menu">${icon('x')}</a><div class="grow"></div>${cartBtn()}</div>
  <div class="stage"><div class="fixed"><span class="pill">${m.D} cm ${vessel(d)}</span></div>${viewer()}<button type="button" class="btn place" data-ar hidden>${icon('cube')}Place on your table</button></div>
  <section class="sheet"><div><div class="titlerow"><h1>${esc(d.name)}</h1><span class="price">${money(d.price)}</span></div>
  <p class="note" id="arNote" style="margin-top:6px" hidden>To see it on your table, open this page on a phone, in Safari on iPhone or Chrome on Android.</p></div>
  ${others.length > 1 ? `<div class="thumbs">${others.map(o => `<a class="thumb" href="${link(o.id, 'size')}" data-replace aria-label="See ${esc(o.name)} at real size" aria-pressed="${o === d}">${cut(o)}</a>`).join('')}</div>` : ''}
  <div class="row"><a class="btn" href="${home()}">Menu</a>${buy(d)}</div></section>`;
  model(d);
}
function model(d){
  const mv = app.querySelector('model-viewer'), ar = app.querySelector('[data-ar]'), note = app.querySelector('#arNote');
  mv.addEventListener('load', () => { if (ar) { ar.hidden = !mv.canActivateAR; note.hidden = !!mv.canActivateAR; } });
  if (ar) ar.onclick = () => mv.activateAR();
  showModel(mv, d).catch(e => { console.error(e); mv.closest('.stage').innerHTML = `<p class="note pad">The 3D view could not load. ${esc(e.message)}.</p>`; });
}

const OBJ = { phone: { name: 'Phone', w: 7.2, h: 14.7, cls: 'phone', of: 'phone lengths' }, card: { name: 'Bank card', w: 8.6, h: 5.4, cls: 'card-obj', of: 'bank cards' }, sticks: { name: 'Chopsticks', w: 2.2, h: 23, cls: 'sticks' } };
function compareLine(D, k){
  const o = OBJ[k];
  if (k === 'sticks') { const x = Math.round((D - o.h) * 10) / 10; return Math.abs(x) < .5 ? 'As wide as chopsticks are long' : `${len(Math.abs(x))} ${x > 0 ? 'wider' : 'narrower'} than chopsticks are long`; }
  return `${(D / Math.max(o.w, o.h)).toFixed(1)} ${o.of} across`;
}
function compare(d){
  const { D } = dims(d), o = OBJ[obj];
  app.className = 'app tint';
  app.innerHTML = `<div class="top"><a class="round" href="${link(d.id)}" aria-label="Back to the dish">${icon('back')}</a><div class="grow mid">Compare</div>${cartBtn()}</div>
  <div class="compare"></div>
  <section class="sheet"><h1 style="font-size:26px">${esc(compareLine(D, obj))}</h1>
  <div class="opts">${Object.entries(OBJ).map(([k, x]) => `<button type="button" class="opt" data-obj="${k}" aria-pressed="${k === obj}">${x.name}<small>${len(Math.max(x.w, x.h))}</small></button>`).join('')}</div>
  <div class="row"><button type="button" class="btn" data-unit aria-label="Switch between centimetres and inches">${inch ? 'in' : 'cm'}</button>${buy(d)}</div></section>`;
  const box = app.querySelector('.compare'), W = box.clientWidth - 32, Hh = box.clientHeight;
  const s = Math.min(W / (D + 1.4 + 8.6), (Hh - 60) / Math.max(D, 23)), px = D * s, cy = 48 + (Hh - 48) / 2 - 6;   // px per cm, same for dish and object
  const x0 = 16 + (W - (D + 10) * s) / 2, at = (l, t, w, h) => `left:${l}px;top:${t}px;width:${w}px;height:${h}px`;
  box.innerHTML = `<span class="pill" style="left:${x0 + px / 2}px;top:${cy - px / 2 - 46}px;transform:translateX(-50%)">${len(D)}</span>
  <span class="dim" style="${at(x0, cy - px / 2 - 12, px, 10)}"></span><span style="left:${x0}px;top:${cy - px / 2}px" id="cmp">${cut(d, px)}</span>
  <span class="obj ${o.cls}" role="img" aria-label="${o.name} at the same scale" style="${at(x0 + (D + 1.4 + 4.3 - o.w / 2) * s, cy - o.h * s / 2, o.w * s, o.h * s)}"></span>`;
  box.querySelector('.cut').style.display = 'block';
}

function cartView(){
  const rows = dishes.filter(d => cart[d.id]), total = rows.reduce((a, d) => a + d.price * cart[d.id], 0);
  app.className = 'app';
  app.innerHTML = `<div class="top"><a class="round" href="${home()}" aria-label="Back to the menu">${icon('back')}</a><div class="grow mid">Cart</div><span style="width:52px"></span></div>
  <h1 class="pad">Your order</h1>
  <div class="list">${rows.map(d => `<div class="item"><span class="pic">${cut(d)}</span><span class="body">${esc(d.name)}<b style="font-weight:600">${money(d.price)}</b></span>
  <span class="qty"><button type="button" data-step="-1" data-id="${esc(d.id)}" aria-label="Remove one ${esc(d.name)}">${icon('minus')}</button><span>${cart[d.id]}</span><button type="button" data-step="1" data-id="${esc(d.id)}" aria-label="Add one ${esc(d.name)}">${icon('plus')}</button></span></div>`).join('') || '<p class="muted">Nothing here yet. Pick a dish from the menu.</p>'}</div>
  <div class="bottom">${rows.length ? `<div class="titlerow" style="margin-bottom:14px"><span class="muted" style="flex:1">Total</span><h2 style="flex:none">${money(total)}</h2></div><p class="note" style="margin-bottom:16px">Show this screen to your server to order.</p>` : ''}
  <div class="row"><a class="btn primary" href="${home()}">${rows.length ? 'Add more dishes' : 'See the menu'}</a></div></div>`;
}

function render(){
  const q = new URLSearchParams(location.search), id = q.get('d'), v = q.get('v'), d = id && byId(id);
  if (v === 'cart') cartView();
  else if (d) (v === 'size' ? size : v === 'compare' ? compare : dish)(d);
  else if (id) { app.className = 'app'; app.innerHTML = `<div class="pad"><h1>This dish isn’t on the menu</h1><p class="muted" style="margin:12px 0 24px">The code may be old, or the dish isn’t published yet.</p><div class="row"><a class="btn primary" href="${home()}">See the menu</a></div></div>`; }
  else menu();
  document.title = d ? `${d.name}, at real size` : 'Menu, at real size';
  syncCart();
}

app.addEventListener('click', e => {
  const t = e.target.closest('a,button'); if (!t) return;
  const D = t.dataset;
  if (t.tagName === 'A' && !(e.metaKey || e.ctrlKey || e.shiftKey)) { e.preventDefault(); history[D.replace !== undefined ? 'replaceState' : 'pushState'](null, '', t.href); render(); scrollTo(0, 0); }
  else if (D.add) setQty(D.add, (cart[D.add] || 0) + 1);
  else if (D.cat) { cat = D.cat; render(); }
  else if (D.obj) { obj = D.obj; render(); }
  else if (D.unit !== undefined) { inch = !inch; render(); }
  else if (D.step) { setQty(D.id, (cart[D.id] || 0) + +D.step); render(); }
});
addEventListener('popstate', render);
addEventListener('resize', () => { if (app.querySelector('.compare')) render(); });
try {
  const q = new URLSearchParams(location.search), found = await loadMenu({ restaurant: q.get('r'), dish: q.get('d') });
  if (found) { ({ dishes, restaurant } = found); loadCart(); render(); }
  else { app.innerHTML = '<div class="pad"><h1>This dish isn’t on the menu</h1><p class="muted" style="margin-top:12px">It may have been taken off, or the code is old. Please ask your server.</p></div>'; }
}
catch (err) { console.error(err); app.innerHTML = '<div class="pad"><h1>The menu didn’t load</h1><p class="muted" style="margin-top:12px">Check your connection and reload the page.</p></div>'; }
