// /disuguaglianza, «Quanto è diseguale l'Italia?»: tre schede leggere (D38, «un grafico, un
// messaggio»). L'indice di Gini del reddito nel tempo, con l'UE-27 in grigio; la quota di persone a
// rischio di povertà, con l'UE-27 in grigio; la posizione dell'Italia fra i 27 Stati UE. Tutto da
// Eurostat (indagine EU-SILC, che per l'Italia conduce ISTAT), nello snapshot inequality.json.
// Le cifre e le frasi d'apertura stanno in inequality-model.ts, che scripts/build-leads.ts usa per
// scriverle nell'HTML alla prima resa. Il modulo arriva con import() solo su questa pagina
// (initializeInequality in app.ts, page-start.ts).

import type { AppContext } from "../context.ts";
import { playground } from "../context.ts";
import { assertNever } from "../errors.ts";
import {
  gapPoints,
  giniChangeFigure,
  giniFigure,
  giniRanking,
  inequalityFormat,
  inequalityLead,
  ITALY,
  pointAt,
  povertyFigure,
  rankFigure,
  rankingCaption,
  rankingYears,
  shortRanking,
  signedPoints,
  stateName
} from "../inequality-model.ts";
import type { InequalityPoint, InequalitySceneId, InequalitySnapshot, PlaygroundController, SceneSelection, SceneView } from "../types.ts";
import { cardToScrollTo, type SceneUrlValues } from "./chart-state.ts";
import { lightChartStage, mountStageTimeLine, type TimeLinePoint } from "./charts.ts";
import { countLabel, escapeHtml, formatDate, plainAxis } from "./format.ts";
import { LOCALE_TAG, t } from "./i18n.ts";
import { type PlaygroundScene, holdCardInView, metric, metricFigure, mountPlayground, unavailableScene } from "./playground.ts";

const valueFormat = inequalityFormat(LOCALE_TAG);

export const inequalityScenes: readonly PlaygroundScene<InequalitySceneId>[] = [{ id: "gini" }, { id: "poverty" }, { id: "europe" }];

// L'id della scheda di una scena nella pagina.
function inequalitySectionId(scene: InequalitySceneId): string {
  return `inequality-${scene}`;
}

function inequalitySelection(ctx: AppContext, id: InequalitySceneId): SceneSelection {
  const selection: SceneSelection = ctx.state.inequalitySelections[id] ?? {};
  ctx.state.inequalitySelections[id] = selection;
  return selection;
}

// La nota di Eurostat su un anno, detta in parole: b interruzione di serie, p provvisorio, e stimato.
// Una nota che il portale non conosce resta scritta com'è, con il suo codice.
function flagWords(flag: string): string {
  if (!flag) return "";
  const words = (flag.match(/[a-z]/gi) ?? []).map(code =>
    code === "b" ? t`interruzione di serie` : code === "p" ? t`provvisorio` : code === "e" ? t`stimato` : t`nota Eurostat «${code}»`
  );
  return words.join(", ");
}

