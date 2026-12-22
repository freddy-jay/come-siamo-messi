// Le domande di /italiani-nel-mondo dopo la mappa, e la risposta in cima: frasi, larghezze, colonne e
// classifiche. Non cambiano con la regione scelta, quindi le scrivono nell'HTML scripts/build-leads.ts e
// scripts/build-abroad.ts e il browser non le ridisegna: questo modulo non si pubblica. Foglia senza DOM.

import { answerTexts, integerFormat, pickTexts, regionNames, residents, sum } from "./abroad-model.ts";
import { widthStyle } from "./answer-bars.ts";
import { columnChart } from "./column-chart.ts";
import { countryName } from "./country-name.ts";
import { must } from "./errors.ts";
import { apportion, gridWidths } from "./people-rows.ts";
import { rankBars } from "./rank-bars.ts";
import { shareBar } from "./scale-bars.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { ItaliansAbroadSnapshot, Translate } from "./types.ts";

// Ogni regione con i suoi cittadini all'estero, in tutto e ogni 100 abitanti: in ordine di quota, perché
// in numero assoluto vincono le regioni più popolose.
function rankRegions(data: ItaliansAbroadSnapshot): readonly { readonly name: string; readonly people: number; readonly share: number }[] {
  return regionNames(data)
    .map((name, index) => {
      const people = sum(data.countries.map(country => residents(country, index)));
      return { name, people, share: (people / must(data.regionResidents[index], `gli abitanti: ${name}`)) * 100 };
    })
    .sort((a, b) => b.share - a.share);
}

// Le età della risposta sulle partenze: da YOUNG_FROM a YOUNG_TO compresi.
const YOUNG_FROM = 20;
const YOUNG_TO = 39;

function leaversBetween(data: ItaliansAbroadSnapshot, from: number, to: number): number {
  return sum(data.leaversByAge.slice(from, to + 1));
}

function bornPerHundred(data: ItaliansAbroadSnapshot): readonly [number, number] {
  const italy = (data.born.italy / (data.born.italy + data.born.abroad)) * 100;
  return [italy, 100 - italy];
}

// I laureati dell'ultimo anno di chi parte, accanto a quelli che vivono in Italia nello stesso anno.
function lastGraduates({ graduates }: ItaliansAbroadSnapshot): { readonly year: number; readonly leavers: number; readonly residents: number } {
  const { year, share } = must(graduates.leavers.at(-1), "i laureati fra chi parte");
  const residents = must(
    graduates.residents.find(item => item.year === year),
    "i laureati che vivono in Italia"
  );
  return { year, leavers: share, residents: residents.share };
}

export function abroadTexts(t: Translate, locale: string, data: ItaliansAbroadSnapshot): Readonly<Record<string, string>> {
  const integer = integerFormat(locale);
  const year = String(data.year);
  const [italy, abroad] = bornPerHundred(data).map(value => String(Math.round(value)));
  const top = must(rankRegions(data)[0], "la regione con più cittadini all'estero");
  const most = rankRegions(data).reduce((best, region) => (region.people > best.people ? region : best));
  const move = must(data.moves.at(-1), "le partenze dell'anno");
  const before = must(data.moves.at(-2), "le partenze dell'anno prima");
  const goal = must(data.leaversTo[0], "il paese scelto da più persone");
  const degrees = lastGraduates(data);
  const decimal = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const earlier = data.graduates.leavers
    .slice(0, -1)
    .map(item => t`${decimal.format(item.share)} nel ${item.year}`)
    .join("; ");
  const young = Math.round((leaversBetween(data, YOUNG_FROM, YOUNG_TO) / move.left) * 100);
  return {
    ...answerTexts(t, locale, data),
    ...pickTexts(t, locale, data, null, "world"),
    "abroad-born-label": t`Su 100 cittadini italiani all’estero, sono nati in Italia`,
    "abroad-born-value": italy ?? "",
    "abroad-born-context": t`Gli altri ${abroad ?? ""} sono nati all’estero.`,
    "abroad-born-italy": italy ?? "",
    "abroad-born-abroad": abroad ?? "",
    "abroad-flow-label": t`Cittadini italiani trasferiti dall’Italia all’estero nel ${year} (dato provvisorio)`,
    "abroad-flow-value": integer.format(move.left),
    "abroad-flow-context": t`Nel ${before.year} erano ${integer.format(before.left)}. Nel ${year} sono tornati in ${integer.format(move.returned)}.`,
    "abroad-age-label": t`Su 100 partiti nel ${year}, hanno fra ${YOUNG_FROM} e ${YOUNG_TO} anni`,
    "abroad-age-value": String(young),
    "abroad-degree-label": t`Su 100 italiani partiti nel ${degrees.year} a ${data.graduates.from}-${data.graduates.to} anni, hanno una laurea`,
    "abroad-degree-value": integer.format(degrees.leavers),
    "abroad-degree-left": integer.format(degrees.leavers),
    "abroad-degree-stayed": integer.format(degrees.residents),
    "abroad-degree-left-note": t`Chi è partito: cittadini italiani da ${data.graduates.from} a ${data.graduates.to} anni trasferiti all’estero nel ${degrees.year} con almeno una laurea triennale, ${decimal.format(degrees.leavers)} su 100 (ISTAT, dato provvisorio). Gli anni prima: ${earlier}.`,
    "abroad-degree-stayed-note": t`Chi vive in Italia: cittadini italiani della stessa età, ${decimal.format(degrees.residents)} su 100 (Eurostat, indagine sulle forze di lavoro, titoli da ISCED 5 a 8, che comprendono anche i diplomi degli ITS). Le due fonti contano in modo diverso, una dai registri dei comuni e l’altra da un’indagine a campione: il confronto dice l’ordine di grandezza. ISTAT non dice in quale paese è stata presa la laurea.`,
    "abroad-degree-axis": t`Laureati ogni 100 cittadini italiani da ${data.graduates.from} a ${data.graduates.to} anni, ${degrees.year}`,
    "abroad-to-label": t`Il paese scelto da più persone nel ${year}: ${countryName(locale, goal[0])}`,
    "abroad-to-value": integer.format(goal[1]),
    "abroad-to-context": t`Su 100 partiti, ${Math.round((goal[1] / move.left) * 100)} sono andati lì.`,
    "abroad-region-label": t`${top.name}: cittadini all’estero ogni 100 abitanti della regione`,
    "abroad-region-value": decimal.format(top.share),
    "abroad-region-context": t`La regione con più cittadini all’estero in tutto: ${most.name}, ${integer.format(most.people)}.`
  };
}

