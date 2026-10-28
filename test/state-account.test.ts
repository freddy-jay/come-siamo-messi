import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizeBreakdownRows, parseDelimited, SOURCE_CODES } from "../scripts/sync-state-account.ts";
import { siteSource } from "../scripts/site-modules.ts";
import { ScriptError, SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { isStateAccountSnapshot } from "../src/site/types.ts";
import type { AccountAmounts, AccountDetails, StateAccountRow, StateAccountSnapshot } from "../src/site/types.ts";

function closeEnough(left: number, right: number): boolean {
  return Math.abs(left - right) <= Math.max(1, Math.abs(left) * 1e-10);
}

// Le due voci di missione (pensioni, codice "025") su currentSpending e capitalSpending,
// sommate dal secondo livello di dettaglio: usata solo dal test sulla continuità delle serie.
function missionValue(row: StateAccountRow, missionCode: string): number {
  return (["currentSpending", "capitalSpending"] as const)
    .flatMap(group => Object.values(row.deepDetails[group]).flat())
    .filter(item => item.code === missionCode)
    .reduce((sum, item) => sum + item.value, 0);
}

async function readStateAccount(): Promise<StateAccountSnapshot> {
  const path = new URL("../public/data/state-account.json", import.meta.url);
  const raw: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isStateAccountSnapshot(raw)) throw new SnapshotShapeError(path.pathname, "forma inattesa per state-account.json");
  return raw;
}

void test("legge correttamente il CSV separato da punto e virgola", () => {
  assert.deepEqual(parseDelimited('"anno";"descrizione"\r\n"2025";"testo; con separatore"\r\n'), [
    ["anno", "descrizione"],
    ["2025", "testo; con separatore"]
  ]);
});

void test("una cella vuota negli importi ferma la lettura invece di diventare 0 €", () => {
  const header = "Esercizio Finanziario;Codice Titolo;Codice Macroaggregato;Macroaggregato;Previsioni Definitive CP";
  assert.equal(
    normalizeBreakdownRows(
      `${header}
2024;1;101;Redditi da lavoro dipendente;1000
`,
      "spending"
    )[0]?.value,
    1000
  );
  for (const empty of ["", "   ", '""']) {
    assert.throws(
      () =>
        normalizeBreakdownRows(
          `${header}
2024;1;101;Redditi da lavoro dipendente;${empty}
`,
          "spending"
        ),
      (error: unknown) => error instanceof ScriptError && error.message.includes("Valore non numerico in Previsioni Definitive CP, anno 2024"),
      `cella ${JSON.stringify(empty)}`
    );
  }
  // Una riga più corta dell'intestazione: la cella non c'è proprio.
  assert.throws(
    () =>
      normalizeBreakdownRows(
        `${header}
2024;1;101;Redditi da lavoro dipendente
`,
        "spending"
      ),
    /Valore non numerico/
  );
});

