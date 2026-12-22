// /mappa-italia, «Dove vivono gli italiani?»: il rilievo degli abitanti in quadrati di 1 km
// (src/site/population-relief.ts) e le frasi che lo accompagnano. Un cursore dice quanti abitanti su dieci
// colorare, dai quadrati più affollati; con tutti e dieci il grigio è il territorio disabitato. La prima
// vista, cinque su dieci, è già nell'HTML; la risposta della pagina segue il cursore.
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

// Quanti abitanti su dieci sono in blu.
export const FIRST_TENTHS = 5;
const ALL_TENTHS = 10;

export function tenthsFrom(value: string | null): number {
  const tenths = Number(value);
  return Number.isInteger(tenths) && tenths >= 1 && tenths <= ALL_TENTHS ? tenths : FIRST_TENTHS;
}

// Quanti abitanti vale la colonna di riferimento accanto al disegno.
export const KEY_RESIDENTS = 10_000;

type Numbers = Pick<PopulationGridSnapshot, "year" | "totals" | "shares">;

function shareRow(data: Numbers, tenths: number): Numbers["shares"][number] {
  return must(
    data.shares.find(item => Math.round(item.share * ALL_TENTHS) === tenths),
    `${String(tenths)} abitanti su dieci`
  );
}

// Da quanti abitanti in su un quadrato è in blu.
export function tenthsThreshold(data: Numbers, tenths: number): number {
  return shareRow(data, tenths).threshold;
}

const landShare = (locale: string, data: Numbers, tenths: number): string =>
  numberFormat(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(shareRow(data, tenths).land / data.totals.land);

// La frase sotto la mappa, che cambia con il cursore e fa da legenda.
export function blueText(t: Translate, locale: string, data: Numbers, tenths: number): string {
  const share = landShare(locale, data, tenths);
  // Il resto degli abitanti vive nel grigio: la frase dice anche quello, o il grigio sembrerebbe vuoto.
  switch (tenths) {
    case 1:
      return t`1 abitante su 10 vive nel blu: ${share} del territorio. Gli altri 9 vivono nel grigio.`;
    case ALL_TENTHS - 1:
      return t`9 abitanti su 10 vivono nel blu: ${share} del territorio. L’altro vive nel grigio.`;
    case ALL_TENTHS:
      return t`Tutti gli abitanti vivono nel blu: ${share} del territorio. Nel grigio non vive nessuno.`;
    default:
      return t`${tenths} abitanti su 10 vivono nel blu: ${share} del territorio. Gli altri ${ALL_TENTHS - tenths} vivono nel grigio.`;
  }
}

export function mapTexts(t: Translate, locale: string, data: Numbers, tenths: number = FIRST_TENTHS): Readonly<Record<string, string>> {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const share = landShare(locale, data, tenths);
  const area = integer.format(shareRow(data, tenths).land);
  const total = integer.format(data.totals.land);
  const year = String(data.year);
  const [context, answer] = ((): readonly [string, string] => {
    switch (tenths) {
      case 1:
        return [
          t`del territorio italiano: qui vive 1 abitante su 10 (censimento ${year}).`,
          t`1 abitante su 10 vive in ${area} chilometri quadrati su ${total}: ${share} del territorio (censimento ${year}).`
        ];
      case FIRST_TENTHS:
        return [
          t`del territorio italiano: qui vive metà della popolazione (censimento ${year}).`,
          t`Metà della popolazione italiana vive in ${area} chilometri quadrati su ${total}: ${share} del territorio (censimento ${year}).`
        ];
      case ALL_TENTHS:
        return [
          t`del territorio italiano: qui vivono tutti gli abitanti (censimento ${year}).`,
          t`Tutti gli abitanti vivono in ${area} chilometri quadrati su ${total}: ${share} del territorio (censimento ${year}).`
        ];
      default:
        return [
          t`del territorio italiano: qui vivono ${tenths} abitanti su 10 (censimento ${year}).`,
          t`${tenths} abitanti su 10 vivono in ${area} chilometri quadrati su ${total}: ${share} del territorio (censimento ${year}).`
        ];
    }
  })();
  return {
    "map-title": t`Dove vivono gli italiani?`,
    "map-phone-value": share,
    "map-phone-context": context,
    "map-lead": answer,
    "map-legend": blueText(t, locale, data, tenths),
    "map-key": t`Una colonna alta così: ${integer.format(KEY_RESIDENTS)} abitanti in un chilometro quadrato`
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
  const density = integer.format(data.totals.residents / data.totals.land);
  return {
    "map-city-label": t`Il chilometro quadrato più abitato d’Italia è a ${cityName(t, top.city.name)}. Residenti:`,
    "map-city-value": integer.format(top.residents),
    // Anche nel titolo per i risultati di ricerca.
    "map-density-value": density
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
