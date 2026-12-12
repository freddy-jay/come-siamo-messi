---
name: animating-the-site
description: Use when adding, changing or reviewing any motion in "Come siamo messi?": a CSS transition or animation in public/styles.css, a chart that draws or changes on screen, a scroll-driven reveal, a press or hover state. When motion helps the reader understand a number, how to time it, and what must hold under reduced motion.
---

# Animating the site

Motion is welcome here (owner, 12 December 2026) and has one job: to show where a number comes
from or what changed between two views. The craft rules below are adapted for a static,
framework-free site from Emil Kowalski's design-engineering skills
(github.com/emilkowalski/skills, MIT licence); the originals target React and the Motion
library, which this site does not use and must not add.

## 1. Should it move at all?

Give the purpose in one of three words, or do not animate:

- **Explain**: a total splits into its parts, a line draws from the first year to the last, a
  euro loses pieces on its way to the basket.
- **Orient**: the same marks move to a new arrangement when the view changes, so the reader
  sees it is the same data.
- **Confirm**: a press, a choice, a panel opening.

Then ask how often the reader sees it. A chart entering the screen: once per reading, it may
take time. A control used repeatedly (year picker, territory menu, theme switch): fast or not
at all. Anything driven from the keyboard: no animation.

## 2. Timing

| What | Duration | Easing |
|---|---|---|
| Press feedback (`:active`, `scale(.97)`) | 100–160 ms | `var(--ease-out)` |
| Panels, menus, details | 150–250 ms | `var(--ease-out)` |
| A view changing in place (marks moving) | 300–500 ms | ease-in-out |
| A chart's first entrance | up to 800 ms in all, stagger included | `var(--ease-out)` |

- Never `ease-in` and never `linear` on an entrance: the first frames are the ones the reader
  watches. `--ease-out` is already in `:root`.
- Name the properties: never `transition: all`.
- Animate only `transform`, `opacity` and `clip-path`. Never width, height, margin, padding,
  top or left: they move the layout, and the CLS limit is 0.05 (`npm run misura:cls`). Bars
  grow with a `clip-path` reveal, never a scale, because a scaled bar shows a wrong length on
  the way (`@keyframes bar-reveal`).
- Nothing enters from `scale(0)` or from far away: a few pixels and opacity are enough.
- ECharts: `animation: false` stays the default (`test/chart-theme.test.ts`); a chart that
  must draw or morph does it through a helper in `src/site/chart-theme.ts`, so the timing
  lives in one place.

## 3. Choreography

- One entrance per container. If the card reveals, its rows are already there, or the rows
  reveal and the card stands still. Never both.
- Cast the parts: the figure and its mark lead, labels follow with less movement, axes, cards
  and prose never move.
- Stagger 30–80 ms between marks, by importance and not by DOM order, and only for the first
  five or six; the rest arrive with the last one. No equal delays down a list of 27 countries.
- Marks keep their identity: on a change of view the block that was «pensioni» moves and
  resizes. A cross-fade between two unrelated drawings explains nothing.
- Once per reading: a chart animates the first time it enters the screen
  (`IntersectionObserver`, then disconnect) and not again on scroll back.

## 4. Never in the way

- Nothing blocks scrolling or tapping while it plays; whatever is visible is pressable.
- Interruption: a control pressed twice, or a scroll past, ends at the final state. Use
  transitions (they retarget) for anything a reader can trigger; keyframes only for one-shot
  entrances, with `animation-fill-mode: both`.
- No scroll hijacking, no pinned section taller than three screens, no autoplay loop, no
  parallax. Heights for pinned sections come from the measured window, not `vh`, because the
  phone's browser bars change it.
- Hover motion only inside `@media (hover: hover) and (pointer: fine)`.

## 5. The finished chart is the HTML

- The end state is what `scripts/build-leads.ts` and the page module write. Motion is added on
  top by a class or a keyframe; a page with JavaScript off, a crawler and a screenshot test
  all see the finished chart.
- `@media (prefers-reduced-motion: reduce)`: no movement, no stagger, no drawing-in; the end
  state at once, an opacity fade of at most 200 ms where it helps. Every new animation ships
  with its reduced-motion rule in the same commit, and Playwright is run once with
  `reducedMotion: "reduce"` to see that nothing is left hidden.
- A number never counts up from zero to its value: for a moment the page would show a false
  figure. The mark moves, the figure is simply there.
- A step-by-step explanation (the waterfall, the splitting total) must also be complete when
  stepped through by scrolling fast: the last step shows everything.

## Review: block these

| Seen in the diff | Instead |
|---|---|
| `transition: all`, `ease-in`, a UI duration over 300 ms without a reason | named properties, `var(--ease-out)`, 150–250 ms |
| Animated width, height, margin, padding, top, left | `transform`, `opacity`, `clip-path` |
| An animation with no reduced-motion rule | the rule, in the same commit |
| Content invisible until a script runs | end state in the HTML, motion on top |
| A card that reveals and then staggers its rows | one entrance |
| A count-up on a figure | the figure as text, the mark animated |
| A replay on every scroll past | once per reading |
| A new npm package or a second vendored library for motion | CSS, the Web Animations API, ECharts |
