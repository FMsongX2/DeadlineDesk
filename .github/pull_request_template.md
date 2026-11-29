## What and why

<!-- One or two sentences. Link the issue: Closes #… -->

## How to check

<!-- Steps a reviewer follows in the browser or terminal, and the expected result. -->

## Checklist

- [ ] `npm test` passes
- [ ] SQL uses `?` parameters only (R3)
- [ ] Team data is accessed through `src/access.js` with the session user; no owner or user id is read from the request (R10)
- [ ] Correct status codes, including 400/401/403/404/409 for the new error paths (R5)
- [ ] Frontend uses `textContent`, never `innerHTML`, for data from the API (R11)
- [ ] No secrets, `.env` or database files in the diff (R12)
- [ ] README updated if endpoints, schema, setup or environment variables changed
