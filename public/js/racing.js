"use strict";
/* Racing: first-person car and bike racing on a closed circuit.
   Phone = steering wheel (tilt) + gas / brake / gear up / gear down / nitro buttons.
   Keyboard for player 1: W S gas brake, A D steer, E Q gears, Space nitro. */
(function () {
  var L = window.LPS, E = L.E, Input = L.Input, clamp = E.clamp, lerp = E.lerp, part = E.part, mul3 = E.mul3;
  var BOX = E.mesh.box(), ICO = E.mesh.ico(), CYL = E.mesh.cyl(10, 1);
  var LAPS = 3, HW = 9, KERB = 1.4, WALL = HW + 11, NRIVALS = 5;
  var TAU = Math.PI * 2;
  function wrapPi(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }

  // ------------------------------------------------------------------ vehicle specs
  var SPEC = {
    car: { mass: 1250, R: 0.33, L: 2.6, final: 3.9, gears: [3.55, 2.35, 1.72, 1.32, 1.04, 0.84], tpk: 330, idle: 1100, pk: 5200, red: 7600, drag: 0.78, trac: 9.6, brake: 10.5, grip: 11.5, steerMax: 0.52, fade: 10, rad: 1.3 },
    bike: { mass: 290, R: 0.31, L: 1.45, final: 3.7, gears: [4.6, 3.3, 2.6, 2.1, 1.74, 1.45], tpk: 118, idle: 1300, pk: 8500, red: 11500, drag: 0.42, trac: 9.2, brake: 8.8, grip: 10.8, steerMax: 0.6, fade: 10, rad: 0.8 }
  };
  var COLORS = ["#2f7fd0", "#d8392f", "#f2c230", "#3fae5d", "#8a58c9", "#ef7d2a"];
  var NAMES = ["Rex", "Mika", "Dante", "Suki", "Orla"];

  function torque(S, rpm) {
    var x = rpm < S.pk ? (rpm - S.pk) / (S.pk - S.idle) : (rpm - S.pk) / (S.red - S.pk);
    return S.tpk * Math.max(0.15, 1 - (rpm < S.pk ? 0.6 : 0.45) * x * x);
  }

  // ------------------------------------------------------------------ track
  var TRACK = null;
  var CTRL = [[0, 0], [0, 200], [30, 330], [130, 400], [260, 380], [330, 300], [300, 200], [210, 150], [200, 60], [290, -30], [300, -150], [200, -230], [80, -200], [40, -100]];
  function catmull(a, b, c, d, t) { var t2 = t * t, t3 = t2 * t; return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); }
  function rng(seed) { var s = seed >>> 0; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

  function buildTrack() {
    var n = CTRL.length, dense = [], i, k;
    for (i = 0; i < n; i++) {
      var p0 = CTRL[(i + n - 1) % n], p1 = CTRL[i], p2 = CTRL[(i + 1) % n], p3 = CTRL[(i + 2) % n];
      for (k = 0; k < 40; k++) dense.push([catmull(p0[0], p1[0], p2[0], p3[0], k / 40), catmull(p0[1], p1[1], p2[1], p3[1], k / 40)]);
    }
    var cum = [0], m = dense.length;
    for (i = 1; i <= m; i++) { var a = dense[i - 1], b = dense[i % m]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    var len = cum[m], N = Math.round(len / 4), step = len / N;
    var T = { N: N, step: step, len: len, cx: [], cz: [], tx: [], tz: [], nx: [], nz: [], psi: [], kap: [], kapS: [], bg: [], fg: [], ground: [], far: [] };
    var j = 0;
    for (i = 0; i < N; i++) {
      var s = i * step; while (cum[j + 1] < s) j++;
      var f = (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]), A = dense[j], B = dense[(j + 1) % m];
      T.cx.push(A[0] + (B[0] - A[0]) * f); T.cz.push(A[1] + (B[1] - A[1]) * f);
    }
    for (i = 0; i < N; i++) {
      var pa = (i + N - 1) % N, pb = (i + 1) % N, dx = T.cx[pb] - T.cx[pa], dz = T.cz[pb] - T.cz[pa], l = Math.hypot(dx, dz);
      T.tx.push(dx / l); T.tz.push(dz / l); T.nx.push(dz / l); T.nz.push(-dx / l); T.psi.push(Math.atan2(dx, dz));
    }
    for (i = 0; i < N; i++) T.kapS.push(wrapPi(T.psi[(i + 1) % N] - T.psi[(i + N - 1) % N]) / (2 * step));
    for (i = 0; i < N; i++) { var mx = 0; for (k = -2; k <= 2; k++) mx = Math.max(mx, Math.abs(T.kapS[(i + k + N) % N])); T.kap.push(mx); }
    // ---- geometry
    var R = rng(7), up = function (x, z) { return [x, 0.0, z]; };
    function edge(i, off, y) { var q = i % N; return [T.cx[q] + T.nx[q] * off, y, T.cz[q] + T.nz[q] * off]; }
    function strip(out, i, o0, o1, y, col) { E.addQuad(out, edge(i, o0, y), edge(i, o1, y), edge(i + 1, o1, y), edge(i + 1, o0, y), col, true); }
    function minDist(x, z, skipI) {
      var best = 1e9; for (var q = 0; q < N; q += 2) { var d = Math.hypot(x - T.cx[q], z - T.cz[q]); if (d < best) best = d; } return best;
    }
    for (i = 0; i < N; i++) {
      var bg = [], fg = [];
      strip(bg, i, -HW, HW, 0.02, ((i >> 2) & 1) ? "#4d525a" : "#474c54");
      strip(bg, i, -HW + 0.3, -HW + 0.7, 0.035, "#e8e8e2"); strip(bg, i, HW - 0.7, HW - 0.3, 0.035, "#e8e8e2");
      if ((i & 3) < 2) strip(bg, i, -0.15, 0.15, 0.035, "#e8e8e2");
      var kc = ((i >> 1) & 1) ? "#d8392f" : "#f2f2ee";
      strip(bg, i, HW, HW + KERB, 0.03, kc); strip(bg, i, -HW - KERB, -HW, 0.03, kc);
      strip(bg, i, HW + KERB, HW + 7, 0.012, "#5d9a54"); strip(bg, i, -HW - 7, -HW - KERB, 0.012, "#5d9a54");
      // barriers
      var bc = ((i >> 2) & 1) ? "#e9e9e4" : "#2f6fb8";
      [-1, 1].forEach(function (sd) {
        var p0 = edge(i, sd * WALL, 0), p1 = edge(i + 1, sd * WALL, 0), p2 = edge(i + 1, sd * WALL, 1.05), p3 = edge(i, sd * WALL, 1.05);
        E.addQuad(fg, p0, p1, p2, p3, bc, true);
        E.addQuad(fg, p3, p2, edge(i + 1, sd * (WALL + 0.5), 1.05), edge(i, sd * (WALL + 0.5), 1.05), "#c9c9c4", true);
      });
      // trees
      if (i % 3 === 0) {
        [-1, 1].forEach(function (sd, si) {
          if (R() < 0.35) return;
          var off = WALL + 6 + R() * 30, q = edge(i, sd * off, 0);
          if (minDist(q[0], q[2]) < WALL + 7) return;
          E.tree(fg, q[0], q[2], 7 + R() * 6, Math.floor(R() * 90));
        });
      }
      // corner chevrons on the outside of bends
      if (T.kap[i] > 0.012 && i % 2 === 0) {
        var side = T.kapS[i] > 0 ? -1 : 1, cp = edge(i, side * (WALL - 0.6), 0);
        E.emit(fg, BOX, { p: [cp[0], 1.9, cp[2]], m: E.rot(T.psi[i], 0, 0), s: [0.12, 1.5, 0.12], c: E.hex("#555a60") });
        var bd = E.emit(fg, BOX, { p: [cp[0], 2.5, cp[2]], m: E.rot(T.psi[i] + 1.5708, 0, 0), s: [0.1, 1.2, 2.0], c: E.hex(((i >> 1) & 1) ? "#f2c230" : "#1d1f22") });
      }
      // roadside billboards
      if (i % 22 === 5) {
        var sd2 = (i % 44 === 5) ? 1 : -1, bp = edge(i, sd2 * (WALL + 4), 0), cols = ["#e8452c", "#2f7fd0", "#f2c230", "#3fae5d"];
        E.emit(fg, BOX, { p: [bp[0], 2.0, bp[2]], m: E.rot(T.psi[i], 0, 0), s: [0.3, 4, 0.3], c: E.hex("#555a60") });
        E.emit(fg, BOX, { p: [bp[0], 4.6, bp[2]], m: E.rot(T.psi[i] + 1.5708, 0, 0), s: [0.25, 2.4, 8], c: E.hex(cols[(i / 22 | 0) % 4]), j: 0 });
      }
      T.bg.push(bg); T.fg.push(fg);
    }
    // start line, gantry, grandstand
    var sl = T.bg[0];
    for (var cell = 0; cell < 12; cell++) for (var row = 0; row < 2; row++) {
      var o0 = -HW + cell * HW / 6, o1 = o0 + HW / 6;
      var c0 = [T.cx[0] + T.nx[0] * o0 + T.tx[0] * row * 1.1, 0.04, T.cz[0] + T.nz[0] * o0 + T.tz[0] * row * 1.1];
      var c1 = [T.cx[0] + T.nx[0] * o1 + T.tx[0] * row * 1.1, 0.04, T.cz[0] + T.nz[0] * o1 + T.tz[0] * row * 1.1];
      var c2 = [c1[0] + T.tx[0] * 1.1, 0.04, c1[2] + T.tz[0] * 1.1], c3 = [c0[0] + T.tx[0] * 1.1, 0.04, c0[2] + T.tz[0] * 1.1];
      E.addQuad(sl, c0, c1, c2, c3, (cell + row) % 2 ? "#f2f2ee" : "#15171a", true);
    }
    var g0 = T.fg[0];
    [-1, 1].forEach(function (sd) { var q = edge(0, sd * (HW + 2), 0); E.emit(g0, BOX, { p: [q[0], 3.4, q[2]], s: [0.7, 6.8, 0.7], c: E.hex("#d8d8d4") }); });
    for (var bx = 0; bx < 10; bx++) { var q2 = edge(0, -HW - 2 + bx * (2 * HW + 4) / 10 + 1, 0); E.emit(g0, BOX, { p: [q2[0], 6.6, q2[2]], m: E.rot(T.psi[0], 0, 0), s: [(2 * HW + 4) / 10, 1.2, 0.6], c: E.hex(bx % 2 ? "#f2f2ee" : "#15171a"), j: 0 }); }
    for (var gi = 2; gi < 14; gi++) {
      for (var rw = 0; rw < 4; rw++) {
        var gq = edge(gi, HW + 16 + rw * 2.4, 0);
        E.emit(T.fg[gi], BOX, { p: [gq[0], 0.8 + rw * 1.2, gq[2]], m: E.rot(T.psi[gi], 0, 0), s: [2.4, 1.6 + rw * 1.2, T.step + 0.1], c: E.hex(rw % 2 ? "#aeb4ba" : "#9aa1a8") });
        var rr = rng(gi * 10 + rw);
        for (var pp = 0; pp < 3; pp++) { var pq = edge(gi + rr() * 0.9, HW + 15 + rw * 2.4, 0); E.emit(T.fg[gi], BOX, { p: [pq[0], 1.9 + rw * 1.2, pq[2]], s: [0.5, 0.7, 0.5], c: E.hex(COLORS[(rr() * 6) | 0]), j: 0 }); }
      }
    }
    // ground and distant hills
    E.addGround(T.ground, -520, -620, 880, 780, 0, 14, 14, "#4f9a4c", "#549f51");
    for (i = 0; i < 12; i++) {
      var ha = i / 12 * TAU, hr = 640 + (i % 3) * 40, hh = 40 + (i * 17) % 38;
      E.emit(T.far, E.mesh.cyl(6, 0), { p: [170 + Math.cos(ha) * hr, hh / 2, 90 + Math.sin(ha) * hr], s: [hh * 3.2, hh, hh * 3.2], c: E.hex(i % 2 ? "#5f8f7a" : "#6d9a86"), j: 0.15 });
    }
    // minimap path
    var minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
    for (i = 0; i < N; i++) { minx = Math.min(minx, T.cx[i]); maxx = Math.max(maxx, T.cx[i]); minz = Math.min(minz, T.cz[i]); maxz = Math.max(maxz, T.cz[i]); }
    T.bounds = { x0: minx, x1: maxx, z0: minz, z1: maxz };
    return T;
  }
  function track() { return TRACK || (TRACK = buildTrack()); }

  // ------------------------------------------------------------------ vehicle models
  var MODELS = {};
  function modelFor(kind, color, color2) {
    var key = kind + color + color2;
    if (MODELS[key]) return MODELS[key];
    var P = [];
    if (kind === "car") {
      P.push(part(BOX, [0, 0.5, 0], [1.8, 0.5, 4.2], color));
      P.push(part(BOX, [0, 0.9, -0.35], [1.55, 0.42, 2.0], "#27323d"));
      P.push(part(BOX, [0, 1.13, -0.4], [1.45, 0.06, 1.6], color));
      P.push(part(BOX, [0, 0.72, 1.35], [1.6, 0.06, 1.3], color));
      [[-0.9, 1.35], [0.9, 1.35], [-0.9, -1.35], [0.9, -1.35]].forEach(function (w) { P.push(part(CYL, [w[0], 0.34, w[1]], [0.68, 0.3, 0.68], "#15171a", E.rot(0, 0, 1.5708), { j: 0.05 })); });
      P.push(part(BOX, [-0.62, 0.62, -2.1], [0.4, 0.14, 0.06], "#ff2a1a", null, { j: 0 })); P.push(part(BOX, [0.62, 0.62, -2.1], [0.4, 0.14, 0.06], "#ff2a1a", null, { j: 0 }));
      P.push(part(BOX, [-0.62, 0.6, 2.1], [0.4, 0.14, 0.06], "#fff3b0", null, { j: 0 })); P.push(part(BOX, [0.62, 0.6, 2.1], [0.4, 0.14, 0.06], "#fff3b0", null, { j: 0 }));
      P.push(part(BOX, [0, 1.08, -2.0], [1.7, 0.06, 0.42], color2)); P.push(part(BOX, [-0.6, 0.9, -2.0], [0.06, 0.4, 0.1], color2)); P.push(part(BOX, [0.6, 0.9, -2.0], [0.06, 0.4, 0.1], color2));
    } else {
      P.push(part(CYL, [0, 0.31, 0.72], [0.62, 0.13, 0.62], "#15171a", E.rot(0, 0, 1.5708), { j: 0.05 }));
      P.push(part(CYL, [0, 0.31, -0.72], [0.62, 0.16, 0.62], "#15171a", E.rot(0, 0, 1.5708), { j: 0.05 }));
      P.push(part(BOX, [0, 0.55, 0], [0.26, 0.36, 1.1], "#2a2e34"));
      P.push(part(BOX, [0, 0.86, 0.2], [0.34, 0.26, 0.6], color));
      P.push(part(BOX, [0, 0.74, -0.45], [0.26, 0.1, 0.6], "#1a1c20"));
      P.push(part(BOX, [0, 0.82, 0.78], [0.34, 0.34, 0.3], color2));
      P.push(part(BOX, [0, 0.9, 0.95], [0.2, 0.12, 0.05], "#fff3b0", null, { j: 0 }));
      P.push(part(BOX, [0, 0.8, -0.82], [0.2, 0.08, 0.06], "#ff2a1a", null, { j: 0 }));
      P.push(part(BOX, [0, 1.12, -0.12], [0.36, 0.5, 0.26], color2, E.rot(0, 0.55, 0)));
      P.push(part(ICO, [0, 1.52, 0.2], 0.3, "#f2f2ee"));
      P.push(part(BOX, [0, 1.5, 0.34], [0.22, 0.1, 0.1], "#1a1c20"));
      P.push(part(BOX, [-0.22, 1.1, 0.3], [0.1, 0.1, 0.55], color2, E.rot(0, -0.5, 0))); P.push(part(BOX, [0.22, 1.1, 0.3], [0.1, 0.1, 0.55], color2, E.rot(0, -0.5, 0)));
      P.push(part(BOX, [-0.18, 0.72, 0.05], [0.12, 0.2, 0.55], "#2a2e34")); P.push(part(BOX, [0.18, 0.72, 0.05], [0.12, 0.2, 0.55], "#2a2e34"));
    }
    return (MODELS[key] = P);
  }

  // ------------------------------------------------------------------ vehicles
  function Veh(R, kind, slot, human, color, color2, name) {
    var S = SPEC[kind], T = R.T;
    this.kind = kind; this.S = S; this.slot = slot; this.human = human; this.color = color; this.color2 = color2; this.name = name;
    this.v = 0; this.gear = 1; this.rpm = S.idle; this.shiftT = 0; this.nitro = 1; this.nitroOn = false;
    this.steerS = 0; this.kst = 0; this.r = 0; this.aLat = 0; this.slide = 0; this.rev = false;
    this.lap = -1; this.idx = 0; this.s = 0; this.d = 0; this.prog = 0; this.finished = false; this.finishT = 0; this.place = 0;
    this.lapStart = 0; this.best = 1e9; this.lastLap = 0; this.lapMsg = ""; this.wrong = 0; this.bump = 0; this.msgT = 0; this.msg = "";
    this.camPitch = 0; this.roll = 0; this.fovA = 0; this.thr = 0; this.brk = 0; this.lane = 0; this.laneT = 0; this.auto = !human;
    this.skill = 0.9; this.crashCd = 0; this.ctrl = null; this.accel = 0; this.pitchA = 0;
    // grid position
    var row = slot >> 1, back = 7 + row * 9 + (slot & 1) * 4.5, idx = (T.N - Math.round(back / T.step)) % T.N, lat = (slot & 1) ? 3.6 : -3.6;
    this.x = T.cx[idx] + T.nx[idx] * lat; this.z = T.cz[idx] + T.nz[idx] * lat; this.psi = T.psi[idx];
    this.idx = idx; this.lap = -1;
  }

  function Racing(G, kind) {
    this.G = G; this.kind = kind; this.T = track(); this.t = 0; this.raceT = 0; this.cd = 4.2; this.cdShown = 5; this.state = "count";
    this.sky = { top: "#4f9be0", haze: "#d9ebf5", ground: "#4f9a4c" };
    var self = this, nh = G.mode, i;
    this.V = [];
    var order = [0, 1, 2, 3, 4], humanSlots = nh === 1 ? [3] : [3, 4], ai = 0;
    for (i = 0; i < 5; i++) {
      var hi = humanSlots.indexOf(i), isH = hi >= 0, col, col2;
      if (isH) { col = COLORS[hi]; col2 = hi ? "#f2f2ee" : "#f2f2ee"; }
      else { col = COLORS[2 + (ai % 4)]; col2 = "#1d1f22"; }
      var v = new Veh(this, kind, i, isH, col, col2, isH ? (nh === 1 ? "You" : "P" + (hi + 1)) : NAMES[ai]);
      if (isH) { v.ctrl = G.players[hi].ctrl; v.hi = hi; } else { v.skill = [0.74, 0.86, 0.97][G.diff] * (0.97 + 0.06 * ((ai * 37) % 10) / 10); v.lane = ((ai % 3) - 1) * 3; ai++; }
      this.V.push(v); this.track(v);
    }
    this.humans = this.V.filter(function (v) { return v.human; });
    this.finCount = 0; this.endT = -1; this.over = false;
    this.sorted = this.V.slice();
    this.pathMap = null;
  }
  Racing.prototype.readyText = function () {
    var bike = this.kind === "bike";
    return ["3 laps against 4 rivals. Cross the line first.",
      "Phone: hold it sideways like a " + (bike ? "pair of handlebars" : "steering wheel") + ", screen facing you, and tilt left and right to steer. Allow screen rotation on the phone.",
      "Right thumb is GAS, left thumb is BRAKE. Use the + and - buttons to change gear" + (this.G.auto ? " (the gearbox is on Auto)." : ". Shift up before the revs hit the red zone, and down before slow corners."),
      "NITRO gives a short power boost. Keep off the grass, it slows you down.",
      "Keyboard for player 1: W / S gas and brake, A / D steer, E / Q gears, Space nitro."];
  };

  // ---------------------------------------------------------------- track tracking
  Racing.prototype.track = function (v) {
    var T = this.T, N = T.N, best = 1e18, bi = v.idx, k, j;
    for (k = -5; k <= 10; k++) { j = (v.idx + k + N) % N; var dx = v.x - T.cx[j], dz = v.z - T.cz[j], d = dx * dx + dz * dz; if (d < best) { best = d; bi = j; } }
    var prev = v.idx; v.idx = bi;
    if (prev > N * 0.75 && bi < N * 0.25) { v.lap++; this.onLap(v); } else if (prev < N * 0.25 && bi > N * 0.75) v.lap--;
    var ex = v.x - T.cx[bi], ez = v.z - T.cz[bi];
    v.d = ex * T.nx[bi] + ez * T.nz[bi]; v.s = bi * T.step + ex * T.tx[bi] + ez * T.tz[bi];
    v.prog = v.lap * T.len + v.s;
  };
  Racing.prototype.onLap = function (v) {
    if (this.state !== "race") return;
    if (v.lap >= 1) {
      var lt = this.raceT - v.lapStart; v.lastLap = lt; if (lt < v.best) v.best = lt;
      if (v.human) { v.msg = "Lap " + v.lap + "  " + fmt(lt) + (lt <= v.best ? "  best!" : ""); v.msgT = 2.5; }
    }
    v.lapStart = this.raceT;
    if (v.lap >= LAPS && !v.finished) {
      v.finished = true; v.finishT = this.raceT; v.place = ++this.finCount; v.auto = true;
      if (v.human) { v.msg = "Finished " + ord(v.place) + "!"; v.msgT = 4; this.G.sfx(v.place === 1 ? "win" : "point", 0.8); if (v.ctrl.kind === "pad") this.G.vib(v.ctrl.i, 300); }
    }
  };

  // ---------------------------------------------------------------- controls
  Racing.prototype.readHuman = function (v, dt) {
    var c = v.ctrl, K = Input.keys, H = Input.keyHits, o = { thr: 0, brk: 0, steer: 0, up: false, dn: false, nit: false };
    if (c.kind === "pad" || c.touch) {
      o.thr = c.a ? 1 : 0; o.brk = c.b ? 1 : 0; o.steer = c.st; o.up = c.dDown; o.dn = c.eDown; o.nit = c.f;
    } else if (v.hi === 0) {
      o.thr = (K.KeyW || K.ArrowUp) ? 1 : 0; o.brk = (K.KeyS || K.ArrowDown) ? 1 : 0;
      var tgt = ((K.KeyD || K.ArrowRight) ? 1 : 0) - ((K.KeyA || K.ArrowLeft) ? 1 : 0);
      v.kst += (tgt - v.kst) * Math.min(1, dt * (tgt ? 5 : 10)); o.steer = v.kst;
      o.up = !!(H.KeyE || H.ShiftLeft || H.ShiftRight); o.dn = !!(H.KeyQ || H.ControlLeft); o.nit = !!K.Space;
    }
    if (Math.abs(o.steer) < 0.035) o.steer = 0; else o.steer = Math.sign(o.steer) * Math.pow(Math.min(1, Math.abs(o.steer)), 1.15);
    return o;
  };
  Racing.prototype.readAI = function (v, dt) {
    var T = this.T, N = T.N, S = v.S, spd = Math.max(0, v.v), o = { thr: 0, brk: 0, steer: 0, up: false, dn: false, nit: false };
    var skill = v.skill;
    if (v.human) skill = 0.7;
    else {
      var hum = this.humans[0], gap = hum ? v.prog - hum.prog : 0;
      if (gap > 180) skill *= 0.94; else if (gap < -140) skill *= 1.06;
    }
    // avoid traffic: shift lane away from a car just ahead
    v.laneT -= dt;
    if (v.laneT <= 0) {
      v.laneT = 0.5 + Math.random() * 0.6; var want = v.lane;
      for (var q = 0; q < this.V.length; q++) {
        var w = this.V[q]; if (w === v) continue;
        var ds = w.prog - v.prog, dl = w.d - v.d;
        if (ds > 0 && ds < 16 && Math.abs(dl) < 2.4) want = clamp(v.d + (dl >= 0 ? -3.2 : 3.2), -HW + 3, HW - 3);
      }
      if (want === v.lane && Math.random() < 0.15) want = clamp(v.lane + (Math.random() - 0.5) * 3, -HW + 3.5, HW - 3.5);
      v.lane = want;
    }
    var look = 9 + spd * 0.85, li = (v.idx + Math.round(look / T.step)) % N;
    var tx = T.cx[li] + T.nx[li] * v.lane, tz = T.cz[li] + T.nz[li] * v.lane;
    var dx = tx - v.x, dz = tz - v.z, fx = Math.sin(v.psi), fz = Math.cos(v.psi), rx = Math.cos(v.psi), rz = -Math.sin(v.psi);
    var lat = dx * rx + dz * rz, fwd = dx * fx + dz * fz, L2 = dx * dx + dz * dz;
    var kappa = 2 * lat / Math.max(4, L2), tanD = kappa * S.L, dmax = S.steerMax / (1 + Math.pow(spd / S.fade, 2));
    o.steer = clamp(Math.atan(tanD) / Math.max(0.01, dmax), -1, 1);
    // speed from upcoming curvature
    var cm = 0.003, ahead = Math.ceil((22 + spd * 1.7) / T.step);
    for (var k = 0; k <= ahead; k++) cm = Math.max(cm, T.kap[(v.idx + k) % N]);
    var vt = Math.min(200, Math.sqrt(S.grip * 0.9 * skill / cm)) * (0.9 + 0.1 * skill);
    vt = Math.max(vt, 14);
    if (v.d > HW + KERB || v.d < -HW - KERB) vt = Math.min(vt, 20);
    if (spd < vt - 0.8) o.thr = clamp((vt - spd) / 3, 0.25, 1); else if (spd > vt + 2) o.brk = clamp((spd - vt) / 10, 0.2, 1);
    return o;
  };

  // ---------------------------------------------------------------- physics
  Racing.prototype.step = function (v, dt, inp, locked) {
    var S = v.S, G = this.G, T = this.T, spd = Math.abs(v.v), thr = locked ? 0 : inp.thr, brk = locked ? 0 : inp.brk;
    var ratioOf = function (g) { return S.gears[g - 1] * S.final; };
    var rpmW = spd / S.R * 9.549;
    if (v.shiftT > 0) v.shiftT -= dt;
    var auto = v.auto || G.auto;
    if (!locked) {
      if (auto) {
        var rn = Math.max(S.idle, rpmW * ratioOf(v.gear));
        if (v.shiftT <= 0) {
          if (rn > S.red * (thr > 0.5 ? 0.93 : 0.72) && v.gear < 6) { v.gear++; v.shiftT = 0.2; if (v.human) G.sfx("shift", 0.5); }
          else if (rn < S.red * 0.34 && v.gear > 1) { v.gear--; v.shiftT = 0.12; }
        }
      } else {
        if (inp.up && v.gear < 6) { v.gear++; v.shiftT = 0.22; G.sfx("shift", 0.6); }
        if (inp.dn && v.gear > 1) {
          if (rpmW * ratioOf(v.gear - 1) > S.red * 1.12) { v.msg = "Too fast for gear " + (v.gear - 1); v.msgT = 1; }
          else { v.gear--; v.shiftT = 0.15; G.sfx("shift", 0.6); }
        }
      }
    }
    var rat = ratioOf(v.gear), rpmRaw = rpmW * rat, rpm = Math.max(S.idle, rpmRaw), limited = rpm >= S.red;
    v.rpm += (Math.min(rpm, S.red * 1.02) - v.rpm) * Math.min(1, dt * 14);
    var rT = (v.gear === 1 && spd < 9) ? Math.max(rpm, S.pk * 0.78) : rpm;
    var lug = rpmRaw < S.idle * 0.9 ? Math.max(0.35, rpmRaw / (S.idle * 0.9)) : 1;
    var onRoad = Math.abs(v.d) < HW + KERB + 0.2;
    // nitro
    v.nitroOn = !!(inp.nit && !locked && v.nitro > 0.02 && thr > 0.3);
    if (v.nitroOn) v.nitro = Math.max(0, v.nitro - dt / 3.2); else v.nitro = Math.min(1, v.nitro + dt * 0.07);
    var Fe = thr * torque(S, Math.min(rT, S.red)) * rat * 0.92 / S.R * lug * (v.shiftT > 0 ? 0 : 1) * (limited ? 0 : 1) * (v.nitroOn ? 1.45 : 1);
    var a = 0;
    if (v.v > -0.01) a += Math.min(Fe / S.mass, S.trac * (onRoad ? 1 : 0.6));
    a -= S.drag * (onRoad ? 1 : 2.4) * spd * v.v / S.mass;
    a -= 0.15 * Math.sign(v.v || 0);
    if (!onRoad) { a -= 2.5 * Math.min(1.5, spd / 25) * Math.sign(v.v || 0); if (v.v > 26) v.v -= 10 * dt; }
    if (thr < 0.05 && v.v > 0) a -= (v.rpm / S.red) * 2.6 * (0.4 + 0.6 * ratioOf(v.gear) / ratioOf(1));
    if (brk > 0.02) {
      if (v.v > 0.4) a -= brk * S.brake * (v.slide > 0.3 ? 0.8 : 1);
      else if (thr < 0.1) { v.rev = true; }
    }
    if (v.rev) {
      if (thr > 0.1 && brk < 0.1) { v.rev = false; }
      else if (brk > 0.1) { v.v = Math.max(-7, v.v - 3.2 * dt); a = 0; }
      else { if (v.v < 0) v.v = Math.min(0, v.v + 5 * dt); else v.rev = false; a = 0; }
    }
    v.accel = a; v.v += a * dt;
    if (!v.rev && v.v < 0 && thr > 0) v.v = Math.min(0, v.v + 6 * dt);
    if (locked) v.v = 0;
    spd = Math.abs(v.v);
    // steering
    var st = locked ? 0 : inp.steer;
    v.steerS += (st - v.steerS) * Math.min(1, dt * 14);
    var dmax = S.steerMax / (1 + Math.pow(spd / S.fade, 2)), delta = v.steerS * dmax;
    var rDes = spd * Math.tan(delta) / S.L * (v.v < 0 ? -1 : 1), aLim = S.grip * (onRoad ? 1 : 0.55), aDes = Math.abs(rDes) * spd;
    v.slide = 0;
    if (aDes > aLim && spd > 1) {
      v.slide = aDes / aLim - 1; rDes = Math.sign(rDes) * aLim / spd;
      v.v -= Math.min(2, v.slide) * 3 * dt * Math.sign(v.v);
    }
    v.r = rDes; v.aLat = rDes * spd; v.psi += rDes * dt;
    v.x += Math.sin(v.psi) * v.v * dt; v.z += Math.cos(v.psi) * v.v * dt;
    // barrier
    this.track(v);
    var lim = WALL - 1.1;
    if (Math.abs(v.d) > lim) {
      var sg = Math.sign(v.d), push = Math.abs(v.d) - lim, q = v.idx;
      v.x -= T.nx[q] * push * sg; v.z -= T.nz[q] * push * sg;
      var dif = wrapPi(T.psi[q] - v.psi); v.psi += clamp(dif, -0.4, 0.4) * 0.6;
      if (v.crashCd <= 0 && spd > 3) { v.v *= 0.45; v.bump = 1; v.crashCd = 0.5; if (v.human) { G.sfx("crash", 0.8); if (v.ctrl.kind === "pad") G.vib(v.ctrl.i, 200); } }
      this.track(v);
    }
    v.crashCd -= dt;
    // wrong way
    var dotT = Math.sin(v.psi) * T.tx[v.idx] + Math.cos(v.psi) * T.tz[v.idx];
    if (dotT < -0.3 && v.v > 3) v.wrong += dt; else v.wrong = Math.max(0, v.wrong - dt * 2);
    // camera animation
    v.pitchA += ((-a * 0.0022) - v.pitchA) * Math.min(1, dt * 5);
    var tgtRoll = v.kind === "bike" ? 0.62 * Math.atan(v.aLat / 9.8) : -0.012 * v.aLat / 9.8 * 3;
    v.roll += (tgtRoll - v.roll) * Math.min(1, dt * 7);
    if (v.bump > 0) v.bump = Math.max(0, v.bump - dt * 2.2);
    if (v.msgT > 0) v.msgT -= dt;
  };

  Racing.prototype.collide = function () {
    var V = this.V, G = this.G;
    for (var i = 0; i < V.length; i++) for (var j = i + 1; j < V.length; j++) {
      var a = V[i], b = V[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = a.S.rad + b.S.rad;
      if (d < min && d > 0.001) {
        var ov = (min - d) / 2, nx = dx / d, nz = dz / d;
        a.x -= nx * ov; a.z -= nz * ov; b.x += nx * ov; b.z += nz * ov;
        var rel = Math.abs(a.v - b.v);
        var front = (a.prog > b.prog) ? a : b, back = front === a ? b : a;
        back.v *= 0.94; front.v = Math.max(front.v, back.v) * 0.99;
        if (rel > 3) {
          [a, b].forEach(function (w) { if (w.human && w.crashCd <= 0) { w.bump = 0.7; w.crashCd = 0.4; G.sfx("crash", 0.5); if (w.ctrl.kind === "pad") G.vib(w.ctrl.i, 120); } });
        }
      }
    }
  };

  Racing.prototype.update = function (dt) {
    var G = this.G; Input.raceKeys = performance.now();
    this.t += dt;
    if (this.state === "count") {
      this.cd -= dt;
      var shown = Math.ceil(this.cd);
      if (shown !== this.cdShown && shown >= 1 && shown <= 3) { G.sfx("beep", 0.5); this.cdShown = shown; }
      if (this.cd <= 0) {
        this.state = "race"; this.raceT = 0; G.sfx("go", 0.7);
        this.V.forEach(function (v) { v.lapStart = 0; });
        for (var i = 0; i < this.humans.length; i++) if (this.humans[i].ctrl.kind === "pad") Input.send({ to: this.humans[i].ctrl.i, t: "center" });
      }
    } else if (!this.over) this.raceT += dt;
    var locked = this.state === "count", self = this;
    this.V.forEach(function (v) {
      var inp = (v.human && !v.finished) ? self.readHuman(v, dt) : self.readAI(v, dt);
      if (v.human && locked) { v.thr = inp.thr; }
      self.step(v, dt, inp, locked);
      v.thr = inp.thr; v.brk = inp.brk;
      if (v.human) self.sound(v, inp);
    });
    this.collide();
    // ranking
    this.sorted = this.V.slice().sort(function (a, b) {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished) return a.finishT - b.finishT;
      return b.prog - a.prog;
    });
    this.sorted.forEach(function (v, i) { v.rank = i + 1; });
    var allDone = this.humans.every(function (h) { return h.finished; });
    if (allDone && !this.over) { if (this.endT < 0) this.endT = this.raceT; if (this.raceT - this.endT > 3.2) { this.over = true; G.finish(this.resultObj()); } }
    if (this.raceT > 900 && !this.over) { this.over = true; G.finish(this.resultObj()); }
  };
  Racing.prototype.sound = function (v, inp) {
    var G = this.G, S = v.S, n = (v.rpm - S.idle) / (S.red - S.idle);
    if (G.engine) G.engine(v.hi, (v.kind === "bike" ? 55 : 42) + n * (v.kind === "bike" ? 190 : 150), 0.025 + 0.03 * (inp.thr || 0) + 0.015 * n);
    if (v.slide > 0.25 && Math.random() < 0.08) G.sfx("squeal", 0.3);
  };

  Racing.prototype.resultObj = function () {
    var G = this.G, H = this.humans;
    function line(h) { return (G.mode === 2 ? h.name + ": " : "") + ord(h.place || h.rank) + " place, " + (h.finished ? fmt(h.finishT) : "DNF") + (h.best < 1e8 ? "  (best lap " + fmt(h.best) + ")" : ""); }
    if (G.mode === 1) { var h = H[0]; return { title: h.place === 1 ? "You won!" : ord(h.place || h.rank) + " place", lines: [line(h), h.place <= 3 ? "Podium finish." : "Try a later braking point and shift down for the corners."], win: h.place <= 3 }; }
    var w = H[0].place <= H[1].place ? H[0] : H[1];
    return { title: w.name + " wins!", lines: [line(H[0]), line(H[1])], win: true };
  };
  function fmt(t) { var m = Math.floor(t / 60), s = t - m * 60; return m + ":" + (s < 10 ? "0" : "") + s.toFixed(2); }
  function ord(n) { return n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"); }

  // ---------------------------------------------------------------- rendering
  Racing.prototype.camFor = function (v) {
    var bike = v.kind === "bike", sh = 0, shy = 0;
    var off = !(Math.abs(v.d) < HW + KERB + 0.2);
    if (off) { sh = (Math.random() - 0.5) * 0.004 * Math.min(1, v.v / 20); shy = (Math.random() - 0.5) * 0.03 * Math.min(1, v.v / 20); }
    if (v.bump > 0) { sh += Math.sin(v.bump * 40) * 0.02 * v.bump; shy += Math.sin(v.bump * 33) * 0.06 * v.bump; }
    var dx = Math.sin(v.psi), dz = Math.cos(v.psi), h = bike ? 1.18 : 1.1, fwd = bike ? 0.1 : 0.2;
    return { x: v.x + dx * fwd, y: h + shy, z: v.z + dz * fwd, yaw: v.psi, pitch: -0.025 + v.pitchA + sh, roll: v.roll + sh * 2,
      fov: (bike ? 74 : 72) + Math.min(1, v.v / 60) * 12 + (v.nitroOn ? 7 : 0) };
  };

  function camBasis(cam) {
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cr = Math.cos(cam.roll || 0), sr = Math.sin(cam.roll || 0);
    var F = [sy * cp, sp, cy * cp], R0 = [cy, 0, -sy], U0 = [-sy * sp, cp, -cy * sp];
    var R = [cr * R0[0] - sr * U0[0], cr * R0[1] - sr * U0[1], cr * R0[2] - sr * U0[2]], U = [sr * R0[0] + cr * U0[0], sr * R0[1] + cr * U0[1], sr * R0[2] + cr * U0[2]];
    var M = [R[0], U[0], F[0], R[1], U[1], F[1], R[2], U[2], F[2]];
    return {
      M: M, W: function (a, u, f) { return [cam.x + R[0] * a + U[0] * u + F[0] * f, cam.y + R[1] * a + U[1] * u + F[1] * f, cam.z + R[2] * a + U[2] * u + F[2] * f]; }
    };
  }
  // camera-attached helpers
  function cbox(out, B, a, u, f, sa, su, sf, col, rot, extra) {
    var o = { p: B.W(a, u, f), m: rot ? mul3(B.M, rot) : B.M, s: [sa, su, sf], c: E.hex(col), j: 0.05 };
    if (extra) for (var k in extra) o[k] = extra[k];
    E.emit(out, BOX, o);
  }
  function ctube(out, B, p, q, th, col) {
    var da = q[0] - p[0], du = q[1] - p[1], df = q[2] - p[2], len = Math.hypot(da, du, df);
    if (len < 1e-4) return;
    cbox(out, B, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, th, th, len, col, E.rot(Math.atan2(da, df), Math.asin(du / len), 0));
  }
  function csph(out, B, a, u, f, r, col) { E.emit(out, ICO, { p: B.W(a, u, f), s: r * 2, c: E.hex(col), j: 0.06 }); }

  Racing.prototype.viewmodel = function (out, v, cam) {
    var B = camBasis(cam), st = v.steerS, SUIT = v.color === "#2f7fd0" ? "#1f4f86" : "#8a2a22", SKIN = "#e0a97c", i;
    if (v.kind === "car") {
      // dashboard + cowl
      cbox(out, B, 0, -0.55, 0.62, 2.2, 0.3, 0.9, "#23272d");
      cbox(out, B, 0, -0.43, 0.82, 2.0, 0.05, 0.55, "#2e333b", E.rot(0, 0.1, 0));
      cbox(out, B, 0, -0.82, 0.5, 2.2, 0.5, 0.5, "#1a1d21");
      // hood
      cbox(out, B, 0, -0.64, 2.55, 1.7, 0.1, 2.5, v.color, E.rot(0, -0.06, 0));
      cbox(out, B, -0.8, -0.68, 2.55, 0.08, 0.1, 2.5, "#15171a"); cbox(out, B, 0.8, -0.68, 2.55, 0.08, 0.1, 2.5, "#15171a");
      // pillars + roof
      ctube(out, B, [-0.95, -0.36, 1.05], [-0.74, 0.55, 0.62], 0.07, "#1c1f24"); ctube(out, B, [0.95, -0.36, 1.05], [0.74, 0.55, 0.62], 0.07, "#1c1f24");
      cbox(out, B, 0, 0.68, 0.42, 1.7, 0.06, 0.7, "#23272d");
      cbox(out, B, 0, 0.4, 0.6, 0.22, 0.06, 0.03, "#101215"); cbox(out, B, 0, 0.4, 0.58, 0.2, 0.05, 0.02, "#7f8a96", null, { j: 0 });
      cbox(out, B, -0.98, -0.3, 0.95, 0.05, 0.1, 0.16, "#1c1f24"); cbox(out, B, 0.98, -0.3, 0.95, 0.05, 0.1, 0.16, "#1c1f24");
      // steering wheel
      var cA = 0, cU = -0.33, cF = 0.56, R = 0.17, ang = st * 2.0, seg = 16, prev = null, first = null, pts = [];
      for (i = 0; i < seg; i++) { var th = ang + i / seg * TAU + 1.5708; pts.push([cA + Math.cos(th) * R * 1.12, cU + Math.sin(th) * R, cF - Math.sin(th) * 0.03]); }
      for (i = 0; i < seg; i++) ctube(out, B, pts[i], pts[(i + 1) % seg], 0.035, "#101215");
      ctube(out, B, [cA, cU, cF], pts[0], 0.03, "#2a2e34"); ctube(out, B, [cA, cU, cF], pts[seg / 3 | 0], 0.03, "#2a2e34"); ctube(out, B, [cA, cU, cF], pts[(2 * seg / 3) | 0], 0.03, "#2a2e34");
      cbox(out, B, cA, cU, cF - 0.01, 0.1, 0.1, 0.04, "#3a3f47");
      // hands at 9 and 3 o'clock
      var hl = [cA + Math.cos(ang + 3.1416) * R * 1.12, cU + Math.sin(ang + 3.1416) * R, cF - 0.03], hr = [cA + Math.cos(ang) * R * 1.12, cU + Math.sin(ang) * R, cF - 0.03];
      csph(out, B, hl[0], hl[1], hl[2], 0.045, SKIN); csph(out, B, hr[0], hr[1], hr[2], 0.045, SKIN);
      ctube(out, B, hl, [-0.38, -0.7, -0.05], 0.09, SUIT); ctube(out, B, hr, [0.38, -0.7, -0.05], 0.09, SUIT);
    } else {
      var rl = st * 0.32, c = Math.cos(rl), s = Math.sin(rl);
      var ax = 0, af = 0.62;
      function Y(a, f) { var da = a - ax, df = f - af; return [ax + da * c + df * s, af - da * s + df * c]; }
      function P(a, u, f) { var q = Y(a, f); return [q[0], u, q[1]]; }
      // tank + fairing (fixed to the bike frame)
      cbox(out, B, 0, -0.55, 1.0, 0.42, 0.22, 0.75, v.color, E.rot(0, -0.12, 0));
      cbox(out, B, 0, -0.42, 0.62, 0.3, 0.1, 0.3, "#23272d");
      cbox(out, B, -0.22, -0.72, 0.6, 0.12, 0.5, 0.6, "#1a1d21"); cbox(out, B, 0.22, -0.72, 0.6, 0.12, 0.5, 0.6, "#1a1d21");
      // fork + front fairing turns with the bars
      var fm = P(0, -0.4, 0.98);
      cbox(out, B, fm[0], fm[1], fm[2], 0.28, 0.14, 0.26, v.color2, E.rot(rl, 0, 0));
      var hp = P(0, -0.45, 1.3); cbox(out, B, hp[0], hp[1], hp[2], 0.2, 0.07, 0.05, "#fff3b0", E.rot(rl, 0, 0), { j: 0 });
      // handlebar
      var L0 = P(-0.4, -0.31, 0.5), L1 = P(-0.22, -0.34, 0.58), C0 = P(0, -0.35, 0.6), R1 = P(0.22, -0.34, 0.58), R0 = P(0.4, -0.31, 0.5);
      ctube(out, B, L0, L1, 0.032, "#15171a"); ctube(out, B, L1, C0, 0.032, "#15171a"); ctube(out, B, C0, R1, 0.032, "#15171a"); ctube(out, B, R1, R0, 0.032, "#15171a");
      // mirrors
      var m1 = P(-0.46, -0.17, 0.62), m2 = P(0.46, -0.17, 0.62);
      ctube(out, B, P(-0.36, -0.32, 0.54), m1, 0.015, "#15171a"); ctube(out, B, P(0.36, -0.32, 0.54), m2, 0.015, "#15171a");
      cbox(out, B, m1[0] - 0.02, m1[1] + 0.03, m1[2], 0.09, 0.06, 0.02, "#23272d", E.rot(rl, 0, 0)); cbox(out, B, m2[0] + 0.02, m2[1] + 0.03, m2[2], 0.09, 0.06, 0.02, "#23272d", E.rot(rl, 0, 0));
      // dash display
      var dd = P(0, -0.27, 0.66); cbox(out, B, dd[0], dd[1], dd[2], 0.2, 0.1, 0.03, "#0c1d27", E.rot(rl, -0.4, 0), { j: 0 });
      // gloves + arms
      csph(out, B, L0[0] , L0[1] + 0.01, L0[2] - 0.01, 0.045, "#d8392f"); csph(out, B, R0[0], R0[1] + 0.01, R0[2] - 0.01, 0.045, "#d8392f");
      ctube(out, B, [L0[0], L0[1] + 0.02, L0[2] - 0.06], [-0.42, -0.72, -0.3], 0.07, SUIT); ctube(out, B, [R0[0], R0[1] + 0.02, R0[2] - 0.06], [0.42, -0.72, -0.3], 0.07, SUIT);
      // windscreen edge
      cbox(out, B, 0, -0.17, 0.78, 0.36, 0.01, 0.2, "#9fd2ff", E.rot(0, 0.9, 0), { a: 0.25, j: 0 });
    }
  };

  Racing.prototype.emitVehicle = function (out, w) {
    var P = modelFor(w.kind, w.color, w.color2), lean = w.kind === "bike" ? clamp(-w.roll * 1.0, -0.6, 0.6) : 0;
    var M = E.rot(w.psi, 0, lean);
    E.emitGroup(out, P, M, [w.x, 0, w.z], { seed: w.slot * 13 });
    E.emit(out, BOX, { p: [w.x, 0.04, w.z], m: E.rot(w.psi, 0, 0), s: w.kind === "car" ? [1.95, 0.02, 4.3] : [0.7, 0.02, 2.0], c: [0, 0, 0], a: 0.28, j: 0 });
  };

  Racing.prototype.render = function (ctx, W, H) {
    var G = this.G, T = this.T, N = T.N, vps = G.layout(W, H), self = this;
    Input.raceKeys = performance.now();
    this.humans.forEach(function (v, i) {
      var cam = self.camFor(v), bg = [T.ground], fg = [T.far], dyn = [], vm = [];
      for (var k = -8; k <= 72; k++) { var q = (v.idx + k + N * 2) % N; bg.push(T.bg[q]); fg.push(T.fg[q]); }
      self.V.forEach(function (w) { if (w !== v && Math.abs(w.prog - v.prog) < 300) self.emitVehicle(dyn, w); });
      self.viewmodel(vm, v, cam);
      E.drawView(ctx, vps[i], cam, self.sky, bg, fg.concat([dyn]), i, [vm]);
      self.hud(ctx, vps[i], v, cam);
    });
  };

  Racing.prototype.hud = function (ctx, vp, v, cam) {
    var s = Math.max(11, Math.min(vp.w / 38, vp.h / 20)), cx = vp.x + vp.w / 2, S = v.S, T = this.T;
    ctx.save(); ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip();
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    var F = "system-ui,sans-serif";
    // lap / position panel
    ctx.fillStyle = "rgba(10,20,30,.78)"; ctx.fillRect(vp.x + s * 0.7, vp.y + s * 0.7, s * 9.5, s * 5.2);
    ctx.fillStyle = "#fff"; ctx.font = "800 " + s * 2 + "px " + F;
    ctx.fillText(ord(v.rank || 1), vp.x + s * 1.4, vp.y + s * 2.2); ctx.font = "600 " + s * 1 + "px " + F; ctx.fillStyle = "#9cd0ff";
    ctx.fillText("of " + this.V.length, vp.x + s * 5.2, vp.y + s * 2.4);
    ctx.fillText((this.G.mode === 2 ? v.name + "   " : "") + "Lap " + clamp(v.lap + 1, 1, LAPS) + "/" + LAPS, vp.x + s * 1.4, vp.y + s * 3.9);
    ctx.fillStyle = "#fff"; ctx.fillText(this.state === "race" ? fmt(Math.max(0, this.raceT - v.lapStart)) + (v.best < 1e8 ? "   best " + fmt(v.best) : "") : "--", vp.x + s * 1.4, vp.y + s * 5.2);
    // minimap
    var ms = Math.min(vp.w * 0.24, s * 9.5), mx = vp.x + vp.w - ms - s * 0.7, my = vp.y + s * 0.7, B = T.bounds, sc = Math.min((ms - s) / (B.x1 - B.x0), (ms - s) / (B.z1 - B.z0));
    ctx.fillStyle = "rgba(10,20,30,.78)"; ctx.fillRect(mx, my, ms, ms);
    var ox = mx + ms / 2 - (B.x0 + B.x1) / 2 * sc, oy = my + ms / 2 + (B.z0 + B.z1) / 2 * sc;
    function mp(x, z) { return [ox + x * sc, oy - z * sc]; }
    ctx.strokeStyle = "#8fa0ad"; ctx.lineWidth = Math.max(2, s * 0.35); ctx.lineJoin = "round"; ctx.beginPath();
    for (var i = 0; i <= T.N; i += 3) { var p = mp(T.cx[i % T.N], T.cz[i % T.N]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
    ctx.closePath(); ctx.stroke();
    var sp0 = mp(T.cx[0], T.cz[0]); ctx.fillStyle = "#fff"; ctx.fillRect(sp0[0] - s * 0.5, sp0[1] - 1, s, 2);
    this.V.forEach(function (w) { var p = mp(w.x, w.z); ctx.fillStyle = w === v ? "#fff" : w.color; ctx.beginPath(); ctx.arc(p[0], p[1], w === v ? s * 0.42 : s * 0.3, 0, TAU); ctx.fill(); if (w === v) { ctx.strokeStyle = w.color; ctx.lineWidth = 2; ctx.stroke(); } });
    // speed + gear
    var kmh = Math.abs(v.v) * 3.6, pw = s * 15.5, px = vp.x + vp.w - pw - s * 0.7 - (Input.touch && Input.touch.active ? vp.w * 0.34 : 0), by = vp.y + vp.h - s * 3.6, pcx = px + pw / 2;
    ctx.fillStyle = "rgba(10,20,30,.72)"; ctx.fillRect(px, by - s * 2.9, pw, s * 6.6);
    ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "800 " + s * 3.3 + "px " + F;
    ctx.fillText(Math.round(kmh), pcx - s * 2.6, by - s * 0.5);
    ctx.font = "600 " + s * 0.9 + "px " + F; ctx.fillStyle = "#9cd0ff"; ctx.fillText("km/h", pcx - s * 2.6, by + s * 1.4);
    var gtxt = v.rev || v.v < -0.3 ? "R" : String(v.gear), gcol = (v.rpm > S.red * 0.93 && !(v.auto || this.G.auto)) ? "#ff5a3c" : "#ffd24a";
    ctx.fillStyle = gcol; ctx.font = "800 " + s * 4.2 + "px " + F; ctx.fillText(gtxt, pcx + s * 4.6, by - s * 0.4);
    ctx.font = "600 " + s * 0.8 + "px " + F; ctx.fillStyle = "#9cd0ff"; ctx.fillText((v.auto || this.G.auto) ? "AUTO" : "GEAR", pcx + s * 4.6, by + s * 1.5);
    // rev bar
    var bw = pw - s * 1.4, bx = px + s * 0.7, ry = by + s * 2.3, n = 24, rp = clamp((v.rpm - S.idle) / (S.red - S.idle), 0, 1);
    for (i = 0; i < n; i++) { var f = i / n, on = f < rp; ctx.fillStyle = on ? (f > 0.86 ? "#ff4a3a" : f > 0.68 ? "#ffd24a" : "#7fe0c0") : "rgba(255,255,255,.16)"; ctx.fillRect(bx + i * bw / n + 1, ry, bw / n - 2, s * 0.65); }
    // nitro bar
    ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.fillRect(vp.x + s * 0.7, vp.y + vp.h - s * 1.7, s * 7, s * 0.7);
    ctx.fillStyle = v.nitroOn ? "#ff8a3c" : "#6bb8ff"; ctx.fillRect(vp.x + s * 0.7, vp.y + vp.h - s * 1.7, s * 7 * v.nitro, s * 0.7);
    ctx.fillStyle = "#9cd0ff"; ctx.textAlign = "left"; ctx.font = "600 " + s * 0.8 + "px " + F; ctx.fillText("NITRO", vp.x + s * 0.7, vp.y + vp.h - s * 2.3);
    // shift hint
    ctx.textAlign = "center";
    if (!(v.auto || this.G.auto) && v.rpm > S.red * 0.9 && v.gear < 6 && this.state === "race" && Math.floor(this.t * 6) % 2 === 0) { ctx.fillStyle = "#ff5a3c"; ctx.font = "800 " + s * 1.7 + "px " + F; ctx.fillText("SHIFT UP", cx, vp.y + vp.h * 0.62); }
    // messages
    if (v.wrong > 0.6) { ctx.fillStyle = "#ff5a3c"; ctx.font = "800 " + s * 2.4 + "px " + F; ctx.fillText("WRONG WAY", cx, vp.y + vp.h * 0.3); }
    if (v.msgT > 0 && v.msg) { ctx.globalAlpha = Math.min(1, v.msgT); ctx.fillStyle = "#fff"; ctx.font = "800 " + s * 2.2 + "px " + F; ctx.fillText(v.msg, cx, vp.y + vp.h * 0.2); ctx.globalAlpha = 1; }
    if (this.state === "count") {
      var shown = Math.ceil(this.cd);
      if (shown >= 1 && shown <= 3) { ctx.fillStyle = "#fff"; ctx.font = "900 " + s * 8 + "px " + F; ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.lineWidth = 6; ctx.strokeText(shown, cx, vp.y + vp.h * 0.36); ctx.fillText(shown, cx, vp.y + vp.h * 0.36); }
      else { ctx.fillStyle = "#fff"; ctx.font = "700 " + s * 1.5 + "px " + F; ctx.fillText("Hold the wheel straight. Rev with GAS.", cx, vp.y + vp.h * 0.36); }
    } else if (this.raceT < 1.2) { ctx.fillStyle = "#7fe0c0"; ctx.font = "900 " + s * 7 + "px " + F; ctx.fillText("GO!", cx, vp.y + vp.h * 0.36); }
    if (v.finished) { ctx.fillStyle = "rgba(10,20,30,.7)"; ctx.fillRect(vp.x, vp.y + vp.h * 0.38, vp.w, s * 5); ctx.fillStyle = "#ffd24a"; ctx.font = "900 " + s * 3 + "px " + F; ctx.fillText("FINISHED  " + ord(v.place) + "  " + fmt(v.finishT), cx, vp.y + vp.h * 0.38 + s * 2.5); }
    ctx.restore();
  };

  L.Racing = Racing;
})();
