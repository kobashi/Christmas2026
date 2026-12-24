// アプリ本体：メインループ、編集モード / ショーモード、シーン送り
(function () {
  const HW = window.HW;

  const App = (HW.app = {
    project: null,
    mode: 'edit', // 'edit' | 'show'
    sceneIndex: 0,
    playing: false, // 編集モードでのプレビュー再生
    stage: new HW.Stage(),
    show: { index: 0, t: 0, phase: 'in', fadeT: 0, paused: false, guides: false },
    undoStack: [],
    playToken: 0, // 再生を頭出しするたびに増やす（BGM を最初から鳴らす合図）
  });

  App.scene = () => App.project.scenes[App.sceneIndex];
  App.LW = () => Math.round((HW.LOGICAL_H * App.project.settings.width) / App.project.settings.height);

  App.renderOpts = () => {
    const st = App.project.settings;
    return { outline: st.outline, glow: st.glow, line: st.lineScale, sky: st.skyLevel, beat: st.musicLights ? HW.music.beat() : null };
  };

  // ---------- 変更・保存・Undo ----------
  let saveTimer = 0;
  App.changed = function (opts = {}) {
    if (opts.rebuild) App.rebuild();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => HW.store.save(App.project), 400);
    if (HW.editor) HW.editor.refresh(opts);
  };
  App.snapshot = function () {
    App.undoStack.push(JSON.stringify(App.project));
    if (App.undoStack.length > 60) App.undoStack.shift();
  };
  App.undo = function () {
    const s = App.undoStack.pop();
    if (!s) return;
    App.project = JSON.parse(s);
    App.sceneIndex = Math.min(App.sceneIndex, App.project.scenes.length - 1);
    if (HW.editor) HW.editor.select(null);
    App.applySettings();
    App.changed({ rebuild: true, all: true });
  };

  App.rebuild = function () {
    const sc = App.mode === 'show' ? App.project.scenes[App.show.index] : App.scene();
    App.stage.load(App.project, sc);
  };

  App.applySettings = function () {
    const st = App.project.settings;
    App.canvas.width = st.width;
    App.canvas.height = st.height;
    HW.audio.apply(st);
    HW.audio.setAmbient(st.ambient);
    App.layout();
  };

  // ---------- 画面フィット ----------
  App.layout = function () {
    const wrap = document.getElementById('stageWrap');
    const r = wrap.getBoundingClientRect();
    const st = App.project.settings;
    const ar = st.width / st.height;
    let w = r.width;
    let h = w / ar;
    if (h > r.height) {
      h = r.height;
      w = h * ar;
    }
    App.canvas.style.width = Math.floor(w) + 'px';
    App.canvas.style.height = Math.floor(h) + 'px';
  };

  // ---------- ショーモード ----------
  function enabledScenes() {
    const list = [];
    App.project.scenes.forEach((s, i) => s.enabled !== false && list.push(i));
    return list.length ? list : [0];
  }

  App.enterShow = function (fromCurrent) {
    HW.audio.init();
    const st = App.project.settings;
    App.mode = 'show';
    App.playing = false;
    document.body.classList.add('show');
    document.body.classList.toggle('hidecursor', st.hideCursor);
    if (st.fullscreen && !document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    const list = enabledScenes();
    App.show.index = fromCurrent && list.includes(App.sceneIndex) ? App.sceneIndex : list[0];
    App.show.guides = st.guidesInShow;
    App.show.paused = false;
    startShowScene();
    App.stage.audible = true;
    setTimeout(App.layout, 50);
    if (HW.editor) HW.editor.refresh({ all: true });
  };

  App.exitShow = function () {
    App.mode = 'edit';
    HW.audio.setMuted(false);
    document.body.classList.remove('show', 'hidecursor');
    // 全画面のまま編集に戻る（投影面を見ながら配置を合わせられるように）
    App.stage.audible = false;
    App.rebuild();
    setTimeout(App.layout, 50);
    if (HW.editor) HW.editor.refresh({ all: true });
  };

  function startShowScene() {
    App.show.t = 0;
    App.show.phase = 'in';
    App.show.fadeT = 0;
    App.playToken++;
    App.stage.load(App.project, App.project.scenes[App.show.index]);
  }

  App.showStep = function (dir) {
    const list = enabledScenes();
    let k = list.indexOf(App.show.index);
    if (k < 0) k = 0;
    App.show.index = list[(k + dir + list.length) % list.length];
    startShowScene();
    App.stage.sfx(null, 'whoosh', { cooldown: 0 });
  };

  function updateShow(dt) {
    const S = App.show;
    if (S.paused) return;
    const sc = App.project.scenes[S.index];
    const fade = Math.max(0, App.project.settings.fade);
    App.stage.update(dt, true);
    S.t += dt;
    S.fadeT += dt;
    if (S.phase === 'in' && S.fadeT >= fade) S.phase = 'play';
    if (S.phase !== 'out' && S.t >= Math.max(1, sc.duration) - fade) {
      S.phase = 'out';
      S.fadeT = 0;
    }
    if (S.phase === 'out' && S.fadeT >= fade) App.showStep(1);
  }

  function fadeAlpha() {
    const S = App.show;
    const fade = App.project.settings.fade;
    if (!fade) return 0;
    if (S.phase === 'in') return 1 - Math.min(1, S.fadeT / fade);
    if (S.phase === 'out') return Math.min(1, S.fadeT / fade);
    return 0;
  }

  // プレビューを頭から再生し直す
  App.restart = function () {
    App.playToken++;
    App.rebuild();
  };

  // ---------- BGM ----------
  function syncMusic() {
    const S = App.show;
    const show = App.mode === 'show';
    const sc = show ? App.project.scenes[S.index] : App.scene();
    const st = App.project.settings;
    HW.music.sync({
      id: sc.music,
      token: App.playToken,
      t: show ? S.t : App.stage.time,
      total: Math.max(1, sc.duration) - (show ? Math.max(0, st.fade) : 0),
      on: st.music && (show ? !S.paused : App.playing),
      gain: show && S.phase === 'out' ? 1 - fadeAlpha() : 1,
    });
  }

  // ---------- メインループ ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (App.mode === 'show') {
      updateShow(dt);
    } else {
      App.stage.update(dt, App.playing);
      if (App.playing && App.stage.time >= App.scene().duration) App.restart(); // プレビューはシーン単体でループ
    }
    syncMusic();
    HW.ar.tick(App.project.layout.view, dt);
    const ctx = App.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    App.stage.render(ctx, App.renderOpts());
    const s = App.canvas.height / HW.LOGICAL_H;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    const st = App.project.settings;
    // 明るさ確認パターン（現場で面ごとの明るさを合わせるとき）
    if (st.testPattern) HW.mapping.drawTestPattern(ctx, st, App.project.layout, App.LW(), HW.LOGICAL_H);
    // 面ごとの明るさ補正（投写角による差を合わせる）
    HW.mapping.applyFaceGain(ctx, st, App.project.layout, App.LW(), HW.LOGICAL_H);
    // マスク（投影しない範囲）は全ての描画の上に黒で重ねる
    HW.mapping.drawMasks(ctx, App.project.layout);
    // スマホが位置を割り出すためのマーカー
    if (App.stage.scene.markers) HW.ar.drawMarkers(ctx, (App.LW() - 1920) / 2);
    if (App.mode === 'show') {
      const a = fadeAlpha();
      if (a > 0) {
        ctx.fillStyle = `rgba(0,0,0,${a})`;
        ctx.fillRect(0, 0, App.LW(), HW.LOGICAL_H);
      }
      App.drawGainHud(ctx);
      if (App.show.guides && HW.editor) {
        HW.editor.drawGuides(ctx, true);
        HW.mapping.drawProjectors(ctx, App.project.settings, App.LW(), HW.LOGICAL_H);
      }
    } else if (HW.editor) {
      HW.editor.drawOverlay(ctx);
    }
    if (HW.ar.sim.frame) HW.ar.sim.frame(now);
    requestAnimationFrame(frame);
  }

  // ---------- キー操作（ショー中） ----------
  let hintTimer = 0;
  function showHint() {
    const h = document.getElementById('showHint');
    h.classList.add('on');
    document.body.classList.remove('hidecursor');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => {
      h.classList.remove('on');
      if (App.mode === 'show' && App.project.settings.hideCursor) document.body.classList.add('hidecursor');
    }, 2500);
  }

  window.addEventListener('keydown', (ev) => {
    HW.audio.init();
    if (App.mode !== 'show') return;
    const k = ev.key;
    if (k === 'Escape' || k === 'e' || k === 'E') App.exitShow();
    else if (k === 'ArrowRight') App.showStep(1);
    else if (k === 'ArrowLeft') App.showStep(-1);
    else if (k === ' ') App.show.paused = !App.show.paused;
    else if (k === 'g' || k === 'G') App.show.guides = !App.show.guides;
    else if (k === 'b' || k === 'B') {
      // 明るさ確認パターン
      App.project.settings.testPattern = !App.project.settings.testPattern;
      gainHud(App.show.gainKey);
      App.changed({});
    } else if (k >= '1' && k <= '4') {
      // 調整する明るさを選ぶ（1 左の面・角側 / 2 左の面・外側 / 3 右の面・角側 / 4 右の面・外側）
      App.show.gainKey = ['lc', 'lo', 'rc', 'ro'][Number(k) - 1];
      gainHud(App.show.gainKey);
    } else if (k === 'ArrowUp' || k === 'ArrowDown' || k === '+' || k === '-' || k === ';') {
      const key = App.show.gainKey || 'lc';
      const F = App.project.settings.faces;
      const d = k === 'ArrowUp' || k === '+' || k === ';' ? 0.05 : -0.05;
      F[key] = Math.round(Math.min(1.5, Math.max(0.3, (Number(F[key]) || 1) + d)) * 100) / 100;
      App.show.gainKey = key;
      gainHud(key);
      App.changed({});
    }
    else if (k === 'f' || k === 'F') {
      App.toggleFullscreen();
    } else if (k === 'm' || k === 'M') {
      HW.audio.setMuted(!HW.audio.muted);
    } else return;
    ev.preventDefault();
  });
  // 明るさ調整中の表示（数秒で消える）
  let gainHudT = 0;
  function gainHud(key) {
    App.show.gainKey = key || 'lc';
    gainHudT = performance.now() + 4000;
  }
  App.drawGainHud = function (ctx) {
    if (App.mode !== 'show' || performance.now() > gainHudT) return;
    const F = App.project.settings.faces;
    const names = { lc: '1 左の面・角側', lo: '2 左の面・外側', rc: '3 右の面・角側', ro: '4 右の面・外側' };
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(30, 30, 560, 250);
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    let y = 46;
    ctx.fillStyle = '#aaa';
    ctx.fillText('面ごとの明るさ（1〜4 で選択 / ↑↓ で調整 / B: 確認パターン）', 46, y, 528);
    y += 46;
    for (const k of ['lc', 'lo', 'rc', 'ro']) {
      ctx.fillStyle = k === App.show.gainKey ? '#ffd84a' : '#fff';
      ctx.fillText(`${k === App.show.gainKey ? '▶ ' : '　'}${names[k]}  ${Number(F[k]).toFixed(2)}`, 46, y);
      y += 44;
    }
    ctx.restore();
  };
  window.addEventListener('pointerdown', () => HW.audio.init());
  window.addEventListener('mousemove', () => App.mode === 'show' && showHint());
  window.addEventListener('resize', () => App.layout());
  document.addEventListener('fullscreenchange', () => {
    document.body.classList.toggle('fs', !!document.fullscreenElement);
    const b = document.getElementById('btnFs');
    if (b) b.textContent = document.fullscreenElement ? '⛶ 全画面解除' : '⛶ 全画面';
    setTimeout(App.layout, 50);
  });

  App.toggleFullscreen = function () {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  };

  // 編集 UI（ツールバー・パネル）の表示切り替え。全画面編集で投影と同じ見え方にする
  let uiHintTimer = 0;
  App.toggleUI = function (show) {
    const hide = show === undefined ? !document.body.classList.contains('uihidden') : !show;
    document.body.classList.toggle('uihidden', hide);
    const h = document.getElementById('editHint');
    h.classList.toggle('on', hide);
    clearTimeout(uiHintTimer);
    if (hide) uiHintTimer = setTimeout(() => h.classList.remove('on'), 2500);
    setTimeout(App.layout, 0);
  };

  // ---------- 起動 ----------
  window.addEventListener('DOMContentLoaded', () => {
    App.canvas = document.getElementById('stage');
    App.ctx = App.canvas.getContext('2d');
    // ?story: 会場用の物語を、保存データに触れずに開く
    // ?ar: スマホの位置に合わせる立体の場面だけを出す（?ar&sim で PC 上のシミュレータ）
    const q = new URLSearchParams(location.search);
    if (q.has('story') || q.has('ar')) {
      HW.store.save = () => {};
      App.project = HW.applyVenue(HW.defaultProject());
      if (q.has('ar')) {
        App.project.scenes.forEach((s) => (s.enabled = false));
        App.project.scenes.unshift(HW.ar.scene());
      }
    } else App.project = HW.store.load();
    App.applySettings();
    App.rebuild();
    if (HW.editor) HW.editor.init();
    if (q.has('sim')) {
      App.project.settings.fullscreen = false;
      HW.ar.sim.start(App.canvas);
    } else if (q.has('ar') && HW.ar.relayUrl()) HW.ar.connect(HW.ar.relayUrl());
    if (q.has('show') || q.has('sim')) {
      const n = parseInt(q.get('scene'), 10);
      if (!isNaN(n)) App.sceneIndex = Math.max(0, Math.min(App.project.scenes.length - 1, n - 1));
      App.enterShow(!isNaN(n));
    }
    requestAnimationFrame(frame);
  });
})();
