// Il modello puro sta in europe-model.js, i colori in theme.js (letti dal :root di styles.css);
// la versione (?v=) è quella con cui è stato caricato questo file.
import {
  COUNTRIES,
  AGGREGATES,
  FUNCTIONS,
  observation,
  availableYears,
  historyYears,
  ranking,
  featuredCountries,
  assignCountryColors
} from "./europe-model.ts";
import { THEME } from "./theme.ts";

const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

export function mountEuropeComparison(root, snapshot, { t, locale }) {
  const full = root.dataset.europe !== "debt";
  const state = { metric: "debt", unit: "gdp", aggregate: "EU27_2020", year: null, expanded: false, historyGeos: null, historyHidden: [] };
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const metricNames = {
    pensions: t`Pensioni`,
    debt: t`Debito pubblico`,
    TOTAL: t`Spesa pubblica totale`,
    GF01: t`Servizi pubblici generali`,
    GF02: t`Difesa`,
    GF03: t`Ordine pubblico e sicurezza`,
    GF04: t`Affari economici`,
    GF05: t`Protezione dell’ambiente`,
    GF06: t`Abitazioni e servizi collettivi`,
    GF07: t`Sanità`,
    GF08: t`Cultura, ricreazione e religione`,
    GF09: t`Istruzione`,
    GF10: t`Protezione sociale`
  };
  // I colori stanno in theme.js e la regola di assegnazione in europe-model.js, condivisi con le
  // pagine "Come va
  // l'Italia?": lo stesso paese ha la stessa tinta ovunque, l'Italia e' l'unica azzurra e finite
  // le tinte le caselle in eccesso si disattivano.
  let historyColors = new Map();
  const historyPalette = THEME.countryPalette;
  const historyColor = geo =>
    geo === "IT" ? THEME.italyBlue : AGGREGATES.includes(geo) ? THEME.aggregateGrey : (historyColors.get(geo) ?? THEME.aggregateGrey);
  const units = { gdp: t`% del PIL`, spending: t`% della spesa pubblica totale`, perCapita: t`Euro per abitante` };
  const label = geo => {
    if (!AGGREGATES.includes(geo)) return names.of(geo === "EL" ? "GR" : geo);
    const parts = snapshot.geographies[geo].match(/(\d+) countries.*?(\d{4})/);
    if (!parts) return snapshot.geographies[geo];
    return geo === "EU27_2020" ? t`UE (${parts[1]} paesi)` : t`Area euro (${parts[1]} paesi, dal ${parts[2]})`;
  };
  const flags = code =>
    [...new Set(code.replaceAll(" ", ""))]
      .map(
        flag =>
          ({
            p: t`provvisorio`,
            b: t`interruzione di serie`,
            e: t`stimato`,
            c: t`riservato`,
            m: t`mancante`,
            d: t`definizione diversa`,
            u: t`bassa affidabilità`
          })[flag] ?? `${t`Segnalazione Eurostat`}: ${flag}`
      )
      .join(", ");
  const format = (value, unit = state.unit) =>
    Number.isFinite(value)
      ? new Intl.NumberFormat(locale, { minimumFractionDigits: unit === "perCapita" ? 0 : 1, maximumFractionDigits: unit === "perCapita" ? 0 : 1 }).format(
          value
        ) + (unit === "perCapita" ? " €" : "%")
      : t`Non disponibile`;
  // Sugli assi bastano i numeri interi: i decimali restano nelle etichette e nelle tabelle.
  const formatAxis = value => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value) + (state.unit === "perCapita" ? " €" : "%");
  const gap = (a, b, unit = state.unit) => {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return t`Non disponibile`;
    const decimals = unit === "perCapita" ? 0 : 1;
    const delta = Number((a - b).toFixed(decimals));
    return (
      new Intl.NumberFormat(locale, { maximumFractionDigits: decimals, minimumFractionDigits: decimals, signDisplay: "exceptZero" }).format(delta) +
      (unit === "perCapita" ? t` €/abitante` : t` punti percentuali`)
    );
  };
  // Le sigle della fonte, una sola volta e in ordine: "pb" diventa "[b][p]" -> in tabella si legge
  // "[bp]" e la legenda sotto la tabella traduce ogni lettera.
  const flagCodes = code => [...new Set(code.replaceAll(" ", ""))].sort();
  // Nelle tabelle la segnalazione sta nella sigla breve fra parentesi quadre, come sulle barre: la
  // parola per esteso dentro la cella spostava il numero e rompeva l'incolonnamento della colonna.
  // Nel riquadro della risposta resta per esteso, perche' li' non c'e' nessuna colonna da tenere
  // dritta. Stessa cosa per i buchi: "n.d." in tabella, "Non disponibile" nel riquadro.
  const showCell = (cell, unit = state.unit, short = false) => {
    const text = escape(short && !Number.isFinite(cell.value) ? t`n.d.` : format(cell.value, unit));
    if (!cell.flag) return text;
    const long = escape(flags(cell.flag));
    return `${text} <abbr class="europe-flag" title="${long}" aria-label="${long}">${short ? `[${escape(flagCodes(cell.flag).join(""))}]` : long}</abbr>`;
  };
  // La legenda delle sole segnalazioni presenti in quello che si sta guardando.
  const flagLegend = cells =>
    [...new Set(cells.filter(cell => cell?.flag).flatMap(cell => flagCodes(cell.flag)))]
      .sort()
      .map(code => `[${code}]: ${flags(code)}`)
      .join(" · ");
  const sourceCodes = () => (state.metric === "debt" ? ["gov_10dd_edpt1"] : state.metric === "pensions" ? ["spr_exp_pens"] : ["gov_10a_exp"]);
  const codeLink = code =>
    `<a href="https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=${locale.startsWith("it") ? "it" : "en"}" target="_blank" rel="noreferrer">${code} <span aria-hidden="true">↗</span></a>`;
  // Il piè di scheda: la fonte sta sotto ogni grafico, non solo nel riquadro della risposta e nel
  // pannello del metodo, che è chiuso. Chi legge o condivide una sola scheda vede da dove viene.
  const panelSource = () =>
    `${escape(t`Fonte: Eurostat`)} · ${sourceCodes().map(codeLink).join(" · ")}${state.unit === "perCapita" ? ` · ${escape(t`importo per abitante: calcolo del portale`)}` : ""}`;
  const option = (value, name) => `<option value="${escape(value)}">${escape(name)}</option>`;
  const shareHelpId = `${root.id || "europe"}-share-help`;
  root.innerHTML = `
    <div class="europe-controls">
      ${
        full
          ? `<label>${escape(t`Che cosa confrontiamo`)}<select data-control="metric">${["debt", "pensions", ...FUNCTIONS]
              .sort((a, b) => metricNames[a].localeCompare(metricNames[b], locale))
              .map(metric => option(metric, metricNames[metric]))
              .join("")}</select></label>`
          : ""
      }
      <label>${escape(t`Misura`)}<select data-control="unit" aria-describedby="${escape(shareHelpId)}">${Object.entries(units)
        .map(([id, name]) => option(id, name))
        .join("")}</select></label>
      <p class="europe-chart-hint" id="${escape(shareHelpId)}" data-share-help hidden></p>
    </div>

    <p class="europe-announcement" role="status" data-announcement></p>
    <div data-output>
      <div class="europe-answer" data-answer></div>
      <div class="europe-visuals"><section class="europe-panel europe-ranking">
        <div class="europe-chart-heading"><h3 data-heading></h3><label class="europe-year-label"><span>${escape(t`Anno`)}</span><select data-control="year"></select></label></div>
        <p class="europe-chart-hint" data-ranking-subject></p>
        <p class="europe-chart-hint" data-ranking-note></p>
        <p class="europe-chart-hint europe-benchmark" data-benchmark></p>
        <div class="europe-bars" data-bars role="img"></div>
        <button type="button" class="europe-expand" data-expand aria-expanded="false">${escape(t`Vedi classifica completa`)}</button>
        <p data-coverage></p>
        <p class="europe-chart-hint" data-flags></p>
        <p class="europe-chart-hint" data-missing></p>
        <details class="europe-history-details"><summary>${escape(t`Tutti i valori in tabella`)}</summary><div data-ranking></div><p class="europe-chart-hint" data-ranking-table-note></p></details>
        <p class="europe-panel-foot" data-ranking-source></p>
      </section>
      <details class="europe-panel europe-history-panel" data-history-disclosure open><summary>${escape(t`Come è cambiato nel tempo`)}</summary>
        <p data-history-subject></p>
        <p class="europe-chart-hint" data-history-selection></p>
        <details class="europe-country-picker"><summary>${escape(t`Aggiungi o rimuovi paesi`)}</summary><fieldset data-history-countries><legend>${escape(t`Paesi e aggregati nella serie storica`)}</legend></fieldset></details>
        <div class="europe-history-legend" data-history-legend></div>
        <p data-history-empty></p>
        <div class="europe-history" data-history role="img"></div>
        <p class="europe-chart-hint" data-history-flags></p>
        <details class="europe-history-details"><summary>${escape(t`Leggi tutti i valori storici`)}</summary><div class="europe-table-scroll" data-history-table></div><p class="europe-chart-hint" data-history-table-note></p></details>
        <p class="europe-panel-foot" data-history-source></p>
      </details></div>
    </div>
    <details class="europe-method"><summary>${escape(t`Fonti e metodo di calcolo`)}</summary><div data-method></div></details>`;

  const el = selector => root.querySelector(selector);
  const charts = [];
  const initChart = selector => {
    const node = el(selector);
    if (!window.echarts) {
      node.hidden = true;
      return null;
    }
    const chart = window.echarts.init(node, null, { renderer: "svg" });
    charts.push(chart);
    return chart;
  };
  const bars = initChart("[data-bars]");
  let history = null,
    historyOption = null,
    announceNext = false;
  const geographies = () => ["IT", state.aggregate];

  function render() {
    const geos = geographies();
    // Un solo annuncio per chi usa un lettore di schermo. Prima la tessera della risposta era una
    // regione live riscritta per intero (sei righe a ogni tocco) e questo paragrafo ne aggiungeva
    // un secondo: adesso parla solo questo, e solo quando il lettore ha cambiato un controllo.
    const speak = announceNext;
    announceNext = false;
    if (full) el('[data-control="metric"]').value = state.metric;
    const oldYear = state.year;
    const oldUnit = state.unit;
    const shareOption = el('[data-control="unit"] option[value="spending"]');
    shareOption.disabled = ["debt", "TOTAL", "pensions"].includes(state.metric);
    // La nota sta accanto al menu "Misura", non due blocchi più in basso: spiega perché una voce
    // del menu è grigia, e sotto il numero grande sembrava invece un limite del numero stesso.
    const shareHelp = {
      debt: t`Per il debito la % della spesa non si applica: si accumula negli anni, non è una spesa annuale.`,
      pensions: t`Per le pensioni la % della spesa non si applica: queste pensioni includono regimi pubblici e privati.`,
      TOTAL: t`Per la spesa totale la % della spesa non si applica: sarebbe sempre 100% per ogni paese.`
    }[state.metric];
    el("[data-share-help]").textContent = shareHelp ?? "";
    el("[data-share-help]").hidden = !shareHelp;
    if (shareOption.disabled && state.unit === "spending") state.unit = "gdp";
    el('[data-control="unit"]').value = state.unit;
    const years = availableYears(snapshot, state.metric, state.unit, geos);
    if (!years.includes(state.year)) state.year = years.at(-1) ?? null;
    el('[data-control="year"]').innerHTML = [...years]
      .reverse()
      .map(year => option(year, year))
      .join("");
    el('[data-control="year"]').value = state.year ?? "";
    el('[data-control="year"]').disabled = !years.length;
    const notices = [
      !years.length
        ? t`Nessun anno comune disponibile per questo confronto. Prova un’altra misura.`
        : oldYear !== null && oldYear !== state.year
          ? t`Anno aggiornato da ${oldYear} a ${state.year}: è l’ultimo anno comune disponibile per questa selezione.`
          : ""
    ];
    if (oldUnit !== state.unit) notices.push(t`Misura aggiornata a % del PIL: la quota sulla spesa totale non si applica a questo indicatore.`);
    el("[data-announcement]").textContent = notices.filter(Boolean).join(" ");
    el("[data-output]").hidden = !years.length;
    const unitHelp =
      state.unit === "gdp"
        ? t`Quanto pesa sull’economia del Paese. Fonte: Eurostat.`
        : state.unit === "spending"
          ? t`Su 100 euro di spesa pubblica, quanti vanno a questa voce. Fonte: Eurostat.`
          : t`Euro nominali per abitante, senza correzione per il costo della vita. Fonte: Eurostat; calcolo del portale.`;

    renderMethod();
    if (!years.length) return;
    const data = geos
      .map(geo => ({ geo, ...observation(snapshot, state.metric, state.unit, geo, state.year) }))
      .sort((a, b) => b.value - a.value || label(a.geo).localeCompare(label(b.geo), locale));
    const ranks = ranking(snapshot, state.metric, state.unit, state.year),
      italyRank = ranks.rows.find(row => row.geo === "IT");
    const featured = featuredCountries(ranks.rows);
    const visibleRows = state.expanded ? ranks.rows : featured;
    state.historyGeos ??= featured.map(row => row.geo);
    const historyGeos = state.historyGeos;
    historyColors = assignCountryColors(historyGeos, historyColors, THEME.countryPalette, THEME.countryColors);
    // Le linee spente restano nella legenda: spegnerle e’ reversibile con lo stesso tocco.
    const visibleGeos = historyGeos.filter(geo => !state.historyHidden.includes(geo));
    // Italia e aggregati hanno un colore proprio e non consumano la tavolozza: il limite vale solo
    // per gli altri paesi.
    const pickedCountries = historyGeos.filter(geo => geo !== "IT" && !AGGREGATES.includes(geo)).length;
    el("[data-expand]").textContent = state.expanded ? t`Mostra solo 5 paesi` : t`Vedi classifica completa`;
    el("[data-expand]").setAttribute("aria-expanded", String(state.expanded));
    el("[data-expand]").hidden = ranks.rows.length <= 5;
    // Gli aggregati aprono l'elenco: la classifica ha la linea di riferimento UE-27, la serie
    // storica non poteva averla in nessun modo e il tratteggio "aggregato" non compariva mai.
    const pickable = [...AGGREGATES, ...[...COUNTRIES].sort((a, b) => label(a).localeCompare(label(b), locale))];
    el("[data-history-countries]").innerHTML =
      `<legend>${escape(t`Paesi e aggregati nella serie storica`)}</legend>${pickable.map(geo => `<label><input type="checkbox" data-history-geo="${geo}" ${historyGeos.includes(geo) ? "checked" : ""}${!historyGeos.includes(geo) && geo !== "IT" && !AGGREGATES.includes(geo) && pickedCountries >= historyPalette.length ? " disabled" : ""}>${escape(label(geo))}</label>`).join("")}${pickedCountries >= historyPalette.length ? `<p class="europe-chart-hint">${escape(t`Puoi confrontare fino a ${historyPalette.length} paesi oltre all’Italia: per aggiungerne un altro togline uno.`)}</p>` : ""}`;
    el("[data-flags]").textContent = flagLegend(visibleRows);
    const italy = data.find(row => row.geo === "IT"),
      aggregate = data.find(row => row.geo === state.aggregate);
    el("[data-heading]").textContent = t`Classifica`;
    // Sotto il titolo la scheda dice che cosa mette in fila e in quale unità: scorrendo fino alle
    // barre il riquadro della risposta e i due menu sono già fuori schermo.
    el("[data-ranking-subject]").textContent =
      `${metricNames[state.metric]} · ${units[state.unit]} · ${state.year}` + (state.unit === "perCapita" ? ` · ${t`calcolo del portale`}` : "");
    // La nota confronta i paesi mostrati con i primi cinque veri, non la posizione dell'ultima
    // riga: con i pari merito la posizione può restare sotto il cinque anche saltando un paese.
    const italyIndex = ranks.rows.findIndex(row => row.geo === "IT");
    const jumped = !state.expanded && featured.some((row, i) => row.geo !== ranks.rows[i]?.geo);
    el("[data-ranking-note]").textContent = !jumped
      ? t`Dal valore più alto al più basso, non dal migliore al peggiore.`
      : italyIndex - 4 === 1
        ? t`I primi 4 paesi e l’Italia, con la sua posizione reale: 1 paese non è mostrato.`
        : t`I primi 4 paesi e l’Italia, con la sua posizione reale: ${italyIndex - 4} paesi non sono mostrati.`;
    el("[data-answer]").innerHTML =
      `<div class="europe-result-main"><span>${escape(t`Italia`)} · ${escape(metricNames[state.metric])} · ${state.year}</span><strong>${showCell(italy)}</strong><span>${escape(units[state.unit])}</span></div>
      <div class="europe-result-context"><strong>${escape(italyRank ? t`${italyRank.rank}ª su ${ranks.rows.length}` : t`Non disponibile`)}</strong><span>${escape(t`tra gli Stati UE con dati, dal valore più alto al più basso`)}${italyRank?.tied ? ` · ${escape(t`a pari merito`)}` : ""}</span>
      <!-- Lo scarto è una sottrazione fatta dal portale: niente grassetto, che lo faceva sembrare
           il dato più solido dei tre, e la dicitura accanto al numero, non solo nel metodo. -->
      <p>${escape(t`UE-27 nel complesso: ${format(aggregate.value)} (Eurostat). Differenza Italia-UE27: ${gap(italy.value, aggregate.value)}, calcolo del portale.`)}</p></div>
      <p class="europe-result-note">${escape(unitHelp)}${state.metric === "pensions" ? ` ${escape(t`Pensioni: regimi collettivi pubblici e privati (ESSPROS).`)}` : ""}</p>`;
    const rankSaid = italyRank ? t`${italyRank.rank}ª su ${ranks.rows.length}` : t`posizione non disponibile`;
    // Il valore porta già il simbolo (% o €): qui serve solo la coda che dice di che cosa è quota,
    // altrimenti l'annuncio dice "4,0% % del PIL".
    const unitSaid = { gdp: t`del PIL`, spending: t`della spesa pubblica totale`, perCapita: t`per abitante` }[state.unit];
    // Il valore va detto a chi non vede, non riscritto sopra la tessera che lo dice già: la frase
    // sta nella regione live come testo nascosto, gli avvisi su anno e misura restano visibili.
    if (speak)
      el("[data-announcement]").innerHTML =
        `<span class="visually-hidden">${escape(t`${metricNames[state.metric]}, Italia ${state.year}: ${format(italy.value)} ${unitSaid}, ${rankSaid}.`)}</span>${escape(el("[data-announcement]").textContent)}`;
    renderLead(italy, italyRank, ranks, aggregate);
    el("[data-benchmark]").textContent = t`Riferimento UE-27: ${format(aggregate.value)}, Italia inclusa.`;
    el("[data-missing]").textContent = ranks.missing.length ? t`Dati non disponibili` + ": " + ranks.missing.map(label).join(", ") : "";
    el("[data-coverage]").textContent =
      ranks.rows.length < 27 ? t`${ranks.rows.length} paesi su 27 con dati nel ${state.year}. Aggregati esclusi dalla classifica.` : "";
    // La didascalia porta anche il riferimento UE-27: dentro la tabella lunga la frase sotto le
    // barre è già fuori schermo, e il confronto con la UE è la domanda della pagina. L'unità sta
    // nell'intestazione della terza colonna, che resta agganciata in alto mentre si scorre.
    // .is-peer non c'è più: ranking() costruisce le righe solo dai 27 Stati, quindi l'aggregato
    // non era mai una riga e la classe non si accendeva mai.
    el("[data-ranking]").innerHTML =
      `<table class="europe-table europe-ranking-table"><caption>${escape(t`${metricNames[state.metric]} · ${state.year} · UE-27 nel complesso: ${format(aggregate.value)}`)}</caption><thead><tr><th scope="col">#</th><th scope="col">${escape(t`Paese`)}</th><th scope="col">${escape(units[state.unit])}</th></tr></thead><tbody>${ranks.rows.map(row => `<tr class="${row.geo === "IT" ? "is-italy" : ""}"><td>${row.rank}${row.tied ? ` <abbr class="europe-flag" title="${escape(t`a pari merito`)}" aria-label="${escape(t`a pari merito`)}">=</abbr>` : ""}</td><th scope="row">${escape(label(row.geo))}</th><td>${showCell(row, state.unit, true)}</td></tr>`).join("")}</tbody></table>`;
    // Sotto la tabella: che cosa è calcolo del portale, che cosa vuol dire "=" e le sigle della
    // fonte presenti in queste righe.
    el("[data-ranking-table-note]").textContent = [
      state.unit === "perCapita" ? t`Valori per abitante: calcolo del portale su dati Eurostat.` : "",
      t`Posizione calcolata dal portale sui valori mostrati.`,
      ranks.rows.some(row => row.tied) ? t`= due o più paesi con lo stesso valore arrotondato.` : "",
      flagLegend(ranks.rows)
    ]
      .filter(Boolean)
      .join(" ");
    el("[data-ranking-source]").innerHTML = panelSource();
    el("[data-history-legend]").innerHTML = historyGeos
      .map(geo => {
        const on = !state.historyHidden.includes(geo);
        return `<button type="button" data-toggle-geo="${geo}" aria-pressed="${on}" aria-label="${escape(on ? t`Nascondi ${label(geo)} dal grafico` : t`Mostra ${label(geo)} nel grafico`)}" style="--chip:${historyColor(geo)}"><i aria-hidden="true"></i>${escape(label(geo))}</button>`;
      })
      .join("");
    el("[data-history-empty]").textContent = !historyGeos.length
      ? t`Aggiungi un paese per vedere la serie storica.`
      : visibleGeos.length
        ? ""
        : t`Tutte le linee sono spente: tocca una pastiglia per riaccenderla.`;
    el("[data-history]").hidden = !visibleGeos.length;
    const historyYearsList = historyYears(snapshot, state.metric, state.unit, historyGeos);
    // Anche questo grafico dice che cosa disegna e in quale misura: sul telefono i due menu sono
    // circa mille pixel più in alto e sull'asse c'è solo il simbolo "%", uguale per la % del PIL e
    // per la % della spesa.
    el("[data-history-subject]").textContent = historyYearsList.length
      ? `${metricNames[state.metric]} · ${units[state.unit]} · ${historyYearsList[0]}-${historyYearsList.at(-1)}` +
        (state.unit === "perCapita" ? ` · ${t`calcolo del portale`}` : "")
      : "";
    // La frase smetteva di essere vera al primo tocco sulle caselle: adesso dice quale delle due
    // selezioni si sta guardando.
    const defaultSelection = historyGeos.length === featured.length && featured.every(row => historyGeos.includes(row.geo));
    el("[data-history-selection]").textContent = defaultSelection
      ? t`Gli stessi paesi della classifica, seguiti nel tempo.`
      : historyGeos.length === 1
        ? t`Selezione tua: 1 linea nel grafico.`
        : t`Selezione tua: ${historyGeos.length} linee nel grafico.`;
    const historyCells = [];
    // Nelle intestazioni della tabella storica torna il pallino della linea e la colonna Italia è
    // evidenziata come nella classifica: il colore è l'unico modo per ritrovare la serie appena
    // vista nel grafico.
    el("[data-history-table]").innerHTML =
      `<table class="europe-table europe-history-table"><caption>${escape(metricNames[state.metric])} · ${escape(units[state.unit])}</caption><thead><tr><th scope="col">${escape(t`Anno`)}</th>${historyGeos.map(geo => `<th scope="col" class="${geo === "IT" ? "is-italy" : ""}"><i aria-hidden="true" style="--chip:${historyColor(geo)}"></i>${escape(label(geo))}</th>`).join("")}</tr></thead><tbody>${[
        ...historyYearsList
      ]
        .reverse()
        .map(
          year =>
            `<tr><th scope="row">${year}</th>${historyGeos
              .map(geo => {
                const cell = observation(snapshot, state.metric, state.unit, geo, year);
                historyCells.push(cell);
                return `<td class="${geo === "IT" ? "is-italy" : ""}">${showCell(cell, state.unit, true)}</td>`;
              })
              .join("")}</tr>`
        )
        .join("")}</tbody></table>`;
    // La nota sta fuori dal riquadro che scorre di lato, quindi si legge per intero: la didascalia
    // dentro la tabella è larga quanto la tabella e con molti paesi scorre via a destra.
    el("[data-history-table-note]").textContent = [
      t`Gli anni scendono dal più recente al più lontano; nel grafico qui sopra vanno da sinistra a destra.`,
      state.unit === "perCapita" ? t`Valori per abitante: calcolo del portale su dati Eurostat.` : "",
      t`n.d.: valore non pubblicato per quell’anno.`,
      flagLegend(historyCells)
    ]
      .filter(Boolean)
      .join(" ");
    el("[data-history-source]").innerHTML = panelSource();
    // Il pallino davanti a ogni riga e' quello della serie: nel tooltip il colore della linea si
    // ritrova accanto al nome del paese, azzurro per l'Italia.
    // Le righe scendono dal valore più alto al più basso, come le linee sul bordo destro: così la
    // riga in cima al riquadro è la linea in cima al grafico.
    const tooltip = {
      trigger: "axis",
      confine: true,
      formatter: params =>
        [...params]
          .sort((a, b) => (b.data?.value ?? -Infinity) - (a.data?.value ?? -Infinity))
          .map(p => {
            const cell = p.data;
            return `${p.marker ?? ""}${escape(p.seriesName)}: ${escape(format(cell.value))}${cell.flag ? ` [${escape(flags(cell.flag))}]` : ""}`;
          })
          .join("<br>")
    };
    el("[data-bars]").style.height = `${visibleRows.length * 42 + 55}px`;
    bars?.resize();
    // Lo spazio delle etichette è dichiarato (8 di margine + i 106 dei due blocchi qui sotto)
    // invece che misurato da containLabel: alla prima resa containLabel ne riservava meno e la
    // colonna delle posizioni finiva fuori dal riquadro, per ricomparire solo al primo tocco.
    bars?.setOption(
      {
        animation: false,
        grid: { left: 124, right: 78, top: 28, bottom: 8 },
        tooltip: { ...tooltip, trigger: "item", formatter: p => `${escape(label(visibleRows[p.dataIndex].geo))}: ${showCell(visibleRows[p.dataIndex])}` },
        xAxis: { type: "value", min: Math.min(0, ...visibleRows.map(row => row.value)), axisLabel: { show: false }, splitLine: { show: false } },
        // Posizione e nome sono due blocchi a larghezza fissa: con un'unica stringa allineata a
        // destra i numeri di posizione partivano a x diverse e su 27 righe la colonna dei posti
        // diventava un bordo frastagliato.
        yAxis: {
          type: "category",
          inverse: true,
          data: visibleRows.map(row => {
            const tag = row.geo === "IT" ? "b" : "n";
            return { value: `{r${tag}|${row.rank}${row.tied ? "=" : ""}}{${tag}|${label(row.geo)}}` };
            // 32px bastano al numero più lungo con il segno di pari merito ("27="), 84 al nome più lungo
            // ("Lussemburgo"): insieme fanno i 116 riservati da grid.left, meno gli 8 di margine.
          }),
          axisLabel: {
            fontSize: 13,
            rich: {
              rn: { width: 32, align: "left", color: THEME.ink },
              rb: { width: 32, align: "left", fontWeight: 800, color: THEME.ink },
              n: { width: 84, align: "left", overflow: "truncate", color: THEME.ink },
              b: { width: 84, align: "left", fontWeight: 800, overflow: "truncate", color: THEME.ink }
            }
          },
          axisTick: { show: false },
          axisLine: { show: false }
        },
        series: [
          {
            type: "bar",
            data: visibleRows.map(row => ({ value: row.value, itemStyle: { color: row.geo === "IT" ? THEME.italyBlue : THEME.barGrey } })),
            barMaxWidth: 22,
            // Il riferimento UE-27 e' un aggregato, non un paese: grigio tratteggiato come le sue
            // linee nella serie storica. Azzurro resta solo l'Italia. Passa sopra le barre (prima
            // stava sotto con z: 0 e si vedeva solo negli spazi fra una riga e l'altra), su un alone
            // chiaro perche' il grigio su una barra scura sparirebbe, e porta scritto che cos'e', cosi'
            // il tratteggio resta leggibile anche alla ventesima riga della classifica completa.
            markLine: {
              z: 6,
              silent: true,
              symbol: "none",
              label: { show: false },
              data: [
                { xAxis: aggregate.value, lineStyle: { color: THEME.card, type: "solid", width: 6 } },
                {
                  xAxis: aggregate.value,
                  lineStyle: { color: THEME.aggregateGrey, type: "dashed", width: 2 },
                  label: {
                    show: true,
                    position: "start",
                    formatter: t`UE-27`,
                    color: THEME.ink,
                    fontSize: 11,
                    backgroundColor: THEME.card,
                    padding: [1, 3],
                    borderRadius: 3
                  }
                }
              ]
            }
          },
          // Le etichette dei valori stanno in una serie gemella trasparente e sovrapposta (barGap
          // -100%), disegnata sopra la linea di riferimento: dentro una sola serie ECharts non puo'
          // mettere le barre sotto la linea e le etichette sopra, e quando l'Italia sta poco sotto il
          // riferimento (istruzione, sanita', difesa) il tratteggio passava proprio sul suo numero.
          // La serie e' silent, quindi il tooltip resta quello delle barre.
          {
            type: "bar",
            silent: true,
            z: 7,
            barGap: "-100%",
            barMaxWidth: 22,
            itemStyle: { color: "transparent" },
            data: visibleRows.map(row => row.value),
            label: {
              show: true,
              position: "right",
              backgroundColor: THEME.card,
              padding: [1, 3],
              borderRadius: 3,
              color: THEME.ink,
              fontSize: 12,
              formatter: p => format(p.value) + (visibleRows[p.dataIndex].flag ? ` [${visibleRows[p.dataIndex].flag}]` : "")
            }
          }
        ]
      },
      true
    );
    const shownFlags = [];
    historyOption = {
      animation: false,
      color: visibleGeos.map(historyColor),
      legend: { show: false },
      grid: { left: 5, right: 12, top: 16, bottom: 24, containLabel: true },
      tooltip: { ...tooltip, formatter: params => `${escape(params[0]?.axisValue ?? "")}<br>${tooltip.formatter(params)}` },
      xAxis: { type: "category", data: historyYearsList },
      yAxis: { type: "value", axisLabel: { formatter: value => formatAxis(value) } },
      // La linea dell'Italia e' nettamente piu' spessa e passa sopra le altre: e' il paese di cui
      // parla la pagina, si deve trovare senza cercare la pastiglia nella legenda.
      series: visibleGeos.map(geo => ({
        type: "line",
        name: AGGREGATES.includes(geo) ? (geo === "EA21" ? t`Area euro` : t`UE-27`) : label(geo),
        connectNulls: false,
        symbol: "circle",
        symbolSize: geo === "IT" ? 7 : 5,
        z: geo === "IT" ? 5 : 3,
        lineStyle: { width: geo === "IT" ? 4 : 1.75, type: AGGREGATES.includes(geo) ? "dashed" : "solid" },
        // Un punto segnalato dalla fonte (provvisorio, stimato, interruzione di serie) si disegna
        // vuoto: su venticinque anni un salto di definizione non deve sembrare un fatto.
        data: historyYearsList.map(year => {
          const cell = observation(snapshot, state.metric, state.unit, geo, year);
          if (cell.flag) shownFlags.push(cell);
          return cell.flag
            ? { ...cell, symbolSize: geo === "IT" ? 8 : 6, itemStyle: { color: THEME.card, borderColor: historyColor(geo), borderWidth: 2 } }
            : cell;
        })
      }))
    };
    // Le stesse sigle della classifica, ma calcolate sulle linee accese: prima la riga delle
    // segnalazioni parlava solo delle righe della classifica.
    el("[data-history-flags]").textContent = shownFlags.length ? `${flagLegend(shownFlags)} · ${t`i punti segnalati dalla fonte sono disegnati vuoti`}` : "";
    history?.setOption(historyOption, true);
    for (const node of [el("[data-bars]"), el("[data-history]")])
      node.setAttribute("aria-label", t`${metricNames[state.metric]} in ${units[state.unit]}. I valori sono disponibili nelle tabelle.`);
    charts.forEach(chart => chart.resize());
  }

  // La frase d'apertura della pagina Europa: la risposta con i numeri della selezione corrente,
  // riscritta a ogni cambio di voce, misura o anno. Sulla pagina Debito non c'è.
  function renderLead(italy, italyRank, ranks, aggregate) {
    const lead = document.querySelector("[data-europe-lead]");
    if (!lead || !Number.isFinite(italy.value)) return;
    const name = metricNames[state.metric];
    const subject =
      state.metric === "debt"
        ? t`il debito pubblico italiano`
        : state.metric === "pensions"
          ? t`la spesa per le pensioni in Italia`
          : state.metric === "TOTAL"
            ? t`la spesa pubblica italiana`
            : t`la spesa pubblica italiana in ${name.toLocaleLowerCase(locale)}`;
    // L'articolo davanti a un numero segue la pronuncia: "lo 0,9%", "l'8%", "l'11%", "l'81,7%", "il 137,1%".
    // In inglese la traduzione lascia cadere il segnaposto dell'articolo.
    const article = value => {
      if (!locale.startsWith("it")) return "";
      const n = Math.floor(Math.abs(value));
      if (n === 0) return "lo ";
      const vowel =
        n === 1 ||
        n === 8 ||
        n === 11 ||
        (n >= 80 && n <= 89) ||
        (n >= 800 && n <= 899) ||
        (n >= 8000 && n <= 8999) ||
        (n >= 11000 && n <= 11999) ||
        (n >= 80000 && n <= 89999);
      return vowel ? "l’" : "il ";
    };
    const measure =
      state.unit === "gdp"
        ? t`vale ${article(italy.value)}${format(italy.value)} del PIL`
        : state.unit === "spending"
          ? t`assorbe ${article(italy.value)}${format(italy.value)} della spesa pubblica`
          : t`vale ${format(italy.value)} per abitante`;
    const count = ranks.rows.length;
    const first = ranks.rows[0] && ranks.rows[0].geo !== "IT" ? label(ranks.rows[0].geo) : "";
    const position = !italyRank
      ? ""
      : italyRank.rank === 1
        ? t`il valore più alto tra i ${count} Stati UE con dati`
        : italyRank.rank === 2
          ? t`il secondo valore più alto tra i ${count} Stati UE (il più alto: ${first})`
          : t`${italyRank.rank}ª su ${count} Stati UE, dal valore più alto al più basso`;
    const tied = italyRank?.tied ? ` (${t`a pari merito`})` : "";
    // "scuola" mandava a vuoto: nel menu la voce si chiama "Istruzione" e chi la cercava alla S
    // non la trovava. Le quattro parole citate sono ora i nomi esatti di quattro voci del menu.
    lead.textContent = `${t`Nel ${state.year} ${subject} ${measure}: ${position}${tied}.`} ${t`UE-27 nel complesso: ${format(aggregate.value)}.`} ${t`Cambia voce e misura qui sotto: sanità, istruzione, difesa, pensioni.`}`;
  }

  function renderMethod() {
    const codes = [...sourceCodes()];
    if (state.unit === "perCapita") codes.push(state.metric === "debt" ? "demo_pjan" : "demo_gind");
    const selectedSourceIds = [
      state.metric === "debt"
        ? `debt_${state.unit === "gdp" ? "PC_GDP" : "MIO_EUR"}`
        : state.metric === "pensions"
          ? `pensions_${state.unit === "gdp" ? "PC_GDP" : "MIO_EUR"}`
          : `spending_${state.unit === "gdp" ? "PC_GDP" : state.unit === "spending" ? "PC_TOT" : "MIO_EUR"}`,
      ...(state.unit === "perCapita" ? [state.metric === "debt" ? "populationJanuary" : "populationAverage"] : [])
    ];
    const date = value => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(value));
    el("[data-method]").innerHTML = `<h3>${escape(t`Come leggere il confronto`)}</h3>
      <p>${escape(state.metric === "pensions" ? t`Pensioni ESSPROS: regimi collettivi pubblici e privati, inclusi vecchiaia, invalidità, superstiti e pensionamento anticipato. Il valore per abitante non è la pensione media dei pensionati.` : t`Stesso anno e stessa definizione per tutti: amministrazioni pubbliche, inclusi enti locali e previdenza. Le categorie europee COFOG non coincidono con le missioni del bilancio dello Stato.`)}</p>
      <p>${escape(state.metric === "debt" ? t`Il debito è lo stock lordo consolidato di Maastricht a fine anno: la stessa definizione Eurostat usata nella pagina Debito. Gli interessi BDAP sono invece una spesa annuale del bilancio dello Stato.` : state.metric === "pensions" ? t`Spesa annuale per pensioni pubblicata da Eurostat; il perimetro non coincide con la sola spesa delle amministrazioni pubbliche.` : t`La spesa è un flusso annuale di contabilità nazionale. Protezione sociale comprende più delle sole pensioni; servizi pubblici generali comprende anche gli interessi.`)}</p>
      <p>${escape(t`Gli aggregati comprendono l’Italia e usano totali europei, non la media aritmetica dei valori nazionali. Le serie storiche mantengono la composizione fissa indicata dalla fonte.`)} ${escape(snapshot.geographies[state.aggregate])}.</p>
      ${state.unit === "perCapita" ? `<p>${escape(t`Elaborazione del portale: importo Eurostat in milioni di euro × 1.000.000 ÷ popolazione dello stesso territorio. Euro nominali, senza correzione per il costo della vita.`)} ${escape(state.metric === "debt" ? t`Per il debito di fine anno si usa la popolazione al 1° gennaio dell’anno successivo. Non è un debito personale di ciascun abitante.` : t`Per la spesa si usa la popolazione media dello stesso anno.`)}</p>` : `<p>${escape(t`Le percentuali sono pubblicate direttamente da Eurostat. Gli scarti sono in punti percentuali; il controllo di rivalutazione monetaria non si applica a questi rapporti.`)}</p>`}
      <p>${escape(t`La posizione segue i valori visualizzati: un decimale per le percentuali, euro interi per abitante. I pari merito condividono la posizione; gli aggregati non sono paesi in classifica.`)}</p>
      <p>${escape(t`I dati possono essere rivisti. Le segnalazioni della fonte sono conservate accanto ai valori; le interruzioni di serie e le differenze nazionali vanno considerate nei confronti storici.`)}</p>
      <p>${escape(t`Fonte esclusiva: Eurostat, Commissione europea.`)} ${codes.map(code => `<a href="https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=${locale.startsWith("it") ? "it" : "en"}" target="_blank" rel="noreferrer">${code}</a>`).join(" · ")} · <a href="https://ec.europa.eu/eurostat/cache/metadata/en/${state.metric === "pensions" ? "spr_esms" : "gov_10a_exp_esms"}.htm" target="_blank" rel="noreferrer">${escape(t`Metodologia Eurostat`)}</a></p>
      <p>${escape(t`Dati acquisiti il ${date(snapshot.source.retrievedAt)}.`)} ${snapshot.source.datasets
        .filter(source => selectedSourceIds.includes(source.id))
        .map(source => `${escape(source.code)}: ${escape(t`aggiornato il ${date(source.updated)}`)}`)
        .join(" · ")}</p>`;
  }
  root.addEventListener("change", event => {
    const historyGeo = event.target.dataset.historyGeo;
    if (historyGeo) {
      const selected = new Set(state.historyGeos);
      event.target.checked ? selected.add(historyGeo) : selected.delete(historyGeo);
      state.historyGeos = [...selected];
      state.historyHidden = state.historyHidden.filter(item => item !== historyGeo);
      render();
      el(`[data-history-geo="${historyGeo}"]`).focus();
      return;
    }
    const control = event.target.dataset.control;
    if (!control) return;
    state.historyGeos = null;
    state.historyHidden = [];
    state[control] = control === "year" ? Number(event.target.value) : event.target.value;
    // Il lettore ha cambiato voce, misura o anno: l'annuncio dice il numero nuovo, una volta sola.
    announceNext = true;
    render();
  });
  el("[data-history-legend]").addEventListener("click", event => {
    const button = event.target.closest("[data-toggle-geo]");
    if (!button) return;
    const geo = button.dataset.toggleGeo;
    state.historyHidden = state.historyHidden.includes(geo) ? state.historyHidden.filter(item => item !== geo) : [...state.historyHidden, geo];
    render();
    // La legenda viene riscritta: il fuoco torna sulla stessa pastiglia, non sulla prima.
    el(`[data-history-legend] [data-toggle-geo="${geo}"]`)?.focus({ preventScroll: true });
  });
  el("[data-expand]").addEventListener("click", () => {
    state.expanded = !state.expanded;
    render();
  });
  el("[data-history-disclosure]").addEventListener("toggle", () => {
    if (!el("[data-history-disclosure]").open) return;
    history ??= initChart("[data-history]");
    if (historyOption) history?.setOption(historyOption, true);
    history?.resize();
  });
  const resize = new ResizeObserver(() => charts.forEach(chart => chart.resize()));
  resize.observe(root);
  render();
  history = initChart("[data-history]");
  if (historyOption) history?.setOption(historyOption, true);
  return () => {
    resize.disconnect();
    charts.forEach(chart => chart.dispose());
  };
}
