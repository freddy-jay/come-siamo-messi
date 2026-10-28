// «Come cambia la ricchezza con l'età?» su /ricchezza: la tabella a calore di /redditi, ma per il
// patrimonio. I numeri non vengono dai conti distributivi del resto della pagina: vengono
// dall'Indagine sui bilanci delle famiglie italiane della Banca d'Italia (wealth.json, byAge),
// l'unica fonte ufficiale che divide la ricchezza per età. La scheda lo dice nella didascalia e
// nei dettagli, con la mediana delle due fonti messa a confronto. Le colonne sono le cinque età del
// capofamiglia, le righe i dieci decimi della ricchezza di tutte le famiglie: ogni colonna somma 100.

import type { AppContext } from "../context.ts";
import { assertNever, must } from "../errors.ts";
import type { WealthAgeGroup, WealthAgeKey, WealthAgeSurvey } from "../types.ts";
import { heatPeak, peakMedianGroup } from "../wealth-model.ts";
import { numberFormat } from "../text.ts";
import { decimalFormatter, escapeHtml, formatDate, numberFormatter } from "./format.ts";
import { LOCALE_TAG, ordinal, t } from "./i18n.ts";

// L'età come intestazione di colonna, per intero e in breve (sotto i 992px, cinque colonne in 390px).
function ageName(key: WealthAgeKey): string {
  switch (key) {
    case "fino34":
      return t`Sotto i 35 anni`;
    case "35-44":
      return t`35–44 anni`;
    case "45-54":
      return t`45–54 anni`;
    case "55-64":
      return t`55–64 anni`;
    case "oltre64":
      return t`65 anni e oltre`;
    default:
      return assertNever(key, "classe d'età dell'indagine sulle famiglie");
  }
}

function ageShort(key: WealthAgeKey): string {
  switch (key) {
    case "fino34":
      return "<\u00a035";
    case "35-44":
      return "35–44";
    case "45-54":
      return "45–54";
    case "55-64":
      return "55–64";
    case "oltre64":
      return "65+";
    default:
      return assertNever(key, "classe d'età dell'indagine sulle famiglie");
  }
}

// L'età dentro una frase: «quando il capofamiglia ha fra 55 e 64 anni». Parole diverse da quelle delle
// intestazioni: la chiave della traduzione è il testo italiano, e «55–64 anni» in testa a una colonna
// in inglese è «Ages 55–64», che dentro la frase non va.
function ageSpan(key: WealthAgeKey): string {
  switch (key) {
    case "fino34":
      return t`meno di 35 anni`;
    case "35-44":
      return t`fra 35 e 44 anni`;
    case "45-54":
      return t`fra 45 e 54 anni`;
    case "55-64":
      return t`fra 55 e 64 anni`;
    case "oltre64":
      return t`65 anni o più`;
    default:
      return assertNever(key, "classe d'età dell'indagine sulle famiglie");
  }
}

const money = (value: number): string => `${numberFormatter.format(Math.round(value))}\u00a0€`;
const thousands = numberFormat(LOCALE_TAG, { maximumFractionDigits: 1 });
const roundThousands = numberFormat(LOCALE_TAG, { maximumFractionDigits: 0 });

// Il limite di un decimo nei nomi delle righe, in migliaia: un decimale sotto i 10 mila («2,2»), interi
// sopra («114» per 113.800). È l'unico arrotondamento del portale: i limiti esatti stanno nei dettagli.
function kilo(value: number): string {
  return value < 10000 ? thousands.format(value / 1000) : roundThousands.format(value / 1000);
}

interface DecileRow {
  // Il nome breve della riga, in migliaia di euro come dice l'asse: «≤ 2,2», «2,2–20», «> 545».
  readonly short: string;
  // Lo stesso intervallo per intero, per chi usa un lettore di schermo e per la tabella dei dettagli.
  readonly full: string;
}

function decileRows(bounds: readonly number[]): readonly DecileRow[] {
  return Array.from({ length: 10 }, (_, index): DecileRow => {
    const lower = index === 0 ? null : must(bounds[index - 1], "limite inferiore del decimo");
    const upper = index === 9 ? null : must(bounds[index], "limite superiore del decimo");
    if (lower === null && upper !== null) return { short: `≤\u00a0${kilo(upper)}`, full: t`fino a ${money(upper)}` };
    if (upper === null && lower !== null) return { short: `>\u00a0${kilo(lower)}`, full: t`oltre ${money(lower)}` };
    return {
      short: `${kilo(must(lower, "limite inferiore"))}–${kilo(must(upper, "limite superiore"))}`,
      full: t`da ${money(must(lower, "limite inferiore"))} a ${money(must(upper, "limite superiore"))}`
    };
  });
}

const percent = (value: number): string => `${decimalFormatter.format(value)}%`;

