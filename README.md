# DeadlineDesk

**One place where a student team sees every contest it is entering, what each one still needs, and who is doing it.**

Students who enter contests and hackathons in teams juggle several of them at once. Each contest has its own deadline, its own deliverables (a 10-page PDF here, a 3-minute video there) and its own rules, announced on different sites. Teams track all of it in chat rooms and personal notes, so deadlines slip and nobody is sure who owns which part. DeadlineDesk gives each team a private board: contests sorted by deadline, a checklist of deliverables per contest, an owner for every task, and live updates when a teammate changes something.

Final project for Advanced Web Programming, Seoultech, Fall 2026. Presentation slides: [docs/Week14_DeadlineDesk.pdf](docs/Week14_DeadlineDesk.pdf).

![Dashboard: contests of all your teams sorted by deadline, your tasks and your teams](docs/dashboard.png)

## Team

| Member | GitHub | Built |
|---|---|---|
| Hajung Yang | [@FMsongX2](https://github.com/FMsongX2) | Backend and database: Express API, SQLite schema, sessions and authorization, Socket.IO server, security tests, CI, demo data |
| Siho Han | [@nLiCo](https://github.com/nLiCo) | Frontend and UX: single-page app in `public/`, API client, dashboard, team and contest screens, realtime client |
| Jaeyun Sim | [@simsgood2](https://github.com/simsgood2) | Security hardening and tests: rate limiting, security headers, CSRF check, schema validation, persistent sessions ([#10](https://github.com/FMsongX2/DeadlineDesk/issues/10)–[#14](https://github.com/FMsongX2/DeadlineDesk/issues/14)) |

How we work together (branches, commits, reviews): [CONTRIBUTING.md](CONTRIBUTING.md).

## Features

- **Accounts**: sign up, sign in, sign out; passwords hashed with bcrypt.
- **Teams**: create a team, invite teammates with an 8-character code, see members and roles. The owner renames or deletes the team, rotates the invite code and removes members; members can leave.
- **Contests**: title, organizer, link, deadline, status (planning, in progress, submitted, dropped) and notes, sorted by deadline with a countdown.
- **Tasks**: a checklist per contest with an assignee and a due date; "My tasks" collects everything assigned to you across teams.
- **Live updates**: when a teammate adds, edits or finishes something, open pages refresh and say who did it.
- **Privacy by team**: nobody outside a team can see or change its contests and tasks, even by typing ids into the URL.

![Contest page: deadline countdown, task checklist with assignees and due dates, contest details](docs/contest.png)

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, vanilla JavaScript modules, `fetch()` |
| Backend | Node.js 22+, Express 4, express-session, helmet, express-rate-limit, bcryptjs, zod |
| Realtime | Socket.IO 4, authenticated with the same session cookie |
| Database | SQLite through better-sqlite3 |
| Tests and CI | `node:test`, socket.io-client, GitHub Actions (Node 22 and 24) |

```mermaid
flowchart LR
  B[Browser<br>public/ single-page app] -- fetch JSON + session cookie --> A[Express API<br>src/auth, teams, contests]
  B <-- Socket.IO events --> R[Realtime<br>src/realtime.js]
  A -- access checks --> X[src/access.js]
  A -- parameterized SQL --> D[(SQLite<br>data/deadline-desk.db)]
  A -- team-change events --> R
```

## Run it

### GitHub Codespaces

Open the repository in a Codespace (Node 22 is set up by `.devcontainer`), then:

```sh
npm install
npm start
```

Open the forwarded port 3000. `npm start` creates `.env` with a random `SESSION_SECRET` the first time.

### Locally

Requires Node.js 22 or newer.

```sh
npm install
npm start            # http://localhost:3000
```

### Demo accounts

```sh
npm run seed              # add demo data to an empty database
npm run seed -- --reset   # start over with only the demo data
```

| Email | Password | Role |
|---|---|---|
| alice@test.com | Password123! | Owner of "Weekend Hackers" |
| bob@test.com | Password123! | Member of "Weekend Hackers" |
| carol@test.com | Password123! | Owner of "Carol's Design Club"; sees none of Alice's data |

All accounts and data are invented.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `SESSION_SECRET` | generated on first start | Signs the session cookie; at least 32 characters |
| `PORT` | `3000` | HTTP port |
| `DATABASE_FILE` | `data/deadline-desk.db` | SQLite file (ignored by Git) |
| `COOKIE_SECURE` | `false` | `true` only when served over HTTPS |

`.env.example` lists the variables without real values; `.env`, `node_modules/` and database files are in `.gitignore`.

## API

All endpoints take and return JSON. Errors are `{ "message": "...", "field": "..." }`, where `field` names the invalid input when there is one.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/register` | No | Create an account and sign in (409 if the email exists) |
| POST | `/api/login` | No | Start a session (401 with one message for any wrong credentials) |
| POST | `/api/logout` | No | Destroy the session |
| GET | `/api/me` | Yes | The signed-in user |
| GET | `/api/teams` | Yes | Teams you belong to, with your role and the next deadline |
| POST | `/api/teams` | Yes | Create a team; you become its owner |
| POST | `/api/teams/join` | Yes | Join a team with its invite code (409 if already a member) |
| GET | `/api/teams/:teamId` | Member | Team details and members; the invite code only for the owner |
| PATCH | `/api/teams/:teamId` | Owner | Rename the team |
| DELETE | `/api/teams/:teamId` | Owner | Delete the team with its contests and tasks |
| POST | `/api/teams/:teamId/invite-code` | Owner | Replace the invite code |
| DELETE | `/api/teams/:teamId/members/:userId` | Owner, or the member themself | Remove a member or leave; their tasks become unassigned |
| GET | `/api/contests?teamId=&status=` | Yes | Contests of your teams, sorted by deadline |
| POST | `/api/contests` | Member of `teamId` | Add a contest |
| GET | `/api/contests/:id` | Member | A contest with its tasks |
| PATCH | `/api/contests/:id` | Member | Change any contest field |
| DELETE | `/api/contests/:id` | Owner or the contest's creator | Delete a contest |
| POST | `/api/contests/:id/tasks` | Member | Add a task; the assignee must be in the team |
| GET | `/api/tasks/mine` | Yes | Tasks assigned to you in all your teams |
| PATCH | `/api/tasks/:id` | Member | Change title, assignee, due date or done |
| DELETE | `/api/tasks/:id` | Member | Delete a task |

"Member" routes answer 404 to anyone outside the team, so they cannot even learn that a team or contest exists; "Owner" routes answer 403 to members who are not the owner.

Rate limits (`src/limits.js`) answer 429: 10 failed sign-ins per email and network, 50 failed sign-ins per network, 10 new accounts per network per hour, and 20 wrong invite codes per user, each per 15 minutes unless stated. Only failures count for sign-in and invite codes, and unknown emails are limited like real ones.

Realtime: a signed-in browser connects to Socket.IO on the same origin and receives `team:changed` events `{ teamId, kind, action, id, by }` for its teams only. Events carry ids, never team data; the page refetches through the API above.

## Database schema

```mermaid
erDiagram
  users ||--o{ memberships : "belongs to"
  teams ||--o{ memberships : has
  teams ||--o{ contests : tracks
  contests ||--o{ tasks : needs
  users |o--o{ tasks : "assigned to"
  users {
    int id PK
    text name
    text email UK
    text password_hash
  }
  teams {
    int id PK
    text name
    text invite_code UK
    int created_by FK
  }
  memberships {
    int team_id PK, FK
    int user_id PK, FK
    text role "owner | member"
  }
  contests {
    int id PK
    int team_id FK
    text title
    text deadline "UTC ISO 8601"
    text status
    int created_by FK
  }
  tasks {
    int id PK
    int contest_id FK
    int assignee_id FK "nullable"
    text due_date
    int done
  }
```

Deleting a team cascades to its memberships, contests and tasks; deleting a contest cascades to its tasks. A sixth table, `sessions`, holds express-session data so sign-ins survive a restart. The full schema is in [`src/db.js`](src/db.js).

## Security and the course requirements

| # | Requirement | Where |
|---|---|---|
| R1 | Browser frontend + Express API + database in one project | `public/`, `src/app.js`, `src/db.js` |
| R2 | Relational tables joined by foreign keys, plus `users` | `src/db.js`: `memberships`, `contests`, `tasks` reference `users` and `teams` |
| R3 | Parameterized SQL only | Every `db.prepare(...)` uses `?`; the two dynamic `UPDATE`s build column names from a fixed list (`src/contests.js`) |
| R4 | Full CRUD on the main resource | Contests: `GET/POST /api/contests`, `GET/PATCH/DELETE /api/contests/:id` |
| R5 | Correct status codes | 200, 201, 400, 401, 403, 404, 409, 413, 415, 429, 500 (`src/app.js` error handler, `src/csrf.js`, `src/limits.js`) |
| R6 | Server-side validation, duplicate email 409 | zod schemas in `src/schemas.js` for every body, query and URL parameter; `POST /api/register` in `src/auth.js` |
| R7 | bcrypt, cost 10 or more | bcryptjs cost 12 (`src/auth.js`); `tests/test-login.js` checks the stored hashes |
| R8 | httpOnly + sameSite cookie, regenerate on login, destroy on logout, one login error message | `src/app.js` (cookie), `startSession` and `/logout` in `src/auth.js`; sessions are stored in SQLite (`src/session-store.js`), so logout deletes the row and a restart keeps valid sign-ins; unknown emails are compared against a dummy hash so both failures take the same time |
| R9 | `requireAuth` on every private route | `src/auth.js`; used by the teams and contests routers; `tests/test-session.js` calls every private route without a session |
| R10 | Records filtered by the session user; ids never from the browser | `src/access.js` joins `memberships` on `req.session.userId` for every team, contest and task; creators come from the session |
| R11 | `fetch()` for every call, server messages shown, `textContent` instead of `innerHTML` | All requests go through `api()` in `public/js/api.js`; `h()` in `public/js/dom.js` builds elements with `textContent` and only accepts http(s) or in-app links; no `innerHTML` anywhere in `public/` |
| R12 | Secrets in `.env`, ignored files, GitHub repository, security tests | `.env.example`, `.gitignore`, `scripts/ensure-env.js`, `tests/` |

Extension: **team-based authorization with roles** (owner/member, invite codes, removal) and **live updates over Socket.IO** that reuse the session and the membership table, so realtime can never show a team's activity to an outsider.

Security hardening beyond R1–R12: a same-origin-only Content-Security-Policy and hardening headers with helmet (`src/app.js`), a CSRF guard that refuses cross-site state-changing requests and cross-site sockets (`src/csrf.js`), rate limits on sign-in, sign-up and invite codes (`src/limits.js`), zod schemas for every request (`src/schemas.js`) and sessions stored in SQLite (`src/session-store.js`).

CSRF: the session cookie is `SameSite=Lax` and bodies must be JSON, which a form on another site cannot send. On top of that, every POST, PATCH and DELETE is refused with 403 when the browser marks it `Sec-Fetch-Site: cross-site` or its `Origin` is not this server (or the host a proxy such as Codespaces forwards for). We chose this check over CSRF tokens because the API is JSON-only and same-origin, so it needs no token plumbing in every form and cannot be forgotten on a new route.

## Security tests

```sh
npm test                               # all tests (38), about 6 seconds
node --test tests/test-isolation.js    # one file
```

Each test file starts its own server on a free port with a throwaway database; no server needs to be running and `data/` is never touched.

| File | Proves |
|---|---|
| `tests/test-login.js` | Unknown email and wrong password both get 401 with the same message and no cookie; registration validates every field; duplicate emails get 409; stored passwords are bcrypt hashes with cost ≥ 10 |
| `tests/test-isolation.js` | User B sees none of User A's team data and gets 404 for every read or write by id; members get 403 for owner actions; the request body cannot set owner, creator or team; a removed member loses access at once |
| `tests/test-session.js` | A cookie saved before logout is rejected afterwards, also after a restart; valid sessions survive a restart; expired sessions are refused and pruned; every private route answers 401 without a session; signing in issues a new session id |
| `tests/test-realtime.js` | Sockets without a session are refused; only team members receive a team's events; a new team streams to its creator at once; removal and logout cut the stream |
| `tests/test-validation.js` | Arrays, objects and numbers in text fields, malformed ids and non-boolean `done` get 400 with the field name; non-object bodies are rejected; PATCH ignores unknown keys |
| `tests/test-rate-limit.js` | The 11th failed sign-in for an email gets 429 while correct sign-ins never count; unknown emails are limited the same way; invite-code guessing stops after 20 wrong codes; limits are announced in `RateLimit` headers |
| `tests/test-headers.js` | The page carries a same-origin-only Content-Security-Policy (no inline scripts or styles, no framing); pages and API responses send `nosniff`, `DENY` framing and `no-referrer`, and no `X-Powered-By` |
| `tests/test-csrf.js` | Requests with another site's `Origin` or `Sec-Fetch-Site: cross-site` get 403 and change nothing, including logout; this origin and a forwarding proxy are accepted; non-JSON bodies get 415; sockets from another site are refused |

GitHub Actions runs the tests on Node 22 and 24 for every pull request; `main` only accepts reviewed pull requests with passing tests.

## Known limitations

- Rate limits are counted per server process in memory and keyed by IP; behind a shared proxy all users share the per-network limits.
- No email verification or password reset; contest deadlines are not imported from contest websites.
- An open socket keeps receiving events until it disconnects even if its session expires in the meantime; the data itself always goes through the checked API.

## Credits

- Started from the Week 11 Research Portal lab (registration, login, sessions, `requireAuth`, owner checks and the three test scripts). Changed: projects became teams, memberships, contests and tasks; ownership checks became membership and role checks in `src/access.js`; the tests run in-process against a throwaway database.
- The Socket.IO setup follows the Week 12 real-time chat lab, extended with session authentication and per-team rooms.
- Libraries: Express, express-session, express-rate-limit, helmet, better-sqlite3, bcryptjs, zod, dotenv, Socket.IO.

## AI tools

- **Claude (Anthropic), through a coding agent**: drafted backend, frontend, tests and documentation from the team's design decisions.
- **Gemini (Google), through the Antigravity CLI**: wrote the narration script of the presentation video from our slides and README; we checked every fact against the code.
- **ElevenLabs text-to-speech**: reads that script in a voice cloned from Hajung Yang's own presentation recordings (`eleven_multilingual_v2`).
