// Lingua della pagina, traduzioni e indirizzi interni. La lingua la decide <html lang>:
// l'italiano e' il testo sorgente, l'inglese arriva da /i18n/en.js e i collegamenti
// interni passano tutti da localHref, che sotto /en aggiunge il prefisso.
// Questo modulo non importa nulla: e' la base su cui poggiano tutti gli altri.
// La lingua la decide <html lang>. L'italiano è il testo sorgente: in inglese
// ogni t`…` cerca la traduzione in /i18n/en.js e, se manca, resta in italiano
// (la copertura la controlla test/i18n.test.mjs). Il file inglese viene caricato
// solo sulle pagine /en/, con lo stesso ?v= di app.js.
export const LANG = document.documentElement.lang === "en" ? "en" : "it";
export const LOCALE_TAG = LANG === "en" ? "en-GB" : "it-IT";
const TRANSLATIONS = LANG === "en" ? (await import("../i18n/en.js")).EN : {};
// t`Altre ${n} pubblicazioni` → chiave "Altre {0} pubblicazioni", tradotta con i
// valori rimessi al loro posto (anche in ordine diverso, se l'inglese lo richiede).
export function t(strings, ...values) {
    const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
    const template = TRANSLATIONS[key] ?? key;
    return template.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)] ?? ""));
}
// I collegamenti interni sono scritti una volta sola, in italiano (/pensioni):
// in inglese vanno sotto /en (/en/pensioni). pagePath toglie quel prefisso, così
// menu e selettore lingua ragionano sullo stesso indirizzo in entrambe le lingue.
export function localHref(path) {
    if (LANG !== "en" || !path.startsWith("/") || path.startsWith("//"))
        return path;
    return path === "/" ? "/en/" : `/en${path}`;
}
// Numero ordinale: "12°" in italiano, "12th" in inglese (st/nd/rd secondo la regola inglese).
export function ordinal(value) {
    const number = Math.round(value);
    if (LANG !== "en")
        return `${number}°`;
    const tens = number % 100;
    const suffix = tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[number % 10] ?? "th");
    return `${number}${suffix}`;
}
// Etichette bilingui negli snapshot ({ it, en }): la lingua della pagina, altrimenti l'italiano.
export function localized(text) {
    return text?.[LANG] ?? text?.it ?? "";
}
// Etichette inferite dal portale nel catalogo (tema, tipo di contenuto, cadenza): parole
// scelte da sync-catalog.mjs, non testo BDAP, quindi si traducono come il resto della copia.
export function dataLabel(text) {
    return TRANSLATIONS[text] ?? text;
}
export function pagePath() {
    const path = window.location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
    return path.replace(/^\/en(?=\/|$)/, "") || "/";
}
export function otherLanguageHref(path) {
    if (LANG === "en")
        return path;
    return path === "/" ? "/en/" : `/en${path}`;
}
