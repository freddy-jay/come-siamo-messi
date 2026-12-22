// La carta sotto i cerchi di /italiani-nel-mondo: public/mondo.svg, le terre con i confini degli stati e
// l'Italia a parte, dai confini di Eurostat (GISCO). È un disegno, non un dato: si rifà solo se cambia la
// proiezione (src/site/bubble-map.ts) o se Eurostat pubblica confini nuovi.
//
//   npm run build:world

import { writeFile } from "node:fs/promises";
import { EUROPE_WINDOW, MAP_HEIGHT, MAP_WIDTH, project } from "../src/site/bubble-map.ts";
import { ScriptError } from "./errors.ts";
import { isRecord } from "./guards.ts";
import { fetchOfficialBody, readText } from "./official-fetch.ts";
import { PLACES_HOST } from "./sync-italians-abroad.ts";

const BORDERS_URL = "https://gisco-services.ec.europa.eu/distribution/v2/countries/geojson/CNTR_RG_60M_2024_4326.geojson";
// I punti vanno su una griglia, la stessa per due paesi confinanti: i confini restano uno sopra l'altro.
// Più fitta in Europa, che la pagina ingrandisce.
const FINE = 5;
const COARSE = 1.25;
const BEYOND = 20;

function snap(position: readonly unknown[]): readonly [number, number] {
  const [longitude, latitude] = position;
  if (typeof longitude !== "number" || typeof latitude !== "number") throw new ScriptError(`Punto non leggibile in ${BORDERS_URL}`);
  const [x, y] = project(longitude, Math.max(-85, Math.min(85, latitude)));
  const near =
    x > EUROPE_WINDOW.left - BEYOND &&
    x < EUROPE_WINDOW.left + MAP_WIDTH / EUROPE_WINDOW.zoom + BEYOND &&
    y > EUROPE_WINDOW.top - BEYOND &&
    y < EUROPE_WINDOW.top + MAP_HEIGHT / EUROPE_WINDOW.zoom + BEYOND;
  const grid = near ? FINE : COARSE;
  return [Math.round(x * grid) / grid, Math.round(y * grid) / grid];
}

const short = (value: number): string => String(Math.round(value * 10) / 10);

function ringPath(ring: readonly unknown[]): string {
  const points: (readonly [number, number])[] = [];
  for (const position of ring) {
    if (!Array.isArray(position)) throw new ScriptError(`Anello non leggibile in ${BORDERS_URL}`);
    const point = snap(position);
    const last = points.at(-1);
    if (last?.[0] !== point[0] || last[1] !== point[1]) points.push(point);
  }
  const seen = points.some(([x, y]) => x > 0 && x < MAP_WIDTH && y > 0 && y < MAP_HEIGHT);
  if (!seen || points.length < 4) return "";
  let [x, y] = points[0] ?? [0, 0];
  let path = `M${short(x)} ${short(y)}`;
  for (const [nextX, nextY] of points.slice(1, -1)) {
    path += `l${short(nextX - x)} ${short(nextY - y)}`;
    [x, y] = [nextX, nextY];
  }
  return `${path}z`;
}

function rings(geometry: unknown): readonly (readonly unknown[])[] {
  const coordinates: unknown = isRecord(geometry) ? geometry["coordinates"] : undefined;
  if (!isRecord(geometry) || !Array.isArray(coordinates)) throw new ScriptError(`Forma non leggibile in ${BORDERS_URL}`);
  const polygons: readonly unknown[] = geometry["type"] === "Polygon" ? [coordinates] : coordinates;
  return polygons.flatMap((polygon): readonly (readonly unknown[])[] => {
    if (!Array.isArray(polygon)) return [];
    const parts: readonly unknown[] = polygon;
    return parts.filter(ring => Array.isArray(ring));
  });
}

const payload: unknown = JSON.parse(await fetchOfficialBody(BORDERS_URL, readText, { host: PLACES_HOST, timeoutMs: 60_000 }));
const features: unknown = isRecord(payload) ? payload["features"] : undefined;
if (!Array.isArray(features) || features.length < 200) throw new ScriptError(`Mancano i paesi in ${BORDERS_URL}`);
// Le forme di tutti i paesi, o della sola Italia; l'Antartide resta fuori dalla carta.
const shapes = (wanted: (id: unknown) => boolean): string =>
  features
    .filter(feature => isRecord(feature))
    .filter(feature => isRecord(feature["properties"]) && wanted(feature["properties"]["CNTR_ID"]))
    .map(feature => rings(feature["geometry"]).map(ringPath).join(""))
    .join("");
const italy = shapes(id => id === "IT");
const land = shapes(id => id !== "IT" && id !== "AQ");
if (italy === "") throw new ScriptError(`Manca l'Italia in ${BORDERS_URL}`);
const path = (name: string, d: string): string => `<path id="${name}" d="${d}"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(MAP_WIDTH)} ${String(MAP_HEIGHT)}"><!-- Confini: © EuroGeographics, Eurostat GISCO -->${path("terre", land)}${path("italia", italy)}</svg>\n`;
await writeFile(new URL("../public/mondo.svg", import.meta.url), svg);
console.log(`mondo.svg: ${String(Math.round(svg.length / 1024))} KB`);
