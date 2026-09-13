import type { IncomeSnapshot, StateAccountSnapshot, WealthSnapshot } from "../types.ts";
import type { CourseCopy, LearningCourse, LearningRow } from "./types.ts";
import { billions, difference, latestRow, learningNumber } from "./model.ts";
import { nationalComparison } from "../income-model.ts";
import { must } from "../errors.ts";

export function createWealthCourse(data: WealthSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const rows = [...data.series].sort((a, b) => b.year - a.year);
  const latest = latestRow(rows);
  const period = (year: number, quarter: number | null): string => {
    const quarters = ["I", "II", "III", "IV"] as const;
    const name = quarter === null ? undefined : quarters[quarter - 1];
    return name ? t`${name} trimestre ${year}` : t`Anno ${year}, trimestre non pubblicato`;
  };
  const note = t`Statistiche sperimentali. Valori nominali, senza correzione per l’inflazione.`;
  return {
    id: "ricchezza",
    title: t`Di chi è la ricchezza delle famiglie italiane?`,
    minutes: 4,
    source: {
      label: "Banca d’Italia · Conti distributivi sulla ricchezza",
      url: data.source.url,
      snapshot: "/data/wealth.json",
      retrievedAt: data.source.retrievedAt,
      note
    },
    steps: [
      {
        id: "distribuzione",
        label: t`Chi la possiede`,
        question: t`Come si divide la ricchezza?`,
        explanation: [
          t`Immagina 100 famiglie ordinate dalla meno ricca alla più ricca. I quadratini contano le famiglie; le barre mostrano la loro quota di patrimonio.`
        ],
        prompt: t`Cambia anno per confrontare la distribuzione.`,
        visual: "families",
        unit: "percent",
        frames: rows.map(row => ({
          label: String(row.year),
          period: period(row.year, row.quarter),
          answer: t`Il 10% più ricco possiede questa quota del patrimonio netto: ${learningNumber(row.top10Share, "percent", copy)}.`,
          rows: [
            { label: t`Il 10% più ricco`, value: row.top10Share, population: 10 },
            { label: t`Il 40% centrale`, value: difference(difference(100, row.top10Share), row.bottom50Share), population: 40 },
            { label: t`Il 50% meno ricco`, value: row.bottom50Share, population: 50 }
          ],
          note: t`Elaborazione del portale: la quota del gruppo centrale è calcolata per differenza. Un quadratino rappresenta l’1% delle famiglie. La scala delle barre va da 0 a 100%.`
        })),
        takeaway: t`Una quota di famiglie e una quota di ricchezza hanno denominatori diversi.`
      },
      {
        id: "patrimonio",
        label: t`Beni meno debiti`,
        question: t`Che cosa conta come ricchezza?`,
        explanation: [
          t`Il patrimonio netto è il valore dei beni posseduti meno i debiti. Il reddito è invece ciò che ricevi in un periodo: uno stipendio non è il patrimonio.`
        ],
        prompt: t`Confronta i beni con il patrimonio dopo i debiti.`,
        visual: "equation",
        unit: "billion",
        frames: [
          {
            label: t`Tolti i debiti`,
            period: period(latest.year, latest.quarter),
            answer: t`Il patrimonio netto delle famiglie è ${learningNumber(billions(latest.netWealth), "billion", copy)}.`,
            rows: [
              { label: t`Attività: beni e risparmi`, value: billions(latest.totalAssets) },
              { label: t`Passività: debiti da sottrarre`, value: latest.totalLiabilities === null ? null : -latest.totalLiabilities / 1e9 },
              { label: t`Patrimonio netto`, value: billions(latest.netWealth) }
            ],
            note
          },
          {
            label: t`Solo i beni`,
            period: period(latest.year, latest.quarter),
            answer: t`Prima di sottrarre i debiti, il valore delle attività è ${learningNumber(billions(latest.totalAssets), "billion", copy)}.`,
            rows: [{ label: t`Attività totali`, value: billions(latest.totalAssets) }],
            note: t`Questo è il patrimonio lordo. Comprende anche beni finanziati con un mutuo o un altro debito.`
          }
        ],
        takeaway: t`Per confrontare patrimoni bisogna sottrarre i debiti e usare lo stesso momento di osservazione.`
      },
      {
        id: "media-mediana",
        label: t`La famiglia a metà`,
        question: t`Quanto possiede la famiglia a metà?`,
        explanation: [
          t`La mediana è il valore a metà dell’ordinamento delle famiglie. La media è il patrimonio totale diviso per il numero di famiglie: i patrimoni molto alti la spostano verso l’alto.`
        ],
        prompt: t`Confronta media e mediana negli anni.`,
        visual: "bars",
        unit: "euro",
        frames: rows.map(row => ({
          label: String(row.year),
          period: period(row.year, row.quarter),
          answer: t`Mediana per famiglia: ${learningNumber(row.medianWealth, "euro", copy)}. Media per famiglia: ${learningNumber(row.meanWealth, "euro", copy)}.`,
          rows: [
            { label: t`Mediana: il valore a metà`, value: row.medianWealth },
            { label: t`Media: totale diviso famiglie`, value: row.meanWealth }
          ],
          note
        })),
        takeaway: t`La media da sola non descrive come vive la famiglia che si trova a metà della distribuzione.`
      }
    ]
  };
}

