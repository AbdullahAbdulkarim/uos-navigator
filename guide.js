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
    const out = Indoor.ask(App.by, q).map(x => { const b = of(x.p), ids = b?.find(x.no) || []; return { ...x, ids, floor: ids.length ? b.spots[ids[0]].floor : Indoor.floorOf(x.no), title: 'Room ' + x.no }; });
    const n = Core.norm(q); if (n.length > 2) for (const b of all.values()) { const p = App.by.get(b.key); if (p) for (const i in b.spots) { const s = b.spots[i]; if (s.name && (s.kind === 'room' || s.kind === 'other') && n.split(' ').every(w => (' ' + Core.norm(s.name)).includes(' ' + w))) out.push({ p, no: '', spot: i, ids: [i], floor: s.floor, title: s.name }); } }
    return out.slice(0, 12);
  }
  // the best entrance is the one with the shortest walk outside and inside together
  function outdoor(t, from, opt) {
    const b = of(t.to); if (!b) return null; let best = null;
    for (const e of b.of('entrance')) {
      const inn = t.room?.ids.length ? b.route([e], t.room.ids, opt) : { cost: 0, length: 0, ids: [e] }; if (!inn) continue;
      const r = App.walk.route(from, [b.spots[e].at], opt); if (r && (!best || r.length + inn.cost < best.sum)) best = Object.assign(r, { sum: r.length + inn.cost, entrance: e, inside: inn });
    }
    return best;
  }
  const where = r => { if (!r) return ''; const f = r.floor && Indoor.floorName(r.floor), b = of(r.p); return r.ids.length ? `${r.title}, ${f}` : f ? `${r.title} should be on ${f}, because the number starts with ${r.no[0]}. ${b ? 'This room is not in the guide yet.' : 'There is no guide to the inside of this building yet.'}` : `${r.title}. There is no guide to it yet.`; };

  // ---- cards
  function open(p, room, start) {
    const b = of(p); if (!b) return; closeResults(); App.tapMap = null;
    const to = room?.ids.length ? room.ids : room?.floor ? ['stairs', 'lift'].flatMap(k => b.of(k)).filter(i => b.spots[i].floor === room.floor) : [];
    G = { p, b, room, to, start, i: 0, steps: null }; App.mode = 'guide'; App.trip = null; App.sel = p; App.tapShape = () => {}; document.body.classList.remove('trip'); if (!to.length) return choose('to'); if (!start) return choose('from'); solve();
  }
  function solve() {
    const opt = { noSteps: !!store.get('uos-nosteps') }, r = G.b.route([].concat(G.start), G.to, opt); G.i = 0;
    if (!r) { G.steps = null; floor(G.b.spots[[].concat(G.start)[0]].floor); sheet(`${head('')}<p>${opt.noSteps ? 'There is no way without stairs in the guide. Ask at reception for the lift.' : 'The guide has no open way from there.'}</p><div class="row">${opt.noSteps ? '<button class="main" data-g="steps">Allow stairs</button>' : ''}<button data-g="from">Start somewhere else</button></div>`); return; }
    G.ids = r.ids; G.steps = G.b.steps(r.ids, G.room?.no || null); for (const s of G.steps) if (s.photo) new Image().src = src(s.photo.src);   // fetched now, in case the signal drops inside
    card();
  }
  const src = f => local.get(f) || 'data/indoor/' + encodeURIComponent(f);
  const head = t => `<div class="top">${badge(G.p)}<div><h2>${esc(G.room?.title || (G.to[0] && G.b.spots[G.to[0]].name) || G.p.title)}</h2>${t ? `<span class="small">${t}</span>` : ''}</div><button class="x" data-g="close" aria-label="Close">×</button></div>${G.b.d.example ? '<p class="eg">Example only. These rooms and photos are made up.</p>' : ''}`;
  function card() {
    const s = G.steps[G.i], n = G.steps.length;
    sheet(`${head(`Step ${G.i + 1} of ${n}, ${esc(Indoor.floorName(s.floor))}`)}
    <div class="step"><i aria-hidden="true">${s.icon}</i><div><b>${esc(s.text)}</b>${s.until || s.m ? `<span>${esc([s.until, s.m ? 'about ' + Core.metres(s.m) : ''].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()))}</span>` : ''}</div></div>
    ${s.note ? `<p>${esc(s.note)}</p>` : ''}${s.photo ? `<figure><img src="${esc(src(s.photo.src))}" alt="${s.photo.way ? 'What you see in front of you' : 'What this place looks like'}">${s.photo.way && !s.vertical ? `<i aria-hidden="true">${s.icon === '●' ? '' : s.icon}</i>` : ''}</figure>` : ''}
    ${s.end && G.room && !G.room.ids.length ? `<p>${esc(where(G.room))} Follow the signs from here.</p>` : ''}
    <div class="row nav"><button data-g="back"${G.i ? '' : ' disabled'}>Back</button><button class="main" data-g="${s.end ? 'close' : 'next'}">${s.end ? 'Done' : 'Next'}</button></div>
    <div class="links"><button class="link" data-g="from">I am somewhere else</button><button class="link" data-g="steps">${store.get('uos-nosteps') ? 'Allow stairs' : 'Avoid stairs'}</button></div>`);
    floor(s.floor, s); const im = $('sheet').querySelector('img'); if (im) { im.onload = () => view(s); im.onerror = () => im.parentNode.remove(); }
  }
  const view = s => { const pts = s.ids.map(i => G.b.spots[i].at); fit(pts.length > 1 ? pts : [pts[0], ...G.b.adj[s.ids[0]].map(i => G.b.spots[i]).filter(x => x.floor === s.floor).map(x => x.at)], 20); };
  // one floor of the building, with the way on it
  function floor(f, s) { redraw(); plan1(G.b, f, { ids: G.steps && G.ids, now: s?.ids }); if (s) view(s); else fit(Object.values(G.b.spots).filter(x => x.floor === f).map(x => x.at), 20); }
  function plan1(b, f, { ids, now, tap, sel } = {}) {
    routeLayer.clearLayers(); const o = { interactive: false, lineCap: 'round', lineJoin: 'round' }, on = i => b.spots[i].floor === f, ll = i => inv(b.spots[i].at);
    for (const [x, y] of b.d.links) if (on(x) && on(y)) L.polyline([ll(x), ll(y)], { ...o, color: css('path'), weight: 13, opacity: 0.75 }).addTo(routeLayer);
    const legs = (l, st) => l?.forEach((i, k) => { if (k && on(i) && on(l[k - 1])) L.polyline([ll(l[k - 1]), ll(i)], { ...o, ...st }).addTo(routeLayer); });
    legs(ids, { color: css('route'), weight: 4, opacity: 0.55, dashArray: '2 8' }); legs(now, { color: css('route'), weight: 7 });
    for (const i in b.spots) if (on(i)) {
      const x = b.spots[i], full = { entrance: 'In', stairs: 'Stairs', lift: 'Lift' }[x.kind] || (tap && x.name) || (x.kind !== 'turn' || tap ? x.rooms ? x.rooms.split(/[,;]/)[0].trim() + (/[,;]/.test(x.rooms) ? '…' : '') : x.name : '') || '', t = tap || !ids || ids.includes(i) ? full : '', m = L.marker(ll(i), { icon: icon('spot' + (t ? '' : ' bare') + (x.closed ? ' shut' : '') + (i === sel ? ' on' : '') + (now && (now[0] === i || now.at(-1) === i) ? ' high' : ''), `<b>${esc(t)}</b>`), interactive: !!tap, keyboard: false }).addTo(routeLayer); if (tap) m.on('click', () => tap(i));
    }
    if (now) { L.marker(ll(now[0]), { icon: icon('me'), interactive: false, keyboard: false, zIndexOffset: 800 }).addTo(routeLayer); if (now.length > 1) L.marker(ll(now.at(-1)), { icon: icon('end'), interactive: false, keyboard: false, zIndexOffset: 700 }).addTo(routeLayer); }
  }
  // ---- where are you, where to
  function choose(what) {
    G.what = what; const b = G.b, to = what === 'to', l = Object.keys(b.spots).filter(i => { const s = b.spots[i]; return !s.closed && (s.name || s.rooms || ['entrance', 'stairs', 'lift'].includes(s.kind)) && !(to && s.kind === 'entrance' && !s.name); });
    const nm = i => b.label(i).replace(/^(the )?./, m => m.replace('the ', '').toUpperCase()); G.steps = null; floor('G');
    sheet(`${head(to ? 'Where do you want to go?' : 'Where are you now?')}
    <form id="gf"><label>${to ? 'Room number' : 'A room number you can see'}<input type="text" name="no" inputmode="text" autocomplete="off" placeholder="Such as 105"></label></form>
    ${b.floors.map(f => [f, l.filter(i => b.spots[i].floor === f)]).filter(x => x[1].length).map(([f, x]) => `<h3>${esc(Indoor.floorName(f).replace(/^(the )?./, m => m.replace('the ', '').toUpperCase()))}</h3><div class="pick">${x.sort((p, q) => (b.spots[q].kind === 'entrance') - (b.spots[p].kind === 'entrance')).map(i => `<button data-g="spot" data-id="${esc(i)}">${esc(nm(i))}</button>`).join('')}</div>`).join('')}`);
    $('gf').onsubmit = e => { e.preventDefault(); const no = e.target.no.value.replace(new RegExp('^' + G.p.code + '[\\s-]+', 'i'), ''), ids = b.find(no); if (!ids.length) return note(`Room ${Indoor.clean(no)} is not in the guide yet. Pick something near it from the list.`); chosen(ids, Indoor.clean(no)); };
  }
  function chosen(ids, no) { if (G.what === 'to') { G.to = ids; G.room = no ? { p: G.p, no, ids, floor: G.b.spots[ids[0]].floor, title: 'Room ' + no } : { p: G.p, no: '', ids, floor: G.b.spots[ids[0]].floor, title: G.b.label(ids[0]).replace(/^(the )?./, m => m.replace('the ', '').toUpperCase()) }; if (!G.start) return choose('from'); } else G.start = ids; solve(); }
  const act = {
    next() { G.i = Math.min(G.i + 1, G.steps.length - 1); card(); }, back() { G.i = Math.max(0, G.i - 1); card(); },
    from: () => choose('from'), spot: b => chosen([b.dataset.id], ''), steps() { store.set('uos-nosteps', store.get('uos-nosteps') ? null : true); solve(); },
    close() { const p = G.p, r = G.room; G = null; App.tapShape = null; openPlace(p, true, r); },
  };
  $('sheet').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b && !b.disabled) act[b.dataset.g](b); });
  return { load, all, local, put, of, rooms, outdoor, where, open, plan1, src };
})();