function tableMarkup(survey: WealthAgeSurvey): string {
  const rows = decileRows(survey.decileUpperBounds);
  const peak = heatPeak(survey.groups);
  const header = (group: WealthAgeGroup): string =>
    '<th scope="col"><span class="income-wide-value">' +
    escapeHtml(ageName(group.key)) +
    '</span><span class="income-compact-value" aria-hidden="true">' +
    escapeHtml(ageShort(group.key)) +
    '</span><span class="visually-hidden income-mobile-only">' +
    escapeHtml(ageName(group.key)) +
    '</span><small><span class="income-wide-value">' +
    escapeHtml(t`mediana ${money(group.medianNetWealth)}`) +
    '</span><span class="income-compact-value">' +
    escapeHtml(roundThousands.format(group.medianNetWealth / 1000)) +
    "</span></small></th>";
  const body = rows
    .map((row, index) => {
      const cells = survey.groups
        .map(group => {
          const share = must(group.decileShares[index], "quota del decimo");
          return `<td style="--heat:${(share / peak) * 100}%"><span class="visually-hidden">${escapeHtml(ageName(group.key))}: </span>${escapeHtml(percent(share))}</td>`;
        })
        .join("");
      return (
        '<tr><th scope="row"><span aria-hidden="true">' +
        escapeHtml(row.short).replace("–", "–<wbr>") +
        '</span><span class="visually-hidden">' +
        escapeHtml(t`Patrimonio ${row.full}`) +
        "</span></th>" +
        cells +
        "</tr>"
      );
    })
    .join("");
  return (
    '<table class="income-table"><caption class="visually-hidden">' +
    escapeHtml(
      t`Famiglie per età del capofamiglia e decimo di ricchezza netta, ${survey.surveyYear}: ogni colonna somma al 100%. Se l’età non contasse, ogni casella varrebbe il 10%.`
    ) +
    '</caption><thead><tr><th scope="col" class="income-corner"><small class="income-compact-value" aria-hidden="true">' +
    escapeHtml(t`mediana in mila €`) +
    "</small></th>" +
    survey.groups.map(header).join("") +
    "</tr></thead><tbody>" +
    body +
    '</tbody><tfoot><tr><th scope="row">' +
    escapeHtml(t`Totale`) +
    "</th>" +
    survey.groups.map(() => "<td>100%</td>").join("") +
    "</tr></tfoot></table>"
  );
}

// I numeri ufficiali della scheda per intero, nei dettagli: età, quota di famiglie, mediana; poi i
// limiti dei decimi. È la tabella da cui il lettore può rifare i conti.
function officialTables(survey: WealthAgeSurvey): string {
  const groups = survey.groups
    .map(
      group =>
        `<tr><th scope="row">${escapeHtml(group.label)}</th><td>${escapeHtml(percent(group.householdShare))}</td><td>${escapeHtml(money(group.medianNetWealth))}</td></tr>`
    )
    .join("");
  const bounds = decileRows(survey.decileUpperBounds)
    .map((row, index) => `<tr><th scope="row">${escapeHtml(t`${ordinal(index + 1)} decimo`)}</th><td>${escapeHtml(row.full)}</td></tr>`)
    .join("");
  return (
    `<div class="card-table" tabindex="0" role="region" aria-label="${escapeHtml(t`Mediana e famiglie per età, come le pubblica la Banca d’Italia`)}"><table>` +
    `<caption>${escapeHtml(t`Età del capofamiglia (tavole T1 e T17), ${survey.surveyYear}`)}</caption>` +
    `<thead><tr><th scope="col">${escapeHtml(t`Età (nome della fonte)`)}</th><th scope="col">${escapeHtml(t`Famiglie`)}</th><th scope="col">${escapeHtml(t`Mediana`)}</th></tr></thead>` +
    `<tbody>${groups}<tr><th scope="row">${escapeHtml(t`Tutte le famiglie`)}</th><td>100%</td><td>${escapeHtml(money(survey.medianNetWealth))}</td></tr></tbody></table></div>` +
    `<div class="card-table" tabindex="0" role="region" aria-label="${escapeHtml(t`Limiti dei decimi di ricchezza netta`)}"><table>` +
    `<caption>${escapeHtml(t`Limiti dei decimi di ricchezza netta (tavola T15.2), ${survey.surveyYear}`)}</caption>` +
    `<thead><tr><th scope="col">${escapeHtml(t`Decimo`)}</th><th scope="col">${escapeHtml(t`Patrimonio netto`)}</th></tr></thead><tbody>${bounds}</tbody></table></div>`
  );
}

