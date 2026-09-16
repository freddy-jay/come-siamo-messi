# Ricerca per una direzione di design

Ricerca web e ispezione del repository: **16 settembre 2026**.
Base della proposta: `origin/main`, commit `5f38135`.
La prima ispezione locale era su `b36c647`; la differenza con main è PR #23,
che riordina il menu mobile. Nessuna delle due PR di redesign è trattata come
comportamento già pubblicato.

## Metodo e limiti

Domanda: quali strutture aiutano una persona non esperta a leggere un dato
pubblico e danno agli agenti criteri ripetibili per progettare?

Sono stati confrontati tre prodotti di divulgazione economica, una guida
editoriale ai grafici, un vocabolario visuale e sistemi di interfaccia/accessibilità.
I riferimenti sono fonti primarie degli autori dei prodotti o delle regole.
Per ogni riferimento separiamo osservazione, adattamento proposto e limite.
Nessun punteggio estetico viene presentato come risultato sperimentale.

USAFacts, Our World in Data e Treasury sono stati aperti nel browser, oltre alla
lettura delle pagine. La home e Debito del repository sono stati osservati a
390 e 1280 px. Gli articoli di ONS, Datawrapper, GOV.UK e Designers Italia sono
stati letti sul web. La ricerca non comprende interviste, analytics o test con
lettori del portale: l'effetto sulla comprensione è ancora un'ipotesi.

## Diagnosi: che cosa abbiamo già

| Evidenza verificata | Valore da conservare | Decisione proposta |
|---|---|---|
| `AGENTS.md`: risposta per prima, dati ufficiali, limiti e due temi | Posizionamento editoriale già chiaro | Tradurlo in anatomie, default e criteri pass/fail |
| `docs/design-system-italia.md`: token, font, eccezioni e tema scuro | Identità coerente, nessuna nuova libreria necessaria | Conservare la base e specificare i ruoli |
| `app/questions.ts`: sei risposte da snapshot, mini-grafici, fonti e condivisione | La home ha già fatti reali, non solo promesse | Dare un ordine visivo; rendere visibili le altre domande senza dipendere dallo swipe |
| Home a 1280 px: tre schede di pari peso; a 390 px una scheda e comandi del carosello | Buona leggibilità della singola cifra | Un fatto principale e indice verticale, senza moltiplicare CTA piene |
| `public/debito-pubblico.html`: risposta sullo stock nell'introduzione, poi scheda interessi, poi esploratore dello stock | Dati e distinzioni già disponibili | Mettere prima il grafico dello stock; interessi come domanda successiva |
| `NAV_LINKS`: domanda «Chi ha creato più posti di lavoro?»; descrizione di serie con governi sullo sfondo | Tema rilevante per il lettore | Evitare una promessa causale che la cronologia da sola non prova |
| `styles.css`: molti ruoli condivisi e regole specifiche per pagina | Investimento esistente riusabile | Specificare quando riusare o derogare, senza riscrittura globale |
| Review del 7 settembre e piani successivi | Memoria dei problemi | Non ripubblicare vecchi difetti come ancora aperti senza riverifica |

Questo è un audit della struttura selezionata, non una nuova revisione tecnica
completa delle 12 destinazioni del registro. Nessun tasso di abbandono o problema
di conversione è stato misurato.

## Riferimenti da cui prendere ispirazione

### R1 · USAFacts: risposta e scala del numero

