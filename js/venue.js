// 会場（名古屋文理大学）の配置: 投影する壁を 1 枚に開いた展開図と、それに合わせたシーン
//
//  向かいの建物 3 階から見た壁の並び（左から）:
//    A テラスの下の壁（手すりの下の横長の壁）
//    B エレベーター塔の、テラス側の面（幅の狭い面）
//    C エレベーター塔の、縦長の窓がある面
//    D 塔の右につながる棟の 2 階の壁
//  A・C・D は同じ向き、B はそれと直角。B と C の間が建物の角（3D 錯視の角）。
//  A は B の途中に突き当たるので、B は「テラスより手前（全高）」と「テラスの下（2 階だけ）」に分かれる。
//
//  寸法は写真 2 枚から読み取った比率による概算（2 階の高さ = U px）。
//  現場で測ったら下の数値を直すか、編集画面でマスクと領域を動かして合わせる。
(function () {
  const HW = window.HW;
  const { uid } = HW.util;

  const U = 295; // 2 階の高さ（px）
  const FLOOR_M = 4.2; // 2 階の高さ（m、仮）
  const G = (HW.venueGeom = {
    aL: 20, aR: 625, aT: 730, aB: 828, // A
    bL: 512, // B のうちテラスの下になる部分の左端
    corner: 720, // B と C の角
    cR: 1251, // C の右端 = D の左端
    dR: 1900,
    top: 357, // 塔の上端（軒の下）
    f3top: 525, // 3 階の上の継ぎ目
    f3: 745, // 3 階の床の継ぎ目 = D の上端
    f2: 1040, // 2 階の床の継ぎ目
    win: { x: 874, w: 39, y3: 584, h3: 161, y2: 856, h2: 172 }, // C の縦長の窓（3 階・2 階）
  });

  // dx: 横幅が 1920 でないときに中央へ寄せる量
  HW.venueLayout = function (LW) {
    const dx = Math.round((LW - 1920) / 2);
    const W = G.win;
    const m = 8; // 窓は少し広めに抜く
    const mask = (name, x0, y0, x1, y1) => ({ id: uid(), name, solid: false, enabled: true, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    const zone = (name, kind, travel, x0, y0, x1, y1) => ({ id: uid(), name, kind, travel, x: x0 + dx, y: y0, w: x1 - x0, h: y1 - y0 });
    const R = LW - dx;
    return {
      zones: [
        zone('塔（B・C）', 'any', true, G.aR, G.top, G.cR, G.f2),
        zone('2階の壁（D）', 'any', true, G.cR, G.f3, G.dR, G.f2),
      ],
      obstacles: [],
      masks: [
        mask('手すりのガラス・テラスの奥', 0 - dx, 0, G.aR, G.aT),
        mask('テラスの下のガラス', 0 - dx, G.aB, G.bL, 1080),
        mask('左端', 0 - dx, G.aT, G.aL, G.aB),
        mask('塔の屋根', G.aR, 0, G.cR, G.top),
        mask('D の屋根より上', G.cR, 0, R, G.f3),
        mask('右端', G.dR, G.f3, R, 1080),
        mask('1階', G.bL, G.f2, G.dR, 1080),
        mask('窓（3階）', W.x - m, W.y3 - m, W.x + W.w + m, W.y3 + W.h3 + m),
        mask('窓（2階）', W.x - m, W.y2 - m, W.x + W.w + m, W.y2 + W.h2 + m),
      ].map((k) => Object.assign(k, { x: k.x + dx })),
      view: Object.assign(HW.defaultView(), {
        corner: G.corner + dx,
        wallH: Math.round((HW.LOGICAL_H / U) * FLOOR_M * 10) / 10,
        baseH: 3.6,
      }),
    };
  };

  // =====================================================================
  // 物語（6 幕でひと回り。最後の場面が最初の場面につながる）
  //   塔のてっぺんの星がソリに当たって落ちる → 壁の中のおもちゃ工場 → 仲間が集まりツリーが育つ
  //   → 星をてっぺんへ → 建物がまるごとプレゼントに → 静かな聖夜（→ 最初へ）
  //  A は字幕の帯・ベルトコンベア・ろうそくの棚、B と C の角は星が落ちる道とリボンの結び目、
  //  C はツリーと工場の扉、D は街と仲間の広場に使う。
  // =====================================================================
  HW.venueScenes = function (LW, settings) {
    const dx = Math.round((LW - 1920) / 2);
    const F = G.f2;
    const cC = (G.corner + G.cR) / 2; // C の中央
    const cD = (G.cR + G.dR) / 2;
    const cA = (G.aL + G.aR) / 2;
    const TREE = { x: 1030, s: 1.7 }; // 塔いっぱいのツリー
    const HOME = { x: TREE.x, y: F - 352 * TREE.s + 50 }; // 星の居場所（ツリーの先端）

    const add = (kind, type, x, y, scale, o = {}) => {
      const it = Object.assign({ id: uid(), kind, type, x: x + dx, y, scale, flip: false, sound: true }, o);
      if (kind === 'char') it.speed = 1;
      if (it.path) it.path = it.path.map(([t, px, py, s]) => Object.assign({ t, x: px + dx, y: py }, s ? { s } : {}));
      return it;
    };
    const ch = (type, x, y, scale, o) => add('char', type, x, y, scale, o);
    const pr = (type, x, y, scale, params, o) => add('prop', type, x, y, scale, Object.assign({}, params ? { params } : {}, o));
    const walk = (type, scale, path, o) => ch(type, path[0][1], path[0][2], scale, Object.assign({ path }, o));

    const say = (at, until, text, color = '#ffffff') => pr('caption', cA, G.aB, 1, { text, color }, { at, until, fxDur: 0.8 });
    const star = (lit, path, o) => pr('herostar', path[0][1], path[0][2], 0.85, { color: '#ffd84a', lit }, Object.assign({ path }, o));
    const homeStar = (o) => pr('herostar', HOME.x, HOME.y, 1, { color: '#ffd84a', lit: 1 }, o);
    const snow = (o) => pr('hills', (G.aR + G.dR) / 2, F, 0.2, { fill: '#000000', rim: '#ffffff', wave: 20, shape: 2 }, Object.assign({ sx: (G.dR - G.aR) / (1920 * 0.2) }, o));
    const town = (o) => pr('town', cD, F - 10, 0.5, { fill: '#000000', rim: '#9cc4ff', light: '#ffc861' }, Object.assign({ sx: (G.dR - G.cR) / (1920 * 0.5) }, o));
    const pines = (o) => pr('pines', cD, F - 15, 0.5, { fill: '#000000', rim: '#7dffa8', count: 5, lights: 0 }, Object.assign({ sx: (G.dR - G.cR) / (1920 * 0.5) }, o));
    const tree = (lit, o) => pr('xmastree', TREE.x, F, TREE.s, { fill: '#19b04a', rim: '#b4ffc8', mode: 1, lit }, o);
    const seams = (color, o) => pr('illu_edges', cC, F, 1, { color, cols: 2, rows: 2, speed: 1 }, Object.assign({ sx: (G.cR - G.corner) / 600 }, o));
    const burst = (t, x, y, n = 40, fx = 'confetti') => ({ t, fx, x: x + dx, y, n });
    const se = (t, name, x, gain = 1) => ({ t, se: name, x: x + dx, gain });
    const S = (name, theme, music, items, cues = []) => {
      const s = { id: uid(), name, theme, music, duration: 30, enabled: true, items, cues };
      s.duration = HW.songDuration(s, settings);
      return s;
    };
    const DOOR = 1010;

    return [
      // 星が、塔の角に沿って落ちる。街の明かりも消える
      S('第1幕 星が落ちた夜', 'holynight', 'noel', [
        town({ until: 16.6, fx: 'cut' }),
        snow(),
        star(1, [[0, HOME.x, HOME.y], [12.6, HOME.x, HOME.y], [13.4, 950, 500], [14.6, 800, 640], [16.2, G.corner + 40, F]], { until: 16.2, fx: 'cut' }),
        star(0, [[16.2, G.corner + 40, F], [29, G.corner + 40, F], [30, 800, F - 70], [35.5, DOOR + 40, F - 70]], { at: 16.2, fx: 'cut' }),
        walk('sleigh', 0.6, [[9.5, 1500, 500], [16, 420, 450]], { at: 9.5, until: 16, fx: 'cut' }),
        walk('elf', 0.95, [[18.5, 1960, F], [25, 860, F], [28, 860, F], [29, 810, F], [30, 760, F], [35.5, DOOR, F]], { at: 18.5, fx: 'cut', hold: true }),
        say(1, 8.5, 'とうの てっぺんに 星ひとつ'),
        say(9.5, 15.5, 'あっ、サンタの ソリが…！', '#ffd84a'),
        say(17.5, 26, '星が おちて まっくらに'),
        say(28, 35.8, '空へ かえして あげよう', '#ffd84a'),
      ], [
        se(9.8, 'jingle', 1200), burst(12.6, HOME.x, HOME.y - 50, 25, 'gold'), se(12.6, 'pop', HOME.x), se(13.6, 'drop', 900),
        burst(16.2, G.corner + 40, F - 40, 35, 'spark'), se(16.2, 'thud', G.corner), se(29.4, 'sparkle', 780),
      ]),

      // 塔の壁に扉が開く。テラスの下はベルトコンベア、2 階の壁はおもちゃを打ち出す機械
      S('第2幕 壁の中のおもちゃ工場', 'black', 'bells', [
        seams('#3df2ff', { at: 0.8, fx: 'spread', fxDur: 2.5 }),
        pr('illu_panels', cD, F, (F - G.f3) / 480, { wall: '#a89070', rim: '#fff0d0', cols: 6, rows: 3, depth: 35, motion: 3 }, { sx: (G.dR - G.cR) / (600 * ((F - G.f3) / 480)), at: 10, until: 39, fx: 'spread', fxDur: 2 }),
        pr('illu_hole', DOOR, F - 20, 0.5, { wall: '#a89070', rim: '#ffd84a', depth: 80, period: 32 }, { at: 3, until: 36, fx: 'pop' }),
        pr('illu_cube', 880, 590, 0.6, { color: '#ff4646', ribbon: '#ffd84a', wall: '#a89070', period: 12 }, { at: 12, until: 36, fx: 'pop' }),
        star(0, [[0, 830, F - 70], [6, 830, F - 70], [8, DOOR, F - 80]], { until: 8.6 }),
        walk('elf', 0.95, [[0, 780, F], [6, 780, F], [8, DOOR, F]], { until: 8.8, hold: true }),
        star(0, [[29, DOOR, F - 80], [32, 830, F - 70]], { at: 29 }),
        walk('elf', 0.95, [[29, DOOR, F], [32, 780, F], [33, 780, F, 'dance']], { at: 29, hold: true }),
        ...[0, 1, 2, 3, 4, 5].map((i) => {
          const t = 11 + i * 2.6;
          return walk('present', 0.72, [[t, -60, G.aB], [t + 1.2, 80, G.aB], [t + 2.4, 220, G.aB], [t + 3.6, 360, G.aB], [t + 4.8, 500, G.aB], [t + 5.6, 580, G.aB]], { at: t, until: t + 6, hold: true, sound: false });
        }),
        say(1.2, 9.5, 'とびらの むこうは おもちゃ工場', '#3df2ff'),
        say(31, 38.5, 'みんなにも てつだって もらおう'),
      ], [
        se(0.8, 'stone', cC, 0.8), se(10, 'stone', cD, 0.8),
        ...[0, 1, 2, 3, 4, 5].map((i) => se(16.8 + i * 2.6, 'pop', 580, 0.5)),
      ]),

      // 仲間が 2 階の壁を歩いて集まり、ツリーが塔の高さまで育つ
      S('第3幕 なかまが集まる', 'xmasforest', 'jingle', [
        pines(),
        snow(),
        tree(0, { at: 13, fx: 'grow', fxDur: 5 }),
        walk('reindeer', 0.9, [[0.5, 2000, F], [7, 1340, F]], { at: 0.5, fx: 'cut' }),
        walk('snowman', 0.85, [[2, 2000, F], [8.5, 1480, F]], { at: 2, fx: 'cut' }),
        walk('gingerbread', 0.95, [[4, 2000, F], [9.5, 1620, F]], { at: 4, fx: 'cut' }),
        walk('penguin', 0.95, [[5.5, 2000, F], [11, 1760, F]], { at: 5.5, fx: 'cut' }),
        star(0, [[0, 700, F]]),
        walk('elf', 0.95, [[0, 780, F], [11, 780, F], [27, 780, F, 'dance']], { hold: true }),
        walk('fairy', 0.9, [[10, 1500, 800], [12.5, TREE.x, 980], [18, TREE.x, 420], [20, 760, 520]], { at: 10 }),
        say(1, 10, 'ゆきだるまも トナカイも'),
        say(12, 25, '大きな ツリーに なあれ！', '#3dff6e'),
      ], [
        se(13, 'magic', TREE.x), ...[13.5, 14.5, 15.5, 16.5, 17.5].map((t, i) => burst(t, TREE.x, 980 - i * 130, 14, 'spark')), burst(18, TREE.x, HOME.y, 30, 'spark'), se(18, 'chime', TREE.x),
      ]),

      // ソリが星を乗せ、塔を登っててっぺんへ。明かりが順に戻る
      S('第4幕 星をてっぺんへ', 'xmasforest', 'tannenbaum', [
        pines({ until: 24, fx: 'cut' }),
        town({ at: 24, fx: 'spread', fxDur: 4 }),
        snow(),
        tree(0, { until: 22.5, fx: 'cut' }),
        tree(1, { at: 22.5, fx: 'cut' }),
        ch('reindeer', 1340, F, 0.9),
        ch('snowman', 1500, F, 0.85),
        ch('gingerbread', 1640, F, 0.95),
        ch('penguin', 1780, F, 0.95),
        star(0, [[0, 700, F], [8.6, 700, F], [9.6, 790, 850], [12, 790, 850], [15, 1080, 760], [18, 800, 600], [21, 990, 440], [22.5, HOME.x, HOME.y]], { until: 22.5, fx: 'cut' }),
        walk('sleigh', 0.55, [[2, 1550, 480], [5, 1000, 520], [8, 800, 900], [12, 800, 900], [15, 1090, 810], [18, 810, 650], [21, 1000, 490], [23.5, 1000, 490, 'hohoho'], [27, 420, 420]], { at: 2, until: 27, fx: 'cut', hold: true }),
        walk('elf', 0.95, [[0, 780, F], [24, 780, F, 'dance'], [35, 780, F]], { hold: true }),
        say(1, 8, 'サンタさん おねがい！'),
        say(10, 21, 'もっと 高く もっと 高く'),
        say(23, 34, 'あかりが もどった！', '#ffd84a'),
      ], [
        se(2.2, 'jingle', 1200), se(9, 'sparkle', 760), se(12.2, 'jingle', 800),
        se(22.5, 'magic', HOME.x), burst(22.5, HOME.x, HOME.y - 50, 60, 'gold'), burst(22.7, HOME.x, HOME.y - 50, 50), se(24, 'chime', cD), se(25.5, 'bell', cD, 0.7),
      ]),

      // リボンが塔の角をまたいで巻き付き、建物そのものが贈り物になる
      S('第5幕 建物がプレゼントになる', 'black', 'wish', [
        seams('#3df2ff', { at: 0.5, until: 40, fx: 'spread', fxDur: 2 }),
        town(),
        snow(),
        pr('illu_ribbon', G.corner, 540, 1, { color: '#ff4646', width: 68, shade: 0.7 }, { at: 4, until: 39.5, fx: 'spread', fxDur: 2.5 }),
        homeStar(),
        pr('giftpile', 1330, F, 0.6, null, { at: 6 }),
        pr('illu_cube', 985, 900, 0.55, { color: '#3dff6e', ribbon: '#ff4646', wall: '#a89070', period: 14 }, { at: 10, until: 38, fx: 'pop' }),
        ch('elf', 800, F, 0.95, { at: 7 }),
        ch('present', 1450, F, 0.85, { at: 8 }),
        ch('gingerbread', 1560, F, 0.95, { at: 9 }),
        ch('snowman', 1680, F, 0.85, { at: 10 }),
        ch('penguin', 1800, F, 0.95, { at: 11 }),
        say(0.8, 7.5, 'たてもの まるごと プレゼント！', '#ffd84a'),
        pr('banner', cA, G.aB - 4, 0.58, { text: 'MERRY CHRISTMAS', color: '#ffd84a' }, { at: 9 }),
      ], [
        se(4, 'whoosh', G.corner), se(6, 'pop', G.corner), burst(6.3, G.corner, 520, 50), se(9, 'chime', cA),
        ...[14, 20, 26, 32].map((t, i) => burst(t, i % 2 ? 1560 : 1080, i % 2 ? 900 : 480, 40)),
        burst(37.2, G.corner, 520, 70), burst(37.3, cD, 900, 50),
      ]),

      // みんなが帰り、てっぺんの星と街の明かりだけが残る（第1幕の始まりと同じ絵）
      S('第6幕 静かな聖夜', 'holynight', 'silent', [
        town(),
        snow(),
        homeStar(),
        tree(1, { until: 41, fx: 'grow', fxDur: 4 }),
        ...[80, 200, 320, 440, 560].map((x, i) => pr('candle', x, G.aB - 4, 0.65, null, { at: 12 + i * 1.2, until: 30 - (4 - i) * 0.6 })),
        walk('angel', 0.9, [[5, 760, 480], [9, 790, 560], [20, 770, 640], [30, 800, 540], [36, 780, 300]], { at: 5, until: 35, hold: true }),
        walk('angel', 0.75, [[14, 1500, 960], [20, 1560, 930], [28, 1480, 950], [33, 1500, 930]], { at: 14, until: 33, hold: true }),
        walk('elf', 0.95, [[0, 800, F], [30, 800, F, 'wave'], [40, 1980, F]], { until: 40, fx: 'cut', hold: true }),
        say(1.5, 11, 'きよし この夜'),
        say(32, 43.5, 'メリークリスマス おやすみなさい', '#ffd84a'),
      ], [se(6, 'choir', 780, 0.7), se(20, 'bell', cD, 0.5), se(41, 'sparkle', HOME.x, 0.7)]),
    ];
  };

  // 会場の配置をプロジェクトに入れる。前からあるシーンは消さずに、ショーでは飛ばす設定にする
  HW.applyVenue = function (p) {
    const LW = Math.round((HW.LOGICAL_H * p.settings.width) / p.settings.height);
    p.layout = HW.venueLayout(LW);
    const mine = HW.venueScenes(LW, p.settings);
    p.scenes.forEach((s) => (s.enabled = false));
    p.scenes = mine.concat(p.scenes);
    return p;
  };
})();
