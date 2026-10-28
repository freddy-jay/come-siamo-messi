Choose the actual question sequence for the FULL UPDATED MOCKUP of page ricchezza (Ricchezza).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"ricchezza","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "mediana",
    "answer": {
      "it": "La mediana del patrimonio netto è 178.262 euro nel primo trimestre 2026.",
      "en": "Median net wealth was €178,262 in the first quarter of 2026."
    },
    "figure": {
      "it": "178.262 €",
      "en": "€178,262"
    },
    "unit": {
      "it": "per famiglia · 2026 T1",
      "en": "per household · 2026 Q1"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Patrimonio netto mediano",
      "en": "Median net wealth"
    },
    "source": "Banca d’Italia · Conti distributivi sulla ricchezza delle famiglie italiane (DWA)",
    "method": {
      "it": "Patrimonio netto: attività meno passività. La mediana divide le famiglie in due metà uguali, non è la media. DWA è classificato sperimentale dalla Banca d’Italia. Fonte ufficiale.",
      "en": "Net wealth means assets minus liabilities. The median splits households into two equal halves; it is not the mean. The Bank of Italy classifies DWA as experimental. Official source."
    }
  },
  {
    "key": "storia",
    "answer": {
      "it": "La mediana passa da 200.104 euro nel 2010 T4 a 178.262 euro nel 2026 T1, con i valori annuali intermedi osservati.",
      "en": "The median moves from €200,104 in 2010 Q4 to €178,262 in 2026 Q1, with all observed annual values in between."
    },
    "figure": {
      "it": "178.262 € · 2026 T1",
      "en": "€178,262 · 2026 Q1"
    },
    "unit": {
      "it": "ultimo trimestre pubblicato per anno",
      "en": "latest published quarter in each year"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Patrimonio netto mediano per famiglia",
      "en": "Median net wealth per household"
    },
    "source": "Banca d’Italia · Conti distributivi sulla ricchezza delle famiglie italiane (DWA)",
    "method": {
      "it": "Valori nominali, senza rivalutazione. Per ogni anno si usa l’ultimo trimestre disponibile: il 2026 si ferma al primo trimestre. La serie non isola l’effetto di prezzi, debiti o composizione delle famiglie. Fonte ufficiale; DWA sperimentale.",
      "en": "Nominal values, not inflation-adjusted. Each year uses its latest available quarter; 2026 ends at the first quarter. The series does not isolate effects from prices, debt or household composition. Official source; DWA is experimental."
    }
  },
  {
    "key": "concentrazione",
    "answer": {
      "it": "Nel 2026 T1, il 10% più ricco detiene il 60,4% del patrimonio netto; la metà meno ricca il 7,3%.",
      "en": "In 2026 Q1, the richest 10% held 60.4% of net wealth; the less wealthy half held 7.3%."
    },
    "figure": {
      "it": "60,4%",
      "en": "60.4%"
    },
    "unit": {
      "it": "quota del patrimonio netto · 2026 T1",
      "en": "share of net wealth · 2026 Q1"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Quote di patrimonio netto",
      "en": "Shares of net wealth"
    },
    "source": "Banca d’Italia · Conti distributivi sulla ricchezza delle famiglie italiane (DWA)",
    "method": {
      "it": "Quote pubblicate sul patrimonio netto. Per il 40% centrale, sottraendo 60,4 e 7,3 da 100 si ottengono 32,3 punti: calcolo del portale, non voce pubblicata. Fonte ufficiale; DWA sperimentale.",
      "en": "Published shares of net wealth. Subtracting 60.4 and 7.3 from 100 gives 32.3 points for the middle 40%: a portal calculation, not a published category. Official source; DWA is experimental."
    }
  },
  {
    "key": "soglie",
    "answer": {
      "it": "Nel primo trimestre 2026, la soglia p90 è 766.481 euro: oltre questa soglia si entra nel decimo più ricco.",
      "en": "In the first quarter of 2026, the p90 threshold is €766,481; above it is the richest tenth."
    },
    "figure": {
      "it": "766.481 € · 2026 T1",
      "en": "€766,481 · 2026 Q1"
    },
    "unit": {
      "it": "soglia p90 · 2026 T1",
      "en": "p90 threshold · 2026 Q1"
    },
    "chartKind": "placement",
    "chartTitle": {
      "it": "Soglie pubblicate del patrimonio netto familiare",
      "en": "Published household net wealth thresholds"
    },
    "source": "Banca d’Italia · Conti distributivi sulla ricchezza delle famiglie italiane (DWA)",
    "method": {
      "it": "Soglie percentile pubblicate dalla Banca d’Italia per il patrimonio netto familiare. L’input restituisce l’intervallo ufficiale tra le soglie, senza inventare un percentile interpolato. Fonte ufficiale; DWA classificato sperimentale.",
      "en": "Percentile thresholds published by the Bank of Italy for household net wealth. The input returns the official interval between thresholds without inventing an interpolated percentile. Official source; DWA is classified as experimental."
    }
  }
]
