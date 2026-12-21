// Un mondo di cerchi: ogni paese è un cerchio con l'area in proporzione al suo valore, messo più vicino
// possibile al suo posto sulla carta senza coprire i vicini. È il disegno di /italiani-nel-mondo. Su una
// carta vera l'Europa, dove vive più di metà degli italiani all'estero, sarebbe grande un'unghia.
//
// Il conto è fatto a passi fissi e senza caso: lo stesso ingresso dà lo stesso disegno in
// scripts/build-abroad.ts e nel browser. Foglia senza DOM.

export const BUBBLE_WIDTH = 1000;
export const BUBBLE_HEIGHT = 1000;
// Quanta parte del riquadro coprono i cerchi, tutti insieme.
const FILL = 0.4;
const GAP = 4;
const EDGE = 4;
// Sotto questo raggio un cerchio non si vedrebbe: i paesi con pochissime persone si fermano qui.
const LEAST_RADIUS = 2.5;
const STEPS = 700;
// Negli ultimi passi nessuno torna più verso casa: restano solo gli scostamenti, e chi si copriva si libera.
const SETTLE = 300;

export interface BubblePlace {
  readonly id: string;
  readonly longitude: number;
  readonly latitude: number;
  readonly value: number;
}

export interface Bubble {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

type Stops = readonly (readonly [number, number])[];
// La carta stirata: gli oceani si stringono e l'Europa si allarga. Gradi e posto nel riquadro.
const ACROSS: Readonly<Stops> = [
  [-180, 0],
  [-110, 90],
  [-40, 330],
  [-10, 470],
  [25, 800],
  [60, 900],
  [180, 1000]
];
const DOWN: Readonly<Stops> = [
  [75, 40],
  [60, 110],
  [36, 500],
  [0, 640],
  [-40, 900],
  [-90, 1000]
];

function along(stops: Stops, value: number): number {
  for (let index = 1; index < stops.length; index += 1) {
    const [from, start] = stops[index - 1] ?? [0, 0];
    const [to, end] = stops[index] ?? [0, 0];
    if ((value - from) * (value - to) <= 0) return start + ((value - from) / (to - from)) * (end - start);
  }
  return stops.at(-1)?.[1] ?? 0;
}

export function bubbleMap(places: readonly BubblePlace[]): readonly Bubble[] {
  const total = places.reduce((sum, place) => sum + place.value, 0);
  if (total <= 0) return [];
  const area = (BUBBLE_WIDTH * BUBBLE_HEIGHT * FILL) / total;
  const nodes = places
    .filter(place => place.value > 0)
    .map(place => {
      const x = along(ACROSS, place.longitude);
      const y = along(DOWN, place.latitude);
      return { id: place.id, homeX: x, homeY: y, x, y, radius: Math.max(LEAST_RADIUS, Math.sqrt((place.value * area) / Math.PI)) };
    });
  for (let step = 0; step < STEPS; step += 1) {
    // Prima ognuno torna un poco verso casa, sempre meno, poi chi si tocca si scosta: il più piccolo di più.
    const pull = 0.08 * Math.max(0, 1 - step / (STEPS - SETTLE));
    for (const node of nodes) {
      node.x += (node.homeX - node.x) * pull;
      node.y += (node.homeY - node.y) * pull;
    }
    for (let first = 0; first < nodes.length; first += 1)
      for (let second = first + 1; second < nodes.length; second += 1) {
        const a = nodes[first];
        const b = nodes[second];
        if (a === undefined || b === undefined) continue;
        const room = a.radius + b.radius + GAP;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        if (Math.abs(dx) >= room || Math.abs(dy) >= room) continue;
        let distance = Math.hypot(dx, dy);
        if (distance >= room) continue;
        if (distance === 0) {
          dx = first % 2 === 0 ? 1 : -1;
          dy = 1;
          distance = Math.SQRT2;
        }
        const push = (room - distance) / distance;
        const share = b.radius ** 2 / (a.radius ** 2 + b.radius ** 2);
        a.x -= dx * push * share;
        a.y -= dy * push * share;
        b.x += dx * push * (1 - share);
        b.y += dy * push * (1 - share);
      }
    for (const node of nodes) {
      node.x = Math.min(BUBBLE_WIDTH - EDGE - node.radius, Math.max(EDGE + node.radius, node.x));
      node.y = Math.min(BUBBLE_HEIGHT - EDGE - node.radius, Math.max(EDGE + node.radius, node.y));
    }
  }
  return nodes.map(({ id, x, y, radius }) => ({ id, x, y, radius }));
}
