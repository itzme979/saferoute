/* Borrowed Time: drawing. A paper-cutout storybook: flat shapes with a cast
 * shadow and a light edge, midnight blue, brass and candlelight. Every shape is
 * drawn here in code, no image files.
 */
(function (root) {
  'use strict';
  const E = root.BTEngine;
  const { TS, BW, BH } = E;
  const VW = 960, VH = 540, SS = 2; // the window onto the tower, supersampling
  const TOP = 56, BOT = 44, CH = TOP + VH + BOT; // a HUD band above it, a line of story text below it

  const FLOOR_STYLE = [
    { wall: ['#18203f', '#232c55'], tile: '#5e4634', top: '#a07a52', grain: '#4a3628', accent: '#c9a14a', shelf: '#8a6542' },
    { wall: ['#141d3c', '#1f2b57'], tile: '#34436f', top: '#7385b8', grain: '#2a375e', accent: '#d2ab55', shelf: '#6c5a3c' },
    { wall: ['#1a1a35', '#2a2147'], tile: '#5a2f2d', top: '#965a47', grain: '#47231f', accent: '#d8b25c', shelf: '#7a4a35' },
    { wall: ['#121a36', '#1d2850'], tile: '#424d70', top: '#8b96bb', grain: '#353f60', accent: '#c79a4e', shelf: '#5e5a66' },
    { wall: ['#1b1530', '#2c1f3a'], tile: '#5b4428', top: '#c59b4d', grain: '#46331c', accent: '#e2b55a', shelf: '#7a5a30' },
  ];
  const PLATE_COL = { a: '#e8b04a', b: '#6fc3c9', c: '#e58aa4', d: '#a3d46f' };
  const BOOK_COL = ['#7b2d3b', '#2c5878', '#56743a', '#7a5a2c', '#4b3a78', '#8a4a2a'];

  function hash(x, y, s) {
    let h = (x * 374761393 + y * 668265263 + (s || 0) * 2147483647) | 0;
    h = (h ^ (h >>> 13)) * 1274126177 | 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function hex(c) {
    if (c[0] === 'r') return c.slice(c.indexOf('(') + 1, -1).split(',').slice(0, 3).map(Number);
    const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function rgb(a, al) { return al === undefined ? `rgb(${a[0] | 0},${a[1] | 0},${a[2] | 0})` : `rgba(${a[0] | 0},${a[1] | 0},${a[2] | 0},${al})`; }
  // colour that has been drained to grey by the stopped clock; k = 0 grey .. 1 full colour
  function tint(c, k) {
    const a = hex(c), l = a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11;
    return rgb([l + (a[0] - l) * k, l + (a[1] - l) * k, l + (a[2] - l) * k]);
  }

  function Renderer(canvas) {
    this.cv = canvas;
    canvas.width = VW * SS; canvas.height = CH * SS;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0 };
    this.parts = [];
    this.scarf = [];
    this.frame = 0;
    this.reduced = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  Renderer.prototype.load = function (game, idx, colorK) {
    this.g = game; this.idx = idx;
    this.def = game.def;
    this.st = FLOOR_STYLE[this.def.floor];
    this.colorK = colorK;
    this.parts.length = 0;
    this.scarf = [];
    this.ghostFx = {};
    const L = game.L;
    this.cam.x = Math.max(0, Math.min(L.pw - VW, game.wren.x - VW / 2));
    this.cam.y = Math.max(0, Math.min(L.ph - VH, game.wren.y - VH / 2));
    this.buildStatic();
  };

  /* ---------- the static paper layer ---------- */
  Renderer.prototype.buildStatic = function () {
    const L = this.g.L, st = this.st;
    const c = document.createElement('canvas');
    c.width = L.pw * SS; c.height = L.ph * SS;
    const x = c.getContext('2d');
    x.scale(SS, SS);
    const solid = (tx, ty) => tx < 0 || ty < 0 || tx >= L.W || ty >= L.H || L.grid[ty * L.W + tx] === 1;

    // wall
    const wg = x.createLinearGradient(0, 0, 0, L.ph);
    wg.addColorStop(0, st.wall[0]); wg.addColorStop(1, st.wall[1]);
    x.fillStyle = wg; x.fillRect(0, 0, L.pw, L.ph);
    // paper fibres
    x.globalAlpha = 0.05;
    for (let i = 0; i < L.pw * L.ph / 900; i++) {
      const px = hash(i, 1, 7) * L.pw, py = hash(i, 2, 7) * L.ph;
      x.fillStyle = hash(i, 3, 7) > 0.5 ? '#ffffff' : '#000000';
      x.fillRect(px, py, 1 + hash(i, 4, 7) * 6, 1);
    }
    x.globalAlpha = 1;
    this.drawBackdrop(x, solid);

    // tile shadows (cut paper casts a shadow down and right)
    x.fillStyle = 'rgba(4,6,18,0.5)';
    for (let ty = 0; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
      if (solid(tx, ty)) x.fillRect(tx * TS + 4, ty * TS + 5, TS, TS);
    }
    // tiles
    for (let ty = 0; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
      if (!solid(tx, ty)) continue;
      const px = tx * TS, py = ty * TS;
      const edge = tx === 0 || ty === 0 || tx === L.W - 1 || ty === L.H - 1;
      x.fillStyle = edge ? shade(st.tile, -0.25) : st.tile;
      x.fillRect(px, py, TS, TS);
      this.tileTexture(x, px, py, tx, ty, edge);
    }
    // light edges where paper meets air
    for (let ty = 0; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
      if (!solid(tx, ty)) continue;
      const px = tx * TS, py = ty * TS;
      if (!solid(tx, ty - 1)) {
        x.fillStyle = st.top;
        x.beginPath();
        x.moveTo(px, py + 5);
        for (let k = 0; k <= 6; k++) x.lineTo(px + k * 5, py + (hash(tx * 7 + k, ty, 3) * 1.6));
        x.lineTo(px + TS, py + 5);
        x.closePath(); x.fill();
        x.fillStyle = 'rgba(255,235,190,0.18)'; x.fillRect(px, py, TS, 1);
      }
      if (!solid(tx, ty + 1)) { x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(px, py + TS - 3, TS, 3); }
      if (!solid(tx - 1, ty)) { x.fillStyle = 'rgba(255,235,190,0.08)'; x.fillRect(px, py, 2, TS); }
      if (!solid(tx + 1, ty)) { x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(px + TS - 2, py, 2, TS); }
    }
    // shelves
    for (let ty = 0; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
      if (L.grid[ty * L.W + tx] !== 2) continue;
      const px = tx * TS, py = ty * TS;
      x.fillStyle = 'rgba(4,6,18,0.45)'; x.fillRect(px + 3, py + 4, TS, 8);
      x.fillStyle = st.shelf; x.fillRect(px, py, TS, 8);
      x.fillStyle = 'rgba(255,230,180,0.25)'; x.fillRect(px, py, TS, 2);
      if (tx % 2 === 0) { x.fillStyle = st.accent; x.fillRect(px + 13, py + 8, 4, 6); }
    }
    // pendulum pivots
    for (const p of L.pends) {
      x.fillStyle = 'rgba(4,6,18,0.5)'; x.beginPath(); x.arc(p.px + 3, p.py + 4, 11, 0, 7); x.fill();
      x.fillStyle = st.accent; x.beginPath(); x.arc(p.px, p.py, 11, 0, 7); x.fill();
      x.fillStyle = shade(st.accent, -0.35); x.beginPath(); x.arc(p.px, p.py, 5, 0, 7); x.fill();
    }
    // scratches: someone was here before
    if (this.def.scratch) {
      const s = this.def.scratch;
      x.save();
      x.font = 'italic 15px "IM Fell English", Georgia, serif';
      x.fillStyle = 'rgba(230,220,200,0.32)';
      x.translate((s.x + 1) * TS, (s.y + 1) * TS + 18);
      x.rotate(-0.03);
      x.fillText(s.text, 0, 0);
      x.restore();
    }
    this.static = c;
  };

  function shade(c, k) {
    const a = hex(c);
    return rgb(k < 0 ? a.map(v => v * (1 + k)) : a.map(v => v + (255 - v) * k));
  }

  Renderer.prototype.tileTexture = function (x, px, py, tx, ty, edge) {
    const f = this.def.floor, st = this.st;
    if (edge) return;
    x.fillStyle = st.grain;
    if (f === 2) {
      // library: spines of books shelved in the stone
      let cx = px + 2;
      while (cx < px + TS - 3) {
        const w = 3 + Math.floor(hash(cx, ty, 11) * 4);
        x.fillStyle = BOOK_COL[Math.floor(hash(cx, ty, 12) * BOOK_COL.length)];
        x.globalAlpha = 0.55;
        x.fillRect(cx, py + 6 + hash(cx, ty, 13) * 5, w - 1, TS - 10);
        cx += w;
      }
      x.globalAlpha = 1;
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(px, py + TS - 4, TS, 4);
    } else if (f === 1 || f === 3) {
      // stone blocks
      x.globalAlpha = 0.5;
      x.fillRect(px, py + (ty % 2 ? 14 : 0), TS, 1);
      x.fillRect(px + (ty % 2 ? 9 : 21), py, 1, TS);
      x.globalAlpha = 1;
    } else if (f === 4) {
      // brass plates and rivets
      x.globalAlpha = 0.6;
      x.fillRect(px + 1, py + 1, TS - 2, 1);
      x.fillStyle = st.accent;
      if ((tx + ty) % 3 === 0) { x.fillRect(px + 4, py + 5, 2, 2); x.fillRect(px + TS - 6, py + 5, 2, 2); }
      x.globalAlpha = 1;
    } else {
      // wood grain
      x.globalAlpha = 0.45;
      for (let k = 0; k < 3; k++) x.fillRect(px + 2, py + 6 + k * 8 + hash(tx, ty + k, 5) * 3, TS - 4 - hash(tx, k, 6) * 10, 1);
      x.globalAlpha = 1;
    }
  };

  /* arched windows onto the town, frozen snow, colour returning floor by floor */
  Renderer.prototype.drawBackdrop = function (x, solid) {
    const L = this.g.L, k = this.colorK, f = this.def.floor;
    const ww = 4 * TS, wh = 6 * TS;
    const spots = [];
    for (let ty = 1; ty + 6 < L.H; ty += 3) {
      for (let tx = 2; tx + 4 < L.W - 1; tx++) {
        let free = true;
        for (let yy = ty; yy < ty + 6 && free; yy++) for (let xx = tx; xx < tx + 4; xx++) if (solid(xx, yy) || L.grid[yy * L.W + xx] === 2) { free = false; break; }
        if (free && !spots.some(s => Math.abs(s.tx - tx) < 9 && Math.abs(s.ty - ty) < 9)) spots.push({ tx, ty });
      }
    }
    spots.slice(0, 4).forEach((s, n) => {
      const px = s.tx * TS, py = s.ty * TS;
      x.save();
      // frame shadow + frame
      archPath(x, px - 6 + 4, py - 6 + 5, ww + 12, wh + 12); x.fillStyle = 'rgba(4,6,18,0.45)'; x.fill();
      archPath(x, px - 6, py - 6, ww + 12, wh + 12); x.fillStyle = shade(this.st.tile, -0.2); x.fill();
      archPath(x, px, py, ww, wh); x.clip();
      // sky
      const sg = x.createLinearGradient(0, py, 0, py + wh);
      sg.addColorStop(0, tint('#0b1440', 0.4 + k * 0.6)); sg.addColorStop(1, tint('#2b3f7a', k));
      x.fillStyle = sg; x.fillRect(px, py, ww, wh);
      if (n === 0) { x.fillStyle = 'rgba(255,248,225,0.9)'; x.beginPath(); x.arc(px + ww * 0.7, py + 38, 12, 0, 7); x.fill(); }
      // town far below
      const base = py + wh;
      for (let h = 0; h < 7; h++) {
        const hx = px - 10 + h * 22 + hash(h, n, 21) * 8, hw = 18 + hash(h, n, 22) * 10, hh = 22 + hash(h, n, 23) * 30;
        const col = ['#8a3b3b', '#3b6a8a', '#7a6a3b', '#4a7a4a', '#6a4a8a'][Math.floor(hash(h, n, 24) * 5)];
        x.fillStyle = tint(shade(col, -0.35), k);
        x.fillRect(hx, base - hh, hw, hh);
        x.beginPath(); x.moveTo(hx - 3, base - hh); x.lineTo(hx + hw / 2, base - hh - 12); x.lineTo(hx + hw + 3, base - hh); x.fill();
        x.fillStyle = tint('#ffcf73', 0.3 + k * 0.7);
        x.globalAlpha = 0.5 + k * 0.5;
        if (hash(h, n, 25) > 0.3) x.fillRect(hx + 5, base - hh + 8, 4, 5);
        if (hash(h, n, 26) > 0.5) x.fillRect(hx + hw - 9, base - hh + 16, 4, 5);
        x.globalAlpha = 1;
      }
      // snow, frozen in mid-air
      x.fillStyle = 'rgba(240,244,255,0.85)';
      for (let i = 0; i < 40; i++) {
        const r = 0.6 + hash(i, n, 31) * 1.4;
        x.beginPath(); x.arc(px + hash(i, n, 32) * ww, py + hash(i, n, 33) * wh, r, 0, 7); x.fill();
      }
      x.restore();
      // mullions
      x.strokeStyle = shade(this.st.tile, -0.2); x.lineWidth = 4;
      x.beginPath(); x.moveTo(px + ww / 2, py + 4); x.lineTo(px + ww / 2, py + wh); x.moveTo(px, py + wh * 0.55); x.lineTo(px + ww, py + wh * 0.55); x.stroke();
      x.fillStyle = 'rgba(255,220,150,0.06)'; x.fillRect(px - 6, py + wh + 6, ww + 12, 4);
    });
    // floor-specific silhouettes on the wall
    x.globalAlpha = 0.16;
    x.fillStyle = '#000';
    if (f === 4 || f === 1) {
      for (let i = 0; i < 4; i++) gear(x, hash(i, 1, 41) * L.pw, hash(i, 2, 41) * L.ph, 40 + hash(i, 3, 41) * 50, 10 + (i % 3) * 2);
    } else if (f === 0) {
      for (let i = 0; i < 3; i++) gear(x, hash(i, 1, 42) * L.pw, 60 + hash(i, 2, 42) * 120, 22 + hash(i, 3, 42) * 18, 8);
    } else if (f === 3) {
      for (let i = 0; i < 5; i++) { const bx = 60 + i * (L.pw / 5); x.fillRect(bx, 0, 2, 60 + hash(i, 4, 43) * 160); }
    }
    x.globalAlpha = 1;
  };

  function archPath(x, px, py, w, h) {
    x.beginPath();
    x.moveTo(px, py + h);
    x.lineTo(px, py + w / 2);
    x.arc(px + w / 2, py + w / 2, w / 2, Math.PI, 0);
    x.lineTo(px + w, py + h);
    x.closePath();
  }
  function gear(x, cx, cy, r, teeth, rot) {
    x.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2 + (rot || 0);
      const rr = i % 2 ? r : r * 0.82;
      x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    x.closePath(); x.fill();
  }

  /* ---------- per frame ---------- */
  Renderer.prototype.draw = function (ui) {
    const g = this.g, L = g.L, x = this.ctx;
    this.frame++;
    const t = this.frame;
    // camera
    const w = g.wren;
    const tx = Math.max(0, Math.min(L.pw - VW, w.x + BW / 2 - VW / 2 + w.face * 40));
    const ty = Math.max(0, Math.min(L.ph - VH, w.y + BH / 2 - VH / 2));
    if (ui.snap) { this.cam.x = tx; this.cam.y = ty; }
    this.cam.x += (tx - this.cam.x) * 0.12;
    this.cam.y += (ty - this.cam.y) * 0.12;
    const cx = Math.round(this.cam.x), cy = Math.round(this.cam.y);

    x.setTransform(SS, 0, 0, SS, 0, 0);
    x.fillStyle = '#0b1028'; x.fillRect(0, 0, VW, CH);
    x.save();
    x.translate(0, TOP);
    x.beginPath(); x.rect(0, 0, VW, VH); x.clip();
    x.drawImage(this.static, cx * SS, cy * SS, VW * SS, VH * SS, 0, 0, VW, VH);
    x.translate(-cx, -cy);

    this.drawWires(x);
    this.drawPends(x);
    this.drawPlates(x);
    this.drawDoors(x);
    this.drawBooks(x, t);
    this.drawLanterns(x, t);
    this.drawExit(x, t);
    this.drawSecond(x, t);
    g.ghosts.forEach(gh => this.drawGhost(x, gh, t));
    this.drawWren(x, t, ui);
    this.drawParts(x);
    if (L.hollow) this.drawHollow(x, t);

    x.setTransform(SS, 0, 0, SS, 0, TOP * SS);
    if (g.rw >= 0) {
      // rewinding: the world drains to blue, edges darken, nothing flashes
      x.fillStyle = 'rgba(70,110,200,0.16)'; x.fillRect(0, 0, VW, VH);
      const vg = x.createRadialGradient(VW / 2, VH / 2, VH * 0.35, VW / 2, VH / 2, VH * 0.85);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,15,40,0.55)');
      x.fillStyle = vg; x.fillRect(0, 0, VW, VH);
    }
    if (ui.fade > 0) { x.fillStyle = `rgba(8,10,26,${ui.fade})`; x.fillRect(0, 0, VW, VH); }
    x.restore();
    x.setTransform(SS, 0, 0, SS, 0, 0);
    this.drawHud(x, ui, t);
  };

  Renderer.prototype.drawWires = function (x) {
    const L = this.g.L;
    x.save();
    x.setLineDash([2, 6]); x.lineWidth = 2; x.globalAlpha = 0.35;
    for (const p of L.plates) {
      for (const d of L.doors) {
        if (d.id !== p.id) continue;
        x.strokeStyle = PLATE_COL[p.id];
        x.beginPath();
        const sx = p.x + TS / 2, sy = p.inv ? p.y + 4 : p.y + TS - 4;
        const ex = d.x + TS / 2, ey = d.top ? d.y : d.y + d.h;
        x.moveTo(sx, sy); x.quadraticCurveTo((sx + ex) / 2, Math.max(sy, ey) + 30, ex, ey);
        x.stroke();
      }
    }
    x.restore();
  };

  Renderer.prototype.drawPends = function (x) {
    const st = this.st;
    this.g.L.pends.forEach((p, i) => {
      const q = this.g.pp[i].cur;
      // rod
      x.strokeStyle = 'rgba(4,6,18,0.45)'; x.lineWidth = 5;
      x.beginPath(); x.moveTo(p.px + 3, p.py + 4); x.lineTo(q.cx + 3, q.top + 4); x.stroke();
      x.strokeStyle = st.accent; x.lineWidth = 4;
      x.beginPath(); x.moveTo(p.px, p.py); x.lineTo(q.cx, q.top); x.stroke();
      // bob hanging under the plank
      const by = q.top + 26;
      x.fillStyle = 'rgba(4,6,18,0.45)'; x.beginPath(); x.arc(q.cx + 3, by + 4, 20, 0, 7); x.fill();
      x.fillStyle = shade(st.accent, -0.15); x.beginPath(); x.arc(q.cx, by, 20, 0, 7); x.fill();
      x.strokeStyle = shade(st.accent, 0.35); x.lineWidth = 2; x.beginPath(); x.arc(q.cx, by, 14, 0, 7); x.stroke();
      x.fillStyle = shade(st.accent, -0.45); x.beginPath(); x.arc(q.cx, by, 4, 0, 7); x.fill();
      // plank
      x.fillStyle = 'rgba(4,6,18,0.5)'; x.fillRect(q.x + 3, q.top + 4, q.w, 12);
      x.fillStyle = '#7a5434'; x.fillRect(q.x, q.top, q.w, 12);
      x.fillStyle = st.accent; x.fillRect(q.x, q.top, q.w, 3);
      x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(q.x, q.top + 9, q.w, 3);
    });
  };

  Renderer.prototype.drawPlates = function (x) {
    const g = this.g;
    g.L.plates.forEach((p, i) => {
      const on = g.pressed[i];
      const h = on ? 3 : 6, col = PLATE_COL[p.id];
      const y = p.inv ? p.y : p.y + TS - h;
      x.fillStyle = 'rgba(4,6,18,0.5)'; x.fillRect(p.x + 5, y + 2, TS - 6, h);
      x.fillStyle = shade(col, on ? 0.1 : -0.2); x.fillRect(p.x + 3, y, TS - 6, h);
      x.fillStyle = 'rgba(255,240,200,0.5)'; x.fillRect(p.x + 3, p.inv ? y + h - 1 : y, TS - 6, 1);
      if (on) {
        const gr = x.createRadialGradient(p.x + TS / 2, y, 0, p.x + TS / 2, y, 26);
        gr.addColorStop(0, rgb(hex(col), 0.35)); gr.addColorStop(1, rgb(hex(col), 0));
        x.fillStyle = gr; x.fillRect(p.x - 12, y - 26, TS + 24, 52);
      }
    });
  };

  Renderer.prototype.drawDoors = function (x) {
    for (const d of this.g.doors) {
      const D = d.d, col = PLATE_COL[D.id];
      // frame
      x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(D.x, D.y, TS, D.h);
      const r = this.g.doorRect(d, d.open);
      if (r) {
        x.fillStyle = 'rgba(4,6,18,0.5)'; x.fillRect(r.x + 4, r.y + 4, r.w - 4, r.h);
        x.fillStyle = '#5a3d2a'; x.fillRect(r.x + 3, r.y, r.w - 6, r.h);
        x.fillStyle = '#6e4c34';
        for (let k = 0; k < 3; k++) x.fillRect(r.x + 5 + k * 7, r.y, 4, r.h);
        x.fillStyle = shade(col, -0.25);
        for (let yy = r.y + 10; yy < r.y + r.h - 4; yy += 34) x.fillRect(r.x + 3, yy, r.w - 6, 4);
        x.fillStyle = col; x.fillRect(r.x + 3, D.top ? r.y + r.h - 4 : r.y, r.w - 6, 4);
      }
      // lamp
      const ly = D.top ? D.y - 8 : D.y + D.h + 8;
      x.fillStyle = d.open > 0.5 ? col : 'rgba(255,255,255,0.15)';
      x.beginPath(); x.arc(D.x + TS / 2, Math.max(8, ly), 4, 0, 7); x.fill();
    }
  };

  Renderer.prototype.drawBooks = function (x, t) {
    this.g.books.forEach((b, i) => {
      const col = BOOK_COL[i % BOOK_COL.length];
      x.fillStyle = 'rgba(4,6,18,0.45)'; x.fillRect(b.x + 6, b.y + 5, TS - 6, TS - 2);
      // cover, pages, spine
      x.fillStyle = '#efe2c4'; x.fillRect(b.x + 4, b.y + 4, TS - 6, TS - 6);
      x.fillStyle = col; x.fillRect(b.x + 2, b.y + 1, TS - 6, TS - 3);
      x.fillStyle = shade(col, -0.3); x.fillRect(b.x + 2, b.y + 1, 5, TS - 3);
      x.fillStyle = this.st.accent; x.fillRect(b.x + 10, b.y + 9, 11, 2); x.fillRect(b.x + 10, b.y + 18, 11, 2);
      if (b.s === 0) {
        // frost: stopped time glitters very slowly, never flashes
        x.strokeStyle = 'rgba(190,230,255,0.75)'; x.lineWidth = 1.5;
        x.strokeRect(b.x + 1.5, b.y + 0.5, TS - 3, TS - 1);
        x.fillStyle = 'rgba(210,240,255,0.7)';
        for (let k = 0; k < 3; k++) {
          const a = t * 0.004 + k * 2.1 + i;
          x.fillRect(b.x + TS / 2 + Math.cos(a) * 18, b.y + TS / 2 + Math.sin(a) * 18, 2, 2);
        }
      }
    });
  };

  Renderer.prototype.drawLanterns = function (x, t) {
    const g = this.g;
    g.L.checkpoints.forEach((c, i) => {
      const lit = i === g.cp || (g.cp >= 0 && c.y >= g.L.checkpoints[g.cp].y);
      const px = c.x + TS / 2, py = c.y + TS - 4;
      if (lit) glow(x, px, py - 14, 50, 'rgba(255,190,90,0.28)');
      x.fillStyle = '#2a2230'; x.fillRect(px - 1, py - 4, 2, 4);
      x.fillStyle = this.st.accent; x.fillRect(px - 7, py - 24, 14, 3); x.fillRect(px - 6, py - 6, 12, 3);
      x.fillStyle = lit ? 'rgba(255,214,140,0.9)' : 'rgba(120,130,160,0.35)'; x.fillRect(px - 5, py - 21, 10, 15);
      if (lit) { x.fillStyle = '#fff2c8'; x.fillRect(px - 1, py - 17 + Math.sin(t * 0.05) * 0.8, 2, 6); }
    });
  };

  Renderer.prototype.drawExit = function (x, t) {
    const e = this.g.L.exit;
    if (!e) return;
    x.save();
    const cxp = e.x + e.w / 2;
    if (e.inv) { x.translate(0, e.y * 2 + e.h); x.scale(1, -1); }
    if (this.def.final) {
      // the great hammer and the bell's rim
      glow(x, cxp, e.y + 10, 110, 'rgba(255,200,110,0.25)');
      // the great bell, hanging from the beam
      const bx = cxp - 70, by = e.y - 150;
      x.fillStyle = 'rgba(4,6,18,0.45)';
      x.beginPath(); x.moveTo(bx - 52 + 5, by + 120 + 6); x.quadraticCurveTo(bx - 46 + 5, by + 6, bx + 5, by + 6); x.quadraticCurveTo(bx + 46 + 5, by + 6, bx + 52 + 5, by + 126); x.closePath(); x.fill();
      x.fillStyle = '#a07a34';
      x.beginPath(); x.moveTo(bx - 52, by + 120); x.quadraticCurveTo(bx - 46, by, bx, by); x.quadraticCurveTo(bx + 46, by, bx + 52, by + 120); x.closePath(); x.fill();
      x.fillStyle = '#e2b55a'; x.fillRect(bx - 56, by + 116, 112, 7);
      x.fillStyle = 'rgba(255,230,170,0.25)'; x.fillRect(bx - 20, by + 20, 6, 80);
      // the hammer on its arm, waiting for one more second
      x.fillStyle = 'rgba(4,6,18,0.5)'; x.fillRect(cxp - 3 + 4, e.y - 56 + 5, 6, 76);
      x.fillStyle = '#7a5a2c'; x.fillRect(cxp - 3, e.y - 56, 6, 76);
      x.save(); x.translate(cxp, e.y - 56); x.rotate(-0.5);
      x.fillStyle = '#6b4a24'; x.fillRect(-46, -5, 48, 8);
      x.fillStyle = '#c59b4d'; x.fillRect(-58, -12, 18, 22);
      x.restore();
      x.fillStyle = '#e2b55a'; x.beginPath(); x.arc(cxp, e.y - 56, 5, 0, 7); x.fill();
      x.fillStyle = '#5b4428'; x.fillRect(cxp - 16, e.y + 20, 32, 40);
      x.fillStyle = '#e2b55a'; x.fillRect(cxp - 16, e.y + 20, 32, 4);
    } else {
      glow(x, cxp, e.y + e.h * 0.55, 70, 'rgba(255,196,110,0.22)');
      archPath(x, e.x - 6 + 3, e.y + 4, e.w + 12, e.h - 2); x.fillStyle = 'rgba(4,6,18,0.5)'; x.fill();
      archPath(x, e.x - 6, e.y, e.w + 12, e.h); x.fillStyle = this.st.accent; x.fill();
      archPath(x, e.x - 2, e.y + 4, e.w + 4, e.h - 4);
      const dg = x.createLinearGradient(0, e.y, 0, e.y + e.h);
      dg.addColorStop(0, '#ffe3a6'); dg.addColorStop(1, '#f0a85a');
      x.fillStyle = dg; x.fill();
      x.fillStyle = 'rgba(120,60,20,0.35)'; x.fillRect(cxp - 1, e.y + 14, 2, e.h - 18);
    }
    x.restore();
  };

  Renderer.prototype.drawSecond = function (x, t) {
    const s = this.g.L.second;
    if (!s || this.g.secondTaken) return;
    const cx = s.x + s.w / 2, cy = s.y + s.h / 2 + Math.sin(t * 0.03) * 2;
    glow(x, cx, cy, 30, 'rgba(255,215,120,0.4)');
    x.fillStyle = '#f6d27a'; x.beginPath(); x.arc(cx, cy, 7, 0, 7); x.fill();
    x.strokeStyle = '#8a5a1c'; x.lineWidth = 1.5; x.beginPath(); x.arc(cx, cy, 7, 0, 7); x.stroke();
    const a = t * 0.02;
    x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * 5, cy + Math.sin(a) * 5); x.stroke();
    x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx, cy - 4); x.stroke();
  };

  function glow(x, cx, cy, r, col) {
    const gr = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  /* ---------- Wren ---------- */
  Renderer.prototype.drawWren = function (x, t, ui) {
    const g = this.g, w = g.wren, gd = g.gdir;
    const fx = w.x + BW / 2, fy = gd > 0 ? w.y + BH : w.y;
    const run = w.gt && Math.abs(w.vx) > 0.3;
    this.runPhase = (this.runPhase || 0) + (run ? Math.abs(w.vx) * 0.09 : 0);
    // scarf: a little chain that trails behind her, shorter with every rewind
    const n = ui.scarf;
    const neck = { x: fx - w.face * 2, y: fy - gd * 19 };
    if (this.scarf.length !== n || Math.abs(this.scarf[0].x - neck.x) > 80 || Math.abs(this.scarf[0].y - neck.y) > 80) {
      this.scarf = []; for (let i = 0; i < n; i++) this.scarf.push({ x: neck.x - w.face * i * 3, y: neck.y + gd * i });
    }
    this.scarf[0].x = neck.x; this.scarf[0].y = neck.y;
    for (let i = 1; i < n; i++) {
      const p = this.scarf[i], q = this.scarf[i - 1];
      const wind = Math.sin(t * 0.08 + i * 0.7) * 0.4;
      p.x += (q.x - w.face * 3.2 - w.vx * 0.4 - p.x) * 0.45;
      p.y += (q.y + gd * (0.9 + wind) - p.y) * 0.45;
    }
    x.save();
    x.lineCap = 'round'; x.lineJoin = 'round';
    x.strokeStyle = 'rgba(4,6,18,0.4)'; x.lineWidth = 5;
    x.beginPath(); this.scarf.forEach((p, i) => i ? x.lineTo(p.x + 2, p.y + 3) : x.moveTo(p.x + 2, p.y + 3)); x.stroke();
    x.strokeStyle = '#c3382f'; x.lineWidth = 4.5;
    x.beginPath(); this.scarf.forEach((p, i) => i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y)); x.stroke();
    x.restore();

    x.save();
    x.translate(fx, fy);
    if (gd < 0) x.scale(1, -1);
    x.scale(w.face, 1);
    if (g.rw >= 0) x.globalAlpha = 0.85;
    drawGirl(x, this.runPhase, w.gt, false, this.st.accent);
    x.restore();
  };

  // origin at her feet, facing right, y up is negative
  function drawGirl(x, ph, grounded, ghostly, accent) {
    const sw = grounded ? Math.sin(ph) * 3 : 1.5;
    // cast shadow of the whole cut-out
    x.save(); x.translate(2, 3); x.globalAlpha *= 0.4; x.fillStyle = '#04060f';
    x.fillRect(-6, -9, 12, 9); x.beginPath(); x.moveTo(-7, -21); x.lineTo(7, -21); x.lineTo(9, -7); x.lineTo(-9, -7); x.fill();
    x.beginPath(); x.arc(0, -25, 6.5, 0, 7); x.fill(); x.restore();
    // legs and boots
    x.fillStyle = '#2a2238';
    x.fillRect(-4 + sw, -9, 3, 8); x.fillRect(1 - sw, -9, 3, 8);
    x.fillStyle = '#3d2a1f';
    x.fillRect(-5 + sw, -2, 5, 2); x.fillRect(0 - sw, -2, 5, 2);
    // coat
    x.fillStyle = '#2f4a8a';
    x.beginPath(); x.moveTo(-6, -21); x.lineTo(6, -21); x.lineTo(8.5, -7); x.lineTo(-8.5, -7); x.closePath(); x.fill();
    x.fillStyle = '#243b70'; x.fillRect(-8.5, -9, 17, 2);
    x.fillStyle = accent; x.fillRect(1, -18, 2, 2); x.fillRect(1, -13, 2, 2);
    // pocket watch on its chain
    x.strokeStyle = accent; x.lineWidth = 1; x.beginPath(); x.moveTo(-3, -16); x.quadraticCurveTo(-1, -12, -4, -11); x.stroke();
    x.fillStyle = '#f0d58c'; x.beginPath(); x.arc(-4, -10.5, 1.8, 0, 7); x.fill();
    // arm
    x.fillStyle = '#26407a'; x.fillRect(3 - sw * 0.5, -19, 3, 8);
    x.fillStyle = '#f0cfae'; x.fillRect(3 - sw * 0.5, -12, 3, 2);
    // head
    x.fillStyle = '#f0cfae'; x.beginPath(); x.arc(0, -25.5, 5.8, 0, 7); x.fill();
    // hair: an auburn bob
    x.fillStyle = '#8f3f25';
    x.beginPath(); x.arc(-0.5, -26.5, 6.3, Math.PI * 0.95, Math.PI * 2.05); x.lineTo(5.6, -24); x.lineTo(2.5, -27.2); x.lineTo(-6.2, -21.5); x.closePath(); x.fill();
    x.fillRect(-6.6, -27, 3, 7);
    // eye and cheek
    x.fillStyle = '#2b1d1a'; x.fillRect(2.6, -25.8, 1.6, 1.8);
    x.fillStyle = 'rgba(220,110,100,0.45)'; x.fillRect(1.8, -23.2, 2.4, 1.2);
    // scarf knot
    x.fillStyle = '#c3382f'; x.fillRect(-5, -21.5, 10, 3.5);
  }

  /* ---------- echoes ---------- */
  Renderer.prototype.drawGhost = function (x, gh, t) {
    const g = this.g, b = gh.b, gd = g.gdir, floor = this.def.floor;
    const fx = b.x + BW / 2, fy = gd > 0 ? b.y + BH : b.y;
    const hues = [[190, 232, 255], [205, 220, 255], [190, 245, 240]];
    const hu = hues[gh.n % 3];
    let fxs = this.ghostFx[gh.id];
    if (!fxs) fxs = this.ghostFx[gh.id] = { loops: gh.loops, wave: 0, ph: 0 };
    if (gh.loops !== fxs.loops) { fxs.loops = gh.loops; if (floor >= 1) fxs.wave = 50; this.burst(fx, fy - gd * 14, 8, 'rgba(200,235,255,0.8)'); }
    if (fxs.wave > 0) fxs.wave--;
    const moving = b.gt && Math.abs(b.vx) > 0.3;
    fxs.ph += moving ? Math.abs(b.vx) * 0.09 : 0;
    // what she faces: her recorded way, or (from the Belfry on) back toward Wren when she waits
    let face = b.face;
    const idle = gh.i >= gh.tape.length || (!b.inp && b.gt);
    if (floor >= 3 && idle) face = g.wren.x > b.x ? 1 : -1;
    const fade = gh.i < 6 ? gh.i / 6 : 1;

    glow(x, fx, fy - gd * 14, 34, rgb(hu, 0.2 * fade));
    x.save();
    x.translate(fx, fy);
    if (gd < 0) x.scale(1, -1);
    x.scale(face, 1);
    x.globalAlpha = 0.62 * fade;
    // hesitation (Library on): a slight tremble when she waits
    if (floor >= 2 && idle) x.rotate(Math.sin(t * 0.05 + gh.id) * 0.04);
    const sw = moving ? Math.sin(fxs.ph) * 2 : 0;
    // cloak: a hooded bell with a ragged hem, never her silhouette
    x.fillStyle = rgb(hu, 0.85);
    x.beginPath();
    x.moveTo(-6, -24);
    x.quadraticCurveTo(-11, -10, -10 + sw, 0);
    for (let k = 0; k <= 4; k++) x.lineTo(-10 + sw + k * 5, k % 2 ? -3 : 0);
    x.quadraticCurveTo(11, -10, 6, -24);
    x.closePath(); x.fill();
    // hood
    x.beginPath(); x.arc(0, -25, 7.2, 0, 7); x.fill();
    x.fillStyle = 'rgba(40,70,110,0.55)';
    x.beginPath(); x.arc(1.5, -24.5, 4.6, 0, 7); x.fill();
    // eyes, glowing softly
    x.fillStyle = 'rgba(235,250,255,0.95)';
    x.fillRect(2.6, -25.5, 1.6, 1.6); x.fillRect(-0.4, -25.5, 1.4, 1.6);
    // a raised hand: she waves when her loop begins again
    if (fxs.wave > 0) {
      const a = Math.sin(fxs.wave * 0.35) * 0.5;
      x.save(); x.translate(5, -18); x.rotate(-1.9 + a);
      x.fillStyle = rgb(hu, 0.9); x.fillRect(0, -1.5, 10, 3); x.restore();
    }
    // on the last floor her scarf shows, pale as frost: she was a Wren too
    if (floor >= 4) {
      x.strokeStyle = 'rgba(255,190,190,0.55)'; x.lineWidth = 3; x.lineCap = 'round';
      x.beginPath(); x.moveTo(-3, -20); x.quadraticCurveTo(-9, -19 + Math.sin(t * 0.06 + gh.id) * 2, -13, -16); x.stroke();
    }
    x.restore();
    // loop ring: how far through her borrowed seconds she is
    x.strokeStyle = rgb(hu, 0.55 * fade); x.lineWidth = 2;
    x.beginPath();
    const ry = fy - gd * 40;
    x.arc(fx, ry, 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (gh.i / gh.len));
    x.stroke();
  };

  /* ---------- the Hollow Hour ---------- */
  Renderer.prototype.drawHollow = function (x, t) {
    const g = this.g, L = g.L;
    const top = g.hy;
    if (top > this.cam.y + VH + 40) return;
    const bottom = Math.max(top + 60, this.cam.y + VH + 40);
    const gr = x.createLinearGradient(0, top - 30, 0, top + 140);
    gr.addColorStop(0, 'rgba(14,8,30,0)');
    gr.addColorStop(0.25, 'rgba(14,8,30,0.85)');
    gr.addColorStop(1, 'rgba(5,3,12,0.97)');
    x.fillStyle = gr;
    x.beginPath();
    x.moveTo(0, bottom);
    for (let px = 0; px <= L.pw; px += 20) {
      x.lineTo(px, top + Math.sin(px * 0.02 + t * 0.03) * 7 + Math.sin(px * 0.051 - t * 0.02) * 4);
    }
    x.lineTo(L.pw, bottom);
    x.closePath(); x.fill();
    // numerals sinking inside it
    x.font = '18px "IM Fell English", Georgia, serif';
    x.fillStyle = 'rgba(160,140,210,0.16)';
    const nums = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    for (let i = 0; i < 12; i++) {
      const nx = (i * 83 + 40) % L.pw, ny = top + 40 + ((i * 37 + t * 0.2) % 120);
      x.fillText(nums[i], nx, ny);
    }
  };

  /* ---------- particles ---------- */
  Renderer.prototype.burst = function (px, py, n, col, spread) {
    if (this.reduced) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (spread || 1.5) * (0.4 + Math.random());
      this.parts.push({ x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.5, life: 40 + Math.random() * 30, max: 70, col, r: 1 + Math.random() * 2 });
    }
  };
  Renderer.prototype.dust = function (px, py, n) {
    for (let i = 0; i < n; i++) this.parts.push({ x: px + (Math.random() - 0.5) * 16, y: py, vx: (Math.random() - 0.5) * 1.4, vy: -Math.random() * 0.8, life: 25 + Math.random() * 15, max: 40, col: 'rgba(230,215,190,0.6)', r: 1 + Math.random() * 1.5 });
  };
  Renderer.prototype.drawParts = function (x) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy *= 0.96; p.life--;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      x.globalAlpha = Math.min(1, p.life / 20);
      x.fillStyle = p.col; x.fillRect(p.x, p.y, p.r, p.r);
    }
    x.globalAlpha = 1;
  };

  /* ---------- HUD: a brass band above the picture, a line of story below ---------- */
  Renderer.prototype.drawHud = function (x, ui, t) {
    const g = this.g, st = this.st;
    x.save();
    x.textBaseline = 'alphabetic';
    // bands
    const tb = x.createLinearGradient(0, 0, 0, TOP);
    tb.addColorStop(0, '#161d42'); tb.addColorStop(1, '#10163a');
    x.fillStyle = tb; x.fillRect(0, 0, VW, TOP);
    x.fillStyle = '#0d1232'; x.fillRect(0, TOP + VH, VW, BOT);
    x.fillStyle = st.accent; x.fillRect(0, TOP - 2, VW, 2); x.fillRect(0, TOP + VH, VW, 2);

    // where we are
    x.fillStyle = st.accent;
    x.font = '13px "Alegreya Sans", system-ui, sans-serif';
    x.fillText(ui.floorLabel, 18, 21);
    x.fillStyle = '#f3e6c8';
    x.font = '22px "IM Fell English", Georgia, serif';
    x.fillText(this.def.name, 18, 45);

    // Lost Seconds: the total, and whether this room's is found
    const rx = VW - 18;
    x.textAlign = 'right';
    x.fillStyle = '#f3e6c8'; x.font = '20px "IM Fell English", Georgia, serif';
    x.fillText(`${ui.seconds} / 15`, rx - 20, 36);
    const tw = x.measureText(`${ui.seconds} / 15`).width;
    x.textAlign = 'left';
    const ix = rx - 20 - tw - 16;
    x.fillStyle = '#f6d27a'; x.beginPath(); x.arc(ix, 29, 8, 0, 7); x.fill();
    x.strokeStyle = '#8a5a1c'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(ix, 29); x.lineTo(ix, 24); x.moveTo(ix, 29); x.lineTo(ix + 4, 31); x.stroke();
    x.strokeStyle = g.secondTaken ? '#f6d27a' : 'rgba(243,230,200,0.45)';
    x.lineWidth = 1.5; x.beginPath(); x.arc(rx - 5, 29, 5, 0, 7);
    if (g.secondTaken) { x.fillStyle = '#f6d27a'; x.fill(); } else x.stroke();

    // echo slots
    const sx0 = ix - 40;
    for (let i = 0; i < 3; i++) {
      const sx = sx0 - (2 - i) * 26, sy = 44;
      const used = i < g.ghosts.length;
      x.fillStyle = used ? 'rgba(200,235,255,0.9)' : 'rgba(200,235,255,0.16)';
      x.beginPath(); x.arc(sx, sy - 22, 5.5, 0, 7); x.fill();
      x.beginPath(); x.moveTo(sx - 4.5, sy - 20); x.quadraticCurveTo(sx - 8, sy - 9, sx - 7.5, sy - 4); x.lineTo(sx + 7.5, sy - 4); x.quadraticCurveTo(sx + 8, sy - 9, sx + 4.5, sy - 20); x.fill();
    }

    // pocket watch: the seconds she can still take back
    const wx = sx0 - 2 * 26 - 40, wy = 28;
    x.fillStyle = '#efe2c4'; x.beginPath(); x.arc(wx, wy, 19, 0, 7); x.fill();
    x.strokeStyle = st.accent; x.lineWidth = 3; x.beginPath(); x.arc(wx, wy, 19, 0, 7); x.stroke();
    const left = g.rewindLeft() / 10;
    x.fillStyle = g.rw >= 0 ? 'rgba(90,130,220,0.7)' : 'rgba(201,161,74,0.6)';
    x.beginPath(); x.moveTo(wx, wy); x.arc(wx, wy, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); x.closePath(); x.fill();
    const ha = g.rw >= 0 ? -t * 0.25 : -Math.PI / 2 + 0.001;
    x.strokeStyle = '#2b2233'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(wx, wy); x.lineTo(wx + Math.cos(ha) * 13, wy + Math.sin(ha) * 13); x.stroke();
    x.beginPath(); x.moveTo(wx, wy); x.lineTo(wx + Math.cos(-Math.PI / 2 - 0.09) * 9, wy + Math.sin(-Math.PI / 2 - 0.09) * 9); x.stroke();

    // the bell: its ring fills before every toll
    if (g.L.toll) {
      const P = g.L.toll, p = (g.t % P) / P;
      const bx = wx - 52, by = 28;
      const swing = p > 0.8 ? Math.sin(t * 0.25) * (p - 0.8) * 1.2 : 0;
      x.strokeStyle = 'rgba(201,161,74,0.25)'; x.lineWidth = 3.5; x.beginPath(); x.arc(bx, by, 19, 0, 7); x.stroke();
      x.strokeStyle = st.accent; x.beginPath(); x.arc(bx, by, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); x.stroke();
      x.save(); x.translate(bx, by - 9); x.rotate(swing);
      if (g.gdir < 0) { x.translate(0, 9); x.scale(1, -1); x.translate(0, -9); }
      x.fillStyle = '#d9a94e';
      x.beginPath(); x.moveTo(-8, 14); x.quadraticCurveTo(-7, 0, 0, -1); x.quadraticCurveTo(7, 0, 8, 14); x.closePath(); x.fill();
      x.fillStyle = '#8a6a2c'; x.fillRect(-9, 13, 18, 3);
      x.restore();
    }

    // the story line, then the hint, set under the picture like a picture book
    const by2 = TOP + VH + 29;
    x.textAlign = 'center';
    const hint = this.def.hint && (ui.touch
      ? this.def.hint.replace('Arrow keys or A / D to move. Space to jump.', 'Use ◀ ▶ to move and ⤒ to jump.').replace(/hold R/g, 'hold ⟲').replace(/Hold R/g, 'Hold ⟲')
      : this.def.hint);
    if (ui.capA > 0.01) {
      x.globalAlpha = ui.capA;
      x.font = 'italic 20px "IM Fell English", Georgia, serif';
      x.fillStyle = '#f3e6c8';
      x.fillText(this.def.line, VW / 2, by2);
    }
    if (hint && ui.hintA > 0.01) {
      x.globalAlpha = ui.hintA;
      x.font = '16px "Alegreya Sans", system-ui, sans-serif';
      x.fillStyle = '#cfe3ff';
      x.fillText(hint, VW / 2, by2 - 2);
    }
    x.globalAlpha = 1;
    x.textAlign = 'left';
    x.restore();
  };

  function roundRect(x, px, py, w, h, r) {
    x.beginPath();
    x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
    x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
  }

  /* ---------- the last scene ---------- */
  Renderer.prototype.drawEnding = function (e) {
    const x = this.ctx, t = e.t;
    x.setTransform(SS, 0, 0, SS, 0, 0);
    x.fillStyle = '#0d1232'; x.fillRect(0, 0, VW, CH);
    x.fillStyle = '#e2b55a'; x.fillRect(0, TOP - 2, VW, 2); x.fillRect(0, TOP + VH, VW, 2);
    x.font = 'italic 20px "IM Fell English", Georgia, serif'; x.fillStyle = '#f3e6c8'; x.textAlign = 'center';
    x.fillText(e.strike ? 'Midnight' : '11:59 and 59 seconds', VW / 2, 36);
    x.textAlign = 'left';
    x.setTransform(SS, 0, 0, SS, 0, TOP * SS);
    x.save(); x.beginPath(); x.rect(0, 0, VW, VH); x.clip();
    const k = e.colorK;
    const sg = x.createLinearGradient(0, 0, 0, VH);
    sg.addColorStop(0, tint('#0a1236', 0.5 + k * 0.5)); sg.addColorStop(1, tint('#2c3f80', k));
    x.fillStyle = sg; x.fillRect(0, 0, VW, VH);
    // moon
    glow(x, 800, 80, 80, 'rgba(255,245,220,0.25)');
    x.fillStyle = '#fff6df'; x.beginPath(); x.arc(800, 80, 18, 0, 7); x.fill();
    // town below
    for (let h = 0; h < 22; h++) {
      const hx = h * 46 - 10 + hash(h, 1, 51) * 10, hw = 34 + hash(h, 2, 51) * 16, hh = 40 + hash(h, 3, 51) * 50;
      const col = ['#8a3b3b', '#3b6a8a', '#7a6a3b', '#4a7a4a', '#6a4a8a'][Math.floor(hash(h, 4, 51) * 5)];
      x.fillStyle = tint(shade(col, -0.3), k);
      x.fillRect(hx, VH - hh, hw, hh);
      x.beginPath(); x.moveTo(hx - 4, VH - hh); x.lineTo(hx + hw / 2, VH - hh - 18); x.lineTo(hx + hw + 4, VH - hh); x.fill();
      x.fillStyle = tint('#ffcf73', 0.3 + k * 0.7);
      x.fillRect(hx + 8, VH - hh + 12, 6, 8); if (hash(h, 5, 51) > 0.4) x.fillRect(hx + hw - 14, VH - hh + 24, 6, 8);
    }
    // the clock face
    const cx = 480, cy = 128, R = 92;
    x.fillStyle = 'rgba(4,6,18,0.5)'; x.beginPath(); x.arc(cx + 6, cy + 8, R + 14, 0, 7); x.fill();
    x.fillStyle = '#b48a3c'; x.beginPath(); x.arc(cx, cy, R + 14, 0, 7); x.fill();
    x.fillStyle = '#efe2c4'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill();
    x.fillStyle = '#3a2c22'; x.font = '22px "IM Fell English", Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const nums = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    x.font = '17px "IM Fell English", Georgia, serif';
    nums.forEach((n, i) => { const a = i / 12 * Math.PI * 2 - Math.PI / 2; x.fillText(n, cx + Math.cos(a) * (R - 18), cy + Math.sin(a) * (R - 18)); });
    const sec = e.strike ? Math.min(1, e.strikeT / 40) : 0;
    const ma = (59 + sec) / 60 * Math.PI * 2 - Math.PI / 2, hA = (11 + (59 + sec) / 60) / 12 * Math.PI * 2 - Math.PI / 2;
    const sa = (59 + sec) / 60 * Math.PI * 2 - Math.PI / 2;
    x.strokeStyle = '#2b2233'; x.lineCap = 'round';
    x.lineWidth = 6; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(hA) * 46, cy + Math.sin(hA) * 46); x.stroke();
    x.lineWidth = 4; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(ma) * 70, cy + Math.sin(ma) * 70); x.stroke();
    x.strokeStyle = '#a3322b'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(sa) * 78, cy + Math.sin(sa) * 78); x.stroke();
    x.fillStyle = '#2b2233'; x.beginPath(); x.arc(cx, cy, 6, 0, 7); x.fill();
    x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    // the balcony and everyone on it
    const BY = 292;
    x.fillStyle = 'rgba(4,6,18,0.5)'; x.fillRect(64, BY + 6, 840, 14);
    x.fillStyle = '#5b4428'; x.fillRect(60, BY, 840, 14);
    x.fillStyle = '#e2b55a'; x.fillRect(60, BY, 840, 3);
    x.fillStyle = '#5b4428'; for (let i = 0; i < 15; i++) x.fillRect(72 + i * 58, BY + 14, 5, 40);
    const count = e.ghostCount;
    for (let i = 0; i < count; i++) {
      const gx = 100 + i * (760 / Math.max(1, count - 1)), gy = BY;
      if (Math.abs(gx - 480) < 30) continue;
      const appear = Math.max(0, Math.min(1, (e.t - 30 - i * 6) / 40));
      if (appear <= 0) continue;
      x.save(); x.translate(gx, gy); x.scale(i % 2 ? -1 : 1, 1); x.globalAlpha = appear;
      if (e.freed && e.strike) {
        drawGirl(x, 0, true, false, '#e2b55a');
      } else {
        x.globalAlpha = appear * 0.6;
        x.fillStyle = 'rgba(200,235,255,0.85)';
        x.beginPath(); x.moveTo(-6, -24); x.quadraticCurveTo(-11, -10, -10, 0); x.lineTo(10, 0); x.quadraticCurveTo(11, -10, 6, -24); x.fill();
        x.beginPath(); x.arc(0, -25, 7.2, 0, 7); x.fill();
        // every echo still wears her scarf, each a different length
        x.strokeStyle = 'rgba(255,190,190,0.6)'; x.lineWidth = 3; x.lineCap = 'round';
        x.beginPath(); x.moveTo(-3, -20); x.lineTo(-6 - (i % 5) * 3, -18 + (i % 3)); x.stroke();
      }
      x.restore();
    }
    // Wren at the hammer, or her echo once she has given her second
    x.save(); x.translate(480, BY); x.scale(1.4, 1.4); x.scale(-1, 1);
    if (e.gave && e.strike) {
      x.globalAlpha = 0.65;
      x.fillStyle = 'rgba(200,235,255,0.9)';
      x.beginPath(); x.moveTo(-6, -24); x.quadraticCurveTo(-11, -10, -10, 0); x.lineTo(10, 0); x.quadraticCurveTo(11, -10, 6, -24); x.fill();
      x.beginPath(); x.arc(0, -25, 7.2, 0, 7); x.fill();
    } else drawGirl(x, 0, true, false, '#e2b55a');
    x.restore();
    // snow falls again once the bell has rung
    if (!this.snow) { this.snow = []; for (let i = 0; i < 140; i++) this.snow.push({ x: Math.random() * VW, y: Math.random() * VH, s: 0.3 + Math.random() * 0.9 }); }
    x.fillStyle = 'rgba(240,244,255,0.85)';
    for (const f of this.snow) {
      if (e.strike && !this.reduced) { f.y += f.s; f.x += Math.sin((f.y + f.s * 100) * 0.02) * 0.3; if (f.y > VH) { f.y = -4; f.x = Math.random() * VW; } }
      x.beginPath(); x.arc(f.x, f.y, f.s * 1.6, 0, 7); x.fill();
    }
    // the bell's ring, as a slow soft swell
    if (e.strike && e.strikeT < 120) {
      x.strokeStyle = `rgba(255,220,150,${0.35 * (1 - e.strikeT / 120)})`;
      x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, R + 20 + e.strikeT * 2, 0, 7); x.stroke();
    }
    x.restore();
  };

  root.BTRender = { Renderer, VW, VH, CH };
})(window);
