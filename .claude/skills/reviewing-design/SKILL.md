---
name: reviewing-design
description: Use when a PR of "Come siamo messi?" touches a page, its HTML, a module that renders it or public/styles.css, and on every combined preview, before merging (step 5 of preparing-a-merge, right after verifying-visuals). The design review against the design system, AGENTS.md and current web-UI practice; blockers and majors block the merge.
---

# Reviewing design

A first-time visitor gives the site one look. This review asks whether that look holds.
Sources: `AGENTS.md` for product principles, the accepted editorial handoff in
`docs/design/developer-handoff/`, and the local tokens/components in `public/styles.css`,
`theme.ts` and `chart-theme.ts` with their tests. `docs/README.md` identifies current documents.
`docs/design-system-italia.md` and `docs/apple-hig.md` are external references, not standards
that override this portal. Every finding cites the local rule it breaks.

Severity: **blocker** (a visitor would leave, misread a number or think the site is broken),
**major** (visibly unpolished or inconsistent, costs trust), **minor** (polish). Blockers and
majors block the merge.

## Steps

1. Serve the deploy build: `npm run build`, then `SITE_ROOT=dist PORT=4173 node server.ts`.
2. Run `verifying-visuals` on every page the PR touches, at 390, 820, 1280 and 1440 px, light
   and dark, in both Italian and English: its screenshots and its JSON are the material of this review. Under 768 px the
   script also measures rule E17: every control in `main` at least 44×44 px (a field inside its
   `label` box is measured on the box; a link inside a sentence is exempt), and every `select`,
   `input` and `textarea` written at 16 px or more; a miss fails the run like the card checks.
3. Measure layout shift (rules A3, G22), limit 0.05 in each condition:
   ```sh
   npm run misura:cls -- --port 4173 --pages home,pensioni
   ```
   It loads each page five times: 390 px as a phone (`isMobile`, touch), 390 px with a desktop
   browser, 1280 px, and on a slow network (`/data/*.json` delayed 1.2 s, fonts 0.6 s) at 390 as
   a phone and at 1280. Each line names the elements that moved. It counts every layout-shift entry,
   including those Chromium marks `hadRecentInput`: in an automated run nobody touches the page,
   and with `isMobile` Chromium marks the load shifts as following an input (skipping them read
   0.000 on /regioni at 390 while it moves by 0.32 on `main`). A script that clicks or types
   before measuring passes `inputByScript` to `summarizeShifts` and only then drops them. Run it again with
   `--ritardo-dati 600` and `--ritardo-dati 400`: the shift depends on when the data lands
   (/regioni reads 0 on a fast phone and 0.71 with the data 600 ms late). A page can be still on
   a phone and jump by 0.2 to 0.9 on a computer.
4. Look at the page before it is ready: `npm run misura:cls -- --port 4173 --pages <pages>
   --filmstrip verifica/filmstrip` also saves the first screen at 300, 700 and 1500 ms, at 390
   and 1280, with data, scripts and fonts late. Open the six frames per page. Pass: no white or
   empty card, no bare «Caricamento…» / «stanno arrivando…» text as the main thing on screen, no
   footer in the middle of the first screen, the h1 already in place.
5. Open every deep link the page supports, at 390 and 1280 px. Take the real parameter names
   and values from the page module (`rg -n "searchParams|params.get" src/site`) and
   `docs/comportamento-atteso.md`: for example `?regione=` on Regioni, `?anno=` on the
   supported timelines, `?euro=oggi` where revaluation exists, and chart comparison keys
   in `src/site/app/chart-state.ts`. Test legacy `?scene=` links as migrations to the new
   anchors, not as a demand to restore retired controls. Pass: the
   linked card is scrolled into view (its top inside the first screen, under the header), the
   choice is applied (the year, item or switch shows as chosen, `aria-pressed="true"` where it
   applies), and `npm run verifica:visiva` on the same URL has no finding. Then change the
   choice and press Back (`page.goBack()`): the page shows the linked state again, and a second
   Back leaves for the page you came from, not a second copy of the same page. Where a documented control intentionally uses
   `replaceState`, test that replacement behavior rather than requiring a new history entry.
