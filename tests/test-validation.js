// Input validation (zod schemas in src/schemas.js): wrong types never reach the database, every error names its
// field with a 400, and unknown keys are ignored.
// Run alone with: node --test tests/test-validation.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, Client, signUp } = require("./helpers");

let app, alice, team, contest;

before(async () => {
  app = await startApp();
  alice = await signUp(app, "Alice");
  team = (await alice.post("/api/teams", { name: "Validators" })).body.team;
  contest = (await alice.post("/api/contests", { teamId: team.id, title: "Typed contest", deadline: "2026-12-05T14:59:00Z" })).body.contest;
});
after(async () => { await app.stop(); });

test("arrays, objects and numbers in text fields are rejected with the field name", async () => {
  const visitor = new Client(app.baseUrl);
  const cases = [
    [visitor, "/api/register", { name: ["Mallory"], email: "m@test.com", password: "Password123!" }, "name"],
    [visitor, "/api/register", { name: "M", email: { $ne: "" }, password: "Password123!" }, "email"],
    [visitor, "/api/register", { name: "M", email: "m@test.com", password: 12345678 }, "password"],
    [alice, "/api/teams", { name: 42 }, "name"],
    [alice, "/api/contests", { teamId: team.id, title: { a: 1 }, deadline: "2026-12-05T00:00:00Z" }, "title"],
    [alice, "/api/contests", { teamId: team.id, title: "X", deadline: 1764950400000 }, "deadline"],
    [alice, "/api/contests", { teamId: team.id, title: "X", deadline: "2026-12-05", url: ["https://example.com"] }, "url"],
    [alice, `/api/contests/${contest.id}/tasks`, { title: "T", assigneeId: [alice.user.id] }, "assigneeId"],
    [alice, `/api/contests/${contest.id}/tasks`, { title: "T", dueDate: 20261205 }, "dueDate"],
  ];
  for (const [client, url, body, field] of cases) {
    const res = await client.post(url, body);
    assert.equal(res.status, 400, `${url} ${JSON.stringify(body)}`);
    assert.equal(res.body.field, field);
  }
});

test("ids may be numbers or digit strings, nothing else", async () => {
  const asString = await alice.post("/api/contests", { teamId: String(team.id), title: "String id", deadline: "2026-12-06T00:00:00Z" });
  assert.equal(asString.status, 201);
  for (const teamId of [`${team.id}.5`, "1e1", -1, 0, true, [team.id]]) {
    const res = await alice.post("/api/contests", { teamId, title: "X", deadline: "2026-12-06T00:00:00Z" });
    assert.equal(res.status, 400, JSON.stringify(teamId));
    assert.equal(res.body.field, "teamId");
  }
  assert.equal((await alice.get("/api/contests/abc")).status, 400);
  assert.equal((await alice.get(`/api/contests?teamId=${team.id};DROP`)).status, 400);
});

test("done must be a real boolean, not a string", async () => {
  const task = (await alice.post(`/api/contests/${contest.id}/tasks`, { title: "Check types" })).body.task;
  for (const done of ["true", 1, null]) {
    const res = await alice.patch(`/api/tasks/${task.id}`, { done });
    assert.equal(res.status, 400, JSON.stringify(done));
    assert.equal(res.body.field, "done");
  }
  assert.equal((await alice.patch(`/api/tasks/${task.id}`, { done: true })).body.task.done, true);
});

test("a body that is not a JSON object is a 400", async () => {
  for (const body of [[1, 2], "text", 7]) {
    const res = await alice.post("/api/teams", body);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
});

test("PATCH changes only the fields sent and ignores unknown keys", async () => {
  const res = await alice.patch(`/api/contests/${contest.id}`, { notes: "Bring the poster", created_by: 99, team_id: 99, sql: "x" });
  assert.equal(res.status, 200);
  assert.equal(res.body.contest.notes, "Bring the poster");
  assert.equal(res.body.contest.title, "Typed contest");
  assert.equal(res.body.contest.teamId, team.id);
  assert.equal(res.body.contest.createdBy.id, alice.user.id);
  assert.equal((await alice.patch(`/api/contests/${contest.id}`, { unknown: 1 })).status, 400, "nothing known to update");
});
