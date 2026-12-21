// /mappa-italia, «Come cambia l'Italia da un territorio all'altro?»: lo stivale con i confini ISTAT e, su
// ogni territorio, una colonna. Il lettore sceglie l'argomento e le colonne cambiano: quanti abitanti,
// quanta spesa pubblica per abitante, entrate meno spese per abitante. Le regioni non si colorano: una
// regione grande peserebbe più di una piccola solo per la sua superficie (proposta del panel, 21 dicembre
// 2026); l'altezza della colonna è il valore, da una base comune, su una scala lineare scritta accanto.
//
// Una fonte per i valori, la stessa di /regioni: i Conti Pubblici Territoriali con gli abitanti Eurostat
// (territorial-accounts.json), nell'ultimo anno in cui ci sono tutti i 21 territori. Le cifre per
// abitante sono quelle di src/site/regioni-model.ts (perHeadRow): calcoli del portale, detti come tali.
// Il disegno (confini, punti delle colonne) viene da italy-map.json (scripts/sync-italy-map.ts).
// Foglia senza DOM: la leggono scripts/build-map.ts, che scrive la mappa nell'HTML, e
// src/site/map-page.ts, che la riscrive a ogni scelta.

import { latestYear, rankPerHead, shortName, type PerHeadRow } from "./regioni-model.ts";
import { escapeHtml, MINUS, numberFormat } from "./text.ts";
import type { ItalyMapSnapshot, TerritorialAccountsSnapshot, Translate } from "./types.ts";

export const MAP_VIEWS = ["people", "spending", "residual"] as const;
export type MapView = (typeof MAP_VIEWS)[number];

export function isMapView(value: string | null | undefined): value is MapView {
  return MAP_VIEWS.some(view => view === value);
}

// L'altezza della colonna più alta, in unità della mappa (circa chilometri): abbastanza per leggersi
// sopra le Alpi senza coprire mezzo stivale.
export const SPIKE_HEIGHT = 240;
// Lo spazio sopra la mappa per le colonne del Nord e sotto per quelle che scendono.
export const MAP_TOP = SPIKE_HEIGHT + 20;
export const MAP_BOTTOM = 40;
// La larghezza della colonna, in unità della mappa.
export const SPIKE_WIDTH = 14;

export interface MapDatum {
  readonly code: string;
  readonly name: string;
  readonly value: number;
  // La cifra come la legge il lettore: «10,0 milioni», «19.202 €», «+1.168 €».
  readonly label: string;
  // L'altezza della colonna: la parte della colonna più alta, da −1 a 1 (sotto zero scende).
  readonly share: number;
}

export interface MapViewModel {
  readonly view: MapView;
  readonly year: number;
  // I territori dal valore più alto al più basso.
  readonly data: readonly MapDatum[];
  // La risposta, una frase, e la sua cifra grande.
  readonly figure: string;
  // Sul telefono, la riga accanto alla cifra grande.
  readonly context: string;
  readonly answer: string;
  // Che cosa misura la colonna, in poche parole, con l'anno.
  readonly key: string;
  // La fine della scala: quanto vale la colonna più alta.
  readonly scale: string;
  readonly aria: string;
}

interface Words {
  readonly integer: ReturnType<typeof numberFormat>;
  readonly one: ReturnType<typeof numberFormat>;
  readonly euro: (value: number) => string;
  readonly signedEuro: (value: number) => string;
  readonly people: (value: number) => string;
}

function words(t: Translate, locale: string): Words {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const euro = (value: number): string => t`${integer.format(Math.abs(value))}\u00a0€`;
  return {
    integer,
    one,
    euro,
    signedEuro: value => `${value > 0 ? "+" : value < 0 ? MINUS : ""}${euro(value)}`,
    // Sopra il milione «10,0 milioni», sotto «124 mila»: chi legge conta in milioni e in migliaia.
    people: value => (value >= 1_000_000 ? t`${one.format(value / 1_000_000)}\u00a0milioni` : t`${integer.format(Math.round(value / 1000))}\u00a0mila`)
  };
}

function list(t: Translate, items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return t`${items.slice(0, -1).join(", ")} e ${items.at(-1) ?? ""}`;
}

