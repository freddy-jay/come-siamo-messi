// Le scene di analisi: bilancio per voce, tasse, rigidita' della spesa, governi, opere
// pubbliche, territori, sanita' e famiglie. Le prime cinque stanno nel mazzo "Tocca a te";
// opere, territori e sanita' sono approfondimenti raggiungibili solo da collegamento.

import { budgetCategoryLabel, executionTotals } from "./budget.ts";
import { echartsStage, mountStackedBar, mountStageTimeLine, stackedBarStage } from "./charts.ts";
import { elements } from "./dom.ts";
import { changePercent, decimalFormatter, escapeHtml, formatCompactMoney, formatPercent, numberFormatter } from "./format.ts";
import { localized, ordinal, t } from "./i18n.ts";
import { valueModeNote } from "./inflation.ts";
import { controlSelect, explorerSelection, flowMarkup, metric, mountPlayground, sourceMarkup } from "./playground.ts";
import { state } from "./state.ts";

export const explorerQuestions = [
  {
    id: "budget",
    short: t`Previsto o incassato?`,
    title: t`Lo Stato ha speso quanto aveva previsto?`,
    lead: t`Seguiamo i soldi dal piano di inizio anno fino ai pagamenti effettivi.`
  },
  {
    id: "taxes",
    short: t`Quali imposte?`,
    title: t`Quali imposte sostengono le entrate?`,
    lead: t`Ogni blocco è un’imposta: toccalo per vedere quanto porta allo Stato e come sta cambiando.`
  },
  {
    id: "rigidity",
    short: t`Spese rigide`,
    title: t`Quali spese sono meno modificabili nel breve?`,
    lead: t`Dividiamo la spesa tra ciò che è difficile toccare e ciò che si può cambiare, e proviamo uno scenario sulla carta.`
  },
  {
    id: "governments",
    short: t`Confronta periodi`,
    title: t`Come si confrontano due periodi di governo?`,
    lead: t`Confrontiamo i numeri di due periodi di governo, senza dare pagelle.`
  },
  {
    id: "households",
    short: t`Come stanno le famiglie?`,
    title: t`Come stanno famiglie, occupazione e redditi?`,
    lead: t`Reddito, occupazione e rischio di povertà arrivano da Eurostat, non da BDAP: stipendi individuali e patrimoni restano fuori.`
  }
];

// Non fanno parte del mazzo minimo "Tocca a te": si raggiungono solo in link diretto
// (percorsi tematici in home, parametro ?analysis=), non compaiono come schede del mazzo.
export const deepDiveQuestions = [
  {
    id: "works",
    short: t`Opere pubbliche`,
    title: t`Le opere finanziate vengono realizzate e pagate?`,
    lead: t`Dal finanziamento al pagamento: seguiamo ogni opera attraverso il suo codice di progetto (CUP).`
  },
  {
    id: "territories",
    short: t`Il mio Comune`,
    title: t`Il tuo Comune spende più o meno dei suoi pari?`,
    lead: t`Confrontiamo il tuo Comune solo con Comuni di dimensioni simili.`
  },
  {
    id: "health",
    short: t`Costi della sanità`,
    title: t`Come sono composti i costi della sanità?`,
    lead: t`Una barra unica mostra quanto pesa ogni voce di costo della sanità regionale.`
  }
];

