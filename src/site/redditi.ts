// Pagina Redditi: la distribuzione dei redditi dichiarati per fascia d'età e il confronto
// personale. I calcoli (classi, intervalli, celle non pubblicate) stanno in income-model.ts;
// qui c'è solo la presentazione. I testi sono in t`…` come in app.ts, che passa t e la lingua.
import { compareIncome, countBounds, medianBandIndex, nationalBounds, nationalComparison, compactShare } from "./income-model.ts";
import type { CountBounds } from "./income-model.ts";
import { isIncomeSnapshot } from "./types.ts";
import type { IncomeBand, IncomeGroup, IncomeSnapshot, Translate } from "./types.ts";
import { MissingElementError, must, mustBe, SnapshotError } from "./errors.ts";
// L'escape dell'HTML è quello condiviso di src/site/text.ts: una sola versione per tutto
// il portale, apostrofo compreso (le etichette della fonte ne sono piene).
import { escapeHtml } from "./text.ts";

// Una riga della tabella: l'etichetta della fascia e gli indici delle classi della fonte
// che ci finiscono dentro (una sola nella vista a 34 classi, più d'una in quella a 9).
interface BandRow {
  readonly label: string;
  readonly indices: readonly number[];
}

// La colonna «Tutte le età» non è un gruppo pubblicato: ha solo il totale nazionale.
interface NationalCohort {
  readonly key: "all";
  readonly total: number;
}

type Cohort = NationalCohort | IncomeGroup;

// La colonna nazionale si riconosce dalla chiave, come ha sempre fatto il codice. Serve un
// predicato e non un confronto in linea perché IncomeGroup dichiara key come stringa
// qualsiasi: senza, il compilatore non sa che nel ramo «non è all» restano i gruppi d'età.
function isNationalCohort(cohort: Cohort): cohort is NationalCohort {
  return cohort.key === "all";
}

// I nodi della pagina. Qui non si restringe con instanceof come altrove: il finto DOM dei
// test non costruisce veri HTMLInputElement, quindi le proprietà che il codice scrive sono
// opzionali nel tipo e quelle che legge si controllano con `in`, che il finto DOM soddisfa.
interface ControlNode extends HTMLElement {
  disabled?: boolean;
}

interface FormNode extends HTMLElement {
  noValidate?: boolean;
}

interface ValueNode extends ControlNode {
  readonly value: string;
}

interface AmountNode extends ValueNode {
  readonly valueAsNumber: number;
}

// Il genitore della tabella: nel browser ha sempre una classList, nel finto DOM dei test no.
interface MaybeClassed {
  readonly classList?: DOMTokenList;
}

function isValueNode(node: HTMLElement): node is ValueNode {
  return "value" in node;
}

function isAmountNode(node: HTMLElement): node is AmountNode {
  return "valueAsNumber" in node;
}

function pageNode(id: string): HTMLElement {
  return must(document.getElementById(id), `#${id}`);
}

function valueNode(id: string): ValueNode {
  const node = pageNode(id);
  if (!isValueNode(node)) throw new MissingElementError(`#${id}`);
  return node;
}

function amountNode(id: string): AmountNode {
  const node = pageNode(id);
  if (!isAmountNode(node)) throw new MissingElementError(`#${id}`);
  return node;
}

// Quello che app.ts passa alla pagina: la funzione di traduzione e la lingua dei numeri.
export interface InitializeIncomeOptions {
  readonly t: Translate;
  readonly locale: string;
}

