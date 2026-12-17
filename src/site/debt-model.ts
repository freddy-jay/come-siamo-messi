// /debito-pubblico sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto debito abbiamo e chi lo
// possiede?» risposto con lo stock di fine anno, poi quattro domande che si seguono, ognuna con la
// cifra della risposta prima. Frasi, cifre e larghezze delle barre escono da qui: le scrive nell'HTML
// scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati (src/site/debt-page.ts) e
// test/leads.test.ts controlla che dicano quello che dicono gli snapshot. Foglia senza DOM.
//
// Tre fonti, tenute distinte nelle frasi: lo stock, i detentori e gli interessi di tutta la PA sono
// Eurostat (debt.json); il confronto con l'UE-27 è Eurostat (europe-debt.json, lo stesso dataset);
// la voce interessi del bilancio dello Stato è BDAP (state-account.json) ed è un'autorizzazione del
// solo Stato centrale, non un pagamento. Le due cifre degli interessi non si sottraggono.

import type { CardTable } from "./card-table.ts";
import { hasUnavailableDeepDetails, SPENDING_GROUPS } from "./budget-items.ts";
import { dotStrip, roundedLimit, waterfallRows, widthStyle } from "./answer-bars.ts";
import { debtShareNote } from "./chart-notes.ts";
import { defaultEuropeChoice } from "./europe-lead.ts";
import { observation } from "./europe-model.ts";
import { decodeEuropeSnapshot } from "./europe-wire.ts";
import {
  compactMoney,
  DEBT_HOLDER_KEYS,
  debtHolderShort,
  debtLead,
  lastDebtRow,
  type DebtHolderKey,
  type LeadLanguage,
  type MoneyFormatters,
  type SearchHead
} from "./leads.ts";
import { coinPiles, pileHeight, type CoinPile } from "./coin-piles.ts";
import { pairBarsClass } from "./scale-bars.ts";
import type { DebtSnapshot, EuropeDebtSnapshot, StateAccountSnapshot, Translate } from "./types.ts";

export interface DebtPageData {
  readonly debt: DebtSnapshot;
  readonly europe: EuropeDebtSnapshot;
  readonly account: StateAccountSnapshot;
}

// Il debito per abitante, calcolo del portale: il debito di fine anno della frase d'apertura (debt.json)
// diviso per i residenti in Italia al 1° gennaio dell'anno dopo (Eurostat demo_gind JAN, in
// europe-debt.json), arrotondato all'euro, come il debito pro capite di /europa. Null se Eurostat non ha
// ancora la popolazione di quell'anno: la frase resta senza, non si prende un anno diverso.
export interface DebtPerResident {
  readonly year: number;
  readonly populationYear: number;
  readonly population: number;
  readonly perResident: number;
  // La popolazione è una stima provvisoria (flag p di Eurostat).
  readonly provisional: boolean;
}

export function debtPerResident(data: DebtPageData): DebtPerResident | null {
  const row = lastDebtRow(data.debt);
  if (row === undefined) return null;
  const populationYear = row.year + 1;
  const residents = decodeEuropeSnapshot(data.europe).series.populationJanuary?.NR?.["IT"]?.[String(populationYear)];
  if (residents?.value == null || !(residents.value > 0)) return null;
  return {
    year: row.year,
    populationYear,
    population: residents.value,
    perResident: Math.round(row.euro / residents.value),
    provisional: residents.flag.includes("p")
  };
}

// Il metodo nei dettagli della prima domanda: i due ingressi, la fonte della popolazione e che cosa la
// cifra non è.
function perResidentMethod(t: Translate, formatters: MoneyFormatters, figure: DebtPerResident): string {
  const method = t`Il debito per abitante è un calcolo di questo sito: il debito di fine ${figure.year} diviso per ${formatters.integer.format(figure.population)} residenti in Italia al 1° gennaio ${figure.populationYear} (Eurostat, demo_gind), arrotondato all’euro. Non è un debito che ciascuno deve pagare.`;
  return figure.provisional ? `${method} ${t`La popolazione del ${figure.populationYear} è una stima provvisoria: può ancora cambiare.`}` : method;
}

