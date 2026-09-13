# Registro delle analisi

## Leggibilità delle cifre, cache 222

Lavoro: tre righe sul telefono mantengono integri valore e unità inglese. Nei passi
di Previsto e speso cifra e unità non si spezzano; scarti e metodo seguono le due
colonne sul desktop. L'eccezione condivisa evita lo spazio vuoto anche in
`/analisi`, che conserva le sue scene e la sola versione italiana.
Driver verificati: economici alle tre larghezze; Previsto e speso in 12 combinazioni,
Analisi in sei. Il report finale e il merge dell'utente restano passi separati.

## Home: registro del conto, 13 settembre 2026

Il Sankey su richiesta conserva anche i nomi lunghi: etichette riscritte in parole semplici e a capo, nomi ufficiali nel dettaglio e nel tooltip. Altezza e dimensione minima delle voci dipendono dalle righe di testo; il valore scritto resta quello vero. Nessuna misura del testo prima dell'apertura del diagramma.

Il carosello resta il primo invito a scegliere una domanda. Il conto mostra prima
la risposta con anno e importi; entrate e sei voci principali di spesa formano un
registro, con ulteriori voci e diagramma apribili. Le cifre sono autorizzazioni e
previsioni definitive, non pagamenti/incassi effettivi. Nominale e rivalutazione
ISTAT NIC restano distinti; dati mancanti e confronti su basi diverse sono espliciti.
Il diagramma viene creato soltanto alla prima apertura, anche su desktop.

Questo documento conserva solo le scelte editoriali di alto livello. Le domande ancora aperte restano in `questions.md`; specifiche tecniche, formule e raccordi tra dataset andranno documentati separatamente quando un’analisi entra in sviluppo.

## Regole comuni

Le mie tasse risponde prima dei campi con la voce principale dello scontrino.
Il reddito iniziale di 30.000 € è un esempio dichiarato; il pulsante della media
mantiene fonte e significato originali. Cinque righe visibili e un’espansione nativa
rendono consultabili tutte le tredici righe, inclusa l’aggregazione delle altre
missioni. La mancanza del dettaglio contabile produce un messaggio esplicito.
Calcoli IRPEF, proporzioni e snapshot restano invariati. La rapidità fa parte della
leggibilità: i renderer delle altre pagine non vengono più scaricati per legare
menu e tema, che funzionano anche quando uno snapshot non arriva.

Europa mette quattro confronti frequenti subito a disposizione e conserva le altre
nove voci in un’espansione. La risposta italiana precede una classifica leggibile con
nomi completi; Francia, Germania e riferimento UE restano visibili quando disponibili.
Lo storico segue come sezione distinta. Scelte persistenti e controlli progressivi
servono la curiosità del lettore; i dettagli di calcolo e le tabelle restano accessibili.
Il confronto storico conserva Da/A, anno scelto e stato monetario nei link. La
rivalutazione usa ISTAT NIC come base italiana comune, distinta dall’inflazione dei
singoli paesi e dal loro costo della vita. Valori nominali affiancati; anni senza
indice espliciti, nessuna differenza fra basi miste. Le percentuali restano invariate.

Il riordino del 13 settembre è implementato e il documento prima/dopo è verificato:
[consegna e limiti](docs/design-before-after.md). Resta il merge dell'utente.
Il primo blocco corregge lo stato
condivisibile delle scene di Pensioni, Debito e Ricchezza e il passaggio IT/EN, mantenendo
l'anno quando cambia misura. Stato, prove e attività residue:
[`2026-09-13-design-progress.md`](docs/superpowers/plans/2026-09-13-design-progress.md).

Il secondo blocco completa il comando di rivalutazione nelle schede statali di Pensioni
e Interessi e la dichiarazione nominale/NIC nelle scene delle tre pagine PR. Gli anni senza
indice rimangono consultabili e distinti; nessuna differenza viene calcolata fra basi miste.
L'estensione alle altre pagine è implementata e verificata nella matrice finale.

Stock del debito, patrimonio e depositi usano le tab della misura condivise, preservando
tutte le letture. Il playground compatta le metriche, uniforma i titoli e adatta il grafico
desktop; metodo e fonti restano raggiungibili. Il riordino editoriale delle pagine è implementato.

Il confronto delle serie storiche ha un comando esplicito e due selettori degli anni;
trascinamento e tastiera restano disponibili. Gli anni recenti sono accompagnati dal
pannello completo, anche nelle composizioni delle tre pagine. I link conservano il confronto.

