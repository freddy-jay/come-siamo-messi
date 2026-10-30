---
name: writing-site-typescript
description: Use when reading, writing or editing any TypeScript or JavaScript file in "Come siamo messi?" — under src/site/, scripts/, test/, server.ts or eslint.config.js — and before proposing a fix for a lint or typecheck error in one of them.
---

# Writing TypeScript in this repository

## Overview

**The lints are the specification.** Every mechanical rule of this project is a rule in
`eslint.config.js` or a check in `scripts/check-no-any.ts`; `npm run lint` and
`npm run typecheck` tell you the truth faster than any prose. This skill exists for two
things: the house fix for each lint error, and the rules no lint can catch.

## Where code lives

`src/site/**/*.ts` is the site, compiled to `public/**/*.js` by `npm run build:site`
(`tsc -p tsconfig.site.json --noCheck`), **the only frontend compilation step**.
`npm run build` also packages `dist/`; separate generators update committed HTML. Every `.js` under `public/` **except `public/vendor/`** is that output:
gitignored, overwritten by the next build, never edited by hand. `scripts/`, `test/` and `server.ts` are TypeScript run directly by
Node 24 with type stripping. The repository commits exactly two `.js` files, neither of them
emitted: `eslint.config.js` and the vendored `public/vendor/echarts.min.js`
(`git ls-files '*.js'`).

The site's own code imports **no npm package**. The only frontend dependency is Apache
ECharts, vendored at `public/vendor/echarts.min.js` and reached through `window.echarts`,
declared once in `src/site/echarts.ts`.

## Lint errors and their house fix

| Error | Fix |
|---|---|
| `@typescript-eslint/no-explicit-any`, `no-unsafe-*` | `unknown` plus a narrowing guard. `scripts/guards.ts` has `isRecord` and `isUnknownArray`; `src/site/errors.ts` has `must`. |
| `consistent-type-assertions` (`assertionStyle: never`) | No `as`. Narrow a DOM node with `instanceof` or `mustBe(value, HTMLInputElement, "what it was")`. `as const` is the one allowed form. |
| `no-non-null-assertion` | No `!`. Use `must(value, "what was missing")` from `src/site/errors.ts`, which throws a typed error naming the thing. |
| `switch-exhaustiveness-check` | Cover every member of the union and call `assertNever(value, "what it was")` in the default — `tsc` then proves the switch is complete. |
| `consistent-type-definitions` (`"interface"`) | An object shape is an `interface`; `type` is for unions, tuples and aliases. |
| `no-unnecessary-condition` | The types say the check can never go the other way. Remove it, or fix the type that made it dead (narrow the `unknown`); never widen a type to keep a check alive. |
| `restrict-template-expressions` (numbers and booleans allowed) | Anything else is formatted first (`src/site/app/format.ts`). A value that can be `null` is handled explicitly: the reader sees `n.d.`, never `null` or `0`. |
| `no-restricted-syntax` on module-level `let` or a mutable object | State travels inside `AppContext` (`src/site/context.ts`), passed explicitly. A constant table becomes `as const` or is annotated `readonly` / `Readonly<…>`. The palette `let` in `src/site/theme.ts` is the single derogation, written in `eslint.config.js`: not a pattern to copy. |
| `no-restricted-syntax` on `TSEnumDeclaration` | A closed set is a union of string literals; Node's type stripping does not remove `enum`. |
| `import/no-default-export`, `no-restricted-exports` | Named exports only, so `grep` finds the definition from the call site. |
| `import/no-mutable-exports` | Export a `const` or a function. Shared state goes in `AppContext`. |
| `import/extensions` | Import with the explicit `.ts` extension: `import { siteTheme } from "../theme.ts"`. |
| `import/no-cycle` | A real cycle is a design bug; break it. A cycle made only of `import type` is already ignored by the rule. |
| `no-unused-vars` with `caughtErrors: "all"`, `no-empty`, `only-throw-error` | An error is used or rethrown. Never `catch (e) {}`, never `throw "text"`. The site throws the typed errors of `src/site/errors.ts` (`PortalError`, `SnapshotError`, `MissingElementError`); scripts throw those of `scripts/errors.ts` (`ScriptError`, `OfficialHostError`, `SnapshotShapeError`). |

`npm run check:escapes` (`scripts/check-no-any.ts`) is the second net: no `any`, no
`@ts-ignore`, no double cast, anywhere.

## Rules no lint catches

- **Reader-facing strings go through ``t`…` ``**, tagged, never `t("…")` — the extractor
  in `scripts/i18n-keys.ts` reads the tagged form only. Italian is the source *and* the
  translation key; the English side is `src/site/i18n/en.ts`. Internal links go through
  `localHref("/pensioni")`.
- **A snapshot field is declared in `src/site/types.ts` first.** Every sync script and the
  frontend import those interfaces, so writer and reader break together at typecheck time.
  Adding the field in the script alone leaves the reader untyped.
- **Site modules read colours from `src/site/theme.ts`: no hex or `rgba()` in other
  modules**, comments included. New CSS colours belong in the role blocks (`:root` and
  `:root[data-theme="dark"]`). `test/theme.test.ts` checks the modules and prevents
  repeated CSS hex values outside `:root`; existing single-use CSS literals are permitted
  by that test, not a model for new component colours. The CSS keyword
  `white` is banned the same way, and the same test fails on it in the modules and outside
  the two blocks: text over a solid fill uses `--on-primary`, `--on-negative`, `--on-selected`
  or `--stack-1/2/3-text`; full white is `var(--white)`, `siteTheme().white` in a module.
  Read colours with `siteTheme()`, a function and not a constant because the site has two
  themes (`refreshTheme()` re-reads the palette once per theme change); a missing variable
  makes `theme.ts` throw with the variable's name instead of drawing an invisible colour.
  `src/site/europe-model.ts` is imported by Node tests, so it takes colours as arguments.
- **Source and inference stay separate in the UI**, not only in the README. Every number
  traces to BDAP (host-checked against `rgs.mef.gov.it`) or a declared external source
  (ISTAT, Eurostat, Banca d'Italia, MEF Dipartimento delle Finanze, CPT, Commission Weekly Oil Bulletin). Every portal
  computation — share, per-capita, revaluation, estimate, interval — is labelled as such
  where it is shown.
- **Say no more than the data says.** `previsioni definitive` are "spese autorizzate", not
  "ha speso". `shareOf(amount, total)` returns `null` on a non-positive total, because a
  share of a balance is meaningless — do not work around it. Missing data is stated as
  missing, never rendered as zero.
- **Sync scripts write atomically**: build the snapshot in memory, validate it, write a
  temp file, `rename()` over the target, so `public/data/*.json` is never half-written.
  A new host needs its own `OFFICIAL_HOST` check; never trust a URL found inside fetched data.
- **Bump `?v=` on every IT and EN page** after touching `src/site/` or `public/styles.css`.

## Before saying it compiles

```sh
npm run lint && npm run typecheck
```

`build:site` runs with `--noCheck`: it emits JavaScript from code that does not typecheck.
A green build log proves nothing on its own. The full gate is `npm run check`, described in
`.claude/skills/preparing-a-merge/SKILL.md`.
