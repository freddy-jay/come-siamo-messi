# Strict TypeScript Implementation Plan

> **Stato: eseguito.** Il piano è stato completato nella PR #8 (branch `claude/public-app-modularization-7cc444`); resta qui come registro delle decisioni, non come lavoro da fare — le caselle non sono state spuntate a mano. Due dettagli sono stati decisi diversamente durante l'esecuzione: la versione di Node è **24** ovunque (`engines.node: "24.x"`, CI e Vercel), non `>= 22.18`; e Playwright è una `devDependency` normale, non un `npm install --no-save`. Lo stato dell'architettura che ne è uscita è descritto in `CLAUDE.md` e in `AGENTS.md`, che sono la fonte da leggere prima di lavorare nel repository.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Phases 2–3 are executed as a Workflow fan-out (one agent per file) — see "Execution shape" at the end.

**Goal:** Every JavaScript file in the repository becomes strict TypeScript, checked by `tsc` and by ESLint rules that encode the house rules, in one `npm run check` — with the rendered site byte-identical to the base branch.

**Architecture:** The site's sources move to `src/site/**/*.ts` and `tsc` emits `public/**/*.js` (the only build step; emitted files are not committed). Node scripts and tests become `.ts` run directly by Node's native type stripping (`erasableSyntaxOnly`; the plan said Node ≥ 22.18, the result pins Node 24), so no emit is needed on that side. Shared shapes (snapshots, `AppState`, `PageElements`, scene views) live in `src/site/types.ts`; the data boundary is `fetchJson(path, guard)`. There is no module-level mutable state anywhere: `state` and `elements` become an `AppContext` created once in `app.ts` and passed as the first parameter to every function that reads or writes them (user decision 2026-09-07: "fully typed, no exceptions, even if major rework is needed").