export function createIncomeCourse(data: IncomeSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const ageName = (key: string): string => (key === "oltre 64" ? t`65 anni e oltre` : t`${key.replaceAll(" - ", "–")} anni`);
  const period = t`Redditi ${data.taxYear}, dichiarazioni ${data.declarationYear}`;
  const note = t`Reddito complessivo dichiarato, inclusa cedolare secca; esclusi i redditi del quadro LM. Non coincide con lo stipendio netto.`;
  const buckets = [
    { label: t`Fino a 15.000 €`, lower: -Infinity, upper: 15000 },
    { label: t`Oltre 15.000, fino a 29.000 €`, lower: 15000, upper: 29000 },
    { label: t`Oltre 29.000, fino a 50.000 €`, lower: 29000, upper: 50000 },
    { label: t`Oltre 50.000 €`, lower: 50000, upper: Infinity }
  ];
  const boundRow = (label: string, range: readonly [number, number]): LearningRow => ({ label, value: range[0] === range[1] ? range[0] : null, range });
  return {
    id: "redditi",
    title: t`Quanto dichiarano gli italiani?`,
    minutes: 4,
    source: { label: "MEF · Dipartimento delle Finanze", url: data.sources.catalog, snapshot: "/data/income.json", retrievedAt: data.fetchedAt, note },
    steps: [
      {
        id: "contribuenti",
        label: t`Chi stiamo contando`,
        question: t`Quante persone dichiarano un reddito?`,
        explanation: [
          t`Il totale riguarda chi compare nelle dichiarazioni, non tutti gli abitanti. I gruppi per età aiutano a capire chi stiamo confrontando.`
        ],
        prompt: t`Leggi i gruppi di età nella stessa pubblicazione.`,
        visual: "bars",
        unit: "people",
        frames: [
          {
            label: t`Tutte le età`,
            period,
            answer: t`Nelle dichiarazioni sono presenti ${learningNumber(data.total, "people", copy)}.`,
            rows: data.groups.map(group => ({ label: ageName(group.key), value: group.total })),
            note
          }
        ],
        takeaway: t`Prima del confronto, controlla chi entra nel totale: contribuenti, lavoratori e abitanti non sono la stessa popolazione.`
      },
      {
        id: "classi",
        label: t`Come si distribuiscono`,
        question: t`In quali fasce si trovano i redditi?`,
        explanation: [
          t`Il MEF pubblica classi di reddito. Le raggruppiamo in quattro fasce, mantenendo i confini delle classi ufficiali. Dove una cella manca, non inventiamo un conteggio.`
        ],
        prompt: t`Scegli una fascia di età.`,
        visual: "bars",
        unit: "people",
        frames: data.groups.map(group => ({
          label: ageName(group.key),
          period,
          answer: t`Nel gruppo ${ageName(group.key)} sono presenti ${learningNumber(group.total, "people", copy)}.`,
          rows: buckets.map(bucket => {
            const indices = data.bands.flatMap((band, index) =>
              (band.lower ?? -Infinity) >= bucket.lower && (band.upper ?? Infinity) <= bucket.upper ? [index] : []
            );
            const counts = indices.map(index => group.counts[index] ?? null);
            return { label: bucket.label, value: counts.some(value => value === null) ? null : counts.reduce<number>((sum, value) => sum + (value ?? 0), 0) };
          }),
          note: t`Raggruppamento del portale delle classi MEF. Se anche una cella della fascia non è pubblicata, il totale della barra resta non pubblicato.`
        })),
        takeaway: t`Le classi mostrano una distribuzione. Non permettono di conoscere il reddito esatto di ogni persona.`
      },
      {
        id: "intervalli",
        label: t`Il limite del confronto`,
        question: t`Possiamo sapere una posizione precisa?`,
        explanation: [
          t`Dentro una classe non sappiamo come si distribuiscono le persone. Per questo il confronto distingue chi sta in classi inferiori, nella stessa classe e in classi superiori.`
        ],
        prompt: t`Prova questi importi illustrativi, senza inserire dati personali.`,
        visual: "bars",
        unit: "people",
        frames: [20000, 30000, 50000].map(amount => {
          const result = nationalComparison(data, amount);
          const band = must(data.bands[result.index], "income lesson band");
          return {
            label: learningNumber(amount, "euro", copy),
            period,
            answer: t`Un reddito di ${learningNumber(amount, "euro", copy)} ricade nella classe ufficiale «${band.label}».`,
            rows: [boundRow(t`Classi inferiori`, result.below), boundRow(t`Stessa classe`, result.sameBand), boundRow(t`Classi superiori`, result.above)],
            note: t`Elaborazione del portale: gli intervalli includono l’incertezza delle celle non pubblicate. Nessuna interpolazione dentro le classi.`
          };
        }),
        takeaway: t`Una posizione stimata senza dichiarare l’incertezza direbbe più di quanto pubblica la fonte.`
      }
    ]
  };
}

