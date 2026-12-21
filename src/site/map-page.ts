// /mappa-italia: il rilievo della prima vista è un'immagine già nell'HTML, con i nomi delle città e le
// frasi (scripts/build-map.ts, scripts/build-leads.ts). Qui, arrivata la griglia del censimento, l'immagine
// lascia il posto a un canvas uguale che si può girare (trascinando o con il cursore), accendere per parte
// degli abitanti e toccare per leggere un quadrato. Niente si muove da solo.
//
// Le viste in euro (src/site/income-map.ts) usano lo stesso disegno con un blocco per comune: i loro dati
// si scaricano solo quando il lettore ne sceglie una.
//
// Mentre il lettore gira la carta il disegno si fa alla grandezza dello schermo o meno; da fermo si
// ridisegna al doppio e si rimpicciolisce, così le colonne sottili hanno i bordi morbidi.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import type { AppContext } from "./context.ts";
import { must, mustBe } from "./errors.ts";
import { fetchSnapshot } from "./fetch-snapshot.ts";
import { writeLeads } from "./lead-writer.ts";
import { isMapView, KEY_EUROS, type MapView, type MoneyMeasure, moneyThreshold, moneyGrid, moneyTexts, touchedMoneyText } from "./income-map.ts";
import { focusThreshold, isMapFocus, keyHeight, labelPlaces, type MapFocus, mapTexts, touchedText } from "./map-model.ts";
import { decodeGrid, fitView, paintRelief, type ReliefGrid, reliefPalette } from "./population-relief.ts";
import { SNAPSHOTS } from "./snapshots.ts";
import { siteTheme } from "./theme.ts";
import type { IncomeMapSnapshot, PopulationGridSnapshot } from "./types.ts";

const FOCUS_PARAM = "abitanti";
const VIEW_PARAM = "mappa";
// Il lato del disegno mentre la carta gira e da ferma, in pixel.
const MOVING_SIDE = 640;
const STILL_SIDE = 2200;
// Dopo quanto dall'ultimo giro la carta è ferma.
const SETTLE_MS = 160;
// Sotto questi pixel un trascinamento è un tocco.
const TAP_SLACK = 6;
// Mezzo giro di carta per una larghezza di riquadro.
const TURN_PER_WIDTH = 180;

interface ReliefNodes {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly turn: HTMLInputElement;
  readonly key: HTMLElement;
  readonly readout: HTMLElement;
  readonly buttons: readonly HTMLButtonElement[];
  readonly focusGroup: HTMLElement;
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

// L'angolo fra −180 e 180, come il cursore.
function wrapTurn(turn: number): number {
  return ((((turn + 180) % 360) + 360) % 360) - 180;
}

class Relief {
  private readonly nodes: ReliefNodes;
  private readonly data: PopulationGridSnapshot;
  private readonly grid: ReliefGrid;
  private readonly buffer = document.createElement("canvas");
  private focus = focusFromUrl();
  private money: MoneyScene | null = null;
  // La vista chiesta per ultima: se i dati di una precedente arrivano dopo, non la sostituiscono.
  private asked: MapView = "residents";
  private turn = 0;
  private touched: number | null = null;
  private frame = 0;
  private settle = 0;

  constructor(nodes: ReliefNodes, data: PopulationGridSnapshot) {
    this.nodes = nodes;
    this.data = data;
    this.grid = decodeGrid(data);
  }

