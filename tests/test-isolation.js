// Security test 2: User B cannot see, edit or delete User A's records, even by typing their ids (R10).
// Membership decides access: outsiders get 404, members without the owner role get 403,
// and nothing in the request body can claim ownership.
// Run alone with: node --test tests/test-isolation.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp, signUp } = require("./helpers");

let app, alice, bob, team, contest, task;

before(async () => {
  app = await startApp();
  alice = await signUp(app, "Alice");
  bob = await signUp(app, "Bob");
  team = (await alice.post("/api/teams", { name: "Alice's team" })).body.team;
  contest = (await alice.post("/api/contests", {
    teamId: team.id, title: "Secret contest", deadline: "2026-12-05T14:59:00Z", notes: "only for Alice's team",
  })).body.contest;
  task = (await alice.post(`/api/contests/${contest.id}/tasks`, { title: "Secret task", assigneeId: alice.user.id })).body.task;
});
after(async () => { await app.stop(); });

test("an outsider's lists contain none of another team's data", async () => {
  assert.deepEqual((await bob.get("/api/teams")).body.teams, []);
  assert.deepEqual((await bob.get("/api/contests")).body.contests, []);
  assert.deepEqual((await bob.get(`/api/contests?teamId=${team.id}`)).body.contests, []);
  assert.deepEqual((await bob.get("/api/tasks/mine")).body.tasks, []);
});

test("an outsider gets 404 for every id of another team, read or write", async () => {
  const attempts = [
    bob.get(`/api/teams/${team.id}`),
    bob.patch(`/api/teams/${team.id}`, { name: "Taken over" }),
    bob.delete(`/api/teams/${team.id}`),
    bob.post(`/api/teams/${team.id}/invite-code`),
    bob.get(`/api/contests/${contest.id}`),
    bob.patch(`/api/contests/${contest.id}`, { title: "Changed by Bob" }),
    bob.delete(`/api/contests/${contest.id}`),
    bob.post("/api/contests", { teamId: team.id, title: "Planted", deadline: "2026-12-05T00:00:00Z" }),
    bob.post(`/api/contests/${contest.id}/tasks`, { title: "Planted task" }),
    bob.patch(`/api/tasks/${task.id}`, { done: true }),
    bob.delete(`/api/tasks/${task.id}`),
  ];
  for (const res of await Promise.all(attempts)) assert.equal(res.status, 404, res.body.message);

  const seen = (await alice.get(`/api/contests/${contest.id}`)).body;
  assert.equal(seen.contest.title, "Secret contest");
  assert.equal(seen.tasks.length, 1);
  assert.equal(seen.tasks[0].done, false);
  assert.equal((await alice.get(`/api/teams/${team.id}`)).body.team.name, "Alice's team");
});

test("joining with the invite code gives access; owner-only actions stay 403 for members", async () => {
  const joined = await bob.post("/api/teams/join", { inviteCode: team.inviteCode });
  assert.equal(joined.status, 201);
  assert.equal(joined.body.team.inviteCode, null, "members do not see the invite code");
  assert.equal((await bob.post("/api/teams/join", { inviteCode: team.inviteCode })).status, 409);

  assert.equal((await bob.get(`/api/contests/${contest.id}`)).status, 200);
  assert.equal((await bob.patch(`/api/teams/${team.id}`, { name: "Bob's now" })).status, 403);
  assert.equal((await bob.delete(`/api/teams/${team.id}`)).status, 403);
  assert.equal((await bob.delete(`/api/teams/${team.id}/members/${alice.user.id}`)).status, 403);
  assert.equal((await bob.delete(`/api/contests/${contest.id}`)).status, 403, "only the owner or creator deletes a contest");
});

test("the request body cannot choose the owner, creator or team of a record", async () => {
  const created = await bob.post("/api/contests", {
    teamId: team.id, title: "Bob's contest", deadline: "2026-12-10T00:00:00Z",
    createdBy: alice.user.id, created_by: alice.user.id, owner_id: alice.user.id,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.contest.createdBy.id, bob.user.id);

  const moved = await bob.patch(`/api/contests/${created.body.contest.id}`, { teamId: 999, team_id: 999, title: "Renamed" });
  assert.equal(moved.status, 200);
  assert.equal(moved.body.contest.teamId, team.id);

  const outsiderTask = await alice.post(`/api/contests/${contest.id}/tasks`, { title: "x", assigneeId: 999 });
  assert.equal(outsiderTask.status, 400, "tasks can only be assigned to team members");
});

test("a removed member loses access at once and their tasks are unassigned", async () => {
  const assigned = await alice.post(`/api/contests/${contest.id}/tasks`, { title: "Bob's part", assigneeId: bob.user.id });
  assert.equal((await alice.delete(`/api/teams/${team.id}/members/${bob.user.id}`)).status, 200);

  assert.equal((await bob.get(`/api/contests/${contest.id}`)).status, 404);
  assert.equal((await bob.patch(`/api/tasks/${assigned.body.task.id}`, { done: true })).status, 404);
  assert.deepEqual((await bob.get("/api/tasks/mine")).body.tasks, []);
  const tasks = (await alice.get(`/api/contests/${contest.id}`)).body.tasks;
  assert.equal(tasks.find((t) => t.id === assigned.body.task.id).assignee, null);
});
