// Il risultato di ricerca (titolo e meta description) delle pagine che non hanno una funzione
// propria come debtHead o savingsHead: lo si compone dalle frasi e dalle cifre che la pagina già
// scrive dallo snapshot (data-lead), così il numero nel risultato di Google è quello della pagina
// e non c'è un secondo calcolo da tenere allineato. La descrizione è la frase d'apertura della
// pagina più la fonte; il titolo è la domanda con la cifra della risposta.
// Foglia senza DOM: la legge scripts/build-leads.ts, che le passa i testi già calcolati.
import type { SearchHead } from "./leads.ts";
import type { Translate } from "./types.ts";

// Il testo di un data-lead già calcolato per la stessa lingua, null se manca.
export type LeadLookup = (name: string) => string | null;

const SITE = "Come siamo messi?";

// Le pagine, con il prefisso dei loro data-lead: <prefisso>-head-title e <prefisso>-head-description.
export const TEXT_HEAD_PAGES = ["home", "tax", "exec", "pens", "growth", "tax-burden", "eu", "ineq", "inc", "regions", "journey"] as const;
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
        title: t`Bilancio dello Stato: ${read("home-coverage-total-value")} di spese autorizzate, ${read("home-gap-value")} da finanziare`,
        lead: read("home-lead"),
        source: t`Dati del bilancio dello Stato, MEF su BDAP.`
      };
    case "tax":
      return {
        title: t`Quanto pesa l’IRPEF sui redditi dichiarati? ${read("tax-ratio-value")} ogni 100\u00a0€ di reddito`,
        lead: read("tax-lead"),
        source: t`Dati MEF, Dipartimento delle Finanze.`
      };
    case "exec":
      return {
        title: t`Quanto è stato pagato dell’autorizzato? ${read("exec-paid-value")} pagati su ${read("exec-paid-definitive-value")}\u00a0mld\u00a0€`,
        lead: read("exec-lead"),
        source: t`Dati del rendiconto MEF su BDAP.`
      };
    case "pens":
      return {
        title: t`Quanto pesano le pensioni? ${read("pens-weight-it-value")} del PIL in Italia, ${read("pens-weight-eu-value")} nell’UE-27`,
        lead: read("pens-lead"),
        source: t`Dati Eurostat (ESSPROS).`
      };
    case "growth":
      return {
        title: t`Cresciamo quanto gli altri? PIL reale ${read("growth-pair-1-value")} in Italia, ${read("growth-pair-2-value")} nell’UE-27`,
        lead: read("growth-lead"),
        source: t`Dati Eurostat, variazioni calcolate dal portale.`
      };
    case "tax-burden":
      return {
        title: t`Quanto pesano tasse e contributi sul PIL? ${read("tax-level-it-value")} in Italia, ${read("tax-level-eu-value")} nell’UE-27`,
        lead: read("tax-burden-lead"),
        source: t`Dati Eurostat.`
      };
    case "eu":
      return {
        title: t`La spesa pubblica italiana è più alta che negli altri paesi UE? ${read("eu-level-value")} del PIL in Italia`,
        lead: read("eu-lead"),
        source: t`Dati Eurostat.`
      };
    case "ineq":
      return {
        title: t`Quanto distano i redditi alti da quelli bassi? ${read("ineq-ratio-value")} in Italia, ${read("ineq-ratio-eu-value")} nell’UE-27`,
        lead: read("ineq-lead"),
        source: t`Dati Eurostat, indagine EU-SILC.`
      };
    case "inc":
      return {
        title: t`Come si distribuiscono i redditi dichiarati? ${read("inc-share-value")} dei contribuenti fino a 20.000\u00a0€`,
        lead: read("inc-lead"),
        source: t`Dati MEF, Dipartimento delle Finanze.`
      };
    case "regions":
      return {
        title: t`Residuo fiscale per abitante, territorio per territorio: il più alto è ${read("regions-rank-value")}`,
        lead: read("regions-lead"),
        source: t`Conti Pubblici Territoriali e abitanti Eurostat.`
      };
    case "journey":
      return {
        title: t`Quanto resta nel carrello da 100 euro di costo del lavoro? ${read("journey-cart-value")}`,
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
  return missing.length > 0 ? null : { title: `${head.title} · ${SITE}`, description: `${head.lead} ${head.source}` };
}
