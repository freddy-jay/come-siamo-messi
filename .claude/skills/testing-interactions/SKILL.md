---
name: testing-interactions
description: Use when a PR of "Come siamo messi?" touches a page's controls, charts, scripts or HTML (anything under src/site/ or public/*.html), before merging (step 7 of preparing-a-merge). Runs the click-through suite if it exists, then clicks every control of the touched pages against docs/comportamento-atteso.md.
---

# Testing interactions

## Steps

1. If the click-through suite exists, run it on your own computer, before the PR is opened or
   updated. `npm pkg get scripts.e2e` prints its command; `{}` means it has not landed yet.
   ```sh
   npm run e2e
   ```
   CI does not run it on a push: do not push to "let CI run e2e" and do not wait for it. CI
   e2e runs once, on demand, right before the merge (`preparing-a-merge`, «CI minutes» and
   step 11).
2. Serve the PR build (step 1 of `verifying-visuals`). With Playwright (the `playwright`
   devDependency, driven by a Node script), click every control on the pages the PR touches,
   at 390 and at 1280 px, listening to `page.on("console")` and `page.on("pageerror")`:
   - selects, pills, tabs, `details`, inputs, including edge values (empty, 0, negative, very
     large, a decimal with a comma);
   - charts: tap, drag from one year to another, Shift+arrows, Esc;
   - «Condividi» where the page has it, then open the shared URL in a new page;
   - the theme switch and the IT/EN switch.
3. Compare each result with the page's numbered checks in `docs/comportamento-atteso.md`
   (for example `PEN-07`), if the file exists. A behaviour the list does not cover is added to
   it in the same PR: the page's prefix, the next free number, the control, the action and
   the expected result in one sentence. Until the file exists, write the expected behaviour
   next to each result in the PR body.

## Passa se

- `npm run e2e` exits 0 locally, when it exists.
- Every control does what the list (or the PR body) says: a shared URL reopens the same
  state, the theme and language switches keep the page and its state where the page keeps it.
- No console error and no page error during the whole run.

## Nel corpo della PR

Under «Verifica»: the summary line of `npm run e2e`, then one line per control clicked:
page, width, control, input, result, and the check number (`PEN-07`) or "nuovo: PEN-12".
