// Pieces shared by the dashboard, team and contest screens.
import { h, srOnly } from "./dom.js";
import { icon } from "./icons.js";
import { countdown, deadlineParts, formatDeadline, statusLabel, isClosed, plural, formatDay, dueTone } from "./format.js";

// Countdown badge. data-deadline lets the minute ticker below keep it current without a refetch.
export function countdownBadge(iso, status) {
  const badge = h("span", { class: "badge", dataset: { deadline: iso, status } });
  fillCountdown(badge);
  return badge;
}

function fillCountdown(badge) {
  const c = countdown(badge.dataset.deadline, badge.dataset.status);
  badge.className = `badge badge-${c.tone}`;
  badge.replaceChildren(h("span", { "aria-hidden": "true" }, c.text), srOnly(c.spoken));
  badge.title = c.spoken;
}

let ticker = null;
export function startCountdownTicker() {
  if (ticker) return;
  ticker = setInterval(() => document.querySelectorAll(".badge[data-deadline]").forEach(fillCountdown), 60 * 1000);
}

export const statusPill = (status) => h("span", { class: `pill pill-${status}` }, statusLabel(status));

// The calendar stub at the start of every contest row: month, day and time in local time, topped by the urgency colour.
export function dateStub(iso, status) {
  const parts = deadlineParts(iso);
  const tone = countdown(iso, status).tone;
  return h("div", { class: `stub stub-${tone}`, "aria-hidden": "true" },
    h("span", { class: "stub-month" }, parts.month),
    h("span", { class: "stub-day" }, parts.day),
    h("span", { class: "stub-time" }, parts.time),
  );
}

export function progress(done, total) {
  if (!total) return h("span", { class: "meter" }, h("span", { class: "meter-text muted" }, "No tasks yet"));
  const bar = h("span", { class: "meter-fill" });
  bar.style.width = `${Math.round((done / total) * 100)}%`;
  return h("span", { class: "meter" },
    h("span", { class: "meter-track", "aria-hidden": "true" }, bar),
    h("span", { class: "meter-text" }, `${done}/${total} tasks done`),
  );
}

export function contestRow(contest, { showTeam = true } = {}) {
  const meta = [];
  if (showTeam) meta.push(h("span", {}, contest.teamName));
  if (contest.organizer) meta.push(h("span", {}, contest.organizer));

  return h("li", { class: ["contest-row", isClosed(contest.status) && "is-closed"] },
    dateStub(contest.deadline, contest.status),
    h("div", { class: "contest-main" },
      h("h3", { class: "contest-title" },
        h("a", { href: `#/contests/${contest.id}`, dataset: { key: `contest-${contest.id}` } }, contest.title)),
      meta.length ? h("p", { class: "contest-meta" }, meta) : null,
      h("p", { class: "contest-when" }, h("span", { class: "sr-only" }, "Deadline: "), formatDeadline(contest.deadline)),
    ),
    h("div", { class: "contest-side" },
      statusPill(contest.status),
      progress(contest.doneCount, contest.taskCount),
      countdownBadge(contest.deadline, contest.status),
    ),
  );
}

// Open contests first (by deadline), then the submitted or dropped ones under their own subheading.
export function contestList(list, { showTeam = true, grouped = true } = {}) {
  const rows = (items) => h("ul", { class: "contest-list" }, items.map((c) => contestRow(c, { showTeam })));
  if (!grouped) return rows(list);
  const open = list.filter((c) => !isClosed(c.status));
  const closed = list.filter((c) => isClosed(c.status));
  const parts = [];
  if (open.length) parts.push(rows(open));
  else parts.push(h("p", { class: "muted list-note" }, "No open contests. Everything below is submitted or dropped."));
  if (closed.length) {
    parts.push(h("h3", { class: "list-subhead" }, `Submitted or dropped (${closed.length})`), rows(closed));
  }
  return parts;
}

export function dueBadge(dueDate, done) {
  if (!dueDate) return h("span", { class: "due due-none" }, "No due date");
  const tone = dueTone(dueDate, done);
  const label = tone === "overdue" ? `Overdue · was due ${formatDay(dueDate)}`
    : tone === "today" ? "Due today" : `Due ${formatDay(dueDate)}`;
  return h("span", { class: `due due-${tone}` }, label);
}

// Section with a heading, optional tools beside it, and a body region that views re-render.
export function panel({ title, id, tools, className, headingLevel = "h2" }) {
  const body = h("div", { class: "panel-body", id: id ? `${id}-body` : undefined });
  const el = h("section", { class: ["panel", className], "aria-labelledby": id },
    h("div", { class: "panel-head" }, h(headingLevel, { id }, title), tools || null),
    body,
  );
  return { el, body };
}

// Loading: keep the region and show grey rows where the data will land.
export function loadingRows(count = 3, label = "Loading…") {
  return h("div", { class: "loading", role: "status" },
    srOnly(label),
    h("ul", { class: "skeleton-list", "aria-hidden": "true" },
      Array.from({ length: count }, () => h("li", { class: "skeleton-row" },
        h("span", { class: "skeleton-block" }), h("span", { class: "skeleton-lines" }, h("span"), h("span"))))),
  );
}

export function emptyState(title, text, action) {
  return h("div", { class: "empty" },
    h("p", { class: "empty-title" }, title),
    text ? h("p", { class: "empty-text" }, text) : null,
    action || null,
  );
}

export function errorState(error, retry) {
  return h("div", { class: "error-state", role: "alert" },
    h("p", { class: "error-title" }, icon("alert"), "Could not load this"),
    h("p", {}, error.message),
    retry ? h("button", { type: "button", class: "btn btn-secondary btn-small", onClick: retry }, icon("refresh"), "Try again") : null,
  );
}

export const roleTag = (role) => h("span", { class: `tag tag-${role}` }, role === "owner" ? "Owner" : "Member");

export const countLine = (team) => `${plural(team.memberCount, "member")} · ${plural(team.contestCount, "contest")}`;

// Back link above a page heading.
export const backLink = (href, label) => h("a", { class: "back-link", href }, icon("back"), label);

// Confirmation for destructive actions. Names the object, defaults focus to Cancel, Escape cancels.
export function confirmAction({ title, message, confirmLabel }) {
  return new Promise((resolve) => {
    const opener = document.activeElement;
    const cancel = h("button", { type: "button", class: "btn btn-secondary" }, "Cancel");
    const confirm = h("button", { type: "button", class: "btn btn-danger" }, confirmLabel);
    const titleId = `confirm-title-${Date.now()}`;
    const dialog = h("dialog", { class: "dialog", "aria-labelledby": titleId },
      h("h2", { id: titleId }, title),
      h("p", {}, message),
      h("div", { class: "dialog-actions" }, cancel, confirm),
    );
    const finish = (answer) => {
      if (dialog.open) dialog.close();
      dialog.remove();
      if (opener && opener.isConnected) opener.focus();
      resolve(answer);
    };
    cancel.addEventListener("click", () => finish(false));
    confirm.addEventListener("click", () => finish(true));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish(false);
    });
    document.body.appendChild(dialog);
    dialog.showModal();
    cancel.focus();
  });
}
