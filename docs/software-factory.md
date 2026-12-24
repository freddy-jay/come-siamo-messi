# The software factory

How work on "Come siamo messi?" flows from an idea to production when Claude does the
development. Goal set by the owner on 12 December 2026: **development runs unattended; a
person steps in only when something is about to reach readers.** Sources: the Claude Code
team's posts on claude.dev ("A practical guide to shipping with Claude Code", "How the Claude
Code team thinks about verification", "Our PRs doubled every 45 days", "Building effective
agent automations") and the docs at code.claude.com.

## The line between unattended and gated

| Step | Who | Gate |
|---|---|---|
| Pick up a task (project thread, issue, scheduled job) | Claude | none |
| Branch, code, `npm run check`, `npm run e2e` locally | Claude | the checks |
| Open the PR, `/code-review`, fix findings | Claude | `REVIEW.md` |
| Keep the PR green: conflicts, failing checks (`steward`) | Claude | three rounds, then escalate |
| Vercel preview of the PR | automatic | none: previews are not production |
| CI e2e run before merge (label `e2e`) | Claude, once | green on the head commit |
| **Merge to `main` = production deploy** | **the owner** | **written OK** |
| Production check at 390 px after deploy | Claude | `verifying-visuals` |

Everything above the merge row may run without anyone watching. The merge row is the only
human gate, because Vercel deploys `main` to www.comesiamomessi.it. Changes to the rules
themselves (`CLAUDE.md`, `REVIEW.md`, `.claude/`, `.github/`, `vercel.json`) are
always written by a PR the owner reads, never by the watch.

## The pieces

- **`CLAUDE.md`**: the principles, how work flows and what the code cannot show, read by every
  session. Kept short since 24 December 2026: detail that only one kind of work needs is in a skill.
- **`.claude/skills/`**: one skill per check, run in order by `preparing-a-merge`; one per kind of
  work (`writing-site-typescript`, `telling-with-data`, `styling-the-site`, `animating-the-site`,
  `syncing-data`, `adding-a-page`), loaded before starting it; `steward` holds the house rules for keeping
  a PR ready to land (not user-invocable).
- **`REVIEW.md`**: what a reviewer must look for, with severity tags. Read from `main` by
  Code Review and PR Steward, so a PR cannot loosen the rules it is judged by.
- **`.claude/settings.json` hooks**:
  - `SessionStart` (`.claude/hooks/session-start.sh`): in a cloud session, puts Node 24 on the
    PATH and installs the toolchain when the lockfile changed, so `npm run check` works from
    the first prompt. Does nothing on a local machine.
  - `PostToolUse` on edits (`.claude/hooks/format-edited.sh`): runs Prettier on the edited
    TypeScript file, so a format slip never costs a CI run.
  - No `PreToolUse` or `PermissionRequest` hook on Bash: they stop `/ship` and `/steward`
    from starting.
- **`.claude/settings.json` permissions**: a safety net for commands that cannot be undone.
  `deny` stops discarding uncommitted work, force pushes and reading `.env*` files; `ask` wants a
  person's yes before `gh pr merge` or a merge through `gh api`. The rules match the text of a
  command, so another spelling gets past them (`sh -c '…'`, `git -C . …`), and a cloud session may
  not load them: the lock on `main` is the ruleset below.
- **CI** (`.github/workflows/`): `check` once per change; `e2e` only on demand; `indexnow`
  once per successful Vercel production deploy (`deployment_status`), a few seconds with no
  `npm ci`: `scripts/indexnow.ts` sends IndexNow (Bing, Yandex) the pages whose HTML changed
  since the previous production deploy. The rules on minutes are in `CLAUDE.md`, «Minuti di
  GitHub Actions».
  `refresh-data` once a week (see «Settled decisions»).
- **Search reporting**: `npm run domanda:ricerca` (`scripts/search-demand.ts`) prints the weekly
  report from Search Console (`GSC_SERVICE_ACCOUNT_JSON`) and Bing Webmaster Tools
  (`BING_WEBMASTER_KEY`, `scripts/bing-webmaster.ts`); either source may be missing, the
  report says why. Its figures never enter the repository.
- **Commit stamp**: every commit made by Claude ends with a `Verified:` trailer saying what
  ran (`npm run check (1,234 tests)`, `npm run e2e`, `none`), so unverified commits can be
  found with `git log --grep 'Verified: none'`.

## Escalation

Claude stops and reports instead of pushing again when: a check still fails after three
rounds; a fix would change a page's question, a data source or a design rule; a finding is a
security or data-honesty issue it cannot settle; or the change touches the rule files listed
above.

## Turning misses into rules

A slip that shows up on two PRs and can be seen in a diff becomes a line in `REVIEW.md`, a
skill step, a test or a lint, through a PR the owner approves. Rules that stop catching
anything are removed. The skills and `REVIEW.md` are pruned when they grow, not only added to.

## Settled decisions

- **The merge gate is a written rule, and since 14 December 2026 a lock too.** The repository
  went public that day and the owner added a ruleset on `main`: no deletion, no force-push, a
  pull request for every change, and the `check` job green before merging (the repository
  admin may bypass it only through a pull request). The written rule still holds: Claude never
  merges, enables auto-merge or pushes to `main` without the owner's written OK in the
  conversation, and a comment on GitHub is never that OK.

- **The weekly refresh is a GitHub workflow** (owner, 23 December 2026; before, a cloud session did
  it): every Monday at 04:17 UTC `refresh-data.yml` runs `scripts/refresh-snapshots.ts`. Each sync
  script runs on its own, so a source that does not answer keeps its old snapshot and is listed;
  if a value changed, the workflow regenerates sentences and share images, runs `npm run check` and
  opens a `data:` PR with the snapshot table and the sentences before and after. A red check opens
  a draft and fails the run. It never merges. GitHub starts `check` on that PR only after
  «Approve workflows to run», because a workflow opened it. No personal access token: the
  workflow's own token is enough, with «Allow GitHub Actions to create and approve pull requests» on
  in the repository settings. What needs judgement (a source that moved, a red draft, the look of
  production) stays with Claude.

## Open decisions

Recorded here until the owner settles them:

1. **PR Steward and Code Review on GitHub** (claude.ai organisation settings), instead of
   only the local `/code-review` and `/steward`.
