# Design system .italia — note di riferimento

> **Ambito:** appunti e adozione documentati nel settembre 2026. Le tabelle conservano i token ufficiali e le decisioni di allora; i valori correnti del portale si verificano in `public/styles.css`, `src/site/theme.ts` e nelle [regole del repository](../AGENTS.md). Questo riferimento esterno non prevale sulle scelte successive del proprietario; vedere [l’indice della documentazione](README.md).

Appunti presi il **2026-09-08** da <https://designers.italia.it/design-system/fondamenti/> (tutte le
sottopagine) e dal file ufficiale dei token
<https://github.com/italia/design-tokens-italia/blob/main/dist/css/variables.css>.
Servono a chiunque lavori su questo repository: sono la fonte da citare quando si dice «il design
system italiano dice che…», così nessuno deve rifare la ricerca a memoria.

**Che cosa è questo documento e che cosa non è.** È una trascrizione delle regole altrui, non una
decisione presa su «Come siamo messi?». Il portale **non è un servizio pubblico**: non sta su un
dominio `.gov.it`, non è di una pubblica amministrazione, quindi nessuna di queste regole lo
obbliga. Adottarle è stata una scelta di stile, presa lo stesso giorno in cui questi appunti sono
stati raccolti: che cosa e con quali deroghe sta in fondo, nella
sezione «Che cosa il portale ha adottato».

---

## 1. Princìpi e intenzioni

<https://designers.italia.it/design-system/fondamenti/principi-e-intenzioni/>

| # | Principio | In una riga |
|---|---|---|
| 1 | Coerenza dell'esperienza digitale | Un'unica base per gli oltre 22.000 enti pubblici, personalizzabile tramite i design token. |
| 2 | Avvicinamento alla PA | Indicazioni pratiche sul linguaggio: il burocratese è una barriera d'accesso, non uno stile. |
| 3 | Efficienza realizzativa | Componenti e documentazione in un posto solo; stimano oltre il 30% di risparmio in progettazione e oltre il 45% in sviluppo. |
| 4 | Accessibilità come opportunità | Non solo adempimento di legge: un'interfaccia accessibile funziona meglio per tutti. |
| 5 | Diffusione della cultura progettuale | Il sistema è anche materiale didattico su accessibilità, inclusione, semplicità. |
| 6 | Open source per migliorare | L'open source è un metodo per rendere il codice più sicuro ed efficiente, non software gratis. |

## 2. Identità

<https://designers.italia.it/design-system/fondamenti/identita/>

- Carattere **Titillium**: obbligatorio per i servizi nazionali e territoriali.
- Colore primario **Blu Italia `#0066cc`**: obbligatorio per i servizi nazionali. I servizi
  territoriali possono scegliere un altro primario, purché usato con coerenza ovunque.
- Componenti **Header e Footer** (o loro varianti) obbligatori: sono ciò che comunica che si è
  dentro un servizio ufficiale.
- Dominio: `.gov.it` o `.italia.it` per i servizi nazionali; dominio chiaramente istituzionale per
  quelli locali (`regione.nomeregione.it`, domini comunali approvati, `.edu` per le scuole).
- Base normativa: CAD art. 53 comma 1-ter e Linee guida di design, requisito 4.5.
- Sono ammessi colori secondari, illustrazioni, motivi grafici e animazioni, se rispettano
  l'accessibilità.

## 3. Accessibilità

<https://designers.italia.it/design-system/fondamenti/accessibilita/>

- Livello: **WCAG 2.1 A e AA**, richiesto dalla norma tecnica **UNI CEI EN 301549:2021**.
  WCAG 2.2 è retrocompatibile e consigliato.
- Riferimenti italiani: **Legge Stanca** (legge 4/2004) e Linee guida AgID.
- I quattro pilastri: percepibile, utilizzabile, comprensibile, robusto.

Requisiti concreti citati nella pagina:

| Ambito | Requisito |
|---|---|
| Contrasto testo | ≥ 4,5:1 su sfondo |
| Contrasto testo grande (≥ 24px) | ≥ 3:1 |
| Contrasto elementi grafici e di interfaccia | ≥ 3:1 |
| Colore | Mai unico veicolo dell'informazione (WCAG 1.4.1) |
| Zoom | Fino al 400% con viewport 1280px (1024px per elementi a scorrimento orizzontale), senza tagli né scorrimento orizzontale |
| Tastiera | Ordine di Tab logico, focus sempre visibile, nessuna trappola; Tab, Shift+Tab, Invio, Spazio, frecce secondo gli ARIA Authoring Practices |
| Moduli | Etichetta esplicita per ogni campo, errori identificati con suggerimento di soluzione, campi obbligatori segnalati |
| Titoli | Gerarchia h1–h6 senza salti: chi usa screen reader naviga per lista di intestazioni |
| Testo alternativo | Descrittivo e conciso, mai «immagine di»; `alt=""` per le immagini decorative |
| Contenuti dinamici | Annunci con `aria-live`, gestione del focus nelle finestre modali |
| Movimento | Rispettare `prefers-reduced-motion`, niente autoplay senza controllo, niente lampeggi ≥ 3 Hz |

