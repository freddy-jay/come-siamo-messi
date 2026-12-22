// /italiani-nel-mondo, «Quanti italiani vivono all'estero?»: i cerchi sulla carta (src/site/bubble-map.ts),
// anche per una regione sola, e le frasi delle quattro domande. Una fonte sola, ISTAT
// (scripts/sync-italians-abroad.ts); le quote su 100 sono divisioni del portale.
//
// Sono cittadini italiani residenti all'estero, non emigrati: sette su dieci all'estero ci sono nati. La
// pagina dice «cittadini» e lo mostra nella seconda domanda. Foglia senza DOM: la leggono
// scripts/build-abroad.ts, scripts/build-leads.ts e src/site/abroad-page.ts.

import { widthStyle } from "./answer-bars.ts";
import { type Bubble, bubbleMap, type BubblePlace, EUROPE_WINDOW, MAP_HEIGHT, MAP_WIDTH, WORLD_WINDOW } from "./bubble-map.ts";
import type { CardTable } from "./card-table.ts";
import { countryName } from "./country-name.ts";
import type { CsvFile } from "./csv.ts";
import { must } from "./errors.ts";
import { apportion, gridWidths } from "./people-rows.ts";
import { rankBars } from "./rank-bars.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { AbroadCountry, ItaliansAbroadSnapshot, Translate } from "./types.ts";

// La regione scelta come indice in data.regions; null vuol dire tutta Italia.
export type RegionPick = number | null;

const integerFormat = (locale: string): ReturnType<typeof numberFormat> => numberFormat(locale, { maximumFractionDigits: 0 });

// ISTAT scrive due regioni in due lingue: qui basta il nome italiano.
export function regionNames(data: ItaliansAbroadSnapshot): readonly string[] {
  return data.regions.map(name => name.split("/")[0] ?? name);
}

export function regionPick(data: ItaliansAbroadSnapshot, asked: string | null): RegionPick {
  const index = regionNames(data).findIndex(name => name === asked);
  return index === -1 ? null : index;
}

function residents(country: AbroadCountry, region: RegionPick): number {
  return region === null ? country[4] : (country[5][region] ?? 0);
}