export function abroadWidths(data: ItaliansAbroadSnapshot): Readonly<Record<string, string>> {
  const counts = must(apportion(bornPerHundred(data)), "le cento persone");
  const degrees = lastGraduates(data);
  return {
    ...must(gridWidths("abroad-born", counts), "la griglia delle cento persone"),
    "abroad-degree-left-fill": widthStyle(must(shareBar(degrees.leavers), "la quota di laureati").fill),
    "abroad-degree-stayed-fill": widthStyle(must(shareBar(degrees.residents), "la quota di laureati").fill)
  };
}

export function regionRows(locale: string, data: ItaliansAbroadSnapshot): string {
  const decimal = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const regions = rankRegions(data);
  const bars = must(rankBars(regions.map(region => region.share)), "le barre delle regioni");
  return regions
    .map((region, index) => {
      const bar = must(bars.rows[index], "la barra della regione");
      return `<li class="rank-bar${index === 0 ? " is-answer" : ""}"><span class="rank-bar-name">${escapeHtml(region.name)}</span><span class="rank-bar-track" aria-hidden="true"><span style="width:${widthStyle(bar.offset)}"></span><span class="rank-bar-fill" style="width:${widthStyle(bar.width)}"></span></span><span class="rank-bar-value">${decimal.format(region.share)}</span></li>`;
    })
    .join("");
}

// Una coppia di colonne per anno, in migliaia di persone.
export function moveColumns(locale: string, data: ItaliansAbroadSnapshot): string {
  const thousands = (people: number): string => numberFormat(locale, { maximumFractionDigits: 0 }).format(people / 1000);
  return columnChart(
    data.moves.map(({ year, left, returned }) => ({
      tick: String(year),
      columns: [
        { value: left, tone: "answer", figure: thousands(left) },
        { value: returned, tone: "rest", figure: thousands(returned) }
      ],
      reference: null
    }))
  );
}

// Le età di chi parte, di cinque anni in cinque; dai 75 in su insieme.
const AGE_STEP = 5;
const LAST_AGES = 75;
// Una scritta ogni quattro colonne, con tutto il gruppo di età («20-24»): con 0, 10, 20 sette lettori alla
// cieca su sette non capivano quanti anni copre una colonna.
const AGE_TICK = 20;

export function ageColumns(t: Translate, locale: string, data: ItaliansAbroadSnapshot): string {
  const bands = Array.from({ length: LAST_AGES / AGE_STEP + 1 }, (_, index) => {
    const from = index * AGE_STEP;
    return { from, people: leaversBetween(data, from, from === LAST_AGES ? data.leaversByAge.length : from + AGE_STEP - 1) };
  });
  const highest = Math.max(...bands.map(band => band.people));
  return columnChart(
    bands.map(({ from, people }) => ({
      tick: from === LAST_AGES ? `${String(from)}+` : from % AGE_TICK === 0 ? `${String(from)}-${String(from + AGE_STEP - 1)}` : "",
      columns: [
        {
          value: people,
          tone: from >= YOUNG_FROM && from <= YOUNG_TO ? "answer" : "rest",
          figure: people === highest ? t`${from}-${from + AGE_STEP - 1} anni: ${numberFormat(locale, { maximumFractionDigits: 0 }).format(people)}` : ""
        }
      ],
      reference: null
    }))
  );
}

// I primi dieci paesi di arrivo.
const GOALS = 10;

export function goalRows(locale: string, data: ItaliansAbroadSnapshot): string {
  const goals = data.leaversTo.slice(0, GOALS);
  const bars = must(rankBars(goals.map(goal => goal[1])), "le barre dei paesi di arrivo");
  return goals
    .map(([iso, people], index) => {
      const bar = must(bars.rows[index], "la barra del paese");
      return `<li class="rank-bar${index === 0 ? " is-answer" : ""}"><span class="rank-bar-name">${escapeHtml(countryName(locale, iso))}</span><span class="rank-bar-track" aria-hidden="true"><span style="width:${widthStyle(bar.offset)}"></span><span class="rank-bar-fill" style="width:${widthStyle(bar.width)}"></span></span><span class="rank-bar-value">${numberFormat(locale, { maximumFractionDigits: 0 }).format(people)}</span></li>`;
    })
    .join("");
}
