// I cerchi sulla carta del mondo di /italiani-nel-mondo: ogni paese è un cerchio con l'area in proporzione
// al suo valore, al suo posto sulla carta. Chi coprirebbe un vicino si scosta quanto basta.
//
// La carta è una, in proiezione di Mercatore, vista in due modi: il mondo, dove l'Europa è un cerchio solo
// (i suoi paesi si coprirebbero tutti), e l'Europa da vicino. Il conto è fatto a passi fissi e senza caso:
// lo stesso ingresso dà lo stesso disegno in scripts/build-abroad.ts e nel browser. Foglia senza DOM.

export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 620;

// I bordi della carta in gradi: a ovest l'Alaska, a est la Nuova Zelanda, in alto le Svalbard.
const WEST = -168;
const EAST = 180;
const NORTH = 78.5;
const RADIANS = Math.PI / 180;
const UNIT = MAP_WIDTH / ((EAST - WEST) * RADIANS);
const mercator = (latitude: number): number => Math.log(Math.tan(Math.PI / 4 + (latitude * RADIANS) / 2));

// Dalla longitudine e latitudine al posto sulla carta del mondo.
export function project(longitude: number, latitude: number): readonly [number, number] {
  return [(longitude - WEST) * RADIANS * UNIT, (mercator(NORTH) - mercator(latitude)) * UNIT];
}

export interface MapWindow {
  readonly left: number;
  readonly top: number;
  // Quante volte la carta è ingrandita.
  readonly zoom: number;
}

export const WORLD_WINDOW: Readonly<MapWindow> = { left: 0, top: 0, zoom: 1 };
// L'Europa, da Malta alla Svezia centrale.
const EUROPE_NORTH_WEST = project(-25, 63.8);
const EUROPE_SOUTH = project(0, 33.8)[1];
export const EUROPE_WINDOW: Readonly<MapWindow> = {
  left: EUROPE_NORTH_WEST[0],
  top: EUROPE_NORTH_WEST[1],
  zoom: MAP_HEIGHT / (EUROPE_SOUTH - EUROPE_NORTH_WEST[1])
};

const GAP = 2;
const EDGE = 4;
// Sotto questo raggio un cerchio non si vedrebbe: i paesi con pochissime persone si fermano qui.
const LEAST_RADIUS = 3;
const STEPS = 500;
// Negli ultimi passi nessuno torna più verso casa: restano solo gli scostamenti, e chi si copriva si libera.
const SETTLE = 250;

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

const inside = (value: number, radius: number, side: number): number => Math.min(side - EDGE - radius, Math.max(EDGE + radius, value));

// `fill` è la parte del riquadro che i cerchi coprono, tutti insieme.
export function bubbleMap(places: readonly BubblePlace[], view: MapWindow, fill: number): readonly Bubble[] {
  const total = places.reduce((sum, place) => sum + place.value, 0);
  if (total <= 0) return [];
  const area = (MAP_WIDTH * MAP_HEIGHT * fill) / total;
  const nodes = places
    .filter(place => place.value > 0)
    .map(place => {
      const radius = Math.max(LEAST_RADIUS, Math.sqrt((place.value * area) / Math.PI));
      // Le isole del Pacifico oltre il 180° stanno sul bordo a est, accanto alla Nuova Zelanda.
      const [across, down] = project(place.longitude < WEST ? place.longitude + 360 : place.longitude, place.latitude);
      const x = inside((across - view.left) * view.zoom, radius, MAP_WIDTH);
      const y = inside((down - view.top) * view.zoom, radius, MAP_HEIGHT);
      return { id: place.id, homeX: x, homeY: y, x, y, radius };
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
      node.x = inside(node.x, node.radius, MAP_WIDTH);
      node.y = inside(node.y, node.radius, MAP_HEIGHT);
    }
  }
  return nodes.map(({ id, x, y, radius }) => ({ id, x, y, radius }));
}
