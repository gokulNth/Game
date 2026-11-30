"use strict";
/* Zombie Survival. Defend the farm from waves of zombies. Aim with the phone, FIRE with A, reload with D or by flicking
   the phone down and back up, switch guns with E / F. 1 player or co-op (2 players share the barricade). */
(function () {
  var L = window.LPS, E = L.E, Input = L.Input, clamp = E.clamp, lerp = E.lerp, part = E.part, mul3 = E.mul3;
  var BOX = E.mesh.box(), ICO = E.mesh.ico(), CYL = E.mesh.cyl(8, 1), CONE = E.mesh.cyl(8, 0);
  var TAU = Math.PI * 2, D2R = Math.PI / 180, BAR_Z = 6.5, SEC = [[-9, -3], [-3, 3], [3, 9]], EYE = 1.6;
  var GUNS = [
    { id: "pistol", name: "Pistol", mag: 12, res: 120, maxRes: 150, dmg: 14, pel: 1, spread: 0.5, rate: 0.28, reload: 1.3, sfx: "gun", fov: 68 },
    { id: "shotgun", name: "Shotgun", mag: 6, res: 24, maxRes: 42, dmg: 9, pel: 8, spread: 5.5, rate: 0.9, reload: 2.2, sfx: "shotgun", fov: 68 },
    { id: "rifle", name: "Rifle", mag: 5, res: 20, maxRes: 30, dmg: 60, pel: 1, spread: 0.12, rate: 0.8, reload: 1.9, sfx: "rifle", fov: 48 }
  ];
  var ZT = {
    walker: { hp: 40, sp: 1.1, r: 0.4, sc: 1, dmg: 10, atk: 8, score: 10, col: ["#5b7a4a", "#4a4f63"] },
    runner: { hp: 25, sp: 3.2, r: 0.38, sc: 0.95, dmg: 8, atk: 5, score: 15, col: ["#9a8a4a", "#7a3a3a"] },
    brute: { hp: 220, sp: 0.85, r: 0.7, sc: 1.55, dmg: 28, atk: 22, score: 40, col: ["#6a8a5a", "#3a3a44"] },
    spitter: { hp: 35, sp: 1.5, r: 0.4, sc: 1, dmg: 6, atk: 0, score: 25, col: ["#7ac24a", "#4a3a5a"] },
    boss: { hp: 900, sp: 0.95, r: 1.0, sc: 2.3, dmg: 45, atk: 45, score: 300, col: ["#8a3a3a", "#2a2a30"] }
  };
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
  function secOf(x) { return x < -3 ? 0 : x < 3 ? 1 : 2; }

  // ---------------------------------------------------------------- game
  function Zombie(G) {
    this.G = G; this.t = 0; this.nl = G.mode; this.sky = { top: "#070b22", haze: "#2a2f5c", ground: "#1d2a22" };
    this.fx = []; this.zs = []; this.acid = []; this.score = 0; this.wave = 0; this.state = "break"; this.stT = 4; this.queue = []; this.spawnT = 0; this.over = false; this.overT = 0; this.msg = ""; this.msgT = 0;
    this.sec = [100, 100, 100]; this.kills = 0; this.statBG = []; this.statFG = []; this.build(); this.P = [];
    for (var i = 0; i < this.nl; i++) this.P.push({
      i: i, ctrl: G.players[i].ctrl, x: this.nl === 1 ? 0 : (i ? 2.5 : -2.5), hp: 100, down: false, rev: 0, hurt: 0, gi: 0, cd: 0, reload: 0, sw: 0, kick: 0, flash: 0, hm: 0, hmKill: false,
      guns: GUNS.map(function (g) { return { ammo: g.mag, res: g.res }; }), cam: { yaw: 0, pitch: 0 }, ph: [], dip: -9, kills: 0, shots: 0, hits: 0, heads: 0, note: "", noteT: 0
    });
    this.startWave();
  }
  Zombie.prototype.readyText = function () {
    return [this.nl === 1 ? "Survive as many waves as you can. Zombies chew through the barricade, then come for you." : "Co-op: you share the barricade and the score. If one of you falls, the other can keep you alive.",
      "Aim by pointing the phone. A = FIRE. Headshots do double damage.",
      "Reload: press RELOAD (D) or flick the phone down and back up. Switch guns with GUN - / GUN + (E / F).",
      "Pistol: steady and plentiful. Shotgun: close range crowd control. Rifle: slow, strong, zoomed.",
      "Mouse: move to aim, click or Space to fire, R reload, Q / E or 1 2 3 to switch guns."];
  };
  Zombie.prototype.diffK = function () { return [0.8, 1, 1.3][this.G.diff]; };
  Zombie.prototype.startWave = function () {
    var w = ++this.wave, n = Math.round((6 + w * 3) * (this.nl === 2 ? 1.6 : 1)), q = [], i;
    for (i = 0; i < n; i++) {
      var r = Math.random(), t = "walker";
      if (w >= 4 && r < 0.12) t = "brute"; else if (w >= 3 && r < 0.3) t = "spitter"; else if (w >= 2 && r < 0.5) t = "runner";
      q.push(t);
    }
    if (w % 5 === 0) q.push("boss");
    this.queue = q; this.spawnT = 1; this.state = "wave"; this.say("Wave " + w, 2.4);
    this.P.forEach(function (p) { p.noteT = 0; });
    this.G.sfx("bell", 0.5);
  };
  Zombie.prototype.say = function (t, s) { this.msg = t; this.msgT = s || 1.5; };
  Zombie.prototype.alive = function () { return this.zs.filter(function (z) { return z.state !== "dead"; }); };
  Zombie.prototype.spawn = function (type) {
    var d = ZT[type], k = this.diffK(), hpK = type === "boss" ? (this.nl === 2 ? 1.6 : 1) : 1 + (this.wave - 1) * 0.06;
    var z = { type: type, x: E.rnd(-18, 18), z: E.rnd(34, 44), hp: d.hp * k * hpK, r: d.r, sc: d.sc, sp: d.sp * (0.9 + Math.random() * 0.2) * (this.diffK() > 1 ? 1.12 : this.diffK() < 1 ? 0.9 : 1), state: "walk", ph: Math.random() * 10, flash: 0, push: 0, cd: 0.5, acid: 1 + Math.random() * 2, deadT: 0, yaw: Math.PI, col: ZT[type].col, tgt: null };
    z.max = z.hp; this.zs.push(z);
    if (type === "boss") { this.say("A HULKING BRUTE APPROACHES", 2.5); this.G.sfx("boom", 0.4); }
  };
  Zombie.prototype.blood = function (x, y, z, n, col) {
    for (var i = 0; i < n; i++) { var a = Math.random() * TAU; this.fx.push({ x: x, y: y, z: z, vx: Math.cos(a) * 1.5 * Math.random(), vy: Math.random() * 2.5, vz: -Math.random() * 1.5 + (Math.random() - 0.5), life: 0.5 + Math.random() * 0.4, t: 0, col: col || "#7a1c1c", sz: 0.07 + Math.random() * 0.08 }); }
  };
  Zombie.prototype.hurtPlayer = function (p, d) {
    if (p.down || this.over) return;
    p.hp -= d; p.hurt = 0.6; this.G.sfx("hit", 0.6); this.G.vib(p.i, 180);
    if (p.hp <= 0) { p.hp = 0; p.down = true; p.rev = 0; p.reload = 0; this.say(this.nl === 1 ? "You are down" : "P" + (p.i + 1) + " is down", 2); }
  };

  // ---------------------------------------------------------------- shooting
  function rayHit(o, d, z) {
    // returns {t, head} for ray origin o direction d against zombie z (vertical capsule + head sphere), or null
    var sc = z.sc, r = z.r, h = 1.85 * sc, hr = 0.3 * sc, hy = 1.62 * sc, i, best = null;
    var ox = o[0] - z.x, oy = o[1], oz = o[2] - z.z;
    // head
    var cy = hy, bx = ox, by = oy - cy, bz = oz, b = bx * d[0] + by * d[1] + bz * d[2], c = bx * bx + by * by + bz * bz - hr * hr, disc = b * b - c;
    if (disc >= 0) { var t = -b - Math.sqrt(disc); if (t > 0) best = { t: t, head: true }; }
    // body cylinder
    var a = d[0] * d[0] + d[2] * d[2];
    if (a > 1e-8) {
      var bb = ox * d[0] + oz * d[2], cc = ox * ox + oz * oz - r * r, dd = bb * bb - a * cc;
      if (dd >= 0) { var tb = (-bb - Math.sqrt(dd)) / a, yy = oy + d[1] * tb; if (tb > 0 && yy >= 0 && yy <= h && (!best || tb < best.t - 0.4)) best = { t: tb, head: false }; }
    }
    return best;
  }
  Zombie.prototype.shoot = function (p) {
    var G = this.G, g = GUNS[p.gi], st = p.guns[p.gi], self = this, hitAny = false, killed = false;
    st.ammo--; p.cd = g.rate; p.kick = 1; p.flash = 0.07; p.shots++;
    G.sfx(g.sfx, 0.8); G.vib(p.i, g.id === "shotgun" ? 70 : 35);
    var o = [p.x, EYE, 0], zs = this.alive();
    for (var n = 0; n < g.pel; n++) {
      var ang = Math.random() * TAU, rad = Math.sqrt(Math.random()) * g.spread * D2R, y = p.cam.yaw + Math.cos(ang) * rad / Math.max(0.2, Math.cos(p.cam.pitch)), pt = p.cam.pitch + Math.sin(ang) * rad;
      var d = [Math.sin(y) * Math.cos(pt), Math.sin(pt), Math.cos(y) * Math.cos(pt)], bestZ = null, best = null;
      for (var i = 0; i < zs.length; i++) { var hh = rayHit(o, d, zs[i]); if (hh && (!best || hh.t < best.t)) { best = hh; bestZ = zs[i]; } }
      if (bestZ) {
        var dmg = g.dmg * (best.head ? 2.5 : 1); if (g.pel > 1) dmg *= 1 - clamp((best.t - 8) / 14, 0, 0.75);
        bestZ.hp -= dmg; bestZ.flash = 0.08; bestZ.push += g.pel > 1 ? 0.9 : 0.4; hitAny = true; if (best.head) p.heads++;
        self.blood(bestZ.x, best.head ? 1.6 * bestZ.sc : 1.2 * bestZ.sc, bestZ.z - bestZ.r, 3, bestZ.type === "spitter" ? "#7ac24a" : "#7a1c1c");
        if (bestZ.hp <= 0 && bestZ.state !== "dead") { self.kill(bestZ, p, best.head); killed = true; }
      }
    }
    if (hitAny) { p.hits++; p.hm = 0.18; p.hmKill = killed; if (killed) G.sfx("point", 0.2); }
    if (st.ammo <= 0 && st.res > 0 && p.reload <= 0) this.startReload(p);
  };
  Zombie.prototype.kill = function (z, p, head) {
    z.state = "dead"; z.deadT = 0; this.kills++; p.kills++; this.score += ZT[z.type].score + (head ? 10 : 0); this.G.sfx("groan", 0.5);
    this.blood(z.x, 1.2 * z.sc, z.z, 12, z.type === "spitter" ? "#7ac24a" : "#7a1c1c");
    if (z.type === "boss") { this.say("BOSS DOWN!", 2.2); this.G.sfx("win", 0.7); }
  };
  Zombie.prototype.startReload = function (p) {
    var st = p.guns[p.gi], g = GUNS[p.gi];
    if (p.reload > 0 || p.down || st.ammo >= g.mag || st.res <= 0) return;
    p.reload = g.reload; p.reloadMax = g.reload; this.G.sfx("reload", 0.6); this.G.vib(p.i, 25);
  };
  Zombie.prototype.switchGun = function (p, dir) {
    if (p.down) return; p.gi = (p.gi + dir + GUNS.length) % GUNS.length; p.reload = 0; p.sw = 0.35; p.cd = Math.max(p.cd, 0.25); this.G.sfx("click", 0.5);
  };

  // ---------------------------------------------------------------- update
  Zombie.prototype.readP = function (p, dt) {
    var c = p.ctrl, K = Input.keys, H = Input.keyHits, pad = c.kind === "pad", fire = c.aDown;
    if (c.kind !== "pad") { if (c.takeSwing()) fire = true; } else c.takeSwing();
    var yw = c.yaw * (pad ? 1 : 2.1), pt = c.pitch * (pad ? 1 : 1.4);
    p.cam.yaw = clamp(yw, -75, 75) * D2R; p.cam.pitch = clamp(pt, -30, 32) * D2R; p.rawPitch = c.pitch;
    if (p.down) return;
    var rl = c.dDown, pv = 0, ng = 0;
    if (!pad && p.i === 0) { if (H.KeyR) rl = true; if (H.KeyQ) ng = -1; if (H.KeyE) ng = 1; if (H.Digit1) ng = (0 - p.gi); if (H.Digit2) ng = (1 - p.gi); if (H.Digit3) ng = (2 - p.gi); }
    if (c.eDown) ng = -1; if (c.fDown) ng = 1;
    if (ng) this.switchGun(p, ng);
    if (rl) this.startReload(p);
    // flick reload (phone): drop >35 deg then rise >25 deg
    if (pad) {
      var now = this.t; p.ph.push([now, c.pitch]); while (p.ph.length && now - p.ph[0][0] > 0.6) p.ph.shift();
      var mx = -99, mn = 99, i; for (i = 0; i < p.ph.length; i++) { mx = Math.max(mx, p.ph[i][1]); mn = Math.min(mn, p.ph[i][1]); }
      if (p.dip < 0 && mx - c.pitch > 35) p.dip = now;
      if (p.dip >= 0) { if (c.pitch - mn > 25 && now - p.dip < 0.8) { this.startReload(p); p.dip = -9; p.ph.length = 0; } else if (now - p.dip > 0.9) p.dip = -9; }
    }
    if (fire && p.cd <= 0 && p.reload <= 0 && p.sw <= 0) {
      var st = p.guns[p.gi];
      if (st.ammo > 0) this.shoot(p);
      else { p.cd = 0.3; this.G.sfx("click", 0.5); if (st.res > 0) this.startReload(p); else { p.note = "Out of ammo. Press GUN + / GUN -"; p.noteT = 1.6; } }
    }
  };
  Zombie.prototype.update = function (dt) {
    var G = this.G, self = this; Input.raceKeys = performance.now(); this.t += dt;
    if (this.msgT > 0) this.msgT -= dt;
    this.P.forEach(function (p) {
      if (p.cd > 0) p.cd -= dt; if (p.sw > 0) p.sw -= dt; if (p.kick > 0) p.kick -= dt * 5; if (p.flash > 0) p.flash -= dt; if (p.hm > 0) p.hm -= dt; if (p.hurt > 0) p.hurt -= dt; if (p.noteT > 0) p.noteT -= dt;
      if (p.reload > 0) { p.reload -= dt; if (p.reload <= 0) { var st = p.guns[p.gi], g = GUNS[p.gi], n = Math.min(g.mag - st.ammo, st.res); st.ammo += n; st.res -= n; G.sfx("click", 0.6); } }
      self.readP(p, dt);
      if (p.down) {
        var other = self.P.filter(function (q) { return q !== p && !q.down; }).length;
        if (other) { p.rev += dt; if (p.rev >= 10) { p.down = false; p.hp = 50; p.rev = 0; self.say("P" + (p.i + 1) + " is back up", 1.6); G.sfx("heal", 0.6); } } else p.rev = 0;
      }
    });
    // game over
    if (!this.over && this.P.every(function (p) { return p.down; })) { this.overT += dt; if (this.overT > 2.2) { this.over = true; G.finish(this.resultObj()); } }
    if (this.over) return;
    // waves
    if (this.state === "break") {
      this.stT -= dt;
      if (this.stT <= 0) this.startWave();
    } else {
      this.spawnT -= dt;
      var maxAlive = 14 + 6 * (this.nl - 1) + this.wave;
      if (this.queue.length && this.spawnT <= 0 && this.alive().length < maxAlive) { this.spawn(this.queue.shift()); this.spawnT = E.rnd(0.6, 1.7) / (1 + 0.05 * this.wave); }
      if (!this.queue.length && this.alive().length === 0) {
        this.state = "break"; this.stT = 8; this.say("Wave " + this.wave + " cleared!", 2.5); this.score += 50 * this.wave; G.sfx("win", 0.6);
        for (var s = 0; s < 3; s++) this.sec[s] = Math.min(100, this.sec[s] + 55);
        this.P.forEach(function (p) {
          if (!p.down) p.hp = Math.min(100, p.hp + 45); else if (self.P.some(function (q) { return !q.down; })) { p.down = false; p.hp = 40; p.rev = 0; }
          p.guns[0].res = Math.min(GUNS[0].maxRes, p.guns[0].res + 36); p.guns[1].res = Math.min(GUNS[1].maxRes, p.guns[1].res + 8); p.guns[2].res = Math.min(GUNS[2].maxRes, p.guns[2].res + 6);
          p.note = "Ammo and health restored. Barricade repaired."; p.noteT = 3;
        });
      }
    }
    this.stepZ(dt);
    // acid
    for (var i = this.acid.length - 1; i >= 0; i--) { var a = this.acid[i]; a.t += dt; if (a.t >= a.dur) { if (self.sec[a.sec] > 0) { self.sec[a.sec] = Math.max(0, self.sec[a.sec] - 7); } self.blood(a.tx, 0.6, a.tz, 6, "#7ac24a"); self.acid.splice(i, 1); } }
    for (var k = this.fx.length - 1; k >= 0; k--) { var f = this.fx[k]; f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vy -= 7 * dt; if (f.y < 0.04) { f.y = 0.04; f.vy = 0; f.vx *= 0.5; f.vz *= 0.5; } if (f.t > f.life) this.fx.splice(k, 1); }
    if (this.fx.length > 260) this.fx.splice(0, this.fx.length - 260);
  };
  Zombie.prototype.stepZ = function (dt) {
    var self = this, zs = this.zs, i, j;
    for (i = zs.length - 1; i >= 0; i--) {
      var z = zs[i];
      if (z.state === "dead") { z.deadT += dt; if (z.deadT > 3.2) zs.splice(i, 1); continue; }
      if (z.flash > 0) z.flash -= dt; if (z.cd > 0) z.cd -= dt;
      if (z.push > 0) { z.z += z.push * dt * 3; z.push = Math.max(0, z.push - dt * 5); }
      var sec = secOf(z.x), barUp = this.sec[sec] > 0 && Math.abs(z.x) < 9.2, tx, tz, tgt = null;
      if (z.z > BAR_Z + 1.4 && barUp || Math.abs(z.x) > 9.2 && z.z > BAR_Z) { tx = clamp(z.x, -8.6, 8.6); tz = BAR_Z + 0.9; }
      else if (barUp && z.z > BAR_Z + 0.6) { tx = z.x; tz = BAR_Z + 0.9; }
      else {
        var bd = 1e9; this.P.forEach(function (p) { if (p.down) return; var d = Math.hypot(p.x - z.x, 0.5 - z.z); if (d < bd) { bd = d; tgt = p; } });
        if (tgt) { tx = tgt.x; tz = 0.5; } else { tx = z.x; tz = 0; }
      }
      var dx = tx - z.x, dz = tz - z.z, dist = Math.hypot(dx, dz) || 1;
      z.yaw = Math.atan2(dx, dz); var sp = z.sp, atk = false;
      if (z.type === "spitter" && barUp && z.z < 24 && z.z > BAR_Z + 8) {
        sp = 0; z.acid -= dt;
        if (z.acid <= 0) { z.acid = E.rnd(2.2, 3.4); this.acid.push({ sx: z.x, sz: z.z, tx: E.rnd(-1, 1) + z.x, tz: BAR_Z + 0.5, t: 0, dur: 1.1, sec: secOf(z.x) }); this.G.sfx("squeal", 0.3); }
      }
      if (barUp && z.z <= BAR_Z + 1.0 && z.type !== "spitter") { atk = true; z.state = "atkB"; if (this.sec[sec] > 0) this.sec[sec] = Math.max(0, this.sec[sec] - ZT[z.type].atk * dt); if (Math.random() < dt * 0.4) this.G.sfx("wood", 0.35); sp = 0; }
      else if (tgt && dist < 0.9 + z.r) { atk = true; z.state = "atkP"; sp = 0; if (z.cd <= 0) { z.cd = 1.0; this.hurtPlayer(tgt, ZT[z.type].dmg); } }
      else z.state = "walk";
      if (z.type === "spitter" && barUp && z.z <= BAR_Z + 1.0) { z.state = "walk"; }
      if (sp > 0) { z.x += dx / dist * sp * dt; z.z += dz / dist * sp * dt; z.ph += dt * sp * 3.2; } else z.ph += dt * 0.5;
      if (barUp && z.z < BAR_Z + 0.9 && z.z > BAR_Z - 0.4) z.z = BAR_Z + 0.9;
      if (Math.random() < dt * 0.05) this.G.sfx("groan", 0.12);
    }
    for (i = 0; i < zs.length; i++) for (j = i + 1; j < zs.length; j++) {
      var a = zs[i], b = zs[j]; if (a.state === "dead" || b.state === "dead") continue;
      var ex = b.x - a.x, ez = b.z - a.z, d2 = ex * ex + ez * ez, m = (a.r + b.r) * 0.85;
      if (d2 < m * m && d2 > 1e-6) { var d = Math.sqrt(d2), p = (m - d) * 0.5; ex /= d; ez /= d; a.x -= ex * p; a.z -= ez * p; b.x += ex * p; b.z += ez * p; }
    }
  };
  Zombie.prototype.resultObj = function () {
    var w = Math.max(0, this.wave - 1), acc = 0, shots = 0, hits = 0, heads = 0;
    this.P.forEach(function (p) { shots += p.shots; hits += p.hits; heads += p.heads; });
    acc = shots ? Math.round(hits / shots * 100) : 0;
    var lines = ["Score " + this.score, "Zombies killed: " + this.kills + ", headshots: " + heads, "Accuracy " + acc + "%"];
    if (this.nl === 2) lines.push("P1 kills " + this.P[0].kills + ", P2 kills " + this.P[1].kills);
    return { title: w === 0 ? "Overrun on wave 1" : "Survived " + w + (w === 1 ? " wave" : " waves"), lines: lines, win: w >= 5 };
  };

  // ---------------------------------------------------------------- scene
  Zombie.prototype.build = function () {
    var bg = this.statBG, fg = this.statFG, i;
    E.addGround(bg, -120, -40, 120, 140, 0, 20, 20, "#2d3f30", "#2a3b2d");
    E.addRect(bg, -2.2, -20, 2.2, 140, 0.02, "#4a4136"); E.addRect(bg, -11, BAR_Z - 0.8, 11, BAR_Z + 0.8, 0.025, "#3b3228");
    // barricade posts and fence ends
    for (i = -5; i <= 5; i++) E.emit(fg, BOX, { p: [i * 1.8, 0.5, BAR_Z + 0.35], s: [0.2, 1.0, 0.2], c: E.hex("#4a3320") });
    for (i = 0; i < 6; i++) { var fx = (i < 3 ? -1 : 1) * (11 + (i % 3) * 2.4); E.emit(fg, BOX, { p: [fx, 0.6, BAR_Z + 0.2], s: [0.18, 1.2, 0.18], c: E.hex("#4a3320") }); E.emit(fg, BOX, { p: [fx + (fx < 0 ? 1.2 : -1.2), 0.9, BAR_Z + 0.2], s: [2.4, 0.12, 0.1], c: E.hex("#5a4228") }); }
    // lamp posts
    [-9.8, 9.8].forEach(function (x) { E.emit(fg, CYL, { p: [x, 2, BAR_Z - 0.8], s: [0.18, 4, 0.18], c: E.hex("#3a3a40") }); E.emit(fg, ICO, { p: [x, 4.2, BAR_Z - 0.8], s: 0.7, c: E.hex("#ffd98a"), j: 0 }); });
    // farmhouse behind the players
    E.emit(fg, BOX, { p: [0, 2.2, -14], s: [12, 4.4, 8], c: E.hex("#6b3a2a"), j: 0.06 }); E.emit(fg, CONE, { p: [0, 5.8, -14], s: [15, 3, 11], c: E.hex("#3a2a2a"), j: 0.05 });
    E.emit(fg, BOX, { p: [0, 1.1, -9.9], s: [1.2, 2.2, 0.15], c: E.hex("#2a1a12"), j: 0 }); E.emit(fg, BOX, { p: [-3, 2.2, -9.9], s: [1.3, 1.1, 0.15], c: E.hex("#ffcf6a"), j: 0, ds: true }); E.emit(fg, BOX, { p: [3, 2.2, -9.9], s: [1.3, 1.1, 0.15], c: E.hex("#ffcf6a"), j: 0, ds: true });
    // barn, silo, windmill, trees
    E.emit(fg, BOX, { p: [-22, 3.2, 16], s: [9, 6.4, 12], c: E.hex("#7a2a2a"), j: 0.06 }); E.emit(fg, CONE, { p: [-22, 8, 16], s: [11, 3.4, 14], c: E.hex("#3a2a2a"), j: 0.05 });
    E.emit(fg, CYL, { p: [-30, 5, 14], s: [3.2, 10, 3.2], c: E.hex("#9a9aa6"), j: 0.04 }); E.emit(fg, CONE, { p: [-30, 11, 14], s: [3.6, 2, 3.6], c: E.hex("#555560") });
    E.emit(fg, BOX, { p: [26, 4, 20], s: [0.5, 8, 0.5], c: E.hex("#4a4a50") }); for (i = 0; i < 4; i++) E.emit(fg, BOX, { p: [26, 8, 20], m: E.rot(0, 0, i * Math.PI / 2 + 0.4), s: [0.2, 5, 0.1], c: E.hex("#bbb"), j: 0 });
    for (i = 0; i < 14; i++) { var a = i * 2.4, r = 22 + (i * 7) % 20; E.tree(fg, Math.cos(a) * r * 1.4, 20 + Math.abs(Math.sin(a)) * r * 1.2, 7 + (i % 3) * 2, i); }
    // corn rows
    for (var row = 0; row < 4; row++) for (i = 0; i < 16; i++) { var cx = (row < 2 ? -1 : 1) * (13 + row % 2 * 2.2) + (i % 2) * 0.4, cz = 8 + i * 1.5; E.emit(fg, CYL, { p: [cx, 1.1, cz], s: [0.25, 2.2, 0.25], c: E.hex(i % 3 ? "#8a8a3a" : "#6e7a3a"), j: 0.1 }); }
    // moon and stars
    E.emit(fg, ICO, { p: [-50, 70, 150], s: 22, c: E.hex("#f2efd8"), j: 0 });
    for (i = 0; i < 70; i++) { var sa = (i * 137.5) % 360 * D2R, se = 0.25 + ((i * 53) % 100) / 100 * 0.9; E.emit(fg, ICO, { p: [Math.sin(sa) * 190, 190 * Math.sin(se), Math.cos(sa) * 190], s: 0.9 + (i % 3) * 0.5, c: E.hex("#ffffff"), j: 0, ds: true }); }
  };

  // ---------------------------------------------------------------- rendering
  Zombie.prototype.zomb = function (out, z) {
    var d = ZT[z.type], sc = z.sc, wh = z.flash > 0, c = function (k) { return wh ? "#ffffff" : k; }, sw = Math.sin(z.ph) * 0.45, dead = z.state === "dead";
    var skin = c(d.col[0]), cloth = c(d.col[1]), lean = z.type === "runner" ? 0.35 : 0.12, atk = z.state !== "walk" ? Math.sin(this.t * 9 + z.ph) * 0.4 : 0;
    var parts = [
      part(BOX, [0.14, 0.45, 0], [0.18, 0.9, 0.2], cloth, E.rot(0, sw, 0), { j: 0.08 }), part(BOX, [-0.14, 0.45, 0], [0.18, 0.9, 0.2], cloth, E.rot(0, -sw, 0), { j: 0.08 }),
      part(BOX, [0, 1.2, 0.04], [0.52, 0.66, 0.3], cloth, E.rot(0, -lean, 0)),
      part(ICO, [0, 1.7, 0.12 + lean * 0.4], 0.38, skin), part(BOX, [0, 1.58, 0.28 + lean * 0.4], [0.2, 0.08, 0.06], "#5a1010", null, { j: 0 }),
      part(BOX, [0.31, 1.35, 0.32], [0.12, 0.12, 0.6 + atk * 0.2], skin, E.rot(0, 0.15 + atk * 0.4, 0)), part(BOX, [-0.31, 1.35, 0.32], [0.12, 0.12, 0.6 - atk * 0.2], skin, E.rot(0, 0.15 - atk * 0.4, 0))
    ];
    if (z.type === "spitter") parts.push(part(ICO, [0, 1.0, 0.18], 0.7, c("#9ad45a")));
    if (z.type === "brute") parts.push(part(BOX, [0, 1.45, 0], [0.95, 0.5, 0.45], cloth));
    if (z.type === "boss") { parts.push(part(BOX, [0, 1.45, 0], [1.0, 0.55, 0.5], cloth)); parts.push(part(CONE, [0.18, 2.05, 0.1], [0.12, 0.35, 0.12], "#e8e0c8")); parts.push(part(CONE, [-0.18, 2.05, 0.1], [0.12, 0.35, 0.12], "#e8e0c8")); }
    parts.push(part(ICO, [0.08, 1.74, 0.3 + lean * 0.4], 0.06, wh ? "#fff" : "#ff3a2a", null, { j: 0 })); parts.push(part(ICO, [-0.08, 1.74, 0.3 + lean * 0.4], 0.06, wh ? "#fff" : "#ff3a2a", null, { j: 0 }));
    var fall = dead ? Math.min(1, z.deadT / 0.5) : 0, sink = dead ? Math.max(0, z.deadT - 2.2) * 0.9 : 0;
    parts.forEach(function (q) { q.p = [q.p[0] * sc, q.p[1] * sc, q.p[2] * sc]; q.s = typeof q.s === "number" ? q.s * sc : [q.s[0] * sc, q.s[1] * sc, q.s[2] * sc]; });
    E.emitGroup(out, parts, E.rot(z.yaw, -fall * 1.5, 0), [z.x, (dead ? 0.15 * sc : 0) - sink, z.z], { seed: Math.floor(z.ph * 5) });
  };
  Zombie.prototype.dyn = function (out) {
    var self = this;
    this.zs.forEach(function (z) { if (z.z < 120) self.zomb(out, z); });
    // barricade
    for (var s = 0; s < 3; s++) {
      var x0 = SEC[s][0], x1 = SEC[s][1], hp = this.sec[s], n = Math.ceil(hp / 100 * 4 - 0.001), cx = (x0 + x1) / 2;
      for (var k = 0; k < n; k++) E.emit(out, BOX, { p: [cx + Math.sin(k * 2.1) * 0.08, 0.17 + k * 0.2, BAR_Z + (k % 2) * 0.06], m: E.rot(0, 0, Math.sin(k * 3 + s) * 0.03), s: [x1 - x0 - 0.15, 0.17, 0.12], c: E.hex(k % 2 ? "#7a5530" : "#8a6238"), j: 0.1 });
      if (n === 0) { E.emit(out, BOX, { p: [cx - 1, 0.1, BAR_Z + 0.4], m: E.rot(0.5, 0, 0.1), s: [1.4, 0.12, 0.14], c: E.hex("#6a4a2a") }); E.emit(out, BOX, { p: [cx + 1.1, 0.1, BAR_Z - 0.3], m: E.rot(-0.3, 0, 0), s: [1.2, 0.12, 0.14], c: E.hex("#6a4a2a") }); }
    }
    this.acid.forEach(function (a) { var u = a.t / a.dur; E.emit(out, ICO, { p: [lerp(a.sx, a.tx, u), 1 + Math.sin(u * Math.PI) * 4, lerp(a.sz, a.tz, u)], s: 0.4, c: E.hex("#9bf04a"), j: 0, ds: true }); });
    this.fx.forEach(function (f) { var k = 1 - f.t / f.life; E.emit(out, ICO, { p: [f.x, f.y, f.z], s: f.sz * (0.5 + k), c: E.hex(f.col), a: Math.max(0.2, k), ds: true, j: 0 }); });
  };
  Zombie.prototype.camFor = function (p) {
    var f = p.down ? 1 : 0, kick = Math.max(0, p.kick) * 0.012, sh = p.hurt > 0 ? Math.sin(this.t * 60) * 0.015 * p.hurt : 0;
    return { x: p.x + sh, y: EYE - f * 0.9, z: 0, yaw: p.cam.yaw, pitch: p.cam.pitch + kick - f * 0.3, roll: f * 0.5, fov: GUNS[p.gi].fov };
  };
  Zombie.prototype.viewmodel = function (out, p, cam) {
    if (p.down) return;
    var B = camBasis(cam), g = GUNS[p.gi], kick = Math.max(0, p.kick), rl = p.reload > 0 ? Math.sin((1 - p.reload / p.reloadMax) * Math.PI) : 0, sw = p.sw > 0 ? p.sw / 0.35 : 0, bob = Math.sin(this.t * 1.6) * 0.004;
    var dip = rl * 0.45 + sw * 0.5, kz = kick * (g.id === "shotgun" ? 0.12 : 0.06), ky = kick * 0.03;
    var X = g.id === "pistol" ? 0.16 : g.id === "rifle" ? 0.28 : 0.2, Y = (g.id === "rifle" ? -0.3 : -0.22) + bob - dip + ky, Z0 = 0.4 - kz, skin = "#d9a77c", dark = "#26262c";
    if (g.id === "pistol") {
      ctube(out, B, [X, Y + 0.02, Z0 + 0.05], [X - 0.01, Y + 0.02, Z0 + 0.5], 0.07, dark);
      ctube(out, B, [X, Y - 0.02, Z0 + 0.05], [X, Y - 0.15, Z0 - 0.02], 0.06, "#5a3a22");
      E.emit(out, ICO, { p: B.W(X, Y - 0.08, Z0 + 0.05), s: 0.17, c: E.hex(skin), j: 0.05 });
      ctube(out, B, [X + 0.05, Y - 0.12, Z0 - 0.02], [0.55, -0.7, 0.0], 0.13, "#3a4a6a");
      if (p.flash > 0) E.emit(out, ICO, { p: B.W(X, Y + 0.03, Z0 + 0.56), s: 0.24, c: E.hex("#ffe27a"), j: 0 });
    } else if (g.id === "shotgun") {
      ctube(out, B, [X, Y + 0.03, Z0 - 0.1], [X - 0.02, Y + 0.03, Z0 + 0.85], 0.06, dark);
      ctube(out, B, [X, Y - 0.01, Z0 - 0.1], [X - 0.02, Y - 0.01, Z0 + 0.7], 0.055, "#3a3a44");
      ctube(out, B, [X, Y - 0.02, Z0 + 0.3 - rl * 0.1], [X, Y - 0.02, Z0 + 0.55 - rl * 0.1], 0.1, "#6b4426");
      ctube(out, B, [X + 0.02, Y - 0.02, Z0 - 0.3], [X + 0.05, Y - 0.1, Z0 - 0.05], 0.09, "#6b4426");
      E.emit(out, ICO, { p: B.W(X + 0.02, Y - 0.1, Z0 - 0.03), s: 0.16, c: E.hex(skin), j: 0.05 }); E.emit(out, ICO, { p: B.W(X - 0.02, Y - 0.04, Z0 + 0.5 - rl * 0.1), s: 0.16, c: E.hex(skin), j: 0.05 });
      ctube(out, B, [X + 0.05, Y - 0.12, Z0 - 0.05], [0.6, -0.7, 0.0], 0.13, "#3a4a6a");
      if (p.flash > 0) E.emit(out, ICO, { p: B.W(X - 0.02, Y + 0.03, Z0 + 0.95), s: 0.34, c: E.hex("#ffe27a"), j: 0 });
    } else {
      ctube(out, B, [X, Y + 0.03, Z0 - 0.15], [X - 0.02, Y + 0.03, Z0 + 0.95], 0.065, dark);
      ctube(out, B, [X - 0.01, Y + 0.1, Z0 + 0.15], [X - 0.01, Y + 0.1, Z0 + 0.6], 0.06, "#1a1a20");
      ctube(out, B, [X, Y + 0.0, Z0 - 0.45], [X, Y + 0.0, Z0 - 0.1], 0.08, "#6b4426");
      ctube(out, B, [X, Y - 0.02, Z0 + 0.1], [X, Y - 0.12, Z0 + 0.04], 0.05, "#3a3a44");
      E.emit(out, ICO, { p: B.W(X + 0.02, Y - 0.08, Z0 + 0.0), s: 0.16, c: E.hex(skin), j: 0.05 }); E.emit(out, ICO, { p: B.W(X - 0.02, Y - 0.03, Z0 + 0.5), s: 0.16, c: E.hex(skin), j: 0.05 });
      ctube(out, B, [X + 0.05, Y - 0.12, Z0], [0.6, -0.7, 0.0], 0.13, "#3a4a6a");
      if (p.flash > 0) E.emit(out, ICO, { p: B.W(X - 0.02, Y + 0.03, Z0 + 1.02), s: 0.3, c: E.hex("#ffe27a"), j: 0 });
    }
  };
  Zombie.prototype.render = function (ctx, W, H) {
    var G = this.G, vps = G.layout(W, H), self = this; Input.raceKeys = performance.now();
    this.P.forEach(function (p, i) {
      var cam = self.camFor(p), dyn = [], vm = [];
      self.dyn(dyn); self.viewmodel(vm, p, cam);
      var vp = vps[self.nl === 1 ? 0 : i];
      E.drawView(ctx, vp, cam, self.sky, [self.statBG], [self.statFG, dyn], -1, [vm]);
      self.hud(ctx, vp, p);
    });
  };
  Zombie.prototype.hud = function (ctx, vp, p) {
    var s = Math.max(11, Math.min(vp.w / 38, vp.h / 20)), cx = vp.x + vp.w / 2, cy = vp.y + vp.h / 2, F = "system-ui,sans-serif", g = GUNS[p.gi], st = p.guns[p.gi], self = this;
    ctx.save(); ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip(); ctx.textBaseline = "middle";
    function big(t, y, size, col, al) { ctx.textAlign = "center"; ctx.font = "900 " + size + "px " + F; ctx.lineWidth = size * 0.12; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.strokeText(t, cx, y); ctx.fillStyle = col; ctx.fillText(t, cx, y); }
    function bar(x, y, w, h, v, col) { ctx.fillStyle = "rgba(5,8,16,.7)"; ctx.fillRect(x, y, w, h); ctx.fillStyle = col; ctx.fillRect(x, y, w * clamp(v, 0, 1), h); }
    // scope overlay (rifle)
    if (g.id === "rifle" && !p.down) { var gr = ctx.createRadialGradient(cx, cy, vp.h * 0.3, cx, cy, vp.h * 0.42); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.6)"); ctx.fillStyle = gr; ctx.fillRect(vp.x, vp.y, vp.w, vp.h);  }
    // crosshair
    if (!p.down) {
      var r = g.id === "shotgun" ? s * 2.4 : g.id === "rifle" ? s * 0.5 : s * 0.8;
      ctx.strokeStyle = p.reload > 0 ? "rgba(255,210,90,.9)" : "rgba(255,255,255,.9)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
      ctx.moveTo(cx - r - s * 0.7, cy); ctx.lineTo(cx - r * 0.5, cy); ctx.moveTo(cx + r + s * 0.7, cy); ctx.lineTo(cx + r * 0.5, cy); ctx.moveTo(cx, cy - r - s * 0.7); ctx.lineTo(cx, cy - r * 0.5); ctx.moveTo(cx, cy + r + s * 0.7); ctx.lineTo(cx, cy + r * 0.5); ctx.stroke();
      if (g.id === "rifle") { ctx.beginPath(); ctx.moveTo(cx - vp.h * 0.42, cy); ctx.lineTo(cx + vp.h * 0.42, cy); ctx.moveTo(cx, cy - vp.h * 0.42); ctx.lineTo(cx, cy + vp.h * 0.42); ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.lineWidth = 1; ctx.stroke(); }
      if (p.reload > 0) { ctx.strokeStyle = "#ffd24a"; ctx.lineWidth = s * 0.4; ctx.beginPath(); ctx.arc(cx, cy, r + s * 1.6, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.reload / p.reloadMax)); ctx.stroke(); big("Reloading", cy + r + s * 3.4, s * 1.2, "#ffd24a"); }
      else if (st.ammo === 0) { if (Math.sin(this.t * 10) > -0.3) big(st.res > 0 ? "RELOAD" : "NO AMMO", cy + r + s * 3, s * 1.6, "#ff6a5a"); }
      if (p.hm > 0) { ctx.strokeStyle = p.hmKill ? "#ff4a3a" : "#fff"; ctx.lineWidth = 3; var a = s * 0.5, b = s * 1.2; ctx.beginPath(); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { ctx.moveTo(cx + q[0] * a, cy + q[1] * a); ctx.lineTo(cx + q[0] * b, cy + q[1] * b); }); ctx.stroke(); }
    }
    // health
    var bw = Math.min(vp.w * 0.3, s * 12);
    ctx.fillStyle = "rgba(5,8,16,.6)"; ctx.fillRect(vp.x + s * 0.5, vp.y + s * 0.5, bw + s * 1.2, s * (this.nl === 2 ? 4.4 : 2.6));
    bar(vp.x + s * 1.1, vp.y + s * 1.0, bw, s * 1.1, p.hp / 100, p.hp > 35 ? "#e8453c" : "#ff8a3a");
    ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = "700 " + s * 0.8 + "px " + F; ctx.fillText((this.nl === 2 ? "P" + (p.i + 1) + "  " : "") + Math.ceil(p.hp) + " HP", vp.x + s * 1.2, vp.y + s * 2.4);
    if (this.nl === 2) { var q = this.P[1 - p.i]; bar(vp.x + s * 1.1, vp.y + s * 3.2, bw, s * 0.6, q.hp / 100, q.down ? "#888" : "#6ac46a"); ctx.font = "600 " + s * 0.6 + "px " + F; ctx.fillStyle = "#cfe"; ctx.fillText(q.down ? "partner down" : "partner", vp.x + s * 1.2, vp.y + s * 4.15); }
    // wave info
    ctx.fillStyle = "rgba(5,8,16,.6)"; ctx.fillRect(cx - s * 5, vp.y + s * 0.5, s * 10, s * 2.6);
    ctx.textAlign = "center"; ctx.fillStyle = "#ffe2a8"; ctx.font = "800 " + s * 1 + "px " + F; ctx.fillText("WAVE " + this.wave, cx, vp.y + s * 1.4);
    ctx.fillStyle = "#fff"; ctx.font = "600 " + s * 0.8 + "px " + F; ctx.fillText(this.state === "break" ? "Next wave in " + Math.max(0, Math.ceil(this.stT)) : (this.queue.length + this.alive().length) + " zombies left", cx, vp.y + s * 2.5);
    // score
    ctx.textAlign = "right"; ctx.fillStyle = "rgba(5,8,16,.6)"; ctx.fillRect(vp.x + vp.w - s * 8.5, vp.y + s * 0.5, s * 8, s * 2.6); ctx.fillStyle = "#ffd24a"; ctx.font = "800 " + s * 1.1 + "px " + F; ctx.fillText(this.score + "", vp.x + vp.w - s * 1, vp.y + s * 1.4); ctx.fillStyle = "#fff"; ctx.font = "600 " + s * 0.75 + "px " + F; ctx.fillText("kills " + p.kills, vp.x + vp.w - s * 1, vp.y + s * 2.5);
    // ammo + guns
    var tsh = Input.touch && Input.touch.active ? vp.w * 0.36 : 0, ax = vp.x + vp.w - s * 0.8 - tsh, ay = vp.y + vp.h - s * 3.6;
    ctx.textAlign = "right"; ctx.fillStyle = "#fff"; ctx.font = "900 " + s * 3.2 + "px " + F; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 5;
    var res = " / " + st.res; ctx.font = "700 " + s * 1.5 + "px " + F; var rw = ctx.measureText(res).width; ctx.fillStyle = "#cfd6e6"; ctx.fillText(res, ax, ay + s * 0.8);
    ctx.font = "900 " + s * 3.2 + "px " + F; ctx.fillStyle = st.ammo === 0 ? "#ff6a5a" : "#fff"; ctx.strokeText(st.ammo + "", ax - rw, ay); ctx.fillText(st.ammo + "", ax - rw, ay);
    var gw = s * 5.6, gx = vp.x + vp.w - gw * 3 - s * 0.8 - tsh;
    GUNS.forEach(function (gg, n) { var x = gx + n * gw, on = n === p.gi, ss = p.guns[n]; ctx.fillStyle = on ? "rgba(255,210,90,.9)" : "rgba(5,8,16,.65)"; ctx.fillRect(x + 2, vp.y + vp.h - s * 2.3, gw - 4, s * 2); ctx.fillStyle = on ? "#1a1208" : "#fff"; ctx.font = "700 " + s * 0.7 + "px " + F; ctx.textAlign = "center"; ctx.fillText(gg.name, x + gw / 2, vp.y + vp.h - s * 1.65); ctx.font = "600 " + s * 0.62 + "px " + F; ctx.fillText(ss.ammo + "/" + ss.res, x + gw / 2, vp.y + vp.h - s * 0.95); });
    // barricade
    ctx.textAlign = "left"; ctx.fillStyle = "rgba(5,8,16,.6)"; ctx.fillRect(vp.x + s * 0.5, vp.y + vp.h - s * 3.3, s * 12.5, s * 2.8); ctx.fillStyle = "#cfd6e6"; ctx.font = "600 " + s * 0.65 + "px " + F; ctx.fillText("BARRICADE", vp.x + s * 1.1, vp.y + vp.h - s * 2.7);
    for (var k = 0; k < 3; k++) bar(vp.x + s * 1.1 + k * s * 3.8, vp.y + vp.h - s * 1.9, s * 3.5, s * 0.9, this.sec[k] / 100, this.sec[k] > 35 ? "#c99a52" : "#e8453c");
    // overlays
    if (p.hurt > 0) { var vg = ctx.createRadialGradient(cx, cy, vp.h * 0.3, cx, cy, vp.h * 0.85); vg.addColorStop(0, "rgba(200,0,0,0)"); vg.addColorStop(1, "rgba(200,0,0," + Math.min(0.7, p.hurt * 1.2) + ")"); ctx.fillStyle = vg; ctx.fillRect(vp.x, vp.y, vp.w, vp.h); }
    if (p.hp < 30 && !p.down) { ctx.fillStyle = "rgba(160,0,0," + (0.1 + 0.06 * Math.sin(this.t * 5)) + ")"; ctx.fillRect(vp.x, vp.y, vp.w, vp.h); }
    if (p.down) {
      ctx.fillStyle = "rgba(60,0,0,.5)"; ctx.fillRect(vp.x, vp.y, vp.w, vp.h);
      var others = this.P.filter(function (q) { return q !== p && !q.down; }).length;
      big("YOU ARE DOWN", vp.y + vp.h * 0.4, s * 3, "#ff6a5a");
      big(others ? "Your partner is holding on... " + Math.max(0, Math.ceil(10 - p.rev)) : "Game over", vp.y + vp.h * 0.4 + s * 3, s * 1.3, "#fff");
    }
    if (this.msgT > 0 && !p.down) { ctx.globalAlpha = Math.min(1, this.msgT * 2); big(this.msg, vp.y + vp.h * 0.27, s * 2.8, "#ffe2a8"); ctx.globalAlpha = 1; }
    if (p.noteT > 0) { ctx.globalAlpha = Math.min(1, p.noteT); big(p.note, vp.y + vp.h * 0.64, s * 1.1, "#bfe6ff"); ctx.globalAlpha = 1; }
    ctx.restore();
  };

  L.Zombie = Zombie;
})();
