// Pagina "Regioni": il residuo fiscale di ogni regione (entrate meno spese
// pubbliche, dai Conti Pubblici Territoriali) e, se disponibile, la spesa dello
// Stato per regione pubblicata da BDAP. Montato da app.js su [data-regions].
// Regola della pagina: i valori sono quelli pubblicati; il residuo è l'unica
// grandezza calcolata qui e ogni scheda lo dice.

const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

// SURFACE è il fondo della scheda: serve da alone dietro le etichette scritte sopra
// una linea o una barra, altrimenti il tratto del grafico taglia le cifre.
// I colori arrivano tutti da theme.js, che li legge una volta sola dal blocco :root di
// styles.css: qui restano solo i nomi brevi con cui li usa il grafico.
import { THEME } from "./theme.ts";
const GREEN = THEME.green,
  RED = THEME.italyRed,
  TEAL = THEME.teal,
  INK = THEME.ink,
  AXIS = THEME.axisText,
  GRID = THEME.grid,
  DARK = THEME.greenDark,
  SURFACE = THEME.card;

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
    .map(region => ({
      code: region.code,
      name: region.name,
      revenue: region.revenue.total[index],
      spending: region.spending.total[index],
      residual: residual(region, index)
    }))
    .sort((a, b) => b.residual - a.residual || a.name.localeCompare(b.name, "it"));
}

