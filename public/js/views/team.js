// Team page: the team's contests and the form to add one, its members, and owner tools
// (invite code, rename, delete). Members can leave.
import { h, swap } from "../dom.js";
import { teams as teamsApi, contests as contestsApi } from "../api.js";
import { field, bindForm, runAction } from "../forms.js";
import { notify, notifyError } from "../toast.js";
import { icon } from "../icons.js";
import { STATUSES, fromLocalInput, formatTimestamp, plural } from "../format.js";
import {
  panel, contestList, loadingRows, emptyState, errorState, roleTag, backLink, confirmAction,
} from "../components.js";

// The add-contest form, shared with nothing else but kept separate for readability.
function contestForm(teamId, onAdded) {
  const fields = [
    field({ name: "title", label: "Contest title", attrs: { maxlength: 120, autocomplete: "off" } }),
    field({ name: "organizer", label: "Organizer", optional: true, attrs: { maxlength: 120, autocomplete: "off" } }),
    field({
      name: "url", label: "Link", type: "url", optional: true, hint: "The contest's notice page, starting with https://",
      attrs: { maxlength: 500, inputmode: "url", autocomplete: "off" },
    }),
    field({ name: "deadline", label: "Deadline", type: "datetime-local", hint: "In your local time." }),
    field({ name: "status", label: "Status", options: STATUSES, value: "planning" }),
    field({
      name: "notes", label: "Notes", type: "textarea", optional: true, rows: 3,
      hint: "Required deliverables, format rules, submission steps.", attrs: { maxlength: 2000 },
    }),
  ];
  const [title, organizer, url, deadline, status, notes] = fields;
  const form = h("form", { class: "form-grid", "aria-label": "Add a contest" },
    title.wrap, organizer.wrap, url.wrap, deadline.wrap, status.wrap, notes.wrap,
    h("div", { class: "form-actions" }, h("button", { type: "submit", class: "btn btn-primary" }, icon("plus"), "Add contest")),
  );
  bindForm(form, fields, {
    busyLabel: "Adding…",
    resetOnSuccess: true,
    onSubmit: async (values) => {
      const result = await contestsApi.create({ ...values, teamId, deadline: fromLocalInput(values.deadline) });
      await onAdded();
      return result;
    },
  });
  return { form, focus: () => title.control.focus() };
}