export interface DebtBar {
  readonly key: string;
  readonly name: string;
  readonly value: string;
  readonly width: number;
  readonly offset: number;
  // La descrizione nella riga aperta (vuota per le barre del confronto).
  readonly about: string;
}

const percent = (formatters: MoneyFormatters, value: number): string => `${formatters.decimal.format(value)}%`;

// «136,7 €»: il debito in percentuale del PIL che Eurostat pubblica (136,7%), detto in euro di debito
// ogni 100 euro di PIL. È lo stesso numero: così la distanza dall'UE è in euro, senza «punti percentuali».
const euros = (t: Translate, formatters: MoneyFormatters, value: number): string => t`${formatters.decimal.format(value)}\u00a0€`;

// Domanda 1, «Quanto debito abbiamo?»: il debito ogni 100 euro di PIL dell'Italia e dell'UE-27, due
// punti sulla stessa scala da zero e nello stesso anno, con la distanza fra i due (calcolo del portale).
export interface DebtStock {
  readonly year: number;
  readonly italy: number;
  readonly eu: number;
  // Il limite destro della scala da zero.
  readonly limit: number;
  // «+55,2 €», con il segno; vuota se le due quote coincidono.
  readonly gap: string;
  // Sopra le due barre, che cosa misurano e di chi è il debito: la cifra dell'Italia la dicono già la
  // frase d'apertura e la barra (revisione del 14 dicembre 2026: tre volte la stessa cifra).
  readonly key: string;
  // «Nell’Unione europea (UE) 81,5 euro.»: la seconda frase dell'apertura.
  readonly union: string;
}

// Il riferimento della prima domanda: 100 euro di debito ogni 100 euro di PIL, cioè un debito pari a
// tutto quello che il paese produce in un anno.
export const YEAR_OF_GDP = 100;

export function debtStock(t: Translate, formatters: MoneyFormatters, data: DebtPageData): DebtStock | null {
  const row = data.debt.stock.at(-1);
  if (row === undefined) return null;
  const europe = decodeEuropeSnapshot(data.europe);
  const choice = defaultEuropeChoice(europe);
  if (choice === null) return null;
  const italy = observation(europe, "debt", "gdp", "IT", choice.year).value;
  const union = observation(europe, "debt", "gdp", "EU27_2020", choice.year);
  const eu = union.value;
  if (italy === null || eu === null) return null;
  // Una nota di Eurostat sul valore dell'UE è detta con quello che vuol dire per chi legge, come su /pensioni.
  const flag = union.flag.includes("p") ? t`, dato che può ancora cambiare` : union.flag.includes("e") ? t`, una stima` : "";
  // Due quote con un decimale: la differenza si arrotonda a un decimale.
  const gap = Math.round((italy - eu) * 10) / 10;
  return {
    year: choice.year,
    italy,
    eu,
    // La scala arriva sempre almeno a 100: lì il debito è pari a un anno di PIL, la linea che il disegno
    // segna su tutte e due le barre.
    limit: roundedLimit([italy, eu, YEAR_OF_GDP]),
    key: t`Fine ${choice.year}, euro di debito ogni 100\u00a0euro di PIL. Il debito di tutti gli enti pubblici, non solo dello Stato.`,
    gap: gap === 0 ? "" : gap > 0 ? t`${euros(t, formatters, Math.abs(gap))} in più dell’UE` : t`${euros(t, formatters, Math.abs(gap))} in meno dell’UE`,
    // La frase d'apertura nomina l'UE per esteso e dice la sua cifra: i due punti del disegno si leggono da lì.
    union: t`Nell’Unione europea (UE) ${formatters.decimal.format(eu)}\u00a0euro${flag}.`
  };
}

// Domanda 2, «È sempre stato così?», la scheda scura: il debito ogni 100 euro di PIL nel primo e
// nell'ultimo anno. Il salto più grande fra due anni consecutivi (anno e cifra dalla serie, senza
// cause) lo dice la nota sul grafico, una volta sola; senza quel salto la scheda scura non ha motivo
// e la risposta non si scrive. Il debito in euro di ogni anno sta nella tabella dei dettagli.
export interface DebtHistory {
  readonly label: string;
  readonly value: string;
}

