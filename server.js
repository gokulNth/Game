#!/usr/bin/env node
"use strict";
/*
  Low Poly Sports: local server.
  No dependencies. Needs Node 16 or newer.

  - Serves the game (http://localhost:8080) to your laptop browser.
  - Serves the phone controller over HTTPS (https://<laptop-ip>:8443/pad). Phones only give
    web pages gyroscope access over HTTPS, so a self-signed certificate is made on first run.
  - Relays sensor data from up to two phones to the game over WebSocket.
*/
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

const HOSTED = !!(process.env.RENDER || process.env.NO_HTTPS);   // behind a host (Render) that provides HTTPS
const HTTP_PORT = parseInt(process.env.PORT || "8080", 10);
const HTTPS_PORT = parseInt(process.env.HTTPS_PORT || "8443", 10);
const PUBLIC = path.join(__dirname, "public");
const CERT_DIR = path.join(__dirname, ".cert");

// ---------------------------------------------------------------- network
function lanAddresses() {
  const out = [];
  const nets = os.networkInterfaces();
  Object.keys(nets).forEach((name) => {
    (nets[name] || []).forEach((n) => {
      if (n.family === "IPv4" && !n.internal) out.push(n.address);
    });
  });
  // Prefer typical home-network ranges first.
  out.sort((a, b) => score(b) - score(a));
  return out;
  function score(ip) {
    if (ip.startsWith("192.168.")) return 3;
    if (ip.startsWith("10.")) return 2;
    if (ip.startsWith("172.")) return 1;
    return 0;
  }
}

// ------------------------------------------------- self-signed certificate
// Minimal DER encoder so no openssl binary is needed (works on Windows too).
function derLen(n) {
  if (n < 128) return Buffer.from([n]);
  const bytes = [];
  while (n > 0) { bytes.unshift(n & 255); n >>= 8; }
  return Buffer.from([0x80 | bytes.length].concat(bytes));
}
function der(tag, ...parts) {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), derLen(body.length), body]);
}
function derInt(buf) {
  let b = Buffer.from(buf);
  while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.slice(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return der(0x02, b);
}
function derOid(oid) {
  const p = oid.split(".").map(Number);
  const bytes = [p[0] * 40 + p[1]];
  for (let i = 2; i < p.length; i++) {
    let v = p[i];
    const stack = [v & 127];
    v >>= 7;
    while (v > 0) { stack.unshift((v & 127) | 128); v >>= 7; }
    bytes.push(...stack);
  }
  return der(0x06, Buffer.from(bytes));
}
function utcTime(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return der(0x17, Buffer.from(
    pad(d.getUTCFullYear() % 100) + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) +
    pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + "Z", "ascii"));
}
function makeSelfSigned(ips) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const spki = publicKey.export({ type: "spki", format: "der" });
  const sigAlg = der(0x30, derOid("1.2.840.113549.1.1.11"), der(0x05, Buffer.alloc(0)));
  const name = der(0x30, der(0x31, der(0x30, derOid("2.5.4.3"), der(0x0c, Buffer.from("Low Poly Sports")))));
  const now = new Date();
  const end = new Date(now.getTime() + 365 * 24 * 3600 * 1000);
  const start = new Date(now.getTime() - 24 * 3600 * 1000);
  const validity = der(0x30, utcTime(start), utcTime(end));
  const san = [der(0x82, Buffer.from("localhost"))];
  san.push(der(0x87, Buffer.from([127, 0, 0, 1])));
  ips.forEach((ip) => san.push(der(0x87, Buffer.from(ip.split(".").map(Number)))));
  const ext = (oid, critical, value) =>
    der(0x30, derOid(oid), ...(critical ? [der(0x01, Buffer.from([0xff]))] : []), der(0x04, value));
  const extensions = der(0xa3, der(0x30,
    ext("2.5.29.17", false, der(0x30, ...san)),
    ext("2.5.29.19", true, der(0x30)),
    ext("2.5.29.37", false, der(0x30, derOid("1.3.6.1.5.5.7.3.1")))
  ));
  const serial = derInt(crypto.randomBytes(8));
  const tbs = der(0x30,
    der(0xa0, derInt(Buffer.from([2]))), serial, sigAlg, name, validity, name, spki, extensions);
  const sig = crypto.sign("sha256", tbs, privateKey);
  const cert = der(0x30, tbs, sigAlg, der(0x03, Buffer.concat([Buffer.from([0]), sig])));
  const b64 = cert.toString("base64").match(/.{1,64}/g).join("\n");
  return {
    cert: "-----BEGIN CERTIFICATE-----\n" + b64 + "\n-----END CERTIFICATE-----\n",
    key: privateKey.export({ type: "pkcs8", format: "pem" })
  };
}
function loadCert(ips) {
  const tag = ips.join(",");
  const cf = path.join(CERT_DIR, "cert.pem"), kf = path.join(CERT_DIR, "key.pem"), tf = path.join(CERT_DIR, "ips.txt");
  try {
    if (fs.existsSync(cf) && fs.existsSync(kf) && fs.readFileSync(tf, "utf8") === tag) {
      const c = fs.readFileSync(cf, "utf8");
      // reuse only while it is still valid for at least 30 days
      return { cert: c, key: fs.readFileSync(kf, "utf8") };
    }
  } catch (e) { /* regenerate */ }
  const made = makeSelfSigned(ips);
  try {
    fs.mkdirSync(CERT_DIR, { recursive: true });
    fs.writeFileSync(cf, made.cert); fs.writeFileSync(kf, made.key); fs.writeFileSync(tf, tag);
  } catch (e) { /* cache is optional */ }
  return made;
}

