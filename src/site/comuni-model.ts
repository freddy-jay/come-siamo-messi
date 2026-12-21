// /comuni su «Il dato parla da sé» (CLAUDE.md p.11): «Quanto spende il mio comune?» risposto con i
// pagamenti dei comuni italiani per residente nell'ultimo anno chiuso, poi sei domande: per che cosa
// pagano (cinque pile di monete), il tuo comune contro la mediana (due barre), le sue voci (uno
// scontrino), i mesi (dodici colonne), gli anni tolta l'inflazione (una linea) e il posto fra tutti i
// comuni. Frasi, cifre, larghezze, altezze e classi escono da qui: le scrive nell'HTML
// scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati e a ogni scelta (src/site/comuni-page.ts),
// e test/comuni.test.ts controlla che dicano quello che dicono gli snapshot. Foglia senza DOM.
//
// La fonte (scripts/sync-comuni.ts): SIOPE, pagamenti dei titoli 1 (spese correnti) e 2 (spese in conto
// capitale), cioè quello che un comune paga per funzionare e per investire; i rimborsi di prestiti e le
// partite di giro restano fuori, e i dettagli lo dicono. Calcoli del portale, dichiarati sulla pagina:
//
//   euro per residente = euro pagati ÷ residenti al 1° gennaio dello stesso anno (ISTAT)
//   mediana            = il valore di mezzo dei comuni messi in fila per euro per residente
//   euro di oggi       = euro dell'anno × indice NIC dell'ultimo anno ÷ indice NIC dell'anno
//
// Il confronto è fra importi, non fra servizi: un comune che paga di più non offre per forza di più.

import { barWidths, dotStrip, roundedLimit, widthStyle } from "./answer-bars.ts";
import type { CardTable } from "./card-table.ts";
import { pileHeight } from "./coin-piles.ts";
import { translator } from "./leads.ts";
import type { CsvFile } from "./csv.ts";
import { must } from "./errors.ts";
import { rankBars } from "./rank-bars.ts";
import { pairBarsClass } from "./scale-bars.ts";
import { escapeHtml, numberFormat, tidyLabel, type NumberFormat } from "./text.ts";
import type { ComuneRow, ComuniItems, ComuniLeftOut, ComuniListSnapshot, ComuniMonthPair, ComuniSnapshot, InflationSnapshot, Translate } from "./types.ts";

// Quante righe ha lo scontrino della terza domanda, e quante righe la classifica della sesta.
export const RECEIPT_LINES = 12;
// Quante pile ha la prima domanda (le quattro voci più alte e tutto il resto).
export const COIN_PILES = 5;

// --- I nomi -----------------------------------------------------------------------------------------

// Le voci SIOPE più frequenti fra le dodici più alte dei comuni, con un nome per chi legge; le altre
// tengono il nome ufficiale. Il codice e il nome ufficiale restano nella tabella dei dettagli.
function itemNames(t: Translate): Readonly<Record<string, string>> {
  return {
    "1.01.01.01.002": t`Stipendi del personale di ruolo`,
    "1.01.01.01.004": t`Indennità e altri compensi al personale di ruolo`,
    "1.01.01.01.006": t`Stipendi del personale a tempo determinato`,
    "1.01.02.01.001": t`Contributi per il personale`,
    "1.02.01.01.001": t`IRAP`,
    "1.03.01.02.999": t`Altri materiali di consumo`,
    "1.03.02.01.001": t`Indennità agli amministratori`,
    "1.03.02.05.004": t`Elettricità`,
    "1.03.02.05.006": t`Gas`,
    "1.03.02.05.999": t`Altre utenze`,
    "1.03.02.09.008": t`Manutenzione degli immobili`,
    "1.03.02.11.999": t`Altre prestazioni professionali`,
    "1.03.02.15.001": t`Trasporto pubblico`,
    "1.03.02.15.002": t`Trasporto scolastico`,
    "1.03.02.15.004": t`Raccolta dei rifiuti`,
    "1.03.02.15.005": t`Rifiuti in discarica`,
    "1.03.02.15.006": t`Mense scolastiche`,
    "1.03.02.15.008": t`Assistenza in strutture sociali`,
    "1.03.02.15.010": t`Asili nido`,
    "1.03.02.15.015": t`Illuminazione pubblica`,
    "1.03.02.15.999": t`Altri contratti di servizio pubblico`,
    "1.03.02.99.999": t`Altri servizi non classificati`,
    "1.04.01.01.001": t`Trasferimenti ai ministeri`,
    "1.04.01.02.003": t`Trasferimenti ad altri comuni`,
    "1.04.01.02.005": t`Trasferimenti alle unioni di comuni`,
    "1.04.01.02.018": t`Trasferimenti ai consorzi di enti locali`,
    "1.04.02.02.999": t`Assegni e sussidi assistenziali`,
    "1.04.02.05.999": t`Altri aiuti alle famiglie`,
    "1.04.03.99.999": t`Trasferimenti ad altre imprese`,
    "1.04.04.01.001": t`Contributi a istituzioni sociali private`,
    "1.07.05.04.003": t`Interessi sui mutui della Cassa depositi e prestiti`,
    "1.10.05.04.001": t`Spese per contenziosi`,
    "1.10.99.99.999": t`Altre spese correnti`,
    "2.02.01.04.002": t`Impianti`,
    "2.02.01.09.001": t`Edifici per abitazioni`,
    "2.02.01.09.002": t`Edifici commerciali`,
    "2.02.01.09.003": t`Edifici scolastici`,
    "2.02.01.09.010": t`Opere idrauliche`,
    "2.02.01.09.012": t`Strade`,
    "2.02.01.09.013": t`Altre vie di comunicazione`,
    "2.02.01.09.014": t`Sistemazione del suolo`,
    "2.02.01.09.015": t`Cimiteri`,
    "2.02.01.09.016": t`Impianti sportivi`,
    "2.02.01.09.017": t`Edifici per asili nido`,
    "2.02.01.09.018": t`Musei, teatri e biblioteche`,
    "2.02.01.09.019": t`Edifici per uffici e servizi`,
    "2.02.01.09.999": t`Altre opere e edifici`,
    "2.02.03.05.001": t`Incarichi professionali per le opere`,
    "2.05.99.99.999": t`Altre spese in conto capitale`
  };
}

// Il nome ufficiale di una voce SIOPE come lo legge una persona: accenti al loro posto («Indennita'»
// diventa «Indennità») e l'iniziale maiuscola.
export function officialItemName(name: string): string {
  const tidy = tidyLabel(name.trim());
  return tidy.charAt(0).toLocaleUpperCase("it") + tidy.slice(1);
}

export function itemName(t: Translate, code: string, official: string | undefined): string {
  return itemNames(t)[code] ?? officialItemName(official ?? code);
}

// I nomi delle pile della prima domanda: il macroaggregato in parole di tutti i giorni, il nome del piano
// dei conti nella tabella.
function groupName(t: Translate, code: string, official: string): string {
  switch (code) {
    case "1.01":
      return t`Personale`;
    case "1.03":
      return t`Beni e servizi`;
    case "1.04":
      return t`Trasferimenti`;
    case "2.02":
      return t`Investimenti`;
    case "altro":
      return t`Tutto il resto`;
    default:
      return official;
  }
}

// --- I numeri ----------------------------------------------------------------------------------------

interface Words {
  readonly integer: NumberFormat;
  readonly one: NumberFormat;
  readonly two: NumberFormat;
  // «1.515 €»
  readonly euro: (value: number) => string;
  // «344,75 €»
  readonly cents: (value: number) => string;
  // «947,1 mln €», «2,36 mld €», «645.321 €»: un importo intero di un comune.
  readonly compact: (value: number) => string;
  readonly month: (month: number) => string;
  readonly monthShort: (month: number) => string;
}

