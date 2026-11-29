// Every read or change of team data goes through these checks with the session's user id.
// Rule: a team you do not belong to does not exist for you (404); a team action you are not allowed to do is 403.
const { HttpError } = require("./errors");

function roleIn(db, teamId, userId) {
  const row = db.prepare("SELECT role FROM memberships WHERE team_id = ? AND user_id = ?").get(teamId, userId);
  return row ? row.role : null;
}

function requireMember(db, teamId, userId) {
  const role = roleIn(db, teamId, userId);
  if (!role) throw new HttpError(404, "Team not found");
  return role;
}

function requireOwner(db, teamId, userId) {
  const role = requireMember(db, teamId, userId);
  if (role !== "owner") throw new HttpError(403, "Only the team owner can do this");
  return role;
}

// The contest row plus the caller's role in its team, or 404 when the caller is not in that team.
function contestForUser(db, contestId, userId) {
  const contest = db.prepare(`
    SELECT c.*, m.role AS my_role
    FROM contests c
    JOIN memberships m ON m.team_id = c.team_id AND m.user_id = ?
    WHERE c.id = ?
  `).get(userId, contestId);
  if (!contest) throw new HttpError(404, "Contest not found");
  return contest;
}

// The task row plus its team and the caller's role, or 404 when the caller is not in that team.
function taskForUser(db, taskId, userId) {
  const task = db.prepare(`
    SELECT t.*, c.team_id, m.role AS my_role
    FROM tasks t
    JOIN contests c ON c.id = t.contest_id
    JOIN memberships m ON m.team_id = c.team_id AND m.user_id = ?
    WHERE t.id = ?
  `).get(userId, taskId);
  if (!task) throw new HttpError(404, "Task not found");
  return task;
}

module.exports = { roleIn, requireMember, requireOwner, contestForUser, taskForUser };
