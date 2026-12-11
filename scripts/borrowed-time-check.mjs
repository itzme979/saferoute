// Plays a scripted solution for every Borrowed Time level through the real engine,
// so no level ships unbeatable. Run: node scripts/borrowed-time-check.mjs [levelNumber]
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
// The game files are plain browser scripts that attach to the global object.
for (const f of ['engine.js', 'levels.js', 'dialogue.js']) {
  vm.runInThisContext(readFileSync(new URL('../public/borrowed-time/' + f, import.meta.url), 'utf8'), { filename: f });
}
const E = globalThis.BTEngine;
const { LEVELS } = globalThis.BTLevels;
const { TS, BW, BH, IN_L, IN_R, IN_J, IN_RW } = E;

class Bot {
  constructor(i) {
    this.i = i;
    this.g = new E.Game(LEVELS[i]);
    this.frames = 0;
    this.log = [];
  }
  get w() { return this.g.wren; }
  // Wren's centre in interior tile units (the coordinates used in levels.js)
  get cx() { return (this.w.x + BW / 2) / TS - 1; }
  get feet() { return (this.w.y + BH) / TS - 1; }
  get ground() { return this.w.gt !== 0; }
  get flipped() { return this.g.gdir < 0; }
  step(m) {
    if (this.g.done) return;
    if (this.g.caught) throw new Error(`caught by the Hollow at x=${this.cx.toFixed(2)} feet=${this.feet.toFixed(2)} t=${this.g.t}`);
    this.g.step(m);
    this.frames++;
    if (this.frames > 60 * 60 * 6) throw new Error('took too long');
  }
  hold(m, n) { for (let k = 0; k < n && !this.g.done; k++) this.step(m); return this; }
  wait(n) { return this.hold(0, n); }
  until(pred, m = 0, max = 2000) {
    for (let k = 0; k < max; k++) { if (pred(this) || this.g.done) return this; this.step(m); }
    throw new Error('until() timed out: ' + pred.toString());
  }
  settle() { this.wait(2); return this.until(b => b.ground && Math.abs(b.w.vx) < 0.01, 0, 600); }
  // walk to interior tile x (centre)
  go(x, extra = 0) {
    const m = () => (this.cx < x ? IN_R : IN_L);
    const dir = this.cx < x ? 1 : -1;
    this.until(b => (dir > 0 ? b.cx >= x - 0.12 : b.cx <= x + 0.12), dir > 0 ? IN_R : IN_L, 1500);
    return this.settle();
  }
  jump(dir, n = 20, holdDir = 40) {
    const d = dir > 0 ? IN_R : dir < 0 ? IN_L : 0;
    this.hold(d | IN_J, n);
    this.hold(d, holdDir - n > 0 ? holdDir - n : 0);
    return this;
  }
  jumpTo(x, n = 22) {
    // jump while steering toward tile x until landed
    const dir = this.cx < x ? 1 : -1;
    const d = dir > 0 ? IN_R : IN_L;
    this.hold(d | IN_J, 2);
    let k = 0;
    while (!this.g.done && k < 400) {
      const near = dir > 0 ? this.cx >= x - 0.1 : this.cx <= x + 0.1;
      const jm = k < n ? IN_J : 0;
      this.step((near ? 0 : d) | jm);
      k++;
      if (k > 4 && this.ground) break;
    }
    return this.settle();
  }
  rewind(ticks) {
    // hold R until `ticks` ticks have been undone (2 per frame)
    const n = Math.ceil(ticks / 2);
    this.hold(IN_RW, n);
    this.step(0); // release: the ghost is born
    return this;
  }
  // move toward x only while gravity is flipped; stand still otherwise
  drive(x, pred, max = 4000) {
    for (let k = 0; k < max; k++) {
      if (pred(this) || this.g.done) return this;
      const m = this.flipped ? (this.cx < x - 0.1 ? IN_R : this.cx > x + 0.1 ? IN_L : 0) : 0;
      this.step(m);
    }
    throw new Error('drive timed out: ' + this.where());
  }
  stand(ticks) { this.wait(ticks); return this; }
  echo(ticks) { return this.stand(ticks).rewind(ticks); }
  where() { return `x=${this.cx.toFixed(2)} feet=${this.feet.toFixed(2)} g=${this.ground} t=${this.g.t} ghosts=${this.g.ghosts.length}`; }
  waitPhase(flipped, minLeft = 0) {
    // wait until gravity is in the given state with at least minLeft ticks to go
    const P = this.g.L.toll;
    return this.until(b => b.flipped === flipped && (P - (b.g.t % P)) >= minLeft, 0, 1200);
  }
  ticksToToll() { const P = this.g.L.toll; return P - (this.g.t % P); }
}

