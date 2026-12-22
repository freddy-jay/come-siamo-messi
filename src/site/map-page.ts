// /mappa-italia: il rilievo della prima vista è un'immagine già nell'HTML, con i nomi delle città e le
// frasi (scripts/build-map.ts, scripts/build-leads.ts). Qui, arrivata la griglia del censimento, l'immagine
// lascia il posto a un canvas uguale che si può girare (trascinando o con il cursore) e toccare per leggere un
// quadrato. Un secondo cursore allarga il blu, da un abitante su dieci a tutti. Niente si muove da solo.
//
// Le viste in euro (src/site/income-map.ts) usano lo stesso disegno con un blocco per comune: i loro dati
// si scaricano solo quando il lettore ne sceglie una.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import type { AppContext } from "./context.ts";
import { mustBe } from "./errors.ts";
import { fetchSnapshot } from "./fetch-snapshot.ts";
import { writeLeads } from "./lead-writer.ts";
import {
  findComuni,
  incomeRegionRows,
  isMapView,
  KEY_EUROS,
  type MapView,
  type MoneyMeasure,
  moneyThreshold,
  moneyGrid,
  moneyTexts,
  touchedMoneyText
} from "./income-map.ts";
import { blueText, FIRST_TENTHS, keyHeight, labelPlaces, mapTexts, tenthsFrom, tenthsThreshold, touchedText } from "./map-model.ts";
import { bindPlaceSearch } from "./place-search.ts";
import { bindReveals } from "./reveal.ts";
import { decodeGrid, type ReliefGrid, type ReliefPaint, type ReliefView } from "./population-relief.ts";
import { ReliefCanvas, reliefTurns, siteReliefPalette, toggled } from "./relief-canvas.ts";
import { SNAPSHOTS } from "./snapshots.ts";
import type { IncomeMapComune, IncomeMapSnapshot, PopulationGridSnapshot } from "./types.ts";

const TENTHS_PARAM = "abitanti";
const VIEW_PARAM = "mappa";

interface ReliefNodes {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly key: HTMLElement;
  readonly readout: HTMLElement;
  readonly tenths: HTMLInputElement;
  readonly tenthsRow: HTMLElement;
  readonly views: readonly HTMLButtonElement[];
}

function reliefNodes(): ReliefNodes {
  const root = mustBe(document.querySelector("[data-relief]"), HTMLElement, "il rilievo");
  return {
    root,
    canvas: mustBe(root.querySelector("canvas"), HTMLCanvasElement, "il canvas del rilievo"),
    key: mustBe(document.querySelector("[data-relief-key]"), HTMLElement, "la colonna di riferimento"),
    readout: mustBe(document.querySelector("[data-relief-readout]"), HTMLElement, "la lettura del quadrato"),
    tenths: mustBe(document.querySelector("[data-map-tenths]"), HTMLInputElement, "il cursore degli abitanti in blu"),
    tenthsRow: mustBe(document.querySelector("[data-map-tenths-row]"), HTMLElement, "la riga del cursore degli abitanti"),
    views: [...document.querySelectorAll("[data-map-view]")].map(button => mustBe(button, HTMLButtonElement, "una vista della mappa"))
  };
}

function tenthsFromUrl(): number {
  return tenthsFrom(new URLSearchParams(window.location.search).get(TENTHS_PARAM));
}

function viewFromUrl(): MapView {
  const asked = new URLSearchParams(window.location.search).get(VIEW_PARAM);
  return isMapView(asked) ? asked : "residents";
}

// La scelta nell'indirizzo; quella della prima vista non si scrive.
function storeChoice(param: string, value: string, first: string): void {
  const url = new URL(window.location.href);
  if (value === first) url.searchParams.delete(param);
  else url.searchParams.set(param, value);
  window.history.replaceState(window.history.state, "", url);
}

