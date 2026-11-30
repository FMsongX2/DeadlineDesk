// Rate limits for the endpoints an attacker would hammer: password guessing, account spam and invite-code guessing.
// Each app gets its own limiters (in-memory counters), and every limit answers 429 with a message the frontend shows.
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const MINUTE = 60 * 1000;

const limiter = ({ windowMs, limit, message, key, failuresOnly = false }) => rateLimit({
  windowMs,
  limit,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  // Only failed attempts count, so a user who signs in correctly is never slowed down.
  skipSuccessfulRequests: failuresOnly,
  keyGenerator: key,
  handler: (req, res) => res.status(429).json({ message }),
});

const ip = (req) => ipKeyGenerator(req.ip || "unknown");
// The account key uses the email as typed, so unknown and existing emails are limited the same way
// and the limiter cannot be used to find out which accounts exist.
const emailOf = (req) => (req.body && typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "");

function createLimits() {
  return {
    loginPerAccount: limiter({
      windowMs: 15 * MINUTE, limit: 10, failuresOnly: true,
      key: (req) => `${ip(req)}|${emailOf(req)}`,
      message: "Too many failed sign-in attempts for this email. Try again in 15 minutes.",
    }),
    loginPerIp: limiter({
      windowMs: 15 * MINUTE, limit: 50, failuresOnly: true, key: ip,
      message: "Too many failed sign-in attempts from your network. Try again in 15 minutes.",
    }),
    register: limiter({
      windowMs: 60 * MINUTE, limit: 10, key: ip,
      message: "Too many new accounts from your network. Try again in an hour.",
    }),
    join: limiter({
      windowMs: 15 * MINUTE, limit: 20, failuresOnly: true,
      key: (req) => `user:${req.session.userId}`,
      message: "Too many wrong invite codes. Try again in 15 minutes.",
    }),
  };
}

module.exports = { createLimits };
