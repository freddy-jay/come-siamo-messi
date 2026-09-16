# Progettare «Come siamo messi?»

**Proposta del 16 settembre 2026.** Questo documento diventa il riferimento operativo
con il merge della PR. Le modifiche al sito descritte nel
[piano](design/rollout.md) restano proposte, da implementare in PR dedicate.
La filosofia e i vincoli di verità restano in [AGENTS.md](../AGENTS.md).

**Direzione: una pubblicazione di dati che risponde, poi permette di approfondire.**
Il tratto riconoscibile è una domanda concreta, una risposta grande ma qualificata,
un confronto visivo leggibile e la prova vicina. Blu Italia, Titillium Web, marchio,
tricolore e due temi restano. Miglioriamo ordine, proporzioni e ritmo.

## Come usare questa guida

1. Identifica il compito del lettore e scegli un archetipo nella sezione D02.
2. Scrivi domanda, risposta predefinita e limite del dato prima di disegnare.
3. Scegli il grafico con D05 e i controlli con D06.
4. Riusa i ruoli visivi D07, poi verifica D11 e la checklist finale.

I **vincoli** proteggono verità, accessibilità e compatibilità; non si barattano con
la bellezza. I **default** decidono i casi ordinari. Una **deroga** a un default si
documenta nella PR con bisogno del lettore, alternativa scartata ed evidenza visiva.
Non richiede una nuova cerimonia di approvazione se il lavoro è già autorizzato.
Se manca una regola: usa il componente più semplice già presente; aggiungi qui
una decisione solo se serve a più pagine. Nessuna guida può prevedere ogni caso.

Ricerca, alternative e osservazioni sul sito sono in
[ricerca e riferimenti](design/research.md). Gli esempi navigabili sono in
[anteprima](design/examples/index.html). Il codice dell'anteprima è dimostrativo.

## D01 · Il compito del lettore precede il componente

**Default.** Progetta per chi vuole capire un fatto pubblico senza conoscere il
bilancio. Deve poter rispondere a tre domande: «quanto?», «rispetto a cosa?»,
«che cosa posso concludere?». Il lettore esperto può raggiungere dati e metodo
senza attraversare esercizi o una sequenza obbligata.

**Passa:** «Nel 2025 le spese autorizzate dello Stato sono 941,6 miliardi di euro».
**Non passa:** «Seleziona un anno per esplorare il bilancio», prima di qualsiasi fatto.
Un calcolatore apre con un dato generale vero; il modulo personalizza dopo.

**Precedenza in un conflitto:** verità → accessibilità → comprensione →
coerenza → carattere visivo → novità. Una visualizzazione sorprendente perde
contro una più semplice quando rende ambiguo il dato.

## D02 · Quattro archetipi, una grammatica

| Archetipo | Quando | Ordine iniziale | Esempi del repository |
|---|---|---|---|
| Home editoriale | Scegliere una domanda | Fatto principale con confronto; altre domande visibili; accesso al conto e al catalogo | `index.html`, `app/questions.ts` |
| Risposta e approfondimento | Capire un fenomeno | Domanda; risposta; contesto; grafico principale; approfondimenti | Debito, pensioni, lavoro, crescita |
| Confronto personale | Posizionarsi o simulare | Dato generale; ambito e limiti; modulo; risultato; distribuzione | Redditi, ricchezza, le mie tasse |
| Ricerca nei dati | Trovare una voce o confrontare territori | Descrizione del dataset e copertura; ricerca/filtri; risultati; metodo | Catalogo; strumenti di Europa e Regioni |

Non trasformare il catalogo in un articolo; non trasformare un articolo in un
cruscotto con tutti i filtri aperti. Europa e Regioni possono avere una breve
risposta iniziale e poi l'archetipo di ricerca.

Le lezioni di PR #25 sono una variante dell'approfondimento: domanda, risposta,
confronto, spiegazione facoltativa. Il selettore della domanda resta libero.
Esercizi e scenari fittizi restano facoltativi, dichiarati e separati dai dati.

## D03 · Anatomia della risposta