Pensioni ora risponde prima con il costo totale ESSPROS; finanziamento e beneficiari
sono sezioni successive sempre raggiungibili. Il finanziamento riguarda l'intera
protezione sociale, non soltanto le pensioni; i beneficiari per prestazione non sono
persone uniche. La missione statale 025 e le proiezioni sono dettagli espandibili.
La priorità di UX è favorire comprensione e curiosità con poche azioni chiare:
grafico prima dei comandi degli anni e aggiornamento della sola scheda interessata.

Debito apre con lo stock Eurostat, seguito da un'unica scheda con Forma, Detentori e
Durata. La barra al 100% della Forma ricostruisce il totale con categorie disgiunte;
le altre letture conservano tutte le righe e la distinzione tra durata originaria e
vita residua. Gli interessi BDAP sono una sintesi secondaria, con dati del bilancio
centrale dichiarati e accesso alla serie completa, al saldo e alla rivalutazione.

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

## 2026 — lo scontrino fiscale (“Le mie tasse”) e il catalogo in pagina dedicata

Su richiesta del proprietario, nello stile di wherethefuckdidmytaxesgo.com: `/le-mie-tasse.html` stima l’IRPEF dal reddito inserito (tre scaglioni 2025, senza detrazioni — dichiarato, e correggibile a mano) e la ripartisce nelle proporzioni delle missioni di spesa del rendiconto BDAP, in uno scontrino voce per voce. Un riquadro separato mostra i contributi previdenziali stimati (9,19% lavoratore, 23,81% datore) spiegando che finanziano il sistema pensionistico, non il bilancio dello Stato: mescolarli allo scontrino sarebbe stato scorretto. La ripartizione è un esercizio illustrativo — l’IRPEF finanzia il bilancio insieme alle altre entrate — e il testo di confine spiega anche perché la sanità appare piccola (passa dai trasferimenti alle Regioni).

Nello stesso giro, catalogo e atlante sono usciti da navbar e homepage verso `/catalogo.html` (link nel footer): la home resta focalizzata sul racconto — conto dello Stato, movimenti insoliti, andamento storico — e la navigazione a quattro voci.

## 2026 — il radar delle anomalie si sposta in home

La scheda “Quali movimenti meritano attenzione?” rispondeva a una domanda generale (“che cosa è cambiato quest’anno”) più vicina al resto della sezione “I conti” — Sankey e andamento storico — che al mazzo di domande interattive dell’Analisi, che nel frattempo si era specializzato su confronti più mirati (imposte, rigidità, governi…). È stata quindi promossa a sezione fissa della homepage, subito sotto il Sankey: stessa scena, stessi controlli, nessun dato nuovo. Il mazzo minimo “Tocca a te” su Analisi resta a 5 schede.

## Analisi già scelta

### 1. Da dove arriva e dove va il denaro?

**Scelta: pubblicata.** Il Sankey resta il punto di ingresso perché risponde alla domanda più generale con dati solidi: composizione di entrate e spese, dettaglio progressivo ed evoluzione storica. Il fabbisogno “da finanziare” resta distinto dal nuovo debito, che non è osservato direttamente in questo flusso.

### 2. Dove sono finiti i soldi in più (o in meno)?

**Scelta: pubblicata, promossa a apertura della sezione.** Una vista ordina le voci che spiegano l’aumento o la diminuzione rispetto all’anno precedente, mostrando insieme contributo in euro e variazione percentuale della singola voce. È la scheda più diretta sul “che cosa è cambiato” e resta la prima cosa che si vede, prima del mazzo di domande interattive. Il confronto parte dal 2008, primo anno in cui anche la lettura previdenziale collegata è disponibile.

### 3. Quanto pesano le pensioni?

**Scelta: pubblicata come esposizione del bilancio dello Stato, non costo totale del sistema pensionistico, nel dettaglio espandibile di `/pensioni.html`.** La missione “Politiche previdenziali” mostra importo, quota della spesa e cambiamento dal 2008 su una timeline cliccabile, sommando le sue diverse categorie economiche. Non colleghiamo una specifica tassa alle pensioni: nel bilancio generale le entrate non hanno un rapporto uno-a-uno con una missione. La pagina apre con il totale ESSPROS e mantiene le quattro letture Eurostat raggiungibili come sezioni, senza obbligare a usare il mazzo. La missione statale conserva il proprio storico e la propria fonte nel dettaglio, perché copre solo una parte del sistema.