if (process.env.V) {
  for (const k of ['go', 'jumpTo', 'echo', 'rewind', 'settle', 'waitPhase']) {
    const f = Bot.prototype[k];
    Bot.prototype[k] = function (...a) { const r = f.apply(this, a); console.log('  ', k, JSON.stringify(a), '->', this.where()); return r; };
  }
}

const SOL = [];
const need = b => { if (!b.g.secondTaken) throw new Error('missed the Lost Second: ' + b.where()); };
const onGhost = b => { if (b.w.gt !== 3) throw new Error('not standing on an echo: ' + b.where()); };
// Wait for the pendulum to reach the extreme beside Wren, board it, ride, hop off at the far extreme.
function ridePend(b, pi, fromX, toX, aboard) {
  const right = toX > fromX;
  const d = right ? IN_R : IN_L;
  const at = (bb, x) => Math.abs(bb.g.pp[pi].cur.cx / TS - 1 - x) < 0.35;
  if (!aboard) {
    b.until(bb => at(bb, fromX), 0, 600);
    b.hold(d | IN_J, 12);
    b.until(bb => bb.ground, d, 120).settle();
  }
  if (b.w.gt !== 2) throw new Error('missed the pendulum: ' + b.where());
  b.until(bb => at(bb, toX), 0, 600);
  b.hold(d | IN_J, 12);
  b.until(bb => bb.ground, d, 120);
  return b.settle();
}

