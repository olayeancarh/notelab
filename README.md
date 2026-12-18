# NoteLab

NoteLab is a small notes application with a REST API and a plain web interface. It is built to be the application under test when you learn API testing with Playwright and TypeScript. It runs on your own computer, keeps everything in memory and needs no internet connection.

NoteLab is a practice app for local use. It must not hold real data: do not put real passwords, personal notes or anything private in it, and do not expose it to a network.

## Status

Version 1.0 is still being finished and is not on npm yet. For now, run it from source as shown below. When the package is published, `npx notelab` will start it with no setup.

## Requirements

Node.js 22.12.0 or later.

## Run from source

```
git clone https://github.com/olayeancarh/notelab.git
cd notelab
npm ci --ignore-scripts
npm run build
npm start
```

NoteLab prints four lines and then listens on `http://127.0.0.1:5600`. Open that address in a browser. Press Ctrl+C to stop it.

The flag `--ignore-scripts` is on purpose. One development tool (the Swagger UI package) has an install script that sends usage statistics. NoteLab itself does not need it.

## What you get

- A web interface to register, log in and manage notes: `http://127.0.0.1:5600`
- API documentation you can try in the browser: `http://127.0.0.1:5600/api/docs`
- A health check: `http://127.0.0.1:5600/api/health`
- A demo user with three notes: email `demo@notelab.test`, password `demo-pass-123`

The demo user is shared by everything that runs against the same server. If a test changes data, register a new user for it.

## Options

| Option | Environment variable | Default | Meaning |
|---|---|---|---|
| `--port <n>` | `NOTELAB_PORT` | `5600` | Port. The host is always `127.0.0.1` |
| `--auth-mode <token\|cookie>` | `NOTELAB_AUTH_MODE` | `token` | How login works |
| `--token-ttl <seconds>` | `NOTELAB_TOKEN_TTL` | `3600` | How long a login lasts, 10 to 86400 |
| `--quiet` | `NOTELAB_QUIET=true` | off | Print no request log lines |
| `--help` | | | Show the options |
| `--version` | | | Show the version |

An option on the command line wins over its environment variable.

## Two login modes

- **Token mode (default).** Login returns a token in the response body. Send it as `Authorization: Bearer <token>`. The web interface keeps it in local storage under `notelab.token`.
- **Cookie mode.** Login returns no token. The server sets a cookie named `notelab_session`, and the browser sends it back by itself.

The mode is chosen when the server starts. To compare both, start two servers on two ports.

Local storage belongs to one origin. `http://127.0.0.1:5600` and `http://localhost:5600` are different origins, so a login saved for one is not seen by the other. Always use `127.0.0.1`.

## Things that are different on purpose

- **Another user's note gives 404, not 403.** The API does not reveal that a note exists if it is not yours. Some APIs use 403 instead.
- **Malformed JSON has its own error shape.** It returns `{ "code": "INVALID_JSON", "message": "..." }`. All other errors share one common shape. Real APIs are not always consistent, and tests should allow for that.
- **Everything is lost when you stop the server.** There is no database.
- **There are no random delays or random failures.** The same request on the same data always gives the same answer.

NoteLab is for local practice and is not hardened for public hosting.

## The contract

`docs/CONTRACT.md` describes every route, status code, header, message and screen text. Rule IDs such as `R-AUTH-02` and message IDs such as `A-40` come from there, and the tests are named with them.

## Tests

```
npm test
```

## Troubleshooting

- **Port already in use.** Start NoteLab with `--port 5601`, or stop the other program.
- **Node version error.** Check `node --version`. It must be 22.12.0 or later.
- **A login disappears.** Check that you always use the same address, `127.0.0.1`, and that the server was not restarted.

## Licence

MIT. See `LICENSE`.
