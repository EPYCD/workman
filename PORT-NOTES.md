# Upstream port through 2026-12-20

Branch `port/upstream-2026-12-20`, cut from Workman `main` at `5a7e442`. It ports upstream
Vikunja `67b981efa..upstream/main` (261 commits, 11 to 20 December 2026) the same way as
EPYCD/workman#47: one `cherry-pick -x` per commit, dependency bumps grouped into single
commits, generated code regenerated at the end. Commits that needed changes say why in
their message and keep the "(cherry picked from commit ...)" line.

## Summary

| Result | Commits |
|---|---|
| taken (clean cherry-pick) | 118 |
| adapted (cherry-picked, then changed to fit Workman) | 31 |
| taken (grouped into a dependency commit) | 26 |
| partly taken (dependency commit, some packages only) | 2 |
| regenerated (yaegi bot commits, replaced by our own regeneration) | 10 |
| skipped | 74 |
| **total** | **261** |

So 177 of 261 upstream commits are in, wholly or partly (149 as their own commits), and 74
are skipped. Of the skipped ones, 31 are upstream CI, infra, release, swagger, lock churn
or dependency majors Workman does not want; 43 are features or fixes that do not fit
Workman. The biggest groups: upstream's task references (13), which collide with Workman's
own task references; the project move access cleanup (6) and its UI (6), which need
upstream's `project_ancestors` table; and the vue-query based bulk selection and CalDAV
token UIs (10).

Two commits from before the range were needed as prerequisites:

- `8cd08e15c` test: don't sit through real retry delays (whole commit; adds `utils.RetryBaseDelay`).
- `92f7edf0a` refactor(humabridge): export the echo-context accessor (only `humabridge.EchoContextFrom`).

Workman commits on top of the picks:

- `0cf2602c3` fix(tasks): restore a repeating task's dates when undoing completion in Workman's task detail
- `063c01476` test(webtests): add the link share token helper the GET /user test needs
- `0e7029879` fix(auth): add finishLoadedUser for the exact issuer and subject match
- `77d7766f3` fix(tasks): give the bulk selection conflict Workman's free code 4055
- `e449c63ac` fix(deps): take upstream's Go module updates through 2026-12-17
- `8647e836a` chore(veans): take upstream's dependency updates through 2026-12-17
- `38e64fc49` fix(deps): take upstream's frontend dependency updates through 2026-12-20
- `2210b824a` chore: regenerate the frontend API client and yaegi symbols
- `e6c7bb6db` fix(migration): stop two upstream migrations reading tables Workman lacks
- `f2dd96fac` fix(frontend): keep the typecheck baseline after the port
- `0b85e0f2c` test(editor): mock getImageBlobUrl after the attachment hardening
- `df528d84e` test(webtests): expect Workman's bulk limit code 4054

## New migrations

All five run on start, in this order. All were run against a restore of the live board
database (see Checks).

| ID | From | What it touches |
|---|---|---|
| `20261104201606` | `c45e1812d` | Adds `webhooks.is_enabled` (boolean, default true) and `webhooks.owner_id` (bigint, default 0, indexed), then sets `owner_id = created_by_id` on every webhook row. |
| `20261215120000` | `54dad483a`, adapted | Deletes `team_projects` rows whose team no longer exists. Upstream also cleans `user_invite_link_teams`; Workman has no such table, so that part is removed (e6c7bb6db). |
| `20261217124825` | `3580d2e37` | Deletes duplicate `totp` rows per user (keeps the enabled one, else the lowest id) and adds the unique index `UQE_totp_user_id`. `20260720120000` is told to leave that index to it. |
| `20261217124826` | `6808d0f63`, adapted | Sets `webhooks.is_enabled = false` on project webhooks whose owner is not an admin and no longer owns, is shared on, or is in a team shared on the project or one of its parents. Upstream joins `project_ancestors`; Workman walks `parent_project_id` instead (e6c7bb6db). |
| `20261217124827` | `6d21f0dab` | Trims `users.name` to 250 characters where longer. |

On the restored live data: 169 migrations were recorded before and 174 after. The one
webhook stays enabled, with `owner_id` set to its creator. `totp` has the new unique
index. No user name was over 250 characters. No migration errors.

## Risks

- **Two upstream migrations would have crash-looped the board.** `20261215120000` and
  `20261217124826` read tables Workman does not have (`user_invite_link_teams`,
  `project_ancestors`), as upstream's `upload_file_id` read did on 13 December. Both are
  rewritten for Workman's schema. Check this for every future port.
- **Webhooks can now be disabled.** Delivery skips webhooks with `is_enabled = false`, and
  `20261217124826` disables project webhooks whose owner lost access. Marshal relies on a
  board webhook. On the live data it stays enabled, but if a webhook owner later loses
  access to the project, the webhook goes quiet until someone re-enables it. A new enable
  action (`POST /api/v2/projects/{p}/webhooks/{id}/enable`) and a button in webhook
  settings are included.
- **Error codes.** Upstream's new 4043 (bulk task limit) and 4045 (bulk selection conflict)
  collide with Workman's NonCanonicalScopePath and FileIsTooLarge. Workman uses 4054 and
  4055. Clients that copy upstream's codes would get them wrong.
- **Attachment hardening (6b0f0d5a7).** Non-image attachments now download as
  `application/octet-stream`, SVGs show as data URLs, and the editor only shows real images.
  Upstream's tests for this target files Workman lacks, so it is covered by Workman's own
  editor tests only.
- **Sentry redaction not ported.** `ecef661ca` and `67f7afa23` redact share credentials and
  OAuth codes from Sentry events, but extend upstream's `sentryFilters` helper, which
  Workman never took. If the frontend Sentry DSN is ever set, port that helper first.
- **Frontend tests trail upstream.** Several upstream test files were dropped because they
  mock upstream-only modules (vue-query modules, `userSearch`, the draggable factory).
- **Not taken:** `@sentry/vue` 11, Node 26, pnpm 12.29, Playwright 1.66, newer dev tooling.

## Follow-up: Playwright regressions on PR #50

GitHub's Playwright run failed three tests on this branch (all shards of #49 passed). Each
came from this port:

1. **project-sidebar-drag-handle.spec.ts "sits outside the link, over the project color".**
   Caused by `587dd810c` and `3a5f90c72`: the handle offset assumed upstream's sidebar. In
   Workman the bubble is centred in a 1.5rem wrapper right after the 2rem collapse button,
   so the handle sat exactly 2px off (measured: 2, the test allows less than 2), in LTR and
   RTL. Fixed in the code (48f6ebfb8): the offset follows Workman's geometry, one logical
   value for both directions, centred on the row. Ships in the image.
