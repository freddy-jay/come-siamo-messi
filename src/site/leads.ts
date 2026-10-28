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
import { asShownCompact, executionAnswerFigures, revenueCollectionTotals, spendingExecutionTotals } from "./budget-totals.ts";
import { nationalBounds, type CountBounds } from "./income-model.ts";
import { estimateIrpef } from "./irpef.ts";
import { MINUS, numberFormat, tidyLabel, type NumberFormat } from "./text.ts";
import type {
  CatalogIndexSnapshot,
  ComeVaSnapshot,
  DebtHoldersRow,
  DebtSnapshot,
  EuropeObservation,
  ExecutionSnapshot,
  IncomeBand,
  IncomeSnapshot,
  PensionsSnapshot,
  StateAccountSnapshot,
  Translate,
  WealthCoverage,
  WealthSeriesRow,
  WealthSnapshot
} from "./types.ts";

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

// La lingua della pagina, passata invece di letta da <html lang>: questa foglia la carica anche Node.
export type LeadLanguage = "it" | "en";

// L'articolo davanti a una percentuale segue la pronuncia, non la cifra: "l'11,1%", "il 3%", "lo
// 0,9%"; con la virgola conta la parte intera. In inglese non c'è: la traduzione lascia cadere il
// segnaposto. La lingua arriva come parametro; app/format.ts (numberArticle) passa quella della pagina.
export function percentArticle(lang: string, value: number | null | undefined): string {
  if (lang !== "it" || typeof value !== "number" || !Number.isFinite(value)) return "";
  const whole = Math.floor(Math.abs(value));
  if (whole === 0) return "lo ";
  const vowelSound =
    whole === 1 ||
    whole === 8 ||
    whole === 11 ||
    (whole >= 80 && whole <= 89) ||
    (whole >= 800 && whole <= 899) ||
    (whole >= 8000 && whole <= 8999) ||
    (whole >= 11000 && whole <= 11999);
  return vowelSound ? "l’" : "il ";
}

// /debito-pubblico: l'ultimo anno con lo stock sia in euro sia in quota del PIL, come Eurostat lo
// pubblica. Come su /pensioni non segue «Rivalutato a oggi», che vale per le schede. null se
// nessun anno ha le due misure.
export function debtLead(t: Translate, formatters: MoneyFormatters, lang: LeadLanguage, data: DebtSnapshot): string | null {
  const row = [...data.stock].reverse().find(item => Number.isFinite(item.euro) && Number.isFinite(item.gdpShare));
  if (row === undefined) return null;
  return t`A fine ${row.year} il debito pubblico italiano vale ${compactMoney(t, formatters, row.euro)}, ${percentArticle(lang, row.gdpShare)}${formatters.decimal.format(row.gdpShare)}% del PIL.`;
}

// Il trimestre di un anno della serie della ricchezza quando non è il quarto: per ogni anno la fonte
// dà l'ultimo trimestre pubblicato, e l'anno più recente può fermarsi prima. "Nel 2026" per un
// trimestre solo direbbe un anno intero. Null per gli anni completi: il quarto trimestre chiude
// l'anno, e lì la frase dice «a fine anno».
export function wealthPartialQuarter(t: Translate, coverage: WealthCoverage, year: number): string | null {
  if (year !== coverage.latestYear || coverage.latestQuarter === null) return null;
  const words: Readonly<Record<number, string>> = { 1: t`primo`, 2: t`secondo`, 3: t`terzo` };
  return words[coverage.latestQuarter] ?? null;
}

// /ricchezza: la famiglia di mezzo (il patrimonio mediano) nell'ultimo periodo pubblicato dalla
// Banca d'Italia, come pubblicato. null se l'ultimo anno non ha la mediana: allora la pagina dice
// che manca (app/wealth.ts), e lo script si ferma invece di scrivere un numero vecchio.
export function wealthLead(t: Translate, formatters: MoneyFormatters, data: WealthSnapshot): string | null {
  const latest = data.series.at(-1);
  const medianWealth = latest?.medianWealth ?? null;
  if (latest === undefined || medianWealth === null) return null;
  const quarter = wealthPartialQuarter(t, data.coverage, latest.year);
  const median = compactMoney(t, formatters, medianWealth);
  return quarter === null
    ? t`A fine ${latest.year} la famiglia italiana di mezzo possiede ${median} fra casa, conti e titoli, tolti i debiti.`
    : t`Nel ${quarter} trimestre ${latest.year} la famiglia italiana di mezzo possiede ${median} fra casa, conti e titoli, tolti i debiti.`;
}

