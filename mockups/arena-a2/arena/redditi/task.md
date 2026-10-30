Choose the actual question sequence for the FULL UPDATED MOCKUP of page redditi (Redditi).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"redditi","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "fasce",
    "answer": {
      "it": "Quasi la metà dei 42,8 milioni di contribuenti dichiara fino a 20.000 euro. Qui ogni contribuente appartiene a una sola fascia: le barre non si sovrappongono.",
      "en": "Almost half of the 42.8 million taxpayers report up to €20,000. Here each taxpayer belongs to one band, so the bars do not overlap."
    },
    "figure": {
      "it": "47,1 su 100",
      "en": "47.1 in 100"
    },
    "unit": {
      "it": "contribuenti · anno d’imposta 2024",
      "en": "taxpayers · 2024 tax year"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Cinque fasce di reddito, senza sovrapposizioni",
      "en": "Five income bands, without overlap"
    },
    "source": "MEF · Dipartimento delle Finanze",
    "method": {
      "it": "Calcolo del portale: le classi ufficiali MEF sono aggregate in cinque fasce disgiunte. Le celle soppresse non sono zeri: il modello calcola un intervallo usando i totali per età. Gli estremi di ogni quota coincidono al decimale mostrato. Per la prima fascia i conteggi possibili sono da 20.188.865 a 20.189.693. Il reddito include la cedolare secca, ma esclude il quadro LM dei regimi forfetario e di vantaggio.",
      "en": "Portal calculation: official MEF classes are combined into five disjoint bands. Suppressed cells are not zeros: the model calculates bounds using age-group totals. Both endpoints of each share round to the same displayed decimal. For the first band, the possible count is 20,188,865 to 20,189,693. Income includes the flat tax on rents but excludes the LM form for flat-rate and advantageous regimes."
    }
  },
  {
    "key": "soglie",
    "answer": {
      "it": "Circa 7,7 contribuenti su 100 dichiarano più di 50.000 euro. Oltre 100.000 euro la quota scende a circa 1,8 su 100.",
      "en": "About 7.7 in every 100 taxpayers report more than €50,000. Above €100,000, the share falls to about 1.8 in 100."
    },
    "figure": {
      "it": "7,7 su 100",
      "en": "7.7 in 100"
    },
    "unit": {
      "it": "oltre 35.000 € · dichiarazioni 2025",
      "en": "over €35,000 · 2025 returns"
    },
    "chartKind": "dots",
    "chartTitle": {
      "it": "Contribuenti oltre ciascuna soglia",
      "en": "Taxpayers above each threshold"
    },
    "source": "MEF · Dipartimento delle Finanze",
    "method": {
      "it": "Calcolo del portale con nationalBounds di income-model: quote oltre soglie che coincidono con confini delle classi MEF. Le tre quote si sovrappongono e non vanno sommate. Gli estremi dovuti alle celle soppresse danno lo stesso decimale mostrato.",
      "en": "Portal calculation using nationalBounds from the income model: shares above thresholds that match MEF class boundaries. The three shares overlap and must not be added. Bounds caused by suppressed cells round to the same displayed decimal."
    }
  },
  {
    "key": "eta",
    "answer": {
      "it": "La fascia mediana pubblicata varia con l’età: 0–1.000 euro per 0–14 anni, 10.000–12.000 per 15–24, 15.000–20.000 per 25–44 e 20.000–26.000 per 45–64 e oltre 64 anni.",
      "en": "The published median band varies by age: €0–€1,000 for ages 0–14, €10,000–€12,000 for 15–24, €15,000–€20,000 for 25–44, and €20,000–€26,000 for ages 45–64 and over 64."
    },
    "figure": {
      "it": "10–26 mila €",
      "en": "€10–26k"
    },
    "unit": {
      "it": "intervalli MEF · anno d’imposta 2024",
      "en": "MEF intervals · 2024 tax year"
    },
    "chartKind": "range",
    "chartTitle": {
      "it": "Classe ufficiale che contiene il contribuente mediano",
      "en": "Official band containing the median taxpayer"
    },
    "source": "MEF · Dipartimento delle Finanze",
    "method": {
      "it": "La classe mediana si individua cumulando i conteggi pubblicati fino a metà del totale del gruppo; non è un importo puntuale né una media. Gli intervalli mostrano i confini della classe MEF. Le celle soppresse restano mancanti.",
      "en": "The median band is identified by accumulating published counts up to half of the group total; it is not a point amount or mean. Intervals show MEF band boundaries. Suppressed cells remain missing."
    }
  },
  {
    "key": "posizione",
    "answer": {
      "it": "Inserisci facoltativamente il reddito complessivo annuo dichiarato. Il confronto restituisce la classe ufficiale MEF che lo contiene, senza stimare una posizione all’interno della fascia.",
      "en": "Optionally enter your declared annual total income. The comparison returns the official MEF class containing it, without estimating a position inside the band."
    },
    "figure": {
      "it": "La tua fascia",
      "en": "Your income band"
    },
    "unit": {
      "it": "reddito annuo · dichiarazioni 2025",
      "en": "annual income · 2025 returns"
    },
    "chartKind": "placement",
    "chartTitle": {
      "it": "Classe ufficiale per reddito complessivo",
      "en": "Official total-income band"
    },
    "source": "MEF · Dipartimento delle Finanze",
    "method": {
      "it": "Collocamento facoltativo basato sui limiti delle classi ufficiali MEF. Restituisce soltanto la fascia, senza stimare un percentile. Le fasce hanno ampiezze diverse e i redditi del quadro LM sono esclusi.",
      "en": "Optional placement based on official MEF band boundaries. It returns only the band, without estimating a percentile. Band widths differ and LM-form income is excluded."
    }
  }
]
