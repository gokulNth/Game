"use strict";
/* Wizard Duel: your phone is the wand. Hold A and draw a shape in the air, release to cast.
   Circle = Shield, Triangle = Fireball, Zigzag (Z) = Lightning, V = Heal. B recenters, D dodges. */
(function () {
  var L = window.LPS, E = L.E, Input = L.Input, clamp = E.clamp, lerp = E.lerp, part = E.part, mul3 = E.mul3;
  var BOX = E.mesh.box(), ICO = E.mesh.ico(), CYL = E.mesh.cyl(8, 1), CONE = E.mesh.cyl(8, 0), DISK = E.mesh.disk(28);
  var TAU = Math.PI * 2, D2R = Math.PI / 180, DIST = 7.2, ROUNDS = 2;
  var SPELLS = {
    fire: { name: "Fireball", cost: 30, dmg: 22, dur: 1.25, col: "#ff8a2a" },
    bolt: { name: "Lightning", cost: 20, dmg: 14, dur: 0.4, col: "#8ff0ff" },
    shield: { name: "Shield", cost: 25, time: 3.6, col: "#6fb8ff" },
    heal: { name: "Heal", cost: 35, heal: 20, col: "#7be89a" }
  };
  var ORDER = ["shield", "fire", "bolt", "heal"];

  // ------------------------------------------------------------------ gesture recognizer ($1 style, orientation sensitive)
  function pathLen(p) { var d = 0; for (var i = 1; i < p.length; i++) d += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return d; }
  function resample(p, n) {
    var I = pathLen(p) / (n - 1), D = 0, out = [p[0].slice()], q = p.map(function (a) { return a.slice(); });
    for (var i = 1; i < q.length; i++) {
      var d = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
      if (D + d >= I && d > 0) { var t = (I - D) / d, nx = q[i - 1][0] + t * (q[i][0] - q[i - 1][0]), ny = q[i - 1][1] + t * (q[i][1] - q[i - 1][1]); out.push([nx, ny]); q.splice(i, 0, [nx, ny]); D = 0; }
      else D += d;
    }
    while (out.length < n) out.push(q[q.length - 1].slice());
    return out.slice(0, n);
  }
  function normalize(p) {
    var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, i;
    p.forEach(function (a) { minx = Math.min(minx, a[0]); maxx = Math.max(maxx, a[0]); miny = Math.min(miny, a[1]); maxy = Math.max(maxy, a[1]); });
    var sc = Math.max(maxx - minx, maxy - miny, 1e-6), cx = 0, cy = 0;
    p = p.map(function (a) { return [(a[0] - minx) / sc, (a[1] - miny) / sc]; });
    p.forEach(function (a) { cx += a[0]; cy += a[1]; }); cx /= p.length; cy /= p.length;
    return p.map(function (a) { return [a[0] - cx, a[1] - cy]; });
  }
  var NPT = 40, TPL = [];
  function addTemplate(name, pts, closed) {
    var base = resample(pts, NPT * (closed ? 1 : 1));
    var variants = [base, base.slice().reverse()];
    if (closed) { variants = []; var n = NPT; for (var dir = 0; dir < 2; dir++) { var seq = dir ? base.slice().reverse() : base; for (var k = 0; k < 12; k++) { var sh = Math.floor(k / 12 * n); variants.push(seq.slice(sh).concat(seq.slice(0, sh))); } } }
    variants.forEach(function (v) { TPL.push({ name: name, pts: normalize(resample(v, NPT)) }); });
  }
  (function () {
    var c = [], i; for (i = 0; i <= 64; i++) { var a = i / 64 * TAU; c.push([Math.cos(a), Math.sin(a)]); }
    addTemplate("shield", c, true);
    var tri = [[0, 1], [0.95, -0.8], [-0.95, -0.8], [0, 1]], tp = [];
    for (i = 0; i < 3; i++) for (var k = 0; k < 20; k++) tp.push([tri[i][0] + (tri[i + 1][0] - tri[i][0]) * k / 20, tri[i][1] + (tri[i + 1][1] - tri[i][1]) * k / 20]);
    addTemplate("fire", tp, true);
    addTemplate("bolt", [[-1, 1], [1, 1], [-1, -1], [1, -1]], false);
    addTemplate("bolt", [[-1, -1], [-1, 1], [1, -1], [1, 1]], false);
    addTemplate("heal", [[-1, 1], [0, -1], [1, 1]], false);
  })();
  function recognize(pts) {
    if (pts.length < 6) return null;
    var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    pts.forEach(function (a) { minx = Math.min(minx, a[0]); maxx = Math.max(maxx, a[0]); miny = Math.min(miny, a[1]); maxy = Math.max(maxy, a[1]); });
    if (Math.max(maxx - minx, maxy - miny) < 7) return { tooSmall: true };
    var q = normalize(resample(pts, NPT)), best = 1e9, bn = null;
    TPL.forEach(function (t) { var d = 0; for (var i = 0; i < NPT; i++) d += Math.hypot(q[i][0] - t.pts[i][0], q[i][1] - t.pts[i][1]); d /= NPT; if (d < best) { best = d; bn = t.name; } });
    return best < 0.2 ? { name: bn, score: best } : { fail: true, score: best };
  }
  L.WandRecognize = recognize;

  // ------------------------------------------------------------------ helpers
  function seg(out, a, b, th, col, extra) {
    var dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-5) return;
    var o = { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], m: E.rot(Math.atan2(dx, dz), Math.asin(dy / len), 0), s: [th, th, len], c: E.hex(col), j: 0 };
    if (extra) for (var k in extra) o[k] = extra[k];
    E.emit(out, BOX, o);
  }
  function camBasis(cam) {
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var F = [sy * cp, sp, cy * cp], R = [cy, 0, -sy], U = [-sy * sp, cp, -cy * sp];
    return { M: [R[0], U[0], F[0], R[1], U[1], F[1], R[2], U[2], F[2]], W: function (a, u, f) { return [cam.x + R[0] * a + U[0] * u + F[0] * f, cam.y + R[1] * a + U[1] * u + F[1] * f, cam.z + R[2] * a + U[2] * u + F[2] * f]; } };
  }
  function ctube(out, B, p, q, th, col) {
    var da = q[0] - p[0], du = q[1] - p[1], df = q[2] - p[2], len = Math.hypot(da, du, df);
    E.emit(out, BOX, { p: B.W((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), m: mul3(B.M, E.rot(Math.atan2(da, df), Math.asin(du / len), 0)), s: [th, th, len], c: E.hex(col), j: 0.05 });
  }

  // wizard model (local coordinates, facing +z)
  var WIZ = {};
  function wizParts(robe, trim) {
    var k = robe + trim; if (WIZ[k]) return WIZ[k];
    return (WIZ[k] = [
      part(CYL, [0, 0.8, 0], [1.15, 1.6, 1.15], robe, null, { j: 0.05 }),
      part(CYL, [0, 0.98, 0], [0.86, 0.12, 0.86], trim),
      part(BOX, [0, 1.0, 0], [0.7, 0.12, 0.7], trim),
      part(ICO, [0, 1.78, 0], 0.5, "#e8b98d"),
      part(CONE, [0, 1.56, 0.17], [0.34, 0.4, 0.3], "#f1ede4", E.rot(0, 3.14159, 0)),
      part(CYL, [0, 1.98, 0], [1.05, 0.08, 1.05], robe),
      part(CONE, [0, 2.45, 0], [0.74, 0.95, 0.74], robe, E.rot(0, 0, 0.12)),
      part(CYL, [0, 2.02, 0], [0.76, 0.14, 0.76], trim),
      part(BOX, [-0.55, 1.05, 0.1], [0.18, 0.7, 0.18], robe)
    ]);
  }

  function Wand(G) {
    this.G = G; this.t = 0; this.sky = { top: "#2a1b5c", haze: "#f4a6b8", ground: "#2d4a3c" };
    this.nh = G.mode; this.W = []; this.proj = []; this.fx = []; this.round = 1; this.state = "intro"; this.stT = 3.0; this.over = false; this.shake = [0, 0];
    this.statBG = []; this.statFG = []; this.build();
    var cols = [["#5a3fc4", "#f2c230"], ["#c4393f", "#f2f2ee"]];
    for (var i = 0; i < 2; i++) {
      var human = i < this.nh;
      this.W.push({ i: i, human: human, ctrl: human ? G.players[i].ctrl : null, name: human ? (this.nh === 1 ? "You" : "P" + (i + 1)) : "Rival", x: 0, tx: 0, z: i ? DIST : -DIST, yaw: i ? Math.PI : 0,
        hp: 100, mana: 100, shield: 0, cast: 0, flash: 0, cd: 0, dodgeT: 0, dodgeCd: 0, wins: 0, tracing: false, pts: [], ref: [0, 0], last: [0, 0], tr0: 0, msg: "", msgT: 0, msgCol: "#fff", col: cols[i], ai: { timer: 2.4, wind: 0, spell: null }, hitT: 0, dead: false, cur: [0, 0] });
    }
    this.sd = [0, 0];
  }
  Wand.prototype.readyText = function () {
    return ["Wizard duel, best of 3 rounds. Drain your rival's health to zero.",
      "Your phone is the wand. Hold A (CAST) and draw a shape in the air, then let go to cast it.",
      "Circle: Shield.  Triangle: Fireball.  Zigzag Z: Lightning.  V: Heal.",
      "On-screen buttons: tap a spell to cast it. Press DODGE to leap aside. Spells cost mana, which refills over time. Keyboard: hold Space and move the mouse, F to dodge."];
  };

  Wand.prototype.build = function () {
    var bg = this.statBG, fg = this.statFG, i;
    E.addGround(bg, -150, -150, 150, 150, 0, 10, 10, "#2f4d3e", "#345444");
    E.emit(bg, DISK, { p: [0, 0.02, 0], s: [30, 1, 30], c: E.hex("#8b8fa3"), j: 0 });
    E.emit(bg, DISK, { p: [0, 0.03, 0], s: [26.5, 1, 26.5], c: E.hex("#767a8f"), j: 0 });
    E.emit(bg, DISK, { p: [0, 0.035, 0], s: [4, 1, 4], c: E.hex("#9a9fb5"), j: 0 });
    for (i = 0; i < 16; i++) { var a = i / 16 * TAU; E.emit(bg, BOX, { p: [Math.cos(a) * 11, 0.05, Math.sin(a) * 11], m: E.rot(-a, 0, 0), s: [1.2, 0.03, 0.4], c: E.hex("#6fe3ff"), j: 0, ds: true }); }
    for (i = 0; i < 10; i++) {
      var b = i / 10 * TAU + 0.2, px = Math.cos(b) * 16, pz = Math.sin(b) * 16;
      E.emit(fg, CYL, { p: [px, 2.2, pz], s: [1.3, 4.4, 1.3], c: E.hex("#a9a6b8") });
      E.emit(fg, BOX, { p: [px, 4.55, pz], s: [1.7, 0.4, 1.7], c: E.hex("#8e8ba3") });
      E.emit(fg, ICO, { p: [px, 5.6, pz], s: 0.9, c: E.hex(i % 2 ? "#6fe3ff" : "#ff7ad9"), j: 0 });
    }
    for (i = 0; i < 26; i++) { var c = i / 26 * TAU + 0.1, r = 30 + (i % 4) * 7; E.tree(fg, Math.cos(c) * r, Math.sin(c) * r, 9 + (i % 3) * 2.5, i); }
    for (i = 0; i < 9; i++) { var d = i / 9 * TAU, hh = 28 + (i * 11) % 22; E.emit(fg, CONE, { p: [Math.cos(d) * 120, hh / 2, Math.sin(d) * 120], s: [hh * 2.8, hh, hh * 2.8], c: E.hex(i % 2 ? "#4b3f86" : "#5a4a9a"), j: 0.1 }); }
    E.emit(fg, ICO, { p: [-40, 38, 90], s: 14, c: E.hex("#ffe6a8"), j: 0 });
  };

  // ------------------------------------------------------------------ game logic
  Wand.prototype.say = function (w, text, col, t) { w.msg = text; w.msgCol = col || "#fff"; w.msgT = t || 1.4; };
  Wand.prototype.spark = function (x, y, z, col, n, sp, life) {
    for (var i = 0; i < n; i++) { var a = Math.random() * TAU, e = Math.random() * 2 - 1, v = (0.4 + Math.random()) * (sp || 3); this.fx.push({ x: x, y: y, z: z, vx: Math.cos(a) * v * (1 - Math.abs(e) * 0.4), vy: e * v + 1, vz: Math.sin(a) * v * (1 - Math.abs(e) * 0.4), life: (life || 0.7) * (0.6 + Math.random() * 0.6), t: 0, col: col, sz: 0.1 + Math.random() * 0.12 }); }
  };
  Wand.prototype.canAct = function (w) { return this.state === "fight" && !w.dead; };
  Wand.prototype.cast = function (w, kind) {
    var G = this.G, sp = SPELLS[kind], o = this.W[1 - w.i];
    if (w.mana < sp.cost) { this.say(w, "Not enough mana", "#ff9a8a"); G.sfx("fault", 0.4); return false; }
    w.mana -= sp.cost; w.cd = 0.55; w.cast = 0.5;
    if (kind === "shield") { w.shield = sp.time; this.say(w, "Shield!", sp.col); G.sfx("shield", 0.7); this.spark(w.x, 1.4, w.z, sp.col, 16, 2.4); }
    else if (kind === "heal") { w.hp = Math.min(100, w.hp + sp.heal); this.say(w, "+" + sp.heal + " health", sp.col); G.sfx("heal", 0.7); this.spark(w.x, 0.5, w.z, sp.col, 26, 1.8, 1.1); if (w.human && w.ctrl.kind === "pad") G.vib(w.ctrl.i, 40); }
    else {
      this.proj.push({ kind: kind, from: w.i, to: o.i, t: 0, dur: sp.dur, sx: w.x, sz: w.z, tx: o.x, tz: o.z, dmg: sp.dmg, done: false, seed: Math.random() * 100 });
      this.say(w, sp.name + "!", sp.col); G.sfx(kind === "fire" ? "fire" : "zap", 0.7);
      this.spark(w.x, 1.6, w.z + (w.i ? -1 : 1) * 0.8, sp.col, 10, 2.2);
      if (w.human && w.ctrl.kind === "pad") G.vib(w.ctrl.i, 50);
    }
    return true;
  };
  Wand.prototype.damage = function (w, dmg, col) {
    var G = this.G;
    w.hp = Math.max(0, w.hp - dmg); w.flash = 0.3; w.hitT = 0.45;
    this.sd[w.i] = 0.45; G.sfx("hit", 0.8); this.spark(w.x, 1.4, w.z, col, 24, 3.4);
    if (w.human && w.ctrl.kind === "pad") G.vib(w.ctrl.i, 180);
    this.say(w, "-" + dmg, "#ff6a5a", 1.0);
    if (w.hp <= 0 && !w.dead) this.ko(w);
  };
  Wand.prototype.ko = function (loser) {
    var winner = this.W[1 - loser.i]; loser.dead = true; winner.wins++; this.state = "ko"; this.stT = 3.2; this.koWinner = winner;
    this.G.sfx(winner.human ? "win" : "point", 0.8); this.spark(loser.x, 1.2, loser.z, "#ffd24a", 50, 4, 1.4);
    this.proj.length = 0;
  };
  Wand.prototype.resetRound = function () {
    var self = this;
    this.W.forEach(function (w) { w.hp = 100; w.mana = 100; w.shield = 0; w.dead = false; w.x = w.tx = 0; w.cast = 0; w.cd = 0.4; w.tracing = false; w.pts = []; w.dodgeCd = 0; w.dodgeT = 0; w.ai.timer = 2.2; w.ai.wind = 0; w.msgT = 0; });
    this.proj.length = 0; this.round++; this.state = "intro"; this.stT = 2.4;
  };
  Wand.prototype.dodge = function (w, dir) {
    if (w.dodgeCd > 0 || w.dodgeT > 0 || !this.canAct(w)) return;
    w.dodgeT = 0.8; w.dodgeCd = 1.6; w.tx = dir * 2.6; this.G.sfx("shift", 0.5);
  };

  Wand.prototype.readHuman = function (w, dt) {
    var c = w.ctrl, K = Input.keys, H = Input.keyHits;
    if (this.canAct(w) && c.touch) {
      // on-screen buttons: one tap casts a spell, no drawing needed
      var rq = c.spellReq; c.spellReq = null;
      if (rq && w.cd <= 0) this.cast(w, rq);
      var dq = c.dodgeReq; c.dodgeReq = 0; if (dq) this.dodge(w, dq);
      w.tracing = false; w.cur = [0, 0];
    } else if (this.canAct(w)) {
      if (c.aDown && w.cd <= 0 && !w.tracing) { w.tracing = true; w.pts = [[0, 0]]; w.ref = [c.yaw, c.pitch]; w.last = [0, 0]; w.tr0 = this.t; }
      if (w.tracing) {
        var x = c.yaw - w.ref[0], y = c.pitch - w.ref[1];
        if (Math.hypot(x - w.last[0], y - w.last[1]) > 0.35) { w.pts.push([x, y]); w.last = [x, y]; }
        w.cur = [x, y];
        if (c.aUp || !c.a || this.t - w.tr0 > 4.5) { w.tracing = false; this.finishTrace(w); }
      } else w.cur = [lerp(w.cur[0], 0, Math.min(1, dt * 6)), lerp(w.cur[1], 0, Math.min(1, dt * 6))];
      var dd = c.dDown || (c.kind !== "pad" && w.i === 0 && H.KeyF);
      if (dd) this.dodge(w, (c.yaw - w.ref[0]) < 0 ? -1 : 1);
    } else { w.tracing = false; }
  };
  Wand.prototype.finishTrace = function (w) {
    var r = recognize(w.pts);
    w.pts = w.pts.slice(); w.shown = { pts: w.pts, t: 0.9 };
    if (!r) { this.say(w, "Too short", "#ff9a8a"); return; }
    if (r.tooSmall) { this.say(w, "Draw bigger shapes", "#ff9a8a"); return; }
    if (r.fail) { this.say(w, "Spell fizzled", "#ff9a8a"); this.G.sfx("fault", 0.4); w.cd = 0.4; return; }
    this.cast(w, r.name);
  };

  Wand.prototype.aiThink = function (w, dt) {
    var o = this.W[0], G = this.G, p = [0.3, 0.55, 0.85][G.diff], base = [3.4, 2.4, 1.6][G.diff], ai = w.ai;
    if (this.canAct(w)) {
      // defend
      for (var i = 0; i < this.proj.length; i++) {
        var q = this.proj[i];
        if (q.to !== w.i || q.aiSeen) continue;
        var rem = q.dur - q.t, reactAt = q.kind === "fire" ? 0.9 : 0.34;
        if (rem < reactAt) {
          q.aiSeen = true;
          if (Math.random() < p) {
            if (q.kind === "fire" && w.dodgeCd <= 0 && Math.random() < 0.5) this.dodge(w, Math.random() < 0.5 ? -1 : 1);
            else if (!w.shield && w.mana >= SPELLS.shield.cost) this.cast(w, "shield");
          }
        }
      }
      // attack
      if (ai.wind > 0) { ai.wind -= dt; w.cast = 0.5; if (ai.wind <= 0 && ai.spell) { this.cast(w, ai.spell); ai.spell = null; } }
      else {
        ai.timer -= dt;
        if (ai.timer <= 0 && w.cd <= 0) {
          var s = null;
          if (w.hp < 45 && w.mana >= SPELLS.heal.cost && Math.random() < 0.6) s = "heal";
          else if (w.mana >= SPELLS.fire.cost && Math.random() < 0.55) s = "fire";
          else if (w.mana >= SPELLS.bolt.cost) s = "bolt";
          if (s) { ai.spell = s; ai.wind = s === "heal" ? 0.3 : 0.6; w.cast = 0.6; }
          ai.timer = base * (0.7 + Math.random() * 0.7);
        }
      }
    }
  };

  Wand.prototype.update = function (dt) {
    var G = this.G; Input.raceKeys = performance.now();
    this.t += dt; var self = this;
    if (this.state === "intro") { this.stT -= dt; if (this.stT <= 0) { this.state = "fight"; G.sfx("go", 0.6); } }
    else if (this.state === "ko") {
      this.stT -= dt;
      if (this.stT <= 0) {
        var win = this.W.find(function (w) { return w.wins >= ROUNDS; });
        if (win) { if (!this.over) { this.over = true; G.finish(this.resultObj(win)); } } else this.resetRound();
      }
    }
    this.W.forEach(function (w) {
      w.mana = Math.min(100, w.mana + 9 * dt);
      if (w.cd > 0) w.cd -= dt; if (w.cast > 0) w.cast -= dt; if (w.flash > 0) w.flash -= dt; if (w.hitT > 0) w.hitT -= dt;
      if (w.shield > 0) w.shield -= dt; if (w.dodgeCd > 0) w.dodgeCd -= dt;
      if (w.msgT > 0) w.msgT -= dt;
      if (w.dodgeT > 0) { w.dodgeT -= dt; if (w.dodgeT <= 0.35) w.tx = 0; }
      w.x += (w.tx - w.x) * Math.min(1, dt * 10);
      if (w.shown) { w.shown.t -= dt; if (w.shown.t <= 0) w.shown = null; }
      if (w.human) self.readHuman(w, dt); else self.aiThink(w, dt);
    });
    // projectiles
    for (var i = this.proj.length - 1; i >= 0; i--) {
      var q = this.proj[i]; q.t += dt;
      var u = Math.min(1, q.t / q.dur), a = this.W[q.from], b = this.W[q.to];
      var px = lerp(q.sx, q.tx, u), pz = lerp(q.sz, q.tz, u), py = 1.5 + (q.kind === "fire" ? Math.sin(u * Math.PI) * 0.9 : 0) - u * 0.1;
      q.pos = [px, py, pz];
      if (q.kind === "fire" && Math.random() < 0.9) this.spark(px, py, pz, Math.random() < 0.5 ? "#ffb23a" : "#ff6a2a", 1, 0.6, 0.45);
      if (u >= 1 && !q.done) {
        q.done = true;
        if (b.dead) { this.proj.splice(i, 1); continue; }
        if (b.shield > 0) { b.shield = 0; this.say(b, "Blocked!", "#6fb8ff"); G.sfx("shield", 0.8); this.spark(b.x, 1.4, b.z, "#6fb8ff", 22, 3); if (b.human && b.ctrl.kind === "pad") G.vib(b.ctrl.i, 90); }
        else if (Math.abs(b.x - q.tx) > 1.05) { this.say(b, "Dodged!", "#ffe27a"); G.sfx("swish", 0.5); }
        else this.damage(b, q.dmg, SPELLS[q.kind].col);
        this.proj.splice(i, 1);
      }
    }
    for (var k = this.fx.length - 1; k >= 0; k--) { var f = this.fx[k]; f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vy -= 5 * dt; if (f.y < 0.05) { f.y = 0.05; f.vy *= -0.3; } if (f.t > f.life) this.fx.splice(k, 1); }
    if (this.fx.length > 220) this.fx.splice(0, this.fx.length - 220);
    this.sd[0] = Math.max(0, this.sd[0] - dt); this.sd[1] = Math.max(0, this.sd[1] - dt);
  };

  Wand.prototype.resultObj = function (win) {
    var G = this.G, a = this.W[0], b = this.W[1];
    if (G.mode === 1) return { title: win === a ? "You win the duel!" : "Defeated", lines: ["Rounds " + a.wins + " to " + b.wins, win === a ? "Try the hard difficulty next." : "Shield early against fireballs and dodge with D."], win: win === a };
    return { title: win.name + " wins!", lines: ["Rounds " + a.wins + " to " + b.wins], win: true };
  };

  // ------------------------------------------------------------------ rendering
  Wand.prototype.camFor = function (w) {
    var sh = this.sd[w.i] > 0 ? this.sd[w.i] : 0, sw = Math.sin(this.t * 1.3 + w.i) * 0.004;
    return { x: w.x, y: 1.65 + (sh ? Math.sin(sh * 60) * 0.03 * sh * 2 : 0), z: w.z, yaw: w.yaw + sw + (sh ? Math.sin(sh * 50) * 0.02 : 0), pitch: -0.07, roll: 0, fov: 64 };
  };
  Wand.prototype.dyn = function (out, view) {
    var self = this;
    this.W.forEach(function (w) {
      if (w.i === view) return;
      var lift = w.cast > 0 ? 1 : 0, M = E.rot(w.yaw, 0, 0), col = w.flash > 0 ? ["#ffffff", "#ffffff"] : w.col;
      E.emitGroup(out, wizParts(w.flash > 0 ? "#ffffff" : w.col[0], w.col[1]), M, [w.x, 0, w.z], { seed: w.i * 5 });
      // wand arm raise
      var tipy = lift ? 2.35 : 1.5, tip = [w.x + (w.i ? 0.5 : -0.5), tipy, w.z + (w.i ? -0.7 : 0.7)];
      seg(out, [w.x + (w.i ? 0.55 : -0.55), 1.2, w.z], tip, 0.08, "#6b4a2e");
      E.emit(out, ICO, { p: tip, s: lift ? 0.32 : 0.14, c: E.hex(lift ? "#ffe27a" : "#fff3b0"), j: 0 });
      if (w.shield > 0) E.emit(out, ICO, { p: [w.x, 1.3, w.z], s: 3.0, c: E.hex("#6fb8ff"), a: 0.28, ds: true, j: 0 });
    });
    // projectiles
    this.proj.forEach(function (q) {
      if (!q.pos) return;
      if (q.kind === "fire") {
        E.emit(out, ICO, { p: q.pos, s: 0.75, c: E.hex("#ff7a2a"), j: 0, ol: true });
        E.emit(out, ICO, { p: q.pos, s: 0.45, c: E.hex("#ffe27a"), j: 0 });
      } else {
        var a = self.W[q.from], s0 = [a.x, 1.6, a.z + (a.i ? -0.7 : 0.7)], e = q.pos, prev = s0, n = 7;
        for (var i = 1; i <= n; i++) {
          var u = i / n, p = [lerp(s0[0], e[0], u), lerp(s0[1], e[1], u), lerp(s0[2], e[2], u)];
          if (i < n) { p[0] += (Math.random() - 0.5) * 0.7; p[1] += (Math.random() - 0.5) * 0.7; }
          seg(out, prev, p, 0.16, "#e8fdff"); seg(out, prev, p, 0.34, "#5ad8ff", { a: 0.35, ds: true });
          prev = p;
        }
      }
    });
    this.fx.forEach(function (f) { var k = 1 - f.t / f.life; E.emit(out, ICO, { p: [f.x, f.y, f.z], s: f.sz * (0.4 + k), c: E.hex(f.col), a: Math.max(0.15, k) * 0.95, ds: true, j: 0 }); });
  };
  Wand.prototype.viewmodel = function (out, w, cam) {
    var B = camBasis(cam), ox = w.cur[0] * 0.014, oy = w.cur[1] * 0.014, bob = Math.sin(this.t * 1.7 + w.i) * 0.008, cast = w.cast > 0 ? 0.06 : 0;
    var hand = [0.3 + ox * 0.35, -0.36 + oy * 0.35 + bob, 0.55], tip = [0.2 + ox, -0.12 + oy + bob + cast, 0.95];
    var back = [hand[0] + (hand[0] - tip[0]) * 0.12, hand[1] + (hand[1] - tip[1]) * 0.12, hand[2] - 0.06];
    ctube(out, B, back, tip, 0.035, "#6b4a2e");
    E.emit(out, ICO, { p: B.W(tip[0], tip[1], tip[2]), s: w.tracing ? 0.1 : 0.06, c: E.hex("#ffe27a"), j: 0 });
    E.emit(out, ICO, { p: B.W(hand[0], hand[1], hand[2]), s: 0.14, c: E.hex("#e8b98d"), j: 0.05 });
    ctube(out, B, [hand[0] + 0.02, hand[1] - 0.02, hand[2] - 0.05], [0.55, -0.75, 0.0], 0.11, w.col[0]);
    E.emit(out, BOX, { p: B.W(0.52, -0.62, 0.12), m: B.M, s: [0.2, 0.12, 0.16], c: E.hex(w.col[1]), j: 0 });
  };
  Wand.prototype.render = function (ctx, W, H) {
    var G = this.G, vps = G.layout(W, H), self = this;
    Input.raceKeys = performance.now();
    var lists = [];
    this.W.forEach(function (w, i) {
      if (!w.human) return;
      var cam = self.camFor(w), dyn = [], vm = [];
      self.dyn(dyn, i); self.viewmodel(vm, w, cam);
      var idx = self.nh === 1 ? 0 : i;
      E.drawView(ctx, vps[idx], cam, self.sky, [self.statBG], [self.statFG, dyn], i, [vm]);
      self.hud(ctx, vps[idx], w, cam);
    });
  };

  var ICONS = {
    shield: function (c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); },
    fire: function (c, x, y, r) { c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r * 0.95, y + r * 0.8); c.lineTo(x - r * 0.95, y + r * 0.8); c.closePath(); c.stroke(); },
    bolt: function (c, x, y, r) { c.beginPath(); c.moveTo(x - r, y - r); c.lineTo(x + r, y - r); c.lineTo(x - r, y + r); c.lineTo(x + r, y + r); c.stroke(); },
    heal: function (c, x, y, r) { c.beginPath(); c.moveTo(x - r, y - r); c.lineTo(x, y + r); c.lineTo(x + r, y - r); c.stroke(); }
  };
  Wand.prototype.bar = function (ctx, x, y, w, h, v, col, back) { ctx.fillStyle = back || "rgba(10,20,30,.7)"; ctx.fillRect(x, y, w, h); ctx.fillStyle = col; ctx.fillRect(x, y, w * clamp(v, 0, 1), h); };
  Wand.prototype.hud = function (ctx, vp, w, cam) {
    var s = Math.max(11, Math.min(vp.w / 38, vp.h / 20)), cx = vp.x + vp.w / 2, cy = vp.y + vp.h / 2, o = this.W[1 - w.i], F = "system-ui,sans-serif";
    ctx.save(); ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip(); ctx.textBaseline = "middle";
    // your bars
    var bw = Math.min(vp.w * 0.32, s * 15);
    ctx.fillStyle = "rgba(10,20,30,.72)"; ctx.fillRect(vp.x + s * 0.6, vp.y + s * 0.6, bw + s * 1.4, s * 4.2);
    this.bar(ctx, vp.x + s * 1.3, vp.y + s * 1.2, bw, s * 1.2, w.hp / 100, "#e8453c"); this.bar(ctx, vp.x + s * 1.3, vp.y + s * 2.9, bw, s * 0.8, w.mana / 100, "#4aa3ff");
    ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = "700 " + s * 0.85 + "px " + F; ctx.fillText((this.nh === 2 ? w.name + "  " : "") + Math.ceil(w.hp) + " HP", vp.x + s * 1.4, vp.y + s * 4.2);
    // rival bars
    var rx = vp.x + vp.w - bw - s * 2;
    ctx.fillStyle = "rgba(10,20,30,.72)"; ctx.fillRect(rx - s * 0.7, vp.y + s * 0.6, bw + s * 1.4, s * 3.2);
    this.bar(ctx, rx, vp.y + s * 1.2, bw, s * 1.2, o.hp / 100, "#e8453c");
    ctx.textAlign = "right"; ctx.fillStyle = "#fff"; ctx.fillText(o.name + "  " + Math.ceil(o.hp) + " HP", rx + bw, vp.y + s * 3.2);
    // round pips
    ctx.textAlign = "center"; ctx.font = "700 " + s * 0.95 + "px " + F; ctx.fillStyle = "#ffd24a";
    ctx.fillText("Round " + this.round, cx, vp.y + s * 1.3);
    for (var i = 0; i < ROUNDS; i++) { ctx.fillStyle = i < w.wins ? "#7be89a" : "rgba(255,255,255,.25)"; ctx.beginPath(); ctx.arc(cx - s * 1.2 + i * s * 0.9, vp.y + s * 2.4, s * 0.3, 0, TAU); ctx.fill(); ctx.fillStyle = i < o.wins ? "#ff7a6a" : "rgba(255,255,255,.25)"; ctx.beginPath(); ctx.arc(cx - s * 1.2 + i * s * 0.9, vp.y + s * 3.4, s * 0.3, 0, TAU); ctx.fill(); }
    // spell guide
    var gw = s * 5.2, gx = cx - gw * 2, gy = vp.y + vp.h - s * 4.2, tch = w.ctrl && w.ctrl.touch;
    if (!tch) ORDER.forEach(function (k, n) {
      var sp = SPELLS[k], x = gx + n * gw, ok = w.mana >= sp.cost;
      ctx.globalAlpha = ok ? 1 : 0.4; ctx.fillStyle = "rgba(10,20,30,.72)"; ctx.fillRect(x + 2, gy, gw - 4, s * 3.7);
      ctx.strokeStyle = sp.col; ctx.lineWidth = 2.2; ctx.lineJoin = "round"; ICONS[k](ctx, x + gw / 2, gy + s * 1.3, s * 0.8);
      ctx.fillStyle = "#fff"; ctx.font = "600 " + s * 0.72 + "px " + F; ctx.textAlign = "center"; ctx.fillText(sp.name, x + gw / 2, gy + s * 2.6); ctx.fillStyle = "#9cd0ff"; ctx.fillText(sp.cost, x + gw / 2, gy + s * 3.3); ctx.globalAlpha = 1;
    });
    // shield overlay
    if (w.shield > 0) {
      var g = ctx.createRadialGradient(cx, cy, vp.h * 0.25, cx, cy, vp.h * 0.8); g.addColorStop(0, "rgba(111,184,255,0)"); g.addColorStop(1, "rgba(111,184,255," + (0.3 + 0.1 * Math.sin(this.t * 6)) + ")"); ctx.fillStyle = g; ctx.fillRect(vp.x, vp.y, vp.w, vp.h);
      ctx.fillStyle = "#bfe0ff"; ctx.font = "700 " + s * 0.95 + "px " + F; ctx.textAlign = "center"; ctx.fillText("SHIELD " + w.shield.toFixed(1) + "s", cx, vp.y + vp.h - s * 5.1);
    }
    if (w.hitT > 0) { ctx.fillStyle = "rgba(255,40,40," + w.hitT * 0.6 + ")"; ctx.fillRect(vp.x, vp.y, vp.w, vp.h); }
    // trace
    var k = vp.h / 62, pts = w.tracing ? w.pts : (w.shown ? w.shown.pts : null);
    if (pts && pts.length > 1) {
      var al = w.tracing ? 1 : clamp(w.shown.t / 0.9, 0, 1);
      ctx.save(); ctx.globalAlpha = al; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.shadowBlur = 16; ctx.shadowColor = "#7fe8ff"; ctx.strokeStyle = "#bff6ff"; ctx.lineWidth = Math.max(3, s * 0.45);
      ctx.beginPath(); pts.forEach(function (p, n) { var X = cx + p[0] * k, Y = cy - p[1] * k; n ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke();
      var lp = pts[pts.length - 1]; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(cx + lp[0] * k, cy - lp[1] * k, s * 0.5, 0, TAU); ctx.fill(); ctx.restore();
    }
    // prompts
    ctx.textAlign = "center";
    if (this.state === "fight" && w.cd <= 0 && !w.tracing && !w.dead) { ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.font = "600 " + s * 0.95 + "px " + F; ctx.fillText(w.ctrl && w.ctrl.touch ? "Tap a spell. Dodge left or right." : "Hold A and draw a shape. D to dodge.", cx, vp.y + vp.h - s * 5.6 - (w.shield > 0 ? s * 1.2 : 0)); }
    if (w.msgT > 0) { ctx.globalAlpha = Math.min(1, w.msgT * 2); ctx.font = "800 " + s * 2.4 + "px " + F; ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.fillText(w.msg, cx + 2, vp.y + vp.h * 0.7 + 2); ctx.fillStyle = w.msgCol; ctx.fillText(w.msg, cx, vp.y + vp.h * 0.7); ctx.globalAlpha = 1; }
    if (o.msgT > 0 && (o.msg === "Blocked!" || o.msg === "Dodged!" || o.msg[0] === "-" || o.msg === "Shield!" || o.msg.indexOf("health") > 0)) { ctx.globalAlpha = Math.min(1, o.msgT * 2); ctx.font = "800 " + s * 1.8 + "px " + F; ctx.fillStyle = o.msgCol; ctx.fillText(o.msg, cx, vp.y + vp.h * 0.32); ctx.globalAlpha = 1; }
    if (this.state === "intro") { ctx.font = "900 " + s * 4 + "px " + F; ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.lineWidth = 6; var tx = this.stT > 1 ? "Round " + this.round : "FIGHT!"; ctx.strokeText(tx, cx, vp.y + vp.h * 0.36); ctx.fillText(tx, cx, vp.y + vp.h * 0.36); }
    if (this.state === "ko") { var won = this.koWinner === w; ctx.fillStyle = "rgba(10,20,30,.7)"; ctx.fillRect(vp.x, vp.y + vp.h * 0.3, vp.w, s * 5); ctx.fillStyle = won ? "#7be89a" : "#ff8a7a"; ctx.font = "900 " + s * 3 + "px " + F; ctx.fillText(won ? "Round won!" : "Round lost", cx, vp.y + vp.h * 0.3 + s * 2.5); }
    ctx.restore();
  };

  L.Wand = Wand;
})();