function renderBudgetExplorer() {
  const defaults = { year: state.analyses.budgetExecution.at(-1).year, category: "total", mode: "spesa" };
  const selection = explorerSelection("budget", defaults);
  const isSpesa = selection.mode !== "entrate";
  const rows = isSpesa ? state.analyses.budgetExecution : state.analyses.revenueCollection;
  const row = rows.find(item => item.year === Number(selection.year)) ?? rows.at(-1);
  const categories = row.categories.filter(item => (isSpesa ? item.definitive > 0 : item.definitive > 0 || item.assessed > 0));
  const data =
    selection.category === "total"
      ? executionTotals(row, isSpesa)
      : (categories.find(item => item.code === selection.category) ?? executionTotals(row, isSpesa));
  const controls =
    controlSelect(
      "mode",
      t`Ambito`,
      [
        { value: "spesa", label: t`Spesa` },
        { value: "entrate", label: t`Entrate` }
      ],
      selection.mode
    ) +
    controlSelect(
      "year",
      t`Anno`,
      [...rows].reverse().map(item => item.year),
      row.year
    ) +
    controlSelect(
      "category",
      isSpesa ? t`Voce` : t`Entrata`,
      [
        { value: "total", label: isSpesa ? t`Tutte le spese finali` : t`Tutte le entrate finali` },
        ...categories.map(item => ({ value: item.code, label: budgetCategoryLabel(item, isSpesa) }))
      ],
      selection.category
    );
  // Le tessere sotto il percorso vanno lette anche da sole: sul telefono il menu che sceglie
  // anno e voce è già fuori schermo quando si arriva ai numeri, quindi l'anno entra
  // nell'etichetta e la voce nella nota della prima tessera.
  const scopeItem = selection.category === "total" ? null : categories.find(item => item.code === selection.category);
  const scopeLabel = scopeItem ? budgetCategoryLabel(scopeItem, isSpesa) : isSpesa ? t`tutte le spese finali` : t`tutte le entrate finali`;
  // Una differenza calcolata sui valori pieni e stampata arrotondata non coincide sempre con
  // la sottrazione dei due numeri arrotondati a schermo: lo diciamo invece di far dubitare
  // il lettore, e non ricalcoliamo lo scarto sugli arrotondati (falserebbe la cifra vera).
  const roundingNote = t` Le differenze sono calcolate sui valori pieni: una sottrazione fra i numeri arrotondati a schermo può discostarsi di 0,1.`;
  if (isSpesa) {
    const realization = data.definitive ? (data.paidCompetence / data.definitive) * 100 : null;
    const unspent = data.definitive - data.paidCompetence;
    return {
      title: t`Lo Stato ha speso quanto aveva previsto?`,
      lead: t`Seguiamo i soldi dal piano di inizio anno fino ai pagamenti effettivi.`,
      controls,
      // Ogni tappa porta una nota vera: il ripiego "passaggio successivo" descriveva la
      // freccia e non la cifra sopra, e "dato osservato" sulla sola ultima casella faceva
      // sembrare previsioni anche le altre.
      stage: flowMarkup([
        { label: t`Previsione iniziale`, value: formatCompactMoney(data.initial), note: t`votata dal Parlamento` },
        {
          label: t`Variazioni`,
          value: formatCompactMoney(data.variations, { signed: true }),
          note: data.variations >= 0 ? t`aggiunte durante l’anno` : t`riduzioni durante l’anno`
        },
        { label: t`Previsione definitiva`, value: formatCompactMoney(data.definitive), note: t`dopo le variazioni in corso d’anno` },
        { label: t`Pagato nell’anno`, value: formatCompactMoney(data.paidCompetence), note: t`uscito davvero dalle casse`, accent: true }
      ]),
      readout:
        metric(
          t`Quota pagata · ${row.year}`,
          Number.isFinite(realization) ? `${decimalFormatter.format(realization)}%` : t`n.d.`,
          t`pagato diviso previsione definitiva su ${scopeLabel}: calcolo del portale`
        ) +
        metric(
          t`Rimasto sulla carta · ${row.year}`,
          formatCompactMoney(unspent, { signed: false }),
          t`previsione definitiva meno pagato nell’anno: calcolo del portale`
        ) +
        metric(
          t`Arretrati pagati · ${row.year}`,
          formatCompactMoney(data.paidResiduals),
          t`impegni presi negli anni scorsi e saldati adesso: si sommano al pagato nell’anno, che con loro arriva a ${formatCompactMoney(data.paidCompetence + data.paidResiduals)}`
        ),
      // La frase che il lettore cercherebbe da solo con una sottrazione: la facciamo noi.
      boundary:
        (unspent > 0 && data.definitive > 0
          ? t`Di ${formatCompactMoney(data.definitive)} previsti a fine anno ne sono stati pagati ${formatCompactMoney(data.paidCompetence)}: ${decimalFormatter.format((unspent / data.definitive) * 100)} euro ogni 100 sono rimasti sulla carta. `
          : "") +
        t`Spendere meno del previsto non significa automaticamente risparmiare: può indicare efficienza, rinvio o mancata attuazione.` +
        (selection.category === "total"
          ? t` “Tutte le spese finali” lascia fuori il rimborso dei prestiti in scadenza, che trovi come voce a sé: sono le stesse spese finali del resto del sito.`
          : "") +
        roundingNote,
      source: sourceMarkup("budget-execution", t`Fonte: BDAP · Ragioneria Generale dello Stato; quota pagata e rimasto sulla carta sono calcoli del portale`)
    };
  }
  const collectionShare = data.assessed ? (data.collected / data.assessed) * 100 : null;
  const assessedGap = data.assessed - data.definitive;
  return {
    title: t`Lo Stato incassa ciò che accerta di dover incassare?`,
    lead: t`Accertato, riscosso, versato: quanto resta sulla carta a ogni passaggio.`,
    controls,
    stage: flowMarkup([
      { label: t`Previsione definitiva`, value: formatCompactMoney(data.definitive), note: t`quanto il bilancio prevedeva a fine anno` },
      { label: t`Accertato`, value: formatCompactMoney(data.assessed), note: t`il diritto a incassare maturato nell’anno` },
      { label: t`Riscosso`, value: formatCompactMoney(data.collected), note: t`incassato davvero nell’anno` },
      { label: t`Versato`, value: formatCompactMoney(data.paidToTreasury), note: t`arrivato in Tesoreria`, accent: true }
    ]),
    // Stesso ordine e stessa grammatica del ramo Spesa: il rapporto per primo, con un nome
    // e non una formula, così cambiando Ambito il numero confrontabile resta al suo posto.
    readout:
      metric(
        t`Quota riscossa · ${row.year}`,
        collectionShare === null ? t`n.d.` : `${decimalFormatter.format(collectionShare)}%`,
        t`riscosso diviso accertato su ${scopeLabel}: calcolo del portale`
      ) +
      metric(t`Accertato ma non riscosso · ${row.year}`, formatCompactMoney(data.awaitingCollection), t`maturato nell’anno e non ancora entrato in cassa`) +
      metric(
        t`Riscosso ma non versato · ${row.year}`,
        formatCompactMoney(data.awaitingTransfer),
        t`già incassato, non ancora in Tesoreria (il conto dello Stato in Banca d’Italia)`
      ),
    boundary:
      (collectionShare === null
        ? ""
        : t`Di ${formatCompactMoney(data.assessed)} accertati ne sono stati riscossi ${formatCompactMoney(data.collected)}: ${decimalFormatter.format(100 - collectionShare)} euro ogni 100 non sono stati riscossi nell’anno. `) +
      // Il primo passaggio del percorso sale invece di scendere, e succede quasi ogni anno:
      // se non lo diciamo la freccia fa credere che a ogni tappa si perda qualcosa.
      (data.definitive > 0 && assessedGap !== 0
        ? assessedGap > 0
          ? t`L’accertato supera di ${formatCompactMoney(assessedGap)} la previsione definitiva: il diritto a incassare maturato nell’anno non è un tetto di bilancio, quindi il primo passaggio del percorso può salire. `
          : t`L’accertato resta ${formatCompactMoney(-assessedGap)} sotto la previsione definitiva. `
        : "") +
      t`Le somme da riscuotere non coincidono con l’evasione: contano tempi, residui e regole di contabilizzazione.` +
      (selection.category === "total"
        ? t` “Tutte le entrate finali” lascia fuori i nuovi prestiti accesi dallo Stato, che trovi come voce a sé: sono le stesse entrate finali del resto del sito.`
        : "") +
      roundingNote,
    source: sourceMarkup(
      "revenue-collection",
      t`Fonte: BDAP · Ragioneria Generale dello Stato; il riscosso è la somma di versato e rimasto da versare, e la quota riscossa è un calcolo del portale`
    )
  };
}

