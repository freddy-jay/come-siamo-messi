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
| c | **La barra di navigazione a gruppi con le tendine e l'hamburger resta com'è nella struttura e nel comportamento: cambiano solo i suoi token.** | Le `@media` di `public/styles.css:909-930` restano a `max-width: 1020px`. Il rimappaggio della griglia (decisione 18) tocca 760 → 768, 900 → 992, 1050 → 1200 e i contenitori, **non** la soglia dell'hamburger. Nessun cambio di markup nell'header. |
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
grigio per tutto ciò che non è un paese: `--aggregate-grey: #737373` (gray-45), con
`--bar-grey` e `--baseline` come alias. Validatore: 4 PASS su 5 controlli, unico FAIL il Chroma floor del
grigio, che è grigio per scelta. Esito testuale completo nella sezione 5.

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
del sito, `.atlas-limit b`, passa a `--warning-ink` (orange-20).

**5. Pannelli scuri.** Un solo fondo scuro: `--surface-dark: #17324d` (slate-20,
`color-background-emphasis`) per `.history-panel`, `.analysis-card-dark`, `.income-result-card`,
`.connections-section`, `.method-section`, il footer, `.topic-featured`, `.connection-card.featured`
e il nodo centrale del sankey. Accento sopra: `--on-dark-accent: var(--primary-light)` = blue-77
`#94c4f5`, 7,17:1. Tre livelli di testo: `--on-dark` bianco 13,13:1, `--on-dark-soft` slate-85
9,38:1, `--on-dark-muted` slate-78 7,74:1 — sostituiscono le ~25 `rgba(255,255,255,.x)` sparse.
**Niente blue-20 come fondo** (sarebbe primario su fondo scuro saturo del primario, che il sistema
vieta) e niente teal: slate-20 sta nella famiglia **Neutri** del documento (sezione 5, «Slate,
freddo, per testo secondario e bordi»), quindi non è un fondo saturo e un gradino chiaro della
scala primaria ci sta senza deroghe — mentre il teal sarebbe la scelta che una deroga la
richiederebbe («consigliato solo su fondi saturi»). Controprova misurata: teal-60 `#52e0db` darebbe
8,15:1, più di blue-77, ma introdurrebbe una terza famiglia cromatica.

**6. Rosso.** `--negative: #cc334d` (red-50, 5,06:1) per il saldo negativo, la voce «non coperto» e
la serie disoccupati; `--negative-ink: #992639` (red-37, 7,80:1) per il negativo scritto a parole;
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
piatti), 9 non sono elevazioni e diventano token propri (`--ring-*`, `--inset-*`,
`--meter-groove`, `--halo-live`), 2 restano `none`. Tabella riga per riga nella sezione 2-ter.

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

**16. Tooltip ECharts.** Un solo tooltip per tutto il sito, chiaro:
`backgroundColor: THEME.card`, `borderColor: THEME.axisLine` (3,78:1, l'unico bordo che si vede
contro un grafico bianco), `borderWidth: 1`, `borderRadius: 4`,
`textStyle: { color: THEME.ink, fontSize: 12, fontFamily: THEME.fontSans }`,
`extraCssText: \`box-shadow: ${THEME.elevationMedium};\``, `confine: true`. I due tooltip già scuri
(`come-va.ts:668`, `regioni.ts:538`) restano scuri sul fondo nuovo: `backgroundColor: THEME.surfaceDark`,
`borderColor: THEME.onDarkBorder`, `textStyle.color: THEME.onDark`.
**Trappola:** `--elevation-medium` deve arrivare da `theme.ts`; un `rgba(` scritto a mano dentro un
modulo pubblicato fa fallire `test/theme.test.ts`.

**17. Spaziature.** **Si fa**, in un passaggio meccanico separato, **dopo** la verifica visiva di
tutto il resto, in un commit suo annullabile. Regola esatta nella sezione 9.

**18. Griglia.** **Si fa**: 760 → 768, 900 → 992, 1020 e 1050 → 1200 per i breakpoint di layout, e
i contenitori 1099/1050 → 1176, 1020 → 960, 720 resta 720. **Eccezione: le `@media` della
navigazione (`styles.css:909-930`) restano a `max-width: 1020px`** — vincolo (c). Commit separato,
annullabile, dopo le spaziature.

