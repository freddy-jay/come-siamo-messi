# Developer handoff: Come siamo messi?

Consegna accettata del 29 ottobre 2026. Riferimento dei mockup: commit `30b80d54`, branch `codex/editorial-storylines`. Il feedback del proprietario conferma la direzione editoriale. La PR 70 ha integrato il seguito nel codice: lo [stato di integrazione](stato.md), verificato sul commit `3093f16c`, distingue le decisioni già attuate dai vincoli da preservare. Non è una certificazione del merge o del rilascio pubblico.

## Da dove partire

- [Galleria privata dei 17 mockup](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/).
- [Handoff completo leggibile dal telefono](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/handoff.html).
- [Riscontro alle 29 annotazioni](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/commenti.html).
- [Schede delle 17 pagine](pages.md): domande nell’ordine effettivo, ancore, grafici, dati e moduli da integrare.
- [Piano dati e formule](data-plan.md): cosa è già nella produzione, cosa va aggiunto e quali limiti preservare.
- [Criteri di accettazione e sequenza dei lavori](acceptance.md).

Nel repository, il pacchetto di riferimento è `mockups/arena-a2/`. `content/*.json` contiene testo IT/EN, figure, grafici, note visibili, metodo e fonti. `review-decisions.json` è il registro delle domande approvate per il mockup; `synthesis.json` conserva la proposta precedente, superata dove i commenti hanno richiesto modifiche. Non ripartire dai vecchi vincitori in `arena/` per riscegliere il filo delle pagine.

`review_charts.py` e `render_mockups.py` sono prototipi eseguibili, utili a capire geometria e comportamento. Il codice da consegnare al sito resta TypeScript sotto `src/site/`, HTML statico e CSS condiviso. Non portare Python, la struttura della galleria, i testi numerici congelati o il suo JavaScript inline nel percorso di produzione.

La galleria è privata del proprietario: un altro sviluppatore può usare il pacchetto locale anche senza accesso a Sites. Per riprodurla: dalla cartella `mockups/arena-a2/`, eseguire `python render_mockups.py`, poi `python build_comment_report.py` e servire `site/` con un server statico. `python validate_review.py` verifica il materiale del mockup. Per la produzione restano validi i comandi Node e TypeScript del repository.

## Obiettivo editoriale

Ogni pagina risponde subito a una domanda comprensibile. Il numero iniziale è derivato dallo snapshot, ha unità e periodo, e precede i controlli. Le domande successive nascono da ciò che il lettore ha appena visto: livello, storia, differenze, composizione o confronto personale. Non aggiungere grafici per raggiungere un numero fisso di schede.

Il filo A2 della home resta il riferimento: apertura con risposta disegnata, sequenza «Domanda n di N», dettagli facoltativi, fonte e metodo raggiungibili. La consegna del mockup contiene 62 passaggi su 17 pagine; Redditi ha tre passaggi, Pressione fiscale e Previsto e speso cinque. Il numero va derivato dal contenuto della pagina. Vocabolario e Catalogo sono pagine di riferimento. I 17 mockup includono «In un grafico», il cui accorpamento è stato attuato nella PR 70: oggi le due rotte rimandano al Catalogo.

I valori numerici dei JSON del mockup sono esempi verificati sulla fotografia dei dati disponibile, non costanti da incollare nei testi di produzione. Dopo una sincronizzazione, risposte, grafici, tabelle, CSV, confronti e frasi iniziali devono aggiornarsi dalla stessa funzione di modello.

## Ordine delle autorità

1. Commenti e indicazioni più recenti del proprietario, compreso il chiarimento Crescita «8 paesi su 27» con confronto completo apribile.
2. Regole correnti del repository: `AGENTS.md`, `CLAUDE.md` e `.claude/skills/` pertinenti.
3. Sequenze e contenuti correnti in `mockups/arena-a2/content/` e `review-decisions.json`.
4. Comportamenti e geometria dei mockup; le misure isolate del prototipo si adattano ai token di produzione.
5. Decisioni delle due Arena sulle rappresentazioni condivise, non sulla scelta di tutte le domande.

