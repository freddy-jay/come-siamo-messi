import { escapeHtml } from "../text.ts";
import { must, mustBe, PortalError } from "../errors.ts";
import { syncReadingNavigation } from "../app/nav.ts";
import { barExtent, learningNumber, lessonHref, readLessonLocation } from "./model.ts";
import { createLearningGuide } from "./guides.ts";
import type { LearningGuide } from "./guides.ts";
import { evaluatePractice, renderPractice, renderPracticeFeedback } from "./practice.ts";
import type { PracticeFeedback } from "./practice.ts";
import type { CourseCopy, LearningCourse, LearningRow, LearningState, LearningStep, LessonFrame, ReadingView } from "./types.ts";

export interface ReadingHost {
  readonly root: HTMLElement;
  readonly lesson: HTMLElement;
  readonly data: HTMLElement;
  readonly toolbar: HTMLElement;
  readonly copy: CourseCopy;
  readonly homeHref: string;
  readonly startData: () => Promise<void>;
  readonly state: LearningState;
}

export function createReadingHost(main: HTMLElement, copy: CourseCopy, homeHref: string, startData: () => Promise<void>): ReadingHost {
  const { t } = copy;
  const data = document.createElement("div");
  data.className = "reading-data " + main.className;
  data.tabIndex = -1;
  data.dataset["readingData"] = "";
  while (main.firstChild) data.append(main.firstChild);
  const toolbar = document.createElement("nav");
  toolbar.className = "reading-toolbar";
  toolbar.setAttribute("aria-label", t`Come vuoi leggere questo tema?`);
  const lesson = document.createElement("div");
  lesson.className = "reading-lesson";
  lesson.dataset["readingLesson"] = "";
  main.className = "reading-main";
  main.append(toolbar, lesson, data);
  const location = readLessonLocation(window.location.search, []);
  const state: LearningState = { ...location, dataStarted: false };
  const host: ReadingHost = { root: main, lesson, data, toolbar, copy, homeHref, startData, state };
  applyReadingView(host);
  return host;
}

function applyReadingView(host: ReadingHost): void {
  syncReadingNavigation();
  const {
    state,
    copy: { t }
  } = host;
  host.lesson.hidden = state.view === "data";
  host.data.hidden = state.view !== "data";
  host.root.dataset["readingView"] = state.view;
  const current = window.location.pathname + window.location.search;
  const currentStep = new URLSearchParams(window.location.search).get("passo") ?? undefined;
  host.toolbar.innerHTML = `<a class="reading-back" href="${escapeHtml(host.homeHref)}">← ${t`Tutte le pillole`}</a>
    <div class="reading-switch">
      <a href="${escapeHtml(lessonHref(current, "lesson", currentStep))}" data-reading-view="lesson"${state.view === "lesson" ? ' aria-current="page"' : ""}>${t`Voglio capire`}</a>
      <a href="${escapeHtml(lessonHref(current, "data", currentStep))}" data-reading-view="data"${state.view === "data" ? ' aria-current="page"' : ""}>${t`Voglio i dati`}</a>
    </div>`;
  if (state.view === "data") {
    if (!state.dataStarted) {
      state.dataStarted = true;
      host.data.setAttribute("aria-busy", "true");
      host.data.dataset["loadState"] = "loading";
      void host
        .startData()
        .then(() => {
          host.data.setAttribute("aria-busy", "false");
          host.data.dataset["loadState"] = "loaded";
          window.dispatchEvent(new Event("resize"));
        })
        .catch(() => {
          host.data.setAttribute("aria-busy", "false");
          host.data.dataset["loadState"] = "error";
          state.dataStarted = false;
        });
    } else
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event("resize"));
      });
  }
}

function rowText(row: LearningRow, step: LearningStep, copy: CourseCopy): string {
  const { t } = copy;
  return row.range && row.range[0] !== row.range[1]
    ? t`Da ${learningNumber(row.range[0], step.unit, copy)} a ${learningNumber(row.range[1], step.unit, copy)}`
    : learningNumber(row.value, step.unit, copy);
}

