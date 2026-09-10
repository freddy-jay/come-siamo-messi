# Anatomia condivisa delle schede e selettore della misura: disegno

Data: 2026-09-10. Ramo: `claude/anatomia-condivisa-redesign-03a922`, da `main`.

Fonte: handoff «Revisione e specifica · 9 settembre 2026» (`App evaluation and update checklist.zip`,
`design_handoff_mobile_first/`), specifiche 1 e 3 di 5. Mockup delle nove pagine a 390 e 1280 px, con i
testi e le cifre di oggi: https://claude.ai/code/artifact/c085841e-60da-4f40-8e31-2df38a492e6d

## Che cosa si vuole

Nove pagine hanno un grafico: `/pensioni`, `/debito-pubblico`, `/ricchezza`, `/regioni`, `/europa`,
`/lavoro`, `/crescita`, `/pressione-fiscale`, `/previsto-e-speso`. Oggi compongono la stessa scheda in
cinque modi: `mountPlayground` (`src/site/app/playground.ts`), le `.analysis-card` fisse nell'HTML, la
copia a mano del playground in `src/site/regioni.ts`, il DOM di `src/site/europe.ts` e le schede di
`src/site/come-va.ts`. Si costruisce un ordine solo, una volta, e ci si portano sopra le nove pagine.
Poi un selettore della misura unico al posto di `.unit-switch`, `.view-switch` e dei menu a tendina con
poche voci.

## Decisioni prese (10 settembre 2026)

1. **Si parte da `main`, non dalla PR #21.** La PR #21 (`claude/uiux-feedback-implementation-1ec3b3`)
   è un primo giro da un handoff precedente: è in conflitto con `main` su circa 31 file e alcune sue
   scelte sono smentite dal nuovo handoff (frecce ‹ › sui chip degli anni, niente pannello «Tutti gli
   anni», tab sopra il grafico). Resta aperta finché questo lavoro non la sostituisce.
2. **Struttura, non contenuto.** Ogni pagina tiene domande, cifre, note, fonti e comandi di oggi:
   cambiano ordine, posto e forma. Riscrivere le pagine come nei mockup del handoff (h1 che diventa la
   domanda, mazzi tolti, schede fuse) è un passaggio a sé.
3. **L'anatomia è quella del mockup** qui sopra.
4. **Il selettore della misura (specifica 3) entra in questo lavoro.**

## Aperto

### Dove vive «Come pubblicato / Rivalutato a oggi»

Com'è oggi:

- un comando solo in cima a `/pensioni`, `/debito-pubblico`, `/ricchezza` e alla home
  (`#value-mode-switch`);
- cambia ogni scheda della pagina che mostra euro, traducendo gli anni passati in euro di oggi con
  l'indice ISTAT;
- non tocca quote (% del PIL, % delle spese finali), conteggi e indici, né le schede che lo dichiarano
  («Questa scheda resta come pubblicata», `src/site/app/playground.ts:358`);
- non vale prima del 2003, perché l'indice ISTAT del portale parte da lì;
- non si salva: sta in memoria (`valueMode: "nominal"` in `src/site/context.ts:60`, scritto dal clic
  in `src/site/app.ts:240`) e a ogni caricamento di pagina torna «Come pubblicato».

Perché si scontra con il selettore della misura: una riga di tab è un elenco di scelte che si escludono,
cioè una domanda sola. La misura (Mediana / Media / Totale, % del PIL / Valore assoluto) è una domanda
della scheda; la correzione degli euro è un sì/no indipendente, che oggi vale per tutta la pagina.
Metterle nella stessa riga le moltiplica: 3 × 2 = 6 tab su Ricchezza · Quanta ricchezza, 4 × 2 = 8 su
Conti e depositi. La specifica 3 del handoff fa proprio così («Miliardi · % del PIL · Euro di oggi»),
ma i suoi mockup non disegnano le schede di Ricchezza, che sono quelle dove non regge.

| | Dove sta il comando | Che cosa cambia un tocco | Comandi su una scheda in euro |
|---|---|---|---|
| **A. Un comando per pagina** (oggi) | In cima alla pagina | Tutte le schede in euro della pagina | 0 (le tab portano solo la misura) |
| **B. Tab in più** (il handoff) | Nella riga di tab di ogni scheda | Tutte le schede in euro della pagina | 1 riga, fino a 8 tab |
| **C. Interruttore su ogni scheda** | Accanto alle tab | Tutte le schede in euro della pagina | 2 (tab e interruttore) |
| **D. Interruttore indipendente** | Accanto alle tab | Solo quella scheda | 2 (tab e interruttore) |
| **E. Nessun interruttore** | Da nessuna parte | Niente | 0: la risposta mostra le due cifre |

