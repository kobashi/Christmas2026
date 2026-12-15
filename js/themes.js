// 背景テーマ（クリスマス版・低輝度プロジェクター向け）
//  build : 静的レイヤー（オフスクリーンにキャッシュ）
//  init  : アニメーション用の状態生成
//  draw  : 毎フレームの動的レイヤー
//  tick  : 環境音などのイベント
//
//  投影の考え方:
//   - 空は既定で真っ黒。暗い紺でもプロジェクターでは「薄く光る長方形」になり、
//     投影範囲の枠が見えてしまう。設定「空の明るさ」で必要なときだけ色を足す。
//   - 低い透明度の霧・照り返しは低輝度では見えず黒を浮かせるだけなので使わない。
//   - 星や雪は数を絞り、1 粒を大きく明るくする。
(function () {
  const HW = window.HW;
  const C = HW.C;
  const { rand, hash } = HW.util;

  // 黒で塗りつぶし、設定「空の明るさ」(sky) の分だけグラデーションを重ねる
  function grad(ctx, W, H, stops, sky) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (!sky) return;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    ctx.save();
    ctx.globalAlpha = Math.min(1, sky);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function makeStars(W, H, n, maxY) {
    return Array.from({ length: n }, (_, i) => ({
      x: hash(i * 3.1) * W,
      y: hash(i * 7.7) * H * maxY,
      r: 1.6 + hash(i * 1.3) * 2.4,
      p: hash(i * 9.9) * 10,
      big: hash(i * 4.2) > 0.88,
    }));
  }

  // 星：小さく暗い星は省き、明滅も「消える」まで落とさない（低輝度で見失わないように）
  function drawStars(ctx, stars, t) {
    ctx.fillStyle = C.white;
    for (const s of stars) {
      const a = 0.55 + 0.45 * Math.abs(Math.sin(t * 1.2 + s.p));
      ctx.globalAlpha = a;
      if (s.big) {
        // 十字にきらめく大きめの星
        const r = s.r * 2.6 * (0.7 + 0.3 * a);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - r);
        ctx.lineTo(s.x + r * 0.22, s.y - r * 0.22);
        ctx.lineTo(s.x + r, s.y);
        ctx.lineTo(s.x + r * 0.22, s.y + r * 0.22);
        ctx.lineTo(s.x, s.y + r);
        ctx.lineTo(s.x - r * 0.22, s.y + r * 0.22);
        ctx.lineTo(s.x - r, s.y);
        ctx.lineTo(s.x - r * 0.22, s.y - r * 0.22);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // 降る雪（奥・手前の 2 層）。位置は時間から決まるので状態を持たない
  function makeSnow(W, H, n, big) {
    return Array.from({ length: n }, (_, i) => ({
      x: hash(i * 2.7 + 1) * W,
      y: hash(i * 5.3 + 2) * H,
      r: big ? 5 + hash(i * 1.1) * 5 : 2.6 + hash(i * 1.1) * 2.2,
      v: big ? 70 + hash(i * 3.9) * 60 : 35 + hash(i * 3.9) * 35,
      p: hash(i * 8.8) * 10,
      flake: big && hash(i * 4.4) > 0.55,
    }));
  }
  function drawSnow(ctx, W, H, t, flakes, alpha = 1) {
    ctx.save();
    ctx.fillStyle = C.white;
    ctx.strokeStyle = C.white;
    ctx.lineWidth = HW.lw(2);
    ctx.lineCap = 'round';
    for (const f of flakes) {
      const y = ((f.y + t * f.v) % (H + 40)) - 20;
      const x = ((((f.x + Math.sin(t * 0.6 + f.p) * 40 + t * 8) % (W + 40)) + W + 40) % (W + 40)) - 20;
      ctx.globalAlpha = alpha * (0.75 + 0.25 * Math.sin(f.p));
      if (f.flake && HW.drawSnowflake) {
        HW.drawSnowflake(ctx, x, y, f.r * 2.2, t * 0.8 + f.p);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  // 流れ星（太く、長めに）
  function shooting(ctx, W, H, st) {
    if (!st.shoot && Math.random() < 0.004) st.shoot = { t: 0, x: rand(W * 0.2, W), y: rand(20, H * 0.3) };
    const s = st.shoot;
    if (!s) return;
    s.t += 1 / 60;
    const x = s.x - s.t * 900;
    const y = s.y + s.t * 380;
    const g = ctx.createLinearGradient(x, y, x + 260, y - 110);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = HW.lw(4);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 260, y - 110);
    ctx.stroke();
    ctx.fillStyle = C.white;
    ctx.beginPath();
    ctx.arc(x, y, HW.lw(3.5), 0, Math.PI * 2);
    ctx.fill();
    if (s.t > 1.1) st.shoot = null;
  }

  // 背景オブジェクトの初期配置（W=論理幅, H=1080）
  //  [type, x, y(足元), scale, params, sx]
  const bgItem = (type, x, y, scale, params, sx) => ({ type, x, y, scale, params, sx });

  const T = {};

  T.snowtown = {
    label: '雪の降る夜の街',
    build(ctx, W, H, sky) {
      grad(ctx, W, H, [
        [0, '#000000'],
        [0.55, '#0c1a4a'],
        [1, '#2a3a7a'],
      ], sky);
    },
    preset: (W, H) => [
      bgItem('moon', W * 0.82, H * 0.2 + 129, 0.8, { color: '#fff3c4' }),
      bgItem('town', W / 2, H * 0.86, 0.9, { fill: '#000000', rim: '#9cc4ff', light: '#ffc861' }, W / 1920),
      bgItem('hills', W / 2, H, 0.55, { fill: '#000000', rim: '#ffffff', wave: 18, shape: 1.3 }, W / 1920),
    ],
    init(st, W, H) {
      st.stars = makeStars(W, H, 70, 0.5);
      st.back = makeSnow(W, H, 70, false);
      st.front = makeSnow(W, H, 32, true);
    },
    draw(ctx, W, H, t, st) {
      drawStars(ctx, st.stars, t);
      drawSnow(ctx, W, H, t, st.back, 0.75);
    },
    drawFront(ctx, W, H, t, st) {
      drawSnow(ctx, W, H, t, st.front);
    },
    tick(st, w, dt) {
      if (Math.random() < dt * 0.04) w.sfx(null, 'bell', { gain: 0.35, pan: rand(-0.8, 0.8) });
    },
  };

  T.xmasforest = {
    label: 'もみの木の森',
    build(ctx, W, H, sky) {
      grad(ctx, W, H, [
        [0, '#000000'],
        [0.6, '#06243a'],
        [1, '#0e4a5a'],
      ], sky);
    },
    preset: (W, H) => [
      bgItem('pines', W / 2, H * 0.8, 0.8, { fill: '#000000', rim: '#2bd96a', count: 9, lights: 0 }, W / 1920),
      bgItem('hills', W / 2, H, 0.6, { fill: '#000000', rim: '#ffffff', wave: 30, shape: 2.2 }, W / 1920),
      bgItem('pines', W / 2, H * 0.98, 1.15, { fill: '#000000', rim: '#7dffa8', count: 5, lights: 1 }, W / 1920),
    ],
    init(st, W, H) {
      st.stars = makeStars(W, H, 70, 0.45);
      st.back = makeSnow(W, H, 60, false);
      st.front = makeSnow(W, H, 26, true);
      st.shoot = null;
    },
    draw(ctx, W, H, t, st) {
      drawStars(ctx, st.stars, t);
      shooting(ctx, W, H, st);
      drawSnow(ctx, W, H, t, st.back, 0.7);
    },
    drawFront(ctx, W, H, t, st) {
      drawSnow(ctx, W, H, t, st.front);
    },
    tick(st, w, dt) {
      if (Math.random() < dt * 0.03) w.sfx(null, 'jingle', { gain: 0.25, pan: rand(-1, 1) });
    },
  };

  T.cozy = {
    label: '暖炉の部屋',
    build(ctx, W, H, sky) {
      grad(ctx, W, H, [
        [0, '#1a0806'],
        [0.7, '#3a140c'],
        [1, '#4a1c10'],
      ], sky);
    },
    preset: (W, H) => [
      bgItem('window', W * 0.16, H * 0.82, 1, { fill: '#000000', rim: '#ffc27a' }),
      bgItem('window', W * 0.84, H * 0.82, 1, { fill: '#000000', rim: '#ffc27a' }),
      bgItem('hills', W / 2, H, 0.6, { fill: '#000000', rim: '#ffb060', wave: 0, shape: 1 }, W / 1920),
      bgItem('fireplace', W * 0.5, H * 0.82, 1, { fill: '#000000', rim: '#ffc27a' }),
    ],
    init() {},
    draw() {},
    tick() {},
  };

  T.aurora = {
    label: '雪原とオーロラ',
    build(ctx, W, H, sky) {
      grad(ctx, W, H, [
        [0, '#000000'],
        [0.6, '#03142a'],
        [1, '#0a2a44'],
      ], sky);
    },
    preset: (W, H) => [
      bgItem('pines', W / 2, H * 0.86, 0.5, { fill: '#000000', rim: '#3df2ff', count: 12, lights: 0 }, W / 1920),
      bgItem('hills', W / 2, H, 0.7, { fill: '#000000', rim: '#c8f8ff', wave: 45, shape: 0.6 }, W / 1920),
    ],
    init(st, W, H) {
      st.stars = makeStars(W, H, 90, 0.7);
      st.back = makeSnow(W, H, 30, false);
    },
    draw(ctx, W, H, t, st) {
      drawStars(ctx, st.stars, t);
      // オーロラ：輪郭のはっきりした光の帯。淡いグラデーションだけだと低輝度では見えないので、
      //  上端に光るラインを引き、縦のすじ（カーテンのひだ）を入れる
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bands = [
        [[61, 255, 160], H * 0.2, 0, 120],
        [[61, 220, 255], H * 0.3, 2.1, 95],
        [[220, 110, 255], H * 0.13, 4.3, 70],
      ];
      for (const [rgb, y0, ph, hgt] of bands) {
        const col = (a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
        const yAt = (x) => y0 + Math.sin(x / 260 + t * 0.3 + ph) * 60 + Math.sin(x / 90 - t * 0.5 + ph) * 16;
        const hAt = (x) => hgt * (0.7 + 0.3 * Math.sin(x / 140 + t * 0.7 + ph));
        // 帯（上が明るく下へ消える）
        ctx.beginPath();
        for (let x = 0; x <= W; x += 24) ctx.lineTo(x, yAt(x));
        for (let x = W; x >= 0; x -= 24) ctx.lineTo(x, yAt(x) + hAt(x));
        ctx.closePath();
        const g = ctx.createLinearGradient(0, y0 - 70, 0, y0 + hgt + 70);
        g.addColorStop(0, col(0.3));
        g.addColorStop(1, col(0));
        ctx.fillStyle = g;
        ctx.fill();
        // 縦のすじ
        ctx.lineWidth = HW.lw(3);
        for (let x = 0; x < W; x += 34) {
          const a = 0.55 * Math.max(0, Math.sin(x / 70 - t * 1.2 + ph));
          if (a < 0.05) continue;
          const y = yAt(x);
          const lg = ctx.createLinearGradient(0, y, 0, y + hAt(x));
          lg.addColorStop(0, col(a));
          lg.addColorStop(1, col(0));
          ctx.strokeStyle = lg;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + hAt(x));
          ctx.stroke();
        }
        // 上端の光るライン
        ctx.beginPath();
        for (let x = 0; x <= W; x += 24) ctx.lineTo(x, yAt(x));
        ctx.strokeStyle = col(0.9);
        ctx.lineWidth = HW.lw(3);
        HW.glow(ctx, col(1), 18);
        ctx.stroke();
        HW.noGlow(ctx);
      }
      ctx.restore();
      drawSnow(ctx, W, H, t, st.back, 0.7);
    },
    tick(st, w, dt) {
      if (Math.random() < dt * 0.03) w.sfx(null, 'chime', { gain: 0.2, pan: rand(-1, 1) });
    },
  };

  T.holynight = {
    label: '星降る聖夜',
    build(ctx, W, H, sky) {
      grad(ctx, W, H, [
        [0, '#000000'],
        [0.65, '#0a0a3a'],
        [1, '#1a1a5a'],
      ], sky);
    },
    preset: (W, H) => [
      bgItem('bigstar', W * 0.5, H * 0.32 + 130, 1, { color: '#fff3b0' }),
      bgItem('town', W / 2, H * 0.9, 0.7, { fill: '#000000', rim: '#a8a8ff', light: '#ffe08a' }, W / 1920),
      bgItem('hills', W / 2, H, 0.45, { fill: '#000000', rim: '#ffffff', wave: 25, shape: 3.3 }, W / 1920),
    ],
    init(st, W, H) {
      st.stars = makeStars(W, H, 130, 0.8);
      st.shoot = null;
    },
    draw(ctx, W, H, t, st) {
      drawStars(ctx, st.stars, t);
      shooting(ctx, W, H, st);
    },
    tick(st, w, dt) {
      if (Math.random() < dt * 0.05) w.sfx(null, 'bell', { gain: 0.3, pan: rand(-0.6, 0.6) });
    },
  };

  T.black = {
    label: '黒（実物投影用）',
    build(ctx, W, H) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    },
    preset: () => [],
    init() {},
    draw() {},
    tick() {},
  };

  T.starry = {
    label: '星空のみ',
    build(ctx, W, H) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    },
    preset: () => [],
    init(st, W, H) {
      st.stars = makeStars(W, H, 120, 1);
    },
    draw(ctx, W, H, t, st) {
      drawStars(ctx, st.stars, t);
    },
    tick() {},
  };

  HW.themes = T;

  // テーマの背景オブジェクトを、シーンのアイテム形式で返す
  HW.themePreset = function (theme, W) {
    const th = T[theme];
    if (!th || !th.preset) return [];
    return th.preset(W, HW.LOGICAL_H).map((b) => {
      const it = { id: HW.util.uid(), kind: 'prop', type: b.type, x: Math.round(b.x), y: Math.round(b.y), scale: b.scale, flip: false, sound: true };
      if (b.params) it.params = Object.assign({}, b.params);
      // 横に伸ばす背景（地面など）は、サイズ倍率に関係なく横幅が b.sx×画面幅 になるよう補正
      const def = HW.props[b.type];
      if (def && def.stretch) it.sx = Math.round(((b.sx || 1) / b.scale) * 1000) / 1000;
      return it;
    });
  };
})();