### 4. Quanto ci costa il debito?

**Scelta: pubblicata come costo corrente nella sezione secondaria degli interessi su `/debito-pubblico.html`.** Una sintesi con miniatura precede la serie completa espandibile, con interessi, saldo primario e saldo netto. Non usiamo questi dati BDAP da soli per lo stock del debito, la sua composizione o le scadenze: la pagina apre con lo stock Eurostat. Le due fonti e i diversi perimetri restano dichiarati nelle rispettive schede.

### 5. Lo Stato fa quello che promette, in spesa e in entrata?

**Scelta: pubblicata come percorso a tappe, con selettore Spesa/Entrate.** Lato spesa: previsione iniziale, variazioni in corso d’anno, previsione definitiva e pagamenti, per totale e categoria — spendere meno del previsto non è chiamato automaticamente “risparmio”, può indicare efficienza, rinvio o mancata attuazione. Lato entrate: previsione, accertato, riscosso, versato — la distanza tra accertato e riscosso non è presentata come “evasione”, perché può dipendere anche da tempi, residui e regole di contabilizzazione. Accorpa le ex domande “Lo Stato ha speso quanto aveva previsto?” e “Lo Stato incassa ciò che mette a bilancio?”, che condividevano la stessa struttura previsione→realizzato.

### 6. Quali movimenti meritano attenzione?

**Scelta: pubblicata come segnalatore, non come verdetto — ora in homepage, sotto il Sankey, non più nel mazzo di Analisi.** Bolle proporzionali evidenziano i cambiamenti grandi rispetto alla storia della stessa voce e al loro peso sul bilancio; il testo apre con il movimento più insolito dell’anno selezionato invece di descrivere per prima il meccanismo del radar. Il linguaggio non suggerisce frode o spreco; le discontinuità di classificazione restano un limite dichiarato.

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

## Pagina dedicata: debito pubblico

**Debito pubblico: quanto, come, di chi.**

**Scelta: pubblicata come pagina separata, ancora con Eurostat come unica fonte esterna dichiarata.** BDAP copre solo il costo annuale del debito (interessi, saldo primario, saldo netto), già pubblicato nella scheda fissa spostata qui da Analisi (vedi punto 4): non contiene lo stock, la composizione per strumento o detentore, né le scadenze. Le stesse serie Eurostat (EDP, la procedura per i disavanzi eccessivi, e le statistiche finanziarie delle amministrazioni pubbliche) già verificate affidabili per le pensioni forniscono tutto il resto, dal 1995 per lo stock e dal 2020 per le scomposizioni: nessuna nuova istituzione, nessuna nuova verifica di affidabilità necessaria.

La scheda “Chi possiede il debito pubblico italiano?” è quella pensata per essere la più sorprendente: la maggioranza del debito è in mano a soggetti italiani (banche, Banca d’Italia come parte dell’Eurosistema, assicurazioni, famiglie), non a investitori esteri come talvolta si presume. Banca d’Italia è tenuta distinta dalle altre banche perché i suoi acquisti rispondono alla politica monetaria comune della BCE, non a una scelta di investimento — una distinzione che evita di far leggere gli acquisti dell’Eurosistema come un giudizio di mercato sul debito italiano.

**La scheda sulle durate parla di scadenza originaria, non residua.** La dimensione `maturity` di `gov_10dd_ggd` ripartisce il debito per la durata con cui è stato *emesso*: in ESA 2010 `Y_LE1` + `Y_GT1` = totale è proprio la definizione europea di breve e lungo termine, e le classi `Y1-5`…`Y_GT30` suddividono a loro volta il lungo termine. Una prima versione della scheda la presentava come scadenza residua: sbagliato, e verificabile: pesando i bucket per i loro punti medi si otterrebbe una vita media intorno ai 16 anni, mentre la vita media residua del debito italiano è meno della metà. La scheda ora dichiara la differenza e dice esplicitamente che non risponde alla domanda “quanto debito va rifinanziato nei prossimi dodici mesi”: quella misura, la vita media residua, questa serie non la contiene. Resta il chiarimento che una quota alta a breve termine segnala frequenza di rifinanziamento, non necessariamente un costo maggiore, perché il tasso pagato dipende dalle condizioni di mercato al momento dell’emissione.

