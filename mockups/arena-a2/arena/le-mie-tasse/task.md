Choose the actual question sequence for the FULL UPDATED MOCKUP of page le-mie-tasse (Le mie tasse).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"le-mie-tasse","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "stima",
    "answer": {
      "it": "Con 30.000 euro imponibili, la stima lorda a scaglioni è 7.100 euro: 6.440 euro sui primi 28.000 e 660 sui restanti 2.000.",
      "en": "With €30,000 taxable income, the gross bracket estimate is €7,100: €6,440 on the first €28,000 and €660 on the remaining €2,000."
    },
    "figure": {
      "it": "7.100 €",
      "en": "€7,100"
    },
    "unit": {
      "it": "esempio · imponibile 30.000 € · regole 2026",
      "en": "example · €30,000 taxable income · 2026 rules"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Imposta lorda per porzione di reddito",
      "en": "Gross tax by income slice"
    },
    "source": "Agenzia delle Entrate · Aliquote e calcolo dell’IRPEF",
    "method": {
      "it": "Esempio del portale, non dato individuale: 28.000 × 23% + 2.000 × 33% = 7.100 euro. Presuppone reddito imponibile interamente soggetto all’IRPEF ordinaria. Non include detrazioni, addizionali, bonus o il taglio del beneficio del 33% oltre 200.000 euro. Scaglioni dal 2026, stima lorda.",
      "en": "Portal example, not an individual record: €28,000 × 23% + €2,000 × 33% = €7,100. It assumes taxable income fully subject to ordinary IRPEF. It excludes deductions, local surcharges, bonuses, and the reduction of the 33% benefit above €200,000. Brackets from 2026; gross estimate."
    }
  },
  {
    "key": "limiti",
    "answer": {
      "it": "La stima riguarda solo l’IRPEF lorda sugli scaglioni: detrazioni e addizionali cambiano il risultato individuale.",
      "en": "The estimate covers only gross IRPEF by bracket; deductions and local surcharges change an individual result."
    },
    "figure": {
      "it": "3",
      "en": "3"
    },
    "unit": {
      "it": "aliquote progressive dal 2026",
      "en": "progressive rates from 2026"
    },
    "chartKind": "table",
    "chartTitle": {
      "it": "Aliquote IRPEF 2026",
      "en": "2026 IRPEF rates"
    },
    "source": "Agenzia delle Entrate · Aliquote e calcolo dell’IRPEF",
    "method": {
      "it": "Gli scaglioni sono progressivi: ogni aliquota vale solo sulla parte di reddito nella fascia corrispondente. Dal 2026 sono 23%, 33% e 43%. L’importo dipende anche da detrazioni, addizionali e situazione personale.",
      "en": "The brackets are progressive: each rate applies only to the portion of income in that band. From 2026 rates are 23%, 33% and 43%. The amount also depends on deductions, local surcharges and personal circumstances."
    }
  },
  {
    "key": "bilancio",
    "answer": {
      "it": "Non esiste una corrispondenza diretta tra l’IRPEF di una persona e una missione di spesa: il bilancio si finanzia con entrate diverse.",
      "en": "There is no direct match between one person’s IRPEF and a spending mission: the budget draws on different revenue sources."
    },
    "figure": {
      "it": "1 su 1",
      "en": "1 to 1"
    },
    "unit": {
      "it": "nessuna destinazione individuale tracciata",
      "en": "no individual destination is traced"
    },
    "chartKind": "definition",
    "chartTitle": {
      "it": "Come leggere la ripartizione",
      "en": "How to read the allocation"
    },
    "source": "MEF · Ragioneria Generale dello Stato · BDAP",
    "method": {
      "it": "La ripartizione illustrativa dello scontrino applica le quote delle missioni sul totale delle spese autorizzate all’esempio IRPEF. È un’allocazione del portale, non il tracciamento delle imposte di una persona né una misura del finanziamento causale delle missioni. Fonte spese: BDAP/MEF.",
      "en": "The receipt’s illustrative split applies each mission’s share of total authorised spending to the IRPEF example. It is a portal allocation, not a trace of one person’s taxes or a measure of causal funding for missions. Spending source: BDAP/MEF."
    }
  }
]
