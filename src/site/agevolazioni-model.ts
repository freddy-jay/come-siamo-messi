// /agevolazioni sul modello A2: «Quali agevolazioni fiscali puoi chiedere?». Una fonte sola,
// agevolazioni.json, scritta da scripts/sync-agevolazioni.ts: le regole curate a mano sui testi
// ufficiali (Normattiva, Gazzetta Ufficiale, Agenzia delle Entrate) e le cifre del Rapporto annuale
// sulle spese fiscali del MEF. Foglia senza DOM: la leggono il browser (src/site/agevolazioni-page.ts),
// scripts/build-leads.ts per le frasi e le barre, scripts/build-agevolazioni.ts per le schede, e i test.
//
// La verifica non dice mai «ti spetta». Per ogni requisito dice una di tre cose: soddisfatto secondo le
// risposte, non soddisfatto (con la norma che lo chiede), oppure da verificare, quando dipende da un
// documento, da una valutazione o da una domanda a cui il lettore non ha risposto. Una misura è
// «compatibile con le tue risposte» solo se ogni requisito è soddisfatto; basta un requisito non
// soddisfatto per «non rientri». Le risposte restano nella pagina: non vanno nell'indirizzo, non si
// salvano e non partono verso nessun server.

import { barWidths, widthStyle } from "./answer-bars.ts";
import { escapeHtml, NBSP, numberFormat } from "./text.ts";
import type { BenefitCheck, BenefitId, BenefitMeasure, BenefitRequirement, BenefitsSnapshot, BenefitSource, Bilingual, Translate } from "./types.ts";

export type BenefitLanguage = "it" | "en";

export function benefitLanguage(locale: string): BenefitLanguage {
  return locale.toLowerCase().startsWith("en") ? "en" : "it";
}

function pick(lang: BenefitLanguage, text: Bilingual): string {
  return text[lang];
}

// --- Le risposte -----------------------------------------------------------------------------------

// Tutte facoltative: null vuol dire «non ha risposto», e il requisito che ne dipende resta da verificare.
export interface BenefitAnswers {
  readonly income: number | null;
  readonly age: number | null;
  readonly revenue: number | null;
  readonly employment: number | null;
  readonly home: string | null;
  readonly health: string | null;
  readonly works: string | null;
  readonly work: string | null;
}

export const NO_ANSWERS: Readonly<BenefitAnswers> = {
  income: null,
  age: null,
  revenue: null,
  employment: null,
  home: null,
  health: null,
  works: null,
  work: null
};

export function answered(answers: BenefitAnswers): boolean {
  return Object.values(answers).some(value => value !== null);
}

export type RequirementStatus = "met" | "unmet" | "check";
export type MeasureStatus = "compatible" | "check" | "unmet";

export function requirementStatus(check: BenefitCheck, answers: BenefitAnswers): RequirementStatus {
  switch (check.kind) {
    case "self":
      return "check";
    case "choice": {
      const value = answers[check.question];
      if (value === null) return "check";
      return check.accepts.includes(value) ? "met" : "unmet";
    }
    case "atMost": {
      const value = answers[check.question];
      if (value === null) return "check";
      if (value <= check.limit) return "met";
      return check.overLimit === "unmet" ? "unmet" : "check";
    }
    case "between": {
      const value = answers[check.question];
      if (value === null) return "check";
      return value >= check.min && value <= check.max ? "met" : "unmet";
    }
  }
}

export interface RequirementResult {
  readonly requirement: BenefitRequirement;
  readonly status: RequirementStatus;
}

export interface MeasureResult {
  readonly measure: BenefitMeasure;
  readonly status: MeasureStatus;
  readonly requirements: readonly RequirementResult[];
}

export function evaluateMeasure(measure: BenefitMeasure, answers: BenefitAnswers): MeasureResult {
  const requirements = measure.requirements.map(requirement => ({ requirement, status: requirementStatus(requirement.check, answers) }));
  const status: MeasureStatus = requirements.some(item => item.status === "unmet")
    ? "unmet"
    : requirements.every(item => item.status === "met")
      ? "compatible"
      : "check";
  return { measure, status, requirements };
}