6. On a page nobody has touched, move the pointer across every chart and hover every control
   without clicking (`page.mouse.move` in steps over each chart's box). Pass: `page.url()` is
   the same before and after; only a tap, a click or a key may write to the URL.
7. Open a mistyped address, `/pensionii` and `/en/pensionii`, on the deploy build and on the
   Vercel preview. Pass: a branded page in the right language with the site header and menu, a
   sentence that says the page does not exist and a way back to the questions; not a bare
   «Pagina non trovata» or Vercel's own 404. The implemented pages are `public/404.html`
   and `public/en/404.html`; confirm both on the build being reviewed. Current local-server
   gap: `server.ts` still returns plain text for unknown routes even when serving `dist/`.
   Opening `/404.html` does not verify that fallback. Report this separately; keep the
   branded unknown-route behavior as a requirement, not a claimed completed check.
8. Compare each chart with its table: `npm run verifica:visiva` fails when a chart label next to
   a row name disagrees with that row (+13,3 against +13,2). For the charts it cannot pair (a
   line chart, a stacked tile), read the year or item shown in the chart and look it up in «Tutti
   i valori in tabella»: same figure, same rounding.
9. Measure every new colour pair: `node scripts/contrast.ts <light|dark> --<name> --<other-name>`.
   Pass: text 4.5:1, large text and UI parts 3:1, in both themes. `--separazione` is advisory: it
   prints the CIE76 distance between series colours in normal and anomalous vision, with no
   absolute threshold; the binding rule is `test/contrast.test.ts` (the dark theme separates its
   series at least as much as the light one). Report the smallest distance it prints.
10. Measure the opener on every page the PR touches and on two pages it does not touch, for
    comparison: `npm run misura:pagina -- --port 4173 --pages <pages>` prints the h1, its top
    edge in px, whether it is visible, the eyebrow above it (with or without the dash), the first sentence and the controls on the first
    screen (rule A5). The «avviso»
    lines of `verifica:visiva` about space above the h1 and between sections belong here too.
11. Go through the rubric below page by page, first screen at 390×844 and 1280×800 first.

Screenshots of one card: use a viewport shot or `page.screenshot({ clip })` after scrolling
the card into view. An element screenshot repaints fixed elements (the header, the skip link)
over the card and shows a defect that is not there.

Running a script from outside the repository (a scratch folder): Node finds `playwright` only
through a `node_modules` on the script's path. Either make a junction to the repository's,
`cmd //c mklink /J <folder>\node_modules <repository>\node_modules`, or import it by URL,
`import { chromium } from "file:///C:/…/node_modules/playwright/index.mjs"` (an absolute Windows
path must be a `file://` URL). On Git Bash, prefix `MSYS_NO_PATHCONV=1` to commands with
arguments that look like paths, such as `git show origin/<branch>:public/styles.css` or a page
written as `/pensioni`: Git Bash rewrites them into disk paths otherwise.

## La griglia

### A. I primi cinque secondi
1. One focal point: the question and its answer are the most prominent things. Data pages
   answer with a sourced number; Catalogo explains provenance, Vocabolario defines a term
   and the 404 explains the missing page.
2. What the site is and why to trust it (official data, source named) is clear without scrolling.
3. Nothing looks unfinished: no empty band, no placeholder text, no flash of unstyled fonts,
   no layout shift as data arrives (CLS above 0.05 is a finding).
4. One clear next step (a question to tap), not five competing ones.
5. Every page opens with the design system’s PageOpener: the eyebrow (the 22×2 px `primary`
   dash, then «fonte · ambito» in eyebrow-text, 14 px, 700, `muted`), then the h1 that is the
   question in `display`, then the lead with the real number, its answer clause in bold. A page
   without the eyebrow, or with a non-standard one (no dash, another text style, the eyebrow inside
   a card instead of the opener), is a finding. The A2 home uses `.home-opener`, with a visible h1, answer and bars;
   the retired carousel is not an exception to restore. `misura:pagina` prints «h1 visibile» and
   «occhiello sopra l’h1» (present or absent, with or without the dash, the text size and weight).
   Compare h1 top edges within the same opener component («h1 dall’alto della pagina»;
   more than 8 px apart is a finding). Record the home and reference-page anatomy separately.

### B. Gerarchia e tipografia
5. Heading roles from the design system (display, title-1 to title-4, one h1); the answer
   figure never smaller than a secondary figure; the 12px 700 label only for what a figure is;
   no sentence under 14px.
6. Text at most 65ch per line; balanced headings (no lone word on the last line); sentence case.
7. Numbers: Italian format, thousands separator, true minus, unit after a non-breaking space,
   tabular figures where numbers line up.

### C. Impaginazione e ritmo
8. One grid per page: aligned left edges, gutters 16px on the phone and 32px on desktop, the
   4px spacing scale.
9. No dead space: no card column or band empty over 20% of the card or 200 px; no tiny boxes
   on desktop; cards of the same kind have the same anatomy and spacing on every page. The data
   cards fail by script (SITO-73); equal-height tiles in a grid (catalogue and question links) come out of `npm run verifica:visiva` as «avviso»: the reviewer judges
   them by eye, and a tile row that looks empty is a finding like any other.
10. Density fits the question: the first screen holds the answer and one chart; detail is one
    tap away.

### D. Grafici
11. Each chart answers the card's question; its title or caption says what is plotted and the unit.
12. Direct labels over legends, at most one legend, no repeated figures (one home per number).
    Allowed: the answer in the page's opening sentence and the same figure as the first card's
    answer; inside a card, the answer and one place in the chart.
13. Faint gridlines, muted axes, ticks of at least 12px, sensible proportions (line charts not
    squashed, bar charts sized to their rows), zero-based where the design system says so, no
    truncated labels.
14. Colour is meaning: selection in ink, Italy in Italy blue, negative values only with sign
    and word; series distinguishable in both themes and for colour-blind readers.
15. Interaction is discoverable but quiet: the tap and drag hint once per card, an obvious
    selected state, tooltips readable on a phone.

### E. Comandi e stati
16. One control vocabulary (pills for what is pressed, field boxes for selects, 44px circles
    for icons); no control before the answer; hover, focus-visible, pressed and disabled states
    all distinct.
17. Tap targets at least 44×44; selects at least 16px on phones (no iOS zoom); labels inside
    field boxes. Measured by `npm run verifica:visiva` under 768 px (step 2).

### F. Accessibilità (WCAG 2.2 AA)
18. Contrast at least 4.5:1 for text and 3:1 for large text and UI parts, in both themes; a
    visible focus ring on every control.
19. Landmarks, one h1, no skipped heading level; every chart has a text alternative or a table;
    live regions only where results change.
20. Keyboard: every interaction reachable, Esc closes overlays, focus returns where it came from.

### G. Movimento e percezione della velocità
21. Ordinary UI transitions use the existing motion tokens (150 to 320ms, ease-out).
    ECharts data animation stays off. The approved A2 HTML bars reveal their final geometry
    with `clip-path` over 600ms, staggered 60ms; no scale deformation or changing numerical
    values. This is the explicit exception, not a second general motion standard.
    `prefers-reduced-motion` shows the final state immediately.
22. Skeletons where data loads; no jump when charts mount; images and fonts sized (no CLS).

### H. Testo come design
23. Plain Italian, answer first, jargon glossed on first use, no em dash, no marketing verbs,
    "qui sopra" and "qui sotto" true in the phone's single column, English mirrors Italian.

## Passa se

No blocker and no major left open; every minor is listed. `npm run misura:cls`: at most 0.05
in all five conditions and at every data delay tried; the filmstrip frames show no empty card or
footer mid-screen; a mistyped address lands on the branded 404 in both languages; Back returns
to the linked state; `npm run verifica:visiva` with no new finding (cards,
tap targets, fields; see `verifying-visuals`); every deep link opens on its card with the choice
applied; hovering never changes the URL; chart and table agree; h1 top edges within 8 px for the same opener component, with declared anatomy differences.

## Nel corpo della PR

Under «Verifica», one line per finding: `pagina · larghezza · tema · regola (A3, D12…) ·
gravità · che cosa vede chi arriva · correzione · PR che la possiede`, with the screenshot path.
Then, per page, the verdict («si pubblica», «si pubblica dopo le correzioni», «non è pronta»)
and the three changes that would most raise the first impression.
