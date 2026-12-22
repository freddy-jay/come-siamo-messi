// Il catalogo dei dati aperti del MEF su BDAP, in fondo a /catalogo («Da dove vengono i numeri?»), dentro
// un dettaglio chiuso: ricerca e filtri sulle famiglie di dataset, le schede, la finestra di dettaglio e
// l'atlante dei sistemi. La mappa delle fonti sopra è HTML statico (scripts/build-sources.ts).

import type { AppContext } from "../context.ts";
import { must, mustBe } from "../errors.ts";
import type {
  AtlasSnapshot,
  CatalogCount,
  CatalogDataset,
  CatalogFamily,
  CatalogFilters,
  CatalogIndexSnapshot,
  CatalogMode,
  CatalogResource,
  CatalogSnapshot
} from "../types.ts";
import { countLabel, escapeHtml, escapeLabel, formatBytes, formatDate, normalizeSearch, numberFormatter } from "./format.ts";
import { dataLabel, t } from "./i18n.ts";
import { pageSize } from "./state.ts";
import { fetchSnapshot } from "../fetch-snapshot.ts";
import { scrollToHash } from "../page-module.ts";
import { SNAPSHOTS } from "../snapshots.ts";

function populateSelect(select: HTMLSelectElement, values: readonly CatalogCount[]): void {
  select.insertAdjacentHTML(
    "beforeend",
    values.map(({ name, count }) => `<option value="${escapeHtml(name)}">${escapeHtml(dataLabel(name))} · ${numberFormatter.format(count)}</option>`).join("")
  );
}

// I menu dei filtri e le pillole dei temi, dai conteggi del catalogo. Prima qui si scrivevano anche
// i conteggi in cima alla pagina e la quota delle pubblicazioni sui conti dello Stato: la consegna li
// toglie, perché il numero di file che il MEF pubblica non dice niente sulla qualità dei dati.
export function renderSummary(ctx: AppContext): void {
  const { elements } = ctx;
  const { stats } = must(ctx.state.catalogIndex ?? ctx.state.catalog, "catalog-families.json");
  populateSelect(must(elements.contentFilter, "#content-filter"), stats.contentTypes);
  populateSelect(must(elements.themeFilter, "#theme-filter"), stats.themes);

  // data-theme porta il nome grezzo del tema, non quello tradotto: è il valore con cui
  // populateSelect riempie #theme-filter ed è il campo su cui filtra filteredItems. In
  // inglese la tessera scriveva l'etichetta tradotta, nessuna opzione combaciava e il
  // filtro si azzerava invece di applicarsi. La traduzione resta solo nel testo visibile.
  must(elements.themeStrip, "#theme-strip").innerHTML = stats.themes
    .slice(0, 6)
    .map(
      (theme, index) => `
    <button class="theme-pill" type="button" data-theme="${escapeHtml(theme.name)}">
      <span>0${index + 1}</span>
      <strong>${escapeHtml(dataLabel(theme.name))}</strong>
      <small>${numberFormatter.format(theme.count)}</small>
    </button>
  `
    )
    .join("");
}

// Il risultato dei filtri porta con sé quale delle due liste è stata filtrata: una famiglia
// e una pubblicazione si disegnano con due schede diverse, e il tipo lo dice invece di
// lasciarlo dedurre da state.mode una seconda volta.
interface FilteredFamilies {
  readonly mode: "families";
  readonly items: readonly CatalogFamily[];
}

interface FilteredDatasets {
  readonly mode: "datasets";
  readonly items: readonly CatalogDataset[];
}

// Le pubblicazioni stanno in catalog.json, che arriva solo quando il lettore le chiede: finché non
// c'è, la vista «Pubblicazioni» aspetta invece di dire «nessun risultato».
interface FilteredWaiting {
  readonly mode: "waiting";
}

type FilteredItems = FilteredFamilies | FilteredDatasets | FilteredWaiting;

// I filtri confrontano i valori del catalogo (in italiano, come li scrive sync-catalog.ts), mai le
// etichette tradotte: in inglese «Monthly» non è un valore dei dati, e il menu in inglese dava zero
// famiglie. Esportata perché i test provano i menu delle due lingue contro catalog.json.
export function matchesCatalogFilters(
  filters: CatalogFilters,
  tokens: readonly string[],
  item: CatalogFamily | CatalogDataset,
  cadences: readonly string[]
): boolean {
  if (filters.content && item.contentType !== filters.content) return false;
  if (filters.theme && item.theme !== filters.theme) return false;
  if (filters.cadence && !cadences.includes(filters.cadence)) return false;
  return matchesCatalogSearch(tokens, item, cadences);
}

