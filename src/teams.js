// Teams and memberships. The creator becomes the owner; others join with the team's invite code.
const crypto = require("crypto");
const express = require("express");
const { HttpError } = require("./errors");
const { requireAuth } = require("./auth");
const { requireMember, requireOwner } = require("./access");
const validate = require("./validate");

// 8 characters from 32 unambiguous symbols: 40 bits, easy to read aloud, hard to guess.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newInviteCode() {
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % 32]).join("");
}

function teamSummary(db, teamId, userId) {
  const team = db.prepare(`
    SELECT t.id, t.name, t.invite_code, t.created_at, m.role,
      (SELECT COUNT(*) FROM memberships WHERE team_id = t.id) AS member_count,
      (SELECT COUNT(*) FROM contests WHERE team_id = t.id) AS contest_count,
      (SELECT MIN(deadline) FROM contests
        WHERE team_id = t.id AND status IN ('planning', 'in_progress') AND deadline >= ?) AS next_deadline
    FROM teams t
    JOIN memberships m ON m.team_id = t.id AND m.user_id = ?
    WHERE t.id = ?
  `).get(new Date().toISOString(), userId, teamId);
  return team && serializeTeam(team);
}

const serializeTeam = (row) => ({
  id: row.id,
  name: row.name,
  role: row.role,
  // Only the owner sees the invite code, so only the owner decides who joins.
  inviteCode: row.role === "owner" ? row.invite_code : null,
  memberCount: row.member_count,
  contestCount: row.contest_count,
  nextDeadline: row.next_deadline,
  createdAt: row.created_at,
});

