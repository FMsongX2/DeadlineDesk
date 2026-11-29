// Realtime extension: live updates follow the same rules as the API. Sockets need a session,
// only team members receive a team's events, removal and logout cut the stream at once.
// Run alone with: node --test tests/test-realtime.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { io } = require("socket.io-client");
const { startApp, signUp } = require("./helpers");

let app, alice, bob, carol, team;
const sockets = [];

function connect(cookie) {
  return new Promise((resolve) => {
    const socket = io(app.baseUrl, { extraHeaders: cookie ? { Cookie: cookie } : {}, reconnection: false });
    sockets.push(socket);
    const events = [];
    socket.on("team:changed", (event) => events.push(event));
    socket.on("connect", () => resolve({ socket, events, connected: true }));
    socket.on("connect_error", (error) => resolve({ socket, events, connected: false, error: error.message }));
  });
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

before(async () => {
  app = await startApp();
  alice = await signUp(app, "Alice");
  bob = await signUp(app, "Bob");
  carol = await signUp(app, "Carol");
  team = (await alice.post("/api/teams", { name: "Live team" })).body.team;
  await bob.post("/api/teams/join", { inviteCode: team.inviteCode });
});
after(async () => {
  sockets.forEach((s) => s.close());
  await app.stop();
});

test("a socket without a signed-in session is refused", async () => {
  const anonymous = await connect(null);
  assert.equal(anonymous.connected, false);
  assert.equal(anonymous.error, "Please sign in first");
});

test("only members of the team receive its changes", async () => {
  const [a, b, c] = await Promise.all([connect(alice.cookie), connect(bob.cookie), connect(carol.cookie)]);
  await alice.post("/api/contests", { teamId: team.id, title: "Live contest", deadline: "2026-12-05T00:00:00Z" });
  await settle();

  for (const member of [a, b]) {
    assert.equal(member.events.length, 1);
    assert.deepEqual(member.events[0], {
      teamId: team.id, kind: "contest", action: "created", id: member.events[0].id, by: { id: alice.user.id, name: "Alice" },
    });
  }
  assert.equal(c.events.length, 0, "an outsider hears nothing");
  assert.equal("title" in b.events[0], false, "events carry ids, not team data");
});

test("a team created after connecting streams its changes to the creator at once", async () => {
  const c = await connect(carol.cookie);
  const own = (await carol.post("/api/teams", { name: "Carol's new team" })).body.team;
  await settle();
  await carol.post("/api/contests", { teamId: own.id, title: "Fresh contest", deadline: "2026-12-07T00:00:00Z" });
  await carol.post(`/api/teams/${own.id}/invite-code`);
  await settle();

  assert.deepEqual(c.events.map((e) => `${e.teamId}:${e.kind}:${e.action}`), [`${own.id}:contest:created`, `${own.id}:team:updated`]);
});

test("a removed member hears the removal, then nothing more", async () => {
  const b = await connect(bob.cookie);
  await alice.delete(`/api/teams/${team.id}/members/${bob.user.id}`);
  await settle();
  await alice.post("/api/contests", { teamId: team.id, title: "After removal", deadline: "2026-12-06T00:00:00Z" });
  await settle();

  assert.deepEqual(b.events.map((e) => `${e.kind}:${e.action}`), ["member:deleted"]);
});

test("logout closes the socket and the old cookie cannot reconnect", async () => {
  const a = await connect(alice.cookie);
  const cookie = alice.cookie;
  const closed = new Promise((resolve) => a.socket.on("disconnect", resolve));
  await alice.post("/api/logout");
  assert.equal(await closed, "io server disconnect");

  const again = await connect(cookie);
  assert.equal(again.connected, false);
});
