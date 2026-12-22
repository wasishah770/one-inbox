# Dependency Upgrade Policy — One Inbox

Applies to every workspace package, tool and runtime in the repository. The current versions and the reasons for them are in [technology-decisions.md](technology-decisions.md).

## 1. Allowed versions

- **Stable releases only** in the application and its tooling. No `alpha`, `beta`, `rc`, `canary`, `next`, `preview`, `dev`, `nightly`, `insiders` or `experimental` builds.
- **Never trust a dist-tag alone.** Confirm the exact version has no prerelease suffix and appears in the stable version list. (Example: `prisma@latest` was `8.0.0-rc.45` at the time of the audit.)
- **Node.js:** Active or Maintenance LTS only. Even-numbered majors.
- **No deprecated packages or APIs.** Check `npm view <pkg>@<version> deprecated` and the official migration notes.

## 2. Pinning and consistency

- Exact versions only in every `package.json` (no `^` or `~`). pnpm is configured to save exact versions.
- Versions shared by more than one workspace package live in the pnpm **catalog**. Workspace packages refer to the catalog and never repeat a version number.
- `pnpm-lock.yaml` is committed. CI installs with `pnpm install --frozen-lockfile`.
- The package manager is pinned in the root `package.json` (`"packageManager": "pnpm@<exact>"`). The Node version is pinned in `.nvmrc` / `.node-version` and in the `engines` field.
- Packages that belong together move together: all `@nestjs/*`; `prisma`, `@prisma/client` and `@prisma/adapter-*`; `next` and `eslint-config-next`; `react`, `react-dom` and `@types/react`; `typescript` with `typescript-eslint`.

## 3. Supply-chain safeguards

- **Minimum release age: 3 days** (pnpm `minimumReleaseAge`). A version published less than 72 hours ago is not adopted unless it fixes a security issue that affects this project. In that case the exception is documented in the PR.
- Only allowlisted dependencies may run install scripts.
- **No paid service, paid plan or paid API is introduced or upgraded without the project owner's explicit approval.** Free and open-source options are preferred for supporting infrastructure. See §5.9 of technology-decisions.md.
- Official SDKs are preferred over community wrappers. A new dependency needs a reason: what it replaces, why the platform or an existing dependency is not enough, its maintenance activity, and its licence.

## 4. Upgrade cadence

| Type                                 | When                                                                                      | How                                         |
| ------------------------------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------- |
| Security fix (advisory affecting us) | Within 48 h (critical/high) or within 14 days (moderate)                                  | Dedicated PR, release-age exception allowed |
| Patch                                | Batched every 2 weeks                                                                     | One PR per batch                            |
| Minor                                | Monthly review                                                                            | One PR per framework group                  |
| Major                                | Planned work only                                                                         | ADR plus migration plan first (§5)          |
| Node.js LTS                          | Move to the new LTS within 3 months of it entering Active LTS. Never run past end of life | Dedicated PR                                |

## 5. Major-version upgrades

Before starting:

1. Read the official release notes and migration guide. Record the breaking changes that affect this codebase.
2. Check `engines` and `peerDependencies` of the new version **and** of every package that depends on it (for example, TypeScript 7 was held back because typescript-eslint, eslint-config-next and @nestjs/swagger did not yet support it).
3. Update [technology-decisions.md](technology-decisions.md) with the new version, the reason and the migration notes.
4. Use the official codemods and upgrade commands where they exist (for example `nest upgrade --dry-run`).

## 6. Verification (every upgrade, whatever its size)

An upgrade PR is merged only when the **whole application** passes, not just the package that changed:

- `pnpm install --frozen-lockfile` with no peer-dependency warnings, other than the exceptions listed in technology-decisions.md (each backed by a test showing it works, and re-checked on every upgrade)
- every security `override` still needed (remove any that the upstream package now covers)
- `pnpm audit --prod` shows no high or critical advisories
- type check, lint and format check for all workspaces
- unit and integration tests for all workspaces
- production builds of all apps
- Prisma: `prisma validate`, migrations applied to a fresh database, and the generated client compiles
- a smoke run of the main user flows, including AI calls against their schema validation

Upgrades are never applied to one package at a time without running this full check.

## 7. Rollback

Each upgrade is its own PR or commit, so reverting it restores the previous lockfile exactly. Database migrations that come with an upgrade must be reversible, or have a documented forward-fix plan, before merge.