export function debtHistory(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): DebtHistory | null {
  const first = data.stock[0];
  const last = data.stock.at(-1);
  // Il salto è la nota del grafico (src/site/chart-notes.ts), arrotondata al decimo come le quote pubblicate.
  const step = debtShareNote(t, formatters, data);
  if (first === undefined || last === undefined || step === null || first === last) return null;
  return {
    label: t`Italia, debito ogni 100\u00a0euro prodotti: dal ${first.year} al ${last.year}`,
    // Due cifre: l'unità una volta sola in italiano, davanti a tutte e due in inglese.
    value: t`Da ${formatters.decimal.format(first.gdpShare)} a ${formatters.decimal.format(last.gdpShare)}\u00a0€`
  };
}

// La tabella nei dettagli della seconda domanda: il debito di ogni anno in euro e ogni 100 euro di
// PIL, come pubblicati, dal più recente.
export type DebtTable = CardTable;

export function debtStockTable(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): DebtTable {
  const first = data.stock[0]?.year ?? data.coverage.startYear;
  const last = data.stock.at(-1)?.year ?? data.coverage.latestYear;
  return {
    caption: t`Debito pubblico italiano a fine anno, dal ${first} al ${last} (Eurostat): in miliardi di euro di ogni anno e in euro ogni 100\u00a0euro di PIL.`,
    head: [t`Anno`, t`Miliardi di euro`, t`Ogni 100\u00a0€ di PIL`],
    rows: [...data.stock].reverse().map(row => [String(row.year), formatters.decimal.format(row.euro / 1_000_000_000), euros(t, formatters, row.gdpShare)])
  };
}

// Domanda 3, «Chi detiene il debito?»: i sei gruppi di detentori di Eurostat nell'ultimo anno, dal più
// grande, con la quota sul totale ufficiale della stessa pubblicazione e l'importo.
// Le pile del disegno: con sei gruppi ognuno ha la sua, e nessuno è sommato con un altro.
export const HOLDER_PILES = 6;

export interface DebtHolders {
  readonly total: number;
  readonly label: string;
  readonly value: string;
  readonly note: string;
  readonly caption: string;
  readonly bars: readonly DebtBar[];
  // Il disegno: pile di monete, 100 in tutto (src/site/coin-piles.ts). Le righe sono il dettaglio.
  readonly piles: readonly CoinPile<DebtHolderKey>[];
}

function holderAbout(t: Translate, key: DebtHolderKey): string {
  switch (key) {
    case "centralBank":
      return t`Banca d’Italia, come parte dell’Eurosistema: titoli acquistati nell’ambito dei programmi di politica monetaria della BCE.`;
    case "otherBanks":
      return t`Banche italiane e altre istituzioni finanziarie monetarie.`;
    case "otherFinancial":
      return t`Assicurazioni, fondi pensione, fondi comuni e altri intermediari finanziari italiani.`;
    case "householdsOther":
      return t`Famiglie italiane e istituzioni senza scopo di lucro, compresi i risparmiatori che comprano BTP direttamente.`;
    case "nonFinancialCorp":
      return t`Società italiane non finanziarie.`;
    case "restOfWorld":
      return t`Governi, banche centrali, fondi e altri investitori fuori dall’Italia.`;
  }
}

function compositionReleaseNote(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot, year: number): string {
  const total = data.compositionTotals.find(row => row.year === year);
  const stock = data.stock.find(row => row.year === year);
  if (total === undefined || stock === undefined || Math.abs(total.euro - stock.euro) <= Math.max(2_000_000, Math.abs(total.euro) * 1e-6)) return "";
  return t` La serie storica riporta ${compactMoney(t, formatters, stock.euro)} per lo stesso anno: è una pubblicazione Eurostat distinta da questa composizione.`;
}

