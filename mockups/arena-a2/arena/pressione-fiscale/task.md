Choose the actual question sequence for the FULL UPDATED MOCKUP of page pressione-fiscale (Pressione fiscale).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. On data pages the questions must concern amounts, shares, differences, composition, change over time or a personal comparison. A question about date coverage, index construction, available intervals or storage is NOT an adequate question for a substantive graph: move those qualifications to method details. Catalogue and glossary are the exceptions. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"pressione-fiscale","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "level",
    "answer": {
      "it": "Nel 2024 il rapporto era 42,2% in Italia e 40,0% nella UE-27. Il rapporto divide entrate da imposte e contributi sociali per il prodotto interno lordo.",
      "en": "In 2024, the ratio was 42.2% in Italy and 40.0% in the EU-27. It divides tax and social-contribution revenue by gross domestic product."
    },
    "figure": {
      "it": "42,2%",
      "en": "42.2%"
    },
    "unit": {
      "it": "tasse e contributi in rapporto al PIL · 2024",
      "en": "taxes and contributions as a share of GDP · 2024"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Pressione fiscale: Italia e UE-27, 2024",
      "en": "Tax-to-GDP ratio: Italy and EU-27, 2024"
    },
    "source": "Eurostat",
    "method": {
      "it": "Eurostat, gov_10a_taxag: entrate da imposte e contributi sociali in rapporto al PIL, il valore dei beni e servizi prodotti. Il 2024 è l’ultimo anno comune disponibile per Italia e UE-27. Differenza di 2,2 punti percentuali: calcolo del portale. Non è l’aliquota pagata da una persona.",
      "en": "Eurostat, gov_10a_taxag: tax and social contribution revenue relative to GDP, the value of goods and services produced. 2024 is the latest common year available for Italy and the EU-27. The 2.2-percentage-point difference is a portal calculation. It is not an individual person’s tax rate."
    }
  },
  {
    "key": "history",
    "answer": {
      "it": "Dal 1995 al 2025 la pressione fiscale italiana è passata dal 40,0% al 42,9% del PIL. Il minimo della serie è 38,9% nel 2005; il massimo 43,4% nel 2013. La UE-27 è disponibile fino al 2024.",
      "en": "Between 1995 and 2025, Italy’s tax-to-GDP ratio went from 40.0% to 42.9%. The series low is 38.9% in 2005, and the high is 43.4% in 2013. The EU-27 series is available up to 2024."
    },
    "figure": {
      "it": "42,9%",
      "en": "42.9%"
    },
    "unit": {
      "it": "Italia · 2025 · dato UE non disponibile",
      "en": "Italy · 2025 · EU figure unavailable"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Pressione fiscale, serie annuale",
      "en": "Tax-to-GDP ratio, annual series"
    },
    "source": "Eurostat",
    "method": {
      "it": "Il punto per il 2025 UE-27 è mancante nello snapshot. La linea deve lasciare un vuoto; non interpolare né trattare il dato mancante come zero.",
      "en": "The 2025 EU-27 point is missing from the snapshot. The line must show a gap; do not interpolate or treat a missing value as zero."
    }
  },
  {
    "key": "countries",
    "answer": {
      "it": "Nel 2024 il confronto usa i dati disponibili nello stesso anno: Italia 42,2% e UE-27 40,0%. Il grafico include un gruppo di paesi, senza presentarlo come graduatoria completa dei 27.",
      "en": "The 2024 comparison uses values available for the same year: Italy 42.2% and the EU-27 40.0%. The chart includes a selection of countries and is not a full ranking of all 27."
    },
    "figure": {
      "it": "42,2%",
      "en": "42.2%"
    },
    "unit": {
      "it": "Italia · 2024",
      "en": "Italy · 2024"
    },
    "chartKind": "dots",
    "chartTitle": {
      "it": "Paesi e aggregato UE, 2024",
      "en": "Countries and EU aggregate, 2024"
    },
    "source": "Eurostat",
    "method": {
      "it": "2024 è l’ultimo anno comune nel file per Italia e UE-27. Non si mostra una graduatoria se manca un valore di uno Stato.",
      "en": "2024 is the latest common year in the file for Italy and the EU-27. No ranking is shown if a country value is missing."
    }
  }
]
