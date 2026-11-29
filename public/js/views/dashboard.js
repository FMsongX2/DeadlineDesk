// Dashboard: what is due across every team, what is assigned to me, and the teams I am in.
import { h, swap } from "../dom.js";
import { contests as contestsApi, tasks as tasksApi, teams as teamsApi } from "../api.js";
import { field, bindForm, runAction, withButton } from "../forms.js";
import { STATUSES, isClosed, formatDeadline, plural } from "../format.js";
import {
  panel, contestRow, loadingRows, emptyState, errorState, roleTag, countLine, countdownBadge, dueBadge,
} from "../components.js";

// Filters survive moving to a contest and back.
const filters = { teamId: "", status: "" };

export function dashboardView(ctx) {
  let teamList = null;
  let alive = true;

  // ----- Upcoming deadlines -----
  const teamFilter = h("select", { id: "filter-team", name: "teamId" }, h("option", { value: "" }, "All teams"));
  const statusFilter = h("select", { id: "filter-status", name: "status" },
    h("option", { value: "" }, "All statuses"),
    STATUSES.map((s) => h("option", { value: s.value }, s.label)));
  statusFilter.value = filters.status;
  const filterBar = h("div", { class: "filters", role: "group", "aria-label": "Filter contests" },
    h("div", { class: "filter" }, h("label", { for: "filter-team" }, "Team"), teamFilter),
    h("div", { class: "filter" }, h("label", { for: "filter-status" }, "Status"), statusFilter),
  );
  const deadlines = panel({ title: "Upcoming deadlines", id: "deadlines", className: "panel-deadlines" });
  deadlines.body.before(filterBar);
  swap(deadlines.body, loadingRows(4, "Loading contests…"));

  teamFilter.addEventListener("change", () => { filters.teamId = teamFilter.value; loadContests(); });
  statusFilter.addEventListener("change", () => { filters.status = statusFilter.value; loadContests(); });

  // ----- My tasks -----
  const myTasks = panel({ title: "My tasks", id: "my-tasks" });

  // ----- Teams -----
  const teamsPanel = panel({ title: "Teams", id: "teams" });
  const createName = field({ name: "name", label: "New team name", attrs: { maxlength: 60, autocomplete: "off" } });
  const createForm = h("form", { class: "inline-form", "aria-label": "Create a team" },
    withButton(createName, h("button", { type: "submit", class: "btn btn-primary" }, "Create team")));
  bindForm(createForm, [createName], {
    busyLabel: "Creating…",
    resetOnSuccess: true,
    onSubmit: async (values) => {
      const result = await teamsApi.create(values);
      await loadTeams();
      return result;
    },
  });
  const joinCode = field({
    name: "inviteCode", label: "Invite code", hint: "Ask your team owner for the 8-character code.",
    attrs: { maxlength: 20, autocomplete: "off", autocapitalize: "characters", spellcheck: "false", class: "code-input" },
  });
  const joinForm = h("form", { class: "inline-form", "aria-label": "Join a team" },
    withButton(joinCode, h("button", { type: "submit", class: "btn btn-secondary" }, "Join team")));
  bindForm(joinForm, [joinCode], {
    busyLabel: "Joining…",
    resetOnSuccess: true,
    onSubmit: async (values) => {
      const result = await teamsApi.join({ inviteCode: values.inviteCode.trim() });
      await Promise.all([loadTeams(), loadContests(), loadTasks()]);
      return result;
    },
  });
  teamsPanel.el.append(h("div", { class: "team-forms" }, createForm, joinForm));

  const summary = h("p", { class: "page-sub" });
  const root = h("div", { class: "page" },
    h("div", { class: "page-head" }, h("div", {}, h("h1", { tabindex: "-1" }, "Dashboard"), summary)),
    h("div", { class: "dash-grid" },
      deadlines.el,
      h("div", { class: "dash-side" }, myTasks.el, teamsPanel.el),
    ),
  );

  // ----- Rendering -----
  function renderTeamFilter() {
    const current = filters.teamId;
    teamFilter.replaceChildren(h("option", { value: "" }, "All teams"),
      teamList.map((t) => h("option", { value: String(t.id) }, t.name)));
    // A filter for a team the user has left falls back to all teams.
    if (current && !teamList.some((t) => String(t.id) === current)) filters.teamId = "";
    teamFilter.value = filters.teamId;
  }

  function renderContests(list) {
    if (!filters.teamId && !filters.status) renderSummary(list);
    if (!list.length) {
      const filtered = filters.teamId || filters.status;
      if (filtered) {
        return swap(deadlines.body, emptyState("No contests match these filters.", "Choose another team or status, or show everything.",
          h("button", {
            type: "button", class: "btn btn-secondary btn-small",
            onClick: () => { filters.teamId = ""; filters.status = ""; teamFilter.value = ""; statusFilter.value = ""; loadContests(); },
          }, "Clear filters")));
      }
      if (teamList && !teamList.length) {
        return swap(deadlines.body, emptyState("You are not in a team yet.",
          "Create a team or join one with an invite code. Contests belong to a team, so everyone on it sees them."));
      }
      return swap(deadlines.body, emptyState("No contests yet.", "Open one of your teams to add the first contest and its deadline.",
        teamList && teamList.length === 1
          ? h("a", { class: "btn btn-primary btn-small", href: `#/teams/${teamList[0].id}` }, `Add a contest to ${teamList[0].name}`)
          : null));
    }
    const open = list.filter((c) => !isClosed(c.status));
    const closed = list.filter((c) => isClosed(c.status));
    const parts = [];
    if (open.length) parts.push(h("ul", { class: "contest-list" }, open.map((c) => contestRow(c))));
    else if (!filters.status) parts.push(h("p", { class: "muted list-note" }, "No open contests. Everything below is submitted or dropped."));
    if (closed.length) {
      if (!filters.status) parts.push(h("h3", { class: "list-subhead" }, `Submitted or dropped (${closed.length})`));
      parts.push(h("ul", { class: "contest-list" }, closed.map((c) => contestRow(c))));
    }
    swap(deadlines.body, parts);
  }

  // One line under the heading: how much is overdue and due this week, across every team.
  function renderSummary(list) {
    const now = Date.now();
    const open = list.filter((c) => !isClosed(c.status));
    const overdue = open.filter((c) => Date.parse(c.deadline) <= now).length;
    const week = open.filter((c) => {
      const t = Date.parse(c.deadline);
      return t > now && t - now <= 7 * 24 * 60 * 60 * 1000;
    }).length;
    const parts = [];
    if (overdue) parts.push(h("span", { class: "sum sum-overdue" }, `${overdue} overdue`));
    if (week) parts.push(h("span", { class: "sum sum-week" }, `${plural(week, "contest")} due in the next 7 days`));
    if (!parts.length) parts.push(h("span", { class: "sum" }, open.length ? "Nothing due in the next 7 days." : "No open contests."));
    swap(summary, parts);
  }

  function taskItem(task) {
    const box = h("input", {
      type: "checkbox", id: `mytask-${task.id}`, checked: task.done, dataset: { key: `mytask-${task.id}` },
    });
    box.addEventListener("change", async () => {
      const done = box.checked;
      const result = await runAction(() => tasksApi.update(task.id, { done }), { control: box });
      if (!result) box.checked = !done;
      await Promise.all([loadTasks(), loadContests()]);
    });
    return h("li", { class: ["task-item", task.done && "is-done"] },
      box,
      h("div", { class: "task-body" },
        h("label", { for: `mytask-${task.id}`, class: "task-title" }, task.title),
        h("p", { class: "task-meta" },
          h("a", { href: `#/contests/${task.contest.id}` }, task.contest.title),
          h("span", {}, task.team.name),
          dueBadge(task.dueDate, task.done)),
      ),
    );
  }

  function renderTasks(list) {
    if (!list.length) {
      return swap(myTasks.body, emptyState("Nothing assigned to you.", "Tasks a teammate assigns to you on a contest page show up here."));
    }
    const open = list.filter((t) => !t.done).length;
    swap(myTasks.body,
      h("p", { class: "muted list-note" }, open ? `${plural(open, "open task")} of ${list.length}` : "All done. Nice work."),
      h("ul", { class: "task-list" }, list.map(taskItem)));
  }

  function renderTeams() {
    if (!teamList.length) {
      return swap(teamsPanel.body, emptyState("No teams yet.", "Start one below, or paste an invite code from a teammate."));
    }
    swap(teamsPanel.body, h("ul", { class: "team-list" }, teamList.map((team) => h("li", { class: "team-item" },
      h("div", { class: "team-line" },
        h("a", { class: "team-name", href: `#/teams/${team.id}`, dataset: { key: `team-${team.id}` } }, team.name),
        roleTag(team.role)),
      h("p", { class: "team-meta" }, countLine(team)),
      h("p", { class: "team-next" }, team.nextDeadline
        ? [h("span", {}, `Next: ${formatDeadline(team.nextDeadline)}`), countdownBadge(team.nextDeadline, "planning")]
        : h("span", { class: "muted" }, "No upcoming deadline")),
    ))));
  }

  // ----- Loading (each region loads and fails on its own) -----
  async function loadInto(region, fetcher, renderer, label) {
    const first = !region.hasChildNodes();
    if (first) swap(region, loadingRows(3, label));
    region.setAttribute("aria-busy", "true");
    try {
      const data = await fetcher();
      if (alive) renderer(data);
    } catch (error) {
      if (alive && !error.signedOut) swap(region, errorState(error, () => loadInto(region, fetcher, renderer, label)));
    } finally {
      region.removeAttribute("aria-busy");
    }
  }

  const loadContests = () => loadInto(deadlines.body,
    async () => (await contestsApi.list({ teamId: filters.teamId, status: filters.status })).contests,
    renderContests, "Loading contests…");
  const loadTasks = () => loadInto(myTasks.body, async () => (await tasksApi.mine()).tasks, renderTasks, "Loading your tasks…");
  const loadTeams = () => loadInto(teamsPanel.body, async () => (await teamsApi.list()).teams, (list) => {
    teamList = list;
    renderTeamFilter();
    renderTeams();
  }, "Loading teams…");

  async function load() {
    // Teams first so an empty contest list can tell "no team" from "no contests".
    await Promise.all([loadTeams(), loadTasks()]);
    await loadContests();
  }

  return {
    root,
    title: "Dashboard",
    load,
    destroy: () => { alive = false; },
  };
}
