Choose the actual question sequence for the FULL UPDATED MOCKUP of page pensioni (Pensioni).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"pensioni","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "peso",
    "answer": {
      "it": "Nel 2024 la spesa pensionistica ESSPROS è stata di 350,367 miliardi di euro.",
      "en": "In 2024, ESSPROS pension expenditure was €350.367 billion."
    },
    "figure": {
      "it": "350,4 mld €",
      "en": "€350.4bn"
    },
    "unit": {
      "it": "miliardi di euro · 2024",
      "en": "billion euros · 2024"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Spesa pensionistica nominale",
      "en": "Nominal pension expenditure"
    },
    "source": "Eurostat · ESSPROS",
    "method": {
      "it": "Totale della funzione pensioni, convertito da euro: il dato comprende vecchiaia, superstiti e invalidità secondo ESSPROS. La spesa è nominale e non misura da sola il potere d’acquisto. Fonte ufficiale. Il residuo rispetto alle tre categorie coperte è 39,0 miliardi, calcolo del portale, senza etichetta ufficiale disponibile nello snapshot.",
      "en": "Total for the pensions function, converted to euros: the figure covers old age, survivors and disability under ESSPROS. It is nominal expenditure and does not by itself measure purchasing power. Official source. The remainder after the three covered categories is €39.0 billion, a portal calculation with no official label available in the snapshot."
    }
  },
  {
    "key": "storia",
    "answer": {
      "it": "La spesa nominale è passata da 90,166 miliardi nel 1990 a 350,367 nel 2024.",
      "en": "Nominal expenditure rose from €90.166 billion in 1990 to €350.367 billion in 2024."
    },
    "figure": {
      "it": "90,166 → 350,367 mld €",
      "en": "€90.166 → 350.367bn"
    },
    "unit": {
      "it": "miliardi di euro · 1990–2024",
      "en": "billion euros · 1990–2024"
    },
    "chartKind": "line",
    "chartTitle": {
      "it": "Spesa pensionistica totale",
      "en": "Total pension expenditure"
    },
    "source": "Eurostat · ESSPROS",
    "method": {
      "it": "Punti annuali osservati, in euro correnti. La linea non separa variazioni dei prezzi e dei volumi e non attribuisce cause. Fonte ufficiale.",
      "en": "Observed annual points in current euros. The line does not separate price and volume changes or attribute causes. Official source."
    }
  },
  {
    "key": "composizione",
    "answer": {
      "it": "Nel 2024 le tre categorie coperte sommano 311,394 miliardi; il residuo rispetto al totale è 38,973 miliardi.",
      "en": "In 2024, the three covered categories total €311.394 billion; the remainder against the total is €38.973 billion."
    },
    "figure": {
      "it": "311,394 mld €",
      "en": "€311.394bn"
    },
    "unit": {
      "it": "miliardi nelle categorie coperte · 2024",
      "en": "billion in covered categories · 2024"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Categorie ESSPROS coperte",
      "en": "Covered ESSPROS categories"
    },
    "source": "Eurostat · ESSPROS",
    "method": {
      "it": "Vecchiaia, superstiti e invalidità sono le etichette ufficiali presenti nello snapshot. La loro somma, 311,394 miliardi, e il residuo di 38,973 miliardi rispetto al totale sono calcoli del portale; il residuo non viene rinominato né attribuito a una categoria.",
      "en": "Old age, survivors and disability are the official labels in the snapshot. Their sum, €311.394 billion, and the €38.973 billion remainder against the total are portal calculations; the remainder is not renamed or assigned to a category."
    }
  },
  {
    "key": "persone",
    "answer": {
      "it": "Nel 2024 Eurostat conta 15,8 milioni di pensionati; gli occupati tra 15 e 64 anni sono 23,2 milioni.",
      "en": "In 2024, Eurostat counts 15.8 million pensioners; there are 23.2 million employed people aged 15–64."
    },
    "figure": {
      "it": "15,813 mln",
      "en": "15.813m"
    },
    "unit": {
      "it": "pensionati · persone contate una volta · 2024",
      "en": "pensioners · people counted once · 2024"
    },
    "chartKind": "bars",
    "chartTitle": {
      "it": "Conteggi nel 2024",
      "en": "Counts in 2024"
    },
    "source": "Eurostat · beneficiari ESSPROS e indagine sulle forze di lavoro",
    "method": {
      "it": "I pensionati sono persone con almeno una pensione, contate una volta; gli occupati sono la media annua per età 15–64. Le definizioni e rilevazioni differiscono: non si deduce da questi conteggi chi finanzia le prestazioni. Fonte ufficiale.",
      "en": "Pensioners are people receiving at least one pension, counted once; employed people are the annual average aged 15–64. Definitions and surveys differ: these counts do not show who funds benefits. Official source."
    }
  }
]
