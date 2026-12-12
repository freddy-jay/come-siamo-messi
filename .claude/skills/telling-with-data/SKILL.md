---
name: telling-with-data
description: Use when adding or changing a page, a question card, a chart or reader-facing copy of "Come siamo messi?" (anything under public/*.html, src/site/ or public/styles.css that a reader sees), before writing the markup. How much text a page may carry, which chart form fits which data, and how a page leads the reader from one question to the next.
---

# Telling with data (show first, say once, guide by scroll)

Owner's rule, 12 December 2026: there was too much text, the data should speak for itself, the
page should guide the reader, and bars are not the only chart. `AGENTS.md`, principle 11, is
the short form; this is the working detail. Data honesty (principles 2 and 3) always wins: a
caveat the reader needs to avoid a wrong conclusion stays visible, in few words.

## 1. Text budget

Count words in visible paragraphs with every `details` closed (headings, labels, figures and
tables do not count).

| Where | Budget |
|---|---|
| First screen at 390×844 | the `h1`, one answer sentence of at most 30 words, and the start of a drawing |
| A question card | one figure, one sentence of at most 25 words, the chart, at most one caveat of at most 20 words |
| A whole data page | about 150 words of prose; above 200 the PR body says why |

- Say a figure once in words. The chart and its direct label are its second home; a third
  appearance is a repeat (`checking-readability`, «cifra ripetuta»).
- Source, method, definitions, counting rules, rounding and coverage go under «Dettagli, metodo
  e fonte». The source name stays visible next to the chart, as a name, not as a paragraph.
- Never describe the chart in a sentence («le barre partono da zero, con la stessa scala»): a
  visible axis, a unit and direct labels say it. If the chart needs a paragraph to be read, the
  form is wrong.
- A caveat is visible only when without it the reader would conclude something false
  («previsioni, non pagamenti», «dato provvisorio», «euro dell'anno, non rivalutati»). Write it
  on the chart or right under the figure, not in a callout of several sentences.
- The chart title is the finding or the question, never a description of the axes.

## 2. The form follows the relationship

Pick the form from what the data says, not from what the last page used. A bar is right for
ranked magnitudes and for differences around zero; it is wrong for most of the rest.

| The data says | Form | Not |
|---|---|---|
| Parts of an official total | treemap, or one 100% strip with direct labels; rows only as the detail | offset slivers a few pixels wide |
| 100 units out of 100 | unit chart: 100 squares that regroup | five bars |
| Two shares of the same groups (people vs. money) | two facing 100% strips, or a slope chart | a pair of bars per group |
| One value per territory | tile-grid map, with the ranked rows as the detail | rows only |
| One country among many | dot strip: every country a dot on one axis, Italy and the reference labelled | the top eight as bars |
| Change over periods (governments, legislatures) | one line with shaded periods | one small card per period |
| Before and after | slope chart, or two marked points on the line | two figures and an arrow |
| A flow that loses pieces | waterfall, one step at a time | a stacked bar |
| A distribution | intervals, quantile marks, the reader's own mark on the same axis | a mean alone |
| Level over time | line, annotated on the chart | bars per year |
| Ranked magnitudes, differences around zero | bars | |

Rules that go with the table:

- No more than two bar charts in a row on a page. If the third is also a bar, one of the three
  has a better form.
- A new form must be readable at 390 px without a legend: direct labels, at most five
  categories named, the rest grouped as «altro» with its figure.
- HTML and CSS first (strips, unit charts, tile maps, dot strips are a few elements on one
  scale, like `.answer-bars`); ECharts for lines, treemaps and anything with many marks. All
  chart looks still come from `src/site/chart-theme.ts` and `siteTheme()`.
- Every form keeps the full table behind «Dettagli» and a text alternative for screen readers.
- Colour keeps one meaning (`CLAUDE.md`, «One colour, one meaning»): the answer in `--primary`,
  the comparison in ink or stripes, never a new tint per category.
- Honest scales: areas and lengths proportional to the values, a line whose axis does not start
  at zero says so on the chart, and a comparison in euros across more than five years leads
  with the revalued or relative figure and gives the nominal one second.

## 3. Guide the reader

- The opening answers. The reader who stops after one screen leaves with the answer and a
  picture of it.
- Each question picks up the figure the previous one ended on, and where the questions look at
  the same numbers the drawing stays and changes (highlight, regroup, add the reference,
  switch to the history) instead of being redrawn in a new card. Where they look at different
  numbers, stack the charts.
- Scrolling is the only interaction a page may rely on. No tap-to-continue, no carousel, no
  scroll hijacking. Controls are optional extras and come after the fact.
- One optional «prova a indovinare» or «e tu?» per page at most, never a gate: the answer is in
  the HTML either way, nothing is sent or stored.
- A page ends once: one next question, then the related ones.
- Motion follows `animating-the-site`.

## Check before calling it done

1. Words of prose per page and on the first screen at 390 px, on `main` and on the branch.
2. The form of each chart against the table; no three bars in a row.
3. The blind reading: a fresh small model (Haiku) gets only the page text and the 390 px
   screenshots and must state the page's answer and what each chart shows. One wrong chart
   means the chart or its title changes, not that a paragraph is added.
4. `checking-readability`, `verifying-visuals` and `checking-data-honesty` as usual.
