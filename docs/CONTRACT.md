# NoteLab: contract

This document defines exactly what NoteLab 1.0 and 1.1 do. Section numbers, rule IDs (R-, A-, S-, U-) and the details in Appendix D are stable identifiers: tests and documentation refer to them.

---

## 0. About this document

### 0.1 What NoteLab is

NoteLab is a small notes application with a REST API and a plain web interface. It exists for one purpose: to be the application that learners test while they learn API testing with Playwright and TypeScript. It is meant for anyone who teaches or learns API testing, not for one course or one person.

NoteLab is the **application under test**. It is not a test framework and it contains no lesson material. Each learner writes their Playwright tests in their own, separate repository and starts NoteLab from there with `npx notelab`. The learner tests NoteLab from the outside, the same way they would test any real service at work.

### 0.2 This document is a contract

Tutorials that use NoteLab quote its routes, status codes, headers, field names, messages and screen texts **word for word**. A tutorial written today must still be correct when a new learner uses it next year. So:

- Everything in this document is exact. "About", "reasonable" and "appropriate" are not used.
- Every API message is listed once, with an ID, in **Appendix A**. Every UI text is listed once, with an ID, in **Appendix B**. The code uses them character for character, including full stops.
- Nothing in the contract may change without a new version of this document. Section 3.4 says which changes need which kind of version.

### 0.3 Design principles

1. **Small, but real.** Only what a lesson needs. Every feature must teach something a tester meets at work.
2. **Predictable.** The same request, with the same application state and the same start options, always gives the same behaviour: the same status code, the same headers, the same response structure and the same messages. Generated values (ids, tokens, request ids, times) differ from call to call, but their format never does. No random delays, no random failures, no hidden state changes. A learner must always be able to tell whether a failure comes from their test or from the app.
3. **Correct.** NoteLab is not deliberately buggy. Where it differs from common practice on purpose, this document says so and says why (sections 5.6 and 8.3).
4. **Standard where it matters.** Standard HTTP methods, status codes and headers (`Authorization: Bearer`, `Location`, `Allow`, `WWW-Authenticate`), so what learners practise here is what they meet at work.
5. **Readable.** A teacher or learner can open the source code to see what the server does. Short files, plain names, no clever tricks.

---

## 2. Overview

A visitor registers, logs in and manages their own notes. Each user sees only their own notes. The UI and the API share the same data at all times: a note created through the API appears in the UI, and a note created in the UI can be read through the API.

NoteLab supports these lesson topics:

- pure API tests with every HTTP method
- positive and negative tests
- status codes, headers and response bodies
- query parameters, JSON bodies, form bodies and file uploads
- authentication with a token in local storage, and with a cookie
- API and UI tests together
- mocking and changing network traffic in the browser
- waiting for a change the server finishes later
- test data isolation and cleanup in parallel runs
- organising API test code

---

## 3. Technical frame

### 3.1 Platform

| Item | Rule |
|---|---|
| Runtime | Node.js 22.12.0 or later. Must work on Windows, macOS and Linux |
| Server | NestJS, the current major version at build time, TypeScript |
| Storage | **In memory only.** No database, no files written at run time, no native modules. All data is lost when the process stops |
| UI | Plain HTML, CSS and TypeScript compiled to JavaScript. No framework (no Angular, React, Vue or similar) and no runtime library. Built at publish time, never on the learner's machine |
| Origin | One server, one port. API under `/api`, UI under `/`. No CORS headers |
| API docs | `@nestjs/swagger`. UI at `/api/docs`, JSON at `/api/docs-json` |
| Network | NoteLab makes no request to any other host, at any time |
| Licence | MIT |

### 3.2 Starting NoteLab

```
npx notelab [options]
```

| Option | Environment variable | Default | Meaning |
|---|---|---|---|
| `--port <n>` | `NOTELAB_PORT` | `5600` | Port. The host is always `127.0.0.1` |
| `--auth-mode <token\|cookie>` | `NOTELAB_AUTH_MODE` | `token` | How login works (section 7.3) |
| `--token-ttl <seconds>` | `NOTELAB_TOKEN_TTL` | `3600` | Login lifetime, 10 to 86400 |
| `--quiet` | `NOTELAB_QUIET=true` | off | No request log lines (section 10.2) |
| `--help` | | | Prints the options and exits |
| `--version` | | | Prints the version and exits |

- A command-line option wins over its environment variable.
- An invalid value stops the program with exit code 1 and one line, for example `Invalid value for --auth-mode: "cookies". Use token or cookie.` (messages S-03 to S-05 in Appendix A).

### 3.3 The package

- npm package name `notelab`, command `notelab`.
- `files` holds only the compiled server, the built UI, `README.md`, `CHANGELOG.md` and `LICENSE`.
- `engines`: `"node": ">=22.12.0"`. The floor comes from `@nestjs/swagger`, which declares `^20.19.0 || >=22.12.0`.
- Installing the package runs no build or install script, **and neither does any package in its installed dependency tree** (`preinstall`, `install` and `postinstall` are all absent). No install step may contact any host.
- It works with no internet connection after install.

### 3.4 Versions and the stability promise

NoteLab uses semantic versioning, and lessons always pin an **exact** version (`npm install --save-exact notelab@1.0.0`).

| Change | Version |
|---|---|
| A change to anything in the contract that exists already: a route, method, status code, header, field name or type, message, UI text, `data-testid`, option or default | **Major** |
| Something new added, with nothing existing changed | **Minor** |
| A fix that changes nothing in the contract | **Patch** |

`CHANGELOG.md` lists every contract change, with the old and new value. The README keeps a table of which lesson set uses which NoteLab version.

