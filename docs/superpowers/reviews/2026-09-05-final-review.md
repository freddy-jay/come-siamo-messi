# Final Claude Fable review

Reviewer: Claude CLI with --model fable --effort low, read-only plan permission mode. The user explicitly authorized sharing relevant code and requested plan and final reviews.

## Final UX and pensions plan

APPROVED. Reviewer required MIO_EUR as the per-capita numerator and a visible ESSPROS scope explanation plus documentation in README/catalogue. Implemented with same-year average population, public/private collective scope, and no public-spending-share option. An earlier suggestion to invent a 2008 break flag or mix years was rejected: actual Eurostat flags are preserved and the live snapshot has a common 2023 across all 29 stored geographies for both pension measures.

## Mobile home plan

Approved, no blockers. Existing h1 and #hero-intro retained; mobile invitation is a sibling, desktop dynamic text is unchanged. Static IT/EN markup parity and local links; assets cache-busted. Playwright verifies first-viewport actions at 320/390px and desktop hiding.

## Final code review outcome

APPROVED. No blockers.

Verified in code and screenshots:
- Top five or top four plus Italy preserves real rank and displayed-precision ties. Aggregates excluded.
- No peer/aggregate selectors. Metric/unit primary, optional year; history cohort resets on controls and persists on checkbox changes with focus restored.
- Unit and year changes announced through status text.
- Opaque value-label backgrounds and lower reference-line z order prevent collisions, confirmed on mobile screenshot.
- Pensions use MIO_EUR / average population; debt uses next January population; invalid denominators produce null and source flags are merged.
- Official HTTPS host/redirect validation, dimensions/filters, atomic snapshot rename and unmodified source flags.
- Translation keys covered; home mobile visibility and IT/EN parity correct, desktop intro unchanged.

## Validation

npm run check: 90 tests passed. Optional Playwright checks passed in IT/EN for all metrics and units, 320/390px and desktop, compact/full ranking, adding/removing history countries including empty selection, common-year changes, missing coverage, failed-fetch isolation and mobile-home actions. Screenshots inspected for Italian mobile home, English 320px home and pension/per-capita charts. git diff --check passed.

## User-requested UX/UI review and final refinements

Fable evaluated actual mobile and desktop screenshots separately from code correctness. Findings: repeated small-text explanations, weak result hierarchy, overly wide desktop controls, paginated historical legend, overloaded blue semantics, poorly located year control and redundant full-coverage text. Implemented a compact accented result, capped inline filters, year next to ranking, cleaner bar axes, explained benchmark swatch, explicit top-four-plus-Italy note, open history with wrapping removable country chips and a two-column desktop chart layout. Italy remains removable in history, following the user rather than the reviewer’s proposed lock. Mobile title stays compact to preserve immediate access to filters.

Inline-filter amendment: Fable reported no blockers. Both selects share a row and baseline at 320/390px, have 46px minimum height and 16px input text. Europe was added to the shared and static IT/EN navbar, with current-page state verified in the browser.

Final UX follow-up: **APPROVED**, no blockers. Fable verified cohort seeding/reset, matching stable chip/series colors, benchmark value and exclusion from ranking, focus restoration and persistent picker disclosure. Non-blocking limits: very long country names can truncate in chart axes (full names in tooltip/table), and colors repeat beyond seven non-Italy history countries. The site currently has one light palette.

## Mobile accounts / Sankey follow-up

The user explicitly asked Fable to evaluate the mobile Sankey. Fable recommended a two-group ledger (expected revenue and authorised spending), a separate finance gap, full-flow toggle and no duplicate mobile KPI cards. Implemented using native full-row buttons with ECharts bars on a shared scale; existing arrays, year, inflation, drilldown and deep links are reused. Desktop flow remains the default. The misleading pre-existing hero reference to automatically financing the gap with new debt was corrected.

Final Fable review: APPROVED with one requested fix, applied: real-mode year-over-year changes now retain the existing inflation-adjustment suffix. Reviewer verified chart disposal/resize, drilldown/focus, sources, IT/EN parity and the accessible metric-specific explanations for disabled Europe spending share. A collapsed inflation panel also retained 44px padding on mobile; closed state now occupies zero height. Browser checks cover IT/EN, 320/390/820/1280, year, inflation, details, flow toggle, and deep-link rendering.

## Discoverability of mobile ledger rows

User questioned whether readers would discover tappable rows. Consulted Nielsen Norman Group, https://www.nngroup.com/articles/clickable-elements/ and https://www.nngroup.com/articles/button-states-communicate-interaction/, plus GOV.UK https://design-system.service.gov.uk/components/button/. These sources recommend visible interaction signifiers and action-describing button labels; they did not evaluate this app.

Fable approved the plan: retain one native button per row, add visible border/background and action text (Vedi dettaglio; Come si calcola for balance), mobile-only. Implemented IT/EN text in the accessible name, aria-controls, pressed/focus states, full-row touch target. Existing browser checks passed, including a direct tap on the ECharts bar area. No claim of user-study validation is made.

Final Fable review: Approved, no blocker; verified markup/accessibility, touch delegation, visual signifiers and screenshot.

## English translation audit

Checked PR-added English copy against Italian, all 952 translation entries for duplicate/missing/empty keys and placeholder parity, plus static page metadata, error copy and links. Fable independently identified the wrong Europe toast, stale euro-area metadata, debt intro drift, pension home question drift and awkward ranking/scope wording. Corrected these, consistent per-person terminology, calculation grammar and several natural-English phrases. Metadata uses EU-27 reference rather than the reviewer’s proposed unqualified average, to avoid suggesting an arithmetic country mean. Kept Common year rather than promising coverage for all countries: recent missing-country data can be excluded from a given ranking. Translation asset cache version advanced so refreshed English pages load the corrected dictionary.

## Deployment packaging review
Fable approved the final static packaging change with no blockers after a multi-dot filename validation issue was fixed. npm run check passes 93 tests, including a real-manifest build and full content comparison. Both IT/EN browser suites passed against generated dist/ on port 4175. Upload exclusion patterns preserve all build inputs and exclude extra files; development/private URL probes return 404. Output: 40 assets, 17,410,121 to 14,101,580 bytes (19.0% reduction before transport compression). Git-backed Vercel deployments may still clone the repository; only dist/ is served, and CLI uploads are explicitly allowlisted.
