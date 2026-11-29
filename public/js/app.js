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
  const next = state.afterSignIn;
  state.afterSignIn = "/";
  navigate(next);
}

function signedOut() {
  state.user = null;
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
  window.addEventListener("hashchange", render);
  startCountdownTicker();
  render();
}

document.getElementById("skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  main.focus();
});

boot();
