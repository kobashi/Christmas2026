// 3D 錯視（アナモルフォーシス）専用オブジェクト
//
//  建物の「角」をはさんで左右 2 つの面に投影する前提で、決めた 1 つの視点から
//  立体に見えるように描く。キャンバスは 2 つの面を角で開いて並べたもの（展開図）と考える。
//
//  視点の置き方（上から見た図。角が原点、左の面は角から左へ、右の面は角から奥へ伸びる）:
//    視点は角から水平距離 R、向き θ（0°=左の面の正面 … 90°=右の面の正面）にいる。
//    寸法はメートルで指定し、「キャンバスの高さ = 壁の高さ（m）」から 1m あたりのピクセル数を求める。
//    目の高さは地面からの高さで指定し、キャンバス下端の地上高との差からキャンバス上の Y を求める
//    （地上から見上げる場合、目の高さはキャンバスより下＝Y が画面の高さより大きくなる）。
//    左の面: 視点の真正面の点 F = (角x + R·sinθ, 目の高さ)、壁までの距離 D = R·cosθ
//    右の面: 視点の真正面の点 F = (角x − R·cosθ, 目の高さ)、壁までの距離 D = R·sinθ
//  壁から z だけ手前に出た点 P は、視点から見ると壁の上の
//    P' = F + (P − F) · D / (D − z)
//  に見える（F を中心にした拡大）。z が負なら壁の奥（へこみ）。
//
//  これらのオブジェクトは「world: true」で、ワールド座標で直接描く。
(function () {
  const HW = window.HW;
  const C = HW.C;
  const { hash: hs, clamp, smooth } = HW.util;

  // ---------------- 視点と投影 ----------------
  //  corner : キャンバス上の建物の角の X（px）
  //  angle  : 見る向き（度）。0 = 左の面の正面、90 = 右の面の正面
  //  distM  : 角から観覧地点までの水平距離（m）
  //  wallH  : キャンバスの高さに当たる壁の高さ（m）。例: 2 階の床〜3 階の上端
  //  baseH  : キャンバス下端の地上からの高さ（m）。例: 2 階の床の高さ
  //  eyeH   : 観覧者の目の高さ（地上から m）
  HW.defaultView = () => ({ corner: 860, angle: 45, distM: 20, wallH: 7.5, baseH: 4, eyeH: 1.6, show: true });

  // layout.view と論理サイズから、各面の F・D を求める
  HW.makeView = function (v, LW, LH) {
    v = Object.assign(HW.defaultView(), v || {});
    const ppm = LH / Math.max(0.5, Number(v.wallH) || 7.5); // 1m あたりの px
    const R = Math.max(0.5, Number(v.distM) || 20) * ppm;
    const th = (clamp(Number(v.angle), 1, 89) * Math.PI) / 180;
    const cx = Number(v.corner);
    const eye = LH - ((Number(v.eyeH) || 0) - (Number(v.baseH) || 0)) * ppm;
    // スマホの位置が届いている間は、設定の観覧地点の代わりにその位置から見た絵にする
    if (HW.ar && HW.ar.live && HW.ar.live() && HW.ar.eye) {
      const [ex, ey, ez] = HW.ar.eye;
      const k = HW.ar.PPM;
      const fy = HW.venueGeom.f2 - ey * k;
      return { cx, L: { fx: cx + ez * k, fy, D: Math.max(1, -ex) * k }, R: { fx: cx + ex * k, fy, D: Math.max(1, ez) * k }, LW, LH, ppm: k, eye: fy };
    }
    return {
      cx,
      L: { fx: cx + R * Math.sin(th), fy: eye, D: R * Math.cos(th) },
      R: { fx: cx - R * Math.cos(th), fy: eye, D: R * Math.sin(th) },
      LW,
      LH,
      ppm,
      eye,
    };
  };

  function faceAt(V, x) {
    return x <= V.cx ? V.L : V.R;
  }
  // 壁座標 (x, y) で、壁から z 手前の点を、キャンバス上の位置に変換
  function proj(V, x, y, z, face) {
    const f = face || faceAt(V, x);
    const s = f.D / Math.max(f.D * 0.1, f.D - z);
    return [f.fx + (x - f.fx) * s, f.fy + (y - f.fy) * s];
  }
  HW.proj3d = proj;

  // 色を明るさ k 倍に
  function shade(hex, k) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(c * k)));
    return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  function poly(ctx, pts) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
  const P = (p) => p.params || {};
  // オブジェクトの範囲（ワールド座標の矩形）
  function region(def, p) {
    const w = def.w * p.scale * (def.stretch ? p.sx || 1 : 1);
    const h = def.h * p.scale;
    return { x: p.x - w / 2, y: p.y - h, w, h };
  }
  // 矩形を角の位置で左右に分ける（パネルがまたがると遠近が合わないため）
  function splitAtCorner(V, r) {
    if (r.x < V.cx && r.x + r.w > V.cx) {
      return [
        { x: r.x, y: r.y, w: V.cx - r.x, h: r.h },
        { x: V.cx, y: r.y, w: r.x + r.w - V.cx, h: r.h },
      ];
    }
    return [r];
  }
  const view = () => HW.view3d;

  // 光は左上手前から（面の明るさ）
  const LIGHT = (() => {
    const v = [-0.45, -0.75, 0.5];
    const l = Math.hypot(...v);
    return v.map((c) => c / l);
  })();
  const bright = (n) => 0.42 + 0.68 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
  // 押し出し・へこみの面の明るさ（正面 1.0 を基準に、上面は明るく下面は暗く）
  const sideK = (n) => (n[1] < 0 ? 1.22 : n[1] > 0 ? 0.42 : n[0] < 0 ? 0.85 : n[0] > 0 ? 0.58 : 1);

  // 押し出した矩形（直方体）を描く。z>0 で手前、z<0 でへこみ
  function drawExtrude(ctx, V, r, z, col, rim, opts = {}) {
    const f = faceAt(V, r.x + r.w / 2);
    const x0 = r.x;
    const y0 = r.y;
    const x1 = r.x + r.w;
    const y1 = r.y + r.h;
    const B = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const Fz = B.map(([x, y]) => proj(V, x, y, z, f));
    if (Math.abs(z) < 0.5) {
      poly(ctx, B);
      ctx.fillStyle = col;
      ctx.fill();
      return;
    }
    if (z > 0) {
      // 壁に落ちる影（左上からの光）
      if (opts.shadow !== false) {
        ctx.save();
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = '#000';
        const dx = z * 0.45;
        const dy = z * 0.65;
        poly(ctx, [B[0], B[1], [x1 + dx, y0 + dy], [x1 + dx, y1 + dy], [x0 + dx, y1 + dy], B[3]]);
        ctx.fill();
        ctx.restore();
      }
      // 側面（視点側に向いている面だけ）
      const sides = [];
      if (f.fy < y0) sides.push([[B[0], B[1], Fz[1], Fz[0]], [0, -1, 0]]); // 上面
      if (f.fy > y1) sides.push([[B[3], B[2], Fz[2], Fz[3]], [0, 1, 0]]); // 下面
      if (f.fx < x0) sides.push([[B[0], B[3], Fz[3], Fz[0]], [-1, 0, 0]]); // 左面
      if (f.fx > x1) sides.push([[B[1], B[2], Fz[2], Fz[1]], [1, 0, 0]]); // 右面
      for (const [q, n] of sides) {
        poly(ctx, q);
        ctx.fillStyle = shade(col, sideK(n));
        ctx.fill();
      }
      poly(ctx, Fz);
      ctx.fillStyle = col;
      ctx.fill();
      if (rim) {
        ctx.strokeStyle = rim;
        ctx.lineWidth = HW.lw(2);
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    } else {
      // へこみ：開口部でクリップして、奥の面と内側の壁を描く
      ctx.save();
      poly(ctx, B);
      ctx.clip();
      ctx.fillStyle = shade(col, 0.3);
      ctx.fill();
      const walls = [];
      if (f.fy > y0) walls.push([[B[0], B[1], Fz[1], Fz[0]], [0, 1, 0]]); // 内側の上壁（下を向く）
      if (f.fy < y1) walls.push([[B[3], B[2], Fz[2], Fz[3]], [0, -1, 0]]); // 内側の床
      if (f.fx > x0) walls.push([[B[0], B[3], Fz[3], Fz[0]], [1, 0, 0]]); // 内側の左壁
      if (f.fx < x1) walls.push([[B[1], B[2], Fz[2], Fz[1]], [-1, 0, 0]]); // 内側の右壁
      for (const [q, n] of walls) {
        poly(ctx, q);
        ctx.fillStyle = shade(col, sideK(n) * 0.8);
        ctx.fill();
      }
      poly(ctx, Fz);
      ctx.fillStyle = shade(col, 0.5);
      ctx.fill();
      ctx.restore();
    }
  }

  const defs = {};

  // 周期の中の位置 u が x を通過した瞬間に効果音を鳴らす
  function cue(w, p, u, list) {
    const prev = p._u;
    p._u = u;
    if (prev === undefined) return;
    for (const [x, name, gain] of list) {
      if (u >= prev ? prev < x && u >= x : prev < x || u >= x) w.sfx(p, name, { gain, pan: ((p.x / w.LW) * 2 - 1) * 0.8 });
    }
  }
  // 台本で現れるものは周期の頭から、そうでないものは 1 つずつずらして動かす
  const lag = (p, k) => (p.item && p.item.at !== undefined ? 0 : p.seed * k);
  const holeCycle = (p, t) => {
    const period = Math.max(6, Number(P(p).period) || 12);
    return { period, u: (t + lag(p, 3)) % period };
  };
  const cubeCycle = (p, t) => {
    const period = Math.max(6, Number(P(p).period) || 10);
    return { period, u: (t + lag(p, 5)) % period };
  };

  // =====================================================================
  // 3D パネル（押し出し）: 壁のパネルが波のように飛び出す・へこむ
  // =====================================================================
  defs.illu_panels = {
    label: '3D パネル（押し出し）',
    illusion: true,
    world: true,
    stretch: true,
    w: 600,
    h: 480,
    params: { wall: '#a89070', rim: '#fff0d0', cols: 4, rows: 3, depth: 70, motion: 0 },
    draw(ctx, p, t) {
      const V = view();
      if (!V) return;
      const pr = P(p);
      const R = region(this, p);
      const cols = Math.max(1, Math.round(Number(pr.cols) || 4));
      const rows = Math.max(1, Math.round(Number(pr.rows) || 3));
      const depth = Number(pr.depth) || 70;
      const mode = Number(pr.motion) || 0;
      const wall = pr.wall || '#a89070';
      // 壁を照らす（継ぎ目と影が見えるよう、パネルより暗め）
      ctx.fillStyle = shade(wall, 0.5);
      ctx.fillRect(R.x, R.y, R.w, R.h);
      const cells = [];
      // BGM が鳴っていないとき、動き 3 は波（0）と同じ
      const lv = mode === 3 ? HW.music.levels(cols) : null;
      const gap = 5;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cell = { x: R.x + (c * R.w) / cols + gap, y: R.y + (r * R.h) / rows + gap, w: R.w / cols - gap * 2, h: R.h / rows - gap * 2 };
          const k = r * cols + c;
          let z;
          if (lv) {
            // メロディの高さの列が、音が鳴るたびに下から飛び出す
            z = depth * Math.max(0, Math.min(1, lv[c] * rows - (rows - 1 - r) * 0.8));
          } else if (mode === 1) {
            // ランダムにぽこぽこ
            const ph = hs(k * 3.7 + p.seed * 9) * 20;
            z = depth * Math.pow(Math.max(0, Math.sin(t * (0.8 + hs(k) * 0.8) + ph)), 3);
          } else if (mode === 2) {
            // 中心から波紋（へこみも）
            const dc = Math.hypot(c - (cols - 1) / 2, r - (rows - 1) / 2);
            z = depth * Math.sin(t * 2 - dc * 1.1);
          } else {
            // 左から右へ波
            z = depth * Math.max(0, Math.sin(t * 1.6 - (c + r * 0.5) * 0.7));
          }
          for (const part of splitAtCorner(V, cell)) cells.push({ r: part, z });
        }
      }
      // 低いもの → 高いものの順（手前に出たものが上に重なる）
      cells.sort((a, b) => a.z - b.z);
      for (const c of cells) drawExtrude(ctx, V, c.r, c.z, wall, pr.rim, {});
    },
  };

  // =====================================================================
  // 壁の穴（扉が開く）: 扉が手前に開き、奥行きのある雪の夜空が見える
  // =====================================================================
  defs.illu_hole = {
    label: '壁の穴（扉が開く）',
    illusion: true,
    world: true,
    w: 320,
    h: 420,
    params: { wall: '#a89070', rim: '#ffd84a', depth: 130, period: 12 },
    update(p, w) {
      const { period, u } = holeCycle(p, p.t);
      cue(w, p, u, [[1.5, 'stone', 0.7], [2.4, 'magic', 0.8], [period - 2, 'stone', 0.6], [period - 0.5, 'thud', 0.9]]);
    },
    draw(ctx, p, t) {
      const V = view();
      if (!V) return;
      const pr = P(p);
      const R = region(this, p);
      const f = faceAt(V, R.x + R.w / 2);
      const wall = pr.wall || '#a89070';
      const depth = Number(pr.depth) || 130;
      // 開き具合（閉 → 開く → 開いたまま → 閉じる）
      const { period, u } = holeCycle(p, t);
      const open = u < 1.5 ? 0 : u < 3 ? smooth((u - 1.5) / 1.5) : u < period - 2 ? 1 : u < period - 0.5 ? 1 - smooth((u - (period - 2)) / 1.5) : 0;
      const x0 = R.x;
      const y0 = R.y;
      const x1 = R.x + R.w;
      const y1 = R.y + R.h;
      // まわりの壁を照らす
      const m = 40;
      ctx.fillStyle = shade(wall, 0.8);
      ctx.fillRect(x0 - m, y0 - m, R.w + m * 2, R.h + m * 2);
      // 穴の中
      if (open > 0.01) {
        const back = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => proj(V, x, y, -depth, f));
        ctx.save();
        poly(ctx, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
        ctx.clip();
        // 奥の面：夜空
        poly(ctx, back);
        const g = ctx.createLinearGradient(0, back[0][1], 0, back[2][1]);
        g.addColorStop(0, '#0a1a5a');
        g.addColorStop(1, '#2a4aa0');
        ctx.fillStyle = g;
        ctx.fill();
        const bw = back[1][0] - back[0][0];
        const bh = back[2][1] - back[0][1];
        // 星と大きな星
        ctx.fillStyle = C.white;
        for (let i = 0; i < 14; i++) {
          ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 2 + i);
          ctx.beginPath();
          ctx.arc(back[0][0] + hs(i * 3.1) * bw, back[0][1] + hs(i * 5.3) * bh * 0.7, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        HW.glow(ctx, C.gold, 30);
        ctx.fillStyle = '#fff3b0';
        const sx = back[0][0] + bw * 0.5;
        const sy = back[0][1] + bh * 0.28;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 4;
          const rr = i % 2 ? bw * 0.05 : bw * 0.16;
          ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        HW.noGlow(ctx);
        // 内側の壁
        const B = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        const walls = [];
        if (f.fy > y0) walls.push([[B[0], B[1], back[1], back[0]], [0, 1, 0]]);
        if (f.fy < y1) walls.push([[B[3], B[2], back[2], back[3]], [0, -1, 0]]);
        if (f.fx > x0) walls.push([[B[0], B[3], back[3], back[0]], [1, 0, 0]]);
        if (f.fx < x1) walls.push([[B[1], B[2], back[2], back[1]], [-1, 0, 0]]);
        for (const [q, n] of walls) {
          poly(ctx, q);
          ctx.fillStyle = shade(wall, sideK(n) * 0.75);
          ctx.fill();
        }
        // 穴の中に降る雪（奥行きに応じて小さく）
        ctx.fillStyle = C.white;
        for (let i = 0; i < 26; i++) {
          const zz = -hs(i * 7.7) * depth;
          const fx = x0 + hs(i * 2.3) * R.w + Math.sin(t + i) * 10;
          const fy = y0 + ((hs(i * 4.9) * R.h + t * (40 + hs(i) * 40)) % R.h);
          const [px, py] = proj(V, fx, fy, zz, f);
          const s = f.D / (f.D - zz);
          ctx.beginPath();
          ctx.arc(px, py, 4 * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else {
        // 閉じている扉（壁と同じ面）
        ctx.fillStyle = shade(wall, 0.95);
        ctx.fillRect(x0, y0, R.w, R.h);
      }
      // 扉 2 枚（左右の縁を軸に、手前へ開く）
      const ang = open * (Math.PI * 0.55);
      const hw = R.w / 2;
      const doors = [
        { hx: x0, sgn: 1 },
        { hx: x1, sgn: -1 },
      ];
      // 視点から遠い扉から描く
      doors.sort((a, b) => Math.abs(b.hx - f.fx) - Math.abs(a.hx - f.fx));
      for (const d of doors) {
        const ex = d.hx + d.sgn * hw * Math.cos(ang);
        const ez = hw * Math.sin(ang);
        const q = [proj(V, d.hx, y0, 0, f), proj(V, ex, y0, ez, f), proj(V, ex, y1, ez, f), proj(V, d.hx, y1, 0, f)];
        // 扉の向き（表/裏）で明るさを変える
        const n = [-d.sgn * Math.sin(ang), 0, Math.cos(ang)];
        poly(ctx, q);
        ctx.fillStyle = shade(wall, bright(n) * 1.05);
        ctx.fill();
        ctx.strokeStyle = pr.rim || C.gold;
        ctx.lineWidth = HW.lw(2.5);
        ctx.lineJoin = 'round';
        ctx.stroke();
        // 扉のリース（中央に）
        const mx = d.hx + d.sgn * hw * 0.5 * Math.cos(ang);
        const mz = hw * 0.5 * Math.sin(ang);
        const [wx, wy] = proj(V, mx, y0 + R.h * 0.35, mz, f);
        const sc = (f.D / (f.D - mz)) * Math.max(0.15, Math.cos(ang));
        ctx.save();
        ctx.translate(wx, wy);
        ctx.scale(sc, f.D / (f.D - mz));
        ctx.strokeStyle = C.xgreen;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(0, 0, hw * 0.22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = C.xred;
        ctx.beginPath();
        ctx.arc(0, hw * 0.22, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // 開口部の枠
      ctx.strokeStyle = pr.rim || C.gold;
      ctx.lineWidth = HW.lw(3);
      ctx.strokeRect(x0, y0, R.w, R.h);
    },
  };

  // =====================================================================
  // 飛び出すプレゼント箱: 壁から押し出され、浮かんで回転し、また戻る
  // =====================================================================
  defs.illu_cube = {
    label: '飛び出すプレゼント箱',
    illusion: true,
    world: true,
    w: 260,
    h: 260,
    params: { color: '#ff4646', ribbon: '#ffd84a', wall: '#a89070', period: 10 },
    update(p, w) {
      const { period, u } = cubeCycle(p, p.t);
      cue(w, p, u, [[0.05, 'stone', 0.7], [1.5, 'pop', 0.6], [2.5, 'magic', 0.7], [period - 1.5, 'stone', 0.5], [period - 0.1, 'thud', 0.8]]);
    },
    draw(ctx, p, t) {
      const V = view();
      if (!V) return;
      const pr = P(p);
      const R = region(this, p);
      const f = faceAt(V, p.x);
      const s = Math.min(R.w, R.h) * 0.62; // 箱の一辺
      const { period, u } = cubeCycle(p, t);
      const cx = p.x;
      const cy = R.y + R.h / 2;
      // 動き: 0-1.5 押し出し / 1.5-2.5 浮く / 〜period-2.5 回転 / 戻る
      let ext; // 押し出し量（0..1）
      let lift = 0;
      let rot = 0;
      const spinEnd = period - 2.5;
      if (u < 1.5) ext = smooth(u / 1.5);
      else if (u < spinEnd + 1) {
        ext = 1;
        lift = smooth(Math.min(1, (u - 1.5) / 1));
        rot = u > 2.5 ? smooth(Math.min(1, (u - 2.5) / (spinEnd - 2.5))) * Math.PI * 2 : 0;
        if (u > spinEnd) lift = 1 - smooth(u - spinEnd);
      } else ext = 1 - smooth(Math.min(1, (u - spinEnd - 1) / 1.5));
      const bob = lift * Math.sin(t * 2.2) * s * 0.06;
      const zc = ext * s * 0.5 + lift * s * 0.45; // 箱の中心の z
      const depthScale = ext; // 押し出し途中は奥行きが縮む
      // 壁を照らし、開口部（箱が出てきた穴）を描く
      const m = s * 0.35;
      ctx.fillStyle = shade(pr.wall || '#a89070', 0.8);
      ctx.fillRect(cx - s / 2 - m, cy - s / 2 - m, s + m * 2, s + m * 2);
      ctx.fillStyle = '#000';
      ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
      // 影
      if (zc > 1) {
        ctx.save();
        ctx.globalAlpha = 0.55 * Math.min(1, ext + lift);
        ctx.fillStyle = '#000';
        const dx = zc * 0.5;
        const dy = zc * 0.7;
        ctx.beginPath();
        ctx.ellipse(cx + dx, cy + dy + s * 0.1, s * 0.55, s * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // 直方体の頂点（壁座標 + z）。Y 軸まわりに回転
      const hx = s / 2;
      const hy = s / 2;
      const hz = (s / 2) * Math.max(0.02, depthScale);
      const ca = Math.cos(rot);
      const sa = Math.sin(rot);
      const vtx = (lx, ly, lz) => [cx + lx * ca + lz * sa, cy + ly + bob, zc + (-lx * sa + lz * ca)];
      const rn = (n) => [n[0] * ca + n[2] * sa, n[1], -n[0] * sa + n[2] * ca];
      const faces = [
        { n: [0, 0, 1], v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
        { n: [0, 0, -1], v: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
        { n: [1, 0, 0], v: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
        { n: [-1, 0, 0], v: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
        { n: [0, -1, 0], v: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]], top: true },
        { n: [0, 1, 0], v: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
      ];
      const eyeP = [f.fx, f.fy, f.D];
      const col = pr.color || C.xred;
      const rib = pr.ribbon || C.gold;
      for (const fc of faces) {
        const w3 = fc.v.map(([a, b, c]) => vtx(a, b, c));
        const n = rn(fc.n);
        const cen = [0, 1, 2].map((k) => w3.reduce((acc, q) => acc + q[k], 0) / 4);
        const vis = (eyeP[0] - cen[0]) * n[0] + (eyeP[1] - cen[1]) * n[1] + (eyeP[2] - cen[2]) * n[2];
        if (vis <= 0) continue;
        // 壁より奥の部分は見えない（押し出し途中）
        if (cen[2] < 0) continue;
        const q = w3.map(([x, y, z]) => proj(V, x, y, Math.max(0, z), f));
        poly(ctx, q);
        ctx.fillStyle = shade(col, bright(n));
        ctx.fill();
        ctx.strokeStyle = shade(col, 1.4);
        ctx.lineWidth = HW.lw(1.5);
        ctx.stroke();
        // リボン（面の中央に十字の帯）
        const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
        const quadAt = (u0, u1, v0, v1) => {
          const top0 = lerp(q[0], q[1], u0);
          const top1 = lerp(q[0], q[1], u1);
          const bot0 = lerp(q[3], q[2], u0);
          const bot1 = lerp(q[3], q[2], u1);
          return [lerp(top0, bot0, v0), lerp(top1, bot1, v0), lerp(top1, bot1, v1), lerp(top0, bot0, v1)];
        };
        ctx.fillStyle = shade(rib, bright(n));
        poly(ctx, quadAt(0.42, 0.58, 0, 1));
        ctx.fill();
        if (!fc.top) {
          poly(ctx, quadAt(0, 1, 0.42, 0.58));
          ctx.fill();
        }
      }
      // ちょう結び（箱の上）
      if (ext > 0.95) {
        const [bx, by] = proj(V, vtx(0, -hy, 0)[0], vtx(0, -hy, 0)[1], zc, f);
        const sc = f.D / (f.D - zc);
        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(sc, sc);
        ctx.fillStyle = rib;
        HW.glow(ctx, rib, 14);
        ctx.beginPath();
        ctx.ellipse(-s * 0.15, -s * 0.08, s * 0.16, s * 0.09, 0.5, 0, Math.PI * 2);
        ctx.ellipse(s * 0.15, -s * 0.08, s * 0.16, s * 0.09, -0.5, 0, Math.PI * 2);
        ctx.fill();
        HW.noGlow(ctx);
        ctx.restore();
      }
    },
  };

  // =====================================================================
  // リボン: 建物の角をまたいで巻き付け、建物そのものをプレゼントに見せる
  // =====================================================================
  defs.illu_ribbon = {
    label: 'リボン（建物をプレゼントに）',
    illusion: true,
    world: true,
    w: 300,
    h: 300,
    params: { color: '#ff4646', width: 90, shade: 0.7 },
    draw(ctx, p, t) {
      const V = view();
      if (!V) return;
      const pr = P(p);
      const col = pr.color || C.xred;
      const bw = (Number(pr.width) || 90) * p.scale;
      const k = Number(pr.shade);
      const rk = isNaN(k) ? 0.7 : k; // 右の面の明るさ（光の当たり方の違いで立体感を出す）
      const LW = V.LW;
      const LH = V.LH;
      const fill = (x, y, w, h) => {
        // 角をまたぐ部分は面ごとに明るさを変える
        const parts = splitAtCorner(V, { x, y, w, h });
        for (const r of parts) {
          ctx.fillStyle = r.x >= V.cx ? shade(col, rk) : col;
          ctx.fillRect(r.x, r.y, r.w, r.h);
        }
      };
      // 横の帯・縦の帯
      fill(0, p.y - bw / 2, LW, bw);
      fill(p.x - bw / 2, 0, bw, LH);
      // 帯のふち
      ctx.fillStyle = shade(col, 1.35);
      ctx.fillRect(0, p.y - bw / 2, LW, 4);
      ctx.fillRect(0, p.y + bw / 2 - 4, LW, 4);
      ctx.fillRect(p.x - bw / 2, 0, 4, LH);
      ctx.fillRect(p.x + bw / 2 - 4, 0, 4, LH);
      // 光沢が帯を流れる
      const sx = ((t * 260) % (LW + 600)) - 300;
      const g = ctx.createLinearGradient(sx - 120, 0, sx + 120, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.6)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx - 120, p.y - bw / 2, 240, bw);
      const sy = ((t * 200) % (LH + 600)) - 300;
      const g2 = ctx.createLinearGradient(0, sy - 120, 0, sy + 120);
      g2.addColorStop(0, 'rgba(255,255,255,0)');
      g2.addColorStop(0.5, 'rgba(255,255,255,0.6)');
      g2.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(p.x - bw / 2, sy - 120, bw, 240);
      // ちょう結び（交差点の上）
      const bx = p.x;
      const by = p.y - bw / 2;
      const s = bw * 2.2;
      const wob = Math.sin(t * 2) * 0.05;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(wob);
      for (const sd of [-1, 1]) {
        // 輪
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(sd * s * 0.4, -s * 0.6, sd * s * 1.1, -s * 0.35, sd * s * 0.9, s * 0.05);
        ctx.bezierCurveTo(sd * s * 0.7, s * 0.25, sd * s * 0.25, s * 0.05, 0, 0);
        ctx.fillStyle = shade(col, sd < 0 ? 1.1 : 0.85);
        ctx.fill();
        ctx.strokeStyle = shade(col, 1.5);
        ctx.lineWidth = HW.lw(2.5);
        ctx.stroke();
        // 輪の内側の影
        ctx.beginPath();
        ctx.ellipse(sd * s * 0.5, -s * 0.12, s * 0.2, s * 0.1, sd * -0.5, 0, Math.PI * 2);
        ctx.fillStyle = shade(col, 0.4);
        ctx.fill();
        // たれ
        ctx.beginPath();
        ctx.moveTo(sd * s * 0.05, s * 0.05);
        ctx.lineTo(sd * s * 0.55, s * 0.95 + Math.sin(t * 2 + sd) * 6);
        ctx.lineTo(sd * s * 0.4, s * 0.85);
        ctx.lineTo(sd * s * 0.3, s * 1.0);
        ctx.lineTo(sd * -s * 0.08, s * 0.1);
        ctx.closePath();
        ctx.fillStyle = shade(col, sd < 0 ? 0.95 : 0.75);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.16, s * 0.13, 0, 0, Math.PI * 2);
      ctx.fillStyle = shade(col, 1.15);
      ctx.fill();
      ctx.strokeStyle = shade(col, 1.5);
      ctx.lineWidth = HW.lw(2.5);
      ctx.stroke();
      ctx.restore();
    },
  };

  // =====================================================================
  // 輪郭なぞり: 壁の継ぎ目や建物の角を光が走る（実物の形を強調）
  // =====================================================================
  defs.illu_edges = {
    label: '輪郭なぞり（光の線）',
    illusion: true,
    world: true,
    stretch: true,
    w: 600,
    h: 480,
    params: { color: '#3df2ff', cols: 3, rows: 2, speed: 1 },
    draw(ctx, p, t) {
      const V = view();
      const pr = P(p);
      const R = region(this, p);
      const col = pr.color || C.cyan;
      const cols = Math.max(1, Math.round(Number(pr.cols) || 3));
      const rows = Math.max(1, Math.round(Number(pr.rows) || 2));
      const sp = Number(pr.speed) || 1;
      // 線の一覧（枠・継ぎ目・建物の角）
      const lines = [];
      for (let c = 0; c <= cols; c++) {
        const x = R.x + (c * R.w) / cols;
        lines.push([x, R.y, x, R.y + R.h]);
      }
      for (let r = 0; r <= rows; r++) {
        const y = R.y + (r * R.h) / rows;
        lines.push([R.x, y, R.x + R.w, y]);
      }
      if (V && V.cx > R.x && V.cx < R.x + R.w) lines.push([V.cx, R.y, V.cx, R.y + R.h, true]);
      ctx.save();
      ctx.lineCap = 'round';
      // うっすら全体
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = HW.lw(2);
      ctx.beginPath();
      for (const [x0, y0, x1, y1] of lines) {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
      }
      ctx.stroke();
      // 走る光
      ctx.globalAlpha = 1;
      HW.glow(ctx, col, 20);
      lines.forEach(([x0, y0, x1, y1, isCorner], i) => {
        const len = Math.hypot(x1 - x0, y1 - y0);
        const segLen = Math.min(len * 0.35, 220);
        const u = ((t * sp * 0.5 + hs(i * 3.3) * 3) % 1.6) / 1.6;
        const a = u * (len + segLen) - segLen;
        const b = a + segLen;
        const s0 = Math.max(0, a) / len;
        const s1 = Math.min(len, b) / len;
        if (s1 <= s0) return;
        ctx.strokeStyle = isCorner ? C.white : col;
        ctx.lineWidth = HW.lw(isCorner ? 6 : 4);
        ctx.beginPath();
        ctx.moveTo(x0 + (x1 - x0) * s0, y0 + (y1 - y0) * s0);
        ctx.lineTo(x0 + (x1 - x0) * s1, y0 + (y1 - y0) * s1);
        ctx.stroke();
      });
      HW.noGlow(ctx);
      ctx.restore();
    },
  };

  Object.assign(HW.props, defs);
})();
