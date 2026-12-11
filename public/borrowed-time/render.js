/* Borrowed Time: drawing. A storybook clock tower with depth: a far wall that
 * drifts slower than the stones in front of it, blocks with a lit top face and
 * soft shadows, and a light map, so candles, lanterns and Wren's watch light
 * the dark. Every shape is drawn here in code, no image files.
 */
(function (root) {
  'use strict';
  const E = root.BTEngine;
  const { TS, BW, BH } = E;
  const VW = 960, VH = 540, SS = 2; // the window onto the tower, supersampling
  const TOP = 56, BOT = 44, CH = TOP + VH + BOT; // a HUD band above it, a line of story text below it
  const LIP = 7; // how much of a block's top face shows
  const PAR = 0.72; // how fast the far wall drifts compared with the stones

  const FLOOR_STYLE = [
    { wall: ['#1c2446', '#262f58'], tile: '#6a4e38', top: '#b88d5e', grain: '#4a3628', accent: '#c9a14a', shelf: '#8a6542', dark: 0.5 },
    { wall: ['#172042', '#212d5a'], tile: '#3c4a78', top: '#8494c4', grain: '#2a375e', accent: '#d2ab55', shelf: '#6c5a3c', dark: 0.48 },
    { wall: ['#1d1c3a', '#2c234a'], tile: '#64353a', top: '#a86a58', grain: '#47231f', accent: '#d8b25c', shelf: '#7a4a35', dark: 0.46 },
    { wall: ['#151d3a', '#202b54'], tile: '#4a5679', top: '#9aa6c8', grain: '#353f60', accent: '#c79a4e', shelf: '#5e5a66', dark: 0.44 },
    { wall: ['#1e1834', '#2e2140'], tile: '#634a2c', top: '#d4aa58', grain: '#46331c', accent: '#e2b55a', shelf: '#7a5a30', dark: 0.42 },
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
  function shade(c, k) {
    const a = hex(c);
    return rgb(k < 0 ? a.map(v => v * (1 + k)) : a.map(v => v + (255 - v) * k));
  }
  function lg(x, x0, y0, x1, y1, stops) {
    const g = x.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    return g;
  }
  function rg(x, cx, cy, r0, r1, stops, ox, oy) {
    const g = x.createRadialGradient(cx + (ox || 0), cy + (oy || 0), r0, cx, cy, r1);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    return g;
  }
  // a shiny ball lit from the upper left
  function ball(x, cx, cy, r, col) {
    x.fillStyle = rg(x, cx, cy, r * 0.1, r, [shade(col, 0.55), col, shade(col, -0.55)], -r * 0.35, -r * 0.4);
    x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
  }
  function glow(x, cx, cy, r, col) {
    const gr = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  function ellipse(x, cx, cy, rx, ry, col) { x.fillStyle = col; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); }

  function Renderer(canvas) {
    this.cv = canvas;
    canvas.width = VW * SS; canvas.height = CH * SS;
    this.ctx = canvas.getContext('2d');
    this.light = document.createElement('canvas');
    this.light.width = VW; this.light.height = VH;
    this.lx = this.light.getContext('2d');
    this.cam = { x: 0, y: 0 };
    this.parts = [];
    this.scarf = [];
    this.npcs = [];
    this.frame = 0;
    this.reduced = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  Renderer.prototype.load = function (game, idx, colorK, npcs) {
    this.g = game; this.idx = idx;
    this.def = game.def;
    this.st = FLOOR_STYLE[this.def.floor];
    this.colorK = colorK;
    this.parts.length = 0;
    this.scarf = [];
    this.ghostFx = {};
    this.npcs = npcs || [];
    const L = game.L;
    this.cam.x = Math.max(0, Math.min(L.pw - VW, game.wren.x - VW / 2));
    this.cam.y = Math.max(0, Math.min(L.ph - VH, game.wren.y - VH / 2));
    this.buildStatic();
  };

  /* ---------- the far wall and the stones, drawn once per room ---------- */
  Renderer.prototype.buildStatic = function () {
    const L = this.g.L, st = this.st;
    const solid = (tx, ty) => tx < 0 || ty < 0 || tx >= L.W || ty >= L.H || L.grid[ty * L.W + tx] === 1;
    const mk = () => { const c = document.createElement('canvas'); c.width = L.pw * SS; c.height = L.ph * SS; const x = c.getContext('2d'); x.scale(SS, SS); return [c, x]; };

    // far wall: plaster and stone, pillars, windows onto the town
    const [bc, b] = mk();
    b.fillStyle = lg(b, 0, 0, 0, L.ph, [st.wall[0], st.wall[1]]); b.fillRect(0, 0, L.pw, L.ph);
    // big ashlar blocks, faintly
    for (let yy = 0, r = 0; yy < L.ph; yy += 44, r++) {
      for (let xx = (r % 2) * -38; xx < L.pw; xx += 76) {
        const v = hash(xx, yy, 3) * 0.06;
        b.fillStyle = `rgba(255,255,255,${0.015 + v * 0.5})`; b.fillRect(xx + 1, yy + 1, 74, 42);
        b.fillStyle = 'rgba(0,0,0,0.18)'; b.fillRect(xx, yy + 42, 76, 2); b.fillRect(xx + 74, yy, 2, 44);
        b.fillStyle = 'rgba(255,235,200,0.04)'; b.fillRect(xx + 1, yy + 1, 73, 1);
      }
    }
    // grime and speckle
    for (let i = 0; i < L.pw * L.ph / 700; i++) {
      b.fillStyle = hash(i, 3, 7) > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
      b.fillRect(hash(i, 1, 7) * L.pw, hash(i, 2, 7) * L.ph, 1 + hash(i, 4, 7) * 3, 1 + hash(i, 5, 7) * 2);
    }
    this.windows = [];
    this.drawBackdrop(b, solid);
    // round pillars standing out from the far wall
    for (let px = 140 + hash(this.idx, 1, 9) * 80; px < L.pw - 60; px += 330) {
      const w = 34;
      b.fillStyle = 'rgba(0,0,0,0.25)'; b.fillRect(px + 8, 0, w, L.ph);
      b.fillStyle = lg(b, px, 0, px + w, 0, [shade(st.wall[1], 0.12), shade(st.wall[1], 0.22), shade(st.wall[1], 0.02), shade(st.wall[0], -0.35)]);
      b.fillRect(px, 0, w, L.ph);
      for (let yy = 60; yy < L.ph; yy += 140) {
        b.fillStyle = 'rgba(0,0,0,0.25)'; b.fillRect(px - 4, yy + 8, w + 8, 4);
        b.fillStyle = lg(b, px - 4, 0, px + w + 4, 0, [shade(st.accent, -0.35), shade(st.accent, -0.1), shade(st.accent, -0.55)]);
        b.fillRect(px - 4, yy, w + 8, 8);
      }
    }
    // the far wall sits back in the dark: haze toward the top and bottom
    b.fillStyle = lg(b, 0, 0, 0, L.ph, ['rgba(6,8,22,0.35)', 'rgba(6,8,22,0)', 'rgba(6,8,22,0)', 'rgba(6,8,22,0.3)']);
    b.fillRect(0, 0, L.pw, L.ph);
    this.back = bc;

    // how deep inside the stone each tile is, for shading big masses
    const depth = new Uint8Array(L.W * L.H);
    for (let i = 0; i < depth.length; i++) depth[i] = L.grid[i] === 1 ? 9 : 0;
    for (let pass = 0; pass < 4; pass++) {
      for (let ty = 0; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
        const i = ty * L.W + tx; if (!depth[i]) continue;
        let m = 9;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = tx + dx, ny = ty + dy;
          if (nx < 0 || ny < 0 || nx >= L.W || ny >= L.H) continue;
          m = Math.min(m, depth[ny * L.W + nx]);
        }
        depth[i] = Math.min(depth[i], m + 1);
      }
    }

    // the stones in front
    const [fc, x] = mk();
    // soft shadows thrown onto the far wall (light comes from the front, a little above)
    const sh = document.createElement('canvas'); sh.width = L.pw; sh.height = L.ph;
    const sx = sh.getContext('2d'); sx.fillStyle = '#000';
    for (let ty = 0; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
      const g = L.grid[ty * L.W + tx];
      if (g === 1) sx.fillRect(tx * TS, ty * TS, TS, TS);
      else if (g === 2) sx.fillRect(tx * TS, ty * TS, TS, 8);
    }
    for (const p of L.pends) { sx.beginPath(); sx.arc(p.px, p.py, 11, 0, 7); sx.fill(); }
    x.save();
    x.globalAlpha = 0.55;
    x.filter = 'blur(6px)';
    x.drawImage(sh, 7, 11);
    x.filter = 'none';
    x.globalAlpha = 0.35;
    x.drawImage(sh, 3, 4);
    x.restore();
    // a dark crease where floor meets wall
    for (let ty = 1; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
      if (!solid(tx, ty) || solid(tx, ty - 1) || L.grid[(ty - 1) * L.W + tx] === 2) continue;
      x.fillStyle = lg(x, 0, ty * TS - 26, 0, ty * TS, ['rgba(4,6,18,0)', 'rgba(4,6,18,0.4)']);
      x.fillRect(tx * TS, ty * TS - 26, TS, 26);
    }
    // block faces
    for (let ty = 0; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
      if (!solid(tx, ty)) continue;
      const px = tx * TS, py = ty * TS;
      x.fillStyle = lg(x, 0, py, 0, py + TS, [shade(st.tile, 0.06), st.tile, shade(st.tile, -0.12)]);
      x.fillRect(px, py, TS, TS);
      this.tileTexture(x, px, py, tx, ty, false);
    }
    // the deeper inside a mass of stone, the darker: blurred so it reads as volume, kept inside the stone
    {
      const dc = document.createElement('canvas'); dc.width = L.pw; dc.height = L.ph;
      const dx = dc.getContext('2d');
      const tmp = document.createElement('canvas'); tmp.width = L.pw; tmp.height = L.ph;
      const tx2 = tmp.getContext('2d');
      for (let ty = 0; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
        const d = depth[ty * L.W + tx];
        if (d > 1) { tx2.fillStyle = `rgba(6,6,16,${Math.min(0.6, (d - 1) * 0.17)})`; tx2.fillRect(tx * TS, ty * TS, TS, TS); }
      }
      dx.filter = 'blur(12px)'; dx.drawImage(tmp, 0, 0); dx.filter = 'none';
      dx.globalCompositeOperation = 'destination-in'; dx.drawImage(sh, 0, 0);
      x.drawImage(dc, 0, 0);
    }
    // bevels: lit from above and the left
    for (let ty = 0; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
      if (!solid(tx, ty)) continue;
      const px = tx * TS, py = ty * TS;
      if (!solid(tx, ty + 1)) { x.fillStyle = lg(x, 0, py + TS - 7, 0, py + TS, ['rgba(0,0,0,0)', 'rgba(0,0,0,0.45)']); x.fillRect(px, py + TS - 7, TS, 7); }
      if (!solid(tx - 1, ty)) { x.fillStyle = lg(x, px, 0, px + 6, 0, ['rgba(255,236,200,0.2)', 'rgba(255,236,200,0)']); x.fillRect(px, py, 6, TS); }
      if (!solid(tx + 1, ty)) { x.fillStyle = lg(x, px + TS - 7, 0, px + TS, 0, ['rgba(0,0,0,0)', 'rgba(0,0,0,0.4)']); x.fillRect(px + TS - 7, py, 7, TS); }
    }
    // top faces: the near edge of each ledge, seen from a little above
    for (let ty = 1; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
      if (!solid(tx, ty) || solid(tx, ty - 1)) continue;
      const px = tx * TS, py = ty * TS;
      const l = !solid(tx - 1, ty) || solid(tx - 1, ty - 1), r = !solid(tx + 1, ty) || solid(tx + 1, ty - 1);
      x.fillStyle = lg(x, 0, py - LIP, 0, py + 1, [shade(st.top, -0.35), st.top, shade(st.top, 0.25)]);
      x.beginPath();
      x.moveTo(px, py + 1); x.lineTo(px + (l ? 3 : 0), py - LIP); x.lineTo(px + TS - (r ? 3 : 0), py - LIP); x.lineTo(px + TS, py + 1);
      x.closePath(); x.fill();
      x.fillStyle = 'rgba(255,240,205,0.45)'; x.fillRect(px, py, TS, 1.2);
      // worn spots
      if (hash(tx, ty, 17) > 0.6) { x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(px + 4 + hash(tx, ty, 18) * 14, py - LIP + 2, 6, 2); }
    }
    // shelves: planks with a top, a front and iron brackets
    for (let ty = 0; ty < L.H; ty++) for (let tx = 0; tx < L.W; tx++) {
      if (L.grid[ty * L.W + tx] !== 2) continue;
      const px = tx * TS, py = ty * TS;
      x.fillStyle = lg(x, 0, py - LIP + 2, 0, py + 1, [shade(st.shelf, -0.25), shade(st.shelf, 0.3)]);
      x.fillRect(px, py - LIP + 2, TS, LIP - 1);
      x.fillStyle = lg(x, 0, py, 0, py + 9, [shade(st.shelf, 0.1), shade(st.shelf, -0.35)]);
      x.fillRect(px, py, TS, 9);
      x.fillStyle = 'rgba(255,240,205,0.4)'; x.fillRect(px, py, TS, 1);
      x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(px + TS - 1, py - 4, 1, 13);
      if (tx % 2 === 0) {
        x.fillStyle = shade(st.accent, -0.45);
        x.beginPath(); x.moveTo(px + 11, py + 9); x.lineTo(px + 19, py + 9); x.lineTo(px + 15, py + 20); x.closePath(); x.fill();
        x.fillStyle = st.accent; x.fillRect(px + 11, py + 9, 8, 1.5);
      }
    }
    // pendulum pivots: brass hubs bolted into the stone
    for (const p of L.pends) {
      ball(x, p.px, p.py, 12, st.accent);
      x.fillStyle = shade(st.accent, -0.6); x.beginPath(); x.arc(p.px, p.py, 4, 0, 7); x.fill();
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; x.fillStyle = shade(st.accent, 0.4); x.fillRect(p.px + Math.cos(a) * 8 - 1, p.py + Math.sin(a) * 8 - 1, 2, 2); }
    }
    // scratches: someone was here before
    if (this.def.scratch) {
      const s = this.def.scratch;
      x.save();
      x.font = 'italic 15px "IM Fell English", Georgia, serif';
      x.translate((s.x + 1) * TS, (s.y + 1) * TS + 18);
      x.rotate(-0.03);
      x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillText(s.text, 1, 1);
      x.fillStyle = 'rgba(230,220,200,0.4)'; x.fillText(s.text, 0, 0);
      x.restore();
    }
    // Master Hale's speaking tubes, run down from the ceiling
    for (const n of this.npcs) if (n.tube) drawTubePipe(x, n, st);
    this.static = fc;
  };

  Renderer.prototype.tileTexture = function (x, px, py, tx, ty, deep) {
    const f = this.def.floor, st = this.st;
    if (deep) return;
    x.fillStyle = st.grain;
    if (f === 2) {
      // library: spines of books shelved in the stone, each with a rounded back
      let cx = px + 2;
      while (cx < px + TS - 3) {
        const w = 3 + Math.floor(hash(cx, ty, 11) * 4);
        const col = BOOK_COL[Math.floor(hash(cx, ty, 12) * BOOK_COL.length)];
        const top = py + 6 + hash(cx, ty, 13) * 5;
        x.fillStyle = lg(x, cx, 0, cx + w - 1, 0, [shade(col, 0.15), col, shade(col, -0.4)]);
        x.globalAlpha = 0.8;
        x.fillRect(cx, top, w - 1, py + TS - 4 - top);
        x.fillStyle = 'rgba(230,190,110,0.35)'; x.fillRect(cx, top + 4, w - 1, 1);
        cx += w;
      }
      x.globalAlpha = 1;
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(px, py + TS - 4, TS, 4);
    } else if (f === 1 || f === 3) {
      // dressed stone blocks with a highlight on the top edge of each
      const off = ty % 2 ? 9 : 21;
      x.fillStyle = 'rgba(0,0,0,0.28)';
      x.fillRect(px, py + (ty % 2 ? 14 : 0), TS, 1.5); x.fillRect(px + off, py, 1.5, TS);
      x.fillStyle = 'rgba(255,255,255,0.08)';
      x.fillRect(px, py + (ty % 2 ? 15.5 : 1.5), TS, 1); x.fillRect(px + off + 1.5, py, 1, TS);
    } else if (f === 4) {
      // brass plates with domed rivets
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(px, py + TS - 1, TS, 1); x.fillRect(px + TS - 1, py, 1, TS);
      x.fillStyle = 'rgba(255,230,170,0.12)'; x.fillRect(px + 1, py + 1, TS - 2, 1);
      if ((tx + ty) % 3 === 0) { ball(x, px + 5, py + 6, 1.8, st.accent); ball(x, px + TS - 5, py + 6, 1.8, st.accent); }
    } else {
      // planks with grain and knots
      x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(px, py + 14, TS, 1);
      x.globalAlpha = 0.45; x.fillStyle = st.grain;
      for (let k = 0; k < 3; k++) x.fillRect(px + 2, py + 5 + k * 8 + hash(tx, ty + k, 5) * 3, TS - 4 - hash(tx, k, 6) * 10, 1);
      x.globalAlpha = 1;
      if (hash(tx, ty, 8) > 0.75) ellipse(x, px + 8 + hash(tx, ty, 9) * 14, py + 22, 2.5, 1.5, 'rgba(40,24,14,0.5)');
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
      this.windows.push({ x: px + ww / 2, y: py + wh / 2, r: wh * 0.75 });
      x.save();
      // deep stone reveal: the wall is thick here
      archPath(x, px - 10, py - 10, ww + 20, wh + 20); x.fillStyle = shade(this.st.wall[1], 0.12); x.fill();
      archPath(x, px - 6, py - 6, ww + 12, wh + 12); x.fillStyle = lg(x, px - 6, 0, px + ww + 6, 0, [shade(this.st.wall[0], -0.45), shade(this.st.wall[1], -0.1), shade(this.st.wall[0], -0.55)]); x.fill();
      archPath(x, px, py, ww, wh); x.clip();
      // sky
      x.fillStyle = lg(x, 0, py, 0, py + wh, [tint('#0b1440', 0.4 + k * 0.6), tint('#2b3f7a', k)]);
      x.fillRect(px, py, ww, wh);
      if (n === 0) { glow(x, px + ww * 0.7, py + 38, 40, 'rgba(255,248,225,0.3)'); ball(x, px + ww * 0.7, py + 38, 12, '#fff3d6'); }
      // two rows of rooftops far below, the far one paler
      const base = py + wh;
      for (let row = 0; row < 2; row++) {
        for (let h = 0; h < 8; h++) {
          const hx = px - 14 + h * 19 + hash(h, n + row * 9, 21) * 8, hw = 16 + hash(h, n, 22 + row) * 10, hh = (row ? 18 : 34) + hash(h, n + row, 23) * 26;
          const col = ['#8a3b3b', '#3b6a8a', '#7a6a3b', '#4a7a4a', '#6a4a8a'][Math.floor(hash(h, n + row, 24) * 5)];
          const yb = base - (row ? 22 : 0);
          x.fillStyle = tint(shade(col, row ? -0.55 : -0.3), k * (row ? 0.6 : 1));
          x.fillRect(hx, yb - hh, hw, hh);
          x.fillStyle = tint(shade(col, row ? -0.65 : -0.5), k);
          x.fillRect(hx + hw * 0.65, yb - hh, hw * 0.35, hh);
          x.fillStyle = tint(shade('#5a4a5a', row ? -0.4 : -0.1), k);
          x.beginPath(); x.moveTo(hx - 3, yb - hh); x.lineTo(hx + hw / 2, yb - hh - 12); x.lineTo(hx + hw + 3, yb - hh); x.fill();
          x.fillStyle = 'rgba(240,244,255,0.55)';
          x.beginPath(); x.moveTo(hx - 3, yb - hh); x.lineTo(hx + hw / 2, yb - hh - 12); x.lineTo(hx + hw / 2, yb - hh - 9); x.lineTo(hx, yb - hh); x.fill();
          if (!row) {
            x.fillStyle = tint('#ffcf73', 0.3 + k * 0.7);
            x.globalAlpha = 0.5 + k * 0.5;
            if (hash(h, n, 25) > 0.3) x.fillRect(hx + 4, yb - hh + 8, 4, 5);
            if (hash(h, n, 26) > 0.5) x.fillRect(hx + hw - 9, yb - hh + 16, 4, 5);
            x.globalAlpha = 1;
          }
        }
      }
      // snow, frozen in mid-air, nearer flakes bigger
      for (let i = 0; i < 46; i++) {
        const r = 0.5 + hash(i, n, 31) * 1.8;
        x.fillStyle = `rgba(240,244,255,${0.45 + r * 0.25})`;
        x.beginPath(); x.arc(px + hash(i, n, 32) * ww, py + hash(i, n, 33) * wh, r, 0, 7); x.fill();
      }
      // cold glass sheen
      x.fillStyle = lg(x, px, py, px + ww, py + wh, ['rgba(255,255,255,0.08)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0.04)']);
      x.fillRect(px, py, ww, wh);
      x.restore();
      // leading and mullions, with a lit edge
      x.strokeStyle = shade(this.st.wall[0], -0.5); x.lineWidth = 5;
      x.beginPath(); x.moveTo(px + ww / 2, py + 4); x.lineTo(px + ww / 2, py + wh); x.moveTo(px, py + wh * 0.55); x.lineTo(px + ww, py + wh * 0.55); x.stroke();
      x.strokeStyle = 'rgba(200,215,255,0.18)'; x.lineWidth = 1;
      x.beginPath(); x.moveTo(px + ww / 2 - 2, py + 6); x.lineTo(px + ww / 2 - 2, py + wh); x.moveTo(px, py + wh * 0.55 - 2); x.lineTo(px + ww, py + wh * 0.55 - 2); x.stroke();
      // sill with snow-light on it
      x.fillStyle = shade(this.st.wall[1], 0.2); x.fillRect(px - 10, py + wh + 4, ww + 20, 6);
      x.fillStyle = 'rgba(200,215,255,0.25)'; x.fillRect(px - 10, py + wh + 4, ww + 20, 1.5);
      // moonlight falling in a long shape across the wall below
      x.fillStyle = lg(x, 0, py + wh, 0, py + wh + 160, ['rgba(170,190,255,0.10)', 'rgba(170,190,255,0)']);
      x.beginPath(); x.moveTo(px, py + wh + 10); x.lineTo(px + ww, py + wh + 10); x.lineTo(px + ww + 40, py + wh + 160); x.lineTo(px + 40, py + wh + 160); x.fill();
    });
    // floor-specific silhouettes on the far wall: shaded gears, bell ropes
    if (f === 4 || f === 1 || f === 0) {
      const nG = f === 0 ? 3 : 4;
      for (let i = 0; i < nG; i++) {
        const gx = hash(i, 1, 41 + f) * L.pw, gy = (f === 0 ? 60 + hash(i, 2, 42) * 140 : hash(i, 2, 41) * L.ph), r = f === 0 ? 22 + hash(i, 3, 42) * 18 : 40 + hash(i, 3, 41) * 50;
        x.fillStyle = 'rgba(0,0,0,0.18)'; gear(x, gx + 6, gy + 8, r, 10 + (i % 3) * 2);
        x.fillStyle = lg(x, gx - r, gy - r, gx + r, gy + r, ['rgba(201,161,74,0.16)', 'rgba(60,45,30,0.12)']);
        gear(x, gx, gy, r, 10 + (i % 3) * 2);
        x.fillStyle = 'rgba(0,0,0,0.2)'; x.beginPath(); x.arc(gx, gy, r * 0.3, 0, 7); x.fill();
      }
    } else if (f === 3) {
      for (let i = 0; i < 5; i++) {
        const bx = 60 + i * (L.pw / 5), h = 60 + hash(i, 4, 43) * 160;
        x.fillStyle = 'rgba(0,0,0,0.2)'; x.fillRect(bx + 3, 0, 3, h);
        x.fillStyle = lg(x, bx, 0, bx + 3, 0, ['rgba(200,170,120,0.25)', 'rgba(90,70,50,0.25)']); x.fillRect(bx, 0, 3, h);
        x.fillStyle = 'rgba(200,170,120,0.25)'; x.beginPath(); x.ellipse(bx + 1.5, h + 6, 4, 8, 0, 0, 7); x.fill();
      }
    } else if (f === 2) {
      // tall cases of books receding into the dark
      for (let i = 0; i < 3; i++) {
        const bx = 40 + hash(i, 1, 44) * (L.pw - 160), bw = 90, top = L.ph * 0.25;
        x.fillStyle = 'rgba(0,0,0,0.2)'; x.fillRect(bx, top, bw, L.ph - top);
        for (let yy = top + 8; yy < L.ph; yy += 30) {
          for (let xx = bx + 4; xx < bx + bw - 6; xx += 5) {
            x.fillStyle = rgb(hex(BOOK_COL[Math.floor(hash(xx, yy, 45) * 6)]), 0.18);
            x.fillRect(xx, yy + hash(xx, yy, 46) * 5, 4, 22);
          }
          x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(bx, yy + 26, bw, 4);
        }
      }
    }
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
  function drawTubePipe(x, n, st) {
    const mouth = n.y - 46;
    x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(n.x + 3, n.top, 8, mouth - n.top + 4);
    x.fillStyle = lg(x, n.x - 4, 0, n.x + 4, 0, [shade(st.accent, -0.3), shade(st.accent, 0.35), shade(st.accent, -0.5)]);
    x.fillRect(n.x - 4, n.top, 8, mouth - n.top);
    for (let yy = n.top + 30; yy < mouth - 10; yy += 60) { x.fillStyle = shade(st.accent, -0.55); x.fillRect(n.x - 6, yy, 12, 4); }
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
    // the far wall drifts more slowly than the stones
    const bx = cx * PAR + (L.pw - VW) * (1 - PAR) / 2, by = cy * PAR + (L.ph - VH) * (1 - PAR) / 2;
    this.backOff = { x: bx - cx, y: by - cy };

    x.setTransform(SS, 0, 0, SS, 0, 0);
    x.fillStyle = '#0b1028'; x.fillRect(0, 0, VW, CH);
    x.save();
    x.translate(0, TOP);
    x.beginPath(); x.rect(0, 0, VW, VH); x.clip();
    x.drawImage(this.back, bx * SS, by * SS, VW * SS, VH * SS, 0, 0, VW, VH);
    x.drawImage(this.static, cx * SS, cy * SS, VW * SS, VH * SS, 0, 0, VW, VH);
    x.translate(-cx, -cy);

    this.drawWires(x);
    this.drawNpcs(x, t, ui);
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
    this.drawLight(x, cx, cy, t);
    if (ui.near && !ui.talk && g.rw < 0) this.drawPrompt(x, ui.near.x - cx, ui.near.y - cy, ui.touch);
    if (g.rw >= 0) {
      // rewinding: the world drains to blue, edges darken, nothing flashes
      x.fillStyle = 'rgba(70,110,200,0.16)'; x.fillRect(0, 0, VW, VH);
      const vg = x.createRadialGradient(VW / 2, VH / 2, VH * 0.35, VW / 2, VH / 2, VH * 0.85);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,15,40,0.55)');
      x.fillStyle = vg; x.fillRect(0, 0, VW, VH);
    }
    if (ui.fade > 0) { x.fillStyle = `rgba(8,10,26,${ui.fade})`; x.fillRect(0, 0, VW, VH); }
    if (ui.talk) this.drawTalk(x, ui.talk, t);
    x.restore();
    x.setTransform(SS, 0, 0, SS, 0, 0);
    this.drawHud(x, ui, t);
  };

  /* ---------- light: the dark of the stopped tower, and what pushes it back ---------- */
  Renderer.prototype.drawLight = function (x, cx, cy, t) {
    const g = this.g, L = g.L, lx = this.lx;
    lx.globalCompositeOperation = 'source-over';
    lx.clearRect(0, 0, VW, VH);
    lx.fillStyle = `rgba(4,6,22,${this.st.dark - this.colorK * 0.12})`;
    lx.fillRect(0, 0, VW, VH);
    lx.globalCompositeOperation = 'destination-out';
    const lights = [];
    const flick = this.reduced ? 1 : 1 + Math.sin(t * 0.09) * 0.02 + Math.sin(t * 0.23) * 0.015;
    const w = g.wren;
    lights.push([w.x + BW / 2, w.y + BH / 2, 170, 0.95]);
    for (const gh of g.ghosts) lights.push([gh.b.x + BW / 2, gh.b.y + BH / 2, 90, 0.6 * (gh.i < 6 ? gh.i / 6 : 1)]);
    L.checkpoints.forEach((c, i) => {
      const lit = i === g.cp || (g.cp >= 0 && c.y >= L.checkpoints[g.cp].y);
      lights.push([c.x + TS / 2, c.y + 6, lit ? 190 * flick : 60, lit ? 1 : 0.5]);
    });
    if (L.exit) lights.push([L.exit.x + L.exit.w / 2, L.exit.y + L.exit.h / 2, this.def.final ? 260 : 170 * flick, 1]);
    if (L.second && !g.secondTaken) lights.push([L.second.x + L.second.w / 2, L.second.y + L.second.h / 2, 80, 0.85]);
    L.plates.forEach((p, i) => { if (g.pressed[i]) lights.push([p.x + TS / 2, p.y + TS / 2, 70, 0.6]); });
    for (const n of this.npcs) lights.push([n.x, n.y - 20, 80, 0.45]);
    const ox = this.backOff.x, oy = this.backOff.y;
    for (const wn of this.windows) lights.push([wn.x - ox, wn.y - oy, wn.r, 0.55]);
    for (const [px, py, r, a] of lights) {
      const sx = px - cx, sy = py - cy;
      if (sx < -r || sy < -r || sx > VW + r || sy > VH + r) continue;
      const gr = lx.createRadialGradient(sx, sy, 0, sx, sy, r);
      gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(0.5, `rgba(0,0,0,${a * 0.55})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      lx.fillStyle = gr; lx.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    x.drawImage(this.light, 0, 0, VW, VH);
    // warm candle bloom on top
    x.save();
    x.globalCompositeOperation = 'lighter';
    L.checkpoints.forEach((c, i) => {
      const lit = i === g.cp || (g.cp >= 0 && c.y >= L.checkpoints[g.cp].y);
      if (lit) glow(x, c.x + TS / 2 - cx, c.y + 8 - cy, 60 * flick, 'rgba(255,170,70,0.16)');
    });
    if (L.exit) glow(x, L.exit.x + L.exit.w / 2 - cx, L.exit.y + L.exit.h * 0.6 - cy, 80, 'rgba(255,170,80,0.12)');
    glow(x, w.x + BW / 2 - cx - 4, w.y + BH * 0.6 - cy, 26, 'rgba(255,215,140,0.10)');
    x.restore();
  };

  Renderer.prototype.drawWires = function (x) {
    const L = this.g.L;
    x.save();
    x.lineCap = 'round';
    for (const p of L.plates) {
      for (const d of L.doors) {
        if (d.id !== p.id) continue;
        const sx = p.x + TS / 2, sy = p.inv ? p.y + 4 : p.y + TS - 4;
        const ex = d.x + TS / 2, ey = d.top ? d.y : d.y + d.h;
        const path = () => { x.beginPath(); x.moveTo(sx, sy); x.quadraticCurveTo((sx + ex) / 2, Math.max(sy, ey) + 30, ex, ey); };
        x.setLineDash([]);
        x.strokeStyle = 'rgba(0,0,0,0.3)'; x.lineWidth = 3; x.save(); x.translate(2, 3); path(); x.stroke(); x.restore();
        x.setLineDash([3, 5]); x.lineWidth = 2; x.globalAlpha = 0.5;
        x.strokeStyle = PLATE_COL[p.id]; path(); x.stroke();
        x.globalAlpha = 1;
      }
    }
    x.restore();
  };

  Renderer.prototype.drawPends = function (x) {
    const st = this.st;
    this.g.L.pends.forEach((p, i) => {
      const q = this.g.pp[i].cur;
      // rod, with its shadow on the far wall
      x.lineCap = 'round';
      x.strokeStyle = 'rgba(4,6,18,0.35)'; x.lineWidth = 5;
      x.beginPath(); x.moveTo(p.px + 6, p.py + 9); x.lineTo(q.cx + 6, q.top + 9); x.stroke();
      x.strokeStyle = shade(st.accent, -0.4); x.lineWidth = 5;
      x.beginPath(); x.moveTo(p.px, p.py); x.lineTo(q.cx, q.top); x.stroke();
      x.strokeStyle = shade(st.accent, 0.35); x.lineWidth = 1.5;
      x.beginPath(); x.moveTo(p.px - 1, p.py); x.lineTo(q.cx - 1, q.top); x.stroke();
      // bob hanging under the plank: a polished brass disc
      const by = q.top + 28;
      ellipse(x, q.cx + 6, by + 9, 21, 21, 'rgba(4,6,18,0.35)');
      ball(x, q.cx, by, 21, shade(st.accent, -0.05));
      x.strokeStyle = shade(st.accent, -0.45); x.lineWidth = 1.5; x.beginPath(); x.arc(q.cx, by, 15, 0, 7); x.stroke();
      ball(x, q.cx, by, 4, shade(st.accent, -0.3));
      // plank: a thick board with a lit top
      x.fillStyle = 'rgba(4,6,18,0.35)'; x.fillRect(q.x + 5, q.top + 8, q.w, 12);
      x.fillStyle = lg(x, 0, q.top - LIP + 2, 0, q.top, [shade('#8a6040', -0.3), shade('#8a6040', 0.3)]);
      x.fillRect(q.x + 2, q.top - LIP + 2, q.w - 4, LIP - 2);
      x.fillStyle = lg(x, 0, q.top, 0, q.top + 12, ['#8a6040', '#5a3a22']);
      x.fillRect(q.x, q.top, q.w, 12);
      x.fillStyle = st.accent; x.fillRect(q.x, q.top, q.w, 2);
      ball(x, q.x + 5, q.top + 7, 2, st.accent); ball(x, q.x + q.w - 5, q.top + 7, 2, st.accent);
    });
  };

  Renderer.prototype.drawPlates = function (x) {
    const g = this.g;
    g.L.plates.forEach((p, i) => {
      const on = g.pressed[i];
      const h = on ? 3 : 6, col = PLATE_COL[p.id];
      const y = p.inv ? p.y : p.y + TS - h;
      const fy = p.inv ? y + h : y; // the face that is pressed
      // base housing
      x.fillStyle = 'rgba(4,6,18,0.4)'; x.fillRect(p.x + 1, p.inv ? p.y : p.y + TS - 3, TS - 2, 3);
      x.fillStyle = lg(x, 0, y, 0, y + h, p.inv ? [shade(col, -0.5), shade(col, on ? 0.15 : -0.1)] : [shade(col, on ? 0.15 : -0.1), shade(col, -0.5)]);
      x.fillRect(p.x + 3, y, TS - 6, h);
      // its top face
      x.fillStyle = shade(col, on ? 0.45 : 0.25);
      x.beginPath();
      if (!p.inv) { x.moveTo(p.x + 3, fy); x.lineTo(p.x + 5, fy - 3); x.lineTo(p.x + TS - 5, fy - 3); x.lineTo(p.x + TS - 3, fy); }
      else { x.moveTo(p.x + 3, fy); x.lineTo(p.x + 5, fy + 3); x.lineTo(p.x + TS - 5, fy + 3); x.lineTo(p.x + TS - 3, fy); }
      x.fill();
      if (on) {
        const gr = x.createRadialGradient(p.x + TS / 2, fy, 0, p.x + TS / 2, fy, 30);
        gr.addColorStop(0, rgb(hex(col), 0.4)); gr.addColorStop(1, rgb(hex(col), 0));
        x.fillStyle = gr; x.fillRect(p.x - 14, fy - 30, TS + 28, 60);
      }
    });
  };

  Renderer.prototype.drawDoors = function (x) {
    for (const d of this.g.doors) {
      const D = d.d, col = PLATE_COL[D.id];
      // the slot in the stone it slides into
      x.fillStyle = lg(x, D.x, 0, D.x + TS, 0, ['rgba(0,0,0,0.55)', 'rgba(0,0,0,0.3)', 'rgba(0,0,0,0.6)']);
      x.fillRect(D.x + 2, D.y, TS - 4, D.h);
      const r = this.g.doorRect(d, d.open);
      if (r) {
        x.fillStyle = 'rgba(4,6,18,0.35)'; x.fillRect(r.x + 7, r.y + 6, r.w - 6, r.h);
        // oak boards, rounded by light from the left
        x.fillStyle = lg(x, r.x + 3, 0, r.x + r.w - 3, 0, ['#7a5438', '#5f402a', '#4a3020']);
        x.fillRect(r.x + 3, r.y, r.w - 6, r.h);
        x.fillStyle = 'rgba(0,0,0,0.3)';
        for (let k = 1; k < 3; k++) x.fillRect(r.x + 3 + k * 8, r.y, 1, r.h);
        // iron bands with rivets, tinted by its plate
        for (let yy = r.y + 10; yy < r.y + r.h - 4; yy += 34) {
          x.fillStyle = lg(x, 0, yy, 0, yy + 5, [shade(col, -0.05), shade(col, -0.6)]);
          x.fillRect(r.x + 2, yy, r.w - 4, 5);
          ball(x, r.x + 7, yy + 2.5, 1.5, '#d8d0c0'); ball(x, r.x + r.w - 7, yy + 2.5, 1.5, '#d8d0c0');
        }
        x.fillStyle = col; x.fillRect(r.x + 3, D.top ? r.y + r.h - 4 : r.y, r.w - 6, 4);
        x.fillStyle = 'rgba(255,240,210,0.25)'; x.fillRect(r.x + 3, r.y, 1.5, r.h);
      }
      // lamp
      const ly = D.top ? D.y - 8 : D.y + D.h + 8;
      if (d.open > 0.5) glow(x, D.x + TS / 2, Math.max(8, ly), 16, rgb(hex(col), 0.5));
      ball(x, D.x + TS / 2, Math.max(8, ly), 4, d.open > 0.5 ? col : '#4a4a5a');
    }
  };

  Renderer.prototype.drawBooks = function (x, t) {
    this.g.books.forEach((b, i) => {
      const col = BOOK_COL[i % BOOK_COL.length];
      const bx = b.x + 2, by = b.y + 3, bw = TS - 5, bh = TS - 4;
      ellipse(x, bx + bw / 2 + 4, by + bh + 3, bw / 2, 3, 'rgba(4,6,18,0.35)');
      // pages seen from above, then the cover, then the rounded spine
      x.fillStyle = lg(x, 0, by - 5, 0, by, ['#d8c8a4', '#f3e8cc']);
      x.beginPath(); x.moveTo(bx + 5, by); x.lineTo(bx + 8, by - 5); x.lineTo(bx + bw + 2, by - 5); x.lineTo(bx + bw, by); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(150,120,80,0.5)'; x.lineWidth = 0.7;
      for (let k = 1; k < 4; k++) { x.beginPath(); x.moveTo(bx + 6 + k, by - k * 1.2); x.lineTo(bx + bw - 1 + k * 0.6, by - k * 1.2); x.stroke(); }
      x.fillStyle = lg(x, bx, by, bx + bw, by + bh, [shade(col, 0.18), col, shade(col, -0.35)]);
      x.fillRect(bx, by, bw, bh);
      x.fillStyle = lg(x, bx, 0, bx + 6, 0, [shade(col, -0.5), shade(col, 0.1), shade(col, -0.35)]);
      x.fillRect(bx, by, 6, bh);
      x.fillStyle = this.st.accent;
      x.fillRect(bx + 10, by + 7, 12, 1.5); x.fillRect(bx + 10, by + bh - 9, 12, 1.5);
      x.strokeStyle = this.st.accent; x.lineWidth = 1; x.strokeRect(bx + 12, by + 11, 8, 8);
      if (b.s === 0) {
        // frost: stopped time glitters very slowly, never flashes
        x.fillStyle = 'rgba(200,235,255,0.18)'; x.fillRect(bx, by, bw, bh);
        x.strokeStyle = 'rgba(200,236,255,0.8)'; x.lineWidth = 1.5;
        x.strokeRect(bx - 0.5, by - 0.5, bw + 1, bh + 1);
        x.fillStyle = 'rgba(225,245,255,0.8)';
        for (let k = 0; k < 4; k++) {
          const a = t * 0.004 + k * 1.6 + i;
          x.fillRect(b.x + TS / 2 + Math.cos(a) * 19, b.y + TS / 2 + Math.sin(a) * 19, 2, 2);
        }
      }
    });
  };

  Renderer.prototype.drawLanterns = function (x, t) {
    const g = this.g;
    g.L.checkpoints.forEach((c, i) => {
      const lit = i === g.cp || (g.cp >= 0 && c.y >= g.L.checkpoints[g.cp].y);
      const px = c.x + TS / 2, py = c.y + TS - 4;
      ellipse(x, px + 3, py + 2, 9, 2.5, 'rgba(4,6,18,0.4)');
      // iron post foot
      x.fillStyle = '#2a2230'; x.fillRect(px - 1.5, py - 5, 3, 5);
      // glass
      x.fillStyle = lit ? rg(x, px, py - 13, 1, 10, ['#fff7d8', '#ffd48a', 'rgba(230,140,60,0.9)']) : lg(x, px - 6, 0, px + 6, 0, ['rgba(160,170,200,0.45)', 'rgba(90,100,130,0.35)']);
      x.fillRect(px - 6, py - 21, 12, 15);
      if (lit) { x.fillStyle = '#fff8e0'; x.beginPath(); x.ellipse(px, py - 13 + Math.sin(t * 0.05) * 0.6, 1.6, 3.4, 0, 0, 7); x.fill(); }
      x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(px - 5, py - 20, 1.5, 12);
      // brass cap and base
      x.fillStyle = lg(x, px - 8, 0, px + 8, 0, [shade(this.st.accent, 0.3), this.st.accent, shade(this.st.accent, -0.5)]);
      x.beginPath(); x.moveTo(px - 8, py - 21); x.lineTo(px, py - 28); x.lineTo(px + 8, py - 21); x.closePath(); x.fill();
      x.fillRect(px - 7, py - 7, 14, 3);
      x.fillStyle = '#2a2230'; x.fillRect(px - 0.75, py - 21, 1.5, 15);
      ball(x, px, py - 29, 2, this.st.accent);
    });
  };

  Renderer.prototype.drawExit = function (x, t) {
    const e = this.g.L.exit;
    if (!e) return;
    x.save();
    const cxp = e.x + e.w / 2;
    if (e.inv) { x.translate(0, e.y * 2 + e.h); x.scale(1, -1); }
    if (this.def.final) {
      glow(x, cxp, e.y + 10, 120, 'rgba(255,200,110,0.25)');
      // the great bell, hanging from the beam: cast bronze, lit from the left
      const bx = cxp - 70, by = e.y - 150;
      const bellPath = (ox, oy) => { x.beginPath(); x.moveTo(bx - 52 + ox, by + 120 + oy); x.quadraticCurveTo(bx - 46 + ox, by + oy, bx + ox, by + oy); x.quadraticCurveTo(bx + 46 + ox, by + oy, bx + 52 + ox, by + 120 + oy); x.closePath(); };
      bellPath(8, 10); x.fillStyle = 'rgba(4,6,18,0.4)'; x.fill();
      bellPath(0, 0); x.fillStyle = lg(x, bx - 52, 0, bx + 52, 0, ['#6a4a1c', '#e2b55a', '#b08a3c', '#5a3a14']); x.fill();
      x.fillStyle = lg(x, 0, by + 112, 0, by + 124, ['#f0d080', '#8a6020']); x.fillRect(bx - 56, by + 114, 112, 9);
      x.fillStyle = 'rgba(255,240,200,0.3)'; x.fillRect(bx - 24, by + 22, 5, 80);
      x.fillStyle = 'rgba(0,0,0,0.2)'; x.fillRect(bx - 48, by + 70, 96, 3); x.fillRect(bx - 45, by + 54, 90, 2);
      // the hammer on its arm, waiting for one more second
      x.fillStyle = 'rgba(4,6,18,0.4)'; x.fillRect(cxp - 3 + 6, e.y - 56 + 8, 6, 76);
      x.fillStyle = lg(x, cxp - 3, 0, cxp + 3, 0, ['#9a7a3c', '#5a3a1c']); x.fillRect(cxp - 3, e.y - 56, 6, 76);
      x.save(); x.translate(cxp, e.y - 56); x.rotate(-0.5);
      x.fillStyle = lg(x, 0, -5, 0, 3, ['#8a6a34', '#4b3014']); x.fillRect(-46, -5, 48, 8);
      x.fillStyle = lg(x, -58, -12, -40, 10, ['#f0d080', '#c59b4d', '#6a4a1c']); x.fillRect(-58, -12, 18, 22);
      x.restore();
      ball(x, cxp, e.y - 56, 5, '#e2b55a');
      x.fillStyle = lg(x, cxp - 16, 0, cxp + 16, 0, ['#7a5a34', '#4a3018']); x.fillRect(cxp - 16, e.y + 20, 32, 40);
      x.fillStyle = '#e2b55a'; x.fillRect(cxp - 16, e.y + 20, 32, 4);
    } else {
      glow(x, cxp, e.y + e.h * 0.55, 80, 'rgba(255,196,110,0.22)');
      // stone frame standing proud of the wall
      archPath(x, e.x - 9 + 5, e.y - 3 + 7, e.w + 18, e.h + 3); x.fillStyle = 'rgba(4,6,18,0.4)'; x.fill();
      archPath(x, e.x - 9, e.y - 3, e.w + 18, e.h + 3); x.fillStyle = lg(x, e.x - 9, 0, e.x + e.w + 9, 0, [shade(this.st.accent, 0.25), this.st.accent, shade(this.st.accent, -0.45)]); x.fill();
      // the reveal: thick walls, lit inside
      archPath(x, e.x - 3, e.y + 3, e.w + 6, e.h - 3);
      x.fillStyle = lg(x, 0, e.y, 0, e.y + e.h, ['#ffe9b8', '#f4b464', '#d98a40']); x.fill();
      x.save(); archPath(x, e.x - 3, e.y + 3, e.w + 6, e.h - 3); x.clip();
      x.fillStyle = 'rgba(120,60,20,0.35)'; x.fillRect(e.x - 3, e.y, 5, e.h); x.fillRect(e.x + e.w - 2, e.y, 5, e.h);
      // stairs going up beyond the door
      for (let k = 0; k < 5; k++) { x.fillStyle = `rgba(150,80,30,${0.12 + k * 0.05})`; x.fillRect(cxp - 8 + k * 3, e.y + e.h - 8 - k * 7, 14, 3); }
      x.restore();
      // the door itself, swung open against the frame
      x.fillStyle = lg(x, e.x - 3, 0, e.x + 6, 0, ['#4a3020', '#7a5438']);
      x.beginPath(); x.moveTo(e.x - 3, e.y + 18); x.lineTo(e.x + 6, e.y + 24); x.lineTo(e.x + 6, e.y + e.h - 2); x.lineTo(e.x - 3, e.y + e.h); x.closePath(); x.fill();
      ball(x, e.x + 3, e.y + e.h * 0.6, 1.6, '#e2b55a');
    }
    x.restore();
  };

  Renderer.prototype.drawSecond = function (x, t) {
    const s = this.g.L.second;
    if (!s || this.g.secondTaken) return;
    const cx = s.x + s.w / 2, cy = s.y + s.h / 2 + Math.sin(t * 0.03) * 2;
    glow(x, cx, cy, 34, 'rgba(255,215,120,0.45)');
    ellipse(x, cx, s.y + s.h + 14, 6, 2, 'rgba(4,6,18,0.25)');
    ball(x, cx, cy, 8, '#f6d27a');
    x.fillStyle = 'rgba(255,250,230,0.9)'; x.beginPath(); x.arc(cx, cy, 5, 0, 7); x.fill();
    x.strokeStyle = '#8a5a1c'; x.lineWidth = 1.3;
    const a = t * 0.02;
    x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * 4, cy + Math.sin(a) * 4); x.stroke();
    x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx, cy - 3.5); x.stroke();
    ball(x, cx, cy - 9.5, 1.8, '#e2b55a');
  };

  /* ---------- Wren ---------- */
  Renderer.prototype.drawWren = function (x, t, ui) {
    const g = this.g, w = g.wren, gd = g.gdir;
    const fx = w.x + BW / 2, fy = gd > 0 ? w.y + BH : w.y;
    const run = w.gt && Math.abs(w.vx) > 0.3;
    this.runPhase = (this.runPhase || 0) + (run ? Math.abs(w.vx) * 0.09 : 0);
    if (w.gt) ellipse(x, fx + 2, fy, 11, 3, 'rgba(4,6,18,0.45)');
    // scarf: a little chain that trails behind her, shorter with every rewind
    const n = ui.scarf;
    const neck = { x: fx - w.face * 2, y: fy - gd * 20 };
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
    const path = (ox, oy) => { x.beginPath(); this.scarf.forEach((p, i) => i ? x.lineTo(p.x + ox, p.y + oy) : x.moveTo(p.x + ox, p.y + oy)); };
    x.strokeStyle = 'rgba(4,6,18,0.3)'; x.lineWidth = 5; path(3, 5); x.stroke();
    x.strokeStyle = '#8a2420'; x.lineWidth = 5; path(0, 0.8); x.stroke();
    x.strokeStyle = '#cf4236'; x.lineWidth = 3.4; path(0, -0.4); x.stroke();
    x.strokeStyle = 'rgba(255,200,180,0.35)'; x.lineWidth = 1; path(0, -1.6); x.stroke();
    x.restore();

    x.save();
    x.translate(fx, fy);
    if (gd < 0) x.scale(1, -1);
    x.scale(w.face, 1);
    if (g.rw >= 0) x.globalAlpha = 0.85;
    drawGirl(x, this.runPhase, w.gt, this.st.accent, w.vy * gd);
    x.restore();
  };

  // origin at her feet, facing right, y up is negative; shaded as if lit from the upper left
  function drawGirl(x, ph, grounded, accent, vy) {
    const sw = grounded ? Math.sin(ph) * 3 : 1.5;
    const bob = grounded ? Math.abs(Math.sin(ph)) * 0.8 : 0;
    x.save(); x.translate(0, -bob);
    // back leg, then front leg: woollen stockings and boots
    const leg = (dx, near) => {
      x.fillStyle = near ? '#3a3050' : '#251e34';
      x.fillRect(dx - 1.6, -10, 3.4, 9);
      x.fillStyle = lg(x, 0, -3, 0, 0, [near ? '#5a3c28' : '#3a2618', '#24160e']);
      x.beginPath(); x.moveTo(dx - 2, -3.5); x.lineTo(dx + 2, -3.5); x.lineTo(dx + 3.6, -1); x.lineTo(dx + 3.6, 0); x.lineTo(dx - 2.2, 0); x.closePath(); x.fill();
    };
    leg(-1.8 - sw, false); leg(1.6 + sw, true);
    // coat: a bell shape, light on the left edge and dark on the right
    x.fillStyle = lg(x, -9, 0, 9, 0, ['#4a6cb8', '#33529a', '#1f3470']);
    x.beginPath(); x.moveTo(-5.5, -22); x.quadraticCurveTo(-8, -15, -9.5, -7.5); x.quadraticCurveTo(0, -5.2, 9.5, -7.5); x.quadraticCurveTo(8, -15, 5.5, -22); x.closePath(); x.fill();
    x.fillStyle = 'rgba(0,0,0,0.25)'; x.beginPath(); x.moveTo(-9.5, -7.5); x.quadraticCurveTo(0, -5.2, 9.5, -7.5); x.lineTo(9.4, -9.2); x.quadraticCurveTo(0, -7, -9.4, -9.2); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(-5, -21, 1.4, 12);
    // buttons
    ball(x, 2.2, -17.5, 1.1, accent); ball(x, 2.6, -13.5, 1.1, accent);
    // pocket watch on its chain, glowing faintly: the one thing still ticking
    x.strokeStyle = accent; x.lineWidth = 0.8; x.beginPath(); x.moveTo(-2.5, -16); x.quadraticCurveTo(-0.5, -12, -3.8, -11); x.stroke();
    glow(x, -4, -10.5, 5, 'rgba(255,220,140,0.5)');
    ball(x, -4, -10.5, 2, '#f0d58c');
    // arm, swinging
    x.save(); x.translate(4, -20); x.rotate(grounded ? -sw * 0.12 : -0.5);
    x.fillStyle = lg(x, -1.5, 0, 2, 0, ['#3a5aa4', '#22397a']); x.fillRect(-1.5, 0, 3.4, 8.5);
    x.fillStyle = '#f0cfae'; x.beginPath(); x.arc(0.2, 9.4, 1.7, 0, 7); x.fill();
    x.restore();
    // head
    x.fillStyle = rg(x, 0, -25.5, 0.5, 6.2, ['#ffe6cc', '#f0cfae', '#d0a888'], -1.8, -2);
    x.beginPath(); x.arc(0, -25.5, 5.9, 0, 7); x.fill();
    // hair: an auburn bob with a lit crown
    x.fillStyle = lg(x, -6, -32, 4, -20, ['#b85a34', '#8f3f25', '#5a2412']);
    x.beginPath(); x.arc(-0.5, -26.5, 6.4, Math.PI * 0.95, Math.PI * 2.05); x.lineTo(5.6, -24); x.lineTo(2.5, -27.4); x.lineTo(-6.3, -21.2); x.closePath(); x.fill();
    x.fillRect(-6.7, -27, 3.2, 7);
    x.strokeStyle = 'rgba(255,190,150,0.45)'; x.lineWidth = 0.8; x.beginPath(); x.arc(-0.8, -26.8, 5.3, Math.PI * 1.15, Math.PI * 1.6); x.stroke();
    // eye with a catchlight, brow, cheek
    x.fillStyle = '#2b1d1a'; x.beginPath(); x.ellipse(3.3, -25, 0.95, 1.25, 0, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.fillRect(3.4, -25.7, 0.6, 0.6);
    x.strokeStyle = '#6a2a18'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(2.2, -27.2); x.lineTo(4.3, -27); x.stroke();
    x.fillStyle = 'rgba(220,110,100,0.4)'; x.beginPath(); x.ellipse(2.8, -22.8, 1.5, 0.8, 0, 0, 7); x.fill();
    x.strokeStyle = '#8a4a3a'; x.lineWidth = 0.5; x.beginPath(); x.moveTo(4, -21.7); x.lineTo(5, -21.9); x.stroke();
    // scarf knot, wound twice
    x.fillStyle = lg(x, 0, -22, 0, -18, ['#e0503f', '#9a2a22']);
    x.beginPath(); x.ellipse(0, -20.2, 5.6, 2.2, 0, 0, 7); x.fill();
    x.restore();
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

    glow(x, fx, fy - gd * 14, 40, rgb(hu, 0.22 * fade));
    if (b.gt) ellipse(x, fx, fy, 10, 2.5, `rgba(150,200,255,${0.25 * fade})`);
    x.save();
    x.translate(fx, fy);
    if (gd < 0) x.scale(1, -1);
    x.scale(face, 1);
    x.globalAlpha = 0.7 * fade;
    // hesitation (Library on): a slight tremble when she waits
    if (floor >= 2 && idle) x.rotate(Math.sin(t * 0.05 + gh.id) * 0.04);
    const sw = moving ? Math.sin(fxs.ph) * 2 : 0;
    drawCloak(x, hu, sw, t, gh.id);
    // a raised hand: she waves when her loop begins again
    if (fxs.wave > 0) {
      const a = Math.sin(fxs.wave * 0.35) * 0.5;
      x.save(); x.translate(5, -18); x.rotate(-1.9 + a);
      x.fillStyle = rgb(hu, 0.9); x.fillRect(0, -1.5, 10, 3); x.beginPath(); x.arc(10.5, 0, 2, 0, 7); x.fill(); x.restore();
    }
    // on the last floor her scarf shows, pale as frost: she was a Wren too
    if (floor >= 4) {
      x.strokeStyle = 'rgba(255,190,190,0.6)'; x.lineWidth = 3; x.lineCap = 'round';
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

  // a hooded cloak with a ragged hem, lit from inside, never Wren's silhouette
  function drawCloak(x, hu, sw, t, seed) {
    x.fillStyle = lg(x, -10, -30, 10, 0, [rgb(hu.map(v => Math.min(255, v + 30)), 0.95), rgb(hu, 0.8), rgb(hu.map(v => v * 0.6), 0.6)]);
    x.beginPath();
    x.moveTo(-6, -24);
    x.quadraticCurveTo(-11, -10, -10 + sw, 0);
    for (let k = 0; k <= 4; k++) x.lineTo(-10 + sw + k * 5, k % 2 ? -3 : 0);
    x.quadraticCurveTo(11, -10, 6, -24);
    x.closePath(); x.fill();
    // folds
    x.strokeStyle = 'rgba(80,120,170,0.3)'; x.lineWidth = 0.8;
    x.beginPath(); x.moveTo(-2, -20); x.quadraticCurveTo(-4, -10, -5 + sw, -2); x.moveTo(3, -20); x.quadraticCurveTo(4, -10, 4 + sw, -2); x.stroke();
    // hood
    x.fillStyle = rg(x, 0, -25, 1, 7.5, [rgb(hu.map(v => Math.min(255, v + 40)), 1), rgb(hu, 0.85)], -2, -2);
    x.beginPath(); x.arc(0, -25, 7.4, 0, 7); x.fill();
    x.fillStyle = rg(x, 1.5, -24.5, 0.5, 4.8, ['rgba(20,40,80,0.85)', 'rgba(40,70,110,0.55)']);
    x.beginPath(); x.arc(1.5, -24.5, 4.7, 0, 7); x.fill();
    // eyes, glowing softly
    x.fillStyle = 'rgba(235,250,255,0.95)';
    x.beginPath(); x.ellipse(3.4, -24.7, 0.9, 1.1, 0, 0, 7); x.ellipse(0.4, -24.7, 0.8, 1.1, 0, 0, 7); x.fill();
  }

  /* ---------- the people of Evermoor, frozen at 11:59 ---------- */
  Renderer.prototype.drawNpcs = function (x, t, ui) {
    for (const n of this.npcs) {
      if (n.tube) { drawHorn(x, n, this.st, t); continue; }
      ellipse(x, n.x + 2, n.y, 12 * n.P.h / 38, 3, 'rgba(4,6,18,0.45)');
      x.save(); x.translate(n.x, n.y); x.scale(n.face, 1);
      drawPerson(x, n.P, t, true, n.seed);
      x.restore();
    }
  };
  function drawHorn(x, n, st, t) {
    const mouth = n.y - 46;
    // elbow and horn, brass, turned to face into the room
    x.save(); x.translate(n.x, mouth); x.scale(n.face, 1);
    x.fillStyle = lg(x, -4, 0, 4, 0, [shade(st.accent, -0.3), shade(st.accent, 0.35), shade(st.accent, -0.5)]);
    x.fillRect(-4, -2, 8, 8);
    x.fillStyle = lg(x, 0, 0, 0, 14, [shade(st.accent, 0.4), st.accent, shade(st.accent, -0.55)]);
    x.beginPath(); x.moveTo(-4, 4); x.lineTo(4, 4); x.lineTo(16, -4); x.lineTo(16, 16); x.lineTo(4, 10); x.lineTo(-4, 10); x.closePath(); x.fill();
    x.fillStyle = rg(x, 16, 6, 1, 10, ['#1a1208', shade(st.accent, -0.4)]);
    x.beginPath(); x.ellipse(16, 6, 3, 10, 0, 0, 7); x.fill();
    x.strokeStyle = shade(st.accent, 0.5); x.lineWidth = 1; x.beginPath(); x.ellipse(16, 6, 3, 10, 0, -1.6, 1.2); x.stroke();
    // a little brass plate beneath it
    x.fillStyle = shade(st.accent, -0.2); x.fillRect(-6, 22, 14, 7);
    x.fillStyle = 'rgba(40,24,10,0.7)'; x.fillRect(-4, 24.5, 10, 1); x.fillRect(-4, 26.5, 7, 1);
    x.restore();
  }

  // origin at the feet, facing right; everyone is drawn 38 units tall, then scaled
  function drawPerson(x, P, t, frozen, seed) {
    const s = P.h / 38;
    x.save(); x.scale(s, s);
    const coatL = shade(P.coat, 0.22), coatD = shade(P.coat, -0.45);
    const child = P.h < 30;
    // legs and boots
    x.fillStyle = shade(P.coat, -0.6);
    x.fillRect(-4, -9, 3.2, 8.5); x.fillRect(1, -9, 3.2, 8.5);
    x.fillStyle = '#24160e';
    x.fillRect(-4.6, -2, 4.6, 2); x.fillRect(0.6, -2, 4.8, 2);
    // prop behind the body
    if (P.pose === 'pole') {
      x.fillStyle = lg(x, 6, 0, 8, 0, ['#8a6a40', '#4a3018']); x.fillRect(6.5, -66, 1.8, 58);
      x.fillStyle = '#2a2230'; x.fillRect(5.5, -68, 4, 4);
      glow(x, 7.5, -70, 8, 'rgba(255,200,120,0.6)');
      x.fillStyle = '#fff0c0'; x.beginPath(); x.ellipse(7.5, -70, 1.3, 2.4, 0, 0, 7); x.fill();
    }
    if (P.pose === 'rope') {
      x.fillStyle = lg(x, 3, 0, 6, 0, ['#d8b880', '#8a6a3a']); x.fillRect(3.5, -120, 2.6, 112);
      for (let yy = -116; yy < -10; yy += 5) { x.fillStyle = 'rgba(0,0,0,0.2)'; x.fillRect(3.5, yy, 2.6, 1); }
      x.fillStyle = '#b5303a'; x.fillRect(3, -44, 3.6, 10);
    }
    // long coat
    x.fillStyle = lg(x, -9, 0, 9, 0, [coatL, P.coat, coatD]);
    x.beginPath(); x.moveTo(-6, -27); x.quadraticCurveTo(-8, -16, -9, -6); x.quadraticCurveTo(0, -4.4, 9, -6); x.quadraticCurveTo(8, -16, 6, -27); x.closePath(); x.fill();
    x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(-0.4, -26, 0.8, 20);
    if (P.apron) {
      x.fillStyle = lg(x, -4, 0, 6, 0, [shade(P.apron, 0.15), P.apron, shade(P.apron, -0.3)]);
      x.beginPath(); x.moveTo(-3, -22); x.lineTo(5, -22); x.lineTo(6, -7); x.lineTo(-4, -7); x.closePath(); x.fill();
    }
    // collar trim and buttons
    x.fillStyle = P.trim; x.fillRect(-5.5, -27.5, 11, 2);
    if (!P.apron) { ball(x, 2, -22, 0.9, P.trim); ball(x, 2, -18, 0.9, P.trim); ball(x, 2, -14, 0.9, P.trim); }
    // arms and what they hold
    const arm = (sx, sy, ang, len) => {
      x.save(); x.translate(sx, sy); x.rotate(ang);
      x.fillStyle = lg(x, -1.6, 0, 1.8, 0, [coatL, coatD]); x.fillRect(-1.7, 0, 3.4, len);
      x.fillStyle = P.skin; x.beginPath(); x.arc(0, len + 0.8, 1.7, 0, 7); x.fill();
      x.restore();
    };
    switch (P.pose) {
      case 'bench':
        arm(4, -25, -1.1, 9);
        x.fillStyle = '#c0c0c8'; x.fillRect(12.5, -23, 5, 1); // a fine screwdriver, raised
        x.fillStyle = '#8a3a2a'; x.fillRect(11, -23.4, 2, 1.8);
        break;
      case 'pole': arm(4, -25, -2.3, 9); break;
      case 'throw':
        arm(3.5, -25, -2.9, 9);
        ball(x, 2.5, -36, 2.6, '#f4f8ff');
        break;
      case 'basket':
        arm(4, -25, -0.25, 10);
        x.fillStyle = lg(x, 3, -12, 13, -6, ['#c89a5a', '#7a5428']);
        x.beginPath(); x.moveTo(3, -13); x.lineTo(14, -13); x.lineTo(12.5, -6); x.lineTo(4.5, -6); x.closePath(); x.fill();
        x.strokeStyle = '#7a5428'; x.lineWidth = 1; x.beginPath(); x.arc(8.5, -13, 5, Math.PI, 0); x.stroke();
        ball(x, 6.5, -14, 2.2, '#d89a4a'); ball(x, 10.5, -14, 2.2, '#c88a3a');
        break;
      case 'lamp':
        arm(4, -25, -0.9, 9);
        x.fillStyle = '#2a2230'; x.fillRect(11, -20, 1, 4);
        glow(x, 11.5, -13, 12, 'rgba(255,200,120,0.5)');
        x.fillStyle = rg(x, 11.5, -13, 0.5, 4, ['#fff7d8', '#ffc870']); x.fillRect(9, -16, 5, 6);
        x.fillStyle = '#4a3a2a'; x.fillRect(8.5, -17, 6, 1.5); x.fillRect(8.5, -10.5, 6, 1.5);
        break;
      case 'book': case 'sing':
        arm(4, -25, -0.8, 7.5);
        x.save(); x.translate(9, -19); x.rotate(-0.35);
        x.fillStyle = P.pose === 'sing' ? '#2a3a6a' : '#6a2a2a'; x.fillRect(-4, -1, 9, 6);
        x.fillStyle = '#f3e8cc'; x.fillRect(-3.5, -1.6, 4, 5.5); x.fillRect(0.6, -1.6, 4, 5.5);
        x.fillStyle = 'rgba(80,60,40,0.5)'; for (let k = 0; k < 3; k++) { x.fillRect(-3, k * 1.5, 3, 0.4); x.fillRect(1, k * 1.5, 3, 0.4); }
        x.restore();
        break;
      case 'rope': arm(3.5, -25, -2.8, 9.5); arm(-1, -25, -3.0, 11); break;
      case 'speech':
        arm(4, -25, -1.9, 9);
        x.save(); x.translate(-3, -19); x.rotate(0.2);
        x.fillStyle = '#efe2c4'; x.fillRect(-2, 0, 6, 9);
        x.fillStyle = '#c9a14a'; x.fillRect(-2.5, -0.5, 7, 1.4); x.fillRect(-2.5, 8.5, 7, 1.4);
        x.restore();
        break;
    }
    // head
    const hy = child ? -31.5 : -31.5, hr = child ? 6.2 : 5.5;
    x.fillStyle = rg(x, 0, hy, 0.5, hr + 0.4, [shade(P.skin, 0.2), P.skin, shade(P.skin, -0.25)], -1.6, -2);
    x.beginPath(); x.arc(0.5, hy, hr, 0, 7); x.fill();
    // hair
    const hairG = lg(x, -6, hy - 7, 4, hy + 3, [shade(P.hair, 0.3), P.hair, shade(P.hair, -0.4)]);
    x.fillStyle = hairG;
    if (P.hat !== 'bonnet' && P.hat !== 'scarf') {
      x.beginPath(); x.arc(0, hy - 0.8, hr + 0.4, Math.PI * 0.9, Math.PI * 1.95); x.lineTo(-1, hy - 1); x.lineTo(-5.6, hy + 3); x.closePath(); x.fill();
      if (P.hat === 'bun') { x.beginPath(); x.arc(-5.5, hy - 3, 2.8, 0, 7); x.fill(); }
      if (P.pose === 'sing' || P.name === 'Ada') { x.fillRect(-6, hy - 2, 2.4, 9); }
    }
    if (P.beard) {
      x.fillStyle = lg(x, 0, hy, 0, hy + 8, [shade(P.hair, 0.1), shade(P.hair, -0.2)]);
      x.beginPath(); x.moveTo(-2, hy + 1); x.quadraticCurveTo(1, hy + 9, 6, hy + 1.5); x.lineTo(5, hy + 3); x.quadraticCurveTo(2, hy + 2, 0, hy + 3); x.closePath(); x.fill();
    }
    // face
    x.fillStyle = '#2b1d1a'; x.beginPath(); x.ellipse(3.4, hy - 0.6, 0.8, 1.05, 0, 0, 7); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(3.5, hy - 1.3, 0.5, 0.5);
    x.strokeStyle = shade(P.hair, -0.2); x.lineWidth = 0.6; x.beginPath(); x.moveTo(2.2, hy - 2.6); x.lineTo(4.6, hy - 2.4); x.stroke();
    x.fillStyle = 'rgba(200,100,90,0.35)'; x.beginPath(); x.ellipse(3, hy + 1.8, 1.4, 0.7, 0, 0, 7); x.fill();
    if (P.pose === 'sing') { x.fillStyle = '#5a2a2a'; x.beginPath(); x.ellipse(4.6, hy + 2.6, 0.8, 1, 0, 0, 7); x.fill(); }
    if (P.glasses) { x.strokeStyle = '#c9a14a'; x.lineWidth = 0.6; x.beginPath(); x.arc(3.6, hy - 0.5, 1.7, 0, 7); x.stroke(); x.beginPath(); x.moveTo(1.9, hy - 0.6); x.lineTo(-1.5, hy - 1.2); x.stroke(); }
    // hats
    const hatG = c => lg(x, -7, 0, 7, 0, [shade(c, 0.25), c, shade(c, -0.45)]);
    switch (P.hat) {
      case 'cap': x.fillStyle = hatG('#4a4a3a'); x.beginPath(); x.ellipse(0, hy - 4.5, 6.2, 2.6, 0, Math.PI, 0); x.fill(); x.fillRect(2, hy - 4.6, 6.5, 1.4); break;
      case 'bonnet':
        x.fillStyle = hatG('#e8d8c0'); x.beginPath(); x.arc(-0.5, hy - 0.5, hr + 1.8, Math.PI * 0.55, Math.PI * 1.95); x.lineTo(5, hy - 2); x.closePath(); x.fill();
        x.fillStyle = '#c84a5a'; x.fillRect(-1, hy + 4, 4, 1.4);
        break;
      case 'scarf': x.fillStyle = hatG('#8a5a3a'); x.beginPath(); x.arc(-0.5, hy - 0.4, hr + 1.4, Math.PI * 0.6, Math.PI * 1.9); x.lineTo(4, hy - 3.2); x.closePath(); x.fill(); break;
      case 'tall':
        x.fillStyle = hatG('#1e2436'); x.fillRect(-5, hy - 15, 10, 11);
        x.fillStyle = '#c9a14a'; x.fillRect(-5.4, hy - 5.5, 10.8, 1.6); ball(x, 0.5, hy - 11, 1.6, '#e2b55a');
        x.fillStyle = '#1e2436'; x.fillRect(0, hy - 4.6, 7.5, 1.2);
        break;
      case 'top':
        x.fillStyle = hatG('#15121a'); x.fillRect(-4.5, hy - 16, 9, 11.5); x.fillRect(-7, hy - 5.4, 14, 1.8);
        x.fillStyle = '#6a2a3a'; x.fillRect(-4.5, hy - 8, 9, 1.8);
        break;
    }
    // frost: they are stopped, so a little rime gathers on the top of everything
    if (frozen) {
      x.fillStyle = 'rgba(220,240,255,0.55)';
      x.fillRect(-6, -27.6, 12, 0.9);
      const top = P.hat === 'tall' ? hy - 15 : P.hat === 'top' ? hy - 16 : hy - hr - 0.8;
      x.fillRect(-3.5, top, 7, 0.9);
      for (let k = 0; k < 3; k++) {
        const a = t * 0.003 + k * 2.1 + (seed || 0);
        x.fillStyle = `rgba(230,246,255,${0.5 + 0.3 * Math.sin(a * 2)})`;
        x.fillRect(Math.cos(a) * 9, -20 + Math.sin(a) * 14, 1.2, 1.2);
      }
    }
    x.restore();
  }

  /* ---------- talking ---------- */
  Renderer.prototype.drawPrompt = function (x, sx, sy, touch) {
    const label = touch ? 'Talk' : 'E  Talk';
    x.save();
    x.font = '500 13px "Alegreya Sans", system-ui, sans-serif';
    const w = x.measureText(label).width + 16, h = 22, px = sx - w / 2, py = sy - h - 6;
    x.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(x, px + 2, py + 3, w, h, 7); x.fill();
    x.fillStyle = lg(x, 0, py, 0, py + h, ['#232c5e', '#141a3d']); roundRect(x, px, py, w, h, 7); x.fill();
    x.strokeStyle = 'rgba(226,181,90,0.85)'; x.lineWidth = 1.2; roundRect(x, px, py, w, h, 7); x.stroke();
    x.fillStyle = '#141a3d'; x.beginPath(); x.moveTo(sx - 5, py + h - 0.5); x.lineTo(sx + 5, py + h - 0.5); x.lineTo(sx, py + h + 5); x.fill();
    x.fillStyle = '#f3e6c8'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(label, sx, py + h / 2 + 1);
    x.restore();
  };

  Renderer.prototype.drawTalk = function (x, tk, t) {
    const bw = 760, bh = 150, bx = (VW - bw) / 2, by = VH - bh - 16;
    x.save();
    x.fillStyle = 'rgba(0,0,0,0.4)'; roundRect(x, bx + 4, by + 6, bw, bh, 14); x.fill();
    x.fillStyle = lg(x, 0, by, 0, by + bh, ['rgba(30,38,82,0.97)', 'rgba(16,21,50,0.97)']); roundRect(x, bx, by, bw, bh, 14); x.fill();
    x.strokeStyle = '#c9a14a'; x.lineWidth = 2; roundRect(x, bx, by, bw, bh, 14); x.stroke();
    x.strokeStyle = 'rgba(226,181,90,0.3)'; x.lineWidth = 1; roundRect(x, bx + 5, by + 5, bw - 10, bh - 10, 10); x.stroke();
    // portrait in a brass ring
    const pr = 54, pcx = bx + 24 + pr, pcy = by + bh / 2;
    x.save();
    x.beginPath(); x.arc(pcx, pcy, pr, 0, 7); x.clip();
    this.drawPortrait(x, tk.face, pcx, pcy, pr, t);
    x.restore();
    x.strokeStyle = lg(x, pcx - pr, pcy - pr, pcx + pr, pcy + pr, ['#f0d58c', '#c9a14a', '#6e5220']); x.lineWidth = 5;
    x.beginPath(); x.arc(pcx, pcy, pr, 0, 7); x.stroke();
    // name, role and the line
    const tx = pcx + pr + 24, tw = bx + bw - 28 - tx;
    x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    x.fillStyle = tk.face.kind === 'hollow' ? '#c7b4ff' : '#e2b55a';
    x.font = '22px "IM Fell English", Georgia, serif';
    x.fillText(tk.name, tx, by + 36);
    const nw = x.measureText(tk.name).width;
    x.fillStyle = '#a9b4d6'; x.font = 'italic 15px "IM Fell English", Georgia, serif';
    if (tk.role) x.fillText(tk.role, tx + nw + 10, by + 36);
    x.fillStyle = '#f3e6c8'; x.font = '20px "Alegreya Sans", system-ui, sans-serif';
    const shown = tk.text.slice(0, Math.floor(tk.chars));
    wrap(x, tk.text, tw).reduce((acc, line, li) => {
      const part = shown.slice(acc, acc + line.length);
      x.fillText(part, tx, by + 68 + li * 27);
      return acc + line.length + 1;
    }, 0);
    // what to press, once the line is all there
    if (tk.chars >= tk.text.length) {
      x.fillStyle = '#cfe3ff'; x.font = '14px "Alegreya Sans", system-ui, sans-serif'; x.textAlign = 'right';
      x.fillText(`${tk.touch ? 'Tap' : 'Space or E'} ${tk.more ? '▸ next' : '▸ done'}`, bx + bw - 24, by + bh - 16);
    }
    x.restore();
  };

  function wrap(x, text, w) {
    const words = text.split(' '), out = [];
    let line = '';
    for (const wd of words) {
      const test = line ? line + ' ' + wd : wd;
      if (x.measureText(test).width > w && line) { out.push(line); line = wd; } else line = test;
    }
    if (line) out.push(line);
    return out;
  }

  Renderer.prototype.drawPortrait = function (x, face, cx, cy, r, t) {
    const st = this.st;
    if (face.kind === 'hollow') {
      x.fillStyle = rg(x, cx, cy, 2, r, ['#2a1a48', '#0c0618']); x.fillRect(cx - r, cy - r, r * 2, r * 2);
      x.font = '16px "IM Fell English", Georgia, serif'; x.fillStyle = 'rgba(170,150,220,0.3)'; x.textAlign = 'center';
      ['XII', 'III', 'VI', 'IX'].forEach((n, i) => { const a = i / 4 * Math.PI * 2 + t * 0.003; x.fillText(n, cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6 + 5); });
      x.textAlign = 'left';
      return;
    }
    x.fillStyle = rg(x, cx - r * 0.3, cy - r * 0.4, 4, r * 1.3, [face.kind === 'ghost' ? '#3a5a8a' : shade(st.wall[1], 0.3), face.kind === 'ghost' ? '#101a38' : shade(st.wall[0], -0.3)]);
    x.fillRect(cx - r, cy - r, r * 2, r * 2);
    glow(x, cx - r * 0.2, cy - r * 0.1, r, face.kind === 'ghost' ? 'rgba(190,230,255,0.25)' : 'rgba(255,200,120,0.25)');
    x.save();
    if (face.kind === 'ghost') {
      const k = 3.6;
      x.translate(cx - 2, cy + 23 * k); x.scale(k, k); x.globalAlpha = 0.85;
      drawCloak(x, face.hue, 0, t, 0);
      if (face.scarf) { x.strokeStyle = 'rgba(255,190,190,0.6)'; x.lineWidth = 3; x.lineCap = 'round'; x.beginPath(); x.moveTo(-3, -20); x.quadraticCurveTo(-9, -19, -13, -16); x.stroke(); }
    } else {
      const P = face.P, s = P.h / 38, k = 3.6 / s;
      // put the face a little above the middle of the ring
      x.translate(cx - 1.2 * s * k, cy - 8 + 31.5 * s * k + (P.hat === 'top' || P.hat === 'tall' ? 14 : 0));
      x.scale(k, k);
      drawPerson(x, P, t, false, 0);
    }
    x.restore();
    if (face.kind === 'tube') {
      // his voice arrives through brass: a faint ring of it in the frame
      x.strokeStyle = 'rgba(226,181,90,0.4)'; x.lineWidth = 2;
      for (let k = 1; k <= 2; k++) { x.beginPath(); x.arc(cx, cy, r - 6 * k, -0.6, 0.6); x.stroke(); }
    }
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
    if (ui.whisper && ui.whisperA > 0.01) {
      // the Hollow Hour, in passing; the story line steps aside for it
      x.globalAlpha = ui.whisperA;
      x.fillStyle = '#0d1232'; x.fillRect(0, TOP + VH + 2, VW, BOT - 2);
      x.font = 'italic 20px "IM Fell English", Georgia, serif';
      x.fillStyle = '#c7b4ff';
      x.fillText(ui.whisper, VW / 2, by2);
    } else if (hint && ui.hintA > 0.01) {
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
        drawGirl(x, 0, true, '#e2b55a', 0);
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
    } else drawGirl(x, 0, true, '#e2b55a', 0);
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