- **A.** Un posto, un significato, niente moltiplicazioni; dice il vero sul fatto che vale per la
  pagina. Sul telefono però sta lontano dal grafico che si sta leggendo, sta sopra schede che non
  tocca, e la specifica 3 lo toglie.
- **B.** Tutto quello che serve a leggere una scheda sta in una riga, come nei mockup del handoff. Su
  Ricchezza fa 6 e 8 tab, e sopra le tre la riga scorre sul telefono; una tab che sembra della scheda
  cambia anche le altre; mescola due domande nello stesso elenco.
- **C.** Si vede dove si guarda e le tab restano 2 o 3. Due comandi per scheda; sembra locale ma vale
  per tutte, quindi serve una riga come «vale per tutta la pagina»; occupa una riga in più a 390 px.
- **D.** Cambia solo quello che si tocca. Due schede della stessa pagina possono mostrare lo stesso
  anno in euro diversi, una accanto all'altra: chi le confronta viene ingannato senza che nessuno glielo
  dica. Più stato da portare nei link.
- **E.** Nessun comando; il sito lo fa già in un punto («euro come pubblicati: in euro di oggi sono
  +30,1 mld € (+32,7%)»). La tela mostra bene una serie sola: si perde il grafico rivalutato e resta
  solo la cifra; le risposte si fanno più dense.

Le domande che decidono:

1. Un tocco deve cambiare solo quella scheda (D) o tutte le schede in euro della pagina (A, B, C)?
2. Il comando sta una volta per pagina (A) o su ogni scheda (B, C, D)?
3. Una riga di più di tre tab va bene sul telefono (serve solo a B)?
4. Al lettore serve il grafico rivalutato o basta la cifra rivalutata (E)?
5. La scelta deve sopravvivere al cambio di pagina o a un link condiviso? Oggi no: qualunque opzione,
   tenerla vuol dire metterla nell'URL o in memoria del browser.

Vero con qualunque opzione: quote, conteggi e indici non cambiano mai e la scheda lo dice; gli anni
prima del 2003 non si rivalutano e la scheda dice quali; le etichette dicono sempre in quali euro sono
i numeri.

### Una PR o due

Anatomia e selettore insieme, oppure il selettore in una PR impilata su quella dell'anatomia.

## L'anatomia (specifica 1)

### L'ordine dei nodi, uguale a ogni larghezza

1. **Domanda e fonte.** Occhiello 14 px 700 `--muted` con il filo 22×2 px `--primary`, nella forma
   «tema · fonte» («Analisi interattiva» diventa il nome della fonte). Titolo della scheda a 24 px
   sotto i 768 px e 32 px sopra: la specifica chiede 32 e 48 per la domanda che è l'h1 della pagina,
   ma qui ogni pagina tiene il suo h1 sopra le schede.
2. **Risposta.** `--surface-soft`, bordo sinistro 4 px `--primary`, padding 16 px; etichetta 14 px
   `--muted`, cifra 40 px 700 `--primary`, frase 16 px `--ink`. La base è `.europe-answer`. È la prima
   cifra della lettura di oggi (il primo `metric` di `mountPlayground`, il primo riquadro di
   `.analysis-card-value`). La cifra prende la misura da `--type-answer` (`test/type-scale.test.ts`),
   che oggi va da 28 a 40 px: il piano decide se alzarne il minimo.
3. **Comandi.** Anno, poi misura, poi confronto. I select che restano sono alti 44 px sul select
   stesso, non sull'etichetta.
4. **Grafico.** Sopra la tela una riga «anno · valore» in `--font-mono` 14 px, scritta con
   `textContent` da `renderEchartsTimeLine`, `mountCategoryBars` e `mountStackedBar`: il valore scelto
   non vive solo nel tooltip. Altezza `--chart-height`: 240 px sotto i 576, 300 fino a 991, 360 da
   992. Eccezioni dichiarate, con l'altezza decisa dal numero di righe: barre per categoria, le 21
   regioni (righe da 44 px, perché si toccano), la classifica europea, i tre pannelli di `/lavoro`.
   Sotto i 992 px nessun nome di categoria dentro la tela: i nomi dei governi escono e la riga sopra il
   grafico nomina il governo del trimestre scelto.
