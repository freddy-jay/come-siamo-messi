import { NAV_GROUPS, NAV_LINKS, syncReadingNavigation } from "../app/nav.ts";
import { localHref } from "../app/i18n.ts";
import { isCivicEvidenceSnapshot, isPublishedEvidenceSnapshot, isWealthSnapshot } from "../types.ts";
import { escapeHtml } from "../text.ts";
import { lessonHref, readLessonLocation } from "./model.ts";
import { createWealthHeadline } from "./home-insights.ts";
import { homeTopicLinks, mountWealthHeadline } from "./home-visuals.ts";
import { curriculumEntries, curriculumGroups } from "./curriculum.ts";
import { debtHomeStory, europeHomeStory, pensionHomeStory, wageHomeStory } from "./research-home-insights.ts";
import { mountResearchHome } from "./research-home.ts";
import type { CourseCopy } from "./types.ts";
import type { SnapshotLoader } from "./loader.ts";

/** The lesson path follows reader needs; direct data keeps the page registry. */
export async function mountLearningHome(root: HTMLElement, copy: CourseCopy, load: SnapshotLoader): Promise<void> {
  const { t } = copy;
  const renderCatalog = (): void => {
    syncReadingNavigation();
    const view = readLessonLocation(window.location.search, []).view;
    const catalog = root.querySelector("[data-course-catalog]");
    if (!(catalog instanceof HTMLElement)) return;
    root.dataset["readingView"] = view;
    const feed = root.querySelector(".home-feed");
    if (feed instanceof HTMLElement) feed.hidden = view === "data";
    let heading = root.querySelector("[data-catalog-title]");
    const headingTag = view === "data" ? "H1" : "H2";
    if (heading && heading.tagName !== headingTag) {
      const replacement = document.createElement(view === "data" ? "h1" : "h2");
      replacement.dataset["catalogTitle"] = "";
      heading.replaceWith(replacement);
      heading = replacement;
    }
    if (heading) heading.textContent = view === "data" ? t`Tutti i temi, direttamente nei dati` : t`Capire cosa c’entra lo Stato con la tua vita`;
    const description = root.querySelector(".learning-catalog-heading > p:last-child");
    if (description)
      description.textContent =
        view === "data"
          ? t`Scegli un tema per vedere grafici, tabelle e fonti. Puoi passare alla pillola in qualsiasi momento.`
          : t`Parti da una domanda che ti riguarda. Ogni pillola dà una risposta, mostra il meccanismo e lascia un criterio da usare altrove.`;
    root.querySelectorAll("[data-home-view]").forEach(link => {
      if (link.getAttribute("data-home-view") === view) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (view === "lesson") {
      const entries = curriculumEntries(copy);
      catalog.innerHTML = curriculumGroups(copy)
        .map(
          group =>
            '<section class="course-group"><h3>' +
            escapeHtml(group.label) +
            '</h3><p class="course-group-description">' +
            escapeHtml(group.description) +
            '</p><div class="course-grid">' +
            entries
              .filter(entry => entry.need === group.id)
              .map(entry => {
                const path = localHref("/" + entry.id);
                return (
                  '<article class="course-card"><span class="course-number">' +
                  String(entries.indexOf(entry) + 1).padStart(2, "0") +
                  '</span><h4><a href="' +
                  escapeHtml(lessonHref(path, "lesson")) +
                  '">' +
                  escapeHtml(entry.question) +
                  "</a></h4><p>" +
                  escapeHtml(entry.capability) +
                  '</p><div class="course-links"><a class="course-primary" href="' +
                  escapeHtml(lessonHref(path, "lesson")) +
                  '">' +
                  t`Apri la pillola` +
                  ' →</a><a href="' +
                  escapeHtml(lessonHref(path, "data")) +
                  '">' +
                  t`Solo i dati` +
                  "</a></div></article>"
                );
              })
              .join("") +
            "</div></section>"
        )
        .join("");
      return;
    }
    catalog.innerHTML =
      NAV_GROUPS.map(
        group =>
          `<section class="course-group"><h3>${escapeHtml(group.label)}</h3><div class="course-grid">${NAV_LINKS.filter(link => link.group === group.id)
            .map(
              (link, index) => `<article class="course-card">
      <span class="course-number">${String(index + 1).padStart(2, "0")} / ${escapeHtml(link.label)}</span>
      <h4><a href="${escapeHtml(lessonHref(localHref(link.href), view))}">${escapeHtml(link.question)}</a></h4>
      <p>${escapeHtml(link.blurb)}</p>
      <div class="course-links"><a class="course-primary" href="${escapeHtml(lessonHref(localHref(link.href), view))}">${t`Apri i dati`} →</a><a href="${escapeHtml(lessonHref(localHref(link.href), "lesson"))}">${t`Leggi le lezioni`}</a></div>
    </article>`
            )
            .join("")}</div></section>`
      ).join("") +
      `<aside class="course-source-card"><div><h3>${t`Da dove vengono questi dati?`}</h3><p>${t`Come leggere le fonti, distinguere le pubblicazioni e trovare i dati originali.`}</p></div><a href="${escapeHtml(lessonHref(localHref("/catalogo"), view))}">${t`Apri il catalogo`} →</a></aside>`;
  };
  root.addEventListener("click", event => {
    if (!(event.target instanceof Element) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[data-home-view]");
    if (!(link instanceof HTMLAnchorElement)) return;
    event.preventDefault();
    window.history.pushState(null, "", link.href);
    renderCatalog();
    const hash = new URL(link.href).hash;
    if (hash) root.querySelector(hash)?.scrollIntoView({ block: "start" });
  });
  window.addEventListener("popstate", renderCatalog);
  renderCatalog();
  const fail = (selector: string, path: string, error: unknown): void => {
    console.error(error);
    const container = root.querySelector(selector);
    if (container) container.innerHTML = `<p class="home-story-error">${t`Questo dato non è disponibile in questo momento.`}</p>${homeTopicLinks(path, copy)}`;
  };
  const published = load("/data/published-evidence.json", isPublishedEvidenceSnapshot);
  const civic = load("/data/civic-evidence.json", isCivicEvidenceSnapshot);
  // Independent sources render independently: one unavailable snapshot cannot hide the others.
  await Promise.all([
    load("/data/wealth.json", isWealthSnapshot)
      .then(snapshot => {
        mountWealthHeadline(root, createWealthHeadline(snapshot, copy), copy);
      })
      .catch((error: unknown) => {
        console.error(error);
        const fact = root.querySelector("[data-home-headline]");
        if (fact) fact.innerHTML = `<p class="home-stat-answer">${t`Questo dato non è disponibile in questo momento.`}</p>`;
        const panel = root.querySelector("[data-home-distribution]");
        if (panel) panel.textContent = t`Il confronto sulla ricchezza non è disponibile. Puoi continuare con gli altri temi.`;
      }),
    civic
      .then(snapshot => {
        const target = root.querySelector('[data-home-story="debt"]');
        if (target instanceof HTMLElement) mountResearchHome(target, debtHomeStory(snapshot, copy), copy);
      })
      .catch((error: unknown) => {
        fail('[data-home-story="debt"]', "/debito-pubblico", error);
      }),
    civic
      .then(snapshot => {
        const target = root.querySelector('[data-research-home="europe"]');
        if (target instanceof HTMLElement) mountResearchHome(target, europeHomeStory(snapshot, copy), copy);
      })
      .catch((error: unknown) => {
        fail('[data-research-home="europe"]', "/europa", error);
      }),
    published
      .then(snapshot => {
        const target = root.querySelector('[data-research-home="pensions"]');
        if (target instanceof HTMLElement) mountResearchHome(target, pensionHomeStory(snapshot, copy), copy, true);
      })
      .catch((error: unknown) => {
        fail('[data-research-home="pensions"]', "/pensioni", error);
      }),
    published
      .then(snapshot => {
        const target = root.querySelector('[data-research-home="purchasing-power"]');
        if (target instanceof HTMLElement) mountResearchHome(target, wageHomeStory(snapshot, copy), copy);
      })
      .catch((error: unknown) => {
        fail('[data-research-home="purchasing-power"]', "/crescita", error);
      })
  ]);
}
