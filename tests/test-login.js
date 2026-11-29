// Security test 1: an invalid login returns 401 with one uniform message (R8),
// registration validates every field and rejects duplicate emails (R6), and passwords are stored as bcrypt hashes (R7).
// Run alone with: node --test tests/test-login.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, Client, signUp, PASSWORD } = require("./helpers");

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.stop(); });

test("unknown email and wrong password get the same 401 message and no session", async () => {
  await signUp(app, "Alice");
  const visitor = new Client(app.baseUrl);

  const unknown = await visitor.post("/api/login", { email: "nobody@test.com", password: PASSWORD });
  const wrong = await visitor.post("/api/login", { email: "alice@test.com", password: "WrongPassword1!" });

  assert.equal(unknown.status, 401);
  assert.equal(wrong.status, 401);
  assert.equal(unknown.body.message, wrong.body.message);
  assert.equal(unknown.body.message, "Invalid email or password");
  assert.equal(unknown.setCookie, null);
  assert.equal(wrong.setCookie, null);
  assert.equal((await visitor.get("/api/me")).status, 401);
});

test("a correct login returns 200 and an httpOnly, sameSite session cookie", async () => {
  const visitor = new Client(app.baseUrl);
  const res = await visitor.post("/api/login", { email: "ALICE@test.com ", password: PASSWORD });

  assert.equal(res.status, 200);
  assert.match(res.setCookie, /^dd\.sid=/);
  assert.match(res.setCookie, /HttpOnly/i);
  assert.match(res.setCookie, /SameSite=Lax/i);
  assert.equal((await visitor.get("/api/me")).body.user.email, "alice@test.com");
});

test("login without email or password is a 400", async () => {
  const visitor = new Client(app.baseUrl);
  assert.equal((await visitor.post("/api/login", { email: "alice@test.com" })).status, 400);
  assert.equal((await visitor.post("/api/login", {})).status, 400);
});

test("registration validates every field on the server", async () => {
  const visitor = new Client(app.baseUrl);
  const cases = [
    [{ email: "x@test.com", password: PASSWORD }, "name"],
    [{ name: "X", email: "not-an-email", password: PASSWORD }, "email"],
    [{ name: "X", email: "x@test.com", password: "short" }, "password"],
    [{ name: "X", email: "x@test.com", password: "é".repeat(40) }, "password"],   // 80 bytes, over bcrypt's 72
    [{ name: "X".repeat(51), email: "x@test.com", password: PASSWORD }, "name"],
  ];
  for (const [body, field] of cases) {
    const res = await visitor.post("/api/register", body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(res.body.field, field);
  }
});

test("a duplicate email returns 409, whatever its letter case", async () => {
  const res = await new Client(app.baseUrl).post("/api/register", { name: "Alice 2", email: "Alice@Test.com", password: PASSWORD });
  assert.equal(res.status, 409);
  assert.equal(res.body.field, "email");
});

test("passwords are stored as bcrypt hashes with cost 10 or more, never in plaintext", () => {
  const rows = app.db.prepare("SELECT password_hash FROM users").all();
  assert.ok(rows.length > 0);
  for (const { password_hash: hash } of rows) {
    const match = /^\$2[aby]\$(\d{2})\$/.exec(hash);
    assert.ok(match, "hash starts with $2");
    assert.ok(Number(match[1]) >= 10, "bcrypt cost is at least 10");
    assert.ok(!hash.includes(PASSWORD));
  }
});
