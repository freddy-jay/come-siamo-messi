// Il bilancio in 4 domande: un percorso guidato fra pagine che esistono già, sul modello della
// «America's Finance Guide» del Tesoro americano (entrate, spese, deficit, debito, un capitolo per
// passo). Nessuna pagina nuova e nessuna cifra nuova: ogni capitolo è una pagina del sito (o una
// voce della home, quando la pagina non c'è) che dà già la sua risposta.
//
//   1. Entrate        /#da-dove-arrivano      la composizione delle entrate in home
//   2. Spese          /previsto-e-speso       autorizzato e pagato
//   3. Da finanziare  /#da-finanziare         la differenza fra autorizzazioni e previsioni
//   4. Debito         /debito-pubblico
//
// Le domande dei passi 2 e 4 sono le stesse chiavi t`…` di NAV_LINKS (src/site/app/nav.ts).
// I passi 1 e 3 indicano due risposte distinte della home, con una domanda propria; il passo 3
// usa la parola del sito («da finanziare», mai «deficit»).
//
// Foglia senza DOM e senza stato, come leads.ts: la usano scripts/build-budget-path.ts, che scrive
// la striscia nelle pagine di spese e debito e due rimandi compatti nella home, in italiano e in
// inglese. Il percorso si può seguire anche senza JavaScript, senza alterare le quattro domande
// del racconto della home. Il test controlla le copie e le risposte raggiunte.
import { escapeHtml } from "./text.ts";
import type { Translate } from "./types.ts";

export type BudgetStepId = "revenue" | "spending" | "gap" | "debt";

export type BudgetPathLanguage = "it" | "en";

export interface BudgetStep {
  readonly id: BudgetStepId;
  // L'indirizzo italiano: in inglese lo traduce budgetStepHref.
  readonly path: string;
  // Il nome corto del passo, nella fila dei quattro.
  readonly label: string;
  // La domanda a cui risponde la pagina: per i passi nel menu, quella di NAV_LINKS.
  readonly question: string;
}

export function budgetPath(t: Translate): readonly BudgetStep[] {
  return [
    { id: "revenue", path: "/#da-dove-arrivano", label: t`Entrate`, question: t`Da dove arrivano le entrate dello Stato?` },
    { id: "spending", path: "/previsto-e-speso", label: t`Spese`, question: t`Quanto è stato pagato dell’autorizzato?` },
    { id: "gap", path: "/#da-finanziare", label: t`Da finanziare`, question: t`Quanto resta da finanziare?` },
    { id: "debt", path: "/debito-pubblico", label: t`Debito`, question: t`Quanto debito abbiamo e chi lo possiede?` }
  ];
}

// L'indirizzo nella forma che il server risponde senza redirect: /en#conti e /en?detail=…, non
// /en/#conti o /en/?detail=… (vercel.json ha trailingSlash: false). localHref di app/i18n.ts non
// conosce la home con una domanda nell'indirizzo, per questo il percorso ha la sua regola.
export function budgetStepHref(path: string, lang: BudgetPathLanguage): string {
  if (lang === "it") return path;
  if (path === "/") return "/en";
  if (path.startsWith("/#") || path.startsWith("/?")) return `/en${path.slice(1)}`;
  return `/en${path}`;
}

// «Continua: quanto resta da finanziare?» come gli altri link al capitolo successivo: dopo i due
// punti la domanda riparte minuscola. Le quattro domande cominciano con una parola comune (Da,
// Quanto; Where, How), mai con un nome proprio, e il test lo controlla.
function lowerFirst(text: string): string {
  return text.charAt(0).toLocaleLowerCase("it-IT") + text.slice(1);
}

// La striscia del percorso: il capitolo e la sua domanda, i quattro passi come link (quello di
// questa pagina con aria-current="step") e, se c'è un passo dopo, il link al capitolo successivo
// nella forma di tutte le pagine (<p class="next-chapter">, freccia attaccata con &nbsp;).
export function budgetPathHtml(t: Translate, lang: BudgetPathLanguage, current: BudgetStepId): string {
  const steps = budgetPath(t);
  const index = steps.findIndex(step => step.id === current);
  const here = steps[index];
  if (here === undefined) return "";
  const next = steps[index + 1];
  const title = t`Il bilancio in 4 domande`;
  const items = steps
    .map(
      (step, position) =>
        `<li><a href="${budgetStepHref(step.path, lang)}"${step.id === current ? ' aria-current="step"' : ""}><span class="budget-path-number">${position + 1}</span> ${escapeHtml(step.label)}</a></li>`
    )
    .join("");
  const continueLink = next
    ? `<p class="next-chapter"><a href="${budgetStepHref(next.path, lang)}">${escapeHtml(t`Continua: ${lowerFirst(next.question)}`)}&nbsp;→</a></p>`
    : "";
  return `<nav class="budget-path" aria-label="${escapeHtml(title)}" data-budget-path="${current}"><p class="eyebrow"><span></span> ${escapeHtml(title)}</p><p class="budget-path-head">${escapeHtml(t`Capitolo ${index + 1} di ${steps.length}`)} · ${escapeHtml(here.question)}</p><ol class="budget-path-steps">${items}</ol>${continueLink}</nav>`;
}

// Nella home il percorso usa solo un link dopo ogni risposta coinvolta, senza una seconda
// numerazione. Riusa i passi del percorso, così la tappa successiva non può divergere dalla striscia.
export const HOME_BUDGET_STEPS = ["revenue", "gap"] as const;

export function budgetContinuationHtml(t: Translate, lang: BudgetPathLanguage, current: (typeof HOME_BUDGET_STEPS)[number]): string {
  const steps = budgetPath(t);
  const next = steps[steps.findIndex(step => step.id === current) + 1];
  if (next === undefined) return "";
  return `<p class="step-card-link" data-budget-continue="${current}"><a href="${budgetStepHref(next.path, lang)}">${escapeHtml(t`Percorso sul bilancio. Continua: ${lowerFirst(next.question)}`)}&nbsp;→</a></p>`;
}

export function budgetContinuationStart(current: (typeof HOME_BUDGET_STEPS)[number]): string {
  return `<!-- percorso:${current}:inizio (scritto da scripts/build-budget-path.ts) -->`;
}

export const BUDGET_CONTINUATION_END = "<!-- percorso:continua:fine -->";

// I segnaposto fra cui scripts/build-budget-path.ts scrive la striscia nelle pagine.
export const BUDGET_PATH_START = "<!-- percorso:inizio (scritto da scripts/build-budget-path.ts) -->";
export const BUDGET_PATH_END = "<!-- percorso:fine -->";

// La home non porta la striscia: conserva il racconto in quattro domande del modello A2.
// I capitoli 1 e 3 raggiungono #da-dove-arrivano e #da-finanziare, con i soli rimandi compatti.
export const BUDGET_PATH_PAGES = [
  { page: "previsto-e-speso", current: "spending" },
  { page: "debito-pubblico", current: "debt" }
] as const satisfies readonly { readonly page: string; readonly current: BudgetStepId }[];
