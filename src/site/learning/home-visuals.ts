import { escapeHtml } from "../text.ts";
import { localHref } from "../app/i18n.ts";
import { learningNumber, lessonHref } from "./model.ts";
import { lineGeometry, wealthCellFills } from "./home-insights.ts";
import type { HomeChart, HomeStoryChoice, WealthHeadline } from "./home-insights.ts";
import type { CourseCopy, LearningUnit } from "./types.ts";

export function homeTopicLinks(path: string, copy: CourseCopy, step?: string): string {
  const { t } = copy;
  return `<div class="home-links"><a class="home-primary" href="${escapeHtml(lessonHref(localHref(path), "lesson", step))}">${t`Capire il dato`} →</a><a href="${escapeHtml(lessonHref(localHref(path), "data", step))}">${t`Solo i dati`} →</a></div>`;
}

export function mountWealthHeadline(root: HTMLElement, headline: WealthHeadline, copy: CourseCopy): void {
  const { t } = copy;
  const panel = root.querySelector("[data-home-distribution]");
  const fact = root.querySelector("[data-home-headline]");
  const period = root.querySelector("[data-home-period]");
  if (!(panel instanceof HTMLElement) || !(fact instanceof HTMLElement)) return;
  panel.innerHTML = `<h2>${t`100 cubetti, tutta la ricchezza`}</h2><div class="home-group-picker" role="group" aria-label="${t`Scegli un gruppo di famiglie`}">${headline.groups.map(group => `<button type="button" data-wealth-group="${group.id}" aria-pressed="false">${escapeHtml(group.label)}</button>`).join("")}</div><div data-wealth-visual></div><p class="home-chart-note">${escapeHtml(headline.source.note)}</p>`;
  if (period) period.innerHTML = `${escapeHtml(headline.period)} · <a href="${escapeHtml(headline.source.url)}">${escapeHtml(headline.source.label)}</a>`;
  const render = (id: string): void => {
    const selected = headline.groups.find(group => group.id === id);
    if (!selected) return;
    const number = learningNumber(selected.share, "percent", copy);
    fact.innerHTML = `<p class="home-big-number" data-home-fact data-missing="${String(selected.share === null)}">${escapeHtml(number)}</p><p class="home-stat-answer">${selected.share === null ? t`La fonte non pubblica la quota di patrimonio di questo gruppo.` : escapeHtml(selected.answer)}</p>`;
    panel.querySelectorAll("[data-wealth-group]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-wealth-group") === id));
    });
    const visual = panel.querySelector("[data-wealth-visual]");
    if (!(visual instanceof HTMLElement)) return;
    const fills = wealthCellFills(selected.share);
    visual.innerHTML =
      fills.length === 0
        ? `<p class="home-chart-note">${t`Il confronto grafico non è disponibile per queste quote. I valori pubblicati restano elencati.`}</p>`
        : `<div class="home-wealth-grid" data-tone="${headline.groups.findIndex(group => group.id === id)}" role="img" aria-label="${escapeHtml(selected.label)}: ${escapeHtml(number)}">${fills.map(fill => `<span style="--share-fill:${fill}%" aria-hidden="true"></span>`).join("")}</div><p class="home-chart-note">${t`Ogni cubetto è l’1% della ricchezza totale. Si illumina la quota del gruppo selezionato.`}</p>`;
    visual.insertAdjacentHTML("beforeend", `<p class="home-selected-share">${escapeHtml(selected.label)} <strong>${escapeHtml(number)}</strong></p>`);
  };
  panel.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button[data-wealth-group]");
    if (button instanceof HTMLButtonElement) render(button.dataset["wealthGroup"] ?? "bottom");
  });
  render("bottom");
}

