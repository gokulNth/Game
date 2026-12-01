"use strict";
/* Cricket: 1 to 5 overs (6 balls each) per side. Phone swing = bat swing, or bowling arm in two-player. */
(function () {
  var L = window.LPS, E = L.E, clamp = E.clamp, lerp = E.lerp, rnd = E.rnd, part = E.part;
  var BOX = E.mesh.box(), ICO = E.mesh.ico(), CYL = E.mesh.cyl(8, 1), CYL6 = E.mesh.cyl(6, 1);
  var D2R = E.D2R;
  var ZS = -10.06, ZB = 10.06;       // batter stumps / bowler stumps
  var ZBAT = -9.2;                    // where the bat meets the ball
  var G0 = 9.81, BR = 0.1, RAD = 62;
  var BALLS = 6;
  var FIELD = [[-7, -7], [6, -5], [-19, 4], [19, 3], [-30, -18], [31, -16], [-22, 28], [22, 27], [0, 48], [-2, -46], [-40, 6], [40, 8]];
  var KEEPER = [0.1, -13.4];
  var DIFF = [{ sp: [17, 23], line: 0.9, w: [3, 5, 2] }, { sp: [21, 29], line: 0.7, w: [4, 5, 2] }, { sp: [26, 35], line: 0.5, w: [4, 5, 1] }];

  function Cricket(G) {
    this.G = G; this.sky = { top: "#4a98dc", haze: "#d4e8f4", ground: "#4e9e4b" };
    this.statBG = []; this.statFG = [];
    this.build();
    this.now = 0; this.inn = 0; this.runs = [0, 0]; this.wk = [0, 0]; this.overs = Math.max(1, Math.min(5, G.overs || 1)); this.maxBalls = BALLS * this.overs; this.maxWk = this.overs + 1; this.balls = this.maxBalls;
    this.over = false; this.msg = { text: "", sub: "", life: 0 };
    this.ball = { x: 0, y: 2, z: 17, vx: 0, vy: 0, vz: 0, bounces: 0, edge: false, t: 0 };
    this.debris = []; this.stumpsDown = 0; this.batAnim = 0; this.batDir = 1; this.armT = -1;
    this.fielders = FIELD.map(function (f) { return { x: f[0], z: f[1], hx: f[0], hz: f[1] }; });
    this.diff = DIFF[G.diff === undefined ? 1 : G.diff];
    this.bowlZ = 22; this.runT = 0; this.last = "";
    this.camLook = 0; this.camLookP = 0; this.trail = [];
    this.nextBall();
  }
  Cricket.prototype.batIdx = function () { return this.G.mode === 1 ? 0 : this.inn; };
  Cricket.prototype.bowlIdx = function () { return 1 - this.batIdx(); };
  Cricket.prototype.humanBat = function () { return this.G.players[this.batIdx()].ctrl; };
  Cricket.prototype.humanBowl = function () { return this.G.mode === 2 ? this.G.players[this.bowlIdx()].ctrl : null; };
  Cricket.prototype.readyText = function () {
    return this.G.mode === 1
      ? ["You bat for " + (this.overs === 1 ? "one over" : this.overs + " overs") + ": " + this.maxBalls + " balls, " + this.maxWk + " wickets.", "Hold the phone like a TV remote, pointing at the screen. Swing it as the ball reaches you.", "Aim left or right to place the shot. Swing upward to loft it. Hit it over the rope for 6."]
      : ["Each player bats for " + (this.overs === 1 ? "one over" : this.overs + " overs") + ", then you swap. Most runs wins.", "Batter: swing the phone as the ball reaches you. Point left or right to place the shot.", "Bowler: press A to run up, then swing your arm. Point left or right for line, up or down for length."];
  };

  Cricket.prototype.build = function () {
    var bg = this.statBG, fg = this.statFG;
    E.addGround(bg, -150, -150, 150, 150, 0, 18, 18, "#4d9f4a", "#58ab53");
    E.addRect(bg, -1.53, -11, 1.53, 11, 0.02, "#c9b27a");
    function line(x0, z0, x1, z1) { var w = 0.04; E.addRect(bg, Math.min(x0, x1) - w, Math.min(z0, z1) - w, Math.max(x0, x1) + w, Math.max(z0, z1) + w, 0.03, "#f4f4ee"); }
    [-1, 1].forEach(function (s) { line(-1.5, s * 8.84, 1.5, s * 8.84); line(-1.5, s * 10.06, 1.5, s * 10.06); line(-1.33, s * 8.84, -1.33, s * 10.06); line(1.33, s * 8.84, 1.33, s * 10.06); });
    // rope
    var N = 72, r0 = RAD, r1 = RAD + 0.5;
    for (var i = 0; i < N; i++) {
      var a = i / N * 6.283185, b = (i + 1) / N * 6.283185;
      E.addQuad(bg, [Math.cos(a) * r0, 0.03, Math.sin(a) * r0], [Math.cos(b) * r0, 0.03, Math.sin(b) * r0], [Math.cos(b) * r1, 0.03, Math.sin(b) * r1], [Math.cos(a) * r1, 0.03, Math.sin(a) * r1], "#f2f2f0", true);
    }
    // stands
    var cols = ["#d94f3a", "#f0b24a", "#3f86d4", "#f4f1e8", "#6dbb78"];
    for (var k = 0; k < 40; k++) {
      var an = k / 40 * 6.283185, rr = RAD + 7, h = 3.2 + (k % 3) * 0.8;
      E.emit(fg, BOX, { p: [Math.cos(an) * rr, h / 2, Math.sin(an) * rr], m: E.rot(-an + 1.5708, 0, 0), s: [9, h, 5], c: E.hex(cols[k % cols.length]), j: 0.2 });
      E.emit(fg, BOX, { p: [Math.cos(an) * (rr + 4), h + 1.2, Math.sin(an) * (rr + 4)], m: E.rot(-an + 1.5708, 0, 0), s: [9, h + 2.4, 4], c: E.hex(cols[(k + 2) % cols.length]), j: 0.2 });
    }
    // sight screens
    E.emit(fg, BOX, { p: [0, 2.6, RAD - 3], s: [12, 5.2, 0.4], c: E.hex("#f4f4f2"), j: 0 });
    E.emit(fg, BOX, { p: [0, 2.6, -RAD + 3], s: [12, 5.2, 0.4], c: E.hex("#f4f4f2"), j: 0 });
    for (var t = 0; t < 16; t++) { var ta = t / 16 * 6.283185 + 0.2; E.tree(fg, Math.cos(ta) * 105, Math.sin(ta) * 105, 9 + (t % 3) * 2, t); }
    [[-50, -50], [50, -50], [-50, 50], [50, 50]].forEach(function (p) {
      E.emit(fg, CYL, { p: [p[0], 14, p[1]], s: [0.8, 28, 0.8], c: E.hex("#8b9099") });
      E.emit(fg, BOX, { p: [p[0], 28.5, p[1]], s: [6, 1.4, 1], c: E.hex("#f2f2d0"), j: 0 });
    });
  };

  Cricket.prototype.stumpParts = function (z, down) {
    var parts = [];
    if (down) return parts;
    [-0.09, 0, 0.09].forEach(function (x) { parts.push(part(CYL6, [x, 0.36, 0], [0.045, 0.72, 0.045], "#e8d9a8")); });
    parts.push(part(BOX, [-0.045, 0.73, 0], [0.09, 0.03, 0.04], "#c43b2e"));
    parts.push(part(BOX, [0.045, 0.73, 0], [0.09, 0.03, 0.04], "#c43b2e"));
    return parts;
  };

  // ---------------------------------------------------------------- deliveries
  Cricket.prototype.nextBall = function () {
    this.state = "wait"; this.t = 0; this.runT = 0; this.hitDone = false; this.armT = -1;
    this.ball.bounces = 0; this.ball.edge = false; this.ball.vx = this.ball.vy = this.ball.vz = 0; this.trail = [];
    this.stumpsDown = 0; this.debris = []; this.batAnim = 0; this.bowlZ = 24;
    this.fielders.forEach(function (f) { f.x = f.hx; f.z = f.hz; });
    this.camLook = 0; this.camLookP = 0;
    var hb = this.humanBowl(), hat = this.humanBat();
    if (hb && hb.kind === "pad") L.Input.hint(hb.i, "Press A to run up, then swing");
    if (hat && hat.kind === "pad") L.Input.hint(hat.i, "Swing as the ball reaches you");
  };
  Cricket.prototype.handPos = function () {
    // where the bowler's hand is (for the ball before release)
    var u = clamp((this.t - 0.0) / 1.0, 0, 1);
    return [0.3, 1.55, this.bowlZ];
  };
  Cricket.prototype.release = function (power, xb, lenB) {
    var b = this.ball, sp = lerp(this.diff.sp[0], this.diff.sp[1], clamp((power - 200) / 700, 0, 1));
    if (this.humanBowl()) sp = lerp(15, 31, clamp((power - 200) / 700, 0, 1));
    var zb = ZS + lenB;
    var x0 = 0.3, y0 = 2.15, z0 = 8.7;
    var d = Math.sqrt((xb - x0) * (xb - x0) + (zb - z0) * (zb - z0)), T = d / sp;
    b.x = x0; b.y = y0; b.z = z0;
    b.vx = (xb - x0) / T; b.vz = (zb - z0) / T; b.vy = (BR - y0 + 0.5 * G0 * T * T) / T;
    b.bounces = 0; this.state = "flight"; this.t = 0; this.armT = 0; this.delivered = { xb: xb, zb: zb, sp: sp };
    this.G.sfx("swish", 0.4); this.trail = [];
  };
  Cricket.prototype.aiDelivery = function () {
    var w = this.diff.w, r = Math.random() * (w[0] + w[1] + w[2]), len;
    if (r < w[0]) len = rnd(2.5, 4.0); else if (r < w[0] + w[1]) len = rnd(5.0, 6.6); else len = rnd(7.4, 9.2);
    if (Math.random() < 0.1) len = rnd(1.0, 2.0);
    var xb = (Math.random() < 0.82 ? rnd(-0.45, 0.45) : rnd(-1.3, 1.3)) * (this.diff.line + 0.4);
    this.release(rnd(380, 820), xb, len);
  };

  // ------------------------------------------------------------------- update
  Cricket.prototype.say = function (t, sub, life) { this.msg.text = t; this.msg.sub = sub || ""; this.msg.life = life || 2.0; };

  Cricket.prototype.update = function (dt) {
    var G = this.G, b = this.ball, self = this;
    this.now += dt; this.t += dt;
    if (this.msg.life > 0) this.msg.life -= dt;
    if (this.batAnim > 0) this.batAnim -= dt;
    if (this.armT >= 0) this.armT += dt;
    var hb = this.humanBowl(), hat = this.humanBat();
    var swb = hat && hat.takeSwing();
    if (swb) { this.batAnim = 0.3; this.batDir = swb.yawVel < 0 ? -1 : 1; G.sfx("swish", 0.3); }
    var swl = hb && hb.takeSwing();

    if (this.state === "wait") {
      this.bowlZ = 24;
      if (hb) { if (hb.aDown) { this.state = "run"; this.t = 0; } }
      else if (this.t > 1.3) { this.state = "run"; this.t = 0; }
    } else if (this.state === "run") {
      var dur = hb ? 1.1 : 1.5, u = clamp(this.t / dur, 0, 1);
      this.bowlZ = lerp(24, 9.2, u * u * (3 - 2 * u));
      if (this.t >= dur) { this.state = "window"; this.t = 0; if (!hb) this.aiDelivery(); }
    } else if (this.state === "window") {
      // only human bowlers get here
      var line = hb ? clamp(hb.yaw / 20, -1, 1) * 1.2 : 0, len = lerp(2, 9, clamp((hb ? hb.pitch + 20 : 25) / 40, 0, 1));
      if (swl) this.release(swl.power, clamp(swl.yaw / 20, -1, 1) * 1.2, lerp(2, 9, clamp((swl.pitch + 20) / 40, 0, 1)));
      else if (this.t > 4) this.release(450, 0, 5.5);
    } else if (this.state === "flight") {
      if (swb && !this.hitDone) this.tryHit(swb);
      this.stepBall(dt, false);
    } else if (this.state === "shot") {
      this.stepBall(dt, true);
    } else if (this.state === "result") {
      if (this.t > 2.4) this.afterResult();
    }
    // wickets debris
    this.debris.forEach(function (d) { d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.wx * dt; if (d.y < 0.03) { d.y = 0.03; d.vy *= -0.3; d.vx *= 0.7; d.vz *= 0.7; } });
    // chasing fielders
    if (this.state === "shot" && this.ball.bounces >= 1) {
      this.fielders.forEach(function (f) {
        var dx = b.x - f.x, dz = b.z - f.z, d = Math.sqrt(dx * dx + dz * dz);
        if (d < 30 && d > 0.5) { f.x += dx / d * 6.5 * dt; f.z += dz / d * 6.5 * dt; }
      });
    }
    // camera look
    var cb = this.camTarget();
    this.camLook += (cb[0] - this.camLook) * Math.min(1, dt * 3.5); this.camLookP += (cb[1] - this.camLookP) * Math.min(1, dt * 3.5);
  };

  Cricket.prototype.camTarget = function () {
    var b = this.ball;
    if (this.state === "flight") { var tx = clamp(Math.atan2(b.x - 0.1, Math.max(3, b.z + 9.9)) * 0.7, -0.4, 0.4); return [tx, clamp(-0.12 - (b.y - 1.5) * 0.02, -0.3, 0.1)]; }
    if (this.state === "shot" || (this.state === "result" && this.lastShot)) {
      var yaw = Math.atan2(b.x - 0, b.z + 9.9), dist = Math.sqrt(b.x * b.x + (b.z + 9.9) * (b.z + 9.9));
      return [clamp(yaw, -2.6, 2.6), clamp(Math.atan2(b.y - 1.6, Math.max(6, dist)) * 0.8 - 0.04, -0.3, 0.6)];
    }
    return [0, -0.08];
  };

  Cricket.prototype.tryHit = function (sw) {
    var b = this.ball, dz = b.z - ZBAT, G = this.G;
    // ball must be in the hitting zone at the moment the swing fires
    if (dz > 3.4 || dz < -2.3) return;
    if (Math.abs(b.x - 0.05) > 0.95 || b.y > 1.9) return;
    var t = clamp((dz - 0.4) / 2.9, -1, 1), q = 1 - Math.abs(t);
    this.hitDone = true;
    var pw = clamp((sw.power - 200) / 700, 0, 1);
    var yaw = clamp(sw.yaw * 1.05 - t * 22, -85, 85), elev = clamp(3 + sw.pitchVel * 0.05 + sw.pitch * 0.5, 0, 52);
    var v = lerp(13, 43, pw) * (0.5 + 0.5 * q);
    var edge = q < 0.16;
    if (edge) { yaw = (Math.random() < 0.5 ? -1 : 1) * rnd(140, 175); v *= 0.55; elev = rnd(5, 28); this.ball.edge = true; }
    var yr = yaw * D2R, er = elev * D2R;
    b.vx = v * Math.cos(er) * Math.sin(yr); b.vz = v * Math.cos(er) * Math.cos(yr); b.vy = v * Math.sin(er);
    b.z = ZBAT; b.y = Math.max(0.25, b.y); b.bounces = 0; b.t = 0;
    this.state = "shot"; this.t = 0; this.lastShot = true; this.armT = -1;
    G.sfx("wood", 0.5 + pw * 0.5); if (this.humanBat()) G.vib(this.humanBat().i, 60);
    this.shotQ = q;
  };

  Cricket.prototype.stepBall = function (dt, shot) {
    var b = this.ball, n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n, self = this;
    for (var i = 0; i < n && (this.state === "flight" || this.state === "shot"); i++) {
      var pz = b.z;
      b.vy -= G0 * h; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; b.t += h;
      if (b.y <= BR && b.vy < 0) {
        b.y = BR; b.bounces++;
        if (Math.abs(b.vy) > 1.8) { b.vy = -b.vy * (shot ? 0.5 : 0.6); b.vx *= shot ? 0.88 : 0.9; b.vz *= shot ? 0.88 : 0.86; if (!shot && b.bounces === 1) { b.vx += rnd(-0.6, 0.6); this.G.sfx("bounce", 0.7); } }
        else { b.vy = 0; }
      }
      if (b.y <= BR + 0.001 && b.vy === 0) { var sp = Math.sqrt(b.vx * b.vx + b.vz * b.vz), dec = (shot ? 3.2 : 3.2) * h; if (sp < dec) { b.vx = b.vz = 0; } else { b.vx -= b.vx / sp * dec; b.vz -= b.vz / sp * dec; } }
      if (!shot) {
        // wickets
        if (pz > ZS && b.z <= ZS && !this.hitDone) {
          if (Math.abs(b.x) <= 0.13 && b.y <= 0.74) { this.bowled(); return; }
        }
        if (b.z < -17 || b.t > 6) { this.endBall(0, "Dot ball", this.hitDone ? "" : "Missed"); return; }
      } else {
        var fx = this.checkField();
        if (fx) return;
      }
    }
    this.trail.push([b.x, b.y, b.z]); if (this.trail.length > 8) this.trail.shift();
  };

  Cricket.prototype.bowled = function () {
    var b = this.ball;
    this.G.sfx("wicket", 0.8);
    for (var i = 0; i < 3; i++) this.debris.push({ x: (i - 1) * 0.09, y: 0.4, z: ZS, vx: rnd(-1.5, 1.5) + b.vx * 0.05, vy: rnd(1, 3), vz: b.vz * 0.15 - rnd(0, 2), rx: 0, wx: rnd(-8, 8) });
    this.stumpsDown = 1;
    this.endBall(-1, "BOWLED!", "Wicket");
  };

  Cricket.prototype.checkField = function () {
    var b = this.ball, i, f, dx, dz, d, G = this.G;
    var rad = Math.sqrt(b.x * b.x + b.z * b.z);
    if (rad >= RAD) { if (b.bounces === 0) this.endBall(6, "SIX!", "Over the rope"); else this.endBall(4, "FOUR!", "To the boundary"); G.sfx("cheer", 0.6); return true; }
    if (b.bounces === 0 && b.t > 0.12) {
      if (this.ball.edge) { dx = b.x - KEEPER[0]; dz = b.z - KEEPER[1]; if (dx * dx + dz * dz < 2.2 && b.y > 0.2 && b.y < 2.4) { if (Math.random() < 0.8) { this.endBall(-1, "CAUGHT BEHIND!", "Wicket"); return true; } } }
      for (i = 0; i < this.fielders.length; i++) {
        f = this.fielders[i]; dx = b.x - f.x; dz = b.z - f.z; d = dx * dx + dz * dz;
        if (d < 2.6 * 2.6 && b.y > 0.2 && b.y < 2.6) {
          if (!f.tried) { f.tried = true; if (Math.random() < 0.9) { this.endBall(-1, "CAUGHT!", "Wicket"); return true; } }
        }
      }
    } else if (b.bounces >= 1 && b.y < 0.9) {
      for (i = 0; i < this.fielders.length; i++) {
        f = this.fielders[i]; dx = b.x - f.x; dz = b.z - f.z;
        if (dx * dx + dz * dz < 1.7 * 1.7) { this.finishGround(); return true; }
      }
    }
    var sp = b.vx * b.vx + b.vz * b.vz;
    if (b.y <= BR + 0.01 && sp < 0.3) { this.finishGround(); return true; }
    if (b.t > 8) { this.finishGround(); return true; }
    return false;
  };
  Cricket.prototype.finishGround = function () {
    var b = this.ball, dist = Math.sqrt(b.x * b.x + (b.z - ZBAT) * (b.z - ZBAT));
    var runs = dist < 9 ? 0 : dist < 24 ? 1 : dist < 40 ? 2 : 3;
    this.endBall(runs, runs === 0 ? "Dot ball" : runs + (runs === 1 ? " run" : " runs"), "Fielded");
  };

  Cricket.prototype.endBall = function (runs, text, sub) {
    var G = this.G;
    if (runs < 0) { this.wk[this.inn]++; if (!this.stumpsDown) G.sfx("wicket", 0.6); }
    else this.runs[this.inn] += runs;
    this.balls--;
    this.say(text, sub, 2.2);
    if (runs >= 4) G.sfx("cheer", 0.6);
    this.state = "result"; this.t = 0;
    var bat = this.humanBat();
    if (bat && bat.kind === "pad") G.vib(bat.i, runs < 0 ? 150 : 30);
  };

  Cricket.prototype.afterResult = function () {
    var G = this.G;
    this.lastShot = false;
    var inningsOver = this.balls <= 0 || this.wk[this.inn] >= this.maxWk;
    if (!inningsOver) { this.nextBall(); return; }
    if (G.mode === 1 || this.inn === 1) { this.over = true; G.finish(this.resultObj()); this.state = "over"; return; }
    this.inn = 1; this.balls = this.maxBalls;
    this.say("Innings break", G.players[1].name + " bats next. Target: " + (this.runs[0] + 1), 3);
    this.nextBall(); this.state = "wait"; this.t = -1.5;
  };

  Cricket.prototype.resultObj = function () {
    var G = this.G, r = this.runs, lines;
    if (G.mode === 1) {
      var rating = r[0] >= 30 ? "Superb innings!" : r[0] >= 18 ? "Great knock." : r[0] >= 8 ? "Solid effort." : "Keep practicing.";
      return { title: r[0] + " runs", lines: [this.wk[0] + " wicket" + (this.wk[0] === 1 ? "" : "s") + " lost", rating], win: true };
    }
    var title = r[0] === r[1] ? "It's a tie" : (r[0] > r[1] ? G.players[0].name : G.players[1].name) + " wins!";
    lines = [G.players[0].name + ": " + r[0] + " runs (" + this.wk[0] + " out)", G.players[1].name + ": " + r[1] + " runs (" + this.wk[1] + " out)"];
    return { title: title, lines: lines, win: true };
  };

  // ------------------------------------------------------------------ render
  Cricket.prototype.camBat = function () {
    return { x: 0.0, y: 1.62, z: -9.85, yaw: this.camLook, pitch: -0.1 + this.camLookP, fov: 70 };
  };
  Cricket.prototype.camBowl = function () {
    var u = this.state === "run" ? clamp(this.t / 1.1, 0, 1) : 0;
    var z = (this.state === "wait") ? 22 : this.bowlZ, bob = this.state === "run" ? Math.sin(this.t * 14) * 0.04 : 0;
    var hb = this.humanBowl(), look = 0;
    return { x: 0.3, y: 1.85 + bob, z: Math.min(z, 22), yaw: Math.PI + (hb ? clamp(hb.yaw * D2R * 0.15, -0.2, 0.2) : 0), pitch: -0.11, fov: 62 };
  };

  Cricket.prototype.buildDyn = function (dyn, dynBG) {
    var b = this.ball, self = this, i, f;
    // stumps
    E.emitGroup(dyn, this.stumpParts(ZS, this.stumpsDown), null, [0, 0, ZS], { seed: 3 });
    E.emitGroup(dyn, this.stumpParts(ZB, false), null, [0, 0, ZB], { seed: 5 });
    this.debris.forEach(function (d) { E.emit(dyn, BOX, { p: [d.x, d.y, d.z], m: E.rot(0, d.rx, 0.3), s: [0.05, 0.5, 0.05], c: E.hex("#e8d9a8") }); });
    // fielders and keeper
    for (i = 0; i < this.fielders.length; i++) {
      f = this.fielders[i];
      var face = Math.atan2(b.x - f.x, b.z - f.z);
      E.figure(dyn, { x: f.x, z: f.z, yaw: this.state === "shot" || this.state === "flight" ? face : Math.atan2(0 - f.x, 0 - f.z), shirt: "#f2f2f2", pants: "#e6e6e6", cap: "#2e5aa8", armPitch: -0.2, scale: 1, walk: self.state === "shot" && b.bounces ? self.now * 10 : 0 });
    }
    E.figure(dyn, { x: KEEPER[0], z: KEEPER[1], yaw: 0, shirt: "#f2f2f2", pants: "#e6e6e6", cap: "#c43b2e", armPitch: 0.5 });
    // batter figure (hidden in own view)
    var bi = this.batIdx(), wi = this.bowlIdx();
    var sweep = this.batAnim > 0 ? (1 - this.batAnim / 0.3) * 2.2 - 1.1 : 0.0;
    var bf = E.figure(dyn, { x: 0.15, z: -9.35, yaw: 0, own: bi, shirt: "#2a5db0", pants: "#f0f0f0", cap: "#2a5db0", armYaw: -0.2 + sweep * this.batDir * 0.8, armPitch: -0.9 });
    E.emitGroup(dyn, this.batParts(), E.mul3(bf.armM, E.rot(0, 0, 0)), bf.p, { own: bi, seed: 11 });
    // bowler figure (AI, or mirror of the human bowler)
    var z = this.state === "wait" ? 24 : this.bowlZ, run = this.state === "run" || this.state === "window" || this.state === "flight";
    var rel = this.state === "flight" || this.state === "shot" || this.state === "result" ? this.armT : -1;
    var armP = rel >= 0 ? clamp(1.7 - rel * 4.2, -1.6, 1.7) : (this.state === "window" ? 1.6 : -0.3);
    var bwl = E.figure(dyn, { x: 0.3, z: z, yaw: Math.PI, own: wi, shirt: "#d94f3a", pants: "#f0f0f0", cap: "#d94f3a", armPitch: armP, walk: this.state === "run" ? this.now * 12 : 0, y: 0 });
    if (this.state === "wait" || this.state === "run" || this.state === "window") E.emit(dyn, ICO, { p: bwl.p, s: 0.16, c: E.hex("#c4261f"), own: wi });
    // ball
    if (this.state === "flight" || this.state === "shot" || (this.state === "result" && this.lastShot)) {
      if (b.y > 0.05) E.emit(dynBG, E.mesh.disk(8), { p: [b.x, 0.04, b.z], s: [0.35, 1, 0.35], c: [0, 0, 0], a: 0.3 });
      E.emit(dyn, ICO, { p: [b.x, b.y, b.z], s: 0.26, c: E.hex("#d93a2b"), j: 0.1 });
    }
  };
  var BATP = null;
  Cricket.prototype.batParts = function () {
    return BATP || (BATP = [
      part(CYL, [0, 0, 0.12], [0.04, 0.04, 0.3], "#222"),
      part(BOX, [0, 0, 0.62], [0.1, 0.035, 0.7], "#e2c28a"),
      part(BOX, [0, 0.02, 0.5], [0.11, 0.02, 0.4], "#cfae76")
    ]);
  };

  Cricket.prototype.viewBat = function (out, ctrl, cam, idx) {
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var F = [sy * cp, sp, cy * cp], R = [cy, 0, -sy], U = [-sy * sp, cp, -cy * sp];
    var piv = [cam.x + R[0] * 0.36 + U[0] * -0.42 + F[0] * 0.8, cam.y + R[1] * 0.36 + U[1] * -0.42 + F[1] * 0.8, cam.z + R[2] * 0.36 + U[2] * -0.42 + F[2] * 0.8];
    var aimYaw = ctrl.yaw * D2R, aimPitch = ctrl.pitch * D2R, roll = ctrl.roll * D2R;
    var u = this.batAnim > 0 ? 1 - this.batAnim / 0.3 : 0, sw = this.batAnim > 0 ? (u * 2.6 - 1.3) * this.batDir : 0;
    var yawR = cam.yaw + clamp(aimYaw * 1.2, -1.2, 1.2) + sw, pitchR = cam.pitch + 0.55 + clamp(aimPitch, -0.9, 0.9) * 0.9 + (this.batAnim > 0 ? Math.sin(u * 3.14) * 0.5 : 0);
    var Mr = E.rot(yawR, pitchR, roll * 0.5);
    E.emitGroup(out, this.batParts(), Mr, piv, { seed: 21, scale: 1.0 });
    E.emit(out, ICO, { p: piv, s: 0.1, c: E.hex("#e0a97c") });
    var back = E.apply(Mr, 0, 0, -0.2);
    E.emit(out, BOX, { p: [piv[0] + back[0], piv[1] + back[1], piv[2] + back[2]], m: Mr, s: [0.06, 0.06, 0.25], c: E.hex("#2a5db0") });
  };
  Cricket.prototype.viewBowl = function (out, ctrl, cam) {
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var F = [sy * cp, sp, cy * cp], R = [cy, 0, -sy], U = [-sy * sp, cp, -cy * sp];
    var rel = this.armT >= 0 ? this.armT : -1;
    var lift = this.state === "window" ? 0.35 : rel >= 0 ? clamp(0.35 - rel * 1.3, -0.3, 0.35) : 0;
    var piv = [cam.x + R[0] * 0.35 + U[0] * (-0.38 + lift) + F[0] * 0.65, cam.y + R[1] * 0.35 + U[1] * (-0.38 + lift) + F[1] * 0.65, cam.z + R[2] * 0.35 + U[2] * (-0.38 + lift) + F[2] * 0.65];
    E.emit(out, BOX, { p: [piv[0] - R[0] * 0.05 - U[0] * 0.25, piv[1] - R[1] * 0.05 - U[1] * 0.25, piv[2] - R[2] * 0.05 - U[2] * 0.25], s: [0.12, 0.5, 0.12], c: E.hex("#e0a97c") });
    E.emit(out, BOX, { p: [piv[0] - R[0] * 0.08 - U[0] * 0.55, piv[1] - R[1] * 0.08 - U[1] * 0.55, piv[2] - R[2] * 0.08 - U[2] * 0.55], s: [0.2, 0.5, 0.2], c: E.hex("#d94f3a") });
    if (this.armT < 0) E.emit(out, ICO, { p: [piv[0] + F[0] * 0.05, piv[1] + F[1] * 0.05 + 0.1, piv[2] + F[2] * 0.05], s: 0.2, c: E.hex("#c4261f") });
  };

  Cricket.prototype.render = function (ctx, W, H) {
    var G = this.G, vps = G.layout(W, H), dyn = [], dynBG = [], i;
    this.buildDyn(dyn, dynBG);
    for (i = 0; i < vps.length; i++) {
      var batting = i === this.batIdx(), cam = batting ? this.camBat() : this.camBowl(), vm = [];
      if (batting) this.viewBat(vm, G.players[i].ctrl, cam, i); else this.viewBowl(vm, G.players[i].ctrl, cam);
      var extra = [];
      if (!batting && this.state === "window") this.aimMarker(extra, G.players[i].ctrl);
      E.drawView(ctx, vps[i], cam, this.sky, [this.statBG, dynBG], [this.statFG, dyn, vm, extra], i);
      this.hud(ctx, vps[i], i, cam, batting);
    }
  };
  Cricket.prototype.aimMarker = function (out, ctrl) {
    var x = clamp(ctrl.yaw / 20, -1, 1) * 1.2, z = ZS + lerp(2, 9, clamp((ctrl.pitch + 20) / 40, 0, 1));
    E.emit(out, E.mesh.disk(10), { p: [x, 0.06, z], s: [0.7, 1, 0.7], c: E.hex("#ffd24a"), a: 0.85 });
  };

  Cricket.prototype.hud = function (ctx, vp, i, cam, batting) {
    var s = Math.max(12, Math.min(vp.w / 40, vp.h / 22)), b = this.ball;
    ctx.save(); ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip();
    ctx.fillStyle = "rgba(10,20,30,.78)"; ctx.fillRect(vp.x + s * 0.7, vp.y + s * 0.7, s * 13.5, s * 3.4);
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.fillStyle = "#fff"; ctx.font = "800 " + s * 1.8 + "px system-ui,sans-serif";
    ctx.fillText(this.runs[this.inn] + " / " + this.wk[this.inn], vp.x + s * 1.4, vp.y + s * 2.1);
    ctx.font = "600 " + s * 0.95 + "px system-ui,sans-serif"; ctx.fillStyle = "#9cd0ff";
    ctx.fillText((this.G.mode === 2 ? this.G.players[this.batIdx()].name + " batting   " : "") + "Balls left " + this.balls + "   Wkts " + this.wk[this.inn] + "/" + this.maxWk, vp.x + s * 1.4, vp.y + s * 3.55);
    // ball marker
    if ((this.state === "flight") && batting) {
      var pr = E.project(cam, vp, b.x, b.y, b.z);
      if (pr && pr[2] > 5) { ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pr[0], pr[1], Math.max(8, 150 / pr[2]), 0, 6.283); ctx.stroke(); }
    }
    if (this.msg.life > 0 && this.msg.text) {
      ctx.globalAlpha = Math.min(1, this.msg.life * 2); ctx.textAlign = "center";
      ctx.font = "800 " + s * 3 + "px system-ui,sans-serif"; ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.fillText(this.msg.text, vp.x + vp.w / 2 + 2, vp.y + vp.h * 0.33 + 3);
      ctx.fillStyle = "#fff"; ctx.fillText(this.msg.text, vp.x + vp.w / 2, vp.y + vp.h * 0.33);
      if (this.msg.sub) { ctx.font = "600 " + s * 1.2 + "px system-ui,sans-serif"; ctx.fillStyle = "#ffd24a"; ctx.fillText(this.msg.sub, vp.x + vp.w / 2, vp.y + vp.h * 0.33 + s * 2.4); }
      ctx.globalAlpha = 1;
    }
    var hint = "";
    if (!batting && this.state === "wait") hint = "Press A to run up";
    else if (!batting && this.state === "window") hint = "Swing your arm to bowl: aim line and length";
    else if (batting && this.state === "wait") hint = this.G.mode === 2 ? "Wait for the bowler" : "Swing as the ball reaches you";
    if (hint) { ctx.textAlign = "center"; ctx.font = "600 " + s * 1.2 + "px system-ui,sans-serif"; ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillText(hint, vp.x + vp.w / 2 + 1, vp.y + vp.h - s * 2.2 + 1); ctx.fillStyle = "#fff"; ctx.fillText(hint, vp.x + vp.w / 2, vp.y + vp.h - s * 2.2); }
    ctx.restore();
  };

  L.Cricket = Cricket;
})();