Strumenti citati: axe DevTools, axe-core, Pa11y, WAVE, Siteimprove, HTMLProofer per l'automazione;
NVDA, JAWS, VoiceOver per la verifica manuale. La pagina è esplicita sul fatto che gli strumenti
automatici non coprono tutti i criteri e che serve la revisione manuale.

Frase da tenere a mente: *«l'accessibilità è soprattutto una questione semantica»* — usare componenti
accessibili non rende accessibile un'applicazione.

## 4. Architettura dei design token

<https://designers.italia.it/design-system/fondamenti/design-tokens/>

Tre livelli:

1. **Globali** — valori grezzi (`color-blue-40: #0066cc`), mai applicati direttamente ai componenti.
2. **Semantici** — dicono a che cosa servono (`color-text-primary: color-blue-40`).
3. **Specifici** — contengono sempre il nome del componente (`button-background-color`).

Nome del token = elemento + categoria + proprietà + modificatore, separati da trattini.
Distribuiti come JSON su `italia/design-tokens-italia` e su Figma (UI Kit Italia, Tokens Studio).

**Nota per questo repo:** è la stessa architettura di `public/styles.css` + `src/site/theme.ts`, con
una differenza — qui i token globali e semantici stanno nello stesso blocco `:root`.

## 5. Colori

<https://designers.italia.it/design-system/fondamenti/colori/>

Quattro ruoli: **primario** (identità ed elementi interattivi), **accento** (interattivi su fondi
saturi), **di sistema** (successo, allerta, errore), **neutri** (testo, sfondi, bordi, separatori).

### Blu Italia (primario) — `--it-color-blue-*`

| Token | Hex | Contrasto su bianco |
|---|---|---|
| `blue-97` | `#f2f7fc` | 1,07:1 |
| `blue-87` | `#bfdfff` | 1,38:1 |
| `blue-77` | `#94c4f5` | 1,83:1 |
| `blue-67` | `#6aaaeb` | 2,45:1 |
| `blue-57` | `#4392e0` | 3,26:1 |
| `blue-48` | `#207ad5` | 4,37:1 |
| **`blue-40`** | **`#0066cc`** | **5,56:1** — valore base, «Blu Italia» |
| `blue-30` | `#004d99` | 8,32:1 |
| `blue-25` | `#004080` | 10,26:1 |
| `blue-20` | `#003366` | 12,61:1 |

### Accento teal — `--it-color-teal-*`

`teal-90 #ccfffd`, `teal-80 #a3f5f2`, `teal-70 #79ece8`, `teal-60 #52e0db`, `teal-50 #2bd6d0`,
`teal-42 #0bcbc5`, `teal-36 #09afa9`, **`teal-32 #089994`** (base, 3,5:1), `teal-26 #077f7b`,
`teal-20 #05615e`. Consigliato solo su fondi saturi.

### Colori di sistema

| Ruolo | Base | Chiaro | Scuro |
|---|---|---|---|
| Successo (emerald) | `emerald-25 #008055` | `emerald-87 #c8f6e7` | `emerald-15 #004d33` |
| Allerta (orange) | `orange-40 #cc7a00` | `orange-87 #f6e4c8` | `orange-20 #663d00` |
| Errore (red) | `red-50 #cc334d` | `red-96 #fbeff1` | `red-25 #661a26` |

Le tre famiglie hanno dieci passi ciascuna, non tre: la tabella qui sopra riporta solo i tre ruoli
semantici. Scale complete, dal piu' chiaro al piu' scuro:

- **emerald**: `emerald-87 #c8f6e7`, `emerald-77 #99eed2`, `emerald-67 #6ee7bf`,
  `emerald-57 #43e0ac`, `emerald-48 #22d499`, `emerald-40 #00cc88`, `emerald-35 #00b377`,
  **`emerald-25 #008055`** (base), `emerald-20 #006644`, `emerald-15 #004d33`.
