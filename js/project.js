// プロジェクトデータ（初期値・保存・読み込み）
(function () {
  const HW = window.HW;
  const { uid } = HW.util;
  const KEY = 'xm2026.project.v1';

  const ch = (type, x, y, scale = 1, extra = {}) =>
    Object.assign({ id: uid(), kind: 'char', type, x, y, scale, flip: false, speed: 1, sound: true }, extra);
  const pr = (type, x, y, scale = 1, params) =>
    Object.assign({ id: uid(), kind: 'prop', type, x, y, scale, flip: false, sound: true }, params ? { params } : {});

  HW.defaultSettings = () => ({
    width: 1920,
    height: 1080,
    volume: 0.6, // 全体の音量
    sound: true, // SE
    seVolume: 1,
    music: true, // BGM
    musicVolume: 0.7,
    musicLights: true, // 電飾の点滅を BGM の拍に合わせる
    audioDelay: 0, // 音を遅らせる量（ミリ秒）。キャプチャー〜投影で映像が遅れる分に合わせる
    ambient: false,
    outline: true,
    glow: 1,
    lineScale: 1.6, // 線の太さ倍率（投影面で細い線が消えないよう太め）
    skyLevel: 0, // 空のグラデーションの明るさ（0=真っ黒。投影範囲の枠が見えないように）
    fade: 1.2,
    fullscreen: true,
    hideCursor: true,
    guidesInShow: false,
    // 複数台のプロジェクターで分けて投影するときのガイド（MadMapper で切り出す範囲の目安）
    projectors: { count: 3, dir: 'h', overlap: 0.12, show: true },
    // 面ごとの明るさ補正（投写角・距離の違いによる明るさの差を合わせる）
    //  lc/lo = 左の面の 角側 / 外側、rc/ro = 右の面の 角側 / 外側。1 = そのまま
    faces: { lc: 1, lo: 1, rc: 1, ro: 1 },
    testPattern: false, // 明るさ確認パターンを表示（現場での調整用）
    // 建物の参考写真（編集画面にだけ重ねる下絵。4 隅を指定して正面に補正）
    ref: { src: '', show: true, opacity: 0.5, corners: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  });

  HW.PROJECT_VERSION = 5;

  // 3D 錯視のサンプルシーン（建物の角＝x 860 付近を想定。角の位置は「建物合わせ」で変更）
  const illu = (type, x, y, scale = 1, params, sx) =>
    Object.assign({ id: uid(), kind: 'prop', type, x, y, scale, flip: false, sound: true }, params ? { params } : {}, sx ? { sx } : {});
  HW.illusionScenes = () => [
    {
      id: uid(),
      name: '3D: プレゼントになる建物',
      theme: 'black',
      duration: 30,
      enabled: true,
      items: [
        illu('illu_edges', 960, 1040, 1, { color: '#3df2ff', cols: 4, rows: 2, speed: 1 }, 3.2),
        illu('illu_ribbon', 860, 420, 1, { color: '#ff4646', width: 90, shade: 0.7 }),
        illu('illu_cube', 1300, 900, 1, { color: '#3dff6e', ribbon: '#ff4646', wall: '#a89070', period: 10 }),
        { id: uid(), kind: 'char', type: 'elf', x: 300, y: 1040, scale: 1, flip: false, speed: 1, sound: true },
        { id: uid(), kind: 'char', type: 'present', x: 1700, y: 1040, scale: 0.9, flip: true, speed: 1, sound: true },
      ],
    },
    {
      id: uid(),
      name: '3D: 飛び出す壁',
      theme: 'black',
      duration: 30,
      enabled: true,
      items: [
        illu('illu_panels', 440, 900, 1, { wall: '#a89070', rim: '#fff0d0', cols: 4, rows: 3, depth: 70, motion: 3 }, 1.2),
        illu('illu_hole', 1130, 860, 1, { wall: '#a89070', rim: '#ffd84a', depth: 130, period: 12 }),
        illu('illu_cube', 1500, 600, 0.9, { color: '#ff4646', ribbon: '#ffd84a', wall: '#a89070', period: 9 }),
        { id: uid(), kind: 'char', type: 'fairy', x: 900, y: 260, scale: 1, flip: false, speed: 1, sound: true },
      ],
    },
  ];

  HW.defaultProject = function () {
    const p = {
      version: 1,
      settings: HW.defaultSettings(),
      // 移動領域・障害物はマッピング（現実の投影面）に紐づくため全シーン共通
      layout: {
        zones: [
          { id: uid(), name: '床', kind: 'any', travel: true, x: 40, y: 560, w: 1140, h: 480 },
          { id: uid(), name: '右の台', kind: 'any', travel: true, x: 1320, y: 470, w: 560, h: 570 },
          { id: uid(), name: '空', kind: 'air', travel: true, x: 40, y: 40, w: 1840, h: 520 },
        ],
        obstacles: [{ id: uid(), name: '箱', x: 560, y: 900, w: 200, h: 140 }],
        masks: [],
        // 3D 錯視の視点（建物の角の位置・見る人の向き・距離・目の高さ）
        view: HW.defaultView(),
      },
      scenes: [
        {
          id: uid(),
          name: 'オープニング',
          theme: 'snowtown',
          duration: 30,
          enabled: true,
          items: [
            pr('lamppost', 200, 1040, 1),
            pr('giftpile', 660, 1040, 0.8),
            pr('xmastree', 1640, 1040, 1.1),
            pr('banner', 960, 330, 1, { text: 'MERRY CHRISTMAS', color: '#ffd84a' }),
            ch('sleigh', 520, 260, 0.9),
            ch('bird', 1300, 300, 1),
            ch('snowman', 360, 1040, 1),
            ch('gingerbread', 940, 1040, 1),
            ch('present', 1420, 1040, 1),
          ],
        },
        {
          id: uid(),
          name: 'もみの木の森',
          theme: 'xmasforest',
          duration: 30,
          enabled: true,
          items: [
            pr('candycane', 240, 1040, 1),
            pr('candycane', 1780, 1040, 0.8),
            ch('fairy', 600, 300, 1),
            ch('fairy', 1400, 250, 0.8),
            ch('reindeer', 420, 1040, 1),
            ch('reindeer', 1560, 1040, 0.85, { flip: true }),
            ch('elf', 900, 1040, 1),
            ch('present', 1080, 1040, 0.8),
          ],
        },
        {
          id: uid(),
          name: '暖炉の部屋',
          theme: 'cozy',
          duration: 30,
          enabled: true,
          items: [
            pr('wreath', 960, 440, 0.9),
            pr('stocking', 840, 650, 0.8),
            pr('stocking', 960, 650, 0.8, { color: '#3dff6e' }),
            pr('stocking', 1080, 650, 0.8, { color: '#4aa8ff' }),
            pr('xmastree', 1680, 1040, 1, { fill: '#19b04a', rim: '#b4ffc8', mode: 1 }),
            pr('giftpile', 1420, 1040, 0.7),
            ch('angel', 1100, 320, 1),
            ch('elf', 300, 1040, 1),
            ch('gingerbread', 620, 1040, 0.9, { flip: true }),
            ch('present', 1520, 1040, 0.9),
          ],
        },
        {
          id: uid(),
          name: '雪原とオーロラ',
          theme: 'aurora',
          duration: 30,
          enabled: true,
          items: [
            ch('fairy', 400, 260, 1),
            ch('bird', 1200, 400, 1),
            ch('snowman', 820, 1040, 1.1),
            ch('penguin', 300, 1040, 1),
            ch('penguin', 480, 1040, 0.8, { flip: true }),
            ch('penguin', 1560, 1040, 1),
          ],
        },
        {
          id: uid(),
          name: '星降る聖夜',
          theme: 'holynight',
          duration: 30,
          enabled: true,
          items: [
            pr('candle', 200, 1040, 1),
            pr('candle', 260, 1040, 0.8),
            pr('candle', 1720, 1040, 1),
            ch('sleigh', 960, 200, 0.75),
            ch('angel', 500, 320, 1),
            ch('angel', 1440, 300, 0.9, { flip: true }),
            ch('bird', 300, 700, 0.9),
            ch('reindeer', 1100, 1040, 1),
            ch('elf', 700, 1040, 0.9),
          ],
        },
      ],
    };
    p.scenes = p.scenes.concat(HW.illusionScenes());
    // 背景（月・地面・木・建物など）はテーマのプリセットから配置可能なオブジェクトとして入れる
    HW.normalizeProject(p);
    // 曲が途中で切れないよう、再生時間を曲の長さに合わせる
    p.scenes.forEach((s) => (s.duration = HW.songDuration(s, p.settings)));
    return p;
  };
  // 曲がちょうど終わる再生時間（秒）。BGM がないシーンは今のまま
  HW.songDuration = (s, st) => (HW.music.songs[s.music] ? Math.ceil(HW.music.length(s.music) + st.fade) : s.duration);

  // 欠けたフィールドを補完（古いデータや手書き JSON 対策）
  HW.normalizeProject = function (p) {
    if (!p || !Array.isArray(p.scenes)) throw new Error('scenes がありません');
    const ds = HW.defaultSettings();
    p.settings = Object.assign(ds, p.settings || {});
    p.settings.projectors = Object.assign(HW.defaultSettings().projectors, p.settings.projectors || {});
    p.settings.ref = Object.assign(HW.defaultSettings().ref, p.settings.ref || {});
    p.settings.faces = Object.assign(HW.defaultSettings().faces, p.settings.faces || {});
    // v1 → v2: テーマに焼き込まれていた背景をオブジェクトとして各シーンの最背面に追加
    if (!p.version || p.version < 2) {
      const LW = Math.round((HW.LOGICAL_H * p.settings.width) / p.settings.height);
      p.scenes.forEach((s) => (s.items = HW.themePreset(s.theme, LW).concat(s.items || [])));
      p.version = 2;
    }
    // v2 → v3: 低輝度プロジェクター向けの配色に変更。
    //  背景オブジェクトはテーマの新しい初期配置に入れ替え、小物は旧既定色のままのものだけ新しい色にする
    if (p.version < 3) {
      const LW = Math.round((HW.LOGICAL_H * p.settings.width) / p.settings.height);
      const OLD = {
        xmastree: { fill: ['#0b7a32', '#19b04a'], rim: ['#7dffa8', '#b4ffc8'] },
        stocking: { color: ['#2a6bff', '#4aa8ff', '#19e05a', '#3dff6e', '#ff2238', '#ff4646'] },
        ornament: { color: ['#ff2238', '#ff4646'] },
        banner: { color: ['#ffd23f', '#ffd84a'] },
      };
      p.scenes.forEach((s) => {
        const items = s.items || [];
        const isBgItem = (it) => HW.props[it.type] && HW.props[it.type].bg;
        if (items.some(isBgItem)) s.items = HW.themePreset(s.theme, LW).concat(items.filter((it) => !isBgItem(it)));
        s.items.forEach((it) => {
          const m = OLD[it.type];
          if (!m || !it.params) return;
          for (const k in m) {
            const pairs = m[k];
            for (let i = 0; i < pairs.length; i += 2) if (it.params[k] === pairs[i]) it.params[k] = pairs[i + 1];
          }
        });
      });
      p.version = 3;
    }
    // v3 → v4: 3D 錯視のサンプルシーンを追加（マスク・視点などの設定は下の補完で入る）
    if (p.version < 4) {
      const hasIllu = p.scenes.some((s) => (s.items || []).some((it) => HW.props[it.type] && HW.props[it.type].illusion));
      if (!hasIllu) p.scenes = p.scenes.concat(HW.illusionScenes());
      p.version = 4;
    }
    // v4 → v5: BGM を追加。未設定のシーンには内容に合う曲を入れる（再生時間は変えない）
    if (p.version < 5) {
      p.scenes.forEach((s) => s.music === undefined && (s.music = HW.music.defaultFor(s)));
      p.version = HW.PROJECT_VERSION;
    }
    p.layout = p.layout || {};
    p.layout.zones = (p.layout.zones || []).map((z) => Object.assign({ id: uid(), name: '領域', kind: 'any', travel: true }, z));
    p.layout.obstacles = (p.layout.obstacles || []).map((o) => Object.assign({ id: uid(), name: '障害物' }, o));
    p.layout.view = Object.assign(HW.defaultView(), p.layout.view || {});
    p.layout.masks = (p.layout.masks || []).map((m) => Object.assign({ id: uid(), name: 'マスク', solid: false, enabled: true }, m));
    p.scenes.forEach((s) => {
      s.id = s.id || uid();
      s.items = (s.items || []).map((it) =>
        Object.assign({ id: uid(), scale: 1, flip: false, speed: 1, sound: true }, it, {
          kind: HW.characters[it.type] ? 'char' : 'prop',
        })
      );
      if (s.duration === undefined) s.duration = 30;
      if (s.enabled === undefined) s.enabled = true;
      if (!s.theme) s.theme = 'black';
      if (s.music === undefined) s.music = '';
    });
    if (!p.scenes.length) p.scenes.push({ id: uid(), name: 'シーン1', theme: 'black', duration: 30, enabled: true, items: [] });
    return p;
  };

  HW.store = {
    load() {
      try {
        const s = localStorage.getItem(KEY);
        if (s) return HW.normalizeProject(JSON.parse(s));
      } catch (e) {
        console.warn('保存データの読み込みに失敗', e);
      }
      return HW.defaultProject();
    },
    save(p) {
      try {
        localStorage.setItem(KEY, JSON.stringify(p));
      } catch (e) {
        console.warn('保存に失敗', e);
      }
    },
  };
})();
