// Contest page: deadline and details, inline status change, edit and delete, and the task checklist
// (add, tick off, reassign, set due date, delete).
import { h, swap, safeUrl, srOnly } from "../dom.js";
import { contests as contestsApi, tasks as tasksApi, teams as teamsApi } from "../api.js";
import { field, bindForm, runAction } from "../forms.js";
import { notifyError } from "../toast.js";
import { icon } from "../icons.js";
import { STATUSES, formatDeadline, formatTimestamp, plural } from "../format.js";
import { contestFields, contestFormElement, contestBody } from "../contest-form.js";
import {
  panel, loadingRows, emptyState, errorState, countdownBadge, dueBadge, statusPill, confirmAction, progress,
} from "../components.js";

// Unassigned first, then every current member of the team.
function memberOptions(members, value) {
  const select = [h("option", { value: "" }, "Unassigned")];
  members.forEach((m) => select.push(h("option", { value: String(m.id) }, m.name)));
  return { options: select, value: value == null ? "" : String(value) };
}

function fillMembers(selectEl, members) {
  const keep = selectEl.value;
  const { options } = memberOptions(members);
  selectEl.replaceChildren(...options);
  selectEl.value = members.some((m) => String(m.id) === keep) ? keep : "";
}

export function contestView(ctx) {
  const contestId = Number(ctx.params[0]);
  let alive = true;
  let contest = null;
  let members = [];
  let built = null;
  let editing = false;

  // ----- Page head (always present) -----
  const backLabel = h("span", {}, "Dashboard");
  const back = h("a", { class: "back-link", href: "#/" }, icon("back"), backLabel);
  const heading = h("h1", { tabindex: "-1" }, "Contest");
  const metaLine = h("p", { class: "page-sub muted" }, "Loading contest…");
  const whenLine = h("p", { class: "when-line" });
  const statusSelect = h("select", { id: "contest-status", name: "status", dataset: { key: "contest-status" } },
    STATUSES.map((s) => h("option", { value: s.value }, s.label)));
  const statusControl = h("div", { class: "head-status", hidden: true },
    h("label", { for: "contest-status" }, "Status"), statusSelect);
  const body = h("div", { class: "contest-body" }, loadingRows(4, "Loading contest…"));
  const root = h("div", { class: "page" },
    back,
    h("div", { class: "page-head" },
      h("div", {}, heading, metaLine, whenLine),
      statusControl),
    body,
  );

  statusSelect.addEventListener("change", async () => {
    const previous = contest.status;
    const result = await runAction(() => contestsApi.update(contestId, { status: statusSelect.value }), { control: statusSelect });
    if (!result) {
      statusSelect.value = previous;
      return;
    }
    await load();
  });

  // ----- Regions created on the first successful load -----
  function build() {
    const progressSlot = h("div", { class: "tasks-progress" });
    const tasksPanel = panel({ title: "Tasks", id: "tasks", tools: progressSlot, className: "panel-tasks" });

    const titleField = field({ name: "title", label: "New task", attrs: { maxlength: 200, autocomplete: "off" } });
    const assigneeField = field({
      name: "assigneeId", label: "Assignee", optional: true, value: "",
      options: [{ value: "", label: "Unassigned" }, ...members.map((m) => ({ value: String(m.id), label: m.name }))],
    });
    const dueField = field({ name: "dueDate", label: "Due date", type: "date", optional: true });
    const addForm = h("form", { class: "task-form", "aria-label": "Add a task" },
      titleField.wrap, assigneeField.wrap, dueField.wrap,
      h("div", { class: "form-actions" }, h("button", { type: "submit", class: "btn btn-primary" }, icon("plus"), "Add task")));
    bindForm(addForm, [titleField, assigneeField, dueField], {
      busyLabel: "Adding…",
      onSubmit: async (values) => {
        const result = await contestsApi.addTask(contestId, {
          title: values.title,
          assigneeId: values.assigneeId ? Number(values.assigneeId) : null,
          dueDate: values.dueDate || null,
        });
        // Keep the assignee for the next task; clear the title and date.
        titleField.control.value = "";
        dueField.control.value = "";
        await load();
        titleField.control.focus();
        return result;
      },
    });
    tasksPanel.el.append(h("div", { class: "task-add" }, addForm));

    const editButton = h("button", { type: "button", class: "btn btn-secondary btn-small", dataset: { key: "edit-contest" } }, icon("edit"), "Edit");
    editButton.addEventListener("click", () => (editing ? closeEditor() : openEditor()));
    const detailsPanel = panel({ title: "Details", id: "details", tools: editButton });

    swap(body, h("div", { class: "dash-grid" },
      h("div", { class: "dash-main" }, tasksPanel.el),
      h("div", { class: "dash-side" }, detailsPanel.el),
    ));
    return { tasksPanel, progressSlot, assigneeSelect: assigneeField.control, titleField, detailsPanel, editButton };
  }

  // ----- Head and details -----
  function renderHead() {
    heading.textContent = contest.title;
    document.title = `${contest.title} · DeadlineDesk`;
    back.setAttribute("href", `#/teams/${contest.teamId}`);
    backLabel.textContent = contest.teamName;
    const meta = [contest.teamName];
    if (contest.organizer) meta.push(contest.organizer);
    metaLine.textContent = meta.join(" · ");
    swap(whenLine,
      h("span", { class: "when-text" }, srOnly("Deadline: "), formatDeadline(contest.deadline)),
      countdownBadge(contest.deadline, contest.status));
    statusControl.hidden = false;
    if (document.activeElement !== statusSelect) statusSelect.value = contest.status;
  }

  function detailRow(term, ...value) {
    return [h("dt", {}, term), h("dd", {}, value)];
  }

  function renderDetails() {
    if (editing) return;
    const href = safeUrl(contest.url);
    const rows = [
      ...detailRow("Deadline", formatDeadline(contest.deadline)),
      ...detailRow("Status", statusPill(contest.status)),
      ...detailRow("Organizer", contest.organizer || h("span", { class: "muted" }, "Not set")),
      ...detailRow("Link", href
        ? h("a", { href, target: "_blank", rel: "noopener noreferrer", class: "external" },
          h("span", { class: "external-text" }, href), icon("external"), srOnly(" (opens in a new tab)"))
        : h("span", { class: "muted" }, "No link")),
      ...detailRow("Added by", `${contest.createdBy.name} on ${formatTimestamp(contest.createdAt)}`),
      ...detailRow("Last updated", formatTimestamp(contest.updatedAt)),
    ];
    const notes = contest.notes
      ? h("div", { class: "notes" }, h("h3", {}, "Notes"), h("p", { class: "notes-text" }, contest.notes))
      : h("div", { class: "notes" }, h("h3", {}, "Notes"), h("p", { class: "muted" }, "No notes. Use Edit to list the required deliverables."));

    let deleteArea;
    if (contest.canDelete) {
      const del = h("button", { type: "button", class: "btn btn-danger-quiet" }, icon("trash"), "Delete contest");
      del.addEventListener("click", async () => {
        const ok = await confirmAction({
          title: `Delete ${contest.title}?`,
          message: `This deletes the contest and its ${plural(built.taskCount || 0, "task")} for everyone in ${contest.teamName}. It cannot be undone.`,
          confirmLabel: "Delete contest",
        });
        if (!ok) return;
        const result = await runAction(() => contestsApi.remove(contestId), { control: del });
        if (result) ctx.navigate(`/teams/${contest.teamId}`);
      });
      deleteArea = h("div", { class: "danger-zone" }, del);
    } else {
      deleteArea = h("p", { class: "permission-note" },
        `Only the team owner or ${contest.createdBy.name}, who added this contest, can delete it.`);
    }

    swap(built.detailsPanel.body, h("dl", { class: "details" }, rows), notes, deleteArea);
  }

  function openEditor() {
    editing = true;
    const fields = contestFields(contest);
    const cancel = h("button", { type: "button", class: "btn btn-secondary" }, "Cancel");
    const form = contestFormElement(fields, "Edit contest",
      h("button", { type: "submit", class: "btn btn-primary" }, "Save changes"), cancel);
    form.classList.add("form-grid-single");
    cancel.addEventListener("click", closeEditor);
    bindForm(form, fields, {
      busyLabel: "Saving…",
      onSubmit: async (values) => {
        const result = await contestsApi.update(contestId, contestBody(values));
        setEditing(false);
        await load();
        built.editButton.focus();
        return result;
      },
    });
    setEditing(true);
    swap(built.detailsPanel.body, form);
    fields[0].control.focus();
  }

  function setEditing(on) {
    editing = on;
    built.editButton.replaceChildren(icon(on ? "close" : "edit"), on ? "Close editor" : "Edit");
    built.editButton.setAttribute("aria-expanded", String(on));
  }

  function closeEditor() {
    setEditing(false);
    renderDetails();
    built.editButton.focus();
  }

  // ----- Tasks -----
  function taskItem(task) {
    const boxId = `task-${task.id}`;
    const box = h("input", { type: "checkbox", id: boxId, checked: task.done, dataset: { key: `task-done-${task.id}` } });
    box.addEventListener("change", async () => {
      const done = box.checked;
      const result = await runAction(() => tasksApi.update(task.id, { done }), { control: box });
      if (!result) box.checked = !done;
      else await load();
    });

    const assigneeId = `task-${task.id}-assignee`;
    const { options, value } = memberOptions(members, task.assignee && task.assignee.id);
    const assignee = h("select", { id: assigneeId, class: "select-small", dataset: { key: `task-assignee-${task.id}` } }, options);
    assignee.value = value;
    assignee.addEventListener("change", async () => {
      const result = await runAction(() => tasksApi.update(task.id, { assigneeId: assignee.value ? Number(assignee.value) : null }),
        { control: assignee });
      if (!result) assignee.value = value;
      else await load();
    });

    const dueId = `task-${task.id}-due`;
    const due = h("input", { type: "date", id: dueId, class: "input-small", value: task.dueDate || "", dataset: { key: `task-due-${task.id}` } });
    due.addEventListener("change", async () => {
      const result = await runAction(() => tasksApi.update(task.id, { dueDate: due.value || null }), { control: due });
      if (!result) due.value = task.dueDate || "";
      else await load();
    });

    const del = h("button", {
      type: "button", class: "icon-btn danger", "aria-label": `Delete task: ${task.title}`, title: "Delete task",
      dataset: { key: `task-delete-${task.id}` },
    }, icon("trash"));
    del.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: "Delete this task?",
        message: `"${task.title}" will be removed from ${contest.title} for everyone.`,
        confirmLabel: "Delete task",
      });
      if (!ok) return;
      const result = await runAction(() => tasksApi.remove(task.id), { control: del });
      if (result) {
        await load();
        built.titleField.control.focus();
      }
    });

    return h("li", { class: ["task-item", "task-row", task.done && "is-done"] },
      box,
      h("div", { class: "task-body" },
        h("div", { class: "task-head" },
          h("label", { for: boxId, class: "task-title" }, task.title),
          del),
        task.dueDate ? h("p", { class: "task-meta" }, dueBadge(task.dueDate, task.done)) : null,
        h("div", { class: "task-controls" },
          h("div", { class: "mini-field" }, h("label", { for: assigneeId }, "Assignee"), assignee),
          h("div", { class: "mini-field" }, h("label", { for: dueId }, "Due"), due)),
      ),
    );
  }

  function renderTasks(tasks) {
    built.taskCount = tasks.length;
    const done = tasks.filter((t) => t.done).length;
    swap(built.progressSlot, progress(done, tasks.length));
    if (!tasks.length) {
      return swap(built.tasksPanel.body, emptyState("No tasks yet.",
        "Break the required deliverables into tasks and give each one an owner.",
        h("button", { type: "button", class: "btn btn-secondary btn-small", onClick: () => built.titleField.control.focus() },
          icon("plus"), "Add the first task")));
    }
    swap(built.tasksPanel.body, h("ul", { class: "task-list" }, tasks.map(taskItem)));
  }

  // ----- Loading -----
  async function load() {
    if (built) body.setAttribute("aria-busy", "true");
    try {
      const detail = await contestsApi.get(contestId);
      const team = await teamsApi.get(detail.contest.teamId);
      if (!alive) return;
      contest = detail.contest;
      members = team.members;
      if (!built) built = build();
      else fillMembers(built.assigneeSelect, members);
      renderHead();
      renderDetails();
      renderTasks(detail.tasks);
    } catch (error) {
      if (!alive || error.signedOut) return;
      if (error.status === 404) return ctx.notFound(error.message);
      if (built) notifyError(error);
      else swap(body, errorState(error, () => { swap(body, loadingRows(4, "Loading contest…")); load(); }));
    } finally {
      body.removeAttribute("aria-busy");
    }
  }

  return {
    root,
    title: "Contest",
    load,
    // Realtime: anything in this contest's team may change what is on this page.
    isRelevant: (change) => Boolean(contest) && change.teamId === contest.teamId,
    teamName: () => (contest ? contest.teamName : null),
    leavesWithTeam: true,
    handleChange: (change) => {
      if (change.kind === "contest" && change.action === "deleted" && change.id === contestId) {
        ctx.navigate(`/teams/${contest.teamId}`);
        return true;
      }
      return false;
    },
    destroy: () => { alive = false; },
  };
}
