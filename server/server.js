// アダプティブ 3D 錯視の中継サーバー（外部パッケージ不要）
//   node server/server.js [ポート]      既定 8090
//   環境変数 TLS_CERT / TLS_KEY に証明書のパスを渡すと https になる
//
//  - このリポジトリの画面を配る（投影側 / 、スマホ /phone.html）
//  - WebSocket（/ws）で、スマホの位置を投影側へ渡す
//  - 立体を合わせられるのは一度に 1 人だけなので、待っている人がいれば TURN 秒ごとに交代する
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.argv[2] || process.env.PORT) || 8090;
const TURN = (Number(process.env.TURN) || 40) * 1000;
const IDLE = 6000; // 位置が届かなければ次の人へ
const MAX_CLIENTS = 200;
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

function serve(req, res) {
  let p;
  try {
    p = decodeURIComponent(req.url.split('?')[0]);
  } catch (e) {
    p = '';
  }
  if (p === '/') p = '/index.html';
  if (p === '/m') p = '/phone.html';
  // 配るのは画面に必要なファイルだけ
  if (!/^\/(index\.html|phone\.html|(js|css)\/[\w-]+\.(js|css))$/.test(p)) {
    res.writeHead(404);
    return res.end('not found');
  }
  fs.readFile(path.join(ROOT, p), (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('not found');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)], 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

// ---------------- WebSocket（短いテキストだけを扱う最小限の実装） ----------------
const clients = new Set();
let current = null; // 今合わせているスマホ
let since = 0;

function frame(text, op = 1) {
  const b = Buffer.from(text);
  const h = b.length < 126 ? Buffer.from([0x80 | op, b.length]) : Buffer.from([0x80 | op, 126, b.length >> 8, b.length & 255]);
  return Buffer.concat([h, b]);
}
const send = (c, o) => c.sock.writable && c.sock.writableLength < 65536 && c.sock.write(frame(JSON.stringify(o)));

function upgrade(req, sock) {
  const key = req.headers['sec-websocket-key'];
  if (req.url.split('?')[0] !== '/ws' || !key || clients.size >= MAX_CLIENTS) return sock.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sock.setNoDelay(true);
  const c = { sock, role: '', at: 0, joined: Date.now(), alive: Date.now(), buf: Buffer.alloc(0) };
  clients.add(c);
  const drop = () => {
    clients.delete(c);
    if (current === c) current = null;
    sock.destroy();
  };
  sock.on('close', drop);
  sock.on('error', drop);
  sock.on('data', (d) => {
    c.alive = Date.now();
    c.buf = Buffer.concat([c.buf, d]);
    while (c.buf.length >= 2) {
      const op = c.buf[0] & 15;
      const masked = c.buf[1] & 128;
      let len = c.buf[1] & 127;
      let o = 2;
      if (len === 126) {
        if (c.buf.length < 4) return;
        len = c.buf.readUInt16BE(2);
        o = 4;
      }
      if (!masked || len > 1024 || !(c.buf[0] & 128)) return drop(); // 長い・分割された通信は使わない
      if (c.buf.length < o + 4 + len) return;
      const mask = c.buf.subarray(o, o + 4);
      const body = Buffer.from(c.buf.subarray(o + 4, o + 4 + len));
      for (let i = 0; i < len; i++) body[i] ^= mask[i & 3];
      c.buf = c.buf.subarray(o + 4 + len);
      if (op === 8) return drop();
      if (op === 9) sock.write(Buffer.concat([Buffer.from([0x8a, len]), body]));
      if (op === 1) {
        let m;
        try {
          m = JSON.parse(body.toString());
        } catch (e) {
          continue;
        }
        if (m && typeof m === 'object') message(c, m);
      }
    }
  });
}

function message(c, m) {
  if (m.type === 'hello' && (m.role === 'show' || m.role === 'phone')) {
    c.role = m.role;
    return arrange();
  }
  if (m.type !== 'pose' || c.role !== 'phone') return;
  const e = m.e;
  if (!Array.isArray(e) || e.length !== 3 || !e.every((v) => Number.isFinite(v) && Math.abs(v) < 200)) return;
  const now = Date.now();
  if (now - c.at < 25) return; // 送りすぎは捨てる
  c.at = now;
  if (!current) arrange();
  if (current === c) for (const s of clients) if (s.role === 'show') send(s, { type: 'pose', e });
}

// 順番を決めて知らせる
function arrange() {
  const now = Date.now();
  const ready = [...clients].filter((c) => c.role === 'phone' && now - c.at < IDLE).sort((a, b) => (a.last || a.joined) - (b.last || b.joined));
  const others = ready.filter((c) => c !== current);
  if (current && (now - current.at > IDLE || (others.length && now - since > TURN))) {
    current.last = now;
    current = null;
  }
  if (!current && ready.length) {
    current = others[0] || ready[0];
    since = now;
  }
  const line = ready.filter((c) => c !== current);
  const phones = [...clients].filter((c) => c.role === 'phone');
  for (const c of phones) send(c, { type: 'turn', active: c === current || !current, wait: c === current ? 0 : Math.max(1, line.indexOf(c) + 1 || line.length + 1) });
  for (const s of clients) if (s.role === 'show') send(s, { type: 'count', phones: phones.length });
}
setInterval(arrange, 1000);
setInterval(() => {
  for (const c of clients) {
    if (Date.now() - c.alive > 40000) c.sock.destroy();
    else if (c.sock.writable) c.sock.write(frame('', 9));
  }
}, 15000);

const tls = process.env.TLS_CERT && process.env.TLS_KEY;
const srv = tls ? https.createServer({ cert: fs.readFileSync(process.env.TLS_CERT), key: fs.readFileSync(process.env.TLS_KEY) }, serve) : http.createServer(serve);
srv.on('upgrade', upgrade);
srv.listen(PORT, () => {
  const u = `${tls ? 'https' : 'http'}://localhost:${PORT}`;
  console.log(`投影側:         ${u}/?show&ar\nシミュレータ:   ${u}/?ar&sim\nスマホ:         https の URL の /m （カメラには https が必要。README の「スマホでのぞく立体」を参照）`);
});
