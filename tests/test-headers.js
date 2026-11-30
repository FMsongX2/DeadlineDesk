// Security headers (helmet in src/app.js): a strict Content-Security-Policy and the usual hardening headers
// on the page and on API responses.
// Run alone with: node --test tests/test-headers.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.stop(); });

const directives = (header) => Object.fromEntries(header.split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));

test("the page is served with a same-origin-only Content-Security-Policy", async () => {
  const res = await fetch(`${app.baseUrl}/`);
  assert.equal(res.status, 200);
  const csp = directives(res.headers.get("content-security-policy"));
  assert.deepEqual(csp["default-src"], ["'self'"]);
  assert.deepEqual(csp["script-src"], ["'self'"], "no inline or remote scripts");
  assert.deepEqual(csp["style-src"], ["'self'"], "no inline styles");
  assert.deepEqual(csp["connect-src"], ["'self'"]);
  assert.deepEqual(csp["object-src"], ["'none'"]);
  assert.deepEqual(csp["frame-ancestors"], ["'none'"]);
  assert.equal("upgrade-insecure-requests" in csp, false, "plain-HTTP development keeps working");
});

test("pages and API responses carry the hardening headers", async () => {
  for (const url of ["/", "/js/app.js", "/api/me"]) {
    const res = await fetch(app.baseUrl + url);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff", url);
    assert.equal(res.headers.get("x-frame-options"), "DENY", url);
    assert.equal(res.headers.get("referrer-policy"), "no-referrer", url);
    assert.equal(res.headers.get("x-powered-by"), null, url);
    assert.equal(res.headers.get("strict-transport-security"), null, `${url}: HSTS only over HTTPS`);
  }
});