export function netGroupItems(items) {
  const EPS = 1;
  const byKey = new Map();
  for (const item of items) {
    const key = `${item.code}:${item.label}`;
    if (!byKey.has(key)) byKey.set(key, { key, code: item.code, label: item.label, inferred: Boolean(item.inferred), value: 0 });
    byKey.get(key).value += item.value;
  }
  const entries = [...byKey.values()];
  // MEF sometimes republishes a category through two files; the sync script marks its own
  // reconciliation line with code "reconciliation" so it nets here without label-matching.
  const negatives = entries.filter(item => item.value < -EPS).sort((a, b) => a.value - b.value);
  const positiveCandidate = () => entries.filter(item => !item.inferred && item.value > EPS).sort((a, b) => b.value - a.value)[0];
  for (const negative of negatives) {
    const tolerance = Math.max(2, Math.abs(negative.value) * 1e-6);
    const exactMatch = entries.find(item => !item.inferred && Math.abs(item.value + negative.value) <= tolerance);
    if (exactMatch) {
      exactMatch.value = 0;
      negative.value = 0;
      continue;
    }
    let residual = -negative.value;
    while (residual > EPS) {
      const top = positiveCandidate();
      if (!top) break;
      const cut = Math.min(top.value, residual);
      top.value -= cut;
      residual -= cut;
    }
    negative.value = -residual;
  }
  return entries.filter(item => item.value > EPS).map(({ key, code, label, value, inferred }) => ({ key, code, label, value, inferred }));
}

function netTaxGroups(taxGroups) {
  const netted = [];
  for (const [group, values] of Object.entries(taxGroups)) {
    netted.push(...netGroupItems(values).map(item => ({ ...item, group })));
  }
  return netted;
}

function taxItems(row) {
  const items = netTaxGroups(row.deepDetails?.taxRevenue ?? {}).sort((a, b) => b.value - a.value);
  if (items.length) return items;
  return (row.details?.taxRevenue ?? []).map(item => ({ key: item.code, ...item }));
}

