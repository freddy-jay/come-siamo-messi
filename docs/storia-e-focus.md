# Focus and story: historical review of 28 October 2026

This records a review before the A2 migration of 28–29 October. The measurements, proposals and changes below describe that stage of the site, not current acceptance criteria. The A2 handoff superseded the proposal to put a period change in every first card; the current page sequences are specified in [comportamento-atteso.md](comportamento-atteso.md), under the principles in [AGENTS.md](../AGENTS.md). The navigation decision is recorded there as SITO-29 and SITO-26.

Review of 28 October 2026, after the owner's question «maybe too much clutter? we need to direct
focus, make data clear and tell a story». Sources read for this note, from the live pages:

- WWDC26 Design guide, <https://developer.apple.com/wwdc26/guides/design/>, and every page it links;
  the relevant ones are the sessions *Principles of great design*
  (<https://developer.apple.com/videos/play/wwdc2026/250>), *Craft clear names for features and
  labels* (<https://developer.apple.com/videos/play/wwdc2026/290>), *Communicate your brand identity
  on iOS* (<https://developer.apple.com/videos/play/wwdc2026/251>) and the new HIG page *Design
  principles* (<https://developer.apple.com/design/human-interface-guidelines/design-principles>).
- Nested links followed from those pages: WWDC22 *Design an effective chart*
  (<https://developer.apple.com/videos/play/wwdc2022/110340>), WWDC22 *Design app experiences with
  charts* (<https://developer.apple.com/videos/play/wwdc2022/110342>), WWDC25 *Design foundations
  from idea to interface* (<https://developer.apple.com/videos/play/wwdc2025/359>), WWDC25 *Make a
  big impact with small writing changes* (<https://developer.apple.com/videos/play/wwdc2025/404>),
  WWDC17 *Essential design principles* (<https://developer.apple.com/videos/play/wwdc2017/802>), HIG
  Writing, Charts, Charting data, Color, Accessibility.
- The `dataviz` skill (form, anti-patterns, marks and anatomy).

The full notes, with every page opened and timestamps, were kept outside the repository; the quotes
below carry their source.

## What a reader saw on 28 October (390 px, every «Dettagli» closed)

Measured with Playwright on the deploy build, counting only what is rendered (`checkVisibility`):

| Page | Cards | Answer figures per card | Controls | Height |
| --- | --- | --- | --- | --- |
| /pensioni | 3 | 1, 1, 1 | 10 | 5.4 screens |
| /debito-pubblico | 4 | 1, 1, 1, 0 | 19 | 6.5 |
| /ricchezza | 3 | 1, 0, 1 | 16 | 5.6 |
| /disuguaglianza | 3 | 1, 1, 1 | 4 | 5.3 |
| /europa | 2 | 1, 0 | 5 | 4.7 |
| /regioni | 1 | 1 | 5 | 4.4 |
| /lavoro, /crescita, /pressione-fiscale | 1 | 1 | 3–5 | 3.8–4.0 |
| /le-mie-tasse | 3 | 1, 0, 0 | 13 | 5.0 |
| /previsto-e-speso | 3 | 1, 1, 1 | 9 | 5.7 |
| /in-un-grafico | 3 | — | 8 | 5.4 |
| /viaggio-di-un-euro | 3 | 1, 1, 1 | 5 | 5.3 |
| home | 5 | — | 25 | 4.3 |

`npm run misura:pagina` reports 44–47 controls on /debito-pubblico and /ricchezza: it counts the
controls inside closed details too, so it overstates what a reader faces. The cards themselves are
already lean: one question, one figure, one chart, one caption, the rest behind «Dettagli». That is
the shape Apple's guidance asks for — «only the most important information should become a chart»
(WWDC22 110342, 2:24) and progressive disclosure, «showing only what's necessary upfront» (WWDC25
359, 8:47) — and it stays.

## Where the clutter was

### 1. The page's number is said twice

The answer sentence under the title states the figure, and the first card's big figure repeats it:
/pensioni «350,4 mld €» in both, /debito-pubblico «137,1%» in both, /ricchezza «178.262 €» in both.
The reader meets the same number twice before learning anything new.

- «every element earns its place» (WWDC26 250, 12:27); «Does each word add value?» (WWDC25 404).
- The dataviz skill: a hero figure is «exactly one per view».
- Story: look at the data «from a macro level … mid-level … individual data points» (HIG Charting
  data, <https://developer.apple.com/design/human-interface-guidelines/charting-data>): the
  sentence gives the macro number, the first card should move the story on (the change, the trend).

**Proposal.** Keep the number in the answer sentence (the project's first rule). The first card's
big figure becomes the next step of the story: the change over the period the chart shows (the
charts already compute it: «2023: +22,6 mld € in un anno» on /pensioni, «2020: +20,5 punti in un
anno» on /debito-pubblico), worded as a takeaway title — «Interpretive titles … up
12%, totaling 1,234» (WWDC22 110342, 4:23). Touches the card answers in `src/site/leads.ts` and the
page modules, with their e2e checks.

### 2. Navigation piles up after the last card

After the last card of /debito-pubblico a phone reader meets, in order: «Altre domande sul debito»,
«Com'è cambiato nel tempo?», «Il bilancio in 4 domande» (a stepper), «E sanità, scuola, difesa?»,
«Continua: …», «Altre domande · Lo Stato» (five cards), then the footer, which lists all 17 pages
again (about 1.5 screens). Six ways onward, three of them lists of pages.

- Wayfinding asks every screen to answer «where can I go?» (WWDC17 802, 9:25), once.
- «Too much visibility is distracting» (WWDC17 802); «the most important item on the screen is
  always the most obvious one» (WWDC26 250, 12:21): here no next step is the obvious one.

**Proposal.** One «Dove andare adesso» block after the cards: the guided next step first (the
«Continua» link of the four-question path), then at most three related questions. The footer keeps
its page list for crawlers but folds it on phones under one «Tutte le pagine» disclosure; the
header menu already lists every page. Touches `src/site/app/nav.ts`, `src/site/budget-path.ts`, the
static footer copies and their tests (`test/static-nav.test.ts`, SITO checks).

### Applied on 28 October 2026 (approved by the owner)

**1. The first card moves the story on.** On the four pages whose first card repeated the level of
the answer sentence, the card's big figure is now the change from the chart's first year to the
chosen year, labelled «calcolo del portale»; the level of the chosen year stays among the card's
figures, on the chart's picked point and in the sentence:

| Page | Before | After |
| --- | --- | --- |
| /pensioni | «2024, spesa pensionistica totale · 350,4 mld €» | «Dal 1990 al 2024, spesa pensionistica · +260,2 mld €» |
| /debito-pubblico | «2025, debito in % del PIL · 137,1%» | «Dal 1995 al 2025, debito in % del PIL · +18,0 punti» |
| /ricchezza | «1° trimestre 2026, patrimonio della famiglia a metà classifica · 178.262 €» | «Dal 2010 al 1° trimestre 2026 … · −21.842 €» |
| /disuguaglianza | «2025, indice di Gini del reddito in Italia · 31,0» | «Dal 2014 al 2025 … · −1,4 punti» |

Choosing the first year makes the change zero, and the figure goes back to that year's level. The
other eight pages already lead their first card with a change or a comparison (+1,1 mln, +0,6
punti, «9 su 21», «45 su 100»…) and were left as they are.

**2. One «Dove andare adesso» block.** After the last card: the next step of the guided path (the
«Il bilancio in 4 domande» strip and the next-chapter link, moved inside the block), then «Altre
domande · <gruppo>» with at most three pages of the same group that the path does not already name
(`renderRelatedQuestions`, `src/site/app/nav.ts`). The footer folds its list of every page under
«Tutte le pagine» on phones (open from 768 px). /debito-pubblico went from 6.5 to 5.2 phone screens.

### 3. Done in the first pass

- /viaggio-di-un-euro opened with a bare «45.»: now «45 su 100 finiscono nel carrello.», a sentence
  that is «informative if read in isolation» (WWDC22 110342, 4:01) and puts «the most important
  information first» (HIG Writing).
- Every chart already carries a takeaway: the caption sentence, the one note on the largest step
  (`src/site/chart-notes.ts`), selective direct labels (first value, chosen year, line-end names),
  three or four recessive gridlines. That matches «Label selectively — never a number on every
  point» (dataviz skill) and «you want the data itself to be most prominent» (HIG Charts).

## Kept on purpose in that review

- The «calcolo del portale» labels in the captions stay where the figure is shown: separating
  source from inference is the project's second rule, and «Sometimes, simple means adding context
  and information» (WWDC26 250, 13:06).
- Tappable bars, year chips and «Confronta due anni» stay inside or beside their chart: «Let people
  interact with the data when it makes sense, but don't require interaction to reveal critical
  information» (HIG Charts).
