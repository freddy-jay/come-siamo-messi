Choose the actual question sequence for the FULL UPDATED MOCKUP of page debito-pubblico (Debito pubblico).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"debito-pubblico","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "stock",
    "answer": {
      "it": "A fine 2025, il debito era 3095,9 miliardi di euro, il 137,1% del PIL. Il PIL è il valore dei beni e servizi prodotti in un anno.",
      "en": "At the end of 2025, debt was €3,095.9 billion, or 137.1% of GDP. GDP is the value of goods and services produced in a year."
    },
    "figure": {
      "it": "3095,9",
      "en": "3,095.9"
    },
    "unit": {
      "it": "miliardi di euro · fine 2025",
      "en": "€ billion · end 2025"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Debito pubblico italiano",
      "en": "Italian public debt"
    },
    "source": "Eurostat",
    "method": {
      "it": "Debito lordo consolidato delle amministrazioni pubbliche a fine anno, secondo la definizione di Maastricht.",
      "en": "Gross consolidated general government debt at year end under the Maastricht definition."
    }
  },
  {
    "key": "history",
    "answer": {
      "it": "La quota sul PIL è passata dal 119,1% nel 1995 al 137,1% nel 2025; la linea riporta i valori annuali pubblicati.",
      "en": "The debt-to-GDP ratio moved from 119.1% in 1995 to 137.1% in 2025; the line shows published annual values."
    },
    "figure": {
      "it": "137,1",
      "en": "137.1"
    },
    "unit": {
      "it": "percentuale del PIL · 1995–2025",
      "en": "percent of GDP · 1995–2025"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Debito pubblico in percentuale del PIL",
      "en": "Public debt as a percentage of GDP"
    },
    "source": "Eurostat",
    "method": {
      "it": "Serie annuale Eurostat, stock di fine anno; nessuna interpolazione.",
      "en": "Eurostat annual series, year-end stock; no interpolation."
    }
  },
  {
    "key": "holders",
    "answer": {
      "it": "Gli investitori fuori dall’Italia detengono 1.063,2 miliardi di euro. Il resto è detenuto da Banca d’Italia, banche, altri intermediari, famiglie e imprese residenti.",
      "en": "Investors outside Italy hold €1,063.2 billion. The rest is held by Banca d’Italia, banks, other financial institutions, resident households and firms."
    },
    "figure": {
      "it": "1.063,2",
      "en": "1,063.2"
    },
    "unit": {
      "it": "miliardi detenuti all’estero · fine 2025 · provvisorio",
      "en": "billion held abroad · end 2025 · provisional"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Chi detiene il debito pubblico",
      "en": "Who holds the public debt"
    },
    "source": "Eurostat",
    "method": {
      "it": "Eurostat, debito lordo consolidato delle amministrazioni pubbliche, per settore detentore. Tutte le categorie si riferiscono a fine 2025 e sommano allo stock di 3.095,9 miliardi; dati provvisori. «Famiglie e altri» include istituzioni senza scopo di lucro. Non sono soltanto i titoli comprati direttamente dai risparmiatori.",
      "en": "Eurostat gross consolidated general government debt by holder sector. All categories refer to end 2025 and add to the €3,095.9 billion stock; data are provisional. “Households and others” includes non-profit institutions. It is not limited to securities bought directly by savers."
    }
  },
  {
    "key": "state-interest",
    "answer": {
      "it": "Nel 2025, il rendiconto dello Stato registra 104,8 miliardi di euro di spesa per interessi autorizzata.",
      "en": "In 2025, the State account records €104.8 billion in authorised interest spending."
    },
    "figure": {
      "it": "104,8",
      "en": "104.8"
    },
    "unit": {
      "it": "miliardi di euro · 2025",
      "en": "€ billion · 2025"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Spesa autorizzata per interessi nel bilancio dello Stato",
      "en": "Authorised interest spending in the State budget"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Previsione definitiva BDAP del rendiconto dello Stato. Per interessi dell’intera PA servirebbe una serie armonizzata distinta, non contenuta in questo snapshot.",
      "en": "BDAP final estimate in the State account. A separate harmonised series would be needed for general government interest; it is not in this snapshot."
    }
  }
]
