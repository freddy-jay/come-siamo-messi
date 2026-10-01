import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cssRules, declarations, selectorList } from "../scripts/css-rules.ts";
import type { EuroSwitchOptions } from "../src/site/app/charts.ts";
import type { SceneAmounts } from "../src/site/types.ts";

// I pezzi condivisi delle schede che si possono provare senza un browser: Condividi premuto due
// volte, l'interruttore «In euro di oggi» che sparisce e torna, la scelta fra finestra e riquadro
// per l'elenco di tutti gli anni, la scheda in una colonna sola. Al caricamento i moduli del sito
// leggono la lingua della pagina (i18n.ts) e i colori del foglio di stile (theme.ts): qui ricevono
// un documento finto con quel poco che leggono, installato prima di importarli.

// Il pulsante dell'interruttore, dentro l'ospite: basta che mustBe lo riconosca come
// HTMLButtonElement e che tenga aria-checked.
class FakeButton {
  readonly #attributes = new Map<string, string>();
  setAttribute(name: string, value: string): void {
    this.#attributes.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.#attributes.get(name) ?? null;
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
  #markup = "";
  #switch: FakeButton | null = null;
  get innerHTML(): string {
    return this.#markup;
  }
  set innerHTML(markup: string) {
    this.#markup = markup;
    this.#switch = markup.includes('class="euro-switch"') ? new FakeButton() : null;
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

install("document", { documentElement: { lang: "it" }, createElement: (): FakeElement => new FakeElement() });
install("getComputedStyle", () => ({ getPropertyValue: (): string => "1px" }));
install("window", globalThis);
install("HTMLButtonElement", FakeButton);

const { sharePage } = await import("../src/site/app/nav.ts");
const { mountEuroSwitch } = await import("../src/site/app/charts.ts");
const { yearPickerSurface } = await import("../src/site/app/chart-controls.ts");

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

void test("l'interruttore «In euro di oggi» torna dopo una scena senza importi", () => {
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
  assert.equal(host.querySelector(".euro-switch")?.getAttribute("aria-checked"), "true");
  mountEuroSwitch(host, euroOptions("share", changes));
  assert.equal(host.querySelector(".euro-switch"), null, "in quota al posto dell'interruttore c'è la riga che dice perché");
  mountEuroSwitch(host, euroOptions("euro", changes));
  assert.equal(host.querySelector(".euro-switch")?.getAttribute("aria-checked"), "true");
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
