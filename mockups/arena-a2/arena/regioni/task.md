Choose the actual question sequence for the FULL UPDATED MOCKUP of page regioni (Regioni).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"regioni","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "residual",
    "answer": {
      "it": "Nel 2023, la Lombardia ha il residuo più alto (52,5 miliardi) e la Sicilia il più basso (-17,5 miliardi). Sono totali in euro, non valori per abitante.",
      "en": "In 2023, Lombardy had the highest residual (€52.5 billion) and Sicily the lowest (€-17.5 billion). These are total euros, not per-person values."
    },
    "figure": {
      "it": "52,5",
      "en": "52.5"
    },
    "unit": {
      "it": "miliardi di euro · 2023",
      "en": "€ billion · 2023"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Estremi della classifica per residuo",
      "en": "Highest and lowest territorial residuals"
    },
    "source": "Conti Pubblici Territoriali (CPT) · Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione",
    "method": {
      "it": "I CPT pubblicano entrate e spese consolidate della PA attribuite ai territori. Il residuo è calcolato dal portale. Valori in euro correnti.",
      "en": "CPT publishes consolidated general-government revenue and spending attributed to territories. The residual is calculated by the portal. Values are in current euros."
    }
  },
  {
    "key": "history",
    "answer": {
      "it": "In Piemonte, il residuo è passato da 10,9 miliardi nel 2000 a -1,4 miliardi nel 2023.",
      "en": "In Piedmont, the residual moved from €10.9 billion in 2000 to €-1.4 billion in 2023."
    },
    "figure": {
      "it": "-1,4",
      "en": "-1.4"
    },
    "unit": {
      "it": "miliardi di euro · 2000–2023",
      "en": "€ billion · 2000–2023"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Residuo in Piemonte",
      "en": "Piedmont residual"
    },
    "source": "Conti Pubblici Territoriali (CPT) · Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione",
    "method": {
      "it": "Serie CPT delle entrate meno spese, calcolata dal portale; euro correnti. Copertura fino al 2023 nello snapshot.",
      "en": "CPT revenue minus spending series, calculated by the portal; current euros. Snapshot coverage ends in 2023."
    }
  },
  {
    "key": "components",
    "answer": {
      "it": "Per ogni territorio e anno, il portale sottrae le spese CPT dalle entrate CPT. Nel 2023, in Piemonte entrate e spese erano rispettivamente 86,6 e 88,0 miliardi di euro.",
      "en": "For each territory and year, the portal subtracts CPT spending from CPT revenue. In 2023, Piedmont’s CPT revenue and spending were €86.6 and €88.0 billion."
    },
    "figure": {
      "it": "86,6",
      "en": "86.6"
    },
    "unit": {
      "it": "entrate · miliardi di euro · 2023",
      "en": "revenue · € billion · 2023"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Entrate e spese CPT in Piemonte",
      "en": "CPT revenue and spending in Piedmont"
    },
    "source": "Conti Pubblici Territoriali (CPT) · Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione",
    "method": {
      "it": "Lo snapshot CPT riporta i totali regionali in milioni di euro correnti. Il Lazio include anche spese di ministeri con sede a Roma; i dati non vanno interpretati come flussi tra residenti.",
      "en": "The CPT snapshot reports regional totals in millions of current euros. Lazio also includes spending by ministries based in Rome; the data should not be read as flows between residents."
    }
  }
]
