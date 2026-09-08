// Come si scrivono numeri, date ed etichette. Sono scelte di lingua italiana, non di
// calcolo: il plurale dei contatori, l'accento rimesso alle etichette BDAP, i decimali
// tolti dalle tacche degli assi, l'articolo davanti alla percentuale letta ad alta voce.

import { LANG, LOCALE_TAG, t } from "./i18n.ts";

// Le opzioni degli importi: il segno "+" davanti ai valori positivi si chiede quando la
// cifra è una variazione, non un totale.
export interface MoneyFormatOptions {
  readonly signed?: boolean;
}

export const numberFormatter = new Intl.NumberFormat(LOCALE_TAG);

const dateFormatter = new Intl.DateTimeFormat(LOCALE_TAG, { day: "2-digit", month: "short", year: "numeric" });

export const decimalFormatter = new Intl.NumberFormat(LOCALE_TAG, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Le tacche dell'asse verticale sono numeri di riferimento, non misure: il decimale
// sempre a zero ("0,0 mld", "350,0 mld") è rumore ripetuto su ogni riga della griglia.
export const axisNumberFormatter = new Intl.NumberFormat(LOCALE_TAG, { maximumFractionDigits: 1 });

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

// Le quattro sostituzioni dell'HTML. Il carattere arriva sempre dal regex qui sotto,
// quindi è sempre uno di questi quattro: l'ultimo ramo non si raggiunge.
function htmlEntity(character: string): string {
  switch (character) {
    case "&":
      return "&amp;";
    case "<":
      return "&lt;";
    case ">":
      return "&gt;";
    case '"':
      return "&quot;";
    default:
      return character;
  }
}

export function escapeHtml(value: string | number | null | undefined = ""): string {
  return String(value).replace(/[&<>"]/g, htmlEntity);
}

// BDAP pubblica le etichette senza accenti: "Competitivita'", "mobilita'", "MONDOVI'".
// Qui rimettiamo l'accento giusto: è lo stesso testo della fonte, scritto in italiano
// corretto. Solo a, i, o, u: in italiano il loro accento non è ambiguo, mentre per la e
// servirebbe scegliere fra è ed é (perché, né) e non possiamo indovinarlo. Anche qui la
// vocale arriva dal regex, quindi l'ultimo ramo non si raggiunge.
function accentedVowel(vowel: string): string {
  switch (vowel) {
    case "a":
      return "à";
    case "i":
      return "ì";
    case "o":
      return "ò";
    case "u":
      return "ù";
    case "A":
      return "À";
    case "I":
      return "Ì";
    case "O":
      return "Ò";
    case "U":
      return "Ù";
    default:
      return vowel;
  }
}

export function tidyLabel(value: string | null | undefined = ""): string {
  return String(value).replace(/([aiouAIOU])'(?=$|[\s,.;:)\]])/g, (_match: string, vowel: string) => accentedVowel(vowel));
}

export function escapeLabel(value: string | null | undefined = ""): string {
  return escapeHtml(tidyLabel(value));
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
  return `${new Intl.NumberFormat(LOCALE_TAG, { maximumFractionDigits: 1 }).format(amount)} ${unit}`;
}

export function formatBillions(value: number, { signed = false }: MoneyFormatOptions = {}): string {
  const amount = value / 1_000_000_000;
  const sign = signed && amount > 0 ? "+" : "";
  return t`${sign}${decimalFormatter.format(amount)} mld €`;
}

// L'articolo davanti a un numero segue la pronuncia, non la cifra: "l'11,1%", "il 3%",
// "lo 0,9%". Con la virgola conta la parte intera ("undici virgola uno"). Si inserisce
// dentro il t`…` come segnaposto: in inglese la traduzione lo lascia cadere.
// Stessa regola già scritta in src/site/europe.ts, qui per le schede di app.ts.
export function numberArticle(value: number | null | undefined): string {
  if (LANG !== "it" || !isFiniteNumber(value)) return "";
  const whole = Math.floor(Math.abs(value));
  if (whole === 0) return "lo ";
  const vowelSound =
    whole === 1 ||
    whole === 8 ||
    whole === 11 ||
    (whole >= 80 && whole <= 89) ||
    (whole >= 800 && whole <= 899) ||
    (whole >= 8000 && whole <= 8999) ||
    (whole >= 11000 && whole <= 11999);
  return vowelSound ? "l’" : "il ";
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

export function formatCompactMoney(value: number | null | undefined, { signed = false }: MoneyFormatOptions = {}): string {
  if (!isFiniteNumber(value)) return t`n.d.`;
  const sign = signed && value > 0 ? "+" : "";
  if (Math.abs(value) >= 1_000_000_000) return t`${sign}${decimalFormatter.format(value / 1_000_000_000)} mld €`;
  if (Math.abs(value) >= 1_000_000) return t`${sign}${decimalFormatter.format(value / 1_000_000)} mln €`;
  return t`${sign}${numberFormatter.format(Math.round(value))} €`;
}

export function formatPersonCount(value: number | null | undefined): string {
  return isFiniteNumber(value) ? numberFormatter.format(Math.round(value)) : t`n.d.`;
}

// "16.856.954" va letto cifra per cifra e promette una precisione che il dato non ha: i
// beneficiari sono contati per prestazione. Nei riquadri sta il numero arrotondato, il
// conteggio esatto resta nella riga sotto.
export function formatPersonRound(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) return t`n.d.`;
  if (Math.abs(value) >= 1_000_000) return t`${decimalFormatter.format(value / 1_000_000)} milioni`;
  if (Math.abs(value) >= 10_000) return t`${numberFormatter.format(Math.round(value / 1000))} mila`;
  return numberFormatter.format(Math.round(value));
}

// Le tacche dell'asse di un conteggio di persone: per esteso ("17.400.000") si prendono un
// quinto della larghezza a 390px e dicono l'unità da nessuna parte.
export function personAxisLabel(value: number): string {
  return t`${decimalFormatter.format(value / 1_000_000)} mln`;
}

// Le tacche degli importi devono essere numeri tondi: "350,0 mld €" ripete sette volte un
// decimale sempre a zero e l'unità, e a 390px quella colonna è larghezza rubata al disegno.
export function billionsAxisLabel(value: number): string {
  const billions = value / 1_000_000_000;
  return t`${Number.isInteger(billions) ? billions : decimalFormatter.format(billions)} mld`;
}

// "il 50%" ma "l'81%": l'articolo segue il suono del numero letto ad alta voce
// (uno, otto, undici e le decine ottanta–ottantanove iniziano per vocale).
export function percentText(value: number): string {
  const vowelSound = value === 1 || value === 8 || value === 11 || (value >= 80 && value <= 89);
  return vowelSound ? t`l’${value}%` : t`il ${value}%`;
}
