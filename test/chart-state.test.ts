import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  acceptSceneUrl,
  cardToScrollTo,
  readChartCompare,
  readChartYear,
  readSceneUrl,
  writeCardUrl,
  writeChartCompare,
  writeChartYear,
  writeSceneUrl,
  writeValueModeUrl,
  type PageCards,
  type SceneUrlValues
} from "../src/site/app/chart-state.ts";
import type { SceneSelection } from "../src/site/types.ts";

// Lo stato di una scheda nell'URL: un link condiviso deve riaprire la stessa lettura (anno, voce,
// confronto fra due anni) e non deve portarsi dietro le scelte di una scena che non le ha.

void test("le scelte di una scena fanno andata e ritorno nell'URL con i nomi di campo della scena", () => {
  const params = new URLSearchParams("scene=funding&euro=oggi");
  const keys = { year: "anno", slice: "voce" };
  writeSceneUrl(params, { year: "2015", slice: "generalGovernment" }, keys, ["anno", "voce", "eta"]);
  assert.equal(params.toString(), "scene=funding&euro=oggi&anno=2015&voce=generalGovernment");
  assert.deepEqual(readSceneUrl(params, keys), { year: "2015", slice: "generalGovernment" });
});

void test("passando a una scena con meno scelte i parametri vecchi si tolgono e quelli ignoti restano fuori", () => {
  const params = new URLSearchParams("anno=2020&voce=contributions&eta=66&privato=intatto");
  writeSceneUrl(params, { focus: null, arbitrario: "ignorato" }, { focus: "anno" }, ["anno", "voce", "eta"]);
  assert.equal(params.toString(), "privato=intatto");
  assert.deepEqual(readSceneUrl(new URLSearchParams("anno=2015&voce=sbagliata&eta=66"), { focus: "anno" }), { focus: "2015" });
});

void test("una scena con due scelte le conserva entrambe", () => {
  const params = new URLSearchParams();
  const keys = { focus: "anno", age: "eta" };
  writeSceneUrl(params, { focus: "2030", age: "67" }, keys, Object.values(keys));
  assert.deepEqual(readSceneUrl(params, keys), { focus: "2030", age: "67" });
});

void test("il confronto nell'URL salva anni, non posizioni, e rifiuta estremi che la serie non ha", () => {
  const params = new URLSearchParams("anno=2020&da.altro=2005&a.altro=2010");
  writeChartCompare(params, "pensioni.spesa", [2000, 2005, 2020], { from: 2, to: 0 });
  assert.equal(params.get("da.pensioni.spesa"), "2000");
  assert.equal(params.get("a.pensioni.spesa"), "2020");
  // La stessa coppia di anni si ritrova anche se la serie ha cambiato lunghezza.
  assert.deepEqual(readChartCompare(params, "pensioni.spesa", [1995, 2000, 2020]), { from: 1, to: 2 });
  assert.equal(readChartCompare(params, "pensioni.spesa", [2005, 2020]), null, "un anno che la serie non ha non apre un confronto a metà");
  params.set("da.pensioni.spesa", "2000junk");
  assert.equal(readChartCompare(params, "pensioni.spesa", [2000, 2020]), null);
  writeChartCompare(params, "pensioni.spesa", [2000, 2020], null);
  assert.equal(params.has("da.pensioni.spesa"), false);
  assert.equal(params.get("da.altro"), "2005", "il confronto di un altro grafico resta");
  assert.equal(params.get("anno"), "2020");
});

// Il link dell'altra lingua si costruisce dall'URL: una scheda che nessuno ha toccato non deve
// scriverci niente. Prima ?scene=spend arrivava sull'altra pagina e la faceva scorrere oltre il
// titolo (scrollY 288 a 390px, su una pagina mai toccata).
const FUNDING = { sceneParam: "scene", sceneId: "funding", keys: { year: "anno", slice: "voce" }, owned: ["anno", "voce", "eta"] } as const;

void test("una scheda senza scelte del lettore non scrive niente nell'URL, nemmeno ?scene=", () => {
  const params = new URLSearchParams("euro=oggi");
  assert.equal(writeCardUrl(params, { ...FUNDING, selection: {}, force: false }), false);
  assert.equal(params.toString(), "euro=oggi", "l'URL resta com'era");
  assert.equal(writeCardUrl(params, { ...FUNDING, selection: { year: null, slice: "" }, force: false }), false, "vuoto e null non sono scelte");
  assert.equal(params.has("scene"), false);
});

