// Pagina "Previsto e speso": quanto era autorizzato, quanto e' stato impegnato e quanto
// pagato davvero, per spese finali ed entrate finali dell'ultimo anno pubblicato.

import { executionTotals } from "./budget.ts";
import { elements } from "./dom.ts";
import { decimalFormatter, escapeHtml, formatBillions } from "./format.ts";
import { t } from "./i18n.ts";
import { analysisSource } from "./playground.ts";
import { state } from "./state.ts";

// Pagina "Previsto e speso": i tre numeri dell'ultimo anno, per spese finali ed entrate finali.
export function renderExecutionSummary() {
  const spending = state.analyses.budgetExecution.at(-1);
  const revenue = state.analyses.revenueCollection.find(row => row.year === spending.year) ?? state.analyses.revenueCollection.at(-1);
  const out = executionTotals(spending, true);
  const inc = executionTotals(revenue, false);
  // La terza tessera porta il pagato di sola competenza, cioè la stessa base su cui è calcolato
  // "rimasto sulla carta": con il pagato comprensivo di arretrati la sottrazione che il lettore
  // fa a mente non tornava (941,6 meno 884,3 fa 57,3, ma la riga sotto dichiarava 97,6). Gli
  // arretrati e il totale di cassa restano, dichiarati, nel sottotitolo della tessera.
  const paid = out.paidCompetence + out.paidResiduals;
  const unspent = out.definitive - out.paidCompetence;
  const unspentShare = out.definitive ? (unspent / out.definitive) * 100 : null;
  const uncollected = inc.assessed - inc.collected;
  const uncollectedShare = inc.assessed ? (uncollected / inc.assessed) * 100 : null;
  const shortfall = inc.definitive - inc.collected;
  const card = (kicker, cells, note) =>
    `<article class="execution-card"><p class="analysis-number">${kicker}</p><div class="execution-grid">${cells.map(([label, value, small]) => `<div><span>${label}</span><b>${escapeHtml(value)}</b><small>${small}</small></div>`).join("")}</div><p>${note}</p></article>`;
  const spendingNote =
    (unspentShare === null
      ? ""
      : t`Rimasto sulla carta: ${formatBillions(unspent)}, cioè ${decimalFormatter.format(unspentShare)} euro ogni 100 autorizzati non sono stati pagati nell’anno. `) +
    t`Somme e scarti sono calcoli del portale.`;
  // Le entrate usano la stessa terna della spesa (legge di bilancio, autorizzato, incassato).
  // Con l'accertato al centro la sequenza a schermo era 728,8 poi 783,2 poi 728,4: primo e
  // ultimo numero quasi uguali, e il lettore ne ricavava che lo Stato ha incassato esattamente
  // quanto previsto. Accertato e versato stanno nella riga di lettura, dove c'è spazio per
  // spiegarli invece di infilarli nel testo piccolo di una casella.
  const revenueNote =
    t`Accertato, cioè il diritto a incassare maturato nell’anno: ${formatBillions(inc.assessed)}. ` +
    (uncollectedShare === null ? "" : t`Di questi, ${decimalFormatter.format(uncollectedShare)} euro ogni 100 non sono ancora entrati in cassa. `) +
    (shortfall >= 0
      ? t`La riscossione resta ${formatBillions(shortfall)} sotto quanto il bilancio prevedeva a fine anno. `
      : t`La riscossione supera di ${formatBillions(-shortfall)} quanto il bilancio prevedeva a fine anno. `) +
    t`Dei soldi riscossi, ${formatBillions(inc.paidToTreasury)} sono già arrivati in Tesoreria (il conto dello Stato in Banca d’Italia) e ${formatBillions(inc.awaitingTransfer)} sono ancora per strada. Somme e scarti sono calcoli del portale.`;
  elements.executionSummary.innerHTML =
    card(
      t`Spese finali · ${spending.year}`,
      [
        [t`Legge di bilancio`, formatBillions(out.initial), t`previsione iniziale, votata dal Parlamento`],
        [t`Autorizzato`, formatBillions(out.definitive), t`previsione definitiva, dopo le variazioni in corso d’anno`],
        [
          t`Pagato nell’anno`,
          formatBillions(out.paidCompetence),
          t`più ${formatBillions(out.paidResiduals)} di impegni di anni precedenti saldati adesso: ${formatBillions(paid)} in tutto`
        ]
      ],
      spendingNote
    ) +
    card(
      t`Entrate finali · ${revenue.year}`,
      [
        [t`Legge di bilancio`, formatBillions(inc.initial), t`previsione iniziale, votata dal Parlamento`],
        [t`Autorizzato`, formatBillions(inc.definitive), t`previsione definitiva, dopo le variazioni in corso d’anno`],
        [t`Riscosso`, formatBillions(inc.collected), t`incassato davvero nell’anno`]
      ],
      revenueNote
    );
  // Due schede, due pubblicazioni: chi vuole verificare i numeri delle entrate non deve
  // finire sul rendiconto delle spese, quindi i link stanno tutti e due qui.
  const publicationLink = (role, label) => {
    const source = analysisSource(role);
    return source ? ` · <a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>` : "";
  };
  elements.executionBoundary.innerHTML =
    escapeHtml(
      t`Somme dei capitoli del rendiconto ${spending.year} pubblicato dal MEF; spese finali ed entrate finali come nel resto del sito (senza rimborso e accensione di prestiti). Le somme, gli scarti e le percentuali sono calcoli del portale, fatti sui valori pieni: una sottrazione fra i numeri arrotondati qui sopra può discostarsi di 0,1.`
    ) +
    " " +
    escapeHtml(t`Fonte: BDAP · Ragioneria Generale dello Stato`) +
    publicationLink("budget-execution", t`apri la pubblicazione sulle spese ↗`) +
    publicationLink("revenue-collection", t`apri la pubblicazione sulle entrate ↗`);
}
