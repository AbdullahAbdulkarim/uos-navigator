// Data and routing, with no drawing. Also runs in Node for the tests in ../tests.
const Core = (() => {
  const T = typeof Lang !== 'undefined' ? Lang.T : (s, v) => v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s, named = p => typeof Lang !== 'undefined' ? Lang.place(p) : p.title;
  const KX = 111320 * Math.cos(25.29 * Math.PI / 180), KY = 110780;
  const xy = c => [(c[0] - 55.48) * KX, (c[1] - 25.29) * KY], ll = p => [p[0] / KX + 55.48, p[1] / KY + 25.29];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const KINDS = { college: 'College', classrooms: 'Classrooms', admin: 'Administration', library: 'Library', labs: 'Labs or research', student: 'Student centre', food: 'Food', dorm: 'Student housing', housing: 'Staff housing', sports: 'Sports', mosque: 'Mosque', health: 'Hospital or clinic', parking: 'Parking', gate: 'Gate', shop: 'Shop or bank', corridor: 'Covered corridor', service: 'Utility or storage', other: 'Other' };
  const CAMPUS = { main: 'Main campus', arts: 'Fine Arts campus', medical: 'Medical campus' };

  // Useful things people look for. `kinds` are building types that count on their own; in SERVICE the part after - is the exact sort.
  const SERVICES = {
    toilet: { name: 'Toilets', words: 'toilet toilets bathroom bathrooms restroom restrooms washroom washrooms wc دورة المياه حمام حمامات' }, prayer: { name: 'Prayer', kinds: ['mosque'], words: 'prayer pray prayer room mosque masjid musalla مصلى مسجد صلاة' },
    punch: { name: 'Punch in / out', words: 'punch biometric fingerprint attendance sign in sign out clock in بصمة' }, food: { name: 'Food', kinds: ['food'], words: 'food eat restaurant cafeteria canteen cafe coffee lunch مطعم كافتيريا مقهى' },
    parking: { name: 'Parking', kinds: ['parking'], words: 'parking car park مواقف' }, library: { name: 'Libraries', kinds: ['library'], words: 'library libraries books مكتبة' }, health: { name: 'Clinics', kinds: ['health'], words: 'clinic clinics hospital doctor عيادة مستشفى' },
    water: { name: 'Drinking water', words: 'drinking water fountain ماء' }, atm: { name: 'Cash machines', words: 'atm cash machine صراف' }, print: { name: 'Printing', words: 'print printer printing copy طباعة' }, info: { name: 'Help desks', words: 'help desk reception information استعلامات' }, firstaid: { name: 'First aid', words: 'first aid defibrillator aed إسعاف' },
  };
  const SERVICE = { 'toilet-m': 'Men’s toilet', 'toilet-f': 'Women’s toilet', 'toilet-a': 'Accessible toilet', prayer: 'Prayer room', 'prayer-m': 'Men’s prayer room', 'prayer-f': 'Women’s prayer room', punch: 'Punch in / out machine', food: 'Food or coffee', water: 'Drinking water', atm: 'Cash machine', print: 'Printer', info: 'Help desk', firstaid: 'First aid' };
  // the useful thing a search is about, if it is about one
  const service = q => { const n = norm(q).replace(/^(nearest|closest|the) /, ''); if (n.length < 2) return null; const w = k => ' ' + norm(SERVICES[k].name + ' ' + SERVICES[k].words) + ' '; return Object.keys(SERVICES).find(k => w(k).includes(' ' + n + ' ')) || (n.length > 3 && Object.keys(SERVICES).find(k => w(k).includes(' ' + n))) || null; };

  function parseCSV(t) {
    const rows = []; let r = [], c = '', q = false; t = t.replace(/^﻿/, '');
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { r.push(c); c = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; r.push(c); rows.push(r); r = []; c = ''; }
      else c += ch;
    }
    if (c || r.length) { r.push(c); rows.push(r); }
    const cols = (rows.shift() || []).map(s => s.trim());
    return { cols, rows: rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(cols.map((k, i) => [k, (r[i] || '').trim()]))) };
  }
  const toCSV = ({ cols, rows }) => '﻿' + [cols, ...rows.map(r => cols.map(k => r[k] ?? ''))].map(r => r.map(v => /[",\r\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(',')).join('\r\n') + '\r\n';

  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[ً-ٟ̀-ͯـٕٔ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const tight = s => norm(s).replace(/ /g, '');

  // Rows that share a code are one place (C2 has three outlines).
  function places(rows, shapes) {
    const by = new Map();
    for (const r of rows) {
      if (r.status === 'gone' || (!r.code && !r.name) || r.kind === 'corridor') continue;
      const s = shapes[r.id], pin = r.pin_lat && r.pin_lon ? [+r.pin_lon, +r.pin_lat] : null, at = pin || s?.at;
      if (!at || !at.every(isFinite)) continue;
      const key = r.code ? tight(r.code) : r.id;
      let p = by.get(key);
      if (!p) by.set(key, p = { key, ids: [], code: r.code, name: r.name, ar: r.name_ar, old: r.old_code, kind: KINDS[r.kind] ? r.kind : 'other', units: [], check: false, inside: '', wings: [], services: [], through: '', doors: [], sides: [], ats: [], campus: s?.campus || (at[1] > 25.297 ? 'medical' : at[0] > 55.4822 && at[1] > 25.2947 ? 'arts' : 'main') });
      p.ids.push(r.id); p.ats.push(at);
      p.name ||= r.name; p.ar ||= r.name_ar; p.old ||= r.old_code;
      if (/^https:\/\//.test(r.inside_link)) p.inside ||= r.inside_link;
      p.check ||= r.status === 'check';
      if (r.through === 'yes' || r.through === 'no') p.through = r.through;   // whether people can walk through it
      for (const v of (r.services || '').split(';').map(x => x.trim())) if (SERVICE[v] && !p.services.includes(v)) p.services.push(v);
      for (const w of (r.wings || '').split(';').map(x => x.trim())) if (w && !p.wings.includes(w)) p.wings.push(w);   // other codes that mean this place: A3A is just A3
      for (const u of (r.departments || '').split(';').map(x => x.trim())) if (u && !p.units.includes(u)) p.units.push(u);
      if (r.door_lat && r.door_lon) p.doors.push([+r.door_lon, +r.door_lat]);
      else if (s?.doors) p.doors.push(...s.doors);
      else p.sides.push(...(pin ? [pin] : s?.sides?.length ? s.sides : [at]));
    }
    for (const p of by.values()) {
      p.at = p.ats[0]; p.doorKnown = p.doors.length > 0; p.goals = p.doorKnown ? p.doors : p.sides;
      p.title = p.name || (p.code ? 'Building ' + p.code : 'Unnamed building');
      p.hay = { code: tight(p.code), old: tight(p.old), wings: p.wings.map(tight), name: norm(p.name + ' ' + p.ar), rest: norm([p.units.join(' '), KINDS[p.kind], CAMPUS[p.campus]].join(' ')) };
    }
    return by;
  }
  function search(by, q, me) {
    const n = norm(q), t = tight(q); if (!n) return [];
    const words = n.split(' '), out = [];
    for (const p of by.values()) {
      const h = p.hay, all = ' ' + h.name + ' ' + h.rest; let s = 0;
      if (h.code === t || h.wings.includes(t)) s = 100; else if (h.old && h.old === t) s = 90; else if (t.length < 4 && h.code.startsWith(t)) s = 70;
      else if (h.name.startsWith(n)) s = 60; else if (words.every(w => (' ' + h.name).includes(' ' + w))) s = 50;
      else if (words.every(w => all.includes(' ' + w))) s = 40; else if (t.length > 2 && words.every(w => all.includes(w))) s = 20;
      if (s) out.push([s, me ? dist(xy(me), xy(p.at)) : 0, p]);
    }
    const num = p => p.code.replace(/\d+/g, d => d.padStart(3, '0')) || '~';
    return out.sort((a, b) => b[0] - a[0] || a[1] - b[1] || (num(a[2]) < num(b[2]) ? -1 : 1)).map(x => x[2]);
  }

  // ---- routing
  class Walk {
    constructor(d) {
      this.p = d.nodes.map(xy); this.e = d.edges; this.adj = d.nodes.map(() => []);
      d.edges.forEach(([a, b, c, st]) => { const l = dist(this.p[a], this.p[b]); this.adj[a].push([b, l, c, st]); this.adj[b].push([a, l, c, st]); });
    }
    // ---- ways that are not on the map: through buildings, and under the shades of car parks (data/cuts.json)
    node(q) { this.p.push(q); this.adj.push([]); return this.p.length - 1; }
    edge(a, b, c, st, via, add = 0) { const l = dist(this.p[a], this.p[b]); this.adj[a].push([b, l, c, st, via, add]); this.adj[b].push([a, l, c, st, via, add]); }
    // joins node n to edge i, at the point of the edge closest to it
    tie(n, i, via, add) {
      const [a, b, c, st] = this.e[i], A = this.p[a], B = this.p[b], dx = B[0] - A[0], dy = B[1] - A[1], q = this.p[n], t = Math.max(0, Math.min(1, ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / (dx * dx + dy * dy || 1)));
      const on = (this.on ||= new Map()).get(i) || [[0, a], [1, b]], m = this.node([A[0] + dx * t, A[1] + dy * t]); on.push([t, m]); on.sort((x, y) => x[0] - y[0]); this.on.set(i, on);
      const k = on.findIndex(x => x[1] === m); for (const o of [on[k - 1], on[k + 1]]) if (o) this.edge(m, o[1], c, st); this.edge(n, m, 1, 0, via, add);
    }
    path(a, b, mid, via) { let x = a; for (const c of mid) { const y = this.node(xy(c)); this.edge(x, y, 1, 3, via); x = y; } this.edge(x, b, 1, 3, via); }
    // mapped: ids of buildings whose real inside is known, which need no guess
    cuts(d, mapped = new Set()) {
      for (const s of d.through) { if (mapped.has(s.id)) continue; const via = { in: s.id }, n = s.gates.map(([q, i]) => { const k = this.node(xy(q)); this.tie(k, i, via, 5); return k; }); for (const [i, j, mid] of s.ways) this.path(n[i], n[j], mid, via); }
      for (const s of d.shade) { const via = { shade: true }; let was = null; for (const [q, i] of s) { const n = this.node(xy(q)); if (i >= 0) this.tie(n, i, via, 0); if (was != null) this.edge(was, n, 1, 4, via); was = n; } }
    }
    // a building with an inside map: the real corridors between its entrances
    through(id, b) { const via = { in: id, known: true }, e = b.of('entrance'), n = e.map(i => { const k = this.node(xy(b.spots[i].at)); this.tie(k, this.snap(b.spots[i].at, 1)[0].i, via, 5); return k; }); e.forEach((x, i) => e.slice(i + 1).forEach((y, j) => { const r = b.route([x], [y]); if (r) this.path(n[i], n[i + j + 1], r.ids.slice(1, -1).map(k => b.spots[k].at), via); })); }
    // nearest points on the network: the closest one, and others almost as close
    snap(c, max = 3) {
      const q = xy(c), all = [];
      this.e.forEach(([a, b, k], i) => {
        const A = this.p[a], B = this.p[b], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / L2)), P = [A[0] + dx * t, A[1] + dy * t];
        all.push({ i, t, P, d: dist(q, P) });
      });
      all.sort((x, y) => x.d - y.d);
      return all.slice(0, max).filter(x => x.d <= all[0].d + 8);
    }
    // from, to: lists of [lon, lat]. Returns the cheapest walk between any pair, or null.
    // allow(via) says whether a building can be walked through: 2 yes, 1 nobody has checked, 0 no. cut: also use the unchecked ones and the shades.
    route(from, to, { noSteps = false, cut = false, allow = () => 0 } = {}) {
      const OFF = 1.5, N = this.p.length, may = new Map(), w = (l, c, st) => l * c * (st === 1 && noSteps ? 60 : 1) * (cut && st > 1 ? 0.8 : 1);
      const open = v => { if (!v) return true; if (v.shade) return cut; let a = may.get(v); if (a === undefined) may.set(v, a = allow(v)); return a === 2 || (a === 1 && cut && !noSteps); };
      const S = from.flatMap(c => this.snap(c).map(s => ({ ...s, c }))), T = to.flatMap(c => this.snap(c).map(s => ({ ...s, c })));
      if (!S.length || !T.length) return null;
      const cost = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), src = new Int32Array(N).fill(-1), pe = new Array(N), done = new Uint8Array(N), heap = [];
      const push = (k, n) => { let i = heap.length; heap.push([k, n]); while (i) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
      const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let j = 2 * i + 1; if (j >= heap.length) break; if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++; if (heap[i][0] <= heap[j][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } } return r; };
      let best = Infinity, fin = null;
      S.forEach((s, si) => {
        const [a, b, c, st] = this.e[s.i], l = dist(this.p[a], this.p[b]);
        [[a, s.t], [b, 1 - s.t]].forEach(([n, f]) => { const k = s.d * OFF + w(l * f, c, st); if (k < cost[n]) { cost[n] = k; src[n] = si; prev[n] = -1; push(k, n); } });
        for (const g of T) if (g.i === s.i) { const k = (s.d + g.d) * OFF + w(l * Math.abs(s.t - g.t), c, st); if (k < best) { best = k; fin = { s, g, n: -1 }; } }
      });
      const ends = new Map();
      for (const g of T) { const [a, b, c, st] = this.e[g.i], l = dist(this.p[a], this.p[b]); [[a, g.t], [b, 1 - g.t]].forEach(([n, f]) => { const x = ends.get(n) || []; x.push([g.d * OFF + w(l * f, c, st), g]); ends.set(n, x); }); }
      while (heap.length) {
        const [k, n] = pop(); if (done[n]) continue; if (k >= best) break; done[n] = 1;
        for (const [x, g] of ends.get(n) || []) if (k + x < best) { best = k + x; fin = { g, n }; }
        for (const e of this.adj[n]) { if (e[4] && !open(e[4])) continue; const m = e[0], v = k + w(e[1], e[2], e[3]) + (e[5] || 0); if (v < cost[m]) { cost[m] = v; prev[m] = n; pe[m] = e; src[m] = src[n]; push(v, m); } }
      }
      if (!fin) return null;
      const mid = []; for (let n = fin.n; n >= 0; n = prev[n]) mid.push(n); mid.reverse();
      const s = fin.s || S[src[fin.n]];
      const raw = [[xy(s.c)], [s.P], ...mid.map((n, i) => [this.p[n], i ? pe[n] : null]), [fin.g.P], [xy(fin.g.c)]], keep = raw.filter((p, i, a) => !i || dist(p[0], a[i - 1][0]) > 0.3), pts = keep.map(x => x[0]);
      // stretches inside a building or under a shade: pts[a] to pts[b]
      const via = [], cover = mid.reduce((m, n, i) => m + (i && pe[n][3] > 1 ? pe[n][1] : 0), 0); keep.forEach(([, e], i) => { const v = e?.[4]; if (!v || !i) return; const l = via.at(-1); if (l && (l.v === v || (v.shade && l.v.shade)) && l.b === i - 1) l.b = i; else via.push({ v, a: i - 1, b: i }); });
      const flags = new Set([this.e[s.i][3], this.e[fin.g.i][3]]);   // 1 stairs, 2 covered corridor
      mid.forEach((n, i) => { if (i) flags.add(pe[n][3]); });
      return { pts, via, cover, cost: best, steps: flags.has(1), corridor: flags.has(2), line: pts.map(ll), length: len(pts), to: fin.g.c, gapStart: s.d, gapEnd: fin.g.d };
    }
  }
  const len = pts => pts.reduce((s, p, i) => i ? s + dist(p, pts[i - 1]) : 0, 0);
  const minutes = m => Math.max(1, Math.round(m / 75));   // 4.5 km/h
  const mins = m => T('{n} min', { n: minutes(m) });
  const metres = m => m < 1000 ? (m < 50 ? Math.max(5, Math.round(m / 5) * 5) : Math.round(m / 10) * 10) + ' ' + T('m') : (m / 1000).toFixed(1) + ' ' + T('km');

  function thin(p, tol) {   // Douglas-Peucker
    if (p.length < 3) return p; const a = p[0], b = p.at(-1), L = dist(a, b) || 1e-9; let m = 0, k = 0;
    for (let i = 1; i < p.length - 1; i++) { const d = L < 1 ? dist(p[i], a) : Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / L; if (d > m) { m = d; k = i; } }
    return m <= tol ? [a, b] : [...thin(p.slice(0, k + 1), tol).slice(0, -1), ...thin(p.slice(k), tol)];
  }
  // steps to read. who(via) names the building a stretch goes through.
  function turns(route, by, dest, who = () => null) {
    const cut = (route.via || []).filter(x => x.v.in || len(route.pts.slice(x.a, x.b + 1)) > 15), ends = [...new Set([0, ...cut.flatMap(x => [x.a, x.b]), route.pts.length - 1])].sort((a, b) => a - b), p = [], mark = new Map();
    ends.forEach((e, i) => { if (!i) return; const part = thin(route.pts.slice(ends[i - 1], e + 1), 6); p.push(...(i > 1 ? part.slice(1) : part)); const go = cut.find(x => x.a === e), end = cut.find(x => x.b === e); if (e < route.pts.length - 1 && (go || end)) mark.set(p.length - 1, { go, end }); });
    const out = []; if (p.length < 2) return out;
    const ang = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI, diff = (a, b) => ((b - a + 540) % 360) - 180;
    const label = x => x.code && tight(x.title) !== tight(x.code) ? x.code + T(', ') + named(x) : named(x);
    const marks = [...by.values()].filter(x => x !== dest && x.name && x.kind !== 'parking'); let said = null;
    const near = q => { let m = null, d = 45; for (const x of marks) for (const a of [...x.goals, ...x.ats]) { const k = dist(xy(a), q); if (k < d) { d = k; m = x; } } return m; };
    const dir = ['Head north', 'Head north-east', 'Head east', 'Head south-east', 'Head south', 'Head south-west', 'Head west', 'Head north-west'][Math.round(((ang(p[0], p[1]) + 360) % 360) / 45) % 8];
    let head = ang(p[0], p[1]); out.push({ icon: '↑', text: T(dir), m: dist(p[0], p[1]) });
    for (let i = 1; i < p.length - 1; i++) {
      const L = dist(p[i], p[i + 1]), a = ang(p[i], p[i + 1]), t = diff(head, a), last = out.at(-1), k = mark.get(i), icon = Math.abs(t) < 35 ? '↑' : t > 0 ? '→' : '←';
      if (k) {
        const x = k.go && k.go.v.in && who(k.go.v), y = k.end?.v.in && who(k.end.v); head = a;
        out.push({ icon, text: k.go ? k.go.v.in ? T('Go in and walk through {x}', { x: x ? label(x) : T('the building') }) : T('Walk under the car park shades') : k.end.v.in ? T('Come out of {x}', { x: y ? label(y) : T('the building') }) : T('Leave the car park shades'), m: L }); continue;
      }
      if (L < 12 && i < p.length - 2) { last.m += L; continue; }   // ignore little kinks, judge the turn after them
      head = a;
      if (Math.abs(t) < 35) { last.m += L; continue; }
      const sharp = Math.abs(t) > 130, b = near(p[i]), turn = T(t > 0 ? sharp ? 'Turn sharp right' : 'Turn right' : sharp ? 'Turn sharp left' : 'Turn left');
      out.push({ icon, text: b && b !== said ? T('{a} by {x}', { a: turn, x: label(b) }) : turn, m: L }); said = b || said;
    }
    out.push({ icon: '●', text: dest ? T('Arrive at {x}', { x: label(dest) }) : T('Arrive'), m: 0 });
    return out;
  }
  // where a position falls along a route
  function along(route, c) {
    const q = xy(c), p = route.pts; let best = { off: Infinity, left: 0 }, run = 0;
    for (let i = 1; i < p.length; i++) {
      const A = p[i - 1], B = p[i], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1e-9, t = Math.max(0, Math.min(1, ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / (L * L)));
      const d = dist(q, [A[0] + dx * t, A[1] + dy * t]); if (d < best.off) best = { off: d, left: route.length - run - L * t }; run += L;
    }
    return best;
  }
  // is a position inside an outline
  const within = (c, ring) => { let o = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [x, y] = ring[i], [X, Y] = ring[j]; if ((y > c[1]) !== (Y > c[1]) && c[0] < (X - x) * (c[1] - y) / (Y - y) + x) o = !o; } return o; };
  return { within, mins, xy, SERVICES, SERVICE, service, KINDS, CAMPUS, parseCSV, toCSV, norm, tight, places, search, Walk, turns, along, minutes, metres, dist: (a, b) => dist(xy(a), xy(b)) };
})();
if (typeof module !== 'undefined') module.exports = Core;
