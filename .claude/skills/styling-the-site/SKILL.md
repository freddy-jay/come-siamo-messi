---
name: styling-the-site
description: Use before editing public/styles.css, a colour, a font size, a control or the look of a chart in "Come siamo messi?", or when test/theme, type-scale, controls, stylesheet, colour-meaning or chart-theme fails. Where each look is declared and what it may mean.
---

# Styling the site

Which chart form to use and how much text a card carries: skill `telling-with-data`. Motion:
skill `animating-the-site`.

## Charts

All charts are Apache ECharts or plain HTML written by build-leads. Time series use
`renderEchartsTimeLine` (projected band, series-break markLine, year selection, arrow keys,
drag-to-compare stored in `ctx.chartCompare`; with `money: true` the compare panel adds the
real-terms comparison via `realFactor(year)`, `null` outside index coverage, never 1; no
percentage across opposite signs). Every chart takes its looks from `src/site/chart-theme.ts`:
page modules pass data and pick a role, never a number. Geometry lives in the `--chart-*`
variables of `:root`. `test/chart-theme.test.ts` forbids numeric font sizes, weights, symbol
sizes, bar widths, radii and line widths outside it, hand-written font families, animation
without `animation: false`, and ECharts legends in the canvas (legends are HTML). Charts fit
the viewport on every device.

## Colours

Colours live in exactly two blocks of `public/styles.css`, `:root` and
`:root[data-theme="dark"]`, pointing at `public/vendor/tokens-italia.css`
(`--primary: var(--it-color-blue-40)`); only the declared derogations (tricolour stripe, brand
mark, country tints, translucent tints) are literal hex. CSS uses `var(--…)`; modules use
`siteTheme()` from `src/site/theme.ts`, a function because the theme changes; `refreshTheme()`
re-reads the palette once per theme change (the one allowed module-level `let`, declared in
`eslint.config.js`). `test/theme.test.ts`: no hex, no `rgba()` and no keyword `white` outside
the two blocks and `theme.ts`, in sources and emitted JS (comments included); text over a solid
fill goes through `--on-primary`, `--on-selected` or `--stack-*-text`.

## One colour, one meaning

The answer of a card is one figure in `--primary` (`--on-dark-accent` on dark cards); every
other figure stays in the ink. A pick among the data turns `--selected`; `--primary` is also
the state of controls. A negative value is `--negative-ink` with the true minus and a word; a
change is never coloured. A drawing that splits a total into groups with a key gives the answer
`--primary`, then `--part-1…4`, then `--aggregate-grey` («all the others together»); ordered
groups take `--group-other`. **A group keeps one colour across a page**: pin it with a `tone-*`
class, which sets `--tone`, read by every component. `test/colour-meaning.test.ts` holds these.

## The dark theme

`:root[data-theme="dark"]` redefines roles only, always as `var(--it-color-…)`. No
`prefers-color-scheme` in the stylesheet: an inline script in every `<head>` writes
`data-theme` before the stylesheets load. Two states: automatic, or a choice stored in
`localStorage` under `come-siamo-messi:tema`. On change: `refreshTheme()`, then `themechange`
on `document`; `app.ts` repaints, pages with their own module re-mount (ECharts bakes colours
in at `setOption`).

## Type, controls, stylesheet

- Headings take their size from a role token (`--type-display`, `--type-title-1…4`,
  `--type-lead`), stepped down under 768 px. The «titoli per ruolo» table is the only place a
  heading gets `font`, line height and tracking. One `h1` per page. `test/type-scale.test.ts`.
- One focus ring (`:focus-visible` on design-system tokens, `--focus-inverse` on surfaces dark
  in both themes). A field is a box with its label inside (`.field-box`, `.field-number`).
  Round means pressable: pills for one-word buttons, 44 px circles for single glyphs,
  `--radius` for anything holding content. `test/controls.test.ts`.
- Every custom property is read and every class exists. A page-scoped rule (`#id …`) only
  places and sizes; a different look is a variant on the component's class. Callouts use
  `--callout-rule`; fonts come from `--font-sans|display|mono`; tracking is `0` or a
  `--tracking-*` token; no figure above 48 px. `test/stylesheet.test.ts`.
- After editing anything under `src/site/` or `styles.css`, bump `?v=` in every page, IT and EN
  (`test/i18n.test.ts` checks they match).

## Frontend aesthetics

Added by the owner on 28 October 2026. Where it conflicts with a rule enforced by a test (the
type scale, the two colour blocks, the design-system tokens, reduced motion), the test wins
until the rule is changed on purpose.

```
<frontend_aesthetics>
You tend to converge toward generic, "on distribution" outputs. In frontend design, this creates what users call the "AI slop" aesthetic. Avoid this: make creative, distinctive frontends that surprise and delight. Focus on:

Typography: Choose fonts that are beautiful, unique, and interesting. Avoid generic fonts like Arial and Inter; opt instead for distinctive choices that elevate the frontend's aesthetics.

Color & Theme: Commit to a cohesive aesthetic. Use CSS variables for consistency. Dominant colors with sharp accents outperform timid, evenly-distributed palettes. Draw from IDE themes and cultural aesthetics for inspiration.

Motion: Use animations for effects and micro-interactions. Prioritize CSS-only solutions for HTML. Use Motion library for React when available. Focus on high-impact moments: one well-orchestrated page load with staggered reveals (animation-delay) creates more delight than scattered micro-interactions.

Backgrounds: Create atmosphere and depth rather than defaulting to solid colors. Layer CSS gradients, use geometric patterns, or add contextual effects that match the overall aesthetic.

Avoid generic AI-generated aesthetics:
- Overused font families (Inter, Roboto, Arial, system fonts)
- Clichéd color schemes (particularly purple gradients on white backgrounds)
- Predictable layouts and component patterns
- Cookie-cutter design that lacks context-specific character

Interpret creatively and make unexpected choices that feel genuinely designed for the context. Vary between light and dark themes, different fonts, different aesthetics. You still tend to converge on common choices (Space Grotesk, for example) across generations. Avoid this: it is critical that you think outside the box!
</frontend_aesthetics>
```
