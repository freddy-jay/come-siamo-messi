// /risparmio-e-debito: frasi, cifre, barre e pile sono già nell'HTML (le scrive scripts/build-leads.ts da
// src/site/savings-debt-model.ts), e a dati arrivati la pagina le riscrive con le stesse funzioni, così
// segue lo snapshot anche quando l'HTML è indietro. Qui restano le tabelle dei dettagli.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { cardTableMarkup } from "./card-table.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import { writeLeads } from "./lead-writer.ts";
import {
  savingsDebtClasses,
  savingsDebtHeights,
  savingsDebtTables,
  savingsDebtTexts,
  savingsDebtWidths,
  type SavingsDebtData,
  type SavingsDebtTables
} from "./savings-debt-model.ts";
import type { DebtSnapshot, PlaygroundController, SavingsDebtSnapshot } from "./types.ts";
import type { AppContext } from "./context.ts";

function renderTexts(data: SavingsDebtData): void {
  writeLeads({
    texts: savingsDebtTexts(t, LOCALE_TAG, data),
    widths: savingsDebtWidths(data),
    heights: savingsDebtHeights(data),
    classes: savingsDebtClasses(data)
  });
}

const TABLE_KINDS: readonly (keyof SavingsDebtTables)[] = [
  "italy",
  "countries",
  "assets",
  "rateCountries",
  "rateYears",
  "bondYears",
  "budgetYears",
  "interestYears"
];

function isTableKind(value: string | undefined): value is keyof SavingsDebtTables {
  return TABLE_KINDS.some(kind => kind === value);
}

function renderTables(data: SavingsDebtData): void {
  const tables = savingsDebtTables(t, LOCALE_TAG, data);
  for (const node of document.querySelectorAll("[data-sd-table]")) {
    if (!(node instanceof HTMLElement)) continue;
    const kind = node.dataset["sdTable"];
    const table = isTableKind(kind) ? tables[kind] : null;
    if (table === null) continue;
    node.innerHTML = cardTableMarkup(table);
    const box = node.querySelector(".card-table");
    if (!(box instanceof HTMLElement)) continue;
    // La prima colonna (l'anno, il paese, la voce) resta ferma quando la tabella scorre di lato.
    box.classList.add("has-sticky-first");
    bindScrollEdge(box);
  }
}

export function createSavingsDebtController(data: SavingsDebtData): PlaygroundController {
  return {
    render() {
      renderTexts(data);
      renderTables(data);
    },
    bind() {
      // Nessun comando da legare: la pagina si legge scorrendo.
    }
  };
}

// A dati arrivati (src/site/pages.ts): le scritte e le tabelle. La pagina non ha grafici ECharts.
export function startPage(context: AppContext, [sectors, debt]: readonly [SavingsDebtSnapshot, DebtSnapshot]): void {
  const page = createSavingsDebtController({ sectors, debt });
  context.playgrounds.set("savingsDebt", page);
  page.render();
}
