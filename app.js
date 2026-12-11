'use strict';
const T = Lang.T, sv = k => T(Core.SERVICE[k]), nm = p => Lang.place(p);   // text in the chosen language
const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const css = n => { const e = document.createElement('i'); e.style.color = `var(--${n})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const App = { shapes: {}, list: { cols: [], rows: [] }, by: new Map(), walk: null, me: null, mode: 'home', sel: null, trip: null, tapMap: null, tapShape: null };
const map = L.map('map', { zoomControl: false, preferCanvas: true, zoomSnap: 0.25, minZoom: 13.5, maxZoom: 20.5, maxBounds: [[25.262, 55.45], [25.32, 55.512]], maxBoundsViscosity: 0.6 }).setView([25.2868, 55.4787], 15.5);
map.attributionControl.setPrefix('').addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors. Unofficial map');
const inv = c => [c[1], c[0]], layers = {}, labels = L.layerGroup().addTo(map), routeLayer = L.layerGroup().addTo(map), meLayer = L.layerGroup().addTo(map);
const icon = (cls, html = '') => L.divIcon({ className: cls, html, iconSize: null });

let noteT; function note(t, ms = 6000) { $('note').textContent = t; $('note').hidden = !t; clearTimeout(noteT); if (t && ms) noteT = setTimeout(() => { $('note').hidden = true; }, ms); }

// ---- drawing
function drawBase(d) {
  const r = L.canvas({ padding: 0.4 }), o = { renderer: r, interactive: false };
  const ar = k => d.areas.filter(a => a[0] === k).map(a => a[1].map(inv)), ln = k => d.lines.filter(a => a[0] === k).map(a => a[1].map(inv));
  for (const k of ['campus', 'parking', 'green', 'water']) layers[k] = L.polygon(ar(k).map(x => [x]), { ...o, stroke: false, fillOpacity: 1 }).addTo(map);
  layers.roadline = L.polyline(ln('road'), o).addTo(map); layers.serviceline = L.polyline(ln('service'), o).addTo(map);
  layers.service = L.polyline(ln('service'), o).addTo(map); layers.road = L.polyline(ln('road'), o).addTo(map); layers.path = L.polyline(ln('path'), o).addTo(map);
  layers.blds = L.featureGroup(Object.values(App.shapes).filter(s => s.rings).map(s => { const p = L.polygon(s.rings.map(g => g.map(inv)), { renderer: r, weight: 1 }); p.sid = s.id; return p; })).addTo(map);
  layers.blds.on('click', e => { if (App.tapMap) return; L.DomEvent.stopPropagation(e); tapShape(e.layer.sid); });
  paint();
}
function paint() {
  if (!layers.blds) return;
  const C = Object.fromEntries(['land', 'park', 'green', 'water', 'road', 'roadline', 'path', 'bld', 'bldline', 'plain', 'plainline', 'acc', 'warn', 'route', 'panel'].map(k => [k, css(k)])), z = map.getZoom(), k = Math.max(0.35, 2 ** (z - 17));
  layers.campus.setStyle({ fillColor: C.land }); layers.parking.setStyle({ fillColor: C.park }); layers.green.setStyle({ fillColor: C.green }); layers.water.setStyle({ fillColor: C.water });
  layers.roadline.setStyle({ color: C.roadline, weight: 9 * k + 1.5 }); layers.road.setStyle({ color: C.road, weight: 9 * k });
  layers.serviceline.setStyle({ color: C.roadline, weight: 5 * k + 1.2 }); layers.service.setStyle({ color: C.road, weight: 5 * k });
  layers.path.setStyle({ color: C.path, weight: Math.max(0.6, 1.8 * k) });
  const on = new Set(App.sel?.ids || []), info = new Map(App.list.rows.map(r => [r.id, r])), edit = App.mode === 'edit', inn = indoors();
  layers.blds.eachLayer(p => {
    const r = info.get(p.sid), named = r && (r.code || r.name) && r.status !== 'gone', chk = edit && r?.status === 'check';
    p.setStyle({ fillColor: on.has(p.sid) ? inn ? C.panel : C.acc : named ? C.bld : C.plain, color: on.has(p.sid) ? C.acc : chk ? C.warn : named ? C.bldline : C.plainline, weight: chk || on.has(p.sid) ? 2.5 : 1, fillOpacity: r?.status === 'gone' ? 0.15 : 1, dashArray: chk ? '5 4' : null });
  });
  if (App.trip?.route) drawRoute(C);
}
const indoors = () => ['guide', 'inside', 'explore'].includes(App.mode) || !!App.trip?.route?.indoor;
function drawLabels() {
  labels.clearLayers(); const isSel = p => !!App.sel?.ids && p.ids.some(i => App.sel.ids.includes(i)), z = map.getZoom(), box = map.getBounds().pad(0.1); if (z < 15.25) return;
  const used = [];
  const order = [...App.by.values()].sort((a, b) => isSel(b) - isSel(a) || rank(a) - rank(b));
  for (const p of order) {
    if (isSel(p) && indoors()) continue;
    const small = p.kind === 'parking' || p.kind === 'gate'; if (small && z < 16.5 && !isSel(p)) continue;
    p.ats.forEach((at, i) => {
      if (i && z < 17) return; const ll = inv(at); if (!box.contains(ll)) return;
      const full = z >= 17.75 && p.name && !small || !p.code, pt = map.latLngToContainerPoint(ll), w = full ? 66 : 8 + 4.5 * (p.code || '').length, h = full ? 26 : 9;
      if (!isSel(p) && used.some(u => Math.abs(u.x - pt.x) < u.w + w && Math.abs(u.y - pt.y) < u.h + h)) return;
      used.push({ x: pt.x, y: pt.y, w, h });
      const m = L.marker(ll, { icon: icon('lab' + (small ? ' p' : ''), `<b${isSel(p) && App.shapes[p.ids[i]]?.rings ? ' style="color:var(--accink);text-shadow:none"' : ''}>${esc(p.code || '')}${full ? `<small>${esc(nm(p))}</small>` : ''}</b>`), interactive: false, keyboard: false }); labels.addLayer(m);
    });
  }
  // pins have no outline to tap, so give them a dot
  for (const p of App.by.values()) p.ids.forEach((id, i) => { if (!App.shapes[id]?.rings && z >= 16) { const c = L.circleMarker(inv(p.ats[i]), { radius: 15, stroke: false, fillOpacity: isSel(p) ? 0.4 : 0.001, fillColor: css('acc') }); c.on('click', e => { if (App.tapMap) return; L.DomEvent.stopPropagation(e); tapShape(id); }); labels.addLayer(c); } });
}
const rank = p => ({ college: 0, admin: 0, library: 0, labs: 0, health: 0, food: 1, student: 1, mosque: 1, classrooms: 1, sports: 2, dorm: 3, gate: 4, parking: 5 }[p.kind] ?? 3);
map.on('zoomend', paint); map.on('moveend zoomend', drawLabels);
const redraw = () => { paint(); drawLabels(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw); new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
map.on('click', e => { if (App.tapMap) App.tapMap(e.latlng); else if (App.mode === 'place') home(); else if (App.mode === 'home') document.body.classList.add('peek'); });

function tapShape(id) {
  if (App.tapShape) return App.tapShape(id);
  if (App.mode === 'pick') { const p = placeOf(id); if (p) pickEnd(p); return; }
  const p = placeOf(id); if (p) openPlace(p, false); else if (App.mode === 'place') home();
}
const placeOf = id => [...App.by.values()].find(p => p.ids.includes(id));
let ready = false; const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function fit(pts, maxZoom = 18.25) { const s = $('sheet').getBoundingClientRect(), wide = innerWidth >= 760; map.fitBounds(L.latLngBounds(pts.map(inv)), { paddingTopLeft: wide ? [450, 40] : [30, ['record', 'inside'].includes(App.mode) ? 40 : ['trip', 'guide', 'tap'].includes(App.mode) ? 84 : 144], paddingBottomRight: wide ? [40, 40] : [60, Math.min(s.height, innerHeight * 0.6) + 24], maxZoom, animate: !map._animatingZoom && ready && !calm }); }
const sheet = h => { if (App.mode !== 'explore') App.hold = null; for (const m of ['home', 'tap', 'place', 'find', 'explore', 'trip', 'record', 'guide', 'inside']) document.body.classList.toggle(m, App.mode === m); document.body.classList.remove('peek'); $('sheet').innerHTML = h; $('sheet').scrollTop = 0; Browse.sync(); };
const badge = p => `<span class="code${p.code ? p.code.length > 5 ? ' long' : '' : ' blank'}">${esc(p.kind === 'gate' ? T('Gate') : p.code || '–')}</span>`;

// a photo redrawn smaller, which also removes the hidden place and time a camera adds
async function shrink(file, max, q) {
  const u = URL.createObjectURL(file), im = new Image(); try { await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = u; });
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (!b) throw Error('photo'); return b; } finally { URL.revokeObjectURL(u); }
}

// ---- screens
function home() { App.mode = 'home'; App.sel = null; App.trip = null; App.room = null; App.tapMap = null; App.tapShape = null; Browse.forget(); routeLayer.clearLayers(); setHash(''); sheet(Browse.home()); redraw(); }
function setHash(h) { try { history.replaceState(null, '', h ? '#' + h : location.pathname + location.search); } catch {} }
function openPlace(p, move = true, room = null) {
  App.back = App.mode === 'find'; App.mode = 'place'; App.room = room; App.tapShape = null; App.tapMap = null; App.sel = p; App.trip = null; routeLayer.clearLayers(); closeResults(); setHash(p.key + (room?.no ? '-' + room.no : room?.spot ? ':' + room.spot : ''));
  const g = `https://www.google.com/maps/dir/?api=1&destination=${p.goals[0][1]},${p.goals[0][0]}`, b = Guide.of(p), has = [...new Set([...(b ? Object.values(b.spots).flatMap(s => s.closed ? [] : s.services || []) : []), ...p.services])];
  const away = App.me && T('{d} from you', { d: Core.metres(Core.dist(App.me.at, p.at)) });
  sheet(`<div class="top">${badge(p)}<div>${room ? `<h2>${esc(room.title)}</h2><span>${esc([nm(p), room.floor && Indoor.onFloor(room.floor)].filter(Boolean).join(T(', ')))}</span>` : `<h2>${esc(nm(p))}</h2>${p.ar ? `<div class="ar" lang="${Lang.ar ? 'en' : 'ar'}" dir="auto">${esc(Lang.ar ? p.title : p.ar)}</div>` : ''}`}</div><button class="x" data-a="home" aria-label="${T('Close')}">×</button></div>
  ${room ? room.ids.length ? '' : `<p>${esc(Guide.where(room))}</p>` : p.units.length ? `<p>${p.units.map(u => esc(T(u))).join('<br>')}</p>` : ''}
  <p class="small">${esc([T(Core.CAMPUS[p.campus]), away].filter(Boolean).join(T(', ')))}${p.old && !room ? `. ${T('Old code {x}', { x: esc(p.old) })}` : ''}</p>
  ${p.check ? `<p class="small warn">${T('This code or name has not been confirmed yet.')}</p>` : ''}
  <div class="row"><button class="main" data-a="go">${T('Go here')}</button><button data-a="from">${T('Start here')}</button>${b ? `<button data-a="inside">${T('Look inside')}</button>` : ''}</div>
  ${!room && has.length ? `<div class="has">${has.map(v => `<span>${ic(v.split('-')[0])}${esc(sv(v))}</span>`).join('')}</div>` : ''}
  <div class="links">${p.inside ? `<a class="link" href="${esc(p.inside)}" target="_blank" rel="noopener">${T('360° tour')}</a>` : ''}<button class="link" data-a="share">${T('Copy link')}</button><a class="link" href="${esc(g)}" target="_blank" rel="noopener">${T('Drive with Google Maps')}</a></div>
  ${store.get('uos-editor') ? '<div class="links ed"><button class="link" data-a="edit">Edit this building</button><button class="link" data-a="editinside">Edit the inside</button><button class="link" data-a="record">Record a walk</button></div>' : ''}`);
  if (move) fit(p.ats.length > 1 ? p.ats : [p.at]); redraw();
}
const ME = { me: true, get title() { return T('My location'); } };
// a point someone tapped, used like a place
const point = at => { const n = [...App.by.values()].filter(p => p.name || p.code).map(p => [Core.dist(p.at, at), p]).sort((a, b) => a[0] - b[0])[0]; return { pt: true, key: '', code: '', ids: [], units: [], at, ats: [at], goals: [at], doorKnown: true, get title() { return n && n[0] < 120 ? T('Point near {x}', { x: n[1].code || nm(n[1]) }) : T('Point on the map'); } }; };
const onCampus = () => !!App.me && App.walk.snap(App.me.at, 1)[0].d <= 250;
const endName = (p, rm) => !p ? '' : p.me || p.pt ? p.title : (p.code && p.kind !== 'gate' ? p.code + T(', ') : '') + (rm ? rm.title : nm(p));
// from and to are places. fr and room are rooms in them, when someone picked one.
function plan(from, to, room = null, fr = null) { App.mode = 'trip'; App.tapMap = null; App.tapShape = null; App.trip = { from, to, room: room && room.p === to ? room : null, fr: fr && fr.p === from ? fr : null, noSteps: !!store.get('uos-nosteps'), cut: !!store.get('uos-cut'), route: null }; App.sel = to && !to.me && !to.pt ? to : null; closeResults(); if (from?.me || to?.me) locate(false); solve(true); }
// "Go here": from where the phone is, if that is on campus. Otherwise the next screen asks.
const goTo = (p, room, fr) => plan(fr ? fr.p : onCampus() ? ME : null, p, room, fr);
const viaPlace = v => placeOf(v.in), CUT = new Set(['college', 'classrooms', 'food', 'labs', 'admin']);
// 2: people can walk through it, 1: nobody has checked, 0: no
const allow = t => v => { const p = viaPlace(v); if (!p || p === t.from || p === t.to || p.through === 'no') return 0; return v.known || p.through === 'yes' ? 2 : CUT.has(p.kind) && !/dorm/i.test(p.title) ? 1 : 0; };
const total = r => r.length + (r.out?.length || 0) + (r.inside?.length || 0);
function solve(move) {
  const t = App.trip; if (!t) return; Object.assign(t, { route: null, plain: null, short: null, msg: '', far: false, arrived: false, left: null }); routeLayer.clearLayers();
  const { from, to } = t, b = Guide.of(to), ends = [from, to].map(x => !x ? null : x.me ? App.me && [App.me.at] : x.goals);
  if (!from || !to) { /* the sheet asks for what is missing */ }
  else if (from === to && !from.me) {
    if (!b) t.msg = t.room ? Guide.where(t.room) : T('Start and end are the same place.');
    else if (t.fr?.ids.length && t.room?.ids.length) {
      const i = b.route(t.fr.ids, t.room.ids, { noSteps: t.noSteps }); if (!i) t.msg = T('There is no way there on the inside map yet.'); else t.route = { indoor: true, ids: i.ids, length: i.length, pts: [], line: i.ids.map(x => b.spots[x].at), via: [], cover: 0 };
    } else t.msg = T('Both are in {x}. Choose the room or place for each one.', { x: to.code || nm(to) });
  }
  else if (!ends[0] || !ends[1]) t.msg = App.locErr || T('Finding your location…');
  else if ((from.me || to.me) && !onCampus()) { t.far = true; t.msg = T('You are not on campus, so choose where the walk starts.'); }
  else {
    const o = { noSteps: t.noSteps, allow: allow(t) }, go = cut => Guide.outdoor(t, ends[0], ends[1], { ...o, cut }); t.plain = go(false);
    const c = t.plain && go(true); if (c && c.via.length && (total(c) < total(t.plain) - 30 || (c.cover > t.plain.cover + 60 && total(c) < total(t.plain) * 1.15))) t.short = c;
    t.route = t.cut && t.short || t.plain; if (!t.route) t.msg = T('No walking route found.');
  }
  tripSheet(); redraw(); if (!move) return; if (t.route) fit(t.route.line, t.route.indoor ? 20 : 18.25); else if (to && !to.me) fit([to.at], 17.5); else if (from && !from.me) fit([from.at], 17.5);
}
// the ways to say where a walk starts or ends
function chooser(end) {
  const t = App.trip, other = end === 'from' ? t.to : t.from, b = Guide.of(other) && other, w = (k, i, x) => `<button data-a="${k}" data-end="${end}">${ic(i)}<span>${x}</span></button>`;
  return `<h3>${end === 'from' ? T('Where do you start?') : T('Where do you want to go?')}</h3><div class="starts">${end === 'from' && !t.far ? w('useme', 'here', T('My location')) : ''}${w('pickend', 'room', T('Building or room'))}${w('tapend', 'tap', T('Tap the map'))}${w('planend', 'all', b ? T('Floor plan of {x}', { x: esc(b.code || nm(b)) }) : T('Inside a building'))}</div>`;
}
function tripSheet() {
  const t = App.trip, r = t.route, { from, to } = t, open = $('sheet').querySelector('details')?.open, dest = to && !to.me && !to.pt ? to : null, b = Guide.of(to), fb = Guide.of(from);
  const name = (p, rm) => p ? esc(endName(p, rm)) : `<em>${T('Choose')}</em>`, need = !to ? 'to' : !from || (from.me && !r && (t.far || App.locErr)) ? 'from' : '';
  // which room, for a building with an inside map
  const ask = [from && fb && !t.fr && ['from', T('Choose the room in {x} where you start', { x: from.code || nm(from) })], to && b && !t.room && ['to', T('Choose a room in {x} to go to', { x: to.code || nm(to) })]].filter(Boolean);
  const left = r ? t.left ?? r.length : 0, inn = r && !r.indoor ? r.inside?.length || 0 : 0, out = r && !r.indoor && !t.outDone ? r.out?.length || 0 : 0, st = [];
  if (r?.indoor) st.push(['on', T('Inside {x}', { x: to.code }), T('From {a} to {b}', { a: t.fr.title, b: t.room.title }), '']);
  else if (r) {
    if (r.out?.length) st.push([t.outDone ? 'done' : 'on', T('Inside {x}', { x: from.code }), T('From {a} to {b}', { a: t.fr.title, b: fb.label(r.exit) }), 'goout']);
    st.push([t.arrived ? 'done' : out ? '' : 'on', T('Outside'), T('Walk to {x}', { x: r.entrance ? endName(to) + T(', ') + b.label(r.entrance) : endName(to) }), '']);
    if (r.entrance) st.push([t.arrived ? 'on' : '', T('Inside {x}', { x: to.code }), t.room ? t.room.ids.length ? `${t.room.title}${T(', ')}${Indoor.onFloor(t.room.floor)}` : Guide.where(t.room) : T('Find rooms, toilets and more'), 'goin']);
  }
  const thr = r ? [...new Set(r.via.filter(x => x.v.in).map(x => viaPlace(x.v)))].filter(Boolean) : [], unsure = r && r.via.some(x => x.v.in && !x.v.known && viaPlace(x.v)?.through !== 'yes'), shade = r?.via.some(x => x.v.shade), names = thr.map(p => p.code || nm(p)).join(T(', '));
  const way = (a, x, label) => `<button data-a="${a}" aria-pressed="${x === r}"><b>${Core.mins(total(x))}</b><span>${label}</span></button>`;
  sheet(`<div class="ends"><span class="small">${T('From')}</span><button data-a="pickfrom">${name(from, t.fr)}</button><button class="swap" data-a="swap" aria-label="${T('Swap start and end')}">⇅</button><span class="small">${T('To')}</span><button data-a="pickto">${name(to, t.room)}</button></div>
  ${ask.length && !need ? `<div class="links">${ask.map(([e, x]) => `<button class="link" data-a="planend" data-end="${e}">${esc(x)}</button>`).join('')}</div>` : ''}
  ${t.msg ? `<p>${esc(t.msg)}</p>` : ''}${need ? chooser(need) : ''}
  ${r ? `${t.short ? `<div class="ways" role="group" aria-label="${T('Ways to walk')}">${way('plain', t.plain, T('By the paths'))}${way('short', t.short, T('Shortcuts and shade'))}</div>` : ''}
  <p class="big">${t.arrived ? r.entrance ? T('You are at {x}', { x: esc(b.label(r.entrance)) }) : T('You have arrived') : `<b id="mins">${Core.mins(left + inn + out)}</b><span id="dist">${Core.metres(left + inn + out)}${r.cover > 40 ? T(', {m} under cover', { m: Core.metres(r.cover) }) : ''}</span>`}</p>
  ${r.indoor ? `<div class="row"><button class="main" data-a="goin">${T('Start')}</button></div>` : out ? `<div class="row"><button class="main" data-a="goout">${T('Start')}</button></div>` : t.arrived && r.entrance ? `<div class="row"><button class="main" data-a="goin">${T('Continue inside')}</button></div>` : ''}
  ${unsure ? `<p class="small warn">${esc(T('Goes through {x}. Nobody has checked these doors yet, so they may be locked.', { x: names }))}</p>` : thr.length ? `<p class="small">${esc(T('Goes through {x}.', { x: names }))}</p>` : ''}${shade ? `<p class="small">${T('Walks under the shades of a car park. Watch out for cars.')}</p>` : ''}
  <ol class="stages">${st.map(([c, h, x, a]) => `<li class="${c}"><div><b>${esc(h)}</b>${esc(x)}</div>${a ? `<button data-a="${a}">${T('Show')}</button>` : ''}</li>`).join('')}</ol>
  <p class="small">${[r.steps && T('Has stairs.'), r.corridor && T('Uses a covered corridor that may be closed after hours.'), dest && !r.indoor && !dest.doorKnown && !r.entrance && T('The door is not marked yet, so this ends at the nearest side.')].filter(Boolean).join(' ')}</p>
  ${r.indoor ? '' : `<details${open ? ' open' : ''}><summary>${T('Turn by turn')}</summary><ol class="turns">${Core.turns(r, App.by, dest, viaPlace).map(s => `<li><i aria-hidden="true">${s.icon}</i><span>${esc(s.text)}</span><span>${s.m ? Core.metres(s.m) : ''}</span></li>`).join('')}</ol></details>`}` : ''}
  ${t.far && dest ? `<div class="links"><a class="link" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${dest.goals[0][1]},${dest.goals[0][0]}">${T('Get to campus with Google Maps')}</a></div>` : ''}
  <div class="foot"><label class="tick"><input type="checkbox" id="nosteps"${t.noSteps ? ' checked' : ''}> ${T('Avoid stairs')}</label><button data-a="home">${r ? T('End') : T('Close')}</button></div>`);
  $('nosteps').onchange = e => { t.noSteps = e.target.checked; store.set('uos-nosteps', t.noSteps || null); solve(true); };
}
// back to a walk that was put aside
function resume(t) { App.mode = 'trip'; App.trip = t; App.tapMap = null; App.tapShape = null; App.sel = t.to && !t.to.me && !t.to.pt ? t.to : null; routeLayer.clearLayers(); tripSheet(); redraw(); if (t.route) fit(t.route.line, t.route.indoor ? 20 : 18.25); }
function setEnd(end, p, room) { const t = App.trip || App.hold?.trip; end === 'from' ? plan(p, t.to, t.room, room) : plan(t.from, p, room, t.fr); }
// choose an end by touching the map: a building, or any point
function tapEnd(end) {
  const t = App.trip; closeResults(); App.mode = 'tap'; App.trip = null; App.tapped = t; App.sel = null; routeLayer.clearLayers();
  sheet(`<h2>${end === 'from' ? T('Tap where you start') : T('Tap where you want to go')}</h2><p>${T('Tap a building, or any point on a path.')}</p><div class="row"><button data-a="untap">${T('Cancel')}</button></div>`); redraw();
  App.tapMap = ll => {
    const at = [ll.lng, ll.lat], p = [...App.by.values()].find(x => x.ids.some(i => App.shapes[i]?.rings && Core.within(at, App.shapes[i].rings[0]))); if (!p && App.walk.snap(at, 1)[0].d > 80) return note(T('There is no path near that point.'));
    App.tapMap = null; App.trip = t; if (p && Guide.of(p)) return Browse.pickIn(p, end); setEnd(end, p || point(at));
  };
}
function drawRoute(C) {
  const t = App.trip; if (t.route.indoor) { const b = Guide.of(t.to), f = b.spots[t.route.ids[0]].floor; return Guide.plan1(b, f, { ids: t.route.ids, now: t.route.ids.filter(i => b.spots[i].floor === f) }); }
  routeLayer.clearLayers(); const l = App.trip.route.line.map(inv), o = { interactive: false, lineCap: 'round', lineJoin: 'round' };
  L.polyline(l, { ...o, color: C.panel, weight: 10 }).addTo(routeLayer); L.polyline(l, { ...o, color: C.route, weight: 6 }).addTo(routeLayer);
  for (const x of t.route.via) L.polyline(t.route.line.slice(x.a, x.b + 1).map(inv), { ...o, color: C.panel, weight: 2.5, dashArray: '1 7' }).addTo(routeLayer);   // dots where it goes through a building or under shades
  if (!App.trip.from.me) L.marker(l[0], { icon: icon('end'), interactive: false, keyboard: false }).addTo(routeLayer);
  if (!App.trip.to.me) L.marker(l.at(-1), { icon: icon('end'), interactive: false, keyboard: false }).addTo(routeLayer);
}

// ---- location
const PREVIEW = /claude/.test(location.hostname + document.referrer) || location.origin === 'null';
let watch = null, follow = false, lastSolve = 0;
function locate(center) {
  if (center) { follow = true; $('loc').setAttribute('aria-pressed', 'true'); if (App.me) map.setView(inv(App.me.at), Math.max(map.getZoom(), 17.5)); }
  if (watch != null) return;
  if (PREVIEW) return locFail(T('This page cannot read your location here. Pick a start building instead.'));
  if (!navigator.geolocation || !isSecureContext) return locFail(T('This page cannot read your location here. Pick a start building instead.'));
  App.locErr = ''; let first = !!center;
  watch = navigator.geolocation.watchPosition(p => {
    const c = p.coords; App.lastFix = p; App.onFix?.(p); App.me = { at: [c.longitude, c.latitude], acc: c.accuracy }; App.locErr = '';
    meLayer.clearLayers();
    L.circle(inv(App.me.at), { radius: c.accuracy, interactive: false, stroke: false, fillColor: css('route'), fillOpacity: 0.14 }).addTo(meLayer);
    L.marker(inv(App.me.at), { icon: icon('me'), interactive: false, keyboard: false, zIndexOffset: 900 }).addTo(meLayer);
    const away = App.walk && App.walk.snap(App.me.at, 1)[0].d > 250;
    if (away) { if (first) note(T('You are outside the campus, so the map stays here.')); follow = false; $('loc').setAttribute('aria-pressed', 'false'); }
    else if (follow) first ? map.setView(inv(App.me.at), Math.max(map.getZoom(), 17.5)) : map.panTo(inv(App.me.at));
    first = false; moved();
  }, e => { if (e.code === 1) { navigator.geolocation.clearWatch(watch); watch = null; } if (!App.me || e.code === 1) locFail(e.code === 1 ? T('Location is switched off for this page. Allow it in your browser settings, or pick a start building.') : T('Your phone has not found its location yet. Try outdoors, or pick a start building.')); },
  { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
}
function locFail(m) { App.locErr = m; follow = false; $('loc').setAttribute('aria-pressed', 'false'); if (App.trip && (App.trip.from?.me || App.trip.to?.me)) { if (!App.trip.route) solve(false); } else note(m); }
function moved() {
  const t = App.trip; if (!t || !(t.from?.me || t.to?.me)) return;
  if (!t.route) { if (!t.far || Date.now() - lastSolve > 5000) { lastSolve = Date.now(); solve(true); } return; }
  if (!t.from.me) return;
  const a = Core.along(t.route, App.me.at);
  if (a.off > 25 + Math.min(App.me.acc, 30) && Date.now() - lastSolve > 5000) { lastSolve = Date.now(); t.left = null; return solve(false); }
  t.left = a.left;
  if (a.left < 12 && !t.arrived) { t.arrived = true; tripSheet(); } else if (!t.arrived && $('mins')) { const m = a.left + (t.route.inside?.length || 0); $('mins').textContent = Core.mins(m); $('dist').textContent = T('{m} left', { m: Core.metres(m) }); }
}
$('loc').onclick = () => locate(true);
map.on('dragstart', () => { follow = false; $('loc').setAttribute('aria-pressed', 'false'); });

// ---- search
const item = p => `<li><button data-k="${esc(p.key)}">${badge(p)}<span><b>${esc(nm(p))}</b><small>${esc([p.units.slice(0, 2).map(u => T(u)).join(T(', ')), T(Core.CAMPUS[p.campus])].filter(Boolean).join('. '))}</small></span><small>${App.me ? Core.metres(Core.dist(App.me.at, p.at)) : ''}</small></button></li>`;
function results() {
  setTimeout(Browse.sync);
  const q = $('q').value; $('clear').hidden = false; $('results').hidden = false;
  const way = (k, i, a, b) => `<li><button data-w="${k}"><i class="pic1">${ic(i)}</i><span><b>${a}</b><small>${b}</small></span></button></li>`, picking = App.mode === 'pick' || !!App.hold;
  let h = App.mode === 'pick' && !q.trim() ? way('me', 'here', T('My location'), T('Uses your phone’s GPS')) + way('tap', 'tap', T('Tap the map'), T('A building, or any point on a path')) + way('plan', 'all', T('Inside a building'), T('Choose a spot on a floor plan')) : '';
  const sc = App.mode !== 'edit' && !picking && Core.service(q); if (sc) h += `<li><button data-s="${sc}"><i class="pic1">${ic(sc)}</i><span><b>${esc(T(Core.SERVICES[sc].name))}</b><small>${T('See all on the map')}</small></span></button></li>`;
  App.found = q.trim() && App.mode !== 'edit' ? Guide.rooms(q) : [];
  h += App.found.map((x, i) => `<li><button data-k="${esc(x.p.key)}" data-room="${i}">${badge(x.p)}<span><b>${esc(x.title)}</b><small>${esc([x.floor && Browse.bare(Indoor.floorName(x.floor)), nm(x.p)].filter(Boolean).join(T(', ')))}</small></span><small></small></button></li>`).join('');
  if (q.trim()) { const f = Core.search(App.by, q, App.me?.at).slice(0, 60); h += f.map(item).join('') || App.found.length || sc ? f.map(item).join('') : `<li class="none">${T('Nothing matches “{q}”. Try a building code such as C9, a room such as C9-105, or part of a name.', { q: esc(q) })}</li>`; }
  else { const rec = (store.get('uos-recent') || []).map(k => App.by.get(k)).filter(Boolean); h += (rec.length ? rec : ['b1', 'a7', 'c7', 'a4', 'c4', 'e5', 'e11'].map(k => App.by.get(k)).filter(Boolean)).map(item).join(''); }
  $('results').innerHTML = h;
}
function closeResults() { document.body.classList.remove('picking'); $('results').hidden = true; $('clear').hidden = true; $('q').value = '';  $('q').blur(); }
$('q').onfocus = $('q').oninput = results;
$('q').onkeydown = e => { if (e.key === 'Enter') { const b = $('results').querySelector('button:not([data-w])'); if (b && $('q').value.trim()) b.click(); } if (e.key === 'Escape') cancelSearch(); };
function cancelSearch() { closeResults(); if (App.mode === 'pick') { App.mode = 'trip'; tripSheet(); } }
$('clear').onclick = () => { if ($('q').value) { $('q').value = ''; $('q').focus(); results(); } else cancelSearch(); };
$('results').onclick = e => {
  const b = e.target.closest('button'), w = b?.dataset.w, end = App.pickEnd; if (w) return w === 'tap' ? tapEnd(end) : w === 'plan' ? planEnd(end) : pickEnd(ME); if (b?.dataset.s) return Browse.find(b.dataset.s); const k = b?.dataset.k, room = App.found?.[b?.dataset.room] || null; if (!k) return; const p = App.by.get(k); if (!p) return;
  store.set('uos-recent', [k, ...(store.get('uos-recent') || []).filter(x => x !== k)].slice(0, 6));
  if (App.mode === 'pick' || App.hold) pickEnd(p, room); else if (App.mode === 'edit') { closeResults(); App.tapShape(p.ids[0], true); } else openPlace(p, true, room);
};
function pick(end) { document.body.classList.remove('trip'); document.body.classList.add('picking'); App.mode = 'pick'; App.pickEnd = end; $('q').value = ''; $('q').placeholder = end === 'from' ? T('Where do you start?') : T('Where do you want to go?'); $('q').focus(); results(); }
function pickEnd(p, room) { const end = App.mode === 'pick' ? App.pickEnd : App.hold.end; closeResults(); setEnd(end, p, room); }
const planEnd = end => { const t = App.trip, p = [end === 'from' ? t.from : t.to, end === 'from' ? t.to : t.from].find(x => Guide.of(x)); closeResults(); Browse.pickIn(p || null, end); };

const acts = {
  record() { Rec.open(App.sel.code || App.sel.title); },
  edit() { const id = App.sel.ids[0]; Edit.open(); App.tapShape(id); },
  home, go: () => goTo(App.sel, App.room), from: () => plan(App.sel, null, null, App.room), pickfrom: () => pick('from'), pickto: () => pick('to'), swap: () => { const t = App.trip; plan(t.to, t.from, t.fr, t.room); },
  useme: () => setEnd('from', ME), pickend: b => pick(b.dataset.end), tapend: b => tapEnd(b.dataset.end), planend: b => planEnd(b.dataset.end), untap: () => resume(App.tapped),
  short: () => useCut(true), plain: () => useCut(false), goout: () => { const t = App.trip; Guide.open(t.from, Guide.room(t.from, t.route.exit), t.fr.ids, t, true); },
  inside: () => Browse.explore(App.sel, { spot: App.room?.ids[0] }), goin: () => { const t = App.trip; if (t.route.indoor) return Guide.open(t.to, t.room, t.fr.ids, t); t.room?.ids.length || t.room?.floor ? Guide.open(t.to, t.room, t.route.entrance, t) : Browse.explore(t.to, { here: t.route.entrance }); }, editinside: () => Inside.open(App.sel),
  async share() { const u = location.href.split('#')[0] + '#' + App.sel.key + (App.room?.no ? '-' + App.room.no : App.room?.spot ? ':' + App.room.spot : ''); try { await navigator.clipboard.writeText(u); note(T('Link copied. It opens the map on {x}.', { x: App.sel.code || nm(App.sel) })); } catch { note(u, 15000); } },
};
$('sheet').addEventListener('click', e => { const b = e.target.closest('[data-a]'), a = b?.dataset.a; if (a && acts[a]) acts[a](b); });
function useCut(on) { const t = App.trip; t.cut = on; store.set('uos-cut', on || null); t.route = on ? t.short : t.plain; t.left = null; tripSheet(); redraw(); fit(t.route.line); }

// ---- start
const AREAS = { core: ['', [[55.4742, 25.2832], [55.4815, 25.2905]]], main: ['Main', [[55.4725, 25.2785], [55.4853, 25.2945]]], arts: ['Fine Arts', [[55.4815, 25.2943], [55.4852, 25.2972]]], medical: ['Medical', [[55.4850, 25.2970], [55.4918, 25.3045]]] };
function rebuild() { App.by = Core.places(App.drafts ? App.drafts(App.list.rows) : App.list.rows, App.shapes); if (App.sel) App.sel = App.by.get(App.sel.key) || null; redraw(); }
function route() {
  const h = decodeURIComponent(location.hash.slice(1)).trim(); if (!h) return;
  if (Date.now() - Browse.popped < 400) return;
  if (window.Rec?.busy) return; if (window.Inside?.busy) return;
  if (h === 'edit') return window.Edit?.open();
  if (h === 'record') return window.Rec?.open();
  if (h === 'demo') { const p = App.by.get('a3'); return Guide.of(p) && Guide.open(p, Guide.rooms('A3-108')[0], 'e1'); }
  const at = h.match(/^(.+):([\w-]+)$/), ap = at && App.by.get(Core.tight(at[1])); if (ap && Guide.of(ap)?.spots[at[2]]) return openPlace(ap, true, Guide.room(ap, at[2]));
  const rm = !App.by.has(Core.tight(h)) && !App.by.has(h) && Guide.rooms(h)[0]; if (rm) return openPlace(rm.p, true, rm);
  const f = h.match(/^from-(.+)$/), p = App.by.get(Core.tight(f ? f[1] : h)) || App.by.get(f ? f[1] : h) || [...App.by.values()].find(x => x.hay.wings.includes(Core.tight(f ? f[1] : h))); if (!p) return;
  if (f) plan(p, null); else openPlace(p);
}
function start() { const h = location.hash; home(); fit(AREAS.core[1]); navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted' && !PREVIEW) locate(false); }).catch(() => {}); if (h) { setHash(h.slice(1)); route(); } }
// the extra ways are a bonus, so the map works without them
async function cuts(get) { try { const d = await get('cuts.json', 'json'), known = new Set(); for (const [k, b] of Guide.all) { const p = App.by.get(k); if (p && !b.d.example && b.of('entrance').length > 1) { App.walk.through(p.ids[0], b); p.ids.forEach(i => known.add(i)); } } App.walk.cuts(d, known); } catch (e) { console.error(e); } }
// the other language, without losing the screen someone is on
$('lang').onclick = () => { Lang.set(!Lang.ar); cancelSearch(); ({ home: () => sheet(Browse.home()), place: () => openPlace(App.sel, false, App.room), trip: () => solve(false), find: Browse.again, explore: Browse.again, guide: Guide.again, tap: () => resume(App.tapped) }[App.mode] || (() => {}))(); redraw(); };
addEventListener('hashchange', route);
(async () => {
  const get = async (f, as) => { const r = await fetch('data/' + f, { cache: 'no-cache' }); if (!r.ok) throw Error(f + ' ' + r.status); return r[as](); };
  try {
    const [csv, sh, walk, base] = await Promise.all([get('places.csv', 'text'), get('shapes.json', 'json'), get('walk.json', 'json'), get('basemap.json', 'json')]);
    App.shapes = Object.fromEntries(sh.shapes.map(s => [s.id, s])); App.list = Core.parseCSV(csv); App.walk = new Core.Walk(walk);
    App.by = Core.places(App.list.rows, App.shapes); drawBase(base); drawLabels(); window.Edit?.ready(); fit(AREAS.main[1]); await Guide.load(); await cuts(get); start(); ready = true;
  } catch (e) { console.error(e); note(T('The map could not load. Check your connection, then reload the page.'), 0); }
})();
if ('serviceWorker' in navigator && isSecureContext && !PREVIEW && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
