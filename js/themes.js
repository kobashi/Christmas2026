// 背景テーマ（クリスマス版）
//  build : 静的レイヤー（オフスクリーンにキャッシュ）
//  init  : アニメーション用の状態生成
//  draw  : 毎フレームの動的レイヤー
//  tick  : 環境音などのイベント
(function () {
  const HW = window.HW;
  const C = HW.C;
  const { rand, hash } = HW.util;

  function grad(ctx, W, H, stops) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function makeStars(W, H, n, maxY) {
    return Array.from({ length: n }, (_, i) => ({
      x: hash(i * 3.1) * W,
      y: hash(i * 7.7) * H * maxY,
      r: 0.8 + hash(i * 1.3) * 2.2,
      p: hash(i * 9.9) * 10,
    }));
  }

  function drawStars(ctx, stars, t) {
    ctx.fillStyle = C.white;
    for (const s of stars) {
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.2 + s.p));
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function fog(ctx, W, H, t, y0, color, n = 5) {
    for (let i = 0; i < n; i++) {
      const y = y0 + i * 30;
      const x = ((t * (20 + i * 8) + i * 400) % (W + 800)) - 400;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 420);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 420, y - 420, 840, 840);
    }
  }

  // 降る雪（手前・奥の 2 層）。位置は時間から決まるので状態を持たない
  function makeSnow(W, H, n, big) {
    return Array.from({ length: n }, (_, i) => ({
      x: hash(i * 2.7 + 1) * W,
      y: hash(i * 5.3 + 2) * H,
      r: big ? 3 + hash(i * 1.1) * 4 : 1.2 + hash(i * 1.1) * 2.2,
      v: big ? 70 + hash(i * 3.9) * 60 : 30 + hash(i * 3.9) * 40,
      p: hash(i * 8.8) * 10,
      flake: big && hash(i * 4.4) > 0.7,
    }));
  }
  function drawSnow(ctx, W, H, t, flakes, alpha = 1) {
    ctx.save();
    ctx.fillStyle = C.white;
    ctx.strokeStyle = C.white;
    ctx.lineWidth = 1.6;
    for (const f of flakes) {
      const y = ((f.y + t * f.v) % (H + 40)) - 20;
      const x = (((f.x + Math.sin(t * 0.6 + f.p) * 40 + t * 8) % (W + 40)) + W + 40) % (W + 40) - 20;
      ctx.globalAlpha = alpha * (0.55 + 0.45 * Math.sin(f.p));
      if (f.flake && HW.drawSnowflake) {
        HW.drawSnowflake(ctx, x, y, f.r * 2.2);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  // 流れ星
  function shooting(ctx, W, H, st, dt) {
    if (!st.shoot && Math.random() < 0.004) st.shoot = { t: 0, x: rand(W * 0.2, W), y: rand(20, H * 0.3) };
    const s = st.shoot;
    if (!s) return;
    s.t += 1 / 60;
    const x = s.x - s.t * 900;
    const y = s.y + s.t * 380;
    const g = ctx.createLinearGradient(x, y, x + 160, y - 68);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 160, y - 68);
    ctx.stroke();
    if (s.t > 1) st.shoot = null;
  }

  // 背景オブジェクトの初期配置（W=論理幅, H=1080）
  //  [type, x, y(足元), scale, params, sx]
  const bgItem = (type, x, y, scale, params, sx) => ({ type, x, y, scale, params, sx });

  const T = {};

  T.snowtown = {
    label: '雪の降る夜の街',
    build(ctx, W, H) {
      grad(ctx, W, H, [
        [0, '#020414'],
        [0.55, '#0c1a4a'],
        [1, '#2a3a7a'],
      ]);
    },
    preset: (W, H) => [
      bgItem('moon', W * 0.82, H * 0.2 + 129, 0.8, { color: '#fff6dc' }),
      bgItem('town', W / 2, H * 0.86, 0.9, { fill: '#141c34', rim: '#8fb4ff', light: '#ffc861' }, W / 1920),
      bgItem('hills', W / 2, H, 0.55, { fill: '#e6f2ff', rim: '#ffffff', wave: 18, shape: 1.3 }, W / 1920),
    ],
    init(st, W, H) {
      st.stars = makeStars(W, H, 120, 0.5);
      st.back = makeSnow(W, H, 160, false);
      st.front = makeSnow(W, H, 70, true);
    },
    draw(ctx, W, H, t, st) {
      drawStars(ctx, st.stars, t);
      drawSnow(ctx, W, H, t, st.back, 0.7);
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
    build(ctx, W, H) {
      grad(ctx, W, H, [
        [0, '#01060c'],
        [0.6, '#06243a'],
        [1, '#0e4a5a'],
      ]);
    },
    preset: (W, H) => [
      bgItem('pines', W / 2, H * 0.8, 0.8, { fill: '#04301c', rim: '#2bd96a', count: 11, lights: 0 }, W / 1920),
      bgItem('hills', W / 2, H, 0.6, { fill: '#d8ecff', rim: '#ffffff', wave: 30, shape: 2.2 }, W / 1920),
      bgItem('pines', W / 2, H * 0.98, 1.15, { fill: '#062a18', rim: '#7dffa8', count: 6, lights: 1 }, W / 1920),
    ],
    init(st, W, H) {
      st.stars = makeStars(W, H, 140, 0.45);
      st.back = makeSnow(W, H, 140, false);
      st.front = makeSnow(W, H, 50, true);
      st.shoot = null;
    },
    draw(ctx, W, H, t, st) {
      drawStars(ctx, st.stars, t);
      shooting(ctx, W, H, st);
      drawSnow(ctx, W, H, t, st.back, 0.6);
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
    build(ctx, W, H) {
      grad(ctx, W, H, [
        [0, '#1a0806'],
        [0.7, '#3a140c'],
        [1, '#4a1c10'],
      ]);
      // 壁紙のしま模様
      ctx.fillStyle = 'rgba(255,200,140,0.04)';
      for (let x = 0; x < W; x += 80) ctx.fillRect(x, 0, 36, H);
    },
    preset: (W, H) => [
      bgItem('window', W * 0.16, H * 0.82, 1, { fill: '#0a1430', rim: '#ffcf9a' }),
      bgItem('window', W * 0.84, H * 0.82, 1, { fill: '#0a1430', rim: '#ffcf9a' }),
      bgItem('hills', W / 2, H, 0.6, { fill: '#6a3a1c', rim: '#ffcf9a', wave: 0, shape: 1 }, W / 1920),
      bgItem('fireplace', W * 0.5, H * 0.82, 1, { fill: '#7a3a2a', rim: '#ffcf9a' }),
    ],
    init() {},
    draw() {},
    drawFront(ctx, W, H, t) {
      // 炎のゆらぎで部屋全体がほんのり明滅
      const f = 0.05 + 0.03 * Math.sin(t * 7) * Math.sin(t * 2.9);
      ctx.fillStyle = `rgba(255,140,40,${f})`;
      ctx.fillRect(0, 0, W, H);
    },
    tick() {},
  };

  T.aurora = {
    label: '雪原とオーロラ',
    build(ctx, W, H) {
      grad(ctx, W, H, [
        [0, '#000308'],
        [0.6, '#03142a'],
        [1, '#0a2a44'],
      ]);
    },
    preset: (W, H) => [
      bgItem('pines', W / 2, H * 0.86, 0.5, { fill: '#021a12', rim: '#3df2ff', count: 14, lights: 0 }, W / 1920),
      bgItem('hills', W / 2, H, 0.7, { fill: '#e6f4ff', rim: '#bff6ff', wave: 45, shape: 0.6 }, W / 1920),
    ],
    init(st, W, H) {
      st.stars = makeStars(W, H, 200, 0.7);
      st.back = makeSnow(W, H, 60, false);
    },
    draw(ctx, W, H, t, st) {
      drawStars(ctx, st.stars, t);
      // オーロラのカーテン
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bands = [
        ['rgba(40,255,160,', H * 0.18, 0],
        ['rgba(60,200,255,', H * 0.26, 2],
        ['rgba(200,80,255,', H * 0.12, 4],
      ];
      for (const [col, y0, ph] of bands) {
        for (let x = 0; x < W; x += 8) {
          const y = y0 + Math.sin(x / 260 + t * 0.3 + ph) * 60 + Math.sin(x / 90 - t * 0.5 + ph) * 18;
          const h = 160 + Math.sin(x / 140 + t * 0.7 + ph) * 80;
          const a = 0.2 * (0.5 + 0.5 * Math.sin(x / 200 - t * 0.4 + ph));
          const g = ctx.createLinearGradient(0, y, 0, y + h);
          g.addColorStop(0, col + '0)');
          g.addColorStop(0.3, col + a + ')');
          g.addColorStop(1, col + '0)');
          ctx.fillStyle = g;
          ctx.fillRect(x, y, 9, h);
        }
      }
      ctx.restore();
      drawSnow(ctx, W, H, t, st.back, 0.5);
    },
    tick(st, w, dt) {
      if (Math.random() < dt * 0.03) w.sfx(null, 'chime', { gain: 0.2, pan: rand(-1, 1) });
    },
  };

  T.holynight = {
    label: '星降る聖夜',
    build(ctx, W, H) {
      grad(ctx, W, H, [
        [0, '#000004'],
        [0.65, '#0a0a3a'],
        [1, '#1a1a5a'],
      ]);
    },
    preset: (W, H) => [
      bgItem('bigstar', W * 0.5, H * 0.32 + 130, 1, { color: '#fff3b0' }),
      bgItem('town', W / 2, H * 0.9, 0.7, { fill: '#0a0a24', rim: '#6a6aff', light: '#ffe08a' }, W / 1920),
      bgItem('hills', W / 2, H, 0.45, { fill: '#c8d8ff', rim: '#ffffff', wave: 25, shape: 3.3 }, W / 1920),
    ],
    init(st, W, H) {
      st.stars = makeStars(W, H, 260, 0.8);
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
      st.stars = makeStars(W, H, 220, 1);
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