export function teamView(ctx) {
  const teamId = Number(ctx.params[0]);
  let alive = true;
  let built = null;   // regions created on the first successful load
  let team = null;

  const heading = h("h1", { tabindex: "-1" }, "Team");
  const headTag = h("span", { class: "head-tag" });
  const sub = h("p", { class: "page-sub muted" }, "Loading team…");
  const body = h("div", { class: "team-body" }, loadingRows(4, "Loading team…"));
  const root = h("div", { class: "page" },
    backLink("#/", "Dashboard"),
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "title-line" }, heading, headTag), sub)),
    body,
  );

  // ----- Regions -----
  function build() {
    const contestsPanel = panel({ title: "Contests", id: "team-contests" });
    const add = contestForm(teamId, () => loadContests());
    const addPanel = panel({ title: "Add a contest", id: "add-contest" });
    addPanel.body.append(add.form);
    const membersPanel = panel({ title: "Members", id: "members" });

    const side = [membersPanel.el];
    let invite = null;
    let renameField = null;
    if (team.role === "owner") {
      invite = invitePanel();
      side.push(invite.el);
      const settings = settingsPanel();
      renameField = settings.renameField;
      side.push(settings.el);
    } else {
      side.push(leavePanel());
    }

    swap(body, h("div", { class: "dash-grid" },
      h("div", { class: "dash-main" }, contestsPanel.el, addPanel.el),
      h("div", { class: "dash-side" }, side),
    ));
    return { contestsPanel, membersPanel, add, invite, renameField };
  }

  function invitePanel() {
    const p = panel({ title: "Invite teammates", id: "invite" });
    const codeInput = h("input", { id: "invite-code", class: "code-display", readOnly: true, value: team.inviteCode || "" });
    codeInput.addEventListener("focus", () => codeInput.select());
    const copy = h("button", { type: "button", class: "btn btn-secondary" }, icon("copy"), "Copy");
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(codeInput.value);
        notify("Invite code copied", "success");
      } catch {
        codeInput.focus();
        codeInput.select();
        notify("Copying is blocked in this browser. The code is selected; press Ctrl+C or Cmd+C.", "info");
      }
    });
    const rotate = h("button", { type: "button", class: "btn btn-secondary", dataset: { key: "rotate-code" } }, icon("refresh"), "New code");
    rotate.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: "Create a new invite code?",
        message: `The current code ${codeInput.value} will stop working. Members already in ${team.name} stay in the team.`,
        confirmLabel: "Create new code",
      });
      if (!ok) return;
      const result = await runAction(() => teamsApi.rotateCode(teamId), { control: rotate });
      if (result) {
        codeInput.value = result.team.inviteCode;
        rotate.focus();
      }
    });
    p.body.append(
      h("p", { class: "muted" }, "Share this code. Anyone who enters it on their dashboard joins this team."),
      h("label", { for: "invite-code", class: "sr-only" }, "Invite code"),
      h("div", { class: "code-row" }, codeInput, copy),
      rotate,
    );
    return { el: p.el, setCode: (code) => { codeInput.value = code || ""; } };
  }

  function settingsPanel() {
    const p = panel({ title: "Team settings", id: "settings" });
    const renameField = field({ name: "name", label: "Team name", value: team.name, attrs: { maxlength: 60, autocomplete: "off" } });
    const renameForm = h("form", { class: "stack", "aria-label": "Rename team" },
      renameField.wrap, h("div", {}, h("button", { type: "submit", class: "btn btn-secondary" }, "Rename team")));
    bindForm(renameForm, [renameField], {
      busyLabel: "Renaming…",
      onSubmit: async (values) => {
        const result = await teamsApi.rename(teamId, values);
        await load();
        return result;
      },
    });
    const del = h("button", { type: "button", class: "btn btn-danger-quiet" }, icon("trash"), "Delete team");
    del.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: `Delete ${team.name}?`,
        message: `This deletes ${team.name} with all ${plural(team.contestCount, "contest")} and their tasks for every member. It cannot be undone.`,
        confirmLabel: "Delete team",
      });
      if (!ok) return;
      const result = await runAction(() => teamsApi.remove(teamId), { control: del });
      if (result) ctx.navigate("/");
    });
    p.body.append(renameForm, h("div", { class: "danger-zone" },
      h("h3", {}, "Delete this team"),
      h("p", { class: "muted" }, "Removes the team, its contests and tasks for everyone."),
      del));
    return { el: p.el, renameField };
  }

  function leavePanel() {
    const p = panel({ title: "Membership", id: "membership" });
    const leave = h("button", { type: "button", class: "btn btn-danger-quiet" }, icon("logout"), "Leave team");
    leave.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: `Leave ${team.name}?`,
        message: "You will lose access to its contests. Your open tasks there become unassigned. You need a new invite code to come back.",
        confirmLabel: "Leave team",
      });
      if (!ok) return;
      const result = await runAction(() => teamsApi.removeMember(teamId, ctx.user.id), { control: leave });
      if (result) ctx.navigate("/");
    });
    p.body.append(h("p", { class: "muted" }, "You are a member of this team."), leave);
    return p.el;
  }

  // ----- Rendering -----
  function renderHead() {
    heading.textContent = team.name;
    swap(headTag, roleTag(team.role));
    sub.textContent = `${plural(team.memberCount, "member")} · ${plural(team.contestCount, "contest")}`;
    document.title = `${team.name} · DeadlineDesk`;
  }

  function renderMembers(members) {
    const isOwner = team.role === "owner";
    swap(built.membersPanel.body, h("ul", { class: "member-list" }, members.map((m) => {
      const me = m.id === ctx.user.id;
      let action = null;
      if (isOwner && !me) {
        action = h("button", {
          type: "button", class: "icon-btn danger", "aria-label": `Remove ${m.name} from the team`,
          title: `Remove ${m.name}`, dataset: { key: `remove-${m.id}` },
        }, icon("trash"));
        action.addEventListener("click", async () => {
          const ok = await confirmAction({
            title: `Remove ${m.name}?`,
            message: `${m.name} loses access to ${team.name}. Their open tasks in this team become unassigned.`,
            confirmLabel: "Remove member",
          });
          if (!ok) return;
          const result = await runAction(() => teamsApi.removeMember(teamId, m.id), { control: action });
          if (result) await load();
        });
      }
      return h("li", { class: "member" },
        h("span", { class: "avatar", "aria-hidden": "true" }, initials(m.name)),
        h("div", { class: "member-main" },
          h("p", { class: "member-name" }, m.name, me ? h("span", { class: "muted" }, " (you)") : null),
          h("p", { class: "member-meta", title: m.email }, m.email),
          h("p", { class: "member-meta" }, `Joined ${formatTimestamp(m.joinedAt)}`)),
        roleTag(m.role),
        action,
      );
    })));
  }

  function renderContests(list) {
    if (!list.length) {
      return swap(built.contestsPanel.body, emptyState("No contests yet.", "Add the first contest this team is entering, with its deadline.",
        h("button", { type: "button", class: "btn btn-primary btn-small", onClick: () => built.add.focus() }, icon("plus"), "Add a contest")));
    }
    swap(built.contestsPanel.body, contestList(list, { showTeam: false }));
  }

  // ----- Loading -----
  const handleFailure = (error, retry) => {
    if (!alive || error.signedOut) return;
    if (error.status === 404) return ctx.notFound(error.message);
    if (built) notifyError(error);
    else swap(body, errorState(error, retry));
  };

  async function loadContests() {
    try {
      const { contests } = await contestsApi.list({ teamId });
      if (alive && built) renderContests(contests);
    } catch (error) {
      handleFailure(error, load);
    }
  }

  async function load() {
    if (built) body.setAttribute("aria-busy", "true");
    try {
      const [detail, list] = await Promise.all([teamsApi.get(teamId), contestsApi.list({ teamId })]);
      if (!alive) return;
      const previousName = team && team.name;
      team = detail.team;
      if (!built) built = build();
      renderHead();
      renderMembers(detail.members);
      renderContests(list.contests);
      if (built.invite) built.invite.setCode(team.inviteCode);
      // Keep what the owner is typing; otherwise show the current name.
      if (built.renameField && document.activeElement !== built.renameField.control
        && built.renameField.control.value === previousName) built.renameField.control.value = team.name;
    } catch (error) {
      handleFailure(error, () => { swap(body, loadingRows(4, "Loading team…")); load(); });
    } finally {
      body.removeAttribute("aria-busy");
    }
  }

  return {
    root,
    title: "Team",
    load,
    teamId,
    destroy: () => { alive = false; },
  };
}

function initials(name) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0] || "")[0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
