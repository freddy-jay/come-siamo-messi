// Le domande di /mappa-italia dopo la mappa: il chilometro quadrato più abitato delle dieci città più popolose,
// quanta Italia è vuota, il reddito secondo quanto è fitto il comune, e la frase sulle regioni. Non cambiano nel
// browser: le scrivono nell'HTML scripts/build-leads.ts e scripts/build-map.ts, e questo modulo non si pubblica.
// Foglia senza DOM.

import { widthStyle } from "./answer-bars.ts";
import { must } from "./errors.ts";
import { euros, incomeRegions, moneyGrid, placeName } from "./income-map.ts";
import { CITIES, type CityName, cityName, cityPeaks, type Numbers } from "./map-model.ts";
import type { ReliefGrid } from "./population-relief.ts";
import { rankBars } from "./rank-bars.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { IncomeMapSnapshot, PopulationGridSnapshot, Translate } from "./types.ts";

// Le dieci città più popolose, quelle delle due classifiche. Un test le ricontrolla sulla griglia del censimento.
const BIGGEST = 10;
const BIG_CITIES = CITIES.slice(0, BIGGEST);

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
  const peaks = cityPeaks(grid).filter(peak => BIG_CITIES.some(city => city.name === peak.city.name));
  const bars = must(rankBars(peaks.map(peak => peak.residents)), "le barre delle città");
  return peaks
    .map((peak, index) => {
      const bar = must(bars.rows[index], "la barra della città");
      return `<li class="rank-bar${index === 0 ? " is-answer" : ""}"><span class="rank-bar-name">${escapeHtml(cityName(t, peak.city.name))}</span><span class="rank-bar-track" aria-hidden="true"><span style="width:${widthStyle(bar.offset)}"></span><span class="rank-bar-fill" style="width:${widthStyle(bar.width)}"></span></span><span class="rank-bar-value">${integer.format(peak.residents)}</span></li>`;
    })
    .join("");
}

// --- La terza domanda: quanta Italia è vuota ----------------------------------------------------------

