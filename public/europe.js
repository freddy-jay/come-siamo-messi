import { COUNTRIES, AGGREGATES, FUNCTIONS, observation, availableYears, historyYears, ranking, featuredCountries } from "./europe-model.js?v=117";

const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));


export function mountEuropeComparison(root, snapshot, { t, locale }) {
  const full = root.dataset.europe !== "debt";
  const state = { metric: "debt", unit: "gdp", aggregate: "EU27_2020", year: null, expanded: false, historyGeos: null };
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const metricNames = {
    pensions: t`Pensioni`, debt: t`Debito pubblico`, TOTAL: t`Spesa pubblica totale`, GF01: t`Servizi pubblici generali`, GF02: t`Difesa`, GF03: t`Ordine pubblico e sicurezza`,
    GF04: t`Affari economici`, GF05: t`Protezione dell’ambiente`, GF06: t`Abitazioni e servizi collettivi`, GF07: t`Sanità`,
    GF08: t`Cultura, ricreazione e religione`, GF09: t`Istruzione`, GF10: t`Protezione sociale`
  };
  const units = { gdp: t`% del PIL`, spending: t`% della spesa pubblica totale`, perCapita: t`Euro per abitante` };
  const label = geo => {
    if (!AGGREGATES.includes(geo)) return names.of(geo === "EL" ? "GR" : geo);
    const parts = snapshot.geographies[geo].match(/(\d+) countries.*?(\d{4})/);
    if (!parts) return snapshot.geographies[geo];
    return geo === "EU27_2020" ? t`UE (${parts[1]} paesi)` : t`Area euro (${parts[1]} paesi, dal ${parts[2]})`;
  };
  const flags = code => [...new Set(code.replaceAll(" ", ""))].map(flag => ({
    p: t`provvisorio`, b: t`interruzione di serie`, e: t`stimato`, c: t`riservato`, m: t`mancante`, d: t`definizione diversa`, u: t`bassa affidabilità`
  }[flag] ?? `${t`Segnalazione Eurostat`}: ${flag}`)).join(", ");
  const format = (value, unit = state.unit) => Number.isFinite(value)
    ? new Intl.NumberFormat(locale, { minimumFractionDigits: unit === "perCapita" ? 0 : 1, maximumFractionDigits: unit === "perCapita" ? 0 : 1 }).format(value) + (unit === "perCapita" ? " €" : "%")
    : t`Non disponibile`;
  const gap = (a, b, unit = state.unit) => {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return t`Non disponibile`;
    const decimals = unit === "perCapita" ? 0 : 1;
    const delta = Number((a - b).toFixed(decimals));
    return new Intl.NumberFormat(locale, { maximumFractionDigits: decimals, minimumFractionDigits: decimals, signDisplay: "exceptZero" }).format(delta) + (unit === "perCapita" ? t` €/abitante` : t` punti percentuali`);
  };
  const showCell = (cell, unit = state.unit) => `${escape(format(cell.value, unit))}${cell.flag ? ` <abbr class="europe-flag" title="${escape(flags(cell.flag))}" aria-label="${escape(flags(cell.flag))}">${escape(flags(cell.flag))}</abbr>` : ""}`;
  const option = (value, name) => `<option value="${escape(value)}">${escape(name)}</option>`;
  root.innerHTML = `
    <div class="europe-controls">
      ${full ? `<label>${escape(t`Che cosa confrontiamo`)}<select data-control="metric">${["debt", "pensions", ...FUNCTIONS].sort((a, b) => metricNames[a].localeCompare(metricNames[b], locale)).map(metric => option(metric, metricNames[metric])).join("")}</select></label>` : ""}
      <label>${escape(t`Misura`)}<select data-control="unit">${Object.entries(units).map(([id, name]) => option(id, name)).join("")}</select></label>
    </div>
    <details class="europe-year"><summary>${escape(t`Cambia anno`)}</summary><label>${escape(t`Anno comune`)}<select data-control="year"></select></label></details>
    <p class="europe-unit-help" data-unit-help></p>
    <p class="europe-announcement" role="status" data-announcement></p>
    <div data-output>
      <div class="europe-answer" data-answer aria-live="polite"></div>
      <section class="europe-panel europe-ranking">
        <h3 data-heading></h3>
        <p class="europe-chart-hint">${escape(t`Dal valore più alto al più basso, non dal migliore al peggiore.`)}</p>
        <p class="europe-chart-hint" data-benchmark></p>
        <div class="europe-bars" data-bars role="img"></div>
        <button type="button" class="europe-expand" data-expand aria-expanded="false">${escape(t`Vedi classifica completa`)}</button>
        <p data-coverage></p>
        <p class="europe-chart-hint" data-flags></p>
        <p class="europe-chart-hint" data-missing></p>
        <details class="europe-history-details"><summary>${escape(t`Tutti i valori in tabella`)}</summary><div data-ranking></div></details>
      </section>
      <details class="europe-panel europe-history-panel" data-history-disclosure><summary>${escape(t`Come è cambiato nel tempo`)}</summary>
        <p>${escape(t`Gli stessi paesi della classifica, seguiti nel tempo.`)}</p>
        <details class="europe-country-picker"><summary>${escape(t`Aggiungi o rimuovi paesi`)}</summary><fieldset data-history-countries><legend>${escape(t`Paesi nella serie storica`)}</legend></fieldset></details>
        <div class="europe-history" data-history role="img"></div>
        <details class="europe-history-details"><summary>${escape(t`Leggi tutti i valori storici`)}</summary><div class="europe-table-scroll" data-history-table></div></details>
      </details>
    </div>
    <details class="europe-method"><summary>${escape(t`Fonti e metodo di calcolo`)}</summary><div data-method></div></details>`;

  const el = selector => root.querySelector(selector);
  const charts = [];
  const initChart = selector => {
    const node = el(selector);
    if (!window.echarts) { node.hidden = true; return null; }
    const chart = window.echarts.init(node, null, { renderer: "svg" }); charts.push(chart); return chart;
  };
  const bars = initChart("[data-bars]");
  let history = null, historyOption = null;
  const geographies = () => ["IT", state.aggregate];

  function render() {
    const geos = geographies();
    if (full) el('[data-control="metric"]').value = state.metric;
    const oldYear = state.year;
    const oldUnit = state.unit;
    const shareOption = el('[data-control="unit"] option[value="spending"]');
    shareOption.disabled = ["debt", "TOTAL", "pensions"].includes(state.metric);
    if (shareOption.disabled && state.unit === "spending") state.unit = "gdp";
    el('[data-control="unit"]').value = state.unit;
    const years = availableYears(snapshot, state.metric, state.unit, geos);
    if (!years.includes(state.year)) state.year = years.at(-1) ?? null;
    el('[data-control="year"]').innerHTML = [...years].reverse().map(year => option(year, year)).join("");
    el('[data-control="year"]').value = state.year ?? "";
    el('[data-control="year"]').disabled = !years.length;
    el("[data-announcement]").textContent = !years.length ? t`Nessun anno comune disponibile per questo confronto. Prova un’altra misura.` : oldYear !== null && oldYear !== state.year ? t`Anno aggiornato da ${oldYear} a ${state.year}: è l’ultimo anno comune disponibile per questa selezione.` : "";
    if (oldUnit !== state.unit) el("[data-announcement]").textContent += " " + t`Misura aggiornata a % del PIL: la quota sulla spesa totale non si applica a questo indicatore.`;
    el("[data-output]").hidden = !years.length;
    el("[data-unit-help]").textContent = state.unit === "gdp" ? t`Quanto pesa sull’economia del Paese. Fonte: Eurostat.` : state.unit === "spending" ? t`Su 100 euro di spesa pubblica, quanti vanno a questa voce. Fonte: Eurostat.` : t`Euro nominali per abitante, senza correzione per il costo della vita. Fonte: Eurostat; calcolo del portale.`;
    if (state.metric === "pensions") el("[data-unit-help]").textContent += " " + t`Pensioni: regimi collettivi pubblici e privati (ESSPROS).`;
    renderMethod();
    if (!years.length) return;
    const data = geos.map(geo => ({ geo, ...observation(snapshot, state.metric, state.unit, geo, state.year) })).sort((a, b) => b.value - a.value || label(a.geo).localeCompare(label(b.geo), locale));
    const ranks = ranking(snapshot, state.metric, state.unit, state.year), italyRank = ranks.rows.find(row => row.geo === "IT");
    const featured = featuredCountries(ranks.rows);
    const visibleRows = state.expanded ? ranks.rows : featured;
    state.historyGeos ??= featured.map(row => row.geo);
    const historyGeos = state.historyGeos;
    el("[data-expand]").textContent = state.expanded ? t`Mostra solo 5 paesi` : t`Vedi classifica completa`;
    el("[data-expand]").setAttribute("aria-expanded", String(state.expanded));
    el("[data-expand]").hidden = ranks.rows.length <= 5;
    el("[data-history-countries]").innerHTML = `<legend>${escape(t`Paesi nella serie storica`)}</legend>${[...COUNTRIES].sort((a,b) => label(a).localeCompare(label(b), locale)).map(geo => `<label><input type="checkbox" data-history-geo="${geo}" ${historyGeos.includes(geo) ? "checked" : ""}>${escape(label(geo))}</label>`).join("")}`;
    el("[data-flags]").textContent = [...new Set(visibleRows.filter(row => row.flag).map(row => `[${row.flag}]: ${flags(row.flag)}`))].join(" · ");
    const italy = data.find(row => row.geo === "IT"), aggregate = data.find(row => row.geo === state.aggregate);
    el("[data-heading]").textContent = `${metricNames[state.metric]} · ${units[state.unit]} · ${state.year}`;
    el("[data-answer]").innerHTML = `<div><span>${escape(t`Italia`)}</span><strong>${showCell(italy)}</strong></div>
      <div><span>${escape(t`Posizione fra i valori più alti`)}</span><strong>${escape(italyRank ? t`${italyRank.rank}ª su ${ranks.rows.length}` : t`Non disponibile`)}</strong>${italyRank?.tied ? `<small>${escape(t`a pari merito`)}</small>` : ""}</div>
      <div><span>${escape(label(state.aggregate))}</span><strong>${showCell(aggregate)}</strong><small>${escape(t`Scarto Italia`)}: ${escape(gap(italy.value, aggregate.value))}</small></div>`;
    el("[data-benchmark]").textContent = t`Linea tratteggiata: totale dei 27 paesi UE, Italia inclusa, ${format(aggregate.value)}.`;
    el("[data-missing]").textContent = ranks.missing.length ? t`Dati non disponibili` + ": " + ranks.missing.map(label).join(", ") : "";
    el("[data-coverage]").textContent = t`${ranks.rows.length} paesi su 27 con dati nel ${state.year}. Aggregati esclusi dalla classifica.`;
    el("[data-ranking]").innerHTML = `<table class="europe-table"><caption>${escape(metricNames[state.metric])} · ${escape(units[state.unit])} · ${state.year}</caption><thead><tr><th scope="col">#</th><th scope="col">${escape(t`Paese`)}</th><th scope="col">${escape(t`Valore`)}</th></tr></thead><tbody>${ranks.rows.map(row => `<tr class="${row.geo === "IT" ? "is-italy" : geos.includes(row.geo) ? "is-peer" : ""}"><td>${row.rank}${row.tied ? ` <span title="${escape(t`a pari merito`)}">=</span>` : ""}</td><th scope="row">${escape(label(row.geo))}</th><td>${showCell(row)}</td></tr>`).join("")}</tbody></table>${ranks.missing.length ? `<p>${escape(t`Dati non disponibili`)}: ${escape(ranks.missing.map(label).join(", "))}</p>` : ""}`;
    const historyYearsList = historyYears(snapshot, state.metric, state.unit, historyGeos);
    el("[data-history-table]").innerHTML = `<table class="europe-table"><caption>${escape(metricNames[state.metric])} · ${escape(units[state.unit])}</caption><thead><tr><th scope="col">${escape(t`Anno`)}</th>${historyGeos.map(geo => `<th scope="col">${escape(label(geo))}</th>`).join("")}</tr></thead><tbody>${[...historyYearsList].reverse().map(year => `<tr><th scope="row">${year}</th>${historyGeos.map(geo => `<td>${showCell(observation(snapshot, state.metric, state.unit, geo, year))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    const tooltip = { trigger: "axis", confine: true, formatter: params => params.map(p => {
      const cell = p.data;
      return `${escape(p.seriesName)}: ${escape(format(cell.value))}${cell.flag ? ` [${escape(flags(cell.flag))}]` : ""}`;
    }).join("<br>") };
    el("[data-bars]").style.height = `${visibleRows.length * 42 + 55}px`;
    bars?.resize();
    bars?.setOption({ animation: false, grid: { left: 8, right: 78, top: 28, bottom: 28, containLabel: true },
      tooltip: { ...tooltip, trigger: "item", formatter: p => `${escape(label(visibleRows[p.dataIndex].geo))}: ${showCell(visibleRows[p.dataIndex])}` },
      xAxis: { type: "value", min: Math.min(0, ...visibleRows.map(row => row.value)), axisLabel: { hideOverlap: true, formatter: value => format(value) } },
      yAxis: { type: "category", inverse: true, data: visibleRows.map(row => ({ value: `${row.rank}${row.tied ? "=" : ""}  ${label(row.geo)}`, textStyle: { fontWeight: row.geo === "IT" ? 800 : 400 } })), axisLabel: { width: 106, overflow: "truncate", fontSize: 13 }, axisTick: { show: false }, axisLine: { show: false } },
      series: [{ type: "bar", data: visibleRows.map(row => ({ value: row.value, itemStyle: { color: row.geo === "IT" ? "#164f36" : "#889990" } })), barMaxWidth: 22,
        label: { show: true, position: "right", backgroundColor: "#fffef9", padding: [1, 3], borderRadius: 3, color: "#17251e", fontSize: 12, formatter: p => format(p.value) + (visibleRows[p.dataIndex].flag ? ` [${visibleRows[p.dataIndex].flag}]` : "") },
        markLine: { z: 0, silent: true, symbol: "none", label: { show: false }, lineStyle: { color: "#356aa0", type: "dashed", width: 2 }, data: [{ xAxis: aggregate.value }] }
      }]
    }, true);
    historyOption = { animation: false, color: historyGeos.map((geo, i) => geo === "IT" ? "#164f36" : ["#356aa0", "#b64b3e", "#8c651d", "#775899", "#008080", "#9f426d"][i % 6]), legend: { type: "scroll", bottom: 0 }, grid: { left: 5, right: 12, top: 16, bottom: 60, containLabel: true }, tooltip: { ...tooltip, formatter: params => `${escape(params[0]?.axisValue ?? "")}<br>${tooltip.formatter(params)}` },
      xAxis: { type: "category", data: historyYearsList }, yAxis: { type: "value", axisLabel: { formatter: value => format(value) } },
      series: historyGeos.map(geo => ({ type: "line", name: AGGREGATES.includes(geo) ? geo === "EA21" ? t`Area euro` : t`UE-27` : label(geo), connectNulls: false, symbol: "circle", symbolSize: 5, lineStyle: { width: geo === "IT" ? 3 : 2, type: AGGREGATES.includes(geo) ? "dashed" : "solid" }, data: historyYearsList.map(year => observation(snapshot, state.metric, state.unit, geo, year)) }))
    };
    history?.setOption(historyOption, true);
    for (const node of [el("[data-bars]"), el("[data-history]")]) node.setAttribute("aria-label", t`${metricNames[state.metric]} in ${units[state.unit]}. I valori sono disponibili nelle tabelle.`);
    charts.forEach(chart => chart.resize());
  }

  function renderMethod() {
    const codes = state.metric === "debt" ? ["gov_10dd_edpt1"] : state.metric === "pensions" ? ["spr_exp_pens"] : ["gov_10a_exp"];
    if (state.unit === "perCapita") codes.push(state.metric === "debt" ? "demo_pjan" : "demo_gind");
    const selectedSourceIds = [state.metric === "debt" ? `debt_${state.unit === "gdp" ? "PC_GDP" : "MIO_EUR"}` : state.metric === "pensions" ? `pensions_${state.unit === "gdp" ? "PC_GDP" : "MIO_EUR"}` : `spending_${state.unit === "gdp" ? "PC_GDP" : state.unit === "spending" ? "PC_TOT" : "MIO_EUR"}`, ...(state.unit === "perCapita" ? [state.metric === "debt" ? "populationJanuary" : "populationAverage"] : [])];
    const date = value => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(value));
    el("[data-method]").innerHTML = `<h3>${escape(t`Come leggere il confronto`)}</h3>
      <p>${escape(state.metric === "pensions" ? t`Pensioni ESSPROS: regimi collettivi pubblici e privati, inclusi vecchiaia, invalidità, superstiti e pensionamento anticipato. Il valore per abitante non è la pensione media dei pensionati.` : t`Stesso anno e stessa definizione per tutti: amministrazioni pubbliche, inclusi enti locali e previdenza. Le categorie europee COFOG non coincidono con le missioni del bilancio dello Stato.`)}</p>
      <p>${escape(state.metric === "debt" ? t`Il debito è lo stock lordo consolidato di Maastricht a fine anno: la stessa definizione Eurostat usata nella pagina Debito. Gli interessi BDAP sono invece una spesa annuale del bilancio dello Stato.` : state.metric === "pensions" ? t`Spesa annuale per pensioni pubblicata da Eurostat; il perimetro non coincide con la sola spesa delle amministrazioni pubbliche.` : t`La spesa è un flusso annuale di contabilità nazionale. Protezione sociale comprende più delle sole pensioni; servizi pubblici generali comprende anche gli interessi.`)}</p>
      <p>${escape(t`Gli aggregati comprendono l’Italia e usano totali europei, non la media aritmetica dei valori nazionali. Le serie storiche mantengono la composizione fissa indicata dalla fonte.`)} ${escape(snapshot.geographies[state.aggregate])}.</p>
      ${state.unit === "perCapita" ? `<p>${escape(t`Elaborazione del portale: importo Eurostat in milioni di euro × 1.000.000 ÷ popolazione dello stesso territorio. Euro nominali, senza correzione per il costo della vita.`)} ${escape(state.metric === "debt" ? t`Per il debito di fine anno si usa la popolazione al 1° gennaio dell’anno successivo. Non è un debito personale di ciascun abitante.` : t`Per la spesa si usa la popolazione media dello stesso anno.`)}</p>` : `<p>${escape(t`Le percentuali sono pubblicate direttamente da Eurostat. Gli scarti sono in punti percentuali; il controllo di rivalutazione monetaria non si applica a questi rapporti.`)}</p>`}
      <p>${escape(t`La posizione segue i valori visualizzati: un decimale per le percentuali, euro interi per abitante. I pari merito condividono la posizione; gli aggregati non sono paesi in classifica.`)}</p>
      <p>${escape(t`I dati possono essere rivisti. Le segnalazioni della fonte sono conservate accanto ai valori; le interruzioni di serie e le differenze nazionali vanno considerate nei confronti storici.`)}</p>
      <p>${escape(t`Fonte esclusiva: Eurostat, Commissione europea.`)} ${codes.map(code => `<a href="https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=${locale.startsWith("it") ? "it" : "en"}" target="_blank" rel="noreferrer">${code}</a>`).join(" · ")} · <a href="https://ec.europa.eu/eurostat/cache/metadata/en/${state.metric === "pensions" ? "spr_esms" : "gov_10a_exp_esms"}.htm" target="_blank" rel="noreferrer">${escape(t`Metodologia Eurostat`)}</a></p>
      <p>${escape(t`Dati acquisiti il ${date(snapshot.source.retrievedAt)}.`)} ${snapshot.source.datasets.filter(source => selectedSourceIds.includes(source.id)).map(source => `${escape(source.code)}: ${escape(t`aggiornato il ${date(source.updated)}`)}`).join(" · ")}</p>`;
  }
  root.addEventListener("change", event => {
    const historyGeo = event.target.dataset.historyGeo;
    if (historyGeo) {
      const selected = new Set(state.historyGeos);
      event.target.checked ? selected.add(historyGeo) : selected.delete(historyGeo);
      state.historyGeos = [...selected];
      render();
      el(`[data-history-geo="${historyGeo}"]`).focus();
      return;
    }
    const control = event.target.dataset.control;
    if (!control) return;
    state.historyGeos = null;
    state[control] = control === "year" ? Number(event.target.value) : event.target.value;
    render();
  });
  el("[data-expand]").addEventListener("click", () => { state.expanded = !state.expanded; render(); });
  el("[data-history-disclosure]").addEventListener("toggle", () => {
    if (!el("[data-history-disclosure]").open) return;
    history ??= initChart("[data-history]");
    if (historyOption) history?.setOption(historyOption, true);
    history?.resize();
  });
  const resize = new ResizeObserver(() => charts.forEach(chart => chart.resize()));
  resize.observe(root);
  render();
  return () => { resize.disconnect(); charts.forEach(chart => chart.dispose()); };
}
