import { escapeHtml } from "../text.ts";
import { localHref } from "../app/i18n.ts";
import { learningNumber, lessonHref } from "./model.ts";
import { lineGeometry } from "./home-insights.ts";
import type { HomeChart, HomeStory, WealthHeadline } from "./home-insights.ts";
import type { CourseCopy, LearningUnit } from "./types.ts";

export function homeTopicLinks(path: string, copy: CourseCopy, step?: string): string {
  const { t } = copy;
  return `<div class="home-links"><a class="home-primary" href="${escapeHtml(lessonHref(localHref(path), "lesson", step))}">${t`Capire il dato`} →</a><a href="${escapeHtml(lessonHref(localHref(path), "data", step))}">${t`Solo i dati`} →</a></div>`;
}

/** Group selection changes emphasis, never the geometry or the underlying shares. */
export function mountWealthHeadline(root: HTMLElement, headline: WealthHeadline, copy: CourseCopy): void {
  const { t } = copy;
  const panel = root.querySelector("[data-home-distribution]");
  const fact = root.querySelector("[data-home-headline]");
  const period = root.querySelector("[data-home-period]");
  if (!(panel instanceof HTMLElement) || !fact) return;
  panel.innerHTML = `<h2>${t`Stesse famiglie. Due proporzioni.`}</h2>
    <div class="home-group-picker" role="group" aria-label="${t`Scegli un gruppo di famiglie`}">${headline.groups.map(group => `<button type="button" data-wealth-group="${group.id}" aria-pressed="false">${escapeHtml(group.label)}</button>`).join("")}</div>
    <div data-wealth-visual></div><p class="home-chart-note">${escapeHtml(headline.source.note)}</p>`;
  if (period) period.innerHTML = `${escapeHtml(headline.period)} · <a href="${escapeHtml(headline.source.url)}">${escapeHtml(headline.source.label)}</a>`;
  const render = (id: string): void => {
    const selected = headline.groups.find(group => group.id === id);
    if (!selected) return;
    const number = learningNumber(selected.share, "percent", copy);
    fact.innerHTML = `<p class="home-big-number" data-home-fact data-missing="${selected.share === null}">${escapeHtml(number)}</p><p class="home-stat-answer">${selected.share === null ? t`La fonte non pubblica la quota di patrimonio di questo gruppo.` : escapeHtml(selected.answer)}</p>`;
    panel.querySelectorAll("[data-wealth-group]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-wealth-group") === id));
    });
    const visual = panel.querySelector("[data-wealth-visual]");
    if (!visual) return;
    const canStack = headline.groups.every(group => group.share !== null && group.share >= 0 && group.share <= 100);
    visual.innerHTML = `<p class="home-chart-label">${t`Su 100 famiglie`}</p>
      <div class="home-family-grid" aria-hidden="true">${headline.groups.map((group, tone) => Array.from({ length: group.population }, () => `<span data-tone="${tone}" data-active="${group.id === id}"></span>`).join("")).join("")}</div>
      <p class="home-chart-note">${t`Ogni quadratino è una famiglia su cento. Il gruppo selezionato ne conta ${selected.population}.`}</p>
      <p class="home-chart-label">${t`Come si divide il patrimonio netto`}</p>
      ${canStack ? `<div class="home-wealth-bar" aria-hidden="true">${headline.groups.map((group, tone) => `<span data-tone="${tone}" data-active="${group.id === id}" style="width:${group.share}%"></span>`).join("")}</div>` : `<p class="home-chart-note">${t`Il confronto grafico non è disponibile per queste quote. I valori pubblicati restano elencati.`}</p>`}
      <div class="home-wealth-legend">${headline.groups.map((group, tone) => `<span><span><i class="home-swatch" data-tone="${tone}" aria-hidden="true"></i> ${escapeHtml(group.label)}</span><strong>${escapeHtml(learningNumber(group.share, "percent", copy))}</strong></span>`).join("")}</div>`;
  };
  panel.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button[data-wealth-group]");
    if (button instanceof HTMLButtonElement) render(button.dataset["wealthGroup"] ?? "top");
  });
  render("top");
}

