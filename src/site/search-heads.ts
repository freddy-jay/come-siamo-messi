// Il risultato di ricerca (titolo e meta description) delle pagine che non hanno una funzione
// propria come debtHead o savingsHead: lo si compone dalle frasi e dalle cifre che la pagina già
// scrive dallo snapshot (data-lead), così il numero nel risultato di Google è quello della pagina
// e non c'è un secondo calcolo da tenere allineato. La descrizione è la frase d'apertura della
// pagina più la fonte. Il titolo apre con il tema, nelle parole di chi cerca, e subito dopo dà il fatto
// con la sua cifra: Google taglia i titoli lunghi, quindi quello che può mancare sta in fondo. In home
// apre con il nome del sito.
// Foglia senza DOM: la legge scripts/build-leads.ts, che le passa i testi già calcolati.
import type { SearchHead } from "./leads.ts";
import type { Translate } from "./types.ts";

// Il testo di un data-lead già calcolato per la stessa lingua, null se manca. Un testo vuoto è una cifra
// che la fonte non pubblica: vale come mancante, perché il titolo resterebbe a metà.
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
        title: t`Debito pubblico e risparmio nell’UE: c’è un legame?`,
        lead: read("sd-lead"),
        source: t`Calcoli del portale su dati Eurostat.`
      };
    case "tax":
      return {
        title: t`IRPEF: ${read("tax-phone-value")} ogni 100\u00a0€ di reddito. Quanto paga ogni fascia`,
        lead: read("tax-lead"),
        source: t`Dati MEF, Dipartimento delle Finanze.`
      };
    case "exec":
      return {
        title: t`Spese dello Stato: pagati ${read("exec-paid-value")} ogni 100\u00a0€ autorizzati`,
        lead: read("exec-lead"),
        source: t`Dati del rendiconto MEF su BDAP.`
      };
    case "pens":
      return {
        title: t`Quanto costano le pensioni in Italia? ${read("pens-weight-total")} nel ${read("pens-weight-year")}`,
        lead: read("pens-lead"),
        source: t`Dati Eurostat (ESSPROS).`
      };
    case "growth":
      return {
        title: t`Crescita del PIL in Italia: ${read("growth-pair-1-value")} dal ${read("growth-pair-since")}, UE ${read("growth-pair-2-value")}`,
        lead: read("growth-lead"),
        source: t`Dati Eurostat, variazioni calcolate dal portale.`
      };
    case "tax-burden":
      return {
        title: t`Pressione fiscale in Italia: ${read("tax-level-it-value")} ogni 100\u00a0€ di PIL, UE ${read("tax-level-eu-value")}`,
        lead: read("tax-burden-lead"),
        source: t`Dati Eurostat.`
      };
    case "eu":
      return {
        title: t`Spesa pubblica in Italia: ${read("eu-level-it-value")} ogni 100\u00a0€ di PIL, UE ${read("eu-level-eu-value")}`,
        lead: read("eu-lead"),
        source: t`Dati Eurostat.`
      };
    case "ineq":
      return {
        title: t`Disuguaglianza in Italia: il 20% più ricco ha ${read("ineq-ratio-it-value")} per ogni euro del 20% più povero`,
        lead: read("ineq-lead"),
        source: t`Dati Eurostat, indagine EU-SILC.`
      };
    case "inc":
      return {
        title: t`Redditi in Italia: ${read("inc-band-1-value")} contribuenti su 100 ${read("inc-band-1-name")}`,
        lead: `${read("inc-lead")} ${t`Più di 50.000 euro: ${read("inc-over-1-share")}, cioè ${read("inc-over-value")} di contribuenti.`}`,
        source: t`Dati MEF, Dipartimento delle Finanze.`
      };
    case "regions":
      return {
        title: t`Entrate e spese pubbliche per regione: ${read("regions-phone-value")} in attivo`,
        lead: read("regions-lead"),
        source: t`Conti Pubblici Territoriali e abitanti Eurostat.`
      };
    case "italy":
      return {
        title: t`L’Italia in numeri: debito ${read("italy-debt-it-value")} ogni 100\u00a0€ di PIL, ${read("italy-debt-eu-value")}`,
        lead: read("italy-lead"),
        source: t`Dati Eurostat.`
      };
    case "abroad":
      return {
        title: t`Italiani all’estero: ${read("abroad-phone-value")} nel mondo, paese per paese`,
        lead: read("abroad-lead"),
        source: t`Dati ISTAT.`
      };
    case "map":
      return {
        title: t`Densità di popolazione in Italia: ${read("map-density-value")} abitanti per km², la mappa 3D`,
        lead: read("map-lead"),
        source: t`Dati ISTAT, Eurostat e MEF.`
      };
    case "journey":
      return {
        title: t`Costo del lavoro: su 100\u00a0€ ne arrivano ${read("journey-stage-3-value")} in busta paga`,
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
    if (value === null || value === "") missing.push(name);
    return value ?? "";
  };
  const head = parts(t, page, read);
  return missing.length > 0 ? null : { title: head.title, description: `${head.lead} ${head.source}` };
}