### 3.5 Releases

| Release | Contents |
|---|---|
| **1.0** | Everything in this document **except** the archive route (8.4), the attachments route (8.5) and their parts of the note page (9.3). The note fields `archived` and `attachments` and the `archived` list filter are already present in 1.0, with their default values, so the shape of a note never changes between releases |
| **1.1** | The archive route, the attachments route and their UI. Built straight after 1.0, before the lessons that need them |

Lessons that use only 1.0 features pin 1.0. Lessons that use archive or upload pin 1.1 or later.

---

## 4. Data

### 4.1 User

| Field | Type | Rules |
|---|---|---|
| `id` | string | UUID v4, set by the server |
| `name` | string | Required. Trimmed. 2 to 40 characters after trimming |
| `email` | string | Required. Trimmed and stored in lower case. A valid email address. Unique, ignoring case |
| `password` | string | Required on register. Not trimmed. 8 to 64 characters. **Never returned, never logged.** Stored as a salted hash with Node's built-in `crypto.scrypt` |
| `createdAt` | string | ISO 8601 with milliseconds, UTC (`2026-12-17T10:15:30.123Z`). Set by the server |

### 4.2 Note

| Field | Type | Rules |
|---|---|---|
| `id` | string | UUID v4, set by the server |
| `title` | string | Required. Trimmed. 1 to 100 characters after trimming |
| `description` | string | Optional on create (default `""`). Required on PUT. Not trimmed. 0 to 1000 characters |
| `category` | string | Required. Exactly `Home`, `Work` or `Personal` |
| `completed` | boolean | Optional on create (default `false`). Required on PUT. Must be a real JSON boolean; the string `"true"` is refused |
| `archived` | boolean | `false` at creation. Changed only by the archive route (8.4). Read only |
| `attachments` | array | Facts about uploaded files (8.5). `[]` at creation. Read only |
| `createdAt` | string | ISO 8601 as above. Never changes |
| `updatedAt` | string | ISO 8601 as above. Set on create. Changes on every successful PUT, PATCH, upload and archive |

Read-only fields (`id`, `archived`, `attachments`, `createdAt`, `updatedAt`) are ignored if a request body contains them. The note's owner is kept on the server and **never returned**.

### 4.3 Seed data

At every start the store holds one user with three notes. This lets a learner explore at once.

- User: name `Demo User`, email `demo@notelab.test`, password `demo-pass-123`.
- Notes, created in this order: `Buy milk` (Home, not completed), `Plan sprint` (Work, completed), `Call mum` (Personal, not completed). Descriptions are empty.

The README must say that tests which **change** data must register their own users. The seed user is shared by every test in a run.

### 4.4 Order and identity

- Each note gets a sequence number at creation, increasing by one, kept on the server and never returned.
- When two notes have the same sort value, the sequence number decides the order. So the order of a list is always the same for the same data, even when tests create notes in the same millisecond.

---

## 5. API conventions

### 5.1 Requests

- Bodies on POST, PUT and PATCH are JSON (`Content-Type: application/json`, with or without `; charset=utf-8`).
  - The login route also accepts `application/x-www-form-urlencoded`.
  - The upload route accepts only `multipart/form-data`.
  - Any other content type on a route with a body: **415** (A-12, or A-13 for the upload route).
- A missing body counts as an empty object `{}`.
- A body that is valid JSON but not an object (for example `[]` or `"text"`): **400** (A-11).
- A body that is not valid JSON: **400** in the special shape of 5.6.
- Bodies larger than 200 KB: **413** (A-14). The upload route has its own limits instead (8.5).
- Unknown fields in a body are ignored. Unknown query parameters are ignored.
- Authentication (section 7) uses `Authorization: Bearer <token>`. In cookie mode the `notelab_session` cookie is also accepted. When both are present, the header is used.

### 5.2 Responses

- Successful responses return the resource itself, not a wrapper. The note list (8.2) is the only exception.
- `201 Created` responses include a `Location` header with the path of the new resource. The one exception is register (R-AUTH-01).
- `204 No Content` responses have no body and no `Content-Type`.

### 5.3 Headers on every API response

| Header | Value |
|---|---|
| `Content-Type` | `application/json; charset=utf-8` on every response that has a JSON body, and on `HEAD` responses (see below). Not on `204` |
| `Cache-Control` | `no-store` |
| `X-NoteLab-Version` | The package version, for example `1.0.0` |
| `X-Request-Id` | A new UUID v4 for each request |

Also:
- **401** responses include `WWW-Authenticate: Bearer`.
- **405** responses include `Allow`, listing the methods the route supports, comma-separated in this order: `GET, HEAD, POST, PUT, PATCH, DELETE`, for example `GET, HEAD, PUT, PATCH, DELETE`.
- `HEAD` is supported on every `GET` route. It returns the same status and the same headers as the `GET` would, including `Content-Type` and the `Content-Length` of the body the `GET` would return, but **no body**. `OPTIONS` is not supported and returns 405.

### 5.4 The error body

