// Le frasi d'apertura che stanno già nell'HTML. La risposta in cima a una pagina ("Nel 2023 in
// Italia le pensioni sono costate 331,9 mld €") arrivava con il JSON: sul telefono, secondi dopo
// il titolo, e quando arrivava allungava il paragrafo e spingeva giù tutta la pagina. Ora la
// scrive scripts/build-leads.ts dentro l'elemento con data-lead, dopo ogni npm run sync, e
// test/leads.test.ts fallisce se l'HTML non dice più quello che dice lo snapshot. Nel browser la
// pagina la riscrive uguale appena i dati arrivano.
//
// Foglia senza DOM e senza stato: la caricano il browser, lo script di Node e i test. Per questo
// la lingua non la legge da <html lang> come app/i18n.ts, ma la riceve: t e locale sono
// parametri, come nei moduli di europa, regioni e come-va.
import { numberFormat, type NumberFormat } from "./text.ts";
import type { PensionsSnapshot, Translate } from "./types.ts";

// Il t`…` del sito sopra una tabella di traduzioni: la chiave è il testo italiano con {0}, {1}
// al posto dei valori, e in inglese i valori si rimettono anche in un ordine diverso. In
// italiano la tabella è vuota e ogni chiave resta com'è. app/i18n.ts costruisce il suo t da qui.
export function translator(table: Readonly<Record<string, string>>): Translate {
  return (strings, ...values) => {
    const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
    const template = table[key] ?? key;
    return template.replace(/\{(\d+)\}/g, (_: string, index: string) => {
      const value: unknown = values[Number(index)] ?? "";
      return String(value);
    });
  };
}

export interface MoneyFormatters {
  // Una cifra decimale sempre: "331,9 mld €".
  readonly decimal: NumberFormat;
  // Numeri interi, con il separatore delle migliaia.
  readonly integer: NumberFormat;
}

export function moneyFormatters(locale: string): MoneyFormatters {
  return { decimal: numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), integer: numberFormat(locale) };
}

// Un importo in miliardi, milioni o euro, con la sua unità attaccata da uno spazio indivisibile.
// È il corpo di formatCompactMoney (app/format.ts), che lo chiama con i formattatori della pagina:
// la frase scritta nell'HTML e quella riscritta nel browser escono dalla stessa funzione.
export function compactMoney(t: Translate, formatters: MoneyFormatters, value: number | null | undefined, signed = false): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return t`n.d.`;
  const sign = signed && value > 0 ? "+" : "";
  if (Math.abs(value) >= 1_000_000_000) return t`${sign}${formatters.decimal.format(value / 1_000_000_000)}\u00a0mld\u00a0€`;
  if (Math.abs(value) >= 1_000_000) return t`${sign}${formatters.decimal.format(value / 1_000_000)}\u00a0mln\u00a0€`;
  return t`${sign}${formatters.integer.format(Math.round(value))}\u00a0€`;
}

// pensions.json omette la colonna dell'anno quando Eurostat non pubblica il valore: i tipi la
// dichiarano sempre presente, quindi qui la si rilegge come opzionale (come in app/pensions.ts).
function published(value: number | null | undefined): number | null {
  return value ?? null;
}

// /pensioni: l'ultimo anno della spesa ESSPROS, come Eurostat la pubblica. Non segue «Rivalutato a
// oggi», che vale per le schede: una frase che cambiasse cifra senza dirlo sarebbe un numero
// rivalutato spacciato per pubblicato. null se lo snapshot non ha nessun anno con il totale.
export function pensionsLead(t: Translate, formatters: MoneyFormatters, data: PensionsSnapshot): string | null {
  const latest = data.expenditure.filter(row => published(row.total) !== null).at(-1);
  if (latest === undefined) return null;
  return t`Nel ${latest.year} in Italia le pensioni sono costate ${compactMoney(t, formatters, latest.total)}.`;
}

// /viaggio-di-un-euro: per lo stipendio medio, nell'ultimo anno pubblicato, quante delle 100 monete
// del costo del lavoro arrivano nel carrello (la spesa media), come la prima scheda. Due frasi, due
// elementi: la risposta in neretto (data-lead="euro-journey") e il resto, con la parola di gergo
// spiegata (data-lead="euro-journey-detail"). Non si confronta con il 2002: nel 2024 Eurostat è
// passata dal modello OCSE a quello del Centro comune di ricerca, e il confronto nel tempo sta
// nella scheda storica, dove l'interruzione è segnata. I tre numeri li calcola
// euroJourneyLeadInput (euro-journey-model.ts): leads.ts sta nel percorso critico di ogni pagina
// e non si porta dietro il modello del viaggio.
export interface EuroJourneyLeadInput {
  readonly year: number;
  // Lo stipendio lordo medio dell'anno, in euro.
  readonly gross: number;
  // Le monete su 100 che arrivano nel carrello.
  readonly goods: number;
}

export interface EuroJourneyLead {
  readonly answer: string;
  readonly detail: string;
}

export function euroJourneyLead(t: Translate, formatters: MoneyFormatters, { year, gross: grossValue, goods }: EuroJourneyLeadInput): EuroJourneyLead {
  const gross = t`${formatters.integer.format(Math.round(grossValue))}\u00a0€`;
  return {
    answer: t`Di 100 euro che costa il lavoro di chi guadagna lo stipendio medio, nel carrello ne arrivano ${goods}.`,
    detail: t`Gli altri ${100 - goods} vanno in contributi, imposte sul reddito, IVA e accise. Lo stipendio medio è di ${gross} lordi l’anno nel ${year}: la media di chi lavora nell’industria e nei servizi.`
  };
}