export function debtHolders(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): DebtHolders | null {
  const row = data.holders.at(-1);
  if (row === undefined) return null;
  const total = data.compositionTotals.find(item => item.year === row.year)?.euro;
  if (total === undefined || !(total > 0)) return null;
  const keys = [...DEBT_HOLDER_KEYS].sort((a, b) => row[b] - row[a]);
  const top = keys[0];
  if (top === undefined) return null;
  const geometry = waterfallRows(
    total,
    keys.map(key => row[key]),
    total
  );
  const share = (key: DebtHolderKey): string => percent(formatters, (row[key] / total) * 100);
  const provisional = Object.values(row.flags ?? {}).includes("p");
  const piles = coinPiles(
    keys.map(key => ({ key, value: row[key] })),
    total,
    HOLDER_PILES
  );
  if (piles === null) return null;
  // Le pile portano le parti del totale, dette come euro ogni 100 di debito, non gli importi: il totale
  // della composizione è di una pubblicazione Eurostat distinta dalla serie del debito e in vista
  // sembrava un secondo debito (letture alla cieca del 13 dicembre 2026). Importi, totale, la frase
  // sulle due pubblicazioni e «calcolo del portale» stanno nei dettagli, riga per riga.
  const unit = t`ogni 100\u00a0euro di debito. Calcolo di questo sito sugli importi Eurostat.`;
  return {
    total,
    label: t`${debtHolderShort(t, top)}: la parte più grande del debito, fine ${row.year}`,
    value: euros(t, formatters, (row[top] / total) * 100),
    note: provisional ? `${unit} ${t`Dati che possono ancora cambiare.`}` : unit,
    caption:
      (provisional
        ? t`Quote sul totale ufficiale della composizione: calcolo del portale. Dati ${row.year} provvisori (Eurostat).`
        : t`Quote sul totale ufficiale della composizione: calcolo del portale.`) + compositionReleaseNote(t, formatters, data, row.year),
    bars: keys.map((key, index) => ({
      key,
      name: debtHolderShort(t, key),
      value: t`${share(key)} · ${compactMoney(t, formatters, row[key])}`,
      width: geometry[index + 1]?.width ?? 0,
      offset: geometry[index + 1]?.offset ?? 0,
      about: holderAbout(t, key)
    })),
    piles
  };
}

// Sul telefono le sei pile andavano a capo tre e tre, su due linee di base diverse (revisione del 14
// dicembre 2026): lì ogni gruppo diventa una fila di monete stese da sinistra, tutte sulla stessa linea,
// una moneta per euro ogni 100 di debito (.coin-stacks.has-rolls). La fila più lunga deve stare nella
// scheda: il foglio di stile ne fa stare ROLL_COINS; oltre, restano le pile.
export const ROLL_COINS = 40;

// La lunghezza di una fila, per data-lead-width: le sue monete per la larghezza di una moneta (--coin-w).
export function rollWidth(coins: number): string {
  return `calc(${String(Math.round(Math.max(coins, 0) * 100) / 100)} * var(--coin-w))`;
}

// Il nome sotto una pila: il gruppo, o «Altri detentori» se più gruppi sono sommati (con sei gruppi e
// sei pile non succede: resta per uno snapshot con più voci).
function pileName(t: Translate, pile: CoinPile<DebtHolderKey>): string {
  const [only] = pile.keys;
  return only !== undefined && pile.keys.length === 1 ? debtHolderShort(t, only) : t`Altri detentori`;
}

// Domanda 4, «Quanto costano gli interessi?»: gli interessi passivi di tutta la PA (Eurostat, D.41,
// competenza economica, consolidati) e, separata, la voce interessi del bilancio dello Stato (BDAP),
// che è un'autorizzazione del solo Stato centrale. Nessuna differenza fra le due.
export interface DebtInterest {
  readonly label: string;
  readonly value: string;
  readonly note: string;
  // Gli anni con un'interruzione di serie segnalata da Eurostat, per i dettagli; vuota se non ce ne sono.
  readonly breaks: string;
  readonly state: string;
}

function stockNote(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot, year: number): string {
  const stock = data.stock.find(item => item.year === year);
  const scope = t`Pagati da tutti gli enti pubblici, non solo dallo Stato.`;
  return stock === undefined ? scope : `${scope} ${t`Il debito accumulato negli anni, a fine ${year}: ${compactMoney(t, formatters, stock.euro)}.`}`;
}