Per nuovi interventi confrontare il branch con il ramo di destinazione e con il lavoro parallelo del proprietario. I controller A2 correnti sono elencati nello [stato di integrazione](stato.md): non ripartire dai vecchi file nominati nelle schede del 29 ottobre. Non sostituire l’albero `public/` con `mockups/arena-a2/site/`.

## Sistema visivo e layout

Usare i ruoli già presenti in `public/styles.css`, `src/site/theme.ts` e `chart-theme.ts`. Nei grafici canvas/SVG i colori passano da `siteTheme()`; nessun esadecimale scritto nel modulo della pagina.

| Ruolo | Token esistente | Impiego |
| --- | --- | --- |
| Fondo pagina e scheda | `--paper`, `--card`, `--surface-soft` | Superfici nei due temi |
| Testo | `--ink`, `--ink-secondary`, `--muted` | Gerarchia senza ridurre il contrasto |
| Dato principale e link | `--primary`, `--primary-hover` | Risposta, serie Italia, azione |
| Serie UE e contesto | `--aggregate-grey`, `--axis-text` | Aggregato distinto anche dal testo/pattern |
| Assi e zero | `--axis-line`, `--zero-line` | Riferimento numerico leggibile |
| Bordi e focus | `--line`, `--line-strong`, `--focus` | Separazione, controlli e tastiera |
| Caratteri | `--font-sans`, `--font-display`, `--font-mono` | Titillium Web; dati dove previsto in Roboto Mono |
| Titoli e risposte | `--type-display`, `--type-title-1`…`4`, `--type-answer`, `--type-figure`, `--type-hero-figure`, `--type-lead` | Scala unica del sito |
| Cornice e raccordi | `--content-column`, `--radius`, `--radius-pill` | Colonna e componenti esistenti |
| Movimento | `--ease-out` | Curva esistente |

Valori attuali di produzione: colonna `--content-column: 1320px`; risposta `clamp(28px, 3vw, 40px)`; cifra di contorno `clamp(20px, 2.4vw, 32px)`; cifra principale al massimo `48px`; h1 `clamp(48px, 5vw, 56px)`, che scende a `40px` nel blocco mobile. Non confondere il limite delle cifre con la scala dei titoli.

### Adattamento alle larghezze

| Larghezza di verifica | Comportamento richiesto |
| --- | --- |
| 390px | Una colonna; testo e nome categoria completi; nessuno scroll della pagina in orizzontale; controllo almeno 44×44px; campo almeno 16px |
| 820px | Mantiene la lettura verticale; grafici e note senza colonne strette; valori mai tagliati |
| 1280px e 1440px | Griglia più ampia quando utile; schede dei governi a larghezza piena; nessun riquadro stretto con spazio inutilizzato |

La verifica corrente copre tutte e quattro le larghezze in IT/EN e in entrambi i temi; la vista tecnica `/analisi` esiste solo in italiano. Le matrici storiche del mockup restano quelle effettivamente eseguite.

Nel prototipo: colonna massima 1120px, padding pagina 16px sul telefono/28px oltre, spazio fra passaggi 42/52px; scheda 18/28px orizzontali. Le schede diventano due colonne da 992px; il confronto dei governi resta a una colonna. Questi numeri spiegano l’intento della preview, ma non introducono una seconda scala tipografica o un breakpoint globale nuovo nella produzione, che ha già il proprio comportamento sotto 768px.

## Componenti da condividere

I nomi seguenti descrivono i contratti della consegna, non nomi obbligatori di file. Preferire estensioni dei componenti attuali a copie per pagina. Le righe di dati si formattano una volta e alimentano grafico, tabella, CSV e testo accessibile.