// -------------------------------------------------------------- static files
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon"
};
function handler(req, res) {
  const url = new URL(req.url, "http://x");
  let p = decodeURIComponent(url.pathname);
  if (p === "/info") {
    const ips = lanAddresses();
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ ips, httpsPort: HTTPS_PORT, httpPort: HTTP_PORT, secure: !!state.httpsOk, hosted: HOSTED }));
    return;
  }
  if (p === "/healthz") { res.writeHead(200, { "Content-Type": "text/plain" }); res.end("ok"); return; }
  if (p === "/") p = "/index.html";
  if (p === "/pad") p = "/pad.html";
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); res.end("Forbidden"); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("Not found"); return; }
    const ext = path.extname(file);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": ext === ".jpg" ? "public, max-age=86400" : "no-store" });
    res.end(data);
  });
}

// ------------------------------------------------------------------ websocket
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
function frame(text) {
  const payload = Buffer.from(text, "utf8");
  let head;
  if (payload.length < 126) head = Buffer.from([0x81, payload.length]);
  else if (payload.length < 65536) head = Buffer.from([0x81, 126, payload.length >> 8, payload.length & 255]);
  else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeUInt32BE(0, 2); head.writeUInt32BE(payload.length, 6); }
  return Buffer.concat([head, payload]);
}
class Client {
  constructor(socket, role) {
    this.socket = socket; this.role = role; this.slot = 0; this.buf = Buffer.alloc(0); this.closed = false;
    this.frag = null;
    socket.on("data", (d) => this.onData(d));
    socket.on("close", () => this.close());
    socket.on("error", () => this.close());
    socket.setNoDelay(true);
  }
  send(text) { if (!this.closed) { try { this.socket.write(frame(text)); } catch (e) { this.close(); } } }
  close() {
    if (this.closed) return;
    this.closed = true;
    try { this.socket.destroy(); } catch (e) { /* ignore */ }
    state.onClose(this);
  }
  onData(d) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0, op = b[0] & 15, masked = (b[1] & 128) !== 0;
      let len = b[1] & 127, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = b.readUInt32BE(6); off = 10; }
      if (len > 1 << 20) { this.close(); return; }
      const need = off + (masked ? 4 : 0) + len;
      if (b.length < need) return;
      let payload = b.slice(off + (masked ? 4 : 0), need);
      if (masked) {
        const m = b.slice(off, off + 4);
        const out = Buffer.alloc(payload.length);
        for (let i = 0; i < payload.length; i++) out[i] = payload[i] ^ m[i & 3];
        payload = out;
      }
      this.buf = b.slice(need);
      if (op === 8) { this.close(); return; }
      if (op === 9) { try { this.socket.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload])); } catch (e) { /* ignore */ } continue; }
      if (op === 1 || op === 0) {
        if (op === 1) this.frag = [];
        if (this.frag) this.frag.push(payload);
        if (fin && this.frag) { const text = Buffer.concat(this.frag).toString("utf8"); this.frag = null; state.onMessage(this, text); }
      }
    }
  }
}
function upgrade(req, socket) {
  const url = new URL(req.url, "http://x");
  const key = req.headers["sec-websocket-key"];
  if (url.pathname !== "/ws" || !key) { socket.destroy(); return; }
  const accept = crypto.createHash("sha1").update(key + GUID).digest("base64");
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
  const role = url.searchParams.get("role") === "game" ? "game" : "pad";
  const c = new Client(socket, role);
  c.key = (url.searchParams.get("k") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
  state.onOpen(c);
}

// ------------------------------------------------------------------- relay
// Each game page pairs with its own phones through a private key that the "Connect phone" link and QR code carry.
// On your own Wi-Fi a phone without a key joins the only open game. On a public server, keys keep strangers apart.
const send = (c, o) => { if (c) c.send(typeof o === "string" ? o : JSON.stringify(o)); };
const state = {
  httpsOk: false,
  sessions: new Map(),
  session(key, make) {
    let s = this.sessions.get(key);
    if (!s && make) { s = { key, game: null, pads: [null, null], timer: null }; this.sessions.set(key, s); }
    return s;
  },
  onOpen(c) {
    if (c.role === "game") {
      if (!c.key) c.key = crypto.randomBytes(6).toString("hex");
      const s = this.session(c.key, true);
      if (s.game) s.game.close();
      clearTimeout(s.timer);
      s.game = c; c.sess = s;
      send(c, { t: "hello", role: "game", key: c.key });
      s.pads.forEach((p, i) => { if (p) send(c, { t: "join", p: i }); });
      return;
    }
    let s = c.key ? this.sessions.get(c.key) : null;
    if (!s && !c.key) { const open = [...this.sessions.values()].filter((x) => x.game); if (open.length === 1) s = open[0]; }
    if (!s || !s.game) { send(c, { t: "noroom" }); setTimeout(() => c.close(), 300); return; }
    const slot = s.pads[0] ? (s.pads[1] ? -1 : 1) : 0;
    if (slot < 0) { send(c, { t: "full" }); setTimeout(() => c.close(), 200); return; }
    c.slot = slot; c.sess = s; s.pads[slot] = c;
    send(c, { t: "hello", role: "pad", p: slot });
    send(s.game, { t: "join", p: slot });
    log("Phone " + (slot + 1) + " connected");
  },
  onClose(c) {
    const s = c.sess; if (!s) return;
    if (c.role === "game") {
      if (s.game !== c) return;
      s.game = null;
      s.timer = setTimeout(() => { if (!s.game) { s.pads.forEach((p) => p && p.close()); this.sessions.delete(s.key); } }, 120000);
      return;
    }
    if (s.pads[c.slot] === c) { s.pads[c.slot] = null; send(s.game, { t: "leave", p: c.slot }); log("Phone " + (c.slot + 1) + " disconnected"); }
  },
  onMessage(c, text) {
    const s = c.sess; if (!s) return;
    if (c.role === "pad") { if (s.game) s.game.send(text); return; }
    // game -> phone(s): {to: 0|1|"all", ...}
    let m; try { m = JSON.parse(text); } catch (e) { return; }
    if (m.to === "all") s.pads.forEach((p) => p && p.send(text));
    else if (s.pads[m.to]) s.pads[m.to].send(text);
  }
};

function log(s) { console.log("  " + s); }

// -------------------------------------------------------------------- start
function listen(server, port, label) {
  return new Promise((resolve) => {
    server.on("error", (e) => {
      if (e.code === "EADDRINUSE") console.error("\n  Port " + port + " is already in use. Close the other program or run:  PORT=9000 HTTPS_PORT=9443 node server.js\n");
      else console.error("\n  " + label + " server error: " + e.message + "\n");
      resolve(false);
    });
    server.listen(port, "0.0.0.0", () => resolve(true));
  });
}

(async function main() {
  const ips = lanAddresses();
  const httpServer = http.createServer(handler);
  httpServer.on("upgrade", upgrade);
  const okHttp = await listen(httpServer, HTTP_PORT, "HTTP");
  if (!okHttp) process.exit(1);

  let okHttps = false;
  if (HOSTED) console.log("  Hosted mode: HTTPS is provided by the host, so the local HTTPS server is skipped.");
  else try {
    const creds = loadCert(ips);
    const httpsServer = https.createServer({ key: creds.key, cert: creds.cert }, handler);
    httpsServer.on("upgrade", upgrade);
    okHttps = await listen(httpsServer, HTTPS_PORT, "HTTPS");
  } catch (e) {
    console.error("  Could not create the HTTPS server: " + e.message);
  }
  state.httpsOk = okHttps;

  const line = "  " + "-".repeat(60);
  console.log("\n  LOW POLY SPORTS\n" + line);
  if (HOSTED) { console.log("  Listening on port " + HTTP_PORT + " (hosted)."); console.log(line + "\n"); return; }
  console.log("  1. On this laptop open:   http://localhost:" + HTTP_PORT);
  if (okHttps) {
    (ips.length ? ips : ["<your-laptop-ip>"]).forEach((ip) =>
      console.log("  2. On your phone open:    https://" + ip + ":" + HTTPS_PORT + "/pad"));
    console.log("     (phone and laptop must be on the same Wi-Fi)");
    console.log("     The browser warns about the certificate. That is expected:");
    console.log("     tap Advanced, then Proceed / Visit this website.");
  } else {
    console.log("  Phone controller needs HTTPS and it failed to start (see message above).");
  }
  console.log(line + "\n  Press Ctrl+C to stop.\n");
})();
