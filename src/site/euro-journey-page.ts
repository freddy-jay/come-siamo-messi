// /viaggio-di-un-euro sul modello A2. Tutto il disegno è già nell'HTML: frasi, cifre, il waterfall e le
// barre dei panieri le scrive scripts/build-leads.ts da src/site/euro-journey-model.ts, e i dettagli si
// aprono da soli (<details>). Qui resta quello che arriva con lo snapshot: le frasi e le barre riscritte se
// lo snapshot arrivato dice altro, le tre tabelle dei dettagli, il litro di benzina e le aliquote IVA con
// la loro norma. Nessun grafico ECharts: la pagina non ha linee né anni da scegliere.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { journeyTables, journeyTexts, journeyClasses, journeyWidths, litreSentence, type JourneyTable } from "./euro-journey-model.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { assertNever } from "./errors.ts";
import type { EuroJourneyLawId, EuroJourneyRate, EuroJourneySnapshot } from "./types.ts";

// Che cosa dice ognuna delle due regole su cui poggia il litro di benzina.
function lawName(id: EuroJourneyLawId): string {
  switch (id) {
    case "petrolVat":
      return t`La benzina paga l’IVA ordinaria`;
    case "vatOnExcise":
      return t`L’IVA si calcola sul prezzo che comprende già l’accisa`;
    default:
      return assertNever(id, "lawName");
  }
}

// Le scritte e le barre riscritte dallo snapshot arrivato, con le stesse funzioni di scripts/build-leads.ts:
// se l'HTML è indietro rispetto ai dati, a dati arrivati la pagina dice quello che dice lo snapshot.
function renderTexts(data: EuroJourneySnapshot): void {
  const texts = journeyTexts(t, LOCALE_TAG, data);
  const widths = journeyWidths(data);
  const classes = journeyClasses(data);
  for (const node of document.querySelectorAll("main [data-lead-class]")) {
    if (!(node instanceof HTMLElement)) continue;
    const value = classes?.[node.dataset["leadClass"] ?? ""];
    if (value !== undefined) node.className = value;
  }
  for (const node of document.querySelectorAll("main [data-lead]")) {
    if (!(node instanceof HTMLElement)) continue;
    const text = texts?.[node.dataset["lead"] ?? ""];
    if (text !== undefined && node.textContent !== text) node.textContent = text;
  }
  for (const node of document.querySelectorAll("main [data-lead-width]")) {
    if (!(node instanceof HTMLElement)) continue;
    const width = widths?.[node.dataset["leadWidth"] ?? ""];
    if (width !== undefined && node.style.width !== width) node.style.width = width;
  }
}

// Una tabella dei dettagli, come su /ricchezza: la prima colonna nomina la riga, le altre sono le cifre; la
// didascalia sta fuori dal riquadro che scorre, e chi usa un lettore di schermo la trova come nome.
function tableMarkup(table: JourneyTable, whole: boolean): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table${whole ? " is-whole" : ""}" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderTables(data: EuroJourneySnapshot): void {
  const tables = journeyTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-journey-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["journeyTable"];
    const table = kind === "steps" ? tables.steps : kind === "cases" ? tables.cases : kind === "baskets" ? tables.baskets : null;
    if (table === null) continue;
    // Il viaggio passaggio per passaggio si legge intero: la sua ultima riga chiude il conto.
    node.innerHTML = tableMarkup(table, kind === "steps");
    // Una tabella più larga del telefono scorre nel suo riquadro, e il bordo destro sfuma finché c'è
    // altro da vedere (data-more).
    const box = node.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  }
}

