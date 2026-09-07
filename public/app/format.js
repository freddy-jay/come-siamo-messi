// Come si scrivono numeri, date ed etichette. Sono scelte di lingua italiana, non di
// calcolo: il plurale dei contatori, l'accento rimesso alle etichette BDAP, i decimali
// tolti dalle tacche degli assi, l'articolo davanti alla percentuale letta ad alta voce.
import { LANG, LOCALE_TAG, t } from "./i18n.js";
export const numberFormatter = new Intl.NumberFormat(LOCALE_TAG);
const dateFormatter = new Intl.DateTimeFormat(LOCALE_TAG, { day: "2-digit", month: "short", year: "numeric" });
export const decimalFormatter = new Intl.NumberFormat(LOCALE_TAG, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Le tacche dell'asse verticale sono numeri di riferimento, non misure: il decimale
// sempre a zero ("0,0 mld", "350,0 mld") è rumore ripetuto su ogni riga della griglia.
export const axisNumberFormatter = new Intl.NumberFormat(LOCALE_TAG, { maximumFractionDigits: 1 });
export function normalizeSearch(value) {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("it");
}
export function escapeHtml(value = "") {
    return String(value).replace(/[&<>"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]);
}
// BDAP pubblica le etichette senza accenti: "Competitivita'", "mobilita'", "MONDOVI'".
// Qui rimettiamo l'accento giusto: è lo stesso testo della fonte, scritto in italiano
// corretto. Solo a, i, o, u: in italiano il loro accento non è ambiguo, mentre per la e
// servirebbe scegliere fra è ed é (perché, né) e non possiamo indovinarlo.
const VOWEL_ACCENTS = { a: "à", i: "ì", o: "ò", u: "ù", A: "À", I: "Ì", O: "Ò", U: "Ù" };
export function tidyLabel(value = "") {
    return String(value).replace(/([aiouAIOU])'(?=$|[\s,.;:)\]])/g, (_, vowel) => VOWEL_ACCENTS[vowel]);
}
export function escapeLabel(value = "") {
    return escapeHtml(tidyLabel(value));
}
export function formatDate(value) {
    if (!value)
        return t `Non dichiarata`;
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? t `Non dichiarata` : dateFormatter.format(date);
}
export function formatBytes(value) {
    if (!value)
        return null;
    const units = ["B", "KB", "MB", "GB"];
    const exponent = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
    return `${new Intl.NumberFormat(LOCALE_TAG, { maximumFractionDigits: 1 }).format(value / 1024 ** exponent)} ${units[exponent]}`;
}
export function formatBillions(value, { signed = false } = {}) {
    const amount = value / 1_000_000_000;
    const sign = signed && amount > 0 ? "+" : "";
    return t `${sign}${decimalFormatter.format(amount)} mld €`;
}
// L'articolo davanti a un numero segue la pronuncia, non la cifra: "l'11,1%", "il 3%",
// "lo 0,9%". Con la virgola conta la parte intera ("undici virgola uno"). Si inserisce
// dentro il t`…` come segnaposto: in inglese la traduzione lo lascia cadere.
// Stessa regola già scritta in public/europe.js, qui per le schede di app.js.
export function numberArticle(value) {
    if (LANG !== "it" || !Number.isFinite(value))
        return "";
    const whole = Math.floor(Math.abs(value));
    if (whole === 0)
        return "lo ";
    const vowelSound = whole === 1 || whole === 8 || whole === 11 || (whole >= 80 && whole <= 89) || (whole >= 800 && whole <= 899) || (whole >= 8000 && whole <= 8999) || (whole >= 11000 && whole <= 11999);
    return vowelSound ? "l’" : "il ";
}
export function changePercent(current, previous) {
    if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0)
        return null;
    return ((current - previous) / Math.abs(previous)) * 100;
}
export function formatPercent(value) {
    if (!Number.isFinite(value))
        return t `n.d.`;
    const sign = value > 0 ? "+" : "";
    return `${sign}${decimalFormatter.format(value)}%`;
}
export function countLabel(count, singular, plural) {
    return `${numberFormatter.format(count)} ${count === 1 ? singular : plural}`;
}
export function shortLabel(rawValue, maximum = 31) {
    const value = tidyLabel(rawValue);
    return value.length <= maximum ? value : `${value.slice(0, maximum - 1).trim()}…`;
}
export function formatCompactMoney(value, { signed = false } = {}) {
    if (!Number.isFinite(value))
        return t `n.d.`;
    const sign = signed && value > 0 ? "+" : "";
    if (Math.abs(value) >= 1_000_000_000)
        return t `${sign}${decimalFormatter.format(value / 1_000_000_000)} mld €`;
    if (Math.abs(value) >= 1_000_000)
        return t `${sign}${decimalFormatter.format(value / 1_000_000)} mln €`;
    return t `${sign}${numberFormatter.format(Math.round(value))} €`;
}
export function formatPersonCount(value) {
    return Number.isFinite(value) ? numberFormatter.format(Math.round(value)) : t `n.d.`;
}
// "16.856.954" va letto cifra per cifra e promette una precisione che il dato non ha: i
// beneficiari sono contati per prestazione. Nei riquadri sta il numero arrotondato, il
// conteggio esatto resta nella riga sotto.
export function formatPersonRound(value) {
    if (!Number.isFinite(value))
        return t `n.d.`;
    if (Math.abs(value) >= 1_000_000)
        return t `${decimalFormatter.format(value / 1_000_000)} milioni`;
    if (Math.abs(value) >= 10_000)
        return t `${numberFormatter.format(Math.round(value / 1000))} mila`;
    return numberFormatter.format(Math.round(value));
}
// Le tacche dell'asse di un conteggio di persone: per esteso ("17.400.000") si prendono un
// quinto della larghezza a 390px e dicono l'unità da nessuna parte.
export function personAxisLabel(value) {
    return t `${decimalFormatter.format(value / 1_000_000)} mln`;
}
// Le tacche degli importi devono essere numeri tondi: "350,0 mld €" ripete sette volte un
// decimale sempre a zero e l'unità, e a 390px quella colonna è larghezza rubata al disegno.
export function billionsAxisLabel(value) {
    const billions = value / 1_000_000_000;
    return t `${Number.isInteger(billions) ? billions : decimalFormatter.format(billions)} mld`;
}
// "il 50%" ma "l'81%": l'articolo segue il suono del numero letto ad alta voce
// (uno, otto, undici e le decine ottanta–ottantanove iniziano per vocale).
export function percentText(value) {
    const vowelSound = value === 1 || value === 8 || value === 11 || (value >= 80 && value <= 89);
    return vowelSound ? t `l’${value}%` : t `il ${value}%`;
}
