// Labeled form fields and a submit helper that shows the server's message next to the field it names.
import { h, uid, rememberFocus } from "./dom.js";
import { icon } from "./icons.js";
import { notify, notifyError } from "./toast.js";

// One labeled control with its hint and error line. `options` turns it into a <select>.
export function field({ name, label, type = "text", value = "", hint, options, optional = false, rows, attrs = {} }) {
  const id = uid(name);
  const errorId = `${id}-error`;
  const hintId = hint ? `${id}-hint` : null;

  let control;
  if (options) {
    control = h("select", { id, name, ...attrs }, options.map((o) => h("option", { value: o.value }, o.label)));
    control.value = value;
  } else if (type === "textarea") {
    control = h("textarea", { id, name, rows: rows || 4, ...attrs });
    control.value = value;
  } else {
    control = h("input", { id, name, type, ...attrs });
    control.value = value;
  }
  if (hintId) control.setAttribute("aria-describedby", hintId);

  const error = h("p", { class: "field-error", id: errorId, hidden: true });
  const wrap = h("div", { class: "field", dataset: { field: name } },
    h("label", { for: id }, label, optional ? h("span", { class: "optional" }, " (optional)") : null),
    control,
    hint ? h("p", { class: "field-hint", id: hintId }, hint) : null,
    error,
  );

  const setError = (message) => {
    error.replaceChildren(icon("alert"), document.createTextNode(message));
    error.hidden = false;
    control.setAttribute("aria-invalid", "true");
    control.setAttribute("aria-describedby", [hintId, errorId].filter(Boolean).join(" "));
  };
  const clearError = () => {
    error.hidden = true;
    error.replaceChildren();
    control.removeAttribute("aria-invalid");
    if (hintId) control.setAttribute("aria-describedby", hintId);
    else control.removeAttribute("aria-describedby");
  };
  control.addEventListener("input", clearError);
  control.addEventListener("change", clearError);

  return { name, wrap, control, setError, clearError };
}

// Puts a button on the same row as the field's input (one-field forms such as "Join team"); returns the field wrapper.
export function withButton(fieldObj, button) {
  const row = h("div", { class: "input-row" });
  fieldObj.control.replaceWith(row);
  row.append(fieldObj.control, button);
  return fieldObj.wrap;
}

// Wires a <form> to an async action. While it runs the submit button says what is happening; afterwards the
// server's message appears as a toast, and a message naming a field also appears under that field.
// Values stay in the form on failure.
export function bindForm(form, fields, { onSubmit, busyLabel = "Saving…", resetOnSuccess = false }) {
  const byName = new Map(fields.map((f) => [f.name, f]));
  const formError = h("p", { class: "form-error", hidden: true });
  form.prepend(formError);
  form.noValidate = true;   // the server validates; its message appears next to the field

  let dismissLastError = () => {};
  const clearAll = () => {
    fields.forEach((f) => f.clearError());
    formError.hidden = true;
    formError.replaceChildren();
    dismissLastError();
  };

  const showError = (error) => {
    const target = error.field && byName.get(error.field);
    if (target) {
      target.setError(error.message);
      target.control.focus();
    } else if (!error.signedOut) {
      formError.replaceChildren(icon("alert"), document.createTextNode(error.message));
      formError.hidden = false;
    }
    dismissLastError = notifyError(error);
  };

  let busy = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    clearAll();
    const values = Object.fromEntries(fields.map((f) => [f.name, f.control.value]));
    const button = form.querySelector("button[type=submit]");
    const idleLabel = button ? button.textContent : "";
    const buttonHadFocus = button && button === document.activeElement;
    busy = true;
    form.setAttribute("aria-busy", "true");
    if (button) {
      button.disabled = true;
      button.textContent = busyLabel;
    }
    try {
      const result = await onSubmit(values);
      if (result && result.message) notify(result.message, "success");
      if (resetOnSuccess && form.isConnected) {
        form.reset();
        fields.forEach((f) => f.clearError());
      }
    } catch (error) {
      showError(error);
    } finally {
      busy = false;
      form.removeAttribute("aria-busy");
      if (button) {
        button.disabled = false;
        button.textContent = idleLabel;
        if (buttonHadFocus && button.isConnected && document.activeElement === document.body) button.focus();
      }
    }
  });

  return { showError, clearAll };
}

// Runs a one-off action (a button, a checkbox) and reports the server's message either way.
export async function runAction(action, { control } = {}) {
  const hadFocus = control && control === document.activeElement;
  if (control) {
    rememberFocus(control);
    control.disabled = true;
  }
  try {
    const result = await action();
    if (result && result.message) notify(result.message, "success");
    return result;
  } catch (error) {
    notifyError(error);
    return null;
  } finally {
    if (control && control.isConnected) {
      control.disabled = false;
      if (hadFocus && document.activeElement === document.body) control.focus();
    }
  }
}