export function debtInterest(t: Translate, formatters: MoneyFormatters, data: DebtPageData): DebtInterest | null {
  const row = data.debt.interest.at(-1);
  const state = data.account.series.filter(item => Number.isFinite(item.actual.interestSpending) && item.actual.interestSpending > 0).at(-1);
  if (row === undefined || state === undefined) return null;
  const breakYears = data.debt.interest.filter(item => item.flags?.["euro"] === "b").map(item => item.year);
  return {
    label: t`Interessi di un anno, ${row.year}`,
    value: compactMoney(t, formatters, row.euro),
    // Il debito è quello accumulato in tutti gli anni; gli interessi sono il costo di un anno solo. La
    // nota mette le due cifre una accanto all'altra, senza dividerle (revisione del 14 dicembre 2026).
    note: stockNote(t, formatters, data.debt, row.year),
    breaks:
      breakYears.length === 0
        ? ""
        : t`Nel ${breakYears.join(", ")} Eurostat segnala un’interruzione di serie (b): i valori prima e dopo non sono del tutto confrontabili.`,
    state: t`Un altro perimetro: il solo Stato centrale autorizza ${compactMoney(t, formatters, state.actual.interestSpending)} per interessi e altri oneri finanziari nel ${state.year}: è una previsione definitiva, non un pagamento. Eurostat conta invece tutti gli enti pubblici, con regole diverse: le due cifre non si sottraggono.`
  };
}

export interface DebtEducationComparison {
  readonly year: number;
  readonly interest: number;
  readonly school: number;
  readonly university: number;
  readonly education: number;
  readonly answer: string;
}

// Solo autorizzazioni definitive del bilancio dello Stato, nello stesso anno: i saldi e le
// missioni BDAP hanno lo stesso perimetro e criterio. Non usa gli interessi PA di Eurostat.
export function debtEducationComparison(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): DebtEducationComparison | null {
  for (const row of [...data.series].reverse()) {
    if (hasUnavailableDeepDetails(row, SPENDING_GROUPS)) continue;
    const missions = [...Object.values(row.deepDetails.currentSpending).flat(), ...Object.values(row.deepDetails.capitalSpending).flat()];
    const schoolItems = missions.filter(item => item.code === "022");
    const universityItems = missions.filter(item => item.code === "023");
    const interest = row.actual.interestSpending;
    if (schoolItems.length === 0 || universityItems.length === 0 || !Number.isFinite(interest) || interest < 0) continue;
    const school = schoolItems.reduce((sum, item) => sum + item.value, 0);
    const university = universityItems.reduce((sum, item) => sum + item.value, 0);
    const education = school + university;
    return {
      year: row.year,
      interest,
      school,
      university,
      education,
      answer: t`Nel ${row.year} il solo bilancio dello Stato autorizza ${compactMoney(t, formatters, interest)} per interessi e altri oneri finanziari e ${compactMoney(t, formatters, education)} per scuola e università: ${compactMoney(t, formatters, school)} per la missione «Istruzione scolastica» (022) e ${compactMoney(t, formatters, university)} per «Istruzione universitaria e formazione post-universitaria» (023).`
    };
  }
  return null;
}

// «Altre domande sul debito»: la forma (titoli, prestiti, depositi) e la durata all'emissione
// nell'ultimo anno. La forma va dalla più grande; le durate restano in ordine di durata.
export interface DebtSplit {
  readonly total: number;
  readonly title: string;
  readonly caption: string;
  readonly bars: readonly DebtBar[];
}

interface SplitItem {
  readonly key: string;
  readonly name: string;
  readonly about: string;
  readonly value: number;
}

function splitBars(t: Translate, formatters: MoneyFormatters, items: readonly SplitItem[], total: number): DebtBar[] {
  const geometry = waterfallRows(
    total,
    items.map(item => item.value),
    total
  );
  return items.map((item, index) => ({
    key: item.key,
    name: item.name,
    value: t`${percent(formatters, total > 0 ? (item.value / total) * 100 : 0)} · ${compactMoney(t, formatters, item.value)}`,
    width: geometry[index + 1]?.width ?? 0,
    offset: geometry[index + 1]?.offset ?? 0,
    about: item.about
  }));
}

