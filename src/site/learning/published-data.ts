import type { PublishedEvidenceSnapshot } from "../types.ts";
import { learningNumber } from "./model.ts";
import { createPensionFutureCourse } from "./research-courses.ts";
import type { CourseCopy, LearningCourse, LearningSource, LearningStep, LessonFrame } from "./types.ts";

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

function sourceBlock(parent: HTMLElement, source: LearningSource, copy: CourseCopy): void {
  const { t } = copy;
  const sourceText = document.createElement("p");
  sourceText.className = "civic-data-source";
  const sourceLink = document.createElement("a");
  sourceLink.href = source.url;
  sourceLink.target = "_blank";
  sourceLink.rel = "noopener noreferrer";
  sourceLink.textContent = source.label;
  sourceText.append(t`Fonte: `, sourceLink, t` · ${new Intl.DateTimeFormat(copy.locale).format(new Date(source.retrievedAt))}`);
  const note = document.createElement("p");
  note.className = "civic-data-note";
  note.textContent = source.note;
  const snapshot = document.createElement("a");
  snapshot.href = "/data/published-evidence.json";
  snapshot.download = "published-evidence.json";
  snapshot.textContent = t`Scarica il JSON`;
  parent.append(sourceText, note, snapshot);
}

function renderTable(parent: HTMLElement, frame: LessonFrame, unit: LearningStep["unit"], copy: CourseCopy, headers: readonly [string, string]): void {
  const table = document.createElement("table");
  table.className = "civic-data-table";
  const caption = document.createElement("caption");
  caption.textContent = frame.period;
  table.append(caption);
  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");
  for (const label of headers) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    headerRow.append(cell);
  }
  thead.append(headerRow);
  table.append(thead);
  const tbody = document.createElement("tbody");
  for (const item of frame.rows) {
    const row = document.createElement("tr");
    const label = document.createElement("th");
    label.scope = "row";
    addText(label, item.label);
    if (item.quality !== undefined) addText(label, ` · ${item.quality}`);
    const value = document.createElement("td");
    value.textContent = learningNumber(item.value, unit, copy);
    row.append(label, value);
    tbody.append(row);
  }
  table.append(tbody);
  parent.replaceChildren(table);
}

function renderPensionStep(parent: HTMLElement, step: LearningStep, course: LearningCourse, copy: CourseCopy, index: number): void {
  const { t } = copy;
  const section = document.createElement("section");
  section.className = "civic-data";
  const heading = document.createElement("h2");
  heading.textContent = step.question;
  const answer = document.createElement("p");
  answer.className = "civic-data-answer";
  answer.textContent = step.frames[0]?.answer ?? t`Non pubblicato`;
  const select = document.createElement("select");
  const selectId = `published-${step.id}-${index}`;
  select.id = selectId;
  const controls = document.createElement("div");
  controls.className = "civic-data-control";
  const label = document.createElement("label");
  label.htmlFor = selectId;
  label.textContent = t`Scenario`;
  const tableWrap = document.createElement("div");
  tableWrap.className = "civic-data-table-wrap";
  const note = document.createElement("p");
  note.className = "civic-data-note";
  const source = step.source ?? course.source;
  const sourceWrap = document.createElement("div");
  sourceBlock(sourceWrap, source, copy);
  const frames = step.frames;
  select.replaceChildren(...frames.map((frame, frameIndex) => option(String(frameIndex), frame.label, frameIndex === 0)));
  const renderFrame = (frame: LessonFrame): void => {
    answer.textContent = frame.answer;
    note.textContent = frame.note;
    renderTable(tableWrap, frame, step.unit, copy, [step.id === "assegno" ? t`Carriera tipo` : t`Anno`, t`Valore`]);
  };
  renderFrame(frames[0] ?? { label: "", period: t`Periodo non disponibile`, answer: t`Non pubblicato`, rows: [], note: "" });
  select.addEventListener("change", () => {
    const frame = frames[Number(select.value)];
    if (frame !== undefined) renderFrame(frame);
  });
  controls.append(label, select);
  section.append(heading, answer, controls, tableWrap, note, sourceWrap);
  parent.append(section);
}

