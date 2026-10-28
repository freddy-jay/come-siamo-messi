import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cssRules, declarations, selectorList } from "../scripts/css-rules.ts";
import type { CategoryBarItem, EuroSwitchOptions } from "../src/site/app/charts.ts";
import type { SceneAmounts } from "../src/site/types.ts";

// I pezzi condivisi delle schede che si possono provare senza un browser: Condividi premuto due
// volte, il commutatore «Come pubblicato / Rivalutato a oggi» che sparisce e torna, la scelta fra finestra e riquadro
// per l'elenco di tutti gli anni, una cifra per posto nelle barre per categoria, la scheda in una
// colonna sola. Al caricamento i moduli del sito leggono la lingua della pagina (i18n.ts) e i
// colori del foglio di stile (theme.ts): qui ricevono un documento finto con quel poco che
// leggono, installato prima di importarli.

// Il commutatore dentro l'ospite: basta che mustBe lo riconosca come HTMLElement e che tenga
// lo stato scritto in data-euro-state. Le due voci non servono a questi test.
class FakeButton {
  readonly #attributes = new Map<string, string>();
  setAttribute(name: string, value: string): void {
    this.#attributes.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.#attributes.get(name) ?? null;
  }
  querySelectorAll(): readonly FakeButton[] {
    return [];
  }
}

// Il nodo finto: solo quello che mountEuroSwitch e sharePage toccano davvero. Come nel DOM vero,
// innerHTML fa nascere il pulsante quando il markup lo contiene, textContent e replaceChildren lo
// portano via.
class FakeElement {
  readonly dataset: Record<string, string | undefined> = {};
  readonly classes = new Set<string>();
  readonly classList = {
    add: (...names: string[]): void => {
      names.forEach(name => this.classes.add(name));
    },
    remove: (...names: string[]): void => {
      names.forEach(name => this.classes.delete(name));
    }
  };
  hidden = false;
  onclick: unknown = null;
  id = "";
  className = "";
  readonly attributes: Record<string, string> = {};
  #markup = "";
  #switch: FakeButton | null = null;
  get innerHTML(): string {
    return this.#markup;
  }
  set innerHTML(markup: string) {
    this.#markup = markup;
    this.#switch = /class="[^"]*\beuro-switch\b/.test(markup) ? new FakeButton() : null;
  }
  get textContent(): string {
    return this.#markup;
  }
  set textContent(text: string) {
    this.#markup = text;
    this.#switch = null;
  }
  replaceChildren(): void {
    this.#markup = "";
    this.#switch = null;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  querySelector(selector: string): FakeButton | null {
    return selector === ".euro-switch" ? this.#switch : null;
  }
}

// Un orologio con gli id numerici dei timer del browser: setTimeout di Node restituisce un oggetto,
// e sharePage conserva l'id nel data-* del pulsante per fermare il ritorno quando si ripreme.
class FakeClock {
  #now = 0;
  #next = 1;
  readonly #timers = new Map<number, { readonly at: number; readonly run: () => void }>();
  readonly setTimeout = (run: () => void, delay: number): number => {
    const id = this.#next;
    this.#next += 1;
    this.#timers.set(id, { at: this.#now + delay, run });
    return id;
  };
  readonly clearTimeout = (id: number): void => {
    this.#timers.delete(id);
  };
  tick(milliseconds: number): void {
    this.#now += milliseconds;
    for (const [id, timer] of [...this.#timers]) {
      if (timer.at > this.#now) continue;
      this.#timers.delete(id);
      timer.run();
    }
  }
}

// Installare i globali con un'assegnazione non tipizza: document e window sono le interfacce vere
// del DOM, che il finto ambiente non soddisfa e non deve soddisfare. Object.defineProperty lascia
// inalterato il tipo con cui i moduli vedono document e window (lo stesso modo di
// income-page.test.ts).
function install(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true, enumerable: true });
}

// Il body tiene solo quello che sharePage ci appende: la regione di stato che annuncia la copia.
class FakeBody {
  readonly children: FakeElement[] = [];
  append(node: FakeElement): void {
    this.children.push(node);
  }
}

const body: Readonly<FakeBody> = new FakeBody();
install("document", {
  documentElement: { lang: "it" },
  createElement: (): FakeElement => new FakeElement(),
  getElementById: (id: string): FakeElement | null => body.children.find(node => node.id === id) ?? null,
  body
});
install("getComputedStyle", () => ({ getPropertyValue: (): string => "1px" }));
install("window", globalThis);
install("HTMLButtonElement", FakeButton);
install("HTMLElement", FakeButton);

const { sharePage } = await import("../src/site/app/nav.ts");
const { categoryBarStage, mountEuroSwitch } = await import("../src/site/app/charts.ts");
const { yearPickerSurface } = await import("../src/site/app/chart-controls.ts");
const { decimalFormatter, formatCompactMoney } = await import("../src/site/app/format.ts");

