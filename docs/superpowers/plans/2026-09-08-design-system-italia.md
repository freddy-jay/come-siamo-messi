# Adozione del design system .italia — piano di implementazione

**Data:** 2026-09-08 · **Ramo:** `claude/italian-design-guidelines-3dcace`

Questo piano è scritto per agenti che non hanno seguito la discussione. Tutto ciò che serve per
eseguirlo è qui dentro, più tre file da leggere prima di toccare qualsiasi cosa:

- `docs/design-system-italia.md` — trascrizione delle regole e dei token ufficiali di Designers
  Italia. È la fonte quando questo piano dice «il sistema dice che…».
- `AGENTS.md` — la filosofia del portale. Vince sul design system dove i due confliggono.
- `CLAUDE.md` — comandi, pipeline, architettura.

Il blocco `:root` finito, pronto da incollare, sta in
`C:/Users/feder/AppData/Local/Temp/claude/C--Users-feder-Developer-come-siamo-messi--claude-worktrees-italian-design-guidelines-3dcace/06a7ae27-c3bb-49a0-94ce-baeb1ef77f8a/w2-root-finale.css`.
Lo script che ricalcola i contrasti sta accanto, `w2-contrast-finale.mjs`; il suo output è
l'appendice A di questo piano. **I numeri nei commenti del CSS si copiano da quell'output, non si
ribattono a mano.**

---

## 0. Prima di leggere: la numerazione delle righe è cambiata, e la fase 1 è già fatta

**Due commit sono già nel ramo:** «feat(font): auto-ospita Titillium Web e Roboto Mono in
public/fonts/» e «feat(design): Titillium Web e Roboto Mono, pesi allineati ai file veri». Hanno
eseguito la fase 1 per intero e due pezzi che il piano assegnava ad altre fasi. **Gli hash non si
citano**: questo ramo è già stato rebasato una volta durante la stesura delle correzioni, e i sette
caratteri cambiano; valgono i soggetti dei commit. Chi legge il piano dall'inizio deve sapere che
questo lavoro è già fatto, o lo rifà:

- **Fatto:** i 12 `.woff2` e le 2 licenze in `public/fonts/` (14 file), le righe di
  `site-assets.json` e `.vercelignore`, `".woff2": "font/woff2"` in `server.ts`, i 12 `@font-face`
  in `public/styles.css` (righe **132-143**), `--font-sans` su Titillium Web, `--font-display` come
  suo alias, `--font-mono` con Roboto Mono, i due `<link rel="preload">` in ogni pagina.
- **Fatto, e apparteneva alla fase 3:** tutti i **77** `font-weight: 800|900` di `styles.css` sono
  già scesi a **700** (verificato: `grep -c 'font-weight: *800' public/styles.css` → 0, idem per
  900). Vedi la sezione 4.5, che ora è un consuntivo, non una cosa da fare. **Nei moduli TypeScript
  no:** gli 8 `fontWeight: 800` di ECharts sono ancora lì, e restano alla fase 5.
- **Fatto a metà, e va corretto:** `<meta name="theme-color">` è in tutte e 27 le pagine ma con
  il valore **`#164f36`**, il verde di oggi. La sezione 7.4 lo vuole uguale a `--paper`
  (`#f5f5f5`): la riga va **riscritta**, non aggiunta, e la correzione appartiene alla fase 7 —
  meglio ancora, allo stesso commit in cui il primario diventa blu.
- **Fatto, e cambia la fase 11:** `?v=` è già passato da 136 a **137** in tutte e 75 le occorrenze.
  La fase 11 bumpa quindi **137 → 138**.
- **Deciso dopo, e cambia la FORMA del `:root` (non i valori):** il commit
  «feat(design): i token ufficiali arrivano dal file, non dalla trascrizione» ha vendorizzato
  `public/vendor/tokens-italia.css` (design-tokens-italia 1.3.3, 299 custom property, 27,7 KB) e
  stabilisce che il `:root` del sito **non scriva più gli esadecimali del sistema ma li richiami
  con `var(--it-color-…)`**. Il blocco consegnato in `w2-root-finale.css` scrive gli esadecimali e
  mette il nome ufficiale nel commento: **i valori coincidono** (sono gli stessi passi, verificati
  contro quel file), cambia la forma. Chi esegue la fase 2 deve scegliere una delle due e dirlo, e
  se sceglie `var(--it-color-…)` deve anche: caricare `/vendor/tokens-italia.css` **prima** di
  `styles.css` in tutte e 27 le pagine, aggiungerlo a `site-assets.json` e a `.vercelignore`, e
  verificare che `read()` di `theme.ts` continui a funzionare (usa `getComputedStyle`, che risolve
  la catena `var()`, quindi sì). `test/theme.test.ts` non guarda `public/vendor/`: gli esadecimali
  del file vendorizzato non contano come tinte ripetute. **Le quattro deroghe del portale**
  (bandiera, marchio, tavolozza dei paesi, `--backdrop`) restano esadecimali comunque: non hanno un
  token ufficiale da richiamare.

**Conseguenza sui numeri di riga.** `public/styles.css` è passato da **1878** a **1902** righe.

| File | Regola di conversione dal numero scritto nel piano a quello di oggi |
|---|---|
| `public/styles.css` | riga ≤ 131: invariata. Riga ≥ 132: **+24** (verificato riga per riga con un allineamento LCS fra la versione a 1878 righe e quella a 1902) |
| le 27 pagine `.html` | fino alla riga del `<link rel="stylesheet" href="/styles.css…">` esclusa: **+1** (il `<meta name="theme-color">`, inserito subito dopo il viewport). Da quella riga in giù: **+3** (anche i due `<link rel="preload">`). Per contenuto e non per numero, perché il `<head>` non ha la stessa lunghezza in tutte le pagine |
| ogni file `src/site/**/*.ts` e `test/*.ts` | **spostati anche loro, e non dal commit dei font**: sezione 0-bis |

Le tabelle e gli elenchi **riscritti dopo la verifica avversaria** — la 2-bis-rgba, la 4.5, i sei
selettori dei titoli della fase 6, le esenzioni della 9.1, i `max-width` della 9.2 e i punti della
12.1 — sono **già nella numerazione di oggi** e lo dichiarano. Tutto il resto del piano è nella
numerazione precedente: applicare la tabella qui sopra. Controllo rapido prima di toccare una riga:
il contenuto deve corrispondere a quello descritto, e `sed -n 'Np' public/styles.css` lo dice in un
secondo.

### 0-bis. Anche i numeri di riga del TypeScript sono spostati

