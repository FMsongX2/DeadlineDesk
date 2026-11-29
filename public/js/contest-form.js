// The contest fields used by "Add a contest" (team page) and "Edit contest" (contest page).
import { h } from "./dom.js";
import { field } from "./forms.js";
import { STATUSES, fromLocalInput, toLocalInput } from "./format.js";

export function contestFields(contest = {}) {
  return [
    field({ name: "title", label: "Contest title", value: contest.title || "", attrs: { maxlength: 120, autocomplete: "off" } }),
    field({ name: "organizer", label: "Organizer", optional: true, value: contest.organizer || "", attrs: { maxlength: 120, autocomplete: "off" } }),
    field({
      name: "url", label: "Link", type: "url", optional: true, value: contest.url || "",
      hint: "The contest's notice page, starting with https://", attrs: { maxlength: 500, inputmode: "url", autocomplete: "off" },
    }),
    field({
      name: "deadline", label: "Deadline", type: "datetime-local", hint: "In your local time.",
      value: contest.deadline ? toLocalInput(contest.deadline) : "",
    }),
    field({ name: "status", label: "Status", options: STATUSES, value: contest.status || "planning" }),
    field({
      name: "notes", label: "Notes", type: "textarea", optional: true, rows: 4, value: contest.notes || "",
      hint: "Required deliverables, format rules, submission steps.", attrs: { maxlength: 2000 },
    }),
  ];
}

export function contestFormElement(fields, label, ...actions) {
  return h("form", { class: "form-grid", "aria-label": label },
    fields.map((f) => f.wrap),
    h("div", { class: "form-actions" }, actions),
  );
}

// Form values → API body. The deadline input holds local wall time; the API gets an ISO instant.
export const contestBody = (values) => ({ ...values, deadline: fromLocalInput(values.deadline) });
