import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { EN } from "../src/site/i18n/en.ts";
import { isIncomeSnapshot } from "../src/site/types.ts";
import type { IncomeSnapshot, Translate } from "../src/site/types.ts";
import type { InitializeIncomeOptions, initializeIncome as InitializeIncomeFn } from "../src/site/redditi.ts";

// Lo stesso t`…` di app.js: in inglese cerca la chiave in en.js, in italiano è l'identità.
function makeT(lang: string): Translate {
  return (strings, ...values) => {
    const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
    const template = lang === "en" ? (EN[key] ?? key) : key;
    return template.replace(/\{(\d+)\}/g, (_: string, index: string) => {
      const value: unknown = values[Number(index)] ?? "";
      return String(value);
    });
  };
}

// Il gestore d'evento registrato da addEventListener: il finto DOM non passa un vero
// Event, solo quello che redditi.ts legge davvero (preventDefault sul submit).
type FakeListener = (event?: FakeEvent) => void;

interface FakeEvent {
  preventDefault(): void;
}

// Il nodo del finto DOM: solo le proprietà e i metodi che redditi.ts usa davvero.
interface FakeElement {
  innerHTML: string;
  textContent: string;
  disabled: boolean;
  hidden: boolean;
  value: string;
  valueAsNumber: number;
  readonly attrs: Record<string, string>;
  readonly events: Record<string, FakeListener>;
  readonly classes: Set<string>;
  readonly classList: { add(name: string): void };
  setAttribute(name: string, value: string): void;
  addEventListener(name: string, callback: FakeListener): void;
  replaceChildren(): void;
  insertAdjacentHTML(position: string, html: string): void;
}

interface FakeDocument {
  documentElement: { lang: string };
  getElementById(id: string): FakeElement;
  querySelector(selector: string): FakeElement | null;
}

// Quello che fetch("/data/income.json") restituisce nel finto ambiente: solo ok, status e
// json, che sono gli unici membri di Response che redditi.ts legge.
interface FakeResponse {
  readonly ok: boolean;
  readonly status?: number;
  readonly json?: () => Promise<unknown>;
}

type FakeFetch = (path: unknown) => Promise<FakeResponse>;

// Installare document/fetch con un'assegnazione diretta non tipizza: Document e fetch sono
// le interfacce vere del DOM, che il finto ambiente non soddisfa e non deve soddisfare (i
// test dentro pageHarness leggono solo id e selettori). Object.defineProperty aggira il
// controllo di forma per il valore installato (nella libreria standard il suo campo `value`
// non ha tipo, non è il nostro codice a rinunciarci) e lascia inalterato il tipo con cui
// redditi.ts vede document/fetch nel resto del progetto.
function installDocument(doc: FakeDocument): void {
  Object.defineProperty(globalThis, "document", { value: doc, configurable: true, writable: true, enumerable: true });
}

function installFetch(impl: FakeFetch): void {
  Object.defineProperty(globalThis, "fetch", { value: impl, configurable: true, writable: true, enumerable: true });
}

function restoreProperty(name: "document" | "fetch", descriptor: PropertyDescriptor | undefined): void {
  if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  else Reflect.deleteProperty(globalThis, name);
}

