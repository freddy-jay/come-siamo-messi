// Un rilievo (src/site/population-relief.ts) in un canvas: si gira trascinando o con il cursore e si tocca
// per leggere. Lo usano /mappa-italia e /italiani-nel-mondo; ogni pagina dice che cosa disegnare e che
// cosa scrivere intorno. Niente si muove da solo.
//
// Mentre il lettore gira la carta il disegno si fa alla grandezza dello schermo o meno; da fermo si
// ridisegna al doppio e si rimpicciolisce, così le colonne sottili hanno i bordi morbidi.

import { must } from "./errors.ts";
import { fitView, paintRelief, type ReliefColors, type ReliefGrid, type ReliefPaint, reliefPalette, type ReliefView } from "./population-relief.ts";
import { siteTheme } from "./theme.ts";

// La larghezza del disegno mentre la carta gira e da ferma, in pixel.
const MOVING_WIDTH = 640;
const STILL_WIDTH = 2200;
// Dopo quanto dall'ultimo giro la carta è ferma.
const SETTLE_MS = 160;
// Sotto questi pixel un trascinamento è un tocco.
const TAP_SLACK = 6;
// Quanto vicino a una colonna basta toccare, in pixel.
const REACH = 12;
// Mezzo giro di carta per una larghezza di riquadro.
const TURN_PER_WIDTH = 180;

export interface ReliefHost {
  readonly canvas: HTMLCanvasElement;
  readonly turn: HTMLInputElement;
  readonly grid: () => ReliefGrid;
  readonly paint: () => ReliefPaint;
  // A disegno fatto: i nomi e la misura seguono la vista.
  readonly drawn: (view: ReliefView) => void;
  // Il quadrato toccato, null sul mare.
  readonly touched: (index: number | null) => void;
}

export function siteReliefPalette(): ReliefPaint["palette"] {
  const theme = siteTheme();
  const colors: ReliefColors = { card: theme.card, line: theme.line, rest: theme.aggregateGrey, pick: theme.primary, touched: theme.selected };
  return reliefPalette(colors);
}

// Toccare di nuovo lo stesso quadrato, o lo stesso blocco, lo spegne.
export function toggled(grid: ReliefGrid, before: number | null, index: number | null): number | null {
  if (before === null || index === null) return index;
  const same = grid.blocks === null ? before === index : grid.blocks[before] === grid.blocks[index];
  return same ? null : index;
}

// L'angolo fra −180 e 180, come il cursore.
function wrapTurn(turn: number): number {
  return ((((turn + 180) % 360) + 360) % 360) - 180;
}

export class ReliefCanvas {
  private readonly host: ReliefHost;
  private readonly buffer = document.createElement("canvas");
  private angle: number;
  private frame = 0;
  private settle = 0;

  constructor(host: ReliefHost) {
    this.host = host;
    // La carta parte dal giro scritto nel cursore.
    this.angle = Number(host.turn.defaultValue);
    host.turn.value = host.turn.defaultValue;
  }

  bind(): void {
    const { canvas, turn } = this.host;
    turn.addEventListener("input", () => {
      this.turnTo(Number(turn.value));
    });
    let start: { readonly x: number; readonly y: number; readonly turn: number; readonly id: number } | null = null;
    canvas.addEventListener("pointerdown", event => {
      start = { x: event.clientX, y: event.clientY, turn: this.angle, id: event.pointerId };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", event => {
      if (start?.id !== event.pointerId || Math.abs(event.clientX - start.x) < TAP_SLACK) return;
      this.turnTo(wrapTurn(start.turn + ((event.clientX - start.x) / canvas.clientWidth) * TURN_PER_WIDTH));
    });
    canvas.addEventListener("pointerup", event => {
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) < TAP_SLACK) this.host.touched(this.under(event));
      start = null;
    });
    // Il dito che scorre la pagina annulla il trascinamento: la carta resta dov'è.
    canvas.addEventListener("pointercancel", () => {
      start = null;
    });
    turn.disabled = false;
  }

  // Il disegno da fermo, nitido.
  still(): void {
    this.draw(STILL_WIDTH);
  }

  // Il disegno di un momento, più leggero: per chi muove la carta fotogramma per fotogramma.
  moving(): void {
    this.draw(MOVING_WIDTH);
  }

  private turnTo(turn: number): void {
    this.angle = turn;
    this.host.turn.value = String(Math.round(turn));
    this.soon();
  }

  // Un disegno leggero al prossimo fotogramma, e quello nitido quando i comandi si fermano.
  soon(): void {
    window.clearTimeout(this.settle);
    this.settle = window.setTimeout(() => {
      this.still();
    }, SETTLE_MS);
    if (this.frame !== 0) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.moving();
    });
  }

  // Il quadrato sotto il dito, o il più vicino entro 12 pixel: le colonne sono sottili.
  private under(event: PointerEvent): number | null {
    const { canvas, grid, paint } = this.host;
    const box = canvas.getBoundingClientRect();
    const width = Math.round(box.width);
    const height = Math.round(box.height);
    const owners = new Int32Array(width * height);
    paintRelief(grid(), fitView(grid(), this.angle, width, height), paint(), new Uint32Array(width * height), owners);
    const x = Math.round(event.clientX - box.left);
    const y = Math.round(event.clientY - box.top);
    let best: number | null = null;
    let nearest = REACH + 1;
    for (let row = Math.max(0, y - REACH); row <= Math.min(height - 1, y + REACH); row += 1)
      for (let column = Math.max(0, x - REACH); column <= Math.min(width - 1, x + REACH); column += 1) {
        const owner = owners[row * width + column] ?? -1;
        const distance = Math.hypot(column - x, row - y);
        if (owner < 0 || distance >= nearest) continue;
        nearest = distance;
        best = owner;
      }
    return best;
  }

  private draw(width: number): void {
    const { canvas, grid, paint, drawn } = this.host;
    const height = Math.round((width * canvas.clientHeight) / Math.max(1, canvas.clientWidth));
    if (height === 0) return;
    const view = fitView(grid(), this.angle, width, height);
    this.buffer.width = width;
    this.buffer.height = height;
    const image = new ImageData(width, height);
    paintRelief(grid(), view, paint(), new Uint32Array(image.data.buffer));
    must(this.buffer.getContext("2d"), "il canvas di lavoro").putImageData(image, 0, 0);
    const shown = Math.min(STILL_WIDTH, Math.round(canvas.clientWidth * Math.min(3, window.devicePixelRatio)));
    const shownHeight = Math.round((shown * height) / width);
    if (canvas.width !== shown || canvas.height !== shownHeight) {
      canvas.width = shown;
      canvas.height = shownHeight;
    }
    const context = must(canvas.getContext("2d"), "il canvas del rilievo");
    context.clearRect(0, 0, shown, shownHeight);
    context.imageSmoothingQuality = "high";
    context.drawImage(this.buffer, 0, 0, shown, shownHeight);
    drawn(view);
  }
}