const taxCategoryExplainers = {
  irpef: t`La principale imposta sul reddito delle persone: si paga a scaglioni su stipendi, pensioni e altri redditi individuali.`,
  ires: t`L’imposta sul reddito delle società: colpisce l’utile di imprese e altri enti, non i redditi delle persone fisiche.`,
  "sostitutive-redditi": t`Imposte che sostituiscono l’IRPEF o l’IRES ordinarie per specifici redditi, come cedolari secche o regimi agevolati.`,
  "altre-redditi": t`Altre imposte dirette minori su patrimonio e reddito, raggruppate perché singolarmente di peso ridotto.`,
  "condoni-redditi": t`Gettito da sanatorie e condoni fiscali su imposte dirette: un’entrata straordinaria, non strutturale.`,
  iva: t`L’imposta sul valore aggiunto: si paga sulla maggior parte degli acquisti di beni e servizi, non solo sui redditi.`,
  "registro-bollo": t`Imposte su atti, contratti e documenti: registrazione di compravendite, bolli su conti e documenti ufficiali.`,
  "altre-affari": t`Altre imposte indirette minori sugli scambi economici, raggruppate perché singolarmente di peso ridotto.`,
  "condoni-affari": t`Gettito da sanatorie e condoni fiscali su imposte indirette: un’entrata straordinaria, non strutturale.`,
  "accise-energia": t`Accise su benzina, gasolio e altri prodotti energetici: incluse nel prezzo pagato alla pompa o in bolletta.`,
  "altre-accise": t`Altre accise su produzione e consumi (es. tabacchi, alcolici), raggruppate perché singolarmente di peso ridotto.`,
  monopoli: t`Gettito dai monopoli di Stato, storicamente legato a tabacchi e gestioni riservate.`,
  giochi: t`Prelievo su scommesse, lotterie e apparecchi da intrattenimento.`,
  "5:tasse-e-imposte-da-attivita-di-gioco": t`Prelievo su scommesse, lotterie e apparecchi da intrattenimento.`
};

function renderTaxesExplorer() {
  const series = state.accounts.series;
  const selection = explorerSelection("taxes", { year: series.at(-1).year, focus: null });
  const index = series.findIndex(item => item.year === Number(selection.year));
  const row = series[index] ?? series.at(-1);
  const previous = series[index - 1];
  const allItems = taxItems(row);
  const items =
    allItems.length > 9
      ? [
          ...allItems.slice(0, 8),
          { key: "other-taxes", code: "other-taxes", label: t`Altre imposte`, value: allItems.slice(8).reduce((sum, item) => sum + item.value, 0) }
        ]
      : allItems;
  const focus = items.find(item => item.key === selection.focus) ?? items[0];
  const previousFocus =
    previous && focus?.key !== "other-taxes" ? taxItems(previous).find(item => item.code === focus?.code || item.label === focus?.label) : null;
  const parentCategory = focus?.group ? row.details.taxRevenue.find(item => item.code === focus.group) : null;
  const explainer = focus ? taxCategoryExplainers[focus.code] : null;
  const categoryPanel =
    focus && (parentCategory || explainer)
      ? `<div class="tax-category-panel">${parentCategory ? `<p class="tax-category-label">${escapeHtml(parentCategory.label)} <span>${escapeHtml(formatCompactMoney(parentCategory.value))}</span></p>` : ""}${explainer ? `<p>${escapeHtml(explainer)}</p>` : ""}</div>`
      : "";
  return {
    controls: controlSelect(
      "year",
      t`Anno`,
      [...series].reverse().map(item => item.year),
      row.year
    ),
    stage: stackedBarStage(items, row.actual.taxRevenue, focus?.key) + categoryPanel,
    mount: stage =>
      mountStackedBar(stage, items, focus?.key, key => {
        selection.focus = key;
        renderExplorer();
      }),
    readout: focus
      ? metric(t`Voce scelta`, formatCompactMoney(focus.value), focus.label) +
        metric(t`Peso`, `${decimalFormatter.format((focus.value / row.actual.taxRevenue) * 100)}%`, t`delle entrate tributarie`) +
        metric(
          t`Dal ${previous?.year ?? t`n.d.`}`,
          previousFocus ? formatCompactMoney(focus.value - previousFocus.value, { signed: true }) : t`n.d.`,
          previousFocus ? formatPercent(changePercent(focus.value, previousFocus.value)) : t`non confrontabile`
        )
      : "",
    boundary: t`La composizione del gettito non dice chi sostiene davvero il carico fiscale: per famiglie e imprese servirebbero dati più dettagliati, che qui non ci sono.`,
    source: sourceMarkup("revenue-collection", t`Rendiconto generale dello Stato`)
  };
}

