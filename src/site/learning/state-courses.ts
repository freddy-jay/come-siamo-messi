import type { AnalysesSnapshot, DebtSnapshot, PensionsSnapshot, StateAccountSnapshot } from "../types.ts";
import type { CourseCopy, LearningCourse } from "./types.ts";
import { billions, learningNumber, qualityNote } from "./model.ts";

export function createAccountsCourse(data: StateAccountSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const rows = [...data.series].sort((a, b) => b.year - a.year);
  const note = t`Previsioni definitive di competenza del rendiconto: entrate previste e spese autorizzate. Non sono incassi o pagamenti. Euro nominali.`;
  return {
    id: "conti",
    title: t`Da dove arrivano i soldi dello Stato e dove finiscono?`,
    minutes: 4,
    source: {
      label: "BDAP · MEF · Rendiconto dello Stato",
      url: "https://bdap-opendata.rgs.mef.gov.it/content/api",
      snapshot: "/data/state-account.json",
      retrievedAt: data.source.retrievedAt,
      note
    },
    steps: [
      {
        id: "entrate-spese",
        label: t`Il conto di partenza`,
        question: t`Le entrate previste bastano alle spese autorizzate?`,
        explanation: [t`Il bilancio dello Stato mette a confronto entrate e spese finali. Queste voci non includono l’accensione e il rimborso dei prestiti.`],
        prompt: t`Scegli un anno del rendiconto.`,
        visual: "bars",
        unit: "billion",
        frames: rows.map(row => ({
          label: String(row.year),
          period: String(row.year),
          answer: t`Entrate finali previste: ${learningNumber(billions(row.actual.finalRevenue), "billion", copy)}. Spese finali autorizzate: ${learningNumber(billions(row.actual.finalSpending), "billion", copy)}.`,
          rows: [
            { label: t`Entrate finali previste`, value: billions(row.actual.finalRevenue) },
            { label: t`Spese finali autorizzate`, value: billions(row.actual.finalSpending) }
          ],
          note
        })),
        takeaway: t`Prima di leggere un saldo, identifica il perimetro: qui è il bilancio dello Stato, non tutte le amministrazioni pubbliche.`
      },
      {
        id: "destinazioni",
        label: t`Che cosa si finanzia`,
        question: t`Che differenza c’è tra spese correnti e in conto capitale?`,
        explanation: [
          t`Le spese correnti sostengono il funzionamento e i trasferimenti ricorrenti. Il conto capitale comprende investimenti e trasferimenti per investimenti. Gli interessi fanno parte delle spese correnti.`
        ],
        prompt: t`Confronta le categorie senza contare due volte gli interessi.`,
        visual: "bars",
        unit: "billion",
        frames: rows.map(row => ({
          label: String(row.year),
          period: String(row.year),
          answer: t`Il conto capitale autorizzato vale ${learningNumber(billions(row.actual.capitalSpending), "billion", copy)}.`,
          rows: [
            { label: t`Correnti, esclusi gli interessi`, value: billions(row.actual.currentSpending - row.actual.interestSpending) },
            { label: t`Interessi`, value: billions(row.actual.interestSpending) },
            { label: t`Conto capitale`, value: billions(row.actual.capitalSpending) }
          ],
          note: t`Elaborazione del portale: gli interessi sono sottratti dalle spese correnti per mostrare tre parti separate. Importi autorizzati, non pagati.`
        })),
        takeaway: t`“Conto capitale” non vuol dire che tutti quei soldi siano già diventati un’opera completata.`
      },
      {
        id: "saldi",
        label: t`Il peso degli interessi`,
        question: t`Che cosa cambia togliendo gli interessi?`,
        explanation: [
          t`Il saldo netto confronta entrate e spese finali. Il saldo primario esclude gli interessi: aiuta a separare il conto dell’anno dall’onere dei debiti accumulati.`
        ],
        prompt: t`Confronta saldo netto e saldo primario.`,
        visual: "bars",
        unit: "billion",
        frames: rows.map(row => ({
          label: String(row.year),
          period: String(row.year),
          answer: t`Saldo netto: ${learningNumber(billions(row.actual.netBalance), "billion", copy)}. Saldo primario: ${learningNumber(billions(row.actual.primaryBalance), "billion", copy)}.`,
          rows: [
            { label: t`Saldo netto da finanziare`, value: billions(row.actual.netBalance) },
            { label: t`Saldo primario`, value: billions(row.actual.primaryBalance) }
          ],
          note: t`I segni sono quelli del confronto entrate meno spese: un valore negativo indica che le spese superano le entrate. Nessuna variazione percentuale su una base che cambia segno.`
        })),
        takeaway: t`Il saldo del bilancio dello Stato non coincide automaticamente con la variazione del debito pubblico.`
      }
    ]
  };
}

