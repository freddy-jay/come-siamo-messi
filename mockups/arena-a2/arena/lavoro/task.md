Choose the actual question sequence for the FULL UPDATED MOCKUP of page lavoro (Lavoro).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"lavoro","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "level",
    "answer": {
      "it": "Sono circa 23,4 milioni di occupati tra 15 e 64 anni. È un conteggio di persone, non la quota della popolazione che lavora.",
      "en": "About 23.4 million people aged 15–64 are employed. This is a count of people, not the share of the population in employment."
    },
    "figure": {
      "it": "23,4",
      "en": "23.4"
    },
    "unit": {
      "it": "milioni di occupati · secondo trimestre 2026",
      "en": "million employed people · second quarter 2026"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Occupati in Italia, T2 2026",
      "en": "Employed people in Italy, Q2 2026"
    },
    "source": "Eurostat",
    "method": {
      "it": "Eurostat, conteggi in migliaia di persone, età 15–64 anni, dati destagionalizzati. Conversione in milioni e arrotondamento: calcolo del portale. Non è un tasso di occupazione.",
      "en": "Eurostat counts in thousands of people, ages 15–64, seasonally adjusted. Conversion to millions and rounding are portal calculations. This is not an employment rate."
    }
  },
  {
    "key": "history",
    "answer": {
      "it": "Nella serie dal 2009, il minimo è 21,3 milioni nel secondo trimestre 2020. L’ultimo dato, 23,4 milioni nel secondo trimestre 2026, è il più alto della serie.",
      "en": "In the series starting in 2009, the low is 21.3 million in the second quarter of 2020. The latest reading, 23.4 million in the second quarter of 2026, is the highest in the series."
    },
    "figure": {
      "it": "21,3 → 23,4",
      "en": "21.3 → 23.4"
    },
    "unit": {
      "it": "milioni di occupati · T2 2026",
      "en": "million employed people · Q2 2026"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Occupati in Italia, serie trimestrale",
      "en": "Employed people in Italy, quarterly series"
    },
    "source": "Eurostat",
    "method": {
      "it": "Serie trimestrale completa di occupati 15–64 anni, in migliaia, destagionalizzata. Minimo e massimo sono calcolati dal portale sui 70 punti; i dati non dimostrano le cause delle variazioni.",
      "en": "Complete quarterly series of employed people aged 15–64, in thousands, seasonally adjusted. The low and high are calculated by the portal from 70 points; the data do not establish causes of changes."
    }
  },
  {
    "key": "groups",
    "answer": {
      "it": "Circa 1,5 milioni di persone sono disoccupate e circa 12,1 milioni sono inattive. Chi è disoccupato cerca lavoro ed è disponibile; chi è inattivo non rientra in quella definizione. Le età coperte dalle due serie differiscono.",
      "en": "About 1.5 million people are unemployed and about 12.1 million are inactive. Unemployed people are seeking work and available; inactive people do not meet that definition. The age coverage differs between the two series."
    },
    "figure": {
      "it": "1,5 milioni",
      "en": "1.5 million"
    },
    "unit": {
      "it": "disoccupati · secondo trimestre 2026",
      "en": "unemployed people · second quarter 2026"
    },
    "chartKind": "table",
    "chartTitle": null,
    "source": "Eurostat",
    "method": {
      "it": "Tre conteggi Eurostat distinti, non quote di una stessa torta: gli occupati e gli inattivi coprono 15–64 anni, i disoccupati 15–74. Non sommare le serie per costruire un tasso o una popolazione di riferimento.",
      "en": "Three separate Eurostat counts, not shares of one pie: employment and inactivity cover ages 15–64, unemployment ages 15–74. Do not add the series to construct a rate or a reference population."
    }
  }
]
