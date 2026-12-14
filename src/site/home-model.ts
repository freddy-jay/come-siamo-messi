// La home sul modello A2 (CLAUDE.md, «Il modello A2») e, dal 14 dicembre 2026, su «Il dato parla da
// sé»: «Come siamo messi?» risposto con il conto dello Stato, poi quattro domande che si seguono, ognuna
// con un disegno solo e senza righe di barre: una barra di 100 (le spese che le entrate coprono, e tratteggiato quello che resta da finanziare), due
// riquadri a fasce (dove vanno le spese, da dove arrivano le entrate) e la linea della scheda scura.
// Tutte le frasi, le cifre, le larghezze, le altezze e le classi escono da qui: le scrive nell'HTML
// scripts/build-leads.ts (la pagina si legge senza JavaScript e non si muove quando il JavaScript
// arriva) e test/leads.test.ts controlla che dicano quello che dice lo snapshot. Foglia senza DOM.
//
// Le cifre sono previsioni definitive del rendiconto (spese autorizzate, entrate previste), non
// pagamenti: la frase lo dice con i verbi («ha autorizzato», «prevede»), mai «ha speso».

import { barWidths, widthStyle } from "./answer-bars.ts";
import { hasCode, missionExamples, missionLabels, stateMissions, stateTaxes, taxLabels } from "./budget-items.ts";
import { compactMoney, longBillions, type MoneyFormatters } from "./leads.ts";
import { seriesBreak } from "./series-break.ts";
import { tidyLabel } from "./text.ts";
import { rowNamed, sideShare, treemapKey, treemapTiles, type TreemapKey, type TreemapTile, type TreemapTiles } from "./treemap.ts";
import type { StateAccountRow, StateAccountSnapshot, Translate } from "./types.ts";
import { shareBar, shareBarWidths } from "./scale-bars.ts";

// Quante missioni hanno una riga sua nella tabella dei dettagli della domanda 2: le altre sono una
// riga sola.
export const HOME_MISSIONS = 8;

// Quante fasce ha il riquadro della domanda 2 sotto la prima: tre missioni e, in fondo, tutte le altre
// sommate. Con queste ogni fascia con un nome è alta almeno un decimo del riquadro.
export const HOME_MISSION_SIDE_TILES = 4;

// Le fasce del riquadro della domanda 3 sotto la prima: la seconda imposta, le altre imposte sommate e
// le entrate che non sono imposte.
export const HOME_TAX_SIDE_TILES = 3;

// Le cinque imposte della domanda 3, per codice del rendiconto: le più grandi, ognuna con un nome
// che si capisce. Le altre imposte e le altre entrate vanno nella didascalia.
export const HOME_TAXES = ["irpef", "iva", "ires", "sostitutive-redditi", "accise-energia"] as const;

export function homeRow(data: StateAccountSnapshot): StateAccountRow | null {
  return data.series.at(-1) ?? null;
}

// Quanto resta da finanziare: le spese autorizzate meno le entrate previste (il saldo netto da
// finanziare del rendiconto, cambiato di segno).
function toFinance(row: StateAccountRow): number {
  return row.actual.finalSpending - row.actual.finalRevenue;
}

// «941,6»: i miliardi senza unità, per le domande che riprendono la cifra («E dove vanno i 941,6
// miliardi?»).
function billions(formatters: MoneyFormatters, value: number): string {
  return formatters.decimal.format(value / 1_000_000_000);
}

export function homeLead(t: Translate, formatters: MoneyFormatters, row: StateAccountRow): string {
  const spending = compactMoney(t, formatters, row.actual.finalSpending);
  const revenue = compactMoney(t, formatters, row.actual.finalRevenue);
  const gap = toFinance(row);
  return gap > 0
    ? t`Nel ${row.year} lo Stato ha autorizzato ${spending} di spese e prevede ${revenue} di entrate: ${compactMoney(t, formatters, gap)} restano da finanziare.`
    : t`Nel ${row.year} lo Stato ha autorizzato ${spending} di spese e prevede ${revenue} di entrate: le entrate coprono le spese.`;
}

