// Le forme dei paesi per il rilievo di /italiani-nel-mondo: public/data/world-shapes.json, due griglie di
// quadrati (il mondo e l'Europa) con il paese di ognuno, dai confini di Eurostat (GISCO). Sono un disegno,
// non un dato: si rifanno solo se cambia la vista o se Eurostat pubblica confini nuovi.
//
//   npm run build:world

import { readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { isItaliansAbroadSnapshot, isWorldShapes, type WorldShapes } from "../src/site/types.ts";
import { toEurope } from "./comune-borders.ts";
import { ScriptError } from "./errors.ts";
import { isRecord } from "./guards.ts";
import { fetchOfficialBody, readText } from "./official-fetch.ts";
import { PLACES_HOST } from "./sync-italians-abroad.ts";

export const BORDERS_URL = "https://gisco-services.ec.europa.eu/distribution/v2/countries/geojson/CNTR_RG_20M_2024_4326.geojson";
const OUTPUT = new URL("../public/data/world-shapes.json", import.meta.url);
const RADIANS = Math.PI / 180;

type Point = readonly [number, number];
type Ring = readonly Point[];

interface Frame {
  readonly width: number;
  readonly height: number;
  // Da longitudine e latitudine alla colonna e alla riga della griglia.
  readonly place: (point: Point) => Point;
  // Le isole più piccole di tanti quadrati, che non sono la terra più grande del loro paese, non si
  // disegnano: alte quanto il paese sarebbero aghi sparsi nel mare.
  readonly speck: number;
  readonly keeps: (id: string) => boolean;
}

// Equal Earth (Šavrič, Patterson, Jenny 2018), centrata sul meridiano 10° est: le aree sono in
// proporzione, così un paese vicino ai poli non sembra più grande di com'è.
const WORLD_SPAN = 5.5;
function equalEarth([longitude, latitude]: Point): Point {
  const angle = Math.asin((Math.sqrt(3) / 2) * Math.sin(latitude * RADIANS));
  const square = angle * angle;
  const sixth = square ** 3;
  const x =
    (2 * Math.sqrt(3) * (longitude - 10) * RADIANS * Math.cos(angle)) /
    (3 * (9 * 0.003796 * sixth * square + 7 * 0.000893 * sixth - 3 * 0.081106 * square + 1.340264));
  return [x, angle * (1.340264 - 0.081106 * square + sixth * (0.000893 + 0.003796 * square))];
}

const WORLD_WIDTH = 1000;
const world: Readonly<Omit<Frame, "keeps">> = {
  width: WORLD_WIDTH,
  height: 440,
  speck: 40,
  place: point => {
    const [x, y] = equalEarth(point);
    return [((x + WORLD_SPAN / 2) / WORLD_SPAN) * WORLD_WIDTH, ((1.28 - y) / WORLD_SPAN) * WORLD_WIDTH];
  }
};
// L'Europa nella proiezione della griglia europea (EPSG:3035), in quadrati di 7 km.
const EUROPE_CELL = 7;
const europe: Readonly<Omit<Frame, "keeps">> = {
  width: 730,
  height: 590,
  speck: 60,
  place: ([longitude, latitude]) => {
    const [east, north] = toEurope([latitude * RADIANS, longitude * RADIANS]);
    return [(east / 1000 - 2500) / EUROPE_CELL, (5400 - north / 1000) / EUROPE_CELL];
  }
};

// I quadrati con il centro dentro un poligono (anello esterno e buchi).
function inside(frame: Frame, polygon: readonly Ring[]): readonly number[] {
  const crossings = new Map<number, number[]>();
  for (const ring of polygon) {
    const points = ring.map(frame.place);
    points.forEach(([x2, y2], index) => {
      const [x1, y1] = points[index === 0 ? points.length - 1 : index - 1] ?? [x2, y2];
      for (let line = Math.max(0, Math.ceil(Math.min(y1, y2))); line < Math.max(y1, y2) && line < frame.height; line += 1) {
        const row = crossings.get(line) ?? [];
        row.push(x1 + ((line - y1) / (y2 - y1)) * (x2 - x1));
        crossings.set(line, row);
      }
    });
  }
  const found: number[] = [];
  for (const [line, row] of crossings) {
    row.sort((a, b) => a - b);
    for (let pair = 0; pair + 1 < row.length; pair += 2)
      for (let column = Math.max(0, Math.ceil(row[pair] ?? 0)); column < (row[pair + 1] ?? 0) && column < frame.width; column += 1)
        found.push(line * frame.width + column);
  }
  return found;
}

interface Country {
  readonly id: string;
  readonly polygons: readonly (readonly Ring[])[];
}

function readCountries(payload: unknown): readonly Country[] {
  const features: unknown = isRecord(payload) ? payload["features"] : undefined;
  if (!Array.isArray(features) || features.length < 200) throw new ScriptError(`Mancano i paesi in ${BORDERS_URL}`);
  const point = (value: unknown): Point => {
    const longitude: unknown = Array.isArray(value) ? value[0] : undefined;
    const latitude: unknown = Array.isArray(value) ? value[1] : undefined;
    if (typeof longitude !== "number" || typeof latitude !== "number") throw new ScriptError(`Punto non leggibile in ${BORDERS_URL}`);
    return [longitude, latitude];
  };
  const list = (value: unknown): readonly unknown[] => {
    if (!Array.isArray(value)) throw new ScriptError(`Forma non leggibile in ${BORDERS_URL}`);
    return value;
  };
  return features.map((feature: unknown): Country => {
    const properties: unknown = isRecord(feature) ? feature["properties"] : undefined;
    const geometry: unknown = isRecord(feature) ? feature["geometry"] : undefined;
    const id: unknown = isRecord(properties) ? properties["CNTR_ID"] : undefined;
    if (typeof id !== "string" || !isRecord(geometry)) throw new ScriptError(`Paese non leggibile in ${BORDERS_URL}`);
    const coordinates = list(geometry["coordinates"]);
    const polygons = geometry["type"] === "Polygon" ? [coordinates] : coordinates;
    // Eurostat scrive EL e UK.
    return { id: id === "EL" ? "GR" : id === "UK" ? "GB" : id, polygons: polygons.map(polygon => list(polygon).map(ring => list(ring).map(point))) };
  });
}

// I confini lasciano, accanto a un paese grande, isole di pochi quadrati: alzate sarebbero schegge.
function dropSpecks(frame: Frame, owners: Int32Array): void {
  const seen = new Uint8Array(owners.length);
  const lands = new Map<number, number[][]>();
  owners.forEach((owner, first) => {
    if (owner === 0 || seen[first] === 1) return;
    const land = [first];
    seen[first] = 1;
    // `land` cresce mentre si legge: finisce quando non ci sono più vicini dello stesso paese.
    for (const cell of land)
      for (const near of [cell - 1, cell + 1, cell - frame.width, cell + frame.width]) {
        if (owners[near] !== owner || seen[near] === 1) continue;
        seen[near] = 1;
        land.push(near);
      }
    lands.set(owner, [...(lands.get(owner) ?? []), land]);
  });
  for (const parts of lands.values())
    for (const part of parts.sort((a, b) => b.length - a.length).slice(1)) if (part.length < frame.speck) for (const cell of part) owners[cell] = 0;
}

// La griglia come coppie «paese, quanti quadrati di fila», riga dopo riga da nord: 0 è il mare, gli altri
// numeri sono il posto del paese in `ids`, contando da uno.
function raster(frame: Frame, countries: readonly Country[], places: ReadonlyMap<string, Point>, ids: readonly string[]): WorldShapes["world"] {
  const owners = new Int32Array(frame.width * frame.height);
  for (const { id, polygons } of countries) {
    if (!frame.keeps(id)) continue;
    const parts = polygons.map(polygon => inside(frame, polygon)).sort((a, b) => b.length - a.length);
    parts.forEach((cells, order) => {
      if (order > 0 && cells.length < frame.speck) return;
      for (const cell of cells) owners[cell] = ids.indexOf(id) + 1;
    });
  }
  dropSpecks(frame, owners);
  // Un paese più piccolo di un quadrato ne ha comunque uno, nel suo punto.
  for (const [id, place] of places) {
    if (!frame.keeps(id) || owners.includes(ids.indexOf(id) + 1)) continue;
    const [column, line] = frame.place(place).map(Math.round);
    if (column !== undefined && line !== undefined && column >= 0 && column < frame.width && line >= 0 && line < frame.height)
      owners[line * frame.width + column] = ids.indexOf(id) + 1;
  }
  const runs: number[] = [];
  owners.forEach((owner, index) => {
    if (index > 0 && owners[index - 1] === owner) runs.push((runs.pop() ?? 0) + 1);
    else runs.push(owner, 1);
  });
  return { width: frame.width, height: frame.height, runs };
}

const abroad: unknown = JSON.parse(readFileSync(new URL("../public/data/italians-abroad.json", import.meta.url), "utf8"));
if (!isItaliansAbroadSnapshot(abroad)) throw new ScriptError("italians-abroad.json fuori forma");
const countries = readCountries(JSON.parse(await fetchOfficialBody(BORDERS_URL, readText, { host: PLACES_HOST, timeoutMs: 60_000 })));
const places: ReadonlyMap<string, Point> = new Map(abroad.countries.map((country): [string, Point] => [country[0], [country[2], country[3]]]));
const ids = [...new Set([...countries.map(country => country.id), ...places.keys()])].sort();
// L'Europa di ISTAT e l'Italia, senza la Russia: la carta finirebbe a metà del paese.
const european: ReadonlySet<string> = new Set([
  "IT",
  ...abroad.countries.filter(country => country[1] === 1 && country[0] !== "RU").map(country => country[0])
]);
const shapes: Readonly<WorldShapes> = {
  source: { label: "Confini: © EuroGeographics, Eurostat GISCO, 2024", url: BORDERS_URL, retrievedAt: new Date().toISOString() },
  ids,
  world: raster({ ...world, keeps: id => id !== "AQ" }, countries, places, ids),
  europe: raster({ ...europe, keeps: id => european.has(id) }, countries, places, ids)
};
if (!isWorldShapes(shapes)) throw new ScriptError("world-shapes.json fuori forma");
await writeFile(new URL(`${OUTPUT.href}.tmp`), `${JSON.stringify(shapes)}\n`);
await rename(new URL(`${OUTPUT.href}.tmp`), OUTPUT);
console.log(`world-shapes.json: ${String(shapes.world.runs.length / 2)} tratti per il mondo, ${String(shapes.europe.runs.length / 2)} per l'Europa`);
