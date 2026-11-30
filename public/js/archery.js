"use strict";
/* Archery: aim with the phone, hold A to draw, release to shoot, hold B to steady your breath. */
(function () {
  var L = window.LPS, E = L.E, clamp = E.clamp, lerp = E.lerp, rnd = E.rnd, part = E.part;
  var BOX = E.mesh.box(), ICO = E.mesh.ico(), CYL16 = E.mesh.cyl(16, 1), CYL6 = E.mesh.cyl(6, 1), CONE = E.mesh.cyl(6, 0);
  var D2R = E.D2R, G0 = 9.81;
  var ARROWS = 6, DISTS = [25, 35, 45], TR = 1.1, EYE = 1.6, TY = 1.5;
  var RING = ["#f2f2ee", "#f2f2ee", "#26292d", "#26292d", "#2f7fd0", "#2f7fd0", "#d8392f", "#d8392f", "#f2c230", "#f2c230"];

  function Archery(G) {
    this.G = G; this.sky = { top: "#5aa6e6", haze: "#e0eef6", ground: "#58a24f" };
    this.statBG = []; this.statFG = [];
    this.build();
    this.now = 0; this.over = false;
    var self = this;
    this.lanes = G.mode === 2 ? [-4, 4] : [0];
    this.P = this.lanes.map(function (lx, i) {
      return { i: i, x: lx, ctrl: G.players[i].ctrl, name: G.players[i].name, shot: 0, score: 0, draw: 0, drawing: false, drawT: 0, breath: 1, held: false,
        stuck: [], fly: null, cool: 0.6, msg: { t: "", s: "", life: 0 }, wind: 0, sway: [0, 0], phase: [rnd(0, 6), rnd(0, 6), rnd(0, 6), rnd(0, 6)], zoom: 0, hist: [], yaw: 0, pitch: 0, done: false };
    });
    this.P.forEach(function (p) { self.newEnd(p); });
  }
  Archery.prototype.readyText = function () {
    return ["Six arrows each, from 25, 35 and 45 meters. Bullseye is 10 points.",
      "Aim by pointing the phone like a TV remote at the target. Hold A to draw the bow, release A to shoot.",
      "Your hand shakes. Hold B to steady your breath, but only for a few seconds. Check the wind flag and aim into it."];
  };
  Archery.prototype.dist = function (p) { return DISTS[Math.min(2, Math.floor(p.shot / 2))]; };
  Archery.prototype.newEnd = function (p) { p.wind = rnd(-1.6, 1.6); p.stuck = []; p.fly = null; };

  Archery.prototype.build = function () {
    var bg = this.statBG, fg = this.statFG;
    E.addGround(bg, -120, -40, 120, 140, 0, 16, 18, "#4f9d4a", "#58a953");
    E.addRect(bg, -9, -2, 9, 60, 0.02, "#6cb25f");
    for (var l = -1; l <= 1; l += 2) E.addRect(bg, l * 8 - 0.05, -2, l * 8 + 0.05, 60, 0.03, "#f2f2ee");
    // shooting line
    E.addRect(bg, -9, -0.1, 9, 0.1, 0.03, "#f2f2ee");
    for (var t = 0; t < 26; t++) { var a = t / 26 * 6.283; var r = 75 + (t % 5) * 9; var x = Math.cos(a) * r, z = 30 + Math.sin(a) * r * 0.8; if (z > 3) E.tree(fg, x, z, 8 + (t % 3) * 2.5, t); }
    // hills
    for (var h = 0; h < 9; h++) {
      var hx = -120 + h * 30, hz = 130 + (h % 2) * 14, hh = 24 + (h * 7) % 20;
      E.emit(fg, E.mesh.cyl(6, 0), { p: [hx, hh / 2, hz], s: [hh * 2.6, hh, hh * 2.6], c: E.hex(h % 2 ? "#5f8f7a" : "#6d9a86"), j: 0.15 });
    }
    // shooting shelter
    E.emit(fg, BOX, { p: [-12, 1.2, -1.5], s: [0.3, 2.4, 0.3], c: E.hex("#7a5a3c") });
    E.emit(fg, BOX, { p: [12, 1.2, -1.5], s: [0.3, 2.4, 0.3], c: E.hex("#7a5a3c") });
    E.emit(fg, BOX, { p: [0, 2.5, -1.5], s: [25, 0.2, 2.6], c: E.hex("#9d7650") });
  };

  // ------------------------------------------------------------------ shooting
  Archery.prototype.aimAngles = function (p) {
    var c = p.ctrl;
    return [clamp(c.yaw, -40, 40) * D2R + p.sway[0], clamp(c.pitch, -30, 30) * D2R + p.sway[1]];
  };

  Archery.prototype.update = function (dt) {
    var G = this.G, self = this, allDone = true;
    this.now += dt;
    this.P.forEach(function (p) {
      var c = p.ctrl;
      if (p.msg.life > 0) p.msg.life -= dt;
      if (p.cool > 0) p.cool -= dt;
      c.takeSwing();
      // breath
      if (c.b && p.breath > 0) p.breath = Math.max(0, p.breath - dt * 0.3); else p.breath = Math.min(1, p.breath + dt * 0.14);
      var steady = c.b && p.breath > 0;
      // draw
      if (!p.done && p.cool <= 0 && !p.fly) {
        if (c.aDown && p.shot < ARROWS) { p.drawing = true; p.drawT = 0; G.sfx("bow", 0.5); }
        if (p.drawing) { p.drawT += dt; p.draw = clamp(p.drawT / 1.1, 0, 1); if (c.aUp || !c.a) { self.shoot(p); } }
      }
      if (!p.drawing) p.draw = Math.max(0, p.draw - dt * 3);
      p.zoom += ((p.drawing ? p.draw : 0) - p.zoom) * Math.min(1, dt * 5);
      // sway grows when holding the string too long, shrinks with steady breath
      var amp = (0.55 + (p.drawing ? 0.35 : 0) + Math.max(0, p.drawT - 2.2) * 0.35) * (steady ? 0.3 : 1) * D2R;
      var t = self.now;
      p.sway[0] = (Math.sin(t * 1.7 + p.phase[0]) + 0.6 * Math.sin(t * 3.1 + p.phase[1])) * amp * 0.6;
      p.sway[1] = (Math.sin(t * 1.3 + p.phase[2]) + 0.6 * Math.sin(t * 2.7 + p.phase[3])) * amp * 0.6;
      // arrow in flight
      if (p.fly) self.stepArrow(p, dt);
      if (p.done === false && p.shot >= ARROWS && !p.fly) p.done = true;
      if (!p.done) allDone = false;
    });
    if (allDone && !this.over) {
      this.over = true;
      G.finish(this.resultObj());
    }
  };

  Archery.prototype.shoot = function (p) {
    var G = this.G, D = this.dist(p), a = this.aimAngles(p), eye = [p.x, EYE, 0];
    p.drawing = false; p.shot++; p.cool = 1.2;
    var dir = [Math.sin(a[0]) * Math.cos(a[1]), Math.sin(a[1]), Math.cos(a[0]) * Math.cos(a[1])];
    var tt = D / Math.max(0.2, dir[2]);
    var ax = eye[0] + dir[0] * tt, ay = eye[1] + dir[1] * tt;
    var power = p.draw, full = 62, sp = lerp(26, full, clamp((power - 0.2) / 0.8, 0, 1));
    // sight compensation assumes a full draw, a weak draw drops short
    var dxz = Math.sqrt((ax - eye[0]) * (ax - eye[0]) + D * D), Tf = dxz / (full * 0.97);
    var vx = (ax - eye[0]) / Tf, vz = D / Tf, vy = (ay - eye[1] + 0.5 * G0 * Tf * Tf) / Tf;
    var s0 = Math.sqrt(vx * vx + vy * vy + vz * vz), k = sp / s0;
    p.fly = { x: eye[0], y: eye[1] - 0.1, z: 0.6, vx: vx * k, vy: vy * k, vz: vz * k, D: D, t: 0, trail: [] };
    p.draw = 0; p.drawT = 0;
    G.sfx("release", 0.7);
    if (p.ctrl.kind === "pad") G.vib(p.ctrl.i, 40);
  };

  Archery.prototype.stepArrow = function (p, dt) {
    var f = p.fly, G = this.G, n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
    for (var i = 0; i < n && p.fly; i++) {
      var pz = f.z;
      f.vy -= G0 * h; f.vx += p.wind * h; f.x += f.vx * h; f.y += f.vy * h; f.z += f.vz * h; f.t += h;
      if (pz < f.D && f.z >= f.D) {
        var u = (f.D - pz) / (f.z - pz), hx = f.x - f.vx * h * (1 - u), hy = f.y - f.vy * h * (1 - u);
        var dx = hx - (p.x + 0), dy = hy - TY, d = Math.sqrt(dx * dx + dy * dy);
        var pts = d <= TR ? Math.max(1, 10 - Math.floor(d / (TR / 10))) : 0;
        var sp = Math.sqrt(f.vx * f.vx + f.vy * f.vy + f.vz * f.vz);
        p.stuck.push({ x: hx, y: hy, z: f.D, dir: [f.vx / sp, f.vy / sp, f.vz / sp], hit: pts > 0 });
        p.score += pts; p.hist.push(pts);
        p.msg.t = pts === 10 ? "10! Bullseye" : pts > 0 ? String(pts) : "Miss"; p.msg.s = "Arrow " + p.shot + " of " + ARROWS; p.msg.life = 1.8;
        G.sfx(pts > 0 ? "thud" : "swish", 0.7);
        if (pts >= 9) G.sfx("cheer", 0.4);
        p.fly = null;
        if (p.shot % 2 === 0 && p.shot < ARROWS) { this.newEnd(p); p.msg.s = "Next: " + DISTS[Math.floor(p.shot / 2)] + " m"; p.msg.life = 2.4; }
        return;
      }
      if (f.y <= 0.02) {
        var sp2 = Math.sqrt(f.vx * f.vx + f.vy * f.vy + f.vz * f.vz);
        p.stuck.push({ x: f.x, y: 0.05, z: f.z, dir: [f.vx / sp2, f.vy / sp2, f.vz / sp2], hit: false, ground: true });
        p.hist.push(0); p.msg.t = "Short"; p.msg.s = "Draw the bow fully"; p.msg.life = 1.8; G.sfx("thud", 0.4); p.fly = null;
        if (p.shot % 2 === 0 && p.shot < ARROWS) this.newEnd(p);
        return;
      }
    }
    if (p.fly) { p.fly.trail.push([f.x, f.y, f.z]); if (p.fly.trail.length > 10) p.fly.trail.shift(); }
  };

  Archery.prototype.resultObj = function () {
    var G = this.G, P = this.P;
    if (G.mode === 1) {
      var s = P[0].score, rate = s >= 45 ? "Olympic form!" : s >= 33 ? "Sharp shooting." : s >= 20 ? "Getting there." : "Keep practicing.";
      return { title: s + " points", lines: ["Arrows: " + P[0].hist.join(", "), rate], win: true };
    }
    var a = P[0].score, b = P[1].score;
    return { title: a === b ? "It's a draw" : (a > b ? G.players[0].name : G.players[1].name) + " wins!", lines: [G.players[0].name + ": " + a + " points", G.players[1].name + ": " + b + " points"], win: true };
  };

  // ------------------------------------------------------------------ render
  function seg(out, a, b, th, col) {
    var dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-5) return;
    var yaw = Math.atan2(dx, dz), pit = Math.asin(dy / len);
    E.emit(out, BOX, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], m: E.rot(yaw, pit, 0), s: [th, th, len], c: E.hex(col), j: 0.05 });
  }
  var ARR = null;
  function arrowParts() {
    return ARR || (ARR = [part(BOX, [0, 0, 0], [0.018, 0.018, 0.78], "#d8c8a0", null, { j: 0.05 }), part(CONE, [0, 0, 0.42], [0.05, 0.12, 0.05], "#9aa0a8", E.rot(0, 1.5708, 0)),
      part(BOX, [0, 0.03, -0.34], [0.01, 0.08, 0.16], "#d8392f"), part(BOX, [0.03, -0.015, -0.34], [0.08, 0.01, 0.16], "#d8392f"), part(BOX, [-0.03, -0.015, -0.34], [0.08, 0.01, 0.16], "#d8392f")]);
  }
  Archery.prototype.addArrow = function (out, x, y, z, dir) {
    var yaw = Math.atan2(dir[0], dir[2]), pit = Math.asin(clamp(dir[1], -1, 1));
    E.emitGroup(out, arrowParts(), E.rot(yaw, pit, 0), [x, y, z], { seed: 9 });
  };

  Archery.prototype.targetDyn = function (out, p) {
    var D = this.dist(p), x = p.x, ROT = E.rot(0, 1.5708, 0);
    // stand
    E.emit(out, BOX, { p: [x - 0.9, 0.7, D + 0.45], m: E.rot(0, 0, 0.18), s: [0.08, 1.7, 0.08], c: E.hex("#7a5a3c") });
    E.emit(out, BOX, { p: [x + 0.9, 0.7, D + 0.45], m: E.rot(0, 0, -0.18), s: [0.08, 1.7, 0.08], c: E.hex("#7a5a3c") });
    E.emit(out, BOX, { p: [x, TY, D + 0.2], s: [TR * 2.5, TR * 2.5, 0.3], c: E.hex("#c9b27a"), j: 0.1 });
    for (var i = 0; i < 10; i++) {
      var r = TR * (10 - i) / 10;
      E.emit(out, CYL16, { p: [x, TY, D + 0.03 - i * 0.012], m: ROT, s: [r * 2, 0.03, r * 2], c: E.hex(RING[i]), j: 0.03 });
    }
    // wind flag
    var fx = x + 3.2, fz = D * 0.5, w = p.wind;
    E.emit(out, CYL6, { p: [fx, 1.6, fz], s: [0.06, 3.2, 0.06], c: E.hex("#cfd3d8") });
    var len = 0.25 + Math.abs(w) / 1.6 * 1.1, lift = Math.max(0, 1 - Math.abs(w) / 1.2) * 0.8;
    E.emit(out, BOX, { p: [fx + Math.sign(w || 1) * len / 2, 3.0 - lift * 0.2, fz], m: E.rot(0, 0, -Math.sign(w || 1) * lift * 0.9), s: [len, 0.34, 0.03], c: E.hex("#e8452c"), j: 0.1, ds: true });
    // stuck arrows
    p.stuck.forEach(function (s) { this.addArrow(out, s.x - s.dir[0] * (s.ground ? 0.2 : 0.3), s.y - s.dir[1] * (s.ground ? 0.2 : 0.3), s.z - s.dir[2] * (s.ground ? 0.2 : 0.3) + (s.ground ? 0 : 0.03), s.dir); }, this);
    if (p.fly) { var f = p.fly, sp = Math.sqrt(f.vx * f.vx + f.vy * f.vy + f.vz * f.vz); this.addArrow(out, f.x, f.y, f.z, [f.vx / sp, f.vy / sp, f.vz / sp]); }
  };

  Archery.prototype.camFor = function (p) {
    var a = this.aimAngles(p);
    return { x: p.x, y: EYE, z: 0, yaw: a[0], pitch: a[1], fov: lerp(68, 34, p.zoom) };
  };

  Archery.prototype.viewmodel = function (out, p, cam) {
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var F = [sy * cp, sp, cy * cp], R = [cy, 0, -sy], U = [-sy * sp, cp, -cy * sp];
    function W(r, u, f) { return [cam.x + R[0] * r + U[0] * u + F[0] * f, cam.y + R[1] * r + U[1] * u + F[1] * f, cam.z + R[2] * r + U[2] * u + F[2] * f]; }
    var d = p.draw, z = p.zoom * 0.25;
    var grip = W(-0.2 + z * 0.3, -0.1 + z * 0.1, 0.85), tipT = W(-0.2 + z * 0.3, 0.55, 0.7), tipB = W(-0.2 + z * 0.3, -0.75, 0.7);
    var m1 = W(-0.2 + z * 0.3, 0.2, 0.87), m2 = W(-0.2 + z * 0.3, -0.4, 0.87);
    seg(out, grip, m1, 0.035, "#5a3a22"); seg(out, m1, tipT, 0.03, "#7a4f2c"); seg(out, grip, m2, 0.035, "#5a3a22"); seg(out, m2, tipB, 0.03, "#7a4f2c");
    var nock = W(-0.02, -0.12, 0.8 - d * 0.42 + (p.fly ? 0.1 : 0));
    var idle = W(-0.2 + z * 0.3, -0.1, 0.7);
    var pull = p.drawing || d > 0.02 ? nock : idle;
    seg(out, tipT, pull, 0.008, "#f4f4ee"); seg(out, pull, tipB, 0.008, "#f4f4ee");
    if (!p.fly && p.shot < ARROWS && !p.done) {
      var tip = W(-0.17 + z * 0.3, -0.1, 1.28);
      seg(out, pull, tip, 0.016, "#d8c8a0"); seg(out, W(-0.17 + z * 0.3, -0.1, 1.2), tip, 0.03, "#9aa0a8");
      E.emit(out, BOX, { p: [pull[0] + F[0] * 0.04, pull[1] + F[1] * 0.04, pull[2] + F[2] * 0.04], m: E.rot(cam.yaw, cam.pitch, 0), s: [0.05, 0.07, 0.12], c: E.hex("#d8392f") });
    }
    E.emit(out, ICO, { p: grip, s: 0.11, c: E.hex("#e0a97c") });
    E.emit(out, ICO, { p: [pull[0] - R[0] * 0.03, pull[1] - U[0] * 0, pull[2]], s: 0.07, c: E.hex("#e0a97c") });
  };

  Archery.prototype.render = function (ctx, W, H) {
    var G = this.G, vps = G.layout(W, H), self = this;
    this.P.forEach(function (p, i) {
      var dyn = [], vm = [], cam = self.camFor(p);
      self.P.forEach(function (q) { self.targetDyn(dyn, q); });
      self.viewmodel(vm, p, cam);
      E.drawView(ctx, vps[i], cam, self.sky, [self.statBG], [self.statFG, dyn, vm], i);
      self.hud(ctx, vps[i], p, cam);
    });
  };

  Archery.prototype.hud = function (ctx, vp, p, cam) {
    var s = Math.max(12, Math.min(vp.w / 40, vp.h / 22)), cx = vp.x + vp.w / 2, cy = vp.y + vp.h / 2;
    ctx.save(); ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip();
    // reticle
    var r = s * (1.7 - p.zoom * 0.6);
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,255,255,.9)";
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.moveTo(cx - r * 1.7, cy); ctx.lineTo(cx - r * 0.5, cy); ctx.moveTo(cx + r * 0.5, cy); ctx.lineTo(cx + r * 1.7, cy);
    ctx.moveTo(cx, cy - r * 1.7); ctx.lineTo(cx, cy - r * 0.5); ctx.moveTo(cx, cy + r * 0.5); ctx.lineTo(cx, cy + r * 1.7); ctx.stroke();
    ctx.fillStyle = "#ff7a59"; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, 6.283); ctx.fill();
    // score box
    ctx.fillStyle = "rgba(10,20,30,.78)"; ctx.fillRect(vp.x + s * 0.7, vp.y + s * 0.7, s * 12.5, s * 3.4);
    ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = "800 " + s * 1.8 + "px system-ui,sans-serif";
    ctx.fillText(p.score + " pts", vp.x + s * 1.4, vp.y + s * 2.1);
    ctx.font = "600 " + s * 0.95 + "px system-ui,sans-serif"; ctx.fillStyle = "#9cd0ff";
    ctx.fillText((this.G.mode === 2 ? p.name + "   " : "") + "Arrow " + Math.min(p.shot + (p.done ? 0 : 1), ARROWS) + "/" + ARROWS + "   " + this.dist(p) + " m", vp.x + s * 1.4, vp.y + s * 3.55);
    // wind
    var wx = vp.x + vp.w - s * 7, wy = vp.y + s * 2.4;
    ctx.fillStyle = "rgba(10,20,30,.78)"; ctx.fillRect(wx - s * 0.7, wy - s * 1.7, s * 7, s * 3.4);
    ctx.font = "600 " + s * 0.9 + "px system-ui,sans-serif"; ctx.fillStyle = "#9cd0ff"; ctx.textAlign = "left"; ctx.fillText("WIND", wx, wy - s * 0.9);
    var ww = p.wind / 1.6, ax0 = wx + s * 1.6, len = Math.abs(ww) * s * 2.6;
    ctx.strokeStyle = "#ffd24a"; ctx.fillStyle = "#ffd24a"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(ax0, wy + s * 0.5); ctx.lineTo(ax0 + Math.sign(ww) * len, wy + s * 0.5); ctx.stroke();
    ctx.beginPath(); var tx = ax0 + Math.sign(ww) * len, dr = Math.sign(ww) || 1;
    ctx.moveTo(tx + dr * s * 0.5, wy + s * 0.5); ctx.lineTo(tx - dr * s * 0.1, wy + s * 0.5 - s * 0.4); ctx.lineTo(tx - dr * s * 0.1, wy + s * 0.5 + s * 0.4); ctx.fill();
    // draw + breath bars
    var bw = Math.min(vp.w * 0.4, s * 16), bx = cx - bw / 2, by = vp.y + vp.h - s * 2.2;
    ctx.fillStyle = "rgba(10,20,30,.7)"; ctx.fillRect(bx, by, bw, s * 0.8);
    ctx.fillStyle = p.draw >= 0.98 ? "#7fe0c0" : "#ffb04a"; ctx.fillRect(bx, by, bw * p.draw, s * 0.8);
    ctx.fillStyle = "rgba(10,20,30,.7)"; ctx.fillRect(bx, by + s * 1.0, bw, s * 0.45);
    ctx.fillStyle = "#6bb8ff"; ctx.fillRect(bx, by + s * 1.0, bw * p.breath, s * 0.45);
    ctx.font = "600 " + s * 0.85 + "px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fff";
    ctx.fillText(p.done ? "Done" : p.drawing ? (p.draw >= 0.98 ? "Release to shoot" : "Drawing...") : "Hold A to draw. Hold B to steady.", cx, by - s * 0.9);
    if (p.msg.life > 0) {
      ctx.globalAlpha = Math.min(1, p.msg.life * 2); ctx.font = "800 " + s * 3 + "px system-ui,sans-serif";
      ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.fillText(p.msg.t, cx + 2, vp.y + vp.h * 0.3 + 3); ctx.fillStyle = "#fff"; ctx.fillText(p.msg.t, cx, vp.y + vp.h * 0.3);
      ctx.font = "600 " + s * 1.2 + "px system-ui,sans-serif"; ctx.fillStyle = "#ffd24a"; ctx.fillText(p.msg.s, cx, vp.y + vp.h * 0.3 + s * 2.4); ctx.globalAlpha = 1;
    }
    ctx.restore();
  };

  L.Archery = Archery;
})();
