# Claude Fable plan review

Reviewer: Claude CLI, `--model fable --effort low` (model reported `claude-fable-5-1`). User explicitly authorized sharing the plan and relevant code with Anthropic. No implementation preceded plan approval.

## Initial review

**CHANGES REQUIRED** (three items, all small).

1. **Use Eurostat's own share unit before deriving one.** `gov_10a_exp` publishes `PC_TOT` (percent of total general-government expenditure). A portal-computed `MIO_EUR / TOTAL` ratio is redundant and violates the source-over-inference rule when the official figure exists. Fetch `PC_TOT`; keep the derived ratio only as a tested fallback if the dimension is absent for a geo/year, and label it as a portal calculation in that case. Disable the `spending` unit for metric `TOTAL` (always 100).

2. **Verify the aggregate code against the live dimension list, do not assume `EA21`.** Eurostat rotates euro-area codes (`EA19`, `EA20`, ...) and older datasets may lag. `validateSnapshot` must fail loudly if `EU27_2020` or the chosen euro-area code is missing from the `geo` dimension, and the label must carry the composition actually served, not a hardcoded "2026". Also note EA aggregates are back-cast at fixed composition; say so in the methodology note.

3. **State on the debt page that this figure is not the domestic debt already shown there.** The BDAP scenes are State (Treasury) debt; `gov_10dd_edpt1` is Maastricht general-government consolidated debt (includes local government and social security, different valuation rules). Without one sentence and a link, two different "debito" numbers on the same page will read as a contradiction.

Everything else is sound: PC_GDP as default, competition ranks with explicit "first = highest", common-year policy with no silent substitution, flags propagated, missing kept as gaps, no inflation switch on ratios, aggregates excluded from ranking, JSON-stat decoding independent of dimension order (make sure size-1 dimensions collapsed by the API are handled in `decodeDataset`).

Minor, non-blocking: add Eurostat's CC BY 4.0 attribution to the footer source list; cap the 27-bar ranking height on 390px with horizontal bars and Italy/peer pinned visible.

Re-review not needed if the three items above are applied as written.

## Resolution and approval

PC_TOT was verified in the live Eurostat unit dimension (Italy health 2024: 13.2). The plan was changed to use the official measure. EA21 and EU27_2020 were verified live and the pipeline checks both. The incorrect Treasury-only premise was challenged with the existing source keys.

**APPROVED.**

Corrections 1 and 2 are applied as requested; correction 3 is withdrawn, the premise about Treasury-only debt was mine and wrong given `scripts/sync-debt.mjs` already uses `gov_10dd_edpt1` `S13.GD`. Stating the same statistical definition, with the BDAP interest card labeled separately, is accurate.

Remaining items are execution notes, not blockers:

- **EA21 label**: the plan says "21 countries from 2026"; confirm against the live geo label at sync time rather than hardcoding the year in copy.
- **Ranking ties**: competition ranks (1,1,3) are fine; the Italy card must say "a pari merito" when tied.
- **Default peer France**: with FR/DE/ES always shown, the peer selector default should be a fourth state or "nessuno", otherwise dedupe makes the control look inert on first load.

## User-requested per-capita addendum

**APPROVED.**

The addendum is sound: official Eurostat numerator and denominator, explicit population conventions (`demo_gind` annual average for flow, `demo_pjan` 1 January following year for year-end stock), flag propagation, hard rejection of missing or non-positive denominators, aggregates divided by their own official population, and honest display copy (population date, nominal euros, "not your personal debt").

One non-blocking implementation note: enforce that numerator and denominator use the identical `geo` code per row (for example `EA21` in both, never `EA20` debt over `EA21` population). Mismatch must reject, not fall back.

Common-year rule with an announced older year is the right handling for `demo_pjan` lag on the latest debt year.