function words(t: Translate, locale: string): Words {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const two = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const long = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  const short = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  return {
    integer,
    one,
    two,
    euro: value => t`${integer.format(Math.round(value))}\u00a0€`,
    cents: value => t`${two.format(value)}\u00a0€`,
    compact: value =>
      value >= 1e9
        ? t`${two.format(value / 1e9)}\u00a0mld\u00a0€`
        : value >= 1e6
          ? t`${one.format(value / 1e6)}\u00a0mln\u00a0€`
          : t`${integer.format(Math.round(value))}\u00a0€`,
    month: month => long.format(Date.UTC(2001, month - 1, 1)),
    monthShort: month => short.format(Date.UTC(2001, month - 1, 1)).replace(/\.$/, "")
  };
}

// I miliardi con una cifra decimale («89,3 miliardi di euro»), per le frasi.
function billions(t: Translate, w: Words, value: number): string {
  return t`${w.one.format(value / 1e9)}\u00a0miliardi di euro`;
}

// Gli euro per residente dell'Italia: tutto il pagato diviso per tutti i residenti.
export function nationalPerResident(data: ComuniSnapshot): number {
  return data.core / data.residents;
}

// --- Il comune scelto ---------------------------------------------------------------------------------

// Un comune dell'elenco con le sue voci (arrivano dal file della sua regione).
export interface ComuneChoice {
  readonly istat: string;
  readonly name: string;
  readonly province: string;
  readonly residents: number | null;
  readonly euros: number;
  readonly items: ComuniItems;
  readonly names: Readonly<Record<string, string>>;
  // I dodici mesi del comune scelto; null per il comune d'esempio, che nella quarta domanda lascia l'Italia.
  readonly months: readonly ComuniMonthPair[] | null;
}

// Il comune d'esempio dello scontrino, quando chi legge non ne ha scelto uno.
export function exampleChoice(data: ComuniSnapshot): ComuneChoice {
  const example = data.example;
  return {
    istat: example.istat,
    name: example.name,
    province: example.province,
    residents: example.residents,
    euros: example.euros,
    items: { items: example.items, rest: example.rest },
    names: example.names,
    months: null
  };
}

// Un comune dell'elenco come lo legge la pagina.
export interface Comune {
  readonly istat: string;
  readonly name: string;
  readonly province: string;
  readonly region: string;
  readonly residents: number | null;
  readonly euros: number;
}

export function comuniOf(list: ComuniListSnapshot): readonly Comune[] {
  return list.rows.map(([istat, name, province, region, residents, euros]: ComuneRow) => ({ istat, name, province, region, residents, euros }));
}

// Il testo di ricerca di un comune: «Roma (RM)». Due comuni con lo stesso nome hanno sigle diverse.
export function comuneLabel(comune: Pick<Comune, "name" | "province">): string {
  return `${comune.name} (${comune.province})`;
}

// Un testo per il confronto: senza accenti e maiuscole, gli spazi ridotti a uno.
export function searchKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("it")
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// Il comune che risponde a quello che chi legge ha scritto: il nome con la sigla («Roma (RM)»), o il
// solo nome se nessun altro comune si chiama così, o il nome italiano di un comune bilingue
// («Bolzano» per «Bolzano/Bozen»). null se non risponde nessuno, o se il nome vale per più comuni.
export function findComune(comuni: readonly Comune[], query: string): Comune | null {
  const key = searchKey(query);
  if (key === "") return null;
  const exact = comuni.filter(comune => searchKey(comuneLabel(comune)) === key);
  if (exact.length === 1) return exact[0] ?? null;
  const byName = comuni.filter(comune => searchKey(comune.name) === key || comune.name.split("/").some(part => searchKey(part) === key));
  return byName.length === 1 ? (byName[0] ?? null) : null;
}

// L'ordine dei suggerimenti della ricerca: dal comune con più residenti, così «San» propone prima i
// comuni grandi; a parità, per nome. Il browser filtra i suggerimenti tenendo quest'ordine.
export function bySize(comuni: readonly Comune[]): readonly Comune[] {
  return [...comuni].sort((a, b) => (b.residents ?? 0) - (a.residents ?? 0) || a.name.localeCompare(b.name, "it"));
}

// Quanti comuni cominciano o contengono il testo scritto: serve a dire «nessun comune» senza aspettare
// che il nome sia intero.
export function hasPartialMatch(comuni: readonly Comune[], query: string): boolean {
  const key = searchKey(query);
  return key === "" || comuni.some(comune => searchKey(comuneLabel(comune)).includes(key));
}

// --- Domanda 1: per che cosa pagano ---------------------------------------------------------------

interface Pile {
  readonly code: string;
  readonly name: string;
  readonly official: string;
  readonly euros: number;
  // Le monete su 100, non arrotondate (altezza) e come stampate (una cifra decimale; l'ultima pila è 100
  // meno le altre, così le cifre stampate fanno 100).
  readonly coins: number;
  readonly printed: number;
}

function piles(t: Translate, data: ComuniSnapshot): readonly Pile[] {
  const groups = data.groups.slice(0, COIN_PILES);
  const rounded = groups.map(group => Math.round((group.euros / data.core) * 1000) / 10);
  return groups.map((group, index) => ({
    code: group.code,
    name: groupName(t, group.code, group.name),
    official: group.name,
    euros: group.euros,
    coins: (group.euros / data.core) * 100,
    printed:
      index === groups.length - 1 ? Math.round((100 - rounded.slice(0, -1).reduce((sum, value) => sum + value, 0)) * 10) / 10 : must(rounded[index], "quota")
  }));
}

const PILE_TONES = ["is-answer", "tone-1", "tone-2", "tone-3", "tone-rest"] as const;

function pileTexts(t: Translate, w: Words, data: ComuniSnapshot): Record<string, string> {
  const texts: Record<string, string> = {
    "comuni-coins-key": t`Ogni 100 euro pagati dai comuni nel ${data.year}`
  };
  piles(t, data).forEach((pile, index) => {
    texts[`comuni-coin-${String(index + 1)}-value`] = t`${w.one.format(pile.printed)}\u00a0€`;
    texts[`comuni-coin-${String(index + 1)}-name`] = pile.name;
  });
  return texts;
}

// --- Domanda 2: il tuo comune e la mediana ----------------------------------------------------------

interface Pair {
  readonly answerName: string;
  readonly referenceName: string;
  // Euro per residente arrotondati all'euro, quelli che la pagina scrive; la distanza è fra i due.
  readonly answer: number;
  readonly reference: number;
  readonly limit: number;
}

function pair(t: Translate, data: ComuniSnapshot, choice: Comune | null): Pair | null {
  const median = Math.round(data.median);
  if (choice === null) {
    const reference = Math.round(nationalPerResident(data));
    return {
      answerName: t`Comune mediano`,
      referenceName: t`Italia, tutti i residenti`,
      answer: median,
      reference,
      limit: roundedLimit([median, reference])
    };
  }
  if (choice.residents === null || !(choice.residents > 0)) return null;
  const answer = Math.round(choice.euros / choice.residents);
  return { answerName: choice.name, referenceName: t`Comune mediano`, answer, reference: median, limit: roundedLimit([answer, median]) };
}

// Una tacca della scala: intera quando lo è, altrimenti con un decimale («2,5», mai «3» per 2,5).
function tickLabel(w: Words, value: number): string {
  return Number.isInteger(value) ? w.integer.format(value) : w.one.format(value);
}

// Senza residenti del comune scelto resta la sola barra della mediana, sulla sua scala.
function medianLimit(data: ComuniSnapshot): number {
  return roundedLimit([Math.round(data.median)]);
}

