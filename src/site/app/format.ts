// Come si scrivono numeri, date ed etichette. Sono scelte di lingua italiana, non di
// calcolo: il plurale dei contatori, l'accento rimesso alle etichette BDAP, i decimali
// tolti dalle tacche degli assi, l'articolo davanti alla percentuale letta ad alta voce.

import { LANG, LOCALE_TAG, t } from "./i18n.ts";
// L'escape dell'HTML e l'accento rimesso alle etichette BDAP stanno in src/site/text.ts,
// foglia senza dipendenze condivisa con le pagine. Qui si ri-esportano perché le schede
// del catalogo e delle analisi li chiedono da sempre a questo modulo.
import { escapeHtml, escapeLabel, numberFormat, tidyLabel, type NumberFormat } from "../text.ts";
import { billions, compactMoney, percentArticle, personRound, type MoneyFormatters } from "../leads.ts";
import type { ValueAxisFormat } from "../chart-theme.ts";

export { escapeHtml, escapeLabel, tidyLabel };

// Le opzioni degli importi: il segno "+" davanti ai valori positivi si chiede quando la
// cifra è una variazione, non un totale.
export interface MoneyFormatOptions {
  readonly signed?: boolean;
}

export const numberFormatter = numberFormat(LOCALE_TAG);

// Il giorno senza lo zero davanti («3 ago 2026», non «03 ago 2026»), come le date scritte per esteso.
const dateFormatter = new Intl.DateTimeFormat(LOCALE_TAG, { day: "numeric", month: "short", year: "numeric" });

export const decimalFormatter = numberFormat(LOCALE_TAG, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Le tacche dell'asse verticale sono numeri di riferimento, non misure: il decimale
// sempre a zero ("0,0 mld", "350,0 mld") è rumore ripetuto su ogni riga della griglia.
export const axisNumberFormatter = numberFormat(LOCALE_TAG, { maximumFractionDigits: 1 });

// Le cifre intere scritte sulla linea di un conteggio («2035 · 925» mila persone): arrotondate, senza
// i decimali che numberFormatter lascerebbe passare («925,422»).
export const integerFormatter = numberFormat(LOCALE_TAG, { maximumFractionDigits: 0 });

// Gli snapshot lasciano passare null dove il dato non è pubblicato, e un conto può finire
// a NaN: i formattatori rispondono "n.d." invece di stampare "NaN". È lo stesso controllo
// che il codice faceva con Number.isFinite, scritto in modo che dopo il controllo anche il
// compilatore sappia che c'è un numero.
function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("it");
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return t`Non dichiarata`;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? t`Non dichiarata` : dateFormatter.format(date);
}

// La dimensione di una risorsa arriva dal catalogo BDAP come `Number(resource.size) || null`
// (scripts/sync-catalog.ts): passano anche un numero negativo e una frazione di byte, che
// questa scala non sa scrivere. Una dimensione che il portale non può esprimere è una
// dimensione che non ha: si risponde null, e chi chiama lascia fuori il pezzo " · 1,2 MB"
// esattamente come per una risorsa che la dimensione non la dichiara. Mai un "0 B", che
// sarebbe un dato inventato, e mai un'eccezione: la scheda del dataset si apre lo stesso.
const BYTE_UNITS = ["KB", "MB", "GB"] as const;

export function formatBytes(value: number | null | undefined): string | null {
  if (!isFiniteNumber(value) || value < 1) return null;
  // Si sale di unità finché si può, invece di indicizzare per esponente: così l'unità
  // esiste sempre e non c'è un ramo "unità mancante" da inventare.
  let amount = value;
  let unit: "B" | (typeof BYTE_UNITS)[number] = "B";
  for (const next of BYTE_UNITS) {
    if (amount < 1024) break;
    amount /= 1024;
    unit = next;
  }
  return `${numberFormat(LOCALE_TAG, { maximumFractionDigits: 1 }).format(amount)}\u00a0${unit}`;
}

// Il corpo sta in leads.ts (billions), che scrive anche le cifre del carosello nell'HTML.
export function formatBillions(value: number, { signed = false }: MoneyFormatOptions = {}): string {
  return billions(t, MONEY_FORMATTERS, value, signed);
}