// La riga della fonte di una scheda: dataset, collegamento, aggiornamento di Eurostat e lettura del
// portale (D38: la fonte con il codice del dataset e la data).
function inequalitySource(ctx: AppContext, id: "gini" | "poverty"): string {
  const data = ctx.state.inequality;
  const dataset = data?.source.datasets.find(item => item.id === id);
  const code = id === "gini" ? "ilc_di12" : "ilc_li02";
  const link = dataset ? ` · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la serie`} ↗</a>` : "";
  const updated = dataset ? ` · ${t`aggiornata da Eurostat il ${formatDate(dataset.updated)}`}` : "";
  const read = data ? ` · ${t`dati letti il ${formatDate(data.source.retrievedAt)}`}` : "";
  return `${t`Fonte: Eurostat, indagine EU-SILC sul reddito e le condizioni di vita (per l’Italia la conduce ISTAT), ${code}`}${link}${updated}${read}`;
}

// La frase sull'anno dell'indagine, detta per l'Italia: Eurostat, scheda di metadati EU-SILC
// (ilc_sieusilc, punto 5 «Reference Period»): «For all countries, the reference period for income
// variables in EU-SILC is the previous calendar year. Until 2019, Ireland collected income
// information for the 12-month period immediately preceding the sample household’s interview date».
// L'eccezione irlandese la dice la classifica dei 27 Stati (irelandNote).
function incomeYearNote(year: number): string {
  return t`L’anno è quello dell’indagine. Secondo la scheda di metadati EU-SILC di Eurostat (ilc_sieusilc, punto 5), per l’Italia i redditi si riferiscono all’anno solare precedente: il ${year} descrive i redditi del ${year - 1}.`;
}

// Gli altri Stati della classifica: lo stesso, tranne l'Irlanda fino al 2019 (stessa scheda, punto 5).
function irelandNote(): string {
  return t`Vale lo stesso per gli altri Stati, tranne l’Irlanda fino al 2019, che raccoglieva i redditi dei 12 mesi prima dell’intervista (stessa scheda, punto 5).`;
}

// Le interruzioni di serie segnalate da Eurostat in una serie, dette in una frase (vuota se non ce ne sono).
function breakSentence(points: readonly InequalityPoint[], who: string): string {
  const years = points.filter(point => point.flag.includes("b")).map(point => point.year);
  if (!years.length) return "";
  return t`Eurostat segnala un’interruzione di serie per ${who} nel ${years.join(", ")}.`;
}

// Perché manca un anno dell'UE-27: prima del suo primo anno Eurostat non lo pubblica ancora (il
// rischio di povertà dell'UE-27 parte dal 2013), dopo è un buco della serie.
function unionMissingNote(points: readonly InequalityPoint[]): (year: number) => string {
  const first = points[0]?.year ?? null;
  return year =>
    first !== null && year < first ? t`Eurostat non pubblica il dato UE-27 prima del ${first}` : t`Eurostat non pubblica il dato UE-27 per il ${year}`;
}

// I punti di una serie per il grafico. La nota «b» sul primo anno non si disegna: è l'inizio della
// serie, non un salto dentro la linea (il metodo la spiega).
function timePoints(points: readonly InequalityPoint[]): readonly TimeLinePoint[] {
  return points.map((point, index) => ({ year: point.year, value: point.value, flag: index > 0 && point.flag.includes("b") ? "b" : null }));
}

// La riga di lettura comune alle due schede nel tempo: la risposta, l'UE-27 nello stesso anno e la
// differenza in punti, calcolo del portale dalle cifre mostrate.
function comparisonReadout(answer: string, union: number | null, italy: number | null, unit: string, year: number): string {
  const unionText = union === null ? null : `${valueFormat.format(union)}${unit}`;
  const gap = union === null || italy === null ? null : gapPoints(italy, union);
  return (
    answer +
    metric(
      t`UE-27`,
      unionText,
      union === null
        ? t`Eurostat non pubblica il dato dell’UE-27 per il ${year}`
        : t`stesso anno: media dei valori nazionali pesata per la popolazione, come la pubblica Eurostat`
    ) +
    metric(
      t`Differenza dall’UE-27`,
      gap === null ? null : signedPoints(t, valueFormat, gap),
      gap === null ? t`manca uno dei due valori` : t`Italia meno UE-27, calcolo del portale sulle cifre mostrate`
    )
  );
}

function selectedYearOf(selection: SceneSelection, points: readonly InequalityPoint[]): number | null {
  const chosen = Number(selection["focus"]);
  if (points.some(point => point.year === chosen)) return chosen;
  return points.at(-1)?.year ?? null;
}

function renderGiniScene(ctx: AppContext): SceneView {
  const data = ctx.state.inequality;
  if (data === null) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, inequalitySource(ctx, "gini"));
  const italy = data.gini.italy;
  const first = italy[0];
  const year = selectedYearOf(inequalitySelection(ctx, "gini"), italy);
  if (first === undefined || year === null)
    return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, inequalitySource(ctx, "gini"));
  const selected = pointAt(italy, year);
  const union = pointAt(data.gini.eu27, year);
  const last = italy.at(-1)?.year ?? year;
  return {
    controls: "",
    stage: lightChartStage(t`Indice di Gini del reddito in Italia e nell’UE-27 dal ${first.year} al ${last}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, timePoints(italy), year, {
        formatValue: value => valueFormat.format(value),
        axis: plainAxis(t`indice`, 1, valueFormat),
        // Da zero: con l'asse adattivo uno spostamento di un punto riempirebbe l'altezza della tela e
        // sembrerebbe un crollo; l'indice va da 0 a 100.
        zeroBased: true,
        index: true,
        anatomy: true,
        seriesName: t`Italia`,
        reference: { name: t`UE-27`, points: timePoints(data.gini.eu27), missingNote: unionMissingNote(data.gini.eu27) },
        tableFormat: value => valueFormat.format(value),
        valueLabel: t`Italia`,
        ariaTitle: t`Indice di Gini del reddito in Italia e nell’UE-27 dal ${first.year} al ${last}`,
        onSelectYear: chosen => {
          inequalitySelection(ctx, "gini")["focus"] = String(chosen);
          renderInequalityExplorer(ctx, "gini");
        }
      });
    },
    // La cifra grande è quanto l'indice è cambiato dal primo anno (giniChangeFigure): l'indice dell'anno
    // e il confronto con l'UE-27 li dice la frase in cima e restano qui sotto.
    readout:
      (selected === null || first.year === year
        ? ""
        : metricFigure(giniChangeFigure(t, valueFormat, first.year, year, gapPoints(selected.value, first.value)))) +
      comparisonReadout(metricFigure(giniFigure(t, valueFormat, year, selected?.value ?? null)), union?.value ?? null, selected?.value ?? null, "", year),
    caption: t`Indice di Gini del reddito disponibile: 0 se tutti hanno lo stesso reddito, 100 se uno solo ha tutto. In grigio tratteggiato l’UE-27.`,
    boundary: t`L’indice dice quanto il reddito è diviso in modo diseguale, non quanto è alto: due paesi con lo stesso indice possono avere redditi molto diversi.`,
    method: [
      t`L’indice di Gini misura quanto il reddito si scosta da una divisione perfettamente uguale fra le persone: 0 vuol dire che tutti hanno lo stesso reddito, 100 che una sola persona ha tutto il reddito.`,
      t`Eurostat lo calcola sul reddito disponibile equivalente: tutti i redditi della famiglia (lavoro, investimenti, prestazioni sociali), meno imposte e contributi, divisi per il numero dei componenti pesati per età con la scala OCSE modificata. Così una famiglia di quattro persone si confronta con una persona sola.`,
      incomeYearNote(year),
      t`In questi dati la serie dell’Italia parte dal ${first.year}. La differenza dall’UE-27 è un calcolo del portale, fatto sulle cifre mostrate con un decimale. Secondo la scheda di metadati EU-SILC di Eurostat (ilc_sieusilc, punto 18.5), il dato dell’UE-27 è la media dei valori nazionali pesata per la popolazione, non un indice calcolato su tutti i residenti dell’Unione insieme.`,
      breakSentence(data.gini.eu27, t`l’UE-27`),
      breakSentence(italy, t`l’Italia`),
      t`Questo è l’indice di Gini del reddito. La pagina «Ricchezza» mostra quello del patrimonio, calcolato dalla Banca d’Italia: misura un’altra cosa, e i due numeri non si confrontano.`
    ]
      .filter(Boolean)
      .join("\n"),
    source: inequalitySource(ctx, "gini")
  };
}

