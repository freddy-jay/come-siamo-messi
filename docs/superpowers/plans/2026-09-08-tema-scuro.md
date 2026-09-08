# Tema scuro — piano di realizzazione

> **Per chi esegue:** SOTTO-SKILL RICHIESTA: superpowers:executing-plans (o
> superpowers:subagent-driven-development) per andare avanti un compito alla volta. I passi
> hanno la casella `- [ ]` per segnare che cosa è fatto.

**Obiettivo:** dare a «Come siamo messi?» un tema scuro progettato, non invertito: una seconda
tavolozza scelta passo per passo sui token ufficiali `.italia`, un interruttore a tre stati
(chiaro, scuro, come il sistema) e i grafici che si ridisegnano quando il tema cambia.

**Architettura:** il blocco `:root` di `public/styles.css` resta la sola fonte dei colori; accanto
nasce un secondo blocco, `:root[data-theme="dark"]`, che ridefinisce **soltanto i ruoli**, sempre
con `var(--it-color-…)`. Nessun `@media` duplicato: il preferito «come il sistema» viene risolto
in JavaScript e scritto come `data-theme` su `<html>`, così l'elenco delle variabili esiste una
volta sola. `src/site/theme.ts` smette di essere una fotografia scattata al caricamento e diventa
una fotografia che si può riscattare (`refreshTheme()`), chiamata una volta a ogni cambio di tema
e mai a ogni ridisegno. Le pagine si riscrivono con la stessa strada che usa già l'interruttore
«Come pubblicato / Rivalutato a oggi».

**Tecnologie:** TypeScript stretto compilato con `tsc` in `public/*.js`, CSS con custom property,
Apache ECharts vendorizzata, Node 24 (nessun pacchetto nuovo).

**Spec:** issue #11 di `freddy-jay/come-siamo-messi` («Tema scuro: il design system .italia non ne
pubblica uno, ce lo progettiamo noi»), più `docs/design-system-italia.md` e
`docs/superpowers/plans/2026-09-08-design-system-italia.md` (il piano del tema chiaro).


> **Come è finita, rispetto a questo piano.** Eseguito per intero, con **una decisione cambiata in
> corsa dall'utente**: l'issue chiedeva tre stati (chiaro, scuro, «come il sistema») e
> l'interruttore ne ha **due**. Non è una semplificazione: il terzo stato c'è ancora, ma non è un
> bottone. Il valore di partenza è già automatico — nessuna preferenza salvata vuol dire «segui il
> dispositivo» — e il primo tocco è quello che lo trasforma in una scelta. La memoria ha quindi tre
> valori possibili (`light`, `dark`, chiave assente) e l'interfaccia due, perché un bottone
> «Automatico» accanto agli altri due chiede al lettore di capire la differenza fra «chiaro» e
> «chiaro perché lo dice il telefono», che è una distinzione da addetti ai lavori.
> Di conseguenza l'interruttore non è la pastiglia a tre segmenti descritta nel compito 4, ma un
> bottone tondo di 44 px con la luna sulla pagina chiara e il sole su quella scura, accanto alla
> scelta della lingua invece che in coda al menu.
>
> Due cose in più rispetto al piano, tutte e due nate misurando invece che leggendo:
> `scripts/contrast.ts` ha guadagnato `--separazione` (simulazione dei daltonismi secondo Viénot
> 1999 più distanza CIE76), perché la tavolozza chiara era stata validata con uno strumento non
> disponibile qui e serviva una soglia ricavata da lei; ed è stata fatta una verifica sul
> **rendering vero** (84 rese: 13 pagine più la home inglese × 390/820/1280 px × due temi,
> misurando colore e fondo effettivo di ogni testo a schermo), che ha trovato sei coppie sotto
> soglia invisibili al controllo sui token. Dopo le correzioni: zero.
>
> Un ruolo non previsto dal piano è nato lungo la strada: `--on-dark-accent-ink`, l'inchiostro
> sopra la pastiglia azzurro chiara dei pannelli scuri, che resta scuro in tutti e due i temi
> perché quel fondo non cambia.

## Vincoli globali

- **Base**: la PR #10 è entrata in `main` l'8 settembre 2026 (commit `75bc85d`), quindi questo
  ramo parte da `main` e la PR si apre con `--base main`.
- **Non invertire**: ogni passo del tema scuro è scelto e misurato per conto suo. Soglie WCAG 2.1:
  **4,5:1** per il testo, **3:1** per grafica e componenti.
- **Solo token ufficiali**: i colori pieni del tema scuro sono `var(--it-color-…)` di
  `public/vendor/tokens-italia.css`. Le sole deroghe sono le quattro tinte dei paesi (il sistema
  non pubblica una tavolozza categoriale) e le tinte trasparenti (`rgba`, che il file ufficiale
  non ha).
- **La fascia tricolore e il marchio non cambiano** in nessuno dei due temi: `--flag-green`,
  `--flag-white`, `--flag-red`, `--mark-green`, `--mark-white`, `--mark-red` restano fuori dal
  blocco scuro.
- **`--surface-dark` e la famiglia `--on-dark-*` non si toccano**: i pannelli scuri, il piede e la
  sezione metodo restano `slate-20 #17324d` nei due temi. È il motivo per cui il ramo
  `renderEchartsTimeLine({ dark: true })` di `src/site/app/charts.ts` non ha bisogno di un secondo
  ramo.
- **Tre stati, non due**: «Chiaro», «Scuro», «Automatico» (nessuna preferenza salvata →
  `prefers-color-scheme`). Il terzo è quello che si dimentica.
- **Nessun esadecimale e nessun `rgba(` in un modulo pubblicato**: `test/theme.test.ts` lo vieta in
  ogni `public/*.js` che non sia `theme.js`. I colori nuovi che servono ai grafici diventano
  variabili in `:root` e nel blocco scuro, e `theme.ts` li legge.
- **Testi**: ogni stringa nuova va scritta come `` t`…` `` in italiano e tradotta in
  `public/i18n/en.js`; `node scripts/i18n-keys.ts --missing` elenca quelle mancanti.
- **`?v=`**: dopo ogni modifica a `app.js` o `styles.css` la query di versione va alzata in tutte
  e 27 le pagine (14 in `public/`, 13 in `public/en/`). Oggi è `v=167`.
- **Prima di dire fatto**: `npm run check` verde e verifica visiva a 390, 820 e 1280 px, in
  italiano e in inglese, nei tre stati.

---

## Struttura dei file