function renderPensions(root: HTMLElement, snapshot: PublishedEvidenceSnapshot, copy: CourseCopy): void {
  const { t } = copy;
  const course = createPensionFutureCourse(snapshot, copy);
  const heading = document.createElement("h2");
  heading.textContent = t`Gli scenari pubblicati dalla RGS`;
  const note = document.createElement("p");
  note.className = "civic-data-note";
  note.textContent = t`Scenario RGS 2025 a normativa approvata con il DPFP 2025: include la legge di bilancio 2025, non quella del 2026. Non è una previsione personale.`;
  root.append(heading, note);
  course.steps
    .filter(step => step.visual !== "mechanism")
    .forEach((step, index) => {
      renderPensionStep(root, step, course, copy, index);
    });
}

function renderWages(root: HTMLElement, snapshot: PublishedEvidenceSnapshot, copy: CourseCopy): void {
  const { t } = copy;
  const heading = document.createElement("h2");
  heading.textContent = t`Quanto potere d’acquisto hanno perso le retribuzioni contrattuali?`;
  const answer = document.createElement("p");
  answer.className = "civic-data-answer";
  answer.textContent = t`Alla fine del 2025 le retribuzioni contrattuali in termini reali erano inferiori dell’${learningNumber(snapshot.wages.realPayLossPercent, "percent", copy)} al riferimento 2019 della fonte.`;
  const tableWrap = document.createElement("div");
  tableWrap.className = "civic-data-table-wrap";
  const table = document.createElement("table");
  table.className = "civic-data-table";
  const caption = document.createElement("caption");
  caption.textContent = t`Elaborazione del portale: riferimento 2019 = 100`;
  table.append(caption);
  const headerRow = document.createElement("tr");
  for (const text of [t`Periodo`, t`Indice`]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = text;
    headerRow.append(cell);
  }
  const thead = document.createElement("thead");
  thead.append(headerRow);
  table.append(thead);
  const tbody = document.createElement("tbody");
  for (const [period, value] of [
    [t`2019`, 100],
    [t`2025-12`, 100 - snapshot.wages.realPayLossPercent]
  ] as const) {
    const row = document.createElement("tr");
    const label = document.createElement("th");
    label.scope = "row";
    label.textContent = period;
    const index = document.createElement("td");
    index.textContent = learningNumber(value, "index", copy);
    row.append(label, index);
    tbody.append(row);
  }
  table.append(tbody);
  tableWrap.append(table);
  const note = document.createElement("p");
  note.className = "civic-data-note";
  note.textContent = t`Due punti di confronto, non una serie interpolata. Le retribuzioni contrattuali non coincidono con lo stipendio netto effettivo di ciascun lavoratore. Il confronto reale è pubblicato dall’ISTAT: non viene ricostruito con l’indice NIC mostrato nella pagina.`;
  const source = document.createElement("p");
  source.className = "civic-data-source";
  const sourceLink = document.createElement("a");
  sourceLink.href = `${snapshot.wages.source.url}#page=8`;
  sourceLink.target = "_blank";
  sourceLink.rel = "noopener noreferrer";
  sourceLink.textContent = snapshot.wages.source.label;
  const retrieved = new Intl.DateTimeFormat(copy.locale).format(new Date(snapshot.retrievedAt));
  const json = document.createElement("a");
  json.href = "/data/published-evidence.json";
  json.download = "published-evidence.json";
  json.textContent = t`Scarica il JSON`;
  source.append(t`Fonte: `, sourceLink, t` · ${t`Dati acquisiti il ${retrieved}`} · `, json);
  root.append(heading, answer, tableWrap, note, source);
}

export function mountPublishedData(root: HTMLElement, snapshot: PublishedEvidenceSnapshot, kind: "pensions" | "wages", copy: CourseCopy): void {
  root.classList.add("civic-data");
  root.replaceChildren();
  if (kind === "pensions") renderPensions(root, snapshot, copy);
  else renderWages(root, snapshot, copy);
}
