// /agevolazioni sul modello A2. Frasi, barre e schede sono già nell'HTML: le scrivono
// scripts/build-leads.ts e scripts/build-agevolazioni.ts da src/site/agevolazioni-model.ts. Qui resta
// quello che ha bisogno del browser: la riscrittura delle frasi dallo snapshot arrivato e la verifica
// dei requisiti sulle risposte del lettore.
//
// Le risposte restano nella pagina: non vanno nell'indirizzo, non si salvano e non partono verso nessun
// server. La verifica non calcola l'imposta di nessuno e non dice mai «ti spetta»: dice quali requisiti
// risultano dalle risposte, quali no e quali deve controllare il lettore.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { benefitsTexts, benefitsWidths, NO_ANSWERS, resultMarkup, rulesOutdated, type BenefitAnswers } from "./agevolazioni-model.ts";
import { parseIncomeInput } from "./income-classes.ts";
import { escapeHtml } from "./text.ts";
import type { BenefitsSnapshot } from "./types.ts";

function renderTexts(data: BenefitsSnapshot): void {
  const texts = benefitsTexts(t, LOCALE_TAG, data);
  const widths = benefitsWidths(data);
  for (const node of document.querySelectorAll("main [data-lead]")) {
    if (!(node instanceof HTMLElement)) continue;
    const text = texts[node.dataset["lead"] ?? ""];
    if (text !== undefined && node.textContent !== text) node.textContent = text;
  }
  for (const node of document.querySelectorAll("main [data-lead-width]")) {
    if (!(node instanceof HTMLElement)) continue;
    const width = widths[node.dataset["leadWidth"] ?? ""];
    if (width !== undefined) node.style.width = width;
  }
}

const NUMBER_FIELDS = ["income", "age", "revenue", "employment"] as const;
const CHOICE_FIELDS = ["home", "health", "works", "work"] as const;

type NumberField = (typeof NUMBER_FIELDS)[number];
type ChoiceField = (typeof CHOICE_FIELDS)[number];

function numberInput(field: NumberField): HTMLInputElement | null {
  const node = document.getElementById(`benefits-${field}`);
  return node instanceof HTMLInputElement ? node : null;
}

function choiceInput(field: ChoiceField): HTMLSelectElement | null {
  const node = document.getElementById(`benefits-${field}`);
  return node instanceof HTMLSelectElement ? node : null;
}

// Le risposte dal modulo: un campo vuoto o non valido vale «non ha risposto». Un'età o un importo che non
// si leggono come numero segnano il campo con aria-invalid e lo dicono sotto il modulo.
interface ReadAnswers {
  readonly answers: BenefitAnswers;
  readonly invalid: readonly NumberField[];
}

function readAnswers(): ReadAnswers {
  const values: Record<NumberField, number | null> = { income: null, age: null, revenue: null, employment: null };
  const invalid: NumberField[] = [];
  for (const field of NUMBER_FIELDS) {
    const input = numberInput(field);
    if (input === null) continue;
    const parsed = parseIncomeInput(input.value, LOCALE_TAG);
    const bad = parsed.kind === "invalid" || (parsed.kind === "value" && field !== "income" && parsed.value < 0);
    input.setAttribute("aria-invalid", String(bad));
    if (bad) invalid.push(field);
    else if (parsed.kind === "value") values[field] = parsed.value;
  }
  const choices: Record<ChoiceField, string | null> = { home: null, health: null, works: null, work: null };
  for (const field of CHOICE_FIELDS) {
    const value = choiceInput(field)?.value ?? "";
    choices[field] = value === "" ? null : value;
  }
  return { answers: { ...NO_ANSWERS, ...values, ...choices }, invalid };
}

function invalidHint(): string {
  return `<p class="income-search-hint is-invalid">${escapeHtml(t`Un campo non è un numero. Scrivi solo cifre, per esempio 25.000.`)}</p>`;
}

function bindForm(data: BenefitsSnapshot): void {
  const form = document.getElementById("benefits-form");
  const output = document.getElementById("benefits-result");
  if (!(form instanceof HTMLFormElement) || !(output instanceof HTMLElement)) return;
  const outdated = rulesOutdated(data, new Date());
  // Si riscrive solo se l'esito cambia: chi ha appena scritto e clicca un link dell'esito fa perdere il
  // fuoco al campo, che lancia «change»; riscrivere lo stesso HTML in quel momento toglieva il link
  // sotto il dito e il clic andava perso.
  let shown = "";
  const render = (): void => {
    const { answers, invalid } = readAnswers();
    const markup = `${invalid.length > 0 ? invalidHint() : ""}${resultMarkup(t, LOCALE_TAG, data, answers, outdated)}`;
    if (markup === shown) return;
    shown = markup;
    output.innerHTML = markup;
  };
  let pending: ReturnType<typeof setTimeout> | undefined;
  const now = (): void => {
    clearTimeout(pending);
    render();
  };
  form.addEventListener("submit", event => {
    event.preventDefault();
    now();
  });
  form.addEventListener("change", now);
  form.addEventListener("input", () => {
    clearTimeout(pending);
    pending = setTimeout(render, 400);
  });
  // Il link «Requisiti, fonti e come si chiede» apre la scheda prima che il browser ci scorra.
  output.addEventListener("click", event => {
    const anchor = event.target instanceof Element ? event.target.closest("a[data-open-card]") : null;
    if (!(anchor instanceof HTMLAnchorElement)) return;
    const card = document.getElementById(anchor.dataset["openCard"] ?? "");
    if (card instanceof HTMLDetailsElement) card.open = true;
  });
  for (const field of NUMBER_FIELDS) {
    const input = numberInput(field);
    if (input) input.disabled = false;
  }
  for (const field of CHOICE_FIELDS) {
    const input = choiceInput(field);
    if (input) input.disabled = false;
  }
  form.removeAttribute("aria-busy");
  // Anche risposte ripristinate dal browser ricevono subito il loro esito.
  render();
}

export function renderBenefitsPage(data: BenefitsSnapshot): void {
  renderTexts(data);
  bindForm(data);
}

// Senza lo snapshot la verifica non può rispondere: lo dice invece di restare spenta. Le schede restano
// quelle scritte nell'HTML, leggibili lo stesso.
export function showBenefitsUnavailable(): void {
  const form = document.getElementById("benefits-form");
  const output = document.getElementById("benefits-result");
  form?.removeAttribute("aria-busy");
  if (output)
    output.innerHTML = `<p class="income-search-hint is-invalid">${escapeHtml(
      t`Non è stato possibile caricare le regole: la verifica non è disponibile. Le schede qui sotto restano leggibili; ricarica la pagina per riprovare.`
    )}</p>`;
}

// Un link a una scheda (#spese-sanitarie) la apre.
export function restoreBenefitsLocation(): void {
  const id = window.location.hash.slice(1);
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  if (target instanceof HTMLDetailsElement) target.open = true;
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  target.scrollIntoView({ block: "start" });
}
