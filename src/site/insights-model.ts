// Il modello puro di /in-un-grafico: sette fatti dei conti pubblici, uno per scheda, ognuno con la
// frase che fa da titolo, il grafico che mostra solo quel fatto, la didascalia, il metodo, la tabella
// e la fonte. Ogni cifra si calcola qui dagli snapshot di public/data/, mai a mano: la pagina
// (in-un-grafico.ts) disegna quello che esce da qui, scripts/build-leads.ts scrive titoli e
// didascalie nell'HTML con le stesse funzioni, e test/insights.test.ts rifà i conti sugli snapshot.
//
// Niente DOM e niente colori, come gli altri modelli: t e la località arrivano da chi chiama, così
// lo leggono il browser, Node e i test. Le funzioni che servono già alle pagine di dettaglio
// (la classifica europea, il rapporto occupati/pensionati, il residuo delle regioni, le classi di
// reddito) si riusano: la scheda dice la stessa cifra della pagina a cui porta.
import { must } from "./errors.ts";
import { countryName, defaultEuropeChoice } from "./europe-lead.ts";
import { observation, ranking } from "./europe-model.ts";
import { decodeEuropeSnapshot } from "./europe-wire.ts";
import { nationalBounds, type CountBounds } from "./income-model.ts";
import { billions, moneyFormatters, percentArticle, personRound, wealthPeriodLabel, workersRatioFormat } from "./leads.ts";
import { workersRatio } from "./pensions-model.ts";
import { billionsLabel, rankByResidual, residualLabel } from "./regioni-model.ts";
import { numberFormat } from "./text.ts";
import type {
  ComeVaSnapshot,
  EuropeWireSnapshot,
  IncomeSnapshot,
  PensionsSnapshot,
  StateAccountRow,
  StateAccountSnapshot,
  TerritorialAccountsSnapshot,
  Translate,
  WealthSnapshot
} from "./types.ts";

// Le sette schede, nell'ordine della pagina: le prime tre in vista, le altre quattro dietro «Altri
// quattro fatti» (D38: al massimo tre schede in vista).
export const INSIGHT_IDS = ["interest", "growth", "debtRank", "workers", "income", "wealth", "regions"] as const;
export type InsightId = (typeof INSIGHT_IDS)[number];

// Il ruolo di una barra o di una linea: la risposta in primario, il contesto in grigio (D38).
export type InsightRole = "answer" | "context";

// Una barra dell'elenco: nome, cifra già scritta e valore per la lunghezza.
export interface InsightBar {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly figure: string;
  readonly role: InsightRole;
}

// Una linea nel tempo: i valori per ogni categoria dell'asse (null dove la fonte non pubblica) e
// l'etichetta scritta alla fine della linea.
export interface InsightLine {
  readonly key: string;
  readonly label: string;
  readonly values: readonly (number | null)[];
  readonly role: InsightRole;
  readonly endLabel: string;
  // L'etichetta del primo punto, quando il fatto confronta l'inizio con la fine (null se non serve).
  readonly startLabel: string | null;
}

// Una colonna della classifica a colonne (i territori sopra e sotto lo zero).
export interface InsightColumn {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly figure: string;
  readonly role: InsightRole;
  // Le colonne che portano il nome scritto sul grafico: la prima e l'ultima della classifica.
  readonly named: boolean;
}

// La forma del grafico: un insieme chiuso, che la pagina disegna con uno switch esaustivo.
export type InsightChart =
  | { readonly kind: "bars"; readonly bars: readonly InsightBar[]; readonly scale: number }
  | {
      readonly kind: "lines";
      readonly categories: readonly string[];
      readonly axisLabels: readonly string[];
      // Il nome di ogni punto nel tooltip («T2 2026», «1° trimestre 2026») e l'unità dei valori.
      readonly pointLabels: readonly string[];
      readonly suffix: string;
      // L'unità scritta una volta in cima all'asse dei valori («indice», «%»): le tacche sono nude.
      readonly unit: string;
      readonly lines: readonly InsightLine[];
      // Un indice può adattare l'asse; una quota parte da zero (04, regole di codifica).
      readonly zeroBased: boolean;
    }
  | { readonly kind: "columns"; readonly columns: readonly InsightColumn[] };

export interface InsightTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

// La riga della fonte: testo prima dei codici, i codici con il loro indirizzo, la data.
export interface InsightSourceLink {
  readonly code: string;
  readonly url: string;
}

export interface InsightSource {
  readonly label: string;
  readonly links: readonly InsightSourceLink[];
  readonly date: string;
}

