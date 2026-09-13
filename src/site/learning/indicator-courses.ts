import type { ComeVaSnapshot } from "../types.ts";
import type { CourseCopy, LearningCourse, LearningSource } from "./types.ts";
import { learningNumber } from "./model.ts";
import { must } from "../errors.ts";

function indicatorSource(data: ComeVaSnapshot, id: string, note: string): LearningSource {
  const dataset = must(
    data.source.datasets.find(item => item.id === id),
    "indicator source"
  );
  return { label: "Eurostat · " + dataset.code, url: dataset.apiUrl, snapshot: "/data/come-va.json", retrievedAt: data.source.retrievedAt, note };
}

function countryName(geo: string, copy: CourseCopy): string {
  const { t } = copy;
  return geo === "EU27_2020" ? t`Unione europea (27 paesi)` : (new Intl.DisplayNames(copy.locale, { type: "region" }).of(geo) ?? geo);
}

export function createLabourCourse(data: ComeVaSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const { labour } = data;
  const indices = labour.quarters.map((_, index) => index).reverse();
  const note = t`Occupati 15–64 anni e disoccupati 15–74 anni: serie destagionalizzate. Inattivi 15–64 anni: serie non destagionalizzata. Migliaia convertite in persone dal portale.`;
  const value = (key: "employed" | "unemployed" | "inactive", index: number): number => must(labour[key][index], "labour observation") * 1000;
  return {
    id: "lavoro",
    title: t`Come sta cambiando il lavoro in Italia?`,
    minutes: 4,
    source: indicatorSource(data, "employed", note),
    steps: [
      {
        id: "occupati",
        label: t`Chi ha un lavoro`,
        question: t`Quante persone risultano occupate?`,
        explanation: [
          t`Il conteggio degli occupati è una misura del numero di persone che lavorano. Da solo non dice quante ore lavorino, quanto guadagnino o quale contratto abbiano.`
        ],
        prompt: t`Confronta i trimestri.`,
        visual: "bars",
        unit: "people",
        frames: indices.map(index => ({
          label: must(labour.quarters[index], "quarter"),
          period: must(labour.quarters[index], "quarter"),
          answer: t`Gli occupati tra 15 e 64 anni sono ${learningNumber(value("employed", index), "people", copy)}.`,
          rows: [{ label: t`Occupati, 15–64 anni`, value: value("employed", index) }],
          note
        })),
        takeaway: t`Più occupati non implica automaticamente salari più alti o più ore lavorate.`
      },
      {
        id: "inattivi",
        label: t`Fuori dall’occupazione`,
        question: t`Chi non lavora è sempre disoccupato?`,
        explanation: [
          t`La statistica distingue disoccupati e inattivi. Per questo meno disoccupati non significa automaticamente che lo stesso numero di persone abbia trovato lavoro.`
        ],
        prompt: t`Leggi le due serie rispettando le loro diverse definizioni.`,
        visual: "bars",
        unit: "people",
        frames: indices.map(index => ({
          label: must(labour.quarters[index], "quarter"),
          period: must(labour.quarters[index], "quarter"),
          answer: t`Disoccupati 15–74 anni: ${learningNumber(value("unemployed", index), "people", copy)}. Inattivi 15–64 anni: ${learningNumber(value("inactive", index), "people", copy)}.`,
          rows: [
            { label: t`Disoccupati, 15–74 anni`, value: value("unemployed", index) },
            { label: t`Inattivi, 15–64 anni`, value: value("inactive", index) }
          ],
          note: t`Le fasce d’età e il trattamento delle stagioni sono diversi. Questi conteggi non vanno sommati agli occupati per ricavare una popolazione o un tasso.`
        })),
        takeaway: t`Controlla sempre che età, periodo e trattamento stagionale siano compatibili.`
      },
      {
        id: "variazioni",
        label: t`Cambiamento e cause`,
        question: t`Possiamo attribuire ogni cambiamento al governo?`,
        explanation: [
          t`La variazione durante un governo descrive quando è accaduto qualcosa. Non dimostra chi l’abbia causato: contano anche ciclo economico, demografia e shock esterni.`
        ],
        prompt: t`Confronta gli occupati con lo stesso trimestre dell’anno precedente.`,
        visual: "bars",
        unit: "people",
        frames: indices.flatMap(index => {
          const quarter = must(labour.quarters[index], "quarter");
          const previous = String(Number(quarter.slice(0, 4)) - 1) + quarter.slice(4);
          const before = labour.quarters.indexOf(previous);
          if (before < 0) return [];
          const delta = value("employed", index) - value("employed", before);
          return [
            {
              label: quarter,
              period: t`Da ${previous} a ${quarter}`,
              answer: t`Variazione degli occupati: ${learningNumber(delta, "people", copy)}.`,
              rows: [{ label: t`Occupati in più o in meno`, value: delta }],
              note: t`Differenza calcolata dal portale tra due osservazioni. È un confronto temporale, non una stima dell’effetto causale di un governo.`
            }
          ];
        }),
        takeaway: t`“È accaduto durante” e “è accaduto grazie a” sono affermazioni diverse.`
      }
    ]
  };
}

