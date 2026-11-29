// Status messages for every action. Successes go to a polite live region, errors to an assertive one,
// so screen readers announce the server's message as soon as it arrives.
import { h } from "./dom.js";
import { icon } from "./icons.js";

const LIFETIME = { success: 5000, info: 6000, error: 9000 };
const MAX_VISIBLE = 4;

function regionFor(tone) {
  return document.getElementById(tone === "error" ? "toast-alerts" : "toast-status");
}

export function notify(message, tone = "success") {
  const region = regionFor(tone);
  if (!region || !message) return () => {};

  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    toast.remove();
  };
  const toast = h("div", { class: `toast toast-${tone}` },
    h("span", { class: "toast-mark" }, icon(tone === "error" ? "alert" : tone === "info" ? "users" : "check")),
    h("p", { class: "toast-text" }, message),
    h("button", { type: "button", class: "icon-btn toast-close", "aria-label": "Dismiss message", onClick: dismiss }, icon("close")),
  );
  region.appendChild(toast);

  const all = document.querySelectorAll(".toast");
  if (all.length > MAX_VISIBLE) all[0].remove();

  const start = () => { timer = setTimeout(dismiss, LIFETIME[tone] || 6000); };
  // Keep the message on screen while the pointer or keyboard focus is on it.
  toast.addEventListener("mouseenter", () => clearTimeout(timer));
  toast.addEventListener("mouseleave", start);
  toast.addEventListener("focusin", () => clearTimeout(timer));
  toast.addEventListener("focusout", start);
  start();
  return dismiss;
}

// Returns a function that removes the toast again (forms clear their old error when the user retries).
export const notifyError = (error) => {
  if (error && error.signedOut) return () => {};   // the session ended; the sign-in screen already says so
  return notify(error && error.message ? error.message : "Something went wrong. Please try again.", "error");
};
