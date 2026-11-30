// Express application: JSON API under /api, the single-page frontend from public/.
const EventEmitter = require("events");
const path = require("path");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const { HttpError } = require("./errors");
const { createAuthRouter } = require("./auth");
const { createTeamsRouter } = require("./teams");
const { createContestsRouter } = require("./contests");
const { SqliteSessionStore } = require("./session-store");
const { createLimits } = require("./limits");
const { csrfGuard } = require("./csrf");

const COOKIE_NAME = "dd.sid";

function createApp({ db, sessionSecret, cookieSecure = false }) {
  const app = express();
  // Route handlers announce team changes here; the realtime layer forwards them to team members.
  const events = new EventEmitter();
  const cookieOptions = { httpOnly: true, sameSite: "lax", secure: cookieSecure };

  // Security headers. The frontend loads only its own files and has no inline scripts or style attributes,
  // so the policy allows nothing but this origin. HTTPS-only headers are sent only when the app runs on HTTPS.
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        "default-src": ["'self'"],
        "script-src": ["'self'"],
        "style-src": ["'self'"],
        "img-src": ["'self'", "data:"],
        "connect-src": ["'self'"],   // fetch() and the Socket.IO WebSocket go to this origin only
        "font-src": ["'self'"],
        "object-src": ["'none'"],
        "base-uri": ["'self'"],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
        ...(cookieSecure ? { "upgrade-insecure-requests": [] } : {}),
      },
    },
    xFrameOptions: { action: "deny" },
    strictTransportSecurity: cookieSecure,
  }));
  if (cookieSecure) app.set("trust proxy", 1);
  app.use("/api", csrfGuard);
  app.use(express.json({ limit: "20kb" }));

  // Sessions live in SQLite, so a restart keeps everyone signed in; logout still deletes the row.
  const sessionStore = new SqliteSessionStore(db);
  const sessionMiddleware = session({
    name: COOKIE_NAME,
    secret: sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: { ...cookieOptions, maxAge: 8 * 60 * 60 * 1000 },
  });
  app.use(sessionMiddleware);

  const limits = createLimits();
  app.use("/api", createAuthRouter({ db, events, limits, cookieName: COOKIE_NAME, cookieOptions }));
  app.use("/api/teams", createTeamsRouter({ db, events, limits }));
  app.use("/api", createContestsRouter({ db, events }));

  app.use("/api", (req, res) => res.status(404).json({ message: "No such API endpoint" }));
  app.use(express.static(path.join(__dirname, "..", "public")));

  // Every error becomes JSON with a message the frontend can show. Details of unexpected errors stay in the server log.
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) {
      return res.status(error.status).json(error.field ? { message: error.message, field: error.field } : { message: error.message });
    }
    if (error.type === "entity.parse.failed") return res.status(400).json({ message: "Request body must be valid JSON" });
    if (error.type === "entity.too.large") return res.status(413).json({ message: "Request body is too large" });
    console.error(error);
    res.status(500).json({ message: "Something went wrong on the server. Please try again." });
  });

  return { app, events, sessionMiddleware, sessionStore };
}

module.exports = { createApp, COOKIE_NAME };
