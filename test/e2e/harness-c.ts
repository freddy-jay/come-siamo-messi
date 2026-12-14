// Gli aiuti delle prove a clic del gruppo C (14 dicembre 2026, «teach through graphics»): le forme
// nuove di /lavoro, /redditi e /le-mie-tasse, misurate sulla pagina disegnata. Stanno qui e non in
// harness.ts perché quel file è condiviso fra i gruppi che lavorano insieme.

import type { Locator } from "playwright";
import { E2EError } from "./services.ts";

// Una barra con il suo riferimento (.ref-bar): le scritte, e dove stanno sulla traccia da 0 a 100 il
// pieno, la linea dell'UE e la parentesi della distanza.
export interface RefBarShape {
  readonly name: string;
  readonly value: string;
  readonly reference: string;
  readonly gap: string;
  readonly fill: number;
  readonly line: number;
  readonly braceLeft: number;
  readonly braceRight: number;
  // Le scritte stanno dentro la scheda e non si toccano.
  readonly inside: boolean;
  readonly apart: boolean;
}

export async function refBarsShape(bars: Locator): Promise<readonly RefBarShape[]> {
  return bars.evaluate(node =>
    [...node.querySelectorAll(".ref-bar")].map(bar => {
      const track = bar.querySelector(".ref-bar-track")?.getBoundingClientRect();
      const percent = (x: number | undefined): number => (track && x !== undefined && track.width > 0 ? ((x - track.left) / track.width) * 100 : NaN);
      const brace = bar.querySelector(".ref-bar-gap i")?.getBoundingClientRect();
      const card = node.closest(".analysis-card")?.getBoundingClientRect() ?? node.getBoundingClientRect();
      const labels = [...bar.querySelectorAll(".ref-bar-head > *, .ref-bar-ref b, .ref-bar-gap b")]
        .map(label => label.getBoundingClientRect())
        .filter(box => box.width > 0);
      const text = (selector: string): string => (bar.querySelector(selector)?.textContent ?? "").replace(/\s+/g, " ").trim();
      return {
        name: text(".ref-bar-name"),
        value: text(".ref-bar-value"),
        reference: text(".ref-bar-ref b"),
        gap: text(".ref-bar-gap b"),
        fill: percent(bar.querySelector(".ref-bar-fill")?.getBoundingClientRect().right),
        line: percent(bar.querySelector(".ref-bar-line")?.getBoundingClientRect().right),
        braceLeft: percent(brace?.left),
        braceRight: percent(brace?.right),
        inside: labels.every(box => box.left >= card.left - 1 && box.right <= card.right + 1),
        apart: labels.every((box, a) =>
          labels.every((other, b) => a >= b || box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top)
        )
      };
    })
  );
}

// La barra è al suo valore, la linea al riferimento, la parentesi va dall'uno all'altro: tutto sulla
// stessa traccia da 0 a 100, entro mezzo punto.
export function assertRefBar(shape: RefBarShape, answer: number, reference: number, what: string): void {
  const near = (drawn: number, expected: number, part: string): void => {
    if (!(Math.abs(drawn - expected) < 0.6)) throw new E2EError(`${what}: ${part} a ${drawn.toFixed(1)}, atteso ${expected.toFixed(1)}`);
  };
  near(shape.fill, answer, "la barra");
  near(shape.line, reference, "la linea dell'UE");
  near(shape.braceLeft, Math.min(answer, reference), "l'inizio della parentesi");
  near(shape.braceRight, Math.max(answer, reference), "la fine della parentesi");
  if (!shape.inside) throw new E2EError(`${what}: una scritta esce dalla scheda`);
  if (!shape.apart) throw new E2EError(`${what}: due scritte si toccano`);
}

// Una griglia di 100 segni (.crowd-grid): per ogni gruppo, nell'ordine delle sue corse, quanti segni ha
// (la somma delle corse riga per riga, ogni riga vale 20) e la sua classe.
export interface CrowdGridGroup {
  readonly figures: number;
  readonly kind: string;
}

export async function crowdGridShape(grid: Locator): Promise<readonly CrowdGridGroup[]> {
  return grid.evaluate(node => {
    const groups: { figures: number; kind: string }[] = [];
    for (const line of node.querySelectorAll(".crowd-line")) {
      const width = line.getBoundingClientRect().width;
      [...line.querySelectorAll(".crowd-run")].forEach((run, index) => {
        const kind = [...run.classList].filter(name => name !== "crowd-run").join(" ");
        const group = groups[index] ?? { figures: 0, kind };
        group.figures += width > 0 ? (run.getBoundingClientRect().width / width) * 20 : NaN;
        groups[index] = group;
      });
    }
    return groups.map(group => ({ figures: Math.round(group.figures * 100) / 100, kind: group.kind }));
  });
}

// I segni di ogni gruppo sono interi, fanno 100 e ognuno sta a meno di un segno dalla sua quota esatta.
export function assertCrowdGrid(groups: readonly CrowdGridGroup[], shares: readonly number[], what: string): void {
  if (groups.length !== shares.length) throw new E2EError(`${what}: ${String(groups.length)} gruppi, attesi ${String(shares.length)}`);
  const total = groups.reduce((sum, group) => sum + group.figures, 0);
  if (Math.abs(total - 100) > 0.1) throw new E2EError(`${what}: ${String(total)} segni, attesi 100`);
  groups.forEach((group, index) => {
    const share = shares[index] ?? NaN;
    if (Math.abs(group.figures - Math.round(group.figures)) > 0.1)
      throw new E2EError(`${what}: il gruppo ${String(index + 1)} ha segni tagliati (${String(group.figures)})`);
    if (!(Math.abs(group.figures - share) < 1))
      throw new E2EError(`${what}: il gruppo ${String(index + 1)} ha ${String(group.figures)} segni per ${String(share)}`);
  });
}