void test("nell'URL vanno solo le scelte fatte, mai i valori di partenza", () => {
  const params = new URLSearchParams("scene=spend&anno=1990");
  // Il lettore ha scelto l'anno; la voce resta quella di partenza e quindi non c'è nella scelta.
  assert.equal(writeCardUrl(params, { ...FUNDING, selection: { year: "2015" }, force: false }), true);
  assert.equal(params.toString(), "scene=funding&anno=2015", "l'anno della scheda di prima sparisce, la voce di partenza non compare");
});

void test("Condividi nomina la scheda anche se il lettore non ha cambiato niente", () => {
  const params = new URLSearchParams();
  assert.equal(writeCardUrl(params, { ...FUNDING, selection: {}, force: true }), true);
  assert.equal(params.toString(), "scene=funding");
});

// Chi arriva (dal link dell'altra lingua, da un link condiviso) resta sul titolo, a meno che il
// link nomini una scheda scelta dal lettore che non sia la prima: la prima sta già sotto il titolo.
const PENSIONS: Readonly<PageCards> = {
  sceneParam: "scene",
  cards: { spend: "pensions-playground", funding: "pensions-funding", pensioners: "pensions-pensioners", retirement: "pensions-retirement" },
  firstCard: "pensions-playground",
  sceneAnchors: ["pensions-playground", "pensions-playground-stage", "pensioni-esplora"]
};

void test("all'arrivo la pagina resta sul titolo, tranne quando il link nomina una scheda scelta", () => {
  const scrollFor = (search: string, anchor = ""): string | null => cardToScrollTo(new URLSearchParams(search), anchor, PENSIONS);
  assert.equal(scrollFor(""), null, "nessun parametro: la pagina resta in cima");
  assert.equal(scrollFor("scene=spend"), null, "la prima scheda sta già sotto il titolo");
  assert.equal(scrollFor("scene=spend&anno=2010&euro=oggi"), null, "anche con le sue scelte");
  assert.equal(scrollFor("scene=spend", "pensions-playground"), null, "l'ancora del pannello di prima non basta");
  assert.equal(scrollFor("scene=nessuna"), null, "una scena che non c'è non sposta niente");
  assert.equal(scrollFor("scene=funding&anno=2015"), "pensions-funding");
  assert.equal(scrollFor("scene=retirement&eta=65"), "pensions-retirement");
  assert.equal(scrollFor("scene=funding", "pensioni-esplora"), "pensions-funding", "i link vecchi al mazzo portano alla scheda della scena");
  assert.equal(scrollFor("", "pensions-pensioners"), "pensions-pensioners", "un'ancora esplicita vince");
});

// Un link si scrive anche a mano, o resta da una versione vecchia della pagina: ?eta=68 arrivava a
// retirementAge(), che si ferma su un'età fuori dal menu, e la scheda restava vuota. Dall'URL
// passano solo i valori che la scena conosce: gli anni della sua serie, le voci, le età del menu.
const RETIREMENT_KEYS = { focus: "anno", age: "eta" } as const;
const RETIREMENT_VALUES = { age: ["65", "66", "67"], focus: ["2024", "2025", "2030"] } as const satisfies SceneUrlValues;
const FUNDING_KEYS = { year: "anno", slice: "voce" } as const;
const FUNDING_VALUES = { year: ["2015", "2022"], slice: ["contributions", "generalGovernment", "other"] } as const satisfies SceneUrlValues;

void test("dall'URL non passano un'età fuori dal menu, un anno che la serie non ha, una voce che non esiste", () => {
  const retirement = (search: string): SceneSelection => acceptSceneUrl(readSceneUrl(new URLSearchParams(search), RETIREMENT_KEYS), RETIREMENT_VALUES);
  const funding = (search: string): SceneSelection => acceptSceneUrl(readSceneUrl(new URLSearchParams(search), FUNDING_KEYS), FUNDING_VALUES);
  assert.deepEqual(retirement("scene=retirement&eta=68"), {}, "eta=68");
  assert.deepEqual(retirement("eta=66&anno=1900"), { age: "66" }, "anno=1900");
  assert.deepEqual(funding("anno=2015&voce=sconosciuta"), { year: "2015" }, "voce=sconosciuta");
  assert.deepEqual(funding("anno=20x5&voce=other"), { slice: "other" }, "anno=20x5");
});

