// /viaggio-di-un-euro su «Il dato parla da sé». Tutto il disegno è già nell'HTML: frasi, cifre, binari,
// pile e barre li scrive scripts/build-leads.ts da src/site/euro-journey-model.ts, e i dettagli si aprono da soli
// (<details>). Qui resta quello che arriva con lo snapshot: le frasi e i disegni riscritti se lo snapshot
// arrivato dice altro, le cinque tabelle dei dettagli, il litro di benzina e le aliquote IVA con la loro
// norma, e i disegni che entrano quando arrivano in vista. Nessun grafico ECharts.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { cardTableMarkup } from "./card-table.ts";
import {
  DEFAULT_PICK,
  JOURNEY_PICKS,
  journeyClasses,
  journeyHeights,
  journeyTables,
  journeyTexts,
  journeyWidths,
  litreSentence,
  type JourneyPick
} from "./euro-journey-model.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { assertNever } from "./errors.ts";
import type { EuroJourneyLawId, EuroJourneyRate, EuroJourneySnapshot } from "./types.ts";
import type { AppContext } from "./context.ts";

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

// Le scritte, le larghezze, le altezze e le classi riscritte dallo snapshot arrivato, con le stesse
// funzioni di scripts/build-leads.ts (SITO-03). Di solito non cambia niente.
function renderTexts(data: EuroJourneySnapshot): void {
  writeLeads({ texts: journeyTexts(t, LOCALE_TAG, data), widths: journeyWidths(data), heights: journeyHeights(data), classes: journeyClasses(data) });
  // writeLeads rimette la frase della scelta di partenza: torna quella del bottone premuto.
  showPick(pickedNow());
}

// ---------------------------------------------------------------------------
// Azienda, Lordo, Netto, Acquisti: la scelta di una tappa nella prima domanda
// ---------------------------------------------------------------------------

const isPick = (value: string | undefined): value is JourneyPick => JOURNEY_PICKS.some(id => id === value);

// La tappa scelta si legge dal bottone premuto: lo stato sta nella pagina, non in una variabile.
function pickedNow(): JourneyPick {
  const pressed = document.querySelector<HTMLElement>('[data-journey-picker] button[aria-pressed="true"]');
  const value = pressed?.dataset["pick"];
  return isPick(value) ? value : DEFAULT_PICK;
}

// Preme il bottone, evidenzia la sua tappa e mette la sua frase nella riga che il lettore di schermo
// annuncia (aria-live="polite"). Le quattro frasi stanno già nell'HTML, scritte da scripts/build-leads.ts
// e riscritte dallo snapshot arrivato: il bottone funziona anche prima dei dati. Una frase uguale non si
// riscrive, così non la si annuncia due volte.
function showPick(pick: JourneyPick): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-journey-picker] button[data-pick]")) {
    const on = button.dataset["pick"] === pick;
    button.setAttribute("aria-pressed", String(on));
    button.classList.toggle("active", on);
  }
  for (const stage of document.querySelectorAll<HTMLElement>(".journey-flow [data-pick-stage]")) {
    stage.classList.toggle("is-picked", stage.dataset["pickStage"] === pick);
  }
  const live = document.querySelector("[data-journey-pick-live]");
  const source = document.querySelector(`[data-pick-note="${pick}"]`);
  if (!(live instanceof HTMLElement) || source === null) return;
  const text = source.textContent;
  if (live.textContent !== text) live.textContent = text;
}

function bindPicker(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-journey-picker] button[data-pick]")) {
    button.addEventListener("click", () => {
      const value = button.dataset["pick"];
      if (isPick(value)) showPick(value);
    });
  }
}

