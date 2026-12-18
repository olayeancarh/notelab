# API examples

One example for each group of routes (system, auth in token mode, auth in cookie mode, users, notes), each with an error answer, written as `curl` commands. Every example here is run against a real server by `npm run check:examples`, which compares the status code and the shape of the body (the same keys and the same kinds of value). Ids, times and tokens differ on every run.

## Before you start

Start NoteLab in token mode, and a second copy in cookie mode:

```
npx notelab --port 5600
npx notelab --port 5601 --auth-mode cookie
```

Some examples use a value from an earlier answer. They write it as `$TOKEN` or `$NOTE_ID`. In a shell, set the variable first, for example `TOKEN=<the token from the login answer>`. The examples register `ada@example.test` and `grace@example.test`. Run them against a fresh server, because an email can be registered only once.

Every error has the same body: `statusCode`, `error`, `message` and `requestId`. Errors about the fields of a request also have `details`, a list of `field` and `message`. The only exception is malformed JSON, which answers `{ "code": "INVALID_JSON", "message": "..." }`.

## System

<!-- mode: token -->

### Health

```bash
curl -s http://127.0.0.1:5600/api/health
```

Response `200`:

```json
{ "name": "NoteLab", "status": "ok", "version": "1.0.0", "authMode": "token", "tokenTtlSeconds": 3600 }
```

### A route that does not exist

```bash
curl -s http://127.0.0.1:5600/api/nothing-here
```

Response `404`:

```json
{
  "statusCode": 404,
  "error": "Not Found",
  "message": "Route not found.",
  "requestId": "8a1f0c52-5a46-4d2f-9d7e-3d1c2b7e9a10"
}
```

## Auth in token mode

### Register

```bash
curl -s -X POST http://127.0.0.1:5600/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Ada","email":"ada@example.test","password":"secret-pass-1"}'
```

Response `201`:

```json
{
  "id": "4e1b0852-d41f-4aa9-a1cc-814fa218b91a",
  "name": "Ada",
  "email": "ada@example.test",
  "createdAt": "2026-12-18T02:16:48.907Z"
}
```

### Log in

The answer holds a token. Send it as `Authorization: Bearer <token>`.

```bash
curl -s -X POST http://127.0.0.1:5600/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"ada@example.test","password":"secret-pass-1"}'
```

Response `200`:

```json
{
  "token": "6ERYhYibA7Q0srritFJOBcW63Dmqf-sAImD2LAakYCQ",
  "expiresAt": "2026-12-18T03:16:49.105Z",
  "user": {
    "id": "4e1b0852-d41f-4aa9-a1cc-814fa218b91a",
    "name": "Ada",
    "email": "ada@example.test",
    "createdAt": "2026-12-18T02:16:48.907Z"
  }
}
```

<!-- save: TOKEN=token -->

### Log in with a wrong password

```bash
curl -s -X POST http://127.0.0.1:5600/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"ada@example.test","password":"wrong-password"}'
```

Response `401`:

```json
{
  "statusCode": 401,
  "error": "Unauthorized",
  "message": "Incorrect email or password.",
  "requestId": "dcbc5139-d280-4fdf-a4ac-1ace5637c92c"
}
```

### Log in with a form

Login also accepts form fields.

```bash
curl -s -X POST http://127.0.0.1:5600/api/auth/login \
  -d "email=ada@example.test&password=secret-pass-1"
```

Response `200`:

```json
{
  "token": "Qm0Zr3x7Yt1uPzE8cVn4kLw9sJh2bGd5aFo6iRtUyXe",
  "expiresAt": "2026-12-18T03:16:49.105Z",
  "user": {
    "id": "4e1b0852-d41f-4aa9-a1cc-814fa218b91a",
    "name": "Ada",
    "email": "ada@example.test",
    "createdAt": "2026-12-18T02:16:48.907Z"
  }
}
```

<!-- save: SECOND_TOKEN=token -->

### Log out

```bash
curl -s -X POST http://127.0.0.1:5600/api/auth/logout \
  -H "Authorization: Bearer $SECOND_TOKEN"
```

Response `204`, with no body.

## Auth in cookie mode

<!-- mode: cookie -->

In cookie mode the login answer has no token. The server sets the cookie `notelab_session`, and `curl` keeps it in the file `cookies.txt`.

### Register