function pairTexts(t: Translate, w: Words, data: ComuniSnapshot, choice: Comune | null): Record<string, string> {
  const bars = pair(t, data, choice);
  if (bars === null) {
    const name = choice === null ? "" : choice.name;
    return {
      "comuni-pair-label": t`${name}: ISTAT non pubblica i residenti al 1° gennaio ${data.year}, e senza residenti non c'è una cifra per residente`,
      "comuni-pair-value": "",
      "comuni-pair-name-1": name,
      "comuni-pair-value-1": "",
      "comuni-pair-name-2": t`Comune mediano`,
      "comuni-pair-value-2": w.euro(data.median),
      "comuni-pair-note": "",
      "comuni-pair-scale-mid": tickLabel(w, medianLimit(data) / 2),
      "comuni-pair-scale-high": t`${w.integer.format(medianLimit(data))}\u00a0€`
    };
  }
  const gap = Math.abs(bars.answer - bars.reference);
  const side =
    bars.answer === bars.reference
      ? choice === null
        ? t`uguale al dato italiano`
        : t`uguale alla mediana`
      : bars.answer < bars.reference
        ? choice === null
          ? t`${w.euro(gap)} in meno del dato italiano`
          : t`${w.euro(gap)} in meno della mediana`
        : choice === null
          ? t`${w.euro(gap)} in più del dato italiano`
          : t`${w.euro(gap)} in più della mediana`;
  return {
    "comuni-pair-label":
      choice === null
        ? t`Il comune mediano (quello di mezzo) nel ${data.year} ha pagato per residente`
        : t`${choice.name} nel ${data.year} ha pagato per residente`,
    "comuni-pair-value": w.euro(bars.answer),
    "comuni-pair-name-1": bars.answerName,
    "comuni-pair-value-1": w.euro(bars.answer),
    "comuni-pair-name-2": bars.referenceName,
    "comuni-pair-value-2": w.euro(bars.reference),
    "comuni-pair-note": side,
    "comuni-pair-scale-mid": tickLabel(w, bars.limit / 2),
    "comuni-pair-scale-high": t`${w.integer.format(bars.limit)}\u00a0€`
  };
}

// --- Domanda 3: le voci del comune ---------------------------------------------------------------------

export interface ReceiptLine {
  readonly code: string;
  readonly name: string;
  readonly official: string;
  readonly euros: number;
  // Euro per residente con i centesimi, come stampati.
  readonly perResident: number;
  readonly width: number;
}

export interface Receipt {
  readonly name: string;
  readonly residents: number;
  readonly lines: readonly ReceiptLine[];
  readonly rest: number;
  // La riga delle altre voci come stampata: il totale stampato meno le righe stampate, così le cifre
  // dello scontrino fanno il totale.
  readonly restPerResident: number;
  readonly total: number;
  readonly totalPerResident: number;
}

const cents2 = (value: number): number => Math.round(value * 100) / 100;

export function receipt(t: Translate, choice: ComuneChoice): Receipt | null {
  const residents = choice.residents;
  if (residents === null || !(residents > 0)) return null;
  const perResident = choice.items.items.map(([, euros]) => cents2(euros / residents));
  const widths = barWidths(perResident);
  const totalPerResident = cents2(choice.euros / residents);
  const shown = perResident.reduce((sum, value) => sum + value, 0);
  return {
    name: choice.name,
    residents,
    lines: choice.items.items.map(([code, euros], index) => ({
      code,
      name: itemName(t, code, choice.names[code]),
      official: officialItemName(choice.names[code] ?? code),
      euros,
      perResident: must(perResident[index], "voce"),
      width: must(widths[index], "larghezza")
    })),
    rest: choice.items.rest,
    restPerResident: cents2(totalPerResident - shown),
    total: choice.euros,
    totalPerResident
  };
}

function receiptTexts(t: Translate, w: Words, data: ComuniSnapshot, choice: ComuneChoice, example: boolean): Record<string, string> {
  const bill = receipt(t, choice);
  const texts: Record<string, string> = {};
  for (let index = 1; index <= RECEIPT_LINES; index += 1) {
    const line = bill?.lines[index - 1];
    texts[`comuni-line-${String(index)}-name`] = line?.name ?? "";
    texts[`comuni-line-${String(index)}-value`] = line === undefined ? "" : w.cents(line.perResident);
    texts[`comuni-line-${String(index)}-amount`] = line === undefined ? "" : w.compact(line.euros);
  }
  if (bill === null) {
    return {
      ...texts,
      "comuni-receipt-label": t`${choice.name}: senza i residenti ISTAT lo scontrino per residente non si può fare`,
      "comuni-receipt-value": "",
      "comuni-receipt-head": choice.name,
      "comuni-line-rest-name": "",
      "comuni-line-rest-value": "",
      "comuni-line-rest-amount": "",
      "comuni-receipt-total": "",
      "comuni-receipt-foot": t`In tutto ${w.compact(choice.euros)}`
    };
  }
  const first = must(bill.lines[0], "prima voce");
  const others = choice.items.items.length < RECEIPT_LINES ? 0 : 1;
  return {
    ...texts,
    "comuni-receipt-label": example
      ? t`A ${bill.name}, per esempio, la voce più alta nel ${data.year} è «${first.name}»`
      : t`A ${bill.name} la voce più alta nel ${data.year} è «${first.name}»`,
    "comuni-receipt-value": t`${w.cents(first.perResident)} per residente`,
    "comuni-receipt-head": t`${bill.name} · ${data.year} · euro per residente`,
    "comuni-line-rest-name": others ? t`Tutte le altre voci insieme` : "",
    "comuni-line-rest-value": others ? w.cents(bill.restPerResident) : "",
    "comuni-line-rest-amount": others ? w.compact(bill.rest) : "",
    "comuni-receipt-total": w.cents(bill.totalPerResident),
    "comuni-receipt-foot": t`In tutto ${w.compact(bill.total)}, ${w.integer.format(bill.residents)} residenti`
  };
}

// --- Domanda 4: i mesi -------------------------------------------------------------------------------

export type MonthScope = "core" | "all";

// La scala delle colonne: la stessa per i due perimetri, così cambiare perimetro non cambia la misura.
export function monthLimit(data: ComuniSnapshot): number {
  return roundedLimit(data.months.map(month => Math.max(month.core, month.all)));
}

function monthValue(month: ComuniSnapshot["months"][number], scope: MonthScope): number {
  return scope === "core" ? month.core : month.all;
}

function peakMonth(data: ComuniSnapshot, scope: MonthScope): ComuniSnapshot["months"][number] {
  return data.months.reduce((best, month) => (monthValue(month, scope) > monthValue(best, scope) ? month : best));
}

// I mesi del comune scelto come euro su 100 del suo anno, accanto agli stessi dell'Italia: così un
// comune piccolo e l'Italia si confrontano sulla stessa scala. null senza un comune scelto, o se un mese è
// negativo o l'anno non è positivo (una quota su una base che cambia segno non si disegna). La scala
// arriva a un multiplo di 4, così le quattro tacche sono numeri interi.
export interface MonthShares {
  readonly name: string;
  readonly own: readonly number[];
  readonly italy: readonly number[];
  readonly limit: number;
}

export function monthShares(data: ComuniSnapshot, choice: ComuneChoice | null, scope: MonthScope): MonthShares | null {
  const months = choice?.months ?? null;
  if (choice === null || months?.length !== 12) return null;
  const own = months.map(([core, all]) => (scope === "core" ? core : all));
  const italy = data.months.map(month => monthValue(month, scope));
  const total = own.reduce((sum, value) => sum + value, 0);
  const italyTotal = italy.reduce((sum, value) => sum + value, 0);
  if (!(total > 0) || !(italyTotal > 0) || own.some(value => value < 0)) return null;
  const ownShares = own.map(value => (100 * value) / total);
  const italyShares = italy.map(value => (100 * value) / italyTotal);
  return { name: choice.name, own: ownShares, italy: italyShares, limit: 4 * Math.ceil(Math.max(...ownShares, ...italyShares) / 4) };
}

