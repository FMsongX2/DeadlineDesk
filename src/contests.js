// Contests (the main resource) and their tasks. Every query is limited to teams the session user belongs to.
const express = require("express");
const { HttpError } = require("./errors");
const { requireAuth } = require("./auth");
const { requireMember, contestForUser, taskForUser, roleIn } = require("./access");
const validate = require("./validate");

const STATUSES = ["planning", "in_progress", "submitted", "dropped"];

const CONTEST_SELECT = `
  SELECT c.*, t.name AS team_name, u.name AS creator_name, m.role AS my_role,
    (SELECT COUNT(*) FROM tasks WHERE contest_id = c.id) AS task_count,
    (SELECT COUNT(*) FROM tasks WHERE contest_id = c.id AND done = 1) AS done_count
  FROM contests c
  JOIN memberships m ON m.team_id = c.team_id AND m.user_id = ?
  JOIN teams t ON t.id = c.team_id
  JOIN users u ON u.id = c.created_by
`;

const TASK_SELECT = `
  SELECT k.*, a.name AS assignee_name, cr.name AS creator_name
  FROM tasks k
  LEFT JOIN users a ON a.id = k.assignee_id
  JOIN users cr ON cr.id = k.created_by
`;

const serializeContest = (row, userId) => ({
  id: row.id,
  teamId: row.team_id,
  teamName: row.team_name,
  title: row.title,
  organizer: row.organizer,
  url: row.url,
  deadline: row.deadline,
  status: row.status,
  notes: row.notes,
  createdBy: { id: row.created_by, name: row.creator_name },
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  taskCount: row.task_count,
  doneCount: row.done_count,
  canDelete: row.my_role === "owner" || row.created_by === userId,
});