**19. Titoli.** Cinque salti di livello, tutti chiusi: `nav.ts:245` e `:265` `<h4>` → `<h3>` (con le
copie statiche in `public/index.html:163-173` e `public/en/index.html` nello stesso commit);
`europe.ts:380` `<h3>` → `<h2>` (`:865` resta `<h3>`, annidato sotto); i quattro `<h4>` di
`tax-receipt.ts:170/175/180/185` → `<h3>`. In più `/le-mie-tasse` non ha `<h1>`: il titolo di pagina
è un `<h2>` (`public/le-mie-tasse.html:55` e la gemella EN) e diventa `<h1>`.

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
| `.atlas-limit b` | `#79513d` | `var(--warning-ink)` | 9,41:1 |
| `.dialog-facts i` | `#8a5a29` | `var(--warning-ink)` su `var(--warning-bg)` | 7,55:1 |
| `.account-ledger-bar.surplus i` | `#4d7a2a` | `var(--success)` | 4,98:1 |
| `.detail-breakdown li em` | `#8a4d39` | `var(--warning-ink)` | 9,41:1 |
| `.income-table td` | `color: #000` | `color: var(--ink)` | 5,33:1 nel punto peggiore |
| `.income-table td.heat-dark` | `color: white` | **regola cancellata** (sezione 5) | — |
| `.income-axis-x/-y` | fondo `#e2edce`, testo `var(--green-dark)` | fondo `var(--surface-soft)`, testo `var(--primary-strong)` | 9,96:1 |
| `body::before` | `#16834d` inline | `var(--flag-green)` | invariato a schermo |
| `.brand-mark i` | `#00a550` / `#f4f5f0` / `#e03a44` | `var(--mark-green)` / `var(--mark-white)` / `var(--mark-red)` | invariato a schermo |
| `.scenario-legend i` | `rgba(23,37,30,.16)` e `inset … rgba(23,37,30,.45)` | `background: var(--line)`, `box-shadow: var(--inset-legend)` | 3,78:1 il contorno |
| tutte le altre 40 tinte verdine inline | esadecimali a uso singolo | il token di superficie o di linea corrispondente | — |

Al termine della fase 2 **`public/styles.css` non contiene nessun esadecimale e nessun `rgba()`
fuori dal blocco `:root`**, nemmeno a uso singolo: la regola scritta nelle prime righe del file
diventa vera per la prima volta. Verifica:
`sed -n '/^:root {/,/^}/!p' public/styles.css | grep -nE '#[0-9a-fA-F]{3,8}|rgba?\(' ` non deve
stampare nulla.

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
| 1129 | `.europe-history-legend button[aria-pressed=false] i` | `inset 0 0 0 2px var(--chip, currentColor)` | `--inset-chip` | contorno di un pallino vuoto |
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
| `--lime-area` | `--accent-area` | `limeArea` → `accentArea` | |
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
`--accent-area`, `--forecast`, `--stack-1`, `--stack-2`, `--stack-3`, `--sankey-gap`,
`--radius-rounded`, `--radius-pill`, `--radius-mark`, `--elevation-low`, `--elevation-medium`,
`--elevation-high`, `--ring-focus-soft`, `--ring-tab-current`, `--ring-hover`, `--ring-active`,
`--inset-hairline`, `--inset-chip`, `--inset-legend`, `--meter-groove`, `--halo-live`,
`--font-mono`, `--tracking-short`, `--tracking-narrow`, `--tracking-tight`, `--leading-title`,
`--leading-body`, `--measure`, `--flag-green`, `--flag-white`, `--flag-red`, `--mark-green`,
`--mark-white`, `--mark-red`. Totale del blocco: **142 dichiarazioni**.

### 3.4 I sette siti di `THEME.italyRed`, smistati

| File | Che cosa disegna | Nuovo campo |
|---|---|---|
| `src/site/app/home.ts` | bordo del nodo sankey selezionato (`itemStyleFor`) | `THEME.selected` |
| `src/site/app/home.ts` | colore del nodo «Da finanziare» | `THEME.sankeyGap` |
| `src/site/app/charts.ts` | `axisPointer` / cursore verticale | `THEME.pointer` (`THEME.pointerInverse` nel ramo `dark: true`) |
| `src/site/app/charts.ts` | punto e anno selezionato | `THEME.selected` (`THEME.selectedInverse` nel ramo `dark: true`) |
| `src/site/app/charts.ts` | serie o barra negativa | `THEME.negative` |
| `src/site/regioni.ts:39` (`RED`) | residuo fiscale negativo | `THEME.negative` |