// I paesi di una regione, o di tutta Italia, dal più numeroso; con la vista da vicino solo quelli d'Europa.
export function rankCountries(
  data: ItaliansAbroadSnapshot,
  region: RegionPick,
  view: AbroadView = "world"
): readonly { readonly iso: string; readonly people: number }[] {
  return data.countries
    .filter(country => view === "world" || country[1] === 1)
    .map(country => ({ iso: country[0], people: residents(country, region) }))
    .filter(country => country.people > 0)
    .sort((a, b) => b.people - a.people || a.iso.localeCompare(b.iso));
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

function europeShare(data: ItaliansAbroadSnapshot, region: RegionPick): number {
  const total = sum(data.countries.map(country => residents(country, region)));
  return Math.round((sum(data.countries.filter(country => country[1] === 1).map(country => residents(country, region))) / total) * 100);
}

// --- I cerchi sulla carta ------------------------------------------------------------------------------

// Le due viste della carta: il mondo, con l'Europa in un cerchio solo, e i paesi d'Europa da vicino.
export type AbroadView = "world" | "europe";
export const ABROAD_VIEWS = ["world", "europe"] as const satisfies readonly AbroadView[];
export const EUROPE_BUBBLE = "europa";

export function abroadView(asked: string | null): AbroadView {
  return asked === EUROPE_BUBBLE ? "europe" : "world";
}

const EUROPE_CENTRE = [9, 49] as const;
// Dove il punto di Eurostat cade fuori dalla vista da vicino: la Norvegia a Bergen, la Russia a Mosca.
const EUROPE_PLACES: Readonly<Record<string, readonly [number, number]>> = { NO: [7.5, 60.8], RU: [37.6, 55.8] };
const FILL: Readonly<Record<AbroadView, number>> = { world: 0.1, europe: 0.15 };

// La larghezza a cui i nomi devono starci, in pixel: il telefono da 390 e, per i nomi in più, una scheda
// larga (.world-map in public/styles.css ha la stessa soglia).
const PHONE_SIDE = 350;
const WIDE_SIDE = 560;
const LETTER = 6.8;
// Dentro un cerchio la parola può arrivare quasi al bordo.
const TIGHT_LETTER = 6;
const LINE = 16;
const MOST_NAMES = 26;
// I primi paesi hanno sempre il loro nome, se non copre un cerchio più grande di un puntino.
const FIRST_NAMES = 6;
const SPECK = 8;

// Accanto al cerchio, nell'ordine in cui si prova.
type Beside = "right" | "left" | "below" | "above";
// In Europa sopra e sotto un cerchio c'è quasi sempre un altro paese: il nome si leggerebbe come il suo.
const BESIDE: Readonly<Record<AbroadView, readonly Beside[]>> = { world: ["right", "left", "below", "above"], europe: ["right", "left"] };

export interface BubbleMark {
  readonly iso: string;
  readonly left: string;
  readonly top: string;
  readonly size: string;
  // Il nome e la cifra, vuoti dove non ci stanno; `wide` se ci stanno solo su una scheda larga.
  readonly name: string;
  readonly figure: string;
  readonly wide: boolean;
  // Il nome ci sta anche sul telefono, la cifra solo su una scheda larga.
  readonly figureWide: boolean;
  // Il nome dentro il cerchio o accanto.
  readonly side: "in" | Beside;
}

const percent = (value: number, whole: number): string => `${String(Math.round((value / whole) * 10_000) / 100)}%`;

// Un testo sta in un cerchio se la sua parola più lunga e le sue righe stanno nel quadrato inscritto o quasi.
function fits(radius: number, width: number, lines: readonly string[]): boolean {
  const across = (radius * 2 * width) / MAP_WIDTH;
  const longest = Math.max(...lines.map(line => line.length)) * TIGHT_LETTER;
  return Math.hypot(longest, lines.length * 14) <= across;
}

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

function besideBox(bubble: Bubble, name: string, side: Beside, width: number): Box {
  const unit = MAP_WIDTH / width;
  const long = (name.length * LETTER + 6) * unit;
  const high = LINE * unit;
  const left = { right: bubble.x + bubble.radius, left: bubble.x - bubble.radius - long, below: bubble.x - long / 2, above: bubble.x - long / 2 }[side];
  const top = { right: bubble.y - high / 2, left: bubble.y - high / 2, below: bubble.y + bubble.radius, above: bubble.y - bubble.radius - high }[side];
  return { left, right: left + long, top, bottom: top + high };
}

function isFree(box: Box, own: Bubble, bubbles: readonly Bubble[], taken: readonly Box[], speck: number): boolean {
  if (box.left < 0 || box.right > MAP_WIDTH || box.top < 0 || box.bottom > MAP_HEIGHT) return false;
  if (taken.some(other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)) return false;
  return bubbles.every(bubble => {
    if (bubble === own || bubble.radius < speck) return true;
    const dx = bubble.x - Math.min(box.right, Math.max(box.left, bubble.x));
    const dy = bubble.y - Math.min(box.bottom, Math.max(box.top, bubble.y));
    return Math.hypot(dx, dy) >= bubble.radius;
  });
}

type Named = Pick<BubbleMark, "side" | "wide">;

// Dove va il nome di ogni cerchio, dal più grande: dentro se ci sta, se no accanto dove non copre nulla.
// Prima i nomi che stanno anche su un telefono, poi quelli che entrano su una scheda larga.
function placeNames(bubbles: readonly Bubble[], names: ReadonlyMap<string, string>, sides: readonly Beside[]): ReadonlyMap<string, Named> {
  const placed = new Map<string, Named>();
  const ranked = [...bubbles].sort((a, b) => b.radius - a.radius).slice(0, MOST_NAMES);
  const beside: { readonly bubble: Bubble; readonly side: Beside }[] = [];
  for (const width of [PHONE_SIDE, WIDE_SIDE])
    for (const [rank, bubble] of ranked.entries()) {
      if (placed.has(bubble.id)) continue;
      const name = names.get(bubble.id) ?? "";
      const wide = width === WIDE_SIDE;
      if (fits(bubble.radius, width, name.split(" "))) {
        placed.set(bubble.id, { side: "in", wide });
        continue;
      }
      const taken = beside.map(other => besideBox(other.bubble, names.get(other.bubble.id) ?? "", other.side, width));
      const free = (speck: number): Beside | undefined => sides.find(option => isFree(besideBox(bubble, name, option, width), bubble, bubbles, taken, speck));
      const side = free(0) ?? (rank < FIRST_NAMES ? free(SPECK) : undefined);
      if (side === undefined) continue;
      placed.set(bubble.id, { side, wide });
      beside.push({ bubble, side });
    }
  return placed;
}

function viewPlaces(data: ItaliansAbroadSnapshot, region: RegionPick, view: AbroadView): readonly BubblePlace[] {
  const places = data.countries
    .filter(country => (country[1] === 1) === (view === "europe"))
    .map((country): BubblePlace => {
      const [longitude, latitude] = (view === "europe" ? EUROPE_PLACES[country[0]] : undefined) ?? [country[2], country[3]];
      return { id: country[0], longitude, latitude, value: residents(country, region) };
    });
  if (view === "europe") return places;
  const [longitude, latitude] = EUROPE_CENTRE;
  const value = sum(data.countries.filter(country => country[1] === 1).map(country => residents(country, region)));
  return [...places, { id: EUROPE_BUBBLE, longitude, latitude, value }];
}

export function bubbleMarks(t: Translate, locale: string, data: ItaliansAbroadSnapshot, region: RegionPick, view: AbroadView): readonly BubbleMark[] {
  const integer = integerFormat(locale);
  const places = viewPlaces(data, region, view);
  const values = new Map(places.map(place => [place.id, place.value]));
  // «Stati Uniti» su un telefono finirebbe sopra l'Europa: sulla carta la sigla, il nome intero nella lettura.
  const label = (id: string): string => (id === EUROPE_BUBBLE ? t`Europa` : id === "US" ? "USA" : countryName(locale, id));
  const names = new Map(places.map(place => [place.id, label(place.id)]));
  const bubbles = bubbleMap(places, view === "europe" ? EUROPE_WINDOW : WORLD_WINDOW, FILL[view]);
  const placed = placeNames(bubbles, names, BESIDE[view]);
  return bubbles.map(({ id, x, y, radius }) => {
    const spot = placed.get(id);
    const name = names.get(id) ?? "";
    const figure = integer.format(values.get(id) ?? 0);
    const lines = [...name.split(" "), figure];
    return {
      iso: id,
      left: percent(x, MAP_WIDTH),
      top: percent(y, MAP_HEIGHT),
      size: percent(radius * 2, MAP_WIDTH),
      name: spot === undefined ? "" : name,
      figure: spot?.side === "in" && fits(radius, WIDE_SIDE, lines) ? figure : "",
      figureWide: !fits(radius, PHONE_SIDE, lines),
      wide: spot?.wide ?? false,
      side: spot?.side ?? "in"
    };
  });
}

export function bubbleLabel(mark: BubbleMark): string {
  return mark.name === ""
    ? ""
    : `<b>${escapeHtml(mark.name)}</b>${mark.figure === "" ? "" : `<small${mark.figureWide ? ` class="is-wide"` : ""}>${mark.figure}</small>`}`;
}

export function bubbleClass(mark: BubbleMark, view: AbroadView): string {
  const europe = view === "europe" || mark.iso === EUROPE_BUBBLE;
  return `bubble${europe ? " is-europe" : ""}${mark.wide ? " is-wide" : ""}${mark.side === "in" ? "" : ` is-beside is-${mark.side}`}`;
}

export function worldMarkup(t: Translate, locale: string, data: ItaliansAbroadSnapshot): string {
  const { left, top, zoom } = EUROPE_WINDOW;
  const place = `--zoom:${zoom.toFixed(3)};--zoom-left:${percent(left, MAP_WIDTH)};--zoom-top:${percent(top, MAP_HEIGHT)}`;
  const layers = ABROAD_VIEWS.map(
    view =>
      `<div class="world-layer is-${view}" data-layer="${view}">${bubbleMarks(t, locale, data, null, view)
        .map(
          mark =>
            `<span class="${bubbleClass(mark, view)}" data-country="${mark.iso}" style="left:${mark.left};top:${mark.top};width:${mark.size}">${bubbleLabel(mark)}</span>`
        )
        .join("")}</div>`
  );
  return `<div class="world-stage" style="${place}"><svg class="world-land" viewBox="0 0 ${String(MAP_WIDTH)} ${String(MAP_HEIGHT)}" aria-hidden="true"><use href="/mondo.svg#terre"/><use class="is-italy" href="/mondo.svg#italia"/></svg>${layers.join("")}</div>`;
}

export function regionOptions(t: Translate, data: ItaliansAbroadSnapshot): string {
  return `<option value="" selected>${escapeHtml(t`Tutta Italia`)}</option>${[...regionNames(data)]
    .sort((a, b) => a.localeCompare(b, "it"))
    .map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
    .join("")}`;
}

// --- Le frasi ------------------------------------------------------------------------------------------

// Che cosa sono i cerchi della vista scelta. Fra le due viste la scala cambia: la frase lo dice.
export function abroadKey(t: Translate, data: ItaliansAbroadSnapshot, region: RegionPick, view: AbroadView): string {
  if (view === "europe") return t`Un cerchio per ogni paese d’Europa, più grande dove ci sono più cittadini italiani. La scala non è quella del mondo.`;
  return t`I cerchi sono più grandi dove ci sono più cittadini italiani. L’Europa è un cerchio solo: ${String(europeShare(data, region))} su 100.`;
}

export function pickTexts(t: Translate, locale: string, data: ItaliansAbroadSnapshot, region: RegionPick, view: AbroadView): Readonly<Record<string, string>> {
  const integer = integerFormat(locale);
  if (view === "europe") {
    const first = must(rankCountries(data, region, view)[0], "il paese d'Europa con più italiani");
    const country = countryName(locale, first.iso);
    const people = integer.format(first.people);
    const pick =
      region === null
        ? t`Il paese d’Europa con più italiani: ${country}, ${people}.`
        : t`${must(regionNames(data)[region], "la regione scelta")}. Il paese d’Europa con più persone: ${country}, ${people}.`;
    return { "abroad-pick": pick, "abroad-key": abroadKey(t, data, region, view) };
  }
  const first = must(rankCountries(data, region)[0], "il paese con più italiani");
  const people = integer.format(first.people);
  const country = countryName(locale, first.iso);
  if (region === null)
    return {
      "abroad-pick": t`Il paese con più italiani: ${country}, ${people}.`,
      "abroad-key": abroadKey(t, data, null, view)
    };
  const all = integer.format(sum(data.countries.map(item => residents(item, region))));
  const name = must(regionNames(data)[region], "la regione scelta");
  return {
    "abroad-pick": t`${name}: ${all} cittadini all’estero. Il paese con più persone: ${country}, ${people}.`,
    "abroad-key": abroadKey(t, data, region, view)
  };
}

export function touchedCountryText(t: Translate, locale: string, data: ItaliansAbroadSnapshot, region: RegionPick, iso: string): string {
  const country = must(
    data.countries.find(item => item[0] === iso),
    "il paese toccato"
  );
  const people = integerFormat(locale).format(residents(country, region));
  return region === null
    ? t`${countryName(locale, iso)}: ${people} cittadini italiani.`
    : t`${countryName(locale, iso)}: ${people} cittadini, regione ${must(regionNames(data)[region], "la regione scelta")}.`;
}

function rankRegions(data: ItaliansAbroadSnapshot): readonly { readonly name: string; readonly people: number }[] {
  return regionNames(data)
    .map((name, index) => ({ name, people: sum(data.countries.map(country => residents(country, index))) }))
    .sort((a, b) => b.people - a.people);
}

function bornPerHundred(data: ItaliansAbroadSnapshot): readonly [number, number] {
  const italy = (data.born.italy / (data.born.italy + data.born.abroad)) * 100;
  return [italy, 100 - italy];
}

export function abroadTexts(t: Translate, locale: string, data: ItaliansAbroadSnapshot): Readonly<Record<string, string>> {
  const integer = integerFormat(locale);
  const total = integer.format(data.total);
  const year = String(data.year);
  const europe = String(europeShare(data, null));
  const [italy, abroad] = bornPerHundred(data).map(value => String(Math.round(value)));
  const top = must(rankRegions(data)[0], "la regione con più cittadini all'estero");
  const [first, second] = rankCountries(data, null);
  return {
    "abroad-phone-value": total,
    "abroad-phone-context": t`cittadini italiani residenti all’estero alla fine del ${year} (dato provvisorio).`,
    "abroad-lead": t`Alla fine del ${year} i cittadini italiani residenti all’estero sono ${total} (dato provvisorio), ${europe} su 100 in Europa. I primi paesi: ${countryName(locale, must(first, "il primo paese").iso)} e ${countryName(locale, must(second, "il secondo paese").iso)}.`,
    ...pickTexts(t, locale, data, null, "world"),
    "abroad-born-label": t`Su 100 cittadini italiani all’estero, sono nati in Italia`,
    "abroad-born-value": italy ?? "",
    "abroad-born-context": t`Gli altri ${abroad ?? ""} sono nati all’estero.`,
    "abroad-born-italy": italy ?? "",
    "abroad-born-abroad": abroad ?? "",
    "abroad-region-label": t`La regione con più cittadini all’estero: ${top.name}, al 1° gennaio ${year}`,
    "abroad-region-value": integer.format(top.people),
    "abroad-flow-label": t`Nel ${year} si sono trasferiti dall’Italia all’estero (dato provvisorio)`,
    "abroad-flow-value": integer.format(data.left),
    "abroad-flow-context": t`Nello stesso anno sono tornati in ${integer.format(data.returned)}.`,
    "abroad-flow-left": integer.format(data.left),
    "abroad-flow-returned": integer.format(data.returned)
  };
}

export function abroadWidths(data: ItaliansAbroadSnapshot): Readonly<Record<string, string>> {
  const counts = must(apportion(bornPerHundred(data)), "le cento persone");
  return {
    ...must(gridWidths("abroad-born", counts), "la griglia delle cento persone"),
    "abroad-flow-returned": widthStyle(Math.round((data.returned / data.left) * 1000) / 10)
  };
}

export function regionRows(locale: string, data: ItaliansAbroadSnapshot): string {
  const integer = integerFormat(locale);
  const regions = rankRegions(data);
  const bars = must(rankBars(regions.map(region => region.people)), "le barre delle regioni");
  return regions
    .map((region, index) => {
      const bar = must(bars.rows[index], "la barra della regione");
      return `<li class="rank-bar${index === 0 ? " is-answer" : ""}"><span class="rank-bar-name">${escapeHtml(region.name)}</span><span class="rank-bar-track" aria-hidden="true"><span style="width:${widthStyle(bar.offset)}"></span><span class="rank-bar-fill" style="width:${widthStyle(bar.width)}"></span></span><span class="rank-bar-value">${integer.format(region.people)}</span></li>`;
    })
    .join("");
}

// --- La tabella e il file ------------------------------------------------------------------------------

export function countriesTable(t: Translate, locale: string, data: ItaliansAbroadSnapshot, region: RegionPick): CardTable {
  const integer = integerFormat(locale);
  const where = region === null ? t`Tutta Italia` : must(regionNames(data)[region], "la regione scelta");
  const when = region === null ? t`31 dicembre ${String(data.year)}` : t`1° gennaio ${String(data.year)}`;
  return {
    caption: t`Cittadini italiani all’estero per paese: ${where}, ${when}`,
    head: [t`Paese`, t`Persone`],
    rows: rankCountries(data, region).map(country => [countryName(locale, country.iso), integer.format(country.people)])
  };
}

export function countriesCsv(t: Translate, locale: string, data: ItaliansAbroadSnapshot): CsvFile {
  const year = String(data.year);
  return {
    filename: `italiani-estero-${year}.csv`,
    head: [t`codice ISO`, t`paese`, t`tutta Italia, 31 dicembre ${year}`, ...regionNames(data).map(name => t`${name}, 1° gennaio ${year}`)],
    rows: data.countries.map(country => [country[0], countryName(locale, country[0]), country[4], ...country[5]])
  };
}