function monthTexts(t: Translate, w: Words, data: ComuniSnapshot, scope: MonthScope, shares: MonthShares | null): Record<string, string> {
  if (shares !== null) {
    const peak = shares.own.reduce((best, value, index) => (value > (shares.own[best] ?? 0) ? index : best), 0);
    const texts: Record<string, string> = {
      "comuni-months-label":
        scope === "core"
          ? t`Nel ${data.year}, per gestione e investimenti, ${shares.name} ha pagato più a ${w.month(peak + 1)} che in ogni altro mese`
          : t`Nel ${data.year}, contando tutti i pagamenti, ${shares.name} ha pagato più a ${w.month(peak + 1)} che in ogni altro mese`,
      "comuni-months-value": t`${w.one.format(shares.own[peak] ?? 0)}\u00a0euro su 100 dell’anno`,
      "comuni-months-key":
        scope === "core"
          ? t`${shares.name}, ${data.year}: su 100 euro pagati nell’anno per gestione e investimenti, quanti nel mese. Il segno tratteggiato è l’Italia (calcolo del portale)`
          : t`${shares.name}, ${data.year}: su 100 euro pagati nell’anno, tutti i pagamenti, quanti nel mese. Il segno tratteggiato è l’Italia (calcolo del portale)`
    };
    for (let tick = 1; tick <= 4; tick += 1) texts[`comuni-months-tick-${String(tick)}`] = tickLabel(w, (shares.limit / 4) * tick);
    shares.own.forEach((value, index) => {
      texts[`comuni-month-${String(index + 1)}-name`] = w.monthShort(index + 1);
      texts[`comuni-month-${String(index + 1)}-value`] = w.one.format(value);
    });
    return texts;
  }
  const peak = peakMonth(data, scope);
  const limit = monthLimit(data);
  const texts: Record<string, string> = {
    "comuni-months-label":
      scope === "core"
        ? t`Nel ${data.year}, per gestione e investimenti, i comuni hanno pagato più a ${w.month(peak.month)} che in ogni altro mese`
        : t`Nel ${data.year}, contando tutti i pagamenti, i comuni hanno pagato più a ${w.month(peak.month)} che in ogni altro mese`,
    "comuni-months-value": t`${w.two.format(monthValue(peak, scope) / 1e9)}\u00a0miliardi di euro`,
    "comuni-months-key":
      scope === "core"
        ? t`Italia, ${data.year}: miliardi di euro pagati nel mese per gestione e investimenti`
        : t`Italia, ${data.year}: miliardi di euro pagati nel mese, tutti i pagamenti`
  };
  for (let tick = 1; tick <= 4; tick += 1) texts[`comuni-months-tick-${String(tick)}`] = tickLabel(w, ((limit / 4) * tick) / 1e9);
  data.months.forEach(month => {
    texts[`comuni-month-${String(month.month)}-name`] = w.monthShort(month.month);
    texts[`comuni-month-${String(month.month)}-value`] = w.two.format(monthValue(month, scope) / 1e9);
  });
  return texts;
}

// La tabella dei mesi con un comune scelto: i suoi euro, titoli 1 e 2 e tutti i titoli, e le quote su 100
// dell'anno sue e dell'Italia, calcoli del portale.
function comuneMonthsTable(t: Translate, w: Words, data: ComuniSnapshot, choice: ComuneChoice | null): CardTable | null {
  const core = monthShares(data, choice, "core");
  const months = choice?.months ?? null;
  if (choice === null || months === null || core === null) return null;
  return {
    caption: t`${choice.name}, ${data.year}: euro pagati nel mese, arrotondati all’euro, e su 100 euro dell’anno quanti nel mese, per il comune e per l’Italia (titoli 1 e 2). Le quote sono calcoli del portale.`,
    head: [t`Mese`, t`Titoli 1 e 2`, t`Tutti i titoli`, t`Su 100, comune`, t`Su 100, Italia`],
    rows: months.map(([own, all], index) => [
      w.month(index + 1),
      w.integer.format(own),
      w.integer.format(all),
      w.one.format(core.own[index] ?? 0),
      w.one.format(core.italy[index] ?? 0)
    ])
  };
}

// --- Domanda 5: gli anni, tolta l'inflazione -------------------------------------------------------------

export interface RealYear {
  readonly year: number;
  readonly nominal: number;
  readonly value: number;
}

export interface RealHistory {
  readonly baseYear: number;
  readonly points: readonly RealYear[];
  // Le regioni tolte da tutti gli anni, con gli anni in cui il file SIOPE non le ha.
  readonly without: readonly ComuniLeftOut[];
}

// Gli euro per residente di ogni anno, a prezzi dell'ultimo anno della serie: solo gli anni che l'indice
// NIC copre, nessuna stima. null senza indice o con meno di due anni.
export function realHistory(data: ComuniSnapshot, inflation: InflationSnapshot | null): RealHistory | null {
  if (inflation === null) return null;
  const base = inflation.index[String(data.year)];
  if (base === undefined || !(base > 0)) return null;
  const points = data.series.flatMap(row => {
    const index = inflation.index[String(row.year)];
    if (index === undefined || !(index > 0) || !(row.residents > 0)) return [];
    const nominal = row.core / row.residents;
    return [{ year: row.year, nominal, value: (nominal * base) / index }];
  });
  return points.length >= 2 ? { baseYear: data.year, points, without: data.seriesWithout } : null;
}

// «Sardegna», «Sardegna e Molise»: i nomi delle regioni tolte, per il titolo del grafico.
function regionList(t: Translate, without: readonly ComuniLeftOut[]): string {
  const names = without.map(item => item.region);
  const last = names.at(-1) ?? "";
  return names.length > 1 ? t`${names.slice(0, -1).join(", ")} e ${last}` : last;
}

function historyTexts(t: Translate, w: Words, history: RealHistory | null): Record<string, string> {
  if (history === null) return {};
  const first = must(history.points[0], "primo anno");
  const last = must(history.points.at(-1), "ultimo anno");
  const change = Math.round(last.value) - Math.round(first.value);
  const without = history.without;
  const regions = regionList(t, without);
  const years = [...new Set(without.flatMap(item => item.missingIn))].sort((a, b) => a - b).map(String);
  return {
    "comuni-history-label":
      change >= 0
        ? t`Dal ${first.year} al ${last.year}, tolta l’inflazione, i pagamenti dei comuni per residente sono aumentati di`
        : t`Dal ${first.year} al ${last.year}, tolta l’inflazione, i pagamenti dei comuni per residente sono diminuiti di`,
    "comuni-history-value": w.euro(Math.abs(change)),
    "comuni-history-note": [
      t`Nel ${first.year} erano ${w.euro(first.nominal)} di allora, pari a ${w.euro(first.value)} del ${last.year}.`,
      ...(without.length === 0
        ? []
        : [
            without.length === 1
              ? t`In ogni anno mancano i comuni di una regione (${regions}): il file SIOPE del ${years.join(", ")} non li ha, e così tutti gli anni contano gli stessi comuni.`
              : t`In ogni anno mancano i comuni di ${without.length} regioni (${regions}): il file SIOPE del ${years.join(", ")} non li ha, e così tutti gli anni contano gli stessi comuni.`
          ])
    ].join(" "),
    "comuni-history-title":
      without.length === 0
        ? t`Pagamenti dei comuni per residente, in euro del ${history.baseYear}`
        : without.length === 1
          ? t`Pagamenti dei comuni per residente, in euro del ${history.baseYear}, ${regions} esclusa`
          : t`Pagamenti dei comuni per residente, in euro del ${history.baseYear}, ${regions} escluse`
  };
}

// --- Domanda 6: tutti i comuni -------------------------------------------------------------------------

export type RankMeasure = "per" | "abs";