Every error response from every API route has exactly this shape, except the one case in 5.6:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Title is required.",
  "requestId": "6f1c2b0e-8a4d-4c5e-9b7a-2f3d4e5f6a7b",
  "details": [
    { "field": "title", "message": "Title is required." }
  ]
}
```

- `error` is the standard reason phrase of the status code (`Bad Request`, `Unauthorized`, `Not Found`, `Method Not Allowed`, `Conflict`, `Payload Too Large`, `Unsupported Media Type`, `Internal Server Error`).
- `message` is one sentence from Appendix A.
- `requestId` equals the `X-Request-Id` header of the same response.
- `details` appears **only** on validation errors (400 from a body or a query check). It lists every problem found, in the order the checks are listed in the validation tables: 7.4 for register and login, 8.6 for notes, 8.2 for list query parameters. `message` then repeats the first item.
- No framework default error body, stack trace or internal detail ever reaches the client.

### 5.5 Status codes used

200, 201, 202, 204, 400, 401, 404, 405, 409, 413, 415 and 500. No others.

### 5.6 The one deliberate exception: malformed JSON

When a body is not valid JSON, the response is **400** with this body and no other fields:

```json
{ "code": "INVALID_JSON", "message": "Request body is not valid JSON." }
```

The headers are still those of 5.3. This differs from 5.4 **on purpose**: it teaches learners that real APIs do not always return one error shape, and that shape checks must allow for it. The text is NoteLab's own, never the framework's parser message, so it cannot change when NestJS is updated.

---

## 6. System route

| ID | Route | Auth | Result |
|---|---|---|---|
| R-SYS-01 | `GET /api/health` | No | 200 `{ "name": "NoteLab", "status": "ok", "version": "1.0.0", "authMode": "token", "tokenTtlSeconds": 3600 }` |
| R-SYS-02 | Any unknown path under `/api` | No | 404, A-20 |
| R-SYS-03 | A known path with an unsupported method | No | 405, A-21, with `Allow` |
| R-SYS-04 | An unexpected server error anywhere | | 500, A-22. The error is logged on the server (without secrets) |

The UI reads `authMode` from this route when it loads.

**No route causes a 500 on purpose.** NoteLab has no failure route, because it must stay predictable (0.3). Lessons show a 500 with Playwright routing in the browser. NoteLab's own tests check R-SYS-04 with a route that throws, which exists only inside the test setup and never in the package.

---

## 7. Authentication and the user's account

### 7.1 Routes

| ID | Route | Auth | Success | Errors |
|---|---|---|---|---|
| R-AUTH-01 | `POST /api/auth/register` body `{ name, email, password }` | No | **201**, the user (4.1, without password). No `Location` header, because the user's own page needs a login first. Registering does not log in | 400 (validation, A-30 to A-36). 409 A-37 |
| R-AUTH-02 | `POST /api/auth/login` body `{ email, password }`, JSON **or** form data | No | **200**, see 7.3 | 400 A-32 or A-35 when a field is missing. 401 A-40, the same for an unknown email and a wrong password |
| R-AUTH-03 | `POST /api/auth/logout` | Yes | **204**. That token stops working at once. In cookie mode the cookie is cleared (7.3). Other tokens of the same user keep working | 401 |
| R-USER-01 | `GET /api/users/me` | Yes | **200**, the user | 401 |
| R-USER-02 | `PATCH /api/users/me` body `{ name }` | Yes | **200**, the updated user | 400 (A-30 or A-31, and A-38 when the body has no `name`). 401 |
| R-USER-03 | `DELETE /api/users/me` | Yes | **204**. The user, all their notes and all their tokens are removed at once | 401 |

Changing the email or the password is out of scope.

### 7.2 Tokens

- A token is an opaque random string: 32 bytes from `crypto.randomBytes`, encoded as base64url. It is **not** a JWT and carries no data.
- A user can hold many tokens at once (one per browser, one per test).
- Each token expires `--token-ttl` seconds after login. There is no refresh. A new login gives a new token.
- 401 messages, chosen in this order:
  1. no token at all: A-41
  2. token unknown, logged out or removed with its user: A-42
  3. token known but expired: A-43
- An expired token is kept for 24 hours after it expires, so it gives A-43 during that time. After that it is removed and gives A-42. This keeps the expiry lesson predictable.

### 7.3 The two auth modes

The mode is chosen when the server starts and cannot change while it runs. To compare the modes, a lesson starts two NoteLab servers on two ports.

| | Token mode (default) | Cookie mode |
|---|---|---|
| Login response body | `{ "token": "...", "expiresAt": "<ISO>", "user": { ... } }` | `{ "expiresAt": "<ISO>", "user": { ... } }`. **No token in the body** |
| Login response header | none extra | `Set-Cookie: notelab_session=<token>; Path=/; HttpOnly; SameSite=Lax; Max-Age=<ttl>` (no `Secure`, because NoteLab runs on plain http on 127.0.0.1) |
| How the UI keeps the login | `localStorage`, key `notelab.token` | Only the cookie. The UI writes nothing about the login to `localStorage` |
| How requests prove the login | `Authorization: Bearer <token>` | The cookie, sent by the browser (or by Playwright's request context, which keeps cookies) |
| Logout | The token stops working | The token stops working, and the response has `Set-Cookie: notelab_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` |

The README must explain:
- **Origins.** `localStorage` belongs to an origin. `http://127.0.0.1:5600` and `http://localhost:5600` are **different** origins, so a token saved for one is not seen by the other. NoteLab always prints and uses `127.0.0.1`.
- **Login state in tests.** In token mode, Playwright's `request.storageState()` does not contain the token, because it lives in the response body, not in a cookie, and the test must build the browser state itself. In cookie mode, `request.storageState()` contains the cookie.

### 7.4 Validation of register and login

Fields are checked in the order `name`, `email`, `password`. All problems are listed in `details`.

| Field | Check | Message |
|---|---|---|
| name | missing, not text or empty after trimming | A-30 |
| name | shorter than 2 or longer than 40 after trimming | A-31 |
| email | missing or empty | A-32 |
| email | not text or not a valid address | A-33 |
| password | missing or empty | A-35 |
| password | not text, shorter than 8 or longer than 64 | A-36 |