function press(buttons: readonly HTMLButtonElement[], isActive: (button: HTMLButtonElement) => boolean): void {
  for (const button of buttons) {
    const active = isActive(button);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
}

// Una vista in euro pronta da disegnare.
interface MoneyScene {
  readonly measure: MoneyMeasure;
  readonly data: IncomeMapSnapshot;
  readonly grid: ReliefGrid;
}

class Relief {
  private readonly nodes: ReliefNodes;
  private readonly data: PopulationGridSnapshot;
  private readonly grid: ReliefGrid;
  private readonly drawing: ReliefCanvas;
  private tenths = tenthsFromUrl();
  private money: MoneyScene | null = null;
  // La vista chiesta per ultima: se i dati di una precedente arrivano dopo, non la sostituiscono.
  private asked: MapView = "residents";
  private touched: number | null = null;

  constructor(nodes: ReliefNodes, data: PopulationGridSnapshot) {
    this.nodes = nodes;
    this.data = data;
    this.grid = decodeGrid(data);
    this.drawing = new ReliefCanvas({
      canvas: nodes.canvas,
      turns: reliefTurns(),
      grid: () => this.drawn(),
      paint: () => this.paint(),
      drawn: view => {
        this.around(view);
      },
      touched: index => {
        this.touched = toggled(this.drawn(), this.touched, index);
        this.render();
      }
    });
  }

  // Tutto da capo: la prima volta e al cambio di tema.
  render(): void {
    this.write();
    this.drawing.still();
  }

  private write(): void {
    const { tenths, tenthsRow, views, readout } = this.nodes;
    const { money } = this;
    writeLeads({ texts: money === null ? mapTexts(t, LOCALE_TAG, this.data, this.tenths) : moneyTexts(t, LOCALE_TAG, money.data, money.measure) });
    tenths.value = String(this.tenths);
    tenths.setAttribute("aria-valuetext", blueText(t, LOCALE_TAG, this.data, this.tenths));
    press(views, button => button.dataset["mapView"] === (money?.measure ?? "residents"));
    tenthsRow.hidden = money !== null;
    readout.textContent = this.reading();
  }

  // Quello che si legge sotto la mappa: il quadrato o il comune toccato, o l'invito a toccare.
  private reading(): string {
    const { money, touched } = this;
    if (money === null) return touched === null ? t`Tocca la mappa per leggere un chilometro quadrato.` : touchedText(t, LOCALE_TAG, this.grid, touched);
    const owner = touched === null ? undefined : money.grid.blocks?.[touched];
    return owner === undefined || owner < 0 ? t`Tocca la mappa per leggere un comune.` : touchedMoneyText(t, LOCALE_TAG, money.data, money.measure, owner);
  }

  // Cambia vista. I dati in euro si chiedono la prima volta che servono; se non arrivano la mappa resta
  // com'era e lo dice.
  async show(view: MapView): Promise<void> {
    this.asked = view;
    if (view === "residents") {
      this.settleOn(view, null);
      return;
    }
    const { root, readout } = this.nodes;
    root.setAttribute("aria-busy", "true");
    try {
      const data = this.money?.data ?? (await fetchSnapshot(SNAPSHOTS.incomeMap));
      if (this.asked === view) this.settleOn(view, { measure: view, data, grid: moneyGrid(this.grid, data, view) });
    } catch {
      if (this.asked !== view) return;
      this.asked = this.money?.measure ?? "residents";
      readout.textContent = t`I redditi dei comuni non sono arrivati. Riprova fra poco.`;
    } finally {
      root.removeAttribute("aria-busy");
    }
  }

  private settleOn(view: MapView, money: MoneyScene | null): void {
    // Un comune resta acceso passando dal reddito allo stipendio; un quadrato di abitanti no.
    if (money === null || this.money === null) this.touched = null;
    this.money = money;
    storeChoice(VIEW_PARAM, view, "residents");
    this.render();
  }

  bind(): void {
    const { root, tenths, views } = this.nodes;
    // Mentre il dito si muove il disegno è leggero; fermo il cursore torna nitido.
    tenths.addEventListener("input", () => {
      this.tenths = tenthsFrom(tenths.value);
      this.write();
      this.drawing.soon();
    });
    tenths.addEventListener("change", () => {
      storeChoice(TENTHS_PARAM, String(this.tenths), String(FIRST_TENTHS));
    });
    tenths.disabled = false;
    for (const button of views) {
      button.disabled = false;
      button.addEventListener("click", () => {
        const asked = button.dataset["mapView"];
        if (isMapView(asked) && asked !== this.asked) void this.show(asked);
      });
    }
    this.drawing.bind();
    root.dataset["relief"] = "ready";
  }

  private drawn(): ReliefGrid {
    return this.money?.grid ?? this.grid;
  }

  private paint(): ReliefPaint {
    return {
      palette: siteReliefPalette(),
      threshold: this.money === null ? tenthsThreshold(this.data, this.tenths) : moneyThreshold(this.money.data, this.money.measure),
      touched: this.touched
    };
  }

  // La colonna di riferimento e i nomi delle città, portati sulla vista appena disegnata.
  private around(view: ReliefView): void {
    const { root, key } = this.nodes;
    const grid = this.drawn();
    key.style.height = this.money === null ? keyHeight(view) : keyHeight(view, KEY_EUROS);
    for (const place of labelPlaces(this.grid, view, grid)) {
      const label = root.querySelector(`[data-city="${place.name}"]`);
      if (!(label instanceof HTMLElement)) continue;
      label.style.left = place.left;
      label.style.top = place.top;
      label.style.setProperty("--stem", place.stem);
    }
  }
}

// Il proprio comune fra le regioni: i redditi si scaricano quando il lettore tocca il campo.
class ComuneSearch {
  private readonly field = mustBe(document.getElementById("map-comune"), HTMLInputElement, "il campo del comune");
  private readonly rows = mustBe(document.querySelector("[data-region-rows]"), HTMLElement, "la classifica delle regioni");
  private readonly readout = mustBe(document.querySelector("[data-comune-readout]"), HTMLElement, "la lettura del comune");
  private data: IncomeMapSnapshot | null = null;

  bind(): void {
    this.field.disabled = false;
    this.field.addEventListener("focus", () => void this.load());
    bindPlaceSearch({
      id: "map-comune",
      suggest: async query => {
        const data = await this.load();
        return data === null ? [] : findComuni(data, query).map(({ name }) => name);
      },
      pick: () => void this.read(true)
    });
    // Mentre si scrive la scelta quando il nome è completo di sigla.
    this.field.addEventListener("input", () => void this.read(false));
    // Con Invio o uscendo dal campo vale il primo comune che comincia così.
    this.field.addEventListener("change", () => void this.read(true));
  }

  private async load(): Promise<IncomeMapSnapshot | null> {
    try {
      this.data ??= await fetchSnapshot(SNAPSHOTS.incomeMap);
    } catch {
      this.readout.textContent = t`I redditi dei comuni non sono arrivati. Riprova fra poco.`;
    }
    return this.data;
  }

  private async read(settled: boolean): Promise<void> {
    const data = await this.load();
    if (data === null) return;
    const typed = this.field.value.trim();
    const found = findComuni(data, typed);
    const exact = found.find(item => item.name === typed) ?? (settled ? found[0] : undefined);
    if (exact !== undefined) {
      this.field.value = exact.name;
      this.show(data, exact.comune);
    } else if (typed === "") this.show(data, null);
    else if (settled) this.readout.textContent = t`Nessun comune comincia con «${typed}».`;
  }

  private show(data: IncomeMapSnapshot, comune: IncomeMapComune | null): void {
    this.rows.innerHTML = incomeRegionRows(LOCALE_TAG, data, comune);
    this.readout.textContent = comune === null ? "" : touchedMoneyText(t, LOCALE_TAG, data, "income", data.comuni.indexOf(comune));
  }
}

export function startPage(context: AppContext): void {
  new ComuneSearch().bind();
  bindReveals(document);
  // La griglia arriva dopo l'immagine. Se non arriva resta l'immagine, e i comandi spenti lo dicono.
  void fetchSnapshot(SNAPSHOTS.populationGrid).then(
    data => {
      const relief = new Relief(reliefNodes(), data);
      relief.render();
      relief.bind();
      context.playgrounds.set("map", relief);
      const asked = viewFromUrl();
      if (asked !== "residents") void relief.show(asked);
    },
    () => {
      showUnavailable();
    }
  );
}

export function showUnavailable(): void {
  const { readout, tenths, views } = reliefNodes();
  tenths.disabled = true;
  for (const button of views) button.disabled = true;
  readout.textContent = t`La mappa non si può girare in questo momento: i dati non sono arrivati. Riprova ricaricando la pagina.`;
}
