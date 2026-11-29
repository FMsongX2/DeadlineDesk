// Server-side validation. Each function returns the cleaned value or throws HttpError 400 naming the field,
// so the frontend can show the message next to the right input.
const { HttpError } = require("./errors");

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function text(value, field, { min = 1, max, label = field } = {}) {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") throw new HttpError(400, `${label} must be text`, field);
  const clean = value.trim();
  if (clean.length < min) {
    throw new HttpError(400, min === 1 ? `${label} is required` : `${label} must be at least ${min} characters`, field);
  }
  if (clean.length > max) throw new HttpError(400, `${label} must be ${max} characters or fewer`, field);
  return clean;
}

function email(value) {
  const clean = text(value, "email", { max: 254, label: "Email" }).toLowerCase();
  if (!EMAIL.test(clean)) throw new HttpError(400, "Enter a valid email address", "email");
  return clean;
}

// bcrypt only uses the first 72 bytes, so longer passwords are rejected instead of silently truncated.
function password(value) {
  if (typeof value !== "string" || value.length < 8) {
    throw new HttpError(400, "Password must be at least 8 characters", "password");
  }
  if (Buffer.byteLength(value, "utf8") > 72) {
    throw new HttpError(400, "Password must be 72 bytes or fewer", "password");
  }
  return value;
}

function oneOf(value, field, allowed, label = field) {
  if (!allowed.includes(value)) throw new HttpError(400, `${label} must be one of: ${allowed.join(", ")}`, field);
  return value;
}

// Accepts any timestamp Date can parse and stores it as UTC ISO 8601, so sorting by text sorts by time.
function dateTime(value, field, label = field) {
  if (typeof value !== "string" || !value.trim()) throw new HttpError(400, `${label} is required`, field);
  const time = Date.parse(value);
  if (Number.isNaN(time)) throw new HttpError(400, `${label} must be a valid date and time`, field);
  return new Date(time).toISOString();
}

// Calendar date without time (YYYY-MM-DD), or null when empty.
function optionalDate(value, field, label = field) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new HttpError(400, `${label} must be a date (YYYY-MM-DD)`, field);
  }
  return value;
}

// Only http(s) links are stored, so a saved link can never run script when clicked.
function optionalUrl(value, field, label = field) {
  const clean = text(value, field, { min: 0, max: 500, label });
  if (!clean) return "";
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw new HttpError(400, `${label} must be a full http:// or https:// address`, field);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new HttpError(400, `${label} must be a full http:// or https:// address`, field);
  }
  return parsed.href;
}

function id(value, field = "id", label = field) {
  const number = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(number) || number <= 0) throw new HttpError(400, `${label} must be a positive whole number`, field);
  return number;
}

function optionalId(value, field, label = field) {
  return value === undefined || value === null || value === "" ? null : id(value, field, label);
}

module.exports = { text, email, password, oneOf, dateTime, optionalDate, optionalUrl, id, optionalId };