function spendingBlocks(row) {
  const items = [...(row.details?.currentSpending ?? []), ...(row.details?.capitalSpending ?? [])];
  const blocks = [
    { key: "operations", label: t`Funzionamento`, pattern: /^funzionamento$/i },
    { key: "transfers", label: t`Trasferimenti`, pattern: /^interventi$/i },
    { key: "interest", label: t`Interessi`, pattern: /oneri del debito/i },
    { key: "investment", label: t`Investimenti`, pattern: /^investimenti$/i }
  ].map(block => ({ ...block, value: 0 }));
  let other = 0;
  for (const item of items) {
    const block = blocks.find(candidate => candidate.pattern.test(item.label));
    if (block) block.value += item.value;
    else other += item.value;
  }
  return [...blocks, { key: "other", label: t`Altre voci`, value: other }].filter(item => item.value > 0);
}

function renderRigidityExplorer() {
  const series = state.accounts.series;
  const selection = explorerSelection("rigidity", { year: series.at(-1).year, rate: 5, focus: "operations" });
  const row = series.find(item => item.year === Number(selection.year)) ?? series.at(-1);
  const items = spendingBlocks(row);
  const focus = items.find(item => item.key === selection.focus) ?? items[0];
  const lessFlexible = items.filter(item => ["operations", "transfers", "interest"].includes(item.key)).reduce((sum, item) => sum + item.value, 0);
  const scenarioBase = row.actual.finalSpending - lessFlexible;
  const scenarioSaving = (scenarioBase * Number(selection.rate)) / 100;
  const controls =
    controlSelect(
      "year",
      t`Anno`,
      [...series].reverse().map(item => item.year),
      row.year
    ) +
    `<label><span>${t`Scenario: −${escapeHtml(selection.rate)}%`}</span><input type="range" min="0" max="20" step="1" value="${escapeHtml(selection.rate)}" data-control="rate"></label>`;
  return {
    controls,
    stage: stackedBarStage(items, row.actual.finalSpending, focus.key),
    mount: stage =>
      mountStackedBar(stage, items, focus.key, key => {
        selection.focus = key;
        renderExplorer();
      }),
    readout:
      metric(
        t`Meno flessibili`,
        `${decimalFormatter.format((lessFlexible / row.actual.finalSpending) * 100)}%`,
        t`già impegnati in funzionamento, interessi e trasferimenti, prima di ogni decisione`
      ) +
      metric(t`Blocco scelto`, formatCompactMoney(focus.value), focus.label) +
      metric(
        t`Effetto dello scenario`,
        formatCompactMoney(-scenarioSaving, { signed: true }),
        t`tagliando solo la spesa flessibile (${decimalFormatter.format((scenarioBase / row.actual.finalSpending) * 100)}% del totale)`
      ),
    boundary: t`È una lente contabile, non un elenco di spese buone o cattive. Lo scenario applica la stessa percentuale al blocco restante e non è una proposta di taglio. Quanto costeranno in futuro pensioni e interessi non è stimabile con questi soli dati: servirebbero demografia, occupazione e regole non presenti nel rendiconto.`,
    source: sourceMarkup("budget-execution", t`Elaborazione sul Rendiconto generale dello Stato`)
  };
}

function overlapDays(government, year) {
  const start = Math.max(Date.parse(government.start), Date.parse(`${year}-01-01T00:00:00Z`));
  const end = Math.min(government.end ? Date.parse(government.end) : Date.now(), Date.parse(`${year + 1}-01-01T00:00:00Z`));
  return Math.max(0, end - start);
}

function governmentRows(government) {
  return state.displaySeries.filter(
    row => overlapDays(government, row.year) === Math.max(...state.analyses.governments.map(item => overlapDays(item, row.year)))
  );
}

function governmentCard(government, measure) {
  const rows = governmentRows(government);
  if (!rows.length) return { government, rows, first: null, last: null, cagr: null };
  const first = rows[0].actual[measure];
  const last = rows.at(-1).actual[measure];
  const cagr = rows.length > 1 && first > 0 ? (Math.pow(last / first, 1 / (rows.length - 1)) - 1) * 100 : null;
  return { government, rows, first, last, cagr };
}