export function createExecutionCourse(data: AnalysesSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const spending = [...data.budgetExecution].sort((a, b) => b.year - a.year);
  const revenue = [...data.revenueCollection].sort((a, b) => b.year - a.year);
  const note = t`Totali del bilancio dello Stato, in euro nominali: le spese includono il rimborso dei prestiti e le entrate includono l’accensione di prestiti. Sono più ampi delle entrate e spese finali mostrate nella vista dati.`;
  return {
    id: "previsto-e-speso",
    title: t`Quanto era previsto e quanto è uscito davvero?`,
    minutes: 4,
    source: {
      label: "BDAP · MEF · Rendiconto dello Stato",
      url: "https://bdap-opendata.rgs.mef.gov.it/content/api",
      snapshot: "/data/analyses.json",
      retrievedAt: data.source.retrievedAt,
      note
    },
    steps: [
      {
        id: "autorizzazioni",
        label: t`Prima e dopo le variazioni`,
        question: t`Il bilancio resta uguale durante l’anno?`,
        explanation: [
          t`Gli stanziamenti iniziali autorizzano una spesa. Durante l’anno le variazioni possono aumentarla o ridurla; gli stanziamenti definitivi incorporano queste modifiche.`
        ],
        prompt: t`Confronta l’inizio e la fine dell’anno.`,
        visual: "bars",
        unit: "billion",
        frames: spending.map(row => ({
          label: String(row.year),
          period: String(row.year),
          answer: t`Stanziamenti iniziali: ${learningNumber(billions(row.initial), "billion", copy)}. Definitivi: ${learningNumber(billions(row.definitive), "billion", copy)}.`,
          rows: [
            { label: t`Stanziamenti iniziali`, value: billions(row.initial) },
            { label: t`Stanziamenti definitivi`, value: billions(row.definitive) }
          ],
          note
        })),
        takeaway: t`Confrontare i pagamenti solo con il bilancio iniziale nasconde le variazioni approvate durante l’anno.`
      },
      {
        id: "pagamenti",
        label: t`Quando i soldi escono`,
        question: t`I pagamenti riguardano tutti l’anno corrente?`,
        explanation: [
          t`I pagamenti di competenza riguardano gli impegni dell’anno. Quelli in conto residui saldano impegni di anni precedenti: non sono automaticamente nuova spesa decisa quest’anno.`
        ],
        prompt: t`Separa i pagamenti per competenza e residui.`,
        visual: "bars",
        unit: "billion",
        frames: spending.map(row => ({
          label: String(row.year),
          period: String(row.year),
          answer: t`Pagamenti nell’anno: ${learningNumber(billions(row.paidCompetence + row.paidResiduals), "billion", copy)}, sommando competenza e residui.`,
          rows: [
            { label: t`Pagamenti di competenza`, value: billions(row.paidCompetence) },
            { label: t`Pagamenti in conto residui`, value: billions(row.paidResiduals) }
          ],
          note:
            note +
            " " +
            t`Totale calcolato dal portale come somma dei due flussi. Non va sottratto agli stanziamenti dell’anno per dedurre le risorse non utilizzate.`
        })),
        takeaway: t`Per capire l’esecuzione serve distinguere l’anno del pagamento dall’anno dell’impegno.`
      },
      {
        id: "incassi",
        label: t`Dall’entrata alla cassa`,
        question: t`Un’entrata accertata è già stata incassata?`,
        explanation: [
          t`Accertare un’entrata significa riconoscere il diritto a riscuoterla. Riscossione e versamento in tesoreria sono passaggi successivi: i tre valori possono essere diversi.`
        ],
        prompt: t`Segui le fasi dell’entrata in un anno.`,
        visual: "bars",
        unit: "billion",
        frames: revenue.map(row => ({
          label: String(row.year),
          period: String(row.year),
          answer: t`Entrate accertate: ${learningNumber(billions(row.assessed), "billion", copy)}. Versate in tesoreria: ${learningNumber(billions(row.paidToTreasury), "billion", copy)}.`,
          rows: [
            { label: t`Accertato`, value: billions(row.assessed) },
            { label: t`Riscosso`, value: billions(row.collected) },
            { label: t`Versato in tesoreria`, value: billions(row.paidToTreasury) }
          ],
          note
        })),
        takeaway: t`Un numero ha senso insieme alla fase contabile che misura.`
      }
    ]
  };
}

