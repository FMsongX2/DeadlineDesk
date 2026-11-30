// Shared test setup: each test file starts its own server on a free port with a throwaway database,
// so the tests never touch data/deadline-desk.db and need no server running beforehand.
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createDeadlineDesk } = require("../src/server");

const PASSWORD = "Password123!";

// `restart()` stops the server and starts a new one on the same database file and secret, like a redeploy.
async function startApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deadline-desk-test-"));
  const sessionSecret = crypto.randomBytes(32).toString("hex");
  const boot = async () => {
    const desk = createDeadlineDesk({ databaseFile: path.join(dir, "test.db"), sessionSecret });
    await new Promise((resolve) => desk.server.listen(0, "127.0.0.1", resolve));
    return desk;
  };
  let desk = await boot();
  const app = {
    baseUrl: `http://127.0.0.1:${desk.server.address().port}`,
    db: desk.db,
    async restart() {
      await desk.close();
      desk = await boot();
      app.baseUrl = `http://127.0.0.1:${desk.server.address().port}`;
      app.db = desk.db;
    },
    async stop() {
      await desk.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
  return app;
}

// A browser stand-in: remembers the session cookie the server sets, like a real browser would.
class Client {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookie = null;
  }

  async request(method, url, body) {
    const response = await fetch(this.baseUrl + url, {
      method,
      headers: { "Content-Type": "application/json", ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) this.cookie = setCookie.split(";")[0];
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null, setCookie };
  }

  get(url) { return this.request("GET", url); }
  post(url, body) { return this.request("POST", url, body); }
  patch(url, body) { return this.request("PATCH", url, body); }
  delete(url) { return this.request("DELETE", url); }
}

// Registers a new account (which also signs it in) and returns its client with `user` filled in.
async function signUp(app, name) {
  const client = new Client(app.baseUrl);
  const res = await client.post("/api/register", { name, email: `${name.toLowerCase()}@test.com`, password: PASSWORD });
  assert.equal(res.status, 201, res.body && res.body.message);
  client.user = res.body.user;
  return client;
}

module.exports = { startApp, Client, signUp, PASSWORD };
