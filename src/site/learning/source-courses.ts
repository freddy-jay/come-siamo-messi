import type { CatalogSnapshot } from "../types.ts";
import type { CourseCopy, LearningCourse } from "./types.ts";
import { learningNumber } from "./model.ts";

export function createSourcesCourse(data: CatalogSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const period = t`Snapshot acquisito il ${new Intl.DateTimeFormat(copy.locale).format(new Date(data.source.retrievedAt))}`;
  const note = t`Il catalogo elenca le pubblicazioni BDAP. Raggruppamenti, temi di consultazione e copertura sono elaborazioni del portale, non nuove misure economiche.`;
  return {
    id: "catalogo",
    title: t`Come si leggono e si verificano le fonti?`,
    minutes: 3,
    source: {
      label: "BDAP · MEF · Catalogo open data",
      url: data.source.documentationUrl,
      snapshot: "/data/catalog.json",
      retrievedAt: data.source.retrievedAt,
      note
    },
    steps: [
      {
        id: "pubblicazioni",
        label: t`Una misura, più pubblicazioni`,
        question: t`Ogni pubblicazione è un tema diverso?`,
        explanation: [
          t`Lo stesso prodotto può essere pubblicato per anni o territori diversi. Le famiglie del catalogo raggruppano queste pubblicazioni per rendere più facile trovarle.`
        ],
        prompt: t`Distingui il numero di pubblicazioni dal numero di famiglie.`,
        visual: "bars",
        unit: "count",
        frames: [
          {
            label: t`Catalogo completo`,
            period,
            answer: t`Il catalogo contiene ${learningNumber(data.stats.totalDatasets, "count", copy)} pubblicazioni, raggruppate in ${learningNumber(data.stats.totalFamilies, "count", copy)} famiglie.`,
            rows: [
              { label: t`Pubblicazioni`, value: data.stats.totalDatasets },
              { label: t`Famiglie di pubblicazioni`, value: data.stats.totalFamilies }
            ],
            note
          }
        ],
        takeaway: t`Contare i file non basta per sapere quanti fenomeni diversi descrivono.`
      },
      {
        id: "temi",
        label: t`Trovare la fonte giusta`,
        question: t`Da quale tema cominciare?`,
        explanation: [
          t`Un tema aiuta a restringere il catalogo. Prima di usare un file, controlla comunque il titolo ufficiale, l’unità, il periodo e il perimetro della misura.`
        ],
        prompt: t`Scegli un tema del catalogo.`,
        visual: "bars",
        unit: "count",
        frames: data.stats.themes.map(theme => ({
          label: copy.dataLabel?.(theme.name) ?? theme.name,
          period,
          answer: t`Nel tema «${copy.dataLabel?.(theme.name) ?? theme.name}» il catalogo raccoglie ${learningNumber(theme.count, "count", copy)} pubblicazioni.`,
          rows: [
            { label: t`Pubblicazioni del tema`, value: theme.count },
            { label: t`Famiglie del tema`, value: data.families.filter(family => family.theme === theme.name).length }
          ],
          note: t`Classificazione del catalogo normalizzata dal portale. I titoli ufficiali e i file originali sono accessibili nella vista dati.`
        })),
        takeaway: t`Il tema è un punto di partenza, non una garanzia che due tabelle siano confrontabili.`
      },
      {
        id: "copertura",
        label: t`Quando un dato manca`,
        question: t`Un dato assente vuol dire zero?`,
        explanation: [
          t`Un dato può non essere pubblicato, non essere indicizzato o avere un perimetro diverso. Nessuna di queste condizioni permette di trasformarlo in uno zero.`
        ],
        prompt: t`Controlla la copertura della ricerca nel catalogo.`,
        visual: "bars",
        unit: "count",
        frames: [
          {
            label: t`Copertura dello snapshot`,
            period,
            answer: t`Gli identificativi non indicizzati sono ${learningNumber(data.quality.unindexedIdentifiers, "count", copy)}.`,
            rows: [
              { label: t`Identificativi nell’API`, value: data.quality.apiIdentifierCount },
              { label: t`Pubblicazioni ricercabili`, value: data.quality.searchableDatasetCount },
              { label: t`Identificativi non indicizzati`, value: data.quality.unindexedIdentifiers }
            ],
            note: t`Controllo di copertura del portale sull’API BDAP. Non misura dati economici mancanti dentro i singoli file.`
          }
        ],
        takeaway: t`Verificare una fonte significa controllare anche ciò che non sappiamo, non solo ciò che possiamo contare.`
      }
    ]
  };
}
