import type { EuropeMetric, EuropeSnapshot, TerritorialAccountsSnapshot } from "../types.ts";
import type { CourseCopy, LearningCourse, LearningRow } from "./types.ts";
import { availableYears, observation, type EuropeDisplayUnit } from "../europe-model.ts";
import { lastValue, learningNumber, qualityNote } from "./model.ts";
import { must } from "../errors.ts";

export function createEuropeCourse(data: EuropeSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const geos = ["IT", "FR", "DE", "ES"] as const;
  const names = new Intl.DisplayNames(copy.locale, { type: "region" });
  const name = (geo: string): string => names.of(geo) ?? geo;
  const gdpYears = availableYears(data, "GF07", "gdp", geos);
  const perCapitaYears = availableYears(data, "GF07", "perCapita", geos);
  const years = gdpYears.filter(year => perCapitaYears.includes(year)).sort((a, b) => b - a);
  const latestYear = must(years[0], "common European health year");
  const row = (label: string, metric: EuropeMetric, unit: EuropeDisplayUnit, geo: string, year: number): LearningRow => {
    const point = observation(data, metric, unit, geo, year);
    return { label, value: point.value, quality: qualityNote([point.flag], copy) };
  };
  const note = t`Eurostat, spesa delle amministrazioni pubbliche per funzione COFOG. Sono confrontati periodi disponibili per tutti i paesi mostrati.`;
  return {
    id: "europa",
    title: t`Come si confronta l’Italia con gli altri paesi?`,
    minutes: 4,
    source: {
      label: "Eurostat · COFOG",
      url: "https://ec.europa.eu/eurostat/databrowser/view/gov_10a_exp/default/table",
      snapshot: "/data/europe.json",
      retrievedAt: data.source.retrievedAt,
      note
    },
    steps: [
      {
        id: "pil",
        label: t`La stessa misura`,
        question: t`Quanto pesa la sanità pubblica nell’economia?`,
        explanation: [t`Confrontare i soli euro favorisce i paesi più grandi. La quota sul PIL mette la spesa in relazione con la dimensione dell’economia.`],
        prompt: t`Scegli un anno comune ai quattro paesi.`,
        visual: "bars",
        unit: "percent",
        frames: years.map(year => ({
          label: String(year),
          period: String(year),
          answer: t`In Italia la sanità pubblica (GF07) vale il ${learningNumber(observation(data, "GF07", "gdp", "IT", year).value, "percent", copy)} del PIL.`,
          rows: geos.map(geo => row(name(geo), "GF07", "gdp", geo, year)),
          note
        })),
        takeaway: t`Una percentuale del PIL è un rapporto con l’economia, non la quota del bilancio destinata alla sanità.`
      },
      {
        id: "abitanti",
        label: t`Cambia il denominatore`,
        question: t`E quanto vale per abitante?`,
        explanation: [
          t`Dividere la spesa per gli abitanti risponde a un’altra domanda. È una media: non è la somma ricevuta da ogni persona e non corregge le differenze del costo della vita.`
        ],
        prompt: t`Guarda gli stessi anni e gli stessi paesi in euro per abitante.`,
        visual: "bars",
        unit: "euro",
        frames: years.map(year => ({
          label: String(year),
          period: String(year),
          answer: t`La spesa sanitaria pubblica italiana per abitante è ${learningNumber(observation(data, "GF07", "perCapita", "IT", year).value, "euro", copy)}.`,
          rows: geos.map(geo => row(name(geo), "GF07", "perCapita", geo, year)),
          note: t`Calcolo del portale: spesa pubblica per sanità divisa per la popolazione media dello stesso anno. Euro nominali, non a parità di potere d’acquisto.`
        })),
        takeaway: t`Il paese in cima può cambiare se cambi il denominatore. La domanda deve guidare la scelta della misura.`
      },
      {
        id: "priorita",
        label: t`Spesa e risultati`,
        question: t`Più spesa significa servizi migliori?`,
        explanation: [
          t`Questi conti misurano quanto si spende, non tempi di attesa, risultati scolastici o qualità dei servizi. Le funzioni COFOG descrivono la destinazione della spesa.`
        ],
        prompt: t`Scegli un paese e confronta tre funzioni del suo bilancio.`,
        visual: "bars",
        unit: "percent",
        frames: geos.map(geo => ({
          label: name(geo),
          period: String(latestYear),
          answer: t`Queste sono tre quote della spesa pubblica di ${name(geo)}. Non sono una classifica della qualità dei servizi.`,
          rows: [
            row(t`Sanità (GF07)`, "GF07", "spending", geo, latestYear),
            row(t`Istruzione (GF09)`, "GF09", "spending", geo, latestYear),
            row(t`Protezione sociale (GF10)`, "GF10", "spending", geo, latestYear)
          ],
          note: t`Quote sul totale della spesa pubblica, non sul PIL. Tre funzioni selezionate, non l’intero bilancio. Le voci mancanti restano non pubblicate.`
        })),
        takeaway: t`Per giudicare i risultati dei servizi occorrono anche indicatori che questi conti non misurano.`
      }
    ]
  };
}

