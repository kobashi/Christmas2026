// アダプティブ 3D 錯視（投影側）
//  スマホから届いた目の位置に合わせて、立体の場面を建物の各面に描き直す。
//  スマホのカメラ越しに見ると、塔の中や壁の手前に本物の立体があるように見える。
//  （ほかの場所から見ると形がゆがむ。同時に合わせられるのは 1 人分だけ）
(function () {
  const HW = window.HW;
  const AR = HW.ar;
  const G = HW.venueGeom;
  const C = HW.C;
  const hs = HW.util.hash;
  const pm = AR.PPM;
  const TW = (G.cR - G.corner) / pm; // 塔の幅・奥行き・高さ（m）
  const TD = 5.5;
  const TH = (G.f2 - G.top) / pm;

  // ---------------- 目の位置 ----------------
  AR.eye = null; // 今描いている目の位置
  AR.target = null; // スマホから届いた位置
  AR.seen = -1e9;
  AR.setEye = function (e) {
    if (!AR.validEye(e)) return;
    AR.target = e;
    AR.seen = performance.now();
  };
  AR.live = () => performance.now() - AR.seen < 4000;
  // 毎フレーム呼ぶ。届いた位置へなめらかに寄せ、途切れたら設定の観覧地点へ戻す
  AR.tick = function (view, dt) {
    const home = AR.eyeFromView(view);
    const live = AR.live();
    const to = live ? AR.target : home;
    if (!AR.eye) AR.eye = to.slice();
    const k = 1 - Math.exp(-dt / (live ? 0.12 : 0.8));
    AR.eye = AR.eye.map((v, i) => v + (to[i] - v) * k);
  };

  // ---------------- 立体の部品（面 = { v: 頂点[], c: 色, s: 線の色 }） ----------------
  const shade = (hex, k) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgb(${[16, 8, 0].map((s) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k)))).join()})`;
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((v) => v / l);
  };
  const L = norm([-0.4, 0.75, 0.55]);
  const lum = (v) => {
    const n = norm(cross(sub(v[1], v[0]), sub(v[2], v[0])));
    return { n, k: 0.55 + 0.6 * Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) };
  };
  const spin = (p, a, o) => [o[0] + p[0] * Math.cos(a) + p[2] * Math.sin(a), o[1] + p[1], o[2] - p[0] * Math.sin(a) + p[2] * Math.cos(a)];

  // リボン付きの箱（中心 o、一辺 s、回転 a）
  function gift(o, s, a, col, rib) {
    const h = s / 2;
    const box = [
      [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
      [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]],
      [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]],
      [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
      [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]],
      [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
    ];
    const out = [];
    for (const q of box) {
      const v = q.map((p) => spin(p.map((c) => c * h), a, o));
      const mix = (u, w) => [0, 1, 2].map((i) => (v[0][i] * (1 - u) + v[1][i] * u) * (1 - w) + (v[3][i] * (1 - u) + v[2][i] * u) * w);
      const band = (u0, u1, w0, w1) => ({ v: [mix(u0, w0), mix(u1, w0), mix(u1, w1), mix(u0, w1)], c: rib });
      out.push({ v, c: col, s: '#ffffff', deco: [band(0.4, 0.6, 0, 1), band(0, 1, 0.4, 0.6)] });
    }
    return { o, f: out };
  }
  // 円すい（ツリーの 1 段）
  function cone(o, r, h, a, col) {
    const n = 14, f = [], tip = [o[0], o[1] + h, o[2]];
    for (let i = 0; i < n; i++) {
      const p = (k) => spin([Math.cos((k / n) * 6.2832) * r, 0, -Math.sin((k / n) * 6.2832) * r], a, o);
      f.push({ v: [p(i), p(i + 1), tip], c: col });
      f.push({ v: [o, p(i + 1), p(i)], c: col });
    }
    return { o: [o[0], o[1] + h / 3, o[2]], f };
  }
  // 厚みのある星
  function star3(o, r, a, col) {
    const f = [], P = [];
    for (let i = 0; i < 10; i++) {
      const t = Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r;
      P.push([Math.cos(t) * q, Math.sin(t) * q, 0]);
    }
    for (let i = 0; i < 10; i++) {
      const p = P[i], q = P[(i + 1) % 10];
      f.push({ v: [[0, 0, r * 0.35], p, q].map((x) => spin(x, a, o)), c: col });
      f.push({ v: [[0, 0, -r * 0.35], q, p].map((x) => spin(x, a, o)), c: col });
    }
    return { o, f, glow: C.gold };
  }

  const GIFTS = [['#ff4646', '#ffd84a'], ['#3dff6e', '#ff4646'], ['#4aa8ff', '#ffffff'], ['#d070ff', '#ffd84a'], ['#ffd84a', '#ff4646'], ['#ff5ce0', '#ffffff']];

  // 時刻 t の場面
  function build(t) {
    const list = [];
    const cx = TW * 0.52, cz = -2.4;
    // 塔の中の大きなツリーと星
    const a = t * 0.35;
    [[0.7, 1.95, 3.3], [2.6, 1.6, 2.9], [4.4, 1.15, 2.5]].forEach(([y, r, h]) => list.push(cone([cx, y, cz], r, h, a, '#1fc455')));
    list.push(star3([cx, 7.45, cz], 0.85, t * 0.9, '#ffd84a'));
    // 塔の角をはさんで回るプレゼント（壁の手前へ出てくる）
    for (let i = 0; i < 6; i++) {
      const w = t * 0.45 + (i / 6) * Math.PI * 2;
      list.push(gift([cx + Math.cos(w) * 3.6, 3.9 + Math.sin(w * 2 + i) * 1.1, cz + Math.sin(w) * 3.9], 1.05, t * 0.8 + i, ...GIFTS[i]));
    }
    // 2 階の壁（D）から順に突き出す箱
    const dx0 = TW;
    for (let i = 0; i < 5; i++) {
      const out = Math.sin(t * 1.3 - i * 0.9) * 0.9;
      list.push(gift([dx0 + 2.1 + i * 1.32, 1.35, -1 + out], 1.05, 0, ...GIFTS[(i + 2) % 6]));
    }
    // テラスの下の壁（A）の前を流れる星
    for (let i = 0; i < 4; i++) {
      const u = (t * 0.06 + i / 4) % 1;
      list.push(star3([-7.2 + u * 5.6, 3.72, -0.9], 0.5, t * 1.5 + i, '#ffd84a'));
    }
    return list;
  }
  // 塔の内側の部屋（床・壁・3 階の床の線）
  function room() {
    const l = [], P = (x, y, z) => [x, y, z], n = 6;
    for (const y of [0, TH]) {
      for (let i = 0; i <= n; i++) {
        l.push([P((TW * i) / n, y, 0), P((TW * i) / n, y, -TD)]);
        l.push([P(0, y, (-TD * i) / n), P(TW, y, (-TD * i) / n)]);
      }
    }
    for (const [x, z] of [[0, -TD], [TW / 2, -TD], [TW, -TD], [TW, 0], [TW, -TD / 2]]) l.push([P(x, 0, z), P(x, TH, z)]);
    for (const y of [G.f2 - G.f3, G.f2 - G.f3top].map((v) => v / pm)) l.push([P(0, y, -TD), P(TW, y, -TD)], [P(TW, y, 0), P(TW, y, -TD)]);
    return l;
  }
  const ROOM = room();

  // ---------------- 描画 ----------------
  function drawFace(ctx, E, f, list, t, dx) {
    const pr = (p) => {
      const q = AR.project(E, p, f);
      return q && [q[0] + dx, q[1]];
    };
    const poly = (v) => {
      const q = v.map(pr);
      if (q.some((p) => !p)) return false;
      ctx.beginPath();
      q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      return true;
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.r[0] + dx, f.r[1], f.r[2] - f.r[0], f.r[3] - f.r[1]);
    ctx.clip();
    ctx.fillStyle = '#000';
    ctx.fillRect(f.r[0] + dx, f.r[1], f.r[2] - f.r[0], f.r[3] - f.r[1]);
    ctx.lineJoin = ctx.lineCap = 'round';
    if (f.name === 'B' || f.name === 'C') {
      ctx.strokeStyle = '#3d8cff';
      ctx.lineWidth = HW.lw(2);
      ctx.beginPath();
      for (const [a, b] of ROOM) {
        const p = pr(a), q = pr(b);
        if (p && q) ctx.moveTo(p[0], p[1]), ctx.lineTo(q[0], q[1]);
      }
      ctx.stroke();
    }
    for (const o of list) {
      if (o.glow) HW.glow(ctx, o.glow, 18);
      for (const s of o.f) {
        const { n, k } = lum(s.v);
        const e = sub(E, s.v[0]);
        if (n[0] * e[0] + n[1] * e[1] + n[2] * e[2] <= 0 || !poly(s.v)) continue;
        ctx.fillStyle = ctx.strokeStyle = shade(s.c, k);
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.stroke(); // 三角形の継ぎ目を埋める
        for (const d of s.deco || []) if (poly(d.v)) (ctx.fillStyle = shade(d.c, k)), ctx.fill();
        if (s.s && poly(s.v)) (ctx.strokeStyle = shade(s.c, k * 1.5)), (ctx.lineWidth = HW.lw(1.8)), ctx.stroke();
      }
      HW.noGlow(ctx);
    }
    // 奥行きのある雪
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 90; i++) {
      const y = TH - ((hs(i * 5.1) * TH + t * (0.5 + hs(i) * 0.5)) % TH);
      const p = [-8 + hs(i * 2.7) * 25 + Math.sin(t + i) * 0.2, y, -5 + hs(i * 9.3) * 9];
      const q = pr(p);
      if (!q) continue;
      const s = Math.min(3, Math.hypot(E[0], E[2]) / Math.max(1, Math.hypot(E[0] - p[0], E[2] - p[2])));
      ctx.beginPath();
      ctx.arc(q[0], q[1], 3 * s, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  HW.props.ar_stage = {
    label: 'アダプティブ立体（スマホの位置に合わせる）',
    illusion: true,
    world: true,
    w: 600,
    h: 480,
    params: {},
    draw(ctx, p, t) {
      const E = AR.eye || AR.eyeFromView(HW.defaultView());
      const dx = (HW.view3d.LW - 1920) / 2;
      const far = (o) => Math.hypot(o.o[0] - E[0], o.o[1] - E[1], o.o[2] - E[2]);
      const list = build(t).sort((a, b) => far(b) - far(a));
      for (const f of AR.faces) drawFace(ctx, E, f, list, t, dx);
    },
  };

  AR.scene = () => ({
    id: HW.util.uid(), name: 'AR: スマホでのぞく立体の塔', theme: 'black', music: 'deck', duration: 60, enabled: true, markers: true,
    items: [{ id: HW.util.uid(), kind: 'prop', type: 'ar_stage', x: 960, y: 1040, scale: 1, flip: false, sound: true, params: {} }],
  });

  // ---------------- 中継サーバーとの通信 ----------------
  AR.status = '';
  AR.connect = function (url) {
    let ws;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      AR.status = '中継サーバーの URL が正しくありません';
      return;
    }
    ws.onopen = () => {
      AR.status = 'スマホ待ち';
      ws.send(JSON.stringify({ type: 'hello', role: 'show' }));
    };
    ws.onmessage = (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch (e) {
        return;
      }
      if (m.type === 'pose') AR.setEye(m.e);
      if (m.type === 'count') AR.status = m.phones ? `スマホ ${m.phones} 台` : 'スマホ待ち';
    };
    ws.onclose = () => {
      AR.status = '中継サーバーに接続できません（再接続中）';
      setTimeout(() => AR.connect(url), 2000);
    };
  };
  // ?relay= があればそれを、なければ開いているサーバーを使う
  AR.relayUrl = function () {
    const r = new URLSearchParams(location.search).get('relay');
    if (r) return r.replace(/^http/, 'ws').replace(/\/?$/, '').replace(/(\/ws)?$/, '/ws');
    return location.protocol.startsWith('http') ? `${location.origin.replace(/^http/, 'ws')}/ws` : '';
  };
})();
