// Builds the whole application (database, Express app, HTTP server, Socket.IO) without listening,
// so server.js and the tests start the same code.
const http = require("http");
const { openDatabase } = require("./db");
const { createApp } = require("./app");
const { attachRealtime } = require("./realtime");

function createDeadlineDesk({ databaseFile, sessionSecret, cookieSecure = false }) {
  if (typeof sessionSecret !== "string" || sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters");
  }
  const db = openDatabase(databaseFile);
  const { app, events, sessionMiddleware, sessionStore } = createApp({ db, sessionSecret, cookieSecure });
  const server = http.createServer(app);
  const io = attachRealtime(server, { db, events, sessionMiddleware });

  const close = () => new Promise((resolve) => {
    io.close();
    sessionStore.close();
    server.closeAllConnections?.();
    server.close(() => {
      db.close();
      resolve();
    });
  });

  return { app, server, io, db, events, sessionMiddleware, close };
}

module.exports = { createDeadlineDesk };