export function createTaxesCourse(data: StateAccountSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const latest = latestRow(data.series);
  const note = t`Previsioni definitive di competenza: entrate previste e spese autorizzate, non pagamenti effettivi. Perimetro del solo bilancio dello Stato.`;
  const period = t`Bilancio dello Stato ${latest.year}`;
  return {
    id: "le-mie-tasse",
    title: t`Dove vanno le mie tasse?`,
    minutes: 3,
    source: {
      label: "BDAP · MEF · Rendiconto dello Stato",
      url: "https://bdap-opendata.rgs.mef.gov.it/content/api",
      snapshot: "/data/state-account.json",
      retrievedAt: data.source.retrievedAt,
      note
    },
    steps: [
      {
        id: "entrate",
        label: t`Una cassa comune`,
        question: t`Le tasse finanziano una spesa precisa?`,
        explanation: [
          t`Le entrate tributarie finanziano il bilancio insieme ad altre entrate. Non possiamo seguire il singolo euro di IRPEF fino a una scuola o a un ospedale.`
        ],
        prompt: t`Confronta le fonti di entrata previste.`,
        visual: "bars",
        unit: "billion",
        frames: [
          {
            label: String(latest.year),
            period,
            answer: t`Le entrate tributarie previste sono ${learningNumber(billions(latest.actual.taxRevenue), "billion", copy)}.`,
            rows: [
              { label: t`Entrate tributarie`, value: billions(latest.actual.taxRevenue) },
              { label: t`Entrate extratributarie`, value: billions(latest.actual.nonTaxRevenue) },
              { label: t`Alienazioni e riscossione crediti`, value: billions(latest.actual.assetSaleRevenue) }
            ],
            note
          }
        ],
        takeaway: t`La ricevuta delle tasse è una rappresentazione delle proporzioni del bilancio, non il tracciamento di un pagamento.`
      },
      {
        id: "ricevuta",
        label: t`Le proporzioni della spesa`,
        question: t`Come si dividerebbe un importo illustrativo?`,
        explanation: [
          t`Prendiamo un importo scelto per l’esempio e lo dividiamo nelle stesse proporzioni delle spese autorizzate. Non è una stima della tua imposta.`
        ],
        prompt: t`Cambia l’importo dell’esempio.`,
        visual: "bars",
        unit: "euro",
        frames: [100, 1000].map(amount => ({
          label: learningNumber(amount, "euro", copy),
          period,
          answer: t`Questi ${learningNumber(amount, "euro", copy)} sono ripartiti secondo le quote del bilancio ${latest.year}.`,
          rows: [
            {
              label: t`Spese correnti, esclusi gli interessi`,
              value:
                latest.actual.finalSpending > 0
                  ? (amount * (latest.actual.currentSpending - latest.actual.interestSpending)) / latest.actual.finalSpending
                  : null
            },
            { label: t`Interessi`, value: latest.actual.finalSpending > 0 ? (amount * latest.actual.interestSpending) / latest.actual.finalSpending : null },
            {
              label: t`Spese in conto capitale`,
              value: latest.actual.finalSpending > 0 ? (amount * latest.actual.capitalSpending) / latest.actual.finalSpending : null
            }
          ],
          note: t`Esempio del portale, calcolato sulle spese autorizzate. Non attribuisce la tua IRPEF a una destinazione reale.`
        })),
        takeaway: t`Cambiando l’importo cambiano gli euro; le proporzioni restano quelle del bilancio scelto.`
      },
      {
        id: "perimetro",
        label: t`Il confine della ricevuta`,
        question: t`Spesa autorizzata vuol dire spesa pagata?`,
        explanation: [
          t`Il rendiconto riporta anche le previsioni definitive: quanto si poteva spendere alla fine dell’anno. Un’autorizzazione non dimostra che il pagamento sia avvenuto.`,
          t`La vista dati permette di stimare l’IRPEF; detrazioni e situazioni personali possono cambiare l’imposta effettiva.`
        ],
        prompt: t`Confronta gli anni delle autorizzazioni.`,
        visual: "bars",
        unit: "billion",
        frames: [...data.series]
          .sort((a, b) => b.year - a.year)
          .map(row => ({
            label: String(row.year),
            period: t`Bilancio dello Stato ${row.year}`,
            answer: t`Nel bilancio ${row.year} erano autorizzate spese finali per ${learningNumber(billions(row.actual.finalSpending), "billion", copy)}.`,
            rows: [
              { label: t`Spese finali autorizzate`, value: billions(row.actual.finalSpending) },
              { label: t`Entrate finali previste`, value: billions(row.actual.finalRevenue) }
            ],
            note
          })),
        takeaway: t`Tieni distinti imposta personale, quote illustrative e pagamenti effettivi dello Stato.`
      }
    ]
  };
}