// Tile c spans [c, c+1] in these coordinates, so its centre is c + 0.5.
// 1 Wind-Up (route + the Lost Second)
SOL[0] = b => {
  b.go(6.3).jumpTo(7.5).jumpTo(9.5).go(9.7).jumpTo(13.5).go(17.6).jumpTo(19.5).go(20.7).jumpTo(23.5).go(24.7).jumpTo(27.5).go(28.5);
  need(b);
  b.go(25.4).go(27.5);
};
// 2 Echo
SOL[1] = b => {
  b.go(5.5).echo(60);
  b.go(21.5).echo(60);
  b.go(29.5);
  need(b);
  b.go(24.5);
};
// 3 Stepping Stones
SOL[2] = b => {
  b.go(9.5).echo(60);
  b.go(7).jumpTo(9.5).jumpTo(11.5);
  b.go(12.5).echo(60);
  b.go(10.5).echo(60);
  b.go(12).jumpTo(10.5).jumpTo(8.5);
  need(b);
  b.go(13).go(28.5);
};
// 4 Swing
SOL[3] = b => {
  b.go(8.6);
  ridePend(b, 0, 10.7, 19.3);
  // the Lost Second hangs above the left end of the swing: ride back, stand at the
  // platform's right end, and jump straight up as it reaches the left extreme
  b.go(21.4);
  b.until(bb => Math.abs(bb.g.pp[0].cur.cx / TS - 1 - 19.3) < 0.35, 0, 600);
  b.hold(IN_L | IN_J, 12);
  b.until(bb => bb.ground, IN_L, 120).settle();
  b.until(bb => bb.cx > bb.g.pp[0].cur.cx / TS - 1 + 1.15, IN_R, 120).settle();
  b.until(bb => Math.abs(bb.g.pp[0].cur.cx / TS - 1 - 10.9) < 0.2 && bb.g.pp[0].cur.cx < bb.g.pp[0].prev.cx, 0, 600);
  b.hold(IN_J, 20).until(bb => bb.ground, 0, 120).settle();
  need(b);
  ridePend(b, 0, 10.7, 19.3, true);
  b.go(27.5);
};
// 5 Clockwork Steps (with the Lost Second in the cave under the far ledge)
SOL[4] = b => {
  b.go(3.5).echo(50);
  b.go(7.5).echo(60);
  b.go(5.3).jumpTo(7.5);
  onGhost(b);
  ridePend(b, 0, 10.7, 19.3);
  b.go(19).go(22.5);
  need(b);
  b.go(9.5).jumpTo(8.5).jumpTo(6.5).go(5.3).jumpTo(7.5);
  onGhost(b);
  ridePend(b, 0, 10.7, 19.3);
  b.go(28.5);
};
// 6 Counterweight
SOL[5] = b => {
  b.go(6.6);
  ridePend(b, 0, 8.7, 17.3);
  b.go(22.5).echo(60);
  b.go(23.5).echo(60);
  b.go(21.3).jumpTo(23.5).jumpTo(24.5);
  need(b);
  b.go(26.6);
  ridePend(b, 1, 28.7, 37.3);
  b.go(44.5);
};
// 7 Still Pages
SOL[6] = b => {
  b.jumpTo(2.5).jumpTo(4.5).jumpTo(6.5).jumpTo(8.5);
  need(b);
  b.go(14).go(12.5).jump(0, 20, 40).settle().rewind(70);
  b.wait(60).go(27.5);
};
// 8 Unshelving
SOL[7] = b => {
  b.jumpTo(2.5).jumpTo(4.5);
  need(b);
  b.go(16).go(17.4).hold(IN_R, 20).rewind(80);
  b.wait(90).go(17.4).jumpTo(19.5).go(28.5);
};
// 9 Midnight Reading
SOL[8] = b => {
  b.go(8.5).echo(60);
  b.go(6.3).jumpTo(8.5).jump(0, 20, 40).settle();
  b.rewind(110);
  b.wait(90);
  b.go(3.5).echo(60);
  b.go(1.5).jumpTo(3.5).jumpTo(5.5).jumpTo(3.5).jumpTo(1.5);
  need(b);
  b.go(7).go(17.4).jumpTo(18.5).jumpTo(20.5).jumpTo(22.5).jumpTo(24.5).go(28.5);
};
// 10 First Toll
SOL[9] = b => {
  b.go(11.5);
  b.waitPhase(true).settle();
  b.go(16.5).jump(0, 20, 40).settle();
  need(b);
  b.go(19.5);
  b.waitPhase(false).settle();
  b.go(27.5);
};
// 11 Still Point
SOL[10] = b => {
  b.go(3.5).echo(60);
  b.go(19.5);
  b.waitPhase(true).settle().go(20.5);
  b.waitPhase(false).settle();
  need(b);
  b.go(28.5);
};
// 12 Bell Rope
SOL[11] = b => {
  // the Lost Second sits in a nook in the ceiling, top left
  b.go(6).waitPhase(true).settle().go(1.5);
  need(b);
  b.jumpTo(4.5).go(6);
  b.waitPhase(false).settle();
  b.go(3.5).echo(60);
  b.go(17).waitPhase(true, 200).settle().go(19.5);
  b.rewind(30);
  b.go(18.2).jumpTo(19.5);
  onGhost(b);
  b.jumpTo(21.5);
  b.waitPhase(false).settle().go(28.5);
};
// 13 Mainspring
SOL[12] = b => {
  b.go(7.5).echo(60);
  b.go(5.5).jumpTo(7.5).jumpTo(9.5);
  b.go(8.3).jumpTo(4.5);
  need(b);
  b.go(5.7).jumpTo(9.5).go(25.3).jumpTo(26.5).go(25.3).jumpTo(21.5).go(20.3).jumpTo(17.5);
  b.go(16.5).echo(60);
  b.go(8.5).jumpTo(6.5).jumpTo(2.5).jumpTo(6.5).jumpTo(2.5).jumpTo(6.5).jumpTo(2.5).jumpTo(6.5);
  b.go(8.6);
  ridePend(b, 0, 10.7, 19.3);
  b.go(27.5);
};
// 14 Escapement
SOL[13] = b => {
  b.go(10.5).jump(0, 20, 40).settle().rewind(70);
  b.wait(40).go(9.2).jumpTo(11.5).go(17.5).go(19.3).jumpTo(21.5).go(22.7).jumpTo(25.5).jumpTo(28.5).go(27.3).jumpTo(23.5).go(22.3).jumpTo(19.5);
  b.jump(0, 20, 40).settle();
  need(b);
  b.go(18.3).jumpTo(16.5).jumpTo(14.5).jumpTo(12.5).jumpTo(10.5).jumpTo(7.5).jump(0, 20, 40).settle();
  b.go(8.6);
  ridePend(b, 0, 10.7, 19.3);
  b.go(27.5);
};
// 15 Midnight: climb with the tolls, hold the door from the nook, strike the hammer
SOL[14] = b => {
  b.waitPhase(true).settle().go(25.5).until(bb => bb.feet < 23 && bb.ground, 0, 600).go(20);
  b.waitPhase(false).settle();
  b.waitPhase(true).settle().go(4.5).until(bb => bb.feet < 18 && bb.ground, 0, 600).go(12);
  b.waitPhase(false).settle().go(28.5).echo(60);
  b.waitPhase(true, 200).settle().go(23.5).until(bb => bb.feet < 12 && bb.ground, 0, 600);
  b.drive(4.5, bb => bb.feet < 4 && bb.ground);
  b.drive(14.5, bb => bb.g.secondTaken);
  need(b);
  b.waitPhase(false).settle().go(27.5);
};

