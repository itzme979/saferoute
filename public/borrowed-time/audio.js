/* Borrowed Time: sound.
 * Each floor's waltz is rendered once into a buffer (OfflineAudioContext), so
 * rewinding can play the very same recording backwards. Every floor adds an
 * instrument: music box, plucked bass, celesta, bells, strings and a clock tick.
 */
(function (root) {
  'use strict';

  const BPM = 84, BEAT = 60 / BPM, BAR = BEAT * 3, BARS = 24;
  const DUR = BAR * BARS;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  // chords per bar: root midi (octave 3) and quality
  const CH = [
    [50, 'm'], [46, 'M'], [41, 'M'], [48, 'M'], [50, 'm'], [43, 'm'], [45, 'M'], [45, 'M'],
    [50, 'm'], [46, 'M'], [41, 'M'], [48, 'M'], [43, 'm'], [50, 'm'], [45, 'M'], [50, 'm'],
    [41, 'M'], [48, 'M'], [50, 'm'], [46, 'M'], [43, 'm'], [48, 'M'], [45, 'M'], [45, 'M'],
  ];
  // melody: per bar, [beat, midi, beats]
  const MEL = [
    [[0, 81, 1], [1, 77, 1], [2, 74, 1]],
    [[0, 86, 1.5], [1.5, 84, .5], [2, 82, 1]],
    [[0, 81, 2], [2, 77, 1]],
    [[0, 79, 1], [1, 76, 1], [2, 72, 1]],
    [[0, 74, 1], [1, 77, 1], [2, 81, 1]],
    [[0, 82, 1.5], [1.5, 81, .5], [2, 79, 1]],
    [[0, 81, 1], [1, 79, .5], [1.5, 77, .5], [2, 76, 1]],
    [[0, 76, 3]],
    [[0, 81, 1], [1, 77, 1], [2, 74, 1]],
    [[0, 86, 1.5], [1.5, 84, .5], [2, 82, 1]],
    [[0, 84, 1], [1, 81, 1], [2, 77, 1]],
    [[0, 76, 1], [1, 79, 1], [2, 84, 1]],
    [[0, 82, 1], [1, 86, 1], [2, 82, 1]],
    [[0, 81, 1.5], [1.5, 79, .5], [2, 77, 1]],
    [[0, 76, 1], [1, 77, .5], [1.5, 79, .5], [2, 73, 1]],
    [[0, 74, 3]],
    [[0, 84, 1], [1, 81, 1], [2, 77, 1]],
    [[0, 79, 1.5], [1.5, 81, .5], [2, 79, 1]],
    [[0, 77, 1], [1, 81, 1], [2, 86, 1]],
    [[0, 86, 2], [2, 84, 1]],
    [[0, 82, 1], [1, 81, 1], [2, 79, 1]],
    [[0, 76, 1], [1, 79, 1], [2, 84, 1]],
    [[0, 81, 1.5], [1.5, 79, .5], [2, 76, 1]],
    [[0, 73, 2], [2, 76, 1]],
  ];
  const triad = (r, q) => [r, r + (q === 'm' ? 3 : 4), r + 7];

  function tone(ctx, out, t, f, dur, vol, partials, type) {
    const g = ctx.createGain();
    g.connect(out);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [mul, amp] of partials) {
      const o = ctx.createOscillator();
      o.type = type || 'sine';
      o.frequency.value = f * mul;
      const pg = ctx.createGain();
      pg.gain.value = amp;
      o.connect(pg); pg.connect(g);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }

  function buildScore(ctx, out, floor) {
    const sr = ctx.sampleRate;
    // gentle room: a short feedback delay
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    const dl = ctx.createDelay(1); dl.delayTime.value = 0.23;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    const bus = ctx.createGain(); bus.gain.value = 1;
    bus.connect(out); bus.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(wet); wet.connect(out);

    for (let bar = 0; bar < BARS; bar++) {
      const t0 = bar * BAR;
      const [root, q] = CH[bar];
      const tri = triad(root, q);
      // 1. music box melody
      for (const [b, m, d] of MEL[bar]) {
        tone(ctx, bus, t0 + b * BEAT, mtof(m), Math.max(1.1, d * BEAT * 1.6), 0.16,
          [[1, 1], [2, 0.32], [4.07, 0.1], [5.98, 0.03]]);
      }
      // 2. plucked bass, oom-pah-pah
      if (floor >= 1) {
        tone(ctx, bus, t0, mtof(root - 12), 0.9, 0.2, [[1, 1], [2, 0.25]], 'triangle');
        for (const b of [1, 2]) {
          for (const m of tri.slice(1)) tone(ctx, bus, t0 + b * BEAT, mtof(m + 12), 0.35, 0.035, [[1, 1]]);
        }
      }
      // 3. celesta arpeggio, high and soft
      if (floor >= 2 && bar % 2 === 1) {
        const arp = [tri[0] + 24, tri[1] + 24, tri[2] + 24, tri[1] + 36, tri[2] + 24, tri[1] + 24];
        arp.forEach((m, i) => tone(ctx, bus, t0 + i * BEAT / 2, mtof(m), 0.6, 0.045, [[1, 1], [3, 0.08]]));
      }
      // 4. bells every two bars
      if (floor >= 3 && bar % 2 === 0) {
        tone(ctx, bus, t0, mtof(root + 12), 3.2, 0.07, [[1, 1], [2.76, 0.45], [5.4, 0.22], [8.93, 0.08]]);
      }
      // 5. strings pad and a soft clock tick
      if (floor >= 4) {
        for (const m of tri) {
          const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m);
          const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.018, t0 + 0.7);
          g.gain.setValueAtTime(0.018, t0 + BAR - 0.3);
          g.gain.linearRampToValueAtTime(0.0001, t0 + BAR + 0.4);
          o.connect(f); f.connect(g); g.connect(bus);
          o.start(t0); o.stop(t0 + BAR + 0.5);
        }
        for (let b = 0; b < 3; b++) {
          const n = ctx.createBufferSource();
          const buf = ctx.createBuffer(1, Math.floor(sr * 0.03), sr);
          const d = buf.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = (((i * 7919) % 97) / 48.5 - 1) * Math.pow(1 - i / d.length, 3);
          n.buffer = buf;
          const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = b ? 3200 : 2400;
          const g = ctx.createGain(); g.gain.value = b ? 0.05 : 0.08;
          n.connect(f); f.connect(g); g.connect(bus);
          n.start(t0 + b * BEAT);
        }
      }
    }
  }

  const A = {
    ctx: null, master: null, music: null, sfxBus: null, muted: false,
    buffers: {}, src: null, srcGain: null, mode: 'fwd', startAt: 0, offset: 0, floor: -1,
    rwNoise: null, silent: false, pendingFloor: -1,
  };

  A.init = function () {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    A.ctx = new AC();
    const comp = A.ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    A.master = A.ctx.createGain(); A.master.gain.value = A.muted ? 0 : 0.7;
    A.master.connect(comp); comp.connect(A.ctx.destination);
    A.music = A.ctx.createGain(); A.music.gain.value = 0.9; A.music.connect(A.master);
    A.sfxBus = A.ctx.createGain(); A.sfxBus.gain.value = 0.9; A.sfxBus.connect(A.master);
    if (A.pendingFloor >= 0) A.setFloor(A.pendingFloor);
  };

  A.setMuted = function (m) {
    A.muted = m;
    if (A.master) A.master.gain.setTargetAtTime(m ? 0 : 0.7, A.ctx.currentTime, 0.05);
  };

  function render(floor) {
    if (A.buffers[floor]) return A.buffers[floor];
    const sr = 22050;
    const OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    const off = new OAC(1, Math.ceil(sr * DUR), sr);
    buildScore(off, off.destination, floor);
    A.buffers[floor] = off.startRendering().then(buf => {
      // fold the last bar's ringing tail into the start so the loop is seamless
      const d = buf.getChannelData(0);
      const rev = A.ctx.createBuffer(1, d.length, sr);
      const fwd = A.ctx.createBuffer(1, d.length, sr);
      fwd.copyToChannel(d, 0);
      const r = rev.getChannelData(0);
      for (let i = 0; i < d.length; i++) r[i] = d[d.length - 1 - i];
      return { fwd, rev, dur: buf.duration };
    });
    return A.buffers[floor];
  }

  A.position = function () {
    if (!A.src) return 0;
    return (A.offset + (A.ctx.currentTime - A.startAt) * A.src.playbackRate.value) % A.dur;
  };

  function start(which, offset, rate) {
    const set = A.cur;
    if (!set) return;
    const g = A.ctx.createGain();
    g.gain.setValueAtTime(0.0001, A.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(1, A.ctx.currentTime + 0.12);
    g.connect(A.music);
    const s = A.ctx.createBufferSource();
    s.buffer = which === 'fwd' ? set.fwd : set.rev;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(g);
    s.start(0, ((offset % set.dur) + set.dur) % set.dur);
    A.src = s; A.srcGain = g; A.startAt = A.ctx.currentTime; A.offset = offset; A.mode = which; A.dur = set.dur;
  }
  function stop(fade) {
    if (!A.src) return;
    const s = A.src, g = A.srcGain, t = A.ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (fade || 0.12));
    s.stop(t + (fade || 0.12) + 0.05);
    A.src = null;
  }

  A.setFloor = function (floor) {
    if (!A.ctx) { A.pendingFloor = floor; return; }
    if (floor === A.floor && (A.src || A.silent)) return;
    A.floor = floor; A.silent = false;
    render(floor).then(set => {
      if (A.floor !== floor || A.silent) return;
      const pos = A.src ? A.position() : 0;
      stop(0.6);
      A.cur = set;
      start('fwd', pos, 1);
      // render the next floor's arrangement ahead of time
      if (floor < 4) setTimeout(() => render(floor + 1), 1500);
    });
  };

  A.setRewind = function (on) {
    if (!A.ctx || !A.cur || A.silent) return;
    if (on && A.mode === 'fwd' && A.src) {
      const pos = A.position();
      stop(0.08);
      start('rev', A.dur - pos, 1.35);
    } else if (!on && A.mode === 'rev' && A.src) {
      const pos = A.position();
      stop(0.08);
      start('fwd', A.dur - pos, 1);
    }
    if (on) A.noise(true); else A.noise(false);
  };

  // the music falls silent before the last bell
  A.silence = function (sec) {
    if (!A.ctx) return;
    A.silent = true;
    stop(sec || 2.5);
    A.noise(false);
  };
  A.resumeMusic = function () { A.silent = false; const f = A.floor; A.floor = -1; A.setFloor(f < 0 ? 0 : f); };

  A.noise = function (on) {
    if (!A.ctx) return;
    if (on && !A.rwNoise) {
      const sr = A.ctx.sampleRate, n = A.ctx.createBufferSource();
      const buf = A.ctx.createBuffer(1, sr, sr), d = buf.getChannelData(0);
      let v = 0;
      for (let i = 0; i < d.length; i++) { v = v * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = v * 6; }
      n.buffer = buf; n.loop = true;
      const f = A.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.8;
      const g = A.ctx.createGain(); g.gain.setValueAtTime(0.0001, A.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.05, A.ctx.currentTime + 0.25);
      n.connect(f); f.connect(g); g.connect(A.sfxBus); n.start();
      A.rwNoise = { n, g };
    } else if (!on && A.rwNoise) {
      const { n, g } = A.rwNoise, t = A.ctx.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); n.stop(t + 0.25);
      A.rwNoise = null;
    }
  };

  function noiseHit(t, dur, freq, vol, type) {
    const sr = A.ctx.sampleRate, len = Math.max(1, Math.floor(sr * dur));
    const buf = A.ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const s = A.ctx.createBufferSource(); s.buffer = buf;
    const f = A.ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq;
    const g = A.ctx.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(A.sfxBus); s.start(t);
  }

  const SFX = {
    jump(t) { noiseHit(t, 0.06, 2400, 0.12); },
    land(t) { tone(A.ctx, A.sfxBus, t, 110, 0.12, 0.12, [[1, 1]]); noiseHit(t, 0.05, 600, 0.08); },
    ghost(t) { tone(A.ctx, A.sfxBus, t, mtof(93), 1.4, 0.07, [[1, 1], [2, 0.2]]); tone(A.ctx, A.sfxBus, t + 0.09, mtof(100), 1.6, 0.06, [[1, 1]]); },
    replace(t) { tone(A.ctx, A.sfxBus, t, mtof(69), 0.9, 0.05, [[1, 1], [1.5, 0.3]]); },
    press(t) { tone(A.ctx, A.sfxBus, t, 1100, 0.05, 0.05, [[1, 1]], 'square'); noiseHit(t, 0.04, 900, 0.06); },
    door(t) { noiseHit(t, 0.45, 300, 0.1, 'lowpass'); tone(A.ctx, A.sfxBus, t, 196, 0.5, 0.04, [[1, 1], [1.5, 0.4]]); },
    thaw(t) { [88, 91, 95, 100].forEach((m, i) => tone(A.ctx, A.sfxBus, t + i * 0.06, mtof(m), 0.7, 0.035, [[1, 1]])); },
    thud(t) { tone(A.ctx, A.sfxBus, t, 80, 0.25, 0.18, [[1, 1], [1.5, 0.3]]); noiseHit(t, 0.12, 400, 0.12, 'lowpass'); },
    toll(t) { tone(A.ctx, A.sfxBus, t, 196, 4, 0.16, [[1, 1], [2, 0.5], [2.76, 0.35], [5.4, 0.15], [0.5, 0.4]]); },
    second(t) { [81, 86, 89, 93].forEach((m, i) => tone(A.ctx, A.sfxBus, t + i * 0.08, mtof(m), 1.2, 0.06, [[1, 1], [4.07, 0.1]])); },
    lantern(t) { tone(A.ctx, A.sfxBus, t, mtof(79), 1.2, 0.05, [[1, 1], [2, 0.3]]); noiseHit(t, 0.3, 1200, 0.04); },
    erase(t) { noiseHit(t, 0.8, 250, 0.1, 'lowpass'); tone(A.ctx, A.sfxBus, t, mtof(57), 1.2, 0.04, [[1, 1], [1.01, 0.8]]); },
    caught(t) { tone(A.ctx, A.sfxBus, t, mtof(50), 1.6, 0.08, [[1, 1], [1.5, 0.3]]); },
    exit(t) { [74, 78, 81, 86].forEach((m, i) => tone(A.ctx, A.sfxBus, t + i * 0.1, mtof(m), 1.3, 0.06, [[1, 1], [2, 0.25]])); },
    loop(t) { tone(A.ctx, A.sfxBus, t, mtof(98), 0.4, 0.012, [[1, 1]]); },
    bell(t) { tone(A.ctx, A.sfxBus, t, 98, 9, 0.28, [[1, 1], [2, 0.6], [2.76, 0.4], [4.07, 0.2], [5.4, 0.12], [0.5, 0.5]]); },
    talk(t) { tone(A.ctx, A.sfxBus, t, mtof(84), 0.5, 0.03, [[1, 1], [3, 0.08]]); },
    whisper(t) { noiseHit(t, 1.2, 500, 0.025, 'lowpass'); tone(A.ctx, A.sfxBus, t, mtof(45), 1.5, 0.03, [[1, 1], [1.01, 0.9]]); },
    rwempty(t) { tone(A.ctx, A.sfxBus, t, mtof(62), 0.3, 0.03, [[1, 1]]); },
  };
  const last = {};
  A.sfx = function (name) {
    if (!A.ctx || A.muted || !SFX[name]) return;
    const t = A.ctx.currentTime;
    if (last[name] && t - last[name] < 0.07) return;
    last[name] = t;
    SFX[name](t + 0.01);
  };

  root.BTAudio = A;
})(window);