| Componente | Dati/varianti | Comportamento |
| --- | --- | --- |
| Apertura A2 | domanda, risposta, periodo, unità, dato e righe | HTML iniziale da `build-leads`; si legge senza controlli e senza attendere JS |
| Filo di domande | chiave stabile, domanda, risposta, ponte | Un h1; h2 per i passaggi successivi; ancore preservate |
| Confronto | righe con chiave, nome, valore o `null`; quantità/scostamento; dominio e riferimento opzionale | Asse unico visibile; valore in colonna; nomi completi; Italia e UE riconoscibili senza solo colore |
| Periodi dei governi | periodo statistico, durata, parzialità, una/due misure, record di dettaglio | 12 schede cronologiche; scala comune; nessuna classifica di governo migliore |
| Serie storica | punti osservati, `null`, flags, unità | Serie completa; interrompere i segmenti alle discontinuità conservando il punto numerico |
| Distribuzione | fasce disgiunte o quote di una stessa base | Base dichiarata; somme coerenti con gli arrotondamenti |
| Intervalli per età | P10, Q1, mediana, Q3, P90 come limiti di classe; media nullable | Non simulare un box plot con quantili o estremi puntuali inesistenti |
| Mediana/media | due valori e definizioni | Schema concettuale; non una distribuzione osservata |
| Waterfall | inizio, fine, variazione, indicatore di totale | Ogni passaggio riparte dal restante precedente; asse 0–100 condiviso |
| Ricerca classe | limiti ufficiali, valore inserito, media/count della classe ove disponibili | Facoltativa; niente grafici delle soglie; nessuna interpolazione o imposta personale stimata |
| Selettore territorio | 21 codici, stesso anno e unità, serie per codice | Aggiorna insieme risposta, barre, storia, tabella e CSV; scala di confronto stabile |
| Dati/metodo/fonte | righe complete, file, note, link ufficiali | `<details>` nativo; i limiti necessari per capire il dato restano visibili fuori dal dettaglio |

### Regole dei grafici di confronto

- Quantità: origine zero significativa, dominio arrotondato che include tutti i valori e il riferimento. Esempio pressione fiscale: 0–50% del PIL, con UE 40,0% e distacco italiano +2,2 punti espliciti.
- Scostamenti: dominio simmetrico su zero, segni stampati, barre a destra/sinistra. Non colorare automaticamente un aumento come buono o cattivo.
- Una sola scala fisica per tutte le righe della stessa vista. Colonna dei numeri separata dalla traccia. Le etichette lunghe vanno a capo; quando necessario, tutte le righe del confronto usano il nome sopra la traccia.
- Modello di scala: passi semplici 1/2/5×10^k, limiti che contengono il massimo; per le variazioni dei governi usare la regola in `review_charts.py`. Nessun clipping al massimo del campione e nessun asse separato per categoria.
- Fonte completa sempre raggiungibile. Una selezione va dichiarata accanto al grafico. Crescita mostra prima otto paesi nella parte bassa e offre «Mostra tutti i 27 paesi»; tabella e CSV sono già completi. Regioni mostra direttamente tutti i 21 territori.
- Linee per la storia; pannelli separati per unità diverse. Mai doppio asse fra debito in euro e debito/PIL.

## Stati e interazioni da consegnare

Il prototipo ha dati incorporati: verifica l’aspetto e le interazioni indicate, non dimostra già la robustezza della produzione con rete lenta o file errati. Gli stati seguenti sono requisiti d’integrazione.

| Stato/azione | Specifica |
| --- | --- |
| Primo caricamento | Risposta e grafico d’apertura già nell’HTML; area dinamica con posto riservato e `aria-busy="true"` |
| Dati pronti | Aggiornamento dalla medesima funzione del lead; chiudere `aria-busy`; nessuno spostamento evitabile della pagina |
| Errore rete/schema | Messaggio semplice nell’area interessata e fonte/file disponibile; non sostituire con zero né mostrare spinner infinito; non presentare il vecchio snapshot come aggiornato |
| Singolo dato mancante | `Dato non disponibile`, vuoto nella serie e spiegazione; mantenere gli altri dati validi |
| Zero reale | Stampare zero; zero geometrico, non una piccola barra fittizia |
| Apertura dettagli/27 paesi | Click, Enter e Space; focus resta sul summary; nessuna navigazione necessaria; stato aperto/chiuso coerente |
| Campo classe vuoto/invalido | Output svuotato o richiesta comprensibile; non calcolare su stringa vuota; supportare reddito negativo e zero secondo le classi MEF |
| Campo valido | Intervallo ufficiale, eventuale media e numero di contribuenti; messaggio `aria-live="polite"`; non inviare o persistere il reddito nel modello del mockup |
| Cambio territorio | Un solo codice valido; aggiornamento atomico di ogni vista e CSV; revocare i vecchi object URL se usati |
| Tema | Entrambi i temi verificati; stato del controllo accessibile; usare il gestore di produzione, non la chiave locale `mockup-theme` della galleria |
| Lingua | Testo in `t` con traduzioni EN e stessi id; link interni con `localHref`; formattazione locale da funzioni condivise |