export function createRegionsCourse(data: TerritorialAccountsSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const years = [...data.years].sort((a, b) => b - a);
  const lastYear = lastValue(data.years);
  const lastIndex = data.years.indexOf(lastYear);
  const note = t`CPT: settore PA consolidato, escluse le imprese pubbliche. Milioni di euro della fonte convertiti in miliardi dal portale. Valori nominali. Trento e Bolzano sono considerati separatamente.`;
  const residual = (region: (typeof data.regions)[number], index: number): number =>
    (must(region.revenue.total[index], "regional revenue") - must(region.spending.total[index], "regional spending")) / 1000;
  return {
    id: "regioni",
    title: t`Quali regioni versano più di quanto ricevono?`,
    minutes: 4,
    source: {
      label: "Conti Pubblici Territoriali · Presidenza del Consiglio",
      url: data.source.catalogUrl,
      snapshot: "/data/territorial-accounts.json",
      retrievedAt: data.source.retrievedAt,
      note
    },
    steps: [
      {
        id: "residuo",
        label: t`Entrate meno spese`,
        question: t`Che cosa significa residuo fiscale?`,
        explanation: [
          t`Il residuo fiscale è la differenza tra entrate e spese pubbliche attribuite a un territorio. Un valore positivo indica più entrate che spese; non è un giudizio sul territorio.`
        ],
        prompt: t`Cambia anno per confrontare quattro esempi agli estremi.`,
        visual: "bars",
        unit: "billion",
        frames: years.map(year => {
          const index = data.years.indexOf(year);
          const ranked = [...data.regions].sort((a, b) => residual(b, index) - residual(a, index));
          const examples = [...ranked.slice(0, 2), ...ranked.slice(-2)];
          const positive = ranked.filter(region => residual(region, index) > 0).length;
          return {
            label: String(year),
            period: String(year),
            answer: t`I territori con entrate superiori alle spese sono ${positive} su ${data.regions.length}.`,
            rows: examples.map(region => ({ label: region.name, value: residual(region, index) })),
            note: t`Elaborazione del portale: residuo = entrate meno spese. Sono mostrate le due differenze più alte e le due più basse; tutte le regioni sono nella vista dati. Nessuna percentuale su saldi che cambiano segno.`
          };
        }),
        takeaway: t`Il segno del saldo dice quale flusso prevale, non se una regione sia migliore di un’altra.`
      },
      {
        id: "flussi",
        label: t`Dietro la differenza`,
        question: t`Che cosa nasconde un saldo?`,
        explanation: [
          t`Lo stesso saldo può nascere da flussi molto diversi. Guardare entrate e spese separatamente evita di confondere il saldo con tutto ciò che si versa o si riceve.`
        ],
        prompt: t`Scegli una regione.`,
        visual: "bars",
        unit: "billion",
        frames: data.regions.map(region => ({
          label: region.name,
          period: String(lastYear),
          answer: t`Per ${region.name} il residuo è ${learningNumber(residual(region, lastIndex), "billion", copy)}.`,
          rows: [
            { label: t`Entrate pubbliche`, value: must(region.revenue.total[lastIndex], "regional revenue") / 1000 },
            { label: t`Spese pubbliche`, value: must(region.spending.total[lastIndex], "regional spending") / 1000 }
          ],
          note
        })),
        takeaway: t`Un confronto tra importi totali risente anche delle dimensioni e del numero di abitanti dei territori.`
      },
      {
        id: "amministrazioni",
        label: t`Chi spende nel territorio`,
        question: t`È tutta spesa del governo regionale?`,
        explanation: [
          t`La spesa attribuita a un territorio comprende amministrazioni centrali, regionali e locali. Non coincide con il bilancio dell’ente Regione né con ciò che decide il suo presidente.`
        ],
        prompt: t`Confronta i livelli di amministrazione per una regione.`,
        visual: "bars",
        unit: "billion",
        frames: data.regions.map(region => ({
          label: region.name,
          period: String(lastYear),
          answer: t`In ${region.name}, le amministrazioni centrali spendono ${learningNumber(must(region.spending.central[lastIndex], "central spending") / 1000, "billion", copy)}.`,
          rows: [
            { label: t`Amministrazioni centrali`, value: must(region.spending.central[lastIndex], "central spending") / 1000 },
            { label: t`Amministrazioni regionali`, value: must(region.spending.regional[lastIndex], "regional spending") / 1000 },
            { label: t`Amministrazioni locali`, value: must(region.spending.local[lastIndex], "local spending") / 1000 }
          ],
          note
        })),
        takeaway: t`“Spesa in una regione” e “spesa della Regione” descrivono perimetri diversi.`
      }
    ]
  };
}
