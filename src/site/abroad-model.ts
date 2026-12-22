// /italiani-nel-mondo, «Quanti italiani vivono all'estero?»: il mondo in rilievo (src/site/world-relief.ts),
// anche per una regione sola, e le frasi delle quattro domande. Una fonte sola, ISTAT
// (scripts/sync-italians-abroad.ts); le quote su 100 sono divisioni del portale.
//
// Sono cittadini italiani residenti all'estero, non emigrati: sette su dieci all'estero ci sono nati. La
// pagina dice «cittadini» e lo mostra nella seconda domanda. Foglia senza DOM: la leggono
// scripts/build-abroad.ts, scripts/build-leads.ts e src/site/abroad-page.ts.

import { widthStyle } from "./answer-bars.ts";
import type { CardTable } from "./card-table.ts";
import { countryName } from "./country-name.ts";
import type { CsvFile } from "./csv.ts";
import { must } from "./errors.ts";
import { apportion, gridWidths } from "./people-rows.ts";
import { keyHeight } from "./map-model.ts";
import { rankBars } from "./rank-bars.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import {
  type CountryName,
  countryGrid,
  type CountryShapes,
  heightsOf,
  keyPeople,
  type NamePlace,
  namePlaces,
  stillView,
  TOP_COUNTRIES
} from "./world-relief.ts";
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

// --- Il rilievo -----------------------------------------------------------------------------------------

// Le due viste: il mondo intero e l'Europa da vicino, dove vive più di metà degli italiani all'estero.
export type AbroadView = "world" | "europe";
const EUROPE_PARAM = "europa";

export function abroadView(asked: string | null): AbroadView {
  return asked === EUROPE_PARAM ? "europe" : "world";
}

export function viewParam(view: AbroadView): string | null {
  return view === "europe" ? EUROPE_PARAM : null;
}

export interface AbroadScene {
  readonly people: ReadonlyMap<string, number>;
  readonly highest: number;
  readonly top: ReadonlySet<string>;
  readonly names: readonly CountryName[];
}

// Le persone di ogni paese della vista, i primi dieci da accendere e i nomi da scrivere, dal primo.
export function abroadScene(locale: string, data: ItaliansAbroadSnapshot, region: RegionPick, view: AbroadView): AbroadScene {
  const integer = integerFormat(locale);
  const ranked = rankCountries(data, region, view);
  const first = ranked.slice(0, TOP_COUNTRIES);
  return {
    people: new Map(ranked.map(country => [country.iso, country.people])),
    highest: must(first[0], "il paese con più italiani").people,
    top: new Set(first.map(country => country.iso)),
    names: first.map(country => ({ id: country.iso, name: countryName(locale, country.iso), figure: integer.format(country.people) }))
  };
}

// Nome e cifra di ogni paese acceso, con il filo fino alla sua cima quando stanno accanto: i fili prima dei
// nomi, che ne coprono il capo.
export function namesMarkup(places: readonly NamePlace[], names: readonly CountryName[]): string {
  const byId = new Map(names.map(name => [name.id, name]));
  const lines = places
    .flatMap(({ left, top, from }) =>
      from === null
        ? []
        : [`<line x1="${from.left}" y1="${from.top}" x2="${left}" y2="${top}"></line><circle cx="${from.left}" cy="${from.top}" r="2.5"></circle>`]
    )
    .join("");
  const labels = places.map(({ id, left, top }) => {
    const { name, figure } = must(byId.get(id), "il nome del paese");
    return `<span data-country="${id}" style="left:${left};top:${top}"><b>${escapeHtml(name)}</b><small>${figure}</small></span>`;
  });
  return `<svg class="relief-lines" aria-hidden="true">${lines}</svg>${labels.join("")}`;
}

const PHONE_WIDTH = 350;

export function worldNames(locale: string, data: ItaliansAbroadSnapshot, shapes: CountryShapes): string {
  const scene = abroadScene(locale, data, null, "world");
  const grid = countryGrid(shapes, heightsOf(scene.people), scene.highest, scene.top);
  return namesMarkup(namePlaces(shapes, grid, stillView(grid), scene.names, PHONE_WIDTH), scene.names);
}

export function worldKey(data: ItaliansAbroadSnapshot, shapes: CountryShapes): string {
  const scene = abroadScene("it-IT", data, null, "world");
  const grid = countryGrid(shapes, heightsOf(scene.people), scene.highest, scene.top);
  return `<span class="relief-key-bar" data-relief-key style="height:${keyHeight(stillView(grid), keyPeople(scene.highest))}"></span>`;
}

export function regionOptions(t: Translate, data: ItaliansAbroadSnapshot): string {
  return `<option value="" selected>${escapeHtml(t`Tutta Italia`)}</option>${[...regionNames(data)]
    .sort((a, b) => a.localeCompare(b, "it"))
    .map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
    .join("")}`;
}

// --- Le frasi ------------------------------------------------------------------------------------------

// La misura accanto al disegno e che cosa vuol dire l'altezza.
function reliefTexts(t: Translate, locale: string, data: ItaliansAbroadSnapshot, region: RegionPick, view: AbroadView): Readonly<Record<string, string>> {
  const { highest } = abroadScene(locale, data, region, view);
  return {
    "abroad-key": t`Un paese alto così: ${integerFormat(locale).format(keyPeople(highest))} italiani`,
    "abroad-legend":
      view === "europe"
        ? t`Più italiani ci vivono, più il paese è alto. In blu i primi dieci d’Europa.`
        : t`Più italiani ci vivono, più il paese è alto. In blu i primi dieci.`
  };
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
    return { "abroad-pick": pick, ...reliefTexts(t, locale, data, region, view) };
  }
  const first = must(rankCountries(data, region)[0], "il paese con più italiani");
  const people = integer.format(first.people);
  const country = countryName(locale, first.iso);
  if (region === null)
    return {
      "abroad-pick": t`Il paese con più italiani: ${country}, ${people}.`,
      ...reliefTexts(t, locale, data, region, view)
    };
  const all = integer.format(sum(data.countries.map(item => residents(item, region))));
  const name = must(regionNames(data)[region], "la regione scelta");
  return {
    "abroad-pick": t`${name}: ${all} cittadini all’estero. Il paese con più persone: ${country}, ${people}.`,
    ...reliefTexts(t, locale, data, region, view)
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
