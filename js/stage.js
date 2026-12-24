// シーンのランタイム（エンティティ生成・更新・描画）
(function () {
  const HW = window.HW;
  const { rand, approach } = HW.util;

  // ---------- 台本（時間で現れる・決まった道を動く・きっかけの効果） ----------
  //  item.at / until : 現れる・消える時刻（秒）。fx / fxDur : 現れ方と、かける秒数
  //    fx: 'pop'（ふくらむ）/ 'grow'（下から伸びる）/ 'spread'（中心から広がる）/ 'cut'（一瞬）
  //  item.path : [{ t, x, y, s? }] キャラや小物が通る道。s はそこから取るステート名。
  //    最後の点に着いたキャラは、hold: true でなければ自由に動き出す
  //  scene.cues : [{ t, se, fx, x, y, n, gain }] 効果音と、粒子（紙吹雪など）を出すきっかけ
  const WALK = { snowman: 'slide', reindeer: 'walk', penguin: 'waddle', gingerbread: 'walk', elf: 'walk', present: 'hop' };

  // 今どれだけ見えているか 0..1
  function shown(item, t) {
    if (item.at === undefined && item.until === undefined) return 1;
    const dur = item.fx === 'cut' ? 0 : Number(item.fxDur) || 0.6;
    const ramp = (a) => (dur ? Math.max(0, Math.min(1, a / dur)) : a >= 0 ? 1 : 0);
    const a = item.at ? ramp(t - item.at) : 1;
    const b = item.until ? (t >= item.until ? 0 : dur ? ramp(item.until - t) : 1) : 1;
    return Math.min(a, b);
  }

  // 道の上の位置
  function onPath(path, t) {
    let i = 0;
    while (i < path.length - 1 && path[i + 1].t <= t) i++;
    const a = path[i];
    const b = path[i + 1];
    if (!b || t <= a.t) return { x: a.x, y: a.y, i, moving: false };
    const u = HW.util.smooth((t - a.t) / (b.t - a.t));
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, i, moving: Math.abs(b.x - a.x) + Math.abs(b.y - a.y) > 2 };
  }

  class Stage {
    constructor() {
      this.physics = new HW.Physics();
      this.entities = [];
      this.drawList = [];
      this.particles = [];
      this.themeState = {};
      this.theme = HW.themes.black;
      this.time = 0;
      this.audible = false;
      this._bg = null;
      this._bgKey = '';
      const self = this;
      this.world = {
        physics: this.physics,
        LW: 1920,
        LH: 1080,
        get entities() {
          return self.entities;
        },
        sfx: (e, name, opts) => self.sfx(e, name, opts),
        particle: (x, y, type, scale) => self.addParticle(x, y, type, scale),
      };
    }

    load(project, scene) {
      const LW = Math.round((HW.LOGICAL_H * project.settings.width) / project.settings.height);
      this.LW = this.world.LW = LW;
      this.LH = this.world.LH = HW.LOGICAL_H;
      this.physics.setLayout(HW.mapping.physicsLayout(project.layout), LW, HW.LOGICAL_H);
      this.layoutRef = project.layout;
      this.scene = scene;
      // 字幕の文字を先に読み込んでおく（出た瞬間に別のフォントで見えないように）
      const words = project.scenes.flatMap((s) => s.items.filter((it) => it.type === 'caption').map((it) => (it.params && it.params.text) || '')).join('');
      if (words && document.fonts) document.fonts.load('800 40px "M PLUS Rounded 1c"', words).catch(() => {});
      this.theme = HW.themes[scene.theme] || HW.themes.black;
      this.themeState = {};
      this.theme.init(this.themeState, LW, HW.LOGICAL_H);
      this.time = 0;
      this.scripted = false; // 台本どおりに出し入れするか（編集中の静止表示では全部見せる）
      this.particles = [];
      const wasAudible = this.audible;
      this.audible = false; // 初期化中に鳴らさない
      this.entities = [];
      this.drawList = [];
      for (const item of scene.items) {
        const ent = item.kind === 'char' ? this.makeChar(item) : this.makeProp(item);
        if (!ent) continue;
        if (ent.kind === 'char') this.entities.push(ent);
        this.drawList.push(ent);
      }
      this.audible = wasAudible;
    }

    makeChar(item) {
      const def = HW.characters[item.type];
      if (!def) return null;
      const sc = item.scale || 1;
      const e = {
        id: item.id,
        item,
        def,
        kind: 'char',
        type: item.type,
        x: item.x,
        y: item.y,
        vx: 0,
        vy: 0,
        scale: sc,
        dw: def.w * sc,
        dh: def.h * sc,
        w: def.w * def.box[0] * sc,
        h: def.h * def.box[1] * sc,
        cat: def.cat,
        gravity: def.gravity,
        facing: item.flip ? -1 : 1,
        speed: item.speed || 1,
        sound: item.sound !== false,
        seed: Math.random(),
        t: rand(0, 10),
        alpha: 1,
        sq: 0,
        rot: 0,
        walkPh: 0,
        onGround: false,
        stateT: 0,
      };
      e.visFacing = e.facing;
      if (def.init) def.init(e, this.world);
      e.fsm = new HW.FSM(e, def.states, this.world, def.initial);
      return e;
    }

    makeProp(item) {
      const def = HW.props[item.type];
      if (!def) return null;
      const sc = item.scale || 1;
      return {
        id: item.id,
        item,
        def,
        kind: 'prop',
        type: item.type,
        x: item.x,
        y: item.y,
        scale: sc,
        sx: def.stretch ? item.sx || 1 : 1,
        dw: def.w * sc * (def.stretch ? item.sx || 1 : 1),
        dh: def.h * sc,
        bg: !!def.bg,
        facing: item.flip ? -1 : 1,
        visFacing: item.flip ? -1 : 1,
        params: item.params || {},
        sound: item.sound !== false,
        // 位置を動かしても形が変わらないよう、ID から決める
        seed: HW.util.hash([...String(item.id)].reduce((a, c) => a + c.charCodeAt(0) * 7.13, 0)),
        t: item.at === undefined ? rand(0, 10) : 0, // 台本で現れるものは、動きも頭から始める
      };
    }

    // エディタでアイテムを動かした時に、ランタイム側を同期
    resetEntity(item) {
      const i = this.drawList.findIndex((d) => d.id === item.id);
      if (i < 0) return;
      const old = this.drawList[i];
      const ent = item.kind === 'char' ? this.makeChar(item) : this.makeProp(item);
      if (!ent) return;
      this.drawList[i] = ent;
      if (old.kind === 'char') {
        const j = this.entities.indexOf(old);
        if (j >= 0) this.entities[j] = ent;
      }
    }

    entityById(id) {
      return this.drawList.find((d) => d.id === id);
    }

    sfx(e, name, opts = {}) {
      if (!this.audible) return;
      if (e && e.sound === false) return;
      const o = Object.assign({}, opts);
      if (e && o.pan === undefined) o.pan = ((e.x / this.LW) * 2 - 1) * 0.8;
      HW.audio.play(name, o);
    }

    addParticle(x, y, type, scale = 1) {
      if (this.particles.length > 400) return;
      const p = { x, y, type, life: 0, scale };
      const pick = HW.util.pick;
      p.rot = rand(0, Math.PI * 2);
      p.vr = rand(-6, 6);
      if (type === 'spark' || type === 'gold' || type === 'ice') {
        p.vx = rand(-60, 60);
        p.vy = rand(-80, 40);
        p.max = rand(0.6, 1.3);
        p.color =
          type === 'gold'
            ? pick(['#ffd84a', '#fff3b0', '#ffffff', '#ffc21a'])
            : type === 'ice'
            ? pick(['#bff6ff', '#3df2ff', '#ffffff', '#9fd8ff'])
            : pick(['#ffd84a', '#ff4646', '#3dff6e', '#ffffff', '#3df2ff']);
        p.size = rand(5, 9) * scale; // 低輝度投影で見えるよう大きめ
        p.shape = 'spark';
      } else if (type === 'snow') {
        p.vx = rand(-40, 40);
        p.vy = rand(-90, -20);
        p.max = rand(1, 2);
        p.color = '#ffffff';
        p.size = rand(4, 7) * scale;
        p.shape = 'dot';
        p.g = 120;
      } else if (type === 'confetti') {
        p.vx = rand(-220, 220);
        p.vy = rand(-420, -160);
        p.max = rand(1.2, 2.2);
        p.color = pick(['#ff4646', '#3dff6e', '#ffd84a', '#3df2ff', '#ff5ce0', '#ffffff']);
        p.size = rand(9, 14) * scale;
        p.shape = 'rect';
        p.g = 520;
      } else if (type === 'note') {
        p.vx = rand(-30, 30);
        p.vy = rand(-90, -60);
        p.max = rand(1.4, 2.2);
        p.color = pick(['#ffd23f', '#ffffff', '#bff6ff']);
        p.size = rand(30, 42) * scale;
        p.shape = 'note';
        p.vr = 0;
      } else if (type === 'smoke') {
        p.vx = rand(10, 40);
        p.vy = rand(-70, -40);
        p.max = rand(2.5, 4);
        p.color = '#e8f0ff';
        p.size = rand(14, 22) * scale;
        p.shape = 'smoke';
      } else if (type === 'ember') {
        p.vx = rand(-30, 30);
        p.vy = rand(-160, -80);
        p.max = rand(0.6, 1.4);
        p.color = pick(['#ffb300', '#ff7a00', '#ffe14d']);
        p.size = rand(3.5, 6) * scale;
        p.shape = 'dot';
      } else if (type === 'bubble') {
        p.vx = rand(-15, 15);
        p.vy = rand(-110, -60);
        p.max = rand(0.8, 1.6);
        p.color = '#bff6ff';
        p.size = rand(5, 12) * scale;
        p.shape = 'ring';
      } else return;
      this.particles.push(p);
    }

    // 道に沿って動かす。まだ道の途中なら true
    _follow(d, dt) {
      const path = d.item.path;
      if (!path || !path.length || d.released) return false;
      const p = onPath(path, this.time);
      const dx = p.x - d.x;
      if (d.kind === 'char') {
        d.vx = dt ? dx / dt : 0;
        d.vy = dt ? (p.y - d.y) / dt : 0;
        if (Math.abs(dx) > 0.2) d.facing = dx > 0 ? 1 : -1;
        const want = p.moving ? WALK[d.type] || d.def.initial : path[p.i].s || d.def.initial;
        if (d.fsm.name !== want) d.fsm.set(want);
        d.stateT += dt;
        d.onGround = d.gravity;
        d.walkPh += (Math.abs(d.vx) * dt) / (14 * d.scale);
        if (d.type === 'sleigh' && p.moving && Math.random() < dt * 35) this.addParticle(d.x - d.facing * d.w * 0.5, d.y - d.h * 0.15, 'gold');
      } else if (p.moving && d.def.trail && Math.random() < dt * 40) this.addParticle(d.x, d.y - d.dh / 2, d.def.trail, 0.8);
      d.x = p.x;
      d.y = p.y;
      if (d.kind === 'char' && !d.item.hold && this.time >= path[path.length - 1].t) {
        d.released = true;
        d.vx = d.vy = 0;
        d.fsm.set(d.def.initial);
        return false;
      }
      return true;
    }

    _cues(t0, t1) {
      for (const c of this.scene.cues || []) {
        if (c.t < t0 || c.t >= t1) continue;
        const x = c.x === undefined ? this.LW / 2 : c.x;
        if (c.se) this.sfx(null, c.se, { cooldown: 0, gain: c.gain, pan: ((x / this.LW) * 2 - 1) * 0.8 });
        if (c.fx) for (let i = 0; i < (c.n || 30); i++) this.addParticle(x + rand(-20, 20), c.y + rand(-20, 20), c.fx);
      }
    }

    update(dt, simulate) {
      const t0 = this.time;
      this.time += dt;
      this.scripted = simulate;
      if (simulate) this._cues(t0, this.time);
      const w = this.world;
      if (simulate && this.theme.tick) this.theme.tick(this.themeState, w, dt);
      for (const d of this.drawList) {
        const vis = simulate ? shown(d.item, this.time) : 1;
        if (!vis) continue; // 出番の前後は動かさない
        d.t += dt;
        const led = simulate && this._follow(d, dt);
        if (led && d.kind === 'char') {
          d.visFacing = approach(d.visFacing, d.facing, dt * 7);
          continue;
        }
        if (d.kind === 'prop') {
          if (simulate && d.def.update) d.def.update(d, w, dt);
          continue;
        }
        if (simulate) {
          const prevG = d.onGround;
          const vyBefore = d.vy;
          d.fsm.update(dt);
          this.physics.step(d, dt);
          if (d.gravity && !prevG && d.onGround && vyBefore > 750 && !d.transit) {
            d.sq = Math.min(0.45, vyBefore / 2800);
            this.sfx(d, 'land', { gain: Math.min(1, vyBefore / 1800) });
          }
          if (d.onGround || !d.gravity) d.walkPh += (Math.abs(d.vx) * dt) / (14 * d.scale);
        }
        d.sq = approach(d.sq || 0, 0, dt * 2.5);
        d.visFacing = approach(d.visFacing, d.facing, dt * 7);
      }
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life > p.max) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.shape === 'spark') p.vy += 60 * dt;
        if (p.g) p.vy += p.g * dt;
        if (p.type === 'confetti') p.vx *= Math.pow(0.3, dt);
        if (p.type === 'smoke') p.size += dt * 14;
        p.rot += p.vr * dt;
      }
    }

    _background(ctx) {
      const cw = ctx.canvas.width;
      const ch = ctx.canvas.height;
      const sky = (HW.renderOpts && HW.renderOpts.sky) || 0;
      const key = this.scene.theme + ':' + cw + 'x' + ch + ':' + sky;
      if (key !== this._bgKey) {
        this._bgKey = key;
        this._bg = document.createElement('canvas');
        this._bg.width = cw;
        this._bg.height = ch;
        const b = this._bg.getContext('2d');
        b.scale(cw / this.LW, ch / this.LH);
        this.theme.build(b, this.LW, this.LH, sky);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this._bg, 0, 0);
    }

    render(ctx, opts) {
      HW.renderOpts = opts;
      // 3D 錯視用の視点（レイアウトの編集をすぐ反映するため毎フレーム計算）
      HW.view3d = HW.makeView(this.layoutRef && this.layoutRef.view, this.LW, this.LH);
      const s = ctx.canvas.height / this.LH;
      this._background(ctx);
      ctx.setTransform(s, 0, 0, s, 0, 0);
      this.theme.draw(ctx, this.LW, this.LH, this.time, this.themeState);
      // 背景オブジェクト → テーマの前景効果（霧・稲光）→ その他、の順に描く
      let frontDone = false;
      const front = () => {
        frontDone = true;
        if (this.theme.drawFront) this.theme.drawFront(ctx, this.LW, this.LH, this.time, this.themeState);
      };
      for (const d of this.drawList) {
        if (!frontDone && !d.bg) front();
        const vis = this.scripted ? shown(d.item, this.time) : 1;
        if (!vis) continue;
        d.vis = vis;
        const fx = vis < 1 && !d.def.ownFade ? d.item.fx || 'pop' : '';
        if (fx === 'spread' || fx === 'grow' || (fx === 'pop' && d.def.world)) {
          // 見える範囲を広げながら現す
          ctx.save();
          ctx.beginPath();
          if (fx === 'grow') ctx.rect(d.x - d.dw, d.y - d.dh * 1.1 * vis, d.dw * 2, d.dh * 1.1 * vis + 20);
          else ctx.arc(d.x, d.def.world ? Math.min(d.y, this.LH) : d.y - d.dh / 2, this.LW * vis, 0, Math.PI * 2);
          ctx.clip();
        }
        this._drawItem(ctx, d, fx === 'pop' ? vis : 1);
        if (fx === 'spread' || fx === 'grow' || (fx === 'pop' && d.def.world)) ctx.restore();
      }
      if (!frontDone) front();
      this._drawParticles(ctx);
    }

    // k: ふくらみながら現れるときの大きさ（少し行き過ぎてから戻る）
    _drawItem(ctx, d, k) {
      if (d.def.drawWorld) d.def.drawWorld(ctx, d);
      if (d.def.world) {
        // 3D 錯視などはワールド座標で直接描く
        ctx.save();
        d.def.draw(ctx, d, d.t);
        ctx.restore();
        return;
      }
      const size = d.scale * (k < 1 ? k * (1 + 0.8 * Math.sin(k * Math.PI) * k) : 1);
      ctx.save();
      ctx.translate(d.x, d.y);
      const vf = d.visFacing;
      const fx = (vf < 0 ? -1 : 1) * Math.max(0.08, Math.abs(vf));
      ctx.scale(size * fx, size);
      d.def.draw(ctx, d, d.t);
      ctx.restore();
    }

    _drawParticles(ctx) {
      ctx.save();
      for (const p of this.particles) {
        const a = 1 - p.life / p.max;
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        // 紙吹雪・煙は通常合成、光るものは加算合成
        ctx.globalCompositeOperation = p.shape === 'rect' || p.shape === 'smoke' ? 'source-over' : 'lighter';
        ctx.beginPath();
        if (p.shape === 'ring') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.shape === 'dot') {
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'smoke') {
          // 煙は淡く塗ると見えないので、明るい輪郭の輪で描く
          ctx.globalAlpha = a * 0.8;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = HW.lw(2.5);
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.shape === 'rect') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.cos(p.life * 9 + p.rot));
          ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
          ctx.restore();
        } else if (p.shape === 'note') {
          ctx.font = `700 ${p.size | 0}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(p.rot > Math.PI ? '♪' : '♫', p.x + Math.sin(p.life * 4) * 8, p.y);
        } else {
          const r = p.size * (0.6 + 0.4 * Math.sin(p.life * 20));
          ctx.moveTo(p.x, p.y - r * 2);
          ctx.lineTo(p.x + r * 0.5, p.y - r * 0.5);
          ctx.lineTo(p.x + r * 2, p.y);
          ctx.lineTo(p.x + r * 0.5, p.y + r * 0.5);
          ctx.lineTo(p.x, p.y + r * 2);
          ctx.lineTo(p.x - r * 0.5, p.y + r * 0.5);
          ctx.lineTo(p.x - r * 2, p.y);
          ctx.lineTo(p.x - r * 0.5, p.y - r * 0.5);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  HW.Stage = Stage;
})();