// Columns show discrete, non-negative observations on a zero-based scale.
// Keep every published period; no line or interpolated observations are added.
function lessonColumns(step: LearningStep, frame: LessonFrame, copy: CourseCopy): string {
  const { t } = copy;
  const rows = step.frames.flatMap(item => item.rows);
  if (rows.some(row => row.range !== undefined || (row.value !== null && row.value < 0)))
    throw new PortalError("Lesson columns require non-negative observations without ranges");
  const maximum = Math.max(5, Math.ceil(Math.max(0, ...rows.map(row => row.value ?? 0)) / 5) * 5);
  const peak = frame.rows.reduce<LearningRow | undefined>(
    (highest, row) => (row.value !== null && (highest?.value === null || highest?.value === undefined || row.value > highest.value) ? row : highest),
    undefined
  );
  const columns = frame.rows
    .map((row, index) => {
      const extent = barExtent(row.value, [maximum]);
      const selected = frame.highlight === row.label;
      const labelled = selected || row === peak || index === 0 || index === frame.rows.length - 1;
      const value = escapeHtml(rowText(row, step, copy));
      return `<li class="${row === peak ? "is-peak" : ""}${selected ? " is-selected" : ""}" style="--column-fill:${extent ?? 0}%">
      <span class="lesson-column-year">${escapeHtml(row.label)}</span>
      <strong class="${labelled ? "lesson-column-value" : "visually-hidden"}">${value}</strong>
      ${extent === null ? "" : '<span class="lesson-column-bar" aria-hidden="true"></span>'}
    </li>`;
    })
    .join("");
  const tableRows = frame.rows
    .map(
      row =>
        `<tr><th scope="row">${escapeHtml(row.label)}</th><td>${escapeHtml(rowText(row, step, copy))}${row.quality ? ` · ${escapeHtml(row.quality)}` : ""}</td></tr>`
    )
    .join("");
  return `<div class="lesson-column-visual">
    <div class="lesson-column-chart">
      <div class="lesson-column-axis" aria-hidden="true">${[0, maximum / 2, maximum].map(value => `<span style="bottom:${(value / maximum) * 100}%">${escapeHtml(learningNumber(value, step.unit, copy))}</span>`).join("")}</div>
      <ol class="lesson-column-plot${frame.highlight ? " has-selection" : ""}">${columns}</ol>
    </div>
    <details class="lesson-column-values"><summary>${t`Tutti i valori in tabella`}</summary>
      <table><caption>${escapeHtml(frame.period)}</caption><thead><tr><th scope="col">${t`Anno`}</th><th scope="col">${t`Valore`}</th></tr></thead><tbody>${tableRows}</tbody></table>
    </details>
  </div>`;
}

export function lessonVisual(step: LearningStep, frame: LessonFrame, copy: CourseCopy): string {
  const { t } = copy;
  if (step.visual === "columns") return lessonColumns(step, frame, copy);
  if (step.visual === "mechanism")
    return `<ol class="lesson-mechanism">${(frame.concepts ?? []).map((item, index) => `<li><button type="button" class="lesson-concept" data-concept="${index}" aria-pressed="${index === 0}"><span aria-hidden="true">${index + 1}</span><strong>${escapeHtml(item.label)}</strong></button></li>`).join("")}</ol><p class="lesson-mechanism-detail" data-concept-detail aria-live="polite">${escapeHtml(frame.concepts?.[0]?.detail ?? "")}</p>`;
  const values = step.frames.flatMap(item => item.rows.flatMap(row => (row.range ? [...row.range] : [row.value])));
  const signed = values.some(value => value !== null && value < 0);
  // Percentages describing wealth groups share one fixed 0–100 scale.
  const scale = step.visual === "wealth" ? [100] : values;
  const bars = frame.rows
    .map((row, index) => {
      const value = row.range ? row.range[1] : row.value;
      const extent = barExtent(value, scale);
      const end = signed ? 50 + (extent ?? 0) / 2 : (extent ?? 0);
      const startExtent = row.range ? (barExtent(row.range[0], scale) ?? 0) : 0;
      const start = signed ? 50 + startExtent / 2 : startExtent;
      const width = Math.abs(end - start);
      const left = Math.min(start, end);
      const interval = row.range && row.range[0] !== row.range[1];
      const chart =
        extent === null
          ? ""
          : step.visual === "wealth" && value !== null && value >= 0 && value <= 100
            ? `<div class="lesson-wealth-cells" aria-hidden="true">${Array.from({ length: 100 }, (_, cell) => `<span data-tone="${index % 6}" style="--cell-fill:${Math.max(0, Math.min(1, value - cell)) * 100}%"></span>`).join("")}</div>`
            : `<div class="lesson-bar-track${signed ? " is-signed" : ""}" aria-hidden="true"><span class="lesson-bar${interval ? " is-interval" : ""}" data-tone="${index % 6}" style="left:${left}%;width:${width}%"></span>${signed ? '<i class="lesson-zero"></i>' : ""}</div>`;
      return `<li data-observation="${escapeHtml(row.label)}"><div class="lesson-row-label"><span>${escapeHtml(row.label)}${row.quality ? `<small class="lesson-quality">${escapeHtml(row.quality)}</small>` : ""}</span><strong>${escapeHtml(rowText(row, step, copy))}</strong></div>${chart}</li>`;
    })
    .join("");
  return `<ul class="lesson-bars${step.visual === "equation" ? " lesson-equation" : step.visual === "wealth" ? " lesson-wealth-bars" : ""}">${bars}</ul>${step.visual === "wealth" ? `<p class="lesson-scale">${t`Ogni griglia rappresenta il 100% della ricchezza. La parte illuminata è la quota posseduta dal gruppo; un cubetto intero vale un punto percentuale.`}</p>` : ""}${signed ? `<p class="lesson-scale">${t`La linea verticale indica lo zero. A sinistra i valori negativi, a destra quelli positivi.`}</p>` : ""}${step.frames.length > 1 ? `<p class="lesson-scale">${t`La scala resta uguale cambiando il confronto.`}</p>` : ""}`;
}