- **orange**: `orange-87 #f6e4c8`, `orange-77 #eecd9a`, `orange-67 #e7b66e`, `orange-57 #e0a243`,
  `orange-48 #d48d22`, **`orange-40 #cc7a00`** (base), `orange-35 #b36b00`, `orange-30 #995c00`,
  `orange-25 #804d00`, `orange-20 #663d00`.
- **red**: `red-96 #fbeff1`, `red-90 #f5d6db`, `red-80 #ebadb8`, `red-70 #e08593`, `red-60 #d65c70`,
  **`red-50 #cc334d`** (base), `red-44 #b32d43`, `red-37 #992639`, `red-30 #7a1f2e`,
  `red-25 #661a26`.

### Neutri

- **Slate** (freddo, per testo secondario e bordi): `slate-20 #17324d`, `slate-28 #2f475e`,
  `slate-36 #455b71`, **`slate-44 #5c6f82`** (base), `slate-52 #768594`, `slate-62 #929da9`,
  `slate-68 #a3adb7`, `slate-78 #c5c7c9`, `slate-85 #d9dadb`, `slate-93 #ebeced`.
- **Gray**: `gray-10 #1a1a1a`, **`gray-15 #262626`** (base), `gray-25 #404040`, `gray-32 #525252`,
  `gray-45 #737373`, `gray-64 #a3a3a3`, `gray-83 #d4d4d4`, `gray-90 #e5e5e5`, `gray-96 #f5f5f5`,
  `gray-98 #fafafa`.
- **Seagreen** (tema secondario): `seagreen-10 #003121`, `seagreen-14 #004931`,
  `seagreen-19 #006242`, **`seagreen-24 #007a52`** (base), `seagreen-39 #329574`,
  `seagreen-54 #64af96`, `seagreen-69 #96cab9`, `seagreen-76 #afd7ca`, `seagreen-84 #c8e4db`,
  `seagreen-92 #e1f2ec`.

### Token semantici principali

| Token | Rimanda a |
|---|---|
| `color-text-base` | `gray-10 #1a1a1a` |
| `color-text-secondary` | `slate-28 #2f475e` |
| `color-text-muted` | `slate-44 #5c6f82` |
| `color-text-primary` (link) | `blue-40 #0066cc` |
| `color-link-hover` | `blue-30 #004d99` |
| `color-link-active` | `blue-20 #003366` |
| `color-background-muted` | `gray-96 #f5f5f5` |
| `color-background-primary-lighter` | `blue-97 #f2f7fc` |
| `color-background-emphasis` | `slate-20 #17324d` |
| `color-border-subtle` | `slate-78 #c5c7c9` |
| `color-outline-focus` | `gray-10 #1a1a1a` |

### Vietato

- Primario su sfondo `primary-light`.
- Accento o primario su fondi scuri saturi.
- Testo `secondary` o `muted` su fondi di successo, allerta o errore.
- Il colore come unico elemento che distingue un'informazione o un elemento interattivo.

## 6. Tipografia

<https://designers.italia.it/design-system/fondamenti/tipografia/>

| Famiglia | Token | Uso |
|---|---|---|
| **Titillium Web** | `--it-font-sans` | Titoli, sottotitoli, elementi interattivi, paragrafi. È il carattere identitario della PA digitale italiana. |
| **Lora** | `--it-font-serif` | Paragrafi lunghi |
| **Roboto Mono** | `--it-font-mono` | Dati tecnici, esempi di codice, **numeri e calcoli**; è anche `--it-data-font`, il carattere previsto per la visualizzazione dei dati |
| Titillium Pro | — | Versione sperimentale con leggibilità migliorata, retrocompatibile |

Scala: 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56 px (`--it-font-size-1` … `-11`).
Interlinee: 1,1 / 1,2 / 1,3 / 1,4 / 1,5 (`--it-font-leading-1` … `-5`).
Pesi: 200, 300, 400, 600, 700.
Tracking: `short -1px`, `narrow -1,3px`, `tight -2px`, `normal 0`.

| Stile | Dimensione (base → large) | Interlinea | Peso |
|---|---|---|---|
| H1 | 40 → 48 px | 1,2 | 700 |
| H2 | 32 → 40 px | 1,2 | 700 |
| H3 | 28 → 32 px | 1,2 | 700 |
| H4 | 24 → 28 px | 1,2 | 600 |
| H5 | 20 → 24 px | 1,2 | 600 |
| H6 | 16 → 18 px | 1,2 | 600 |
| Lead | 20 → 24 px | 1,3 | 400 |
| Corpo | 16 → 18 px | 1,5 | 400 |
| Didascalia | 14 px | 1,3 | 400 o 600 |
| Etichetta | 12 / 14 / 16 / 18 px | 1,1 | 600 |