// L'ordine dei risultati: prima le compatibili, poi quelle da verificare, in fondo quelle escluse; a
// parità resta l'ordine delle schede.
const STATUS_ORDER: Readonly<Record<MeasureStatus, number>> = { compatible: 0, check: 1, unmet: 2 };

export function evaluateAll(data: BenefitsSnapshot, answers: BenefitAnswers): readonly MeasureResult[] {
  return data.measures
    .map(measure => evaluateMeasure(measure, answers))
    .map((result, index) => ({ result, index }))
    .sort((a, b) => STATUS_ORDER[a.result.status] - STATUS_ORDER[b.result.status] || a.index - b.index)
    .map(item => item.result);
}

// Le regole valgono per le spese di un anno: dopo, finché non sono rilette, la pagina lo dice.
export function rulesOutdated(data: BenefitsSnapshot, today: Date): boolean {
  return today.getFullYear() > data.rulesYear;
}

// --- Formati ---------------------------------------------------------------------------------------

function euros(locale: string, value: number): string {
  const whole = Number.isInteger(value);
  return `${numberFormat(locale, { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(value)}${NBSP}€`;
}

function count(locale: string, value: number): string {
  return numberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

function billionsFigure(locale: string, millions: number): string {
  return numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(millions) / 1000);
}

function millionsFigure(locale: string, millions: number): string {
  return numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(millions));
}

function longDate(locale: string, iso: string): string {
  const [year = 0, month = 1, day = 1] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)));
}

// --- Note sull'importo, dalle risposte --------------------------------------------------------------

function parameter(measure: BenefitMeasure, key: string): number | null {
  return measure.parameters[key] ?? null;
}

// Una nota per misura quando le risposte permettono di dire qualcosa di più sull'importo: sempre una
// regola di legge applicata alle risposte, mai una stima di quanto il lettore riceverà.
export function measureNote(t: Translate, locale: string, measure: BenefitMeasure, answers: BenefitAnswers): string | null {
  const income = answers.income;
  const id: BenefitId = measure.id;
  switch (id) {
    case "rent": {
      const low = parameter(measure, "lowIncome");
      const high = parameter(measure, "highIncome");
      const freeLow = parameter(measure, "freeLow");
      const freeHigh = parameter(measure, "freeHigh");
      const agreedLow = parameter(measure, "agreedLow");
      const agreedHigh = parameter(measure, "agreedHigh");
      if (income === null || low === null || high === null || freeLow === null || freeHigh === null || agreedLow === null || agreedHigh === null) return null;
      if (income > high) return null;
      const [free, agreed] = income <= low ? [freeLow, agreedLow] : [freeHigh, agreedHigh];
      return t`Con il reddito che hai indicato la legge prevede ${euros(locale, free)} all’anno con un contratto a canone libero, ${euros(locale, agreed)} con il canone concordato, per un anno intero nella casa.`;
    }
    case "renovation": {
      const main = parameter(measure, "mainHomeRate");
      const other = parameter(measure, "otherRate");
      if (main === null || other === null) return null;
      if (answers.home === "mortgage" || answers.home === "owned")
        return t`Hai indicato che la casa in cui vivi è tua: per i lavori su questa casa l’aliquota è ${main}%, su altri immobili ${other}%.`;
      if (answers.home === "rented" || answers.home === "other") return t`Su una casa che non è tua l’aliquota è ${other}%.`;
      return null;
    }
    case "mortgage":
      return income !== null && income > 75000
        ? t`Con il reddito che hai indicato, gli interessi dei mutui firmati dal 2025 entrano nel tetto agli oneri detraibili (regole comuni, qui sotto).`
        : null;
    case "health":
    case "youngRent":
    case "flatRate":
      return null;
  }
}

// --- Le frasi e le barre dell'apertura --------------------------------------------------------------

// Le righe del costo: una per riga del Rapporto (l'affitto dei giovani è dentro la misura 184 con gli
// altri affitti, e non si conta due volte), dalla più costosa.
export interface CostRow {
  readonly key: string;
  readonly name: string;
  readonly millions: number;
}