const only = process.argv[2] ? [Number(process.argv[2]) - 1] : LEVELS.map((_, i) => i);
let fail = 0;
for (const i of only) {
  const b = new Bot(i);
  let err = null;
  try {
    if (!SOL[i]) throw new Error('no solution yet');
    SOL[i](b);
    if (!b.g.done) b.wait(30);
  } catch (e) { err = e; }
  if (!err && b.g.done && !b.g.secondTaken) err = new Error('route never collected the Lost Second');
  const ok = b.g.done && !err;
  if (!ok) fail++;
  console.log(`${String(i + 1).padStart(2)} ${LEVELS[i].name.padEnd(18)} ${ok ? 'BEATEN' : 'FAILED'}  ${(b.frames / 60).toFixed(1)}s  second:${b.g.secondTaken ? 'yes' : 'no '}  ghosts:${b.g.ghostsMade}  ${err ? err.message : ''} ${ok ? '' : b.where()}`);
}
// everyone in the tower stands on something, in open air, on the row Wren starts on
const { NPCS, PEOPLE } = globalThis.BTDialogue;
for (const [k, list] of Object.entries(NPCS)) {
  const rows = LEVELS[k].map, wy = rows.findIndex(r => r.includes('W'));
  const at = (x, y) => (y >= rows.length ? '#' : x < 0 || x >= rows[0].length || y < 0 ? '#' : rows[y][x] || '.');
  for (const n of list) {
    const ok = '.W'.includes(at(n.x, wy)) && at(n.x, wy - 1) === '.' && '#='.includes(at(n.x, wy + 1)) && (n.tube || PEOPLE[n.who]) && n.lines.length;
    if (!ok) { fail++; console.log(`NPC misplaced in ${LEVELS[k].name} at x=${n.x}`); }
  }
}
process.exit(fail ? 1 : 0);
