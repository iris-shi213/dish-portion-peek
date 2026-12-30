const P = {
  back:'<path d="M20 12H4M10 6l-6 6 6 6"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>', plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>',
  cube:'<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>', ruler:'<path d="M3 8h18v8H3zM7 8v3M11 8v4M15 8v3"/>',
  cart:'<path d="M4 5h2.500l2 10.500h9L20 8H7"/><circle cx="10" cy="19" r="1.300"/><circle cx="16.500" cy="19" r="1.300"/>',
  camera:'<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
  image:'<path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"/><circle cx="15.500" cy="9" r="1.200"/>',
  down:'<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', chev:'<path d="M9 5l7 7-7 7"/>',
};
export const icon = n => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const money = n => '$' + (Number.isInteger(+n) ? +n : (+n).toFixed(2));
// a photo is a URL or data URL; keep it from breaking out of url("…") inside a style attribute
export const cut = (dish, px) => `<span class="cut" style="${px ? `width:${px}px;height:${px}px;` : ''}background-image:url(&quot;${esc(String(dish.photo).replace(/["\\\n]/g, encodeURIComponent))}&quot;)"></span>`;
export const loadImage = src => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('A photo could not be loaded')); i.src = src; });
