// アダプティブ 3D 錯視の共通部品（投影側・スマホ・シミュレータで共用）
//  - 建物の座標系と、投影する面
//  - 投影するマーカーの配置と模様
//  - カメラ画像からのマーカー検出と、撮影地点の計算
//
//  座標系（メートル）: 原点 = 塔の角（B と C の間）の、2 階の床の高さ。
//    X = C 面に沿って右、Y = 上、Z = C 面から手前（見る人の側）。B 面は角から奥（-Z）へ伸びる。
(function () {
  const HW = window.HW;
  const AR = (HW.ar = {});
  const G = HW.venueGeom;

  AR.PPM = 295 / 4.2; // 1m あたりの px（venue.js の U / FLOOR_M）
  const D_BACK = 1; // D 面が C 面より奥にある距離（m、仮）
  const GROUND = -4.2; // 地面の高さ（2 階の床から、仮）
  AR.GROUND = GROUND;
  const aZ = (G.aR - G.corner) / AR.PPM; // A 面は B 面の途中に突き当たる

  // 面: canvas 上の矩形と、その点の 3D 位置。n = 外向きの法線、d = n·P
  const y3 = (y) => (G.f2 - y) / AR.PPM;
  const flat = (name, r, x0, xc, z) => ({ name, r, n: [0, 0, 1], d: z, to3: (x, y) => [x0 + (x - xc) / AR.PPM, y3(y), z], to2: (p) => [xc + (p[0] - x0) * AR.PPM, G.f2 - p[1] * AR.PPM] });
  const side = (name, r) => ({ name, r, n: [-1, 0, 0], d: 0, to3: (x, y) => [0, y3(y), (x - G.corner) / AR.PPM], to2: (p) => [G.corner + p[2] * AR.PPM, G.f2 - p[1] * AR.PPM] });
  AR.faces = [
    flat('A', [G.aL, G.aT, G.aR, G.aB], 0, G.aR, aZ),
    side('B', [G.aR, G.top, G.corner, G.f2]),
    side('B下', [G.bL, G.aB, G.aR, G.f2]),
    flat('C', [G.corner, G.top, G.cR, G.f2], 0, G.corner, 0),
    flat('D', [G.cR, G.f3, G.dR, G.f2], (G.cR - G.corner) / AR.PPM, G.cR, -D_BACK),
  ];
  AR.faceAt = (x, y) => AR.faces.find((f) => x >= f.r[0] && x <= f.r[2] && y >= f.r[1] && y <= f.r[3]);

  // 目 E から点 P を見た線が、面と交わる位置（canvas の px）。見えない向きなら null
  AR.project = function (E, P, f) {
    const n = f.n;
    const e = n[0] * E[0] + n[2] * E[2] - f.d;
    const p = n[0] * P[0] + n[2] * P[2] - f.d;
    if (e < 0.3 || e - p < 0.15) return null;
    const s = e / (e - p);
    return f.to2([E[0] + (P[0] - E[0]) * s, E[1] + (P[1] - E[1]) * s, E[2] + (P[2] - E[2]) * s]);
  };

  // 台本などで使う観覧地点の設定（角度・距離・高さ）→ 目の位置
  AR.eyeFromView = function (v) {
    const a = (Number(v.angle) * Math.PI) / 180;
    return [-v.distM * Math.cos(a), GROUND + Number(v.eyeH), v.distM * Math.sin(a)];
  };
  AR.validEye = (e) => Array.isArray(e) && e.length === 3 && e.every((v) => Number.isFinite(v) && Math.abs(v) < 200);

  // ---------------- マーカー ----------------
  //  外側 1 マスが明るい枠、中の 4×4 マスが番号。どの向きでも互いに 5 ビット以上違う
  const DICT = [39128, 19612, 64690, 34681, 4886, 12671, 1982, 44150, 53583, 51785];
  const S = 84;
  const mk = (id, x, y, s = S) => ({ id, x, y, s });
  AR.markers = [
    mk(0, G.corner + 14, G.top + 14),
    mk(1, G.cR - S - 14, G.top + 14),
    mk(2, G.corner + 14, G.f2 - S - 14),
    mk(3, G.cR - S - 14, G.f2 - S - 14),
    mk(4, G.aL + 10, G.aT + 9, 80),
    mk(5, G.aR - 92, G.aT + 9, 80),
    mk(6, G.cR + 14, G.f3 + 14),
    mk(7, G.dR - S - 14, G.f3 + 14),
    mk(8, G.aR + 8, G.f3top - 60, 80),
    mk(9, G.aR + 8, G.f2 - 94, 80),
  ];
  AR.drawMarkers = function (ctx, dx = 0) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    for (const m of AR.markers) {
      const c = m.s / 6;
      const q = 8;
      ctx.fillStyle = '#000';
      ctx.fillRect(m.x + dx - q, m.y - q, m.s + q * 2, m.s + q * 2);
      ctx.fillStyle = '#fff';
      ctx.fillRect(m.x + dx, m.y, m.s, m.s);
      ctx.fillStyle = '#000';
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (!((DICT[m.id] >> (y * 4 + x)) & 1)) ctx.fillRect(m.x + dx + c * (x + 1), m.y + c * (y + 1), c + 0.5, c + 0.5);
    }
    ctx.restore();
  };
  // マーカーの 4 隅の 3D 位置（左上から時計回り）
  const corners3 = AR.markers.map((m) => {
    const f = AR.faceAt(m.x + m.s / 2, m.y + m.s / 2);
    return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => f.to3(m.x + u * m.s, m.y + v * m.s));
  });

  // ---------------- 検出 ----------------
  const rot90 = (b) => {
    let r = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if ((b >> (y * 4 + x)) & 1) r |= 1 << (x * 4 + 3 - y);
    return r;
  };
  const LOOK = [];
  DICT.forEach((b, id) => {
    for (let k = 0; k < 4; k++) {
      LOOK.push({ id, k, b });
      b = rot90(b);
    }
  });
  const ham = (a, b) => {
    let n = 0;
    for (let v = a ^ b; v; v &= v - 1) n++;
    return n;
  };
  let buf = {};

  // 正方形 → 4 点 の射影変換
  function squareTo(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
    return (u, v) => {
      const w = g * u + h * v + 1;
      return [((x1 - x0 + g * x1) * u + (x3 - x0 + h * x3) * v + x0) / w, ((y1 - y0 + g * y1) * u + (y3 - y0 + h * y3) * v + y0) / w];
    };
  }

  // img: ImageData。戻り値 [{ id, q: 4 隅の画素位置（左上から時計回り） }]
  AR.detect = function (img) {
    const W = img.width, H = img.height, N = W * H, px = img.data;
    if (buf.N !== N) buf = { N, g: new Uint8Array(N), I: new Uint32Array((W + 1) * (H + 1)), lab: new Uint8Array(N), st: new Int32Array(N) };
    else if (buf.W !== W) buf.I = new Uint32Array((W + 1) * (H + 1));
    buf.W = W;
    const { g, I, lab, st } = buf;
    for (let i = 0, j = 0; i < N; i++, j += 4) g[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
    const W1 = W + 1;
    for (let y = 0; y < H; y++) {
      let s = 0;
      for (let x = 0; x < W; x++) {
        s += g[y * W + x];
        I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + s;
      }
    }
    // まわりの平均より明るい点を拾う
    const R = Math.max(8, Math.round(Math.max(W, H) / 22));
    for (let y = 0; y < H; y++) {
      const a = Math.max(0, y - R) * W1, b = Math.min(H, y + R) * W1, hh = Math.min(H, y + R) - Math.max(0, y - R);
      for (let x = 0; x < W; x++) {
        const l = Math.max(0, x - R), r = Math.min(W, x + R);
        const mean = (I[b + r] - I[a + r] - I[b + l] + I[a + l]) / ((r - l) * hh);
        lab[y * W + x] = g[y * W + x] > mean + 10 ? 1 : 0;
      }
    }
    const gray = (x, y) => {
      const xi = Math.max(0, Math.min(W - 2, Math.floor(x))), yi = Math.max(0, Math.min(H - 2, Math.floor(y)));
      const u = x - xi, v = y - yi, k = yi * W + xi;
      return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + W] * (1 - u) + g[k + W + 1] * u) * v;
    };
    const found = {};
    for (let s0 = 0; s0 < N; s0++) {
      if (lab[s0] !== 1) continue;
      // つながった明るい部分を集める
      let n = 0, top = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
      st[top++] = s0;
      lab[s0] = 2;
      const pts = [];
      while (top) {
        const k = st[--top], x = k % W, y = (k / W) | 0;
        n++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        let edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
        if (x > 0) lab[k - 1] === 1 ? ((lab[k - 1] = 2), (st[top++] = k - 1)) : lab[k - 1] || (edge = true);
        if (x < W - 1) lab[k + 1] === 1 ? ((lab[k + 1] = 2), (st[top++] = k + 1)) : lab[k + 1] || (edge = true);
        if (y > 0) lab[k - W] === 1 ? ((lab[k - W] = 2), (st[top++] = k - W)) : lab[k - W] || (edge = true);
        if (y < H - 1) lab[k + W] === 1 ? ((lab[k + W] = 2), (st[top++] = k + W)) : lab[k + W] || (edge = true);
        if (edge) pts.push(x, y);
      }
      const bw = x1 - x0, bh = y1 - y0;
      if (bw < 14 || bh < 14 || bw > W * 0.6 || bh > H * 0.6 || n < bw * bh * 0.2) continue;
      if (x0 < 2 || y0 < 2 || x1 > W - 3 || y1 > H - 3) continue;
      let q = quad(pts);
      if (!q) continue;
      q = refine(q, gray);
      const r = q && decode(q, gray);
      if (r && (!found[r.id] || found[r.id].err > r.err)) found[r.id] = r;
    }
    return Object.values(found);
  };

  // 輪郭の点から 4 隅を求める（対角の 2 点 → その線から両側に最も遠い点）
  function quad(p) {
    let cx = 0, cy = 0;
    const n = p.length / 2;
    for (let i = 0; i < p.length; i += 2) (cx += p[i]), (cy += p[i + 1]);
    const far = (x, y) => {
      let b = -1, k = 0;
      for (let i = 0; i < p.length; i += 2) {
        const d = (p[i] - x) ** 2 + (p[i + 1] - y) ** 2;
        if (d > b) (b = d), (k = i);
      }
      return [p[k], p[k + 1]];
    };
    const a = far(cx / n, cy / n), c = far(a[0], a[1]);
    let hi = 0, lo = 0, b = null, d = null;
    for (let i = 0; i < p.length; i += 2) {
      const s = (c[0] - a[0]) * (p[i + 1] - a[1]) - (c[1] - a[1]) * (p[i] - a[0]);
      if (s < lo) (lo = s), (b = [p[i], p[i + 1]]);
      if (s > hi) (hi = s), (d = [p[i], p[i + 1]]);
    }
    if (!b || !d) return null;
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (-lo / L < L * 0.1 || hi / L < L * 0.1) return null;
    return [a, b, c, d]; // 画面上で時計回り
  }

  // 各辺を明るさの変わり目に合わせ直し、1 画素より細かく隅を求める
  function refine(q, gray) {
    const mx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, my = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    const lines = [];
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 8) return null;
      let nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L;
      if ((a[0] - mx) * nx + (a[1] - my) * ny < 0) (nx = -nx), (ny = -ny);
      const w = Math.min(3.5, L / 8);
      const P = [];
      for (let k = 1; k < 12; k++) {
        const u = 0.08 + (k / 12) * 0.84, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u;
        let sw = 0, sp = 0;
        for (let s = -w; s <= w; s += 0.5) {
          const d = Math.max(0, gray(x + nx * (s - 0.5), y + ny * (s - 0.5)) - gray(x + nx * (s + 0.5), y + ny * (s + 0.5)));
          sw += d * d;
          sp += d * d * s;
        }
        if (sw > 20) P.push([x + (nx * sp) / sw, y + (ny * sp) / sw]);
      }
      if (P.length < 5) return null;
      let c = fit(P);
      const keep = P.filter((p) => Math.abs(c.nx * p[0] + c.ny * p[1] - c.d) < 1);
      if (keep.length >= 5) c = fit(keep);
      lines.push(c);
    }
    const out = [];
    for (let i = 0; i < 4; i++) {
      const a = lines[(i + 3) % 4], b = lines[i], det = a.nx * b.ny - a.ny * b.nx;
      if (Math.abs(det) < 0.1) return null;
      out.push([(a.d * b.ny - b.d * a.ny) / det, (a.nx * b.d - b.nx * a.d) / det]);
      if (Math.hypot(out[i][0] - q[i][0], out[i][1] - q[i][1]) > 8) return null;
    }
    return out;
  }
  function fit(P) {
    let x = 0, y = 0, xx = 0, xy = 0, yy = 0;
    for (const p of P) (x += p[0]), (y += p[1]);
    x /= P.length;
    y /= P.length;
    for (const p of P) (xx += (p[0] - x) ** 2), (xy += (p[0] - x) * (p[1] - y)), (yy += (p[1] - y) ** 2);
    const t = 0.5 * Math.atan2(2 * xy, xx - yy), nx = -Math.sin(t), ny = Math.cos(t);
    return { nx, ny, d: nx * x + ny * y };
  }

  function decode(q, gray) {
    const at = squareTo(q);
    const v = [];
    let lo = 255, hi = 0;
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 6; x++) {
        let s = 0;
        for (const [a, b] of [[0, 0], [-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) s += gray(...at((x + 0.5 + a) / 6, (y + 0.5 + b) / 6));
        s /= 5;
        v.push(s);
        lo = Math.min(lo, s);
        hi = Math.max(hi, s);
      }
    if (hi - lo < 25) return null;
    const th = (lo + hi) / 2;
    let bits = 0;
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 6; x++) {
        const on = v[y * 6 + x] > th;
        if (x === 0 || y === 0 || x === 5 || y === 5) {
          if (!on) return null;
        } else if (on) bits |= 1 << ((y - 1) * 4 + x - 1);
      }
    let best = null, err = 2;
    for (const l of LOOK) {
      const e = ham(l.b, bits);
      if (e < err) (err = e), (best = l);
    }
    // l.k 回まわした模様に見えている → 隅の順番を戻す
    return best && { id: best.id, err, q: [0, 1, 2, 3].map((i) => q[(i + best.k) % 4]) };
  }

  // ---------------- 撮影地点の計算 ----------------
  //  未知数: カメラの向き（回転ベクトル）・目の位置・焦点距離。再投影のずれが最小になるように解く
  function rotv(r) {
    const t = Math.hypot(r[0], r[1], r[2]) || 1e-9, x = r[0] / t, y = r[1] / t, z = r[2] / t, c = Math.cos(t), s = Math.sin(t), k = 1 - c;
    return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
  }
  const mul = (a, b) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]));
  // E から T を見る向き（カメラ座標は x 右・y 下・z 前）
  AR.lookAt = function (E, T) {
    const z = [T[0] - E[0], T[1] - E[1], T[2] - E[2]], l = Math.hypot(...z);
    z.forEach((v, i) => (z[i] = v / l));
    const h = Math.hypot(z[0], z[2]), x = [-z[2] / h, 0, z[0] / h];
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return [...x, ...y, ...z];
  };
  // s = { R, E, lf }, 画面中心を原点とする px を返す
  function cam(s, P) {
    const X = P[0] - s.E[0], Y = P[1] - s.E[1], Z = P[2] - s.E[2], R = s.R;
    const z = R[6] * X + R[7] * Y + R[8] * Z, f = Math.exp(s.lf);
    if (z < 0.1) return [1e4, 1e4];
    return [(f * (R[0] * X + R[1] * Y + R[2] * Z)) / z, (f * (R[3] * X + R[4] * Y + R[5] * Z)) / z];
  }
  const step = (s, d) => ({ R: mul(rotv([d[0], d[1], d[2]]), s.R), E: [s.E[0] + d[3], s.E[1] + d[4], s.E[2] + d[5]], lf: s.lf + d[6] });
  function resid(s, pts, lf0) {
    const r = [];
    for (const p of pts) {
      const q = cam(s, p.P);
      const ex = q[0] - p.u, ey = q[1] - p.v, w = 1 / Math.sqrt(1 + (ex * ex + ey * ey) / 400); // 大きく外れた点の影響を弱める
      r.push(ex * w, ey * w);
    }
    r.push((s.lf - lf0) / 0.12, (s.E[1] - (GROUND + 1.6)) / 2.5); // 画角と目の高さは、ふつうの値から大きく離れない
    return r;
  }
  const cost = (r) => r.reduce((a, v) => a + v * v, 0);
  function solve7(A, b) {
    const n = 7, M = A.map((row, i) => [...row, b[i]]);
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      [M[i], M[p]] = [M[p], M[i]];
      if (Math.abs(M[i][i]) < 1e-12) return null;
      for (let j = i + 1; j < n; j++) {
        const k = M[j][i] / M[i][i];
        for (let c = i; c <= n; c++) M[j][c] -= k * M[i][c];
      }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let s = M[i][n];
      for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
      x[i] = s / M[i][i];
    }
    return x;
  }
  function lm(s, pts, lf0, iters) {
    const H = [1e-4, 1e-4, 1e-4, 1e-3, 1e-3, 1e-3, 1e-4];
    let r = resid(s, pts, lf0), c = cost(r), lam = 1e-2;
    for (let it = 0; it < iters; it++) {
      const J = H.map((h, k) => {
        const d = [0, 0, 0, 0, 0, 0, 0];
        d[k] = h;
        return resid(step(s, d), pts, lf0).map((v, i) => (v - r[i]) / h);
      });
      const A = J.map((a) => J.map((b) => a.reduce((t, v, i) => t + v * b[i], 0)));
      const g = J.map((a) => -a.reduce((t, v, i) => t + v * r[i], 0));
      let ok = false;
      for (let tr = 0; tr < 6 && !ok; tr++) {
        const d = solve7(A.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lam) + 1e-9 : v))), g);
        if (d) {
          const s2 = step(s, d), r2 = resid(s2, pts, lf0), c2 = cost(r2);
          if (c2 < c) {
            ok = true;
            const small = c - c2 < c * 1e-5;
            (s = s2), (r = r2), (c = c2), (lam = Math.max(1e-7, lam / 8));
            if (small) return { s, c };
            break;
          }
        }
        lam *= 8;
      }
      if (!ok) break;
    }
    return { s, c };
  }

  // found: detect の結果、W・H: 画像の大きさ、prev: 前回の結果（あれば速い）
  //  fov: カメラの長辺の画角の目安（度）。戻り値 { E, err: ずれの平均 px, n, s } か null
  AR.solve = function (found, W, H, prev, fov = 65) {
    if (found.length < 2) return null;
    const run = (list) => {
      const pts = list.flatMap((m) => m.q.map((q, i) => ({ P: corners3[m.id][i], u: q[0] - W / 2, v: q[1] - H / 2 })));
      const lf0 = Math.log(Math.max(W, H) / 2 / Math.tan((fov * Math.PI) / 360));
      let best = null;
      if (prev && prev.W === W && prev.H === H) best = lm(prev.s, pts, lf0, 12);
      if (!best || best.c > pts.length * 4) {
        const T = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p.P[k], 0) / pts.length);
        const init = [];
        for (const a of [-20, 10, 40, 70, 100, 130])
          for (const d of [10, 20, 35]) {
            const s = { E: AR.eyeFromView({ angle: a, distM: d, eyeH: 1.6 }), lf: lf0 };
            s.R = AR.lookAt(s.E, T);
            init.push({ s, c: cost(resid(s, pts, lf0)) });
          }
        init.sort((a, b) => a.c - b.c);
        for (const i of init.slice(0, 5)) {
          const o = lm(i.s, pts, lf0, 40);
          if (!best || o.c < best.c) best = o;
        }
      }
      const errs = list.map((m, k) => {
        let e = 0;
        for (let i = 0; i < 4; i++) {
          const p = pts[k * 4 + i], q = cam(best.s, p.P);
          e += Math.hypot(q[0] - p.u, q[1] - p.v) / 4;
        }
        return e;
      });
      return { s: best.s, errs, err: errs.reduce((a, b) => a + b, 0) / errs.length };
    };
    let r = run(found);
    const lim = Math.max(W, H) * 0.006;
    const good = found.filter((m, i) => r.errs[i] < lim * 2);
    if (r.err > lim && good.length >= 2 && good.length < found.length) r = run((found = good));
    if (r.err > lim || !AR.validEye(r.s.E) || r.s.E[2] < 0.5) return null;
    return { E: r.s.E, err: r.err, n: found.length, s: r.s, W, H };
  };
})();