// I nomi dei territori come pubblicati (BDAP li scrive in maiuscolo, con la
// versione bilingue dopo la barra): riscritti per la lettura, l'originale resta
// nella tabella.
export function displayTerritory(name) {
  const base = name.split("/")[0].trim().toLowerCase();
  return base
    .replace(/(^|[\s'-])(\p{L})/gu, (match, before, letter) => before + letter.toUpperCase())
    .replace(/ D'/g, " d'")
    .replace(/-Alto/, "-Alto");
}

// Massimo dell'asse arrotondato per eccesso al primo passo leggibile: lasciato a
// ECharts, un massimo di 20.394 diventa 25.000 e un quinto del grafico resta vuoto.
export function niceMax(value) {
  if (!(value > 0)) return undefined;
  const step = Math.pow(10, Math.floor(Math.log10(value)) - 1);
  return Number((Math.ceil(value / step) * step).toPrecision(12));
}

export function mountRegionsExplorer(root, { accounts, stateSpending = null, inflation = null }, { t, locale }) {
  const years = accounts.years;
  const state = {
    question: "residuo",
    year: years.at(-1),
    region: "03",
    show: "residuo",
    measure: "perCapita",
    stateYear: stateSpending?.years.at(-1) ?? null
  };
  const byCode = Object.fromEntries(accounts.regions.map(region => [region.code, region]));
  const compact = () => window.innerWidth < 600;
  // Etichette dell'asse: il nome ufficiale resta nel selettore, nella tabella e
  // nei riquadri; qui basta che stia nella colonna. Le stesse abbreviazioni valgono
  // per tutti e due i grafici a barre, altrimenti la stessa regione ha due nomi.
  const shortName = name => {
    const base = name.replace("Provincia Autonoma di ", compact() ? "Prov. aut. " : "Prov. aut. di ");
    return compact() ? base.replace(/Friuli[ -]Venezia Giulia/, "Friuli V. G.").replace("Trentino-Alto Adige", "Trentino-A. A.") : base;
  };

  const number = (value, decimals = 1, signed = false) =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, signDisplay: signed ? "exceptZero" : "auto" }).format(
      value
    );
  // Intl in italiano non separa le migliaia sotto le cinque cifre ("5000" ma "10.000"):
  // sullo stesso asse i due formati sembrano due unità diverse.
  const grouped = (value, decimals = 0) =>
    new Intl.NumberFormat(locale, { useGrouping: "always", minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
  const billions = value => value / 1000;
  const mld = (value, signed = false) => `${number(billions(value), 1, signed)} ${t`mld €`}`;
  const date = value => new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(value));

  const questions = [
    { id: "residuo", title: t`Chi versa più di quanto riceve?`, hint: t`Residuo fiscale, tutte le regioni` },
    { id: "tempo", title: t`Com’è cambiato dal ${years[0]}?`, hint: t`Una regione alla volta` },
    // Il pulsante ripete la domanda del titolo della scena: la misura la sceglie il
    // lettore dal menu, quindi non può stare nel testo del pulsante.
    ...(stateSpending ? [{ id: "stato", title: t`Quanto spende lo Stato in ogni regione?`, hint: t`Solo bilancio dello Stato, dati BDAP` }] : [])
  ];

  root.innerHTML = `
    <div class="question-deck" role="tablist" aria-label="${escape(t`Domande sulle regioni`)}" data-deck>
      ${questions.map(question => `<button type="button" class="question-card" role="tab" id="regions-tab-${question.id}" aria-controls="regions-panel" data-question="${question.id}" aria-selected="false"><span><b>${escape(question.title)}</b><small>${escape(question.hint)}</small></span></button>`).join("")}
    </div>
    <article class="analysis-playground regions-playground" id="regions-panel" role="tabpanel" aria-live="polite">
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
  if (!chart) {
    chartNode.hidden = true;
    el("[data-table-details]").open = true;
  }

  const select = (label, control, options, value) =>
    `<label><span>${escape(label)}</span><select data-control="${control}">${options.map(option => `<option value="${escape(option.value)}"${String(option.value) === String(value) ? " selected" : ""}>${escape(option.label)}</option>`).join("")}</select></label>`;
  const yearOptions = [...years].reverse().map(year => ({ value: year, label: String(year) }));
  const regionOptions = [...accounts.regions].sort((a, b) => a.name.localeCompare(b.name, locale)).map(region => ({ value: region.code, label: region.name }));
  // Pastiglia di colore accanto alla parola: il testo non indossa mai il colore del
  // dato, una tinta pensata per una linea da 2,5px non regge il contrasto come testo.
  const key = (color, text) => `<span class="regions-key"><i style="background:${color}"></i>${escape(text)}</span>`;

  const head = (numberText, title, lead, controls) => {
    el("[data-number]").textContent = numberText;
    el("[data-title]").textContent = title;
    el("[data-lead]").textContent = lead;
    el("[data-controls]").innerHTML = controls;
  };
  const readout = items => {
    el("[data-readout]").innerHTML = items
      .map(
        item =>
          `<div><span>${escape(item.label)}</span><b class="${item.tone ?? ""}">${escape(item.value)}</b>${item.note ? `<small>${escape(item.note)}</small>` : ""}</div>`
      )
      .join("");
  };
  const tone = value => (value > 0 ? "pos" : value < 0 ? "neg" : "");
  const table = (caption, columns, rows) =>
    `<table class="europe-table"><caption>${escape(caption)}</caption><thead><tr>${columns.map(column => `<th scope="col">${escape(column)}</th>`).join("")}</tr></thead><tbody>${rows.map(cells => `<tr>${cells.map((cell, index) => (index === 0 ? `<th scope="row">${cell}</th>` : `<td>${escape(cell)}</td>`)).join("")}</tr>`).join("")}</tbody></table>`;

  const cptBoundary = t`Il residuo è una differenza calcolata dal portale: i Conti Pubblici Territoriali pubblicano entrate e spese di Stato, Regioni, Comuni ed enti di previdenza (settore PA consolidato), non il residuo. Restano fuori le imprese pubbliche. Niente percentuali: il segno cambia da regione a regione.`;
  const cptSource = `${escape(t`Fonte: Conti Pubblici Territoriali (CPT), Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione. Tavole ${accounts.source.datasets.map(dataset => dataset.code).join(" e ")}, settore PA consolidato, milioni di euro dell’anno, serie dal ${years[0]} al ${years.at(-1)}, acquisite il ${date(accounts.source.retrievedAt)}.`)} <b>${escape(t`Residuo = entrate meno spese: calcolo del portale.`)}</b> <a href="${escape(accounts.source.catalogUrl)}" target="_blank" rel="noreferrer">${escape(t`Catalogo open CPT`)} ↗</a>`;

  // I valori sono in euro dell'anno: su ventiquattro anni l'inflazione è più grande
  // della variazione mostrata, quindi la salita della curva non è tutta residuo.
  // L'indice ISTAT del portale parte dal 2003, la serie CPT dal 2000: la frase copre
  // solo gli anni coperti dall'indice e lo dice.
  const inflationSentence = () => {
    const index = inflation?.index;
    const from = Math.max(Number(inflation?.startYear ?? NaN), years[0]);
    const to = years.at(-1);
    if (!index || !index[from] || !index[to]) return t`Miliardi di euro dell’anno, come pubblicati.`;
    const rise = Math.round((index[to] / index[from] - 1) * 100);
    return t`Miliardi di euro dell’anno, come pubblicati: dal ${from} al ${to} i prezzi sono saliti di circa il ${rise}%, quindi una parte della salita è aumento dei prezzi. Confronto con l’indice ISTAT dei prezzi al consumo, calcolo del portale.`;
  };

  const baseGrid = tall => ({ left: compact() ? 122 : 176, right: compact() ? 50 : 62, top: tall ? 8 : 30, bottom: 30 });
  const tooltipStyle = { backgroundColor: DARK, borderWidth: 0, textStyle: { color: THEME.white, fontSize: 12 }, confine: true };

  // L'attacco della pagina è un fatto, non una definizione: appena i dati arrivano
  // sostituiamo il testo di riserva con la risposta per l'anno scelto, come su Europa.
  function renderLead() {
    const lead = document.querySelector("[data-regions-lead]");
    if (!lead) return;
    const rows = rankByResidual(accounts, state.year);
    if (!rows.length) return;
    const positive = rows.filter(row => row.residual > 0).length,
      total = rows.length;
    const top = rows[0],
      bottom = rows.at(-1);
    const count =
      positive === 1
        ? t`Nel ${state.year} un territorio su ${total} ha versato più di quanto ha ricevuto.`
        : t`Nel ${state.year} ${positive} territori su ${total} hanno versato più di quanto hanno ricevuto.`;
    const ends =
      bottom.residual < 0
        ? t`In cima ${top.name}: ${number(billions(top.residual), 1)} miliardi in più. In fondo ${bottom.name}: ${number(Math.abs(billions(bottom.residual)), 1)} miliardi in meno.`
        : t`In cima ${top.name}: ${number(billions(top.residual), 1)} miliardi in più.`;
    lead.textContent = `${count} ${ends} ${t`La differenza fra quanto un territorio versa e quanto riceve si chiama residuo fiscale: è un calcolo del portale sui Conti Pubblici Territoriali della Presidenza del Consiglio.`}`;
  }

  function renderResidual() {
    const year = state.year;
    const rows = rankByResidual(accounts, year);
    const ascending = [...rows].reverse();
    const positive = rows.filter(row => row.residual > 0).length;
    const values = ascending.map(row => Number(billions(row.residual).toFixed(2)));
    head(
      t`Domanda 1 di ${questions.length} · Conti Pubblici Territoriali`,
      t`Residuo fiscale: chi versa più di quanto riceve?`,
      // Come nella domanda 3: in valore assoluto la classifica è in buona parte una
      // classifica per numero di abitanti, e va detto qui, non solo là.
      t`Entrate meno spese pubbliche in ogni territorio nel ${year}, in miliardi di euro. Sono importi totali: i territori con più abitanti stanno in cima e in fondo anche per questo.`,
      select(t`Anno`, "year", yearOptions, year)
    );
    el("[data-hint]").innerHTML =
      `<b>${escape(t`Tocca una regione`)}</b> ${escape(t`per vedere com’è cambiata dal ${years[0]}.`)} ${key(GREEN, t`versa più di quanto riceve`)} ${key(RED, t`riceve più di quanto versa`)}`;
    chartNode.className = "regions-chart tall";
    chartNode.setAttribute("aria-label", t`Residuo fiscale per territorio nel ${year}. I valori sono nella tabella.`);
    chart?.resize();
    chart?.setOption(
      {
        animationDuration: 300,
        grid: baseGrid(true),
        tooltip: {
          ...tooltipStyle,
          trigger: "item",
          formatter: params =>
            `<b>${escape(ascending[params.dataIndex].name)}</b> · ${year}<br>${escape(t`Residuo`)}: ${escape(mld(ascending[params.dataIndex].residual, true))}`
        },
        xAxis: {
          type: "value",
          splitNumber: compact() ? 3 : 6,
          axisLabel: { color: AXIS, fontSize: 11, hideOverlap: true, formatter: value => number(value, 0, true) },
          splitLine: { lineStyle: { color: GRID } },
          axisLine: { show: false },
          axisTick: { show: false }
        },
        yAxis: [
          {
            type: "category",
            data: ascending.map(row => shortName(row.name)),
            triggerEvent: true,
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: { color: INK, fontSize: compact() ? 11 : 12.5, fontWeight: 600, width: compact() ? 116 : 168, overflow: "truncate" }
          },
          // Colonna dei valori a destra invece dell'etichetta appesa alla punta: su una
          // barra negativa "destra" è l'estremo dello zero, quindi tutti i numeri negativi
          // finivano incolonnati dal lato positivo, staccati dalla propria barra.
          {
            type: "category",
            position: "right",
            data: ascending.map(row => shortName(row.name)),
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: { color: INK, fontSize: compact() ? 10.5 : 12, fontWeight: 700, formatter: (value, index) => number(values[index], 1, true) }
          }
        ],
        series: [
          {
            type: "bar",
            yAxisIndex: 0,
            barWidth: compact() ? 18 : 22,
            cursor: "pointer",
            // Tredici barre su ventuno sono larghe fra 1 e 3 pixel: la traccia di fondo dà a
            // ogni riga un corpo visibile e il clic sulla riga (non solo sulla barra) apre la regione.
            showBackground: true,
            backgroundStyle: { color: THEME.trackFill },
            data: ascending.map(row => ({
              value: Number(billions(row.residual).toFixed(2)),
              itemStyle: { color: row.residual >= 0 ? GREEN : RED, borderRadius: row.residual >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] }
            })),
            // Lo zero e’ una linea di struttura, non un dato incerto: senza type ECharts la disegna
            // tratteggiata, e il tratteggio nel sito significa gia’ altro.
            markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: INK, width: 1, type: "solid" }, data: [{ xAxis: 0 }] }
          }
        ]
      },
      true
    );
    const top = rows[0],
      bottom = rows.at(-1);
    readout([
      // La fonte pubblica ventuno voci: diciannove regioni più Trento e Bolzano. Le
      // regioni italiane sono venti, quindi la tessera dice "territori", non "regioni".
      {
        label: t`Territori che versano più di quanto ricevono`,
        value: t`${positive} su ${rows.length}`,
        note: t`nel ${year}: 19 regioni più Trento e Bolzano`
      },
      { label: t`Residuo più alto`, value: mld(top.residual, true), tone: tone(top.residual), note: top.name },
      { label: t`Residuo più basso`, value: mld(bottom.residual, true), tone: tone(bottom.residual), note: bottom.name }
    ]);
    el("[data-table]").innerHTML = table(
      t`Residuo fiscale per territorio nel ${year}, miliardi di euro`,
      [t`Territorio`, t`Entrate`, t`Spese`, t`Residuo (calcolo del portale)`],
      rows.map(row => [escape(row.name), mld(row.revenue), mld(row.spending), mld(row.residual, true)])
    );
    el("[data-boundary]").textContent = cptBoundary;
    el("[data-source]").innerHTML = cptSource;
  }

  function renderHistory() {
    const region = byCode[state.region];
    const year = state.year;
    const index = years.indexOf(year);
    const last = years.length - 1;
    const residuals = years.map((_, k) => Number(billions(residual(region, k)).toFixed(2)));
    const revenue = years.map((_, k) => Number(billions(region.revenue.total[k]).toFixed(2)));
    const spending = years.map((_, k) => Number(billions(region.spending.total[k]).toFixed(2)));
    const flows = state.show === "flussi";
    head(
      t`Domanda 2 di ${questions.length} · Conti Pubblici Territoriali`,
      t`${region.name}: com’è cambiato dal ${years[0]}?`,
      `${t`Scegli l’anno dal menu Anno o toccalo sul grafico: i riquadri seguono.`} ${inflationSentence()}`,
      `<button type="button" class="regions-back" data-back>← ${escape(t`Tutte le regioni`)}</button>` +
        select(t`Regione`, "region", regionOptions, region.code) +
        // Senza questo menu l'anno si cambia solo toccando il grafico, dove a 390px un anno
        // è largo circa 12px: da tastiera era irraggiungibile e col dito si sbagliava.
        select(t`Anno`, "year", yearOptions, year) +
        select(
          t`Mostra`,
          "show",
          [
            { value: "residuo", label: t`Residuo` },
            { value: "flussi", label: t`Entrate e spese` }
          ],
          state.show
        )
    );
    el("[data-hint]").innerHTML = flows
      ? `${escape(t`Entrate e spese pubbliche nella regione, anno per anno.`)} ${key(GREEN, t`entrate`)} ${key(TEAL, t`spese`)}`
      : `${escape(t`Residuo fiscale anno per anno.`)} ${key(GREEN, t`versa più di quanto riceve`)} ${key(RED, t`riceve più di quanto versa`)}. ${escape(t`Il ${year} è evidenziato.`)}`;
    chartNode.className = "regions-chart";
    chartNode.setAttribute(
      "aria-label",
      flows
        ? t`${region.name}: entrate e spese pubbliche dal ${years[0]} al ${years.at(-1)}. I valori sono nella tabella.`
        : t`${region.name}: residuo fiscale dal ${years[0]} al ${years.at(-1)}. I valori sono nella tabella.`
    );
    // L'etichetta del punto attivo non deve mai finire sul segmento che entra nel punto:
    // sull'ultimo anno non c'è segmento a destra, prima si guarda l'anno precedente.
    const activeLabel = (data, formatter) => ({
      show: true,
      position: index === last ? "right" : index > 0 && data[index - 1] > data[index] ? "bottom" : "top",
      distance: 8,
      color: INK,
      fontWeight: 800,
      fontSize: 12,
      formatter,
      // Alone del colore della scheda: senza, la linea passa dentro le cifre e del "+"
      // resta visibile solo il trattino, cioè il segno si legge rovesciato.
      textBorderColor: SURFACE,
      textBorderWidth: 3
    });
    const marker = (data, color, above) => ({
      data: [
        {
          coord: [index, data[index]],
          symbol: "circle",
          symbolSize: 12,
          itemStyle: { color, borderColor: SURFACE, borderWidth: 2 },
          label: { ...activeLabel(data, number(data[index], 1)), position: above ? "top" : "bottom" }
        }
      ]
    });
    const zeroLine = { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: INK, width: 1, type: "solid" }, data: [{ yAxis: 0 }] };
    const series = flows
      ? // Niente endLabel: ECharts non gestisce le collisioni fra etichette di fine linea di
        // serie diverse e per quattro regioni (Piemonte, Bolzano, Marche, Umbria) le due
        // finivano una dentro l'altra. Il numero sta sull'anno scelto, come nella vista Residuo.
        [
          {
            name: t`Entrate`,
            type: "line",
            data: revenue,
            symbol: "circle",
            symbolSize: 8,
            showSymbol: false,
            lineStyle: { color: GREEN, width: 2.5 },
            itemStyle: { color: GREEN },
            emphasis: { focus: "none" },
            markPoint: marker(revenue, GREEN, revenue[index] >= spending[index])
          },
          {
            name: t`Spese`,
            type: "line",
            data: spending,
            symbol: "circle",
            symbolSize: 8,
            showSymbol: false,
            lineStyle: { color: TEAL, width: 2.5 },
            itemStyle: { color: TEAL },
            emphasis: { focus: "none" },
            markPoint: marker(spending, TEAL, spending[index] > revenue[index])
          }
        ]
      : // Verde sopra lo zero, rosso sotto: la domanda 1 insegna quel codice colore una
        // schermata prima, e qui una curva tutta negativa era verde. Il visualMap piecewise
        // di ECharts va in errore in questa build, quindi il segno lo portano due aree mute
        // ritagliate a zero e la linea resta il tratto neutro che porta punto e tooltip.
        [
          {
            name: t`Residuo`,
            type: "line",
            data: residuals,
            symbol: "circle",
            symbolSize: 7,
            showSymbol: false,
            cursor: "pointer",
            z: 3,
            lineStyle: { color: INK, width: 2 },
            itemStyle: { color: INK },
            emphasis: { focus: "none" },
            markPoint: {
              data: [
                {
                  coord: [index, residuals[index]],
                  symbol: "circle",
                  symbolSize: 12,
                  itemStyle: { color: INK, borderColor: SURFACE, borderWidth: 2 },
                  label: activeLabel(residuals, compact() ? number(residuals[index], 1, true) : `${number(residuals[index], 1, true)} ${t`mld`}`)
                }
              ]
            },
            markLine: zeroLine
          },
          {
            type: "line",
            data: residuals.map(value => Math.max(value, 0)),
            silent: true,
            symbol: "none",
            z: 1,
            lineStyle: { opacity: 0 },
            areaStyle: { color: THEME.greenFill, origin: 0 }
          },
          {
            type: "line",
            data: residuals.map(value => Math.min(value, 0)),
            silent: true,
            symbol: "none",
            z: 1,
            lineStyle: { opacity: 0 },
            areaStyle: { color: THEME.redFill, origin: 0 }
          }
        ];
    chart?.resize();
    chart?.setOption(
      {
        animationDuration: 300,
        // Spazio a destra per l'etichetta del punto attivo quando cade sull'ultimo anno,
        // in tutte e due le viste: prima la vista flussi ne prendeva 96px su 341 per le
        // etichette di fine linea e la vista residuo appena 16, e il numero usciva dal bordo.
        grid: { left: compact() ? 46 : 58, right: compact() ? 48 : 74, top: 30, bottom: 30 },
        legend: flows
          ? { top: 0, right: 0, icon: "roundRect", itemWidth: 14, itemHeight: 6, textStyle: { color: INK, fontWeight: 600 }, data: [t`Entrate`, t`Spese`] }
          : undefined,
        tooltip: {
          ...tooltipStyle,
          trigger: "axis",
          axisPointer: { type: "line", lineStyle: { color: INK, width: 1 } },
          formatter: params => {
            const k = params[0].dataIndex;
            return `<b>${escape(region.name)}</b> · ${years[k]}<br>${escape(t`Entrate`)} ${escape(number(revenue[k]))} ${escape(t`mld €`)} · ${escape(t`Spese`)} ${escape(number(spending[k]))} ${escape(t`mld €`)}<br>${escape(t`Residuo`)} ${escape(number(residuals[k], 1, true))} ${escape(t`mld €`)}`;
          }
        },
        // L'ultimo anno è l'informazione più cercata di una serie storica ed era l'unica che
        // l'asse non diceva: la tacca finale resta sempre, la penultima salta se è troppo vicina.
        xAxis: {
          type: "category",
          data: years,
          boundaryGap: false,
          axisLabel: {
            color: AXIS,
            fontSize: 11,
            interval: index => {
              const step = compact() ? 6 : 3;
              return index === last || (index % step === 0 && last - index >= step / 2);
            }
          },
          axisLine: { lineStyle: { color: THEME.hairline } },
          axisTick: { show: false }
        },
        yAxis: {
          type: "value",
          scale: flows,
          name: t`mld €`,
          nameLocation: "end",
          nameGap: 8,
          nameTextStyle: { color: AXIS, fontSize: 10, align: "left" },
          axisLabel: { color: AXIS, fontSize: 11, formatter: value => number(value, 0) },
          splitLine: { lineStyle: { color: GRID } },
          axisLine: { show: false }
        },
        series
      },
      true
    );
    const value = residual(region, index);
    readout([
      { label: t`Entrate pubbliche nella regione`, value: mld(region.revenue.total[index]), note: t`${year}, settore PA consolidato` },
      { label: t`Spese pubbliche nella regione`, value: mld(region.spending.total[index]), note: t`${year}, settore PA consolidato` },
      {
        label: t`Residuo fiscale (calcolo del portale)`,
        value: mld(value, true),
        tone: tone(value),
        note: value >= 0 ? t`versa più di quanto riceve` : t`riceve più di quanto versa`
      }
    ]);
    el("[data-table]").innerHTML = table(
      t`${region.name}: entrate, spese e residuo per anno, miliardi di euro`,
      [t`Anno`, t`Entrate`, t`Spese`, t`Residuo (calcolo del portale)`],
      [...years].reverse().map(item => {
        const k = years.indexOf(item);
        return [String(item), mld(region.revenue.total[k]), mld(region.spending.total[k]), mld(residual(region, k), true)];
      })
    );
    el("[data-boundary]").textContent = cptBoundary;
    el("[data-source]").innerHTML = cptSource;
  }

  function renderStateSpending() {
    const snapshot = stateSpending;
    const year = state.stateYear;
    const measure = state.measure;
    const unit = { perCapita: t`€ per abitante`, total: t`mld €`, gdpShare: t`% del PIL regionale` }[measure];
    const convert = value => (measure === "total" ? billions(value) : value);
    const format = value => (measure === "perCapita" ? grouped(value, 0) : number(value, 1));
    const rows = snapshot.territories
      .filter(territory => territory.kind === "region" && Number.isFinite(territory.values[measure]?.[year]))
      .map(territory => ({ name: displayTerritory(territory.name), official: territory.name, value: convert(territory.values[measure][year]) }))
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, locale));
    const italy = snapshot.territories.find(territory => territory.kind === "country");
    const italyValue = Number.isFinite(italy?.values[measure]?.[year]) ? convert(italy.values[measure][year]) : null;
    const dataset = snapshot.source.datasets.find(item => item.year === year);
    const ascending = [...rows].reverse();
    head(
      t`Domanda 3 di ${questions.length} · BDAP, Spesa Statale Regionalizzata`,
      t`Quanto spende lo Stato in ogni regione?`,
      t`Spesa del bilancio dello Stato attribuita a ogni regione nel ${year}, come pubblicata da BDAP. Non è la spesa pubblica totale: mancano Regioni, Comuni e previdenza.`,
      select(
        t`Misura`,
        "measure",
        [
          { value: "perCapita", label: t`Per abitante` },
          { value: "total", label: t`Totale, miliardi` },
          { value: "gdpShare", label: t`In % del PIL regionale` }
        ],
        measure
      ) +
        select(
          t`Anno`,
          "stateYear",
          [...snapshot.years].reverse().map(item => ({ value: item, label: String(item) })),
          year
        )
    );
    // L'avvertenza sul perimetro stava nel piè di scheda, il testo più piccolo della
    // pagina, mentre i due grafici a barre si somigliano abbastanza da invitare al
    // confronto: qui sta dove guarda l'occhio, sopra il grafico.
    const warning = `<b class="regions-alert">${escape(t`Attenzione: qui c’è solo il bilancio dello Stato, non la spesa pubblica totale delle prime due domande: i due grafici non si confrontano.`)}</b>`;
    el("[data-hint]").innerHTML =
      measure === "total"
        ? `${warning} ${escape(t`Totale in miliardi: le regioni grandi spendono di più perché hanno più abitanti.`)}`
        : italyValue === null
          ? warning
          : `${warning} ${escape(t`La linea grigia tratteggiata segna il valore Italia.`)}`;
    chartNode.className = "regions-chart tall";
    chartNode.setAttribute("aria-label", t`Spesa dello Stato per regione nel ${year}, ${unit}. I valori sono nella tabella.`);
    const axisMax = niceMax(Math.max(rows[0].value, italyValue ?? 0));
    chart?.resize();
    chart?.setOption(
      {
        animationDuration: 300,
        grid: { ...baseGrid(true), top: 34, right: compact() ? 56 : 70 },
        tooltip: {
          ...tooltipStyle,
          trigger: "item",
          formatter: params => `<b>${escape(ascending[params.dataIndex].name)}</b> · ${year}<br>${escape(format(params.value))} ${escape(unit)}`
        },
        // Massimo esplicito: con l'arrotondamento automatico l'asse arrivava a 25.000 con un
        // massimo di 20.394 e un quinto della zona di disegno restava vuoto.
        xAxis: {
          type: "value",
          min: 0,
          max: axisMax,
          splitNumber: compact() ? 3 : 5,
          axisLabel: { color: AXIS, fontSize: 11, hideOverlap: true, formatter: value => (measure === "perCapita" ? grouped(value, 0) : format(value)) },
          splitLine: { lineStyle: { color: GRID } },
          axisLine: { show: false },
          axisTick: { show: false }
        },
        yAxis: [
          {
            type: "category",
            data: ascending.map(row => shortName(row.name)),
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: { color: INK, fontSize: compact() ? 11 : 12.5, fontWeight: 600, width: compact() ? 116 : 168, overflow: "truncate" }
          },
          // Come nella domanda 1: i valori in colonna, così la linea Italia non attraversa
          // più le cifre delle regioni vicine alla media, che sono quelle che contano.
          {
            type: "category",
            position: "right",
            data: ascending.map(row => shortName(row.name)),
            axisTick: { show: false },
            axisLine: { show: false },
            axisLabel: { color: INK, fontSize: compact() ? 10.5 : 12, fontWeight: 700, formatter: (value, index) => format(ascending[index].value) }
          }
        ],
        series: [
          {
            type: "bar",
            yAxisIndex: 0,
            barWidth: compact() ? 18 : 22,
            data: ascending.map(row => Number(row.value.toFixed(2))),
            itemStyle: { color: GREEN, borderRadius: [0, 4, 4, 0] },
            showBackground: true,
            backgroundStyle: { color: THEME.trackFill },
            // Il tratteggio qui e’ voluto e dichiarato: e’ un riferimento (il valore Italia), non una
            // linea di struttura. Grigio e non rosso: nella domanda 1 il rosso è il segno del dato
            // ("riceve più di quanto versa") e riusarlo qui fa leggere l'Italia come una soglia negativa.
            markLine:
              italyValue === null || measure === "total"
                ? undefined
                : {
                    silent: true,
                    symbol: "none",
                    lineStyle: { color: AXIS, width: 1.5, type: "dashed" },
                    label: {
                      position: "end",
                      color: INK,
                      fontWeight: 800,
                      fontSize: 11,
                      textBorderColor: SURFACE,
                      textBorderWidth: 3,
                      formatter: `${t`Italia`} ${format(italyValue)}`
                    },
                    data: [{ xAxis: Number(italyValue.toFixed(2)) }]
                  }
          }
        ]
      },
      true
    );
    readout([
      { label: t`Italia`, value: italyValue === null ? t`Non disponibile` : `${format(italyValue)} ${unit}`, note: t`${year}, bilancio dello Stato` },
      { label: t`Valore più alto`, value: `${format(rows[0].value)} ${unit}`, note: rows[0].name },
      { label: t`Valore più basso`, value: `${format(rows.at(-1).value)} ${unit}`, note: rows.at(-1).name }
    ]);
    el("[data-table]").innerHTML = table(
      t`Spesa dello Stato per regione nel ${year}, ${unit}`,
      [t`Regione (nome come pubblicato da BDAP)`, t`Valore`],
      rows.map(row => [`${escape(row.name)} <small>${escape(row.official)}</small>`, `${format(row.value)} ${unit}`])
    );
    el("[data-boundary]").textContent =
      t`Solo il bilancio dello Stato, quota attribuita alle regioni, al netto degli interessi sul debito: è quello che BDAP pubblica come Spesa Statale Regionalizzata. Perimetro diverso dai Conti Pubblici Territoriali delle altre due domande: i due grafici non si sommano e non si confrontano tra loro. Trentino-Alto Adige è pubblicato come una sola voce.`;
    el("[data-source]").innerHTML =
      `${escape(t`Fonte: BDAP (MEF), Spesa Statale Regionalizzata, tavola “Territorio destinatario finale della spesa consolidata”, anno ${year}.`)} ${dataset?.observedAt ? escape(t`Dati osservati dalla fonte al ${date(dataset.observedAt)}.`) : ""} ${dataset ? `<a href="${escape(dataset.url)}" target="_blank" rel="noreferrer">${escape(t`Tavola BDAP`)} ↗</a>` : ""}`;
  }

  function renderMethod() {
    el("[data-method]").innerHTML = `
      <p><b>${escape(t`Che cosa c’è dentro.`)}</b> ${escape(t`Entrate e spese di Stato, Regioni, Province, Comuni ed enti di previdenza: i Conti Pubblici Territoriali lo chiamano “settore Pubblica Amministrazione consolidato”. Restano fuori le imprese pubbliche (per esempio Ferrovie o Poste), che i CPT contano in un insieme più largo, il “settore pubblico allargato”, non usato qui.`)}</p>
      <p><b>${escape(t`Il residuo lo calcoliamo noi.`)}</b> ${escape(t`I CPT pubblicano le entrate e le spese di ogni regione; la sottrazione è del portale ed è etichettata come tale. Dice dove i soldi pubblici entrano e dove escono in un anno, non chi “mantiene” chi.`)}</p>
      <p><b>${escape(t`Come i CPT assegnano i soldi ai territori.`)}</b> ${escape(t`Le regole con cui entrate e spese, comprese quelle delle amministrazioni centrali, vengono attribuite a una regione sono nella guida metodologica del Sistema CPT.`)} <a href="${escape(accounts.source.methodUrl)}" target="_blank" rel="noreferrer">${escape(t`Sistema CPT`)} ↗</a></p>
      <p><b>${escape(t`Valori come pubblicati.`)}</b> ${escape(t`Milioni di euro dell’anno, senza correzione per l’inflazione; qui li mostriamo in miliardi con un decimale. Trento e Bolzano sono due territori separati, come nella fonte: le voci sono ventuno, cioè diciannove regioni più le due province autonome.`)}</p>
      <p><b>${escape(t`Niente percentuali sul residuo.`)}</b> ${escape(t`Cambia segno da regione a regione: un rapporto tra un più e un meno non dice nulla.`)}</p>
      <p>${escape(t`Dati acquisiti il ${date(accounts.source.retrievedAt)}.`)} ${escape(t`Licenza ${accounts.source.license.name}: riutilizzo libero citando la fonte.`)} <a href="${escape(accounts.source.license.termsUrl)}" target="_blank" rel="noreferrer">${escape(t`Note legali della fonte`)} ↗</a></p>`;
  }

  function render() {
    root.querySelectorAll("[data-question]").forEach(button => button.setAttribute("aria-selected", String(button.dataset.question === state.question)));
    el("#regions-panel").setAttribute("aria-labelledby", `regions-tab-${state.question}`);
    renderLead();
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

  function openRegion(region) {
    if (!region || state.question !== "residuo") return;
    state.region = region.code;
    state.question = "tempo";
    render();
    root.querySelector(".regions-playground").scrollIntoView({ block: "start", behavior: "smooth" });
  }
  // Il nome sull'asse sta fuori dalla griglia, quindi lo raccoglie l'evento di ECharts.
  chart?.on("click", params => {
    if (params.componentType !== "yAxis") return;
    openRegion(accounts.regions.find(item => shortName(item.name) === params.value));
  });
  // Dentro la griglia basta toccare un punto qualsiasi della riga (domanda 1) o della
  // colonna dell'anno (domanda 2): con barre da 1-3px e anni larghi 12px il bersaglio
  // esatto non è centrabile col dito. Fuori dalla griglia non succede niente, altrimenti
  // toccare la legenda della vista flussi cambierebbe l'anno.
  chart?.getZr().on("click", event => {
    const point = [event.offsetX, event.offsetY];
    if (!chart.containPixel({ gridIndex: 0 }, point)) return;
    const coords = chart.convertFromPixel({ seriesIndex: 0 }, point);
    if (!coords) return;
    if (state.question === "residuo") {
      const ascending = [...rankByResidual(accounts, state.year)].reverse();
      openRegion(byCode[ascending[Math.round(coords[1])]?.code]);
      return;
    }
    if (state.question !== "tempo") return;
    const index = Math.round(coords[0]);
    if (index < 0 || index >= years.length || years[index] === state.year) return;
    state.year = years[index];
    render();
  });
  const resize = new ResizeObserver(() => {
    chart?.resize();
  });
  resize.observe(root);
  let lastCompact = compact();
  window.addEventListener("resize", () => {
    if (compact() !== lastCompact) {
      lastCompact = compact();
      render();
    }
  });

  renderMethod();
  render();
  return () => {
    resize.disconnect();
    chart?.dispose();
  };
}
