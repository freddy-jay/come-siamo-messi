// Pagina "Previsto e speso": quanto era autorizzato, quanto è stato impegnato e quanto
// pagato davvero, per spese finali ed entrate finali dell'ultimo anno pubblicato.

import { asShownCompact, executionAnswerFigures, revenueCollectionTotals, spendingExecutionTotals } from "./budget.ts";
import { decimalFormatter, escapeHtml, formatBillions } from "./format.ts";
import { t } from "./i18n.ts";
import type { AppContext } from "../context.ts";
import { must } from "../errors.ts";
import { analysisSource, executionData } from "./playground.ts";

// Una cifra della scheda: etichetta con l'anno e il tipo di importo, cifra, nota sotto.
type ExecutionFigure = readonly [label: string, value: string, small: string];

interface ExecutionCardOptions {
  readonly id: string;
  readonly question: string;
  readonly answer: ExecutionFigure;
  readonly readout: readonly ExecutionFigure[];
  readonly boundary: string;
  readonly method: string;
  readonly source: string;
}

// La scheda condivisa (D26), come quelle di /pensioni: domanda, una risposta sola in primo piano,
// le cifre di contorno, e il piede con il limite della cifra (frase visibile, D36), «Metodo e
// limiti», la fonte e «Condividi»: lo stesso piede che mountPlayground scrive per le altre schede. Prima erano due
// tessere a parte (execution-card) con tre cifre uguali in nero: nessuna diceva qual era la
// risposta, e la pagina aveva un secondo tipo di scheda.
function executionCard({ id, question, answer, readout, boundary, method, source }: ExecutionCardOptions): string {
  const figure = ([label, value, small]: ExecutionFigure): string =>
    `<div><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b><small>${escapeHtml(small)}</small></div>`;
  return `<article class="analysis-playground playground-split" id="${id}" aria-labelledby="${id}-title">
    <header class="playground-head"><div><h2 id="${id}-title">${escapeHtml(question)}</h2><div class="playground-answer">${figure(answer)}</div></div></header>
    <div class="playground-readout">${readout.map(figure).join("")}</div>
    <footer class="playground-foot"><p class="card-boundary">${escapeHtml(boundary)}</p><details class="supporting-details card-method"><summary>${escapeHtml(t`Metodo e limiti`)}</summary><p>${escapeHtml(method)}</p></details><p>${source}</p><button type="button" class="playground-share" data-share-card="${id}">${escapeHtml(t`Condividi`)}</button></footer>
  </article>`;
}