// /previsto-e-speso: quanto il bilancio autorizzava e quanto è uscito nell'anno, sulle spese finali
// dell'ultimo anno, al decimo di miliardo; la differenza sulle cifre stampate (97,7, non 97,6).
// Le spese autorizzate non si chiamano mai spese fatte: la previsione definitiva è un tetto.
export function executionLead(t: Translate, formatters: MoneyFormatters, data: ExecutionSnapshot): string | null {
  const row = data.budgetExecution.at(-1);
  if (row === undefined) return null;
  const figures = executionAnswerFigures(spendingExecutionTotals(row));
  const authorised = compactMoney(t, formatters, figures.authorised);
  const paid = compactMoney(t, formatters, figures.paid);
  return figures.unspent > 0
    ? t`Nel ${row.year} lo Stato aveva autorizzato ${authorised} di spese e nell’anno ne ha pagati ${paid}: ${compactMoney(t, formatters, figures.unspent)} sono rimasti sulla carta.`
    : t`Nel ${row.year} lo Stato aveva autorizzato ${authorised} di spese e nell’anno ne ha pagati ${paid}.`;
}

// /le-mie-tasse: la stima a scaglioni del portale, senza detrazioni, addizionali né bonus. Gli
// scaglioni stanno in irpef.ts, gli stessi dello scontrino e del vocabolario.

// Il reddito di partenza del modulo di /le-mie-tasse: quello che la pagina mostra prima che il
// lettore scriva il suo, e con cui la frase in cima sta già nell'HTML.
export const DEFAULT_TAX_INCOME = 30_000;

export function euroFormat(locale: string): NumberFormat {
  return numberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
}

// La frase con l'IRPEF stimata per un reddito: la scrive nell'HTML scripts/build-leads.ts per il
// reddito di partenza, e lo scontrino la riscrive uguale (o con il reddito scritto dal lettore).
export function taxesLead(t: Translate, locale: string, income: number = DEFAULT_TAX_INCOME): string {
  const euro = euroFormat(locale);
  return t`Con un reddito di ${euro.format(income)} paghi circa ${euro.format(Math.round(estimateIrpef(income)))} di IRPEF (stima del portale).`;
}

// /le-mie-tasse: la testa dello scontrino (che cosa è, la cifra, come leggerla). build-leads la
// scrive nell'HTML per il reddito di partenza, e lo scontrino la riscrive uguale: alla prima resa la
// cifra c'è già, invece di «Stiamo caricando…». manualAmount è l'IRPEF scritta dal lettore.
export function taxReceiptFigure(
  t: Translate,
  locale: string,
  year: number,
  income: number = DEFAULT_TAX_INCOME,
  manualAmount: number | null = null
): CardFigure {
  return {
    label: manualAmount === null ? t`La tua IRPEF stimata, sul rendiconto ${year}` : t`L’IRPEF scritta da te, sul rendiconto ${year}`,
    value: euroFormat(locale).format(Math.round(manualAmount ?? estimateIrpef(income))),
    note: t`Divisa come la spesa dello Stato: calcolo del portale. Scegli una voce per vedere che cosa contiene.`
  };
}

// /catalogo: quanta parte delle pubblicazioni parla dei conti dello Stato, cioè dei due temi che
// sync-catalog.ts dà alle spese e al bilancio dello Stato. Calcolo del portale sui conteggi.
export const STATE_THEMES: readonly string[] = ["Gestione delle spese dello Stato", "Bilancio finanziario dello Stato"];

export function catalogLead(t: Translate, lang: string, index: CatalogIndexSnapshot): string | null {
  const { themes, totalDatasets } = index.stats;
  const stateCount = themes.filter(theme => STATE_THEMES.includes(theme.name)).reduce((sum, theme) => sum + theme.count, 0);
  if (stateCount <= 0 || totalDatasets <= 0) return null;
  const share = Math.round((stateCount / totalDatasets) * 100);
  const article = percentArticle(lang, share);
  return share > 50
    ? t`Soprattutto i conti dello Stato: ${article}${share}% delle pubblicazioni riguarda le sue spese e il suo bilancio.`
    : t`I conti dello Stato prima di tutto: ${article}${share}% delle pubblicazioni riguarda le sue spese e il suo bilancio.`;
}

// I tre conteggi sotto il titolo di /catalogo: pubblicazioni, famiglie, temi.
export function catalogCounts(
  formatters: MoneyFormatters,
  index: CatalogIndexSnapshot
): { readonly datasets: string; readonly families: string; readonly themes: string } {
  return {
    datasets: formatters.integer.format(index.stats.totalDatasets),
    families: formatters.integer.format(index.stats.totalFamilies),
    themes: formatters.integer.format(index.stats.themes.length)
  };
}

// /redditi: quante persone hanno dichiarato un reddito, in grassetto (incomeLead), e due fatti
// della distribuzione nazionale (incomeLeadDetail): sotto i 20.000 euro e sopra i 50.000.
export function incomeLead(t: Translate, locale: string, data: IncomeSnapshot): string {
  const millions = numberFormat(locale, { maximumFractionDigits: 1 }).format(data.total / 1_000_000);
  return t`Nel ${data.taxYear} hanno dichiarato un reddito ${millions}\u00a0milioni di persone.`;
}

