"use strict";
/* Western Duel. Holster your gun (phone pointing down), wait for the bell, then flick up, aim and press A.
   1 player: one outlaw. Co-op (2 players): two outlaws at once, both of you must win the round.
   Best of 5 rounds. Jumping the gun loses the round. */
(function () {
  var L = window.LPS, E = L.E, Input = L.Input, clamp = E.clamp, lerp = E.lerp, part = E.part, mul3 = E.mul3;
  var BOX = E.mesh.box(), ICO = E.mesh.ico(), CYL = E.mesh.cyl(8, 1), CONE = E.mesh.cyl(8, 0), DISK = E.mesh.disk(24);
  var TAU = Math.PI * 2, HALF = 5.5, WINS = 3;
  var NAMES = ["Dusty Pete", "Slim Jack", "Black Bart", "Calamity Kate", "Rattlesnake Rue", "Dead-Eye Dan", "Lady Rose", "Mad Mac", "Big Tom", "Old Scratch"];
  var OUT_COL = [["#8a4b2a", "#4a6a8a", "#5a3a22"], ["#2f6b5a", "#a33a3a", "#2a2a2a"], ["#6a3a7a", "#d6a64a", "#3a2a1a"], ["#7a2a2a", "#3a3a3a", "#1c1c1c"]];

  // ---------------------------------------------------------------- helpers
  function camBasis(cam) {
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var F = [sy * cp, sp, cy * cp], R = [cy, 0, -sy], U = [-sy * sp, cp, -cy * sp];
    return { M: [R[0], U[0], F[0], R[1], U[1], F[1], R[2], U[2], F[2]], W: function (a, u, f) { return [cam.x + R[0] * a + U[0] * u + F[0] * f, cam.y + R[1] * a + U[1] * u + F[1] * f, cam.z + R[2] * a + U[2] * u + F[2] * f]; } };
  }
  function ctube(out, B, p, q, th, col) {
    var da = q[0] - p[0], du = q[1] - p[1], df = q[2] - p[2], len = Math.hypot(da, du, df);
    if (len < 1e-5) return;
    E.emit(out, BOX, { p: B.W((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), m: mul3(B.M, E.rot(Math.atan2(da, df), Math.asin(du / len), 0)), s: [th, th, len], c: E.hex(col), j: 0.05 });
  }
  function cowboy(out, o) {
    var wh = o.flash > 0, c = function (k) { return wh ? "#ffffff" : k; };
    var parts = [
      part(BOX, [0.12, 0.42, 0], [0.17, 0.84, 0.2], c("#3a4a6b")), part(BOX, [-0.12, 0.42, 0], [0.17, 0.84, 0.2], c("#3a4a6b")),
      part(BOX, [0, 1.12, 0], [0.5, 0.6, 0.28], c(o.col[1])), part(CONE, [0, 1.18, 0], [1.05, 0.85, 0.8], c(o.col[0])),
      part(ICO, [0, 1.7, 0], 0.34, c("#e0a97c")), part(BOX, [0, 1.6, 0.12], [0.3, 0.12, 0.2], c("#b3322a")),
      part(CYL, [0, 1.84, 0], [0.8, 0.05, 0.8], c(o.col[2])), part(CYL, [0, 1.95, 0], [0.4, 0.24, 0.4], c(o.col[2])),
      part(BOX, [-0.34, 1.0, 0], [0.11, 0.5, 0.12], c("#e0a97c"))
    ];
    var ap = lerp(-1.5, 0.02, clamp(o.pose, 0, 1)), AM = E.rot(0, ap, 0), sh = [0.3, 1.3, 0];
    var a1 = E.apply(AM, 0, 0, 0.3), g1 = E.apply(AM, 0, 0.02, 0.72), m1 = E.apply(AM, 0, 0.02, 0.95);
    parts.push(part(BOX, [sh[0] + a1[0], sh[1] + a1[1], sh[2] + a1[2]], [0.11, 0.11, 0.6], c("#e0a97c"), AM));
    parts.push(part(BOX, [sh[0] + g1[0], sh[1] + g1[1], sh[2] + g1[2]], [0.08, 0.1, 0.3], c("#2b2b30"), AM));
    if (o.muzzle > 0) parts.push(part(ICO, [sh[0] + m1[0], sh[1] + m1[1], sh[2] + m1[2]], 0.42, "#ffe27a", null, { j: 0 }));
    E.emitGroup(out, parts, E.rot(o.yaw, (o.fall || 0) * 1.45, 0), [o.x, o.fall ? 0.1 : 0, o.z], { seed: o.seed || 0 });
  }

  // ---------------------------------------------------------------- game
  function Duel(G) {
    this.G = G; this.t = 0; this.nl = G.mode; this.sky = { top: "#5b3f8f", haze: "#ffb468", ground: "#cf9f62" };
    this.round = 1; this.wins = 0; this.owins = 0; this.state = "intro"; this.stT = 2.6; this.over = false; this.best = 9; this.fx = []; this.slow = 0; this.flashT = 0; this.endT = 0;
    this.statBG = []; this.statFG = []; this.build(); this.lanes = [];
    for (var i = 0; i < this.nl; i++) this.lanes.push({ i: i, x: this.nl === 1 ? 0 : (i ? 2.4 : -2.4), ctrl: G.players[i].ctrl, hold: 0, ok: false });
    this.setupRound();
  }
  Duel.prototype.readyText = function () {
    return [this.nl === 1 ? "Western duel, best of 5 rounds. Beat the outlaw to the draw." : "Co-op: each of you faces an outlaw at the same time. Both must win the round.",
      "1. Holster: point the phone DOWN at the floor until the gun is lowered.",
      "2. Wait. Do not raise the phone or press A before the BELL rings (fake sounds happen).",
      "3. At the bell: flick the phone up, aim at the outlaw and press A (head shots need a steady hand).",
      "Mouse or keyboard: H holsters / draws, aim with the mouse or arrow keys, click or Space to fire. Touch: HOLSTER / DRAW and FIRE buttons, drag to aim."];
  };
  Duel.prototype.setupRound = function () {
    var self = this, hard = this.G.diff, r = this.round;
    this.lanes.forEach(function (l, i) {
      var k = (r - 1) * self.nl + i;
      l.name = r === 5 && self.nl === 1 ? "El Diablo" : NAMES[k % NAMES.length]; l.col = r === 5 ? OUT_COL[3] : OUT_COL[k % 3];
      l.res = null; l.why = ""; l.cd = 0; l.hold = 0; l.ok = false; l.oState = "idle"; l.oDraw = 0; l.oFall = 0; l.oFlash = 0; l.oNext = 0; l.flash = 0; l.kick = 0; l.hFall = 0; l.hurt = 0; l.react = 9; l.myT = 0; l.head = false; l.miss = 0; l.aim = [0, 0]; l.low = 1;
      var base = [0.98, 0.78, 0.6][hard] - 0.035 * (r - 1) - (r === 5 ? 0.05 : 0);
      l.fireAt = Math.max(0.36, base + E.gauss() * [0.13, 0.1, 0.07][hard]); l.hitP = [0.55, 0.7, 0.85][hard] + (r === 5 ? 0.05 : 0);
    });
    this.state = "intro"; this.stT = 2.4; this.endT = 0; this.drawT = 0; this.fakeDone = false;
  };
  Duel.prototype.thr = function (c) { return c.kind === "pad" ? { low: -22, up: -9 } : { low: -9, up: -3.5 }; };

  Duel.prototype.hitTest = function (l) {
    var y = l.aim[0], p = l.aim[1];
    if (Math.abs(y) < 2.3 && p > 0.5 && p < 2.8) return "head";
    if (Math.abs(y) < 4.2 && p > -7.5 && p <= 0.5) return "body";
    return null;
  };
  Duel.prototype.puff = function (x, y, z, n, col) {
    for (var i = 0; i < n; i++) { var a = Math.random() * TAU; this.fx.push({ x: x, y: y, z: z, vx: Math.cos(a) * (0.4 + Math.random()), vy: 0.6 + Math.random() * 1.4, vz: Math.sin(a) * (0.4 + Math.random()), life: 0.6 + Math.random() * 0.5, t: 0, col: col || "#e6c590", sz: 0.18 + Math.random() * 0.2 }); }
  };
  Duel.prototype.allResolved = function () { return this.lanes.every(function (l) { return !!l.res; }); };

  Duel.prototype.update = function (dt) {
    var G = this.G, self = this; Input.raceKeys = performance.now();
    Input.onHolster = function (c) { c.pitch = c.pitch < -8 ? -2.6 : -20; c.yaw = 0; };
    this.t += dt;
    var sdt = this.slow > 0 ? dt * 0.3 : dt; if (this.slow > 0) this.slow -= dt;
    if (this.flashT > 0) this.flashT -= dt;
    // inputs
    this.lanes.forEach(function (l) {
      var c = l.ctrl, th = self.thr(c), fire = c.aDown;
      if (c.kind !== "pad") { if (c.takeSwing()) fire = true; } else c.takeSwing();
      l.fire = fire; l.aim = [c.yaw, c.pitch]; l.th = th;
      l.low = clamp((c.pitch - th.up) / (th.low - th.up), 0, 1);
      if (l.cd > 0) l.cd -= dt; if (l.flash > 0) l.flash -= dt; if (l.kick > 0) l.kick -= dt * 4; if (l.hurt > 0) l.hurt -= dt;
      if (l.oFlash > 0) l.oFlash -= dt;
    });
    if (this.state === "intro") { this.stT -= dt; if (this.stT <= 0) { this.state = "holster"; } }
    else if (this.state === "holster") {
      var all = true;
      this.lanes.forEach(function (l) { if (l.ctrl.pitch < l.th.low) l.hold += dt; else l.hold = 0; l.ok = l.hold > 0.5; if (!l.ok) all = false; });
      if (all) { this.state = "wait"; this.waitT = 2 + Math.random() * 4; this.fakeAt = this.round > 1 && Math.random() < 0.6 ? 0.8 + Math.random() * (this.waitT - 1.4) : -1; this.waited = 0; G.sfx("click", 0.5); }
    } else if (this.state === "wait") {
      this.waited += dt;
      if (this.fakeAt > 0 && !this.fakeDone && this.waited > this.fakeAt) { this.fakeDone = true; G.sfx(Math.random() < 0.5 ? "groan" : "thud", 0.4); }
      this.lanes.forEach(function (l) {
        if (l.res) return;
        if (l.ctrl.pitch > l.th.up || l.fire) { l.res = "lose"; l.why = "Too early!"; l.hurt = 0.5; G.sfx("fault", 0.6); G.vib(l.i, 200); }
      });
      if (this.allResolved()) { this.endT += dt; if (this.endT > 0.8) this.finishRound(); }
      else {
        this.waitT -= dt;
        if (this.waitT <= 0) { this.state = "draw"; this.drawT = 0; this.flashT = 0.35; G.sfx("bell", 0.9); this.lanes.forEach(function (l) { G.vib(l.i, 60); }); }
      }
    } else if (this.state === "draw") {
      this.drawT += dt;
      this.lanes.forEach(function (l) {
        if (l.res) return;
        if (l.fire && l.cd <= 0 && l.low < 0.7) {
          l.cd = 0.35; l.flash = 0.08; l.kick = 1; G.sfx("gun", 0.8); G.vib(l.i, 70);
          var z = self.hitTest(l);
          if (z) {
            l.res = "win"; l.head = z === "head"; l.react = self.drawT; self.best = Math.min(self.best, self.drawT); l.oState = "dead"; self.slow = 1.1; G.sfx("boom", 0.4);
            self.puff(l.x, l.head ? 1.9 : 1.3, HALF, 14, "#d9b07a");
          } else { l.miss = 0.8; self.puff(l.x + l.aim[0] * 0.2, 0.1, HALF + 3, 6); }
        }
        if (l.res) return;
        // outlaw
        if (l.oState === "idle" && self.drawT >= l.fireAt - 0.25) l.oState = "draw";
        if (l.oState === "draw") {
          l.oDraw = clamp((self.drawT - (l.fireAt - 0.25)) / 0.25, 0, 1);
          if (self.drawT >= l.fireAt && self.drawT >= l.oNext) {
            l.oNext = self.drawT + 0.55; l.oFlash = 0.1; G.sfx("gun", 0.7);
            if (Math.random() < l.hitP) { l.res = "lose"; l.why = "Shot!"; l.hurt = 1; l.hFall = 0.001; self.slow = 0.9; G.vib(l.i, 300); G.sfx("hit", 0.6); }
            else { self.puff(l.x + (Math.random() - 0.5) * 1.5, 0.05, -HALF + 1.5, 6); }
          }
        }
      });
      if (this.allResolved()) { this.endT += dt; if (this.endT > 0.9) this.finishRound(); }
    } else if (this.state === "result") {
      this.stT -= dt;
      if (this.stT <= 0) {
        if (this.wins >= WINS || this.owins >= WINS || this.round >= 5) { if (!this.over) { this.over = true; G.finish(this.resultObj()); } }
        else { this.round++; this.setupRound(); }
      }
    }
    // phone hint line follows the round state
    this.lanes.forEach(function (l) {
      if (l.ctrl.kind !== "pad") return;
      var h = this.state === "holster" ? (l.ok ? "Holstered. Wait for your partner..." : "Point the phone DOWN to holster") : this.state === "wait" ? "Steady... wait for the bell" : this.state === "draw" ? (l.res ? "..." : "DRAW! Flick up, aim, FIRE") : this.state === "result" ? (this.roundWon ? "Round won!" : "Round lost") : "Get ready";
      if (h !== l.lastHint) { l.lastHint = h; Input.hint(l.i, h); }
    }, this);
    // animation clocks
    this.lanes.forEach(function (l) {
      if (l.oState === "dead") l.oFall = Math.min(1, l.oFall + sdt / 0.55);
      if (l.hFall > 0) l.hFall = Math.min(1, l.hFall + sdt / 0.8);
      if (l.miss > 0) l.miss -= dt;
    });
    for (var k = this.fx.length - 1; k >= 0; k--) { var f = this.fx[k]; f.t += sdt; f.x += f.vx * sdt; f.y += f.vy * sdt; f.z += f.vz * sdt; f.vy -= 3 * sdt; if (f.y < 0.05) { f.y = 0.05; f.vy = 0; } if (f.t > f.life) this.fx.splice(k, 1); }
  };
  Duel.prototype.finishRound = function () {
    var allWin = this.lanes.every(function (l) { return l.res === "win"; });
    if (allWin) { this.wins++; this.G.sfx("win", 0.8); } else { this.owins++; this.G.sfx("point", 0.7); }
    this.roundWon = allWin; this.state = "result"; this.stT = 3.4; this.slow = 0;
  };
  Duel.prototype.resultObj = function () {
    var G = this.G, win = this.wins > this.owins, b = this.best < 9 ? "Fastest draw: " + this.best.toFixed(2) + " s" : "";
    if (this.nl === 1) return { title: win ? "You win the showdown!" : "Gunned down", lines: ["Rounds " + this.wins + " to " + this.owins, b, win ? "Try a harder difficulty." : "Hold still until the bell, then aim for the middle."], win: win };
    return { title: win ? "Co-op victory!" : "The outlaws win", lines: ["Rounds " + this.wins + " to " + this.owins, b], win: win };
  };

  // ---------------------------------------------------------------- scene
  Duel.prototype.build = function () {
    var bg = this.statBG, fg = this.statFG, i, side;
    E.addGround(bg, -90, -70, 90, 110, 0, 18, 18, "#d9ab6e", "#d2a266");
    E.addRect(bg, -4.5, -70, 4.5, 110, 0.02, "#c9985a"); E.addRect(bg, -2.6, -70, -2.2, 110, 0.03, "#b78649"); E.addRect(bg, 2.2, -70, 2.6, 110, 0.03, "#b78649");
    var pal = ["#a8683a", "#8e5a35", "#b9824a", "#7a4a2c", "#c99a62", "#9b7a52"], rr = 5;
    for (side = -1; side <= 1; side += 2) {
      var z = -14;
      for (i = 0; i < 7; i++) {
        var w = 6 + (i * 5 % 4), h = 4.2 + (i * 3 % 3) * 0.9, d = 7, x = side * (9.2 + d / 2), col = pal[(i * 2 + (side > 0 ? 1 : 0)) % pal.length], zc = z + w / 2;
        E.emit(fg, BOX, { p: [x, h / 2, zc], s: [d, h, w], c: E.hex(col), j: 0.06 });
        var fx = side * 9.1;
        E.emit(fg, BOX, { p: [fx, h + 0.7, zc], s: [0.3, 1.5, w + 0.3], c: E.hex(col), j: 0.06 });                 // false front
        E.emit(fg, BOX, { p: [fx - side * 1.0, 3.1, zc], s: [2.2, 0.18, w], c: E.hex("#6b4326"), j: 0 });          // porch roof
        E.emit(fg, BOX, { p: [fx, h + 0.8, zc], s: [0.15, 0.7, Math.min(4, w - 1)], c: E.hex("#f1e2bd"), j: 0 }); // sign board
        for (var q = 0; q < 2; q++) E.emit(fg, CYL, { p: [fx - side * 2.0, 1.55, zc + (q ? 1 : -1) * (w / 2 - 0.5)], s: [0.22, 3.1, 0.22], c: E.hex("#5a3a22") });
        E.emit(fg, BOX, { p: [fx - side * 0.05, 1.2, zc], s: [0.1, 2.2, 1.1], c: E.hex("#3a2616"), j: 0 });        // door
        E.emit(fg, BOX, { p: [fx - side * 0.05, 1.9, zc + 2.0], s: [0.1, 1.0, 1.0], c: E.hex("#25425a"), j: 0 });
        E.emit(fg, BOX, { p: [fx - side * 0.05, 1.9, zc - 2.0], s: [0.1, 1.0, 1.0], c: E.hex("#25425a"), j: 0 });
        E.emit(fg, BOX, { p: [side * 7.3, 0.4, zc + 1.2], s: [0.6, 0.8, 0.6], c: E.hex("#7b5a36") });               // crate
        if (i % 2 === 0) E.emit(fg, CYL, { p: [side * 7.6, 0.55, zc - 1.4], s: [0.7, 1.1, 0.7], c: E.hex("#8a5a2c") }); // barrel
        z += w + 1.4;
      }
    }
    // church at the end of the street
    E.emit(fg, BOX, { p: [0, 3.5, 34], s: [12, 7, 8], c: E.hex("#e8dcc4"), j: 0.04 });
    E.emit(fg, BOX, { p: [0, 7, 30], s: [4, 14, 4], c: E.hex("#e3d6bb"), j: 0.04 });
    E.emit(fg, CONE, { p: [0, 15.8, 30], s: [5.4, 3.6, 5.4], c: E.hex("#7a3a2a"), j: 0.05 });
    E.emit(fg, BOX, { p: [0, 9.2, 28], s: [0.5, 0.2, 0.2], c: E.hex("#3a2a1a"), j: 0, ds: true });
    E.emit(fg, DISK, { p: [0, 10, 27.9], m: E.rot(0, Math.PI / 2, 0), s: [2.4, 1, 2.4], c: E.hex("#f6f0dc"), j: 0 });
    E.emit(fg, BOX, { p: [0, 10.35, 27.85], s: [0.1, 0.7, 0.05], c: E.hex("#2a2a2a"), j: 0, ds: true });
    E.emit(fg, BOX, { p: [0.28, 10, 27.85], s: [0.55, 0.1, 0.05], c: E.hex("#2a2a2a"), j: 0, ds: true });
    E.emit(fg, BOX, { p: [0, 2, 29.9], s: [2.2, 3.4, 0.2], c: E.hex("#4a2e1c"), j: 0 });
    // mesas and sun
    for (i = 0; i < 9; i++) { var mx = -150 + i * 38, mh = 14 + (i * 7) % 13; E.emit(fg, BOX, { p: [mx, mh / 2, 120 + (i % 3) * 14], s: [24 + (i % 4) * 6, mh, 14], c: E.hex(i % 2 ? "#a4533a" : "#b8643f"), j: 0.08 }); E.emit(fg, BOX, { p: [mx, mh * 0.35, 112 + (i % 3) * 14], s: [26 + (i % 4) * 6, 1.2, 14.5], c: E.hex("#d98a52"), j: 0.05 }); }
    E.emit(fg, ICO, { p: [30, 14, 128], s: 22, c: E.hex("#ffd27a"), j: 0 });
    // cacti, rocks, hitching posts
    var spots = [[-14, -9], [15, -4], [-13, 18], [14, 22], [-22, 4], [24, 10]];
    spots.forEach(function (s, n) { E.emit(fg, CYL, { p: [s[0], 1.2, s[1]], s: [0.55, 2.4, 0.55], c: E.hex("#3f7d4a") }); E.emit(fg, CYL, { p: [s[0] + 0.7, 1.5, s[1]], s: [0.35, 1.0, 0.35], c: E.hex("#3f7d4a") }); E.emit(fg, ICO, { p: [s[0] - 3, 0.4, s[1] + 2], s: 1.3 + (n % 2) * 0.5, c: E.hex("#9a7a58") }); });
    for (i = 0; i < 4; i++) { var hx = (i < 2 ? -1 : 1) * 6.4, hz = (i % 2 ? -3 : 7); E.emit(fg, BOX, { p: [hx, 0.7, hz], s: [0.14, 1.4, 0.14], c: E.hex("#5a3a22") }); E.emit(fg, BOX, { p: [hx, 1.2, hz + 1.1], s: [0.14, 0.14, 2.3], c: E.hex("#5a3a22") }); E.emit(fg, BOX, { p: [hx, 0.7, hz + 2.2], s: [0.14, 1.4, 0.14], c: E.hex("#5a3a22") }); }
  };

  // ---------------------------------------------------------------- rendering
  Duel.prototype.camFor = function (l) {
    var aimY = clamp(l.aim[0], -17, 17) * E.D2R, aimP = clamp(l.aim[1] * E.D2R, -0.12, 0.3), f = l.hFall, bob = Math.sin(this.t * 1.1 + l.i) * 0.004;
    return { x: l.x, y: 1.65 - f * 0.9, z: -HALF, yaw: aimY * 0.95 + bob, pitch: aimP - f * 0.25, roll: f * 0.7, fov: 60 };
  };
  Duel.prototype.dyn = function (out, viewLane) {
    var self = this;
    this.lanes.forEach(function (l) {
      var ease = l.oState === "draw" || l.oState === "dead" ? 1 : 0, pose = l.oState === "idle" ? 0 : l.oState === "draw" ? l.oDraw : 1;
      cowboy(out, { x: l.x, z: HALF, yaw: Math.PI, pose: pose, fall: l.oFall, flash: 0, muzzle: l.oFlash, col: l.col, seed: l.i * 9 });
    });
    // tumbleweed
    var tx = ((this.t * 2.2) % 50) - 25;
    E.emit(out, ICO, { p: [tx, 0.5 + Math.abs(Math.sin(this.t * 3)) * 0.4, 13], m: E.rot(this.t * 3, this.t * 2, 0), s: 0.9, c: E.hex("#a98a52"), j: 0.2 });
    this.fx.forEach(function (f) { var k = 1 - f.t / f.life; E.emit(out, ICO, { p: [f.x, f.y, f.z], s: f.sz * (0.6 + (1 - k)), c: E.hex(f.col), a: Math.max(0.1, k) * 0.8, ds: true, j: 0 }); });
  };
  Duel.prototype.viewmodel = function (out, l, cam) {
    var B = camBasis(cam), low = l.low, kick = Math.max(0, l.kick) * 0.06, bob = Math.sin(this.t * 1.5) * 0.004;
    var hand = [0.2, -0.25 - low * 0.55 + bob - kick * 0.3, 0.55 - kick], tip = [0.12, -0.12 - low * 0.9 + bob + kick, 0.92 - kick];
    ctube(out, B, [hand[0] + 0.01, hand[1] + 0.03, hand[2] - 0.12], tip, 0.045, "#2b2b30");
    E.emit(out, ICO, { p: B.W(hand[0] + 0.01, hand[1] + 0.06, hand[2] - 0.04), s: 0.13, c: E.hex("#5a5a66"), j: 0 });
    ctube(out, B, [hand[0] + 0.02, hand[1] + 0.0, hand[2] - 0.14], [hand[0] + 0.03, hand[1] - 0.13, hand[2] - 0.2], 0.06, "#6b3f20");
    E.emit(out, ICO, { p: B.W(hand[0] + 0.03, hand[1] - 0.06, hand[2] - 0.1), s: 0.17, c: E.hex("#e0a97c"), j: 0.05 });
    ctube(out, B, [hand[0] + 0.05, hand[1] - 0.08, hand[2] - 0.12], [0.62, -0.85 - low * 0.2, 0.05], 0.13, "#b33a2a");
    if (l.flash > 0) E.emit(out, ICO, { p: B.W(tip[0], tip[1], tip[2] + 0.06), s: 0.22, c: E.hex("#ffe27a"), j: 0 });
  };
  Duel.prototype.render = function (ctx, W, H) {
    var G = this.G, vps = G.layout(W, H), self = this; Input.raceKeys = performance.now();
    this.lanes.forEach(function (l, i) {
      var cam = self.camFor(l), dyn = [], vm = [];
      self.dyn(dyn, i); self.viewmodel(vm, l, cam);
      E.drawView(ctx, vps[self.nl === 1 ? 0 : i], cam, self.sky, [self.statBG], [self.statFG, dyn], -1, [vm]);
      self.hud(ctx, vps[self.nl === 1 ? 0 : i], l);
    });
  };
  Duel.prototype.hud = function (ctx, vp, l) {
    var s = Math.max(11, Math.min(vp.w / 38, vp.h / 20)), cx = vp.x + vp.w / 2, cy = vp.y + vp.h / 2, F = "system-ui,sans-serif", self = this, mouse = l.ctrl.kind !== "pad";
    ctx.save(); ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip(); ctx.textBaseline = "middle"; ctx.textAlign = "center";
    function big(t, y, size, col) { ctx.font = "900 " + size + "px " + F; ctx.lineWidth = size * 0.12; ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.strokeText(t, cx, y); ctx.fillStyle = col; ctx.fillText(t, cx, y); }
    // score
    ctx.fillStyle = "rgba(20,10,5,.62)"; ctx.fillRect(cx - s * 7, vp.y + s * 0.5, s * 14, s * 5);
    ctx.fillStyle = "#ffe2a8"; ctx.font = "800 " + s * 0.95 + "px " + F; ctx.fillText("Round " + this.round + " of 5", cx, vp.y + s * 1.3);
    for (var i = 0; i < WINS; i++) {
      ctx.fillStyle = i < this.wins ? "#7be89a" : "rgba(255,255,255,.25)"; ctx.beginPath(); ctx.arc(cx - s * 1.2 - i * s * 0.9, vp.y + s * 2.6, s * 0.3, 0, TAU); ctx.fill();
      ctx.fillStyle = i < this.owins ? "#ff7a6a" : "rgba(255,255,255,.25)"; ctx.beginPath(); ctx.arc(cx + s * 1.2 + i * s * 0.9, vp.y + s * 2.6, s * 0.3, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = "#fff"; ctx.font = "700 " + s * 0.8 + "px " + F; ctx.fillText((this.nl === 1 ? "You" : "Team") + "  vs  " + l.name, cx, vp.y + s * 4.1);
    // crosshair (only when the gun is raised)
    if (l.low < 0.6 && !l.res) {
      ctx.strokeStyle = "rgba(255,255,255," + (0.9 - l.low) + ")"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, s * 0.7, 0, TAU); ctx.moveTo(cx - s * 1.2, cy); ctx.lineTo(cx - s * 0.35, cy); ctx.moveTo(cx + s * 1.2, cy); ctx.lineTo(cx + s * 0.35, cy); ctx.moveTo(cx, cy - s * 1.2); ctx.lineTo(cx, cy - s * 0.35); ctx.moveTo(cx, cy + s * 1.2); ctx.lineTo(cx, cy + s * 0.35); ctx.stroke();
    }
    var ty = vp.y + vp.h * 0.74;
    if (this.state === "intro") big(this.stT > 1 ? "Round " + this.round + ": " + l.name : "Get ready", vp.y + vp.h * 0.36, s * 2.6, "#fff");
    else if (this.state === "holster") {
      big(l.ok ? "Holstered. Waiting..." : "Holster your gun", ty, s * 1.9, l.ok ? "#7be89a" : "#ffe27a");
      ctx.font = "600 " + s * 0.95 + "px " + F; ctx.fillStyle = "#fff"; ctx.fillText(mouse ? "Press H, tap HOLSTER, or move the mouse down" : "Point the phone down at the floor", cx, ty + s * 1.9);
    } else if (this.state === "wait" && !l.res) { big("Steady...", ty, s * 1.9, "#fff"); }
    else if (this.state === "draw" && !l.res) { if (this.drawT < 1.1) big("DRAW!", vp.y + vp.h * 0.3, s * 5, "#ff4a3a"); if (l.miss > 0) big("Miss", ty, s * 1.7, "#ffb08a"); }
    if (l.res && this.state !== "result") {
      if (l.res === "win") { big(l.head ? "HEADSHOT!" : "Got him!", ty - s * 1.5, s * 2.6, "#7be89a"); big(l.react.toFixed(2) + " s", ty + s * 1.2, s * 1.6, "#fff"); }
      else big(l.why, ty, s * 2.6, "#ff6a5a");
    }
    if (this.state === "result") {
      ctx.fillStyle = "rgba(20,10,5,.72)"; ctx.fillRect(vp.x, vp.y + vp.h * 0.3, vp.w, s * 6);
      big(this.roundWon ? "Round won!" : (this.nl === 2 && l.res === "win" ? "Your partner fell" : "Round lost"), vp.y + vp.h * 0.3 + s * 2.2, s * 2.8, this.roundWon ? "#7be89a" : "#ff8a7a");
      ctx.font = "700 " + s * 1 + "px " + F; ctx.fillStyle = "#fff"; ctx.fillText(l.res === "win" ? "Reaction " + l.react.toFixed(2) + " s" : (l.why || ""), cx, vp.y + vp.h * 0.3 + s * 4.7);
    }
    // bell flash and hurt tint
    if (this.flashT > 0) { ctx.fillStyle = "rgba(255,240,200," + this.flashT * 1.6 + ")"; ctx.fillRect(vp.x, vp.y, vp.w, vp.h); }
    if (l.hurt > 0 || l.hFall > 0) { ctx.fillStyle = "rgba(170,10,10," + Math.min(0.55, (l.hurt || 0) * 0.5 + l.hFall * 0.4) + ")"; ctx.fillRect(vp.x, vp.y, vp.w, vp.h); }
    if (this.slow > 0) { ctx.fillStyle = "#000"; ctx.fillRect(vp.x, vp.y, vp.w, vp.h * 0.07); ctx.fillRect(vp.x, vp.y + vp.h * 0.93, vp.w, vp.h * 0.07); }
    ctx.restore();
  };

  L.Duel = Duel;
})();
