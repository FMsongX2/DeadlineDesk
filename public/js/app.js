// Application shell: session, hash routes, header, and the hand-off between views.
import { h, swap } from "./dom.js";
import { auth, onUnauthorized } from "./api.js";
import { icon } from "./icons.js";
import { notify, notifyError } from "./toast.js";
import { authView } from "./views/auth.js";
import { dashboardView } from "./views/dashboard.js";
import { teamView } from "./views/team.js";
import { contestView } from "./views/contest.js";
import { startCountdownTicker } from "./components.js";
import { connectRealtime, disconnectRealtime } from "./realtime.js";

const state = { user: null, view: null, afterSignIn: "/" };
const main = document.getElementById("main");
const header = document.getElementById("app-header");

const routes = [
  { pattern: /^\/signin$/, view: authView("signin"), public: true },
  { pattern: /^\/register$/, view: authView("register"), public: true },
  { pattern: /^\/$/, view: dashboardView },
  { pattern: /^\/teams\/(\d+)$/, view: teamView },
  { pattern: /^\/contests\/(\d+)$/, view: contestView },
];

const currentPath = () => location.hash.replace(/^#/, "") || "/";

export function navigate(path) {
  if (currentPath() === path) render();
  else location.hash = path;
}

function renderHeader() {
  if (!state.user) {
    swap(header, h("div", { class: "topbar" }, h("a", { class: "brand", href: "#/signin" }, "DeadlineDesk")));
    return;
  }
  const signOut = h("button", { type: "button", class: "btn btn-ghost-light" }, icon("logout"), "Sign out");
  signOut.addEventListener("click", async () => {
    signOut.disabled = true;
    try {
      const result = await auth.logout();
      signedOut();
      notify(result.message, "success");
    } catch (error) {
      notifyError(error);
      signOut.disabled = false;
    }
  });
  swap(header, h("div", { class: "topbar" },
    h("a", { class: "brand", href: "#/" }, "DeadlineDesk"),
    h("nav", { class: "topnav", "aria-label": "Main" }, h("a", { href: "#/" }, "Dashboard")),
    h("div", { class: "who" },
      h("span", { class: "who-name" }, h("span", { class: "sr-only" }, "Signed in as "), state.user.name),
      signOut,
    ),
  ));
}

function signedIn(user) {
  state.user = user;
  renderHeader();
  connectRealtime(onTeamChange);
  const next = state.afterSignIn;
  state.afterSignIn = "/";
  navigate(next);
}

function signedOut() {
  state.user = null;
  disconnectRealtime();
  renderHeader();
  navigate("/signin");
}

// Any 401 from the API means the session is gone: say so once and return to sign-in.
onUnauthorized((error) => {
  if (!state.user) return;
  const path = currentPath();
  if (path !== "/signin" && path !== "/register") state.afterSignIn = path;
  notify(error.message, "error");
  signedOut();
});

// ----- Realtime: refetch what is on screen when a teammate changes it -----
const VERBS = { created: "added", updated: "updated", deleted: "deleted" };

function describe(change, teamName) {
  const who = change.by && change.by.name ? change.by.name : "A teammate";
  const where = teamName ? ` in ${teamName}` : "";
  switch (change.kind) {
    case "contest":
    case "task":
      return `${who} ${VERBS[change.action] || "changed"} a ${change.kind}${where}`;
    case "member":
      if (change.action === "created") return `${who} joined ${teamName || "the team"}`;
      return change.by && change.id === change.by.id ? `${who} left ${teamName || "the team"}` : `${who} removed a member${where}`;
    case "team":
      return change.action === "deleted" ? `${who} deleted ${teamName || "a team"}` : `${who} renamed ${teamName || "a team"}`;
    default:
      return `${who} made a change${where}`;
  }
}

let refreshTimer = null;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  // Several events in a burst (e.g. a member leaves and their tasks are unassigned) cause one refetch.
  refreshTimer = setTimeout(() => {
    if (state.user && state.view && state.view.load) state.view.load();
  }, 200);
}

function onTeamChange(change) {
  const view = state.view;
  if (!state.user || !view) return;
  if (change === null) return scheduleRefresh();
  if (!view.isRelevant || !view.isRelevant(change)) return;

  const byOther = !change.by || change.by.id !== state.user.id;
  const teamName = view.teamName ? view.teamName(change.teamId) : null;
  const removedMe = change.kind === "member" && change.action === "deleted" && change.id === state.user.id;
  const teamGone = change.kind === "team" && change.action === "deleted";

  if (byOther) {
    notify(removedMe ? `${change.by ? change.by.name : "The owner"} removed you from ${teamName || "the team"}`
      : describe(change, teamName), "info");
  }
  // Losing the team behind this page: leave it instead of showing "not found".
  if ((removedMe || teamGone) && view.leavesWithTeam) return navigate("/");
  if (view.handleChange && view.handleChange(change, byOther)) return;
  scheduleRefresh();
}

function render() {
  const path = currentPath();
  let params = null;
  const route = routes.find((r) => (params = path.match(r.pattern)));
  if (!route) return navigate("/");
  if (!route.public && !state.user) {
    state.afterSignIn = path;
    return navigate("/signin");
  }
  if (route.public && state.user) return navigate("/");

  if (state.view && state.view.destroy) state.view.destroy();
  const ctx = {
    user: state.user,
    params: params.slice(1),
    navigate,
    signedIn,
    // A team or contest that is gone (deleted, or the user was removed): back to the dashboard with the reason.
    notFound: (message) => {
      notify(message, "error");
      navigate("/");
    },
  };
  const view = route.view(ctx);
  state.view = view;
  main.replaceChildren(view.root);
  document.title = `${view.title} · DeadlineDesk`;
  window.scrollTo(0, 0);
  const heading = view.root.querySelector("h1");
  if (heading && document.body.dataset.booted === "true") heading.focus({ preventScroll: true });
  document.body.dataset.booted = "true";
  if (view.load) view.load();
}

async function boot() {
  try {
    const { user } = await auth.me();
    state.user = user;
  } catch (error) {
    if (error.status !== 401) {
      main.replaceChildren(h("div", { class: "boot-error" },
        h("h1", {}, "DeadlineDesk could not start"),
        h("p", {}, error.message),
        h("button", { type: "button", class: "btn btn-primary", onClick: () => location.reload() }, "Try again"),
      ));
      return;
    }
  }
  renderHeader();
  if (state.user) connectRealtime(onTeamChange);
  window.addEventListener("hashchange", render);
  startCountdownTicker();
  render();
}

document.getElementById("skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  main.focus();
});

boot();
