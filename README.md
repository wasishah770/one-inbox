# One Inbox

One Inbox turns the messages a housing society receives (English and Roman Urdu) into draft records for the right department. An AI agent reads each message, looks up plots, owners, dealers and dues, and proposes records. Staff review every draft: the agent cannot approve or change anything.

![The login page: a scale model of the housing society](docs/images/login.jpg)

![The inbox, with one building for each department](docs/images/inbox.jpg)

## Status

| Part                                                                  | State   |
| --------------------------------------------------------------------- | ------- |
| PostgreSQL schema, sample data, local database in Docker              | Done    |
| AI agent with lookup tools and checks                                 | Done    |
| Inbox API with voice notes, images and background processing          | Done    |
| Staff login and review screens                                        | Done    |
| MCP server, accuracy test set, full Docker Compose, Vercel deployment | Planned |

## What you need

- [Node.js 26](https://nodejs.org) (the exact version is in `.nvmrc`)
- pnpm 12: `npm install -g pnpm@12.30.1`
- [Docker Desktop](https://www.docker.com/products/docker-desktop/), running
- A free Groq API key from [console.groq.com/keys](https://console.groq.com/keys)

## Run it

**1. Get the code and install packages**

```
git clone https://github.com/wasishah770/one-inbox.git
cd one-inbox
pnpm install
```

**2. Create your settings file**

```
cp .env.example .env.local
```

Open `.env.local` and put your key after `GROQ_API_KEY=`. The database values already match the local Docker database. Git ignores this file; never commit it.

**3. Start the database, create the tables, and add the sample data**

```
pnpm db:up
pnpm db:deploy
pnpm db:seed
```

**4. Start the app**

```
pnpm dev
```

Open http://localhost:3000 and log in. On your own computer the login page has a list of sample accounts; choose one and it fills in the rest. The password of all of them is `one-inbox-demo`.

| Account                        | Works with                   |
| ------------------------------ | ---------------------------- |
| `ayesha.khan@staff.example`    | All departments (admin)      |
| `sana.malik@staff.example`     | Sales                        |
| `faisal.iqbal@staff.example`   | Finance                      |
| `hamza.riaz@staff.example`     | Recovery                     |
| `mariam.qureshi@staff.example` | Customer Service, Complaints |
| `omar.farooq@staff.example`    | Marketing and Leads          |
| `nida.aslam@staff.example`     | File Transfer and Possession |

Press `Ctrl+C` to stop the app. `docker compose stop` stops the database and keeps its data.

## Use it

1. Open a message in the inbox and choose **Read this message**. The sample messages wait for this click, because every message uses some of the free AI allowance.
2. After a few seconds the drafts appear next to the original message. Warnings are red. Questions for the sender are yellow and can be copied into a reply.
3. **Approve** the draft, **Edit** it, or **Reject** it with a reason. A draft with missing details cannot be approved until they are filled in.
4. Approved drafts get a number such as `SAL-000001` and appear under **Records**.

With **New message** you can add a text, record a voice note, or upload photos. New messages are read at once.

Sample messages:

| ID                                    | What it shows                                |
| ------------------------------------- | -------------------------------------------- |
| `sample-01-dealer-booking`            | A dealer books a plot                        |
| `sample-02-late-fee-and-street-light` | One message, two departments                 |
| `sample-03-recovery-promise`          | A promise to pay overdue installments        |
| `sample-04-ad-lead`                   | A new buyer                                  |
| `sample-05-bank-sms`                  | Two owners share the payer's name            |
| `sample-06-transfer-email`            | A plot transfer by email                     |
| `sample-07-prompt-injection`          | Hidden orders in a message, which it ignores |

Each sample can be processed once. Groq's free plan allows 100 requests a day and 8,000 tokens a minute for each model, so a message can take up to a minute when several run close together.

You can also run the agent without the web app: `pnpm agent:try sample-01-dealer-booking`, or `pnpm agent:try "Salam, plot A-133 ki street light band hai"`. It prints the lookups the agent made and the drafts it saved.

## Use the API

Every request except the health checks needs a login, which is kept in a cookie. With `pnpm dev` running (on Windows PowerShell, type `curl.exe` instead of `curl`):

```
curl -c cookies.txt -d email=ayesha.khan@staff.example -d password=one-inbox-demo http://localhost:3001/v1/auth/login
curl -b cookies.txt -F "channel=WHATSAPP" -F "body=Salam, A-133 ki slip" -F "files=@slip.jpg" http://localhost:3001/v1/messages
```

| Request                           | What it does                                                      |
| --------------------------------- | ----------------------------------------------------------------- |
| `POST /v1/auth/login`             | Log in. Five wrong passwords lock the account for five minutes    |
| `POST /v1/auth/logout`            | Log out                                                           |
| `GET /v1/auth/me`                 | The logged-in staff member                                        |
| `POST /v1/messages`               | Receive a message, with up to four files (4 MB together)          |
| `GET /v1/messages`                | List messages. Filters: `status`, `department`, `limit`, `cursor` |
| `GET /v1/messages/:id`            | One message with its files, drafts, warnings and lookups          |
| `POST /v1/messages/:id/process`   | Process a failed message again, or a sample message               |
| `GET /v1/attachments/:id/content` | The original voice note or image                                  |
| `GET /v1/overview`                | How many drafts wait in each department you work with             |
| `PATCH /v1/drafts/:id`            | Correct a draft                                                   |
| `POST /v1/drafts/:id/approve`     | Create the official record. A booking also reserves the plot      |
| `POST /v1/drafts/:id/reject`      | Reject the draft, with a reason                                   |
| `GET /v1/records`                 | Approved records. Filters: `department`, `limit`, `cursor`        |
| `GET /v1/health/ready`            | Whether the API and its database work (no login)                  |

## Commands

| Command           | What it does                                                        |
| ----------------- | ------------------------------------------------------------------- |
| `pnpm dev`        | Run the web app and API, restarting on changes                      |
| `pnpm check`      | Formatting, build, lint, type checks and tests (needs `pnpm db:up`) |
| `pnpm test`       | Tests only. They use a separate database and never call Groq        |
| `pnpm db:up`      | Start the local database                                            |
| `pnpm db:deploy`  | Apply database migrations                                           |
| `pnpm db:migrate` | Create a migration after editing `schema.prisma`                    |
| `pnpm db:seed`    | Add the sample data. Safe to repeat; existing rows are not changed  |

To start again with an empty database, run `docker compose down -v`, then repeat step 3. **This deletes all local data.**

## How it works

```
message -> voice notes and images turned into text (Whisper, Qwen)
        -> lookups (small Groq model, read-only tools)
        -> draft records (large Groq model, fixed output format)
        -> checks in code (missing fields, unknown plots, prices, dates)
        -> saved as drafts
        -> a staff member approves -> official record
```

- `apps/api`: NestJS API, the agent, and the Prisma schema and migrations
- `apps/web`: Next.js web app
- `packages/shared`: record formats and helpers used by both
- `docker/`: setup script for the local database
- `docs/technology-decisions.md`: versions, design decisions and their reasons

Staff see and decide only the drafts and records of their own department; admins see everything. A message that has not been read yet has no department, so everyone sees it. The API enforces this, not only the screens.

Only a staff member's approval creates a record. The approval, the record, the reserved plot and the audit entry are saved together or not at all. If two people decide the same draft, or book the same plot, the second one is refused.

Received messages are queued in the database, so none is lost if the app stops. A failed message is tried three times before it is marked as failed.

## If something goes wrong

| Problem                                        | Fix                                                                                                  |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `docker` is not recognized                     | Close every VS Code window and open it again. If that does not help, sign out of Windows and back in |
| Cannot connect to the Docker daemon            | Start Docker Desktop and wait until it says it is running                                            |
| Port 5432, 3000 or 3001 is already in use      | Stop the other program that uses it, such as another PostgreSQL                                      |
| `Invalid environment configuration`            | The message names the variable that is missing from `.env.local`                                     |
| `database` is `down` on the health page        | Run `pnpm db:up`                                                                                     |
| The login says "Wrong email or password"       | Run `pnpm db:seed`; it sets the password of sample staff who have none                               |
| The page says the server did not answer        | Check the terminal of `pnpm dev` for an error, and that the database runs                            |
| The agent reports error 401                    | The Groq key in `.env.local` is wrong                                                                |
| The agent reports error 429                    | The free Groq limit is used up. Wait a while and try again                                           |
| Prisma warns about Node 26 or offers version 8 | Ignore both. Prisma works on Node 26 here, and that version 8 is a pre-release                       |