function renderTables(data: EuroJourneySnapshot): void {
  const tables = journeyTables(t, LOCALE_TAG, data);
  if (tables === null) return;
  for (const node of document.querySelectorAll("[data-journey-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["journeyTable"];
    const table =
      kind === "steps"
        ? tables.steps
        : kind === "cases"
          ? tables.cases
          : kind === "baskets"
            ? tables.baskets
            : kind === "uses"
              ? tables.uses
              : kind === "countries"
                ? tables.countries
                : null;
    if (table === null) continue;
    // Il viaggio passaggio per passaggio e lo scontrino si leggono interi: l'ultima riga chiude il conto.
    node.innerHTML = cardTableMarkup(table, kind === "steps" || kind === "uses");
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
    ...data.rates.vatStandard.map(entry => item(t`IVA ordinaria al ${rates.format(entry.rate)}% (vestiti e scarpe), ${since(entry)}`, entry)),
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

// I disegni fuori dallo schermo entrano quando arrivano in vista (src/site/reveal.ts): non aspettano i
// dati, perché sono già nell'HTML.
export function bindJourneyPage(): void {
  bindReveals(document);
  bindPicker();
  bindReplay();
}

// «Rivedi il viaggio»: un comando secondario. Il viaggio della prima domanda sta quasi sempre nel primo
// schermo, e il disegno in vista all'avvio resta fermo e finito. Il bottone rifà solo il distacco: tappa
// dopo tappa il pezzo che esce è per un attimo del colore di quello che resta, poi torna tratteggiato. Le
// tappe, le cifre e le lunghezze restano sempre in vista: il movimento non toglie mai i dati. Non compare
// per chi ha chiesto meno movimento, né senza JavaScript (hidden nell'HTML).
function bindReplay(): void {
  const row = document.querySelector("[data-journey-replay]");
  const flow = document.querySelector(".journey-flow[data-reveal]");
  if (!(row instanceof HTMLElement) || !(flow instanceof HTMLElement)) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const button = row.querySelector("button");
  if (!(button instanceof HTMLButtonElement)) return;
  row.hidden = false;
  button.addEventListener("click", () => {
    delete flow.dataset["replay"];
    // Una lettura della misura fa ripartire l'animazione dall'inizio.
    flow.getBoundingClientRect();
    flow.dataset["replay"] = "on";
  });
}

// Porta il bersaglio in cima e ce lo tiene per pochi fotogrammi: anche il browser scorre verso l'ancora, con
// lo scorrimento morbido di styles.css, e l'ultimo tratto della sua animazione arrivava un fotogramma dopo.
const HELD_FRAMES = 4;

function landOn(target: Element, frames = HELD_FRAMES): void {
  target.scrollIntoView({ block: "start", behavior: "instant" });
  if (frames > 0)
    requestAnimationFrame(() => {
      landOn(target, frames - 1);
    });
}

// Quanto può essere lontano dalla cima un bersaglio su cui la pagina è appena arrivata, in pixel.
const LANDING_REACH = 240;

// Chi è arrivato con #prezzi legge dentro dettagli già aperti: la tabella che si scrive sopra non lo sposta.
// Il browser che ancora da solo lo scorrimento non lascia differenza; Safari sì, e la si toglie qui.
function keepHashTarget(write: () => void): void {
  const id = window.location.hash.slice(1);
  const target = id === "" ? null : document.getElementById(id);
  if (target?.closest("details[open]") == null) {
    write();
    return;
  }
  const before = target.getBoundingClientRect().top;
  write();
  if (Math.abs(before) < LANDING_REACH) {
    landOn(target);
    return;
  }
  const moved = target.getBoundingClientRect().top - before;
  if (moved !== 0) window.scrollBy({ top: moved, behavior: "instant" });
}

export function renderJourneyPage(data: EuroJourneySnapshot): void {
  renderTexts(data);
  keepHashTarget(() => {
    renderTables(data);
  });
  renderLaws(data);
  renderLitre(data);
}

// Senza lo snapshot frasi e disegni restano quelli scritti nell'HTML; le tabelle dei dettagli lo dicono nel
// loro riquadro, invece di restare vuote senza spiegazione.
export function showUnavailable(): void {
  for (const node of document.querySelectorAll("[data-journey-table], [data-journey-laws], [data-journey-litre]")) {
    node.textContent = t`I dati non sono arrivati: la tabella non è disponibile. Ricarica la pagina per riprovare, oppure scarica il file dei dati qui sotto.`;
  }
}

// I link delle pagine di prima portano ancora alla domanda giusta: la scala dei 100 euro (#journey-coins,
// le ancore del prototipo) alla prima domanda, che oggi è il viaggio tappa per tappa, che nei dettagli ha anche il caso dello stipendio medio; la
// vecchia domanda sullo stipendio medio (#stipendio-medio) a quella sui tre stipendi; i carrelli, il litro
// di benzina e le aliquote (#carrelli, #journey-carts, #journey-fuel, #journey-laws-more) alle
// tasse dentro i prezzi (#prezzi), nei dettagli della domanda sugli altri euro, che si aprono da soli. ?anno= era l'anno del litro, che la pagina non sceglie più: esce dall'indirizzo.
const LEGACY_ANCHORS: Readonly<Record<string, string>> = {
  "journey-coins": "viaggio",
  "journey-coins-details": "viaggio",
  journey: "viaggio",
  assumptions: "viaggio",
  "stipendio-medio": "stipendi",
  "stipendio-medio-dettagli": "stipendi-dettagli",
  carrelli: "prezzi",
  "carrelli-dettagli": "prezzi",
  "prezzi-dettagli": "prezzi",
  "journey-carts": "prezzi",
  "journey-carts-details": "prezzi",
  baskets: "prezzi",
  "journey-fuel": "prezzi",
  "journey-fuel-details": "prezzi",
  "journey-laws-more": "prezzi"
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
  // Dentro i dettagli lo scorrimento è istantaneo: la tabella che arriva con i dati sta sopra il bersaglio, e
  // la posizione si tiene ferma (keepHashTarget) solo se lo scorrimento è già finito.
  const details = target.closest("details");
  if (details !== null) {
    details.open = true;
    landOn(target);
    return;
  }
  if (asked === id) return;
  target.scrollIntoView({ block: "start" });
}

// A modulo arrivato, prima dei dati: i pulsanti delle tappe funzionano già, le frasi sono nell'HTML.
export function preparePage(): void {
  restoreJourneyLocation();
  bindJourneyPage();
}

// A dati arrivati (src/site/pages.ts): frasi e barre riscritte se lo snapshot dice altro, le tabelle, il
// litro di benzina e le aliquote IVA.
export function startPage(_context: AppContext, data: EuroJourneySnapshot): void {
  renderJourneyPage(data);
}