// Le parole cercate, senza accenti e in minuscolo: la stessa forma della stringa in cui si cercano.
export function catalogSearchTokens(query: string): readonly string[] {
  return normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
}

// Una scheda risponde alla ricerca se contiene tutte le parole. Esportata perché i test provano
// contro catalog.json le parole che il segnaposto della ricerca suggerisce: «stipendi» non
// trovava niente. Tema, contenuto e copertura entrano anche con l'etichetta che la scheda mostra
// (dataLabel): in inglese «monthly» trova le famiglie mensili come «mensile» in italiano.
export function matchesCatalogSearch(tokens: readonly string[], item: CatalogFamily | CatalogDataset, cadences: readonly string[]): boolean {
  if (!tokens.length) return true;
  // Le famiglie non hanno il codice del rendiconto: nella stringa cercata quella casella
  // resta vuota, esattamente come prima, perché join() la salta senza toglierla.
  const code = "code" in item ? item.code : undefined;
  const labels = [item.theme, item.contentType, ...cadences].flatMap(value => [value, dataLabel(value)]);
  const haystack = normalizeSearch([item.title, item.description, code, ...labels, ...item.tags].join(" "));
  return tokens.every(token => haystack.includes(token));
}

function filteredItems(ctx: AppContext): FilteredItems {
  const { filters } = ctx.state;
  const tokens = catalogSearchTokens(filters.search);
  if (ctx.state.mode === "families") {
    const index = must(ctx.state.catalogIndex ?? ctx.state.catalog, "catalog-families.json");
    return { mode: "families", items: index.families.filter(item => matchesCatalogFilters(filters, tokens, item, item.cadences)) };
  }
  const catalog = ctx.state.catalog;
  if (catalog === null) return { mode: "waiting" };
  return { mode: "datasets", items: catalog.datasets.filter(item => matchesCatalogFilters(filters, tokens, item, [item.temporal.cadence])) };
}

// La descrizione della famiglia è quella di un solo membro del gruppo (sync-catalog.ts
// prende members[0], che non è né il più recente né una sintesi), quindi può nominare una
// sola regione o un solo anno mentre accanto sta il conteggio di tutto il gruppo: "260
// pubblicazioni" sopra un testo che parla solo della Puglia. Sulla scheda togliamo la coda
// tecnica ("- Dati osservati al GG/MM/AAAA. - [CODICE]") e diciamo da dove viene il testo;
// la finestra di dettaglio continua a mostrare la descrizione MEF intera, non tagliata.
function familyDescription(family: CatalogFamily): string {
  const raw = (family.description || "").trim();
  const cleaned = raw
    .replace(/\s*-\s*Dati osservati al\s*\d{1,2}\/\d{1,2}\/\d{4}\.?/i, "")
    .replace(/\s*-?\s*\[[A-Za-z0-9_]+\]\s*$/, "")
    .trim();
  return cleaned || raw;
}

function familyCard(family: CatalogFamily): string {
  const period =
    family.yearStart && family.yearEnd
      ? family.yearStart === family.yearEnd
        ? family.yearStart
        : `${family.yearStart}–${family.yearEnd}`
      : family.cadences.map(dataLabel).join(", ");
  const description = familyDescription(family);
  return `
    <article class="dataset-card family-card">
      <div class="dataset-meta">
        <span class="content-badge">${escapeHtml(dataLabel(family.contentType))}</span>
        <span class="edition-count">${countLabel(family.datasetCount, t`pubblicazione`, t`pubblicazioni`)}</span>
      </div>
      <p class="dataset-theme">${escapeHtml(dataLabel(family.theme))}</p>
      <h3>${escapeLabel(family.title)}</h3>
      <p>${description ? escapeLabel(description) : t`Descrizione non disponibile nei metadati.`}</p>
      <div class="dataset-facts">
        <span><b>${t`Periodo catalogo`}</b>${escapeHtml(String(period || t`n.d.`))}</span>
        <span><b>${t`Formato`}</b>${escapeHtml(family.formats.join(", ") || t`n.d.`)}</span>
      </div>
      <button type="button" class="card-link" data-family-id="${escapeHtml(family.id)}">${t`Capire questa famiglia`} <span aria-hidden="true">→</span></button>
    </article>
  `;
}