export function incomeLeadDetail(t: Translate, data: IncomeSnapshot): string {
  const indices = (test: (band: IncomeBand) => boolean): number[] => data.bands.flatMap((band, i) => (test(band) ? [i] : []));
  // Nella frase d'apertura bastano i numeri interi: se l'intervallo (celle non pubblicate) cade
  // dentro lo stesso intero si mostra un solo numero, altrimenti "tra X% e Y%".
  const rough = ([low, high]: CountBounds): string => {
    const a = Math.floor((low / data.total) * 100);
    const b = Math.ceil((high / data.total) * 100);
    return a === b || Math.round((low / data.total) * 100) === Math.round((high / data.total) * 100)
      ? `${Math.round((low / data.total) * 100)}%`
      : t`tra ${a}% e ${b}%`;
  };
  const under = rough(
    nationalBounds(
      data,
      indices(band => band.upper !== null && band.upper <= 20000)
    )
  );
  const over = rough(
    nationalBounds(
      data,
      indices(band => band.lower !== null && band.lower >= 50000)
    )
  );
  return t`Sotto i 20.000 euro l’anno: ${under} di loro. Sopra i 50.000: ${over}.`;
}

// Un importo in miliardi con una cifra decimale: "3.095,9 mld €". È il corpo di formatBillions
// (app/format.ts), come compactMoney lo è di formatCompactMoney.
export function billions(t: Translate, formatters: MoneyFormatters, value: number, signed = false): string {
  const amount = value / 1_000_000_000;
  const sign = signed && amount > 0 ? "+" : "";
  return t`${sign}${formatters.decimal.format(amount)}\u00a0mld\u00a0€`;
}

// Un numero di persone arrotondato ("23,4 milioni", "804 mila"): il corpo di formatPersonRound.
export function personRound(t: Translate, formatters: MoneyFormatters, value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return t`n.d.`;
  if (Math.abs(value) >= 1_000_000) return t`${formatters.decimal.format(value / 1_000_000)}\u00a0milioni`;
  if (Math.abs(value) >= 10_000) return t`${formatters.integer.format(Math.round(value / 1000))}\u00a0mila`;
  return formatters.integer.format(Math.round(value));
}

// --- il carosello della home ---------------------------------------------------------------------
// La cifra e la frase di ogni scheda del carosello. Stanno nell'HTML della home dalla prima
// pittura (scripts/build-leads.ts, D33): disegnate dal JavaScript dopo i cinque JSON, sul telefono
// arrivavano secondi dopo il titolo e spingevano giù il conto dello Stato.
export interface CardAnswer {
  readonly value: string;
  readonly sentence: string;
}

export function debtCardAnswer(t: Translate, formatters: MoneyFormatters, lang: string, data: DebtSnapshot): CardAnswer | null {
  const last = data.stock.at(-1);
  if (!last) return null;
  // L'articolo segue il numero («l’80%», «il 135%»): era scritto «il» per tutti.
  const share = Math.round(last.gdpShare);
  return {
    value: billions(t, formatters, last.euro),
    sentence: t`a fine ${last.year}: ${percentArticle(lang, share)}${share}% di quello che l’Italia produce in un anno.`
  };
}

export function pensionsCardAnswer(t: Translate, formatters: MoneyFormatters, data: PensionsSnapshot): CardAnswer | null {
  const last = data.expenditure.at(-1);
  if (!last) return null;
  return { value: billions(t, formatters, last.total), sentence: t`di pensioni nel ${last.year}: vecchiaia, superstiti e invalidità messe insieme.` };
}

// Eurostat scrive i trimestri come "2026-Q1": nella frase diventa "T1 2026", la forma di /lavoro.
export function quarterName(t: Translate, quarter: string): string {
  const [year, part] = quarter.split("-Q");
  return year !== undefined && part !== undefined ? t`T${part} ${year}` : quarter;
}

export function labourCardAnswer(t: Translate, formatters: MoneyFormatters, data: ComeVaSnapshot): CardAnswer | null {
  const employed = data.labour.employed.at(-1);
  const quarter = data.labour.quarters.at(-1);
  if (employed === undefined || quarter === undefined) return null;
  // Eurostat pubblica le forze di lavoro in migliaia: senza il fattore mille la scheda direbbe
  // "23 mila occupati" invece di ventitré milioni.
  return {
    value: personRound(t, formatters, employed * 1000),
    sentence: t`di persone al lavoro nel ${quarterName(t, quarter)}, fra dipendenti e autonomi.`
  };
}

// Gli euro di una famiglia, non di un paese: "178.112 €".
export function euroAmount(t: Translate, formatters: MoneyFormatters, value: number): string {
  return t`${formatters.integer.format(Math.round(value))}\u00a0€`;
}

export function wealthCardAnswer(t: Translate, formatters: MoneyFormatters, data: WealthSnapshot): CardAnswer | null {
  const median = data.thresholds.at(-1)?.p50;
  if (median === undefined || !Number.isFinite(median)) return null;
  return {
    value: euroAmount(t, formatters, median),
    sentence: t`è la ricchezza netta della famiglia a metà classifica: metà delle famiglie ne ha meno.`
  };
}

// Quanti contribuenti stanno in una classe, sommando le cinque fasce d’età. Una cella che il MEF
// non pubblica vale zero in questa somma, che serve solo a ordinare le classi fra loro.
export function bandCounts(data: IncomeSnapshot): readonly number[] {
  return data.bands.map((_, index) => data.groups.reduce((sum, group) => sum + (group.counts[index] ?? 0), 0));
}

