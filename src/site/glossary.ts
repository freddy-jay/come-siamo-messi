// Le parole del vocabolario (/vocabolario): l'elenco delle ancore e il collegamento che le
// altre pagine mettono sulle loro glosse. Importa solo text.ts, un'altra foglia senza DOM,
// perché la usano sia i moduli di app/ (con LOCALE_TAG) sia le pagine con un modulo proprio,
// come regioni.ts, che la lingua la ricevono come parametro e girano anche in Node.
//
// Le definizioni non stanno qui: vivono in vocabolario.ts, caricato solo su quella pagina.
// Qui c'è quanto basta per scrivere un link giusto da qualunque punto del sito, con un tipo
// che rifiuta un'ancora inesistente. I link scritti a mano nell'HTML statico li controlla
// test/vocabulary.test.ts.

import { escapeHtml } from "./text.ts";

// L'ordine è quello della pagina: bilancio, debito ed economia, tasse, famiglie. Il
// debito viene subito dopo il bilancio perché chi legge il saldo da finanziare chiede quello.
export const GLOSSARY_IDS = [
  "previsione-definitiva",
  "saldo-netto-da-finanziare",
  "missione",
  "impegno",
  "pagato",
  "accertato",
  "riscosso",
  "versato",
  "debito-pubblico",
  "deficit",
  "interessi",
  "pil",
  "inflazione",
  "rivalutato-a-oggi",
  "occupati",
  "irpef",
  "scaglione",
  "contributi-sociali",
  "pressione-fiscale",
  "residuo-fiscale",
  "media",
  "mediana",
  "decile",
  "ricchezza-netta"
] as const;

export type GlossaryId = (typeof GLOSSARY_IDS)[number];

// L'indirizzo di una parola nella lingua della pagina: /vocabolario#mediana in italiano,
// /en/vocabolario#mediana in inglese. La lingua arriva come etichetta di località
// ("it-IT", "en-GB"), che tutti i chiamanti hanno già in mano.
export function glossaryHref(id: GlossaryId, locale: string): string {
  return `${locale.startsWith("en") ? "/en" : ""}/vocabolario#${id}`;
}

// La glossa in linea che diventa un collegamento: il testo resta quello della pagina, il
// link porta alla definizione. Il testo arriva in chiaro e qui si mette in sicurezza, così
// chi chiama può infilare il risultato dentro un t`…` che finisce in innerHTML. La classe
// term-link serve ai contenitori che vestono i propri link da pulsante (la nota del conto in
// home li mette a capo e in grassetto): lì la glossa deve restare dentro la frase.
export function glossaryLink(id: GlossaryId, text: string, locale: string): string {
  return `<a class="term-link" href="${glossaryHref(id, locale)}">${escapeHtml(text)}</a>`;
}