For login, only "missing or empty" is checked (A-32, A-35). Any other wrong value simply fails the login with 401 A-40.

On register, the duplicate email check (409 A-37) runs only after every field is valid.

---

## 8. Notes

All note routes need authentication. A user can only ever reach their own notes.

### 8.1 Routes

| ID | Route | Success | Errors |
|---|---|---|---|
| R-NOTE-01 | `GET /api/notes`, query in 8.2 | **200**, the list | 400 (query validation), 401 |
| R-NOTE-02 | `POST /api/notes` body `{ title, description?, category, completed? }` | **201**, the note. `Location: /api/notes/<id>` | 400, 401, 415 |
| R-NOTE-03 | `GET /api/notes/:id` | **200**, the note | 400 A-60 (id is not a UUID), 401, 404 A-61 |
| R-NOTE-04 | `PUT /api/notes/:id` body with **all** of `title`, `description`, `category`, `completed` | **200**, the note | 400 (each missing field gives its "required" message), 401, 404, 415 |
| R-NOTE-05 | `PATCH /api/notes/:id` body with **one or more** of `title`, `description`, `category`, `completed` | **200**, the note. Fields not sent keep their values | 400 (A-62 when none of the four fields is present), 401, 404, 415 |
| R-NOTE-06 | `DELETE /api/notes/:id` | **204** | 401, 404 (a second delete of the same note is 404) |
| R-NOTE-07 | `POST /api/notes/:id/archive` (any body is ignored, so no 415) | See 8.4 | 401, 404 |
| R-NOTE-08 | `POST /api/notes/:id/attachments` multipart, field `file` | **201**, see 8.5 | 400, 401, 404, 415 |

### 8.2 The list

Query parameters, checked in this order:

| Parameter | Allowed values | Default | Message when wrong |
|---|---|---|---|
| `category` | `Home`, `Work`, `Personal` | all | A-70 |
| `completed` | `true`, `false` | all | A-71 |
| `archived` | `true`, `false` | `false` | A-72 |
| `search` | 1 to 100 characters, matched without regard to case in title and description | none | A-73 |
| `sort` | `createdAt`, `-createdAt`, `title`, `-title` (`-` means descending; title sort ignores case) | `-createdAt` | A-74 |
| `page` | whole number, 1 or more | `1` | A-75 |
| `limit` | whole number, 1 to 50 | `10` | A-76 |

Response:

```json
{ "items": [ ], "page": 1, "limit": 10, "total": 3 }
```

- `total` counts every matching note, not only the ones on this page.
- A page past the end returns `"items": []` with the correct `total`. It is **not** an error.
- With the default `archived=false`, archived notes do not appear. That is how an archive shows in the UI.

### 8.3 Another user's note: 404, on purpose

When a user asks for, changes or deletes a note that belongs to someone else, the answer is **404 with A-61**, exactly as if the note did not exist. This is standard security practice: the API does not reveal that another user's note exists.

The README must explain this choice, and that some APIs return 403 instead. The difference is a common interview question.

### 8.4 Archive: a change the server finishes later (release 1.1)

This route exists to teach waiting for a change made later on the server (`expect.poll`, `toPass`). The delay is fixed and documented, so it is predictable.

| Note state | Response | Effect |
|---|---|---|
| Not archived, no archive pending | **202** `{ "status": "pending" }` | Exactly **2000 ms** later the note gets `archived: true` and a new `updatedAt` |
| Archive already pending | **202** `{ "status": "pending" }` | Nothing new. Still one change, at the first time |
| Already archived | **200** `{ "status": "archived" }` | Nothing |
| Deleted before the 2000 ms pass | | Nothing. No error, nothing logged as an error |

There is no route to un-archive a note.

### 8.5 Attachments: file upload (release 1.1)

This route exists to teach the `multipart` request option. NoteLab keeps **facts** about the file, never its content.

- The form field must be named `file`. Exactly one file.
- Allowed types, checked from the part's declared content type: `text/plain`, `image/png`, `image/jpeg`.
- Largest file: 100 KB (102 400 bytes). The whole upload request may be up to 1 MB; a larger request gives **413** (A-14). The 200 KB limit of 5.1 does not apply to this route.
- Success: **201**, body `{ "filename": "...", "size": 1234, "mimeType": "text/plain", "uploadedAt": "<ISO>" }`, header `Location: /api/notes/<id>`. The same object is added to the note's `attachments` array, oldest first, and `updatedAt` changes.
- At most 3 attachments per note.
- Errors, checked in this order:
  1. no `file` field: A-80
  2. wrong type: A-81
  3. too large: A-82 (400, not 413, because this is a rule of the route, not of the server)
  4. the note already has 3 attachments: A-83

### 8.6 Validation of note bodies

Fields are checked in the order `title`, `description`, `category`, `completed`. All problems are listed in `details`.

| Field | Check | Message |
|---|---|---|
| title | missing or empty after trimming (POST and PUT; on PATCH only when sent) | A-50 |
| title | not text | A-51 |
| title | longer than 100 after trimming | A-52 |
| description | missing (PUT only) | A-53 |
| description | not text or longer than 1000 | A-54 |
| category | missing (POST, PUT) | A-55 |
| category | not one of the three values | A-56 |
| completed | missing (PUT only) | A-57 |
| completed | not a JSON boolean | A-58 |

---

## 9. The UI

### 9.1 General rules

