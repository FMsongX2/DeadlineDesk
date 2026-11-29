// Security test 3: an old session cookie stops working after logout (R8),
// every private route needs a session (R9), and signing in issues a new session id.
// Run alone with: node --test tests/test-session.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, Client, signUp, PASSWORD } = require("./helpers");

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.stop(); });

test("a cookie saved before logout is rejected afterwards", async () => {
  const alice = await signUp(app, "Alice");
  const stolen = alice.cookie;   // what an attacker copying the cookie would hold
  assert.equal((await alice.get("/api/me")).status, 200);

  const logout = await alice.post("/api/logout");
  assert.equal(logout.status, 200);
  assert.match(logout.setCookie, /dd\.sid=;/, "the browser is told to drop the cookie");

  const replay = new Client(app.baseUrl);
  replay.cookie = stolen;
  assert.equal((await replay.get("/api/me")).status, 401);
  assert.equal((await replay.get("/api/contests")).status, 401);
  assert.equal((await replay.post("/api/teams", { name: "After logout" })).status, 401);
});

test("every private route answers 401 without a session", async () => {
  const visitor = new Client(app.baseUrl);
  const routes = [
    ["GET", "/api/me"], ["GET", "/api/teams"], ["POST", "/api/teams"], ["POST", "/api/teams/join"],
    ["GET", "/api/teams/1"], ["PATCH", "/api/teams/1"], ["DELETE", "/api/teams/1"],
    ["POST", "/api/teams/1/invite-code"], ["DELETE", "/api/teams/1/members/1"],
    ["GET", "/api/contests"], ["POST", "/api/contests"], ["GET", "/api/contests/1"],
    ["PATCH", "/api/contests/1"], ["DELETE", "/api/contests/1"], ["POST", "/api/contests/1/tasks"],
    ["GET", "/api/tasks/mine"], ["PATCH", "/api/tasks/1"], ["DELETE", "/api/tasks/1"],
  ];
  for (const [method, url] of routes) {
    const res = await visitor.request(method, url, method === "GET" ? undefined : {});
    assert.equal(res.status, 401, `${method} ${url}`);
  }
});

test("signing in issues a new session id and invalidates the previous one", async () => {
  await signUp(app, "Bob");
  const bob = new Client(app.baseUrl);
  await bob.post("/api/login", { email: "bob@test.com", password: PASSWORD });
  const first = bob.cookie;

  await bob.post("/api/login", { email: "bob@test.com", password: PASSWORD });
  assert.notEqual(bob.cookie, first);

  const old = new Client(app.baseUrl);
  old.cookie = first;
  assert.equal((await old.get("/api/me")).status, 401);
  assert.equal((await bob.get("/api/me")).status, 200);
});