export function measureValue(comune: Comune, measure: RankMeasure): number | null {
  if (measure === "abs") return comune.euros;
  return comune.residents !== null && comune.residents > 0 ? comune.euros / comune.residents : null;
}

export interface RankRow {
  readonly comune: Comune;
  readonly rank: number;
  readonly value: number;
}

export interface Ranking {
  readonly measure: RankMeasure;
  // Tutti i comuni con un valore, dal più alto; a parità, per codice ISTAT.
  readonly rows: readonly RankRow[];
}

export function ranking(comuni: readonly Comune[], measure: RankMeasure): Ranking {
  const valued = comuni.flatMap(comune => {
    const value = measureValue(comune, measure);
    return value === null ? [] : [{ comune, value }];
  });
  valued.sort((a, b) => b.value - a.value || a.comune.istat.localeCompare(b.comune.istat));
  // Il posto conta i comuni che hanno pagato di più: due valori uguali hanno lo stesso posto.
  const rows: RankRow[] = [];
  valued.forEach((item, index) => {
    const previous = rows[index - 1];
    rows.push({ comune: item.comune, value: item.value, rank: previous?.value === item.value ? previous.rank : index + 1 });
  });
  return { measure, rows };
}

export interface Place {
  readonly row: RankRow;
  readonly count: number;
  readonly higher: number;
  readonly lower: number;
}

export function place(rank: Ranking, istat: string): Place | null {
  const row = rank.rows.find(item => item.comune.istat === istat);
  if (row === undefined) return null;
  const higher = rank.rows.filter(item => item.value > row.value).length;
  const lower = rank.rows.filter(item => item.value < row.value).length;
  return { row, count: rank.rows.length, higher, lower };
}

// «0», «meno di 0,1», «25,2», «più di 99,9», «100»: comuni su 100. Mai «0,0» o «100,0» quando non è
// vero: zero vuol dire nessuno, cento tutti.
export function perHundred(w: Pick<Words, "one">, t: Translate, part: number, count: number): string {
  if (part === 0) return "0";
  if (part === count) return "100";
  const value = (100 * part) / count;
  if (value < 0.05) return t`meno di ${w.one.format(0.1)}`;
  if (value > 99.95) return t`più di ${w.one.format(99.9)}`;
  return w.one.format(value);
}

function rankMoney(w: Words, measure: RankMeasure, value: number): string {
  return measure === "per" ? w.euro(value) : w.compact(value);
}

function rankTexts(t: Translate, w: Words, data: ComuniSnapshot, where: Place | null, measure: RankMeasure, example: boolean): Record<string, string> {
  if (where === null) {
    return { "comuni-rank-label": t`Per questo comune ISTAT non pubblica i residenti: il posto per residente non si può calcolare`, "comuni-rank-value": "" };
  }
  const name = where.row.comune.name;
  const amount = rankMoney(w, measure, where.row.value);
  const label =
    measure === "per"
      ? example
        ? t`${name}, per esempio, nel ${data.year}: ${amount} per residente. Il suo posto, dal comune che ha pagato di più:`
        : t`${name} nel ${data.year}: ${amount} per residente. Il suo posto, dal comune che ha pagato di più:`
      : example
        ? t`${name}, per esempio, nel ${data.year}: ${amount} in tutto. Il suo posto, dal comune che ha pagato di più:`
        : t`${name} nel ${data.year}: ${amount} in tutto. Il suo posto, dal comune che ha pagato di più:`;
  return { "comuni-rank-label": label, "comuni-rank-value": t`${w.integer.format(where.row.rank)}º su ${w.integer.format(where.count)}` };
}

// --- Domanda 6, il disegno: tutti i comuni per fascia --------------------------------------------------

// Una fascia dell'istogramma: da from (compreso) a to (escluso); to null è l'ultima fascia, aperta.
export interface HistogramBin {
  readonly from: number;
  readonly to: number | null;
  readonly count: number;
}

export interface Histogram {
  readonly measure: RankMeasure;
  readonly bins: readonly HistogramBin[];
  readonly most: number;
  // La fascia del comune scelto.
  readonly chosen: number;
  // Il comune più alto: nell'ultima fascia aperta finiscono valori molto lontani.
  readonly top: RankRow;
}

const NICE_STEPS = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000] as const;
const HISTOGRAM_BINS = 20;

// Le fasce. Per residente: larghe uguali da zero fino a coprire 98 comuni su 100, e l'ultima aperta per i
// pochi comuni piccolissimi molto più in alto (un'opera grande divisa per cento residenti). In totale i
// pagamenti vanno da migliaia a miliardi di euro, e le soglie crescono 1, 2, 5, 10.
export function histogramEdges(values: readonly number[], measure: RankMeasure): { readonly edges: readonly number[]; readonly open: boolean } {
  const sorted = [...values].sort((a, b) => a - b);
  const max = sorted.at(-1) ?? 0;
  if (measure === "abs") {
    const min = Math.max(1, sorted[0] ?? 1);
    const edges: number[] = [];
    for (let power = Math.floor(Math.log10(min)); (edges.at(-1) ?? 0) <= max; power += 1) {
      for (const mantissa of [1, 2, 5]) edges.push(mantissa * 10 ** power);
    }
    while (edges.length > 2 && (edges[1] ?? 0) <= min) edges.shift();
    while (edges.length > 2 && (edges.at(-2) ?? 0) > max) edges.pop();
    return { edges, open: false };
  }
  const high = sorted[Math.floor(0.98 * (sorted.length - 1))] ?? max;
  const step = NICE_STEPS.find(candidate => candidate * HISTOGRAM_BINS >= high) ?? 10000;
  const bins = Math.max(1, Math.min(HISTOGRAM_BINS, Math.ceil(max / step)));
  const edges = Array.from({ length: bins + 1 }, (_, index) => index * step);
  return { edges, open: max >= (edges.at(-1) ?? 0) };
}

export function histogram(rank: Ranking, istat: string): Histogram | null {
  const top = rank.rows[0];
  const chosenRow = rank.rows.find(row => row.comune.istat === istat);
  if (top === undefined || chosenRow === undefined) return null;
  const { edges, open } = histogramEdges(
    rank.rows.map(row => row.value),
    rank.measure
  );
  const ranges = edges.flatMap((from, index) => {
    const to = edges[index + 1] ?? null;
    return to === null && !open ? [] : [{ from, to }];
  });
  const binOf = (value: number): number => {
    const index = ranges.findIndex(bin => value >= bin.from && (bin.to === null || value < bin.to));
    return index < 0 ? ranges.length - 1 : index;
  };
  const counts = ranges.map(() => 0);
  for (const row of rank.rows) {
    const index = binOf(row.value);
    counts[index] = (counts[index] ?? 0) + 1;
  }
  return {
    measure: rank.measure,
    bins: ranges.map((bin, index) => ({ ...bin, count: counts[index] ?? 0 })),
    most: Math.max(...counts),
    chosen: binOf(chosenRow.value),
    top
  };
}

// «1 mln», «200 mila», «5 mld»: le soglie delle fasce in totale, sull'asse.
function shortMoney(t: Translate, w: Words, value: number): string {
  if (value >= 1e9) return t`${w.integer.format(value / 1e9)}\u00a0mld`;
  if (value >= 1e6) return t`${w.integer.format(value / 1e6)}\u00a0mln`;
  if (value >= 1e3) return t`${w.integer.format(value / 1e3)}\u00a0mila`;
  return w.integer.format(value);
}

export interface HistogramColumn {
  readonly height: string;
  // L'altezza in percento, non scritta: il nome del comune sta sopra la sua colonna e le due vicine.
  readonly level: number;
  // L'etichetta sotto la colonna, vuota dove non c'è posto.
  readonly label: string;
  readonly chosen: boolean;
}

