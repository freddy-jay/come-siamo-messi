Choose the actual question sequence for the FULL UPDATED MOCKUP of page in-un-grafico (In un grafico).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"in-un-grafico","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "comparison",
    "answer": {
      "it": "Nel 2025, la missione 034 «Debito pubblico» vale 99,2 miliardi di euro; la missione 022 «Scuola» 58,2 miliardi.",
      "en": "In 2025, mission 034 “Public debt” amounts to €99.2 billion; mission 022 “Schools” amounts to €58.2 billion."
    },
    "figure": {
      "it": "99,2",
      "en": "99.2"
    },
    "unit": {
      "it": "miliardi di euro · 2025",
      "en": "€ billion · 2025"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Spesa autorizzata per missione",
      "en": "Authorised spending by mission"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Valori delle missioni 034 e 022: somme delle spese correnti e in conto capitale nello snapshot BDAP. Non sostituiscono il dato complessivo degli interessi.",
      "en": "Values for missions 034 and 022: sums of current and capital spending in the BDAP snapshot. They do not replace the total interest figure."
    }
  },
  {
    "key": "history",
    "answer": {
      "it": "Nel 2008 la missione 034 era 85,0 miliardi e la 022 47,2; nel 2025 sono rispettivamente 99,2 e 58,2 miliardi.",
      "en": "In 2008, mission 034 was €85.0 billion and mission 022 was €47.2 billion; in 2025, they were €99.2 billion and €58.2 billion."
    },
    "figure": {
      "it": "99,2",
      "en": "99.2"
    },
    "unit": {
      "it": "miliardi di euro · 2008–2025",
      "en": "€ billion · 2008–2025"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Due missioni del bilancio dello Stato",
      "en": "Two State budget missions"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Ogni punto somma le spese correnti e in conto capitale per il codice missione. Nessuna interpolazione; valori in euro correnti.",
      "en": "Each point sums current and capital spending for the mission code. No interpolation; values are in current euros."
    }
  },
  {
    "key": "difference",
    "answer": {
      "it": "Nel 2025, la missione 034 supera la 022 di 41,0 miliardi di euro; è una sottrazione del portale fra le due voci dello stesso rendiconto.",
      "en": "In 2025, mission 034 exceeds mission 022 by €41.0 billion; this is a portal subtraction between two items in the same account."
    },
    "figure": {
      "it": "41,0",
      "en": "41.0"
    },
    "unit": {
      "it": "miliardi di euro · 2025",
      "en": "€ billion · 2025"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Differenza tra le due missioni",
      "en": "Difference between the two missions"
    },
    "source": "BDAP Open Data · Ragioneria Generale dello Stato",
    "method": {
      "it": "Calcolo del portale: missione 034 meno missione 022, entrambe somme di spesa corrente e in conto capitale.",
      "en": "Portal calculation: mission 034 minus mission 022, both sums of current and capital spending."
    }
  }
]
