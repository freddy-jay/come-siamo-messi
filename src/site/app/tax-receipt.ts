// "Dove vanno le mie tasse?": stima IRPEF con gli scaglioni in vigore dal 2026 e
// scontrino che ripartisce l'importo sulle missioni di spesa del rendiconto. La stima è
// dichiarata tale; la ripartizione è un esercizio illustrativo, non un rendiconto.

import type { AppContext } from "../context.ts";
import { must, mustBe } from "../errors.ts";
import { glossaryLink } from "../glossary.ts";
// Gli scaglioni stanno in irpef.ts, una volta sola: li leggono anche l'esempio del vocabolario e
// la frase d'apertura scritta nell'HTML (leads.ts, taxesLead). La stima è dichiarata tale nel testo
// a fianco; la ripartizione sulle missioni è un esercizio illustrativo, perché l'IRPEF finanzia il
// bilancio insieme a tutte le altre entrate.
import { IRPEF_BRACKETS_SINCE, estimateIrpef, irpefBracketList } from "../irpef.ts";
import { euroFormat, taxesLead, taxReceiptFigure } from "../leads.ts";
import { parseTypedAmount } from "../wealth-model.ts";
import type { MissionBreakdownPart, MissionTotal } from "./budget.ts";
import { missionBreakdown, missionExample, missionLabel, stateMissions } from "./budget.ts";
import { decimalFormatter, escapeHtml, escapeLabel, formatBillions, formatDate, numberArticle, numberFormatter, tidyLabel } from "./format.ts";
import { LOCALE_TAG, localHref, t } from "./i18n.ts";

const euroFormatter = euroFormat(LOCALE_TAG);

// Le righe dello scontrino sempre aperte: le prime cinque voci fanno circa due terzi della spesa
// (63% nel rendiconto 2025), le altre si aprono con un tocco. Lo scontrino ora viene prima del
// modulo, e sul telefono tredici righe da 60px spingevano i campi del reddito a quasi due
// schermate dalla risposta. Da 1200px il modulo sta accanto allo scontrino e le righe partono
// tutte aperte: chiuse, lasciavano la colonna dello scontrino più corta di metà di quella accanto.
const RECEIPT_OPEN_LINES = 5;
const RECEIPT_OPEN_LINES_PHONE = 4;
const RECEIPT_WIDE = "(min-width: 768px)";

// Il reddito e l'IRPEF si scrivono come li scrive una persona, «30.000» compreso, e la nota sotto il
// campo dà proprio quell'esempio. Un campo number leggeva «30.000» come 30: ora è testo con la
// tastiera numerica, letto da parseTypedAmount come il patrimonio di /ricchezza (Apple HIG, Text
// fields: «Validate fields when it makes sense»; Virtual keyboards: «Choose a keyboard that matches
// the type of content»). Un testo che non è un numero, o un importo negativo, vale zero, come prima
// un campo vuoto.
// In euro interi, come il campo una volta riordinato: «30000,6» lasciava lo scontrino su 30.000,60 €
// mentre il campo, uscendo, mostrava 30.001.
function fieldAmount(field: HTMLInputElement): number {
  return Math.max(0, Math.round(parseTypedAmount(field.value) ?? 0));
}

// Lasciando il campo, il numero torna con i separatori delle migliaia, in euro interi come lo usa lo
// scontrino. Non mentre si scrive: riscrivere il campo a ogni tasto farebbe saltare il cursore.
function tidyAmountField(field: HTMLInputElement): void {
  if (parseTypedAmount(field.value) !== null) field.value = numberFormatter.format(Math.round(fieldAmount(field)));
}

// Invio non invia nulla (lo scontrino si ridisegna a ogni tasto): il tasto della tastiera dice
// «Fine» (enterkeyhint="done" nell'HTML) e chiude la tastiera, e lasciare il campo lo riordina.
function bindAmountField(field: HTMLInputElement): void {
  field.addEventListener("change", () => {
    tidyAmountField(field);
  });
  field.addEventListener("keydown", event => {
    if (event.key === "Enter") field.blur();
  });
}

