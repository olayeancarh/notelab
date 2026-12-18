# Changelog

## 1.0.0

The first release.

- Notes: create, list (with filters, sorting and paging), read, replace, update and delete.
- Accounts: register, log in, log out, read and rename your profile, delete your account and your notes.
- Two login modes, chosen at start: a token in the response (`token`, the default) or a session cookie (`cookie`).
- A web interface for login, registration, notes and the profile.
- API documentation with Swagger at `/api/docs`, served from the package itself, so it works offline.
- A health route, request logging, and a clean shutdown on Ctrl+C.
- Options and environment variables: `--port`, `--auth-mode`, `--token-ttl`, `--quiet`, `--help`, `--version`.
- A demo user with three notes.
- Not in this release: archiving notes and attachments. Those routes answer 404 for now.