I quattro siti esatti in `charts.ts` sono le righe **442** e **450** (punto selezionato: riempimento
e bordo), **497** (`axisPointer`) e **867** (barra selezionata nella classifica orizzontale); alla
:867 anche il `THEME.green` del ramo non selezionato diventa `THEME.primary`. Verifica prima di
toccare: `grep -n "THEME.italyRed" src/site/`. Il rename `--red-fill` → `--negative-fill`
(`redFill` → `negativeFill`) è una cosa diversa e sta nella tabella 3.1.

### 3.5 Campi `THEME` da aggiungere

`primary`, `surfaceDark`, `onDark`, `onDarkAccent`, `accent`, `negative`, `selected`, `selectedInverse`,
`pointerInverse`, `axisLine`, `forecast`, `primaryArea`, `primaryFill`, `negativeFill`,
`accentArea`, `stack1`, `stack2`, `stack3`, `sankeyGap`, `elevationMedium`, `fontSans`, `fontMono`.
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

Le 42 regole CSS: `styles.css` righe 197, 234, 237, 255, 260, 270, 285, 298, 313, 324, 334, 339,
345, 365, 442, 476, 484, 499, 508, 541, 605, 613, 642, 654, 665, 685, 695, 727, 746, 753, 770, 774,
777, 789, 802, 820, 839, 845, 911, 1430, 1559, 1862.

Le 3 stringhe già maiuscole nel sorgente: `src/site/app/home.ts:635-636`, `` t`ENTRATE PREVISTE` ``,
`` t`SPESE AUTORIZZATE` ``, `` t`CONTO DELLO STATO` `` → `` t`Entrate previste` ``,
`` t`Spese autorizzate` ``, `` t`Conto dello Stato` ``. **Costo i18n: tre chiavi nuove in
`src/site/i18n/en.ts` e tre vecchie da cancellare**, altrimenti il test i18n fallisce due volte.

Sostituzione per ognuna delle 42:

| Gruppo | Selettori | Sostituzione |
|---|---|---|
| Occhielli | `.eyebrow` (197), `.detail-kicker` (255), `.analysis-number` (334), `.card-kicker` (789), `.footer-group > p` (820), `.dialog-theme` (839) | togliere `text-transform` e `letter-spacing`; **peso 700**; colore `var(--primary)` (o `var(--on-dark-accent)` dentro un pannello scuro) |
| Etichette e intestazioni di riquadro | tutte le altre 35 | togliere `text-transform` e `letter-spacing`; **peso 600**; colore `var(--muted)` salvo dove già più scuro |
| `.sankey-toolbar` (237) | applica `uppercase` al **contenitore** e lo eredita su bottoni, link «← Indietro», etichetta «Anno» e sulla frase intera `.sankey-hint` | togliere del tutto: nessuna regola figlia lo neutralizza oggi |
| `.tax-receipt header p` (613) | mette in maiuscolo una **frase** generata da `tax-receipt.ts:87` | togliere; è anche una nota → 14px peso 400 |
| `.nav-group-toggle` in `@media max-width: 1020px` (911) | override mobile | togliere; la barra non cambia struttura né comportamento (vincolo c) |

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

```
tooltip: {
  trigger: …,                       // invariato
  confine: true,                    // nuovo: a 390px non esce dal viewport
  backgroundColor: THEME.card,
  borderColor: THEME.axisLine,      // 3,78:1 sul fondo del grafico
  borderWidth: 1,
  borderRadius: 4,                  // --radius
  padding: [8, 12],
  textStyle: { color: THEME.ink, fontSize: 12, fontFamily: THEME.fontSans },
  extraCssText: `box-shadow: ${THEME.elevationMedium};`,
  formatter: …                      // invariato
}
```

Si applica a `charts.ts:494`, `charts.ts:740` ed `europe.ts:638`, che oggi lasciano il default
della libreria. I due già scuri restano scuri sul fondo nuovo: `come-va.ts:668` e `regioni.ts:538`
prendono `backgroundColor: THEME.surfaceDark`, `borderColor: THEME.onDarkBorder`,
`textStyle.color: THEME.onDark`.

