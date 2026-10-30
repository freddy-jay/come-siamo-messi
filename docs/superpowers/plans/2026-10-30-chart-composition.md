# Chart Composition Implementation Plan

> **For agentic workers:** Use executing-plans for coordinated integration and dispatching-parallel-agents for independent data research and chart-family work. Track evidence here. No redundant design approval: the owner supplied the selected chart and explicitly approved site-wide implementation.

**Goal:** Make total/part relationships, scales and desktop layout immediately understandable across the site.

**Architecture:** Keep pure page models and static generated leads. Reuse `waterfallRows` for composition geometry and extend shared axis presentation; preserve dynamic updates and no-JS content. Keep layout adjustments scoped to shared card roles with explicit page-specific exceptions.

**Tech Stack:** Node 24, strict TypeScript, static HTML/CSS, vendored ECharts, Playwright.

**Spec:** `docs/superpowers/specs/2026-10-30-chart-composition-design.md`, owner's screenshot and approval in this chat.

## Global constraints

- IT source in tagged templates with EN parity; official names and flags retained.
- Missing is not zero; no false partitions or summed overlapping groups.
- Total and components share population, year, publication and units.
- Static and hydrated geometry match; labels and axes update after filters/theme changes.
- Existing worktree and PR branch; batch push after local checks, no CI e2e trigger or merge.

## Review focus

- Tiny/zero/missing parts and rounding: endpoints meet without hiding discrepancies.
- Suppressed income counts and rounded wealth shares: preserve bounds/derived labels.
- Negative balances and percentage comparisons: do not reinterpret as composition.
- Dynamic selection changes scale/labels together; no stale ticks after region/year/theme changes.
- Long bilingual labels at 390px and wide cards: no clipping, overlap or unnecessary empty desktop columns.

### Task 1: Inventory and official pension data

- [x] Inventory every chart, classify composition/comparison/time series/interval and name required changes or retention reasons.
- [x] Verify all pension categories against official Eurostat metadata and observations, including missing data and flags.
- [x] Extend `scripts/sync-pensions.ts`, `src/site/types.ts`, snapshot and focused pension tests. Test incomplete/missing observations and reconciliation before implementation, then run sync and focused tests.

### Task 2: Total-first composition rows

- [x] Update eligible page models/HTML using `waterfallRows(total, parts, total)` geometry; retain positive component values and explicit derived remainders.
- [x] Cover home, pensions, debt, labour, wealth, inequality, tax and journey candidates according to inventory; inspect income/legacy exceptions individually.
- [x] Add focused model checks for total span, adjacent component endpoints, true denominator, missing-value behavior and static/hydrated parity. Update affected browser assertions to the approved representation without weakening numeric checks.

### Task 3: Axes and spacing

- [x] Replace floating HTML scale endpoints with a shared baseline, ticks, quantity label and units; keep signed scales centered and categorical labels intact.
- [x] Review ECharts axes and add missing quantity/time names where useful without duplicate units or clipping.
- [x] Tighten stacked margins and introduce balanced desktop grouping where text/input currently leave broad unused space. Preserve readable line lengths and one-column mobile order.
- [x] Verify focused dynamic-axis, keyboard, geometry and bilingual cases.

### Task 4: Integration and publication

- [x] Merge translations, update generated leads/preloads, cache version, behavior rules and technical/source docs.
- [x] Run `npm run check`, full local e2e and visual matrix on deploy build; read screenshots including expanded details. Record counts, timings and limitations.
- [x] Independent final review, address concrete findings, then one verified commit/push to PR 70 and update preview/report. Retain CI billing and authenticated preview limitations if still present.

## Execution ledger

- Start: clean `3093f16c`; prior check 545/545, browser 1385/1385. Research and inventory run independently before implementation.
- Ruling: the owner's explicit instruction and supplied visual are the approved design; do not re-request approval for implementation choices already settled by that instruction.

- Implemented the chart-family changes in the inventory and retained comparisons/time series where addition would mislead. All seven pension expenditure categories are now imported; published categories reconcile exactly, missing remains null.
- Added visible axes and units, corrected signed/legacy geometry, and tightened card layouts. Desktop wealth threshold layout had a specificity regression found by e2e and fixed, then rechecked at both desktop widths in IT/EN and both themes.
- Global main-chart rule added to AGENTS.md and data-honesty skill: no technical codes, quality flags or missing-data abbreviations. Original evidence stays in details.
- Independent code/data review and visual reviews completed. Full first browser run identified stale assertions and an inconsistent synthetic snapshot; changed expectations preserve numeric/geometry/interval/flag checks. Layout errors were corrected in the product, not by relaxing thresholds.
- Final check: 567/567; complete e2e 1387/1387 in 15m12s, plus 30/30 focused browser checks after plain-word fallback edits. Final deploy build and missing translations check passed. One batch prepared for PR70; CI and authenticated preview limitations remain explicit in the PR.
