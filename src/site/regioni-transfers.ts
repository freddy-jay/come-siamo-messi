// La quinta domanda di /regioni, «Quali comuni vivono soprattutto di soldi di Stato e regioni?»: quanti comuni
// hanno avuto da altri enti pubblici più di metà degli incassi per funzionare (titoli 1, 2 e 3 di SIOPE), una mappa
// in quattro passi e una lente sul territorio scelto. L'immagine la scrive scripts/build-relief-images.ts, i conti
// li fa scripts/sync-comuni.ts (transferBand in src/site/comuni-size.ts). Foglia senza DOM.

import { widthStyle } from "./answer-bars.ts";
import type { CardTable } from "./card-table.ts";
import { shortName } from "./regioni-model.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { ComuniTransfersSnapshot, TerritorialAccountsSnapshot, TransferTerritory, Translate } from "./types.ts";

export interface RegionsData {
  readonly accounts: TerritorialAccountsSnapshot;
  readonly transfers: ComuniTransfersSnapshot;
}

const share = (row: TransferTerritory): number => row.over / row.comuni;

// Dove guarda la lente: il territorio scelto, o quello con la parte più alta finché nessuno sceglie.
export function lensTerritory(data: ComuniTransfersSnapshot, chosen: string | null): TransferTerritory | null {
  const highest = [...data.territories].sort((a, b) => share(b) - share(a))[0] ?? null;
  return data.territories.find(row => row.code === chosen) ?? highest;
}

// I quattro passi su 100 comuni: i due blu fanno la cifra della risposta, i due grigi il resto fino a 100.
function bandsOf100({ bands, count, over }: ComuniTransfersSnapshot): readonly [number, number, number, number] {
  const share = (value: number): number => Math.round((100 * value) / count);
  const [first, third] = [share(bands[0]), share(bands[2])];
  return [first, 100 - share(over) - first, third, share(over) - third];
}

export function transfersTexts(t: Translate, locale: string, data: ComuniTransfersSnapshot): Readonly<Record<string, string>> {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  return {
    "regions-transfers-label": t`Comuni che nel ${data.year} hanno avuto da Stato, regioni e altri enti pubblici più di metà dei soldi per le spese di tutti i giorni`,
    "regions-transfers-value": t`${integer.format(Math.round((100 * data.over) / data.count))} comuni su 100`,
    "regions-transfers-method": t`Nel ${data.year} sono ${integer.format(data.over)} comuni su ${integer.format(data.count)}. Contando fra i soldi propri il fondo di solidarietà comunale, che lo Stato distribuisce fra i comuni e che in parte viene dalla loro IMU, sarebbero ${integer.format(data.overWithoutFund)}. Per ${integer.format(data.unknown)} comuni gli incassi ancora da classificare basterebbero a cambiare la risposta: sulla mappa hanno il colore dello sfondo, e contano nel totale ma non fra quelli oltre la metà.`,
    ...Object.fromEntries(bandsOf100(data).map((share, index) => [`regions-band-${String(index + 1)}-count`, t`${integer.format(share)} comuni su 100`]))
  };
}

// Dal computer ogni passo della legenda è una barra: quanti comuni, in rapporto al passo che ne ha di più.
export function transfersWidths(data: ComuniTransfersSnapshot): Readonly<Record<string, string>> {
  const most = Math.max(...data.bands);
  return Object.fromEntries(data.bands.map((count, index) => [`regions-band-${String(index + 1)}-width`, widthStyle((100 * count) / most)]));
}

// La mappa è larga 994 quadrati di un chilometro e alta 1.280; la lente sta sull'Adriatico, il mare più largo.
const RATIO = 1280 / 994;
const LENS = { x: 77, y: 30, radius: 22 } as const;
// Quanto della lente riempie il territorio.
const FILL = 0.94;

const percent = (value: number): string => `${value.toFixed(2)}%`;

// Il cerchio sul territorio, la linea e la lente con la stessa mappa ingrandita. Le misure sono in per cento della
// larghezza della mappa; in altezza si dividono per la forma della mappa.
export function lensMarkup(t: Translate, locale: string, data: RegionsData, chosen: string | null): string {
  const row = lensTerritory(data.transfers, chosen);
  const region = data.accounts.regions.find(item => item.code === row?.code);
  if (row === null || region === undefined) return "";
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const [left, top, size] = row.view;
  const radius = size / 2;
  const [x, y] = [left, top * RATIO];
  const [dx, dy] = [LENS.x - x, LENS.y - y];
  const distance = Math.hypot(dx, dy);
  const long = distance - radius - LENS.radius;
  const line =
    long <= 0
      ? ""
      : `<span class="lens-line" style="left:${percent(x + (dx * radius) / distance)};top:${percent((y + (dy * radius) / distance) / RATIO)};width:${percent(long)};transform:rotate(${((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1)}deg)"></span>`;
  const zoom = (100 * 100 * FILL) / size;
  return `<span class="lens-ring" style="left:${percent(x)};top:${percent(top)};width:${percent(size)}"></span>${line}<span class="lens"><span class="lens-map" style="left:${percent(50 - (left * zoom) / 100)};top:${percent(50 - (top * RATIO * zoom) / 100)};width:${percent(zoom)}"></span></span><span class="lens-name"><b>${escapeHtml(shortName(t, region.name))}</b>${escapeHtml(t`${integer.format(row.over)} comuni su ${integer.format(row.comuni)} in blu`)}</span>`;
}

export function transfersTable(t: Translate, locale: string, data: RegionsData): CardTable {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const names = new Map(data.accounts.regions.map(region => [region.code, shortName(t, region.name)]));
  return {
    caption: t`Comuni che nel ${data.transfers.year} hanno avuto da altri enti pubblici più di metà degli incassi dei titoli 1, 2 e 3, per territorio. Calcoli del portale su SIOPE.`,
    head: [t`Territorio`, t`Oltre la metà`, t`Su 100`],
    rows: [...data.transfers.territories]
      .sort((a, b) => share(b) - share(a))
      .map(row => [names.get(row.code) ?? row.code, t`${integer.format(row.over)} su ${integer.format(row.comuni)}`, one.format(100 * share(row))])
  };
}