// La classe in cui cade il contribuente a metà classifica: si dice la classe, non una cifra
// inventata dentro la classe (lo stesso confine di /redditi).
function medianBandIndex(counts: readonly number[]): number | null {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total <= 0) return null;
  let running = 0;
  for (const [index, count] of counts.entries()) {
    running += count;
    if (running >= total / 2) return index;
  }
  return null;
}

// Il nome della classe come cifra della scheda: "da 20.000 a 26.000 €". Le classi aperte si
// leggono come le scrive il MEF.
function bandFigure(t: Translate, formatters: MoneyFormatters, band: IncomeBand): string {
  const { lower, upper } = band;
  if (lower !== null && upper !== null) return t`da ${formatters.integer.format(lower)} a ${formatters.integer.format(upper)}\u00a0€`;
  if (lower !== null) return t`oltre ${formatters.integer.format(lower)}\u00a0€`;
  if (upper !== null) return t`meno di ${formatters.integer.format(upper)}\u00a0€`;
  return tidyLabel(band.label);
}

// /redditi: la risposta della scheda della tabella (D38), la classe MEF del contribuente a metà
// classifica con il suo nome ufficiale, la stessa del carosello della home.
export function incomeCardFigure(t: Translate, formatters: MoneyFormatters, data: IncomeSnapshot): CardFigure | null {
  const answer = incomeCardAnswer(t, formatters, data);
  return answer === null ? null : { label: t`${data.taxYear}, la classe del contribuente a metà classifica`, value: answer.value, note: "" };
}

export function incomeCardAnswer(t: Translate, formatters: MoneyFormatters, data: IncomeSnapshot): CardAnswer | null {
  const median = medianBandIndex(bandCounts(data));
  const band = median === null ? undefined : data.bands[median];
  if (!band) return null;
  return {
    value: bandFigure(t, formatters, band),
    sentence: t`è la classe del contribuente a metà classifica nell’anno d’imposta ${data.taxYear}: metà dei ${personRound(t, formatters, data.total)} che dichiarano sta sotto.`
  };
}

// /viaggio-di-un-euro: il titolo dice chi paga («La tua azienda spende 100 euro per te») e chiede
// quanti diventano spesa nel carrello; la frase risponde con il numero e poi passa dalla cifra che
// il lettore conosce, il netto: «45 su 100 finiscono nel carrello. Sul tuo conto ne arrivano 53; 8 sono
// IVA e accise in quello che compri.» Il 45 non sono soldi ricevuti (quelli sono il netto): è quanto vale la spesa, tolte le
// tasse che stanno nel prezzo. Per lo stipendio medio e la spesa media, nell'ultimo anno
// pubblicato, come la prima scheda. Due elementi: la risposta in neretto (data-lead="euro-journey")
// e il resto (data-lead="euro-journey-detail"). I numeri li calcola euroJourneyLeadInput
// (euro-journey-model.ts): leads.ts sta nel percorso critico di ogni pagina e non si porta dietro
// il modello del viaggio.
export interface EuroJourneyLeadInput {
  // Su 100 euro spesi dall'azienda: la spesa nel carrello, il netto sul conto, IVA e accise.
  readonly goods: number;
  readonly net: number;
  readonly consumption: number;
}

export interface EuroJourneyLead {
  readonly answer: string;
  readonly detail: string;
}

export function euroJourneyLead(t: Translate, { goods, net, consumption }: EuroJourneyLeadInput): EuroJourneyLead {
  return {
    // Una frase che si regge da sola, letta anche fuori dalla pagina: «45.» da solo era una cifra senza
    // soggetto (WWDC22, «Design app experiences with charts»: «If read in isolation, it should be
    // informative»).
    answer: t`${goods} su 100 finiscono nel carrello.`,
    detail: t`Sul tuo conto ne arrivano ${net}; ${consumption} sono IVA e accise in quello che compri.`
  };
}

// --- la risposta della prima scheda --------------------------------------------------------------
// La cifra grande in cima alla prima scheda di una pagina (etichetta, cifra, nota), scritta
// nell'HTML da scripts/build-leads.ts per la scelta di partenza (l'ultimo anno, come pubblicato) e
// riscritta uguale dalla scheda quando i dati arrivano: sul telefono lento arrivava un secondo dopo
// la frase d'apertura, con il JSON. La scheda chiama la stessa funzione con l'anno e il modo scelti
// dal lettore, quindi il testo dell'HTML e quello del browser escono dallo stesso posto.
export interface CardFigure {
  readonly label: string;
  readonly value: string;
  readonly note: string;
}

// La nota degli importi senza rivalutazione: la usa euroValueModeNote (app/inflation.ts) quando
// l'interruttore è spento, cioè sempre alla prima resa.
export function publishedEuroNote(t: Translate): string {
  return t`euro come pubblicati dalla fonte, senza rivalutazione`;
}