function updateLessonVisual(target: HTMLElement, step: LearningStep, frame: LessonFrame, copy: CourseCopy): void {
  const tableWasOpen = target.querySelector(".lesson-column-values")?.hasAttribute("open") ?? false;
  const previous = new Map<string, { width: string; left: string }>();
  for (const row of target.querySelectorAll("[data-observation]")) {
    const bar = row.querySelector(".lesson-bar");
    if (row instanceof HTMLElement && bar instanceof HTMLElement)
      previous.set(row.dataset["observation"] ?? "", { width: bar.style.width, left: bar.style.left });
  }
  target.innerHTML = lessonVisual(step, frame, copy);
  const table = target.querySelector(".lesson-column-values");
  if (table instanceof HTMLDetailsElement) table.open = tableWasOpen;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const row of target.querySelectorAll("[data-observation]")) {
    if (!(row instanceof HTMLElement)) continue;
    const bar = row.querySelector(".lesson-bar");
    const start = previous.get(row.dataset["observation"] ?? "");
    if (start && bar instanceof HTMLElement) bar.animate([start, { width: bar.style.width, left: bar.style.left }], { duration: 240, easing: "ease-out" });
  }
}

function frameControl(step: LearningStep, { t }: CourseCopy): string {
  if (step.frames.length === 1) return `<p class="lesson-frame-label">${escapeHtml(step.prompt)}</p>`;
  if (step.frames.length <= 6)
    return `<fieldset class="lesson-frame-options"><legend class="lesson-frame-label">${escapeHtml(step.prompt)}</legend><div>${step.frames.map((frame, index) => `<label class="lesson-frame-option"><input type="radio" name="frame-${escapeHtml(step.id)}" data-frame="${escapeHtml(step.id)}" value="${index}"${index === 0 ? " checked" : ""}><span>${escapeHtml(frame.label)}</span></label>`).join("")}</div></fieldset>`;
  return `<label class="lesson-frame-label" for="lesson-frame-${escapeHtml(step.id)}">${escapeHtml(step.prompt)}</label><select id="lesson-frame-${escapeHtml(step.id)}" data-frame="${escapeHtml(step.id)}" aria-label="${escapeHtml(step.prompt || t`Scegli un confronto`)}">${step.frames.map((frame, index) => `<option value="${index}">${escapeHtml(frame.label)}</option>`).join("")}</select>`;
}