function renderPovertyScene(ctx: AppContext): SceneView {
  const data = ctx.state.inequality;
  if (data === null) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, inequalitySource(ctx, "poverty"));
  const italy = data.poverty.italy;
  const first = italy[0];
  const year = selectedYearOf(inequalitySelection(ctx, "poverty"), italy);
  if (first === undefined || year === null)
    return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, inequalitySource(ctx, "poverty"));
  const selected = pointAt(italy, year);
  const union = pointAt(data.poverty.eu27, year);
  const last = italy.at(-1)?.year ?? year;
  const unionFirst = data.poverty.eu27[0]?.year ?? null;
  const percent = (value: number): string => `${valueFormat.format(value)}%`;
  return {
    controls: "",
    stage: lightChartStage(t`Persone a rischio di povertà in Italia e nell’UE-27 dal ${first.year} al ${last}, in percentuale della popolazione`),
    amounts: "share",
    mount: stage => {
      mountStageTimeLine(ctx, stage, timePoints(italy), year, {
        formatValue: percent,
        axis: plainAxis(t`%`),
        // Una quota parte da zero, come tutte le quote del portale.
        zeroBased: true,
        share: true,
        anatomy: true,
        seriesName: t`Italia`,
        reference: { name: t`UE-27`, points: timePoints(data.poverty.eu27), missingNote: unionMissingNote(data.poverty.eu27) },
        tableFormat: percent,
        valueLabel: t`Italia`,
        ariaTitle: t`Persone a rischio di povertà in Italia e nell’UE-27 dal ${first.year} al ${last}, in percentuale della popolazione`,
        onSelectYear: chosen => {
          inequalitySelection(ctx, "poverty")["focus"] = String(chosen);
          renderInequalityExplorer(ctx, "poverty");
        }
      });
    },
    readout: comparisonReadout(
      metricFigure(povertyFigure(t, valueFormat, year, selected?.value ?? null)),
      union?.value ?? null,
      selected?.value ?? null,
      "%",
      year
    ),
    caption: t`Quota di persone con un reddito sotto il 60% della mediana nazionale (il reddito di chi sta a metà). In grigio tratteggiato l’UE-27.`,
    boundary: t`È una povertà relativa: misura un reddito basso rispetto agli altri residenti dello stesso paese, non un tenore di vita basso.`,
    method: [
      t`A rischio di povertà è chi vive in una famiglia con un reddito disponibile equivalente sotto il 60% della mediana del proprio paese. La mediana è il reddito di chi sta esattamente a metà: metà delle persone ha di più, metà di meno.`,
      t`Secondo il glossario di Eurostat questo indicatore non misura la ricchezza o la povertà, ma un reddito basso rispetto agli altri residenti dello stesso paese, che non vuol dire per forza un tenore di vita basso. La soglia cambia da paese a paese e da anno ad anno.`,
      incomeYearNote(year),
      t`La serie dell’Italia parte dal ${first.year}, primo anno dell’indagine EU-SILC in questi dati: Eurostat lo segnala come interruzione di serie rispetto all’indagine precedente (ECHP), e il portale non unisce i due pezzi.${unionFirst === null ? "" : ` ${t`Il dato dell’UE-27 parte dal ${unionFirst}.`}`} La differenza dall’UE-27 è un calcolo del portale, in punti percentuali.`,
      breakSentence(data.poverty.eu27, t`l’UE-27`),
      breakSentence(italy.slice(1), t`l’Italia`),
      t`Non è l’indicatore più ampio «a rischio di povertà o esclusione sociale», che conta anche chi vive in grave deprivazione materiale o in famiglie con pochissimo lavoro.`
    ]
      .filter(Boolean)
      .join("\n"),
    source: inequalitySource(ctx, "poverty")
  };
}

