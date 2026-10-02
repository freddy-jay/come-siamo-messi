// Pagina "Previsto e speso": quanto era autorizzato e quanto pagato davvero, per spese finali ed
// entrate finali dell'ultimo anno pubblicato.

import { revenueCollectionTotals, spendingExecutionTotals } from "../budget-totals.ts";
import { MONEY_FORMATTERS, decimalFormatter, escapeHtml, formatBillions } from "./format.ts";
import { type ExecutionFlowFigures, executionCardFigure, executionLead, revenueCardFigure } from "../leads.ts";
import { LOCALE_TAG, t } from "./i18n.ts";
import type { AppContext } from "../context.ts";
import { must, mustBe } from "../errors.ts";
import { glossaryLink } from "../glossary.ts";
import { analysisSource, executionData } from "./playground.ts";

// Una cifra di contorno nei dettagli: etichetta con l'anno e il tipo di importo, cifra, nota sotto.
// La nota è HTML già pronto, perché può portare una glossa che rimanda al vocabolario (#33).
type ExecutionFigure = readonly [label: string, value: string, small: string];

interface ExecutionCardFill {
  readonly lead: string;
  readonly flow: ExecutionFlowFigures;
  readonly readout: readonly ExecutionFigure[];
  readonly method: string;
  // Il ruolo della pubblicazione BDAP che la fonte della scheda apre.
  readonly role: string;
}

// Un testo scritto nell'HTML da build-leads: si riscrive solo se lo snapshot arrivato dice altro,
// così la pagina non si muove.
function setLead(card: HTMLElement, name: string, text: string): void {
  const node = card.querySelector(`[data-lead="${name}"]`);
  if (node !== null && node.textContent !== text) node.textContent = text;
}

// Le due schede leggere (D38) stanno già nell'HTML intere: domanda, risposta, percorso di due tappe,
// didascalia. Qui si riscrive la risposta solo se lo snapshot dice altro, e si riempie l'unico
// «Dettagli, metodo e fonte»: le cifre di contorno, il metodo, l'indirizzo della pubblicazione.
function fillExecutionCard(ctx: AppContext, id: string, { lead, flow, readout, method, role }: ExecutionCardFill): void {
  const card = mustBe(document.getElementById(id), HTMLElement, `scheda #${id}`);
  setLead(card, `${lead}-card-label`, flow.answer.label);
  setLead(card, `${lead}-card-value`, flow.answer.value);
  setLead(card, `${lead}-from`, flow.from);
  setLead(card, `${lead}-to`, flow.to);
  const figure = ([label, value, small]: ExecutionFigure): string =>
    `<div><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b><small>${small}</small></div>`;
  mustBe(card.querySelector(".playground-readout"), HTMLElement, `cifre di #${id}`).innerHTML = readout.map(figure).join("");
  mustBe(card.querySelector("[data-method]"), HTMLElement, `metodo di #${id}`).textContent = method;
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
  const uncollected = inc.assessed - inc.collected;
  const uncollectedShare = inc.assessed ? (uncollected / inc.assessed) * 100 : null;
  const unspentShare = out.definitive ? ((out.definitive - out.paidCompetence) / out.definitive) * 100 : null;
  // La frase-risposta in cima: la scrive anche scripts/build-leads.ts nell'HTML, dalla stessa
  // executionLead; qui si riscrive solo se lo snapshot arrivato dice qualcosa di diverso. Le spese
  // autorizzate non si chiamano mai spese fatte: la previsione definitiva è un tetto, non un pagamento.
  const answer = ctx.elements.executionAnswer;
  const lead = executionLead(t, MONEY_FORMATTERS, analyses);
  if (answer && lead !== null && answer.textContent !== lead) answer.textContent = lead;
  const rounding = t`Somme, scarti e percentuali sono calcoli del portale: scarti e totali sono fatti sulle cifre mostrate, così una sottrazione a mente torna; le percentuali sui valori pieni.`;
  fillExecutionCard(ctx, "spese-finali", {
    lead: "execution",
    // La stessa funzione scrive risposta e percorso nell'HTML per la prima resa (scripts/build-leads.ts).
    flow: must(executionCardFigure(t, MONEY_FORMATTERS, analyses), "risposta della scheda delle spese"),
    readout: [
      [t`Legge di bilancio · ${spending.year}`, formatBillions(out.initial), t`previsione iniziale, votata dal Parlamento`],
      // Le glosse portano al vocabolario la prima volta che la pagina nomina la previsione
      // definitiva, gli impegni e l'accertato, non a ogni ripetizione.
      [
        t`Su 100 euro autorizzati · ${spending.year}`,
        unspentShare === null ? t`n.d.` : t`${decimalFormatter.format(unspentShare)} non pagati`,
        t`la ${glossaryLink("previsione-definitiva", t`previsione definitiva`, LOCALE_TAG)} è il tetto di spesa di fine anno: calcolo del portale`
      ],
      [
        t`Arretrati pagati · ${spending.year}`,
        formatBillions(out.paidResiduals),
        t`${glossaryLink("impegno", t`impegni`, LOCALE_TAG)} di anni precedenti saldati nell’anno, fuori dal confronto qui sopra`
      ]
    ],
    method: `${t`Somme dei capitoli del rendiconto ${spending.year} pubblicato dal MEF; spese finali come nel resto del sito, senza il rimborso dei prestiti. «Pagato nell’anno» è il pagato di competenza: le spese di quell’anno pagate nello stesso anno.`} ${rounding}`,
    role: "budget-execution"
  });
  fillExecutionCard(ctx, "entrate-finali", {
    lead: "revenue",
    flow: must(revenueCardFigure(t, MONEY_FORMATTERS, analyses), "risposta della scheda delle entrate"),
    readout: [
      [t`Legge di bilancio · ${revenue.year}`, formatBillions(inc.initial), t`previsione iniziale, votata dal Parlamento`],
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
