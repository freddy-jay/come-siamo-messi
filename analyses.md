# Registro delle analisi

Questo documento conserva solo le scelte editoriali di alto livello. Le domande ancora aperte restano in `questions.md`; specifiche tecniche, formule e raccordi tra dataset andranno documentati separatamente quando un’analisi entra in sviluppo.

## Regole comuni

- **Valori prima, variazioni subito dopo.** L’importo corrente resta in euro; ogni confronto mostra insieme differenza in euro e percentuale, perché una percentuale da sola può ingigantire voci piccole.
- **Confronti equi, non classifiche facili.** Tra periodi diversi useremo quota sul totale e variazione annualizzata; valori nominali assoluti restano disponibili, ma non saranno l’unica lettura.
- **Nessuno zero inventato.** Una serie parte dal primo anno davvero confrontabile; dati mancanti e cambi di classificazione devono essere visibili.
- **Fatto e interpretazione separati.** Un’anomalia significa “cambiamento insolito”, non spreco; una voce rigida non è automaticamente buona, e una voce comprimibile non è automaticamente inutile.
- **Due letture, sempre esplicite.** Il conto dello Stato, l’andamento storico e le due analisi fisse (previdenza, interessi) si possono leggere “Come pubblicato” — il dato dell’anno, senza modifiche — o “Rivalutato a oggi”, ricalcolato con l’indice ISTAT dei prezzi al consumo. Il valore come pubblicato resta il dato di fonte; la rivalutazione è un’elaborazione dichiarata del portale, non di BDAP. Il resto delle domande a scheda (tasse, spesa/entrate, rigidità…) resta come pubblicato: confronta composizioni di un solo anno o finestre brevi, dove l’inflazione aggiungerebbe complessità senza cambiare la lettura.

## 2026 — consolidamento del set di domande

La sezione era cresciuta a 18 domande (3 carte fisse + 14 schede a tema), oltre le 6 domande originarie del brief. Il proprietario del sito ha chiesto un set minimo che risponda in modo chiaro alle domande più provocatorie, con grafici intuitivi. Sono state **tagliate o accorpate 8 voci**:

- **Spesa + Entrate** (ex domande 3 e 6): stessa struttura previsione→realizzato letta da due lati dello stesso bilancio; ora un’unica scheda con selettore Spesa/Entrate, ciascun lato con titolo e conclusione propri.
- **Pensioni future** (ex domanda 17): una scheda intera il cui unico contenuto era “non è stimabile con questi dati” non giustificava un posto nel mazzo; è diventata una riga di chiusura nella scheda “Spese rigide”.
- **Dentro l’anno, Opere pubbliche, Il mio Comune, Sanità, Lavoro pubblico, Fondi europei** (ex domande 11–16): fuori dalle 6 domande del brief originario, o sovrapposte ad altre schede già presenti (lavoro pubblico con famiglie/occupazione, sanità con la lente di rigidità). Restano dati validi, raggiungibili dai percorsi tematici in homepage, ma non fanno parte del set minimo.

Il set risultante: 4 analisi fisse in apertura di sezione (Sankey, chi ha mosso il totale, pensioni, interessi) più 6 schede interattive, una per ciascuna delle 6 domande del brief.

## Analisi già scelta

### 1. Da dove arriva e dove va il denaro?

**Scelta: pubblicata.** Il Sankey resta il punto di ingresso perché risponde alla domanda più generale con dati solidi: composizione di entrate e spese, dettaglio progressivo ed evoluzione storica. Il fabbisogno “da finanziare” resta distinto dal nuovo debito, che non è osservato direttamente in questo flusso.

### 2. Dove sono finiti i soldi in più (o in meno)?

**Scelta: pubblicata, promossa a apertura della sezione.** Una vista ordina le voci che spiegano l’aumento o la diminuzione rispetto all’anno precedente, mostrando insieme contributo in euro e variazione percentuale della singola voce. È la scheda più diretta sul “che cosa è cambiato” e resta la prima cosa che si vede, prima del mazzo di domande interattive. Il confronto parte dal 2008, primo anno in cui anche la lettura previdenziale collegata è disponibile.

### 3. Quanto pesano le pensioni?