- Plain HTML pages, one stylesheet, compiled TypeScript. Simple and clean. No animation or transition longer than 150 ms.
- Every call to the server is a `fetch` to a path under `/api`. So every call shows in the browser DevTools Network tab, and Playwright can route it.
- **Accessibility first.** Every field has a visible `<label>` and every button has visible text. Messages use `role="alert"` (errors) or `role="status"` (success and progress). A learner can find every control with `getByRole`, `getByLabel` or `getByText`.
- `data-testid` is used only where a role or label is not enough, listed in 9.4.
- Every page has `<meta name="notelab-version" content="<version>">`.
- A UI path that does not exist returns a real **404** page, not another page. The page has the heading U-90, the text U-91, the link U-69 and the title U-97.
- Every page has a `<title>`: login U-92, register U-93, notes U-94, note U-95, profile U-96. The note page title does not change with the note.
- UI texts are in Appendix B and must match character for character.

### 9.2 Login handling in the UI

- At load, every page calls `GET /api/health` to learn the `authMode`. Every page except login and register then calls `GET /api/users/me`.
- If any API call returns **401**, the UI does three things:
  1. in token mode, it removes `notelab.token`
  2. it moves to `/login.html?expired=1` when the message was A-43, or to `/login.html` otherwise
  3. it does not show the failed page's content first
- In token mode the UI sends `Authorization: Bearer <token>` with every call that needs it.
- In cookie mode the UI sends no `Authorization` header. The browser sends the cookie.

### 9.3 Pages

**`/`**: goes to `/notes.html` if logged in, otherwise to `/login.html`.

**`/login.html`**
- Heading U-01. Fields `Email` (U-02) and `Password` (U-03). Button U-04. Link U-05 to `/register.html`.
- Missing field: the server message in an alert.
- Wrong login: an alert with U-06.
- With `?expired=1`: an alert with U-07.
- With `?registered=1`: a status message U-08.
- Success: in token mode, save the token, then go to `/notes.html`.

**`/register.html`**
- Heading U-10. Fields `Name` (U-11), `Email` (U-02) and `Password` (U-03). Button U-12. Link U-13 to `/login.html`.
- Server errors: an alert with the server's `message`.
- Success: go to `/login.html?registered=1`.

**`/notes.html`**
- Header: text U-20 (`Signed in as <name>`), link U-21 to `/profile.html`, button U-22. Logging out calls the logout route, clears the token in token mode and goes to `/login.html`.
- Heading U-23.
- **New note form**, a `<form>` with the accessible name U-24:
  - fields `Title` (U-25), `Description` (U-26, a textarea) and `Category` (U-27, a select with options `Home`, `Work`, `Personal`, `Home` first and selected)
  - button U-28
  - success: the form clears and a status shows U-29
  - error: an alert with the server's `message`
- **Filters**, a region with the accessible name U-30:
  - `Category` select with `All` first (U-31)
  - checkbox U-32, checked by default
  - text field U-33
  - button U-34
  - they map to `category`, `completed` (unchecked means `completed=false`, checked means no filter) and `search`
- **The list**: one `<article>` per note, with an accessible name equal to the note title (`aria-labelledby` its heading). Inside each:
  - the title as a heading level 3
  - the description
  - the category
  - a checkbox U-35 (changes `completed` with PATCH)
  - a link U-36 to `/note.html?id=<id>`
  - buttons U-37 and U-38
- **Edit**: the article turns into a small form with the same four fields, button U-39 (sends PUT with all four fields) and button U-40.
- **Delete**: an in-page confirm region with the text U-41 (`Delete "<title>"?`) and buttons U-42 and U-43. Never the browser's `confirm()`.
- **Count line**: U-44, U-45 or U-46.
- **Loading**: U-47 is shown while the list request runs.
- **Empty state**: U-48 when the user has no notes at all. U-49 when filters match nothing.
- **Error state**: when the list request fails with 500 or a network error, an alert U-50 and a button U-51 that repeats the request.
- **Pagination** when `total` is more than 10: buttons U-52 and U-53, and the text U-54 (`Page 1 of 2`). U-52 is disabled on page 1, and U-53 on the last page.
- After any change, the list loads again from the server. The UI never guesses.

**`/note.html?id=<id>`** (the archive and attachments parts come in release 1.1)
- Heading: the note title.
- While the note loads, the text U-88 is shown.
- Shows description (label U-73), category (label U-74), completed (as text U-60 or U-61), created (label U-71) and updated (label U-72). The times are shown as stored. It shows U-62 when archived.
- Button U-63 calls the archive route, then shows the status U-64. The page does **not** poll. A reload shows the archived state. This leaves the waiting to the test.
- **Attachments**, a region with the accessible name U-65:
  - a file field U-66 and a button U-67
  - the list of attachment facts, with U-68 when there are none. Each attachment shows four labelled values: U-76 and the file name, U-77 and the size as U-99, U-78 and the type, U-79 and the time
  - upload errors: an alert with the server's `message`
- Link U-69 back to `/notes.html`.
- Unknown or foreign id: the text U-70 and the link U-69.

**`/profile.html`**
- Heading U-80. While the profile loads, the text U-89 is shown.
- Field `Name` (U-81) with button U-82; success status U-83.
- Button U-84, with an in-page confirm: text U-85, buttons U-86 and U-87. Success goes to `/login.html`.
- Link U-69 back to `/notes.html`.

### 9.4 Test ids

| Element | `data-testid` |
|---|---|
| The alert on the login page | `login-alert` |
| The signed-in text | `signed-in-as` |
| Each note article | `note-card` |
| The count line | `note-count` |
| The loading text | `notes-loading` |
| The empty texts (U-48 and U-49) | `notes-empty` |
| The list error alert | `notes-error` |
| The archive status on the note page | `archive-status` |

