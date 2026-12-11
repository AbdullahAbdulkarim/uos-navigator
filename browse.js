'use strict';
// What people see first: useful places, the Outside / Inside switch, and looking around inside a building.
const ICON = {
  toilet: '<circle cx="7" cy="4.5" r="2"/><path d="M4.500 9h5v6H8.500v6h-3v-6h-1z"/><circle cx="17" cy="4.500" r="2"/><path d="M15.200 9h3.600l2 7h-2v5h-3.600v-5h-2z"/><path d="M12 3v18" stroke-width="1.200"/>',
  prayer: '<path d="M4 21V13a8 7 0 0 1 16 0v8z"/><path d="M12 6V3"/><path d="M9.500 21v-4a2.500 2.500 0 0 1 5 0v4"/>',
  food: '<path d="M6 3v6a2.500 2.500 0 0 0 5 0V3M8.500 3v18M17.500 21v-7M17.500 14c-2 0-3-2-3-5.500S16 3 17.500 3z"/>',
  parking: '<rect x="3.500" y="3.500" width="17" height="17" rx="3"/><path d="M9.500 17V7.500H13a3 3 0 0 1 0 6H9.500"/>',
  punch: '<path d="M7 19c1.500-2.500 2-4.500 2-7a3 3 0 0 1 6 0c0 3-.5 5.500-1.800 8.500M12 12c0 3.500-.8 6-2.200 8.700M4.600 16c.9-1.800 1-3 1-4a6.400 6.400 0 0 1 12.800 0c0 2.300-.2 4.200-.8 6.300M5.200 6.300a9 9 0 0 1 13.600 0"/>',
  library: '<path d="M12 6c-2-1.500-5-2-8.500-2v14c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2V4C17 4 14 4.500 12 6zM12 6v14"/>',
  health: '<path d="M9.500 3.500h5v6h6v5h-6v6h-5v-6h-6v-5h6z"/>',
  all: '<path d="M4 21V5l8-2v18M12 8h8v13M2.500 21h19M7 8.500h2M7 12.500h2M7 16.500h2M15 12h2M15 16h2"/>',
  lift: '<path d="M7.500 18V6M3.500 10l4-4 4 4M16.500 6v12M12.500 14l4 4 4-4"/>',
  stairs: '<path d="M3 20h4.500v-4.500H12V11h4.500V6.500H21"/>',
  entrance: '<path d="M10 4h9v16h-9M4 12h10M10.500 8.500 14 12l-3.500 3.500"/>',
  water: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>',
  atm: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10.500h18M7 14.500h4"/>',
  print: '<path d="M7 8V3.500h10V8M6 17H3.500V8h17v9H18M7 13.500h10v7H7z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.200v.3"/>',
  firstaid: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M9 6V3.500h6V6M12 10v6M9 13h6"/>',
  here: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', tap: '<path d="M12 21.5s-7-6-7-11.5a7 7 0 0 1 14 0c0 5.5-7 11.5-7 11.5z"/><circle cx="12" cy="10" r="2.5"/>',
  room: '<path d="M6 21V3.500h12V21M3.500 21h17M14.500 12v1"/>', other: '<circle cx="12" cy="12" r="4"/>', turn: '<path d="M4 12h15M14 7l5 5-5 5"/>',
};
const ic = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ICON.other}</svg>`;
window.Browse = (() => {
  const S = Core.SERVICES, TILES = ['toilet', 'prayer', 'food', 'parking', 'punch', 'library', 'health', 'all'];
  const bare = s => String(s).replace(/^the /, '').replace(/^./, c => c.toUpperCase()), floorT = f => bare(Indoor.floorName(f));
  const mapped = () => [...Guide.all.keys()].map(k => App.by.get(k)).filter(Boolean);
  let E = null, last = null, list = [], chosenP = null;   // E: the building being looked at from inside. last: the list to go back to

  // ---- first screen
  const home = () => `<button class="grip" data-b="grip" aria-label="${T('Show or hide this panel')}"></button><h2>${T('What are you looking for?')}</h2><div class="more">
    <div class="row dirs"><button class="main" data-b="dirs">${ic('turn')}${T('Directions')}</button></div>
    <div class="tiles">${TILES.map(k => `<button data-b="find" data-k="${k}">${ic(k)}<span>${k === 'all' ? T('All buildings') : T(S[k].name)}</span></button>`).join('')}</div>
    <div class="camp"><span class="small">${T('Show a campus')}</span>${Object.entries(AREAS).slice(1).map(([k, a]) => `<button data-b="camp" data-k="${k}">${T(a[0])}</button>`).join('')}</div>
    <p class="small cr">${T('Unofficial map.')} © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${T('OpenStreetMap contributors')}</a></p></div>`;

  // ---- useful places, nearest first
  function gather(cat) {
    const out = [];
    for (const p of App.by.values()) {
      if (cat === 'all') { if (p.kind !== 'parking') out.push({ p, at: p.at, title: nm(p), sub: [p.units.slice(0, 2).map(u => T(u)).join(T(', ')), T(Core.CAMPUS[p.campus])].filter(Boolean).join('. ') }); continue; }
      if (S[cat].kinds?.includes(p.kind)) out.push({ p, at: p.at, title: nm(p), sub: [p.kind !== 'parking' && p.code, T(Core.CAMPUS[p.campus])].filter(Boolean).join(T(', ')) });
      const b = Guide.of(p), seen = new Set();
      if (b) for (const i in b.spots) { const s = b.spots[i]; if (!s.closed) for (const v of s.services || []) if (v.split('-')[0] === cat) { seen.add(v); out.push({ p, at: s.at, spot: i, title: sv(v), v, sub: T('Inside {x}', { x: p.code || nm(p) }) + T(', ') + Indoor.onFloor(s.floor) }); } }
      for (const v of p.services) if (v.split('-')[0] === cat && !seen.has(v)) out.push({ p, at: p.at, title: sv(v), sub: T('Somewhere inside {x}. The exact spot is not mapped yet.', { x: `${p.code || ''} ${nm(p)}`.trim() }) });
    }
    return out;
  }
  function find(cat) {
    const near = App.sel, here = App.me && App.walk.snap(App.me.at, 1)[0].d < 250 ? App.me.at : null, from = here || near?.at || null, codes = mapped().map(p => p.code); list = gather(cat);
    if (cat === 'all') { const n = p => (p.code || '~' + p.title).replace(/\d+/g, d => d.padStart(3, '0')); list.sort((a, b) => n(a.p) < n(b.p) ? -1 : 1); }
    else if (from) { for (const x of list) x.d = Core.dist(from, x.at); list.sort((a, b) => a.d - b.d); }
    last = cat; closeResults(); App.mode = 'find'; App.trip = null; App.room = null; App.tapMap = null; App.tapShape = null; setHash('');
    const order = cat === 'all' ? T('In order of building code') : here ? T('Nearest to you first') : near ? T('Nearest to {x} first', { x: esc(near.code || nm(near)) }) : '';
    sheet(`<div class="top"><div><h2>${cat === 'all' ? T('All buildings') : T(S[cat].name)}</h2><span class="small">${order}</span></div><button class="x" data-a="home" aria-label="${T('Close')}">×</button></div>
    ${order ? '' : `<div class="row"><button data-b="locate">${T('Sort by nearest to me')}</button></div>`}
    <ul class="list">${list.map((x, i) => `<li><button data-b="item" data-n="${i}">${cat === 'all' ? badge(x.p) : `<i class="pic1">${ic(cat)}</i>`}<span><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></span><small>${here && cat !== 'all' ? Core.metres(x.d) : ''}</small></button></li>`).join('') || `<li class="none">${T('None are on the map yet.')}</li>`}</ul>
    ${['toilet', 'punch', 'prayer'].includes(cat) ? `<p class="small">${T('This list is not complete yet.')} ${codes.length ? T('Buildings mapped inside so far: {x}.', { x: esc(codes.join(T(', '))) }) : T('No building is mapped inside yet.')}</p>` : ''}`);
    if (cat === 'all') App.sel = null; routeLayer.clearLayers(); redraw();
    if (cat !== 'all') {
      list.forEach((x, i) => L.marker(inv(x.at), { icon: icon(x.spot ? 'pin' : 'pin up', ic(cat)), keyboard: false }).on('click', () => item(i)).addTo(routeLayer));
      const f = list.slice(0, from ? 4 : 40).map(x => x.at); if (f.length) fit(here ? [here, ...f] : f);
    }
  }
  const item = i => { const x = list[i]; openPlace(x.p, true, x.spot ? Guide.room(x.p, x.spot, Core.SERVICE[x.v]) : null); };

  // ---- inside
  function choose(p) {   // which building
    const m = mapped(), end = App.hold?.end; App.mode = 'explore'; App.trip = null; chosenP = p; App.room = null; E = null; App.tapMap = null; App.tapShape = null; routeLayer.clearLayers(); closeResults();
    sheet(`<div class="top"><div><h2>${end ? end === 'from' ? T('Where do you start?') : T('Where do you want to go?') : T('Look inside')}</h2></div><button class="x" ${end ? 'data-b="unhold"' : 'data-a="home"'} aria-label="${T('Close')}">×</button></div>${p ? `<p>${T('The inside of {x} is not mapped yet.', { x: esc(p.code || nm(p)) })}${p.code ? ' ' + T('Room numbers start with the floor, so {x}-204 should be on floor 2.', { x: esc(p.code) }) : ''}</p>` : ''}
    <p class="small">${m.length ? T('Buildings with an inside map so far:') : T('No building is mapped inside yet.')}</p><ul class="list">${m.map(x => `<li><button data-b="enter" data-k="${esc(x.key)}">${badge(x)}<span><b>${esc(nm(x))}</b><small>${esc(Guide.of(x).floors.map(floorT).join(T(', ')))}</small></span></button></li>`).join('')}</ul>${p ? `<div class="row"><button data-b="outp" data-k="${esc(p.key)}">${T('Back to {x}', { x: esc(p.code || nm(p)) })}</button></div>` : ''}`); redraw();
  }
  function explore(p, { floor, spot, here } = {}) {
    const b = Guide.of(p); if (!b) return choose(p); closeResults(); const same = E?.p.key === p.key;
    E = { p, b, floor: floor || b.spots[spot || here]?.floor || (same && E.floor) || (b.floors.includes('G') ? 'G' : b.floors[0]), spot: spot || null, many: null, here: here || (same ? E.here : null) };
    App.mode = 'explore'; App.sel = p; App.trip = null; App.room = null; App.tapShape = null; show(true);
  }
  const FIXED = { lift: 'Lift', stairs: 'Stairs', entrance: 'Entrances' }, RANK = [...Object.keys(Core.SERVICE), ...Object.keys(FIXED)];
  function types() { const t = new Map(); for (const i in E.b.spots) { const s = E.b.spots[i]; if (!s.closed) for (const v of [...(s.services || []), ...(FIXED[s.kind] ? [s.kind] : [])]) t.set(v, [...(t.get(v) || []), i]); } return [...t].sort((a, b) => RANK.indexOf(a[0]) - RANK.indexOf(b[0])); }
  function show(move) {
    const { p, b, floor, spot } = E, end = App.hold?.end, s = spot && b.spots[spot], eg = b.d.example ? `<p class="eg">${T('Example only. These rooms and photos are made up.')}</p>` : ''; setHash(p.key + (spot ? ':' + spot : ''));
    if (s) {
      const r = Guide.room(p, spot), l = (s.services || []).map(v => sv(v)), tip = b.tip(spot);
      sheet(`<div class="top"><i class="pic1">${ic((s.services?.[0] || s.kind).split('-')[0])}</i><div><h2>${esc(r.title)}</h2><span class="small">${esc(p.code || nm(p))}${T(', ')}${esc(Indoor.onFloor(s.floor))}</span></div><button class="x" data-b="unspot" aria-label="${T('Back')}">×</button></div>${eg}
      ${l.length && l[0] !== r.title ? `<p>${esc(l.join(T(', ')))}</p>` : ''}${tip ? `<p>${esc(tip)}</p>` : ''}${s.closed ? `<p class="warn">${T('Closed for now.')}</p>` : ''}
      <div class="row">${end ? `<button class="main" data-b="use">${end === 'from' ? T('Start here') : T('Go here')}</button>` : `${s.closed ? '' : `<button class="main" data-b="take">${T('Go here')}</button>`}<button data-b="iam">${T('Start here')}</button>`}</div>`);
    } else sheet(`<button class="grip" data-b="grip" aria-label="${T('Show or hide this panel')}"></button><div class="top">${badge(p)}<div><h2>${end ? end === 'from' ? T('Tap where you start') : T('Tap where you want to go') : T('Inside {x}', { x: esc(p.code || nm(p)) })}</h2><span class="small">${esc(end ? T('Inside {x}', { x: p.code || nm(p) }) + T(', ') + Indoor.onFloor(floor) : floorT(floor) + (p.code ? T(', ') + nm(p) : ''))}</span></div>${end ? `<button class="x" data-b="unhold" aria-label="${T('Close')}">×</button>` : mapped().length > 1 ? `<button class="link" data-b="other">${T('Change')}</button>` : ''}</div>
      ${b.floors.length > 1 ? `<div class="floors" role="group" aria-label="${T('Floor')}">${b.floors.map(f => `<button data-b="floor" data-k="${esc(f)}" aria-pressed="${f === floor}">${esc(f)}</button>`).join('')}</div>` : ''}<div class="more">${eg}
      <p class="hint">${E.here ? T('You start at {x}. Now tap where you want to go, or search for a room.', { x: esc(b.label(E.here)) }) : T('Tap a place on the plan, or search for a room above.')}</p>
      <div class="chips">${types().map(([v, l]) => `<button data-b="type" data-k="${v}">${ic(v.split('-')[0])}${esc(FIXED[v] ? T(FIXED[v]) : sv(v))}${l.length > 1 ? ` (${l.length})` : ''}</button>`).join('')}</div>
      ${b.d.about ? `<p class="small">${esc(Lang.ar && b.d.about_ar || b.d.about)}</p>` : ''}</div>`);
    App.tapMap = tap; redraw(); draw();
    if (move) { const on = Object.values(b.spots).filter(x => x.floor === floor).map(x => x.at); fit(s ? [...on].sort((x, y) => Core.dist(x, s.at) - Core.dist(y, s.at)).slice(0, 14) : E.many ? E.many.map(i => b.spots[i].at) : on, 19.75); }
  }
  const draw = () => Guide.plan1(E.b, E.floor, { look: true, sel: E.spot, many: E.many, here: E.here });
  function tap(ll) {
    const i = Guide.nearest(E.b, E.floor, ll); if (!i) { if (E.spot || E.many) act.unspot(); return; }
    E.many = null; E.spot = i; show(false); const y = map.latLngToContainerPoint(inv(E.b.spots[i].at)).y, h = map.getSize().y - $('sheet').offsetHeight; if (y > h - 30) map.panBy([0, y - h / 2 - 40]);
  }

  // choosing one end of a walk on a floor plan. The walk waits in App.hold.
  function pickIn(p, end) { App.hold = { trip: App.trip, end }; const m = mapped(); p ||= m.length === 1 ? m[0] : null; p ? explore(p) : choose(); }
  const again = () => App.mode === 'find' ? find(last) : E ? show(false) : choose(chosenP);

  // ---- the switch
  function swap(to) {
    if (App.hold) return to === 'out' ? resume(App.hold.trip) : null;
    if (to === 'in') {
      if (App.mode === 'guide' || App.mode === 'explore') return; const t = App.trip;
      if (t?.route?.indoor || t?.route?.entrance) return acts.goin(); if (t?.route?.out?.length) return acts.goout();
      const p = t ? t.to && !t.to.me ? t.to : null : App.mode === 'find' ? null : App.sel; if (p) return explore(p, { spot: App.room?.ids[0] });
      const m = mapped(), near = App.me && m.map(x => [Core.dist(App.me.at, x.at), x]).sort((a, b) => a[0] - b[0])[0]; return near && near[0] < 90 ? explore(near[1]) : m.length === 1 ? explore(m[0]) : choose();
    }
    if (App.mode === 'guide') return Guide.leave(); if (App.mode !== 'explore') return;
    if (!E) return window.home(); openPlace(E.p, true, E.spot ? Guide.room(E.p, E.spot) : null);
  }
  function sync() {
    const i = indoors(); for (const b of $('io').children) b.setAttribute('aria-pressed', (b.dataset.v === 'in') === i);
    if (App.mode !== 'pick') $('q').placeholder = i && App.sel?.code ? T('Room in {x}, or any building', { x: App.sel.code }) : T('Building, room or place'); guard();
  }
  $('io').onclick = e => { const v = e.target.closest('button')?.dataset.v; if (v) { cancelSearch(); swap(v); } };

  // ---- the phone's back button goes up one screen, and leaves the page only from the first one
  let held = false, popped = 0;
  function guard() { if (held || (App.mode === 'home' && $('results').hidden)) return; const u = location.pathname + location.search, h = location.hash; try { history.replaceState(null, '', u); history.pushState(1, '', u + h); held = true; } catch {} }
  addEventListener('popstate', e => {
    if (e.state || !held) return; held = false; popped = Date.now(); const m = App.mode, t = App.trip;
    if (!$('results').hidden) cancelSearch(); else if (App.hold && !E?.spot) resume(App.hold.trip); else if (m === 'tap') resume(App.tapped); else if (m === 'guide') Guide.leave(); else if (m === 'trip') t.to && !t.to.me && !t.to.pt ? openPlace(t.to, true, t.room) : window.home();
    else if (m === 'explore' && E?.spot) act.unspot(); else if (m === 'place' && App.back && last) find(last); else if (['place', 'find', 'explore'].includes(m)) window.home(); else if (m !== 'home') note(T('Use the × button to leave this screen.'));
    guard();
  });

  const act = {
    grip: () => document.body.classList.toggle('peek'), camp(b) { document.body.classList.add('peek'); fit(AREAS[b.dataset.k][1]); }, find: b => find(b.dataset.k), item: b => item(+b.dataset.n),
    locate() { const c = last; App.onFix = () => { App.onFix = null; setTimeout(() => { if (App.mode === 'find' && last === c) find(c); }, 50); }; locate(true); if (App.me) { App.onFix = null; find(c); } },
    enter: b => explore(App.by.get(b.dataset.k)), other: () => choose(), outp: b => openPlace(App.by.get(b.dataset.k)),
    floor(b) { E.floor = b.dataset.k; E.many = null; show(true); }, unspot() { E.spot = null; E.many = null; show(false); },
    type(b) { const l = types().find(x => x[0] === b.dataset.k)[1], f = i => E.b.spots[i].floor; if (!l.some(i => f(i) === E.floor)) E.floor = f(l[0]); const now = l.filter(i => f(i) === E.floor); E.many = now.length > 1 ? now : null; E.spot = now.length > 1 ? null : now[0]; show(true); if (E.many) document.body.classList.add('peek'); },
    take() { goTo(E.p, Guide.room(E.p, E.spot), E.here && E.here !== E.spot ? Guide.room(E.p, E.here) : null); },
    use() { setEnd(App.hold.end, E.p, Guide.room(E.p, E.spot)); }, unhold: () => resume(App.hold.trip), dirs: () => plan(onCampus() ? ME : null, null), iam() { E.here = E.spot; E.spot = null; show(false); },
  };
  $('sheet').addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (b) act[b.dataset.b](b); });
  map.on('dragstart', () => { if (App.mode === 'home' || (App.mode === 'explore' && E && !E.spot)) document.body.classList.add('peek'); });
  map.on('zoomend', () => { if (App.mode === 'explore' && E) draw(); });
  return { home, find, explore, pickIn, again, swap, sync, bare, get popped() { return popped; }, forget: () => { last = null; } };
})();
