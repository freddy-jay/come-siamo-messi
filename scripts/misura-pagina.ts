// Misura una pagina come la vede chi la apre sul telefono (390×844), per il test del cittadino:
// il titolo, la domanda che il menu dà alla pagina (NAV_LINKS, letta dal menu così com'è
// scritto, nella lingua della pagina), la prima frase dopo il titolo, quanti comandi e quanti
// grafici stanno nella prima schermata, quanto è lunga la pagina in schermate, se scorre di
// lato. Non fa parte di npm run check: serve un server acceso e un browser. Si lancia sulla
// build della PR e sulla produzione (cioè main), e si confrontano i due elenchi.
//
//   npm run misura:pagina -- --port 4173 --pages pensioni,en/pensioni
//   npm run misura:pagina -- --origin https://www.comesiamomessi.it --pages pensioni,en/pensioni
//
// Un comando è un button, select, input, textarea o summary visibile, o un elemento con ruolo
// button, tab, switch o slider, dentro <main> e per almeno metà nella finestra (non più a
// destra, in un carosello): l'intestazione (menu, lingua, tema) è uguale su ogni pagina e non
// conta. Un link non è un comando.
import { parseArgs } from "node:util";
import { chromium, type Browser } from "playwright";
import { loadSitePage, siteOrigin, sitePages, stubAnalytics } from "./browser-pages.ts";
import { eyebrowVerdict, h1Verdict, type EyebrowSample } from "./opener-checks.ts";

interface PageMeasure {
  readonly h1: string | null;
  // Se la pagina non ha un h1: il primo titolo che c’è, con il suo livello («h2: …»), per dire
  // che cosa fa da titolo al posto dell’h1 mancante.
  readonly titleInstead: string | null;
  // Il bordo alto dell’h1 in px dall’inizio della pagina: deve essere lo stesso su ogni pagina.
  readonly h1Top: number | null;
  // L’occhiello dell’apertura (reviewing-design, A5): giudicato da opener-checks.ts.
  readonly eyebrow: EyebrowSample;
  // L’h1 c’è e si vede (non è largo o alto un pixel, come .visually-hidden).
  readonly h1Visible: boolean;
  readonly question: string | null;
  readonly firstSentence: string | null;
  readonly sentenceBeforeControls: boolean;
  readonly controlsOnFirstScreen: number;
  readonly controlsTotal: number;
  readonly chartsOnFirstScreen: number;
  readonly pageHeightPx: number;
  readonly viewportHeightPx: number;
  readonly overflowPx: number;
}

