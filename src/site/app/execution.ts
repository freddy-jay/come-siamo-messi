// Pagina "Previsto e speso": quanto era autorizzato, quanto è stato impegnato e quanto
// pagato davvero, per spese finali ed entrate finali dell'ultimo anno pubblicato.

import { asShownCompact, revenueCollectionTotals, spendingExecutionTotals } from "../budget-totals.ts";
import { MONEY_FORMATTERS, decimalFormatter, escapeHtml, formatBillions } from "./format.ts";
import { type CardFigure, executionCardFigure, executionLead } from "../leads.ts";
import { LOCALE_TAG, t } from "./i18n.ts";
import type { AppContext } from "../context.ts";
import { must, mustBe } from "../errors.ts";
import { glossaryLink } from "../glossary.ts";
import { analysisSource, executionData } from "./playground.ts";

// Una cifra della scheda: etichetta con l'anno e il tipo di importo, cifra, nota sotto. La nota è
// HTML già pronto, perché può portare una glossa che rimanda al vocabolario (#33).
type ExecutionFigure = readonly [label: string, value: string, small: string];

// Una risposta di leads.ts nella forma delle cifre della scheda: la nota è testo, va scappata.
function figureOf({ label, value, note }: CardFigure): ExecutionFigure {
  return [label, value, escapeHtml(note)];
}

interface ExecutionCardFill {
  readonly answer: ExecutionFigure;
  readonly readout: readonly ExecutionFigure[];
  readonly method: string;
  // Il ruolo della pubblicazione BDAP che la fonte della scheda apre.
  readonly role: string;
}

// Le due schede (D26, come quelle di /pensioni) stanno già nell'HTML con domanda, limite della cifra,
// «Metodo e limiti», fonte e «Condividi», e con le sagome al posto delle cifre: qui si scrivono solo
// la risposta, le cifre di contorno, il testo del metodo e l'indirizzo della pubblicazione. Prima le
// schede nascevano qui intere e, arrivate con il JSON, spingevano giù la pagina (CLS 0,6 sul telefono).
function fillExecutionCard(ctx: AppContext, id: string, { answer, readout, method, role }: ExecutionCardFill): void {
  const card = mustBe(document.getElementById(id), HTMLElement, `scheda #${id}`);
  const figure = ([label, value, small]: ExecutionFigure): string =>
    `<div><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b><small>${small}</small></div>`;
  mustBe(card.querySelector(".playground-answer"), HTMLElement, `risposta di #${id}`).innerHTML = figure(answer);
  mustBe(card.querySelector(".playground-readout"), HTMLElement, `cifre di #${id}`).innerHTML = readout.map(figure).join("");
  mustBe(card.querySelector(".card-method > p"), HTMLElement, `metodo di #${id}`).textContent = method;
  // Chi vuole verificare i numeri delle entrate non deve finire sul rendiconto delle spese: ogni
  // scheda apre la sua pubblicazione. Senza la pubblicazione nello snapshot il collegamento sparisce.
  const link = mustBe(card.querySelector("[data-source-link]"), HTMLAnchorElement, `fonte di #${id}`);
  const dataset = analysisSource(ctx, role);
  if (dataset) link.href = dataset.apiUrl;
  else link.hidden = true;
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
  const uncollected = inc.assessed - inc.collected;
  const uncollectedShare = inc.assessed ? (uncollected / inc.assessed) * 100 : null;
  const shortfall = asShownCompact(inc.definitive) - asShownCompact(inc.collected);
  // La frase-risposta in cima: la scrive anche scripts/build-leads.ts nell'HTML, dalla stessa
  // executionLead; qui si riscrive solo se lo snapshot arrivato dice qualcosa di diverso. Le spese
  // autorizzate non si chiamano mai spese fatte: la previsione definitiva è un tetto, non un pagamento.
  const answer = ctx.elements.executionAnswer;
  const lead = executionLead(t, MONEY_FORMATTERS, analyses);
  if (answer && lead !== null && answer.textContent !== lead) answer.textContent = lead;
  const rounding = t`Somme, scarti e percentuali sono calcoli del portale: scarti e totali sono fatti sulle cifre mostrate, così una sottrazione a mente torna; le percentuali sui valori pieni.`;
  fillExecutionCard(ctx, "spese-finali", {
    // La stessa funzione scrive la risposta nell'HTML per la prima resa (scripts/build-leads.ts).
    answer: figureOf(must(executionCardFigure(t, MONEY_FORMATTERS, analyses), "risposta della scheda delle spese")),
    readout: [
      [t`Legge di bilancio · ${spending.year}`, formatBillions(out.initial), t`previsione iniziale, votata dal Parlamento`],
      // Le glosse portano al vocabolario la prima volta che la pagina nomina la previsione
      // definitiva, gli impegni e l'accertato, non a ogni ripetizione.
      [
        t`Autorizzato · ${spending.year}`,
        formatBillions(out.definitive),
        t`${glossaryLink("previsione-definitiva", t`previsione definitiva`, LOCALE_TAG)}, dopo le variazioni in corso d’anno`
      ],
      [
        t`Arretrati pagati · ${spending.year}`,
        formatBillions(out.paidResiduals),
        t`${glossaryLink("impegno", t`impegni`, LOCALE_TAG)} di anni precedenti saldati adesso: con il pagato nell’anno fanno ${formatBillions(paid)}`
      ]
    ],
    method: `${t`Somme dei capitoli del rendiconto ${spending.year} pubblicato dal MEF; spese finali come nel resto del sito, senza il rimborso dei prestiti. «Pagato nell’anno» è il pagato di competenza: le spese di quell’anno pagate nello stesso anno.`} ${rounding}`,
    role: "budget-execution"
  });
  fillExecutionCard(ctx, "entrate-finali", {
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
          ? t`${glossaryLink("accertato", t`accertato`, LOCALE_TAG)}: il diritto a incassare maturato nell’anno`
          : t`${glossaryLink("accertato", t`accertato`, LOCALE_TAG)}: il diritto a incassare maturato nell’anno, e ${decimalFormatter.format(uncollectedShare)}\u00a0euro ogni 100 non sono ancora entrati in cassa`
      ]
    ],
    method: `${t`Somme dei capitoli del rendiconto ${revenue.year} pubblicato dal MEF; entrate finali come nel resto del sito, senza i nuovi prestiti. Dei soldi riscossi, ${formatBillions(inc.paidToTreasury)} sono già arrivati in Tesoreria (il conto dello Stato in Banca d’Italia) e ${formatBillions(inc.awaitingTransfer)} sono ancora per strada.`} ${rounding}`,
    role: "revenue-collection"
  });
}
