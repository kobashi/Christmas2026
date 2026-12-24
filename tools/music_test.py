#!/usr/bin/env python3
"""BGM の楽譜（小節の拍数・和音の数）を検査し、全曲を実時間より速く書き出して音量・音割れを確かめる。

使い方:  python3 tools/music_test.py [WAV の保存先フォルダ]
  CHROME 環境変数で Chrome のパスを指定できる（smoke_test.py と同じ）。
"""
import asyncio, base64, os, sys
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent

JS_CHECK = '''() => { const M = HW.music, bad = [];
  for (const id in M.songs) { const s = M.songs[id], p = M.parse(id);
    if (p.bars.length !== p.chords.length) bad.push(`${id}: 小節 ${p.bars.length} / 和音 ${p.chords.length}`);
    p.bars.forEach((b, i) => { const n = b.reduce((a, x) => a + x.d, 0); if (Math.abs(n - s.beats) > 1e-6) bad.push(`${id}: ${i + 1} 小節目が ${n} 拍`); });
  }
  return { ids: Object.keys(M.songs), bad }; }'''

JS_RENDER = '''async ([id, wav]) => { const M = HW.music, A = HW.audio, sr = 32000;
  const len = M.length(id);
  A.build(new OfflineAudioContext(2, Math.ceil(sr * len), sr));
  A._noise = A.ctx.createBuffer(1, sr * 2, sr);
  const nd = A._noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  M.start(id, 1, 0, len); M.schedule(1e9); const passes = M.cur.passes; M.cur = null;
  const b = await A.ctx.startRendering(); A.ctx = null;
  const L = b.getChannelData(0), R = b.getChannelData(1); let peak = 0, sum = 0, bad = 0;
  for (let i = 0; i < L.length; i++) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (!(v < 10)) bad++; peak = Math.max(peak, v); sum += (L[i] * L[i] + R[i] * R[i]) / 2; }
  let tail = 0; for (let i = L.length - sr / 10; i < L.length; i++) tail = Math.max(tail, Math.abs(L[i]));
  let data = null;
  if (wav) { const pcm = new Int16Array(L.length * 2); for (let i = 0; i < L.length; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    const u = new Uint8Array(pcm.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); data = btoa(s); }
  return { len, passes, peak, rms: Math.sqrt(sum / L.length), bad, tail, data }; }'''


async def main():
    outdir = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    async with async_playwright() as p:
        opts = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME'):
            opts['executable_path'] = os.environ['CHROME']
        b = await p.chromium.launch(**opts)

        async def page():
            pg = await b.new_page()
            await pg.route('http*://**', lambda r: r.abort())
            await pg.goto((ROOT / 'index.html').as_uri())
            return pg

        chk = await (await page()).evaluate(JS_CHECK)
        ng = list(chk['bad'])
        if not ng:
            async def one(i):
                return i, await (await page()).evaluate(JS_RENDER, [i, bool(outdir)])
            for i, r in await asyncio.gather(*map(one, chk['ids'])):
                print(f"- {i}: {r['len']:.1f} 秒 × {r['passes']} 回  最大 {r['peak']:.2f}  平均 {r['rms']:.3f}  終わり {r['tail']:.4f}")
                if r['bad'] or r['peak'] > 0.99 or r['rms'] < 0.02 or r['tail'] > 0.03:
                    ng.append(f'{i}: 音量が範囲外')
                if outdir:
                    import wave
                    outdir.mkdir(parents=True, exist_ok=True)
                    with wave.open(str(outdir / f'{i}.wav'), 'wb') as w:
                        w.setnchannels(2); w.setsampwidth(2); w.setframerate(32000)
                        w.writeframes(base64.b64decode(r['data']))
        await b.close()
    for e in ng:
        print(e)
    print('NG' if ng else 'OK')
    sys.exit(1 if ng else 0)


asyncio.run(main())