const settle = (): Promise<void> =>
  new Promise(resolve => {
    setImmediate(resolve);
  });

void test("Condividi premuto due volte torna a dire «Condividi», due secondi dopo l'ultimo tocco", async () => {
  const clock = new FakeClock();
  const copied: string[] = [];
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  install("window", { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout });
  Object.defineProperty(navigator, "clipboard", {
    value: {
      writeText: (text: string): Promise<void> => {
        copied.push(text);
        return Promise.resolve();
      }
    },
    configurable: true
  });
  try {
    const button = document.createElement("button");
    button.textContent = "Condividi";
    const url = "https://example.test/pensioni?scene=funding&anno=2015";
    sharePage(url, button);
    await settle();
    assert.equal(button.textContent, "Link copiato");
    clock.tick(1500);
    sharePage(url, button);
    await settle();
    assert.equal(button.textContent, "Link copiato");
    clock.tick(1000);
    assert.equal(button.textContent, "Link copiato", "il secondo tocco rinvia il ritorno invece di aggiungerne un altro");
    clock.tick(1000);
    assert.equal(button.textContent, "Condividi", "prima il secondo tocco si ricordava «Link copiato» come etichetta, e restava così");
    assert.deepEqual(copied, [url, url]);
    // L'esito arriva anche a chi non vede il pulsante: una sola regione role="status", che lo annuncia.
    assert.equal(body.children.length, 1, "la regione di stato nasce una volta sola");
    const status = body.children.find(node => node.id === "share-status");
    assert.equal(status?.attributes["role"], "status");
    assert.equal(status.textContent, "Link copiato");
  } finally {
    if (windowDescriptor) Object.defineProperty(globalThis, "window", windowDescriptor);
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

void test("Condividi dice quando la copia non riesce, sul pulsante e nella regione di stato", async () => {
  const clock = new FakeClock();
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  install("window", { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout });
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: (): Promise<void> => Promise.reject(new Error("appunti negati")) },
    configurable: true
  });
  try {
    const button = document.createElement("button");
    button.textContent = "Condividi";
    sharePage("https://example.test/pensioni", button);
    await settle();
    assert.equal(button.textContent, "Copia non riuscita");
    clock.tick(100);
    assert.match(body.children.find(node => node.id === "share-status")?.textContent ?? "", /Non è stato possibile copiare il link/);
    clock.tick(2000);
    assert.equal(button.textContent, "Condividi");
  } finally {
    if (windowDescriptor) Object.defineProperty(globalThis, "window", windowDescriptor);
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

const euroOptions = (kind: SceneAmounts | null, changes: boolean[]): EuroSwitchOptions => ({
  kind,
  checked: true,
  onChange: checked => {
    changes.push(checked);
  }
});

void test("il commutatore «Come pubblicato / Rivalutato a oggi» torna dopo una scena senza importi", () => {
  const changes: boolean[] = [];
  const host = document.createElement("div");
  mountEuroSwitch(host, euroOptions("euro", changes));
  assert.equal(host.dataset["euroHost"], "euro");
  mountEuroSwitch(host, euroOptions(null, changes));
  assert.equal(host.hidden, true);
  assert.equal(host.dataset["euroHost"], undefined, "svuotato l'ospite, il segno dell'interruttore se ne va con lui");
  // Prima il segno restava "euro": il giro dopo non riscriveva il markup e cercava un
  // .euro-switch che non c'era più (MissingElementError).
  mountEuroSwitch(host, euroOptions("euro", changes));
  assert.equal(host.hidden, false);
  assert.equal(host.querySelector(".euro-switch")?.getAttribute("data-euro-state"), "real");
  mountEuroSwitch(host, euroOptions("share", changes));
  assert.equal(host.querySelector(".euro-switch"), null, "in quota al posto del commutatore c'è la riga che dice perché");
  mountEuroSwitch(host, euroOptions("euro", changes));
  assert.equal(host.querySelector(".euro-switch")?.getAttribute("data-euro-state"), "real");
  assert.deepEqual(changes, [], "disegnarlo non lo preme");
});

void test("senza la Popover API l'elenco degli anni si apre nella finestra anche sullo schermo largo", () => {
  assert.equal(yearPickerSurface(true, false), "popover");
  assert.equal(yearPickerSurface(true, true), "dialog");
  assert.equal(yearPickerSurface(false, false), "dialog", "Safari prima della 17, Firefox prima della 125, Chrome prima della 114");
  assert.equal(yearPickerSurface(false, true), "dialog");
});

void test("lo stato del riquadro degli anni si chiede solo dove la Popover API c'è", async () => {
  // Dove manca, matches(":popover-open") non risponde false: fa un errore di selettore, e
  // «Tutti gli anni» non apriva niente.
  const source = await readFile(new URL("../src/site/app/chart-controls.ts", import.meta.url), "utf8");
  const queries = source.split("\n").filter(line => line.includes(`matches(":popover-open")`));
  assert.equal(queries.length, 1, "una domanda sola, dentro la guardia");
  assert.match(queries[0] ?? "", /popoverSupported && /);
  assert.match(source, /const popoverSupported = "showPopover" in HTMLElement\.prototype;/);
});

void test("senza la Popover API il riquadro degli anni non resta visibile sopra la pagina", async () => {
  const css = (await readFile(new URL("../public/styles.css", import.meta.url), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
  const block = /@supports not selector\(:popover-open\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1];
  assert.ok(block, "manca @supports not selector(:popover-open) in public/styles.css");
  assert.match(block, /\.year-picker\[popover\]\s*\{\s*display:\s*none;?\s*\}/);
});

// Nella scheda delle entrate di /pensioni la stessa cifra compariva fino a quattro volte:
// sull'etichetta della barra, nel pulsante, nel riquadro e nella riga di lettura. Ora ognuna ha un
// posto solo: la quota sulla barra (disegnata da ECharts, quindi non nel markup), l'importo nel
// pulsante della voce, la spiegazione nel riquadro.
const BAR_ITEMS: readonly CategoryBarItem[] = [
  { key: "contributions", short: "Contributi", label: "Contributi obbligatori versati da lavoratori e datori di lavoro.", value: 308.1e9 },
  { key: "generalGovernment", short: "Fiscalità generale", label: "Fondi trasferiti dalle amministrazioni pubbliche.", value: 318.1e9 },
  { key: "other", short: "Altro", label: "Rendimenti da investimenti e altre entrate minori.", value: 11.3e9 }
];

const count = (text: string, part: string): number => text.split(part).length - 1;

void test("nelle barre per categoria ogni cifra ha un posto solo", () => {
  const selected = BAR_ITEMS[1] ?? BAR_ITEMS[0];
  assert.ok(selected);
  const markup = categoryBarStage(BAR_ITEMS, selected, "Entrate della protezione sociale nel 2023");
  // Quello che si vede: il markup senza la frase per lo screen reader.
  const visible = markup.replace(/ aria-label="[^"]*"/g, "");
  for (const item of BAR_ITEMS)
    assert.equal(count(visible, formatCompactMoney(item.value)), 1, `l'importo di ${item.short ?? item.key} sta solo nel suo pulsante`);
  assert.doesNotMatch(visible, /%/, "la quota sta sulla barra, non nei pulsanti né nel riquadro");
  assert.equal(count(visible, "Quote sul totale: calcolo del portale."), 1, "una riga sola dice che le quote sono un calcolo del portale");
  assert.match(
    visible,
    /<div class="bar-list-detail"><p>Fondi trasferiti dalle amministrazioni pubbliche\.<\/p><\/div>/,
    "il riquadro spiega la voce, senza cifre"
  );
  // Chi usa uno screen reader le quote le sente dall'immagine, come chi guarda le legge sulle barre.
  const label = /aria-label="([^"]*)"/.exec(markup)?.[1] ?? "";
  for (const item of BAR_ITEMS) assert.ok(label.includes(`${item.short ?? item.key} ${decimalFormatter.format((item.value / 637.5e9) * 100)}%`), label);
  assert.ok(label.includes("Ogni voce è anche un pulsante qui sotto, con il suo importo."), label);
});

// Il numero di colonne di una griglia: le parti separate da spazi fuori dalle parentesi, o il
// conteggio di un repeat().
function trackCount(value: string): number {
  const repeat = /^repeat\((\d+),/.exec(value.trim());
  if (repeat) return Number(repeat[1]);
  let depth = 0;
  let tracks = 0;
  let inTrack = false;
  for (const char of value) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (/\s/.test(char) && depth === 0) inTrack = false;
    else if (!inTrack) {
      inTrack = true;
      tracks += 1;
    }
  }
  return tracks;
}

// Da 992px la scheda andava su due colonne, il testo a sinistra e il grafico a destra: il grafico
// ha un'altezza sua, la colonna del testo era molto più alta, e fino a due terzi della scheda
// restavano vuoti (43-69% su /pensioni a 1280 e 1440 px).
void test("le schede con l'anatomia stanno in una colonna sola a ogni larghezza", async () => {
  const css = await readFile(new URL("../public/styles.css", import.meta.url), "utf8");
  const found: string[] = [];
  for (const { selector, body } of cssRules(css)) {
    if (!selectorList(selector).some(part => part.endsWith(".playground-split"))) continue;
    for (const [property, value] of declarations(body))
      if (property === "grid-template-areas" || (property === "grid-template-columns" && trackCount(value) > 1))
        found.push(`${selector} { ${property}: ${value} }`);
  }
  assert.deepEqual(found, [], `regole che rimettono la scheda su più colonne:\n${found.join("\n")}`);
});
