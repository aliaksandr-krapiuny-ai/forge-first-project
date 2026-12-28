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

5. Open <http://localhost:3000> in Chrome, Edge, Firefox or Safari on a computer.
   The game is played with the keyboard; a window of 1280×720 or more shows it without scrolling.

Stop the server with `Ctrl+C`. Run only one of `npm start`, `npm run dev` or `npm run setup` at a time:
they share the database folder.

After you pull changes, run `npm install` and `npm run setup` again.

## Play

<http://localhost:3000/play> needs no account; the Login page links to it with **Play now**. Enter a
nickname (up to 16 characters, kept while the browser tab stays open), pick a start Level from 1 to 30
and start a Christmas run.

| Key            | Action               |
| -------------- | -------------------- |
| ← → or A D     | Move                 |
| Space          | Fire (hold to repeat) |
| P or Esc       | Pause and resume     |
| M, S, N        | Mute all, effects, music |

The first Run of each holiday opens with **How to play**. Pause also has **Quit** and the Music and
Sound effects volumes, and every resume counts down 3, 2, 1. The Run pauses by itself when the tab
loses focus.

A finished or quit Run is saved and listed under **Your results**. Until the server does this, a
stand-in keeps Best Scores and results for the browser tab only (`apps/game/src/play/saves.ts`). While
offline a save is retried, and leaving the page warns first. A Run left mid-play is not saved.

The rules are in `apps/game/src/play/rules.ts`, the looks of a holiday in `apps/game/src/play/skins`,
and the formations, Cover Shields, enemy types, points and Levels in `packages/game-data/src/data`.
`/play?timing=1` logs the frame rate and the time from a key press to its frame in the browser console.

## Accounts

A visitor registers with an email, a password and a Display Name, or logs in; every other page needs a
session. Accounts and sessions are kept in the local database. The session cookie
ends when the browser closes. Passwords are stored only as Argon2id hashes.

Every `/api` route needs a session unless it is declared public (`config: { public: true }`), and a
request whose `Origin` is another site is rejected. Other API modules get the logged-in Player from
`currentPlayer(request)` in `apps/api/src/auth`.

Registration needs two confirmations: that the visitor is 16 or older, and that they accept the Terms
of Use and Privacy Notice. Each new Account gets a row in the `acceptances` table with the accepted
version (`LEGAL_VERSION` in `packages/shared`) and the time, written in the same transaction as the
Account. The row is deleted with its Account.

Mode Select has an **Account** menu with the Display Name, the contact for a copy of your data, the
legal links and **Log out**.

### Accounts from before the confirmations

Accounts created before this change have no acceptance record. They are not deleted automatically and
can still log in. To remove them, delete the whole game database: stop the server, delete the database
folder (`data/db`, or what `DATABASE_DIR` in `.env` says) and run `npm run setup`. This removes every
Account and session. The saved emails hold addresses too; delete the mail folder
(`data/mail`, or what `MAIL_DIR` says) if wanted.

## Privacy Notice and Terms of Use

`/privacy` and `/terms` need no session and open in a new tab from the Login page, the Registration
form and the Account menu. The texts are in `apps/game/src/pages/legal.ts`. They are **drafts, not yet
reviewed by legal**, and say that all Release 1 data is deleted when the MVP ends. When a text changes
in substance, raise `LEGAL_VERSION`.

The Admin contact, `privacy-admin@example.com`, is a **placeholder** (`ADMIN_CONTACT` in
`packages/shared`). Replace it with a real address before anyone is asked to write to it.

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
| `packages/game-data` | Game data: JSON catalogs and their schema |
