// /mappa-italia, «Dove vivono gli italiani?»: il rilievo degli abitanti in quadrati di 1 km
// (src/site/population-relief.ts) e le frasi che lo accompagnano. Il lettore sceglie quale parte degli
// abitanti accendere (metà, tre quarti, nove su dieci) o i quadrati dove non risiede nessuno; la prima
// vista, la metà, è già nell'HTML.
//
// Una fonte sola: la griglia del censimento 2021 (population-grid.json). Le quote di territorio sono
// calcoli del portale: si sommano i quadrati dal più abitato, e il territorio è la terra emersa dei
// quadrati italiani. Foglia senza DOM: la leggono scripts/build-map.ts e src/site/map-page.ts.

import { assertNever, must } from "./errors.ts";
import { FRAME, fitView, projectColumn, type ReliefGrid, type ReliefView } from "./population-relief.ts";
import { rankBars } from "./rank-bars.ts";
import { widthStyle } from "./answer-bars.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { PopulationGridSnapshot, Translate } from "./types.ts";

export const MAP_FOCUSES = ["half", "threeQuarters", "nineTenths", "empty"] as const;
export type MapFocus = (typeof MAP_FOCUSES)[number];

export function isMapFocus(value: string | null | undefined): value is MapFocus {
  return MAP_FOCUSES.some(focus => focus === value);
}

// Quanti abitanti vale la colonna di riferimento accanto al disegno.
export const KEY_RESIDENTS = 10_000;

type Numbers = Pick<PopulationGridSnapshot, "year" | "totals" | "shares" | "empty">;

// La parte degli abitanti di una vista, null per i quadrati vuoti.
function residentShare(focus: MapFocus): number | null {
  switch (focus) {
    case "half":
      return 0.5;
    case "threeQuarters":
      return 0.75;
    case "nineTenths":
      return 0.9;
    case "empty":
      return null;
    default:
      return assertNever(focus, "vista della mappa");
  }
}

function shareRow(data: Numbers, focus: MapFocus): Numbers["shares"][number] | null {
  const share = residentShare(focus);
  return share === null
    ? null
    : must(
        data.shares.find(item => item.share === share),
        `la parte ${String(share)} degli abitanti`
      );
}

// Da quanti abitanti in su un quadrato si accende; null accende i quadrati vuoti.
export function focusThreshold(data: Numbers, focus: MapFocus): number | null {
  return shareRow(data, focus)?.threshold ?? null;
}