function metric(value: number | null, unit: LearningUnit, copy: CourseCopy): string {
  const { t } = copy;
  if (value === null || unit !== "billion") return escapeHtml(learningNumber(value, unit, copy));
  return `${escapeHtml(learningNumber(value, "index", copy))}<span class="home-metric-unit">${t`miliardi €`}</span>`;
}

function renderChart(chart: HomeChart, label: string, copy: CourseCopy): string {
  const { t } = copy;
  if (chart.kind === "bars")
    return `<figure class="home-chart"><figcaption>${escapeHtml(label)}</figcaption>
    <ul class="home-mini-bars">${chart.rows.map((row, tone) => `<li><div class="home-bar-label"><span>${escapeHtml(row.label)}</span><strong>${escapeHtml(learningNumber(row.value, "percent", copy))}</strong></div>${row.value === null ? "" : `<div class="home-bar-track" aria-hidden="true"><span class="home-bar-fill" data-tone="${tone}" style="width:${(row.value / chart.maximum) * 100}%"></span></div>`}</li>`).join("")}</ul>
    <div class="home-chart-scale" aria-hidden="true"><span>0%</span><span>${escapeHtml(learningNumber(chart.maximum, "percent", copy))}</span></div></figure>`;
  const geometry = lineGeometry(chart.series);
  const first = chart.periods[0] ?? "";
  const last = chart.periods.at(-1) ?? "";
  return `<figure class="home-chart"><figcaption>${escapeHtml(label)}</figcaption>
    <svg class="home-line-chart" viewBox="0 0 320 180" role="img" aria-label="${escapeHtml(label + ". " + first + " → " + last)}">
      <line class="home-gridline" x1="40" x2="306" y1="14" y2="14"/><line class="home-gridline" x1="40" x2="306" y1="158" y2="158"/>
      <text x="34" y="18" text-anchor="end">${geometry.maximum}</text><text x="34" y="162" text-anchor="end">${geometry.minimum}</text>
      <line class="home-reference" x1="40" x2="306" y1="${geometry.referenceY}" y2="${geometry.referenceY}"/>
      ${geometry.minimum < 100 && geometry.maximum > 100 ? `<text x="34" y="${geometry.referenceY + 4}" text-anchor="end">100</text>` : ""}
      ${geometry.paths.map((path, tone) => `<path class="home-line" data-tone="${tone}" d="${path}"/>`).join("")}
      <text x="40" y="177">${escapeHtml(first)}</text><text x="306" y="177" text-anchor="end">${escapeHtml(last)}</text>
    </svg><div class="home-line-legend">${chart.series.map((line, tone) => `<span><i class="home-swatch" data-tone="${tone}" aria-hidden="true"></i> ${escapeHtml(line.label)}<strong>${escapeHtml(learningNumber(line.values.at(-1) ?? null, "index", copy))}</strong></span>`).join("")}</div><p class="home-chart-note">${t`La linea tratteggiata a 100 indica la media del 2015.`}</p></figure>`;
}

export function renderHomeStory(story: HomeStory, copy: CourseCopy): string {
  const { t } = copy;
  return `<p class="learning-eyebrow">${escapeHtml(story.category)}</p><h3>${escapeHtml(story.question)}</h3>
    <p class="home-story-metric">${story.id === "crescita" && story.value !== null && story.value > 0 ? "+" : ""}${metric(story.value, story.unit, copy)}</p><p class="home-story-answer">${escapeHtml(story.answer)}</p>
    <p class="home-story-period">${t`Periodo del dato`}: ${escapeHtml(story.period)}</p>
    ${renderChart(story.chart, story.chartLabel, copy)}
    <p class="home-story-note">${escapeHtml(story.note)}</p>
    <details><summary>${t`Fonte e metodo`}</summary><p>${escapeHtml(story.source.note)}</p><a href="${escapeHtml(story.source.snapshot)}">${t`Scarica lo snapshot JSON`}</a><p>${t`Dati acquisiti il ${new Date(story.source.retrievedAt).toLocaleDateString(copy.locale)}`}</p></details>
    <p class="home-story-source"><a href="${escapeHtml(story.source.url)}">${escapeHtml(story.source.label)}</a></p>
    ${homeTopicLinks("/" + story.id, copy, story.step)}`;
}