export interface HomeCoverage {
  readonly year: number;
  readonly spending: number;
  readonly revenue: number;
  // Gli euro di entrate previste ogni 100 di spese autorizzate, al più 100: la parte piena della barra.
  readonly share: number;
  // Le spese che le entrate non coprono; sotto zero quando le entrate superano le spese.
  readonly gap: number;
}

// Domanda 1, «Le entrate bastano per le spese?»: quanti euro di entrate previste ci sono ogni 100 di
// spese autorizzate. Null senza spese: una quota su zero non si scrive.
export function homeCoverage(row: StateAccountRow): HomeCoverage | null {
  const { finalSpending, finalRevenue } = row.actual;
  if (!(finalSpending > 0) || !(finalRevenue >= 0)) return null;
  return { year: row.year, spending: finalSpending, revenue: finalRevenue, share: Math.min(100, (finalRevenue / finalSpending) * 100), gap: toFinance(row) };
}

function coverageTexts(t: Translate, formatters: MoneyFormatters, coverage: HomeCoverage): Record<string, string> {
  const money = (value: number): string => compactMoney(t, formatters, value);
  const rest = shareBar(coverage.share)?.rest ?? 0;
  return {
    "home-gap-label": t`${coverage.year}: coperti dalle entrate, ogni 100 euro di spese autorizzate`,
    "home-gap-value": t`${formatters.decimal.format(coverage.share)}\u00a0€`,
    "home-cover-spending": t`${longBillions(t, formatters, coverage.spending)} di spese autorizzate`,
    "home-cover-revenue": t`${billions(formatters, coverage.revenue)} di entrate previste`,
    // Quello che manca a 100, sulle cifre stampate: sotto il tratteggio della barra.
    "home-cover-rest": rest > 0 ? t`${formatters.decimal.format(rest)}\u00a0€ da finanziare` : "",
    "home-cover-detail":
      coverage.gap > 0
        ? t`Nel ${coverage.year} le spese autorizzate sono ${money(coverage.spending)} e le entrate previste ${money(coverage.revenue)}: restano da finanziare ${money(coverage.gap)}, la differenza. La parte piena della barra sono le entrate divise per le spese, per 100: calcolo del portale.`
        : t`Nel ${coverage.year} le spese autorizzate sono ${money(coverage.spending)} e le entrate previste ${money(coverage.revenue)}: le entrate superano le spese di ${money(-coverage.gap)}, e la barra è tutta piena. Calcolo del portale.`
  };
}

export interface HomeItemRow {
  readonly code: string;
  readonly name: string;
  // Il nome del rendiconto, scritto nella tabella dei dettagli («Nel rendiconto: …»).
  readonly official: string;
  readonly example: string;
  readonly value: string;
  // L'importo pieno: la tabella chiude sul totale ufficiale con questi, non con le cifre scritte.
  readonly amount: number;
}

export interface HomeRemainder {
  readonly name: string;
  readonly value: string;
  readonly amount: number;
}

// Una fascia del riquadro: il nome, la cifra scritta e il valore pieno, da cui esce l'altezza.
export interface HomeTile {
  readonly name: string;
  readonly figure: number;
  readonly value: number;
}

export interface HomeBreakdown {
  readonly question: string;
  readonly label: string;
  readonly value: string;
  // Le righe della tabella dei dettagli, dalla più grande, e quello che resta fino al totale.
  readonly rows: readonly HomeItemRow[];
  readonly total: number;
  readonly remainders: readonly HomeRemainder[];
  readonly rest: string;
  // Le fasce del riquadro: la prima, poi le altre dall'alto.
  readonly tiles: TreemapTiles<string>;
  readonly lead: HomeTile;
  readonly side: readonly HomeTile[];
  readonly key: TreemapKey;
}

