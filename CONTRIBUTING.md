# Contributing to DeadlineDesk

These rules keep the commit history honest about who built what, keep `main` runnable at every commit, and keep the security requirements (R1–R12 of the course guideline) true after every change.

## Roles

| Member | GitHub | Owns | Reviews |
|---|---|---|---|
| Hajung Yang | `FMsongX2` | Backend and database: Express API, SQLite schema, sessions, authorization, realtime server, security tests | Frontend PRs |
| Siho Han | `nLiCo` | Frontend and UX: `public/` single-page app, API client, accessibility, responsive layout, realtime client | Backend PRs |
| Jaeyun Sim | `simsgood2` | Security and testing: hardening (headers, rate limiting, CSRF, input validation library) and extra security tests | Every PR that touches `src/auth.js`, `src/access.js` or `tests/` |

Roles say who drives an area, not who may touch it. Every member reads the login, session and ownership code (`src/auth.js`, `src/access.js`) and can explain it.

## Workflow

1. Open or pick an issue. One issue describes one user-visible change.
2. Branch from an up-to-date `main`:

   | Prefix | Use |
   |---|---|
   | `feat/` | New behavior (`feat/contest-api`, `feat/dashboard-view`) |
   | `fix/` | Bug fix (`fix/deadline-timezone`) |
   | `sec/` | Security hardening (`sec/login-rate-limit`) |
   | `test/` | Tests only |
   | `docs/` | Documentation only |
   | `chore/` | Tooling, dependencies, configuration |

3. Commit small, working steps under your own GitHub account (see [Commits](#commits)).
4. Run `npm test` and click through the changed screens before opening the pull request.
5. Open a pull request with the template filled in. Link the issue (`Closes #12`).
6. Another member reviews and approves. `main` accepts changes only through approved pull requests.
7. The author merges with **Create a merge commit** (not squash), so each member's commits stay in `main` under their name. Delete the branch after merging.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <imperative summary, 72 characters or fewer>

<why the change was needed and anything a reviewer must know>
```

- Types: `feat`, `fix`, `sec`, `test`, `docs`, `refactor`, `style`, `chore`.
- Scopes: `api`, `db`, `auth`, `realtime`, `web`, `tests`, `docs`, `repo`.
- One logical change per commit; the app starts and `npm test` passes after each commit on `main`.
- Never commit `.env`, database files, real passwords or tokens. If one leaks, rotate it and tell the instructor.

Examples: `feat(api): add contest CRUD scoped to team membership`, `fix(web): show server message when invite code is wrong`.

## Code rules

These are the course requirements in the form a reviewer checks them.

| Rule | Requirement |
|---|---|
| SQL uses `?` parameters only; no string concatenation with input | R3 |
| Every route that reads or changes team data resolves access through `src/access.js` with `req.session.userId`; `owner_id`, `created_by` and `user_id` never come from the request body | R10 |
| Non-members get `404` for team data; members without the needed role get `403` | R5, R10 |
| Every private route uses `requireAuth` | R9 |
| Frontend builds the DOM with `textContent` and `createElement`; `innerHTML` is never used with data from the API | R11 |
| Every `fetch()` result shows the server's `message` on failure | R11 |
| Secrets live in `.env`; new variables are added to `.env.example` with a placeholder | R12 |
| Every security-relevant change comes with a test in `tests/` | R12 |

Style: Node.js CommonJS, 2-space indentation, semicolons, `const` by default, early returns for errors. Keep route handlers short; shared checks live in `src/access.js` and request schemas in `src/schemas.js`.

## Definition of done

- The behavior works end to end in the browser, including its error states.
- `npm test` passes.
- README is updated when an endpoint, environment variable, setup step or the database schema changes.
- The contribution table in README names who built it, and any AI assistance is listed in the README's AI tools section.
