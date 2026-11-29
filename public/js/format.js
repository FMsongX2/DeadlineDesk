// Dates, countdowns and labels. Deadlines arrive as UTC ISO strings and are always shown in the browser's local time.

const DAY_MS = 24 * 60 * 60 * 1000;

export const STATUSES = [
  { value: "planning", label: "Planning" },
  { value: "in_progress", label: "In progress" },
  { value: "submitted", label: "Submitted" },
  { value: "dropped", label: "Dropped" },
];
export const statusLabel = (status) => (STATUSES.find((s) => s.value === status) || { label: status }).label;
export const isClosed = (status) => status === "submitted" || status === "dropped";

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const calendarDays = (from, to) => Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS);

// "D-3" style countdown by local calendar day. Tone drives the colour: overdue, today, soon (1-3 days), later, closed.
export function countdown(iso, status, now = new Date()) {
  const deadline = new Date(iso);
  if (Number.isNaN(deadline.getTime())) return { text: "No date", tone: "closed", spoken: "No deadline" };
  const closed = isClosed(status);
  if (deadline <= now) {
    return closed
      ? { text: "Ended", tone: "closed", spoken: "Deadline has passed" }
      : { text: "Overdue", tone: "overdue", spoken: "Deadline has passed" };
  }
  const days = calendarDays(now, deadline);
  if (days === 0) return { text: "D-day", tone: closed ? "closed" : "today", spoken: "Due today" };
  return {
    text: `D-${days}`,
    tone: closed ? "closed" : days <= 3 ? "soon" : "later",
    spoken: days === 1 ? "Due tomorrow" : `Due in ${days} days`,
  };
}

const fullFormat = new Intl.DateTimeFormat("en", {
  weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
});
const monthFormat = new Intl.DateTimeFormat("en", { month: "short" });
const timeFormat = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" });
const shortDateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const shortDateYearFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });

export const formatDeadline = (iso) => fullFormat.format(new Date(iso));

export function deadlineParts(iso) {
  const date = new Date(iso);
  return { month: monthFormat.format(date), day: String(date.getDate()), time: timeFormat.format(date) };
}

// A calendar date (YYYY-MM-DD) is a local day, not a UTC instant.
function parseDay(value) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function formatDay(value) {
  const date = parseDay(value);
  return date.getFullYear() === new Date().getFullYear() ? shortDateFormat.format(date) : shortDateYearFormat.format(date);
}

export const formatTimestamp = (iso) => shortDateYearFormat.format(new Date(iso));

// Task due dates: overdue when the day has passed and the task is still open.
export function dueTone(value, done) {
  if (!value || done) return "neutral";
  const days = calendarDays(new Date(), parseDay(value));
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= 3) return "soon";
  return "neutral";
}

const pad = (n) => String(n).padStart(2, "0");

// ISO instant → value for <input type="datetime-local"> in local time.
export function toLocalInput(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// <input type="datetime-local"> value (local wall time) → UTC ISO for the API. Empty stays empty so the server names the field.
export function fromLocalInput(value) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString();
}

export const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