5. **Legenda a righe.** Griglia `12px minmax(0,1fr) auto minmax(44px,auto)`, pallino 10×10 con
   `margin-top: 7px`, valore e quota in `--font-mono` 500 con `tabular-nums`. Le cifre di contorno di
   oggi (le altre voci di `.playground-readout`) diventano righe senza pallino; un valore lungo («In
   rosso di 82,2 mld €») va sotto il nome invece di schiacciarlo.
6. **Piede.** La nota di metodo, poi la fonte 14 px `--muted` a sinistra e **Condividi** 14 px 700
   `--primary` a destra (`navigator.share`, altrimenti copia del link). Il link porta lo stato della
   scheda (`?anno=`, `?modo=`, `?voce=`, più `scheda=` quando la pagina ne ha più d'una) e la pagina
   lo ripristina al caricamento. Da 992 px il piede occupa le due colonne, perché le note di oggi sono
   lunghe.
7. **Prossime domande.** Tre righe alte 56 px, 16 px 700, freccia `--primary`: il link «Continua» di
   oggi per primo, poi le pagine che seguono nello stesso gruppo di `NAV_LINKS`. La riga «Continua»
   sparisce. È `renderRelatedQuestions` in `src/site/app/nav.ts`.

### Da 992 px

`grid-template-columns: .34fr .66fr`: a sinistra domanda, risposta, comandi e legenda; a destra il
grafico; il piede sotto le due colonne.

### Pagina per pagina

- **Pensioni**: la scheda del bilancio dello Stato e quella del mazzo.
- **Debito pubblico**: la scheda degli interessi nella variante scura della stessa anatomia; nella
  scheda del mazzo «Anno» viene prima di «Misura»; il blocco Europa riusa le schede di `/europa`.
- **Ricchezza**: il calcolatore resta com'è (è un modulo, non un grafico); la scheda del mazzo prende
  l'anatomia.
- **Regioni**: `regioni.ts` passa alle stesse classi; righe da 44 px; la chiave dei colori va nelle
  righe di legenda.
- **Europa**: la scheda non ha titolo, la domanda è l'h1; «Che cosa confrontiamo» sta sopra la
  risposta, che dipende da lei; lo storico diventa una seconda scheda con i paesi come righe di legenda.
- **Lavoro, Crescita, Pressione fiscale**: il primo riquadro diventa la risposta, ogni serie ha una
  riga di legenda; dove il 2025 manca la riga dice «dato 2024».
- **Previsto e speso**: nessun grafico; il posto del grafico tiene i quattro passi dalla legge di
  bilancio al pagato; le due schede di riepilogo restano.

## Il selettore della misura (specifica 3)

- **Un componente.** `<div class="mode-tabs" role="tablist" aria-label="Misura">` con un
  `<button role="tab" aria-selected data-mode>` per opzione. `createModeTabs(host, options, current,
  onChange)`, senza stato; con una sola opzione non disegna nulla; ← → spostano il fuoco, Invio e
  Spazio attivano.
- **Dove.** Sotto il grafico sul telefono; in fondo alla colonna sinistra da 992 px.
- **Che cosa sostituisce.** `.unit-switch` (Pensioni e Debito: «In euro» / «In % delle spese
  finali»); il `.view-switch` di `/lavoro`; i menu con due-quattro voci che cambiano lettura: Misura di
  Debito (2), di Ricchezza (3 e 4: a quattro la riga scorre sul telefono), di Europa (3) e di Regioni
  (3), Mostra di Regioni (2), Ambito di Previsto e speso (2). Il `.view-switch` del catalogo cambia
  vista, non lettura, e resta.
- **Stato.** `?modo=` nell'URL, ripristinato al caricamento.

## Fuori da questo lavoro

Home, Le mie tasse, Redditi e il calcolatore di Ricchezza; lo sparkline del carosello (PR #22); i chip
degli anni con «Tutti gli anni» (specifica 2); il comando Confronta (specifica 4); le correzioni 2–5
della specifica 5.

## Verifica, a ogni passaggio

`npm run check`; pagina aperta a 390, 820 e 1280 px, in italiano e in inglese, nel tema chiaro e in
quello scuro; `/code-review` e critica di design; `?v=` alzato in tutte le pagine.

## Da sapere

- Il selettore IT/EN a 44 px sta su un ramo a parte, `fix/lang-toggle-tap-target`.
- `claude/language-switch-navbar-f27333`, non ancora unito, sposta lo stesso selettore nella barra del
  telefono.