// La testa della scheda dello scontrino sta fuori dallo scontrino (D38: domanda, risposta, poi la
// fila dei comandi): l'etichetta, la tua IRPEF e la didascalia, scritte nell'HTML da build-leads per
// il reddito di partenza. Si riscrivono solo se cambiano, così la pagina non si muove.
function writeReceiptHead(label: string, total: string, note: string): void {
  for (const [selector, text] of [
    ['[data-lead="tax-receipt-label"]', label],
    ["#tax-total", total],
    ["#tax-caption", note]
  ] as const) {
    const node = document.querySelector(selector);
    if (node !== null && node.textContent !== text) node.textContent = text;
  }
}
const RECEIPT_SIDE_BY_SIDE = "(min-width: 1200px)";

// Divide un importo in euro interi fra dei pesi, e le parti sommano esattamente all'importo: ognuna
// prende la sua quota arrotondata per difetto e gli euro che avanzano vanno alle parti con il resto
// più grande (a parità, alla riga più in alto). Arrotondate una per una, le tredici righe dello
// scontrino sommavano a 7.099 o 7.101 € sotto un totale di 7.100 €: chi le somma a mano deve
// ritrovare il totale.
export function splitEuros(amount: number, weights: readonly number[]): number[] {
  const whole = Math.round(amount);
  const sum = weights.reduce((total, weight) => total + weight, 0);
  if (whole <= 0 || sum <= 0) return weights.map(() => 0);
  const raw = weights.map(weight => (whole * weight) / sum);
  const parts = raw.map(value => Math.floor(value));
  const left = whole - parts.reduce((total, part) => total + part, 0);
  const byRemainder = raw
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of byRemainder.slice(0, left)) parts[index] = (parts[index] ?? 0) + 1;
  return parts;
}

// Una riga dello scontrino: la missione (o il gruppo «Tutte le altre voci»), la sua spesa nel
// rendiconto, che fa la quota, e la parte della tua IRPEF che le tocca, in euro interi.
export interface ReceiptLine extends MissionTotal {
  readonly euros: number;
}

export interface ReceiptSplit {
  readonly lines: readonly ReceiptLine[];
  readonly rest: readonly MissionTotal[];
}

// Le righe dello scontrino: le prime dodici missioni per spesa e, se ce ne sono altre, il gruppo
// «Tutte le altre voci», con la tua IRPEF divisa nelle loro proporzioni. Le righe sommano alla tua
// IRPEF e il totale in grande è la tua IRPEF: la parte che lo Stato prende in prestito sta fuori
// dallo scontrino, in una riga sua (#tax-borrowed).
// La seconda frase della risposta: la voce più grande dello scontrino, con la sua quota e i suoi
// euro (gli stessi della prima riga, perché le righe dividono proprio quella IRPEF). La voce più
// grande è la prima missione, mai «Tutte le altre voci», che è un gruppo. Con il reddito di partenza
// la frase sta già nell'HTML come copia di riserva: test/tax-answer.test.ts la confronta con questa.
export function largestItemSentence(missions: readonly MissionTotal[], whole: number): string {
  const total = missions.reduce((sum, item) => sum + item.value, 0);
  const largest = must(splitReceipt(missions, whole).lines[0], "voce più grande dello scontrino");
  const largestShare = (largest.value / total) * 100;
  return t`Divisa come la spesa dello Stato, la voce più grande è “${tidyLabel(missionLabel(largest.code) ?? largest.label)}”: ${numberArticle(largestShare)}${decimalFormatter.format(largestShare)}%, cioè ${euroFormatter.format(largest.euros)}.`;
}

