import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DARK_SELECTOR, type ThemeName, colorDistance, formatRatio, ratioBetween, readThemeDeclarations, resolveColor } from "../scripts/contrast.ts";

// I rapporti di contrasto del sito stavano scritti nei commenti del blocco :root, misurati una
// volta e mai piu'. Un commento non diventa rosso quando qualcuno cambia un passo. Qui le coppie
// sono dichiarate una volta e verificate nei DUE temi: il chiaro (:root) e lo scuro
// (:root[data-theme="dark"]).
//
// Soglie WCAG 2.1: 4,5:1 per il testo, 3:1 per la grafica e per i componenti (1.4.11).

interface DeclaredPair {
  readonly foreground: string;
  readonly background: string;
  readonly minimum: number;
  readonly why: string;
}

// Ogni riga e' una promessa che il sito fa al lettore, non un colore che "sta bene". Il campo
// why finisce nel messaggio d'errore: chi vede il test rosso sa quale schermata guardare.
const PAIRS: readonly DeclaredPair[] = [
  { foreground: "--ink", background: "--paper", minimum: 4.5, why: "il testo del corpo sulla pagina" },
  { foreground: "--ink", background: "--card", minimum: 4.5, why: "il testo del corpo su una scheda" },
  { foreground: "--ink", background: "--surface-soft", minimum: 4.5, why: "il testo dentro un pannello" },
  { foreground: "--ink", background: "--surface-track", minimum: 4.5, why: "il testo sopra un binario" },
  { foreground: "--ink-secondary", background: "--card", minimum: 4.5, why: "il secondo livello di testo" },
  { foreground: "--muted", background: "--paper", minimum: 4.5, why: "le note, che sono quasi tutte sotto i 14px" },
  { foreground: "--muted", background: "--card", minimum: 4.5, why: "le note dentro una scheda" },
  { foreground: "--muted", background: "--surface-soft", minimum: 4.5, why: "le note dentro un pannello" },
  { foreground: "--muted", background: "--surface-track", minimum: 4.5, why: "le note sopra un binario" },
  { foreground: "--primary", background: "--paper", minimum: 4.5, why: "un link nel corpo della pagina" },
  { foreground: "--primary", background: "--card", minimum: 4.5, why: "un link dentro una scheda" },
  { foreground: "--primary", background: "--surface-soft", minimum: 4.5, why: "un link dentro un pannello" },
  { foreground: "--primary-light", background: "--surface-dark", minimum: 4.5, why: "un link sopra un pannello scuro" },
  { foreground: "--on-dark", background: "--surface-dark", minimum: 4.5, why: "il testo dei pannelli scuri" },
  { foreground: "--on-dark-soft", background: "--surface-dark", minimum: 4.5, why: "il secondo livello sui pannelli scuri" },
  { foreground: "--on-dark-muted", background: "--surface-dark", minimum: 4.5, why: "il terzo livello e gli assi dei grafici scuri" },
  { foreground: "--on-dark-accent", background: "--surface-dark", minimum: 4.5, why: "i numeri in evidenza sui pannelli scuri" },
  { foreground: "--on-dark-accent-ink", background: "--on-dark-accent", minimum: 4.5, why: "il titolo sopra la pastiglia azzurra dei pannelli scuri" },
  { foreground: "--on-dark-accent-ink-soft", background: "--on-dark-accent", minimum: 4.5, why: "il testo sotto quel titolo" },
  { foreground: "--surface-dark", background: "--on-dark-accent", minimum: 4.5, why: "la sigla dentro il bollo della fonte" },
  { foreground: "--negative-ink", background: "--card", minimum: 4.5, why: "il negativo scritto a parole" },
  { foreground: "--negative-ink", background: "--paper", minimum: 4.5, why: "il negativo scritto a parole fuori da una scheda" },
  { foreground: "--success-ink", background: "--success-bg", minimum: 4.5, why: "la pastiglia «fonte diretta»" },
  { foreground: "--warning-ink", background: "--warning-bg", minimum: 4.5, why: "la pastiglia «derivata»" },
  { foreground: "--error-ink", background: "--error-bg", minimum: 4.5, why: "i messaggi del modulo di /redditi" },
  { foreground: "--ink", background: "--row-italy", minimum: 4.5, why: "la riga dell'Italia nelle tabelle di confronto" },
  { foreground: "--accent-darker", background: "--card", minimum: 4.5, why: "l'accento quando e' scritto invece che disegnato" },
  { foreground: "--aggregate-grey", background: "--card", minimum: 4.5, why: "l'etichetta «UE-27» sulla linea di riferimento" },
  { foreground: "--aggregate-grey", background: "--paper", minimum: 4.5, why: "la stessa etichetta fuori da una scheda" },
  { foreground: "--on-primary", background: "--primary", minimum: 4.5, why: "il testo dentro un bottone o una barra primaria" },
  { foreground: "--stack-1-text", background: "--stack-1", minimum: 4.5, why: "il numero dentro il primo tassello" },
  { foreground: "--stack-2-text", background: "--stack-2", minimum: 4.5, why: "il numero dentro il secondo tassello" },
  { foreground: "--stack-3-text", background: "--stack-3", minimum: 4.5, why: "il numero dentro il terzo tassello" },
  { foreground: "--ink", background: "--heat-top", minimum: 4.5, why: "la cella piu' calda della mappa dei redditi" },
  { foreground: "--forecast-label", background: "--card", minimum: 4.5, why: "la scritta «Previsione»" },
  { foreground: "--line-strong", background: "--card", minimum: 3, why: "il contorno di bottoni, campi e select (WCAG 1.4.11)" },
  { foreground: "--line-strong", background: "--paper", minimum: 3, why: "lo stesso contorno fuori da una scheda" },
  { foreground: "--axis-line", background: "--card", minimum: 3, why: "la linea degli assi" },
  { foreground: "--negative", background: "--card", minimum: 3, why: "la linea e la barra del negativo" },
  { foreground: "--success", background: "--card", minimum: 3, why: "il nodo dell'avanzo" },
  { foreground: "--accent", background: "--card", minimum: 3, why: "la terza serie di /lavoro e le spese di /regioni" },
  { foreground: "--warning", background: "--card", minimum: 3, why: "la marca grafica di attenzione" },
  { foreground: "--country-1", background: "--card", minimum: 3, why: "la Germania nei confronti europei" },
  { foreground: "--country-2", background: "--card", minimum: 3, why: "la Francia nei confronti europei" },
  { foreground: "--country-3", background: "--card", minimum: 3, why: "la Spagna nei confronti europei" },
  { foreground: "--country-4", background: "--card", minimum: 3, why: "i Paesi Bassi nei confronti europei" },
  { foreground: "--italy-blue", background: "--card", minimum: 3, why: "la linea dell'Italia" },
  { foreground: "--sankey-tax", background: "--card", minimum: 3, why: "la corsia delle entrate tributarie" },
  { foreground: "--sankey-other", background: "--card", minimum: 3, why: "la corsia delle altre entrate" },
  { foreground: "--sankey-current", background: "--card", minimum: 3, why: "la corsia della spesa corrente" },
  { foreground: "--sankey-capital", background: "--card", minimum: 3, why: "la corsia della spesa in conto capitale" },
  { foreground: "--sankey-gap", background: "--card", minimum: 3, why: "il nodo «Da finanziare»" },
  { foreground: "--sankey-surplus", background: "--card", minimum: 3, why: "il nodo dell'avanzo nel sankey" }
];