2. **recurrence.spec.ts "undo restores the previous schedule".** The spec from `f7a41e5cb`
   waits for a PATCH, which is how upstream's vue-query client saves. Workman's task detail
   saves every change, the undo included, through the v1 task update (POST), so the wait
   timed out while the undo worked. The test was wrong for Workman: it now accepts either
   method and keeps every check on the restored schedule (58319340c). Test only.
3. **session-refresh.spec.ts "transparently retries ... rotates the JWT".** Caused by taking
   `103fdb69b` (refuse the cookie refresh from origins allowed only by a wildcard-port CORS
   pattern) without `4ba8f983e`, the upstream CI change that gives the e2e API an explicit
   origin. With no `VIKUNJA_CORS_ORIGINS` the e2e API ran on the `http://127.0.0.1:*`
   default, so the refresh was refused and the test was signed out. Fixed by taking
   `4ba8f983e` (527954dc2). CI config only.

**Live board and number 3: no rollback needed.** Production sets
`VIKUNJA_CORS_ORIGINS=https://workman.kaoxhq.tech` and the same public URL, with no `:*`
pattern, so the guard cannot fire there. Checked on throwaway instances of the live image:
with production's settings, logging in and refreshing with Origin
`https://workman.kaoxhq.tech` returns 200 and a new token. With CI's old settings the same
refresh returns 401 "No refresh token provided", and with the CI fix it returns 200.

Follow-up commits: `527954dc2` (upstream `4ba8f983e`), `48f6ebfb8`, `58319340c`. The rebuilt
image `ghcr.io/epycd/workman:port-20261220-fix1` (`sha256:e477757a0455`) is live; only the
sidebar CSS changed in what ships.

## Checks

Everything below was run on this branch on 2026-12-20. Go 1.27.0, Node 24.20.0 (Workman's
pin), pnpm 12.26.0 (the `packageManager` pin). Output was saved to files and read from there.

Backend:

- `go build ./...`: OK. `go vet ./...`: clean.
- `mage lint` (golangci-lint 2.14.0, built with Go 1.27): 0 issues.
- `mage test:feature`: 56 packages ok, 2 with no test files, 0 failed. Includes
  `pkg/models` and `pkg/migration`, where the five new migration tests pass.