function datasetCard(dataset: CatalogDataset): string {
  const years = dataset.temporal.years;
  // Con più di un anno i due estremi ci sono di sicuro: must() lo dice una volta sola,
  // invece di lasciar scrivere "undefined" dentro la scheda.
  const period =
    years.length > 1 ? `${must(years[0], "primo anno del dataset")}–${must(years.at(-1), "ultimo anno del dataset")}` : (years[0] ?? dataset.temporal.cadence);
  const formats = dataset.formats.slice(0, 3);
  return `
    <article class="dataset-card">
      <div class="dataset-meta">
        <span class="content-badge">${escapeHtml(dataLabel(dataset.contentType))}</span>
        <time datetime="${escapeHtml(dataset.updated)}">${escapeHtml(formatDate(dataset.updated))}</time>
      </div>
      <p class="dataset-theme">${escapeHtml(dataLabel(dataset.theme))}</p>
      <h3>${escapeLabel(dataset.title)}</h3>
      <p>${escapeLabel(dataset.description || t`Descrizione non disponibile nei metadati.`)}</p>
      <div class="dataset-facts">
        <span><b>${t`Periodo`}</b>${escapeHtml(String(period))}</span>
        <span><b>${t`Formato`}</b>${escapeHtml(formats.join(", ") || t`n.d.`)}</span>
      </div>
      <button type="button" class="card-link" data-dataset-id="${escapeHtml(dataset.id)}">${t`Apri la scheda`} <span aria-hidden="true">→</span></button>
    </article>
  `;
}

// Le famiglie alla prima resa (D38): cinque, poi «Mostra altre» ne aggiunge una pagina alla volta.
// Cinque bastano a far capire che cos'è una famiglia; le altre duecento si cercano.
const FIRST_PAGE = 5;

export interface RenderCatalogOptions {
  readonly resetVisible?: boolean;
}

export function renderCatalog(ctx: AppContext, { resetVisible = false }: RenderCatalogOptions = {}): void {
  const { state, elements } = ctx;
  if (resetVisible) state.visible = FIRST_PAGE;
  const filtered = filteredItems(ctx);
  const grid = must(elements.grid, "#dataset-grid");
  const familyNote = document.getElementById("family-note");
  if (filtered.mode === "waiting") {
    const count = (state.catalogIndex ?? state.catalog)?.stats.totalDatasets ?? 0;
    must(elements.resultCount, "#result-count").textContent = "…";
    must(elements.resultLabel, "#result-label").textContent = t`pubblicazioni`;
    grid.innerHTML = `<p class="playground-empty">${t`Le ${numberFormatter.format(count)} pubblicazioni stanno arrivando dal catalogo BDAP…`}</p>`;
    grid.setAttribute("aria-busy", "true");
    if (familyNote) familyNote.hidden = true;
    must(elements.empty, "#empty-state").hidden = true;
    must(elements.loadMore, "#load-more").hidden = true;
    return;
  }
  const total = filtered.items.length;
  const shown = Math.min(state.visible, total);
  const singular = state.mode === "families" ? t`famiglia` : t`pubblicazione`;
  const plural = state.mode === "families" ? t`famiglie` : t`pubblicazioni`;
  // Senza filtri la riga dice quante famiglie ci sono in tutto («207 famiglie»): «12 di 207»
  // sembrava già un filtro, e «Mostra altre» sotto le schede dice che ce ne sono altre. Con un
  // filtro acceso, quando le schede disegnate sono meno dei risultati, la riga li dichiara
  // entrambi. «Azzera filtri» c'è solo quando c'è qualcosa da azzerare.
  const { search, content, theme, cadence } = state.filters;
  const filtering = search.trim() !== "" || content !== "" || theme !== "" || cadence !== "";
  must(elements.resultCount, "#result-count").textContent =
    filtering && shown < total ? t`${numberFormatter.format(shown)} di ${numberFormatter.format(total)}` : numberFormatter.format(total);
  must(elements.reset, "#reset-filters").hidden = !filtering;
  must(elements.resultLabel, "#result-label").textContent = total === 1 ? singular : plural;
  grid.innerHTML =
    filtered.mode === "families"
      ? filtered.items
          .slice(0, state.visible)
          .map(item => familyCard(item))
          .join("")
      : filtered.items
          .slice(0, state.visible)
          .map(item => datasetCard(item))
          .join("");
  grid.setAttribute("aria-busy", "false");
  // La nota sulla descrizione delle famiglie vale solo per le famiglie.
  if (familyNote) familyNote.hidden = filtered.mode !== "families" || total === 0;
  must(elements.empty, "#empty-state").hidden = total !== 0;
  const loadMore = must(elements.loadMore, "#load-more");
  loadMore.hidden = total <= state.visible;
  // Solo quando il pulsante si vede: con i filtri stretti la sottrazione va sotto zero
  // e l'etichetta diventerebbe "Mostra altre -6 famiglie".
  if (!loadMore.hidden) {
    const remaining = Math.min(pageSize(), total - state.visible);
    loadMore.textContent = remaining === 1 ? t`Mostra un’altra ${singular}` : t`Mostra altre ${numberFormatter.format(remaining)} ${plural}`;
  }
}

