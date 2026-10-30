# Clear compositions, axes and spacing

The owner approved a site-wide rule on 30 October 2026: when disjoint parts sum to a total, show the total first at full width and the component rows below, positioned on the same scale as in Viaggio di un euro question 1. This supersedes the earlier single stacked-bar pension preview. Apply the rule to every relevant chart, not only the screenshots. Add readable named axes, units, baseline and ticks where needed. Correct excessive desktop whitespace while preserving short reading lines and mobile single-column layouts.

Composition rows are positive quantities, not necessarily deductions. Their offsets partition the total; captions must not imply temporal order or causation. Sequential deductions retain the existing waterfall semantics. Comparisons, overlapping groups, rates and incomplete/suppressed partitions must not be forced to add up. Use published totals of the same period, population and publication; explicitly disclose derived complements, missing categories and rounding.

Complete the pension import using official Eurostat category codes and preserve each observation's flags. Do not turn an unpublished category into zero even when published categories reconcile to the total.

Approaches considered in the conversation: independent bars are useful for comparisons but obscure parts of a whole; a single stacked bar was previewed; the owner chose total-first component rows with visible positions. Reuse static HTML and the existing waterfall width helpers, keeping data-driven server-generated and hydrated output identical. Axis labels must describe the measured quantity and unit, not merely repeat an already clear chart heading or add unexplained abbreviations.

All shipped pages, both languages and themes, are in scope. No new framework, dependency or data provider. Preserve source links, details, keyboard controls and exports. Record an inventory including charts retained with reasons. Verify 390/820/1280/1440 IT and at least 390/820/1280 EN, both themes; use focused meaningful regressions followed by the full local check and e2e before one batch push to PR 70. Existing push authorization remains; no merge authorization.

The owner clarified the global presentation rule: never show technical identifiers, source-quality abbreviations or “n.d.” in main charts. Keep readable names and available values; preserve official codes/flags and missingness evidence in details. Missing states outside charts use full words.
