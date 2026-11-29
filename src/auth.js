// Registration, login, logout and the current user. Sessions live in express-session (see app.js).
const express = require("express");
const bcrypt = require("bcryptjs");
const { HttpError, asyncHandler } = require("./errors");
const validate = require("./validate");

const BCRYPT_COST = 12;
const LOGIN_FAILED = "Invalid email or password";
// Compared against when the email is unknown, so both failure paths spend the same bcrypt time.
const DUMMY_HASH = bcrypt.hashSync("deadline-desk-timing-guard", BCRYPT_COST);

function requireAuth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ message: "Please sign in first" });
  next();
}

// A new session id on every sign-in, so a session id known before login is useless afterwards.
function startSession(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.userId = userId;
      req.session.save((saveError) => (saveError ? reject(saveError) : resolve()));
    });
  });
}

const publicUser = (user) => ({ id: user.id, name: user.name, email: user.email });

function createAuthRouter({ db, events, cookieName, cookieOptions }) {
  const router = express.Router();

  router.post("/register", asyncHandler(async (req, res) => {
    const body = req.body || {};
    const name = validate.text(body.name, "name", { max: 50, label: "Name" });
    const email = validate.email(body.email);
    const password = validate.password(body.password);

    if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
      throw new HttpError(409, "An account with this email already exists", "email");
    }
    const hash = await bcrypt.hash(password, BCRYPT_COST);
    let result;
    try {
      result = db.prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)").run(name, email, hash);
    } catch (error) {
      // Two sign-ups with the same email at the same moment: the UNIQUE constraint decides.
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") throw new HttpError(409, "An account with this email already exists", "email");
      throw error;
    }
    const user = { id: Number(result.lastInsertRowid), name, email };
    await startSession(req, user.id);
    res.status(201).json({ message: "Account created", user });
  }));

  router.post("/login", asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
      throw new HttpError(400, "Email and password are required");
    }
    const user = db.prepare("SELECT id, name, email, password_hash FROM users WHERE email = ?").get(email.trim().toLowerCase());
    const valid = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !valid) throw new HttpError(401, LOGIN_FAILED);
    await startSession(req, user.id);
    res.json({ message: "Signed in", user: publicUser(user) });
  }));

  router.post("/logout", (req, res, next) => {
    const { userId } = req.session;
    const sessionId = req.sessionID;
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie(cookieName, cookieOptions);
      if (userId) events.emit("logout", { userId, sessionId });
      res.json({ message: "Signed out" });
    });
  });

  router.get("/me", requireAuth, (req, res, next) => {
    const user = db.prepare("SELECT id, name, email FROM users WHERE id = ?").get(req.session.userId);
    if (user) return res.json({ user });
    req.session.destroy((error) => (error ? next(error) : res.status(401).json({ message: "Please sign in first" })));
  });

  return router;
}

module.exports = { createAuthRouter, requireAuth, BCRYPT_COST };