Ordine semantico e ordine mobile coincidono:

1. **H1 visibile:** domanda principale, di norma 6–14 parole; niente titolo
   tematico generico se il titolo del registro già contiene la domanda.
2. **Risposta:** un valore principale, unità, periodo, popolazione/perimetro.
   Un confronto secondario solo se aiuta a interpretarlo.
3. **Limite essenziale e provenienza breve:** ciò che cambierebbe il significato
   del numero resta visibile, non in un tooltip o in un disclosure.
4. **Controlli pertinenti**, se necessari alla lettura del grafico.
5. **Grafico** con titolo informativo, unità, periodo e valori leggibili.
6. **Fonte cliccabile, tabella/download, metodo**; poi la prossima domanda.

La risposta e il primo grafico rispondono alla stessa domanda. Su Debito, stock
prima e costo degli interessi dopo: sono grandezze e perimetri diversi.
Su desktop risposta e grafico possono affiancarsi; non cambiare l'ordine DOM.

**Budget visivo di progetto, non legge universale:** a 390×844, con testo standard,
domanda, risposta, anno e limite essenziale devono comparire senza interazione
nel primo schermo. Il grafico deve iniziare nello stesso schermo quando il
contenuto lo permette. Non tagliare testi per raggiungere questo obiettivo.
Con zoom o traduzioni più lunghe prevale il flusso naturale.

## D04 · Gerarchia e carattere: rendere interessante il fatto

**Default.** Una sola risposta dominante per sezione. I numeri secondari hanno
dimensione minore e un'etichetta, non tre riquadri identici.
Una sezione larga con un confronto chiaro vale più di molte scatole strette.

La home propone un fatto principale e un indice di domande visibile in verticale.
Il fatto in evidenza è una scelta editoriale dichiarata nel codice, non una
classifica di importanza ricavata da grandezze incompatibili. Ogni scheda conserva
il proprio anno: non fingere che debito 2025 e pensioni 2023 siano simultanei.
Il carosello non è il solo ingresso a contenuti essenziali; niente autoplay.

**Personalità ammessa:** domande quotidiane, cifra ben composta, un accento blu,
diagrammi con significato, variazioni di scala e spazio, una comparazione
sorprendente ma dimostrabile. Non servono nuovi font, illustrazioni decorative o
colori per ogni argomento.

**Non passa:** titolo allarmistico, numero senza base, rosso per tutta la spesa,
finta notifica «live» su snapshot, animazione del contatore, quota presentata come
graduatoria morale. «Chi ha creato più posti?» implica causalità: preferire
«Come è cambiato il lavoro durante i governi?» se si dispone solo di coincidenza
temporale. Anche i titoli del registro devono rispettare questa regola.

## D05 · Scegliere un grafico

| Domanda analitica | Default | Condizione / alternativa |
|---|---|---|
| Quanto e come cambia? | Linea con punti osservati | Barre se si confrontano pochi periodi distinti |
| Quale voce è più grande? | Barre orizzontali ordinate | Ordine naturale per fasce di reddito, età o fasi |
| Come si divide un totale? | Barre etichettate; barra al 100% per poche parti | Quote solo con denominatore valido e comune |
| Come differiscono due gruppi? | Barre accostate o punti collegati | Stessa unità, scala, perimetro e periodo |
| Come è distribuito? | Istogramma per intervalli numerici | Ampiezze diverse: densità corretta o categorie esplicite, mai bin uguali fittizi |
| Dove? | Mappa se conta la geografia | Classifica/tabella se conta confrontare valori |
| Come passano le risorse? | Flusso/Sankey opzionale | Prima riepilogo numerico accessibile; mostra eventuali larghezze minime |
| Che cosa succede in uno scenario? | Punti/colonne delle ipotesi pubblicate | Separare scenario e osservazioni; nessuna interpolazione inventata |
| Qual è il valore esatto? | Tabella | Colonne numeriche allineate a destra, unità nell'intestazione |