**L’indice ISTAT parte dal 2003, lo stock del debito dal 1995.** Con “Rivalutato a oggi” la serie del debito viene tagliata al primo anno coperto dall’indice e il taglio è dichiarato in scheda. L’alternativa — lasciare gli anni scoperti al loro valore nominale accanto a quelli rivalutati — produceva un salto del 50% tra 2002 e 2003 che nei dati non esiste.

## Pagina dedicata: ricchezza delle famiglie

Le barre della distribuzione e la legenda usano il patrimonio nazionale come base,
così coincidono con la quota pubblicata nella risposta anche quando le quote
arrotondate delle fasce non sommano a 100%. Per esempio, nel 2025 il 10% più ricco
resta al 60,6% anche sulla barra, senza rinormalizzazione a 60,7%.

**Quanto possiedono le famiglie italiane?**

**Scelta: pubblicata come pagina separata, con una nuova fonte esterna dichiarata — la Banca d'Italia.** La domanda dell'utente — quanto sono ricche (o povere) le famiglie italiane, come è distribuita la ricchezza, quanto c'è sui conti correnti, e "con il mio patrimonio quanti sono più ricchi di me?" — non è rispondibile né con BDAP né con le fonti già dichiarate: servono i Conti distributivi sulla ricchezza delle famiglie italiane (Distributional Wealth Accounts), statistiche sperimentali trimestrali che la Banca d'Italia pubblica dal 2024 integrando i conti patrimoniali nazionali con l'indagine campionaria europea HFCS, secondo la metodologia concordata nel Sistema europeo di banche centrali. Su richiesta esplicita del proprietario i dati vengono dalla Banca d'Italia (il file Excel ufficiale su bancaditalia.it, dal 2010q4), non dalla copia ECB: `scripts/sync-wealth.ts` legge l'xlsx senza dipendenze esterne.

La pagina apre con patrimonio mediano e andamento, seguiti dalle tab Mediana / Media / Totale. La scheda successiva "Dove ti collochi?" risponde alla domanda personale: si scrive il patrimonio netto della famiglia e si legge quante famiglie ne hanno di più e quante di meno. Le soglie dei decili (p20–p90) sono pubblicate dalla fonte; fra una soglia e l'altra la posizione è interpolata linearmente dal portale e per questo il testo dice sempre "circa". Sopra la soglia del 90° percentile e sotto quella del 20° i dati non distinguono di più, e la scheda lo dichiara invece di inventare precisione. La domanda "e senza la casa?" non ha una classifica ufficiale (le soglie esistono solo sul patrimonio totale): la risposta onesta è mostrare, per la fascia in cui la famiglia si colloca, quanto della media di gruppo è fatto di immobili e cosa resta toglierli — per la metà meno ricca il patrimonio medio senza la casa scende sotto zero, ed è detto così.

Le sette scene hanno sezioni proprie, quattro visibili e tre raccolte in “Altre 3 domande”. In evidenza: patrimonio, composizione, distribuzione e simulazione; nell’espansione: distanza, costi della casa e depositi. Le letture conservate sono: quanta ricchezza (mediana, media, totale — con la distanza media/mediana dichiarata come misura di concentrazione), com'è fatta (quota delle case calcolata per l’anno scelto; "Imprese e partecipazioni" somma due voci della fonte, dichiarandolo — con il selettore "Chi guardiamo" per vedere la composizione media di ogni fascia e la vista "Confronta le fasce", una barra al 100% per fascia), chi ha quanto (quote per fascia, Gini, top 5%), le distanze (il divario in euro fra la famiglia media del 10% più ricco e quella della metà meno ricca, accanto al Gini: misura assoluta e misura relativa della stessa disuguaglianza), e se le case valessero di più (simulazione dichiarata del portale: rincaro solo delle abitazioni, raccontato per famiglia media di ogni fascia in euro e in rapporto al patrimonio che ha già; in euro guadagna di più la cima, in proporzione la base, quindi la quota del 10% più ricco scende mentre il divario in euro cresce), il primo gradino (Eurostat EU-SILC, `ilc_lvho07c`: quota di persone con costi della casa oltre il 40% del reddito, per titolo di godimento — l'unica scena della pagina non su dati Banca d'Italia, dichiarata come tale), e conti e depositi — la richiesta esplicita sui conti correnti: totale, media per famiglia e il divario fra i depositi medi del 10% più ricco e quelli della metà meno ricca. Le passività, che il file pubblica col segno negativo, sono normalizzate in positivo nello snapshot; l'identità attività − passività = ricchezza netta e la coincidenza fra soglia del 50° percentile e mediana sono verificate dai test.