function metric(value: number | null, unit: LearningUnit, copy: CourseCopy): string {
  const { t } = copy;
  if (value === null || unit !== "billion") return escapeHtml(learningNumber(value, unit, copy));
  return `${escapeHtml(learningNumber(value, "index", copy))}<span class="home-metric-unit">${t`miliardi €`}</span>`;
}
function chartMarkup(chart: HomeChart, label: string, copy: CourseCopy): string {
  const { t } = copy;
  if (chart.kind === "bars")
    return `<figure class="home-chart"><figcaption>${escapeHtml(label)}</figcaption><ul class="home-mini-bars">${chart.rows.map((row, tone) => `<li><div class="home-bar-label"><span>${escapeHtml(row.label)}</span><strong>${escapeHtml(learningNumber(row.value, "percent", copy))}</strong></div>${row.value === null ? "" : `<div class="home-bar-track" aria-hidden="true"><span class="home-bar-fill" data-tone="${tone}" style="width:${(row.value / chart.maximum) * 100}%"></span></div>`}</li>`).join("")}</ul><div class="home-chart-scale" aria-hidden="true"><span>0%</span><span>${escapeHtml(learningNumber(chart.maximum, "percent", copy))}</span></div></figure>`;
  const geometry = lineGeometry(chart.series, chart.scale);
  const first = chart.periods[0] ?? "";
  const last = chart.periods.at(-1) ?? "";
  return `<figure class="home-chart"><figcaption>${escapeHtml(label)}</figcaption><svg class="home-line-chart" viewBox="0 0 320 180" role="img" aria-label="${escapeHtml(label)} · ${escapeHtml(first)} / ${escapeHtml(last)}"><line class="home-gridline" x1="40" x2="306" y1="14" y2="14"/><line class="home-gridline" x1="40" x2="306" y1="158" y2="158"/><text x="34" y="18" text-anchor="end">${geometry.maximum}</text><text x="34" y="162" text-anchor="end">${geometry.minimum}</text><line class="home-reference" x1="40" x2="306" y1="${geometry.referenceY}" y2="${geometry.referenceY}"/>${geometry.minimum < 100 && geometry.maximum > 100 ? `<text x="34" y="${geometry.referenceY + 4}" text-anchor="end">100</text>` : ""}${geometry.paths.map((path, tone) => `<path class="home-line" data-tone="${tone}" d="${path}"/>`).join("")}<text x="40" y="177">${escapeHtml(first)}</text><text x="306" y="177" text-anchor="end">${escapeHtml(last)}</text></svg><div class="home-line-legend">${chart.series.map((line, tone) => `<span><i class="home-swatch" data-tone="${tone}" aria-hidden="true"></i>${escapeHtml(line.label)}<strong>${escapeHtml(learningNumber(line.values.filter(value => value !== null).at(-1) ?? null, "index", copy))}</strong></span>`).join("")}</div><p class="home-chart-note">${t`La linea tratteggiata a 100 indica la media del 2015.`}</p></figure>`;
}

export function mountHomeStory(target: HTMLElement, choices: readonly HomeStoryChoice[], copy: CourseCopy): void {
  const { t } = copy;
  const initial = choices[0];
  if (!initial) return;
  // Keep controls mounted so switching periods preserves keyboard focus.
  target.innerHTML = `<div class="home-chapter-body"><div class="home-story-copy" data-home-story-copy aria-live="polite"></div><div class="home-story-visual">${choices.length > 1 ? `<div class="home-story-controls"><p>${t`Confronta nel tempo`}</p><div class="home-period-picker" role="group" aria-label="${t`Confronta nel tempo`}">${choices.map(item => `<button type="button" data-period="${escapeHtml(item.id)}" aria-pressed="false">${escapeHtml(item.label)}</button>`).join("")}</div></div>` : ""}<div data-home-chart></div></div></div><div class="home-chapter-footer"><p class="home-story-note" data-home-note></p><div><details class="home-story-method"><summary>${t`Fonte e metodo`}</summary><div data-home-method></div></details><div data-home-topic-links></div></div></div>`;
  const storyCopy = target.querySelector("[data-home-story-copy]");
  const chart = target.querySelector("[data-home-chart]");
  const note = target.querySelector("[data-home-note]");
  const method = target.querySelector("[data-home-method]");
  const links = target.querySelector("[data-home-topic-links]");
  if (
    !(storyCopy instanceof HTMLElement) ||
    !(chart instanceof HTMLElement) ||
    !(note instanceof HTMLElement) ||
    !(method instanceof HTMLElement) ||
    !(links instanceof HTMLElement)
  )
    return;
  const render = (choice: HomeStoryChoice): void => {
    const story = choice.story;
    storyCopy.innerHTML = `<h2>${escapeHtml(story.question)}</h2><p class="home-story-metric">${story.id === "crescita" && story.value !== null && story.value > 0 ? "+" : ""}${metric(story.value, story.unit, copy)}</p><p class="home-story-answer">${escapeHtml(story.answer)}</p><p class="home-story-period">${t`Periodo del dato`}: ${escapeHtml(story.period)}</p><p class="home-story-source"><a href="${escapeHtml(story.source.url)}">${escapeHtml(story.source.label)}</a></p>`;
    chart.innerHTML = chartMarkup(story.chart, story.chartLabel, copy);
    note.textContent = story.note;
    method.innerHTML = `<p>${escapeHtml(story.source.note)}</p><p>${t`Dati acquisiti il ${escapeHtml(new Date(story.source.retrievedAt).toLocaleDateString(copy.locale))}.`}</p><a href="${escapeHtml(story.source.snapshot)}">${t`Scarica lo snapshot JSON`}</a>`;
    links.innerHTML = homeTopicLinks("/" + story.id, copy, story.step);
    target.querySelectorAll("[data-period]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-period") === choice.id));
    });
  };
  render(initial);
  if (choices.length > 1)
    target.addEventListener("click", event => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest("button[data-period]");
      if (!(button instanceof HTMLButtonElement)) return;
      const choice = choices.find(item => item.id === button.dataset["period"]);
      if (choice) render(choice);
    });
}