Il ramo è stato **rebasato** durante la stesura di queste correzioni. I commit
«style: italiano con gli accenti veri, codice morto via, documentazione che dice il vero»,
«refactor(qualita'): guardie che guardano davvero, CI, e una sola dichiarazione per ECharts» e
«fix(ci): la CI passa, e il deploy installa solo cio' che gli serve» hanno riscritto i moduli:
`escape()` è diventato `escapeHtml()`, i tipi di ECharts sono stati raccolti in un modulo nuovo
(`src/site/echarts.ts`) e righe morte sono sparite. **Tutti i numeri di riga TypeScript scritti nel
piano precedono quel rebase**, e lo scarto non è costante: vanno riletti.

Qui sotto sono già ricontrollati i **soli anchor su cui poggiano le 23 correzioni**. Per il resto,
la stringa citata nel piano è ancora quella giusta: si trova con un `grep`, non con un `sed -n`.

| Anchor | Riga nel piano | Riga oggi |
|---|---|---|
| `charts.ts` tooltip della serie storica | 494 | **307** (il fondo scuro a **320**) |
| `charts.ts` tooltip della barra a tasselli | 740 | **573** (il fondo scuro a **582**) |
| `charts.ts` tooltip disattivato | 850 | **690** |
| `charts.ts` `axisPointer` con `italyRed` | 497 | **310** |
| `charts.ts` `selected`, ramo scuro / chiaro | 442 / 450 | **255 / 263** (`const palette` a **248**) |
| `charts.ts` barra selezionata della classifica | 867 | **707** |
| `charts.ts` binario della classifica (`borderRadius: 999`) | 857 | **697** |
| `charts.ts` raggi dei tasselli (18) | 764 | **601** |
| `charts.ts` regola del testo sul terzo tassello | 768 | **605** |
| `charts.ts` `STACK_COLORS` | 697 | **530** |
| `home.ts` tooltip del sankey | 637 | **559** (il fondo scuro a **562**) |
| `home.ts` nodo centrale / scatola dell'etichetta | 576 / 585 | **498 / 507** (`borderRadius: 12` a **509**) |
| `home.ts` nodo «Da finanziare» / bordo del nodo scelto | 518 / 565 | **439 / 487** |
| `home.ts` le tre stringhe maiuscole | 635-636 | **557-558** |
| `home.ts` i tre `fontWeight: 800` | 582 / 592 / 625 | **504 / 514 / 547** |
| `home.ts` etichetta del nodo (`position: left/right`) | 553 | **475** |
| `home.ts` CTA «Vedi il flusso completo» / «Vedi dettaglio» | 309 / 344 | **311 / 346** |
| `home.ts` render con `dark: true` | 1121 | **1049** |
| `debt.ts` render con `dark: true` | 128 | **150** |
| `europe.ts` `mountEuropeComparison` | 266 | **101** |
| `europe.ts` `<h3 data-heading>` (la Classifica) | 380 | **215** |
| `europe.ts` «Come leggere il confronto» | 865 | **701** |
| `europe.ts` costante `tooltip` | 638 | **474** (i due spread a **495** e **599**) |
| `europe.ts` CTA classifica / valori storici | 385, 505 / 400 | **220, 341 / 235** |
| `europe.ts` `--chip` inline (legenda / tabella) | 578 / 608 | **414 / 444** |
| `europe.ts` `markLine` UE-27 / i due raggi da 3 | 711 / 720, 744 | **547 / 556, 580** |
| `europe.ts` i due `fontWeight: 800` | 684 / 686 | **520 / 522** |
| `europe.ts` riga `is-italy` della classifica | 563 | **399** |
| `come-va.ts` `tooltipBase` | 668 | **454** (i tre spread a **602**, **667**, **891**) |
| `come-va.ts` `dark: theme.greenDark` | 428 | **214** (`ink` a **213**, `pointer` a **215**) |
| `come-va.ts` `BAND_FONT` e i due Arial | 436 / 581, 814 | **222 / 367, 600** |
| `come-va.ts` governo selezionato (`selected ? 800 : 700`) | 560 | **346** |
| `come-va.ts` CTA «Leggi tutti i valori» | 756 / 1039 | **542 / 834** |
| `come-va.ts` `--chip` inline | 1072 | **867** |
| `regioni.ts` `tooltipStyle` | 538 | **320** (i tre spread a **368**, **616**, **754**) |
| `regioni.ts` `axisPointer` con `INK` | 835 | **618** |
| `regioni.ts` costanti `RED` / `TEAL` / `DARK` | 39 / 40 / 44 | **19 / 20 / 24** |
| `regioni.ts` raggi `[0,4,4,0]` | 637 / 1024 | **419 / 806** |
| `regioni.ts` i due `fontWeight: 800` | 714 / 1040 | **496 / 822** |
| `en.ts` chiavi maiuscole da cancellare | 53, 1418, 1419 | **53, 1433, 1434** |
| `en.ts` chiavi in sentence case già presenti | 42, 43, 52 | **invariate** |
| `nav.ts` i due `<h4>` | 245 / 265 | **invariate** |
| `tax-receipt.ts` i quattro `<h4>` | 170/175/180/185 | **invariate** |
| `theme.ts` `greenDark` / `limeArea` / `card` | 61, 126 / 86, 157 / 119 | **invariate** |
| `catalog.ts` CTA dei metadati | 230 | **invariata** |

**Una correzione strutturale alla 5.2.6.** I tipi da estendere non sono più cinque: il rebase ha
raccolto i tipi di ECharts in `src/site/echarts.ts`, dove `EChartsTooltip` è **uno solo** (righe
**149-159**) con `show`, `trigger`, `triggerOn`, `confine`, `axisPointer`, `backgroundColor`,
`borderWidth`, `textStyle`, `formatter`: mancano `borderColor`, `borderRadius`, `padding` ed
`extraCssText`, che vanno aggiunti **lì, una volta sola**. `EChartsTextStyle` (righe 33-39) **ha già
`fontFamily`**: non si tocca. Oggi solo `regioni.ts` importa quel tipo; negli altri quattro moduli
l'oggetto `tooltip` è un letterale inline e il tipo arriva dall'option che lo contiene. Il controllo
giusto è `npm run typecheck`, non un grep.

---

## 1. Che cosa si fa e che cosa resta

### Che cosa si fa

Il portale adotta il design system .italia (Designers Italia): colore primario Blu Italia,
carattere Titillium Web con Roboto Mono per i numeri, la scala tipografica, i raggi, le ombre, il
fuoco, la scala delle spaziature e la griglia del sistema. Il verde `#164f36` sparisce come colore
di identità; il lime `#c9f06a` e il verde scuro `#0b3524` spariscono come idioma delle schede
scure. Tutti i valori nuovi vengono da token ufficiali, dichiarati riga per riga nel `:root`.

Il portale **non è un servizio pubblico**: non sta su un dominio `.gov.it`, non è di una pubblica
amministrazione, quindi nessuna di queste regole lo obbliga. L'adozione è una scelta di stile,
richiesta stretta. Dove il portale devia, la deviazione è dichiarata nel commento del token, non
lasciata scoprire.

### Che cosa resta — vincoli dell'utente, non negoziabili

| # | Vincolo | Come si rispetta qui |
|---|---|---|
| a | **La fascia tricolore `body::before` resta in cima a ogni pagina con i suoi colori bandiera.** Il segmento rosso oggi usa `var(--italy-red)`: va sganciato con un esadecimale bandiera a sé, perché `--italy-red` diventa il rosso di sistema. | Tre token nuovi `--flag-green` / `--flag-white` / `--flag-red` con **i valori di oggi** (`#16834d`, `var(--white)`, `#b64b3e`): a schermo non cambia nulla, il rosso non segue più il rosso di sistema. L'unificazione sulla terna canonica è una domanda aperta (decisione 6), non una decisione presa. |
| b | **Il segno `.brand-mark` resta, la sua scatola prende il primario.** | Le tre barrette (altezze 8 / 14 / 19 px, cioè un istogramma crescente in tricolore) restano identiche, tokenizzate come `--mark-green` / `--mark-white` / `--mark-red` con i valori di oggi. Cambia solo `background: var(--green)` → `var(--primary)` e resta `border-radius: 8px` (`--radius-mark`). Nessuna piastra chiara, nessuna barretta cancellata. |
| c | **La barra di navigazione a gruppi con le tendine e l'hamburger resta com'è nella struttura e nel comportamento: cambiano solo i suoi token.** | Le `@media` della navigazione restano a `max-width: 1020px`. Il piano scriveva `styles.css:909-930`: il blocco `@media (max-width: 1020px)` della navigazione stava alle righe **898-917** e oggi, dopo il commit dei font, sta alle righe **922-941** (sezione 0). Il rimappaggio della griglia (decisione 18) tocca 760 → 768, 900 → 992, 1050 → 1200 e i contenitori, **non** la soglia dell'hamburger. Nessun cambio di markup nell'header. |
| d | **Niente CDN: i font sono già scaricati e vanno in `public/fonts/`.** | Dodici `.woff2` da `C:/Users/feder/AppData/Local/Temp/claude/di-fonts/`, auto-ospitati. È anche un vincolo dei test: cinque test verificano l'hostname di ogni URL `https://` delle pagine, e `fonts.googleapis.com` li farebbe fallire. Sezione 8. |
| e | **Il portale non è un servizio pubblico; l'adozione è una scelta di stile, ma con aderenza stretta.** | Ogni deviazione è dichiarata nel commento del token e ripetuta nella decisione corrispondente. |

### Che cosa non si fa

- Non si installa Playwright (`package.json` non lo ha; `CLAUDE.md` dice «no npm packages beyond
  Node itself»). Gli screenshot del marchio si fanno con `npx` una tantum, sezione 7.
- Non si aggiunge un `.gitattributes` e non si rinormalizzano gli a-capo del repository: i 73 file
  rossi su `format:check` e i 133 errori di lint sono cause ambientali precedenti, estranee al
  restyling (fase 0).
- Non si tocca `public/vendor/echarts.min.js`: la sua tavolozza interna non viene mai usata,
  perché ogni serie del sito imposta il proprio colore.

---

## 2. Le 22 decisioni

Una riga per decisione, con i valori. Il ragionamento completo sta nella sezione che segue ogni
tema; i contrasti stanno nell'appendice A.

**1. Nomi dei token.** Si rinomina in nomi semantici: `--green` → `--primary`, `--green-dark` →
`--surface-dark` (superficie) **più** `--primary-strong` (i due punti in cui era testo scuro su
fondo chiaro), `--green-mid` → `--stack-2`, `--lime` → `--on-dark-accent`. Il motivo è il numero di
call site: `--green` ne ha 136 nel CSS e 4 in TypeScript, e un nome che dice «verde» su un valore
blu è una bugia ripetuta 140 volte. La regola dei nomi greppabili resta soddisfatta perché ogni
ruolo mantiene un token proprio che aliasa la tinta (`--employed: var(--primary)`,
`--italy-blue: var(--primary)`): un `grep --employed` continua a trovare una riga sola.

**2. Collisione Italia azzurra.** L'Italia **resta il primario** e si distingue per spessore della
linea, marcatore, etichetta diretta e (novità) un bordo sinistro di 4px sulla sua riga nelle
tabelle di confronto; dentro l'area di disegno nessun altro elemento usa il primario. Un solo
grigio per tutto ciò che non è un paese: **`--aggregate-grey: #525252` (gray-32)**, con
`--bar-grey` e `--baseline` come alias. **Era gray-45 `#737373`**: reggeva l'etichetta «UE-27» solo
su `--card` (4,74:1) e scendeva a 4,35:1 su `--paper` e 4,01:1 su `--surface-track`; gray-32 sta a
7,81 / 7,17 / 7,25 / 6,61 sulle quattro superfici chiare. Il bordo sinistro di 4px è prodotto dalla
**fase 4** con la regola `.europe-table tr.is-italy { border-left: 4px solid var(--primary); }` e il
fondo di riga `--row-italy` (blue-87): righe nuove nella tabella 2-bis. Validatore con gray-45: 4
PASS su 5 controlli, unico FAIL il Chroma floor del grigio, che è grigio per scelta; **con gray-32
va rieseguito** (il controllo Lightness band dipende dalla chiarezza del grigio) e il ripiego è
scritto nella sezione 5.5. Esito testuale completo nella sezione 5.

**3. `--inactive` su /lavoro.** `#3f6fb5` → **teal-32 `#089994`** (`--accent`). Non è un blu, non è
un rosso, non è un colore di stato; 3,50:1 sul fondo scheda, sopra il pavimento di 3:1 che vale per
la linea e per il trattino di legenda (verificato: `come-va.ts:753` e `:907` colorano l'`<i>`, e
`styles.css:1444` lo disegna con `border-top: 3px solid currentColor` — il nome accanto resta in
`--muted`). Terna `blue-40 / red-50 / teal-32`: **ALL CHECKS PASS** al validatore. Scartato il viola
`#76388d` perché è esattamente `--country-1`: due token, stesso valore, due significati.

**4. Previsioni.** L'arancio sparisce: nel sistema l'arancio è **allerta**, e una previsione non è
un'allerta. La parte proiettata resta la stessa serie un gradino più chiaro —
`--forecast: var(--primary-mid)` (blue-57, 3,27:1) per punto e tratteggio,
`--forecast-label: var(--primary-active)` (blue-20) per la scritta «Previsione», 11,26:1 sopra la
propria fascia — e si riconosce dal tratteggio già presente in `charts.ts:540`. L'unica allerta vera
del sito, `.atlas-limit` (`styles.css:802` nella numerazione di oggi, **senza `b`**: il piano
scriveva `.atlas-limit b`, che non esiste), passa a `--warning-ink` (orange-20).

**5. Pannelli scuri.** Un solo fondo scuro: `--surface-dark: #17324d` (slate-20,
`color-background-emphasis`) per `.history-panel`, `.analysis-card-dark`, `.income-result-card`,
`.connections-section`, `.method-section`, il footer, `.topic-featured`, `.connection-card.featured`
e il nodo centrale del sankey. Accento sopra: `--on-dark-accent: var(--primary-light)` = blue-77
`#94c4f5`, 7,17:1. Tre livelli di testo: `--on-dark` bianco 13,13:1, `--on-dark-soft` slate-85
9,38:1, `--on-dark-muted` slate-78 7,74:1 — sostituiscono le **58** `rgba(255,255,255,.x)` sparse nel
file, su **32 valori di alfa distinti** (da `.035` a `.88`). Conteggio vero, misurato: fuori dal
blocco `:root` ci sono **93** `rgba()` (58 bianche più 35 colorate) e **58** esadecimali, cioè
**151 siti**; il piano diceva «~25» e il verificatore «94 / 36 / 30 alfa» (la differenza di 1 è
l'occorrenza `rgba()` scritta nel commento di testa del file, che il `sed` del cancello non taglia).
La mappatura riga per riga di tutti e 151 sta nella sezione **2-bis-rgba**.
**Niente blue-20 come fondo** (sarebbe primario su fondo scuro saturo del primario, che il sistema
vieta) e niente teal: slate-20 sta nella famiglia **Neutri** del documento (sezione 5, «Slate,
freddo, per testo secondario e bordi»), quindi non è un fondo saturo e un gradino chiaro della
scala primaria ci sta senza deroghe — mentre il teal sarebbe la scelta che una deroga la
richiederebbe («consigliato solo su fondi saturi»). Controprova misurata: teal-60 `#52e0db` darebbe
8,15:1, più di blue-77, ma introdurrebbe una terza famiglia cromatica.

**6. Rosso.** `--negative: #cc334d` (red-50, 5,06:1) per il saldo negativo, la voce «non coperto» e
la serie disoccupati; `--negative-ink: #992639` (red-37, 7,80:1) per il negativo scritto a parole — **passo ufficiale**,
`tokens-italia.css` riga 60, ora trascritto in `docs/design-system-italia.md` riga 139 insieme agli
altri 21 passi di red, emerald e orange che mancavano (il verificatore lo dava per estraneo perché
la trascrizione ne riportava 3 su 10 per quelle tre famiglie);
`--error-ink: #661a26` (red-25) per i messaggi di errore del modulo e per `.status.limited`, ed è
anche il fondo del `.toast` con il bianco sopra a 12,06:1. **Selezione e cursore escono dal rosso**
e passano al neutro: `--selected: var(--focus)` = gray-10, `--pointer: rgba(26,26,26,.55)`, con
`--selected-inverse` e `--pointer-inverse` (bianco) letti dal ramo `dark: true` di
`charts.ts:435-443`, dove gray-10 su slate-20 darebbe 1,33:1 e il segnale sparirebbe.
**Veicolo non cromatico obbligatorio:** il segno meno e la parola («disavanzo», «Da finanziare»,
«non coperto») stanno sempre accanto al valore, il rosso è rinforzo (WCAG 1.4.1). Bandiera e
marchio restano ai valori di oggi, sganciati (vincoli a e b).
*Domanda aperta per l'utente:* unificare fascia e marchio sulla terna canonica della bandiera
italiana — `--flag-green: #008c45`, `--flag-white: #f4f5f0`, `--flag-red: #cd212a`, con
`.brand-mark i` che legge gli stessi tre token. Sono tre righe; cambia leggermente la tinta della
fascia e del marchio, quindi non si fa senza il suo sì.

**7. Colori di sistema fuori da `:root`.** Nove tinte oggi scritte inline entrano in `:root` come
token, con il testo scuro della stessa famiglia sopra il fondo `-87`/`-96` (mai `--muted` né
`--ink-secondary` su questi fondi). Tabella completa nella sezione 2-bis qui sotto.

**8. Neutri.** `--paper: #f5f5f5` (gray-96), `--card: #ffffff`, `--surface-soft: #f2f7fc` (blue-97,
assorbe cinque superfici verdine), `--surface-track: #ebeced` (slate-93), `--ink: #1a1a1a`
(gray-10), `--muted: #455b71` (**slate-36**, non slate-44). Deviazione dichiarata: il token
semantico del sistema per `color-text-muted` è slate-44, che però dà 4,75:1 su `--paper` e
**4,38:1** su `--surface-track`, sotto soglia, e `--muted` regge circa 140 dichiarazioni quasi tutte
sotto i 14px. Si aggiungono `--line-strong` slate-44 (5,18:1) per i bordi dei componenti
interattivi (WCAG 1.4.11) e `--axis-line` slate-52 (3,78:1) per assi e bordo del tooltip, separati
da `--line` slate-78, che resta un separatore decorativo a 1,70:1 di proposito. `blue-97` resta la
superficie dei pannelli: il divieto del sistema riguarda `background-primary-light` = blue-87, non
blue-97.

**9. Sankey.** Quattro famiglie, nodo + quattro gradini, **soglia 3:1** — verificato che le
etichette dei nodi stanno FUORI dal nodo (`home.ts:553`, `position: left/right`, `color: THEME.ink`);
l'unica scritta dentro un nodo è quella del nodo centrale, che ha un fondo suo. Entrate tributarie
blue-20/30/40/48, altre entrate blue-25/40/48/57, spesa corrente seagreen-10/14/19/39, conto
capitale teal-20/26/32 + seagreen-24 (prestito dichiarato: il teal non ha un passo sopra teal-32 che
superi 3:1 sul bianco). Avanzo emerald-25. Nuovo token `--sankey-gap: var(--negative)` per il nodo
«Da finanziare», letto come `THEME.sankeyGap` di **primo livello**: il tipo `SankeyNodeKey` di
`theme.ts` esclude `financingGap`, quindi dentro `sankey.node` non entra.

**10. Barre a proporzioni.** `STACK_COLORS = [--stack-1, --stack-2, --stack-3]` =
blue-25 / blue-40 / blue-57, cioè 10,27 / 5,57 / 3,27 sul fondo scheda: tutti e tre sopra 3:1. La
regola del testo di `charts.ts:768` (`index % 3 === 2 ? ink : white`) resta **identica** e dà
10,27 / 5,57 / 5,33. In più: `itemStyle.borderColor` fra un tassello e l'altro passa da
`THEME.onDarkBorder` (bianco trasparente, invisibile sul fondo chiaro) a `THEME.card`, e il tassello
selezionato prende `THEME.selected` a 3px; il contorno esterno della barra resta
`--inset-hairline`.

**11. Raggi e ombre.** `--radius: 22px` → **4px** (`radius-smooth`); le pillole a 999px →
`--radius-pill: 80px` (`radius-circle`, identico a occhio su elementi alti meno di 60px);
`--radius-rounded: 40px` per il solo `.sankey-shell` (oggi 30px, sopra la soglia fra i due raggi
ufficiali); `.brand-mark` resta a 8px (`--radius-mark`); lo `.skip-link` passa a `--radius`. Le 28
ombre: 17 diventano `--elevation-low/medium/high` o nessuna ombra (i bottoni nel sistema sono
piatti), **8** non sono elevazioni e diventano token propri (`--ring-*`, `--inset-hairline`,
`--inset-legend`, `--meter-groove`, `--halo-live`), 2 restano `none` e **1 resta letterale**
(`styles.css:1129`, il contorno della pastiglia di legenda spenta: il suo colore viene da `--chip`,
scritto inline sull'elemento, e un token in `:root` lo perderebbe — motivo per esteso nella 2-ter). Tabella riga per riga nella sezione 2-ter.

**12. Tipografia.** Titillium Web ovunque (`--font-sans`, con `--font-display` alias), Roboto Mono
per i numeri (`--font-mono`, **peso massimo 500**: i woff2 scaricati hanno solo 400 e 500, un 700
produrrebbe un finto grassetto sulle cifre). `THEME` guadagna `fontSans` e `fontMono`, letti dai
grafici. Scala: nessun testo sotto 12px; mappatura per ruolo nella sezione 4. Titoli peso 700,
interlinea 1,2, tracking in pixel (`--tracking-short/-narrow/-tight`) al posto dei 47 valori in em.
`.hero h1` passa da `clamp(4rem, 7vw, 6.8rem)` (64–109px, contro un tetto di scala di 56px) a
`clamp(40px, 5vw, 56px)`. Corpo 16–18px, interlinea 1,5, `max-width: var(--measure)` (65ch) sui
paragrafi. Nei grafici il pavimento è **11px**, non 12: è una deviazione dichiarata, motivata
sotto.

**13. Maiuscole.** Le 42 `text-transform: uppercase` di `public/styles.css` **più** le 3 stringhe
già maiuscole nel sorgente (`home.ts:635-636`) = **45 siti** passano a sentence case. Sostituzione:
peso **600** per le etichette di campo e le intestazioni di riquadro, peso **700** per gli occhielli
(`.eyebrow`, `.detail-kicker`, `.analysis-number`, `.card-kicker`, `.footer-group > p`,
`.dialog-theme`) — è lo stile «Etichetta» del sistema (12/14/16/18px, interlinea 1,1, peso 600) più
la sua variante da occhiello. I 45 `letter-spacing` positivi del file vanno tutti a zero (42 sono
abbinati a una maiuscola, 3 no): esistono solo per rendere leggibile il maiuscolo continuo e in
minuscolo peggiorano la lettura.

**14. Link.** Nel corpo del testo: `color: var(--primary)`, `text-decoration: underline`,
`text-underline-offset: 0.2em`, `text-decoration-thickness: 1px`, `:hover` `--primary-hover`,
`:active` `--primary-active`. Nel menu e nei chip la struttura non cambia: le voci passano da
`--muted` a **`--ink`** (17,40:1 invece di 7,03:1), la voce corrente a `--primary` peso 600, e
**non** si sottolineano — è la scelta di Bootstrap Italia nell'header, e su un telefono venti voci
sottolineate dentro una tendina sono un muro di righe. Da risolvere nello stesso passaggio il
conflitto di specificità fra `styles.css:159` (`a { color: inherit }`) e `:168`. Le 2 sottolineature
su non-link (`styles.css:625` e `:1211`) diventano `border-bottom: 1px dashed var(--line-strong)`.

**15. Fuoco.** Un token solo: `--focus: var(--ink)` (gray-10, `color-outline-focus`),
`--focus-width: 2px`, `--focus-offset: 2px`. Le 11 `outline: 3px solid var(--green)` e la 1
`var(--lime)` diventano `outline: var(--focus-width) solid var(--focus); outline-offset: var(--focus-offset)`.
Sui fondi scuri una regola sola dopo quella globale, invece di un elenco di eccezioni:
`:where(.history-panel, .analysis-card-dark, .income-result-card, .connections-section, .method-section, footer, .topic-featured, .connection-card.featured) :focus-visible { outline-color: var(--focus-inverse); }`.
Nota misurata: sul bottone primario l'anello nero dà **3,13:1**, margine 0,13 sopra la soglia — il
colore del bottone non si tocca senza rimisurare.

**16. Tooltip ECharts.** Un solo tooltip per tutto il sito, chiaro, su **tutti e sei** i siti che
disegnano un tooltip: `backgroundColor: THEME.card`, `borderColor: THEME.axisLine` (3,78:1, l'unico
bordo che si vede contro un grafico bianco), `borderWidth: 1`, `borderRadius: THEME.radius`,
`padding: [8, 12]`,
`textStyle: { color: THEME.ink, fontSize: 12, fontFamily: THEME.fontSans }`,
`extraCssText: \`box-shadow: ${THEME.elevationMedium};\``, `confine: true`.
**Il censimento della prima stesura era falso in tutte e due le direzioni**: i tooltip scuri non
sono due ma **cinque** (`charts.ts:494`, `charts.ts:740`, `home.ts:637`, `come-va.ts:668`,
`regioni.ts:538`, identici fra loro: `THEME.greenDark` + `borderWidth: 0` + `THEME.white` corpo 12),
e l'unico chiaro è `europe.ts:638`, chiaro non per scelta ma perché nessuno gli ha mai scritto uno
stile. **Nessuno resta scuro**: lasciare scuri `come-va.ts` e `regioni.ts` aveva senso solo finché si
credeva che fossero i due diversi, e farebbe leggere a `/lavoro`, `/crescita`, `/pressione-fiscale` e
`/regioni` un riquadro diverso da quello di tutte le altre pagine. Anche i due grafici con
`dark: true` prendono il tooltip chiaro: è un riquadro che galleggia sopra la pagina, e `--card` su
`--surface-dark` stacca a 13,13:1. Il modello scuro resta scritto (5.2.4) come **solo ripiego**, e in
quel caso `borderWidth: 0` è sbagliato: serve `borderColor: THEME.onDarkBorder`, `borderWidth: 1`
(3,91:1), o il riquadro si fonde nel pannello che gli sta sotto. Censimento e interventi riga per
riga nella sezione 5.2, riscritta.
**Trappola:** `--elevation-medium` deve arrivare da `theme.ts`. Il motivo è
`test/theme.test.ts:32-38`, che vieta la sottostringa `rgba(` in ogni `public/*.js`; che
`extraCssText` accetti o no un `var()` non è verificato e non c'entra.

**17. Spaziature.** **Si fa**, in un passaggio meccanico separato, **dopo** la verifica visiva di
tutto il resto, in un commit suo annullabile. Regola esatta nella sezione 9.

**18. Griglia.** **Si fa**: 760 → 768, 900 → 992, 1020 e 1050 → 1200 per i breakpoint di layout, e
i contenitori 1099/1050 → 1176, 1020 → 960, 720 resta 720. **Eccezione: le `@media` della
navigazione (`styles.css:922-941`, numerazione di oggi) restano a `max-width: 1020px`** — vincolo (c). Commit separato,
annullabile, dopo le spaziature.

**19. Titoli.** Salti di livello chiusi dove si può: `nav.ts:245` e `:265` `<h4>` → `<h3>` (con le
copie statiche in `public/index.html:163-173` e `public/en/index.html:163-173` nello stesso commit);
i quattro `<h4>` di `tax-receipt.ts:170/175/180/185` → `<h3>`; `/le-mie-tasse` non ha `<h1>`, quindi
il titolo di pagina (`public/le-mie-tasse.html:55` e la gemella EN) passa da `<h2>` a `<h1>`.
**Il widget europeo diventa parametrico**, e questa è la correzione: `europe.ts:380` non può essere
un `<h2>` fisso, perché lo stesso widget vive dentro `/debito-pubblico` sotto un `<h2>` statico
(`debito-pubblico.html:109`) e diventerebbe pari grado del titolo di sezione che lo contiene.
Regola: `const H = root.dataset.europe === "debt" ? "h3" : "h2";` (`root` è il parametro di
`mountEuropeComparison`, `europe.ts:266`, in scope sia a `:380` sia a `:865`; il valore
dell'attributo è `"all"` su `/europa` e `"debt"` su `/debito-pubblico`). **Le due intestazioni del
widget prendono lo stesso livello**, perché nel DOM sono sorelle: `:380` («Classifica») e `:865`
(«Come leggere il confronto») sono `h2` su `/europa` e `h3` su `/debito-pubblico`. La prima stesura
diceva «`:865` resta `<h3>`, annidato sotto»: non lo è, e su `/debito-pubblico` la regola vecchia
peggiorava la gerarchia invece di ripararla.
**Sei selettori CSS vanno cambiati nello stesso commit** (elenco nella fase 6): senza, dodici pagine
mostrano le domande a corpo di default del browser.
**Salti che restano aperti, dichiarati:** `H1 > H3` su `/` (`index.html:91`, e a 390px i due
`.account-ledger-group` di `home.ts:361`), `H1 > H3` su `/le-mie-tasse` (la pagina non ha nessun
`h2`: il salto si sposta di un gradino, non si chiude), `H1 > H3` su `/pensioni`
(`pensioni.html:73`), e l'assenza di `<h1>` su `/debito-pubblico` e `/catalogo`. Non si chiudono qui:
richiedono di riscrivere il primo schermo di quattro pagine, cioè copia, non tipografia.

**20. Asset del marchio.** Quattro PNG ridisegnati con una pagina HTML in `scripts/brand/` che legge
i token veri e i font locali, e uno screenshot Playwright **una tantum via `npx`**, fuori dalle
dipendenze del progetto. `og-image.png` a **2400×1260** (cioè 1200×630 a 2×): è la sola dimensione
che rende vero il `<meta property="og:image:width" content="2400">` già presente nelle pagine, che
oggi mente (il file è 1201×627). Testo in sentence case con l'acronimo sciolto. `<meta name="theme-color" content="#f5f5f5">`
in tutte e 27 le pagine, uguale a `--paper`: sul telefono la barra del browser continua la pagina
invece di interromperla con una fascia blu. Specifica completa nella sezione 7.

**21. Copia.** Gli acronimi si sciolgono **alla prima occorrenza in ordine di DOM che stia in HTML
statico e che nessun JavaScript riscriva**; le stringhe generate da codice condiviso fra pagine
(blurb di `NAV_LINKS`, righe «Fonte: …», formato di citazione «BDAP · Ragioneria Generale dello
Stato») tengono la sigla nuda, perché sciogliere lì ripeterebbe l'espansione su ogni pagina.
Quattro eccezioni, dove la prima occorrenza è essa stessa generata e non ne esiste una statica
prima. Delle 13 CTA se ne accettano 11 come proposte e 2 nel principio ma con un testo diverso (la
versione accorciata perdeva la domanda, che per `AGENTS.md` punto 1 è il gancio). Elenco completo
nella sezione 6.

**22. Ordine.** Dodici fasi, un solo proprietario per file condiviso per fase. La fase 2 è
**atomica e indivisibile**: `:root` + `theme.ts` + il corpo di `styles.css` + tutti i call site
TypeScript nello stesso commit, perché `read()` in `theme.ts` lancia se il token manca e un commit
intermedio servirebbe una pagina senza colori con tutti i test verdi. Il bump di `?v=` è **un solo
commit finale su tutte e 27 le pagine**: `test/i18n.test.ts` guarda solo il primo `?v=` della pagina
italiana, quindi un bump parziale passa il test e lascia il browser con il CSS vecchio e il
JavaScript nuovo. Spaziature e griglia sono le due code annullabili. Sezione 10.

---

### 2-bis. Decisione 7 — le tinte di sistema che oggi vivono fuori da `:root`

| Sito d'uso | Oggi | Nuovo | Contrasto |
|---|---|---|---|
| `.status.direct` | `#1f6844` su `#dcebdd` | `var(--success-ink)` su `var(--success-bg)` | 8,43:1 |
| `.status.derived` | `#7a5421` su `#f5e6c2` | `var(--warning-ink)` su `var(--warning-bg)` | 7,55:1 |
| `.status.limited` | `#8a4835` su `#f5dbd3` | `var(--error-ink)` su `var(--error-bg)` | 10,75:1 |
| `.toast` | fondo `#8c3927` | fondo `var(--error-ink)`, testo `var(--white)` | 12,06:1 |
| `--error-red` (modulo /redditi) | `#9c3526` | `var(--error-ink)` | 12,06:1 su `--card` |
| `.account-kpi .negative` | `#a54836` | `var(--negative-ink)` | 7,80:1 |
| `.atlas-limit` (riga 802, **senza `b`**) | `#79513d` | `var(--warning-ink)` | 9,41:1 |
| `.dialog-facts i` | `#8a5a29` | `var(--warning-ink)` su `var(--warning-bg)` | 7,55:1 |
| `.account-ledger-bar.surplus i` | `#4d7a2a` | `var(--success)` | 4,98:1 |
| `.detail-breakdown li em` | `#8a4d39` | `var(--warning-ink)` | 9,41:1 |
| `.income-table td` | `color: #000` | `color: var(--ink)` | 5,33:1 nel punto peggiore |
| `.income-table td.heat-dark` | `color: white` | **regola cancellata** (sezione 5) | — |
| `.income-axis-x/-y` | fondo `#e2edce`, testo `var(--green-dark)` | fondo `var(--surface-soft)`, testo `var(--primary-strong)` | 9,96:1 |
| `body::before` | `#16834d` inline | `var(--flag-green)` | invariato a schermo |
| `.brand-mark i` | `#00a550` / `#f4f5f0` / `#e03a44` | `var(--mark-green)` / `var(--mark-white)` / `var(--mark-red)` | invariato a schermo |
| `.scenario-legend i` | `rgba(23,37,30,.16)` e `inset … rgba(23,37,30,.45)` | `background: var(--line)`, `box-shadow: var(--inset-legend)` | 3,78:1 il contorno |
| `.europe-table .is-italy` (riga 1108) | `#dcebfb` | `var(--row-italy)` (token nuovo, blue-87) | `--ink` sopra 12,61:1, bordo `--primary` 4,03:1 |
| `.europe-table tr.is-highlight` (riga 1864) | `#e6efdf` | `var(--surface-soft)` | `--ink` sopra 16,15:1 |
| **le altre 116 tinte fuori da `:root`** | esadecimali e `rgba()` a uso singolo | **una per una nella sezione 2-bis-rgba** | — |

Al termine della fase 2 **`public/styles.css` non contiene nessun esadecimale e nessun `rgba(`
fuori dal blocco `:root`**, nemmeno a uso singolo: la regola scritta nelle prime righe del file
diventa vera per la prima volta.

**Il cancello, corretto due volte.** Il comando della prima stesura non chiudeva mai, per due
ragioni indipendenti, verificate al terminale:

1. `sed -n '/^:root {/,/^}/!p'` taglia il blocco `:root` ma **non il commento che lo precede**. La
   riga 1 di `public/styles.css` contiene oggi la stringa `rgba()` e il commento di testa del
   `:root` nuovo la conteneva a sua volta: il grep stampava una riga e la fase non chiudeva.
   **Correzione:** nei due commenti la parola si scrive **`rgba` senza parentesi** (già fatto nel
   `:root` consegnato); la riga 1 di `styles.css` si riscrive nello stesso commit.
2. `#[0-9a-fA-F]{3,8}` matcha anche i **selettori di id**: `#debt-deck` (`styles.css:1768`) contiene
   `#deb`. Verificato: `echo '#debt-deck[aria-busy]' | grep -E '#[0-9a-fA-F]{3,8}'` stampa.
   **Correzione:** aggiungere il guardiano di coda, lo stesso che usa `test/theme.test.ts` alla
   riga 15 (`(?![0-9a-zA-Z_-])`): un colore è seguito da `;`, `)`, `,` o spazio, un id da una
   lettera o da un trattino.

```sh
sed -n '/^:root {/,/^}/!p' public/styles.css | grep -nE '#[0-9a-fA-F]{3,8}([^-_a-zA-Z0-9]|$)|rgba?\('
```

non deve stampare nulla. **Il cancello è più severo dei test**: il terzo test di
`test/theme.test.ts` (righe 51-60) guarda solo gli esadecimali **ripetuti**, e il divieto di
`rgba(` vale solo sui moduli `public/*.js` (secondo test, riga 35), non su `styles.css`. Se il
comando non è eseguibile, nessun test lo sostituisce.

### 2-bis-rgba. Le 151 tinte fuori da `:root`, una per una

**Numerazione di oggi** (`public/styles.css`, 1902 righe). Questa tabella è la risposta al difetto
più grosso della verifica: la fase 2 ha un cancello che pretende **zero** tinte fuori dal blocco, e
la decisione 5 ne nominava «~25». I conteggi veri, misurati:

| Misura | Valore |
|---|---|
| `rgba(` in tutto il file | 116 |
| di cui dentro `:root` | 22 |
| di cui nel commento di testa | 1 (la parola scritta nella regola in italiano) |
| **`rgba()` fuori da `:root`** | **93** (58 bianche + 35 colorate), su **32 alfa distinti** |
| **esadecimali fuori da `:root`** | **58** |
| **righe di questa tabella** | **151** |

I 32 alfa del bianco:
`.035 .04 .05 .06 .08 .1 .12 .14 .15 .16 .17 .18 .2 .22 .25 .3 .36 .5 .54 .55 .58 .6 .62 .64 .65 .66 .68 .7 .72 .82 .86 .88`.

#### Regole di arrotondamento — un token per **ruolo**, non per alfa

**Bianco su fondo scuro, testo** (i tre livelli del `:root` sono solidi, non trasparenti):
alfa ≥ .8 → `--on-dark` (13,13:1); alfa .6–.72 → `--on-dark-soft` (9,38:1); alfa .5–.58 →
`--on-dark-muted` (7,74:1).
**Bianco su fondo scuro, bordi** (discriminatore: WCAG 1.4.11, 3:1 per un componente):
bordo di un componente interattivo (.2 .22 .25 .3) → `--on-dark-border` (3,91:1); riga o bordo
decorativo (.12–.18) → `--on-dark-divider`.
**Bianco su fondo scuro, riempimenti:** .035–.1 → `--on-dark-fill`; binario o griglia (.14 in
ruolo binario) → `--on-dark-grid`; linea di riferimento (.5 in ruolo linea) → `--on-dark-axis-line`.
**Bianco traslucido su fondo CHIARO** (.36 .54 .55 .65 .86): non è «on-dark». Con `--card: #ffffff`
il velo diventa la carta della scheda → `--card`. **Cinque siti diventano opachi** (righe 257, 429,
448, 521, 791): elencati nella 12.1 fra le cose da guardare.
**Inchiostro trasparente `rgba(23,37,30,x)`:** fondo .05–.07 → `--track-fill`; fondo .08–.09 →
`--grid`; barra o pastiglia piena .12–.18 → `--line`; tratti che devono leggersi .3 →
`--line-strong`; gli `inset` già decisi in 2-ter.
**Verde trasparente `rgba(22,79,54,x)`:** .06 → `--compare-band`; .1 (anello di fuoco) →
`--ring-focus-soft`; .16 (bordo) → `--line`.
**Lime trasparente `rgba(201,240,106,x)`:** .14 su chiaro → `--primary-area`; .16 su scuro →
`--on-dark-accent-area`; .23 → `--halo-live`; .25 su scuro → `--on-dark-border`.
**Verde scuro trasparente `rgba(11,53,36,x)`** (scheda `.featured`, oggi a fondo lime): .72 →
`--ink-secondary`; .2 → `--line`. **Da rimisurare** dopo il cambio di fondo: se `--lime` diventa
`--on-dark-accent` (blue-77), i due contrasti cambiano.

Colonna **Fonte**: `2-bis` / `2-ter` = riga già decisa lì (20 + 15 = 35 righe); `nuovo` = decisa
qui per la prima volta (**116 righe**); **corretta** = la riga sostituisce quella scritta nella
prima stesura di questa tabella.

| # | Riga | Selettore | Proprietà | Valore oggi | A che cosa serve | Token | Fonte |
|---|---|---|---|---|---|---|---|
| 1 | 156 | `body::before` | `background` | `#16834d` | verde della fascia tricolore (fermata di gradiente) | `var(--flag-green)` | 2-bis |
| 2 | 172 | `.site-header` | `border-bottom` | `rgba(23, 37, 30, .18)` | filo sotto l'intestazione, fondo chiaro | `var(--line)` | nuovo |
| 3 | 177 | `.brand-mark i:nth-child(1)` | `background` | `#00a550` | barretta verde del marchio | `var(--mark-green)` | 2-bis |
| 4 | 178 | `.brand-mark i:nth-child(2)` | `background` | `#f4f5f0` | barretta bianca del marchio | `var(--mark-white)` | 2-bis |
| 5 | 179 | `.brand-mark i:nth-child(3)` | `background` | `#e03a44` | barretta rossa del marchio | `var(--mark-red)` | 2-bis |
| 6 | 233 | `.button-primary` | `box-shadow` | `0 10px 25px rgba(22, 79, 54, .2)` | ombra del bottone pieno | **nessuna ombra** (nel sistema i bottoni sono piatti) | 2-ter |
| 7 | 239 | `.hero-panel::before` | `background` | `radial-gradient(circle, rgba(201,240,106,.16), transparent 62%)` | alone interno del pannello hero (fondo scuro) | `var(--accent-area)` | nuovo |
| 8 | 241 | `.orbit` | `border` | `rgba(255,255,255,.17)` | cerchi decorativi sull'hero scuro | `var(--on-dark-divider)` | nuovo |
| 9 | 246 | `.metric-main small` | `color` | `rgba(255,255,255,.72)` | didascalia del numero grande, su scuro | `var(--on-dark-soft)` | nuovo |
| 10 | 247 | `.metric-float` | `border` | `rgba(255,255,255,.18)` | contorno decorativo della targhetta | `var(--on-dark-divider)` | nuovo |
| 11 | 247 | `.metric-float` | `background` | `rgba(255,255,255,.1)` | riempimento della targhetta su scuro | `var(--on-dark-fill)` | nuovo |
| 12 | 249 | `.metric-float span` | `color` | `rgba(255,255,255,.65)` | etichetta della targhetta, su scuro | `var(--on-dark-soft)` | nuovo |
| 13 | 257 | `.history-copy label` | `border` | `#bdc9be` | bordo del select degli anni (componente interattivo) | `var(--line-strong)` | nuovo |
| 14 | 257 | `.history-copy label` | `background` | `rgba(255,255,255,.65)` | fondo chiaro della pastiglia sul pannello scuro | `var(--card)` (diventa opaca) | nuovo |
| 15 | 258 | `.history-copy label span` | `color` | `#76827b` | etichetta grigia dentro la pastiglia chiara | `var(--muted)` | nuovo |
| 16 | 260 | `.sankey-shell` | `box-shadow` | `0 18px 55px rgba(23,37,30,.07)` | ombra del guscio del sankey | `var(--elevation-high)` | 2-ter |
| 17 | 270 | `.live-dot` | `box-shadow` | `0 0 0 4px rgba(201,240,106,.23)` | alone del pallino "dati in diretta" | `var(--halo-live)` | 2-ter |
| 18 | 284 | `.detail-change span` | `color` | `#78867d` | etichetta grigia sopra la variazione | `var(--muted)` | nuovo |
| 19 | 294 | `.detail-breakdown li em` | `color` | `#8a4d39` | testo della pastiglia di avviso | `var(--warning-ink)` | 2-bis |
| 20 | 294 | `.detail-breakdown li em` | `background` | `#f3ddd6` | fondo della pastiglia di avviso | `var(--warning-bg)` | nuovo |
| 21 | 295 | `.detail-breakdown li > i` | `background` | `#dde4dc` | binario della barretta di quota | `var(--surface-track)` | nuovo |
| 22 | 299 | `.detail-breakdown li > i.aggregate span` | `background` | `#6f9b85` | riempimento della barretta "aggregato" | `var(--primary-mid)` | nuovo |
| 23 | 301 | `.detail-breakdown li em.sum` | `color` | `#33604a` | testo della pastiglia "somma" | `var(--success-ink)` | nuovo |
| 24 | 301 | `.detail-breakdown li em.sum` | `background` | `#dfeadf` | fondo della pastiglia "somma" | `var(--success-bg)` | nuovo |
| 25 | 313 | `.account-kpi .negative` | `color` | `#a54836` | cifra negativa scritta | `var(--negative-ink)` | 2-bis |
| 26 | 317 | `.history-copy > p:not(.eyebrow)` | `color` | `rgba(255,255,255,.65)` | testo di corredo sul pannello scuro | `var(--on-dark-soft)` | nuovo |
| 27 | 320 | `.history-comparison` | `border-top` | `rgba(255,255,255,.15)` | filo sopra il confronto, su scuro | `var(--on-dark-divider)` | nuovo |
| 28 | 322 | `.history-comparison span` | `color` | `rgba(255,255,255,.5)` | etichetta maiuscoletta su scuro | `var(--on-dark-muted)` | nuovo |
| 29 | 324 | `.history-comparison small` | `color` | `rgba(255,255,255,.58)` | nota piccola su scuro | `var(--on-dark-muted)` | nuovo |
| 30 | 332 | `.topic-card:hover` | `box-shadow` | `0 16px 35px rgba(23,37,30,.08)` | ombra della scheda al passaggio | `var(--elevation-medium)` | 2-ter |
| 31 | 342 | `.topic-featured p` | `color` | `rgba(255,255,255,.68)` | testo della scheda in evidenza, su scuro | `var(--on-dark-soft)` | nuovo |
| 32 | 356 | `.driver-panel` | `box-shadow` | `0 18px 55px rgba(23,37,30,.06)` | ombra del pannello dei driver | `var(--elevation-high)` | 2-ter |
| 33 | 378 | `.driver-track` | `background` | `#bcc6bc` (fermata di gradiente) | tacca dello zero al centro del binario | `var(--line)` | nuovo |
| 34 | 412 | `.timeline-compare` | `background` | `rgba(22,79,54,.06)` | fondo del pannello di confronto trascinato | `var(--compare-band)` | nuovo |
| 35 | 421 | `.timeline-compare.dark` | `background` | `rgba(255,255,255,.06)` | stesso pannello dentro una scheda scura | `var(--on-dark-fill)` | nuovo |
| 36 | 424 | `.timeline-compare.dark small` | `color` | `rgba(255,255,255,.62)` | nota del pannello, su scuro | `var(--on-dark-soft)` | nuovo |
| 37 | 425 | `.timeline-compare.dark button` | `border-color` | `rgba(255,255,255,.2)` | bordo del bottone di chiusura (interattivo) | `var(--on-dark-border)` | nuovo |
| 38 | 425 | `.timeline-compare.dark button` | `color` | `rgba(255,255,255,.72)` | segno di chiusura, su scuro | `var(--on-dark-soft)` | nuovo |
| 39 | 429 | `.analysis-play-hint` | `border` | `rgba(22,79,54,.16)` | bordo della pillola "trascina", fondo chiaro | `var(--line)` | nuovo |
| 40 | 429 | `.analysis-play-hint` | `background` | `rgba(255,255,255,.54)` | fondo chiaro della pillola | `var(--card)` (diventa opaca) | nuovo |
| 41 | 442 | `.analysis-card-dark .unit-note` | `color` | `rgba(255,255,255,.62)` | nota sotto l'interruttore, su scuro | `var(--on-dark-soft)` | nuovo |
| 42 | 443 | `.analysis-card-dark .unit-switch` | `border-color` | `rgba(255,255,255,.22)` | bordo del gruppo di bottoni (interattivo) | `var(--on-dark-border)` | nuovo |
| 43 | 443 | `.analysis-card-dark .unit-switch` | `background` | `rgba(255,255,255,.06)` | riempimento del gruppo di bottoni | `var(--on-dark-fill)` | nuovo |
| 44 | 444 | `.analysis-card-dark .unit-switch button` | `color` | `rgba(255,255,255,.7)` | testo del bottone non attivo, su scuro | `var(--on-dark-soft)` | nuovo |
| 45 | 448 | `.analysis-card .analysis-boundary` | `background` | `rgba(255,255,255,.36)` | fascia chiara del testo di confine | `var(--card)` (diventa opaca) | nuovo |
| 46 | 451 | `.analysis-card-dark .analysis-card-value span, … small` | `color` | `rgba(255,255,255,.6)` | unita' e anno accanto alla cifra, su scuro | `var(--on-dark-soft)` | nuovo |
| 47 | 452 | `.analysis-card-dark .analysis-play-hint` | `border-color` | `rgba(201,240,106,.25)` | bordo della pillola su scheda scura | `var(--on-dark-border)` | nuovo |
| 48 | 452 | `.analysis-card-dark .analysis-play-hint` | `background` | `rgba(255,255,255,.05)` | riempimento della pillola su scuro | `var(--on-dark-fill)` | nuovo |
| 49 | 453 | `.analysis-card-dark .analysis-boundary` | `color` | `rgba(255,255,255,.64)` | testo di confine su scuro | `var(--on-dark-soft)` | nuovo |
| 50 | 453 | `.analysis-card-dark .analysis-boundary` | `border-color` | `rgba(255,255,255,.14)` | filo sopra il testo di confine | `var(--on-dark-divider)` | nuovo |
| 51 | 453 | `.analysis-card-dark .analysis-boundary` | `background` | `rgba(255,255,255,.035)` | fascia del testo di confine su scuro | `var(--on-dark-fill)` | nuovo |
| 52 | 461 | `.wealth-locator .tax-inputs label` | `border-color` | `rgba(255,255,255,.25)` | bordo del campo di immissione (interattivo) | `var(--on-dark-border)` | nuovo |
| 53 | 462 | `.wealth-locator .wealth-field-note` | `color` | `rgba(255,255,255,.6)` | nota sotto il campo, su scuro | `var(--on-dark-soft)` | nuovo |
| 54 | 463 | `.wealth-locator .tax-average` | `border-color` | `rgba(255,255,255,.3)` | bordo del bottone "media" (interattivo) | `var(--on-dark-border)` | nuovo |
| 55 | 463 | `.wealth-locator .tax-average` | `background` | `rgba(255,255,255,.08)` | riempimento del bottone "media" | `var(--on-dark-fill)` | nuovo |
| 56 | 466 | `.wealth-placement-headline span` | `color` | `rgba(255,255,255,.6)` | etichetta maiuscoletta su scuro | `var(--on-dark-soft)` | nuovo |
| 57 | 468 | `.wealth-placement-headline small` | `color` | `rgba(255,255,255,.66)` | riga di spiegazione su scuro | `var(--on-dark-soft)` | nuovo |
| 58 | 469 | `.wealth-placement-group` | `border` | `rgba(255,255,255,.16)` | contorno del riquadro su scuro | `var(--on-dark-divider)` | nuovo |
| 59 | 469 | `.wealth-placement-group` | `background` | `rgba(255,255,255,.05)` | riempimento del riquadro su scuro | `var(--on-dark-fill)` | nuovo |
| 60 | 471 | `.wealth-placement-group p` | `color` | `rgba(255,255,255,.82)` | testo principale del riquadro, su scuro | `var(--on-dark)` | nuovo |
| 61 | 472 | `.wealth-placement-empty` | `color` | `rgba(255,255,255,.7)` | messaggio di stato vuoto, su scuro | `var(--on-dark-soft)` | nuovo |
| 62 | 488 | `.question-card:hover` | `border-color` | `#9daf9f` | bordo della scheda-domanda al passaggio | `var(--line-strong)` | nuovo |
| 63 | 490 | `.question-card[aria-selected="true"]` | `box-shadow` | `0 10px 25px rgba(22,79,54,.16)` | ombra della scheda selezionata | `var(--elevation-medium)` | 2-ter |
| 64 | 491 | `.analysis-playground` | `border` | `#c7d2c7` | bordo del contenitore dell'explorer | `var(--line)` | nuovo |
| 65 | 503 | `.playground-stage` | `background` | `radial-gradient(… rgba(201,240,106,.14) …)` | alone in alto a sinistra del palco chiaro | `var(--primary-area)` | nuovo |
| 66 | 503 | `.playground-stage` | `background` | `#f8eee8` (fermata del gradiente lineare) | angolo caldo del fondo del palco: il palco passa tutto a `--card` (fase 4), condizione del commento di `--primary-mid` | `var(--card)` | **corretta** |
| 67 | 515 | `.playground-foot` | `background` | `#f4f1e9` | fascia del piede dell'explorer | `var(--paper)` | nuovo |
| 68 | 521 | `.flow-step` | `border` | `#ced8cc` | bordo della scheda di passaggio | `var(--line)` | nuovo |
| 69 | 521 | `.flow-step` | `background` | `rgba(255,255,255,.86)` | fondo chiaro della scheda sul palco | `var(--card)` (diventa opaca) | nuovo |
| 70 | 521 | `.flow-step` | `box-shadow` | `0 12px 28px rgba(23,37,30,.06)` | ombra della scheda di passaggio | `var(--elevation-medium)` | 2-ter |
| 71 | 527 | `.flow-step.accent span, .flow-step.accent small` | `color` | `rgba(255,255,255,.66)` | etichette della scheda piena, su scuro | `var(--on-dark-soft)` | nuovo |
| 72 | 534 | `.data-bubble` | `background` | `#dce9d2` | fondo della bolla "in aumento" | `var(--success-bg)` | nuovo |
| 73 | 535 | `.data-bubble.down` | `background` | `#f2d9cf` | fondo della bolla "in calo" | `var(--error-bg)` | nuovo |
| 74 | 536 | `.data-bubble:hover, :focus, .selected` | `box-shadow` | `0 15px 28px rgba(23,37,30,.14)` | ombra della bolla sollevata | `var(--elevation-medium)` | 2-ter |
| 75 | 546 | `.stack-bar` | `background` | `#e6e9e3` | binario della barra a proporzioni | `var(--surface-track)` | nuovo |
| 76 | 546 | `.stack-bar` | `box-shadow` | `inset 0 0 0 1px rgba(23,37,30,.08)` | contorno interno della barra | `var(--inset-hairline)` | 2-ter |
| 77 | 563 | `.bar-list-legend button[aria-pressed="true"] span` | `color` | `rgba(255,255,255,.88)` | cifra dentro la pastiglia piena | `var(--on-dark)` | nuovo |
| 78 | 572 | `.scenario-legend i` | `background` | `rgba(23,37,30,.16)` | pastiglia di legenda "prima" | `var(--line)` | 2-bis |
| 79 | 577 | `.scenario-bars i` | `background` | `rgba(23,37,30,.16)` | barra "prima" dello scenario | `var(--line)` | nuovo |
| 80 | 597 | `.meter-line` | `background` | `#d6e9dc` (fermata sinistra) | estremo favorevole del misuratore | `var(--success-bg)` | nuovo |
| 81 | 597 | `.meter-line` | `background` | `#efc6ba` (fermata destra) | estremo sfavorevole del misuratore | `var(--error-bg)` | nuovo |
| 82 | 597 | `.meter-line` | `box-shadow` | `inset 0 2px 4px rgba(23,37,30,.12)` | scanalatura del binario | `var(--meter-groove)` | 2-ter |
| 83 | 598 | `.meter-marker` | `box-shadow` | `0 12px 25px rgba(23,37,30,.2)` | ombra del perno del misuratore | `var(--elevation-medium)` | 2-ter |
| 84 | 649 | `.tax-receipt li > button span` | `text-decoration` | `underline dashed rgba(23,37,30,.3)` | sottolineatura tratteggiata "voce apribile" | `var(--line-strong)` | nuovo |
| 85 | 656 | `.tax-receipt li > button .tax-line-bar` | `background` | `rgba(23,37,30,.06)` | binario della barretta di quota | `var(--track-fill)` | nuovo |
| 86 | 745 | `.theme-pill:hover` | `background` | `#f4f6ed` | fondo della pastiglia-tema al passaggio | `var(--surface-soft)` | nuovo |
| 87 | 754 | `.search-field:focus-within` | `box-shadow` | `0 0 0 3px rgba(22,79,54,.1)` | anello morbido del campo a fuoco | `var(--ring-focus-soft)` | 2-ter |
| 88 | 768 | `.dataset-card:hover` | `border-color` | `#bdc8bf` | bordo della scheda-dataset al passaggio | `var(--line-strong)` | nuovo |
| 89 | 768 | `.dataset-card:hover` | `box-shadow` | `0 16px 35px rgba(23,37,30,.08)` | ombra della scheda-dataset | `var(--elevation-medium)` | 2-ter |
| 90 | 770 | `.content-badge` | `background` | `#e7f0e9` | fondo della pastiglia "tipo di contenuto" | `var(--surface-soft)` | nuovo |
| 91 | 791 | `.atlas-card` | `background` | `rgba(255,255,255,.55)` | scheda chiara sulla fascia dell'atlante | `var(--card)` (diventa opaca) | nuovo |
| 92 | 802 | `.atlas-limit` | `color` | `#79513d` | testo del limite di copertura | `var(--warning-ink)` | 2-bis |
| 93 | 805 | `.atlas-evidence code` | `background` | `#dce5dc` | fondo del codice in linea | `var(--surface-soft)` | nuovo |
| 94 | 809 | `.section-heading.light > p` | `color` | `rgba(255,255,255,.62)` | occhiello della sezione scura | `var(--on-dark-soft)` | nuovo |
| 95 | 811 | `.connection-card` | `border` | `rgba(255,255,255,.14)` | contorno della scheda sulla sezione scura | `var(--on-dark-divider)` | nuovo |
| 96 | 811 | `.connection-card` | `background` | `rgba(255,255,255,.04)` | riempimento della scheda su scuro | `var(--on-dark-fill)` | nuovo |
| 97 | 816 | `.connection-card p:not(.card-kicker)` | `color` | `rgba(255,255,255,.65)` | testo della scheda su scuro | `var(--on-dark-soft)` | nuovo |
| 98 | 817 | `.featured p:not(.card-kicker)` | `color` | `rgba(11,53,36,.72)` | testo sulla scheda a fondo lime | `var(--ink-secondary)` | nuovo |
| 99 | 819 | `.connection-tags span` | `border` | `rgba(11,53,36,.2)` | bordo della pastiglia-tag | `var(--line)` | nuovo |
| 100 | 828 | `.status.direct` | `color` | `#1f6844` | testo "fonte diretta" | `var(--success-ink)` | 2-bis |
| 101 | 828 | `.status.direct` | `background` | `#dcebdd` | fondo "fonte diretta" | `var(--success-bg)` | 2-bis |
| 102 | 829 | `.status.derived` | `color` | `#7a5421` | testo "derivata" | `var(--warning-ink)` | 2-bis |
| 103 | 829 | `.status.derived` | `background` | `#f5e6c2` | fondo "derivata" | `var(--warning-bg)` | 2-bis |
| 104 | 830 | `.status.limited` | `color` | `#8a4835` | testo "copertura limitata" | `var(--error-ink)` | 2-bis |
| 105 | 830 | `.status.limited` | `background` | `#f5dbd3` | fondo "copertura limitata" | `var(--error-bg)` | 2-bis |
| 106 | 832 | `.method-section` | `background` | `#13221b` | fondo scuro della sezione "metodo" | `var(--surface-dark)` | nuovo |
| 107 | 835 | `.method-copy > p` | `color` | `rgba(255,255,255,.65)` | testo della sezione metodo, su scuro | `var(--on-dark-soft)` | nuovo |
| 108 | 836 | `.method-copy dl` | `border-top` | `rgba(255,255,255,.15)` | filo sopra l'elenco di definizioni | `var(--on-dark-divider)` | nuovo |
| 109 | 837 | `.method-copy dl div` | `border-bottom` | `rgba(255,255,255,.15)` | filo fra due voci dell'elenco | `var(--on-dark-divider)` | nuovo |
| 110 | 838 | `.method-copy dt` | `color` | `rgba(255,255,255,.5)` | termine dell'elenco, su scuro | `var(--on-dark-muted)` | nuovo |
| 111 | 841 | `footer` | `color` | `rgba(255,255,255,.55)` | testo del piede, su scuro | `var(--on-dark-muted)` | nuovo |
| 112 | 841 | `footer` | `background` | `#0a1610` | fondo scuro del piede | `var(--surface-dark)` | nuovo |
| 113 | 843 | `.footer-pages` | `border-bottom` | `rgba(255,255,255,.12)` | filo sotto la griglia delle pagine | `var(--on-dark-divider)` | nuovo |
| 114 | 846 | `.footer-group a span` | `color` | `rgba(255,255,255,.55)` | riga di presentazione nel piede | `var(--on-dark-muted)` | nuovo |
| 115 | 856 | `dialog` | `box-shadow` | `0 40px 100px rgba(0,0,0,.35)` | ombra della finestra modale | `var(--elevation-high)` | 2-ter |
| 116 | 860 | `dialog::backdrop` | `background` | `rgba(7,24,15,.7)` | velo scuro dietro la finestra modale | **`var(--backdrop)`** | TOKEN NUOVO |
| 117 | 865 | `.dataset-code` | `background` | `#e9f0e9` | fondo del codice del dataset | `var(--surface-soft)` | nuovo |
| 118 | 869 | `.dialog-facts span` | `color` | `#7e8983` | etichetta grigia nella scheda del dataset | `var(--muted)` | nuovo |
| 119 | 870 | `.dialog-facts i` | `color` | `#8a5a29` | testo della pastiglia "inferito" | `var(--warning-ink)` | 2-bis |
| 120 | 870 | `.dialog-facts i` | `background` | `#f4e6ca` | fondo della pastiglia "inferito" | `var(--warning-bg)` | 2-bis |
| 121 | 875 | `.format-icon` | `background` | `#e9f1e9` | fondo dell'icona di formato | `var(--surface-soft)` | nuovo |
| 122 | 889 | `.toast` | `background` | `#8c3927` | fondo del messaggio flottante di errore | `var(--error-ink)` | 2-bis |
| 123 | 1108 | `.europe-table .is-italy` | `background` | `#dcebfb` | la riga (e la colonna) dell'Italia nelle tabelle di confronto | **`var(--row-italy)`** | **corretta** |
| 124 | 1132 | `.europe-answer` | `background` | `#eef3e5` | riquadro della risposta in cifre | `var(--surface-soft)` | nuovo |
| 125 | 1224 | `.account-ledger-bar.surplus i` | `background` | `#4d7a2a` | barra dell'avanzo (mobile) | `var(--success)` | 2-bis |
| 126 | 1233 | `.account-ledger [data-ledger-row]` | `border` | `#b8c8b9` | bordo della riga del registro (mobile) | `var(--line)` | nuovo |
| 127 | 1234 | `.account-ledger [data-ledger-row]:active` | `background` | `#dfeacf` | riga premuta (mobile) | `var(--surface-track)` | nuovo |
| 128 | 1266 | `.income-table td` | `color` | `#000` | testo sulla cella della mappa di calore | `var(--ink)` | 2-bis |
| 129 | 1328 | `.income-empty` | `border` | `1px dashed #9aa89d` | contorno tratteggiato dello stato vuoto | `var(--line-strong)` | nuovo |
| 130 | 1336 | `.income-rank` | `background` | `rgba(255, 255, 255, .14)` | binario della posizione, su scheda scura | `var(--on-dark-grid)` | nuovo |
| 131 | 1337 | `.income-rank-band` | `background` | `repeating-linear-gradient(135deg, var(--lime) 0 6px, #90b446 6px 8px)` | riga scura delle strisce della banda | `var(--primary-mid)` | nuovo |
| 132 | 1339 | `.income-rank-half` | `background` | `rgba(255, 255, 255, .5)` | tacca della meta' sul binario scuro | `var(--on-dark-axis-line)` | nuovo |
| 133 | 1343 | `.income-result-metrics` | `border-top` | `1px solid #52715c` | filo sopra le metriche, su scheda scura | `var(--on-dark-divider)` | nuovo |
| 134 | 1446 | `[data-regions] .question-card[aria-selected="true"] small` | `color` | `rgba(255,255,255,.72)` | sottotitolo della scheda selezionata piena | `var(--on-dark-soft)` | nuovo |
| 135 | 1557 | `.value-skeleton, .analysis-echart.is-loading, #pensions-deck[aria-busy="true"]` | `background` | `rgba(23,37,30,.05)` (fermata 30%) | fondo della sagoma di attesa | `var(--track-fill)` | nuovo |
| 136 | 1557 | idem | `background` | `rgba(23,37,30,.09)` (fermata 50%) | cresta che scorre sulla sagoma | `var(--grid)` | nuovo |
| 137 | 1557 | idem | `background` | `rgba(23,37,30,.05)` (fermata 70%) | fondo della sagoma di attesa | `var(--track-fill)` | nuovo |
| 138 | 1596 | `.dataset-card-skeleton::before` | `background` | `#ecefe9` | barra del titolo nella sagoma di attesa | `var(--surface-track)` | nuovo |
| 139 | 1597 | `.dataset-card-skeleton::after` | `background` | `#f3f5f1` | corpo della sagoma di attesa | `var(--paper)` | nuovo |
| 140 | 1640 | `.history-summary-note` | `color` | `rgba(255,255,255,.72)` | nota di sintesi su pannello scuro | `var(--on-dark-soft)` | nuovo |
| 141 | 1642 | `.history-comparison-note` | `color` | `rgba(255,255,255,.58)` | nota del confronto su pannello scuro | `var(--on-dark-muted)` | nuovo |
| 142 | 1711 | `.wealth-locator .tax-average:disabled:hover` | `border-color` | `rgba(255,255,255,.3)` | bordo del bottone disattivato (interattivo) | `var(--on-dark-border)` | nuovo |
| 143 | 1721 | `.scenario-legend i` | `box-shadow` | `inset 0 0 0 1px rgba(23,37,30,.45)` | contorno di contrasto della pastiglia | `var(--inset-legend)` | 2-ter |
| 144 | 1722 | `i.mix-financial` | `background` | `#4f9bb5` | pastiglia "strumenti finanziari" | `var(--accent)` | nuovo |
| 145 | 1727 | `.scenario-bars` | `background` | `rgba(23,37,30,.12)` | fondo del gruppo di barre dello scenario | `var(--track-fill)` | nuovo |
| 146 | 1792 | `#debt-deck[aria-busy="true"]` | `background` | `rgba(23,37,30,.05)` (fermata 30%) | fondo della sagoma di attesa | `var(--track-fill)` | nuovo |
| 147 | 1792 | idem | `background` | `rgba(23,37,30,.09)` (fermata 50%) | cresta che scorre sulla sagoma | `var(--grid)` | nuovo |
| 148 | 1792 | idem | `background` | `rgba(23,37,30,.05)` (fermata 70%) | fondo della sagoma di attesa | `var(--track-fill)` | nuovo |
| 149 | 1807 | `#interest-source` | `color` | `rgba(255,255,255,.68)` | riga della fonte su pannello scuro | `var(--on-dark-soft)` | nuovo |
| 150 | 1864 | `.europe-table tr.is-highlight > th[scope="row"], … > td:not(.is-italy)` | `background` | `#e6efdf` | riga del governo evidenziato: e' una fascia di sezione, non un'identita' | `var(--surface-soft)` | **corretta** |
| 151 | 1886 | `.income-axis-x, .income-axis-y` | `background` | `#e2edce` | fascia degli assi della mappa dei redditi | `var(--surface-soft)` | 2-bis |

#### Tre note che accompagnano la tabella

1. **Due evidenze della stessa tabella non devono collassare.** `.europe-table .is-italy` (riga 1108)
   e `.europe-table tr.is-highlight` (riga 1864) sono due stati distinti della tabella di `/europa`:
   il primo va su `--row-italy` (blue-87), il secondo su `--surface-soft`. Mandarli entrambi su
   `--surface-soft`, come faceva la prima stesura di questa tabella, li renderebbe identici.
2. **La banda a strisce di `/redditi` sparisce se i due stop coincidono.** Riga 1337
   (`.income-rank-band`) è `repeating-linear-gradient(135deg, var(--lime) 0 6px, #90b446 6px 8px)`:
   con `--lime` → `--on-dark-accent`, il secondo stop deve andare su `--primary-mid`, non sullo
   stesso token, o le strisce spariscono.
3. **`i.mix-financial` è dichiarato due volte** (riga 590 con `var(--blue)` e riga 1722 con
   `#4f9bb5`, che vince): le due regole vanno unite, o la rinomina `--blue` → `--stack-3` non ha
   effetto su quel selettore.

### 2-ter. Decisione 11 — le 28 ombre, una per una

| Riga | Elemento | Oggi | Destinazione | Perché |
|---|---|---|---|---|
| 163 | `.nav-group-toggle.is-current` | `inset 0 -2px 0 var(--green)` | `--ring-tab-current` | non è un'elevazione: è il bordo della scheda attiva |
| 166 | `.nav-group-links` (tendina) | `var(--shadow)` | `--elevation-medium` | un menu a tendina non ha bisogno del peso massimo |
| 209 | `.button-primary` | `0 10px 25px rgba(22,79,54,.2)` | **nessuna ombra** | nel sistema i bottoni sono piatti |
| 214 | `.hero-panel` | `var(--shadow)` | `--elevation-high` | elemento hero, scala massima |
| 236 | `.sankey-shell` | `0 18px 55px rgba(23,37,30,.07)` | `--elevation-high` | il grafico principale della home |
| 246 | `.live-dot` | `0 0 0 4px rgba(201,240,106,.23)` | `--halo-live` | alone di evidenza, non elevazione |
| 308 | `.topic-card:hover` | `0 16px 35px rgba(23,37,30,.08)` | `--elevation-medium` | scheda che si solleva al passaggio |
| 332 | `.driver-panel` | `0 18px 55px rgba(23,37,30,.06)` | `--elevation-high` | contenitore di sezione |
| 466 | `.question-card[aria-selected=true]` | `0 10px 25px rgba(22,79,54,.16)` | `--elevation-medium` | scheda selezionata |
| 467 | `.analysis-playground` | `var(--shadow)` | `--elevation-high` | contenitore dell'explorer |
| 497 | `.flow-step` | `0 12px 28px rgba(23,37,30,.06)` | `--elevation-medium` | scheda in fila |
| 512 | `.data-bubble:hover/.selected` | `0 15px 28px rgba(23,37,30,.14)` | `--elevation-medium` | bolla sollevata |
| 522 | `.stack-bar` | `inset 0 0 0 1px rgba(23,37,30,.08)` | `--inset-hairline` | contorno interno, non elevazione |
| 540 | `.bar-list-detail` | `var(--shadow)` | `--elevation-medium` | pannello in linea, non flottante |
| 573 | `.meter-line` | `inset 0 2px 4px rgba(23,37,30,.12)` | `--meter-groove` | scanalatura del binario |
| 574 | `.meter-marker` | `0 12px 25px rgba(23,37,30,.2)` | `--elevation-medium` | perno sollevato |
| 611 | `.tax-receipt` | `var(--shadow)` | `--elevation-medium` | scheda di contenuto |
| 730 | `.search-field:focus-within` | `0 0 0 3px rgba(22,79,54,.1)` | `--ring-focus-soft` | anello morbido, non elevazione |
| 744 | `.dataset-card:hover` | `0 16px 35px rgba(23,37,30,.08)` | `--elevation-medium` | scheda che si solleva |
| 832 | `dialog` | `0 40px 100px rgba(0,0,0,.35)` | `--elevation-high` | oggi è più pesante del massimo del sistema, si scala |
| 865 | `.toast` | `var(--shadow)` | `--elevation-medium` | notifica flottante |
| 909 | `.site-header nav.open` | `var(--shadow)` | `--elevation-medium` | pannello mobile |
| 913 | `.nav-group-toggle.is-current` (mobile) | `none` | invariato | coerente |
| 915 | `.nav-group-links` (mobile) | `none` | invariato | coerente |
| 1129 | `.europe-history-legend button[aria-pressed=false] i` | `inset 0 0 0 2px var(--chip, currentColor)` | **invariata, nessun token** | il colore viene da `--chip`, impostato **inline** sul bottone (`europe.ts:578`, `:608`, `come-va.ts:1072`). Una custom property si risolve sull'elemento in cui è dichiarata: `var(--chip)` scritta in `:root` cercherebbe `--chip` su `:root`, non lo troverebbe, e i discendenti erediterebbero il valore già calcolato — la legenda dei paesi diventerebbe monocroma su `/europa` e `/crescita`. **Regola generale: un valore che dipende da una variabile impostata inline sull'elemento resta nella regola.** La riga non contiene né esadecimali né `rgba(`, quindi passa il cancello della fase 2 così com'è |
| 1261 | `.income-cell-button:hover` | `inset 0 0 0 2px var(--green)` | `--ring-hover` | anello di passaggio |
| 1263 | `.income-table button[aria-expanded=true]` | `inset 0 -3px 0 var(--green)` | `--ring-active` | bordo di stato attivo |
| 1697 | `.scenario-legend i` | `inset 0 0 0 1px rgba(23,37,30,.45)` | `--inset-legend` | contorno di contrasto della pastiglia |

---

## 3. Tabella di rinomina: token e campi `THEME`

Le due colonne si cambiano **insieme**, nello stesso commit (fase 2): `read()` in
`src/site/theme.ts` lancia un `Error` con il nome della variabile se questa non esiste in `:root`, e
il secondo test di `test/theme.test.ts` verifica che ogni variabile letta sia dichiarata.

### 3.1 Token che cambiano nome

| Vecchio | Nuovo | Campo `THEME` | Note |
|---|---|---|---|
| `--green` | `--primary` | `green` → `primary` | 136 usi CSS, 4 TS |
| `--green-dark` | `--surface-dark` (superficie, 8 usi) | `greenDark` → `surfaceDark` | |
| `--green-dark` | `--primary-strong` (testo su chiaro) | — | solo `styles.css:1440` `.come-va-values b` e `:1862` `.income-axis-x/-y` |
| `--green-mid` | `--stack-2` | `greenMid` → `stack2` | 2 usi CSS + `STACK_COLORS[1]` |
| `--lime` | `--on-dark-accent` | `lime` → `onDarkAccent` | 29 usi CSS, 2 TS |
| `--italy-red` | `--negative` / `--selected` / `--pointer` / `--sankey-gap` | `italyRed` → `negative`, `selected`, `pointer`, `sankeyGap` | smistamento in 3.4 |
| `--error-red` | `--error-ink` | — | |
| `--orange` | `--forecast` | `orange` → `forecast` | |
| `--teal` | `--accent` | `teal` → `accent` | `regioni.ts:40 TEAL` |
| `--blue` | `--stack-3` | `blue` → `stack3` | usato solo in `STACK_COLORS[2]` |
| `--hairline` | `--axis-line` (grafici) | `hairline` → `axisLine` | |
| `--hairline` | `--line` (bordi di scheda) | — | |
| `--green-area` | `--primary-area` | `greenArea` → `primaryArea` | |
| `--green-fill` | `--primary-fill` | `greenFill` → `primaryFill` | |
| `--red-fill` | `--negative-fill` | `redFill` → `negativeFill` | |
| `--lime-area` | `--on-dark-accent-area` | `limeArea` → `onDarkAccentArea` | è l'alone di `--on-dark-accent` (blue-77 `#94c4f5`), **non** di `--accent` (teal-32): il nome deve dire il colore che contiene, o si ripete la bugia che la rinomina di `--green` serve a togliere. In `theme.ts` il campo si sposta nel gruppo «Sopra i pannelli scuri», accanto a `onDarkAccent` |
| `--section-green`, `--panel-green`, `--detail-green`, `--wash-green`, `--tint-cream` | `--surface-soft` | — | cinque superfici in una |
| `--track-grey` | `--surface-track` | — | |
| `--shadow` | `--elevation-low/-medium/-high` | (nuovo) `elevationMedium` | sezione 2-ter |
| `--radius: 22px` | `--radius: 4px` + `--radius-rounded` + `--radius-pill` + `--radius-mark` | — | |

### 3.2 Token che tengono il nome e cambiano valore

`--paper`, `--card`, `--white`, `--ink`, `--muted`, `--on-dark-soft`, `--line`, `--line-soft`,
`--axis-text`, `--grid`, `--track-fill`, `--pointer`, `--zero-line`, `--baseline`,
`--band-boundary`, `--compare-band`, `--compare-band-dark`, `--band-alt`, `--band-selected`,
`--band-halo`, `--forecast-band`, `--forecast-label`, `--on-dark-axis`, `--on-dark-axis-line`,
`--on-dark-grid`, `--on-dark-label`, `--on-dark-border`, `--italy-blue`, `--aggregate-grey`,
`--bar-grey`, `--employed`, `--unemployed`, `--inactive`, tutti i `--sankey-*` esistenti,
`--font-sans`, `--font-display`. `--country-1..4` restano identici anche nel valore.

### 3.3 Token nuovi

`--surface-soft`, `--surface-track`, `--surface-dark`, `--ink-secondary`, `--primary-hover`,
`--primary-strong`, `--primary-active`, `--primary-soft`, `--primary-mid`, `--primary-light`,
`--accent`, `--accent-deep`, `--accent-darker`, `--secondary`, `--secondary-deep`,
`--secondary-darker`, `--secondary-darkest`, `--secondary-light`, `--success`, `--success-bg`,
`--success-ink`, `--warning`, `--warning-bg`, `--warning-ink`, `--negative`, `--negative-ink`,
`--error-bg`, `--error-ink`, `--focus`, `--focus-inverse`, `--focus-width`, `--focus-offset`,
`--selected`, `--selected-inverse`, `--pointer-inverse`, `--line-strong`, `--axis-line`,
`--on-dark`, `--on-dark-muted`, `--on-dark-accent`,
`--on-dark-fill`, `--on-dark-divider`, `--primary-area`, `--primary-fill`, `--negative-fill`,
`--on-dark-accent-area`, `--forecast`, `--stack-1`, `--stack-2`, `--stack-3`, `--sankey-gap`,
`--row-italy`, `--backdrop`,
`--radius-rounded`, `--radius-pill`, `--radius-mark`, `--elevation-low`, `--elevation-medium`,
`--elevation-high`, `--ring-focus-soft`, `--ring-tab-current`, `--ring-hover`, `--ring-active`,
`--inset-hairline`, `--inset-legend`, `--meter-groove`, `--halo-live`,
`--font-mono`, `--tracking-short`, `--tracking-narrow`, `--tracking-tight`, `--leading-title`,
`--leading-body`, `--measure`, `--flag-green`, `--flag-white`, `--flag-red`, `--mark-green`,
`--mark-white`, `--mark-red`. Totale del blocco: **143 dichiarazioni** (142 nella prima stesura,
meno `--inset-chip` che sparisce, più `--row-italy` e `--backdrop`).

I tre token nuovi rispetto alla prima stesura, con la ragione:

| Token | Valore | Perché |
|---|---|---|
| `--row-italy` | `#bfdfff` (blue-87, `color-background-primary-light`) | il fondo della riga e della colonna dell'Italia nelle tabelle di confronto (`styles.css:1084`, oggi `#dcebfb` fuori sistema). `--ink` sopra 12,61:1, il bordo `--primary` sopra 4,03:1. Il divieto del sistema («primario su primary-light») riguarda il testo, che qui è `--ink` |
| `--backdrop` | `rgba(23, 50, 77, 0.75)` | il velo dietro la finestra modale (`dialog::backdrop`, `styles.css:836`). **Valore del portale, non del sistema**: `.italia` non pubblica un token di scrim (cercato in `docs/design-system-italia.md`: backdrop, scrim, overlay, modale, dialog — zero risultati). Costruito sulla stessa terna slate-20 `rgb(23,50,77)` di `--grid`, `--track-fill`, `--band-alt`, `--band-boundary`, `--inset-hairline` e `--meter-groove`, così non aggiunge una sesta terna al file |
| `--on-dark-accent-area` | `rgba(148, 196, 245, 0.16)` | è il rinominato `--accent-area`, non un token in più: vedi 3.1 |

### 3.4 I sette siti di `THEME.italyRed`, smistati

Sette occorrenze verificate con `grep -rn "THEME.italyRed" src/site/`: `charts.ts:442`, `:450`,
`:497`, `:867`; `home.ts:518`, `:565`; `regioni.ts:39`. Sei righe, sette siti.

| File:riga | Che cosa disegna | Nuovo campo |
|---|---|---|
| `src/site/app/home.ts:565` | bordo del nodo sankey selezionato (`itemStyleFor`) | `THEME.selected` |
| `src/site/app/home.ts:518` | colore del nodo «Da finanziare» | `THEME.sankeyGap` |
| `src/site/app/charts.ts:497` | `axisPointer` / cursore verticale | `dark ? THEME.pointerInverse : THEME.pointer` |
| `src/site/app/charts.ts:442` e `:450` | punto e anno selezionato, due rami | vedi i due rami scritti per esteso qui sotto |
| `src/site/app/charts.ts:867` | barra selezionata della classifica orizzontale | `THEME.selected`; nello stesso punto `THEME.green` → `THEME.primary` |
| `src/site/regioni.ts:39` (`RED`) | residuo fiscale negativo | `THEME.negative` |

**Correzione:** la prima stesura aveva una riga «`charts.ts` | serie o barra negativa |
`THEME.negative`» che non corrisponde a nessun sito. In `charts.ts` le occorrenze sono esattamente
quattro (442, 450, 497, 867) e la :867 è la barra **selezionata**.

**I due rami di `charts.ts:442`/`:450`, scritti per esteso.** Applicare alla lettera
«`THEME.selectedInverse` nel ramo scuro» darebbe `color: white` **e** `borderColor: white`: il doppio
anello sparisce, e il punto diventa un pallino piatto.

```ts
// ramo dark: true (charts.ts:442)
selected: { color: THEME.selectedInverse, borderColor: THEME.surfaceDark, borderWidth: 2 }
// ramo chiaro (charts.ts:450)
selected: { color: THEME.selected, borderColor: THEME.white, borderWidth: 2 }
```

L'anello serve a staccare il punto **dalla linea che ci passa sotto**, non a farsi vedere sul fondo:
nel ramo chiaro è il colore della scheda, nel ramo scuro è il colore del pannello (`--surface-dark`,
che è davvero il fondo dei due soli grafici `dark: true`, `home.ts:1125` dentro `.history-panel` e
`debt.ts:134` dentro `.analysis-card-dark`). Nucleo bianco sul fondo scuro 13,13:1; nucleo
`--selected` su `--card` 17,40:1.

E `charts.ts:867` diventa
`itemStyle: { color: item.key === selectedKey ? THEME.selected : THEME.primary, borderRadius: THEME.radiusPill }`.
Il rename `--red-fill` → `--negative-fill` (`redFill` → `negativeFill`) è una cosa diversa e sta
nella tabella 3.1.

### 3.5 Campi `THEME` da aggiungere

`primary`, `surfaceDark`, `onDark`, `onDarkAccent`, `accent`, `negative`, `selected`, `selectedInverse`,
`pointerInverse`, `axisLine`, `forecast`, `primaryArea`, `primaryFill`, `negativeFill`,
`onDarkAccentArea`, `stack1`, `stack2`, `stack3`, `sankeyGap`, `elevationMedium`, `fontSans`,
`fontMono`, `radius`, `radiusPill` (questi due numerici, sezione 5.4).
I campi `axisLine`, `pointerInverse`, `surfaceDark` e `onDark` erano già in elenco e diventano
obbligatori per il tooltip unico (sezione 5.2).
Campi da rimuovere: `green`, `greenDark`, `greenMid`, `lime`, `italyRed`, `orange`, `teal`, `blue`,
`hairline`, `greenArea`, `greenFill`, `redFill`, `limeArea`.

`STACK_COLORS` in `src/site/app/charts.ts:697` diventa
`const STACK_COLORS = [THEME.stack1, THEME.stack2, THEME.stack3] as const;`.

### 3.6 Documenti che diventano falsi con il primario nuovo

Vanno aggiornati **nello stesso commit della fase 2** — con l’eccezione del file di memoria, che
vive fuori dal repository sotto `~/.claude/projects/` e si aggiorna nello stesso passaggio ma non
entra nel commit. Altrimenti restano tre testi che descrivono
un sito che non esiste più:

- `CLAUDE.md:72` — cita `THEME.green` come primo esempio dell'oggetto `THEME`.
- `docs/design-system-italia.md`, tabella «Dove il portale confligge con il design system» — undici
  righe che descrivono lo stato di prima (primario verde, raggio 22px, ombra `0 24px 60px`, carta
  calda, rosso `#b64b3e`, link senza sottolineatura, carattere `Segoe UI`). Diventa una tabella
  «Dove il portale devia, e perché», con le deviazioni dichiarate: `--muted` slate-36, teal su fondo
  chiaro, fascia tricolore, marchio, tavolozza dei paesi, pavimento di 11px nei grafici.
- `C:/Users/feder/.claude/projects/C--Users-feder-Developer-come-siamo-messi/memory/italia-azzurra-nei-confronti.md`
  — dice «Italia #0066cc nei confronti, il verde resta il colore del sito». Da riscrivere: il
  primario è il Blu Italia, l'Italia lo condivide e si distingue per spessore, marcatore, bordo di
  4px ed etichetta.
- `README.md` e `analyses.md` — nessuna descrizione del verde, ma il README va riletto per la
  sezione fonte/inferenza (i colori nuovi non cambiano nessun dato).

---

## 4. Tabella tipografica

### 4.1 Dimensioni: valore attuale → px nuovo

La scala del sistema è 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56 px. Oggi ci sono **104
dichiarazioni sotto 12px**, la più piccola `.source-seal span { font-size: .48rem }` a
`styles.css:229` (≈7,7px).

| rem oggi | px oggi | px nuovo | Ruolo del sistema |
|---|---|---|---|
| `.48` `.52` `.58` `.6` `.61` `.62` `.63` `.64` `.65` | 7,7 – 10,4 | **12** | Etichetta, peso 600, interlinea 1,1 |
| `.66` `.67` `.68` `.7` `.71` `.72` `.74` `.75` | 10,6 – 12,0 | **12 o 14, per ruolo** (vedi 4.2) | Etichetta (12/600) o Didascalia (14/400) |
| `.76` `.77` `.78` `.79` `.8` `.82` `.83` `.84` `.85` `.86` `.87` `.875` `.88` | 12,2 – 14,1 | **14** | Didascalia, interlinea 1,3 |
| `.9` `.92` `.95` `1` `1.02` | 14,4 – 16,3 | **16** | Corpo, interlinea 1,5 |
| `1.05` `1.08` `1.1` `1.15` | 16,8 – 18,4 | **18** | Corpo large / H6 |
| `1.2` `1.25` `1.3` | 19,2 – 20,8 | **20** | H5 / Lead |
| `1.35` `1.4` `1.45` `1.5` `1.55` | 21,6 – 24,8 | **24** | H4 / Lead large |
| `1.65` | 26,4 | **28** | H3 |
| `2` | 32 | **32** | H2 |
| `2.25` | 36 | **40** | H1 base (pareggio 32/40 risolto verso l'alto per i titoli) |

I 28 `clamp()` si convertono estremo per estremo con la stessa tabella, tenendo il termine `vw` in
mezzo. Tre casi vanno scritti esplicitamente:

| Selettore | Oggi | Nuovo |
|---|---|---|
| `.hero h1` | `clamp(4rem, 7vw, 6.8rem)` = 64–109px | `clamp(40px, 5vw, 56px)`, `line-height: var(--leading-title)`, `letter-spacing: var(--tracking-tight)` |
| `.data-bubble` (numero) | `clamp(.9rem, calc(var(--size) * .13), 1.4rem)` | `clamp(14px, calc(var(--size) * .13), 24px)` |
| `.data-bubble` (etichetta) | `clamp(.62rem, calc(var(--size) * .066), .74rem)` | `clamp(12px, calc(var(--size) * .066), 14px)` |

**Il rischio principale del piano** è questa tabella: portare le note da ~11px a 14px allarga il
testo del 27% e cambia il punto in cui va a capo ogni scheda a 390px. Per questo l'aumento del corpo
delle **note** (non delle etichette) va in un sotto-commit suo, annullabile, dentro la fase 3.

### 4.2 La banda ambigua `.66–.75rem`: il ruolo decide

Circa 66 dichiarazioni. Regola: **etichetta → 12px peso 600; nota, didascalia o frase → 14px peso
400.** È etichetta ciò che oggi è maiuscolo, breve (1–4 parole) e accompagna un valore; è nota ciò
che è una frase con verbo.

| → 12px, peso 600 (etichetta) | → 14px, peso 400 (nota o didascalia) |
|---|---|
| `.history-copy label span`, `.detail-kicker`, `.detail-change span`, `.account-kpi small`, `.history-comparison span`, `.topic-card small`, `.analysis-toolbar > span`, `.analysis-controls span`, `.driver-summary span`, `.analysis-card-value span`, `.wealth-placement-headline span`, `.playground-controls span`, `.playground-readout span`, `.flow-step span`, `.tax-inputs label span`, `.tax-line-sub-title`, `.tax-contrib-cards span`, `.tax-facts-grid span`, `.execution-grid span`, `.next-grid span`, `.catalog-tools label > span`, `.content-badge`, `.dataset-facts b`, `.atlas-card dt`, `.card-kicker`, `.coverage-head`, `.footer-group > p`, `.dialog-theme`, `.dialog-facts span`, `.come-va-select span`, `.dataset-card > .dataset-theme`, `.income-axis-x`, `.income-axis-y` | `.sankey-note`, `.account-source-note`, `.analysis-boundary`, `.come-va-note`, `.come-va-legend`, `.europe-method p`, `.income-rank-source`, `.tax-receipt header p`, `.bubble-group > p`, `.atlas-card-head p`, `.dataset-card p`, `.method-section p`, `.related-questions p`, e ogni `small`/`p` che contenga una frase con verbo |

Nel dubbio: se la stringa finisce con un punto, è una nota.

### 4.3 `letter-spacing`: 93 dichiarazioni

- **45 positive** (`.02em` … `.16em`), di cui 42 abbinate a `text-transform: uppercase`: tutte a
  **zero** (si cancella la dichiarazione). Il tracking positivo esiste solo per rendere leggibile il
  maiuscolo continuo; in minuscolo peggiora la lettura.
- **47 negative** (`-.02em` … `-.08em`): diventano token, scelti sulla **dimensione resa**, non sul
  valore in em. In em un titolo che cresce con `clamp()` stringe le lettere sempre di più: sulla
  home `-.055em` su 109px vale −6px.

| Dimensione resa | Token | Valore |
|---|---|---|
| ≥ 40px | `--tracking-tight` | `-2px` |
| 28 – 32px | `--tracking-narrow` | `-1.3px` |
| 20 – 24px | `--tracking-short` | `-1px` |
| < 20px | — | `0` (si cancella la dichiarazione) |

- 1 dichiarazione `letter-spacing: 0` esistente: resta.

### 4.4 Le 45 maiuscole → sentence case

Le 42 regole CSS, **numerazione di oggi** (sezione 0): `styles.css` righe 221, 258, 261, 279, 284,
294, 309, 322, 337, 348, 358, 363, 369, 389, 466, 500, 508, 523, 532, 565, 629, 637, 666, 678, 689,
709, 719, 751, 770, 777, 794, 798, 801, 813, 826, 844, 863, 869, 935, 1454, 1583, 1886. Controprova:
`grep -c 'text-transform: *uppercase' public/styles.css` → 42.

Le 3 stringhe già maiuscole nel sorgente: `src/site/app/home.ts:635-636`, `` t`ENTRATE PREVISTE` ``,
`` t`SPESE AUTORIZZATE` ``, `` t`CONTO DELLO STATO` `` → `` t`Entrate previste` ``,
`` t`Spese autorizzate` ``, `` t`Conto dello Stato` ``. **Costo i18n: tre chiavi da cancellare
(`en.ts:53`, `:1418`, `:1419`) e nessuna nuova.** Le tre in sentence case esistono già
(`en.ts:42` «Expected revenue», `:43` «Authorised spending», `:52` «State account») e sono già usate
da `home.ts:323`, `:330`, `:594`: aggiungerle una seconda volta duplicherebbe una chiave
nell'oggetto letterale.

Sostituzione per ognuna delle 42:

| Gruppo | Selettori (numerazione di oggi) | Sostituzione |
|---|---|---|
| Occhielli | `.eyebrow` (221), `.detail-kicker` (279), `.analysis-number` (358), `.card-kicker` (813), `.footer-group > p` (844), `.dialog-theme` (863) | togliere `text-transform` e `letter-spacing`; **peso 700**; colore `var(--primary)` (o `var(--on-dark-accent)` dentro un pannello scuro) |
| Etichette e intestazioni di riquadro | le altre **33**, numerazione di oggi: righe 258, 284, 294, 309, 322, 337, 348, 363, 369, 389, 466, 500, 508, 523, 532, 565, 629, 666, 678, 689, 709, 719, 751, 770, 777, 794, 798, 801, 826, 869, 1454, 1583, 1886 | togliere `text-transform` e `letter-spacing`; **peso 600**; colore `var(--muted)` salvo dove già più scuro |

Controprova aritmetica: 6 occhielli + 3 righe speciali + 33 etichette = **42**. Il piano scriveva
«tutte le altre 35», e chi eseguiva cercava due selettori che non esistono.
| `.sankey-toolbar` (237) | applica `uppercase` al **contenitore** e lo eredita su bottoni, link «← Indietro», etichetta «Anno» e sulla frase intera `.sankey-hint` | togliere del tutto: nessuna regola figlia lo neutralizza oggi |
| `.tax-receipt header p` (613) | mette in maiuscolo una **frase** generata da `tax-receipt.ts:87` | togliere; è anche una nota → 14px peso 400 |
| `.nav-group-toggle` in `@media max-width: 1020px` (911) | override mobile | togliere; la barra non cambia struttura né comportamento (vincolo c) |

---

### 4.5 Pesi — consuntivo, non lavoro da fare

I woff2 auto-ospitati di Titillium Web hanno **400, 400 corsivo, 600 e 700**. Non hanno 800, non
hanno 900, non hanno pesi sotto 400. Roboto Mono ha **400 e 500**.

**Che cosa succede a un peso mancante, misurato e non supposto:** con un `@font-face` che dichiara
una faccia a 700, un `font-weight: 800` **non** attiva la sintesi del grassetto finto (quella scatta
solo se la famiglia non ha nessuna faccia abbastanza grassa). Il motore di matching sceglie la 700 e
la mostra: ogni «800» e l'unico «900» rendono come un **700**, non come un finto grassetto deforme.
Il costo non è la deformazione: è la **gerarchia**, dove un 800 stava accanto a un 700.

**Stato: già fatto** dal commit «feat(design): Titillium Web e Roboto Mono, pesi allineati ai file veri». `grep -c 'font-weight: *800' public/styles.css` → **0**;
idem per 900. Erano **77 righe** (76 a 800, 1 a 900, la freccia `→` fra le caselle del percorso).
Resta da **verificare a occhio** che le nove perdite di gerarchia qui sotto non si vedano, e da
applicare la compensazione dove si vedono.

#### Le sei perdite più serie in CSS (colore e corpo erano già uguali al vicino a 700)

| Riga (oggi) | Selettore | Vicino a 700 | Compensazione se si vede |
|---|---|---|---|
| 1886 | `.income-axis-x`, `.income-axis-y` | `.income-axis-y small` (riga 1894), **annidato dentro, stesso colore**, corpo .68 contro .72rem | colore diverso per il figlio |
| 1812 | `#interest-value b.wordy` | esiste **apposta** per superare un `b.wordy` a 700 identico altrove nel sito (riga 510): la sua ragion d'essere sparisce | colore più saturo o corpo (alzare il `clamp`) |
| 827 | `.status` (pillola Diretto/Derivato/Limitato) | `.coverage-row > strong` (700, 1rem) nella stessa riga a griglia | già attenuata da fondo e colore propri per stato |
| 770 | `.content-badge` | `.edition-count` (riga 772, 700, .7rem), fratello diretto | fondo pillola proprio; se serve, colore più saturo |
| 764 | `.view-switch button` | `.reset-button` (riga 761, 700, .8rem), fratello in `.result-actions` | lettering |
| 844 | `.footer-group > p` | `.footer-group a` (riga 845, 700, .9rem), fratello diretto | lettering (da .12em a .15em) |

#### I tre siti lato ECharts, che la fase 5 deve ancora sistemare

I moduli `src/site` **non** sono stati toccati dal commit dei font: gli **8** `fontWeight: 800`
sono ancora lì (`home.ts:582`, `:592`, `:625`, `come-va.ts:560`, `europe.ts:684`, `:686`,
`regioni.ts:714`, `:1040` — otto, non i sette contati dal verificatore, che aveva saltato
`come-va.ts:560`). Cinque sono sicuri (il vicino non è a 700). Tre no:

- **`come-va.ts:560` — il caso più diretto.** È `fontWeight: selected ? 800 : 700` sulla **stessa**
  etichetta: portare l'800 a 700 rende il governo selezionato tipograficamente **identico** agli
  altri. Non si risolve con un 700 piatto. Restano il colore (`C.dark` contro `C.eu`) e l'alone
  (`textBorderWidth: 3`); la compensazione è **il corpo**: `fontSize` maggiore per il selezionato,
  oggi identico.
- **`regioni.ts:1040`** — l'etichetta «Italia [valore]» sulla `markLine` contro l'`axisLabel` della
  colonna valori (`:1013`, 700, 11-12px), **stesso colore `INK`**, corpo quasi identico.
  Compensazione: il colore (il primario, coerente con «Italia in azzurro») o il corpo a 12-13.
- **`home.ts:625`** — le intestazioni di colonna del sankey contro `nodeLabel()` (700, 10-12px),
  nella pagina più vista. Doppiamente attenuate (colore `muted` contro `ink`, testo in maiuscolo),
  ma dopo la decisione 13 il maiuscolo sparisce e resta solo il colore. Compensazione: lettering.

#### Cinque pesi intermedi senza faccia propria, ancora da decidere

Non erano nella richiesta (né ≥800 né <400) ma è lo stesso meccanismo. **Decisione, non
«probabilmente»:** per le regole di matching CSS un peso richiesto fra 400 e 500 escluso prende la
faccia più vicina verso il basso, e un peso oltre 500 prende la più vicina verso l'alto; quindi 650
rende come **700** e 500 come **400**. Si scrivono i valori veri, così il file non promette gradi
che non esistono:

| Riga (oggi) | Selettore | Oggi | Nuovo |
|---|---|---|---|
| 1277 | `.income-cell-button, .income-band-button` | 650 | **700** |
| 1312 | `.income-form label` | 650 | **700** |
| 1351 | `.income-method summary` | 650 | **700** |
| 1381 | `.income-table thead th` (mobile) | 650 | **700** |
| 1331 | `.income-result-card h3` | 500 | **400** |

(La riga 194, `.nav-group-links a span`, è a 500 e appartiene alla barra: **non si tocca**, vincolo
(c) — e comunque 500 su Titillium rende 400 già oggi.)

#### Un controllo aperto sul monospazio

Roboto Mono ha solo 400 e 500. Tre regole chiedono **700** su carattere monospazio:
`.timeline-compare span` (riga 417, esplicito), `.tax-receipt li b` (riga 650) e `.tax-line-sub b`
(riga 670), queste due via `<b>` con il grassetto di default del browser. Oggi lo stack è
`ui-monospace, "Cascadia Mono", Consolas, monospace`, cioè font di sistema con più gradi. **Quando
`--font-mono` entra in quelle regole, il 700 non esiste più nella famiglia** e il browser lo
sintetizza davvero, perché Roboto Mono si ferma a 500. Da decidere nella fase 3: o quelle tre righe
scendono a 500, o restano sullo stack di sistema. Non verificato a schermo qui.

---

## 5. Specifica dei grafici

### 5.1 Caratteri

`THEME` legge due campi nuovi: `fontSans: read("--font-sans")` e `fontMono: read("--font-mono")`.
Ogni `textStyle` / `axisLabel` / `label` di ECharts riceve `fontFamily: THEME.fontSans`; **gli assi
numerici, le etichette di valore e le cifre dentro le etichette ricevono `THEME.fontMono`** con
`fontWeight` **mai oltre 500**.

Tre punti hanno Arial scritto a mano e vanno corretti (nessuna delle tre proposte di partenza li
aveva visti; sono nell'inventario):

| File:riga | Oggi | Nuovo |
|---|---|---|
| `src/site/come-va.ts:436` | `const BAND_FONT = "11px Arial, Helvetica, sans-serif";` | `` const BAND_FONT = `11px ${THEME.fontSans}`; `` (e `come-va.ts` carica `theme.ts` solo quando esiste `document`: la costante va spostata dentro la funzione che disegna, o calcolata dopo l'import dinamico) |
| `src/site/come-va.ts:581` | `fontFamily: "Arial, Helvetica, sans-serif"` (label della fascia di governo) | `fontFamily: THEME.fontSans` |
| `src/site/come-va.ts:814` | `fontFamily: "Arial, Helvetica, sans-serif"` (title dei tre pannelli) | `fontFamily: THEME.fontSans` |

`come-va.ts:440` e `:641` compongono la font shorthand del canvas a partire da `BAND_FONT`: seguono
automaticamente.

**Pavimento di 11px nei grafici — deviazione dichiarata.** Il gradino minimo del sistema è 12px, ma
la sua scala è pensata per il testo di pagina, non per le etichette d'asse di un grafico che deve
stare in 390px senza scorrimento orizzontale. Il piano tiene **11px come minimo assoluto** e alza a
11 i due punti che oggi stanno sotto: `home.ts:561` (`compact ? 9 : 11`) e `home.ts:592`
(`compact ? 9 : 12`) diventano `compact ? 11 : …`; `home.ts:554` (`compact ? 10 : 12`) e
`home.ts:625` (`compact ? 10 : 11`) diventano `compact ? 11 : …`; `regioni.ts:865` (`fontSize: 10`)
e `regioni.ts:619/1012` (`compact() ? 10.5 : 12`) salgono a 11. Se a 390px le etichette del sankey
si toccano, si riducono le voci mostrate o si accorciano le stringhe, **non** il corpo.

### 5.2 Tooltip unico

Questa sezione è **riscritta**. La prima stesura diceva che `charts.ts:494`, `charts.ts:740` ed
`europe.ts:638` «lasciano il default della libreria»: è falso, e chi avesse eseguito quella versione
avrebbe scritto `borderColor` e testo chiari sopra un `backgroundColor` scuro rimasto, cioè testo
bianco su fondo bianco su due grafici.

#### 5.2.0 Censimento, rifatto leggendo i file

`grep -rn "tooltip" src/site --include=*.ts`: sette oggetti `tooltip`, sei che disegnano davvero.
Nessun altro file di `src/site` ne scrive: `redditi.ts`, `analyses.ts`, `debt.ts`, `pensions.ts`,
`wealth.ts`, `execution.ts`, `tax-receipt.ts` usano le fabbriche di `charts.ts`.

| # | Sito | Righe | Oggi | Pagine |
|---|---|---|---|---|
| A | `charts.ts` serie storica (`renderEchartsTimeLine`) | 494-507 | **SCURO** (`greenDark`, `borderWidth: 0`, `white` corpo 12; **nessun `confine`**) | home (`home.ts:943` chiaro, `:1121` con `dark: true`), `/debito-pubblico` (`debt.ts:128` `dark: true`, `:335`), `/pensioni` (`pensions.ts:277/431/541`), `/ricchezza` (`wealth.ts:346/705/780/979`), `/analisi` (`analyses.ts:753`) |
| B | `charts.ts` barra a tasselli (`mountStackedBar`) | 740-750 | **SCURO**, `confine: true` già presente a `:742` | `/analisi` (`analyses.ts:393/462/684`) |
| C | `charts.ts` barre orizzontali (`mountCategoryBars`) | 850 | `tooltip: { show: false }` | `/pensioni`, `/debito-pubblico`, `/ricchezza` |
| D | `home.ts` sankey | 637-647 | **SCURO**, `confine: true` già a `:639` | home. **Non era in nessuna delle due liste della prima stesura** |
| E | `europe.ts` costante `tooltip` + 2 spread | 638-649, 659, 763 | **CHIARO**, ma solo perché nessuno gli ha scritto uno stile | `/europa` e il riquadro `data-europe="debt"` dentro `/debito-pubblico` |
| F | `come-va.ts` costante `tooltipBase` + 3 spread | 668-676, 816, 872, 1096 | **SCURO** (`C.dark` = `theme.greenDark`, `come-va.ts:428`) | `/lavoro`, `/crescita`, `/pressione-fiscale` |
| G | `regioni.ts` costante `tooltipStyle` + 3 spread | 538, 585, 833, 971 | **SCURO** (`DARK` = `THEME.greenDark`, `regioni.ts:44`) | `/regioni` |

Gli scuri sono **cinque** e sono identici fra loro; il chiaro è **uno**. Su `europe.ts` «chiaro» vuol
dire i default di ECharts 6.1.0, letti in `public/vendor/echarts.min.js`: fondo `#fff`,
`borderColor #b7b9be` (**1,96:1**, sotto la soglia 3:1 di WCAG 1.4.11), testo `#6d6e73` (5,09:1),
corpo **14** contro i 12 degli altri. Passare al modello chiaro è quindi un miglioramento misurabile,
non un semplice allineamento.

#### 5.2.1 Decisione: tutti e sei al modello chiaro

Il modello scuro **non viene usato da nessuno**. Tenerlo su `come-va.ts` e `regioni.ts` farebbe
leggere a `/lavoro`, `/crescita`, `/pressione-fiscale` e `/regioni` un riquadro diverso da tutte le
altre pagine, contro la promessa «un solo tooltip per tutto il sito». Anche i due grafici con
`dark: true` (`home.ts:1121` dentro `.history-panel`, `debt.ts:128` dentro `.analysis-card-dark`)
prendono il tooltip chiaro: è un riquadro che galleggia sopra la pagina, non una parte del pannello,
e `--card` su `--surface-dark` stacca a **13,13:1**. L'unica cosa che deve seguire il fondo è il
cursore verticale (`axisPointer`), che è disegnato *dentro* l'area del grafico.

#### 5.2.2 Il modello chiaro

```
tooltip: {
  trigger: …,                       // invariato, per sito
  triggerOn: …,                     // invariato dove c'e'
  confine: true,
  backgroundColor: THEME.card,
  borderColor: THEME.axisLine,      // --axis-line, 3,78:1 su --card
  borderWidth: 1,
  borderRadius: THEME.radius,       // 4px, letto dal :root (5.4)
  padding: [8, 12],
  textStyle: { color: THEME.ink, fontSize: 12, fontFamily: THEME.fontSans },
  extraCssText: `box-shadow: ${THEME.elevationMedium};`,
  formatter: …                      // invariato
}
```

**Il bordo è `--axis-line`, non `--border-subtle`.** `--border-subtle` **non esiste** nel `:root`: è
il nome .italia del token, citato dentro il commento di `--line`. Usare `--line` (`#c5c7c9`) darebbe
**1,70:1** su `--card`, cioè un bordo invisibile su un grafico bianco. `--axis-line` (slate-52) è
designato dal `:root` proprio come «linea degli assi **e bordo del tooltip chiaro**», 3,78:1.

**L'ombra deve arrivare da `THEME.elevationMedium`.** Non per un limite di `extraCssText` (non
verificato: il nodo del tooltip sta dentro il contenitore, quindi `var()` probabilmente
risolverebbe), ma perché `test/theme.test.ts:32-38` vieta la sottostringa `rgba(` in ogni
`public/*.js` e `--elevation-medium` è un `rgba`. (Il divieto oggi non copre `public/app/*.js`
perché `readdir` non è ricorsivo, ma copre `public/europe.js`, `public/come-va.js` e
`public/regioni.js`, e la regola di `CLAUDE.md` vale comunque ovunque.)

#### 5.2.3 Che cosa scrivere, sito per sito

**SOST** = sostituisce una proprietà già presente, **AGG** = proprietà oggi assente.

| Sito | Righe | Intervento |
|---|---|---|
| **A** `charts.ts` | 504 | **SOST** `backgroundColor: THEME.greenDark` → `THEME.card` |
| | 505 | **SOST** `borderWidth: 0` → `1` |
| | 506 | **SOST** `textStyle: { color: THEME.white, fontSize: 12 }` → `{ color: THEME.ink, fontSize: 12, fontFamily: THEME.fontSans }` |
| | dopo 504 | **AGG** `borderColor: THEME.axisLine`, `borderRadius: THEME.radius`, `padding: [8, 12]`, `extraCssText` |
| | fra 496 e 497 | **AGG** `confine: true` (oggi manca: a 390px il riquadro esce dal viewport) |
| | 497 | **SOST** `axisPointer … color: THEME.italyRed` → `color: dark ? THEME.pointerInverse : THEME.pointer`. È uno dei sette siti che la 3.4 toglie al rosso; il cursore sta *dentro* l'area del grafico, quindi segue il fondo. La variabile `dark` è in scope (il ramo `palette` sta alle righe 435-450) |
| **B** `charts.ts` | 747, 748, 749 | come A (fondo, bordo, testo) |
| | dopo 747 | **AGG** `borderColor`, `borderRadius`, `padding`, `extraCssText`. `confine: true` è già a `:742`: **non toccare**. Nessun `axisPointer` (trigger `item`) |
| **C** `charts.ts` | 850 | **NESSUN INTERVENTO**: `tooltip: { show: false }` resta |
| **D** `home.ts` | 640, 641, 642 | come A (fondo, bordo, testo) |
| | dopo 640 | **AGG** `borderColor`, `borderRadius`, `padding`, `extraCssText`. `confine: true` è già a `:639` |
| **E** `europe.ts` | 638-649 | **SOLO AGG** (l'oggetto base non ha nessuna proprietà di stile): dopo `confine: true` (640) aggiungere `backgroundColor`, `borderColor`, `borderWidth: 1`, `borderRadius`, `padding`, `textStyle`, `extraCssText`. Si propagano da sole ai due spread di `:660` e `:764`: **non duplicarle lì** |
| **F** `come-va.ts` | 672 | **SOST** `backgroundColor: C.dark` → `theme.card`. Il modulo non importa `THEME`, riceve `theme` da un import dinamico |
| | 673 | **SOST** `borderWidth: 0` → `1` |
| | 674 | **SOST** `textStyle: { color: theme.white, fontSize: 12 }` → `{ color: C.ink, fontSize: 12, fontFamily: theme.fontSans }` (`C.ink` è già `theme.ink`, `:427`) |
| | dopo 672 | **AGG** `borderColor: theme.axisLine`, `borderRadius: theme.radius`, `padding: [8, 12]`, `extraCssText` con `theme.elevationMedium`. **Si scrive `theme.…` diretto, non si aggiungono campi a `ChartColors`**: `ChartColors` esiste per i colori delle serie, e cinque campi in più solo per il tooltip renderebbero due i posti da leggere |
| | 671, 675 | **INVARIATI**: `axisPointer` usa già `C.pointer`, e i grafici di `come-va` stanno tutti su scheda chiara; `confine` c'è già |
| **G** `regioni.ts` | 538 | **SOST l'intera riga**: `const tooltipStyle: RegionsTooltipStyle = { backgroundColor: THEME.card, borderColor: THEME.axisLine, borderWidth: 1, borderRadius: THEME.radius, padding: [8, 12], textStyle: { color: THEME.ink, fontSize: 12, fontFamily: THEME.fontSans }, extraCssText: \`box-shadow: ${THEME.elevationMedium};\`, confine: true };` |
| | 835 | **SOST** `axisPointer … color: INK` → `THEME.pointer`. Oggi il cursore è `--ink` pieno (17,40:1), più pesante delle serie che accompagna |
| | 44 | **CANCELLARE** `const DARK = THEME.greenDark`: dopo la :538 non ha più consumatori e TypeScript segnala la costante inutilizzata |
| | 585, 971 | **INVARIATI**: prendono lo stile dallo spread |

#### 5.2.4 Modello scuro — scritto, non usato

Resta a disposizione **solo** come ripiego per i due render `dark: true` di `charts.ts:494`, se la
verifica visiva boccia il riquadro chiaro sopra il pannello scuro:

```
backgroundColor: THEME.surfaceDark,   // --surface-dark
borderColor: THEME.onDarkBorder,      // 3,91:1: senza, il riquadro si fonde nel pannello sotto
borderWidth: 1,
borderRadius: THEME.radius,
padding: [8, 12],
textStyle: { color: THEME.onDark, fontSize: 12, fontFamily: THEME.fontSans },
extraCssText: `box-shadow: ${THEME.elevationMedium};`
```

`borderWidth: 0`, che la prima stesura chiedeva per il modello scuro, è sbagliato **proprio nel solo
caso in cui servirebbe**: `--surface-dark` sopra `--surface-dark` non ha contorno.

#### 5.2.5 Che cosa deve esporre `theme.ts`

Già presenti e invariati: `card`, `ink`, `white`, `pointer`, `onDarkBorder`.
Da aggiungere (tutti esistono nel `:root`): `axisLine` (`--axis-line`), `fontSans` (`--font-sans`),
`elevationMedium` (`--elevation-medium`), `pointerInverse` (`--pointer-inverse`), `surfaceDark`
(`--surface-dark`), `onDark` (`--on-dark`), più `radius` (5.4).

**Da smaltire nella stessa fase: `greenDark`.** Il `:root` non ha più `--green-dark`, e
`read("--green-dark")` **lancia al caricamento del modulo**. `grep -rn "greenDark" src/site` dà nove
righe: cinque sono i tooltip qui sopra, le altre quattro vanno ripuntate nello stesso commit o la
home si rompe:

- `home.ts:576` `itemStyle: { color: THEME.greenDark }` (nodo centrale del sankey) → `THEME.surfaceDark`
- `home.ts:585` `backgroundColor: THEME.greenDark` (scatola dell'etichetta) → `THEME.surfaceDark`
- `come-va.ts:428` `dark: theme.greenDark` in `chartColors` → `theme.surfaceDark`; il campo `dark`
  **non si cancella**, resta usato a `:560` e `:638`
- `regioni.ts:44` `DARK` → cancellato (vedi 5.2.3)
- `theme.ts:61` e `:126` (dichiarazione e `read`) si cancellano per ultimi

#### 5.2.6 Interfacce TypeScript da estendere

Senza queste modifiche **il commit non compila**: nessuno dei cinque tipi ammette `borderColor`,
`borderRadius`, `padding`, `extraCssText`, né `fontFamily` dentro `textStyle`.

| File | Righe | Tipo | Nota |
|---|---|---|---|
| `src/site/app/charts.ts` | 165-175 | `EChartsTooltip` | campi opzionali, come gli altri |
| `src/site/come-va.ts` | 91-100 | `EChartsTooltip` (omonimo, locale) | qui i campi sono **obbligatori**: i nuovi vanno dichiarati obbligatori, o base e spread divergono |
| `src/site/regioni.ts` | 223-228 | `RegionsTooltipStyle` | tutti obbligatori |
| `src/site/europe.ts` | 139-143 | `EuropeTooltip` | oggi solo `trigger`, `confine`, `formatter`: sette campi nuovi |
| `src/site/app/home.ts` | 461-468 | `SankeyOption.tooltip` (inline) | aggiungere `fontFamily` a `textStyle` |

Vanno estesi anche `EChartsTextStyle` (`charts.ts`), `RegionsTextStyle` (`regioni.ts`) e l'omonimo di
`come-va.ts` per ammettere `fontFamily`.

#### 5.2.7 Verifica d'uscita del tooltip (dentro la fase 5)

1. `grep -rn "greenDark\|green-dark" src/site` → **zero righe**.
2. Nessun `THEME.white` / `theme.white` dentro un oggetto `tooltip`.
3. `backgroundColor` del tooltip pari a `card` in `charts.ts` (due volte), `home.ts`, `europe.ts`,
   `come-va.ts`, `regioni.ts` (una ciascuno).
4. `npm run check` verde, compilazione compresa (le interfacce di 5.2.6).
5. A occhio, a 390px: cinque riquadri che devono sembrare lo stesso riquadro (12.1).

### 5.3 Rampe del sankey

Soglia **3:1** sul fondo `--card`: le etichette dei nodi stanno fuori dal nodo
(`home.ts:553`, `position: side === "source" ? "left" : "right"`, `color: THEME.ink`).

| Corsia | Nodo | Gradino 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| Entrate tributarie | blue-30 (8,33) | blue-20 (12,61) | blue-30 (8,33) | blue-40 (5,57) | blue-48 (4,37) |
| Altre entrate | blue-48 (4,37) | blue-25 (10,27) | blue-40 (5,57) | blue-48 (4,37) | blue-57 (3,27) |
| Spesa corrente | seagreen-19 (7,43) | seagreen-10 (14,37) | seagreen-14 (10,51) | seagreen-19 (7,43) | seagreen-39 (3,69) |
| Conto capitale | teal-26 (4,85) | teal-20 (7,30) | teal-26 (4,85) | teal-32 (3,50) | seagreen-24 (5,38) |
| Avanzo | emerald-25 (4,98) | — | — | — | — |
| «Da finanziare» | `--sankey-gap` = red-50 (5,06) | — | — | — | — |

Il quarto gradino del conto capitale è un prestito **dichiarato**: teal-36 si ferma a 2,72:1 sul
fondo scheda, quindi il teal non ha un passo utile sopra teal-32. Il nodo centrale tiene il fondo
suo, che diventa `THEME.surfaceDark` (bianco sopra a 13,13:1) con la cifra in `THEME.onDarkAccent`
(7,17:1). Il bordo del nodo selezionato passa da `THEME.italyRed` a `THEME.selected`.

### 5.4 `STACK_COLORS`

`[THEME.stack1, THEME.stack2, THEME.stack3]` = blue-25 / blue-40 / blue-57, cioè 10,27 / 5,57 /
3,27 contro il fondo scheda. La regola del testo di `charts.ts:768` resta invariata e dà 10,27 /
5,57 / 5,33. Due aggiunte nello stesso punto: `itemStyle.borderColor` per il tassello non
selezionato passa da `THEME.onDarkBorder` a `THEME.card` (con nove voci la terna si ripete tre volte
sulla stessa barra e due passi scuri adiacenti si toccherebbero senza stacco); il tassello
selezionato prende `THEME.selected` a `borderWidth: 3`.

**Raggi lato ECharts: vengono da `theme.ts`, non da numeri scritti a mano.** Li ha solo il grafico,
non il CSS, quindi sfuggono a un grep su `styles.css`, e scriverli come letterali significa due
sorgenti per lo stesso valore: cambiare `--radius` in `:root` non cambierebbe i grafici. In
`src/site/theme.ts` si aggiungono due campi **numerici** (fase 2, insieme al resto di `theme.ts`):

```ts
  readonly radius: number;      // --radius in pixel: i moduli ECharts vogliono un numero
  readonly radiusPill: number;  // --radius-pill in pixel
```

```ts
  // Raggi: ECharts vuole un numero, il CSS un valore con unità. La conversione avviene qui, una
  // volta sola, così cambiare --radius in :root cambia anche i grafici.
  radius: Number.parseFloat(read("--radius")),          // "4px"  -> 4
  radiusPill: Number.parseFloat(read("--radius-pill")), // "80px" -> 80
```

Otto siti, tutti verificati con `grep -rn "borderRadius" src/site/` — quattro non erano censiti
dalla prima stesura, e `home.ts:585` era in realtà `:587`:

| File:riga | Oggi | Nuovo |
|---|---|---|
| tooltip unico (`charts.ts:494`, `charts.ts:740`, `europe.ts:638`) | assente | `borderRadius: THEME.radius` |
| `charts.ts:764` | `18` / `[18,0,0,18]` / `[0,18,18,0]` | `items.length === 1 ? THEME.radius : index === 0 ? [THEME.radius, 0, 0, THEME.radius] : index === items.length - 1 ? [0, THEME.radius, THEME.radius, 0] : 0` |
| `charts.ts:857` (**mancava**: binario della classifica) | `999` | `THEME.radiusPill` |
| `charts.ts:867` | `999` | `THEME.radiusPill` |
| `home.ts:587` (il piano scriveva `:585`) | `12` | `THEME.radius` |
| `europe.ts:720` e `:744` (**mancavano**: fondini delle etichette) | `3` | `THEME.radius` |
| `regioni.ts:637` (**mancava**) | `[0,4,4,0]` / `[4,0,0,4]` | `row.residual >= 0 ? [0, THEME.radius, THEME.radius, 0] : [THEME.radius, 0, 0, THEME.radius]` |
| `regioni.ts:1024` (**mancava**) | `[0,4,4,0]` | `[0, THEME.radius, THEME.radius, 0]` |

L'aggiunta a `theme.ts` appartiene alla **fase 2**, i siti alla **fase 5**: va scritto, altrimenti
`THEME.radius` non esiste ancora quando la fase 5 lo usa.

**Deviazione dichiarata, nella stessa sezione.** I **corpi** restano numeri letterali: il `:root` non
ha nessun token di dimensione del testo (dichiara solo `--font-sans`, `--font-display`,
`--font-mono`, `--tracking-*`, `--leading-*`, `--measure`), quindi il `fontSize: 12` del tooltip e il
pavimento di 11px nei grafici non hanno una variabile da leggere. Chi cambia la scala tipografica
deve rileggere 5.1 e 5.2. I raggi invece no: vengono da `THEME.radius` e `THEME.radiusPill`.

### 5.5 Tavolozza dei paesi — esito del validatore

```
$ node validate_palette.js "#0066cc,#76388d,#8d2e12,#c17501,#0da26b,#737373" \
      --mode light --pairs all --surface "#ffffff"

Palette (light, surface #ffffff, categorical): 6 slots
  [PASS] Lightness band         all 6 inside L 0.43-0.77
  [FAIL] Chroma floor           below floor (reads gray): [["#737373",0]]
  [PASS] CVD separation         worst all-pairs #737373<->#0da26b dE 8.4 (deutan) - tritan 9.5
  [PASS] Normal-vision floor    worst all-pairs #737373<->#0da26b dE 15.8 (normal)
  [PASS] Contrast vs surface    all 6 >= 3:1
  -> FAILED - fix the marked checks

$ node validate_palette.js "#0066cc,#76388d,#8d2e12,#c17501,#0da26b,#737373" \
      --mode light --pairs all --surface "#f5f5f5"
  ... identico: gli stessi quattro PASS e lo stesso unico FAIL sul Chroma floor.

$ node validate_palette.js "#0066cc,#76388d,#8d2e12,#c17501,#0da26b" \
      --mode light --pairs all --surface "#ffffff"
  -> ALL CHECKS PASS   (la stessa tavolozza senza il grigio)
```

L'unico FAIL è il **Chroma floor del grigio, che è grigio per scelta**: gli aggregati non sono
paesi. Senza il grigio la tavolozza dà ALL CHECKS PASS. Controprova sulla scelta del grigio:
slate-44 `#5c6f82` contro il Blu Italia dà `[FAIL] Normal-vision floor dE 14,0` (pavimento 15),
gray-45 `#737373` risale a 15,8.

**Il grigio è però passato a gray-32 `#525252`** (decisione 2, dopo la verifica avversaria): gray-45
reggeva l'etichetta «UE-27» solo su `--card` (4,74:1) e scendeva a 4,35:1 su `--paper` e 4,01:1 su
`--surface-track`. **APERTO, da chiudere prima della fase 2:** il validatore non è stato rieseguito
sulla terna con gray-32. Il controllo che dipende dalla chiarezza del grigio è il **Lightness band**
(banda L 0,43–0,77); il Chroma floor resterà FAIL comunque, perché il grigio è grigio per scelta.
Comando da rilanciare:

```
$ node validate_palette.js "#0066cc,#76388d,#8d2e12,#c17501,#0da26b,#525252" \
      --mode light --pairs all --surface "#ffffff"
```

**Ripiego, se il Lightness band fallisce con gray-32:** gray-45 resta per i **riempimenti** (grafica,
minimo 4,0086:1 sulle quattro superfici, sopra il 3:1) e l'**etichetta «UE-27»** passa a `--muted`
(slate-36, minimo 5,94:1). Non è un ruolo spezzato inventato qui: è lo stesso schema che il `:root`
usa già quando dice «il nome accanto al pallino resta in `--muted`» per la legenda di `/lavoro`.

**Fusione di `--bar-grey` in `--aggregate-grey`** (verificata, non asserita): l'unico grafico in cui
un aggregato e le barre «altri paesi» convivono è la classifica di `/europa`, dove le barre sono
piene (`europe.ts:695`) e l'aggregato è una **markLine tratteggiata con alone bianco e la scritta
«UE-27» accanto** (`europe.ts:711-720`). Forma diversa più etichetta diretta: il veicolo non
cromatico c'è già.

### 5.6 Serie di /lavoro

```
$ node validate_palette.js "#0066cc,#cc334d,#089994" --mode light --pairs all --surface "#ffffff"
  [PASS] Lightness band / Chroma floor / Contrast vs surface
  [PASS] CVD separation      worst #089994<->#cc334d dE 10.3 (deutan) - tritan 9.1
  [PASS] Normal-vision floor worst #089994<->#0066cc dE 18.9 (normal)
  -> ALL CHECKS PASS
```

Occupati `--primary`, disoccupati `--negative`, inattivi `--accent`. Nessuna modifica a
`come-va.ts:753` e `:907`: il colore sta già sull'`<i>`, che `styles.css:1444` disegna come un
trattino di 3px in `currentColor`; il nome accanto resta testo in `--muted` (7,03:1).

### 5.7 Previsioni, cursore, selezione

| Ruolo | Token | Valore | Contrasto |
|---|---|---|---|
| Punto e tratteggio proiettati | `--forecast` | blue-57 | 3,27:1 |
| Scritta «Previsione» | `--forecast-label` | blue-20 | 11,26:1 sopra la fascia |
| Fascia degli anni previsti | `--forecast-band` | `rgba(0,102,204,.08)` | decorativa |
| Cursore del tooltip, grafici chiari | `--pointer` | `rgba(26,26,26,.55)` | 3,90:1 |
| Cursore del tooltip, grafici scuri | `--pointer-inverse` | `rgba(255,255,255,.55)` | 5,11:1 |
| Punto/barra/anno selezionato, chiari | `--selected` | gray-10 | 17,40:1 |
| Punto/barra/anno selezionato, scuri | `--selected-inverse` | bianco | 13,13:1 |
| Linea degli assi, chiari | `--axis-line` | slate-52 | 3,78:1 |
| Linea degli assi, scuri | `--on-dark-axis-line` | `rgba(255,255,255,.42)` | 3,61:1 |

### 5.8 Rampa di calore di /redditi

`styles.css:1242` diventa
`background: color-mix(in srgb, var(--primary-mid) var(--heat), var(--surface-soft)); color: var(--ink);`
e **la regola `.income-table td.heat-dark` sparisce**, insieme alla soglia `heat > 72` di
`src/site/redditi.ts:272`. Motivo misurato: con il tetto sul primario pieno, fra il 78% e il 92%
né il nero né il bianco arrivano a 4,5:1 (all'80%: nero 4,43, bianco 3,93). Con il tetto su blue-57
e il testo sempre `--ink` la rampa va da **16,15:1 a 5,33:1**, monotona, senza bande morte
(appendice A, ultima tabella). Attenzione: `redditi.ts` scrive la custom property inline come
`--heat:100%` **senza spazio**, forma fissata da un test.

---

## 6. Specifica della copia

### 6.1 La regola per gli acronimi

> Lo scioglimento va nella **prima occorrenza in ordine di DOM che stia in HTML statico e che
> nessun JavaScript riscriva**. Le stringhe generate da codice condiviso fra pagine — i `blurb` di
> `NAV_LINKS`, le righe «Fonte: …», il formato di citazione «BDAP · Ragioneria Generale dello
> Stato» — tengono la sigla nuda: sciogliere lì ripeterebbe l'espansione su ogni pagina del sito.
> Forma: **nome per esteso seguito dalla sigla fra parentesi**, come chiede il sistema
> (`Presidenza del Consiglio dei Ministri (PCDM)`), non l'inverso.

Corollario importante: **`#hero-intro` non si tocca.** `renderHeroIntro` (`home.ts:264`) scrive la
frase d'apertura con i numeri dell'ultimo rendiconto — per `AGENTS.md` punto 1 è la risposta, non il
posto di una definizione. L'espansione di MEF va nell'occhiello statico `public/index.html:56`, che
sta sopra nel DOM e che nessun JavaScript sovrascrive.

**Quattro eccezioni**, dove la prima occorrenza è essa stessa generata e non ne esiste una statica
prima: `src/site/regioni.ts:452` (BDAP), `src/site/come-va.ts:1308` (PIL su /pressione-fiscale),
`src/site/app/debt.ts:675` (PIL), `src/site/app/execution.ts:81` (MEF).

### 6.2 Acronimi da sciogliere, pagina per pagina

Testo esatto proposto. Ogni riga in `src/site/**` costa **una chiave nuova e una vecchia da
cancellare** in `src/site/i18n/en.ts`.

| Pagina | Sigla | Punto | Italiano | Inglese |
|---|---|---|---|---|
| `/` | MEF | `public/index.html:56` (occhiello statico) | «I dati del Ministero dell'Economia e delle Finanze (MEF), spiegati» | «Italy's Ministry of Economy and Finance (MEF) data, explained» |
| `/` | ISTAT | `public/index.html:92` | «…la traduce in euro di oggi con l'indice dei prezzi dell'Istituto Nazionale di Statistica (ISTAT): così puoi confrontare anni lontani senza farti ingannare dall'inflazione.» | «…converts them into today's euros using the price index of the Italian National Institute of Statistics (ISTAT), so you can compare distant years without being misled by inflation.» |
| `/` | UE | `public/index.html:164` (copia statica della griglia) | «…confronta tutti i 27 Stati dell'Unione Europea (UE)…» | «…compare all 27 countries of the European Union (EU)…» |
| `/` | PIL | `public/index.html:166` | «Il prodotto interno lordo (PIL) italiano contro la media europea…» | «Italy's gross domestic product (GDP) against the European average…» |
| `/` | IRPEF | `public/index.html:168` | «Stima la tua Imposta sul Reddito delle Persone Fisiche (IRPEF)…» | «Estimate your personal income tax (IRPEF)…» |
| `/le-mie-tasse` | IRPEF | `public/le-mie-tasse.html:57` | «…stimiamo l'Imposta sul Reddito delle Persone Fisiche (IRPEF) che paghi in un anno…» | «…we estimate the personal income tax (IRPEF) you pay in a year…» (riordina l'espansione EN già presente, oggi invertita) |
| `/le-mie-tasse` | INPS | `src/site/app/tax-receipt.ts:221` (eccezione: prima occorrenza generata, `#tax-contrib` precede `#tax-boundary` nel DOM) | «…non vanno allo Stato ma all'Istituto Nazionale della Previdenza Sociale (INPS)…» | «…they don't go to the State but to the National Social Security Institute (INPS)…» |
| `/pensioni` | ISTAT | `public/pensioni.html:58` | «…dati Eurostat (trasmessi dall'Italia tramite l'Istituto Nazionale di Statistica, ISTAT)…» | «…Eurostat data (transmitted by Italy via the National Institute of Statistics, ISTAT)…» |
| `/pensioni` | ESSPROS | `src/site/app/pensions.ts` (riga della fonte, non la didascalia compatta di `:293`) | «Fonte: Eurostat, Sistema europeo di statistiche integrate della protezione sociale (ESSPROS), dati trasmessi dall'Italia tramite ISTAT.» | «Source: Eurostat, European System of integrated Social Protection Statistics (ESSPROS), data transmitted by Italy via ISTAT.» |
| `/debito-pubblico` | ISTAT | `public/debito-pubblico.html:68` | come sopra per ISTAT | come sopra |
| `/debito-pubblico` | PIL | `src/site/app/debt.ts:675` (eccezione) | «…in rapporto al prodotto interno lordo (PIL)…» | «…as a share of gross domestic product (GDP)…» |
| `/debito-pubblico` | UE | `public/debito-pubblico.html:109` | «…i 27 Stati dell'Unione Europea (UE)…» | «…the 27 countries of the European Union (EU)…» |
| `/europa` | UE | `public/europa.html:55` | «…tutti i 27 Stati dell'Unione Europea (UE)…» | «…all 27 countries of the European Union (EU)…» |
| `/regioni` | BDAP | `src/site/regioni.ts:452` (eccezione) | «…Banca Dati delle Amministrazioni Pubbliche (BDAP)…» | «…Banca Dati delle Amministrazioni Pubbliche (BDAP), the MEF's open-data catalogue…» |
| `/regioni` | CPT | `src/site/regioni.ts:520` | «…Conti Pubblici Territoriali (CPT) della Presidenza del Consiglio…» | «…Conti Pubblici Territoriali (CPT), the Prime Minister's Office territorial public accounts…» |
| `/lavoro` | PIL | `public/lavoro.html:65` | «E il prodotto interno lordo (PIL)?…» | «And gross domestic product (GDP)?…» |
| `/crescita` | PIL | `src/site/come-va.ts:1246` (`chartLabel`) | la glossa esiste già ma con il pattern opposto: «Il PIL (prodotto interno lordo: …)» diventa «Il prodotto interno lordo (PIL) è a prezzi costanti, cioè senza l'effetto dell'inflazione…» | idem, pattern «gross domestic product (GDP)» |
| `/crescita`, `/pressione-fiscale` | UE-27 | `public/crescita.html:61`, `public/pressione-fiscale.html:61` | «…la media dei 27 Stati dell'Unione Europea (UE-27)…» alla prima occorrenza | «…the average of the 27 European Union countries (EU-27)…» |
| `/pressione-fiscale` | PIL | `src/site/come-va.ts:1309` (`chartLabel`) | come sopra: si gira il pattern della glossa già presente. Il titolo di `:1308` («Quanto pesano tasse e contributi sul PIL?») **resta con la sigla nuda**: è una domanda, il tetto del sistema per i titoli è 70 caratteri e la glossa segue subito sotto | idem |
| `/previsto-e-speso` | MEF | `src/site/app/execution.ts:81` (eccezione) | «…del Ministero dell'Economia e delle Finanze (MEF)…» | «…of the Ministry of Economy and Finance (MEF)…» |
| `/redditi` | MEF | `public/redditi.html:37` | «…le dichiarazioni raccolte dal Ministero dell'Economia e delle Finanze (MEF)…» | «…tax returns collected by the Ministry of Economy and Finance (MEF)…» |
| `/catalogo` | BDAP | `public/catalogo.html:22` | «…Banca Dati delle Amministrazioni Pubbliche (BDAP)…» | idem, nome italiano mantenuto |
| `/catalogo` | SIOPE, SSN, PA | `public/data/atlas.json` + `atlas.en.json`, prima occorrenza di ciascuna | forma «nome esteso (SIGLA)» | idem, con `atlas.en.json` allineato |

**Escluse dallo scioglimento**, con la ragione: `MIUR` (nome ministeriale non più in vigore: si
riscrive la frase, non si scioglie la sigla), `LM` (è un codice di quadro della dichiarazione, non
un acronimo), `CSV` / `PDF` / `JSON` / `API` (formati e termini d'uso comune), `Eurostat` e
`Banca d'Italia` (nomi propri, non sigle lettera per lettera), `BTP` / `BOT` / `CCT` (nomi propri di
titoli, già spiegati nella frase che li introduce).

**Nota di coerenza da risolvere:** `src/site/come-va.ts:1246` e `:1309` sciolgono già PIL con il
pattern opposto («Il PIL (prodotto interno lordo: …)»). Vanno riscritti nella forma del sistema
nello stesso passaggio, altrimenti il sito usa due convenzioni.

### 6.3 CTA

Ogni riga porta **l'italiano e l'inglese**: quattro CTA vivono in HTML statico e hanno una gemella
sotto `public/en/` che nessuna riga della prima stesura specificava; le altre passano da `en.ts`.

| # | File:riga | Nuovo italiano | Nuovo inglese |
|---|---|---|---|
| 1 | `public/index.html:98` + `public/en/index.html:98` + `src/site/app/home.ts:309` | Mostra il flusso completo | Show the full flow |
| 2 | `src/site/app/home.ts:344` | Apri il dettaglio | Open the detail |
| 3 | `src/site/app/catalog.ts:230` | Apri i metadati originali nell’API BDAP *(apostrofo tipografico `’`, U+2019: con quello dritto la chiave non combacia con `en.ts:948` e `test/i18n.test.ts` fallisce)* | Open the original metadata in the BDAP API |
| 4 | `src/site/europe.ts:385` e `:505` | Mostra la classifica completa | Show the full ranking |
| 5 | `src/site/europe.ts:400` | Apri tutti i valori storici | Open all historical values |
| 6 | `src/site/come-va.ts:756` | Apri tutti i valori ({0} trimestri, dal {1}) | Open all the values ({0} quarters, from {1}) |
| 7 | `src/site/come-va.ts:1039` | Apri tutti i valori ({0} trimestri, dal {1}) *(stessa chiave della riga 6)* e Apri tutti i valori ({0} anni, dal {1}) | Open all the values ({0} quarters, from {1}) e Open all the values ({0} years, from {1}) |
| 8 | `public/regioni.html:64` + `public/en/regioni.html:64` | E le tasse che versi tu, dove finiscono? Vai alla tua ricevuta → | And the taxes you pay, where do they go? Go to your receipt → |
| 9 | `public/crescita.html:65` + `public/en/crescita.html:65` | E le tasse? La pressione fiscale è salita o scesa? → | And taxes? Has the tax burden gone up or down? → |
| 10 | `public/lavoro.html:65` + `public/en/lavoro.html:65` | E il prodotto interno lordo (PIL)? L’Italia cresce come l’Europa? → | And gross domestic product (GDP)? Does Italy grow like Europe? → |

Le righe 9 e 10 sono accettate **nel principio, con testo diverso** da quello proposto in origine:
«Vai alla pressione fiscale» perdeva la domanda, che per `AGENTS.md` punto 1 è il gancio. La 10
assorbe anche lo scioglimento di PIL.

**Le quattro righe HTML statiche EN, per esteso** (nessun `—` né `–`: il divieto di
`test/i18n.test.ts:80` vale su tutto l'HTML della pagina inglese, attributi compresi):

```html
<!-- public/en/index.html:98 -->
<button class="account-flow-toggle" type="button" data-flow-toggle aria-controls="account-flow-visual" aria-expanded="false">Show the full flow</button>
<!-- public/en/regioni.html:64 -->
<p class="next-chapter"><a href="/en/le-mie-tasse">And the taxes you pay, where do they go? Go to your receipt →</a></p>
<!-- public/en/crescita.html:65 -->
<p class="next-chapter"><a href="/en/pressione-fiscale">And taxes? Has the tax burden gone up or down? →</a></p>
<!-- public/en/lavoro.html:65 -->
<p class="next-chapter"><a href="/en/crescita">And gross domestic product (GDP)? Does Italy grow like Europe? →</a></p>
```

**Vincolo da rispettare sulla riga 1:** il testo di `public/en/index.html:98` deve essere **identico**
al valore inglese della chiave, e quello di `public/index.html:98` alla chiave italiana, perché
`home.ts:309` riscrive quello stesso bottone appena il modulo parte; se divergono, il bottone cambia
parole sotto gli occhi del lettore.

**Chiavi di `en.ts` da rifare, una nuova e una cancellata per riga:** 4, 41, 948, 994, 1031, 1615,
1616.

Il verbo «vedi» / «leggi» è ciò che il sistema chiama verbo abilista; «scopri» ed «esplora» sono
vietati da `AGENTS.md` punto 4. I sostituti ammessi qui sono **apri**, **mostra**, **vai a**, oppure
una domanda diretta.

### 6.4 Stringhe intoccabili (fissate dai test)

- `"Banca d’Italia"` con apostrofo tipografico U+2019 in `public/ricchezza.html`.
- La parola `Eurostat` nel corpo di `public/pensioni.html` e `public/debito-pubblico.html`.
- Le due frasi d'apertura di `/redditi`, verificate con regex ancorati — IT: «Nel 2024 hanno
  dichiarato un reddito 42,8 milioni di persone. Sotto i 20.000 euro l’anno: N% di loro. Sopra i
  50.000: N%.»; EN: «In 2024, 42.8 million people declared an income.»
- La classe MEF «da 29.000 a 35.000» con le virgolette a caporale.
- Le etichette d'età con en dash: `0–14 anni`, `15–24 anni`, `25–44 anni`, `45–64 anni`,
  `65 anni e oltre`.
- **Nessun em dash né en dash `[—–]` in tutte le pagine sotto `public/en/`** (`test/i18n.test.ts`).
- I nomi ufficiali BDAP (titoli dei dataset, descrizioni, nomi di missione e di categoria economica
  che arrivano dai dati) restano in italiano anche in inglese: sono la fonte, non la copia del
  portale.
- In `src/site/redditi.ts`: la custom property inline scritta esattamente `--heat:100%` (senza
  spazio) e il posizionamento `left:clamp(0%, X%, calc(100% - 8px))`.

---

## 7. Asset del marchio

Quattro PNG oggi verdi, senza sorgente vettoriale né script generatore. Se restano indietro, il sito
è blu ma la scheda del browser, l'icona sul telefono e l'anteprima social — le tre superfici che si
vedono prima della pagina — restano verdi.

### 7.1 Come si generano

1. **Quattro sorgenti, uno per asset**, in `scripts/brand/`: `og.html`, `logo.html`,
   `favicon.html`, `apple-touch-icon.html`. Ognuno ha `<body>` di dimensione **esatta** (2400×1260,
   512×512, 192×192, 180×180), `margin: 0`, e **carica `/styles.css`** (quindi i token veri di
   `:root`) più i font da `/fonts/`. Un file per asset, così lo screenshot non ha bisogno di
   ritagliare: basta la dimensione del viewport.
2. **Servirli da `public/`, non da `file://`.** Le `url(/fonts/…)` di `@font-face` sono percorsi
   assoluti: aperti con `file://` puntano alla radice del filesystem e i font non si caricano, e la
   pagina verrebbe fotografata con il carattere di ripiego. Procedura: copiare
   **temporaneamente** i quattro file in `public/brand/`, avviare `npm start`, fotografare da
   `http://127.0.0.1:4173/brand/og.html`, poi **cancellare `public/brand/` prima del commit** — un
   `.html` dimenticato sotto `public/` fa fallire `test/site-assets.test.ts`.
3. Screenshot **una tantum**, fuori dalle dipendenze del progetto:
   `npx --yes playwright@1 install chromium` una volta sola, poi
   `npx --yes playwright@1 screenshot --viewport-size=2400,1260 "http://127.0.0.1:4173/brand/og.html" public/og-image.png`
   e le tre analoghe con la loro dimensione. **I nomi esatti dei flag vanno verificati con
   `npx --yes playwright@1 screenshot --help` prima di lanciare**: cambiano fra versioni, e nessuno
   li ha provati in questa sessione.
4. Playwright **non** si aggiunge a `package.json`: non c'è oggi (`dependencies` ha solo
   `@vercel/analytics`), e `CLAUDE.md` dice «no npm packages beyond Node itself». Aggiungerlo
   cambierebbe l'esito di `npm run check` per una ragione estranea al design — ed è anche la causa
   dei 133 errori di lint già presenti (fase 0).
5. I quattro sorgenti restano in `scripts/brand/`, che il build non copia: **non vanno in
   `site-assets.json` né in `.vercelignore`**. I quattro PNG risultanti si versionano come oggi e
   sono già nel manifest: non servono righe nuove.

### 7.2 Specifica dei quattro asset

| Asset | Dimensione | Fondo | Contenuto |
|---|---|---|---|
| `og-image.png` | **2400×1260** (1200×630 a 2×) | `--surface-dark` `#17324d` | Titolo «Come siamo messi?» in `--white`, Titillium 700, tracking `--tracking-tight`; sotto, in `--on-dark-accent` `#94c4f5`: «I dati del Ministero dell'Economia e delle Finanze **(MEF)**, spiegati» — **sentence case, acronimo sciolto, identica all'occhiello di `public/index.html:56` fissato dalla 6.2, parentesi compresa**; in basso l'indirizzo `comesiamomessi.it` in `--on-dark-soft`; il segno `.brand-mark` in alto a sinistra sulla sua scatola `--primary`. L'immagine è **una sola per tutte e due le lingue**: il testo inglese vive solo nell'`og:image:alt` delle pagine EN |
| `logo.png` | 512×512 | `--primary` `#0066cc` | Il segno: tre barrette tricolori di altezza proporzionale 8/14/19, colori `--mark-green` / `--mark-white` / `--mark-red`, angoli `--radius-mark` scalati (8px su 31px di larghezza → ~132px su 512) |
| `favicon.png` | 192×192 | `--primary` | Stesso segno, senza rotazione (la rotazione di −2° del CSS a 16px non si legge) |
| `apple-touch-icon.png` | 180×180 | `--primary` | Come favicon, con un margine interno del 10% (iOS ritaglia gli angoli) |

**Perché 2400×1260 e non 1200×628.** Il file di oggi è 1201×627, ma le pagine dichiarano già
`<meta property="og:image:width" content="2400">` e `content="1260"`: nessuno dei due valori
corrisponde. 1200×630 è il rapporto 1,91:1 dello standard Open Graph; renderizzare a 2× lo rende
nitido e rende vero, per la prima volta, il meta già presente. È una deviazione dalla misura
indicata nel brief (1200×628), dichiarata qui.

### 7.3 `og:image:alt` — 26 pagine, non 27

L'`alt` descrive l'immagine, e l'immagine cambia: se resta indietro, ogni pagina continua a
descrivere quella vecchia. **Correzione al presupposto del verificatore**, verificata sulle 27
pagine: `og:image:alt` c'è in **18** pagine (tutte alla riga 20: sotto `public/` catalogo,
debito-pubblico, europa, index, le-mie-tasse, pensioni, previsto-e-speso, regioni, ricchezza, più i
9 gemelli sotto `public/en/`); **8** pagine hanno `og:image` ma **non** l'`alt`
(`crescita`, `lavoro`, `pressione-fiscale`, `redditi` in IT e in EN), e lì va **aggiunto** subito
dopo `og:image`; **1** pagina non ha nessun `og:image` (`public/analisi.html`, non pubblicata) e
resta com'è. **Totale da toccare: 26 pagine, 13 IT e 13 EN.**

Oggi i testi sono **sette varianti diverse**, tutte riferite all'immagine vecchia. Il testo nuovo è
uno solo per lingua:

```html
<!-- 13 pagine IT -->
<meta property="og:image:alt" content="Come siamo messi? I dati del Ministero dell'Economia e delle Finanze (MEF), spiegati. comesiamomessi.it">
<!-- 13 pagine EN -->
<meta property="og:image:alt" content="Come siamo messi? Italy’s Ministry of Economy and Finance (MEF) data, explained. comesiamomessi.it">
```

Vincoli verificati: nessun `—` né `–` (il divieto di `test/i18n.test.ts:80` vale anche sugli
attributi); il titolo «Come siamo messi?» resta in italiano anche in inglese, come già oggi;
l'apostrofo è quello tipografico `’`, come in 8 pagine EN su 9 — la correzione uniforma anche
`public/en/index.html:20`, che oggi usa quello dritto. Il testo combacia parola per parola con
quello stampato nell'immagine dalla 7.2 e con l'occhiello della 6.2.

### 7.4 `theme-color`

La riga **c'è già** in tutte e 27 le pagine, subito dopo `<meta name="viewport">`, ma con il valore
sbagliato: il commit «pesi allineati ai file veri» ci ha messo `#164f36`, il verde di oggi. **Va riscritta, non
aggiunta**, e nello stesso commit in cui il primario diventa blu, o per una giornata la barra del
browser resta verde su un sito azzurro:

```html
<meta name="theme-color" content="#f5f5f5">
```

Uguale a `--paper`: sul telefono la barra del browser continua la pagina invece di interromperla con
una fascia blu, e il 72% del traffico arriva da telefono. È l'unico esadecimale ammesso fuori da
`:root`, perché sta in un attributo HTML che non accetta `var()`; va scritto una volta per pagina e
basta (i test sui colori guardano `styles.css` e i `.js`, non l'HTML).

Nessun `manifest.webmanifest`: non serve a un sito che non si installa, e aggiungerlo vuol dire
tre righe in più in `site-assets.json`, `.vercelignore` e in ogni pagina.

---

## 8. Font

### 8.1 I dodici file

Stanno in `C:/Users/feder/AppData/Local/Temp/claude/di-fonts/` e vanno copiati in `public/fonts/`
**con i nomi nuovi** (i nomi scaricati non rispettano `/^[a-zA-Z0-9_./-]+\.[a-z0-9]+$/` di
`scripts/build-site.ts` in tutti i casi, e comunque non dicono la famiglia):

| Origine | Destinazione | Byte |
|---|---|---|
| `titillium-400-latin.woff2` | `public/fonts/titillium-web-latin-400.woff2` | 12.344 |
| `titillium-400-latinext.woff2` | `public/fonts/titillium-web-latin-ext-400.woff2` | 6.820 |
| `titillium-400italic-latin.woff2` | `public/fonts/titillium-web-latin-400italic.woff2` | 13.820 |
| `titillium-400italic-latinext.woff2` | `public/fonts/titillium-web-latin-ext-400italic.woff2` | 7.440 |
| `titillium-600-latin.woff2` | `public/fonts/titillium-web-latin-600.woff2` | 12.116 |
| `titillium-600-latinext.woff2` | `public/fonts/titillium-web-latin-ext-600.woff2` | 6.776 |
| `titillium-700-latin.woff2` | `public/fonts/titillium-web-latin-700.woff2` | 11.732 |
| `titillium-700-latinext.woff2` | `public/fonts/titillium-web-latin-ext-700.woff2` | 6.676 |
| `robotomono-400-latin.woff2` | `public/fonts/roboto-mono-latin-400.woff2` | 12.680 |
| `robotomono-400-latinext.woff2` | `public/fonts/roboto-mono-latin-ext-400.woff2` | 9.592 |
| `robotomono-500-latin.woff2` | `public/fonts/roboto-mono-latin-500.woff2` | 12.936 |
| `robotomono-500-latinext.woff2` | `public/fonts/roboto-mono-latin-ext-500.woff2` | 9.808 |

Totale 122.740 byte. Più due file di licenza da scrivere in `public/fonts/`:
`OFL-titillium-web.txt` e `OFL-roboto-mono.txt`.

**Licenze: entrambe SIL Open Font License 1.1.** Titillium Web: copyright 2009–2011 Accademia di
Belle Arti di Urbino. Roboto Mono: copyright 2015 The Roboto Mono Project Authors — **non è più
Apache License 2.0**: verificato il 2026-09-08 su `github.com/google/fonts`, la famiglia vive sotto
`ofl/robotomono/`, `apache/robotomono/` risponde 404 e `ofl/robotomono/METADATA.pb` dichiara
`license: "OFL"`. I testi si prendono da
`https://raw.githubusercontent.com/google/fonts/main/ofl/titilliumweb/OFL.txt` e
`.../ofl/robotomono/OFL.txt`.

### 8.2 `site-assets.json` — 14 righe, in ordine alfabetico fra `favicon.png` e `i18n/en.js`

L'ordine è verificato con `assert.deepEqual(files, [...files].sort())`, cioè il `.sort()` di
JavaScript su unità di codice UTF-16: la `O` maiuscola (79) viene **prima** della `r` e della `t`
minuscole, quindi i due file di licenza stanno in testa al gruppo.

```json
  "favicon.png",
  "fonts/OFL-roboto-mono.txt",
  "fonts/OFL-titillium-web.txt",
  "fonts/roboto-mono-latin-400.woff2",
  "fonts/roboto-mono-latin-500.woff2",
  "fonts/roboto-mono-latin-ext-400.woff2",
  "fonts/roboto-mono-latin-ext-500.woff2",
  "fonts/titillium-web-latin-400.woff2",
  "fonts/titillium-web-latin-400italic.woff2",
  "fonts/titillium-web-latin-600.woff2",
  "fonts/titillium-web-latin-700.woff2",
  "fonts/titillium-web-latin-ext-400.woff2",
  "fonts/titillium-web-latin-ext-400italic.woff2",
  "fonts/titillium-web-latin-ext-600.woff2",
  "fonts/titillium-web-latin-ext-700.woff2",
  "i18n/en.js",
```

### 8.3 `.vercelignore` — 15 righe

Prima la negazione della **cartella**, accanto alle altre già presenti (`!/public/app/`,
`!/public/data/`, `!/public/en/`, `!/public/i18n/`, `!/public/vendor/`), poi una riga per file:

```
!/public/fonts/
...
!/public/fonts/OFL-roboto-mono.txt
!/public/fonts/OFL-titillium-web.txt
!/public/fonts/roboto-mono-latin-400.woff2
!/public/fonts/roboto-mono-latin-500.woff2
!/public/fonts/roboto-mono-latin-ext-400.woff2
!/public/fonts/roboto-mono-latin-ext-500.woff2
!/public/fonts/titillium-web-latin-400.woff2
!/public/fonts/titillium-web-latin-400italic.woff2
!/public/fonts/titillium-web-latin-600.woff2
!/public/fonts/titillium-web-latin-700.woff2
!/public/fonts/titillium-web-latin-ext-400.woff2
!/public/fonts/titillium-web-latin-ext-400italic.woff2
!/public/fonts/titillium-web-latin-ext-600.woff2
!/public/fonts/titillium-web-latin-ext-700.woff2
```

La riga della cartella **non è verificata da nessun test** ma è obbligatoria: `/public/**` esclude
anche le cartelle, e la semantica gitignore non permette di re-includere un file dentro una cartella
esclusa. Senza, il font non viene caricato e `npm run build` su Vercel fallisce con `ENOENT` su
`realpath` — errore rumoroso, non un 404 silenzioso.

### 8.4 `server.ts`

Aggiungere alla tabella `contentTypes` (righe 13-22), in ordine alfabetico:

```ts
  ".woff2": "font/woff2",
```

**Non** va aggiunto a `COMPRESSIBLE`: woff2 è già compresso. Oggi manca anche `.png`, servito come
`application/octet-stream`: si può aggiungere `".png": "image/png"` nello stesso passaggio.

### 8.5 Punto cieco da conoscere

Nessun test analizza gli `url()` dentro `public/styles.css`, e il regex che scandisce le pagine HTML
accetta solo `css|js|png|json|xml|txt|svg|ico`: **`woff2` non c'è**. Un font caricato da
`@font-face` e dimenticato in `site-assets.json` passa tutta la suite in silenzio e va in 404 in
produzione, con il testo che ripiega sul fallback della `font-family`. Verifica manuale
obbligatoria dopo la fase 1:

```sh
npm run build
ls dist/fonts/            # devono esserci 14 file
```

---

## 9. Spaziature e griglia

Entrambe **si fanno**, entrambe **in coda**, entrambe in **commit separati e annullabili**: sono i
due passaggi che spostano il layout di ogni pagina, e vanno eseguiti quando tutto il resto è già
stato verificato a occhio, così una regressione si attribuisce a uno solo di loro.

### 9.1 Spaziature — regola meccanica

Scala semantica del sistema: 4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 96 px. Fuori ritmo oggi:
14px (67 volte), 10px (57), 6px (57), 18px (33), 22px (24), 34px (21), 5px (20), 2px (19), 9px (16),
15px (16), 26px (16), 25px (15), 13px (13), 11px (11), 3px (11), 30px (10); più 28px (19), 36px (6)
e 44px (4), che sono multipli di 4 ma non stanno nella scala semantica.

**Regola, applicata solo a `padding`, `margin` e `gap` in pixel:**

1. Si arrotonda al gradino **più vicino** della scala semantica.
2. In caso di pareggio: **verso l'alto sotto i 24px**, **verso il basso sopra**. Motivo: sotto i
   24px lo spazio serve a separare bersagli tattili, e stringerlo li avvicina; sopra, lo spazio è
   fra sezioni, e allargarlo mangia contenuto per colonna a 390px.
3. **Mai verso il basso** un `gap` fra due elementi cliccabili: la spaziatura dei bersagli è
   l'unico punto in cui il portale è già più severo del sistema.
4. **Esenti:** i valori di 1px e 2px usati come filo (`border`, `hairline`, `outline-offset`);
   `min-height: 44px` e ogni 44px che sia una misura di bersaglio tattile e non una spaziatura;
   tutto ciò che è espresso in `clamp()`, `%`, `vw`, `ch`, `fr`, `em` o `calc()`.
5. **Esenti tutte le regole della barra di navigazione — vincolo (c).** Nominalmente: l'intero
   blocco `public/styles.css:165-210` (numerazione di oggi; `.site-header`, `.brand`, `.brand-mark` e discendenti,
   `.site-header nav` e discendenti, `.nav-group`, `.nav-group-toggle`, `.nav-group-links` e
   discendenti, `.header-tools`, `.lang-toggle` e discendenti, `.source-link`, `.nav-toggle` e
   discendenti) e l'intero blocco `@media (max-width: 1020px)` di `public/styles.css:922-941`.
   Della barra cambiano solo i suoi token di colore, carattere e raggio: nessun `padding`,
   `margin` o `gap` di quelle regole viene toccato. **Verifica d'uscita della fase 9:**
   `sed -n '165,210p;922,941p' public/styles.css` deve dare lo stesso risultato prima e dopo il
   commit, a meno dei soli nomi dei token.

   Senza questa esenzione la regola meccanica colpisce **quattordici** regole, non le sei che il
   verificatore aveva contato, e cambia altezza dei bottoni, larghezza della barra e altezza della
   tendina, cioè struttura e comportamento (righe nella numerazione di oggi): `:174` `.brand` gap
   11→12; `:175` `.brand-mark` gap 3→4; `:182` `.site-header nav` gap 6→8; `:185`
   `.nav-group-toggle` gap 6→8 e padding 9px 13px→8px 12px (il bersaglio tattile verticale si
   accorcia); `:190` `.nav-group-links` gap 2→4; `:192` `.nav-group-links a` padding
   10px 12px→12px 12px; `:199` `.header-tools` gap 10→12; `:201` `.lang-toggle` padding 3→4;
   `:202` `.lang-toggle a, span` padding 7px 10px→8px 12px; `:205` `.source-link` padding
   9px 14px→8px 16px; `:206` `.nav-toggle` gap 5→4; `:931-932` `.site-header nav.open` gap 6→8 e
   padding 6px 10px 10px→8px 12px 12px; `:935` `.nav-group-toggle` (mobile) padding
   12px 8px 6px→12px 8px 8px; `:940` `.site-header nav.open a` padding 10px 8px→12px 8px.
   `.skip-link` (`:161`) è in `rem`: già fuori dalla regola.
6. **28px, 36px e 44px come spaziatura** sono multipli di 4 ma non stanno nella scala semantica e
   vanno portati anch'essi: 28 → **24** (dista 4 da 24 e da 32: pareggio sopra i 24px, quindi verso
   il basso), 36 → **32**, 44 → **48** solo quando è davvero una spaziatura, altrimenti resta
   perché è un bersaglio tattile (regola 4).

Risultato atteso, valore per valore:
2 → esente · 3 → 4 · 5 → 4 · 6 → 8 · 9 → 8 · 10 → 12 · 11 → 12 · 13 → 12 · 14 → 16 · 15 → 16 ·
18 → 20 · 22 → 24 · 25 → 24 · 26 → 24 · 28 → 24 · 30 → 32 · 34 → 32 · 36 → 32 · 44 → esente o 48.

### 9.2 Griglia — rimappaggio

| Oggi | Nuovo | Note |
|---|---|---|
| `@media (max-width: 760px)` (~30 regole) | `768px` | breakpoint M del sistema |
| `@media (max-width: 900px)` | `992px` | breakpoint L |
| `@media (max-width: 1050px)` | `1200px` | breakpoint XL |
| `max-width: 1099px` e `1050px` (contenitori) | `1176px` | contenitore XL |
| `max-width: 1020px` (contenitore, `styles.css:891`, `:898`, `:1746`) | `960px` | contenitore L |
| `max-width: 720px` (`:469`, `:1057`, `:1394`, `:1680`) | `720px` | già il contenitore M |
| `max-width: 620px` (`:340` `.topic-featured h3`, `:342` `.topic-featured p`) | **540px** | dista 80 da 540 e 100 da 720 |
| `max-width: 640px` (`:1452` `.come-va-tools .come-va-note`) | **720px** | dista 100 da 540 e 80 da 720 |
| `max-width: 650px` (`:1243` `.income-intro p:not(.eyebrow)`) | **720px** | dista 110 da 540 e 70 da 720 |
| `max-width: 660px` (`:1590` `.view-switch-note`) | **720px** | dista 120 da 540 e 60 da 720 |
| `max-width: 700px` (`:494` `.playground-head > div:first-child > p:last-child`) | **720px** | dista 160 da 540 e 20 da 720 |

Le cinque righe sono nella numerazione di oggi (sezione 0).
| **`@media (max-width: 1020px)` di `styles.css:922-941` (navigazione, numerazione di oggi)** | **resta 1020px** | **vincolo (c): la barra non cambia comportamento; vale anche per le spaziature, esenzione 5 della 9.1** |

---

## 10. Ordine di implementazione

Un solo proprietario per file condiviso per fase. Chi lavora su una fase non tocca i file di
un'altra.

### Fase 0 — Fotografia dello stato di partenza
**Proprietà:** nessuna. **Produce:** una riga nel messaggio del primo commit.
Registrare che `npm run check` è **già rosso** prima di qualunque modifica, per due cause
ambientali: `format:check` fallisce su 73 file (git ha `core.autocrlf=true`, non esiste
`.gitattributes`, `.prettierrc` impone `endOfLine: "lf"`), e `lint` riporta 133 errori tutti in
`scripts/check-home-mobile.ts`, che importa Playwright, non installato. **Non si tocca né l'uno né
l'altro.** Verifica: `npm test` → 129 verdi; `node scripts/i18n-keys.ts --missing` → `{}`.
**Nessun commit.**

### Fase 1 — Font
**Proprietà:** `public/fonts/`, `site-assets.json`, `.vercelignore`, `server.ts`.
**Produce:** i 12 woff2 + 2 licenze in `public/fonts/`, le 14 righe di `site-assets.json`, le 15 di
`.vercelignore`, `.woff2` in `contentTypes`. **Il blocco `@font-face` non si aggiunge ancora**: va
in `styles.css`, che è della fase 2.
**Verifica:** `node --test test/site-assets.test.ts` e `node --test test/build.test.ts`; poi
`npm run build && ls dist/fonts/` → 14 file.
**Commit:** sì. `feat(font): auto-ospita Titillium Web e Roboto Mono in public/fonts/`

### Fase 2 — Il colore *(ATOMICA)*
**Proprietà:** `public/styles.css`, `src/site/theme.ts`, **tutti** i `src/site/**/*.ts` che leggono
`THEME`, più `CLAUDE.md`, `docs/design-system-italia.md` e il file di memoria.
**Produce:** il nuovo `:root` (**143 dichiarazioni**, sostituisce le righe 6-119) con sotto il blocco
`@font-face`; il nuovo `theme.ts`, compresi i due campi numerici `radius` e `radiusPill` (sezione
5.4) e la cancellazione di `greenDark` (`theme.ts:61` e `:126`); la sostituzione dei ~177 `var()`
rinominati nel corpo di `styles.css`; **tutte e 151 le righe della sezione 2-bis-rgba** (58
esadecimali e 93 `rgba()`, di cui 20 già decise in 2-bis e 15 in 2-ter: **116 decise lì per la prima
volta**); i call site TypeScript aggiornati (sezione 3.4); la riscrittura della riga 1 di
`public/styles.css`, che oggi contiene la stringa `rgba()` e farebbe fallire il cancello; i tre
documenti riscritti (sezione 3.6). **Nessun cambio di layout**: solo colori, nomi e valori.
Due regole da unire nello stesso passaggio, o la rinomina non ha effetto: `i.mix-financial` è
dichiarato due volte (`styles.css:590` con `var(--blue)` e `:1722` con `#4f9bb5`, che vince;
numerazione di oggi).
**Perché è indivisibile:** `read()` in `theme.ts` lancia se il token manca, e il CSS scarta al
calcolo del valore ogni `var()` che punta a un token inesistente. Un commit che contenesse solo il
`:root` servirebbe una pagina senza colori con tutti i test verdi.
**Verifica:** `npm run build:site && node --test test/theme.test.ts`; poi il cancello nella forma
corretta della 2-bis
(`sed -n '/^:root {/,/^}/!p' public/styles.css | grep -nE '#[0-9a-fA-F]{3,8}([^-_a-zA-Z0-9]|$)|rgba?\('`)
→ nessuna riga; poi `node fix-contrasti.mjs` (12.2); poi `npm test`.
**Commit:** sì, uno solo. `refactor(design): primario Blu Italia e token semantici del design system .italia`

### Fase 3 — Tipografia
**Proprietà:** `public/styles.css`.
**Produce:** la tabella 4.1 applicata, i tracking della 4.3, `--measure` sui paragrafi di corpo,
interlinea 1,2 sui titoli e 1,5 sul corpo, **e i 77 `font-weight: 800|900` di `styles.css` portati a
700** con le compensazioni della sezione 4.5 sui nove punti in cui il peso era il segnale (i 4 pesi
650 e l'unico 500 vanno rispettivamente a 700 e 400 nella stessa passata).
**Verifica:** `node scripts/check-home-mobile.ts` (390×844, IT e EN) e apertura a mano a 390, 820 e
1280px. I test non vedono la resa.
**Commit:** **due**. Il primo con tutto tranne l'aumento del corpo delle note; il secondo, separato
e annullabile, con il solo passaggio delle note da ~11px a 14px (+27% di larghezza: è il singolo
cambiamento con più rischio di rottura a 390px).
`feat(design): scala tipografica del sistema, Titillium e Roboto Mono` + `feat(design): note a 14px`

### Fase 4 — Maiuscole, link, fuoco, raggi, ombre
**Proprietà:** `public/styles.css`.
**Produce:** le 42 maiuscole CSS a sentence case con i pesi della 4.4 (6 occhielli + 3 righe
speciali + 33 etichette); i link della decisione 14; la regola unica del fuoco e la sua eccezione
inversa; `--radius` ovunque; le 28 ombre della 2-ter, di cui una (`:1129`) resta letterale.
**In più, le due regole che la decisione 2 promette e che nessuna fase produceva:**

```css
/* styles.css:1108 (numerazione di oggi), riscritta */
.europe-table .is-italy { background: var(--row-italy); color: var(--ink); font-weight: 700; }
/* riga nuova, subito sotto */
.europe-table tr.is-italy { border-left: 4px solid var(--primary); }
```

Il selettore del bordo è `tr.is-italy`, **non** `.is-italy`: quest'ultimo colpirebbe anche le `<th>` e
le `<td>` della colonna Italia nelle tabelle storiche, disegnando un filo verticale di 4px dentro la
tabella. Con `tr.is-italy` il bordo tocca solo la riga della classifica di `/europa`
(`europe.ts:563`), l'unico posto in cui l'Italia è una riga. Il `font-weight` scende a 700 perché è
uno dei 77 siti della 4.5, **già sceso a 700** dal commit «pesi allineati ai file veri»: qui va solo confermato.
`.europe-table` ha `border-collapse: collapse` (`:1092`), quindi il bordo su `tr` si disegna.
**E la regola di fondo per i contenitori dei grafici chiari** (`.europe-panel` ce l'ha già a
`:1087`, agli altri va data): `.playground-stage`, la mappa di `/redditi` e le barre a tasselli
prendono `background: var(--card)`. È la condizione che rende vero il commento di `--primary-mid`
(3,2677:1 su `--card`, 2,9972:1 su `--paper`): senza, la promessa resta scritta e falsa.
**Verifica:** `npm test`; navigazione con Tab su home, `/europa` e `/redditi`, verificando che
l'anello si veda anche dentro i pannelli scuri.
**Commit:** sì. `feat(design): sentence case, link sottolineati, fuoco e raggi del sistema`

### Fase 5 — Grafici
**Proprietà:** `src/site/app/charts.ts`, `src/site/app/home.ts`, `src/site/europe.ts`,
`src/site/come-va.ts`, `src/site/regioni.ts`.
**Produce:** la sezione 5 per intero — `fontFamily` dai token, i tre Arial di `come-va.ts`, il
**tooltip unico chiaro su tutti e sei i siti** (5.2, con le cinque interfacce TypeScript da
estendere e le quattro riprese di `greenDark` fuori dai tooltip), il pavimento di 11px, le rampe,
`STACK_COLORS`, i bordi dei tasselli, gli **otto `borderRadius` che passano a `THEME.radius` /
`THEME.radiusPill`** (5.4), il `backgroundColor: THEME.card` sui grafici chiari (3.3 di
`fix-contrasti`, condizione del commento di `--primary-mid`) e i **7 `fontWeight: 800` dei moduli
ECharts portati a 700** (`home.ts:582/592/625`, `europe.ts:684/686`, `regioni.ts:714/1040`) più
`come-va.ts:560`, che è `selected ? 800 : 700` e va risolto con una compensazione, non con un 700
piatto (4.5).
**Verifica:** `npm run build:site && npm test`; `node scripts/check-home-mobile.ts`;
`node scripts/check-europe-browser.ts`; apertura a mano di `/`, `/europa`, `/lavoro`, `/regioni`,
`/redditi` alle tre larghezze.
**Commit:** sì. `feat(grafici): tooltip unico, caratteri dai token e rampe del design system`

### Fase 6 — Titoli e copia
**Proprietà:** `src/site/app/nav.ts`, `src/site/app/tax-receipt.ts`, `src/site/europe.ts`,
`src/site/app/home.ts`, `src/site/come-va.ts`, `src/site/regioni.ts`, `src/site/app/debt.ts`,
`src/site/app/execution.ts`, `src/site/app/pensions.ts`, `src/site/i18n/en.ts`, le 27 pagine,
`public/data/atlas.json` e `atlas.en.json`, **più `public/styles.css` limitatamente alle sei righe
dei titoli** (666, 696, 1064, 1091, 1117, 1468): tag e selettore devono cambiare nello stesso
commit, e la fase 4 ha già chiuso il suo. Sono le uniche sei righe di `styles.css` che questa fase
tocca.
**Produce:** la decisione 19 (i salti di titolo, con le copie statiche della griglia nello stesso
commit) e la sezione 6 (acronimi e CTA). In dettaglio:

- **Tag:** `nav.ts:245` e `:265` `h4`→`h3`; `tax-receipt.ts:170/175/180/185` `h4`→`h3`;
  `public/index.html:163-173` e `public/en/index.html:163-173` (22 righe, la copia statica della
  griglia) `h4`→`h3`; `public/le-mie-tasse.html:55` e la gemella EN `h2`→`h1`;
  `europe.ts:380` e `:865` diventano il tag calcolato `root.dataset.europe === "debt" ? "h3" : "h2"`.
- **Selettori CSS, sei righe** (numerazione di oggi): `:690` `.tax-facts-grid h4` →
  `.tax-facts-grid h3`; `:720` `.next-grid h4` → `.next-grid h3`; `:1088` `.europe-panel h3` →
  `.europe-panel :is(h2, h3)`; `:1115` `.europe-method h3` → `.europe-method :is(h2, h3)`;
  `:1141` `.europe-chart-heading h3` → `.europe-chart-heading :is(h2, h3)`; `:1492`
  `.related-questions .next-grid h4` → `.related-questions .next-grid h3`.
  `:1088` e `:1115` non erano nell'elenco del verificatore: il primo aggancia lo stesso elemento di
  `:1141` (oggi `:1141` lo sovrascrive per intero, quindi nessun danno visivo, ma resterebbe un
  selettore morto), il secondo veste «Come leggere il confronto», che con la regola parametrica può
  essere `h2` o `h3`. La forma `:is(h2, h3)` copre le due pagine con una riga sola.
  Misura della regressione se non si aggiornano: le domande passano da `clamp(1,05–1,3rem)` in
  `--font-display` a 18,72px in `--font-sans` su **12 pagine** (`:696` veste sia la griglia della home
  sia le «Altre domande» in fondo a 11 pagine su 13), e la classifica di `/debito-pubblico` da
  20px/margin 0 a 24px/margin 19,92px 0.
  `le-mie-tasse.html:55` (oggi `:58`) è l'unica modifica CSS-neutra: `.section-heading h1`
  (`:1072` più `:1536`) ha esattamente le stesse dichiarazioni di `.section-heading h2` (`:223` più
  `:740` più `:1042`);
  verificato con `getComputedStyle` prima e dopo, 60,5px / 700 / −3,93px / 59,29px / margin 0.
  Verificato anche che nessun selettore `h3` esistente raccoglie per caso i tag nuovi (in
  particolare `.income-page h3`, oggi `:1251`, **non** raggiunge `.related-questions` su `/redditi`, perché
  la sezione è inserita `beforebegin` del footer, fuori da `.income-page`): non serve un settimo
  selettore.
- **Le tre stringhe maiuscole di `home.ts:635-636`** passano alle chiavi già esistenti
  `` t`Entrate previste` ``, `` t`Spese autorizzate` ``, `` t`Conto dello Stato` ``, e in
  `src/site/i18n/en.ts` si **cancellano** le righe 53, 1418 e 1419. Nessuna chiave nuova: le tre in
  sentence case sono già lì (`:42`, `:43`, `:52`). Effetto in pagina, versione inglese: le colonne
  del sankey passano da «EXPECTED REVENUE / AUTHORISED SPENDING / STATE ACCOUNT» a «Expected revenue
  / Authorised spending / State account».
- **Nessun test vincola i tag** (`test/static-nav.test.ts:67-74` legge la griglia statica con
  `/<div class="next-grid">([\s\S]*?)<\/div>/` e controlla solo gli `href`): la verifica della
  gerarchia è a mano.
**Verifica:** `node scripts/i18n-keys.ts --missing` → `{}`;
`node --test test/i18n.test.ts test/static-nav.test.ts`; ispezione della gerarchia con
`grep -oE "<h[1-6]" ` su ogni pagina resa.
**Commit:** sì. `feat(testi): acronimi sciolti, CTA con verbo d'azione, gerarchia dei titoli`

### Fase 7 — Marchio e meta
**Proprietà:** `scripts/brand/`, `public/og-image.png`, `public/logo.png`, `public/favicon.png`,
`public/apple-touch-icon.png`, le 27 pagine (**le righe `theme-color` e `og:image:alt`**).
**Produce anche:** `og:image:alt` in **26 pagine** (13 IT + 13 EN): 18 da riscrivere, 8 da aggiungere
subito dopo `og:image`; `public/analisi.html` resta esclusa perché non dichiara `og:image`. Testo e
vincoli nella sezione 7.3.
**Verifica:** apertura dei quattro PNG; anteprima social con un validatore Open Graph; controllo che
`og:image:width/height` corrisponda al file.
**Commit:** sì. `feat(marchio): og-image, logo e icone sul primario, theme-color`

### Fase 8 — Documenti
**Proprietà:** `README.md`, `analyses.md`, `docs/design-system-italia.md` (la tabella finale, se non
già fatta in fase 2).
**Commit:** sì. `docs: aggiorna fonte, metodo e limiti dopo l'adozione del design system`

### Fase 9 — Spaziature
**Proprietà:** `public/styles.css`. Passaggio meccanico, sezione 9.1.
**Verifica:** le tre larghezze su tutte e 13 le pagine, in italiano.
**Commit:** sì, **da solo, annullabile**. `style(design): spaziature sulla scala di 4px del sistema`

### Fase 10 — Griglia
**Proprietà:** `public/styles.css`. Sezione 9.2. **Le `@media` della navigazione non si toccano.**
**Verifica:** le tre larghezze più 768, 992 e 1200px esatti; controllo che l'hamburger continui a
comparire a 1020px.
**Commit:** sì, **da solo, annullabile**. `style(design): breakpoint e contenitori della griglia .italia`

### Fase 11 — `?v=`
**Proprietà:** le 27 pagine.
**Produce:** il bump di `?v=137` a `?v=138` **in ogni occorrenza di ogni pagina** (75 occorrenze fra
`public/*.html` e `public/en/*.html`). Il commit «pesi allineati ai file veri» ha già portato
136 → 137: questa fase parte da 137.
**Perché in fondo e tutto insieme:** `test/i18n.test.ts` prende solo il **primo** `?v=` della pagina
italiana e verifica che la stringa compaia nella gemella inglese. Un bump parziale passa il test e
lascia il browser con il CSS vecchio e il JavaScript nuovo (`max-age: 300` in `server.ts` per gli
asset non json/html). Se serve un'anteprima prima della fine, si bumpa comunque **tutte** le pagine
insieme e si ribumpa alla fine.
**Verifica:** `grep -c 'v=138' public/*.html public/en/*.html` e `grep -c 'v=137' …` → zero.
**Commit:** sì. `chore: bump ?v= dopo il restyling`

### Fase 12 — Verifica finale
Sezione 12. Nessun file di proprietà, nessun commit salvo le correzioni che emergono.

---

## 11. Test e vincoli di markup da non violare

### 11.1 `test/theme.test.ts`

- **Un solo `:root {`**, con **uno spazio esatto** prima della graffa, e deve essere il **primo** del
  file: `rootBlock()` cerca quella stringa letterale e taglia fino alla prima `}` successiva.
  `:root{` senza spazio, `html, :root {`, o un secondo blocco più in basso fanno fallire il test o
  tagliano il blocco sbagliato. Attenzione anche a un **commento** che contenga quella stringa prima
  della riga del blocco.
- Ogni `read("--x")` di `theme.ts` deve trovare `--x` dichiarato in `:root`. Rinominare un token
  senza rinominare la `read()` fa fallire il test **e** rompe la pagina a runtime.
- Nessun `#hex` e nessun `rgba(` in `public/*.js` (i moduli di primo livello: `app.js`,
  `come-va.js`, `context.js`, `errors.js`, `europe-model.js`, `europe.js`, `income-model.js`,
  `redditi.js`, `regioni.js`, `types.js`), **commenti compresi**: `tsc` gira con
  `removeComments: false`, quindi un esadecimale citato in un commento italiano di `src/site/` finisce
  nel `.js` emesso e fa fallire il test.
- Nessuna tinta esadecimale ripetuta in `styles.css` fuori dal blocco. Dopo la fase 2 non c'è più
  nessuna tinta fuori dal blocco, quindi la regola è soddisfatta con margine; il `:root` consegnato
  non ripete nessun esadecimale nemmeno al proprio interno.

### 11.2 `test/static-nav.test.ts` e i cinque test di pagina

- `<header class="site-header" data-source="…">` **letterale**, con la classe **prima e da sola**:
  `class="site-header site-header--italia"` fa fallire cinque test.
- `<footer data-footer>` **letterale**, senza classi né altri attributi.
- `<div class="next-grid">` con regex **non greedy** fino al primo `</div>`: avvolgere le card in un
  `div` fa sparire tutti i link successivi al primo wrapper. Oggi la griglia contiene `<a>` diretti.
- `NAV_LINKS` deve restare **una sola `const` chiusa da `];`** in `src/site/app/nav.ts`.
- Ogni pagina `.html` sotto `public/` deve caricare Vercel Web Analytics.

### 11.3 `test/i18n.test.ts`

- Ogni testo si scrive come `` t`…` ``, mai `t("…")`.
- Cambiare anche solo la punteggiatura di un testo italiano produce **due** fallimenti: la chiave
  nuova manca e la vecchia resta orfana. Le due modifiche in `src/site/i18n/en.ts` vanno fatte
  insieme.
- La traduzione deve avere gli **stessi segnaposto** `{0}`, `{1}`… (ordine libero, insieme
  identico) e non essere vuota.
- Comando: `node scripts/i18n-keys.ts --missing` (**non** `.mjs`: il messaggio d'errore del test e
  la documentazione sono vecchi).
- Nessun em dash né en dash in `public/en/`.

### 11.4 Host allowlist

Cinque test verificano che ogni URL `https://` delle pagine abbia hostname in una lista chiusa:
`rgs.mef.gov.it`, `comesiamomessi.it`, `schema.org` (solo index e catalogo), `ec.europa.eu` (debito
e pensioni), `bancaditalia.it` (ricchezza). **Niente `fonts.googleapis.com`, niente preconnect a
`fonts.gstatic.com`, e nemmeno un link di citazione a `designers.italia.it`** dentro una pagina: la
citazione del design system va in `docs/`.

### 11.5 Altro

- `site-assets.json` in ordine alfabetico con il `.sort()` di JavaScript; nomi senza spazi, accenti,
  `+`, con estensione minuscola.
- `.vercelignore`: la riga per file è verificata dal test, la riga della cartella no ma è
  obbligatoria.
- In `src/site/redditi.ts`: `--heat:100%` senza spazio e `left:clamp(0%, X%, calc(100% - 8px))`.
- `npm run check` esegue in ordine `build:site`, `typecheck`, `lint`, `format:check`,
  `check:escapes`, `test`, fermandosi al primo rosso. `format:check` non tocca `.css`, `.html` né
  `.json`.

---

## 12. Verifica finale

### 12.1 Pagine × larghezze × lingue

**13 pagine** (`/`, `/previsto-e-speso`, `/le-mie-tasse`, `/pensioni`, `/debito-pubblico`,
`/ricchezza`, `/europa`, `/redditi`, `/regioni`, `/lavoro`, `/crescita`, `/pressione-fiscale`,
`/catalogo`) × **3 larghezze** (390, 820, 1280 px) × **2 lingue** = 78 aperture. Più `/analisi`,
non pubblicata ma servita.

Si guarda, in ordine: nessuno scorrimento orizzontale; nessuna etichetta tagliata; nessuna scatola
stretta su desktop; tap target di almeno 44px; «qui sopra» e «qui sotto» ancora veri nella colonna
singola del telefono; i grafici che entrano nella larghezza; il menu a gruppi che si apre e si
chiude come prima; il tooltip che non esce dal viewport a 390px.

**Cinque punti cambiano a schermo per forza, e vanno guardati apposta** (numerazione di oggi):
`styles.css:257` (`.history-copy label`), `:429` (`.analysis-play-hint`), `:448`
(`.analysis-card .analysis-boundary`), `:521` (`.flow-step`) e `:791` (`.atlas-card`) sono oggi veli bianchi traslucidi
(`rgba(255,255,255,.36–.86)`) sopra fondi tinti; con `--card: #ffffff` diventano **carta piena**. Non
è un errore, è la conseguenza dichiarata della 2-bis-rgba: va confermata a occhio.

**Cinque tooltip che devono sembrare lo stesso riquadro**, a 390px: home (sankey e serie storica sul
pannello scuro), `/analisi` (barra a tasselli), `/europa`, `/lavoro`, `/regioni`.

Comandi: `npm start` poi apertura a mano; più `node scripts/check-home-mobile.ts` e
`node scripts/check-europe-browser.ts`, che sono gli unici due controlli automatici che guardano la
resa a 390px e **non stanno in `npm run check`**.

### 12.2 Contrasti

`node w2-contrast-finale-v2.mjs` → **118 coppie, 0 sotto soglia** (appendice A). Da rieseguire dopo
ogni modifica al `:root`. **Attenzione:** `w2-contrast-finale.mjs` **non legge il `:root`**, ha la
tabella dei token cablata in testa (costante `T`); il file `-v2` è la copia con i due valori
corretti dalla verifica avversaria (`aggregateGrey: "#525252"`, `warning: "#b36b00"`) e con le tre
righe dell'appendice A che ne dipendono. Chi cambia un token nel `:root` deve cambiarlo anche lì, o
il controllo mente.

Il secondo controllo, questo sì a lettura diretta del `:root`: `node fix-contrasti.mjs`, che risolve
le catene `var()` di `w2-root-finale.css`, compone gli `rgba()` sul fondo senza arrotondare i canali
e misura ogni token su **quattro** superfici chiare invece che sulla sola `--card`, confrontando il
risultato con la promessa scritta nel commento. Dopo le correzioni non segnala più né
`--aggregate-grey` né `--warning`; restano in elenco i token che cadono **solo** su
`--surface-track`, che è la regola dichiarata nel commento di quel token. Nota: la sua tabella
`CLAIMS` cita ancora il testo vecchio dei commenti di `--accent-deep` e `--primary-mid` (riscritti
nel `:root`): va allineata prima di usarne l'output come verdetto su quei due.

In più, a schermo: verifica di un'etichetta d'asse a 11px su `/regioni` e di una nota su
`--surface-track`, che sono le due coppie con il margine più stretto.

### 12.3 Audit di conformità

Contro `docs/design-system-italia.md`, punto per punto:

- Colore: primario Blu Italia ✔; accento teal solo dove dichiarato; colori di sistema mappati;
  neutri freddi; nessun colore come unico veicolo (segno meno accanto al negativo, tratteggio
  accanto al grigio, etichetta accanto a ogni serie).
- Tipografia: Titillium ovunque, Roboto Mono sui numeri, scala rispettata salvo il pavimento
  dichiarato di 11px nei grafici, massimo quattro livelli di titolo, nessun salto, massimo 75
  caratteri per riga.
- Spaziature: ritmo di 4px, scala semantica.
- Griglia: breakpoint e contenitori del sistema, con l'eccezione dichiarata della navigazione.
- Raggi e ombre: solo 4/40/80px, solo tre elevazioni.
- Fuoco: `color-outline-focus`, sempre visibile, ordine di Tab logico.
- Linguaggio: sentence case, acronimi sciolti alla prima occorrenza, verbi d'azione nelle CTA,
  sottolineatura riservata ai link.
- Zoom al 400% con viewport 1280px senza tagli né scorrimento orizzontale: **da provare a mano**,
  non è coperto da nessun test.

### 12.4 Regressione fonte/inferenza

Il restyling non tocca nessun dato, ma la verifica è obbligatoria perché è il punto in cui il
portale si distingue:

- Ogni numero mostrato è ancora tracciabile a BDAP/MEF, ISTAT, Eurostat, Banca d'Italia, MEF
  Dipartimento delle Finanze o Conti Pubblici Territoriali.
- Ogni elaborazione del portale (quote, pro capite, rivalutazioni, stime, intervalli) è ancora
  etichettata come tale **nella pagina**.
- I nomi ufficiali restano leggibili accanto a quelli riscritti: il «Nel rendiconto: …» della
  ricevuta fiscale, i nomi di missione, le classi MEF.
- «Previsioni definitive», «spese autorizzate», «entrate previste»: mai «ha speso» / «ha incassato».
- Le tre schermate di controllo: il pannello di dettaglio del sankey, il riquadro «Come leggerlo»
  di `/le-mie-tasse`, la nota di metodo di `/europa`.

### 12.5 Grammatica — passaggio a sé

Da fare **dopo** e **separatamente** dalla revisione di tono, su tutti i testi toccati:

- concordanza dei contatori (`countLabel`): mai «1 pubblicazioni»;
- frazioni calcolate mai stampate come numerali nudi («un 3»);
- percentuali su base negativa o che cambia segno: soppresse o spiegate;
- apostrofi tipografici coerenti (U+2019) dove i test li impongono;
- le espansioni degli acronimi lette ad alta voce: «l'Istituto Nazionale di Statistica (ISTAT)» sta
  bene in una frase, «Fonte: l'Istituto Nazionale di Statistica (ISTAT)» no;
- maiuscole: dopo la conversione a sentence case, controllare che i nomi propri restino maiuscoli
  («Stato», «Regioni», «Ministero»).

---

## Appendice A — Output di `w2-contrast-finale-v2.mjs`

Rigenerabile con `node w2-contrast-finale-v2.mjs`. **I numeri nei commenti di `:root` si copiano da
qui.** Tre righe cambiano rispetto alla prima stesura, ed è l'unica differenza fra `-v2` e l'originale:
`--warning` passa da orange-40 (3,31:1) a orange-35 (4,18:1) e le due righe di `--aggregate-grey`
passano da gray-45 (4,74:1) a gray-32 (7,81:1). Il totale non cambia: **118 coppie, 0 sotto soglia**.
Lo script ha i valori **cablati** nella costante `T`, non li legge dal `:root`: chi tocca un token
deve toccare anche quella tabella (vedi 12.2).


### Testo su superfici chiare

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| testo di base | `--ink` | `--card` | **17,40:1** | 4,50 | OK |
| testo secondario | `--muted` | `--card` | **7,03:1** | 4,50 | OK |
| link e numeri primari | `--primary` | `--card` | **5,57:1** | 4,50 | OK |
| testo di base | `--ink` | `--paper` | **15,96:1** | 4,50 | OK |
| testo secondario | `--muted` | `--paper` | **6,45:1** | 4,50 | OK |
| link e numeri primari | `--primary` | `--paper` | **5,11:1** | 4,50 | OK |
| testo di base | `--ink` | `--surface-soft` | **16,15:1** | 4,50 | OK |
| testo secondario | `--muted` | `--surface-soft` | **6,52:1** | 4,50 | OK |
| link e numeri primari | `--primary` | `--surface-soft` | **5,17:1** | 4,50 | OK |
| testo di base | `--ink` | `--surface-track` | **14,71:1** | 4,50 | OK |
| testo secondario | `--muted` | `--surface-track` | **5,94:1** | 4,50 | OK |
| link e numeri primari | `--primary` | `--surface-track` | **4,71:1** | 4,50 | OK |
| secondo inchiostro (poco usato) | `--ink-secondary` | `--card` | **9,62:1** | 4,50 | OK |
| controprova scartata: slate-44 come --muted | `slate-44` | `--paper` | **4,75:1** | 4,50 | nota — scende sotto 4,5 su --surface-track |
| controprova scartata: slate-44 come --muted | `slate-44` | `--surface-track` | **4,38:1** | 4,50 | nota — e' il motivo per cui --muted e' slate-36 |

### Scala del primario su --card

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| testo o grafica | `--primary-active blue-20` | `--card` | **12,61:1** | 4,50 | OK |
| testo o grafica | `--primary-strong blue-25` | `--card` | **10,27:1** | 4,50 | OK |
| testo o grafica | `--primary-hover blue-30` | `--card` | **8,33:1** | 4,50 | OK |
| testo o grafica | `--primary blue-40` | `--card` | **5,57:1** | 4,50 | OK |
| grafica: gradino del sankey, mai testo | `--primary-soft blue-48` | `--card` | **4,37:1** | 3,00 | OK |
| solo grafica (mai testo) | `--primary-mid blue-57` | `--card` | **3,27:1** | 3,00 | OK |
| solo su fondo scuro | `--primary-light blue-77` | `--card` | **1,83:1** | 3,00 | nota — 1,83:1 su chiaro: e' il token dei pannelli scuri, qui NON si usa |

### Accento e secondario

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| linea/pastiglia (grafica) | `--accent teal-32` | `--card` | **3,50:1** | 3,00 | OK |
| testo ammesso | `--accent-deep teal-26` | `--card` | **4,85:1** | 4,50 | OK |
| testo ammesso | `--accent-darker teal-20` | `--card` | **7,30:1** | 4,50 | OK |
| testo su --accent (nodo sankey) | `--ink` | `--accent teal-32` | **4,97:1** | 4,50 | OK |
| gradino della corsia spesa corrente | `--secondary-darkest seagreen-10` | `--card` | **14,37:1** | 4,50 | OK |
| gradino della corsia spesa corrente | `--secondary-darker seagreen-14` | `--card` | **10,51:1** | 4,50 | OK |
| gradino della corsia spesa corrente | `--secondary-deep seagreen-19` | `--card` | **7,43:1** | 4,50 | OK |
| gradino della corsia spesa corrente | `--secondary seagreen-24` | `--card` | **5,38:1** | 4,50 | OK |
| gradino piu' chiaro (grafica) | `--secondary-light seagreen-39` | `--card` | **3,69:1** | 3,00 | OK |

### Colori di sistema

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| .status.direct | `--success-ink emerald-15` | `--success-bg emerald-87` | **8,43:1** | 4,50 | OK |
| .status.derived / .dialog-facts i | `--warning-ink orange-20` | `--warning-bg orange-87` | **7,55:1** | 4,50 | OK |
| .status.limited | `--error-ink red-25` | `--error-bg red-96` | **10,75:1** | 4,50 | OK |
| errori del modulo /redditi | `--error-ink red-25` | `--card` | **12,06:1** | 4,50 | OK |
| .atlas-limit (allerta vera) | `--warning-ink orange-20` | `--card` | **9,41:1** | 4,50 | OK |
| avanzo / residuo positivo | `--success emerald-25` | `--card` | **4,98:1** | 4,50 | OK |
| saldo negativo (grafica) | `--negative red-50` | `--card` | **5,06:1** | 4,50 | OK |
| negativo scritto a parole | `--negative-ink red-37` | `--card` | **7,80:1** | 4,50 | OK |
| negativo a parole sulla pagina | `--negative-ink red-37` | `--paper` | **7,16:1** | 4,50 | OK |
| testo del .toast | `--white` | `--error-ink red-25` | **12,06:1** | 4,50 | OK |
| --warning come testo: NON si usa | `--warning orange-35` | `--card` | **4,18:1** | 4,50 | nota — 4,18:1: comunque solo una marca grafica, mai testo |

### Pannelli scuri (slate-20)

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| testo principale | `--on-dark = --white` | `--surface-dark` | **13,13:1** | 4,50 | OK |
| testo secondario | `--on-dark-soft = --line-soft slate-85` | `--surface-dark` | **9,38:1** | 4,50 | OK |
| terzo livello, assi | `--on-dark-muted = --line slate-78` | `--surface-dark` | **7,74:1** | 4,50 | OK |
| accento (sostituisce il lime) | `--on-dark-accent = --primary-light blue-77` | `--surface-dark` | **7,17:1** | 4,50 | OK |
| controprova: teal-60 come accento | `teal-60 #52e0db` | `--surface-dark` | **8,15:1** | 4,50 | nota — 8,15:1, ma il teal e' consigliato sui fondi saturi e sarebbe una terza famiglia |
| anello di fuoco inverso | `--focus-inverse = --white` | `--surface-dark` | **13,13:1** | 3,00 | OK |
| punto selezionato inverso | `--selected-inverse = --white` | `--surface-dark` | **13,13:1** | 3,00 | OK |
| linea degli assi scuri | `--on-dark-axis-line rgba(255,255,255,.42)` | `--surface-dark` | **3,61:1** | 3,00 | OK |
| bordo di componente su fondo scuro | `--on-dark-border rgba(255,255,255,.45)` | `--surface-dark` | **3,91:1** | 3,00 | OK |
| cursore del tooltip scuro | `--pointer-inverse rgba(255,255,255,.55)` | `--surface-dark` | **5,11:1** | 3,00 | OK |
| il fuoco NERO qui sparisce | `--focus gray-10` | `--surface-dark` | **1,33:1** | 3,00 | nota — 1,33:1: e' la ragione di --focus-inverse |

### Interazione

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| anello di fuoco su fondo chiaro | `--focus gray-10` | `--card` | **17,40:1** | 3,00 | OK |
| anello di fuoco sul bottone primario | `--focus gray-10` | `--primary` | **3,13:1** | 3,00 | nota — margine 0,13: il colore del bottone non si tocca senza rimisurare |
| anello di fuoco sulla pagina | `--focus gray-10` | `--paper` | **15,96:1** | 3,00 | OK |
| cursore verticale del tooltip | `--pointer rgba(26,26,26,.55)` | `--card` | **3,90:1** | 3,00 | OK |
| linea dello zero | `--zero-line rgba(26,26,26,.52)` | `--card` | **3,54:1** | 3,00 | OK |
| testo bianco su elemento selezionato | `--white` | `--selected = gray-10` | **17,40:1** | 4,50 | OK |

### Linee e assi

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| linea degli assi e bordo del tooltip | `--axis-line slate-52` | `--card` | **3,78:1** | 3,00 | OK |
| linea degli assi sulla pagina | `--axis-line slate-52` | `--paper` | **3,47:1** | 3,00 | OK |
| bordo di bottoni, campi e select | `--line-strong slate-44` | `--card` | **5,18:1** | 3,00 | OK |
| separatore decorativo (sotto 3:1 di proposito) | `--line slate-78` | `--card` | **1,70:1** | 3,00 | nota — 1,70:1: divide due blocchi, non identifica un componente |
| linea di riferimento UE-27 | `--baseline = --aggregate-grey gray-32` | `--card` | **7,81:1** | 3,00 | OK |

### Previsione

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| punto e tratteggio proiettati | `--forecast = --primary-mid blue-57` | `--card` | **3,27:1** | 3,00 | OK |
| scritta "Previsione" sopra la fascia | `--forecast-label = --primary-active blue-20` | `--forecast-band su --card` | **11,26:1** | 4,50 | OK |

### Confronti fra paesi

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| linea o barra sul fondo scheda | `--italy-blue = --primary` | `--card` | **5,57:1** | 3,00 | OK |
| linea o barra sul fondo scheda | `--country-1 viola` | `--card` | **7,72:1** | 3,00 | OK |
| linea o barra sul fondo scheda | `--country-2 mattone` | `--card` | **8,29:1** | 3,00 | OK |
| linea o barra sul fondo scheda | `--country-3 ocra` | `--card` | **3,61:1** | 3,00 | OK |
| linea o barra sul fondo scheda | `--country-4 smeraldo` | `--card` | **3,28:1** | 3,00 | OK |
| linea o barra sul fondo scheda | `--aggregate-grey = --bar-grey gray-32` | `--card` | **7,81:1** | 3,00 | OK |
| etichetta "UE-27" scritta in --ink | `--ink` | `--card` | **17,40:1** | 4,50 | OK |

### Serie di /lavoro

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| occupati | `--employed = --primary` | `--card` | **5,57:1** | 3,00 | OK |
| disoccupati | `--unemployed = --negative red-50` | `--card` | **5,06:1** | 3,00 | OK |
| inattivi | `--inactive = --accent teal-32` | `--card` | **3,50:1** | 3,00 | OK |
| nomi della legenda (testo, non tinta) | `--muted slate-36` | `--card` | **7,03:1** | 4,50 | OK |

### Sankey: gradini (soglia 3:1, etichette FUORI dal nodo)

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| taxRevenue (entrate tributarie) [0] | `blue-20` | `--card` | **12,61:1** | 3,00 | OK |
| taxRevenue (entrate tributarie) [1] | `blue-30` | `--card` | **8,33:1** | 3,00 | OK |
| taxRevenue (entrate tributarie) [2] | `blue-40` | `--card` | **5,57:1** | 3,00 | OK |
| taxRevenue (entrate tributarie) [3] | `blue-48` | `--card` | **4,37:1** | 3,00 | OK |
| otherRevenue (altre entrate) [0] | `blue-25` | `--card` | **10,27:1** | 3,00 | OK |
| otherRevenue (altre entrate) [1] | `blue-40` | `--card` | **5,57:1** | 3,00 | OK |
| otherRevenue (altre entrate) [2] | `blue-48` | `--card` | **4,37:1** | 3,00 | OK |
| otherRevenue (altre entrate) [3] | `blue-57` | `--card` | **3,27:1** | 3,00 | OK |
| currentSpending (spesa corrente) [0] | `seagreen-10` | `--card` | **14,37:1** | 3,00 | OK |
| currentSpending (spesa corrente) [1] | `seagreen-14` | `--card` | **10,51:1** | 3,00 | OK |
| currentSpending (spesa corrente) [2] | `seagreen-19` | `--card` | **7,43:1** | 3,00 | OK |
| currentSpending (spesa corrente) [3] | `seagreen-39` | `--card` | **3,69:1** | 3,00 | OK |
| capitalSpending (conto capitale) [0] | `teal-20` | `--card` | **7,30:1** | 3,00 | OK |
| capitalSpending (conto capitale) [1] | `teal-26` | `--card` | **4,85:1** | 3,00 | OK |
| capitalSpending (conto capitale) [2] | `teal-32` | `--card` | **3,50:1** | 3,00 | OK |
| capitalSpending (conto capitale) [3] | `seagreen-24 (prestito)` | `--card` | **5,38:1** | 3,00 | OK |

### Sankey: nodi e centro

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| nodo entrate tributarie | `--sankey-tax = blue-30` | `--card` | **8,33:1** | 3,00 | OK |
| nodo altre entrate | `--sankey-other = blue-48` | `--card` | **4,37:1** | 3,00 | OK |
| nodo spesa corrente | `--sankey-current = seagreen-19` | `--card` | **7,43:1** | 3,00 | OK |
| nodo conto capitale | `--sankey-capital = teal-26` | `--card` | **4,85:1** | 3,00 | OK |
| nodo avanzo | `--sankey-surplus = emerald-25` | `--card` | **4,98:1** | 3,00 | OK |
| nodo "Da finanziare" | `--sankey-gap = --negative red-50` | `--card` | **5,06:1** | 3,00 | OK |
| nome del nodo (testo, fuori dal nodo) | `--ink` | `--card` | **17,40:1** | 4,50 | OK |
| importo sotto il nome | `--sankey-note = --muted` | `--card` | **7,03:1** | 4,50 | OK |
| testo DENTRO il nodo centrale | `--white` | `--surface-dark` | **13,13:1** | 4,50 | OK |
| cifra dentro il nodo centrale | `--on-dark-accent blue-77` | `--surface-dark` | **7,17:1** | 4,50 | OK |

### Barre a proporzioni

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| tassello sul fondo scheda | `--stack-1 blue-25` | `--card` | **10,27:1** | 3,00 | OK |
| etichetta sopra il tassello (regola di charts.ts:768 invariata) | `--white` | `--stack-1 blue-25` | **10,27:1** | 4,50 | OK |
| tassello sul fondo scheda | `--stack-2 blue-40` | `--card` | **5,57:1** | 3,00 | OK |
| etichetta sopra il tassello (regola di charts.ts:768 invariata) | `--white` | `--stack-2 blue-40` | **5,57:1** | 4,50 | OK |
| tassello sul fondo scheda | `--stack-3 blue-57` | `--card` | **3,27:1** | 3,00 | OK |
| etichetta sopra il tassello (regola di charts.ts:768 invariata) | `--ink` | `--stack-3 blue-57` | **5,33:1** | 4,50 | OK |
| filo fra due tasselli adiacenti | `--card` | `--stack-1 blue-25` | **10,27:1** | 3,00 | OK |
| controprova: bianco su blue-57 | `--white` | `--stack-3 blue-57` | **3,27:1** | 4,50 | nota — 3,27:1: percio' il terzo tassello tiene --ink |

### Marchio e bandiera (informativo: i loghi sono esenti da WCAG 1.4.3)

| Coppia | Testo / segno | Fondo | Contrasto | Soglia | Esito |
|---|---|---|---|---|---|
| barretta verde sulla piastra del marchio | `--mark-green` | `--mark-white` | **2,95:1** | 0,00 | nota — 2,95:1 - misura informativa |
| barretta rossa sulla piastra del marchio | `--mark-red` | `--mark-white` | **3,95:1** | 0,00 | nota — misura informativa |
| barretta verde sulla scatola --primary | `--mark-green` | `--primary` | **1,72:1** | 0,00 | nota — il marchio resta com'e': vincolo (b) dell'utente |
| barretta bianca sulla scatola --primary | `--mark-white` | `--primary` | **5,08:1** | 0,00 | nota — misura informativa |
| barretta rossa sulla scatola --primary | `--mark-red` | `--primary` | **1,29:1** | 0,00 | nota — misura informativa |
| fascia tricolore: verde sulla pagina | `--flag-green (invariato)` | `--paper` | **4,39:1** | 0,00 | nota — misura informativa |
| fascia tricolore: rosso sulla pagina | `--flag-red (invariato)` | `--paper` | **4,74:1** | 0,00 | nota — misura informativa |

### Rampa di calore di /redditi (tetto su --primary-mid blue-57, base --surface-soft blue-97, testo sempre --ink)

| --heat | testo `--ink` | (controprova) testo bianco |
|---|---|---|
| 0% | **16,15:1** | 1,08:1 |
| 10% | **14,66:1** | 1,19:1 |
| 20% | **13,24:1** | 1,31:1 |
| 30% | **11,93:1** | 1,46:1 |
| 40% | **10,73:1** | 1,62:1 |
| 50% | **9,63:1** | 1,81:1 |
| 60% | **8,53:1** | 2,04:1 |
| 70% | **7,60:1** | 2,29:1 |
| 80% | **6,76:1** | 2,57:1 |
| 90% | **6,01:1** | 2,90:1 |
| 100% | **5,33:1** | 3,27:1 |

**Coppie misurate: 118. Sotto soglia e non dichiarate: 0.**
**Rampa di calore: minimo del testo `--ink` su tutta la rampa 5,33:1** (soglia 4,5) — nessuna banda morta, la soglia `.heat-dark` sparisce.


---

## 13. Correzioni dopo la verifica avversaria

Due verificatori hanno bocciato la prima stesura: uno sui contrasti (8 rilievi), uno sul piano
(15 difetti). **23 in tutto.** Qui c'è, per ognuno, che cosa era sbagliato e dove è stato corretto.
Sei ricercatori hanno rimisurato ogni numero leggendo i file; dove il verificatore stesso aveva
sbagliato, la riga lo dice.

### Dal verificatore del piano

| # | Difetto | Corretto in |
|---|---|---|
| 1 | **Censimento dei tooltip falso.** `charts.ts:494`, `:740` ed `europe.ts:638` non «lasciano il default»: i primi due sono già scuri, e il tooltip del sankey (`home.ts:637`) non era in nessuna lista. Eseguendo la versione vecchia si scriveva testo chiaro su fondo scuro rimasto. | **5.2 riscritta per intero** (5.2.0 censimento dei sette oggetti, 5.2.1 decisione, 5.2.2 modello, 5.2.3 intervento riga per riga con SOST/AGG, 5.2.4 modello scuro come ripiego, 5.2.5 `theme.ts` e lo smaltimento di `greenDark`, 5.2.6 le cinque interfacce TypeScript, 5.2.7 verifica) e **decisione 16**. Gli scuri erano **cinque**, non due; ora sono chiari tutti e sei |
| 2 | **«~25 `rgba(255,255,255,.x)`»** contro un cancello di fase 2 che ne pretende zero, senza tabella. | **Decisione 5** (conteggi veri: 93 `rgba()` + 58 esadecimali = **151 siti**, 32 alfa distinti) e **nuova sezione 2-bis-rgba**, riga per riga, con le regole di arrotondamento per ruolo. Il cancello è corretto due volte in **2-bis** (il commento con `rgba()` e il falso positivo su `#debt-deck`) |
| 3 | **La decisione 19 cambia i tag ma nessuna fase aggiorna i selettori CSS.** | **Decisione 19** riscritta e **fase 6**, la cui proprietà si estende a `public/styles.css` limitatamente a **sei** righe (690, 720, 1088, 1115, 1141, 1492). Il verificatore ne aveva contate quattro: mancavano `.europe-panel h3` e `.europe-method h3` |
| 4 | **I 77+7 `font-weight: 800|900` mai nominati**, mentre Titillium auto-ospitato si ferma a 700. | **Nuova sezione 4.5** e **sezione 0**: in CSS è **già fatto** dal commit «pesi allineati ai file veri» (77 righe, oggi zero); restano gli **8** `fontWeight: 800` lato ECharts (non 7: mancava `come-va.ts:560`), assegnati alla **fase 5**, con le tre perdite di gerarchia e la loro compensazione. In più i 4 pesi 650 e l'unico 500, che nessuno aveva contato |
| 5 | **`--inset-chip` perde `var(--chip, currentColor)`** e la legenda dei paesi diventa monocroma. | Il token è **cancellato** dal `:root` (non corretto: una custom property si risolve sull'elemento in cui è dichiarata, quindi la correzione proposta dal verificatore non funzionava), con la ragione scritta accanto a `--inset-legend`. **2-ter riga 1129** → «invariata», **decisione 11** (8 token invece di 9), **3.3** |
| 6 | **Tabella 3.4: una riga descrive un sito inesistente**, e il ramo scuro di `charts.ts:442` diventerebbe bianco su bianco. | **3.4 riscritta**: sei righe / sette siti verificati con `grep`, i due rami `selected` scritti per esteso, `charts.ts:867` con `THEME.selected` + `THEME.primary`, `axisPointer` con il ternario `dark ?` |
| 7 | **Le tre stringhe maiuscole di `home.ts:635-636` non sono prodotte da nessuna fase**, e le traduzioni inglesi sono anch'esse maiuscole. | **4.4** (costo i18n corretto: **tre chiavi da cancellare e nessuna nuova** — quelle in sentence case esistono già a `en.ts:42/43/52`, e il verificatore sbagliava a chiederne tre nuove) e **fase 6, Produce** |
| 8 | **La tabella delle CTA non ha la colonna inglese**, e quattro CTA statiche EN non sono nominate. | **6.3 riscritta** con la colonna inglese su tutte e dieci le righe, le quattro righe HTML EN per esteso, l'apostrofo tipografico della riga 3 e il vincolo di identità fra bottone statico e chiave |
| 9 | **La regola meccanica delle spaziature colpisce la barra di navigazione**, contro il vincolo (c). | **9.1, quinta esenzione**, con gli intervalli di riga (165-210 e 922-941), le **quattordici** regole colpite (il verificatore ne aveva contate sei) e la verifica d'uscita con `sed` |
| 10 | **`--accent-area` è l'alone di blue-77, non del teal:** il nome dice il colore sbagliato. | Rinominato **`--on-dark-accent-area`** nel `:root` (e spostato nel gruppo dei pannelli scuri), in **3.1**, **3.3**, **3.5** |
| 11 | **Il bordo sinistro dell'Italia non è prodotto da nessuna fase**, e due tinte delle tabelle di confronto mancano dalla 2-bis. | **Decisione 2**, **fase 4 Produce** (le due regole CSS, con l'avvertenza su `tr.is-italy` contro `.is-italy`), **2-bis-rgba** righe 123 e 150, token nuovo **`--row-italy`** (blue-87) in **3.3** e nel `:root` |
| 12 | **«al gradino più vicino, uno per uno, a occhio»**: l'unico passo del piano senza valore. | **9.2**: cinque righe con i sei siti e i valori calcolati dalla regola già dichiarata |
| 13 | **«tutte le altre 35»**, quando ne restano 33. | **4.4**: elenco dei 33 numeri di riga e controprova 6 + 3 + 33 = 42 |
| 14 | **Og-image incoerente con la 6.2**, e `og:image:alt` non aggiornato da nessuna fase. | **7.2** (testo allineato, sigla compresa), **nuova 7.3** (26 pagine, non 27: 18 da riscrivere, 8 da aggiungere, `analisi.html` esclusa — il verificatore diceva 27), **fase 7** |
| 15 | **Raggi e corpi come numeri letterali:** due sorgenti per lo stesso valore. | **5.4**: `THEME.radius` e `THEME.radiusPill` letti dal `:root` con `Number.parseFloat`, **otto** siti (quattro non erano censiti, e `home.ts:585` era `:587`); i **corpi** restano letterali, con la deviazione dichiarata perché `:root` non ha token di dimensione del testo |

### Dal verificatore dei contrasti

Il difetto strutturale era uno solo: **il piano misurava quasi tutto su `--card`, ma le superfici
chiare sono quattro.** Su `--paper`, `--surface-soft` e `--surface-track` ogni tinta di mezzo perde
fra 0,3 e 0,7 di rapporto.

| # | Rilievo | Corretto in |
|---|---|---|
| 16 | **`--accent-deep` «ammesso anche come testo»**: vero solo su `--card` (4,85), su `--paper` 4,45, sul binario 4,10. | `:root`, **commento riscritto**, valore invariato: teal-20 è già `--accent-darker` e fonderebbe due gradini del sankey. Ora dice che come testo vale solo su `--card` |
| 17 | **`--aggregate-grey` «regge anche l'etichetta UE-27»**: vero solo su `--card`. È l'unico caso in cui una scritta esiste davvero (la `markLine` di `europe.ts:711`). | `:root`, **valore → gray-32 `#525252`** (minimo 6,61:1 sulle quattro), **decisione 2**, **5.5** (validatore da rieseguire, con il ripiego scritto), **appendice A** (due righe, 4,74 → 7,81) |
| 18 | **`--primary-mid` «grafica, 3,27:1» senza dire su quale fondo**: 2,9972 su `--paper`. | `:root`, **commento che nomina la superficie**, valore invariato (blue-48 toglierebbe 4,5:1 sia a `--ink` sia a `--white` dentro le celle della rampa di calore), più le due righe che rendono vera la promessa: **fase 4** (fondo `--card` ai contenitori dei grafici) e **fase 5** (`backgroundColor: THEME.card`) |
| 19 | **`--warning` «solo marca grafica»**: 2,7953 sul binario, sotto anche il 3:1. | `:root`, **valore → orange-35 `#b36b00`** (minimo 3,54:1), **appendice A** (3,31 → 4,18). Costo zero: il token non porta testo |
| 20 | **`--primary` come link dentro un riquadro «attenzione»** (4,4666 su `--warning-bg`). PLAUSIBILE, nessun sito d'uso. | **Non corretto, dichiarato:** oggi `--warning-bg` sta solo su `.status.derived` e `.dialog-facts i`, che non contengono link. Se un giorno un link ci finisce dentro, il passo che passa è `--primary-hover` (6,68:1) |
| 21 | **`--success` e `--negative` come testo sul binario** (4,21 e 4,28 su `--surface-track`). PLAUSIBILE, nessun sito d'uso. | **Non corretto, regola scritta** nel commento di **`--surface-track`**: resta un binario e non porta né testo né segni di serie; se ci finisce sopra una scritta, quelle tinte vanno rimisurate |
| 22 | **`--accent` come segno grafico sul binario** (2,9601). PLAUSIBILE, nessun sito d'uso. | **Non corretto, stessa regola** di `--surface-track`. Il ricercatore ha trovato una quarta tinta nella stessa condizione che il verificatore non aveva visto, `--country-4` (2,78): è nominata anche lei nel commento |
| 23 | **Anello `--selected` (gray-10) sopra i riempimenti scuri** del sankey e delle barre a tasselli (fino a 1,21:1 sul lato interno). | **3.4**, i due rami scritti per esteso: il lato esterno tocca `--card` a 17,40:1 e WCAG 1.4.11 si accontenta di un lato adiacente sopra 3:1; sul ramo scuro il nucleo è `--selected-inverse` con il bordo del pannello, non bianco su bianco |

### Fuori dai 23, ma nella stessa verifica

- **`--negative-ink #992639` dato per «estraneo al sistema».** Falso: **red-37 esiste**, è alla riga
  60 di `design-tokens-italia`. La trascrizione in `docs/design-system-italia.md` ne riportava 3
  passi su 10 per red, emerald e orange: **21 passi ufficiali mancavano**, ora aggiunti (red-37 alla
  riga 139). Il token **resta**, con la provenienza scritta nel commento. Corretti anche due
  contrasti sbagliati nella trascrizione: blue-48 4,31 → **4,37**, blue-20 10,26 → **12,61** (era la
  copia della riga di blue-25).
- **Due errori del verificatore corretti dai ricercatori**, oltre a quelli già segnalati nelle righe
  5, 7 e 14: le regole dell'header colpite dalla 9.1 sono 14 e non 6 (riga 9), e i selettori CSS dei
  titoli sono 6 e non 4 (riga 3).
- **Il piano citava `styles.css:909-930`** per il blocco `@media` della navigazione: erano
  **898-917**, e dopo il commit dei font sono **922-941**. Corretto nei tre punti in cui compariva
  (vincolo (c), decisione 18, tabella 9.2).

### Che cosa resta aperto

1. **Il validatore dataviz non è stato rieseguito con gray-32.** Il controllo che dipende dalla
   chiarezza del grigio è il *Lightness band*. Comando e ripiego nella 5.5.
2. **`--row-italy` blue-87 `#bfdfff` è un gradino più scuro dell'azzurrino di oggi** (`#dcebfb`,
   circa blue-92, che `.italia` non pubblica): il contrasto regge con margine, ma la scelta va
   confermata a occhio nella verifica visiva.
3. **La forma del `:root`.** Il commit «i token ufficiali arrivano dal file» vuole `var(--it-color-…)` al posto degli
   esadecimali; il blocco consegnato scrive gli esadecimali con il nome ufficiale nel commento. Gli
   stessi valori, due forme: va scelta e dichiarata (sezione 0).
4. **Tre regole a peso 700 su carattere monospazio** (`styles.css:417`, `:650`, `:670`): Roboto Mono
   si ferma a 500, e quando `--font-mono` entra in quelle regole il browser sintetizza davvero il
   grassetto. Da decidere nella fase 3 (sezione 4.5).
5. **Tre delle 77 righe di peso non sono state verificate contro il markup generato**
   (`.resource-list a`, `.analysis-card-source a`, `#interest-source a`): la vicinanza a un 700 è
   plausibile per struttura, non confermata leggendo il template.
6. **La trascrizione tronca alla seconda decimale dove il `:root` arrotonda** (5,56 contro 5,57;
   10,26 contro 10,27): non è un errore, è una seconda convenzione. Da uniformare o da dichiarare.
7. **Lo script `fix-contrasti.mjs` ha una tabella `CLAIMS` scritta a mano** che cita ancora il testo
   vecchio dei commenti di `--accent-deep` e `--primary-mid`: va allineata prima di usarne l'output
   come verdetto su quei due token.