// Quanti territori, dal più popoloso, servono per arrivare a metà degli abitanti.
export function halfPeople(rows: readonly { readonly population: number }[]): number {
  const total = rows.reduce((sum, row) => sum + row.population, 0);
  const sorted = rows.map(row => row.population).sort((a, b) => b - a);
  let sum = 0;
  for (let index = 0; index < sorted.length; index += 1) {
    sum += sorted[index] ?? 0;
    if (sum * 2 >= total) return index + 1;
  }
  return sorted.length;
}

function datum(row: PerHeadRow, value: number, label: string, limit: number): MapDatum {
  return { code: row.code, name: row.name, value, label, share: limit > 0 ? value / limit : 0 };
}

// La vista scelta, nell'ultimo anno con tutti i 21 territori. null se lo snapshot non basta.
export function mapView(t: Translate, locale: string, accounts: TerritorialAccountsSnapshot, view: MapView): MapViewModel | null {
  const year = latestYear(accounts);
  if (year === null) return null;
  const rows = rankPerHead(accounts, year);
  if (rows.length === 0) return null;
  const w = words(t, locale);
  const names = (items: readonly PerHeadRow[]): string =>
    list(
      t,
      items.map(row => shortName(t, row.name))
    );
  switch (view) {
    case "people": {
      const sorted = [...rows].sort((a, b) => b.population - a.population || a.code.localeCompare(b.code));
      const limit = Math.max(...sorted.map(row => row.population));
      const half = halfPeople(sorted);
      return {
        view,
        year,
        data: sorted.map(row => datum(row, row.population, w.people(row.population), limit)),
        figure: t`${String(half)} su ${String(rows.length)}`,
        context: t`territori dove viveva metà degli abitanti al 1° gennaio ${String(year)}: ${names(sorted.slice(0, half))}.`,
        answer: t`Al 1° gennaio ${String(year)} metà degli abitanti viveva in ${String(half)} territori su ${String(rows.length)}: ${names(sorted.slice(0, half))}.`,
        key: t`Abitanti al 1° gennaio ${String(year)}`,
        scale: w.people(limit),
        aria: t`Mappa dell’Italia con una colonna per territorio, alta quanto i suoi abitanti al 1° gennaio ${String(year)}. I valori sono nella tabella dei dettagli.`
      };
    }
    case "spending": {
      const sorted = [...rows].sort((a, b) => b.spending - a.spending || a.code.localeCompare(b.code));
      const limit = Math.max(...sorted.map(row => row.spending));
      const high = sorted[0];
      const low = sorted.at(-1);
      if (high === undefined || low === undefined) return null;
      return {
        view,
        year,
        data: sorted.map(row => datum(row, row.spending, w.euro(row.spending), limit)),
        figure: w.euro(high.spending),
        context: t`di spesa pubblica per abitante nel ${String(year)} in ${shortName(t, high.name)}, interessi esclusi; ${w.euro(low.spending)} in ${shortName(t, low.name)}.`,
        answer: t`Nel ${String(year)} la spesa pubblica per abitante, interessi esclusi, andava da ${w.euro(low.spending)} (${shortName(t, low.name)}) a ${w.euro(high.spending)} (${shortName(t, high.name)}).`,
        key: t`Spesa pubblica per abitante, interessi esclusi, ${String(year)}`,
        scale: w.euro(limit),
        aria: t`Mappa dell’Italia con una colonna per territorio, alta quanto la spesa pubblica per abitante senza interessi nel ${String(year)}. I valori sono nella tabella dei dettagli.`
      };
    }
    case "residual": {
      const sorted = [...rows].sort((a, b) => b.residual - a.residual || a.code.localeCompare(b.code));
      const limit = Math.max(...sorted.map(row => Math.abs(row.residual)));
      const above = sorted.filter(row => row.residual > 0).length;
      return {
        view,
        year,
        data: sorted.map(row => datum(row, row.residual, w.signedEuro(row.residual), limit)),
        figure: t`${String(above)} su ${String(rows.length)}`,
        context: t`territori dove nel ${String(year)} le entrate pubbliche per abitante superavano le spese, interessi esclusi.`,
        answer: t`Nel ${String(year)}, in ${String(above)} territori su ${String(rows.length)} le entrate pubbliche per abitante superavano le spese, interessi esclusi.`,
        key: t`Entrate meno spese pubbliche per abitante, interessi esclusi, ${String(year)}: sopra la base più entrate, sotto più spese`,
        scale: w.euro(limit),
        aria: t`Mappa dell’Italia con una colonna per territorio: verso l’alto dove le entrate pubbliche per abitante superano le spese, verso il basso dove le spese superano le entrate, nel ${String(year)}. I valori sono nella tabella dei dettagli.`
      };
    }
  }
}