**Tech Stack:** TypeScript 5.9 (`typescript@^5.9.3`), ESLint 9 flat config with `typescript-eslint@^8.69` (`strictTypeChecked` + `stylisticTypeChecked`), `eslint-plugin-import@^2.32`, Prettier 3, Node 24 everywhere (local, CI, Vercel), Playwright (a `devDependency`, so Vercel's `npm ci --omit=dev` skips it) for the behavioural harness.

**Spec:** `docs/superpowers/specs/2026-09-07-strict-typing-design.md` — with decision 1 overridden by the user on 2026-09-07: **`.ts` sources with emit, not JSDoc**. Decision 6 (keep `state`/`elements` module-level) is also overridden: explicit passing is in this PR. Everything else in the spec stands.

## Global Constraints

- No `any`: `@typescript-eslint/no-explicit-any` = error; `unknown` + narrowing. No `@ts-ignore`; `@ts-expect-error` only with a reason on the same line (`scripts/check-no-any.ts` enforces).
- Closed sets are string-literal unions; every `switch` over one ends in `default: assertNever(value)`.
- Structured data has an `interface`/`type`; no `Record<string, unknown>` for known shapes; JSON/fetch/env validated once at the boundary (`fetchJson(path, guard)`; `readSnapshot(path, guard)` in Node).
- No untyped `...rest`/options bags: options types are named (`interface XOptions`).
- ES modules, named exports only (`import/no-default-export` = error), no barrel files, no circular imports (`import/no-cycle` = error).
- No module-level mutable state anywhere (`no-restricted-syntax` forbids top-level `let` and top-level `const` initialised with an object/array/Map/Set literal that is later mutated — enforced as: top-level `let` banned; top-level object/array/Map/Set literals must be `as const` or frozen, else banned; the two former exceptions no longer exist). Shared state travels in `AppContext`.
- No type assertions except `as const` (`@typescript-eslint/consistent-type-assertions` with `assertionStyle: "never"`; `as const` is allowed by the rule). DOM nodes are narrowed with `instanceof` or `must()`.
- Errors are typed: subclasses of `PortalError` (site) / `ScriptError` (node); `no-empty` + `@typescript-eslint/no-unused-vars` with `caughtErrors: all` forbid `catch (e) {}`.
- `prefer-const` = error, `no-var` = error.
- Behaviour must not change: after every phase, the harness in `docs/superpowers/plans/` "Verification" section reports 54 identical views, 53 identical interaction steps, 0 console errors against base `4c05700` (server on port 4175).
- Italian copy untouched; every reader-facing string stays inside ``t`…` `` (`test/i18n.test.ts` keeps checking).
- All UI copy and code comments in Italian, as the codebase does; identifiers in English.
- `npm run check` must be green at the end of every task; commit after every task; push after every commit.

---

## File map

Created:
- `tsconfig.base.json` — shared strict flags.
- `tsconfig.site.json` — `src/site/**/*.ts` → emit `public/`, `lib: [es2022, dom, dom.iterable]`, `types: []`, `rewriteRelativeImportExtensions`, `verbatimModuleSyntax`.
- `tsconfig.node.json` — `server.ts`, `scripts/**/*.ts`, `test/**/*.ts`, `noEmit`, `erasableSyntaxOnly`, `allowImportingTsExtensions`, `types: ["node"]`, `module: nodenext`.
- `tsconfig.json` — solution file referencing both (`tsc -b`).
- `eslint.config.js`, `.prettierrc`, `.prettierignore`.
- `src/site/types.ts` — snapshot interfaces, `AppState`, `PageElements`, `SceneView`, `PlaygroundController`, `Translate`, `ValueMode`, `UnitMode`, measure/scene id unions.
- `src/site/errors.ts` — `PortalError`, `SnapshotError`, `MissingElementError`, `assertNever`, `must`, `mustBe(value, Constructor, what)` (instanceof narrowing for DOM nodes).
- `src/site/context.ts` — `AppContext` (`state`, `elements`, `units`), `createAppContext(document)`.
- `scripts/errors.ts` — `ScriptError`, `OfficialHostError`, `SnapshotShapeError`.
- `scripts/check-no-any.ts` — lint for JSDoc/TS escape hatches.
- `scripts/site-modules.ts` (moved) — now lists `src/site/**/*.ts` sources and maps to emitted paths.

Moved (git mv, then typed):
- `public/app.js` → `src/site/app.ts`; `public/app/*.js` → `src/site/app/*.ts`; `public/europe.js`, `europe-model.js`, `regioni.js`, `redditi.js`, `income-model.js`, `come-va.js` → `src/site/*.ts`; `public/i18n/en.js` → `src/site/i18n/en.ts`.
- `server.mjs` → `server.ts`; `scripts/*.mjs` → `scripts/*.ts`; `test/*.test.mjs` → `test/*.test.ts`.

Modified: `package.json` (scripts, engines, devDependencies), `vercel.json` (`installCommand`, `buildCommand`), `.gitignore` (emitted `public/**/*.js` except `public/vendor/`), `.vercelignore` (+`src/`? no: emitted files are produced by the build, so `public/**/*.js` entries stay), `site-assets.json` (unchanged paths), `AGENTS.md` (rules 7, 9, 10; list items 2, 6, 7), `CLAUDE.md` (commands, frontend section, i18n section), memory `shared-header-footer.md`, all `public/*.html` + `public/en/*.html` (`?v=133` → `?v=134`).

---

## Phase 0 — Toolchain and layout (sequential, main session)

### Task 0.1: Dependencies, engines, deploy config

**Files:** Modify `package.json`, `vercel.json`, `.gitignore`.

- [ ] **Step 1:** `npm install -D typescript@^5.9.3 eslint@^9.39 @eslint/js@^9.39 typescript-eslint@^8.69 eslint-plugin-import@^2.32 prettier@^3.9 globals@^17 @types/node@^22` (already partly installed; `@types/node` missing).
- [ ] **Step 2:** In `package.json` set `"engines": { "node": "24.x" }` (the plan said `>=22.18`; shipped as `24.x`) (Node's type stripping is unflagged from 22.18; local is 24.18; `process.features.typescript === "strip"` confirms).
- [ ] **Step 3:** `vercel.json`: `"installCommand": "npm ci"` (today `""`, which would skip installing `typescript` on Vercel), `"buildCommand": "npm run build"`.
- [ ] **Step 4:** `.gitignore`: add
  ```
  # Emesso da tsc a partire da src/site/: si rigenera con npm run build
  /public/*.js
  /public/app/
  /public/i18n/
  !/public/vendor/
  ```
- [ ] **Step 5:** Run `npm ls --depth=0` → all seven packages present; commit `chore(ts): toolchain e vincoli di versione per TypeScript`.

### Task 0.2: Move the site to `src/site/*.ts` and emit `public/**/*.js`

**Files:** Create `tsconfig.base.json`, `tsconfig.site.json`, `tsconfig.json`; move 25 files with `git mv`.

**Interfaces — Produces:** `npm run build:site` emits `public/app.js`, `public/app/*.js`, `public/europe.js`, …, `public/i18n/en.js` with **exactly** the content of the previous committed `.js` files (import specifiers rewritten `./x.ts` → `./x.js`).

- [ ] **Step 1:** `tsconfig.base.json`:
  ```json
  {
    "compilerOptions": {
      "strict": true,
      "noUncheckedIndexedAccess": true,
      "exactOptionalPropertyTypes": true,
      "noImplicitOverride": true,
      "noFallthroughCasesInSwitch": true,
      "noPropertyAccessFromIndexSignature": true,
      "useUnknownInCatchVariables": true,
      "verbatimModuleSyntax": true,
      "isolatedModules": true,
      "skipLibCheck": true,
      "target": "es2022"
    }
  }
  ```
- [ ] **Step 2:** `tsconfig.site.json`:
  ```json
  {
    "extends": "./tsconfig.base.json",
    "compilerOptions": {
      "module": "es2022",
      "moduleResolution": "bundler",
      "lib": ["es2022", "dom", "dom.iterable"],
      "types": [],
      "rootDir": "src/site",
      "outDir": "public",
      "rewriteRelativeImportExtensions": true,
      "allowImportingTsExtensions": true,
      "noEmitOnError": true,
      "removeComments": false,
      "newLine": "lf"
    },
    "include": ["src/site/**/*.ts"]
  }
  ```
  `tsconfig.json`: `{ "files": [], "references": [{ "path": "./tsconfig.site.json" }, { "path": "./tsconfig.node.json" }] }` (node config arrives in Task 0.3; until then reference only site).
- [ ] **Step 3:** `git mv public/app.js src/site/app.ts`, `git mv public/app src/site/app` + rename each `*.js` → `*.ts`, `git mv public/{europe,europe-model,regioni,redditi,income-model,come-va}.js src/site/…ts`, `git mv public/i18n/en.js src/site/i18n/en.ts`.
- [ ] **Step 4:** Rewrite relative import specifiers in the moved files: `from "./app/x.js"` → `from "./app/x.ts"`, `from "../x.js"` → `from "../x.ts"`, and the dynamic `import(\`./europe.js${…}\`)`-style siblings to `` import(`./europe.ts${…}`) `` (tsc rewrites those too — verify in Step 6; if it does not, keep `.js` in dynamic imports with a comment). Root-absolute `/i18n/en.js` stays.
- [ ] **Step 5:** `package.json` scripts: `"build:site": "tsc -p tsconfig.site.json"`, `"build": "npm run build:site && node scripts/build-site.mjs"` (becomes `.ts` in 0.3), `"start": "npm run build:site && node server.mjs"`, `"dev": "tsc -p tsconfig.site.json --watch & node --watch server.mjs"` (Windows: use `npm-run-all`-free form: two terminals documented in CLAUDE.md; `dev` = `node --watch server.mjs` and `dev:site` = `tsc -p tsconfig.site.json --watch`).
- [ ] **Step 6:** Run `npm run build:site`. Then for every emitted file: `git show HEAD:public/<file> | diff - public/<file>` — expected: only lines whose `.ts` specifier became `.js` differ, nothing else. If tsc reflows anything (it should not with `target es2022` and no downlevel), stop and report; do not proceed on a non-identical emit.
- [ ] **Step 7:** Run the snapshot + interaction harness against base (commands in "Verification"): 54 views identical, 53 steps identical, 0 errors.
- [ ] **Step 8:** `test/site-assets.test.mjs` regexes read emitted `public/**/*.js` — still valid. `scripts/site-modules.mjs`: `siteModules()` now lists `src/site/**/*.ts` (for i18n keys and NAV_LINKS tests) and exports `emittedPath(file)` (`src/site/app/x.ts` → `app/x.js`) for the manifest test. Update `scripts/check-syntax.mjs` to run `tsc --noEmit -p tsconfig.site.json` instead of `node --check` on site files.
- [ ] **Step 9:** `npm run check` green (it now builds first: `"check": "npm run build:site && node scripts/check-syntax.mjs && npm test"`). Commit `refactor(ts): il sito vive in src/site/*.ts e tsc emette public/**/*.js`.

### Task 0.3: Node side to `.ts`, run natively

**Files:** Create `tsconfig.node.json`; `git mv server.mjs server.ts`, `scripts/*.mjs` → `.ts`, `test/*.test.mjs` → `.test.ts`; modify `package.json`, `vercel.json`, `tsconfig.json`.

- [ ] **Step 1:** `tsconfig.node.json`:
  ```json
  {
    "extends": "./tsconfig.base.json",
    "compilerOptions": {
      "module": "nodenext",
      "moduleResolution": "nodenext",
      "lib": ["es2022"],
      "types": ["node"],
      "noEmit": true,
      "erasableSyntaxOnly": true,
      "allowImportingTsExtensions": true,
      "rootDir": "."
    },
    "include": ["server.ts", "scripts/**/*.ts", "test/**/*.ts", "src/site/**/*.ts"]
  }
  ```
  (`src/site` is included so tests can import site modules with full types; `types: ["node"]` + DOM-free lib means site files that touch `document` need `/// <reference lib="dom" />` — instead add `"lib": ["es2022", "dom", "dom.iterable"]` here too: the node side never calls DOM APIs at runtime, and `income-page.test` fakes `document`.)
- [ ] **Step 2:** `git mv` every `.mjs` → `.ts`; rewrite imports `../scripts/x.mjs` → `../scripts/x.ts`, `../public/x.js` → `../src/site/x.ts`, `../public/i18n/en.js` → `../src/site/i18n/en.ts`; `import.meta.url`-relative data paths (`../public/data/*.json`) unchanged. In `test/income-page.test.ts`: `import(\`../src/site/redditi.ts?test=${lang}\`)`.
- [ ] **Step 3:** `package.json`: `"test": "node --test \"test/**/*.test.ts\""`, `"start": "npm run build:site && node server.ts"`, `"dev": "node --watch server.ts"`, `"dev:site": "tsc -p tsconfig.site.json --watch"`, every `sync*`/`enrich` script `node scripts/<name>.ts`, `"build": "npm run build:site && node scripts/build-site.ts"`, `"typecheck": "tsc -b"`, `"check": "npm run build:site && npm run typecheck && npm run lint && npm run format:check && node scripts/check-no-any.ts && npm test"` (lint/format scripts arrive in 0.4; add them then).
- [ ] **Step 4:** `vercel.json` `"buildCommand": "npm run build"`. `.vercelignore`: allow `!/src` (source is needed for the build), `!/tsconfig*.json`.
- [ ] **Step 5:** Run `node --test "test/**/*.test.ts"` → 126 pass (type stripping only; no type errors yet expected to block since tests run stripped). Run `tsc -b` → error count recorded for Phase 2 sizing (expected ≈ 1 700 site + ≈ 1 200 node with `@types/node` present).
- [ ] **Step 6:** Commit `refactor(ts): script, test e server in TypeScript eseguiti da Node senza build`.

### Task 0.4: Lints, formatter, escape-hatch check, docs

**Files:** Create `eslint.config.js`, `.prettierrc`, `.prettierignore`, `scripts/check-no-any.ts`; modify `package.json`, `AGENTS.md`, `CLAUDE.md`, memory file, HTML `?v=`.

- [ ] **Step 1:** `.prettierrc`: `{ "printWidth": 160, "semi": true, "singleQuote": false, "trailingComma": "none", "arrowParens": "avoid", "endOfLine": "lf" }`. `.prettierignore`: `public/`, `dist/`, `node_modules/`, `docs/`, `*.md`, `*.html`, `*.css`, `*.json` (prettier scoped to `src/site/**/*.ts`, `scripts/**/*.ts`, `test/**/*.ts`, `server.ts`, `eslint.config.js`).
- [ ] **Step 2:** Run `npx prettier --write "src/**/*.ts" "scripts/**/*.ts" "test/**/*.ts" server.ts eslint.config.js`; `npm run build:site`; harness against base (identical); commit **alone**: `style: prettier su tutto il TypeScript`.
- [ ] **Step 3:** `eslint.config.js`:
  ```js
  import js from "@eslint/js";
  import tseslint from "typescript-eslint";
  import importPlugin from "eslint-plugin-import";
  import globals from "globals";

  export default tseslint.config(
    { ignores: ["public/**", "dist/**", "node_modules/**", "docs/**"] },
    js.configs.recommended,
    ...tseslint.configs.strictTypeChecked,
    ...tseslint.configs.stylisticTypeChecked,
    importPlugin.flatConfigs.recommended,
    importPlugin.flatConfigs.typescript,
    {
      languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }, globals: { ...globals.browser, ...globals.node } },
      settings: { "import/resolver": { typescript: false, node: { extensions: [".ts", ".js"] } } },
      rules: {
        "@typescript-eslint/no-explicit-any": "error",
        "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true, allowBoolean: true }],
        "@typescript-eslint/switch-exhaustiveness-check": ["error", { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true }],
        "@typescript-eslint/no-unused-vars": ["error", { caughtErrors: "all", argsIgnorePattern: "^_" }],
        "@typescript-eslint/consistent-type-definitions": ["error", "interface"],
        "@typescript-eslint/no-unnecessary-condition": "error",
        "import/no-default-export": "error",
        "import/no-cycle": ["error", { maxDepth: Infinity }],
        "import/no-unresolved": ["error", { ignore: ["^/"] }],
        "import/extensions": ["error", "always", { ignorePackages: true }],
        "no-restricted-exports": ["error", { restrictDefaultExports: { direct: true } }],
        "prefer-const": "error",
        "no-var": "error",
        "no-empty": ["error", { allowEmptyCatch: false }],
        "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
        "no-restricted-syntax": ["error",
          { selector: "Program > VariableDeclaration[kind='let']", message: "Niente stato mutabile a livello di modulo: passa il valore dentro AppContext." },
          { selector: "Program > VariableDeclaration[kind='const'] > VariableDeclarator > :matches(ObjectExpression, ArrayExpression, NewExpression[callee.name=/^(Map|Set)$/]):not(TSAsExpression > *)", message: "Un oggetto a livello di modulo e' stato condiviso: rendilo `as const` (sola lettura) o spostalo in AppContext." }]
      }
    },
    { files: ["test/**/*.ts"], rules: { "@typescript-eslint/no-non-null-assertion": "off" } }
  );
  ```
  `package.json`: `"lint": "eslint ."`, `"format:check": "prettier --check \"src/**/*.ts\" \"scripts/**/*.ts\" \"test/**/*.ts\" server.ts eslint.config.js"`, `"format": "prettier --write …"`.
- [ ] **Step 4:** `scripts/check-no-any.ts`: scan `src/site/**/*.ts`, `scripts/**/*.ts`, `test/**/*.ts`, `server.ts`; fail on `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error` without ` -- ` reason, `: any`, `<any>`, `as any`, `{any}`, `{*}`, `as unknown as` (double cast). Print file:line for each. Exit 1 on any hit. Test: `test/check-no-any.test.ts` runs the scanner on fixture strings.
- [ ] **Step 5:** Docs. `AGENTS.md` rule 7: `NAV_LINKS` in `src/site/app/nav.ts`; rule 9 → "Un solo passo di build: `tsc` emette `public/**/*.js` da `src/site/*.ts`. Niente framework, niente bundler, ECharts vendorizzato, snapshot validati e scritti in modo atomico. Chi legge il codice deve poter seguire il flusso con un `grep`: tipi stretti, export con nome, niente `any`."; rule 10: `npm run check` (build + tipi + lint + test), `?v=` alzato dopo ogni modifica al sito (i `.js` si rivalidano a ogni caricamento, ma il numero resta il segnale per chi legge il diff); list item 2 (`src/site/app/nav.ts`), item 6 (modules are found automatically by `scripts/site-modules.ts`), item 7 (`npm run check`). `CLAUDE.md`: Commands block (build/typecheck/lint/format/test/check, `dev` + `dev:site`), Architecture "Frontend" paragraph (src/site layout, module list with one line each, emitted output not committed), i18n section (`src/site/i18n/en.ts`, extractor scans `src/site`). Memory `shared-header-footer.md`: path update.
- [ ] **Step 6:** `?v=133` → `?v=134` in every `public/*.html` and `public/en/*.html` (`sed -i 's/?v=133/?v=134/g'`).
- [ ] **Step 7:** `npm run check` — expected: build ok, `typecheck` **fails** with the Phase-2 backlog. Temporarily gate: `"check"` runs `typecheck` and `lint` at the end of Phase 2; until then `check:phase0` = build + test + format + no-any. Record the exact counts (`tsc -b 2>&1 | grep -c "error TS"`, `eslint . -f json | jq '[.[].errorCount] | add'`) in the PR body. Commit `chore(lint): eslint, prettier e controllo degli any; documentazione aggiornata`.

---

## Phase 1 — Shared types (one agent, opus)

### Task 1.1: `src/site/types.ts`, `src/site/errors.ts`, `scripts/errors.ts`

**Files:** Create the three files; modify `src/site/app.ts` (`fetchJson` signature), `src/site/app/state.ts` (`AppState` applied), `src/site/app/dom.ts` (`PageElements` applied).

**Interfaces — Produces (frozen for Phase 2):**
```ts
// src/site/errors.ts
export class PortalError extends Error { constructor(message: string, options?: ErrorOptions) }
export class SnapshotError extends PortalError { readonly path: string; constructor(path: string, message: string) }
export class MissingElementError extends PortalError { readonly selector: string; constructor(selector: string) }
export function assertNever(value: never, what: string): never;
export function must<T>(value: T | null | undefined, what: string): T;   // throws MissingElementError(what)

// src/site/types.ts (excerpt — full file lists every snapshot)
export type Translate = (strings: TemplateStringsArray, ...values: readonly unknown[]) => string;
export type ValueMode = "nominal" | "real";
export type UnitMode = "euro" | "share";
export type AccountMeasure = "finalSpending" | "finalRevenue" | "netBalance" | "primaryBalance" | "publicSaving" | …; // from SHARE_BASES/BALANCE_MEASURES/driverMeasureConfig keys
export type PensionSceneId = "spend" | "funding" | "pensioners" | "wave";
export type DebtSceneId = "stock" | "instrument" | "holder" | "maturity";
export type WealthSceneId = "quanto" | …;                        // from wealthScenes ids
export type ExplorerId = "budget" | "taxes" | "rigidity" | "governments" | "households" | "works" | "territories" | "health";
export interface SceneView { title?: string; lead?: string; controls: string; stage: string; readout: string; boundary: string; source: string; mount?: (stage: HTMLElement) => void }
export interface PlaygroundController { render(): void; bind(): void }
export interface StateAccountSnapshot { … }   // one interface per public/data/*.json, fields as in the JSON, `readonly`, arrays typed, `| null` where the JSON has null
export interface AppState { … }               // every field of the `state` object with a precise type (scene ids as unions, selections as Partial<Record<…>>)
export interface PageElements { … }           // every key of `elements`, typed `HTMLElement | null` or the precise subtype (HTMLSelectElement, HTMLInputElement, HTMLButtonElement, HTMLDialogElement)
export type SnapshotGuard<T> = (value: unknown) => value is T;
```
```ts
// src/site/app.ts
export async function fetchJson<T>(path: string, guard: SnapshotGuard<T>): Promise<T>;  // throws SnapshotError on non-200 or guard failure
```
Guards (`isStateAccountSnapshot`, …) live in `src/site/types.ts` next to their interface: check top-level keys and array-ness only (spec decision 4).

- [ ] **Step 1:** For each `public/data/*.json`, read the top-level keys and the first element of every array (`node -e` one-liner per file) and the matching validator in `scripts/sync-*.ts` (`validateSnapshot` functions); write the interface with `readonly` fields; `null`-able where the validator allows.
- [ ] **Step 2:** Read every `state.<field>` assignment across `src/site/**/*.ts` (`grep -o "state\.[a-zA-Z]*" | sort -u`) and write `AppState`; same for `elements.<key>` → `PageElements` with subtypes from the selectors in `dom.ts` (`select` ids → `HTMLSelectElement`, `input` → `HTMLInputElement`, `dialog` → `HTMLDialogElement`, `button` → `HTMLButtonElement`, else `HTMLElement`). Check the HTML (`public/*.html`) for the element tag of each id.
- [ ] **Step 3:** Write `errors.ts` and `scripts/errors.ts` (`ScriptError`, `OfficialHostError extends ScriptError { readonly url: string }`, `SnapshotShapeError extends ScriptError { readonly path: string }`).
- [ ] **Step 4:** `src/site/context.ts`:
  ```ts
  export interface UnitRegistry { modes: Partial<Record<UnitKey, UnitMode>>; renderers: Partial<Record<UnitKey, () => void>> }
  export interface AppContext { readonly state: AppState; readonly elements: PageElements; readonly units: UnitRegistry }
  export function createAppState(): AppState;                 // the literal that was `const state = {…}` in state.ts, with PAGE_SIZE etc.
  export function collectElements(root: Document): PageElements;   // every field typed `HTMLxElement | null`, narrowed with mustBe(root.querySelector(id), HTMLSelectElement, id) where the HTML fixes the tag
  export function createAppContext(root: Document): AppContext;
  ```
  `state.ts` keeps `SHARE_BASES`, `BALANCE_MEASURES`, `shareOf`, `shareView`, `euroView`, `unitView(ctx, key, baseId)`, `unitMode(ctx, key)`; `dom.ts` is deleted (its content is `collectElements`). `app.ts` creates the context once, after `renderSiteHeader()`/`renderSiteFooter()`, and passes it down.
- [ ] **Step 5:** `tsc -p tsconfig.site.json --noEmit` → error count in `types.ts`, `errors.ts`, `state.ts`, `dom.ts` = 0 (other files may still fail). `npm run build:site` ok; harness identical; commit `feat(ts): tipi condivisi degli snapshot, dello stato e dei nodi della pagina`.

---

## Phase 2 — Per-file strict typing (Workflow fan-out)

### Task 2.x: Type one file (template — one agent per file)

**Files:** exactly one of the list below. Agents may add **local** types in their own file; they must not edit `src/site/types.ts` (report missing shared types in the output schema instead).

**Order (Stage A = barrier, Stage B = parallel):**
- Stage A (exported signatures frozen after this): `src/site/app/i18n.ts`, `format.ts`, `state.ts`, `inflation.ts`, `context.ts`, `nav.ts`, `charts.ts`, `playground.ts`, `budget.ts`, `src/site/europe-model.ts`, `income-model.ts`. Each Stage-A agent also updates the **call sites** of the signatures it changes in every other file (mechanical `ctx` threading only, no typing of those files), so Stage B starts from a building tree.
- Stage B (parallel, no overlapping files): `src/site/app/home.ts`, `tax-receipt.ts`, `execution.ts`, `analyses.ts`, `pensions.ts`, `debt.ts`, `wealth.ts`, `catalog.ts`, `src/site/app.ts`, `europe.ts`, `regioni.ts`, `redditi.ts`, `come-va.ts`, `i18n/en.ts`; `server.ts`; every `scripts/*.ts`; every `test/*.test.ts` (node side runs alongside Stage A: it has no dependency on site signatures except `europe-model`/`income-model`/`come-va`, which are in Stage A or typed by the same agent).

- [ ] **Step 1:** Run `npx tsc -p tsconfig.<site|node>.json --noEmit 2>&1 | grep "<file>("` and `npx eslint <file>` → record counts.
- [ ] **Step 2:** Thread the context: every function that reads or writes `state`, `elements`, `unitModes`/`unitRenderers` takes `ctx: AppContext` as its **first** parameter and every caller passes it; functions that touch none of them keep their signature. Module-level side effects (the `compactSankeyQuery` listener in `home.ts`, the five `mountPlayground(...)` controllers, `homeAnomaliesPlaygroundCtl` etc.) become factory functions `createXPlayground(ctx): PlaygroundController` / `bindHomeMedia(ctx)` called from `app.ts`'s `initializeX(ctx)`; `renderXExplorer(ctx)` looks the controller up in `ctx.playgrounds` (`Partial<Record<PlaygroundId, PlaygroundController>>`, added to `AppContext`). Stage A fixes these signatures; Stage B follows them.
- [ ] **Step 2b:** Type every parameter and return; replace `Object`/`{}`/implicit any with the interfaces from `src/site/types.ts`; name every options object (`interface RenderXOptions`); convert closed-set string checks to the unions and every `switch` to end with `default: return assertNever(value, "…")`; `let` → `const` where never reassigned; `catch (error)` must use the error (`throw new SnapshotError(…, { cause: error })` or rethrow); wrap `document.querySelector` results with `must(…)` **only where the code already assumed non-null** (i.e. where a `null` would already have thrown) — never add `?.`/`??`/`if (!x) return` where the original did not have one: that changes behaviour on the error path and the harness will not see it.
- [ ] **Step 3:** No `as` casts at all except `as const` (lint enforces). DOM nodes: `mustBe(node, HTMLSelectElement, "#account-year")`. No `@ts-expect-error`. No `any`. No `!`.
- [ ] **Step 4:** `npx tsc -p tsconfig.<site|node>.json --noEmit 2>&1 | grep -c "<file>("` → 0; `npx eslint <file>` → 0 errors; `npx prettier --check <file>`.
- [ ] **Step 5:** `npm run build:site && npm test` green; return the schema `{ file, errorsBefore, errorsAfter, eslintBefore, eslintAfter, missingSharedTypes: string[], behaviourRisk: string[] (every place a null-check or default was *added*), casts: string[] }`.
- [ ] **Step 6 (main session, per stage):** commit per stage — `feat(ts): tipi stretti nei moduli condivisi`, `feat(ts): tipi stretti nelle pagine, nei fratelli e negli script`; push.

---

## Phase 3 — Convergence, review, verification

### Task 3.1: Cross-file fix-up

- [ ] **Step 1:** `tsc -b` — residual errors are cross-file (a Stage-B file calling a tightened Stage-A signature). One agent per file with residual errors, same template as 2.x, `errorsAfter` must be 0.
- [ ] **Step 2:** `npm run check` (full: build + typecheck + lint + format + no-any + test) green. Switch `"check"` to the full pipeline (Task 0.4 Step 7 gate removed). Commit `chore(check): tipi, lint e test in un solo npm run check`.

### Task 3.2: Adversarial review of the typing diff

- [ ] **Step 1:** Three reviewer agents (opus), each with a lens, over `git diff <phase-1-commit>..HEAD -- src scripts test server.ts`:
  - *behaviour*: every added `?.`, `??`, `if (!x)`, `?? default`, `Number(...)` guard, `.filter(Boolean)` → is it a new branch the original did not have? List each with file:line and verdict.
  - *type honesty*: every `as`, `!`, `unknown` narrowed by unchecked cast, `Record<string, …>` over a known shape, `Partial<>` hiding a required field → list.
  - *rules*: any `default export`, module-level `let`, untyped rest, empty catch, string-dispatch not on a union → list.
- [ ] **Step 2:** Every finding → a fix agent (sonnet) or an accepted-with-reason line in the PR body. Re-run check.

### Task 3.3: Behavioural verification against base

- [ ] **Step 1:** `npm install --no-save playwright` (the `-D` installs prune it). Base server: `scratchpad/base-wt` at `4c05700` on port 4175; branch server on 4174 after `npm run build:site`.
- [ ] **Step 2:** `node scratchpad/snapshot.mjs before2` was captured at base; run `after3` on 4174; strip `_echarts_instance_` ids; expected 0 differing lines over 54 views, `charts.json` identical, 0 console errors.
- [ ] **Step 3:** `node scratchpad/interact.mjs` on both; 53 steps identical.
- [ ] **Step 4:** `npm run build` → `dist/` produced; `test/build.test.ts` green.
- [ ] **Step 5:** PR body rewritten: what moved, what the lints enforce (one line per rule → rule name), counts (errors before/after, `any` = 0, casts listed), verification numbers, the two pre-existing failing check scripts (`check-home-mobile`, `check-europe-browser`: fail on base too, stale vs #5/#6), deploy note (`installCommand` now `npm ci --omit=dev`, Node 24 on Vercel), follow-up: explicit `state`/`elements` passing after #6 lands. Flip draft → ready.

## Verification (commands used by every phase)

```bash
# base server (once): git worktree at 4c05700, port 4175
PLAYWRIGHT_MODULE=file://<worktree>/node_modules/playwright/index.mjs
ORIGIN=http://127.0.0.1:4174 PUBLIC_DIR=<worktree>/public node <scratchpad>/snapshot.mjs <scratchpad>/afterN
ORIGIN=http://127.0.0.1:4174 node <scratchpad>/interact.mjs <scratchpad>/interact-afterN.json
# compare: strip _echarts_instance_="…" then diff each *.html; compare charts.json byte-wise; compare interact json step by step
```

## Execution shape (ultracode)

- Phase 0 and Phase 1 in the main session (design-bearing, sequential).
- Phase 2: one Workflow — `parallel(stageA)` barrier (11 agents, sonnet, effort high), then `pipeline(stageB, typeAgent)` (≈ 45 agents, sonnet), node-side items start immediately (they don't wait for Stage A). Every agent returns the schema above; the script aggregates `behaviourRisk` and `missingSharedTypes` for the main session.
- Phase 3: a second Workflow — fix-up agents for files with residual `tsc` errors, then the three-lens review, then fix agents per finding.

## Deferred

Nothing. Explicit `state`/`elements` passing, previously deferred, is Phase 2 Step 2 (user decision 2026-09-07).
