// Pagina "Regioni": il residuo fiscale di ogni regione (entrate meno spese
// pubbliche, dai Conti Pubblici Territoriali) e, se disponibile, la spesa dello
// Stato per regione pubblicata da BDAP. Montato da app.js su [data-regions].
// Regola della pagina: i valori sono quelli pubblicati; il residuo è l'unica
// grandezza calcolata qui e ogni scheda lo dice.

const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

const GREEN = "#164f36", RED = "#b64b3e", TEAL = "#5d999f", INK = "#17251e", AXIS = "#77847c", GRID = "rgba(23,37,30,.09)", DARK = "#0b3524";

// Residuo fiscale in milioni di euro: entrate meno spese dello stesso anno.
// Calcolo del portale, non un dato della fonte.
export function residual(region, index) {
  return region.revenue.total[index] - region.spending.total[index];
}

// Classifica per residuo, dal più alto al più basso (miliardi, un decimale).
export function rankByResidual(accounts, year) {
  const index = accounts.years.indexOf(year);
  if (index === -1) return [];
  return accounts.regions
    .map(region => ({ code: region.code, name: region.name, revenue: region.revenue.total[index], spending: region.spending.total[index], residual: residual(region, index) }))
    .sort((a, b) => b.residual - a.residual || a.name.localeCompare(b.name, "it"));
}

