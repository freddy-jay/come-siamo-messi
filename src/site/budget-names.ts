// I nomi leggibili delle categorie economiche del rendiconto dello Stato. BDAP le pubblica con i nomi
// della contabilità pubblica, in maiuscolo («CONTRIBUTI AGLI INVESTIMENTI AD AMMINISTRAZIONI
// PUBBLICHE»): la pagina li scrive in italiano corrente, e il nome ufficiale resta nei dati e nei
// dettagli. Foglia senza DOM, come leads.ts: la usano app/budget.ts (il menu di /analisi), la pagina
// /previsto-e-speso e scripts/build-leads.ts, che scrive la risposta della scheda delle voci nell'HTML
// in tutte e due le lingue. Per questo t arriva come argomento.

import type { Translate } from "./types.ts";

// Il nome di una categoria di spesa, dal suo codice. null per un codice che il portale non conosce:
// chi chiama scrive allora il nome ufficiale, ripulito (tidyLabel).
export function spendingItemName(t: Translate, code: string): string | null {
  switch (code) {
    case "1":
      return t`Stipendi dei dipendenti pubblici`;
    case "2":
      return t`Acquisti di beni e servizi`;
    case "3":
      return t`Imposte che lo Stato paga a sé stesso`;
    case "4":
      return t`Soldi girati a Regioni, Comuni e altri enti`;
    case "5":
      return t`Sussidi e trasferimenti alle famiglie`;
    case "6":
      return t`Trasferimenti alle imprese`;
    case "7":
      return t`Trasferimenti all’estero`;
    case "8":
      return t`Contributo dell’Italia al bilancio europeo`;
    case "9":
      return t`Interessi sul debito`;
    case "10":
      return t`Rimborsi d’imposta ai contribuenti`;
    case "12":
      return t`Altre spese correnti`;
    case "13":
      return t`Fondi non ancora assegnati (spesa corrente)`;
    case "21":
      return t`Opere, immobili e terreni`;
    case "22":
      return t`Contributi agli investimenti di enti pubblici`;
    case "23":
      return t`Contributi agli investimenti delle imprese`;
    case "24":
      return t`Contributi a investimenti di famiglie e no profit`;
    case "25":
      return t`Contributi a investimenti all’estero`;
    case "26":
      return t`Altri trasferimenti per investimenti`;
    case "27":
      return t`Fondi non ancora assegnati (investimenti)`;
    case "31":
      return t`Acquisto di partecipazioni e crediti`;
    case "61":
      return t`Rimborso di prestiti in scadenza`;
    default:
      return null;
  }
}

// Il nome di un titolo delle entrate, dal suo codice; null per un codice sconosciuto.
export function revenueItemName(t: Translate, code: string): string | null {
  switch (code) {
    case "1":
      return t`Imposte e tasse`;
    case "2":
      return t`Entrate non tributarie`;
    case "3":
      return t`Vendita di beni pubblici e crediti riscossi`;
    case "4":
      return t`Nuovi prestiti accesi dallo Stato`;
    default:
      return null;
  }
}