// I nomi delle missioni dentro le fasce, quando quello di missionLabels non sta su una riga a 390 px:
// la prima fascia è alta un sesto del riquadro e tiene un nome e una cifra. Le altre missioni tengono
// il loro nome; la tabella dei dettagli ha sempre quello di missionLabels e quello del rendiconto.
function missionTileLabels(t: Translate): Readonly<Record<string, string>> {
  return {
    "003": t`Regioni e Comuni, con la sanità`,
    "004": t`Unione europea e ambasciate`,
    "011": t`Incentivi alle imprese`,
    "025": t`Pensioni: soldi dello Stato all’INPS`,
    "026": t`Cassa integrazione e disoccupazione`,
    "029": t`Fisco e rimborsi d’imposta`
  };
}

// Le cifre scritte nelle fasce. Ognuna è il suo valore; quella che somma le voci più piccole è quello
// che resta del totale scritto tolte le altre cifre scritte, così la somma che il lettore fa a mente
// torna al totale sopra il riquadro. Vale solo se le fasce riempiono il riquadro e se quello che resta
// dista dal valore pieno al più due decimi e mezzo di miliardo: altrimenti si scrive il valore pieno.
// Le altezze restano sui valori pieni.
const TENTH_OF_BILLION = 100_000_000;
const REST_TOLERANCE = 2.5 * TENTH_OF_BILLION;

function printedFigures(tiles: TreemapTiles<string>, restIndex: number): readonly number[] {
  const values = tiles.side.map(tile => tile.value);
  const rest = tiles.side[restIndex];
  const covered = tiles.lead.value + values.reduce((sum, value) => sum + value, 0);
  if (rest === undefined || Math.abs(covered - tiles.base) > TENTH_OF_BILLION / 2) return values;
  const printed = (value: number): number => Math.round(value / TENTH_OF_BILLION) * TENTH_OF_BILLION;
  const others = tiles.side.reduce((sum, tile, index) => (index === restIndex ? sum : sum + printed(tile.value)), printed(tiles.lead.value));
  const left = printed(tiles.base) - others;
  return Math.abs(left - rest.value) <= REST_TOLERANCE ? values.map((value, index) => (index === restIndex ? left : value)) : values;
}

function tilesOf(
  t: Translate,
  formatters: MoneyFormatters,
  tiles: TreemapTiles<string>,
  restIndex: number,
  name: (tile: TreemapTile<string>) => string
): { readonly lead: HomeTile; readonly side: readonly HomeTile[]; readonly key: TreemapKey } {
  const figures = printedFigures(tiles, restIndex);
  return {
    lead: { name: name(tiles.lead), figure: tiles.lead.value, value: tiles.lead.value },
    side: tiles.side.map((tile, index) => ({ name: name(tile), figure: figures[index] ?? tile.value, value: tile.value })),
    key: treemapKey(
      t,
      tiles,
      {
        name,
        money: value => compactMoney(t, formatters, value),
        longMoney: value => longBillions(t, formatters, value),
        bare: value => billions(formatters, value)
      },
      rowNamed
    )
  };
}