// Le aliquote IVA dei tre panieri per aliquota: parametri curati a mano, ognuno con la sua norma e il link
// al testo ufficiale. Il riferimento resta in italiano anche nella pagina inglese: è il nome della fonte.
function renderLaws(data: EuroJourneySnapshot): void {
  const node = document.querySelector("[data-journey-laws]");
  if (!(node instanceof HTMLElement)) return;
  const rates = numberFormat(LOCALE_TAG, { maximumFractionDigits: 2 });
  const dates = new Intl.DateTimeFormat(LOCALE_TAG, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  // «1° ottobre 2013» in italiano: il primo del mese si scrive con l'ordinale.
  const day = (iso: string): string => {
    const date = new Date(`${iso}T00:00:00Z`);
    const text = dates.format(date);
    return LOCALE_TAG.startsWith("it") && date.getUTCDate() === 1 ? text.replace(/^1 /, "1° ") : text;
  };
  const since = (entry: EuroJourneyRate): string => (entry.since === null ? t`già nel ${data.coverage.startYear}` : t`dal ${day(entry.since)}`);
  const site = (url: string): string => (new URL(url).hostname === "eur-lex.europa.eu" ? "EUR-Lex" : "Normattiva");
  const item = (label: string, entry: EuroJourneyRate): string =>
    `<li>${escapeHtml(label)}: ${escapeHtml(entry.reference)} · <a href="${escapeHtml(entry.url)}" target="_blank" rel="noreferrer">${site(entry.url)}&nbsp;↗</a></li>`;
  const laws = data.source.laws.map(
    law =>
      `<li>${escapeHtml(lawName(law.id))}: ${escapeHtml(law.reference)} · <a href="${escapeHtml(law.url)}" target="_blank" rel="noreferrer">${site(law.url)}&nbsp;↗</a></li>`
  );
  node.innerHTML = `<ul class="journey-laws">${[
    ...data.rates.vatStandard.map(entry => item(t`IVA ordinaria al ${rates.format(entry.rate)}% (vestiti e telefono), ${since(entry)}`, entry)),
    ...data.rates.vatReduced.map(entry => item(t`IVA ridotta al ${rates.format(entry.rate)}% (bar e ristorante)`, entry)),
    ...data.rates.vatSuperReduced.map(entry => item(t`IVA minima al ${rates.format(entry.rate)}% (pane e latte)`, entry)),
    ...laws
  ].join("")}</ul>`;
}

function renderLitre(data: EuroJourneySnapshot): void {
  const node = document.querySelector("[data-journey-litre]");
  if (!(node instanceof HTMLElement)) return;
  node.textContent = litreSentence(t, LOCALE_TAG, data) ?? t`Il Bollettino petrolifero non ha ancora la media di quest’anno: la sola benzina non ha il dato.`;
}

export function renderJourneyPage(data: EuroJourneySnapshot): void {
  renderTexts(data);
  renderTables(data);
  renderLaws(data);
  renderLitre(data);
}

// Senza lo snapshot frasi e barre restano quelle scritte nell'HTML; le tabelle dei dettagli lo dicono nel
// loro riquadro, invece di restare vuote senza spiegazione.
export function showJourneyUnavailable(): void {
  for (const node of document.querySelectorAll("[data-journey-table], [data-journey-laws], [data-journey-litre]")) {
    node.textContent = t`I dati non sono arrivati: la tabella non è disponibile. Ricarica la pagina per riprovare, oppure scarica il file dei dati qui sotto.`;
  }
}

// I link della pagina di prima portano ancora alla domanda giusta: la scala dei 100 euro (#journey-coins,
// #viaggio, le ancore del prototipo) alla prima domanda, i carrelli, il litro di benzina e le aliquote
// (#journey-carts, #journey-fuel, #journey-laws-more) alla terza, che ne tiene i dati nei dettagli. ?anno=
// era l'anno del litro, che la pagina non sceglie più: esce dall'indirizzo.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "journey-coins": "viaggio",
  "journey-coins-details": "viaggio",
  journey: "viaggio",
  assumptions: "stipendio-medio",
  "journey-carts": "carrelli",
  "journey-carts-details": "carrelli",
  baskets: "carrelli",
  "journey-fuel": "carrelli",
  "journey-fuel-details": "carrelli",
  "journey-laws-more": "carrelli"
};

export function restoreJourneyLocation(): void {
  const url = new URL(window.location.href);
  const legacy = url.searchParams.has("anno");
  url.searchParams.delete("anno");
  const asked = url.hash.slice(1);
  const id = LEGACY_ANCHORS[asked] ?? asked;
  const target = id ? document.getElementById(id) : null;
  const address = `${url.pathname}${url.search}`;
  if (!target) {
    if (legacy) window.history.replaceState(window.history.state, "", `${address}${url.hash}`);
    return;
  }
  if (legacy || asked !== id) window.history.replaceState(window.history.state, "", `${address}#${id}`);
  if (asked === id) return;
  target.scrollIntoView({ block: "start" });
}
