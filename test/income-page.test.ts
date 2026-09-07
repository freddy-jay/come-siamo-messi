import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { EN } from "../src/site/i18n/en.ts";

// Lo stesso t`…` di app.js: in inglese cerca la chiave in en.js, in italiano è l'identità.
function makeT(lang) {
  return (strings, ...values) => {
    const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
    const template = lang === "en" ? (EN[key] ?? key) : key;
    return template.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)] ?? ""));
  };
}

// Exercise the real page controller with a minimal DOM adapter. No browser or
// external requests are needed to verify its initial state and event flow.
async function pageHarness(lang, run) {
  const snapshot = JSON.parse(await readFile(new URL("../public/data/income.json", import.meta.url), "utf8"));
  const elements = new Map();
  const get = id => {
    if (!elements.has(id))
      elements.set(id, {
        innerHTML: "",
        textContent: "",
        disabled: true,
        hidden: true,
        value: id === "income-age" ? "all" : "",
        valueAsNumber: NaN,
        attrs: {},
        events: {},
        classes: new Set(),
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
        },
        get classList() {
          return { add: name => this.classes.add(name) };
        }
      });
    return elements.get(id);
  };
  // I selettori usati da redditi.js: la frase d'apertura, il massimo della scala di
  // colore nella legenda e la pagina, che prende una classe se i dati non arrivano.
  const SELECTORS = { "[data-income-lead]": "income-lead", ".income-page": "income-page" };
  const originalDocument = globalThis.document;
  const originalFetch = globalThis.fetch;
  globalThis.document = { documentElement: { lang }, getElementById: get, querySelector: selector => (SELECTORS[selector] ? get(SELECTORS[selector]) : null) };
  globalThis.fetch = async path => {
    assert.equal(path, "/data/income.json");
    return { ok: true, json: async () => snapshot };
  };
  const options = { t: makeT(lang), locale: lang === "en" ? "en-GB" : "it-IT" };
  try {
    const { initializeIncome } = await import(`../src/site/redditi.ts?test=${lang}`);
    await initializeIncome(options);
    await run(get, snapshot, () => initializeIncome(options));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
}

test("the first view shows every age and all incomes without personal input", async () => {
  await pageHarness("it", (get, snapshot) => {
    const table = get("income-distribution");
    assert.equal(table.attrs["aria-busy"], "false");
    assert.equal((table.innerHTML.match(/scope="row"/g) ?? []).length, 10); // 9 bands + total
    assert.equal((table.innerHTML.match(/scope="col"/g) ?? []).length, 7); // labels + Italy + 5 ages
    // Each value retains its age label in the compact mobile matrix.
    assert.equal((table.innerHTML.match(/data-label="Tutte le età"/g) ?? []).length, 9);
    for (const label of ["0–14 anni", "15–24 anni", "25–44 anni", "45–64 anni", "65 anni e oltre"]) {
      assert.equal((table.innerHTML.match(new RegExp(`data-label="${label}"`, "g")) ?? []).length, 9, label);
    }
    for (const group of snapshot.groups) assert.ok(table.innerHTML.includes(new Intl.NumberFormat("it-IT").format(group.total)));
    // La frase d'apertura riporta i numeri dello snapshot, non una promessa.
    assert.match(
      get("income-lead").textContent,
      /^Nel 2024 hanno dichiarato un reddito 42,8 milioni di persone\. Sotto i 20\.000 euro l’anno: \d+% di loro\. Sopra i 50\.000: \d+%\./
    );
    assert.equal(get("income-amount").value, "");
    assert.equal(get("income-result").innerHTML, "");
    assert.equal(get("income-detail").disabled, false);
    // Il colore confronta le fasce dentro la stessa colonna: ogni colonna ha una e una sola
    // cella al massimo della rampa, quindi la colonna 0–14 (45 mila persone) non domina piu’
    // la tabella con le due celle piu’ scure.
    assert.equal((table.innerHTML.match(/--heat:100%/g) ?? []).length, snapshot.groups.length + 1);
    get("income-detail").events.click();
    assert.equal((table.innerHTML.match(/scope="row"/g) ?? []).length, 35);
    assert.equal((table.innerHTML.match(/data-label="Tutte le età"/g) ?? []).length, 34);
    assert.equal(get("income-detail").attrs["aria-pressed"], "true");
    assert.equal((table.innerHTML.match(/--heat:100%/g) ?? []).length, snapshot.groups.length + 1);
    get("income-detail").events.click();
    assert.equal((table.innerHTML.match(/scope="row"/g) ?? []).length, 10);
  });
});