export function createDebtCourse(data: DebtSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const stock = [...data.stock].sort((a, b) => b.year - a.year);
  const note = t`Debito consolidato delle amministrazioni pubbliche, definizione di Maastricht. Non è il solo bilancio dello Stato.`;
  return {
    id: "debito-pubblico",
    title: t`Quanto debito abbiamo e chi lo possiede?`,
    minutes: 5,
    source: {
      label: "Eurostat · Government finance statistics",
      url: data.source.url,
      snapshot: "/data/debt.json",
      retrievedAt: data.source.retrievedAt,
      note
    },
    steps: [
      {
        id: "consistenza",
        label: t`Il debito accumulato`,
        question: t`Il debito è la spesa di un anno?`,
        explanation: [
          t`Il debito è una consistenza misurata in una data. Il deficit è un flusso durante un periodo. Non sono intercambiabili e la variazione del debito può includere altri aggiustamenti.`
        ],
        prompt: t`Cambia anno per osservare la consistenza del debito.`,
        visual: "bars",
        unit: "billion",
        frames: stock.map(row => ({
          label: String(row.year),
          period: t`Fine ${row.year}`,
          answer: t`Il debito pubblico è ${learningNumber(billions(row.euro), "billion", copy)}.`,
          rows: [{ label: t`Debito pubblico`, value: billions(row.euro), quality: qualityNote([row.flags?.["euro"] ?? ""], copy) }],
          note
        })),
        takeaway: t`Una consistenza accumulata non va letta come una bolletta da pagare interamente nell’anno.`
      },
      {
        id: "strumenti",
        label: t`Titoli e prestiti`,
        question: t`In che forma esiste il debito?`,
        explanation: [
          t`Titoli, prestiti, monete e depositi sono strumenti diversi. Un titolo di Stato è un debito per chi lo emette e un’attività finanziaria per chi lo possiede.`
        ],
        prompt: t`Confronta gli strumenti negli anni disponibili.`,
        visual: "bars",
        unit: "billion",
        frames: [...data.instruments]
          .sort((a, b) => b.year - a.year)
          .map(row => ({
            label: String(row.year),
            period: String(row.year),
            answer: t`I titoli rappresentano ${learningNumber(billions(row.securities), "billion", copy)} del debito.`,
            rows: [
              { label: t`Titoli`, value: billions(row.securities), quality: qualityNote([row.flags?.["securities"] ?? ""], copy) },
              { label: t`Prestiti`, value: billions(row.loans), quality: qualityNote([row.flags?.["loans"] ?? ""], copy) },
              { label: t`Monete e depositi`, value: billions(row.currencyDeposits), quality: qualityNote([row.flags?.["currencyDeposits"] ?? ""], copy) }
            ],
            note
          })),
        takeaway: t`Il debito non è detenuto da un solo creditore e non ha tutto la stessa forma.`
      },
      {
        id: "detentori",
        label: t`Dall’altra parte del debito`,
        question: t`Chi presta quei soldi?`,
        explanation: [
          t`La statistica distingue settori detentori del debito: banche, banca centrale, famiglie e altri soggetti, investitori esteri. “Estero” indica la residenza del detentore, non la sua nazionalità.`
        ],
        prompt: t`Scegli l’anno della composizione per detentore.`,
        visual: "bars",
        unit: "billion",
        frames: [...data.holders]
          .sort((a, b) => b.year - a.year)
          .map(row => ({
            label: String(row.year),
            period: String(row.year),
            answer: t`I detentori residenti all’estero possiedono ${learningNumber(billions(row.restOfWorld), "billion", copy)}.`,
            rows: [
              { label: t`Banca centrale`, value: billions(row.centralBank), quality: qualityNote([row.flags?.["centralBank"] ?? ""], copy) },
              { label: t`Altre banche`, value: billions(row.otherBanks), quality: qualityNote([row.flags?.["otherBanks"] ?? ""], copy) },
              {
                label: t`Altri intermediari finanziari`,
                value: billions(row.otherFinancial),
                quality: qualityNote([row.flags?.["otherFinancial"] ?? ""], copy)
              },
              {
                label: t`Famiglie e altri residenti`,
                value: billions(row.householdsOther),
                quality: qualityNote([row.flags?.["householdsOther"] ?? ""], copy)
              },
              { label: t`Imprese non finanziarie`, value: billions(row.nonFinancialCorp), quality: qualityNote([row.flags?.["nonFinancialCorp"] ?? ""], copy) },
              { label: t`Resto del mondo`, value: billions(row.restOfWorld), quality: qualityNote([row.flags?.["restOfWorld"] ?? ""], copy) }
            ],
            note: t`La composizione può fermarsi a un anno diverso dalla serie del debito totale. Il periodo di questa lezione è quello della serie per detentore.`
          })),
        takeaway: t`Per confrontare i detentori devi usare la stessa data e la stessa definizione di debito.`
      },
      {
        id: "pil",
        label: t`Il confronto con l’economia`,
        question: t`Perché si parla di debito in rapporto al PIL?`,
        explanation: [
          t`Il PIL misura il valore della produzione in un anno. Il rapporto debito/PIL confronta il debito accumulato con quella produzione, senza dire quanto ogni cittadino debba versare.`
        ],
        prompt: t`Guarda il rapporto negli anni.`,
        visual: "bars",
        unit: "percent",
        frames: stock.map(row => ({
          label: String(row.year),
          period: String(row.year),
          answer: t`Il debito equivale al ${learningNumber(row.gdpShare, "percent", copy)} del PIL.`,
          rows: [
            { label: t`Debito in rapporto al PIL`, value: row.gdpShare, quality: qualityNote([row.flags?.["gdpShare"] ?? ""], copy) },
            { label: t`PIL annuo: riferimento 100%`, value: 100 }
          ],
          note: t`Il riferimento al 100% è una rappresentazione grafica del denominatore. Il rapporto può diminuire anche perché il PIL cresce.`
        })),
        takeaway: t`Debito in euro e debito/PIL rispondono a domande diverse: guarda entrambi.`
      }
    ]
  };
}

