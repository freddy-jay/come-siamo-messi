# European comparison and mobile home implementation plan

Approved by the user, with CLI reviews through claude --model fable. This document reflects the final requested scope, replacing the initial question-card and direct-peer designs.

## Product

- Two primary filters inline on mobile and desktop: alphabetically sorted metric and measure. Latest available common year for Italy and EU-27 by default; year selector beside the ranking heading. Preserve year when valid; announce changes.
- Metrics: Maastricht debt, ten COFOG government expenditure divisions, total government expenditure, ESSPROS pensions.
- Units: official % GDP, official % total government expenditure where applicable, derived nominal euro per inhabitant. No public expenditure share for debt, total or pensions.
- Descending ranked bars initially show top five, or top four plus Italy. Preserve original EU positions and displayed-precision competition ties. Full ranking toggle reveals all reporting EU states, excludes aggregates, explicitly lists missing countries. Highest does not imply best.
- Italy highlighted; EU-27 aggregate reference explained. No direct-country selector, no euro-area selector. Snapshot retains both official aggregate series for provenance/reuse.
- Historical chart is open initially and starts with the same featured countries, fixed across years. Wrapping country chips identify every line and let users remove any country, including Italy. Users can add/remove all EU states with checkboxes. Custom cohort persists until metric, unit or year changes. Preserve gaps; empty selection allowed. Exact tables and methodology remain available. The result has a compact accent block; ranking and history sit side by side on desktop and in sequence on mobile.
- Source flags retained; provisional p is explained visibly and table cells spell out meanings.
- Mobile home only: smaller existing heading, short invitation, three question links (taxes, Europe, pensions), downward link to accounts. Dynamic detailed intro retained for desktop. Native links, no animation, IT/EN parity.

## Data

Only Eurostat, European Commission: gov_10dd_edpt1 (S13/GD), gov_10a_exp (S13/TE, TOTAL and GF01..GF10), spr_exp_pens (TOTAL/TOTAL pensions), demo_gind (AVG), demo_pjan (NR/TOTAL/T).

Use PC_GDP and PC_TOT directly. For euro per inhabitant divide MIO_EUR * 1,000,000 by same-territory population: same-year annual average for expenditure/pensions, 1 January next year for year-end debt. Missing or nonpositive denominator produces null, never zero. Preserve flags from numerator and denominator. Pensions cover public/private collective schemes, including old-age, disability, survivors and early retirement; they are not solely INPS pensions or pensioner-average payments.

Validate exact official HTTPS API host and every redirect, fixed dimensions/filters, official geography labels and source metadata. Atomic file replacement only after validation. A historical common year across all 29 stored geographies is a deliberate fail-closed update gate. Current snapshot passes it for all metrics/units; recent partial country coverage remains supported in the UI. Never mix years or fabricate methodology-break flags.

## Execution and verification

- [x] Isolated codex/europe-comparison worktree; preserve user assets.
- [x] Sync script, official snapshot, pure model and meaningful tests.
- [x] Shared debt/Europe UI, bilingual pages, links, metadata and sources; Europe in the shared and static navbar.
- [x] User-directed mobile-first iterations and home format.
- [x] CLI Fable plan approvals and review-driven fixes (label/reference collision, keyboard order, unit reset).
- [x] Final CLI Fable code review, npm run check and Playwright desktop/320/390px validation.
Delivery: commit and push the reviewed branch, create the requested PR, and keep the local preview on port 4174 available.