Regole: **massimo quattro livelli di titolo per pagina** (H1–H4); **massimo 75 caratteri per riga**;
tracking −1px sui titoli; ritmo verticale su baseline di 4px, tutte le spaziature multipli di 4.

## 7. Griglia

<https://designers.italia.it/design-system/fondamenti/griglia/>

| Breakpoint | Da | Colonne | Contenitore |
|---|---|---|---|
| XS | 0 | 6 | 100% |
| S | 576px | 12 | 540px |
| M | 768px | 12 | 720px |
| L | 992px | 12 | 960px |
| XL | 1200px | 12 | 1176px |
| XXL | 1400px | 12 | 1320px |

Intercolonna: 12px da XS a M, 24px da L a XXL (variante graduata: 12 / 20 / 24 / 28).
Margini: 12px su tutti i lati, a ogni breakpoint.
Layout previsti: 1/2 + 1/2; 2/3 + 1/3; 3/4 + 1/4; tre da 1/3; quattro da 1/4.

## 8. Spaziature

<https://designers.italia.it/design-system/fondamenti/spaziature/>

Baseline **4px**. Scala: 4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 96 px
(`--it-spacing-1x` … `-24x`).

| Semantico | Valore |
|---|---|
| `spacing-3xs` | 4px |
| `spacing-xxs` | 8px |
| `spacing-xs` | 12px |
| `spacing-s` | 16px |
| `spacing-m` | 24px |
| `spacing-l` | 32px |
| `spacing-xl` | 40px |
| `spacing-xxl` | 48px |
| `spacing-3xl` | 96px |

Tre applicazioni: **stack** (verticale, fra sezioni e componenti), **inline** (orizzontale),
**inset** (interna a un componente). Regola: distanze più larghe fra le sezioni, più strette dentro
un gruppo di elementi; nel lavoro quotidiano si usano i token semantici, non quelli globali.

## 9. Bordi, raggi, ombre, dimensioni, icone

Bordi: `border-base 1px`, `border-double 2px`, `border-thick 4px`, `border-broad 8px`.

Raggi: **`radius-smooth 4px`**, `radius-rounded 40px`, `radius-circle 80px`. **Non esiste un raggio
intermedio**: o quasi squadrato, o molto tondo. Angoli arrotondati per bottoni, campi e schede
(«leggerezza visiva»); angoli squadrati per elementi formali come modali e riquadri informativi.

Ombre (`--it-elevation-*`, sempre da usare con parsimonia, luce coerente da una sola direzione):

| Token | Valore |
|---|---|
| `elevation-low` | `0 4px 4px 0 rgba(0,0,0,.05)` |
| `elevation-medium` | `0 8px 16px 0 rgba(0,0,0,.10)` |
| `elevation-high` | `0 16px 48px 0 rgba(0,0,0,.15)` |

Dimensioni: `sizing-quarter 25%`, `sizing-half 50%`, `sizing-two-thirds 75%`, `sizing-full 100%` —
percentuali sul contenitore, non pixel. Sui telefoni i bottoni vanno a larghezza piena.

Icone: `icon-size-xs 16px`, `-s 24px`, `-m 32px`, `-l 48px`, `-xl 64px`. Set di Bootstrap Italia e
UI Kit Italia. Regole: abbinare sempre un'etichetta di testo; un'icona sta da sola solo se il
simbolo è inequivocabile e comunque con testo leggibile dallo screen reader; usarle solo quando
strettamente necessario.

Proporzioni dei media: pagina `fondamenti/proporzioni/` **non recuperata** (il fetch ha restituito
contenuto vuoto due volte, il 2026-09-08). Da rileggere se serve.

## 10. Contenuti

<https://designers.italia.it/design-system/fondamenti/contenuti/>

- **Piramide rovesciata**: prima l'essenziale, poi il dettaglio.
- Titolo: massimo 70 caratteri spazi inclusi (oltre, Google lo taglia).
- Sommario / meta description: massimo 160 caratteri, chiuso da un punto, non ripete il titolo.
- Paragrafi: massimo 5 frasi. Il primo paragrafo non ripete il sommario.
- Titolo pagina in H1, il contenuto comincia da H2, nessun salto di livello.
- Elenchi puntati per la leggibilità, numerati per le procedure.
- Tabelle: poche colonne, poco testo, pensate per il telefono.
- Link interni nella stessa scheda, esterni in una nuova.
- Indice di pagina (navscroll) sui contenuti lunghi, con gli H2.
- Didascalia per immagini, grafici e visualizzazioni: massimo 2 righe, con attribuzione.

