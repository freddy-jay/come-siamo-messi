// "Dove finiscono le mie tasse": stima IRPEF con gli scaglioni in vigore dal 2026 e
// scontrino che ripartisce l'importo sulle missioni di spesa del rendiconto. La stima è
// dichiarata tale; la ripartizione è un esercizio illustrativo, non un rendiconto.

import type { AppContext } from "../context.ts";
import { must } from "../errors.ts";
import { numberFormat } from "../text.ts";
import type { MissionBreakdownPart, MissionTotal } from "./budget.ts";
import { missionBreakdown, missionExample, missionLabel, stateMissions } from "./budget.ts";
import { decimalFormatter, escapeHtml, escapeLabel, formatBillions, formatDate, numberArticle, numberFormatter, tidyLabel } from "./format.ts";
import { LOCALE_TAG, localHref, t } from "./i18n.ts";

// "Dove finiscono le mie tasse": stima IRPEF con gli scaglioni in vigore dal 2026 e scontrino che
// ripartisce l'importo sulle missioni di spesa del rendiconto. La stima è dichiarata
// tale nel testo a fianco; la ripartizione è un esercizio illustrativo, perché
// l'IRPEF finanzia il bilancio insieme a tutte le altre entrate.
const IRPEF_BRACKETS = [
  { upTo: 28_000, rate: 0.23 },
  { upTo: 50_000, rate: 0.33 },
  { upTo: Infinity, rate: 0.43 }
] as const;

function estimateIrpef(income: number): number {
  let remaining = Math.max(0, income);
  let previousCap = 0;
  let tax = 0;
  for (const bracket of IRPEF_BRACKETS) {
    const slice = Math.min(remaining, bracket.upTo - previousCap);
    if (slice <= 0) break;
    tax += slice * bracket.rate;
    remaining -= slice;
    previousCap = bracket.upTo;
  }
  return tax;
}