---

## 10. Startup, logging and shutdown

### 10.1 Startup output

When ready, NoteLab prints exactly these four lines:

```
NoteLab 1.0.0 (auth mode: token, token lifetime: 3600 s)
App:      http://127.0.0.1:5600
API docs: http://127.0.0.1:5600/api/docs
Health:   http://127.0.0.1:5600/api/health
```

- **Startup time:** under 3 seconds on an ordinary laptop.
- **Port in use:** NoteLab stops with exit code 1 and prints S-01.
- **Any other startup failure:** it stops with exit code 1 and prints S-02 with the reason.

### 10.2 Request log

Unless `--quiet` is set, there is one line per API request:

```
POST /api/notes 201 4 ms
```

The line holds only the method, path (without query string), status and duration. **Never** headers, cookies, tokens, passwords or bodies. Requests for UI files are not logged.

### 10.3 Shutdown

On SIGINT or SIGTERM, NoteLab stops within 2 seconds with exit code 0. This matters because Playwright stops it after the tests.

---

## 11. Security and things NoteLab must not do

- **Secrets:** passwords are hashed. Neither passwords nor tokens are returned (other than the token at login in token mode) or logged.
- **Validation:** every input is validated on the server, whatever the UI does.
- **Access:** authentication is checked on every protected route, and ownership on every note route.
- **No global reset route,** and no route that touches another user's data.
- **No artificial delays,** apart from the documented archive delay. No random failures. No hidden state changes. A lesson that needs a slow or failing response makes it with Playwright routing, not with NoteLab.
- **No other hosts:** no requests to other hosts, and no analytics, ads, fonts or CDNs.
- **No Service Worker,** because it would hide requests from Playwright routes.
- **No `alert()`, `confirm()` or `prompt()`.**
- **No email sending, no third-party login and no real personal data.**
- **No planted bugs.** A bug mode for bug-hunting courses may come later, opt-in only, through a new version of this document.

---

## 12. Documentation in the repository

| File | Contents |
|---|---|
| `README.md` | What NoteLab is and is not. Requirements (Node 22.12 or later). How to start it, every option, the seed user. The two auth modes and the origin warning (7.3). The 404 choice (8.3). The malformed JSON shape (5.6). Data lost on stop. Troubleshooting: port in use, `localhost` versus `127.0.0.1`, Node version, how to stop it. The lesson-to-version table |
| `docs/api-examples.md` | One `curl` example per route group (system, auth in token mode, auth in cookie mode, users, notes): request and response, including an error answer. Every example is checked by a script (section 13) |
| Swagger (`/api/docs`) | Every route with headers, body, query, every success and error status, examples and the auth scheme. A beginner can make any request from this page without reading the code |
| `CHANGELOG.md` | Every version, and every contract change with old and new values |
| `.env.example` | The four environment variables with their defaults |
| `LICENSE` | MIT |

---

## 13. NoteLab's own tests and CI

