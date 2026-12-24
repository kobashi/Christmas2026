// BGM: 著作権の切れたクリスマス曲を WebAudio で合成演奏し、拍と音の高さを映像側に渡す（外部音源ファイル不要）
(function () {
  const HW = window.HW;
  const A = HW.audio;
  const M = (HW.music = { cur: null });

  const TAIL = 3; // 最後の和音の余韻（秒）

  // =====================================================================
  // 曲データ
  //  bpm: 4分音符の速さ / beats: 1小節の拍数 / pulse: 映像が反応する間隔（拍）
  //  melody: 「音名オクターブ:拍数」を並べ、小節を | で区切る（r は休符）
  //  chords: 小節ごとに | で区切る。1 小節に複数書くと等分する
  //  pickup: 最初の小節の前に入る音（弱起）。繰り返しの 2 回目以降は chords の最後の小節に重なる
  //  passes: シーンの長さを曲に合わせるときの繰り返し回数
  // =====================================================================
  const SONGS = (M.songs = {
    jingle: {
      label: 'ジングルベル',
      bpm: 190, beats: 4, pulse: 2, intro: 2, passes: 1, key: 'C', style: 'march', lead: 'bell', sleigh: 1,
      melody:
        'E5:1 E5:1 E5:2|E5:1 E5:1 E5:2|E5:1 G5:1 C5:1.5 D5:.5|E5:4|F5:1 F5:1 F5:1.5 F5:.5|F5:1 E5:1 E5:1 E5:.5 E5:.5|E5:1 D5:1 D5:1 E5:1|D5:2 G5:2|' +
        'E5:1 E5:1 E5:2|E5:1 E5:1 E5:2|E5:1 G5:1 C5:1.5 D5:.5|E5:4|F5:1 F5:1 F5:1.5 F5:.5|F5:1 E5:1 E5:1 E5:.5 E5:.5|G5:1 G5:1 F5:1 D5:1|C5:4',
      chords: 'C|C|C|C|F|C|D7|G7|C|C|C|C|F|C|G7|C',
    },
    tannenbaum: {
      label: 'もみの木',
      bpm: 100, beats: 3, pulse: 1, intro: 1, passes: 1, key: 'F', style: 'waltz', lead: 'musicbox',
      pickup: 'C5:.5',
      melody:
        'F5:.75 F5:.25 F5:1.5 G5:.5|A5:.75 A5:.25 A5:1.5 A5:.5|G5:.5 A5:.5 Bb5:1 E5:1|G5:1 F5:1 r:.5 C5:.5|' +
        'F5:.75 F5:.25 F5:1.5 G5:.5|A5:.75 A5:.25 A5:1.5 A5:.5|G5:.5 A5:.5 Bb5:1 E5:1|G5:1 F5:1 r:.5 C6:.5|' +
        'C6:.5 A5:.5 D6:1.5 C6:.5|C6:.75 Bb5:.25 Bb5:1.5 Bb5:.5|Bb5:.5 G5:.5 C6:1.5 Bb5:.5|Bb5:.75 A5:.25 A5:1 r:.5 C5:.5|' +
        'F5:.75 F5:.25 F5:1.5 G5:.5|A5:.75 A5:.25 A5:1.5 A5:.5|G5:.5 A5:.5 Bb5:1 E5:1|G5:1 F5:1 r:1',
      chords: 'F|F|Gm C7 C7|C7 F F|F|F|Gm C7 C7|C7 F F|F Bb Bb|Gm|C7|F|F|F|Gm C7 C7|C7 F F',
    },
    deck: {
      label: 'ひいらぎかざろう',
      bpm: 150, beats: 4, pulse: 1, intro: 1, passes: 1, key: 'F', style: 'march', lead: 'musicbox', sleigh: 0.5,
      melody:
        'C6:1.5 Bb5:.5 A5:1 G5:1|F5:1 G5:1 A5:1 F5:1|G5:.5 A5:.5 Bb5:.5 G5:.5 A5:1.5 G5:.5|F5:1 E5:1 F5:2|' +
        'C6:1.5 Bb5:.5 A5:1 G5:1|F5:1 G5:1 A5:1 F5:1|G5:.5 A5:.5 Bb5:.5 G5:.5 A5:1.5 G5:.5|F5:1 E5:1 F5:2|' +
        'G5:1.5 A5:.5 Bb5:1 G5:1|A5:1.5 Bb5:.5 C6:1 G5:1|A5:.5 B5:.5 C6:1 D6:.5 E6:.5 F6:1|E6:1 D6:1 C6:2|' +
        'C6:1.5 Bb5:.5 A5:1 G5:1|F5:1 G5:1 A5:1 F5:1|D6:.5 D6:.5 D6:.5 D6:.5 C6:1.5 Bb5:.5|A5:1 G5:1 F5:2',
      chords: 'F|F|C7 F|F C7 F F|F|F|C7 F|F C7 F F|C7|F|F C G7 G7|C G7 C C|F|F|Bb F|F C7 F F',
    },
    noel: {
      label: '牧人ひつじを',
      bpm: 96, beats: 3, pulse: 1, intro: 1, passes: 1, key: 'D', style: 'harp', lead: 'flute',
      pickup: 'F#5:.5 E5:.5',
      melody:
        'D5:1.5 E5:.5 F#5:.5 G5:.5|A5:2 B5:.5 C#6:.5|D6:1 C#6:1 B5:1|A5:2 B5:.5 C#6:.5|D6:1 C#6:1 B5:1|A5:1 B5:1 C#6:1|D6:1 A5:1 G5:1|F#5:2 F#5:.5 E5:.5|' +
        'D5:1.5 E5:.5 F#5:.5 G5:.5|A5:2 D6:.5 C#6:.5|B5:2 B5:1|A5:3|D6:1 C#6:1 B5:1|A5:1 B5:1 C#6:1|D6:1 A5:1 G5:1|F#5:2 r:1',
      chords: 'D|D|G|D|G|D G A|Bm D A7|D|D|D|G|D|Bm F#m G|D G A|Bm D A7|D',
    },
    silent: {
      label: 'きよしこの夜',
      bpm: 108, beats: 3, pulse: 1, intro: 1, passes: 1, key: 'C', style: 'harp', lead: 'choir',
      melody:
        'G4:1.5 A4:.5 G4:1|E4:3|G4:1.5 A4:.5 G4:1|E4:3|D5:2 D5:1|B4:3|C5:2 C5:1|G4:3|A4:2 A4:1|C5:1.5 B4:.5 A4:1|G4:1.5 A4:.5 G4:1|E4:3|' +
        'A4:2 A4:1|C5:1.5 B4:.5 A4:1|G4:1.5 A4:.5 G4:1|E4:3|D5:2 D5:1|F5:1.5 D5:.5 B4:1|C5:3|E5:3|C5:1 G4:1 E4:1|G4:1.5 F4:.5 D4:1|C4:3|r:3',
      chords: 'C|C|C|C|G7|G7|C|C|F|F|C|C|F|F|C|C|G7|G7|C|C|C|G7|C|C',
    },
    wish: {
      label: 'おめでとうクリスマス',
      bpm: 165, beats: 3, pulse: 1, intro: 2, passes: 2, key: 'G', style: 'waltz', lead: 'bell', sleigh: 0.7,
      pickup: 'D5:1',
      melody:
        'G5:1 G5:.5 A5:.5 G5:.5 F#5:.5|E5:1 E5:1 E5:1|A5:1 A5:.5 B5:.5 A5:.5 G5:.5|F#5:1 D5:1 D5:1|B5:1 B5:.5 C6:.5 B5:.5 A5:.5|G5:1 E5:1 D5:.5 D5:.5|E5:1 A5:1 F#5:1|G5:2 D5:1|' +
        'G5:1 G5:1 G5:1|F#5:2 F#5:1|G5:1 F#5:1 E5:1|D5:2 A5:1|B5:1 A5:1 G5:1|D6:1 D5:1 D5:.5 D5:.5|E5:1 A5:1 F#5:1|G5:2 r:1',
      chords: 'G|C|A7|D|B7|Em|C Am D|G|G|D|Em A7 A7|D|G|D7|C Am D|G',
    },
    bells: {
      label: 'キャロル・オブ・ザ・ベル',
      bpm: 168, beats: 3, pulse: 1, intro: 1, passes: 2, key: 'Gm', style: 'drive', lead: 'bell',
      melody:
        'Bb5:1 A5:.5 Bb5:.5 G5:1|Bb5:1 A5:.5 Bb5:.5 G5:1|Bb5:1 A5:.5 Bb5:.5 G5:1|Bb5:1 A5:.5 Bb5:.5 G5:1|' +
        'Bb5:1 A5:.5 Bb5:.5 G5:1|Bb5:1 A5:.5 Bb5:.5 G5:1|Bb5:1 A5:.5 Bb5:.5 G5:1|Bb5:1 A5:.5 Bb5:.5 G5:1|' +
        'D6:1 C6:.5 D6:.5 Bb5:1|D6:1 C6:.5 D6:.5 Bb5:1|D6:1 C6:.5 D6:.5 Bb5:1|D6:1 C6:.5 D6:.5 Bb5:1|' +
        'Bb5:1 A5:.5 Bb5:.5 G5:1|Bb5:1 A5:.5 Bb5:.5 G5:1|Bb5:1 A5:.5 Bb5:.5 G5:1|Bb5:1 A5:.5 Bb5:.5 G5:1',
      chords: 'Gm|Gm|Gm|Gm|Gm|Gm/F|Eb|Gm/D|Gm|Gm/F|Eb|Gm/D|Gm|Gm/F|Eb|Gm/D',
    },
  });

  // 背景テーマごとの既定の曲（'' = BGM なし）
  M.themeSong = { snowtown: 'jingle', xmasforest: 'tannenbaum', cozy: 'deck', aurora: 'noel', holynight: 'silent' };

  // シーンに合う曲（曲が未設定のシーンの初期値）
  M.defaultFor = function (scene) {
    const has = (type) => (scene.items || []).some((it) => it.type === type);
    if (has('illu_ribbon')) return 'wish';
    if (has('illu_panels')) return 'bells';
    return M.themeSong[scene.theme] || '';
  };

  // =====================================================================
  // 楽譜 → 音の一覧
  // =====================================================================
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const pcOf = (s) => (PC[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0) + 12) % 12;
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function parseNotes(str) {
    return str.trim().split(/\s+/).map((tk) => {
      const [n, d] = tk.split(':');
      if (n === 'r') return { m: null, d: Number(d) };
      const g = /^([A-G][#b]?)(\d)$/.exec(n);
      return { m: PC[g[1][0]] + (g[1][1] === '#' ? 1 : g[1][1] === 'b' ? -1 : 0) + (Number(g[2]) + 1) * 12, d: Number(d) };
    });
  }
  function parseChord(s) {
    const [name, bass] = s.split('/');
    const g = /^([A-G][#b]?)(m?)(7?)$/.exec(name);
    const root = pcOf(g[1]);
    const iv = [0, g[2] ? 3 : 4, 7].concat(g[3] ? [10] : []);
    // 和音は G3〜F#4 に収める
    const notes = iv.map((i) => 55 + ((((root + i - 55) % 12) + 12) % 12)).sort((a, b) => a - b);
    const b = bass ? pcOf(bass) : root;
    const low = (pc) => 40 + ((((pc - 40) % 12) + 12) % 12); // E2〜D#3（小さいスピーカーでも聞こえる高さ）
    return { notes, bass: low(b), fifth: low((root + 7) % 12) };
  }

  const parsed = {};
  M.parse = function (id) {
    if (parsed[id]) return parsed[id];
    const s = SONGS[id];
    const bars = s.melody.split('|').map(parseNotes);
    const chords = s.chords.split('|').map((b) => b.trim().split(/\s+/).map(parseChord));
    return (parsed[id] = { bars, chords, pickup: s.pickup ? parseNotes(s.pickup) : [] });
  };

  // 曲の長さ（秒）。前奏と余韻を含む
  M.length = function (id, passes) {
    const s = SONGS[id];
    if (!s) return 0;
    const n = passes || s.passes;
    return ((s.intro + M.parse(id).bars.length * n) * s.beats * 60) / s.bpm + TAIL;
  };

  // 音の一覧を作る。total 秒に収まる回数だけ繰り返し、最後は和音で終える
  M.compile = function (id, total) {
    const s = SONGS[id];
    const { bars, chords, pickup } = M.parse(id);
    let passes = 1;
    while (passes < 60 && M.length(id, passes + 1) <= total) passes++;
    const ev = [];
    const add = (b, inst, m, d, v, pan = 0) => ev.push({ b, inst, m, d, v, pan });
    const B = s.beats;

    const accomp = (at, chs, k) => {
      const seg = B / chs.length;
      const chAt = (beat) => chs[Math.min(chs.length - 1, Math.floor(beat / seg + 1e-6))];
      chs.forEach((c, i) => c.notes.forEach((m, j) => add(at + i * seg, 'pad', m, seg, 0.5 * k, (j - 1) * 0.4)));
      if (s.style === 'march') {
        for (let b = 0; b < B; b++) {
          const c = chAt(b);
          if (b % 2 === 0) add(at + b, 'bass', b && chs.length === 1 ? c.fifth : c.bass, 0.9, 0.8 * k);
          else c.notes.forEach((m, j) => add(at + b, 'pluck', m + 12, 0.5, 0.4 * k, (j - 1) * 0.5));
        }
      } else if (s.style === 'waltz') {
        add(at, 'bass', chs[0].bass, 1.2, 0.8 * k);
        for (let b = 1; b < B; b++) chAt(b).notes.forEach((m, j) => add(at + b, 'pluck', m + 12, 0.5, 0.35 * k, (j - 1) * 0.5));
      } else if (s.style === 'harp') {
        add(at, 'bass', chs[0].bass, B, 0.6 * k);
        for (let i = 0; i < B * 2; i++) {
          const c = chAt(i / 2);
          const up = [0, 1, 2, 3, 2, 1][i % 6];
          const m = up < c.notes.length ? c.notes[up] : c.notes[0] + 12;
          add(at + i / 2, 'pluck', m + 12, 1, 0.45 * k, -0.5 + up * 0.33);
        }
      } else {
        // drive: 低音を刻み、和音を 1 拍目で押し出す
        for (let b = 0; b < B; b++) add(at + b, 'bass', chs[0].bass, 0.8, (b ? 0.5 : 0.9) * k);
        chs[0].notes.forEach((m, j) => add(at, 'pluck', m + 12, 1.5, 0.45 * k, (j - 1) * 0.5));
      }
      if (s.sleigh) for (let b = 0; b < B * 2; b++) add(at + b / 2, 'sleigh', 0, 0.2, (b % 2 ? 0.35 : 0.8) * s.sleigh * k, b % 2 ? 0.3 : -0.3);
    };
    const lead = (at, notes, pass) => {
      for (const n of notes) {
        if (n.m !== null) {
          add(at, s.lead, n.m, n.d, 1);
          if (pass > 0) add(at, 'bell', n.m + 12, n.d, 0.35, 0.3); // 2 回目は高い鐘を重ねて盛り上げる
        }
        at += n.d;
      }
    };

    for (let i = 0; i < s.intro; i++) accomp(i * B, chords[0], 0.8);
    const L = bars.length * B;
    for (let p = 0; p < passes; p++) {
      const at = s.intro * B + p * L;
      const pl = pickup.reduce((a, n) => a + n.d, 0);
      lead(at - pl, pickup, p);
      bars.forEach((bar, i) => {
        lead(at + i * B, bar, p);
        accomp(at + i * B, chords[i], p ? 1.1 : 1);
      });
    }
    // 終わりの和音
    const end = s.intro * B + passes * L;
    const c = chords[0][0];
    add(end, 'bass', c.bass, 4, 0.9);
    [0, 12, 24].forEach((o, i) => c.notes.forEach((m, j) => add(end + (i * c.notes.length + j) * 0.12, 'bell', m + o, 4, 0.5, (j - 1) * 0.5)));
    if (s.sleigh) add(end, 'sleigh', 0, 0.4, 1);
    ev.sort((a, b) => a.b - b.b);

    const leads = ev.filter((e) => e.inst === s.lead && e.v === 1);
    let lo = Infinity;
    let hi = -Infinity;
    leads.forEach((e) => ((lo = Math.min(lo, e.m)), (hi = Math.max(hi, e.m))));
    return { song: s, spb: 60 / s.bpm, ev, leads, lo, hi, end, passes };
  };

  // =====================================================================
  // 楽器
  // =====================================================================
  function osc(ctx, type, f, t, stop, g, det) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    if (det) o.detune.value = det;
    o.connect(g);
    o.start(t);
    o.stop(stop);
    return o;
  }
  // 打って減衰する音 / 伸ばす音の音量変化
  function hit(ctx, dest, t, peak, dur) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(dest);
    return g;
  }
  function sustain(ctx, dest, t, peak, dur, att, rel) {
    const g = ctx.createGain();
    const a = Math.min(att, dur * 0.5);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + rel);
    g.connect(dest);
    return g;
  }
  const INST = {
    bell(ctx, d, t, f, dur, v) {
      osc(ctx, 'sine', f, t, t + 1.6, hit(ctx, d, t, 0.2 * v, 1.5));
      osc(ctx, 'sine', f * 2.76, t, t + 0.6, hit(ctx, d, t, 0.06 * v, 0.5));
      osc(ctx, 'triangle', f / 2, t, t + 0.8, hit(ctx, d, t, 0.1 * v, 0.7));
    },
    musicbox(ctx, d, t, f, dur, v) {
      osc(ctx, 'triangle', f, t, t + 1.2, hit(ctx, d, t, 0.24 * v, 1.1));
      osc(ctx, 'sine', f * 4, t, t + 0.3, hit(ctx, d, t, 0.05 * v, 0.25));
      osc(ctx, 'sine', f / 2, t, t + 0.9, hit(ctx, d, t, 0.08 * v, 0.8));
    },
    flute(ctx, d, t, f, dur, v) {
      const g = sustain(ctx, d, t, 0.17 * v, dur * 0.92, 0.06, 0.15);
      vibrato(ctx, osc(ctx, 'triangle', f, t, t + dur + 0.3, g), f, t, dur);
      osc(ctx, 'sine', f * 2, t, t + dur + 0.3, sustain(ctx, d, t, 0.03 * v, dur * 0.8, 0.08, 0.15));
    },
    choir(ctx, d, t, f, dur, v) {
      const g = sustain(ctx, d, t, 0.13 * v, dur * 0.95, 0.12, 0.3);
      vibrato(ctx, osc(ctx, 'triangle', f, t, t + dur + 0.4, g, -5), f, t, dur);
      vibrato(ctx, osc(ctx, 'sine', f, t, t + dur + 0.4, g, 6), f, t, dur);
      osc(ctx, 'sine', f * 2, t, t + 1.4, hit(ctx, d, t, 0.07 * v, 1.3));
    },
    pad(ctx, d, t, f, dur, v) {
      const g = sustain(ctx, d, t, 0.045 * v, dur, 0.15, 0.25);
      osc(ctx, 'triangle', f, t, t + dur + 0.3, g, -6);
      osc(ctx, 'triangle', f, t, t + dur + 0.3, g, 7);
    },
    pluck(ctx, d, t, f, dur, v) {
      osc(ctx, 'triangle', f, t, t + 0.7, hit(ctx, d, t, 0.13 * v, 0.6));
    },
    bass(ctx, d, t, f, dur, v) {
      osc(ctx, 'triangle', f, t, t + dur * 0.8 + 0.4, hit(ctx, d, t, 0.3 * v, dur * 0.8 + 0.35));
    },
    sleigh(ctx, d, t, f, dur, v) {
      const s = ctx.createBufferSource();
      const bp = ctx.createBiquadFilter();
      s.buffer = A._noise;
      bp.type = 'highpass';
      bp.frequency.value = 6500;
      s.connect(bp).connect(hit(ctx, d, t, 0.07 * v, 0.12));
      s.start(t, Math.random());
      s.stop(t + 0.15);
      osc(ctx, 'triangle', 4200, t, t + 0.15, hit(ctx, d, t, 0.012 * v, 0.12));
    },
  };
  function vibrato(ctx, o, f, t, dur) {
    if (dur < 0.5) return;
    const l = ctx.createOscillator();
    const g = ctx.createGain();
    l.frequency.value = 5;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(f * 0.005, t + 0.4);
    l.connect(g).connect(o.frequency);
    l.start(t);
    l.stop(t + dur + 0.4);
  }

  // =====================================================================
  // 再生
  // =====================================================================
  // id の曲を t 秒目から鳴らす（total = シーンの長さ）
  M.start = function (id, token, t, total) {
    const ctx = A.ctx;
    const bus = ctx.createGain();
    bus.connect(A.music);
    // 音の位置（左・中・右など）ごとに 1 つだけパンナーを作って使い回す
    const pans = {};
    const c = M.compile(id, total);
    M.cur = Object.assign(c, { id, token, bus, pans, i: 0, gain: 1, t0: ctx.currentTime + 0.05 - t });
    while (c.i < c.ev.length && c.ev[c.i].b * c.spb < t - 0.01) c.i++;
  };

  M.stop = function (fade = 0.15) {
    const c = M.cur;
    M.cur = null;
    if (!c) return;
    c.bus.gain.setTargetAtTime(0, A.ctx.currentTime, fade / 3);
    setTimeout(() => c.bus.disconnect(), fade * 1000 + 300);
  };

  // horizon 秒先までの音を予約する
  M.schedule = function (horizon = 0.35) {
    const c = M.cur;
    if (!c) return;
    const ctx = A.ctx;
    while (c.i < c.ev.length) {
      const e = c.ev[c.i];
      const t = c.t0 + e.b * c.spb;
      if (t > ctx.currentTime + horizon) break;
      c.i++;
      if (t < ctx.currentTime - 0.05) continue; // 画面が止まっていた間の音は飛ばす
      const k = Math.round(e.pan * 5) / 5;
      if (!c.pans[k]) {
        c.pans[k] = ctx.createStereoPanner();
        c.pans[k].pan.value = Math.max(-1, Math.min(1, k));
        c.pans[k].connect(c.bus);
      }
      INST[e.inst](ctx, c.pans[k], Math.max(t, ctx.currentTime), hz(e.m), e.d * c.spb, e.v);
    }
  };
  setInterval(() => A.ctx && A.ctx.state === 'running' && M.schedule(), 80);

  // 毎フレーム呼ぶ。o: { id, token, t, total, on, gain }
  //  token が変わったら（シーンの頭出し）最初から、同じなら鳴り続ける。一時停止からは t 秒目で再開する
  M.sync = function (o) {
    if (!A.ctx) return;
    const want = o.on && A.ctx.state === 'running' && !!SONGS[o.id];
    if (M.cur && (!want || M.cur.token !== o.token || M.cur.id !== o.id)) M.stop();
    if (!want) return;
    if (!M.cur) M.start(o.id, o.token, o.t, o.total);
    if (Math.abs(M.cur.gain - o.gain) > 0.01) {
      M.cur.gain = o.gain;
      M.cur.bus.gain.setTargetAtTime(o.gain, A.ctx.currentTime, 0.04);
    }
    M.schedule();
  };

  // 大きな効果音の間だけ BGM を下げる
  M.duck = function (sec) {
    if (!M.cur) return;
    const g = A.duck.gain;
    const now = A.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0.4, now, 0.05);
    g.setTargetAtTime(1, now + sec, 0.25);
  };

  // =====================================================================
  // 映像との同期
  // =====================================================================
  // 今の拍。{ n: 何拍目か, f: 拍の中の位置 0..1 }。曲が鳴っていなければ null
  M.beat = function () {
    const c = M.cur;
    if (!c) return null;
    const lat = A.ctx.outputLatency || A.ctx.baseLatency || 0;
    const b = (A.ctx.currentTime - lat - c.t0) / c.spb;
    if (b < 0 || b > c.end + 1) return null;
    const p = b / c.song.pulse;
    return { b, n: Math.floor(p), f: p - Math.floor(p) };
  };

  // メロディの音の高さを cols 列に割り振ったときの、各列の強さ 0..1（低い音が左）
  M.levels = function (cols) {
    const c = M.cur;
    const bt = M.beat();
    if (!bt) return null;
    const out = new Array(cols).fill(0);
    for (const e of c.leads) {
      if (e.b > bt.b) break;
      const age = (bt.b - e.b) * c.spb;
      if (age > 2) continue;
      const k = Math.min(cols - 1, Math.floor(((e.m - c.lo) / (c.hi - c.lo + 1)) * cols));
      const v = Math.min(1, age / 0.06) * Math.exp(-Math.max(0, age - 0.12) / 0.35);
      out[k] = Math.max(out[k], v);
    }
    return out;
  };

  // 効果音の和音を曲の調に合わせるための情報
  M.key = function () {
    const k = M.cur ? M.cur.song.key : 'C';
    const pc = pcOf(k);
    return { ratio: Math.pow(2, (pc > 6 ? pc - 12 : pc) / 12), minor: /m$/.test(k) };
  };
})();
