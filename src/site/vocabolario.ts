// Pagina "Che cosa vuol dire?" (/vocabolario): le parole dei conti pubblici che il sito usa,
// spiegate in due righe, con i collegamenti alle pagine dove si incontrano. Per quattro parole
// c'è un esempio da toccare, costruito solo su quello che il portale ha già: gli snapshot
// inflation.json, wealth.json ed execution.json (lo stesso di /previsto-e-speso), e gli scaglioni
// IRPEF di irpef.ts. In cima, sul modello A2 (consegna «Vocabolario»), una parola spiegata in tre
// domande: quella parte è HTML statico, tranne la definizione e i conteggi, scritti da
// scripts/build-vocabulary.ts con le funzioni di qui.
//
// Montata da app.ts su [data-vocabulary], come le altre pagine con un modulo proprio: riceve
// t, la località, il registro delle pagine e fetchJson come parametri. L'articolo davanti a una
// percentuale e gli indirizzi nella lingua della pagina vengono da numberArticle e localHref,
// gli stessi del resto del sito: leggono <html lang> all'import, quindi test/vocabulary.test.ts
// carica questo modulo dopo aver messo un document finto, come fa income-page.test.ts.
//
// Le regole della pagina. Le definizioni sono testo del portale, non citazioni: ognuna segue
// l'uso di una fonte ufficiale, dichiarata nella nota sul metodo. Le glosse in linea delle
// altre pagine restano dove sono e portano qui con un link (glossary.ts): il vocabolario è un
// secondo livello, non un rimando al posto della spiegazione. Gli esempi scrivono solo numeri
// degli snapshot o calcoli dichiarati del portale, e si aprono a richiesta: il primo schermo
// è solo testo, e nessuno snapshot si scarica finché non apri un esempio.

import { waterfallRows } from "./answer-bars.ts";
import { revenueCollectionTotals } from "./budget-totals.ts";
import { assertNever, must, mustBe } from "./errors.ts";
import { GLOSSARY_IDS, type GlossaryId } from "./glossary.ts";
import { IRPEF_BRACKETS_SINCE, irpefBracketList, irpefSlices } from "./irpef.ts";
import { escapeHtml, numberFormat, type NumberFormat } from "./text.ts";
import { wealthPeriodLabel } from "./leads.ts";
import { isExecutionSnapshot, isInflationSnapshot, isWealthSnapshot } from "./types.ts";
import type { ExecutionSnapshot, InflationSnapshot, SnapshotGuard, Translate, WealthSnapshot, WealthThresholdsRow } from "./types.ts";
// Solo il tipo: il registro delle pagine lo passa app.ts. La riga sparisce dal codice emesso.
import type { NAV_LINKS } from "./app/nav.ts";
import { numberArticle } from "./app/format.ts";
import { localHref } from "./app/i18n.ts";

// ---------------------------------------------------------------------------
// Il registro
// ---------------------------------------------------------------------------

// I quattro gruppi, nell'ordine in cui un lettore incontra le parole: il conto dello Stato
// in home, le tasse, il debito e l'economia, le famiglie.
export type GlossaryGroupId = "bilancio" | "tasse" | "debito" | "famiglie";

// Gli esempi da toccare: uno per parola, solo dove uno snapshot regge una scena onesta.
export type GlossaryExampleId = "inflation" | "irpef" | "median" | "collection";

// Chi dà l'uso ufficiale della parola. È l'elenco della nota sul metodo.
export type GlossaryPublisher = "rgs" | "normattiva" | "agenzia-entrate" | "eurostat" | "istat" | "bancaditalia" | "cpt";

// Le pagine a cui una parola rimanda: solo mete del registro NAV_LINKS, così un link rotto
// non passa il controllo dei tipi.
export type GlossaryPagePath = (typeof NAV_LINKS)[number]["href"];

export interface GlossaryGroup {
  readonly id: GlossaryGroupId;
  readonly title: string;
}

export interface GlossarySource {
  readonly publisher: GlossaryPublisher;
  readonly url: string;
}

export interface GlossaryEntry {
  readonly id: GlossaryId;
  readonly group: GlossaryGroupId;
  // Il nome nella lingua della pagina; official è quello delle fonti, in italiano, che la
  // pagina inglese mostra accanto perché è la parola che si ritrova nei documenti.
  readonly term: string;
  readonly official: string;
  readonly definition: string;
  readonly pages: readonly GlossaryPagePath[];
  readonly source: GlossarySource;
  readonly example: GlossaryExampleId | null;
}

// Tutto quello che una voce dice, tranne l'ancora: l'ancora è la chiave della tabella.
type GlossaryEntryBody = Omit<GlossaryEntry, "id">;

// Il glossario della Ragioneria Generale dello Stato risponde a una ricerca per parola con
// un indirizzo stabile: è lì che il lettore ritrova la definizione ufficiale.
const RGS_GLOSSARY = "https://www.rgs.mef.gov.it/VERSIONE-I/supporto_e_contatti/supporto_al_cittadino/glossari/index.html";
const EUROSTAT_GLOSSARY = "https://ec.europa.eu/eurostat/statistics-explained/index.php?title=Glossary:";
const ISTAT_PRICES = "https://www.istat.it/tavole-di-dati/prezzi-al-consumo-dati/";
const BANCA_ITALIA_DWA = "https://www.bancaditalia.it/statistiche/tematiche/conti-patrimoniali/conti-distributivi/index.html";

function rgsSource(query: string): GlossarySource {
  return { publisher: "rgs", url: `${RGS_GLOSSARY}?area=&glossario=${encodeURIComponent(query)}` };
}

function eurostatSource(page: string): GlossarySource {
  return { publisher: "eurostat", url: `${EUROSTAT_GLOSSARY}${page}` };
}

export function glossaryGroups(t: Translate): readonly GlossaryGroup[] {
  return [
    { id: "bilancio", title: t`Il bilancio dello Stato` },
    { id: "tasse", title: t`Le tasse` },
    { id: "debito", title: t`Debito, prezzi e lavoro` },
    { id: "famiglie", title: t`Le famiglie` }
  ];
}

// Le voci nell'ordine di GLOSSARY_IDS, che è l'ordine della pagina. La tabella ha per chiave
// l'ancora: il tipo del valore di ritorno obbliga ad avere una voce per ogni parola e
// nessuna in più.
export function glossaryEntries(t: Translate, locale: string): readonly GlossaryEntry[] {
  const bodies = glossaryBodies(t, locale);
  return GLOSSARY_IDS.map(id => ({ id, ...bodies[id] }));
}

