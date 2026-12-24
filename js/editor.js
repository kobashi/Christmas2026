// 編集モード UI：シーン管理、配置、領域/障害物の設定
(function () {
  const HW = window.HW;
  const App = HW.app;
  const { uid, clamp, deepCopy } = HW.util;
  const $ = (id) => document.getElementById(id);

  const ZONE_COLORS = { any: '#3cff6a', ground: '#ffae00', air: '#3df2ff' };
  const ZONE_KIND_LABEL = { any: '共通', ground: '地上', air: '空中' };
  const HANDLE = 16;

  const E = (HW.editor = {
    sel: null, // { type:'item'|'zone'|'obstacle'|'mask', ref }
    refEdit: false, // 参考写真の 4 隅合わせモード
    drag: null,
    guides: true,
    grid: false,
    snap: false,
    lockLayout: false,
    lockBg: false,
  });

  const defOf = (item) => (item.kind === 'char' ? HW.characters[item.type] : HW.props[item.type]);
  const isBg = (item) => item.kind === 'prop' && !!(HW.props[item.type] || {}).bg;
  // 選択の種類 → 入っている配列
  const arrOf = (type) => {
    const L = App.project.layout;
    return type === 'item' ? App.scene().items : type === 'zone' ? L.zones : type === 'mask' ? L.masks : L.obstacles;
  };
  const COLOR_KEYS = ['color', 'rim', 'fill', 'light', 'vine', 'wall', 'ribbon'];
  const PARAM_LABEL = { text: 'テキスト', color: '色', rim: '輪郭の色', fill: '塗りの色', light: '明かりの色', vine: 'つるの色', wave: '起伏', shape: '形（番号）', count: '数', lit: '光（0:なし 1:あり）', mode: '電飾の点滅（0:ランダム 1:流れる 2:呼吸）', lights: '電飾（0:なし 1:あり）', length: 'ひもの長さ', wall: '壁の色（照らす色）', ribbon: 'リボンの色', depth: '奥行き・飛び出し量', period: '周期（秒）', cols: '列', rows: '行', width: '帯の幅', shade: '右の面の明るさ', speed: '速さ', motion: '動き（0:波 1:ランダム 2:波紋 3:BGMのメロディ）' };

  // ================= 初期化 =================
  E.init = function () {
    buildPalette();
    $('btnPlay').onclick = togglePlay;
    $('btnReset').onclick = () => App.restart();
    $('btnShow').onclick = () => App.enterShow(false);
    $('btnFs').onclick = () => App.toggleFullscreen();
    $('btnHideUI').onclick = () => App.toggleUI(false);
    $('btnShowHere').onclick = () => App.enterShow(true);
    $('btnUndo').onclick = () => App.undo();
    $('btnExport').onclick = exportJSON;
    $('btnImport').onclick = () => $('fileImport').click();
    $('fileImport').onchange = importJSON;
    $('btnNew').onclick = () => {
      if (!confirm('サンプル初期状態に戻します。現在の内容は失われます（先に書き出し推奨）。よろしいですか？')) return;
      App.snapshot();
      App.project = HW.defaultProject();
      App.sceneIndex = 0;
      E.select(null);
      App.applySettings();
      App.changed({ rebuild: true, all: true });
    };
    $('chkGuides').onchange = (e) => (E.guides = e.target.checked);
    $('chkGrid').onchange = (e) => (E.grid = e.target.checked);
    $('chkSnap').onchange = (e) => (E.snap = e.target.checked);
    $('chkLock').onchange = (e) => (E.lockLayout = e.target.checked);
    $('chkBgLock').onchange = (e) => {
      E.lockBg = e.target.checked;
      if (E.lockBg && E.sel && E.sel.type === 'item' && isBg(E.sel.ref)) E.select(null);
    };

    $('scAdd').onclick = () => {
      App.snapshot();
      App.project.scenes.splice(App.sceneIndex + 1, 0, {
        id: uid(),
        name: 'シーン' + (App.project.scenes.length + 1),
        theme: 'snowtown',
        music: HW.music.themeSong.snowtown,
        duration: 30,
        enabled: true,
        items: [],
      });
      selectScene(App.sceneIndex + 1);
    };
    $('scDup').onclick = () => {
      App.snapshot();
      const c = deepCopy(App.scene());
      c.id = uid();
      c.name += ' (コピー)';
      c.items.forEach((it) => (it.id = uid()));
      App.project.scenes.splice(App.sceneIndex + 1, 0, c);
      selectScene(App.sceneIndex + 1);
    };
    $('scDel').onclick = () => {
      if (App.project.scenes.length <= 1) return;
      if (!confirm(`シーン「${App.scene().name}」を削除しますか？`)) return;
      App.snapshot();
      App.project.scenes.splice(App.sceneIndex, 1);
      selectScene(Math.min(App.sceneIndex, App.project.scenes.length - 1));
    };
    $('scUp').onclick = () => moveScene(-1);
    $('scDown').onclick = () => moveScene(1);

    const cv = App.canvas;
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onUp);
    cv.addEventListener('wheel', onWheel, { passive: false });
    cv.addEventListener('dblclick', () => togglePlay());
    window.addEventListener('keydown', onKey);
    E.refresh({ all: true });
  };

  function togglePlay() {
    HW.audio.init();
    App.playing = !App.playing;
    App.stage.audible = App.playing;
    App.restart();
    E.refresh({});
  }

  function selectScene(i) {
    App.sceneIndex = i;
    E.select(null);
    App.changed({ rebuild: true, all: true });
  }

  function moveScene(d) {
    const s = App.project.scenes;
    const j = App.sceneIndex + d;
    if (j < 0 || j >= s.length) return;
    App.snapshot();
    [s[App.sceneIndex], s[j]] = [s[j], s[App.sceneIndex]];
    App.sceneIndex = j;
    App.changed({ all: true });
  }

  // ================= パレット =================
  function buildPalette() {
    const pc = $('palChars');
    for (const k in HW.characters) {
      const b = document.createElement('button');
      b.textContent = HW.characters[k].label;
      b.onclick = () => addItem('char', k);
      pc.appendChild(b);
    }
    const pp = $('palProps');
    const pb = $('palBg');
    const pi = $('palIllu');
    for (const k in HW.props) {
      const b = document.createElement('button');
      b.textContent = HW.props[k].label;
      b.onclick = () => addItem('prop', k);
      (HW.props[k].illusion ? pi : HW.props[k].bg ? pb : pp).appendChild(b);
    }
    document.querySelectorAll('[data-add]').forEach((b) => {
      b.onclick = () => {
        const [t, kind] = b.dataset.add.split(':');
        addLayout(t, kind);
      };
    });
  }

  function addItem(kind, type) {
    App.snapshot();
    const LW = App.LW();
    const def = kind === 'char' ? HW.characters[type] : HW.props[type];
    let x = LW / 2 + (Math.random() - 0.5) * 300;
    let y = HW.LOGICAL_H * 0.9;
    if (kind === 'char') {
      const zs = App.project.layout.zones.filter((z) => z.kind === 'any' || z.kind === def.cat);
      const z = zs[Math.floor(Math.random() * zs.length)];
      if (z) {
        x = clamp(z.x + z.w / 2 + (Math.random() - 0.5) * z.w * 0.5, z.x + def.w / 2, z.x + z.w - def.w / 2);
        y = def.gravity ? z.y + z.h - 1 : z.y + z.h / 2 + def.h / 2;
        if (type === 'spider') y = z.y + def.h + 120;
      }
    }
    if (def.bg) {
      x = LW / 2;
      y = def.stretch ? HW.LOGICAL_H : HW.LOGICAL_H * 0.75;
    }
    const item = { id: uid(), kind, type, x: Math.round(x), y: Math.round(y), scale: 1, flip: false, sound: true };
    if (kind === 'char') item.speed = 1;
    if (def.params) item.params = deepCopy(def.params);
    if (def.stretch && !def.illusion) item.sx = Math.round((LW / def.w) * 1000) / 1000;
    if (def.illusion) {
      // 3D 錯視は画面中ほどに置く（範囲の下端が足元）
      x = LW / 2;
      y = HW.LOGICAL_H / 2 + def.h / 2;
      item.x = Math.round(x);
      item.y = Math.round(y);
      if (def.stretch) item.sx = 1;
    }
    const items = App.scene().items;
    if (def.bg) {
      // 背景は背景オブジェクト群の一番手前（キャラや小物より奥）に入れる
      let i = 0;
      while (i < items.length && isBg(items[i])) i++;
      items.splice(i, 0, item);
    } else items.push(item);
    E.select({ type: 'item', ref: item });
    App.changed({ rebuild: true, all: true });
  }

  function addLayout(t, kind) {
    App.snapshot();
    const LW = App.LW();
    if (t === 'zone') {
      const z = { id: uid(), name: ZONE_KIND_LABEL[kind] + '領域', kind, travel: true, x: LW / 2 - 300, y: 300, w: 600, h: 400 };
      App.project.layout.zones.push(z);
      E.select({ type: 'zone', ref: z });
    } else if (t === 'mask') {
      const m = { id: uid(), name: '窓', x: LW / 2 - 40, y: 300, w: 80, h: 240, solid: false, enabled: true };
      App.project.layout.masks.push(m);
      E.guides = true;
      E.select({ type: 'mask', ref: m });
    } else {
      const o = { id: uid(), name: '障害物', x: LW / 2 - 100, y: 800, w: 200, h: 200 };
      App.project.layout.obstacles.push(o);
      E.select({ type: 'obstacle', ref: o });
    }
    App.changed({ all: true });
  }

  // ================= 選択・ヒットテスト =================
  E.select = function (s) {
    E.sel = s;
    E.refresh({ sel: true });
  };

  function itemBox(item) {
    const def = item.kind === 'char' ? HW.characters[item.type] : HW.props[item.type];
    if (!def) return { x: item.x, y: item.y, w: 1, h: 1 };
    const ent = App.playing ? App.stage.entityById(item.id) : null;
    const x = ent ? ent.x : item.x;
    const y = ent ? ent.y : item.y;
    const w = def.w * (item.scale || 1) * (def.stretch ? item.sx || 1 : 1);
    const h = def.h * (item.scale || 1);
    return { x: x - w / 2, y: y - h, w, h };
  }

  function selBox() {
    const s = E.sel;
    if (!s) return null;
    if (s.type === 'corner') return { x: s.ref.corner - 6, y: 0, w: 12, h: HW.LOGICAL_H };
    return s.type === 'item' ? itemBox(s.ref) : s.ref;
  }

  function handles(box, type) {
    if (type === 'corner') return [];
    if (type === 'item') {
      const hs = [{ id: 'scale', x: box.x + box.w, y: box.y }];
      if (E.sel && (defOf(E.sel.ref) || {}).stretch) hs.push({ id: 'sx', x: box.x + box.w, y: box.y + box.h / 2 });
      return hs;
    }
    return [
      { id: 'nw', x: box.x, y: box.y },
      { id: 'ne', x: box.x + box.w, y: box.y },
      { id: 'sw', x: box.x, y: box.y + box.h },
      { id: 'se', x: box.x + box.w, y: box.y + box.h },
    ];
  }

  // クリック位置にある候補（優先順）: キャラ・小物 → 障害物 → 領域（小さい順）→ 背景オブジェクト
  function candidates(p) {
    const items = App.scene().items;
    const out = [];
    const bgs = [];
    for (let i = items.length - 1; i >= 0; i--) {
      if (!HW.util.inRect(p.x, p.y, itemBox(items[i]))) continue;
      if (isBg(items[i])) {
        if (!E.lockBg) bgs.push({ type: 'item', ref: items[i] });
      } else out.push({ type: 'item', ref: items[i] });
    }
    if (!E.lockLayout && E.guides) {
      const L = App.project.layout;
      for (let i = L.masks.length - 1; i >= 0; i--) if (HW.util.inRect(p.x, p.y, L.masks[i])) out.push({ type: 'mask', ref: L.masks[i] });
      const tolC = 14 / (App.canvas.getBoundingClientRect().width / App.LW());
      if (L.view && L.view.show !== false && Math.abs(p.x - L.view.corner) < tolC) out.unshift({ type: 'corner', ref: L.view });
      for (let i = L.obstacles.length - 1; i >= 0; i--) if (HW.util.inRect(p.x, p.y, L.obstacles[i])) out.push({ type: 'obstacle', ref: L.obstacles[i] });
      L.zones
        .filter((z) => HW.util.inRect(p.x, p.y, z))
        .sort((a, b) => a.w * a.h - b.w * b.h)
        .forEach((z) => out.push({ type: 'zone', ref: z }));
    }
    return out.concat(bgs);
  }

  // 選択中のものがカーソル下にあればそれを掴む。Alt+クリックで下にあるものを順に選ぶ
  function hitTest(p, cycle) {
    const list = candidates(p);
    if (!list.length) return null;
    const k = E.sel ? list.findIndex((c) => c.ref === E.sel.ref) : -1;
    if (cycle) return list[(k + 1) % list.length];
    return k >= 0 ? list[k] : list[0];
  }

  function toLogical(ev) {
    const r = App.canvas.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * App.LW(), y: ((ev.clientY - r.top) / r.height) * HW.LOGICAL_H };
  }

  const snapV = (v) => (E.snap ? Math.round(v / 20) * 20 : Math.round(v));

  // ================= ポインター操作 =================
  // 参考写真の 4 隅（キャンバス座標）
  function refCorners() {
    const ref = App.project.settings.ref;
    const img = HW.mapping.refImage(ref);
    if (!img) return null;
    const f = HW.mapping.photoFit(img, App.LW(), HW.LOGICAL_H);
    return ref.corners.map(([u, v]) => ({ x: f.x + u * f.w, y: f.y + v * f.h, f }));
  }

  function onDown(ev) {
    if (App.mode !== 'edit') return;
    const p = toLogical(ev);
    const tol = HANDLE / (App.canvas.getBoundingClientRect().width / App.LW());
    if (E.refEdit) {
      const cs = refCorners();
      if (!cs) return;
      let best = -1;
      let bd = tol * 3;
      cs.forEach((c, i) => {
        const d = Math.hypot(p.x - c.x, p.y - c.y);
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      if (best >= 0) {
        App.snapshot();
        E.drag = { mode: 'refcorner', idx: best, f: cs[0].f };
        App.canvas.setPointerCapture(ev.pointerId);
      }
      return;
    }
    const box = selBox();
    if (box) {
      for (const h of handles(box, E.sel.type)) {
        if (Math.abs(p.x - h.x) < tol && Math.abs(p.y - h.y) < tol) {
          App.snapshot();
          E.drag = { mode: h.id, start: p, orig: deepCopy(E.sel.ref) };
          App.canvas.setPointerCapture(ev.pointerId);
          return;
        }
      }
    }
    const hit = hitTest(p, ev.altKey);
    E.select(hit);
    if (hit) {
      App.snapshot();
      E.drag = { mode: 'move', start: p, orig: deepCopy(hit.ref) };
      App.canvas.setPointerCapture(ev.pointerId);
    }
  }

  function onMove(ev) {
    if (E.drag && E.drag.mode === 'refcorner') {
      const p = toLogical(ev);
      const f = E.drag.f;
      App.project.settings.ref.corners[E.drag.idx] = [clamp((p.x - f.x) / f.w, -0.5, 1.5), clamp((p.y - f.y) / f.h, -0.5, 1.5)];
      return;
    }
    if (!E.drag || !E.sel) return;
    const p = toLogical(ev);
    const d = E.drag;
    const o = d.orig;
    const r = E.sel.ref;
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    if (d.mode === 'move' && E.sel.type === 'corner') {
      r.corner = snapV(o.corner + dx);
    } else if (d.mode === 'move') {
      r.x = snapV(o.x + dx);
      r.y = snapV(o.y + dy);
    } else if (d.mode === 'sx') {
      const d0 = Math.abs(d.start.x - o.x) || 1;
      const d1 = Math.abs(p.x - o.x);
      r.sx = Math.round(clamp((o.sx || 1) * (d1 / d0), 0.1, 10) * 1000) / 1000;
    } else if (d.mode === 'scale') {
      const d0 = Math.hypot(d.start.x - o.x, d.start.y - o.y) || 1;
      const d1 = Math.hypot(p.x - o.x, p.y - o.y);
      r.scale = Math.round(clamp((o.scale || 1) * (d1 / d0), 0.1, 8) * 100) / 100;
    } else {
      const MIN = 20;
      let x1 = o.x;
      let y1 = o.y;
      let x2 = o.x + o.w;
      let y2 = o.y + o.h;
      if (d.mode.includes('w')) x1 = Math.min(snapV(o.x + dx), x2 - MIN);
      if (d.mode.includes('e')) x2 = Math.max(snapV(o.x + o.w + dx), x1 + MIN);
      if (d.mode.includes('n')) y1 = Math.min(snapV(o.y + dy), y2 - MIN);
      if (d.mode.includes('s')) y2 = Math.max(snapV(o.y + o.h + dy), y1 + MIN);
      Object.assign(r, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    }
    if (E.sel.type === 'item') App.stage.resetEntity(r);
    E.refresh({ sel: true, light: true });
  }

  function onUp() {
    if (E.drag) {
      const wasRef = E.drag.mode === 'refcorner';
      E.drag = null;
      App.changed(wasRef ? {} : { sel: true });
    }
  }

  function onWheel(ev) {
    if (!E.sel || E.sel.type !== 'item') return;
    ev.preventDefault();
    App.snapshot();
    const r = E.sel.ref;
    r.scale = Math.round(clamp((r.scale || 1) * (ev.deltaY < 0 ? 1.06 : 1 / 1.06), 0.1, 8) * 100) / 100;
    App.stage.resetEntity(r);
    App.changed({ sel: true });
  }

  function onKey(ev) {
    if (App.mode !== 'edit') return;
    const tag = (ev.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    const k = ev.key;
    if ((ev.ctrlKey || ev.metaKey) && (k === 'z' || k === 'Z')) {
      App.undo();
      ev.preventDefault();
      return;
    }
    if (k === ' ') {
      togglePlay();
      ev.preventDefault();
      return;
    }
    if (k === 'Tab') {
      App.toggleUI();
      ev.preventDefault();
      return;
    }
    if ((k === 'f' || k === 'F') && ev.shiftKey) {
      App.toggleFullscreen();
      ev.preventDefault();
      return;
    }
    if (!E.sel) return;
    const r = E.sel.ref;
    const step = ev.shiftKey ? 10 : 1;
    if (k === 'Delete' || k === 'Backspace') deleteSel();
    else if ((ev.ctrlKey || ev.metaKey) && (k === 'd' || k === 'D')) duplicateSel();
    else if (k.startsWith('Arrow')) {
      App.snapshot();
      const kx = E.sel.type === 'corner' ? 'corner' : 'x';
      if (k === 'ArrowLeft') r[kx] -= step;
      if (k === 'ArrowRight') r[kx] += step;
      if (k === 'ArrowUp' && kx === 'x') r.y -= step;
      if (k === 'ArrowDown' && kx === 'x') r.y += step;
      if (E.sel.type === 'item') App.stage.resetEntity(r);
      App.changed({ sel: true });
    } else if ((k === 'f' || k === 'F') && E.sel.type === 'item') {
      App.snapshot();
      r.flip = !r.flip;
      App.changed({ rebuild: true, sel: true });
    } else return;
    ev.preventDefault();
  }

  function deleteSel() {
    if (!E.sel || E.sel.type === 'corner') return;
    App.snapshot();
    const r = E.sel.ref;
    const arr = arrOf(E.sel.type);
    const i = arr.indexOf(r);
    if (i >= 0) arr.splice(i, 1);
    E.select(null);
    App.changed({ rebuild: true, all: true });
  }

  function duplicateSel() {
    if (!E.sel || E.sel.type === 'corner') return;
    App.snapshot();
    const c = deepCopy(E.sel.ref);
    c.id = uid();
    c.x += 40;
    arrOf(E.sel.type).push(c);
    E.select({ type: E.sel.type, ref: c });
    App.changed({ rebuild: true, all: true });
  }

  function reorder(dir) {
    const items = App.scene().items;
    const i = items.indexOf(E.sel.ref);
    const j = dir === 'front' ? items.length - 1 : 0;
    if (i < 0 || i === j) return;
    App.snapshot();
    items.splice(i, 1);
    if (dir === 'front') items.push(E.sel.ref);
    else items.unshift(E.sel.ref);
    App.changed({ rebuild: true, sel: true });
  }

  // ================= オーバーレイ描画 =================
  E.drawGuides = function (ctx, inShow) {
    const L = App.project.layout;
    ctx.save();
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    for (const z of L.zones) {
      const c = ZONE_COLORS[z.kind] || '#fff';
      ctx.fillStyle = c + '22';
      ctx.fillRect(z.x, z.y, z.w, z.h);
      ctx.setLineDash([14, 8]);
      ctx.strokeStyle = c;
      ctx.lineWidth = 3;
      ctx.strokeRect(z.x, z.y, z.w, z.h);
      ctx.setLineDash([]);
      ctx.fillStyle = c;
      ctx.fillText(`${z.name}［${ZONE_KIND_LABEL[z.kind]}${z.travel === false ? '・移動不可' : ''}］`, z.x + 8, z.y + 6);
    }
    for (const o of L.obstacles) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(o.x, o.y, o.w, o.h);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,23,68,0.18)';
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = 'rgba(255,23,68,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = -o.h; k < o.w; k += 18) {
        ctx.moveTo(o.x + k, o.y + o.h);
        ctx.lineTo(o.x + k + o.h, o.y);
      }
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#ff1744';
      ctx.lineWidth = 3;
      ctx.strokeRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = '#ff6b8a';
      ctx.fillText(o.name, o.x + 6, o.y + 6);
    }
    // 建物の角（3D 錯視の折れ目）と、各面の「視点の真正面」
    if (L.view && L.view.show !== false) {
      const V = HW.makeView(L.view, App.LW(), HW.LOGICAL_H);
      ctx.save();
      ctx.strokeStyle = '#ff5ce0';
      ctx.lineWidth = 4;
      ctx.setLineDash([24, 10]);
      ctx.beginPath();
      ctx.moveTo(V.cx, 0);
      ctx.lineTo(V.cx, HW.LOGICAL_H);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ff5ce0';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('◆ 建物の角', V.cx, 40);
      ctx.fillText('← 左の面', V.cx - 110, 70);
      ctx.fillText('右の面 →', V.cx + 110, 70);
      // 視点の高さ
      ctx.strokeStyle = 'rgba(255,92,224,0.5)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(0, V.L.fy);
      ctx.lineTo(App.LW(), V.L.fy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = 'left';
      ctx.fillText('目の高さ', 10, V.L.fy - 28);
      ctx.restore();
    }
    for (const m of L.masks) {
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = m.enabled === false ? 'rgba(200,200,210,0.35)' : '#c8c8d4';
      ctx.lineWidth = 3;
      ctx.strokeRect(m.x, m.y, m.w, m.h);
      ctx.setLineDash([]);
      ctx.fillStyle = '#c8c8d4';
      ctx.font = '600 18px system-ui, sans-serif';
      ctx.fillText(`■ ${m.name}${m.solid ? '（通れない）' : ''}${m.enabled === false ? '（無効）' : ''}`, m.x + 4, m.y + 4);
      ctx.restore();
    }
    if (inShow) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, App.LW() - 4, HW.LOGICAL_H - 4);
    }
    ctx.restore();
  };

  E.drawOverlay = function (ctx) {
    const LW = App.LW();
    const H = HW.LOGICAL_H;
    const st = App.project.settings;
    const ref = st.ref;
    const img = HW.mapping.refImage(ref);
    if (E.refEdit) {
      // 4 隅合わせ: 元の写真を表示し、壁面の 4 隅をドラッグで指定
      ctx.save();
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, LW, H);
      if (img) {
        const f = HW.mapping.photoFit(img, LW, H);
        ctx.drawImage(img, f.x, f.y, f.w, f.h);
        const cs = refCorners();
        ctx.fillStyle = 'rgba(255,216,74,0.12)';
        ctx.strokeStyle = '#ffd84a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        cs.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.font = '700 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const names = ['左上', '右上', '右下', '左下'];
        cs.forEach((c, i) => {
          ctx.fillStyle = '#ffd84a';
          ctx.beginPath();
          ctx.arc(c.x, c.y, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#000';
          ctx.fillText(String(i + 1), c.x, c.y + 1);
          ctx.fillStyle = '#ffd84a';
          ctx.fillText(names[i], c.x, c.y + (i < 2 ? -30 : 30));
        });
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = '600 24px system-ui, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText('投影する壁面の 4 隅（1 左上 → 2 右上 → 3 右下 → 4 左下）をドラッグで合わせ、「完了」を押してください', 20, 16);
      ctx.restore();
      return;
    }
    if (img && ref.show) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, Number(ref.opacity)));
      ctx.drawImage(HW.mapping.rectified(ref, img, LW, H), 0, 0, LW, H);
      ctx.restore();
    }
    HW.mapping.drawProjectors(ctx, st, LW, H);
    if (E.grid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= LW; x += 60) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
      }
      for (let y = 0; y <= H; y += 60) {
        ctx.moveTo(0, y);
        ctx.lineTo(LW, y);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.moveTo(LW / 2, 0);
      ctx.lineTo(LW / 2, H);
      ctx.moveTo(0, H / 2);
      ctx.lineTo(LW, H / 2);
      ctx.stroke();
      ctx.restore();
    }
    if (E.guides) E.drawGuides(ctx, false);
    // アイテムの外枠（薄く）
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    for (const it of App.scene().items) {
      if (isBg(it) && E.lockBg) continue;
      const b = itemBox(it);
      ctx.strokeStyle = isBg(it) ? 'rgba(120,180,255,0.18)' : 'rgba(255,255,255,0.25)';
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
    ctx.restore();
    const b = selBox();
    if (b) {
      ctx.save();
      ctx.strokeStyle = '#ffe14d';
      ctx.lineWidth = 3;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = '#ffe14d';
      const hs = HANDLE / (App.canvas.getBoundingClientRect().width / LW);
      for (const h of handles(b, E.sel.type)) ctx.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
      if (E.sel.type === 'item') {
        ctx.beginPath();
        ctx.arc(E.sel.ref.x, E.sel.ref.y, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  };

  // ================= パネル（プロパティ） =================
  function el(tag, attrs = {}, children = []) {
    const e = document.createElement(tag);
    for (const k in attrs) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k.startsWith('on')) e[k] = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    children.forEach((c) => c && e.appendChild(c));
    return e;
  }

  // obj[key] を編集するフィールド
  function field(label, obj, key, type, opts = {}) {
    let input;
    const commit = (v) => {
      App.snapshot();
      obj[key] = v;
      if (opts.after) opts.after(v);
      App.changed({ rebuild: opts.rebuild !== false, sel: true, keepForm: !opts.refreshAll, all: !!opts.refreshAll });
    };
    if (type === 'select') {
      input = el('select');
      for (const [v, t] of opts.options) {
        const o = el('option', { value: v, text: t });
        if (String(obj[key]) === String(v)) o.selected = true;
        input.appendChild(o);
      }
      input.onchange = () => commit(opts.number ? Number(input.value) : input.value);
    } else if (type === 'check') {
      input = el('input', { type: 'checkbox' });
      input.checked = obj[key] !== false && !!obj[key];
      input.onchange = () => commit(input.checked);
    } else if (type === 'range') {
      input = el('input', { type: 'range', min: opts.min, max: opts.max, step: opts.step });
      input.value = obj[key];
      const out = el('span', { class: 'val', text: obj[key] });
      input.oninput = () => (out.textContent = input.value);
      input.onchange = () => commit(Number(input.value));
      return el('label', { class: 'f' }, [el('span', { text: label }), input, out]);
    } else {
      input = el('input', { type: type === 'number' ? 'number' : type === 'color' ? 'color' : 'text' });
      if (opts.step) input.step = opts.step;
      if (opts.min !== undefined) input.min = opts.min;
      input.value = obj[key] === undefined ? '' : obj[key];
      input.onchange = () => {
        let v = input.value;
        if (type === 'number') {
          v = Number(v);
          if (isNaN(v)) return;
          if (opts.min !== undefined) v = Math.max(opts.min, v);
        }
        commit(v);
      };
    }
    input.dataset.key = key;
    return el('label', { class: 'f' }, [el('span', { text: label }), input]);
  }

  function btn(text, fn, cls) {
    return el('button', { text, onclick: fn, class: cls || '' });
  }

  function renderSceneList() {
    const box = $('sceneList');
    box.innerHTML = '';
    let total = 0;
    App.project.scenes.forEach((s, i) => {
      if (s.enabled !== false) total += Number(s.duration) || 0;
      const row = el('div', { class: 'scene' + (i === App.sceneIndex ? ' cur' : '') + (s.enabled === false ? ' off' : '') });
      const chk = el('input', { type: 'checkbox', title: 'ショーで再生する' });
      chk.checked = s.enabled !== false;
      chk.onclick = (ev) => ev.stopPropagation();
      chk.onchange = () => {
        App.snapshot();
        s.enabled = chk.checked;
        App.changed({ all: true });
      };
      row.appendChild(chk);
      row.appendChild(el('span', { class: 'nm', text: `${i + 1}. ${s.name}` }));
      row.appendChild(el('span', { class: 'du', text: `${s.duration}s` }));
      row.onclick = () => selectScene(i);
      box.appendChild(row);
    });
    $('showTotal').textContent = `ショー1周: ${Math.floor(total / 60)}分${total % 60}秒（ループ再生）`;
  }

  function renderSceneProps() {
    const s = App.scene();
    const box = $('sceneProps');
    box.innerHTML = '';
    box.appendChild(field('名前', s, 'name', 'text', { rebuild: false }));
    box.appendChild(field('再生時間(秒)', s, 'duration', 'number', { min: 1, rebuild: false }));
    const songs = HW.music.songs;
    box.appendChild(
      field('BGM', s, 'music', 'select', {
        rebuild: false,
        refreshAll: true,
        options: [['', 'なし']].concat(Object.keys(songs).map((k) => [k, songs[k].label])),
      })
    );
    if (songs[s.music]) {
      const fit = HW.songDuration(s, App.project.settings);
      box.appendChild(
        el('div', { class: 'row' }, [
          btn(`再生時間を曲に合わせる（${fit}秒）`, () => {
            App.snapshot();
            s.duration = fit;
            App.changed({ all: true });
          }),
        ])
      );
    }
    box.appendChild(
      field('背景テーマ', s, 'theme', 'select', {
        options: Object.keys(HW.themes).map((k) => [k, HW.themes[k].label]),
        refreshAll: true,
        after: () => {
          if (confirm('背景オブジェクト（月・地面・木・建物など）も、このテーマの初期配置に置き換えますか？\n［キャンセル］なら空の色だけ変わり、配置済みの背景はそのまま残ります。')) replaceBg(s);
        },
      })
    );
    box.appendChild(
      el('div', { class: 'row' }, [
        btn('背景をテーマの初期配置に戻す', () => {
          if (!confirm('このシーンの背景オブジェクトを、テーマの初期配置に置き換えます。よろしいですか？')) return;
          App.snapshot();
          replaceBg(s);
          App.changed({ rebuild: true, all: true });
        }),
      ])
    );
  }

  function replaceBg(scene) {
    const keep = scene.items.filter((it) => !isBg(it));
    scene.items = HW.themePreset(scene.theme, App.LW()).concat(keep);
    if (E.sel && E.sel.type === 'item' && !scene.items.includes(E.sel.ref)) E.sel = null;
  }

  // シーン内アイテム一覧（手前が上）。大きな背景も一覧から選べる
  function renderLayers() {
    const box = $('layerList');
    box.innerHTML = '';
    const items = App.scene().items;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      const def = defOf(it);
      const bg = isBg(it);
      const row = el('div', {
        class: 'layer' + (E.sel && E.sel.ref === it ? ' cur' : '') + (bg ? ' bg' : ''),
        text: (it.kind === 'char' ? '● ' : bg ? '▧ ' : '◆ ') + (def ? def.label : it.type) + (it.params && it.params.text ? `「${it.params.text}」` : ''),
      });
      row.onclick = () => E.select({ type: 'item', ref: it });
      box.appendChild(row);
    }
  }

  function renderProjectProps() {
    const st = App.project.settings;
    const box = $('projProps');
    box.innerHTML = '';
    const res = { r: `${st.width}x${st.height}` };
    const presets = ['1920x1080', '1280x720', '3840x2160', '3840x1080', '5760x1080', '2560x1440', '1920x1200', '1280x800', '1024x768', '1400x1050'];
    if (!presets.includes(res.r)) presets.push(res.r);
    box.appendChild(
      field('出力解像度', res, 'r', 'select', {
        options: presets.map((p) => [p, p.replace('x', '×')]),
        refreshAll: true,
        after: (v) => {
          const [w, h] = v.split('x').map(Number);
          st.width = w;
          st.height = h;
          App.applySettings();
        },
      })
    );
    box.appendChild(field('幅(px)', st, 'width', 'number', { min: 320, refreshAll: true, after: () => App.applySettings() }));
    box.appendChild(field('高さ(px)', st, 'height', 'number', { min: 240, refreshAll: true, after: () => App.applySettings() }));
    const snd = { rebuild: false, after: () => HW.audio.apply(st) };
    const vol = Object.assign({ min: 0, max: 1, step: 0.05 }, snd);
    box.appendChild(field('全体の音量', st, 'volume', 'range', vol));
    box.appendChild(field('BGM を鳴らす', st, 'music', 'check', snd));
    box.appendChild(field('BGM の音量', st, 'musicVolume', 'range', vol));
    box.appendChild(field('SE を鳴らす', st, 'sound', 'check', snd));
    box.appendChild(field('SE の音量', st, 'seVolume', 'range', vol));
    box.appendChild(field('電飾を BGM の拍に合わせる', st, 'musicLights', 'check', snd));
    box.appendChild(field('音を遅らせる（ミリ秒）', st, 'audioDelay', 'range', Object.assign({ min: 0, max: 500, step: 10 }, snd)));
    box.appendChild(field('環境音（風）', st, 'ambient', 'check', { rebuild: false, after: (v) => { HW.audio.init(); HW.audio.setAmbient(v); } }));
    box.appendChild(field('輪郭線（メリハリ）', st, 'outline', 'check', { rebuild: false }));
    box.appendChild(field('線の太さ', st, 'lineScale', 'range', { min: 0.5, max: 3, step: 0.1, rebuild: false }));
    box.appendChild(field('発光の強さ', st, 'glow', 'range', { min: 0, max: 2, step: 0.1, rebuild: false }));
    box.appendChild(field('空の明るさ（0 で真っ黒）', st, 'skyLevel', 'range', { min: 0, max: 1, step: 0.05, rebuild: false }));
    box.appendChild(field('フェード(秒)', st, 'fade', 'number', { min: 0, step: 0.1, rebuild: false }));
    box.appendChild(field('ショー時に全画面', st, 'fullscreen', 'check', { rebuild: false }));
    box.appendChild(field('ショー時にカーソル非表示', st, 'hideCursor', 'check', { rebuild: false }));
    box.appendChild(field('ショー時も領域を表示', st, 'guidesInShow', 'check', { rebuild: false }));
  }

  // 3D 錯視の視点の設定欄（寸法はメートル。上から見た図で観覧地点をドラッグできる）
  function viewFields(box) {
    const v = App.project.layout.view;
    const diag = viewDiagram(v);
    const after = () => diag.draw();
    const num = (label, key, step) => field(label, v, key, 'number', { rebuild: false, step, after });
    box.appendChild(diag.el);
    box.appendChild(diag.info);
    box.appendChild(field('建物の角の位置 X（px）', v, 'corner', 'number', { rebuild: false, after: () => (after(), E.refresh({ sel: true })) }));
    box.appendChild(field('見る向き（0°=左の面の正面 / 90°=右の面の正面）', v, 'angle', 'range', { min: 1, max: 89, step: 1, rebuild: false, after }));
    box.appendChild(num('角からの水平距離（m）', 'distM', 0.5));
    box.appendChild(num('観覧者の目の高さ（地上から m）', 'eyeH', 0.1));
    box.appendChild(num('キャンバスの高さ＝壁の高さ（m）', 'wallH', 0.1));
    box.appendChild(num('キャンバス下端の地上高（m）', 'baseH', 0.1));
    box.appendChild(field('角と目の高さを表示', v, 'show', 'check', { rebuild: false }));
    box.appendChild(
      el('div', {
        class: 'muted',
        text: '3D 錯視は、この観覧地点から見たときに立体に見えます。上の図の ● をドラッグして位置を決められます。壁の高さ・地上高は、キャンバスに映す範囲（例: 2 階の床〜3 階の上端）の実寸を入れてください。',
      })
    );
  }

  // 上から見た図：建物の角・2 つの面・観覧地点
  function viewDiagram(v) {
    const W = 300;
    const H = 230;
    const cv = el('canvas', { width: W * 2, height: H * 2, style: `width:${W}px;height:${H}px;background:#0b0b14;border-radius:6px;cursor:crosshair;touch-action:none;display:block;margin:4px 0` });
    const info = el('div', { class: 'muted' });
    const ctx = cv.getContext('2d');
    const O = { x: W * 0.42, y: H * 0.3 }; // 角の位置（図の中）
    let k = 6; // 1m あたりの px
    const faceM = () => {
      const V = HW.makeView(v, App.LW(), HW.LOGICAL_H);
      return { L: Math.max(0, V.cx / V.ppm), R: Math.max(0, (App.LW() - V.cx) / V.ppm), V };
    };
    const fitScale = () => {
      const f = faceM();
      const need = Math.max(Number(v.distM) * 1.15, f.L, f.R, 8);
      k = Math.min((W - O.x - 14) / need, (H - O.y - 14) / need, (O.x - 10) / Math.max(f.L, 1), (O.y - 10) / Math.max(f.R, 1));
    };
    const draw = () => {
      if (!E.diagDrag) fitScale();
      const f = faceM();
      const th = (clamp(Number(v.angle), 1, 89) * Math.PI) / 180;
      const vx = O.x + Number(v.distM) * Math.sin(th) * k;
      const vy = O.y + Number(v.distM) * Math.cos(th) * k;
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, W, H);
      // 建物（左上側）
      ctx.fillStyle = '#2a2a3a';
      ctx.fillRect(O.x - f.L * k, O.y - f.R * k, f.L * k, f.R * k);
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#ffd84a';
      ctx.beginPath();
      ctx.moveTo(O.x - f.L * k, O.y);
      ctx.lineTo(O.x, O.y);
      ctx.stroke();
      ctx.strokeStyle = '#3df2ff';
      ctx.beginPath();
      ctx.moveTo(O.x, O.y);
      ctx.lineTo(O.x, O.y - f.R * k);
      ctx.stroke();
      ctx.fillStyle = '#ff5ce0';
      ctx.beginPath();
      ctx.arc(O.x, O.y, 4, 0, Math.PI * 2);
      ctx.fill();
      // 視線
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      ctx.lineTo(O.x - f.L * k, O.y);
      ctx.moveTo(vx, vy);
      ctx.lineTo(O.x, O.y - f.R * k);
      ctx.moveTo(vx, vy);
      ctx.lineTo(O.x, O.y);
      ctx.stroke();
      ctx.setLineDash([]);
      // 観覧地点
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(vx, vy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillStyle = '#ffd84a';
      ctx.textAlign = 'center';
      ctx.fillText(`左の面 ${f.L.toFixed(1)}m`, O.x - (f.L * k) / 2, O.y + 14);
      ctx.fillStyle = '#3df2ff';
      ctx.save();
      ctx.translate(O.x + 12, O.y - (f.R * k) / 2);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(`右の面 ${f.R.toFixed(1)}m`, 0, 0);
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.fillText('観覧地点', vx, vy + 20);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#9a9aa8';
      ctx.fillText('上から見た図（● をドラッグ）', 6, H - 8);
      const below = Number(v.baseH) - Number(v.eyeH);
      info.textContent =
        `距離 ${Number(v.distM).toFixed(1)}m・向き ${Math.round(v.angle)}°／左の面まで ${(Number(v.distM) * Math.cos(th)).toFixed(1)}m、右の面まで ${(Number(v.distM) * Math.sin(th)).toFixed(1)}m（各面からの垂直距離）／` +
        (below > 0 ? `目の高さはキャンバス下端の ${below.toFixed(1)}m 下（見上げ）` : `目の高さはキャンバス下端から ${(-below).toFixed(1)}m 上`);
    };
    const pick = (ev) => {
      const r = cv.getBoundingClientRect();
      const dx = Math.max(0.05, (ev.clientX - r.left - O.x) / k);
      const dy = Math.max(0.05, (ev.clientY - r.top - O.y) / k);
      v.distM = Math.round(Math.hypot(dx, dy) * 10) / 10;
      v.angle = Math.round(clamp((Math.atan2(dx, dy) * 180) / Math.PI, 1, 89));
      draw();
    };
    cv.onpointerdown = (ev) => {
      App.snapshot();
      E.diagDrag = true;
      cv.setPointerCapture(ev.pointerId);
      pick(ev);
    };
    cv.onpointermove = (ev) => E.diagDrag && pick(ev);
    cv.onpointerup = () => {
      if (!E.diagDrag) return;
      E.diagDrag = false;
      App.changed({});
      renderMapProps();
      if (E.sel && E.sel.type === 'corner') E.refresh({ sel: true });
    };
    draw();
    return { el: cv, info, draw };
  }

  // ================= 建物合わせ（参考写真・プロジェクター分割） =================
  function renderMapProps() {
    const box = $('mapProps');
    if (!box) return;
    box.innerHTML = '';
    const st = App.project.settings;
    const ref = st.ref;
    box.appendChild(el('div', { class: 'sub', text: '会場の配置（テラスの下・塔の 2 面・2 階の壁。ガラスはマスク）' }));
    box.appendChild(
      el('div', { class: 'row' }, [
        btn('名古屋文理大の配置を入れる', () => {
          if (!confirm('領域・障害物・マスク・3D 錯視の視点を会場用に置き換え、会場用の物語（6 幕）を先頭に追加します。\n今あるシーンは残りますが、ショーではオフになります。（元に戻すで取り消せます）')) return;
          App.snapshot();
          HW.applyVenue(App.project);
          App.sceneIndex = 0;
          E.select(null);
          App.changed({ rebuild: true, all: true });
        }),
      ])
    );
    box.appendChild(el('div', { class: 'sub', text: '参考写真（編集画面だけに表示。投影位置から撮った写真がおすすめ）' }));
    const fileIn = $('fileRef');
    fileIn.onchange = (ev) => {
      const f = ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      HW.mapping.loadPhoto(f, (src) => {
        App.snapshot();
        ref.src = src;
        ref.corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
        ref.show = true;
        E.refEdit = true;
        App.changed({ all: true });
      });
    };
    const row = [btn(ref.src ? '写真を差し替え' : '写真を読み込む', () => fileIn.click())];
    if (ref.src) {
      row.push(
        btn(E.refEdit ? '✓ 4 隅合わせを完了' : '4 隅を合わせる', () => {
          E.refEdit = !E.refEdit;
          E.select(null);
          renderMapProps();
        }, E.refEdit ? 'on' : '')
      );
      row.push(
        btn('写真を削除', () => {
          if (!confirm('参考写真を削除しますか？')) return;
          App.snapshot();
          ref.src = '';
          E.refEdit = false;
          App.changed({ all: true });
        }, 'danger')
      );
    }
    box.appendChild(el('div', { class: 'row' }, row));
    if (ref.src) {
      box.appendChild(field('写真を重ねる', ref, 'show', 'check', { rebuild: false }));
      box.appendChild(field('写真の濃さ', ref, 'opacity', 'range', { min: 0, max: 1, step: 0.05, rebuild: false }));
    }

    box.appendChild(el('div', { class: 'sub', text: '面ごとの明るさ（投写角による差を合わせる）' }));
    const F = st.faces;
    const g = (label, key) => field(label, F, key, 'range', { min: 0.3, max: 1.5, step: 0.05, rebuild: false });
    box.appendChild(g('左の面・角側', 'lc'));
    box.appendChild(g('左の面・外側', 'lo'));
    box.appendChild(g('右の面・角側', 'rc'));
    box.appendChild(g('右の面・外側', 'ro'));
    box.appendChild(field('明るさ確認パターンを表示', st, 'testPattern', 'check', { rebuild: false }));
    box.appendChild(
      el('div', {
        class: 'muted',
        text: '1 より小さいと暗く、大きいと明るくします。プロジェクターの最大の明るさは超えられないので、明るく見える面を下げて暗い面に合わせるのが基本です。確認パターンを投影し、観覧地点から見て灰色がそろうように合わせてください（パターンはショーでも表示されます。終わったら必ずオフに）。',
      })
    );
    box.appendChild(
      el('div', { class: 'row' }, [
        btn('明るさ補正をリセット', () => {
          App.snapshot();
          Object.assign(st.faces, { lc: 1, lo: 1, rc: 1, ro: 1 });
          App.changed({ all: true });
        }),
      ])
    );

    box.appendChild(el('div', { class: 'sub', text: '3D 錯視の観覧地点（建物の角をはさむ 2 面に投影）' }));
    viewFields(box);

    box.appendChild(el('div', { class: 'sub', text: 'プロジェクター分割（MadMapper で切り出す範囲の目安）' }));
    const P = st.projectors;
    const after = () => renderMapProps();
    box.appendChild(field('台数', P, 'count', 'number', { min: 1, max: 6, step: 1, rebuild: false, after }));
    box.appendChild(
      field('並び', P, 'dir', 'select', {
        rebuild: false,
        after,
        options: [
          ['h', '横に並べる'],
          ['v', '縦に並べる'],
        ],
      })
    );
    box.appendChild(field('重なり（1 台あたり）', P, 'overlap', 'range', { min: 0, max: 0.4, step: 0.01, rebuild: false, after }));
    box.appendChild(field('分割ガイドを表示', P, 'show', 'check', { rebuild: false }));
    const ul = el('ul', { class: 'pjlist' });
    HW.mapping.projectorPixels(st).forEach((r, i) =>
      ul.appendChild(el('li', { text: `P${i + 1}: x ${r.x}〜${r.x + r.w}, y ${r.y}〜${r.y + r.h}（${r.w}×${r.h}px）` }))
    );
    box.appendChild(ul);
    box.appendChild(el('div', { class: 'muted', text: `出力 ${st.width}×${st.height}px 上の範囲です。重なり部分は MadMapper のエッジブレンドで合わせます。` }));
  }

  function renderSelProps() {
    const box = $('selProps');
    box.innerHTML = '';
    const s = E.sel;
    if (!s) {
      box.appendChild(el('div', { class: 'muted', text: 'キャンバス上のオブジェクト / 領域 / 障害物をクリックして選択' }));
      return;
    }
    const r = s.ref;
    const syncItem = () => App.stage.resetEntity(r);
    if (s.type === 'item') {
      const def = r.kind === 'char' ? HW.characters[r.type] : HW.props[r.type];
      box.appendChild(el('div', { class: 'title', text: (r.kind === 'char' ? 'キャラ: ' : isBg(r) ? '背景: ' : 'オブジェクト: ') + (def ? def.label : r.type) }));
      if (r.kind === 'char')
        box.appendChild(el('div', { class: 'muted', text: def.cat === 'air' ? '空中キャラ：共通/空中領域を移動' : '地上キャラ：共通/地上領域を移動（重力あり）' }));
      box.appendChild(field('X', r, 'x', 'number', { rebuild: false, after: syncItem }));
      box.appendChild(field('Y（足元）', r, 'y', 'number', { rebuild: false, after: syncItem }));
      // 台本（0 = 指定なし）
      const script = { at: r.at || 0, until: r.until || 0 };
      const time = (label, k) =>
        box.appendChild(field(label, script, k, 'number', { rebuild: false, min: 0, step: 0.5, after: (v) => (v > 0 ? (r[k] = v) : delete r[k], syncItem()) }));
      time('現れる時刻（秒）', 'at');
      time('消える時刻（秒）', 'until');
      if (r.at || r.until) {
        if (!r.fx) r.fx = 'pop';
        box.appendChild(field('現れ方', r, 'fx', 'select', { rebuild: false, after: syncItem, options: [['pop', 'ふくらむ'], ['grow', '下から伸びる'], ['spread', '広がる'], ['cut', '一瞬で']] }));
      }
      if (r.path) {
        box.appendChild(el('div', { class: 'muted', text: '再生中は台本の道を動きます（上の X・Y は使われません）' }));
        box.appendChild(btn('道を外して自由に動かす', () => {
          App.snapshot();
          delete r.path;
          App.changed({ rebuild: true, all: true });
        }));
      }
      box.appendChild(field('サイズ倍率', r, 'scale', 'number', { step: 0.05, min: 0.1, rebuild: false, after: syncItem }));
      if (def && def.stretch) {
        if (!r.sx) r.sx = 1;
        box.appendChild(field('横幅倍率', r, 'sx', 'number', { step: 0.05, min: 0.1, rebuild: false, after: syncItem }));
      }
      box.appendChild(field('左右反転', r, 'flip', 'check', { rebuild: false, after: syncItem }));
      if (r.kind === 'char') box.appendChild(field('速さ倍率', r, 'speed', 'number', { step: 0.1, min: 0.1, rebuild: false, after: syncItem }));
      box.appendChild(field('SE', r, 'sound', 'check', { rebuild: false, after: syncItem }));
      if (def && def.params) {
        r.params = r.params || deepCopy(def.params);
        for (const k in def.params) {
          if (r.params[k] === undefined) r.params[k] = def.params[k];
          const type = COLOR_KEYS.includes(k) ? 'color' : typeof def.params[k] === 'number' ? 'number' : 'text';
          box.appendChild(field(PARAM_LABEL[k] || k, r.params, k, type, { rebuild: false, step: k === 'shape' ? 1 : undefined, after: syncItem }));
        }
      }
      box.appendChild(
        el('div', { class: 'row' }, [btn('最背面へ', () => reorder('back')), btn('最前面へ', () => reorder('front')), btn('複製', duplicateSel), btn('削除', deleteSel, 'danger')])
      );
      box.appendChild(
        el('div', { class: 'row' }, [
          btn('全シーンにコピー', () => {
            App.snapshot();
            App.project.scenes.forEach((sc) => {
              if (sc !== App.scene()) {
                const c = deepCopy(r);
                c.id = uid();
                sc.items.push(c);
              }
            });
            App.changed({ all: true });
          }),
        ])
      );
    } else if (s.type === 'corner') {
      box.appendChild(el('div', { class: 'title', text: '建物の角と 3D 錯視の視点（全シーン共通）' }));
      viewFields(box);
    } else if (s.type === 'mask') {
      box.appendChild(el('div', { class: 'title', text: 'マスク（全シーン共通・この範囲には投影しない）' }));
      box.appendChild(el('div', { class: 'muted', text: '窓・ガラス・照明など、光を当てたくない場所に置きます。ショーでも常に黒になります。' }));
      box.appendChild(field('名前', r, 'name', 'text', { rebuild: false }));
      box.appendChild(field('有効', r, 'enabled', 'check', { rebuild: false }));
      box.appendChild(field('キャラが通り抜けない', r, 'solid', 'check', { rebuild: true }));
      for (const k of ['x', 'y', 'w', 'h']) box.appendChild(field(k.toUpperCase(), r, k, 'number', { rebuild: false, min: k === 'w' || k === 'h' ? 10 : undefined }));
      box.appendChild(el('div', { class: 'row' }, [btn('複製', duplicateSel), btn('削除', deleteSel, 'danger')]));
    } else {
      const isZone = s.type === 'zone';
      box.appendChild(el('div', { class: 'title', text: isZone ? '移動領域（全シーン共通）' : '障害物ボックス（全シーン共通・透明）' }));
      box.appendChild(field('名前', r, 'name', 'text', { rebuild: false }));
      if (isZone) {
        box.appendChild(
          field('種類', r, 'kind', 'select', {
            rebuild: false,
            options: [
              ['any', '共通（地上・空中どちらも）'],
              ['ground', '地上キャラ専用'],
              ['air', '空中キャラ専用'],
            ],
          })
        );
        box.appendChild(field('他領域からの移動先にする', r, 'travel', 'check', { rebuild: false }));
      }
      for (const k of ['x', 'y', 'w', 'h']) box.appendChild(field(k.toUpperCase(), r, k, 'number', { rebuild: false, min: k === 'w' || k === 'h' ? 10 : undefined }));
      box.appendChild(el('div', { class: 'row' }, [btn('複製', duplicateSel), btn('削除', deleteSel, 'danger')]));
    }
  }

  function updateSelValues() {
    // ドラッグ中は既存フォームの値だけ更新（再生成しない）
    if (!E.sel) return;
    $('selProps')
      .querySelectorAll('input[data-key]')
      .forEach((inp) => {
        const k = inp.dataset.key;
        if (k in E.sel.ref && document.activeElement !== inp && inp.type === 'number') inp.value = E.sel.ref[k];
      });
  }

  E.refresh = function (opts = {}) {
    if (!$('panel')) return;
    $('btnPlay').textContent = App.playing ? '■ 停止' : '▶ プレビュー';
    $('btnPlay').classList.toggle('on', App.playing);
    if (opts.light) return updateSelValues();
    if (opts.all) {
      renderSceneList();
      renderSceneProps();
      renderProjectProps();
      renderMapProps();
    } else {
      renderSceneList();
    }
    if (opts.keepForm) updateSelValues();
    else renderSelProps();
    renderLayers();
  };

  // 時間表示
  setInterval(() => {
    const t = $('timeInfo');
    if (!t || App.mode !== 'edit') return;
    t.textContent = App.playing ? `${App.stage.time.toFixed(1)} / ${App.scene().duration}s` : '';
  }, 200);

  // ================= 書き出し / 読み込み =================
  function exportJSON() {
    const blob = new Blob([JSON.stringify(App.project, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'christmas-show.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function importJSON(ev) {
    const f = ev.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const p = HW.normalizeProject(JSON.parse(rd.result));
        App.snapshot();
        App.project = p;
        App.sceneIndex = 0;
        E.select(null);
        App.applySettings();
        App.changed({ rebuild: true, all: true });
      } catch (e) {
        alert('読み込みに失敗しました: ' + e.message);
      }
    };
    rd.readAsText(f);
    ev.target.value = '';
  }
})();
