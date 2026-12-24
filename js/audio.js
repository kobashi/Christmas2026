// WebAudio による軽量 SE 合成（外部音源ファイル不要）
(function () {
  const HW = window.HW;
  const { rand } = HW.util;

  const MUSIC_GAIN = 2.2; // BGM の音量 1 のときの倍率（SE と釣り合う大きさにそろえる）
  const A = (HW.audio = {
    ctx: null,
    master: null,
    enabled: true,
    volume: 0.6,
    ambient: false,
    _last: {},
    _voices: 0,
    _noise: null,
    _amb: null,
    muted: false, // ショー中の一時的な消音（保存しない）
    seVolume: 1,
    musicVolume: 0.7,
    delayMs: 0, // 映像の遅れに合わせて音全体を遅らせる
  });

  A.init = function () {
    if (A.ctx) {
      if (A.ctx.state === 'suspended') A.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    A.build(new AC());
    if (A.ambient) A.setAmbient(true);
  };

  // 音の経路:  SE ─┐
  //           BGM → ダッキング（＋残響）─┴→ 全体音量 → コンプ → 遅延 → 出力
  A.build = function (ctx) {
    A.ctx = ctx;
    A.master = ctx.createGain();
    A.master.gain.value = A.muted ? 0 : A.volume;
    // 軽いコンプで音割れ防止
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    A.delay = ctx.createDelay(1);
    A.delay.delayTime.value = A.delayMs / 1000;
    A.master.connect(comp).connect(A.delay).connect(ctx.destination);
    A.se = ctx.createGain();
    A.se.gain.value = A.seVolume;
    A.se.connect(A.master);
    A.music = ctx.createGain();
    A.music.gain.value = A.musicVolume * MUSIC_GAIN;
    A.duck = ctx.createGain();
    A.music.connect(A.duck).connect(A.master);
    const len = A.ctx.sampleRate * 2;
    A._noise = A.ctx.createBuffer(1, len, A.ctx.sampleRate);
    const d = A._noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // BGM の残響（減衰するノイズ）
    const n = Math.floor(ctx.sampleRate * 1.8);
    const ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const b = ir.getChannelData(c);
      for (let i = 0; i < n; i++) b[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    }
    const rev = ctx.createConvolver();
    const wet = ctx.createGain();
    rev.buffer = ir;
    wet.gain.value = 0.3;
    A.music.connect(rev).connect(wet).connect(A.duck);
  };

  const ramp = (param, v) => param.setTargetAtTime(v, A.ctx.currentTime, 0.05);
  A.setVolume = function (v) {
    A.volume = v;
    if (A.ctx) ramp(A.master.gain, A.muted ? 0 : v);
  };
  A.setMuted = function (on) {
    A.muted = on;
    A.setVolume(A.volume);
  };
  // プロジェクト設定をまとめて反映
  A.apply = function (st) {
    A.enabled = st.sound;
    A.seVolume = st.seVolume;
    A.musicVolume = st.musicVolume;
    A.delayMs = Math.max(0, Math.min(1000, Number(st.audioDelay) || 0));
    A.setVolume(st.volume);
    if (!A.ctx) return;
    ramp(A.se.gain, A.seVolume);
    ramp(A.music.gain, A.musicVolume * MUSIC_GAIN);
    A.delay.delayTime.value = A.delayMs / 1000;
  };

  function out(pan) {
    let node = A.se;
    if (pan !== undefined && A.ctx.createStereoPanner) {
      const p = A.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      p.connect(A.se);
      node = p;
    }
    return node;
  }

  function env(g, t0, attack, dur, peak) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }

  function tone(dest, type, f0, f1, t0, dur, peak, attack = 0.01) {
    const o = A.ctx.createOscillator();
    const g = A.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    env(g, t0, attack, dur, peak);
    o.connect(g).connect(dest);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
    return o;
  }

  function noise(dest, filterType, f0, f1, q, t0, dur, peak, attack = 0.005) {
    const s = A.ctx.createBufferSource();
    s.buffer = A._noise;
    const f = A.ctx.createBiquadFilter();
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = A.ctx.createGain();
    env(g, t0, attack, dur, peak);
    s.connect(f).connect(g).connect(dest);
    s.start(t0, Math.random());
    s.stop(t0 + dur + 0.05);
  }

  // 和音の効果音を、流れている曲の調に合わせる（ハ長調の周波数で渡す）
  function triad(fs) {
    const k = HW.music.key();
    return fs.map((f, i) => f * k.ratio * (k.minor && i === 1 ? 0.944 : 1));
  }

  const SFX = {
    boing(d, t) {
      tone(d, 'sine', 180, 620, t, 0.2, 0.5);
      tone(d, 'triangle', 360, 900, t, 0.12, 0.15);
    },
    land(d, t) {
      noise(d, 'lowpass', 500, 120, 1, t, 0.14, 0.5);
      tone(d, 'sine', 120, 50, t, 0.12, 0.4);
    },
    boo(d, t) {
      const o = tone(d, 'sine', 330, 200, t, 1.1, 0.35, 0.15);
      const lfo = A.ctx.createOscillator();
      const lg = A.ctx.createGain();
      lfo.frequency.value = 6;
      lg.gain.value = 18;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + 1.2);
      tone(d, 'triangle', 332, 202, t, 1.1, 0.12, 0.15);
    },
    squeak(d, t) {
      for (let i = 0; i < 3; i++) tone(d, 'sine', 3200, 4400, t + i * 0.07, 0.045, 0.18);
    },
    meow(d, t) {
      const o = A.ctx.createOscillator();
      const f = A.ctx.createBiquadFilter();
      const g = A.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(480, t);
      o.frequency.linearRampToValueAtTime(820, t + 0.18);
      o.frequency.linearRampToValueAtTime(430, t + 0.55);
      f.type = 'bandpass';
      f.Q.value = 6;
      f.frequency.setValueAtTime(900, t);
      f.frequency.linearRampToValueAtTime(2000, t + 0.2);
      f.frequency.linearRampToValueAtTime(800, t + 0.55);
      env(g, t, 0.05, 0.6, 0.5);
      o.connect(f).connect(g).connect(d);
      o.start(t);
      o.stop(t + 0.65);
    },
    hiss(d, t) {
      noise(d, 'highpass', 3000, 5000, 0.7, t, 0.6, 0.25, 0.05);
    },
    cackle(d, t) {
      for (let i = 0; i < 7; i++) {
        const f = i % 2 ? 900 : 700;
        const o = A.ctx.createOscillator();
        const bp = A.ctx.createBiquadFilter();
        const g = A.ctx.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(f, t + i * 0.1);
        o.frequency.exponentialRampToValueAtTime(f * 0.8, t + i * 0.1 + 0.08);
        bp.type = 'bandpass';
        bp.frequency.value = 1400;
        bp.Q.value = 3;
        env(g, t + i * 0.1, 0.01, 0.08, 0.3);
        o.connect(bp).connect(g).connect(d);
        o.start(t + i * 0.1);
        o.stop(t + i * 0.1 + 0.1);
      }
    },
    rattle(d, t) {
      for (let i = 0; i < 12; i++) noise(d, 'bandpass', 2600, 2600, 8, t + i * 0.045 + rand(0, 0.02), 0.03, 0.5);
    },
    thunder(d, t) {
      noise(d, 'lowpass', 3000, 300, 0.5, t, 0.25, 0.7);
      noise(d, 'lowpass', 220, 60, 0.8, t + 0.05, 2.8, 0.9, 0.1);
    },
    owl(d, t) {
      tone(d, 'sine', 420, 360, t, 0.35, 0.25, 0.06);
      tone(d, 'sine', 400, 340, t + 0.5, 0.6, 0.25, 0.06);
    },
    whoosh(d, t) {
      noise(d, 'bandpass', 250, 1800, 2, t, 0.5, 0.35, 0.25);
      noise(d, 'bandpass', 1800, 250, 2, t + 0.45, 0.5, 0.3, 0.02);
    },
    drop(d, t) {
      tone(d, 'sine', 900, 260, t, 0.25, 0.25);
    },
    bubble(d, t) {
      tone(d, 'sine', 260, 900, t, 0.07, 0.25);
    },
    sparkle(d, t) {
      for (let i = 0; i < 4; i++) tone(d, 'triangle', 1800 + i * 400, 2400 + i * 400, t + i * 0.06, 0.12, 0.08);
    },
    chime(d, t) {
      triad([523, 659, 784]).forEach((f, i) => tone(d, 'sine', f, f, t + i * 0.12, 0.8, 0.15));
    },
    // ---- クリスマス用 ----
    // ソリの鈴（シャンシャン）
    jingle(d, t) {
      for (let i = 0; i < 8; i++) {
        const t0 = t + i * 0.09 + rand(0, 0.02);
        const f = 2800 + rand(-200, 300);
        tone(d, 'triangle', f, f * 0.98, t0, 0.18, 0.07);
        tone(d, 'sine', f * 1.51, f * 1.5, t0, 0.12, 0.04);
        noise(d, 'highpass', 6000, 6000, 1, t0, 0.05, 0.08);
      }
    },
    // ホッホッホー（低い声のフォルマント）
    hohoho(d, t) {
      for (let i = 0; i < 3; i++) {
        const t0 = t + i * 0.32;
        const o = A.ctx.createOscillator();
        const f1 = A.ctx.createBiquadFilter();
        const g = A.ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(i === 2 ? 150 : 135, t0);
        o.frequency.exponentialRampToValueAtTime(i === 2 ? 105 : 115, t0 + (i === 2 ? 0.45 : 0.22));
        f1.type = 'bandpass';
        f1.frequency.value = 520;
        f1.Q.value = 3;
        env(g, t0, 0.02, i === 2 ? 0.5 : 0.24, 0.7);
        o.connect(f1).connect(g).connect(d);
        o.start(t0);
        o.stop(t0 + 0.55);
        noise(d, 'bandpass', 900, 900, 2, t0, 0.06, 0.12);
      }
    },
    // 天使の歌声（和音のパッド）
    choir(d, t) {
      triad([523, 659, 784, 1047]).forEach((f, i) => {
        const o = tone(d, 'sine', f, f, t + i * 0.05, 2.2, 0.06, 0.4);
        const lfo = A.ctx.createOscillator();
        const lg = A.ctx.createGain();
        lfo.frequency.value = 5 + i * 0.3;
        lg.gain.value = f * 0.006;
        lfo.connect(lg).connect(o.frequency);
        lfo.start(t);
        lfo.stop(t + 2.4);
        tone(d, 'triangle', f * 1.003, f * 1.003, t + i * 0.05, 2.2, 0.025, 0.5);
      });
    },
    chirp(d, t) {
      for (let i = 0; i < 2; i++) tone(d, 'sine', 2600, 4200, t + i * 0.11, 0.07, 0.15);
      tone(d, 'sine', 4000, 3000, t + 0.24, 0.1, 0.12);
    },
    squawk(d, t) {
      const o = A.ctx.createOscillator();
      const f = A.ctx.createBiquadFilter();
      const g = A.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(520, t);
      o.frequency.linearRampToValueAtTime(700, t + 0.1);
      o.frequency.linearRampToValueAtTime(480, t + 0.3);
      f.type = 'bandpass';
      f.frequency.value = 1300;
      f.Q.value = 4;
      env(g, t, 0.02, 0.32, 0.4);
      o.connect(f).connect(g).connect(d);
      o.start(t);
      o.stop(t + 0.35);
    },
    swish(d, t) {
      noise(d, 'bandpass', 1200, 3000, 1.5, t, 0.6, 0.25, 0.08);
    },
    giggle(d, t) {
      for (let i = 0; i < 5; i++) tone(d, 'triangle', 900 + i * 40, 1200 + i * 40, t + i * 0.08, 0.06, 0.12);
    },
    pop(d, t) {
      tone(d, 'sine', 400, 1400, t, 0.08, 0.4);
      noise(d, 'bandpass', 2000, 2000, 2, t, 0.05, 0.3);
    },
    crackle(d, t) {
      for (let i = 0; i < 6; i++) noise(d, 'highpass', 1500, 1500, 1, t + rand(0, 0.5), 0.02, rand(0.15, 0.4));
    },
    // 遠くの教会の鐘
    bell(d, t) {
      const f = 392 * HW.music.key().ratio;
      [1, 2, 2.4, 3, 4.2].forEach((k, i) => tone(d, 'sine', f * k, f * k, t, 2.6 - i * 0.35, [0.25, 0.12, 0.08, 0.06, 0.04][i], 0.005));
    },
    // ---- 3D 錯視用 ----
    // 壁の石が動く（ゴゴゴ…）
    stone(d, t) {
      noise(d, 'lowpass', 260, 160, 1, t, 1.5, 0.9, 0.25);
      noise(d, 'bandpass', 700, 500, 1.5, t, 1.4, 0.25, 0.2);
      for (let i = 0; i < 9; i++) noise(d, 'bandpass', rand(350, 900), 300, 4, t + i * 0.15 + rand(0, 0.06), 0.09, 0.5);
      tone(d, 'triangle', 75, 60, t, 1.5, 0.4, 0.2);
    },
    // 重い物がはまる（ドン）
    thud(d, t) {
      tone(d, 'sine', 150, 50, t, 0.35, 0.8, 0.005);
      noise(d, 'lowpass', 900, 150, 0.8, t, 0.22, 0.7);
    },
    // 魔法の扉（駆け上がる鈴の和音）
    magic(d, t) {
      const c = triad([523, 659, 784]);
      for (let i = 0; i < 9; i++) {
        const f = c[i % 3] * Math.pow(2, Math.floor(i / 3));
        tone(d, 'sine', f, f, t + i * 0.08, 1.1, 0.13, 0.005);
      }
    },
  };
  // 鳴っている間 BGM を下げる効果音と、その秒数
  const DUCK = { hohoho: 1, stone: 1.2, magic: 0.8 };
  A.names = Object.keys(SFX);

  // name: SFX 名, opts: { pan:-1..1, gain, cooldown }
  A.play = function (name, opts = {}) {
    if (!A.enabled || !A.ctx || A.ctx.state !== 'running') return;
    const fn = SFX[name];
    if (!fn) return;
    const now = A.ctx.currentTime;
    const cd = opts.cooldown !== undefined ? opts.cooldown : 0.25;
    if (A._last[name] && now - A._last[name] < cd) return;
    if (A._voices > 8) return; // 軽く：同時発音数を制限
    A._last[name] = now;
    A._voices++;
    setTimeout(() => A._voices--, 600);
    let dest = out(opts.pan);
    if (opts.gain !== undefined && opts.gain !== 1) {
      const g = A.ctx.createGain();
      g.gain.value = opts.gain;
      g.connect(dest);
      dest = g;
    }
    fn(dest, now + 0.01);
    if (DUCK[name]) HW.music.duck(DUCK[name]);
  };

  // 環境音（風）: ゆっくり揺れるバンドパスノイズ
  A.setAmbient = function (on) {
    A.ambient = on;
    if (!A.ctx) return;
    if (on && !A._amb) {
      const s = A.ctx.createBufferSource();
      s.buffer = A._noise;
      s.loop = true;
      const f = A.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 400;
      f.Q.value = 1.2;
      const lfo = A.ctx.createOscillator();
      const lg = A.ctx.createGain();
      lfo.frequency.value = 0.08;
      lg.gain.value = 250;
      lfo.connect(lg).connect(f.frequency);
      const g = A.ctx.createGain();
      g.gain.value = 0.06;
      s.connect(f).connect(g).connect(A.se);
      s.start();
      lfo.start();
      A._amb = { s, lfo };
    } else if (!on && A._amb) {
      A._amb.s.stop();
      A._amb.lfo.stop();
      A._amb = null;
    }
  };
})();
