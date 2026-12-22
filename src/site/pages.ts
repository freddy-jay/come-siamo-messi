// Come parte una pagina, scritto una volta. src/site/page-start.ts dice che cosa chiede ogni pagina
// (selettore, snapshot, modulo); qui ogni voce si lega al suo modulo, e page() fa il giro uguale per tutte:
// scaricare insieme dati e modulo, preparare la pagina, passarle i dati, e se qualcosa non arriva dire
// che cosa manca. Il tipo dei dati passa da page-start.ts al modulo senza asserzioni: se una pagina
// chiede snapshot diversi da quelli che il suo startPage accetta, tsc si ferma qui.
//
// Aggiungere una pagina: la sua voce in page-start.ts, il suo modulo con startPage (page-module.ts) e una
// riga qui. app.ts non cambia.

import type { AppContext } from "./context.ts";
import { fetchSnapshot } from "./fetch-snapshot.ts";
import { type PageModule, showChartsUnavailable } from "./page-module.ts";
import { type MainPageId, SIDE_START, START, type StartDeclaration } from "./page-start.ts";
import { LOCALE_TAG, t } from "./app/i18n.ts";
import { NAV_LINKS } from "./app/nav.ts";
import { onThemeChange } from "./app/theme-switch.ts";
import { mustBe } from "./errors.ts";
import type { EuropeWireSnapshot } from "./types.ts";

export interface PageRunner {
  readonly start: (context: AppContext) => Promise<void>;
}

function page<D>(declaration: StartDeclaration<D>, load: () => Promise<PageModule<D>>): PageRunner {
  return {
    start: async context => {
      // Dati e modulo partono insieme: i dati sono già in viaggio dal precarico della testata.
      const loading = load();
      const data = declaration.snapshots(fetchSnapshot);
      try {
        const pageModule = await loading;
        pageModule.preparePage?.();
        pageModule.startPage(context, await data);
      } catch (error) {
        // Le frasi e le barre restano quelle scritte nell'HTML; i riquadri dei grafici non aspettano più,
        // e la pagina dice che cosa non può fare. Il riquadro d'errore lo accende app.ts.
        showChartsUnavailable();
        const pageModule = await loading.catch(() => null);
        pageModule?.showUnavailable?.();
        throw error;
      }
    }
  };
}

const nothing: Readonly<PageRunner> = { start: () => Promise.resolve() };

export const PAGES: Readonly<Record<MainPageId, PageRunner>> = {
  income: page(START.income, () => import("./income-page.ts")),
  pensions: page(START.pensions, () => import("./pensions-page.ts")),
  debt: page(START.debt, () => import("./debt-page.ts")),
  growth: page(START.growth, () => import("./growth-page.ts")),
  labour: page(START.labour, () => import("./labour-page.ts")),
  taxBurden: page(START.taxBurden, () => import("./tax-burden-page.ts")),
  europe: page(START.europe, () => import("./europe-page.ts")),
  wealth: page(START.wealth, () => import("./wealth-page.ts")),
  savings: page(START.savings, () => import("./savings-page.ts")),
  savingsDebt: page(START.savingsDebt, () => import("./savings-debt-page.ts")),
  inequality: page(START.inequality, () => import("./inequality-page.ts")),
  execution: page(START.execution, () => import("./execution-page.ts")),
  regions: page(START.regions, () => import("./regioni-page.ts")),
  comuni: page(START.comuni, () => import("./comuni-page.ts")),
  map: page(START.map, () => import("./map-page.ts")),
  abroad: page(START.abroad, () => import("./abroad-page.ts")),
  taxes: page(START.taxes, () => import("./taxes-page.ts")),
  catalog: page(START.catalog, () => import("./app/catalog.ts")),
  // Il vocabolario riceve t, la località e fetchSnapshot come parametri (vocabolario.ts resta caricabile
  // dai test): l'adattatore sta qui. Gli snapshot degli esempi li chiede da sé, quando il lettore apre un
  // esempio.
  vocabulary: page(START.vocabulary, async () => {
    const { mountVocabulary } = await import("./vocabolario.ts");
    return {
      startPage: () => {
        const root = mustBe(document.querySelector("[data-vocabulary]"), HTMLElement, "[data-vocabulary]");
        mountVocabulary(root, { t, locale: LOCALE_TAG, pages: NAV_LINKS, fetchSnapshot });
      }
    };
  }),
  journey: page(START.journey, () => import("./euro-journey-page.ts")),
  // Le pagine senza dati (la 404): menu e piè di pagina, che app.ts lega comunque.
  static: nothing,
  home: page(START.home, () => import("./home-page.ts"))
};

// Il confronto europeo dentro /debito-pubblico si carica per conto suo: se i dati Eurostat non arrivano,
// la pagina del debito resta comunque utilizzabile con i soli dati italiani. Fermo sul debito, legge la
// sua fetta di europe.json (europe-debt.json, 11 KB invece di 51).
export async function startEuropeDebt(): Promise<void> {
  const root = document.querySelector(SIDE_START.europeDebt.selector);
  if (root) await mountEurope(root, SIDE_START.europeDebt.snapshots(fetchSnapshot));
}

async function mountEurope(root: Element, data: Promise<EuropeWireSnapshot>): Promise<void> {
  try {
    // La risposta, la classifica in parole e le tabelle non aspettano la libreria dei grafici:
    // europe.ts scrive tutto appena arrivano i dati e chiede ECharts al primo grafico, che si disegna
    // quando la libreria è pronta (D35).
    const [snapshot, { mountEuropeComparison }] = await Promise.all([data, import("./europe.ts")]);
    // Il restringimento sta dentro il try apposta: se il nodo non fosse un elemento HTML il catch mostra
    // il messaggio di ripiego.
    const europeRoot = mustBe(root, HTMLElement, "[data-europe-debt]");
    // Il montaggio restituisce la sua pulizia (l'osservatore delle misure e le istanze ECharts): si
    // chiama prima di rimontare, o a ogni cambio di tema restavano in memoria i grafici di prima.
    let disposeEurope: (() => void) | null = null;
    const drawEurope = (): void => {
      disposeEurope?.();
      disposeEurope = mountEuropeComparison(europeRoot, snapshot, { t, locale: LOCALE_TAG });
    };
    drawEurope();
    // I colori dei grafici ECharts sono cotti dentro setOption: cambiare il tema senza ridisegnare
    // lascerebbe una pagina scura con dentro un grafico chiaro. Il confronto si rimonta per intero.
    onThemeChange(drawEurope);
  } catch (error) {
    console.error(error);
    root.textContent = t`Il confronto europeo non è disponibile in questo momento. Riprova ricaricando la pagina.`;
    root.setAttribute("role", "alert");
  } finally {
    // Disegnato o fallito, il riquadro non è più in attesa: main:has([aria-busy]) in styles.css
    // smette di tenere uno schermo intero per lui.
    root.removeAttribute("aria-busy");
  }
}
