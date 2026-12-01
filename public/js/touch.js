"use strict";
/* On-screen controls: play on a phone or tablet with no second device.
   Drag anywhere to aim, use the on-screen buttons for the rest. Behaves like player 1 with a mouse,
   plus racing buttons and optional tilt steering using the device's own gyroscope. */
(function () {
  var L = window.LPS, Input = L.Input, clamp = L.E.clamp;
  var T = { forced: false, active: false }, root, stage, built = "", held = {}, c0 = Input.ctrls[0], dragId = null, last = { x: 0, y: 0, t: 0 }, down = null;
  var loftOn = false, steerL = false, steerR = false, tilt = { on: false, st: 0, off: 0, raw: 0 }, holstered = true, cfg = null;

  var css = document.createElement("style");
  css.textContent = [
    "#tc{position:fixed;inset:0;z-index:4;touch-action:none;user-select:none;-webkit-user-select:none;display:none;--u:min(1vw,1.75vh)}",
    "#tc .stage{position:absolute;inset:0;touch-action:none}",
    "#tc .b{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:calc(var(--u)*3.2);background:rgba(18,30,38,.55);border:2px solid rgba(255,255,255,.28);color:#fff;font:800 calc(var(--u)*2.6)/1.1 Inter,system-ui,sans-serif;letter-spacing:.03em;touch-action:none;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}",
    "#tc .b small{font-size:calc(var(--u)*1.7);font-weight:600;opacity:.75}",
    "#tc .b.sel{background:rgba(225,140,42,.9);border-color:#fff}",
    "#tc .b.on{background:rgba(255,255,255,.4);transform:scale(.94)}",
    "#tc .b.go{background:rgba(47,174,120,.55);border-color:#4fd39a}#tc .b.red{background:rgba(217,72,60,.55);border-color:#ff7a6e}",
    "#tc .b.blue{background:rgba(61,125,214,.55);border-color:#6aa3f0}#tc .b.amber{background:rgba(225,140,42,.58);border-color:#ffb45a}#tc .b.violet{background:rgba(106,79,224,.58);border-color:#9a85ff}",
    "#tc .b.round{border-radius:50%}#tc .b.pause{background:rgba(0,0,0,.35);font-size:calc(var(--u)*2.2)}",
    "#rot{position:fixed;inset:0;z-index:9;background:#0b1115;color:#eef2f1;display:none;align-items:center;justify-content:center;text-align:center;font:700 20px Inter,system-ui,sans-serif;padding:30px}",
    "body.touch #esc{display:none}"
  ].join("\n");
  document.head.appendChild(css);
  root = document.createElement("div"); root.id = "tc"; stage = document.createElement("div"); stage.className = "stage"; root.appendChild(stage);
  document.body.appendChild(root);
  var rot = document.createElement("div"); rot.id = "rot"; rot.textContent = "Rotate your phone to landscape to play"; document.body.appendChild(rot);

  // [id, label, sub, bit|action, css, class]
  var BTN = {
    pause: ["pause", "II", "", "pause", "top:12%;right:1%;width:calc(var(--u)*6.5);height:calc(var(--u)*6.5)", "pause round"],
    full: ["full", "[ ]", "", "full", "top:12%;left:1%;width:calc(var(--u)*6.5);height:calc(var(--u)*6.5)", "pause round"]
  };
  var U = "calc(var(--u)*";
  function box(r, b, w, h) { return "right:" + r + ";bottom:" + b + ";width:" + w + ";height:" + h; }
  function boxL(l, b, w, h) { return "left:" + l + ";bottom:" + b + ";width:" + w + ";height:" + h; }
  var LAY = {
    aim: { sens: 1, tap: true, b: [["A", "ACTION", "toss / serve", 1, box("3%", "6%", U + "17)", U + "17)"), "go round"], ["S", "SWING", "", "swing", box("3%", "calc(6% + " + U + "19))", U + "13)", U + "13)"), "blue round"]] },
    archery: { sens: 0.5, b: [["A", "DRAW", "hold, release", 1, box("3%", "6%", U + "18)", U + "18)"), "go round"], ["B", "STEADY", "hold", 2, box("calc(3% + " + U + "20))", "6%", U + "13)", U + "13)"), "blue round"]] },
    duel: { sens: 0.8, b: [["A", "FIRE", "", 1, box("3%", "6%", U + "19)", U + "19)"), "red round"], ["H", "HOLSTER", "tap to draw", "holster", boxL("3%", "6%", U + "20)", U + "13)"), "amber"]] },
    wand: { sens: 1, noAim: true, b: [
      ["S", "SHIELD", "25", "sp:shield", box("calc(3% + " + U + "19))", "calc(6% + " + U + "19))", U + "17)", U + "17)"), "blue round"],
      ["F", "FIRE", "30", "sp:fire", box("3%", "calc(6% + " + U + "19))", U + "17)", U + "17)"), "red round"],
      ["B", "BOLT", "20", "sp:bolt", box("calc(3% + " + U + "19))", "6%", U + "17)", U + "17)"), "violet round"],
      ["H", "HEAL", "35", "sp:heal", box("3%", "6%", U + "17)", U + "17)"), "go round"],
      ["L", "<", "dodge", "dg:-1", boxL("3%", "6%", U + "15)", U + "15)"), "amber round"],
      ["R", ">", "dodge", "dg:1", boxL("calc(3% + " + U + "17))", "6%", U + "15)", U + "15)"), "amber round"]] },
    cricket: { sens: 1, noAim: true, shotTap: true, b: [
      ["L", "<", "LEFT", "shot:-1", boxL("3%", "6%", U + "17)", U + "17)"), "blue round"],
      ["C", "^", "STRAIGHT", "shot:0", boxL("calc(3% + " + U + "19))", "6%", U + "17)", U + "17)"), "go round"],
      ["R", ">", "RIGHT", "shot:1", boxL("calc(3% + " + U + "38))", "6%", U + "17)", U + "17)"), "blue round"],
      ["O", "LOFT", "up in the air", "loft", box("3%", "6%", U + "17)", U + "17)"), "amber round"],
      ["A", "RUN UP", "bowling", 1, box("3%", "calc(6% + " + U + "19))", U + "15)", U + "11)"), "red"]] },
    gun: { sens: 0.55, b: [["A", "FIRE", "", 1, box("3%", "6%", U + "19)", U + "19)"), "red round"], ["D", "RELOAD", "", 8, box("calc(3% + " + U + "21))", "6%", U + "13)", U + "13)"), "amber round"], ["E", "GUN -", "", 16, box("calc(3% + " + U + "21))", "calc(6% + " + U + "15))", U + "11)", U + "9)"), "blue"], ["F", "GUN +", "", 32, box("3%", "calc(6% + " + U + "21))", U + "11)", U + "9)"), "blue"]] },
    race: { sens: 0, b: [["L", "<", "", "steerL", boxL("3%", "6%", U + "17)", U + "17)"), "round"], ["R", ">", "", "steerR", boxL("calc(3% + " + U + "19))", "6%", U + "17)", U + "17)"), "round"],
      ["G", "GAS", "", 1, box("2%", "5%", U + "17)", U + "19)"), "go"], ["B", "BRAKE", "", 2, box("calc(2% + " + U + "19))", "5%", U + "14)", U + "13)"), "red"], ["N", "NITRO", "", 32, box("calc(2% + " + U + "35))", "5%", U + "12)", U + "13)"), "amber"],
      ["U", "UP", "gear", 8, box("2%", "calc(5% + " + U + "21))", U + "8.5)", U + "8)"), "blue"], ["W", "DOWN", "gear", 16, box("calc(2% + " + U + "9.5))", "calc(5% + " + U + "21))", U + "8.5)", U + "8)"), "blue"],
      ["T", "TILT", "off", "tilt", boxL("3%", "calc(6% + " + U + "19))", U + "11)", U + "7)"), "pause"]] }
  };

  function mask() { var m = 0; Object.keys(held).forEach(function (k) { if (held[k]) m |= +k; }); return m; }
  function applyMask() { c0.kind = "mouse"; c0.connected = true; c0.touch = true; c0.setButtons(mask()); }
  function layoutFor() { var id = L.G ? L.G.sel : null; return id; }

  function build(layout, key) {
    Array.prototype.slice.call(root.children).forEach(function (n) { if (n !== stage) root.removeChild(n); });
    held = {}; steerL = steerR = false; cfg = LAY[layout] || LAY.aim; holstered = false;
    var list = cfg.b.concat([BTN.pause, BTN.full]), tp = cfg.noAim ? "top:24%" : "top:12%";
    list.forEach(function (d) {
      var el = document.createElement("div"); el.className = "b " + d[5]; el.style.cssText = d[4].replace("top:12%", tp); el.innerHTML = d[1] + (d[2] ? "<small>" + d[2] + "</small>" : "");
      el.addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } press(d, el, true); });
      var up = function (e) { e.preventDefault(); press(d, el, false); };
      el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
      root.appendChild(el);
    });
    built = key;
  }
  function press(d, el, on) {
    var a = d[3];
    if (typeof a === "number") { held[a] = on; el.classList.toggle("on", on); applyMask(); if (on && navigator.vibrate) navigator.vibrate(8); return; }
    if (a !== "loft") el.classList.toggle("on", on);
    if (a === "steerL") steerL = on; else if (a === "steerR") steerR = on;
    if (!on) return;
    c0.kind = "mouse"; c0.connected = true; c0.touch = true;
    if (a === "pause") c0.cDown = true;
    else if (a === "swing") swing();
    else if (a.indexOf("sp:") === 0) { c0.spellReq = a.slice(3); if (navigator.vibrate) navigator.vibrate(10); }
    else if (a.indexOf("dg:") === 0) { c0.dodgeReq = +a.slice(3); }
    else if (a.indexOf("shot:") === 0) shot(+a.slice(5));
    else if (a === "loft") { loftOn = !loftOn; el.classList.toggle("sel", loftOn); el.lastChild.textContent = loftOn ? "ON" : "up in the air"; return; }
    else if (a === "holster") { holstered = !holstered; c0.pitch = holstered ? -20 : -2.6; c0.yaw = 0; el.firstChild.nodeValue = holstered ? "DRAW" : "HOLSTER"; }
    else if (a === "full") { try { var de = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else if (de.requestFullscreen) de.requestFullscreen(); } catch (x) { /* optional */ } }
    else if (a === "tilt") toggleTilt(el);
  }
  // Cricket: one tap = one shot (or one delivery). Direction from the button, loft from the LOFT toggle.
  function shot(dir) {
    var lo = loftOn;
    c0.yaw = dir * 30; c0.pitch = lo ? 14 : -1; c0.yawVel = dir * 300; c0.pitchVel = lo ? 280 : 0;
    c0.fireSwing(720, dir * 300 || 300, c0.pitchVel);
    loftOn = false; Array.prototype.forEach.call(root.querySelectorAll(".b.sel"), function (n) { n.classList.remove("sel"); n.lastChild.textContent = "up in the air"; });
    setTimeout(function () { c0.yaw = 0; c0.pitch = 0; c0.yawVel = c0.pitchVel = 0; }, 380);
  }
  function swing() {
    var yv = Math.abs(c0.yawVel) > 40 ? c0.yawVel : 300;
    c0.fireSwing(520, clamp(yv, -600, 600), clamp(c0.pitchVel, -600, 600));
  }

  // ---- aim by dragging anywhere
  stage.addEventListener("pointerdown", function (e) {
    e.preventDefault(); if (dragId !== null) return; dragId = e.pointerId; try { stage.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
    last.x = e.clientX; last.y = e.clientY; last.t = performance.now(); down = { x: e.clientX, y: e.clientY, t: last.t, moved: 0 };
  });
  stage.addEventListener("pointermove", function (e) {
    if (e.pointerId !== dragId || !cfg || cfg.noAim) return; e.preventDefault();
    var W = window.innerWidth, H = window.innerHeight, t = performance.now(), dt = Math.max(0.008, (t - last.t) / 1000), dx = e.clientX - last.x, dy = e.clientY - last.y, s = cfg.sens || 1;
    last.x = e.clientX; last.y = e.clientY; last.t = t; if (down) down.moved += Math.abs(dx) + Math.abs(dy);
    c0.kind = "mouse"; c0.connected = true; c0.touch = true;
    c0.yaw = clamp(c0.yaw + dx / W * 70 * s * 1.6, -35, 35); c0.pitch = clamp(c0.pitch - dy / H * 40 * s * 1.6, -20, 20);
    c0.yawVel += (dx / W * 70 * s * 1.6 / dt - c0.yawVel) * 0.5; c0.pitchVel += (-dy / H * 40 * s * 1.6 / dt - c0.pitchVel) * 0.5;
  });
  function endDrag(e) {
    if (e.pointerId !== dragId) return; dragId = null;
    if (down && cfg && cfg.shotTap && down.moved < 14) { c0.kind = "mouse"; c0.connected = true; c0.touch = true; shot(0); }
    else if (down && cfg && cfg.tap && down.moved < 14 && performance.now() - down.t < 280) { c0.kind = "mouse"; c0.connected = true; c0.touch = true; swing(); }
    down = null; c0.yawVel = c0.pitchVel = 0;
  }
  stage.addEventListener("pointerup", endDrag); stage.addEventListener("pointercancel", endDrag);

  // ---- tilt steering with the device's own gyroscope (racing)
  function screenAngle() { var a = (screen.orientation && screen.orientation.angle != null) ? screen.orientation.angle : (window.orientation || 0); return ((a % 360) + 360) % 360; }
  function wheelAngle(o) {
    var D = Math.PI / 180, b = o[1] * D, g = o[2] * D, ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), a = screenAngle(), sx, sy;
    if (a === 90) { sx = -uy; sy = ux; } else if (a === 270) { sx = uy; sy = -ux; } else if (a === 180) { sx = -ux; sy = -uy; } else { sx = ux; sy = uy; }
    return Math.atan2(-sx, sy) / D;
  }
  function wrap(a) { while (a > 180) a -= 360; while (a < -180) a += 360; return a; }
  function onOri(e) { if (e.alpha == null) return; tilt.raw = wheelAngle([e.alpha, e.beta, e.gamma]); tilt.st = clamp(wrap(tilt.raw - tilt.off) / 45, -1, 1); }
  function toggleTilt(el) {
    if (tilt.on) { tilt.on = false; window.removeEventListener("deviceorientation", onOri); el.lastChild.textContent = "off"; return; }
    var go = function () { tilt.on = true; tilt.off = tilt.raw; window.addEventListener("deviceorientation", onOri); el.lastChild.textContent = "on"; setTimeout(function () { tilt.off = tilt.raw; }, 400); };
    var DO = window.DeviceOrientationEvent;
    if (DO && typeof DO.requestPermission === "function") DO.requestPermission().then(function (r) { if (r === "granted") go(); }).catch(function () { /* ignore */ }); else go();
  }

  // ---- per frame
  T.update = function (dt) {
    if (!T.active || !cfg) return;
    if (cfg === LAY.race) {
      var tgt = tilt.on ? tilt.st : (steerR ? 1 : 0) - (steerL ? 1 : 0);
      c0.st += (tgt - c0.st) * Math.min(1, dt * (tilt.on ? 14 : (tgt ? 6 : 10)));
    }
  };
  // called every frame with the game object
  T.sync = function (G) {
    var coarse = window.matchMedia && window.matchMedia("(pointer:coarse)").matches;
    var want = (T.forced || coarse) && c0.kind !== "pad";
    var playing = G.state === "play";
    T.active = want;
    document.body.classList.toggle("touch", want);
    root.style.display = want && playing ? "block" : "none";
    rot.style.display = want && (playing || G.state === "ready") && window.innerHeight > window.innerWidth ? "flex" : "none";
    if (want && playing) {
      var layout = G.sel.race ? "race" : (G.sel.pad || "aim"), key = G.sel.id;
      if (G.sel.id === "archery") layout = "archery"; else if (G.sel.id === "cricket") layout = "cricket";
      if (built !== key) build(layout, key);
    } else if (!playing) built = "";
  };
  Input.touch = T;
  L.Touch = T;
})();
