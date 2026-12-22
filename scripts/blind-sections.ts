// Prepara un giro di lettura alla cieca (skill blind-reading-a-page): una sezione per file, in
// una cartella nuova fuori dal repository, con accanto lo script che le consegna una alla volta.
//
//   node scripts/blind-sections.ts --pages pensioni,en/lavoro [--port 4173 | --origin URL]
//   node scripts/blind-sections.ts --plan mappa.txt,mondo.txt
//
// --pages fotografa le pagine servite a 390 px, tolto ciò che annuncia la domanda dopo.
// --plan prende un file di testo per pagina: una domanda con la sua risposta in una riga per
// blocco, i blocchi separati da una riga vuota.
// --sections cambia il selettore delle sezioni, --hide aggiunge selettori da nascondere.
// L'ultima riga stampata è il JSON da passare come args al flusso readers.js.
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Locator } from "playwright";
import { loadSitePage, siteOrigin, sitePages, stubAnalytics } from "./browser-pages.ts";
import { ScriptError } from "./errors.ts";

interface PreparedPage {
  readonly name: string;
  readonly sections: number;
}

const SECTIONS = "main > .home-hero, main > .question-thread > li";
// Menu, piè di pagina, «Vai al contenuto» (fisso: copre le sezioni alte), rimandi alle altre
// domande e «Domanda n di N». Non .reading-notes: tiene anche l'avvertenza sotto l'apertura.
const GIVEAWAYS = ".skip-link, .site-header, footer, .reading-links, .thread-question, .next-chapter, .answer-jump";

function slugOf(path: string): string {
  return path === "/" ? "home" : path.slice(1).replaceAll(/[^\w-]+/g, "-");
}

async function shootPage(browser: Browser, url: string, folder: string, selector: string, hidden: string): Promise<number> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, reducedMotion: "reduce" });
  try {
    await stubAnalytics(context);
    const tab = await context.newPage();
    const status = await loadSitePage(tab, url);
    if (status !== 200) throw new ScriptError(`${url} ha risposto ${status ?? "niente"}: il server è acceso?`);
    // Una regola CSS con un selettore non valido cade tutta, e con lei ciò che doveva nascondere.
    for (const query of [selector, hidden]) {
      const valid = await tab.evaluate(css => CSS.supports(`selector(:is(${css}))`) && css.split(",").every(part => part.trim() !== ""), query);
      if (!valid) throw new ScriptError(`selettore CSS non valido: ${query}`);
    }
    // Senza lo scarto per il menu: una sezione alta quasi quanto lo schermo resterebbe tagliata in fondo.
    await tab.addStyleTag({ content: `${hidden} { display: none !important; } *, html { scroll-margin: 0 !important; scroll-padding: 0 !important; }` });
    const found: Locator[] = [];
    for (const section of await tab.locator(selector).all()) if (await section.isVisible()) found.push(section);
    // Alcuni disegni nascono solo quando entrano nello schermo: prima si scorre tutto.
    for (const section of found) await section.scrollIntoViewIfNeeded();
    // Un grafico dentro un riquadro chiuso, o in una sezione nascosta, resta in attesa apposta.
    await tab.waitForFunction(
      query =>
        [...document.querySelectorAll(query)].every(section =>
          [...section.querySelectorAll('[aria-busy="true"]')].every(busy => busy.closest("details:not([open])") !== null || busy.getClientRects().length === 0)
        ),
      selector
    );
    let count = 0;
    for (const section of found) {
      count += 1;
      await section.screenshot({ path: join(folder, `${count}.png`) });
    }
    if (count === 0) throw new ScriptError(`${url}: nessuna sezione visibile con ${selector}`);
    // Ciò che resta fuori si dichiara: nel rapporto va scritto che non è stato letto.
    const left = await tab.evaluate(
      query =>
        [...document.querySelectorAll("main > *")]
          .filter(block => !block.matches(query) && block.querySelector(query) === null && block.getBoundingClientRect().height > 0)
          .map(block => `${block.tagName.toLowerCase()}${block.id === "" ? "" : `#${block.id}`}.${block.className}`),
      selector
    );
    if (left.length > 0) console.log(`${url}: non mostrati ai lettori: ${left.join(", ")}`);
    return count;
  } finally {
    await context.close();
  }
}

async function preparePages(pages: readonly string[], origin: string, kept: string, selector: string, hidden: string): Promise<PreparedPage[]> {
  const browser = await chromium.launch();
  try {
    const prepared: PreparedPage[] = [];
    for (const page of pages) {
      const name = slugOf(page);
      await mkdir(join(kept, name), { recursive: true });
      prepared.push({ name, sections: await shootPage(browser, `${origin}${page}`, join(kept, name), selector, hidden) });
    }
    return prepared;
  } finally {
    await browser.close();
  }
}

async function preparePlans(paths: readonly string[], kept: string): Promise<PreparedPage[]> {
  const prepared: PreparedPage[] = [];
  for (const path of paths) {
    const name = slugOf(`/${basename(path, extname(path))}`);
    const blocks = (await readFile(path, "utf8"))
      .split(/\r?\n\s*\n/)
      .map(block => block.trim())
      .filter(block => block !== "");
    if (blocks.length === 0) throw new ScriptError(`${path}: nessuna domanda`);
    await mkdir(join(kept, name), { recursive: true });
    for (const [index, block] of blocks.entries()) await writeFile(join(kept, name, `${index + 1}.txt`), `${block}\n`);
    prepared.push({ name, sections: blocks.length });
  }
  return prepared;
}

async function prepareRound(): Promise<void> {
  const { values } = parseArgs({
    options: {
      pages: { type: "string" },
      plan: { type: "string" },
      port: { type: "string" },
      origin: { type: "string" },
      sections: { type: "string" },
      hide: { type: "string" }
    },
    strict: true
  });
  if ((values.pages === undefined) === (values.plan === undefined)) throw new ScriptError("indica --pages oppure --plan, uno dei due");
  const round = await mkdtemp(join(tmpdir(), "lettura-"));
  const kept = join(round, "kept");
  const pages =
    values.plan === undefined
      ? await preparePages(
          sitePages(values.pages),
          siteOrigin(values.origin, values.port),
          kept,
          values.sections ?? SECTIONS,
          values.hide === undefined ? GIVEAWAYS : `${GIVEAWAYS}, ${values.hide}`
        )
      : await preparePlans(
          values.plan
            .split(",")
            .map(path => path.trim())
            .filter(path => path !== ""),
          kept
        );
  await mkdir(join(round, "reader"));
  const next = join(round, "reader", "next.ts");
  await copyFile(join(import.meta.dirname, "blind-next.ts"), next);
  console.log(`Da guardare prima di chiamare i lettori: ${kept}`);
  // Barre in avanti anche su Windows: Git Bash toglie quelle rovesciate.
  console.log(JSON.stringify({ next: next.replaceAll("\\", "/"), pages }));
}

await prepareRound();
