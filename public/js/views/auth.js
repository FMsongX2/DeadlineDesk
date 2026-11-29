// Sign in and Create account. Both sign the user in and open the dashboard on success.
import { h } from "../dom.js";
import { auth } from "../api.js";
import { field, bindForm } from "../forms.js";

export function authView(mode) {
  return (ctx) => {
    const isRegister = mode === "register";
    const fields = isRegister
      ? [
        field({ name: "name", label: "Your name", attrs: { autocomplete: "name", maxlength: 50 } }),
        field({ name: "email", label: "Email", type: "email", attrs: { autocomplete: "email", inputmode: "email" } }),
        field({
          name: "password", label: "Password", type: "password", hint: "At least 8 characters.",
          attrs: { autocomplete: "new-password" },
        }),
      ]
      : [
        field({ name: "email", label: "Email", type: "email", attrs: { autocomplete: "email", inputmode: "email" } }),
        field({ name: "password", label: "Password", type: "password", attrs: { autocomplete: "current-password" } }),
      ];

    const submitLabel = isRegister ? "Create account" : "Sign in";
    const form = h("form", { class: "stack" },
      fields.map((f) => f.wrap),
      h("button", { type: "submit", class: "btn btn-primary btn-block" }, submitLabel),
    );
    bindForm(form, fields, {
      busyLabel: isRegister ? "Creating account…" : "Signing in…",
      onSubmit: async (values) => {
        const result = isRegister ? await auth.register(values) : await auth.login(values);
        ctx.signedIn(result.user);
        return result;
      },
    });

    const title = isRegister ? "Create your account" : "Sign in";
    const root = h("div", { class: "auth" },
      h("section", { class: "auth-intro" },
        h("p", { class: "brand-line" }, "DeadlineDesk"),
        h("p", { class: "auth-pitch" }, "Every contest your team is entering, its deadline, and who is doing what."),
      ),
      h("section", { class: "auth-panel", "aria-labelledby": "auth-title" },
        h("h1", { id: "auth-title", tabindex: "-1" }, title),
        h("p", { class: "muted" }, isRegister
          ? "Create an account, then start a team or join one with an invite code."
          : "Welcome back. Sign in to see your team's deadlines."),
        form,
        h("p", { class: "auth-switch" },
          isRegister ? "Already have an account? " : "New to DeadlineDesk? ",
          h("a", { href: isRegister ? "#/signin" : "#/register" }, isRegister ? "Sign in" : "Create an account"),
        ),
      ),
    );

    return { root, title };
  };
}
