// "Come pubblicato" contro "Rivalutato a oggi": il fattore ISTAT per anno e le funzioni
// che riscalano dati gia' caricati invece di richiederli. L'indice parte dal 2003, quindi
// per gli anni scoperti il fattore e' null e chi disegna una serie piu' lunga deve dirlo.
import { t } from "./i18n.js";
import { state } from "./state.js";
// Quanto vale un euro di quell'anno in euro di oggi, secondo l'indice ISTAT.
// null quando l'anno non è coperto dall'indice: chi lo usa deve dirlo, non arrotondare a 1.
export function realFactor(year) {
    if (!state.inflationIndex)
        return null;
    const base = state.inflationIndex[state.inflationBaseYear];
    const at = state.inflationIndex[year];
    return Number.isFinite(base) && Number.isFinite(at) && at > 0 ? base / at : null;
}
export function inflationFactor(year) {
    if (state.valueMode !== "real")
        return 1;
    return realFactor(year) ?? 1;
}
// L'indice ISTAT parte dal 2003, come il conto dello Stato. Le serie Eurostat però risalgono
// più indietro (il debito pubblico parte dal 1995): per quegli anni un fattore non esiste, e
// il fallback a 1 di inflationFactor mescolerebbe valori nominali e rivalutati nella stessa
// serie, inventando un salto che nei dati non c'è. Chi disegna serie più lunghe del 2003 deve
// tagliarle qui e dirlo, invece di lasciar credere che siano tutte "rivalutate a oggi".
export function inflationCoverageStartYear() {
    if (!state.inflationIndex)
        return null;
    const years = Object.keys(state.inflationIndex).map(Number).filter(Number.isFinite);
    return years.length ? Math.min(...years) : null;
}
// Taglia una serie al primo anno coperto dall'indice, ma solo in modalità "rivalutato":
// "come pubblicato" deve continuare a mostrare tutto quello che la fonte pubblica.
export function trimToInflationCoverage(rows) {
    if (state.valueMode !== "real")
        return { rows, trimmed: 0 };
    const start = inflationCoverageStartYear();
    if (start === null)
        return { rows, trimmed: 0 };
    const kept = rows.filter(row => row.year >= start);
    return { rows: kept, trimmed: rows.length - kept.length };
}
export function inflationTrimNote(trimmed, sourceStartYear, shownStartYear) {
    if (!trimmed)
        return "";
    return ` ${t `Con “Rivalutato a oggi” la serie parte dal ${shownStartYear}: l’indice ISTAT dei prezzi al consumo che usiamo comincia da lì, e gli anni precedenti (dal ${sourceStartYear} al ${shownStartYear - 1}) sono nascosti invece di comparire non rivalutati accanto a quelli rivalutati. Per l’intera serie, usa “Come pubblicato”.`}`;
}
function scaleAmounts(values, factor) {
    if (factor === 1)
        return values;
    return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number.isFinite(value) ? value * factor : value]));
}
function scaleItemList(items, factor) {
    if (!items || factor === 1)
        return items;
    return items.map(item => ({ ...item, value: item.value * factor }));
}
function scaleDeepDetails(deepDetails, factor) {
    if (!deepDetails || factor === 1)
        return deepDetails;
    return Object.fromEntries(Object.entries(deepDetails).map(([group, byCode]) => [group, Object.fromEntries(Object.entries(byCode).map(([code, items]) => [code, scaleItemList(items, factor)]))]));
}
function scaleAccountRow(row) {
    const factor = inflationFactor(row.year);
    if (factor === 1)
        return row;
    return {
        ...row,
        actual: scaleAmounts(row.actual, factor),
        budget: row.budget ? scaleAmounts(row.budget, factor) : row.budget,
        details: Object.fromEntries(Object.entries(row.details ?? {}).map(([key, items]) => [key, scaleItemList(items, factor)])),
        deepDetails: scaleDeepDetails(row.deepDetails, factor)
    };
}
export function rebuildDisplaySeries() {
    state.displaySeries = (state.accounts?.series ?? []).map(scaleAccountRow);
}
export function valueModeNote() {
    return state.valueMode === "real" ? t `euro rivalutati a oggi (${state.inflationBaseYear}), corretti per l’inflazione` : t `euro come pubblicati dal MEF, senza rivalutazione`;
}
export function inflationRateBetween(yearA, yearB) {
    if (!state.inflationIndex)
        return null;
    const a = state.inflationIndex[yearA];
    const b = state.inflationIndex[yearB];
    return Number.isFinite(a) && Number.isFinite(b) && a > 0 ? (b / a - 1) * 100 : null;
}