function renderLesson(host: ReadingHost, course: LearningCourse, guide: LearningGuide): void {
  const {
    copy,
    copy: { t }
  } = host;
  const first = must(course.steps[0], "first reading section");
  const current = window.location.pathname + window.location.search;
  const stepLink = (index: number): string => lessonHref(current, "lesson", must(course.steps[index], "lesson link").id);
  const sources = [
    ...new Map([course.source, ...course.steps.flatMap(step => (step.source ? [step.source] : []))].map(source => [source.url, source])).values()
  ];
  const dataLink = lessonHref(current, "data", first.id);
  const indexLinks = `<ol>${course.steps.map((item, index) => `<li><a data-lesson-step="${index}" href="${escapeHtml(stepLink(index))}"><span>${index + 1}</span>${escapeHtml(item.label)}</a></li>`).join("")}</ol>`;
  const section = (step: LearningStep, index: number): string => {
    const frame = must(step.frames[0], "reading observation");
    return `<section class="lesson-section" id="lesson-${escapeHtml(step.id)}" data-section="${escapeHtml(step.id)}" data-selected-frame="0" aria-labelledby="lesson-question"${index === 0 ? "" : " hidden"}>
      <p class="lesson-answer" data-answer="${escapeHtml(step.id)}" aria-live="polite" aria-atomic="true">${escapeHtml(frame.answer)}</p>
      <p class="lesson-period" data-period="${escapeHtml(step.id)}">${escapeHtml(frame.period)}</p>
      <section class="lesson-interaction" aria-label="${escapeHtml(step.prompt)}">
        ${frameControl(step, copy)}
        ${step.caution ? `<p class="lesson-caution">${escapeHtml(step.caution)}</p>` : ""}
        <div class="lesson-observation">
          <div class="lesson-visual">${lessonVisual(step, frame, copy)}</div>
          <p class="lesson-caption"${frame.caption ? "" : " hidden"}>${escapeHtml(frame.caption ?? "")}</p>
          <a class="lesson-evidence" href="${escapeHtml((step.source ?? course.source).url)}" target="_blank" rel="noopener noreferrer">${escapeHtml((step.source ?? course.source).label)} ↗</a>
        </div>
      </section>
      <details class="lesson-detail"><summary>${t`Perché e come leggerlo`}</summary>
        <div class="lesson-explanation">${step.explanation.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join("")}</div>
        <p class="lesson-note">${escapeHtml(frame.note)}</p>
        <p class="lesson-takeaway"><strong>${t`Da tenere a mente`}</strong>${escapeHtml(step.takeaway)}</p>
      </details>
      ${index === 0 ? `<details class="lesson-practice-toggle"><summary>${t`Prova un caso`}</summary>${renderPractice(guide.prediction, "prediction", copy)}</details>` : ""}
      ${index === course.steps.length - 1 ? `<details class="lesson-practice-toggle"><summary>${t`Prova in un’altra situazione`}</summary>${renderPractice(guide.application, "application", copy)}</details>` : ""}
    </section>`;
  };
  host.lesson.innerHTML = `<div class="lesson-layout">
    <article class="lesson-article">
      <header class="lesson-intro">
        <div class="lesson-meta"><span>${escapeHtml(course.title)}</span><span data-lesson-position></span></div>
        <h1 id="lesson-question" tabindex="-1" data-lesson-heading>${escapeHtml(first.question)}</h1>
        <details class="lesson-outline"><summary>${t`Tutte le ${course.steps.length} domande`}</summary>${indexLinks}</details>
      </header>
      ${course.steps.map(section).join("")}
      <nav class="lesson-pager" aria-label="${t`Cambia domanda`}"></nav>
      <details class="lesson-toolbox" hidden>
        <summary>${t`Una regola da portare via`}</summary>
        <p>${escapeHtml(guide.objective)}</p>
        <p>${escapeHtml(guide.context)}</p>
        <p>${escapeHtml(guide.rule)}</p>
        <div class="lesson-recall"><strong>${t`Una domanda da riprendere più tardi`}</strong><p>${escapeHtml(guide.recall)}</p><p>${t`Prova a spiegarlo con parole tue prima di rileggere. Puoi tornare qui per confrontare il ragionamento.`}</p></div>
        <a class="lesson-skip" data-reading-view="data" href="${escapeHtml(dataLink)}">${t`Vai direttamente ai dati`} ↗</a>
      </details>
      <details class="lesson-sources"><summary>${t`Fonti, metodo e dati originali`}</summary>
        ${sources.map(source => `<div class="lesson-source-entry"><p>${escapeHtml(source.note)}</p><p>${t`Fonte verificata il ${new Intl.DateTimeFormat(copy.locale).format(new Date(source.retrievedAt))}.`}</p><a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.label)} ↗</a>${source.snapshot ? `<a href="${escapeHtml(source.snapshot)}" download>${t`Scarica lo snapshot JSON`}</a>` : ""}</div>`).join("")}
      </details>
    </article>
    <aside class="lesson-index" aria-label="${t`Dentro questa pillola`}">
      <p>${t`Dentro questa pillola`}</p><span class="lesson-duration">${t`Scegli qualsiasi domanda.`}</span>
      ${indexLinks}
      <a class="lesson-skip" data-reading-view="data" href="${escapeHtml(dataLink)}">${t`Vai direttamente ai dati`} ↗</a>
    </aside>
  </div>`;
}