export interface HistogramTexts {
  readonly title: string;
  readonly aria: string;
  readonly unit: string;
  readonly most: string;
  readonly name: string;
  readonly less: string;
  readonly more: string;
  readonly top: string;
  readonly columns: readonly HistogramColumn[];
  // Il centro della colonna del comune, in percento della larghezza.
  readonly at: number;
}

export function histogramTexts(t: Translate, locale: string, data: ComuniSnapshot, shape: Histogram, where: Place): HistogramTexts {
  const w = words(t, locale);
  const per = shape.measure === "per";
  const count = shape.bins.length;
  const every = Math.max(1, Math.round(count / 5));
  const columns = shape.bins.map((bin, index): HistogramColumn => {
    const edge = per ? w.integer.format(bin.from) : shortMoney(t, w, bin.from);
    // Un'etichetta ogni tanto, e nessuna troppo vicina a quella dell'ultima fascia aperta.
    const crowded = shape.bins.at(-1)?.to === null && index < count - 1 && index >= count - 1 - every;
    const shown =
      bin.to === null
        ? t`${edge} e più`
        : crowded
          ? ""
          : per
            ? index % every === 0
              ? edge
              : ""
            : String(bin.from).startsWith("1") && index % 3 === 0
              ? edge
              : "";
    const level = Math.round((bin.count / shape.most) * 100000) / 1000;
    return { height: widthStyle(level), level, label: shown, chosen: index === shape.chosen };
  });
  const name = where.row.comune.name;
  const many = (value: number): string => (value === 1 ? t`1 comune` : t`${w.integer.format(value)} comuni`);
  return {
    title: per
      ? t`I ${w.integer.format(where.count)} comuni per euro pagati per residente nel ${data.year}`
      : t`I ${w.integer.format(where.count)} comuni per euro pagati in tutto nel ${data.year}`,
    aria: t`Quanti comuni in ogni fascia di pagamento, dalla più bassa alla più alta: ${name} è nella fascia evidenziata, ha pagato più di ${w.integer.format(where.lower)} comuni e meno di ${w.integer.format(where.higher)}.`,
    unit: per ? t`euro per residente` : t`euro in tutto, soglie che crescono per 1, 2, 5`,
    most: many(shape.most),
    name,
    less: perHundred(w, t, where.lower, where.count),
    more: perHundred(w, t, where.higher, where.count),
    top: per ? t`il più alto: ${comuneLabel(shape.top.comune)}, ${rankMoney(w, shape.measure, shape.top.value)}` : "",
    columns,
    at: Math.round(((shape.chosen + 0.5) / count) * 100000) / 1000
  };
}

// L'istogramma come HTML (.comuni-histogram): le colonne dalla fascia più bassa alla più alta, la fascia
// del comune in primo piano, chi ha pagato meno a sinistra e chi ha pagato di più a destra.
export function histogramMarkup(texts: HistogramTexts, t: Translate): string {
  // Il nome sta sopra la sua colonna; vicino ai bordi si allinea al bordo invece di uscire dal disegno.
  const side = texts.at < 20 ? " is-start" : texts.at > 80 ? " is-end" : "";
  const chosen = texts.columns.findIndex(column => column.chosen);
  const above = widthStyle(Math.max(...texts.columns.slice(Math.max(0, chosen - 1), chosen + 2).map(column => column.level)));
  const columns = texts.columns
    .map(column => {
      const mark = column.chosen ? `<b class="comuni-histogram-mark${side}" style="bottom:calc(${above} + 4px)">${escapeHtml(texts.name)}</b>` : "";
      const label = column.label === "" ? "" : `<span>${escapeHtml(column.label)}</span>`;
      return `<li${column.chosen ? ` class="is-answer"` : ""}><i style="height:${column.height}"></i>${mark}${label}</li>`;
    })
    .join("");
  return `<p class="class-place-title">${escapeHtml(texts.title)}</p>
<div class="comuni-histogram" role="img" aria-label="${escapeHtml(texts.aria)}">
<p class="comuni-histogram-top" aria-hidden="true"><span>${escapeHtml(texts.most)}</span>${texts.top === "" ? "" : `<small>${escapeHtml(texts.top)}</small>`}</p>
<ol class="comuni-histogram-columns" aria-hidden="true">${columns}</ol>
<p class="comuni-histogram-unit" aria-hidden="true">${escapeHtml(texts.unit)}</p>
<p class="comuni-histogram-split" aria-hidden="true"><span>← <b>${escapeHtml(texts.less)}</b> ${escapeHtml(t`su 100 hanno pagato meno`)}</span><span><b>${escapeHtml(texts.more)}</b> ${escapeHtml(t`su 100 hanno pagato di più`)} →</span></p>
</div>`;
}

// --- Domanda 6, il confronto con i comuni della stessa grandezza ---------------------------------------

// Le soglie delle classi di residenti: un comune si confronta con quelli della sua grandezza.
export const SIZE_LIMITS = [1000, 5000, 20000, 100000, 500000] as const;

export interface SizeClass {
  readonly from: number;
  readonly to: number | null;
}

export function sizeClass(residents: number): SizeClass {
  let from = 0;
  for (const limit of SIZE_LIMITS) {
    if (residents < limit) return { from, to: limit };
    from = limit;
  }
  return { from, to: null };
}

export interface PeerRow {
  readonly row: RankRow;
  // Il posto fra i comuni della stessa classe.
  readonly rank: number;
}

export interface Peers {
  readonly size: SizeClass;
  readonly count: number;
  // Le righe disegnate: le tre più alte, il comune con chi gli sta sopra e sotto, la più bassa; null dove
  // la fila salta dei comuni.
  readonly rows: readonly (PeerRow | null)[];
}

const PEERS_ALL = 9;

export function peers(rank: Ranking, istat: string): Peers | null {
  const chosen = rank.rows.find(row => row.comune.istat === istat);
  const residents = chosen?.comune.residents ?? null;
  if (chosen === undefined || residents === null) return null;
  const size = sizeClass(residents);
  const ranked: PeerRow[] = [];
  for (const row of rank.rows) {
    const people = row.comune.residents;
    if (people === null || people < size.from || (size.to !== null && people >= size.to)) continue;
    const previous = ranked.at(-1);
    ranked.push({ row, rank: previous?.row.value === row.value ? previous.rank : ranked.length + 1 });
  }
  const at = ranked.findIndex(peer => peer.row === chosen);
  const keep =
    ranked.length <= PEERS_ALL
      ? ranked.map((_, index) => index)
      : [...new Set([0, 1, 2, at - 1, at, at + 1, ranked.length - 1])].filter(index => index >= 0 && index < ranked.length).sort((a, b) => a - b);
  const rows: (PeerRow | null)[] = [];
  keep.forEach((index, position) => {
    const before = keep[position - 1];
    if (before !== undefined && index > before + 1) rows.push(null);
    const peer = ranked[index];
    if (peer !== undefined) rows.push(peer);
  });
  return { size, count: ranked.length, rows };
}

// I testi della classifica disegnata, riga per riga: «1º Bema (SO)», «115 residenti», «119.050 €».
export interface RankBarText {
  readonly name: string;
  readonly people: string;
  readonly value: string;
  readonly answer: boolean;
  readonly offset: string;
  readonly width: string;
}

export function peerBarTexts(t: Translate, locale: string, measure: RankMeasure, group: Peers, istat: string): readonly (RankBarText | null)[] {
  const w = words(t, locale);
  const bars = rankBars(group.rows.flatMap(peer => (peer === null ? [] : [peer.row.value])));
  let index = 0;
  return group.rows.map(peer => {
    if (peer === null) return null;
    const bar = bars?.rows[index];
    index += 1;
    const residents = peer.row.comune.residents;
    return {
      name: t`${w.integer.format(peer.rank)}º ${comuneLabel(peer.row.comune)}`,
      people: residents === null ? "" : residents === 1 ? t`1 residente` : t`${w.integer.format(residents)} residenti`,
      value: rankMoney(w, measure, peer.row.value),
      answer: peer.row.comune.istat === istat,
      offset: widthStyle(bar?.offset ?? 0),
      width: widthStyle(bar?.width ?? 0)
    };
  });
}