**Scelta: pubblicata come esposizione del bilancio dello Stato, non costo totale del sistema pensionistico.** La missione “Politiche previdenziali” mostra importo, quota della spesa e cambiamento dal 2008 su una timeline cliccabile, sommando le sue diverse categorie economiche. Non colleghiamo una specifica tassa alle pensioni: nel bilancio generale le entrate non hanno un rapporto uno-a-uno con una missione.

### 4. Quanto ci costa il debito?

**Scelta: pubblicata come costo corrente, senza fingere di avere l’intero stock.** Una timeline cliccabile per oneri da interessi, saldo primario e saldo netto mostra quanto il servizio del debito modifica il risultato annuale. Non usiamo questi dati per stimare da soli debito pubblico complessivo, scadenze o costo futuro di rifinanziamento.

### 5. Lo Stato fa quello che promette, in spesa e in entrata?

**Scelta: pubblicata come percorso a tappe, con selettore Spesa/Entrate.** Lato spesa: previsione iniziale, variazioni in corso d’anno, previsione definitiva e pagamenti, per totale e categoria — spendere meno del previsto non è chiamato automaticamente “risparmio”, può indicare efficienza, rinvio o mancata attuazione. Lato entrate: previsione, accertato, riscosso, versato — la distanza tra accertato e riscosso non è presentata come “evasione”, perché può dipendere anche da tempi, residui e regole di contabilizzazione. Accorpa le ex domande “Lo Stato ha speso quanto aveva previsto?” e “Lo Stato incassa ciò che mette a bilancio?”, che condividevano la stessa struttura previsione→realizzato.

### 6. Quali movimenti meritano attenzione?

**Scelta: pubblicata come segnalatore, non come verdetto.** Bolle proporzionali evidenziano i cambiamenti grandi rispetto alla storia della stessa voce e al loro peso sul bilancio; il testo apre con il movimento più insolito dell’anno selezionato invece di descrivere per prima il meccanismo del radar. Il linguaggio non suggerisce frode o spreco; le discontinuità di classificazione restano un limite dichiarato.

### 7. Quali imposte sostengono maggiormente le entrate?

**Scelta: pubblicata, corretta e arricchita.** Un nastro interattivo mostra la composizione di IRPEF, IRES, IVA e altre entrate; toccando una voce si leggono peso, variazione annuale, categoria BDAP di appartenenza e una riga di spiegazione in linguaggio semplice. La correzione: il dettaglio per singola imposta includeva rettifiche MEF tra file (differenze tra due fonti che si sovrappongono) che venivano scartate solo quando negative, gonfiando artificialmente alcune voci (es. “Monopoli” risultava quasi doppio tra il 2013 e il 2022; dal 2023 “Giochi e lotterie” includeva una voce interamente duplicata). Ora le rettifiche nettano la voce che duplicano, per qualunque anno e qualunque etichetta compaia in futuro. Non deduciamo chi sopporta davvero il carico fiscale o come è distribuito tra famiglie: servirebbero microdati che BDAP non contiene.

### 8. Quali spese sono più rigide?

**Scelta: pubblicata come lente contabile e scenario trasparente.** Funzionamento, interventi (trasferimenti), oneri del debito pubblico e investimenti sono distinti in un nastro secondo i titoli di spesa del rendiconto; un cursore mostra “che cosa succederebbe se” sul blocco restante, senza classificare automaticamente servizi come essenziali o tagliabili. Il testo apre con la quota già impegnata prima di ogni decisione, invece di descrivere per prima il meccanismo. In chiusura, una riga dichiara esplicitamente che il costo futuro di pensioni e interessi non è stimabile con questi soli dati — l’ex scheda “Pensioni future”, che da sola non giustificava un posto nel mazzo. Questa classificazione non isola il costo del personale, incluso nel “Funzionamento”: servirebbe un dettaglio più fine di quello disponibile nel rendiconto generale.

### 9. Come si confrontano governi o periodi politici?

**Scelta: pubblicata come confronto tra periodi fiscali, non voto ai partiti.** La vista confronta valore finale e variazione annualizzata di due governi, assegnando ogni esercizio a chi è stato in carica per più giorni. Mandati a cavallo dell’anno, bilanci ereditati e shock esterni restano espliciti; la cronologia viene dalle pagine ufficiali della Presidenza del Consiglio.

