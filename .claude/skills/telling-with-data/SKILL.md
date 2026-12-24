---
name: telling-with-data
description: Use when adding or changing a page, a question card, a chart or reader-facing copy of "Come siamo messi?" (anything under public/*.html, src/site/ or public/styles.css that a reader sees), before writing the markup. How much text a page may carry, which chart form fits which data, how the form is checked with blind readers, and how a page leads the reader from one question to the next.
---

# Telling with data (show first, say once, guide by scroll)

Owner's rule, 12 December 2026, for all work on the site and not for one task: too much text,
the data should speak for itself, the page should guide the reader, and bars are not the only
chart. On 14 December 2026 every data page and the home were rebuilt on it («Il dato parla da
sé», PR 90). `CLAUDE.md`, principle 11, is the short form; this is the working detail. Data
honesty (principles 2 and 3) always wins: a caveat the reader needs to avoid a wrong
conclusion stays visible, in few words.

## 1. Text budget

Count words in visible paragraphs with every `details` closed (headings, labels, figures and
tables do not count).

| Where | Budget |
|---|---|
| First screen at 390×844 | the `h1`, one answer sentence, one line under it, and the start of a drawing |
| A question card | «Domanda n di N», the question, one figure, one sentence, one drawing |
| A whole data page | about 150 words of prose; above 200 the PR body says why |

- **No callout and no caption under a drawing.** What the reader needs to read it (the unit,
  the scale, the names, the distance in words such as «3,28 € in più dell'UE») is in the
  drawing; source, method, definitions, rounding, flags and coverage are in «Dettagli, metodo e
  fonte».
- Say a figure once in words. The drawing's own label is its second home; a third appearance
  is a repeat (`checking-readability`, «cifra ripetuta»).
- Everyday words first: «15,85 euro ogni 100 euro che il paese produce in un anno (il PIL)»,
  not «15,85% del PIL»; «UE», not «UE-27»; «può ancora cambiare», not «provvisorio (p)».
  «% del PIL», «punti», Eurostat codes and official names stay in the details and tables.
- Never describe the drawing in a sentence («le barre partono da zero»). If it needs a
  paragraph to be read, the form is wrong.
- A caveat is visible only when without it the reader would conclude something false
  («previsioni, non pagamenti», «Non è quanto paga ciascuno.», «Non è il reddito.»), as one
  short line under the answer, never as a callout.

## 2. One form per question, chosen for what the data says

All of these are plain HTML written by `scripts/build-leads.ts` from the page's pure model
(`data-lead-width`, `data-lead-height`, `data-lead-class`); ECharts only draws lines.

| The data says | Form | Where it lives |
|---|---|---|
| Italy and the EU, one value each | two bars on one zero scale, the distance as the last piece of Italy's bar and in words under it | `.scale-bars.is-pair`, `src/site/scale-bars.ts` |
| A part of 100 (paid of authorised, revenue of spending) | one bar of 100 on a 0–100 scale, the rest hatched with its figure | `.scale-bars.is-share` |
| The same part for a few groups | one bar each on the same 0–100 scale | `.scale-bars.is-share.is-tight` |
| A value against its own reference (women and men, each against the EU) | bars with the reference as a line and the distance in words | `.ref-bars` |
| A ratio («per ogni euro del 20% più povero») | countable squares, one per euro | `.ratio-blocks` |
| When a gap opened or closed (when did we fall behind) | two lines from one zero, the levels named in the drawing | `.line-pair` |
| Parts of a total, up to six | piles of coins, 100 coins in all, the largest in primary | `.coin-stacks`, `src/site/coin-piles.ts` |
| Parts of a total that are people or households | coin piles over one icon per person or per household | `.coin-stacks.has-who` |
| 100 people in groups | person icons, twenty per row, one icon per person | `.crowd-groups`, `src/site/people-rows.ts` |
| Many parts with long names | a receipt: one line per item, figure per 100, a small bar, «Altri … insieme» that opens | `.receipt` |
| A part of 100 counted once | 100 unit squares | `.unit-blocks`, `src/site/unit-grid.ts` |
| One country or territory among many | ranked bars with names and the EU as a dashed reference | `.rank-bars`, `src/site/rank-bars.ts` |
| Above or below the EU, year by year | columns above and below a zero line, the crossing year marked | `.rank-strip.is-columns.is-signed`, `src/site/gap-columns.ts` |
| A change per government or per function | signed rows on one symmetric scale | `.gap-rows-named` |
| Level over time | one line from zero, the EU dashed, the largest step as the one note | `renderEchartsTimeLine` |

Rules that go with the table:

- One drawing per card and one form per question. Never two drawings of the same figures.
- Lengths, heights and coin counts are proportional to the full values; the printed figure of
  a summed part may be 100 minus the other printed figures (`printedShares`), so the figures add
  up for a reader. A gap between the total and the published sum is never spread over the parts:
  the drawing holds fewer than 100 and the details say the difference.
- A missing value is not drawn and is not zero: a sentence in the details says it is missing.
  A series break flagged `b` is not drawn as a dashed line: a sentence in the details names the
  year.
- Colour keeps one meaning (`CLAUDE.md`, «One colour, one meaning»): the answer in
  `--primary`, the rest in ink or grey, the part left over hatched, never a new tint per
  category.
- Every drawing keeps the full table and a CSV behind «Dettagli», and an `aria-label` that says
  what it shows.
- Forms tried and dropped because readers did not understand them: boxes of stacked bands,
  treemaps, two grids of 100 squares side by side, dots on a strip for two values, diverging
  bars, one icon worth ten people, a dashed mark of the average on every bar, columns without
  names for a ranking. Do not bring one back without a new blind reading.

**Make visuals look better.** The first version that works is not the finished one: before
showing a page, card or drawing, look at it on screen and refine its composition, proportions,
spacing, type and the drawing itself (coins, people, receipts, lines). The polish goes into the
one drawing the card has, never into more text, a second drawing, decoration that looks like
data, or motion beyond `animating-the-site`.

## 3. Guide the reader

- The opening answers. The reader who stops after one screen leaves with the answer and its
  drawing.
- Each question picks up the figure the previous one ended on («E dove vanno i 941,6
  miliardi?»).
- Scrolling is the only interaction a page relies on. A field («E la tua famiglia, dove si
  colloca?») is optional, comes last, sends and stores nothing, and never puts the amount in the
  URL (SITO-99).
- A page ends once: «Altre domande», then the related questions from `NAV_LINKS`.
- Motion follows `animating-the-site`: the drawing is whole from its first visible pixel.

## 4. The blind reading

A new or changed drawing is read blind before it ships:

1. Seven readers, run as agents that do **not** receive `CLAUDE.md` or this skill
   (readers who could read them overstated the counts before 14 December 2026).
2. Each gets only the 390 px screenshot of the card (or of the whole page, for the story) and
   is asked what the drawing says, which figure answers the question, and whether they
   understood it at once.
3. A drawing passes when all seven read the fact right and none rates it «did not
   understand». If it fails, change the drawing or its labels: adding a sentence is not a fix.
4. The PR body gives the count per drawing, and names the drawings that were not read blind.

A new page, or one whose sections were added, removed or reordered, is also read section by
section: skill `blind-reading-a-page`.

## 5. Il modello A2

The template of the home and every data page, approved on 28 October 2026: the answer drawn in
the opening; the question thread (`.question-thread`, «Domanda n di N», each question picking up
the previous answer's figure); drawings whole from their first visible pixel; at most one dark
card (`.analysis-card-dark`), only on a break the code computes from the snapshot
(`seriesBreak` in `src/site/series-break.ts`), with figures and no causes («covid», «crisi»,
«perché» are inferences the sources do not publish). Rows that open use
`<details class="bar-row-more">`. The «Il bilancio in 4 domande» strip stays on
`/previsto-e-speso` and `/debito-pubblico`.

## 6. Il dato parla da sé: the rules behind the forms

Principle 11 applied (PR 90, 14 December 2026): one figure, one sentence and one drawing per
card. Where an older doc or comment speaks of `.bar-row` rows, a callout per card or a sentence
under every chart, this section wins. The honesty rules never give way to brevity.

- **One width rule.** A drawing takes the full width of its card on every screen; no drawing
  component has its own `max-width`; where wider would lose sense it changes shape, not width.
  No side-by-side variant. `verifica:visiva` fails on empty slots (SITO-95) and on content
  within 16 px of the details line (SITO-96).
- **Shares and units.** A share is drawn on its own declared base, never on a non-positive
  total. % of GDP is absent from the State account: GDP is not published as a series in the
  snapshots. «Come pubblicato» (nominal) vs «Rivalutato a oggi» (ISTAT-adjusted, via
  `inflationFactor(year)`) is a global toggle, always labelled.
- **Composition and axes.** A genuine disjoint breakdown shows the official total first and its
  components below (`waterfallRows`). Every HTML scale has a visible unit label, baseline and
  ticks; time charts name the time basis. Inventory and exceptions: `docs/chart-inventory.md`.
- **Exports.** `src/site/csv.ts` serialises portal CSVs (BOM, quoting, unrounded numbers, blank
  for missing, distinct from zero). The sync never substitutes cash (CS) for missing
  commitment-basis forecasts (CP); mission consumers refuse partial sums.

## Check before calling it done

1. Words of prose per page and on the first screen at 390 px, on `main` and on the branch.
2. One drawing per card, its form from the table, no callout or caption under it.
3. The blind reading above.
4. `checking-readability`, `verifying-visuals` and `checking-data-honesty` as usual.