function glossaryBodies(t: Translate, locale: string): Readonly<Record<GlossaryId, GlossaryEntryBody>> {
  return {
    "previsione-definitiva": {
      group: "bilancio",
      term: t`Previsione definitiva`,
      official: "previsione definitiva di competenza",
      definition: t`Il bilancio dello Stato come risulta a fine anno: la legge di bilancio più le modifiche decise durante l’anno. Per le spese è un tetto, per le entrate una stima: sul sito sono le «spese autorizzate» e le «entrate previste», non soldi già pagati o incassati.`,
      pages: ["/#conti", "/previsto-e-speso"],
      source: rgsSource("previsioni definitive"),
      example: null
    },
    "saldo-netto-da-finanziare": {
      group: "bilancio",
      term: t`Saldo netto da finanziare`,
      official: "saldo netto da finanziare",
      definition: t`Entrate finali meno spese finali, cioè senza i prestiti che lo Stato accende o rimborsa. Quando è negativo il sito lo chiama «da finanziare»: la parte delle spese autorizzate non coperta dalle entrate previste, che non è automaticamente nuovo debito.`,
      pages: ["/#conti", "/debito-pubblico"],
      source: rgsSource("saldo netto da finanziare"),
      example: null
    },
    missione: {
      group: "bilancio",
      term: t`Missione`,
      official: "missione",
      definition: t`Una delle grandi voci in cui il bilancio dello Stato divide la spesa secondo lo scopo: istruzione, difesa, pensioni, debito. Sul sito i nomi delle missioni sono riscritti in italiano corrente; quello ufficiale compare quando apri la voce.`,
      pages: ["/#conti", "/debito-pubblico"],
      source: { publisher: "normattiva", url: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2009-12-31;196~art21" },
      example: null
    },
    impegno: {
      group: "bilancio",
      term: t`Impegno`,
      official: "impegno",
      definition: t`Il primo passo di una spesa: lo Stato si obbliga a pagare una somma, per esempio con un contratto, entro il limite autorizzato. Se a fine anno non è ancora pagata, resta fra i residui (spese impegnate e non pagate: un debito dello Stato).`,
      pages: ["/previsto-e-speso"],
      source: rgsSource("impegno"),
      example: null
    },
    pagato: {
      group: "bilancio",
      term: t`Pagato`,
      official: "pagamenti",
      definition: t`I soldi usciti davvero dalle casse dello Stato. Il «pagato nell’anno» del sito riguarda le spese di quell’anno; quanto si paga sui residui (impegni degli anni precedenti non ancora saldati) è indicato a parte.`,
      pages: ["/previsto-e-speso"],
      source: rgsSource("contabilità finanziaria"),
      example: null
    },
    accertato: {
      group: "bilancio",
      term: t`Accertato`,
      official: "accertamenti",
      definition: t`Lo Stato stabilisce che una somma gli è dovuta, da chi e per quanto: da quel momento ha il diritto di incassarla, ma non l’ha ancora incassata. La cifra può essere più alta di quella prevista nel bilancio.`,
      pages: ["/previsto-e-speso"],
      source: rgsSource("accertamento"),
      example: null
    },
    riscosso: {
      group: "bilancio",
      term: t`Riscosso`,
      official: "riscossioni",
      definition: t`Il secondo passo: la somma accertata viene incassata davvero. Quello che resta da riscuotere non è per forza evasione: contano i tempi e le regole con cui si registrano le entrate.`,
      pages: ["/previsto-e-speso"],
      source: rgsSource("riscossione"),
      example: null
    },
    versato: {
      group: "bilancio",
      term: t`Versato`,
      official: "versamenti",
      definition: t`L’ultimo passo: i soldi riscossi arrivano in Tesoreria, il conto dello Stato presso la Banca d’Italia. Fra riscosso e versato c’è quello che è già stato incassato ma è ancora per strada.`,
      pages: ["/previsto-e-speso"],
      source: rgsSource("versamento"),
      example: "collection"
    },
    irpef: {
      group: "tasse",
      term: t`IRPEF`,
      official: "IRPEF",
      definition: t`L’imposta sul reddito delle persone fisiche, la principale imposta sui redditi individuali. Si paga a scaglioni su stipendi, pensioni e altri redditi: l’aliquota più alta vale solo per la parte di reddito sopra ogni soglia.`,
      pages: ["/le-mie-tasse", "/redditi"],
      source: {
        publisher: "agenzia-entrate",
        url: "https://www.agenziaentrate.gov.it/portale/imposta-sul-reddito-delle-persone-fisiche-irpef-/aliquote-e-calcolo-dell-irpef"
      },
      example: "irpef"
    },
    scaglione: {
      group: "tasse",
      term: t`Scaglione`,
      official: "scaglione",
      definition: t`Una fascia di reddito fissata dalla legge, con l’aliquota IRPEF che vale solo per la parte di reddito dentro la fascia: non è una classe delle statistiche MEF sulle dichiarazioni. Dal ${IRPEF_BRACKETS_SINCE}: ${irpefBracketList(t, locale)}.`,
      pages: ["/le-mie-tasse"],
      source: {
        publisher: "agenzia-entrate",
        url: "https://www.agenziaentrate.gov.it/portale/imposta-sul-reddito-delle-persone-fisiche-irpef-/aliquote-e-calcolo-dell-irpef"
      },
      example: null
    },
    "contributi-sociali": {
      group: "tasse",
      term: t`Contributi sociali`,
      official: "contributi sociali",
      definition: t`I soldi che lavoratori, datori di lavoro e autonomi versano per pensioni e altre tutele, come malattia e disoccupazione. Vanno agli enti di previdenza come l’INPS, non al bilancio dello Stato, ma contano nella pressione fiscale.`,
      pages: ["/pensioni", "/pressione-fiscale", "/viaggio-di-un-euro"],
      source: eurostatSource("Social_contributions"),
      example: null
    },
    "pressione-fiscale": {
      group: "tasse",
      term: t`Pressione fiscale`,
      official: "pressione fiscale",
      definition: t`Entrate da imposte e contributi sociali registrate in un anno dalle amministrazioni pubbliche, divise per il PIL. Dice quanta parte del reddito del paese passa dal fisco, non quanto paga una singola persona.`,
      pages: ["/pressione-fiscale"],
      source: { publisher: "eurostat", url: "https://ec.europa.eu/eurostat/cache/metadata/en/gov_10a_taxag_esms.htm" },
      example: null
    },
    "residuo-fiscale": {
      group: "tasse",
      term: t`Residuo fiscale`,
      official: "residuo fiscale",
      definition: t`Entrate pubbliche attribuite a un territorio meno spese dello stesso territorio e anno. In Regioni il portale usa i Conti Pubblici Territoriali, esclude gli interessi e divide per gli abitanti al 1° gennaio: non misura quanto pagano e ricevono i residenti.`,
      pages: ["/regioni"],
      source: {
        publisher: "cpt",
        url: "https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/"
      },
      example: null
    },
    "debito-pubblico": {
      group: "debito",
      term: t`Debito pubblico`,
      official: "debito pubblico",
      definition: t`Quanto le amministrazioni pubbliche (Stato, enti locali, enti di previdenza) devono ancora restituire a chi ha prestato loro i soldi, senza contare i prestiti fra di loro. È il debito misurato con le regole europee, spesso in rapporto al PIL.`,
      pages: ["/debito-pubblico", "/europa"],
      source: eurostatSource("Government_debt"),
      example: null
    },
    interessi: {
      group: "debito",
      term: t`Interessi`,
      official: "interessi",
      definition: t`Il costo dei prestiti: quello che lo Stato paga ogni anno a chi possiede i suoi titoli, come BTP e BOT, oltre a restituire la somma alla scadenza. È una spesa che non paga né servizi né investimenti.`,
      pages: ["/debito-pubblico", "/#conti"],
      source: eurostatSource("Interest"),
      example: null
    },
    pil: {
      group: "debito",
      term: t`PIL`,
      official: "prodotto interno lordo (PIL)",
      definition: t`Il prodotto interno lordo è il valore dei beni e servizi finali prodotti in un paese in un anno, senza contare due volte i prodotti usati per farne altri. Serve da metro per confrontare debito e tasse fra paesi e anni diversi.`,
      pages: ["/crescita", "/debito-pubblico", "/pressione-fiscale", "/europa", "/risparmio-e-debito"],
      source: eurostatSource("Gross_domestic_product_(GDP)"),
      example: null
    },
    inflazione: {
      group: "debito",
      term: t`Inflazione`,
      official: "inflazione",
      definition: t`La crescita dei prezzi nel tempo: con gli stessi euro si comprano meno cose. Il sito la misura con l’indice ISTAT dei prezzi al consumo (NIC), che segue il paniere medio delle famiglie italiane.`,
      pages: ["/#conti", "/disuguaglianza"],
      source: { publisher: "istat", url: ISTAT_PRICES },
      example: "inflation"
    },
    "rivalutato-a-oggi": {
      group: "debito",
      term: t`Rivalutato a oggi`,
      official: "rivalutazione monetaria",
      definition: t`Il pulsante «Rivalutato a oggi» riporta le cifre degli anni passati al valore dell’ultimo anno con l’indice ISTAT dei prezzi, per confrontare anni lontani. È un calcolo del portale: il dato della fonte resta quello «Come pubblicato».`,
      pages: ["/#conti"],
      source: { publisher: "istat", url: ISTAT_PRICES },
      example: null
    },
    occupati: {
      group: "debito",
      term: t`Occupati, disoccupati, inattivi`,
      official: "occupati, disoccupati, inattivi",
      definition: t`Occupato è chi nella settimana dell’indagine ha lavorato almeno un’ora, o aveva un lavoro da cui era solo assente; disoccupato chi non lavora, cerca e potrebbe cominciare entro due settimane; inattivo chi non è né l’uno né l’altro.`,
      pages: ["/lavoro"],
      source: eurostatSource("Employed_person_-_LFS"),
      example: null
    },
    media: {
      group: "famiglie",
      term: t`Media`,
      official: "media",
      definition: t`Il totale diviso per il numero di famiglie, o di persone. Bastano pochi patrimoni molto grandi per tirarla su: per questo, con la ricchezza, la media sta molto sopra la mediana.`,
      pages: ["/ricchezza", "/risparmi", "/viaggio-di-un-euro"],
      source: eurostatSource("Average"),
      example: null
    },
    mediana: {
      group: "famiglie",
      term: t`Mediana`,
      official: "mediana",
      definition: t`Il valore della famiglia a metà classifica: se metti in fila tutte le famiglie dalla meno ricca alla più ricca, metà arriva fino a quel valore, l’altra metà da lì in su. Più famiglie possono avere lo stesso valore.`,
      pages: ["/ricchezza", "/risparmi", "/redditi", "/disuguaglianza", "/viaggio-di-un-euro"],
      source: eurostatSource("Median"),
      example: "median"
    },
    decile: {
      group: "famiglie",
      term: t`Decile`,
      official: "decile",
      definition: t`Un decimo delle famiglie, messe in fila dalla meno alla più ricca: il primo decile è il 10% meno ricco, il decimo il 10% più ricco. Le soglie dicono quanto possiede la famiglia al confine fra un decile e l’altro.`,
      pages: ["/ricchezza"],
      source: { publisher: "bancaditalia", url: BANCA_ITALIA_DWA },
      example: null
    },
    "ricchezza-netta": {
      group: "famiglie",
      term: t`Ricchezza netta`,
      official: "ricchezza netta",
      definition: t`Tutto quello che una famiglia possiede, cioè case al valore di mercato, conti, titoli e quote di imprese, meno mutui e altri debiti. Sul sito si chiama anche patrimonio netto.`,
      pages: ["/ricchezza"],
      source: { publisher: "bancaditalia", url: BANCA_ITALIA_DWA },
      example: null
    }
  };
}

// Chi dà l'uso ufficiale, come compare sotto ogni voce, accanto a «Fonte:».
function publisherLabel(t: Translate, publisher: GlossaryPublisher): string {
  switch (publisher) {
    case "rgs":
      return t`Ragioneria Generale dello Stato (MEF), glossario`;
    case "normattiva":
      return t`Legge n. 196 del 2009 sulla contabilità pubblica, articolo 21 (Normattiva)`;
    case "agenzia-entrate":
      return t`Agenzia delle Entrate, aliquote e calcolo dell’IRPEF`;
    case "eurostat":
      return t`Eurostat, glossario e note metodologiche`;
    case "istat":
      return t`ISTAT, indici dei prezzi al consumo`;
    case "bancaditalia":
      return t`Banca d’Italia, Conti distributivi sulla ricchezza delle famiglie`;
    case "cpt":
      return t`Conti Pubblici Territoriali, Presidenza del Consiglio dei Ministri`;
    default:
      return assertNever(publisher, "fonte del vocabolario");
  }
}

// ---------------------------------------------------------------------------
// Numeri e parole
// ---------------------------------------------------------------------------

function euroFormatter(locale: string, digits: number): NumberFormat {
  return numberFormat(locale, { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function percent(value: number, locale: string, digits: number): string {
  return `${numberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)}%`;
}

// La percentuale con il suo articolo, "il 70%", "l’80%", "lo 0,9%": l'articolo lo sceglie
// numberArticle (app/format.ts) dal suono del numero, e in inglese non c'è.
function percentWithArticle(value: number, locale: string, digits: number): string {
  return `${numberArticle(value)}${percent(value, locale, digits)}`;
}

// ---------------------------------------------------------------------------
// La pagina
// ---------------------------------------------------------------------------

// Una meta del registro delle pagine, come la passa app.ts: dove porta e come si chiama.
export interface VocabularyPage {
  readonly href: string;
  readonly label: string;
}

export interface VocabularyOptions {
  readonly t: Translate;
  readonly locale: string;
  readonly pages: readonly VocabularyPage[];
  readonly fetchJson: <T>(path: string, guard: SnapshotGuard<T>) => Promise<T>;
}

// La frase sotto la risposta d'apertura (modello A2, consegna «Vocabolario»): la risposta è una parola,
// «accertato», spiegata in tre domande; questa frase dice che cos'altro c'è nella pagina, con il
// numero vero delle parole e degli esempi. scripts/build-vocabulary.ts la scrive nell'HTML dentro
// [data-vocabulary-count]; i testi sono tutti del portale.
export function vocabularyCount(t: Translate, entries: readonly GlossaryEntry[]): string {
  const count = entries.length;
  const examples = entries.filter(entry => entry.example !== null).length;
  const words =
    count === 1
      ? t`Sotto, la ${count} parola del sito, con le pagine dove la usiamo e la fonte.`
      : t`Sotto, tutte le ${count} parole del sito, con le pagine dove le usiamo e la fonte.`;
  const withExamples = examples === 0 ? "" : examples === 1 ? ` ${t`Una ha un esempio da toccare.`}` : ` ${t`${examples} hanno un esempio da toccare.`}`;
  return escapeHtml(`${words}${withExamples}`);
}

// L'indice delle parole, per gruppo, come pillole da 44 px dentro un <details> chiuso nell'apertura:
// chi arriva per una parola sola la trova in due tocchi, e il primo schermo resta la risposta.
export function vocabularyIndex(t: Translate, locale: string): string {
  const entries = glossaryEntries(t, locale);
  const count = entries.length;
  return `<details class="page-detail" id="indice"><summary>${escapeHtml(t`Indice delle ${count} parole`)}</summary><nav class="vocabulary-index" aria-label="${escapeHtml(t`Indice delle parole`)}">${glossaryGroups(
    t
  )
    .map(
      group =>
        `<div class="vocabulary-index-group"><p>${escapeHtml(group.title)}</p><ul>${entries
          .filter(entry => entry.group === group.id)
          .map(entry => `<li><a href="#${entry.id}">${escapeHtml(entry.term)}</a></li>`)
          .join("")}</ul></div>`
    )
    .join("")}</nav></details>`;
}

// La definizione di una parola, come testo: la prima domanda della pagina la ripete dentro
// [data-vocabulary-definition="<parola>"], scritta da scripts/build-vocabulary.ts dalla stessa voce.
export function glossaryDefinition(t: Translate, locale: string, id: GlossaryId): string {
  return escapeHtml(
    must(
      glossaryEntries(t, locale).find(entry => entry.id === id),
      `voce ${id}`
    ).definition
  );
}

// Che cosa serve per scrivere le voci: la lingua (t e località), i nomi delle pagine del
// registro e la regola degli indirizzi interni nella lingua della pagina.
export interface VocabularyMarkupOptions {
  readonly t: Translate;
  readonly locale: string;
  readonly pages: readonly VocabularyPage[];
  readonly href: (path: string) => string;
}

// Le quattro sezioni con le voci e la nota sul metodo, come markup. È testo del portale che non
// dipende da nessuno snapshot: scripts/build-vocabulary.ts lo scrive dentro public/vocabolario.html
// e public/en/vocabolario.html, così la pagina arriva già completa e non salta quando il JavaScript
// parte. test/vocabulary.test.ts controlla che le due copie siano quelle di qui. Ogni voce dice dove
// la incontri sul sito e la sua fonte (consegna, «Riferimenti»: fonte e pagina per ogni voce).
export function vocabularyMarkup(options: VocabularyMarkupOptions): string {
  const { t, locale } = options;
  const entries = glossaryEntries(t, locale);
  const groups = glossaryGroups(t);

  const pageLink = (path: GlossaryPagePath): string => {
    const page = must(
      options.pages.find(item => item.href === path),
      `pagina ${path} nel registro NAV_LINKS`
    );
    return `<a href="${options.href(path)}">${escapeHtml(page.label)}</a>`;
  };

  const heading = `<p class="eyebrow"><span></span> ${escapeHtml(t`Tutte le ${entries.length} parole, in quattro gruppi`)}</p>`;

  const entryMarkup = (entry: GlossaryEntry): string => {
    // Sotto il titolo, il nome che il lettore ritrova nei documenti ufficiali, quando è diverso:
    // «accertamenti» per Accertato, «previsione definitiva di competenza», e in inglese la
    // parola italiana. Resta in italiano anche nella pagina inglese: è la fonte, non il testo.
    const official =
      entry.official.toLocaleLowerCase("it") !== entry.term.toLocaleLowerCase("it")
        ? `<p class="vocabulary-official">${escapeHtml(t`Nelle fonti:`)} <span lang="it">${escapeHtml(entry.official)}</span></p>`
        : "";
    const example =
      entry.example === null
        ? ""
        : `<button type="button" class="vocabulary-example-toggle" data-example="${entry.example}" aria-expanded="false" aria-controls="esempio-${entry.id}">${escapeHtml(t`Guarda con un esempio`)}</button><div class="vocabulary-example" id="esempio-${entry.id}" data-example-panel="${entry.example}" hidden></div>`;
    return `<article class="vocabulary-entry" id="${entry.id}" aria-labelledby="${entry.id}-titolo">
      <div class="vocabulary-term"><h3 id="${entry.id}-titolo">${escapeHtml(entry.term)}</h3>${official}</div>
      <p class="vocabulary-definition">${escapeHtml(entry.definition)}</p>
      <p class="vocabulary-where"><span>${escapeHtml(t`Sul sito:`)}</span> ${entry.pages.map(pageLink).join(" · ")}</p>
      <p class="vocabulary-source"><span>${escapeHtml(t`Fonte:`)}</span> <a href="${escapeHtml(entry.source.url)}" target="_blank" rel="noreferrer">${escapeHtml(publisherLabel(t, entry.source.publisher))}\u00a0<span aria-hidden="true">↗</span></a></p>
      ${example}
    </article>`;
  };

  const sections = groups
    .map(
      group =>
        `<section class="vocabulary-group" aria-labelledby="gruppo-${group.id}"><h2 id="gruppo-${group.id}">${escapeHtml(group.title)}</h2><div class="vocabulary-entries">${entries
          .filter(entry => entry.group === group.id)
          .map(entryMarkup)
          .join("")}</div></section>`
    )
    .join("");

  // La nota sul metodo: le fonti stanno già sotto ogni voce; qui resta come sono scritte le
  // definizioni e da dove vengono i numeri degli esempi.
  const method = `<section class="vocabulary-method" aria-labelledby="vocabolario-metodo">
    <h2 id="vocabolario-metodo">${escapeHtml(t`Da dove vengono le definizioni`)}</h2>
    <p>${escapeHtml(t`Le definizioni sono scritte dal portale, in parole semplici: non sono citazioni. Ognuna segue l’uso che della parola fa una fonte ufficiale, quella scritta sotto la voce, e il collegamento porta alla sua pagina.`)}</p>
    <p>${escapeHtml(t`Gli esempi usano gli stessi dati delle altre pagine: l’indice ISTAT dei prezzi, i conti distributivi della Banca d’Italia, il rendiconto dello Stato su BDAP e gli scaglioni IRPEF pubblicati dall’Agenzia delle Entrate. Ogni calcolo del portale è indicato come tale accanto al numero.`)}</p>
  </section>`;

  return heading + sections + method;
}

export function mountVocabulary(root: HTMLElement, options: VocabularyOptions): void {
  const { t, locale } = options;
  // Le voci sono già nell'HTML; se una pagina non le avesse (una copia vecchia in cache), le
  // scrive qui con le stesse funzioni, invece di lasciare il lettore davanti al vuoto.
  if (!root.querySelector(".vocabulary-entry")) {
    root.innerHTML = vocabularyMarkup({ t, locale, pages: options.pages, href: localHref });
    const count = document.querySelector("[data-vocabulary-count]");
    if (count) count.innerHTML = vocabularyCount(t, glossaryEntries(t, locale));
  }

  // Con le voci già nella pagina il browser salta da solo all'ancora e :target funziona. La voce
  // prende comunque is-target, vestita come :target, per il caso in cui le voci siano state
  // scritte qui sopra, dopo che il browser aveva già risolto l'ancora; la classe se ne va alla
  // prossima ancora toccata.
  const target = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null;
  if (target && root.contains(target) && target.classList.contains("vocabulary-entry")) {
    target.classList.add("is-target");
    if (!target.matches(":target")) target.scrollIntoView({ block: "start", behavior: "instant" });
  }
  window.addEventListener("hashchange", () => {
    root.querySelectorAll(".vocabulary-entry.is-target").forEach(node => {
      node.classList.remove("is-target");
    });
    openIndexFor(window.location.hash);
  });

  // «Indice delle parole» in fondo allo schermo (la pillola che resta mentre si scorrono le voci)
  // porta a #indice: l'indice si apre, così la parola dopo è a un tocco.
  const openIndexFor = (hash: string): void => {
    if (hash !== "#indice") return;
    const index = document.getElementById("indice");
    if (index instanceof HTMLDetailsElement) index.open = true;
  };
  openIndexFor(window.location.hash);
  document.addEventListener("click", event => {
    const link = event.target instanceof Element ? event.target.closest('a[href="#indice"]') : null;
    if (link) openIndexFor("#indice");
  });

  // Chi arriva da una parola sottolineata di un'altra pagina torna al grafico da cui è partito: sotto la
  // voce, «Torna a Pensioni», che riporta indietro nella cronologia (la pagina ritrova lo scorrimento e la
  // scheda aperta). Solo da una pagina del sito, nella lingua della pagina, e solo sulla voce richiesta.
  if (target && root.contains(target) && target.classList.contains("vocabulary-entry")) {
    const from = sameSiteReferrer(document.referrer);
    if (from !== null && from.path !== "/vocabolario") {
      const page = options.pages.find(item => item.href === from.path || (from.path === "/" && item.href === "/#conti"));
      const label = page ? t`Torna a ${page.label}` : t`Torna alla pagina di prima`;
      const back = document.createElement("p");
      back.className = "vocabulary-back";
      back.innerHTML = `<a href="${escapeHtml(from.href)}">← ${escapeHtml(label)}</a>`;
      back.addEventListener("click", event => {
        if (window.history.length > 1) {
          event.preventDefault();
          window.history.back();
        }
      });
      target.append(back);
    }
  }

  // Gli esempi aperti: il disegno di ciascuno, dopo che i suoi dati sono arrivati. Vive qui
  // dentro, non a livello di modulo: è lo stato di questa pagina montata, non del file.
  const views = new Map<GlossaryExampleId, ExampleView>();
  const loading = new Set<GlossaryExampleId>();

  const renderView = (panel: HTMLElement, kind: GlossaryExampleId, view: ExampleView): void => {
    const output = view.output(view.range.value);
    panel.innerHTML = `<div class="vocabulary-example-body">
      <label class="vocabulary-range"><span>${escapeHtml(view.range.label)} <b data-range-value>${escapeHtml(output.valueText)}</b></span><input type="range" min="${view.range.min}" max="${view.range.max}" step="${view.range.step}" value="${view.range.value}" data-example-range="${kind}" aria-valuetext="${escapeHtml(output.valueText)}"></label>
      <div class="vocabulary-example-output" data-example-output aria-live="polite">${output.html}</div>
      <p class="vocabulary-example-note">${view.note}</p>
    </div>`;
  };

  const openExample = async (kind: GlossaryExampleId, panel: HTMLElement): Promise<void> => {
    const ready = views.get(kind);
    if (ready) {
      renderView(panel, kind, ready);
      return;
    }
    if (loading.has(kind)) return;
    loading.add(kind);
    panel.innerHTML = `<p class="vocabulary-example-status" role="status">${escapeHtml(loadingMessage(t, kind))}</p>`;
    try {
      const view = await loadExample(kind, options);
      if (view === null) {
        panel.innerHTML = `<p class="vocabulary-example-status" role="status">${escapeHtml(t`Esempio non disponibile: i dati che servono non ci sono in questo snapshot.`)}</p>`;
        return;
      }
      views.set(kind, view);
      renderView(panel, kind, view);
    } catch (error) {
      console.error(error);
      panel.innerHTML = `<p class="vocabulary-example-status" role="status">${escapeHtml(t`Esempio non disponibile: i dati non si sono caricati. Riprova ricaricando la pagina.`)}</p>`;
    } finally {
      loading.delete(kind);
    }
  };

  root.addEventListener("click", event => {
    const toggle = mustBe(event.target, Element, "bersaglio del click sul vocabolario").closest("[data-example]");
    if (!toggle) return;
    const button = mustBe(toggle, HTMLButtonElement, "[data-example]");
    const kind = exampleKind(button.dataset["example"]);
    const panel = mustBe(
      document.getElementById(must(button.getAttribute("aria-controls"), "aria-controls dell’esempio")),
      HTMLElement,
      "pannello dell’esempio"
    );
    const open = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", String(open));
    button.textContent = open ? t`Chiudi l’esempio` : t`Guarda con un esempio`;
    panel.hidden = !open;
    // Riaperto, l'esempio resta com'era: il cursore dove il lettore l'aveva lasciato. Si ridisegna
    // solo se non c'è ancora, o se la volta prima i dati non erano arrivati.
    if (open && !panel.querySelector("[data-example-range]")) void openExample(kind, panel);
  });

  // Il cursore riscrive solo la risposta e la cifra accanto all'etichetta: il campo resta
  // quello, con il fuoco e il dito del lettore sopra.
  root.addEventListener("input", event => {
    const node = mustBe(event.target, Element, "bersaglio del cursore del vocabolario").closest("[data-example-range]");
    if (!node) return;
    const input = mustBe(node, HTMLInputElement, "[data-example-range]");
    const kind = exampleKind(input.dataset["exampleRange"]);
    const view = views.get(kind);
    if (!view) return;
    const output = view.output(Number(input.value));
    const panel = must(input.closest(".vocabulary-example"), "pannello dell’esempio");
    must(panel.querySelector("[data-example-output]"), "risposta dell’esempio").innerHTML = output.html;
    must(panel.querySelector("[data-range-value]"), "valore del cursore").textContent = output.valueText;
    input.setAttribute("aria-valuetext", output.valueText);
  });
}

// La pagina del sito da cui si è arrivati, senza il prefisso della lingua: null se si arriva da fuori.
function sameSiteReferrer(referrer: string): { readonly href: string; readonly path: string } | null {
  if (referrer === "") return null;
  try {
    const url = new URL(referrer);
    if (url.origin !== window.location.origin) return null;
    const path = url.pathname.replace(/\.html$/, "").replace(/^\/en(?=\/|$)/, "") || "/";
    // Una sola barra in testa: «//altro.sito/x» come href sarebbe un indirizzo senza schema verso un altro sito.
    return { href: `/${url.pathname.replace(/^[/\\]+/, "")}${url.search}`, path };
  } catch {
    return null;
  }
}

const EXAMPLE_IDS = ["inflation", "irpef", "median", "collection"] as const satisfies readonly GlossaryExampleId[];

// data-example arriva dall'HTML scritto qui sopra: lo si restringe all'insieme chiuso invece
// di fidarsi, e un valore diverso vuol dire markup e codice che non parlano più di cosa.
function exampleKind(value: string | undefined): GlossaryExampleId {
  return must(
    EXAMPLE_IDS.find(item => item === value),
    `esempio del vocabolario "${String(value)}"`
  );
}

function loadingMessage(t: Translate, kind: GlossaryExampleId): string {
  switch (kind) {
    case "collection":
    case "inflation":
    case "median":
    case "irpef":
      return t`Sto caricando i dati…`;
    default:
      return assertNever(kind, "messaggio di caricamento dell’esempio");
  }
}

// ---------------------------------------------------------------------------
// Gli esempi
// ---------------------------------------------------------------------------

// Il cursore di un esempio: che cosa si sceglie, fra quali valori, e da dove si parte.
interface ExampleRange {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
}

// Quello che l'esempio scrive per un valore del cursore: la risposta (markup già messo in
// sicurezza) e il valore scelto, detto a parole per l'etichetta e per il lettore di schermo.
interface ExampleOutput {
  readonly html: string;
  readonly valueText: string;
}

export interface ExampleView {
  readonly range: ExampleRange;
  readonly output: (value: number) => ExampleOutput;
  readonly note: string;
}

async function loadExample(kind: GlossaryExampleId, options: VocabularyOptions): Promise<ExampleView | null> {
  const { t, locale } = options;
  switch (kind) {
    case "inflation":
      return inflationExample(t, locale, await options.fetchJson("/data/inflation.json", isInflationSnapshot));
    case "irpef":
      return irpefExample(t, locale);
    case "median":
      return medianExample(t, locale, await options.fetchJson("/data/wealth.json", isWealthSnapshot));
    case "collection":
      return collectionExample(t, locale, await options.fetchJson("/data/execution.json", isExecutionSnapshot));
    default:
      return assertNever(kind, "esempio del vocabolario");
  }
}

// Una riga di barra: nome, lunghezza in percento del fondo scala, cifra. La barra è un
// disegno: i numeri sono tutti anche nel testo, quindi il lettore di schermo la salta.
interface BarRow {
  readonly label: string;
  readonly share: number;
  readonly offset?: number;
  readonly value: string;
  readonly strong: boolean;
}

function barsMarkup(rows: readonly BarRow[], axisName: string, maximum: string): string {
  return `<div class="vocabulary-bars" aria-hidden="true">${rows
    .map(
      row =>
        `<div class="vocabulary-bar${row.strong ? " is-answer" : ""}"><span>${escapeHtml(row.label)}</span><span class="vocabulary-bar-track"><i style="margin-left:${String(row.offset ?? 0)}%;width:${Math.max(0, Math.min(100, row.share)).toFixed(2)}%"></i></span><b>${escapeHtml(row.value)}</b></div>`
    )
    .join(
      ""
    )}</div><div class="chart-scale"><p class="chart-axis-title">${escapeHtml(axisName)}</p><p class="bar-scale" aria-hidden="true"><span>0</span><span>${escapeHtml(maximum)}</span></p></div>`;
}

function answerMarkup(figure: string, caption: string): string {
  return `<p class="vocabulary-answer"><b>${escapeHtml(figure)}</b> <span>${escapeHtml(caption)}</span></p>`;
}

function sourceLink(url: string, label: string): string {
  // Lo spazio prima della freccia non va a capo: sul telefono la ↗ restava sola sulla riga sotto.
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(label)}\u00a0<span aria-hidden="true">↗</span></a>`;
}

// Inflazione: quanti euro di oggi servono per quello che in un anno passato costava 100\u00a0€.
// È il calcolo del pulsante «Rivalutato a oggi», con l'anno più recente dell'indice.
export function inflationExample(t: Translate, locale: string, snapshot: InflationSnapshot): ExampleView | null {
  const years = Object.keys(snapshot.index)
    .map(Number)
    .filter(year => Number.isInteger(year) && year < snapshot.latestYear)
    .sort((a, b) => a - b);
  const latestIndex = snapshot.index[String(snapshot.latestYear)];
  const first = years[0];
  const last = years.at(-1);
  if (latestIndex === undefined || first === undefined || last === undefined) return null;
  const valueIn = (year: number): number | null => {
    const at = snapshot.index[String(year)];
    return at === undefined || at <= 0 ? null : (100 * latestIndex) / at;
  };
  const scale = Math.max(100, ...years.map(year => valueIn(year) ?? 0));
  const euro1 = euroFormatter(locale, 1);
  const euro0 = euroFormatter(locale, 0);
  const latest = snapshot.latestYear;
  return {
    range: { label: t`Anno di partenza:`, min: first, max: last, step: 1, value: Math.max(first, Math.min(last, latest - 10)) },
    output: year => {
      const value = valueIn(year);
      if (value === null) return { html: `<p>${escapeHtml(t`L’indice ISTAT non copre il ${year}.`)}</p>`, valueText: String(year) };
      const change = value - 100;
      const direction =
        change >= 0
          ? t`Rispetto al ${year}, il paniere medio del ${latest} costa ${percentWithArticle(change, locale, 1)} in più.`
          : t`Rispetto al ${year}, il paniere medio del ${latest} costa ${percentWithArticle(-change, locale, 1)} in meno.`;
      return {
        html:
          answerMarkup(`≈ ${euro1.format(value)}`, t`servono nel ${latest} per comprare quello che nel ${year} costava ${euro0.format(100)}.`) +
          barsMarkup(
            [
              { label: String(year), share: (100 / scale) * 100, value: euro0.format(100), strong: false },
              { label: String(latest), share: (value / scale) * 100, value: euro1.format(value), strong: true }
            ],
            t`Costo del paniere (€)`,
            euro1.format(scale)
          ) +
          `<p class="vocabulary-example-text">${escapeHtml(direction)}</p>`,
        valueText: String(year)
      };
    },
    note: `${escapeHtml(t`Calcolo del portale sull’indice ISTAT dei prezzi al consumo (NIC), con base ${latest}, l’ultimo anno dell’indice: è il paniere medio del paese, non la spesa della tua famiglia. È la stessa formula del pulsante «Rivalutato a oggi», che porta le cifre agli euro dell’ultimo anno del rendiconto.`)} ${sourceLink(snapshot.source.url, t`Fonte: ISTAT`)}`
  };
}

// IRPEF: il reddito diviso fra gli scaglioni, con l'aliquota marginale accanto a quella media.
// Il cursore si ferma a 100.000 €: sopra i 200.000 la legge toglie il beneficio del 33% e gli
// scaglioni da soli darebbero un numero sbagliato.
const IRPEF_EXAMPLE_MAX = 100_000;

export function irpefExample(t: Translate, locale: string): ExampleView {
  const euro0 = euroFormatter(locale, 0);
  return {
    range: { label: t`Reddito imponibile:`, min: 0, max: IRPEF_EXAMPLE_MAX, step: 1000, value: 30_000 },
    output: income => {
      const slices = irpefSlices(income);
      const tax = slices.reduce((sum, slice) => sum + slice.tax, 0);
      const reached = slices.filter(slice => slice.taxable > 0);
      const marginal = reached.at(-1)?.rate ?? must(slices[0], "primo scaglione").rate;
      const average = income > 0 ? (tax / income) * 100 : 0;
      const parts = waterfallRows(
        income,
        slices.map(slice => slice.taxable)
      );
      const chart = barsMarkup(
        [
          { label: t`Reddito imponibile totale`, share: income > 0 ? 100 : 0, value: euro0.format(income), strong: false },
          ...slices.map((slice, index) => ({
            label: t`Parte tassata al ${percent(slice.rate * 100, locale, 0)}`,
            share: parts[index + 1]?.width ?? 0,
            offset: parts[index + 1]?.offset ?? 0,
            value: euro0.format(slice.taxable),
            strong: true
          }))
        ],
        t`Reddito imponibile (€)`,
        euro0.format(income)
      );
      // Le soglie stanno una volta sola, sotto la barra: le righe dicono solo l'aliquota e l'imposta,
      // e la base («su 2000 €») solo per lo scaglione dell'ultimo euro, l'unica fetta non piena.
      // Ogni cifra compare al più due volte nell'esempio (SITO-74).
      const lastReached = reached.at(-1);
      const lineValue = (slice: (typeof slices)[number]): string =>
        slice.taxable <= 0
          ? t`non raggiunto`
          : slice === lastReached
            ? t`${euro0.format(slice.tax)} su ${euro0.format(slice.taxable)}`
            : euro0.format(slice.tax);
      const lines = slices
        .map(
          slice =>
            `<li${slice.taxable > 0 ? "" : ' class="is-empty"'}><span>${escapeHtml(t`aliquota ${percent(slice.rate * 100, locale, 0)}`)}</span><b>${escapeHtml(lineValue(slice))}</b></li>`
        )
        .join("");
      return {
        html:
          answerMarkup(euro0.format(tax), t`di IRPEF lorda stimata su ${euro0.format(income)} di reddito imponibile.`) +
          chart +
          `<ul class="vocabulary-irpef-lines">${lines}</ul>` +
          `<p class="vocabulary-example-text">${escapeHtml(
            income > 0
              ? t`Aliquota marginale ${percent(marginal * 100, locale, 0)}: è quella sull’ultimo euro guadagnato. Aliquota media ${percent(average, locale, 1)}: è l’imposta divisa per tutto il reddito.`
              : t`Senza reddito imponibile non c’è IRPEF da pagare.`
          )}</p>` +
          `<p class="vocabulary-example-text">${escapeHtml(t`Passare allo scaglione successivo non fa pagare di più su tutto il reddito: l’aliquota più alta vale solo per la parte sopra la soglia.`)}</p>`,
        valueText: euro0.format(income)
      };
    },
    note: `${escapeHtml(t`Stima del portale con gli scaglioni in vigore dal ${IRPEF_BRACKETS_SINCE}, senza detrazioni, addizionali o bonus: è l’IRPEF lorda, non l’imposta che paghi davvero. «Le mie tasse» mostra un’altra cosa, l’IRPEF netta che risulta dalle dichiarazioni, per classi di reddito che non sono gli scaglioni.`)} ${sourceLink("https://www.agenziaentrate.gov.it/portale/imposta-sul-reddito-delle-persone-fisiche-irpef-/aliquote-e-calcolo-dell-irpef", t`Fonte degli scaglioni: Agenzia delle Entrate`)}`
  };
}

// La soglia più alta sotto la media e la più bassa sopra: la quota di famiglie che possiede
// meno della media sta fra le due. Un intervallo, non un'interpolazione.
function meanBracket(thresholds: WealthThresholdsRow, mean: number): { readonly below: number | null; readonly above: number | null } {
  const points = [
    [20, thresholds.p20],
    [40, thresholds.p40],
    [50, thresholds.p50],
    [60, thresholds.p60],
    [70, thresholds.p70],
    [80, thresholds.p80],
    [90, thresholds.p90]
  ] as const;
  const below = points.filter(([, value]) => value <= mean).at(-1);
  const above = points.find(([, value]) => value > mean);
  return { below: below ? below[0] : null, above: above ? above[0] : null };
}

// Media e mediana: la stessa ricchezza letta nei due modi, anno per anno.
export function medianExample(t: Translate, locale: string, snapshot: WealthSnapshot): ExampleView | null {
  const rows = snapshot.series.flatMap(row =>
    row.meanWealth !== null && row.medianWealth !== null ? [{ year: row.year, mean: row.meanWealth, median: row.medianWealth }] : []
  );
  const first = rows[0];
  const last = rows.at(-1);
  if (!first || !last) return null;
  const euro0 = euroFormatter(locale, 0);
  const decimal = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const scale = Math.max(...rows.map(row => Math.max(row.mean, row.median)));
  return {
    range: { label: t`Periodo:`, min: first.year, max: last.year, step: 1, value: last.year },
    output: year => {
      const row = rows.find(item => item.year === year);
      // L'ultimo anno può fermarsi a un trimestre (il primo 2026): lo stesso periodo che /ricchezza
      // scrive nella sua risposta, con le stesse parole.
      const period = wealthPeriodLabel(t, snapshot.coverage, year);
      if (!row) return { html: `<p>${escapeHtml(t`La Banca d’Italia non pubblica media e mediana per il ${period}.`)}</p>`, valueText: period };
      const thresholds = snapshot.thresholds.find(item => item.year === year);
      const bracket = thresholds ? meanBracket(thresholds, row.mean) : null;
      const share =
        bracket === null
          ? ""
          : bracket.below !== null && bracket.above !== null
            ? t`Fra ${percentWithArticle(bracket.below, locale, 0)} e ${percentWithArticle(bracket.above, locale, 0)} delle famiglie possiede meno della media.`
            : bracket.below !== null
              ? t`Oltre ${percentWithArticle(bracket.below, locale, 0)} delle famiglie possiede meno della media.`
              : bracket.above !== null
                ? t`Al massimo ${percentWithArticle(bracket.above, locale, 0)} delle famiglie possiede meno della media.`
                : "";
      return {
        html:
          answerMarkup(euro0.format(row.median), t`è la mediana del ${period}: il patrimonio netto della famiglia a metà classifica.`) +
          barsMarkup(
            [
              { label: t`Mediana`, share: (row.median / scale) * 100, value: euro0.format(row.median), strong: true },
              { label: t`Media`, share: (row.mean / scale) * 100, value: euro0.format(row.mean), strong: false }
            ],
            t`Patrimonio netto per famiglia (€)`,
            euro0.format(scale)
          ) +
          `<p class="vocabulary-example-text">${escapeHtml(t`La media è ${euro0.format(row.mean)}, ${decimal.format(row.mean / row.median)} volte la mediana: i patrimoni più grandi la tirano su.`)}${share ? ` ${escapeHtml(share)}` : ""}</p>`,
        valueText: period
      };
    },
    note: `${escapeHtml(t`Media e mediana del patrimonio netto per famiglia sono della Banca d’Italia (Conti distributivi sulla ricchezza, statistiche sperimentali), l’ultimo trimestre pubblicato di ogni anno. Il rapporto fra le due e il confronto con le soglie dei decili sono calcoli del portale.`)} ${sourceLink(snapshot.source.url, t`Fonte: Banca d’Italia`)}`
  };
}

// Accertato, riscosso, versato: dove si fermano 100\u00a0€ di entrate accertate. Le somme sono
// quelle di /previsto-e-speso (entrate finali, senza i nuovi prestiti): lo stesso snapshot
// (execution.json) e la stessa funzione, revenueCollectionTotals. Il cursore parte dall'anno che
// /previsto-e-speso mostra, l'ultimo delle spese, se le entrate lo hanno.
export function collectionExample(t: Translate, locale: string, snapshot: ExecutionSnapshot): ExampleView | null {
  const rows = [...snapshot.revenueCollection].sort((a, b) => a.year - b.year);
  const first = rows[0];
  const last = rows.at(-1);
  if (!first || !last) return null;
  const shown = snapshot.budgetExecution.at(-1)?.year;
  const start = rows.find(row => row.year === shown)?.year ?? last.year;
  const decimal = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const billions = (value: number): string => t`${decimal.format(value / 1_000_000_000)}\u00a0mld\u00a0€`;
  const per100 = (value: number): string => euroFormatter(locale, 1).format(value);
  const hundred = euroFormatter(locale, 0).format(100);
  return {
    range: { label: t`Anno:`, min: first.year, max: last.year, step: 1, value: start },
    output: year => {
      const row = rows.find(item => item.year === year);
      const totals = row ? revenueCollectionTotals(row) : null;
      if (!totals || totals.assessed <= 0)
        return { html: `<p>${escapeHtml(t`Il rendiconto non riporta entrate accertate per il ${year}.`)}</p>`, valueText: String(year) };
      const collected = (totals.collected / totals.assessed) * 100;
      const paid = (totals.paidToTreasury / totals.assessed) * 100;
      const scale = Math.max(100, collected, paid);
      return {
        html:
          answerMarkup(per100(paid), t`versati in Tesoreria nel ${year} ogni ${hundred} di entrate accertate.`) +
          barsMarkup(
            [
              // Una cifra per barra (D38): gli euro su 100; i miliardi li dice la riga sotto.
              { label: t`Accertato`, share: (100 / scale) * 100, value: hundred, strong: false },
              { label: t`Riscosso`, share: (collected / scale) * 100, value: per100(collected), strong: false },
              { label: t`Versato`, share: (paid / scale) * 100, value: per100(paid), strong: true }
            ],
            t`Euro per 100\u00a0€ accertati`,
            per100(scale)
          ) +
          `<p class="vocabulary-example-text">${escapeHtml(t`In miliardi: ${billions(totals.assessed)} accertati, ${billions(totals.collected)} riscossi, ${billions(totals.paidToTreasury)} versati.`)}</p>`,
        valueText: String(year)
      };
    },
    note: `${escapeHtml(t`Entrate finali del rendiconto dello Stato (BDAP, Ragioneria Generale dello Stato), senza i nuovi prestiti, come nel resto del sito. La divisione per 100\u00a0€ è un calcolo del portale. Quello che non è stato riscosso non coincide con l’evasione: contano i tempi e le regole di contabilità.`)} <a href="${localHref("/previsto-e-speso")}">${escapeHtml(t`Il percorso voce per voce è in «Previsto e speso»`)} →</a>`
  };
}