const serializeTask = (row) => ({
  id: row.id,
  contestId: row.contest_id,
  title: row.title,
  assignee: row.assignee_id ? { id: row.assignee_id, name: row.assignee_name } : null,
  dueDate: row.due_date,
  done: row.done === 1,
  createdBy: { id: row.created_by, name: row.creator_name },
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

function loadContest(db, contestId, userId) {
  return serializeContest(db.prepare(`${CONTEST_SELECT} WHERE c.id = ?`).get(userId, contestId), userId);
}

function loadTask(db, taskId) {
  return serializeTask(db.prepare(`${TASK_SELECT} WHERE k.id = ?`).get(taskId));
}

// An assignee has to be in the contest's team; anything else would leak the task to an outsider.
function checkAssignee(db, teamId, assigneeId) {
  if (assigneeId !== null && !roleIn(db, teamId, assigneeId)) {
    throw new HttpError(400, "The assignee must be a member of this team", "assigneeId");
  }
  return assigneeId;
}

// Reads only the fields present in the body, so PATCH changes exactly what the client sent.
function contestFields(body, { partial }) {
  const fields = {};
  const has = (key) => !partial || Object.prototype.hasOwnProperty.call(body, key);
  if (has("title")) fields.title = validate.text(body.title, "title", { max: 120, label: "Title" });
  if (has("organizer")) fields.organizer = validate.text(body.organizer, "organizer", { min: 0, max: 120, label: "Organizer" });
  if (has("url")) fields.url = validate.optionalUrl(body.url, "url", "Link");
  if (has("deadline")) fields.deadline = validate.dateTime(body.deadline, "deadline", "Deadline");
  if (has("status")) fields.status = validate.oneOf(body.status ?? "planning", "status", STATUSES, "Status");
  if (has("notes")) fields.notes = validate.text(body.notes, "notes", { min: 0, max: 2000, label: "Notes" });
  return fields;
}

function createContestsRouter({ db, events }) {
  const router = express.Router();
  // Mounted at /api, so authentication is limited to this router's paths; unknown /api paths still reach the 404 handler.
  router.use(["/contests", "/tasks"], requireAuth);

  const announce = (teamId, req, kind, action, id) => {
    const by = db.prepare("SELECT id, name FROM users WHERE id = ?").get(req.session.userId);
    events.emit("team-change", { teamId, kind, action, id, by });
  };

  router.get("/contests", (req, res) => {
    const userId = req.session.userId;
    const where = [];
    const params = [userId];
    if (req.query.teamId !== undefined) {
      where.push("c.team_id = ?");
      params.push(validate.id(req.query.teamId, "teamId", "Team id"));
    }
    if (req.query.status !== undefined) {
      where.push("c.status = ?");
      params.push(validate.oneOf(req.query.status, "status", STATUSES, "Status"));
    }
    const sql = `${CONTEST_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY c.deadline, c.id`;
    res.json({ contests: db.prepare(sql).all(...params).map((row) => serializeContest(row, userId)) });
  });

  router.post("/contests", (req, res) => {
    const body = req.body || {};
    const userId = req.session.userId;
    const teamId = validate.id(body.teamId, "teamId", "Team");
    requireMember(db, teamId, userId);
    const f = contestFields(body, { partial: false });
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO contests (team_id, title, organizer, url, deadline, status, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(teamId, f.title, f.organizer, f.url, f.deadline, f.status, f.notes, userId);
    const id = Number(lastInsertRowid);
    announce(teamId, req, "contest", "created", id);
    res.status(201).json({ message: "Contest added", contest: loadContest(db, id, userId) });
  });

  router.get("/contests/:id", (req, res) => {
    const userId = req.session.userId;
    const contest = contestForUser(db, validate.id(req.params.id, "id", "Contest id"), userId);
    const tasks = db.prepare(`${TASK_SELECT} WHERE k.contest_id = ? ORDER BY k.done, k.due_date IS NULL, k.due_date, k.id`)
      .all(contest.id).map(serializeTask);
    res.json({ contest: loadContest(db, contest.id, userId), tasks });
  });

  router.patch("/contests/:id", (req, res) => {
    const userId = req.session.userId;
    const contest = contestForUser(db, validate.id(req.params.id, "id", "Contest id"), userId);
    const f = contestFields(req.body || {}, { partial: true });
    const keys = Object.keys(f);
    if (!keys.length) throw new HttpError(400, "Nothing to update");
    // Column names come from the fixed list in contestFields, never from the request.
    db.prepare(`UPDATE contests SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`)
      .run(...keys.map((k) => f[k]), contest.id);
    announce(contest.team_id, req, "contest", "updated", contest.id);
    res.json({ message: "Contest updated", contest: loadContest(db, contest.id, userId) });
  });

  router.delete("/contests/:id", (req, res) => {
    const userId = req.session.userId;
    const contest = contestForUser(db, validate.id(req.params.id, "id", "Contest id"), userId);
    if (contest.my_role !== "owner" && contest.created_by !== userId) {
      throw new HttpError(403, "Only the team owner or the person who added this contest can delete it");
    }
    db.prepare("DELETE FROM contests WHERE id = ?").run(contest.id);
    announce(contest.team_id, req, "contest", "deleted", contest.id);
    res.json({ message: "Contest deleted" });
  });

  router.post("/contests/:id/tasks", (req, res) => {
    const userId = req.session.userId;
    const contest = contestForUser(db, validate.id(req.params.id, "id", "Contest id"), userId);
    const body = req.body || {};
    const title = validate.text(body.title, "title", { max: 200, label: "Task" });
    const assigneeId = checkAssignee(db, contest.team_id, validate.optionalId(body.assigneeId, "assigneeId", "Assignee"));
    const dueDate = validate.optionalDate(body.dueDate, "dueDate", "Due date");
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO tasks (contest_id, title, assignee_id, due_date, created_by) VALUES (?, ?, ?, ?, ?)
    `).run(contest.id, title, assigneeId, dueDate, userId);
    const id = Number(lastInsertRowid);
    announce(contest.team_id, req, "task", "created", id);
    res.status(201).json({ message: "Task added", task: loadTask(db, id) });
  });

  // Tasks assigned to the session user in every team they belong to, open ones first.
  router.get("/tasks/mine", (req, res) => {
    const userId = req.session.userId;
    const tasks = db.prepare(`
      SELECT k.*, a.name AS assignee_name, cr.name AS creator_name,
        c.title AS contest_title, c.deadline AS contest_deadline, c.team_id, tm.name AS team_name
      FROM tasks k
      JOIN contests c ON c.id = k.contest_id
      JOIN memberships m ON m.team_id = c.team_id AND m.user_id = ?
      JOIN teams tm ON tm.id = c.team_id
      LEFT JOIN users a ON a.id = k.assignee_id
      JOIN users cr ON cr.id = k.created_by
      WHERE k.assignee_id = ?
      ORDER BY k.done, COALESCE(k.due_date, substr(c.deadline, 1, 10)), k.id
    `).all(userId, userId).map((row) => ({
      ...serializeTask(row),
      contest: { id: row.contest_id, title: row.contest_title, deadline: row.contest_deadline },
      team: { id: row.team_id, name: row.team_name },
    }));
    res.json({ tasks });
  });

  router.patch("/tasks/:id", (req, res) => {
    const task = taskForUser(db, validate.id(req.params.id, "id", "Task id"), req.session.userId);
    const body = req.body || {};
    const has = (key) => Object.prototype.hasOwnProperty.call(body, key);
    const f = {};
    if (has("title")) f.title = validate.text(body.title, "title", { max: 200, label: "Task" });
    if (has("assigneeId")) f.assignee_id = checkAssignee(db, task.team_id, validate.optionalId(body.assigneeId, "assigneeId", "Assignee"));
    if (has("dueDate")) f.due_date = validate.optionalDate(body.dueDate, "dueDate", "Due date");
    if (has("done")) {
      if (typeof body.done !== "boolean") throw new HttpError(400, "done must be true or false", "done");
      f.done = body.done ? 1 : 0;
    }
    const keys = Object.keys(f);
    if (!keys.length) throw new HttpError(400, "Nothing to update");
    db.prepare(`UPDATE tasks SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`)
      .run(...keys.map((k) => f[k]), task.id);
    announce(task.team_id, req, "task", "updated", task.id);
    res.json({ message: "Task updated", task: loadTask(db, task.id) });
  });

  router.delete("/tasks/:id", (req, res) => {
    const task = taskForUser(db, validate.id(req.params.id, "id", "Task id"), req.session.userId);
    db.prepare("DELETE FROM tasks WHERE id = ?").run(task.id);
    announce(task.team_id, req, "task", "deleted", task.id);
    res.json({ message: "Task deleted" });
  });

  return router;
}

module.exports = { createContestsRouter, STATUSES };
