// Il risultato di ricerca (titolo e meta description) delle pagine che non hanno una funzione
// propria come debtHead o savingsHead: lo si compone dalle frasi e dalle cifre che la pagina già
// scrive dallo snapshot (data-lead), così il numero nel risultato di Google è quello della pagina
// e non c'è un secondo calcolo da tenere allineato. La descrizione è la frase d'apertura della
// pagina più la fonte. Il titolo apre con il tema o, in home, con il nome del sito.
// Foglia senza DOM: la legge scripts/build-leads.ts, che le passa i testi già calcolati.
import type { SearchHead } from "./leads.ts";
import type { Translate } from "./types.ts";

// Il testo di un data-lead già calcolato per la stessa lingua, null se manca.
export type LeadLookup = (name: string) => string | null;

// Le pagine, con il prefisso dei loro data-lead: <prefisso>-head-title e <prefisso>-head-description.
export const TEXT_HEAD_PAGES = [
  "home",
  "tax",
  "exec",
  "pens",
  "growth",
  "tax-burden",
  "eu",
  "ineq",
  "inc",
  "regions",
  "journey",
  "sd",
  "italy",
  "map",
  "abroad"
] as const;
export type TextHeadPage = (typeof TEXT_HEAD_PAGES)[number];

interface HeadParts {
  readonly title: string;
  readonly lead: string;
  readonly source: string;
}

function parts(t: Translate, page: TextHeadPage, read: (name: string) => string): HeadParts {
  switch (page) {
    case "home":
      return {
        title: t`Come siamo messi? I conti dell’Italia spiegati con i dati ufficiali`,
        lead: read("home-lead"),
        source: t`Dati del bilancio dello Stato, MEF su BDAP.`
      };
    case "sd":
      return {
        title: t`Debito pubblico e risparmio nei paesi UE · C’è un legame?`,
        lead: read("sd-lead"),
        source: t`Calcoli del portale su dati Eurostat.`
      };
    case "tax":
      return {
        title: t`Quanto pesa l’IRPEF per fascia di reddito in Italia?`,
        lead: read("tax-lead"),
        source: t`Dati MEF, Dipartimento delle Finanze.`
      };
    case "exec":
      return {
        title: t`Spese dello Stato · Pagati ${read("exec-paid-value")} ogni 100\u00a0€ autorizzati`,
        lead: read("exec-lead"),
        source: t`Dati del rendiconto MEF su BDAP.`
      };
    case "pens":
      return {
        title: t`Pensioni in Italia · ${read("pens-weight-it-value")} ogni 100\u00a0€ di PIL`,
        lead: read("pens-lead"),
        source: t`Dati Eurostat (ESSPROS).`
      };
    case "growth":
      return {
        title: t`Crescita del PIL reale in Italia e nell’Unione europea`,
        lead: read("growth-lead"),
        source: t`Dati Eurostat, variazioni calcolate dal portale.`
      };
    case "tax-burden":
      return {
        title: t`Pressione fiscale in Italia · ${read("tax-level-it-value")} ogni 100\u00a0€ di PIL`,
        lead: read("tax-burden-lead"),
        source: t`Dati Eurostat.`
      };
    case "eu":
      return {
        title: t`Spesa pubblica in Italia · ${read("eu-level-it-value")} ogni 100\u00a0€ di PIL`,
        lead: read("eu-lead"),
        source: t`Dati Eurostat.`
      };
    case "ineq":
      return {
        title: t`Disuguaglianza dei redditi in Italia e nell’Unione europea`,
        lead: read("ineq-lead"),
        source: t`Dati Eurostat, indagine EU-SILC.`
      };
    case "inc":
      return {
        title: t`Redditi dichiarati in Italia per fascia di reddito ed età`,
        lead: read("inc-lead"),
        source: t`Dati MEF, Dipartimento delle Finanze.`
      };
    case "regions":
      return {
        title: t`Entrate e spese pubbliche per regione · Saldo per abitante`,
        lead: read("regions-lead"),
        source: t`Conti Pubblici Territoriali e abitanti Eurostat.`
      };
    case "italy":
      return {
        title: t`L’Italia in numeri: crescita, lavoro, debito, tasse e pensioni accanto all’UE`,
        lead: read("italy-lead"),
        source: t`Dati Eurostat.`
      };
    case "abroad":
      return {
        title: t`Italiani all’estero: quanti sono, in quali paesi e di quali regioni`,
        lead: read("abroad-lead"),
        source: t`Dati ISTAT.`
      };
    case "map":
      return {
        title: t`Densità di popolazione e reddito medio per comune: la mappa 3D`,
        lead: read("map-lead"),
        source: t`Dati ISTAT, Eurostat e MEF.`
      };
    case "journey":
      return {
        title: t`Costo del lavoro · Su 100\u00a0€, circa ${read("journey-stage-4-value")} in beni e servizi`,
        lead: read("journey-lead"),
        source: t`Dati Eurostat e Commissione europea.`
      };
  }
}

// Titolo e descrizione di una pagina, null se una delle frasi che li compongono manca.
export function textHead(t: Translate, page: TextHeadPage, lookup: LeadLookup): SearchHead | null {
  const missing: string[] = [];
  const read = (name: string): string => {
    const value = lookup(name);
    if (value === null) missing.push(name);
    return value ?? "";
  };
  const head = parts(t, page, read);
  return missing.length > 0 ? null : { title: head.title, description: `${head.lead} ${head.source}` };
}