// Simula il dispatch di un evento registrato con addEventListener: se il codice sotto test
// non ha registrato quel listener, il test deve fallire rumorosamente, come farebbe
// chiamare undefined() nel browser vero.
function fire(node: FakeElement, name: string, event?: FakeEvent): void {
  const listener = node.events[name];
  if (listener === undefined) throw new Error(`nessun listener registrato per "${name}"`);
  listener(event);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// Il modulo caricato con import() dinamico e un percorso non statico arriva senza tipo:
// questa guardia lo restringe a quel che ci serve davvero, initializeIncome.
interface IncomeModule {
  readonly initializeIncome: typeof InitializeIncomeFn;
}

function isIncomeModule(value: unknown): value is IncomeModule {
  return isRecord(value) && typeof value["initializeIncome"] === "function";
}

type PageHarnessRun = (get: (id: string) => FakeElement, snapshot: IncomeSnapshot, reinitialize: () => Promise<void>) => void | Promise<void>;

// Mette in moto il vero codice della pagina con un adattatore minimo del DOM: per
// controllare lo stato iniziale e il giro degli eventi non servono né un browser né la rete.
async function pageHarness(lang: string, run: PageHarnessRun): Promise<void> {
  const raw = await readFile(new URL("../public/data/income.json", import.meta.url), "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (!isIncomeSnapshot(parsed)) throw new Error("public/data/income.json non ha la forma di IncomeSnapshot");
  const snapshot = parsed;

  const elements = new Map<string, FakeElement>();
  const get = (id: string): FakeElement => {
    const existing = elements.get(id);
    if (existing) return existing;
    const node: FakeElement = {
      innerHTML: "",
      textContent: "",
      disabled: true,
      hidden: true,
      value: id === "income-age" ? "all" : "",
      valueAsNumber: NaN,
      attrs: {},
      events: {},
      classes: new Set<string>(),
      get classList() {
        return { add: (name: string) => this.classes.add(name) };
      },
      setAttribute(name, value) {
        this.attrs[name] = value;
      },
      addEventListener(name, callback) {
        this.events[name] = callback;
      },
      replaceChildren() {
        this.innerHTML = "";
      },
      insertAdjacentHTML(_position, html) {
        this.innerHTML += html;
      }
    };
    elements.set(id, node);
    return node;
  };
  // I selettori usati da redditi.js: la frase d'apertura, il massimo della scala di
  // colore nella legenda e la pagina, che prende una classe se i dati non arrivano.
  const SELECTORS: Readonly<Record<string, string>> = { "[data-income-lead]": "income-lead", ".income-page": "income-page" };
  const documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  const fetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  installDocument({
    documentElement: { lang },
    getElementById: get,
    querySelector(selector) {
      const id = SELECTORS[selector];
      return id === undefined ? null : get(id);
    }
  });
  installFetch(path => {
    assert.equal(path, "/data/income.json");
    return Promise.resolve({ ok: true, json: () => Promise.resolve(snapshot) });
  });
  const options: InitializeIncomeOptions = { t: makeT(lang), locale: lang === "en" ? "en-GB" : "it-IT" };
  try {
    const loaded: unknown = await import(`../src/site/redditi.ts?test=${lang}`);
    if (!isIncomeModule(loaded)) throw new Error("src/site/redditi.ts non esporta più initializeIncome");
    await loaded.initializeIncome(options);
    await run(get, snapshot, () => loaded.initializeIncome(options));
  } finally {
    restoreProperty("fetch", fetchDescriptor);
    restoreProperty("document", documentDescriptor);
  }
}

void test("the first view shows every age and all incomes without personal input", async () => {
  await pageHarness("it", (get, snapshot) => {
    const table = get("income-distribution");
    assert.equal(table.attrs["aria-busy"], "false");
    assert.equal((table.innerHTML.match(/scope="row"/g) ?? []).length, 10); // 9 fasce più il totale
    assert.equal((table.innerHTML.match(/scope="col"/g) ?? []).length, 7); // etichette, Italia e 5 età
    // Nella tabella compatta del telefono ogni cella si porta dietro la propria età.
    assert.equal((table.innerHTML.match(/data-label="Tutte le età"/g) ?? []).length, 9);
    for (const label of ["0–14 anni", "15–24 anni", "25–44 anni", "45–64 anni", "65 anni e oltre"]) {
      assert.equal((table.innerHTML.match(new RegExp(`data-label="${label}"`, "g")) ?? []).length, 9, label);
    }
    for (const group of snapshot.groups) assert.ok(table.innerHTML.includes(new Intl.NumberFormat("it-IT").format(group.total)));
    // La frase d'apertura riporta i numeri dello snapshot, non una promessa.
    assert.match(
      get("income-lead").innerHTML,
      /^<b>Nel 2024 hanno dichiarato un reddito 42,8\u00a0milioni di persone\.<\/b> Sotto i 20\.000 euro l’anno: \d+% di loro\. Sopra i 50\.000: \d+%\./
    );
    assert.equal(get("income-amount").value, "");
    assert.equal(get("income-result").innerHTML, "");
    assert.equal(get("income-detail").disabled, false);
    // Il colore confronta le fasce dentro la stessa colonna: ogni colonna ha una e una sola
    // cella al massimo della rampa, quindi la colonna 0–14 (45 mila persone) non domina piu’
    // la tabella con le due celle piu’ scure.
    assert.equal((table.innerHTML.match(/--heat:100%/g) ?? []).length, snapshot.groups.length + 1);
    fire(get("income-detail"), "click");
    assert.equal((table.innerHTML.match(/scope="row"/g) ?? []).length, 35);
    assert.equal((table.innerHTML.match(/data-label="Tutte le età"/g) ?? []).length, 34);
    assert.equal(get("income-detail").attrs["aria-pressed"], "true");
    assert.equal((table.innerHTML.match(/--heat:100%/g) ?? []).length, snapshot.groups.length + 1);
    fire(get("income-detail"), "click");
    assert.equal((table.innerHTML.match(/scope="row"/g) ?? []).length, 10);
  });
});

// Sotto i 768px la tabella mostra una colonna d'età alla volta: il CSS legge la colonna scelta
// su data-income-mobile-cohort e l'età di ogni cella su data-income-cohort. Il menu della
// tabella non tocca quello del confronto personale, e viceversa.
void test("on the phone the table shows one age column, picked by its own menu", async () => {
  await pageHarness("it", get => {
    const table = get("income-distribution");
    const picker = get("income-distribution-age");
    assert.equal(picker.disabled, false, "il menu si accende quando i dati ci sono");
    assert.equal(table.attrs["data-income-mobile-cohort"], "all");
    for (const key of ["all", "0 - 14", "15 - 24", "25 - 44", "45 - 64", "oltre 64"]) {
      // intestazione, nove celle e il totale: undici celle per età
      assert.equal((table.innerHTML.match(new RegExp(`data-income-cohort="${key}"`, "g")) ?? []).length, 11, key);
    }
    const drawn = table.innerHTML;
    picker.value = "25 - 44";
    fire(picker, "change");
    assert.equal(table.attrs["data-income-mobile-cohort"], "25 - 44");
    // Cambiare colonna non ridisegna la tabella: un ridisegno chiudeva la fascia aperta.
    assert.equal(table.innerHTML, drawn, "la tabella resta quella di prima, con le fasce aperte");
    assert.equal(get("income-age").value, "all", "la colonna della tabella non cambia il confronto personale");
    // Con le 34 classi la colonna scelta resta la stessa.
    fire(get("income-detail"), "click");
    assert.equal(table.attrs["data-income-mobile-cohort"], "25 - 44");
    assert.equal((table.innerHTML.match(/data-income-cohort="25 - 44"/g) ?? []).length, 36);
    // Un valore che non è una fascia pubblicata riporta alla colonna nazionale.
    picker.value = "sconosciuta";
    fire(picker, "change");
    assert.equal(table.attrs["data-income-mobile-cohort"], "all");
  });
});

// Il titolo della pagina è la domanda del menu, parola per parola, in tutte e due le lingue, e la
// frase d'apertura dà i numeri senza la promessa che seguiva («Qui vedi come…»). Il menu della
// colonna è un campo del sito, con l'etichetta dentro la scatola.
void test("the page title is the menu question, and the phone picker is a site field", async () => {
  const question = "Quanto dichiarano gli italiani, e tu dove ti collochi?";
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  assert.match(nav, new RegExp(`href: "/redditi",[\\s\\S]{0,160}question: t\`${question.replace(/[?]/g, "\\?")}\``), "la domanda è quella di NAV_LINKS");
  for (const [page, title] of [
    ["../public/redditi.html", question],
    ["../public/en/redditi.html", EN[question]]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1], title, `${page}: il titolo è la domanda del menu`);
    assert.doesNotMatch(html, /Qui vedi come|Here you can see how/, `${page}: niente promessa nella frase d'apertura`);
    assert.match(
      html,
      /<label for="income-distribution-age" class="field-box income-cohort-picker"><span>[^<]+<\/span><select id="income-distribution-age" disabled>/,
      `${page}: il menu della colonna`
    );
    assert.ok(html.indexOf('id="income-distribution-age"') < html.indexOf('id="income-distribution"'), `${page}: il menu sta sopra la tabella`);
  }
});

void test("comparison responds to age changes, zero, negative, large and invalid income", async () => {
  await pageHarness("en", get => {
    const input = get("income-amount");
    input.value = "30000";
    input.valueAsNumber = 30000;
    let prevented = false;
    fire(get("income-form"), "submit", {
      preventDefault() {
        prevented = true;
      }
    });
    assert.ok(prevented);
    assert.match(get("income-result").innerHTML, /All ages/);
    // La classe MEF resta con il suo nome ufficiale, in italiano, anche in inglese.
    assert.match(get("income-result").innerHTML, /«da 29\.000 a 35\.000»/);
    get("income-age").value = "25 - 44";
    fire(get("income-age"), "change");
    assert.match(get("income-result").innerHTML, /Ages 25–44/);
    assert.match(get("income-result").innerHTML, /Compared with all of Italy/);
    assert.match(get("income-lead").innerHTML, /^<b>In 2024, 42\.8\u00a0million people declared an income\./);
    for (const value of [0, -5000, 1e9]) {
      input.value = String(value);
      input.valueAsNumber = value;
      fire(input, "change");
      assert.equal(get("income-input-error").hidden, true);
      assert.doesNotMatch(get("income-result").innerHTML, /NaN|undefined|Infinity/);
      // Il segmento resta dentro il binario anche per i redditi altissimi.
      assert.match(get("income-result").innerHTML, /left:clamp\(0%, [\d.]+%, calc\(100% - 8px\)\)/);
    }
    input.value = "";
    input.valueAsNumber = NaN;
    fire(input, "change");
    assert.equal(get("income-input-error").hidden, false);
    assert.equal(get("income-result").innerHTML, "");
    assert.equal(input.attrs["aria-invalid"], "true");
  });
});

void test("digitare non riscrive la scheda a ogni tasto: l'aggiornamento aspetta la fine della battuta", async () => {
  await pageHarness("it", async get => {
    const input = get("income-amount");
    input.value = "30000";
    input.valueAsNumber = 30000;
    fire(get("income-form"), "submit", {
      preventDefault() {
        // Il submit non deve ricaricare la pagina: il test lo lascia solo intercettato.
      }
    });
    const first = get("income-result").innerHTML;
    assert.match(first, /30\.000\u00a0€/);
    input.value = "3";
    input.valueAsNumber = 3;
    fire(input, "input");
    // La regione aria-live non annuncia 3 €, 30 €, 300 € mentre si scrive.
    assert.equal(get("income-result").innerHTML, first);
    await new Promise(resolve => setTimeout(resolve, 700));
    assert.match(get("income-result").innerHTML, /^(?!.*30\.000\u00a0€).*3\u00a0€/s);
  });
});

void test("a failed data request is propagated to the shared page error handler", async () => {
  await pageHarness("it", async (get, _snapshot, reinitialize) => {
    installFetch(() => Promise.resolve({ ok: false, status: 503 }));
    await assert.rejects(reinitialize(), /HTTP 503/);
    // Prima di rilanciare, la pagina smette di dire che sta caricando e lo spiega in linea.
    assert.equal(get("income-distribution").attrs["aria-busy"], "false");
    assert.match(get("income-distribution").innerHTML, /Non siamo riusciti a caricare i dati MEF/);
    assert.ok(get("income-page").classes.has("income-unavailable"));
    assert.match(get("income-lead").innerHTML, /income-lead-fallback/);
  });
});