export function splitReceipt(missions: readonly MissionTotal[], amount: number): ReceiptSplit {
  const rest = missions.slice(12);
  const groups: MissionTotal[] = [
    ...missions.slice(0, 12),
    ...(rest.length ? [{ code: "others", label: t`Tutte le altre voci (${rest.length})`, value: rest.reduce((sum, item) => sum + item.value, 0) }] : [])
  ];
  const euros = splitEuros(
    amount,
    groups.map(item => item.value)
  );
  return { lines: groups.map((item, index) => ({ ...item, euros: euros[index] ?? 0 })), rest };
}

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
  const income = fieldAmount(must(ctx.elements.taxIncome, "#tax-income"));
  const amountField = must(ctx.elements.taxAmount, "#tax-amount");
  const manual = amountField.dataset["manual"] === "1";
  const estimate = Math.round(estimateIrpef(income));
  if (!manual) amountField.value = numberFormatter.format(estimate);
  const amount = fieldAmount(amountField);
  // L'IRPEF in euro interi, come la stampa lo scontrino: le condizioni guardano questa e non
  // l'importo scritto, altrimenti 0,4 € passava come IRPEF e disegnava tredici righe da 0 €.
  const whole = Math.round(amount);
  const { lines, rest } = splitReceipt(missions, whole);
  // Il bilancio autorizza più spese di quante entrate preveda: nella stessa proporzione (spese
  // finali / entrate finali del rendiconto), le spese autorizzate a tuo nome superano la tua IRPEF,
  // e la differenza si copre con prestiti. Prima questa parte stava dentro il totale dello
  // scontrino, e il primo schermo mostrava quattro cifre che non tornavano fra loro (7.100 € nella
  // frase, 8.859 € in grande, 1.450 € nella prima riga, 16,4%): ora ha una riga sua, dopo.
  const spendRatio = row.actual.finalRevenue > 0 ? row.actual.finalSpending / row.actual.finalRevenue : 1;
  const borrowed = Math.max(0, whole * spendRatio - whole);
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
        ? t`Stai usando ${euroFormatter.format(amount)} l’anno, l’importo scritto da te. La nostra stima a scaglioni sarebbe ${euroFormatter.format(estimate)}.`
        : t`Stima a scaglioni: ${euroFormatter.format(amount)} l’anno, circa ${euroFormatter.format(monthly)} al mese. Se conosci la tua IRPEF, correggila nel campo qui sopra.`;
  // Con il reddito scritto e l'IRPEF svuotata (o sotto l'euro) lo scontrino resta vuoto: la frase,
  // la scheda e l'area viva chiedono l'IRPEF, come la nota sotto il campo, invece del reddito che
  // c'è già.
  const emptyReceipt =
    income > 0 ? t`Scrivi nel campo l’IRPEF che paghi e lo scontrino si compila da solo.` : t`Scrivi il tuo reddito e lo scontrino si compila da solo.`;
  // La frase-risposta in cima alla pagina: il reddito del modulo, l'IRPEF (la stima del portale,
  // oppure l'importo scritto da chi legge, detto come tale) e la voce più grande dello scontrino,
  // con la sua quota e i suoi euro: gli stessi della prima riga, perché le righe dividono proprio
  // quella IRPEF. La voce più grande è la prima missione, mai «Tutte le altre voci», che è un gruppo.
  if (answer) {
    const paid =
      whole > 0
        ? !manual
          ? taxesLead(t, LOCALE_TAG, income)
          : income > 0
            ? t`Con un reddito di ${euroFormatter.format(income)} paghi ${euroFormatter.format(whole)} di IRPEF, l’importo scritto da te.`
            : t`Paghi ${euroFormatter.format(whole)} di IRPEF, l’importo scritto da te.`
        : income > 0
          ? estimate > 0
            ? t`Con un reddito di ${euroFormatter.format(income)} la stima del portale sarebbe ${euroFormatter.format(estimate)} di IRPEF: scrivi nel campo l’IRPEF che paghi e lo scontrino si compila.`
            : t`Con un reddito di ${euroFormatter.format(income)} la stima del portale è ${euroFormatter.format(0)} di IRPEF: non c’è niente da dividere fra le voci di spesa.`
          : t`Scrivi un reddito, oppure direttamente l’IRPEF che paghi.`;
    const where = largestItemSentence(missions, whole);
    // Con il reddito di partenza la frase è già nell'HTML (build-leads.ts per la prima, la copia di
    // riserva per la seconda): si riscrive solo se dice altro, così la pagina non si muove.
    const text = whole > 0 ? `${paid} ${where}` : paid;
    if (answer.textContent !== text) answer.innerHTML = `<b>${escapeHtml(paid)}</b>${whole > 0 ? ` ${escapeHtml(where)}` : ""}`;
  }
  // Le righe oltre la quinta stanno in un dettaglio nativo, aperto o chiuso come l'ha lasciato il
  // lettore: lo stato sta in ctx.state, aggiornato dall'evento toggle, perché ogni cifra digitata
  // ridisegna lo scontrino e una scheda vuota nel mezzo (IRPEF svuotata) non ha il dettaglio da
  // cui rileggerlo. Finché il lettore non lo tocca decide la larghezza: aperto dove il modulo sta
  // accanto. Una riga piegata si sceglie solo a dettaglio aperto, quindi la voce scelta non ha
  // bisogno di riaprirlo: prima lo riapriva a ogni cifra anche dopo che il lettore l'aveva chiuso.
  // La testa dello scontrino è la stessa che build-leads scrive nell'HTML per il reddito di partenza.
  const head = taxReceiptFigure(t, LOCALE_TAG, row.year, income, manual ? whole : null);
  writeReceiptHead(head.label, euroFormatter.format(whole), head.note);
  // Sul telefono quattro righe aperte invece di cinque: i nomi lunghi vanno su due righe, e la scheda
  // deve stare in poco più di mezzo schermo (D38).
  const openLines = window.matchMedia(RECEIPT_WIDE).matches ? RECEIPT_OPEN_LINES : RECEIPT_OPEN_LINES_PHONE;
  const folded = lines.slice(openLines);
  const showAll = ctx.state.taxReceiptExpanded ?? window.matchMedia(RECEIPT_SIDE_BY_SIDE).matches;
  const renderLine = (item: ReceiptLine): string => {
    const open = ctx.state.taxFocus === item.code;
    return `<li class="${open ? "open" : ""}">
        <button type="button" data-mission="${escapeHtml(item.code)}" aria-expanded="${open}">
          <span>${escapeLabel(missionLabel(item.code) ?? item.label)}</span>
          <b>${euroFormatter.format(item.euros)}</b>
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
                // Le sottovoci dividono gli euro della riga, non l'IRPEF intera: arrotondate una per
                // una mancavano la riga di un euro (506 € sopra, 507 € sommando le parti).
                const partEuros = splitEuros(
                  item.euros,
                  parts.map(part => part.value)
                );
                const subList =
                  parts.length > 1
                    ? `<p class="tax-line-sub-title">${item.code === "others" ? t`Le maggiori di queste voci:` : t`Com’è composta nel rendiconto:`}</p><ul class="tax-line-sub">${parts
                        .slice(0, 5)
                        .map((part, index) => `<li><span>${escapeLabel(part.label)}</span><b>${euroFormatter.format(partEuros[index] ?? 0)}</b></li>`)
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
    whole <= 0
      ? `
    <p class="tax-receipt-empty">${escapeHtml(emptyReceipt)}</p>
  `
      : `
    <ul>${lines.slice(0, openLines).map(renderLine).join("")}</ul>
    ${
      folded.length
        ? `<details class="tax-receipt-more"${showAll ? " open" : ""}><summary>${folded.length === 1 ? t`Un’altra riga dello scontrino` : t`Altre ${folded.length} righe dello scontrino`}</summary><ul>${folded.map(renderLine).join("")}</ul></details>`
        : ""
    }
  `;
  const more = receipt.querySelector(".tax-receipt-more");
  if (more instanceof HTMLDetailsElement)
    more.addEventListener("toggle", () => {
      ctx.state.taxReceiptExpanded = more.open;
    });
  // La parte presa in prestito, in una riga dopo lo scontrino e fuori dal suo totale.
  const borrowedNote = ctx.elements.taxBorrowed;
  if (borrowedNote) {
    borrowedNote.hidden = whole <= 0 || borrowed < 0.5;
    borrowedNote.textContent = borrowedNote.hidden
      ? ""
      : t`Il bilancio ${row.year} autorizzava ${formatBillions(row.actual.finalSpending)} di spese a fronte di ${formatBillions(row.actual.finalRevenue)} di entrate previste: la differenza si copre con prestiti. Nella stessa proporzione, le spese autorizzate a tuo nome superano la tua IRPEF di circa ${euroFormatter.format(borrowed)} (calcolo del portale).`;
  }
  // Area viva ridotta al solo totale: prima l'annuncio copriva tutto lo scontrino e a
  // ogni cifra digitata il lettore di schermo rileggeva titolo, totale e tredici voci.
  const live = ctx.elements.taxLive;
  if (live) {
    live.textContent = whole > 0 ? t`La tua IRPEF divisa fra le voci di spesa: ${euroFormatter.format(whole)} l’anno.` : emptyReceipt;
  }
  // La tabella dei dettagli: ogni riga dello scontrino con i suoi euro e la sua quota della spesa.
  // Le righe in cima mostrano solo gli euro (D38): la quota si legge qui.
  const table = document.getElementById("tax-table");
  if (table)
    table.innerHTML =
      whole > 0
        ? `<table><caption>${t`La tua IRPEF divisa come la spesa del rendiconto ${row.year}: euro e quota della spesa`}</caption><thead><tr><th scope="col">${t`Voce`}</th><th scope="col">${t`Euro`}</th><th scope="col">${t`Quota`}</th></tr></thead><tbody>${lines
            .map(
              item =>
                `<tr><th scope="row">${escapeLabel(missionLabel(item.code) ?? item.label)}</th><td>${euroFormatter.format(item.euros)}</td><td>${decimalFormatter.format((item.value / total) * 100)}%</td></tr>`
            )
            .join("")}</tbody></table>`
        : "";
  const facts = ctx.elements.taxFacts;
  if (facts) {
    // Equivalenze concrete calcolate solo dai dati del rendiconto già caricati. Due restano in
    // vista (D38: gli interessi che non comprano niente, la sanità che non ha una riga sua); le
    // altre due stanno dietro «Di più».
    const secondsPerYear = 365 * 24 * 3600;
    // Gli interessi vengono presi dalla missione "Debito pubblico", la stessa riga che
    // compare nello scontrino: usare qui l'aggregato "Spese per interessi" darebbe due
    // numeri diversi per la stessa cosa nella stessa pagina.
    const interest = missions.find(item => item.code === "034")?.value ?? row.actual.interestSpending;
    const spendPerSecond = row.actual.finalSpending / secondsPerYear;
    const userInterest = lines.find(item => item.code === "034")?.euros ?? whole * (interest / total);
    const burnSeconds = whole / spendPerSecond;
    // Sotto il decimo di secondo decimalFormatter stampa "0,0" e il titolo dichiarerebbe
    // zero, proprio sui redditi bassi. Lì si dice la soglia, non lo zero.
    const burnLabel = burnSeconds >= 0.1 ? t`${decimalFormatter.format(burnSeconds)} secondi` : t`meno di un decimo di secondo`;
    // La missione 020 "Tutela della salute" entra nello scontrino solo se sta nelle prime
    // dodici: nel rendiconto 2025 è la venticinquesima su trentaquattro e finisce dentro
    // "Tutte le altre voci".
    const healthShare = ((missions.find(item => item.code === "020")?.value ?? 0) / total) * 100;
    const healthShown = lines.some(item => item.code === "020");
    const factsOpen = facts.querySelector("details")?.open === true;
    facts.innerHTML =
      whole > 0
        ? `
      <h2 class="eyebrow"><span></span> ${t`Lo sapevi?`}</h2>
      <div class="tax-facts-grid">
        <article>
          <span>${t`Interessi sul debito`}</span>
          <h3>${t`${escapeHtml(euroFormatter.format(userInterest))} non comprano niente`}</h3>
          <p>${t`Il bilancio dello Stato autorizza ${escapeHtml(formatBillions(interest))} l’anno di interessi sul debito: circa ${escapeHtml(numberFormatter.format(Math.round(interest / secondsPerYear)))}\u00a0€ al secondo. Questa parte della tua quota non paga strade, scuole o stipendi: paga il costo dei prestiti già fatti.`} <a href="${localHref("/debito-pubblico")}">${t`Quanto debito abbiamo in tutto, e chi lo possiede`}&nbsp;→</a></p>
        </article>
        <article>
          <span>${t`Dov’è la sanità?`}</span>
          <h3>${t`La sanità non ha una riga sua`}</h3>
          <p>${
            healthShown
              ? t`Ospedali, medici di famiglia e farmaci non compaiono come voce a sé: lo Stato finanzia la sanità girando i soldi alle Regioni, quindi stanno quasi tutti nella voce “Soldi a Regioni e Comuni”. La riga “Sanità gestita direttamente dallo Stato” vale lo ${escapeHtml(decimalFormatter.format(healthShare))}% per questo, non perché la sanità costi poco.`
              : t`Ospedali, medici di famiglia e farmaci non compaiono come voce a sé: lo Stato finanzia la sanità girando i soldi alle Regioni, quindi stanno quasi tutti nella voce “Soldi a Regioni e Comuni”. La sanità gestita direttamente dallo Stato vale lo ${escapeHtml(decimalFormatter.format(healthShare))}% e nell’elenco è dentro “Tutte le altre voci”: è piccola per questo, non perché la sanità costi poco.`
          }</p>
        </article>
      </div>
      <details class="page-detail tax-facts-more"${factsOpen ? " open" : ""}>
        <summary>${t`Di più: altri due modi di leggere la tua IRPEF`}</summary>
        <div class="tax-facts-grid">
          <article>
            <span>${t`Velocità della spesa`}</span>
            <h3>${t`Il tuo versamento dura ${escapeHtml(burnLabel)}`}</h3>
            <p>${t`Il bilancio autorizza circa ${escapeHtml(numberFormatter.format(Math.round(spendPerSecond)))}\u00a0€ di spese al secondo: la tua IRPEF (${escapeHtml(euroFormatter.format(whole))}) ne copre ${escapeHtml(burnLabel)}.`}</p>
          </article>
          <article>
            <span>${t`Giorno per giorno`}</span>
            <h3>${t`${escapeHtml(euroFormatter.format(whole / 365))} al giorno`}</h3>
            <p>${t`Spalmata sull’anno, la tua IRPEF vale ${escapeHtml(euroFormatter.format(whole / 365))} al giorno, circa ${escapeHtml(euroFormatter.format(whole / 12))} al mese.`}</p>
          </article>
        </div>
      </details>`
        : "";
  }
  // Fonte e metodo come nella pagina Redditi: la fonte dichiarata in grassetto, la data di
  // acquisizione, i collegamenti al CSV originale e al JSON della pagina. Prima erano dodici
  // righe di grigio senza un solo link per risalire ai dati.
  const spendingDataset = accounts.source.datasets.find(item => item.role === "spending-deep");
  must(ctx.elements.taxBoundary, "#tax-boundary").innerHTML = `
    <p>${t`<b>Come leggerlo.</b> La stima dell’IRPEF usa gli ${glossaryLink("scaglione", t`scaglioni`, LOCALE_TAG)} in vigore dal ${IRPEF_BRACKETS_SINCE} (${irpefBracketList(t, LOCALE_TAG)}), senza detrazioni, addizionali o bonus: la tua imposta reale può essere diversa.`}</p>
    <p>${t`Il “reddito medio” del pulsante è il reddito complessivo medio dichiarato ai fini IRPEF: 25.820\u00a0€, statistiche del MEF sulle dichiarazioni 2025 (redditi 2024).`}</p>
    <p>${t`Lo scontrino divide la tua IRPEF nelle proporzioni della spesa del rendiconto ${row.year}: le proporzioni sono del MEF, la divisione è un calcolo del portale, con le righe arrotondate all’euro in modo che sommino al totale. È un esercizio illustrativo, perché l’IRPEF finanzia il bilancio insieme a tutte le altre entrate e ai prestiti. I nomi delle voci sono riscritti in italiano corrente: quello ufficiale del rendiconto compare quando apri la riga.`}</p>
    <div class="tax-sources" id="tax-fonti">
      <strong>${t`MEF · Rendiconto generale dello Stato ${row.year}`}</strong>
      <p>${t`BDAP · Ragioneria Generale dello Stato · dati acquisiti il ${formatDate(accounts.source.retrievedAt)}.`}</p>
      ${spendingDataset ? `<a href="${escapeHtml(spendingDataset.resourceUrl)}">${t`Spese per missione: CSV originale`} ↗</a>` : ""}
      <a href="/data/state-account.json" download>${t`Scarica i dati della pagina (JSON)`} ↓</a>
    </div>`;
  const contrib = ctx.elements.taxContrib;
  if (contrib) {
    // I contributi previdenziali non passano dal bilancio dello Stato ripartito qui sopra: vanno al
    // sistema pensionistico. Una cifra sola (D38): quello che il datore versa per la tua pensione; la
    // tua quota, il confronto con l'IRPEF e i limiti stanno nei dettagli.
    const workerShare = income * 0.0919;
    const employerShare = income * 0.2381;
    const contribOpen = contrib.querySelector("details")?.open === true;
    contrib.innerHTML =
      income > 0
        ? `
      <h2>${t`E la pensione?`}</h2>
      <div class="playground-answer"><div><span>${t`Contributi del datore all’INPS, l’anno`}</span><b>${escapeHtml(euroFormatter.format(employerShare))}</b></div></div>
      <p class="tax-contrib-intro">${t`Il tuo datore li versa per la tua pensione, in aggiunta al tuo lordo: non vanno allo Stato e non sono nello scontrino. Stima del portale per il lavoro dipendente.`}</p>
      <details class="card-details"${contribOpen ? " open" : ""}>
        <summary>${t`Dettagli, metodo e fonte`}</summary>
        <div class="card-details-body">
          <p>${t`Lo scontrino di questa pagina riguarda solo l’IRPEF. I ${glossaryLink("contributi-sociali", t`contributi previdenziali`, LOCALE_TAG)} sono un’altra cosa: vanno all’INPS, e pagano le pensioni di chi è in pensione oggi, costruendo intanto il tuo diritto alla pensione di domani.`}</p>
          <div class="playground-readout"><div><span>${t`Contributi · tua quota (9,19%)`}</span><b>${escapeHtml(euroFormatter.format(workerShare))}</b><small>${t`trattenuti in busta paga e versati all’INPS a tuo nome.`}</small></div></div>
          ${whole > 0 && employerShare > whole ? `<p>${t`Messi uno accanto all’altro: il tuo datore di lavoro versa per la tua pensione ${escapeHtml(euroFormatter.format(employerShare))} l’anno, più dei ${escapeHtml(euroFormatter.format(whole))} che tu paghi di IRPEF. È un costo del tuo lavoro che in busta paga non vedi.`}</p>` : ""}
          <p>${t`Stima per il lavoro dipendente su ${escapeHtml(euroFormatter.format(income))} di reddito; artigiani, commercianti e autonomi hanno aliquote diverse.`} <a href="${localHref("/pensioni")}">${t`Come funziona il sistema pensionistico`}&nbsp;→</a></p>
        </div>
      </details>
    `
        : "";
  }
}

// I comandi dello scontrino: reddito, IRPEF corretta a mano, righe che si aprono, reddito medio.
// Stanno qui e non in app.ts perché questo modulo lo carica solo /le-mie-tasse (import() dinamico,
// precaricato da page-start.ts): le altre pagine non scaricano lo scontrino.
export function bindTaxReceipt(ctx: AppContext): void {
  const { elements, state } = ctx;
  // «Cambia il reddito» è un dettaglio chiuso: il collegamento in cima alla pagina (#tax-change) lo apre.
  const change = document.getElementById("tax-change");
  if (change instanceof HTMLDetailsElement) {
    if (window.location.hash === "#tax-change") change.open = true;
    document.addEventListener("click", event => {
      if (event.target instanceof Element && event.target.closest('a[href$="#tax-change"]')) change.open = true;
    });
  }
  must(elements.taxForm, "#tax-form").addEventListener("submit", event => {
    event.preventDefault();
  });
  const taxIncome = must(elements.taxIncome, "#tax-income");
  const taxAmount = must(elements.taxAmount, "#tax-amount");
  const taxReceipt = must(elements.taxReceipt, "#tax-receipt");
  taxIncome.addEventListener("input", () => {
    // Cambiare il reddito riattiva la stima automatica dell'IRPEF.
    taxAmount.dataset["manual"] = "0";
    renderTaxReceipt(ctx);
  });
  taxAmount.addEventListener("input", () => {
    taxAmount.dataset["manual"] = "1";
    renderTaxReceipt(ctx);
  });
  bindAmountField(taxIncome);
  bindAmountField(taxAmount);
  taxReceipt.addEventListener("click", event => {
    const line = mustBe(event.target, Element, "bersaglio del click sullo scontrino").closest("[data-mission]");
    if (!line) return;
    const code = must(mustBe(line, HTMLElement, "[data-mission]").dataset["mission"], "data-mission");
    state.taxFocus = state.taxFocus === code ? null : code;
    renderTaxReceipt(ctx);
    // Il render riscrive l'intero scontrino: il pulsante appena premuto viene distrutto
    // e ricreato, quindi senza questa riga il fuoco tornerebbe al body e il nuovo
    // aria-expanded non verrebbe mai annunciato. preventScroll perché la pagina non
    // deve saltare a ogni apertura.
    const reopened = taxReceipt.querySelector(`[data-mission="${CSS.escape(code)}"]`);
    if (reopened) mustBe(reopened, HTMLElement, "[data-mission]").focus({ preventScroll: true });
  });
  elements.taxAverage?.addEventListener("click", () => {
    taxIncome.value = numberFormatter.format(25820);
    taxAmount.dataset["manual"] = "0";
    renderTaxReceipt(ctx);
  });
}
