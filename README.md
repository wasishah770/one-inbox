# One Inbox

One Inbox turns the messages a housing society receives (English and Roman Urdu) into draft records for the right department. An AI agent reads each message, looks up plots, owners, dealers and dues, and proposes records. Staff review every draft: the agent cannot approve or change anything.

![The login page: a scale model of the housing society](docs/images/login.jpg)

![The inbox: the departments with their waiting letters, and a table of messages](docs/images/inbox.jpg)

![The chat: a sender asks about a late fee, and the app asks for the missing plot number](docs/images/chat.jpg)

**Live demo**

- Senders: https://one-inbox-web-ecru.vercel.app/send (no login)
- Staff: https://one-inbox-web-ecru.vercel.app (ask the owner of this repository for the password)

## The task, and where to see it

| Asked for                                        | Where                                                                                  |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Text, voice notes and images in one inbox        | The chat at `/send`, or **New message** in the inbox                                   |
| Each message becomes records for six departments | `sample-02` becomes two records for two departments                                    |
| A question instead of a guess                    | Leave out the plot number in the chat                                                  |
| Staff review, correct and confirm                | Any message in the inbox. Nothing becomes a record without **Approve**                 |
| Lookup tools for the agent                       | **History and sources** below a message                                                |
| Not fooled by hidden instructions                | `sample-07-prompt-injection`                                                           |
| The same tools as an MCP server                  | [Connect another AI application](#connect-another-ai-application-mcp)                  |
| Test messages with expected results              | [Measure the accuracy](#measure-the-accuracy) and [docs/accuracy.md](docs/accuracy.md) |
| Technology decisions and their reasons           | [docs/technology-decisions.md](docs/technology-decisions.md)                           |

## Status

| Part                                                         | State |
| ------------------------------------------------------------ | ----- |
| PostgreSQL schema, sample data, local database in Docker     | Done  |
| AI agent with lookup tools and checks                        | Done  |
| Inbox API with voice notes, images and background processing | Done  |
| Staff accounts, login, review screens and records            | Done  |
| MCP server for other AI applications                         | Done  |
| Page where senders write and answer the follow-up questions  | Done  |
| Accuracy test set                                            | Done  |
| Full Docker Compose for local runs                           | Done  |
| Online on Vercel                                             | Done  |

## What you need

- [Node.js 26](https://nodejs.org) (the exact version is in `.nvmrc`)
- pnpm 12: `npm install -g pnpm@12.30.1`
- [Docker Desktop](https://www.docker.com/products/docker-desktop/), running
- A free Groq API key from [console.groq.com/keys](https://console.groq.com/keys)

## Run it with Docker

This starts the database, the API and the web app with one command. You need only Docker Desktop and the Groq key.

```
git clone https://github.com/wasishah770/one-inbox.git
cd one-inbox
cp .env.example .env.local
```

Open `.env.local`, put your key after `GROQ_API_KEY=`, and run:

```
docker compose up --build
```

The first start downloads and builds everything, which takes several minutes. The app is ready at http://localhost:3000 when the terminal shows `web-1 ... Ready`. Log in as `ayesha.khan@staff.example` with the password `one-inbox-demo`; the other accounts are listed below.

Press `Ctrl+C` to stop. `docker compose down` removes the containers and keeps the data. If port 3000, 3001 or 5432 is in use, choose others with `WEB_PORT`, `API_PORT` and `DB_PORT`, for example in a file named `.env` next to `docker-compose.yml`.

## Run it for development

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

1. **Read:** press **Read new messages with AI**. Only the sample messages wait for this click, because every message uses some of the free AI allowance. Messages you add yourself are read at once.
2. **Check:** open a message. The original is on the left, the prepared record on the right.
3. **Decide:** press **Approve**, **Edit** or **Reject**. An approved record gets a number such as `SAL-000001` and appears under **Records**, where you mark it as done.

An admin sees a building for each department, with a pile of letters for the drafts that wait there. Click a building to see only its messages. Other staff see their own building. Every table shows ten rows a page.

With **New message** you can add a text, record a voice note, or upload photos.

**See both sides of a conversation**

No WhatsApp, SMS or email account is connected. Instead, senders have their own chat at `/send`, which works like a messaging app and needs no login:

1. Open `/send` in one window and the inbox in another. Both work in the same browser.
2. Enter a name and a mobile number, and press **Start chat**. Then write as a resident, for example "Salam, maine 5 Dec ko installment jama karwa di thi phir bhi late fee lagi hai."
3. The plot is missing, so the chat asks "Plot number kya hai?" instead of guessing. Answer "A-133". An answer can also be a voice note or a photo.
4. The inbox shows the message with the question, the answer, and the completed draft. **Approve** it, and the sender sees the number of the record.

The sender never sees a draft, or anything the AI looked up. An answer that does not help goes to staff; the page does not ask the same question twice.

| Situation                                  | What to do                                                                                                                                                           |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Details are missing                        | On the sender page the AI asks by itself. For other messages, copy the questions, send them to the sender, and paste the answer. The AI fills only the empty details |
| The AI could not read a message            | **Try again**, or **Fill it in by hand**                                                                                                                             |
| "The free AI requests are used up for now" | Nothing is broken. The messages are saved, and the AI reads them when someone opens the inbox after the time shown. Or **Fill it in by hand**                        |
| The AI overlooked something                | **Add another record**                                                                                                                                               |
| It belongs to another department           | **Edit** it and change the type                                                                                                                                      |
| The message needs no record                | **No record needed**                                                                                                                                                 |
| It was rejected by mistake                 | **Undo the rejection**                                                                                                                                               |
| A record was approved by mistake           | Open it under **Records** and cancel it with a reason. A cancelled booking makes its plot available for sale again                                                   |

**History and sources** below a message shows who did what, and what the AI looked up.

**Accounts**

There is no public sign-up, because the inbox holds residents' data. An admin adds people:

1. The admin opens **Team** and chooses **Add a person**.
2. The person gets an email with a link that works once, for three days. If email is not set up or cannot be sent, the page shows the admin the link to pass on, for example on WhatsApp.
3. The person opens the link, chooses a password, and is logged in. The admin never sees the password.

Someone who forgot their password gets a new link the same way. On the **Team** page an admin can also change a person's department or switch their account off, which logs them out at once. Everyone can change their own password by clicking their name.

To try this on one computer, open the link in a private window. Otherwise it logs you out of the admin account.

**Email (optional)**

To let the app send these links, fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS` in `.env.local` with the details of a mail account, and start `pnpm dev` again. People see `SMTP_USER` as the sender. For Gmail, use `smtp.gmail.com`, port 587 and an [app password](https://myaccount.google.com/apppasswords), not your normal password.

`WEB_URL` is the address that the links lead to. With `http://localhost:3000` they open only on the computer that runs the app. Sample accounts end in `.example`, which cannot receive email, so for those the page always shows the link.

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

Each sample can be processed once. Groq's free plan allows 100 requests and 200,000 tokens a day, and 8,000 tokens a minute, for each model. That is enough for roughly 30 messages a day, and a message can take up to a minute when several run close together.

You can also run the agent without the web app: `pnpm agent:try sample-01-dealer-booking`, or `pnpm agent:try "Salam, plot A-133 ki street light band hai"`. It prints the lookups the agent made and the drafts it saved.

## Use the API

Every request except the health checks needs a login, which is kept in a cookie. With `pnpm dev` running (on Windows PowerShell, type `curl.exe` instead of `curl`):

```
curl -c cookies.txt -d email=ayesha.khan@staff.example -d password=one-inbox-demo http://localhost:3001/v1/auth/login
curl -b cookies.txt -F "channel=WHATSAPP" -F "body=Salam, A-133 ki slip" -F "files=@slip.jpg" http://localhost:3001/v1/messages
```

| Request                           | What it does                                                              |
| --------------------------------- | ------------------------------------------------------------------------- |
| `POST /v1/auth/login`             | Log in. Five wrong passwords lock the account for five minutes            |
| `POST /v1/auth/logout`            | Log out                                                                   |
| `GET /v1/auth/me`                 | The logged-in staff member                                                |
| `POST /v1/messages`               | Receive a message, with up to four files (4 MB together)                  |
| `GET /v1/messages`                | List messages. Filters: `stage`, `department`, `q`, `page`, `limit`       |
| `GET /v1/messages/:id`            | One message with its files, drafts, warnings and lookups                  |
| `POST /v1/messages/:id/process`   | Process a failed message again, or a sample message                       |
| `GET /v1/attachments/:id/content` | The original voice note or image                                          |
| `GET /v1/overview`                | How many messages are in each step, and drafts wait in each department    |
| `PATCH /v1/drafts/:id`            | Correct a draft                                                           |
| `POST /v1/drafts/:id/approve`     | Create the official record. A booking also reserves the plot              |
| `POST /v1/drafts/:id/reject`      | Reject the draft, with a reason                                           |
| `POST /v1/drafts/:id/reopen`      | Take back a rejection                                                     |
| `POST /v1/drafts/:id/reply`       | Store the sender's answer and fill the empty details from it              |
| `POST /v1/messages/:id/drafts`    | Add a draft written by hand                                               |
| `POST /v1/messages/:id/dismiss`   | Close a message that needs no record                                      |
| `GET /v1/chat`                    | The conversation of the sender with this cookie (no login)                |
| `POST /v1/chat`                   | Send a message on the sender page, or answer its question (no login)      |
| `GET /v1/records`                 | Approved records. Filters: `status`, `department`, `q`, `page`, `limit`   |
| `GET /v1/records/:id`             | One record with all its details                                           |
| `POST /v1/records/:id/close`      | Mark a record as done, or cancel it with a reason                         |
| `POST /v1/records/:id/reopen`     | Put a record that was done back to work                                   |
| `GET /v1/staff`, `POST /v1/staff` | List and add staff (admins only)                                          |
| `PATCH /v1/staff/:id`             | Change a name or department, or switch an account on or off (admins only) |
| `POST /v1/staff/:id/link`         | Make a new password link and email it (admins only)                       |
| `POST /v1/auth/link`              | Whose password link this is (no login)                                    |
| `POST /v1/auth/link/password`     | Choose a password with a link, and log in (no login)                      |
| `POST /v1/auth/password`          | Change your own password                                                  |
| `GET /v1/health/ready`            | Whether the API and its database work (no login)                          |

## Connect another AI application (MCP)

The API is also an [MCP](https://modelcontextprotocol.io) server, so applications such as Claude Code can use the same lookups as the agent. It only reads: no tool can create, change or approve anything. It is off until you set a token.

1. Create a token:

   ```
   node -e "console.log(crypto.randomBytes(32).toString('base64url'))"
   ```

2. Put it after `MCP_TOKEN=` in `.env.local` (add that line if it is missing) and start `pnpm dev` again.
3. Connect your application to `http://localhost:3001/mcp` (Streamable HTTP) with the header `Authorization: Bearer <token>`. In Claude Code:

   ```
   claude mcp add --transport http one-inbox http://localhost:3001/mcp --header "Authorization: Bearer <token>"
   ```

Then ask, for example, "Which 5 marla plots are for sale in Itehad Town?"

| Tool                     | What it returns                                                              |
| ------------------------ | ---------------------------------------------------------------------------- |
| `get_plot`               | Size, status, list price and owner of a plot                                 |
| `get_dues`               | Overdue installments, late fees, next due date and latest payments of a plot |
| `search_available_plots` | Plots for sale by block, size and maximum price                              |
| `find_owners`            | Owners by name or phone                                                      |
| `find_dealers`           | Dealers by name, agency or phone                                             |

Anyone with the token can look up every owner and dealer, so treat it like a password. Answers never contain ID card numbers and show only the last four digits of phone numbers. Every answered lookup is written to the audit log.

## Measure the accuracy

`pnpm eval` sends 23 test messages with known right answers through the real app and the real AI models, and writes the scores to [docs/accuracy.md](docs/accuracy.md). The messages are in `apps/api/test/eval/cases.ts`: English, Roman Urdu, Urdu, photos, a voice note, missing details, two owners with one name, and hidden orders.

A full run uses about 70 of Groq's 100 free requests a day, so the inbox can run out of its allowance after it. It takes about 25 minutes, because the free plan allows about one message a minute. If the allowance runs out during the run, use the same command later: it continues where it stopped. It uses the test database, so do not run it at the same time as `pnpm test`.

## Put it online

The app runs on free plans: two [Vercel](https://vercel.com) projects from this repository (API and web app), a [Neon](https://neon.tech) database and a private Vercel Blob store for voice notes and photos. All of them are in Singapore, the nearest region to Pakistan that Vercel and Neon both offer. Docker is not used online.

Passwords and keys go only into `.env.online` on your computer, which Git ignores, and into the environment variables on Vercel.

**1. Database (Neon)**

1. Create a project with PostgreSQL 18 in the region **AWS Asia Pacific 1 (Singapore)**.
2. Press **Connect**, switch **Connection pooling** off, and copy the connection string.
3. Create the file `.env.online` in the project folder:

   ```
   DATABASE_URL_UNPOOLED=<the connection string>
   APP_DB_PASSWORD=<a new password, at least 24 letters and digits>
   SEED_STAFF_PASSWORD=<the password for the sample accounts, at least 12 characters>
   ```

   This makes a good password: `node -e "console.log(crypto.randomBytes(24).toString('hex'))"`

4. Stop `pnpm dev` if it runs, and run `pnpm db:online`. It creates a limited login for the API, the tables and the sample data, and prints the `DATABASE_URL` for the next step. Put `APP_DB_PASSWORD` in the marked place.

Run `pnpm db:online` again before every release that adds a migration. The connection string from Neon can change every table, so do not store it on Vercel.

**2. API (Vercel)**

1. **Add New → Project**, import the repository, and choose `apps/api` as **Root Directory**. Vercel recognizes NestJS; region, build and daily job come from `apps/api/vercel.json`.
2. Add these environment variables, mark them as **Sensitive**, and deploy:

   | Variable                                           | Value                                                                  |
   | -------------------------------------------------- | ---------------------------------------------------------------------- |
   | `DATABASE_URL`                                     | From step 1                                                            |
   | `GROQ_API_KEY`                                     | Your Groq key                                                          |
   | `CRON_SECRET`                                      | A new secret for the daily job                                         |
   | `MCP_TOKEN`                                        | A new secret, or leave it out to keep the MCP server off               |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Your mail account. Leave them out until step 3 has given you `WEB_URL` |

3. In the project, open **Storage → Create → Blob**. Choose **Private** access and Singapore, and connect it to this project. The API does not start without it. Then redeploy.
4. Open `https://<api project>.vercel.app/v1/health/ready`. It must show `"database":"up"`.

**3. Web app (Vercel)**

1. Import the repository a second time, with `apps/web` as **Root Directory** and one variable: `API_ORIGIN` = `https://<api project>.vercel.app`, without a slash at the end. The address is stored during the build, so redeploy after changing it.
2. In the API project, set `WEB_URL` = `https://<web project>.vercel.app` and the `SMTP_` variables, and redeploy.
3. Open the web app, log in as `ayesha.khan@staff.example` with `SEED_STAFF_PASSWORD`, and add a message with a photo.

**4. Limit the MCP server (if you use it)**

In the API project, open **Firewall → Configure → New Rule**: if the request path equals `/mcp`, rate limit to 60 requests a minute for each IP address.

**After that**, every push to `main` puts both projects online again. If it adds a migration, run `pnpm db:online` before you push.

**What the free plans mean:** Vercel stops the app between visits. After a message arrives, reading it goes on in the background for at most five minutes. A message that did not fit is picked up when somebody opens the inbox, or by the daily job at 7:00 in Pakistan. After a quiet time the first page takes a few seconds, because the database wakes up.

## Commands

| Command           | What it does                                                        |
| ----------------- | ------------------------------------------------------------------- |
| `pnpm dev`        | Run the web app and API, restarting on changes                      |
| `pnpm check`      | Formatting, build, lint, type checks and tests (needs `pnpm db:up`) |
| `pnpm test`       | Tests only. They use a separate database and never call Groq        |
| `pnpm eval`       | Measure the accuracy of the AI with real requests to Groq           |
| `pnpm db:up`      | Start the local database                                            |
| `pnpm db:deploy`  | Apply database migrations                                           |
| `pnpm db:migrate` | Create a migration after editing `schema.prisma`                    |
| `pnpm db:seed`    | Add the sample data. Safe to repeat; existing rows are not changed  |
| `pnpm db:online`  | Prepare or update the online database (see "Put it online")         |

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
- `docker/`: the image for local runs, and the setup script for the local database
- `docs/technology-decisions.md`: versions, design decisions and their reasons

Staff see and decide only the drafts and records of their own department; admins see everything. A message that has not been read yet has no department, so everyone sees it. The API enforces this, not only the screens.

Only a staff member's approval creates a record. The approval, the record, the reserved plot and the audit entry are saved together or not at all. If two people decide the same draft, or book the same plot, the second one is refused.

Received messages are queued in the database, so none is lost if the app stops. A failed message is tried three times before it is marked as failed.

## If something goes wrong

| Problem                                        | Fix                                                                                                                                                                                 |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker` is not recognized                     | Close every VS Code window and open it again. If that does not help, sign out of Windows and back in                                                                                |
| Cannot connect to the Docker daemon            | Start Docker Desktop and wait until it says it is running                                                                                                                           |
| Port 5432, 3000 or 3001 is already in use      | Stop the other program that uses it, such as another PostgreSQL                                                                                                                     |
| `Invalid environment configuration`            | The message names the variable that is missing from `.env.local`                                                                                                                    |
| `database` is `down` on the health page        | Run `pnpm db:up`                                                                                                                                                                    |
| The login says "Wrong email or password"       | Run `pnpm db:seed`; it sets the password of sample staff who have none                                                                                                              |
| An error mentions a missing table or column    | Run `pnpm db:deploy`, then start the app again                                                                                                                                      |
| The page says the server did not answer        | Check the terminal of `pnpm dev` for an error, and that the database runs                                                                                                           |
| "The email could not be sent"                  | The terminal of `pnpm dev` shows a code. `EAUTH`: wrong `SMTP_USER` or `SMTP_PASS`. `ETIMEDOUT`, `ESOCKET` or `EDNS`: wrong `SMTP_HOST` or `SMTP_PORT`, or the network blocks email |
| An MCP client gets error 404                   | `MCP_TOKEN` is empty in `.env.local`, or the app was not started again after setting it                                                                                             |
| An MCP client gets error 401                   | The token in its `Authorization` header differs from `MCP_TOKEN`                                                                                                                    |
| The agent reports error 401                    | The Groq key in `.env.local` is wrong                                                                                                                                               |
| The agent reports error 429                    | The free Groq limit is used up. The inbox says so and shows when the AI goes on reading. If it still has no requests then, it waits another hour                                    |
| Prisma warns about Node 26 or offers version 8 | Ignore both. Prisma works on Node 26 here, and that version 8 is a pre-release                                                                                                      |