export function costRows(t: Translate, lang: BenefitLanguage, data: BenefitsSnapshot): readonly CostRow[] {
  const rows: CostRow[] = [];
  const seen = new Set<number>();
  for (const measure of data.measures) {
    const row = measure.report;
    if (row === null || seen.has(row.number)) continue;
    seen.add(row.number);
    const name = measure.id === "rent" ? t`Detrazioni per l’affitto (anche dei giovani)` : pick(lang, measure.name);
    rows.push({ key: measure.id, name, millions: Math.abs(row.millions) });
  }
  return rows.sort((a, b) => b.millions - a.millions);
}

function scaleHigh(rows: readonly CostRow[]): number {
  const top = Math.max(0, ...rows.map(row => row.millions)) / 1000;
  return Math.max(1, Math.ceil(top / 4) * 4) * 1000;
}

export function benefitsTexts(t: Translate, locale: string, data: BenefitsSnapshot): Readonly<Record<string, string>> {
  const lang = benefitLanguage(locale);
  const report = data.report;
  const rows = costRows(t, lang, data);
  const texts: Record<string, string> = {
    "benefits-lead": t`Il Rapporto sulle spese fiscali ${report.edition} del MEF conta ${count(locale, report.measures)} agevolazioni fiscali, ${count(locale, report.inForce)} in vigore nel ${report.inForceYear}. Qui ne trovi ${data.measures.length} su casa, salute e lavoro autonomo: per ognuna chi può averla, secondo le norme, e come si chiede.`,
    "benefits-checked": t`Regole per le spese del ${data.rulesYear}, rilette sui testi ufficiali il ${longDate(locale, data.checkedOn)}.`,
    "benefits-cost-title": t`Quanto costano allo Stato, stima del Rapporto per il ${report.costYear}, miliardi di euro`,
    "benefits-cost-scale-high": t`${billionsFigure(locale, scaleHigh(rows))}\u00a0mld\u00a0€`,
    "benefits-cost-note": t`Gettito che lo Stato stima di non incassare nel ${report.costYear} per ogni misura. Il Rapporto avverte che le stime delle singole misure non si sommano: insieme interagiscono.`,
    "benefits-count-label": t`Agevolazioni fiscali in vigore nel ${report.inForceYear}, secondo il Rapporto sulle spese fiscali ${report.edition}`,
    "benefits-count-value": count(locale, report.inForce),
    "benefits-count-note": t`Su ${count(locale, report.measures)} censite; per ${count(locale, report.inForceQuantified)} di quelle in vigore il Rapporto stima il costo. La somma delle stime di tutte le misure è ${billionsFigure(locale, report.totalMillions)}\u00a0miliardi di gettito perso nel ${report.costYear}, ma il Rapporto avverte che non è il loro effetto insieme.`,
    "benefits-report-pages": t`Pagine del PDF: misure censite e somma delle stime a pagina ${report.measuresPage}, misure in vigore a pagina ${report.inForcePage}, avvertenza sulla somma a pagina ${report.sumWarningPage}.`
  };
  rows.forEach((row, index) => {
    texts[`benefits-cost-${String(index + 1)}-name`] = row.name;
    texts[`benefits-cost-${String(index + 1)}-value`] = t`${billionsFigure(locale, row.millions)}\u00a0mld`;
  });
  return texts;
}

// Le larghezze non dipendono dalla lingua: un t che restituisce il testo così com'è basta.
const t0: Translate = (strings, ...values) => strings.reduce((text, part, index) => text + (index ? String(values[index - 1]) : "") + part, "");

export function benefitsWidths(data: BenefitsSnapshot): Readonly<Record<string, string>> {
  const rows = costRows(t0, "it", data);
  const widths = barWidths(
    rows.map(row => row.millions),
    scaleHigh(rows)
  );
  return Object.fromEntries(rows.map((_, index) => [`benefits-cost-${String(index + 1)}`, widthStyle(widths[index] ?? 0)]));
}

// --- Le schede, scritte nell'HTML da scripts/build-agevolazioni.ts ---------------------------------