// Il nome di un argomento sul suo pulsante.
export function viewLabel(t: Translate, view: MapView): string {
  switch (view) {
    case "people":
      return t`Abitanti`;
    case "spending":
      return t`Spesa pubblica`;
    case "residual":
      return t`Entrate meno spese`;
  }
}

// --- Il disegno ---------------------------------------------------------------------------------------

// La trasformazione di una colonna: scaleY della sua parte. Le colonne verso l'alto e verso il basso sono
// due rettangoli separati, ognuno con l'origine sulla base; quello che non serve ha scala 0.
export function spikeStyles(share: number): { readonly up: string; readonly down: string } {
  const scale = (value: number): string => `transform:scaleY(${String(Math.round(Math.max(0, value) * 1000) / 1000)})`;
  return { up: scale(share), down: scale(-share) };
}

// La mappa come SVG: i territori, poi le colonne in ordine da nord a sud (quelle più in basso sopra),
// con data-code per legare il territorio alla sua colonna e alla riga della tabella.
export function mapSvg(t: Translate, map: ItalyMapSnapshot, model: MapViewModel): string {
  const byCode = new Map(model.data.map(item => [item.code, item]));
  const shapes = map.territories
    .map(item => `<path class="map-land" data-code="${item.code}" d="${item.path}"><title>${escapeHtml(shortName(t, item.name))}</title></path>`)
    .join("");
  const spikes = [...map.territories]
    .sort((a, b) => a.anchor[1] - b.anchor[1])
    .map(item => {
      const [x, y] = item.anchor;
      const share = byCode.get(item.code)?.share ?? 0;
      const style = spikeStyles(share);
      const left = String(x - SPIKE_WIDTH / 2);
      return `<g class="map-spike" data-code="${item.code}"><rect class="map-spike-up" x="${left}" y="${String(y - SPIKE_HEIGHT)}" width="${String(SPIKE_WIDTH)}" height="${String(SPIKE_HEIGHT)}" style="${style.up}"/><rect class="map-spike-down" x="${left}" y="${String(y)}" width="${String(SPIKE_WIDTH)}" height="${String(SPIKE_HEIGHT)}" style="${style.down}"/><ellipse class="map-spike-base" cx="${String(x)}" cy="${String(y)}" rx="${String(SPIKE_WIDTH / 2 + 2)}" ry="4"/></g>`;
    })
    .join("");
  const viewBox = `0 ${String(-MAP_TOP)} ${String(map.width)} ${String(map.height + MAP_TOP + MAP_BOTTOM)}`;
  return `<svg class="italy-map-svg" viewBox="${viewBox}" role="img" aria-label="${escapeHtml(model.aria)}" data-map-svg><g class="map-lands">${shapes}</g><g class="map-spikes">${spikes}</g></svg>`;
}

// La tabella dei dettagli: i 21 territori dal valore più alto.
export function mapTableRows(t: Translate, model: MapViewModel): string {
  return model.data
    .map(item => `<tr data-code="${item.code}"><th scope="row">${escapeHtml(shortName(t, item.name))}</th><td>${escapeHtml(item.label)}</td></tr>`)
    .join("");
}

// Le frasi della vista, per nome di data-lead.
export function mapTexts(
  t: Translate,
  locale: string,
  accounts: TerritorialAccountsSnapshot,
  view: MapView = "people"
): Readonly<Record<string, string>> | null {
  const model = mapView(t, locale, accounts, view);
  if (model === null) return null;
  return {
    "map-phone-value": model.figure,
    "map-phone-context": model.context,
    "map-lead": model.answer,
    "map-key": model.key,
    "map-scale": model.scale
  };
}