// La classifica breve, in HTML: una riga per Stato con posizione, nome, cifra e barra; l'Italia in
// blu, gli altri in grigio. Le barre partono da zero e la più lunga è il valore più alto dell'anno.
function rankingStage(data: InequalitySnapshot, year: number): string {
  const ranking = giniRanking(data, year);
  const top = ranking.rows[0]?.value ?? 0;
  const lines = shortRanking(ranking.rows)
    .map(line => {
      if (line.kind === "gap") {
        const states = line.count === 1 ? t`1 Stato` : t`${line.count} Stati`;
        return `<li class="inequality-gap" aria-hidden="true"><span>… ${escapeHtml(states)}</span></li>`;
      }
      const { row } = line;
      const isItaly = row.geo === ITALY;
      const width = top > 0 ? Math.max(0, Math.min(100, (row.value / top) * 100)) : 0;
      const note = flagWords(row.flag);
      const rank = `${row.rank}${row.tied ? "=" : ""}`;
      return `<li><div class="bar-row inequality-row${isItaly ? " is-italy" : ""}"><span class="bar-row-name"><span class="inequality-rank">${escapeHtml(rank)}</span> ${escapeHtml(stateName(LOCALE_TAG, row.geo))}</span><span class="bar-row-figure">${escapeHtml(valueFormat.format(row.value))}${note ? ` <small>${escapeHtml(note)}</small>` : ""}</span><span class="bar-row-track" aria-hidden="true"><span class="bar-row-bar" style="width:${width.toFixed(2)}%"></span></span></div></li>`;
    })
    .join("");
  const label = t`Indice di Gini ${year}, dal più alto al più basso: i primi tre, l’Italia e l’ultimo. La classifica intera è nella tabella in «Dettagli, metodo e fonte».`;
  return `<ol class="bar-rows inequality-ranking" aria-label="${escapeHtml(label)}">${lines}</ol>`;
}