## 11. Linguaggio

<https://designers.italia.it/design-system/fondamenti/linguaggio/>

Principio: linguaggio **chiaro, essenziale, orientato all'azione**.

| Va bene | Non va bene |
|---|---|
| Il ravvedimento operoso non è più possibile se il Fisco ha già constatato la violazione | Costituisce causa ostativa alla facoltà di esperire il ravvedimento operoso la già avvenuta constatazione della violazione |
| L'ente ha annullato la pratica | Si è deciso di procedere all'annullamento della pratica |

- Sintassi semplice, **forme verbali attive**, niente nominalizzazioni.
- Linguaggio inclusivo: niente verbi abilisti («vedi», «leggi» → «scopri», «vai a»,
  «approfondisci»); niente maschile sovraesteso («la ministra», «la sindaca»); «persone con
  disabilità», non «disabili».
- **Maiuscole**: solo la prima lettera della frase (sentence case). Il maiuscolo continuo è
  difficile da leggere.
- **Numeri**: cifre per dati precisi; punto per le migliaia dai 10.000 in su (`11.800`); virgola per
  i decimali (`2,5`); numeri romani solo per leggi e secoli. Esempi ammessi: `8700`,
  `4 milioni e 325 mila persone`.
- **Date**: `25 gennaio 2018`, `lunedì 25 gennaio 2018`. **Orari**: `23:59`.
- **Telefoni**: `+39 06 123 456 78`. **Email** in minuscolo. **Indirizzi**: `Via Giulia 25, 00185, Roma`.
- **Unità di misura**: numero, spazio, simbolo SI: `3 km`, `25 °C`.
- **Acronimi**: «non aiutano la comprensione, evitali il più possibile». Se servono, nome per esteso
  seguito dall'acronimo fra parentesi alla prima occorrenza:
  `Presidenza del Consiglio dei Ministri (PCDM)`.
- **Norme**: spiegare il contenuto invece di citarlo, titolo fra parentesi dopo la spiegazione,
  sempre con il link (Normattiva).
- **Corsivo** solo per bibliografie, opere, parole straniere non comuni. **Grassetto** solo su
  parole chiave, mai su frasi intere. **Sottolineatura esclusivamente per i link.**
- **Allineamento a sinistra**, mai giustificato.
- Verifica: test di usabilità, test di leggibilità (Flesch-Vacca, indice Gulpease), test A/B,
  interviste.

## 12. Tono di voce

<https://designers.italia.it/design-system/fondamenti/tono-di-voce/>

Tre dimensioni: **autorevole ma accessibile** (istituzionale senza burocratese); **diretto e
personale** (dare del **tu**, mai il «lei» né forme impersonali); **sensibile al contesto**.

Come cambia il registro: successo → motivante e rassicurante; assistenza → empatico e disponibile;
transazioni (appuntamenti, pagamenti) → cortese ed efficiente; situazioni negative (multe, errori) →
chiaro e diretto, senza colpevolizzare; contesti delicati (lutto, privacy) → solidale e trasparente.

## 13. Microtesti

<https://designers.italia.it/design-system/fondamenti/microtesti/>

| Elemento | Va bene | Non va bene |
|---|---|---|
| Bottone | `Invia` | `OK` |
| Bottone | `Aggiungi un nuovo provider` | `Nuovo provider` |
| Campo di ricerca | `Cerca un documento` | `Fai una ricerca fra i documenti` |
| Menu a tendina | `Seleziona una regione` | `Seleziona un'opzione` |
| Conferma | `Vuoi annullare la pratica?` | `Sei sicuro?` |

- Bottoni e CTA cominciano con un **verbo d'azione specifico** che dice che cosa succede.
- Errori in tre parti: titolo che descrive il problema senza colpevolizzare, descrizione con causa e
  soluzione, CTA che risolve.
- Stati vuoti: perché è vuoto, come si riempie, CTA per cominciare.
- Conferme: formula «Vuoi + verbo», e lo stesso verbo sul bottone.
- Messaggi di successo: conferma, numero di riferimento, prossimi passi e tempi, CTA per proseguire.
- Terminologia coerente in tutto il servizio.

## 14. Versionamento

