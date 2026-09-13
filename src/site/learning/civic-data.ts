import type { CivicEvidenceSnapshot, CivicMetric } from "../types.ts";
import { COUNTRIES } from "../europe-model.ts";
import { civicCountry, civicDisplayValue, civicMetricCopy, civicObservation, civicSeries } from "./civic-model.ts";
import { learningNumber, qualityNote } from "./model.ts";
import type { CourseCopy } from "./types.ts";

const ITALY = "IT";
const EUROPEAN_UNION = "EU27_2020";

function observedYears(metric: ReturnType<typeof civicSeries>): readonly number[] {
  return [...new Set(metric.observations.map(observation => observation.year))].sort((a, b) => b - a);
}

function latestCommonYear(metric: ReturnType<typeof civicSeries>): number | undefined {
  return observedYears(metric).find(
    year => civicObservation(metric, ITALY, year).value !== null && civicObservation(metric, EUROPEAN_UNION, year).value !== null
  );
}

function latestItalyYear(metric: ReturnType<typeof civicSeries>): number | undefined {
  return observedYears(metric).find(year => civicObservation(metric, ITALY, year).value !== null);
}

function chooseYear(metric: ReturnType<typeof civicSeries>): number | undefined {
  return latestCommonYear(metric) ?? latestItalyYear(metric) ?? observedYears(metric)[0];
}

function addText(parent: Element | DocumentFragment, text: string): void {
  parent.append(document.createTextNode(text));
}

function option(value: string, label: string, selected: boolean): HTMLOptionElement {
  const element = document.createElement("option");
  element.value = value;
  element.textContent = label;
  element.selected = selected;
  return element;
}