const euroFormatter = numberFormat(LOCALE_TAG, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

// Le righe dello scontrino sempre aperte: le prime cinque voci fanno circa due terzi della spesa
// (63% nel rendiconto 2025), le altre si aprono con un tocco. Lo scontrino ora viene prima del
// modulo, e sul telefono tredici righe da 60px spingevano i campi del reddito a quasi due
// schermate dalla risposta. Da 1200px il modulo sta accanto allo scontrino e le righe partono
// tutte aperte: chiuse, lasciavano la colonna dello scontrino più corta di metà di quella accanto.
const RECEIPT_OPEN_LINES = 5;
const RECEIPT_SIDE_BY_SIDE = "(min-width: 1200px)";

export function renderTaxReceipt(ctx: AppContext): void {
  const receipt = ctx.elements.taxReceipt;
  const accounts = ctx.state.accounts;
  if (!receipt || !accounts) return;
  const row = must(accounts.series.at(-1), "ultimo anno del rendiconto");
  const missions = stateMissions(row);
  const total = missions.reduce((sum, item) => sum + item.value, 0);
  const answer = ctx.elements.taxAnswer;
  // Senza il dettaglio per missione lo scontrino non si compila: lo si dice dove il lettore
  // guarda, nella frase in cima e nella card, invece di lasciarle vuote o «in caricamento».
  if (!missions.length || total <= 0) {
    const message = t`Il dettaglio della spesa del ${row.year} non è disponibile: lo scontrino non si può compilare.`;
    receipt.innerHTML = `<p class="tax-receipt-empty">${escapeHtml(message)}</p>`;
    if (answer) answer.textContent = message;
    return;
  }
  const income = Math.max(0, Number(must(ctx.elements.taxIncome, "#tax-income").value) || 0);
  const amountField = must(ctx.elements.taxAmount, "#tax-amount");
  const manual = amountField.dataset["manual"] === "1";
  if (!manual) amountField.value = String(Math.round(estimateIrpef(income)));
  const amount = Math.max(0, Number(amountField.value) || 0);
  // Come nel sito che ha ispirato la pagina: lo Stato spende più di quanto incassa,
  // quindi la spesa fatta "a tuo nome" è la tua IRPEF più una parte presa in prestito,
  // nella stessa proporzione del rendiconto (spese finali / entrate finali).
  const spendRatio = row.actual.finalRevenue > 0 ? row.actual.finalSpending / row.actual.finalRevenue : 1;
  const spendShare = amount * spendRatio;
  const borrowed = Math.max(0, spendShare - amount);
  const shown = missions.slice(0, 12);
  const rest = missions.slice(12);
  const lines: MissionTotal[] = [
    ...shown,
    ...(rest.length ? [{ code: "others", label: t`Tutte le altre voci (${rest.length})`, value: rest.reduce((sum, item) => sum + item.value, 0) }] : [])
  ];
  // Fondo scala della barra: il valore più alto dell'elenco, non il 100%. Con il 100%
  // la voce maggiore (16%) riempiva un sesto della riga e le ultime erano monconi da
  // pochi pixel, cioè la forma appiattiva proprio le differenze che deve mostrare.
  // È la stessa scelta di mountCategoryBars, dove l'asse si adatta al massimo.
  const maxValue = Math.max(...lines.map(item => item.value));
  const monthly = amount / 12;
  // Quando l'importo è scritto a mano, la nota non può continuare a chiamarlo "la nostra
  // stima": è un numero dell'utente, e il portale non spaccia per proprio un dato altrui.
  must(ctx.elements.taxNote, "#tax-note").textContent =
    income <= 0
      ? t`Scrivi un reddito, oppure direttamente l’IRPEF che paghi.`
      : manual
        ? t`Stai usando ${euroFormatter.format(amount)} l’anno, l’importo scritto da te. La nostra stima a scaglioni sarebbe ${euroFormatter.format(Math.round(estimateIrpef(income)))}.`
        : t`Stima a scaglioni: ${euroFormatter.format(amount)} l’anno, circa ${euroFormatter.format(monthly)} al mese. Se conosci la tua IRPEF, correggila nel campo qui sopra.`;
  // La frase-risposta in cima alla pagina: il reddito del modulo, l'IRPEF (la stima del portale,
  // oppure l'importo scritto da chi legge, detto come tale) e la voce più grande dello scontrino.
  // Della voce si dà la quota e non gli euro: gli euro della riga sono una parte della spesa
  // fatta a tuo nome (IRPEF più la parte presa in prestito), non della sola IRPEF, e due cifre
  // diverse per la stessa riga costringerebbero a rileggere. La voce più grande è la prima
  // missione, mai «Tutte le altre voci», che è un gruppo.
  if (answer) {
    const largest = must(missions[0], "missione più grande del rendiconto");
    const largestShare = (largest.value / total) * 100;
    const paid =
      amount <= 0
        ? t`Scrivi un reddito, oppure direttamente l’IRPEF che paghi.`
        : !manual
          ? t`Con un reddito di ${euroFormatter.format(income)} paghi circa ${euroFormatter.format(amount)} di IRPEF (stima del portale).`
          : income > 0
            ? t`Con un reddito di ${euroFormatter.format(income)} paghi ${euroFormatter.format(amount)} di IRPEF, l’importo scritto da te.`
            : t`Paghi ${euroFormatter.format(amount)} di IRPEF, l’importo scritto da te.`;
    const where = t`Divisa come la spesa dello Stato, la voce più grande è “${tidyLabel(missionLabel(largest.code) ?? largest.label)}”: ${numberArticle(largestShare)}${decimalFormatter.format(largestShare)}%.`;
    answer.innerHTML = `<b>${escapeHtml(paid)}</b>${amount > 0 ? ` ${escapeHtml(where)}` : ""}`;
  }
  // Le righe oltre la quinta stanno in un dettaglio nativo. La prima volta parte aperto solo se
  // il modulo sta accanto allo scontrino; poi resta come il lettore l'ha lasciato (ogni cifra
  // digitata ridisegna lo scontrino), e si apre da solo quando la voce scelta sta lì dentro,
  // altrimenti il tocco su una riga la farebbe sparire.
  const folded = lines.slice(RECEIPT_OPEN_LINES);
  const previous = receipt.querySelector(".tax-receipt-more");
  const showAll =
    (previous ? previous.hasAttribute("open") : window.matchMedia(RECEIPT_SIDE_BY_SIDE).matches) || folded.some(item => item.code === ctx.state.taxFocus);
  const renderLine = (item: MissionTotal): string => {
    const share = item.value / total;
    const open = ctx.state.taxFocus === item.code;
    return `<li class="${open ? "open" : ""}">
        <button type="button" data-mission="${escapeHtml(item.code)}" aria-expanded="${open}">
          <span>${escapeLabel(missionLabel(item.code) ?? item.label)}</span>
          <b>${euroFormatter.format(spendShare * share)}</b>
          <small>${decimalFormatter.format(share * 100)}%</small>
          <span class="tax-line-bar" aria-hidden="true"><i style="width:${((item.value / maxValue) * 100).toFixed(2)}%"></i></span>
        </button>
        ${
          open
            ? (() => {
                // Per il gruppo "tutte le altre voci" le sottovoci sono le missioni escluse
                // dalle prime dodici: senza, la quarta riga per importo restava l'unica muta,
                // e polizia, giustizia e università sparivano dalla pagina.
                const parts: MissionBreakdownPart[] =
                  item.code === "others"
                    ? rest.map(mission => ({ label: missionLabel(mission.code) ?? mission.label, value: mission.value }))
                    : missionBreakdown(row, item.code);
                const subList =
                  parts.length > 1
                    ? `<p class="tax-line-sub-title">${item.code === "others" ? t`Le maggiori di queste voci:` : t`Com’è composta nel rendiconto:`}</p><ul class="tax-line-sub">${parts
                        .slice(0, 5)
                        .map(part => `<li><span>${escapeLabel(part.label)}</span><b>${euroFormatter.format((spendShare * part.value) / total)}</b></li>`)
                        .join("")}</ul>`
                    : "";
                // Il nome che il rendiconto usa davvero: senza, la riga riscritta in italiano
                // corrente non sarebbe più ritrovabile nella fonte.
                const official = missionLabel(item.code) ? `<p class="tax-line-official">${t`Nel rendiconto: “${escapeLabel(item.label)}”`}</p>` : "";
                return `<div class="tax-line-detail"><p>${escapeHtml(missionExample(item.code) ?? t`Una delle voci più specifiche del bilancio: la trovi per esteso nel rendiconto, dal catalogo dei dati.`)}</p>${official}${subList}</div>`;
              })()
            : ""
        }
      </li>`;
  };
  // Con l'IRPEF a zero (campo svuotato per scrivere il proprio importo) l'elenco
  // diventerebbe tredici righe da 0 €, con le loro percentuali, mentre il resto della
  // pagina sparisce: una frase sola dentro la stessa card è più onesta e non fa
  // sgonfiare la pagina sotto le dita.
  receipt.innerHTML =
    amount <= 0
      ? `
    <p class="tax-receipt-empty">${t`Scrivi il tuo reddito e lo scontrino si compila da solo.`}</p>
  `
      : `
    <header>
      <p>${t`La spesa pubblica fatta a tuo nome · calcolo del portale sul rendiconto ${row.year}`}</p>
      <b>${euroFormatter.format(spendShare)}</b>
      <small>${
        borrowed > 0
          ? t`la tua IRPEF (${euroFormatter.format(amount)}) più ${euroFormatter.format(borrowed)} presi in prestito: il bilancio autorizzava ${formatBillions(row.actual.finalSpending)} di spese a fronte di ${formatBillions(row.actual.finalRevenue)} di entrate previste`
          : t`la tua IRPEF, divisa come la spesa dello Stato`
      } · ${t`tocca una voce per capire che cosa contiene`}</small>
    </header>
    <ul>${lines.slice(0, RECEIPT_OPEN_LINES).map(renderLine).join("")}</ul>
    ${
      folded.length
        ? `<details class="tax-receipt-more"${showAll ? " open" : ""}><summary>${folded.length === 1 ? t`Un’altra riga dello scontrino` : t`Altre ${folded.length} righe dello scontrino`}</summary><ul>${folded.map(renderLine).join("")}</ul></details>`
        : ""
    }
  `;
  // Area viva ridotta al solo totale: prima l'annuncio copriva tutto lo scontrino e a
  // ogni cifra digitata il lettore di schermo rileggeva titolo, totale e tredici voci.
  const live = ctx.elements.taxLive;
  if (live) {
    live.textContent =
      amount > 0
        ? t`Spesa pubblica fatta a tuo nome: ${euroFormatter.format(spendShare)} l’anno.`
        : t`Scrivi il tuo reddito e lo scontrino si compila da solo.`;
  }
  const facts = ctx.elements.taxFacts;
  if (facts) {
    // Equivalenze concrete calcolate solo dai dati del rendiconto già caricati.
    const secondsPerYear = 365 * 24 * 3600;
    // Gli interessi vengono presi dalla missione "Debito pubblico", la stessa riga che
    // compare nello scontrino: usare qui l'aggregato "Spese per interessi" darebbe due
    // numeri diversi per la stessa cosa nella stessa pagina.
    const interest = missions.find(item => item.code === "034")?.value ?? row.actual.interestSpending;
    const spendPerSecond = row.actual.finalSpending / secondsPerYear;
    const userInterest = spendShare * (interest / total);
    const burnSeconds = spendShare / spendPerSecond;
    // Sotto il decimo di secondo decimalFormatter stampa "0,0" e il titolo dichiarerebbe
    // zero, proprio sui redditi bassi. Lì si dice la soglia, non lo zero.
    const burnLabel = burnSeconds >= 0.1 ? t`${decimalFormatter.format(burnSeconds)} secondi` : t`meno di un decimo di secondo`;
    // La missione 020 "Tutela della salute" entra nello scontrino solo se sta nelle prime
    // dodici: nel rendiconto 2025 è la venticinquesima su trentaquattro e finisce dentro
    // "Tutte le altre voci". Citarla come riga visibile manderebbe il lettore a cercare
    // qualcosa che nell'elenco non c'è.
    const healthShare = ((missions.find(item => item.code === "020")?.value ?? 0) / total) * 100;
    const healthShown = shown.some(item => item.code === "020");
    facts.innerHTML =
      amount > 0
        ? `
      <p class="eyebrow"><span></span> ${t`Lo sapevi?`}</p>
      <div class="tax-facts-grid">
        <article>
          <span>${t`Interessi sul debito`}</span>
          <h4>${t`${escapeHtml(euroFormatter.format(userInterest))} non comprano niente`}</h4>
          <p>${t`Lo Stato paga ${escapeHtml(formatBillions(interest))} l’anno di interessi sul debito: circa ${escapeHtml(numberFormatter.format(Math.round(interest / secondsPerYear)))}\u00a0€ al secondo. Questa parte della tua quota non paga strade, scuole o stipendi: salda i prestiti già fatti.`} <a href="${localHref("/debito-pubblico")}">${t`Quanto debito abbiamo in tutto, e chi lo possiede`} →</a></p>
        </article>
        <article>
          <span>${t`Velocità della spesa`}</span>
          <h4>${t`Il tuo versamento dura ${escapeHtml(burnLabel)}`}</h4>
          <p>${t`Lo Stato spende circa ${escapeHtml(numberFormatter.format(Math.round(spendPerSecond)))}\u00a0€ al secondo: l’intera spesa fatta a tuo nome (${escapeHtml(euroFormatter.format(spendShare))}) si esaurisce in ${escapeHtml(burnLabel)}.`}</p>
        </article>
        <article>
          <span>${t`Giorno per giorno`}</span>
          <h4>${t`${escapeHtml(euroFormatter.format(spendShare / 365))} al giorno`}</h4>
          <p>${t`Spalmata sull’anno, la spesa pubblica a tuo nome vale ${escapeHtml(euroFormatter.format(spendShare / 365))} al giorno, circa ${escapeHtml(euroFormatter.format(spendShare / 12))} al mese.`}</p>
        </article>
        <article>
          <span>${t`Dov’è la sanità?`}</span>
          <h4>${t`La sanità non ha una riga sua`}</h4>
          <p>${
            healthShown
              ? t`Ospedali, medici di famiglia e farmaci non compaiono come voce a sé: lo Stato finanzia la sanità girando i soldi alle Regioni, quindi stanno quasi tutti nella voce “Soldi a Regioni e Comuni”. La riga “Sanità gestita direttamente dallo Stato” vale lo ${escapeHtml(decimalFormatter.format(healthShare))}% per questo, non perché la sanità costi poco.`
              : t`Ospedali, medici di famiglia e farmaci non compaiono come voce a sé: lo Stato finanzia la sanità girando i soldi alle Regioni, quindi stanno quasi tutti nella voce “Soldi a Regioni e Comuni”. La sanità gestita direttamente dallo Stato vale lo ${escapeHtml(decimalFormatter.format(healthShare))}% e nell’elenco è dentro “Tutte le altre voci”: è piccola per questo, non perché la sanità costi poco.`
          }</p>
        </article>
      </div>`
        : "";
  }
  // Fonte e metodo come nella pagina Redditi: la fonte dichiarata in grassetto, la data di
  // acquisizione, i collegamenti al CSV originale e al JSON della pagina. Prima erano dodici
  // righe di grigio senza un solo link per risalire ai dati.
  const spendingDataset = accounts.source.datasets.find(item => item.role === "spending-deep");
  must(ctx.elements.taxBoundary, "#tax-boundary").innerHTML = `
    <p>${t`<b>Come leggerlo.</b> La stima dell’IRPEF usa i tre scaglioni in vigore dal 2026 (23% fino a 28.000 €, 33% fino a 50.000 €, 43% oltre), senza detrazioni, addizionali o bonus: la tua imposta reale può essere diversa.`}</p>
    <p>${t`Il “reddito medio” del pulsante è il reddito complessivo medio dichiarato ai fini IRPEF: 25.820 €, statistiche del MEF sulle dichiarazioni 2025 (redditi 2024).`}</p>
    <p>${t`Lo scontrino divide la spesa fatta a tuo nome (la tua IRPEF più la parte presa in prestito) nelle proporzioni del rendiconto ${row.year}: le proporzioni sono del MEF, la divisione è un calcolo del portale. È un esercizio illustrativo, perché l’IRPEF finanzia il bilancio insieme a tutte le altre entrate. I nomi delle voci sono riscritti in italiano corrente: quello ufficiale del rendiconto compare quando apri la riga.`}</p>
    <div class="tax-sources" id="tax-fonti">
      <strong>${t`MEF · Rendiconto generale dello Stato ${row.year}`}</strong>
      <p>${t`BDAP · Ragioneria Generale dello Stato · dati acquisiti il ${formatDate(accounts.source.retrievedAt)}.`}</p>
      ${spendingDataset ? `<a href="${escapeHtml(spendingDataset.resourceUrl)}">${t`Spese per missione: CSV originale`} ↗</a>` : ""}
      <a href="/data/state-account.json" download>${t`Scarica i dati della pagina (JSON)`} ↓</a>
    </div>`;
  const contrib = ctx.elements.taxContrib;
  if (contrib) {
    // I contributi previdenziali non passano dal bilancio dello Stato ripartito qui
    // sopra: vanno al sistema pensionistico. Tre carte separate rendono visibile
    // il doppio binario, che a parole restava confuso.
    const workerShare = income * 0.0919;
    const employerShare = income * 0.2381;
    contrib.innerHTML =
      income > 0
        ? `
      <p class="eyebrow"><span></span> ${t`E la pensione?`}</p>
      <h3>${t`Dal tuo lavoro escono due prelievi diversi.`}</h3>
      <p class="tax-contrib-intro">${t`Lo scontrino di questa pagina riguarda solo l’IRPEF. I contributi previdenziali sono un’altra cosa: non vanno allo Stato ma all’INPS, e pagano le pensioni di chi è in pensione oggi, costruendo intanto il tuo diritto alla pensione di domani.`}</p>
      <div class="tax-contrib-cards">
        <div>
          <span>IRPEF</span>
          <b>${escapeHtml(euroFormatter.format(amount))}</b>
          <p>${t`va allo Stato e finanzia le voci dello scontrino.`}</p>
        </div>
        <div>
          <span>${t`Contributi · tua quota (9,19%)`}</span>
          <b>${escapeHtml(euroFormatter.format(workerShare))}</b>
          <p>${t`trattenuti in busta paga e versati all’INPS a tuo nome.`}</p>
        </div>
        <div>
          <span>${t`Contributi · quota del datore (23,81%)`}</span>
          <b>${escapeHtml(euroFormatter.format(employerShare))}</b>
          <p>${t`li versa il datore di lavoro all’INPS, in aggiunta al tuo lordo.`}</p>
        </div>
      </div>
      ${employerShare > amount ? `<p class="tax-contrib-punch">${t`Messi uno accanto all’altro: il tuo datore di lavoro versa per la tua pensione ${escapeHtml(euroFormatter.format(employerShare))} l’anno, più dei ${escapeHtml(euroFormatter.format(amount))} che tu paghi di IRPEF. È un costo del tuo lavoro che in busta paga non vedi.`}</p>` : ""}
      <p class="tax-contrib-note">${t`Stima per il lavoro dipendente su ${escapeHtml(euroFormatter.format(income))} di reddito; artigiani, commercianti e autonomi hanno aliquote diverse.`} <a href="${localHref("/pensioni")}">${t`Come funziona il sistema pensionistico`} →</a></p>
    `
        : "";
  }
}
