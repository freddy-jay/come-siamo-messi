// /italiani-nel-mondo: immagine del rilievo, nomi, cifre e barre sono già nell'HTML (scripts/build-abroad.ts,
// build-leads.ts). Qui la regione e la vista (tutte e due nell'indirizzo, ?regione= e ?vista=), la tabella e
// il file dei dettagli; arrivate le forme dei paesi, il canvas prende il posto dell'immagine e si gira e si
// tocca come quello di /mappa-italia. A una scelta nuova i paesi salgono o scendono alla nuova altezza.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import {
  abroadScene,
  type AbroadScene,
  abroadTexts,
  abroadView,
  type AbroadView,
  abroadWidths,
  countriesCsv,
  countriesTable,
  namesMarkup,
  pickTexts,
  regionNames,
  type RegionPick,
  regionPick,
  touchedCountryText,
  viewParam
} from "./abroad-model.ts";
import { cardTableMarkup } from "./card-table.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import type { AppContext } from "./context.ts";
import { csvDownloadMarkup } from "./csv.ts";
import { mustBe } from "./errors.ts";
import { fetchSnapshot } from "./fetch-snapshot.ts";
import { writeLeads } from "./lead-writer.ts";
import { keyHeight } from "./map-model.ts";
import type { ReliefGrid, ReliefView } from "./population-relief.ts";
import { ReliefCanvas, siteReliefPalette, toggled } from "./relief-canvas.ts";
import { bindReveals } from "./reveal.ts";
import { SNAPSHOTS } from "./snapshots.ts";
import type { ItaliansAbroadSnapshot, WorldShapes } from "./types.ts";
import { between, countryGrid, countryShapes, type CountryShapes, type Heights, heightsOf, keyPeople, namePlaces } from "./world-relief.ts";

const REGION_PARAM = "regione";
const VIEW_PARAM = "vista";
// Quanto dura la salita dei paesi alla nuova altezza.
const RISE_MS = 600;

function storeParam(param: string, value: string | null): void {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(param);
  else url.searchParams.set(param, value);
  window.history.replaceState(window.history.state, "", url);
}

function askedParam(param: string): string | null {
  return new URLSearchParams(window.location.search).get(param);
}

function reliefNodes(): Readonly<Record<"root" | "names" | "key" | "readout", HTMLElement>> & {
  readonly canvas: HTMLCanvasElement;
  readonly turn: HTMLInputElement;
} {
  const root = mustBe(document.querySelector("[data-world-map]"), HTMLElement, "il mondo in rilievo");
  return {
    root,
    canvas: mustBe(root.querySelector("canvas"), HTMLCanvasElement, "il canvas del mondo"),
    names: mustBe(root.querySelector(".relief-names"), HTMLElement, "i nomi dei paesi"),
    turn: mustBe(document.querySelector("[data-relief-turn]"), HTMLInputElement, "il cursore che gira la carta"),
    key: mustBe(document.querySelector("[data-relief-key]"), HTMLElement, "l'altezza di riferimento"),
    readout: mustBe(document.querySelector("[data-relief-readout]"), HTMLElement, "la lettura del paese")
  };
}

class WorldRelief {
  private readonly nodes = reliefNodes();
  private readonly data: ItaliansAbroadSnapshot;
  private readonly shapes: Readonly<Record<AbroadView, CountryShapes>>;
  private readonly drawing: ReliefCanvas;
  private region: RegionPick;
  private view: AbroadView;
  private scene: AbroadScene;
  private heights: Heights;
  private grid: ReliefGrid;
  private touched: number | null = null;
  private frame = 0;

  constructor(data: ItaliansAbroadSnapshot, shapes: WorldShapes, region: RegionPick, view: AbroadView) {
    this.data = data;
    this.shapes = { world: countryShapes(shapes.world, shapes.ids), europe: countryShapes(shapes.europe, shapes.ids) };
    this.region = region;
    this.view = view;
    this.scene = abroadScene(LOCALE_TAG, data, region, view);
    this.heights = heightsOf(this.scene.people);
    this.grid = this.raised(this.heights);
    this.drawing = new ReliefCanvas({
      canvas: this.nodes.canvas,
      turn: this.nodes.turn,
      grid: () => this.grid,
      paint: () => ({ palette: siteReliefPalette(), threshold: null, touched: this.touched }),
      drawn: seen => {
        this.around(seen);
      },
      touched: index => {
        // Il mare, l'Italia e i territori che ISTAT non conta a parte non hanno una cifra.
        const asked = index !== null && this.scene.people.has(this.countryAt(index)) ? index : null;
        this.touched = toggled(this.grid, this.touched, asked);
        this.read();
        this.drawing.still();
      }
    });
  }

  start(): void {
    this.read();
    this.drawing.still();
    this.drawing.bind();
    this.nodes.root.dataset["relief"] = "ready";
  }