function createTeamsRouter({ db, events }) {
  const router = express.Router();
  router.use(requireAuth);

  const announce = (teamId, req, kind, action, id) => {
    const by = db.prepare("SELECT id, name FROM users WHERE id = ?").get(req.session.userId);
    events.emit("team-change", { teamId, kind, action, id, by });
  };

  router.get("/", (req, res) => {
    const ids = db.prepare("SELECT team_id FROM memberships WHERE user_id = ?").all(req.session.userId);
    const teams = ids.map(({ team_id }) => teamSummary(db, team_id, req.session.userId))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ teams });
  });

  router.post("/", (req, res) => {
    const name = validate.text((req.body || {}).name, "name", { max: 60, label: "Team name" });
    const userId = req.session.userId;
    const create = db.transaction(() => {
      for (;;) {
        try {
          const { lastInsertRowid } = db.prepare("INSERT INTO teams (name, invite_code, created_by) VALUES (?, ?, ?)")
            .run(name, newInviteCode(), userId);
          db.prepare("INSERT INTO memberships (team_id, user_id, role) VALUES (?, ?, 'owner')").run(lastInsertRowid, userId);
          return Number(lastInsertRowid);
        } catch (error) {
          if (error.code !== "SQLITE_CONSTRAINT_UNIQUE") throw error;   // invite code collision: draw again
        }
      }
    });
    const teamId = create();
    // The creator's open pages join the new team's realtime room without reconnecting.
    events.emit("membership", { teamId, userId, action: "added" });
    res.status(201).json({ message: "Team created", team: teamSummary(db, teamId, userId) });
  });

  router.post("/join", (req, res) => {
    const code = validate.text((req.body || {}).inviteCode, "inviteCode", { max: 20, label: "Invite code" }).toUpperCase();
    const team = db.prepare("SELECT id FROM teams WHERE invite_code = ?").get(code);
    if (!team) throw new HttpError(404, "No team uses this invite code", "inviteCode");
    const userId = req.session.userId;
    if (db.prepare("SELECT 1 FROM memberships WHERE team_id = ? AND user_id = ?").get(team.id, userId)) {
      throw new HttpError(409, "You are already in this team", "inviteCode");
    }
    db.prepare("INSERT INTO memberships (team_id, user_id, role) VALUES (?, ?, 'member')").run(team.id, userId);
    events.emit("membership", { teamId: team.id, userId, action: "added" });
    announce(team.id, req, "member", "created", userId);
    res.status(201).json({ message: "Joined the team", team: teamSummary(db, team.id, userId) });
  });

  router.get("/:teamId", (req, res) => {
    const teamId = validate.id(req.params.teamId, "teamId", "Team id");
    requireMember(db, teamId, req.session.userId);
    const members = db.prepare(`
      SELECT u.id, u.name, u.email, m.role, m.joined_at
      FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.team_id = ?
      ORDER BY m.role = 'owner' DESC, u.name COLLATE NOCASE
    `).all(teamId).map((m) => ({ id: m.id, name: m.name, email: m.email, role: m.role, joinedAt: m.joined_at }));
    res.json({ team: teamSummary(db, teamId, req.session.userId), members });
  });

  router.patch("/:teamId", (req, res) => {
    const teamId = validate.id(req.params.teamId, "teamId", "Team id");
    requireOwner(db, teamId, req.session.userId);
    const name = validate.text((req.body || {}).name, "name", { max: 60, label: "Team name" });
    db.prepare("UPDATE teams SET name = ? WHERE id = ?").run(name, teamId);
    announce(teamId, req, "team", "updated", teamId);
    res.json({ message: "Team renamed", team: teamSummary(db, teamId, req.session.userId) });
  });

  router.delete("/:teamId", (req, res) => {
    const teamId = validate.id(req.params.teamId, "teamId", "Team id");
    requireOwner(db, teamId, req.session.userId);
    announce(teamId, req, "team", "deleted", teamId);
    db.prepare("DELETE FROM teams WHERE id = ?").run(teamId);   // memberships, contests and tasks cascade
    events.emit("team-deleted", { teamId });
    res.json({ message: "Team deleted" });
  });

  router.post("/:teamId/invite-code", (req, res) => {
    const teamId = validate.id(req.params.teamId, "teamId", "Team id");
    requireOwner(db, teamId, req.session.userId);
    for (;;) {
      try {
        db.prepare("UPDATE teams SET invite_code = ? WHERE id = ?").run(newInviteCode(), teamId);
        break;
      } catch (error) {
        if (error.code !== "SQLITE_CONSTRAINT_UNIQUE") throw error;
      }
    }
    announce(teamId, req, "team", "updated", teamId);
    res.json({ message: "New invite code created; the old one no longer works", team: teamSummary(db, teamId, req.session.userId) });
  });

  // The owner removes a member, or a member leaves. Their open tasks in this team become unassigned.
  router.delete("/:teamId/members/:userId", (req, res) => {
    const teamId = validate.id(req.params.teamId, "teamId", "Team id");
    const targetId = validate.id(req.params.userId, "userId", "User id");
    const me = req.session.userId;
    const myRole = requireMember(db, teamId, me);
    if (targetId === me) {
      if (myRole === "owner") throw new HttpError(409, "The owner cannot leave. Delete the team instead.");
    } else if (myRole !== "owner") {
      throw new HttpError(403, "Only the team owner can remove members");
    }
    const target = db.prepare("SELECT role FROM memberships WHERE team_id = ? AND user_id = ?").get(teamId, targetId);
    if (!target) throw new HttpError(404, "Member not found");
    db.transaction(() => {
      db.prepare("DELETE FROM memberships WHERE team_id = ? AND user_id = ?").run(teamId, targetId);
      db.prepare("UPDATE tasks SET assignee_id = NULL WHERE assignee_id = ? AND contest_id IN (SELECT id FROM contests WHERE team_id = ?)")
        .run(targetId, teamId);
    })();
    // Announce before the room change so the removed member's open pages also hear it and leave the team view.
    announce(teamId, req, "member", "deleted", targetId);
    events.emit("membership", { teamId, userId: targetId, action: "removed" });
    res.json({ message: targetId === me ? "You left the team" : "Member removed" });
  });

  return router;
}

module.exports = { createTeamsRouter };
