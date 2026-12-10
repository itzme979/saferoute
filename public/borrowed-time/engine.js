/* Borrowed Time: deterministic simulation.
 * Fixed 60 Hz ticks, no DOM, no randomness. The same file runs in the browser
 * and in Node (scripts/borrowed-time-check.mjs replays a solution for every level).
 * Ghosts replay Wren's recorded inputs with the same physics, so a ghost does
 * exactly what she did for as long as the world lets it.
 */
(function (root) {
  'use strict';

  const TS = 30;              // tile size in px
  const BW = 18, BH = 28;     // body size (Wren and ghosts)
  const G = 0.55, JUMP = 9.2, MAXF = 10, CUT = 3.5;
  const SPEED = 3.0, ACC = 0.6, DEC = 0.8, AIRACC = 0.45;
  const COYOTE = 6, JBUF = 6;
  const MAXHIST = 600;        // 10 seconds of rewind
  const RW_SPEED = 2;         // ticks undone per frame while R is held
  const MIN_GHOST = 12;       // shorter rewinds leave no ghost
  const MAX_GHOSTS = 3;
  const EXIT_DWELL = 18;

  const IN_L = 1, IN_R = 2, IN_J = 4, IN_RW = 8;

  function ov(ax, ay, aw, ah, b) {
    return ax < b.x + b.w && ax + aw > b.x && ay < b.y + b.h && ay + ah > b.y;
  }

  /* ---------- level parsing ---------- */
  function parseLevel(def) {
    const rows = def.map;
    const ih = rows.length;
    const iw = Math.max.apply(null, rows.map(r => r.length));
    const W = iw + 2, H = ih + 2;
    const grid = new Uint8Array(W * H); // 0 empty, 1 solid, 2 one-way
    const ch = [];
    for (let y = 0; y < H; y++) {
      ch.push([]);
      for (let x = 0; x < W; x++) {
        let c = '#';
        if (y > 0 && y < H - 1 && x > 0 && x < W - 1) c = rows[y - 1][x - 1] || '.';
        ch[y].push(c);
      }
    }
    const L = {
      def, W, H, grid, pw: W * TS, ph: H * TS,
      plates: [], doors: [], books: [], exit: null, start: null, second: null,
      checkpoints: [], pends: [], toll: 0, cycle: 0, hollow: null,
    };
    const solidAt = (x, y) => x < 0 || y < 0 || x >= W || y >= H || ch[y][x] === '#';
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = ch[y][x];
        const px = x * TS, py = y * TS;
        if (c === '#') grid[y * W + x] = 1;
        else if (c === '=') grid[y * W + x] = 2;
        else if (c === 'W') L.start = { x: px + (TS - BW) / 2, y: py + TS - BH };
        else if (c === 'E') {
          const up = solidAt(x, y - 1) && !solidAt(x, y + 1);
          L.exit = up ? { x: px + 4, y: py, w: TS - 8, h: TS * 2, inv: true }
                      : { x: px + 4, y: py - TS, w: TS - 8, h: TS * 2, inv: false };
        } else if (c === 's') L.second = { x: px + 7, y: py + 7, w: TS - 14, h: TS - 14 };
        else if (c === 'c') L.checkpoints.push({ x: px, y: py, w: TS, h: TS, sx: px + (TS - BW) / 2, sy: py + TS - BH });
        else if (c === 'k') L.books.push({ x: px, y: py });
        else if (c >= 'a' && c <= 'd') {
          const inv = solidAt(x, y - 1) && !solidAt(x, y + 1);
          L.plates.push({ id: c, x: px, y: py, w: TS, h: TS, inv });
        } else if (c >= 'A' && c <= 'D') {
          if (y > 0 && ch[y - 1][x] === c) continue; // part of a door above
          let h = 1;
          while (y + h < H && ch[y + h][x] === c) h++;
          L.doors.push({ id: c.toLowerCase(), x: px, y: py, w: TS, h: h * TS, top: solidAt(x, y - 1) || !solidAt(x, y + h) });
        }
      }
    }
    if (!L.start) throw new Error('level without W: ' + def.name);
    (def.pends || []).forEach(p => {
      L.pends.push({
        px: (p.x + 1) * TS, py: (p.y + 1) * TS, len: p.len * TS,
        amp: p.amp * Math.PI / 180, per: Math.round(p.period * 60), ph: p.phase || 0, w: (p.w || 3) * TS,
      });
    });
    if (def.toll) L.toll = Math.round(def.toll * 60);
    L.cycle = L.toll ? L.toll * 2 : (L.pends.length ? L.pends[0].per : 0);
    if (def.hollow) L.hollow = Object.assign({ speed: 0.25, gap: 12, delay: 120 }, def.hollow);
    return L;
  }

  function pendPos(p, t) {
    const th = p.amp * Math.sin(2 * Math.PI * (t / p.per + p.ph));
    const cx = p.px + p.len * Math.sin(th);
    const top = p.py + p.len * Math.cos(th);
    return { cx, top, th, x: cx - p.w / 2, y: top, w: p.w, h: 12 };
  }

  function newBody(x, y) {
    return { x, y, vx: 0, vy: 0, px: x, py: y, gt: 0, gi: 0, coy: 0, jb: 0, jh: false, face: 1, inp: 0 };
  }
  function cb(b) {
    return { x: b.x, y: b.y, vx: b.vx, vy: b.vy, px: b.px, py: b.py, gt: b.gt, gi: b.gi,
      coy: b.coy, jb: b.jb, jh: b.jh, face: b.face, inp: b.inp };
  }
  function setb(d, s) { for (const k in s) d[k] = s[k]; }

  /* ---------- game ---------- */
  function Game(def, opts) {
    this.def = def;
    this.L = parseLevel(def);
    this.opts = opts || {};
    this.secondTaken = !!this.opts.secondTaken;
    this.events = [];
    this.reset();
  }

  Game.prototype.reset = function () {
    const L = this.L;
    this.t = 0;
    this.wren = newBody(L.start.x, L.start.y);
    this.ghosts = [];
    this.nextId = 1;
    this.books = L.books.map(b => ({ x: b.x, y: b.y, w: TS, h: TS, s: 0, vy: 0 }));
    this.doors = L.doors.map(d => ({ d, open: 0, grace: 0 }));
    this.pressed = L.plates.map(() => false);
    this.hist = [];
    this.inputs = [];
    this.rw = -1;
    this.done = false;
    this.atExit = 0;
    this.caught = false;
    this.cp = -1;
    this.rewinds = 0;
    this.ghostsMade = 0;
    this.hy = L.hollow ? this.wren.y + BH + L.hollow.gap * TS : 0;
    this.hon = false;
    this.moved = false;
    this.pp = L.pends.map(p => ({ prev: pendPos(p, 0), cur: pendPos(p, 0) }));
  };

  /* Called after the Hollow Hour catches Wren: back to the last lantern, nothing else lost. */
  Game.prototype.respawn = function () {
    const L = this.L;
    const c = this.cp >= 0 ? L.checkpoints[this.cp] : null;
    this.wren = newBody(c ? c.sx : L.start.x, c ? c.sy : L.start.y);
    this.ghosts = [];
    this.hist.length = 0; this.inputs.length = 0; this.rw = -1;
    this.caught = false;
    this.hy = this.wren.y + BH + TS * 9;
    this.hon = false; this.moved = false; this.hdelay = this.t + 90;
  };

  Game.prototype.gdirAt = function (t) {
    return this.L.toll && (Math.floor(t / this.L.toll) % 2 === 1) ? -1 : 1;
  };
  Object.defineProperty(Game.prototype, 'gdir', { get() { return this.gdirAt(this.t); } });

  Game.prototype.ghostById = function (id) {
    for (const g of this.ghosts) if (g.id === id) return g;
    return null;
  };

  Game.prototype.snap = function () {
    return {
      t: this.t,
      w: cb(this.wren),
      g: this.ghosts.map(g => ({ id: g.id, b: cb(g.b), i: g.i, loops: g.loops })),
      bk: this.books.map(b => [b.s, b.y, b.vy]),
      d: this.doors.map(d => [d.open, d.grace]),
      pr: this.pressed.slice(),
      h: [this.hy, this.hon, this.moved],
    };
  };

  Game.prototype.restore = function (s) {
    this.t = s.t;
    setb(this.wren, s.w);
    for (const gs of s.g) {
      const g = this.ghostById(gs.id);
      if (g) { setb(g.b, gs.b); g.i = gs.i; g.loops = gs.loops; }
    }
    s.bk.forEach((v, i) => { const b = this.books[i]; b.s = v[0]; b.y = v[1]; b.vy = v[2]; });
    s.d.forEach((v, i) => { this.doors[i].open = v[0]; this.doors[i].grace = v[1]; });
    this.pressed = s.pr.slice();
    this.hy = s.h[0]; this.hon = s.h[1]; this.moved = s.h[2];
    this.pp = this.L.pends.map(p => ({ prev: pendPos(p, s.t - 1), cur: pendPos(p, s.t) }));
  };

  /* Seconds of rewind available right now (0..10). */
  Game.prototype.rewindLeft = function () {
    return (this.rw >= 0 ? this.rw : this.hist.length) / 60;
  };

  Game.prototype.step = function (input) {
    this.events.length = 0;
    if (this.done || this.caught) return this.events;
    if (input & IN_RW) { this.rewindStep(); return this.events; }
    if (this.rw >= 0) this.finishRewind();
    this.hist.push(this.snap());
    this.inputs.push(input & 7);
    if (this.hist.length > MAXHIST) { this.hist.shift(); this.inputs.shift(); }
    this.tick(input & 7);
    return this.events;
  };

  Game.prototype.rewindStep = function () {
    if (this.rw < 0) {
      if (!this.hist.length) { this.events.push('rwempty'); return; }
      this.rw = this.hist.length;
      this.events.push('rwstart');
    }
    if (this.rw === 0) { this.events.push('rwempty'); return; }
    this.rw = Math.max(0, this.rw - RW_SPEED);
    this.restore(this.hist[this.rw]);
    this.events.push('rewinding');
  };

  Game.prototype.finishRewind = function () {
    const c = this.rw;
    this.rw = -1;
    const n = this.inputs.length - c;
    this.events.push('rwend');
    if (n < MIN_GHOST) { this.hist.length = c; this.inputs.length = c; return; }
    const tape = Uint8Array.from(this.inputs.slice(c));
    const start = cb(this.hist[c].w);
    start.px = start.x; start.py = start.y;
    const cyc = this.L.cycle;
    const len = cyc ? Math.ceil(n / cyc) * cyc : n;
    if (this.ghosts.length >= MAX_GHOSTS) {
      const old = this.ghosts.shift();
      this.releaseRiders(old.id);
      this.events.push('replace');
    }
    const g = { id: this.nextId++, tape, len, start, b: cb(start), i: 0, loops: 0, born: this.t, n: this.ghostsMade++ };
    this.ghosts.push(g);
    this.hist.length = 0; this.inputs.length = 0;
    this.rewinds++;
    this.events.push('ghost');
  };

  /* A thawing book thaws every frozen book it touches: a stack falls together. */
  Game.prototype.thaw = function (bk) {
    bk.s = 1; bk.vy = 0;
    for (const o of this.books) {
      if (o.s === 0 && ov(bk.x - 1, bk.y - 1, TS + 2, TS + 2, o)) this.thaw(o);
    }
  };

  Game.prototype.releaseRiders = function (id) {
    const all = this.ghosts.map(g => g.b).concat([this.wren]);
    for (const b of all) if (b.gt === 3 && b.gi === id) b.gt = 0;
  };

  /* ---------- collision ---------- */
  Game.prototype.solids = function (x, y, w, h, out) {
    const L = this.L;
    out.length = 0;
    const x0 = Math.max(0, Math.floor(x / TS)), x1 = Math.min(L.W - 1, Math.floor((x + w) / TS));
    const y0 = Math.max(0, Math.floor(y / TS)), y1 = Math.min(L.H - 1, Math.floor((y + h) / TS));
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (L.grid[ty * L.W + tx] === 1) out.push({ x: tx * TS, y: ty * TS, w: TS, h: TS });
    }
    for (const d of this.doors) { const r = this.doorRect(d, d.open); if (r) out.push(r); }
    for (const b of this.books) if (b.s === 0 || b.s === 2) out.push(b);
    return out;
  };

  Game.prototype.doorRect = function (d, open) {
    const sh = d.d.h * (1 - open);
    if (sh < 1) return null;
    return d.d.top ? { x: d.d.x, y: d.d.y, w: d.d.w, h: sh } : { x: d.d.x, y: d.d.y + d.d.h - sh, w: d.d.w, h: sh };
  };

  const tmp = [];
  Game.prototype.moveX = function (b, dx) {
    if (!dx) return false;
    let x = b.x + dx, hit = false;
    const sx = Math.min(b.x, x), sw = Math.abs(dx) + BW;
    for (const r of this.solids(sx, b.y, sw, BH, tmp)) {
      if (ov(x, b.y, BW, BH, r) && !ov(b.x, b.y, BW, BH, r)) {
        if (dx > 0) x = Math.min(x, r.x - BW); else x = Math.max(x, r.x + r.w);
        hit = true;
      }
    }
    b.x = x;
    return hit;
  };

  Game.prototype.moveY = function (b, dy, g, selfId) {
    if (!dy) return;
    const oy = b.y;
    let ny = oy + dy;
    let land = null;        // {y, gt, gi}
    let bonk = false;
    const down = dy * g > 0; // moving along gravity
    const sy = Math.min(oy, ny), sh = Math.abs(dy) + BH;
    for (const r of this.solids(b.x, sy, BW, sh, tmp)) {
      if (ov(b.x, ny, BW, BH, r) && !ov(b.x, oy, BW, BH, r)) {
        const cy = dy > 0 ? r.y - BH : r.y + r.h;
        if (dy > 0 ? cy < ny : cy > ny) {
          ny = cy;
          if (down) land = { gt: 1, gi: 0 }; else { bonk = true; land = null; }
        }
      }
    }
    if (down) {
      const consider = (surfPrev, surfCur, x, w, gt, gi) => {
        if (b.x + BW <= x || b.x >= x + w) return;
        if (g > 0) {
          const ob = oy + BH, nb = ny + BH;
          if (ob <= Math.max(surfPrev, surfCur) + 0.5 && nb >= surfCur && surfCur - BH <= ny + 1e-9) {
            ny = surfCur - BH; land = { gt, gi };
          }
        } else {
          if (oy >= Math.min(surfPrev, surfCur) - 0.5 && ny <= surfCur && surfCur >= ny - 1e-9) {
            ny = surfCur; land = { gt, gi };
          }
        }
      };
      // one-way tiles
      const L = this.L;
      const x0 = Math.floor(b.x / TS), x1 = Math.floor((b.x + BW - 0.01) / TS);
      const y0 = Math.max(0, Math.floor(Math.min(oy, ny) / TS)), y1 = Math.min(L.H - 1, Math.floor((Math.max(oy, ny) + BH) / TS));
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        if (L.grid[ty * L.W + tx] === 2) {
          const s = g > 0 ? ty * TS : ty * TS + TS;
          consider(s, s, tx * TS, TS, 1, 0);
        }
      }
      if (g > 0) {
        this.pp.forEach((p, i) => consider(p.prev.top, p.cur.top, p.cur.x, p.cur.w, 2, i));
      }
      for (const gh of this.ghosts) {
        if (gh.id === selfId) continue;
        const ob = gh.b;
        if (g > 0) consider(ob.py, ob.y, ob.x, BW, 3, gh.id);
        else consider(ob.py + BH, ob.y + BH, ob.x, BW, 3, gh.id);
      }
    }
    b.y = ny;
    if (land) { b.gt = land.gt; b.gi = land.gi; b.vy = 0; }
    else if (bonk) b.vy = 0;
  };

  Game.prototype.stepBody = function (b, inp, g, selfId) {
    b.px = b.x; b.py = b.y; b.inp = inp;
    const onG = b.gt !== 0;
    // carried by what she stands on
    if (b.gt === 2) {
      const p = this.pp[b.gi];
      this.moveX(b, p.cur.cx - p.prev.cx);
      if (g > 0) b.y = p.cur.top - BH;
    } else if (b.gt === 3) {
      const s = this.ghostById(b.gi);
      if (s) { this.moveX(b, s.b.x - s.b.px); b.y += s.b.y - s.b.py; }
    }
    const dir = ((inp & IN_R) ? 1 : 0) - ((inp & IN_L) ? 1 : 0);
    if (dir) b.face = dir;
    const target = dir * SPEED;
    const a = onG ? (dir ? ACC : DEC) : AIRACC;
    if (b.vx < target) b.vx = Math.min(target, b.vx + a);
    else if (b.vx > target) b.vx = Math.max(target, b.vx - a);
    const jp = !!(inp & IN_J) && !b.jh;
    b.jh = !!(inp & IN_J);
    if (jp) b.jb = JBUF; else if (b.jb > 0) b.jb--;
    if (onG) b.coy = COYOTE; else if (b.coy > 0) b.coy--;
    let jumped = false;
    if (b.jb > 0 && b.coy > 0) {
      b.vy = -JUMP * g; b.jb = 0; b.coy = 0; b.gt = 0; jumped = true;
    } else if (!b.jh && b.vy * g < -CUT) b.vy = -CUT * g;
    b.vy += G * g;
    if (b.vy * g > MAXF) b.vy = MAXF * g;
    if (this.moveX(b, b.vx)) b.vx = 0;
    const was = onG && !jumped;
    b.gt = 0;
    this.moveY(b, b.vy, g, selfId);
    if (selfId === 0) {
      if (jumped) this.events.push('jump');
      if (!was && b.gt) this.events.push('land');
    }
  };

  Game.prototype.tick = function (inp) {
    const L = this.L;
    const g = this.gdirAt(this.t);
    const t1 = this.t + 1;
    this.pp = L.pends.map(p => ({ prev: pendPos(p, this.t), cur: pendPos(p, t1) }));
    if (inp) this.moved = true;

    for (const gh of this.ghosts) {
      const gi = gh.i < gh.tape.length ? gh.tape[gh.i] : 0;
      this.stepBody(gh.b, gi, g, gh.id);
      gh.i++;
      if (gh.i >= gh.len) {
        this.releaseRiders(gh.id);
        setb(gh.b, gh.start);
        gh.b.px = gh.b.x; gh.b.py = gh.b.y;
        gh.i = 0; gh.loops++;
        this.events.push('loop');
      }
    }
    this.stepBody(this.wren, inp, g, 0);

    // books: ghosts carry time, and time thaws what it touches
    for (const bk of this.books) {
      if (bk.s !== 0) continue;
      for (const gh of this.ghosts) {
        if (ov(gh.b.x - 1, gh.b.y - 1, BW + 2, BH + 2, bk)) { this.thaw(bk); this.events.push('thaw'); break; }
      }
    }
    // falling books move lowest-first, so a stack lands one on another
    const falling = this.books.filter(bk => bk.s === 1).sort((p, q) => (q.y - p.y) * g);
    for (const bk of falling) {
      bk.vy += G * g;
      if (Math.abs(bk.vy) > MAXF) bk.vy = MAXF * g;
      const ny = bk.y + bk.vy;
      let stop = null;
      bk.s = 3; // exclude itself while it looks for something to land on
      for (const r of this.solids(bk.x + 1, Math.min(bk.y, ny), TS - 2, TS + Math.abs(bk.vy), tmp)) {
        if (r === bk) continue;
        if (ov(bk.x + 1, ny, TS - 2, TS, r) && !ov(bk.x + 1, bk.y, TS - 2, TS, r)) {
          const cy = bk.vy > 0 ? r.y - TS : r.y + r.h;
          if (stop === null || (bk.vy > 0 ? cy < stop : cy > stop)) stop = cy;
        }
      }
      if (stop !== null) {
        bk.y = stop; bk.vy = 0; bk.s = 2; this.events.push('thud');
        const w = this.wren;
        if (ov(w.x, w.y, BW, BH, bk)) {
          const ty = g > 0 ? bk.y - BH : bk.y + TS;
          const clear = this.solids(w.x, ty, BW, BH, tmp).every(r => r === bk || !ov(w.x, ty, BW, BH, r));
          if (clear) w.y = ty;
        }
      } else { bk.y = ny; bk.s = 1; }
    }

    // plates
    const bodies = this.ghosts.map(gh => gh.b).concat([this.wren]);
    L.plates.forEach((p, i) => {
      const r = { x: p.x + 4, y: p.y, w: p.w - 8, h: p.h };
      let on = bodies.some(b => ov(b.x, b.y, BW, BH, r));
      if (!on) on = this.books.some(bk => bk.s !== 0 && ov(bk.x + 2, bk.y, TS - 4, TS, r));
      if (on !== this.pressed[i]) this.events.push(on ? 'press' : 'unpress');
      this.pressed[i] = on;
    });

    // doors
    for (const d of this.doors) {
      const want = L.plates.some((p, i) => p.id === d.d.id && this.pressed[i]);
      if (want) d.grace = 20; else if (d.grace > 0) d.grace--;
      if (d.grace > 0) {
        if (d.open === 0) this.events.push('door');
        d.open = Math.min(1, d.open + 0.07);
      } else if (d.open > 0) {
        const n = Math.max(0, d.open - 0.035);
        const r = this.doorRect(d, n);
        if (!r || !bodies.some(b => ov(b.x, b.y, BW, BH, r))) {
          d.open = n;
          if (n === 0) this.events.push('doorshut');
        }
      }
    }

    const w = this.wren;
    if (L.second && !this.secondTaken && ov(w.x, w.y, BW, BH, L.second)) { this.secondTaken = true; this.events.push('second'); }
    L.checkpoints.forEach((c, i) => {
      if (i !== this.cp && ov(w.x, w.y, BW, BH, c) && (this.cp < 0 || c.y < L.checkpoints[this.cp].y)) { this.cp = i; this.events.push('lantern'); }
    });
    // stepping into the doorway for a moment opens it; running past does not
    if (L.exit && ov(w.x, w.y, BW, BH, L.exit)) {
      this.atExit++;
      if (this.atExit >= EXIT_DWELL) { this.done = true; this.events.push('exit'); }
    } else this.atExit = 0;

    if (L.toll && t1 % L.toll === 0) this.events.push('toll');

    // the Hollow Hour
    if (L.hollow) {
      const H = L.hollow;
      if (!this.hon && (this.moved || t1 > H.delay) && (!this.hdelay || t1 > this.hdelay)) this.hon = true;
      if (this.hon) {
        this.hy -= H.speed;
        const lim = w.y + BH + H.gap * TS;
        if (this.hy > lim) this.hy = lim;
        // it never meets her in mid-air: a fall is not a trap
        if (!w.gt && this.hy < w.y + BH + 2 * TS) this.hy = w.y + BH + 2 * TS;
      }
      for (let i = 0; i < this.ghosts.length; i++) {
        const gb = this.ghosts[i].b;
        if (gb.y + BH > this.hy + 4) {
          const gone = this.ghosts.splice(i, 1)[0];
          this.releaseRiders(gone.id);
          this.events.push('erase');
          i--;
        }
      }
      if (w.y + BH > this.hy + 8 && !this.done) { this.caught = true; this.events.push('caught'); }
    }
    this.t = t1;
  };

  const api = { TS, BW, BH, MAXHIST, EXIT_DWELL, IN_L, IN_R, IN_J, IN_RW, Game, parseLevel, pendPos, ov };
  root.BTEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