function resourceList(resources: readonly CatalogResource[]): string {
  if (!resources.length) return `<p class="no-resources">${t`Nessuna risorsa ufficiale collegata nei metadati.`}</p>`;
  return `<ul class="resource-list">${resources
    .map(
      resource => `
    <li>
      <span class="format-icon">${escapeHtml(resource.format.slice(0, 4))}</span>
      <span><b>${escapeHtml(resource.name)}</b><small>${escapeHtml(resource.kind)}${formatBytes(resource.size) ? ` · ${formatBytes(resource.size)}` : ""}</small></span>
      <a href="${escapeHtml(resource.url)}" target="_blank" rel="noreferrer" aria-label="${t`Apri ${escapeHtml(resource.name)}`}">↗</a>
    </li>
  `
    )
    .join("")}</ul>`;
}

// L'id arriva da un attributo data-* della pagina, che il tipo del DOM dichiara assente
// finché non lo si legge: come prima, un id che non trova niente nel catalogo non apre
// nulla e non è un errore.
export function openDataset(ctx: AppContext, id: string | undefined): void {
  const { elements } = ctx;
  const dataset = must(ctx.state.catalog, "catalog.json").datasets.find(item => item.id === id);
  if (!dataset) return;
  delete must(elements.dialogContent, "#dialog-content").dataset["family"];
  const yearLabel = dataset.temporal.years.length ? dataset.temporal.years.join(", ") : t`Non esplicitato`;
  must(elements.dialogContent, "#dialog-content").innerHTML = `
    <p class="dialog-theme">${escapeHtml(dataLabel(dataset.theme))}</p>
    <h2>${escapeLabel(dataset.title)}</h2>
    ${dataset.code ? `<p class="dataset-code">${escapeHtml(dataset.code)}</p>` : ""}
    <p class="dialog-description">${escapeLabel(dataset.description || t`Descrizione non disponibile nei metadati MEF.`)}</p>
    <div class="dialog-facts">
      <div><span>${t`Contenuto`} <i>${t`inferenza`}</i></span><b>${escapeHtml(dataLabel(dataset.contentType))}</b></div>
      <div><span>${t`Copertura`} <i>${t`inferenza`}</i></span><b>${escapeHtml(dataLabel(dataset.temporal.cadence))}</b></div>
      <div><span>${t`Anni nei metadati`}</span><b>${escapeHtml(yearLabel)}</b></div>
      <div><span>${t`Aggiornato`}</span><b>${escapeHtml(formatDate(dataset.updated))}</b></div>
    </div>
    <h3>${t`Risorse ufficiali`}</h3>
    ${resourceList(dataset.resources)}
    <div class="dialog-tags">${dataset.tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
    <a class="api-link" href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`Apri i metadati originali nell’API BDAP`} ↗</a>
  `;
  const dialog = must(elements.dialog, "#dataset-dialog");
  if (!dialog.open) dialog.showModal();
}