// Domanda 2, «E dove vanno i 941,6 miliardi?»: un riquadro a fasce con la missione più grande, le tre
// che seguono e tutte le altre sommate in fondo; la più grande è la risposta. Le otto missioni più
// grandi, con il nome del rendiconto e un esempio, sono la tabella dei dettagli.
export function homeMissions(t: Translate, formatters: MoneyFormatters, row: StateAccountRow): HomeBreakdown | null {
  const missions = stateMissions(row);
  const shown = missions.slice(0, HOME_MISSIONS);
  const top = shown[0];
  if (top === undefined) return null;
  const labels = missionLabels(t);
  const examples = missionExamples(t);
  const total = row.actual.finalSpending;
  const remainder = total - shown.reduce((sum, item) => sum + item.value, 0);
  if (!(total > 0) || remainder < 0) return null;
  const nameOf = (code: string, official: string): string => (hasCode(labels, code) ? labels[code] : tidyLabel(official));
  const rows = shown.map(item => ({
    code: item.code,
    name: nameOf(item.code, item.label),
    official: tidyLabel(item.label),
    example: hasCode(examples, item.code) ? examples[item.code] : "",
    value: compactMoney(t, formatters, item.value),
    amount: item.value
  }));
  const others = missions.slice(HOME_MISSIONS);
  const othersTotal = others.reduce((sum, item) => sum + item.value, 0);
  const rest =
    others.length === 0
      ? ""
      : others.length === 1
        ? t`L’altra missione: ${compactMoney(t, formatters, othersTotal)}.`
        : t`Le altre ${others.length} missioni insieme: ${compactMoney(t, formatters, othersTotal)}.`;
  // Le fasce: ogni missione ha la sua posizione nell'elenco come chiave, così il nome si rilegge da lì.
  const tiles = treemapTiles(
    missions.map((item, index) => ({ key: String(index), value: item.value })),
    total,
    HOME_MISSION_SIDE_TILES
  );
  if (tiles === null) return null;
  const short = missionTileLabels(t);
  const tileName = (tile: TreemapTile<string>): string => {
    const [first] = tile.keys;
    const mission = tile.keys.length === 1 && first !== undefined ? missions[Number(first)] : undefined;
    if (mission === undefined) return t`Gli altri ${tile.keys.length} capitoli insieme`;
    return short[mission.code] ?? nameOf(mission.code, mission.label);
  };
  const restIndex = tiles.side.findIndex(tile => tile.keys.length > 1);
  const drawn = tilesOf(t, formatters, tiles, restIndex, tileName);
  return {
    question: t`E dove vanno i ${billions(formatters, row.actual.finalSpending)}\u00a0miliardi?`,
    label: t`${drawn.lead.name}: il capitolo più grande, ${row.year}`,
    value: compactMoney(t, formatters, top.value),
    rows,
    total,
    remainders: [
      {
        name: t`Altre missioni, differenza dal totale`,
        value: compactMoney(t, formatters, remainder),
        amount: remainder
      }
    ],
    rest: `${rest} ${t`Il resto è la differenza dal totale autorizzato: calcolo del portale.`}`,
    tiles,
    ...drawn
  };
}

// Domanda 3, «E da dove arrivano i 754,6?»: un riquadro a fasce con l'imposta più grande (la risposta),
// la seconda, le altre imposte sommate e le entrate che non sono imposte. Le cinque imposte più grandi
// per codice, con il nome del rendiconto, sono la tabella dei dettagli.
export function homeTaxes(t: Translate, formatters: MoneyFormatters, row: StateAccountRow): HomeBreakdown | null {
  const labels = taxLabels(t);
  const taxes = stateTaxes(row);
  const shown = HOME_TAXES.flatMap(code => taxes.filter(item => item.code === code)).sort((a, b) => b.value - a.value);
  const [top, second] = shown;
  if (top === undefined || second === undefined) return null;
  const total = row.actual.finalRevenue;
  const otherTaxes = row.actual.taxRevenue - shown.reduce((sum, item) => sum + item.value, 0);
  const otherRevenue = total - row.actual.taxRevenue;
  if (!(total > 0) || otherTaxes < 0 || otherRevenue < 0) return null;
  const nameOf = (code: string, official: string): string => (hasCode(labels, code) ? labels[code] : tidyLabel(official));
  const rows = shown.map(item => ({
    code: item.code,
    name: nameOf(item.code, item.label),
    official: tidyLabel(item.label),
    example: "",
    value: compactMoney(t, formatters, item.value),
    amount: item.value
  }));
  // Le fasce in ordine fisso, non per grandezza: una somma («Altre imposte») non passa davanti a
  // un'imposta con il suo nome.
  const restOfTaxes = row.actual.taxRevenue - top.value - second.value;
  const tiles: TreemapTiles<string> = {
    lead: { keys: [top.code], value: top.value },
    side: [
      { keys: [second.code], value: second.value },
      { keys: ["other-taxes"], value: restOfTaxes },
      { keys: ["other-revenue"], value: otherRevenue }
    ].filter(tile => tile.value > 0),
    base: total
  };
  const tileName = (tile: TreemapTile<string>): string => {
    const [code] = tile.keys;
    if (code === "other-taxes") return t`Altre imposte`;
    if (code === "other-revenue") return t`Altre entrate: multe, dividendi, rimborsi`;
    const tax = shown.find(item => item.code === code);
    return tax === undefined ? "" : nameOf(tax.code, tax.label);
  };
  const restIndex = tiles.side.findIndex(tile => tile.keys[0] === "other-taxes");
  const drawn = tilesOf(t, formatters, tiles, restIndex, tileName);
  return {
    question: t`E da dove arrivano i ${billions(formatters, row.actual.finalRevenue)}\u00a0miliardi?`,
    label: t`${drawn.lead.name}: l’entrata più grande, ${row.year}`,
    value: compactMoney(t, formatters, top.value),
    rows,
    total,
    remainders: [
      {
        name: t`Altre imposte, differenza dal totale tributario`,
        value: compactMoney(t, formatters, otherTaxes),
        amount: otherTaxes
      },
      {
        name: t`Altre entrate, escluse le imposte`,
        value: compactMoney(t, formatters, otherRevenue),
        amount: otherRevenue
      }
    ],
    rest: t`Nel riquadro, «Altre imposte» somma tutte le imposte tranne le due con il loro nome: calcolo del portale. Le entrate che non sono imposte sono multe, dividendi, rimborsi e vendite di beni.`,
    tiles,
    ...drawn
  };
}

