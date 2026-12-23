# Technology Decisions — One Inbox

**Audit date:** 22 December 2026
**Status:** Proposed. Awaiting approval. Nothing is installed yet.
**Scope:** this is a **demo built for an interview assessment**. It runs entirely on **free tiers** (Vercel Hobby, Neon Free, Vercel Blob within Hobby limits). The only unavoidable cost is Claude API usage (§5.9). The software versions and architecture are the same ones a production build would use. Production-only measures (paid plans, longer backup retention, per-minute job recovery) are described in §5.8–5.9 as the upgrade path, not as requirements for the demo.
**Method:** npm registry `dist-tags`, the full version lists (filtered to stable releases), `engines`, and `peerDependencies` for each package; the Node.js release index and schedule (`nodejs.org/dist/index.json`, `nodejs/Release`); package READMEs and official release notes; `npm audit` on a lockfile resolved from the proposed set.

> A `latest` dist-tag does not prove a release is stable. During this audit, Prisma's `latest` tag pointed at `8.0.0-rc.45`, a release candidate. Every version below was checked against the full version list and has no prerelease suffix.

---

## 0. How the stack covers the assessment brief

| Brief requirement                                                                  | Covered by                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript, Next.js frontend, PostgreSQL (required). NestJS backend (preferred)    | TypeScript 6.0.3, Next.js 16.5.3, PostgreSQL (Neon in the cloud, `postgres:18.7-alpine` locally), NestJS 12.7.4                                                                                                                                                                                         |
| Inbox accepting text, voice notes and images. Routing to 6 departments as records  | Upload straight to Vercel Blob → message row → agent run → **draft record** for one department (Sales, Finance, Recovery, Customer Service & Complaints, Marketing & Leads, File Transfer & Possession). One message can produce several drafts (e.g. a late-fee dispute plus a street-light complaint) |
| Agent looks up plots, owners, dealers and dues with tools before creating a record | Tool-calling loop on Groq (`openai/gpt-oss-20b`, then `openai/gpt-oss-120b` for the draft) through `groq-sdk`. Tools are read-only queries on seeded data. Deterministic pre-extraction (plot numbers, phone numbers) reduces model calls                                                               |
| Asks a follow-up question when information is missing or unclear                   | A dedicated `ask_follow_up` outcome, validated against a schema. The draft waits in "needs info"                                                                                                                                                                                                        |
| Nothing saved until staff approve                                                  | The agent writes only drafts and proposals. Only a staff **Confirm** action (in a transaction, with an audit log) creates the official record                                                                                                                                                           |
| Not fooled by instructions hidden in a message                                     | Message content is treated strictly as data, delimited and never placed in system instructions. Tools are read-only. Output is schema-validated and business-rule-validated. Injection cases are in the test set                                                                                        |
| Tools also available as an MCP server                                              | The same tool registry is exposed at `/mcp` (MCP SDK v2, Streamable HTTP)                                                                                                                                                                                                                               |
| Test messages with expected results, to measure accuracy                           | A labelled eval set (the brief's examples plus our own: Roman Urdu, English, voice, images, injection, ambiguity) and a scoring script that reports per-field accuracy                                                                                                                                  |
| Validated structured outputs                                                       | Zod schemas on every tool input and agent output. The final draft uses Groq strict `json_schema` (constrained decoding), in a separate request from the tool loop because Groq does not combine the two                                                                                                 |
| Voice (Urdu / Roman Urdu)                                                          | Speech-to-text with **Whisper large-v3 on Groq**, heard three times and combined into Roman Urdu (§ voice notes below), then the agent. **Needs approval** (§5.9)                                                                                                                                       |
| Images (receipts, deposit slips)                                                   | Groq vision model `qwen/qwen3.8-27b` (**Preview**: documented exception, falls back to manual review if unavailable). No separate OCR service                                                                                                                                                           |
| Live deployment                                                                    | Vercel (§5)                                                                                                                                                                                                                                                                                             |
| Docker Compose for local runs                                                      | `docker-compose.yml` with Postgres, API and web for **local use only**. Production stays on Vercel. The brief requires this, so it doesn't conflict with "no Docker in production"                                                                                                                      |
| Sample data and sample messages                                                    | A Prisma seed with plots, owners, dealers, dues and staff, plus sample messages (text, a voice note, receipt images)                                                                                                                                                                                    |

---

## 1. Summary of the proposed stack

| Area                | Package                                             | Selected (exact)                  | Newest stable available | Baseline in brief           | Verdict                                                                                                                                                                         |
| ------------------- | --------------------------------------------------- | --------------------------------- | ----------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime             | Node.js                                             | **26.15.1** (LTS "Lithium")       | 26.15.1                 | Node 26 LTS                 | ✅ Confirmed                                                                                                                                                                    |
| Package manager     | pnpm                                                | **12.30.1**                       | 12.30.1                 | pnpm 12.x                   | ✅ Confirmed                                                                                                                                                                    |
| Frontend            | next                                                | **16.5.3**                        | 16.5.3                  | 16.5.x                      | ✅ Confirmed                                                                                                                                                                    |
| Frontend            | react / react-dom                                   | **19.3.1**                        | 19.3.1                  | latest compatible           | ✅ Confirmed                                                                                                                                                                    |
| Frontend            | three / @types/three                                | **0.187.0**                       | 0.188.0                 | —                           | ✅ MIT. 0.188.0 was one day old, inside the 3-day release-age guard                                                                                                             |
| Backend             | @nestjs/core, common, platform-express, testing     | **12.7.4**                        | 12.7.4                  | 12.x                        | ✅ Confirmed (see §4 release-age note)                                                                                                                                          |
| Backend             | @nestjs/cli                                         | **12.0.15**                       | 12.0.15                 | —                           | ✅                                                                                                                                                                              |
| ORM                 | prisma / @prisma/client / @prisma/adapter-pg        | **7.10.1**                        | 7.10.1 (8.0 is RC only) | 7.x                         | ✅ Confirmed. 8.0 RC excluded                                                                                                                                                   |
| Database driver     | pg                                                  | **8.23.1**                        | 8.23.1                  | —                           | ✅                                                                                                                                                                              |
| Language            | typescript                                          | **6.0.3**                         | 7.1.2                   | latest stable               | ⚠️ **Changed.** 7.x is not yet supported by the toolchain (§3)                                                                                                                  |
| AI                  | @anthropic-ai/sdk                                   | _not installed_ (1.24.0 verified) | 1.24.0                  | latest                      | ⏸️ Replaced by Groq for the demo (free tier, owner decision 22 Dec 2026). Verified and kept as an option                                                                        |
| AI                  | openai                                              | _not installed_ (7.80.0 verified) | 7.80.0                  | latest                      | ⏸️ Version verified, but **excluded by default**: it would be a second paid AI API. Added only with your approval                                                               |
| AI                  | @modelcontextprotocol/server + /client              | **2.6.0**                         | 2.6.0                   | `@modelcontextprotocol/sdk` | ⚠️ **Changed.** v2 replaces the single `sdk` package (§3)                                                                                                                       |
| Validation          | zod                                                 | **4.6.7**                         | 4.6.7                   | —                           | ✅ Peer of all three AI SDKs and of NestJS Standard Schema                                                                                                                      |
| Tooling             | eslint / typescript-eslint / eslint-config-next     | **10.17.0 / 8.77.0 / 16.5.3**     | same                    | —                           | ✅ Requires TypeScript < 6.1. Tested peer exception (§2)                                                                                                                        |
| Tooling             | vitest                                              | **5.1.2**                         | 5.1.2                   | —                           | ✅ Default test runner for new NestJS 12 projects                                                                                                                               |
| Tooling             | prettier                                            | **3.10.3**                        | 3.10.3                  | —                           | ✅                                                                                                                                                                              |
| Types               | @types/node / @types/react / @types/pg              | **26.6.12 / 19.3.4 / 8.23.1**     | same                    | —                           | ✅ Match the Node 26, React 19.3 and pg 8.23 lines                                                                                                                              |
| Hosting             | @vercel/functions                                   | **4.0.5**                         | 4.0.7                   | Vercel                      | ✅ `waitUntil`, `getDeadline`, `attachDatabasePool`. Engines `node >=22`. 4.0.7 was inside the 3-day release-age guard                                                          |
| Hosting             | @vercel/blob                                        | **3.0.0**                         | 3.0.1                   | Vercel                      | ✅ Private object storage. Engines `node >=22`. 3.0.1 was inside the 3-day release-age guard                                                                                    |
| Hosting             | vercel (CLI, run with `pnpm dlx`, not a dependency) | **69.5.1**                        | 69.7.0                  | Vercel                      | ✅ NestJS zero-config needs ≥48.4.0                                                                                                                                             |
| AI (speech-to-text) | groq-sdk                                            | **1.6.0**                         | 1.6.0                   | —                           | ✅ Official Groq SDK (`groq/groq-typescript`). Groq approved (§5.9)                                                                                                             |
| Local dev           | postgres Docker image                               | **18.7-alpine**                   | 19.0                    | —                           | ✅ Mature 18.x line. 19.0 is a fresh .0 release. Neon's project version is matched to it when the project is created                                                            |
| AI                  | @modelcontextprotocol/node                          | **2.1.3**                         | 2.1.3                   | —                           | ✅ Official MCP v2 adapter for Node.js requests, which Express passes on. Replaces the planned `@modelcontextprotocol/express` (§5.6)                                           |
| Email               | nodemailer                                          | **10.6.8**                        | 11.1.0                  | —                           | ✅ MIT-0, no dependencies, own types. 11.x was hours old, inside the 3-day release-age guard. The fixes since 10.6.8 concern malformed addresses, which the API already refuses |
| Support             | rxjs / reflect-metadata                             | **7.8.2 / 0.2.2**                 | same                    | —                           | ✅ NestJS peers                                                                                                                                                                 |

The final list of packages per workspace will be set during scaffolding. Anything added later must meet the same rules ([dependency-upgrade-policy.md](dependency-upgrade-policy.md)).

---

## 2. Package details

### Node.js 26.15.1 (LTS "Lithium")

- **Docs:** https://nodejs.org/en/about/previous-releases · schedule: https://github.com/nodejs/Release
- **Status:** Active LTS since 28 Oct 2026. Maintenance LTS from 20 Oct 2027. End of life 30 Apr 2029. 26.15.1 (17 Dec 2026) is newer than the most recent 26.x security release (26.15.0, 7 Dec 2026).
- **Compatibility:** meets every engine floor found: Next ≥20.9, Nest ≥20.19/22.12, Prisma `^20.19 || ^22.12 || >=24`, OpenAI ≥22, Vitest `>=26`, ESLint `>=24`.
- **Excluded:** v27.0.0-alpha (prerelease). v25 (odd-numbered, so never LTS, and out of support).
- **Note:** the Node 26 docs have no Corepack page, so Corepack can't be relied on to provision pnpm (see pnpm). The dev machine currently has Node **24.19.0** and needs to move to 26.15.1.

### pnpm 12.30.1

- **Docs:** https://pnpm.io
- **Compatibility:** engines `node >=18`.
- **Reason:** newest stable on the `latest-12` line. Pin it with `"packageManager": "pnpm@12.30.1"` in the root `package.json`. Install it standalone or with `npm i -g pnpm@12.30.1`, not through Corepack.
- **Excluded:** `13.0.0-alpha.0`.
- **Workspace rules:** keep shared versions in a pnpm **catalog** so every workspace package resolves the same version. Save exact versions. Allowlist which dependencies may run install scripts (Prisma, SWC and similar).

### Next.js 16.5.3

- **Docs:** https://nextjs.org/docs · v16 upgrade guide: https://nextjs.org/docs/app/guides/upgrading/version-16
- **Compatibility:** engines `node >=20.9.0`. Peer `react`/`react-dom` `^18.2.0 || ^19.0.0`.
- **Reason:** newest patch on the stable 16.5 line (published 17 Dec 2026).
- **Excluded:** `16.6.0-canary.28`, `16.5.0-rc.6`, `16.5.0-preview.0`, `16.0.0-beta.0`.
- **Points for this project:** Next 16 changes App Router defaults compared with older tutorials. Follow the v16 docs, not v13–15 examples. `eslint-config-next@16.5.3` restricts TypeScript to `>=4.8.4 <6.1.0`.

### React 19.3.1

- **Docs:** https://react.dev
- **Compatibility:** meets Next 16.5.3's peer range. `@types/react@19.3.4` matches.
- **Excluded:** `19.3.0-canary-*`, `0.0.0-experimental-*`.

### three 0.187.0: the 3D scale model

- **Docs:** https://threejs.org/docs/ · MIT license, no runtime dependencies.
- **Use:** the model of the society on the login page, and the department buildings above the inbox, which admins click to filter it (other staff see their own). The inbox scene draws only while something moves. It is loaded after the page, so the forms and links work before it arrives and without it (no WebGL). Everything is built from code: there are no model files, and no extra React 3D library.
- **Care for the device:** with "reduce motion" switched on, the model stands still. The inbox model draws only while something moves.

### NestJS 12.7.4 (@nestjs/cli 12.0.15)

- **Docs:** https://docs.nestjs.com · v12 release notes: https://github.com/nestjs/nest/releases/tag/v12.0.0
- **Compatibility:** requires Node ≥20.19 or ≥22.12. All `@nestjs/*` packages must be on the same 12.x major. `@nestjs/cli@12.0.15` itself depends on `typescript ~6.0.2`.
- **Excluded:** `12.0.0-alpha.7` (`next` tag), `@nestjs/cli 12.0.0-alpha.9`.
- **Major-version notes (v12, released 27 Aug 2026):**
  - The core packages ship as **ESM**. CommonJS apps still work through `require(esm)`. `nest new` asks whether to scaffold CommonJS or ESM. **Recommendation: ESM**, which matches Prisma 7 and the AI SDKs.
  - **Standard Schema validation:** `@Body({ schema })`, `@Query`, `@Param` together with `StandardSchemaValidationPipe`, plus `StandardSchemaSerializerInterceptor` for responses. The project can use **one Zod schema** per contract for validation, serialization and OpenAPI, with no second set of class-validator DTOs.
  - New projects default to Vitest.
- **Swagger caution:** `@nestjs/swagger@12.1.3` requires TypeScript `^5.5 || ^6.0`. This is another reason not to use TypeScript 7 yet.

### Prisma ORM 7.10.1

- **Docs:** https://www.prisma.io/docs · v7 upgrade guide: https://www.prisma.io/docs/orm/more/upgrade-guides/upgrading-versions/upgrading-to-prisma-7
- **Compatibility:** engines `node ^20.19 || ^22.12 || >=24`. Peer `typescript >=5.4.0`. Keep `prisma`, `@prisma/client` and `@prisma/adapter-pg` on exactly the same version.
- **Excluded:** `8.0.0-rc.45`. On the CLI package this release candidate is published under the **`latest`** tag, so running `pnpm add prisma` without a version would install a prerelease. Also excluded: all `-dev`, `-integration` and `early-access` builds.
- **Major-version notes (v7):** the client is generated with the `prisma-client` generator to an explicit output path. Database connections use a **driver adapter** (`@prisma/adapter-pg` with `pg`). Configuration lives in `prisma.config.ts`. Older tutorials that use `prisma-client-js` and an implicit engine binary are outdated.
- **Database:** PostgreSQL, which the assessment brief requires.
- **Node 26 warning on install:** Prisma's preinstall script prints "Prisma only supports Node.js versions 20.19+, 22.12+, 24.0+". The script checks a fixed list of majors that stops at 24, while the package's own `engines` range (`>=24.0`) includes 26. Tested on Node 26.15.1: generate, migrate, seed, and queries through `@prisma/adapter-pg` all work.
- **Install scripts:** `prisma` (the version check above) and `@prisma/engines` (downloads the schema engine that migrations need) are allowed in `allowBuilds`.
- **"Update available 8.0.0-rc.45" notice:** the CLI prints this because of the `latest` tag described above. Do not follow it.
- **Rules kept in SQL:** check constraints and the append-only trigger on `audit_log` are hand-written in the first migration, because the Prisma schema cannot express them. Prisma does not report them as drift.

### TypeScript 6.0.3 (instead of 7.1.2)

- **Docs:** https://www.typescriptlang.org/docs/
- **Why not 7.1.2:** TypeScript 7 is the native (Go) compiler. It is stable on its own, but the toolchain this project depends on does not support it yet. These are the published peer ranges as of today:

  | Package                   | TypeScript range                                   |
  | ------------------------- | -------------------------------------------------- |
  | typescript-eslint 8.77.0  | `>=4.8.4 <6.1.0`                                   |
  | eslint-config-next 16.5.3 | `>=4.8.4 <6.1.0`                                   |
  | @nestjs/swagger 12.1.3    | `^5.5.0 \|\| ^6.0.0`                               |
  | ts-jest 29.4.15           | `>=4.3 <7` (not selected; listed for completeness) |
  | @nestjs/cli 12.0.15       | bundles `typescript ~6.0.2`                        |
  | Prisma 7.10.1             | `>=5.4.0` (accepts either)                         |

  Installing 7.1.2 would break peer dependencies in linting, the Next ESLint config and Swagger generation. That is the "mixing incompatible major versions" the version policy forbids.

- **Reason for 6.0.3:** newest stable 6.x. It meets every range above. TypeScript 6.0 is the bridge release that deprecates options TypeScript 7 removes, so a config that avoids deprecated options can move to 7 later without a rewrite.
- **Re-evaluate** when typescript-eslint, eslint-config-next and @nestjs/swagger publish TypeScript 7 support.
- **Excluded:** `7.2.0-dev.*`, `7.1.1-rc`, `7.1.0-beta`, insiders builds.

### Groq: agent, vision and speech-to-text (selected for the demo)

The owner chose the **Groq free tier** for all AI features (22 Dec 2026), so the demo has no paid AI service. Facts below are from Groq's docs (models, structured outputs, tool use, vision, rate limits, speech-to-text), read on 22 Dec 2026.

| Use                | Model                 | Status      | Why                                                                                                                                      |
| ------------------ | --------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Agent: lookups     | `openai/gpt-oss-20b`  | Production  | Tool use. Small and fast, with its own daily quota                                                                                       |
| Agent: final draft | `openai/gpt-oss-120b` | Production  | Strict `json_schema` (constrained decoding). 131K context                                                                                |
| Image reading      | `qwen/qwen3.8-27b`    | **Preview** | The only vision model on the free plan. Supports tool use and JSON with images, up to 3 images per request, about 2,048 tokens per image |
| Speech-to-text     | `whisper-large-v3`    | Production  | Multilingual (Whisper's language list includes Urdu). Accepts OGG. 25 MB per file on the free plan                                       |

- **SDK:** `groq-sdk` 1.6.0 (official, `groq/groq-typescript`).
- **Design constraints from the docs:**
  - **Structured outputs can't be combined with tool use or streaming in one request.** The agent runs a tool loop first, then a separate strict-schema call produces the draft. Every result is also validated with Zod.
  - gpt-oss models make **one tool call per turn** (no parallel tool calls).
  - Strict schemas require every field to be `required` and `additionalProperties: false`. Optional values are modelled as nullable.
- **Free-plan limits (confirmed from response headers, 22 Dec 2026):** 100 requests a day and 8,000 tokens a minute **per model**. The daily limit refills gradually, one request about every 14 minutes. When it is used up, all waiting messages pause for an hour and the inbox says so. Trying again sooner would use up each request that becomes free, because one message needs several.
- **Voice notes (tested 23 Dec 2026 with three real Urdu recordings):** the first pass detects the language and whether anyone speaks (`no_speech_prob` below 0.6), because Whisper invents words on silence. English is then transcribed once more with a short hint in Roman Urdu. For Urdu no single setting was reliable: `language=ur` turned a clear 20-second note into five words, `hi` heard the most but was cut off in a long note, and `en` with the hint was complete for one note and returned only "Hello, hello" for another. So an Urdu note is heard three times, and a text model (`qwen/qwen3.8-27b`, then `openai/gpt-oss-20b`) combines the versions into Roman Urdu. That also corrects local words, such as "minute le" to "marla". The hint holds no plots or sizes, because on unclear speech Whisper copied a hint into the transcript as if the sender had said it. Whisper allows 10 requests a minute, so about three Urdu notes a minute. Staff can always play the recording.
- **Images (tested 22 Dec 2026):** `qwen/qwen3.8-27b` read a printed sample deposit slip without errors, at about 1,800 input tokens. Real, handwritten slips are not tested yet. If an image stays unreadable after three attempts, staff get the drafts with a warning to open it.
- **Two models, two quotas:** `openai/gpt-oss-20b` chooses the lookups (several small calls per message) and `openai/gpt-oss-120b` writes the final draft (normally one call per message). Each is the other's fallback when a model is rate-limited, unavailable, or returns output Groq rejects. A typical message takes 2 or 3 lookup calls and 1 draft call, so the lookup model's 100 requests are the limit: roughly 30 to 50 messages a day. There is also a limit of 200,000 tokens a day for each model. The headers do not show it; it appeared in an error on 23 Dec 2026. One reading takes about 7,000 tokens over both models, and a question with its answer takes two readings.
- **What code decides, not the model:** the department for each record type, whether a required field is missing, plot codes and phone formats, and all warnings (unknown or unavailable plot, price different from the list, unknown dealer, payment already posted, amount or phone number not found in the message).
- **Prompt injection:** the agent's only tools are read-only lookups, so a message that tricks the model still cannot change a record. The message is passed as a JSON value marked untrusted, the output must match a closed schema, and suspicious messages are flagged to staff. The first accuracy run showed that flagging is not enough: the model recognised a hidden order and still copied its false amount into the draft. So the model now quotes such passages, code removes them, and the records are written again from the cleaned text. This costs one extra request, only for such messages.
- **Personal data sent to Groq:** the message itself and lookup results. Lookup results leave out national ID numbers and show only the last four digits of phone numbers.
- **Preview exception:** `qwen/qwen3.8-27b` may be withdrawn at short notice. Image reading sits behind an interface. If the model fails, the message is marked for manual review instead of failing the inbox.
- **Accuracy:** measured with `pnpm eval`, results in [accuracy.md](accuracy.md). It covers Roman Urdu, Urdu text, drawn receipts and an English computer voice. Urdu speech was checked by hand with three real recordings. Real handwriting is not tested yet.

### @anthropic-ai/sdk 1.24.0 (verified, not used in the demo)

- **Docs:** https://platform.claude.com/docs/en/api/sdks/typescript · repo: https://github.com/anthropics/anthropic-sdk-typescript
- **Compatibility:** peer `zod ^3.25 || ^4.0`. No engine floor declared.
- **Reason:** official Anthropic SDK, newest stable.
- **Excluded:** `0.34.0-alpha.0`.
- **Major-version note:** every 1.x release sends API version **`2026-10-21`** by default. On that version, Messages requests must **not** send `temperature`, `top_p` or `top_k` (the API returns HTTP 400). API keys go in `Authorization: Bearer`. Text Completions and client-side tool-runner compaction are removed. Most pre-2026 code samples are outdated. Migration guide: https://platform.claude.com/docs/en/api/migration-2026-10-21
- Model selection (which Claude model for which task) is a later design decision, not a package version.
- **Access and billing (verified against https://platform.claude.com/docs/en/api/overview):** the Claude API needs a **Claude Console account** with its own Anthropic billing, usage tiers and spend limits. A Claude Pro subscription (used for Claude Code development) does **not** provide API access for the deployed app, and the app never depends on a personal Claude Code session.
  - Authentication for deployed servers: a **Developer API key** stored as a sensitive Vercel environment variable, with a separate Console workspace, key and spend limit per environment. The alternative is **Workload Identity Federation** (keyless, through an identity provider). Whether Vercel's OIDC tokens can be used for it will be checked in the AI-integration phase.
  - `ant auth login` is for a developer's own machine only.
  - **API usage is a paid service and needs your approval** (§5.9).

### openai 7.80.0

- **Docs:** https://platform.openai.com/docs/libraries · repo: https://github.com/openai/openai-node
- **Compatibility:** engines `node >=22.0.0`. Peer `zod ^3.25 || ^4.0`. The other peers (ws, AWS, Google auth) are optional integrations.
- **Excluded:** `5.0.0-alpha.0`, `5.0.0-beta.0`, `4.0.0-beta.12` (old tags still present).
- **Note:** not installed. The baseline listed it, but a second AI provider adds cost and a second set of credentials with no current requirement behind it. It can be added later with approval.

### MCP TypeScript SDK v2: @modelcontextprotocol/server 2.6.0 and @modelcontextprotocol/client 2.6.0

- **Docs:** https://ts.sdk.modelcontextprotocol.io/v2/ · v1 → v2 migration guide: https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2
- **Why not `@modelcontextprotocol/sdk` 1.32.3:** that package's `latest` tag is still 1.x, but the v2 README says: _"This is v2 of the MCP TypeScript SDK, the stable release line … It replaces the single `@modelcontextprotocol/sdk` package from v1."_ v2 implements the 2026-07-28 MCP specification. Both come from the same official repository (`modelcontextprotocol/typescript-sdk`) and the same maintainers. A new project should start on the current stable line.
- **Compatibility:** engines `node >=20`. Peer `zod ^3.25 || ^4.0`.
- **Selection rule:** the API uses `server`. `client` is a development dependency, so the tests talk to our server the way a real AI application does.

### zod 4.6.7

- **Docs:** https://zod.dev
- **Reason:** one schema library for request validation (NestJS Standard Schema), AI output validation, and tool definitions in all three AI SDKs. All of them accept `^3.25 || ^4.0`.

### Tooling: ESLint 10.17.0, typescript-eslint 8.77.0, eslint-config-next 16.5.3, Vitest 5.1.2, Prettier 3.10.3

- **Docs:** https://eslint.org · https://typescript-eslint.io · https://vitest.dev · https://prettier.io
- **Compatibility:** ESLint 10 needs Node `^20.19 || ^22.13 || >=24`. Vitest 5.1.2 needs Node `>=26.0.0` on the 26 line, `@types/node ^22 || >=24`, and Vite 6–8.
- **ESLint 10, a documented peer-range exception:**
  - `eslint-config-next` 16.5.3 itself declares `eslint >=9.0.0`. But three plugins it depends on still declare older peer ranges: `eslint-plugin-react` 7.37.5 (`… || ^9.7`), `eslint-plugin-import` 2.32.0 (`… || ^9`), `eslint-plugin-jsx-a11y` 6.10.2 (`… || ^9`).
  - The other option, ESLint 9.39.5, is **end-of-life**. ESLint 10.0.0 shipped on 6 Feb 2026, and the ESLint support policy keeps the previous major in maintenance for only six months after that.
  - **Tested on 22 Dec 2026:** ESLint 10.17.0 + `eslint-config-next` 16.5.3 (`core-web-vitals` + `typescript` flat configs) + TypeScript 6.0.3 + Next 16.5.3 linted a sample TSX file with **no fatal errors**. `react-hooks/rules-of-hooks`, `react-hooks/exhaustive-deps`, `react/jsx-key`, `jsx-a11y/alt-text`, `@next/next/no-img-element` and `@typescript-eslint/no-explicit-any` all reported correctly.
  - **Decision:** use ESLint 10.17.0 and accept these three peer warnings as known exceptions. Re-check on every `eslint-config-next` upgrade and remove the exception once the plugins declare `^10`.
- **Reason for ESLint over oxlint:** NestJS 12 scaffolds oxlint by default, but the frontend needs `eslint-config-next`. One linter across the monorepo keeps a single rule set (KISS). The NestJS app will be generated without oxlint.
- **Reason for Vitest over Jest and ts-jest:** it is NestJS 12's default for new projects and works for both apps. ts-jest also excludes TypeScript 7, which would block a future upgrade.

---

## 3. Deviations from the initial baseline

| Baseline item                                                     | Decision                                                      | Evidence                                                                                                                        |
| ----------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| "Latest stable TypeScript" (7.1.2)                                | **6.0.3**                                                     | Peer ranges in typescript-eslint, eslint-config-next and @nestjs/swagger exclude 7.x. @nestjs/cli bundles ~6.0.2.               |
| "Latest stable MCP TypeScript SDK" as `@modelcontextprotocol/sdk` | **`@modelcontextprotocol/server` / `client` 2.6.0**           | The v2 README calls it the stable line, replacing the single package.                                                           |
| Prisma 7.x                                                        | 7.10.1, **with an explicit warning** and 3 security overrides | `prisma@latest` resolves to `8.0.0-rc.45`. Always install with an exact version. Pinned sub-dependencies carry advisories (§4). |

Everything else in the baseline (Node 26 LTS, Next 16.5.x, NestJS 12.x, pnpm 12.x, React, Anthropic and OpenAI SDKs) is confirmed as the newest stable release that fits with the others.

---

## 4. Security and maintenance check

- **Maintenance:** every selected package had a stable release within the last 3 months, except TypeScript 6.0.3 (April 2026; deliberately held back, see §3) and the stable support packages rxjs and reflect-metadata.
- **Deprecation flags:** none of the selected versions is marked deprecated on npm.
- **npm audit** on a lockfile resolved from the proposed set (663 packages) found **4 high and 2 low** advisories. None is in our own direct runtime code. All come from **exact pins inside two CLI packages**:

  | Advisory                                                                                                                    | Severity | Pulled in by                                | Pinned version | Patched (same major) |
  | --------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------- | -------------- | -------------------- |
  | [GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9): mysql2 SQL injection under `NO_BACKSLASH_ESCAPES` | high     | `prisma` 7.10.1 (CLI)                       | 3.24.4         | 3.27.0               |
  | [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw): effect ReDoS in `Schema.TemplateLiteral`          | high     | `@prisma/config` (used by the `prisma` CLI) | 3.20.0         | 3.22.6               |
  | [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w): minimatch cache-key bypass                        | low      | `@nestjs/cli` 12.0.15                       | 11.0.9         | 11.0.21              |

  **Exposure:** low in practice. mysql2 runs only inside the Prisma CLI for MySQL databases, and this project uses PostgreSQL. `effect` parses local config at dev time. minimatch runs in the Nest CLI at build time. None of the three is in the `@prisma/client` + `@prisma/adapter-pg` runtime path.

  **Rejected fix:** `npm audit fix --force` downgrades to **Prisma 6.19.3**, a major-version regression. Not acceptable.

  **Chosen fix:** scoped pnpm `overrides` that move only these three transitive packages to their patched releases on the **same major**. They are recorded in `pnpm-workspace.yaml` with a link to each advisory, and removed once Prisma and the Nest CLI publish releases that include the fixes:

  ```yaml
  overrides:
    '@prisma/config>effect': 3.22.6
    prisma>mysql2: 3.27.0
    '@nestjs/cli>minimatch': 11.0.19
  ```

  All three patched versions are older than the 3-day release-age guard: `effect` 3.22.6 (2 Dec), `mysql2` 3.27.0 (15 Dec), and `minimatch` 11.0.19 (19 Dec), which is outside the affected range 11.0.6–11.0.9.
  **Re-audit with the overrides: `found 0 vulnerabilities`**, both on the application stack (662 packages) and after adding the Vercel and MCP adapter packages (681 packages, production and development). The audit run used minimatch 11.0.21. 11.0.19 is equally outside the affected range. The scaffolding phase must confirm `prisma generate`, `prisma migrate` and `nest build` all work with the overrides (policy §6).

- **Release age:** the upgrade policy proposes a minimum release age of 3 days. Five selected versions were published on **21 Dec 2026**. If installation starts before they are 3 days old, the guard selects the newest older patch instead:

  | Package                                   | Newest (21 Dec) | Guard-compliant (≥3 days old) |
  | ----------------------------------------- | --------------- | ----------------------------- |
  | @nestjs/core (and all `@nestjs/*` 12.7.x) | 12.7.4          | 12.7.3 (18 Dec)               |
  | @anthropic-ai/sdk                         | 1.24.0          | 1.23.0 (18 Dec)               |
  | @vercel/functions                         | 4.0.7           | 4.0.5 (18 Dec)                |
  | @vercel/blob                              | 3.0.1           | 3.0.0 (18 Dec)                |
  | vercel CLI                                | 69.7.0          | 69.5.1 (18 Dec)               |

  The exact pins are fixed when the lockfile is created, using whichever column the guard allows on that date.

---

## 5. Deployment architecture (Vercel)

Checked against Vercel's documentation on 22 Dec 2026. Pages consulted: Node.js versions, Functions limits, NestJS framework guide, MCP servers, Blob, Workflows (+ pricing), Queues, Background workers, Cron Jobs usage, `@vercel/functions` reference. Neon pages: the Vercel integration guides and plans.

### 5.1 Relevant Vercel platform facts

| Capability                           | Status / limit                                                                                                                                                                                   | Effect on this project                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Node.js runtime                      | 26.x is the **default**. 24.x and 22.x are also available                                                                                                                                        | Node 26 LTS confirmed for deployment                                    |
| NestJS                               | **Zero-config**: `src/main.ts` is detected and the whole app is built as **one Vercel Function** on Fluid compute. Nest CLI bootstrap unchanged                                                  | The backend can run on Vercel. No separate host needed                  |
| Function duration (Fluid)            | 300 s default. Hobby max 300 s. **Pro/Enterprise max 800 s** (1800 s is Beta)                                                                                                                    | Each request or job step must finish within 800 s                       |
| Memory                               | Hobby 2 GB. Pro 4 GB / 2 vCPU                                                                                                                                                                    | —                                                                       |
| Request / response body              | **4.5 MB** (20 MiB request is Beta). Streamed responses are exempt from the response limit                                                                                                       | Files never pass through functions. Browser uploads go straight to Blob |
| Streaming                            | SSE from NestJS `@Sse()` supported. Counts against the duration limit                                                                                                                            | Live updates use SSE with client reconnect                              |
| WebSockets                           | `upgradeWebSocket()` exists in `@vercel/functions` but is Vercel-only, and NestJS gateways are not supported                                                                                     | **Not used.** SSE plus refetch instead                                  |
| `waitUntil`                          | GA. Shares the function's duration                                                                                                                                                               | Starts background processing right after a response                     |
| Cron Jobs                            | Available on all plans. **Hobby: once per day. Pro: once per minute.** Marked **legacy**, to be replaced by Schedules (Beta)                                                                     | Per-minute job sweeper on Pro (see 5.3)                                 |
| Queues                               | **Beta**                                                                                                                                                                                         | Excluded                                                                |
| Workflows                            | Workflow SDK `workflow` 5.13.2 is stable. **NestJS support is Beta**. Built on Queues (Beta)                                                                                                     | Excluded for now. Re-evaluate when NestJS support is GA                 |
| Daemons, Services, Container runtime | **Beta**                                                                                                                                                                                         | Excluded                                                                |
| MCP servers                          | Streamable HTTP on a normal function route. OAuth bearer-token pattern. WAF rate limiting                                                                                                        | MCP runs inside the API function                                        |
| Blob                                 | Public **and private** stores. Client (direct-from-browser) uploads. Signed URLs. Files up to 5 TB. S3-backed (11 nines durability). Region chosen at creation from any of the 19 Vercel regions | Object storage for voice notes, images, receipts, documents             |
| Postgres                             | No first-party Postgres. Marketplace: Neon, Prisma Postgres, Supabase, AWS Aurora                                                                                                                | Neon (5.4)                                                              |

### 5.2 Topology

```
GitHub repo (pnpm monorepo)
├── apps/web  ──► Vercel project "one-inbox-web"  (Next.js 16.5)
├── apps/api  ──► Vercel project "one-inbox-api"  (NestJS 12, one function)
│                   ├── REST API      /v1/*
│                   ├── MCP endpoint  /mcp   (Streamable HTTP, stateless)
│                   └── Job runner    /v1/jobs/run   (daily cron; waitUntil after requests)
└── packages/*  (shared Zod contracts, config. Not deployed separately)

Neon Postgres (Vercel Marketplace)    Vercel Blob (private store per environment)
```

- **Two Vercel projects from one repository**, linked to GitHub. Pushing to a branch creates a preview deployment, and merging to `main` deploys production. Vercel Services (one project with several apps) is Beta, so it is not used.
- **The browser calls only the web origin.** Next.js rewrites `/api/*` to the API project, so cookies stay first-party and the API needs no public CORS. How each web preview finds its matching API preview (Git-branch URL plus a Deployment Protection bypass secret) is settled in the scaffolding phase.
- **Docker Compose for local runs only**, as the brief requires (Postgres 18.7 + API + web, with migrations and seed on start-up). Production on Vercel does not use Docker.

### 5.3 Background processing

> **As built:** jobs run inside the API process, with three attempts and recovery of abandoned jobs. `jobs/background-time.ts` is the only part that knows the host. On Vercel it keeps the function awake with `waitUntil()` and reads the time that is left with `getDeadline()`; a message is not started with less than 100 seconds left, so it is not cut off halfway. Because the free plan has only a daily cron job, opening the inbox also starts messages that still wait. An open page asks again every 2.5 seconds, so a queue keeps moving while somebody watches it. The cron route is `GET /v1/jobs/run` and needs `CRON_SECRET`.

The documented GA options are `waitUntil`, Cron Jobs, and functions limited to 800 s. On that basis:

1. A request that needs slow work (transcribing a voice note, AI extraction from a receipt) writes the business record **and** a `job` row in **one database transaction** (transactional outbox). Then it calls `waitUntil()` to start processing immediately.
2. A **Cron Job** (once a day on Hobby for the demo, every minute on Pro in production) calls the protected `/v1/jobs/run` route (`CRON_SECRET` bearer). It picks up jobs that failed, timed out or were never started, using `SELECT … FOR UPDATE SKIP LOCKED`, with retry counts, backoff and a dead-letter state.
3. Jobs are **idempotent** (keyed by job ID) and split into steps that each finish well within 800 s, with progress stored in Postgres. Steps that wait for human approval are database states, not running processes.

This adds no new services, keeps jobs consistent with the data they belong to, and avoids Beta products. **Planned re-evaluation:** move to Vercel Workflows once its NestJS support is GA, and from Cron Jobs to Schedules once Schedules is GA. Cron Jobs being marked legacy is the one known tradeoff of this design.

### 5.4 Database: Neon Postgres via the Vercel Marketplace

- **Integration (not used, see "Least privilege"):** Vercel-managed (unified billing). It injects `DATABASE_URL` (**pooled, PgBouncer**) and `DATABASE_URL_UNPOOLED` (direct) for each environment.
- **Runtime:** `@prisma/adapter-pg` + `pg` `Pool` on the pooled URL. The pool is created at module scope and registered with `attachDatabasePool()` so idle connections close before the instance is suspended. Pool size is set against Neon's connection limit.
- **Migrations:** `prisma migrate deploy` over the **unpooled** URL, started by hand with `pnpm db:online` before a release. The first plan ran them in the build on Vercel, but then the password of the database owner would also be readable by the running app. Every migration must be **backward compatible (expand → migrate → contract)**, because the database changes before the new deployment receives traffic.
- **Least privilege:** the API connects as a role that can read and write rows but cannot change the schema; migrations and seeding use the schema owner. Locally, `docker/postgres/init` creates both roles. **Neon's integration gives both URLs the owner role**, so on Vercel the same `one_inbox_app` role has to be created in Neon and `DATABASE_URL` pointed at it. `pnpm db:online` creates it, and the integration is not used: a Neon project is created directly and only the limited login is stored on Vercel.
- **Previews:** each Git branch gets a Neon branch (`preview/<branch>`) created from production, so preview migrations never touch production data. Old branches are removed through Vercel's deployment retention setting or a cleanup job.
- **Plan for the demo: Free** (6 h restore window, no scheduled backups). This is acceptable because the demo holds only demo data. A production launch would need at least **Launch** (7-day restore, scheduled backups) or **Scale** (30-day restore, SLA, SOC 2).

### 5.5 Object storage: Vercel Blob

> **Current state:** files go through the API, limited to 4 MB per message so that they fit Vercel's 4.5 MB request limit. Direct browser uploads are therefore not needed for the demo. Files are kept behind the `FileStorage` interface: in `.data/uploads` locally, in a private Blob store on Vercel. The API refuses to start on Vercel without a store, because the disk of a function does not last.

- **Private** stores only. Production has its own store, separate from preview/development, so previews can never read or overwrite production files.
- Uploads go **directly from the browser** (client upload). The API authenticates the user and authorizes the path in `onBeforeGenerateToken`, restricts `allowedContentTypes` and `maximumSizeInBytes`, and records the owner in `onUploadCompleted`. Files are served through authorization-checked API routes or short-lived signed URLs, and stored under immutable random-suffix paths.
- The Blob store region is chosen to match the function and database region (5.7). It can't be changed later.

### 5.6 MCP server

- Hosted **inside the API project** at `/mcp`, built with the official `@modelcontextprotocol/server` 2.6.0 and `@modelcontextprotocol/node` 2.1.3. It uses **stateless Streamable HTTP**, so no long-lived process or session store is needed.
- Tools call the **NestJS service layer in the same process**. There is no HTTP loopback and no extra service to secure.
- Security: for the demo, a **bearer token** (a random secret stored in a Vercel environment variable) is required on `/mcp`. A production version would use OAuth with issuer, audience and scope checks. Without a token in the settings the endpoint is off (404). Every answered tool call is written to the audit log, and a call that cannot be logged gets no answer. A Vercel WAF rule can limit `/mcp` to 60 requests a minute for each IP address; it has to be switched on by hand (README, "Put it online", step 4).
- **Read-only:** the server offers exactly the agent's five lookup tools, from the same list in the code. The plan allowed tools that create proposals, but nothing needs them, and leaving them out means a leaked token cannot fill the staff's review queue. It can still read names, plots and dues, so the token must be kept secret.
- Vercel's `mcp-handler` 2.6.0 (built on `@modelcontextprotocol/server ^2`) was considered. It targets Web `Request` handlers such as Next.js, so it would need an extra adapter in Express-based NestJS. The planned `@modelcontextprotocol/express` 2.0.3 was dropped: it creates its own Express app and checks the `Host` header, while Nest already has an Express app and the token on every request makes the `Host` check unnecessary.

### Sender page

Real WhatsApp needs a Meta business account and a phone number, so the demo has its own chat for senders at `/send`. It asks for a name and a mobile number first, because WhatsApp would supply both. It uses the same intake, job queue and agent as every other message. A WhatsApp webhook would later call the same services.

- **Identity:** a random token in an HttpOnly cookie, separate from the staff login. The database holds only its hash. The name and phone number are what the sender typed, not verified.
- **What a sender sees:** their own messages and files, fixed questions, and the numbers of approved records. The agent words its own questions and may name owners it looked up, so its wording is never shown there.
- **Limits:** 20 messages a day for one conversation and 60 for all together, because anyone can open the page and the AI allowance is small. When the total is reached, the page is closed until the next day while staff can still add messages. A public launch would also need a limit per visitor, for example in the Vercel firewall.
- **Answers can be text, voice notes or photos.** A file stays linked to the answer it came with (`attachments.reply_id`). When the AI cannot read it, the message goes to staff with the original file.

### 5.7 Environments, secrets, regions

| Environment | Trigger                      | Database                | Blob                 | Protection                   |
| ----------- | ---------------------------- | ----------------------- | -------------------- | ---------------------------- |
| Development | local (`vercel env pull`)    | Neon dev branch         | non-production store | —                            |
| Preview     | every non-`main` branch / PR | Neon `preview/<branch>` | non-production store | Vercel Deployment Protection |
| Production  | merge to `main`              | Neon production branch  | production store     | WAF, rate limits             |

- Secrets live only in Vercel environment variables, scoped per environment. The repository contains a complete `.env.example` with no real values. Blob uses OIDC credentials where possible. `BLOB_READ_WRITE_TOKEN` is used only where client-upload token generation requires it.
- **Region: Singapore** for all three. Vercel Functions `sin1` (set in `vercel.json` `regions`; Hobby allows one region), Neon `aws-ap-southeast-1`, and the Blob store in `sin1`. Users are in Pakistan.
  - **Region availability (checked 22 Dec 2026):** Vercel offers Mumbai `bom1` but no Middle East region. Neon has no Mumbai or Middle East region (its AWS regions are N. Virginia, Ohio, Oregon, Frankfurt, London, Singapore, Sydney, São Paulo). So the regions near Pakistan offered by both are **Singapore and Frankfurt**.
  - **Measured from the development machine** (TCP connect to AWS regional endpoints, 5 samples each): Singapore ≈ 124–140 ms, Mumbai ≈ 152–196 ms, Frankfurt ≈ 180–245 ms. Singapore is the fastest option that both providers offer.
  - Neon and Blob regions can't be changed after creation, so they are set correctly from the start.
- **Rollback:** Vercel **Instant Rollback** for code. For data, expand/contract migrations, plus Neon point-in-time restore to a new branch for data recovery.

### 5.8 Vercel plan

|                             | Hobby (free)                              | Pro ($20 per developer seat per month + usage) |
| --------------------------- | ----------------------------------------- | ---------------------------------------------- |
| Function max duration       | 300 s                                     | 800 s                                          |
| Cron Jobs                   | once per day                              | once per minute                                |
| Memory                      | 2 GB / 1 vCPU                             | up to 4 GB / 2 vCPU                            |
| Runtime logs                | 1 hour                                    | 1 day                                          |
| Exceeding included usage    | feature **paused, typically for 30 days** | billed on demand, with Spend Management        |
| Team collaboration and RBAC | —                                         | yes                                            |

**Decision for the demo: Hobby (free).** For the demo this means:

- Job steps are designed to finish within 300 s.
- Background jobs start straight away through `waitUntil`. The cron sweeper runs **once a day**, and failed jobs can also be retried from the UI.
- Demo traffic stays well inside Hobby's included usage.

Pro would only matter for a real production launch, which would need per-minute recovery and steps longer than 300 s.

### 5.9 Paid services: all need your approval

Nothing below is bought or connected without your explicit approval. "Free option" means usable without payment, with the limits shown.

| Service                         | Needed for                                           | Free option and its limits                                                 | Paid tier needed for production                                                                            | Status                                                                                                       |
| ------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Vercel                          | Hosting (mandatory)                                  | Hobby (see 5.8)                                                            | Pro: $20 per developer seat per month + usage                                                              | **Demo: Hobby (free)**                                                                                       |
| Neon Postgres                   | Database (managed, pooled)                           | Free: 6 h restore window, no scheduled backups                             | Launch or Scale                                                                                            | **Demo: Free**                                                                                               |
| Vercel Blob                     | Object storage                                       | Available on Hobby, with usage limits                                      | Usage-billed on Pro                                                                                        | **Demo: Hobby allowance.** To be confirmed against Vercel's Blob pricing page                                |
| Claude API (Anthropic)          | —                                                    | None. Claude Pro does not cover API usage                                  | Pay-as-you-go through the Claude Console                                                                   | **Not used.** Groq free tier chosen instead                                                                  |
| Groq (Whisper large-v3)         | Voice-note transcription (Claude has no audio input) | Free plan exists; its audio limits are unclear from the docs               | ~$0.111 per audio hour (large-v3) or $0.04 (turbo). Minimum 10 s billed per request, so a demo costs cents | **✅ Approved 22 Dec 2026** (the owner has a Groq API key). Urdu accuracy must be checked on our own samples |
| Google Gemini (alternative STT) | Voice-note transcription                             | Free tier, but **free-tier data may be used to improve Google's products** | Paid per minute of audio                                                                                   | Not recommended: adds a second AI vendor, and the free-tier data terms are a poor fit for resident data      |
| OpenAI API                      | —                                                    | —                                                                          | —                                                                                                          | **Not used** unless you approve it. Its current transcription models retire on 26 Feb 2027                   |

Everything else in the stack is open-source software with no service fees: Node.js, pnpm, Next.js, React, NestJS, Prisma ORM, TypeScript, Zod, the MCP SDK, ESLint, Vitest, Prettier. GitHub's integration with Vercel is free.

---

## 6. Open decisions (need approval)

1. **TypeScript 6.0.3 instead of 7.1.2**, re-evaluated when the toolchain supports 7.
2. **MCP SDK v2** split packages instead of `@modelcontextprotocol/sdk` 1.x.
3. **OpenAI SDK:** excluded by default (second paid AI API). Added only with approval.
4. ~~PostgreSQL~~: **settled.** The brief requires it.
5. **Release-age guard:** for the demo, install the newest stable versions listed in §1. The 3-day guard in the upgrade policy applies only to later upgrades.
6. **ESM** for the NestJS app, **Vitest** for tests, **ESLint** (not oxlint) across the monorepo.
7. **Security overrides** for `effect`, `mysql2` and `minimatch` (§4) instead of waiting for upstream releases.
8. **ESLint 10.17.0 with three tested peer-range exceptions** instead of the end-of-life ESLint 9.
9. **Deployment:** two Vercel projects (web, api), with MCP inside the api project, on **Vercel Hobby (free)**.
10. **Background jobs:** Postgres outbox + `waitUntil` + a daily Cron sweeper + manual retry from the UI. Vercel Queues and Workflows deferred while they (or their NestJS support) are Beta.
11. **Neon plan:** Free.
12. **Region:** Singapore (`sin1` / `aws-ap-southeast-1`) for functions, database and Blob. Users are in Pakistan (§5.7).
13. **Realtime:** a page that waits for the agent refetches every 2.5 seconds. Changed from SSE in phase 5: an agent run takes seconds, and an open connection per page would use up function time on Vercel.
    Staff login uses sessions in the database: a random token in an HttpOnly, SameSite=Lax cookie, stored only as a SHA-256 hash, valid for 12 hours. Passwords are hashed with scrypt from Node's own crypto module, so no login library or service is needed.
    Accounts are created by admins, not by sign-up, because the inbox holds residents' data. The person gets a password link that works once and for three days; only its hash is stored, and the secret stands after the `#` in the address, so it does not reach server logs. The link is sent by email through any SMTP account (added on 22 Dec 2026, when the owner provided one), with `nodemailer`. The app requires encryption before it logs in to the mail server, and logs only error codes. The admin also sees the link, because an email can fail or end up in spam. The address in the link comes from `WEB_URL`, never from the request, so nobody can make the app send a link to another website. Without an SMTP account the admin passes the link on.
    Lists are read by page number and return the total number of rows, so the tables can show "1–10 of 43" and link to every page. Cursors would be faster for very long lists, but cannot do either, and the inbox of one society is small enough.
14. ~~Claude API account~~: **not needed.** The owner chose the Groq free tier for the agent, vision and speech-to-text (§2 "Groq").
15. ~~Speech-to-text~~: **approved.** Groq Whisper large-v3. `GROQ_API_KEY` goes only in a git-ignored `.env` and in Vercel environment variables.
16. **Docker Compose** for local runs (required by the brief). Production stays on Vercel.
