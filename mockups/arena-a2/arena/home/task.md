Choose the actual question sequence for the FULL UPDATED MOCKUP of page home (I conti).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The owner approved the HOME pattern: four sequential questions, spending vs revenue then spending breakdown then revenue breakdown then history.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist.
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"home","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "gap",
    "answer": {
      "it": "Nel 2025, le spese autorizzate superano le entrate previste di 186,9 miliardi di euro.",
      "en": "In 2025, authorised spending exceeded expected revenue by €186.9 billion."
    },
    "figure": {
      "it": "186,9",
      "en": "186.9"
    },
    "unit": {
      "it": "miliardi di euro · 2025, previsioni definitive",
      "en": "€ billion · 2025, final forecasts"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Spese autorizzate e entrate previste",
      "en": "Authorised spending and expected revenue"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Spese autorizzate e entrate previste sono previsioni definitive del rendiconto, non pagamenti. La differenza è calcolata dal portale.",
      "en": "Authorised spending and expected revenue are final budget estimates, not payments. The difference is calculated by the portal."
    }
  },
  {
    "key": "missions",
    "answer": {
      "it": "Tra le missioni, la più grande è «Soldi a Regioni e Comuni (dentro c’è la sanità)»: 154,1 miliardi di euro nel 2025.",
      "en": "Among the missions, the largest is “Money for Regions and Municipalities (health is included)”: €154.1 billion in 2025."
    },
    "figure": {
      "it": "154,1",
      "en": "154.1"
    },
    "unit": {
      "it": "miliardi di euro · 2025",
      "en": "€ billion · 2025"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Le otto missioni più grandi",
      "en": "The eight largest missions"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Le otto missioni maggiori sommano spese correnti e in conto capitale, come nel modello della home. Etichette semplificate; i codici e i nomi ufficiali restano nel rendiconto.",
      "en": "The eight largest missions combine current and capital spending, as in the home model. Labels are simplified; the account retains official codes and names."
    }
  },
  {
    "key": "taxes",
    "answer": {
      "it": "Nel 2025, l’IRPEF è la maggiore imposta dettagliata nello snapshot: 244,8 miliardi di euro.",
      "en": "In 2025, IRPEF is the largest detailed tax in the snapshot: €244.8 billion."
    },
    "figure": {
      "it": "244,8",
      "en": "244.8"
    },
    "unit": {
      "it": "miliardi di euro · 2025",
      "en": "€ billion · 2025"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Principali imposte",
      "en": "Largest taxes"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Le imposte elencate sono componenti dettagliate del rendiconto. Le altre entrate non sono incluse in questo grafico.",
      "en": "The listed taxes are detailed components of the account. Other revenue is not included in this chart."
    }
  },
  {
    "key": "history",
    "answer": {
      "it": "La differenza tra spese autorizzate ed entrate previste è stata 186,9 miliardi nel 2025; la serie mostra anche gli anni precedenti.",
      "en": "The gap between authorised spending and expected revenue was €186.9 billion in 2025; the line also shows earlier years."
    },
    "figure": {
      "it": "186,9",
      "en": "186.9"
    },
    "unit": {
      "it": "miliardi di euro · 2003–2025",
      "en": "€ billion · 2003–2025"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Spese autorizzate meno entrate previste",
      "en": "Authorised spending minus expected revenue"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Differenza calcolata dal portale su previsioni definitive del rendiconto; importi in euro correnti.",
      "en": "Difference calculated by the portal from final budget estimates; amounts are in current euros."
    }
  }
]
