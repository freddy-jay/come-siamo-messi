// Standalone design preview of the approved Italian mockup. This module is
// isolated from the production app and retains the frozen 2010-2025 sample.
import { must, mustBe, PortalError } from "./errors.ts";

interface MockupObservation {
  readonly year: number;
  readonly netWealth: number;
  readonly meanWealth: number;
  readonly medianWealth: number;
  readonly top10Share: number;
  readonly bottom50Share: number;
}

interface MockupState {
  page: "home" | "learn" | "data";
  step: 0 | 1 | 2;
  group: "top" | "middle" | "bottom";
  year: number;
  debtIncluded: boolean;
  theme: "system" | "light" | "dark";
  accent: "two" | "blue";
  radius: number;
}

interface MockupGroup {
  readonly key: MockupState["group"];
  readonly count: number;
  readonly label: string;
  readonly longLabel: string;
  readonly share: number;
  readonly color: string;
}

export function mountPathsMockup(root: HTMLElement): void {
  // Source: come-siamo-messi/public/data/wealth.json, retrieved 2026-08-11.
  // Each row: year, net wealth in euros, mean euros, median euros,
  // top-10 share percent, bottom-50 share percent. No synthetic observations.
  const wealthRows: readonly (readonly [number, number, number, number, number, number])[] = [
    [2010, 8932479767903, 374961, 200120, 52.1, 8.5],
    [2011, 8973764105702, 373180, 197186, 52, 8.3],
    [2012, 9117528142837, 375655, 193681, 53, 8],
    [2013, 9195481174773, 375397, 188035, 54.2, 7.7],
    [2014, 9226769567876, 373256, 181463, 55.1, 7.4],
    [2015, 9230943533554, 366987, 168340, 57.1, 7.1],
    [2016, 9109209982899, 356009, 156396, 58.2, 7],
    [2017, 9244387210732, 362498, 157828, 57.8, 7.1],
    [2018, 9029326226868, 355250, 159269, 56.2, 7.4],
    [2019, 9327192280884, 368203, 162651, 56.2, 7.5],
    [2020, 9508587457943, 376629, 165261, 55.5, 7.6],
    [2021, 9953022098956, 395721, 164882, 57.8, 7.5],
    [2022, 9928944198214, 396260, 167709, 58.2, 7.8],
    [2023, 10404787774030, 415251, 170541, 59.2, 7.5],
    [2024, 10800608931862, 431048, 173952, 59.7, 7.4],
    [2025, 11338804861343, 452527, 178112, 60.6, 7.2]
  ];
  const wealthSeries = wealthRows.map(([year, netWealth, meanWealth, medianWealth, top10Share, bottom50Share]) => ({
    year,
    netWealth,
    meanWealth,
    medianWealth,
    top10Share,
    bottom50Share
  }));
  const state: MockupState = { page: "home", step: 0, group: "top", year: 2025, debtIncluded: true, theme: "system", accent: "two", radius: 16 };
  const sourceLink =
    '<a href="https://www.bancaditalia.it/statistiche/tematiche/conti-patrimoniali/conti-distributivi/index.html" target="_blank" rel="noopener noreferrer">Banca d’Italia · Conti distributivi sulla ricchezza</a>';
  function element(id: string): HTMLElement {
    const result = root.querySelector(`#${id}`);
    return mustBe(result, HTMLElement, id);
  }
  function number(value: number, digits = 0): string {
    return new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  }
  function percent(value: number): string {
    return `${number(value, 1)}%`;
  }
  function currentWealth(): MockupObservation {
    const observation = wealthSeries.find(row => row.year === state.year);
    if (!observation) throw new PortalError(`Wealth year not present: ${state.year}`);
    return observation;
  }
  function groupsFor(observation: MockupObservation): readonly MockupGroup[] {
    return [
      { key: "top", count: 10, label: "Le 10 più ricche", longLabel: "Il 10% più ricco", share: observation.top10Share, color: "var(--csm-blue)" },
      {
        key: "middle",
        count: 40,
        label: "Le 40 al centro",
        longLabel: "Il 40% centrale",
        share: 100 - observation.top10Share - observation.bottom50Share,
        color: "var(--csm-middle)"
      },
      { key: "bottom", count: 50, label: "Le 50 meno ricche", longLabel: "Il 50% meno ricco", share: observation.bottom50Share, color: "var(--csm-low)" }
    ];
  }
  function renderLesson(): void {
    const observation = currentWealth();
    const groups = groupsFor(observation);
    root.querySelectorAll("[data-step]").forEach(button => {
      if (Number(button.getAttribute("data-step")) === state.step) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
    element("csm-step-count").textContent = `${state.step + 1} di 3`;
    const content = element("csm-lesson-content");
    if (state.step === 0) {
      content.innerHTML = `<h1>Chi possiede la ricchezza?</h1><p class="csm-lead">Nel ${state.year}, il 10% più ricco delle famiglie possiede il <strong>${percent(observation.top10Share)}</strong> del patrimonio netto.</p><div class="csm-stage"><h2>Immagina 100 famiglie, ordinate per ricchezza.</h2><div class="csm-families" id="csm-families" role="img"></div><div class="csm-group-buttons" aria-label="Confronta i gruppi di famiglie">${groups
        .map(group => `<button type="button" data-group="${group.key}" aria-pressed="${group.key === state.group}">${group.label}</button>`)
        .join(
          ""
        )}</div><p class="csm-readout" id="csm-group-readout" aria-live="polite"></p><div class="csm-track" aria-hidden="true"><span id="csm-group-share"></span></div><p class="csm-source">Elaborazione grafica: un quadratino rappresenta l’1% delle famiglie; la barra intera rappresenta tutto il patrimonio. La quota del gruppo centrale è calcolata per differenza.</p></div>`;
      renderGroup();
    } else if (state.step === 1) {
      content.innerHTML = `<h1>Che cosa conta come ricchezza?</h1><p class="csm-lead">Il patrimonio netto è quello che possiedi, <strong>tolti i debiti</strong>. Il reddito, invece, è ciò che ricevi in un periodo.</p><div class="csm-stage"><p class="csm-eyebrow">Un esempio con importi inventati</p><div class="csm-calculation"><div><span>Casa</span><strong>200.000 €</strong></div><div><span>Risparmi</span><strong>20.000 €</strong></div><div id="csm-example-debt"><span>Mutuo da restituire</span><strong>−80.000 €</strong></div><div class="csm-total"><span id="csm-example-label">Patrimonio netto</span><strong id="csm-example-total" aria-live="polite">140.000 €</strong></div></div><div class="csm-group-buttons" aria-label="Confronta beni e patrimonio netto"><button type="button" data-debt="false">Solo i beni</button><button type="button" data-debt="true">Tolti i debiti</button></div><p class="csm-source">Esempio didattico semplificato: non descrive una famiglia reale e non è un dato Banca d’Italia.</p></div>`;
      renderDebtExample();
    } else {
      const maximum = Math.max(observation.meanWealth, observation.medianWealth);
      content.innerHTML = `<h1>Quanto possiede la famiglia a metà?</h1><p class="csm-lead">Nel ${state.year} la mediana, il valore a metà dell’ordinamento, è <strong>${number(observation.medianWealth)} €</strong>. La media, il totale diviso per le famiglie, è più alta.</p><div class="csm-stage"><h2>Due modi di leggere gli stessi patrimoni</h2><div class="csm-summary-metric"><div class="csm-bar-label"><span>Mediana</span><strong>${number(observation.medianWealth)} €</strong></div><div class="csm-track" aria-hidden="true"><span style="width:${(observation.medianWealth / maximum) * 100}%;background:var(--csm-green)"></span></div><p>Il valore a metà dell’ordinamento delle famiglie.</p></div><div class="csm-summary-metric"><div class="csm-bar-label"><span>Media</span><strong>${number(observation.meanWealth)} €</strong></div><div class="csm-track" aria-hidden="true"><span style="width:${(observation.meanWealth / maximum) * 100}%"></span></div><p>La ricchezza totale divisa per il numero di famiglie.</p></div><p class="csm-readout">I patrimoni molto elevati spostano la media. Per questo è utile guardare anche la distribuzione.</p></div>`;
    }
    const nextStepLabels = ["Che cosa conta? →", "E la famiglia a metà? →", "Guarda tutti i dati →"] as const;
    element("csm-next-step").textContent = nextStepLabels[state.step];
    element("csm-lesson-source").innerHTML =
      state.step === 1
        ? "Gli importi di questo esempio sono inventati. Gli altri passaggi usano dati ufficiali."
        : `${sourceLink} · IV trimestre ${state.year} · Statistiche sperimentali. Valori monetari nominali.`;
  }
  function renderGroup(): void {
    const group = groupsFor(currentWealth()).find(item => item.key === state.group);
    if (!group) throw new PortalError(`Wealth group not present: ${state.group}`);
    element("csm-families").innerHTML = Array.from({ length: 100 }, (_, index) => {
      const active = state.group === "bottom" ? index < 50 : state.group === "middle" ? index >= 50 && index < 90 : index >= 90;
      return `<span class="csm-family" aria-hidden="true" data-active="${active}"${active ? ` style="background:${group.color}"` : ""}></span>`;
    }).join("");
    element("csm-families").setAttribute("aria-label", `${group.label}: ${group.count} famiglie su 100, con il ${percent(group.share)} del patrimonio netto.`);
    root.querySelectorAll("[data-group]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-group") === state.group));
    });
    element("csm-group-readout").innerHTML = `${group.label} possiedono il <strong>${percent(group.share)}</strong> del patrimonio.`;
    element("csm-group-share").style.width = `${group.share}%`;
    element("csm-group-share").style.background = group.color;
  }
  function renderDebtExample(): void {
    element("csm-example-debt").hidden = !state.debtIncluded;
    element("csm-example-total").textContent = `${number(state.debtIncluded ? 140000 : 220000)} €`;
    element("csm-example-label").textContent = state.debtIncluded ? "Patrimonio netto" : "Valore dei beni";
    root.querySelectorAll("[data-debt]").forEach(button => {
      button.setAttribute("aria-pressed", String((button.getAttribute("data-debt") === "true") === state.debtIncluded));
    });
  }
  function renderTrend(): void {
    if (state.page !== "data") return;
    const svg = mustBe(root.querySelector("#csm-trend"), SVGSVGElement, "csm-trend");
    const width = Math.round(svg.getBoundingClientRect().width);
    if (width < 100) return;
    const height = 195;
    const left = 32,
      right = width - 16,
      top = 16,
      bottom = 157;
    const maxShare = Math.ceil(Math.max(...wealthSeries.map(row => row.top10Share)) / 10) * 10;
    const firstYear = must(wealthSeries[0], "first preview year").year;
    const lastYear = must(wealthSeries[wealthSeries.length - 1], "last preview year").year;
    const x = (year: number): number => left + ((year - firstYear) / (lastYear - firstYear)) * (right - left);
    const y = (value: number): number => bottom - (value / maxShare) * (bottom - top);
    const path = wealthSeries.map((row, index) => `${index ? "L" : "M"}${x(row.year).toFixed(2)},${y(row.top10Share).toFixed(2)}`).join(" ");
    const observation = currentWealth();
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.innerHTML = `<title>Quota del patrimonio netto del 10% più ricco, Italia 2010–2025</title><desc>Dal 52,1% nel 2010 al 60,6% nel 2025. Dati Banca d’Italia, statistiche sperimentali.</desc>${[
      0,
      maxShare / 2,
      maxShare
    ]
      .map(
        value =>
          `<line x1="${left}" x2="${right}" y1="${y(value)}" y2="${y(value)}" stroke="var(--csm-line)"/><text x="${left - 8}" y="${y(value) + 4}" text-anchor="end">${value}</text>`
      )
      .join(
        ""
      )}<path d="${path} L${right},${bottom} L${left},${bottom} Z" fill="var(--csm-blue-soft)"/><path d="${path}" fill="none" stroke="var(--csm-blue)" stroke-width="2.5" stroke-linejoin="round"/>${wealthSeries.map(row => `<circle cx="${x(row.year)}" cy="${y(row.top10Share)}" r="2" fill="var(--csm-blue)"/>`).join("")}<line x1="${x(state.year)}" x2="${x(state.year)}" y1="${top}" y2="${bottom}" stroke="var(--csm-secondary)" stroke-dasharray="3 4"/><circle cx="${x(state.year)}" cy="${y(observation.top10Share)}" r="5" fill="var(--csm-blue)" stroke="var(--csm-surface)" stroke-width="2"/>${[
      2010, 2015, 2020, 2025
    ]
      .map(year => `<text x="${x(year)}" y="181" text-anchor="${year === 2010 ? "start" : year === 2025 ? "end" : "middle"}">${year}</text>`)
      .join("")}`;
    element("csm-trend-summary").textContent = `${state.year}: ${percent(observation.top10Share)} del patrimonio netto.`;
  }
  function renderData(): void {
    const observation = currentWealth();
    mustBe(element("csm-year"), HTMLSelectElement, "csm-year").value = String(state.year);
    element("csm-data-answer").innerHTML =
      `A fine ${state.year} il patrimonio netto totale è <strong>${number(observation.netWealth / 1e9, 1)} miliardi di euro</strong>.`;
    const metrics = [
      { label: "Patrimonio netto totale", value: number(observation.netWealth / 1e9, 1), note: "miliardi di euro, tolti i debiti" },
      { label: "Mediana per famiglia", value: `${number(observation.medianWealth)} €`, note: "il valore a metà dell’ordinamento" },
      { label: "Quota del 10% più ricco", value: percent(observation.top10Share), note: "del patrimonio netto totale" }
    ];
    element("csm-metrics").innerHTML = metrics
      .map(
        metric =>
          `<div class="csm-metric"><p class="csm-muted">${metric.label}</p><p class="csm-metric-value">${metric.value}</p><p class="csm-small">${metric.note}</p></div>`
      )
      .join("");
    element("csm-distribution").innerHTML = groupsFor(observation)
      .map(
        group =>
          `<div class="csm-distribution-row"><div class="csm-bar-label"><span>${group.longLabel}</span><strong>${percent(group.share)}</strong></div><div class="csm-track" aria-hidden="true"><span style="width:${group.share}%;background:${group.color}"></span></div></div>`
      )
      .join("");
    element("csm-table-body").innerHTML = [...wealthSeries]
      .reverse()
      .map(
        row =>
          `<tr data-selected="${row.year === state.year}"><td>${row.year}</td><td class="csm-table-extra">${number(row.netWealth / 1e9, 1)}</td><td>${number(row.medianWealth)}</td><td>${percent(row.top10Share)}</td><td class="csm-table-extra">${percent(row.bottom50Share)}</td></tr>`
      )
      .join("");
    renderTrend();
  }
  function render(): void {
    root.dataset["accent"] = state.accent;
    root.style.setProperty("--csm-radius", `${state.radius}px`);
    root.style.colorScheme = state.theme === "system" ? "inherit" : state.theme;
    root.ownerDocument.documentElement.style.colorScheme = state.theme === "system" ? "light dark" : state.theme;
    root.querySelectorAll("[data-year]").forEach(label => (label.textContent = String(state.year)));
    root.querySelectorAll("[data-top-share]").forEach(label => (label.textContent = percent(currentWealth().top10Share)));
    root.querySelectorAll("[data-share-bar]").forEach(bar => {
      if (bar instanceof HTMLElement) bar.style.width = `${currentWealth().top10Share}%`;
    });
    element("csm-home-chart").setAttribute(
      "aria-label",
      `Il 10% più ricco delle famiglie possiede il ${percent(currentWealth().top10Share)} della ricchezza netta nel ${state.year}.`
    );
    ["home", "learn", "data"].forEach(page => (element(`csm-${page}`).hidden = state.page !== page));
    root.querySelectorAll(".csm-nav [data-page]").forEach(button => {
      if (button.getAttribute("data-page") === state.page) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    renderLesson();
    renderData();
  }
  mustBe(element("csm-year"), HTMLSelectElement, "csm-year").innerHTML = [...wealthSeries]
    .reverse()
    .map(row => `<option value="${row.year}">${row.year}</option>`)
    .join("");
  const csvLines = [
    "anno;patrimonio_netto_euro;media_euro_per_famiglia;mediana_euro_per_famiglia;quota_top10_percento;quota_bottom50_percento",
    ...wealthRows.map(row => row.map(value => String(value).replace(".", ",")).join(";"))
  ];
  mustBe(element("csm-csv"), HTMLAnchorElement, "csm-csv").href = `data:text/csv;charset=utf-8,${encodeURIComponent(`\ufeff${csvLines.join("\r\n")}`)}`;
  root.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button || !root.contains(button)) return;
    if (button.hasAttribute("data-page")) {
      const nextPage = button.getAttribute("data-page");
      if (nextPage !== "home" && nextPage !== "learn" && nextPage !== "data") return;
      state.page = nextPage;
      render();
      root.scrollIntoView({ block: "start", behavior: "instant" });
    } else if (button.hasAttribute("data-step")) {
      const step = Number(button.getAttribute("data-step"));
      if (step !== 0 && step !== 1 && step !== 2) return;
      state.step = step;
      renderLesson();
      element("csm-learn").scrollIntoView({ block: "start", behavior: "instant" });
    } else if (button.hasAttribute("data-group")) {
      const group = button.getAttribute("data-group");
      if (group !== "top" && group !== "middle" && group !== "bottom") return;
      state.group = group;
      renderGroup();
    } else if (button.hasAttribute("data-debt")) {
      state.debtIncluded = button.getAttribute("data-debt") === "true";
      renderDebtExample();
    } else if (button.id === "csm-next-step") {
      if (state.step === 2) {
        state.page = "data";
        render();
      } else {
        state.step = state.step === 0 ? 1 : 2;
        renderLesson();
      }
      element(`csm-${state.page}`).scrollIntoView({ block: "start", behavior: "instant" });
    } else if (button.id === "csm-theme") {
      const dark = state.theme === "dark" || (state.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      state.theme = dark ? "light" : "dark";
      render();
    }
  });
  mustBe(element("csm-year"), HTMLSelectElement, "csm-year").addEventListener("change", event => {
    if (!(event.target instanceof HTMLSelectElement)) return;
    state.year = Number(event.target.value);
    render();
  });
  render();
  const trendObserver = new ResizeObserver(() => {
    renderTrend();
  });
  trendObserver.observe(must(root.querySelector("#csm-trend"), "csm-trend"));
}

const mockupRoot = document.getElementById("csm-paths");
if (mockupRoot instanceof HTMLElement) mountPathsMockup(mockupRoot);