<https://designers.italia.it/design-system/fondamenti/versionamento/> — versionamento semantico
applicato a tutte le risorse del design system. Non approfondito in questi appunti.

---

## Che cosa il portale ha adottato, e dove ha derogato

**Adottato il 2026-09-08.** Il portale non è un servizio pubblico e non era tenuto a nulla di
quanto sta qui sopra: è stata una scelta di stile, presa per intero.

I valori non sono ricopiati. `public/vendor/tokens-italia.css` è `design-tokens-italia` 1.3.3 preso
tal quale, caricato da ogni pagina prima del foglio del sito, e il blocco `:root` di
`public/styles.css` è la mappa dei ruoli del portale su quei token: `--primary` non vale `#0066cc`,
vale `var(--it-color-blue-40)`. Un valore ufficiale sbagliato a mano non è più possibile — e la
trascrizione qui sopra aveva davvero 21 passi mancanti, scoperti proprio così.

| Ambito | Prima | Adesso |
|---|---|---|
| Colore primario | `--green #164f36` | Blu Italia `blue-40`, in ogni ruolo |
| Carattere | Segoe UI, Arial | Titillium Web, anche sugli assi dei grafici (cifre tabellari, da ottobre 2026); Roboto Mono per i codici dei dataset |
| Scala tipografica | 104 corpi sotto i 12 px, il più piccolo 7,7 px | i gradini del sistema, minimo 12 px |
| Tracking | 47 valori negativi in em | i tre gradini in pixel |
| Maiuscole | 42 `text-transform: uppercase` | sentence case, etichette a peso 600 |
| Link | colore ereditato, nessuna sottolineatura | primario e sottolineati nel corpo; menu e chip no |
| Raggi | dodici valori diversi | 4 px, e 80 px per le pastiglie |
| Ombre | sedici ombre scritte a mano | i tre gradini `elevation-*` |
| Spaziature | 468 valori fuori dal ritmo di 4 px | la scala del sistema |
| Griglia | sette breakpoint propri | 575 / 767 / 768 / 991 / 992 / 1199 / 1200 |
| Tooltip dei grafici | tre stili diversi | uno solo, chiaro |
| Acronimi | «MEF» nudo ovunque | sciolto alla prima occorrenza di ogni pagina |
| Tinte fuori da `:root` | 151 fra esadecimali e `rgba()` | zero |
| Marchio | quattro PNG verdi | ridisegnati in Blu Italia, senza maiuscolo né sigla nuda |

### Le deroghe, tutte dichiarate

- **La fascia tricolore** in cima a ogni pagina e **il segno del marchio**: scelta dell'utente. Il
  rosso della bandiera è sganciato dal rosso di sistema in un token suo, altrimenti sarebbe
  diventato `red-50`.
- **La barra di navigazione a gruppi**: struttura e comportamento invariati, cambiano solo i token.
  Le sue quattordici regole sono esenti anche dal passaggio sulle spaziature.
- **Le quattro tinte dei paesi** (`--country-1..4`): il design system non pubblica una tavolozza
  categoriale. Verificate con il validatore dei daltonismi della skill `dataviz`.
- **Le cinque destinazioni del viaggio di un euro** (`--journey-*`, con il seagreen di `--secondary-deep`
  e `--secondary-light`): deroga ritirata il 29 ottobre 2026 con il modello A2 di /viaggio-di-un-euro.
  Il waterfall usa il grigio del contesto per le uscite e il primario per quello che resta nel
  carrello, come le altre risposte disegnate; le cinque tinte non hanno più dove stare.
- **Le tinte trasparenti** (aloni, griglie, fasce di governo): il file ufficiale pubblica colori
  pieni, e un alone ha bisogno di un canale alfa che lì non esiste.
- **`--muted` a `slate-36` invece di `slate-44`**: il token semantico del sistema scende a 4,38:1
  sul binario delle barre, e `--muted` veste circa 140 dichiarazioni quasi tutte sotto i 14 px. Un
  gradino più scuro, preso per leggibilità.
- **Le note a 14 px invece di 12**: nel sistema 12 px è il gradino delle *etichette* e 16–18 px
  quello del corpo. Una frase con un verbo a 12 px rispetta il minimo e sbaglia il ruolo.
- **Le fasce degli assi di `/redditi` in grigio neutro**: prese dal sistema erano `blue-97`, cioè
  identiche alla cella più fredda della rampa di calore, e leggevano come colonne vuote. Prima
  erano verdi su una rampa verde, cioè distinte: qui l'aderenza letterale peggiorava la pagina.
