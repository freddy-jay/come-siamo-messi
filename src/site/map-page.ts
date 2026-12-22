// /mappa-italia: il rilievo della prima vista è un'immagine già nell'HTML, con i nomi delle città e le
// frasi (scripts/build-map.ts, scripts/build-leads.ts). Qui, arrivata la griglia del censimento, l'immagine
// lascia il posto a un canvas uguale che si può girare (trascinando o con il cursore), accendere per parte
// degli abitanti e toccare per leggere un quadrato. Niente si muove da solo.
//
// Le viste in euro (src/site/income-map.ts) usano lo stesso disegno con un blocco per comune: i loro dati
// si scaricano solo quando il lettore ne sceglie una.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import type { AppContext } from "./context.ts";
import { mustBe } from "./errors.ts";
import { fetchSnapshot } from "./fetch-snapshot.ts";
import { writeLeads } from "./lead-writer.ts";
import { isMapView, KEY_EUROS, type MapView, type MoneyMeasure, moneyThreshold, moneyGrid, moneyTexts, touchedMoneyText } from "./income-map.ts";
import { focusThreshold, isMapFocus, keyHeight, labelPlaces, type MapFocus, mapTexts, mapWidths, touchedText } from "./map-model.ts";
import { decodeGrid, type ReliefGrid, type ReliefPaint, type ReliefView } from "./population-relief.ts";
import { ReliefCanvas, siteReliefPalette, toggled } from "./relief-canvas.ts";
import { SNAPSHOTS } from "./snapshots.ts";
import type { IncomeMapSnapshot, PopulationGridSnapshot } from "./types.ts";

const FOCUS_PARAM = "abitanti";
const VIEW_PARAM = "mappa";

interface ReliefNodes {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly turn: HTMLInputElement;
  readonly key: HTMLElement;
  readonly readout: HTMLElement;
  readonly buttons: readonly HTMLButtonElement[];
  readonly focusGroup: HTMLElement;
  readonly share: HTMLElement;
  readonly views: readonly HTMLButtonElement[];
}

function reliefNodes(): ReliefNodes {
  const root = mustBe(document.querySelector("[data-relief]"), HTMLElement, "il rilievo");
  return {
    root,
    canvas: mustBe(root.querySelector("canvas"), HTMLCanvasElement, "il canvas del rilievo"),
    turn: mustBe(document.querySelector("[data-relief-turn]"), HTMLInputElement, "il cursore che gira la carta"),
    key: mustBe(document.querySelector("[data-relief-key]"), HTMLElement, "la colonna di riferimento"),
    readout: mustBe(document.querySelector("[data-relief-readout]"), HTMLElement, "la lettura del quadrato"),
    buttons: [...document.querySelectorAll("[data-map-focus]")].map(button => mustBe(button, HTMLButtonElement, "una parte degli abitanti")),
    focusGroup: mustBe(document.querySelector("[data-map-focus-group]"), HTMLElement, "le parti degli abitanti"),
    share: mustBe(document.querySelector("[data-map-share]"), HTMLElement, "le barre di abitanti e territorio"),
    views: [...document.querySelectorAll("[data-map-view]")].map(button => mustBe(button, HTMLButtonElement, "una vista della mappa"))
  };
}

function focusFromUrl(): MapFocus {
  const asked = new URLSearchParams(window.location.search).get(FOCUS_PARAM);
  return isMapFocus(asked) ? asked : "half";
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
  private focus = focusFromUrl();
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
      turn: nodes.turn,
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
    const { buttons, views, focusGroup, share, readout } = this.nodes;
    const { money } = this;
    if (money === null) writeLeads({ texts: mapTexts(t, LOCALE_TAG, this.data, this.focus), widths: mapWidths(this.data, this.focus) });
    else writeLeads({ texts: moneyTexts(t, LOCALE_TAG, money.data, money.measure) });
    press(buttons, button => button.dataset["mapFocus"] === this.focus);
    press(views, button => button.dataset["mapView"] === (money?.measure ?? "residents"));
    focusGroup.hidden = money !== null;
    share.hidden = money !== null;
    readout.textContent = this.reading();
    this.drawing.still();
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
    const { root, buttons, views } = this.nodes;
    for (const button of buttons)
      button.addEventListener("click", () => {
        const asked = button.dataset["mapFocus"];
        if (!isMapFocus(asked) || asked === this.focus) return;
        this.focus = asked;
        storeChoice(FOCUS_PARAM, asked, "half");
        this.render();
      });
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
      threshold: this.money === null ? focusThreshold(this.data, this.focus) : moneyThreshold(this.money.data, this.money.measure),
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

export function startPage(context: AppContext): void {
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
  const { readout, buttons, views } = reliefNodes();
  for (const button of [...buttons, ...views]) button.disabled = true;
  readout.textContent = t`La mappa non si può girare in questo momento: i dati non sono arrivati. Riprova ricaricando la pagina.`;
}