// La finestra si apre subito con quello che l'indice sa della famiglia; le pubblicazioni del gruppo
// stanno in catalog.json e, se non è ancora arrivato, la lista dice che stanno arrivando: app.ts
// richiama openFamily appena il catalogo c'è (data-family sulla finestra dice quale famiglia è aperta).
export function openFamily(ctx: AppContext, id: string | undefined): void {
  const { elements } = ctx;
  const family = must(ctx.state.catalogIndex ?? ctx.state.catalog, "catalog-families.json").families.find(item => item.id === id);
  if (!family) return;
  const members = ctx.state.catalog?.datasets.filter(dataset => dataset.familyId === family.id) ?? null;
  // Una famiglia senza nessuna pubblicazione non esiste nello snapshot: se capitasse ci si
  // ferma qui, come prima, invece di disegnare una finestra senza record rappresentativo.
  const representative =
    members === null ? null : must(members.find(dataset => dataset.id === family.representativeId) ?? members[0], `pubblicazioni della famiglia ${family.id}`);
  const period = family.yearStart ? `${family.yearStart}${family.yearEnd !== family.yearStart ? `–${family.yearEnd}` : ""}` : t`Non espresso nei titoli`;
  must(elements.dialogContent, "#dialog-content").innerHTML = `
    <p class="dialog-theme">${escapeHtml(dataLabel(family.theme))} · ${t`Famiglia di dati`}</p>
    <h2>${escapeLabel(family.title)}</h2>
    <p class="dialog-description">${escapeLabel(family.description || t`Descrizione non disponibile nei metadati MEF.`)}</p>
    <div class="dialog-facts">
      <div><span>${t`Pubblicazioni collegate`}</span><b>${numberFormatter.format(family.datasetCount)}</b></div>
      <div><span>${t`Periodo nei titoli`}</span><b>${escapeHtml(period)}</b></div>
      <div><span>${t`Contenuto`} <i>${t`inferenza`}</i></span><b>${escapeHtml(dataLabel(family.contentType))}</b></div>
      <div><span>${t`Formati dati`}</span><b>${escapeHtml(family.formats.join(", ") || t`n.d.`)}</b></div>
    </div>
    <h3>${t`Pubblicazioni più recenti`}</h3>
    ${members === null || representative === null ? `<p class="edition-note">${t`Le pubblicazioni della famiglia stanno arrivando dal catalogo BDAP…`}</p>` : familyMembers(members, representative)}
  `;
  const content = must(elements.dialogContent, "#dialog-content");
  content.dataset["family"] = family.id;
  const dialog = must(elements.dialog, "#dataset-dialog");
  if (!dialog.open) dialog.showModal();
}

function familyMembers(members: readonly CatalogDataset[], representative: CatalogDataset): string {
  return `
    <ul class="edition-list">${members
      .slice(0, 8)
      .map(
        member => `
      <li><button type="button" data-dialog-dataset="${escapeHtml(member.id)}"><span>${escapeLabel(member.title)}</span><small>${escapeHtml(formatDate(member.updated))} ↗</small></button></li>
    `
      )
      .join("")}</ul>
    ${members.length > 8 ? `<p class="edition-note">${members.length - 8 === 1 ? t`Un’altra pubblicazione della stessa famiglia è ricercabile nel catalogo.` : t`Altre ${numberFormatter.format(members.length - 8)} pubblicazioni della stessa famiglia sono ricercabili nel catalogo.`}</p>` : ""}
    <a class="api-link" href="${escapeHtml(representative.apiUrl)}" target="_blank" rel="noreferrer">${t`Apri un record rappresentativo nell’API BDAP`} ↗</a>
  `;
}

export function renderAtlas(ctx: AppContext): void {
  const { elements } = ctx;
  const atlas = must(ctx.state.atlas, "atlas.json");
  const grid = must(elements.atlasGrid, "#atlas-grid");
  must(elements.atlasMethod, "#atlas-method").textContent = atlas.method;
  grid.innerHTML = atlas.profiles
    .map(
      (profile, index) => `
    <article class="atlas-card">
      <div class="atlas-card-head"><span>${String(index + 1).padStart(2, "0")}</span><p>${escapeHtml(profile.theme)}</p></div>
      <h3>${escapeHtml(profile.title)}</h3>
      <dl>
        <div><dt>${t`Livello di dettaglio`}</dt><dd>${escapeHtml(profile.grain)}</dd></div>
        <div><dt>${t`Copertura`}</dt><dd>${escapeHtml(profile.coverage)}</dd></div>
        <div><dt>${t`Misure osservate`}</dt><dd>${escapeHtml(profile.measures.join(" · "))}</dd></div>
        <div><dt>${t`Codici per incrociare i dati`}</dt><dd>${escapeHtml(profile.keys.join(" · "))}</dd></div>
      </dl>
      <p class="atlas-use"><b>${t`Ci permette di`}</b> ${escapeHtml(profile.use)}</p>
      <p class="atlas-limit"><b>${t`Attenzione`}</b> ${escapeHtml(profile.limit)}</p>
      <div class="atlas-evidence">${t`Pubblicazioni di cui il portale ha letto le colonne:`} ${profile.evidence.map(code => `<code>${escapeHtml(code)}</code>`).join(" ")}</div>
    </article>
  `
    )
    .join("");
}