// Il titolo della classifica fra pari: «Fra i 26 comuni da 100.000 a 500.000 residenti, euro per
// residente, 2025».
export function peersTitle(
  t: Translate,
  locale: string,
  data: ComuniSnapshot,
  group: Peers,
  measure: RankMeasure
): { readonly unit: string; readonly label: string } {
  const w = words(t, locale);
  const n = w.integer.format(group.count);
  const from = w.integer.format(group.size.from);
  const what = measure === "per" ? t`euro per residente` : t`euro pagati`;
  const who =
    group.size.to === null
      ? t`Fra i ${n} comuni con ${from} residenti o più`
      : group.size.from === 0
        ? t`Fra i ${n} comuni con meno di ${w.integer.format(group.size.to)} residenti`
        : t`Fra i ${n} comuni da ${from} a ${w.integer.format(group.size.to)} residenti`;
  return {
    unit: t`${who}, ${what}, ${data.year}`,
    label: t`${who}: il posto del comune scelto fra quelli della sua grandezza, su una scala che parte da zero`
  };
}

// --- Tutto insieme ---------------------------------------------------------------------------------

// Lo stato della pagina: il comune scelto (null: nessuno, la mediana e l'esempio), il perimetro dei mesi e
// la misura della classifica.
export interface ComuniView {
  readonly chosen: Comune | null;
  readonly items: ComuneChoice | null;
  readonly scope: MonthScope;
  readonly measure: RankMeasure;
}

export const DEFAULT_VIEW: Readonly<ComuniView> = { chosen: null, items: null, scope: "core", measure: "per" };

export interface ComuniData {
  readonly data: ComuniSnapshot;
  readonly inflation: InflationSnapshot | null;
  readonly list: ComuniListSnapshot | null;
}

// Tutte le frasi e le cifre della pagina, per nome di data-lead.
export function comuniTexts(t: Translate, locale: string, input: ComuniData, view: ComuniView = DEFAULT_VIEW): Readonly<Record<string, string>> | null {
  const { data } = input;
  if (!(data.residents > 0) || !(data.core > 0)) return null;
  const w = words(t, locale);
  const perResident = nationalPerResident(data);
  const choice = view.items ?? exampleChoice(data);
  const example = view.items === null;
  const texts: Record<string, string> = {
    "comuni-phone-value": w.euro(perResident),
    "comuni-phone-context": t`Per residente: quello che i comuni hanno pagato nel ${data.year} per funzionare e investire.`,
    "comuni-lead": t`Nel ${data.year} i comuni italiani hanno pagato ${billions(t, w, data.core)} per funzionare e investire: ${w.integer.format(Math.round(perResident))}\u00a0euro per residente.`,
    ...pileTexts(t, w, data),
    ...pairTexts(t, w, data, view.chosen),
    ...receiptTexts(t, w, data, choice, example),
    ...monthTexts(t, w, data, view.scope, monthShares(data, view.items, view.scope)),
    ...historyTexts(t, w, realHistory(data, input.inflation))
  };
  if (input.list !== null) {
    const subject = view.chosen?.istat ?? data.example.istat;
    Object.assign(texts, rankTexts(t, w, data, place(ranking(comuniOf(input.list), view.measure), subject), view.measure, view.chosen === null));
  }
  return texts;
}

// Il titolo e la descrizione per i motori di ricerca e le anteprime.
export function comuniHead(t: Translate, locale: string, data: ComuniSnapshot): Readonly<Record<string, string>> {
  const w = words(t, locale);
  return {
    "comuni-head-title": t`Quanto spende il mio comune? ${w.euro(nationalPerResident(data))} per residente nel ${data.year}`,
    "comuni-head-description": t`Nel ${data.year} i comuni italiani hanno pagato ${billions(t, w, data.core)} per funzionare e investire. Cerca il tuo comune: pagamenti SIOPE per residente, voce per voce.`
  };
}

// Le larghezze, per nome di data-lead-width: le due barre della seconda domanda e le righe dello scontrino.
export function comuniWidths(input: ComuniData, view: ComuniView = DEFAULT_VIEW): Readonly<Record<string, string>> | null {
  const { data } = input;
  const t = translator({});
  const bars = pair(t, data, view.chosen);
  const strip =
    bars === null
      ? { gapStart: 0, gap: 0, reference: barWidths([Math.round(data.median)], medianLimit(data))[0] ?? 0 }
      : dotStrip(bars.answer, bars.reference, bars.limit);
  const widths: Record<string, string> = {
    "comuni-pair-gap-start": widthStyle(strip.gapStart),
    "comuni-pair-gap": widthStyle(strip.gap),
    "comuni-pair-reference": widthStyle(strip.reference)
  };
  const bill = receipt(t, view.items ?? exampleChoice(data));
  for (let index = 1; index <= RECEIPT_LINES; index += 1) widths[`comuni-line-${String(index)}`] = widthStyle(bill?.lines[index - 1]?.width ?? 0);
  return widths;
}

// Le altezze, per nome di data-lead-height: le pile della prima domanda e le colonne dei mesi.
export function comuniHeights(input: ComuniData, view: ComuniView = DEFAULT_VIEW): Readonly<Record<string, string>> | null {
  const { data } = input;
  const heights: Record<string, string> = {};
  const t = translator({});
  piles(t, data).forEach((pile, index) => {
    heights[`comuni-coin-${String(index + 1)}`] = pileHeight(pile.coins);
  });
  const limit = monthLimit(data);
  const shares = monthShares(data, view.items, view.scope);
  const percent = (value: number, of: number): string => `${String(Math.round((value / of) * 100_000) / 1000)}%`;
  data.months.forEach((month, index) => {
    const key = `comuni-month-${String(month.month)}`;
    heights[key] = shares === null ? percent(monthValue(month, view.scope), limit) : percent(shares.own[index] ?? 0, shares.limit);
    // Il segno dell'Italia sta dentro la colonna del mese: la sua altezza è in percento della colonna.
    const own = shares?.own[index] ?? 0;
    heights[`${key}-italy`] = shares === null || !(own > 0) ? "0%" : percent(shares.italy[index] ?? 0, own);
  });
  return heights;
}

// Le classi, per nome di data-lead-class: le pile con il loro colore, le due barre con la distanza piena
// o tratteggiata, la colonna del mese più alto in primario.
export function comuniClasses(input: ComuniData, view: ComuniView = DEFAULT_VIEW): Readonly<Record<string, string>> | null {
  const { data } = input;
  const classes: Record<string, string> = {};
  PILE_TONES.forEach((tone, index) => {
    classes[`comuni-coin-${String(index + 1)}`] = `coin-stack ${tone}`;
  });
  const t = translator({});
  const bars = pair(t, data, view.chosen);
  classes["comuni-pair-strip"] = bars === null ? "scale-bars is-pair" : pairBarsClass(bars.answer, bars.reference);
  const shares = monthShares(data, view.items, view.scope);
  const peak =
    shares === null ? peakMonth(data, view.scope).month : shares.own.reduce((best, value, index) => (value > (shares.own[best] ?? 0) ? index : best), 0) + 1;
  data.months.forEach(month => {
    classes[`comuni-month-${String(month.month)}`] = month.month === peak ? "rank-cell is-answer" : "rank-cell";
    classes[`comuni-month-${String(month.month)}-italy`] = shares === null ? "comuni-month-italy is-off" : "comuni-month-italy";
  });
  return classes;
}

// --- Le tabelle e i file dei dettagli --------------------------------------------------------------