function link(item: BenefitSource, lang: BenefitLanguage): string {
  return `<a href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(pick(lang, item.label))}&nbsp;↗</a>`;
}

function sourcesLine(t: Translate, lang: BenefitLanguage, sources: readonly BenefitSource[]): string {
  return `<small class="benefit-source">${escapeHtml(t`Fonte:`)} ${sources.map(item => link(item, lang)).join(" · ")}</small>`;
}

function list(lines: readonly Bilingual[], lang: BenefitLanguage): string {
  return `<ul class="benefit-list">${lines.map(line => `<li>${escapeHtml(pick(lang, line))}</li>`).join("")}</ul>`;
}

function reportLine(t: Translate, locale: string, data: BenefitsSnapshot, measure: BenefitMeasure): string {
  const lang = benefitLanguage(locale);
  const row = measure.report;
  if (row === null) return `<p>${escapeHtml(t`Il Rapporto sulle spese fiscali non stima questa misura.`)}</p>`;
  const frequency =
    row.frequency === null
      ? t`Il Rapporto non ne pubblica la frequenza.`
      : t`Frequenza pubblicata: ${count(locale, row.frequency)}, cioè quante volte la misura compare nelle dichiarazioni (una persona può contare più volte; il Rapporto non dice di quale anno).`;
  const main = t`Misura ${row.number} del Rapporto ${data.report.edition}, pagina ${row.page}: lo Stato stima di non incassare ${millionsFigure(locale, row.millions)}\u00a0milioni di euro nel ${data.report.costYear}.`;
  const note = row.note === null ? "" : ` ${pick(lang, row.note)}`;
  return `<p>${escapeHtml(`${main} ${frequency}${note}`)} ${link(data.report.source, lang)}</p>`;
}

export function benefitCardMarkup(t: Translate, locale: string, data: BenefitsSnapshot, measure: BenefitMeasure): string {
  const lang = benefitLanguage(locale);
  const requirements = measure.requirements
    .map(item => `<li id="scheda-${measure.id}-${escapeHtml(item.id)}">${escapeHtml(pick(lang, item.text))} ${sourcesLine(t, lang, item.sources)}</li>`)
    .join("");
  const uncertain =
    measure.uncertain.length === 0 ? "" : `<h4 class="benefit-heading">${escapeHtml(t`Ancora da confermare`)}</h4>${list(measure.uncertain, lang)}`;
  return [
    `<details class="card-details benefit-card" id="scheda-${measure.id}">`,
    `<summary><span class="benefit-card-name">${escapeHtml(pick(lang, measure.name))}</span><span class="benefit-card-summary">${escapeHtml(pick(lang, measure.summary))}</span></summary>`,
    `<div class="card-details-body">`,
    `<h4 class="benefit-heading">${escapeHtml(t`Chi può averla`)}</h4><ul class="benefit-list">${requirements}</ul>`,
    `<h4 class="benefit-heading">${escapeHtml(t`Quanto vale`)}</h4>${list(measure.value, lang)}`,
    `<h4 class="benefit-heading">${escapeHtml(t`Come si chiede`)}</h4>${list(measure.howTo, lang)}`,
    uncertain,
    `<h4 class="benefit-heading">${escapeHtml(t`Quanto costa allo Stato`)}</h4>${reportLine(t, locale, data, measure)}`,
    `<p class="benefit-links">${escapeHtml(t`Norma:`)} ${link(measure.law, lang)} · ${escapeHtml(t`Guida ufficiale:`)} ${link(measure.guide, lang)}</p>`,
    `</div></details>`
  ].join("");
}

export function benefitCommonRulesMarkup(t: Translate, locale: string, data: BenefitsSnapshot): string {
  const lang = benefitLanguage(locale);
  const rules = data.commonRules.map(rule => `<li>${escapeHtml(pick(lang, rule.text))} ${sourcesLine(t, lang, rule.sources)}</li>`).join("");
  return [
    `<details class="card-details benefit-card" id="regole-comuni">`,
    `<summary><span class="benefit-card-name">${escapeHtml(t`Regole comuni a più detrazioni`)}</span><span class="benefit-card-summary">${escapeHtml(t`Redditi alti e pagamenti tracciabili: valgono per diverse schede.`)}</span></summary>`,
    `<div class="card-details-body"><ul class="benefit-list">${rules}</ul></div></details>`
  ].join("");
}