- **I tap target a 44 px**: la regola del progetto è più severa di quella del sistema e resta.
  Tre controlli stavano a 43 px da prima di questo lavoro e ora hanno un `min-height`.
- **Il nome del sito a 20 px e in inchiostro**: il marchio non è un link, e con il primario addosso
  competeva con occhiello, titolo, CTA e link, tutti azzurri nello stesso schermo.

### Che cosa il design system non copre, e resta nostro

Non importiamo `bootstrap-italia`: 612 KB di CSS e 1,02 MB di JS, con Bootstrap 5, video.js, splide
e altri sette pacchetti sotto, per componenti che il sito non usa (due tabelle e un form in 27
pagine). Il foglio di stile del sito intero è 161 KB, e `CLAUDE.md` vieta build e framework.

## Il tema scuro

Le scale ufficiali sono dieci passi pensati per fondo chiaro e i token semantici hanno un valore
solo. Non esiste un `prefers-color-scheme` nel sistema né in Bootstrap Italia: il tema scuro è
quindi **una cosa nostra**, progettata e dichiarata qui. È però costruito con i **soli passi
ufficiali**: non nasce nessuna tinta nuova, cambia quale passo copre quale ruolo. Le uniche
eccezioni sono le quattro tinte dei paesi (il sistema non pubblica una tavolozza categoriale) e le
trasparenze (il file ufficiale pubblica colori pieni).

Vive in un blocco solo, `:root[data-theme="dark"]` in `public/styles.css`, subito dopo `:root`.
Nessun `@media` gemello: la preferenza del sistema viene risolta in JavaScript e scritta come
`data-theme` sull'elemento `html`, così l'elenco delle variabili scure esiste una volta sola.

**Non è il tema chiaro con le luminanze capovolte.** Ogni passo è stato scelto misurandolo sul
fondo scuro, con `node scripts/contrast.ts`, e ogni coppia dichiarata è verificata da
`test/contrast.test.ts` nei due temi: se un valore scende sotto soglia il test diventa rosso.

### Le superfici e gli inchiostri

| Ruolo | Chiaro | Scuro | `--ink` sopra | `--muted` sopra |
|---|---|---|---|---|
| `--paper` (pagina) | `gray-96` | `gray-10` | 15,96 | 7,64 |
| `--card` (scheda) | `white` | `gray-15` | 13,88 | 6,64 |
| `--surface-soft` (pannello) | `blue-97` | `slate-20` | 12,04 | 5,76 |
| `--surface-track` (binario) | `slate-93` | `var(--paper)` | 15,96 | 7,64 |

La scala sale `gray-10 → gray-15 → slate-20`: la scheda è più chiara della pagina e il pannello
interno più chiaro della scheda, cioè la gerarchia del tema chiaro letta al contrario.
`--ink` è `gray-96` e non il bianco pieno, che su `gray-10` abbaglia.

### Le tre decisioni che cambiano famiglia, e perché

1. **Il primario sale di due passi.** `blue-40` fa 2,72:1 su `gray-15`: non regge. Il link scuro è
   `blue-67` (6,17:1 sulla scheda, 7,10:1 sulla pagina), con `blue-77` sull'hover e `blue-87` sullo
   stato attivo, che è l'azzurro più chiaro pubblicato dal sistema. `--primary-soft` e
   `--primary-mid` non si toccano: i due gradini di mezzo funzionano già sul fondo scuro, ed è
   quello che tiene in piedi le quattro corsie del sankey senza riscriverle.
2. **L'accento passa dal teal al seagreen.** È la deroga che costa di più spiegare. Sul fondo scuro
   `teal-50` e `blue-67` distano **4,3** in deuteranopia, mentre la coppia del tema chiaro
   (`teal-32` contro `blue-40`) ne distava **40,2**: su `/lavoro` le linee «occupati» e «inattivi»
   sarebbero diventate una linea sola, e su `/regioni` le entrate e le spese pure. Il seagreen è
   l'altra famiglia verde del sistema, usata altrove solo dai contributi del viaggio di un euro, e
   sul fondo scuro sta a 20,6 dall'azzurro e a 31,3 dal rosso.
3. **Le quattro tinte dei paesi si rischiarano.** Le chiare sono scelte per il fondo bianco e sul
   nero non arrivano a 3:1. Le scure tengono le stesse quattro famiglie un gradino più chiare,
   tranne il viola, spostato verso il magenta perché sul fondo scuro viola e azzurro si avvicinano
   in protanopia (10,2 con il viola diretto, 14,5 con questo). Peggior caso della tavolozza scura
   **13,2**; peggior caso di quella chiara, già in produzione e sulla stessa metrica, **10,6**.