// Il mese delle tavole («2025-10») scritto per il lettore: «ottobre 2025».
function monthYear(value: string): string {
  const date = new Date(`${value}-01T00:00:00Z`);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat(LOCALE_TAG, { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

export function renderWealthByAge(ctx: AppContext): void {
  const root = document.getElementById("wealth-eta");
  const data = ctx.state.wealth;
  if (!root || !data) return;
  const survey = data.byAge;
  const node = (part: string): HTMLElement => must(document.getElementById(`wealth-eta-${part}`), `#wealth-eta-${part}`);
  const peak = must(peakMedianGroup(survey.groups), "classe d'età con la mediana più alta");
  const youngest = must(survey.groups[0], "classe d'età più giovane");

  node("answer").innerHTML =
    `<div><span>${escapeHtml(t`${survey.surveyYear}, patrimonio della famiglia di mezzo quando il capofamiglia ha ${ageSpan(peak.key)}`)}</span>` +
    `<b>${escapeHtml(money(peak.medianNetWealth))}</b>` +
    `<small>${escapeHtml(t`È l’età con la mediana più alta. Con meno di 35 anni: ${money(youngest.medianNetWealth)}.`)}</small></div>`;
  const table = node("table");
  table.innerHTML = tableMarkup(survey);
  table.setAttribute("aria-busy", "false");
  node("boundary").textContent =
    t`Ogni colonna somma 100: se l’età non contasse, ogni casella varrebbe 10. Indagine della Banca d’Italia sul ${survey.surveyYear}, non i conti del resto della pagina.`;

  // La mediana dei conti distributivi per lo stesso anno: le due fonti non dicono lo stesso numero, e
  // la scheda lo scrive invece di lasciarlo scoprire confrontando questa scheda con la prima.
  const sameYear = data.series.find(row => row.year === survey.surveyYear)?.medianWealth ?? null;
  const twoSources =
    sameYear === null
      ? t`Il resto della pagina usa i conti distributivi della Banca d’Italia, che riportano l’indagine europea ai totali dei conti nazionali: è un’altra misura, e le sue cifre non si confrontano con queste.`
      : t`Il resto della pagina usa i conti distributivi della Banca d’Italia, che riportano l’indagine europea ai totali dei conti nazionali (contano anche quello che le famiglie intervistate non dichiarano). Per il ${survey.surveyYear} la loro mediana è ${money(sameYear)}, contro i ${money(survey.medianNetWealth)} di questa indagine: sono due misure diverse, e le cifre di questa scheda non si confrontano con quelle delle altre.`;
  node("method").innerHTML = [
    `<p><strong>${escapeHtml(t`Che cosa dice la tabella.`)}</strong> ${escapeHtml(
      t`La Banca d’Italia mette in fila le famiglie italiane dalla meno ricca alla più ricca e le divide in dieci gruppi uguali (decimi). Per ogni età del capofamiglia, cioè di chi porta a casa il reddito più alto, la tabella dice quante famiglie su 100 stanno in ciascun decimo. Il patrimonio netto è casa, terreni, aziende, depositi e titoli, meno mutui e altri debiti.`
    )}</p>`,
    `<p><strong>${escapeHtml(t`Un’indagine, non i conti distributivi.`)}</strong> ${escapeHtml(
      t`Queste cifre vengono dall’Indagine sui bilanci delle famiglie italiane: un campione di famiglie intervistate che dichiarano quello che possiedono. La Banca la fa ogni due anni; questa è l’edizione più recente, sul ${survey.surveyYear}, con le tavole aggiornate a ${monthYear(survey.tablesUpdated)}.`
    )} ${escapeHtml(twoSources)}</p>`,
    `<p><strong>${escapeHtml(t`Euro del ${survey.surveyYear}.`)}</strong> ${escapeHtml(
      t`Gli importi sono come li pubblica la Banca d’Italia, in euro del ${survey.surveyYear}: «Rivalutato a oggi», in cima alla pagina, non li cambia.`
    )}</p>`,
    `<p><strong>${escapeHtml(t`Che cosa fa il portale.`)}</strong> ${escapeHtml(
      t`Quote, mediane e limiti dei decimi sono della Banca d’Italia. Il portale arrotonda i limiti a migliaia di euro nei nomi delle righe, colora le caselle e sceglie come risposta l’età con la mediana più alta.`
    )}</p>`,
    officialTables(survey)
  ].join("");
  node("source").innerHTML =
    escapeHtml(t`Fonte: Banca d’Italia, Indagine sui bilanci delle famiglie italiane, edizione ${survey.surveyYear} (tavole T1, T15.2, T16 e T17)`) +
    ` · <a href="${escapeHtml(survey.fileUrl)}" target="_blank" rel="noreferrer">${escapeHtml(t`apri le tavole`)} ↗</a>` +
    ` · <a href="${escapeHtml(survey.url)}" target="_blank" rel="noreferrer">${escapeHtml(t`la pubblicazione`)} ↗</a>` +
    ` · ${escapeHtml(t`dati letti il ${formatDate(survey.retrievedAt)}`)}`;
}
