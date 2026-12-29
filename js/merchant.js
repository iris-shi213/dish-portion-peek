// Merchant tool: photo -> trace -> measure -> check on a real table -> QR code.
import { icon, esc, cut } from './ui.js';
import { saveDish, dropDish, localDishes, publishedDishes } from './store.js';
import * as cloud from './cloud.js';
import { readRelief, readSide } from './relief.js';
import { volumeMl, dims } from './measure.js';
import { showModel, viewer } from './viewer.js';

const app = document.getElementById('app');
const SIZES = { plate: [['Side',18],['Salad',23],['Dinner',27],['Charger',30]], bowl: [['Rice',12],['Cereal',16],['Soup',18],['Ramen',22]] };
let mine = [], published = [], tab = 'All', dish = null, img = null, user = null, restaurant = null;
const go = (screen, ...a) => { screen(...a); scrollTo(0, 0); };
const $ = s => app.querySelector(s);
const save = async () => { try { await saveDish(dish); return true; } catch (e) { console.error(e); alert('This dish could not be saved on this device. Check that storage isn’t full or blocked by private browsing.'); return false; } };
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const uuid = () => { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join(''); };
const newDish = () => ({ id: uuid(), owner: user?.id ?? null, name: '', price: '', category: '', description: '', vessel: 'plate', diameter: 27, height: 4, depth: 7, cover: 65, confirmed: false });
const top = (title, back) => `<div class="top"><button type="button" class="round" id="back" aria-label="Back">${icon('back')}</button><div class="grow mid">${title}</div><span style="width:52px"></span></div>`;
const steps = n => `<div class="steps" role="img" aria-label="Step ${n} of 3">${[1,2,3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
const sizeText = d => { const m = dims(d); return m.bowl ? `${m.D} cm bowl, ${m.depth} cm deep` : `${m.D} cm plate, food ${m.H} cm high`; };

/* ---------- list ---------- */
async function list(){
  app.className = 'app'; app.innerHTML = '';
  const from = user?.id ?? null;
  mine = (await localDishes()).filter(d => (d.owner ?? null) === from);
  if (cloud.cloudOn) {
    try { published = await cloud.myDishes(); }
    catch (e) { console.error(e); app.innerHTML = `<h1 class="pad">Your dishes didn’t load</h1><p class="pad muted" style="padding-top:12px">Check your connection and try again.</p><div class="bottom row"><button type="button" class="btn primary" id="again">Try again</button></div>`; $('#again').onclick = list; return; }
  }
  const own = new Set(mine.map(d => d.id));
  const liveIds = new Set(published.filter(d => d.live !== false).map(d => d.id));
  const all = [...mine.map(d => ({ ...d, state: d.confirmed ? 'Ready' : 'Draft' })), ...published.filter(d => !own.has(d.id)).map(d => ({ ...d, state: d.live === false ? 'Off' : 'Live' }))];
  const tabs = cloud.cloudOn ? ['All', 'Live', 'Draft', 'Off'] : ['All', 'Live', 'Ready', 'Draft'];
  const tag = d => d.state === 'Live' ? 'Live' : d.state === 'Off' ? 'Off the menu' : d.state === 'Ready' && !cloud.cloudOn ? 'Ready, not live yet' : liveIds.has(d.id) ? 'Changes not published' : d.confirmed ? 'Publish to go live' : 'Finish measuring';
  const shown = all.filter(d => tab === 'All' || d.state === tab);
  app.innerHTML = `${restaurant ? `<div class="top"><div class="grow" style="font-size:18px;font-weight:500">${esc(restaurant.name)}</div><button type="button" class="chip" id="out">Sign out</button></div>` : ''}<h1 class="pad" style="padding-top:${restaurant ? '20px' : 'max(28px,env(safe-area-inset-top,0px))'}">Your dishes, <em>measured<br>and ready to scan</em></h1>
  <div class="chips">${tabs.map(t => `<button type="button" class="chip" data-tab="${t}" aria-pressed="${t === tab}">${t}</button>`).join('')}</div>
  <div class="list">${shown.map(d => `<button type="button" class="item" data-id="${esc(d.id)}"><span class="pic">${d.photo ? cut(d) : icon('image')}</span><span class="body">${esc(d.name || 'Unnamed dish')}<small>${sizeText(d)}</small><span class="tag ${d.state === 'Live' || d.state === 'Off' || d.state === 'Ready' && !cloud.cloudOn ? '' : 'todo'}">${tag(d)}</span></span>${icon('chev')}</button>`).join('') || '<p class="muted">Nothing here yet.</p>'}</div>
  <div class="bottom row">${restaurant && liveIds.size ? `<a class="btn" id="menu" href="index.html?r=${restaurant.id}" style="flex:none;padding:0 18px">View menu</a>` : ''}<button type="button" class="btn primary" id="new" style="padding:0 12px">${icon('plus')}Add a dish</button></div>`;
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; list(); });
  if (restaurant) $('#out').onclick = async () => { await cloud.signOut(); location.reload(); };
  $('#new').onclick = () => { dish = newDish(); img = null; go(shoot); };
  app.querySelectorAll('[data-id]').forEach(b => b.onclick = () => {
    const d = all.find(x => x.id === b.dataset.id); const { state, ...rest } = d; dish = rest; img = null;
    go(state === 'Draft' ? measure : state === 'Ready' && cloud.cloudOn ? preview : qr);
  });
}

/* ---------- 1 photo ---------- */
async function openPhoto(file){
  const url = URL.createObjectURL(file);
  try {
    const raw = await load(url), k = Math.min(1, 2400 / Math.max(raw.naturalWidth, raw.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(raw.naturalWidth * k); c.height = Math.round(raw.naturalHeight * k); c.getContext('2d').drawImage(raw, 0, 0, c.width, c.height); return c;
  } finally { URL.revokeObjectURL(url); }
}
function shoot(){
  app.className = 'app';
  app.innerHTML = `${top('New dish')}<h1 class="pad">Shoot straight <em>down<br>from above</em></h1>
  <div class="guide"><svg width="150" height="150" viewBox="0 0 150 150" fill="none" stroke="#1c1c1c" stroke-width="2" aria-hidden="true"><rect x="52" y="8" width="46" height="9" rx="4" fill="#1c1c1c"/><path d="M75 26v58M68 77l7 8 7-8" stroke-linecap="round"/><path d="M18 104h114l-20 18H38z" fill="#fff"/><path d="M44 103c8-20 54-20 62 0" fill="#ffcf3f"/></svg>
  <p class="muted">Hold the phone level, and fit the whole plate in the photo.</p></div>
  <div class="sheet" style="padding-top:0"><div class="row"><button type="button" class="btn" id="pick">${icon('image')}Photos</button><button type="button" class="btn primary" id="cam">${icon('camera')}Take photo</button></div></div>
  <input type="file" accept="image/*" id="fPick" hidden><input type="file" accept="image/*" capture="environment" id="fCam" hidden>`;
  $('#back').onclick = () => go(list); $('#pick').onclick = () => $('#fPick').click(); $('#cam').onclick = () => $('#fCam').click();
  for (const f of ['#fPick', '#fCam']) $(f).onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      img = await openPhoto(file);
      const s = Math.min(img.width, img.height); dish.ring = { x: img.width / 2, y: img.height / 2, r: s * .45 }; go(trace);
    } catch { alert('That file could not be opened as a photo. Try a JPG or PNG.'); }
  };
}

/* ---------- 2 trace ---------- */
function trace(){
  const half = Math.min(img.width, img.height) / 2;
  app.className = 'app';
  app.innerHTML = `${top('New dish')}${steps(1)}<h1 class="pad" style="font-size:28px">Trace the plate, <em>then the food</em></h1>
  <div class="photo"><canvas width="900" height="900" role="img" aria-label="Your photo with a plate ring and a food ring"></canvas></div>
  <p class="note" style="padding:12px 20px 0">Drag the yellow ring onto the plate’s or bowl’s outer edge.</p>
  <div class="fields" style="gap:2px"><label for="r" class="lab">Plate edge <span>Yellow ring</span></label><input id="r" type="range" min="20" max="110" step="0.5" value="${dish.ring.r / half * 100}">
  <label for="c" class="lab">Food edge <span id="cOut"></span></label><input id="c" type="range" min="25" max="100" value="${dish.cover}"></div>
  <div class="bottom row"><button type="button" class="btn primary" id="next">Next</button></div>`;
  const cv = $('canvas'), g = cv.getContext('2d'), s = 900 / Math.max(img.width, img.height), ox = (900 - img.width * s) / 2, oy = (900 - img.height * s) / 2;
  const draw = () => {
    const x = ox + dish.ring.x * s, y = oy + dish.ring.y * s, r = dish.ring.r * s;
    g.fillStyle = '#f5f5f5'; g.fillRect(0, 0, 900, 900); g.drawImage(img, ox, oy, img.width * s, img.height * s);
    g.fillStyle = 'rgba(12,12,12,.5)'; g.beginPath(); g.rect(0, 0, 900, 900); g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); g.closePath(); g.fill('evenodd');
    g.strokeStyle = '#ffcf3f'; g.lineWidth = 7; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.setLineDash([18, 15]); g.beginPath(); g.arc(x, y, r * dish.cover / 100, 0, 7); g.stroke(); g.setLineDash([]);
    $('#cOut').textContent = dish.cover + '% of the plate';
  };
  $('#r').oninput = e => { dish.ring.r = half * e.target.value / 100; draw(); };
  $('#c').oninput = e => { dish.cover = +e.target.value; draw(); };
  let drag = null;
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, rx: dish.ring.x, ry: dish.ring.y }; };
  cv.onpointermove = e => { if (!drag) return; const k = 900 / cv.getBoundingClientRect().width / s, lim = (v, m) => Math.min(m, Math.max(0, v)); dish.ring.x = lim(drag.rx + (e.clientX - drag.x) * k, img.width); dish.ring.y = lim(drag.ry + (e.clientY - drag.y) * k, img.height); draw(); };
  cv.onpointerup = cv.onpointercancel = () => { drag = null; };
  $('#back').onclick = () => go(shoot);
  $('#next').onclick = async () => {
    const c = document.createElement('canvas'), { x, y, r } = dish.ring; const px = Math.round(Math.min(1536, Math.max(1024, r * 2))); c.width = c.height = px; const q = c.getContext('2d');
    q.fillStyle = '#eeeeea'; q.fillRect(0, 0, px, px); q.drawImage(img, x - r, y - r, r * 2, r * 2, 0, 0, px, px);
    dish.photo = c.toDataURL('image/jpeg', .86); dish.confirmed = false; dish.relief = dish.tall = dish.side = null;
    if (await save()) { shapeOf(dish).catch(() => {}); go(measure); }   // start now, so it's ready by the preview
  };
  draw();
}

/* ---------- 3 measure ---------- */
function side(d){                                   // side view next to a phone, everything at one scale
  const { D, H, depth, k: cover, bowl } = dims(d), base = 132, room = 350 - 32 - 20;
  const dep = bowl ? depth : 1.8, k = Math.min(7, room / (D + 7.2), 104 / Math.max(14.7, dep + H));
  const R = D / 2 * k, cx = 16 + R, y0 = base - dep * k, fr = bowl ? R * .9 : R * cover, inn = bowl ? y0 + dep * k * .2 : base - 5, h = H * k * 1.33, px = cx + R + 20;
  const body = bowl ? `M${cx-R} ${y0}C${cx-R*.95} ${base-dep*k*.3} ${cx-R*.6} ${base} ${cx-R*.42} ${base}H${cx+R*.42}C${cx+R*.6} ${base} ${cx+R*.95} ${base-dep*k*.3} ${cx+R} ${y0}Z`
    : `M${cx-R} ${y0}L${cx-R*.72} ${base-5}H${cx+R*.72}L${cx+R} ${y0}L${cx+R*.62} ${base}H${cx-R*.62}Z`;
  return `<svg viewBox="0 0 350 158" role="img" aria-label="Side view of the dish next to a phone, to scale"><path d="M16 ${base}H334" stroke="#c4c4c4" stroke-width="1.5"/><path d="M${cx-fr} ${inn+3}C${cx-fr*.8} ${inn-h} ${cx+fr*.8} ${inn-h} ${cx+fr} ${inn+3}Z" fill="#e08a3c"/><path d="${body}" fill="#1c1c1c"/><rect x="${px}" y="${base-14.7*k}" width="${7.2*k}" height="${14.7*k}" rx="${k}" fill="#fff" stroke="#1c1c1c" stroke-width="2"/><path d="M${cx-R} 142v7H${cx+R}v-7" fill="none" stroke="#1c1c1c" stroke-width="1.5"/><text x="${px+3.6*k}" y="151" text-anchor="middle" font-size="14" fill="#666">Phone</text></svg>`;
}
function measure(){
  const bowl = dish.vessel === 'bowl';
  app.className = 'app';
  app.innerHTML = `${top('New dish')}${steps(2)}<h1 class="pad" style="font-size:28px">Add its <em>real measurements</em></h1>
  <div class="side"><div id="side"></div><span class="pill" id="ml"></span></div>
  <div class="fields"><div class="seg">${['plate','bowl'].map(v => `<button type="button" data-v="${v}" aria-pressed="${v === dish.vessel}">${v === 'bowl' ? 'Bowl' : 'Plate'}</button>`).join('')}</div>
  <div style="display:flex;align-items:center;gap:12px"><label for="dia" style="flex:1;font-weight:500">${bowl ? 'Diameter across the rim' : 'Diameter'}</label><div class="stepper"><button type="button" id="less" aria-label="Smaller">${icon('minus')}</button><input id="dia" type="number" inputmode="decimal" min="8" max="60" step="0.5"><span>cm</span><button type="button" id="more" aria-label="Larger">${icon('plus')}</button></div></div>
  <div class="sizes">${SIZES[dish.vessel].map(([n, s]) => `<button type="button" data-s="${s}">${n}<small>${s} cm</small></button>`).join('')}</div>
  ${bowl ? `<div><label for="dep" class="lab">Bowl depth <span id="depOut"></span></label><input id="dep" type="range" min="2" max="20" step="0.5" value="${dish.depth}"></div>` : ''}
  <div><label for="h" class="lab">${bowl ? 'Food above the surface' : 'Food height at its tallest'} <span id="hOut"></span></label><input id="h" type="range" min="0" max="15" step="0.5" value="${dish.height}"></div></div>
  ${bowl ? '' : `<div class="fields">${dish.tall ? `<div class="row" style="align-items:center"><p class="note" style="flex:1">Side photo added. The height comes from it, so check it with a ruler.</p><button type="button" class="chip" id="noSide">Remove</button></div>` : `<button type="button" class="btn" id="addSide">${icon('camera')}Add a side photo</button><p class="note">Only for tall, round food such as a burger or a cake.</p>`}</div>`}
  <div class="bottom row"><button type="button" class="btn primary" id="next">${icon('cube')}Preview on the table</button></div>`;
  const sync = (fromInput) => {
    $('#side').innerHTML = side(dish); $('#ml').textContent = `About ${volumeMl(dish)} ml`; $('#hOut').textContent = dish.height + ' cm';
    if (bowl) $('#depOut').textContent = dish.depth + ' cm'; if (!fromInput) $('#dia').value = dish.diameter;
    app.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.s === dish.diameter));
  };
  const fit = () => { if (dish.tall?.auto && !bowl) $('#h').value = dish.height = sideHeight(dish); };
  const dia = v => { dish.diameter = Math.min(60, Math.max(8, v)); fit(); sync(); };
  if (!bowl) { if (dish.tall) $('#noSide').onclick = () => { dish.tall = dish.side = null; measure(); }; else $('#addSide').onclick = () => go(sideShoot); }
  $('#less').onclick = () => dia(dish.diameter - .5); $('#more').onclick = () => dia(dish.diameter + .5);
  $('#dia').oninput = e => { const v = +e.target.value; if (v >= 8 && v <= 60) { dish.diameter = v; fit(); sync(true); } }; $('#dia').onchange = () => sync();
  app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => dia(+b.dataset.s));
  app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { if (b.dataset.v === dish.vessel) return; dish.vessel = b.dataset.v; dish.diameter = dish.vessel === 'bowl' ? 18 : 27; dish.height = dish.vessel === 'bowl' ? 0 : 4; measure(); });
  $('#h').oninput = e => { dish.height = +e.target.value; if (dish.tall) dish.tall.auto = false; sync(); }; if (bowl) $('#dep').oninput = e => { dish.depth = +e.target.value; sync(); };
  $('#back').onclick = () => go(img ? trace : list);
  $('#next').onclick = async () => { dish.confirmed = false; if (await save()) go(preview); };
  sync();
}

/* ---------- optional: side photo of a tall item ---------- */
let sideImg = null, box = null;
const sideHeight = d => Math.min(15, Math.max(.5, Math.round(d.tall.ratio * d.tall.r * d.diameter * 2) / 2));   // the item's height, from its share of the plate
function sideShoot(){
  app.className = 'app';
  app.innerHTML = `${top('Side photo')}<h1 class="pad">Now shoot it <em>from<br>the side</em></h1>
  <div class="guide"><svg width="190" height="110" viewBox="0 0 190 110" fill="none" stroke="#1c1c1c" stroke-width="2" aria-hidden="true"><path d="M4 92h182"/><path d="M92 90h84l-12-9h-60z" fill="#fff"/><path d="M110 80c0-44 48-44 48 0z" fill="#ffcf3f"/><rect x="14" y="38" width="9" height="46" rx="4" fill="#1c1c1c"/><path d="M34 62h52M78 55l8 7-8 7" stroke-linecap="round"/></svg>
  <p class="muted">Hold the phone low, level with the food, in front of a plain background.</p></div>
  <div class="sheet" style="padding-top:0"><div class="row"><button type="button" class="btn" id="pick">${icon('image')}Photos</button><button type="button" class="btn primary" id="cam">${icon('camera')}Take photo</button></div></div>
  <input type="file" accept="image/*" id="fPick" hidden><input type="file" accept="image/*" capture="environment" id="fCam" hidden>`;
  $('#back').onclick = () => go(measure); $('#pick').onclick = () => $('#fPick').click(); $('#cam').onclick = () => $('#fCam').click();
  for (const f of ['#fPick', '#fCam']) $(f).onchange = async e => { const file = e.target.files[0]; if (!file) return;
    try { sideImg = await openPhoto(file); box = { x: sideImg.width * .25, y: sideImg.height * .3, w: sideImg.width * .5, h: sideImg.height * .4 }; go(sideBox); } catch { alert('That file could not be opened as a photo. Try a JPG or PNG.'); } };
}
function sideBox(){
  const W = sideImg.width, H = sideImg.height, s = 900 / Math.max(W, H), ox = (900 - W * s) / 2, oy = (900 - H * s) / 2, MIN = Math.max(W, H) * .06;
  app.className = 'app';
  app.innerHTML = `${top('Side photo')}<h1 class="pad" style="font-size:28px">Fit the box <em>to the food</em></h1>
  <div class="photo"><canvas width="900" height="900" tabindex="0" role="application" aria-label="Side photo with a box. Arrow keys move the box, Shift and arrow keys resize it."></canvas></div>
  <p class="note" style="padding:12px 20px 0">Drag each edge until it touches the tall item. Leave out the plate and anything beside it.</p>
  <div class="fields"><p class="warn" role="alert" hidden></p></div>
  <div class="bottom row"><button type="button" class="btn primary" id="next">Next</button></div>`;
  const cv = $('canvas'), g = cv.getContext('2d');
  const draw = () => { const x = ox + box.x * s, y = oy + box.y * s, w = box.w * s, h = box.h * s;
    g.fillStyle = '#f5f5f5'; g.fillRect(0, 0, 900, 900); g.drawImage(sideImg, ox, oy, W * s, H * s);
    g.fillStyle = 'rgba(12,12,12,.5)'; g.beginPath(); g.rect(0, 0, 900, 900); g.rect(x, y, w, h); g.fill('evenodd');
    g.strokeStyle = '#ffcf3f'; g.lineWidth = 7; g.strokeRect(x, y, w, h);
    for (const [a, b] of [[x + w / 2, y], [x + w / 2, y + h], [x, y + h / 2], [x + w, y + h / 2]]) { g.fillStyle = '#fff'; g.beginPath(); g.arc(a, b, 17, 0, 7); g.fill(); g.stroke(); } };
  const set = (l, t, r, b) => { box = { x: l, y: t, w: r - l, h: b - t }; draw(); };
  const edges = () => [box.x, box.y, box.x + box.w, box.y + box.h], lim = (v, a, b) => Math.min(b, Math.max(a, v));
  const change = (o, grab, dx, dy) => { let [l, t, r, b] = o;
    if (grab.all) { dx = lim(dx, -l, W - r); dy = lim(dy, -t, H - b); return set(l + dx, t + dy, r + dx, b + dy); }
    if (grab.l) l = lim(l + dx, 0, r - MIN); if (grab.r) r = lim(r + dx, l + MIN, W); if (grab.t) t = lim(t + dy, 0, b - MIN); if (grab.b) b = lim(b + dy, t + MIN, H); set(l, t, r, b); };
  let drag = null;
  const at = e => { const q = cv.getBoundingClientRect(), k = 900 / q.width; return [((e.clientX - q.left) * k - ox) / s, ((e.clientY - q.top) * k - oy) / s]; };
  cv.onpointerdown = e => { const [x, y] = at(e), o = edges(), near = 26 * 900 / cv.getBoundingClientRect().width / s, inX = x > o[0] - near && x < o[2] + near, inY = y > o[1] - near && y < o[3] + near;
    const grab = { l: inY && Math.abs(x - o[0]) < near, r: inY && Math.abs(x - o[2]) < near, t: inX && Math.abs(y - o[1]) < near, b: inX && Math.abs(y - o[3]) < near };
    if (grab.l && grab.r) grab[x < (o[0] + o[2]) / 2 ? 'r' : 'l'] = false; if (grab.t && grab.b) grab[y < (o[1] + o[3]) / 2 ? 'b' : 't'] = false;
    if (!(grab.l || grab.r || grab.t || grab.b)) grab.all = true; cv.setPointerCapture(e.pointerId); drag = { x, y, o, grab }; };
  cv.onpointermove = e => { if (!drag) return; const [x, y] = at(e); change(drag.o, drag.grab, x - drag.x, y - drag.y); };
  cv.onpointerup = cv.onpointercancel = () => { drag = null; };
  cv.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const k = Math.max(W, H) * .01; change(edges(), e.shiftKey ? { r: true, b: true } : { all: true }, d[0] * k, d[1] * k); };
  $('#back').onclick = () => go(sideShoot);
  $('#next').onclick = async () => { const b = $('#next'), warn = $('.warn'), d = dish; b.disabled = true; b.textContent = 'Reading the outline…'; warn.hidden = true;
    try { const { side, ...rest } = await readSide(sideImg, box); if (b.isConnected && dish === d) go(() => sideRing(side, { x: 0, z: 0, r: dish.cover / 100, auto: true, ...rest })); }
    catch (e) { console.error(e); if (!b.isConnected) return; b.disabled = false; b.textContent = 'Try again'; warn.hidden = false; warn.textContent = 'This photo can’t be used as a side view. It has to be taken level with the plate, not from an angle, and show one round item such as a burger. For other food, go back and skip it: the photo from above is enough.'; } };
  draw();
}
async function sideRing(side, t){
  app.className = 'app';
  app.innerHTML = `${top('Side photo')}<h1 class="pad" style="font-size:28px">Circle the <em>same item from above</em></h1>
  <div class="photo"><canvas width="900" height="900" role="img" aria-label="Your photo from above with a ring"></canvas></div>
  <p class="note" style="padding:12px 20px 0">Drag the ring onto the tall item. Leave out anything beside it.</p>
  <div class="fields" style="gap:2px"><label for="r" class="lab">Ring size <span id="rOut"></span></label><input id="r" type="range" min="15" max="100" value="${Math.round(t.r * 100)}"></div>
  <div class="bottom row"><button type="button" class="btn primary" id="next" disabled>Use this photo</button></div>`;
  $('#back').onclick = () => go(sideBox);
  const cv = $('canvas'), g = cv.getContext('2d'), pic = await load(dish.photo); if (!cv.isConnected) return;
  const draw = () => { const m = 1 - t.r, d = Math.hypot(t.x, t.z); if (d > m) { t.x *= m / d; t.z *= m / d; }      // stay on the plate
    const x = (t.x + 1) * 450, y = (t.z + 1) * 450, r = t.r * 450; g.drawImage(pic, 0, 0, 900, 900);
    g.fillStyle = 'rgba(12,12,12,.5)'; g.beginPath(); g.rect(0, 0, 900, 900); g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); g.closePath(); g.fill('evenodd');
    g.strokeStyle = '#ffcf3f'; g.lineWidth = 7; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); $('#rOut').textContent = Math.round(t.r * dish.diameter * 10) / 10 + ' cm wide'; };
  let drag = null;
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, tx: t.x, tz: t.z }; };
  cv.onpointermove = e => { if (!drag) return; const k = 2 / cv.getBoundingClientRect().width; t.x = drag.tx + (e.clientX - drag.x) * k; t.z = drag.tz + (e.clientY - drag.y) * k; draw(); };
  cv.onpointerup = cv.onpointercancel = () => { drag = null; };
  $('#r').oninput = e => { t.r = e.target.value / 100; draw(); };
  $('#next').disabled = false;
  $('#next').onclick = async () => { dish.tall = t; dish.side = side; dish.height = sideHeight(dish); dish.confirmed = false; if (await save()) go(measure); };
  draw();
}

/* ---------- 4 check on the table ---------- */
// The food's shape, read from the photo once. Resolves to null if this device can't do it; the dish then shows as a smooth mound.
let reading = { photo: null, job: null };
function shapeOf(d){
  if (reading.photo !== d.photo) reading = { photo: d.photo, job: (async () => {
    if (d.relief && await load(d.relief).then(() => true, () => false)) return d.relief;
    return readRelief(d.photo);
  })().catch(e => { console.error(e); reading = { photo: null, job: null }; return null; }) };
  return reading.job;
}
function preview(){
  app.className = 'app tint';
  app.innerHTML = `${top('New dish')}${steps(3)}<h1 class="pad" style="font-size:28px">Check it <em>on a real table</em></h1>
  <div class="stage" style="min-height:260px;margin-top:10px"><div class="fixed"><span class="pill">${esc(sizeText(dish))}</span></div>${viewer()}<p class="note" id="wait" role="status" style="position:absolute;inset:auto 20px 50%;text-align:center">Reading the shape of the food. The first time takes longer, because it downloads a 40 MB helper.</p><button type="button" class="btn place" id="ar" hidden>${icon('cube')}Place on the table</button></div>
  <form class="sheet" id="form"><p class="note" id="tip">Place it on the table with the real dish next to it. If the two match, name it and create the code.</p>
  <div class="row"><label class="field">Name<input name="name" required maxlength="60" value="${esc(dish.name)}"></label><label class="field" style="flex:0 0 96px">Price, $<input name="price" type="number" inputmode="decimal" min="0" step="0.01" required value="${esc(dish.price)}"></label></div>
  <label class="field">Menu section<input name="category" maxlength="30" placeholder="Pasta" value="${esc(dish.category)}"></label>
  <label class="field">Description<textarea name="description" rows="2" maxlength="200">${esc(dish.description)}</textarea></label>
  <div class="row"><button type="button" class="btn" id="fix">Fix size</button><button class="btn primary" id="ok" disabled>Looks good, get QR</button></div></form>`;
  const mv = $('model-viewer');
  mv.addEventListener('load', () => { if (!mv.isConnected) return; $('#ar').hidden = !mv.canActivateAR; if (!mv.canActivateAR) $('#tip').textContent = 'To check it on a real table, open this tool on your phone, in Safari on iPhone or Chrome on Android. Here you can only turn the model.'; });
  $('#ar').onclick = () => mv.activateAR();
  const keep = () => { const f = new FormData($('#form')); for (const k of ['name', 'category', 'description']) dish[k] = f.get(k).trim(); dish.price = f.get('price') === '' ? '' : +f.get('price'); };
  $('#back').onclick = $('#fix').onclick = () => { keep(); go(measure); };
  $('#form').onsubmit = async e => { e.preventDefault(); keep(); if (!dish.name) return $('[name=name]').focus(); dish.confirmed = true;
    if (!await save()) return;
    if (!cloud.cloudOn) return go(qr);
    const ok = $('#ok'); ok.disabled = true; ok.textContent = 'Publishing…';
    try { const id = dish.id; dish = await cloud.publish(dish); published = [...published.filter(d => d.id !== id), dish]; mine = mine.filter(d => d.id !== id); await dropDish(id).catch(console.error); go(qr); }
    catch (err) { console.error(err); if (!ok.isConnected) return; ok.disabled = false; ok.textContent = 'Try again'; $('#tip').className = 'warn'; $('#tip').setAttribute('role', 'alert'); $('#tip').textContent = err.code === 'PGRST204' ? 'Side photos can’t be published yet: this site’s database needs its update. To publish now, go back and remove the side photo.' : 'This dish wasn’t published. It’s saved on this device, so nothing is lost. Check your connection and try again.'; }
  };
  const d = dish;
  shapeOf(d).then(async relief => {
    if (relief !== d.relief) { d.relief = relief; if (dish === d) await save(); }
    if (!mv.isConnected) return;
    $('#ok').disabled = false;
    await showModel(mv, d); if (!mv.isConnected) return; $('#wait').remove();
    if (!relief) $('#tip').textContent = 'The food’s exact shape could not be read on this device, so it shows as a smooth mound. Its size is still right. Go back and preview again to retry.';
  }).catch(e => { $('#wait')?.remove(); console.error(e); $('#tip').textContent = 'The 3D view could not load. Check your connection and try again.'; });
}

/* ---------- 5 QR ---------- */
const customerUrl = id => { const u = new URL('index.html', document.baseURI); u.search = '?d=' + encodeURIComponent(id); return u.href; };
function qrSvg(text, cm){
  const q = window.qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let p = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) p += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" ${cm ? `width="${cm}cm" height="${cm}cm"` : 'role="img" aria-label="QR code for this dish"'} shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#161616" d="${p}"/></svg>`;
}
function download(name, body, type){ const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
function qr(){
  const c = cloud.cloudOn, off = c && dish.live === false, live = c ? !off : !mine.some(d => d.id === dish.id) && published.some(d => d.id === dish.id), url = customerUrl(dish.id); let cm = 3;
  if (!window.qrcode) { app.innerHTML = `${top('QR code')}<p class="pad muted">The QR code could not load. Check your connection and reload the page. Your dish is saved.</p>`; $('#back').onclick = () => go(list); return; }
  app.className = 'app tint';
  app.innerHTML = `${top('QR code')}<h1 class="pad">${live ? 'It’s live. <em>Print this<br>next to the dish</em>' : off ? 'Off the menu. <em>Guests<br>can’t open this code</em>' : 'Measured. <em>One step<br>before it goes live</em>'}</h1>
  <div style="padding:26px 20px;flex:1;display:flex"><div class="qrcard">${qrSvg(url)}<b>${esc(dish.name)}</b><span class="note">Scan to see its real size</span></div></div>
  <section class="sheet">${live || off ? '' : `<p class="warn">This dish is saved on this device only, so the code won’t work on a guest’s phone yet. Download the dish file and add it to the site’s dishes folder first.</p>`}
  <div style="display:flex;align-items:center;justify-content:space-between;gap:12px"><span style="font-weight:500">Print size</span><div class="row" style="gap:8px">${[2, 3, 5].map(c => `<button type="button" class="chip" data-cm="${c}" aria-pressed="${c === cm}">${c} cm</button>`).join('')}</div></div>
  <div class="row">${c ? `<button type="button" class="btn" id="edit">Edit</button>` : live ? '' : `<button type="button" class="btn" id="file">Dish file</button>`}<button type="button" class="btn primary" id="dl">${icon('down')}Download QR</button></div>
  <div class="row">${off ? '' : `<a class="btn small" href="${esc(url)}">Guest view</a>`}${c ? `<button type="button" class="btn small" id="toggle">${off ? 'Put back on the menu' : 'Take off menu'}</button>` : ''}</div></section>`;
  $('#back').onclick = () => go(list);
  app.querySelectorAll('[data-cm]').forEach(b => b.onclick = () => { cm = +b.dataset.cm; app.querySelectorAll('[data-cm]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  $('#dl').onclick = () => download(`${dish.id}-qr-${cm}cm.svg`, qrSvg(url, cm), 'image/svg+xml');
  if (c) {
    $('#edit').onclick = () => { dish = { ...dish, owner: user.id }; img = null; go(measure); };
    $('#toggle').onclick = async e => { const b = e.currentTarget; b.disabled = true;
      try { dish = await cloud.setLive(dish.id, off); published = published.map(d => d.id === dish.id ? dish : d); if (b.isConnected) go(qr); }
      catch (err) { console.error(err); b.disabled = false; alert('The menu wasn’t changed. Check your connection and try again.'); } };
  }
  if (!c && !live) $('#file').onclick = () => { const { ring, confirmed, ...pub } = dish; download(`${dish.id}.json`, JSON.stringify(pub), 'application/json'); };
}

/* ---------- sign in ---------- */
function formScreen(title, fields, label, submit){
  app.className = 'app';
  app.innerHTML = `<form style="display:flex;flex-direction:column;flex:1"><h1 class="pad" style="padding-top:max(72px,env(safe-area-inset-top,0px))">${title}</h1><div class="fields">${fields}<p class="warn" role="alert" hidden></p></div><div class="bottom row"><button class="btn primary">${label}</button></div></form>`;
  const form = $('form'), btn = $('form .primary'), msg = $('.warn');
  form.onsubmit = async e => { e.preventDefault(); btn.disabled = true; msg.hidden = true;
    try { await submit(new FormData(form)); }
    catch (err) { console.error(err); btn.disabled = false; msg.hidden = false; msg.textContent = err.code === 'invalid_credentials' ? 'That email and password don’t match an account.' : 'That didn’t work. Check your connection and try again.'; } };
}
async function start(){
  if (!cloud.cloudOn) { try { published = await publishedDishes(); } catch (e) { console.error(e); } return list(); }
  user = await cloud.currentUser();
  if (!user) return formScreen('Sign in <em>to your<br>restaurant</em>', `<label class="field">Email<input name="email" type="email" autocomplete="username" required></label><label class="field">Password<input name="password" type="password" autocomplete="current-password" required></label>`, 'Sign in', async f => { await cloud.signIn(f.get('email').trim(), f.get('password')); await start(); });
  restaurant = await cloud.myRestaurant();
  if (!restaurant) return formScreen('Name your <em>restaurant</em>', `<label class="field">Shown at the top of your menu<input name="name" maxlength="60" pattern=".*\\S.*" required></label>`, 'Continue', async f => { restaurant = await cloud.nameRestaurant(f.get('name').trim()); await list(); });
  await list();
}
start().catch(e => { console.error(e); app.innerHTML = '<h1 class="pad">This page didn’t load</h1><p class="pad muted" style="padding-top:12px">Check your connection and reload.</p>'; });
