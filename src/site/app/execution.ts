// Pagina "Previsto e speso": quanto era autorizzato, quanto è stato impegnato e quanto
// pagato davvero, per spese finali ed entrate finali dell'ultimo anno pubblicato.

import { executionAnswerFigures, revenueCollectionTotals, spendingExecutionTotals } from "../budget-totals.ts";
import { decimalFormatter, escapeHtml, formatBillions } from "./format.ts";
import { LOCALE_TAG, t } from "./i18n.ts";
import type { AppContext } from "../context.ts";
import { must } from "../errors.ts";
import { glossaryLink } from "../glossary.ts";
import { analysisSource } from "./playground.ts";

// Una casella della tessera: etichetta in alto, cifra al centro, testo piccolo sotto.
type ExecutionCell = readonly [label: string, value: string, small: string];

// Pagina "Previsto e speso": i tre numeri dell'ultimo anno, per spese finali ed entrate finali.
export function renderExecutionSummary(ctx: AppContext): void {
  const analyses = must(ctx.state.analyses, "analyses.json");
  const spending = must(analyses.budgetExecution.at(-1), "budgetExecution");
  const revenue = must(analyses.revenueCollection.find(row => row.year === spending.year) ?? analyses.revenueCollection.at(-1), "revenueCollection");
  const out = spendingExecutionTotals(spending);
  const inc = revenueCollectionTotals(revenue);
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
  const card = (kicker: string, cells: readonly ExecutionCell[], note: string): string =>
    `<article class="execution-card"><p class="analysis-number">${kicker}</p><div class="execution-grid">${cells.map(([label, value, small]) => `<div><span>${label}</span><b>${escapeHtml(value)}</b><small>${small}</small></div>`).join("")}</div><p>${note}</p></article>`;
  // La risposta alla domanda della pagina, in cima e prima delle tessere: quanto il bilancio
  // autorizzava e quanto è uscito davvero nell'anno. "Pagato" è lo stesso della terza tessera,
  // il pagato di competenza, e "rimasto sulla carta" la stessa sottrazione: gli arretrati saldati
  // nell'anno restano fuori, dichiarati nella tessera. Le spese autorizzate non si chiamano mai
  // spese fatte: la previsione definitiva è un tetto, non un pagamento.
  const answer = ctx.elements.executionAnswer;
  if (answer) {
    const figures = executionAnswerFigures(out);
    answer.textContent =
      figures.unspent > 0
        ? t`Nel ${spending.year} lo Stato aveva autorizzato ${formatBillions(figures.authorised)} di spese e nell’anno ne ha pagati ${formatBillions(figures.paid)}: ${formatBillions(figures.unspent)} sono rimasti sulla carta.`
        : t`Nel ${spending.year} lo Stato aveva autorizzato ${formatBillions(figures.authorised)} di spese e nell’anno ne ha pagati ${formatBillions(figures.paid)}.`;
  }
  // La frase in cima dice già quanto è rimasto sulla carta: qui resta la proporzione, che la
  // frase non dà, invece della stessa cifra ripetuta due righe più sotto.
  const spendingNote =
    (unspentShare === null ? "" : t`Su 100 euro autorizzati, ${decimalFormatter.format(unspentShare)} non sono stati pagati nell’anno. `) +
    t`Somme e scarti sono calcoli del portale.`;
  // Le entrate usano la stessa terna della spesa (legge di bilancio, autorizzato, incassato).
  // Con l'accertato al centro la sequenza a schermo era 728,8 poi 783,2 poi 728,4: primo e
  // ultimo numero quasi uguali, e il lettore ne ricavava che lo Stato ha incassato esattamente
  // quanto previsto. Accertato e versato stanno nella riga di lettura, dove c'è spazio per
  // spiegarli invece di infilarli nel testo piccolo di una casella.
  const revenueNote =
    t`${glossaryLink("accertato", t`Accertato`, LOCALE_TAG)}, cioè il diritto a incassare maturato nell’anno: ${formatBillions(inc.assessed)}. ` +
    (uncollectedShare === null ? "" : t`Di questi, ${decimalFormatter.format(uncollectedShare)}\u00a0euro ogni 100 non sono ancora entrati in cassa. `) +
    (shortfall >= 0
      ? t`La riscossione resta ${formatBillions(shortfall)} sotto quanto il bilancio prevedeva a fine anno. `
      : t`La riscossione supera di ${formatBillions(-shortfall)} quanto il bilancio prevedeva a fine anno. `) +
    t`Dei soldi riscossi, ${formatBillions(inc.paidToTreasury)} sono già arrivati in Tesoreria (il conto dello Stato in Banca d’Italia) e ${formatBillions(inc.awaitingTransfer)} sono ancora per strada. Somme e scarti sono calcoli del portale.`;
  must(ctx.elements.executionSummary, "#execution-summary").innerHTML =
    card(
      t`Spese finali · ${spending.year}`,
      [
        [t`Legge di bilancio`, formatBillions(out.initial), t`previsione iniziale, votata dal Parlamento`],
        // Le glosse restano in linea e portano al vocabolario: la prima volta che la pagina
        // nomina la previsione definitiva e gli impegni, non a ogni ripetizione.
        [
          t`Autorizzato`,
          formatBillions(out.definitive),
          t`${glossaryLink("previsione-definitiva", t`previsione definitiva`, LOCALE_TAG)}, dopo le variazioni in corso d’anno`
        ],
        [
          t`Pagato nell’anno`,
          formatBillions(out.paidCompetence),
          t`più ${formatBillions(out.paidResiduals)} di ${glossaryLink("impegno", t`impegni`, LOCALE_TAG)} di anni precedenti saldati adesso: ${formatBillions(paid)} in tutto`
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
  const publicationLink = (role: string, label: string): string => {
    const source = analysisSource(ctx, role);
    return source ? ` · <a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>` : "";
  };
  must(ctx.elements.executionBoundary, "#execution-boundary").innerHTML =
    escapeHtml(
      t`Somme dei capitoli del rendiconto ${spending.year} pubblicato dal MEF; spese finali ed entrate finali come nel resto del sito (senza rimborso e accensione di prestiti). Le somme, gli scarti e le percentuali sono calcoli del portale, fatti sui valori pieni: una sottrazione fra i numeri arrotondati qui sopra può discostarsi di 0,1.`
    ) +
    " " +
    escapeHtml(t`Fonte: BDAP · Ragioneria Generale dello Stato`) +
    publicationLink("budget-execution", t`apri la pubblicazione sulle spese ↗`) +
    publicationLink("revenue-collection", t`apri la pubblicazione sulle entrate ↗`);
}
