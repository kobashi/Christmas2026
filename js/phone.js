// スマホアプリ: カメラ映像からマーカーを読み、撮影地点を計算して投影側へ送る
(function () {
  const AR = window.HW.ar;
  const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.search);
  const video = $('v');
  const over = $('o');
  const octx = over.getContext('2d');
  const grab = document.createElement('canvas');
  const gctx = grab.getContext('2d', { willReadFrequently: true });
  const relay = q.get('relay') ? q.get('relay').replace(/^http/, 'ws').replace(/\/?$/, '').replace(/(\/ws)?$/, '/ws') : `${location.origin.replace(/^http/, 'ws')}/ws`;
  let ws = null;
  let turn = null; // { active, wait }
  let prev = null;
  let lostAt = 0;
  let sentAt = 0;
  let calmAt = 0;
  $('dbg').hidden = !q.has('debug');

  function say(text, calm) {
    const m = $('msg');
    m.hidden = false;
    if (m.textContent !== text) {
      m.textContent = text;
      calmAt = performance.now() + 2500;
    }
    m.classList.toggle('calm', !!calm && performance.now() > calmAt); // うまくいっている間は映像の邪魔をしない
  }

  function connect() {
    ws = new WebSocket(relay);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', role: 'phone' }));
    ws.onmessage = (ev) => {
      try {
        const m = JSON.parse(ev.data);
        if (m.type === 'turn') turn = m;
      } catch (e) {}
    };
    ws.onclose = () => {
      turn = null;
      setTimeout(connect, 2000);
    };
  }

  $('go').onclick = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return fail('この開き方ではカメラを使えません。https:// の URL で開いてください。');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      video.srcObject = s;
      await video.play();
    } catch (e) {
      return fail(e.name === 'NotAllowedError' ? 'カメラの使用が許可されていません。ブラウザの設定でカメラを許可してから、読み込み直してください。' : 'カメラを始められませんでした。ほかのアプリがカメラを使っていないか確かめてください。');
    }
    $('start').hidden = true;
    if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {});
    connect();
    loop();
  };
  function fail(t) {
    $('start').querySelector('p').textContent = t;
  }

  function loop() {
    const t0 = performance.now();
    if (video.videoWidth && !document.hidden) step(t0);
    setTimeout(loop, Math.max(10, 70 - (performance.now() - t0))); // 1 秒に約 14 回
  }

  function step(now) {
    const k = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    const W = Math.round(video.videoWidth * k), H = Math.round(video.videoHeight * k);
    if (grab.width !== W || grab.height !== H) (grab.width = W), (grab.height = H);
    gctx.drawImage(video, 0, 0, W, H);
    const found = AR.detect(gctx.getImageData(0, 0, W, H));
    const r = AR.solve(found, W, H, prev);
    if (r) {
      prev = r;
      lostAt = now;
      if (ws && ws.readyState === 1 && now - sentAt > 60) {
        sentAt = now;
        ws.send(JSON.stringify({ type: 'pose', e: r.E.map((v) => Math.round(v * 1000) / 1000) }));
      }
    } else if (now - lostAt > 1500) prev = null;
    const ok = now - lostAt < 600;
    draw(found, W, H, ok && turn && turn.active);
    if (!ws || ws.readyState !== 1 || !turn) say('会場とつないでいます…');
    else if (!ok) say(found.length ? `もう少し広く写してください（模様 ${found.length} 個）` : '建物の四角い光の模様を写してください');
    else if (!turn.active) say(`順番待ちです（あと ${turn.wait} 人）`);
    else say('あなたの場所に合わせています', true);
    $('dbg').textContent = `${W}x${H} markers ${found.length}\n` + (r ? `eye ${r.E.map((v) => v.toFixed(2)).join(', ')}\nerr ${r.err.toFixed(2)}px  fov ${((Math.atan(Math.max(W, H) / 2 / Math.exp(r.s.lf)) * 360) / Math.PI).toFixed(0)}` : 'no pose') + `\n${Math.round(performance.now() - now)}ms`;
  }

  // 見つけた模様を枠で示す（自分の番で合っている間は消して、映像だけにする）
  function draw(found, W, H, clean) {
    const dpr = window.devicePixelRatio || 1, cw = innerWidth * dpr, ch = innerHeight * dpr;
    if (over.width !== Math.round(cw) || over.height !== Math.round(ch)) (over.width = Math.round(cw)), (over.height = Math.round(ch));
    octx.clearRect(0, 0, over.width, over.height);
    if (clean) return;
    const s = Math.max(cw / W, ch / H), ox = (cw - W * s) / 2, oy = (ch - H * s) / 2;
    octx.strokeStyle = '#ffd84a';
    octx.lineWidth = 3 * dpr;
    octx.lineJoin = 'round';
    for (const m of found) {
      octx.beginPath();
      m.q.forEach(([x, y], i) => (i ? octx.lineTo(ox + x * s, oy + y * s) : octx.moveTo(ox + x * s, oy + y * s)));
      octx.closePath();
      octx.stroke();
    }
  }
})();
