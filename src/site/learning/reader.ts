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
      const labelled = row === peak || index === 0 || index === frame.rows.length - 1;
      const value = escapeHtml(rowText(row, step, copy));
      return `<li${row === peak ? ' class="is-peak"' : ""} style="--column-fill:${extent ?? 0}%">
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
    ${peak ? `<p class="lesson-column-peak">${escapeHtml(t`Massimo tra i punti pubblicati: ${learningNumber(peak.value, step.unit, copy)} nel ${peak.label}.`)}</p>` : ""}
    <div class="lesson-column-chart">
      <div class="lesson-column-axis" aria-hidden="true">${[0, maximum / 2, maximum].map(value => `<span style="bottom:${(value / maximum) * 100}%">${escapeHtml(learningNumber(value, step.unit, copy))}</span>`).join("")}</div>
      <ol class="lesson-column-plot">${columns}</ol>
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
    return `<ol class="lesson-mechanism">${(frame.concepts ?? []).map(item => `<li><strong>${escapeHtml(item.label)}</strong><p>${escapeHtml(item.detail)}</p></li>`).join("")}</ol>`;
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
      return `<li><div class="lesson-row-label"><span>${escapeHtml(row.label)}${row.quality ? `<small class="lesson-quality">${escapeHtml(row.quality)}</small>` : ""}</span><strong>${escapeHtml(rowText(row, step, copy))}</strong></div>${chart}</li>`;
    })
    .join("");
  return `<ul class="lesson-bars${step.visual === "equation" ? " lesson-equation" : step.visual === "wealth" ? " lesson-wealth-bars" : ""}">${bars}</ul>${step.visual === "wealth" ? `<p class="lesson-scale">${t`Ogni griglia rappresenta il 100% della ricchezza. La parte illuminata è la quota posseduta dal gruppo; un cubetto intero vale un punto percentuale.`}</p>` : ""}${signed ? `<p class="lesson-scale">${t`La linea verticale indica lo zero. A sinistra i valori negativi, a destra quelli positivi.`}</p>` : ""}${step.frames.length > 1 ? `<p class="lesson-scale">${t`La scala resta uguale cambiando il confronto.`}</p>` : ""}`;
}

function renderLesson(host: ReadingHost, course: LearningCourse, guide: LearningGuide): void {
  const {
    copy,
    copy: { t }
  } = host;
  const first = must(course.steps[0], "first reading section");
  const firstFrame = must(first.frames[0], "first reading observation");
  const current = window.location.pathname + window.location.search;
  const stepLink = (index: number): string => lessonHref(current, "lesson", must(course.steps[index], "lesson link").id);
  const sources = [
    ...new Map([course.source, ...course.steps.flatMap(step => (step.source ? [step.source] : []))].map(source => [source.url, source])).values()
  ];
  const firstSource = first.source ?? course.source;
  const dataLink = lessonHref(current, "data", first.id);
  const indexLinks = `<ol>${course.steps.map((item, index) => `<li><a data-lesson-step="${index}" href="${escapeHtml(stepLink(index))}"><span>${index + 1}</span>${escapeHtml(item.label)}</a></li>`).join("")}</ol>`;
  const section = (step: LearningStep, index: number): string => {
    const frame = must(step.frames[0], "reading observation");
    return `<section class="lesson-section" id="lesson-${escapeHtml(step.id)}" data-section="${escapeHtml(step.id)}">
      <h2 tabindex="-1">${escapeHtml(step.question)}</h2>
      ${index === 0 ? "" : `<p class="lesson-answer" data-answer="${escapeHtml(step.id)}">${escapeHtml(frame.answer)}</p><p class="lesson-period" data-period="${escapeHtml(step.id)}">${escapeHtml(frame.period)} · ${escapeHtml((step.source ?? course.source).label)}</p>`}
      <div class="lesson-explanation">${step.explanation.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join("")}</div>
      <section class="lesson-interaction" aria-label="${escapeHtml(step.prompt)}">
        ${step.frames.length > 1 ? `<label class="lesson-frame-label" for="lesson-frame-${escapeHtml(step.id)}">${escapeHtml(step.prompt)}</label><select id="lesson-frame-${escapeHtml(step.id)}" data-frame="${escapeHtml(step.id)}">${step.frames.map((item, frameIndex) => `<option value="${frameIndex}">${escapeHtml(item.label)}</option>`).join("")}</select>` : `<p class="lesson-frame-label">${escapeHtml(step.prompt)}</p>`}
        <div class="lesson-observation" aria-live="polite" aria-atomic="true">
          <p class="lesson-comparison-status" data-frame-status></p>
          <div class="lesson-visual">${lessonVisual(step, frame, copy)}</div>
          <p class="lesson-note">${escapeHtml(frame.note)}</p>
          <a class="lesson-evidence" href="${escapeHtml((step.source ?? course.source).url)}" target="_blank" rel="noopener noreferrer">${escapeHtml((step.source ?? course.source).label)} ↗</a>
        </div>
      </section>
      <p class="lesson-takeaway"><strong>${t`Da tenere a mente`}</strong>${escapeHtml(step.takeaway)}</p>
    </section>${index === 0 ? renderPractice(guide.prediction, "prediction", copy) : ""}`;
  };
  host.lesson.innerHTML = `<div class="lesson-layout">
    <article class="lesson-article">
      <header class="lesson-intro">
        <div class="lesson-meta"><span>${t`Una domanda, un ragionamento`}</span><span>${t`Circa ${course.minutes + 4} minuti`}</span></div>
        <h1 tabindex="-1" data-lesson-heading>${escapeHtml(course.title)}</h1>
        <p class="lesson-answer" data-answer="${escapeHtml(first.id)}">${escapeHtml(firstFrame.answer)}</p>
        <p class="lesson-period" data-period="${escapeHtml(first.id)}">${escapeHtml(firstFrame.period)} · ${escapeHtml(firstSource.label)}</p>
        <div class="lesson-goal"><strong>${t`Il punto di questa pillola`}</strong><p>${escapeHtml(guide.objective)}</p></div>
        <p class="lesson-context">${escapeHtml(guide.context)}</p>
        <details class="lesson-outline"><summary>${t`Dentro questa pillola`}</summary><p class="lesson-duration">${t`Leggi in qualsiasi ordine. I casi sono facoltativi.`}</p>${indexLinks}</details>
      </header>
      ${course.steps.map(section).join("")}
      ${renderPractice(guide.application, "application", copy)}
      <section class="lesson-toolbox">
        <p class="lesson-eyebrow">${t`Da usare fuori da questa pagina`}</p>
        <h2>${t`La prossima volta che incontri quel titolo`}</h2>
        <p>${escapeHtml(guide.rule)}</p>
        <div class="lesson-recall"><strong>${t`Una domanda da riprendere più tardi`}</strong><p>${escapeHtml(guide.recall)}</p><p>${t`Prova a spiegarlo con parole tue prima di rileggere. Puoi tornare qui per confrontare il ragionamento.`}</p></div>
        <a class="lesson-skip" data-reading-view="data" href="${escapeHtml(dataLink)}">${t`Vai direttamente ai dati`} ↗</a>
      </section>
      <details class="lesson-sources"><summary>${t`Fonti, metodo e dati originali`}</summary>
        ${sources.map(source => `<div class="lesson-source-entry"><p>${escapeHtml(source.note)}</p><p>${t`Fonte verificata il ${new Intl.DateTimeFormat(copy.locale).format(new Date(source.retrievedAt))}.`}</p><a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.label)} ↗</a>${source.snapshot ? `<a href="${escapeHtml(source.snapshot)}" download>${t`Scarica lo snapshot JSON`}</a>` : ""}</div>`).join("")}
      </details>
    </article>
    <aside class="lesson-index" aria-label="${t`Dentro questa pillola`}">
      <p>${t`Dentro questa pillola`}</p><span class="lesson-duration">${t`Leggi in qualsiasi ordine. I casi sono facoltativi.`}</span>
      ${indexLinks}
      <a class="lesson-skip" data-reading-view="data" href="${escapeHtml(dataLink)}">${t`Vai direttamente ai dati`} ↗</a>
    </aside>
  </div>`;
}

export function mountCourseReader(host: ReadingHost, course: LearningCourse): void {
  const guide = createLearningGuide(course.id, host.copy);
  // Render once: URL navigation and comparison changes must not discard answers,
  // keyboard focus or another section's selected observation.
  renderLesson(host, course, guide);
  const focusSection = (): void => {
    const step = must(course.steps[host.state.step], "reading destination");
    const heading = mustBe(
      host.lesson.querySelector(host.state.step === 0 ? "[data-lesson-heading]" : `#lesson-${step.id} h2`),
      HTMLElement,
      "reading heading"
    );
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
    for (const link of host.lesson.querySelectorAll("[data-lesson-step]")) {
      if (link.getAttribute("data-lesson-step") === String(location.step)) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
    const selectedStep = must(course.steps[location.step], "current reading section");
    for (const link of host.lesson.querySelectorAll('a[data-reading-view="data"]')) {
      link.setAttribute("href", lessonHref(window.location.pathname + window.location.search, "data", selectedStep.id));
    }
    if (scroll) {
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
    if (event.target instanceof HTMLInputElement && event.target.type === "radio") {
      const feedback = event.target.closest("[data-practice]")?.querySelector(".practice-feedback");
      if (feedback instanceof HTMLElement) {
        feedback.replaceChildren();
        delete feedback.dataset["outcome"];
      }
      return;
    }
    if (!(event.target instanceof HTMLSelectElement) || !event.target.hasAttribute("data-frame")) return;
    const selectedStep = event.target.getAttribute("data-frame");
    const step = course.steps.find(item => item.id === selectedStep);
    if (!step) return;
    const index = Number(event.target.value);
    const frame = step.frames[index];
    if (!Number.isInteger(index) || !frame) return;
    const section = mustBe(event.target.closest(".lesson-section"), HTMLElement, "observation section");
    mustBe(host.lesson.querySelector(`[data-answer="${step.id}"]`), HTMLElement, "observation answer").textContent = frame.answer;
    mustBe(host.lesson.querySelector(`[data-period="${step.id}"]`), HTMLElement, "observation period").textContent =
      frame.period + " · " + (step.source ?? course.source).label;
    mustBe(section.querySelector(".lesson-visual"), HTMLElement, "observation visual").innerHTML = lessonVisual(step, frame, host.copy);
    mustBe(section.querySelector(".lesson-note"), HTMLElement, "observation note").textContent = frame.note;
    mustBe(section.querySelector("[data-frame-status]"), HTMLElement, "observation status").textContent = frame.period + ": " + frame.answer;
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