const THEMES: readonly ThemeName[] = ["light", "dark"];

for (const theme of THEMES) {
  void test(`tema ${theme}: ogni coppia dichiarata sta sopra la sua soglia`, async () => {
    const declarations = await readThemeDeclarations(theme);
    const sotto = PAIRS.map(pair => ({ pair, ratio: ratioBetween(pair.foreground, pair.background, declarations) }))
      .filter(({ pair, ratio }) => ratio < pair.minimum)
      .map(({ pair, ratio }) => `${pair.foreground} su ${pair.background} (${pair.why}): ${formatRatio(ratio)} invece di ${pair.minimum}`);
    assert.deepEqual(sotto, [], `nel tema ${theme} queste coppie sono sotto soglia:\n  ${sotto.join("\n  ")}`);
  });
}

const stylesPath = new URL("../public/styles.css", import.meta.url);

// I nomi dichiarati dentro un blocco, commenti tolti.
const declaredNames = (block: string): readonly string[] =>
  [...block.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1] ?? "");

const blockBody = (css: string, selector: string): string => {
  const start = css.indexOf(selector);
  assert.ok(start >= 0, `public/styles.css non contiene il blocco ${selector}`);
  const open = css.indexOf("{", start);
  return css.slice(open + 1, css.indexOf("}", open));
};

void test("ogni variabile del blocco scuro esiste anche in :root", async () => {
  // Una variabile dichiarata SOLO nel blocco scuro non sovrascrive niente: e' un refuso che non
  // si vede, e il ruolo corrispondente resta senza deroga. Il verso opposto e' legittimo: la
  // maggior parte dei ruoli non cambia fra i due temi.
  const css = await readFile(stylesPath, "utf8");
  const light = new Set(declaredNames(blockBody(css, ":root {")));
  const orfane = declaredNames(blockBody(css, DARK_SELECTOR)).filter(name => !light.has(name));
  assert.deepEqual(orfane, [], `queste variabili esistono solo nel tema scuro e non sovrascrivono nulla: ${orfane.join(", ")}`);
});

