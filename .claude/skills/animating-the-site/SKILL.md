---
name: animating-the-site
description: Use when adding, changing or reviewing any motion in "Come siamo messi?": a CSS transition or animation in public/styles.css, a drawing that changes on screen, a scroll-driven accent, a press or hover state. What may move, how to time it, and what must hold under reduced motion.
---

# Animating the site

Motion was welcome in the owner's rule of 12 December 2026. On 14 December 2026 the review of
the preview cut it back: drawings that waited clipped until they scrolled in (`bar-reveal`,
`stage-in`) left a reader who stopped halfway with names and no bars. What remains is below.
The craft rules for controls are adapted for a static, framework-free site from Emil
Kowalski's design-engineering skills (github.com/emilkowalski/skills, MIT licence); the
originals target React and the Motion library, which this site does not use and must not add.

## 1. Drawings are whole from the first pixel

- The finished drawing is the HTML written by `scripts/build-leads.ts` and the page module.
  No clip, no fade, no growing length, no transparent mark, ever: a reader, a crawler, a
  screenshot and a page with JavaScript off all see the same drawing (SITO-98, PEN-43).
- The only motion on data is **`mark-emphasis`**: a brief brightness pulse (0.8 s, once) on the
  mark that carries the answer (the gap, the chosen row, the group in primary). `bindReveals`
  in `src/site/reveal.ts` sets `data-reveal="in"` the first time the drawing can be read whole:
  all of it on screen or, for a taller one, 60% of the viewport (`READABLE_SHARE`).
  `data-reveal="pending"` hides nothing. Every page controller with drawings calls
  `bindReveals` from its `bind()`.
- A new mark that should get the accent joins the `:is(…)` list next to `@keyframes
  mark-emphasis` in `public/styles.css`; it does not get its own keyframes.
- The one exception is the journey of `/viaggio-di-un-euro`: «Rivedi il viaggio» replays the
  split of each stage on request (`journey-split`), with nothing disappearing and no length
  changing.
- ECharts: `animation: false` stays (`test/chart-theme.test.ts`).
- A number never counts up: for a moment the page would show a false figure.

## 2. Should a control move?

Only to **confirm** a press, a choice or a panel opening. When a reader changes the year, the
measure or the item, the marks take their new value at once: bars or lines that animate on a
change are on the list of things never to see (SITO-69, `docs/comportamento-atteso.md`). A
control used repeatedly (year picker, territory menu, theme switch): fast or not at all.
Anything driven from the keyboard: no animation.

| What | Duration | Easing |
|---|---|---|
| Press feedback (`:active`, `scale(.97)`) | 100–160 ms | `var(--ease-out)` |
| Panels, menus, details | 150–250 ms | `var(--ease-out)` |

- Never `ease-in` and never `linear`. Name the properties: never `transition: all`.
- Animate only `transform`, `opacity` and `filter`. Never width, height, margin, padding, top
  or left: they move the layout, and the CLS limit is 0.05 (`npm run misura:cls`).
- Nothing enters from `scale(0)` or from far away.
- Hover motion only inside `@media (hover: hover) and (pointer: fine)`.

## 3. Never in the way

- Nothing blocks scrolling or tapping while it plays.
- A control pressed twice, or a scroll past, ends at the final state: transitions for anything
  a reader triggers, keyframes only for the one-shot accent.
- No scroll hijacking, no pinned sections, no autoplay loop, no parallax. Scrolling to an
  anchor follows `scroll-behavior` in `styles.css` (smooth, `auto` under reduced motion):
  never pass `behavior: "smooth"` from a script.
- `@media (prefers-reduced-motion: reduce)`: nothing moves and nothing fades, and
  `bindReveals` returns at once. Every new animation sits inside `@media screen and
  (prefers-reduced-motion: no-preference)` in the same commit, and Playwright is run once with
  `reducedMotion: "reduce"` to see that nothing is left out.

## Review: block these

| Seen in the diff | Instead |
|---|---|
| A drawing clipped, transparent or shorter until it scrolls in | the finished drawing in the HTML, `mark-emphasis` on the answer mark |
| Motion on data other than the answer accent | nothing, or the reason in the PR body and a blind reading |
| `transition: all`, `ease-in`, a UI duration over 300 ms | named properties, `var(--ease-out)`, 150–250 ms |
| Animated width, height, margin, padding, top, left | `transform`, `opacity`, `filter` |
| An animation outside the `no-preference` media query | the media query, in the same commit |
| A count-up on a figure | the figure as text |
| A replay on every scroll past | once per reading |
| Marks that animate when the year, measure or item changes | the new value at once (SITO-69) |
| A new npm package or a second vendored library for motion | CSS |