test("comparison responds to age changes, zero, negative, large and invalid income", async () => {
  await pageHarness("en", get => {
    const input = get("income-amount");
    input.value = "30000";
    input.valueAsNumber = 30000;
    let prevented = false;
    get("income-form").events.submit({
      preventDefault() {
        prevented = true;
      }
    });
    assert.ok(prevented);
    assert.match(get("income-result").innerHTML, /All ages/);
    // La classe MEF resta con il suo nome ufficiale, in italiano, anche in inglese.
    assert.match(get("income-result").innerHTML, /«da 29\.000 a 35\.000»/);
    get("income-age").value = "25 - 44";
    get("income-age").events.change();
    assert.match(get("income-result").innerHTML, /Ages 25–44/);
    assert.match(get("income-result").innerHTML, /Compared with all of Italy/);
    assert.match(get("income-lead").textContent, /^In 2024, 42\.8 million people declared an income\./);
    for (const value of [0, -5000, 1e9]) {
      input.value = String(value);
      input.valueAsNumber = value;
      input.events.change();
      assert.equal(get("income-input-error").hidden, true);
      assert.doesNotMatch(get("income-result").innerHTML, /NaN|undefined|Infinity/);
      // Il segmento resta dentro il binario anche per i redditi altissimi.
      assert.match(get("income-result").innerHTML, /left:clamp\(0%, [\d.]+%, calc\(100% - 8px\)\)/);
    }
    input.value = "";
    input.valueAsNumber = NaN;
    input.events.change();
    assert.equal(get("income-input-error").hidden, false);
    assert.equal(get("income-result").innerHTML, "");
    assert.equal(input.attrs["aria-invalid"], "true");
  });
});

test("digitare non riscrive la scheda a ogni tasto: l'aggiornamento aspetta la fine della battuta", async () => {
  await pageHarness("it", async get => {
    const input = get("income-amount");
    input.value = "30000";
    input.valueAsNumber = 30000;
    get("income-form").events.submit({ preventDefault() {} });
    const first = get("income-result").innerHTML;
    assert.match(first, /30\.000 €/);
    input.value = "3";
    input.valueAsNumber = 3;
    input.events.input();
    // La regione aria-live non annuncia 3 €, 30 €, 300 € mentre si scrive.
    assert.equal(get("income-result").innerHTML, first);
    await new Promise(resolve => setTimeout(resolve, 700));
    assert.match(get("income-result").innerHTML, /^(?!.*30\.000 €).*3 €/s);
  });
});

test("a failed data request is propagated to the shared page error handler", async () => {
  await pageHarness("it", async (get, _data, initializeIncome) => {
    globalThis.fetch = async () => ({ ok: false, status: 503 });
    await assert.rejects(initializeIncome(), /HTTP 503/);
    // Prima di rilanciare, la pagina smette di dire che sta caricando e lo spiega in linea.
    assert.equal(get("income-distribution").attrs["aria-busy"], "false");
    assert.match(get("income-distribution").innerHTML, /Non siamo riusciti a caricare i dati MEF/);
    assert.ok(get("income-page").classes.has("income-unavailable"));
    assert.match(get("income-lead").innerHTML, /income-lead-fallback/);
  });
});
