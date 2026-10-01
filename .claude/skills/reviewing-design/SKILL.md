---
name: reviewing-design
description: Use when a PR of "Come siamo messi?" touches a page, its HTML, a module that renders it or public/styles.css, and on every combined preview, before merging (step 5 of preparing-a-merge, right after verifying-visuals). The design review against the design system, AGENTS.md and current web-UI practice; blockers and majors block the merge.
---

# Reviewing design

A first-time visitor gives the site one look. This review asks whether that look holds.
Sources, in order: the README of the «Come siamo messi?» design system on claude.ai (mirrored
in the repo by the colour roles of `public/styles.css` and by `docs/design-system-italia.md`),
the principles of `AGENTS.md`, then current web-UI practice. Every finding cites the rule it
breaks.

Severity: **blocker** (a visitor would leave, misread a number or think the site is broken),
**major** (visibly unpolished or inconsistent, costs trust), **minor** (polish). Blockers and
majors block the merge.

## Steps

1. Serve the deploy build: `npm run build`, then `SITE_ROOT=dist PORT=4173 node server.ts`.
2. Run `verifying-visuals` on every page the PR touches, at 390, 820, 1280 and 1440 px, light
   and dark: its screenshots and its JSON (dead space, repeated figures, failed requests) are
   the material of this review.
3. Measure layout shift on each page at 390 and 1280 px with Playwright, then read
   `window.__cls` after the page settles:
   ```js
   await context.addInitScript(() => {
     new PerformanceObserver(list => {
       for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__cls = (window.__cls ?? 0) + entry.value;
     }).observe({ type: "layout-shift", buffered: true });
   });
   ```
4. Measure every new colour pair: `node scripts/contrast.ts <light|dark> --<name> --<other-name>`.
5. Go through the rubric below page by page, first screen at 390×844 and 1280×800 first.

## La griglia

### A. I primi cinque secondi
1. One focal point: the question and its answer (a real number) are the most prominent things.
2. What the site is and why to trust it (official data, source named) is clear without scrolling.
3. Nothing looks unfinished: no empty band, no placeholder text, no flash of unstyled fonts,
   no layout shift as data arrives (CLS above 0.05 is a finding).
4. One clear next step (a question to tap), not five competing ones.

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
   cards fail by script (SITO-73); equal-height tiles in a grid (catalogue, «Lo sapevi?», home
   carousel, vocabulary) come out of `npm run verifica:visiva` as «avviso»: the reviewer judges
   them by eye, and a tile row that looks empty is a finding like any other.
10. Density fits the question: the first screen holds the answer and one chart; detail is one
    tap away.

### D. Grafici
11. Each chart answers the card's question; its title or caption says what is plotted and the unit.
12. Direct labels over legends, at most one legend, no repeated figures (one home per number).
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
    field boxes.

### F. Accessibilità (WCAG 2.2 AA)
18. Contrast at least 4.5:1 for text and 3:1 for large text and UI parts, in both themes; a
    visible focus ring on every control.
19. Landmarks, one h1, no skipped heading level; every chart has a text alternative or a table;
    live regions only where results change.
20. Keyboard: every interaction reachable, Esc closes overlays, focus returns where it came from.

### G. Movimento e percezione della velocità
21. Motion 150 to 320ms, ease-out, nothing animates data; `prefers-reduced-motion` respected.
22. Skeletons where data loads; no jump when charts mount; images and fonts sized (no CLS).

### H. Testo come design
23. Plain Italian, answer first, jargon glossed on first use, no em dash, no marketing verbs,
    "qui sopra" and "qui sotto" true in the phone's single column, English mirrors Italian.

## Passa se

No blocker and no major left open; every minor is listed. CLS at most 0.05 on every page
measured; `npm run verifica:visiva` with no new finding (see `verifying-visuals`).

## Nel corpo della PR

Under «Verifica», one line per finding: `pagina · larghezza · tema · regola (A3, D12…) ·
gravità · che cosa vede chi arriva · correzione · PR che la possiede`, with the screenshot path.
Then, per page, the verdict («si pubblica», «si pubblica dopo le correzioni», «non è pronta»)
and the three changes that would most raise the first impression.