**Le tre scene "neozelandesi" (distanze, rincaro simulato, primo gradino) riprendono l'Analytical Note 21/01 del Tesoro della Nuova Zelanda ("The Wealth Ladder: House Prices and Wealth Inequality").** Le idee riusate: (1) la composizione del patrimonio cambia lungo la classifica — in Italia le case sono ~3/4 delle attività dalla metà meno ricca al nono decile, meno di 1/3 per il 10% più ricco; (2) un rincaro uniforme delle case comprime le disuguaglianze relative (le quote) ma allarga quelle assolute (gli euro), e sui dati DWA italiani succede esattamente come nella simulazione NZ; (3) chi non è "sul primo gradino" (affitto a prezzo di mercato) finisce in sovraccarico di costi abitativi ~10 volte più spesso dei proprietari senza mutuo. Il Gini non viene mai ricalcolato dal portale: dalle sei fasce non si può, e la scena della simulazione lo dice mostrando solo quote e distanze.

## Domande ridotte a percorso tematico, non più a scheda interattiva

Restano dati validi, ma non fanno più parte del set minimo di schede interattive: **opere pubbliche**, **il mio Comune**, **sanità**, **dentro l’anno (pacing mensile)**, **fondi europei**. Erano fuori dalle 6 domande del brief originario e la sezione "Le prime risposte" doveva restare un set minimo, non un catalogo di tutto ciò che i dati permettono di mostrare.

## 2026 — Analisi e “Argomenti” tolti dalla navigazione

`analisi.html` e la sezione `#temi` della homepage non sono ancora pronte per il pubblico: i link sono stati rimossi da tutte le pagine e la griglia dei percorsi tematici è stata eliminata dalla homepage. Le pagine restano nel repository e continuano a funzionare digitando l’URL, ma nessuna pagina pubblicata le raggiunge — un test lo verifica. Di conseguenza le analisi elencate qui sopra (opere, territori, sanità, lavoro pubblico) al momento non sono raggiungibili dall’interfaccia: torneranno quando la sezione verrà pubblicata.
# Confronti europei

La pagina `/europa` confronta debito e spesa per funzione COFOG in tutti i 27 Stati UE, con aggregati UE-27 e area euro a composizione fissa. Espone % PIL, quota ufficiale sulla spesa totale e euro nominali per abitante; classifica descrittiva, anni comuni, fonti e flag espliciti. Il confronto sul debito è integrato anche in `/debito-pubblico`. Fonti esclusivamente Eurostat: `gov_10dd_edpt1`, `gov_10a_exp`, `demo_gind`, `demo_pjan`. La metodologia è documentata in README.

# Redditi dichiarati per età

Riordino del 13 settembre 2026: risposta numerica prima, distribuzione nazionale iniziale
e una fascia d’età per volta sotto 768 px. Il selettore della distribuzione è separato
dal confronto personale; le classi MEF e i dettagli rimangono disponibili. Catalogo:
ricerca primaria, temi e filtri espandibili, atlante successivo apribile anche da anchor.

La pagina `/redditi` mostra la distribuzione dei redditi complessivi dichiarati (34 classi MEF per 5 fasce d’età, anno d’imposta 2024) e colloca un reddito inserito dal lettore come intervallo, senza interpolare dentro la classe. Fonte: MEF, Dipartimento delle Finanze, distinta da BDAP; celle non pubblicate conservate come `null`. Metodo e limiti nel README.

## Pagina dedicata: regioni e residuo fiscale

**Le regioni: chi versa e chi riceve.**

**Scelta: pubblicata come pagina separata (`/regioni`, anche `/en/regioni`), con una nuova fonte esterna dichiarata: i Conti Pubblici Territoriali (CPT) della Presidenza del Consiglio dei Ministri.** La domanda dell'utente, il residuo fiscale regione per regione come nei grafici virali, non è rispondibile con BDAP: il catalogo MEF ha solo il lato spesa (la Spesa Statale Regionalizzata, 2008–2023) e nessuna entrata per regione (SIOPE riporta gli incassi degli enti locali, non le tasse versate dai residenti). I CPT pubblicano entrate e spese consolidate del settore PA (Stato, Regioni, enti locali, previdenza) per 21 territori dal 2000, in open data con licenza CC BY 3.0: il portale scarica le due tavole dei totali per tipologia di amministrazione (`EN_PA_TS_CETOT`, `SP_PA_TS_CETOT`), verifica che il totale sia la somma dei tre livelli e conserva i valori come pubblicati.