  // Tutto da capo: la prima volta e al cambio di tema.
  render(): void {
    const { buttons, views, focusGroup, readout } = this.nodes;
    const { money } = this;
    writeLeads({
      texts: money === null ? mapTexts(t, LOCALE_TAG, this.data, this.focus) : moneyTexts(t, LOCALE_TAG, money.data, money.measure)
    });
    press(buttons, button => button.dataset["mapFocus"] === this.focus);
    press(views, button => button.dataset["mapView"] === (money?.measure ?? "residents"));
    focusGroup.hidden = money !== null;
    readout.textContent = this.reading();
    this.draw(STILL_SIDE);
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
    const { root, canvas, turn, buttons, views } = this.nodes;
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
    turn.addEventListener("input", () => {
      this.turnTo(Number(turn.value));
    });
    let start: { readonly x: number; readonly y: number; readonly turn: number; readonly id: number } | null = null;
    canvas.addEventListener("pointerdown", event => {
      start = { x: event.clientX, y: event.clientY, turn: this.turn, id: event.pointerId };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", event => {
      if (start?.id !== event.pointerId || Math.abs(event.clientX - start.x) < TAP_SLACK) return;
      this.turnTo(wrapTurn(start.turn + ((event.clientX - start.x) / canvas.clientWidth) * TURN_PER_WIDTH));
    });
    canvas.addEventListener("pointerup", event => {
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) < TAP_SLACK) this.touch(event);
      start = null;
    });
    // Il dito che scorre la pagina annulla il trascinamento: la carta resta dov'è.
    canvas.addEventListener("pointercancel", () => {
      start = null;
    });
    turn.disabled = false;
    root.dataset["relief"] = "ready";
  }

  private turnTo(turn: number): void {
    this.turn = turn;
    this.nodes.turn.value = String(Math.round(turn));
    window.clearTimeout(this.settle);
    this.settle = window.setTimeout(() => {
      this.draw(STILL_SIDE);
    }, SETTLE_MS);
    if (this.frame !== 0) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw(MOVING_SIDE);
    });
  }

  private drawn(): ReliefGrid {
    return this.money?.grid ?? this.grid;
  }

  private touch(event: PointerEvent): void {
    const box = this.nodes.canvas.getBoundingClientRect();
    // Il quadrato sotto il dito, o il più vicino entro 12 pixel: le colonne sono sottili.
    const side = Math.round(box.width);
    const owners = new Int32Array(side * side);
    paintRelief(this.drawn(), fitView(this.drawn(), this.turn, side, side), this.paint(), new Uint32Array(side * side), owners);
    const x = Math.round(event.clientX - box.left);
    const y = Math.round(event.clientY - box.top);
    let best: number | null = null;
    let nearest = 13;
    for (let row = Math.max(0, y - 12); row <= Math.min(side - 1, y + 12); row += 1)
      for (let column = Math.max(0, x - 12); column <= Math.min(side - 1, x + 12); column += 1) {
        const owner = owners[row * side + column] ?? -1;
        const distance = Math.hypot(column - x, row - y);
        if (owner < 0 || distance >= nearest) continue;
        nearest = distance;
        best = owner;
      }
    // Toccare di nuovo lo stesso quadrato, o lo stesso comune, lo spegne.
    const blocks = this.drawn().blocks;
    const same = best !== null && this.touched !== null && (blocks === null ? best === this.touched : blocks[best] === blocks[this.touched]);
    this.touched = same ? null : best;
    this.render();
  }

  private paint(): Parameters<typeof paintRelief>[2] {
    const theme = siteTheme();
    return {
      palette: reliefPalette({ card: theme.card, line: theme.line, rest: theme.aggregateGrey, pick: theme.primary, touched: theme.selected }),
      threshold: this.money === null ? focusThreshold(this.data, this.focus) : moneyThreshold(this.money.data, this.money.measure),
      touched: this.touched
    };
  }

  private draw(side: number): void {
    const { root, canvas, key } = this.nodes;
    const grid = this.drawn();
    const view = fitView(grid, this.turn, side, side);
    this.buffer.width = side;
    this.buffer.height = side;
    const image = new ImageData(side, side);
    paintRelief(grid, view, this.paint(), new Uint32Array(image.data.buffer));
    must(this.buffer.getContext("2d"), "il canvas di lavoro").putImageData(image, 0, 0);
    const shown = Math.min(STILL_SIDE, Math.round(canvas.clientWidth * Math.min(3, window.devicePixelRatio)));
    if (canvas.width !== shown) {
      canvas.width = shown;
      canvas.height = shown;
    }
    const context = must(canvas.getContext("2d"), "il canvas del rilievo");
    context.clearRect(0, 0, shown, shown);
    context.imageSmoothingQuality = "high";
    context.drawImage(this.buffer, 0, 0, shown, shown);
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
