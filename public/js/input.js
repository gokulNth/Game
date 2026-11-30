"use strict";
/* Controllers: phones over WebSocket (gyroscope + buttons) and a mouse fallback for player 1.
   Every controller exposes the same fields so the sports do not care where input comes from. */
(function () {
  var E = window.LPS.E, clamp = E.clamp;
  var D2R = Math.PI / 180;
  function now() { return performance.now() / 1000; }
  function wrap180(a) { while (a > 180) a -= 360; while (a < -180) a += 360; return a; }

  function Ctrl(i) {
    this.i = i; this.kind = "none"; this.connected = false;
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.yawVel = 0; this.pitchVel = 0; this.speed = 0;
    this.rawYaw = 0; this.rawPitch = 0; this.refYaw = 0; this.refPitch = 0; this.haveRef = false;
    this.a = false; this.b = false; this.c = false; this.aDown = false; this.aUp = false; this.bDown = false; this.cDown = false;
    this.d = false; this.e = false; this.f = false; this.dDown = false; this.eDown = false; this.fDown = false; this.st = 0;
    this.sens = 1; this.lastT = 0; this.lastSensorT = 0;
    this.sw = { st: 0, t0: 0, peak: 0, pv: 0, yv: 0, last: -9 };
    this.swing = null; this.swingCount = 0;
    this.mx = 0.5; this.my = 0.5; this.touch = false;
  }
  Ctrl.prototype.recenter = function () { this.refYaw = this.rawYaw; this.refPitch = this.rawPitch; this.haveRef = true; this.yaw = 0; this.pitch = 0; };
  Ctrl.prototype.setButtons = function (mask) {
    var a = !!(mask & 1), b = !!(mask & 2), c = !!(mask & 4);
    if (a && !this.a) this.aDown = true;
    if (!a && this.a) this.aUp = true;
    if (b && !this.b) { this.bDown = true; this.recenter(); }
    if (c && !this.c) this.cDown = true;
    var d = !!(mask & 8), e = !!(mask & 16), f = !!(mask & 32);
    if (d && !this.d) this.dDown = true;
    if (e && !this.e) this.eDown = true;
    if (f && !this.f) this.fDown = true;
    this.a = a; this.b = b; this.c = c; this.d = d; this.e = e; this.f = f;
  };
  Ctrl.prototype.endFrame = function () { this.aDown = this.aUp = this.bDown = this.cDown = this.dDown = this.eDown = this.fDown = false; };
  Ctrl.prototype.takeSwing = function () { var s = this.swing; this.swing = null; return s; };
  Ctrl.prototype.fireSwing = function (power, yv, pv) {
    this.swing = { t: now(), power: power, yawVel: yv, pitchVel: pv, yaw: this.yaw, pitch: this.pitch };
    this.swingCount++;
  };
  // speed: angular speed in deg/s. Called for each sensor sample.
  Ctrl.prototype.stepSwing = function (speed) {
    var S = this.sw, t = now(), on = 260 / this.sens, off = 150 / this.sens;
    this.speed = speed;
    if (S.st === 0) {
      if (speed > on && t - S.last > 0.3) { S.st = 1; S.t0 = t; S.peak = speed; S.pv = this.pitchVel; S.yv = this.yawVel; }
    } else if (S.st === 1) {
      if (speed > S.peak) { S.peak = speed; S.pv = this.pitchVel; S.yv = this.yawVel; }
      if (speed < S.peak * 0.75 || t - S.t0 > 0.14) { this.fireSwing(S.peak, S.yv, S.pv); S.st = 2; S.last = t; }
    } else if (S.st === 2) {
      if (speed < off && t - S.last > 0.2) S.st = 0;
    }
  };
  // m: {o:[alpha,beta,gamma], r:[ra,rb,rg], b:mask}
  Ctrl.prototype.onSensor = function (m) {
    var t = now(), dt = this.lastSensorT ? Math.max(0.004, t - this.lastSensorT) : 0.016;
    this.lastSensorT = t; this.connected = true; this.kind = "pad"; this.touch = false;
    if (m.b !== undefined) this.setButtons(m.b);
    if (m.st !== undefined) this.st = clamp(m.st, -1, 1);
    if (!m.o) return;
    var a = m.o[0] * D2R, b = m.o[1] * D2R;
    // direction the top edge of the phone points to, in earth coordinates
    var east = -Math.sin(a) * Math.cos(b), north = Math.cos(a) * Math.cos(b), up = Math.sin(b);
    var yaw = Math.atan2(east, north) / D2R, pitch = Math.asin(clamp(up, -1, 1)) / D2R;
    if (!this.haveRef) { this.rawYaw = yaw; this.rawPitch = pitch; this.recenter(); }
    var dyRaw = wrap180(yaw - this.rawYaw), dpRaw = pitch - this.rawPitch;
    this.rawYaw = yaw; this.rawPitch = pitch;
    var ny = wrap180(yaw - this.refYaw), np = pitch - this.refPitch;
    var k = 0.65;
    var py = this.yaw, pp = this.pitch;
    this.yaw = py + wrap180(ny - py) * k; this.pitch = pp + (np - pp) * k;
    // velocities (ignore the jump when the phone passes through vertical)
    if (Math.abs(dyRaw) < 60) this.yawVel += (dyRaw / dt - this.yawVel) * 0.5;
    this.pitchVel += (dpRaw / dt - this.pitchVel) * 0.5;
    this.roll = clamp(m.o[2] || 0, -90, 90);
    var sp;
    if (m.r) sp = Math.sqrt(m.r[0] * m.r[0] + m.r[1] * m.r[1] + m.r[2] * m.r[2]);
    else sp = Math.sqrt(this.yawVel * this.yawVel + this.pitchVel * this.pitchVel);
    this.stepSwing(sp);
  };

  var Input = { ctrls: [new Ctrl(0), new Ctrl(1)], ws: null, connected: false, listeners: [] };
  Input.on = function (fn) { Input.listeners.push(fn); };
  function emit(ev) { Input.listeners.forEach(function (f) { f(ev); }); }

  Input.send = function (obj) { if (Input.ws && Input.ws.readyState === 1) Input.ws.send(JSON.stringify(obj)); };
  Input.vibrate = function (i, ms) { Input.send({ to: i, t: "vib", ms: ms }); };
  Input.hint = function (i, text) { Input.send({ to: i, t: "ui", text: text }); };

  function connect() {
    var proto = location.protocol === "https:" ? "wss://" : "ws://";
    var ws;
    var key = ""; try { key = sessionStorage.getItem("lps_k") || ""; } catch (e) { /* optional */ }
    try { ws = new WebSocket(proto + location.host + "/ws?role=game" + (key ? "&k=" + key : "")); } catch (e) { setTimeout(connect, 1500); return; }
    Input.ws = ws;
    ws.onopen = function () { Input.connected = true; emit({ t: "server", ok: true }); };
    ws.onclose = function () { Input.connected = false; Input.ctrls.forEach(function (c) { if (c.kind === "pad") { c.connected = false; c.kind = "none"; } }); emit({ t: "server", ok: false }); setTimeout(connect, 1500); };
    ws.onerror = function () { /* handled by onclose */ };
    ws.onmessage = function (e) {
      var m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.t === "hello" && m.key) { Input.key = m.key; try { sessionStorage.setItem("lps_k", m.key); } catch (e) { /* optional */ } emit({ t: "key" }); }
      else if (m.t === "s" && Input.ctrls[m.p]) Input.ctrls[m.p].onSensor(m);
      else if (m.t === "b" && Input.ctrls[m.p]) { var c = Input.ctrls[m.p]; c.kind = "pad"; c.connected = true; c.setButtons(m.b); if (m.st !== undefined) c.st = clamp(m.st, -1, 1); }
      else if (m.t === "join") { var cj = Input.ctrls[m.p]; cj.kind = "pad"; cj.connected = true; cj.haveRef = false; cj.lastSensorT = 0; emit({ t: "join", p: m.p }); }
      else if (m.t === "leave") { var cl = Input.ctrls[m.p]; cl.connected = false; cl.kind = "none"; emit({ t: "leave", p: m.p }); }
    };
  }

  // -------- mouse + keyboard fallback for player 1
  var mouse = { last: 0, vx: 0, vy: 0, px: 0.5, py: 0.5 };
  Input.mouseEnabled = true;
  Input.bindMouse = function (canvas) {
    var c0 = Input.ctrls[0];
    canvas.addEventListener("mousemove", function (e) {
      if (c0.kind === "pad") return;
      var r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, t = now();
      var dt = Math.max(0.008, t - mouse.last);
      mouse.vx = (x - mouse.px) / dt; mouse.vy = (y - mouse.py) / dt; mouse.last = t; mouse.px = x; mouse.py = y;
      c0.yaw = (x - 0.5) * 70; c0.pitch = (0.5 - y) * 40; c0.yawVel = mouse.vx * 70; c0.pitchVel = -mouse.vy * 40;
      c0.connected = true; c0.kind = "mouse"; c0.mx = x; c0.my = y;
    });
    canvas.addEventListener("mousedown", function (e) {
      if (c0.kind === "pad") return;
      c0.kind = "mouse"; c0.connected = true;
      c0.fireSwing(520, clamp(mouse.vx * 70, -600, 600) || 300, clamp(-mouse.vy * 40, -600, 600));
    });
    window.addEventListener("keydown", function (e) {
      if (c0.kind === "pad") return;
      if (e.code === "Space" && !e.repeat) { e.preventDefault(); c0.kind = "mouse"; c0.connected = true; c0.setButtons((c0.b ? 2 : 0) | 1 | (c0.c ? 4 : 0)); }
      if (e.code === "KeyB" && !e.repeat) c0.setButtons((c0.a ? 1 : 0) | 2 | (c0.c ? 4 : 0));
    });
    window.addEventListener("keyup", function (e) {
      if (c0.kind === "pad") return;
      if (e.code === "Space") c0.setButtons((c0.b ? 2 : 0) | (c0.c ? 4 : 0));
      if (e.code === "KeyB") c0.setButtons((c0.a ? 1 : 0) | (c0.c ? 4 : 0));
    });
    canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  };
  // raw keyboard state for the racing game (player 1 without a phone)
  Input.keys = {}; Input.keyHits = {};
  var RACEKEYS = { ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, KeyQ: 1, KeyE: 1, ShiftLeft: 1, ShiftRight: 1, ControlLeft: 1, Space: 1 };
  window.addEventListener("keydown", function (e) { if (RACEKEYS[e.code] && Input.raceKeys && performance.now() - Input.raceKeys < 400) e.preventDefault(); if (!e.repeat) Input.keyHits[e.code] = true; Input.keys[e.code] = true; });
  window.addEventListener("keyup", function (e) { Input.keys[e.code] = false; });
  window.addEventListener("blur", function () { Input.keys = {}; });
  // keyboard aiming for player 1 (arrows or WASD), Enter = swing. Not used in racing, where the arrows steer.
  var kaim = { vx: 0, vy: 0 };
  Input.keyAim = function (dt, racing) {
    var c = Input.ctrls[0], K = Input.keys, H = Input.keyHits;
    if (c.kind === "pad" || c.touch || racing) return;
    var dx = ((K.ArrowRight || K.KeyD) ? 1 : 0) - ((K.ArrowLeft || K.KeyA) ? 1 : 0), dy = ((K.ArrowUp || K.KeyW) ? 1 : 0) - ((K.ArrowDown || K.KeyS) ? 1 : 0);
    if (dx || dy) {
      c.kind = "mouse"; c.connected = true;
      c.yaw = clamp(c.yaw + dx * 60 * dt, -35, 35); c.pitch = clamp(c.pitch + dy * 34 * dt, -20, 20);
      c.yawVel = dx * 220; c.pitchVel = dy * 160;
    } else { c.yawVel *= 0.8; c.pitchVel *= 0.8; }
    if (H.Enter) { c.kind = "mouse"; c.connected = true; c.fireSwing(520, dx ? dx * 360 : (c.yawVel || 300), c.pitchVel); }
    if (H.KeyH && Input.onHolster) Input.onHolster(c);
  };
  Input.setSens = function (s) { Input.ctrls.forEach(function (c) { c.sens = s; }); };
  Input.endFrame = function () { Input.ctrls.forEach(function (c) { c.endFrame(); }); Input.keyHits = {}; };
  Input.now = now;
  Input.connect = connect;
  window.LPS.Input = Input;
})();