function renderGovernmentsExplorer() {
  const available = state.analyses.governments.filter(item => governmentRows(item).length);
  const defaults = { first: available.at(-2)?.id ?? available[0].id, second: available.at(-1).id, measure: "finalSpending" };
  const selection = explorerSelection("governments", defaults);
  const firstGovernment = available.find(item => item.id === selection.first) ?? available.at(-2);
  const secondGovernment = available.find(item => item.id === selection.second) ?? available.at(-1);
  const first = governmentCard(firstGovernment, selection.measure);
  const second = governmentCard(secondGovernment, selection.measure);
  const options = available.map(item => ({ value: item.id, label: item.name }));
  const card = item =>
    `<div class="flow-step${item === second ? " accent" : ""}"><span>${escapeHtml(item.government.name)} · ${item.rows[0]?.year ?? t`n.d.`}–${item.rows.at(-1)?.year ?? t`n.d.`}</span><b>${escapeHtml(formatCompactMoney(item.last))}</b><small>${Number.isFinite(item.cagr) ? t`${escapeHtml(formatPercent(item.cagr))} medio annuo` : t`un solo anno fiscale`}</small></div>`;
  return {
    controls:
      controlSelect("first", t`Primo periodo`, options, firstGovernment.id) +
      controlSelect("second", t`Secondo periodo`, options, secondGovernment.id) +
      controlSelect(
        "measure",
        t`Misura`,
        [
          { value: "finalSpending", label: t`Spese finali` },
          { value: "finalRevenue", label: t`Entrate finali` },
          { value: "interestSpending", label: t`Interessi` }
        ],
        selection.measure
      ),
    stage: `<div class="flow-steps" style="--steps:2">${card(first)}${card(second)}</div>`,
    readout:
      metric(firstGovernment.name, Number.isFinite(first.cagr) ? formatPercent(first.cagr) : t`n.d.`, t`variazione media annua`) +
      metric(secondGovernment.name, Number.isFinite(second.cagr) ? formatPercent(second.cagr) : t`n.d.`, t`variazione media annua`) +
      metric(t`Differenza finale`, formatCompactMoney((second.last ?? 0) - (first.last ?? 0), { signed: true }), valueModeNote()),
    boundary: t`Ogni anno è assegnato al governo in carica per più giorni. Il primo bilancio può essere ereditato; shock esterni e composizione del Parlamento non sono attribuiti automaticamente al governo.${state.valueMode === "real" ? t` Valori corretti per l’inflazione: periodi lontani nel tempo restano confrontabili a parità di potere d’acquisto.` : t` Sono euro come pubblicati: per periodi con inflazione molto diversa, prova “Rivalutato a oggi” qui sopra.`}`,
    source: t`Rendiconto generale dello Stato · <a href="${escapeHtml(state.analyses.source.governments[0])}" target="_blank" rel="noreferrer">cronologia ufficiale dei governi ↗</a>`
  };
}

function renderWorksExplorer() {
  const regions = state.analyses.works;
  const selection = explorerSelection("works", { region: regions[0].code, project: "total" });
  const region = regions.find(item => item.code === selection.region) ?? regions[0];
  const project = selection.project === "total" ? null : region.topProjects.find(item => item.key === selection.project);
  const data = project ?? region;
  const realizedBase = project ? project.realized + project.remaining : region.realized + region.remaining;
  return {
    controls:
      controlSelect(
        "region",
        t`Territorio`,
        regions.map(item => ({ value: item.code, label: item.label })),
        region.code
      ) +
      controlSelect(
        "project",
        t`Opera`,
        [{ value: "total", label: t`Tutte le opere` }, ...region.topProjects.map(item => ({ value: item.key, label: item.title }))],
        project?.key ?? "total"
      ),
    stage: flowMarkup([
      { label: t`Finanziamenti`, value: formatCompactMoney(data.funding) },
      { label: t`Costo pianificato`, value: formatCompactMoney(data.plannedCost) },
      { label: t`Realizzato`, value: formatCompactMoney(data.realized) },
      { label: t`Pagato`, value: formatCompactMoney(data.paid), accent: true }
    ]),
    readout: project
      ? metric(t`Opera`, project.title, project.cup ? t`CUP ${project.cup}` : project.status) +
        metric(
          t`Avanzamento`,
          realizedBase ? `${decimalFormatter.format((project.realized / realizedBase) * 100)}%` : t`n.d.`,
          t`quota già realizzata sul totale dell’opera (fatto più da fare)`
        ) +
        metric(t`Fine`, project.actualEnd || project.expectedEnd || t`n.d.`, project.actualEnd ? t`data effettiva` : t`data prevista`)
      : metric(t`Progetti collegati`, numberFormatter.format(region.projectCount), t`tramite CUP`) +
        metric(
          t`Conclusi`,
          numberFormatter.format(region.completedCount),
          `${region.projectCount ? decimalFormatter.format((region.completedCount / region.projectCount) * 100) : "0"}%`
        ) +
        metric(t`Oltre la data prevista`, numberFormatter.format(region.delayedCount), t`senza fine effettiva registrata`),
    boundary: t`Gli aggregati collegano programmazione, avanzamento e pagamenti. Una data superata non basta a dire che il ritardo sia colpa dell’amministrazione.`,
    source: sourceMarkup("works-projects", t`Monitoraggio opere pubbliche`)
  };
}