**`extraCssText` non accetta `var()`**, e `test/theme.test.ts` vieta la sottostringa `rgba(` nei
moduli pubblicati di `public/`: l'ombra deve arrivare da `THEME.elevationMedium`, mai scritta a
mano. (Il divieto oggi non copre `public/app/*.js` perché `readdir` non è ricorsivo, ma copre
`public/europe.js`, `public/come-va.js` e `public/regioni.js`, e la regola di `CLAUDE.md` vale
comunque ovunque.)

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

**Raggi lato ECharts** (li ha solo il grafico, non il CSS, quindi sfuggono a un grep su
`styles.css`): in `charts.ts` il tassello della barra a proporzioni ha `borderRadius: 18` e
`[18, 0, 0, 18]` / `[0, 18, 18, 0]`, e la pastiglia della classifica orizzontale `borderRadius: 999`
(`charts.ts:867`); in `home.ts:585` l'etichetta del nodo centrale ha `borderRadius: 12`. Tutti a
**4** (il valore di `--radius`), tranne la pastiglia di `:867`, che è una pillola e va a **80**.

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

| # | File:riga | Oggi | Nuovo | Esito |
|---|---|---|---|---|
| 1 | `public/index.html:98` + `src/site/app/home.ts:309` | «Vedi il flusso completo» | «Mostra il flusso completo» | accettata |
| 2 | `src/site/app/home.ts:344` | «Vedi dettaglio» | «Apri il dettaglio» | accettata |
| 3 | `src/site/app/catalog.ts:230` | «Vedi i metadati originali nell'API BDAP» | «Apri i metadati originali nell'API BDAP» | accettata |
| 4 | `src/site/europe.ts:385` e `:505` | «Vedi classifica completa» | «Mostra la classifica completa» | accettata |
| 5 | `src/site/europe.ts:400` | «Leggi tutti i valori storici» | «Apri tutti i valori storici» | accettata |
| 6 | `src/site/come-va.ts:756` | «Leggi tutti i valori ({0} trimestri, dal {1})» | «Apri tutti i valori ({0} trimestri, dal {1})» | accettata |
| 7 | `src/site/come-va.ts:1039` | «Leggi tutti i valori ({0} trimestri, dal {1})» e «… ({0} anni, dal {1})» | «Apri tutti i valori …» | accettate (2 chiavi) |
| 8 | `public/regioni.html:64` | «E le tasse che versi tu, dove finiscono? Vedi la tua ricevuta →» | «E le tasse che versi tu, dove finiscono? Vai alla tua ricevuta →» | accettata: la domanda resta |
| 9 | `public/crescita.html:65` | «E le tasse? Vedi se la pressione fiscale è salita o scesa →» | **«E le tasse? La pressione fiscale è salita o scesa? →»** | accettata **nel principio, con testo diverso**: la versione proposta («Vai alla pressione fiscale») perdeva la domanda, che per `AGENTS.md` punto 1 è il gancio |
| 10 | `public/lavoro.html:65` | «E il PIL? Vedi se l'Italia cresce come l'Europa →» | **«E il prodotto interno lordo (PIL)? L'Italia cresce come l'Europa? →»** | come sopra, e assorbe lo scioglimento di PIL |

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
| `og-image.png` | **2400×1260** (1200×630 a 2×) | `--surface-dark` `#17324d` | Titolo «Come siamo messi?» in `--white`, Titillium 700, tracking `--tracking-tight`; sotto, in `--on-dark-accent` `#94c4f5`: «I dati del Ministero dell'Economia e delle Finanze, spiegati» — **sentence case, acronimo sciolto**; in basso l'indirizzo `comesiamomessi.it` in `--on-dark-soft`; il segno `.brand-mark` in alto a sinistra sulla sua scatola `--primary` |
| `logo.png` | 512×512 | `--primary` `#0066cc` | Il segno: tre barrette tricolori di altezza proporzionale 8/14/19, colori `--mark-green` / `--mark-white` / `--mark-red`, angoli `--radius-mark` scalati (8px su 31px di larghezza → ~132px su 512) |
| `favicon.png` | 192×192 | `--primary` | Stesso segno, senza rotazione (la rotazione di −2° del CSS a 16px non si legge) |
| `apple-touch-icon.png` | 180×180 | `--primary` | Come favicon, con un margine interno del 10% (iOS ritaglia gli angoli) |