  // Il tema cambiato: gli stessi paesi con gli altri colori.
  repaint(): void {
    this.drawing.still();
  }

  show(region: RegionPick, view: AbroadView): void {
    const from: Heights = view === this.view ? this.heights : new Map<string, number>();
    this.region = region;
    this.view = view;
    this.scene = abroadScene(LOCALE_TAG, this.data, region, view);
    this.touched = null;
    this.read();
    const to = heightsOf(this.scene.people);
    cancelAnimationFrame(this.frame);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.settle(to);
      return;
    }
    const start = performance.now();
    const step = (now: number): void => {
      const share = Math.min(1, Math.max(0, (now - start) / RISE_MS));
      if (share === 1) {
        this.settle(to);
        return;
      }
      this.heights = between(from, to, 1 - (1 - share) ** 3);
      this.grid = this.raised(this.heights);
      this.drawing.moving();
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  private settle(heights: Heights): void {
    this.heights = heights;
    this.grid = this.raised(heights);
    this.drawing.still();
  }

  private raised(heights: Heights): ReliefGrid {
    return countryGrid(this.shapes[this.view], heights, this.scene.highest, this.scene.top);
  }

  private countryAt(index: number): string {
    const { ids, owners } = this.shapes[this.view];
    return ids[owners[index] ?? -1] ?? "";
  }

  private read(): void {
    this.nodes.readout.textContent =
      this.touched === null ? t`Tocca un paese per leggerlo.` : touchedCountryText(t, LOCALE_TAG, this.data, this.region, this.countryAt(this.touched));
  }

  private around(seen: ReliefView): void {
    const { canvas, names, key } = this.nodes;
    key.style.height = keyHeight(seen, keyPeople(this.scene.highest));
    names.innerHTML = namesMarkup(namePlaces(this.shapes[this.view], this.grid, seen, this.scene.names, canvas.clientWidth), this.scene.names);
  }
}

export function startPage(context: AppContext, data: ItaliansAbroadSnapshot): void {
  const { root, readout } = reliefNodes();
  const select = mustBe(document.getElementById("abroad-region"), HTMLSelectElement, "il menu della regione");
  const table = mustBe(document.querySelector("[data-abroad-table]"), HTMLElement, "la tabella dei paesi");
  const file = mustBe(document.querySelector("[data-abroad-csv]"), HTMLElement, "il file dei paesi");
  const buttons = [...document.querySelectorAll("[data-world-view]")].map(node => mustBe(node, HTMLButtonElement, "una vista della carta"));
  let region = regionPick(data, askedParam(REGION_PARAM));
  let view = abroadView(askedParam(VIEW_PARAM));
  let relief: WorldRelief | null = null;

  const write = (): void => {
    for (const button of buttons) {
      const active = button.dataset["worldView"] === view;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    writeLeads({ texts: { ...abroadTexts(t, LOCALE_TAG, data), ...pickTexts(t, LOCALE_TAG, data, region, view) }, widths: abroadWidths(data) });
    table.innerHTML = cardTableMarkup(countriesTable(t, LOCALE_TAG, data, region));
    const box = table.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  };
  const choose = (): void => {
    write();
    relief?.show(region, view);
  };

  file.innerHTML = csvDownloadMarkup(countriesCsv(t, LOCALE_TAG, data), t`Scarica tutti i paesi e le regioni (CSV)`);
  select.value = region === null ? "" : (regionNames(data)[region] ?? "");
  write();
  // Le forme dei paesi arrivano dopo l'immagine. Se non arrivano resta l'immagine, e la riga sotto lo dice.
  root.setAttribute("aria-busy", "true");
  void fetchSnapshot(SNAPSHOTS.worldShapes)
    .then(
      shapes => {
        relief = new WorldRelief(data, shapes, region, view);
        relief.start();
        select.disabled = false;
        for (const button of buttons) button.disabled = false;
      },
      () => {
        readout.textContent = unavailableText();
      }
    )
    .finally(() => {
      root.removeAttribute("aria-busy");
    });
  select.addEventListener("change", () => {
    region = regionPick(data, select.value);
    storeParam(REGION_PARAM, region === null ? null : select.value);
    choose();
  });
  for (const button of buttons)
    button.addEventListener("click", () => {
      const asked: AbroadView = button.dataset["worldView"] === "europe" ? "europe" : "world";
      if (asked === view) return;
      view = asked;
      storeParam(VIEW_PARAM, viewParam(view));
      choose();
    });
  bindReveals(document);
  const render = (): void => {
    write();
    relief?.repaint();
  };
  context.playgrounds.set("abroad", { render, bind: () => undefined });
}

function unavailableText(): string {
  return t`I dati non sono arrivati: la mappa resta quella di tutta Italia. Riprova ricaricando la pagina.`;
}

export function showUnavailable(): void {
  reliefNodes().readout.textContent = unavailableText();
}
