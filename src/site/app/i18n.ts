// Lingua della pagina, traduzioni e indirizzi interni. La lingua la decide <html lang>:
// l'italiano è il testo sorgente, l'inglese arriva da /i18n/en.js e i collegamenti
// interni passano tutti da localHref, che sotto /en aggiunge il prefisso.
// Questo modulo importa solo tipi: è la base su cui poggiano tutti gli altri.

import type { Bilingual, Translate } from "../types.ts";

// La lingua la decide <html lang>. L'italiano è il testo sorgente: in inglese
// ogni t`…` cerca la traduzione in /i18n/en.js e, se manca, resta in italiano
// (la copertura la controlla test/i18n.test.ts). Il file inglese viene caricato
// solo sulle pagine /en/, con lo stesso ?v= di app.js.
export const LANG = document.documentElement.lang === "en" ? "en" : "it";

export const LOCALE_TAG = LANG === "en" ? "en-GB" : "it-IT";

// Le traduzioni sono una tabella di sola lettura testo italiano → testo inglese: in
// italiano resta vuota, così ogni chiave cade sul testo sorgente.
const TRANSLATIONS: Readonly<Record<string, string>> = LANG === "en" ? (await import("../i18n/en.ts")).EN : {};

// t`Altre ${n} pubblicazioni` → chiave "Altre {0} pubblicazioni", tradotta con i
// valori rimessi al loro posto (anche in ordine diverso, se l'inglese lo richiede).
export const t: Translate = (strings, ...values) => {
  const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
  const template = TRANSLATIONS[key] ?? key;
  return template.replace(/\{(\d+)\}/g, (_: string, index: string) => {
    const value: unknown = values[Number(index)] ?? "";
    return String(value);
  });
};

// I collegamenti interni sono scritti una volta sola, in italiano (/pensioni):
// in inglese vanno sotto /en (/en/pensioni). pagePath toglie quel prefisso, così
// menu e selettore lingua ragionano sullo stesso indirizzo in entrambe le lingue.
export function localHref(path: string): string {
  if (LANG !== "en" || !path.startsWith("/") || path.startsWith("//")) return path;
  return englishHref(path);
}

// L'indirizzo inglese di una pagina, nella forma che il sito serve senza redirect: vercel.json
// ha trailingSlash: false, quindi la home inglese è /en e non /en/ (che costava un 301), e
// un'ancora della home resta /en#conti. Le copie statiche del menu scrivono già così.
function englishHref(path: string): string {
  if (path === "/") return "/en";
  if (path.startsWith("/#")) return `/en${path.slice(1)}`;
  return `/en${path}`;
}

// Numero ordinale: "12°" in italiano, "12th" in inglese (st/nd/rd secondo la regola inglese).
export function ordinal(value: number): string {
  const number = Math.round(value);
  if (LANG !== "en") return `${number}°`;
  const tens = number % 100;
  const suffixes: Readonly<Record<number, string>> = { 1: "st", 2: "nd", 3: "rd" };
  const suffix = tens >= 11 && tens <= 13 ? "th" : (suffixes[number % 10] ?? "th");
  return `${number}${suffix}`;
}

// Etichette bilingui negli snapshot ({ it, en }): la lingua della pagina, altrimenti l'italiano.
// Il tipo resta tollerante ai valori assenti perché la funzione lo è sempre stata: uno
// snapshot che non pubblica l'etichetta arriva qui e deve continuare a dare "".
export function localized(text: Bilingual | null | undefined): string {
  return text?.[LANG] ?? text?.it ?? "";
}

// Etichette inferite dal portale nel catalogo (tema, tipo di contenuto, cadenza): parole
// scelte da sync-catalog.ts, non testo BDAP, quindi si traducono come il resto della copia.
export function dataLabel(text: string): string {
  return TRANSLATIONS[text] ?? text;
}

export function pagePath(): string {
  const path = window.location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
  return path.replace(/^\/en(?=\/|$)/, "") || "/";
}

export function otherLanguageHref(path: string): string {
  if (LANG === "en") return path;
  return englishHref(path);
}