export async function initializeIncome({ t, locale }: InitializeIncomeOptions): Promise<void> {
  const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const money = (value: number): string => `${integer.format(value)} €`;
  const ageName = (key: string): string => (key === "oltre 64" ? t`65 anni e oltre` : t`${key.replaceAll(" - ", "–")} anni`);
  const numberRange = ([low, high]: CountBounds): string => (low === high ? integer.format(low) : `${integer.format(low)}–${integer.format(high)}`);
  const percentRange = ([low, high]: CountBounds, total: number): string => {
    if (low === high) {
      if (low > 0 && (low / total) * 100 < 0.1) return `<${decimal.format(0.1)}%`;
      return `${decimal.format((low / total) * 100)}%`;
    }
    // Gli estremi dell'intervallo si arrotondano verso l'esterno, così resta visibile.
    return `${decimal.format(Math.floor((low / total) * 1000) / 10)}–${decimal.format(Math.ceil((high / total) * 1000) / 10)}%`;
  };
  // La classe MEF resta leggibile con il suo nome ufficiale: «da 29.000 a 35.000».
  const bandName = (band: IncomeBand): string =>
    band.lower === null
      ? t`meno di ${money(must(band.upper, "limite superiore della prima classe di reddito"))}`
      : band.upper === null
        ? t`oltre ${money(band.lower)}`
        : band.lower === 0 && band.upper === 0
          ? t`zero`
          : band.upper === 0
            ? t`da ${money(band.lower)} a 0 €`
            : t`da ${money(band.lower)} a ${money(band.upper)}`;

  const tableRoot = pageNode("income-distribution");
  const detail: ControlNode = pageNode("income-detail");
  const form: FormNode = pageNode("income-form");
  const amount = amountNode("income-amount");
  const age = valueNode("income-age");
  const resultRoot = pageNode("income-result");
  const error = pageNode("income-input-error");

  // Senza lo snapshot la tabella resterebbe «in caricamento» per sempre, i controlli spenti
  // senza spiegazione e le cifre di riserva scritte a mano nell'HTML sembrerebbero dati della
  // fonte. Il messaggio è in linea, dove il lettore sta guardando, non solo nel toast in basso.
  let data: IncomeSnapshot;
  try {
    const response = await fetch("/data/income.json", { cache: "no-cache" });
    if (!response.ok) throw new SnapshotError("/data/income.json", `HTTP ${response.status} da /data/income.json`);
    const payload: unknown = await response.json();
    if (!isIncomeSnapshot(payload)) throw new SnapshotError("/data/income.json", "Snapshot dei redditi fuori forma");
    data = payload;
  } catch (failure) {
    tableRoot.setAttribute("aria-busy", "false");
    tableRoot.innerHTML =
      '<p class="income-load-error">' +
      escapeHtml(
        t`Non siamo riusciti a caricare i dati MEF di questa pagina. Ricarica la pagina per riprovare, oppure scarica i file originali del Dipartimento delle Finanze.`
      ) +
      ' <a href="#fonti-redditi">' +
      escapeHtml(t`Fonte e metodo ↓`) +
      "</a></p>";
    document.querySelector(".income-page")?.classList.add("income-unavailable");
    const lead = document.querySelector("[data-income-lead]");
    if (lead)
      lead.insertAdjacentHTML(
        "beforeend",
        ' <span class="income-lead-fallback">' + escapeHtml(t`Cifre dell’ultimo aggiornamento pubblicato: lo snapshot non è stato caricato.`) + "</span>"
      );
    throw failure;
  }
  // Quale fascia d'età si vede sotto i 768px. "all" è il totale nazionale: chi non sceglie
  // niente vede la colonna che vale per tutti.
  let visibleCohort = "all";
  let detailed = false;
  let submitted = false;
  const broadRanges = [
    [0, 10000],
    [10000, 20000],
    [20000, 35000],
    [35000, 50000],
    [50000, 75000],
    [75000, 100000],
    [100000, 200000],
    [200000, null]
  ] as const;
  const broadBands: readonly BandRow[] = [
    { label: "≤ 0 €", indices: [0, 1, 2] },
    ...broadRanges.map(([lower, upper]) => ({
      label: upper === null ? t`oltre ${money(200000)}` : t`${lower / 1000}–${upper / 1000} mila €`,
      indices: data.bands.flatMap((band, i) =>
        band.lower !== null && band.lower >= lower && band.upper !== 0 && (upper === null || (band.upper !== null && band.upper <= upper)) ? [i] : []
      )
    }))
  ];

  // La frase d'apertura: due fatti dalla distribuzione nazionale, con i numeri dello snapshot.
  function renderLead(): void {
    const lead = document.querySelector("[data-income-lead]");
    if (!lead) return;
    const indices = (test: (band: IncomeBand) => boolean): number[] => data.bands.flatMap((band, i) => (test(band) ? [i] : []));
    // Nella frase d'apertura bastano i numeri interi: se l'intervallo (celle non pubblicate)
    // cade dentro lo stesso intero si mostra un solo numero, altrimenti "tra X% e Y%".
    const rough = ([low, high]: CountBounds): string => {
      const a = Math.floor((low / data.total) * 100);
      const b = Math.ceil((high / data.total) * 100);
      return a === b || Math.round((low / data.total) * 100) === Math.round((high / data.total) * 100)
        ? `${Math.round((low / data.total) * 100)}%`
        : t`tra ${a}% e ${b}%`;
    };
    const under = rough(
      nationalBounds(
        data,
        indices(band => band.upper !== null && band.upper <= 20000)
      )
    );
    const over = rough(
      nationalBounds(
        data,
        indices(band => band.lower !== null && band.lower >= 50000)
      )
    );
    const millions = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(data.total / 1_000_000);
    lead.textContent = `${t`Nel ${data.taxYear} hanno dichiarato un reddito ${millions} milioni di persone. Sotto i 20.000 euro l’anno: ${under} di loro. Sopra i 50.000: ${over}.`} ${t`Qui vedi come si distribuiscono i redditi, fascia d’età per fascia d’età, e dove ti collochi tu.`}`;
    // La stessa risposta anche nel blocco sotto il titolo: la classe di reddito in cui cade il
    // contribuente a metà classifica, che è la domanda vera della pagina ("dove ti collochi").
    // Il finto DOM dei test non costruisce veri HTMLElement: si controllano le proprietà che
    // il codice scrive, con `in`, invece di restringere con instanceof.
    const answer: (Element & { innerHTML: string; hidden?: boolean }) | null = document.querySelector("[data-page-answer]");
    if (!answer) return;
    const medianBand = data.bands[medianBandIndex(data)];
    if (!medianBand) return;
    answer.innerHTML =
      `<p class="page-answer-label">${escapeHtml(t`Dichiarazioni ${data.declarationYear} · anno d’imposta ${data.taxYear} · MEF`)}</p>` +
      `<p class="page-answer-value">${escapeHtml(medianBand.label)} €</p>` +
      `<p class="page-answer-sentence">${escapeHtml(t`è la classe di reddito in cui cade il contribuente a metà classifica: metà dei ${millions} milioni che dichiarano sta sotto, metà sopra.`)}</p>` +
      `<p class="page-answer-note">${escapeHtml(t`Il MEF pubblica quanti contribuenti stanno in ciascuna classe, non il reddito di ognuno: la mediana esatta non si può ricavare, si può dire in quale classe cade.`)}</p>`;
    answer.hidden = false;
  }

  let openRow: number | null = null;
  const compactBand = (row: BandRow): string => {
    const first = must(data.bands[must(row.indices[0], "prima classe della fascia")], "classe di reddito della fascia");
    const last = must(data.bands[must(row.indices.at(-1), "ultima classe della fascia")], "classe di reddito della fascia");
    const fmt = (n: number): string => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n / 1000);
    if (first.lower === null && last.upper === 0) return "≤ 0";
    if (first.lower === null) return "< −1";
    if (last.upper === null) return "> " + fmt(first.lower);
    if (first.lower === 0 && last.upper === 0) return "0";
    return fmt(first.lower) + "–" + fmt(last.upper);
  };

  function renderTable(): void {
    openRow = null;
    const rows: readonly BandRow[] = detailed ? data.bands.map((band, i) => ({ label: bandName(band), indices: [i] })) : broadBands;
    const cohorts: readonly Cohort[] = [{ key: "all", total: data.total }, ...data.groups];
    const cohortName = (group: Cohort): string => (group.key === "all" ? t`Tutte le età` : ageName(group.key));
    const boundsFor = (group: Cohort, row: BandRow): CountBounds =>
      isNationalCohort(group) ? nationalBounds(data, row.indices) : countBounds(group, row.indices);
    // Un conteggio per colonna anche sul telefono: senza, la colonna 0–14 (45 mila persone
    // su 42,8 milioni) sembra grande quanto le altre proprio dove ha la cella più scura.
    const compactCount = (total: number): string =>
      total >= 1_000_000
        ? t`${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(total / 1_000_000)} mln`
        : t`${integer.format(Math.round(total / 1000))} mila`;
    // Il segno di percentuale anche nella vista stretta: "23" da solo non dice di che cosa
    // sia il 23. L'asterisco delle celle non pubblicate dalla fonte resta in coda.
    const withPercent = (value: string): string => (value.endsWith("*") ? value.slice(0, -1) + "%*" : value + "%");
    const toggleAttributes = (i: number): string => `data-income-row="${i}" aria-expanded="false" aria-controls="income-row-detail-${i}"`;
    // Le quote servono due volte (colore e legenda): si calcolano una volta sola.
    const matrix = rows.map(row => cohorts.map(group => boundsFor(group, row)));
    // Il colore misura la quota della colonna, con una rampa lineare fino al valore più alto
    // della tabella. Con il vecchio «quota × 1,8, al massimo 95» ogni quota sopra il 52,8%
    // riceveva lo stesso verde: 79,8% e 62,3% erano dipinti identici.
    // Il colore confronta le fasce dentro la stessa colonna, che e’ la lettura dichiarata
    // sopra la griglia (ogni colonna somma a 100). Con una rampa unica per tutta la tabella
    // la colonna 0–14, che sono 45 mila persone su 42,8 milioni, aveva da sola le due celle
    // piu’ scure e sembrava la piu’ importante.
    const columnPeak = cohorts.map((group, j) => Math.max(...matrix.map(row => must(row[j], "cella della matrice delle quote")[0] / group.total), 0.01));
    const cell = (group: Cohort, bounds: CountBounds, row: BandRow, i: number, j: number): string => {
      const heat = (bounds[0] / group.total / must(columnPeak[j], "massimo della colonna")) * 100;
      const label = cohortName(group);
      const accessible = label + ": " + percentRange(bounds, group.total) + " · " + row.label + ". " + t`Apri i dettagli`;
      return (
        '<td data-cohort="' +
        escapeHtml(group.key) +
        '" data-label="' +
        escapeHtml(label) +
        '" class="' +
        (group.key === "all" ? " income-total-col" : "") +
        `" style="--heat:${heat}%"><button type="button" class="income-cell-button" ` +
        toggleAttributes(i) +
        ' aria-label="' +
        escapeHtml(accessible) +
        '"><span class="income-wide-value" aria-hidden="true">' +
        escapeHtml(percentRange(bounds, group.total)) +
        '</span><span class="income-compact-value" aria-hidden="true">' +
        escapeHtml(withPercent(compactShare(bounds, group.total))) +
        "</span></button></td>"
      );
    };
    const header = (group: Cohort): string => {
      const short = group.key === "all" ? t`Tutti` : group.key === "oltre 64" ? "65+" : group.key.replace(" - ", "–<wbr>");
      return (
        '<th scope="col" data-cohort="' +
        escapeHtml(group.key) +
        '"' +
        (group.key === "all" ? ' class="income-national-head"' : "") +
        '><span class="income-wide-value">' +
        cohortName(group) +
        '</span><span class="income-compact-value" aria-hidden="true">' +
        short +
        '</span><span class="visually-hidden income-mobile-only">' +
        cohortName(group) +
        '</span><small><span class="income-wide-value">' +
        integer.format(group.total) +
        " " +
        t`persone` +
        '</span><span class="income-compact-value">' +
        escapeHtml(compactCount(group.total)) +
        "</span></small></th>"
      );
    };
    // Sotto i 768px la matrice a sei colonne dà 55px per cella: i numeri ci stanno ma il
    // confronto no. I chip scelgono UNA fascia d'età e il CSS mostra solo quella colonna
    // (più il totale): stessa matrice ufficiale, una colonna alla volta, nessun dato nuovo.
    const cohortChips =
      '<div class="income-cohorts" role="group" aria-label="' +
      escapeHtml(t`Scegli la fascia d’età`) +
      '">' +
      cohorts
        .map(
          group =>
            `<button type="button" class="income-cohort${group.key === visibleCohort ? " active" : ""}" data-cohort-chip="${escapeHtml(group.key)}" aria-pressed="${group.key === visibleCohort}">${escapeHtml(group.key === "all" ? t`Tutte` : cohortName(group))}</button>`
        )
        .join("") +
      "</div>";
    tableRoot.innerHTML =
      cohortChips +
      `<table class="income-table" data-visible-cohort="${escapeHtml(visibleCohort)}"><caption class="visually-hidden">` +
      t`Distribuzione dei redditi ${data.taxYear}: ogni colonna somma al 100%. Tocca una fascia per conteggi e percentuali dettagliate.` +
      '</caption><thead><tr><th scope="col" class="income-corner"></th>' +
      cohorts.map(header).join("") +
      "</tr></thead><tbody>" +
      rows
        .map((row, i) => {
          const rowBounds = must(matrix[i], "riga della matrice delle quote");
          const detailBody =
            '<div class="income-row-panel"><div class="income-row-panel-head"><h3>' +
            escapeHtml(row.label) +
            `</h3><button type="button" class="income-row-close" data-income-row="${i}" aria-label="` +
            t`Chiudi i dettagli della fascia` +
            '">×</button></div><p>' +
            t`Quota e numero di contribuenti in questa fascia di reddito, per età.` +
            "</p><dl>" +
            cohorts
              .map((group, j) => {
                const bounds = must(rowBounds[j], "cella della matrice delle quote");
                return (
                  "<div><dt>" +
                  cohortName(group) +
                  "</dt><dd><strong>" +
                  escapeHtml(percentRange(bounds, group.total)) +
                  "</strong><span>" +
                  escapeHtml(numberRange(bounds)) +
                  " " +
                  t`su` +
                  " " +
                  integer.format(group.total) +
                  "</span></dd></div>"
                );
              })
              .join("") +
            '</dl><p class="income-note">' +
            t`Le percentuali dettagliate conservano i decimali; un intervallo segnala celle non pubblicate dalla fonte. Nelle fasce positive il limite inferiore è escluso, quello superiore incluso.` +
            "</p></div>";
          return (
            '<tr class="income-data-row"><th scope="row"><button type="button" class="income-band-button" ' +
            toggleAttributes(i) +
            ' aria-label="' +
            escapeHtml(t`Dettagli: ${row.label}`) +
            '"><span aria-hidden="true">' +
            escapeHtml(compactBand(row)).replace("–", "–<wbr>") +
            "</span></button></th>" +
            cohorts.map((group, j) => cell(group, must(rowBounds[j], "cella della matrice delle quote"), row, i, j)).join("") +
            `</tr><tr class="income-detail-row" id="income-row-detail-${i}" hidden><td colspan="7">` +
            detailBody +
            "</td></tr>"
          );
        })
        .join("") +
      '</tbody><tfoot><tr><th scope="row">' +
      t`Totale` +
      "</th>" +
      cohorts
        .map(
          group => `<td data-cohort="${escapeHtml(group.key)}"><span class="income-wide-value">100%</span><span class="income-compact-value">100%</span></td>`
        )
        .join("") +
      "</tr></tfoot></table>";
    // La legenda dichiara i due estremi della scala di colore: senza, il lettore non può
    // sapere che cosa significa il verde più scuro, e il massimo cambia fra 9 fasce e 34 classi.
    tableRoot.setAttribute("aria-busy", "false");
    detail.setAttribute("aria-pressed", String(detailed));
    // Il nome dell'asse verticale sale in alto solo nella vista lunga a 34 classi.
    // Il contenitore .income-axes è il genitore diretto; il guard serve al finto DOM dei test.
    const axes: MaybeClassed | null = tableRoot.parentElement;
    if (axes?.classList) axes.classList.toggle("is-detailed", detailed);
    detail.textContent = detailed ? t`Torna alle 9 fasce` : t`Mostra tutte le 34 classi MEF`;
  }

  tableRoot.addEventListener("click", event => {
    const target = mustBe(event.target, Element, "bersaglio del click sulla tabella dei redditi");
    // I chip delle fasce d'età: scelgono quale colonna si vede sotto i 768px. Non ridisegnano
    // la tabella, cambiano un attributo: il CSS fa il resto e nessuna riga aperta si richiude.
    const chip = target.closest("[data-cohort-chip]");
    if (chip) {
      const chosen = mustBe(chip, HTMLElement, "[data-cohort-chip]").dataset["cohortChip"];
      if (chosen === undefined) return;
      visibleCohort = chosen;
      const table = tableRoot.querySelector(".income-table");
      if (table) mustBe(table, HTMLElement, ".income-table").dataset["visibleCohort"] = chosen;
      tableRoot.querySelectorAll("[data-cohort-chip]").forEach(node => {
        const item = mustBe(node, HTMLButtonElement, "[data-cohort-chip]");
        const active = item.dataset["cohortChip"] === chosen;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      return;
    }
    const button = target.closest("button[data-income-row]");
    if (!button) return;
    const node = mustBe(button, HTMLElement, "button[data-income-row]");
    const index = Number(node.dataset["incomeRow"]);
    if (!Number.isInteger(index)) return;
    const panel = document.getElementById(`income-row-detail-${index}`);
    if (!panel) return;
    const opening = panel.hidden;
    if (openRow !== null) {
      must(document.getElementById(`income-row-detail-${openRow}`), `#income-row-detail-${openRow}`).hidden = true;
      tableRoot.querySelectorAll(`[data-income-row="${openRow}"]`).forEach(item => {
        item.setAttribute("aria-expanded", "false");
      });
    }
    panel.hidden = !opening;
    tableRoot.querySelectorAll(`[data-income-row="${index}"]`).forEach(item => {
      item.setAttribute("aria-expanded", String(opening));
    });
    openRow = opening ? index : null;
    if (!opening && node.classList.contains("income-row-close"))
      mustBe(tableRoot.querySelector(`.income-band-button[data-income-row="${index}"]`), HTMLElement, ".income-band-button").focus();
  });

  function renderComparison(): void {
    if (!submitted) return;
    const value = amount.valueAsNumber;
    const valid = amount.value.trim() !== "" && Number.isFinite(value);
    amount.setAttribute("aria-invalid", String(!valid));
    error.hidden = valid;
    if (!valid) {
      error.textContent = t`Inserisci un reddito in cifre. Vanno bene anche zero e importi negativi.`;
      resultRoot.replaceChildren();
      return;
    }
    const group = data.groups.find(group => group.key === age.value);
    const comparison = group ? compareIncome(data.bands, group, value) : nationalComparison(data, value);
    const national = nationalComparison(data, value);
    const label = group ? ageName(group.key) : t`Tutte le età`;
    const low = (comparison.below[0] / comparison.total) * 100;
    const high = (comparison.below[1] / comparison.total) * 100;
    const band = must(data.bands[comparison.index], "classe di reddito del confronto");
    // Il numero grande apre la frase, senza articolo: "il 69%" ma "l'81%" non si può decidere a priori.
    const who = group ? t`dei contribuenti di ${label} dichiara meno di te` : t`dei contribuenti italiani dichiara meno di te`;
    resultRoot.innerHTML = `<article class="income-result-card">
      <p class="eyebrow">${escapeHtml(money(value))} · ${escapeHtml(label)}</p>
      <h3><strong>${escapeHtml(percentRange(comparison.below, comparison.total))}</strong><span>${escapeHtml(who)}</span></h3>
      <p>${escapeHtml(t`Nei dati MEF sei nella classe «${band.label}» (euro). Il confronto comprende ${integer.format(comparison.total)} contribuenti.`)}</p>
      <div class="income-rank" aria-hidden="true"><span class="income-rank-half"></span><span class="income-rank-band" style="left:clamp(0%, ${low}%, calc(100% - 8px));width:${high - low}%"></span></div>
      <div class="income-rank-axis" aria-hidden="true"><span>${escapeHtml(t`0% dichiara meno`)}</span><span class="income-rank-mid">${escapeHtml(t`metà`)}</span><span>${escapeHtml(t`100% dichiara meno`)}</span></div>
      <p class="income-rank-source">${escapeHtml(t`Posizione sulla barra: calcolo del portale sui dati MEF, anno d’imposta ${data.taxYear}.`)}</p>
      <p>${escapeHtml(t`La fascia evidenziata è l’intervallo possibile: dentro la tua classe non sappiamo chi sta sopra e chi sotto, e le celle non pubblicate dalla fonte lo allargano.`)}</p>
      <div class="income-result-metrics"><div><strong>${escapeHtml(percentRange(comparison.above, comparison.total))}</strong><span>${escapeHtml(t`dichiara più di te`)}</span></div><div><strong>${escapeHtml(numberRange(comparison.sameBand))}</strong><span>${escapeHtml(t`contribuenti nella tua stessa classe`)}</span></div></div>
      </article>${group ? `<p class="income-national"><strong>${escapeHtml(t`E rispetto a tutta Italia?`)}</strong> <strong>${escapeHtml(percentRange(national.below, national.total))}</strong> ${escapeHtml(t`dei ${integer.format(data.total)} contribuenti di tutte le età dichiara meno di te.`)}</p>` : ""}`;
  }

  renderLead();
  renderTable();
  const controls: readonly ControlNode[] = [detail, amount, age, pageNode("income-submit")];
  for (const control of controls) control.disabled = false;
  detail.addEventListener("click", () => {
    detailed = !detailed;
    renderTable();
  });
  form.noValidate = true;
  // Il risultato vive in aria-live: ricostruirlo a ogni tasto faceva annunciare 3 €, 30 €,
  // 300 €… mentre si scrive 30.000. Si aspetta mezzo secondo dall'ultima battuta.
  let pending: ReturnType<typeof setTimeout> | undefined;
  const comparisonNow = (): void => {
    clearTimeout(pending);
    renderComparison();
  };
  form.addEventListener("submit", event => {
    event.preventDefault();
    submitted = true;
    comparisonNow();
  });
  age.addEventListener("change", comparisonNow);
  amount.addEventListener("change", comparisonNow);
  amount.addEventListener("input", () => {
    clearTimeout(pending);
    pending = setTimeout(renderComparison, 500);
  });
}