**Perché 2400×1260 e non 1200×628.** Il file di oggi è 1201×627, ma le pagine dichiarano già
`<meta property="og:image:width" content="2400">` e `content="1260"`: nessuno dei due valori
corrisponde. 1200×630 è il rapporto 1,91:1 dello standard Open Graph; renderizzare a 2× lo rende
nitido e rende vero, per la prima volta, il meta già presente. È una deviazione dalla misura
indicata nel brief (1200×628), dichiarata qui.

### 7.3 `theme-color`

In tutte e 27 le pagine, subito dopo `<meta name="viewport">`:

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
5. **28px, 36px e 44px come spaziatura** sono multipli di 4 ma non stanno nella scala semantica e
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
| altri `max-width` minori (700, 660, 650, 640, 620) | al gradino più vicino fra 540 e 720 | uno per uno, a occhio |
| **`@media (max-width: 1020px)` di `styles.css:909-930` (navigazione)** | **resta 1020px** | **vincolo (c): la barra non cambia comportamento** |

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
**Produce:** il nuovo `:root` (sostituisce le righe 6-119) con sotto il blocco `@font-face`; il
nuovo `theme.ts`; la sostituzione dei ~177 `var()` rinominati nel corpo di `styles.css`; le 58
tinte inline sostituite dai token (sezione 2-bis); i call site TypeScript aggiornati (sezione 3.4);
i tre documenti riscritti (sezione 3.6). **Nessun cambio di layout**: solo colori, nomi e valori.
**Perché è indivisibile:** `read()` in `theme.ts` lancia se il token manca, e il CSS scarta al
calcolo del valore ogni `var()` che punta a un token inesistente. Un commit che contenesse solo il
`:root` servirebbe una pagina senza colori con tutti i test verdi.
**Verifica:** `npm run build:site && node --test test/theme.test.ts`; poi
`sed -n '/^:root {/,/^}/!p' public/styles.css | grep -nE '#[0-9a-fA-F]{3,8}|rgba?\('` → nessuna
riga; poi `npm test`.
**Commit:** sì, uno solo. `refactor(design): primario Blu Italia e token semantici del design system .italia`

### Fase 3 — Tipografia
**Proprietà:** `public/styles.css`.
**Produce:** la tabella 4.1 applicata, i tracking della 4.3, `--measure` sui paragrafi di corpo,
interlinea 1,2 sui titoli e 1,5 sul corpo.
**Verifica:** `node scripts/check-home-mobile.ts` (390×844, IT e EN) e apertura a mano a 390, 820 e
1280px. I test non vedono la resa.
**Commit:** **due**. Il primo con tutto tranne l'aumento del corpo delle note; il secondo, separato
e annullabile, con il solo passaggio delle note da ~11px a 14px (+27% di larghezza: è il singolo
cambiamento con più rischio di rottura a 390px).
`feat(design): scala tipografica del sistema, Titillium e Roboto Mono` + `feat(design): note a 14px`

### Fase 4 — Maiuscole, link, fuoco, raggi, ombre
**Proprietà:** `public/styles.css`.
**Produce:** le 42 maiuscole CSS a sentence case con i pesi della 4.4; i link della decisione 14; la
regola unica del fuoco e la sua eccezione inversa; `--radius` ovunque; le 28 ombre della 2-ter.
**Verifica:** `npm test`; navigazione con Tab su home, `/europa` e `/redditi`, verificando che
l'anello si veda anche dentro i pannelli scuri.
**Commit:** sì. `feat(design): sentence case, link sottolineati, fuoco e raggi del sistema`

### Fase 5 — Grafici
**Proprietà:** `src/site/app/charts.ts`, `src/site/app/home.ts`, `src/site/europe.ts`,
`src/site/come-va.ts`, `src/site/regioni.ts`.
**Produce:** la sezione 5 per intero — `fontFamily` dai token, i tre Arial di `come-va.ts`, il
tooltip unico, il pavimento di 11px, le rampe, `STACK_COLORS`, i bordi dei tasselli.
**Verifica:** `npm run build:site && npm test`; `node scripts/check-home-mobile.ts`;
`node scripts/check-europe-browser.ts`; apertura a mano di `/`, `/europa`, `/lavoro`, `/regioni`,
`/redditi` alle tre larghezze.
**Commit:** sì. `feat(grafici): tooltip unico, caratteri dai token e rampe del design system`

