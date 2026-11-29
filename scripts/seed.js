// Demo data with invented accounts, for the presentation and for classmates trying the app.
//   npm run seed            add the demo data to an empty database
//   npm run seed -- --reset delete the database file first, then add the demo data
// Deadlines are relative to now, so the dashboard always shows upcoming and overdue contests.
require("dotenv").config({ quiet: true });
const fs = require("fs");
const bcrypt = require("bcryptjs");
const { openDatabase } = require("../src/db");
const { BCRYPT_COST } = require("../src/auth");

const file = process.env.DATABASE_FILE || "data/deadline-desk.db";
const PASSWORD = "Password123!";

if (process.argv.includes("--reset")) {
  for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(file + suffix, { force: true });
}
const db = openDatabase(file);

if (db.prepare("SELECT 1 FROM users WHERE email = 'alice@test.com'").get()) {
  console.log("Demo data is already there. Run `npm run seed -- --reset` to start over.");
  process.exit(0);
}

const day = 24 * 60 * 60 * 1000;
// 23:59 Korea time (14:59 UTC), `days` from today.
const deadline = (days) => {
  const d = new Date(Date.now() + days * day);
  d.setUTCHours(14, 59, 0, 0);
  return d.toISOString();
};
const date = (days) => new Date(Date.now() + days * day).toISOString().slice(0, 10);

const hash = bcrypt.hashSync(PASSWORD, BCRYPT_COST);
const addUser = (name, email) => Number(db.prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)").run(name, email, hash).lastInsertRowid);
const addTeam = (name, code, ownerId, memberIds) => {
  const id = Number(db.prepare("INSERT INTO teams (name, invite_code, created_by) VALUES (?, ?, ?)").run(name, code, ownerId).lastInsertRowid);
  db.prepare("INSERT INTO memberships (team_id, user_id, role) VALUES (?, ?, 'owner')").run(id, ownerId);
  for (const userId of memberIds) db.prepare("INSERT INTO memberships (team_id, user_id, role) VALUES (?, ?, 'member')").run(id, userId);
  return id;
};
const addContest = (teamId, createdBy, c) => Number(db.prepare(`
  INSERT INTO contests (team_id, title, organizer, url, deadline, status, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`).run(teamId, c.title, c.organizer, c.url, c.deadline, c.status, c.notes, createdBy).lastInsertRowid);
const addTask = (contestId, createdBy, title, assigneeId, dueDate, done = false) => db.prepare(`
  INSERT INTO tasks (contest_id, title, assignee_id, due_date, done, created_by) VALUES (?, ?, ?, ?, ?, ?)
`).run(contestId, title, assigneeId, dueDate, done ? 1 : 0, createdBy);

db.transaction(() => {
  const alice = addUser("Alice Kim", "alice@test.com");
  const bob = addUser("Bob Lee", "bob@test.com");
  const carol = addUser("Carol Park", "carol@test.com");

  const hackers = addTeam("Weekend Hackers", "HACK2026", alice, [bob]);
  const design = addTeam("Carol's Design Club", "DESIGN26", carol, []);

  const ai = addContest(hackers, alice, {
    title: "Campus AI Idea Contest", organizer: "University Startup Center", url: "https://example.com/campus-ai-contest",
    deadline: deadline(2), status: "in_progress", notes: "Proposal PDF, 10 pages max. Teams of up to 3. Include a 1-minute demo video link.",
  });
  addTask(ai, alice, "Write the problem statement", alice, date(-1), true);
  addTask(ai, alice, "Draft the 10-page proposal", bob, date(1));
  addTask(ai, alice, "Record the 1-minute demo video", alice, date(1));
  addTask(ai, bob, "Proofread and submit on the contest site", alice, date(2));

  const data = addContest(hackers, bob, {
    title: "Public Data Hackathon", organizer: "City Open Data Office", url: "https://example.com/public-data-hackathon",
    deadline: deadline(9), status: "planning", notes: "Must use at least one dataset from the city open data portal.",
  });
  addTask(data, bob, "Pick two candidate datasets", bob, date(3));
  addTask(data, bob, "Build a working prototype", null, date(8));

  const pitch = addContest(hackers, alice, {
    title: "Student Pitch Challenge", organizer: "Global Founders Network", url: "https://example.com/pitch-challenge",
    deadline: deadline(-3), status: "submitted", notes: "Submitted. Results announced next month.",
  });
  addTask(pitch, alice, "Pitch deck", alice, date(-5), true);
  addTask(pitch, alice, "3-minute pitch video", bob, date(-4), true);

  addContest(hackers, alice, {
    title: "Social Impact Startup Competition", organizer: "Youth Venture Foundation", url: "",
    deadline: deadline(21), status: "planning", notes: "Check eligibility: at least one member must be an undergraduate.",
  });

  const ux = addContest(design, carol, {
    title: "UX Design Sprint", organizer: "Design Week Committee", url: "https://example.com/ux-sprint",
    deadline: deadline(5), status: "in_progress", notes: "Figma prototype plus a 5-slide summary.",
  });
  addTask(ux, carol, "User interviews (5 people)", carol, date(2));
})();

console.log(`Demo data added to ${file}.
Accounts (password ${PASSWORD} for all):
  alice@test.com  owner of "Weekend Hackers"
  bob@test.com    member of "Weekend Hackers"
  carol@test.com  owner of "Carol's Design Club" (sees none of Alice's data)
Invite codes: Weekend Hackers HACK2026, Carol's Design Club DESIGN26`);
