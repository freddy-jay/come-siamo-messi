# Research-led civic curriculum

## Accepted direction

The user requested a transition of this branch to the questions and teaching
priorities in both research reports dated 2026-09-13. The previous change made
the old data courses scrollable and added optional practice. That did not
complete the editorial transition. This plan implements it on the existing PR.
Curriculum decisions and Italian teaching content are authored by Astra 6;
light workers may implement exact data/markup contracts and translate copy.

## Product contract

- Learning navigation starts with economic security, reciprocity and public
  responsibility. Data navigation retains the existing subject register and
  unrestricted charts/tables. These are two real reading paths.
- A question receives a direct answer before controls. Four to six sections
  explain a mechanism, the evidence, conditions and choices. Optional cases
  require application to a different situation, never completion clicks.
- Every section can cite its own official source and dataset. Scenarios show
  publication vintage and policy assumptions next to the figure. No invented
  interpolation, personal forecasts or causal claims from national rankings.
- Pension sustainability and individual adequacy must both be explained.
  Debt begins with annual costs and refinancing, not only its stock.
  Europe includes employment, health access and a health outcome, not only
  expenditure. Purchasing power includes prices and a documented real-pay
  measure. Add a health-access course with immediate access to its data.
- Supporting courses explain budget choices, checking announcements,
  government attribution, tax/pay definitions, wealth and territorial
  responsibility. No claim that distrust means ignorance or school teaches
  nothing. Research determines the questions; official sources support facts.
- Home introduces the priority curriculum and its evidence. It must not keep
  showing the old subject catalogue under a new heading.

## Implementation

1. Verify additional official evidence: pension scenario and adequacy,
   harmonised European employment and health, public interest costs,
   purchasing power and institutional definitions. Store observation metadata
   and source references together. Reuse official-host checked Eurostat parser.
2. Extend course sections with individual source attribution and support
   qualitative mechanisms where a numerical chart would be misleading.
   Retain existing deep links and useful data sections.
3. Author the curriculum questions, sequence, actual teaching content and
   transfer exercises. Replace the old default lessons through the loader.
4. Render the curated curriculum in learning mode; retain the full subject
   register in data mode. Add the health route and direct evidence tables;
   expose added evidence in the relevant existing data views too.
5. Translate all copy, mirror static HTML and publishing contracts, update
   architectural/source documentation and bump the shared asset version.
6. Verify meaningful numerical/source/URL contracts; run npm run check and
   npm run build; inspect browser layouts at 390/820/1280, both themes and
   languages. Check cases, new evidence tables and old direct-data routes.
7. Commit/push the authorised branch, update PR #25 and verify CI/Vercel.

## Acceptance evidence

Completion requires a visible new curriculum and substantive answers to the
research questions, including the missing evidence above. Passing old course
tests or changing titles alone is insufficient. Record exact implemented
coverage, source vintages and verification results in a companion report.

Local implementation and verification are recorded in
[`docs/verification-2026-09-14-research-curriculum.md`](../../verification-2026-09-14-research-curriculum.md).
Publication remains on the authorised branch and PR #25; no merge is included.