// L'articolo davanti a un numero segue la pronuncia, non la cifra: "l'11,1%", "il 3%",
// "lo 0,9%". Con la virgola conta la parte intera ("undici virgola uno"). Si inserisce
// dentro il t`…` come segnaposto: in inglese la traduzione lo lascia cadere.
// Stessa regola già scritta in src/site/europe.ts, qui per le schede di app.ts.
// La regola sta in leads.ts (percentArticle), che la usa anche per le frasi scritte nell'HTML.
export function numberArticle(value: number | null | undefined): string {
  return percentArticle(LANG, value);
}

export function changePercent(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (!isFiniteNumber(current) || !isFiniteNumber(previous) || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function formatPercent(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) return t`n.d.`;
  const sign = value > 0 ? "+" : "";
  return `${sign}${decimalFormatter.format(value)}%`;
}

export function countLabel(count: number, singular: string, plural: string): string {
  return `${numberFormatter.format(count)} ${count === 1 ? singular : plural}`;
}

export function shortLabel(rawValue: string, maximum = 31): string {
  const value = tidyLabel(rawValue);
  return value.length <= maximum ? value : `${value.slice(0, maximum - 1).trim()}…`;
}

// Il corpo sta in src/site/leads.ts, perché la stessa cifra la scrive anche scripts/build-leads.ts
// nell'HTML delle pagine: una funzione sola, così le due copie non possono dire cose diverse.
export const MONEY_FORMATTERS: Readonly<MoneyFormatters> = { decimal: decimalFormatter, integer: numberFormatter };

export function formatCompactMoney(value: number | null | undefined, { signed = false }: MoneyFormatOptions = {}): string {
  return compactMoney(t, MONEY_FORMATTERS, value, signed);
}

export function formatPersonCount(value: number | null | undefined): string {
  return isFiniteNumber(value) ? numberFormatter.format(Math.round(value)) : t`n.d.`;
}

// "16.856.954" va letto cifra per cifra e promette una precisione che il dato non ha: i
// beneficiari sono contati per prestazione. Nei riquadri sta il numero arrotondato, il
// conteggio esatto resta nella riga sotto.
export function formatPersonRound(value: number | null | undefined): string {
  return personRound(t, MONEY_FORMATTERS, value);
}

// L'asse dei valori di una serie (chart-theme.ts, ValueAxisFormat): l'unità scritta una volta in
// cima, le tacche come numeri nudi («0 100 200 300»), la cifra sulla linea con un decimale («350,4»).
// Per gli importi l'unità la sceglie il valore più grande disegnato, come formatCompactMoney: una
// serie che arriva a 350 miliardi si legge in «mld €», un patrimonio familiare in «mila €».
export function moneyAxis(values: readonly (number | null | undefined)[]): ValueAxisFormat {
  const largest = Math.max(0, ...values.filter(isFiniteNumber).map(value => Math.abs(value)));
  const [unit, divisor] =
    largest >= 1_000_000_000 ? [t`mld €`, 1_000_000_000] : largest >= 1_000_000 ? [t`mln €`, 1_000_000] : largest >= 10_000 ? [t`mila €`, 1_000] : [t`€`, 1];
  return {
    unit,
    tick: value => axisNumberFormatter.format(value / divisor),
    value: value => (divisor === 1 ? numberFormatter.format(Math.round(value)) : decimalFormatter.format(value / divisor))
  };
}

// L'asse di una misura che non è un importo: l'unità data («% del PIL», «punti», «mln»), divisor
// per scrivere le tacche in quell'unità (i conteggi di persone in milioni).
export function plainAxis(unit: string, divisor = 1, valueFormatter: NumberFormat = decimalFormatter): ValueAxisFormat {
  return {
    unit,
    tick: value => axisNumberFormatter.format(value / divisor),
    value: value => valueFormatter.format(value / divisor)
  };
}

// "il 50%" ma "l'81%": l'articolo segue il suono del numero letto ad alta voce
// (uno, otto, undici e le decine ottanta–ottantanove iniziano per vocale).
export function percentText(value: number): string {
  const vowelSound = value === 1 || value === 8 || value === 11 || (value >= 80 && value <= 89);
  return vowelSound ? t`l’${value}%` : t`il ${value}%`;
}