// Pagina "Previsto e speso": la frase-risposta e le due schede dell'ultimo anno, spese ed entrate.
export function renderExecutionSummary(ctx: AppContext): void {
  const analyses = must(executionData(ctx), "execution.json");
  const spending = must(analyses.budgetExecution.at(-1), "budgetExecution");
  const revenue = must(analyses.revenueCollection.find(row => row.year === spending.year) ?? analyses.revenueCollection.at(-1), "revenueCollection");
  const out = spendingExecutionTotals(spending);
  const inc = revenueCollectionTotals(revenue);
  // La risposta della scheda delle spese è il pagato di sola competenza, cioè la stessa base su cui
  // è calcolato "rimasto sulla carta": con il pagato comprensivo di arretrati la sottrazione che il
  // lettore fa a mente non tornava. Gli arretrati e il totale di cassa restano, dichiarati, tra le
  // cifre di contorno. Totali e scarti sulle cifre come le stampa la scheda (884,2 = 843,9 + 40,3).
  const paid = asShownCompact(out.paidCompetence) + asShownCompact(out.paidResiduals);
  const unspent = out.definitive - out.paidCompetence;
  const unspentShare = out.definitive ? (unspent / out.definitive) * 100 : null;
  const uncollected = inc.assessed - inc.collected;
  const uncollectedShare = inc.assessed ? (uncollected / inc.assessed) * 100 : null;
  const shortfall = asShownCompact(inc.definitive) - asShownCompact(inc.collected);
  // La risposta alla domanda della pagina, in cima e prima delle schede: quanto il bilancio
  // autorizzava e quanto è uscito davvero nell'anno. Le spese autorizzate non si chiamano mai
  // spese fatte: la previsione definitiva è un tetto, non un pagamento.
  const answer = ctx.elements.executionAnswer;
  if (answer) {
    const figures = executionAnswerFigures(out);
    answer.textContent =
      figures.unspent > 0
        ? t`Nel ${spending.year} lo Stato aveva autorizzato ${formatBillions(figures.authorised)} di spese e nell’anno ne ha pagati ${formatBillions(figures.paid)}: ${formatBillions(figures.unspent)} sono rimasti sulla carta.`
        : t`Nel ${spending.year} lo Stato aveva autorizzato ${formatBillions(figures.authorised)} di spese e nell’anno ne ha pagati ${formatBillions(figures.paid)}.`;
  }
  // Due schede, due pubblicazioni: chi vuole verificare i numeri delle entrate non deve finire sul
  // rendiconto delle spese, quindi ogni scheda cita la sua.
  const source = (role: string, label: string): string => {
    const dataset = analysisSource(ctx, role);
    const name = escapeHtml(t`Fonte: BDAP · Ragioneria Generale dello Stato`);
    return dataset ? `${name} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>` : name;
  };
  const rounding = t`Somme, scarti e percentuali sono calcoli del portale: scarti e totali sono fatti sulle cifre mostrate, così una sottrazione a mente torna; le percentuali sui valori pieni.`;
  must(ctx.elements.executionSummary, "#execution-summary").innerHTML =
    executionCard({
      id: "spese-finali",
      question: t`Quanta parte della spesa autorizzata è stata pagata nell’anno?`,
      answer: [
        t`Pagato nell’anno · ${spending.year}`,
        formatBillions(out.paidCompetence),
        unspentShare === null
          ? t`spese finali, pagato di competenza`
          : t`su 100 euro autorizzati, ${decimalFormatter.format(unspentShare)} non sono stati pagati nell’anno: calcolo del portale`
      ],
      readout: [
        [t`Legge di bilancio · ${spending.year}`, formatBillions(out.initial), t`previsione iniziale, votata dal Parlamento`],
        [t`Autorizzato · ${spending.year}`, formatBillions(out.definitive), t`previsione definitiva, dopo le variazioni in corso d’anno`],
        [
          t`Arretrati pagati · ${spending.year}`,
          formatBillions(out.paidResiduals),
          t`impegni di anni precedenti saldati adesso: con il pagato nell’anno fanno ${formatBillions(paid)}`
        ]
      ],
      boundary: t`Spendere meno del previsto non significa automaticamente risparmiare: può indicare efficienza, rinvio o mancata attuazione.`,
      method: `${t`Somme dei capitoli del rendiconto ${spending.year} pubblicato dal MEF; spese finali come nel resto del sito, senza il rimborso dei prestiti. «Pagato nell’anno» è il pagato di competenza: le spese di quell’anno pagate nello stesso anno.`} ${rounding}`,
      source: source("budget-execution", t`apri la pubblicazione sulle spese ↗`)
    }) +
    executionCard({
      id: "entrate-finali",
      question: t`Quanta parte delle entrate previste è stata riscossa?`,
      answer: [
        t`Riscosso · ${revenue.year}`,
        formatBillions(inc.collected),
        shortfall >= 0
          ? t`incassato davvero nell’anno: ${formatBillions(shortfall)} sotto quanto il bilancio prevedeva a fine anno, calcolo del portale`
          : t`incassato davvero nell’anno: ${formatBillions(-shortfall)} sopra quanto il bilancio prevedeva a fine anno, calcolo del portale`
      ],
      readout: [
        [t`Legge di bilancio · ${revenue.year}`, formatBillions(inc.initial), t`previsione iniziale, votata dal Parlamento`],
        [t`Previsto · ${revenue.year}`, formatBillions(inc.definitive), t`previsione definitiva, dopo le variazioni in corso d’anno`],
        [
          t`Accertato · ${revenue.year}`,
          formatBillions(inc.assessed),
          uncollectedShare === null
            ? t`il diritto a incassare maturato nell’anno`
            : t`il diritto a incassare maturato nell’anno: ${decimalFormatter.format(uncollectedShare)}\u00a0euro ogni 100 non sono ancora entrati in cassa`
        ]
      ],
      boundary: t`Le somme da riscuotere non coincidono con l’evasione: contano tempi, residui e regole di contabilizzazione.`,
      method: `${t`Somme dei capitoli del rendiconto ${revenue.year} pubblicato dal MEF; entrate finali come nel resto del sito, senza i nuovi prestiti. Dei soldi riscossi, ${formatBillions(inc.paidToTreasury)} sono già arrivati in Tesoreria (il conto dello Stato in Banca d’Italia) e ${formatBillions(inc.awaitingTransfer)} sono ancora per strada.`} ${rounding}`,
      source: source("revenue-collection", t`apri la pubblicazione sulle entrate ↗`)
    });
}
