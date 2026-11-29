// Signed-in landing screen until the dashboard exists.
import { h } from "../dom.js";

export function homeView(ctx) {
  const root = h("div", { class: "page" },
    h("h1", { tabindex: "-1" }, `Hello, ${ctx.user.name}`),
    h("p", { class: "muted" }, "You are signed in."),
  );
  return { root, title: "Home" };
}