```bash
curl -s -X POST http://127.0.0.1:5601/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Grace","email":"grace@example.test","password":"secret-pass-1"}'
```

Response `201`:

```json
{
  "id": "7d3f2a64-0b0e-4c7e-a0c8-5a1d3b9f2e11",
  "name": "Grace",
  "email": "grace@example.test",
  "createdAt": "2026-12-18T02:16:48.907Z"
}
```

### Log in

```bash
curl -s -c cookies.txt -X POST http://127.0.0.1:5601/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"grace@example.test","password":"secret-pass-1"}'
```

Response `200`:

```json
{
  "expiresAt": "2026-12-18T03:16:49.105Z",
  "user": {
    "id": "7d3f2a64-0b0e-4c7e-a0c8-5a1d3b9f2e11",
    "name": "Grace",
    "email": "grace@example.test",
    "createdAt": "2026-12-18T02:16:48.907Z"
  }
}
```

### Read the profile with the cookie

```bash
curl -s -b cookies.txt http://127.0.0.1:5601/api/users/me
```

Response `200`:

```json
{
  "id": "7d3f2a64-0b0e-4c7e-a0c8-5a1d3b9f2e11",
  "name": "Grace",
  "email": "grace@example.test",
  "createdAt": "2026-12-18T02:16:48.907Z"
}
```

### Log out

```bash
curl -s -b cookies.txt -c cookies.txt -X POST http://127.0.0.1:5601/api/auth/logout
```

Response `204`, with no body.

### The same request without a login

```bash
curl -s http://127.0.0.1:5601/api/users/me
```

Response `401`:

```json
{
  "statusCode": 401,
  "error": "Unauthorized",
  "message": "Authentication is required.",
  "requestId": "0e7c9a3b-6a6f-4a52-8d0b-9f6f7a1c2d33"
}
```

## Users

<!-- mode: token -->

### Read your profile

```bash
curl -s http://127.0.0.1:5600/api/users/me \
  -H "Authorization: Bearer $TOKEN"
```

Response `200`:

```json
{
  "id": "4e1b0852-d41f-4aa9-a1cc-814fa218b91a",
  "name": "Ada",
  "email": "ada@example.test",
  "createdAt": "2026-12-18T02:16:48.907Z"
}
```

### Change your name

```bash
curl -s -X PATCH http://127.0.0.1:5600/api/users/me \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Ada Lovelace"}'
```

Response `200`:

```json
{
  "id": "4e1b0852-d41f-4aa9-a1cc-814fa218b91a",
  "name": "Ada Lovelace",
  "email": "ada@example.test",
  "createdAt": "2026-12-18T02:16:48.907Z"
}
```

### A name that is too short

```bash
curl -s -X PATCH http://127.0.0.1:5600/api/users/me \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"A"}'
```

Response `400`:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Name must be 2 to 40 characters.",
  "requestId": "5b0d1e22-2f3a-4c6b-8f07-1d9e8c7b6a55",
  "details": [{ "field": "name", "message": "Name must be 2 to 40 characters." }]
}
```

### Delete your account

This removes the user and all of the user's notes. The example uses a separate user, so the notes below keep working.

```bash
curl -s -X POST http://127.0.0.1:5600/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Temporary","email":"temporary@example.test","password":"secret-pass-1"}'
```

Response `201`:

```json
{
  "id": "9c2e4b10-7f3a-4d5e-b6a1-2c8d0e1f3a44",
  "name": "Temporary",
  "email": "temporary@example.test",
  "createdAt": "2026-12-18T02:16:48.907Z"
}
```

```bash
curl -s -X POST http://127.0.0.1:5600/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"temporary@example.test","password":"secret-pass-1"}'
```

Response `200`:

```json
{
  "token": "Tt1uPzE8cVn4kLw9sJh2bGd5aFo6iRtUyXeQm0Zr3x7",
  "expiresAt": "2026-12-18T03:16:49.105Z",
  "user": {
    "id": "9c2e4b10-7f3a-4d5e-b6a1-2c8d0e1f3a44",
    "name": "Temporary",
    "email": "temporary@example.test",
    "createdAt": "2026-12-18T02:16:48.907Z"
  }
}
```

<!-- save: TEMPORARY_TOKEN=token -->

```bash
curl -s -X DELETE http://127.0.0.1:5600/api/users/me \
  -H "Authorization: Bearer $TEMPORARY_TOKEN"