[How much does the US federal government spend?](https://usafacts.org/answers/how-much-does-the-us-federal-government-spend/country/united-states/)

**Osservato:** domanda esplicita, risposta testuale evidenziata, totale e valore
per persona con etichette, fonte accanto al blocco; titoli dei grafici che
anticipano la conclusione. La testata illustrata occupa gran parte del primo
schermo desktop prima che appaia il numero.

**Adattamento:** usare il contrasto di scala tra risposta e contesto, portando
entrambi all'inizio; CTA specifica per la prossima domanda.
**Non adottare:** la grande illustrazione introduttiva, newsletter nel percorso
di lettura o colori del marchio americano. Qui il dato deve arrivare prima.

Applicazione: D03–D04; home dell'anteprima.

### R2 · Our World in Data: una narrazione verificabile

[Government Spending](https://ourworldindata.org/government-spending)

**Osservato:** titolo, domanda, autore/data, indice dei capitoli e sequenza di
spiegazioni e grafici; link alle definizioni e distinzione dei perimetri.
Il contenuto si legge come un articolo con dati.

**Adattamento:** un percorso logico tra domanda principale e domande successive;
testo leggibile in una colonna e grafici con più spazio.
**Non adottare:** introduzione lunga prima del primo dato, intera densità del
tema o nuova famiglia serif. La nostra risposta resta molto più breve.

Applicazione: D02–D03, D08; pagina Debito dell'anteprima.

### R3 · U.S. Treasury Fiscal Data: collegare i concetti

[Federal Spending](https://fiscaldata.treasury.gov/americas-finance-guide/federal-spending/)

**Osservato:** guida a domande sulle finanze, collegamenti tra spesa, entrate
e debito, riferimenti al periodo e al dataset mensile.
**Limite dell'ispezione:** il fetch testuale ha restituito 403; nel browser la
struttura era visibile ma alcuni valori dinamici erano segnaposto (`$--`,
anno mancante). Non abbiamo verificato i numeri né tutti gli stati interattivi.

**Adattamento:** spiegare i collegamenti tra stock e flussi con domande successive.
Lo stato incompleto visto nel browser motiva un requisito locale: nominare ciò
che manca, senza lasciare una frase finanziaria apparentemente completa.
**Non adottare:** insegne di ufficialità governativa o stile istituzionale USA.

Applicazione: D08–D10. Riferimento secondario, non modello numerico.

### R4 · ONS: titoli che dicono cosa guardare

[Chart text](https://service-manual.ons.gov.uk/data-visualisation/guidance/chart-text)

La guida corrente richiede titoli concisi che descrivono il messaggio,
sottotitoli con misura, territorio e periodo, e fonti vicino al grafico.
Questa versione indica fino a 15 parole; il
[post storico del 2019](https://digitalblog.ons.gov.uk/2019/01/28/say-what-you-see-the-way-we-write-chart-titles-is-changing/)
indicava 10. Non trasformiamo un numero storico in una legge per il nostro sito.

**Adattamento:** H1 domanda, titolo del grafico conclusione, sottotitolo preciso.
L'affermazione deve cambiare con la selezione o restare vera per tutti gli stati.
**Non adottare:** numerazione dei grafici da rapporto statistico quando inutile.

Applicazione: D03, D05, D08.

### R5 · ONS: l'interazione deve guadagnarsi il posto

[Interactive charts and animations](https://service-manual.ons.gov.uk/data-visualisation/guidance/interactive-charts-and-animations)
e [Dashboards](https://service-manual.ons.gov.uk/data-visualisation/guidance/dashboards)

ONS raccomanda un avvio significativo anche senza interazione e di includere
solo dati utili al compito. La guida ai dashboard segnala il rischio di lasciare
al lettore l'onere dell'interpretazione e le difficoltà responsive.

**Adattamento:** vista predefinita già leggibile; strumenti completi per chi li
vuole; niente cruscotto universale come ingresso al prodotto.
**Non adottare:** una proibizione assoluta dei filtri. Catalogo e confronto
territoriale hanno un bisogno di ricerca reale.

Applicazione: D01–D02, D06.

### R6 · Datawrapper: annotazioni che sopravvivono al telefono

[Responsive text annotations](https://www.datawrapper.de/blog/better-more-responsive-annotations-in-datawrapper-data-visualizations)

**Documentato:** annotazioni che possono diventare riferimenti numerati sotto
il grafico sui display piccoli; controllo delle anteprime mobile e tablet.

**Adattamento:** cambiare collocazione alle spiegazioni senza cancellarle o
rimpicciolirle. Ultimo valore e periodo restano leggibili.
**Non adottare:** il software Datawrapper come nuova dipendenza. Il principio
si applica ai renderer ECharts già presenti.

Applicazione: D05, D11.

### R7 · Financial Times: scegliere dalla relazione nei dati

[Visual Vocabulary](https://github.com/Financial-Times/chart-doctor/blob/main/visual-vocabulary/README.md)

**Documentato:** famiglie visuali organizzate per ciò che occorre mostrare:
variazione, distribuzione, relazione, composizione e altri compiti.
**Adattamento:** una tabella di scelta ridotta ai bisogni del repository.
**Non adottare:** un catalogo di forme decorative da distribuire tra le pagine.
Il grafico si sceglie dopo la domanda.

Applicazione: D05.

### R8 · Designers Italia: continuità, non nuova identità

[Princìpi](https://designers.italia.it/design-system/fondamenti/principi-e-intenzioni/)
e [Card](https://designers.italia.it/design-system/componenti/card/)

**Documentato:** coerenza, accessibilità, linguaggio comprensibile e componenti
riutilizzabili. Le card hanno usi e varianti, non sono l'unico modo di organizzare
una pagina.
**Adattamento:** conservare token e font già adottati; usare cornici solo per
oggetti autonomi, righe e spazio per il racconto.
**Non adottare:** Bootstrap Italia, header governativo o obblighi istituzionali
che non descrivono questo progetto indipendente.

Applicazione: D07; [riferimento locale](../design-system-italia.md).

### R9 · GOV.UK e W3C: cosa rendere obbligatoriamente leggibile

[Details](https://design-system.service.gov.uk/components/details/):
informazioni utili solo ad alcuni lettori possono essere richiuse; ciò che serve
alla maggioranza non deve dipendere dall'apertura del dettaglio.
Adattamento: metodo lungo apribile, limite che cambia l'interpretazione visibile.

[W3C reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) e
[target minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html):
dimensioni ridotte e zoom non devono perdere informazione; target minimi AA
di 24 CSS px con eccezioni. Il nostro limite di 44 px resta una scelta più
severa del progetto per controlli autonomi, non una citazione inesatta di WCAG.

Applicazione: D06, D09, D11.

## Tre direzioni considerate

| Direzione | Vantaggio | Costo | Esito proposto |
|---|---|---|---|
| Pubblicazione di dati, con strumenti facoltativi | Risposta rapida, percorso leggibile, continuità col sito | Richiede scegliere una gerarchia e scrivere buoni titoli | **Raccomandata** |
| Cruscotto con filtri e KPI simmetrici | Rapido per chi conosce già le misure | Più decisioni iniziali, difficile distinguere priorità e limiti | Riservato alla ricerca nei dati |
| Percorso didattico obbligato | Può costruire concetti in sequenza | Ritarda il dato, rischia di imporre un corso a chi vuole verificare una cifra | Lezioni facoltative con accesso libero |

La raccomandazione è una sintesi di progetto. Non è una dimostrazione che un
layout produrrà più fiducia, apprendimento o visite.

## Relazione con i lavori aperti

- [PR #24](https://github.com/freddy-jay/come-siamo-messi/pull/24):
  riusare anatomia risposta/grafico, comandi locali, stato URL e prossime domande.
  La scala 40/48/56 della proposta differisce dalla risposta a 40 px fissa della
  PR: è una decisione da migrare esplicitamente, non un difetto confermato.
- [PR #25](https://github.com/freddy-jay/come-siamo-messi/pull/25):
  conservare l'accesso diretto ai dati, le domande indipendenti, i casi facoltativi
  e i limiti accanto ai risultati. Il default «lezione prima» e i cinque capitoli
  della home sono una scelta diversa da questa home compatta: risolverla prima
  di spostare markup. La ricerca sui bisogni in quella PR resta valida come
  materiale da valutare; questa ricerca riguarda la presentazione.

Questa PR non approva, rifiuta, unisce o riscrive nessuno dei due rami.
Offre un linguaggio comune per decidere e ridurre il rifacimento.
