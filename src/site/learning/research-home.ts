import type { CourseCopy } from "./types.ts";
import type { ResearchHomeStory } from "./research-home-insights.ts";
import { must } from "../errors.ts";
import { escapeHtml } from "../text.ts";
import { curriculumEntries } from "./curriculum.ts";
import { homeTopicLinks } from "./home-visuals.ts";
import { learningNumber } from "./model.ts";

export function mountResearchHome(target: HTMLElement, story: ResearchHomeStory, copy: CourseCopy, lead = false): void {
  const { t } = copy;
  const entry = must(
    curriculumEntries(copy).find(item => item.id === story.id),
    "home curriculum entry"
  );
  const heading = lead ? "h1" : "h2";
  const number = learningNumber(story.value, story.unit === "billion" || story.unit === "points" ? "index" : story.unit, copy);
  const unitLabel = story.unit === "billion" ? t`miliardi €` : story.unit === "points" ? t`punti percentuali` : "";
  const unit = unitLabel ? '<span class="home-metric-unit">' + escapeHtml(unitLabel) + "</span>" : "";
  const chart = story.rows
    .map(
      (row, index) =>
        '<li><div class="home-bar-label"><span>' +
        escapeHtml(row.label) +
        "</span><strong>" +
        escapeHtml(learningNumber(row.value, story.chartUnit, copy)) +
        "</strong></div>" +
        (row.value === null
          ? ""
          : '<div class="home-bar-track" aria-hidden="true"><span class="home-bar-fill" data-tone="' +
            String(index) +
            '" style="width:' +
            String(Math.max(0, Math.min(100, (row.value / story.maximum) * 100))) +
            '%"></span></div>') +
        (row.quality ? '<p class="home-chart-note">' + escapeHtml(row.quality) + "</p>" : "") +
        "</li>"
    )
    .join("");
  target.innerHTML =
    '<div class="home-chapter-body"><div class="home-story-copy"><p class="home-research-context">' +
    escapeHtml(story.context) +
    "</p><" +
    heading +
    ">" +
    escapeHtml(entry.question) +
    "</" +
    heading +
    '><p class="home-story-metric" data-home-fact data-missing="' +
    String(story.value === null) +
    '">' +
    escapeHtml(number) +
    unit +
    '</p><p class="home-story-answer">' +
    escapeHtml(story.answer) +
    '</p><p class="home-story-period">' +
    escapeHtml(story.period) +
    '</p></div><div class="home-story-visual"><figure class="home-chart"><figcaption>' +
    escapeHtml(story.chartLabel) +
    '</figcaption><ul class="home-mini-bars">' +
    chart +
    '</ul><div class="home-chart-scale" aria-hidden="true"><span>0</span><span>' +
    escapeHtml(learningNumber(story.maximum, story.chartUnit, copy)) +
    '</span></div></figure><p class="home-research-prompt">' +
    escapeHtml(story.prompt) +
    '</p></div></div><div class="home-chapter-footer"><p class="home-story-note">' +
    escapeHtml(story.source.note) +
    ' <a href="' +
    escapeHtml(story.source.url) +
    '">' +
    escapeHtml(story.source.label) +
    "</a></p>" +
    homeTopicLinks("/" + story.id, copy) +
    "</div>";
}
