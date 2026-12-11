// Inside a building: spots joined by links, the shortest way between them, and the steps to show.
// No drawing here. Also runs in Node for the tests in ../tests. The file format is explained in README.md.
const Indoor = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js'), L = typeof Lang !== 'undefined' ? Lang : null, T = L ? L.T : (s, v) => v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s;
  const KINDS = { entrance: 'Entrance', stairs: 'Stairs', lift: 'Lift', room: 'Room', turn: 'Corridor or turn', other: 'Other' };
  const UP = { stairs: 1, lift: 1 }, clean = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const ang = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI, diff = (a, b) => ((b - a + 540) % 360) - 180, len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const parts = s => String(s || '').split(/[,;]/).map(x => x.trim()).filter(Boolean).map(x => { const m = x.match(/^([A-Za-z]*)(\d+)\s*(?:-|–|to)\s*\1(\d+)$/); return m ? { pre: m[1].toUpperCase(), a: +m[2], b: +m[3], w: m[2].length } : { one: clean(x) }; });
  // 2 = exactly this room, 1 = in a range such as 101-110, 0 = not here
  function holds(rooms, no) { const n = clean(no), m = n.match(/^([A-Z]*)(\d+)([A-Z]?)$/); let best = 0; for (const p of parts(rooms)) { if (p.one === n) return 2; if (p.w && m && m[1] === p.pre && m[2].length === p.w && +m[2] >= Math.min(p.a, p.b) && +m[2] <= Math.max(p.a, p.b)) best = 1; } return best; }
  const pretty = s => { const l = parts(s).map(p => p.one || T('{a} to {b}', { a: p.pre + String(p.a).padStart(p.w, '0'), b: p.pre + String(p.b).padStart(p.w, '0') })); return T(l.length > 1 || parts(s)[0]?.w ? 'rooms {x}' : 'room {x}', { x: l.join(T(', ')) }); };
  // The first digit of a room number is its floor. 0 or G is the ground floor, B is a basement.
  const floorOf = no => { const m = clean(no).match(/^(?:([GB])\d+|(\d)\d{2,3}[A-Z]?)$/); return !m ? null : m[1] || (m[2] === '0' ? 'G' : m[2]); };
  const level = f => f === 'G' ? 0 : f === 'B' ? -1 : /^B\d/.test(f) ? -f.slice(1) : +f || 0, floorName = f => f === 'G' ? T('the ground floor') : f === 'B' ? T('the basement') : T('floor {f}', { f }), onFloor = f => floorName(f).replace(/^the /, '');

  class Building {
    constructor(d) {
      this.d = d; this.key = C.tight(d.building); this.spots = d.spots || {}; this.adj = {};
      for (const i in this.spots) this.adj[i] = [];
      for (const [a, b] of d.links || []) if (this.spots[a] && this.spots[b]) { this.adj[a].push(b); this.adj[b].push(a); }
      this.floors = [...new Set(Object.values(this.spots).map(s => s.floor))].sort((a, b) => level(a) - level(b));
    }
    p(i) { return C.xy(this.spots[i].at); }
    of(kind) { return Object.keys(this.spots).filter(i => this.spots[i].kind === kind && !this.spots[i].closed); }
    find(no) { const r = Object.keys(this.spots).map(i => [holds(this.spots[i].rooms, no), i]).filter(x => x[0]), top = Math.max(0, ...r.map(x => x[0])); return r.filter(x => x[0] === top).map(x => x[1]); }
    face(i) { const f = this.spots[i].face; return this.spots[f] ? ang(this.p(i), this.p(f)) : null; }   // the way you look when you step out of it, as the next spot's id
    label(i) { const s = this.spots[i]; return (L?.ar && s.name_ar) || s.name || (s.rooms ? pretty(s.rooms) : T({ entrance: 'the entrance', stairs: 'the stairs', lift: 'the lift', turn: 'the corridor' }[s.kind] || 'this point')); }
    tip(i) { const s = this.spots[i]; return (L?.ar && s.note_ar) || s.note || ''; }
    // shortest way from any of these spots to any of those
    route(from, to, { noSteps = false } = {}) {
      const cost = {}, prev = {}, done = {}, ends = new Set(to), ok = i => !this.spots[i].closed; for (const i of from) cost[i] = 0;
      for (;;) {
        let n = null; for (const i in cost) if (!done[i] && (n === null || cost[i] < cost[n])) n = i; if (n === null) return null; done[n] = 1;
        if (ends.has(n)) { const ids = []; for (let i = n; i != null; i = prev[i]) ids.push(i); ids.reverse(); let m = 0, up = 0; ids.forEach((x, k) => { if (k) this.spots[x].floor === this.spots[ids[k - 1]].floor ? m += len(this.p(x), this.p(ids[k - 1])) : up++; }); return { ids, cost: cost[n], length: m, floors: up }; }
        for (const m of this.adj[n]) {
          const a = this.spots[n], b = this.spots[m]; if (!ok(m) || done[m]) continue; const v = a.floor !== b.floor;
          if (v && noSteps && (a.kind === 'stairs' || b.kind === 'stairs')) continue;
          const c = cost[n] + (v ? (a.kind === 'lift' ? 26 : 20) * Math.max(1, Math.abs(level(a.floor) - level(b.floor))) : len(this.p(n), this.p(m)) + 0.5); if (!(cost[m] <= c)) { cost[m] = c; prev[m] = n; }
        }
      }
    }
    // [{icon, text, until, m, note, photo, floor, ids}]
    steps(ids, room) {
      const S = ids.map(i => this.spots[i]), P = ids.map(i => this.p(i)), out = [], last = ids.length - 1; let head = S[0].kind === 'entrance' ? this.face(ids[0]) : null, k = 0;
      const photo = (i, next) => { const l = S[i].photos || [], f = next && l.find(x => x.to === next); return f ? { src: f.src, way: true } : l.find(x => !x.to) ? { src: l.find(x => !x.to).src } : null; };
      const add = (i, o) => out.push({ m: 0, note: this.tip(ids[i]), photo: photo(i, ids[i + 1]), floor: S[i].floor, ids: [ids[i]], ...o });
      while (k < last) {
        const a = S[k], b = S[k + 1];
        if (a.floor !== b.floor) {
          const i = k; while (k < last && S[k].floor !== S[k + 1].floor) k++;
          const up = level(S[k].floor) > level(a.floor); add(i, { icon: up ? '⇧' : '⇩', text: T(a.kind === 'lift' ? up ? 'Take the lift up to {f}' : 'Take the lift down to {f}' : up ? 'Take the stairs up to {f}' : 'Take the stairs down to {f}', { f: floorName(S[k].floor) }), vertical: true, to: S[k].floor }); head = this.face(ids[k]); continue;
        }
        const h = ang(P[k], P[k + 1]), t = head == null ? null : diff(head, h), near = a.name || a.rooms || UP[a.kind] ? this.label(ids[k]) : '', m = len(P[k], P[k + 1]), cur = out.at(-1);
        if (k && t != null && Math.abs(t) < 35 && !a.note && !photo(k, ids[k + 1]) && !cur.vertical) { cur.m += m; cur.ids.push(ids[k + 1]); }
        else {
          const w = t == null || Math.abs(t) < 35 ? '↑' : Math.abs(t) > 150 ? '↓' : t > 0 ? '→' : '←', came = out.at(-1)?.vertical, turn = came ? T(w === '→' ? 'Come out and turn right' : 'Come out and turn left') : T(w === '→' ? 'Turn right' : 'Turn left'), at = x => near && !came ? T('{a} at {x}', { a: x, x: near }) : x, to = { x: this.label(ids[k + 1]) };
          const enter = { x: this.label(ids[k]) }, text = !k && a.kind === 'entrance' ? T(w === '→' ? 'Go in through {x} and turn right' : w === '←' ? 'Go in through {x} and turn left' : 'Go in through {x}', enter)
            : t == null ? came ? T('Come out and walk towards {x}', to) : k ? T('Walk towards {x}', to) : T('From {y}, walk towards {x}', { ...to, y: this.label(ids[0]) })
              : w === '↑' ? came ? T('Come out and go straight on') : near ? T('Go straight on past {x}', { x: near }) : T('Go straight on') : w === '↓' ? at(T('Turn back')) : at(turn);
          add(k, { icon: w, text, m, towards: t == null && !(!k && a.kind === 'entrance'), ids: [ids[k], ids[k + 1]] });
        }
        head = h; k++;
      }
      out.forEach(s => { const e = s.ids.at(-1), x = this.spots[e]; if (!s.vertical && (x.name || x.rooms || UP[x.kind]) && !(s.towards && s.ids.length === 2)) s.until = T('until {x}', { x: this.label(e) }); });
      const z = S[last], exact = room && holds(z.rooms, room) === 2, n = room && clean(room);
      add(last, { icon: '●', text: room ? exact ? T('Room {x} is here', { x: n }) : holds(z.rooms, room) ? T('Room {x} is along here', { x: n }) : T('You are on {f}', { f: floorName(z.floor) }) : T('You are at {x}', { x: this.label(ids[last]) }), until: room && !exact && holds(z.rooms, room) ? T('This part has {x}', { x: pretty(z.rooms) }) : '', photo: photo(last, null), end: true });
      return out;
    }
    // problems worth fixing before it is published
    check() {
      const bad = [], ids = Object.keys(this.spots), ins = this.of('entrance'); if (!ids.length) return ['Nothing is marked yet.'];
      if (!ins.length) return ['There is no entrance yet.'];
      const lost = ids.filter(i => !this.spots[i].closed && !this.route(ins, [i])); if (lost.length) bad.push(`${lost.length === 1 ? 'One spot cannot' : lost.length + ' spots cannot'} be reached from an entrance: ${lost.slice(0, 4).map(i => `${this.label(i)} on ${floorName(this.spots[i].floor)}`).join('; ')}.`);
      return bad;
    }
  }
  // "A3-108", "a3 room 108", "W12-108" (old codes are still printed on some doors), "a3108"
  function ask(by, q) {
    const out = [], get = c => { const t = C.tight(c); return t && (by.get(t) || [...by.values()].find(p => p.hay.wings.includes(t)) || [...by.values()].find(p => p.hay.old === t)); }, put = (c, n) => { const p = get(c); if (p && p.code && !['parking', 'gate'].includes(p.kind) && !out.some(x => x.p === p && x.no === clean(n))) out.push({ p, no: clean(n) }); };
    const s = String(q).trim(), m = s.match(/^(.+?)[\s\-–\/_.,]+(?:room|rm)?[\s.]*([gb]?\d{2,4}[a-z]?)$/i); if (by.has(C.tight(s))) return out;
    if (m) put(m[1], m[2]);
    const t = C.tight(s); if (!m) for (let i = t.length - 3; i > 0; i--) if (/^\d{3,4}[a-z]?$/.test(t.slice(i))) put(t.slice(0, i), t.slice(i));
    return out;
  }
  return { KINDS, Building, ask, floorOf, floorName, onFloor, level, holds, pretty, clean };
})();
if (typeof module !== 'undefined') module.exports = Indoor;