### Accessibilità e movimento

Usare gli elementi nativi per link, pulsanti, campi e `<details>`; ordine del DOM uguale alla lettura sul telefono. Ogni input/select ha una label, focus visibile, target minimo e stato comprensibile. I grafici hanno titolo, unità, periodo, valori e tabella equivalente. Tracce decorative nascoste agli screen reader, con nome e valore testuali disponibili. Non usare il colore come unico segnale di paese, direzione o selezione.

Preservare i controlli esistenti delle serie storiche (`renderEchartsTimeLine`), compresi tastiera e confronto fra anni dove pertinenti; il cambio di vista non deve rubare focus o distruggere inutilmente l’istanza ECharts. Non aggiungere gesture obbligatorie o tooltip necessari per leggere un valore.

Il movimento A2 esistente è un reveal `clip-path` da 600ms con `--ease-out`, sfalsato di 60ms; non scalare le barre deformando la misura. Con `prefers-reduced-motion` mostrare direttamente lo stato finale. Per la barra divergente, l’eventuale reveal deve partire dallo zero nella direzione corretta; omettere l’animazione se non si può garantire questa lettura. Nessun nuovo movimento è necessario per gli expander o i campi.

## Architettura d’integrazione

Rileggere `.claude/skills/writing-site-typescript/SKILL.md` prima di modificare codice. Tipi e guardie di snapshot in `src/site/types.ts` prima dell’uso; modello puro per formule e formattazione; stato in `AppContext` passato esplicitamente. Export con nome, unioni chiuse, `assertNever`, restringimenti DOM con `instanceof`/`mustBe`, niente `any`, cast di comodo o stato mutabile a livello di modulo.

Riutilizzare `src/site/answer-bars.ts`, `app/charts.ts`, `app/playground.ts`, `theme.ts`, `chart-theme.ts`, `text.ts`, `leads.ts` e i modelli di pagina. ECharts rimane vendorizzato e caricato da `echartsReady()` solo dove serve. Il nuovo confronto HTML può restare HTML se mantiene parità con tabelle, tema e accessibilità; non richiede una libreria nuova.

Le fonti del piano dati sono integrate nei sync elencati nello [stato di integrazione](stato.md). Ogni estensione successiva deve usare sync TypeScript con `OFFICIAL_HOST`, controllo dei redirect, validazione e scrittura atomica. Registrare metadati, flags e copertura; agganciare ogni sync a `package.json`/`npm run sync`. Non fetchare l’API ufficiale direttamente dal browser né usare `mockups/.../evidence` come database di produzione.

Per ogni pagina: aggiornare HTML IT/EN e le corrispondenti domande in `NAV_LINKS`; montaggio lazy in `app.ts`; lead statici e larghezze da modello; `page-start.ts` e precarichi; traduzioni; `site-assets.json`/`.vercelignore`; metodo e documentazione. Nuove rotte o rimozioni comportano anche sitemap, `llms.txt`, link di menu/footer e redirect. Alzare `?v=` secondo le regole correnti quando cambia il codice sito o `styles.css`.

## Decisioni attuate e condizioni da preservare

- **Accorpamento di In un grafico:** attuato nella PR 70. Redirect localizzati al Catalogo, PIL in Crescita e confronto interessi/istruzione nelle autorizzazioni dello Stato in Debito. Fonti e codice nello [stato di integrazione](stato.md).
- **Dati aggiornati:** scegliere al momento della sync l’ultimo periodo comune per ogni confronto, senza forzare tutti i capitoli all’anno più recente disponibile per la sola Italia.
- **Campi incompleti:** medie di età e intervalli si ricalcolano dalla completezza della nuova pubblicazione MEF; il fatto che oggi manchino tre medie non deve diventare un limite hardcoded per sempre.
- **Conflitti con il lavoro parallelo:** adottare le regole e i token del ramo di destinazione, conservando il significato e i comportamenti descritti; documentare eventuali adattamenti visivi nel PR.

Le rappresentazioni accettate non richiedono un nuovo torneo. Usare i vincoli della consegna insieme allo stato del codice e alle indicazioni più recenti del proprietario.
