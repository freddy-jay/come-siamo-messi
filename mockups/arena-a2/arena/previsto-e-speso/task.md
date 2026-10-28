Choose the actual question sequence for the FULL UPDATED MOCKUP of page previsto-e-speso (Previsto e speso).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"previsto-e-speso","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "execution",
    "answer": {
      "it": "Nel 2025, sono stati pagati 843,9 miliardi dei 941,6 autorizzati; la differenza è 97,6 miliardi.",
      "en": "In 2025, €843.9 billion were paid out of €941.6 billion authorised; the difference is €97.6 billion."
    },
    "figure": {
      "it": "97,6",
      "en": "97.6"
    },
    "unit": {
      "it": "miliardi di euro · 2025",
      "en": "€ billion · 2025"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Autorizzato e pagato",
      "en": "Authorised and paid"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Somma dei capitoli di spesa finale, escluso il rimborso dei prestiti. Pagato di competenza: pagamenti riferiti alle spese dell’anno. La differenza è un calcolo del portale.",
      "en": "Sum of final spending chapters, excluding loan repayments. Competence payments are payments recorded for that year’s spending. The difference is calculated by the portal."
    }
  },
  {
    "key": "history",
    "answer": {
      "it": "Nel 2025 il pagato è stato il 89,6% dell’autorizzato; nel 2020 era il 81,6%.",
      "en": "In 2025, payments were 89.6% of authorised spending; in 2020, they were 81.6%."
    },
    "figure": {
      "it": "89,6",
      "en": "89.6"
    },
    "unit": {
      "it": "percentuale dell’autorizzato · 2020–2025",
      "en": "percent of authorised spending · 2020–2025"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Pagato in percentuale dell’autorizzato",
      "en": "Paid as a percentage of authorised spending"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Il grafico usa gli anni disponibili nello snapshot. Le percentuali non sono riportate quando mancano le voci.",
      "en": "The chart uses years available in the snapshot. Percentages are omitted when the source values are missing."
    }
  },
  {
    "key": "categories",
    "answer": {
      "it": "Nel 2025, i trasferimenti correnti alle amministrazioni pubbliche sono la voce più grande, con 376,3 miliardi autorizzati.",
      "en": "In 2025, current transfers to public administrations were the largest item, with €376.3 billion authorised."
    },
    "figure": {
      "it": "376,3",
      "en": "376.3"
    },
    "unit": {
      "it": "miliardi di euro · 2025",
      "en": "€ billion · 2025"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Principali voci autorizzate",
      "en": "Largest authorised items"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Voci del rendiconto, al netto del rimborso dei prestiti. I valori sono previsioni definitive, non pagamenti.",
      "en": "Account items, excluding loan repayments. Values are final authorisations, not payments."
    }
  },
  {
    "key": "revenue",
    "answer": {
      "it": "Nel 2025, il rendiconto registra 728,4 miliardi riscossi su 783,2 accertati.",
      "en": "In 2025, the account records €728.4 billion collected out of €783.2 billion assessed."
    },
    "figure": {
      "it": "728,4",
      "en": "728.4"
    },
    "unit": {
      "it": "miliardi di euro · 2025",
      "en": "€ billion · 2025"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Entrate accertate e riscosse",
      "en": "Assessed and collected revenue"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Accertato e riscosso sono grandezze del rendiconto; il portale somma le categorie escludendo i nuovi prestiti.",
      "en": "Assessed and collected are account measures; the portal sums categories excluding new borrowing."
    }
  }
]
