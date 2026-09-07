// Pagina Redditi: la distribuzione dei redditi dichiarati per fascia d'età e il confronto
// personale. I calcoli (classi, intervalli, celle non pubblicate) stanno in income-model.js;
// qui c'è solo la presentazione. I testi sono in t`…` come in app.js, che passa t e la lingua.
import { compareIncome, countBounds, nationalBounds, nationalComparison, compactShare } from "./income-model.ts";

const escape = text => String(text).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

export async function initializeIncome({ t, locale }) {
  const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const money = value => `${integer.format(value)} €`;
  const ageName = key => (key === "oltre 64" ? t`65 anni e oltre` : t`${key.replaceAll(" - ", "–")} anni`);
  const numberRange = ([low, high]) => (low === high ? integer.format(low) : `${integer.format(low)}–${integer.format(high)}`);
  const percentRange = ([low, high], total) => {
    if (low === high) {
      if (low > 0 && (low / total) * 100 < 0.1) return `<${decimal.format(0.1)}%`;
      return `${decimal.format((low / total) * 100)}%`;
    }
    // Gli estremi dell'intervallo si arrotondano verso l'esterno, così resta visibile.
    return `${decimal.format(Math.floor((low / total) * 1000) / 10)}–${decimal.format(Math.ceil((high / total) * 1000) / 10)}%`;
  };
  // La classe MEF resta leggibile con il suo nome ufficiale: «da 29.000 a 35.000».
  const bandName = band =>
    band.lower === null
      ? t`meno di ${money(band.upper)}`
      : band.upper === null
        ? t`oltre ${money(band.lower)}`
        : band.lower === 0 && band.upper === 0
          ? t`zero`
          : band.upper === 0
            ? t`da ${money(band.lower)} a 0 €`
            : t`da ${money(band.lower)} a ${money(band.upper)}`;

  const tableRoot = document.getElementById("income-distribution");
  const detail = document.getElementById("income-detail");
  const form = document.getElementById("income-form");
  const amount = document.getElementById("income-amount");
  const age = document.getElementById("income-age");
  const resultRoot = document.getElementById("income-result");
  const error = document.getElementById("income-input-error");

  // Senza lo snapshot la tabella resterebbe «in caricamento» per sempre, i controlli spenti
  // senza spiegazione e le cifre di riserva scritte a mano nell'HTML sembrerebbero dati della
  // fonte. Il messaggio è in linea, dove il lettore sta guardando, non solo nel toast in basso.
  let data;
  try {
    const response = await fetch("/data/income.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`Redditi: HTTP ${response.status}`);
    data = await response.json();
  } catch (failure) {
    tableRoot.setAttribute("aria-busy", "false");
    tableRoot.innerHTML =
      '<p class="income-load-error">' +
      escape(
        t`Non siamo riusciti a caricare i dati MEF di questa pagina. Ricarica la pagina per riprovare, oppure scarica i file originali del Dipartimento delle Finanze.`
      ) +
      ' <a href="#fonti-redditi">' +
      escape(t`Fonte e metodo ↓`) +
      "</a></p>";
    document.querySelector(".income-page")?.classList.add("income-unavailable");
    const lead = document.querySelector("[data-income-lead]");
    if (lead)
      lead.insertAdjacentHTML(
        "beforeend",
        ' <span class="income-lead-fallback">' + escape(t`Cifre dell’ultimo aggiornamento pubblicato: lo snapshot non è stato caricato.`) + "</span>"
      );
    throw failure;
  }
  let detailed = false;
  let submitted = false;
  const broadBands = [
    { label: "≤ 0 €", indices: [0, 1, 2] },
    ...[
      [0, 10000],
      [10000, 20000],
      [20000, 35000],
      [35000, 50000],
      [50000, 75000],
      [75000, 100000],
      [100000, 200000],
      [200000, null]
    ].map(([lower, upper]) => ({
      label: upper === null ? t`oltre ${money(200000)}` : t`${lower / 1000}–${upper / 1000} mila €`,
      indices: data.bands.flatMap((band, i) =>
        band.lower !== null && band.lower >= lower && band.upper !== 0 && (upper === null || (band.upper !== null && band.upper <= upper)) ? [i] : []
      )
    }))
  ];

  // La frase d'apertura: due fatti dalla distribuzione nazionale, con i numeri dello snapshot.
  function renderLead() {
    const lead = document.querySelector("[data-income-lead]");
    if (!lead) return;
    const indices = test => data.bands.flatMap((band, i) => (test(band) ? [i] : []));
    // Nella frase d'apertura bastano i numeri interi: se l'intervallo (celle non pubblicate)
    // cade dentro lo stesso intero si mostra un solo numero, altrimenti "tra X% e Y%".
    const rough = ([low, high]) => {
      const [a, b] = [Math.floor((low / data.total) * 100), Math.ceil((high / data.total) * 100)];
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
  }

  let openRow = null;
  const compactBand = row => {
    const first = data.bands[row.indices[0]];
    const last = data.bands[row.indices.at(-1)];
    const fmt = n => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n / 1000);
    if (first.lower === null && last.upper === 0) return "≤ 0";
    if (first.lower === null) return "< −1";
    if (last.upper === null) return "> " + fmt(first.lower);
    if (first.lower === 0 && last.upper === 0) return "0";
    return fmt(first.lower) + "–" + fmt(last.upper);
  };

  function renderTable() {
    openRow = null;
    const rows = detailed ? data.bands.map((band, i) => ({ label: bandName(band), indices: [i] })) : broadBands;
    const cohorts = [{ key: "all", total: data.total }, ...data.groups];
    const cohortName = group => (group.key === "all" ? t`Tutte le età` : ageName(group.key));
    const boundsFor = (group, row) => (group.key === "all" ? nationalBounds(data, row.indices) : countBounds(group, row.indices));
    // Un conteggio per colonna anche sul telefono: senza, la colonna 0–14 (45 mila persone
    // su 42,8 milioni) sembra grande quanto le altre proprio dove ha la cella più scura.
    const compactCount = total =>
      total >= 1_000_000
        ? t`${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(total / 1_000_000)} mln`
        : t`${integer.format(Math.round(total / 1000))} mila`;
    // Il segno di percentuale anche nella vista stretta: "23" da solo non dice di che cosa
    // sia il 23. L'asterisco delle celle non pubblicate dalla fonte resta in coda.
    const withPercent = value => (value.endsWith("*") ? value.slice(0, -1) + "%*" : value + "%");
    const toggleAttributes = i => 'data-income-row="' + i + '" aria-expanded="false" aria-controls="income-row-detail-' + i + '"';
    // Le quote servono due volte (colore e legenda): si calcolano una volta sola.
    const matrix = rows.map(row => cohorts.map(group => boundsFor(group, row)));
    // Il colore misura la quota della colonna, con una rampa lineare fino al valore più alto
    // della tabella. Con il vecchio «quota × 1,8, al massimo 95» ogni quota sopra il 52,8%
    // riceveva lo stesso verde: 79,8% e 62,3% erano dipinti identici.
    // Il colore confronta le fasce dentro la stessa colonna, che e’ la lettura dichiarata
    // sopra la griglia (ogni colonna somma a 100). Con una rampa unica per tutta la tabella
    // la colonna 0–14, che sono 45 mila persone su 42,8 milioni, aveva da sola le due celle
    // piu’ scure e sembrava la piu’ importante.
    const columnPeak = cohorts.map((group, j) => Math.max(...matrix.map(row => row[j][0] / group.total), 0.01));
    const cell = (group, bounds, row, i, j) => {
      const heat = (bounds[0] / group.total / columnPeak[j]) * 100;
      const label = cohortName(group);
      const accessible = label + ": " + percentRange(bounds, group.total) + " · " + row.label + ". " + t`Apri i dettagli`;
      return (
        '<td data-label="' +
        escape(label) +
        '" class="' +
        (heat > 72 ? "heat-dark" : "") +
        (group.key === "all" ? " income-total-col" : "") +
        '" style="--heat:' +
        heat +
        '%"><button type="button" class="income-cell-button" ' +
        toggleAttributes(i) +
        ' aria-label="' +
        escape(accessible) +
        '"><span class="income-wide-value" aria-hidden="true">' +
        escape(percentRange(bounds, group.total)) +
        '</span><span class="income-compact-value" aria-hidden="true">' +
        escape(withPercent(compactShare(bounds, group.total))) +
        "</span></button></td>"
      );
    };
    const header = group => {
      const short = group.key === "all" ? t`Tutti` : group.key === "oltre 64" ? "65+" : group.key.replace(" - ", "–<wbr>");
      return (
        '<th scope="col"' +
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
        escape(compactCount(group.total)) +
        "</span></small></th>"
      );
    };
    tableRoot.innerHTML =
      '<table class="income-table"><caption class="visually-hidden">' +
      t`Distribuzione dei redditi ${data.taxYear}: ogni colonna somma al 100%. Tocca una fascia per conteggi e percentuali dettagliate.` +
      '</caption><thead><tr><th scope="col" class="income-corner"></th>' +
      cohorts.map(header).join("") +
      "</tr></thead><tbody>" +
      rows
        .map((row, i) => {
          const detailBody =
            '<div class="income-row-panel"><div class="income-row-panel-head"><h3>' +
            escape(row.label) +
            '</h3><button type="button" class="income-row-close" data-income-row="' +
            i +
            '" aria-label="' +
            t`Chiudi i dettagli della fascia` +
            '">×</button></div><p>' +
            t`Quota e numero di contribuenti in questa fascia di reddito, per età.` +
            "</p><dl>" +
            cohorts
              .map((group, j) => {
                const bounds = matrix[i][j];
                return (
                  "<div><dt>" +
                  cohortName(group) +
                  "</dt><dd><strong>" +
                  escape(percentRange(bounds, group.total)) +
                  "</strong><span>" +
                  escape(numberRange(bounds)) +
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
            escape(t`Dettagli: ${row.label}`) +
            '"><span aria-hidden="true">' +
            escape(compactBand(row)).replace("–", "–<wbr>") +
            "</span></button></th>" +
            cohorts.map((group, j) => cell(group, matrix[i][j], row, i, j)).join("") +
            '</tr><tr class="income-detail-row" id="income-row-detail-' +
            i +
            '" hidden><td colspan="7">' +
            detailBody +
            "</td></tr>"
          );
        })
        .join("") +
      '</tbody><tfoot><tr><th scope="row">' +
      t`Totale` +
      "</th>" +
      cohorts.map(() => '<td><span class="income-wide-value">100%</span><span class="income-compact-value">100%</span></td>').join("") +
      "</tr></tfoot></table>";
    // La legenda dichiara i due estremi della scala di colore: senza, il lettore non può
    // sapere che cosa significa il verde più scuro, e il massimo cambia fra 9 fasce e 34 classi.
    tableRoot.setAttribute("aria-busy", "false");
    detail.setAttribute("aria-pressed", String(detailed));
    // Il nome dell'asse verticale sale in alto solo nella vista lunga a 34 classi.
    // Il contenitore .income-axes e' il genitore diretto; il guard serve al finto DOM dei test.
    if (tableRoot.parentElement?.classList) tableRoot.parentElement.classList.toggle("is-detailed", detailed);
    detail.textContent = detailed ? t`Torna alle 9 fasce` : t`Mostra tutte le 34 classi MEF`;
  }

  tableRoot.addEventListener("click", event => {
    const button = event.target.closest("button[data-income-row]");
    if (!button) return;
    const index = Number(button.dataset.incomeRow);
    if (!Number.isInteger(index)) return;
    const panel = document.getElementById("income-row-detail-" + index);
    if (!panel) return;
    const opening = panel.hidden;
    if (openRow !== null) {
      document.getElementById("income-row-detail-" + openRow).hidden = true;
      tableRoot.querySelectorAll('[data-income-row="' + openRow + '"]').forEach(item => item.setAttribute("aria-expanded", "false"));
    }
    panel.hidden = !opening;
    tableRoot.querySelectorAll('[data-income-row="' + index + '"]').forEach(item => item.setAttribute("aria-expanded", String(opening)));
    openRow = opening ? index : null;
    if (!opening && button.classList.contains("income-row-close")) tableRoot.querySelector('.income-band-button[data-income-row="' + index + '"]').focus();
  });

  function renderComparison() {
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
    const band = data.bands[comparison.index];
    // Il numero grande apre la frase, senza articolo: "il 69%" ma "l'81%" non si può decidere a priori.
    const who = group ? t`dei contribuenti di ${label} dichiara meno di te` : t`dei contribuenti italiani dichiara meno di te`;
    resultRoot.innerHTML = `<article class="income-result-card">
      <p class="eyebrow">${escape(money(value))} · ${escape(label)}</p>
      <h3><strong>${escape(percentRange(comparison.below, comparison.total))}</strong><span>${escape(who)}</span></h3>
      <p>${escape(t`Nei dati MEF sei nella classe «${band.label}» (euro). Il confronto comprende ${integer.format(comparison.total)} contribuenti.`)}</p>
      <div class="income-rank" aria-hidden="true"><span class="income-rank-half"></span><span class="income-rank-band" style="left:clamp(0%, ${low}%, calc(100% - 8px));width:${high - low}%"></span></div>
      <div class="income-rank-axis" aria-hidden="true"><span>${escape(t`0% dichiara meno`)}</span><span class="income-rank-mid">${escape(t`metà`)}</span><span>${escape(t`100% dichiara meno`)}</span></div>
      <p class="income-rank-source">${escape(t`Posizione sulla barra: calcolo del portale sui dati MEF, anno d’imposta ${data.taxYear}.`)}</p>
      <p>${escape(t`La fascia evidenziata è l’intervallo possibile: dentro la tua classe non sappiamo chi sta sopra e chi sotto, e le celle non pubblicate dalla fonte lo allargano.`)}</p>
      <div class="income-result-metrics"><div><strong>${escape(percentRange(comparison.above, comparison.total))}</strong><span>${escape(t`dichiara più di te`)}</span></div><div><strong>${escape(numberRange(comparison.sameBand))}</strong><span>${escape(t`contribuenti nella tua stessa classe`)}</span></div></div>
      </article>${group ? `<p class="income-national"><strong>${escape(t`E rispetto a tutta Italia?`)}</strong> <strong>${escape(percentRange(national.below, national.total))}</strong> ${escape(t`dei ${integer.format(data.total)} contribuenti di tutte le età dichiara meno di te.`)}</p>` : ""}`;
  }

  renderLead();
  renderTable();
  for (const control of [detail, amount, age, document.getElementById("income-submit")]) control.disabled = false;
  detail.addEventListener("click", () => {
    detailed = !detailed;
    renderTable();
  });
  form.noValidate = true;
  // Il risultato vive in aria-live: ricostruirlo a ogni tasto faceva annunciare 3 €, 30 €,
  // 300 €… mentre si scrive 30.000. Si aspetta mezzo secondo dall'ultima battuta.
  let pending = null;
  const comparisonNow = () => {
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