// /pensioni: la spesa ESSPROS dell'anno scelto. Nella scheda leggera (D38) l'etichetta dice anno e
// misura insieme, e la nota resta solo quando serve: con «Rivalutato a oggi», per dire in quali euro.
export function pensionsSpendFigure(t: Translate, formatters: MoneyFormatters, year: number, value: number, valueNote: string): CardFigure {
  return {
    label: t`${year}, spesa pensionistica totale`,
    value: compactMoney(t, formatters, value),
    note: valueNote
  };
}

// La prima scheda di /pensioni, /debito-pubblico, /ricchezza e /disuguaglianza non ripete la cifra della
// frase d'apertura: dice di quanto è cambiata dal primo anno del grafico all'anno scelto, cioè il
// passo dopo della storia che la linea racconta (WWDC26, «Principles of great design»: «every element
// earns its place»; WWDC22, «Design app experiences with charts»: titoli che interpretano, «up 12%»).
// Calcolo del portale, e la nota lo dice; l'anno scelto resta sul grafico e fra le cifre dei dettagli.
export function pensionsChangeFigure(t: Translate, formatters: MoneyFormatters, firstYear: number, year: number, delta: number, valueNote: string): CardFigure {
  return {
    label: t`Dal ${firstYear} al ${year}, spesa pensionistica`,
    value: compactMoney(t, formatters, delta, true),
    note: valueNote ? t`calcolo del portale, ${valueNote}` : t`calcolo del portale`
  };
}

export function pensionsCardFigure(t: Translate, formatters: MoneyFormatters, data: PensionsSnapshot): CardFigure | null {
  const rows = data.expenditure.filter(row => published(row.total) !== null);
  const first = rows[0];
  const latest = rows.at(-1);
  if (first === undefined || latest === undefined) return null;
  return first.year === latest.year
    ? pensionsSpendFigure(t, formatters, latest.year, latest.total, "")
    : pensionsChangeFigure(t, formatters, first.year, latest.year, latest.total - first.total, "");
}

