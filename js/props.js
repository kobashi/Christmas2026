// 静的オブジェクト（アイドルアニメーション付き）— クリスマス版
//  原点=足元中央。params はエディタで編集できる追加パラメータ
(function () {
  const HW = window.HW;
  const C = HW.C;
  const { rand, chance } = HW.util;
  const hs = HW.util.hash;

  const defs = {};
  const P = (p) => p.params || {};

  // 電球の色（点滅用）
  const BULBS = ['#ff2238', '#ffd23f', '#19e05a', '#3df2ff', '#ff2bd6', '#ffffff'];
  function bulb(ctx, x, y, r, col, on) {
    ctx.save();
    ctx.globalAlpha *= 0.35 + 0.65 * on;
    HW.glow(ctx, col, 18 * on);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // 電球の点滅パターン（mode 0:ランダム 1:流れる 2:全体で呼吸）
  function blink(t, i, seed, mode) {
    if (mode === 1) return 0.5 + 0.5 * Math.sin(t * 5 - i * 0.7);
    if (mode === 2) return 0.55 + 0.45 * Math.sin(t * 2);
    return Math.sin(t * (1.5 + hs(i + seed * 50) * 2.5) + hs(i * 3 + seed) * 10) > -0.2 ? 1 : 0.15;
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
  function snowflake(ctx, x, y, r) {
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI + Math.PI / 6;
      const dx = Math.cos(a) * r;
      const dy = Math.sin(a) * r;
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
      for (const s of [-1, 1]) {
        const mx = x + dx * 0.55 * s;
        const my = y + dy * 0.55 * s;
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(a + 0.7 * s * -1) * r * 0.35 * s, my + Math.sin(a + 0.7 * s * -1) * r * 0.35 * s);
        ctx.moveTo(mx, my);
        ctx.lineTo(mx + Math.cos(a - 0.7 * s * -1) * r * 0.35 * s, my + Math.sin(a - 0.7 * s * -1) * r * 0.35 * s);
      }
    }
    ctx.stroke();
  }
  HW.drawSnowflake = snowflake;

  // ===================== 小物 =====================

  defs.xmastree = {
    label: 'クリスマスツリー',
    w: 260,
    h: 400,
    params: { fill: '#0b7a32', rim: '#7dffa8', mode: 0 },
    draw(ctx, p, t) {
      const pr = P(p);
      const mode = Number(pr.mode) || 0;
      // 幹と鉢
      ctx.fillStyle = '#6a3a14';
      ctx.fillRect(-16, -50, 32, 30);
      ctx.beginPath();
      ctx.moveTo(-44, -26);
      ctx.lineTo(44, -26);
      ctx.lineTo(34, 0);
      ctx.lineTo(-34, 0);
      ctx.closePath();
      ctx.fillStyle = C.xred;
      ctx.fill();
      HW.outline(ctx, C.gold, 3);
      // 葉（3 段）
      const tiers = [
        [-40, 125, 110],
        [-140, 100, 100],
        [-230, 72, 95],
      ];
      for (const [y, hw, h] of tiers) {
        ctx.beginPath();
        ctx.moveTo(0, y - h - 20);
        ctx.lineTo(hw, y);
        for (let k = 0; k < 6; k++) ctx.quadraticCurveTo(hw - (k + 0.5) * (hw / 3), y + 14, hw - (k + 1) * (hw / 3), y);
        ctx.closePath();
        ctx.fillStyle = pr.fill || '#0b7a32';
        HW.glow(ctx, C.xgreen, 14);
        ctx.fill();
        HW.noGlow(ctx);
        HW.outline(ctx, pr.rim || '#7dffa8', 3);
      }
      // ガーランド
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 3;
      for (const [y0, y1, w] of [
        [-300, -250, 60],
        [-215, -160, 90],
        [-120, -65, 115],
      ]) {
        ctx.beginPath();
        ctx.moveTo(-w * 0.6, y0 + 10);
        ctx.quadraticCurveTo(0, y1 + 30, w * 0.9, y1);
        ctx.stroke();
      }
      // 電球
      let i = 0;
      for (const [y, hw] of [
        [-260, 50],
        [-180, 80],
        [-100, 110],
        [-50, 120],
      ]) {
        const n = Math.round(hw / 22);
        for (let k = 0; k < n; k++) {
          const x = -hw * 0.8 + (k / Math.max(1, n - 1)) * hw * 1.6;
          const yy = y + (hs(i * 7.1) - 0.5) * 24;
          bulb(ctx, x, yy, 6, BULBS[i % BULBS.length], blink(t, i, p.seed, mode));
          i++;
        }
      }
      // 星
      ctx.save();
      ctx.translate(0, -352);
      ctx.rotate(Math.sin(t * 1.2) * 0.06);
      HW.glow(ctx, C.gold, 35 + 15 * Math.sin(t * 3));
      ctx.fillStyle = C.gold;
      star(ctx, 0, 0, 30);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, '#fff6c0', 2);
      ctx.restore();
    },
  };

  defs.candle = {
    label: 'ろうそく',
    w: 40,
    h: 130,
    draw(ctx, p, t) {
      ctx.fillStyle = '#fff3d6';
      ctx.fillRect(-14, -90, 28, 90);
      ctx.fillStyle = C.xred;
      ctx.fillRect(-14, -60, 28, 8);
      ctx.beginPath();
      ctx.ellipse(-6, 0, 22, 8, 0, Math.PI, 0);
      ctx.ellipse(10, -2, 16, 6, 0, Math.PI, 0);
      ctx.fillStyle = C.xgreen;
      ctx.fill();
      ctx.fillStyle = C.xred;
      ctx.beginPath();
      ctx.arc(2, -6, 5, 0, Math.PI * 2);
      ctx.arc(-6, -4, 5, 0, Math.PI * 2);
      ctx.fill();
      const fl = Math.sin(t * 17 + p.seed * 7) * 0.15 + Math.sin(t * 31) * 0.08;
      ctx.save();
      ctx.translate(0, -94);
      ctx.scale(1 + fl * 0.5, 1 + fl);
      ctx.beginPath();
      ctx.moveTo(0, -36);
      ctx.quadraticCurveTo(14, -10, 0, 2);
      ctx.quadraticCurveTo(-14, -10, 0, -36);
      HW.glow(ctx, C.orange, 45);
      ctx.fillStyle = C.yellow;
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, -6, 4, 8, 0, 0, Math.PI * 2);
      ctx.fillStyle = C.white;
      ctx.fill();
      HW.noGlow(ctx);
      ctx.restore();
    },
  };

  defs.candycane = {
    label: 'キャンディケイン',
    w: 80,
    h: 200,
    draw(ctx, p, t) {
      ctx.rotate(Math.sin(t * 1.5 + p.seed * 5) * 0.05);
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -150);
        ctx.arc(-26, -150, 26, 0, Math.PI, true);
        ctx.lineTo(-52, -132);
      };
      ctx.lineCap = 'round';
      path();
      ctx.strokeStyle = C.white;
      ctx.lineWidth = 22;
      HW.glow(ctx, C.xred, 18);
      ctx.stroke();
      HW.noGlow(ctx);
      // しま
      ctx.save();
      path();
      ctx.lineWidth = 22;
      ctx.strokeStyle = C.xred;
      ctx.setLineDash([12, 14]);
      ctx.lineDashOffset = -t * 12;
      ctx.lineCap = 'butt';
      ctx.stroke();
      ctx.restore();
    },
  };

  defs.wreath = {
    label: 'リース',
    w: 180,
    h: 200,
    draw(ctx, p, t) {
      ctx.translate(0, -100);
      ctx.rotate(Math.sin(t * 0.9 + p.seed * 4) * 0.03);
      const n = 26;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        ctx.save();
        ctx.translate(Math.cos(a) * 62, Math.sin(a) * 62);
        ctx.rotate(a + (k % 2 ? 0.6 : -0.6));
        ctx.beginPath();
        ctx.ellipse(0, 0, 26, 11, 0, 0, Math.PI * 2);
        ctx.fillStyle = k % 2 ? '#0f8a3a' : '#0a6a2c';
        ctx.fill();
        HW.outline(ctx, '#7dffa8', 1.5);
        ctx.restore();
      }
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + 0.3;
        const on = blink(t, k, p.seed, 0);
        bulb(ctx, Math.cos(a) * 62, Math.sin(a) * 62, 6, k % 2 ? C.xred : C.gold, on);
      }
      // リボン
      ctx.fillStyle = C.xred;
      HW.glow(ctx, C.xred, 18);
      ctx.beginPath();
      ctx.ellipse(-22, 66, 24, 13, 0.4, 0, Math.PI * 2);
      ctx.ellipse(22, 66, 24, 13, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, 70);
      ctx.lineTo(-22 + Math.sin(t * 2) * 3, 112);
      ctx.lineTo(-8, 106);
      ctx.lineTo(0, 74);
      ctx.lineTo(8, 106);
      ctx.lineTo(22 + Math.sin(t * 2 + 1) * 3, 112);
      ctx.lineTo(6, 70);
      ctx.fill();
      HW.noGlow(ctx);
      ctx.beginPath();
      ctx.arc(0, 68, 9, 0, Math.PI * 2);
      ctx.fill();
      HW.outline(ctx, C.gold, 2);
    },
  };

  defs.stocking = {
    label: 'くつした',
    w: 90,
    h: 150,
    params: { color: '#ff2238' },
    draw(ctx, p, t) {
      const col = P(p).color || C.xred;
      ctx.translate(0, -150);
      ctx.rotate(Math.sin(t * 1.1 + p.seed * 6) * 0.05);
      ctx.beginPath();
      ctx.moveTo(-24, 24);
      ctx.lineTo(-24, 100);
      ctx.quadraticCurveTo(-24, 140, 10, 140);
      ctx.lineTo(34, 140);
      ctx.quadraticCurveTo(56, 136, 52, 114);
      ctx.quadraticCurveTo(48, 98, 24, 96);
      ctx.lineTo(24, 24);
      ctx.closePath();
      ctx.fillStyle = col;
      HW.glow(ctx, col, 18);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, C.white, 3);
      ctx.fillStyle = C.snow;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-32, 0, 64, 28, 10) : ctx.rect(-32, 0, 64, 28);
      ctx.fill();
      // 雪の結晶模様
      ctx.strokeStyle = C.white;
      ctx.lineWidth = 2;
      snowflake(ctx, 0, 66, 12);
      // のぞいているキャンディ
      ctx.strokeStyle = C.xred;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(14, 2);
      ctx.lineTo(14, -20);
      ctx.arc(6, -20, 8, 0, Math.PI, true);
      ctx.stroke();
    },
  };

  defs.ornament = {
    label: 'オーナメント（吊り下げ）',
    w: 80,
    h: 220,
    params: { color: '#ff2238', length: 120 },
    draw(ctx, p, t) {
      const col = P(p).color || C.xred;
      const len = Number(P(p).length) || 120;
      // 原点を吊り下げ点とし、下に揺れる
      ctx.translate(0, -220);
      ctx.rotate(Math.sin(t * 1.3 + p.seed * 7) * 0.12);
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, len);
      ctx.stroke();
      ctx.fillStyle = C.gold;
      ctx.fillRect(-9, len, 18, 12);
      ctx.beginPath();
      ctx.arc(0, len + 44, 34, 0, Math.PI * 2);
      ctx.fillStyle = col;
      HW.glow(ctx, col, 30);
      ctx.fill();
      HW.noGlow(ctx);
      HW.outline(ctx, C.white, 2.5);
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-32, len + 44);
      for (let k = 0; k <= 8; k++) ctx.lineTo(-32 + k * 8, len + 44 + (k % 2 ? -7 : 7));
      ctx.stroke();
      // ハイライト
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.ellipse(-12, len + 30, 7, 11, -0.5, 0, Math.PI * 2);
      ctx.fill();
    },
  };

  defs.lamppost = {
    label: '街灯',
    w: 100,
    h: 420,
    params: { light: '#ffd27a' },
    draw(ctx, p, t) {
      const light = P(p).light || '#ffd27a';
      ctx.fillStyle = '#20283c';
      ctx.fillRect(-9, -340, 18, 340);
      ctx.fillRect(-26, -20, 52, 20);
      ctx.beginPath();
      ctx.rect(-9, -340, 18, 340);
      HW.outline(ctx, '#8fa8ff', 2);
      // 灯り
      const f = 0.85 + 0.15 * Math.sin(t * 7 + p.seed * 5) * Math.sin(t * 2.3);
      const g = ctx.createRadialGradient(0, -370, 0, 0, -370, 160);
      g.addColorStop(0, `rgba(255,220,140,${0.45 * f})`);
      g.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-160, -530, 320, 320);
      ctx.beginPath();
      ctx.moveTo(-26, -340);
      ctx.lineTo(26, -340);
      ctx.lineTo(34, -395);
      ctx.lineTo(-34, -395);
      ctx.closePath();
      ctx.fillStyle = light;
      HW.glow(ctx, light, 40 * f);
      ctx.fill();
      HW.noGlow(ctx);
      ctx.fillStyle = '#20283c';
      ctx.beginPath();
      ctx.moveTo(-44, -395);
      ctx.lineTo(44, -395);
      ctx.lineTo(0, -425);
      ctx.closePath();
      ctx.fill();
      // 積もった雪
      ctx.fillStyle = C.snow;
      ctx.beginPath();
      ctx.ellipse(0, -412, 32, 9, 0, Math.PI, 0);
      ctx.fill();
      // リボン
      ctx.fillStyle = C.xred;
      ctx.beginPath();
      ctx.ellipse(-12, -300, 12, 7, 0.5, 0, Math.PI * 2);
      ctx.ellipse(12, -300, 12, 7, -0.5, 0, Math.PI * 2);
      ctx.fill();
    },
  };

  defs.giftpile = {
    label: 'プレゼントの山',
    w: 260,
    h: 170,
    draw(ctx, p, t) {
      const box = (x, y, w, h, col, rib, rot) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.rect(-w / 2, -h, w, h);
        ctx.fillStyle = col;
        HW.glow(ctx, col, 14);
        ctx.fill();
        HW.noGlow(ctx);
        HW.outline(ctx, C.white, 2.5);
        ctx.fillStyle = rib;
        ctx.fillRect(-6, -h, 12, h);
        ctx.fillRect(-w / 2, -h * 0.55, w, 10);
        ctx.beginPath();
        ctx.ellipse(-10, -h - 6, 12, 7, 0.4, 0, Math.PI * 2);
        ctx.ellipse(10, -h - 6, 12, 7, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      const wob = Math.sin(t * 3 + p.seed * 4) * 0.02;
      box(-70, 0, 100, 80, '#ff2238', '#ffd23f', 0);
      box(50, 0, 120, 70, '#12b84a', '#ff2238', 0);
      box(110, 0, 50, 50, '#2a6bff', '#ffffff', 0);
      box(-40, -80, 70, 60, '#b84aff', '#ffd23f', -0.08 + wob);
      box(40, -70, 60, 50, '#ffd23f', '#ff2238', 0.1 - wob);
    },
  };

  defs.banner = {
    label: 'テキスト（看板）',
    w: 900,
    h: 160,
    params: { text: 'MERRY CHRISTMAS', color: '#ffd23f' },
    draw(ctx, p, t) {
      const col = P(p).color || C.gold;
      const text = P(p).text || '';
      const pulse = 0.75 + 0.25 * Math.sin(t * 2.5);
      ctx.font = '700 120px "Mountains of Christmas", Georgia, "Times New Roman", serif';
      ctx.textBaseline = 'alphabetic';
      const chars = [...text];
      const total = ctx.measureText(text).width;
      let x = -total / 2;
      for (let i = 0; i < chars.length; i++) {
        const cw = ctx.measureText(chars[i]).width;
        const y = -40 + Math.sin(t * 3 + i * 0.5) * 8;
        HW.glow(ctx, col, 35 * pulse);
        ctx.fillStyle = col;
        ctx.textAlign = 'left';
        ctx.fillText(chars[i], x, y);
        HW.noGlow(ctx);
        if (HW.renderOpts.outline) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = C.white;
          ctx.strokeText(chars[i], x, y);
        }
        // 文字の上でまたたく小さな星
        if (chars[i] !== ' ' && Math.sin(t * 2 + i * 2.3) > 0.93) {
          ctx.fillStyle = C.white;
          HW.glow(ctx, C.white, 14);
          star(ctx, x + cw * 0.7, y - 80, 9, 4, 0.3);
          ctx.fill();
          HW.noGlow(ctx);
        }
        x += cw;
      }
    },
  };

  // ===================== 背景オブジェクト =====================
  //  stretch: true のものは「横幅」(sx) を伸縮しても絵が歪まず、横に描き足される

  defs.moon = {
    label: '月',
    bg: true,
    w: 280,
    h: 280,
    params: { color: '#fff6dc' },
    draw(ctx, p, t) {
      const col = P(p).color || '#fff6dc';
      ctx.beginPath();
      ctx.arc(0, -140, 130, 0, Math.PI * 2);
      HW.glow(ctx, col, 80);
      ctx.fillStyle = col;
      ctx.fill();
      HW.noGlow(ctx);
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      [
        [-40, -170, 28],
        [30, -110, 20],
        [45, -190, 14],
        [-20, -90, 12],
      ].forEach(([x, y, r]) => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });
    },
  };

  defs.bigstar = {
    label: '大きな星',
    bg: true,
    w: 260,
    h: 260,
    params: { color: '#fff3b0' },
    draw(ctx, p, t) {
      const col = P(p).color || '#fff3b0';
      ctx.translate(0, -130);
      // 光芒
      ctx.save();
      ctx.rotate(t * 0.05);
      for (let k = 0; k < 8; k++) {
        ctx.rotate(Math.PI / 4);
        const len = (k % 2 ? 160 : 260) * (0.85 + 0.15 * Math.sin(t * 2 + k));
        const g = ctx.createLinearGradient(0, 0, 0, -len);
        g.addColorStop(0, 'rgba(255,245,200,0.55)');
        g.addColorStop(1, 'rgba(255,245,200,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(0, -len);
        ctx.lineTo(10, 0);
        ctx.fill();
      }
      ctx.restore();
      HW.glow(ctx, col, 70);
      ctx.fillStyle = col;
      star(ctx, 0, 0, 60, 4, 0.28);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fillStyle = C.white;
      ctx.fill();
      HW.noGlow(ctx);
    },
  };

  defs.hills = {
    label: '雪の地面・丘',
    bg: true,
    stretch: true,
    w: 1920,
    h: 300,
    params: { fill: '#dfeeff', rim: '#ffffff', wave: 40, shape: 1 },
    draw(ctx, p, t) {
      const W = this.w * (p.sx || 1);
      const amp = Number(P(p).wave) || 0;
      const sd = Number(P(p).shape) || 1;
      const yAt = (x) => -(this.h - amp) - Math.sin(x / 300 + sd) * amp - Math.sin(x / 120 + sd * 2) * amp * 0.25;
      ctx.beginPath();
      ctx.moveTo(-W / 2, 0);
      for (let x = 0; x <= W + 1; x += 30) ctx.lineTo(-W / 2 + x, yAt(x));
      ctx.lineTo(W / 2, 0);
      ctx.closePath();
      const fill = P(p).fill || '#dfeeff';
      const g = ctx.createLinearGradient(0, -this.h - amp, 0, 0);
      g.addColorStop(0, fill);
      g.addColorStop(1, shade(fill, 0.55));
      ctx.fillStyle = g;
      ctx.fill();
      if (P(p).rim && P(p).rim !== '#000000') {
        ctx.beginPath();
        for (let x = 0; x <= W + 1; x += 30) {
          if (x === 0) ctx.moveTo(-W / 2 + x, yAt(x));
          else ctx.lineTo(-W / 2 + x, yAt(x));
        }
        HW.glow(ctx, P(p).rim, 10);
        HW.outline(ctx, P(p).rim, 3);
        HW.noGlow(ctx);
      }
      // 雪面のきらめき
      ctx.fillStyle = C.white;
      const n = Math.round(30 * (p.sx || 1));
      for (let i = 0; i < n; i++) {
        const x = hs(i * 3.3 + sd) * W;
        const y = yAt(x) + 12 + hs(i * 5.7) * (this.h - amp) * 0.8;
        const a = Math.sin(t * 2 + i * 1.7);
        if (a < 0.6) continue;
        ctx.globalAlpha = (a - 0.6) / 0.4;
        ctx.beginPath();
        ctx.arc(-W / 2 + x, Math.min(-4, y), 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  };

  // 色を暗くする
  function shade(hex, k) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const r = Math.round(((n >> 16) & 255) * k);
    const g = Math.round(((n >> 8) & 255) * k);
    const b = Math.round((n & 255) * k);
    return `rgb(${r},${g},${b})`;
  }

  defs.tree = {
    label: '冬の木',
    bg: true,
    w: 280,
    h: 400,
    params: { fill: '#1a1428', rim: '#bff6ff', shape: 1 },
    draw(ctx, p, t) {
      const pr = P(p);
      const shape = Number(pr.shape) || 1;
      const sway = Math.sin(t * 0.7 + p.seed * 5) * 0.02;
      const branch = (len, ang, wd, depth) => {
        ctx.save();
        ctx.rotate(ang + sway * (4 - depth));
        ctx.beginPath();
        ctx.moveTo(-wd / 2, 0);
        ctx.quadraticCurveTo(-wd * 0.2, -len * 0.5, -wd * 0.1, -len);
        ctx.lineTo(wd * 0.1, -len);
        ctx.quadraticCurveTo(wd * 0.3, -len * 0.5, wd / 2, 0);
        ctx.closePath();
        ctx.fillStyle = pr.fill || '#1a1428';
        ctx.fill();
        HW.outline(ctx, pr.rim || C.ice, 2.5);
        // 枝に積もった雪
        ctx.fillStyle = C.snow;
        ctx.beginPath();
        ctx.ellipse(-wd * 0.15, -len * 0.55, wd * 0.35, Math.max(2, wd * 0.12), -0.2, Math.PI, 0);
        ctx.fill();
        if (depth > 0) {
          ctx.translate(0, -len);
          const k = hs(depth * 13 + shape * 100 + len);
          branch(len * 0.68, -0.5 - k * 0.3, wd * 0.6, depth - 1);
          branch(len * 0.6, 0.45 + k * 0.35, wd * 0.55, depth - 1);
        }
        ctx.restore();
      };
      branch(170, 0, 46, 4);
    },
  };

  defs.pines = {
    label: 'もみの木（列）',
    bg: true,
    stretch: true,
    w: 1920,
    h: 420,
    params: { fill: '#062a18', rim: '#7dffa8', count: 9, lights: 1 },
    draw(ctx, p, t) {
      const pr = P(p);
      const W = this.w * (p.sx || 1);
      const n = Math.max(1, Math.round((Number(pr.count) || 9) * (p.sx || 1)));
      const lights = Number(pr.lights) || 0;
      const list = [];
      for (let i = 0; i < n; i++) list.push({ i, x: -W / 2 + (i + 0.5) * (W / n) + (hs(i + 4) - 0.5) * 80, s: 0.55 + hs(i * 3 + 1) * 0.45 });
      list.sort((a, b) => a.s - b.s);
      for (const q of list) {
        const h = this.h * q.s;
        const bw = h * 0.36;
        ctx.save();
        ctx.translate(q.x, 0);
        ctx.fillStyle = '#2a1408';
        ctx.fillRect(-bw * 0.08, -h * 0.12, bw * 0.16, h * 0.12);
        for (let k = 0; k < 4; k++) {
          const y = -h * 0.1 - k * h * 0.2;
          const w = bw * (1 - k * 0.2);
          ctx.beginPath();
          ctx.moveTo(-w, y);
          ctx.lineTo(0, y - h * 0.34);
          ctx.lineTo(w, y);
          ctx.closePath();
          ctx.fillStyle = pr.fill || '#062a18';
          ctx.fill();
          HW.outline(ctx, pr.rim || '#7dffa8', 2);
          // 雪
          ctx.fillStyle = C.snow;
          ctx.beginPath();
          ctx.moveTo(-w * 0.9, y - 2);
          ctx.quadraticCurveTo(-w * 0.5, y - h * 0.08, 0, y - h * 0.3);
          ctx.quadraticCurveTo(w * 0.3, y - h * 0.1, w * 0.9, y - 2);
          ctx.quadraticCurveTo(w * 0.3, y - h * 0.06, 0, y - h * 0.14);
          ctx.quadraticCurveTo(-w * 0.3, y - h * 0.04, -w * 0.9, y - 2);
          ctx.globalAlpha = 0.85;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        if (lights) {
          for (let k = 0; k < 10; k++) {
            const yy = -h * 0.15 - hs(k * 2.1 + q.i) * h * 0.65;
            const ww = bw * (1 + (yy / h) * 1.1);
            const xx = (hs(k * 5.3 + q.i * 9) - 0.5) * 2 * ww * 0.8;
            bulb(ctx, xx, yy, 3.5 * q.s + 1, BULBS[(k + q.i) % 5], blink(t, k + q.i * 10, p.seed, 0));
          }
        }
        ctx.restore();
      }
    },
  };

  defs.town = {
    label: '街並み（列）',
    bg: true,
    stretch: true,
    w: 1920,
    h: 520,
    params: { fill: '#141c34', rim: '#8fb4ff', light: '#ffc861' },
    draw(ctx, p, t) {
      const pr = P(p);
      const W = this.w * (p.sx || 1);
      const fill = pr.fill || '#141c34';
      const light = pr.light || '#ffc861';
      let x = -W / 2;
      let i = 0;
      while (x < W / 2) {
        const bw = 140 + hs(i * 3.1) * 120;
        const bh = 220 + hs(i * 7.3) * 280;
        const roof = hs(i * 1.9) > 0.45;
        const x1 = Math.min(W / 2, x + bw);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, -bh);
        if (roof) ctx.lineTo((x + x1) / 2, -bh - 70);
        ctx.lineTo(x1, -bh);
        ctx.lineTo(x1, 0);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        HW.outline(ctx, pr.rim || '#8fb4ff', 2.5);
        // 屋根の雪
        ctx.fillStyle = C.snow;
        ctx.beginPath();
        if (roof) {
          ctx.moveTo(x - 4, -bh + 2);
          ctx.lineTo((x + x1) / 2, -bh - 74);
          ctx.lineTo(x1 + 4, -bh + 2);
          ctx.lineTo(x1 - 6, -bh + 8);
          ctx.lineTo((x + x1) / 2, -bh - 60);
          ctx.lineTo(x + 6, -bh + 8);
        } else {
          ctx.rect(x - 4, -bh - 8, x1 - x + 8, 12);
        }
        ctx.fill();
        // 窓
        const cols = Math.max(1, Math.floor((x1 - x - 20) / 44));
        const rows = Math.max(1, Math.floor((bh - 60) / 70));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const k = i * 100 + r * 10 + c;
            if (hs(k * 1.3) < 0.3) continue;
            const wx = x + 18 + c * 44 + (x1 - x - 20 - cols * 44) / 2;
            const wy = -bh + 40 + r * 70;
            const on = Math.sin(t * 0.2 + hs(k) * 20) > -0.8;
            ctx.save();
            ctx.globalAlpha = on ? 0.9 : 0.15;
            HW.glow(ctx, light, on ? 16 : 0);
            ctx.fillStyle = light;
            ctx.fillRect(wx, wy, 24, 34);
            ctx.restore();
            ctx.fillStyle = fill;
            ctx.fillRect(wx + 11, wy, 2, 34);
            ctx.fillRect(wx, wy + 15, 24, 2);
          }
        }
        // 軒先の電飾
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 4, -bh + 14);
        ctx.quadraticCurveTo((x + x1) / 2, -bh + 34, x1 - 4, -bh + 14);
        ctx.stroke();
        for (let k = 0; k < 7; k++) {
          const u = (k + 0.5) / 7;
          const bx = x + 4 + u * (x1 - x - 8);
          const by = -bh + 14 + 4 * u * (1 - u) * 20;
          bulb(ctx, bx, by, 3.5, BULBS[(k + i) % 5], blink(t, k + i * 7, p.seed, 1));
        }
        x = x1 + 6;
        i++;
      }
    },
  };

  defs.house = {
    label: 'サンタの家',
    bg: true,
    w: 560,
    h: 480,
    params: { fill: '#5a1a1a', rim: '#ffb0a0', light: '#ffc861' },
    update(p, w, dt) {
      // 煙突の煙
      if (chance(dt * 3)) w.particle(p.x + (p.facing || 1) * 150 * p.scale, p.y - 450 * p.scale, 'smoke', p.scale);
    },
    draw(ctx, p, t) {
      const pr = P(p);
      const fill = pr.fill || '#5a1a1a';
      const light = pr.light || '#ffc861';
      // 煙突
      ctx.fillStyle = '#3a2a2a';
      ctx.fillRect(120, -440, 60, 140);
      ctx.beginPath();
      ctx.rect(120, -440, 60, 140);
      HW.outline(ctx, pr.rim || '#ffb0a0', 2);
      ctx.fillStyle = C.snow;
      ctx.fillRect(112, -452, 76, 14);
      // 壁
      ctx.beginPath();
      ctx.rect(-220, -260, 440, 260);
      ctx.fillStyle = fill;
      ctx.fill();
      HW.outline(ctx, pr.rim || '#ffb0a0', 3);
      // 丸太の線
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 3;
      for (let y = -240; y < 0; y += 26) {
        ctx.beginPath();
        ctx.moveTo(-220, y);
        ctx.lineTo(220, y);
        ctx.stroke();
      }
      // 屋根
      ctx.beginPath();
      ctx.moveTo(-270, -250);
      ctx.lineTo(0, -420);
      ctx.lineTo(270, -250);
      ctx.closePath();
      ctx.fillStyle = '#2a1414';
      ctx.fill();
      ctx.fillStyle = C.snow;
      ctx.beginPath();
      ctx.moveTo(-284, -244);
      ctx.lineTo(0, -432);
      ctx.lineTo(284, -244);
      for (let k = 0; k <= 12; k++) ctx.lineTo(284 - k * 47.3, -244 + (k % 2 ? 18 : 6));
      ctx.closePath();
      HW.glow(ctx, C.ice, 14);
      ctx.fill();
      HW.noGlow(ctx);
      // 窓とドア
      const f = 0.85 + 0.15 * Math.sin(t * 9 + p.seed) * Math.sin(t * 3.3);
      for (const wx of [-150, 70]) {
        ctx.save();
        HW.glow(ctx, light, 30 * f);
        ctx.fillStyle = light;
        ctx.globalAlpha = 0.85 + 0.15 * f;
        ctx.fillRect(wx, -190, 80, 70);
        ctx.restore();
        ctx.fillStyle = fill;
        ctx.fillRect(wx + 38, -190, 4, 70);
        ctx.fillRect(wx, -157, 80, 4);
        ctx.fillStyle = C.snow;
        ctx.fillRect(wx - 6, -124, 92, 8);
      }
      ctx.fillStyle = '#2a1408';
      ctx.beginPath();
      ctx.moveTo(-40, 0);
      ctx.lineTo(-40, -110);
      ctx.arc(0, -110, 40, Math.PI, 0);
      ctx.lineTo(40, 0);
      ctx.fill();
      HW.outline(ctx, C.gold, 2.5);
      HW.glow(ctx, C.gold, 10);
      ctx.fillStyle = C.gold;
      ctx.beginPath();
      ctx.arc(26, -60, 5, 0, Math.PI * 2);
      ctx.fill();
      HW.noGlow(ctx);
      // 軒の電飾
      for (let k = 0; k < 16; k++) {
        const u = k / 15;
        const bx = -260 + u * 520;
        const by = -246 + (u < 0.5 ? -u : -(1 - u)) * 0 + 10;
        bulb(ctx, bx, by, 5, BULBS[k % 5], blink(t, k, p.seed, 1));
      }
    },
  };

  defs.fireplace = {
    label: '暖炉',
    bg: true,
    w: 600,
    h: 460,
    params: { fill: '#7a3a2a', rim: '#ffcf9a' },
    update(p, w, dt) {
      if (chance(dt * 8)) w.particle(p.x + rand(-80, 80) * p.scale, p.y - 90 * p.scale, 'ember', p.scale);
      if (chance(dt * 0.8)) w.sfx(p, 'crackle', { gain: 0.6 });
    },
    draw(ctx, p, t) {
      const pr = P(p);
      const fill = pr.fill || '#7a3a2a';
      // 炎の照り返し
      const fl = 0.8 + 0.2 * Math.sin(t * 11) * Math.sin(t * 4.3);
      const g = ctx.createRadialGradient(0, -100, 20, 0, -100, 420);
      g.addColorStop(0, `rgba(255,140,40,${0.35 * fl})`);
      g.addColorStop(1, 'rgba(255,100,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-420, -520, 840, 520);
      // レンガ枠
      ctx.beginPath();
      ctx.rect(-280, -400, 560, 400);
      ctx.fillStyle = fill;
      ctx.fill();
      HW.outline(ctx, pr.rim || '#ffcf9a', 3);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 3;
      for (let r = 0; r < 12; r++) {
        const y = -400 + r * 34;
        ctx.beginPath();
        ctx.moveTo(-280, y);
        ctx.lineTo(280, y);
        for (let c = 0; c < 8; c++) {
          const x = -280 + c * 70 + (r % 2 ? 35 : 0);
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 34);
        }
        ctx.stroke();
      }
      // 炉棚
      ctx.fillStyle = '#3a1e10';
      ctx.fillRect(-310, -420, 620, 30);
      ctx.beginPath();
      ctx.rect(-310, -420, 620, 30);
      HW.outline(ctx, pr.rim || '#ffcf9a', 2.5);
      // ガーランド
      for (let k = 0; k < 14; k++) {
        const x = -290 + k * 44.6;
        const y = -386 + Math.sin((k / 13) * Math.PI * 3) * 10 + 14;
        ctx.fillStyle = k % 2 ? '#0f8a3a' : '#0a6a2c';
        ctx.beginPath();
        ctx.ellipse(x, y, 26, 12, (k % 2 ? 0.4 : -0.4), 0, Math.PI * 2);
        ctx.fill();
        bulb(ctx, x, y + 8, 5, BULBS[k % 5], blink(t, k, p.seed, 1));
      }
      // 火室
      ctx.beginPath();
      ctx.moveTo(-180, 0);
      ctx.lineTo(-180, -200);
      ctx.quadraticCurveTo(0, -300, 180, -200);
      ctx.lineTo(180, 0);
      ctx.closePath();
      ctx.fillStyle = '#120806';
      ctx.fill();
      // 薪
      ctx.fillStyle = '#5a2e14';
      ctx.save();
      ctx.translate(0, -24);
      ctx.rotate(0.12);
      ctx.fillRect(-110, -12, 200, 26);
      ctx.rotate(-0.26);
      ctx.fillRect(-90, -16, 200, 26);
      ctx.restore();
      // 炎
      for (let i = -4; i <= 4; i++) {
        const fh = 110 + Math.sin(t * 9 + i * 2.1) * 30 + Math.sin(t * 17 + i) * 14 - Math.abs(i) * 14;
        const sw = Math.sin(t * 6 + i) * 10;
        ctx.beginPath();
        ctx.moveTo(i * 22 - 24, -30);
        ctx.quadraticCurveTo(i * 22 - 20 + sw, -fh * 0.6, i * 22 + sw, -fh);
        ctx.quadraticCurveTo(i * 22 + 20 + sw, -fh * 0.6, i * 22 + 24, -30);
        HW.glow(ctx, C.orange, 30);
        ctx.fillStyle = i % 2 ? C.yellow : C.orange;
        ctx.fill();
      }
      HW.noGlow(ctx);
    },
  };

  defs.window = {
    label: '雪の窓',
    bg: true,
    w: 360,
    h: 440,
    params: { fill: '#0a1430', rim: '#ffcf9a' },
    draw(ctx, p, t) {
      const pr = P(p);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-150, -40);
      ctx.lineTo(-150, -300);
      ctx.arc(0, -300, 150, Math.PI, 0);
      ctx.lineTo(150, -40);
      ctx.closePath();
      ctx.fillStyle = pr.fill || '#0a1430';
      ctx.fill();
      ctx.clip();
      // 窓の外の雪
      ctx.fillStyle = C.white;
      for (let i = 0; i < 40; i++) {
        const x = -150 + ((hs(i * 1.7) * 300 + Math.sin(t * 0.8 + i) * 20 + 300) % 300);
        const y = -450 + ((hs(i * 4.1) * 420 + t * (30 + hs(i) * 40)) % 420);
        ctx.globalAlpha = 0.5 + hs(i * 9) * 0.5;
        ctx.beginPath();
        ctx.arc(x, y, 2 + hs(i * 2.2) * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // 窓の下に積もった雪
      ctx.beginPath();
      ctx.ellipse(0, -40, 170, 30, 0, Math.PI, 0);
      ctx.fill();
      ctx.restore();
      // 窓枠
      ctx.strokeStyle = '#5a2e14';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(-150, -40);
      ctx.lineTo(-150, -300);
      ctx.arc(0, -300, 150, Math.PI, 0);
      ctx.lineTo(150, -40);
      ctx.closePath();
      ctx.moveTo(0, -450);
      ctx.lineTo(0, -40);
      ctx.moveTo(-150, -250);
      ctx.lineTo(150, -250);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = pr.rim || '#ffcf9a';
      ctx.stroke();
      ctx.fillStyle = '#5a2e14';
      ctx.fillRect(-180, -44, 360, 30);
      ctx.beginPath();
      ctx.rect(-180, -44, 360, 30);
      HW.outline(ctx, pr.rim || '#ffcf9a', 2);
    },
  };

  HW.props = defs;
})();