### Che cosa non cambia, di proposito

- **`--surface-dark` e tutta la famiglia `--on-dark-*`**: pannello storico, schede scure, sezione
  metodo e piede sono già scuri nel tema chiaro e restano identici. È anche il motivo per cui il
  ramo `dark: true` dei grafici non ha bisogno di un secondo ramo.
- **La fascia tricolore e il segno del marchio**: colori bandiera in tutti e due i temi.
- L'inchiostro sopra `--on-dark-accent` (la pastiglia azzurro chiaro dei pannelli scuri): quel
  fondo non cambia, quindi il testo sopra resta scuro in tutti e due i temi. È
  `--on-dark-accent-ink`, e non `--primary-active`, che nel tema scuro diventa chiaro e sparisce.

### L'interruttore

Un bottone tondo di 44 px accanto alla scelta della lingua: la luna sulla pagina chiara, il sole su
quella scura. Il segno dice **dove si va**, non dove si è: un bottone è un verbo.

È disegnato due volte, e a ogni larghezza se ne vede una sola. Sopra i 991 px sta nell'intestazione
accanto a IT/EN; sotto, quella copia sparisce e resta quella in fondo al pannello dell'hamburger,
dove diventa una riga come le altre, con il segno e la parola. A 390 px la barra ha già marchio,
lingua e hamburger: un quarto oggetto manda il nome del sito a capo. Due nodi e non uno spostato con
JavaScript, perché il CSS ne nasconde sempre uno con `display: none` e nell'albero di accessibilità
ne resta esattamente uno; tenerli allineati non costa niente, perché il click è un ascoltatore solo
sul documento e l'aggiornamento cammina su tutti i bottoni.

Gli stati che si premono sono **due**, non tre. Non c'è un bottone «Automatico» perché il valore di
partenza è già automatico: chi apre il sito con il telefono al buio trova la pagina scura senza aver
scelto niente, e la vede tornare chiara da sola se il telefono fa così. Il primo tocco è quello che
trasforma «come dice il dispositivo» in una scelta, salvata in `localStorage` per quel browser. La
memoria ha quindi tre valori possibili — `light`, `dark`, chiave assente — e l'interfaccia due:
l'assenza non è un terzo bottone, è lo stato prima della prima scelta.

Ogni pagina sceglie il tema con uno script in linea nel `<head>`, **prima** del foglio di stile: un
file esterno arriverebbe dopo il CSS, e chi legge al buio vedrebbe un lampo bianco a ogni
caricamento. Il `<meta name="theme-color">` ha due valori con `media`, ed è l'unico posto in cui una
tinta è ricopiata invece che richiamata: l'HTML non legge le custom property.

### Come si verifica

- `node scripts/contrast.ts <light|dark> --nome --altro-nome` misura le coppie con la formula WCAG
  2.1 leggendo i fogli di stile veri; con `--separazione` misura la distanza fra due tinte di serie
  in visione normale e nelle tre visioni anomale (Viénot 1999 + CIE76).
- `test/contrast.test.ts` verifica 52 coppie dichiarate nei due temi, che ogni variabile del blocco
  scuro esista anche in `:root`, che le tinte di serie del tema scuro si separino almeno quanto
  quelle del chiaro, e che lo script in linea sia in ogni pagina prima del foglio di stile.
- La verifica finale è sul **rendering vero**, non sui token: 84 rese (13 pagine più la home
  inglese × 390/820/1280 px × due temi), misurando colore e fondo effettivo di **ogni testo HTML**
  a schermo, con il fondo ricostruito risalendo gli antenati fino al primo opaco. Ha trovato sei
  coppie che il controllo sui token non vedeva, tutte con la stessa causa. Dopo le correzioni:
  **zero**.
- **Che cosa quella verifica NON vede:** i testi che ECharts disegna sulla tela — etichette degli
  assi, nomi dei governi sulle fasce, numeri dentro le barre e i nodi del sankey. Non sono nodi del
  DOM e nessuno script li può misurare così. Restano coperti dal test sulle coppie dichiarate (i
  ruoli `--stack-*-text`, `--on-primary`, `--axis-text` esistono proprio per questo) e dalla
  verifica a occhio. Il difetto più grosso del tema scuro è stato trovato lì: il nome del governo
  scelto su `/lavoro`, illeggibile, l'ha visto una persona guardando una schermata.