| File | Che cosa fa dopo questo lavoro |
|---|---|
| `scripts/contrast.ts` | **nuovo.** Legge i due fogli di stile veri, risolve le catene di `var()` e calcola i rapporti WCAG 2.1 e la separazione fra tinte di serie (anche in visione anomala). È sia una riga di comando per scegliere un passo, sia il motore del test. |
| `test/contrast.test.ts` | **nuovo.** Le coppie dichiarate del sito, misurate nei due temi. Un passo cambiato sotto soglia diventa un test rosso. |
| `public/styles.css` | Guadagna il blocco `:root[data-theme="dark"]` subito dopo `:root`, più i ruoli nuovi (`--on-primary`, `--stack-*-text`, `--heat-top`, `--selected-ring`) e le regole del nuovo interruttore. |
| `src/site/theme.ts` | `THEME` resta lo stesso oggetto in sola lettura, ma dietro c'è un record che `refreshTheme()` riempie di nuovo. |
| `src/site/app/theme-switch.ts` | **nuovo.** La preferenza salvata, la risoluzione di «Automatico», il disegno dell'interruttore a tre stati e l'evento `themechange`. |
| `src/site/app/nav.ts` | Mette l'interruttore accanto al selettore di lingua nell'intestazione. |
| `src/site/app.ts` | La lista dei ridisegni diventa `repaintPage(context)`, chiamata dall'interruttore euro/quota **e** da `themechange`. |
| `src/site/app/charts.ts` | I colori del testo dentro le barre e dentro i tasselli arrivano dai token, non da `THEME.white` / `THEME.ink` scritti a mano. |
| `src/site/regioni.ts` | Le sette costanti prese da `THEME` al caricamento del modulo diventano letture al momento del disegno. |
| `src/site/europe.ts`, `src/site/redditi.ts`, `src/site/come-va.ts`, `src/site/regioni.ts` | Si iscrivono a `themechange` e si ridisegnano. |
| `public/*.html`, `public/en/*.html` (27 file) | Uno script in linea nel `<head>`, prima dei fogli di stile, che scrive `data-theme` senza far lampeggiare la pagina; `?v=` alzato. |
| `site-assets.json`, `.vercelignore` | La riga di `theme-switch.js`. |
| `docs/design-system-italia.md` | Il tema scuro come deroga dichiarata, con la tabella dei passi e i rapporti misurati. |
| `README.md`, `AGENTS.md` | Una riga: il sito ha due temi, e la lista per una pagina nuova va verificata in tutti e due. |

---

## La tavolozza scura, decisa e misurata

Tutti i numeri qui sotto vengono da `node scripts/contrast.ts`, formula WCAG 2.1, sui valori veri
dei token `.italia` 1.3.3. Le superfici sono tre più il binario:

| Ruolo | Chiaro | Scuro | `--ink` sopra | `--muted` sopra |
|---|---|---|---|---|
| `--paper` (pagina) | `gray-96` | `gray-10 #1a1a1a` | 15,96 | 7,64 |
| `--card` (scheda) | `white` | `gray-15 #262626` | 13,88 | 6,64 |
| `--surface-soft` (pannello interno) | `blue-97` | `slate-20 #17324d` | 12,04 | 5,76 |
| `--surface-track` (binario) | `slate-93` | `var(--paper)` | 15,96 | 7,64 |

La scala scura sale `gray-10 → gray-15 → slate-20`: la scheda è più chiara della pagina, e il
pannello interno più chiaro della scheda, cioè la stessa gerarchia del tema chiaro letta al
contrario. Il binario torna a essere `--paper`, come nel tema chiaro il binario è più scuro della
scheda.

**Inchiostri.** `--ink` `gray-96`, `--ink-secondary` `slate-85` (10,81 su `--card`), `--muted`
`slate-68` (6,64 su `--card`, 4,55 sul binario: il minimo resta sopra 4,5).

**Primario.** Il passo chiaro `blue-40` fa 2,72:1 su `gray-15`: non regge. Il link scuro sale a
**`blue-67 #6aaaeb`** — 7,10 su `--paper`, 6,17 su `--card`, 5,35 su `--surface-soft` — con
`--primary-hover` `blue-77` (8,27) e `--primary-strong` / `--primary-active` `blue-87` (10,96).
`--primary-soft` `blue-57` (4,63) e `--primary-mid` `blue-48` (3,46) restano grafica.
`--primary-light` **non cambia**: è il gradino che vive sopra `--surface-dark`, che non cambia.