function municipalityKey(item) {
  return `${item.provinceCode}-${item.municipalityCode}`;
}

function renderTerritoriesExplorer() {
  const data = state.analyses.territories;
  const defaultMunicipality = data.municipalities.find(item => item.name.toUpperCase() === "ROMA CAPITALE") ?? data.municipalities[0];
  const selection = explorerSelection("territories", { region: defaultMunicipality.regionCode, municipality: municipalityKey(defaultMunicipality) });
  const municipalities = data.municipalities.filter(item => item.regionCode === selection.region).sort((a, b) => a.name.localeCompare(b.name, "it"));
  const municipality = municipalities.find(item => municipalityKey(item) === selection.municipality) ?? municipalities[0];
  const position = Math.max(1, Math.min(99, municipality.percentile));
  const regionOptions = data.regions.map(value => ({
    value,
    label: data.regionLabels?.[value] ?? state.analyses.works.find(item => item.code === value)?.label ?? t`Regione ${value}`
  }));
  const unavailable = data.coverage?.unavailableRegionCodes.map(code => data.regionLabels?.[code] ?? code).join(", ");
  return {
    controls:
      controlSelect("region", t`Regione`, regionOptions, selection.region) +
      controlSelect(
        "municipality",
        t`Comune`,
        municipalities.map(item => ({ value: municipalityKey(item), label: item.name })),
        municipalityKey(municipality)
      ),
    stage: `<div class="meter-board"><div class="big-story-number"><b>${escapeHtml(formatCompactMoney(municipality.perCapita))}</b><span>${t`pagamenti per abitante nel ${data.year}`}</span></div><div class="meter-line"><div class="meter-marker" style="left:${position}%"><b>${ordinal(municipality.percentile)}</b></div></div><div class="meter-labels"><span>${t`meno dei pari`}</span><span>${escapeHtml(municipality.band)}</span><span>${t`più dei pari`}</span></div></div>`,
    readout:
      metric(t`Comune`, municipality.name, municipality.provinceShort) +
      metric(t`Pagamenti`, formatCompactMoney(municipality.total), t`${numberFormatter.format(municipality.population)} abitanti`) +
      metric(t`Posizione`, t`${ordinal(municipality.percentile)} percentile`, municipality.band),
    boundary: t`Il confronto usa Comuni della stessa fascia di popolazione. Più spesa non significa automaticamente servizi migliori; qui osserviamo solo i pagamenti di cassa. Copertura ${data.coverage?.includedRegions ?? data.regions.length}/${data.coverage?.requestedRegions ?? data.regions.length} regioni${unavailable ? t`; escluse per dati di dicembre o popolazione mancanti: ${unavailable}` : ""}.`,
    source: sourceMarkup("territories", t`SIOPE · pagamenti dei Comuni`)
  };
}

function renderHealthExplorer() {
  const data = state.analyses.health;
  const selection = explorerSelection("health", { region: data.regions[0].code, focus: "personnel" });
  const region = data.regions.find(item => item.code === selection.region) ?? data.regions[0];
  const definitions = [
    { key: "personnel", label: t`Personale` },
    { key: "services", label: t`Servizi` },
    { key: "pharmaceuticals", label: t`Farmaci` },
    { key: "depreciation", label: t`Ammortamenti` },
    { key: "other", label: t`Altri costi` }
  ];
  const items = definitions.map(item => ({ ...item, value: Math.max(0, region[item.key]) })).filter(item => item.value > 0);
  const focus = items.find(item => item.key === selection.focus) ?? items[0];
  const national = data.series.at(-1);
  const firstNational = data.series[0];
  return {
    controls: controlSelect(
      "region",
      t`Regione`,
      data.regions.map(item => ({ value: item.code, label: item.label })),
      region.code
    ),
    stage: stackedBarStage(items, region.total, focus.key),
    mount: stage =>
      mountStackedBar(stage, items, focus.key, key => {
        selection.focus = key;
        renderExplorer();
      }),
    readout:
      metric(focus.label, formatCompactMoney(focus.value), t`${decimalFormatter.format((focus.value / region.total) * 100)}% dei costi regionali`) +
      metric(t`Totale regionale`, formatCompactMoney(region.total), t`valore contabile, non pro capite`) +
      metric(
        t`Italia ${firstNational.year}–${national.year}`,
        formatCompactMoney(national.total - firstNational.total, { signed: true }),
        formatPercent(changePercent(national.total, firstNational.total))
      ),
    boundary: t`Sono costi contabili del Servizio sanitario: da soli, senza dati su popolazione, bisogni ed esiti clinici, non dicono nulla sull’efficienza o sulla qualità delle cure.`,
    source: sourceMarkup("health-regional", t`Conti economici degli enti sanitari`)
  };
}

