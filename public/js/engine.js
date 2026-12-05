"use strict";
/* Tiny low-poly 3D engine: flat-shaded triangles drawn with the 2D canvas.
   World axes: x right, y up, z forward.  yaw 0 looks along +z, positive yaw turns right.
   pitch positive looks up. */
(function () {
  var E = {};
  var D2R = Math.PI / 180;
  E.D2R = D2R;
  E.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  E.lerp = function (a, b, t) { return a + (b - a) * t; };
  E.rnd = function (a, b) { return a + Math.random() * (b - a); };
  E.gauss = function () { var u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185 * v); };

  // ---------------------------------------------------------------- matrices
  function mul3(a, b) {
    return [
      a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
      a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
      a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8]
    ];
  }
  E.mul3 = mul3;
  // R = Ry(yaw) * Rx(pitch up) * Rz(roll)
  E.rot = function (yaw, pitch, roll) {
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch || 0), sx = Math.sin(pitch || 0), cz = Math.cos(roll || 0), sz = Math.sin(roll || 0);
    var Ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
    var Rx = [1, 0, 0, 0, cx, sx, 0, -sx, cx];
    var Rz = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
    return mul3(mul3(Ry, Rx), Rz);
  };
  E.IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  E.apply = function (m, x, y, z) {
    return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
  };

  // ---------------------------------------------------------------- colours
  E.hex = function (h) {
    if (typeof h !== "string") return h;
    h = h.replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
  };
  E.cel = false; E.ink = "rgba(22,14,36,.92)";
  var LX = 0.42, LY = 0.82, LZ = -0.38;
  (function () { var l = Math.sqrt(LX * LX + LY * LY + LZ * LZ); LX /= l; LY /= l; LZ /= l; })();
  E.look = "real";           // "real" (default) or "cel"; set before a game is built
  function shade(c, nx, ny, nz, ds, jit) {
    var d = nx * LX + ny * LY + nz * LZ;
    if (ds) d = Math.abs(d);
    if (d < 0) d = 0;
    if (!E.cel) {
      // realistic: hemisphere ambient (cool sky above, warm bounce below) + warm sun, muted colours, soft clip
      var up = ny * 0.5 + 0.5, hemi = 0.40 + 0.30 * up, kd = 0.82 * d, jj = (jit || 0) * 0.35;
      var gr = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, cr = gr + (c[0] - gr) * 0.82, cg = gr + (c[1] - gr) * 0.82, cb = gr + (c[2] - gr) * 0.82;
      var rr = cr * (hemi * 0.94 + kd * 1.08 + jj) * 0.82, gg = cg * (hemi + kd + jj) * 0.82, bb = cb * (hemi * 1.08 + kd * 0.9 + jj) * 0.82;
      return "rgb(" + Math.min(255, Math.round(rr)) + "," + Math.min(255, Math.round(gg)) + "," + Math.min(255, Math.round(bb)) + ")";
    }
    var k = d < 0.12 ? 0.64 : d < 0.5 ? 0.9 : 1.14;
    var r = Math.min(255, Math.round(c[0] * k)), g = Math.min(255, Math.round(c[1] * k)), b = Math.min(255, Math.round(c[2] * k));
    return "rgb(" + r + "," + g + "," + b + ")";
  }
  var rgbc = {};
  function parseRGB(s) { var m = /(\d+),(\d+),(\d+)/.exec(s), v = m ? [+m[1], +m[2], +m[3]] : [128, 128, 128]; if (Object.keys(rgbc).length > 30000) rgbc = {}; rgbc[s] = v; return v; }
  // soft blob shadow on the ground (realistic look only)
  var SHD = null;
  E.shadow = function (out, x, z, r, a) {
    if (E.cel) return;
    SHD = SHD || E.mesh.disk(16);
    E.emit(out, SHD, { p: [x, 0.03, z], s: [r * 2, 1, r * 2], c: [0, 0, 0], a: a || 0.3, ds: true, j: 0 });
  };
  function hash(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  // ----------------------------------------------------------------- meshes
  function orient(mesh) {
    var v = mesh.v;
    mesh.f.forEach(function (f) {
      var a = v[f[0]], b = v[f[1]], c = v[f[2]];
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      var nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      var cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
      if (nx * cx + ny * cy + nz * cz < 0) { var t = f[1]; f[1] = f[2]; f[2] = t; }
    });
    return mesh;
  }
  var cache = {};
  E.mesh = {
    box: function () {
      if (cache.box) return cache.box;
      var v = [];
      for (var i = 0; i < 8; i++) v.push([(i & 1) ? .5 : -.5, (i & 2) ? .5 : -.5, (i & 4) ? .5 : -.5]);
      var f = [[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]];
      return (cache.box = orient({ v: v, f: f }));
    },
    ico: function () {
      if (cache.ico) return cache.ico;
      var t = (1 + Math.sqrt(5)) / 2, raw = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
      var v = raw.map(function (p) { var l = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]) * 2; return [p[0] / l, p[1] / l, p[2] / l]; });
      var f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
      return (cache.ico = orient({ v: v, f: f }));
    },
    // unit cylinder (radius .5, height 1, y -.5..+.5). rt = top radius relative (0 = cone)
    cyl: function (n, rt) {
      rt = rt === undefined ? 1 : rt;
      var key = "cyl" + n + "_" + rt;
      if (cache[key]) return cache[key];
      var v = [], f = [], i;
      for (i = 0; i < n; i++) { var a = i / n * 6.283185; v.push([Math.cos(a) * .5 * rt, .5, Math.sin(a) * .5 * rt]); }
      for (i = 0; i < n; i++) { var b = i / n * 6.283185; v.push([Math.cos(b) * .5, -.5, Math.sin(b) * .5]); }
      v.push([0, .5, 0]); v.push([0, -.5, 0]);
      for (i = 0; i < n; i++) {
        var j = (i + 1) % n;
        if (rt > 0) { f.push([i, j, n + j]); f.push([i, n + j, n + i]); f.push([i, 2 * n, j]); }
        else f.push([2 * n, n + j, n + i]);
        f.push([n + i, n + j, 2 * n + 1]);
      }
      return (cache[key] = orient({ v: v, f: f }));
    },
    quad: function () {
      if (cache.quad) return cache.quad;
      return (cache.quad = { v: [[-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5]], f: [[0, 3, 2], [0, 2, 1]], flat: true });
    },
    disk: function (n) {
      var key = "disk" + n;
      if (cache[key]) return cache[key];
      var v = [[0, 0, 0]], f = [];
      for (var i = 0; i < n; i++) { var a = i / n * 6.283185; v.push([Math.cos(a) * .5, 0, Math.sin(a) * .5]); }
      for (var k = 0; k < n; k++) f.push([0, 1 + (k + 1) % n, 1 + k]);
      return (cache[key] = { v: v, f: f, flat: true });
    }
  };

  function adjacency(mesh) {
    if (mesh.adj) return mesh.adj;
    var map = {}, a = [];
    mesh.f.forEach(function (f, i) {
      a[i] = [-1, -1, -1];
      for (var k = 0; k < 3; k++) {
        var u = f[k], v = f[(k + 1) % 3], key = u < v ? u + "_" + v : v + "_" + u;
        if (map[key] !== undefined) { var o = map[key]; a[i][k] = o.f; a[o.f][o.k] = i; } else map[key] = { f: i, k: k };
      }
    });
    return (mesh.adj = a);
  }
  // emit: transform mesh into world-space triangles appended to `out`
  // o: p [x,y,z], m rot matrix, s scale (number or [sx,sy,sz]), c colour, j jitter, ds double-sided, own owner id, a alpha
  E.emit = function (out, mesh, o) {
    var p = o.p || [0, 0, 0], m = o.m || null, s = o.s === undefined ? 1 : o.s;
    var sx = typeof s === "number" ? s : s[0], sy = typeof s === "number" ? s : s[1], sz = typeof s === "number" ? s : s[2];
    var c = o.c, j = o.j === undefined ? 0.1 : o.j, ds = !!(o.ds || mesh.flat), own = o.own === undefined ? -1 : o.own, a = o.a === undefined ? 1 : o.a;
    var v = mesh.v, n = v.length, tv = new Array(n), i;
    for (i = 0; i < n; i++) {
      var x = v[i][0] * sx, y = v[i][1] * sy, z = v[i][2] * sz;
      if (m) { var X = m[0] * x + m[1] * y + m[2] * z, Y = m[3] * x + m[4] * y + m[5] * z, Z = m[6] * x + m[7] * y + m[8] * z; x = X; y = Y; z = Z; }
      tv[i] = [x + p[0], y + p[1], z + p[2]];
    }
    var base = o.seed || 0, made = (E.cel && !mesh.flat && o.ol !== false && o.a === undefined) ? new Array(mesh.f.length) : null;
    for (i = 0; i < mesh.f.length; i++) {
      var f = mesh.f[i], A = tv[f[0]], B = tv[f[1]], C = tv[f[2]];
      var ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2];
      var nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      var l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-9) continue;
      nx /= l; ny /= l; nz /= l;
      if (mesh.flat && ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      var tri = {
        p: [A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2]], n: [nx, ny, nz],
        col: shade(c, nx, ny, nz, ds, (hash(base + i) - 0.5) * j), ds: ds, own: own, a: a
      };
      out.push(tri);
      if (made) made[i] = tri;
    }
    if (made) {
      var adj = adjacency(mesh);
      for (i = 0; i < made.length; i++) {
        if (!made[i]) continue;
        var ad = adj[i];
        made[i].e = [ad[0] < 0 ? null : (made[ad[0]] || null), ad[1] < 0 ? null : (made[ad[1]] || null), ad[2] < 0 ? null : (made[ad[2]] || null)];
      }
    }
  };

  // Parts group: [{mesh,p,m,s,c,...}] placed with a rotation M and position P
  E.emitGroup = function (out, parts, M, P, o) {
    o = o || {};
    var gs = o.scale || 1;
    for (var i = 0; i < parts.length; i++) {
      var q = parts[i], lp = q.p || [0, 0, 0];
      if (gs !== 1) { lp = [lp[0] * gs, lp[1] * gs, lp[2] * gs]; }
      var wp = M ? E.apply(M, lp[0], lp[1], lp[2]) : lp;
      var pm = M ? (q.m ? mul3(M, q.m) : M) : (q.m || null);
      E.emit(out, q.mesh, {
        p: [wp[0] + P[0], wp[1] + P[1], wp[2] + P[2]], m: pm, s: gs !== 1 ? (typeof q.s === "number" ? q.s * gs : [q.s[0] * gs, q.s[1] * gs, q.s[2] * gs]) : q.s, c: q.c, j: q.j, ds: q.ds,
        own: o.own === undefined ? -1 : o.own, a: q.a, seed: (o.seed || 0) + i * 31
      });
    }
  };
  E.part = function (mesh, p, s, c, m, extra) {
    var q = { mesh: mesh, p: p, s: s, c: E.hex(c), m: m || null };
    if (extra) for (var k in extra) q[k] = extra[k];
    return q;
  };

  // flat horizontal grid (layer-0 ground). colours: array of two colours to checker/stripe
  E.addGround = function (out, x0, z0, x1, z1, y, nx, nz, colA, colB, stripe) {
    var ca = E.hex(colA), cb = E.hex(colB || colA), dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
    for (var i = 0; i < nx; i++) for (var k = 0; k < nz; k++) {
      var c = (stripe === "z" ? k : stripe === "x" ? i : i + k) % 2 ? cb : ca;
      var X0 = x0 + i * dx, X1 = X0 + dx, Z0 = z0 + k * dz, Z1 = Z0 + dz;
      var col = shade(c, 0, 1, 0, true, 0);
      out.push({ p: [X0, y, Z0, X0, y, Z1, X1, y, Z1], n: [0, 1, 0], col: col, ds: true, own: -1, a: 1 });
      out.push({ p: [X0, y, Z0, X1, y, Z1, X1, y, Z0], n: [0, 1, 0], col: col, ds: true, own: -1, a: 1 });
    }
  };
  // flat rectangle on the ground (lines, markings)
  E.addRect = function (out, x0, z0, x1, z1, y, color, a) {
    var col = shade(E.hex(color), 0, 1, 0, true, 0);
    out.push({ p: [x0, y, z0, x0, y, z1, x1, y, z1], n: [0, 1, 0], col: col, ds: true, own: -1, a: a === undefined ? 1 : a });
    out.push({ p: [x0, y, z0, x1, y, z1, x1, y, z0], n: [0, 1, 0], col: col, ds: true, own: -1, a: a === undefined ? 1 : a });
  };
  // arbitrary quad (p0..p3 counter-clockwise), colour fixed
  E.addQuad = function (out, p0, p1, p2, p3, color, ds, own) {
    var ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], wx = p3[0] - p0[0], wy = p3[1] - p0[1], wz = p3[2] - p0[2];
    var nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= l; ny /= l; nz /= l;
    var col = shade(E.hex(color), nx, ny, nz, !!ds, 0);
    out.push({ p: [p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]], n: [nx, ny, nz], col: col, ds: !!ds, own: own === undefined ? -1 : own, a: 1 });
    out.push({ p: [p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]], n: [nx, ny, nz], col: col, ds: !!ds, own: own === undefined ? -1 : own, a: 1 });
  };
  // vertical wall of many quads (so painter sorting stays sane): from (x0,z0) to (x1,z1), height h
  E.addWall = function (out, x0, z0, x1, z1, y0, h, color, seg, facing) {
    var len = Math.sqrt((x1 - x0) * (x1 - x0) + (z1 - z0) * (z1 - z0));
    var n = Math.max(1, Math.ceil(len / (seg || 4))), rows = Math.max(1, Math.ceil(h / (seg || 4)));
    var cc = E.hex(color);
    for (var i = 0; i < n; i++) for (var r = 0; r < rows; r++) {
      var a0 = i / n, a1 = (i + 1) / n, b0 = y0 + h * r / rows, b1 = y0 + h * (r + 1) / rows;
      var P0 = [x0 + (x1 - x0) * a0, b0, z0 + (z1 - z0) * a0], P1 = [x0 + (x1 - x0) * a1, b0, z0 + (z1 - z0) * a1];
      var P2 = [P1[0], b1, P1[2]], P3 = [P0[0], b1, P0[2]];
      var jc = [cc[0], cc[1], cc[2]];
      var k = 1 + (hash(i * 7 + r * 13 + x0) - 0.5) * 0.08;
      E.addQuad(out, P0, P1, P2, P3, [Math.min(255, jc[0] * k), Math.min(255, jc[1] * k), Math.min(255, jc[2] * k)], true);
    }
  };

  // ------------------------------------------------------------- rendering
  var tmpA = { x: 0, y: 0, z: 0 };
  function camSpace(cam, cs, x, y, z, out) {
    var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    var x1 = dx * cs.cy - dz * cs.sy, z1 = dx * cs.sy + dz * cs.cy;
    out.x = x1; out.z = z1 * cs.cp + dy * cs.sp; out.y = dy * cs.cp - z1 * cs.sp;
    if (cs.sr) { var rx = out.x * cs.cr - out.y * cs.sr; out.y = out.x * cs.sr + out.y * cs.cr; out.x = rx; }
  }
  function camSetup(cam, vp) {
    return {
      cy: Math.cos(cam.yaw), sy: Math.sin(cam.yaw), cp: Math.cos(cam.pitch), sp: Math.sin(cam.pitch),
      cr: Math.cos(cam.roll || 0), sr: Math.sin(cam.roll || 0),
      f: (vp.h / 2) / Math.tan(cam.fov * 0.5 * D2R), cx: vp.x + vp.w / 2, cyy: vp.y + vp.h / 2
    };
  }
  E.project = function (cam, vp, x, y, z) {
    var cs = camSetup(cam, vp), o = { x: 0, y: 0, z: 0 };
    camSpace(cam, cs, x, y, z, o);
    if (o.z < 0.05) return null;
    return [cs.cx + cs.f * o.x / o.z, cs.cyy - cs.f * o.y / o.z, o.z, cs.f / o.z];
  };

  var NEAR = 0.08;
  var vis = [];
  // bgLists: layer-0 lists drawn in order. fgLists: sorted. viewer: index to hide own-tagged tris.
  E.drawView = function (ctx, vp, cam, sky, bgLists, fgLists, viewer, topLists) {
    var cs = camSetup(cam, vp), f = cs.f;
    ctx.save();
    ctx.beginPath(); ctx.rect(vp.x, vp.y, vp.w, vp.h); ctx.clip();
    // sky and ground base
    var hor = cs.cyy + f * Math.tan(cam.pitch);
    var rolled = !!cam.roll, M = rolled ? Math.hypot(vp.w, vp.h) * 0.6 : 0;
    var hy = rolled ? hor : E.clamp(hor, vp.y, vp.y + vp.h);
    if (rolled) { ctx.save(); ctx.translate(cs.cx, cs.cyy); ctx.rotate(-cam.roll); ctx.translate(-cs.cx, -cs.cyy); }
    var gy0 = rolled ? hy - vp.h * 1.2 : vp.y;
    var g = ctx.createLinearGradient(0, gy0, 0, Math.max(gy0 + 1, hy));
    g.addColorStop(0, sky.top); g.addColorStop(1, sky.haze);
    ctx.fillStyle = g; ctx.fillRect(vp.x - M, gy0, vp.w + 2 * M, hy - gy0 + 1);
    var real = !E.cel, hzc = null, fogK = 0;
    if (real) {
      var hm = /^#([0-9a-f]{6})$/i.exec(sky.haze || "");
      if (hm) { hzc = [parseInt(hm[1].substr(0, 2), 16), parseInt(hm[1].substr(2, 2), 16), parseInt(hm[1].substr(4, 2), 16)]; fogK = sky.fog === undefined ? 0.0085 : sky.fog; }
      var gg2 = ctx.createLinearGradient(0, hy, 0, hy + vp.h * 0.3); gg2.addColorStop(0, sky.haze); gg2.addColorStop(1, sky.ground);
      ctx.fillStyle = sky.ground; ctx.fillRect(vp.x - M, hy, vp.w + 2 * M, vp.h * 1.5 + M);
      ctx.fillStyle = gg2; ctx.fillRect(vp.x - M, hy, vp.w + 2 * M, vp.h * 0.3);
    } else { ctx.fillStyle = sky.ground; ctx.fillRect(vp.x - M, hy, vp.w + 2 * M, vp.h * 1.5 + M); }
    if (rolled) ctx.restore();
    var a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 }, c = { x: 0, y: 0, z: 0 };
    var poly = [], li, i, t;
    ctx.lineJoin = "round"; ctx.lineWidth = 1;
    var left = vp.x, right = vp.x + vp.w, top = vp.y, bot = vp.y + vp.h;
    function project(tri, collect) {
      var p = tri.p;
      if (!tri.ds) {
        if ((cam.x - p[0]) * tri.n[0] + (cam.y - p[1]) * tri.n[1] + (cam.z - p[2]) * tri.n[2] <= 0) return null;
      }
      camSpace(cam, cs, p[0], p[1], p[2], a); camSpace(cam, cs, p[3], p[4], p[5], b); camSpace(cam, cs, p[6], p[7], p[8], c);
      if (a.z < NEAR && b.z < NEAR && c.z < NEAR) return null;
      var pts, full = a.z >= NEAR && b.z >= NEAR && c.z >= NEAR;
      if (full) pts = [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z];
      else {
        // clip polygon against near plane
        var vs = [[a.x, a.y, a.z], [b.x, b.y, b.z], [c.x, c.y, c.z]], res = [];
        for (var k = 0; k < 3; k++) {
          var P = vs[k], Q = vs[(k + 1) % 3], pin = P[2] >= NEAR, qin = Q[2] >= NEAR;
          if (pin) res.push(P);
          if (pin !== qin) { var tt = (NEAR - P[2]) / (Q[2] - P[2]); res.push([P[0] + (Q[0] - P[0]) * tt, P[1] + (Q[1] - P[1]) * tt, NEAR]); }
        }
        if (res.length < 3) return null;
        pts = [];
        for (var q = 0; q < res.length; q++) pts.push(res[q][0], res[q][1], res[q][2]);
      }
      var sc = [], minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, dz = 0, n = pts.length / 3;
      for (var u = 0; u < n; u++) {
        var z = pts[u * 3 + 2], sx = cs.cx + f * pts[u * 3] / z, sy = cs.cyy - f * pts[u * 3 + 1] / z;
        sc.push(sx, sy);
        if (sx < minx) minx = sx; if (sx > maxx) maxx = sx; if (sy < miny) miny = sy; if (sy > maxy) maxy = sy;
        dz += z;
      }
      if (maxx < left || minx > right || maxy < top || miny > bot) return null;
      if (maxx - minx < 1.1 && maxy - miny < 1.1) return null;
      return { s: sc, d: dz / n, col: tri.col, a: tri.a, tri: tri, n3: full ? 3 : 0, big: maxx - minx > 7 || maxy - miny > 7 };
    }
    function paint(o) {
      var s = o.s;
      if (o.a !== 1) ctx.globalAlpha = o.a;
      ctx.beginPath(); ctx.moveTo(s[0], s[1]);
      for (var k = 2; k < s.length; k += 2) ctx.lineTo(s[k], s[k + 1]);
      ctx.closePath();
      var fc = o.col;
      if (hzc && o.d > 6) {
        var q = rgbc[fc] || parseRGB(fc), fk = Math.min(0.88, 1 - Math.exp(-(o.d - 6) * fogK));
        fc = "rgb(" + Math.round(q[0] + (hzc[0] - q[0]) * fk) + "," + Math.round(q[1] + (hzc[1] - q[1]) * fk) + "," + Math.round(q[2] + (hzc[2] - q[2]) * fk) + ")";
      }
      ctx.fillStyle = fc; ctx.fill();
      if (o.a === 1 && o.big) { ctx.strokeStyle = fc; ctx.stroke(); }
      if (o.a !== 1) ctx.globalAlpha = 1;
      var tr = o.tri;
      if (E.cel && tr.e && o.n3 === 3) {
        var tp = tr.p, any = false, k2, nb, front, dd, pn;
        for (k2 = 0; k2 < 3; k2++) {
          nb = tr.e[k2]; var draw = false;
          if (nb === null) draw = true;
          else if (nb) {
            pn = nb.p; front = nb.ds || ((cam.x - pn[0]) * nb.n[0] + (cam.y - pn[1]) * nb.n[1] + (cam.z - pn[2]) * nb.n[2] > 0);
            if (!front) draw = true; else if (tr.n[0] * nb.n[0] + tr.n[1] * nb.n[1] + tr.n[2] * nb.n[2] < 0.3) draw = true;
          }
          if (draw) { if (!any) { ctx.beginPath(); any = true; } ctx.moveTo(s[k2 * 2], s[k2 * 2 + 1]); var k3 = (k2 + 1) % 3; ctx.lineTo(s[k3 * 2], s[k3 * 2 + 1]); }
        }
        if (any) { ctx.strokeStyle = E.ink; ctx.lineWidth = Math.max(0.9, Math.min(2.6, 16 / o.d)) * Math.max(0.75, vp.h / 640); ctx.stroke(); ctx.lineWidth = 1; }
      }
    }
    for (li = 0; li < bgLists.length; li++) {
      var L0 = bgLists[li];
      for (i = 0; i < L0.length; i++) { var r0 = project(L0[i]); if (r0) paint(r0); }
    }
    vis.length = 0;
    for (li = 0; li < fgLists.length; li++) {
      var L1 = fgLists[li];
      for (i = 0; i < L1.length; i++) {
        t = L1[i];
        if (t.own === viewer && viewer >= 0) continue;
        var r1 = project(t);
        if (r1) vis.push(r1);
      }
    }
    vis.sort(function (p, q) { return q.d - p.d; });
    for (i = 0; i < vis.length; i++) paint(vis[i]);
    if (topLists) {
      vis.length = 0;
      for (li = 0; li < topLists.length; li++) { var L2 = topLists[li]; for (i = 0; i < L2.length; i++) { var r2 = project(L2[i]); if (r2) vis.push(r2); } }
      vis.sort(function (p, q) { return q.d - p.d; });
      for (i = 0; i < vis.length; i++) paint(vis[i]);
    }
    if (real) {
      // grade: vignette + gentle warm highlight
      var vg = ctx.createRadialGradient(cs.cx, cs.cyy, vp.h * 0.35, cs.cx, cs.cyy, Math.hypot(vp.w, vp.h) * 0.62);
      vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.38)");
      ctx.fillStyle = vg; ctx.fillRect(vp.x, vp.y, vp.w, vp.h);
    }
    ctx.restore();
  };

  // ---------------------------------------------------------------- figures
  // simple low-poly person. returns hand position (world) for attaching items
  var BOX = null, ICO = null;
  E.figure = function (out, o) {
    BOX = BOX || E.mesh.box(); ICO = ICO || E.mesh.ico();
    var x = o.x, z = o.z, yaw = o.yaw, own = o.own === undefined ? -1 : o.own, sc = o.scale || 1;
    var M = E.rot(yaw, 0, 0), skin = o.skin || "#e0a97c", shirt = o.shirt || "#3b82c4", pants = o.pants || "#1f2a44", cap = o.cap;
    E.shadow(out, x, z, 0.55 * sc, 0.3);
    var step = o.walk ? Math.sin(o.walk * 1) * 0.25 : 0;
    var parts = [
      E.part(BOX, [0.13, 0.42, step * 0.5], [0.15, 0.84, 0.17], pants),
      E.part(BOX, [-0.13, 0.42, -step * 0.5], [0.15, 0.84, 0.17], pants),
      E.part(BOX, [0, 1.12, 0], [0.5, 0.62, 0.26], shirt),
      E.part(ICO, [0, 1.62, 0], [0.34, 0.36, 0.34], skin),
      E.part(BOX, [-0.33, 1.14, 0.0], [0.11, 0.58, 0.13], skin)
    ];
    if (cap) parts.push(E.part(BOX, [0, 1.76, 0.04], [0.3, 0.09, 0.36], cap));
    // right arm (item arm): rotates about the shoulder
    var ap = o.armPitch === undefined ? 0.9 : o.armPitch, ay = o.armYaw || 0;
    var AM = E.rot(ay, ap, 0);
    var armLen = 0.58;
    var sh = [0.33, 1.34, 0];
    var armC = E.apply(AM, 0, 0, armLen * 0.5);
    parts.push(E.part(BOX, [sh[0] + armC[0], sh[1] + armC[1], sh[2] + armC[2]], [0.11, 0.11, armLen], skin, AM));
    var tip = E.apply(AM, 0, 0, armLen);
    var hand = [sh[0] + tip[0], sh[1] + tip[1], sh[2] + tip[2]];
    var P = [x, o.y || 0, z];
    if (sc !== 1) { parts.forEach(function (q) { q.p = [q.p[0] * sc, q.p[1] * sc, q.p[2] * sc]; q.s = [q.s[0] * sc, q.s[1] * sc, q.s[2] * sc]; }); hand = [hand[0] * sc, hand[1] * sc, hand[2] * sc]; }
    E.emitGroup(out, parts, M, P, { own: own, seed: Math.floor(x * 10 + z) });
    var hw = E.apply(M, hand[0], hand[1], hand[2]);
    return { p: [hw[0] + P[0], hw[1] + P[1], hw[2] + P[2]], armM: mul3(M, AM), M: M };
  };

  E.tree = function (out, x, z, h, seed) {
    var C = E.mesh.cyl(6, 1), K = E.mesh.cyl(7, 0), s = seed || 0;
    var parts = [E.part(C, [0, h * 0.15, 0], [h * 0.09, h * 0.3, h * 0.09], "#6b4a2b"),
      E.part(K, [0, h * 0.48, 0], [h * 0.55, h * 0.5, h * 0.55], "#2e7d46"),
      E.part(K, [0, h * 0.75, 0], [h * 0.42, h * 0.42, h * 0.42], "#379a55"),
      E.part(K, [0, h * 0.95, 0], [h * 0.26, h * 0.3, h * 0.26], "#41ad62")];
    E.emitGroup(out, parts, E.rot(s, 0, 0), [x, 0, z], { seed: s * 7 });
  };

  window.LPS = window.LPS || {};
  window.LPS.E = E;
})();
