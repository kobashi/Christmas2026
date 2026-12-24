#!/usr/bin/env python3
"""全シーン・全キャラの全ステート・全オブジェクトをヘッドレス Chrome で動かし、エラーを拾う。

使い方:  python3 tools/smoke_test.py
  CHROME 環境変数で Chrome のパスを指定できる（未指定なら Playwright 同梱のもの）。
  各シーン 6 秒後のスクリーンショットを /tmp/xm_scene<N>.jpg に保存する。
"""
import asyncio, base64, os, sys
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent

JS_RUN = '''() => {
  const HW = window.HW, App = HW.app, out = { scenes: [] };
  localStorage.clear();
  App.project = HW.applyVenue(HW.defaultProject()); // 会場の物語 6 幕＋汎用シーン
  // 1) 各シーンを 47 秒分シミュレーション
  App.project.scenes.forEach((sc, i) => {
    App.sceneIndex = i; App.rebuild();
    for (let k = 0; k < 2820; k++) {
      App.stage.update(1 / 60, true);
      if (k % 300 === 0) App.stage.render(App.ctx, App.renderOpts());
    }
    const lost = App.stage.entities.filter(e => !isFinite(e.x) || !isFinite(e.y) || e.y > 1300 || e.y < -300).map(e => e.type);
    out.scenes.push({ name: sc.name, lost });
  });
  // 2) 全キャラの全ステートを強制実行
  for (const type in HW.characters) {
    App.sceneIndex = 0; App.rebuild();
    const def = HW.characters[type];
    const e = App.stage.makeChar({ id: 't' + type, kind: 'char', type, x: 600, y: def.cat === 'air' ? 400 : 1040, scale: 1, flip: false, speed: 1, sound: true });
    App.stage.entities.push(e); App.stage.drawList.push(e);
    for (const st in def.states) {
      e.fsm.set(st);
      for (let k = 0; k < 90; k++) App.stage.update(1 / 60, true);
      App.stage.render(App.ctx, App.renderOpts());
    }
  }
  // 3) 全オブジェクト（小物・背景・3D 錯視）を描画
  for (const type in HW.props) {
    const d = HW.props[type];
    const e = App.stage.makeProp({ id: 'p' + type, kind: 'prop', type, x: 900, y: 1000, scale: 1, params: JSON.parse(JSON.stringify(d.params || {})) });
    App.stage.drawList.push(e);
  }
  for (let k = 0; k < 120; k++) App.stage.update(1 / 60, true);
  App.stage.render(App.ctx, App.renderOpts());
  // 4) 明るさ補正と確認パターン
  const st = App.project.settings;
  st.testPattern = true; st.faces = { lc: 1, lo: 0.6, rc: 1.3, ro: 1 };
  App.stage.render(App.ctx, App.renderOpts());
  st.testPattern = false; st.faces = { lc: 1, lo: 1, rc: 1, ro: 1 };
  return out;
}'''

JS_SHOT = '''(i) => { const App = HW.app; App.project = HW.applyVenue(HW.defaultProject()); App.sceneIndex = i; App.rebuild();
  for (let k = 0; k < 360; k++) App.stage.update(1 / 60, true);
  App.stage.render(App.ctx, App.renderOpts()); return App.canvas.toDataURL('image/jpeg', 0.85); }'''


async def main():
    async with async_playwright() as p:
        opts = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME'):
            opts['executable_path'] = os.environ['CHROME']
        b = await p.chromium.launch(**opts)
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
        # 外部（Google Fonts など）への通信は止め、読み込み失敗のメッセージは数えない
        await pg.route('http*://**', lambda r: r.abort())
        pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errs.append(f'console: {m.text}'))
        await pg.goto((ROOT / 'index.html').as_uri())
        await pg.wait_for_timeout(800)
        res = await pg.evaluate(JS_RUN)
        n = len(res['scenes'])
        for i in range(n):
            data = await pg.evaluate(JS_SHOT, i)
            Path(f'/tmp/xm_scene{i + 1}.jpg').write_bytes(base64.b64decode(data.split(',')[1]))
        await b.close()
    bad = False
    for s in res['scenes']:
        print(f"- {s['name']}" + (f"  画面外へ: {s['lost']}" if s['lost'] else ''))
        bad |= bool(s['lost'])
    for e in errs:
        print(e)
    if errs or bad:
        print('NG')
        sys.exit(1)
    print(f'OK（{n} シーン、スクリーンショット /tmp/xm_scene1〜{n}.jpg）')


asyncio.run(main())
