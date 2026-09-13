import { escapeHtml } from "../text.ts";
import { must, mustBe } from "../errors.ts";
import { syncReadingNavigation } from "../app/nav.ts";
import { barExtent, learningNumber, lessonHref, readLessonLocation } from "./model.ts";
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
  const state: LearningState = { ...location, frames: new Map(), dataStarted: false };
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

export function lessonVisual(step: LearningStep, frame: LessonFrame, copy: CourseCopy): string {
  const { t } = copy;
  const values = step.frames.flatMap(item => item.rows.flatMap(row => (row.range ? [...row.range] : [row.value])));
  const signed = values.some(value => value !== null && value < 0);
  // Percentages describing wealth groups share one fixed 0–100 scale.
  const scale = step.visual === "families" ? [100] : values;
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
          : `<div class="lesson-bar-track${signed ? " is-signed" : ""}" aria-hidden="true"><span class="lesson-bar${interval ? " is-interval" : ""}" data-tone="${index % 6}" style="left:${left}%;width:${width}%"></span>${signed ? '<i class="lesson-zero"></i>' : ""}</div>`;
      return `<li><div class="lesson-row-label"><span>${escapeHtml(row.label)}${row.quality ? `<small class="lesson-quality">${escapeHtml(row.quality)}</small>` : ""}</span><strong>${escapeHtml(rowText(row, step, copy))}</strong></div>${chart}</li>`;
    })
    .join("");
  const families =
    step.visual !== "families"
      ? ""
      : `<div class="lesson-families" role="img" aria-label="${escapeHtml(t`100 famiglie ordinate dalla meno ricca alla più ricca`)}">${[...frame.rows]
          .reverse()
          .map((row, reverseIndex) =>
            Array.from({ length: row.population ?? 0 }, () => `<span aria-hidden="true" data-tone="${frame.rows.length - reverseIndex - 1}"></span>`).join("")
          )
          .join("")}</div>`;
  return `${families}<ul class="lesson-bars${step.visual === "equation" ? " lesson-equation" : ""}">${bars}</ul>${signed ? `<p class="lesson-scale">${t`La linea verticale indica lo zero. A sinistra i valori negativi, a destra quelli positivi.`}</p>` : ""}${step.frames.length > 1 ? `<p class="lesson-scale">${t`La scala resta uguale cambiando il confronto.`}</p>` : ""}`;
}

