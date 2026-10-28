# Mockup completo A2

Deliverable: 17 responsive page mockups, Italian and English, light and dark, using the approved home A2 pattern. These are reviewable HTML pages, not production implementation. Original workspace untouched. Current snapshot values only. Root builds shared rendering; workers own their assigned content JSON only.

Content file: `content/<slug>.json`. JSON object fields:

```json
{
  "id": "slug",
  "label": {"it":"Nome", "en":"Name"},
  "group": {"it":"Lo Stato", "en":"The State"},
  "lead": {"it":"Risposta iniziale con dato, unità e periodo.","en":"Opening answer with value, unit and period."},
  "related": ["other-slug"],
  "sections": [{
    "key":"level",
    "question":{"it":"Domanda?","en":"Question?"},
    "answer":{"it":"Una risposta leggibile.","en":"A readable answer."},
    "figure":{"it":"350,4","en":"350.4"},
    "unit":{"it":"miliardi di euro · 2024","en":"billion euros · 2024"},
    "bridge":{"it":"Questo dato fa nascere la domanda seguente.","en":"This fact leads to the next question."},
    "source":"Eurostat",
    "sourceUrl":"https://ec.europa.eu/eurostat/",
    "sourcePath":"public/data/pensions.json#/expenditure/34/total",
    "method":{"it":"Perimetro, limiti e calcoli del portale.","en":"Scope, limitations and portal calculations."},
    "chart":{
      "kind":"bars",
      "title":{"it":"Titolo del grafico","en":"Chart title"},
      "unit":{"it":"miliardi di euro","en":"billion euros"},
      "rows":[{"label":{"it":"Voce","en":"Item"},"value":350.4}]
    }
  }]
}
```

Every reader-facing field except official source names and dataset codes is bilingual. Never substitute zero for null/missing. `figure` may be a string/dictionary rather than number to allow a range or statement. Every section must have an actual fact and a real chart/table/definition: no placeholders or 'data to be checked'. Omit an unsupported analysis and use a supported question instead. All sources trace to current repository snapshots, not old example mockup values. Percentages and derived values say 'Calcolo del portale' in `method`. No causal claims or funding relationship inferred from counts. Mean and median explained.

Chart kinds:

- `bars` or `dots`: rows [{label:T,value:number}], optional `highlight` true; `diverging` for sign-changing comparisons; axis starts at zero for bars. Maximum 8 main rows; full data in `tableRows` if needed.
- `line`: series [{name:T, points:[{x:string,y:number|null}]}]. Keep null gaps; do not join them. At most 3 series, real observed points only, no invented interpolation, projection must be separately labelled. Optional `breaks:["2024"]` for a series methodology break. Points can be annual or quarter labels.
- `stack`: rows as shares of a common total, values sum to 100 within rounding; category/people denominators must match. May use bars instead for unrelated counts.
- `range`: rows [{label:T,low:number,high:number}] for published interval classes. Never estimate a median within a class.
- `flow`: rows [{label:T,value:number}] for successive quantities with same starting denominator; no chart area/width implying amounts from different units.
- `table`: columns:[T], rows:[{"label":T,"cells":[T|string|number]}]. Useful for sources, definitions, governments; no unnecessary chart.
- `definition`: items:[{"term":T,"description":T}] for reference pages.
- `placement`: rows thresholds [{label:T,value:number}], `inputLabel`:T, `inputUnit`:T. Root supplies optional working numeric input returning only the official interval, no fabricated percentile. Include source threshold wording.

Each page has 3–4 sections TOTAL, including opening. Reference pages may use three questions with definitions/tables. Arena chooses the sequence from the verified section keys; opening first. Questions may be reworded by the winner. Root may reject an unsupported question, preserving the reason. Charts have source/method, actual table and downloadable chart data. No dark data card unless a break is computed from data; zero dark cards is valid. The home is the visual and structural reference.

Scope assignments: state pages (home, debito-pubblico, previsto-e-speso, regioni, in-un-grafico); people pages (pensioni, ricchezza, redditi, le-mie-tasse, disuguaglianza); economy/reference pages (crescita, lavoro, pressione-fiscale, europa, viaggio-di-un-euro, catalogo, vocabolario). Read AGENTS and current copy review.