export function readFilters(ctx: AppContext): void {
  const { state, elements } = ctx;
  state.filters.search = must(elements.search, "#search").value;
  state.filters.content = must(elements.contentFilter, "#content-filter").value;
  state.filters.theme = must(elements.themeFilter, "#theme-filter").value;
  state.filters.cadence = must(elements.cadenceFilter, "#cadence-filter").value;
  renderCatalog(ctx, { resetVisible: true });
}

const CATALOG_MODES = ["families", "datasets"] as const satisfies readonly CatalogMode[];

// I comandi del catalogo: ricerca e filtri, «Mostra altre», temi, famiglie e pubblicazioni, la
// finestra di dettaglio, il tasto «/». Stanno qui e non in app.ts perché questo modulo lo carica solo /catalogo
// (import() dinamico, precaricato da page-start.ts). loadFullCatalog è qui sotto, in startPage.
export function bindCatalog(ctx: AppContext, loadFullCatalog: (ctx: AppContext) => Promise<CatalogSnapshot>): void {
  const { elements, state } = ctx;
  const grid = must(elements.grid, "#dataset-grid");
  const form = must(elements.form, "#catalog-form");
  form.addEventListener("input", () => {
    readFilters(ctx);
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
  });
  must(elements.loadMore, "#load-more").addEventListener("click", () => {
    state.visible += pageSize();
    renderCatalog(ctx);
  });
  must(elements.reset, "#reset-filters").addEventListener("click", () => {
    form.reset();
    readFilters(ctx);
    // Azzerati i filtri il pulsante sparisce: il fuoco va sulla ricerca, non si perde nella pagina.
    must(elements.search, "#search").focus();
  });
  must(elements.themeStrip, "#theme-strip").addEventListener("click", event => {
    const node = mustBe(event.target, Element, "bersaglio del click sui temi").closest("[data-theme]");
    if (!node) return;
    must(elements.themeFilter, "#theme-filter").value = must(mustBe(node, HTMLElement, "[data-theme]").dataset["theme"], "data-theme");
    readFilters(ctx);
    // Senza behavior: decide scroll-behavior di styles.css, morbido tranne che con «Riduci movimento».
    grid.scrollIntoView({ block: "start" });
  });
  grid.addEventListener("click", event => {
    const target = mustBe(event.target, Element, "bersaglio del click sulla griglia");
    const familyNode = target.closest("[data-family-id]");
    if (familyNode) {
      const familyId = mustBe(familyNode, HTMLElement, "[data-family-id]").dataset["familyId"];
      openFamily(ctx, familyId);
      // La finestra è già aperta con quello che dice l'indice; le pubblicazioni del gruppo si
      // aggiungono appena arriva catalog.json, se la stessa famiglia è ancora quella aperta.
      if (state.catalog === null) {
        void loadFullCatalog(ctx).then(
          () => {
            const dialog = must(elements.dialog, "#dataset-dialog");
            if (dialog.open && must(elements.dialogContent, "#dialog-content").dataset["family"] === familyId) openFamily(ctx, familyId);
          },
          // Senza catalog.json la finestra restava per sempre su «stanno arrivando»: lo dice.
          () => {
            const note = must(elements.dialogContent, "#dialog-content").querySelector(".edition-note");
            if (note) note.textContent = t`Le pubblicazioni della famiglia non sono disponibili in questo momento. Riprova ricaricando la pagina.`;
          }
        );
      }
      return;
    }
    const datasetNode = target.closest("[data-dataset-id]");
    if (datasetNode) openDataset(ctx, mustBe(datasetNode, HTMLElement, "[data-dataset-id]").dataset["datasetId"]);
  });
  // L'interruttore Famiglie/Pubblicazioni cambiava solo la classe .active: al lettore di
  // schermo i due pulsanti sembravano identici e nessuno dei due risultava premuto.
  document.querySelectorAll("[data-mode]").forEach(node => {
    const button = mustBe(node, HTMLElement, "[data-mode]");
    button.addEventListener("click", () => {
      state.mode = must(
        CATALOG_MODES.find(mode => mode === button.dataset["mode"]),
        "data-mode"
      );
      document.querySelectorAll("[data-mode]").forEach(item => {
        item.classList.toggle("active", item === button);
        item.setAttribute("aria-pressed", String(item === button));
      });
      renderCatalog(ctx, { resetVisible: true });
      // Le pubblicazioni stanno in catalog.json: la vista aspetta (renderCatalog lo dice) e si
      // ridisegna appena arrivano, con i filtri che il lettore ha nel frattempo.
      if (state.mode === "datasets" && state.catalog === null) {
        void loadFullCatalog(ctx).then(
          () => {
            renderCatalog(ctx);
          },
          () => {
            if (state.mode !== "datasets") return;
            const grid = must(elements.grid, "#dataset-grid");
            grid.setAttribute("aria-busy", "false");
            grid.innerHTML = `<p class="grid-error" role="alert">${t`Le pubblicazioni non sono disponibili in questo momento. Riprova ricaricando la pagina.`}</p>`;
          }
        );
      }
    });
  });
  must(document.querySelector(".dialog-close"), ".dialog-close").addEventListener("click", () => {
    must(elements.dialog, "#dataset-dialog").close();
  });
  must(elements.dialogContent, "#dialog-content").addEventListener("click", event => {
    const node = mustBe(event.target, Element, "bersaglio del click nella scheda").closest("[data-dialog-dataset]");
    if (node) openDataset(ctx, mustBe(node, HTMLElement, "[data-dialog-dataset]").dataset["dialogDataset"]);
  });
  const dialog = must(elements.dialog, "#dataset-dialog");
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  // La scorciatoia per la ricerca è «/», scritta nel <kbd> accanto al campo (sui telefoni il CSS la
  // nasconde). Era ⌘K / Ctrl+K, che su Windows e Linux è la ricerca del browser: una scorciatoia del
  // sistema non si prende (Apple HIG, Accessibility: «Avoid overriding system-defined keyboard
  // shortcuts», https://developer.apple.com/design/human-interface-guidelines/accessibility). La
  // barra vale solo fuori dai campi di testo, dove resta un carattere da scrivere, senza tasti
  // modificatori e con la finestra di dettaglio chiusa.
  document.addEventListener("keydown", event => {
    if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
    if (dialog.open) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select"))) return;
    event.preventDefault();
    must(elements.search, "#search").focus();
  });
}

