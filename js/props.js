// 静的オブジェクト（アイドルアニメーション付き）— クリスマス版・低輝度プロジェクター向け
//  原点=足元中央。params はエディタで編集できる追加パラメータ
//  投影の考え方: 背景の建物や木は「黒い塗り＋明るい輪郭線＋光る窓・電飾」で見せる。
//  暗い塗りは投影すると消え、広い明るい面は投影面全体を照らしてコントラストを落とすため。
(function () {
  const HW = window.HW;
  const C = HW.C;
  const { rand, chance } = HW.util;
  const hs = HW.util.hash;

  const defs = {};
  const P = (p) => p.params || {};

  // 電球の色（点滅用）
  const BULBS = ['#ff4646', '#ffd84a', '#3dff6e', '#3df2ff', '#ff5ce0', '#ffffff'];
  // 電球：消灯時も 4 割は残し、点灯時は中心を白く飛ばして「光っている」ことを強調
  function bulb(ctx, x, y, r, col, on) {
    ctx.save();
    ctx.globalAlpha *= 0.4 + 0.6 * on;
    HW.glow(ctx, col, 20 * on);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (on > 0.6) {
      HW.noGlow(ctx);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  // 電球の点滅パターン（mode 0:ランダム 1:流れる 2:全体で呼吸）
  //  BGM が鳴っている間は、同じパターンのまま拍に合わせて切り替わる
  function blink(t, i, seed, mode) {
    const b = HW.renderOpts && HW.renderOpts.beat;
    if (b) {
      if (mode === 1) return (((i - b.n) % 3) + 3) % 3 === 0 ? 1 : 0.3;
      if (mode === 2) return 0.35 + 0.65 * Math.exp(-2.5 * b.f);
      return hs(i * 1.3 + seed * 50 + b.n * 7.1) > 0.4 ? 1 - 0.3 * b.f : 0.2;
    }
    if (mode === 1) return 0.5 + 0.5 * Math.sin(t * 5 - i * 0.7);
    if (mode === 2) return 0.55 + 0.45 * Math.sin(t * 2);
    return Math.sin(t * (1.5 + hs(i + seed * 50) * 2.5) + hs(i * 3 + seed) * 10) > -0.2 ? 1 : 0.2;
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
  function snowflake(ctx, x, y, r, rot = 0) {
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI + Math.PI / 6 + rot;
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
    params: { fill: '#19b04a', rim: '#b4ffc8', mode: 0, lit: 1 },
    draw(ctx, p, t) {
      const pr = P(p);
      const lit = pr.lit === undefined || Number(pr.lit) > 0; // 0 = 電飾と星がまだない木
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
        ctx.fillStyle = pr.fill || '#19b04a';
        HW.glow(ctx, C.xgreen, 14);
        ctx.fill();
        HW.noGlow(ctx);
        HW.outline(ctx, pr.rim || '#b4ffc8', 3);
      }
      // ガーランド
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = HW.lw(3);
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
          bulb(ctx, x, yy, 9, BULBS[i % BULBS.length], lit ? blink(t, i, p.seed, mode) : 0.2);
          i++;
        }
      }
      if (!lit) return;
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
        ctx.fillStyle = k % 2 ? '#2ad05a' : '#1aa846';
        ctx.fill();
        HW.outline(ctx, '#b4ffc8', 1.5);
        ctx.restore();
      }
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + 0.3;
        const on = blink(t, k, p.seed, 0);
        bulb(ctx, Math.cos(a) * 62, Math.sin(a) * 62, 8, k % 2 ? C.xred : C.gold, on);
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
    params: { color: '#ff4646' },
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
      ctx.lineWidth = HW.lw(2.5);
      ctx.lineCap = 'round';
      snowflake(ctx, 0, 66, 16);
      // のぞいているキャンディ
      ctx.strokeStyle = C.xred;
      ctx.lineWidth = 7;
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
    params: { color: '#ff4646', length: 120 },
    draw(ctx, p, t) {
      const col = P(p).color || C.xred;
      const len = Number(P(p).length) || 120;
      // 原点を吊り下げ点とし、下に揺れる
      ctx.translate(0, -220);
      ctx.rotate(Math.sin(t * 1.3 + p.seed * 7) * 0.12);
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = HW.lw(2.5);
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
      // 柱は黒＋明るい輪郭（暗い灰色で塗ると投影では消える）
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.rect(-9, -340, 18, 340);
      ctx.rect(-26, -20, 52, 20);
      ctx.fill();
      HW.outline(ctx, '#b8d0ff', 2.5);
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
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(-44, -395);
      ctx.lineTo(44, -395);
      ctx.lineTo(0, -425);
      ctx.closePath();
      ctx.fill();
      HW.outline(ctx, '#b8d0ff', 2.5);
      // 足元の光だまり
      ctx.save();
      ctx.globalAlpha = 0.55 * f;
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.ellipse(0, 0, 120, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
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
      box(-70, 0, 100, 80, C.xred, '#ffd84a', 0);
      box(50, 0, 120, 70, '#2ee06a', C.xred, 0);
      box(110, 0, 50, 50, C.blue, '#ffffff', 0);
      box(-40, -80, 70, 60, C.violet, '#ffd84a', -0.08 + wob);
      box(40, -70, 60, 50, '#ffd84a', C.xred, 0.1 - wob);
    },
  };

  defs.banner = {
    label: 'テキスト（看板）',
    w: 900,
    h: 160,
    params: { text: 'MERRY CHRISTMAS', color: '#ffd84a' },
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
          ctx.lineWidth = HW.lw(2.5);
          ctx.lineJoin = 'round';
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

  // 字幕（物語の言葉）。横幅に収まる大きさで 1 行に描く
  defs.caption = {
    label: '字幕',
    w: 600,
    h: 98,
    ownFade: true,
    params: { text: 'しずかな よる', color: '#ffffff' },
    draw(ctx, p) {
      const text = P(p).text || '';
      const col = P(p).color || C.white;
      let px = 58;
      const font = () => (ctx.font = `800 ${px}px "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "BIZ UDPGothic", "Noto Sans JP", sans-serif`);
      font();
      const w = ctx.measureText(text).width;
      if (w > 570) {
        px *= 570 / w;
        font();
      }
      ctx.globalAlpha = p.vis === undefined ? 1 : p.vis;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      HW.glow(ctx, C.gold, 16);
      ctx.fillStyle = col;
      ctx.fillText(text, 0, -49);
      HW.noGlow(ctx);
    },
  };

  // 物語の主役の星。lit 0 = 光を失った星
  defs.herostar = {
    label: 'ちいさな星（主役）',
    w: 100,
    h: 100,
    trail: 'gold',
    params: { color: '#ffd84a', lit: 1 },
    draw(ctx, p, t) {
      const lit = Number(P(p).lit) > 0;
      const col = P(p).color || C.gold;
      ctx.translate(0, -50);
      ctx.rotate(Math.sin(t * 1.6) * 0.12);
      if (lit) HW.glow(ctx, col, 40 + 15 * Math.sin(t * 3));
      star(ctx, 0, 0, 48, 5, 0.52);
      ctx.fillStyle = lit ? col : '#000';
      ctx.fill();
      HW.noGlow(ctx);
      ctx.strokeStyle = lit ? '#fff6c0' : '#9cb4d8';
      ctx.lineWidth = HW.lw(3);
      ctx.lineJoin = 'round';
      ctx.stroke();
      // 顔（光を失うと目を閉じる）
      ctx.strokeStyle = ctx.fillStyle = lit ? '#3a2400' : '#9cb4d8';
      ctx.lineWidth = HW.lw(2.5);
      ctx.lineCap = 'round';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        if (lit) {
          ctx.arc(s * 12, -2, 5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.moveTo(s * 12 - 5, 0);
          ctx.lineTo(s * 12 + 5, 0);
          ctx.stroke();
        }
      }
      ctx.beginPath();
      if (lit) ctx.arc(0, 6, 8, 0.2, Math.PI - 0.2);
      else ctx.arc(0, 18, 6, Math.PI + 0.3, -0.3);
      ctx.stroke();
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
      HW.glow(ctx, col, 50);
      ctx.fillStyle = col;
      ctx.fill();
      HW.noGlow(ctx);
      ctx.fillStyle = 'rgba(200,160,60,0.18)';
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
        g.addColorStop(0, 'rgba(255,245,200,0.85)');
        g.addColorStop(1, 'rgba(255,245,200,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.lineTo(0, -len);
        ctx.lineTo(14, 0);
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

  // 雪の地面：広い白い面は投影面全体を照らしてしまうので、
  //  「黒い地面＋光る雪の縁＋縁の下に短いグラデーション＋きらめき」で雪原を表す
  defs.hills = {
    label: '雪の地面・丘',
    bg: true,
    stretch: true,
    w: 1920,
    h: 300,
    params: { fill: '#000000', rim: '#ffffff', wave: 40, shape: 1 },
    draw(ctx, p, t) {
      const W = this.w * (p.sx || 1);
      const amp = Number(P(p).wave) || 0;
      const sd = Number(P(p).shape) || 1;
      const rim = P(p).rim || '#ffffff';
      const yAt = (x) => -(this.h - amp) - Math.sin(x / 300 + sd) * amp - Math.sin(x / 120 + sd * 2) * amp * 0.25;
      const edge = () => {
        ctx.beginPath();
        for (let x = 0; x <= W + 1; x += 20) ctx.lineTo(-W / 2 + x, yAt(x));
      };
      ctx.beginPath();
      ctx.moveTo(-W / 2, 0);
      for (let x = 0; x <= W + 1; x += 20) ctx.lineTo(-W / 2 + x, yAt(x));
      ctx.lineTo(W / 2, 0);
      ctx.closePath();
      ctx.fillStyle = P(p).fill || '#000';
      ctx.fill();
      if (rim === '#000000') return;
      // 縁の下の短い雪のグラデーション（縁に沿って帯状に）
      ctx.save();
      ctx.clip();
      edge();
      ctx.strokeStyle = rim;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 34;
      ctx.stroke();
      ctx.restore();
      // 光る縁
      edge();
      HW.glow(ctx, rim, 14);
      ctx.strokeStyle = rim;
      ctx.lineWidth = HW.lw(4);
      ctx.lineJoin = 'round';
      ctx.stroke();
      HW.noGlow(ctx);
      // 雪面のきらめき（十字の大きめの光）
      ctx.fillStyle = C.white;
      const n = Math.round(22 * (p.sx || 1));
      for (let i = 0; i < n; i++) {
        const x = hs(i * 3.3 + sd) * W;
        const y = yAt(x) + 14 + hs(i * 5.7) * 70;
        const a = Math.sin(t * 1.6 + i * 1.7);
        if (a < 0.5) continue;
        const r = 9 * ((a - 0.5) / 0.5);
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.moveTo(-W / 2 + x, y - r);
        ctx.lineTo(-W / 2 + x + r * 0.2, y - r * 0.2);
        ctx.lineTo(-W / 2 + x + r, y);
        ctx.lineTo(-W / 2 + x + r * 0.2, y + r * 0.2);
        ctx.lineTo(-W / 2 + x, y + r);
        ctx.lineTo(-W / 2 + x - r * 0.2, y + r * 0.2);
        ctx.lineTo(-W / 2 + x - r, y);
        ctx.lineTo(-W / 2 + x - r * 0.2, y - r * 0.2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  };

  defs.tree = {
    label: '冬の木',
    bg: true,
    w: 280,
    h: 400,
    params: { fill: '#000000', rim: '#c8f8ff', shape: 1 },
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
        ctx.fillStyle = pr.fill || '#000';
        ctx.fill();
        HW.outline(ctx, pr.rim || C.ice, 2.5);
        // 枝に積もった雪
        ctx.fillStyle = C.snow;
        ctx.beginPath();
        ctx.ellipse(-wd * 0.15, -len * 0.55, wd * 0.38, Math.max(3, wd * 0.14), -0.2, Math.PI, 0);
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
    params: { fill: '#000000', rim: '#7dffa8', count: 7, lights: 1 },
    draw(ctx, p, t) {
      const pr = P(p);
      const W = this.w * (p.sx || 1);
      const n = Math.max(1, Math.round((Number(pr.count) || 7) * (p.sx || 1)));
      const lights = Number(pr.lights) || 0;
      const rim = pr.rim || '#7dffa8';
      const list = [];
      for (let i = 0; i < n; i++) list.push({ i, x: -W / 2 + (i + 0.5) * (W / n) + (hs(i + 4) - 0.5) * 80, s: 0.6 + hs(i * 3 + 1) * 0.4 });
      list.sort((a, b) => a.s - b.s);
      for (const q of list) {
        const h = this.h * q.s;
        const bw = h * 0.36;
        ctx.save();
        ctx.translate(q.x, 0);
        ctx.fillStyle = '#000';
        ctx.fillRect(-bw * 0.08, -h * 0.12, bw * 0.16, h * 0.12);
        // 下の段から描いて、上の段が手前に重なるようにする
        for (let k = 0; k < 4; k++) {
          const y = -h * 0.1 - k * h * 0.2;
          const w = bw * (1 - k * 0.2);
          ctx.beginPath();
          ctx.moveTo(-w, y);
          ctx.lineTo(0, y - h * 0.34);
          ctx.lineTo(w, y);
          ctx.closePath();
          ctx.fillStyle = pr.fill || '#000';
          ctx.fill();
          HW.outline(ctx, rim, 2.5);
          // 枝先の雪（細い帯で。面で塗ると明るくなりすぎる）
          ctx.strokeStyle = C.snow;
          ctx.lineWidth = HW.lw(3);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-w * 0.85, y - 4);
          ctx.quadraticCurveTo(-w * 0.4, y - h * 0.04, -w * 0.1, y - h * 0.02);
          ctx.moveTo(w * 0.85, y - 4);
          ctx.quadraticCurveTo(w * 0.4, y - h * 0.05, w * 0.15, y - h * 0.03);
          ctx.stroke();
        }
        // てっぺんの雪
        ctx.fillStyle = C.snow;
        ctx.beginPath();
        ctx.moveTo(0, -h * 0.1 - 3 * h * 0.2 - h * 0.34);
        ctx.lineTo(bw * 0.12, -h * 0.1 - 3 * h * 0.2 - h * 0.25);
        ctx.lineTo(-bw * 0.12, -h * 0.1 - 3 * h * 0.2 - h * 0.25);
        ctx.fill();
        if (lights) {
          for (let k = 0; k < 9; k++) {
            const yy = -h * 0.15 - hs(k * 2.1 + q.i) * h * 0.65;
            const ww = bw * (1 + (yy / h) * 1.1);
            const xx = (hs(k * 5.3 + q.i * 9) - 0.5) * 2 * ww * 0.7;
            bulb(ctx, xx, yy, 4.5 * q.s + 2, BULBS[(k + q.i) % 5], blink(t, k + q.i * 10, p.seed, 0));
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
    params: { fill: '#000000', rim: '#9cc4ff', light: '#ffc861' },
    draw(ctx, p, t) {
      const pr = P(p);
      const W = this.w * (p.sx || 1);
      const fill = pr.fill || '#000';
      const light = pr.light || '#ffc861';
      let x = -W / 2;
      let i = 0;
      while (x < W / 2) {
        const bw = 150 + hs(i * 3.1) * 130;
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
        HW.outline(ctx, pr.rim || '#9cc4ff', 2.5);
        // 屋根の雪（線で）
        ctx.strokeStyle = C.snow;
        ctx.lineWidth = HW.lw(5);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        if (roof) {
          ctx.moveTo(x + 2, -bh + 2);
          ctx.lineTo((x + x1) / 2, -bh - 68);
          ctx.lineTo(x1 - 2, -bh + 2);
        } else {
          ctx.moveTo(x + 2, -bh);
          ctx.lineTo(x1 - 2, -bh);
        }
        ctx.stroke();
        // 窓（数を絞り、1 枚を大きく。消灯中の窓は描かない）
        const cols = Math.max(1, Math.floor((x1 - x - 24) / 56));
        const rows = Math.max(1, Math.floor((bh - 70) / 86));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const k = i * 100 + r * 10 + c;
            if (hs(k * 1.3) < 0.4) continue;
            if (Math.sin(t * 0.2 + hs(k) * 20) < -0.8) continue;
            const wx = x + 20 + c * 56 + (x1 - x - 24 - cols * 56) / 2;
            const wy = -bh + 44 + r * 86;
            ctx.save();
            HW.glow(ctx, light, 18);
            ctx.fillStyle = light;
            ctx.fillRect(wx, wy, 32, 44);
            ctx.restore();
            ctx.fillStyle = fill;
            ctx.fillRect(wx + 14.5, wy, 3, 44);
            ctx.fillRect(wx, wy + 20, 32, 3);
          }
        }
        // 軒先の電飾
        for (let k = 0; k < 6; k++) {
          const u = (k + 0.5) / 6;
          const bx = x + 6 + u * (x1 - x - 12);
          const by = -bh + 16 + 4 * u * (1 - u) * 18;
          bulb(ctx, bx, by, 5, BULBS[(k + i) % 5], blink(t, k + i * 7, p.seed, 1));
        }
        x = x1 + 10;
        i++;
      }
    },
  };

  defs.house = {
    label: 'サンタの家',
    bg: true,
    w: 560,
    h: 480,
    params: { fill: '#000000', rim: '#ffb0a0', light: '#ffc861' },
    update(p, w, dt) {
      // 煙突の煙
      if (chance(dt * 3)) w.particle(p.x + (p.facing || 1) * 150 * p.scale, p.y - 450 * p.scale, 'smoke', p.scale);
    },
    draw(ctx, p, t) {
      const pr = P(p);
      const fill = pr.fill || '#000';
      const rim = pr.rim || '#ffb0a0';
      const light = pr.light || '#ffc861';
      // 煙突
      ctx.beginPath();
      ctx.rect(120, -440, 60, 140);
      ctx.fillStyle = fill;
      ctx.fill();
      HW.outline(ctx, rim, 2.5);
      ctx.fillStyle = C.snow;
      ctx.fillRect(112, -452, 76, 12);
      // 壁
      ctx.beginPath();
      ctx.rect(-220, -260, 440, 260);
      ctx.fillStyle = fill;
      ctx.fill();
      HW.outline(ctx, rim, 3);
      // 屋根（黒＋雪の縁取り）
      ctx.beginPath();
      ctx.moveTo(-270, -250);
      ctx.lineTo(0, -420);
      ctx.lineTo(270, -250);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = C.snow;
      ctx.lineWidth = HW.lw(9);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      HW.glow(ctx, C.ice, 14);
      ctx.beginPath();
      ctx.moveTo(-276, -248);
      ctx.lineTo(0, -424);
      ctx.lineTo(276, -248);
      ctx.stroke();
      HW.noGlow(ctx);
      // つらら
      ctx.fillStyle = C.ice;
      for (let k = 0; k < 9; k++) {
        const ix = -240 + k * 60 + hs(k) * 20;
        const ih = 14 + hs(k * 3.3) * 22;
        ctx.beginPath();
        ctx.moveTo(ix - 5, -246);
        ctx.lineTo(ix + 5, -246);
        ctx.lineTo(ix, -246 + ih);
        ctx.fill();
      }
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
        ctx.fillRect(wx + 37, -190, 6, 70);
        ctx.fillRect(wx, -158, 80, 6);
        ctx.fillStyle = C.snow;
        ctx.fillRect(wx - 6, -124, 92, 8);
      }
      ctx.beginPath();
      ctx.moveTo(-40, 0);
      ctx.lineTo(-40, -110);
      ctx.arc(0, -110, 40, Math.PI, 0);
      ctx.lineTo(40, 0);
      ctx.fillStyle = fill;
      ctx.fill();
      HW.outline(ctx, C.gold, 3);
      HW.glow(ctx, C.gold, 10);
      ctx.fillStyle = C.gold;
      ctx.beginPath();
      ctx.arc(26, -60, 6, 0, Math.PI * 2);
      ctx.fill();
      HW.noGlow(ctx);
      // ドアのリース
      ctx.strokeStyle = '#3dff6e';
      ctx.lineWidth = HW.lw(5);
      ctx.beginPath();
      ctx.arc(0, -112, 18, 0, Math.PI * 2);
      ctx.stroke();
      // 軒の電飾
      for (let k = 0; k < 14; k++) {
        const bx = -250 + (k / 13) * 500;
        bulb(ctx, bx, -236, 6.5, BULBS[k % 5], blink(t, k, p.seed, 1));
      }
    },
  };

  defs.fireplace = {
    label: '暖炉',
    bg: true,
    w: 600,
    h: 460,
    params: { fill: '#000000', rim: '#ffc27a' },
    update(p, w, dt) {
      if (chance(dt * 8)) w.particle(p.x + rand(-80, 80) * p.scale, p.y - 90 * p.scale, 'ember', p.scale);
      if (chance(dt * 0.8)) w.sfx(p, 'crackle', { gain: 0.6 });
    },
    draw(ctx, p, t) {
      const pr = P(p);
      const fill = pr.fill || '#000';
      const rim = pr.rim || '#ffc27a';
      const fl = 0.8 + 0.2 * Math.sin(t * 11) * Math.sin(t * 4.3);
      // レンガ（黒地に暖色の目地線）
      ctx.beginPath();
      ctx.rect(-280, -400, 560, 400);
      ctx.fillStyle = fill;
      ctx.fill();
      HW.outline(ctx, rim, 3);
      ctx.save();
      ctx.strokeStyle = '#d0703a';
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = HW.lw(2);
      ctx.beginPath();
      for (let r = 1; r < 12; r++) {
        const y = -400 + r * 34;
        ctx.moveTo(-280, y);
        ctx.lineTo(280, y);
      }
      for (let r = 0; r < 12; r++) {
        const y = -400 + r * 34;
        for (let c = 1; c < 8; c++) {
          const x = -280 + c * 70 + (r % 2 ? 35 : 0);
          if (x >= 280) continue;
          ctx.moveTo(x, y);
          ctx.lineTo(x, Math.min(0, y + 34));
        }
      }
      ctx.stroke();
      ctx.restore();
      // 炉棚
      ctx.beginPath();
      ctx.rect(-310, -420, 620, 30);
      ctx.fillStyle = fill;
      ctx.fill();
      HW.outline(ctx, rim, 3);
      // ガーランド
      for (let k = 0; k < 14; k++) {
        const x = -290 + k * 44.6;
        const y = -386 + Math.sin((k / 13) * Math.PI * 3) * 10 + 14;
        ctx.fillStyle = k % 2 ? '#2ad05a' : '#1aa846';
        ctx.beginPath();
        ctx.ellipse(x, y, 26, 12, k % 2 ? 0.4 : -0.4, 0, Math.PI * 2);
        ctx.fill();
        bulb(ctx, x, y + 8, 7, BULBS[k % 5], blink(t, k, p.seed, 1));
      }
      // 火室（黒で抜き、炎の色で縁取り）
      ctx.beginPath();
      ctx.moveTo(-180, 0);
      ctx.lineTo(-180, -200);
      ctx.quadraticCurveTo(0, -300, 180, -200);
      ctx.lineTo(180, 0);
      ctx.closePath();
      ctx.fillStyle = '#000';
      ctx.fill();
      HW.glow(ctx, C.orange, 20 * fl);
      HW.outline(ctx, '#ff9a3a', 3);
      HW.noGlow(ctx);
      // 薪
      ctx.fillStyle = '#b06a30';
      ctx.strokeStyle = '#ffc27a';
      ctx.save();
      ctx.translate(0, -24);
      ctx.rotate(0.12);
      ctx.fillRect(-110, -12, 200, 26);
      ctx.rotate(-0.26);
      ctx.fillRect(-90, -16, 200, 26);
      ctx.restore();
      // 炎（大きく、芯を白く）
      for (let i = -4; i <= 4; i++) {
        const fh = 150 + Math.sin(t * 9 + i * 2.1) * 34 + Math.sin(t * 17 + i) * 16 - Math.abs(i) * 18;
        const sw = Math.sin(t * 6 + i) * 12;
        ctx.beginPath();
        ctx.moveTo(i * 22 - 26, -30);
        ctx.quadraticCurveTo(i * 22 - 22 + sw, -fh * 0.6, i * 22 + sw, -fh);
        ctx.quadraticCurveTo(i * 22 + 22 + sw, -fh * 0.6, i * 22 + 26, -30);
        HW.glow(ctx, C.orange, 30);
        ctx.fillStyle = i % 2 ? C.yellow : C.orange;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.ellipse(0, -60, 50, 34 + 8 * fl, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fff6c0';
      HW.glow(ctx, C.yellow, 30);
      ctx.fill();
      HW.noGlow(ctx);
      // 床への照り返し（小さく、はっきり）
      ctx.save();
      ctx.globalAlpha = 0.45 * fl;
      ctx.fillStyle = '#ff9a3a';
      ctx.beginPath();
      ctx.ellipse(0, 14, 230, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
  };

  defs.window = {
    label: '雪の窓',
    bg: true,
    w: 360,
    h: 440,
    params: { fill: '#000000', rim: '#ffc27a' },
    draw(ctx, p, t) {
      const pr = P(p);
      const rim = pr.rim || '#ffc27a';
      const frame = () => {
        ctx.beginPath();
        ctx.moveTo(-150, -40);
        ctx.lineTo(-150, -300);
        ctx.arc(0, -300, 150, Math.PI, 0);
        ctx.lineTo(150, -40);
        ctx.closePath();
      };
      ctx.save();
      frame();
      ctx.fillStyle = pr.fill || '#000';
      ctx.fill();
      ctx.clip();
      // 窓の外の雪（大きめ・少なめ）
      ctx.fillStyle = C.white;
      for (let i = 0; i < 22; i++) {
        const x = -150 + ((hs(i * 1.7) * 300 + Math.sin(t * 0.8 + i) * 20 + 300) % 300);
        const y = -450 + ((hs(i * 4.1) * 420 + t * (30 + hs(i) * 40)) % 420);
        ctx.globalAlpha = 0.75 + hs(i * 9) * 0.25;
        ctx.beginPath();
        ctx.arc(x, y, 3.5 + hs(i * 2.2) * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // 窓の下に積もった雪（縁の線で）
      ctx.strokeStyle = C.snow;
      ctx.lineWidth = HW.lw(5);
      ctx.beginPath();
      ctx.ellipse(0, -40, 170, 30, 0, Math.PI, 0);
      ctx.stroke();
      ctx.restore();
      // 窓枠（明るい線で）
      frame();
      ctx.moveTo(0, -450);
      ctx.lineTo(0, -40);
      ctx.moveTo(-150, -250);
      ctx.lineTo(150, -250);
      ctx.strokeStyle = rim;
      ctx.lineWidth = HW.lw(5);
      ctx.lineJoin = 'round';
      HW.glow(ctx, rim, 10);
      ctx.stroke();
      HW.noGlow(ctx);
      ctx.beginPath();
      ctx.rect(-180, -44, 360, 26);
      ctx.fillStyle = '#000';
      ctx.fill();
      HW.outline(ctx, rim, 3);
    },
  };

  HW.props = defs;
})();
