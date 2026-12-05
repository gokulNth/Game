"use strict";
/* Menu, pairing, game loop, split screen, sound. */
(function () {
  var L = window.LPS, E = L.E, Input = L.Input;
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $("stage"), ctx = canvas.getContext("2d");
  var W = 0, H = 0, scale = 1, DPR = Math.min(window.devicePixelRatio || 1, (window.matchMedia && matchMedia("(pointer:coarse)").matches) ? 1.5 : 2);

  var SPORTS = [
    { id: "tennis", name: "Tennis", blurb: "Serve and rally. Swing the phone to hit.", make: function (G) { return new L.Racket(G, "tennis"); } },
    { id: "badminton", name: "Badminton", blurb: "Lob, drive and smash. Swing up or down.", make: function (G) { return new L.Racket(G, "badminton"); } },
    { id: "cricket", name: "Cricket", blurb: "Bat against the bowler. Two players swap roles.", make: function (G) { return new L.Cricket(G); } },
    { id: "archery", name: "Archery", blurb: "Aim, draw and release. Watch the wind.", make: function (G) { return new L.Archery(G); } },
    { id: "duel", name: "Western Duel", coop: true, pad: "duel", blurb: "Holster, wait for the bell, draw and shoot. Co-op: duel two outlaws.", make: function (G) { return new L.Duel(G); } },
    { id: "zombie", name: "Zombie Survival", coop: true, pad: "gun", blurb: "Defend the farm. Reload, switch guns, survive waves. Solo or co-op.", make: function (G) { return new L.Zombie(G); } },
    { id: "wand", name: "Wizard Duel", pad: "wand", blurb: "Draw spells in the air with your phone wand.", make: function (G) { return new L.Wand(G); } },
    { id: "car", name: "Car Racing", race: true, pad: "race", blurb: "Steer with the phone. Gas, brake and change gears.", make: function (G) { return new L.Racing(G, "car"); } },
    { id: "bike", name: "Bike Racing", race: true, pad: "race", blurb: "Lean into corners. Gears, brake and nitro.", make: function (G) { return new L.Racing(G, "bike"); } }
  ].filter(function (s) { return s.id === "tennis" || s.id === "badminton" || (s.id === "cricket" && L.Cricket) || (s.id === "archery" && L.Archery) || (s.id === "wand" && L.Wand) || (s.id === "duel" && L.Duel) || (s.id === "zombie" && L.Zombie) || (s.race && L.Racing); });

  var META = {"tennis": {"tag": "Swing", "modes": "1P \u00b7 2P", "how": "Toss with A, then swing the phone like a racket. Aim by pointing the phone."}, "badminton": {"tag": "Swing", "modes": "1P \u00b7 2P", "how": "Lob, drive and smash. Swing up for a lift, down for a smash."}, "cricket": {"tag": "Swing", "modes": "1P \u00b7 2P", "how": "Bat against the bowler by swinging at the ball. Pick 1 to 5 overs. In 2P you swap roles."}, "archery": {"tag": "Aim + release", "modes": "1P \u00b7 2P", "how": "Hold A to draw, hold B to steady, release to shoot. Watch the wind."}, "duel": {"tag": "Aim + A", "modes": "1P \u00b7 CO-OP", "how": "Holster, wait for the bell, flick up, aim and press A. Co-op: two outlaws at once."}, "zombie": {"tag": "Aim + reload", "modes": "1P \u00b7 CO-OP", "how": "Aim with the phone, A to fire. Reload with D or flick down and up. Switch guns with E / F."}, "wand": {"tag": "Draw shapes", "modes": "1P \u00b7 2P", "how": "Hold A and draw a shape in the air: circle shield, triangle fireball, Z lightning, V heal."}, "car": {"tag": "Tilt to steer", "modes": "1P \u00b7 2P", "how": "Hold the phone like a wheel. Gas, brake, gears and nitro on the buttons."}, "bike": {"tag": "Tilt to lean", "modes": "1P \u00b7 2P", "how": "Lean into corners. Gas, brake, gears and nitro on the buttons."}};
  SPORTS.forEach(function (s) { var m = META[s.id] || {}; s.tag = m.tag; s.modes = m.modes; s.how = m.how || s.blurb; });

  var G = {
    mode: 1, diff: 1, overs: 1, auto: false, sport: null, sel: SPORTS[0], state: "menu",
    players: [{ ctrl: Input.ctrls[0], name: "You" }, { ctrl: Input.ctrls[1], name: "CPU" }],
    layout: function (w, h) {
      if (G.mode === 1) return [{ x: 0, y: 0, w: w, h: h }];
      var half = Math.floor((w - 4) / 2);
      return [{ x: 0, y: 0, w: half, h: h }, { x: half + 4, y: 0, w: w - half - 4, h: h }];
    },
    sfx: function (n, v) { sfx(n, v); },
    vib: function (i, ms) { if (Input.ctrls[i].kind === "pad") Input.vibrate(i, ms); },
    finish: function (res) { showOver(res); }
  };
  L.G = G;

  // ----------------------------------------------------------- settings
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem("lps") || "{}"); } catch (e) { saved = {}; }
  function save() { try { localStorage.setItem("lps", JSON.stringify({ sport: G.sel.id, mode: G.mode, diff: G.diff, overs: G.overs, auto: G.auto, look: G.look, gfx: G.gfx, ctl: L.Touch.forced ? 1 : 0, sens: $("sens").value })); } catch (e) { /* optional */ } }

  // -------------------------------------------------------------- audio
  var ac = null;
  function audio() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = false; } }
    return ac;
  }
  function tone(f, d, type, vol, slide) {
    var a = audio(); if (!a) return;
    try {
      var o = a.createOscillator(), g = a.createGain();
      o.type = type || "sine"; o.frequency.value = f;
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), a.currentTime + d);
      g.gain.value = vol; o.connect(g); g.connect(a.destination);
      o.start(); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + d); o.stop(a.currentTime + d);
    } catch (e) { /* ignore */ }
  }
  function noise(d, vol, lp) {
    var a = audio(); if (!a) return;
    try {
      var len = Math.floor(a.sampleRate * d), buf = a.createBuffer(1, len, a.sampleRate), data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      var s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter();
      f.type = "lowpass"; f.frequency.value = lp || 4000; g.gain.value = vol;
      s.buffer = buf; s.connect(f); f.connect(g); g.connect(a.destination); s.start();
    } catch (e) { /* ignore */ }
  }
  function sfx(n, v) {
    v = v === undefined ? 0.5 : v;
    switch (n) {
      case "hit": tone(420 + v * 260, 0.09, "square", 0.05 + v * 0.05, 0.6); noise(0.06, 0.12 * v, 3000); break;
      case "bounce": tone(180, 0.07, "sine", 0.1 * v + 0.03, 0.6); break;
      case "net": noise(0.12, 0.1, 900); break;
      case "swish": noise(0.12, 0.06, 2500); break;
      case "toss": tone(330, 0.1, "triangle", 0.05, 1.5); break;
      case "point": tone(660, 0.14, "triangle", 0.07); setTimeout(function () { tone(880, 0.18, "triangle", 0.07); }, 110); break;
      case "win": [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { tone(f, 0.25, "triangle", 0.08); }, i * 120); }); break;
      case "fault": tone(200, 0.3, "sawtooth", 0.05, 0.6); break;
      case "wood": tone(260, 0.08, "square", 0.08, 0.5); noise(0.05, 0.15, 1800); break;
      case "thud": tone(110, 0.16, "sine", 0.14, 0.5); noise(0.08, 0.1, 700); break;
      case "bow": tone(150, 0.5, "sawtooth", 0.025, 1.8); break;
      case "release": tone(520, 0.14, "triangle", 0.07, 0.4); noise(0.1, 0.08, 4500); break;
      case "cheer": noise(0.8, 0.09, 1800); break;
      case "cast": tone(520, 0.2, "sine", 0.05, 1.6); break;
      case "fire": noise(0.45, 0.14, 800); tone(180, 0.35, "sawtooth", 0.05, 0.6); break;
      case "zap": noise(0.18, 0.12, 3500); tone(900, 0.2, "square", 0.04, 0.4); break;
      case "heal": [523, 659, 784].forEach(function (f, i) { setTimeout(function () { tone(f, 0.25, "sine", 0.06); }, i * 90); }); break;
      case "shield": tone(300, 0.35, "triangle", 0.07, 2.2); break;
      case "hit": noise(0.22, 0.2, 700); tone(120, 0.22, "sawtooth", 0.08, 0.5); break;
      case "beep": tone(660, 0.18, "square", 0.05); break;
      case "go": tone(990, 0.5, "square", 0.06); break;
      case "shift": noise(0.07, 0.08, 1500); break;
      case "crash": noise(0.35, 0.25, 900); tone(90, 0.25, "sawtooth", 0.08, 0.5); break;
      case "squeal": tone(1500 + Math.random() * 400, 0.12, "sawtooth", 0.015, 0.8); break;
      case "gun": noise(0.2, 0.3, 2600); tone(150, 0.14, "sawtooth", 0.09, 0.4); break;
      case "shotgun": noise(0.38, 0.42, 1800); tone(90, 0.3, "sawtooth", 0.12, 0.4); break;
      case "rifle": noise(0.3, 0.38, 3200); tone(210, 0.3, "square", 0.08, 0.3); break;
      case "click": tone(1200, 0.03, "square", 0.05); noise(0.03, 0.08, 5000); break;
      case "reload": tone(700, 0.04, "square", 0.05); setTimeout(function () { tone(500, 0.05, "square", 0.05); }, 160); break;
      case "groan": tone(95 + Math.random() * 40, 0.5, "sawtooth", 0.035, 0.6); break;
      case "bell": tone(880, 1.0, "sine", 0.12, 0.98); tone(1320, 0.8, "sine", 0.05, 0.98); break;
      case "boom": noise(0.6, 0.4, 700); tone(60, 0.5, "sine", 0.2, 0.5); break;
      case "wicket": noise(0.25, 0.2, 2500); tone(240, 0.2, "square", 0.06, 0.5); break;
      default: tone(440, 0.08, "sine", 0.05);
    }
  }

  var eng = [null, null];
  G.engine = function (i, f, vol) {
    var a = audio(); if (!a) return;
    if (eng[i] === undefined || eng[i] === null) {
      try {
        var o = a.createOscillator(), o2 = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter();
        o.type = "sawtooth"; o2.type = "square"; lp.type = "lowpass"; lp.frequency.value = 700; g.gain.value = 0;
        o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(a.destination); o.start(); o2.start();
        eng[i] = { o: o, o2: o2, g: g, lp: lp };
      } catch (e) { eng[i] = false; }
    }
    var e2 = eng[i]; if (!e2) return;
    var t = a.currentTime;
    e2.o.frequency.setTargetAtTime(f, t, 0.05); e2.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    e2.lp.frequency.setTargetAtTime(400 + f * 7, t, 0.05); e2.g.gain.setTargetAtTime(vol, t, 0.08);
  };
  G.engineOff = function () { if (!ac) return; eng.forEach(function (e) { if (e) e.g.gain.setTargetAtTime(0, ac.currentTime, 0.05); }); };

  // ------------------------------------------------------------- menu UI
  var sportsEl = $("sports");
  SPORTS.forEach(function (s) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "sport"; b.setAttribute("aria-pressed", "false"); b.dataset.id = s.id;
    b.innerHTML = "<div class='im'><img src='img/" + s.id + ".jpg' alt='' loading='lazy'><div class='tags'><i>" + (s.modes || "") + "</i>" + (s.tag ? "<i>" + s.tag + "</i>" : "") + "</div></div><div class='tx'><b>" + s.name + "</b><small>" + s.blurb + "</small></div>";
    b.addEventListener("click", function () { selectSport(s); openSetup(); });
    sportsEl.appendChild(b);
  });
  function selectSport(s) {
    G.sel = s;
    Array.prototype.forEach.call(sportsEl.children, function (b) { b.setAttribute("aria-pressed", b.dataset.id === s.id ? "true" : "false"); });
    $("selName").textContent = s.name; $("selHow").textContent = s.how || s.blurb; $("selImg").src = "img/" + s.id + ".jpg";
    updateDiffVisibility(); save();
  }
  function openSetup() { $("setup").hidden = false; refreshStart(); var s = $("start"); try { s.focus(); } catch (e) { /* optional */ } }
  function closeSetup() { $("setup").hidden = true; }
  $("setupX").addEventListener("click", closeSetup);
  $("setup").addEventListener("click", function (e) { if (e.target === $("setup")) closeSetup(); });
  $("phoneBtn").addEventListener("click", function () { $("phonePop").hidden = !$("phonePop").hidden; });
  function updateDiffVisibility() {
    var m2 = $("modeSeg").children[1]; if (m2) m2.textContent = G.sel.coop ? "2 players (co-op)" : "2 players";
    $("sensWrap").style.display = ""; 
    $("diffWrap").style.display = (G.sel.id === "archery") ? "none" : "";
    $("oversWrap").style.display = G.sel.id === "cricket" ? "" : "none";
    $("gearWrap").style.display = G.sel.race ? "" : "none"; $("sensWrap").style.display = G.sel.race ? "none" : "";
  }
  function bindSeg(id, fn) {
    var el = $(id);
    el.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      Array.prototype.forEach.call(el.children, function (x) { x.className = x === b ? "on" : ""; });
      fn(parseInt(b.dataset.v, 10));
    });
  }
  function setSeg(id, v) { Array.prototype.forEach.call($(id).children, function (x) { x.className = parseInt(x.dataset.v, 10) === v ? "on" : ""; }); }
  bindSeg("modeSeg", function (v) { G.mode = v; refreshStart(); save(); });
  bindSeg("diffSeg", function (v) { G.diff = v; save(); });
  bindSeg("oversSeg", function (v) { G.overs = v; save(); });
  bindSeg("ctlSeg", function (v) { L.Touch.forced = v === 1; save(); refreshStart(); });
  G.gfx = 0; bindSeg("gfxSeg", function (v) { G.gfx = v; scale = v === 1 ? 0.55 : 1; resize(); save(); });
  G.look = 0; bindSeg("lookSeg", function (v) { G.look = v; save(); });
  bindSeg("gearSeg", function (v) { G.auto = v === 1; save(); });
  $("sens").addEventListener("input", function () { Input.setSens(parseInt($("sens").value, 10) / 100); save(); });

  function localCtl() { return L.Touch.active || L.Touch.forced ? "the on-screen buttons" : "keyboard and mouse"; }
  function refreshStart() {
    var c0 = Input.ctrls[0], c1 = Input.ctrls[1], ok = true, note = "";
    if (G.mode === 2) {
      if (!c1.connected) { ok = false; note = "Two players need two phones. Connect Phone 2 to start."; }
      else if (!c0.connected) { note = "Phone 1 is not connected: player 1 will use " + localCtl() + "."; }
    } else if (!c0.connected) note = "No phone needed: you will play with " + localCtl() + ".";
    $("start").disabled = !ok; $("startNote").textContent = note;
    ["chip0", "chip1"].forEach(function (id, i) {
      var c = Input.ctrls[i], el = $(id);
      el.className = "chip" + (c.kind === "pad" ? " ok" : "");
      el.lastElementChild.textContent = c.kind === "pad" ? (c.lastSensorT && performance.now() / 1000 - c.lastSensorT < 1.5 ? "connected" : "connected, no motion data yet") : (i === 0 && c.kind === "mouse" ? "mouse" : "waiting");
    });
  }
  Input.on(function (ev) {
    if (ev.t === "server") { var s = $("srv"); s.textContent = ev.ok ? "Server: connected" : "Server: not reachable. Run  node server.js  and reload this page."; s.className = "note" + (ev.ok ? "" : " bad"); }
    if (ev.t === "join" || ev.t === "leave") {
      if (G.state === "play" && G.sport && ev.t === "leave") { pause(); }
      refreshStart(); if (ev.t === "join") setTimeout(function () { sendLayout(ev.p); }, 150);
    }
  });
  setInterval(function () { if (G.state === "menu") refreshStart(); }, 600);

  // address + QR (the link carries a private pairing key so strangers on a public server cannot join your game)
  var INFO = null;
  function padUrl() {
    if (!INFO) return "";
    var q = Input.key ? "?k=" + Input.key : "";
    if (INFO.hosted) return location.origin + "/pad" + q;
    var ip = INFO.ips[0] || "<laptop-ip>";
    return "https://" + ip + ":" + INFO.httpsPort + "/pad" + q;
  }
  function renderLinks() {
    if (!INFO) return;
    var url = padUrl();
    $("url").textContent = (INFO.secure || INFO.hosted) ? url : "HTTPS is not running on the server (see its console).";
    if (!INFO.hosted && INFO.ips.length > 1) $("url").textContent += "   (other: " + INFO.ips.slice(1).join(", ") + ")";
    if (!(INFO.secure || INFO.hosted) || !window.qrcode || (!INFO.hosted && !INFO.ips[0])) return;
    try { var qr = window.qrcode(0, "M"); qr.addData(url); qr.make(); $("qr").innerHTML = qr.createImgTag(4, 8); $("qr").style.display = "block"; } catch (e) { /* text address is enough */ }
  }
  function loadInfo() {
    fetch("/info").then(function (r) { return r.json(); }).then(function (info) {
      INFO = info; renderLinks();
      if (window.qrcode) return;
      var s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js";
      s.onload = renderLinks; document.head.appendChild(s);
    }).catch(function () { $("url").textContent = "Open https://<laptop-ip>:8443/pad on your phone"; });
  }
  Input.on(function (ev) { if (ev.t === "key") renderLinks(); });

  // ---------------------------------------------------------------- flow
  function show(id, on) { $(id).hidden = !on; }
  function sendLayout(i) { if (Input.ctrls[i].kind === "pad") Input.send({ to: i, t: "ui", layout: (G.sport && G.sel.pad) ? G.sel.pad : "aim", kind: G.sel.id }); }
  function sendLayouts() { sendLayout(0); sendLayout(1); }
  function startSport() {
    audio(); if (ac && ac.state === "suspended") ac.resume();
    G.players[0].name = G.mode === 1 ? "You" : "P1"; G.players[1].name = G.mode === 1 ? "CPU" : "P2";
    Input.ctrls.forEach(function (c) { c.swing = null; c.haveRef = false; });
    L.E.cel = G.look === 1; // 0 = realistic, 1 = cel-shaded; scenes bake their lighting when built
    G.sport = G.sel.make(G);
    G.state = "ready"; readySet = {};
    show("menu", false); closeSetup(); show("over", false); show("pause", false); show("ready", true); $("esc").hidden = true;
    $("rtitle").textContent = G.sel.name + (G.mode === 2 ? " : two players" : "");
    $("rlines").innerHTML = (G.sport.readyText ? G.sport.readyText() : []).map(function (t) { return "<li>" + t + "</li>"; }).join("");
    if (Input.ctrls[0].kind !== "pad") { var kh = G.sel.race ? "Keyboard: W / S gas and brake, A / D steer, E / Q gears, Space nitro. On a phone: use the on-screen buttons (TILT steers with the phone)." : "Keyboard: arrows or WASD aim, Space = A, Enter = swing, B recenter, Esc pause" + (G.sel.id === "zombie" ? ", R reload, Q / E change gun" : G.sel.id === "duel" ? ", H holster" : G.sel.id === "wand" ? ", F dodge (hold Space to cast)" : "") + ". On a phone: drag to aim and use the on-screen buttons."; $("rlines").innerHTML += "<li>" + kh + "</li>"; }
    var row = $("rrow"); row.innerHTML = "";
    for (var i = 0; i < G.mode; i++) { var d = document.createElement("div"); d.className = "chip"; d.id = "rdy" + i; d.innerHTML = "<i class='dot'></i><span>" + G.players[i].name + ": " + (Input.ctrls[i].kind === "pad" ? "press A" : "tap Start") + "</span>"; row.appendChild(d); }
    sendLayouts();
    for (var k = 0; k < G.mode; k++) if (Input.ctrls[k].kind === "pad") Input.hint(k, G.sel.race ? "Hold like a wheel. Press GAS when ready" : G.sel.pad === "wand" ? "Hold CAST and draw a shape in the air" : G.sel.pad === "gun" ? "Aim like a gun. FIRE to shoot, RELOAD or flick to reload" : G.sel.id === "duel" ? "Point the phone DOWN to holster. Wait for the bell" : "Point at the screen, press A");
  }
  var readySet = {};
  function checkReady() {
    for (var i = 0; i < G.mode; i++) {
      var c = Input.ctrls[i];
      if (c.aDown || c.bDown) { readySet[i] = true; if (c.bDown) c.recenter(); }
      var el = $("rdy" + i);
      if (el) { el.className = "chip" + (readySet[i] ? " ok" : ""); el.lastChild.textContent = G.players[i].name + (readySet[i] ? ": ready" : (c.kind === "pad" ? ": press A" : ": tap Start")); }
    }
    var all = true; for (var j = 0; j < G.mode; j++) if (!readySet[j]) all = false;
    if (all) begin();
  }
  function begin() {
    for (var i = 0; i < G.mode; i++) { Input.ctrls[i].recenter(); Input.ctrls[i].swing = null; }
    G.state = "play"; show("ready", false); $("esc").hidden = false;
  }
  function pause() { if (G.state !== "play") return; G.state = "paused"; show("pause", true); }
  function resume() { if (G.state !== "paused") return; G.state = "play"; show("pause", false); }
  function toMenu() {
    G.state = "menu"; G.sport = null; G.engineOff(); sendLayouts();
    ["ready", "pause", "over"].forEach(function (i) { show(i, false); }); show("menu", true); $("esc").hidden = true; refreshStart();
  }
  function showOver(res) {
    G.state = "over";
    $("otitle").textContent = res.title;
    $("olines").innerHTML = res.lines.map(function (l) { return "<p>" + l + "</p>"; }).join("");
    show("over", true); $("esc").hidden = true;
    for (var i = 0; i < G.mode; i++) if (Input.ctrls[i].kind === "pad") Input.hint(i, "Press A to play again");
  }
  $("start").addEventListener("click", startSport);
  $("rgo").addEventListener("click", function () { for (var i = 0; i < G.mode; i++) readySet[i] = true; begin(); });
  $("rback").addEventListener("click", toMenu);
  $("presume").addEventListener("click", resume);
  $("pmenu").addEventListener("click", toMenu);
  $("oagain").addEventListener("click", startSport);
  $("omenu").addEventListener("click", toMenu);
  window.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("setup").hidden) { closeSetup(); return; }
    if (e.code === "Escape") { if (G.state === "play") pause(); else if (G.state === "paused") resume(); }
    if (e.code === "Enter" && G.state === "ready") $("rgo").click();
  });

  // ---------------------------------------------------------------- loop
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR * scale); canvas.height = Math.round(H * DPR * scale);
    ctx.setTransform(DPR * scale, 0, 0, DPR * scale, 0, 0);
  }
  window.addEventListener("resize", resize);
  var last = 0, acc = 0, nFrames = 0;
  function frame(ts) {
    var dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts;
    L.Touch.sync(G);
    if (G.state === "play") { Input.keyAim(dt, !!G.sel.race); L.Touch.update(dt); }
    if (G.state === "play" && G.sport) {
      var c0 = Input.ctrls[0], c1 = Input.ctrls[1];
      if (c0.cDown || (G.mode === 2 && c1.cDown)) pause();
      else { for (var k = 0; k < (G.timeScale || 1); k++) { G.sport.update(dt); if (k + 1 < (G.timeScale || 1)) Input.endFrame(); } }
    } else if (G.state === "ready") checkReady();
    else if (G.state === "over") { if (Input.ctrls[0].aDown || (G.mode === 2 && Input.ctrls[1].aDown)) startSport(); }
    else if (G.state === "paused") { if (Input.ctrls[0].cDown || Input.ctrls[1].cDown) resume(); }
    if (G.state !== "play" && (eng[0] || eng[1])) G.engineOff();
    Input.endFrame();
    ctx.clearRect(0, 0, W, H);
    if (G.sport && G.state !== "menu") G.sport.render(ctx, W, H);
    else { ctx.fillStyle = "#0c1f24"; ctx.fillRect(0, 0, W, H); }
    // adaptive render scale
    acc += dt; nFrames++;
    if (nFrames >= 24) {
      var avg = acc / nFrames * 1000; acc = 0; nFrames = 0;
      if (G.state === "play" && !G.gfx) {
        if (avg > 21 && scale > 0.5) { scale = Math.max(0.5, scale - 0.15); resize(); }
        else if (avg < 12 && scale < 1) { scale = Math.min(1, scale + 0.1); resize(); }
      }
    }
    requestAnimationFrame(frame);
  }

  // restore
  if (saved.sport) { var s0 = SPORTS.filter(function (s) { return s.id === saved.sport; })[0]; if (s0) G.sel = s0; }
  if (saved.mode) { G.mode = saved.mode; setSeg("modeSeg", G.mode); }
  if (saved.ctl) { L.Touch.forced = true; setSeg("ctlSeg", 1); }
  if (saved.overs) { G.overs = saved.overs; setSeg("oversSeg", G.overs); }
  if (saved.gfx) { G.gfx = 1; setSeg("gfxSeg", 1); scale = 0.55; }
  if (saved.look !== undefined) { G.look = saved.look; setSeg("lookSeg", G.look); }
  if (saved.diff !== undefined) { G.diff = saved.diff; setSeg("diffSeg", G.diff); }
  if (saved.auto) { G.auto = true; setSeg("gearSeg", 1); }
  if (saved.sens) { $("sens").value = saved.sens; }
  Input.setSens(parseInt($("sens").value, 10) / 100);
  selectSport(G.sel); Array.prototype.forEach.call(sportsEl.children, function (b) { b.setAttribute("aria-pressed", "false"); });

  Input.bindMouse(canvas);
  Input.connect();
  loadInfo();
  resize();
  refreshStart();
  requestAnimationFrame(frame);
  window.LPS.dbg = { G: G, startSport: startSport, begin: begin };
})();
