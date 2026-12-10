/* Borrowed Time: the loop, controls, menus, saving and the ending. */
(function () {
  'use strict';
  const E = window.BTEngine, LV = window.BTLevels, A = window.BTAudio, RD = window.BTRender, D = window.BTDialogue;
  const { LEVELS, FLOORS } = LV;
  const IN_L = E.IN_L, IN_R = E.IN_R, IN_J = E.IN_J, IN_RW = E.IN_RW;
  const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
  const $ = s => document.querySelector(s);

  /* ---------- saving (one browser only; the game works without it) ---------- */
  const KEY = 'borrowed-time.v1';
  const save = { unlocked: 0, seconds: LEVELS.map(() => false), rewinds: 0, muted: false, last: 0 };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && Array.isArray(s.seconds)) Object.assign(save, s, { seconds: LEVELS.map((_, i) => !!s.seconds[i]) });
  } catch (e) { /* storage unavailable */ }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
  const secondsFound = () => save.seconds.filter(Boolean).length;

  /* ---------- state ---------- */
  const canvas = $('#game');
  const R = new RD.Renderer(canvas);
  let game = null, idx = 0, mode = 'title';
  let capT = 0, fade = 0, fadeTo = 0, after = null, snap = true, silenced = false, wasRewinding = false;
  let ending = null, rwEdge = false, rwPrev = false;
  let npcs = [], near = null, talk = null, ghostLine = 0, whisper = null, whisperN = 0;
  const touchMode = { on: false };

  /* ---------- input ---------- */
  const held = { L: false, R: false, J: false, RW: false };
  const KEYS = {
    ArrowLeft: 'L', KeyA: 'L', ArrowRight: 'R', KeyD: 'R',
    Space: 'J', ArrowUp: 'J', KeyW: 'J', KeyR: 'RW',
  };
  window.addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'BUTTON') && (e.code === 'Space' || e.code === 'Enter') && mode !== 'play') return;
    const k = KEYS[e.code];
    if (mode === 'talk') {
      e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'Enter') advanceTalk();
      else if (e.code === 'Escape') endTalk();
      return;
    }
    if (mode === 'play') {
      if (k) { e.preventDefault(); if (!e.repeat) held[k] = true; }
      if ((e.code === 'KeyE' || e.code === 'Enter') && !e.repeat) startTalk();
      if (e.code === 'KeyT' && !e.repeat) restart();
      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) openPause();
    } else if (mode === 'pause' && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) closePause();
    if (e.code === 'KeyM' && !e.repeat) toggleSound();
  });
  window.addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) held[k] = false; });
  window.addEventListener('blur', () => { for (const k in held) held[k] = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') openPause(); });

  // touch buttons: each holds while a finger is on it
  document.querySelectorAll('[data-hold]').forEach(b => {
    const k = b.dataset.hold;
    const on = e => { e.preventDefault(); held[k] = true; b.classList.add('down'); try { b.setPointerCapture(e.pointerId); } catch (_) { /* */ } A.init(); };
    const off = e => { e.preventDefault(); held[k] = false; b.classList.remove('down'); };
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('lostpointercapture', off);
    b.addEventListener('contextmenu', e => e.preventDefault());
  });
  $('#t-restart').addEventListener('click', () => { if (mode === 'play') restart(); });
  $('#t-pause').addEventListener('click', () => { if (mode === 'play') openPause(); });
  $('#t-talk').addEventListener('pointerdown', e => { e.preventDefault(); A.init(); if (mode === 'play') startTalk(); else if (mode === 'talk') advanceTalk(); });
  function enableTouch() {
    if (touchMode.on) return;
    touchMode.on = true;
    document.body.classList.add('touch');
  }
  window.addEventListener('touchstart', enableTouch, { passive: true });
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) enableTouch();

  function inputMask() {
    let m = 0;
    if (held.L) m |= IN_L;
    if (held.R) m |= IN_R;
    if (held.J) m |= IN_J;
    if (held.RW) m |= IN_RW;
    return m;
  }

  /* ---------- levels ---------- */
  function loadLevel(i) {
    idx = i;
    save.last = i; persist();
    const def = LEVELS[i];
    game = new E.Game(def, { secondTaken: save.seconds[i] });
    npcs = npcsFor(i, game);
    R.load(game, i, i / (LEVELS.length - 1), npcs);
    near = null; talk = null; whisper = null;
    if (game.L.hollow) setTimeout(() => { if (game && game.def === def && mode === 'play') say(D.HOLLOW.start[whisperN++ % D.HOLLOW.start.length]); }, 2200);
    capT = 0; snap = true; silenced = false; wasRewinding = false;
    A.setRewind(false);
    if (A.silent) A.resumeMusic();
    A.setFloor(def.floor);
    fade = 1; fadeTo = 0;
  }
  function restart() {
    if (!game) return;
    const keepCap = capT;
    loadLevel(idx);
    capT = Math.max(keepCap, 400);
  }

  function onEvents(evs) {
    const w = game.wren, fx = w.x + E.BW / 2, fy = game.gdir > 0 ? w.y + E.BH : w.y;
    for (const ev of evs) {
      switch (ev) {
        case 'jump': A.sfx('jump'); R.dust(fx, fy, 4); break;
        case 'land': A.sfx('land'); R.dust(fx, fy, 6); break;
        case 'rwstart': A.setRewind(true); break;
        case 'rwend': A.setRewind(false); break;
        case 'rwempty': if (rwEdge) A.sfx('rwempty'); break;
        case 'ghost':
          A.sfx('ghost'); save.rewinds++; persist();
          R.burst(fx, fy - game.gdir * 14, 18, 'rgba(200,235,255,0.9)', 2.2);
          break;
        case 'replace': A.sfx('replace'); break;
        case 'press': A.sfx('press'); break;
        case 'door': A.sfx('door'); break;
        case 'thaw': A.sfx('thaw'); break;
        case 'thud': A.sfx('thud'); break;
        case 'toll': A.sfx('toll'); break;
        case 'lantern': A.sfx('lantern'); break;
        case 'erase': A.sfx('erase'); say(D.HOLLOW.erase[whisperN++ % D.HOLLOW.erase.length]); break;
        case 'second':
          A.sfx('second'); save.seconds[idx] = true; persist();
          R.burst(fx, fy - game.gdir * 14, 24, 'rgba(255,215,120,0.95)', 2.5);
          break;
        case 'caught':
          A.sfx('caught');
          say(D.HOLLOW.caught[whisperN++ % D.HOLLOW.caught.length]);
          fadeTo = 1;
          after = () => { game.respawn(); snap = true; fadeTo = 0; };
          break;
        case 'exit':
          A.sfx('exit');
          save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length - 1, idx + 1));
          persist();
          if (LEVELS[idx].final) { fadeTo = 1; after = startEnding; }
          else { fadeTo = 1; after = () => loadLevel(idx + 1); }
          break;
      }
    }
  }

  /* ---------- loop ---------- */
  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (mode === 'play' && game) {
      acc += dt;
      let n = 0;
      while (acc >= 1 / 60 && n < 5) {
        acc -= 1 / 60; n++;
        if (fadeTo === 1 && after) continue; // hold still while fading
        const mask = inputMask();
        rwEdge = !!(mask & IN_RW) && !rwPrev; // only the first moment of a press
        rwPrev = !!(mask & IN_RW);
        const evs = game.step(mask);
        wasRewinding = game.rw >= 0;
        if (evs.length) onEvents(evs);
        capT++;
        // the music stops before the final bell
        if (LEVELS[idx].final && !silenced && game.wren.y < 10 * E.TS) { silenced = true; A.silence(3); }
      }
      if (acc > 0.2) acc = 0;
      near = findNear();
      document.body.classList.toggle('can-talk', !!near);
    } else if (mode === 'talk' && talk) {
      talk.chars = Math.min(talk.text.length, talk.chars + (R.reduced ? 999 : 1.4));
      acc = 0;
    }
    if (whisper) whisper.t++;
    // fades
    if (fade < fadeTo) fade = Math.min(fadeTo, fade + dt * 2.2);
    else if (fade > fadeTo) fade = Math.max(fadeTo, fade - dt * 1.6);
    if (fadeTo === 1 && fade >= 1 && after) { const f = after; after = null; f(); }

    if (mode === 'ending' && ending) {
      stepEnding();
      R.drawEnding(ending);
    } else if (game && (mode === 'play' || mode === 'pause' || mode === 'talk')) {
      // the story line shows first; a room with a hint then swaps it for the hint
      const hasHint = !!LEVELS[idx].hint;
      const capA = capT < 40 ? capT / 40 : (!hasHint || capT < 400) ? (hasHint ? 1 : Math.max(0.6, 1 - (capT - 400) / 120)) : Math.max(0, 1 - (capT - 400) / 30);
      const hintA = !hasHint || capT < 430 ? 0 : Math.min(1, (capT - 430) / 30);
      R.draw({
        snap, fade, capA, hintA, touch: touchMode.on,
        near: mode === 'play' ? near : null, talk: mode === 'talk' ? talk : null,
        whisper: whisper && whisper.text, whisperA: whisper ? Math.min(1, whisper.t / 20, Math.max(0, (260 - whisper.t) / 40)) : 0,
        floorLabel: `Floor ${ROMAN[LEVELS[idx].floor]} · ${FLOORS[LEVELS[idx].floor].name} · ${idx % 3 + 1} of 3`,
        seconds: secondsFound(),
        scarf: Math.max(3, 16 - Math.floor(save.rewinds / 3)),
      });
      snap = false;
    } else {
      drawIdle(now);
    }
    requestAnimationFrame(frame);
  }

  // behind the title: the first room, still
  function drawIdle() {
    if (!game) { game = new E.Game(LEVELS[save.last] || LEVELS[0], { secondTaken: true }); idx = save.last; R.load(game, idx, idx / 14, npcsFor(idx, game)); }
    R.draw({ snap: false, fade: 0.55, capA: 0, hintA: 0, touch: touchMode.on, floorLabel: `Floor ${ROMAN[LEVELS[idx].floor]} · ${FLOORS[LEVELS[idx].floor].name} · ${idx % 3 + 1} of 3`, seconds: secondsFound(), scarf: Math.max(3, 16 - Math.floor(save.rewinds / 3)) });
  }

  /* ---------- menus ---------- */
  function show(id) {
    document.querySelectorAll('.panel').forEach(p => p.hidden = p.id !== id);
    $('#overlay').hidden = !id;
    if (id) { const f = $('#' + id).querySelector('button:not([disabled])'); if (f) f.focus({ preventScroll: true }); }
    else canvas.focus({ preventScroll: true });
  }
  function begin(i) {
    A.init();
    A.setMuted(save.muted);
    mode = 'play';
    show(null);
    loadLevel(i);
  }
  function openPause() {
    if (mode === 'talk') endTalk();
    mode = 'pause';
    for (const k in held) held[k] = false;
    if (game && game.rw >= 0) A.setRewind(false);
    $('#p-where').textContent = `Floor ${ROMAN[LEVELS[idx].floor]}, ${FLOORS[LEVELS[idx].floor].name}: ${LEVELS[idx].name}`;
    show('pause');
  }
  function closePause() { mode = 'play'; show(null); last = performance.now(); }
  function toggleSound() {
    save.muted = !save.muted; persist(); A.setMuted(save.muted);
    document.querySelectorAll('.snd').forEach(b => b.textContent = save.muted ? 'Sound: off' : 'Sound: on');
  }
  function refreshTitle() {
    const progress = save.unlocked > 0 || save.last > 0;
    $('#b-continue').hidden = !progress;
    $('#b-continue').textContent = `Continue: ${LEVELS[save.last].name}`;
    $('#b-begin').textContent = progress ? 'Start the climb again' : 'Begin the climb';
    $('#t-found').textContent = secondsFound() ? `${secondsFound()} of 15 Lost Seconds found` : '';
    document.querySelectorAll('.snd').forEach(b => b.textContent = save.muted ? 'Sound: off' : 'Sound: on');
  }
  function openSelect(from) {
    const list = $('#floors');
    list.textContent = '';
    FLOORS.forEach((f, fi) => {
      const sec = document.createElement('div'); sec.className = 'floor';
      const h = document.createElement('h3'); h.textContent = `Floor ${ROMAN[fi]} · ${f.name}`; sec.appendChild(h);
      const row = document.createElement('div'); row.className = 'rooms';
      for (let j = 0; j < 3; j++) {
        const li = fi * 3 + j;
        const b = document.createElement('button');
        b.className = 'room';
        const open = li <= save.unlocked;
        b.disabled = !open;
        const name = document.createElement('span'); name.textContent = open ? LEVELS[li].name : 'Locked';
        const dot = document.createElement('i'); dot.className = save.seconds[li] ? 'got' : '';
        dot.title = save.seconds[li] ? 'Lost Second found' : 'Lost Second not found';
        dot.setAttribute('aria-label', dot.title);
        b.append(dot, name);
        b.addEventListener('click', () => begin(li));
        row.appendChild(b);
      }
      sec.appendChild(row); list.appendChild(sec);
    });
    $('#s-count').textContent = `${secondsFound()} of 15 Lost Seconds found`;
    $('#s-back').onclick = () => { if (from === 'pause') openPause(); else { mode = 'title'; refreshTitle(); show('title'); } };
    mode = from === 'pause' ? 'pause' : 'title';
    show('select');
  }

  $('#b-begin').addEventListener('click', () => {
    if (save.unlocked > 0 || save.last > 0) { save.rewinds = 0; persist(); }
    begin(0);
  });
  $('#b-continue').addEventListener('click', () => begin(save.last));
  $('#b-select').addEventListener('click', () => { A.init(); openSelect('title'); });
  $('#p-resume').addEventListener('click', closePause);
  $('#p-restart').addEventListener('click', () => { closePause(); restart(); });
  $('#p-select').addEventListener('click', () => openSelect('pause'));
  $('#p-title').addEventListener('click', () => { mode = 'title'; A.setRewind(false); refreshTitle(); show('title'); });
  document.querySelectorAll('.snd').forEach(b => b.addEventListener('click', () => { A.init(); toggleSound(); }));
  canvas.addEventListener('pointerdown', () => { A.init(); canvas.focus({ preventScroll: true }); if (mode === 'talk') advanceTalk(); });

  /* ---------- the people in the tower ---------- */
  function npcsFor(i, g) {
    const L = g.L, rows = LEVELS[i].map;
    const wy = rows.findIndex(r => r.includes('W'));
    const sx = L.start.x + E.BW / 2;
    return (D.NPCS[i] || []).map((n, k) => {
      const P = D.PEOPLE[n.tube ? 'hale' : n.who];
      const x = (n.x + 1.5) * E.TS, y = (wy + 2) * E.TS;
      const o = { def: n, P, tube: !!n.tube, x, y, face: x <= sx ? 1 : -1, seed: i * 7 + k };
      if (o.tube) {
        const cx = n.x + 1;
        let r = wy;
        while (r > 0 && L.grid[r * L.W + cx] === 0) r--;
        o.top = L.grid[r * L.W + cx] === 2 ? r * E.TS + 9 : (r + 1) * E.TS;
        o.x = (n.x + 1) * E.TS + 6; // against the left of its tile, pointing into the room
        o.face = 1;
      }
      return o;
    });
  }
  function findNear() {
    if (!game || game.rw >= 0 || fade > 0.2 || game.done) return null;
    const w = game.wren, wx = w.x + E.BW / 2, wy = w.y + E.BH / 2;
    let best = null, bd = 1e9;
    for (const n of npcs) {
      const h = n.tube ? 60 : n.P.h;
      const dx = Math.abs(wx - n.x), dy = Math.abs(wy - (n.y - h / 2));
      if (dx < 46 && dy < 46 && dx < bd) { bd = dx; best = { kind: 'npc', n, x: n.x + (n.tube ? 10 : 0), y: n.y - h - (n.tube ? 0 : 4) }; }
    }
    const floor = LEVELS[idx].floor;
    if (floor >= 1 && D.GHOST_LINES[floor].length) {
      for (const gh of game.ghosts) {
        const gx = gh.b.x + E.BW / 2, gy = gh.b.y + E.BH / 2;
        const d = Math.hypot(wx - gx, wy - gy);
        if (d < 40 && d < bd) { bd = d; best = { kind: 'ghost', gh, x: gx, y: game.gdir > 0 ? gh.b.y - 4 : gh.b.y + E.BH + 30 }; }
      }
    }
    return best;
  }
  function startTalk() {
    if (mode !== 'play' || !near) return;
    const floor = LEVELS[idx].floor;
    if (near.kind === 'npc') {
      const n = near.n;
      talk = n.tube
        ? { name: D.TUBE.name, role: D.TUBE.role, face: { kind: 'tube', P: n.P }, lines: n.def.lines }
        : { name: n.P.name, role: n.P.role, face: { kind: 'person', P: n.P }, lines: n.def.lines };
    } else {
      const pool = D.GHOST_LINES[floor];
      const hues = [[190, 232, 255], [205, 220, 255], [190, 245, 240]];
      talk = { name: 'An echo', role: '', face: { kind: 'ghost', hue: hues[near.gh.n % 3], scarf: floor >= 4 }, lines: [pool[ghostLine++ % pool.length]] };
    }
    talk.i = -1;
    for (const k in held) held[k] = false;
    mode = 'talk';
    nextLine();
  }
  function nextLine() {
    talk.i++;
    talk.text = talk.lines[talk.i];
    talk.chars = 0;
    talk.more = talk.i < talk.lines.length - 1;
    talk.touch = touchMode.on;
    A.sfx('talk');
  }
  function advanceTalk() {
    if (!talk) return;
    if (talk.chars < talk.text.length) { talk.chars = talk.text.length; return; }
    if (talk.more) nextLine(); else endTalk();
  }
  function endTalk() {
    talk = null;
    for (const k in held) held[k] = false;
    mode = 'play';
    last = performance.now();
  }
  function say(text) { whisper = { text, t: 0 }; A.sfx('whisper'); }

  /* ---------- the ending ---------- */
  function startEnding() {
    mode = 'ending';
    A.silence(0.5);
    ending = { t: 0, colorK: 0.85, ghostCount: 15, strike: false, strikeT: 0, gave: false, freed: false, choice: null };
    fade = 1; fadeTo = 0;
    const all = secondsFound() === 15;
    $('#e-free').disabled = !all;
    $('#e-note').textContent = all
      ? 'You found every Lost Second.'
      : `You found ${secondsFound()} of 15 Lost Seconds. The rest are still hidden in the tower.`;
    $('#e-text').textContent = 'The hammer will not fall. It needs one more second.';
    $('#e-choice').hidden = false; $('#e-after').hidden = true;
    show('ending-panel');
  }
  function choose(c) {
    ending.choice = c;
    if (c === 'give') ending.gave = true; else ending.freed = true;
    $('#e-choice').hidden = true;
    $('#e-text').textContent = c === 'give' ? 'She gives the last second she has.' : 'Fifteen lost seconds, and she keeps her own.';
    $('#e-note').textContent = '';
  }
  $('#e-give').addEventListener('click', () => choose('give'));
  $('#e-free').addEventListener('click', () => choose('free'));
  $('#e-again').addEventListener('click', () => { ending = null; save.rewinds = 0; persist(); A.resumeMusic(); begin(0); });
  $('#e-select').addEventListener('click', () => { ending = null; A.resumeMusic(); openSelect('title'); });
  function stepEnding() {
    const e = ending;
    e.t++;
    if (e.choice) {
      e.ct = (e.ct || 0) + 1;
      if (e.ct === 70) { e.strike = true; A.sfx('bell'); }
      if (e.strike) { e.strikeT++; e.colorK = Math.min(1, e.colorK + 0.003); }
      if (e.ct === 240) {
        $('#e-text').textContent = e.choice === 'give'
          ? 'Midnight. Far below, a new Wren wakes at 11:59, with one more second than she had.'
          : 'Midnight. Every Wren walks home through the snow.';
        $('#e-after').hidden = false;
        $('#e-again').focus({ preventScroll: true });
      }
    }
  }

  // test hook for automated checks, only with #qa in the address
  if (location.hash === '#qa') {
    window.BTQA = {
      get game() { return game; }, get mode() { return mode; },
      play(i) { begin(i); },
      toExit() { const e = game.L.exit; game.wren.x = e.x + 2; game.wren.y = e.y + e.h - E.BH; game.wren.vx = 0; },
      allSeconds() { save.seconds = save.seconds.map(() => true); persist(); },
      get near() { return near; }, get talk() { return talk; }, get npcs() { return npcs; },
      talkNow() { near = findNear(); startTalk(); }, advance() { advanceTalk(); },
    };
  }

  /* ---------- start ---------- */
  refreshTitle();
  show('title');
  const fontsReady = document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]) : Promise.resolve();
  fontsReady.then(() => { game = null; requestAnimationFrame(t => { last = t; frame(t); }); });
})();
