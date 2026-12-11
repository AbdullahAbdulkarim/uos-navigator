'use strict';
// Edit mode (open the page with #edit). Changes wait on this phone until Publish writes data/places.csv to GitHub.
window.Edit = (() => {
  const DK = 'uos-drafts', TK = 'uos-token', STATUS = { ok: 'Confirmed', check: 'Not sure yet', gone: 'No longer there' };
  let drafts = store.get(DK) || {}, cur = null, undo = null;
  const n = () => Object.keys(drafts).length, saved = id => App.list.rows.find(r => r.id === id), row = id => drafts[id] || saved(id);
  const order = r => [r.code ? 0 : 1, (r.code || '').replace(/\d+/g, d => d.padStart(3, '0')), r.id].join(' ');
  const merge = rows => { const left = { ...drafts }, out = rows.map(r => { const d = left[r.id]; delete left[r.id]; return d ? { ...r, ...d } : r; }); return [...out, ...Object.values(left)].sort((a, b) => order(a) < order(b) ? -1 : 1); };
  App.drafts = rows => n() ? merge(rows) : rows;
  // the repository: from the github.io address, or set once by hand
  const repo = () => { const m = location.hostname.match(/^([^.]+)\.github\.io$/), s = location.pathname.split('/')[1]; return store.get('uos-repo') || (m ? `${m[1]}/${s && !s.includes('.') ? s : m[1] + '.github.io'}` : 'AbdullahAbdulkarim/uos-navigator'); };
  const all = () => App.drafts(App.list.rows);
  const keep = () => { store.set(DK, n() ? drafts : null); rebuild(); };

  function open() { closeResults(); App.mode = 'edit'; App.trip = null; App.sel = null; cur = null; routeLayer.clearLayers(); document.body.classList.add('editing'); App.tapShape = edit; store.set('uos-editor', 1); menu(); redraw(); }
  function close() { stopPick(); App.tapShape = null; document.body.classList.remove('editing'); home(); }
  function menu(msg) {
    cur = null; App.sel = null; const chk = all().filter(r => r.status === 'check').length;
    sheet(`<div class="top"><div><h2>Edit buildings</h2></div><button class="x" data-e="close" aria-label="Stop editing">×</button></div>
    ${msg ? `<p>${msg}</p>` : `<p>Tap a building on the map, or search for it, to change its code or name.${chk ? ` ${chk} are not confirmed yet and have a dashed outline.` : ''}</p>`}
    <div class="row">${n() ? `<button class="main" data-e="publish">Publish ${n()} change${n() > 1 ? 's' : ''}</button>` : ''}${chk ? `<button data-e="next">Next to check</button>` : ''}<button data-e="add">Add a place</button><button data-e="record">Record a walk</button></div>
    <div class="links">${n() ? '<button class="link" data-e="copy">Copy the list as CSV</button><button class="link" data-e="drop">Discard changes</button>' : ''}${store.get(TK) ? '<button class="link" data-e="forget">Forget the GitHub key on this phone</button>' : ''}</div>`); redraw();
  }
  const f = (k, label, v, extra = '') => `<label>${label}<input type="text" name="${k}" value="${esc(v)}" autocomplete="off" ${extra}></label>`;
  function edit(id, move) {
    stopPick(); const s = App.shapes[id], r = row(id) || { id, status: 'ok', kind: 'other' }; cur = { ...Object.fromEntries(App.list.cols.map(k => [k, ''])), ...r }; delete cur.__new;
    App.sel = { ids: [id], key: '', at: s?.at }; const at = r.pin_lat ? [+r.pin_lon, +r.pin_lat] : s?.at;
    const opt = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('');
    sheet(`<div class="top"><div><h2>${esc(cur.name || cur.code || 'Unnamed building')}</h2><span class="small">${s ? 'Number ' + esc(s.num) + ' on the labeling map' : 'Added pin'}</span></div><button class="x" data-e="menu" aria-label="Back">×</button></div>
    ${cur.note ? `<p class="small">${esc(cur.note)}</p>` : ''}
    <form id="ef" novalidate>${f('code', 'Official code', cur.code, 'autocapitalize="characters" placeholder="Such as C9"')}${f('name', 'Name', cur.name)}
    <label>How sure are you?<select name="status">${opt(STATUS, cur.status || 'ok')}</select></label>
    <label>Type<select name="kind">${opt(Core.KINDS, cur.kind || 'other')}</select></label>
    <label>Can people walk through it to the other side?<select name="through">${opt({ '': 'Not checked', yes: 'Yes', no: 'No' }, cur.through || '')}</select></label>
    <div class="links"><button type="button" class="link" data-e="door">${cur.door_lat ? 'Move the door' : 'Mark the door'}</button>${cur.door_lat ? '<button type="button" class="link" data-e="nodoor">Remove the door</button>' : ''}${!s?.rings ? '<button type="button" class="link" data-e="pin">Move the pin</button>' : ''}</div>
    <details><summary>Useful things inside</summary><p class="small">Tick what you know is in this building. The exact spot can be added later, in Edit the inside.</p><div class="ticks">${Object.entries(Core.SERVICE).map(([k, t]) => `<label class="tick"><input type="checkbox" name="svc" value="${k}"${(cur.services || '').split(';').includes(k) ? ' checked' : ''}> ${t}</label>`).join('')}</div></details>
    <details><summary>More details</summary><div style="display:grid;gap:12px">${f('name_ar', 'Arabic name', cur.name_ar, 'dir="rtl" lang="ar"')}<div class="two">${f('old_code', 'Old code', cur.old_code, 'placeholder="Such as W5"')}${f('floors', 'Floors', cur.floors, 'inputmode="numeric"')}</div>${f('wings', 'Other codes that mean this building, with ; between them', cur.wings, 'placeholder="Such as A3A"')}${f('departments', 'Departments, with ; between them', cur.departments)}${f('inside_link', 'View inside link', cur.inside_link, 'inputmode="url" placeholder="https://"')}${f('note', 'Note, shown only here', cur.note)}</div></details>
    <div class="row"><button class="main" type="submit">Save</button><button type="button" data-e="menu">Cancel</button></div></form>`);
    $('ef').onsubmit = e => { e.preventDefault(); save(); };
    if (move && at) fit([at]); redraw(); showDoor();
  }
  const grab = () => { const d = new FormData($('ef')); cur.services = d.getAll('svc').join(';'); d.delete('svc'); for (const [k, v] of d) cur[k] = v.trim(); cur.code = cur.code.replace(/\s+/g, ' '); };
  function showDoor() { routeLayer.clearLayers(); if (cur?.door_lat) L.marker([+cur.door_lat, +cur.door_lon], { icon: icon('door'), interactive: false, keyboard: false }).addTo(routeLayer); }
  function save() {
    grab(); const id = cur.id;
    if (cur.inside_link && !/^https:\/\//.test(cur.inside_link)) return note('The View inside link must start with https://');
    const was = saved(id), same = was && App.list.cols.every(k => (was[k] || '') === (cur[k] || ''));
    const twin = cur.code && all().find(r => r.id !== id && r.status !== 'gone' && Core.tight(r.code) === Core.tight(cur.code) && Core.norm(r.name) !== Core.norm(cur.name));
    undo = { id, old: drafts[id] }; if (same) delete drafts[id]; else drafts[id] = cur; keep(); routeLayer.clearLayers();
    menu(`Saved on this phone. ${n() ? 'Publish when you are ready, so everyone sees it.' : ''} <button class="link" data-e="undo">Undo</button>${twin ? `<br><span class="warn">${esc(cur.code)} is also used by “${esc(twin.name || 'an unnamed building')}”. The map treats one code as one place.</span>` : ''}`);
  }
  // ---- choosing a spot: move the map under the ring, or tap
  function spot(text, at, done) {
    $('cross').hidden = false; if (at) map.setView(inv(at), Math.max(map.getZoom(), 18.5), { animate: false });
    sheet(`<p>${text}</p><div class="row"><button class="main" data-e="here">Put it here</button><button data-e="nospot">Cancel</button></div>`);
    App.tapMap = ll => map.panTo(ll); spot.done = done;
  }
  function stopPick() { $('cross').hidden = true; App.tapMap = null; }
  const centre = () => { const c = map.getCenter(); return [c.lat.toFixed(6), c.lng.toFixed(6)]; };
  const hold = fn => { grab(); const keepCur = cur; spot(...fn(keepCur)); };
  function back(r) { const d = drafts[r.id]; drafts[r.id] = r; edit(r.id); if (d) drafts[r.id] = d; else delete drafts[r.id]; }

  // ---- publishing
  const api = async (path, o = {}) => {
    const r = await fetch('https://api.github.com/repos/' + repo() + path, { ...o, cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + store.get(TK) } });
    if (!r.ok) throw Object.assign(Error((await r.json().catch(() => ({}))).message || r.status), { status: r.status }); return r.json();
  };
  const b64 = s => { let o = ''; for (const b of new TextEncoder().encode(s)) o += String.fromCharCode(b); return btoa(o); }, unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
  function setup(err, again = publish, back = 'data-e="menu"') {
    if (!repo()) return note('Publishing starts working once the map is on its public address. Until then your changes stay on this phone, and you can copy them.', 12000);
    const name = repo().split('/')[1];
    sheet(`<div class="top"><div><h2>Connect to GitHub once</h2></div><button class="x" ${back} aria-label="Back">×</button></div>${err ? `<p class="warn">${esc(err)}</p>` : ''}
    <ol class="how"><li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub’s new key page</a> and sign in.</li><li>Name it “campus map” and choose how long it lasts.</li><li>Under Repository access, choose “Only select repositories”, then <b>${esc(name)}</b>.</li><li>Under Permissions, set <b>Contents</b> to “Read and write”. Nothing else.</li><li>Press Generate, copy the key and paste it here.</li></ol>
    <form id="tf"><label>GitHub key<input type="password" name="t" autocomplete="off" placeholder="github_pat_…"></label><p class="small">It is stored only in this browser. Do not do this on a shared phone.</p><div class="row"><button class="main" type="submit">Save and publish</button></div></form>`);
    $('tf').onsubmit = e => { e.preventDefault(); const v = e.target.t.value.trim(); if (!v) return; store.set(TK, v); again(); };
  }
  async function publish() {
    if (!store.get(TK) || !repo()) return setup();
    sheet('<p>Publishing…</p>'); const sent = { ...drafts };
    try {
      for (let go = 0; ; go++) {
        const cf = await api('/contents/data/places.csv'), live = Core.parseCSV(unb64(cf.content));   // always start from the newest list
        const cols = [...new Set([...live.cols, ...App.list.cols])], rows = merge(live.rows), codes = Object.values(sent).map(r => r.code || r.name || r.id);
        try { await api('/contents/data/places.csv', { method: 'PUT', body: JSON.stringify({ message: 'Update ' + codes.slice(0, 6).join(', ') + (codes.length > 6 ? ` and ${codes.length - 6} more` : ''), content: b64(Core.toCSV({ cols, rows })), sha: cf.sha }) }); App.list = { cols, rows }; break; }
        catch (e) { if (e.status !== 409 || go > 2) throw e; }
      }
      for (const k in sent) if (drafts[k] === sent[k]) delete drafts[k]; keep(); menu('Published. Everyone sees the change in about a minute.');
    } catch (e) {
      if (e.status === 401) { store.set(TK, null); return setup('GitHub did not accept that key. It may have expired.'); }
      if (e.status === 403 || e.status === 404) { store.set(TK, null); return setup('That key cannot change this map. Check steps 3 and 4.'); }
      menu('<span class="warn">Not published: ' + esc(e.message) + '. Your changes are still saved on this phone.</span>');
    }
  }
  let dropAsk = false;
  const act = {
    record() { document.body.classList.remove('editing'); Rec.open(); }, close, menu: () => { routeLayer.clearLayers(); stopPick(); menu(); }, publish,
    next() { const l = all().filter(r => r.status === 'check'), i = l.findIndex(r => r.id === act.last), r = l[(i + 1) % l.length]; act.last = r.id; edit(r.id, true); },
    add: () => spot('Move the map until the ring is on the new place.', null, ll => { const id = 'x-' + Date.now().toString(36); edit(id); cur.pin_lat = ll[0]; cur.pin_lon = ll[1]; App.sel = null; }),
    door: () => hold(c => ['Move the map until the ring is on the main door.', c.door_lat ? [+c.door_lon, +c.door_lat] : App.shapes[c.id]?.at || [+c.pin_lon, +c.pin_lat], ll => { c.door_lat = ll[0]; c.door_lon = ll[1]; back(c); }]),
    nodoor() { grab(); cur.door_lat = cur.door_lon = ''; back(cur); },
    pin: () => hold(c => ['Move the map until the ring is on the place.', c.pin_lat ? [+c.pin_lon, +c.pin_lat] : App.shapes[c.id]?.at, ll => { c.pin_lat = ll[0]; c.pin_lon = ll[1]; back(c); }]),
    here() { const ll = centre(); stopPick(); spot.done(ll); }, nospot() { stopPick(); cur ? back(cur) : menu(); },
    undo() { if (!undo) return; if (undo.old) drafts[undo.id] = undo.old; else delete drafts[undo.id]; undo = null; keep(); menu('Undone.'); },
    drop() { if (!dropAsk) { dropAsk = true; setTimeout(() => dropAsk = false, 5000); return note('Press Discard changes again to throw away ' + n() + ' unpublished.'); } dropAsk = false; drafts = {}; keep(); menu('Changes discarded.'); },
    forget() { store.set(TK, null); menu('The key was removed from this phone.'); },
    async copy() { const t = Core.toCSV({ cols: App.list.cols, rows: all() }); try { await navigator.clipboard.writeText(t); note('Copied the whole list.'); } catch { sheet(`<p>Copy this text:</p><textarea readonly rows="8">${esc(t)}</textarea><div class="row"><button data-e="menu">Back</button></div>`); } },
  };
  $('sheet').addEventListener('click', e => { const a = e.target.closest('[data-e]')?.dataset.e; if (a) act[a](); });
  return { ready: () => { if (n()) rebuild(); }, open, gh: { api, b64, unb64, setup, ready: () => !!(store.get(TK) && repo()), forget: () => store.set(TK, null) } };
})();