export interface HomeHistory {
  readonly label: string;
  readonly answer: string;
}

// Domanda 4, «È sempre stato così?», la scheda scura: la frase legge da seriesBreak gli anni e le cifre
// (il passo più grande, il minimo e il massimo prima, il minimo dopo), senza cause. «No.» apre la
// frase solo se dopo il passo la serie non è mai tornata dentro il campo di prima.
export function homeHistory(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): HomeHistory | null {
  const points = data.series.map(row => ({ year: row.year, value: toFinance(row) }));
  const step = seriesBreak(points);
  if (step === null) return null;
  const whole = (value: number): string => formatters.integer.format(Math.round(value / 1_000_000_000));
  const before = t`Fino al ${step.beforeLastYear} restavano da finanziare fra ${whole(step.beforeMin)} e ${whole(step.beforeMax)}\u00a0mld\u00a0€ l’anno.`;
  const pivot =
    step.afterMin === null
      ? t`Nel ${step.breakYear} ${billions(formatters, step.breakValue)}.`
      : t`Nel ${step.breakYear} ${billions(formatters, step.breakValue)}, e da allora mai meno di ${whole(step.afterMin)}.`;
  const shifted = step.afterMin !== null && step.afterMin > step.beforeMax;
  return {
    label: t`Da finanziare: spese meno entrate, dal ${step.firstYear} al ${step.lastYear}`,
    answer: shifted ? `${t`No.`} ${before} ${pivot}` : `${before} ${pivot}`
  };
}

// Le due scomposizioni della home con il prefisso dei loro nomi di data-lead e il numero di fasce
// previste nell'HTML sotto la prima.
type BreakdownKind = "mission" | "tax";

function breakdowns(
  t: Translate,
  formatters: MoneyFormatters,
  row: StateAccountRow
): readonly (readonly [BreakdownKind, string, HomeBreakdown | null, number])[] {
  return [
    ["mission", "home-missions", homeMissions(t, formatters, row), HOME_MISSION_SIDE_TILES],
    ["tax", "home-taxes", homeTaxes(t, formatters, row), HOME_TAX_SIDE_TILES]
  ];
}

