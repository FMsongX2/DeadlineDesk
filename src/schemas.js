// Request validation with zod. Every route reads its body, query and params through `parse`, which returns the
// cleaned values or throws 400 with the first problem's message and the field it belongs to (the frontend shows
// the message next to that input). Unknown keys are dropped, so a body can never smuggle in owner or team ids.
const { z } = require("zod");
const { HttpError } = require("./errors");

const STATUSES = ["planning", "in_progress", "submitted", "dropped"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const blankToNull = (v) => (v === undefined || v === "" ? null : v);
const LOGIN_MISSING = "Email and password are required";
const missing = (input) => input === undefined || input === null;

// Trimmed text; `min: 0` makes it optional (missing becomes "").
function text(label, max, { min = 1 } = {}) {
  const base = z.string({ error: (iss) => (missing(iss.input) && min > 0 ? `${label} is required` : `${label} must be text`) })
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`);
  if (min === 0) return base.nullish().transform((v) => v ?? "");
  return base.min(min, `${label} is required`);
}

// A positive whole number, given as a number or as digits (URL params and select values arrive as strings).
function id(label) {
  const message = `${label} must be a positive whole number`;
  return z.preprocess((v) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v),
    z.number({ error: message }).int(message).positive(message).refine(Number.isSafeInteger, message));
}
const optionalId = (label) => z.preprocess(blankToNull, id(label).nullable());

const email = z.string({ error: (iss) => (missing(iss.input) ? "Email is required" : "Email must be text") })
  .trim().toLowerCase()
  .min(1, "Email is required")
  .max(254, "Email must be 254 characters or fewer")
  .pipe(z.email("Enter a valid email address"));

// bcrypt only uses the first 72 bytes, so longer passwords are rejected instead of silently truncated.
const password = z.string({ error: "Password must be at least 8 characters" })
  .min(8, "Password must be at least 8 characters")
  .refine((v) => Buffer.byteLength(v, "utf8") <= 72, "Password must be 72 bytes or fewer");

// Any timestamp Date can parse, stored as UTC ISO 8601 so sorting the text sorts by time.
const deadline = z.string({ error: (iss) => (missing(iss.input) ? "Deadline is required" : "Deadline must be a valid date and time") })
  .trim()
  .min(1, "Deadline is required")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Deadline must be a valid date and time")
  .transform((v) => new Date(Date.parse(v)).toISOString());

const dueDate = z.preprocess(blankToNull, z.string({ error: "Due date must be a date (YYYY-MM-DD)" })
  .refine((v) => DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Due date must be a date (YYYY-MM-DD)")
  .nullable());

// Only http(s) links are stored, so a saved link can never run script when clicked.
const isWebAddress = (v) => {
  try {
    return ["http:", "https:"].includes(new URL(v).protocol);
  } catch {
    return false;
  }
};
const url = text("Link", 500, { min: 0 })
  .refine((v) => v === "" || isWebAddress(v), "Link must be a full http:// or https:// address")
  .transform((v) => (v ? new URL(v).href : ""));

const status = z.enum(STATUSES, { error: `Status must be one of: ${STATUSES.join(", ")}` });

const body = (shape) => z.object(shape, { error: "Request body must be a JSON object" });

const contestFields = {
  title: text("Title", 120),
  organizer: text("Organizer", 120, { min: 0 }),
  url,
  deadline,
  status: status.default("planning"),
  notes: text("Notes", 2000, { min: 0 }),
};

const schemas = {
  register: body({ name: text("Name", 50), email, password }),
  login: body({
    email: z.string({ error: LOGIN_MISSING }).trim().min(1, LOGIN_MISSING),
    password: z.string({ error: LOGIN_MISSING }).min(1, LOGIN_MISSING),
  }),
  teamName: body({ name: text("Team name", 60) }),
  join: body({ inviteCode: text("Invite code", 20).transform((v) => v.toUpperCase()) }),
  teamParams: z.object({ teamId: id("Team id") }),
  memberParams: z.object({ teamId: id("Team id"), userId: id("User id") }),
  contestParams: z.object({ id: id("Contest id") }),
  taskParams: z.object({ id: id("Task id") }),
  contestQuery: z.object({ teamId: id("Team id").optional(), status: status.optional() }),
  contestCreate: body({ teamId: id("Team"), ...contestFields }),
  // PATCH: only the keys the client sent are present in the result; null status is invalid instead of "planning".
  contestPatch: body({ ...contestFields, status }).partial(),
  taskCreate: body({ title: text("Task", 200), assigneeId: optionalId("Assignee"), dueDate }),
  taskPatch: body({
    title: text("Task", 200),
    assigneeId: optionalId("Assignee"),
    dueDate,
    done: z.boolean({ error: "done must be true or false" }),
  }).partial(),
};

// The login form gets one message for any missing input, without naming a field.
function parse(schema, data, { field = true } = {}) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const key = issue.path[0];
  throw new HttpError(400, issue.message, field && typeof key === "string" ? key : undefined);
}

module.exports = { schemas, parse, STATUSES };
