'use strict';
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
  const on = new Set(App.sel?.ids || []), info = new Map(App.list.rows.map(r => [r.id, r])), edit = App.mode === 'edit', inn = ['guide', 'inside', 'explore'].includes(App.mode);
  layers.blds.eachLayer(p => {
    const r = info.get(p.sid), named = r && (r.code || r.name) && r.status !== 'gone', chk = edit && r?.status === 'check';
    p.setStyle({ fillColor: on.has(p.sid) ? inn ? C.panel : C.acc : named ? C.bld : C.plain, color: on.has(p.sid) ? C.acc : chk ? C.warn : named ? C.bldline : C.plainline, weight: chk || on.has(p.sid) ? 2.5 : 1, fillOpacity: r?.status === 'gone' ? 0.15 : 1, dashArray: chk ? '5 4' : null });
  });
  if (App.trip?.route) drawRoute(C);
}
function drawLabels() {
  labels.clearLayers(); const isSel = p => !!App.sel?.ids && p.ids.some(i => App.sel.ids.includes(i)), z = map.getZoom(), box = map.getBounds().pad(0.1); if (z < 15.25) return;
  const used = [];
  const order = [...App.by.values()].sort((a, b) => isSel(b) - isSel(a) || rank(a) - rank(b));
  for (const p of order) {
    if (isSel(p) && ['guide', 'inside', 'explore'].includes(App.mode)) continue;
    const small = p.kind === 'parking' || p.kind === 'gate'; if (small && z < 16.5 && !isSel(p)) continue;
    p.ats.forEach((at, i) => {
      if (i && z < 17) return; const ll = inv(at); if (!box.contains(ll)) return;
      const full = z >= 17.75 && p.name && !small || !p.code, pt = map.latLngToContainerPoint(ll), w = full ? 66 : 8 + 4.5 * (p.code || '').length, h = full ? 26 : 9;
      if (!isSel(p) && used.some(u => Math.abs(u.x - pt.x) < u.w + w && Math.abs(u.y - pt.y) < u.h + h)) return;
      used.push({ x: pt.x, y: pt.y, w, h });
      const m = L.marker(ll, { icon: icon('lab' + (small ? ' p' : ''), `<b${isSel(p) && App.shapes[p.ids[i]]?.rings ? ' style="color:var(--accink);text-shadow:none"' : ''}>${esc(p.code || '')}${full ? `<small>${esc(p.title)}</small>` : ''}</b>`), interactive: false, keyboard: false }); labels.addLayer(m);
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
function fit(pts, maxZoom = 18.25) { const s = $('sheet').getBoundingClientRect(), wide = innerWidth >= 760; map.fitBounds(L.latLngBounds(pts.map(inv)), { paddingTopLeft: wide ? [450, 40] : [30, ['record', 'inside'].includes(App.mode) ? 40 : ['trip', 'guide'].includes(App.mode) ? 84 : 144], paddingBottomRight: wide ? [40, 40] : [60, Math.min(s.height, innerHeight * 0.6) + 24], maxZoom, animate: !map._animatingZoom && ready && !calm }); }
const sheet = h => { for (const m of ['home', 'place', 'find', 'explore', 'trip', 'record', 'guide', 'inside']) document.body.classList.toggle(m, App.mode === m); document.body.classList.remove('peek'); $('sheet').innerHTML = h; $('sheet').scrollTop = 0; Browse.sync(); };
const badge = p => `<span class="code${p.code ? p.code.length > 5 ? ' long' : '' : ' blank'}">${esc(p.kind === 'gate' ? 'Gate' : p.code || '–')}</span>`;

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
  const g = `https://www.google.com/maps/dir/?api=1&destination=${p.goals[0][1]},${p.goals[0][0]}`, b = Guide.of(p), sv = [...new Set([...(b ? Object.values(b.spots).flatMap(s => s.closed ? [] : s.services || []) : []), ...p.services])];
  sheet(`<div class="top">${badge(p)}<div>${room ? `<h2>${esc(room.title)}</h2><span>${esc(p.title)}${room.floor ? ', ' + esc(Indoor.onFloor(room.floor)) : ''}</span>` : `<h2>${esc(p.title)}</h2>${p.ar ? `<div class="ar" lang="ar" dir="auto">${esc(p.ar)}</div>` : ''}`}</div><button class="x" data-a="home" aria-label="Close">×</button></div>
  ${room ? room.ids.length ? '' : `<p>${esc(Guide.where(room))}</p>` : p.units.length ? `<p>${p.units.map(esc).join('<br>')}</p>` : ''}
  <p class="small">${esc(Core.CAMPUS[p.campus])}${App.me ? `, ${Core.metres(Core.dist(App.me.at, p.at))} from you` : ''}${p.old && !room ? `. Old code ${esc(p.old)}` : ''}</p>
  ${p.check ? '<p class="small warn">This code or name has not been confirmed yet.</p>' : ''}
  <div class="row"><button class="main" data-a="go">Directions</button>${b ? `<button data-a="inside">${room?.ids.length ? 'I am already inside' : 'Look inside'}</button>` : ''}${p.inside ? `<a class="btn" href="${esc(p.inside)}" target="_blank" rel="noopener">360° tour</a>` : ''}</div>
  ${!room && sv.length ? `<div class="has">${sv.map(v => `<span>${ic(v.split('-')[0])}${esc(Core.SERVICE[v])}</span>`).join('')}</div>` : ''}
  <div class="links"><button class="link" data-a="from">Start from here</button><button class="link" data-a="share">Copy link</button><a class="link" href="${esc(g)}" target="_blank" rel="noopener">Drive with Google Maps</a></div>
  ${store.get('uos-editor') ? '<div class="links ed"><button class="link" data-a="edit">Edit this building</button><button class="link" data-a="editinside">Edit the inside</button><button class="link" data-a="record">Record a walk</button></div>' : ''}`);
  if (move) fit(p.ats.length > 1 ? p.ats : [p.at]); redraw();
}
const ME = { me: true, title: 'My location' };
function plan(from, to, room = null) { App.mode = 'trip'; App.tapMap = null; App.tapShape = null; App.trip = { from, to, room: room && room.p === to ? room : null, noSteps: !!store.get('uos-nosteps'), route: null }; App.sel = to && !to.me ? to : null; closeResults(); if (from?.me || to?.me) locate(false); solve(true); }
function solve(move) {
  const t = App.trip; if (!t) return; t.route = null; t.msg = ''; t.arrived = false; routeLayer.clearLayers();
  const ends = [t.from, t.to].map(x => !x ? null : x.me ? App.me && [App.me.at] : x.goals);
  if (!t.from || !t.to) t.msg = '';
  else if (!ends[0] || !ends[1]) t.msg = App.locErr || 'Finding your location…';
  else if (t.from === t.to) t.msg = 'Start and end are the same place.';
  else {
    const far = (t.from.me || t.to.me) && App.walk.snap(App.me.at, 1)[0].d > 250;
    if (far) { t.far = true; t.msg = 'You are not on campus yet, so there is no walking route from where you are. Use Google Maps to get here, or pick a start building.'; }
    else { t.far = false; t.route = Guide.outdoor(t, ends[0], { noSteps: t.noSteps }) || App.walk.route(ends[0], ends[1], { noSteps: t.noSteps }); if (!t.route) t.msg = 'No walking route found.'; }
  }
  tripSheet(); redraw(); if (t.route && move) fit(t.route.line);
}
function tripSheet() {
  const t = App.trip, r = t.route, open = $('sheet').querySelector('details')?.open, nm = x => x ? esc(x.me ? x.title : (x.code && x.kind !== 'gate' ? x.code + ', ' : '') + x.title) : 'Choose a place';
  const left = r ? t.left ?? r.length : 0, dest = t.to && !t.to.me ? t.to : null;
  sheet(`<div class="ends"><span class="small">From</span><button data-a="pickfrom">${nm(t.from)}</button><button class="swap" data-a="swap" aria-label="Swap start and end">⇅</button><span class="small">To</span><button data-a="pickto">${nm(t.to)}</button></div>
  ${t.msg ? `<p>${esc(t.msg)}</p>` : ''}${t.far && dest ? `<div class="row"><a class="btn main" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${dest.goals[0][1]},${dest.goals[0][0]}">Open Google Maps</a></div>` : ''}
  ${r ? `<p class="big">${t.arrived ? r.entrance ? 'You are at ' + esc(Guide.of(dest).label(r.entrance)) : 'You have arrived' : `<b id="mins">${Core.minutes(left)} min</b><span id="dist">${Core.metres(left)} walk</span>`}</p>
  ${r.entrance ? `<ol class="stages"><li class="${t.arrived ? 'done' : 'on'}"><b>Outside</b> Walk to ${esc(dest.code)}, ${esc(Guide.of(dest).label(r.entrance))}</li><li${t.arrived ? ' class="on"' : ''}><b>Inside</b> ${t.room ? t.room.ids.length ? `${esc(t.room.title)}, ${esc(Indoor.onFloor(t.room.floor))}` : esc(Guide.where(t.room)) : 'Find rooms, toilets and more'}</li></ol><div class="row"><button data-a="goin"${t.arrived ? ' class="main"' : ''}>${t.arrived ? 'Continue inside' : t.room ? 'Show the way inside' : 'Look inside'}</button></div>` : t.room ? `<p>${esc(Guide.where(t.room))}</p>` : ''}
  <p class="small">${[r.steps && 'Has stairs.', r.corridor && 'Uses a covered corridor that may be closed after hours.', dest && !dest.doorKnown && !r.entrance && 'The door is not marked yet, so this ends at the nearest side.'].filter(Boolean).join(' ')}</p>
  <details${open ? ' open' : ''}><summary>Turn by turn</summary><ol class="turns">${Core.turns(r, App.by, dest).map(s => `<li><i aria-hidden="true">${s.icon}</i><span>${esc(s.text)}</span><span>${s.m ? Core.metres(s.m) : ''}</span></li>`).join('')}</ol></details>` : ''}
  <div class="foot"><label class="tick"><input type="checkbox" id="nosteps"${t.noSteps ? ' checked' : ''}> Avoid stairs</label><button data-a="home">${r ? 'End' : 'Close'}</button></div>`);
  const n = $('nosteps'); if (n) n.onchange = () => { t.noSteps = n.checked; store.set('uos-nosteps', n.checked || null); solve(true); };
}
function drawRoute(C) {
  routeLayer.clearLayers(); const l = App.trip.route.line.map(inv), o = { interactive: false, lineCap: 'round', lineJoin: 'round' };
  L.polyline(l, { ...o, color: C.panel, weight: 10 }).addTo(routeLayer); L.polyline(l, { ...o, color: C.route, weight: 6 }).addTo(routeLayer);
  if (!App.trip.from.me) L.marker(l[0], { icon: icon('end'), interactive: false, keyboard: false }).addTo(routeLayer);
  if (!App.trip.to.me) L.marker(l.at(-1), { icon: icon('end'), interactive: false, keyboard: false }).addTo(routeLayer);
}

// ---- location
const PREVIEW = /claude/.test(location.hostname + document.referrer) || location.origin === 'null';
let watch = null, follow = false, lastSolve = 0;
function locate(center) {
  if (center) { follow = true; $('loc').setAttribute('aria-pressed', 'true'); if (App.me) map.setView(inv(App.me.at), Math.max(map.getZoom(), 17.5)); }
  if (watch != null) return;
  if (PREVIEW) return locFail('Location does not work in this private preview. It will on the public address. Pick a start building for now.');
  if (!navigator.geolocation || !isSecureContext) return locFail('This page cannot read your location here. Pick a start building instead.');
  App.locErr = ''; let first = !!center;
  watch = navigator.geolocation.watchPosition(p => {
    const c = p.coords; App.lastFix = p; App.onFix?.(p); App.me = { at: [c.longitude, c.latitude], acc: c.accuracy }; App.locErr = '';
    meLayer.clearLayers();
    L.circle(inv(App.me.at), { radius: c.accuracy, interactive: false, stroke: false, fillColor: css('route'), fillOpacity: 0.14 }).addTo(meLayer);
    L.marker(inv(App.me.at), { icon: icon('me'), interactive: false, keyboard: false, zIndexOffset: 900 }).addTo(meLayer);
    const away = App.walk && App.walk.snap(App.me.at, 1)[0].d > 250;
    if (away) { if (first) note('You are outside the campus, so the map stays here.'); follow = false; $('loc').setAttribute('aria-pressed', 'false'); }
    else if (follow) first ? map.setView(inv(App.me.at), Math.max(map.getZoom(), 17.5)) : map.panTo(inv(App.me.at));
    first = false; moved();
  }, e => { if (e.code === 1) { navigator.geolocation.clearWatch(watch); watch = null; } if (!App.me || e.code === 1) locFail(e.code === 1 ? 'Location is switched off for this page. Allow it in your browser settings, or pick a start building.' : 'Your phone has not found its location yet. Try outdoors, or pick a start building.'); },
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
  if (a.left < 12 && !t.arrived) { t.arrived = true; tripSheet(); } else if (!t.arrived && $('mins')) { $('mins').textContent = Core.minutes(a.left) + ' min'; $('dist').textContent = Core.metres(a.left) + ' left'; }
}
$('loc').onclick = () => locate(true);
map.on('dragstart', () => { follow = false; $('loc').setAttribute('aria-pressed', 'false'); });

// ---- search
const item = p => `<li><button data-k="${esc(p.key)}">${badge(p)}<span><b>${esc(p.title)}</b><small>${esc([p.units.slice(0, 2).join(', '), Core.CAMPUS[p.campus]].filter(Boolean).join('. '))}</small></span><small>${App.me ? Core.metres(Core.dist(App.me.at, p.at)) : ''}</small></button></li>`;
function results() {
  setTimeout(Browse.sync);
  const q = $('q').value; $('clear').hidden = false; $('results').hidden = false;
  let h = App.mode === 'pick' ? '<li><button data-k="me"><span class="code">◎</span><span><b>My location</b><small>Uses your phone’s GPS</small></span></button></li>' : '';
  const sv = App.mode !== 'edit' && App.mode !== 'pick' && Core.service(q); if (sv) h += `<li><button data-s="${sv}"><i class="pic1">${ic(sv)}</i><span><b>${esc(Core.SERVICES[sv].name)}</b><small>See all on the map</small></span></button></li>`;
  App.found = q.trim() && App.mode !== 'edit' && !(App.mode === 'pick' && App.pickEnd === 'from') ? Guide.rooms(q) : [];
  h += App.found.map((x, i) => `<li><button data-k="${esc(x.p.key)}" data-room="${i}">${badge(x.p)}<span><b>${esc(x.title)}</b><small>${esc([x.floor && Browse.bare(Indoor.floorName(x.floor)), x.p.title].filter(Boolean).join(', '))}</small></span><small></small></button></li>`).join('');
  if (q.trim()) { const f = Core.search(App.by, q, App.me?.at).slice(0, 60); h += f.map(item).join('') || App.found.length || sv ? f.map(item).join('') : `<li class="none">Nothing matches “${esc(q)}”. Try a building code such as C9, a room such as C9-105, or part of a name.</li>`; }
  else { const rec = (store.get('uos-recent') || []).map(k => App.by.get(k)).filter(Boolean); h += (rec.length ? rec : ['b1', 'a7', 'c7', 'a4', 'c4', 'e5', 'e11'].map(k => App.by.get(k)).filter(Boolean)).map(item).join(''); }
  $('results').innerHTML = h;
}
function closeResults() { document.body.classList.remove('picking'); $('results').hidden = true; $('clear').hidden = true; $('q').value = '';  $('q').blur(); }
$('q').onfocus = $('q').oninput = results;
$('q').onkeydown = e => { if (e.key === 'Enter') { const b = $('results').querySelector('button:not([data-k=me])'); if (b && $('q').value.trim()) b.click(); } if (e.key === 'Escape') cancelSearch(); };
function cancelSearch() { closeResults(); if (App.mode === 'pick') { App.mode = 'trip'; tripSheet(); } }
$('clear').onclick = () => { if ($('q').value) { $('q').value = ''; $('q').focus(); results(); } else cancelSearch(); };
$('results').onclick = e => {
  const b = e.target.closest('button'); if (b?.dataset.s) return Browse.find(b.dataset.s); const k = b?.dataset.k, room = App.found?.[b?.dataset.room] || null; if (!k) return; const p = k === 'me' ? ME : App.by.get(k); if (!p) return;
  if (!p.me) store.set('uos-recent', [k, ...(store.get('uos-recent') || []).filter(x => x !== k)].slice(0, 6));
  if (App.mode === 'pick') pickEnd(p, room); else if (App.mode === 'edit') { closeResults(); App.tapShape(p.ids[0], true); } else openPlace(p, true, room);
};
function pick(end) { document.body.classList.remove('trip'); document.body.classList.add('picking'); App.mode = 'pick'; App.pickEnd = end; $('q').value = ''; $('q').placeholder = end === 'from' ? 'Where do you start?' : 'Where are you going?'; $('q').focus(); results(); }
function pickEnd(p, room) { const t = App.trip; closeResults(); plan(App.pickEnd === 'from' ? p : t.from, App.pickEnd === 'to' ? p : t.to, App.pickEnd === 'to' ? room : t.room); }

const acts = {
  record() { Rec.open(App.sel.code || App.sel.title); },
  edit() { const id = App.sel.ids[0]; Edit.open(); App.tapShape(id); },
  home, go: () => plan(ME, App.sel, App.room), from: () => plan(App.sel, null), pickfrom: () => pick('from'), pickto: () => pick('to'), swap: () => plan(App.trip.to, App.trip.from),
  inside: () => App.room?.ids.length ? Guide.open(App.sel, App.room) : Browse.explore(App.sel), goin: () => { const t = App.trip; t.room?.ids.length || t.room?.floor ? Guide.open(t.to, t.room, t.route.entrance, t) : Browse.explore(t.to, { here: t.route.entrance }); }, editinside: () => Inside.open(App.sel),
  async share() { const u = location.href.split('#')[0] + '#' + App.sel.key + (App.room?.no ? '-' + App.room.no : App.room?.spot ? ':' + App.room.spot : ''); try { await navigator.clipboard.writeText(u); note('Link copied. It opens the map on ' + (App.sel.code || App.sel.title) + '.'); } catch { note(u, 15000); } },
};
$('sheet').addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a && acts[a]) acts[a](e); });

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
  if (f) { openPlace(p); plan(p, null); } else openPlace(p);
}
function start() { const h = location.hash; home(); fit(AREAS.core[1]); navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted' && !PREVIEW) locate(false); }).catch(() => {}); if (h) { setHash(h.slice(1)); route(); } }
addEventListener('hashchange', route);
(async () => {
  const get = async (f, as) => { const r = await fetch('data/' + f, { cache: 'no-cache' }); if (!r.ok) throw Error(f + ' ' + r.status); return r[as](); };
  try {
    const [csv, sh, walk, base] = await Promise.all([get('places.csv', 'text'), get('shapes.json', 'json'), get('walk.json', 'json'), get('basemap.json', 'json')]);
    App.shapes = Object.fromEntries(sh.shapes.map(s => [s.id, s])); App.list = Core.parseCSV(csv); App.walk = new Core.Walk(walk);
    App.by = Core.places(App.list.rows, App.shapes); drawBase(base); drawLabels(); window.Edit?.ready(); fit(AREAS.main[1]); await Guide.load(); start(); ready = true;
  } catch (e) { console.error(e); note('The map could not load. Check your connection, then reload the page.', 0); }
})();
if ('serviceWorker' in navigator && isSecureContext && !PREVIEW && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