// La classifica intera, nei dettagli: posizione, Stato, indice, nota della fonte.
function rankingTable(data: InequalitySnapshot, year: number): string {
  const ranking = giniRanking(data, year);
  const rows = ranking.rows
    .map(row => {
      const note = flagWords(row.flag);
      return `<tr${row.geo === ITALY ? ' class="is-italy"' : ""}><td>${row.rank}${row.tied ? "=" : ""}</td><th scope="row">${escapeHtml(stateName(LOCALE_TAG, row.geo))}</th><td>${escapeHtml(valueFormat.format(row.value))}${note ? ` <small>${escapeHtml(note)}</small>` : ""}</td></tr>`;
    })
    .join("");
  const missing = ranking.missing.length
    ? `<p>${escapeHtml(t`Senza dato nel ${year}: ${ranking.missing.map(geo => stateName(LOCALE_TAG, geo)).join(", ")}.`)}</p>`
    : "";
  return `<div class="card-table" tabindex="0" role="region" aria-label="${escapeHtml(t`Classifica completa, scorre se non entra`)}"><table class="inequality-ranking-table"><caption>${escapeHtml(t`Indice di Gini ${year}, dal più alto al più basso`)}</caption><thead><tr><th scope="col">#</th><th scope="col">${escapeHtml(t`Stato`)}</th><th scope="col">${escapeHtml(t`Indice`)}</th></tr></thead><tbody>${rows}</tbody></table></div>${missing}`;
}

function renderEuropeScene(ctx: AppContext): SceneView {
  const data = ctx.state.inequality;
  const source = inequalitySource(ctx, "gini");
  if (data === null) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, source);
  const years = rankingYears(data);
  const chosen = Number(inequalitySelection(ctx, "europe")["year"]);
  const year = years.includes(chosen) ? chosen : years.at(-1);
  if (year === undefined) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, source);
  const ranking = giniRanking(data, year);
  const union = pointAt(data.gini.eu27, year);
  const flagged = ranking.rows.filter(row => row.flag);
  return {
    controls: "",
    stage: rankingStage(data, year),
    year: { key: "year", selected: year, years },
    readout:
      metricFigure(rankFigure(t, LOCALE_TAG, ranking)) +
      metric(
        t`UE-27`,
        union === null ? null : valueFormat.format(union.value),
        t`indice di Gini dello stesso anno: media dei valori nazionali pesata per la popolazione, come la pubblica Eurostat`
      ) +
      rankingTable(data, year),
    caption: rankingCaption(t, year),
    boundary: t`La posizione dice solo chi ha l’indice più alto, non di quanto: la tabella nei dettagli mostra quanto sono vicini gli Stati accanto all’Italia.`,
    method: [
      t`Le posizioni sono un calcolo del portale sugli indici di Gini pubblicati da Eurostat per i 27 Stati dell’Unione nello stesso anno, dal più alto al più basso. Due Stati con la stessa cifra a un decimale hanno la stessa posizione, segnata con «=».`,
      t`La classifica breve mostra i primi tre, l’Italia e l’ultimo; la classifica intera è nella tabella.`,
      incomeYearNote(year),
      irelandNote(),
      flagged.length
        ? t`Le note di Eurostat accanto alle cifre: ${flagged.map(row => `${stateName(LOCALE_TAG, row.geo)} (${flagWords(row.flag)})`).join(", ")}.`
        : "",
      ranking.missing.length
        ? t`${countLabel(ranking.missing.length, t`Stato senza dato`, t`Stati senza dato`)} nel ${year}: la classifica conta solo quelli con il dato.`
        : ""
    ]
      .filter(Boolean)
      .join("\n"),
    source
  };
}

