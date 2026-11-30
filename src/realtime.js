// Live updates with Socket.IO. A socket authenticates with the same session cookie as the API,
// joins one room per team the user belongs to, and only ever receives events for those teams.
// Events carry ids, never team data: clients refetch through the API, which applies the usual checks.
const { Server } = require("socket.io");
const { isSameOriginRequest } = require("./csrf");

const teamRoom = (teamId) => `team:${teamId}`;
const userRoom = (userId) => `user:${userId}`;
const sessionRoom = (sessionId) => `session:${sessionId}`;

function attachRealtime(server, { db, events, sessionMiddleware }) {
  // A page on another site cannot open a socket with the user's cookie (cross-site WebSocket hijacking).
  const io = new Server(server, { allowRequest: (req, callback) => callback(null, isSameOriginRequest(req.headers)) });
  io.engine.use(sessionMiddleware);

  io.use((socket, next) => {
    const { session } = socket.request;
    if (!session || !session.userId) return next(new Error("Please sign in first"));
    socket.data.userId = session.userId;
    socket.data.sessionId = socket.request.sessionID;
    next();
  });

  io.on("connection", (socket) => {
    const { userId, sessionId } = socket.data;
    socket.join([userRoom(userId), sessionRoom(sessionId)]);
    for (const { team_id } of db.prepare("SELECT team_id FROM memberships WHERE user_id = ?").all(userId)) {
      socket.join(teamRoom(team_id));
    }
  });

  events.on("team-change", (change) => io.to(teamRoom(change.teamId)).emit("team:changed", change));

  // Membership changes move every open socket of that user in or out of the team's room immediately.
  events.on("membership", ({ teamId, userId, action }) => {
    if (action === "added") io.in(userRoom(userId)).socketsJoin(teamRoom(teamId));
    else io.in(userRoom(userId)).socketsLeave(teamRoom(teamId));
  });
  events.on("team-deleted", ({ teamId }) => io.in(teamRoom(teamId)).socketsLeave(teamRoom(teamId)));

  // Logging out closes the sockets of that browser session only; other signed-in devices stay connected.
  events.on("logout", ({ sessionId }) => io.in(sessionRoom(sessionId)).disconnectSockets(true));

  return io;
}

module.exports = { attachRealtime };