// Eseguita nella pagina: Playwright la serializza, quindi niente riferimenti a quello che sta
// fuori. Le altezze sono misurate dall'inizio della pagina, non dalla finestra, così lo
// scorrimento con cui la pagina si apre non cambia il risultato. Un elemento conta solo se
// almeno metà della sua larghezza sta nella finestra: la scheda successiva di un carosello, che
// si affaccia per pochi pixel sulla destra, non si legge senza scorrere di lato.
function measurePage(): PageMeasure {
  function clean(text: string | null | undefined): string | null {
    const value = (text ?? "").replace(/\s+/g, " ").trim();
    return value === "" ? null : value;
  }
  function isShown(element: Element): boolean {
    const box = element.getBoundingClientRect();
    const visibleWidth = Math.min(box.right, innerWidth) - Math.max(box.left, 0);
    return box.width > 0 && box.height > 0 && visibleWidth >= box.width / 2 && getComputedStyle(element).visibility !== "hidden";
  }
  function pageTop(element: Element): number {
    return element.getBoundingClientRect().top + scrollY;
  }
  const main = document.querySelector("main") ?? document.body;
  const heading = main.querySelector("h1") ?? document.querySelector("h1");
  const question = document.querySelector('.site-header a[aria-current="page"] span');
  const lead = [...main.querySelectorAll("p")].find(
    paragraph =>
      isShown(paragraph) &&
      clean(paragraph.innerText) !== null &&
      (heading === null || (heading.compareDocumentPosition(paragraph) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
  );
  const leadText = clean(lead?.innerText);
  const firstSentence = leadText === null ? null : (/^.+?[.!?](?=\s|$)/.exec(leadText)?.[0] ?? leadText);
  const controls = [
    ...main.querySelectorAll('button, select, input:not([type="hidden"]), textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="slider"]')
  ].filter(isShown);
  const firstControlTop = Math.min(Infinity, ...controls.map(pageTop));
  const charts = [...main.querySelectorAll("[_echarts_instance_]")].filter(isShown);
  const root = document.documentElement;
  return {
    h1: clean(heading?.innerText),
    titleInstead: (() => {
      if (heading !== null) return null;
      const first = main.querySelector("h2, h3");
      const text = clean(first instanceof HTMLElement ? first.innerText : first?.textContent);
      return first === null || text === null ? null : `${first.tagName.toLowerCase()}: ${text}`;
    })(),
    h1Top: heading === null ? null : Math.round(pageTop(heading)),
    eyebrow: (() => {
      const eyebrows = [...main.querySelectorAll(".eyebrow")].filter(isShown);
      const above = heading === null ? undefined : eyebrows.find(eyebrow => pageTop(eyebrow) < pageTop(heading) && pageTop(heading) - pageTop(eyebrow) < 200);
      const cardSelector = ".analysis-playground, .analysis-card, .execution-card, .europe-panel";
      if (above === undefined) {
        return {
          present: false,
          dash: false,
          fontSizePx: null,
          fontWeight: null,
          onlyInsideCard: eyebrows.some(eyebrow => eyebrow.closest(cardSelector) !== null)
        };
      }
      const style = getComputedStyle(above);
      const mark = above.firstElementChild;
      const markBox = mark?.getBoundingClientRect();
      const markStyle = mark ? getComputedStyle(mark) : null;
      const dash =
        markBox !== undefined &&
        Math.abs(markBox.width - 22) <= 1 &&
        Math.abs(markBox.height - 2) <= 1 &&
        markStyle !== null &&
        markStyle.backgroundColor !== "rgba(0, 0, 0, 0)";
      return { present: true, dash, fontSizePx: Number.parseFloat(style.fontSize), fontWeight: Number.parseFloat(style.fontWeight), onlyInsideCard: false };
    })(),
    h1Visible:
      heading !== null &&
      (() => {
        const box = heading.getBoundingClientRect();
        return box.width > 1 && box.height > 1;
      })(),
    question: clean(question?.textContent),
    firstSentence,
    sentenceBeforeControls: lead !== undefined && pageTop(lead) < firstControlTop,
    controlsOnFirstScreen: controls.filter(control => pageTop(control) < innerHeight).length,
    controlsTotal: controls.length,
    chartsOnFirstScreen: charts.filter(chart => pageTop(chart) < innerHeight).length,
    pageHeightPx: root.scrollHeight,
    viewportHeightPx: innerHeight,
    overflowPx: Math.max(0, root.scrollWidth - root.clientWidth)
  };
}

function yesNo(value: boolean): string {
  return value ? "sì" : "no";
}

function describeMeasure(page: string, url: string, status: number | null, measure: PageMeasure): string {
  const screens = (measure.pageHeightPx / measure.viewportHeightPx).toFixed(1).replace(".", ",");
  return [
    `${page}  (${url}, HTTP ${status ?? "senza risposta"})`,
    `  h1: ${measure.h1 ?? `(nessun h1 nella pagina${measure.titleInstead === null ? "" : `; fa da titolo un ${measure.titleInstead}`})`}`,
    `  h1 dall’alto della pagina: ${measure.h1Top === null ? "n.d." : `${measure.h1Top} px`}`,
    `  h1 visibile: ${h1Verdict(measure.h1 !== null, measure.h1Visible).text}`,
    `  occhiello sopra l’h1: ${eyebrowVerdict(measure.eyebrow, page === "/" || page === "/en").text}`,
    `  domanda nel menu (NAV_LINKS): ${measure.question ?? "(nessuna)"}`,
    `  h1 uguale alla domanda: ${yesNo(measure.h1 !== null && measure.h1 === measure.question)}`,
    `  prima frase dopo l'h1: ${measure.firstSentence ?? "(nessuna)"}`,
    `  cifra nella prima frase: ${yesNo(measure.firstSentence !== null && /\d/.test(measure.firstSentence))}`,
    `  prima frase prima di ogni comando: ${yesNo(measure.sentenceBeforeControls)}`,
    `  comandi nella prima schermata: ${measure.controlsOnFirstScreen} (in tutta la pagina: ${measure.controlsTotal})`,
    `  grafici nella prima schermata: ${measure.chartsOnFirstScreen}`,
    `  altezza: ${screens} schermate da ${measure.viewportHeightPx} px`,
    `  scorrimento laterale: ${measure.overflowPx} px`
  ].join("\n");
}

async function measureOnePage(browser: Browser, origin: string, page: string): Promise<boolean> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  try {
    await stubAnalytics(context);
    const tab = await context.newPage();
    const url = new URL(page, origin).href;
    const status = await loadSitePage(tab, url);
    console.log(describeMeasure(page, url, status, await tab.evaluate(measurePage)));
    return status !== null && status < 400;
  } finally {
    await context.close();
  }
}

async function measurePages(): Promise<void> {
  const { values } = parseArgs({ options: { pages: { type: "string" }, port: { type: "string" }, origin: { type: "string" } }, strict: true });
  const pages = sitePages(values.pages);
  const origin = siteOrigin(values.origin, values.port);
  const browser = await chromium.launch();
  try {
    for (const page of pages) {
      if (!(await measureOnePage(browser, origin, page))) process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

await measurePages();
