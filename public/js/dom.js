// DOM helpers. Everything on screen is built with createElement and textContent, never with HTML strings (R11).

// Properties set directly on the element; everything else becomes an attribute.
const PROPERTIES = new Set(["value", "checked", "disabled", "selected", "hidden", "readOnly", "multiple", "indeterminate"]);

// Only in-app hash links and absolute http(s) URLs may become an href.
export function safeUrl(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function setProp(el, key, value) {
  if (value === undefined || value === null || value === false) return;
  if (key === "class") {
    el.className = Array.isArray(value) ? value.filter(Boolean).join(" ") : value;
  } else if (key === "text") {
    el.textContent = String(value);
  } else if (key === "dataset") {
    Object.assign(el.dataset, value);
  } else if (key.startsWith("on") && typeof value === "function") {
    el.addEventListener(key.slice(2).toLowerCase(), value);
  } else if (key === "href") {
    const href = String(value).startsWith("#") ? String(value) : safeUrl(value);
    if (href) el.setAttribute("href", href);
  } else if (PROPERTIES.has(key)) {
    el[key] = value;
  } else {
    el.setAttribute(key, value === true ? "" : String(value));
  }
}

function append(el, child) {
  if (child === undefined || child === null || child === false) return;
  if (Array.isArray(child)) {
    child.forEach((c) => append(el, c));
  } else if (child instanceof Node) {
    el.appendChild(child);
  } else {
    el.appendChild(document.createTextNode(String(child)));
  }
}

// h("button", { class: "btn", onClick }, "Save") → <button class="btn">Save</button>
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) Object.entries(props).forEach(([key, value]) => setProp(el, key, value));
  append(el, children);
  return el;
}

// A control that is disabled while its request runs loses focus; remember its key so swap() can restore it.
let pendingFocusKey = null;
export function rememberFocus(el) {
  if (el && el === document.activeElement && el.dataset.key) pendingFocusKey = el.dataset.key;
}

// Replace a region's children. Focus inside the region moves to the new element with the same data-key,
// so re-rendering a list after an action does not throw keyboard users back to the top of the page.
export function swap(region, ...children) {
  const active = document.activeElement;
  let key = active && active !== document.body && region.contains(active) ? active.dataset.key : null;
  if (!key && (!active || active === document.body) && pendingFocusKey) key = pendingFocusKey;
  region.replaceChildren();
  append(region, children);
  if (key) {
    const next = region.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (next) {
      next.focus();
      pendingFocusKey = null;
    }
  }
}

let idCounter = 0;
export const uid = (prefix = "id") => `${prefix}-${++idCounter}`;

// Text only screen readers announce.
export const srOnly = (text) => h("span", { class: "sr-only" }, text);
