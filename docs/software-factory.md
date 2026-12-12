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
themselves (`CLAUDE.md`, `AGENTS.md`, `REVIEW.md`, `.claude/`, `.github/`, `vercel.json`) are
always written by a PR the owner reads, never by the watch.

## The pieces

- **`CLAUDE.md` / `AGENTS.md`**: conventions and architecture, read by every session.
- **`.claude/skills/`**: one skill per check, run in order by `preparing-a-merge`;
  `writing-site-typescript` before editing code; `steward` holds the house rules for keeping
  a PR ready to land (not user-invocable).
  `caveman` sets the voice of chat replies to the owner (on by default, never in anything
  persisted: copy, commits, PRs, docs).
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
- **CI** (`.github/workflows/`): `check` once per change; `e2e` only on demand. Minutes are
  counted (`CLAUDE.md`, «Minuti di GitHub Actions»).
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

- **The merge gate is a written rule, not a lock** (owner, 12 December 2026). GitHub branch
  protection and rulesets need GitHub Pro on a private repository; the owner chose to keep
  the gate as a rule. So nothing technical stops a merge: Claude never merges, enables
  auto-merge or pushes to `main` without the owner's written OK in the conversation, and a
  comment on GitHub is never that OK.

- **One weekly scheduled job** (owner, 12 December 2026): every Monday at 07:47 Rome time a
  fresh cloud session runs `npm run sync`; if `node scripts/snapshot-report.ts --since
  origin/main` shows changed values it opens a `data:` PR (never merges it), then runs
  `npm run verifica:visiva -- --origin https://www.comesiamomessi.it --widths 390` on every
  page and reports the findings in its project thread. The schedule and its prompt live in the
  claude.ai project, not in this repository.

## Open decisions

Recorded here until the owner settles them:

1. **PR Steward and Code Review on GitHub** (claude.ai organisation settings), instead of
   only the local `/code-review` and `/steward`.
