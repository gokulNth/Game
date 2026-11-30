"use strict";
/* Tennis and badminton: one engine, two rule sets. Phone swing = racket swing. */
(function () {
  var L = window.LPS, E = L.E, clamp = E.clamp, lerp = E.lerp, rnd = E.rnd, gauss = E.gauss;
  var BOX = E.mesh.box(), ICO = E.mesh.ico(), CYL = E.mesh.cyl(8, 1), CONE = E.mesh.cyl(8, 0.25);
  var part = E.part;

  var CFG = {
    tennis: {
      name: "Tennis", halfL: 11.885, halfW: 4.115, netH: 0.914, svcZ: 6.4, ballR: 0.1, g: 9.81, drag: 0, rest: 0.74, fric: 0.7,
      baseZ: 12.8, minZ: 4.0, eyeH: 1.72, hitH: 1.0, reachX: 1.75, reachF: 2.6, reachB: 0.9, reachY: 2.7, moveSpeed: 6.2,
      scoring: "tennis", win: 2, tossV: 5.3, tossY: 1.05, tossMin: 1.7, tossFail: 0.55
    },
    badminton: {
      name: "Badminton", halfL: 6.7, halfW: 2.59, netH: 1.55, svcZ: 1.98, ballR: 0.12, g: 9.81, drag: 0.2, rest: 0, fric: 1,
      baseZ: 5.4, minZ: 1.6, eyeH: 1.68, hitH: 1.9, reachX: 2.2, reachF: 2.9, reachB: 1.0, reachY: 3.3, moveSpeed: 6.0,
      scoring: "rally", win: 7, tossV: 3.4, tossY: 1.0, tossMin: 0.75, tossFail: 0.4
    }
  };
  var DIFF = [
    { speed: 4.2, err: 1.9, react: [0.16, 0.34], whiff: 0.07, pw: [260, 540], smart: 0.2 },
    { speed: 5.9, err: 0.95, react: [0.08, 0.2], whiff: 0.03, pw: [340, 720], smart: 0.6 },
    { speed: 7.2, err: 0.45, react: [0.04, 0.12], whiff: 0.0, pw: [420, 860], smart: 0.92 }
  ];

  // ---------------------------------------------------------------- models
  function racketParts(kind, col) {
    var parts = [], tn = kind === "tennis";
    var hz = tn ? 0.8 : 0.78, rz = tn ? 0.27 : 0.2, ry = tn ? 0.2 : 0.17, N = 12;
    parts.push(part(BOX, [0, 0, 0.17], [0.05, 0.05, 0.34], "#202225"));
    parts.push(part(BOX, [0, 0, tn ? 0.45 : 0.5], [0.03, 0.03, tn ? 0.22 : 0.34], "#aab0b8"));
    for (var i = 0; i < N; i++) {
      var a = i / N * 6.283185, a2 = (i + 1) / N * 6.283185;
      var y1 = ry * Math.sin(a), z1 = rz * Math.cos(a), y2 = ry * Math.sin(a2), z2 = rz * Math.cos(a2);
      var dy = y2 - y1, dz = z2 - z1, len = Math.sqrt(dy * dy + dz * dz), pitch = Math.atan2(dy, dz);
      parts.push(part(BOX, [0, (y1 + y2) / 2, hz + (z1 + z2) / 2], [0.04, 0.04, len * 1.12], col, E.rot(0, pitch, 0)));
    }
    parts.push(part(BOX, [0, 0, hz], [0.012, ry * 1.8, 0.012], "#f4f4f4", null, { j: 0 }));
    parts.push(part(BOX, [0, 0, hz], [0.012, 0.012, rz * 1.8], "#f4f4f4", null, { j: 0 }));
    return parts;
  }
  var RK = {};
  function rk(kind, color) { var k = kind + color; return RK[k] || (RK[k] = racketParts(kind, color)); }

  // --------------------------------------------------------------- scenery
  function buildTennis(bg, fg) {
    var c = CFG.tennis;
    E.addGround(bg, -90, -90, 90, 90, 0, 10, 10, "#3f9a5c", "#47a663");
    E.addRect(bg, -10.5, -18.5, 10.5, 18.5, 0.01, "#2a7352");
    E.addRect(bg, -5.485, -11.885, 5.485, 11.885, 0.02, "#3a78bd");
    function line(x0, z0, x1, z1) { var w = 0.055; E.addRect(bg, Math.min(x0, x1) - w, Math.min(z0, z1) - w, Math.max(x0, x1) + w, Math.max(z0, z1) + w, 0.03, "#f3f3ee"); }
    line(-5.485, -11.885, 5.485, -11.885); line(-5.485, 11.885, 5.485, 11.885);
    line(-5.485, -11.885, -5.485, 11.885); line(5.485, -11.885, 5.485, 11.885);
    line(-4.115, -11.885, -4.115, 11.885); line(4.115, -11.885, 4.115, 11.885);
    line(-4.115, -6.4, 4.115, -6.4); line(-4.115, 6.4, 4.115, 6.4); line(0, -6.4, 0, 6.4);
    // net
    var n0 = fg.length;
    E.addWall(fg, -5.03, 0, 5.03, 0, 0, 0.92, "#dfe3e8", 0.7);
    for (var i = n0; i < fg.length; i++) fg[i].a = 0.55;
    E.emit(fg, BOX, { p: [0, 0.93, 0], s: [10.06, 0.08, 0.04], c: E.hex("#f4f4f4") });
    [-5.03, 5.03].forEach(function (x) { E.emit(fg, CYL, { p: [x, 0.55, 0], s: [0.12, 1.1, 0.12], c: E.hex("#2b2f36") }); });
    // fences and stands
    E.addWall(fg, -11.5, -19, 11.5, -19, 0, 3.2, "#1f5a46", 4);
    E.addWall(fg, -11.5, 19, 11.5, 19, 0, 3.2, "#1f5a46", 4);
    E.addWall(fg, -11.5, -19, -11.5, 19, 0, 2.6, "#1f5a46", 4);
    E.addWall(fg, 11.5, -19, 11.5, 19, 0, 2.6, "#1f5a46", 4);
    var cols = ["#e85d4a", "#f2b84b", "#4a90d9", "#f4f1e8", "#7bc47f"];
    [-1, 1].forEach(function (s) {
      for (var r = 0; r < 4; r++) {
        for (var k = -4; k <= 4; k++) {
          E.emit(fg, BOX, { p: [k * 2.4, 0.5 + r * 0.7, s * (22 + r * 1.5)], s: [2.2, 1 + r * 1.4, 1.4], c: E.hex(cols[(k + r * 3 + 40) % cols.length]), j: 0.18 });
        }
      }
    });
    E.emit(fg, BOX, { p: [-6.8, 0.9, 0], s: [0.6, 1.8, 0.6], c: E.hex("#c9c9c9") });
    E.emit(fg, BOX, { p: [-6.8, 1.9, 0], s: [0.9, 0.12, 0.9], c: E.hex("#e7e7e7") });
    for (var t = 0; t < 22; t++) {
      var ang = t / 22 * 6.283, rr = 38 + (t % 4) * 6;
      E.tree(fg, Math.cos(ang) * rr * 1.1, Math.sin(ang) * rr * 1.2, 6 + (t % 3) * 1.8, t);
    }
    // light towers
    [[-14, -14], [14, -14], [-14, 14], [14, 14]].forEach(function (p) {
      E.emit(fg, CYL, { p: [p[0], 6, p[1]], s: [0.35, 12, 0.35], c: E.hex("#8b9099") });
      E.emit(fg, BOX, { p: [p[0], 12.3, p[1]], s: [2.4, 0.7, 0.4], c: E.hex("#f2f2d0"), j: 0 });
    });
  }

  function buildBadminton(bg, fg) {
    E.addGround(bg, -9, -12, 9, 12, 0, 6, 8, "#cfa56a", "#c79d62", "z");
    E.addRect(bg, -3.4, -7.1, 3.4, 7.1, 0.01, "#2f8c68");
    function line(x0, z0, x1, z1) { var w = 0.04; E.addRect(bg, Math.min(x0, x1) - w, Math.min(z0, z1) - w, Math.max(x0, x1) + w, Math.max(z0, z1) + w, 0.02, "#f6f6f0"); }
    line(-3.05, -6.7, 3.05, -6.7); line(-3.05, 6.7, 3.05, 6.7);
    line(-3.05, -6.7, -3.05, 6.7); line(3.05, -6.7, 3.05, 6.7);
    line(-2.59, -6.7, -2.59, 6.7); line(2.59, -6.7, 2.59, 6.7);
    line(-3.05, -1.98, 3.05, -1.98); line(-3.05, 1.98, 3.05, 1.98);
    line(0, -6.7, 0, -1.98); line(0, 1.98, 0, 6.7);
    line(-3.05, -5.94, 3.05, -5.94); line(-3.05, 5.94, 3.05, 5.94);
    E.addGround(bg, -9, -12, 9, 12, 8, 6, 8, "#d8dbe6", "#cfd3e0");
    for (var i = -3; i <= 3; i++) for (var k = -2; k <= 2; k++) E.addRect(bg, i * 2.6 - 0.9, k * 4 - 0.35, i * 2.6 + 0.9, k * 4 + 0.35, 7.97, "#fff6c9");
    var n0 = fg.length;
    E.addWall(fg, -3.05, 0, 3.05, 0, 0.75, 0.8, "#e8e8e8", 0.5);
    for (var j = n0; j < fg.length; j++) fg[j].a = 0.6;
    E.emit(fg, BOX, { p: [0, 1.55, 0], s: [6.1, 0.08, 0.04], c: E.hex("#fafafa") });
    [-3.05, 3.05].forEach(function (x) { E.emit(fg, CYL, { p: [x, 0.78, 0], s: [0.1, 1.56, 0.1], c: E.hex("#2b2f36") }); });
    E.addWall(fg, -9, -12, 9, -12, 0, 2.6, "#2b3a63", 4); E.addWall(fg, -9, -12, 9, -12, 2.6, 5.4, "#97a3c2", 4);
    E.addWall(fg, -9, 12, 9, 12, 0, 2.6, "#2b3a63", 4); E.addWall(fg, -9, 12, 9, 12, 2.6, 5.4, "#97a3c2", 4);
    E.addWall(fg, -9, -12, -9, 12, 0, 2.6, "#2b3a63", 4); E.addWall(fg, -9, -12, -9, 12, 2.6, 5.4, "#97a3c2", 4);
    E.addWall(fg, 9, -12, 9, 12, 0, 2.6, "#2b3a63", 4); E.addWall(fg, 9, -12, 9, 12, 2.6, 5.4, "#97a3c2", 4);
    var bc = ["#e85d4a", "#f2b84b", "#4a90d9", "#7bc47f"];
    for (var b = 0; b < 4; b++) {
      E.addQuad(fg, [-7 + b * 4.5, 3.1, -11.9], [-4 + b * 4.5, 3.1, -11.9], [-4 + b * 4.5, 4.4, -11.9], [-7 + b * 4.5, 4.4, -11.9], bc[b], true);
      E.addQuad(fg, [-7 + b * 4.5, 3.1, 11.9], [-4 + b * 4.5, 3.1, 11.9], [-4 + b * 4.5, 4.4, 11.9], [-7 + b * 4.5, 4.4, 11.9], bc[(b + 2) % 4], true);
    }
    for (var s = -1; s <= 1; s += 2) for (var q = 0; q < 3; q++) E.emit(fg, BOX, { p: [s * 8.2, 0.3, -6 + q * 6], s: [1.2, 0.6, 3], c: E.hex("#7a5a3c") });
  }

  // ----------------------------------------------------------------- game
  function Racket(G, kind) {
    this.G = G; this.kind = kind; this.c = CFG[kind];
    this.sky = kind === "tennis" ? { top: "#4d9be0", haze: "#d9edf8", ground: "#3f9a5c" } : { top: "#37405e", haze: "#58648a", ground: "#c79d62" };
    this.statBG = []; this.statFG = [];
    (kind === "tennis" ? buildTennis : buildBadminton)(this.statBG, this.statFG);
    this.now = 0; this.st = "serve"; this.stT = 0;
    this.pts = [0, 0]; this.games = [0, 0]; this.server = 0; this.pointNo = 0; this.faults = 0;
    this.msg = { text: "", sub: "", life: 0 };
    this.trail = [];
    this.over = false;
    var self = this;
    this.players = [0, 1].map(function (i) {
      var human = i === 0 || G.mode === 2;
      return { idx: i, f: i ? -1 : 1, human: human, ctrl: human ? G.players[i].ctrl : null, x: 0, z: -(i ? -1 : 1) * self.c.baseZ, anim: 0, animDir: 1,
        armed: null, armedT: -9, pred: null, predT: 0, react: 0, aiSwung: false, look: 0, lookP: 0, name: G.players[i].name };
    });
    this.ball = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, lastHitter: -1, bounces: 0, isServe: false, held: true, dead: false };
    this.diff = DIFF[G.diff === undefined ? 1 : G.diff];
    this.players[1].aiSpeed = this.diff.speed;
    this.resetPoint(true);
  }
  Racket.prototype.readyText = function () {
    return this.c.scoring === "tennis"
      ? ["Hold the phone like a TV remote, top edge pointing at the screen.", "Press A to toss the ball, then swing the phone to serve and to hit.", "Point the phone left or right to aim. A harder swing hits it deeper."]
      : ["Hold the phone like a TV remote, top edge pointing at the screen.", "Press A to drop the shuttle, then swing to serve. Swing up for a lob, down for a smash.", "Point left or right to aim. A harder swing sends it deeper."];
  };

  Racket.prototype.home = function (p) {
    var c = this.c;
    if (this.st === "serve" || this.st === "toss") {
      var par = (this.pointNo % 2 === 0) ? 1 : -1;
      if (p.idx === this.server) return { x: p.f * par * 1.5, z: -p.f * c.baseZ };
      return { x: -p.f * par * 1.5, z: -p.f * c.baseZ };
    }
    return { x: 0, z: -p.f * (c.scoring === "tennis" ? c.baseZ - 0.6 : c.baseZ - 0.9) };
  };

  Racket.prototype.resetPoint = function (snap) {
    var b = this.ball, p;
    this.st = "serve"; this.stT = 0; this.faults = 0; this.latch = false;
    b.lastHitter = -1; b.bounces = 0; b.isServe = false; b.held = true; b.vx = b.vy = b.vz = 0; b.dead = false;
    this.trail.length = 0;
    for (var i = 0; i < 2; i++) { p = this.players[i]; p.armed = null; p.pred = null; p.aiSwung = false; if (snap) { var h = this.home(p); p.x = h.x; p.z = h.z; } }
    this.placeHeld();
    this.hints();
  };
  Racket.prototype.hints = function () {
    var self = this;
    this.players.forEach(function (p) {
      if (!p.human) return;
      var t = self.st === "serve" || self.st === "toss" ? (p.idx === self.server ? "Press A to toss, then swing" : "Get ready to return") : "Swing the phone to hit";
      if (p.ctrl.kind === "pad") L.Input.hint(p.idx, t);
    });
  };
  Racket.prototype.placeHeld = function () {
    var p = this.players[this.server], b = this.ball, c = this.c;
    b.x = p.x + p.f * 0.35; b.z = p.z + p.f * 0.7; b.y = c.tossY;
  };

  Racket.prototype.inReach = function (p) {
    var b = this.ball, c = this.c, dz = (b.z - p.z) * p.f, dx = b.x - p.x;
    return Math.abs(dx - p.f * 0.4) <= c.reachX && dz >= -c.reachB && dz <= c.reachF && b.y <= c.reachY && b.y >= 0.05;
  };

  Racket.prototype.integrate = function (s, h) {
    var c = this.c;
    s.vy -= c.g * h;
    if (c.drag) { var sp = Math.sqrt(s.vx * s.vx + s.vy * s.vy + s.vz * s.vz); var k = c.drag * sp * h; s.vx -= s.vx * k; s.vy -= s.vy * k; s.vz -= s.vz * k; }
    s.x += s.vx * h; s.y += s.vy * h; s.z += s.vz * h;
  };

  Racket.prototype.predict = function (p) {
    var c = this.c, b = this.ball, s = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, bn: b.bounces }, h = 1 / 60;
    for (var i = 0; i < 260; i++) {
      this.integrate(s, h);
      if (s.y <= c.ballR && s.vy < 0) {
        if (c.scoring !== "tennis") break;
        s.y = c.ballR; s.vy = -s.vy * c.rest; s.vx *= c.fric; s.vz *= c.fric; s.bn++;
      }
      if ((s.z * p.f) < 0 && s.vy < 0 && s.y <= c.hitH + 0.25 && (c.scoring !== "tennis" || s.bn >= 1)) return { x: s.x, z: s.z };
    }
    return { x: s.x, z: s.z };
  };

  // ----------------------------------------------------------------- hitting
  function shuttleLand(c, y0, v0, el) {
    var vh = v0 * Math.cos(el), vy = v0 * Math.sin(el), x = 0, y = y0, h = 1 / 150;
    for (var i = 0; i < 1000; i++) {
      var sp = Math.sqrt(vh * vh + vy * vy);
      vh -= c.drag * sp * vh * h; vy -= (c.g + c.drag * sp * vy) * h; x += vh * h; y += vy * h;
      if (y <= 0) return x;
    }
    return x;
  }
  function shuttleAt(c, y0, v0, el, dn) {
    var vh = v0 * Math.cos(el), vy = v0 * Math.sin(el), x = 0, y = y0, h = 1 / 150;
    for (var i = 0; i < 1000; i++) {
      var sp = Math.sqrt(vh * vh + vy * vy);
      vh -= c.drag * sp * vh * h; vy -= (c.g + c.drag * sp * vy) * h; x += vh * h; y += vy * h;
      if (x >= dn) return y;
      if (y <= 0) return -1;
    }
    return -1;
  }
  function solveShuttle(c, y0, D, el) {
    var lo = 2, hi = 130;
    for (var i = 0; i < 28; i++) { var mid = (lo + hi) / 2; if (shuttleLand(c, y0, mid, el) < D) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  Racket.prototype.doHit = function (p, sw, isServe) {
    var c = this.c, b = this.ball, f = p.f, G = this.G;
    var pw = clamp((sw.power - 180) / 700, 0, 1);
    var dx = b.x - (p.x + f * 0.4), dy = b.y - c.hitH;
    var q = isServe ? 1 - clamp(Math.abs(b.y - (c.tossY + c.tossV * c.tossV / 19.62)) / 0.9, 0, 1) : 1 - clamp(0.5 * Math.abs(dx) / c.reachX + 0.5 * Math.abs(dy) / 1.8, 0, 1);
    q = p.human ? clamp(q, 0.5, 1) : clamp(q, 0.35, 1);
    var nx = clamp(sw.yaw / 22 + clamp(sw.yawVel / 600, -0.3, 0.3), -1, 1);
    var xt = f * nx * (c.halfW - 0.5);
    var sg = (1 - q) * 2.0 + (p.human ? 0 : this.diff.err * 0.45);
    var x0 = b.x, y0 = b.y, z0 = b.z, vx, vy, vz, zt, T, D, depth;
    xt += gauss() * sg;
    if (c.scoring === "tennis") {
      depth = isServe ? lerp(3.6, c.svcZ - 0.45, pw) : lerp(5.0, c.halfL - 0.8, pw);
      depth += gauss() * sg * 0.6;
      zt = f * depth;
      T = isServe ? lerp(1.0, 0.62, pw) : lerp(1.7, 0.82, pw);
      var tries = 0;
      for (;;) {
        vx = (xt - x0) / T; vz = (zt - z0) / T; vy = (c.ballR - y0 + 0.5 * c.g * T * T) / T;
        var tn = (0 - z0) / vz, yn = y0 + vy * tn - 0.5 * c.g * tn * tn;
        if (yn >= c.netH + 0.3 || tries++ > 14) break;
        T += 0.08;
      }
    } else {
      var type = "clear";
      if (isServe) type = "serve";
      else if (y0 > 2.0 && sw.pitchVel < -110) type = "smash";
      else if (sw.pitchVel > 130) type = "lob";
      var el, tries2 = 0;
      if (type === "smash") { depth = lerp(2.4, 5.2, pw); el = -0.24; }
      else if (type === "lob") { depth = lerp(c.halfL - 2.4, c.halfL - 0.5, pw); el = 1.0; }
      else if (type === "serve") { depth = lerp(c.svcZ + 0.5, c.halfL - 0.3, pw); el = 0.85; }
      else { depth = lerp(3.4, c.halfL - 0.7, pw); el = 0.6; }
      depth += gauss() * sg * 0.5;
      zt = f * depth;
      var dirx, dirz, v0;
      for (;;) {
        D = Math.sqrt((xt - x0) * (xt - x0) + (zt - z0) * (zt - z0)) || 0.5;
        dirx = (xt - x0) / D; dirz = (zt - z0) / D;
        v0 = solveShuttle(c, y0, D, el);
        var dn = Math.abs(z0) / Math.max(0.2, Math.abs(dirz)), hn = shuttleAt(c, y0, v0, el, dn);
        if (hn >= c.netH + 0.18 || tries2++ > 16 || el > 1.2) break;
        el += 0.06;
      }
      vx = v0 * Math.cos(el) * dirx; vz = v0 * Math.cos(el) * dirz; vy = v0 * Math.sin(el);
    }
    b.vx = vx; b.vy = vy; b.vz = vz; b.lastHitter = p.idx; b.bounces = 0; b.isServe = !!isServe; b.held = false;
    this.st = "rally"; p.armed = null;
    p.anim = 0.3;
    G.sfx("hit", 0.4 + pw * 0.6);
    if (p.human) G.vib(p.idx, 40);
    this.trail.length = 0;
    // reset AI reaction for the other side
    var o = this.players[1 - p.idx];
    o.react = rnd(this.diff.react[0], this.diff.react[1]); o.pred = null; o.predT = 0; o.aiSwung = false;
    this.hints();
  };

  Racket.prototype.aiSwing = function (p, isServe) {
    var c = this.c, d = this.diff, o = this.players[1 - p.idx];
    var wx;
    if (Math.random() < d.smart) wx = (o.x > 0 ? -1 : 1) * rnd(0.35, 0.95) * (c.halfW - 0.5);
    else wx = rnd(-0.9, 0.9) * (c.halfW - 0.5);
    var nx = clamp(p.f * wx / (c.halfW - 0.5), -1, 1);
    var pw = rnd(d.pw[0], d.pw[1]);
    var pv = 0;
    if (c.scoring !== "tennis") { if (this.ball.y > 2.2 && Math.random() < d.smart) pv = -260; else if (Math.random() < 0.3) pv = 240; }
    return { power: pw, yaw: nx * 22, pitch: 0, yawVel: 0, pitchVel: pv, t: this.now };
  };

  Racket.prototype.pointTo = function (w, why) {
    var G = this.G, c = this.c, o = 1 - w;
    this.pts[w]++;
    var gameDone = false, matchDone = false;
    if (c.scoring === "tennis") {
      if (this.pts[w] >= 4 && this.pts[w] - this.pts[o] >= 2) {
        gameDone = true; this.games[w]++; this.pts = [0, 0];
        if (this.games[w] >= c.win) matchDone = true; else this.server = 1 - this.server;
      }
    } else {
      this.server = w;
      if ((this.pts[w] >= c.win && this.pts[w] - this.pts[o] >= 2) || this.pts[w] >= c.win + 2) matchDone = true;
    }
    this.pointNo++;
    var name = this.players[w].name;
    this.say(gameDone ? "Game: " + name : why, name + (gameDone ? " takes the game" : " wins the point"), 2.2);
    G.sfx(matchDone ? "win" : "point", 0.6);
    this.st = "point"; this.stT = 0; this.ball.dead = true;
    if (matchDone) { this.over = true; this.winner = w; }
    this.hints();
  };
  Racket.prototype.say = function (t, sub, life) { this.msg.text = t; this.msg.sub = sub || ""; this.msg.life = life || 1.8; };

  Racket.prototype.ground = function () {
    var c = this.c, b = this.ball, G = this.G;
    var side = b.z < 0 ? 0 : 1, h = b.lastHitter, o = 1 - h;
    var inb = Math.abs(b.x) <= c.halfW + 0.08 && Math.abs(b.z) <= c.halfL + 0.08;
    if (c.scoring === "tennis") {
      if (b.bounces === 0) {
        if (b.isServe) {
          var ok = side !== h && Math.abs(b.x) <= c.halfW + 0.05 && Math.abs(b.z) <= c.svcZ + 0.05;
          if (!ok) { this.fault(h); return; }
        } else if (side === h) { this.pointTo(o, "Into the court"); return; }
        else if (!inb) { this.pointTo(o, "Out!"); return; }
        b.bounces = 1; b.y = c.ballR; b.vy = -b.vy * c.rest; b.vx *= c.fric; b.vz *= c.fric; G.sfx("bounce", 0.6);
      } else {
        this.pointTo(h, "Winner!"); return;
      }
    } else {
      b.vx = b.vy = b.vz = 0; b.y = c.ballR; G.sfx("bounce", 0.4);
      if (b.isServe) {
        var okS = side !== h && inb && Math.abs(b.z) >= c.svcZ;
        if (!okS) { this.pointTo(o, "Bad serve"); return; }
        this.pointTo(h, "In!"); return;
      }
      if (inb && side !== h) this.pointTo(h, "In!");
      else this.pointTo(o, side === h ? "Own side" : "Out!");
    }
  };
  Racket.prototype.fault = function (h) {
    var G = this.G;
    this.faults++;
    G.sfx("fault", 0.6);
    if (this.faults >= 2) { this.pointTo(1 - h, "Double fault"); return; }
    this.say("Fault", "Second serve", 1.6);
    this.st = "point"; this.stT = 0; this.ball.dead = true; this.retry = true;
  };

  Racket.prototype.stepBall = function (dt) {
    var c = this.c, b = this.ball, n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
    for (var i = 0; i < n && this.st === "rally"; i++) {
      var pz = b.z;
      this.integrate(b, h);
      if (((pz < 0 && b.z >= 0) || (pz > 0 && b.z <= 0)) && b.lastHitter >= 0) {
        if (b.y < c.netH + c.ballR * 0.5) {
          b.vz = -b.vz * 0.15; b.vx *= 0.3; b.z = pz; this.G.sfx("net", 0.5);
          if (b.isServe && c.scoring === "tennis") { this.fault(b.lastHitter); return; }
          this.pointTo(1 - b.lastHitter, "Net"); return;
        }
      }
      if (b.y <= c.ballR && b.vy < 0) { this.ground(); if (this.st !== "rally") return; }
      if (Math.abs(b.x) > 30 || Math.abs(b.z) > 40) { this.pointTo(1 - b.lastHitter, "Out!"); return; }
    }
  };

  Racket.prototype.toss = function () {
    var b = this.ball, c = this.c;
    b.held = false; b.vx = b.vz = 0; b.vy = c.tossV; this.st = "toss"; this.stT = 0; this.G.sfx("toss", 0.4);
  };

  // ------------------------------------------------------------------ update
  Racket.prototype.update = function (dt) {
    var c = this.c, b = this.ball, G = this.G, self = this;
    this.now += dt; this.stT += dt;
    if (this.msg.life > 0) this.msg.life -= dt;
    this.players.forEach(function (p) {
      if (p.anim > 0) p.anim -= dt;
      if (!p.human) return;
      var sw = p.ctrl.takeSwing();
      if (sw) { p.armed = sw; p.armedT = self.now; p.anim = 0.3; p.animDir = sw.yawVel < 0 ? -1 : 1; G.sfx("swish", 0.3); }
      if (p.armed && self.now - p.armedT > 0.3) p.armed = null;
    });

    var sv = this.players[this.server];
    if (this.st === "serve") {
      this.placeHeld();
      if (sv.human && sv.ctrl.aDown) this.latch = true;
      if (this.stT > 0.7) {
        if (sv.human ? this.latch : this.stT > 1.5) { this.latch = false; this.toss(); }
      }
    } else if (this.st === "toss") {
      var s0 = b.y;
      this.integrate(b, dt);
      var apex = c.tossY + c.tossV * c.tossV / 19.62;
      if (sv.human) {
        if (sv.armed && b.y >= c.tossMin) this.doHit(sv, sv.armed, true);
      } else if (b.vy < 0.5 && b.y >= apex - 0.25) this.doHit(sv, this.aiSwing(sv, true), true);
      if (this.st === "toss" && b.y < c.tossFail && b.vy < 0) { this.say("Toss again", "", 1); this.st = "serve"; this.stT = 0; b.held = true; b.vy = 0; this.placeHeld(); }
    } else if (this.st === "rally") {
      this.players.forEach(function (p) {
        if (b.lastHitter === p.idx || self.st !== "rally") return;
        if (p.human) {
          if (p.armed && self.inReach(p)) self.doHit(p, p.armed, false);
        } else {
          p.react -= dt;
          var low = c.scoring === "tennis" ? (b.y <= c.hitH + 0.7 && b.vy <= 0.8) : b.y <= 2.8;
          if (p.react <= 0 && !p.aiSwung && self.inReach(p) && low) {
            p.aiSwung = true;
            if (Math.random() < self.diff.whiff) { p.anim = 0.3; } else self.doHit(p, self.aiSwing(p, false), false);
          }
        }
      });
      if (this.st === "rally") this.stepBall(dt);
      if (this.st === "rally" || this.st === "point") { this.trail.push([b.x, b.y, b.z]); if (this.trail.length > 9) this.trail.shift(); }
    } else if (this.st === "point") {
      if (!b.held && b.dead && c.scoring === "tennis" && this.ball.y > c.ballR) { this.integrate(b, dt); if (b.y <= c.ballR) { b.y = c.ballR; b.vy *= -0.3; b.vx *= 0.7; b.vz *= 0.7; } }
      if (this.stT > 2.1) {
        if (this.over) { G.finish(this.resultObj()); this.st = "over"; }
        else { this.retry = false; this.resetPoint(false); }
      }
    }
    // movement
    this.players.forEach(function (p) { self.move(p, dt); });
  };

  Racket.prototype.move = function (p, dt) {
    var c = this.c, b = this.ball, tx, tz;
    var incoming = this.st === "rally" && b.lastHitter >= 0 && b.lastHitter !== p.idx;
    if (incoming) {
      p.predT -= dt;
      if (!p.pred || p.predT <= 0) { p.pred = this.predict(p); p.predT = 0.09; }
      tx = p.pred.x - p.f * 0.4; tz = p.pred.z - p.f * c.reachF * 0.4;
    } else { var h = this.home(p); tx = h.x; tz = h.z; }
    tx = clamp(tx, -c.halfW - 1.0, c.halfW + 1.0);
    var za = clamp(Math.abs(tz), c.minZ, c.baseZ + 3.4); tz = -p.f * za;
    var sp = p.human ? c.moveSpeed : p.aiSpeed;
    var dx = tx - p.x, dz = tz - p.z, d = Math.sqrt(dx * dx + dz * dz), st = Math.min(d, sp * dt);
    if (d > 1e-4) { p.x += dx / d * st; p.z += dz / d * st; }
    // eased look toward the ball
    var tl = 0, tp = 0;
    if (this.st === "rally" || this.st === "toss") {
      var rx = (b.x - p.x) * p.f, fz = Math.max(2, (b.z - p.z) * p.f);
      tl = clamp(Math.atan2(rx, fz) * 0.55, -0.5, 0.5);
      tp = clamp(Math.atan2(b.y - c.eyeH, fz) * 0.35, -0.3, 0.25);
    }
    p.look += (tl - p.look) * Math.min(1, dt * 4); p.lookP += (tp - p.lookP) * Math.min(1, dt * 4);
  };

  Racket.prototype.resultObj = function () {
    var w = this.winner, G = this.G;
    var lines = this.c.scoring === "tennis" ? ["Games " + this.games[0] + " - " + this.games[1]] : ["Points " + this.pts[0] + " - " + this.pts[1]];
    var title = G.mode === 1 ? (w === 0 ? "You win!" : "CPU wins") : this.players[w].name + " wins!";
    return { title: title, lines: lines, win: G.mode === 1 ? w === 0 : true };
  };

  // ------------------------------------------------------------------ render
  Racket.prototype.camFor = function (i) {
    var p = this.players[i], c = this.c;
    return { x: p.x, y: c.eyeH, z: p.z - p.f * 0.25, yaw: (p.f > 0 ? 0 : Math.PI) + p.look, pitch: -0.08 + p.lookP, fov: 68 };
  };

  Racket.prototype.buildDyn = function (dyn, dynBG) {
    var c = this.c, b = this.ball, self = this;
    // ball + shadow + trail
    var visR = c.scoring === "tennis" ? 0.1 : 0.1;
    if (b.y > 0.05) E.emit(dynBG, E.mesh.disk(8), { p: [b.x, 0.04, b.z], s: [0.3 + b.y * 0.04, 1, 0.3 + b.y * 0.04], c: [0, 0, 0], a: 0.28 });
    if (c.scoring === "tennis") {
      E.emit(dyn, ICO, { p: [b.x, b.y, b.z], s: visR * 2.2, c: E.hex("#d8f23a"), j: 0.12 });
    } else {
      var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      var yaw = Math.atan2(b.vx, b.vz), pit = sp > 0.5 ? Math.asin(clamp(b.vy / sp, -1, 1)) : -1.2;
      var M = E.rot(yaw, -pit + 1.5708 - 1.5708 + (sp > 0.5 ? 0 : 0), 0);
      // cone points backwards along the flight path, cork leads
      var dirv = sp > 0.5 ? [b.vx / sp, b.vy / sp, b.vz / sp] : [0, 1, 0];
      var Mx = E.rot(yaw, pit, 0);
      E.emit(dyn, ICO, { p: [b.x, b.y, b.z], s: 0.14, c: E.hex("#f2f2f2") });
      var back = E.apply(Mx, 0, 0, -0.17);
      E.emit(dyn, CONE, { p: [b.x + back[0], b.y + back[1], b.z + back[2]], m: E.mul3(Mx, E.rot(0, 1.5708, 0)), s: [0.26, 0.34, 0.26], c: E.hex("#f7f7f7"), ds: true });
    }
    // players
    this.players.forEach(function (p) {
      var u = Math.max(0, p.anim) / 0.3, ph = 1 - u;
      var armYaw = 0.35 - (p.anim > 0 ? (ph * 1.7 - 0.75) * p.animDir : 0.0);
      var fig = E.figure(dyn, { x: p.x, z: p.z, yaw: p.f > 0 ? 0 : Math.PI, own: p.idx, shirt: p.idx ? "#e86b4a" : "#3b82c4", cap: p.idx ? "#f2f2f2" : "#f2c14e", armYaw: armYaw, armPitch: 0.55, walk: self.now * 8 });
      E.emitGroup(dyn, rk(self.kind, p.idx ? "#2b2f36" : "#d9453a"), fig.armM, fig.p, { own: p.idx, seed: p.idx * 100 });
    });
  };

  Racket.prototype.viewmodel = function (out, i, cam) {
    var p = this.players[i], ctrl = p.ctrl, c = this.c;
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var F = [sy * cp, sp, cy * cp], R = [cy, 0, -sy], U = [-sy * sp, cp, -cy * sp];
    var piv = [cam.x + R[0] * 0.42 + U[0] * -0.5 + F[0] * 0.78, cam.y + R[1] * 0.42 + U[1] * -0.5 + F[1] * 0.78, cam.z + R[2] * 0.42 + U[2] * -0.5 + F[2] * 0.78];
    var D2R = E.D2R;
    var aimYaw = ctrl ? ctrl.yaw : 0, aimPitch = ctrl ? ctrl.pitch : 0, roll = ctrl ? ctrl.roll : 0;
    var u = Math.max(0, p.anim) / 0.3, ph = 1 - u;
    var sweep = p.anim > 0 ? (ph * 1.6 - 0.8) * p.animDir : 0;
    var yawR = cam.yaw + clamp(aimYaw * D2R * 1.1, -1.1, 1.1) + sweep * 0.8 + 0.2;
    var pitchR = cam.pitch + 0.3 + clamp(aimPitch * D2R * 0.9, -0.9, 0.9);
    var rollR = roll * D2R * 0.7 + 1.3;
    var Mr = E.rot(yawR, pitchR, rollR);
    E.emitGroup(out, rk(this.kind, p.idx ? "#2b2f36" : "#d9453a"), Mr, piv, { seed: 7, scale: 0.8 });
    E.emit(out, ICO, { p: piv, s: 0.09, c: E.hex("#e0a97c") });
    var back = E.apply(Mr, 0, 0, -0.3);
    E.emit(out, BOX, { p: [piv[0] + back[0], piv[1] + back[1], piv[2] + back[2]], m: Mr, s: [0.09, 0.09, 0.45], c: E.hex(i ? "#e86b4a" : "#3b82c4") });
  };

  Racket.prototype.render = function (ctx, W, H) {
    var G = this.G, vps = G.layout(W, H), dyn = [], dynBG = [], i;
    this.buildDyn(dyn, dynBG);
    for (i = 0; i < vps.length; i++) {
      var cam = this.camFor(i), vm = [];
      this.viewmodel(vm, i, cam);
      E.drawView(ctx, vps[i], cam, this.sky, [this.statBG, dynBG], [this.statFG, dyn, vm], i);
      this.hud(ctx, vps[i], i, cam);
    }
  };

  function pointStr(a, b) {
    var t = ["0", "15", "30", "40"];
    if (a >= 3 && b >= 3) return a === b ? "40" : a > b ? "AD" : "40";
    return t[Math.min(a, 3)];
  }
  Racket.prototype.hud = function (ctx, vp, i, cam) {
    var G = this.G, c = this.c, s = Math.max(12, Math.min(vp.w / 40, vp.h / 22));
    ctx.save(); ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip();
    // scoreboard
    var bw = s * 17, bh = s * 3.1, bx = vp.x + vp.w / 2 - bw / 2, by = vp.y + s * 0.7;
    ctx.fillStyle = "rgba(10,20,30,.75)"; ctx.fillRect(bx, by, bw, bh);
    ctx.textBaseline = "middle"; ctx.font = "700 " + s * 1.05 + "px system-ui,sans-serif";
    var n0 = this.players[0].name, n1 = this.players[1].name;
    ctx.textAlign = "left"; ctx.fillStyle = "#9cd0ff"; ctx.fillText(n0, bx + s * 0.6, by + bh * 0.32);
    ctx.fillStyle = "#ffb4a3"; ctx.fillText(n1, bx + s * 0.6, by + bh * 0.72);
    ctx.textAlign = "right"; ctx.fillStyle = "#fff";
    if (c.scoring === "tennis") {
      ctx.fillText(String(this.games[0]), bx + bw - s * 4.6, by + bh * 0.32); ctx.fillText(String(this.games[1]), bx + bw - s * 4.6, by + bh * 0.72);
      ctx.fillStyle = "#d8f23a";
      ctx.fillText(pointStr(this.pts[0], this.pts[1]), bx + bw - s * 0.6, by + bh * 0.32); ctx.fillText(pointStr(this.pts[1], this.pts[0]), bx + bw - s * 0.6, by + bh * 0.72);
    } else {
      ctx.fillStyle = "#d8f23a";
      ctx.fillText(String(this.pts[0]), bx + bw - s * 0.6, by + bh * 0.32); ctx.fillText(String(this.pts[1]), bx + bw - s * 0.6, by + bh * 0.72);
    }
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(bx + bw - s * 6.6 + (this.server ? 0 : 0), by + bh * (this.server ? 0.72 : 0.32), s * 0.2, 0, 6.283); ctx.fill();
    // ball marker when far
    var b = this.ball, pr = E.project(cam, vp, b.x, b.y, b.z);
    if (pr && pr[2] > 8 && this.st === "rally") {
      ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pr[0], pr[1], Math.max(7, 4 + 30 / pr[2] * 3), 0, 6.283); ctx.stroke();
    }
    // message
    if (this.msg.life > 0 && this.msg.text) {
      ctx.globalAlpha = Math.min(1, this.msg.life * 2);
      ctx.textAlign = "center"; ctx.font = "800 " + s * 2.6 + "px system-ui,sans-serif";
      ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.fillText(this.msg.text, vp.x + vp.w / 2 + 2, vp.y + vp.h * 0.36 + 3);
      ctx.fillStyle = "#fff"; ctx.fillText(this.msg.text, vp.x + vp.w / 2, vp.y + vp.h * 0.36);
      if (this.msg.sub) { ctx.font = "600 " + s * 1.1 + "px system-ui,sans-serif"; ctx.fillStyle = "#d8f23a"; ctx.fillText(this.msg.sub, vp.x + vp.w / 2, vp.y + vp.h * 0.36 + s * 2.2); }
      ctx.globalAlpha = 1;
    }
    // hints
    var p = this.players[i], hint = "";
    if (this.st === "serve" && this.server === i) hint = "Press A to toss the " + (this.kind === "tennis" ? "ball" : "shuttle") + ", then swing";
    else if (this.st === "toss" && this.server === i) hint = "Swing now";
    if (hint) { ctx.textAlign = "center"; ctx.font = "600 " + s * 1.2 + "px system-ui,sans-serif"; ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillText(hint, vp.x + vp.w / 2 + 1, vp.y + vp.h - s * 2.2 + 1); ctx.fillStyle = "#fff"; ctx.fillText(hint, vp.x + vp.w / 2, vp.y + vp.h - s * 2.2); }
    ctx.restore();
  };

  L.Racket = Racket;
})();