export function mountCourseReader(host: ReadingHost, course: LearningCourse): void {
  const { t } = host.copy;
  const guide = createLearningGuide(course.id, host.copy);
  // Render once: URL navigation and comparison changes must not discard answers,
  // keyboard focus or another section's selected observation.
  renderLesson(host, course, guide);
  const focusSection = (): void => {
    const heading = mustBe(host.lesson.querySelector("[data-lesson-heading]"), HTMLElement, "reading heading");
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  };
  const updateFromUrl = (scroll: boolean): void => {
    const location = readLessonLocation(
      window.location.search,
      course.steps.map(step => step.id)
    );
    host.state.view = location.view;
    host.state.step = location.step;
    applyReadingView(host);
    const selectedStep = must(course.steps[location.step], "current reading section");
    for (const section of host.lesson.querySelectorAll(".lesson-section"))
      if (section instanceof HTMLElement) section.hidden = section.dataset["section"] !== selectedStep.id;
    mustBe(host.lesson.querySelector("[data-lesson-heading]"), HTMLElement, "reading question").textContent = selectedStep.question;
    mustBe(host.lesson.querySelector("[data-lesson-position]"), HTMLElement, "question position").textContent = host.copy
      .t`${location.step + 1} di ${course.steps.length}`;
    mustBe(host.lesson.querySelector(".lesson-toolbox"), HTMLElement, "reading toolbox").hidden = location.step !== course.steps.length - 1;
    for (const link of host.lesson.querySelectorAll("[data-lesson-step]")) {
      if (link.getAttribute("data-lesson-step") === String(location.step)) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
    const previous = course.steps[location.step - 1];
    const next = course.steps[location.step + 1];
    const current = window.location.pathname + window.location.search;
    mustBe(host.lesson.querySelector(".lesson-pager"), HTMLElement, "question navigation").innerHTML =
      `${previous ? `<a data-lesson-step="${location.step - 1}" href="${escapeHtml(lessonHref(current, "lesson", previous.id))}">← ${t`Precedente`}</a>` : "<span></span>"}${next ? `<a class="lesson-next" data-lesson-step="${location.step + 1}" href="${escapeHtml(lessonHref(current, "lesson", next.id))}">${t`Successiva`} →</a>` : `<a class="lesson-next" data-reading-view="data" href="${escapeHtml(lessonHref(current, "data", selectedStep.id))}">${t`Vai ai dati`} ↗</a>`}`;
    for (const link of host.lesson.querySelectorAll('a[data-reading-view="data"]')) {
      link.setAttribute("href", lessonHref(window.location.pathname + window.location.search, "data", selectedStep.id));
    }
    if (scroll) {
      const outline = host.lesson.querySelector(".lesson-outline");
      if (outline instanceof HTMLDetailsElement) outline.open = false;
      if (location.view === "lesson") focusSection();
      else {
        host.data.focus({ preventScroll: true });
        host.root.scrollIntoView({ block: "start" });
      }
    }
  };
  const navigate = (view: ReadingView, index: number): void => {
    const step = must(course.steps[index], "destination lesson");
    window.history.pushState(null, "", lessonHref(window.location.pathname + window.location.search, view, step.id));
    updateFromUrl(true);
  };
  host.root.addEventListener("click", event => {
    if (!(event.target instanceof Element) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[data-reading-view], a[data-lesson-step]");
    if (!link) return;
    event.preventDefault();
    const view = link.getAttribute("data-reading-view");
    if (view === "lesson" || view === "data") navigate(view, host.state.step);
    else {
      const index = Number(link.getAttribute("data-lesson-step"));
      if (Number.isInteger(index) && index >= 0 && index < course.steps.length) navigate("lesson", index);
    }
  });
  host.lesson.addEventListener("change", event => {
    if (event.target instanceof HTMLInputElement && event.target.type === "radio" && !event.target.hasAttribute("data-frame")) {
      const feedback = event.target.closest("[data-practice]")?.querySelector(".practice-feedback");
      if (feedback instanceof HTMLElement) {
        feedback.replaceChildren();
        delete feedback.dataset["outcome"];
      }
      return;
    }
    if (!(event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) || !event.target.hasAttribute("data-frame")) return;
    if (event.target instanceof HTMLInputElement && !event.target.checked) return;
    const selectedStep = event.target.getAttribute("data-frame");
    const step = course.steps.find(item => item.id === selectedStep);
    if (!step) return;
    const index = Number(event.target.value);
    const frame = step.frames[index];
    if (!Number.isInteger(index) || !frame) return;
    const section = mustBe(event.target.closest(".lesson-section"), HTMLElement, "observation section");
    section.dataset["selectedFrame"] = String(index);
    mustBe(host.lesson.querySelector(`[data-answer="${step.id}"]`), HTMLElement, "observation answer").textContent = frame.answer;
    mustBe(host.lesson.querySelector(`[data-period="${step.id}"]`), HTMLElement, "observation period").textContent = frame.period;
    updateLessonVisual(mustBe(section.querySelector(".lesson-visual"), HTMLElement, "observation visual"), step, frame, host.copy);
    mustBe(section.querySelector(".lesson-note"), HTMLElement, "observation note").textContent = frame.note;
    const caption = mustBe(section.querySelector(".lesson-caption"), HTMLElement, "observation caption");
    caption.textContent = frame.caption ?? "";
    caption.hidden = !frame.caption;
  });
  host.lesson.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button[data-concept]");
    if (!(button instanceof HTMLButtonElement)) return;
    const section = mustBe(button.closest(".lesson-section"), HTMLElement, "mechanism section");
    const step = course.steps.find(item => item.id === section.dataset["section"]);
    const frame = step?.frames[Number(section.dataset["selectedFrame"])];
    const concept = frame?.concepts?.[Number(button.dataset["concept"])];
    if (!concept) return;
    for (const control of section.querySelectorAll("button[data-concept]")) control.setAttribute("aria-pressed", String(control === button));
    mustBe(section.querySelector("[data-concept-detail]"), HTMLElement, "mechanism detail").textContent = concept.detail;
  });
  const showFeedback = (section: HTMLElement, reveal: boolean): void => {
    const exercise = [guide.prediction, guide.application].find(item => item.id === section.dataset["practice"]);
    if (!exercise) return;
    let feedback: PracticeFeedback | null = null;
    if (!reveal) {
      const chosen = section.querySelector("input:checked");
      if (!(chosen instanceof HTMLInputElement)) return;
      feedback = evaluatePractice(exercise, chosen.value);
      if (!feedback) return;
    }
    const target = mustBe(section.querySelector(".practice-feedback"), HTMLElement, "practice explanation");
    target.dataset["outcome"] = feedback?.outcome ?? "revealed";
    target.innerHTML = renderPracticeFeedback(exercise, feedback, host.copy);
    target.focus({ preventScroll: true });
  };
  host.lesson.addEventListener("submit", event => {
    if (!(event.target instanceof HTMLFormElement)) return;
    const section = event.target.closest("[data-practice]");
    if (!(section instanceof HTMLElement)) return;
    event.preventDefault();
    showFeedback(section, false);
  });
  host.lesson.addEventListener("click", event => {
    if (!(event.target instanceof Element) || !event.target.closest("[data-practice-reveal]")) return;
    const section = event.target.closest("[data-practice]");
    if (section instanceof HTMLElement) showFeedback(section, true);
  });
  window.addEventListener("popstate", () => {
    updateFromUrl(true);
  });
  updateFromUrl(new URLSearchParams(window.location.search).has("passo") && host.state.view === "lesson");
}

export function showCourseLoading(host: ReadingHost, question: string): void {
  const { t } = host.copy;
  host.lesson.innerHTML = `<div class="lesson-loading"><h1>${escapeHtml(question)}</h1><p role="status">${t`Caricamento della pillola dai dati ufficiali…`}</p></div>`;
}

export function showCourseError(host: ReadingHost): void {
  const { t } = host.copy;
  host.lesson.innerHTML = `<div class="lesson-loading" role="alert"><h1>${t`La pillola non è disponibile in questo momento`}</h1><p>${t`Non siamo riusciti a caricare la fonte. Puoi riprovare o aprire la vista completa dei dati.`}</p><a href="${escapeHtml(window.location.href)}">${t`Riprova`}</a> · <a href="${escapeHtml(lessonHref(window.location.pathname + window.location.search, "data"))}">${t`Apri tutti i dati`}</a></div>`;
}