### Fase 6 — Titoli e copia
**Proprietà:** `src/site/app/nav.ts`, `src/site/app/tax-receipt.ts`, `src/site/europe.ts`,
`src/site/app/home.ts`, `src/site/come-va.ts`, `src/site/regioni.ts`, `src/site/app/debt.ts`,
`src/site/app/execution.ts`, `src/site/app/pensions.ts`, `src/site/i18n/en.ts`, le 27 pagine,
`public/data/atlas.json` e `atlas.en.json`.
**Produce:** la decisione 19 (i salti di titolo, con le copie statiche della griglia nello stesso
commit) e la sezione 6 (acronimi e CTA).
**Verifica:** `node scripts/i18n-keys.ts --missing` → `{}`;
`node --test test/i18n.test.ts test/static-nav.test.ts`; ispezione della gerarchia con
`grep -oE "<h[1-6]" ` su ogni pagina resa.
**Commit:** sì. `feat(testi): acronimi sciolti, CTA con verbo d'azione, gerarchia dei titoli`

### Fase 7 — Marchio e meta
**Proprietà:** `scripts/brand/`, `public/og-image.png`, `public/logo.png`, `public/favicon.png`,
`public/apple-touch-icon.png`, le 27 pagine (solo la riga `theme-color`).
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
**Produce:** il bump di `?v=136` a `?v=137` **in ogni occorrenza di ogni pagina** (75 occorrenze fra
`public/*.html` e `public/en/*.html`).
**Perché in fondo e tutto insieme:** `test/i18n.test.ts` prende solo il **primo** `?v=` della pagina
italiana e verifica che la stringa compaia nella gemella inglese. Un bump parziale passa il test e
lascia il browser con il CSS vecchio e il JavaScript nuovo (`max-age: 300` in `server.ts` per gli
asset non json/html). Se serve un'anteprima prima della fine, si bumpa comunque **tutte** le pagine
insieme e si ribumpa alla fine.
**Verifica:** `grep -c 'v=137' public/*.html public/en/*.html` e `grep -c 'v=136' …` → zero.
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

Comandi: `npm start` poi apertura a mano; più `node scripts/check-home-mobile.ts` e
`node scripts/check-europe-browser.ts`, che sono gli unici due controlli automatici che guardano la
resa a 390px e **non stanno in `npm run check`**.

### 12.2 Contrasti

`node w2-contrast-finale.mjs` → **118 coppie, 0 sotto soglia** (appendice A). Da rieseguire dopo
ogni modifica al `:root`. In più, a schermo: verifica di un'etichetta d'asse a 11px su `/regioni` e
di una nota su `--surface-track`, che sono le due coppie con il margine più stretto.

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

## Appendice A — Output di `w2-contrast-finale.mjs`

Rigenerabile con `node w2-contrast-finale.mjs`. **I numeri nei commenti di `:root` si copiano da
qui.**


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
| .atlas-limit b (allerta vera) | `--warning-ink orange-20` | `--card` | **9,41:1** | 4,50 | OK |
| avanzo / residuo positivo | `--success emerald-25` | `--card` | **4,98:1** | 4,50 | OK |
| saldo negativo (grafica) | `--negative red-50` | `--card` | **5,06:1** | 4,50 | OK |
| negativo scritto a parole | `--negative-ink red-37` | `--card` | **7,80:1** | 4,50 | OK |
| negativo a parole sulla pagina | `--negative-ink red-37` | `--paper` | **7,16:1** | 4,50 | OK |
| testo del .toast | `--white` | `--error-ink red-25` | **12,06:1** | 4,50 | OK |
| --warning come testo: NON si usa | `--warning orange-40` | `--card` | **3,31:1** | 4,50 | nota — 3,31:1, sotto AA: e' solo una marca grafica |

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
| linea di riferimento UE-27 | `--baseline = --aggregate-grey gray-45` | `--card` | **4,74:1** | 3,00 | OK |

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
| linea o barra sul fondo scheda | `--aggregate-grey = --bar-grey gray-45` | `--card` | **4,74:1** | 3,00 | OK |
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
