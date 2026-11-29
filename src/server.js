// Builds the whole application (database, Express app, HTTP server) without listening,
// so server.js and the tests start the same code.
const http = require("http");
const { openDatabase } = require("./db");
const { createApp } = require("./app");

function createDeadlineDesk({ databaseFile, sessionSecret, cookieSecure = false }) {
  if (typeof sessionSecret !== "string" || sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters");
  }
  const db = openDatabase(databaseFile);
  const { app, events, sessionMiddleware } = createApp({ db, sessionSecret, cookieSecure });
  const server = http.createServer(app);

  const close = () => new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => {
      db.close();
      resolve();
    });
  });

  return { app, server, db, events, sessionMiddleware, close };
}

module.exports = { createDeadlineDesk };
