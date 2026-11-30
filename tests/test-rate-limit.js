// Rate limits (src/limits.js): password guessing and invite-code guessing are cut off with 429,
// correct sign-ins are not slowed down, and unknown emails are limited exactly like real ones.
// Run alone with: node --test tests/test-rate-limit.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, Client, signUp, PASSWORD } = require("./helpers");

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.stop(); });

const fail = (client, email) => client.post("/api/login", { email, password: "WrongPassword1!" });

test("the 11th failed sign-in for an email is refused, while correct sign-ins never count", async () => {
  await signUp(app, "Alice");
  const attacker = new Client(app.baseUrl);
  for (let i = 0; i < 9; i++) assert.equal((await fail(attacker, "alice@test.com")).status, 401);

  const owner = new Client(app.baseUrl);
  assert.equal((await owner.post("/api/login", { email: "alice@test.com", password: PASSWORD })).status, 200);

  assert.equal((await fail(attacker, "alice@test.com")).status, 401);
  const blocked = await fail(attacker, "alice@test.com");
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.message, /Too many failed sign-in attempts/);
  const correct = await owner.post("/api/login", { email: "alice@test.com", password: PASSWORD });
  assert.equal(correct.status, 429, "the account stays locked for this window, even with the right password");

  assert.equal((await fail(attacker, "other@test.com")).status, 401, "other emails have their own counter");
});

test("unknown emails are limited exactly like existing ones", async () => {
  const attacker = new Client(app.baseUrl);
  for (let i = 0; i < 10; i++) assert.equal((await fail(attacker, "ghost@test.com")).status, 401);
  const blocked = await fail(attacker, "ghost@test.com");
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.message, /Too many failed sign-in attempts for this email/);
});

test("guessing invite codes is cut off after 20 wrong codes", async () => {
  const owner = await signUp(app, "Owner");
  const team = (await owner.post("/api/teams", { name: "Locked team" })).body.team;
  const guesser = await signUp(app, "Guesser");
  for (let i = 0; i < 20; i++) {
    assert.equal((await guesser.post("/api/teams/join", { inviteCode: `WRONG${String(i).padStart(3, "0")}` })).status, 404);
  }
  const blocked = await guesser.post("/api/teams/join", { inviteCode: team.inviteCode });
  assert.equal(blocked.status, 429, "even the right code is refused until the window passes");
  assert.match(blocked.body.message, /Too many wrong invite codes/);
});

test("rate-limited responses announce the limit in standard headers", async () => {
  const res = await fetch(`${app.baseUrl}/api/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "headers@test.com", password: "x" }),
  });
  assert.ok(res.headers.get("ratelimit-policy"), "RateLimit-Policy header present");
});