export function createGrowthCourse(data: ComeVaSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const { gdp } = data;
  const geos = ["IT", "EU27_2020", "FR", "DE", "ES"] as const;
  const indices = gdp.quarters
    .map((_, index) => index)
    .filter(index => geos.every(geo => gdp.series[geo]?.[index] != null))
    .reverse();
  const value = (geo: string, index: number): number | null => gdp.series[geo]?.[index] ?? null;
  const note = t`Indice Eurostat del PIL a prezzi costanti, corretto per stagionalità e calendario. Media del 2015 = 100. I periodi sono comuni ai paesi mostrati.`;
  return {
    id: "crescita",
    title: t`L’Italia cresce meno degli altri?`,
    minutes: 4,
    source: indicatorSource(data, "gdp", note),
    steps: [
      {
        id: "indice",
        label: t`Che cosa misura 100`,
        question: t`Che cosa significa un indice del PIL?`,
        explanation: [
          t`Il PIL, prodotto interno lordo, misura il valore della produzione. Questo indice rimuove l’effetto dei prezzi: il livello medio del 2015 è fissato a 100.`
        ],
        prompt: t`Confronta un trimestre con il riferimento del 2015.`,
        visual: "bars",
        unit: "index",
        frames: indices.map(index => ({
          label: must(gdp.quarters[index], "GDP quarter"),
          period: must(gdp.quarters[index], "GDP quarter"),
          answer: t`L’indice del PIL italiano è ${learningNumber(value("IT", index), "index", copy)}, con 2015 = 100.`,
          rows: [
            { label: t`Italia, trimestre selezionato`, value: value("IT", index) },
            { label: t`Media 2015`, value: 100 }
          ],
          note
        })),
        takeaway: t`Un indice sopra 100 indica un volume di produzione superiore al riferimento, non un tasso di crescita del 100%.`
      },
      {
        id: "confronto",
        label: t`Partire dallo stesso punto`,
        question: t`Chi è cresciuto di più rispetto al 2015?`,
        explanation: [
          t`Ogni paese parte da 100 nel proprio 2015. Confrontare gli indici mostra il percorso relativo, non quale economia produca più euro in totale.`
        ],
        prompt: t`Scegli lo stesso trimestre per tutti i paesi.`,
        visual: "bars",
        unit: "index",
        frames: indices.map(index => ({
          label: must(gdp.quarters[index], "GDP quarter"),
          period: must(gdp.quarters[index], "GDP quarter"),
          answer: t`Italia: ${learningNumber(value("IT", index), "index", copy)}. Unione europea: ${learningNumber(value("EU27_2020", index), "index", copy)}. Per entrambi 2015 = 100.`,
          rows: geos.map(geo => ({ label: countryName(geo, copy), value: value(geo, index) })),
          note
        })),
        takeaway: t`Lo stesso punto di partenza permette di confrontare i percorsi di crescita, non la ricchezza assoluta.`
      },
      {
        id: "variazione",
        label: t`Dall’indice alla variazione`,
        question: t`Quanta crescita c’è dietro l’indice?`,
        explanation: [
          t`Con una base pari a 100, un indice 110 corrisponde al 10% in più rispetto alla base. È un esempio aritmetico: le barre mostrano il calcolo sui dati reali.`
        ],
        prompt: t`Leggi la variazione rispetto al livello medio del 2015.`,
        visual: "bars",
        unit: "percent",
        frames: indices.map(index => ({
          label: must(gdp.quarters[index], "GDP quarter"),
          period: must(gdp.quarters[index], "GDP quarter"),
          answer: t`La variazione italiana rispetto al 2015 è ${learningNumber(value("IT", index) === null ? null : must(value("IT", index), "GDP value") - 100, "percent", copy)}.`,
          rows: geos.map(geo => ({ label: countryName(geo, copy), value: value(geo, index) === null ? null : must(value(geo, index), "GDP value") - 100 })),
          note: t`Elaborazione del portale: (indice / 100 − 1) × 100. Non è la crescita rispetto al trimestre precedente né una misura del benessere personale.`
        })),
        takeaway: t`Una variazione ha senso soltanto se è chiaro rispetto a quale periodo viene calcolata.`
      }
    ]
  };
}