void test("lo snapshot del conto usa solo serie ufficiali e riconcilia i totali", async () => {
  const account = await readStateAccount();
  assert.deepEqual(
    account.source.datasets.map(source => source.code),
    Object.values(SOURCE_CODES)
  );
  assert.equal(must(account.series[0], "account.series[0]").year, account.coverage.startYear);
  assert.equal(must(account.series.at(-1), "account.series.at(-1)").year, account.coverage.latestActualYear);
  assert.ok(account.series.length >= 20);

  for (const source of account.source.datasets) {
    assert.match(new URL(source.apiUrl).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
    assert.match(new URL(source.resourceUrl).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
  }

  for (const { actual, budget, details, year } of account.series) {
    // budget è nullo negli anni senza riga di Legge di Bilancio: filter(Boolean) non
    // restringe il tipo, un predicato sì.
    for (const values of [actual, budget].filter((row): row is AccountAmounts => row !== null)) {
      assert.ok(closeEnough(values.netBalance, values.finalRevenue - values.finalSpending));
      assert.ok(closeEnough(values.finalSpending, values.currentSpending + values.capitalSpending));
      assert.ok(closeEnough(values.finalRevenue, values.taxRevenue + values.nonTaxRevenue + values.assetSaleRevenue));
      assert.ok(closeEnough(values.primaryBalance, values.netBalance + values.interestSpending), `saldo primario non riconciliato per il ${year}`);
    }
    assert.ok(
      closeEnough(
        details.taxRevenue.reduce((sum, item) => sum + item.value, 0),
        actual.taxRevenue
      )
    );
    assert.ok(
      closeEnough(
        details.otherRevenue.reduce((sum, item) => sum + item.value, 0),
        actual.nonTaxRevenue + actual.assetSaleRevenue
      )
    );
    assert.ok(
      closeEnough(
        details.currentSpending.reduce((sum, item) => sum + item.value, 0),
        actual.currentSpending
      )
    );
    assert.ok(
      closeEnough(
        details.capitalSpending.reduce((sum, item) => sum + item.value, 0),
        actual.capitalSpending
      )
    );
  }

  for (const { details, deepDetails } of account.series) {
    const detailGroups = ["taxRevenue", "otherRevenue", "currentSpending", "capitalSpending"] as const satisfies readonly (keyof AccountDetails)[];
    for (const parent of detailGroups) {
      for (const item of details[parent].filter(value => !value.inferred && deepDetails[parent][value.code])) {
        const childTotal = must(deepDetails[parent][item.code], `${parent}/${item.code}`).reduce((sum, child) => sum + child.value, 0);
        assert.ok(closeEnough(childTotal, item.value), `${parent}/${item.code} non riconciliato`);
      }
    }
  }
});

void test("la home espone le quattro domande e le sole pagine già pubblicate", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  for (const id of ["conti", "da-finanziare", "dove-vanno", "da-dove-arrivano", "sempre-cosi", "home-history-chart"])
    assert.match(html, new RegExp(`id="${id}"`));
  // Il carosello e il diagramma di flusso sono usciti con la home A2.
  assert.doesNotMatch(html, /data-question-carousel|id="account-sankey"/);
  // Le bolle dei movimenti insoliti sono uscite dalla home: un punteggio del portale che non si
  // leggeva in una volta sola. Sotto il conto resta «Un dato, tanti anni».
  assert.doesNotMatch(html, /id="movimenti"|home-anomalies/);
  assert.match(html, /<footer data-footer>/);
  assert.doesNotMatch(html, /data-catalog-theme/);
});

// La barra di navigazione è un componente unico renderizzato dal modulo del menu: ogni pagina
// pubblicata espone solo il placeholder, e le voci del menu vivono in NAV_LINKS.
void test("l'header è un componente unico e il menu porta alle pagine pubblicate", async () => {
  for (const page of ["index.html", "pensioni.html", "debito-pubblico.html", "ricchezza.html", "le-mie-tasse.html", "catalogo.html"]) {
    const html = await readFile(new URL(`../public/${page}`, import.meta.url), "utf8");
    assert.match(
      html,
      /<header class="site-header" data-source="(mef|eurostat|bancaditalia)">/,
      `${page} deve usare il placeholder dell'header (app.js lo riscrive; dentro c'è solo il menu statico per i crawler)`
    );
  }
  const app = siteSource();
  for (const target of ["/le-mie-tasse", "/pensioni", "/debito-pubblico", "/ricchezza"]) {
    assert.ok(app.includes(`"${target}"`), `NAV_LINKS deve includere ${target}`);
  }
  assert.ok(app.includes('href="${localHref("/catalogo")}"'), "il footer condiviso deve linkare il catalogo (sotto /en in inglese)");
  assert.doesNotMatch(app, /NAV_LINKS[^;]*\/analisi/s, "il menu non deve linkare Analisi finché non è pubblicata");
});

// Catalogo e atlante vivono in una pagina dedicata: la home non deve più contenerli
// né linkarli dalla barra di navigazione (il footer sì).
void test("catalogo e atlante stanno nella pagina dedicata, non in home", async () => {
  const home = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(home, /id="dataset-grid"/);
  assert.doesNotMatch(home, /id="atlas-grid"/);
  assert.doesNotMatch(home, /href="#catalogo"/);
  assert.doesNotMatch(home, /href="#atlante"/);
  const catalog = await readFile(new URL("../public/catalogo.html", import.meta.url), "utf8");
  assert.match(catalog, /id="dataset-grid"/);
  assert.match(catalog, /id="atlas-grid"/);
  assert.match(catalog, /id="retrieved-at"/);
  assert.match(catalog, /id="dataset-dialog"/);
});

void test("la pagina delle tasse espone lo scontrino e le sue avvertenze", async () => {
  const html = await readFile(new URL("../public/le-mie-tasse.html", import.meta.url), "utf8");
  assert.match(html, /id="tax-income"/);
  assert.match(html, /id="tax-amount"/);
  assert.match(html, /id="tax-receipt"/);
  assert.match(html, /id="tax-contrib"/);
  assert.match(html, /id="tax-boundary"/);
});

// /le-mie-tasse apre con la domanda del menu, parola per parola, e con la risposta: la frase
// scritta dal codice (con 30.000 € di reddito, quanta IRPEF e dove va la fetta più grande) e lo
// scontrino già compilato, che divide quella IRPEF, prima dei campi che lo cambiano. Prima il
// titolo era «Dove finiscono le mie tasse?», sul telefono tre comandi stavano fra il titolo e la
// cifra che risponde, e il totale era la spesa a tuo nome (IRPEF più prestito), che non tornava
// con la frase.
void test("il titolo di /le-mie-tasse è la domanda del menu, e la scheda dello scontrino apre con la cifra", async () => {
  const question = "Dove vanno le mie tasse?";
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  assert.match(nav, new RegExp(`href: "/le-mie-tasse",[\\s\\S]{0,160}question: t\`${question.replace(/[?]/g, "\\?")}\``), "la domanda è quella di NAV_LINKS");
  for (const [page, title] of [
    ["../public/le-mie-tasse.html", question],
    ["../public/en/le-mie-tasse.html", EN[question]]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1], title, `${page}: il titolo è la domanda del menu`);
    // La scheda dello scontrino (D38): la tua IRPEF in testa, poi «Cambia il reddito» (i tre campi,
    // chiusi), poi le righe e nei dettagli la riga del prestito; i contributi dopo la scheda.
    const order = ['id="tax-answer"', 'id="tax-total"', 'id="tax-change"', 'id="tax-form"', 'id="tax-receipt"', 'id="tax-borrowed"', 'id="tax-contrib"'].map(
      id => html.indexOf(id)
    );
    assert.ok(!order.includes(-1), `${page}: risposta, cifra, comandi, scontrino, riga del prestito e contributi ci sono tutti`);
    assert.deepEqual(
      order,
      [...order].sort((left, right) => left - right),
      `${page}: la risposta, la cifra, «Cambia il reddito», lo scontrino e la riga del prestito, poi i contributi`
    );
    assert.match(html, /<details class="card-choose tax-change" id="tax-change">/, `${page}: i tre campi stanno dietro «Cambia il reddito»`);
  }
  // La frase dice la stima come stima, e della voce più grande dà quota ed euro, gli stessi della
  // prima riga. Il totale in grande è la tua IRPEF: la parte presa in prestito sta in una riga sua,
  // dopo lo scontrino, detta calcolo del portale.
  // La prima metà la scrivono leads.ts (taxesLead) e, per il reddito di partenza, build-leads.ts nell'HTML.
  const leads = await readFile(new URL("../src/site/leads.ts", import.meta.url), "utf8");
  assert.match(
    leads,
    /t`Con un reddito di \$\{euro\.format\(income\)\} paghi circa \$\{euro\.format\(Math\.round\(estimateIrpef\(income\)\)\)\} di IRPEF \(stima del portale\)\.`/
  );
  const receipt = await readFile(new URL("../src/site/app/tax-receipt.ts", import.meta.url), "utf8");
  assert.match(
    receipt,
    /la voce più grande è “[^`]*”: \$\{numberArticle\(largestShare\)\}\$\{decimalFormatter\.format\(largestShare\)\}%, cioè \$\{euroFormatter\.format\(largest\.euros\)\}\./
  );
  assert.match(receipt, /writeReceiptHead\(head\.label, euroFormatter\.format\(whole\), head\.note\)/, "il totale dello scontrino è la tua IRPEF");
  assert.match(receipt, /<b>\$\{euroFormatter\.format\(item\.euros\)\}<\/b>/, "ogni riga mostra la sua parte della tua IRPEF");
  assert.match(receipt, /le spese autorizzate a tuo nome superano la tua IRPEF di circa \$\{euroFormatter\.format\(borrowed\)\} \(calcolo del portale\)\./);
});

// Le righe dello scontrino dividono la tua IRPEF e sommano esattamente al totale in grande, anche
// dopo l'arrotondamento all'euro: chi le somma a mano ritrova il totale. Il modulo si carica in Node
// con un documento finto, perché la lingua della pagina la legge da <html lang> all'avvio.
void test("le righe dello scontrino sommano alla tua IRPEF, euro per euro", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true, writable: true });
  try {
    const { splitEuros, splitReceipt } = await import("../src/site/app/tax-receipt.ts");
    const { stateMissions } = await import("../src/site/app/budget.ts");
    const row = must((await readStateAccount()).series.at(-1), "ultimo anno del rendiconto");
    const missions = stateMissions(row);
    const total = missions.reduce((sum, item) => sum + item.value, 0);
    for (const amount of [7100, 13_700, 25_820 * 0.23, 1, 13, 999_999]) {
      const { lines, rest } = splitReceipt(missions, amount);
      assert.equal(
        lines.reduce((sum, line) => sum + line.euros, 0),
        Math.round(amount),
        `${amount} €: le righe sommano al totale`
      );
      for (const line of lines)
        assert.ok(Math.abs(line.euros - (Math.round(amount) * line.value) / total) < 1, `${amount} €, ${line.code}: al più un euro dalla quota esatta`);
      assert.equal(lines.length, Math.min(missions.length, 12) + (rest.length ? 1 : 0));
    }
    // Con 30.000 € di reddito la stima è 7.100 €: la prima riga è la voce più grande e prende la
    // sua quota della sola IRPEF, non della spesa a tuo nome (che prima dava 1.450 €).
    const first = must(splitReceipt(missions, 7100).lines[0], "prima riga dello scontrino");
    assert.equal(first.code, must(missions[0], "missione più grande").code);
    assert.ok(Math.abs(first.euros - (7100 * first.value) / total) < 1);
    assert.deepEqual(splitEuros(10, [1, 1, 1]), [4, 3, 3], "l'euro che avanza va alla riga più in alto a parità di resto");
    assert.deepEqual(splitEuros(0, [1, 2]), [0, 0]);
    // Sotto l'euro l'IRPEF non si divide: 0,4 € non diventa tredici righe da 0 €. La pagina guarda
    // l'IRPEF in euro interi (whole), non l'importo scritto.
    assert.deepEqual(
      splitReceipt(missions, 0.4).lines.map(line => line.euros),
      splitReceipt(missions, 0.4).lines.map(() => 0)
    );
    // Le sottovoci di una riga aperta dividono gli euro della riga e sommano a quelli: arrotondate
    // una per una, la riga 024 da 506 € aveva sottovoci che sommavano a 507 €.
    const { missionBreakdown } = await import("../src/site/app/budget.ts");
    const split = splitReceipt(missions, 7100);
    for (const line of split.lines) {
      const parts = line.code === "others" ? split.rest.map(mission => mission.value) : missionBreakdown(row, line.code).map(part => part.value);
      if (parts.length < 2) continue;
      assert.equal(
        splitEuros(line.euros, parts).reduce((sum, part) => sum + part, 0),
        line.euros,
        `${line.code}: le sottovoci sommano ai ${line.euros} € della riga`
      );
    }
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
  // Il modulo usa proprio queste due divisioni, e guarda l'IRPEF in euro interi.
  const receipt = await readFile(new URL("../src/site/app/tax-receipt.ts", import.meta.url), "utf8");
  assert.match(receipt, /const partEuros = splitEuros\(\s*item\.euros,\s*parts\.map\(part => part\.value\)\s*\)/);
  assert.match(receipt, /const whole = Math\.round\(amount\);/);
  assert.doesNotMatch(receipt, /amount [<>]=? 0/, "le condizioni guardano whole, non l'importo scritto");
});

// Analisi e la sezione "Argomenti" non sono ancora pubblicate: le pagine restano nel
// repository ma nessuna pagina deve linkarle, altrimenti tornano raggiungibili per sbaglio.
void test("nessuna pagina pubblicata rimanda ad Analisi o alla sezione Argomenti", async () => {
  for (const page of ["index.html", "pensioni.html", "debito-pubblico.html", "ricchezza.html", "le-mie-tasse.html", "catalogo.html"]) {
    const html = await readFile(new URL(`../public/${page}`, import.meta.url), "utf8");
    assert.doesNotMatch(html, /href="[^"]*\/analisi(\.html)?"/, `${page} non deve linkare Analisi`);
    assert.doesNotMatch(html, /href="[^"]*#temi"/, `${page} non deve linkare la sezione Argomenti`);
    assert.doesNotMatch(html, /id="temi"/, `${page} non deve contenere la sezione Argomenti`);
  }
});

void test("la pagina delle analisi espone il mazzo di domande e il pannello interattivo", async () => {
  const html = await readFile(new URL("../public/analisi.html", import.meta.url), "utf8");
  assert.match(html, /id="analisi"/);
  assert.match(html, /id="analysis-year"/);
  assert.match(html, /id="driver-measure"/);
  assert.match(html, /id="driver-list"/);
  assert.doesNotMatch(html, /id="pension-chart"/);
  assert.doesNotMatch(html, /id="interest-chart"/);
  assert.match(html, /id="analysis-deck"/);
  assert.match(html, /id="analysis-playground"/);
});

void test("le prime analisi riconciliano variazioni, previdenza e interessi", async () => {
  const account = await readStateAccount();

  for (let index = 1; index < account.series.length; index += 1) {
    const row = must(account.series[index], `account.series[${index}]`);
    const previous = must(account.series[index - 1], `account.series[${index - 1}]`);
    const spendingDelta = (["currentSpending", "capitalSpending"] as const)
      .flatMap(group => {
        const current = new Map(row.details[group].map(item => [`${group}:${item.code}`, item.value] as const));
        const prior = new Map(previous.details[group].map(item => [`${group}:${item.code}`, item.value] as const));
        return [...new Set([...current.keys(), ...prior.keys()])].map(key => (current.get(key) ?? 0) - (prior.get(key) ?? 0));
      })
      .reduce((sum, value) => sum + value, 0);
    assert.ok(closeEnough(spendingDelta, row.actual.finalSpending - previous.actual.finalSpending));

    const currentTax = new Map(row.details.taxRevenue.map(item => [item.code, item.value] as const));
    const priorTax = new Map(previous.details.taxRevenue.map(item => [item.code, item.value] as const));
    const taxDelta = [...new Set([...currentTax.keys(), ...priorTax.keys()])].reduce(
      (sum, key) => sum + (currentTax.get(key) ?? 0) - (priorTax.get(key) ?? 0),
      0
    );
    const otherDelta = row.actual.nonTaxRevenue + row.actual.assetSaleRevenue - (previous.actual.nonTaxRevenue + previous.actual.assetSaleRevenue);
    assert.ok(closeEnough(taxDelta + otherDelta, row.actual.finalRevenue - previous.actual.finalRevenue));
    assert.ok(Number.isFinite(row.actual.interestSpending));
    assert.ok(Number.isFinite(row.actual.primaryBalance));
    assert.ok(Number.isFinite(row.actual.netBalance));
  }

  const pensionSeries = account.series.map(row => ({ year: row.year, value: missionValue(row, "025") })).filter(item => item.value > 0);
  assert.equal(must(pensionSeries[0], "pensionSeries[0]").year, 2008);
  assert.ok(must(pensionSeries.at(-1), "pensionSeries.at(-1)").value > 100_000_000_000);
});

void test("le rettifiche tra file MEF nel dettaglio entrate tributarie riconciliano per categoria", async () => {
  const account = await readStateAccount();
  for (const row of account.series) {
    const deep = row.deepDetails.taxRevenue;
    for (const [code, items] of Object.entries(deep)) {
      const official = row.details.taxRevenue.find(item => item.code === code);
      if (!official || !items.length) continue;
      const rawSum = items.reduce((sum, item) => sum + item.value, 0);
      assert.ok(closeEnough(rawSum, official.value), `${row.year} categoria ${code}: somma grezza ${rawSum} non riconcilia con ${official.value}`);
    }
  }
});

void test("la serie IRPEF resta semanticamente continua oltre il cambio di classificazione", async () => {
  const account = await readStateAccount();
  const irpef = (year: number) => account.series.find(item => item.year === year)?.deepDetails.taxRevenue["1"]?.find(item => item.code === "irpef");

  assert.equal(irpef(2022)?.label, "Imposta sul reddito delle persone fisiche");
  assert.equal(irpef(2023)?.label, "Imposta sul reddito delle persone fisiche");
  // ?? 0 solo per il tipo: se irpef(anno) manca, il confronto resta falso come nell'originale
  // (undefined > N è già falso in JS), senza far lanciare l'assert prima del previsto.
  assert.ok((irpef(2022)?.value ?? 0) > 100_000_000_000);
  assert.ok((irpef(2023)?.value ?? 0) > 100_000_000_000);
});