export function mountCivicData(root: HTMLElement, snapshot: CivicEvidenceSnapshot, metrics: readonly CivicMetric[], copy: CourseCopy): void {
  const { t, locale } = copy;
  const rootId = root.id || "civic-data";
  root.id = rootId;
  root.classList.add("civic-data");

  if (metrics.length === 0) {
    root.textContent = t`I dati non sono disponibili.`;
    return;
  }

  const initialMetric = metrics.at(0);
  if (initialMetric === undefined) {
    root.textContent = t`I dati non sono disponibili.`;
    return;
  }
  let selectedMetric = initialMetric;
  let series = civicSeries(snapshot, selectedMetric);
  let selectedYear = chooseYear(series);
  const metricSelect = document.createElement("select");
  const yearSelect = document.createElement("select");
  const metricId = `${rootId}-metric`;
  const yearId = `${rootId}-year`;
  metricSelect.id = metricId;
  yearSelect.id = yearId;

  const metricLabel = document.createElement("label");
  metricLabel.htmlFor = metricId;
  addText(metricLabel, t`Indicatore`);
  const yearLabel = document.createElement("label");
  yearLabel.htmlFor = yearId;
  addText(yearLabel, t`Anno`);

  const controls = document.createElement("div");
  controls.className = "civic-data-controls";
  const metricControl = document.createElement("div");
  metricControl.className = "civic-data-control";
  metricControl.append(metricLabel, metricSelect);
  const yearControl = document.createElement("div");
  yearControl.className = "civic-data-control";
  yearControl.append(yearLabel, yearSelect);
  controls.append(metricControl, yearControl);

  const answer = document.createElement("p");
  answer.className = "civic-data-answer";
  const details = document.createElement("div");
  details.className = "civic-data-details";
  const note = document.createElement("p");
  note.className = "civic-data-note";
  const source = document.createElement("p");
  source.className = "civic-data-source";
  details.append(note, source);
  const tableWrap = document.createElement("div");
  tableWrap.className = "civic-data-table-wrap";

  const heading = document.createElement("h2");
  addText(heading, t`I dati usati nel ragionamento`);
  const intro = document.createElement("p");
  intro.className = "civic-data-intro";
  addText(intro, t`Qui sono riportati i valori pubblicati dalla fonte, con lo stesso anno e la stessa definizione per tutti i territori.`);
  root.replaceChildren(heading, answer, intro, controls, details, tableWrap);

  const updateMetricOptions = (): void => {
    metricSelect.replaceChildren(...metrics.map(id => option(id, civicMetricCopy(id, copy).label, id === selectedMetric)));
  };

  const updateYearOptions = (): void => {
    const years = observedYears(series);
    yearSelect.replaceChildren(...years.map(year => option(String(year), String(year), year === selectedYear)));
    yearSelect.disabled = years.length === 0;
  };

  const renderTable = (): void => {
    tableWrap.replaceChildren();
    const metricCopy = civicMetricCopy(selectedMetric, copy);
    const table = document.createElement("table");
    table.className = "civic-data-table";
    const caption = document.createElement("caption");
    addText(caption, t`${metricCopy.label} · ${selectedYear ?? t`anno non disponibile`}`);
    table.append(caption);
    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");
    for (const label of [t`Paese`, t`Valore`, t`Nota di qualità`]) {
      const cell = document.createElement("th");
      cell.scope = "col";
      addText(cell, label);
      headerRow.append(cell);
    }
    thead.append(headerRow);
    table.append(thead);
    const tbody = document.createElement("tbody");
    const geos = [ITALY, EUROPEAN_UNION, ...COUNTRIES.filter(geo => geo !== ITALY)].sort((left, right) => {
      if (left === ITALY) return -1;
      if (right === ITALY) return 1;
      if (left === EUROPEAN_UNION) return -1;
      if (right === EUROPEAN_UNION) return 1;
      return civicCountry(left, copy).localeCompare(civicCountry(right, copy), locale);
    });
    for (const geo of geos) {
      const observation = civicObservation(series, geo, selectedYear ?? Number.NaN);
      const row = document.createElement("tr");
      const country = document.createElement("th");
      country.scope = "row";
      addText(country, civicCountry(geo, copy));
      const value = document.createElement("td");
      addText(value, learningNumber(civicDisplayValue(series, observation.value), metricCopy.unit, copy));
      const quality = document.createElement("td");
      addText(quality, observation.flag ? qualityNote([observation.flag], copy) : t`Nessuna segnalazione`);
      row.append(country, value, quality);
      tbody.append(row);
    }
    table.append(tbody);
    tableWrap.append(table);
  };

  const renderPanel = (): void => {
    const metricCopy = civicMetricCopy(selectedMetric, copy);
    const italy = civicObservation(series, ITALY, selectedYear ?? Number.NaN);
    const italyValue = learningNumber(civicDisplayValue(series, italy.value), metricCopy.unit, copy);
    answer.textContent = t`${metricCopy.label}: in Italia ${italyValue} nel ${selectedYear ?? t`anno non disponibile`}.`;
    note.textContent = metricCopy.note;
    source.replaceChildren();
    const sourceLabel = document.createElement("span");
    addText(
      sourceLabel,
      t`Fonte: ${snapshot.source.label} · ${series.code} · ${t`aggiornato il ${new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(series.updated))}`}`
    );
    const sourceLink = document.createElement("a");
    sourceLink.href = series.apiUrl;
    sourceLink.target = "_blank";
    sourceLink.rel = "noopener";
    sourceLink.textContent = t`Fonte primaria`;
    const snapshotLink = document.createElement("a");
    snapshotLink.href = "/data/civic-evidence.json";
    snapshotLink.textContent = t`Scarica il JSON`;
    source.append(sourceLabel, t` · `, sourceLink, t` · `, snapshotLink);
    renderTable();
  };

  updateMetricOptions();
  updateYearOptions();
  renderPanel();

  metricSelect.addEventListener("change", () => {
    const next = metrics.find(metric => metric === metricSelect.value);
    if (next === undefined) return;
    selectedMetric = next;
    series = civicSeries(snapshot, selectedMetric);
    selectedYear = chooseYear(series);
    updateMetricOptions();
    updateYearOptions();
    renderPanel();
  });
  yearSelect.addEventListener("change", () => {
    const year = Number(yearSelect.value);
    if (!Number.isFinite(year)) return;
    selectedYear = year;
    renderPanel();
  });
}