function renderLesson(host: ReadingHost, course: LearningCourse, focus = false): void {
  const {
    state,
    copy: { t },
    copy
  } = host;
  const step = must(course.steps[state.step], "active lesson");
  const frameIndex = state.frames.get(step.id) ?? 0;
  const frame = must(step.frames[frameIndex] ?? step.frames[0], "active lesson comparison");
  const current = window.location.pathname + window.location.search;
  const stepLink = (index: number): string => lessonHref(current, "lesson", must(course.steps[index], "lesson link").id);
  const date = new Intl.DateTimeFormat(copy.locale).format(new Date(course.source.retrievedAt));
  host.lesson.innerHTML = `<div class="lesson-layout">
    <article class="lesson-article">
      <div class="lesson-meta"><span>${escapeHtml(course.title)}</span><span>${t`Lezione ${state.step + 1} di ${course.steps.length}`}</span></div>
      <div class="lesson-progress" aria-hidden="true">${course.steps.map((_, index) => `<span${index <= state.step ? ' class="is-read"' : ""}></span>`).join("")}</div>
      <h1 tabindex="-1" data-lesson-heading>${escapeHtml(step.question)}</h1>
      <p class="lesson-answer">${escapeHtml(frame.answer)}</p>
      <p class="lesson-period">${escapeHtml(frame.period)} · ${escapeHtml(course.source.label)}</p>
      <div class="lesson-explanation">${step.explanation.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join("")}</div>
      <section class="lesson-interaction" aria-label="${escapeHtml(step.prompt)}">
        ${step.frames.length > 1 ? `<label class="lesson-frame-label" for="lesson-frame">${escapeHtml(step.prompt)}</label><select id="lesson-frame">${step.frames.map((item, index) => `<option value="${index}"${index === frameIndex ? " selected" : ""}>${escapeHtml(item.label)}</option>`).join("")}</select>` : `<p class="lesson-frame-label">${escapeHtml(step.prompt)}</p>`}
        <div class="lesson-visual" aria-live="polite">${lessonVisual(step, frame, copy)}</div>
        <p class="lesson-note">${escapeHtml(frame.note)}</p>
      </section>
      <p class="lesson-takeaway"><strong>${t`Da tenere a mente`}</strong>${escapeHtml(step.takeaway)}</p>
      <nav class="lesson-actions" aria-label="${t`Navigazione delle lezioni`}">
        ${state.step > 0 ? `<a class="lesson-previous" data-lesson-step="${state.step - 1}" href="${escapeHtml(stepLink(state.step - 1))}">← ${t`Indietro`}</a>` : `<a class="lesson-previous" href="${escapeHtml(host.homeHref)}">${t`Tutte le pillole`}</a>`}
        ${state.step + 1 < course.steps.length ? `<a class="lesson-next" data-lesson-step="${state.step + 1}" href="${escapeHtml(stepLink(state.step + 1))}">${t`Prossima lezione`} →</a>` : `<a class="lesson-next" data-reading-view="data" href="${escapeHtml(lessonHref(current, "data", step.id))}">${t`Ora guarda tutti i dati`} →</a>`}
      </nav>
      <details class="lesson-sources"><summary>${t`Fonti, metodo e dati originali`}</summary>
        <p>${escapeHtml(course.source.note)}</p><p>${t`Snapshot acquisito il ${date}.`}</p>
        <a href="${escapeHtml(course.source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(course.source.label)} ↗</a>
        <a href="${escapeHtml(course.source.snapshot)}" download>${t`Scarica lo snapshot JSON`}</a>
      </details>
    </article>
    <aside class="lesson-index" aria-label="${t`Dentro questa pillola`}">
      <p>${t`Dentro questa pillola`}</p><span class="lesson-duration">${t`Circa ${course.minutes} minuti`}</span>
      <ol>${course.steps.map((item, index) => `<li><a data-lesson-step="${index}" href="${escapeHtml(stepLink(index))}"${index === state.step ? ' aria-current="step"' : ""}><span>${index + 1}</span>${escapeHtml(item.label)}</a></li>`).join("")}</ol>
      <a class="lesson-skip" data-reading-view="data" href="${escapeHtml(lessonHref(current, "data", step.id))}">${t`Vai direttamente ai dati`} ↗</a>
    </aside>
  </div>`;
  if (focus) {
    const heading = mustBe(host.lesson.querySelector("[data-lesson-heading]"), HTMLElement, "lesson heading");
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  }
}

export function mountCourseReader(host: ReadingHost, course: LearningCourse): void {
  const updateFromUrl = (): void => {
    const location = readLessonLocation(
      window.location.search,
      course.steps.map(step => step.id)
    );
    host.state.view = location.view;
    host.state.step = location.step;
    applyReadingView(host);
    renderLesson(host, course);
  };
  const navigate = (view: ReadingView, index: number): void => {
    const step = must(course.steps[index], "destination lesson");
    window.history.pushState(null, "", lessonHref(window.location.pathname + window.location.search, view, step.id));
    host.state.view = view;
    host.state.step = index;
    applyReadingView(host);
    renderLesson(host, course, view === "lesson");
    if (view === "data") host.root.scrollIntoView({ block: "start" });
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
    if (!(event.target instanceof HTMLSelectElement) || event.target.id !== "lesson-frame") return;
    const step = must(course.steps[host.state.step], "selected lesson");
    const index = Number(event.target.value);
    if (!Number.isInteger(index) || index < 0 || index >= step.frames.length) return;
    host.state.frames.set(step.id, index);
    renderLesson(host, course);
    mustBe(host.lesson.querySelector("#lesson-frame"), HTMLSelectElement, "lesson frame").focus({ preventScroll: true });
  });
  window.addEventListener("popstate", updateFromUrl);
  updateFromUrl();
}

export function showCourseLoading(host: ReadingHost, question: string): void {
  const { t } = host.copy;
  host.lesson.innerHTML = `<div class="lesson-loading"><h1>${escapeHtml(question)}</h1><p role="status">${t`Caricamento della pillola dai dati ufficiali…`}</p></div>`;
}

export function showCourseError(host: ReadingHost): void {
  const { t } = host.copy;
  host.lesson.innerHTML = `<div class="lesson-loading" role="alert"><h1>${t`La pillola non è disponibile in questo momento`}</h1><p>${t`Non siamo riusciti a caricare la fonte. Puoi riprovare o aprire la vista completa dei dati.`}</p><a href="${escapeHtml(window.location.href)}">${t`Riprova`}</a> · <a href="${escapeHtml(lessonHref(window.location.pathname + window.location.search, "data"))}">${t`Apri tutti i dati`}</a></div>`;
}