// I valori che ogni scheda accetta da un link: gli anni che la sua serie ha.
function inequalityUrlValues(ctx: AppContext, sceneId: InequalitySceneId): SceneUrlValues {
  const data = ctx.state.inequality;
  if (data === null) return {};
  const years = (points: readonly InequalityPoint[]): readonly string[] => points.map(point => String(point.year));
  switch (sceneId) {
    case "gini":
      return { focus: years(data.gini.italy) };
    case "poverty":
      return { focus: years(data.poverty.italy) };
    case "europe":
      return { year: rankingYears(data).map(String) };
    default:
      return assertNever(sceneId, "inequalityUrlValues");
  }
}

// Tre schede fisse, una per scena, come su /pensioni: ?scene= dice a quale appartiene ?anno=.
export function createInequalityPlayground(ctx: AppContext): PlaygroundController {
  const cards = inequalityScenes.map(scene =>
    mountPlayground<InequalitySceneId>(ctx, {
      anatomy: true,
      light: true,
      touchHint: scene.id === "gini",
      fixedScene: scene.id,
      chartStateKey: `disuguaglianza.${scene.id}`,
      deck: {
        attr: "inequality-scene-id",
        urlParam: "scene",
        readSceneId: state => state.inequalitySceneId,
        writeSceneId: (state, sceneId) => {
          state.inequalitySceneId = sceneId;
        }
      },
      deckScenes: inequalityScenes,
      sceneUrlKeys: { gini: { focus: "anno" }, poverty: { focus: "anno" }, europe: { year: "anno" } },
      sceneUrlValues: sceneId => inequalityUrlValues(ctx, sceneId),
      readSelections: state => state.inequalitySelections,
      renderers: {
        gini: () => renderGiniScene(ctx),
        poverty: () => renderPovertyScene(ctx),
        europe: () => renderEuropeScene(ctx)
      },
      elementsFor: () => {
        const prefix = inequalitySectionId(scene.id);
        const details = document.getElementById(`${prefix}-details`);
        return {
          deck: null,
          number: null,
          title: null,
          lead: null,
          controls: document.getElementById(`${prefix}-controls`),
          stage: document.getElementById(`${prefix}-stage`),
          readout: document.getElementById(`${prefix}-readout`),
          boundary: document.getElementById(`${prefix}-boundary`),
          source: document.getElementById(`${prefix}-source`),
          playground: document.getElementById(prefix),
          details: details instanceof HTMLDetailsElement ? details : null,
          method: document.getElementById(`${prefix}-method`)
        };
      },
      guard: () => ctx.state.inequality !== null
    })
  );
  return {
    render: sceneId => {
      cards.forEach((card, index) => {
        if (sceneId === undefined || inequalityScenes[index]?.id === sceneId) card.render();
      });
      if (sceneId === undefined) renderInequalityIntro(ctx);
    },
    bind: () => {
      cards.forEach(card => {
        card.bind();
      });
      window.addEventListener("hashchange", restoreInequalityLocation);
    }
  };
}

// La frase d'apertura è già nell'HTML (scripts/build-leads.ts); si riscrive solo se lo snapshot
// arrivato dice qualcosa di diverso.
function renderInequalityIntro(ctx: AppContext): void {
  const answer = document.querySelector("[data-lead='inequality']");
  const data = ctx.state.inequality;
  if (!(answer instanceof HTMLElement) || data === null) return;
  const lead = inequalityLead(t, LOCALE_TAG, data);
  if (lead !== null && answer.textContent !== lead) answer.textContent = lead;
}

// Un link con ?scene= o con l'ancora di una scheda porta a quella scheda.
export function restoreInequalityLocation(): void {
  const id = cardToScrollTo(new URLSearchParams(window.location.search), window.location.hash.slice(1), {
    sceneParam: "scene",
    cards: Object.fromEntries(inequalityScenes.map(scene => [scene.id, inequalitySectionId(scene.id)])),
    firstCard: inequalitySectionId("gini"),
    sceneAnchors: []
  });
  const target = id === null ? null : document.getElementById(id);
  if (target) holdCardInView(target);
}

export function renderInequalityExplorer(ctx: AppContext, sceneId?: InequalitySceneId): void {
  playground(ctx, "inequality").render(sceneId);
}