export function debtInstruments(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): DebtSplit | null {
  const row = data.instruments.at(-1);
  if (row === undefined) return null;
  const total = data.compositionTotals.find(item => item.year === row.year)?.euro;
  if (total === undefined || !(total > 0)) return null;
  const items: SplitItem[] = [
    {
      key: "securities",
      name: t`Titoli di Stato`,
      about: t`BTP, BOT, CCT e altri titoli negoziabili emessi sul mercato: la grande maggioranza del debito italiano.`,
      value: row.securities
    },
    {
      key: "loans",
      name: t`Prestiti`,
      about: t`Prestiti ricevuti da banche, altri Stati o istituzioni internazionali (per esempio i fondi europei), non negoziati come titoli.`,
      value: row.loans
    },
    {
      key: "currencyDeposits",
      name: t`Valuta e depositi`,
      about: t`Depositi e altre passività comprese nella voce ufficiale «Valuta e depositi».`,
      value: row.currencyDeposits
    }
  ];
  return {
    total,
    title: t`In che forma è il debito? Fine ${row.year}`,
    caption:
      (Object.values(row.flags ?? {}).includes("p") ? t`Dati ${row.year} provvisori (Eurostat).` : t`Dati ${row.year} (Eurostat).`) +
      compositionReleaseNote(t, formatters, data, row.year),
    bars: splitBars(
      t,
      formatters,
      items.sort((a, b) => b.value - a.value),
      total
    )
  };
}

export function debtMaturity(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): DebtSplit | null {
  const row = data.maturity.at(-1);
  if (row === undefined) return null;
  const total = data.compositionTotals.find(item => item.year === row.year)?.euro;
  if (total === undefined || !(total > 0)) return null;
  const items: SplitItem[] = [
    {
      key: "upTo1",
      name: t`Fino a 1 anno`,
      about: t`Emesso con durata originaria non superiore a un anno: BOT e altri strumenti a breve. Nella classificazione europea è la definizione di “debito a breve termine”.`,
      value: row.upTo1
    },
    { key: "y1to5", name: t`1-5 anni`, about: t`Emesso con durata originaria tra 1 e 5 anni.`, value: row.y1to5 },
    {
      key: "y5to10",
      name: t`5-10 anni`,
      about: t`Emesso con durata originaria tra 5 e 10 anni: la classe in cui rientra il BTP decennale, il titolo di riferimento del debito italiano.`,
      value: row.y5to10
    },
    { key: "y10to30", name: t`10-30 anni`, about: t`Emesso con durata originaria tra 10 e 30 anni.`, value: row.y10to30 },
    {
      key: "over30",
      name: t`Oltre 30 anni`,
      about: t`Emesso con durata originaria superiore a 30 anni: la parte più lontana nel tempo al momento dell’emissione.`,
      value: row.over30
    }
  ];
  return {
    total,
    title: t`Con quale durata è emesso il debito? Fine ${row.year}`,
    caption:
      (Object.values(row.flags ?? {}).includes("p") ? t`Dati ${row.year} provvisori (Eurostat).` : t`Dati ${row.year} (Eurostat).`) +
      compositionReleaseNote(t, formatters, data, row.year),
    bars: splitBars(t, formatters, items, total)
  };
}

function writeBars(texts: Record<string, string>, prefix: string, bars: readonly DebtBar[]): void {
  bars.forEach((bar, index) => {
    const key = `${prefix}-${String(index + 1)}`;
    texts[`${key}-name`] = bar.name;
    texts[`${key}-value`] = bar.value;
    if (bar.about) texts[`${key}-about`] = bar.about;
  });
}