- `mage test:web`: `pkg/webtests` ok. The first run had 1 failing subtest
  (`TestBulkTaskV2/selector`, expecting upstream's code 4043); fixed in df528d84e and rerun.

veans (changed in this port):

- `go build ./...` and `go vet ./...`: OK.
- `go test -short ./...`: 28 packages ok, 0 failed.
- e2e suite (`go test ./e2e/`) against a throwaway instance of the new image, set up the way
  CI sets it up: 33 passed, 1 skipped (a known Workman difference the test itself names),
  0 failed.

Frontend (`frontend/`):

- `pnpm install`: OK.
- `pnpm lint`: 0 errors, 15 warnings (all pre-existing kinds: default props, axios).
- `pnpm lint:styles`: clean.
- `pnpm typecheck:gate`: 1548 errors, baseline 1548, no file gained errors.
- `pnpm test:unit`: 157 test files, 2052 tests, all passed.
- Production build: done by the `docker build` frontend stage, OK.

Images and migration test:

- `docker build -t ghcr.io/epycd/workman:port-20261220 .` from the clone: OK, image
  `sha256:791c19d0e2f6`, built at commit 0b85e0f2c (later commits change only tests and
  this file).
- `docker build -f deploy/Dockerfile.marshal -t ghcr.io/epycd/marshal:port-20261220 veans`: OK.
- Dump of the live board database: `/srv/backups/workman/pre-port-20261220.dump`
  (2.5 MB, 42 tables).
- Restored into throwaway postgres `wm-port-pg` and booted `wm-port-probe` on it. Both were
  on an internal Docker network with no outbound route and no host ports, with webhooks,
  Marshal URL and mail off, so the probe could not reach Marshal or anything else.
  Migrations ran ("Ran all migrations successfully"), `/api/v1/info` returned 200 and the
  logs had no migration errors. A registered test user could create and read a project and
  a task (v1 and v2), list the project's leases on `/api/v2/projects/{id}/leases` (200)
  and load the frontend.
- The new Marshal image started, served `/healthz` with 200, and logged the same expected
  startup errors as the current `marshal:latest` on the same throwaway setup.
- All throwaway containers, the network and the volume were removed afterwards.

Playwright, after the follow-up fixes (2026-12-20, Playwright 1.65.2, Chromium 1255):

- The three specs from PR #50 via `mage test:e2e`: 10 passed, 0 failed. Before the CSS fix
  the drag handle spec failed here exactly as on GitHub (off by 2px).
- Whole suite, replaying the CI job (`.github/workflows/test.yml`: production build with
  `window.TESTING`, `../vikunja` and `vite preview` on 3456/4173, CI env, retries 2), run in
  a private network namespace so it could not touch the live board: **460 passed, 13
  failed** of 473.
  - 6 failed because they need the Dex OpenID service that CI runs beside the job
    (`openid-login.spec.ts` 1, `linked-accounts.spec.ts` 5); there is no Dex here.
  - 7 failed in `time-tracking.spec.ts`, but the cause is the clock, not the code. These
    tests passed on the same code at 22:07 and failed at 23:20 and again at 23:40 under both
    harnesses. The time-entry factory writes local wall-clock time and the list's default
    filter is a day window, so the tests fail in the last hours before midnight. The port
    does not touch this test or its factory.
- Whole suite through `mage test:e2e` first: 432 passed, 41 failed. Most of the extra
  failures come from mage's harness: it passes `API_URL` with a trailing slash, so helpers
  such as `updateUserSettings` request `/api/v1//user` (404). `main` has the same magefile,
  so this predates the port. Every spec that failed only under mage passed in the CI replay.

## Every upstream commit

| Commit | Date | Subject | Result | Reason |
|---|---|---|---|---|
| `7f6bf00e4` | 2026-12-13 | chore(i18n): update translations via Crowdin | taken | Clean cherry-pick. |
| `2218d956f` | 2026-12-11 | fix(cron): recover panicking jobs and report them to Sentry | taken | Clean cherry-pick. |
| `e4d41c765` | 2026-12-11 | fix(migration): keep a failing failure report from re-running the import | adapted | Failure report wrapped in recover in Workman's migration listener; FinishMigration kept. |
| `392839033` | 2026-12-11 | fix(db): panic instead of exiting when a transaction cannot begin | taken | Clean cherry-pick. |
| `dc31fb2db` | 2026-12-14 | fix(deps): update dependency vue-i18n to v11.4.29 | taken (grouped) | In 38e64fc49: vue-i18n 11.5.1. |
| `4604d281d` | 2026-12-14 | fix(deps): update module github.com/labstack/echo/v5 to v5.5.0 | taken (grouped) | In e449c63ac: echo v5.5.0. |
| `8346f18ae` | 2026-12-14 | fix(deps): update module charm.land/bubbletea/v2 to v2.3.0 | taken (grouped) | In 8647e836a (veans): bubbletea v2.4.1. |
| `a7ba00caa` | 2026-12-14 | fix(deps): update module github.com/arran4/golang-ical to v0.4.0 | taken (grouped) | In e449c63ac: golang-ical v0.4.0. |
| `b6e53469a` | 2026-12-14 | fix(deps): update dependency @sentry/vue to v11.26.0 | skipped | @sentry/vue 11 is a major bump; Workman is on 10.72.0. |
| `3dfa15f7c` | 2026-12-14 | chore(deps): update node.js to v26.15.0 | skipped | Node 26; Workman pins Node 24. |
| `a343b269a` | 2026-12-14 | chore(deps): update dependency @playwright/test to v1.66.0 | skipped | Playwright 1.66 needs the CI e2e browser image bumped with it. |
| `67cb58097` | 2026-12-14 | chore(deps): update axllent/mailpit docker tag to v1.35.1 | skipped | Upstream CI or infra. |
| `c25e1d3c3` | 2026-12-14 | fix(deps): update golang.org/x | taken (grouped) | In e449c63ac: golang.org/x modules. |
| `63d4c8c4a` | 2026-12-14 | fix(deps): update tiptap to v3.35.2 | taken (grouped) | In 38e64fc49: tiptap 3.35.2. |
| `b8db2ea42` | 2026-12-14 | fix(deps): update module github.com/mattn/go-sqlite3 to v1.14.55 | taken (grouped) | In e449c63ac: go-sqlite3 v1.14.55. |
| `a641e49ca` | 2026-12-14 | fix(deps): update module github.com/google/jsonschema-go to v0.4.4 | skipped | Workman does not depend on jsonschema-go. |
| `fb0982fdb` | 2026-12-14 | chore(deps): update dependency go to v1.27.5 | skipped | Local mise Go version only; image builds use Workman's pinned xgo digest. |
| `3d57b5556` | 2026-12-14 | fix(deps): update module github.com/getsentry/sentry-go to v0.50.1 | taken (grouped) | In e449c63ac: sentry-go v0.50.1. |
| `808ab2063` | 2026-12-14 | fix(deps): update dependency marked to v18.4.1 | taken (grouped) | In 38e64fc49: marked 18.4.2. |
| `037d2b618` | 2026-12-14 | chore(deps): update dependency rollup to v4.70.2 | taken (grouped) | In 38e64fc49: rollup catalog 4.71.0. |
| `b42011330` | 2026-12-14 | fix(deps): update dependency @tanstack/vue-query to v5.108.7 | taken (grouped) | In 38e64fc49: @tanstack/vue-query 5.108.7. |
| `e809df54d` | 2026-12-14 | chore(deps): update dev-dependencies | partly taken | vite 8.4.3 and ws 8.23.2 in 38e64fc49; other dev tools are pinned older in Workman and left alone. |
| `8c070e090` | 2026-12-14 | chore(deps): update softprops/action-gh-release action to v3.0.6 (#4718) | skipped | Upstream CI or infra. |
| `43e35a763` | 2026-12-14 | fix(deps): update aws-sdk-go (#4719) | taken (grouped) | In e449c63ac: aws-sdk-go-v2. |
| `567c06c0e` | 2026-12-14 | chore(deps): update node.js to v26.15.0 (#4720) | skipped | Node 26; Workman pins Node 24. |
| `c7d5e0dd2` | 2026-12-14 | fix(deps): update module golang.org/x/net to v0.65.0 (#4724) | taken (grouped) | In e449c63ac: x/net v0.65.0. |
| `d7b90f786` | 2026-12-14 | chore(deps): update overrides (#4717) | taken (grouped) | In 38e64fc49: pnpm overrides. |
| `66d5d02e7` | 2026-12-14 | chore(deps): update pnpm to v12.29.0 (#4721) | skipped | Workman pins pnpm 12.26.0 in package.json and its Dockerfile. |
| `06fbfd28f` | 2026-12-14 | docs(security): list more recurring reports that are not vulnerabilities | taken | Clean cherry-pick. |
| `b9d5465b7` | 2026-12-14 | [skip ci] Updated yaegi symbols | regenerated | Bot commit; symbols regenerated for Workman in the yaegi commit instead. |
| `6047afb63` | 2026-12-14 | fix(deps): update dependency vue-router to v5.7.1 | taken (grouped) | In 38e64fc49: vue-router 5.7.2. |
| `a7ee00d39` | 2026-12-14 | fix(deps): update dependency @sentry/vue to v11.27.0 (#4722) | skipped | @sentry/vue 11 is a major bump; Workman is on 10.72.0. |
| `e635d8a6a` | 2026-12-14 | fix(deps): update dependency vue-i18n to v11.5.0 | taken (grouped) | In 38e64fc49: vue-i18n 11.5.1. |
| `9bfc7ad50` | 2026-12-14 | chore(deps): lock file maintenance | skipped | Lock file churn; Workman's lock was regenerated by pnpm install for the taken bumps. |
| `8dc5dc534` | 2026-12-14 | fix(webhooks): load the event project as the webhook creator | taken | Clean cherry-pick. |
| `caa75ece7` | 2026-12-14 | fix(user): invalidate previous password reset tokens on request | taken | Clean cherry-pick. |
| `4b24cff62` | 2026-12-14 | fix(user): invalidate previous account deletion tokens on request | taken | Clean cherry-pick. |
| `178aca236` | 2026-12-14 | fix(metrics): share one registry across event and HTTP startup | taken | Clean cherry-pick. |
| `c5241a411` | 2026-12-14 | fix(events): cap concurrent handlers at 30% of the database pool | taken | Clean cherry-pick. |
| `603c8028d` | 2026-12-14 | fix(api/v2): hash the response body for read ETags | adapted | ETag hashing applied; Workman's tasksReadByIndex route kept. |
| `2f97b139c` | 2026-12-14 | refactor(caldav): compute task ETags with utils.ETag | taken | Clean cherry-pick. |
| `ffbe2a590` | 2026-12-14 | test(caldav): expect the full-hash task ETag format | taken | Clean cherry-pick. |
| `263a3713d` | 2026-12-14 | fix(quick-add): ignore trailing whitespace after ordinal dates | taken | Clean cherry-pick. |
| `79e58cf95` | 2026-12-14 | fix(caldav): stop unescaping VTODO descriptions twice | taken | Clean cherry-pick. |
| `d92d0a846` | 2026-12-14 | fix(caldav): keep escaped commas inside a CATEGORIES value | taken | Clean cherry-pick. |
| `fea9aca48` | 2026-12-14 | fix(task): return related tasks in a fixed order | taken | Clean cherry-pick. |
| `d1b565672` | 2026-12-14 | fix(caldav): render RELATED-TO lines in a stable order | taken | Clean cherry-pick. |
| `b5e49eac0` | 2026-12-14 | fix(task): return the stored reminders after an update | taken | Clean cherry-pick. |
| `37e451d7e` | 2026-12-14 | fix(labels): return the stored labels after an update | taken | Clean cherry-pick. |
| `587dd810c` | 2026-12-14 | fix(frontend): move sidebar drag handle out of the project link | adapted | Drag handle moved; Workman frontend uses camelCase maxPermission. Handle offset fixed for Workman's sidebar in 48f6ebfb8. |
| `3a5f90c72` | 2026-12-14 | fix(frontend): keep sidebar drag handle clickable and aligned in RTL | taken | Clean cherry-pick. Its RTL offset is replaced by Workman's single logical offset in 48f6ebfb8. |
| `bd5744c73` | 2026-12-14 | fix(health): ping the database without reserving a second connection | taken | Clean cherry-pick. |
| `64c8eb500` | 2026-12-14 | feat(db): report sustained pool exhaustion and transaction callers | adapted | Pool watchdog hooked into Workman's db.go, keeping the ParadeDB and unaccent checks. |
| `e45d47611` | 2026-12-14 | fix(doctor): share the single-connection database ping with health checks | taken | Clean cherry-pick. |
| `96393b545` | 2026-12-14 | fix(security): disable MPTCP in the OpenRC service | taken | Clean cherry-pick. |
| `f321e1fe0` | 2026-12-14 | fix(ci): check out the approved PR head sha in preview workflow | skipped | Upstream CI or infra. |
| `087d68c4d` | 2026-12-14 | fix(ci): keep fetching the PR ref and verify the approved sha | skipped | Upstream CI or infra. |
| `d7ebc87a3` | 2026-12-14 | fix(api): honour service.enableuserdeletion on v2 deletion routes | taken | Clean cherry-pick. |
| `a23138240` | 2026-12-14 | fix(openid): do not exit the process when a required provider is down on a request | taken | Clean cherry-pick. |
| `7853d358a` | 2026-12-15 | [skip ci] Updated yaegi symbols | regenerated | Bot commit; symbols regenerated for Workman in the yaegi commit instead. |
| `258489939` | 2026-12-15 | fix(kanban): reject sidebar projects dropped into task lists | adapted | Component change only; the upstream helper it used is not in Workman. |
| `ee4581c67` | 2026-12-15 | test(kanban): select draggables through the shared component factory | skipped | Test harness change for an upstream draggable factory Workman does not have. |
| `a3e54f969` | 2026-12-15 | fix(auth): ignore cancelled user refreshes when the API changes | skipped | Workman refreshes the user through axios; the cancellation path does not exist. |
| `d4e1ce0a0` | 2026-12-15 | fix(filters): discard stale autocomplete results after edits | adapted | Component fix taken; its test mocks an upstream userSearch module Workman lacks, so the test file was reverted in f2dd96fac. |
| `90d23ffd1` | 2026-12-15 | fix(sentry): filter detached node exceptions on translated pages | skipped | Workman has no sentryFilters helper (added upstream before this range). |
| `cf08ba1d8` | 2026-12-15 | fix(frontend): detach native dragend before a list unmounts | skipped | Touches an upstream Draggable wrapper Workman does not have. |
| `3e23e6d72` | 2026-12-15 | test(frontend): find the draggable wrapper used by each view | skipped | Test harness change for an upstream draggable wrapper Workman does not have. |
| `f80166466` | 2026-12-15 | feat(migration): retry transient failures while reading JSON responses | taken | Clean cherry-pick. |
| `87ae5bfd4` | 2026-12-15 | fix(migration): retry incomplete Microsoft To Do pages | taken | Clean cherry-pick. |
| `8efbe4cce` | 2026-12-15 | fix(migration): retry Todoist snapshot and page reads | taken | Clean cherry-pick. |
| `4f225b68d` | 2026-12-15 | fix(migration): retry Planka reads within the import budget | taken | Clean cherry-pick. |
| `09c0a7c8c` | 2026-12-15 | refactor(migration): remove superseded GET helpers | taken | Clean cherry-pick. |
| `7dc390071` | 2026-12-15 | fix(migration): share the retry limit across Kaneo JSON reads | taken | Clean cherry-pick. |
| `3cfb2959f` | 2026-12-15 | fix(migration): retry individual Trello pages and attachment metadata | taken | Clean cherry-pick. |
| `a4927f85f` | 2026-12-15 | fix(teams): delete shares and invite links of empty sso teams | adapted | Team share deletion kept; Workman has no invite links, so that part and its test are dropped. |
| `68e0712c6` | 2026-12-15 | fix(teams): only clean up empty teams that have an external id | taken | Clean cherry-pick. |
| `54dad483a` | 2026-12-15 | fix(migration): delete shares and invite links of deleted teams | adapted | Migration 20261215120000 also deleted from user_invite_link_teams, which Workman lacks; fixed in e6c7bb6db to clean team_projects only. |
| `e018ea65d` | 2026-12-15 | [skip ci] Updated yaegi symbols | regenerated | Bot commit; symbols regenerated for Workman in the yaegi commit instead. |
| `725863bcf` | 2026-12-15 | fix(ci): ignore future-dated commits in review turn label | skipped | Upstream CI or infra. |
| `1e5fe903b` | 2026-12-15 | fix(ci): pin mage version in release workflow | skipped | Upstream CI or infra. |
| `2fd4ca391` | 2026-12-15 | fix(dev): verify scalar bundle checksum before writing | taken | Clean cherry-pick. |
| `89cdd1453` | 2026-12-15 | fix(tasks): cap bulk task updates at 250 tasks | taken | Clean cherry-pick. |
| `0202bdd91` | 2026-12-15 | feat(i18n): add message for bulk update task limit error | adapted | Error code 4043 is Workman's NonCanonicalScopePath, so the bulk limit error uses 4054. |
| `d82f20d4b` | 2026-12-15 | refactor(tasks): move limit comment off the swagger-visible field | taken | Clean cherry-pick. |
| `bde778343` | 2026-12-15 | [skip ci] Updated yaegi symbols | regenerated | Bot commit; symbols regenerated for Workman in the yaegi commit instead. |
| `ca6c64a0b` | 2026-12-15 | feat(caldav): issue API tokens from CalDAV settings | skipped | CalDAV token UI built on upstream vue-query modules Workman lacks. |
| `b46307ea9` | 2026-12-15 | refactor(frontend): share the API token expiry picker | skipped | CalDAV token UI built on upstream vue-query modules Workman lacks. |
| `d892ceec5` | 2026-12-15 | feat(caldav): let users select token expiry | skipped | CalDAV token UI built on upstream vue-query modules Workman lacks. |
| `1785eee90` | 2026-12-15 | feat(caldav): allow naming tokens in the creation form | skipped | CalDAV token UI built on upstream vue-query modules Workman lacks. |
| `54832a822` | 2026-12-15 | fix(veans): cap server-driven list pagination | taken | Clean cherry-pick. |
| `13d58a253` | 2026-12-15 | fix(user): keep a disabled account disabled on lockout and password reset | taken | Clean cherry-pick. |
| `76edad4f8` | 2026-12-15 | fix(user): stop UpdateUser from writing the status column | taken | Clean cherry-pick. |
| `4a1949bce` | 2026-12-15 | fix(sessions): delete pending OAuth codes when revoking all sessions | taken | Clean cherry-pick. |
| `305bd718d` | 2026-12-15 | fix(models): close and stream attachment files when duplicating | taken | Clean cherry-pick. |
| `888720944` | 2026-12-15 | fix(attachments): hide internal upload error text | taken | Clean cherry-pick. |
| `83873b10e` | 2026-12-15 | fix(caldav): answer each task once in calendar-multiget | taken | Clean cherry-pick. |
| `426429cb5` | 2026-12-15 | fix(migration): stop todoist pagination on repeated cursor or page cap | taken | Clean cherry-pick. |
| `831b8d880` | 2026-12-15 | fix(license): cap the license server response size | taken | Clean cherry-pick. |
| `98532babe` | 2026-12-15 | fix(avatar): require 200 and cap the gravatar response size | taken | Clean cherry-pick. |
| `d51f29f71` | 2026-12-15 | fix(routes): let service.trustedproxies narrow proxy trust | taken | Clean cherry-pick. |
| `7373da785` | 2026-12-15 | docs(config): correct trustedproxies and ipextractionmethod comments | taken | Clean cherry-pick. |
| `21654be46` | 2026-12-15 | fix(audit): cap the request path stored in admin access denied entries | taken | Clean cherry-pick. |
| `b625fa69e` | 2026-12-15 | fix(audit): cap the client-chosen request id in audit entries | taken | Clean cherry-pick. |
| `a00c26341` | 2026-12-15 | feat(mailer): add forcestarttls setting to require STARTTLS | taken | Clean cherry-pick. |
| `a075bbef0` | 2026-12-15 | fix(veans): strip control characters from project titles in the picker | taken | Clean cherry-pick. |
| `1e8ce7319` | 2026-12-15 | fix(veans): sanitize config- and server-derived values in prime prompt | taken | Clean cherry-pick. |
| `f5a095c47` | 2026-12-15 | fix(desktop): validate the quick entry shortcut before registering it | taken | Clean cherry-pick. |
| `c98706428` | 2026-12-15 | fix(frontend): require a non-Shift modifier when recording the quick entry shortcut | taken | Clean cherry-pick. |
| `a8dfa301a` | 2026-12-15 | fix(frontend): show OpenID callback error text only when state matches | taken | Clean cherry-pick. |
| `7f2320e09` | 2026-12-16 | feat(sharing): require min length for link share passwords (#4772) | taken | Clean cherry-pick. |
| `103fdb69b` | 2026-12-15 | fix(auth): refuse cookie token refresh from wildcard-port CORS origins | taken | Clean cherry-pick. |
| `4ba8f983e` | 2026-12-15 | ci: allow the e2e frontend origin explicitly in CORS | taken | Skipped at first as upstream CI, taken in the follow-up (527954dc2): Workman runs this workflow and 103fdb69b needs it. |
| `df001ad2a` | 2026-12-15 | docs: note exact CORS origin for split-port dev setups | skipped | Docs page Workman does not carry. |
| `ea9671fc1` | 2026-12-16 | refactor(auth): move the refresh origin guard into a route middleware | adapted | Refresh origin guard moved to middleware; Workman has no corsOriginAllowed helper. |
| `79c3b5b07` | 2026-12-15 | fix(richtext): only write valid usernames as raw mention markdown | taken | Clean cherry-pick. |
| `6503e4383` | 2026-12-15 | fix(richtext): resolve mentions only for users with project access | taken | Clean cherry-pick. |
| `ad42a926e` | 2026-12-16 | refactor(models): resolve readable teams in one query | taken | Clean cherry-pick. |
| `aa083124c` | 2026-12-16 | [skip ci] Updated yaegi symbols | regenerated | Bot commit; symbols regenerated for Workman in the yaegi commit instead. |
| `11d054e1c` | 2026-12-16 | feat(attachments): share files when duplicating tasks and projects | adapted | Shared attachment files on duplicate; Workman's old-ID bookkeeping kept. |
| `efd277c7f` | 2026-12-16 | fix(migration): preserve shared attachments across export and import | skipped | Workman's export and import structure has diverged; would need a redesign, not a port. |
| `9309dc125` | 2026-12-16 | fix(migration): update only the cover column when importing attachments | adapted | Column-only cover update applied in Workman's createAttachmentFromProvider. |
| `54aa71b97` | 2026-12-06 | feat(migration): add task_references table | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `a6997a0d3` | 2026-12-06 | feat(routes): add http_url validation tag | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `d508ca255` | 2026-12-06 | feat(models): add TaskReference with URL normalization and reads | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `b70bb5d48` | 2026-12-06 | feat(models): upsert task references keyed by normalized URL | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `cb2008e89` | 2026-12-06 | feat(models): delete task references | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `731c7271a` | 2026-12-06 | feat(models): wire task references into the task lifecycle | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `f844c3cf5` | 2026-12-06 | feat(api): add /api/v2 task reference routes | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `5c567fe73` | 2026-12-06 | chore(frontend): regenerate API client for task references | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `a9ccab6c5` | 2026-12-06 | feat(frontend): add task references query module | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `be37c52f1` | 2026-12-06 | feat(frontend): show task references in the task detail | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `5a160d848` | 2026-12-16 | [skip ci] Updated swagger docs | skipped | Bot commit; Workman's CI regenerates swagger. |
| `601b85c31` | 2026-12-16 | [skip ci] Updated yaegi symbols | regenerated | Bot commit; symbols regenerated for Workman in the yaegi commit instead. |
| `523ea7e1f` | 2026-12-16 | fix(task-detail): keep a cleared end date empty | adapted | End date logic rewritten for Workman's TaskDetailView model; upstream helper file not taken. |
| `30d890abd` | 2026-11-04 | fix(models): require access to configured webhook projects | taken | Clean cherry-pick. |
| `31500d83c` | 2026-12-10 | style: expand webhook scope test literals to repository format | taken | Clean cherry-pick. |
| `906178805` | 2026-12-10 | test(models): pass purged ancestor ids in the webhook scope test | taken | Clean cherry-pick. |
| `c45e1812d` | 2026-12-16 | feat(webhooks): track the owner of each webhook | taken | Clean cherry-pick. |
| `2f65d45c6` | 2026-12-16 | feat(webhooks): deliver based on the owner's access | taken | Clean cherry-pick. |
| `bf1b49864` | 2026-12-16 | fix(models): delete webhooks with their owner's account | taken | Clean cherry-pick. |
| `31f8ad759` | 2026-12-16 | feat(webhooks): skip disabled webhooks | taken | Clean cherry-pick. |
| `23f622c77` | 2026-12-16 | feat(api): add an action to enable a disabled webhook | taken | Cherry-picked; generated client conflict resolved by regenerating it at the end. |
| `f7354d3f8` | 2026-12-16 | feat(frontend): show the webhook owner | adapted | Owner and enabled fields added to Workman's webhook model; owner column falls back to creator. |
| `fcc769421` | 2026-12-16 | feat(frontend): enable disabled webhooks from the settings | adapted | Enable action wired into Workman's webhook service via /api/v2; upstream query module and e2e spec not taken. |
| `16de9a8bb` | 2026-12-16 | refactor(models): resolve lost access through the project access query | taken | Clean cherry-pick. |
| `50e93b58b` | 2026-12-16 | feat(models): transfer kept webhooks to the acting user | taken | Clean cherry-pick. |
| `d389949cd` | 2026-12-16 | feat(models): disable kept webhooks the acting user cannot manage | taken | Clean cherry-pick. |
| `0edae0ebf` | 2026-12-16 | feat(models): revoke link shares on access removal | taken | Clean cherry-pick. |
| `87b1a9bad` | 2026-12-16 | feat(models): disable webhooks on team sync access loss | taken | Clean cherry-pick. |
| `19fe312d8` | 2026-12-16 | feat(api): accept delete_webhooks on access removal routes | taken | Clean cherry-pick. |
| `db76e08e4` | 2026-12-16 | feat(api): accept revoke_link_shares on access removal routes | taken | Clean cherry-pick. |
| `19294697e` | 2026-12-16 | feat(models): clean up access lost by moving a project | skipped | Project move access cleanup built on the project_ancestors table, which Workman does not have. |
| `e4395dcb0` | 2026-12-16 | feat(models): ask before a move removes access | skipped | Project move access cleanup built on the project_ancestors table, which Workman does not have. |
| `a87691991` | 2026-12-16 | feat(api): accept cleanup choices on project moves | skipped | Project move access cleanup built on the project_ancestors table, which Workman does not have. |
| `36ddae08c` | 2026-12-16 | feat(api): accept ask_before_access_loss on project moves | skipped | Project move access cleanup built on the project_ancestors table, which Workman does not have. |
| `9748fde9d` | 2026-12-16 | feat(frontend): add access loss cleanup query helpers | skipped | Access-loss cleanup UI, built on query modules Workman lacks. |
| `42116f451` | 2026-12-16 | feat(frontend): send cleanup choices when removing project shares | skipped | Access-loss cleanup UI, built on query modules Workman lacks. |
| `1be14aae9` | 2026-12-16 | feat(frontend): send cleanup choices when removing team access | skipped | Access-loss cleanup UI, built on query modules Workman lacks. |
| `e51da2aa0` | 2026-12-16 | feat(frontend): show cleanup choices in the sharing dialogs | skipped | Access-loss cleanup UI, built on query modules Workman lacks. |
| `36b671acd` | 2026-12-16 | feat(frontend): show cleanup choices in the team dialogs | skipped | Access-loss cleanup UI, built on query modules Workman lacks. |
| `6e09ab489` | 2026-12-16 | fix(frontend): return home after removing your own share | skipped | Part of the access-loss cleanup UI, built on query modules Workman lacks. |
| `f21b85e1c` | 2026-12-16 | feat(frontend): confirm access loss before moving a project in its settings | skipped | Project move access cleanup built on the project_ancestors table, which Workman does not have. |
| `aa86752c3` | 2026-12-16 | feat(frontend): confirm access loss before a sidebar drag | skipped | Project move access cleanup built on the project_ancestors table, which Workman does not have. |
| `5a8a3ae82` | 2026-12-16 | [skip ci] Updated swagger docs | skipped | Bot commit; Workman's CI regenerates swagger. |
| `6c74b7d46` | 2026-12-16 | feat(tasks): select bulk update tasks by a view filter | taken | Clean cherry-pick. |
| `d27b2f5c4` | 2026-12-16 | feat(api): accept the bulk task selector on v2 | taken | Clean cherry-pick. |
| `ed6f35e73` | 2026-12-16 | chore(frontend): regenerate the API client for the bulk task selector | taken | Cherry-picked; generated client conflict resolved by regenerating it at the end. |
| `a72fa515b` | 2026-12-16 | fix(tasks): move the bulk selection conflict to error code 4045 | adapted | Moved the bulk selection conflict to 4045, Workman's file too large code; Workman uses 4055 (77d7766f3). |
| `50bc238b5` | 2026-12-04 | refactor(tasks): extract bucket lookup and batch limit check from bulk create | taken | Clean cherry-pick. |
| `e60cf7b99` | 2026-12-16 | feat(tasks): land moved tasks in a chosen bucket of the target project | taken | Clean cherry-pick. |
| `3f133a632` | 2026-12-16 | fix(kanban): put a repeating task in the fallback bucket when it had none | adapted | Fallback bucket logic placed in Workman's applyDoneBucketTransition. |
| `b71255fa8` | 2026-12-16 | test(tasks): cover the target bucket of a bulk move | taken | Clean cherry-pick. |
| `64ccdae7a` | 2026-12-16 | chore(frontend): regenerate the API client for bucket_id on a bulk move | taken | Clean cherry-pick. |
| `0c9961c39` | 2026-12-16 | feat(frontend): select every task matching a view in the task selection | skipped | Bulk task selection UI built on upstream vue-query list views Workman does not have. |
| `ce0314ec0` | 2026-12-16 | refactor(frontend): let a modal mount inside a host element | skipped | Bulk task selection UI built on upstream vue-query list views Workman does not have. |
| `236e8a994` | 2026-12-16 | feat(frontend): select all matching tasks from the bulk edit bar | skipped | Bulk task selection UI built on upstream vue-query list views Workman does not have. |
| `373db0f71` | 2026-12-16 | test(frontend): cover selecting all matching tasks across pages | skipped | Bulk task selection UI built on upstream vue-query list views Workman does not have. |
| `3fe82e285` | 2026-12-16 | feat(frontend): choose a bucket when bulk moving tasks to a project | skipped | Bulk task selection UI built on upstream vue-query list views Workman does not have. |
| `14910e11b` | 2026-12-16 | test(frontend): cover bulk moving into a chosen bucket | skipped | Bulk task selection UI built on upstream vue-query list views Workman does not have. |
| `01ff26fca` | 2026-12-16 | [skip ci] Updated yaegi symbols | regenerated | Bot commit; symbols regenerated for Workman in the yaegi commit instead. |
| `877c15566` | 2026-12-16 | feat(mcp): expose task reference upserts as a typed tool | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `546e838bc` | 2026-12-16 | feat(api): return the calling API token’s permissions on token checks | taken | Clean cherry-pick. |
| `645ff65be` | 2026-12-16 | feat(veans): add a command to set task references by URL | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `daedde34a` | 2026-12-16 | feat(veans): request reference access and prompt agents to link PRs when allowed | skipped | Upstream task references feature collides with Workman's own task references (Marshal requirement quotes) and needs a new table; PR links are Marshal receipts here. |
| `f016fa1d1` | 2026-12-17 | chore(i18n): update translations via Crowdin | taken | Clean cherry-pick. |
| `72ab42cf3` | 2026-12-17 | fix(user): return the authenticated user's own email on GET /user | adapted | Its test uses a linkShareToken helper from the skipped task reference tests; helper added in 063c01476. |
| `e9e61f872` | 2026-12-17 | refactor(user): load the current user with email in a single lookup | taken | Clean cherry-pick. |
| `37c0b2905` | 2026-12-17 | [skip ci] Updated yaegi symbols | regenerated | Bot commit; symbols regenerated for Workman in the yaegi commit instead. |
| `f7a41e5cb` | 2026-11-13 | fix(tasks): restore recurring schedule when undoing completion | adapted | Undo restore rewritten for Workman's task model (dates, reminders, description). Its e2e spec adjusted to Workman's update request in 58319340c. |
| `9b56f7c96` | 2026-12-17 | refactor(tasks): share completion and undo between task details and lists | skipped | Frontend refactor onto upstream task composables Workman does not use. |
| `ec083eac0` | 2026-12-17 | fix(tasks): use the same completion and undo on Kanban and related tasks | skipped | Frontend refactor onto upstream task composables Workman does not use. |
| `70589a4cb` | 2026-12-17 | refactor(tasks): separate completion and undo from view feedback | skipped | Frontend refactor onto upstream task composables Workman does not use. |
| `74b54b906` | 2026-12-17 | feat(frontend): open project settings from the header title | skipped | Conflicts with Workman's own header design. |
| `b8dbe3e61` | 2026-12-17 | fix(kanban): fill details for tasks shown in several filter buckets | adapted | Backend fix and test; test adjusted to Workman's upsert(s, movedByID). |
| `dfe024092` | 2026-12-17 | refactor(models): export the instance admin check | taken | Clean cherry-pick. |
| `c4ad52fa1` | 2026-12-14 | fix(caldav): answer supported-report-set on calendars | taken | Clean cherry-pick. |
| `12599ffeb` | 2026-12-14 | fix(caldav): answer current-user-privilege-set on calendars | taken | Clean cherry-pick. |
| `1c9c2a56c` | 2026-12-17 | perf(caldav): batch calendar access for the home set listing | taken | Clean cherry-pick. |
| `ac0f427b3` | 2026-12-17 | feat(frontend): pin the create option in relation search (#4057) | adapted | Pinned create option tests only; the component already behaves this way in Workman. |
| `2a7aaef8a` | 2026-12-17 | [skip ci] Updated yaegi symbols | regenerated | Bot commit; symbols regenerated for Workman in the yaegi commit instead. |
| `bb25cb9c4` | 2026-12-17 | refactor(filters): let a filter group override the inherited include-nulls setting | taken | Clean cherry-pick. |
| `f6555b464` | 2026-12-17 | fix(kanban): apply each filter bucket's own include-nulls setting | adapted | Per-bucket include-nulls fix; tests adjusted to Workman fixtures. |
| `9de471512` | 2026-12-17 | fix(filters): cap expanded size of bucket_id replacements | adapted | Bucket filter size cap; an upstream test that relies on a count Workman does not return is dropped. |
| `ea1ffbfb3` | 2026-12-17 | fix(filters): reject empty filter buckets combined with or | taken | Clean cherry-pick. |
| `38cd4229d` | 2026-12-17 | fix(kanban): swap bucket filters when the request includes nulls | taken | Clean cherry-pick. |
| `c308726e9` | 2026-12-17 | fix(kanban): apply the bucket search on single-bucket loads | taken | Clean cherry-pick. |
| `9d2be0366` | 2026-12-17 | chore(deps): update dev-dependencies (#4789) | partly taken | vite and ws in 38e64fc49; other dev tools are pinned older in Workman and left alone. |
| `35744d331` | 2026-12-17 | chore(deps): update node.js to df75aad | skipped | Node 26 digest; Workman pins Node 24. |
| `18b57d81b` | 2026-12-17 | chore(deps): update ghcr.io/techknowlogick/xgo:go-1.27.x docker digest to b428ce1 (#4786) | skipped | Workman pins its own xgo builder digest. |
| `a2639639b` | 2026-12-17 | chore(deps): update overrides (#4791) | taken (grouped) | In 38e64fc49: pnpm overrides. |
| `dbfa3df1c` | 2026-12-17 | chore(deps): update postgres:19 docker digest to ffa9a69 (#4788) | skipped | Upstream CI or infra. |
| `6935b2711` | 2026-12-17 | chore(deps): update github-actions (#4790) | skipped | Upstream CI or infra. |
| `9cd46d5ed` | 2026-12-17 | fix(deps): update dependency marked to v18.4.2 (#4792) | taken (grouped) | In 38e64fc49: marked 18.4.2. |
| `237175b5f` | 2026-12-17 | fix(deps): update module github.com/zalando/go-keyring to v0.2.9 (#4796) | taken (grouped) | In 8647e836a (veans): go-keyring v0.2.9. |
| `5f972b94e` | 2026-12-17 | fix(deps): update module charm.land/bubbletea/v2 to v2.4.1 (#4800) | taken (grouped) | In 8647e836a (veans): bubbletea v2.4.1. |
| `81103e8f8` | 2026-12-17 | fix(deps): update aws-sdk-go (#4798) | taken (grouped) | In e449c63ac: aws-sdk-go-v2. |
| `bcfbe1197` | 2026-12-17 | fix(deps): update module github.com/yuin/goldmark/v2 to v2.2.0 (#4801) | taken (grouped) | In e449c63ac: goldmark v2.2.0. |
| `d1fd3b528` | 2026-12-17 | fix(deps): update module golang.org/x/crypto to v0.62.0 (#4802) | taken (grouped) | In e449c63ac: x/crypto v0.62.0. |
| `2efaa9360` | 2026-12-17 | chore(deps): update dependency rollup to v4.71.0 (#4797) | taken (grouped) | In 38e64fc49: rollup catalog 4.71.0. |
| `3a26849e5` | 2026-12-17 | chore(deps): lock file maintenance | skipped | Lock file churn; Workman's lock was regenerated by pnpm install for the taken bumps. |
| `67113626e` | 2026-12-18 | chore(i18n): update translations via Crowdin | taken | Clean cherry-pick. |
| `48a4709d4` | 2026-12-17 | fix(auth): revoke reset and pending email tokens on credential changes | taken | Clean cherry-pick. |
| `48674ea70` | 2026-12-17 | fix(caldav): bound token issuance and login comparisons | taken | Clean cherry-pick. |
| `3580d2e37` | 2026-12-17 | fix(auth): rotate pending authenticators and enforce one per user | taken | Clean cherry-pick. |
| `48977186a` | 2026-12-17 | fix(auth): return consistent login errors for inactive accounts | taken | Clean cherry-pick. |
| `4dba5caa2` | 2026-12-17 | fix(auth): honor the local login setting for password authentication | taken | Clean cherry-pick. |
| `887d900ca` | 2026-12-17 | fix(bots): reserve locked status for administrators | taken | Clean cherry-pick. |
| `fb92f83e6` | 2026-12-17 | fix(webhooks): check account and bot owner status before dispatch | taken | Clean cherry-pick. |
| `7a3fd9267` | 2026-12-17 | fix(projects): deny deletion and archive changes through share links | adapted | Link share archive guard put in Workman's checkProjectParentBeforeUpdate. |
| `6808d0f63` | 2026-12-17 | fix(migration): disable stale project webhooks after access loss | adapted | Migration 20261217124826 joined project_ancestors, which Workman lacks; fixed in e6c7bb6db to walk parent_project_id. |
| `e4a0c2b36` | 2026-12-17 | fix(shares): require project admin and scope reads by project | taken | Clean cherry-pick. |
| `b44fbda61` | 2026-12-17 | fix(tokens): check expansion scopes across query key casing | taken | Clean cherry-pick. |
| `ffd363b20` | 2026-12-17 | fix(users): respect email discovery in project searches | taken | Clean cherry-pick. |
| `6d21f0dab` | 2026-12-17 | fix(users): bound display names and decode only the initial for avatars | taken | Clean cherry-pick. |
| `ebd4aed49` | 2026-12-17 | fix(import): bound CSV records before parsing and cap retained fields | taken | Clean cherry-pick. |
| `659e015a4` | 2026-12-17 | fix(import): limit buckets per destination view | taken | Clean cherry-pick. |
| `4b7d117e2` | 2026-12-17 | fix(import): enforce remaining storage while spooling Trello and Todoist files | taken | Clean cherry-pick. |
| `5486c2d6c` | 2026-12-17 | fix(previews): fit attachments within a bounded portrait height | taken | Clean cherry-pick. |
| `580e9bb65` | 2026-12-17 | fix(richtext): bound request Markdown and reject excessive nesting | adapted | Markdown bounds applied in Workman's project update, which has no access-loss fields. |
| `7a1f76ce8` | 2026-12-17 | fix(files): enforce byte-accurate upload and body limits | taken | Clean cherry-pick. |
| `141213924` | 2026-12-17 | fix(import): spool project backgrounds within the storage budget | taken | Clean cherry-pick. |
| `efe128a09` | 2026-12-17 | fix(auth): match external issuer and subject exactly across database collations | adapted | Needs finishLoadedUser, split out of getUser upstream earlier; added in 0e7029879 with unchanged behaviour. |
| `6b0f0d5a7` | 2026-12-17 | fix(attachments): use inert download types and restrict editor image sources | adapted | Security: inert download types and image source checks applied to Workman's attachment service and editor; upstream tests target files Workman lacks. |
| `06e6a3211` | 2026-12-17 | fix(editor): enforce safe link relationships on parse and render | taken | Clean cherry-pick. |
| `2659cd5e8` | 2026-12-17 | fix(pwa): isolate API requests and clear runtime responses on upgrade and logout | adapted | PWA cache isolation and clear on logout; deleted an upstream-only test file. |
| `ecef661ca` | 2026-12-17 | fix(sentry): redact share credentials in paths and fragments | skipped | Security-relevant, but Workman has no sentryFilters helper to extend. See risks. |
| `67f7afa23` | 2026-12-17 | fix(sentry): redact OAuth callback codes, state and tokens | skipped | Security-relevant, but Workman has no sentryFilters helper to extend. See risks. |
| `297250c42` | 2026-12-17 | fix(sentry): stop recording session replays | adapted | Session replay removed from Workman's sentry.ts. |
| `fe06f0e1f` | 2026-12-17 | docs(config): describe the import storage and CSV field limits | taken | Clean cherry-pick. |
| `1d4725043` | 2026-12-17 | fix(mage): allow the e2e frontend origin to refresh sessions | adapted | CORS env for e2e added to Workman's magefile. |
| `0feda2601` | 2026-12-17 | fix(migration): show the error in the migration failed mail | taken | Clean cherry-pick. |
| `b1f70295d` | 2026-12-18 | test(richtext): use database independent input for the permission order check | taken | Clean cherry-pick. |
| `594945441` | 2026-12-18 | refactor(import): flatten project background creation | taken | Clean cherry-pick. |
| `ff3307505` | 2026-12-18 | [skip ci] Updated swagger docs | skipped | Bot commit; Workman's CI regenerates swagger. |
| `0cbe80c3c` | 2026-12-18 | [skip ci] Updated yaegi symbols | regenerated | Bot commit; symbols regenerated for Workman in the yaegi commit instead. |
| `736068afb` | 2026-12-18 | chore: v2.9.0 release preparations | skipped | Upstream release preparation. |
| `fd2d1c72f` | 2026-12-18 | fix(deps): update dependency vue-i18n to v11.5.1 (#4794) | taken (grouped) | In 38e64fc49: vue-i18n 11.5.1. |
| `ee42a22c6` | 2026-12-18 | fix(build): give each parallel upx run its own output file | taken | Clean cherry-pick. |
| `69a5f97cf` | 2026-12-18 | chore: v2.9.1 release preparations | skipped | Upstream release preparation. |
| `f2589f482` | 2026-12-19 | fix(deps): update dependency vue-router to v5.7.2 | taken (grouped) | In 38e64fc49: vue-router 5.7.2. |
| `86777e024` | 2026-12-20 | fix(deps): update dependency @sentry/vue to v11.28.0 (#4799) | skipped | @sentry/vue 11 is a major bump; Workman is on 10.72.0. |