// I nomi dei territori come pubblicati (BDAP li scrive in maiuscolo, con la
// versione bilingue dopo la barra): riscritti per la lettura, l'originale resta
// nella tabella.
export function displayTerritory(name) {
  const base = name.split("/")[0].trim().toLowerCase();
  return base.replace(/(^|[\s'-])(\p{L})/gu, (match, before, letter) => before + letter.toUpperCase()).replace(/ D'/g, " d'").replace(/-Alto/, "-Alto");
}

export function mountRegionsExplorer(root, { accounts, stateSpending = null }, { t, locale }) {
  const years = accounts.years;
  const state = { question: "residuo", year: years.at(-1), region: "03", show: "residuo", measure: "perCapita", stateYear: stateSpending?.years.at(-1) ?? null };
  const byCode = Object.fromEntries(accounts.regions.map(region => [region.code, region]));
  const compact = () => window.innerWidth < 600;
  // Etichette dell'asse: il nome ufficiale resta nel selettore, nella tabella e
  // nei riquadri; qui basta che stia nella colonna.
  const shortName = name => compact() ? name.replace("Provincia Autonoma di ", "Prov. aut. ").replace("Friuli Venezia Giulia", "Friuli V. G.") : name.replace("Provincia Autonoma di ", "Prov. aut. di ");

  const number = (value, decimals = 1, signed = false) => new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, signDisplay: signed ? "exceptZero" : "auto" }).format(value);
  const billions = value => value / 1000;
  const mld = (value, signed = false) => `${number(billions(value), 1, signed)} ${t`mld €`}`;
  const date = value => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(value));

  const questions = [
    { id: "residuo", title: t`Chi versa più di quanto riceve?`, hint: t`Residuo fiscale, tutte le regioni` },
    { id: "tempo", title: t`Com’è cambiato dal ${years[0]}?`, hint: t`Una regione alla volta` },
    ...(stateSpending ? [{ id: "stato", title: t`Quanto spende lo Stato per abitante?`, hint: t`Solo bilancio dello Stato, dati BDAP` }] : [])
  ];

  root.innerHTML = `
    <div class="question-deck" role="tablist" aria-label="${escape(t`Domande sulle regioni`)}" data-deck>
      ${questions.map(question => `<button type="button" class="question-card" role="tab" data-question="${question.id}" aria-selected="false"><span><b>${escape(question.title)}</b><small>${escape(question.hint)}</small></span></button>`).join("")}
    </div>
    <article class="analysis-playground regions-playground" aria-live="polite">
      <header class="playground-head">
        <div><p class="analysis-number" data-number></p><h2 data-title></h2><p data-lead></p></div>
        <div class="playground-controls" data-controls></div>
      </header>
      <div class="playground-stage regions-stage">
        <div class="regions-stage-inner">
          <p class="regions-hint" data-hint></p>
          <div class="regions-chart" data-chart role="img"></div>
        </div>
      </div>
      <div class="playground-readout regions-readout" data-readout></div>
      <details class="regions-table-details" data-table-details><summary>${escape(t`Tutti i valori in tabella`)}</summary><div class="europe-table-scroll" data-table></div></details>
      <footer class="playground-foot"><p data-boundary></p><p data-source></p></footer>
    </article>
    <details class="europe-method regions-method"><summary>${escape(t`Come leggere questi numeri`)}</summary><div data-method></div></details>`;

  const el = selector => root.querySelector(selector);
  const chartNode = el("[data-chart]");
  const chart = window.echarts ? window.echarts.init(chartNode, null, { renderer: "svg" }) : null;
  if (!chart) { chartNode.hidden = true; el("[data-table-details]").open = true; }

  const select = (label, control, options, value) => `<label><span>${escape(label)}</span><select data-control="${control}">${options.map(option => `<option value="${escape(option.value)}"${String(option.value) === String(value) ? " selected" : ""}>${escape(option.label)}</option>`).join("")}</select></label>`;
  const yearOptions = [...years].reverse().map(year => ({ value: year, label: String(year) }));
  const regionOptions = [...accounts.regions].sort((a, b) => a.name.localeCompare(b.name, locale)).map(region => ({ value: region.code, label: region.name }));

  const head = (numberText, title, lead, controls) => {
    el("[data-number]").textContent = numberText;
    el("[data-title]").textContent = title;
    el("[data-lead]").textContent = lead;
    el("[data-controls]").innerHTML = controls;
  };
  const readout = items => { el("[data-readout]").innerHTML = items.map(item => `<div><span>${escape(item.label)}</span><b class="${item.tone ?? ""}">${escape(item.value)}</b>${item.note ? `<small>${escape(item.note)}</small>` : ""}</div>`).join(""); };
  const tone = value => value > 0 ? "pos" : value < 0 ? "neg" : "";
  const table = (caption, columns, rows) => `<table class="europe-table"><caption>${escape(caption)}</caption><thead><tr>${columns.map(column => `<th scope="col">${escape(column)}</th>`).join("")}</tr></thead><tbody>${rows.map(cells => `<tr>${cells.map((cell, index) => index === 0 ? `<th scope="row">${cell}</th>` : `<td>${escape(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

  const cptBoundary = t`Il residuo è una differenza calcolata dal portale: i Conti Pubblici Territoriali pubblicano entrate e spese di Stato, Regioni, Comuni ed enti di previdenza (settore PA consolidato), non il residuo. Restano fuori le imprese pubbliche. Niente percentuali: il segno cambia da regione a regione.`;
  const cptSource = `${escape(t`Fonte: Conti Pubblici Territoriali (CPT), Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione. Tavole ${accounts.source.datasets.map(dataset => dataset.code).join(" e ")}, settore PA consolidato, milioni di euro dell’anno, serie dal ${years[0]} al ${years.at(-1)}, acquisite il ${date(accounts.source.retrievedAt)}.`)} <b>${escape(t`Residuo = entrate meno spese: calcolo del portale.`)}</b> <a href="${escape(accounts.source.catalogUrl)}" target="_blank" rel="noreferrer">${escape(t`Catalogo open CPT`)} ↗</a>`;

  const baseGrid = tall => ({ left: compact() ? 122 : 176, right: compact() ? 58 : 84, top: tall ? 8 : 30, bottom: 30 });
  const tooltipStyle = { backgroundColor: DARK, borderWidth: 0, textStyle: { color: "#ffffff", fontSize: 12 }, confine: true };

  function renderResidual() {
    const year = state.year;
    const rows = rankByResidual(accounts, year);
    const ascending = [...rows].reverse();
    const positive = rows.filter(row => row.residual > 0).length;
    head(t`Domanda 1 di ${questions.length} · Conti Pubblici Territoriali`,
      t`Residuo fiscale: chi versa più di quanto riceve?`,
      t`Entrate meno spese pubbliche in ogni regione nel ${year}, in miliardi di euro. Verde: la regione versa più di quanto riceve. Rosso: riceve più di quanto versa.`,
      select(t`Anno`, "year", yearOptions, year));
    el("[data-hint]").innerHTML = `<b>${escape(t`Tocca una regione`)}</b> ${escape(t`per vedere com’è cambiata dal ${years[0]}.`)}`;
    chartNode.className = "regions-chart tall";
    chartNode.setAttribute("aria-label", t`Residuo fiscale per regione nel ${year}. I valori sono nella tabella.`);
    chart?.resize();
    chart?.setOption({
      animationDuration: 300,
      grid: baseGrid(true),
      tooltip: { ...tooltipStyle, trigger: "item", formatter: params => `<b>${escape(ascending[params.dataIndex].name)}</b> · ${year}<br>${escape(t`Residuo`)}: ${escape(mld(ascending[params.dataIndex].residual, true))}` },
      xAxis: { type: "value", splitNumber: compact() ? 3 : 6, axisLabel: { color: AXIS, fontSize: 11, hideOverlap: true, formatter: value => number(value, 0, true) }, splitLine: { lineStyle: { color: GRID } }, axisLine: { show: false }, axisTick: { show: false } },
      yAxis: { type: "category", data: ascending.map(row => shortName(row.name)), triggerEvent: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: INK, fontSize: compact() ? 11 : 12.5, fontWeight: 600, width: compact() ? 116 : 168, overflow: "truncate" } },
      series: [{
        type: "bar", barWidth: compact() ? 12 : 15, cursor: "pointer",
        data: ascending.map(row => ({ value: Number(billions(row.residual).toFixed(2)), itemStyle: { color: row.residual >= 0 ? GREEN : RED, borderRadius: row.residual >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] } })),
        label: { show: true, position: "right", color: INK, fontSize: compact() ? 10.5 : 12, fontWeight: 700, formatter: params => number(params.value, 1, true) },
        // Lo zero e’ una linea di struttura, non un dato incerto: senza type ECharts la disegna
        // tratteggiata, e il tratteggio nel sito significa gia’ altro.
        markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: INK, width: 1, type: "solid" }, data: [{ xAxis: 0 }] }
      }]
    }, true);
    const top = rows[0], bottom = rows.at(-1);
    readout([
      { label: t`Regioni che versano più di quanto ricevono`, value: t`${positive} su ${rows.length}`, note: t`nel ${year}` },
      { label: t`Residuo più alto`, value: mld(top.residual, true), tone: tone(top.residual), note: top.name },
      { label: t`Residuo più basso`, value: mld(bottom.residual, true), tone: tone(bottom.residual), note: bottom.name }
    ]);
    el("[data-table]").innerHTML = table(t`Residuo fiscale per regione nel ${year}, miliardi di euro`, [t`Regione`, t`Entrate`, t`Spese`, t`Residuo (calcolo del portale)`], rows.map(row => [escape(row.name), mld(row.revenue), mld(row.spending), mld(row.residual, true)]));
    el("[data-boundary]").textContent = cptBoundary;
    el("[data-source]").innerHTML = cptSource;
  }

  function renderHistory() {
    const region = byCode[state.region];
    const year = state.year;
    const index = years.indexOf(year);
    const residuals = years.map((_, k) => Number(billions(residual(region, k)).toFixed(2)));
    const revenue = years.map((_, k) => Number(billions(region.revenue.total[k]).toFixed(2)));
    const spending = years.map((_, k) => Number(billions(region.spending.total[k]).toFixed(2)));
    const flows = state.show === "flussi";
    head(t`Domanda 2 di ${questions.length} · Conti Pubblici Territoriali`,
      t`${region.name}: com’è cambiato dal ${years[0]}?`,
      t`Tocca un anno per leggerlo nei riquadri qui sotto. Miliardi di euro dell’anno, come pubblicati.`,
      `<button type="button" class="regions-back" data-back>← ${escape(t`Tutte le regioni`)}</button>` +
      select(t`Regione`, "region", regionOptions, region.code) +
      select(t`Mostra`, "show", [{ value: "residuo", label: t`Residuo` }, { value: "flussi", label: t`Entrate e spese` }], state.show));
    el("[data-hint]").innerHTML = flows
      ? `${escape(t`Entrate e spese pubbliche nella regione, anno per anno.`)} <b>${escape(t`Verde`)}</b> ${escape(t`entrate`)}, <b style="color:${TEAL}">${escape(t`azzurro`)}</b> ${escape(t`spese`)}.`
      : `${escape(t`Residuo fiscale anno per anno.`)} <b>${escape(t`Sopra lo zero`)}</b> ${escape(t`la regione versa più di quanto riceve, sotto lo zero riceve più di quanto versa. Il ${year} è evidenziato: tocca un altro anno per cambiarlo.`)}`;
    chartNode.className = "regions-chart";
    chartNode.setAttribute("aria-label", t`${region.name}, andamento dal ${years[0]} al ${years.at(-1)}. I valori sono nella tabella.`);
    const marker = (data, color) => ({ data: [{ coord: [index, data[index]], symbol: "circle", symbolSize: 12, itemStyle: { color, borderColor: "#ffffff", borderWidth: 2 }, label: { show: false } }] });
    const series = flows
      ? [
        { name: t`Entrate`, type: "line", data: revenue, symbol: "circle", symbolSize: 8, showSymbol: false, lineStyle: { color: GREEN, width: 2.5 }, itemStyle: { color: GREEN }, emphasis: { focus: "none" }, endLabel: { show: true, color: INK, fontWeight: 800, formatter: params => `${t`Entrate`} ${number(params.value)}` }, markPoint: marker(revenue, GREEN) },
        { name: t`Spese`, type: "line", data: spending, symbol: "circle", symbolSize: 8, showSymbol: false, lineStyle: { color: TEAL, width: 2.5 }, itemStyle: { color: TEAL }, emphasis: { focus: "none" }, endLabel: { show: true, color: INK, fontWeight: 800, formatter: params => `${t`Spese`} ${number(params.value)}` }, markPoint: marker(spending, TEAL) }
      ]
      : [{
        name: t`Residuo`, type: "line", data: residuals, symbol: "circle", symbolSize: 7, showSymbol: false, cursor: "pointer",
        lineStyle: { color: GREEN, width: 2.5 }, itemStyle: { color: GREEN }, areaStyle: { color: "rgba(22,79,54,.11)", origin: 0 }, emphasis: { focus: "none" },
        markPoint: { data: [{ coord: [index, residuals[index]], symbol: "circle", symbolSize: 12, itemStyle: { color: RED, borderColor: "#ffffff", borderWidth: 2 }, label: { show: true, position: residuals[index] >= 0 ? "top" : "bottom", distance: 10, color: INK, fontWeight: 800, fontSize: 12, formatter: number(residuals[index], 1, true) } }] },
        // Come sopra: lo zero e’ continuo, non tratteggiato.
        markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: INK, width: 1, type: "solid" }, data: [{ yAxis: 0 }] }
      }];
    chart?.resize();
    chart?.setOption({
      animationDuration: 300,
      grid: { left: compact() ? 46 : 58, right: flows ? (compact() ? 96 : 124) : (compact() ? 16 : 28), top: 30, bottom: 30 },
      legend: flows ? { top: 0, left: 0, icon: "roundRect", itemWidth: 14, itemHeight: 6, textStyle: { color: INK, fontWeight: 600 }, data: [t`Entrate`, t`Spese`] } : undefined,
      tooltip: { ...tooltipStyle, trigger: "axis", axisPointer: { type: "line", lineStyle: { color: RED, width: 1 } }, formatter: params => { const k = params[0].dataIndex; return `<b>${escape(region.name)}</b> · ${years[k]}<br>${escape(t`Entrate`)} ${escape(number(revenue[k]))} · ${escape(t`Spese`)} ${escape(number(spending[k]))}<br>${escape(t`Residuo`)} ${escape(number(residuals[k], 1, true))} ${escape(t`mld €`)}`; } },
      xAxis: { type: "category", data: years, boundaryGap: false, axisLabel: { color: AXIS, fontSize: 11, interval: compact() ? 5 : 2 }, axisLine: { lineStyle: { color: "#cbd4ca" } }, axisTick: { show: false } },
      yAxis: { type: "value", scale: flows, axisLabel: { color: AXIS, fontSize: 11, formatter: value => number(value, 0) }, splitLine: { lineStyle: { color: GRID } }, axisLine: { show: false } },
      series
    }, true);
    const value = residual(region, index);
    readout([
      { label: t`Entrate pubbliche nella regione`, value: mld(region.revenue.total[index]), note: t`${year}, settore PA consolidato` },
      { label: t`Spese pubbliche nella regione`, value: mld(region.spending.total[index]), note: t`${year}, settore PA consolidato` },
      { label: t`Residuo fiscale (calcolo del portale)`, value: mld(value, true), tone: tone(value), note: value >= 0 ? t`versa più di quanto riceve` : t`riceve più di quanto versa` }
    ]);
    el("[data-table]").innerHTML = table(t`${region.name}: entrate, spese e residuo per anno, miliardi di euro`, [t`Anno`, t`Entrate`, t`Spese`, t`Residuo (calcolo del portale)`], [...years].reverse().map(item => { const k = years.indexOf(item); return [String(item), mld(region.revenue.total[k]), mld(region.spending.total[k]), mld(residual(region, k), true)]; }));
    el("[data-boundary]").textContent = cptBoundary;
    el("[data-source]").innerHTML = cptSource;
  }

  function renderStateSpending() {
    const snapshot = stateSpending;
    const year = state.stateYear;
    const measure = state.measure;
    const unit = { perCapita: t`€ per abitante`, total: t`mld €`, gdpShare: t`% del PIL regionale` }[measure];
    const convert = value => measure === "total" ? billions(value) : value;
    const format = value => measure === "perCapita" ? number(value, 0) : number(value, 1);
    const rows = snapshot.territories.filter(territory => territory.kind === "region" && Number.isFinite(territory.values[measure]?.[year]))
      .map(territory => ({ name: displayTerritory(territory.name), official: territory.name, value: convert(territory.values[measure][year]) }))
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, locale));
    const italy = snapshot.territories.find(territory => territory.kind === "country");
    const italyValue = Number.isFinite(italy?.values[measure]?.[year]) ? convert(italy.values[measure][year]) : null;
    const dataset = snapshot.source.datasets.find(item => item.year === year);
    const ascending = [...rows].reverse();
    head(t`Domanda 3 di ${questions.length} · BDAP, Spesa Statale Regionalizzata`,
      t`Quanto spende lo Stato in ogni regione?`,
      t`Spesa del bilancio dello Stato attribuita a ogni regione nel ${year}, come pubblicata da BDAP. Non è la spesa pubblica totale: mancano Regioni, Comuni e previdenza.`,
      select(t`Misura`, "measure", [{ value: "perCapita", label: t`Per abitante` }, { value: "total", label: t`Totale, miliardi` }, { value: "gdpShare", label: t`In % del PIL regionale` }], measure) +
      select(t`Anno`, "stateYear", [...snapshot.years].reverse().map(item => ({ value: item, label: String(item) })), year));
    el("[data-hint]").innerHTML = measure === "total" ? escape(t`Totale in miliardi: le regioni grandi spendono di più perché hanno più abitanti.`) : italyValue === null ? "" : `${escape(t`La linea segna il valore`)} <b>${escape(t`Italia`)}</b>.`;
    chartNode.className = "regions-chart tall";
    chartNode.setAttribute("aria-label", t`Spesa dello Stato per regione nel ${year}, ${unit}. I valori sono nella tabella.`);
    chart?.resize();
    chart?.setOption({
      animationDuration: 300,
      grid: { ...baseGrid(true), top: 34, right: compact() ? 66 : 92 },
      tooltip: { ...tooltipStyle, trigger: "item", formatter: params => `<b>${escape(ascending[params.dataIndex].name)}</b> · ${year}<br>${escape(format(params.value))} ${escape(unit)}` },
      xAxis: { type: "value", min: 0, splitNumber: compact() ? 3 : 5, axisLabel: { color: AXIS, fontSize: 11, hideOverlap: true, formatter: value => format(value) }, splitLine: { lineStyle: { color: GRID } }, axisLine: { show: false }, axisTick: { show: false } },
      yAxis: { type: "category", data: ascending.map(row => row.name), axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: INK, fontSize: compact() ? 11 : 12.5, fontWeight: 600, width: compact() ? 116 : 168, overflow: "truncate" } },
      series: [{
        type: "bar", barWidth: compact() ? 12 : 15, data: ascending.map(row => Number(row.value.toFixed(2))), itemStyle: { color: GREEN, borderRadius: [0, 4, 4, 0] },
        label: { show: true, position: "right", color: INK, fontSize: compact() ? 10.5 : 12, fontWeight: 700, formatter: params => format(params.value) },
        // Qui il tratteggio e’ voluto e dichiarato: e’ un riferimento (il valore Italia), non una
        // linea di struttura, e in questo grafico nessun’altra serie usa il tratteggio.
        markLine: italyValue === null || measure === "total" ? undefined : { silent: true, symbol: "none", lineStyle: { color: RED, width: 1.5, type: "dashed" }, label: { position: "end", color: RED, fontWeight: 800, fontSize: 11, formatter: `${t`Italia`} ${format(italyValue)}` }, data: [{ xAxis: Number(italyValue.toFixed(2)) }] }
      }]
    }, true);
    readout([
      { label: t`Italia`, value: italyValue === null ? t`Non disponibile` : `${format(italyValue)} ${unit}`, note: t`${year}, bilancio dello Stato` },
      { label: t`Valore più alto`, value: `${format(rows[0].value)} ${unit}`, note: rows[0].name },
      { label: t`Valore più basso`, value: `${format(rows.at(-1).value)} ${unit}`, note: rows.at(-1).name }
    ]);
    el("[data-table]").innerHTML = table(t`Spesa dello Stato per regione nel ${year}, ${unit}`, [t`Regione (nome come pubblicato da BDAP)`, t`Valore`], rows.map(row => [`${escape(row.name)} <small>${escape(row.official)}</small>`, `${format(row.value)} ${unit}`]));
    el("[data-boundary]").textContent = t`Solo il bilancio dello Stato, quota attribuita alle regioni, al netto degli interessi sul debito: è quello che BDAP pubblica come Spesa Statale Regionalizzata. Perimetro diverso dai Conti Pubblici Territoriali delle altre due domande: i due grafici non si sommano e non si confrontano tra loro. Trentino-Alto Adige è pubblicato come una sola voce.`;
    el("[data-source]").innerHTML = `${escape(t`Fonte: BDAP (MEF), Spesa Statale Regionalizzata, tavola “Territorio destinatario finale della spesa consolidata”, anno ${year}.`)} ${dataset?.observedAt ? escape(t`Dati osservati dalla fonte al ${date(dataset.observedAt)}.`) : ""} ${dataset ? `<a href="${escape(dataset.url)}" target="_blank" rel="noreferrer">${escape(t`Tavola BDAP`)} ↗</a>` : ""}`;
  }

  function renderMethod() {
    el("[data-method]").innerHTML = `
      <p><b>${escape(t`Che cosa c’è dentro.`)}</b> ${escape(t`Entrate e spese di Stato, Regioni, Province, Comuni ed enti di previdenza: i Conti Pubblici Territoriali lo chiamano “settore Pubblica Amministrazione consolidato”. Restano fuori le imprese pubbliche (per esempio Ferrovie o Poste), che i CPT contano in un insieme più largo, il “settore pubblico allargato”, non usato qui.`)}</p>
      <p><b>${escape(t`Il residuo lo calcoliamo noi.`)}</b> ${escape(t`I CPT pubblicano le entrate e le spese di ogni regione; la sottrazione è del portale ed è etichettata come tale. Dice dove i soldi pubblici entrano e dove escono in un anno, non chi “mantiene” chi.`)}</p>
      <p><b>${escape(t`Come i CPT assegnano i soldi ai territori.`)}</b> ${escape(t`Le regole con cui entrate e spese, comprese quelle delle amministrazioni centrali, vengono attribuite a una regione sono nella guida metodologica del Sistema CPT.`)} <a href="${escape(accounts.source.methodUrl)}" target="_blank" rel="noreferrer">${escape(t`Sistema CPT`)} ↗</a></p>
      <p><b>${escape(t`Valori come pubblicati.`)}</b> ${escape(t`Milioni di euro dell’anno, senza correzione per l’inflazione; qui li mostriamo in miliardi con un decimale. Trento e Bolzano sono due territori separati, come nella fonte.`)}</p>
      <p><b>${escape(t`Niente percentuali sul residuo.`)}</b> ${escape(t`Cambia segno da regione a regione: un rapporto tra un più e un meno non dice nulla.`)}</p>
      <p>${escape(t`Dati acquisiti il ${date(accounts.source.retrievedAt)}.`)} ${escape(t`Licenza ${accounts.source.license.name}: riutilizzo libero citando la fonte.`)} <a href="${escape(accounts.source.license.termsUrl)}" target="_blank" rel="noreferrer">${escape(t`Note legali della fonte`)} ↗</a></p>`;
  }

  function render() {
    root.querySelectorAll("[data-question]").forEach(button => button.setAttribute("aria-selected", String(button.dataset.question === state.question)));
    if (state.question === "tempo") renderHistory();
    else if (state.question === "stato" && stateSpending) renderStateSpending();
    else renderResidual();
  }

  el("[data-deck]").addEventListener("click", event => {
    const button = event.target.closest("[data-question]");
    if (!button) return;
    state.question = button.dataset.question;
    render();
  });
  el("[data-controls]").addEventListener("change", event => {
    const control = event.target.dataset.control;
    if (!control) return;
    state[control] = ["year", "stateYear"].includes(control) ? Number(event.target.value) : event.target.value;
    render();
    el(`[data-control="${control}"]`)?.focus();
  });
  el("[data-controls]").addEventListener("click", event => {
    if (!event.target.closest("[data-back]")) return;
    state.question = "residuo";
    render();
    el('[data-question="residuo"]').focus();
  });
  chart?.on("click", params => {
    if (state.question !== "residuo") return;
    const name = params.componentType === "yAxis" ? params.value : params.name;
    const region = accounts.regions.find(item => shortName(item.name) === name);
    if (!region) return;
    state.region = region.code;
    state.question = "tempo";
    render();
    root.querySelector(".regions-playground").scrollIntoView({ block: "start", behavior: "smooth" });
  });
  // Nella vista storica basta toccare un punto qualsiasi del grafico: l'anno si
  // ricava dalla posizione orizzontale.
  chart?.getZr().on("click", event => {
    if (state.question !== "tempo") return;
    const point = chart.convertFromPixel({ seriesIndex: 0 }, [event.offsetX, event.offsetY]);
    if (!point) return;
    const index = Math.round(point[0]);
    if (index < 0 || index >= years.length || years[index] === state.year) return;
    state.year = years[index];
    render();
  });
  const resize = new ResizeObserver(() => { chart?.resize(); });
  resize.observe(root);
  let lastCompact = compact();
  window.addEventListener("resize", () => { if (compact() !== lastCompact) { lastCompact = compact(); render(); } });

  renderMethod();
  render();
  return () => { resize.disconnect(); chart?.dispose(); };
}