export function mapTexts(t: Translate, locale: string, data: Numbers, focus: MapFocus = "half"): Readonly<Record<string, string>> {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const percent = numberFormat(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const land = shareRow(data, focus)?.land ?? data.empty.land;
  const share = percent.format(land / data.totals.land);
  const area = integer.format(land);
  const total = integer.format(data.totals.land);
  const year = String(data.year);
  const [context, answer, legend] = ((): readonly [string, string, string] => {
    switch (focus) {
      case "half":
        return [
          t`del territorio italiano: qui, in blu, vive metà della popolazione (censimento ${year}).`,
          t`Metà della popolazione italiana vive in ${area} chilometri quadrati su ${total}: ${share} del territorio (censimento ${year}).`,
          t`In blu i chilometri quadrati più affollati: ci vive metà degli abitanti.`
        ];
      case "threeQuarters":
        return [
          t`del territorio, in blu: ci vivono tre abitanti su quattro (censimento ${year}).`,
          t`Tre abitanti su quattro vivono in ${area} chilometri quadrati su ${total}: ${share} del territorio (censimento ${year}).`,
          t`In blu i chilometri quadrati più affollati: ci vivono tre abitanti su quattro.`
        ];
      case "nineTenths":
        return [
          t`del territorio, in blu: ci vivono nove abitanti su dieci (censimento ${year}).`,
          t`Nove abitanti su dieci vivono in ${area} chilometri quadrati su ${total}: ${share} del territorio (censimento ${year}).`,
          t`In blu i chilometri quadrati più affollati: ci vivono nove abitanti su dieci.`
        ];
      case "empty":
        return [
          t`del territorio, in blu: non ci risiede nessuno (censimento ${year}).`,
          t`In ${area} chilometri quadrati su ${total} non risiede nessuno: ${share} del territorio (censimento ${year}).`,
          t`In blu i chilometri quadrati dove non vive nessuno.`
        ];
      default:
        return assertNever(focus, "vista della mappa");
    }
  })();
  return {
    "map-title": t`Dove vivono gli italiani?`,
    "map-phone-value": share,
    "map-phone-context": context,
    "map-lead": answer,
    "map-legend": legend,
    "map-key": t`Una colonna alta così: ${integer.format(KEY_RESIDENTS)} abitanti in un chilometro quadrato`,
    "map-people-value": numberFormat(locale, { style: "percent" }).format(residentShare(focus) ?? 0),
    "map-land-value": share
  };
}

// Le due barre sotto la scelta: quanti abitanti sono in blu e quanto territorio, sulla stessa scala di 100.
export function mapWidths(data: Numbers, focus: MapFocus = "half"): Readonly<Record<string, string>> {
  const land = shareRow(data, focus)?.land ?? data.empty.land;
  return {
    "map-people-fill": widthStyle((residentShare(focus) ?? 0) * 100),
    "map-land-fill": widthStyle(Math.round((land / data.totals.land) * 1000) / 10)
  };
}

// --- Le città ------------------------------------------------------------------------------------------

// Il municipio, in chilometri della griglia (EPSG:3035): serve solo a dire quale quadrato è vicino a quale
// città. `label` sono i nomi scritti sulla mappa, scelti lontani fra loro perché non si coprano.
export const CITIES = [
  { name: "Roma", east: 4528, north: 2091, label: true },
  { name: "Milano", east: 4258, north: 2484, label: true },
  { name: "Napoli", east: 4682, north: 1983, label: true },
  { name: "Torino", east: 4139, north: 2443, label: true },
  { name: "Palermo", east: 4618, north: 1677, label: true },
  { name: "Genova", east: 4237, north: 2367, label: false },
  { name: "Bologna", east: 4428, north: 2377, label: false },
  { name: "Firenze", east: 4422, north: 2296, label: false },
  { name: "Bari", east: 4900, north: 2028, label: true },
  { name: "Catania", east: 4774, north: 1619, label: false },
  { name: "Venezia", east: 4502, north: 2484, label: false },
  { name: "Cagliari", east: 4245, north: 1793, label: true },
  { name: "Trieste", east: 4616, north: 2512, label: true },
  { name: "Bolzano", east: 4425, north: 2599, label: true }
] as const;
type City = (typeof CITIES)[number];
export type CityName = City["name"];

// I nomi scritti per intero, così l'inglese ha i suoi.
export function cityName(t: Translate, name: CityName): string {
  switch (name) {
    case "Roma":
      return t`Roma`;
    case "Milano":
      return t`Milano`;
    case "Napoli":
      return t`Napoli`;
    case "Torino":
      return t`Torino`;
    case "Palermo":
      return t`Palermo`;
    case "Genova":
      return t`Genova`;
    case "Bologna":
      return t`Bologna`;
    case "Firenze":
      return t`Firenze`;
    case "Bari":
      return t`Bari`;
    case "Catania":
      return t`Catania`;
    case "Venezia":
      return t`Venezia`;
    case "Cagliari":
      return t`Cagliari`;
    case "Trieste":
      return t`Trieste`;
    case "Bolzano":
      return t`Bolzano`;
    default:
      return assertNever(name, "città della mappa");
  }
}

// Entro quanti chilometri dal municipio un quadrato si dice della città.
export const CITY_RADIUS = 8;

export interface CityPeak {
  readonly city: City;
  readonly column: number;
  readonly line: number;
  readonly residents: number;
}

// Il quadrato più abitato entro CITY_RADIUS dal centro di ogni città, dalla città con il più alto.
export function cityPeaks(grid: ReliefGrid): readonly CityPeak[] {
  return CITIES.map((city): CityPeak => {
    let best = { column: 0, line: 0, residents: -1 };
    for (let line = grid.north - city.north - CITY_RADIUS; line <= grid.north - city.north + CITY_RADIUS; line += 1)
      for (let column = city.east - grid.east - CITY_RADIUS; column <= city.east - grid.east + CITY_RADIUS; column += 1) {
        const distance = Math.hypot(column + grid.east - city.east, grid.north - line - city.north);
        const residents = grid.cells[line * grid.width + column] ?? -1;
        if (distance <= CITY_RADIUS && residents > best.residents) best = { column, line, residents };
      }
    return { city, ...best };
  }).sort((a, b) => b.residents - a.residents);
}

// Il quadrato toccato, in parole: quanti ci risiedono e, se c'è, la città vicina.
export function touchedText(t: Translate, locale: string, grid: ReliefGrid, index: number): string {
  const column = index % grid.width;
  const line = (index - column) / grid.width;
  const residents = grid.cells[index] ?? 0;
  const [near] = CITIES.map(city => ({ city, distance: Math.hypot(column + grid.east - city.east, grid.north - line - city.north) })).sort(
    (a, b) => a.distance - b.distance
  );
  const people = residents === 1 ? t`1 abitante` : t`${numberFormat(locale, { maximumFractionDigits: 0 }).format(residents)} abitanti`;
  return near !== undefined && near.distance <= CITY_RADIUS
    ? t`In questo chilometro quadrato vicino a ${cityName(t, near.city.name)}: ${people}.`
    : t`In questo chilometro quadrato: ${people}.`;
}

// --- Sopra e sotto il disegno --------------------------------------------------------------------------

const percentOf = (value: number, whole: number): string => `${String(Math.round((value / whole) * 1000) / 10)}%`;

// L'altezza della colonna di tanti abitanti, in centesimi della larghezza del riquadro (cqw).
const columnHeight = (view: ReliefView, residents: number): string => `${String(Math.round((residents * view.lift * 10_000) / view.width) / 100)}cqw`;

// Quanto sale il nome sopra il suo comune nelle viste in euro, in parti della larghezza del riquadro.
const MONEY_LABEL_RAISE = 0.04;

// La posizione dei nomi, in % del riquadro: sopra la cima del quadrato più abitato della città. `stem` è il
// filo che dal nome scende lungo la colonna fino a terra, e dice di chi è il nome. Nelle viste in euro
// (`drawn`) la cima è quella del comune, e il nome sta un poco più su: lì le colonne vicine sono alte
// quasi uguali e ne coprirebbero la base.
export function labelPlaces(
  grid: ReliefGrid,
  view: ReliefView,
  drawn: ReliefGrid = grid
): readonly { readonly name: CityName; readonly left: string; readonly top: string; readonly stem: string }[] {
  return cityPeaks(grid)
    .filter(peak => peak.city.label)
    .map(peak => {
      const tall = Math.max(0, drawn.cells[peak.line * grid.width + peak.column] ?? 0);
      const raised = drawn === grid ? 0 : view.width * MONEY_LABEL_RAISE;
      const { x, y } = projectColumn(view, peak.column, peak.line, tall);
      const stem = raised === 0 ? columnHeight(view, tall) : `${String(MONEY_LABEL_RAISE * 100)}cqw`;
      return { name: peak.city.name, left: percentOf(x, view.width), top: percentOf(y - raised, view.height), stem };
    });
}

export function keyHeight(view: ReliefView, value = KEY_RESIDENTS): string {
  return columnHeight(view, value);
}

export function mapLabels(t: Translate, grid: ReliefGrid): string {
  return labelPlaces(grid, fitView(grid, 0, FRAME, FRAME))
    .map(
      place => `<span data-city="${place.name}" style="left:${place.left};top:${place.top};--stem:${place.stem}">${escapeHtml(cityName(t, place.name))}</span>`
    )
    .join("");
}

// La seconda domanda: il chilometro quadrato più abitato di ogni città, su una scala da zero.
export function cityTexts(t: Translate, locale: string, data: Numbers, grid: ReliefGrid): Readonly<Record<string, string>> {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const top = must(cityPeaks(grid)[0], "la città con il quadrato più abitato");
  // La frase dice «d'Italia»: vale solo se nessun quadrato lontano dalle città elencate è più abitato.
  if (top.residents !== grid.highest) throw new RangeError("il quadrato più abitato d'Italia non è vicino a una città elencata");
  return {
    "map-city-label": t`Il chilometro quadrato più abitato d’Italia è a ${cityName(t, top.city.name)}. Residenti:`,
    "map-city-value": integer.format(top.residents),
    "map-city-context": t`La densità media in Italia è di ${integer.format(data.totals.residents / data.totals.land)} abitanti per km².`
  };
}

export function cityRows(t: Translate, locale: string, grid: ReliefGrid): string {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const peaks = cityPeaks(grid);
  const bars = must(rankBars(peaks.map(peak => peak.residents)), "le barre delle città");
  return peaks
    .map((peak, index) => {
      const bar = must(bars.rows[index], "la barra della città");
      return `<li class="rank-bar${index === 0 ? " is-answer" : ""}"><span class="rank-bar-name">${escapeHtml(cityName(t, peak.city.name))}</span><span class="rank-bar-track" aria-hidden="true"><span style="width:${widthStyle(bar.offset)}"></span><span class="rank-bar-fill" style="width:${widthStyle(bar.width)}"></span></span><span class="rank-bar-value">${integer.format(peak.residents)}</span></li>`;
    })
    .join("");
}
