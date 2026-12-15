// 動くキャラクター定義（FSM + 手続き描画）— クリスマス版・低輝度プロジェクター向け
//  投影の考え方: 暗い塗り（茶・紺）は投影すると消えるので、体は明度の高い色で塗るか、
//  黒で抜いて太く明るい輪郭で形を見せる。目などの小さな部品は大きめに描く。
//  各キャラは原点=足元中央、右向き(facing=1)で描画する
(function () {
  const HW = window.HW;
  const C = HW.C;
  const { rand, randi, pick, clamp, smooth, chance } = HW.util;

  // ---------- 共通ヘルパー ----------
  function wpick(weights) {
    let sum = 0;
    for (const k in weights) sum += Math.max(0, weights[k]);
    let r = Math.random() * sum;
    for (const k in weights) {
      r -= Math.max(0, weights[k]);
      if (r <= 0) return k;
    }
    return Object.keys(weights)[0];
  }

  function otherZone(e, w) {
    const ph = w.physics;
    const cur = ph.zoneAt(e);
    const zs = ph.zones.filter(
      (z) => (z.kind === 'any' || z.kind === e.cat) && z.travel !== false && z !== cur && z.w > e.w + 8 && z.h > e.h + 8
    );
    return zs.length ? pick(zs) : null;
  }

  function hasOtherZone(e, w) {
    return otherZone(e, w) ? 1 : 0;
  }

  function canJump(e, w, height) {
    const ph = w.physics;
    return ph.isFree(e, e.x, e.y - height) && ph.isFree(e, e.x + e.facing * (e.w * 0.5 + 12), e.y - height);
  }

  function steer(e, tx, ty, speed, accel, dt) {
    const dx = tx - e.x;
    const dy = ty - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const s = Math.min(speed, d * 2);
    e.vx += clamp((dx / d) * s - e.vx, -accel * dt, accel * dt);
    e.vy += clamp((dy / d) * s - e.vy, -accel * dt, accel * dt);
    return d;
  }

  function spotIn(e, w) {
    const z = w.physics.zoneAt(e) || w.physics.nearestZone(e);
    return w.physics.findFreeSpot(e, z) || { x: e.x, y: e.y };
  }

  // ---------- 共通ステート ----------
  const S = {
    // その場で振り向く
    turn(next, dur = 0.4) {
      return {
        enter(e) {
          e.facing *= -1;
          e.turnFrom = e.vx;
        },
        update(e, w, dt) {
          e.vx = e.gravity ? e.vx * Math.pow(0.001, dt) : e.vx * Math.pow(0.02, dt);
          if (!e.gravity) e.vy *= Math.pow(0.05, dt);
          if (e.stateT > dur) e.fsm.set(next);
        },
      };
    },
    // 地上キャラ：別領域へ放物線ジャンプ
    leap(next) {
      return {
        enter(e, w) {
          const z = otherZone(e, w);
          const tgt = z && w.physics.findLanding(e, z);
          if (!tgt) {
            e.leap = null;
            return;
          }
          const g = w.physics.gravity;
          const sy = e.y;
          const apex = Math.min(sy, tgt.y) - e.h * 0.5 - 120 - Math.abs(tgt.x - e.x) * 0.12;
          const vy0 = -Math.sqrt(2 * g * Math.max(10, sy - apex));
          const T = (-vy0 + Math.sqrt(vy0 * vy0 + 2 * g * (tgt.y - sy))) / g;
          e.leap = { sx: e.x, sy, tx: tgt.x, ty: tgt.y, vx: (tgt.x - e.x) / T, vy0, T, g };
          e.facing = tgt.x >= e.x ? 1 : -1;
          e.prep = 0.25; // 溜め
          w.sfx(e, 'boing');
        },
        update(e, w, dt) {
          const L = e.leap;
          if (!L) return e.fsm.set(next);
          if (e.stateT < e.prep) {
            e.vx = 0;
            e.sq = 0.3 * (e.stateT / e.prep);
            return;
          }
          e.transit = true;
          e.sq = -0.2;
          const t = e.stateT - e.prep;
          if (t >= L.T) {
            e.x = L.tx;
            e.y = L.ty;
            e.vx = e.vy = 0;
            e.transit = false;
            e.onGround = true;
            e.sq = 0.4;
            w.sfx(e, 'land');
            e.fsm.set(next);
            return;
          }
          e.x = L.sx + L.vx * t;
          e.y = L.sy + L.vy0 * t + 0.5 * L.g * t * t;
          e.vx = L.vx;
          e.vy = L.vy0 + L.g * t;
          e.rot = (e.spinOnLeap ? (t / L.T) * Math.PI * 2 : 0) * e.facing;
        },
        exit(e) {
          e.transit = false;
          e.rot = 0;
        },
      };
    },
    // 空中キャラ：別領域へ曲線移動
    travel(next) {
      return {
        enter(e, w) {
          const z = otherZone(e, w);
          const tgt = z && w.physics.findFreeSpot(e, z);
          if (!tgt) {
            e.trav = null;
            return;
          }
          const d = Math.hypot(tgt.x - e.x, tgt.y - e.y);
          e.trav = {
            sx: e.x,
            sy: e.y,
            tx: tgt.x,
            ty: tgt.y,
            cx: (e.x + tgt.x) / 2,
            cy: Math.min(e.y, tgt.y) - 120 - d * 0.2,
            T: clamp(d / 380, 1.4, 5),
          };
          e.facing = tgt.x >= e.x ? 1 : -1;
          e.transit = true;
        },
        update(e, w) {
          const T = e.trav;
          if (!T) return e.fsm.set(next);
          const u = smooth(Math.min(1, e.stateT / T.T));
          const a = (1 - u) * (1 - u);
          const b = 2 * (1 - u) * u;
          const c = u * u;
          const nx = a * T.sx + b * T.cx + c * T.tx;
          const ny = a * T.sy + b * T.cy + c * T.ty;
          e.vx = (nx - e.x) * 60;
          e.vy = (ny - e.y) * 60;
          e.x = nx;
          e.y = ny;
          if (e.stateT >= T.T) {
            e.transit = false;
            e.vx = e.vy = 0;
            e.fsm.set(next);
          }
        },
        exit(e) {
          e.transit = false;
        },
      };
    },
  };

  // 地上キャラが壁/障害物に当たった時：跳べるならジャンプ、無理なら振り向き
  function wallReact(e, w, jumpState, height) {
    if (e.hitWall && e.hitWall === e.facing && e.onGround) {
      if (jumpState && canJump(e, w, height) && chance(0.75)) e.fsm.set(jumpState);
      else e.fsm.set('turn');
      return true;
    }
    return false;
  }

  const defs = {};

  // ---------- 描画ヘルパー ----------
  // 輪郭付きの太い線（脚・腕など）
  function limb(ctx, pts, width, col, ol) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (ol && HW.renderOpts.outline) {
      ctx.strokeStyle = ol;
      ctx.lineWidth = width + HW.lw(4);
      ctx.stroke();
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function disc(ctx, x, y, r, col, ol, olw = 3) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    if (ol) HW.outline(ctx, ol, olw);
  }
  function star(ctx, x, y, r, n = 5, inner = 0.45) {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / n;
      const rr = i % 2 ? r * inner : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
  }
  // 目（白目なしの黒目＋ハイライト、瞬き付き）
  function eye(ctx, x, y, r, e, t) {
    r *= 1.3; // 投影では小さな目がつぶれるので大きめに
    const blink = (t + e.seed * 7) % 3.7 < 0.12 ? 0.15 : 1;
    ctx.fillStyle = '#10131c';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * blink, 0, 0, Math.PI * 2);
    ctx.fill();
    if (blink > 0.5) {
      ctx.fillStyle = C.white;
      ctx.beginPath();
      ctx.arc(x + r * 0.35, y - r * 0.35, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // トナカイの頭（ソリ用とキャラ用で共用）。原点=首の付け根
  function deerHead(ctx, t, noseGlow, s = 1) {
    ctx.save();
    ctx.scale(s, s);
    // 角
    ctx.strokeStyle = '#ffe2a8';
    ctx.lineWidth = HW.lw(4);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const sd of [-1, 1]) {
      const bx = 2 + sd * 6;
      ctx.moveTo(bx, -22);
      ctx.quadraticCurveTo(bx - 10, -48, bx - 4 + sd * 4, -66);
      ctx.moveTo(bx - 7, -42);
      ctx.lineTo(bx - 22, -54);
      ctx.moveTo(bx - 4, -54);
      ctx.lineTo(bx + 10, -64);
    }
    HW.glow(ctx, '#ffd9a0', 8);
    ctx.stroke();
    HW.noGlow(ctx);
    // 耳
    ctx.fillStyle = C.brown;
    ctx.beginPath();
    ctx.ellipse(-8, -22, 11, 5, -0.6, 0, Math.PI * 2);
    ctx.fill();
    HW.outline(ctx, '#ffe0a8', 2);
    // 顔
    ctx.beginPath();
    ctx.ellipse(10, -12, 24, 15, 0.25, 0, Math.PI * 2);
    ctx.fillStyle = '#d08a4a';
    ctx.fill();
    HW.outline(ctx, '#ffe0a8', 3);
    ctx.beginPath();
    ctx.ellipse(24, -6, 12, 9, 0.25, 0, Math.PI * 2);
    ctx.fillStyle = '#f0c896';
    ctx.fill();
    eye(ctx, 6, -18, 3.6, { seed: 0.3 }, t);
    // 鼻
    const g = noseGlow;
    HW.glow(ctx, C.xred, 14 + 40 * g);
    disc(ctx, 35, -3, 8 + 4 * g, g > 0.05 ? '#ff5a5a' : C.xred);
    HW.noGlow(ctx);
    ctx.restore();
  }

  // =====================================================================
  // サンタのソリ＋トナカイ（飛行）
  // =====================================================================
  defs.sleigh = {
    label: 'サンタのソリ',
    cat: 'air',
    gravity: false,
    w: 420,
    h: 170,
    box: [0.85, 0.8],
    initial: 'cruise',
    states: {
      cruise: {
        enter(e) {
          e.stateDur = rand(4, 7);
        },
        update(e, w, dt) {
          e.vx += (e.facing * 330 * e.speed - e.vx) * Math.min(1, dt * 2);
          e.vy = Math.sin(e.t * 1.8 + e.seed * 5) * 60;
          if (e.hitWall && e.hitWall === e.facing) return e.fsm.set('turn');
          if (chance(dt * 35)) w.particle(e.x - e.facing * e.w * 0.5, e.y - e.h * 0.15, 'gold');
          if (chance(dt * 0.35)) w.sfx(e, 'jingle', { gain: 0.5 });
          if (e.stateT > e.stateDur)
            e.fsm.set(wpick({ cruise: 1.2, hohoho: 1.8, loop: 1, travel: 1.4 * hasOtherZone(e, w) }));
        },
      },
      hohoho: {
        enter(e, w) {
          w.sfx(e, 'hohoho');
          e.drops = 0;
        },
        update(e, w, dt) {
          e.vx *= Math.pow(0.15, dt);
          e.vy = Math.sin(e.t * 3) * 30;
          // プレゼントの紙吹雪をまく
          if (e.stateT > 0.4 && chance(dt * 30)) w.particle(e.x - e.facing * 120 * e.scale, e.y - 80 * e.scale, 'confetti');
          if (e.stateT > 2) e.fsm.set('cruise');
        },
      },
      loop: {
        enter(e, w) {
          e.loopT = 2.2;
          w.sfx(e, 'jingle');
        },
        update(e, w, dt) {
          const th = (Math.min(e.stateT, e.loopT) / e.loopT) * Math.PI * 2;
          const v = (2 * Math.PI * 130) / e.loopT;
          e.vx = e.facing * Math.cos(th) * v;
          e.vy = -Math.sin(th) * v;
          e.rot = -th;
          if (chance(dt * 50)) w.particle(e.x, e.y - e.h * 0.4, 'gold');
          if (e.stateT > e.loopT) {
            e.rot = 0;
            e.fsm.set('cruise');
          }
        },
        exit(e) {
          e.rot = 0;
        },
      },
      turn: S.turn('cruise', 0.7),
      travel: S.travel('hohoho'),
    },
    draw(ctx, e, t) {
      const st = e.fsm.name;
      ctx.translate(0, -70);
      ctx.rotate((e.rot || 0) + clamp(e.vy / 1000, -0.2, 0.2));
      ctx.translate(0, 70);
      // トナカイ 2 頭（奥 → 手前）
      const deer = (x, y, ph, lead) => {
        ctx.save();
        ctx.translate(x, y);
        const gal = Math.sin(t * 11 + ph);
        // 脚
        for (const [lx, off] of [
          [-26, 0],
          [-16, 1.2],
          [20, 2.4],
          [30, 3.6],
        ]) {
          const a = Math.sin(t * 11 + ph + off) * 0.7;
          limb(ctx, [
            [lx, -4],
            [lx + Math.sin(a) * 16, 14],
            [lx + Math.sin(a) * 26 - 4, 30],
          ], 6, '#b06a30', '#ffe0a8');
        }
        // 胴
        ctx.beginPath();
        ctx.ellipse(0, -8, 40, 17, gal * 0.04, 0, Math.PI * 2);
        ctx.fillStyle = C.brown;
        ctx.fill();
        HW.outline(ctx, '#ffe0a8', 3);
        // 首輪の鈴
        HW.glow(ctx, C.gold, 10);
        disc(ctx, 34, -12, 4, C.gold);
        HW.noGlow(ctx);
        ctx.translate(34, -16);
        ctx.rotate(-0.25 + gal * 0.05);
        deerHead(ctx, t, lead ? 0.6 + 0.4 * Math.sin(t * 4) : 0, 0.8);
        ctx.restore();
      };
      // 手綱
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = HW.lw(2.5);
      ctx.beginPath();
      ctx.moveTo(-70, -118);
      ctx.quadraticCurveTo(10, -90, 72, -102);
      ctx.lineTo(172, -98);
      ctx.stroke();
      deer(80, -78, 0, false);
      deer(180, -74, 1.6, true);
      // 袋
      ctx.beginPath();
      ctx.moveTo(-180, -78);
      ctx.quadraticCurveTo(-200, -150, -150, -158);
      ctx.quadraticCurveTo(-120, -150, -118, -78);
      ctx.closePath();
      ctx.fillStyle = '#e0a050';
      ctx.fill();
      HW.outline(ctx, '#fff0c0', 3);
      // サンタ
      ctx.beginPath();
      ctx.ellipse(-90, -102, 28, 30, 0, 0, Math.PI * 2);
      ctx.fillStyle = C.xred;
      HW.glow(ctx, C.xred, 16);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, '#ffb0b8', 3);
      // 腕（手綱を握る / 手を振る）
      const wave = st === 'hohoho' ? Math.sin(t * 12) * 0.5 : 0;
      limb(ctx, [
        [-80, -112],
        [-62 + (st === 'hohoho' ? -10 : 0), st === 'hohoho' ? -150 + wave * 20 : -110],
      ], 10, C.xred, '#ffb0b8');
      disc(ctx, -88, -142, 15, '#ffd5b8');
      // ひげ
      ctx.beginPath();
      ctx.moveTo(-104, -144);
      ctx.quadraticCurveTo(-104, -108, -84, -112);
      ctx.quadraticCurveTo(-70, -124, -74, -144);
      ctx.fillStyle = C.snow;
      HW.glow(ctx, C.white, 10);
      ctx.fill();
      HW.noGlow(ctx);
      eye(ctx, -82, -147, 2.6, e, t);
      if (st === 'hohoho') disc(ctx, -84, -130, 4 + Math.abs(Math.sin(t * 14)) * 3, '#7a0010');
      // 帽子
      ctx.beginPath();
      ctx.moveTo(-104, -152);
      ctx.quadraticCurveTo(-96, -186, -122, -180 + Math.sin(t * 5) * 4);
      ctx.lineTo(-72, -152);
      ctx.closePath();
      ctx.fillStyle = C.xred;
      ctx.fill();
      ctx.fillStyle = C.snow;
      ctx.fillRect(-108, -158, 40, 9);
      disc(ctx, -124, -180 + Math.sin(t * 5) * 4, 7, C.snow);
      // ソリ本体
      ctx.beginPath();
      ctx.moveTo(-190, -80);
      ctx.lineTo(-190, -30);
      ctx.quadraticCurveTo(-120, -18, -40, -24);
      ctx.quadraticCurveTo(-8, -30, -10, -70);
      ctx.quadraticCurveTo(-30, -60, -60, -66);
      ctx.lineTo(-150, -66);
      ctx.quadraticCurveTo(-170, -86, -190, -80);
      ctx.closePath();
      ctx.fillStyle = C.xred;
      HW.glow(ctx, C.xred, 20);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, C.gold, 4);
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = HW.lw(3);
      ctx.beginPath();
      ctx.moveTo(-178, -46);
      ctx.quadraticCurveTo(-110, -36, -36, -42);
      ctx.stroke();
      // ランナー
      ctx.lineWidth = HW.lw(4);
      ctx.beginPath();
      ctx.moveTo(-200, -6);
      ctx.lineTo(-20, -6);
      ctx.quadraticCurveTo(10, -6, 12, -26);
      ctx.quadraticCurveTo(10, -40, -4, -36);
      ctx.moveTo(-160, -6);
      ctx.lineTo(-150, -26);
      ctx.moveTo(-60, -6);
      ctx.lineTo(-56, -26);
      HW.glow(ctx, C.gold, 12);
      ctx.stroke();
      HW.noGlow(ctx);
    },
  };

  // =====================================================================
  // 天使（浮遊）
  // =====================================================================
  defs.angel = {
    label: '天使',
    cat: 'air',
    gravity: false,
    w: 170,
    h: 190,
    box: [0.7, 0.85],
    initial: 'drift',
    states: {
      drift: {
        enter(e, w) {
          e.target = spotIn(e, w);
          e.stateDur = rand(3, 6);
        },
        update(e, w, dt) {
          const d = steer(e, e.target.x, e.target.y, 110 * e.speed, 180, dt);
          if (d < 20 || e.hitWall || e.hitCeil || e.hitFloor) e.target = spotIn(e, w);
          if (Math.abs(e.vx) > 15) e.facing = Math.sign(e.vx);
          if (chance(dt * 4)) w.particle(e.x + rand(-30, 30) * e.scale, e.y - 160 * e.scale, 'gold');
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ drift: 1.5, sing: 2, twirl: 1.5, travel: 1.3 * hasOtherZone(e, w) }));
        },
      },
      sing: {
        enter(e, w) {
          w.sfx(e, 'choir');
        },
        update(e, w, dt) {
          e.vx *= Math.pow(0.02, dt);
          e.vy = -20;
          if (chance(dt * 5)) w.particle(e.x + e.facing * 40 * e.scale, e.y - 140 * e.scale, 'note');
          if (e.stateT > 2.4) e.fsm.set('drift');
        },
      },
      twirl: {
        enter(e, w) {
          w.sfx(e, 'sparkle');
        },
        update(e, w, dt) {
          e.vx *= Math.pow(0.1, dt);
          e.vy *= Math.pow(0.1, dt);
          e.spin = smooth(Math.min(1, e.stateT / 1.4)) * Math.PI * 4;
          if (chance(dt * 40)) w.particle(e.x + rand(-60, 60) * e.scale, e.y - rand(20, 170) * e.scale, 'gold');
          if (e.stateT > 1.4) e.fsm.set('drift');
        },
        exit(e) {
          e.spin = 0;
        },
      },
      travel: S.travel('sing'),
    },
    draw(ctx, e, t) {
      const st = e.fsm.name;
      ctx.translate(0, Math.sin(t * 2 + e.seed * 6) * 8);
      // 回転は横方向の伸縮で表現（くるりと回る）
      if (e.spin) ctx.scale(Math.cos(e.spin), 1);
      // 翼
      const flap = Math.sin(t * 3.5 + e.seed * 4);
      for (const sd of [-1, 1]) {
        ctx.save();
        ctx.translate(sd * 8 - 6, -120);
        ctx.rotate(sd * (0.25 + flap * 0.25));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(sd * 40, -60, sd * 90, -40, sd * 80, 10);
        for (let k = 0; k < 4; k++) ctx.quadraticCurveTo(sd * (70 - k * 18), 20 + k * 4, sd * (62 - k * 18), 6 + k * 6);
        ctx.closePath();
        ctx.fillStyle = 'rgba(240,250,255,0.95)';
        HW.glow(ctx, C.ice, 20);
        ctx.fill();
        HW.noGlow(ctx);
        HW.outline(ctx, '#9fe6ff', 2.5);
        ctx.restore();
      }
      // ローブ
      ctx.beginPath();
      ctx.moveTo(-18, -112);
      ctx.lineTo(18, -112);
      ctx.quadraticCurveTo(34, -60, 46 + Math.sin(t * 3) * 4, -14);
      for (let k = 0; k < 4; k++) ctx.quadraticCurveTo(36 - k * 23, -4 + (k % 2) * 6, 23 - k * 23, -12);
      ctx.quadraticCurveTo(-34, -60, -18, -112);
      ctx.closePath();
      ctx.fillStyle = C.snow;
      HW.glow(ctx, C.gold, 25);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, C.gold, 3);
      ctx.fillStyle = C.gold;
      ctx.fillRect(-16, -86, 32, 5);
      // 腕
      const arm = st === 'sing' ? -0.9 : Math.sin(t * 2) * 0.1;
      limb(ctx, [
        [6, -104],
        [26, -86 + arm * 22],
        [36, -100 + arm * 30],
      ], 9, C.snow, C.gold);
      // 髪と顔
      disc(ctx, -2, -130, 22, C.gold, C.goldDeep, 2);
      disc(ctx, 4, -128, 17, '#ffe0c8');
      eye(ctx, 10, -131, 2.5, e, t);
      ctx.fillStyle = 'rgba(255,120,150,0.7)';
      ctx.beginPath();
      ctx.arc(14, -122, 4, 0, Math.PI * 2);
      ctx.fill();
      if (st === 'sing') disc(ctx, 14, -118, 3 + Math.abs(Math.sin(t * 9)) * 2, '#a0303a');
      // 光輪
      ctx.beginPath();
      ctx.ellipse(0, -162, 20, 6, 0, 0, Math.PI * 2);
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = HW.lw(4);
      HW.glow(ctx, C.gold, 25 + 10 * Math.sin(t * 4));
      ctx.stroke();
      HW.noGlow(ctx);
    },
  };

  // =====================================================================
  // 雪の妖精（ひらひら飛行）
  // =====================================================================
  defs.fairy = {
    label: '雪の妖精',
    cat: 'air',
    gravity: false,
    w: 100,
    h: 120,
    box: [0.7, 0.8],
    initial: 'flutter',
    states: {
      flutter: {
        enter(e, w) {
          e.target = spotIn(e, w);
          e.stateDur = rand(3, 6);
          e.retarget = rand(0.6, 1.4);
        },
        update(e, w, dt) {
          e.retarget -= dt;
          const d = steer(e, e.target.x, e.target.y, 230 * e.speed, 700, dt);
          e.vx += rand(-1, 1) * 500 * dt;
          e.vy += rand(-1, 1) * 500 * dt;
          if (d < 25 || e.retarget < 0 || e.hitWall || e.hitCeil || e.hitFloor) {
            e.target = spotIn(e, w);
            e.retarget = rand(0.6, 1.4);
          }
          if (Math.abs(e.vx) > 30) e.facing = Math.sign(e.vx);
          if (chance(dt * 25)) w.particle(e.x, e.y - 60 * e.scale, 'ice');
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ flutter: 1.5, spiral: 1.5, snowburst: 2, travel: 1.2 * hasOtherZone(e, w) }));
        },
      },
      spiral: {
        enter(e, w) {
          e.cx = e.x;
          e.cy = e.y;
          w.sfx(e, 'sparkle', { gain: 0.6 });
        },
        update(e, w, dt) {
          const a = e.stateT * 7 * e.facing;
          const r = 30 + e.stateT * 45;
          const nx = e.cx + Math.cos(a) * r;
          const ny = e.cy + Math.sin(a) * r * 0.6 - e.stateT * 40;
          e.vx = (nx - e.x) / Math.max(dt, 0.001);
          e.vy = (ny - e.y) / Math.max(dt, 0.001);
          if (chance(dt * 60)) w.particle(e.x, e.y - 60 * e.scale, 'ice');
          if (e.stateT > 1.8 || e.hitWall || e.hitCeil) {
            e.vx *= 0.2;
            e.vy *= 0.2;
            e.fsm.set('flutter');
          }
        },
      },
      snowburst: {
        enter(e, w) {
          w.sfx(e, 'sparkle');
          w.sfx(e, 'chime', { gain: 0.6 });
        },
        update(e, w, dt) {
          e.vx *= Math.pow(0.02, dt);
          e.vy *= Math.pow(0.02, dt);
          if (e.stateT > 0.3 && e.stateT < 1.3 && chance(dt * 70)) {
            w.particle(e.x + rand(-80, 80) * e.scale, e.y - rand(60, 140) * e.scale, 'snow');
            w.particle(e.x, e.y - 90 * e.scale, 'ice');
          }
          if (e.stateT > 1.8) e.fsm.set('flutter');
        },
      },
      travel: S.travel('snowburst'),
    },
    draw(ctx, e, t) {
      const st = e.fsm.name;
      ctx.translate(0, -55 + Math.sin(t * 4 + e.seed * 5) * 5);
      ctx.rotate(clamp(e.vx / 900, -0.3, 0.3));
      // 羽（4 枚、速く羽ばたく）
      const fl = Math.abs(Math.sin(t * 24 + e.seed * 9));
      ctx.globalAlpha *= 0.9;
      for (const [ang, len] of [
        [-0.5, 44],
        [-1.2, 36],
        [0.4, 30],
        [1.1, 26],
      ]) {
        ctx.save();
        ctx.translate(-6, -10);
        ctx.rotate(Math.PI + ang);
        ctx.scale(1, 0.35 + 0.65 * fl);
        ctx.beginPath();
        ctx.ellipse(0, len / 2, 12, len / 2, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(190,245,255,0.8)';
        HW.glow(ctx, C.cyan, 18);
        ctx.fill();
        HW.noGlow(ctx);
        HW.outline(ctx, C.ice, 2);
        ctx.restore();
      }
      ctx.globalAlpha /= 0.9;
      // ドレス
      ctx.beginPath();
      ctx.moveTo(-6, -14);
      ctx.lineTo(8, -14);
      ctx.lineTo(22, 26);
      for (let k = 0; k < 4; k++) ctx.lineTo(16 - k * 12, 20 + (k % 2 ? 8 : 0));
      ctx.lineTo(-22, 26);
      ctx.closePath();
      ctx.fillStyle = '#7fe8ff';
      HW.glow(ctx, C.cyan, 22);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, C.white, 2.5);
      // 脚
      limb(ctx, [
        [-4, 24],
        [-8 + Math.sin(t * 3) * 3, 44],
      ], 6, '#ffe6d8');
      limb(ctx, [
        [6, 24],
        [10 - Math.sin(t * 3) * 3, 42],
      ], 6, '#ffe6d8');
      // 腕と杖
      const wa = st === 'snowburst' ? -1.4 + Math.sin(t * 16) * 0.3 : -0.3 + Math.sin(t * 2.5) * 0.2;
      const hx = 4 + Math.cos(wa) * 22;
      const hy = -8 + Math.sin(wa) * 22;
      limb(ctx, [
        [2, -8],
        [hx, hy],
      ], 6, '#ffe6d8');
      ctx.strokeStyle = C.white;
      ctx.lineWidth = HW.lw(2.5);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + Math.cos(wa - 0.3) * 26, hy + Math.sin(wa - 0.3) * 26);
      ctx.stroke();
      HW.glow(ctx, C.ice, 22);
      ctx.fillStyle = C.white;
      star(ctx, hx + Math.cos(wa - 0.3) * 32, hy + Math.sin(wa - 0.3) * 32, 12, 6);
      ctx.fill();
      HW.noGlow(ctx);
      // 顔・髪
      disc(ctx, 0, -28, 15, '#e8fbff', '#9fe6ff', 2);
      disc(ctx, 4, -26, 11, '#ffeee6');
      eye(ctx, 9, -27, 2.2, e, t);
      // 雪の結晶の髪飾り
      ctx.strokeStyle = C.white;
      ctx.lineWidth = HW.lw(2);
      HW.glow(ctx, C.cyan, 10);
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        ctx.moveTo(-6 + Math.cos(a) * 8, -42 + Math.sin(a) * 8);
        ctx.lineTo(-6 - Math.cos(a) * 8, -42 - Math.sin(a) * 8);
      }
      ctx.stroke();
      HW.noGlow(ctx);
    },
  };

  // =====================================================================
  // コマドリ（飛ぶ・地面に降りてついばむ）
  // =====================================================================
  defs.bird = {
    label: 'コマドリ',
    cat: 'air',
    gravity: false,
    w: 90,
    h: 70,
    box: [0.7, 0.8],
    initial: 'fly',
    states: {
      fly: {
        enter(e, w) {
          e.target = spotIn(e, w);
          e.stateDur = rand(3, 5.5);
          e.retarget = rand(0.6, 1.5);
          e.perched = false;
        },
        update(e, w, dt) {
          e.retarget -= dt;
          const d = steer(e, e.target.x, e.target.y, 300 * e.speed, 900, dt);
          if (d < 25 || e.retarget < 0 || e.hitWall || e.hitCeil || e.hitFloor) {
            e.target = spotIn(e, w);
            e.retarget = rand(0.6, 1.5);
          }
          if (Math.abs(e.vx) > 30) e.facing = Math.sign(e.vx);
          if (chance(dt * 0.3)) w.sfx(e, 'chirp', { gain: 0.6 });
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ fly: 1.5, glide: 1.5, perch: 2.2, travel: 1.2 * hasOtherZone(e, w) }));
        },
      },
      glide: {
        enter(e) {
          e.vx = e.facing * 380 * e.speed;
          e.vy = -160;
        },
        update(e, w, dt) {
          e.vy += 260 * dt;
          if (e.hitWall) {
            e.facing *= -1;
            e.vx = e.facing * Math.abs(e.vx);
          }
          if (e.hitFloor || e.stateT > 1.6) e.fsm.set('fly');
        },
      },
      // 下の面へ降りて、ぴょんぴょん・ついばむ
      perch: {
        enter(e) {
          e.perched = false;
          e.vx *= 0.5;
        },
        update(e, w, dt) {
          if (!e.perched) {
            e.vy = 380;
            e.vx *= Math.pow(0.2, dt);
            if (e.hitFloor) {
              e.perched = true;
              e.stateT = 0;
              e.stateDur = rand(2.5, 5);
              e.hopT = rand(0.3, 0.9);
              e.vx = 0;
            } else if (e.stateT > 3) e.fsm.set('fly');
            return;
          }
          e.vy = 60; // 床に押し付けておく
          e.hopT -= dt;
          e.vx *= Math.pow(0.001, dt);
          if (e.hopT < 0) {
            e.hopT = rand(0.4, 1);
            if (chance(0.25)) e.facing *= -1;
            e.vx = e.facing * 120;
            e.sq = 0.3;
            if (chance(0.4)) w.sfx(e, 'chirp', { gain: 0.5 });
          }
          if (e.stateT > e.stateDur) {
            e.perched = false;
            e.vy = -300;
            w.sfx(e, 'chirp');
            e.fsm.set('fly');
          }
        },
        exit(e) {
          e.perched = false;
        },
      },
      travel: S.travel('fly'),
    },
    draw(ctx, e, t) {
      const sit = e.fsm.name === 'perch' && e.perched;
      const sq = e.sq || 0;
      ctx.scale(1 + sq * 0.3, 1 - sq * 0.3);
      ctx.translate(0, sit ? -22 : -36);
      if (!sit) ctx.rotate(clamp(e.vy / 1200, -0.35, 0.35));
      const peck = sit && (t + e.seed * 5) % 1.6 < 0.25;
      if (peck) ctx.rotate(0.5);
      // 脚
      if (sit) {
        ctx.strokeStyle = '#ffb04a';
        ctx.lineWidth = HW.lw(3);
        ctx.beginPath();
        ctx.moveTo(-4, 10);
        ctx.lineTo(-6, 22);
        ctx.moveTo(6, 10);
        ctx.lineTo(6, 22);
        ctx.stroke();
      }
      // 尾
      ctx.beginPath();
      ctx.moveTo(-18, -2);
      ctx.lineTo(-44, sit ? -16 : -6);
      ctx.lineTo(-40, sit ? -2 : 8);
      ctx.closePath();
      ctx.fillStyle = '#b07040';
      ctx.fill();
      HW.outline(ctx, '#ffe0b8', 2.5);
      // 体
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 18, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#c88a50';
      ctx.fill();
      HW.outline(ctx, '#ffe0b8', 3);
      // 赤い胸
      ctx.beginPath();
      ctx.ellipse(12, 4, 15, 13, 0.3, 0, Math.PI * 2);
      ctx.fillStyle = '#ff6a2a';
      HW.glow(ctx, '#ff6a2a', 14);
      ctx.fill();
      HW.noGlow(ctx);
      // 頭
      disc(ctx, 20, -12, 13, '#c88a50', '#ffe0b8', 2.5);
      ctx.fillStyle = '#ff6a2a';
      ctx.beginPath();
      ctx.arc(24, -6, 8, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = C.gold;
      ctx.beginPath();
      ctx.moveTo(31, -15);
      ctx.lineTo(44, -11);
      ctx.lineTo(31, -8);
      ctx.fill();
      eye(ctx, 24, -15, 3, e, t);
      // 翼
      const flap = sit ? 0 : Math.sin(t * 22 + e.seed * 9);
      ctx.save();
      ctx.translate(-2, -6);
      ctx.rotate(sit ? 0.1 : -0.3 - flap * 0.9);
      ctx.beginPath();
      ctx.ellipse(-12, 0, 22, 9, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#a06a3a';
      ctx.fill();
      HW.outline(ctx, '#ffe0b8', 2.5);
      ctx.restore();
    },
  };

  // =====================================================================
  // 雪だるま（地上・すべるように移動）
  // =====================================================================
  defs.snowman = {
    label: '雪だるま',
    cat: 'ground',
    gravity: true,
    w: 140,
    h: 220,
    box: [0.7, 0.95],
    initial: 'idle',
    init(e) {
      e.hat = 0;
    },
    states: {
      idle: {
        enter(e) {
          e.stateDur = rand(1, 2.5);
        },
        update(e, w) {
          e.vx = 0;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ slide: 3, hop: 1.5, wave: 1.2, hat: 1, turn: 0.6, leap: 1 * hasOtherZone(e, w) }));
        },
      },
      slide: {
        enter(e) {
          e.stateDur = rand(2, 4.5);
        },
        update(e, w, dt) {
          if (e.onGround) e.vx = e.facing * 120 * e.speed;
          if (chance(dt * 10)) w.particle(e.x - e.facing * 40 * e.scale, e.y - 6, 'snow');
          if (wallReact(e, w, 'jump', 130)) return;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ idle: 2, wave: 1, slide: 1 }));
        },
      },
      hop: {
        enter(e) {
          e.hops = randi(2, 4);
        },
        update(e, w) {
          if (e.onGround && e.stateT > 0.05) {
            if (e.hitWall === e.facing) return e.fsm.set('turn');
            if (e.hops-- <= 0) return e.fsm.set('idle');
            e.vy = -560;
            e.vx = e.facing * 110 * e.speed;
            e.sq = -0.25;
            e.stateT = 0;
            w.sfx(e, 'boing', { gain: 0.35, cooldown: 0.1 });
          }
        },
      },
      wave: {
        enter(e, w) {
          e.vx = 0;
          w.sfx(e, 'jingle', { gain: 0.5 });
        },
        update(e) {
          e.vx = 0;
          if (e.stateT > 1.6) e.fsm.set('idle');
        },
      },
      // 帽子がぽんと跳ねる
      hat: {
        enter(e, w) {
          e.vx = 0;
          w.sfx(e, 'pop');
        },
        update(e) {
          const t = e.stateT;
          e.vx = 0;
          e.hat = t < 0.9 ? 4 * t * (0.9 - t) / 0.81 : 0;
          e.hatRot = t < 0.9 ? t * Math.PI * 2.2 : 0;
          if (t > 1.3) e.fsm.set('idle');
        },
        exit(e) {
          e.hat = 0;
          e.hatRot = 0;
        },
      },
      jump: {
        enter(e, w) {
          e.vy = -820;
          e.vx = e.facing * 140 * e.speed;
          e.sq = -0.3;
          w.sfx(e, 'boing', { gain: 0.5 });
        },
        update(e) {
          if (e.stateT > 0.1 && e.onGround) e.fsm.set('slide');
        },
      },
      turn: S.turn('slide', 0.45),
      leap: S.leap('wave'),
    },
    draw(ctx, e, t) {
      const st = e.fsm.name;
      const sq = e.sq || 0;
      ctx.scale(1 + sq * 0.5, 1 - sq * 0.5);
      const lean = st === 'slide' ? 0.08 : 0;
      ctx.rotate(lean);
      const OL = '#7fdcff';
      HW.glow(ctx, C.ice, 18);
      disc(ctx, 0, -48, 48, C.snow, OL, 3);
      disc(ctx, 0, -124, 36, C.snow, OL, 3);
      HW.glow(ctx, C.ice, 18);
      disc(ctx, 0, -180, 27, C.snow, OL, 3);
      HW.noGlow(ctx);
      // ボタン
      for (const y of [-138, -118, -98]) disc(ctx, 6, y, 4.5, '#1b1b28');
      // 腕（枝）
      const wv = st === 'wave' ? Math.sin(t * 12) * 0.5 : Math.sin(t * 2 + e.seed) * 0.08;
      for (const sd of [-1, 1]) {
        const up = sd > 0 ? -0.7 + wv : 0.25;
        const ax = sd * 34;
        const ex = ax + sd * Math.cos(up) * 52;
        const ey = -130 + Math.sin(up) * 52 * (sd > 0 ? 1 : 0.5);
        limb(ctx, [
          [ax, -130],
          [ex, ey],
        ], 6, '#c08850', '#ffe0b0');
        limb(ctx, [
          [ax + sd * 32, -130 + (ey + 130) * 0.6],
          [ax + sd * 40, -130 + (ey + 130) * 0.6 - 14],
        ], 5, '#c08850');
      }
      // マフラー
      ctx.fillStyle = C.xred;
      HW.glow(ctx, C.xred, 12);
      ctx.beginPath();
      ctx.ellipse(0, -154, 30, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      const flow = st === 'slide' ? -1 : 0;
      ctx.beginPath();
      ctx.moveTo(-14, -154);
      ctx.quadraticCurveTo(-24 + flow * 20, -130, -20 + flow * 26 + Math.sin(t * 6) * 4, -112);
      ctx.lineTo(-8 + flow * 22, -114);
      ctx.quadraticCurveTo(-10, -134, -2, -152);
      ctx.fill();
      HW.noGlow(ctx);
      ctx.fillStyle = C.xgreen;
      ctx.fillRect(-20 + flow * 24, -122, 13, 3);
      // 顔
      eye(ctx, 4, -188, 3.6, e, t);
      eye(ctx, 18, -188, 3.6, e, t);
      ctx.fillStyle = '#ff8a1a';
      ctx.beginPath();
      ctx.moveTo(10, -181);
      ctx.lineTo(42, -176);
      ctx.lineTo(10, -173);
      ctx.fill();
      ctx.fillStyle = '#1b1b28';
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.arc(-4 + k * 6, -166 + Math.sin((k / 4) * Math.PI) * 4, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      // 帽子
      ctx.save();
      ctx.translate(2, -202 - (e.hat || 0) * 90);
      ctx.rotate(e.hatRot || -0.08);
      // 黒い帽子は黒で抜いて、明るい輪郭で形を見せる
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.rect(-17, -42, 34, 40);
      ctx.rect(-26, -4, 52, 8);
      ctx.fill();
      HW.outline(ctx, '#d8ccff', 2.5);
      ctx.fillStyle = C.xred;
      ctx.fillRect(-17, -12, 34, 7);
      // ヒイラギ
      ctx.fillStyle = C.xgreen;
      ctx.beginPath();
      ctx.ellipse(10, -14, 7, 3.5, 0.5, 0, Math.PI * 2);
      ctx.ellipse(18, -12, 7, 3.5, -0.4, 0, Math.PI * 2);
      ctx.fill();
      disc(ctx, 13, -10, 3, C.xred);
      ctx.restore();
    },
  };

  // =====================================================================
  // トナカイ（地上）
  // =====================================================================
  defs.reindeer = {
    label: 'トナカイ',
    cat: 'ground',
    gravity: true,
    w: 200,
    h: 190,
    box: [0.7, 0.85],
    initial: 'stand',
    states: {
      stand: {
        enter(e) {
          e.stateDur = rand(1.5, 3.5);
        },
        update(e, w) {
          e.vx = 0;
          if (e.stateT > e.stateDur)
            e.fsm.set(wpick({ walk: 3, gallop: 1.2, nose: 1.2, graze: 1, turn: 0.6, leap: 1.2 * hasOtherZone(e, w) }));
        },
      },
      walk: {
        enter(e) {
          e.stateDur = rand(2, 5);
        },
        update(e, w) {
          if (e.onGround) e.vx = e.facing * 100 * e.speed;
          if (wallReact(e, w, 'jump', 160)) return;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ stand: 2, walk: 1, gallop: 1, graze: 1 }));
        },
      },
      gallop: {
        enter(e, w) {
          e.stateDur = rand(1.2, 2.5);
          w.sfx(e, 'jingle', { gain: 0.6 });
        },
        update(e, w, dt) {
          if (e.onGround) e.vx = e.facing * 340 * e.speed;
          if (chance(dt * 14)) w.particle(e.x - e.facing * 60 * e.scale, e.y - 4, 'snow');
          if (wallReact(e, w, 'jump', 160)) return;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ walk: 1, stand: 1, leap: 0.6 * hasOtherZone(e, w) }));
        },
      },
      // 赤い鼻をピカッと光らせる
      nose: {
        enter(e, w) {
          e.vx = 0;
          w.sfx(e, 'chime', { gain: 0.6 });
        },
        update(e) {
          e.vx = 0;
          if (e.stateT > 1.8) e.fsm.set('stand');
        },
      },
      graze: {
        enter(e) {
          e.vx = 0;
          e.stateDur = rand(1.5, 3);
        },
        update(e) {
          e.vx = 0;
          if (e.stateT > e.stateDur) e.fsm.set('walk');
        },
      },
      jump: {
        enter(e, w) {
          e.vy = -980;
          e.vx = e.facing * 240 * e.speed;
          e.sq = -0.2;
          w.sfx(e, 'boing', { gain: 0.4 });
        },
        update(e) {
          if (e.stateT > 0.1 && e.onGround) e.fsm.set('walk');
          if (e.hitWall) e.vx = 0;
        },
      },
      turn: S.turn('walk', 0.5),
      leap: S.leap('nose'),
    },
    draw(ctx, e, t) {
      const st = e.fsm.name;
      const ph = e.walkPh * (st === 'gallop' ? 0.7 : 1);
      const air = !e.onGround;
      const sq = e.sq || 0;
      ctx.scale(1 + sq * 0.3, 1 - sq * 0.3);
      const OL = '#ffe0a8';
      const BODY = C.brown;
      // 脚
      const legs = [
        [-48, 0],
        [-34, Math.PI],
        [36, Math.PI * 0.5],
        [50, Math.PI * 1.5],
      ];
      for (const [lx, off] of legs) {
        const sw = air ? (lx < 0 ? -26 : 26) : Math.sin(ph + off) * (st === 'gallop' ? 26 : 16);
        const lift = air ? -16 : Math.max(0, Math.cos(ph + off)) * -12;
        limb(ctx, [
          [lx, -80],
          [lx + sw * 0.5, -40 + lift * 0.5],
          [lx + sw, lift],
        ], 10, '#a8602a', OL);
        ctx.fillStyle = '#000';
        ctx.fillRect(lx + sw - 6, lift - 6, 12, 7);
      }
      // 尻尾
      disc(ctx, -66, -108, 9, '#f2e2c8', OL, 2);
      // 胴
      ctx.beginPath();
      ctx.ellipse(0, -96, 66, 30, 0, 0, Math.PI * 2);
      ctx.fillStyle = BODY;
      HW.glow(ctx, '#ff9a4a', 10);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, OL, 3.5);
      ctx.beginPath();
      ctx.ellipse(8, -78, 44, 11, 0, 0, Math.PI);
      ctx.fillStyle = '#f0c896';
      ctx.fill();
      // 鈴付きの首輪
      ctx.strokeStyle = C.xred;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(48, -118);
      ctx.lineTo(62, -96);
      ctx.stroke();
      HW.glow(ctx, C.gold, 12);
      disc(ctx, 60, -92, 6, C.gold);
      HW.noGlow(ctx);
      // 首と頭
      const headDown = st === 'graze' ? smooth(Math.min(1, e.stateT / 0.5)) : 0;
      const bob = st === 'walk' || st === 'gallop' ? Math.sin(ph * 2) * 3 : 0;
      ctx.save();
      ctx.translate(52, -112);
      ctx.rotate(-0.1 + headDown * 1.6);
      ctx.beginPath();
      ctx.moveTo(-12, 8);
      ctx.lineTo(6, -40 + bob);
      ctx.lineTo(24, -36 + bob);
      ctx.lineTo(16, 14);
      ctx.closePath();
      ctx.fillStyle = BODY;
      ctx.fill();
      HW.outline(ctx, OL, 3);
      ctx.translate(14, -40 + bob);
      ctx.rotate(-0.1);
      const g = st === 'nose' ? Math.max(0, Math.sin(Math.min(1, e.stateT / 1.6) * Math.PI)) : 0.15 + 0.1 * Math.sin(t * 3 + e.seed * 9);
      deerHead(ctx, t, g, 1.15);
      ctx.restore();
    },
  };

  // =====================================================================
  // ペンギン（よちよち歩き・腹すべり）
  // =====================================================================
  defs.penguin = {
    label: 'ペンギン',
    cat: 'ground',
    gravity: true,
    w: 100,
    h: 130,
    box: [0.7, 0.9],
    initial: 'stand',
    states: {
      stand: {
        enter(e) {
          e.stateDur = rand(1, 2.5);
        },
        update(e, w) {
          e.vx = 0;
          if (e.stateT > e.stateDur)
            e.fsm.set(wpick({ waddle: 3, slide: 1.5, flap: 1, turn: 0.8, leap: 1 * hasOtherZone(e, w) }));
        },
      },
      waddle: {
        enter(e) {
          e.stateDur = rand(2, 4);
        },
        update(e, w) {
          if (e.onGround) e.vx = e.facing * 65 * e.speed;
          if (wallReact(e, w, 'jump', 90)) return;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ stand: 2, slide: 1.2, flap: 1, waddle: 1 }));
        },
      },
      slide: {
        enter(e, w) {
          e.vx = e.facing * 420 * e.speed;
          w.sfx(e, 'swish');
        },
        update(e, w, dt) {
          if (e.onGround) e.vx *= Math.pow(0.45, dt);
          if (chance(dt * 18)) w.particle(e.x - e.facing * 30 * e.scale, e.y - 4, 'snow');
          if (e.hitWall === e.facing) {
            e.facing *= -1;
            e.vx = e.facing * Math.abs(e.vx) * 0.6;
          }
          if (e.stateT > 0.3 && Math.abs(e.vx) < 50) e.fsm.set('stand');
          if (e.stateT > 3) e.fsm.set('stand');
        },
      },
      flap: {
        enter(e, w) {
          e.vx = 0;
          w.sfx(e, 'squawk');
        },
        update(e) {
          e.vx = 0;
          if (e.stateT > 1.2) e.fsm.set('waddle');
        },
      },
      jump: {
        enter(e, w) {
          e.vy = -700;
          e.vx = e.facing * 120 * e.speed;
          e.sq = -0.3;
          w.sfx(e, 'boing', { gain: 0.4 });
        },
        update(e) {
          if (e.stateT > 0.1 && e.onGround) e.fsm.set('waddle');
        },
      },
      turn: S.turn('waddle', 0.35),
      leap: S.leap('flap'),
    },
    draw(ctx, e, t) {
      const st = e.fsm.name;
      const sq = e.sq || 0;
      ctx.scale(1 + sq * 0.5, 1 - sq * 0.5);
      // 体は黒で抜き、太い水色の輪郭と白いお腹で形を見せる（紺で塗ると投影では消える）
      const NAVY = '#000000';
      const OL = '#9ff0ff';
      const sliding = st === 'slide';
      if (sliding) {
        // 腹ばいになる
        ctx.translate(0, -36);
        ctx.rotate(Math.PI / 2);
        ctx.translate(0, 60);
      } else if (st === 'waddle') {
        ctx.rotate(Math.sin(e.walkPh * 0.9) * 0.14);
      }
      // 足
      const fw = st === 'waddle' ? Math.sin(e.walkPh * 0.9) * 6 : 0;
      ctx.fillStyle = '#ff9a1a';
      ctx.beginPath();
      ctx.ellipse(-8 + fw, -2, 14, 6, 0, 0, Math.PI * 2);
      ctx.ellipse(14 - fw, -2, 14, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      // 体
      ctx.beginPath();
      ctx.ellipse(0, -58, 38, 56, 0, 0, Math.PI * 2);
      ctx.fillStyle = NAVY;
      HW.glow(ctx, C.cyan, 14);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, OL, 3.5);
      ctx.beginPath();
      ctx.ellipse(8, -52, 26, 44, 0, 0, Math.PI * 2);
      ctx.fillStyle = C.snow;
      ctx.fill();
      // 翼
      const fl = st === 'flap' ? Math.sin(t * 20) * 0.8 : sliding ? -1.2 : 0.1;
      for (const sd of [-1, 1]) {
        ctx.save();
        ctx.translate(sd * 30 - 4, -78);
        ctx.rotate(sd * (0.15 + Math.max(0, fl)) + (sd < 0 ? 0 : 0));
        ctx.beginPath();
        ctx.ellipse(sd * 6, 22, 9, 28, sd * 0.15, 0, Math.PI * 2);
        ctx.fillStyle = NAVY;
        ctx.fill();
        HW.outline(ctx, OL, 2.5);
        ctx.restore();
      }
      // 顔（黒い頭の上なので白目を付ける）
      disc(ctx, 13, -92, 9, C.white);
      eye(ctx, 15, -92, 3.6, e, t);
      ctx.fillStyle = '#ffb02a';
      ctx.beginPath();
      ctx.moveTo(22, -88);
      ctx.lineTo(42, -82);
      ctx.lineTo(22, -76);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,130,170,0.7)';
      ctx.beginPath();
      ctx.arc(26, -72, 4, 0, Math.PI * 2);
      ctx.fill();
      // ニット帽
      ctx.fillStyle = C.xred;
      ctx.beginPath();
      ctx.arc(0, -100, 28, Math.PI * 1.05, Math.PI * 1.95);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = C.snow;
      ctx.fillRect(-28, -108, 56, 7);
      disc(ctx, 0, -132, 7, C.snow);
    },
  };

  // =====================================================================
  // ジンジャーブレッドマン（地上・すばしっこい）
  // =====================================================================
  defs.gingerbread = {
    label: 'ジンジャーブレッドマン',
    cat: 'ground',
    gravity: true,
    w: 100,
    h: 150,
    box: [0.65, 0.9],
    initial: 'idle',
    states: {
      idle: {
        enter(e) {
          e.stateDur = rand(0.8, 2);
        },
        update(e, w) {
          e.vx = 0;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ run: 3, walk: 1.5, dance: 1.5, turn: 0.6, leap: 1.2 * hasOtherZone(e, w) }));
        },
      },
      walk: {
        enter(e) {
          e.stateDur = rand(1.5, 3.5);
        },
        update(e, w) {
          if (e.onGround) e.vx = e.facing * 90 * e.speed;
          if (wallReact(e, w, 'jump', 140)) return;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ idle: 1, run: 2, dance: 1 }));
        },
      },
      run: {
        enter(e, w) {
          e.stateDur = rand(1.2, 3);
          w.sfx(e, 'giggle');
        },
        update(e, w) {
          if (e.onGround) e.vx = e.facing * 360 * e.speed;
          if (wallReact(e, w, 'jump', 140)) return;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ idle: 1, dance: 1, walk: 1, leap: 0.7 * hasOtherZone(e, w) }));
        },
      },
      dance: {
        enter(e, w) {
          e.vx = 0;
          e.stateDur = rand(1.6, 2.8);
          w.sfx(e, 'jingle', { gain: 0.4 });
        },
        update(e) {
          e.vx = 0;
          if (e.stateT > e.stateDur) e.fsm.set('run');
        },
      },
      jump: {
        enter(e, w) {
          e.vy = -900;
          e.vx = e.facing * 220 * e.speed;
          e.sq = -0.25;
          w.sfx(e, 'boing', { gain: 0.45 });
        },
        update(e) {
          if (e.stateT > 0.1 && e.onGround) e.fsm.set('run');
        },
      },
      turn: S.turn('run', 0.3),
      leap: S.leap('dance'),
    },
    draw(ctx, e, t) {
      const st = e.fsm.name;
      const dance = st === 'dance';
      const ph = e.walkPh * 0.8;
      const air = !e.onGround;
      const sq = e.sq || 0;
      ctx.scale(1 + sq * 0.4, 1 - sq * 0.4);
      if (dance) {
        ctx.translate(0, -Math.abs(Math.sin(t * 9)) * 14);
        ctx.rotate(Math.sin(t * 9) * 0.15);
      } else if (st === 'run') ctx.rotate(0.15);
      const DOUGH = '#e8944a';
      const ICING = C.white;
      const leg = (sd, a) => {
        limb(ctx, [
          [sd * 12, -50],
          [sd * 14 + Math.sin(a) * 24, -6 + Math.max(0, Math.cos(a)) * -4],
        ], 20, DOUGH, '#ffd9a8');
      };
      const la = air ? 0.6 : dance ? Math.sin(t * 9) * 0.8 : Math.sin(ph) * 0.9;
      leg(-1, -la);
      leg(1, la);
      // 腕
      for (const sd of [-1, 1]) {
        const a = dance ? -1.2 + Math.sin(t * 9 + sd) * 0.6 : st === 'run' ? sd * Math.sin(ph) * 0.8 : 0.3;
        const ex = sd * 24 + sd * Math.cos(a) * 30;
        const ey = -82 + Math.sin(a) * 30 * (dance ? 1 : 0.5) + 10;
        limb(ctx, [
          [sd * 20, -82],
          [ex, ey],
        ], 18, DOUGH, '#ffd9a8');
        // 袖口のアイシング
        ctx.strokeStyle = ICING;
        ctx.lineWidth = HW.lw(3);
        ctx.beginPath();
        ctx.arc(ex, ey, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      // 胴
      ctx.beginPath();
      ctx.ellipse(0, -72, 28, 34, 0, 0, Math.PI * 2);
      ctx.fillStyle = DOUGH;
      HW.glow(ctx, '#ffae5a', 12);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, '#ffd9a8', 3);
      // ボタン（グミ）
      disc(ctx, 0, -86, 5, C.xred);
      disc(ctx, 0, -70, 5, C.xgreen);
      disc(ctx, 0, -54, 5, C.xred);
      // 頭
      disc(ctx, 2, -122, 28, DOUGH, '#ffd9a8', 3);
      // アイシングの縁取り
      ctx.strokeStyle = ICING;
      ctx.lineWidth = HW.lw(2.5);
      ctx.beginPath();
      for (let k = 0; k <= 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const r = 22 + (k % 2) * 3;
        ctx.lineTo(2 + Math.cos(a) * r, -122 + Math.sin(a) * r);
      }
      ctx.stroke();
      disc(ctx, -5, -128, 5, ICING);
      disc(ctx, 11, -128, 5, ICING);
      ctx.strokeStyle = ICING;
      ctx.lineWidth = HW.lw(3);
      ctx.beginPath();
      ctx.arc(3, -118, 9, 0.2, Math.PI - 0.2);
      ctx.stroke();
    },
  };

  // =====================================================================
  // 小人（エルフ）
  // =====================================================================
  defs.elf = {
    label: '小人（エルフ）',
    cat: 'ground',
    gravity: true,
    w: 100,
    h: 160,
    box: [0.6, 0.92],
    initial: 'idle',
    states: {
      idle: {
        enter(e) {
          e.stateDur = rand(0.8, 2.2);
        },
        update(e, w) {
          e.vx = 0;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ walk: 3, dance: 1.5, toss: 1.5, turn: 0.6, leap: 1.2 * hasOtherZone(e, w) }));
        },
      },
      walk: {
        enter(e) {
          e.stateDur = rand(2, 4.5);
        },
        update(e, w) {
          if (e.onGround) e.vx = e.facing * 130 * e.speed;
          if (wallReact(e, w, 'jump', 140)) return;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ idle: 2, dance: 1, toss: 1, walk: 1 }));
        },
      },
      dance: {
        enter(e, w) {
          e.vx = 0;
          e.stateDur = rand(1.8, 3);
          w.sfx(e, 'jingle', { gain: 0.5 });
        },
        update(e) {
          e.vx = 0;
          if (e.stateT > e.stateDur) e.fsm.set('walk');
        },
      },
      // プレゼントを放り投げてキャッチ
      toss: {
        enter(e, w) {
          e.vx = 0;
          w.sfx(e, 'pop', { gain: 0.6 });
        },
        update(e, w, dt) {
          e.vx = 0;
          const T = 1.2;
          e.gift = e.stateT < T ? 4 * e.stateT * (T - e.stateT) / (T * T) : 0;
          if (e.stateT > T && e.stateT - dt <= T) {
            w.sfx(e, 'chime', { gain: 0.5 });
            for (let i = 0; i < 12; i++) w.particle(e.x, e.y - 150 * e.scale, 'confetti');
          }
          if (e.stateT > 1.7) e.fsm.set('idle');
        },
        exit(e) {
          e.gift = 0;
        },
      },
      jump: {
        enter(e, w) {
          e.vy = -880;
          e.vx = e.facing * 200 * e.speed;
          e.sq = -0.25;
          w.sfx(e, 'boing', { gain: 0.45 });
        },
        update(e) {
          if (e.stateT > 0.1 && e.onGround) e.fsm.set('walk');
        },
      },
      turn: S.turn('walk', 0.35),
      leap: S.leap('dance'),
    },
    draw(ctx, e, t) {
      const st = e.fsm.name;
      const dance = st === 'dance';
      const toss = st === 'toss';
      const ph = e.walkPh;
      const air = !e.onGround;
      const sq = e.sq || 0;
      ctx.scale(1 + sq * 0.4, 1 - sq * 0.4);
      if (dance) ctx.translate(0, -Math.abs(Math.sin(t * 8)) * 12);
      const GREEN = '#2ee06a';
      const OL = '#d0ffdc';
      // 脚（紅白しま）
      for (const sd of [-1, 1]) {
        const a = air ? sd * 0.4 : dance ? (sd > 0 ? Math.max(0, Math.sin(t * 8)) * 1.2 : 0) : Math.sin(ph + (sd > 0 ? Math.PI : 0)) * 0.5;
        const fx = sd * 8 + Math.sin(a) * 40;
        const fy = -44 + Math.cos(a) * 40;
        limb(ctx, [
          [sd * 8, -44],
          [fx, fy],
        ], 9, C.xred, C.white);
        ctx.fillStyle = GREEN;
        ctx.beginPath();
        ctx.moveTo(fx - 6, fy - 4);
        ctx.quadraticCurveTo(fx + 18, fy + 6, fx + 18, fy - 10);
        ctx.lineTo(fx + 8, fy + 4);
        ctx.lineTo(fx - 6, fy + 4);
        ctx.closePath();
        ctx.fill();
      }
      // 上着
      ctx.beginPath();
      ctx.moveTo(-16, -104);
      ctx.lineTo(16, -104);
      ctx.lineTo(30, -46);
      for (let k = 0; k < 5; k++) ctx.lineTo(24 - k * 12, -40 + (k % 2 ? 0 : 8) - 8);
      ctx.lineTo(-30, -46);
      ctx.closePath();
      ctx.fillStyle = GREEN;
      HW.glow(ctx, C.xgreen, 14);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, OL, 3);
      ctx.fillStyle = '#2a1408';
      ctx.fillRect(-24, -64, 48, 7);
      ctx.fillStyle = C.gold;
      ctx.fillRect(-5, -66, 10, 11);
      // 腕
      for (const sd of [-1, 1]) {
        let a;
        if (toss || dance) a = -1.3 + (dance ? Math.sin(t * 8 + sd) * 0.5 : 0);
        else a = 0.9 + Math.sin(ph + (sd > 0 ? 0 : Math.PI)) * 0.4;
        const hx = sd * 14 + Math.cos(a) * 34 * sd;
        const hy = -96 + Math.sin(a) * 34;
        limb(ctx, [
          [sd * 14, -96],
          [hx, hy],
        ], 9, GREEN, OL);
        disc(ctx, hx, hy, 5.5, '#ffd8c0');
      }
      // 投げたプレゼント
      if (toss && e.gift > 0) {
        const gy = -150 - e.gift * 220;
        ctx.save();
        ctx.translate(0, gy);
        ctx.rotate(e.stateT * 8);
        ctx.fillStyle = C.xred;
        HW.glow(ctx, C.xred, 14);
        ctx.fillRect(-16, -16, 32, 32);
        HW.noGlow(ctx);
        ctx.fillStyle = C.gold;
        ctx.fillRect(-4, -16, 8, 32);
        ctx.fillRect(-16, -4, 32, 8);
        ctx.restore();
      }
      // えり
      ctx.fillStyle = C.xred;
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) ctx.lineTo(-20 + k * 6.6, -104 + (k % 2 ? 10 : 0));
      ctx.lineTo(20, -110);
      ctx.lineTo(-20, -110);
      ctx.fill();
      // 頭
      ctx.fillStyle = '#ffd8c0';
      ctx.beginPath();
      ctx.moveTo(-14, -128);
      ctx.lineTo(-30, -142);
      ctx.lineTo(-12, -136);
      ctx.fill();
      disc(ctx, 2, -128, 19, '#ffd8c0', '#ffffff', 2);
      eye(ctx, 8, -130, 2.8, e, t);
      ctx.fillStyle = 'rgba(255,90,120,0.7)';
      ctx.beginPath();
      ctx.arc(13, -121, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7a2a1a';
      ctx.lineWidth = HW.lw(2);
      ctx.beginPath();
      ctx.arc(10, -122, 5, 0.3, Math.PI - 0.6);
      ctx.stroke();
      // 帽子
      const sw = Math.sin(t * 6) * 6 - e.vx * 0.04 * e.facing;
      ctx.beginPath();
      ctx.moveTo(-18, -138);
      ctx.lineTo(22, -138);
      ctx.quadraticCurveTo(8, -170, -26 - sw, -176);
      ctx.closePath();
      ctx.fillStyle = GREEN;
      ctx.fill();
      HW.outline(ctx, OL, 2.5);
      ctx.fillStyle = C.xred;
      ctx.fillRect(-19, -142, 42, 8);
      HW.glow(ctx, C.gold, 12);
      disc(ctx, -28 - sw, -176, 6, C.gold);
      HW.noGlow(ctx);
    },
  };

  // =====================================================================
  // プレゼント箱（跳ねる・ふたが開く）
  // =====================================================================
  const GIFT_COLORS = [
    ['#ff4646', '#ffd84a'],
    ['#2ee06a', '#ff4646'],
    ['#4aa8ff', '#ffffff'],
    ['#d070ff', '#ffd84a'],
    ['#ffd84a', '#ff4646'],
  ];
  defs.present = {
    label: 'プレゼント箱',
    cat: 'ground',
    gravity: true,
    w: 110,
    h: 110,
    box: [0.85, 0.85],
    initial: 'idle',
    init(e) {
      e.spinOnLeap = true;
      e.col = GIFT_COLORS[Math.floor(Math.random() * GIFT_COLORS.length)];
      e.lid = 0;
    },
    states: {
      idle: {
        enter(e) {
          e.stateDur = rand(1, 2.5);
        },
        update(e, w) {
          e.vx = 0;
          if (e.stateT > e.stateDur) e.fsm.set(wpick({ hop: 4, open: 1.5, bigjump: 1, turn: 1, leap: 1.3 * hasOtherZone(e, w) }));
        },
      },
      hop: {
        enter(e) {
          e.hops = randi(3, 6);
        },
        update(e, w) {
          if (e.onGround && e.stateT > 0.05) {
            if (e.hitWall === e.facing || !w.physics.isFree(e, e.x + e.facing * 20, e.y - 2)) {
              if (canJump(e, w, 220)) return e.fsm.set('bigjump');
              return e.fsm.set('turn');
            }
            if (e.hops-- <= 0) return e.fsm.set('idle');
            e.vy = -600;
            e.vx = e.facing * 170 * e.speed;
            e.sq = -0.3;
            e.stateT = 0;
            w.sfx(e, 'boing', { gain: 0.4, cooldown: 0.1 });
          }
        },
      },
      bigjump: {
        enter(e, w) {
          e.vy = -1200;
          e.vx = e.facing * 150 * e.speed;
          e.sq = -0.4;
          w.sfx(e, 'boing');
        },
        update(e) {
          e.rot = Math.min(1, e.stateT / 0.9) * Math.PI * 2 * e.facing;
          if (e.stateT > 0.1 && e.onGround) {
            e.rot = 0;
            e.fsm.set('idle');
          }
        },
        exit(e) {
          e.rot = 0;
        },
      },
      // ふたがポンと開いて紙吹雪
      open: {
        enter(e, w) {
          e.vx = 0;
          w.sfx(e, 'pop');
        },
        update(e, w, dt) {
          const t = e.stateT;
          e.vx = 0;
          e.lid = t < 0.25 ? t / 0.25 : t < 1.6 ? 1 : Math.max(0, 1 - (t - 1.6) / 0.3);
          if (t > 0.2 && t < 0.9 && chance(dt * 50)) w.particle(e.x, e.y - 90 * e.scale, chance(0.5) ? 'confetti' : 'gold');
          if (t > 0.25 && t - dt <= 0.25) w.sfx(e, 'chime', { gain: 0.6 });
          if (t > 2) e.fsm.set('idle');
        },
        exit(e) {
          e.lid = 0;
        },
      },
      turn: S.turn('hop', 0.3),
      leap: S.leap('open'),
    },
    draw(ctx, e, t) {
      const sq = e.sq || 0;
      const [BOX, RIB] = e.col;
      const wob = e.fsm.name === 'idle' ? Math.sin(t * 5) * 0.05 : 0;
      ctx.scale(1 + sq * 0.6, 1 - sq * 0.6);
      ctx.translate(0, -45);
      ctx.rotate((e.rot || 0) + wob);
      ctx.translate(0, 45);
      // 中の光
      if (e.lid > 0) {
        ctx.save();
        ctx.globalAlpha *= e.lid;
        const g = ctx.createRadialGradient(0, -80, 0, 0, -80, 120);
        g.addColorStop(0, 'rgba(255,240,160,0.9)');
        g.addColorStop(1, 'rgba(255,200,60,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-40, -80);
        ctx.lineTo(-90, -220);
        ctx.lineTo(90, -220);
        ctx.lineTo(40, -80);
        ctx.fill();
        ctx.restore();
      }
      // 箱
      ctx.beginPath();
      ctx.rect(-44, -80, 88, 80);
      ctx.fillStyle = BOX;
      HW.glow(ctx, BOX, 24);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, C.white, 3);
      ctx.fillStyle = RIB;
      ctx.fillRect(-8, -80, 16, 80);
      // ふた
      ctx.save();
      ctx.translate(-50, -80);
      ctx.translate(0, -e.lid * 50);
      ctx.rotate(-e.lid * 0.7);
      ctx.beginPath();
      ctx.rect(0, -20, 100, 20);
      ctx.fillStyle = BOX;
      ctx.fill();
      HW.outline(ctx, C.white, 3);
      ctx.fillStyle = RIB;
      ctx.fillRect(42, -20, 16, 20);
      // リボン
      ctx.beginPath();
      ctx.ellipse(36, -30, 16, 10, 0.4, 0, Math.PI * 2);
      ctx.ellipse(64, -30, 16, 10, -0.4, 0, Math.PI * 2);
      ctx.fillStyle = RIB;
      HW.glow(ctx, RIB, 14);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, C.white, 2);
      disc(ctx, 50, -24, 7, RIB, C.white, 2);
      ctx.restore();
      // 目（いたずらっぽく）
      if (e.lid > 0.3) {
        HW.glow(ctx, C.gold, 10);
        ctx.fillStyle = C.gold;
        ctx.beginPath();
        ctx.ellipse(-12, -96 - e.lid * 10, 5, 7, 0, 0, Math.PI * 2);
        ctx.ellipse(12, -96 - e.lid * 10, 5, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        HW.noGlow(ctx);
      }
    },
  };

  // travel ステートの update を他から再利用できるよう公開
  S._travelUpdate = S.travel('').update;

  HW.characters = defs;
})();