Il residuo (entrate meno spese) lo calcola il portale ed è etichettato così in ogni scheda; non compare mai come percentuale perché cambia segno da regione a regione. La pagina non spiega perché una regione risulta in negativo: rimanda alla guida metodologica del Sistema CPT per le regole con cui la spesa delle amministrazioni centrali viene attribuita ai territori. Tre domande: la classifica del residuo in un anno (barre a destra e a sinistra dello zero, tocco su una regione per aprirne la storia), la serie storica di una regione dal 2000 (linea del residuo, oppure entrate e spese), e la spesa dello Stato per regione da BDAP (per abitante, totale, quota sul PIL regionale), dichiarata come perimetro diverso e non confrontabile con i CPT. Ogni grafico ha la tabella dei valori; la pagina è disegnata a 390px prima che a 1280px.

Riordino Regioni del 13 settembre: risposta e classifica prima, storico persistente
subito dopo; spesa del solo Stato raccolta in un dettaglio espandibile. Selezionare
una regione aggiorna entrambe le schede CPT; toccare la sua riga porta allo storico
anche con la tastiera. Le somme dei territori nascosti sono dichiarate come somme,
non presentate come una regione. Tutte le 21 voci e le tabelle restano accessibili.
La rivalutazione NIC aggiorna le schede in euro insieme, conservando nominale e anno
base; le quote sul PIL restano uguali. Il confronto dello storico segue la misura
scelta: residuo oppure entrate e spese. Nessuna differenza fra valori su basi diverse.
Si seleziona con anno, tocco o tastiera e si confronta anche trascinando. Le tabelle
mantengono i nominali e il cambio tema mantiene lo stato delle schede.

# Come va l’Italia? Lavoro, crescita e pressione fiscale, governo per governo

Tre pagine: `/lavoro` (occupati, disoccupati e inattivi trimestrali dal 2009), nel gruppo di menu «Lo Stato»; `/crescita` (PIL a prezzi costanti, indice 2015 = 100, dal 2000, Italia contro UE-27, area euro e i 27 Stati UE) e `/pressione-fiscale` (imposte e contributi in % del PIL dal 1995, stessi confronti), nel gruppo «E rispetto agli altri?». Ogni grafico ha i governi in carica come fasce sullo sfondo: la cronologia è quella di `analyses.json` (esportata da `scripts/sync-analyses.ts`), ogni periodo è attribuito al governo in carica per più giorni e il punto zero di un governo è l’ultimo periodo concluso prima dell’insediamento. Le variazioni «durante il governo» e la frase d’apertura sono calcoli dichiarati del portale. Fonte esclusivamente Eurostat (`lfsi_emp_q`, `une_rt_q`, `lfsq_igan`, `namq_10_gdp`, `gov_10a_taxag`), snapshot `public/data/come-va.json` scritto da `scripts/sync-come-va.ts`, modulo `src/site/come-va.ts` (emesso in `public/come-va.js`, che è output di build e non si modifica a mano).

## Riordino delle pagine economiche, 13 settembre 2026

Domande coerenti fra H1, registro di navigazione e Home. Periodo e valori sono
visibili sopra il grafico, anche senza tooltip; il trimestre si seleziona da tastiera
o cursore, l’anno fiscale tramite i controlli condivisi. Il periodo indicato resta
indipendente dal governo usato per la sintesi. Paesi nascosti esclusi dalla riga,
valori assenti dichiarati, base delle variazioni occupazionali esplicita.

Lavoro, Crescita e Pressione fiscale mantengono governo e confronto al cambio tema,
lingua e ricaricamento. Lavoro non attribuisce causalmente variazioni occupazionali
al governo. PIL e pressione fiscale confrontano Italia/UE sullo stesso periodo
osservato: il dato italiano successivo rimane nella serie, con una spiegazione.
Previsto e speso anticipa i dati alla spiegazione; i quattro passi restano leggibili
in colonna sul telefono. Corretta la sovrapposizione dei menu desktop con il palco,
verificata con una prova di clic reale anche se i bounding box risultavano presenti.
