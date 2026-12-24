#!/usr/bin/env python3
"""アダプティブ 3D 錯視の検査。シミュレータでいろいろな場所から撮った絵からカメラ位置を計算し、正解と比べる。

使い方:  python3 tools/ar_test.py [画像の保存先フォルダ]    （CHROME 環境変数は smoke_test.py と同じ）
"""
import asyncio, base64, os, sys
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
#        角度, 距離m, 目の高さm, 画角
CASES = [(45, 20, 1.6, 65), (25, 18, 1.6, 65), (70, 22, 1.6, 70), (85, 25, 1.7, 60), (45, 30, 1.5, 65), (55, 15, 1.2, 75), (40, 24, 5, 65)]
JS = '''async ([a, d, h, fov, noise]) => { const A = HW.app, S = HW.ar.sim;
  S.on = false; A.show.paused = true; await new Promise(r => setTimeout(r, 120));
  Object.assign(S, { angle: a, dist: d, eyeH: h, fov }); const E = S.eye();
  const shot = () => { A.stage.render(A.ctx, A.renderOpts()); const s = A.canvas.height / 1080; A.ctx.setTransform(s, 0, 0, s, 0, 0); HW.mapping.drawMasks(A.ctx, A.project.layout); HW.ar.drawMarkers(A.ctx); S.render(); };
  HW.ar.eye = HW.ar.eyeFromView({ angle: 45, distM: 20, eyeH: 1.6 }); shot();
  // 夜の撮影らしく、ぼけとノイズを加える
  const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d'); x.filter = `blur(${noise ? 1 : 0}px)`; x.drawImage(S.canvas, 0, 0);
  const im = x.getImageData(0, 0, 1280, 720); if (noise) for (let i = 0; i < im.data.length; i++) if (i % 4 < 3) im.data[i] += (Math.random() + Math.random() - 1) * 30;
  const t0 = performance.now(); const f = HW.ar.detect(im); const r = HW.ar.solve(f, 1280, 720, null); const ms = performance.now() - t0;
  if (r) { HW.ar.eye = r.E; shot(); }
  return { n: f.length, ms, err: r && Math.hypot(...r.E.map((v, i) => v - E[i])), px: r && r.err, img: S.canvas.toDataURL('image/jpeg', .9), src: A.canvas.toDataURL('image/jpeg', .9) }; }'''


async def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    async with async_playwright() as p:
        opts = {'args': ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']}
        if os.environ.get('CHROME'):
            opts['executable_path'] = os.environ['CHROME']
        b = await p.chromium.launch(**opts)
        pg = await b.new_page(viewport={'width': 1280, 'height': 720})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('http*://**', lambda r: r.abort())
        await pg.goto((ROOT / 'index.html').as_uri() + '?ar&sim')
        await pg.wait_for_timeout(1500)
        ng = 0
        for noise in (0, 1):
            for i, c in enumerate(CASES):
                r = await pg.evaluate(JS, [*c, noise])
                ok = r['err'] is not None and r['err'] < c[1] * 0.08
                ng += not ok
                print(f"{'ノイズ' if noise else '理想　'} {c[0]:3}° {c[1]:2}m: マーカー {r['n']:2} 個  " + (f"位置のずれ {r['err']:.2f}m  画素 {r['px']:.2f}" if r['err'] is not None else '計算できず') + f"  {r['ms']:.0f}ms {'' if ok else 'NG'}")
                if out:
                    out.mkdir(parents=True, exist_ok=True)
                    for k in ('img', 'src'):
                        (out / f'{k}{noise}_{i}.jpg').write_bytes(base64.b64decode(r[k].split(',')[1]))
        await b.close()
    for e in errs:
        print(e)
    print('NG' if ng or errs else 'OK')
    sys.exit(1 if ng or errs else 0)


asyncio.run(main())
