Choose the actual question sequence for the FULL UPDATED MOCKUP of page crescita (Crescita).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. On data pages the questions must concern amounts, shares, differences, composition, change over time or a personal comparison. A question about date coverage, index construction, available intervals or storage is NOT an adequate question for a substantive graph: move those qualifications to method details. Catalogue and glossary are the exceptions. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"crescita","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "level",
    "answer": {
      "it": "Gli indici ricalcolati dal portale, con T1 2000 = 100, arrivano a 114,6 per Italia e 144,7 per la UE-27 nel T2 2026.",
      "en": "Portal-recalculated indices, with Q1 2000 = 100, reach 114.6 for Italy and 144.7 for the EU-27 in Q2 2026."
    },
    "figure": {
      "it": "114,6",
      "en": "114.6"
    },
    "unit": {
      "it": "indice · T2 2026 (T1 2000 = 100)",
      "en": "index · Q2 2026 (Q1 2000 = 100)"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "PIL reale, indice ricalcolato al T2 2026",
      "en": "Real GDP, recalculated index at Q2 2026"
    },
    "source": "Eurostat",
    "method": {
      "it": "Variazioni cumulate calcolate dal portale: ultimo indice diviso per il valore del T1 2000 e moltiplicato per 100. Il PIL è totale, a prezzi concatenati e destagionalizzato; non è PIL per abitante.",
      "en": "Cumulative changes calculated by the portal: latest index divided by the Q1 2000 value and multiplied by 100. GDP is total, chain-linked volume and seasonally adjusted; it is not GDP per capita."
    }
  },
  {
    "key": "history",
    "answer": {
      "it": "Dal primo trimestre 2000 al secondo trimestre 2026 il PIL reale italiano è cresciuto del 14,6%, quello dell’UE-27 del 44,7%. Il PIL reale tiene conto dei cambiamenti dei prezzi.",
      "en": "From the first quarter of 2000 to the second quarter of 2026, Italian real GDP grew by 14.6%, compared with 44.7% for the EU-27. Real GDP accounts for price changes."
    },
    "figure": {
      "it": "+14,6%",
      "en": "+14.6%"
    },
    "unit": {
      "it": "PIL reale dal primo trimestre 2000 · calcolo del portale",
      "en": "real GDP since first quarter 2000 · portal calculation"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "PIL reale, indice (T1 2000 = 100)",
      "en": "Real GDP index (Q1 2000 = 100)"
    },
    "source": "Eurostat",
    "method": {
      "it": "Serie trimestrale Eurostat `namq_10_gdp`, volume concatenato destagionalizzato. I valori mancanti restano interruzioni, non zeri.",
      "en": "Quarterly Eurostat `namq_10_gdp` chain-linked volume, seasonally adjusted series. Missing values remain gaps, not zeros."
    }
  },
  {
    "key": "countries",
    "answer": {
      "it": "Tra il primo trimestre 2000 e il secondo trimestre 2026 il PIL reale è cresciuto del 14,6% in Italia, del 31,4% in Germania e del 38,4% in Francia. La crescita dell’aggregato UE-27 è del 44,7%.",
      "en": "Between the first quarter of 2000 and the second quarter of 2026, real GDP grew by 14.6% in Italy, 31.4% in Germany and 38.4% in France. Growth in the EU-27 aggregate was 44.7%."
    },
    "figure": {
      "it": "14,6%",
      "en": "14.6%"
    },
    "unit": {
      "it": "crescita reale italiana · primo trimestre 2000–secondo trimestre 2026",
      "en": "Italian real growth · first quarter 2000–second quarter 2026"
    },
    "chartKind": "dots",
    "chartTitle": {
      "it": "Indice del PIL reale per paese, T2 2026",
      "en": "Real GDP index by country, Q2 2026"
    },
    "source": "Eurostat",
    "method": {
      "it": "L’UE-27 è un aggregato Eurostat, non la media aritmetica dei paesi. Nessun nesso causale con governi è dedotto da questi dati.",
      "en": "The EU-27 is a Eurostat aggregate, not the arithmetic average of countries. These data do not establish a causal link to governments."
    }
  }
]