// La terra dei quadrati senza residenti su quella di tutti. Dove sono lo dice la carta piatta, un'immagine di
// scripts/build-relief-images.ts.
export function emptyTexts(t: Translate, locale: string, data: Pick<PopulationGridSnapshot, "year" | "totals" | "empty">): Readonly<Record<string, string>> {
  const share = numberFormat(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(data.empty.land / data.totals.land);
  return {
    "map-empty-label": t`Il territorio italiano dove non abita nessuno (censimento ${String(data.year)})`,
    "map-empty-value": share
  };
}

// --- La quarta domanda: il reddito dove si vive larghi e dove si vive fitti -----------------------------

// I limiti delle classi, in abitanti per chilometro quadrato del comune.
const DENSITY_LIMITS = [50, 200, 1000, 3000] as const;

export interface DensityIncome {
  // Da quanti abitanti per chilometro quadrato e fino a quanti, esclusi; null senza un limite.
  readonly from: number | null;
  readonly to: number | null;
  readonly comuni: number;
  readonly income: number;
}

// I comuni divisi per abitanti ogni chilometro quadrato, con il reddito medio di chi dichiara in ogni classe. Gli
// abitanti di un comune sono quelli dei quadrati che gli appartengono (il centro cade nel comune). Restano fuori
// i comuni dove i quadrati contano meno residenti dei contribuenti: sul confine, dove la griglia non ha i
// quadrati divisi con un altro paese, e fra i più piccoli, dove il paese cade nel quadrato del vicino.
export function incomeByDensity(grid: ReliefGrid, data: IncomeMapSnapshot): readonly DensityIncome[] {
  const owners = must(moneyGrid(grid, data, "income").blocks ?? undefined, "il comune di ogni quadrato");
  const squares = data.comuni.map(() => 0);
  const residents = data.comuni.map(() => 0);
  grid.cells.forEach((people, index) => {
    const owner = owners[index] ?? -1;
    if (owner < 0) return;
    squares[owner] = (squares[owner] ?? 0) + 1;
    residents[owner] = (residents[owner] ?? 0) + people;
  });
  return [null, ...DENSITY_LIMITS].map((from, step) => {
    const to = DENSITY_LIMITS[step] ?? null;
    const inside = data.comuni.filter((comune, index) => {
      const people = residents[index] ?? 0;
      const density = people / (squares[index] ?? 0);
      return people >= comune[2] && density >= (from ?? 0) && density < (to ?? Infinity);
    });
    const taxpayers = inside.reduce((sum, comune) => sum + comune[2], 0);
    return { from, to, comuni: inside.length, income: inside.reduce((sum, comune) => sum + comune[2] * comune[3], 0) / taxpayers };
  });
}

export function densityTexts(t: Translate, locale: string, grid: ReliefGrid, data: IncomeMapSnapshot): Readonly<Record<string, string>> {
  const classes = incomeByDensity(grid, data);
  // La domanda si risponde «sì» solo se il reddito sale a ogni classe.
  if (classes.some((row, index) => index > 0 && row.income <= (classes[index - 1]?.income ?? 0)))
    throw new RangeError("il reddito non sale più con gli abitanti per chilometro quadrato: la quarta domanda di /mappa-italia va riscritta");
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const lowest = must(classes[0], "i comuni meno fitti");
  const highest = must(classes.at(-1), "i comuni più fitti");
  const left = data.comuni.length - classes.reduce((sum, row) => sum + row.comuni, 0);
  return {
    "map-density-left": t`Restano fuori ${integer.format(left)} comuni su ${integer.format(data.comuni.length)}, dove i quadrati contano meno residenti dei contribuenti: per lo più quelli sul confine, perché mancano i quadrati divisi con un altro paese, e alcuni molto piccoli.`,
    "map-density-income-label": t`Sì. Nei comuni con meno di ${integer.format(must(lowest.to ?? undefined, "il primo limite"))} abitanti per chilometro quadrato ogni contribuente dichiara in media, nel ${String(data.taxYear)}:`,
    "map-density-income-value": euros(locale, lowest.income),
    "map-density-income-context": t`Nei più fitti, con almeno ${integer.format(must(highest.from ?? undefined, "l'ultimo limite"))}: ${euros(locale, highest.income)}.`
  };
}

export function densityRows(t: Translate, locale: string, grid: ReliefGrid, data: IncomeMapSnapshot): string {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const classes = incomeByDensity(grid, data);
  const bars = must(rankBars(classes.map(row => row.income)), "le barre delle classi di densità");
  return classes
    .map((row, index) => {
      const bar = must(bars.rows[index], "la barra della classe");
      const name =
        row.from === null
          ? t`Meno di ${integer.format(row.to ?? 0)}`
          : row.to === null
            ? t`Da ${integer.format(row.from)} in su`
            : `${integer.format(row.from)}–${integer.format(row.to)}`;
      return `<li class="rank-bar${index === 0 ? " is-answer" : ""}"><span class="rank-bar-name">${name}</span><span class="rank-bar-track" aria-hidden="true"><span style="width:${widthStyle(bar.offset)}"></span><span class="rank-bar-fill" style="width:${widthStyle(bar.width)}"></span></span><span class="rank-bar-value">${euros(locale, row.income)}</span></li>`;
    })
    .join("");
}

// --- Nei dettagli della quarta: le città -----------------------------------------------------------------

// Le stesse dieci città della classifica degli abitanti, dal reddito medio più alto.
export function incomeCities(data: IncomeMapSnapshot): readonly { readonly name: CityName; readonly income: number }[] {
  return BIG_CITIES.map(({ name }) => {
    const comune = must(
      data.comuni.find(item => item[0].split("/")[0] === name),
      `il comune di ${name}`
    );
    return { name, income: comune[3] };
  }).sort((a, b) => b.income - a.income);
}

export function incomeCityTexts(t: Translate, locale: string, data: IncomeMapSnapshot): Readonly<Record<string, string>> {
  const top = must(incomeCities(data)[0], "la città con il reddito più alto");
  const first = data.comuni.reduce((best, comune) => (comune[3] > best[3] ? comune : best));
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  return {
    "map-income-label": t`Fra le dieci città più popolose il reddito medio dichiarato più alto è a ${cityName(t, top.name)}, ${euros(locale, top.income)} nel ${String(data.taxYear)}; la media italiana è di ${euros(locale, data.italy.income)}.`,
    "map-income-first": t`Fra tutti i comuni il primo è ${placeName(first)}, con ${euros(locale, first[3])}: sono solo ${integer.format(first[2])} contribuenti, e in un comune piccolo pochi redditi alti spostano la media.`
  };
}

export function incomeRows(t: Translate, locale: string, data: IncomeMapSnapshot): string {
  const cities = incomeCities(data);
  const bars = must(rankBars(cities.map(city => city.income)), "le barre dei redditi");
  return cities
    .map((city, index) => {
      const bar = must(bars.rows[index], "la barra della città");
      return `<li class="rank-bar${index === 0 ? " is-answer" : ""}"><span class="rank-bar-name">${escapeHtml(cityName(t, city.name))}</span><span class="rank-bar-track" aria-hidden="true"><span style="width:${widthStyle(bar.offset)}"></span><span class="rank-bar-fill" style="width:${widthStyle(bar.width)}"></span></span><span class="rank-bar-value">${euros(locale, city.income)}</span></li>`;
    })
    .join("");
}

export function incomeRegionTexts(t: Translate, locale: string, data: IncomeMapSnapshot): Readonly<Record<string, string>> {
  const regions = incomeRegions(data);
  const highest = must(regions[0], "la regione con il reddito più alto");
  const lowest = must(regions.at(-1), "la regione con il reddito più basso");
  return {
    "map-region-label": t`La regione con il reddito medio più alto: ${highest.name}, nel ${String(data.taxYear)}`,
    "map-region-value": euros(locale, highest.income),
    "map-region-context": t`La più bassa: ${lowest.name}, ${euros(locale, lowest.income)}.`
  };
}