export function benefitCardsMarkup(t: Translate, locale: string, data: BenefitsSnapshot): string {
  return `${data.measures.map(measure => benefitCardMarkup(t, locale, data, measure)).join("")}${benefitCommonRulesMarkup(t, locale, data)}`;
}

// --- Il risultato della verifica, scritto dal browser -----------------------------------------------

// Le classi scritte per intero, così il foglio di stile e il test che cerca le classi le trovano.
const MEASURE_CLASS: Readonly<Record<MeasureStatus, string>> = { compatible: "is-compatible", check: "is-check", unmet: "is-unmet" };
const REQUIREMENT_CLASS: Readonly<Record<RequirementStatus, string>> = { met: "is-met", check: "is-check", unmet: "is-unmet" };

export function statusLabel(t: Translate, result: MeasureResult): string {
  switch (result.status) {
    case "compatible":
      return t`Compatibile con le tue risposte`;
    case "unmet":
      return t`Non rientri`;
    case "check": {
      const open = result.requirements.filter(item => item.status === "check").length;
      return open === 1 ? t`Da verificare: 1 punto` : t`Da verificare: ${open}\u00a0punti`;
    }
  }
}

function requirementLabel(t: Translate, status: RequirementStatus): string {
  switch (status) {
    case "met":
      return t`Sì, secondo le tue risposte`;
    case "unmet":
      return t`No, secondo le tue risposte`;
    case "check":
      return t`Da verificare tu`;
  }
}

export function resultMarkup(t: Translate, locale: string, data: BenefitsSnapshot, answers: BenefitAnswers, outdated: boolean): string {
  const lang = benefitLanguage(locale);
  if (!answered(answers))
    return `<p class="income-search-hint">${escapeHtml(t`Rispondi anche solo ad alcune domande: per ogni agevolazione vedrai quali requisiti risultano dalle tue risposte e quali devi controllare tu.`)}</p>`;
  const warning = outdated
    ? `<p class="card-callout benefit-outdated">${escapeHtml(t`Queste regole valgono per le spese del ${data.rulesYear} e non sono ancora state ricontrollate per l’anno in corso: gli esiti potrebbero non valere più.`)}</p>`
    : "";
  const items = evaluateAll(data, answers)
    .map(result => {
      const note = measureNote(t, locale, result.measure, answers);
      // Per chi non rientra basta il motivo: i requisiti non soddisfatti. Gli altri restano nella scheda.
      const shown = result.status === "unmet" ? result.requirements.filter(item => item.status === "unmet") : result.requirements;
      const rows = shown
        .map(
          item =>
            `<li class="benefit-check ${REQUIREMENT_CLASS[item.status]}"><b>${escapeHtml(requirementLabel(t, item.status))}</b> <span>${escapeHtml(pick(lang, item.requirement.text))}</span></li>`
        )
        .join("");
      return [
        `<li class="benefit-result ${MEASURE_CLASS[result.status]}">`,
        `<p class="benefit-result-head"><span class="benefit-result-name">${escapeHtml(pick(lang, result.measure.name))}</span><span class="benefit-status ${MEASURE_CLASS[result.status]}">${escapeHtml(statusLabel(t, result))}</span></p>`,
        `<ul class="benefit-checks">${rows}</ul>`,
        note === null || result.status === "unmet" ? "" : `<p class="benefit-note">${escapeHtml(note)}</p>`,
        `<p class="benefit-more"><a href="#scheda-${result.measure.id}" data-open-card="scheda-${result.measure.id}">${escapeHtml(t`Requisiti, fonti e come si chiede`)}&nbsp;↓</a></p>`,
        `</li>`
      ].join("");
    })
    .join("");
  return `${warning}<ol class="benefit-results">${items}</ol>`;
}
