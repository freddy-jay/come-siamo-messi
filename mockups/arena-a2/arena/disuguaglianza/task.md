Choose the actual question sequence for the FULL UPDATED MOCKUP of page disuguaglianza (Disuguaglianza).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"disuguaglianza","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "gini",
    "answer": {
      "it": "Nel 2025 l’indice di Gini è 31,0 in Italia e 29,2 nell’UE-27. Zero indica redditi uguali; valori più alti indicano maggiore disuguaglianza.",
      "en": "In 2025 the Gini index was 31.0 in Italy and 29.2 in the EU-27. Zero means equal incomes; higher values mean greater inequality."
    },
    "figure": {
      "it": "31,0",
      "en": "31.0"
    },
    "unit": {
      "it": "indice di Gini su 100 · 2025",
      "en": "Gini index out of 100 · 2025"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Indice di Gini del reddito disponibile",
      "en": "Disposable-income Gini index"
    },
    "source": "Eurostat · EU-SILC",
    "method": {
      "it": "Il Gini misura la disuguaglianza del reddito disponibile equivalente, considerando dimensione e composizione familiare. Non descrive le quote dei singoli gruppi e non è il rapporto S80/S20. Differenza di 1,8 punti rispetto all’UE-27: calcolo del portale sui valori pubblicati. Fonte ufficiale.",
      "en": "Gini measures inequality in equivalised disposable income, accounting for household size and composition. It does not show shares held by groups and is not the S80/S20 ratio. The 1.8-point difference from the EU-27 is a portal calculation from published values. Official source."
    }
  },
  {
    "key": "storia",
    "answer": {
      "it": "In Italia l’indice è passato da 32,4 nel 2014 a 31,0 nel 2025; la serie UE-27 copre lo stesso periodo.",
      "en": "Italy’s index moved from 32.4 in 2014 to 31.0 in 2025; the EU-27 series covers the same period."
    },
    "figure": {
      "it": "2014–2025",
      "en": "2014–2025"
    },
    "unit": {
      "it": "serie annuale · Gini su 100",
      "en": "annual series · Gini out of 100"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Indice di Gini del reddito disponibile",
      "en": "Disposable-income Gini index"
    },
    "source": "Eurostat · EU-SILC",
    "method": {
      "it": "Serie Eurostat EU-SILC completa, 2014–2025. La fonte segnala una discontinuità della serie UE-27 nel 2020: il grafico interrompe quella linea e non collega i due lati come se fossero confrontabili. Le variazioni non dimostrano una causa.",
      "en": "Complete Eurostat EU-SILC series, 2014–2025. The source flags a break in the EU-27 series in 2020: the chart interrupts that line rather than joining the two sides as fully comparable. Changes do not establish a cause."
    }
  },
  {
    "key": "poverta",
    "answer": {
      "it": "Nel 2025 è a rischio di povertà il 18,6% delle persone in Italia, contro il 16,3% nell’UE-27. La soglia è il 60% del reddito disponibile equivalente mediano nazionale: è una misura relativa.",
      "en": "In 2025, 18.6% of people in Italy were at risk of poverty, compared with 16.3% in the EU-27. The threshold is 60% of national median equivalised disposable income: this is a relative measure."
    },
    "figure": {
      "it": "18,6%",
      "en": "18.6%"
    },
    "unit": {
      "it": "popolazione · anno d’indagine 2025",
      "en": "population · 2025 survey year"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Popolazione a rischio di povertà",
      "en": "Population at risk of poverty"
    },
    "source": "Eurostat · EU-SILC",
    "method": {
      "it": "Quota con reddito disponibile equivalente sotto il 60% della mediana nazionale. L’anno d’indagine 2025 si riferisce ai redditi 2024. È una percentuale pubblicata, non un conteggio assoluto. Fonte ufficiale.",
      "en": "Share with equivalised disposable income below 60% of the national median. Survey year 2025 refers to 2024 income. This published percentage is not an absolute headcount. Official source."
    }
  }
]
