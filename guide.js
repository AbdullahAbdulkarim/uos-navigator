'use strict';
// The way inside a building, one card at a time, with the floor drawn on the map. Data comes from data/indoor/.
window.Guide = (() => {
  const all = new Map(), local = new Map(); let G = null;
  const of = p => p && !p.me ? all.get(p.key) : null, put = d => { const b = new Indoor.Building(d); all.set(b.key, b); return b; };
  async function load() {
    const get = async f => { const r = await fetch('data/indoor/' + f, { cache: 'no-cache' }); if (!r.ok) throw Error(f); return r.json(); };
    try { await Promise.all((await get('index.json')).buildings.map(async f => { try { put(await get(f + '.json')); } catch (e) { console.error(e); } })); } catch (e) { console.error(e); }
    if (location.hash === '#demo') try { put(await get('demo.json')); } catch {}
    await window.Inside?.ready();
  }
  // what a search for a room, or for a named spot inside, finds
  function rooms(q) {
    const no = String(q).trim().match(/^(?:room\s*)?([gb]?\d{2,4}[a-z]?)$/i)?.[1];   // a bare number: look in the mapped buildings
    const out = (no ? [...all.values()].filter(b => b.find(no).length || App.sel?.key === b.key).map(b => ({ p: App.by.get(b.key), no: Indoor.clean(no) })).filter(x => x.p) : Indoor.ask(App.by, q)).map(x => { const b = of(x.p), ids = b?.find(x.no) || []; return { ...x, ids, floor: ids.length ? b.spots[ids[0]].floor : Indoor.floorOf(x.no), get title() { return ids.length === 1 && b.spots[ids[0]].kind === 'room' && b.spots[ids[0]].name ? Browse.bare(b.label(ids[0])) : T('Room {x}', { x: x.no }); } }; });
    const n = Core.norm(q); if (n.length > 2) for (const b of all.values()) { const p = App.by.get(b.key); if (p) for (const i in b.spots) { const s = b.spots[i]; if (s.name && !out.some(o => o.p === p && o.ids.includes(i)) && (s.kind === 'room' || s.kind === 'other') && n.split(' ').every(w => (' ' + Core.norm(s.name + ' ' + (s.name_ar || ''))).includes(' ' + w))) out.push(room(p, i)); } }
    return out.slice(0, 12);
  }
  // a spot as a place to go to
  function room(p, i, title) { const b = of(p), s = b.spots[i], no = /^[\w-]+$/.test((s.rooms || '').trim()) && !/^\d+-\d+$/.test(s.rooms.trim()) ? Indoor.clean(s.rooms) : ''; return { p, no, spot: i, ids: [i], floor: s.floor, get title() { return title ? T(title) : s.kind === 'turn' && s.services?.length ? T(Core.SERVICE[s.services[0]]) : Browse.bare(b.label(i)); } }; }
  // the best doors are the ones with the shortest walk outside and inside together. exit is the door to leave by, when the start is inside.
  function outdoor(t, from, to, opt) {
    const a = t.fr?.ids.length ? of(t.from) : null, b = of(t.to), none = { cost: 0, length: 0, ids: [] }; let best = null;
    const outs = a ? a.of('entrance').map(e => [e, [a.spots[e].at], a.route(t.fr.ids, [e], opt)]) : [[null, from, none]], ins = b ? b.of('entrance').map(e => [e, [b.spots[e].at], t.room?.ids.length ? b.route([e], t.room.ids, opt) : none]) : [[null, to, none]];
    for (const [x, f, o] of outs) for (const [y, g, i] of ins) { if (!o || !i) continue; const r = App.walk.route(f, g, opt); if (r && (!best || r.cost + o.cost + i.cost < best.sum)) best = Object.assign(r, { sum: r.cost + o.cost + i.cost, exit: x, out: x && o, entrance: y, inside: y && i }); }
    return best;
  }
  const where = r => { if (!r) return ''; const f = r.floor && Indoor.floorName(r.floor), b = of(r.p), x = r.title; return r.ids.length ? `${x}${T(', ')}${f}` : f ? `${T('{x} should be on {f}, because the number starts with {n}.', { x, f, n: r.no[0] })} ${b ? T('This room is not on the inside map yet.') : T('The inside of this building is not mapped yet.')}` : T('{x}. It is not on the map yet.', { x }); };

  // ---- cards
  function open(p, room, start, trip, out) {
    const b = of(p); if (!b) return; closeResults(); App.tapMap = null;
    const to = room?.ids.length ? room.ids : room?.floor ? ['stairs', 'lift'].flatMap(k => b.of(k)).filter(i => b.spots[i].floor === room.floor) : [];
    G = { p, b, room, to, start, trip, out, i: 0, steps: null }; App.mode = 'guide'; App.trip = null; App.sel = p; App.room = null; App.tapShape = null; if (!to.length) return choose('to'); if (!start) return choose('from'); solve();
  }
  function solve() {
    const opt = { noSteps: !!store.get('uos-nosteps') }, r = G.b.route([].concat(G.start), G.to, opt); G.i = 0;
    if (!r) { G.steps = null; floor(G.b.spots[[].concat(G.start)[0]].floor); sheet(`${head('')}<p>${opt.noSteps ? T('There is no way without stairs on the map. Ask at reception for the lift.') : T('There is no way there on the inside map yet.')}</p><div class="row">${opt.noSteps ? `<button class="main" data-g="steps">${T('Allow stairs')}</button>` : ''}<button data-g="from">${T('Start somewhere else')}</button></div>`); return; }
    G.ids = r.ids; G.steps = G.b.steps(r.ids, G.room?.no || null); for (const s of G.steps) if (s.photo) new Image().src = src(s.photo.src);   // fetched now, in case the signal drops inside
    card();
  }
  const src = f => local.get(f) || 'data/indoor/' + encodeURIComponent(f);
  const head = t => `<div class="top">${badge(G.p)}<div><h2>${esc(G.room?.title || (G.to[0] && Browse.bare(G.b.label(G.to[0]))) || nm(G.p))}</h2>${t ? `<span class="small">${t}</span>` : ''}</div><button class="x" data-g="done" aria-label="${T('Close')}">×</button></div>${G.b.d.example ? `<p class="eg">${T('Example only. These rooms and photos are made up.')}</p>` : ''}`;
  function card() {
    const s = G.steps[G.i], n = G.steps.length;
    sheet(`${head(esc(T('Inside {x}', { x: G.p.code }) + T(', ') + Indoor.onFloor(s.floor)))}
    <div class="prog" role="img" aria-label="${T('Step {a} of {b}', { a: G.i + 1, b: n })}">${G.steps.map((_, i) => `<i${i <= G.i ? ' class="on"' : ''}></i>`).join('')}</div>
    <div class="step"><i aria-hidden="true">${s.icon}</i><div><b>${esc(s.text)}</b>${s.until || s.m ? `<span>${esc([s.until, s.m ? T('about {m}', { m: Core.metres(s.m) }) : ''].filter(Boolean).join(T(', ')).replace(/^./, c => c.toUpperCase()))}</span>` : ''}</div></div>
    ${s.note ? `<p>${esc(s.note)}</p>` : ''}${s.photo ? `<figure><img src="${esc(src(s.photo.src))}" alt="${s.photo.way ? T('What you see in front of you') : T('What this place looks like')}">${s.photo.way && !s.vertical ? `<i aria-hidden="true">${s.icon === '●' ? '' : s.icon}</i>` : ''}</figure>` : ''}
    ${s.end && G.room && !G.room.ids.length ? `<p>${esc(where(G.room))} ${T('Follow the signs from here.')}</p>` : ''}
    <div class="row nav"><button data-g="back"${G.i ? '' : ' disabled'}>${T('Back')}</button><button class="main" data-g="${s.end ? 'done' : 'next'}">${s.end ? G.out ? T('Continue outside') : T('Done') : T('Next step')}</button></div>
    <div class="links"><button class="link" data-g="from">${T('I am lost')}</button>${G.trip ? `<button class="link" data-g="ends">${T('Change start or end')}</button>` : ''}<button class="link" data-g="steps">${store.get('uos-nosteps') ? T('Allow stairs') : T('Avoid stairs')}</button></div>`);
    floor(s.floor, s); const im = $('sheet').querySelector('img'); if (im) { im.onload = () => view(s); im.onerror = () => im.parentNode.remove(); }
  }
  const view = s => { const pts = s.ids.map(i => G.b.spots[i].at); fit(pts.length > 1 ? pts : [pts[0], ...G.b.adj[s.ids[0]].map(i => G.b.spots[i]).filter(x => x.floor === s.floor).map(x => x.at)], 20); };
  // one floor of the building, with the way on it
  function floor(f, s) { App.tapMap = null; redraw(); plan1(G.b, f, { ids: G.steps && G.ids, now: s?.ids }); if (s) view(s); else fit(Object.values(G.b.spots).filter(x => x.floor === f).map(x => x.at), 20); }
  // look: people are looking around, so only places show. tap: the editor, where every spot shows and can be tapped.
  const FIX = ['entrance', 'stairs', 'lift'], spotIcon = x => x.services?.length ? x.services[0].split('-')[0] : FIX.includes(x.kind) ? x.kind : '', goal = x => !x.closed && (x.kind !== 'turn' || x.services?.length || x.short);
  const spotText = (x, edit) => (x.short && Lang.ar && x.short_ar) || x.short || (spotIcon(x) ? '' : x.rooms && (x.kind !== 'turn' || edit) ? x.rooms.split(/[,;]/)[0].trim() + (/[,;]/.test(x.rooms) ? '…' : '') : x.kind === 'turn' && !edit ? '' : Lang.ar && x.name_ar || x.name) || '';
  let again = null;
  function plan1(b, f, o = {}) {
    const { ids, now, tap, sel, many, here } = o; again = [b, f, o]; routeLayer.clearLayers();
    const st0 = { interactive: false, lineCap: 'round', lineJoin: 'round' }, on = i => b.spots[i]?.floor === f, ll = i => inv(b.spots[i].at), put = (i, cls, z) => L.marker(ll(i), { icon: icon(cls), interactive: false, keyboard: false, zIndexOffset: z }).addTo(routeLayer);
    for (const w of [18, 14]) for (const [x, y] of b.d.links) if (on(x) && on(y)) L.polyline([ll(x), ll(y)], { ...st0, color: css(w === 18 ? 'bldline' : 'hall'), weight: w }).addTo(routeLayer);
    const legs = (l, st) => l?.forEach((i, k) => { if (k && on(i) && on(l[k - 1])) L.polyline([ll(l[k - 1]), ll(i)], { ...st0, ...st }).addTo(routeLayer); });
    legs(ids, { color: css('route'), weight: 4, opacity: 0.6, dashArray: '2 8' }); legs(now, { color: css('route'), weight: 7 });
    const hot = i => i === sel || many?.includes(i), end = i => now && (now[0] === i || now.at(-1) === i), last = ids?.at(-1), used = [], rank = i => hot(i) || end(i) || i === last ? 0 : spotIcon(b.spots[i]) ? 1 : 2;
    const dots = tap || ids || map.getZoom() > 18.9;   // far out, only the labels that fit
    for (const i of Object.keys(b.spots).filter(on).sort((p, q) => rank(p) - rank(q))) {
      const x = b.spots[i]; if (!tap && !goal(x) && !x.closed && i !== last) continue; let t = spotText(x, tap), k = spotIcon(x); if (ids && !ids.includes(i) && !k) t = '';
      const pt = map.latLngToContainerPoint(ll(i)), w = (k ? 13 : 0) + (t ? 4 * t.length + 5 : 0), h = k ? 14 : 12;   // a label that would cover another shrinks to a dot
      if (rank(i) && used.some(u => Math.abs(u.x - pt.x) < u.w + w && Math.abs(u.y - pt.y) < u.h + h)) t = k = ''; if (t || k) used.push({ x: pt.x, y: pt.y, w, h }); else if (!dots) continue;
      const m = L.marker(ll(i), { icon: icon('spot' + (t || k ? '' : ' bare') + (k ? ' has' : '') + (x.closed ? ' shut' : '') + (hot(i) ? ' on' : '') + (end(i) ? ' high' : ''), `<b>${k ? ic(k) : ''}${esc(t)}</b>`), interactive: !!tap, keyboard: false, zIndexOffset: hot(i) ? 600 : t || k ? 300 : 0 }).addTo(routeLayer); if (tap) m.on('click', () => tap(i));
    }
    if (here && on(here)) put(here, 'me', 800); if (now) { put(now[0], 'me', 800); if (now.length > 1) put(now.at(-1), 'end', 700); }
  }
  map.on('zoomend', () => { if ((App.mode === 'guide' || App.mode === 'inside') && again) plan1(...again); });
  // the place closest to a tap, within a finger's width
  function nearest(b, f, ll, any) { const p = map.latLngToContainerPoint(ll); let best = null, d = 34; for (const i in b.spots) { const x = b.spots[i]; if (x.floor !== f || !(goal(x) || any)) continue; const k = p.distanceTo(map.latLngToContainerPoint(inv(x.at))); if (k < d) { d = k; best = i; } } return best; }
  // ---- where are you, where to
  function choose(what) {
    G.what = what; G.steps = null; const b = G.b, to = what === 'to', start = b.floors.includes('G') ? 'G' : b.floors[0], kind = i => b.spots[i].kind, l = Object.keys(b.spots).filter(i => goal(b.spots[i]) || (!to && !b.spots[i].closed && b.spots[i].name));
    const btn = i => `<button data-g="spot" data-id="${esc(i)}">${esc(Browse.bare(b.label(i)))}${b.floors.length > 1 ? `${T(', ')}${esc(Indoor.floorName(b.spots[i].floor))}` : ''}</button>`, ins = l.filter(i => kind(i) === 'entrance'), rest = l.filter(i => kind(i) !== 'entrance' && !(b.spots[i].rooms && !b.spots[i].name));
    sheet(`${head(esc(T('Inside {x}', { x: G.p.code })))}<p><b>${to ? T('Where do you want to go?') : T('Where are you now?')}</b> ${to ? T('Tap the plan, or type a room number.') : T('Tap the plan, or type a room number you can see.')}</p>
    <form id="gf" class="inl"><input type="text" name="no" autocomplete="off" placeholder="${T('Room, such as 084')}" aria-label="${T('Room number')}"><button class="main" type="submit">${T('OK')}</button></form>
    ${!to && ins.length ? `<h3>${T('Or pick an entrance')}</h3><div class="pick">${ins.map(btn).join('')}</div>` : ''}<details><summary>${T('Other places')}</summary><div class="pick">${rest.map(btn).join('')}</div></details>`);
    redraw(); plan1(b, start, { look: true, many: to ? null : G.to }); fit(Object.values(b.spots).filter(x => x.floor === start).map(x => x.at), 20);
    App.tapMap = ll => { const i = nearest(b, start, ll, !to); if (i) chosen([i], ''); else note(T('Tap closer to a corridor or a room.')); };
    $('gf').onsubmit = e => { e.preventDefault(); const no = e.target.no.value.replace(new RegExp('^' + G.p.code + '[\\s-]+', 'i'), ''), ids = b.find(no); if (!ids.length) return note(T('Room {x} is not on the inside map yet. Pick something near it.', { x: Indoor.clean(no) })); chosen(ids, Indoor.clean(no)); };
  }
  function chosen(ids, no) { App.tapMap = null; if (G.what === 'to') { G.to = ids; G.room = no ? { p: G.p, no, ids, floor: G.b.spots[ids[0]].floor, get title() { return T('Room {x}', { x: no }); } } : room(G.p, ids[0]); if (!G.start) return choose('from'); } else G.start = ids; solve(); }
  // back outside: to the walk that led here, or to the building
  function leave() { const { p, room: r, trip } = G; G = null; trip ? resume(trip) : openPlace(p, true, r); }
  function again1() { if (G.steps) { G.steps = G.b.steps(G.ids, G.room?.no || null); card(); } else if (G.what) choose(G.what); else solve(); }
  const act = {
    next() { G.i = Math.min(G.i + 1, G.steps.length - 1); card(); }, back() { G.i = Math.max(0, G.i - 1); card(); },
    from: () => choose('from'), spot: b => chosen([b.dataset.id], ''), steps() { store.set('uos-nosteps', store.get('uos-nosteps') ? null : true); solve(); },
    ends: () => leave(),
    done() { if (G.out && G.steps?.[G.i].end) { G.trip.outDone = true; return leave(); } const p = G.p, at = G.steps?.[G.i].end ? G.ids.at(-1) : null; G = null; Browse.explore(p, at ? { here: at } : {}); },
  };
  $('sheet').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b && !b.disabled) act[b.dataset.g](b); });
  return { load, all, local, put, of, room, rooms, outdoor, where, open, leave, again: again1, plan1, nearest, src };
})();
