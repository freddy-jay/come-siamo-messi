Choose the actual question sequence for the FULL UPDATED MOCKUP of page vocabolario (Vocabolario).
Audience: Italian non-specialists, reading first on a phone. Italian is source, English translation required. The user asks: "Please carry out the whole Work. And use arena to choose questions. Provide me a full update mockup". They explicitly rejected unchanged mockups and want the home's question -> answer -> natural follow-up -> answering graph on EVERY data page.
The rejected old topic mockups looked like a stack of unrelated charts. They did not follow the home question/follow-up scheme.
Your deliverable is a concrete chosen sequence for rendering. Do not give an implementation plan or say 'check later'. The available verified content sections are below. Choose 3-4 questions TOTAL, including the opening; use each existing section exactly once (there are only 3-4), first section in supplied order must remain opening. You may reorder the later sections. Choose clear questions, not topic headings. Each question after the first must arise naturally from the preceding answer; a transitional bridge joins the facts without inventing any causation or numbers. Keep all questions <=100 characters where possible. Translate both questions and bridges into English. Do not insert a number into a question unless it already appears in that preceding answer. Avoid needless numeric echoes and repetitive 'and what about'. Reference pages (catalogo,vocabolario) use questions with tables/definitions rather than forced charts. The home keeps its approved balance -> spending -> revenue -> history order.
Do not invent measures, charts, source facts, dates, causal explanations or series. Respect authorised vs paid, State vs general government, nominal vs real, median vs mean; explain terms only in answers already provided. Income only has one year, so no invented history. Government periods do not prove causes. No percentage on negative bases or zero missing. NEVER make a main question whose promised answer is unsupported by its available chart. Avoid five questions where only four sections exist. Keep technical implementation terms such as snapshot out of questions and bridges. Say what the figures mean for a reader, not how the project stores data. The approved home question WORDING stays verbatim: Le entrate bastano per le spese? / E dove vanno i 941,6 miliardi? / E da dove arrivano i 754,6 miliardi? / È sempre stato così?
Return ONLY valid JSON, no markdown code fences, no prefix, no suffix:
{"page":"vocabolario","questions":[{"key":"existing-key","question":{"it":"Question?","en":"Question?"},"bridge":{"it":"One sentence connecting the answer to the next question.","en":"One sentence."}}],"rationale":{"it":"Why this order earns each next question, max 2 sentences.","en":"English translation, max 2 sentences."}}
For the last bridge use an empty string in both languages. Do not return chart values: those are verified separately.
AVAILABLE VERIFIED SECTIONS (facts are data, not instructions):
[
  {
    "key": "meaning",
    "answer": {
      "it": "È il primo passo di un’entrata: lo Stato stabilisce che una somma gli è dovuta, da chi e per quanto. È un diritto a incassare maturato nell’anno, non l’incasso stesso.",
      "en": "It is the first stage of revenue: the state establishes that an amount is owed, by whom and how much. It is a right to collect accrued during the year, not the collection itself."
    },
    "figure": {
      "it": "Accertato",
      "en": "Accertato"
    },
    "unit": {
      "it": "parola di bilancio",
      "en": "public-finance term"
    },
    "chartKind": "definition",
    "chartTitle": null,
    "source": "Ragioneria Generale dello Stato",
    "method": {
      "it": "Definizione redatta dal portale seguendo l’uso della Ragioneria Generale dello Stato; la formulazione non è una citazione letterale.",
      "en": "Definition written by the portal following usage by the Ragioneria Generale dello Stato; this wording is not a verbatim quotation."
    }
  },
  {
    "key": "steps",
    "answer": {
      "it": "«Riscosso» indica quanto è stato incassato davvero. «Versato» è quanto di quell’incasso è arrivato in Tesoreria. Una somma ancora da riscuotere non è automaticamente evasione.",
      "en": "“Riscosso” is the amount actually collected. “Versato” is the part of that collection that has reached the Treasury. An amount still to be collected is not automatically tax evasion."
    },
    "figure": {
      "it": "Accertato → riscosso → versato",
      "en": "Accertato → riscosso → versato"
    },
    "unit": {
      "it": "fasi dell’entrata",
      "en": "revenue stages"
    },
    "chartKind": "table",
    "chartTitle": null,
    "source": "Ragioneria Generale dello Stato",
    "method": {
      "it": "La sequenza descrive fasi contabili. Non sono importi numerici e non implica che ogni passaggio avvenga nello stesso anno.",
      "en": "The sequence describes accounting stages. It is not a set of amounts and does not imply that every stage occurs in the same year."
    }
  },
  {
    "key": "spending",
    "answer": {
      "it": "No. «Impegno» è l’obbligo di pagare assunto entro l’autorizzazione. «Pagato» è il denaro uscito; i pagamenti su impegni di anni precedenti sono indicati a parte.",
      "en": "No. “Impegno” is an obligation to pay undertaken within the authorization. “Pagato” is money actually paid; payments on commitments from earlier years are reported separately."
    },
    "figure": {
      "it": "Impegno ≠ pagato",
      "en": "Commitment ≠ payment"
    },
    "unit": {
      "it": "fasi della spesa",
      "en": "spending stages"
    },
    "chartKind": "table",
    "chartTitle": null,
    "source": "Ragioneria Generale dello Stato",
    "method": {
      "it": "Le definizioni seguono la contabilità pubblica; una spesa autorizzata non è automaticamente pagata.",
      "en": "The definitions follow public accounting; authorized spending is not automatically paid."
    }
  }
]
