// Le domande di /mappa-italia dopo la mappa: il chilometro quadrato più abitato e il reddito delle dieci città
// più popolose, e la frase sulle regioni. Non cambiano nel browser: le scrivono nell'HTML
// scripts/build-leads.ts e scripts/build-map.ts, e questo modulo non si pubblica. Foglia senza DOM.

import { widthStyle } from "./answer-bars.ts";
import { must } from "./errors.ts";
import { euros, incomeRegions, placeName } from "./income-map.ts";
import { CITIES, type CityName, cityName, cityPeaks, type Numbers } from "./map-model.ts";
import type { ReliefGrid } from "./population-relief.ts";
import { rankBars } from "./rank-bars.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { IncomeMapSnapshot, Translate } from "./types.ts";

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

// --- La terza domanda: le città ------------------------------------------------------------------------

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
    "map-income-label": t`Fra le dieci città più popolose il reddito medio dichiarato più alto è a ${cityName(t, top.name)}, nel ${String(data.taxYear)}:`,
    "map-income-value": euros(locale, top.income),
    "map-income-context": t`La media italiana è di ${euros(locale, data.italy.income)}.`,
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