// Quello che il catalogo chiede quando si apre: l'indice delle famiglie e l'atlante (start), e il catalogo
// completo delle pubblicazioni quando il lettore lo vuole (full). Li passa startPage, qui sotto.
export interface CatalogLoaders {
  readonly start: () => Promise<readonly [CatalogIndexSnapshot, AtlasSnapshot]>;
  readonly full: (ctx: AppContext) => Promise<CatalogSnapshot>;
}

// Il catalogo dei dati aperti del MEF sta in fondo a /catalogo, dentro un dettaglio chiuso: la pagina
// risponde prima a «Da dove vengono i numeri?», e chi vuole cercare fra le 3.660 pubblicazioni lo apre.
// I dati arrivano solo allora, una volta sola. Chi arriva con #catalogo o con #atlante («Atlante dei
// sistemi» nel piè di pagina di ogni pagina, anche toccato dalla stessa pagina, dove l'indirizzo non
// cambia e hashchange non arriva) lo trova già aperto, e con #atlante anche le schede dei dieci sistemi.
export function mountCatalog(ctx: AppContext, loaders: CatalogLoaders): void {
  const outer = mustBe(document.getElementById("catalogo"), HTMLDetailsElement, "details#catalogo");
  const atlas = mustBe(document.getElementById("atlante"), HTMLDetailsElement, "details#atlante");
  const status = { started: false };
  const load = (): void => {
    if (status.started) return;
    status.started = true;
    void loaders.start().then(
      ([index, atlasData]) => {
        ctx.state.catalogIndex = index;
        ctx.state.atlas = atlasData;
        renderSummary(ctx);
        // resetVisible allinea state.visible a pageSize(): lo stato iniziale nasce a modulo caricato,
        // quando la larghezza dello schermo non è ancora stata guardata.
        renderCatalog(ctx, { resetVisible: true });
        renderAtlas(ctx);
        bindCatalog(ctx, loaders.full);
        // Arrivati con #catalogo o #atlante, la pagina era già scesa all'ancora prima che le schede
        // arrivassero e la spingessero più giù: ci si torna, ora che il contenuto sopra è al suo posto.
        const anchor = window.location.hash === "#atlante" ? atlas : window.location.hash === "#catalogo" ? outer : null;
        if (anchor?.open) anchor.scrollIntoView({ block: "start" });
      },
      () => {
        // Si può riprovare richiudendo e riaprendo il dettaglio: la richiesta riparte.
        status.started = false;
        const grid = must(ctx.elements.grid, "#dataset-grid");
        grid.setAttribute("aria-busy", "false");
        grid.innerHTML = `<p class="grid-error" role="alert">${t`Il catalogo non è arrivato. Chiudi e riapri questa sezione, o ricarica la pagina, per riprovare.`}</p>`;
      }
    );
  };
  outer.addEventListener("toggle", () => {
    if (outer.open) load();
  });
  // Una riga di «Pagina per pagina» (#fonte-<pagina>, dalla tabella pagine × fonti in cima) si apre
  // quando la si raggiunge: chi tocca «Pensioni» vede subito i dataset e il file della pagina.
  const openFor = (hash: string): void => {
    if (hash === "#atlante") {
      outer.open = true;
      atlas.open = true;
    } else if (hash === "#catalogo") outer.open = true;
    else if (hash.startsWith("#fonte-")) {
      const row = document.getElementById(hash.slice(1));
      if (row instanceof HTMLDetailsElement && row.classList.contains("sources-page")) row.open = true;
    }
  };
  openFor(window.location.hash);
  window.addEventListener("hashchange", () => {
    openFor(window.location.hash);
  });
  document.addEventListener("click", event => {
    const link = event.target instanceof Element ? event.target.closest('a[href$="#atlante"], a[href$="#catalogo"], a[href^="#fonte-"]') : null;
    if (link) openFor(new URL(link.getAttribute("href") ?? "", window.location.href).hash);
  });
  if (outer.open) load();
}