**Vincoli.** Barre e aree partono da zero. I saldi attraversano uno zero evidente.
Quote di un totale hanno una base dichiarata; il binario che indica 100% termina
a 100. Niente doppio asse, 3D o area di bolle per confronti precisi.
Una linea può avere asse ristretto quando occorre leggere variazioni: estremi
visibili, nessuna area riempita e motivazione nella PR. I confronti in quota già
zero-based del sito conservano quella scelta salvo decisione esplicita.

Etichetta direttamente almeno l'ultimo valore e il punto necessario alla
conclusione. Tooltip come approfondimento, mai unico luogo del dato.
Massimo quattro serie è il default di leggibilità, non una licenza per
scartarne altre: oltre, usa selezione o piccoli multipli con scala comune.
Una serie assente interrompe la linea; `null` non è zero.

Sul telefono riduci le tacche, non il significato: etichette a capo, annotazioni
numerate sotto il grafico se si sovrappongono, valori essenziali sempre visibili.
Il criterio deriva dal compito analitico del
[FT Visual Vocabulary](https://github.com/Financial-Times/chart-doctor/blob/main/visual-vocabulary/README.md)
e dalle [regole ONS sugli assi](https://service-manual.ons.gov.uk/data-visualisation/guidance/axes-and-gridlines).

## D06 · Controlli: una scelta, una conseguenza visibile

| Situazione | Controllo predefinito | Contratto |
|---|---|---|
| Due o tre letture della stessa misura | Pulsanti raggruppati con `aria-pressed` o radio native | Aggiornano risposta, grafico, unità e nota insieme |
| Quattro o più opzioni, oppure etichette lunghe | `select` etichettato | Non troncare l'opzione scelta; testo di riepilogo se serve |
| Selezione multipla | Checkbox | Mostra cosa è selezionato e come rimuoverlo |
| Pannelli distinti e alternativi | Tab reali con semantica e tastiera complete | Non usare tablist per cambiare soltanto unità |
| Metodo lungo o dettaglio facoltativo | `details/summary` | Limite essenziale fuori dal disclosure |
| Navigare | Link con destinazione comprensibile | «Leggi il confronto sul debito», non «Apri» ripetuto |
| Modificare lo stato | Pulsante | Niente link finti con `href="#"` |

Il conteggio è un default: quattro opzioni brevi possono essere radio quando
tutte stanno comodamente e il confronto è il compito principale. La PR mostra
la deroga a 390 px; non aggiunge un componente nuovo.

I filtri stanno accanto al risultato che cambiano. La rivalutazione è uno stato
per pagina e, se ripetuta in più schede, ogni copia dice che le cambia tutte.
Quote, conteggi e indici non mostrano un controllo monetario inefficace.
«Euro di oggi» nomina l'anno base realmente disponibile; non promette l'anno
corrente quando l'indice finisce prima.

Focus sul controllo dopo un cambio di misura; sul nuovo titolo dopo un cambio
di domanda. `aria-live` solo sul breve risultato, non su tutta la pagina.
Hover non modifica lo stato condivisibile. Selezioni deliberate aggiornano l'URL;
ricarica, indietro, cambio lingua e link condiviso devono avere un contratto
esplicito, coerente con il comportamento esistente.

## D07 · Specifica visiva predefinita

Queste sono scelte del progetto, non numeri dimostrati dalla ricerca.
Riusa i token esistenti e aggiungi alias semantici solo durante l'implementazione.
Niente migrazione automatica dell'intero CSS da questa proposta.

| Ruolo | 390 px | 820 px | 1280 px |
|---|---|---|---|
| Margine laterale minimo | 16 px | 24 px | 32 px |
| Larghezza massima contenuto | Fluida | Fluida | 1200 px |
| H1 | 32 px / 1,12 | 40 px / 1,12 | 48 px / 1,12 |
| Risposta principale | 40 px / 1,05 | 48 px / 1,05 | 56 px / 1,05 |
| H2 | 24 px / 1,2 | 28 px / 1,2 | 32 px / 1,2 |
| Testo | 18 px / 1,5 | 18 px / 1,5 | 18 px / 1,5 |
| Note, fonti, controlli | 14–16 px / 1,45 | Idem | Idem |
| Spazio fra sezioni | 40 px | 48 px | 64 px |
| Grafico principale, altezza iniziale | 240 px | 300 px | 360 px |
| Risposta + grafico | Una colonna | Una colonna | Circa 1/3 + 2/3 da 992 px |

Titillium Web per testo e numeri in evidenza; cifre tabulari quando cambiano.
Roboto Mono per assi e colonne numeriche fitte, pesi disponibili 400/500.
Testo lungo massimo 65–70 caratteri per riga; il grafico usa la larghezza utile.
Le altezze dei grafici sono iniziali: aumentale per le etichette, non ritagliare.
Non dividere un numero con unità in frammenti ambigui; manda l'unità su una riga
coerente se serve. Usa i formatter condivisi, con separatori IT/EN.

Ritmo 4/8/12/16/24/32/40/48/64 px. Raggio ordinario `--radius` (4 px);
pastiglie solo per selezioni/stati. Ombre per elementi sovrapposti, non per
ogni sezione. Evita contenitori annidati: una cornice ha senso se distingue
un oggetto autonomo, un controllo o un risultato.

**Colore.** `--ink` testo; `--muted` note; `--paper` pagina; `--card` superficie;
`--line` separazione; `--primary` selezione/link/serie in evidenza.
Un numero grande può restare in inchiostro: il blu non deve colorare tutto.
Rosso e verde richiedono un significato dichiarato, segno e testo.
Palette categoriali esistenti + etichette/tratteggi per distinguere serie.
Mai colori letterali nel runtime; `siteTheme()` resta il ponte con ECharts.

La modalità scura cambia i ruoli, non gerarchia o significato. Il marchio e il
tricolore restano eccezioni già deliberate. Non adottare header istituzionali o
stemmi che facciano sembrare ufficiale questo progetto indipendente.

## D08 · Informazione sempre visibile

Ogni blocco numerico porta **misura + unità + periodo + perimetro**.
Esempio: «3.095,9 miliardi € · fine 2025 · amministrazioni pubbliche».
Il rapporto al PIL è una misura distinta, non un nuovo nome dello stock.

«Fonte: Eurostat» è la provenienza breve; il link alla pubblicazione/dataset e
il codice ufficiale sono nel piede del grafico. «Elaborazione del portale»
accompagna differenze, quote calcolate, stime o rivalutazioni. Se Eurostat
pubblica direttamente una quota, attribuiscila a Eurostat.

Non confondere anno osservato, data del prelievo e data dell'ultima pubblicazione.
Le cifre degli esempi sono congelate allo snapshot della base Git, non verificate
come ultimo dato disponibile: vedere [README degli esempi](design/examples/README.md).

**Passa:** «941,6 miliardi autorizzati, previsione definitiva di competenza».
**Non passa:** «Lo Stato ha speso 941,6 miliardi» su quel dataset.
**Passa:** «Tra 20.000 e 26.000 euro» per una classe.
**Non passa:** un percentile o una mediana puntuale ottenuta interpolando la classe.

## D09 · Stati incompleti e confini

| Stato | Che cosa vede il lettore |
|---|---|
| Caricamento | Domanda e nome della fonte già presenti; breve «Caricamento…»; niente 0 segnaposto |
| Errore di una fonte | Messaggio nel blocco interessato, azione di riprova se disponibile, resto della pagina utilizzabile |
| Nessun risultato | Filtri attivi, spiegazione e azione per azzerarli |
| Dato mancante | «Non disponibile» e periodo; linea interrotta, tabella con nota |
| Dati con anni diversi | Anno accanto a ogni valore; confronto su anno comune oppure differenza esplicita |
| Snapshot non aggiornato | Periodo e prelievo visibili; nessun bollino «aggiornato» senza controllo della fonte |
| JS assente | Titolo, contesto e link alle fonti; nessuna schermata vuota né cifra statica spacciata per aggiornata |

Niente modali per leggere una definizione. Nessun dato personale salvato o
inserito nell'URL per rendere condivisibile un calcolatore.
Per `prefers-reduced-motion` elimina transizioni non essenziali; niente animazioni
che spostino la pagina o ritardino l'accesso al fatto.

## D10 · Navigazione e continuità

`NAV_LINKS` resta l'unico registro delle destinazioni dati. Un catalogo didattico
può ordinare bisogni diversi, come nella PR #25, ma rimanda alle stesse destinazioni:
non crea copie indipendenti dei dati o link divergenti.

Header: marchio, gruppi esistenti, lingua; tema e catalogo nel menu mobile come
stabilito da PR #23. Non aggiungere una barra fissa o ricerca globale senza un
bisogno verificato. In fondo al tema: fino a tre prossime domande pertinenti, non
un'altra home completa.

Home: distinguere ingresso rapido nei dati e approfondimento, senza chiedere
al lettore di conoscere termini come «dashboard», «curriculum» o «vista».
Conservare `/#conti`, `/#movimenti`, `/#andamento` o prevedere destinazioni
compatibili quando si sposta il conto in una pagina autonoma.

## D11 · Accessibilità verificabile

- Contrasto del testo normale almeno 4,5:1; testo grande e grafica significativa
  almeno 3:1 secondo le condizioni WCAG. Verifica entrambi i temi.
- Controlli autonomi con area attiva almeno 44×44 px: regola del progetto.
  WCAG 2.2 AA richiede 24×24 con eccezioni; non attribuirle il nostro limite.
  Link nelle frasi hanno sottolineatura, interlinea e spazio adeguati.
- Focus visibile e non coperto; tastiera completa; un gesto di trascinamento
  ha un'alternativa a clic/tastiera. Una legenda non rimuove una serie a sorpresa.
- Un solo H1 visibile; titoli gerarchici; label associate ai campi;
  descrizione testuale del grafico e tabella raggiungibile.
- Nessuno scorrimento orizzontale della pagina a 390 px; verifica anche reflow
  a 320 CSS px e testo ingrandito. Una tabella bidimensionale può scorrere
  nel proprio contenitore, con indicazione e intestazioni conservate.

Riferimenti: [reflow W3C](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html),
[target W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).
Una checklist superata non equivale a una certificazione di conformità.

## D12 · Finito vuol dire verificabile da un altro agente

Nella PR, descrivi problema, decisione Dxx applicata, file toccati, prove e limiti.
Non usare «più moderno» o «più pulito» come criterio di accettazione.

- [ ] Dal primo schermo si capiscono domanda, risposta, periodo e limite essenziale.
- [ ] La prima visualizzazione dimostra la risposta; non apre un altro argomento.
- [ ] Fonte e calcolo sono distinguibili vicino ai numeri.
- [ ] Zero, mancanti, unità, anni e denominatori sono corretti.
- [ ] Controlli hanno effetto prevedibile su tutti gli elementi collegati.
- [ ] Verificate larghezze 390/820/1280, IT/EN, chiaro/scuro (12 stati per pagina).
- [ ] Verificati tastiera, focus, zoom/reflow, testo lungo e stato mancante/errore.
- [ ] `npm run check` passa; se cambia runtime/CSS, aggiornato `?v=`.
- [ ] Le nuove scelte riusabili aggiornano questa guida; nessun manuale parallelo.

**Blocca il rilascio:** dato fuorviante, fonte assente, azione irraggiungibile,
etichetta/valore essenziale tagliato, tema illeggibile, regressione nei link.
**Correggi nella PR:** gerarchia confusa, controllo lontano, duplicazione o assenza
di un default senza motivazione.
**Preferenza:** gusto su spaziatura o ornamento già entro i default; non giustifica
rifare la pagina.

Prima di una migrazione estesa, prova home e un tema con cinque lettori non esperti:
chiedi cosa dice il numero, a quale anno si riferisce, cosa non permette di
concludere e dove verificare la fonte. Registra errori e tempo per compito.
È una verifica qualitativa proposta, non ricerca già svolta né una soglia
statistica. Lo scopo è ridurre incomprensioni, non massimizzare clic o tempo sul sito.
