'use strict';
// Editing the inside of a building on the phone. Drafts stay here until Publish writes data/indoor/<code>.json and its photos to GitHub.
window.Inside = (() => {
  const DK = 'uos-inside', FLOORS = ['B', 'G', '1', '2', '3', '4', '5', '6', '7'], K = Indoor.KINDS;
  let E = null, drafts = store.get(DK) || {};   // {key: building file}
  const pics = new Promise((ok, no) => { try { const r = indexedDB.open('uos-inside-photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); } catch (e) { no(e); } }); pics.catch(() => {});
  const pic = async (mode, f) => { const d = await pics; return new Promise((ok, no) => { const t = d.transaction('p', mode), q = f(t.objectStore('p')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
  const keep = () => { store.set(DK, Object.keys(drafts).length ? drafts : null); if (store.get(DK) === null && Object.keys(drafts).length) note('This phone could not save the change. Free some storage.'); };
  async function ready() { for (const k in drafts) Guide.put(drafts[k]); try { const names = await pic('readonly', s => s.getAllKeys()); for (const n of names) Guide.local.set(n, URL.createObjectURL(await pic('readonly', s => s.get(n)))); } catch {} }
  const B = () => new Indoor.Building(E.d), save = () => { drafts[E.p.key] = E.d; keep(); Guide.put(E.d); };

  function open(p) {
    const was = Guide.of(p)?.d; E = { p, d: was && !was.example ? structuredClone(was) : { building: p.code || p.key, updated: '', spots: {}, links: [] }, floor: 'G', last: null }; E.d.base ??= E.d.updated || '';
    if (!p.code) { E = null; return note('Give this building a code first. The inside guide is stored under its code.'); }
    closeResults(); document.body.classList.remove('editing'); App.mode = 'inside'; App.sel = p; App.trip = null; App.tapShape = () => {}; menu(); fit(rings(), 20);
  }
  const rings = () => { const r = E.p.ids.flatMap(i => App.shapes[i]?.rings?.flat() || []); return r.length ? r : [E.p.at]; };
  const ring = on => { $('cross').hidden = !on; App.tapMap = on ? ll => map.panTo(ll) : null; };
  const draw = (sel, tap) => { redraw(); Guide.plan1(B(), E.floor, { tap: tap || spot, sel }); };
  const floors = () => `<div class="floor"><span>Floor</span><button data-i="down" aria-label="Floor down">−</button><b>${E.floor}</b><button data-i="up" aria-label="Floor up">+</button><span class="small">${Object.values(E.d.spots).filter(s => s.floor === E.floor).length} spots here</span></div>`;
  const top = (t, back) => `<div class="top">${badge(E.p)}<div><h2>${t}</h2></div><button class="x" data-i="${back}" aria-label="${back === 'close' ? 'Close' : 'Back'}">×</button></div>`;
  function menu(msg) {
    ring(false); E.cur = null; const n = Object.keys(E.d.spots).length, dr = !!drafts[E.p.key], bad = n ? B().check() : [];
    sheet(`${top('Inside ' + esc(E.p.code), 'close')}${floors()}
    <p>${msg || (n ? 'Tap a spot to change it, or add the next one.' : 'Start with an entrance, then add a spot at every corner, staircase, lift and group of rooms. Each new spot is joined to the one before it.')}</p>${dr && bad.length ? `<p class="small warn">${bad.map(esc).join(' ')}</p>` : ''}
    <div class="row"><button class="main" data-i="add">Add a spot</button>${n > 1 ? '<button data-i="try">Try it</button>' : ''}${dr ? '<button data-i="publish">Publish</button>' : ''}</div>
    ${dr ? '<div class="links"><button class="link" data-i="drop">Discard my changes</button><button class="link" data-i="copy">Copy as a file</button></div>' : ''}`); draw();
  }
  const opt = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('');
  function spot(id) {
    ring(false); const b = B(), s = E.d.spots[id], near = Object.fromEntries(b.adj[id].map(i => [i, 'Towards ' + b.label(i) + (b.spots[i].floor === s.floor ? '' : ', ' + Indoor.floorName(b.spots[i].floor))])), same = Object.fromEntries(Object.entries(near).filter(([i]) => b.spots[i].floor === s.floor)); E.cur = id; E.last = id;
    const lift = s.kind === 'stairs' || s.kind === 'lift', i = FLOORS.indexOf(s.floor);
    sheet(`${top(esc(b.label(id).replace(/^./, c => c.toUpperCase())), 'menu')}<form id="if">
    <label>What is here?<select name="kind">${opt(K, s.kind)}</select></label>
    <label>Name, if it has one<input type="text" name="name" value="${esc(s.name)}" autocomplete="off" placeholder="Such as the reception desk"></label>
    <label>Arabic name, if you know it<input type="text" name="name_ar" value="${esc(s.name_ar)}" autocomplete="off" dir="rtl" lang="ar"></label>
    <label>Rooms here<input type="text" name="rooms" value="${esc(s.rooms)}" autocomplete="off" placeholder="Such as 101-110, 115"></label>
    <label>Tip for people walking past<input type="text" name="note" value="${esc(s.note)}" autocomplete="off" placeholder="Such as: go through the glass doors"></label>
    ${(lift || s.kind === 'entrance') && Object.keys(same).length ? `<label>${s.kind === 'entrance' ? 'When you come in' : 'When you come out'}, you face<select name="face">${opt({ '': 'Not set', ...same }, s.face || '')}</select></label>` : ''}
    <details${s.services?.length ? ' open' : ''}><summary>Useful things here</summary><div class="ticks">${Object.entries(Core.SERVICE).map(([k, t]) => `<label class="tick"><input type="checkbox" name="svc" value="${k}"${s.services?.includes(k) ? ' checked' : ''}> ${t}</label>`).join('')}</div></details>
    <label class="tick"><input type="checkbox" name="closed"${s.closed ? ' checked' : ''}> Closed for now, so do not send people this way</label>
    ${(s.photos || []).map((f, k) => `<div class="pic"><img src="${esc(Guide.src(f.src))}" alt="Photo ${k + 1}"><div><label>Looking<select data-k="${k}">${opt({ '': 'At this place', ...near }, f.to || '')}</select></label><button type="button" class="link" data-i="nopic" data-k="${k}">Remove photo</button></div></div>`).join('')}
    <div class="row"><button class="main" type="submit">Save</button><label class="btn">Add photo<input type="file" accept="image/*" id="ipic" hidden></label></div></form>
    <div class="links">${lift ? `${FLOORS[i + 1] ? `<button class="link" data-i="lvl" data-d="1">Continue on floor ${FLOORS[i + 1]}</button>` : ''}${FLOORS[i - 1] ? `<button class="link" data-i="lvl" data-d="-1">Continue on floor ${FLOORS[i - 1]}</button>` : ''}` : ''}<button class="link" data-i="join">Join or separate</button><button class="link" data-i="move">Move</button><button class="link" data-i="del">Delete</button></div>`);
    $('if').onsubmit = e => { e.preventDefault(); grab(); menu('Saved on this phone.'); }; $('ipic').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) addPic(f); }; draw(id); fit([s.at], 19.5);
  }
  function grab() {
    const f = $('if'), s = E.d.spots[E.cur]; if (!f || !s) return; const d = new FormData(f), v = Object.fromEntries(d), sv = d.getAll('svc'); if (sv.length) s.services = sv; else delete s.services;
    for (const k of ['kind', 'name', 'name_ar', 'rooms', 'note', 'face']) { const x = (v[k] || '').trim(); if (x) s[k] = x; else if (k !== 'face' || f.face) delete s[k]; } if (v.closed) s.closed = true; else delete s.closed;
    f.querySelectorAll('select[data-k]').forEach(x => { const p = s.photos[x.dataset.k]; if (x.value) p.to = x.value; else delete p.to; }); save();
  }
  const uid = () => { let i = 1; while (E.d.spots['s' + i]) i++; return 's' + i; };
  const here = () => { const c = map.getCenter(); return [+c.lng.toFixed(6), +c.lat.toFixed(6)]; };
  function pickSpot(text, at, done) { ring(true); if (at) map.setView(inv(at), Math.max(map.getZoom(), 19.5), { animate: false }); E.done = done; sheet(`<p>${text}</p><div class="row"><button class="main" data-i="here">Put it here</button><button data-i="menu">Cancel</button></div>`); }
  async function addPic(f) {
    grab(); const id = E.cur; try {
      const n = `${E.p.key}-${Date.now().toString(36)}.jpg`, b = await shrink(f, 1280, 0.75); await pic('readwrite', s => s.put(b, n)); Guide.local.set(n, URL.createObjectURL(b)); (E.d.spots[id].photos ||= []).push({ src: n }); save(); spot(id);
    } catch { note('That photo could not be saved on this phone.'); }
  }
  async function publish() {
    const G = Edit.gh, key = E.p.key, d = E.d, path = `/contents/data/indoor/${key}.json`; if (!G.ready()) return G.setup('', publish, 'data-i="menu"');
    sheet('<p>Publishing…</p>');
    const look = async p => { try { return await G.api(p); } catch (e) { if (e.status === 404) return null; throw e; } };
    const put = (p, content, message, sha) => G.api(p, { method: 'PUT', body: JSON.stringify({ message, content, ...(sha && { sha }) }) });
    try {
      await G.api('');   // a key that cannot see the repository fails here, so a later 404 only means "not there yet"
      const live = await look(path), cur = live && JSON.parse(G.unb64(live.content));
      if (cur && (cur.updated || '') !== d.base && !E.force) { E.force = true; return menu('<span class="warn">Someone published a newer version of this building after you started. Press Publish again to replace it with yours.</span>'); }
      const names = [...new Set(Object.values(d.spots).flatMap(s => (s.photos || []).map(p => p.src)))], mine = await pic('readonly', s => s.getAllKeys());
      for (const n of names) if (mine.includes(n)) { const raw = new Uint8Array(await (await pic('readonly', s => s.get(n))).arrayBuffer()); let o = ''; for (const c of raw) o += String.fromCharCode(c); if (!await look('/contents/data/indoor/' + n)) await put('/contents/data/indoor/' + n, btoa(o), 'Add a photo inside ' + E.p.code); }
      const { base, ...out } = d; out.updated = new Date().toISOString(); await put(path, G.b64(JSON.stringify(out, null, 1) + '\n'), 'Update the inside of ' + E.p.code, live?.sha);
      const ix = await look('/contents/data/indoor/index.json'), list = ix ? JSON.parse(G.unb64(ix.content)).buildings : []; if (!list.includes(key)) await put('/contents/data/indoor/index.json', G.b64(JSON.stringify({ buildings: [...list, key].sort() }) + '\n'), 'List ' + E.p.code, ix?.sha);
      E.d = { ...out, base: out.updated }; E.force = false; delete drafts[key]; keep(); Guide.put(out); for (const n of names) if (mine.includes(n)) pic('readwrite', s => s.delete(n)).catch(() => {}); menu('Published. Everyone sees it in about a minute.');
    } catch (e) { if ([401, 403, 404].includes(e.status)) { G.forget(); return G.setup('GitHub did not accept that key for this map. Check steps 3 and 4, or make a new key.', publish, 'data-i="menu"'); } menu('<span class="warn">Not published: ' + esc(e.message) + '. Your changes are still on this phone.</span>'); }
  }
  let asked = {}; const twice = (k, m) => { if (asked[k] > Date.now() - 5000) return true; asked = { [k]: Date.now() }; note(m); return false; };
  const floor = d => { const f = FLOORS[FLOORS.indexOf(E.floor) + d]; if (f) { E.floor = f; menu(); } };
  const act = {
    close() { const p = E.p; E = null; ring(false); App.tapShape = null; openPlace(App.by.get(p.key) || p); }, menu: () => menu(), up: () => floor(1), down: () => floor(-1), publish,
    add() { const l = E.d.spots[E.last]?.floor === E.floor ? E.last : null; pickSpot(`Move the map until the ring is on the new spot.${l ? ` It will be joined to ${esc(B().label(l))}.` : ''}`, (l ? E.d.spots[l] : Object.values(E.d.spots).find(s => s.floor === E.floor) || E.p).at, at => { const id = uid(); E.d.spots[id] = { floor: E.floor, kind: Object.keys(E.d.spots).length ? 'turn' : 'entrance', at }; if (l) E.d.links.push([l, id]); save(); spot(id); }); },
    here() { const at = here(); ring(false); E.done(at); }, move() { grab(); const id = E.cur; pickSpot('Move the map until the ring is on the right place.', E.d.spots[id].at, at => { E.d.spots[id].at = at; save(); spot(id); }); },
    lvl(b) { grab(); const s = E.d.spots[E.cur], f = FLOORS[FLOORS.indexOf(s.floor) + +b.dataset.d], have = B().adj[E.cur].find(i => E.d.spots[i].floor === f); E.floor = f; if (have) return spot(have); const id = uid(); E.d.spots[id] = { floor: f, kind: s.kind, at: s.at, ...(s.name && { name: s.name }) }; E.d.links.push([E.cur, id]); save(); spot(id); },
    join() { grab(); const id = E.cur; sheet(`<p>Tap another spot to join it to ${esc(B().label(id))}, or to separate the two.</p><div class="row"><button class="main" data-i="joined">Done</button></div>`); const go = o => { if (o === id) return; const k = E.d.links.findIndex(l => l.includes(id) && l.includes(o)); if (k < 0) E.d.links.push([id, o]); else E.d.links.splice(k, 1); save(); draw(id, go); }; draw(id, go); },
    joined: () => spot(E.cur), nopic(b) { grab(); E.d.spots[E.cur].photos.splice(b.dataset.k, 1); if (!E.d.spots[E.cur].photos.length) delete E.d.spots[E.cur].photos; save(); spot(E.cur); },
    del() { if (!twice('del', 'Press Delete again to remove this spot.')) return; const id = E.cur; delete E.d.spots[id]; E.d.links = E.d.links.filter(l => !l.includes(id)); for (const s of Object.values(E.d.spots)) { if (s.face === id) delete s.face; s.photos?.forEach(p => { if (p.to === id) delete p.to; }); } E.last = null; save(); menu('Deleted.'); },
    async drop() { if (!twice('drop', 'Press Discard again to throw away your changes to this building.')) return; const p = E.p; delete drafts[p.key]; keep(); Guide.all.delete(p.key); await Guide.load(); open(p); },
    try() { const p = E.p; E = null; Guide.open(p, null); }, async copy() { const { base, ...o } = E.d; try { await navigator.clipboard.writeText(JSON.stringify(o, null, 1)); note('Copied.'); } catch { note('This browser did not allow copying.'); } },
  };
  $('sheet').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) act[b.dataset.i](b); });
  return { open, ready, get busy() { return !!E; } };
})();
