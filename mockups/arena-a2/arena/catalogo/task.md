Choose the actual question sequence for the FULL UPDATED MOCKUP of page catalogo (Da dove vengono i numeri?).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"catalogo","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "sources",
    "answer": {
      "it": "Le fonti e i codici dataset sono registrati negli snapshot. Per esempio, la serie su PIL, occupazione e imposte usa dataset Eurostat; ogni voce va letta con il proprio periodo e la propria unità.",
      "en": "Sources and dataset codes are recorded in the snapshots. For example, GDP, employment and tax series use Eurostat datasets; each item should be read with its own period and unit."
    },
    "figure": {
      "it": "Fonti e dataset dichiarati",
      "en": "Declared sources and datasets"
    },
    "unit": {
      "it": "codici ufficiali negli snapshot",
      "en": "official codes in snapshots"
    },
    "chartKind": "table",
    "chartTitle": null,
    "source": "Fonti ufficiali indicate nei metadati",
    "method": {
      "it": "Questa sezione riporta esempi verificabili nei metadati: Eurostat `namq_10_gdp`, `lfsi_emp_q`, `gov_10a_taxag`. Le date di aggiornamento sono quelle registrate nei singoli snapshot.",
      "en": "This section lists examples verified in metadata: Eurostat `namq_10_gdp`, `lfsi_emp_q` and `gov_10a_taxag`. Update dates are those recorded in each snapshot."
    }
  },
  {
    "key": "scope",
    "answer": {
      "it": "Una serie descrive ciò che misura la sua definizione: il tasso di occupazione è una quota di popolazione; il PIL è una misura economica aggregata. Nessuna delle due, da sola, spiega le cause dei cambiamenti.",
      "en": "A series describes what its definition measures: the employment rate is a share of a population; GDP is an aggregate economic measure. Neither alone explains why changes occur."
    },
    "figure": {
      "it": "Definizioni prima dei confronti",
      "en": "Definitions before comparisons"
    },
    "unit": {
      "it": "base, misura, periodo",
      "en": "basis, measure, period"
    },
    "chartKind": "table",
    "chartTitle": null,
    "source": "Eurostat · snapshot del portale",
    "method": {
      "it": "Esempi di limiti editoriali: un tasso non è un conteggio; un indice del PIL non è PIL per abitante; un’associazione temporale non dimostra causalità. Sono note del portale, non risultati aggiuntivi della fonte.",
      "en": "Examples of editorial limits: a rate is not a count; a GDP index is not GDP per capita; a temporal association does not prove causation. These are portal notes, not additional source findings."
    }
  },
  {
    "key": "download",
    "answer": {
      "it": "Ogni snapshot conserva i metadati della fonte e il codice del dataset. Il link ufficiale porta alla fonte; il JSON locale documenta i dati usati in questa fotografia del sito.",
      "en": "Each snapshot keeps source metadata and the dataset code. The official link leads to the source; the local JSON documents the data used in this site snapshot."
    },
    "figure": {
      "it": "Fonte → dataset → snapshot",
      "en": "Source → dataset → snapshot"
    },
    "unit": {
      "it": "tre passaggi di controllo",
      "en": "three checking steps"
    },
    "chartKind": "table",
    "chartTitle": null,
    "source": "Eurostat",
    "method": {
      "it": "Il catalogo non attribuisce significato ai conteggi dei file: la suddivisione in pubblicazioni o temi non misura il peso informativo. Intervalli dei dataset non garantiscono continuità o confrontabilità.",
      "en": "The catalogue does not assign meaning to file counts: subdivisions into publications or themes do not measure information weight. Dataset date ranges do not guarantee continuity or comparability."
    }
  }
]