```

Response `204`, with no body.

## Notes

### Create a note

The answer has a `Location` header with the address of the new note.

```bash
curl -s -X POST http://127.0.0.1:5600/api/notes \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Buy milk","description":"2 litres","category":"Home"}'
```

Response `201`:

```json
{
  "id": "1746d639-d0b7-4d9a-b767-41c3c4320989",
  "title": "Buy milk",
  "description": "2 litres",
  "category": "Home",
  "completed": false,
  "archived": false,
  "attachments": [],
  "createdAt": "2026-12-18T02:16:49.714Z",
  "updatedAt": "2026-12-18T02:16:49.714Z"
}
```

<!-- save: NOTE_ID=id -->

### Create a note with a missing title

The answer lists every field that is wrong. Here the title is missing.

```bash
curl -s -X POST http://127.0.0.1:5600/api/notes \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"description":"no title","category":"Home"}'
```

Response `400`:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Title is required.",
  "requestId": "3f6a9d41-8c2b-4e07-9a15-6b7c8d9e0f12",
  "details": [{ "field": "title", "message": "Title is required." }]
}
```

### List notes with paging

`page` starts at 1. `limit` is the page size. The answer says how many notes match in total.

```bash
curl -s "http://127.0.0.1:5600/api/notes?page=1&limit=5&sort=title&order=asc" \
  -H "Authorization: Bearer $TOKEN"
```

Response `200`:

```json
{
  "items": [
    {
      "id": "1746d639-d0b7-4d9a-b767-41c3c4320989",
      "title": "Buy milk",
      "description": "2 litres",
      "category": "Home",
      "completed": false,
      "archived": false,
      "attachments": [],
      "createdAt": "2026-12-18T02:16:49.714Z",
      "updatedAt": "2026-12-18T02:16:49.714Z"
    }
  ],
  "page": 1,
  "limit": 5,
  "total": 1
}
```

### Read a note

```bash
curl -s http://127.0.0.1:5600/api/notes/$NOTE_ID \
  -H "Authorization: Bearer $TOKEN"
```

Response `200`:

```json
{
  "id": "1746d639-d0b7-4d9a-b767-41c3c4320989",
  "title": "Buy milk",
  "description": "2 litres",
  "category": "Home",
  "completed": false,
  "archived": false,
  "attachments": [],
  "createdAt": "2026-12-18T02:16:49.714Z",
  "updatedAt": "2026-12-18T02:16:49.714Z"
}
```

### Replace a note

`PUT` sends every field.

```bash
curl -s -X PUT http://127.0.0.1:5600/api/notes/$NOTE_ID \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Buy oat milk","description":"3 litres","category":"Home","completed":false}'
```

Response `200`:

```json
{
  "id": "1746d639-d0b7-4d9a-b767-41c3c4320989",
  "title": "Buy oat milk",
  "description": "3 litres",
  "category": "Home",
  "completed": false,
  "archived": false,
  "attachments": [],
  "createdAt": "2026-12-18T02:16:49.714Z",
  "updatedAt": "2026-12-18T02:16:50.100Z"
}
```

### Change one field

`PATCH` sends only the fields that change.

```bash
curl -s -X PATCH http://127.0.0.1:5600/api/notes/$NOTE_ID \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"completed":true}'
```

Response `200`:

```json
{
  "id": "1746d639-d0b7-4d9a-b767-41c3c4320989",
  "title": "Buy oat milk",
  "description": "3 litres",
  "category": "Home",
  "completed": true,
  "archived": false,
  "attachments": [],
  "createdAt": "2026-12-18T02:16:49.714Z",
  "updatedAt": "2026-12-18T02:16:50.200Z"
}
```

### Delete a note

```bash
curl -s -X DELETE http://127.0.0.1:5600/api/notes/$NOTE_ID \
  -H "Authorization: Bearer $TOKEN"
```

Response `204`, with no body.

### Read a note that is gone

The same answer is given for a note that never existed and for a note that belongs to someone else.

```bash
curl -s http://127.0.0.1:5600/api/notes/$NOTE_ID \
  -H "Authorization: Bearer $TOKEN"
```

Response `404`:

```json
{
  "statusCode": 404,
  "error": "Not Found",
  "message": "Note not found.",
  "requestId": "c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f"
}
```