function formatHouseholdValue(value, unit) {
  return unit === "index" ? decimalFormatter.format(value) : `${decimalFormatter.format(value)}%`;
}

function formatHouseholdDelta(value, unit) {
  const sign = value > 0 ? "+" : "";
  return t`${sign}${decimalFormatter.format(value)} ${unit === "index" ? t`punti indice` : t`punti`}`;
}

function renderHouseholdsExplorer() {
  const data = state.households;
  const selection = explorerSelection("households", { measure: "employmentRate", focus: null });
  const measure = data.measures.find(item => item.id === selection.measure) ?? data.measures[0];
  const points = data.series
    .filter(row => row[measure.id] != null)
    .map(row => ({ year: row.year, value: row[measure.id], flag: row.flags?.[measure.id] ?? null }));
  const latest = points.at(-1);
  const first = points[0];
  const selectedYear = Number(selection.focus) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  const delta = selected.value - first.value;
  const crossesBreak = points.some(item => item.year > first.year && item.year <= selected.year && item.flag);
  const currentYearLag = state.accounts.coverage.latestActualYear - latest.year;
  const dataset = data.source.datasets.find(item => item.id === measure.id);
  return {
    controls: controlSelect(
      "measure",
      t`Indicatore`,
      data.measures.map(item => ({ value: item.id, label: localized(item.label) })),
      measure.id
    ),
    stage: echartsStage(t`${localized(measure.label)} dal ${first.year} al ${latest.year}`),
    mount: stage =>
      mountStageTimeLine(stage, points, selected.year, {
        formatValue: value => formatHouseholdValue(value, measure.unit),
        zeroBased: false,
        breakLabel: t`interruzione di serie segnalata da Eurostat`,
        ariaTitle: t`${localized(measure.label)} dal ${first.year} al ${latest.year}`,
        onSelectYear: year => {
          selection.focus = String(year);
          renderExplorer();
        }
      }),
    readout:
      metric(
        `${selected.year}`,
        formatHouseholdValue(selected.value, measure.unit),
        selected.flag ? t`interruzione di serie segnalata da Eurostat` : t`dato Eurostat`
      ) +
      metric(
        t`Dal ${first.year} al ${selected.year}`,
        formatHouseholdDelta(delta, measure.unit),
        crossesBreak ? t`attraversa una o più interruzioni di serie segnalate da Eurostat` : t`${first.year} è il primo anno pubblicato per questo indicatore`
      ) +
      metric(
        t`Copertura`,
        `${first.year}–${latest.year}`,
        currentYearLag > 0
          ? t`dato più recente con ${currentYearLag} ${currentYearLag === 1 ? t`anno` : t`anni`} di ritardo rispetto al conto dello Stato`
          : t`aggiornato all’ultimo anno del conto`
      ),
    boundary: t`${localized(measure.description)} Non misura salari individuali né patrimonio delle famiglie: servirebbero rispettivamente dati INPS e l’indagine sui bilanci delle famiglie di Banca d’Italia, fonti diverse da questa e non ancora integrate.`,
    source: dataset
      ? t`Fonte: Eurostat, dati trasmessi dall’Italia tramite ISTAT · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">apri la serie ↗</a>`
      : t`Fonte: Eurostat, dati trasmessi dall’Italia tramite ISTAT.`
  };
}

export const analysisPlaygroundCtl = mountPlayground({
  deckAttr: "explorer-id",
  urlParam: "analysis",
  deckScenes: explorerQuestions,
  deepScenes: deepDiveQuestions,
  sceneField: "explorerId",
  selectionsField: "explorerSelections",
  renderers: {
    budget: renderBudgetExplorer,
    taxes: renderTaxesExplorer,
    rigidity: renderRigidityExplorer,
    governments: renderGovernmentsExplorer,
    households: renderHouseholdsExplorer,
    works: renderWorksExplorer,
    territories: renderTerritoriesExplorer,
    health: renderHealthExplorer
  },
  elementsFor: () => ({
    deck: elements.analysisDeck,
    number: elements.playgroundNumber,
    title: elements.playgroundTitle,
    lead: elements.playgroundLead,
    controls: elements.playgroundControls,
    stage: elements.playgroundStage,
    readout: elements.playgroundReadout,
    boundary: elements.playgroundBoundary,
    source: elements.playgroundSource,
    playground: elements.analysisPlayground
  }),
  guard: () => !!(state.analyses && state.households),
  onControlChange: (sceneId, key, selection) => {
    if (sceneId === "territories" && key === "region") delete selection.municipality;
    if (sceneId === "works" && key === "region") selection.project = "total";
    if (sceneId === "households" && key === "measure") delete selection.focus;
  }
});

export function renderExplorer() {
  analysisPlaygroundCtl.render();
}