- **Unit tests** where a rule is pure logic (for example validation, list sorting and paging, token expiry). Not a goal in themselves.
- **API tests:** Jest with Supertest, or the NestJS testing module. **At least one test per rule ID**, named with the ID, for example `R-AUTH-02 wrong password returns 401 with A-40`. They must check:
  - the status, the body and the headers in 5.3
  - the error shape
  - both auth modes
  - the archive timing (with fake timers or a real 2-second wait)
  - the upload limits
  - ownership (404 for another user's note)
  - parallel safety (two users working at once never see each other's data)
  - R-SYS-04 with a throwing route that exists only in the test setup
- **No Playwright Test specs in this repository.** Playwright tests belong in the learner's own repository.
- **Contract snapshot:** a test that snapshots `messages.ts` and `texts.ts`. A change to any message or UI text then shows clearly in review.
- **Examples check:** a script (`npm run check:examples`) that runs every example in `docs/api-examples.md` against a running server.
- **UI smoke check:** a plain Node script, not Playwright Test, that starts the server and checks that each page returns 200 and contains its heading text. The full UI behaviour is checked by hand.
- **Package check:**
  1. pack the package
  2. install the tarball into an empty folder
  3. run `npx notelab --port 5601`
  4. check `/api/health` and `/login.html`
  5. check that the start takes under 3 seconds
  6. stop it and check exit code 0
- **Coverage report:** a generated file, `docs/coverage-report.md`, with one row per rule ID, the names of the tests that cover it and their result in the last run. A rule with no passing test is shown as **NOT COVERED**. It is updated with every change.
- **After publishing:** after each release is published to npm, run `npx notelab@<version> --port 5602` in a new empty folder, check `/api/health` and `/login.html`, and record the result in the release notes. Students use the published package, not the source.
- **CI (GitHub Actions):** lint, type check, all tests and the package check, on Ubuntu, Windows and macOS, with Node 22.12.0 (the exact minimum) and Node 24.

---

## 14. Out of scope for version 1

Changing email or password, password reset, refresh tokens, roles and admin users, rate limiting (429), CSRF tokens, CORS, ETags and conditional requests, GraphQL, WebSockets, file storage or download, real email, third-party login, more than one language, a database, deployment to a hosted server, and planted bugs.

---

## Appendix A: API and system messages

| ID | Message |
|---|---|
| A-11 | `Request body must be a JSON object.` |
| A-12 | `Content-Type must be application/json.` |
| A-13 | `Content-Type must be multipart/form-data.` |
| A-14 | `Request body is too large.` |
| A-15 | `The request could not be read.` |
| A-20 | `Route not found.` |
| A-21 | `Method not allowed.` |
| A-22 | `Something went wrong on the server.` |
| A-30 | `Name is required.` |
| A-31 | `Name must be 2 to 40 characters.` |
| A-32 | `Email is required.` |
| A-33 | `Email must be a valid email address.` |
| A-35 | `Password is required.` |
| A-36 | `Password must be 8 to 64 characters.` |
| A-37 | `An account with this email already exists.` |
| A-38 | `Provide a name to update.` |
| A-40 | `Incorrect email or password.` |
| A-41 | `Authentication required.` |
| A-42 | `Invalid token.` |
| A-43 | `Token has expired.` |
| A-50 | `Title is required.` |
| A-51 | `Title must be text.` |
| A-52 | `Title must be 100 characters or fewer.` |
| A-53 | `Description is required.` |
| A-54 | `Description must be text of 1000 characters or fewer.` |
| A-55 | `Category is required.` |
| A-56 | `Category must be Home, Work or Personal.` |
| A-57 | `Completed is required.` |
| A-58 | `Completed must be true or false.` |
| A-60 | `Note id must be a valid UUID.` |
| A-61 | `Note not found.` |
| A-62 | `Provide at least one field to update.` |
| A-70 | `Category must be Home, Work or Personal.` |
| A-71 | `Completed must be true or false.` |
| A-72 | `Archived must be true or false.` |
| A-73 | `Search must be 1 to 100 characters.` |
| A-74 | `Sort must be createdAt, -createdAt, title or -title.` |
| A-75 | `Page must be a whole number of 1 or more.` |
| A-76 | `Limit must be a whole number from 1 to 50.` |
| A-80 | `A file is required.` |
| A-81 | `File type must be text/plain, image/png or image/jpeg.` |
| A-82 | `File must be 100 KB or smaller.` |
| A-83 | `A note can have at most 3 attachments.` |
| INVALID_JSON | `Request body is not valid JSON.` (shape of 5.6) |
| S-01 | `Port <port> is already in use. Stop the other program or start NoteLab with --port.` |
| S-02 | `NoteLab could not start: <reason>` |
| S-03 | `Invalid value for --port: "<value>". Use a whole number from 1 to 65535.` |
| S-04 | `Invalid value for --auth-mode: "<value>". Use token or cookie.` |
| S-05 | `Invalid value for --token-ttl: "<value>". Use a whole number from 10 to 86400.` |
| S-06 | `Unknown option "<option>". Run notelab --help to see the options.` |

A-70 and A-71 have the same text as A-56 and A-58, because they describe the same rule for a query parameter. They keep separate IDs so they can change separately in a later major version.

## Appendix B: UI texts

| ID | Text |
|---|---|
| U-01 | `Log in to NoteLab` |
| U-02 | `Email` |
| U-03 | `Password` |
| U-04 | `Log in` |
| U-05 | `Create an account` |
| U-06 | `Incorrect email or password.` |
| U-07 | `Your session has expired. Please log in again.` |
| U-08 | `Account created. Please log in.` |
| U-10 | `Create your account` |
| U-11 | `Name` |
| U-12 | `Create account` |
| U-13 | `I already have an account` |
| U-20 | `Signed in as <name>` |
| U-21 | `Profile` |
| U-22 | `Log out` |
| U-23 | `My notes` |
| U-24 | `New note` |
| U-25 | `Title` |
| U-26 | `Description` |
| U-27 | `Category` |
| U-28 | `Add note` |
| U-29 | `Note added.` |
| U-30 | `Filters` |
| U-31 | `All` |
| U-32 | `Show completed` |
| U-33 | `Search` |
| U-34 | `Apply` |
| U-35 | `Completed` |
| U-36 | `Open` |
| U-37 | `Edit` |
| U-38 | `Delete` |
| U-39 | `Save` |
| U-40 | `Cancel` |
| U-41 | `Delete "<title>"?` |
| U-42 | `Yes, delete` |
| U-43 | `Keep it` |
| U-44 | `<n> notes` (for 2 or more) |
| U-45 | `1 note` |
| U-46 | `No notes` |
| U-47 | `Loading notes...` |
| U-48 | `You have no notes yet.` |
| U-49 | `No notes match your filters.` |
| U-50 | `Could not load notes. Try again.` |
| U-51 | `Try again` |
| U-52 | `Previous` |
| U-53 | `Next` |
| U-54 | `Page <page> of <pages>` |
| U-60 | `Completed: yes` |
| U-61 | `Completed: no` |
| U-62 | `Archived` |
| U-63 | `Archive` |
| U-64 | `Archive requested.` |
| U-65 | `Attachments` |
| U-66 | `File` |
| U-67 | `Upload` |
| U-68 | `No attachments yet.` |
| U-69 | `Back to my notes` |
| U-70 | `This note could not be found.` |
| U-71 | `Created` |
| U-72 | `Updated` |
| U-73 | `Description` |
| U-74 | `Category` |
| U-76 | `File name` |
| U-77 | `Size` |
| U-78 | `Type` |
| U-79 | `Uploaded` |
| U-80 | `Your profile` |
| U-81 | `Name` |
| U-82 | `Save name` |
| U-83 | `Name saved.` |
| U-84 | `Delete my account` |
| U-85 | `Delete your account and all your notes?` |
| U-86 | `Yes, delete my account` |
| U-87 | `Keep my account` |
| U-88 | `Loading note...` |
| U-89 | `Loading profile...` |
| U-90 | `Page not found` |
| U-91 | `This page does not exist.` |
| U-92 | `Log in - NoteLab` |
| U-93 | `Create account - NoteLab` |
| U-94 | `My notes - NoteLab` |
| U-95 | `Note - NoteLab` |
| U-96 | `Profile - NoteLab` |
| U-97 | `Page not found - NoteLab` |
| U-99 | `<n> bytes` |

## Appendix D: Behaviour details

Appendix D is part of the contract. Where it differs from an earlier section, Appendix D wins.

### D.1 Order of checks

One order for every route. The first check that fails gives the answer.

| Step | Check | Answer |
|---|---|---|
| 1 | The path exists, then the method is allowed | 404 A-20, then 405 A-21 |
| 2 | The caller is logged in | 401 A-41, A-42 or A-43 |
| 3 | The id in the path is a valid UUID | 400 A-60 |
| 4 | The content type is allowed | 415 A-12 or A-13 |
| 5 | The body is not too large | 413 A-14 |
| 6 | The body is valid JSON, and it is an object | `INVALID_JSON` or 400 A-11 |
| 7 | The fields are valid | 400 with `details`. For upload: A-80, then A-81, then A-82 |
| 8 | The note exists and belongs to the caller | 404 A-61 |
| 9 | The state allows the change | 409 A-37, or 400 A-83 |

The list query checks (A-70 to A-76) are step 7.

Section 8.3 still holds: a note that is not yours behaves exactly like a note that does not exist. A bad body on a missing note and a bad body on someone else's note give the same 400, so nothing is revealed.

**Tests.** Besides one test per error, the tests must send requests that break two or more rules at once and check that the error of the earlier step wins. At least: no login with a bad id; bad id with a bad body; wrong content type with a bad body; bad body on a missing note; bad body on another user's note; valid body on another user's note.

### D.2 `details`

`details` appears only for errors that come from the validation tables 7.4, 8.6 and 8.2. It does not appear for A-11, A-38, A-60, A-62 and A-80 to A-83.

### D.3 Small definitions

- **Valid email:** after trimming, at most 254 characters and it matches `^[^\s@]+@[^\s@]+\.[^\s@]+$`. The README and Swagger state this rule.
- **Missing** means the key is absent. A value of `null` or any non-text value counts as present and wrong: A-51 and A-54 for text fields, A-56 for category, A-58 for completed.
- **Query values** `page` and `limit` must match `^[1-9][0-9]*$`. A repeated query key gives the message of that parameter.
- **Ties** in a list follow the direction of the sort: with a descending sort, the higher sequence number comes first. Title sort and search compare lower-cased strings with `<`, with no locale.
- **Routing is case-sensitive and strict.** `/api/Notes` and `/api/notes/` give 404 A-20.
- **`/api/docs` and `/api/docs-json`** get the headers of 5.3, but an HTML page keeps its own `Content-Type`. They write no request log lines and accept only GET and HEAD. Other methods give 405.
- **Upload parts:** the first `file` part is used and any further parts are read and ignored. A file of 0 bytes is allowed. `filename` is the base name of what was sent. `mimeType` is the declared type without parameters, in lower case. No `file` part, or no filename, gives A-80.
- **`X-Request-Id`** is always a new UUID v4. A value sent by the client is ignored.
- **Credentials:** `Authorization: Bearer` works in both modes. The `notelab_session` cookie is read only in cookie mode, and the header wins when both are present.

### D.4 Cookie mode and expiry

In cookie mode the cookie lives exactly as long as the token, so a real browser stops sending it at the moment the token expires. The server then sees no token and answers A-41, not A-43. This is accepted. The README says so. Two checks change:

- The expiry redirect with `--token-ttl 10` is checked in token mode.
- A-43 in cookie mode is tested through the API by sending the expired token in the `Authorization` header.

### D.5 Command line

- `--help` prints exactly the text below and exits with code 0. `--version` prints the version number alone and exits with code 0.
- An unknown option stops the program with exit code 1 and prints S-06.
- `NOTELAB_QUIET` turns quiet mode on only when its value is exactly `true`. Every other value, such as `yes`, `1` or `TRUE`, means quiet mode is off. There is no error for them.
- An invalid value that came from an environment variable uses S-03 to S-05 as written, even though they name the command-line option.

```
Usage: notelab [options]

Options:
  --port <number>         Port to listen on (default 5600)
  --auth-mode <mode>      token or cookie (default token)
  --token-ttl <seconds>   Token life, 10 to 86400 (default 3600)
  --quiet                 Do not print request log lines
  --help                  Show this help
  --version               Show the version
```

### D.6 Broken HTTP and shutdown

- When Node rejects a request before any route runs (bad request line, header section too large), NoteLab answers **400** with the body of 5.4 (message A-15) and the headers of 5.3, using a new request id. This is the only place where no Nest code runs. 431 is never sent. The handler checks that the socket is still writable before it writes, and never writes to a destroyed socket. A test sends broken HTTP and checks the response.
- Windows cannot send a graceful stop signal to a child process. So the checks differ by system, and the difference is not hidden:

| System | Shutdown check |
|---|---|
| Linux and macOS | Automated. A signal is sent to the real process, and the test checks exit code 0 within 2 seconds, also with an open keep-alive connection |
| Windows | Automated test of the shutdown function in the same process. Ctrl+C is checked by hand |
| Package check on Windows | Checks that the package starts and that `/api/health` and `/login.html` answer. Ending the child process by force is not a proof of graceful shutdown, and the report does not call it one |

The package check in section 13 (step 6, exit code 0) applies as written on Linux and macOS, and as this table says on Windows.

### D.7 New messages and texts

S-06 is in Appendix A. U-71 to U-79, U-88 to U-97 and U-99 are in Appendix B. Every page title and every label has its own ID, so each can change separately in a later major version.
