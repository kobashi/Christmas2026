// プロジェクションマッピング用の補助機能
//  - マスク（投影しない範囲）: 窓・ガラスなど。常に黒で塗りつぶす（ショーでも有効）
//  - 参考写真: 投影位置から撮った建物の写真を、4 隅を指定して正面に補正し、編集画面に重ねる
//  - プロジェクター分割ガイド: 複数台で分けて投影するときの、各台の範囲と重なり（エッジブレンド）
(function () {
  const HW = window.HW;
  const M = (HW.mapping = {});

  // ---------------- マスク ----------------
  // 全ての描画の最後に呼ぶ。マスクの下は何も投影しない
  M.drawMasks = function (ctx, layout) {
    const masks = (layout && layout.masks) || [];
    if (!masks.length) return;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#000';
    for (const m of masks) {
      if (m.enabled === false) continue;
      ctx.fillRect(m.x, m.y, m.w, m.h);
    }
    ctx.restore();
  };

  // 物理演算用の障害物（「キャラが通り抜けない」にしたマスクを含める）
  M.physicsLayout = function (layout) {
    const masks = (layout.masks || []).filter((m) => m.solid && m.enabled !== false);
    return { zones: layout.zones, obstacles: layout.obstacles.concat(masks) };
  };

  // ---------------- 面ごとの明るさ補正 ----------------
  //  斜めから投写すると、面によって（また同じ面でも角側と外側で）明るさが変わる。
  //  左右の面それぞれ「角側」「外側」の倍率を決め、その間は直線的に変える。
  //  1 未満は黒を重ねて暗く、1 より大きいときは画面を加算で重ねて明るくする
  //  （プロジェクターの最大の明るさは超えられないので、明るい面を暗くして合わせるのが基本）。
  M.faceGainAt = function (st, cx, LW) {
    const f = st.faces || {};
    const n = (v) => (isNaN(Number(v)) ? 1 : Number(v));
    return (x) => {
      if (x <= cx) {
        const u = cx > 0 ? x / cx : 1; // 0 = 外側, 1 = 角
        return n(f.lo) + (n(f.lc) - n(f.lo)) * u;
      }
      const u = LW > cx ? (x - cx) / (LW - cx) : 0; // 0 = 角, 1 = 外側
      return n(f.rc) + (n(f.ro) - n(f.rc)) * u;
    };
  };

  function gainGradient(ctx, gainAt, cx, LW, alphaOf, rgb) {
    const g = ctx.createLinearGradient(0, 0, LW, 0);
    const N = 8;
    const add = (x, a) => g.addColorStop(Math.min(1, Math.max(0, x / LW)), `rgba(${rgb},${Math.min(1, Math.max(0, a)).toFixed(3)})`);
    const c = Math.min(LW, Math.max(0, cx));
    for (let i = 0; i <= N; i++) add((c * i) / N, alphaOf(gainAt((c * i) / N)));
    // 角で値が切り替わる（同じ位置に 2 つ目の色を置く）
    for (let i = 0; i <= N; i++) {
      const x = c + ((LW - c) * i) / N;
      add(x, alphaOf(gainAt(i === 0 ? c + 0.001 : x)));
    }
    return g;
  }

  let boostCanvas = null;
  // ctx は論理座標（setTransform 済み）。全ての描画のあと、マスクの前に呼ぶ
  M.applyFaceGain = function (ctx, st, layout, LW, LH) {
    const f = st.faces || {};
    const vals = ['lc', 'lo', 'rc', 'ro'].map((k) => (isNaN(Number(f[k])) ? 1 : Number(f[k])));
    if (vals.every((v) => Math.abs(v - 1) < 0.001)) return;
    const cx = Number(layout.view && layout.view.corner);
    const gainAt = M.faceGainAt(st, isNaN(cx) ? LW / 2 : cx, LW);
    const cxx = isNaN(cx) ? LW / 2 : cx;
    // 明るくする部分：今の画面を写し、倍率に応じた濃さで加算する
    if (vals.some((v) => v > 1)) {
      const cv = ctx.canvas;
      if (!boostCanvas) boostCanvas = document.createElement('canvas');
      if (boostCanvas.width !== cv.width || boostCanvas.height !== cv.height) {
        boostCanvas.width = cv.width;
        boostCanvas.height = cv.height;
      }
      const b = boostCanvas.getContext('2d');
      b.setTransform(1, 0, 0, 1, 0, 0);
      b.globalCompositeOperation = 'copy';
      b.drawImage(cv, 0, 0);
      b.globalCompositeOperation = 'destination-in';
      const k = cv.height / LH;
      b.setTransform(k, 0, 0, k, 0, 0);
      b.fillStyle = gainGradient(b, gainAt, cxx, LW, (g) => g - 1, '255,255,255');
      b.fillRect(0, 0, LW, LH);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(boostCanvas, 0, 0);
      ctx.restore();
    }
    // 暗くする部分：黒を重ねる
    if (vals.some((v) => v < 1)) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = gainGradient(ctx, gainAt, cxx, LW, (g) => 1 - g, '0,0,0');
      ctx.fillRect(0, 0, LW, LH);
      ctx.restore();
    }
  };

  // 明るさ確認パターン：両方の面に同じ明るさの灰色・白の帯・格子を出し、見比べて補正を合わせる
  M.drawTestPattern = function (ctx, st, layout, LW, LH) {
    const cx = Number(layout.view && layout.view.corner);
    ctx.save();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, LW, LH);
    // 明るさの段階（下から 25% / 50% / 75% / 100%）
    const steps = [0.25, 0.5, 0.75, 1];
    const bandH = LH / 6;
    ctx.fillStyle = 'rgb(128,128,128)';
    ctx.fillRect(0, 0, LW, LH - bandH * steps.length);
    steps.forEach((v, i) => {
      const c = Math.round(255 * v);
      ctx.fillStyle = `rgb(${c},${c},${c})`;
      ctx.fillRect(0, LH - bandH * (i + 1), LW, bandH);
    });
    // 格子
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= LW; x += 120) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LH);
    }
    for (let y = 0; y <= LH; y += 120) {
      ctx.moveTo(0, y);
      ctx.lineTo(LW, y);
    }
    ctx.stroke();
    // 角
    if (!isNaN(cx)) {
      ctx.strokeStyle = '#ff5ce0';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, LH);
      ctx.stroke();
    }
    // ラベル
    ctx.fillStyle = '#000';
    ctx.font = '700 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const f = st.faces || {};
    const lab = (x, name, a, b) => {
      ctx.fillText(name, x, 90);
      ctx.font = '600 30px system-ui, sans-serif';
      ctx.fillText(`角側 ${a} / 外側 ${b}`, x, 140);
      ctx.font = '700 44px system-ui, sans-serif';
    };
    if (!isNaN(cx)) {
      lab(cx / 2, '左の面', f.lc, f.lo);
      lab(cx + (LW - cx) / 2, '右の面', f.rc, f.ro);
    }
    ctx.font = '600 26px system-ui, sans-serif';
    ctx.fillText('灰色の明るさが左右・角側と外側でそろうように「面ごとの明るさ」を調整', LW / 2, LH - bandH * 4 - 24);
    ctx.restore();
  };

  // ---------------- プロジェクター分割 ----------------
  //  count 台を横（h）または縦（v）に並べ、隣り合う台が overlap（1 台の幅に対する割合）だけ重なる
  M.projectorRects = function (st, LW, LH) {
    const P = st.projectors || {};
    const n = Math.max(1, Math.round(P.count || 1));
    const o = Math.min(0.5, Math.max(0, Number(P.overlap) || 0));
    const vert = P.dir === 'v';
    const total = vert ? LH : LW;
    const size = total / (n - (n - 1) * o);
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = i * size * (1 - o);
      out.push(vert ? { i, x: 0, y: a, w: LW, h: size } : { i, x: a, y: 0, w: size, h: LH });
    }
    return out;
  };

  const PCOL = ['#ffd84a', '#3df2ff', '#ff5ce0', '#3dff6e', '#ff9a3a', '#ffffff'];
  M.drawProjectors = function (ctx, st, LW, LH) {
    const P = st.projectors || {};
    if (!P.show || (P.count || 1) < 2) return;
    const rects = M.projectorRects(st, LW, LH);
    ctx.save();
    ctx.font = '700 28px system-ui, sans-serif';
    ctx.textBaseline = 'bottom';
    // 重なり部分（エッジブレンド）
    for (let i = 1; i < rects.length; i++) {
      const a = rects[i - 1];
      const b = rects[i];
      const ov = P.dir === 'v' ? { x: 0, y: b.y, w: LW, h: a.y + a.h - b.y } : { x: b.x, y: 0, w: a.x + a.w - b.x, h: LH };
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(ov.x, ov.y, ov.w, ov.h);
    }
    rects.forEach((r, i) => {
      const c = PCOL[i % PCOL.length];
      ctx.strokeStyle = c;
      ctx.lineWidth = 3;
      ctx.setLineDash([22, 10]);
      ctx.strokeRect(r.x + 3 + i * 4, r.y + 3 + i * 4, r.w - 6 - i * 8, r.h - 6 - i * 8);
      ctx.setLineDash([]);
      ctx.fillStyle = c;
      ctx.fillText(`P${i + 1}`, r.x + 16 + i * 4, r.y + r.h - 14 - i * 4);
    });
    ctx.restore();
  };

  // 出力解像度（実ピクセル）での各台の範囲。MadMapper で入力を切り出すときの目安
  M.projectorPixels = function (st) {
    const LH = HW.LOGICAL_H;
    const LW = (LH * st.width) / st.height;
    const k = st.height / LH;
    return M.projectorRects(st, LW, LH).map((r) => ({
      x: Math.round(r.x * k),
      y: Math.round(r.y * k),
      w: Math.round(r.w * k),
      h: Math.round(r.h * k),
    }));
  };

  // ---------------- 参考写真（4 隅で正面補正） ----------------
  // corners: 写真上の [左上, 右上, 右下, 左下]（0〜1 の正規化座標）

  // 単位正方形 → 四角形 の射影変換
  function squareToQuad(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2;
    const dx2 = x3 - x2;
    const dy1 = y1 - y2;
    const dy2 = y3 - y2;
    const sx = x0 - x1 + x2 - x3;
    const sy = y0 - y1 + y2 - y3;
    let g = 0;
    let h = 0;
    if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
      const den = dx1 * dy2 - dx2 * dy1;
      g = (sx * dy2 - dx2 * sy) / den;
      h = (dx1 * sy - sx * dy1) / den;
    }
    const a = x1 - x0 + g * x1;
    const b = x3 - x0 + h * x3;
    const d = y1 - y0 + g * y1;
    const e = y3 - y0 + h * y3;
    return (u, v) => {
      const w = g * u + h * v + 1;
      return [(a * u + b * v + x0) / w, (d * u + e * v + y0) / w];
    };
  }

  // 三角形 s（写真）を三角形 d（キャンバス）へアフィン変換して描く
  function drawTri(ctx, img, s, d) {
    const [[sx0, sy0], [sx1, sy1], [sx2, sy2]] = s;
    const [[dx0, dy0], [dx1, dy1], [dx2, dy2]] = d;
    // (sx, sy, 1) → dx, dy となる係数を 3 元連立方程式（クラメルの公式）で求める
    const det = sx0 * (sy1 - sy2) - sy0 * (sx1 - sx2) + (sx1 * sy2 - sx2 * sy1);
    if (Math.abs(det) < 1e-9) return;
    const solve = (r0, r1, r2) => [
      (r0 * (sy1 - sy2) - sy0 * (r1 - r2) + (r1 * sy2 - r2 * sy1)) / det,
      (sx0 * (r1 - r2) - r0 * (sx1 - sx2) + (sx1 * r2 - sx2 * r1)) / det,
      (sx0 * (sy1 * r2 - sy2 * r1) - sy0 * (sx1 * r2 - sx2 * r1) + r0 * (sx1 * sy2 - sx2 * sy1)) / det,
    ];
    const [a, c, e] = solve(dx0, dx1, dx2);
    const [b, dd, f] = solve(dy0, dy1, dy2);
    ctx.save();
    // 継ぎ目が出ないよう、三角形を少し外側に広げてクリップ
    const cx = (dx0 + dx1 + dx2) / 3;
    const cy = (dy0 + dy1 + dy2) / 3;
    ctx.beginPath();
    [[dx0, dy0], [dx1, dy1], [dx2, dy2]].forEach(([x, y], i) => {
      const k = 1 + 0.9 / Math.max(1, Math.hypot(x - cx, y - cy));
      const X = cx + (x - cx) * k;
      const Y = cy + (y - cy) * k;
      if (i) ctx.lineTo(X, Y);
      else ctx.moveTo(X, Y);
    });
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, b, c, dd, e, f);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  // 正面補正した画像（キャンバスの論理サイズ）をキャッシュして返す
  let cache = { key: '', canvas: null };
  M.rectified = function (ref, img, LW, LH) {
    const key = [ref.src.length, ref.src.slice(-40), JSON.stringify(ref.corners), LW, LH].join('|');
    if (cache.key === key) return cache.canvas;
    const cv = document.createElement('canvas');
    // 編集用の下絵なので解像度は控えめに
    const S = 0.6;
    cv.width = Math.round(LW * S);
    cv.height = Math.round(LH * S);
    const ctx = cv.getContext('2d');
    const q = ref.corners.map(([u, v]) => [u * img.width, v * img.height]);
    const map = squareToQuad(q);
    const N = 24;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const u0 = i / N;
        const u1 = (i + 1) / N;
        const v0 = j / N;
        const v1 = (j + 1) / N;
        const s00 = map(u0, v0);
        const s10 = map(u1, v0);
        const s11 = map(u1, v1);
        const s01 = map(u0, v1);
        const d00 = [u0 * cv.width, v0 * cv.height];
        const d10 = [u1 * cv.width, v0 * cv.height];
        const d11 = [u1 * cv.width, v1 * cv.height];
        const d01 = [u0 * cv.width, v1 * cv.height];
        drawTri(ctx, img, [s00, s10, s11], [d00, d10, d11]);
        drawTri(ctx, img, [s00, s11, s01], [d00, d11, d01]);
      }
    }
    cache = { key, canvas: cv };
    return cv;
  };

  // 写真を読み込む（大きすぎる写真は縮小して保存容量を抑える）
  M.loadPhoto = function (file, done) {
    const rd = new FileReader();
    rd.onload = () => {
      const img = new Image();
      img.onload = () => {
        const MAX = 1600;
        const k = Math.min(1, MAX / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k);
        cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        done(cv.toDataURL('image/jpeg', 0.82));
      };
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  };

  // 参考写真の Image を共有（src が変わったら読み直す）
  const imgCache = { src: '', img: null, ready: false };
  M.refImage = function (ref) {
    if (!ref || !ref.src) return null;
    if (imgCache.src !== ref.src) {
      imgCache.src = ref.src;
      imgCache.ready = false;
      imgCache.img = new Image();
      imgCache.img.onload = () => (imgCache.ready = true);
      imgCache.img.src = ref.src;
    }
    return imgCache.ready ? imgCache.img : null;
  };

  // 4 隅合わせモードで、写真をキャンバスに収めるときの配置
  M.photoFit = function (img, LW, LH) {
    const k = Math.min(LW / img.width, LH / img.height);
    const w = img.width * k;
    const h = img.height * k;
    return { x: (LW - w) / 2, y: (LH - h) / 2, w, h };
  };
})();
