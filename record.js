'use strict';
// Walk recorder (#record): voice, position, compass, steps, markers, photos and optional video, all on one clock.
// Everything is written to this phone's storage every few seconds and leaves it only when the owner shares the file.
window.Rec = (() => {
  const MARKS = { entrance: 'Entrance', stairs: 'Stairs', lift: 'Lift', room: 'Room', turn: 'Corridor or turn', toilet: 'Toilet', prayer: 'Prayer room', punch: 'Punch machine', other: 'Something else' }, FLOORS = ['B', 'G', '1', '2', '3', '4', '5', '6'];
  let S = null, lock = null, buf = [], tick = null, shared = null;
  // ---- storage: walks {id, ...}, bits {sid, type: log|audio|video|photo, ...} in the order they were written
  const db = new Promise((ok, no) => { try { const r = indexedDB.open('uos-walks', 1); r.onupgradeneeded = () => { r.result.createObjectStore('walks', { keyPath: 'id' }); r.result.createObjectStore('bits', { autoIncrement: true }).createIndex('sid', 'sid'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); } catch (e) { no(e); } });
  db.catch(() => {});
  const tx = async (st, mode, f) => { const d = await db; return new Promise((ok, no) => { const t = d.transaction(st, mode), q = f(t.objectStore(st)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
  const saveWalk = () => tx('walks', 'readwrite', s => s.put(S.walk)), bit = b => tx('bits', 'readwrite', s => s.add({ sid: S.walk.id, ...b })).catch(e => { if (S) fail('This phone could not save the last part: ' + (e?.name || 'storage error') + '. Stop, and free some space.'); });
  const bits = async id => {   // video pieces become blobs one at a time, so a long walk does not fill the memory
    const all = []; all.vid = []; await tx('bits', 'readonly', s => { const q = s.index('sid').openCursor(id); q.onsuccess = () => { const c = q.result; if (!c) return; const v = c.value; v.type === 'video' ? (all.vid[v.n] ||= []).push(new Blob([v.data])) : all.push(v); c.continue(); }; }); return all;
  };
  const now = () => Date.now() - S.walk.t0, log = (k, o = {}) => buf.push({ t: now(), k, ...o });
  const flush = () => { if (buf.length) { const rows = buf; buf = []; return bit({ type: 'log', rows }); } };
  const fail = m => { const e = $('rwarn'); if (e) { e.textContent = m; e.hidden = !m; } };

  // ---- audio. A phone can cut the microphone (a call, the camera, a locked screen), so a walk can have several parts.
  async function startAudio() {
    if (!S || S.starting) return; S.starting = true;
    try {
      S.stream?.getTracks().forEach(t => t.stop());
      const st = S.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
      const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)), r = new MediaRecorder(st, { ...(type && { mimeType: type }), audioBitsPerSecond: 48000 }), n = S.walk.audio.length;
      r.ondataavailable = e => { if (e.data.size) { const sid = S?.walk.id ?? r.sid; r.last = e.data.arrayBuffer().then(data => tx('bits', 'readwrite', s => s.add({ sid, type: 'audio', n, data }))).catch(() => fail('This phone could not save the last piece of sound.')); } };
      r.sid = S.walk.id; r.onstart = () => { S.walk.audio[n].t0 = now(); saveWalk(); };
      S.walk.audio.push({ mime: r.mimeType || type || '', t0: now() }); S.rec = r; r.start(4000);
      r.onstop = () => { if (S && S.rec === r && !S.ending) lost(); }; st.getAudioTracks()[0].onended = () => { if (S && S.stream === st && !S.ending) lost(); };
      log('audio', { part: n + 1 }); S.mute = false; fail('');
    } catch (e) { S.mute = true; fail(e.name === 'NotAllowedError' ? 'The microphone is not allowed, so only your position and markers are being saved. Allow it in the browser settings, then tap here to try again.' : 'The microphone stopped. Tap here to start it again.'); }
    finally { if (S) S.starting = false; }
  }
  function lost() { if (S.mute) return; S.mute = true; log('audio-lost'); if (document.visibilityState === 'visible') startAudio(); }
  // ---- video, if it is switched on. It has its own camera stream and recorder, so a camera problem never stops the voice.
  const camOn = () => S?.cam?.getVideoTracks()[0]?.readyState === 'live' && $('rcam')?.videoWidth > 0;
  async function startCam() {
    if (!S || S.camBusy || S.ending) return; S.camBusy = true; const s = S;
    try {
      const e = await navigator.storage?.estimate?.().catch(() => null); if (e?.quota && e.quota - e.usage < 2e8) throw Error('space');
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 15, max: 24 } } });
      if (S !== s || s.ending || !s.video) { st.getTracks().forEach(t => t.stop()); return; }
      const type = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)), r = new MediaRecorder(st, { ...(type && { mimeType: type }), videoBitsPerSecond: 1200000 }), n = (s.walk.video ||= []).length, sid = s.walk.id;
      s.cam = st; s.vrec = r; s.walk.video.push({ mime: r.mimeType || type || '', t0: now() });
      r.ondataavailable = e => { if (e.data.size) r.last = e.data.arrayBuffer().then(data => tx('bits', 'readwrite', o => o.add({ sid, type: 'video', n, data }))).catch(() => { if (S === s && s.video) { s.video = false; stopCam(); fail('There is no room for more video, so it is off. Your voice and position are still being saved.'); } }); };
      r.onstart = () => { s.walk.video[n].t0 = Date.now() - s.walk.t0; tx('walks', 'readwrite', o => o.put(s.walk)).catch(() => {}); };
      const lostCam = () => { if (S === s && s.vrec === r && s.video && !s.ending) { log('video-lost'); s.vrec = null; if (document.visibilityState === 'visible') setTimeout(startCam, 500); } };
      r.onstop = lostCam; st.getVideoTracks()[0].onended = lostCam; r.start(4000); log('video', { part: n + 1 });
      const v = $('rcam'); if (v) { v.srcObject = st; v.hidden = false; v.play().catch(() => {}); }
    } catch (e) { if (S === s) { s.video = false; stopCam(); note(e.message === 'space' ? 'There is not enough free space for video. Your voice and position are still being saved.' : 'The camera did not start, so there is no video. Your voice and position are still being saved.', 9000); } }
    finally { s.camBusy = false; camLabel(); }
  }
  async function stopCam(s = S) {
    const r = s.vrec, st = s.cam; s.vrec = s.cam = null; const v = $('rcam'); if (v) { v.srcObject = null; v.hidden = true; }
    if (r && r.state !== 'inactive') await new Promise(ok => { r.onstop = ok; r.stop(); setTimeout(ok, 4000); }); await r?.last; st?.getTracks().forEach(t => t.stop());
  }
  const camLabel = () => { const b = $('rvid'); if (b && S) { b.textContent = S.video ? 'Video is on' : 'Video is off'; b.setAttribute('aria-pressed', !!S.video); } };
  async function still(id) {   // a sharp picture straight from the camera, so the markers can be read without the video file
    if (!camOn()) return false; const v = $('rcam'), t = now(), c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82)); if (b && S) await bit({ type: 'photo', id, t, data: await b.arrayBuffer() }); return true;
  }
  async function awake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } }
  document.addEventListener('visibilitychange', () => {
    if (!S) return; log(document.visibilityState); flush();
    if (document.visibilityState === 'visible') { awake(); const t = S.stream?.getAudioTracks()[0]; if (S.rec?.state !== 'recording' || t?.readyState !== 'live' || t?.muted) startAudio(); if (S.video && (S.vrec?.state !== 'recording' || S.cam?.getVideoTracks()[0]?.readyState !== 'live')) startCam(); else $('rcam')?.play?.().catch(() => {}); }
  });
  addEventListener('beforeunload', e => { if (S) { flush(); e.preventDefault(); e.returnValue = ''; } });

  // ---- compass and steps, to fill the gaps where GPS is poor indoors
  let mean = 9.8, lastStep = 0, steps = 0, head = null, lastMove = 0;
  const onMotion = e => { const a = e.accelerationIncludingGravity; if (!a || a.x == null) return; const m = Math.hypot(a.x, a.y, a.z), t = Date.now(); mean += (m - mean) * 0.05; if (m - mean > 1.3 && t - lastStep > 320) { lastStep = t; steps++; move(); } };
  const onTurn = e => { const h = e.webkitCompassHeading ?? (e.absolute && e.alpha != null ? (360 - e.alpha) % 360 : null); if (h == null) return; const r = Math.round(h); if (head == null || Math.abs(((r - head + 540) % 360) - 180) > 6) { head = r; move(); } };
  function move() { if (!S || Date.now() - lastMove < 400) return; lastMove = Date.now(); log('move', { head, steps }); }
  const sensors = on => { const f = on ? addEventListener : removeEventListener; f('devicemotion', onMotion); f('deviceorientationabsolute', onTurn); f('deviceorientation', onTurn); };

  // ---- screens
  const clock = ms => { const s = Math.floor(ms / 1000); return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, '0') + ':' + String(s % 60).padStart(2, '0'); };
  async function open(code) {
    if (S) return; closeResults(); routeLayer.clearLayers(); App.mode = 'record'; App.trip = null; App.sel = null; App.tapShape = () => {}; document.body.classList.remove('editing'); store.set('uos-editor', 1);
    let list = []; try { list = (await tx('walks', 'readonly', s => s.getAll())).sort((a, b) => b.t0 - a.t0); } catch { return sheet('<p>This browser does not let the page save recordings. Open the map in Safari or Chrome, and not in a private tab.</p><div class="row"><button data-r="close">Close</button></div>'); }
    sheet(`<div class="top"><div><h2>Record a walk</h2></div><button class="x" data-r="close" aria-label="Close">×</button></div>
    <form id="rf"><label>Building<input type="text" name="place" value="${esc(code || store.get('uos-rec-place') || 'A3')}" autocomplete="off" autocapitalize="characters"></label><label class="tick"><input type="checkbox" name="video"${store.get('uos-rec-video') ? ' checked' : ''}> Record video too, about 10 MB a minute</label><button class="main" type="submit">Start recording</button></form>
    <p class="small">Speak as you walk: what you see, which way you turn, the room numbers you pass. Keep this page open and the screen on. It records your voice, position, compass and steps. Nothing leaves this phone until you send it, and it is only for mapping, never shown in the guide.</p>
    ${list.length ? `<h3>On this phone</h3>${list.map(w => `<button class="walk" data-r="show" data-id="${w.id}"><b>${esc(w.place)}</b><span>${new Date(w.t0).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${w.ms ? ', ' + clock(w.ms) : ', not finished'}</span></button>`).join('')}` : ''}`);
    $('rf').onsubmit = e => { e.preventDefault(); store.set('uos-rec-video', e.target.video.checked || null); start(e.target.place.value.trim() || 'Unnamed', e.target.video.checked); }; redraw();
  }
  async function start(place, video) {
    store.set('uos-rec-place', place); const ask = [];
    for (const E of [window.DeviceMotionEvent, window.DeviceOrientationEvent]) if (E?.requestPermission) ask.push(E.requestPermission().catch(() => {}));   // must run inside the tap
    S = { walk: { id: 'w' + Date.now().toString(36), v: 1, place, t0: Date.now(), audio: [], device: navigator.userAgent }, floor: 'G', marks: 0, fixes: 0, video }; buf = []; steps = 0; head = null;
    navigator.storage?.persist?.().catch(() => {}); try { await saveWalk(); } catch { S = null; return note('This phone could not start a recording. Free some storage and try again.'); }
    live(); log('floor', { floor: 'G' }); sensors(true); App.onFix = fix; locate(true); if (App.lastFix && Date.now() - App.lastFix.timestamp < 10000) fix(App.lastFix); await startAudio(); if (video) startCam(); await Promise.all(ask); awake();
    tick = setInterval(() => { if (!S) return; $('rtime').textContent = clock(now()); if (Math.floor(now() / 1000) % 4 === 0) flush(); gps(); show1(); }, 1000);
  }
  function fix(p) { if (!S) return; const c = p.coords; S.fixes++; S.fix = { at: [+c.longitude.toFixed(6), +c.latitude.toFixed(6)], acc: Math.round(c.accuracy), t: now() }; log('gps', { at: S.fix.at, acc: S.fix.acc, ...(c.altitude != null && { alt: Math.round(c.altitude * 10) / 10 }) }); gps(); }
  let drag = 0; map.on('dragstart', () => { drag = Date.now(); });
  function show1() {   // keep the dot in the strip of map above the panel
    if (!S?.fix || !$('rspot')?.hidden || Date.now() - drag < 10000 || map._animatingZoom) return; const p = map.latLngToContainerPoint(inv(S.fix.at)), z = map.getSize(), h = z.y - $('sheet').offsetHeight;
    if (p.x < 30 || p.x > z.x - 30 || p.y < 40 || p.y > h - 30) map.panBy([p.x - z.x / 2, p.y - h / 2], { animate: false });
  }
  function gps() { const e = $('rgps'); if (!e) return; const f = S.fix, old = f && now() - f.t > 15000; e.textContent = !f ? (App.locErr ? 'No location' : 'Finding location') : old ? 'Location lost' : `Location within ${f.acc} m`; e.classList.toggle('warn', !f || old || f.acc > 25); }
  function live() {
    sheet(`<div id="rmain"><div class="rtop"><video id="rcam" muted playsinline hidden></video><span class="dot"></span><b id="rtime">0:00</b><span id="rgps" class="small">Finding location</span><button data-r="stop">Stop</button></div>
    <button id="rwarn" class="warnbox" data-r="mic" hidden></button>
    <div class="floor"><span>Floor</span><button data-r="down" aria-label="Floor down">−</button><b id="rfloor">G</b><button data-r="up" aria-label="Floor up">+</button><span class="small">Change it when you reach a new floor</span></div>
    <div class="marks">${Object.entries(MARKS).map(([k, t]) => `<button data-r="mark" data-k="${k}">${t}</button>`).join('')}</div>
    <div id="rlast" hidden><label><span id="rlastt"></span><input type="text" id="rlabel" autocomplete="off" placeholder="Room number or label, if you like"></label><button class="link" data-r="unmark">Undo</button></div>
    <div class="row"><button data-r="spot">I am here on the map</button><label class="btn">Photo<input type="file" accept="image/*" capture="environment" id="rphoto" hidden></label><button id="rvid" data-r="video"></button></div></div>
    <div id="rspot" hidden><p>Move the map until the ring is where you are standing.</p><div class="row"><button class="main" data-r="here">I am here</button><button data-r="nospot">Cancel</button></div></div>`);
    camLabel(); $('rphoto').onclick = e => { if (camOn()) { e.preventDefault(); mark('photo'); } };   // opening the camera app would cut the video
    $('rlabel').oninput = e => { if (S.last) S.last.label = e.target.value.trim(); }; $('rlabel').onchange = () => { if (S.last) log('label', { id: S.last.id, label: S.last.label }); };
    $('rlabel').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
    $('rphoto').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) photo(f); };
  }
  function mark(kind, extra = {}, snap = true) {
    if (document.activeElement === $('rlabel')) $('rlabel').blur();
    const id = ++S.marks, m = S.last = { id, kind, floor: S.floor, label: '' }; log('mark', { id, kind, floor: S.floor, ...(S.fix && { at: S.fix.at, acc: S.fix.acc, age: now() - S.fix.t }), head, steps, ...extra }); flush();
    $('rlast').hidden = false; $('rlastt').textContent = `${id}. ${MARKS[kind] || (kind === 'photo' ? 'Photo' : 'Position')} saved, floor ${S.floor}`; $('rlabel').value = ''; navigator.vibrate?.(40);
    const at = extra.at || S.fix?.at; if (at) L.marker(inv(at), { icon: icon('rmark', id), interactive: false, keyboard: false }).addTo(routeLayer); if (snap) still(id).catch(() => {}); return m;
  }
  async function photo(f) {
    const t = now(), m = mark('photo', {}, false); try {
      const b = await shrink(f, 1600, 0.82); await bit({ type: 'photo', id: m.id, t, data: await b.arrayBuffer() });
    } catch { note('That photo could not be saved.'); }
  }
  const spot = on => { $('rmain').hidden = on; $('rspot').hidden = !on; $('cross').hidden = !on; App.tapMap = on ? ll => map.panTo(ll) : null; if (on) { map.stop(); map.setView(S.fix ? inv(S.fix.at) : map.getCenter(), Math.max(map.getZoom(), 18.5), { animate: false }); } };
  async function stop() {
    const s = S; s.ending = true; clearInterval(tick); sensors(false); App.onFix = null; log('end'); s.walk.ms = now(); const cam = stopCam(s); $('rmain').innerHTML = '<p>Saving…</p>';
    if (s.rec && s.rec.state !== 'inactive') await new Promise(r => { s.rec.onstop = r; s.rec.stop(); setTimeout(r, 3000); });
    await cam; await s.rec?.last; s.stream?.getTracks().forEach(t => t.stop()); await flush(); await saveWalk(); lock?.release().catch(() => {}); S = null; routeLayer.clearLayers(); show(s.walk.id);
  }
  async function show(id) {
    const w = await tx('walks', 'readonly', s => s.get(id)); if (!w) return open(); sheet('<p>Preparing the file…</p>'); shared = [];
    const p = await pack(w), ok = navigator.canShare?.({ files: [p.file] }), url = URL.createObjectURL(p.file), n = (k, t) => p.count[k] ? `${p.count[k]} ${t}${p.count[k] > 1 ? 's' : ''}` : ''; shared = [p.file, p.small, ...p.video].filter(Boolean);
    sheet(`<div class="top"><div><h2>${esc(w.place)}</h2><span class="small">${new Date(w.t0).toLocaleString()}</span></div><button class="x" data-r="list" aria-label="Back">×</button></div>
    <p>${[clock(p.s.ms), n('mark', 'marker'), n('photo', 'photo'), n('gps', 'position')].filter(Boolean).join(', ')}. ${(p.file.size / 1e6).toFixed(1)} MB.</p>
    ${p.audio.map((b, i) => `<audio controls preload="metadata" src="${URL.createObjectURL(b)}" aria-label="Sound part ${i + 1}"></audio>`).join('') || '<p class="warn">There is no sound in this recording.</p>'}
    <div class="row">${ok ? '<button class="main" data-r="share">Send or save the file</button>' : ''}<a class="btn${ok ? '' : ' main'}" href="${url}" download="${esc(p.file.name)}">Download${p.video.length ? ' everything' : ''}</a></div>
    ${p.video.length ? `<p class="small">The video is inside this file. If it is too big to send, <a href="${URL.createObjectURL(p.small)}" download="${esc(p.small.name)}">download it without the video</a> (${(p.small.size / 1e6).toFixed(1)} MB) and copy the big one to your computer.</p>` : ''}
    ${p.video.map((f, i) => `<h3>Video${p.video.length > 1 ? ' part ' + (i + 1) : ''}, ${Math.max(1, Math.round(f.size / 1e6))} MB</h3><video controls playsinline preload="metadata" src="${URL.createObjectURL(f)}"></video><div class="links"><a class="link" href="${URL.createObjectURL(f)}" download="${esc(f.name)}">Download only this video</a></div>`).join('')}
    <p class="small">Send the file to Claude in your project chat, or copy it to your computer. Keep the recording here until Claude says it arrived.</p><div class="links"><button class="link" data-r="del" data-id="${w.id}">Delete from this phone</button></div>`);
    // the walk on the map, to see at a glance whether the position was any good
    routeLayer.clearLayers(); const g = p.s.events.filter(e => e.k === 'gps' && e.acc <= 60); if (g.length) { L.polyline(g.map(e => inv(e.at)), { color: css('route'), weight: 4, interactive: false }).addTo(routeLayer); fit(g.map(e => e.at)); }
    for (const e of p.s.events) if (e.k === 'mark' && e.at) L.marker(inv(e.at), { icon: icon('rmark', e.id), interactive: false, keyboard: false }).addTo(routeLayer);
  }

  // ---- one zip: walk.json, audio-1.m4a, photos/3.jpg, and the video if there is one
  async function pack(w) {
    const all = await bits(w.id), vid = all.vid, events = all.filter(b => b.type === 'log').flatMap(b => b.rows), labels = {}, gone = new Set(), count = {};
    for (const e of events) { if (e.k === 'label') labels[e.id] = e.label; if (e.k === 'unmark') gone.add(e.id); }
    const ev = events.filter(e => e.k !== 'label' && e.k !== 'unmark' && !(e.k === 'mark' && gone.has(e.id))).map(e => e.k === 'mark' ? { ...e, label: labels[e.id] || '' } : e);
    const photos = all.filter(b => b.type === 'photo' && !gone.has(b.id)); for (const e of ev) count[e.k] = (count[e.k] || 0) + 1; count.photo = photos.length; if (count.mark) count.mark -= ev.filter(e => e.kind === 'photo').length;
    const files = [], audio = [], parts = [];
    w.audio.forEach((a, i) => { const d = all.filter(b => b.type === 'audio' && b.n === i).map(b => b.data); if (!d.length) return; const b = new Blob(d, { type: a.mime }); audio.push(b); const name = `audio-${i + 1}.${/mp4/.test(a.mime) ? 'm4a' : 'webm'}`; parts.push({ file: name, startsAt: a.t0 }); files.push([name, b]); });
    for (const p of photos) files.push([`photos/${p.id}.jpg`, new Blob([p.data])]);
    const stem = fileName(w), video = (w.video || []).map((v, i) => vid[i] && new File(vid[i], `${stem}-video-${i + 1}.${/mp4/.test(v.mime) ? 'mp4' : 'webm'}`, { type: v.mime.split(';')[0] }));
    const s = { about: 'All times (t, startsAt, ms) are milliseconds from the start. at is [longitude, latitude], acc is metres, head is compass degrees, steps is a running count. A photo has the same number as its mark.', version: 1, place: w.place, started: new Date(w.t0).toISOString(), ms: w.ms || ev.at(-1)?.t || 0, audio: parts, video: video.flatMap((f, i) => f ? [{ file: f.name, startsAt: w.video[i].t0 }] : []), device: w.device, events: ev };
    const base = [['walk.json', new Blob([JSON.stringify(s)])], ...files], vids = video.filter(Boolean), make = async (l, n) => new File([await zip(l)], n + '.zip', { type: 'application/zip' });
    return { s, audio, count, video: vids, file: await make([...base, ...vids.map(f => [f.name, f])], stem), small: vids.length ? await make(base, stem + '-no-video') : null };
  }
  const fileName = w => { const d = new Date(w.t0), z = n => String(n).padStart(2, '0'); return `${w.place.replace(/[^\w-]+/g, '-')}-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`; };
  const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  async function zip(files) {   // stored, not compressed: sound and photos are compressed already
    const out = [], dir = []; let at = 0, size = 0;
    for (const [name, blob] of files) {
      const nm = new TextEncoder().encode(name), len = blob.size; let c = -1;
      for (let o = 0; o < len; o += 4e6) { const d = new Uint8Array(await blob.slice(o, o + 4e6).arrayBuffer()); for (let i = 0; i < d.length; i++) c = T[(c ^ d[i]) & 255] ^ (c >>> 8); } c = (c ^ -1) >>> 0;   // in pieces, a video is too big to hold at once
      const h = new DataView(new ArrayBuffer(30)), e = new DataView(new ArrayBuffer(46));
      h.setUint32(0, 0x04034b50, true); e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true);
      for (const [v, o] of [[h, 4], [e, 6]]) { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, c, true); v.setUint32(o + 14, len, true); v.setUint32(o + 18, len, true); v.setUint16(o + 22, nm.length, true); }
      e.setUint32(42, at, true); out.push(h.buffer, nm, blob); dir.push(e.buffer, nm); at += 30 + nm.length + len; size += 46 + nm.length;
    }
    const x = new DataView(new ArrayBuffer(22)); x.setUint32(0, 0x06054b50, true); x.setUint16(8, files.length, true); x.setUint16(10, files.length, true); x.setUint32(12, size, true); x.setUint32(16, at, true);
    return new Blob([...out, ...dir, x.buffer]);
  }

  const twice = {}; const sure = (k, m) => { if (twice[k] > Date.now() - 5000) return true; twice[k] = Date.now(); note(m); return false; };
  const floor = d => { const i = FLOORS.indexOf(S.floor) + d; if (!FLOORS[i]) return; S.floor = FLOORS[i]; $('rfloor').textContent = S.floor; log('floor', { floor: S.floor, steps }); flush(); };
  const act = {
    close() { App.tapShape = null; home(); }, list: () => { routeLayer.clearLayers(); open(); }, show: b => show(b.dataset.id),
    stop() { if (now() < 3000 || sure('stop', 'Press Stop again to finish this recording.')) stop(); }, mic: () => startAudio(), video() { S.video = !S.video; store.set('uos-rec-video', S.video || null); camLabel(); if (S.video) startCam(); else { log('video-off'); stopCam(); } }, up: () => floor(1), down: () => floor(-1),
    mark: b => mark(b.dataset.k), unmark() { log('unmark', { id: S.last.id }); S.last = null; $('rlast').hidden = true; routeLayer.eachLayer(l => { if (l.getElement?.()?.textContent === String(S.marks)) routeLayer.removeLayer(l); }); },
    spot: () => spot(true), nospot: () => spot(false), here() { const c = map.getCenter(); spot(false); mark('here', { at: [+c.lng.toFixed(6), +c.lat.toFixed(6)], acc: 3, age: 0, byHand: true }); },
    async share(b) { const f = shared[b.dataset.n || 0]; try { await navigator.share({ files: [f], title: f.name }); } catch (e) { if (e.name !== 'AbortError') note('Sharing did not work here. Use Download instead.'); } },
    async del(b) { if (!sure('del', 'Press Delete again to remove this recording for good.')) return; const id = b.dataset.id; await tx('walks', 'readwrite', s => s.delete(id)); await tx('bits', 'readwrite', s => { const q = s.index('sid').openCursor(id); q.onsuccess = () => { const c = q.result; if (c) { c.delete(); c.continue(); } }; }); routeLayer.clearLayers(); open(); },
  };
  $('sheet').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) act[b.dataset.r](b); });
  return { open, get busy() { return !!S; } };
})();
