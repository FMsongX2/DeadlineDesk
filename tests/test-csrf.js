// CSRF guard (src/csrf.js): state-changing requests from another site are refused with 403, bodies must be JSON,
// requests from this origin (also through a forwarding proxy) work, and sockets follow the same rule.
// Run alone with: node --test tests/test-csrf.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { io } = require("socket.io-client");
const { startApp, signUp } = require("./helpers");

let app, alice;
before(async () => {
  app = await startApp();
  alice = await signUp(app, "Alice");
});
after(async () => { await app.stop(); });

const post = (url, headers, body = JSON.stringify({ name: "Forged team" })) => fetch(app.baseUrl + url, {
  method: "POST", headers: { "Content-Type": "application/json", Cookie: alice.cookie, ...headers }, body,
});
const teamCount = async () => (await alice.get("/api/teams")).body.teams.length;

test("a request whose Origin is another site is refused and changes nothing", async () => {
  const before = await teamCount();
  const res = await post("/api/teams", { Origin: "https://evil.example" });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).message, "Cross-site requests are not allowed");
  assert.equal(await teamCount(), before);
});

test("a browser that marks the request as cross-site is refused even without Origin", async () => {
  const res = await post("/api/teams", { "Sec-Fetch-Site": "cross-site" });
  assert.equal(res.status, 403);
});

test("logout cannot be forced from another site", async () => {
  const res = await post("/api/logout", { Origin: "https://evil.example" }, undefined);
  assert.equal(res.status, 403);
  assert.equal((await alice.get("/api/me")).status, 200, "still signed in");
});

test("requests from this origin, or through a proxy that forwards the host, are accepted", async () => {
  assert.equal((await post("/api/teams", { Origin: app.baseUrl, "Sec-Fetch-Site": "same-origin" })).status, 201);
  const proxied = await post("/api/teams", {
    Origin: "https://demo-3000.app.github.dev", "X-Forwarded-Host": "demo-3000.app.github.dev",
  });
  assert.equal(proxied.status, 201);
});

test("a body that is not JSON is refused with 415", async () => {
  const res = await post("/api/teams", { "Content-Type": "text/plain" }, "name=Forged");
  assert.equal(res.status, 415);
  const form = await post("/api/teams", { "Content-Type": "application/x-www-form-urlencoded" }, "name=Forged");
  assert.equal(form.status, 415);
});

test("a socket opened from another site is refused, one from this origin connects", async () => {
  const connect = (origin) => new Promise((resolve) => {
    const socket = io(app.baseUrl, { extraHeaders: { Cookie: alice.cookie, Origin: origin }, reconnection: false, transports: ["websocket"] });
    socket.on("connect", () => { socket.close(); resolve(true); });
    socket.on("connect_error", () => { socket.close(); resolve(false); });
  });
  assert.equal(await connect("https://evil.example"), false);
  assert.equal(await connect(app.baseUrl), true);
});