// Il catalogo completo (catalog.json, 6,4 MB, 330 KB compresso) serve solo a chi apre le
// pubblicazioni: la vista «Pubblicazioni» e la finestra di una famiglia. La richiesta è una sola
// anche se il lettore tocca due volte; se fallisce si può riprovare, e la pagina lo dice invece
// di restare in attesa.
function loadFullCatalog(ctx: AppContext): Promise<CatalogSnapshot> {
  const { state } = ctx;
  if (state.catalog !== null) return Promise.resolve(state.catalog);
  if (state.catalogRequest !== null) return state.catalogRequest;
  const request = fetchSnapshot(SNAPSHOTS.catalog).then(
    catalog => {
      state.catalog = catalog;
      state.catalogRequest = null;
      return catalog;
    },
    (error: unknown) => {
      state.catalogRequest = null;
      throw error;
    }
  );
  state.catalogRequest = request;
  return request;
}

// /catalogo, «Da dove vengono i numeri?» (src/site/pages.ts): la risposta, le tre domande e la mappa delle
// fonti sono HTML statico (scripts/build-sources.ts), e all'avvio non si chiede nessuno snapshot. Il
// catalogo BDAP sta chiuso in fondo: catalog-families.json (il catalogo senza le 3.659 pubblicazioni, 18 KB
// compressi) e l'atlante arrivano quando il lettore lo apre, o quando arriva con #catalogo o #atlante.
export function startPage(ctx: AppContext): void {
  mountCatalog(ctx, {
    // L'atlante è testo scritto dal portale: in inglese c'è la copia tradotta (SNAPSHOTS.atlas).
    start: () => Promise.all([fetchSnapshot(SNAPSHOTS.catalogFamilies), fetchSnapshot(SNAPSHOTS.atlas)]),
    full: loadFullCatalog
  });
  scrollToHash();
}
