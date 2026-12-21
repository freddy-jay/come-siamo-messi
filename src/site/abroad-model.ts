// /italiani-nel-mondo, «Quanti italiani vivono all'estero?»: il mondo di cerchi (src/site/bubble-map.ts),
// anche per una regione sola, e le frasi delle quattro domande. Una fonte sola, ISTAT
// (scripts/sync-italians-abroad.ts); le quote su 100 sono divisioni del portale.
//
// Sono cittadini italiani residenti all'estero, non emigrati: sette su dieci all'estero ci sono nati. La
// pagina dice «cittadini» e lo mostra nella seconda domanda. Foglia senza DOM: la leggono
// scripts/build-abroad.ts, scripts/build-leads.ts e src/site/abroad-page.ts.

import { widthStyle } from "./answer-bars.ts";
import { BUBBLE_HEIGHT, BUBBLE_WIDTH, bubbleMap } from "./bubble-map.ts";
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

// I paesi di una regione, o di tutta Italia, dal più numeroso.
export function rankCountries(data: ItaliansAbroadSnapshot, region: RegionPick): readonly { readonly iso: string; readonly people: number }[] {
  return data.countries
    .map(country => ({ iso: country[0], people: residents(country, region) }))
    .filter(country => country.people > 0)
    .sort((a, b) => b.people - a.people || a.iso.localeCompare(b.iso));
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

function europeShare(data: ItaliansAbroadSnapshot, region: RegionPick): number {
  const total = sum(data.countries.map(country => residents(country, region)));
  return Math.round((sum(data.countries.filter(country => country[1] === 1).map(country => residents(country, region))) / total) * 100);
}

// --- I cerchi ------------------------------------------------------------------------------------------

// La larghezza a cui i nomi devono stare nel loro cerchio, in pixel: il telefono da 390 e, per i nomi in
// più, una scheda larga (.bubble-world in public/styles.css ha la stessa soglia).
const PHONE_SIDE = 340;
const WIDE_SIDE = 560;
const LETTER = 6.8;

export interface BubbleMark {
  readonly iso: string;
  readonly left: string;
  readonly top: string;
  readonly size: string;
  // Il nome e la cifra, vuoti dove non ci stanno; `wide` se ci stanno solo su una scheda larga.
  readonly name: string;
  readonly figure: string;
  readonly wide: boolean;
}

const percent = (value: number, whole: number): string => `${String(Math.round((value / whole) * 10_000) / 100)}%`;

// Un testo sta in un cerchio se la sua parola più lunga e le sue righe stanno nel quadrato inscritto o quasi.
function fits(radius: number, side: number, lines: readonly string[]): boolean {
  const across = (radius * 2 * side) / BUBBLE_WIDTH;
  const longest = Math.max(...lines.map(line => line.length)) * LETTER;
  return Math.hypot(longest, lines.length * 14) <= across;
}

export function bubbleMarks(locale: string, data: ItaliansAbroadSnapshot, region: RegionPick): readonly BubbleMark[] {
  const integer = integerFormat(locale);
  const values = new Map(data.countries.map(country => [country[0], residents(country, region)]));
  return bubbleMap(data.countries.map(country => ({ id: country[0], longitude: country[2], latitude: country[3], value: residents(country, region) }))).map(
    ({ id, x, y, radius }) => {
      const name = countryName(locale, id);
      const figure = integer.format(values.get(id) ?? 0);
      const words = name.split(" ");
      const named = fits(radius, WIDE_SIDE, words);
      return {
        iso: id,
        left: percent(x, BUBBLE_WIDTH),
        top: percent(y, BUBBLE_HEIGHT),
        size: percent(radius * 2, BUBBLE_WIDTH),
        name: named ? name : "",
        figure: named && fits(radius, PHONE_SIDE, [...words, figure]) ? figure : "",
        wide: !fits(radius, PHONE_SIDE, words)
      };
    }
  );
}

export function bubbleLabel(mark: BubbleMark): string {
  return mark.name === "" ? "" : `<b>${escapeHtml(mark.name)}</b>${mark.figure === "" ? "" : `<small>${mark.figure}</small>`}`;
}

export function bubblesMarkup(locale: string, data: ItaliansAbroadSnapshot): string {
  const europe = new Set(data.countries.filter(country => country[1] === 1).map(country => country[0]));
  return bubbleMarks(locale, data, null)
    .map(
      mark =>
        `<span class="bubble${europe.has(mark.iso) ? " is-europe" : ""}${mark.wide ? " is-wide" : ""}" data-country="${mark.iso}" style="left:${mark.left};top:${mark.top};width:${mark.size}">${bubbleLabel(mark)}</span>`
    )
    .join("");
}

export function regionOptions(t: Translate, data: ItaliansAbroadSnapshot): string {
  return `<option value="" selected>${escapeHtml(t`Tutta Italia`)}</option>${[...regionNames(data)]
    .sort((a, b) => a.localeCompare(b, "it"))
    .map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
    .join("")}`;
}

// --- Le frasi ------------------------------------------------------------------------------------------

export function pickTexts(t: Translate, locale: string, data: ItaliansAbroadSnapshot, region: RegionPick): Readonly<Record<string, string>> {
  const integer = integerFormat(locale);
  const first = must(rankCountries(data, region)[0], "il paese con più italiani");
  const people = integer.format(first.people);
  const country = countryName(locale, first.iso);
  const europe = String(europeShare(data, region));
  if (region === null)
    return {
      "abroad-pick": t`Il paese con più italiani: ${country}, ${people}.`,
      "abroad-key": t`Ogni cerchio è un paese, grande quanto gli italiani che ci abitano. In blu l’Europa: ${europe} su 100.`
    };
  const all = integer.format(sum(data.countries.map(item => residents(item, region))));
  const name = must(regionNames(data)[region], "la regione scelta");
  return {
    "abroad-pick": t`${name}: ${all} cittadini all’estero. Il paese con più persone: ${country}, ${people}.`,
    "abroad-key": t`Ogni cerchio è un paese, grande quanto i cittadini di questa regione che ci abitano. In blu l’Europa: ${europe} su 100.`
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
    ...pickTexts(t, locale, data, null),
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
