# Apple Human Interface Guidelines — audit of the site

> **Ambito storico:** audit del 22 ottobre 2026. «Changed», conteggi, percorsi e problemi aperti descrivono quella revisione; alcuni moduli sono stati sostituiti dalla PR 70. Le fonti esterne restano riferimenti, non nuove regole vincolanti. Per le istruzioni adottate e la mappa corrente, vedere [l’indice della documentazione](README.md).

Audit carried out on **2026-10-22** against the Apple Human Interface Guidelines
(<https://developer.apple.com/design/human-interface-guidelines>), read that day from Apple's own
pages (the JSON behind each page, converted to text), not from memory. Each decision below names
the page it rests on and quotes the guideline. The web-specific fixes also follow Emil Kowalski's
design-engineering skills (<https://github.com/emilkowalski/skills>: `mobile-native`,
`emil-design-eng`, `review-animations`, `break-ui`), named where they were the reason.

**What this document is.** The HIG is written for Apple platforms, not for websites, and like
`docs/design-system-italia.md` it does not bind the portal. Most of its guidance is about
accessibility, legibility, motion, colour, charts and touch, and that guidance applies to a site
read on an iPhone, an iPad or a Mac as much as to an app. Guidance about Apple-only technologies
(Liquid Glass, SF Symbols, Dynamic Island, widgets, visionOS) is out of scope.

Pages read: accessibility, color, dark-mode, typography, layout, motion, writing, inclusion,
materials, icons, images, privacy, branding, charts, charting-data, loading, launching, feedback,
modality, entering-data, offering-help, onboarding, searching, settings, buttons, toggles,
segmented-controls, pickers, pop-up-buttons, pull-down-buttons, menus, toolbars, tab-bars,
sidebars, search-fields, disclosure-controls, labels, lists-and-tables, boxes, text-views,
text-fields, virtual-keyboards, sheets, popovers, page-controls, scroll-views, sliders, steppers,
progress-indicators, focus-and-selection, gestures, keyboards, pointing-devices,
designing-for-ios, designing-for-ipados, designing-for-macos. Every URL is
`https://developer.apple.com/design/human-interface-guidelines/<page>`.

## Changed

### Accessibility and motion

| What | Guideline | Change |
| --- | --- | --- |
| Three scripted scrolls (catalogue filter, scene change, /regioni history) animated even with Reduce Motion on | [accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility): «When this setting is active, ensure your app or game responds by reducing automatic and repetitive animations» | `scrollIntoView` no longer forces `behavior: "smooth"`; it follows `scroll-behavior` in `styles.css`, which is `auto` under `prefers-reduced-motion` (`catalog.ts`, `playground.ts`, `regioni.ts`) |
| The explorer stage slid in (`translateY` + `scale`) also under Reduce Motion | accessibility: «Replacing transitions in x-, y-, and z-axes with fades to avoid motion» | under `prefers-reduced-motion` the stage only fades in (`stage-fade`) |
| No variant for Increase Contrast | [color](https://developer.apple.com/design/human-interface-guidelines/color): «If you define a custom color, make sure to supply light and dark variants, and an increased contrast option for each variant»; accessibility: «ensure it at least provides a higher contrast color scheme when the system setting Increase Contrast is turned on» | `@media (prefers-contrast: more)` maps secondary text to the strong secondary step and separators to the field-border step, in both themes; charts repaint when the setting changes (`theme-switch.ts`) |
| Footer links about 19px tall | accessibility: iOS default control size 44×44 pt, minimum 28×28 pt | `[data-footer] > a` has a 44px tap area |
| At 320px (Display Zoom) or 200% page zoom the menu button shrank to 19px and then left the screen | [layout](https://developer.apple.com/design/human-interface-guidelines/layout): «Be prepared for text-size changes»; accessibility: «Offer sufficiently sized controls» | the header controls no longer shrink; under 360px the site name is visually hidden (still read) and the mark stays |
| Long BDAP resource names pushed the link off the catalogue dialog at 375px | [typography](https://developer.apple.com/design/human-interface-guidelines/typography): «Keep text truncation to a minimum» | the name column can shrink and wraps (`overflow-wrap: anywhere`); the link has 44px |

### Charts

| What | Guideline | Change |
| --- | --- | --- |
| Time-line charts were named by topic only | [charts](https://developer.apple.com/design/human-interface-guidelines/charts): «you need to identify the chart's type — such as bar or line — explain what each axis represents, and describe details like the upper and lower axis bounds» | every time line's label adds «Grafico a linee dal … al …, valori fra … e …» and the keyboard keys, also where there is no details table (home) |
| Comparing two years with Shift+arrows was silent | charts: «Help people notice important changes in a chart… ensure that VoiceOver users and people who turn off animations know about them» | a hidden `role="status"` next to the compare panel says the comparison, only when it changes |
| /previsto-e-speso and /analisi had `aria-live` on the whole card, which spoke on every pointer move | same guideline (announce changes, not noise) | removed; every explorer card has a hidden status that repeats the answer once the reader has stopped for 800 ms |
| The home Sankey took the arrow keys but was exposed as an image | charts: «Make an interactive chart easy to navigate when using keyboard commands» | once bound it is a `role="slider"` with `aria-valuenow/max/text` for the item in focus |
| Petrol bars: product vs taxes told apart only by colour (names in the tooltip) | charts: «Avoid relying solely on color to differentiate between different pieces of data» | a visible key under the chart |
| Home sparklines named the question only | charts: «it's rarely enough to merely report a data value unless you also include context» | the label adds the first and last year with their values |
| /regioni caption: «in blu chi versa…» | charts: «Describe what the chart's details represent, not what they look like» | «a destra dello zero, in blu, chi versa…» |
| Stacked-bar legend (unlisted /analisi): selection only by class, 39px buttons | accessibility: «Offer visual indicators… to help people perceive… changes in state» | `aria-pressed`, 44px |

### Controls and touch

| What | Guideline | Change |
| --- | --- | --- |
| Custom buttons had no press state, and the browser tap flash was off | [buttons](https://developer.apple.com/design/human-interface-guidelines/buttons): «Always include a press state for a custom button» | compact controls scale to .97 on `:active` (120 ms ease-out, Emil: «Button press feedback 100–160ms»); full-width rows dim instead, because a wide row that shrinks slides at the edges |
| 33 `:hover` rules applied on touch, where a tap leaves them stuck (a closed receipt row looked open) | Emil `mobile-native` §1, «Hover state stuck after tap» | every `:hover` is inside `@media (hover: hover) and (pointer: fine)`; `:focus-visible` parts stay outside |
| Tap highlight off only on `button, a`; no `touch-action`, no `user-select` on controls | Emil `mobile-native` §2, §5, §8 | highlight off on `html`; `touch-action: manipulation` on controls; command text not selectable on long press |
| Landscape iPhone (844–932px) still got 12–14px selects and zoomed on focus | Emil `mobile-native` §4; [virtual-keyboards](https://developer.apple.com/design/human-interface-guidelines/virtual-keyboards) | the 16px field rule applies under 768px **and** on any coarse pointer |
| The theme button in the menu panel read «Pagina scura» on a light page | [menus](https://developer.apple.com/design/human-interface-guidelines/menus): «Include a verb if a changeable label isn't clear enough» | visible label is the verb, same as its accessible name: «Passa alla pagina scura» |
| The year sheet and dialog let scrolling run on to the page | Emil `mobile-native` §6 | `overscroll-behavior: contain` |
| Status bar colour was the brand blue over a light grey page, and ignored a manual theme choice | [dark-mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode): «Ensure that your app looks good in both appearance modes»; Emil `mobile-native` §10 | light `theme-color` is the page colour; after a manual choice both tags take the chosen theme's page colour |
| The inflation panel opened in 400 ms with `ease` | [motion](https://developer.apple.com/design/human-interface-guidelines/motion): «Aim for brevity and precision in feedback animations» | 250 ms `ease-out` |

### Writing

| What | Guideline | Change |
| --- | --- | --- |
| Hints said «Tocca…» (tap) on desktop too | [writing](https://developer.apple.com/design/human-interface-guidelines/writing): «Make sure you describe gestures correctly on each device» | «Scegli…», which is true for a finger, a mouse and a keyboard |

### Layout (second pass, after a review of /viaggio-di-un-euro at 1440px)

The first pass checked rules one property at a time (contrast, sizes, motion, labels) and missed
how the pages are laid out at desktop width. Measured at 1440px, dark theme:

| What | Guideline | Change |
| --- | --- | --- |
| The answer sentence sat in a right-hand column (x 962px, 18px), the title alone on the left | [layout](https://developer.apple.com/design/human-interface-guidelines/layout): «place the most important items near the top and leading side» | the opener is one column at every width: title, then the answer under it, then the switch; on the cards' left edge, the sentence capped at a readable line (68ch) |
| Every light card spanned 1320px and centred a 1020px column, so its content started 149px in | layout: «Align elements to make them easier to scan» | the card starts at the page's leading edge with 24px padding; a second pass (owner's screenshot «why this spacing?») found that capping cards at 1068px left a 250px empty band to the right at 1440px under a 1320px header, so cards fill the page frame again and charts fill the card, while captions and notes stay within `--measure` |
| On /viaggio-di-un-euro the staircase was 634px wide, the two lists below it 1010–1020px | [charting-data](https://developer.apple.com/design/human-interface-guidelines/charting-data): «Prefer consistency across multiple charts»; [charts](https://developer.apple.com/design/human-interface-guidelines/charts): «align the leading edge of a chart with the leading edge of other views» | all three are the full column |
| «Dipende da che cosa compri» was explained as «In blu il carrello, in grigio IVA e accise» | charts: «Avoid relying solely on color…», «Describe what the chart's details represent, not what they look like» | a visible key («Nel carrello», «IVA e accise»), and the caption no longer names colours |

Motion touched in the same pass, reviewed with Emil Kowalski's `emil-design-eng`:

| Before | After | Why |
| --- | --- | --- |
| `animation: stage-in .32s ease-out` | `.24s var(--ease-out)` | UI animations stay under 300ms; the stage changes on every choice |
| `transition: transform .25s ease` (header hiding on scroll) | `.2s var(--ease-out)` | entering and exiting motion uses ease-out, and the built-in curves are too weak |
| inflation panel and press state on the built-in `ease-out` | `var(--ease-out)`, `cubic-bezier(0.23, 1, 0.32, 1)` | one strong curve for the whole site |
| `.question-dot::before { transition: width .2s }` | unchanged | a 6→20px dot inside a fixed 44px box: the layout cost is negligible, and `scaleX` would squash its round ends |
| `dialog::backdrop { backdrop-filter: blur(4px) }` in every setting | no blur under `prefers-reduced-transparency: reduce` | Apple design (WWDC, «Reduced motion & accessibility»): translucent surfaces turn solid for people who reduce transparency |

### Fields, feedback, loading and navigation

| What | Guideline | Change |
| --- | --- | --- |
| /le-mie-tasse: a `type="number"` field whose note says «Esempio: 30.000 €»; typing «30.000» gave 30 € | [text-fields](https://developer.apple.com/design/human-interface-guidelines/text-fields): «Validate fields when it makes sense»; [virtual-keyboards](https://developer.apple.com/design/human-interface-guidelines/virtual-keyboards): «Choose a keyboard that matches the type of content people are editing» | both fields are `type="text" inputmode="numeric"`, read with the same parser as /ricchezza (`parseTypedAmount`), rewritten with thousands separators on change, notes linked by `aria-describedby`, `enterkeyhint="done"` |
| /redditi accepts negative incomes but opened the iOS decimal keypad, which has no minus key | virtual-keyboards (same guideline) | `inputmode` removed there, so the digits-and-symbols keyboard (with «−») opens; `enterkeyhint="go"`. On /ricchezza every amount under the first decile gets the same answer, so the numeric keypad stays and the note says to write 0 |
| 16 of 17 error toasts gave no next step; the English ones said «We couldn't…» | [writing](https://developer.apple.com/design/human-interface-guidelines/writing): «be clear about what someone can do to fix it»; «Avoid using we» | every toast ends with «Ricarica la pagina per riprovare.» / «Reload the page to try again.», no «we» |
| Five pages had busy cards with no spoken loading state, and a hung request kept the skeletons up for ever | [loading](https://developer.apple.com/design/human-interface-guidelines/loading): «Clearly communicate that content is loading» | a hidden «Caricamento dei dati…» inside each busy card (shown to screen readers only while `aria-busy="true"`); `fetchJson` gives up after 15 s without a response and the page shows its error |
| «Link copiato» changed only the button text; a failed copy said nothing | [feedback](https://developer.apple.com/design/human-interface-guidelines/feedback): «Make sure all feedback is accessible» | announced through a `role="status"`; a failed copy says so and tells the reader to copy from the address bar |
| The desktop menu marked the current section only with a ring | [sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars) / [tab-bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars): show where people are | the group button also says « (sezione attuale)» to screen readers |
| The catalogue took over ⌘K / Ctrl+K, the browser's own search on Windows | [accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility): «Avoid overriding system-defined keyboard shortcuts» | the shortcut is «/», only outside text fields |
| The «Tutti gli anni» sheet closed only with × or Esc; its opener had no `aria-expanded`; it closed by itself when the iOS toolbar collapsed | [sheets](https://developer.apple.com/design/human-interface-guidelines/sheets): «Support swiping to dismiss a sheet» | a tap on the backdrop closes it, the opener reports its state, the sheet closes on a width change only |
| Two tables on /viaggio-di-un-euro scrolled sideways by 92–136px at 390px with no sign | [lists-and-tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables); Emil `break-ui` («Fixed-height container with no fade or scroll affordance») | every scroll table filled by `fillScrollTable` fades its right edge while there is more to see, as /europa and /lavoro already did |

## Kept on purpose

- **The light/dark button.** [dark-mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode)
  says «Avoid offering an app-specific appearance setting». The owner decided to keep it: the
  starting state already follows the device (no stored choice → `prefers-color-scheme`), and the
  button only turns that into a choice. It is a declared exception, not an oversight.
- **14px secondary text.** [typography](https://developer.apple.com/design/human-interface-guidelines/typography)
  sets the iOS default body at 17 pt and the minimum at 11 pt, and its own text styles at the
  default size put Subhead at 15 pt and Footnote at 13 pt. Captions, notes and method text at 14px
  sit between those two styles; body and answers are 16–18px; nothing is under 12px.
- **Safe areas.** The pages do not use `viewport-fit=cover`, so Safari keeps content inside the
  safe area by itself ([layout](https://developer.apple.com/design/human-interface-guidelines/layout):
  «Respecting the safe area is essential»); the bottom sheet already pads by
  `env(safe-area-inset-bottom)`.
- **Segment widths.** [segmented-controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls)
  says «In general, keep segment size consistent». The switches size each segment to its label
  because the Italian labels differ a lot in length («Come pubblicato» / «Rivalutato a oggi»,
  «In euro» / «In % delle spese finali»); equal widths would wrap the longer one at 390px.

## Already compliant (checked, not changed)

- Weights: nothing at or under 300 (typography: «avoid light font weights»). Two typefaces
  (typography: «Minimize the number of typefaces»).
- Contrast: every text role is measured by `test/contrast.test.ts` in both themes, at 4.5:1 or
  more (accessibility, dark-mode).
- Focus: one focus ring everywhere, inverted on dark panels (focus-and-selection, keyboards).
- Skip link, `aria-current` on the current page, `aria-expanded` on menus, Esc closes the menu and
  returns focus (sidebars, menus, keyboards).
- Carousel: five cards, arrow buttons as well as swipe, no autoplay (page-controls,
  accessibility: «Minimize use of time-boxed interface elements»).
- Popover on wide screens, sheet on the phone (popovers: «Avoid displaying popovers in compact views»).
- Charts: SVG renderer with `role="img"`/`role="slider"` and a name, tables with `<caption>` and
  `scope` in the details, whole-plot hit areas, names at line ends instead of colour legends,
  separators between stacked tiles (charts, charting-data, lists-and-tables).
- Loading skeletons release `aria-busy` and show an in-place error with `role="alert"` (loading,
  feedback).

## Not done yet

- **Text that follows the reader's own text size.** Every font size is in px, so browser zoom
  works (and now keeps the header usable at 200%), but the browser's default-size setting and
  iOS Dynamic Type do not reach the page. Accessibility asks for text that can grow to 200%
  «through custom UI, or by adopting Dynamic Type». Moving the 267 font sizes and the type
  tokens to `rem` (and optionally `font: -apple-system-body` on Apple devices) touches every page
  and the tests in `test/type-scale.test.ts`; it is a change of its own.
- **Swipe to dismiss** the year sheet (sheets). The backdrop tap is in; a drag gesture is not.
- **A values table for the two home time lines** (charts: «don't require interaction to reveal
  critical information»). They now describe their range and keys, but the per-year values are
  still reached only by moving through the chart.
- **Shapes for Italy vs EU-27 dots on /europa** (charts: «use different shapes»): the value
  columns already name them; a shape per role in `chart-theme.ts` would add a second cue.
- **Real-device check.** Sticky hover, the press states, the keypads and the sheet were
  verified in code and in Chromium emulation, not on an iPhone (Emil `mobile-native` §11).