// Il rapporto fra occupati e pensionati: due decimali, perché da un anno all'altro cambia di qualche
// centesimo (1,43 e 1,39 con un decimale si leggerebbero uguali).
export function workersRatioFormat(locale: string): NumberFormat {
  return numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// /pensioni, «Quante persone lavorano per ogni pensionato?»: il rapporto dell'anno scelto, calcolo del
// portale. null quando una delle due serie quell'anno manca: la cifra è «n.d.» e la nota dice quale.
export function pensionsWorkersFigure(t: Translate, ratio: NumberFormat, year: number, value: number | null, missingNote: string): CardFigure {
  return {
    label: t`${year}, occupati per pensionato`,
    value: value === null ? t`n.d.` : ratio.format(value),
    note: value === null ? missingNote : ""
  };
}

// Contributi e fiscalità generale fra il 40 e il 60% delle entrate tutti e due: «metà e metà» dice
// la cosa senza chiedere di leggere due decimali. Fuori da quella fascia la risposta dà le due quote.
const HALF_LOW = 40;
const HALF_HIGH = 60;

// /pensioni, «Da dove arrivano i soldi?»: la risposta in parole, con le quote dello snapshot. Le quote
// sono un calcolo del portale e non cambiano con la rivalutazione (un rapporto fra euro dello stesso anno).
export function pensionsFundingFigure(
  t: Translate,
  formatters: MoneyFormatters,
  year: number,
  contributions: number,
  generalGovernment: number,
  total: number
): CardFigure {
  const contributionsShare = (contributions / total) * 100;
  const generalShare = (generalGovernment / total) * 100;
  const halves = [contributionsShare, generalShare].every(share => share >= HALF_LOW && share <= HALF_HIGH);
  return {
    label: t`${year}, entrate della protezione sociale`,
    value: halves
      ? t`Metà dai contributi, metà dalle tasse di tutti`
      : t`${formatters.decimal.format(contributionsShare)}% dai contributi, ${formatters.decimal.format(generalShare)}% dalle tasse di tutti`,
    note: ""
  };
}

export function pensionsFundingCardFigure(t: Translate, formatters: MoneyFormatters, data: PensionsSnapshot): CardFigure | null {
  const latest = data.receipts.filter(row => published(row.total) !== null && row.total > 0).at(-1);
  return latest === undefined ? null : pensionsFundingFigure(t, formatters, latest.year, latest.contributions, latest.generalGovernment, latest.total);
}

// /debito-pubblico: la nota di un valore che Eurostat segna come provvisorio («p»).
export function debtProvisionalNote(t: Translate, flags: Readonly<Record<string, string>> | undefined, keys: readonly string[]): string {
  return keys.some(key => flags?.[key] === "p") ? t` · dato provvisorio, Eurostat può ancora rivederlo` : "";
}

// La quota del debito sul PIL dell'anno scelto: la risposta della prima scheda. Nella scheda leggera
// (D38) l'etichetta dice anno e misura insieme; la nota resta solo per un dato provvisorio.
export function debtShareFigure(t: Translate, formatters: MoneyFormatters, year: number, share: number, provisional: string): CardFigure {
  return { label: t`${year}, debito in % del PIL`, value: `${formatters.decimal.format(share)}%`, note: provisional.replace(/^ · /, "") };
}

// La quota sul PIL cambiata dal primo anno del grafico (vedi pensionsChangeFigure): punti percentuali,
// perché una quota fra due anni si confronta in punti, non in percentuale di se stessa.
export function debtChangeFigure(t: Translate, formatters: MoneyFormatters, firstYear: number, year: number, delta: number): CardFigure {
  const sign = delta > 0 ? "+" : delta < 0 ? MINUS : "";
  return {
    label: t`Dal ${firstYear} al ${year}, debito in % del PIL`,
    value: t`${sign}${formatters.decimal.format(Math.abs(delta))}\u00a0punti`,
    note: t`variazione della quota sul PIL, calcolo del portale`
  };
}

export function debtCardFigure(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): CardFigure | null {
  const rows = data.stock.filter(item => Number.isFinite(item.gdpShare));
  const first = rows[0];
  const row = rows.at(-1);
  if (first === undefined || row === undefined) return null;
  return first.year === row.year
    ? debtShareFigure(t, formatters, row.year, row.gdpShare, debtProvisionalNote(t, row.flags, ["gdpShare"]))
    : debtChangeFigure(t, formatters, first.year, row.year, row.gdpShare - first.gdpShare);
}

// /ricchezza: il nome corto della fascia più alta, che la Banca d'Italia pubblica come decile.
export function wealthTopLabel(t: Translate): string {
  return t`10% più ricco`;
}

// Il periodo di un anno della serie nell'etichetta di una risposta: l'anno, oppure il trimestre
// quando l'anno più recente si ferma prima del quarto («1° trimestre 2026»).
export function wealthPeriodLabel(t: Translate, coverage: WealthCoverage, year: number): string {
  return year === coverage.latestYear && coverage.latestQuarter !== null && coverage.latestQuarter < 4
    ? t`${coverage.latestQuarter}° trimestre ${year}`
    : `${year}`;
}

// /ricchezza, «Quanto possiede la famiglia di mezzo?»: il patrimonio mediano del periodo scelto, come
// la Banca d'Italia lo pubblica. La nota resta solo con «Rivalutato a oggi», per dire in quali euro.
export function wealthMedianFigure(
  t: Translate,
  formatters: MoneyFormatters,
  coverage: WealthCoverage,
  year: number,
  value: number,
  valueNote: string
): CardFigure {
  return { label: t`${wealthPeriodLabel(t, coverage, year)}, patrimonio della famiglia di mezzo`, value: euroAmount(t, formatters, value), note: valueNote };
}

// Il patrimonio della famiglia di mezzo cambiato dal primo periodo del grafico (vedi
// pensionsChangeFigure).
export function wealthMedianChangeFigure(
  t: Translate,
  formatters: MoneyFormatters,
  coverage: WealthCoverage,
  firstYear: number,
  year: number,
  delta: number,
  valueNote: string
): CardFigure {
  const sign = delta > 0 ? "+" : "";
  return {
    label: t`Dal ${firstYear} al ${wealthPeriodLabel(t, coverage, year)}, patrimonio della famiglia di mezzo`,
    value: `${sign}${euroAmount(t, formatters, delta)}`,
    note: valueNote ? t`calcolo del portale, ${valueNote}` : t`calcolo del portale`
  };
}

export function wealthMedianCardFigure(t: Translate, formatters: MoneyFormatters, data: WealthSnapshot): CardFigure | null {
  const rows = data.series.filter(item => item.medianWealth !== null && Number.isFinite(item.medianWealth));
  const first = rows[0];
  const row = rows.at(-1);
  if (first?.medianWealth == null || row?.medianWealth == null) return null;
  return first.year === row.year
    ? wealthMedianFigure(t, formatters, data.coverage, row.year, row.medianWealth, "")
    : wealthMedianChangeFigure(t, formatters, data.coverage, first.year, row.year, row.medianWealth - first.medianWealth, "");
}

// /ricchezza, «Quanto ne ha il 10% più ricco?»: la quota della fascia più alta (calcolo del portale sui
// totali pubblicati dalla Banca d'Italia, scripts/sync-wealth.ts) sul
// patrimonio di tutte le famiglie.
export function wealthTopFigure(t: Translate, formatters: MoneyFormatters, coverage: WealthCoverage, share: number, year: number): CardFigure {
  return { label: t`${wealthPeriodLabel(t, coverage, year)}, quota di tutta la ricchezza netta`, value: `${formatters.decimal.format(share)}%`, note: "" };
}

export function wealthTopCardFigure(t: Translate, formatters: MoneyFormatters, data: WealthSnapshot): CardFigure | null {
  const row = data.series.filter(item => Number.isFinite(item.netWealth)).at(-1);
  if (row === undefined) return null;
  const computed = data.groups.find(group => group.key === "d10")?.years.find(item => item.year === row.year)?.shareOfNetWealth ?? null;
  const share = wealthGroupShare(row, "d10", computed);
  return share === null ? null : wealthTopFigure(t, formatters, data.coverage, share, row.year);
}

// La quota di una fascia sul patrimonio di tutte le famiglie. La Banca d'Italia pubblica come tali solo
// le quote della metà meno ricca e del 10% più ricco (DWA …NWA.B50.PT e …NWA.T10.PT, in wealth.json
// bottom50Share e top10Share): per quelle fasce vale la cifra pubblicata. Le fasce in mezzo (dal 50 al
// 90%) non hanno una quota pubblicata: computed è il calcolo di scripts/sync-wealth.ts, patrimonio della
// fascia diviso patrimonio di tutte le famiglie, e la pagina lo dice.
export function wealthGroupShare(row: WealthSeriesRow, key: string, computed: number | null): number | null {
  if (key === "d10") return row.top10Share ?? computed;
  if (key === "b50") return row.bottom50Share ?? computed;
  return computed;
}

// Le fasce la cui quota è pubblicata come tale dalla fonte (wealthGroupShare).
export function isPublishedWealthShare(key: string): boolean {
  return key === "d10" || key === "b50";
}

// /previsto-e-speso: le due schede leggere (D38), ciascuna con una cifra sola e un percorso di due
// tappe. Spese: autorizzato e pagato nell'anno (pagato di competenza, la stessa base di «rimasti
// sulla carta» nella frase d'apertura); entrate: previsto e riscosso. Le differenze si fanno sulle
// cifre stampate, al decimo di miliardo, così una sottrazione a mente torna.
export interface ExecutionFlowFigures {
  readonly answer: CardFigure;
  readonly from: string;
  readonly to: string;
}

export function executionCardFigure(t: Translate, formatters: MoneyFormatters, data: ExecutionSnapshot): ExecutionFlowFigures | null {
  const row = data.budgetExecution.at(-1);
  if (row === undefined) return null;
  const figures = executionAnswerFigures(spendingExecutionTotals(row));
  return {
    answer: {
      label: t`Spese, ${row.year}: autorizzate e non pagate nell’anno`,
      value: t`${compactMoney(t, formatters, figures.unspent)} rimasti sulla carta`,
      note: ""
    },
    from: compactMoney(t, formatters, figures.authorised),
    to: compactMoney(t, formatters, figures.paid)
  };
}

export function revenueCardFigure(t: Translate, formatters: MoneyFormatters, data: ExecutionSnapshot): ExecutionFlowFigures | null {
  const year = data.budgetExecution.at(-1)?.year;
  const row = data.revenueCollection.find(item => item.year === year) ?? data.revenueCollection.at(-1);
  if (row === undefined) return null;
  const totals = revenueCollectionTotals(row);
  const forecast = asShownCompact(totals.definitive);
  const collected = asShownCompact(totals.collected);
  const gap = forecast - collected;
  return {
    answer:
      gap >= 0
        ? { label: t`Entrate, ${row.year}: previste e non riscosse nell’anno`, value: t`${compactMoney(t, formatters, gap)} non riscossi`, note: "" }
        : { label: t`Entrate, ${row.year}: riscosse oltre la previsione`, value: t`${compactMoney(t, formatters, -gap)} in più del previsto`, note: "" },
    from: compactMoney(t, formatters, forecast),
    to: compactMoney(t, formatters, collected)
  };
}

// /debito-pubblico, «Quanto ci costano gli interessi?»: la spesa per interessi che il bilancio dello
// Stato autorizza nell'anno scelto (previsione definitiva, BDAP), come pubblicata.
export function debtInterestFigure(t: Translate, formatters: MoneyFormatters, year: number, value: number, valueNote: string): CardFigure {
  return { label: t`${year}, spesa per interessi nel bilancio dello Stato`, value: billions(t, formatters, value), note: valueNote };
}

export function debtInterestCardFigure(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): CardFigure | null {
  const row = data.series.filter(item => Number.isFinite(item.actual.interestSpending) && item.actual.interestSpending > 0).at(-1);
  return row === undefined ? null : debtInterestFigure(t, formatters, row.year, row.actual.interestSpending, "");
}

// /debito-pubblico, «Chi possiede il debito?»: i sei detentori che Eurostat pubblica, con il nome corto
// della riga. Li legge anche app/debt.ts, così la riga e la risposta scritta nell'HTML dicono lo stesso nome.
export const DEBT_HOLDER_KEYS = ["centralBank", "otherBanks", "otherFinancial", "householdsOther", "nonFinancialCorp", "restOfWorld"] as const;
export type DebtHolderKey = (typeof DEBT_HOLDER_KEYS)[number];

export function debtHolderShort(t: Translate, key: DebtHolderKey): string {
  switch (key) {
    case "centralBank":
      return t`Banca d’Italia`;
    case "otherBanks":
      return t`Banche italiane`;
    case "otherFinancial":
      return t`Assicurazioni e fondi`;
    case "householdsOther":
      return t`Famiglie italiane`;
    case "nonFinancialCorp":
      return t`Imprese italiane`;
    case "restOfWorld":
      return t`Investitori esteri`;
  }
}

// La risposta: il detentore più grande dell'anno e la sua quota sulla somma dei sei (calcolo del
// portale, lo stesso cento per cento delle righe). Il nome sta nell'etichetta, minuscolo dopo l'anno.
export function debtHoldersFigure(t: Translate, formatters: MoneyFormatters, lang: string, row: DebtHoldersRow): CardFigure {
  const total = DEBT_HOLDER_KEYS.reduce((sum, key) => sum + row[key], 0);
  const largest = DEBT_HOLDER_KEYS.reduce<DebtHolderKey>((best, key) => (row[key] > row[best] ? key : best), "restOfWorld");
  // Dentro la frase il nome perde la maiuscola («investitori esteri», «foreign investors»), tranne
  // la Banca d'Italia e, in inglese, i nomi che cominciano con l'aggettivo di nazionalità («Italian
  // banks»), che in inglese la maiuscola la tiene sempre.
  const name = debtHolderShort(t, largest);
  const keepCapital = largest === "centralBank" || (lang !== "it" && /^Italian\b/.test(name));
  const inSentence = keepCapital ? name : name.charAt(0).toLocaleLowerCase() + name.slice(1);
  return {
    label: t`${row.year}, ${inSentence}: il gruppo più grande`,
    value: `${formatters.decimal.format((row[largest] / total) * 100)}%`,
    note: ""
  };
}

export function debtHoldersCardFigure(t: Translate, formatters: MoneyFormatters, lang: string, data: DebtSnapshot): CardFigure | null {
  const row = data.holders.filter(item => DEBT_HOLDER_KEYS.every(key => Number.isFinite(item[key]))).at(-1);
  return row === undefined ? null : debtHoldersFigure(t, formatters, lang, row);
}

// La home, «Da dove arrivano i soldi e dove finiscono?»: la risposta della scheda del conto (D38), le
// spese che il bilancio dello Stato autorizza nell'anno. Sono previsioni definitive di competenza, non
// pagamenti né incassi. valueNote: la nota della rivalutazione. Le entrate previste non stanno più nella
// nota (D38: una cifra sola nella risposta): sono nel conto dei dettagli, «Entrate previste».
export function accountCardFigure(t: Translate, formatters: MoneyFormatters, year: number, spending: number, valueNote: string): CardFigure {
  return {
    label: t`${year}, spese autorizzate dal bilancio dello Stato`,
    value: billions(t, formatters, spending),
    note: valueNote
  };
}

export function accountLatestCardFigure(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): CardFigure | null {
  const row = data.series.at(-1);
  return row === undefined ? null : accountCardFigure(t, formatters, row.year, row.actual.finalSpending, "");
}

// La home, sotto la risposta del conto: le spese autorizzate dell'ultimo anno divise per chi risiede
// in Italia al 1° gennaio dello stesso anno (Eurostat, demo_pjan, in europe.json). È un calcolo del
// portale su due fonti dichiarate: la riga lo dice accanto alla cifra, e i dettagli danno i due
// ingressi. Stesso anno o niente: se Eurostat non ha la popolazione di quell'anno, o la segnala
// (provvisoria, stimata, interruzione di serie), la riga non si scrive. Arrotondata alle decine di
// euro: una divisione fra una previsione di bilancio e un conteggio non regge l'euro singolo.
export interface SpendingPerResident {
  readonly year: number;
  readonly spending: number;
  readonly population: number;
  readonly perResident: number;
}

export function spendingPerResident(data: StateAccountSnapshot, population: (year: number) => EuropeObservation | undefined): SpendingPerResident | null {
  const row = data.series.at(-1);
  if (row === undefined) return null;
  const residents = population(row.year);
  if (residents?.flag !== "" || residents.value === null || !(residents.value > 0)) return null;
  const spending = row.actual.finalSpending;
  if (!Number.isFinite(spending) || !(spending > 0)) return null;
  return { year: row.year, spending, population: residents.value, perResident: Math.round(spending / residents.value / 10) * 10 };
}

// La riga sotto la risposta: «circa 15.970 € di spese autorizzate per abitante · calcolo del portale».
export function perResidentLine(t: Translate, formatters: MoneyFormatters, figure: SpendingPerResident): string {
  return t`circa ${formatters.integer.format(figure.perResident)}\u00a0€ di spese autorizzate per abitante · calcolo del portale`;
}

// Il metodo nei dettagli: i due ingressi e la fonte della popolazione, con la versione Eurostat (updated)
// e il giorno in cui il portale l'ha letta (read).
// La spesa si nomina senza ripetere la cifra, che sta già in cima alla scheda (D27: al più due volte).
export function perResidentMethod(t: Translate, formatters: MoneyFormatters, figure: SpendingPerResident, updated: string, read: string): string {
  return t`Spesa per abitante, calcolo del portale: le spese autorizzate del ${figure.year} (la cifra in cima, previsione definitiva) divise per ${formatters.integer.format(figure.population)} residenti in Italia al 1° gennaio ${figure.year} (Eurostat, demo_pjan, versione del ${updated}, letta il ${read}), arrotondate alle decine di euro. La riga compare solo sul ${figure.year} e con «Come pubblicato».`;
}