// Il risultato di ricerca della pagina (SearchHead in leads.ts): la cifra e l'anno del debito nel titolo,
// la frase d'apertura, il primo detentore e gli interessi nella descrizione. Sono le tre domande che le
// ricerche fanno di più: quanto è, chi lo detiene, quanto costa.
export function debtHead(t: Translate, formatters: MoneyFormatters, _lang: LeadLanguage, data: DebtPageData): SearchHead | null {
  const lead = debtLead(t, formatters, data.debt, debtPerResident(data)?.perResident ?? null);
  const holders = debtHolders(t, formatters, data.debt);
  const interest = debtInterest(t, formatters, data);
  const last = data.debt.stock.at(-1);
  const first = data.debt.stock[0];
  if (lead === null || holders === null || interest === null || last === undefined || first === undefined) return null;
  return {
    title: t`Debito pubblico italiano: ${compactMoney(t, formatters, last.euro)} a fine ${last.year}, chi lo detiene · Come siamo messi?`,
    description: `${lead} ${t`${holders.label}, ${holders.value} ogni 100 euro. ${interest.label}: ${interest.value}. La serie dal ${first.year} e il confronto con l’UE, dati Eurostat.`}`
  };
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e
// le riscrive il browser all'arrivo dei dati (src/site/debt-page.ts), con la stessa funzione.
export function debtTexts(t: Translate, formatters: MoneyFormatters, _lang: LeadLanguage, data: DebtPageData): Readonly<Record<string, string>> | null {
  const perResident = debtPerResident(data);
  const lead = debtLead(t, formatters, data.debt, perResident?.perResident ?? null);
  const stock = debtStock(t, formatters, data);
  const history = debtHistory(t, formatters, data.debt);
  const holders = debtHolders(t, formatters, data.debt);
  const interest = debtInterest(t, formatters, data);
  const instruments = debtInstruments(t, formatters, data.debt);
  const maturity = debtMaturity(t, formatters, data.debt);
  const education = debtEducationComparison(t, formatters, data.account);
  if (lead === null || stock === null || history === null || holders === null) return null;
  if (interest === null || instruments === null || maturity === null) return null;
  const texts: Record<string, string> = {
    // Il confronto con l'UE entra nella frase solo se è dello stesso anno del debito in euro.
    debt: stock.year === data.debt.stock.at(-1)?.year ? `${lead} ${stock.union}` : lead,
    "debt-stock-key": stock.key,
    "debt-per-resident-method":
      perResident === null
        ? t`Il debito per abitante non è calcolato: Eurostat non ha ancora pubblicato i residenti al 1° gennaio dell’anno dopo.`
        : perResidentMethod(t, formatters, perResident),
    "debt-ratio-it-value": euros(t, formatters, stock.italy),
    "debt-ratio-eu-value": euros(t, formatters, stock.eu),
    "debt-ratio-gap-value": stock.gap,
    // La linea a 100 dice che cosa è: il PIL di un anno, il riferimento che il debito supera.
    "debt-ratio-scale-mid": t`${formatters.integer.format(YEAR_OF_GDP)} = PIL`,
    "debt-ratio-scale-high": t`${formatters.integer.format(stock.limit)}\u00a0€`,
    "debt-holder-scale-high": compactMoney(t, formatters, holders.total),
    "debt-instrument-scale-high": compactMoney(t, formatters, instruments.total),
    "debt-maturity-scale-high": compactMoney(t, formatters, maturity.total),
    "debt-history-label": history.label,
    "debt-history-value": history.value,
    "debt-holder-total-name": t`Totale dei detentori`,
    "debt-holder-total-value": compactMoney(t, formatters, holders.total),
    "debt-instrument-total-name": t`Totale per forma del debito`,
    "debt-instrument-total-value": compactMoney(t, formatters, instruments.total),
    "debt-maturity-total-name": t`Totale per durata all’emissione`,
    "debt-maturity-total-value": compactMoney(t, formatters, maturity.total),
    "debt-holders-label": holders.label,
    "debt-holders-value": holders.value,
    "debt-holders-note": holders.note,
    "debt-holders-caption": holders.caption,
    "debt-interest-label": interest.label,
    "debt-interest-value": interest.value,
    "debt-interest-note": interest.note,
    "debt-interest-state": interest.state,
    "debt-interest-break": interest.breaks,
    "debt-education-answer":
      education?.answer ?? t`Il confronto fra interessi e istruzione non è disponibile: mancano dati dello stesso anno nel rendiconto dello Stato.`,
    "debt-instruments-title": instruments.title,
    "debt-instruments-caption": instruments.caption,
    "debt-maturity-title": maturity.title,
    "debt-maturity-caption": maturity.caption
  };
  // Sopra ogni pila le sue monete, con un decimale come la risposta della scheda; sotto, il nome.
  for (let index = 0; index < HOLDER_PILES; index += 1) {
    const pile = holders.piles[index];
    texts[`debt-pile-${String(index + 1)}-name`] = pile === undefined ? "" : pileName(t, pile);
    texts[`debt-pile-${String(index + 1)}-value`] = pile === undefined ? "" : euros(t, formatters, pile.coins);
  }
  writeBars(texts, "debt-holder", holders.bars);
  writeBars(texts, "debt-instrument", instruments.bars);
  writeBars(texts, "debt-maturity", maturity.bars);
  return texts;
}

// Le larghezze di tutte le barre della pagina, per nome di data-lead-width (vedi debtTexts).
export function debtWidths(t: Translate, formatters: MoneyFormatters, data: DebtPageData): Readonly<Record<string, string>> | null {
  const stock = debtStock(t, formatters, data);
  const holders = debtHolders(t, formatters, data.debt);
  const instruments = debtInstruments(t, formatters, data.debt);
  const maturity = debtMaturity(t, formatters, data.debt);
  if (stock === null || holders === null || instruments === null || maturity === null) return null;
  const strip = dotStrip(stock.italy, stock.eu, stock.limit);
  const widths: Record<string, string> = {
    "debt-ratio-eu": widthStyle(strip.reference),
    "debt-ratio-gap-start": widthStyle(strip.gapStart),
    "debt-ratio-gap": widthStyle(strip.gap),
    "debt-ratio-year": widthStyle(Math.round((YEAR_OF_GDP / stock.limit) * 1000) / 10),
    "debt-holder-total": "100%",
    "debt-instrument-total": "100%",
    "debt-maturity-total": "100%"
  };
  for (let index = 0; index < HOLDER_PILES; index += 1) widths[`debt-roll-${String(index + 1)}`] = rollWidth(holders.piles[index]?.coins ?? 0);
  for (const [prefix, bars] of [
    ["debt-holder", holders.bars],
    ["debt-instrument", instruments.bars],
    ["debt-maturity", maturity.bars]
  ] as const)
    bars.forEach((bar, index) => {
      widths[`${prefix}-${String(index + 1)}`] = widthStyle(bar.width);
      widths[`${prefix}-${String(index + 1)}-gap`] = widthStyle(bar.offset);
    });
  return widths;
}

// Le altezze delle pile, per nome di data-lead-height: le monete di ciascuna per lo spessore di una
// moneta. Una pila che non c'è vale zero ed è nascosta dalla classe.
export function debtHeights(t: Translate, formatters: MoneyFormatters, data: DebtPageData): Readonly<Record<string, string>> | null {
  const holders = debtHolders(t, formatters, data.debt);
  if (holders === null) return null;
  const heights: Record<string, string> = {};
  for (let index = 0; index < HOLDER_PILES; index += 1) heights[`debt-pile-${String(index + 1)}`] = pileHeight(holders.piles[index]?.coins ?? 0);
  return heights;
}

// Le classi per nome di data-lead-class: le due barre dell'apertura e le pile, la prima nel colore
// della risposta, nascoste se non ci sono.
export function debtClasses(t: Translate, formatters: MoneyFormatters, data: DebtPageData): Readonly<Record<string, string>> | null {
  const stock = debtStock(t, formatters, data);
  const holders = debtHolders(t, formatters, data.debt);
  if (stock === null || holders === null) return null;
  const longest = Math.max(0, ...holders.piles.map(pile => pile.coins));
  const classes: Record<string, string> = {
    "debt-ratio-strip": `${pairBarsClass(stock.italy, stock.eu)} has-marks`,
    "debt-piles": longest <= ROLL_COINS ? "coin-stacks has-rolls" : "coin-stacks"
  };
  for (let index = 0; index < HOLDER_PILES; index += 1)
    classes[`debt-pile-${String(index + 1)}`] =
      holders.piles[index] === undefined ? "coin-stack is-missing-row" : `coin-stack${index === 0 ? " is-answer" : ""}`;
  return classes;
}
