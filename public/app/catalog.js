// Pagina del catalogo: ricerca e filtri sulle famiglie di dataset BDAP, le schede, la
// finestra di dettaglio e l'atlante delle amministrazioni.
import { elements } from "./dom.js";
import { countLabel, escapeHtml, escapeLabel, formatBytes, formatDate, normalizeSearch, numberFormatter } from "./format.js";
import { dataLabel, t } from "./i18n.js";
import { pageSize, state } from "./state.js";
function populateSelect(select, values) {
    select.insertAdjacentHTML("beforeend", values.map(({ name, count }) => `<option value="${escapeHtml(name)}">${escapeHtml(dataLabel(name))} · ${numberFormatter.format(count)}</option>`).join(""));
}
export function renderSummary() {
    const { stats, source } = state.catalog;
    elements.datasetCount.textContent = numberFormatter.format(stats.totalDatasets);
    elements.familyCount.textContent = numberFormatter.format(stats.totalFamilies);
    elements.themeCount.textContent = numberFormatter.format(stats.themes.length);
    elements.retrievedAt.textContent = source.retrievedAt ? formatDate(source.retrievedAt) : t `Snapshot non ancora sincronizzato`;
    elements.license.textContent = source.license;
    populateSelect(elements.contentFilter, stats.contentTypes);
    populateSelect(elements.themeFilter, stats.themes);
    // data-theme porta il nome grezzo del tema, non quello tradotto: è il valore con cui
    // populateSelect riempie #theme-filter ed è il campo su cui filtra filteredItems. In
    // inglese la tessera scriveva l'etichetta tradotta, nessuna opzione combaciava e il
    // filtro si azzerava invece di applicarsi. La traduzione resta solo nel testo visibile.
    elements.themeStrip.innerHTML = stats.themes.slice(0, 6).map((theme, index) => `
    <button class="theme-pill" type="button" data-theme="${escapeHtml(theme.name)}">
      <span>0${index + 1}</span>
      <strong>${escapeHtml(dataLabel(theme.name))}</strong>
      <small>${numberFormatter.format(theme.count)}</small>
    </button>
  `).join("");
}
function filteredItems() {
    const query = normalizeSearch(state.filters.search.trim());
    const tokens = query.split(/\s+/).filter(Boolean);
    const items = state.mode === "families" ? state.catalog.families : state.catalog.datasets;
    return items.filter(item => {
        if (state.filters.content && item.contentType !== state.filters.content)
            return false;
        if (state.filters.theme && item.theme !== state.filters.theme)
            return false;
        const cadences = state.mode === "families" ? item.cadences : [item.temporal.cadence];
        if (state.filters.cadence && !cadences.includes(state.filters.cadence))
            return false;
        if (!tokens.length)
            return true;
        const haystack = normalizeSearch([
            item.title,
            item.description,
            item.code,
            item.theme,
            item.contentType,
            ...item.tags
        ].join(" "));
        return tokens.every(token => haystack.includes(token));
    });
}
// La descrizione della famiglia è quella di un solo membro del gruppo (sync-catalog.mjs
// prende members[0], che non è né il più recente né una sintesi), quindi può nominare una
// sola regione o un solo anno mentre accanto sta il conteggio di tutto il gruppo: "260
// pubblicazioni" sopra un testo che parla solo della Puglia. Sulla scheda togliamo la coda
// tecnica ("- Dati osservati al GG/MM/AAAA. - [CODICE]") e diciamo da dove viene il testo;
// la finestra di dettaglio continua a mostrare la descrizione MEF intera, non tagliata.
function familyDescription(family) {
    const raw = (family.description || "").trim();
    const cleaned = raw
        .replace(/\s*-\s*Dati osservati al\s*\d{1,2}\/\d{1,2}\/\d{4}\.?/i, "")
        .replace(/\s*-?\s*\[[A-Za-z0-9_]+\]\s*$/, "")
        .trim();
    return cleaned || raw;
}
function familyCard(family) {
    const period = family.yearStart && family.yearEnd
        ? (family.yearStart === family.yearEnd ? family.yearStart : `${family.yearStart}–${family.yearEnd}`)
        : family.cadences.map(dataLabel).join(", ");
    const description = familyDescription(family);
    return `
    <article class="dataset-card family-card">
      <div class="dataset-meta">
        <span class="content-badge">${escapeHtml(dataLabel(family.contentType))}</span>
        <span class="edition-count">${countLabel(family.datasetCount, t `pubblicazione`, t `pubblicazioni`)}</span>
      </div>
      <p class="dataset-theme">${escapeHtml(dataLabel(family.theme))}</p>
      <h3>${escapeLabel(family.title)}</h3>
      <p>${description ? escapeLabel(description) : t `Descrizione non disponibile nei metadati.`}</p>
      ${family.datasetCount > 1 ? `<p class="card-provenance">${t `Descrizione di una sola pubblicazione del gruppo, non di tutte.`}</p>` : ""}
      <div class="dataset-facts">
        <span><b>${t `Periodo catalogo`}</b>${escapeHtml(String(period || t `n.d.`))}</span>
        <span><b>${t `Formato`}</b>${escapeHtml(family.formats.join(", ") || t `n.d.`)}</span>
      </div>
      <button type="button" class="card-link" data-family-id="${escapeHtml(family.id)}">${t `Capire questa famiglia`} <span aria-hidden="true">↗</span></button>
    </article>
  `;
}
function datasetCard(dataset) {
    const years = dataset.temporal.years;
    const period = years.length > 1 ? `${years[0]}–${years.at(-1)}` : years[0] ?? dataset.temporal.cadence;
    const formats = dataset.formats.slice(0, 3);
    return `
    <article class="dataset-card">
      <div class="dataset-meta">
        <span class="content-badge">${escapeHtml(dataLabel(dataset.contentType))}</span>
        <time datetime="${escapeHtml(dataset.updated ?? "")}">${escapeHtml(formatDate(dataset.updated))}</time>
      </div>
      <p class="dataset-theme">${escapeHtml(dataLabel(dataset.theme))}</p>
      <h3>${escapeLabel(dataset.title)}</h3>
      <p>${escapeLabel(dataset.description || t `Descrizione non disponibile nei metadati.`)}</p>
      <div class="dataset-facts">
        <span><b>${t `Periodo`}</b>${escapeHtml(String(period))}</span>
        <span><b>${t `Formato`}</b>${escapeHtml(formats.join(", ") || t `n.d.`)}</span>
      </div>
      <button type="button" class="card-link" data-dataset-id="${escapeHtml(dataset.id)}">${t `Apri la scheda`} <span aria-hidden="true">↗</span></button>
    </article>
  `;
}
export function renderCatalog({ resetVisible = false } = {}) {
    if (resetVisible)
        state.visible = pageSize();
    const items = filteredItems();
    const shown = Math.min(state.visible, items.length);
    const singular = state.mode === "families" ? t `famiglia` : t `pubblicazione`;
    const plural = state.mode === "families" ? t `famiglie` : t `pubblicazioni`;
    // La riga diceva "207 famiglie" sopra dodici schede: il lettore contava le schede e non
    // capiva se la pagina fosse rotta. Quando le schede disegnate sono meno del totale la
    // riga li dichiara entrambi; quando coincidono torna alla forma semplice.
    elements.resultCount.textContent = shown < items.length
        ? t `${numberFormatter.format(shown)} di ${numberFormatter.format(items.length)}`
        : numberFormatter.format(items.length);
    elements.resultLabel.textContent = items.length === 1 ? singular : plural;
    elements.grid.innerHTML = items.slice(0, state.visible).map(item => state.mode === "families" ? familyCard(item) : datasetCard(item)).join("");
    elements.grid.setAttribute("aria-busy", "false");
    elements.empty.hidden = items.length !== 0;
    elements.loadMore.hidden = items.length <= state.visible;
    // Solo quando il pulsante si vede: con i filtri stretti la sottrazione va sotto zero
    // e l'etichetta diventerebbe "Mostra altre -6 famiglie".
    if (!elements.loadMore.hidden) {
        const remaining = Math.min(pageSize(), items.length - state.visible);
        elements.loadMore.textContent = remaining === 1
            ? t `Mostra un’altra ${singular}`
            : t `Mostra altre ${numberFormatter.format(remaining)} ${plural}`;
    }
}
function resourceList(resources) {
    if (!resources.length)
        return `<p class="no-resources">${t `Nessuna risorsa ufficiale collegata nei metadati.`}</p>`;
    return `<ul class="resource-list">${resources.map(resource => `
    <li>
      <span class="format-icon">${escapeHtml(resource.format.slice(0, 4))}</span>
      <span><b>${escapeHtml(resource.name)}</b><small>${escapeHtml(resource.kind)}${formatBytes(resource.size) ? ` · ${formatBytes(resource.size)}` : ""}</small></span>
      <a href="${escapeHtml(resource.url)}" target="_blank" rel="noreferrer" aria-label="${t `Apri ${escapeHtml(resource.name)}`}">↗</a>
    </li>
  `).join("")}</ul>`;
}
export function openDataset(id) {
    const dataset = state.catalog.datasets.find(item => item.id === id);
    if (!dataset)
        return;
    const yearLabel = dataset.temporal.years.length ? dataset.temporal.years.join(", ") : t `Non esplicitato`;
    elements.dialogContent.innerHTML = `
    <p class="dialog-theme">${escapeHtml(dataLabel(dataset.theme))}</p>
    <h2>${escapeLabel(dataset.title)}</h2>
    ${dataset.code ? `<p class="dataset-code">${escapeHtml(dataset.code)}</p>` : ""}
    <p class="dialog-description">${escapeLabel(dataset.description || t `Descrizione non disponibile nei metadati MEF.`)}</p>
    <div class="dialog-facts">
      <div><span>${t `Contenuto`} <i>${t `inferenza`}</i></span><b>${escapeHtml(dataLabel(dataset.contentType))}</b></div>
      <div><span>${t `Copertura`} <i>${t `inferenza`}</i></span><b>${escapeHtml(dataLabel(dataset.temporal.cadence))}</b></div>
      <div><span>${t `Anni nei metadati`}</span><b>${escapeHtml(yearLabel)}</b></div>
      <div><span>${t `Aggiornato`}</span><b>${escapeHtml(formatDate(dataset.updated))}</b></div>
    </div>
    <h3>${t `Risorse ufficiali`}</h3>
    ${resourceList(dataset.resources)}
    <div class="dialog-tags">${dataset.tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
    <a class="api-link" href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t `Vedi i metadati originali nell’API BDAP`} ↗</a>
  `;
    if (!elements.dialog.open)
        elements.dialog.showModal();
}
export function openFamily(id) {
    const family = state.catalog.families.find(item => item.id === id);
    if (!family)
        return;
    const members = state.catalog.datasets.filter(dataset => dataset.familyId === id);
    const representative = members.find(dataset => dataset.id === family.representativeId) ?? members[0];
    const period = family.yearStart ? `${family.yearStart}${family.yearEnd !== family.yearStart ? `–${family.yearEnd}` : ""}` : t `Non espresso nei titoli`;
    elements.dialogContent.innerHTML = `
    <p class="dialog-theme">${escapeHtml(dataLabel(family.theme))} · ${t `Famiglia di dati`}</p>
    <h2>${escapeLabel(family.title)}</h2>
    <p class="dialog-description">${escapeLabel(family.description || t `Descrizione non disponibile nei metadati MEF.`)}</p>
    <div class="dialog-facts">
      <div><span>${t `Pubblicazioni collegate`}</span><b>${numberFormatter.format(family.datasetCount)}</b></div>
      <div><span>${t `Periodo nei titoli`}</span><b>${escapeHtml(period)}</b></div>
      <div><span>${t `Contenuto`} <i>${t `inferenza`}</i></span><b>${escapeHtml(dataLabel(family.contentType))}</b></div>
      <div><span>${t `Formati dati`}</span><b>${escapeHtml(family.formats.join(", ") || t `n.d.`)}</b></div>
    </div>
    <h3>${t `Pubblicazioni più recenti`}</h3>
    <ul class="edition-list">${members.slice(0, 8).map(member => `
      <li><button type="button" data-dialog-dataset="${escapeHtml(member.id)}"><span>${escapeLabel(member.title)}</span><small>${escapeHtml(formatDate(member.updated))} ↗</small></button></li>
    `).join("")}</ul>
    ${members.length > 8 ? `<p class="edition-note">${members.length - 8 === 1 ? t `Un’altra pubblicazione della stessa famiglia è ricercabile nel catalogo.` : t `Altre ${numberFormatter.format(members.length - 8)} pubblicazioni della stessa famiglia sono ricercabili nel catalogo.`}</p>` : ""}
    <a class="api-link" href="${escapeHtml(representative.apiUrl)}" target="_blank" rel="noreferrer">${t `Apri un record rappresentativo nell’API BDAP`} ↗</a>
  `;
    if (!elements.dialog.open)
        elements.dialog.showModal();
}
export function renderAtlas() {
    elements.atlasMethod.textContent = state.atlas.method;
    elements.atlasGrid.innerHTML = state.atlas.profiles.map((profile, index) => `
    <article class="atlas-card">
      <div class="atlas-card-head"><span>${String(index + 1).padStart(2, "0")}</span><p>${escapeHtml(profile.theme)}</p></div>
      <h3>${escapeHtml(profile.title)}</h3>
      <dl>
        <div><dt>${t `Livello di dettaglio`}</dt><dd>${escapeHtml(profile.grain)}</dd></div>
        <div><dt>${t `Copertura`}</dt><dd>${escapeHtml(profile.coverage)}</dd></div>
        <div><dt>${t `Misure osservate`}</dt><dd>${escapeHtml(profile.measures.join(" · "))}</dd></div>
        <div><dt>${t `Chiavi`}</dt><dd>${escapeHtml(profile.keys.join(" · "))}</dd></div>
      </dl>
      <p class="atlas-use"><b>${t `Ci permette di`}</b> ${escapeHtml(profile.use)}</p>
      <p class="atlas-limit"><b>${t `Attenzione`}</b> ${escapeHtml(profile.limit)}</p>
      <div class="atlas-evidence">${t `Schemi verificati:`} ${profile.evidence.map(code => `<code>${escapeHtml(code)}</code>`).join(" ")}</div>
    </article>
  `).join("");
}
export function readFilters() {
    state.filters.search = elements.search.value;
    state.filters.content = elements.contentFilter.value;
    state.filters.theme = elements.themeFilter.value;
    state.filters.cadence = elements.cadenceFilter.value;
    renderCatalog({ resetVisible: true });
}
