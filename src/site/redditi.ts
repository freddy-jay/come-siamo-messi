// Pagina Redditi: la distribuzione dei redditi dichiarati per fascia d'età e il confronto
// personale. I calcoli (classi, intervalli, celle non pubblicate) stanno in income-model.ts;
// qui c'è solo la presentazione. I testi sono in t`…` come in app.ts, che passa t e la lingua.
import { compareIncome, countBounds, nationalBounds, nationalComparison, compactShare } from "./income-model.ts";
import type { CountBounds } from "./income-model.ts";
import { isIncomeSnapshot } from "./types.ts";
import type { IncomeBand, IncomeGroup, IncomeSnapshot, Translate } from "./types.ts";
import { MissingElementError, must, mustBe, SnapshotError } from "./errors.ts";
// L'escape dell'HTML è quello condiviso di src/site/text.ts: una sola versione per tutto
// il portale, apostrofo compreso (le etichette della fonte ne sono piene).
import { incomeLead, incomeLeadDetail } from "./leads.ts";
import { escapeHtml, numberFormat } from "./text.ts";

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
  // Scrivibile: il confronto porta la tabella sulla fascia d’età scelta dal lettore.
  value: string;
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

// Un <details>, riconosciuto dalla sua proprietà open: nei test il documento è finto e non ha le
// classi del DOM.
function isDetails(node: Element): node is HTMLDetailsElement {
  return "open" in node;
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
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const decimal = numberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const money = (value: number): string => `${integer.format(value)}\u00a0€`;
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
            ? t`da ${money(band.lower)} a 0\u00a0€`
            : t`da ${money(band.lower)} a ${money(band.upper)}`;

  const tableRoot = pageNode("income-distribution");
  const distributionAge = valueNode("income-distribution-age");
  const detail: ControlNode = pageNode("income-detail");
  const form: FormNode = pageNode("income-form");
  // Il campo del reddito non ha inputmode: un reddito dichiarato può essere negativo (le prime tre
  // classi MEF), e le tastiere numerica e decimale di iOS non hanno il meno. Senza inputmode un campo
  // number apre la tastiera di cifre e segni, meno compreso (Apple HIG, Virtual keyboards: «Choose a
  // keyboard that matches the type of content»). Invio confronta: enterkeyhint="go" nell'HTML.
  const amount = amountNode("income-amount");
  const age = valueNode("income-age");
  const resultRoot = pageNode("income-result");
  const error = pageNode("income-input-error");

  // Senza lo snapshot la tabella resterebbe «in caricamento» per sempre, i controlli spenti
  // senza spiegazione e le cifre di riserva scritte a mano nell'HTML sembrerebbero dati della
  // fonte. Il messaggio è in linea, dove il lettore sta guardando, non solo nel toast in basso.
  let data: IncomeSnapshot;
  try {
    // Nessuna opzione di cache: la richiesta deve essere identica a quella del <link rel="preload">
    // nella testata della pagina, o il browser la scarica una seconda volta. Il server manda il JSON
    // con no-cache, quindi il browser lo rivalida comunque a ogni visita.
    // Come fetchJson in app.ts: 15 secondi senza risposta e la richiesta si interrompe, così la
    // tabella dice che i dati non sono arrivati invece di restare «in caricamento» (Apple HIG,
    // Loading, https://developer.apple.com/design/human-interface-guidelines/loading).
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new SnapshotError("/data/income.json", "Nessuna risposta da /data/income.json in 15 secondi"));
    }, 15_000);
    const response = await fetch("/data/income.json", { signal: controller.signal }).finally(() => {
      clearTimeout(timer);
    });
    if (!response.ok) throw new SnapshotError("/data/income.json", `HTTP ${response.status} da /data/income.json`);
    const payload: unknown = await response.json();
    if (!isIncomeSnapshot(payload)) throw new SnapshotError("/data/income.json", "Snapshot dei redditi fuori forma");
    data = payload;
  } catch (failure) {
    tableRoot.setAttribute("aria-busy", "false");
    tableRoot.innerHTML =
      '<p class="income-load-error">' +
      escapeHtml(
        t`Non è stato possibile caricare i dati MEF di questa pagina. Ricarica la pagina per riprovare, oppure scarica i file originali del Dipartimento delle Finanze.`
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
  let detailed = false;
  let submitted = false;
  // La colonna d'età che la tabella mostra sotto i 768px (il CSS nasconde le altre): parte da
  // quella che il menu ha già, se il browser l'ha ricordata tornando sulla pagina, altrimenti
  // da tutte le età. Il confronto personale ha il suo menu e non cambia con questo.
  const cohortKeys = ["all", ...data.groups.map(group => group.key)];
  let distributionCohort = cohortKeys.includes(distributionAge.value) ? distributionAge.value : "all";
  const broadRanges = [
    [0, 10000],
    [10000, 20000],
    [20000, 35000],
    [35000, 50000],
    [50000, 75000],
    [75000, 100000],
    // Oltre 100 mila una fascia sola: sono meno di 2 contribuenti su 100, e la tabella sul telefono
    // sta così in poco più di mezzo schermo (D38). Le 34 classi MEF sono nei dettagli.
    [100000, null]
  ] as const;
  const broadBands: readonly BandRow[] = [
    { label: "≤ 0\u00a0€", indices: [0, 1, 2] },
    ...broadRanges.map(([lower, upper]) => ({
      label: upper === null ? t`oltre ${money(lower)}` : t`${lower / 1000}–${upper / 1000}\u00a0mila\u00a0€`,
      indices: data.bands.flatMap((band, i) =>
        band.lower !== null && band.lower >= lower && band.upper !== 0 && (upper === null || (band.upper !== null && band.upper <= upper)) ? [i] : []
      )
    }))
  ];

  // La frase d'apertura: due fatti dalla distribuzione nazionale, con i numeri dello snapshot.
  function renderLead(): void {
    const lead = document.querySelector("[data-income-lead]");
    if (!lead) return;
    // La risposta in grassetto, come l'apertura di /pensioni; il resto della frase la spiega. Tutte e
    // due le scrive anche scripts/build-leads.ts nell'HTML, dalle stesse funzioni di leads.ts: qui si
    // riscrivono solo se lo snapshot arrivato dice qualcosa di diverso.
    const answer = incomeLead(t, locale, data);
    const detail = incomeLeadDetail(t, data);
    if (lead.textContent !== `${answer} ${detail}`) lead.innerHTML = `<b>${escapeHtml(answer)}</b> ${escapeHtml(detail)}`;
  }

  let openRow: number | null = null;
  // La classe MEF del lettore, dopo il confronto: la sua fascia si vede segnata nella tabella, e sul
  // telefono la tabella mostra la fascia d'età con cui si è confrontato.
  let yours: number | null = null;
  const compactBand = (row: BandRow): string => {
    const first = must(data.bands[must(row.indices[0], "prima classe della fascia")], "classe di reddito della fascia");
    const last = must(data.bands[must(row.indices.at(-1), "ultima classe della fascia")], "classe di reddito della fascia");
    const fmt = (n: number): string => numberFormat(locale, { maximumFractionDigits: 1 }).format(n / 1000);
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
        ? t`${numberFormat(locale, { maximumFractionDigits: 1 }).format(total / 1_000_000)}\u00a0mln`
        : t`${integer.format(Math.round(total / 1000))}\u00a0mila`;
    // Il segno di percentuale anche nella vista stretta: "23" da solo non dice di che cosa
    // sia il 23. L'asterisco delle celle non pubblicate dalla fonte resta in coda.
    const withPercent = (value: string): string => (value.endsWith("*") ? value.slice(0, -1) + "%*" : value + "%");
    const toggleAttributes = (i: number): string => `data-income-row="${i}" aria-expanded="false" aria-controls="income-row-detail-${i}"`;
    // Le quote servono due volte (colore e legenda): si calcolano una volta sola.
    const matrix = rows.map(row => cohorts.map(group => boundsFor(group, row)));
    // Il colore misura la quota della colonna, con una rampa lineare fino al valore più alto
    // della tabella. Con il vecchio «quota × 1,8, al massimo 95» ogni quota sopra il 52,8%
    // riceveva lo stesso colore: 79,8% e 62,3% erano dipinti identici.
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
        '<td data-income-cohort="' +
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
        '<th scope="col" data-income-cohort="' +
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
    tableRoot.innerHTML =
      '<table class="income-table"><caption class="visually-hidden">' +
      t`Distribuzione dei redditi ${data.taxYear}: ogni colonna somma al 100%. Scegli una fascia di reddito per conteggi e percentuali dettagliate.` +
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
            '<tr class="income-data-row' +
            (yours !== null && row.indices.includes(yours) ? " is-yours" : "") +
            '"><th scope="row"><button type="button" class="income-band-button" ' +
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
          group =>
            `<td data-income-cohort="${escapeHtml(group.key)}"><span class="income-wide-value">100%</span><span class="income-compact-value">100%</span></td>`
        )
        .join("") +
      "</tr></tfoot></table>";
    // La legenda dichiara i due estremi della scala di colore: senza, il lettore non può
    // sapere che cosa significa il blu più scuro, e il massimo cambia fra 8 fasce e 34 classi.
    tableRoot.setAttribute("aria-busy", "false");
    tableRoot.setAttribute("data-income-mobile-cohort", distributionCohort);
    detail.setAttribute("aria-pressed", String(detailed));
    // Il nome dell'asse verticale sale in alto solo nella vista lunga a 34 classi.
    // Il contenitore .income-axes è il genitore diretto; il guard serve al finto DOM dei test.
    const axes: MaybeClassed | null = tableRoot.parentElement;
    if (axes?.classList) axes.classList.toggle("is-detailed", detailed);
    detail.textContent = detailed ? t`Torna alle 8 fasce` : t`Mostra tutte le 34 classi MEF`;
  }

  tableRoot.addEventListener("click", event => {
    const button = mustBe(event.target, Element, "bersaglio del click sulla tabella dei redditi").closest("button[data-income-row]");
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
      if (yours !== null) {
        yours = null;
        renderTable();
      }
      return;
    }
    const group = data.groups.find(group => group.key === age.value);
    const comparison = group ? compareIncome(data.bands, group, value) : nationalComparison(data, value);
    const national = nationalComparison(data, value);
    const label = group ? ageName(group.key) : t`Tutte le età`;
    const low = (comparison.below[0] / comparison.total) * 100;
    const high = (comparison.below[1] / comparison.total) * 100;
    const band = must(data.bands[comparison.index], "classe di reddito del confronto");
    // La tabella qui sotto segna la fascia del lettore e, sul telefono, mostra la sua fascia d'età.
    if (yours !== comparison.index || distributionCohort !== age.value) {
      yours = comparison.index;
      if (cohortKeys.includes(age.value)) {
        distributionCohort = age.value;
        distributionAge.value = age.value;
      }
      renderTable();
    }
    // La risposta in decimi (D38): «Fra 7 e 8 su 10», senza decimali e senza il complemento. Gli
    // estremi dell'intervallo si arrotondano al decimo più vicino; l'intervallo esatto, con i
    // decimali, sta nei dettagli.
    const lowTenth = Math.round(low / 10);
    const highTenth = Math.round(high / 10);
    const people = group ? t`contribuenti di ${label}` : t`contribuenti italiani`;
    const [figure, rest] =
      lowTenth === highTenth
        ? lowTenth === 0
          ? [t`Quasi nessuno`, t`dei ${people} dichiara meno di te`]
          : lowTenth === 10
            ? [t`Quasi tutti`, t`i ${people} dichiarano meno di te`]
            : lowTenth === 1
              ? [t`Circa 1 su 10`, t`dei ${people} dichiara meno di te`]
              : [t`Circa ${lowTenth} su 10`, t`dei ${people} dichiarano meno di te`]
        : [t`Fra ${lowTenth} e ${highTenth} su 10`, t`dei ${people} dichiarano meno di te`];
    const who = group ? t`dei contribuenti di ${label} dichiara meno di te` : t`dei contribuenti italiani dichiara meno di te`;
    // I dettagli restano aperti se il lettore li aveva aperti: l'attributo open sta nel markup.
    const resultOpen = /<details class="card-details"[^>]*\sopen/.test(resultRoot.innerHTML);
    resultRoot.innerHTML = `<article class="income-result-card">
      <p class="eyebrow">${escapeHtml(money(value))} · ${escapeHtml(label)}</p>
      <h3><strong>${escapeHtml(figure)}</strong><span>${escapeHtml(rest)}</span></h3>
      <div class="income-rank" aria-hidden="true"><span class="income-rank-half"></span><span class="income-rank-band" style="left:clamp(0%, ${low}%, calc(100% - 8px));width:${high - low}%"></span></div>
      <div class="income-rank-axis" aria-hidden="true"><span>${escapeHtml(t`0% dichiara meno`)}</span><span class="income-rank-mid">${escapeHtml(t`metà`)}</span><span>${escapeHtml(t`100% dichiara meno`)}</span></div>
      <p class="income-rank-source">${escapeHtml(t`Sei nella classe MEF «${band.label}» (euro). La fascia è l’intervallo possibile: calcolo del portale sui dati MEF ${data.taxYear}.`)}</p>
      <details class="card-details"${resultOpen ? " open" : ""}><summary>${escapeHtml(t`Dettagli, metodo e fonte`)}</summary><div class="card-details-body">
        <p><strong>${escapeHtml(percentRange(comparison.below, comparison.total))}</strong> ${escapeHtml(who)}.</p>
        <p>${escapeHtml(t`Nella tua classe MEF ci sono ${numberRange(comparison.sameBand)} contribuenti; il confronto ne comprende ${integer.format(comparison.total)}.`)}</p>
        <p>${escapeHtml(t`La fascia evidenziata è l’intervallo possibile: dentro la tua classe non sappiamo chi sta sopra e chi sotto, e le celle non pubblicate dalla fonte lo allargano.`)}</p>
        ${group ? `<p><strong>${escapeHtml(t`E rispetto a tutta Italia?`)}</strong> <strong>${escapeHtml(percentRange(national.below, national.total))}</strong> ${escapeHtml(t`dei ${integer.format(data.total)} contribuenti di tutte le età dichiara meno di te.`)}</p>` : ""}
      </div></details>
      </article>`;
  }

  // Fonte e metodo stanno nel «Dettagli» della tabella (D38): il collegamento in cima alla pagina lo apre.
  const methodDetails = document.getElementById("fonti-redditi");
  document.querySelector('a[href="#fonti-redditi"]')?.addEventListener("click", () => {
    if (methodDetails && isDetails(methodDetails)) methodDetails.open = true;
  });
  renderLead();
  renderTable();
  const controls: readonly ControlNode[] = [distributionAge, detail, amount, age, pageNode("income-submit")];
  for (const control of controls) control.disabled = false;
  detail.addEventListener("click", () => {
    detailed = !detailed;
    renderTable();
  });
  // Cambiare colonna non ridisegna la tabella: la colonna scelta è un attributo che il CSS legge,
  // e un ridisegno chiudeva il dettaglio della fascia aperta (renderTable azzera openRow).
  distributionAge.addEventListener("change", () => {
    distributionCohort = cohortKeys.includes(distributionAge.value) ? distributionAge.value : "all";
    tableRoot.setAttribute("data-income-mobile-cohort", distributionCohort);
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