export function createTaxBurdenCourse(data: ComeVaSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const { taxes } = data;
  const geos = ["IT", "EU27_2020", "FR", "DE", "ES"] as const;
  const indices = taxes.years
    .map((_, index) => index)
    .filter(index => geos.every(geo => taxes.series[geo]?.[index] != null))
    .reverse();
  const value = (geo: string, index: number): number | null => taxes.series[geo]?.[index] ?? null;
  const note = t`Tasse e contributi sociali delle amministrazioni pubbliche in rapporto al PIL, definizione Eurostat. Non è l’aliquota sul reddito di una persona.`;
  return {
    id: "pressione-fiscale",
    title: t`Quanto pesano tasse e contributi sull’economia?`,
    minutes: 4,
    source: indicatorSource(data, "taxes", note),
    steps: [
      {
        id: "rapporto",
        label: t`Il denominatore è il PIL`,
        question: t`La pressione fiscale è la tua aliquota?`,
        explanation: [
          t`La pressione fiscale confronta il totale di tasse e contributi con il PIL. Non significa che ogni persona versi quella percentuale del proprio reddito.`
        ],
        prompt: t`Leggi il rapporto nei diversi anni.`,
        visual: "bars",
        unit: "percent",
        frames: indices.map(index => ({
          label: must(taxes.years[index], "tax year"),
          period: must(taxes.years[index], "tax year"),
          answer: t`In Italia tasse e contributi valgono il ${learningNumber(value("IT", index), "percent", copy)} del PIL.`,
          rows: [{ label: t`Tasse e contributi / PIL`, value: value("IT", index) }],
          note
        })),
        takeaway: t`Un indicatore aggregato dell’economia non descrive il carico fiscale di ogni contribuente.`
      },
      {
        id: "paesi",
        label: t`La stessa definizione`,
        question: t`Come cambia il rapporto tra i paesi?`,
        explanation: [
          t`Il confronto richiede anno e definizione comuni. Le differenze non misurano da sole qualità dei servizi, equità del sistema o evasione.`
        ],
        prompt: t`Confronta un anno disponibile per tutti.`,
        visual: "bars",
        unit: "percent",
        frames: indices.map(index => ({
          label: must(taxes.years[index], "tax year"),
          period: must(taxes.years[index], "tax year"),
          answer: t`Italia: ${learningNumber(value("IT", index), "percent", copy)}. Unione europea: ${learningNumber(value("EU27_2020", index), "percent", copy)}.`,
          rows: geos.map(geo => ({ label: countryName(geo, copy), value: value(geo, index) })),
          note
        })),
        takeaway: t`“Più alto” descrive un valore. Non basta per dire “migliore” o “peggiore”.`
      },
      {
        id: "punti",
        label: t`Variazioni in punti`,
        question: t`Un punto percentuale è l’uno per cento?`,
        explanation: [
          t`Da 40% a 41% l’aumento è di un punto percentuale. L’esempio chiarisce l’unità; le barre mostrano le differenze reali tra anni consecutivi.`,
          t`Il rapporto può cambiare per il gettito o per il PIL. La coincidenza con un governo non prova un effetto causale.`
        ],
        prompt: t`Confronta con l’anno precedente.`,
        visual: "bars",
        unit: "points",
        frames: indices.flatMap(index => {
          const year = must(taxes.years[index], "tax year");
          const previous = String(Number(year) - 1);
          const before = taxes.years.indexOf(previous);
          const current = value("IT", index);
          const start = value("IT", before);
          if (before < 0 || current === null || start === null) return [];
          const delta = current - start;
          return [
            {
              label: year,
              period: t`Da ${previous} a ${year}`,
              answer: t`La pressione fiscale italiana cambia di ${learningNumber(delta, "points", copy)}.`,
              rows: [{ label: t`Variazione rispetto all’anno precedente`, value: delta }],
              note: t`Differenza calcolata dal portale in punti percentuali. Non è una variazione percentuale relativa né una misura dell’effetto di una legge.`
            }
          ];
        }),
        takeaway: t`Distingui il livello del rapporto, la differenza in punti e le cause del cambiamento.`
      }
    ]
  };
}