### 10. Come stanno famiglie, occupazione e redditi?

**Scelta: pubblicata in parte, con una seconda fonte dichiarata.** BDAP descrive finanza e amministrazioni pubbliche, non bilanci familiari: da sola non basta. Disuguaglianza del reddito, rischio di povertà o esclusione sociale, occupazione e disoccupazione arrivano quindi da Eurostat — dati che l’Italia trasmette tramite ISTAT, non da BDAP — dal primo anno disponibile per ciascun indicatore. Reddito, occupazione, disoccupazione e rischio di povertà sono tutti aggiornati al 2025. Il rischio di povertà o esclusione sociale univa fino al 2026 due dataset Eurostat perché nel 2021 la definizione europea è cambiata (EU-SILC): la scheda ora unisce la serie storica (`ilc_peps01`, fino al 2020) con quella nuova (`ilc_peps01n`, dal 2021), segnalando il 2021 come interruzione di serie invece di lasciare l’indicatore fermo. Salari individuali e patrimonio delle famiglie restano fuori portata: servirebbero rispettivamente dati INPS e l’indagine sui bilanci delle famiglie di Banca d’Italia, fonti diverse e non ancora integrate. Assorbe anche l’ex domanda sul lavoro pubblico: organici e ricambio della PA restano un dato interessante ma non provocatorio quanto redditi e occupazione dell’intera economia, e restano comunque raggiungibili dal percorso tematico “Lavoro pubblico” in homepage.

## Pagina dedicata: pensioni

**Pensioni: spesa, finanziamento, persone.**

**Scelta: pubblicata come pagina separata, con Eurostat come unica fonte esterna dichiarata.** La domanda dell’utente — spesa pensionistica, andamento storico, popolazione in età pensionabile e coorti in avvicinamento — non è rispondibile con BDAP: richiede spesa e beneficiari dell’intero sistema (non solo la missione “Politiche previdenziali” del bilancio dello Stato) e dati demografici, entrambi assenti dal catalogo BDAP. Prima di scegliere la fonte sono state verificate empiricamente tre alternative: le API dati di ISTAT (struttura veloce, ma l’endpoint dati si è rivelato inutilizzabile, oltre 7 minuti senza risposta anche su query minime, non un problema di limite di frequenza); l’export open data di INPS (CSV/JSON delle serie recenti malformati — righe senza terminatore, JSON non valido — utilizzabili solo gli export storici, frammentati anno per anno con schema instabile); dati.gov.it (veloce come catalogo, ma zero dataset ISTAT indicizzati, quindi non può sostituire la fonte demografica). Si è scelto Eurostat (ESSPROS per spesa/entrate/beneficiari, EUROPOP per popolazione e previsioni), già il canale dichiarato per i dati famiglie: nessuna nuova istituzione aggiunta all’elenco delle fonti del portale.

La scheda “Da dove arrivano i soldi” mostra la composizione delle entrate (contributi, fiscalità generale, altro) e non le presenta come due pentole separate: la fiscalità generale include, ma non coincide con, la missione “Politiche previdenziali” del bilancio dello Stato, mostrata come riferimento nello stesso riquadro. Le entrate coprono l’intera protezione sociale, non le sole pensioni — dichiarato esplicitamente, coerente con la regola “non colleghiamo una specifica tassa alle pensioni” già adottata per la scheda fissa (vedi punto 3). La scheda sulle coorti in avvicinamento alla pensione usa le previsioni ufficiali di popolazione di Eurostat (scenario base), etichettate come previsione della fonte e non come stima del portale; l’età pensionabile effettiva non è un singolo numero, quindi si mostrano le coorti che compiono 65, 66 o 67 anni come indicazione approssimativa, non una previsione di pensioni liquidate.

## Domande ridotte a percorso tematico, non più a scheda interattiva

Restano dati validi e raggiungibili dai percorsi tematici in homepage (`#catalogo` con tema pre-filtrato), ma non fanno più parte del set minimo di schede interattive: **opere pubbliche**, **il mio Comune**, **sanità**, **dentro l’anno (pacing mensile)**, **fondi europei**. Erano fuori dalle 6 domande del brief originario e la sezione "Le prime risposte" doveva restare un set minimo, non un catalogo di tutto ciò che i dati permettono di mostrare.
