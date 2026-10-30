Choose the actual question sequence for the FULL UPDATED MOCKUP of page viaggio-di-un-euro (Il viaggio di un euro).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"viaggio-di-un-euro","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "journey",
    "answer": {
      "it": "Nel caso illustrato del 2025 il carrello riceve circa 45 euro al netto di IVA e accise. Le cinque parti sono arrotondate a euro interi e sommano 100: è un esempio modellato, non la busta paga di una persona.",
      "en": "In the illustrated 2025 case, about €45 reaches the basket after VAT and excise duties. The five parts are rounded to whole euros and add to 100: this is a modelled example, not an individual payslip."
    },
    "figure": {
      "it": "Circa 45 su 100",
      "en": "About 45 out of 100"
    },
    "unit": {
      "it": "euro nel carrello · 2025",
      "en": "euros in the basket · 2025"
    },
    "chartKind": "flow",
    "chartTitle": {
      "it": "Ripartizione del costo del lavoro modellato",
      "en": "Allocation of modelled labour cost"
    },
    "source": "Eurostat · Commissione europea",
    "method": {
      "it": "Caso esplicito: single con stipendio medio, carrello della spesa media, anno 2025. Il portale scala le componenti del modello su 100 euro di costo del lavoro e arrotonda le monete separatamente. Le stime sono un esempio modellato, non la busta paga di una persona.",
      "en": "Explicit case: single worker with average pay, average-spending basket, year 2025. The portal scales model components to €100 of labour cost and rounds the four outflows separately; the basket is the remainder. This is a modelled example, not one person’s payslip."
    }
  },
  {
    "key": "assumptions",
    "answer": {
      "it": "È il profilo modellato nel dataset per un single: non è lo stipendio mediano e non rappresenta tutti i lavoratori. Il carrello medio applica la quota d’imposta sui consumi registrata per le famiglie.",
      "en": "It is the dataset’s modelled single-worker profile: it is not median pay and does not represent all workers. The average basket applies the consumption-tax share recorded for households."
    },
    "figure": {
      "it": "1 profilo · 1 carrello",
      "en": "1 profile · 1 basket"
    },
    "unit": {
      "it": "assunzioni dello scenario",
      "en": "scenario assumptions"
    },
    "chartKind": "table",
    "chartTitle": null,
    "source": "Eurostat · Commissione europea",
    "method": {
      "it": "Il modello tratta imposte e contributi secondo le ipotesi della pagina; i trasferimenti ricevuti non riducono le uscite e sono rappresentati separatamente. Dal 2024 c’è una discontinuità del modello: non va presentata come serie omogenea attraverso il taglio.",
      "en": "The model treats taxes and contributions according to the page’s assumptions; transfers received do not reduce outflows and are represented separately. The model has a break in 2024; it must not be presented as one uniform time series across that break."
    }
  },
  {
    "key": "baskets",
    "answer": {
      "it": "Con lo stesso stipendio, il valore al netto delle imposte sui consumi è 21,3 euro se tutto il netto compra benzina e 50,5 euro se compra pane e latte. Sono scenari estremi del modello, non le abitudini reali di una famiglia.",
      "en": "With the same pay, the value after consumption taxes is €21.3 if all take-home pay buys petrol, and €50.5 if it buys bread and milk. These are extreme model scenarios, not a household’s actual habits."
    },
    "figure": {
      "it": "21,3–50,5 €",
      "en": "€21.3–50.5"
    },
    "unit": {
      "it": "beni e servizi per 100 € di costo del lavoro · 2025",
      "en": "goods and services per €100 labour cost · 2025"
    },
    "chartKind": "dots",
    "chartTitle": {
      "it": "Stesso reddito, carrelli diversi",
      "en": "Same pay, different baskets"
    },
    "source": "Eurostat · Commissione europea",
    "method": {
      "it": "Calcolo del portale con journey(snapshot, average, basket, 2025). Il paniere medio usa il rapporto gettito IVA e accise / consumi delle famiglie; gli altri panieri applicano aliquote IVA o il cuneo fiscale del prezzo della benzina. Tutto il netto è speso nello stesso paniere in ogni scenario. Valori non arrotondati a monete; non confrontare la serie fra 2023 e 2024 senza tener conto del cambio di modello Eurostat.",
      "en": "Portal calculation using journey(snapshot, average, basket, 2025). The average basket uses VAT and excise receipts divided by household consumption; other baskets use VAT rates or the tax share of petrol prices. All take-home pay is spent in the same basket in each scenario. Values are not rounded into coins; comparisons across 2023 and 2024 require accounting for Eurostat’s model change."
    }
  }
]