// Le tinte che distinguono una serie da un'altra. Il contrasto WCAG non risponde alla domanda
// "queste due linee si distinguono?", e su un fondo scuro la risposta cambia: un teal acceso e un
// azzurro chiaro, che sul bianco sono due colori, in deuteranopia diventano quasi uno.
const SERIES = ["--country-1", "--country-2", "--country-3", "--country-4", "--aggregate-grey", "--italy-blue"] as const;
const VISIONS = ["normale", "deuteranopia", "protanopia", "tritanopia"] as const;

async function worstSeparation(theme: ThemeName): Promise<number> {
  const declarations = await readThemeDeclarations(theme);
  let worst = Number.POSITIVE_INFINITY;
  for (const [index, first] of SERIES.entries()) {
    for (const second of SERIES.slice(index + 1)) {
      for (const vision of VISIONS) {
        worst = Math.min(worst, colorDistance(resolveColor(first, declarations), resolveColor(second, declarations), vision));
      }
    }
  }
  return worst;
}

void test("le tinte di serie del tema scuro si separano almeno quanto quelle del chiaro", async () => {
  // La soglia non e' un numero inventato: e' il peggior caso della tavolozza gia' pubblicata,
  // misurato sulla stessa metrica. La domanda a cui risponde e' "il tema scuro peggiora la
  // situazione di chi non distingue certi colori?", e la risposta deve essere no.
  const [dark, light] = await Promise.all([worstSeparation("dark"), worstSeparation("light")]);
  assert.ok(
    dark >= light,
    `nel tema scuro due serie si somigliano piu' che nel chiaro: distanza minima ${dark.toFixed(1)} contro ${light.toFixed(1)}. Rilanciare "node scripts/contrast.ts dark --separazione ${SERIES.join(" ")}" per vedere quale coppia.`
  );
});

// La chiave della preferenza di tema esiste in due posti che non possono importarsi a vicenda: lo
// script in linea nel <head> di ogni pagina (che deve girare prima del foglio di stile, quindi non
// puo' essere un modulo) e src/site/app/theme-switch.ts. Se si allontanano, chi ha scelto "scuro"
// vede la pagina partire chiara e diventare scura mezzo secondo dopo, e nessun altro test se ne
// accorge perche' tutti e due i pezzi, presi da soli, funzionano.
const STORAGE_KEY = "come-siamo-messi:tema";

const htmlPages = async (): Promise<readonly string[]> => {
  const folders = ["public", "public/en"];
  const found: string[] = [];
  for (const folder of folders) {
    const names = await readdir(new URL(`../${folder}/`, import.meta.url));
    found.push(...names.filter(name => name.endsWith(".html")).map(name => `${folder}/${name}`));
  }
  return found;
};

void test("ogni pagina sceglie il tema prima di caricare il foglio di stile", async () => {
  const pages = await htmlPages();
  assert.ok(pages.length >= 25, `le pagine trovate sono ${pages.length}: l'elenco ha smesso di vedere public/en/`);
  for (const page of pages) {
    const html = await readFile(new URL(`../${page}`, import.meta.url), "utf8");
    const script = html.indexOf(STORAGE_KEY);
    const stylesheet = html.indexOf('rel="stylesheet"');
    assert.ok(script >= 0, `${page} non sceglie il tema nel <head>: chi legge al buio vede un lampo bianco a ogni caricamento`);
    assert.ok(script < stylesheet, `${page} sceglie il tema dopo il foglio di stile: la pagina si disegna chiara e poi cambia sotto gli occhi`);
  }
});

void test("la chiave del tema è la stessa nelle pagine e nel modulo", async () => {
  const module = await readFile(new URL("../public/app/theme-switch.js", import.meta.url), "utf8");
  assert.ok(
    module.includes(STORAGE_KEY),
    `public/app/theme-switch.js non usa la chiave "${STORAGE_KEY}" scritta nelle pagine: la preferenza salvata dall'interruttore non sarebbe quella riletta al caricamento`
  );
});

// Le tre serie di /lavoro: occupati, disoccupati, inattivi, tre misure dello stesso paese sullo
// stesso grafico. La coppia debole cambia da un tema all'altro, quindi va misurata in tutti e due.
const LABOUR = ["--employed", "--unemployed", "--inactive"] as const;

for (const theme of THEMES) {
  void test(`tema ${theme}: le tre serie di /lavoro restano tre colori distinti`, async () => {
    const declarations = await readThemeDeclarations(theme);
    const vicine = [];
    for (const [index, first] of LABOUR.entries()) {
      for (const second of LABOUR.slice(index + 1)) {
        for (const vision of VISIONS) {
          const distance = colorDistance(resolveColor(first, declarations), resolveColor(second, declarations), vision);
          if (distance < 10) vicine.push(`${first} e ${second} in ${vision}: ${distance.toFixed(1)}`);
        }
      }
    }
    assert.deepEqual(vicine, [], `queste due serie si confondono:\n  ${vicine.join("\n  ")}`);
  });
}