**Accento: dal teal al seagreen.** Sul fondo scuro un teal acceso e l'azzurro chiaro collassano per
chi ha deuteranopia: `teal-50` contro `blue-67` dà distanza **4,3**, contro le **40,2** della
coppia chiara. Nel tema scuro `--accent` diventa quindi **`seagreen-69 #96cab9`** (8,25 su
`--card`, distanza minima 20,6 dall'azzurro e 31,3 dal rosso), `--accent-deep` `seagreen-76` e
`--accent-darker` `seagreen-84` (11,22 su `--card`, quindi scrivibile). `--inactive` resta
`var(--accent)`, quindi la terna di `/lavoro` si sistema da sola.

**Colori di sistema.** `--success` `emerald-48` (7,89 su `--card`); pastiglie `--success-bg`
`emerald-15` con `--success-ink` `emerald-77` (7,36); `--warning` `orange-57` (6,79),
`--warning-bg` `orange-20` con `--warning-ink` `orange-77` (6,20); `--negative` **`red-60`**
(4,05 su `--card`, grafica) con `--negative-ink` `red-80` (8,07) per il negativo scritto a parole;
`--error-bg` `red-25` con `--error-ink` `red-90` (8,92).

**Linee.** `--line` `gray-32` (1,94 su `--card`: separa, non identifica), `--line-soft` `gray-25`
(1,46), `--line-strong` `slate-62` (5,49: è il contorno che identifica bottoni e campi, WCAG
1.4.11), `--axis-line` `gray-45` (3,19).

**Attenzione all'alias che si romperebbe:** nel tema chiaro `--on-dark-soft: var(--line-soft)` e
`--on-dark-muted: var(--line)`. Se il blocco scuro cambia `--line` senza ridichiarare questi due,
il testo secondario dei pannelli scuri diventa `gray-32` su `slate-20`, cioè 1,68:1. Il blocco
scuro deve riscriverli con i loro valori veri, `slate-85` e `slate-78`.

**I quattro paesi.** Le tinte chiare sono scelte per fondo bianco e sul nero non arrivano a 3:1.
Le scure tengono le stesse quattro famiglie di tinta, un gradino più chiare, con il viola spostato
verso il magenta perché sul fondo scuro viola e azzurro si avvicinano troppo in protanopia:

| Paese | Chiaro | Scuro | su `--card` | su `--surface-soft` |
|---|---|---|---|---|
| Germania (viola) | `#76388d` | `#d692c9` | 5,12 | 5,51 |
| Francia (mattone) | `#8d2e12` | `#c9694a` | 4,04 | 3,50 |
| Spagna (ocra) | `#c17501` | `#edc366` | 9,08 | 7,88 |
| Paesi Bassi (smeraldo) | `#0da26b` | `#3fd49e` | 8,02 | 6,95 |
| Aggregati (grigio) | `gray-32` | `gray-64 #a3a3a3` | 6,00 | 5,20 |

La separazione fra le sei tinte (i quattro paesi, il grigio degli aggregati e l'azzurro
dell'Italia) è misurata con `--separazione` in visione normale e nelle tre visioni anomale. Il
peggiore della tavolozza scura è **13,2** (grigio contro viola, deuteranopia); il peggiore della
tavolozza chiara già in produzione, sulla stessa metrica, è **10,6**. La tavolozza scura è quindi
almeno buona quanto quella che il sito pubblica oggi.

**Testo dentro un riempimento.** Nel tema chiaro il testo dentro una barra o un tassello è bianco,
tranne sul gradino più chiaro dove è `--ink`. Nel tema scuro i riempimenti sono azzurri chiari e
il testo sopra è scuro, sempre. Questa scelta non può restare scritta in TypeScript (`index % 3
=== 2 ? ink : white` in `charts.ts`): diventa `--stack-1-text`, `--stack-2-text`,
`--stack-3-text` e `--on-primary`.

**Rampa di calore di `/redditi`.** Nel chiaro va da `--surface-soft` a `--primary-mid` con `--ink`
sopra. Nello scuro deve andare verso un azzurro **più scuro**, non più chiaro, o l'inchiostro
chiaro non regge sulla cella più calda: nasce `--heat-top`, `var(--primary-mid)` nel chiaro e
`var(--it-color-blue-40)` nello scuro, dove `--ink` sopra fa 5,11.

---

### Task 1: il metro dei contrasti

**File:**
- Creare: `scripts/contrast.ts`
- Creare: `test/contrast.test.ts`

**Interfacce:**
- Produce: `readThemeDeclarations(theme: "light" | "dark"): Promise<ThemeDeclarations>`,
  `resolveColor(name: string, declarations: ThemeDeclarations): Rgb`,
  `ratioBetween(foreground: string, background: string, declarations: ThemeDeclarations): number`,
  `colorDistance(first: Rgb, second: Rgb, vision: Vision): number`, `formatRatio(ratio: number): string`,
  `DARK_SELECTOR = ':root[data-theme="dark"]'`.
- Consuma: `ScriptError` da `scripts/errors.ts`.

- [x] **Passo 1: scrivere `scripts/contrast.ts`**

Legge `public/vendor/tokens-italia.css` e `public/styles.css`, ritaglia il blocco `:root` di
ciascuno e (per il tema scuro) il blocco `:root[data-theme="dark"]`, sovrappone il secondo al
primo come farebbe il browser, e risolve `--ruolo → var(--altro) → #rrggbb`. Un nome che non
arriva a una tinta piena solleva `ColorResolutionError` con il nome della variabile.

- [x] **Passo 2: verificare il metro sul tema chiaro, che ha i numeri già scritti nei commenti**

```bash
node scripts/contrast.ts light --ink --card --paper --muted --primary
```

Atteso: `--card su --ink: 17,40`, `--ink su --paper: 15,96`, `--card su --muted: 7,03`,
`--muted su --paper: 6,45`, `--card su --primary: 5,57`, `--ink su --primary: 3,13` — gli stessi
numeri scritti a mano nel blocco `:root` durante la PR #10. Se non coincidono, è sbagliato il metro,
non il foglio di stile.

- [x] **Passo 3: scrivere `test/contrast.test.ts` con le coppie dichiarate**

Il test enumera le coppie testo/fondo del sito e la soglia di ciascuna, e le verifica **nei due
temi**. Struttura:

```ts
interface DeclaredPair {
  readonly foreground: string;
  readonly background: string;
  readonly minimum: number;
  readonly why: string;
}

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
  { foreground: "--primary", background: "--card", minimum: 4.5, why: "un link dentro una scheda" },
  { foreground: "--primary", background: "--paper", minimum: 4.5, why: "un link nel corpo della pagina" },
  { foreground: "--primary", background: "--surface-soft", minimum: 4.5, why: "un link dentro un pannello" },
  { foreground: "--primary-light", background: "--surface-dark", minimum: 4.5, why: "un link sopra un pannello scuro" },
  { foreground: "--on-dark", background: "--surface-dark", minimum: 4.5, why: "il testo dei pannelli scuri" },
  { foreground: "--on-dark-soft", background: "--surface-dark", minimum: 4.5, why: "il secondo livello sui pannelli scuri" },
  { foreground: "--on-dark-muted", background: "--surface-dark", minimum: 4.5, why: "il terzo livello e gli assi scuri" },
  { foreground: "--on-dark-accent", background: "--surface-dark", minimum: 4.5, why: "i numeri in evidenza sui pannelli scuri" },
  { foreground: "--negative-ink", background: "--card", minimum: 4.5, why: "il negativo scritto a parole" },
  { foreground: "--success-ink", background: "--success-bg", minimum: 4.5, why: "la pastiglia «fonte diretta»" },
  { foreground: "--warning-ink", background: "--warning-bg", minimum: 4.5, why: "la pastiglia «derivata»" },
  { foreground: "--error-ink", background: "--error-bg", minimum: 4.5, why: "i messaggi del modulo di /redditi" },
  { foreground: "--ink", background: "--row-italy", minimum: 4.5, why: "la riga dell'Italia nelle tabelle" },
  { foreground: "--accent-darker", background: "--card", minimum: 4.5, why: "l'accento scritto" },
  { foreground: "--aggregate-grey", background: "--card", minimum: 4.5, why: "l'etichetta «UE-27» sulla markLine" },
  { foreground: "--aggregate-grey", background: "--paper", minimum: 4.5, why: "la stessa etichetta fuori da una scheda" },
  { foreground: "--on-primary", background: "--primary", minimum: 4.5, why: "il testo dentro un bottone o una barra primaria" },
  { foreground: "--stack-1-text", background: "--stack-1", minimum: 4.5, why: "il numero dentro il primo tassello" },
  { foreground: "--stack-2-text", background: "--stack-2", minimum: 4.5, why: "il numero dentro il secondo tassello" },
  { foreground: "--stack-3-text", background: "--stack-3", minimum: 4.5, why: "il numero dentro il terzo tassello" },
  { foreground: "--ink", background: "--heat-top", minimum: 4.5, why: "la cella più calda di /redditi" },
  { foreground: "--forecast-label", background: "--card", minimum: 4.5, why: "la scritta «Previsione»" },
  { foreground: "--line-strong", background: "--card", minimum: 3, why: "il contorno di bottoni, campi e select (WCAG 1.4.11)" },
  { foreground: "--axis-line", background: "--card", minimum: 3, why: "la linea degli assi" },
  { foreground: "--negative", background: "--card", minimum: 3, why: "la linea e la barra del negativo" },
  { foreground: "--success", background: "--card", minimum: 3, why: "il nodo dell'avanzo" },
  { foreground: "--accent", background: "--card", minimum: 3, why: "la terza serie di /lavoro e le spese di /regioni" },
  { foreground: "--warning", background: "--card", minimum: 3, why: "la marca grafica di attenzione" },
  { foreground: "--country-1", background: "--card", minimum: 3, why: "la Germania" },
  { foreground: "--country-2", background: "--card", minimum: 3, why: "la Francia" },
  { foreground: "--country-3", background: "--card", minimum: 3, why: "la Spagna" },
  { foreground: "--country-4", background: "--card", minimum: 3, why: "i Paesi Bassi" },
  { foreground: "--italy-blue", background: "--card", minimum: 3, why: "l'Italia" },
  { foreground: "--sankey-tax", background: "--card", minimum: 3, why: "la corsia delle entrate tributarie" },
  { foreground: "--sankey-other", background: "--card", minimum: 3, why: "la corsia delle altre entrate" },
  { foreground: "--sankey-current", background: "--card", minimum: 3, why: "la corsia della spesa corrente" },
  { foreground: "--sankey-capital", background: "--card", minimum: 3, why: "la corsia della spesa in conto capitale" },
  { foreground: "--sankey-gap", background: "--card", minimum: 3, why: "il nodo «Da finanziare»" },
  { foreground: "--sankey-surplus", background: "--card", minimum: 3, why: "il nodo dell'avanzo" }
];
```

E tre prove:

```ts
for (const theme of ["light", "dark"] as const) {
  void test(`tema ${theme}: ogni coppia dichiarata sta sopra la sua soglia`, async () => {
    const declarations = await readThemeDeclarations(theme);
    const sotto = PAIRS.filter(pair => ratioBetween(pair.foreground, pair.background, declarations) < pair.minimum).map(
      pair => `${pair.foreground} su ${pair.background} (${pair.why}): ${formatRatio(ratioBetween(pair.foreground, pair.background, declarations))} invece di ${pair.minimum}`
    );
    assert.deepEqual(sotto, []);
  });
}
```

```ts
void test("ogni variabile del blocco scuro esiste anche in :root", async () => {
  // Una variabile dichiarata solo nel blocco scuro non sovrascrive nulla: è un refuso
  // silenzioso, e il tema chiaro resta senza il ruolo corrispondente.
  const css = await readFile(new URL("../public/styles.css", import.meta.url), "utf8");
  const light = new Set(declaredNames(rootBlockOf(css)));
  const missing = declaredNames(darkBlockOf(css)).filter(name => !light.has(name));
  assert.deepEqual(missing, []);
});
```

```ts
void test("le tinte di serie del tema scuro si separano almeno quanto quelle del chiaro", async () => {
  // La soglia non è un numero inventato: è il peggior caso della tavolozza già pubblicata.
  const SERIES = ["--country-1", "--country-2", "--country-3", "--country-4", "--aggregate-grey", "--italy-blue"];
  const worst = async (theme: "light" | "dark"): Promise<number> => { /* minimo su tutte le coppie e tutte e quattro le visioni */ };
  assert.ok((await worst("dark")) >= (await worst("light")));
});
```

- [x] **Passo 4: far girare il test sul solo tema chiaro (il blocco scuro non esiste ancora)**

Run: `node --test test/contrast.test.ts`
Atteso: **FALLISCE** su «`public/styles.css` non contiene il blocco `:root[data-theme="dark"]`».
È il rosso giusto: dice che il compito 2 non è ancora stato fatto.

- [x] **Passo 5: commit**

```bash
git add scripts/contrast.ts test/contrast.test.ts
git commit -m "test(colori): un metro dei contrasti che legge i fogli di stile veri"
```

---

### Task 2: il blocco del tema scuro

**File:**
- Modificare: `public/styles.css` (subito dopo la chiusura di `:root`, e i ruoli nuovi dentro `:root`)
- Test: `test/contrast.test.ts`, `test/theme.test.ts`

**Interfacce:**
- Consuma: le funzioni del compito 1.
- Produce: il selettore `:root[data-theme="dark"]` e i quattro ruoli nuovi `--on-primary`,
  `--stack-1-text`, `--stack-2-text`, `--stack-3-text`, `--heat-top`, `--selected-ring`, che i
  compiti 3 e 5 leggono da `theme.ts`.

- [x] **Passo 1: aggiungere i ruoli nuovi dentro `:root`, con i valori di oggi**

Servono a togliere dal TypeScript le scelte chiaro/scuro scritte a mano. Nel tema chiaro valgono
esattamente quello che il codice fa già oggi, quindi a schermo non cambia niente.

```css
  /* Il testo che sta DENTRO un riempimento pieno. Non è --ink né --white scritti nel modulo:
     nel tema scuro i riempimenti sono azzurri chiari e il testo sopra torna scuro, e quella
     scelta deve stare qui, dove sta il colore del riempimento. */
  --on-primary: var(--white);       /* su --primary 5,57:1: etichetta dentro una barra, testo di un bottone */
  --stack-1-text: var(--white);     /* su --stack-1 10,27:1 */
  --stack-2-text: var(--white);     /* su --stack-2  5,57:1 */
  --stack-3-text: var(--ink);       /* su --stack-3  5,33:1: il gradino chiaro vuole inchiostro scuro */
  --heat-top: var(--primary-mid);   /* il capo caldo della rampa di /redditi: --ink sopra 5,33:1 */
  --selected-ring: var(--card);     /* il filo intorno al punto selezionato: è il fondo del grafico */
```

- [x] **Passo 2: sostituire le scritture letterali nel CSS**

`grep -n "\bwhite\b\|\bblack\b" public/styles.css` fuori da `:root`: la parola chiave `white` non
è un esadecimale, quindi `test/theme.test.ts` non la vede, e su un primario azzurro chiaro sarebbe
illeggibile. Oggi c'è in `.skip-link { color: white; background: var(--primary); }` (intorno a
`public/styles.css:445`). Diventa `color: var(--on-primary);`.
Alla riga della tabella dei redditi, `background: color-mix(in srgb, var(--primary-mid) var(--heat), var(--surface-soft))`
diventa `color-mix(in srgb, var(--heat-top) var(--heat), var(--surface-soft))`.

- [x] **Passo 3: scrivere il blocco scuro subito dopo `:root`**

Un solo blocco, nessun `@media` gemello (il preferito «Automatico» viene risolto in JavaScript e
scritto come `data-theme="dark"`). `color-scheme: dark` fa scendere al buio anche le tendine
native dei `select`, le barre di scorrimento e i campi.

```css
/* --------------------------------------------------------------------------- tema scuro
   Designers Italia NON pubblica una tavolozza scura: le scale di design-tokens-italia sono
   pensate per fondo chiaro e i token semantici hanno un valore solo. Questo blocco e' quindi
   una DEROGA DICHIARATA del portale (docs/design-system-italia.md), costruita pero' con i soli
   passi ufficiali: qui non nasce nessuna tinta nuova, cambia quale passo copre quale ruolo.

   Non e' il tema chiaro con le luminanze capovolte. Ogni passo e' stato scelto misurando, e i
   rapporti scritti nei commenti sono verificati da test/contrast.test.ts nei due temi: se un
   valore scende sotto soglia il test diventa rosso, il commento no.

   Che cosa NON cambia, di proposito:
   - --surface-dark e tutta la famiglia --on-dark-*: i pannelli scuri, il piede e la sezione
     metodo sono gia' scuri nel tema chiaro, e restano identici. E' il motivo per cui il ramo
     dark:true dei grafici non ha bisogno di un secondo ramo.
   - la fascia tricolore e il segno del marchio: colori bandiera in tutti e due i temi.
   - --white, --focus-inverse, --selected-inverse, --pointer-inverse: sono "il chiaro sopra il
     pannello scuro", e il pannello scuro non si muove. */
:root[data-theme="dark"] {
  color-scheme: dark;

  /* superfici: la scala sale gray-10 -> gray-15 -> slate-20, cioe' la gerarchia del tema
     chiaro letta al contrario. Il binario torna a essere la pagina, come nel chiaro e' il
     grigio piu' scuro della scheda. */
  --card: var(--it-color-gray-15);        /* --ink 13,88:1, --primary 6,17:1 */
  --paper: var(--it-color-gray-10);       /* --ink 15,96:1, --primary 7,10:1 */
  --surface-soft: var(--it-color-slate-20); /* --ink 12,04:1, --primary 5,35:1 */
  --surface-track: var(--paper);          /* 1,15:1 sotto la scheda: si vede il solco, non urla */
  --backdrop: rgba(0, 0, 0, 0.8);         /* il velo dietro la modale: su fondo scuro serve il nero */

  /* inchiostri */
  --ink: var(--it-color-gray-96);         /* non il bianco pieno: su gray-10 abbaglia */
  --ink-secondary: var(--it-color-slate-85); /* su --card 10,81:1 */
  --muted: var(--it-color-slate-68);      /* su --card 6,64:1, su --paper 7,64:1, sul binario 7,64:1 */

  /* primario: blue-40 fa 2,72:1 su --card, il link scuro sale di due passi */
  --primary: var(--it-color-blue-67);     /* su --card 6,17:1, su --paper 7,10:1, su --surface-soft 5,35:1 */
  --primary-hover: var(--it-color-blue-77);  /* su --card 8,27:1 */
  --primary-strong: var(--it-color-blue-87); /* su --card 10,96:1 */
  --primary-active: var(--primary-strong);   /* il passo piu' chiaro che il sistema pubblica */
  --primary-soft: var(--it-color-blue-57);   /* su --card 4,63:1: grafica */
  --primary-mid: var(--it-color-blue-48);    /* su --card 3,46:1: grafica */

  /* accento: dal teal al seagreen. Sul fondo scuro teal-50 e blue-67 distano 4,3 in
     deuteranopia (la coppia chiara ne dista 40,2): due serie che diventano una. */
  --accent: var(--it-color-seagreen-69);       /* su --card 8,25:1 */
  --accent-deep: var(--it-color-seagreen-76);
  --accent-darker: var(--it-color-seagreen-84); /* su --card 11,22:1: e' l'accento scrivibile */

  /* colori di sistema: fondo scuro della famiglia, testo chiaro della stessa famiglia */
  --success: var(--it-color-emerald-48);   /* su --card 7,89:1 */
  --success-bg: var(--it-color-emerald-15);
  --success-ink: var(--it-color-emerald-77); /* su --success-bg 7,36:1 */
  --warning: var(--it-color-orange-57);    /* su --card 6,79:1 */
  --warning-bg: var(--it-color-orange-20);
  --warning-ink: var(--it-color-orange-77);  /* su --warning-bg 6,20:1 */
  --negative: var(--it-color-red-60);      /* su --card 4,05:1: linea e barra, grafica */
  --negative-ink: var(--it-color-red-80);  /* su --card 8,07:1: il negativo scritto a parole */
  --error-bg: var(--it-color-red-25);
  --error-ink: var(--it-color-red-90);     /* su --error-bg 8,92:1 */

  /* linee */
  --line: var(--it-color-gray-32);         /* 1,94:1 su --card: separa, non identifica */
  --line-soft: var(--it-color-gray-25);
  --line-strong: var(--it-color-slate-62); /* 5,49:1: il contorno che identifica il componente */
  --axis-line: var(--it-color-gray-45);    /* 3,19:1 */

  /* i due alias che si romperebbero: nel chiaro valgono var(--line-soft) e var(--line), che
     qui diventano grigi scuri e sul pannello slate-20 farebbero 1,68:1. Il pannello scuro non
     cambia, quindi non deve cambiare nemmeno il testo che ci sta sopra. */
  --on-dark-soft: var(--it-color-slate-85);
  --on-dark-muted: var(--it-color-slate-78);

  /* tinte trasparenti: il file ufficiale pubblica solo colori pieni, il canale alfa e' nostro */
  --pointer: rgba(245, 245, 245, 0.55);
  --grid: rgba(255, 255, 255, 0.10);
  --track-fill: rgba(255, 255, 255, 0.06);
  --zero-line: rgba(245, 245, 245, 0.52);
  --band-boundary: rgba(255, 255, 255, 0.28);
  --primary-area: rgba(106, 170, 235, 0.16);
  --primary-fill: rgba(106, 170, 235, 0.22);
  --negative-fill: rgba(214, 92, 112, 0.24);
  --compare-band: rgba(148, 196, 245, 0.16);
  --band-alt: rgba(255, 255, 255, 0.05);
  --band-selected: rgba(32, 122, 213, 0.30);
  --band-halo: rgba(26, 26, 26, 0.90);     /* l'alone dietro il nome di un governo, capovolto */
  --forecast-band: rgba(106, 170, 235, 0.12);
  --inset-hairline: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
  --meter-groove: inset 0 2px 4px rgba(0, 0, 0, 0.35);
  --ring-focus-soft: 0 0 0 3px rgba(106, 170, 235, 0.30);
  --halo-live: 0 0 0 4px rgba(106, 170, 235, 0.30);
  --elevation-low: 0 4px 4px 0 rgba(0, 0, 0, 0.30);
  --elevation-medium: 0 8px 16px 0 rgba(0, 0, 0, 0.45);
  --elevation-high: 0 16px 48px 0 rgba(0, 0, 0, 0.60);

  /* testo dentro un riempimento: nel chiaro e' bianco, qui e' scuro, perche' i riempimenti
     sono azzurri chiari */
  --on-primary: var(--it-color-gray-10);   /* su --primary 7,10:1 */
  --stack-1-text: var(--on-primary);
  --stack-2-text: var(--on-primary);
  --stack-3-text: var(--on-primary);
  --heat-top: var(--it-color-blue-40);     /* il capo caldo scende invece di salire: --ink sopra 5,11:1 */
  --selected-ring: var(--card);

  /* confronti fra paesi: stesse quattro famiglie di tinta, un gradino piu' chiare. Il viola
     e' spostato verso il magenta perche' sul fondo scuro viola e azzurro si avvicinano in
     protanopia. Separazione minima della tavolozza scura 13,2, di quella chiara 10,6. */
  --row-italy: var(--it-color-blue-20);    /* --ink sopra 11,57:1 */
  --aggregate-grey: var(--it-color-gray-64); /* su --card 6,00:1: regge l'etichetta «UE-27» */
  --country-1: #d692c9;   /* Germania */
  --country-2: #c9694a;   /* Francia */
  --country-3: #edc366;   /* Spagna */
  --country-4: #3fd49e;   /* Paesi Bassi */
}
```

- [x] **Passo 4: far girare i test dei colori**

Run: `node --test test/contrast.test.ts test/theme.test.ts`
Atteso: PASS su tutte e tre le prove del contrasto e sulle tre di `theme.test.ts`.
Se `theme.test.ts` fallisce sulla ripetizione di un esadecimale, la tinta ripetuta va messa in
`:root` come variabile e richiamata con `var()`.

- [x] **Passo 5: guardare la pagina, forzando il tema a mano**

```bash
npm start
```
Poi nella console del browser: `document.documentElement.dataset.theme = "dark"`.
Atteso: la pagina diventa scura, i grafici **no** (li disegna ECharts con i colori letti al
caricamento). È il difetto che chiude il compito 3.

- [x] **Passo 6: commit**

```bash
git add public/styles.css
git commit -m "feat(tema): la tavolozza scura, un passo per ruolo sui token .italia"
```

---

### Task 3: `theme.ts` si può rileggere

**File:**
- Modificare: `src/site/theme.ts`
- Modificare: `src/site/regioni.ts:18-24`
- Test: `test/theme.test.ts`

**Interfacce:**
- Produce: `refreshTheme(): void` esportata da `src/site/theme.ts`; `THEME` resta esportato con lo
  stesso tipo `Theme` in sola lettura, ma i suoi campi cambiano valore dopo `refreshTheme()`.

- [x] **Passo 1: riscrivere l'intestazione del file e la lettura**

Il commento in testa dice oggi «il sito non ha un tema scuro commutabile»: non è più vero e va
riscritto. La ragione della lettura unica resta valida e va tenuta: rileggere a ogni ridisegno
costerebbe un ricalcolo di stile a ogni movimento del mouse sopra un grafico. Cambia soltanto
**quando** si rilegge: una volta al caricamento e una volta a ogni cambio di tema.

`getComputedStyle` non va tenuto in una costante di modulo: l'oggetto restituito è vivo, ma
scattarlo di nuovo dentro `refreshTheme()` è più chiaro di fidarsi di quel dettaglio.

```ts
function readAll(): Theme {
  const root = getComputedStyle(document.documentElement);
  const read = (name: string): string => {
    const value = root.getPropertyValue(name).trim();
    if (!value) throw new Error(`theme.js: la variabile ${name} non è definita nel blocco :root di public/styles.css`);
    return value;
  };
  const countryPalette: CountryPalette = Object.freeze([read("--country-1"), read("--country-2"), read("--country-3"), read("--country-4")] as const);
  return Object.freeze({ /* … gli stessi campi di oggi, più onPrimary, stackText, heatTop, selectedRing … */ });
}

// L'oggetto che le pagine importano non cambia mai identità: cambia il suo contenuto. Così un
// modulo può scrivere `import { THEME }` in cima e leggere THEME.primary al momento del disegno
// senza sapere niente del tema.
let current: Theme = readAll();
export const THEME: Theme = new Proxy({} as Theme, { get: (_, key) => current[key as keyof Theme] });

// Rilegge il blocco :root dopo che data-theme è cambiato. Chiamata una volta per cambio di
// tema da app/theme-switch.ts, mai a ogni ridisegno.
export function refreshTheme(): void {
  current = readAll();
}
```

Se il `Proxy` dà fastidio ai tipi stretti, l'alternativa senza magia è esportare
`theme(): Theme` e cambiare le circa cento occorrenze di `THEME.` in `theme().`. **Preferire il
Proxy**: è un punto solo, commentato, e non tocca i moduli che leggono.

- [x] **Passo 2: togliere le costanti catturate al caricamento in `regioni.ts`**

`src/site/regioni.ts:18-24` scrive `const GREEN = THEME.primary, RED = THEME.negative, …`: sono
sette fotografie scattate all'import, che nessun `refreshTheme()` può aggiornare. Vanno cancellate
e le sette occorrenze sostituite con `THEME.primary`, `THEME.negative`, `THEME.accent`,
`THEME.ink`, `THEME.axisText`, `THEME.grid`, `THEME.card` al punto d'uso.

- [x] **Passo 3: cercare le altre catture**

```bash
grep -rn "= THEME\.\|{ THEME\." src/ --include=*.ts
```
Ogni riga che assegna un campo di `THEME` a una costante di modulo va trattata come sopra. Dentro
una funzione va bene: quella si rivaluta a ogni chiamata.

- [x] **Passo 4: verificare che i test dei colori restino verdi**

Run: `npm run build:site && node --test test/theme.test.ts test/contrast.test.ts`
Atteso: PASS. In particolare la seconda prova di `theme.test.ts`, che estrae i nomi delle variabili
da `public/theme.js` con `read("--…")`: se la riscrittura cambia la forma della chiamata, il
controllo smette di vedere le variabili e la prova fallisce dicendo «theme.js deve leggere le
variabili con un nome scritto per esteso».

- [x] **Passo 5: commit**

```bash
git add src/site/theme.ts src/site/regioni.ts
git commit -m "refactor(tema): i colori si possono rileggere quando il tema cambia"
```

---

### Task 4: l'interruttore a tre stati

**File:**
- Creare: `src/site/app/theme-switch.ts`
- Modificare: `src/site/app/nav.ts` (dentro `renderSiteHeader`, accanto a `.lang-toggle`)
- Modificare: `public/styles.css` (le regole di `.theme-switch`)
- Modificare: `public/i18n/en.js`
- Modificare: `scripts/i18n-keys.ts` (`appKeys()`), `site-assets.json`, `.vercelignore`

**Interfacce:**
- Consuma: `refreshTheme` da `src/site/theme.ts`, `t` da `src/site/app/i18n.ts`.
- Produce:
  - `type ThemePreference = "light" | "dark" | "system"`
  - `applyStoredTheme(): void` — legge la preferenza e scrive `data-theme` su `<html>`
  - `renderThemeSwitch(): string` — il markup dell'interruttore
  - `bindThemeSwitch(): void` — ascolta i click e `prefers-color-scheme`
  - `onThemeChange(listener: () => void): void` — chiama `refreshTheme()` e poi i listener

- [x] **Passo 1: scrivere `src/site/app/theme-switch.ts`**

Regole che il file deve rispettare, tutte già sbagliate almeno una volta in altri siti:

1. **Tre stati.** «Automatico» non è «chiaro»: è *nessuna preferenza salvata*. In quello stato la
   chiave in `localStorage` va **rimossa**, non scritta con il valore risolto, o il sito smette di
   seguire il sistema quando l'utente cambia idea alle 19.
2. **`matchMedia` resta in ascolto** e vale solo mentre la preferenza è «Automatico».
3. **`localStorage` può lanciare** (navigazione privata, cookie di terze parti bloccati): lettura e
   scrittura vanno dentro `try`/`catch`, e il ripiego è «Automatico».
4. **L'interruttore si disegna una volta.** Le schede si ridisegnano a ogni movimento del puntatore
   sopra un grafico: riscrivere il markup ruberebbe il fuoco al bottone appena premuto. Come
   `mountUnitSwitch`, dopo il primo disegno si cambiano solo le classi e `aria-pressed`.

```ts
const STORAGE_KEY = "come-siamo-messi:tema";
const PREFERENCES = ["light", "dark", "system"] as const;
export type ThemePreference = (typeof PREFERENCES)[number];

export function storedPreference(): ThemePreference {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return PREFERENCES.find(name => name === saved) ?? "system";
  } catch {
    return "system";
  }
}

export function resolvedTheme(preference: ThemePreference): "light" | "dark" {
  if (preference !== "system") return preference;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyStoredTheme(): void {
  document.documentElement.dataset["theme"] = resolvedTheme(storedPreference());
}
```

L'evento: `document.dispatchEvent(new CustomEvent("themechange"))` dopo `refreshTheme()`.
`onThemeChange(listener)` fa `document.addEventListener("themechange", listener)`.

Il markup, con le etichette in `` t`…` ``:

```ts
export function renderThemeSwitch(): string {
  const preference = storedPreference();
  const button = (value: ThemePreference, label: string): string =>
    `<button type="button" data-theme-choice="${value}" aria-pressed="${String(preference === value)}">${label}</button>`;
  return `<div class="theme-switch" role="group" aria-label="${t`Aspetto della pagina`}">
    ${button("light", t`Chiaro`)}${button("dark", t`Scuro`)}${button("system", t`Automatico`)}
  </div>`;
}
```

«Automatico» e non «Sistema»: la pagina parla a chi non è del mestiere, e «come il sistema» è
gergo. Sotto i 480 px i tre bottoni restano tre, con altezza 44 px: non diventano un menu a
tendina, che aggiungerebbe un tocco a una scelta che si fa in un tocco.

- [x] **Passo 2: agganciarlo all'intestazione**

In `renderSiteHeader` (`src/site/app/nav.ts`, intorno alla riga 186 dove nasce `.lang-toggle`),
l'interruttore va **accanto** al selettore di lingua, dentro lo stesso contenitore: sono le due
scelte che riguardano come si legge la pagina, non che cosa dice. `renderSiteHeader` riscrive
l'intestazione per intero, quindi non serve nessuna copia statica nelle 27 pagine e
`test/static-nav.test.ts`, che confronta solo i link di `NAV_LINKS`, non cambia.

- [x] **Passo 3: le regole CSS**

`.theme-switch` riusa la forma di `.unit-switch` e `.lang-toggle`: pastiglia (`--radius-pill`),
contorno `--line-strong`, bottone attivo con fondo `--primary` e testo `--on-primary`. Bersagli di
almeno 44 px.

- [x] **Passo 4: le traduzioni**

```bash
node scripts/i18n-keys.ts --missing
```
Aggiungere in `public/i18n/en.js`: `"Aspetto della pagina"` → `"Page appearance"`, `"Chiaro"` →
`"Light"`, `"Scuro"` → `"Dark"`, `"Automatico"` → `"Automatic"`. Aggiungere
`src/site/app/theme-switch.ts` all'elenco di `appKeys()` in `scripts/i18n-keys.ts` **solo se** il
modulo non è già coperto (`appKeys()` copre `app.ts` e i moduli sotto `app/`: verificare).

- [x] **Passo 5: `site-assets.json` e `.vercelignore`**

`public/app/theme-switch.js` va aggiunto a `site-assets.json`, e `.vercelignore` va tenuto
allineato. Senza questa riga la pagina risponde 404 in produzione.

- [x] **Passo 6: far girare i test**

Run: `npm run build:site && node --test test/i18n.test.ts test/site-assets.test.ts test/static-nav.test.ts`
Atteso: PASS.

- [x] **Passo 7: commit**

```bash
git add src/site/app/theme-switch.ts src/site/app/nav.ts public/styles.css public/i18n/en.js scripts/i18n-keys.ts site-assets.json .vercelignore
git commit -m "feat(tema): interruttore chiaro, scuro e automatico nell'intestazione"
```

---

### Task 5: le pagine si ridisegnano quando il tema cambia

**File:**
- Modificare: `src/site/app.ts` (estrarre `repaintPage`)
- Modificare: `src/site/app/charts.ts` (i colori del testo dentro i riempimenti)
- Modificare: `src/site/europe.ts`, `src/site/redditi.ts`, `src/site/come-va.ts`, `src/site/regioni.ts`

**Interfacce:**
- Consuma: `onThemeChange` dal compito 4, `refreshTheme` dal compito 3, `THEME.onPrimary`,
  `THEME.stackText`, `THEME.heatTop`, `THEME.selectedRing` dal compito 2.
- Produce: `repaintPage(context: AppContext): void` in `src/site/app.ts`.

- [x] **Passo 1: estrarre `repaintPage` da `app.ts`**

Il gestore di `elements.valueModeSwitch` (`src/site/app.ts:187-210`) contiene già l'elenco di
tutto ciò che una pagina deve ridisegnare. Va estratto tale e quale in una funzione, e il gestore
la chiama dopo `rebuildDisplaySeries(context)`. La funzione ridisegna anche ciò che il cambio di
valuta non tocca ma il cambio di tema sì: `renderTaxReceipt`, `renderCatalog` / `renderAtlas`,
`renderExecutionSummary`, `renderWealthPlacement`.

```ts
document.addEventListener("themechange", () => {
  repaintPage(context);
});
```

- [x] **Passo 2: togliere da `charts.ts` le scelte chiaro/scuro scritte a mano**

Tre righe decidono il colore di un testo guardando l'indice o la posizione, non il tema:

- `src/site/app/charts.ts:614` — `color: index % STACK_COLORS.length === 2 ? THEME.ink : THEME.white`
  diventa una lettura da `THEME.stackText[index % STACK_COLORS.length]`.
- `src/site/app/charts.ts:717` — `color: inside ? THEME.white : THEME.ink` diventa
  `color: inside ? THEME.onPrimary : THEME.ink`.
- `src/site/app/charts.ts:264` — `borderColor: THEME.white` sul punto selezionato è «il fondo del
  grafico», e diventa `THEME.selectedRing`.

`src/site/app/charts.ts:608` (`item.key === selectedKey ? THEME.white : THEME.onDarkBorder`) sta
sopra un pannello scuro e **non** va toccato.

- [x] **Passo 3: iscrivere le pagine con un modulo proprio**

`europe.ts`, `redditi.ts`, `come-va.ts` e `regioni.ts` hanno una loro funzione di disegno chiamata
al montaggio. Ciascuna aggiunge:

```ts
document.addEventListener("themechange", () => {
  render();   // il nome vero della funzione di disegno della pagina
});
```

`come-va.ts` viene caricato anche in Node (`test/come-va.test.ts` ne prende le funzioni pure sui
governi): l'iscrizione va dentro il ramo che già controlla `typeof document !== "undefined"`.

- [x] **Passo 4: provarlo nel browser**

```bash
npm start
```
Su `/` premere «Scuro»: pagina e grafici cambiano insieme, la selezione dell'anno e il pannello di
dettaglio aperto restano dove sono. Ripetere su `/europa`, `/redditi`, `/lavoro`, `/regioni`.

- [x] **Passo 5: `npm run check`**

Run: `npm run check`
Atteso: verde.

- [x] **Passo 6: commit**

```bash
git add src/site/app.ts src/site/app/charts.ts src/site/europe.ts src/site/redditi.ts src/site/come-va.ts src/site/regioni.ts
git commit -m "feat(tema): pagine e grafici si ridisegnano al cambio di tema"
```

---

### Task 6: le 27 pagine, senza lampo

**File:**
- Modificare: `public/*.html` (14), `public/en/*.html` (13)
- Nessun file nuovo: il `?v=` si alza con il comando di una riga del passo 3, che è bastato

- [x] **Passo 1: lo script in linea nel `<head>`**

Va **prima** dei `<link rel="stylesheet">`, o la pagina si disegna chiara e poi diventa scura: un
lampo bianco in faccia a chi legge al buio. È l'unico script in linea del sito e resta minuscolo.

```html
<script>try{var p=localStorage.getItem("come-siamo-messi:tema");document.documentElement.dataset.theme=p==="light"||p==="dark"?p:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")}catch(e){}</script>
```

La chiave `"come-siamo-messi:tema"` è la stessa di `theme-switch.ts`: se cambia in un posto va
cambiata nell'altro, e il compito 7 aggiunge il test che lo verifica.

- [x] **Passo 2: `<meta name="theme-color">` nei due temi**

Oggi ogni pagina ha `<meta name="theme-color" content="#0066cc">`. Diventano due righe con
`media`, così la barra del browser segue il tema:

```html
<meta name="theme-color" content="#0066cc" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#1a1a1a" media="(prefers-color-scheme: dark)">
```

Sono valori scritti a mano in HTML, non in un modulo JavaScript: `test/theme.test.ts` guarda solo
`public/*.js` e `public/styles.css`, quindi non li vede. Vanno elencati in
`docs/design-system-italia.md` fra le deroghe, perché sono l'unico posto in cui una tinta è
ricopiata invece che richiamata.

- [x] **Passo 3: alzare `?v=` in tutte le pagine**

Da `v=167` a `v=168`, con un comando solo, non a mano su 27 file:

```bash
node -e "const fs=require('fs'),g=p=>fs.readdirSync(p).filter(f=>f.endsWith('.html')).map(f=>p+'/'+f);for(const f of [...g('public'),...g('public/en')]){fs.writeFileSync(f,fs.readFileSync(f,'utf8').split('v=167').join('v=168'))}"
```

- [x] **Passo 4: verificare che nessuna pagina sia rimasta indietro**

```bash
grep -l "v=167" public/*.html public/en/*.html ; grep -L "come-siamo-messi:tema" public/*.html public/en/*.html
```
Atteso: nessuna riga in uscita da entrambi.

- [x] **Passo 5: commit**

```bash
git add public/*.html public/en/*.html
git commit -m "feat(tema): le pagine scelgono il tema prima di disegnarsi"
```

---

### Task 7: il test che tiene insieme HTML e modulo

**File:**
- Modificare: `test/contrast.test.ts` (o creare `test/theme-switch.test.ts`)

- [x] **Passo 1: scrivere la prova**

Tre cose che si rompono in silenzio:

```ts
void test("ogni pagina sceglie il tema prima di caricare il foglio di stile", async () => {
  for (const page of await htmlPages()) {
    const html = await readText(page);
    const script = html.indexOf("come-siamo-messi:tema");
    const stylesheet = html.indexOf('rel="stylesheet"');
    assert.ok(script >= 0, `${page} non sceglie il tema: al buio lampeggia bianca`);
    assert.ok(script < stylesheet, `${page} sceglie il tema dopo il foglio di stile: la pagina si disegna chiara e poi cambia`);
  }
});

void test("la chiave del tema è la stessa nell'HTML e nel modulo", async () => {
  const module = await readText("public/app/theme-switch.js");
  assert.ok(module.includes("come-siamo-messi:tema"), "theme-switch.js usa una chiave diversa da quella scritta nelle pagine");
});
```

- [x] **Passo 2: farla girare**

Run: `npm run build:site && node --test test/contrast.test.ts`
Atteso: PASS.

- [x] **Passo 3: commit**

```bash
git add test/
git commit -m "test(tema): la scelta del tema arriva prima del foglio di stile in ogni pagina"
```

---

### Task 8: la verifica visiva e la documentazione

**File:**
- Modificare: `docs/design-system-italia.md`, `README.md`, `AGENTS.md`

- [x] **Passo 1: guardare le pagine**

Tredici pagine × 390 / 820 / 1280 px × italiano e inglese × tre stati. Ciò che si cerca:

- nessuno sbordo orizzontale e nessuna etichetta tagliata;
- nessuna scritta che sparisce (il caso tipico: un testo lasciato con un colore fisso su un fondo
  che è cambiato);
- l'alone dietro il nome dei governi (`--band-halo`) leggibile anche al buio;
- le tendine native dei `select` scure (è quello che fa `color-scheme: dark`);
- il fuoco visibile su ogni bottone, anche sul bottone primario: l'anello ha
  `--focus-offset: 2px`, quindi si misura contro il fondo della pagina, non contro il bottone;
- la fascia tricolore e il marchio identici nei due temi.

- [x] **Passo 2: scrivere la deroga in `docs/design-system-italia.md`**

Nella sezione «Le deroghe, tutte dichiarate» va una voce nuova: *Designers Italia non pubblica una
tavolozza scura*, quindi il tema scuro è del portale; è costruito con i soli passi ufficiali; la
tabella dei ruoli con i rapporti misurati; e le due decisioni che cambiano famiglia — l'accento che
passa dal teal al seagreen e le quattro tinte dei paesi rischiarate — con il perché misurato.

- [x] **Passo 3: una riga in `README.md` e in `AGENTS.md`**

`README.md`: il sito ha due temi, la preferenza sta nel browser di chi legge, «Automatico» segue il
sistema. `AGENTS.md`, nella lista «Aggiungere una pagina»: la verifica visiva è nei due temi.

- [x] **Passo 4: `npm run check` e push**

```bash
npm run check
git add docs/design-system-italia.md README.md AGENTS.md
git commit -m "docs(tema): il tema scuro come deroga dichiarata, con i rapporti misurati"
git push -u origin claude/dark-mode-feature-eb3d01
```

- [ ] **Passo 5: aprire la PR** (l'unico passo che resta: si apre da qui)

```bash
gh pr create --base main --title "feat(tema): tema scuro progettato sui token .italia" --body "…"
```

---

## Autoverifica del piano

**Copertura della spec (issue #11).**

| Richiesta dell'issue | Dove |
|---|---|
| Non invertire: passi scelti e rimisurati | Task 1 (il metro), Task 2 (la tavolozza), tabella «La tavolozza scura» |
| Il primario cambia passo, deciso una volta e scritto | Task 2, `--primary: blue-67`, con i tre rapporti |
| Riusare `--surface-dark`, non duplicarla | Vincoli globali e commento del blocco scuro |
| I grafici hanno già il ramo scuro: estenderlo | Vincoli globali (`--on-dark-*` immutati), Task 5 passo 2 |
| `theme.ts` legge una volta sola: è il cambiamento più grosso | Task 3 |
| Tre stati, non due | Task 4 passo 1, regola 1 |
| Fascia tricolore e marchio invariati | Vincoli globali, commento del blocco scuro |
| Contrasti WCAG 2.1 su ogni coppia | Task 1 passo 3, Task 2 passo 4 |
| Verifica visiva 390/820/1280, IT ed EN, nei tre stati | Task 8 passo 1 |

**Nomi usati in più compiti, controllati:** `refreshTheme` (3→4), `onThemeChange` (4→5),
`applyStoredTheme` (4→6), `repaintPage` (5), `--on-primary` / `--stack-*-text` / `--heat-top` /
`--selected-ring` (2→5), `readThemeDeclarations` / `ratioBetween` / `colorDistance` (1→2),
`"come-siamo-messi:tema"` (4→6→7).

**Domanda aperta, da decidere misurando in pagina (Task 8 passo 1):** l'anello del fuoco sul
bottone primario. Nel tema chiaro `--focus` (gray-10) contro `--primary` (blue-40) fa 3,13:1; nel
tema scuro `--focus` (gray-96) contro `--primary` (blue-67) fa 2,25:1. Con `--focus-offset: 2px`
l'anello non tocca il bottone e si misura contro `--card` (13,88:1) o `--paper` (15,96:1), quindi
la soglia è rispettata. Se in pagina si trova un componente con `outline-offset: 0`, a quel
componente va dato l'offset, non a `--focus` un colore diverso.
