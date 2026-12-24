# Vention Holiday Invaders

A desktop-browser holiday shooter. Release 1 runs locally on one machine.

## Set up and run

Node.js is the only tool you install by hand. No Docker, database server or mail server is needed.

1. Install **Node.js 24.19.0** (exactly this version) from <https://nodejs.org/dist/v24.19.0/>,
   or with a version manager that reads `.nvmrc`. Check it with `node --version`.
2. In the repository folder, install the dependencies:

   ```
   npm install
   ```

3. Prepare the database and the configuration file:

   ```
   npm run setup
   ```

4. Start the game:

   ```
   npm start
   ```

5. Open <http://localhost:3000> in Chrome, Edge, Firefox or Safari, in a window of at least 1280×720.

Stop the server with `Ctrl+C`. Run only one of `npm start`, `npm run dev` or `npm run setup` at a time:
they share the database folder.

After you pull changes, run `npm install` and `npm run setup` again.

## Accounts

A visitor registers with an email, a password and a Display Name, or logs in; every other page needs a
session. Accounts and sessions are kept in the local database. The session cookie
ends when the browser closes. Passwords are stored only as Argon2id hashes.

Every `/api` route needs a session unless it is declared public (`config: { public: true }`), and a
request whose `Origin` is another site is rejected. Other API modules get the logged-in Player from
`currentPlayer(request)` in `apps/api/src/auth`.

## Email: the test inbox

No email leaves the computer. Each message is saved as an `.eml` file in the mail folder (`data/mail`
unless `MAIL_DIR` says otherwise). Open the newest file in a text editor. The link of a verification
email is also printed to the server console; the link of a reset email is in its file only.

Registering sends a verification link. It works once, for 24 hours. Until the Account is verified,
Mode Select shows a banner with **Resend email**, usable once every 60 seconds.

**Forgot password?** on the Login page sends a reset link to an existing Account. It works once, for
60 minutes. Setting a new password logs the Player in, verifies the Account and ends its other
sessions. The reset link is never printed to the console or written to the server log.

## Configuration

`npm run setup` copies `.env.example` to `.env` and never overwrites an existing `.env`.
Change addresses and folders there, or set environment variables, which win over `.env`.
`.env` and the `data/` folder are not committed.

| Setting         | Meaning                                  | When left out                                     |
| --------------- | ---------------------------------------- | ------------------------------------------------- |
| `MAIL_DELIVERY` | How email is delivered; only `folder`    | `folder`                                          |
| `MAIL_DIR`      | Folder of the saved emails               | `data/mail`                                       |
| `APP_URL`       | Base address of the links in emails      | `http://HOST:PORT`; with `npm run dev`, `DEV_PORT` |

## Development

| Command          | What it does                                                                     |
| ---------------- | -------------------------------------------------------------------------------- |
| `npm run dev`    | API and Vite development server with reload, at <http://localhost:5173>          |
| `npm test`       | Automated tests. They use their own temporary databases, never the game database |
| `npm run build`  | Type check and build of the game                                                 |
| `npm run test:e2e` | Browser tests against a temporary server on port 3199 (`E2E_PORT`). Needs Google Chrome |

After a change to `apps/api/src/db/schema.ts`, create a migration with
`npm run db:generate -w @holiday-invaders/api`.

## Layout

| Folder               | Content                                  |
| -------------------- | ---------------------------------------- |
| `apps/game`          | Game web app (React, Vite)               |
| `apps/admin`         | Admin web app (placeholder)              |
| `apps/api`           | API (Fastify, Drizzle, PGlite)           |
| `packages/shared`    | Types and schemas shared by the API and the web apps |
| `packages/game-data` | Game data (placeholder)                  |
