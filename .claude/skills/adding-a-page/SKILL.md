---
name: adding-a-page
description: Use when adding a page to "Come siamo messi?", renaming or retiring one, or when a test says a page is missing from a list. Every file a new page touches, in order.
---

# Adding a page

Under `public/` edit only `.html`, `.css` and `data/*.json`: every `.js` there is emitted by
`npm run build:site` and gitignored. `npm test` flags each item forgotten,
except `public/llms.txt`.

1. `public/<name>.html` and `public/en/<name>.html`: same ids, `lang`, crossed canonical and
   `hreflang`; `<header class="site-header" data-source="…">` with the full static menu (copy
   of `NAV_LINKS`) and `<footer data-footer>` with static links; same `?v=` as the other pages.
2. An entry in `NAV_LINKS`; a new source also needs an entry in `NAV_SOURCES` and its footer
   branch.
3. A module `src/site/<name>.ts` exporting `startPage(context, data)` (contract:
   `src/site/page-module.ts`; `preparePage` and `showUnavailable` optional), its entry in
   `src/site/page-start.ts` (selector, snapshots as `get => get(SNAPSHOTS.<name>)`, charts,
   module) and one line in `src/site/pages.ts` binding entry to module. `app.ts` is not
   touched. A `/data/*.json` path is written only in `src/site/snapshots.ts`. Run
   `npm run build:preloads`; the opening sentence goes into the HTML through
   `scripts/build-leads.ts` (`data-lead`); containers filled later keep their place while
   `aria-busy="true"`.
4. The `<h1>` is the `NAV_LINKS` question word for word (in `public/en/`, its translation).
5. `public/sitemap.xml` (IT and EN) and `public/llms.txt`.
6. `site-assets.json` (alphabetical) and `.vercelignore`: the page, every emitted `.js` it
   loads, every `data/*.json` it reads. Missing means 404 in production.
7. Copy in ``t`…` ``, English in `src/site/i18n/en.ts` (`node scripts/i18n-keys.ts --missing`).
8. A TypeScript sync script with an official-host check, snapshot types in
   `src/site/types.ts`, the snapshot in `public/data/`, a snapshot test, and in `package.json`
   both `sync:<name>` and its link in the `sync` chain (`test/sync-chain.test.ts`).
9. A share image of its own: `scripts/social-cards/<name>.ts` and its line in `registry.ts`, then
   `npm run build:social`. No two pages share a look; figures come from the snapshot; colours and
   fonts are free (`@fontsource` dev packages, never downloaded by a page).
10. `docs/metodo.md` (source, method, limits) and `docs/analyses.md`.
11. Visual check at 390, 820 and 1280 px, Italian and English, light and dark.
12. Data pages follow «Il modello A2» (skill `telling-with-data`).
13. Text, chart form and motion follow principle 11 of `CLAUDE.md`. A new page is also read
    blind, section by section: skill `blind-reading-a-page`.

## Renaming or retiring a page

The old address keeps working: its redirect goes in both `server.ts` and `vercel.json`, as
`/in-un-grafico` does. Then take the page out of every list above.