export function createPensionsCourse(data: PensionsSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const note = t`Dati Eurostat ESSPROS trasmessi da ISTAT. Le serie possono avere anni finali diversi.`;
  return {
    id: "pensioni",
    title: t`Quanto costano le pensioni e chi le paga?`,
    minutes: 4,
    source: { label: "Eurostat · ESSPROS", url: data.source.url, snapshot: "/data/pensions.json", retrievedAt: data.source.retrievedAt, note },
    steps: [
      {
        id: "prestazioni",
        label: t`Non solo vecchiaia`,
        question: t`Che cosa comprende la spesa pensionistica?`,
        explanation: [
          t`Vecchiaia, superstiti e invalidità hanno finalità diverse. Il totale pensionistico pubblicato dalla fonte può includere altre componenti: non lo ricostruiamo sommando solo queste tre barre.`
        ],
        prompt: t`Confronta i tipi di prestazione.`,
        visual: "bars",
        unit: "billion",
        frames: [...data.expenditure]
          .sort((a, b) => b.year - a.year)
          .map(row => ({
            label: String(row.year),
            period: String(row.year),
            answer: t`La spesa pensionistica totale pubblicata è ${learningNumber(billions(row.total), "billion", copy)}.`,
            rows: [
              { label: t`Vecchiaia`, value: billions(row.oldAge) },
              { label: t`Superstiti`, value: billions(row.survivors) },
              { label: t`Invalidità`, value: billions(row.disability) }
            ],
            note: t`Valori nominali. Le tre categorie mostrate non sono presentate come scomposizione esaustiva del totale.`
          })),
        takeaway: t`Una singola missione del bilancio dello Stato non misura tutta la spesa pensionistica.`
      },
      {
        id: "finanziamento",
        label: t`Chi finanzia il sistema`,
        question: t`Bastano i contributi a descrivere il finanziamento?`,
        explanation: [
          t`Contributi e fiscalità generale confluiscono nel finanziamento della protezione sociale. Queste entrate coprono anche sanità, disoccupazione e famiglia: non sono le entrate delle sole pensioni.`
        ],
        prompt: t`Confronta le fonti di finanziamento della protezione sociale.`,
        visual: "bars",
        unit: "billion",
        frames: [...data.receipts]
          .sort((a, b) => b.year - a.year)
          .map(row => ({
            label: String(row.year),
            period: String(row.year),
            answer: t`Entrate dell’intera protezione sociale: ${learningNumber(billions(row.total), "billion", copy)}.`,
            rows: [
              { label: t`Contributi sociali`, value: billions(row.contributions) },
              { label: t`Fiscalità generale`, value: billions(row.generalGovernment) },
              { label: t`Altre entrate`, value: billions(row.other) }
            ],
            note: t`Perimetro più ampio della spesa pensionistica della lezione precedente. Non calcolare un saldo pensionistico sottraendo quelle spese a queste entrate.`
          })),
        takeaway: t`Prima di sottrarre entrate e spese, controlla che appartengano allo stesso sistema.`
      },
      {
        id: "beneficiari",
        label: t`Persone o prestazioni?`,
        question: t`Si possono sommare i beneficiari?`,
        explanation: [
          t`Una persona può ricevere più tipi di pensione, per esempio vecchiaia e superstiti. Sommare i conteggi per prestazione può contare quella persona due volte.`
        ],
        prompt: t`Leggi separatamente i beneficiari delle tre prestazioni.`,
        visual: "bars",
        unit: "people",
        frames: [...data.beneficiaries]
          .sort((a, b) => b.year - a.year)
          .map(row => ({
            label: String(row.year),
            period: String(row.year),
            answer: t`La vecchiaia conta ${learningNumber(row.oldAge, "people", copy)} beneficiarie di questa prestazione.`,
            rows: [
              { label: t`Vecchiaia`, value: row.oldAge },
              { label: t`Superstiti`, value: row.survivors },
              { label: t`Invalidità`, value: row.disability }
            ],
            note: t`I gruppi possono sovrapporsi. Le barre non vanno sommate per ottenere il numero di pensionati unici.`
          })),
        takeaway: t`Il numero delle prestazioni e il numero delle persone distinte non sono la stessa cosa.`
      }
    ]
  };
}