export interface ComuniTables {
  readonly mix: CardTable;
  readonly pair: CardTable;
  readonly receipt: CardTable | null;
  readonly months: CardTable;
  readonly history: CardTable | null;
}

export function comuniTables(t: Translate, locale: string, input: ComuniData, view: ComuniView = DEFAULT_VIEW): ComuniTables {
  const { data } = input;
  const w = words(t, locale);
  const three = numberFormat(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const bars = pair(t, data, view.chosen);
  const bill = receipt(t, view.items ?? exampleChoice(data));
  const history = realHistory(data, input.inflation);
  return {
    mix: {
      caption: t`Comuni italiani, ${data.year}: titoli 1 e 2, per macroaggregato del piano dei conti. Le quote su 100 sono calcoli del portale.`,
      head: [t`Voce`, t`Nome ufficiale`, t`Miliardi di euro`, t`Euro su 100`],
      rows: piles(t, data).map(pile => [pile.name, pile.official, w.two.format(pile.euros / 1e9), w.one.format(pile.printed)])
    },
    pair: {
      caption: t`${data.year}: euro per residente arrotondati all’euro. Calcoli del portale su SIOPE e ISTAT.`,
      head: [t`Riferimento`, t`Euro per residente`],
      rows:
        bars === null
          ? []
          : [
              [bars.answerName, w.integer.format(bars.answer)],
              [bars.referenceName, w.integer.format(bars.reference)]
            ]
    },
    receipt:
      bill === null
        ? null
        : {
            caption: t`${bill.name}, ${data.year}: le voci SIOPE più alte dei titoli 1 e 2, con codice e nome ufficiale. Gli euro per residente sono calcoli del portale.`,
            head: [t`Codice SIOPE`, t`Nome ufficiale`, t`Euro pagati`, t`Euro per residente`],
            rows: [
              ...bill.lines.map(line => [line.code, line.official, w.two.format(line.euros), w.two.format(line.perResident)]),
              ...(bill.rest > 0 ? [["", t`Tutte le altre voci insieme`, w.two.format(bill.rest), w.two.format(bill.restPerResident)]] : []),
              ["", t`Totale`, w.two.format(bill.total), w.two.format(bill.totalPerResident)]
            ]
          },
    months: comuneMonthsTable(t, w, data, view.items) ?? {
      caption: t`Italia, ${data.year}: miliardi di euro pagati nel mese, arrotondati dopo la somma.`,
      head: [t`Mese`, t`Titoli 1 e 2`, t`Tutti i titoli`],
      rows: [
        ...data.months.map(month => [w.month(month.month), w.two.format(month.core / 1e9), w.two.format(month.all / 1e9)]),
        [t`Anno`, w.two.format(data.core / 1e9), w.two.format(data.all / 1e9)]
      ]
    },
    history:
      history === null
        ? null
        : {
            caption:
              history.without.length === 0
                ? t`Comuni italiani, titoli 1 e 2: euro per residente al 1° gennaio, ai prezzi di ogni anno e del ${history.baseYear}. Calcoli del portale.`
                : t`Comuni italiani (escluse le regioni: ${regionList(t, history.without)}), titoli 1 e 2: euro per residente al 1° gennaio, ai prezzi di ogni anno e del ${history.baseYear}. Calcoli del portale.`,
            head: [t`Anno`, t`Euro pagati (miliardi)`, t`Residenti al 1° gennaio`, t`Prezzi dell’anno`, t`Prezzi del ${history.baseYear}`],
            rows: [...data.series].reverse().flatMap(row => {
              const point = history.points.find(item => item.year === row.year);
              if (point === undefined) return [];
              return [
                [String(row.year), w.two.format(row.core / 1e9), w.integer.format(row.residents), three.format(point.nominal), three.format(point.value)]
              ];
            })
          }
  };
}

// Il file di tutti i comuni, dal più alto per residente: codice, nome, sigla, residenti, euro pagati,
// euro per residente non arrotondati.
export function comuniCsv(t: Translate, data: ComuniSnapshot, list: ComuniListSnapshot): CsvFile {
  const rows = ranking(comuniOf(list), "per").rows;
  const missing = comuniOf(list).filter(comune => measureValue(comune, "per") === null);
  return {
    filename: `comuni-${String(data.year)}.csv`,
    head: [
      t`codice ISTAT`,
      t`comune`,
      t`provincia`,
      t`residenti al 1° gennaio ${data.year}`,
      t`euro pagati ${data.year} (titoli 1 e 2)`,
      t`euro per residente (calcolo del portale)`,
      t`posto per residente`
    ],
    rows: [
      ...rows.map(row => [row.comune.istat, row.comune.name, row.comune.province, row.comune.residents, row.comune.euros, row.value, row.rank]),
      ...missing.map(comune => [comune.istat, comune.name, comune.province, null, comune.euros, null, null])
    ]
  };
}

// Il file delle voci del comune scelto, con il totale.
export function receiptCsv(t: Translate, data: ComuniSnapshot, choice: ComuneChoice): CsvFile | null {
  const bill = receipt(t, choice);
  if (bill === null) return null;
  return {
    filename: `comune-${choice.istat}-${String(data.year)}.csv`,
    head: [t`comune`, t`codice SIOPE`, t`voce`, t`euro pagati ${data.year}`, t`euro per residente (calcolo del portale)`],
    rows: [
      ...bill.lines.map(line => [bill.name, line.code, line.official, line.euros, line.euros / bill.residents]),
      [bill.name, null, t`Tutte le altre voci insieme`, bill.rest, bill.rest / bill.residents],
      [bill.name, null, t`Totale`, bill.total, bill.total / bill.residents]
    ]
  };
}

// La riga di una tabella filtrata della sesta domanda.
export function tableRows(
  t: Translate,
  locale: string,
  rank: Ranking,
  query: string,
  limit = 50
): { readonly caption: string; readonly rows: readonly (readonly string[])[] } {
  const w = words(t, locale);
  const key = searchKey(query);
  const found = key === "" ? rank.rows : rank.rows.filter(row => searchKey(comuneLabel(row.comune)).includes(key));
  const what = rank.measure === "per" ? t`per residente` : t`in totale`;
  return {
    caption:
      key === ""
        ? t`I primi ${limit} di ${w.integer.format(rank.rows.length)} comuni, in ordine di pagamento ${what}`
        : found.length === 1
          ? t`1 comune trovato, in ordine di pagamento ${what}`
          : found.length > limit
            ? t`${w.integer.format(found.length)} comuni trovati, i primi ${limit} in ordine di pagamento ${what}`
            : t`${w.integer.format(found.length)} comuni trovati, in ordine di pagamento ${what}`,
    rows: found
      .slice(0, limit)
      .map(row => [
        w.integer.format(row.rank),
        comuneLabel(row.comune),
        row.comune.residents === null ? "" : w.integer.format(row.comune.residents),
        row.comune.residents === null ? "" : w.integer.format(Math.round(row.comune.euros / row.comune.residents)),
        w.integer.format(Math.round(row.comune.euros))
      ])
  };
}

// --- Il markup della sesta domanda (arriva con l'elenco dei comuni) ------------------------------

// Le righe della classifica disegnata, come HTML (.rank-bars.is-places).
export function rankListMarkup(rows: readonly (RankBarText | null)[]): string {
  return rows
    .map(row =>
      row === null
        ? `<li class="rank-bar is-gap" aria-hidden="true"><span class="rank-bar-name">…</span></li>`
        : `<li class="rank-bar${row.answer ? " is-answer" : ""}"><span class="rank-bar-name">${escapeHtml(row.name)}<small>${escapeHtml(row.people)}</small></span><span class="rank-bar-track" aria-hidden="true"><span style="width:${row.offset}"></span><span class="rank-bar-fill" style="width:${row.width}"></span></span><span class="rank-bar-value">${escapeHtml(row.value)}</span></li>`
    )
    .join("");
}
