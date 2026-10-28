Choose the actual question sequence for the FULL UPDATED MOCKUP of page europa (Europa).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"europa","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "level",
    "answer": {
      "it": "Nel 2024 la spesa di tutte le amministrazioni pubbliche italiane era il 50,4% del PIL. Il dato UE-27 era 48,8%.",
      "en": "In 2024, spending by all Italian general-government bodies was 50.4% of GDP. The EU-27 figure was 48.8%."
    },
    "figure": {
      "it": "50,4%",
      "en": "50.4%"
    },
    "unit": {
      "it": "del PIL · 2024",
      "en": "of GDP · 2024"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Spesa pubblica in rapporto al PIL, 2024",
      "en": "Public spending relative to GDP, 2024"
    },
    "source": "Eurostat",
    "method": {
      "it": "Spesa totale delle amministrazioni pubbliche, codice Eurostat `gov_10a_exp`, percentuale del PIL. Include amministrazioni centrali, regionali, locali ed enti di previdenza; Francia, Germania e Spagna hanno dati provvisori nello snapshot.",
      "en": "Total general-government expenditure, Eurostat code `gov_10a_exp`, as a percentage of GDP. It includes central, regional and local government and social-security funds; France, Germany and Spain are provisional in the snapshot."
    }
  },
  {
    "key": "history",
    "answer": {
      "it": "Nel 2024 la spesa italiana è il 50,4% del PIL. La linea permette di confrontare tutti gli anni disponibili con l’aggregato UE-27, pari al 48,8% nello stesso anno.",
      "en": "In 2024, Italian spending is 50.4% of GDP. The line compares every available year with the EU-27 aggregate, at 48.8% in the same year."
    },
    "figure": {
      "it": "50,4%",
      "en": "50.4%"
    },
    "unit": {
      "it": "spesa sul PIL · Italia 2024",
      "en": "spending as a share of GDP · Italy 2024"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Spesa pubblica nel tempo",
      "en": "Public spending over time"
    },
    "source": "Eurostat",
    "method": {
      "it": "Serie annuale; non interpolare i valori mancanti e non collegare punti attraverso una discontinuità metodologica marcata dalla fonte.",
      "en": "Annual series; do not interpolate missing values or connect points across a methodological break flagged by the source."
    }
  },
  {
    "key": "functions",
    "answer": {
      "it": "La protezione sociale pesa 1,8 punti di PIL in più in Italia; i servizi pubblici generali 1,7 in più. Sanità e istruzione pesano ciascuna 0,7 punti in meno. Le differenze riguardano la quota sul PIL, non la qualità dei servizi.",
      "en": "Social protection accounts for 1.8 more percentage points of GDP in Italy, and general public services for 1.7 more. Health and education each account for 0.7 fewer points. These differences concern spending relative to GDP, not service quality."
    },
    "figure": {
      "it": "+1,8 punti",
      "en": "+1.8 points"
    },
    "unit": {
      "it": "protezione sociale: Italia meno UE-27 · 2024",
      "en": "social protection: Italy minus EU-27 · 2024"
    },
    "chartKind": "dots",
    "chartTitle": {
      "it": "Differenza Italia meno UE-27, per funzione",
      "en": "Italy minus EU-27, by function"
    },
    "source": "Eurostat",
    "method": {
      "it": "Calcolo del portale: quota italiana meno aggregato UE-27 per ciascuna funzione COFOG, nello stesso anno 2024 e per l’intera PA. Otto differenze maggiori per valore assoluto nel grafico; tutte le dieci funzioni nella tabella. Non sono differenze pro capite né misure di efficacia.",
      "en": "Portal calculation: Italian share minus the EU-27 aggregate for each COFOG function, in the same year 2024 and for all general government. The chart shows the eight largest absolute differences; all ten functions are in the table. These are neither per-person differences nor measures of effectiveness."
    }
  }
]
