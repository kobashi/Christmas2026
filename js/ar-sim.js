// シミュレータ（?ar&sim）: 投影した建物を好きな場所から眺める。現場がなくても、
//  マーカーの検出 → 撮影地点の計算 → 立体の描き直し、の一連の流れを PC だけで確かめられる
(function () {
  const HW = window.HW;
  const AR = HW.ar;
  const SIM = (AR.sim = { angle: 45, dist: 20, eyeH: 1.6, fov: 65, on: true });

  SIM.eye = () => AR.eyeFromView({ angle: SIM.angle, distM: SIM.dist, eyeH: SIM.eyeH });

  // 目とカメラの向きから、行列（列優先）を作る
  function matrix(E, W, H) {
    const R = AR.lookAt(E, [1, 4.2, -0.5]);
    const f = 1 / Math.tan((SIM.fov * Math.PI) / 360), n = 0.1, z = 200;
    const m = Math.max(W, H);
    const fx = (f * m) / W, fy = (f * m) / H;
    const row = (k) => [R[k * 3], R[k * 3 + 1], R[k * 3 + 2], -(R[k * 3] * E[0] + R[k * 3 + 1] * E[1] + R[k * 3 + 2] * E[2])];
    const X = row(0).map((v) => v * fx), Y = row(1).map((v) => -v * fy), Zc = row(2);
    const Z = Zc.map((v, i) => (v * (z + n)) / (z - n) + (i === 3 ? (-2 * z * n) / (z - n) : 0));
    return new Float32Array([0, 1, 2, 3].flatMap((c) => [X[c], Y[c], Z[c], Zc[c]]));
  }

  SIM.start = function (src) {
    const cv = (SIM.canvas = document.createElement('canvas'));
    cv.width = 1280;
    cv.height = 720;
    cv.id = 'simView';
    document.body.appendChild(cv);
    const ui = document.createElement('div');
    ui.id = 'simUI';
    document.body.appendChild(ui);
    const gl = cv.getContext('webgl', { preserveDrawingBuffer: true, antialias: true });
    const sh = (type, s) => {
      const o = gl.createShader(type);
      gl.shaderSource(o, s);
      gl.compileShader(o);
      return o;
    };
    const pg = gl.createProgram();
    gl.attachShader(pg, sh(gl.VERTEX_SHADER, 'attribute vec3 p;attribute vec2 t;uniform mat4 m;varying vec2 v;void main(){v=t;gl_Position=m*vec4(p,1.);}'));
    gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 v;uniform sampler2D s;void main(){vec3 wall=vec3(.075,.07,.085);gl_FragColor=v.x<0.?vec4(wall*(1.+v.x*.12),1.):vec4(wall+texture2D(s,v).rgb*vec3(.86,.8,.7),1.);}'));
    gl.linkProgram(pg);
    gl.useProgram(pg);
    // 投影する面と、建物の残り（灰色。t.x < 0 で濃さを指定）
    const V = [];
    const quad = (q, t) => [0, 1, 2, 0, 2, 3].forEach((i) => V.push(...q[i], ...t[i]));
    for (const f of AR.faces) {
      const [x0, y0, x1, y1] = f.r;
      const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      quad(c.map((p) => f.to3(p[0], p[1])), c.map((p) => [p[0] / 1920, p[1] / 1080]));
    }
    const wall = (q, k) => quad(q, q.map(() => [-k, 0]));
    const g = AR.GROUND, c = AR.faces[3], b = AR.faces[1], a = AR.faces[0], d = AR.faces[4];
    const box = (f, y0, y1, k) => {
      const l = f.to3(f.r[0], f.r[1]), r = f.to3(f.r[2], f.r[1]);
      wall([[l[0], y1, l[2]], [r[0], y1, r[2]], [r[0], y0, r[2]], [l[0], y0, l[2]]], k);
    };
    box(c, g, 0, 2);
    box(d, g, 0, 2);
    box(b, g, 0, 4);
    box(AR.faces[2], g, 0, 4);
    const al = a.to3(a.r[0], a.r[3]), ar = a.to3(a.r[2], a.r[3]);
    wall([al, ar, [ar[0], ar[1], -3], [al[0], al[1], -3]], 5); // テラスの下の天井
    wall([[-60, g, 60], [60, g, 60], [60, g, -30], [-60, g, -30]], 6); // 地面
    const bufr = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bufr);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
    const at = (n, s, o) => {
      const l = gl.getAttribLocation(pg, n);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, s, gl.FLOAT, false, 20, o);
    };
    at('p', 3, 0);
    at('t', 2, 12);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.enable(gl.DEPTH_TEST);

    SIM.render = function () {
      gl.viewport(0, 0, cv.width, cv.height);
      gl.clearColor(0.02, 0.03, 0.08, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
      gl.uniformMatrix4fv(gl.getUniformLocation(pg, 'm'), false, matrix(SIM.eye(), cv.width, cv.height));
      gl.drawArrays(gl.TRIANGLES, 0, V.length / 5);
    };

    // 画面をカメラ画像とみなして検出する（スマホと同じ処理）
    const grab = document.createElement('canvas');
    grab.width = cv.width;
    grab.height = cv.height;
    const gx = grab.getContext('2d', { willReadFrequently: true });
    let prev = null, last = 0;
    SIM.measure = function () {
      gx.drawImage(cv, 0, 0);
      const found = AR.detect(gx.getImageData(0, 0, grab.width, grab.height));
      SIM.found = found.length;
      prev = AR.solve(found, grab.width, grab.height, prev);
      return prev;
    };
    SIM.reset = () => (prev = null);
    SIM.frame = function (now) {
      SIM.render();
      if (SIM.on && now - last > 80) {
        last = now;
        const r = SIM.measure();
        if (r) AR.setEye(r.E);
        const e = SIM.eye();
        SIM.text = r ? `マーカー ${r.n} 個 ／ 推定のずれ ${Math.hypot(r.E[0] - e[0], r.E[1] - e[1], r.E[2] - e[2]).toFixed(2)}m` : `マーカー ${SIM.found} 個（位置を計算できません）`;
      } else if (!SIM.on) SIM.text = '追従オフ（決まった観覧地点の絵のまま）';
      ui.textContent = `ドラッグ: 移動 ／ ホイール: 距離 ／ T: 追従の切替　｜　${SIM.angle.toFixed(0)}°・${SIM.dist.toFixed(1)}m　${SIM.text}`;
    };
    let drag = null;
    cv.onpointerdown = (e) => {
      cv.setPointerCapture(e.pointerId);
      drag = [e.clientX, e.clientY];
    };
    cv.onpointermove = (e) => {
      if (!drag) return;
      SIM.angle = Math.max(5, Math.min(110, SIM.angle + (e.clientX - drag[0]) * -0.15));
      SIM.eyeH = Math.max(0.5, Math.min(12, SIM.eyeH + (e.clientY - drag[1]) * 0.02));
      drag = [e.clientX, e.clientY];
    };
    cv.onpointerup = () => (drag = null);
    cv.onwheel = (e) => {
      e.preventDefault();
      SIM.dist = Math.max(8, Math.min(45, SIM.dist * (1 + e.deltaY * 0.001)));
    };
    window.addEventListener('keydown', (e) => (e.key === 't' || e.key === 'T') && (SIM.on = !SIM.on));
  };
})();