// Tutte le scritte della home, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dello snapshot (src/site/home-page.ts), con la stessa funzione. Così
// la pagina si legge senza JavaScript e, se l'HTML è indietro rispetto ai dati, a dati arrivati dice
// quello che dice lo snapshot (SITO-03).
export function homeTexts(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): Readonly<Record<string, string>> | null {
  const row = homeRow(data);
  if (row === null) return null;
  const coverage = homeCoverage(row);
  const history = homeHistory(t, formatters, data);
  if (coverage === null || history === null) return null;
  const texts: Record<string, string> = {
    "home-lead": homeLead(t, formatters, row),
    "home-year": String(row.year),
    ...coverageTexts(t, formatters, coverage),
    "home-history-label": history.label,
    "home-history-answer": history.answer
  };
  for (const [kind, prefix, breakdown, sideTiles] of breakdowns(t, formatters, row)) {
    if (breakdown === null) return null;
    texts[`${prefix}-question`] = breakdown.question;
    texts[`${prefix}-label`] = breakdown.label;
    texts[`${prefix}-value`] = breakdown.value;
    texts[`${prefix}-rest`] = breakdown.rest;
    texts[`${prefix}-total`] = longBillions(t, formatters, breakdown.total);
    texts[`${prefix}-lead-name`] = breakdown.lead.name;
    texts[`${prefix}-lead-value`] = compactMoney(t, formatters, breakdown.lead.figure);
    texts[`${prefix}-key`] = breakdown.key.text;
    texts[`${prefix}-key-value`] = breakdown.key.value;
    for (let index = 0; index < sideTiles; index += 1) {
      const tile = breakdown.side[index];
      texts[`${prefix}-side-${String(index + 1)}-name`] = tile?.name ?? "";
      texts[`${prefix}-side-${String(index + 1)}-value`] = tile === undefined ? "" : compactMoney(t, formatters, tile.figure);
    }
    texts[`home-${kind}-total-name`] = kind === "mission" ? t`Totale delle spese autorizzate` : t`Totale delle entrate previste`;
    texts[`home-${kind}-total-value`] = compactMoney(t, formatters, breakdown.total);
    breakdown.remainders.forEach((remainder, index) => {
      const key = `home-${kind}-rest-${String(index + 1)}`;
      texts[`${key}-name`] = remainder.name;
      texts[`${key}-value`] = remainder.value;
    });
    breakdown.rows.forEach((item, index) => {
      const key = `home-${kind}-${String(index + 1)}`;
      texts[`${key}-name`] = item.name;
      texts[`${key}-value`] = item.value;
      texts[`${key}-official`] = item.official;
      if (kind === "mission") texts[`${key}-example`] = item.example;
    });
  }
  return texts;
}

// Le larghezze della home, per nome di data-lead-width: la parte piena della barra di 100 della
// domanda 1 (vedi homeTexts).
export function homeWidths(_t: Translate, _formatters: MoneyFormatters, data: StateAccountSnapshot): Readonly<Record<string, string>> | null {
  const row = homeRow(data);
  const coverage = row === null ? null : homeCoverage(row);
  return coverage === null ? null : shareBarWidths("home-cover", coverage.share);
}

// Le altezze delle fasce dei due riquadri, per nome di data-lead-height: la prima sulla base del
// riquadro, le altre su quello che resta sotto la prima, tutte sui valori pieni.
export function homeHeights(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): Readonly<Record<string, string>> | null {
  const row = homeRow(data);
  if (row === null) return null;
  const heights: Record<string, string> = {};
  for (const [, prefix, breakdown, sideTiles] of breakdowns(t, formatters, row)) {
    if (breakdown === null) return null;
    const { tiles } = breakdown;
    heights[`${prefix}-lead`] = widthStyle(barWidths([tiles.lead.value], tiles.base)[0] ?? 0);
    for (let index = 0; index < sideTiles; index += 1) {
      const tile = tiles.side[index];
      heights[`${prefix}-side-${String(index + 1)}`] = widthStyle(tile === undefined ? 0 : (barWidths([sideShare(tiles, tile)], 100)[0] ?? 0));
    }
  }
  return heights;
}

// Le classi delle fasce sotto la prima, per nome di data-lead-class: senza nome dentro quando la fascia
// è più bassa di un decimo del riquadro, nascosta quando non c'è.
export function homeClasses(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): Readonly<Record<string, string>> | null {
  const row = homeRow(data);
  if (row === null) return null;
  const classes: Record<string, string> = {};
  for (const [, prefix, breakdown, sideTiles] of breakdowns(t, formatters, row)) {
    if (breakdown === null) return null;
    for (let index = 0; index < sideTiles; index += 1) {
      const tile = breakdown.tiles.side[index];
      classes[`${prefix}-side-${String(index + 1)}`] =
        tile === undefined ? "treemap-tile is-missing-row" : `treemap-tile${rowNamed(breakdown.tiles, tile) ? "" : " is-unnamed"}`;
    }
  }
  return classes;
}