void test("un link giusto riapre la stessa lettura", () => {
  const read = readSceneUrl(new URLSearchParams("scene=funding&anno=2015&voce=other&euro=oggi"), FUNDING_KEYS);
  assert.deepEqual(acceptSceneUrl(read, FUNDING_VALUES), { year: "2015", slice: "other" });
  assert.deepEqual(acceptSceneUrl(readSceneUrl(new URLSearchParams("eta=65&anno=2030"), RETIREMENT_KEYS), RETIREMENT_VALUES), { focus: "2030", age: "65" });
});

void test("un campo senza l'elenco dei suoi valori non passa, e null non è una scelta", () => {
  assert.deepEqual(acceptSceneUrl({ focus: "2015", slice: "other" }, { focus: ["2015"] }), { focus: "2015" });
  assert.deepEqual(acceptSceneUrl({ focus: null }, { focus: ["null"] }), {});
});

// La rivalutazione nell'URL la scrive un punto solo, qualunque comando la cambi: il comando in cima
// alla home aveva un corpo suo, e dopo «Come pubblicato» ?euro=oggi restava nell'URL e nel link
// dell'altra lingua.
void test("la rivalutazione va nell'URL quando il lettore la accende, e ne esce quando la spegne", () => {
  const params = new URLSearchParams("scene=funding&anno=2015");
  writeValueModeUrl(params, "real");
  assert.equal(params.toString(), "scene=funding&anno=2015&euro=oggi");
  writeValueModeUrl(params, "nominal");
  assert.equal(params.toString(), "scene=funding&anno=2015", "come pubblicato è il valore di partenza: non si scrive");
});

void test("il comando «Come pubblicato / Rivalutato» passa dallo stesso punto dell'interruttore delle schede", async () => {
  const source = await readFile(new URL("../src/site/app.ts", import.meta.url), "utf8");
  const handler = /elements\.valueModeSwitch\?\.addEventListener\("click",[\s\S]*?\n {2}\}\);/.exec(source)?.[0];
  assert.ok(handler, "il gestore del comando in cima alle pagine non si trova più in src/site/app.ts");
  assert.match(handler, /applyValueMode\(context, /);
  assert.doesNotMatch(handler, /valueMode =|replaceState|repaintPage/, "con un corpo suo lo stato cambia e l'URL resta indietro");
  const apply = /function applyValueMode\([\s\S]*?\n\}/.exec(source)?.[0];
  assert.ok(apply, "applyValueMode non si trova più in src/site/app.ts");
  assert.match(apply, /writeValueModeUrl\(url\.searchParams, mode\)/);
});

void test("l'anno scelto su un grafico va nell'URL con la chiave del grafico, e solo se non è l'ultimo", () => {
  const years = [2020, 2021, 2022, 2023, 2024];
  const params = new URLSearchParams("da.debito=2020&a.debito=2022");
  writeChartYear(params, "debito", years, 2022);
  assert.equal(params.get("anno.debito"), "2022");
  assert.equal(params.get("da.debito"), "2020", "il confronto resta");
  assert.equal(readChartYear(params, "debito", years), 2022);
  writeChartYear(params, "debito", years, 2024);
  assert.equal(params.has("anno.debito"), false, "l'ultimo anno è quello con cui la pagina si apre: non si scrive");
  writeChartYear(params, "debito", years, null);
  assert.equal(params.has("anno.debito"), false);
  writeChartYear(params, "debito", years, 1999);
  assert.equal(params.has("anno.debito"), false, "un anno che la serie non ha non si scrive");
  assert.equal(readChartYear(new URLSearchParams("anno.debito=1999"), "debito", years), null, "né si legge");
  assert.equal(readChartYear(new URLSearchParams("anno.debito=22"), "debito", years), null);
  assert.equal(readChartYear(new URLSearchParams("anno=2022"), "debito", years), null, "?anno= senza chiave è della pagina, non del grafico");
});