export interface Insight {
  readonly id: InsightId;
  readonly title: string;
  readonly caption: string;
  readonly ariaLabel: string;
  readonly chart: InsightChart;
  readonly method: readonly string[];
  readonly table: InsightTable | null;
  readonly source: InsightSource;
}

// --- formati -----------------------------------------------------------------------------------
const lang = (locale: string): string => locale.slice(0, 2);
const tenths = (locale: string) => numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percentOne = (locale: string, value: number): string => `${tenths(locale).format(value)}%`;
// Una variazione con il segno vero: «+12,3%», «−1,2%» (numberFormat scrive il meno tipografico).
const signedPercent = (locale: string, value: number): string =>
  `${numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(value)}%`;
// «del 12,3%», «dell’8%», «dello 0,9%»: la preposizione segue l'articolo che percentArticle sceglie
// dalla pronuncia del numero. In inglese l'articolo non c'è, e la preposizione sta nella traduzione.
function ofArticle(locale: string, value: number): string {
  switch (percentArticle(lang(locale), value)) {
    case "il ":
      return "del ";
    case "l’":
      return "dell’";
    case "lo ":
      return "dello ";
    default:
      return "";
  }
}

// La data di un aggiornamento («14 luglio 2026»): le fonti la scrivono con l'ora o senza, si legge il giorno.
function longDate(locale: string, stamp: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${stamp.slice(0, 10)}T00:00:00Z`)
  );
}

// --- 1. Interessi contro scuola e università (BDAP, rendiconto dello Stato) ---------------------
// Le missioni della spesa finale: la stessa somma di stateMissions (app/budget.ts), sui due gruppi
// della spesa finale, corrente e in conto capitale. Il rimborso dei prestiti non ne fa parte.
export function missionTotal(row: StateAccountRow, code: string): number {
  let total = 0;
  for (const group of [row.deepDetails.currentSpending, row.deepDetails.capitalSpending]) {
    for (const items of Object.values(group)) for (const item of items) if (item.code === code) total += item.value;
  }
  return total;
}

export interface InterestFigures {
  readonly year: number;
  readonly interest: number;
  readonly debtMission: number;
  // Il macroaggregato 7 «Oneri del debito pubblico» della spesa corrente: la cifra che la home mostra
  // come «Interessi e oneri sul debito» (null se l'anno non lo pubblica).
  readonly charges: number | null;
  readonly school: number;
  readonly university: number;
  readonly education: number;
}

// L'ultimo anno del rendiconto con la spesa per interessi e le missioni 022 e 023 pubblicate. Un anno
// con gli interessi ma senza il dettaglio per missione (deepDetails vuoto) non conta: prima vinceva
// lui, la funzione restituiva null e sparivano la frase d'apertura e la prima scheda.
export function interestFigures(data: StateAccountSnapshot): InterestFigures | null {
  const row = data.series
    .filter(
      item =>
        Number.isFinite(item.actual.interestSpending) && item.actual.interestSpending > 0 && missionTotal(item, "022") > 0 && missionTotal(item, "023") > 0
    )
    .at(-1);
  if (!row) return null;
  const school = missionTotal(row, "022"),
    university = missionTotal(row, "023");
  // Il fatto è «più che per scuola e università»: se un giorno non fosse più vero, la scheda non si
  // scrive (build-leads si ferma) invece di dire una cosa falsa.
  if (row.actual.interestSpending <= school + university) return null;
  const charges = row.details.currentSpending.find(item => item.code === "7")?.value;
  return {
    year: row.year,
    interest: row.actual.interestSpending,
    debtMission: missionTotal(row, "034"),
    charges: charges !== undefined && Number.isFinite(charges) ? charges : null,
    school,
    university,
    education: school + university
  };
}

function datasetOf(data: StateAccountSnapshot, role: string): InsightSourceLink | null {
  const dataset = data.source.datasets.find(item => item.role === role);
  return dataset ? { code: dataset.code, url: dataset.apiUrl } : null;
}

// La frase d'apertura della pagina: la risposta alla domanda del titolo con il primo fatto.
export function insightsLead(t: Translate, locale: string, data: StateAccountSnapshot): string | null {
  const figures = interestFigures(data);
  if (!figures) return null;
  const money = moneyFormatters(locale);
  return t`Per esempio che nel ${figures.year} il bilancio dello Stato ha autorizzato più spesa per gli interessi sul debito (${billions(t, money, figures.interest)}) che per scuola e università insieme (${billions(t, money, figures.education)}).`;
}

export function interestInsight(t: Translate, locale: string, data: StateAccountSnapshot): Insight | null {
  const figures = interestFigures(data);
  const saldi = datasetOf(data, "actual"),
    missions = datasetOf(data, "spending-deep");
  if (!figures || !saldi || !missions) return null;
  const money = moneyFormatters(locale);
  const amount = (value: number): string => billions(t, money, value);
  const updated = data.source.datasets.find(item => item.role === "spending-deep")?.updated ?? data.source.retrievedAt;
  return {
    id: "interest",
    title: t`Interessi sul debito: ${amount(figures.interest)} nel ${figures.year}, più di quanto lo Stato autorizza per scuola e università`,
    caption: t`Spese autorizzate nel rendiconto ${figures.year} dello Stato, non pagamenti. Scuola e università sono le missioni 022 e 023, sommate dal portale.`,
    ariaLabel: t`Spese autorizzate dal bilancio dello Stato nel ${figures.year}: interessi sul debito ${amount(figures.interest)}, scuola e università ${amount(figures.education)}.`,
    chart: {
      kind: "bars",
      scale: Math.max(figures.interest, figures.education),
      bars: [
        { key: "interest", label: t`Interessi sul debito`, value: figures.interest, figure: amount(figures.interest), role: "answer" },
        { key: "education", label: t`Scuola e università`, value: figures.education, figure: amount(figures.education), role: "context" }
      ]
    },
    method: [
      t`Interessi: la riga «Spese per Interessi» dei saldi del rendiconto, cioè tutti gli interessi che il bilancio dello Stato autorizza nell’anno. Dentro la sola missione 034 «Debito pubblico» sono ${amount(figures.debtMission)}.`,
      t`Scuola: missione 022 «Istruzione scolastica», ${amount(figures.school)}. Università: missione 023 «Istruzione universitaria e formazione post-universitaria», ${amount(figures.university)}. La somma delle due è un calcolo del portale.`,
      t`Sono previsioni definitive di competenza: quanto il bilancio autorizza a spendere nell’anno, non quanto è stato pagato.`,
      ...(figures.charges === null
        ? []
        : [
            t`Nella home «Interessi e oneri sul debito» del ${figures.year} vale ${amount(figures.charges)}: è la voce «Oneri del debito pubblico» della spesa corrente, mentre qui c’è la riga «Spese per Interessi» dei saldi. Sono due tabelle dello stesso rendiconto che classificano le voci in modo diverso, tutte e due previsioni definitive del ${figures.year}.`
          ])
    ],
    table: null,
    source: { label: t`BDAP, rendiconto dello Stato`, links: [saldi, missions], date: t`aggiornato il ${longDate(locale, updated)}` }
  };
}

// --- 2. Il PIL dal 2000, Italia e UE-27 (Eurostat) ---------------------------------------------
export interface GrowthFigures {
  readonly start: string;
  readonly end: string;
  readonly endIndex: number;
  readonly italy: number;
  readonly eu: number;
}

const GROWTH_GEOS = ["IT", "EU27_2020"] as const;

// Dal primo trimestre della serie all'ultimo che Italia e UE-27 hanno tutti e due: la crescita è il
// rapporto fra quel trimestre e il primo, meno uno.
export function growthFigures(data: ComeVaSnapshot): GrowthFigures | null {
  const [italy, eu] = GROWTH_GEOS.map(geo => data.gdp.series[geo] ?? []);
  const start = data.gdp.quarters[0];
  const italyBase = italy?.[0],
    euBase = eu?.[0];
  if (!italy || !eu || start === undefined || italyBase == null || euBase == null || italyBase <= 0 || euBase <= 0) return null;
  let endIndex = -1;
  for (let index = data.gdp.quarters.length - 1; index > 0; index -= 1) {
    if (italy[index] != null && eu[index] != null) {
      endIndex = index;
      break;
    }
  }
  const italyEnd = italy[endIndex],
    euEnd = eu[endIndex],
    end = data.gdp.quarters[endIndex];
  if (endIndex < 1 || italyEnd == null || euEnd == null || end === undefined) return null;
  return { start, end, endIndex, italy: (italyEnd / italyBase - 1) * 100, eu: (euEnd / euBase - 1) * 100 };
}

// «2026-Q2» scritto come sulle pagine di /crescita: «T2 2026».
function quarterLabel(t: Translate, quarter: string): string {
  const [year, part] = quarter.split("-Q");
  return year !== undefined && part !== undefined ? t`T${part} ${year}` : quarter;
}

export function growthInsight(t: Translate, locale: string, data: ComeVaSnapshot): Insight | null {
  const figures = growthFigures(data);
  const dataset = data.source.datasets.find(item => item.id === "gdp");
  if (!figures || !dataset) return null;
  const startYear = figures.start.slice(0, 4);
  const quarters = data.gdp.quarters.slice(0, figures.endIndex + 1);
  // Le due serie riportate a 100 nel primo trimestre: un calcolo del portale, dichiarato nella didascalia.
  const rebased = (geo: string): readonly (number | null)[] => {
    const values = data.gdp.series[geo] ?? [];
    const base = must(values[0], `primo trimestre del PIL ${geo}`);
    return quarters.map((_, index) => {
      const value = values[index];
      return value == null ? null : (value / base) * 100;
    });
  };
  const index = (value: number): string => tenths(locale).format(100 + value);
  const from = quarterLabel(t, figures.start),
    to = quarterLabel(t, figures.end);
  const years = [...new Set(quarters.map(quarter => quarter.slice(0, 4)))];
  // La tabella: per ogni anno l'ultimo trimestre pubblicato, dal più recente.
  const lastOfYear = years
    .map(year => quarters.reduce((last, quarter, position) => (quarter.startsWith(year) ? position : last), -1))
    .filter(position => position >= 0)
    .reverse();
  const italy = rebased("IT"),
    eu = rebased("EU27_2020");
  const cell = (values: readonly (number | null)[], position: number): string => {
    const value = values[position];
    return value == null ? t`n.d.` : tenths(locale).format(value);
  };
  return {
    id: "growth",
    title:
      figures.italy > 0 && figures.eu > 0
        ? t`Dal ${startYear} il PIL italiano è cresciuto ${ofArticle(locale, figures.italy)}${percentOne(locale, figures.italy)}, quello dell’UE ${ofArticle(locale, figures.eu)}${percentOne(locale, figures.eu)}`
        : t`Dal ${startYear} il PIL italiano è cambiato di ${signedPercent(locale, figures.italy)}, quello dell’UE di ${signedPercent(locale, figures.eu)}`,
    caption: t`PIL in volume (al netto dei prezzi), ${from} = 100: calcolo del portale sull’indice Eurostat, fino al ${to}. Tratteggiata la UE-27.`,
    ariaLabel: t`PIL in volume dal ${from} al ${to}, ${from} uguale a 100: Italia ${index(figures.italy)}, UE-27 ${index(figures.eu)}. I valori anno per anno sono nei dettagli.`,
    chart: {
      kind: "lines",
      zeroBased: false,
      categories: quarters,
      axisLabels: quarters.map(quarter => quarter.slice(0, 4)),
      pointLabels: quarters.map(quarter => quarterLabel(t, quarter)),
      suffix: "",
      unit: t`indice`,
      lines: [
        { key: "EU27_2020", label: t`UE-27`, values: eu, role: "context", endLabel: t`UE-27 ${index(figures.eu)}`, startLabel: null },
        { key: "IT", label: t`Italia`, values: italy, role: "answer", endLabel: t`Italia ${index(figures.italy)}`, startLabel: null }
      ]
    },
    method: [
      t`Eurostat pubblica il PIL trimestrale in volume, cioè al netto della variazione dei prezzi, come indice con il 2015 uguale a 100, corretto per la stagione e per i giorni lavorativi. Il portale riporta tutte e due le serie a 100 nel ${from}: la crescita è il rapporto fra il ${to} e quel trimestre.`,
      t`UE-27 sono i 27 Stati di oggi, anche per gli anni in cui l’Unione ne contava meno.`
    ],
    table: {
      caption: t`PIL in volume, ${from} = 100, ultimo trimestre di ogni anno, dal più recente. Calcolo del portale su dati Eurostat.`,
      head: [t`Trimestre`, t`Italia`, t`UE-27`],
      rows: lastOfYear.map(position => [quarterLabel(t, must(quarters[position], "trimestre della tabella")), cell(italy, position), cell(eu, position)])
    },
    source: { label: "Eurostat", links: [{ code: dataset.code, url: dataset.apiUrl }], date: t`aggiornato il ${longDate(locale, dataset.updated)}` }
  };
}

// --- 3. Il debito in % del PIL fra i 27 Stati UE (Eurostat) ------------------------------------
// La posizione in parole: «il secondo debito più alto». Oltre il decimo, il numero.
function ordinal(t: Translate, rank: number): string {
  switch (rank) {
    case 2:
      return t`secondo`;
    case 3:
      return t`terzo`;
    case 4:
      return t`quarto`;
    case 5:
      return t`quinto`;
    case 6:
      return t`sesto`;
    case 7:
      return t`settimo`;
    case 8:
      return t`ottavo`;
    case 9:
      return t`nono`;
    case 10:
      return t`decimo`;
    default:
      return t`${rank}°`;
  }
}

export interface DebtRankFigures {
  readonly year: number;
  readonly value: number;
  readonly rank: number;
  readonly tied: boolean;
  readonly count: number;
  readonly eu: number | null;
}

// La classifica la fa ranking() di europe-model.ts, la stessa di /europa: posizione sulla cifra
// mostrata con un decimale, pari merito condiviso.
export function debtRankFigures(wire: EuropeWireSnapshot): DebtRankFigures | null {
  const data = decodeEuropeSnapshot(wire);
  const choice = defaultEuropeChoice(data);
  if (!choice) return null;
  const rows = ranking(data, "debt", "gdp", choice.year).rows;
  const italy = rows.find(row => row.geo === "IT");
  if (!italy) return null;
  return {
    year: choice.year,
    value: italy.value,
    rank: italy.rank,
    tied: italy.tied,
    count: rows.length,
    eu: observation(data, "debt", "gdp", "EU27_2020", choice.year).value
  };
}

export function debtRankInsight(t: Translate, locale: string, wire: EuropeWireSnapshot): Insight | null {
  const figures = debtRankFigures(wire);
  const dataset = wire.source.datasets.find(item => item.id === "debt_PC_GDP");
  if (!figures || !dataset) return null;
  const data = decodeEuropeSnapshot(wire);
  const rows = ranking(data, "debt", "gdp", figures.year).rows;
  // I cinque valori più alti; se l'Italia non c'è, prende il quinto posto (con la sua posizione vera
  // scritta nel nome). Poi la UE-27 come riferimento.
  const top = rows.slice(0, 5);
  const shown = top.some(row => row.geo === "IT")
    ? top
    : [
        ...rows.slice(0, 4),
        must(
          rows.find(row => row.geo === "IT"),
          "riga dell'Italia"
        )
      ];
  const name = (geo: string): string => countryName(locale, geo);
  const article = percentArticle(lang(locale), figures.value);
  const position = figures.rank === 1 ? t`il debito pubblico più alto` : t`il ${ordinal(t, figures.rank)} debito pubblico più alto`;
  const tie = figures.tied ? t` (a pari merito)` : "";
  const bars: InsightBar[] = shown.map(row => ({
    key: row.geo,
    label: row.rank <= 5 ? name(row.geo) : t`${name(row.geo)} (${row.rank}°)`,
    value: row.value,
    figure: percentOne(locale, row.value),
    role: row.geo === "IT" ? "answer" : "context"
  }));
  if (figures.eu !== null)
    bars.push({ key: "EU27_2020", label: t`UE-27 nel complesso`, value: figures.eu, figure: percentOne(locale, figures.eu), role: "context" });
  return {
    id: "debtRank",
    title: t`L’Italia ha ${position} dell’UE${tie}: ${article}${percentOne(locale, figures.value)} del PIL nel ${figures.year}`,
    caption: t`Debito pubblico in % del PIL a fine ${figures.year}: i cinque valori più alti fra i ${figures.count} Stati UE e la UE-27 nel complesso. Classifica: calcolo del portale; più alto vuol dire solo più debito.`,
    ariaLabel: t`Debito pubblico in % del PIL nel ${figures.year}: ${bars.map(bar => `${bar.label} ${bar.figure}`).join(", ")}. La classifica intera è nei dettagli.`,
    chart: { kind: "bars", bars, scale: Math.max(...bars.map(bar => bar.value)) },
    method: [
      t`Debito lordo consolidato delle amministrazioni pubbliche in rapporto al PIL, come lo pubblica Eurostat per la procedura sui disavanzi eccessivi, a fine anno.`,
      t`La posizione è un calcolo del portale: i ${figures.count} Stati ordinati dal valore più alto, con un decimale, come su /europa; a pari valore la posizione è condivisa.`
    ],
    table: {
      caption: t`Debito pubblico in % del PIL, ${figures.year}, dal più alto. La posizione fra parentesi è un calcolo del portale.`,
      head: [t`Stato`, t`% del PIL`],
      rows: [
        ...rows.map(row => [row.tied ? t`${name(row.geo)} (${row.rank}°, pari merito)` : t`${name(row.geo)} (${row.rank}°)`, percentOne(locale, row.value)]),
        ...(figures.eu === null ? [] : [[t`UE-27 nel complesso`, percentOne(locale, figures.eu)]])
      ]
    },
    source: { label: "Eurostat", links: [{ code: dataset.code, url: dataset.apiUrl }], date: t`aggiornato il ${longDate(locale, dataset.updated)}` }
  };
}

// --- 4. Occupati per pensionato (Eurostat) -----------------------------------------------------
export interface WorkersFigures {
  readonly year: number;
  readonly employed: number;
  readonly pensioners: number;
  readonly ratio: number;
}

// L'ultimo anno con tutte e due le serie, come la scheda di /pensioni (pensionsWorkersCardFigure).
export function workersFigures(data: PensionsSnapshot): WorkersFigures | null {
  const row = data.workersAndPensioners.filter(item => workersRatio(item) !== null).at(-1);
  const ratio = row ? workersRatio(row) : null;
  if (!row || ratio === null || row.employed === null || row.pensioners === null) return null;
  return { year: row.year, employed: row.employed, pensioners: row.pensioners, ratio };
}

export function workersInsight(t: Translate, locale: string, data: PensionsSnapshot): Insight | null {
  const figures = workersFigures(data);
  const employed = data.source.datasets.find(item => item.id === "employed"),
    pensioners = data.source.datasets.find(item => item.id === "beneficiariesTotal");
  if (!figures || !employed || !pensioners) return null;
  const money = moneyFormatters(locale);
  const people = (value: number): string => personRound(t, money, value);
  const ratio = workersRatioFormat(locale).format(figures.ratio);
  return {
    id: "workers",
    title: t`Nel ${figures.year} c’erano ${ratio} occupati fra 15 e 64 anni per ogni pensionato`,
    caption: t`Occupati da 15 a 64 anni e persone con almeno una pensione, ${figures.year}. Rapporto: calcolo del portale sui valori non arrotondati.`,
    ariaLabel: t`Nel ${figures.year}: occupati da 15 a 64 anni ${people(figures.employed)}, pensionati ${people(figures.pensioners)}.`,
    chart: {
      kind: "bars",
      scale: Math.max(figures.employed, figures.pensioners),
      bars: [
        { key: "employed", label: t`Occupati da 15 a 64 anni`, value: figures.employed, figure: people(figures.employed), role: "answer" },
        { key: "pensioners", label: t`Pensionati`, value: figures.pensioners, figure: people(figures.pensioners), role: "context" }
      ]
    },
    method: [
      t`Occupati: media annua dell’indagine sulle forze di lavoro, persone da 15 a 64 anni. Pensionati: persone che ricevono almeno una pensione, contate una volta anche se ne hanno più d’una.`,
      t`Il portale divide gli occupati per i pensionati dello stesso anno. La serie degli occupati va da 15 a 64 anni: chi lavora a 65 anni o più non è contato, chi ha una pensione e lavora prima dei 65 anni conta in tutti e due.`
    ],
    table: null,
    source: {
      label: "Eurostat",
      links: [
        { code: employed.code, url: employed.apiUrl },
        { code: pensioners.code, url: pensioners.apiUrl }
      ],
      date: t`dati acquisiti il ${longDate(locale, data.source.retrievedAt)}`
    }
  };
}

// --- 5. Chi dichiara fino a 20.000 euro (MEF, Dipartimento delle Finanze) ------------------------
// La soglia è la stessa della frase d'apertura di /redditi.
export const INCOME_THRESHOLD = 20_000;

export interface IncomeFigures {
  readonly taxYear: number;
  readonly total: number;
  readonly under: CountBounds;
  // Le due quote in percentuale intera, quando i due estremi (celle non pubblicate) danno lo stesso
  // intero; null se non lo danno, e allora la scheda non si scrive.
  readonly underShare: number;
  readonly overShare: number;
}

export function incomeFigures(data: IncomeSnapshot): IncomeFigures | null {
  const indices = data.bands.flatMap((band, index) => (band.upper !== null && band.upper <= INCOME_THRESHOLD ? [index] : []));
  if (!indices.length || data.total <= 0) return null;
  const under = nationalBounds(data, indices);
  const [low, high] = under.map(count => Math.round((count / data.total) * 100));
  if (low === undefined || high === undefined || low !== high) return null;
  return { taxYear: data.taxYear, total: data.total, under, underShare: low, overShare: 100 - low };
}

export function incomeInsight(t: Translate, locale: string, data: IncomeSnapshot): Insight | null {
  const figures = incomeFigures(data);
  if (!figures) return null;
  const money = moneyFormatters(locale);
  const threshold = t`${money.integer.format(INCOME_THRESHOLD)}\u00a0€`;
  const share = (value: number): string => `${money.integer.format(value)}%`;
  return {
    id: "income",
    title: t`Nel ${figures.taxYear} ${percentArticle(lang(locale), figures.underShare)}${share(figures.underShare)} di chi ha dichiarato un reddito è rimasto entro i ${threshold}`,
    caption: t`Persone per reddito complessivo dichiarato, anno d’imposta ${figures.taxYear}. Quote: calcolo del portale su dati MEF; senza il reddito dei forfettari.`,
    ariaLabel: t`Anno d’imposta ${figures.taxYear}: fino a ${threshold} ${share(figures.underShare)}, oltre ${share(figures.overShare)} di chi ha dichiarato un reddito.`,
    chart: {
      kind: "bars",
      scale: 100,
      bars: [
        { key: "under", label: t`Fino alla soglia`, value: figures.underShare, figure: share(figures.underShare), role: "answer" },
        { key: "over", label: t`Sopra la soglia`, value: figures.overShare, figure: share(figures.overShare), role: "context" }
      ]
    },
    method: [
      t`Reddito complessivo dichiarato ai fini IRPEF, con la cedolare secca; senza i redditi dei regimi forfetario e di vantaggio (quadro LM), come nei dati del MEF. Contano anche le dichiarazioni con reddito zero o negativo. Entro la soglia: ${personRound(t, money, figures.under[0])} su ${personRound(t, money, figures.total)}.`,
      t`La quota conta il reddito complessivo IRPEF dichiarato. Secondo il MEF chi ha soltanto redditi del regime forfetario finisce nella classe più bassa, perché quel reddito non entra nel reddito complessivo: alcuni dichiaranti delle classi basse hanno quindi anche altri redditi.`,
      t`Il MEF non pubblica alcune celle con pochi contribuenti: la quota è calcolata sui due estremi possibili e arrotondata all’intero, che per tutti e due è lo stesso.`
    ],
    table: null,
    source: {
      label: t`MEF, Dipartimento delle Finanze, statistiche sulle dichiarazioni`,
      links: [
        { code: t`classi di reddito per età`, url: data.sources.catalog },
        { code: t`note di metodo del MEF`, url: data.sources.methodology }
      ],
      date: t`aggiornato il ${longDate(locale, data.sourceUpdatedAt)}`
    }
  };
}

// --- 6. La quota del 10% più ricco (Banca d'Italia) --------------------------------------------
export interface WealthFigures {
  readonly first: { readonly year: number; readonly share: number };
  readonly latest: { readonly year: number; readonly share: number };
  readonly points: readonly { readonly year: number; readonly share: number | null }[];
}

export function wealthFigures(data: WealthSnapshot): WealthFigures | null {
  // La quota pubblicata dalla Banca d'Italia (indicatore T10 dei conti distributivi), non quella
  // ricalcolata dai totali delle fasce: le due differiscono di un decimo in alcuni anni (2012).
  const points = data.series.map(row => ({ year: row.year, share: row.top10Share }));
  const published = points.filter((point): point is { year: number; share: number } => point.share !== null && Number.isFinite(point.share));
  const first = published[0],
    latest = published.at(-1);
  if (!first || !latest || first.year === latest.year) return null;
  return { first, latest, points };
}

export function wealthInsight(t: Translate, locale: string, data: WealthSnapshot): Insight | null {
  const figures = wealthFigures(data);
  if (!figures) return null;
  const article = (value: number): string => percentArticle(lang(locale), value);
  const quarter = data.coverage.latestYear === figures.latest.year ? data.coverage.latestQuarter : null;
  const partial = quarter !== null && quarter < 4;
  return {
    id: "wealth",
    // Il periodo sta nel titolo: l'ultimo anno può fermarsi prima del quarto trimestre (1° trimestre 2026).
    title: t`Nel ${wealthPeriodLabel(t, data.coverage, figures.latest.year)} il 10% più ricco ha ${article(figures.latest.share)}${percentOne(locale, figures.latest.share)} della ricchezza netta; nel ${figures.first.year} ${article(figures.first.share)}${percentOne(locale, figures.first.share)}`,
    caption: partial
      ? t`Quota del 10% di famiglie più ricche sulla ricchezza netta totale (case, risparmi e imprese, meno i debiti), come la pubblica la Banca d’Italia. Il ${figures.latest.year} si ferma al ${String(quarter)}° trimestre.`
      : t`Quota del 10% di famiglie più ricche sulla ricchezza netta totale (case, risparmi e imprese, meno i debiti), come la pubblica la Banca d’Italia.`,
    ariaLabel: t`Quota della ricchezza netta del 10% di famiglie più ricche dal ${figures.first.year} al ${figures.latest.year}: dal ${percentOne(locale, figures.first.share)} al ${percentOne(locale, figures.latest.share)}. I valori sono nei dettagli.`,
    chart: {
      kind: "lines",
      zeroBased: true,
      categories: figures.points.map(point => String(point.year)),
      axisLabels: figures.points.map(point => String(point.year)),
      pointLabels: figures.points.map(point => wealthPeriodLabel(t, data.coverage, point.year)),
      suffix: "%",
      unit: t`%`,
      lines: [
        {
          key: "d10",
          label: t`10% più ricco`,
          values: figures.points.map(point => point.share),
          role: "answer",
          endLabel: percentOne(locale, figures.latest.share),
          startLabel: percentOne(locale, figures.first.share)
        }
      ]
    },
    method: [
      t`Conti distributivi sulla ricchezza della Banca d’Italia: la ricchezza delle famiglie dei conti nazionali divisa per fasce, con l’indagine europea sui bilanci delle famiglie. La fonte li classifica come statistiche sperimentali.`,
      t`Per ogni anno l’ultimo trimestre pubblicato: il quarto, tranne l’anno più recente se la serie si ferma prima. La quota è quella che la Banca d’Italia pubblica per il 10% di famiglie più ricche (indicatore T10), non un calcolo del portale.`
    ],
    table: {
      caption: t`Quota del 10% più ricco sulla ricchezza netta delle famiglie, dal periodo più recente.`,
      head: [t`Periodo`, t`Quota`],
      rows: [...figures.points]
        .reverse()
        .map(point => [wealthPeriodLabel(t, data.coverage, point.year), point.share === null ? t`n.d.` : percentOne(locale, point.share)])
    },
    source: {
      label: t`Banca d’Italia, conti distributivi sulla ricchezza`,
      links: [{ code: "DWA", url: data.source.url }],
      date: t`dati acquisiti il ${longDate(locale, data.source.retrievedAt)}`
    }
  };
}

// --- 7. I territori che versano più di quanto ricevono (CPT) ------------------------------------
export interface RegionsFigures {
  readonly year: number;
  readonly positive: number;
  readonly total: number;
}

export function regionsFigures(data: TerritorialAccountsSnapshot): RegionsFigures | null {
  const year = data.years.at(-1);
  if (year === undefined) return null;
  const rows = rankByResidual(data, year);
  if (!rows.length) return null;
  return { year, positive: rows.filter(row => row.residual > 0).length, total: rows.length };
}

export function regionsInsight(t: Translate, locale: string, data: TerritorialAccountsSnapshot): Insight | null {
  const figures = regionsFigures(data);
  if (!figures) return null;
  const rows = rankByResidual(data, figures.year);
  const last = rows.length - 1;
  return {
    id: "regions",
    title:
      figures.positive === 1
        ? t`Nel ${figures.year} un territorio su ${figures.total} ha versato più di quanto ha ricevuto`
        : t`Nel ${figures.year}, ${figures.positive} territori su ${figures.total} hanno versato più di quanto hanno ricevuto`,
    caption: t`Entrate meno spese senza interessi sul debito, per territorio, ${figures.year}, miliardi di euro: calcolo del portale sui CPT. Il Lazio conta anche i ministeri a Roma.`,
    ariaLabel: t`Residuo fiscale dei ${figures.total} territori nel ${figures.year}, dal più alto al più basso: ${rows.map(row => `${row.name} ${residualLabel(row.residual, locale)}`).join(", ")}.`,
    chart: {
      kind: "columns",
      columns: rows.map((row, index) => ({
        key: row.code,
        label: row.name,
        value: row.residual / 1000,
        figure: residualLabel(row.residual, locale),
        role: row.residual > 0 ? "answer" : "context",
        named: index === 0 || index === last
      }))
    },
    method: [
      t`Conti Pubblici Territoriali: entrate e spese consolidate di tutta la pubblica amministrazione (Stato, Regioni, enti locali, enti di previdenza) attribuite a ogni territorio, in euro correnti, come le pubblica la fonte.`,
      t`Il residuo fiscale, entrate meno spese, non lo pubblica la fonte: lo calcola il portale. I territori sono ${figures.total}: 19 regioni più le province autonome di Trento e Bolzano.`,
      t`Dalla spesa togliamo gli interessi sul debito: i CPT li contano nella regione di chi possiede i titoli di Stato (soprattutto Lombardia e Lazio), ma sono pagamenti agli investitori, non servizi resi in quella regione. Lo suggerisce la guida CPT del 2007.`
    ],
    table: {
      caption: t`Entrate, spese senza interessi e residuo in miliardi di euro, ${figures.year}, dal residuo più alto. Residuo: calcolo del portale.`,
      head: [t`Territorio`, t`Entrate`, t`Spese senza interessi`, t`Residuo`],
      rows: rows.map(row => [row.name, billionsLabel(row.revenue, locale), billionsLabel(row.spending, locale), residualLabel(row.residual, locale)])
    },
    source: {
      label: t`Conti Pubblici Territoriali, Presidenza del Consiglio`,
      links: data.source.datasets.map(dataset => ({ code: dataset.code, url: dataset.url })),
      date: t`dati acquisiti il ${longDate(locale, data.source.retrievedAt)}`
    }
  };
}
