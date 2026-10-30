# Arena: home

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

## Raccomandazione editoriale — home

### Domanda e apertura

**Domanda concreta:** «Le entrate bastano per le spese?» Rispondere subito con spese autorizzate, entrate previste e differenza «da finanziare», mostrate con due barre sulla stessa scala e tratto mancante evidenziato. Il piano riporta per il 2025 rispettivamente 941,6, 754,6 e 186,9 mld €; sono esempi del piano, non valori qui verificati. Prima della pubblicazione, anno, frase, cifre e barre devono essere generati insieme dallo snapshot corrente. Se mancano dati, l’apertura deve segnalarli come non disponibili, non mostrare zero o lasciare cifre discordanti. Fonte e periodo vanno esposti: rendiconto dello Stato, previsioni definitive, non pagamenti. Spiegare che il saldo non è il deficit Eurostat della pubblica amministrazione, calcolato con perimetro e regole diversi.

### Filo delle domande

1. **E dove vanno i 941,6 miliardi?** Risponde la missione con importo maggiore; il piano indica 154,1 mld € per trasferimenti a Regioni e Comuni, inclusa la sanità. Barre orizzontali ordinate: confronto di categorie, non serie storica. Fonte e periodo: rendiconto dello Stato, anno dell’apertura; cifre da verificare. Mostrare nomi comprensibili e rendere accessibile aprendo ogni riga il nome ufficiale. Sommare le altre missioni solo dopo verifica. Transizione: **«E da dove arrivano i 754,6?»**

2. **E da dove arrivano i 754,6?** Risponde l’imposta maggiore; il piano indica IRPEF, 244,8 mld €. Barre orizzontali per le cinque imposte indicate dal piano; distinguere in testo altre imposte e altre entrate, senza far passare le imposte per l’intero delle entrate. Fonte e periodo come sopra; valori e resti da controllare nello snapshot. Transizione: **«È sempre stato così?»**

3. **È sempre stato così?** Una linea annuale del saldo «da finanziare» risponde mostrando l’evoluzione e l’ultimo dato evidenziato: la storia bilancia i confronti puntuali delle prime due domande. Il piano riferisce 18–78 mld € fino al 2019, 337,7 nel 2020 e mai meno di 178 in seguito; verificare serie, periodo e unità alla fonte. Se ci sono lacune, non interpolare né descrivere continuità. Nessuna causa è documentata. La linea è proposta solo se lo snapshot conferma più anni: non si inventa una storia da un anno.

### Grafici e testo

La revisione grafici indica come già corretto l’asse delle sparkline del carosello (revisione grafici, `src/site/app/charts.ts:1030`, fix 1); verificare il branch effettivo prima di riusare la correzione. Per i redditi, l’etichetta della distribuzione esistente è **«Contribuenti per classe di reddito»** e la frase accessibile deve dire **«Dalla classe “minore di -1.000” (…) alla classe “oltre 300.000” (…)»** (`proposte/_altre/testi-e-contenuti.md`, Home). Correggere «al oltre» e non chiamarla andamento nel tempo. Le 34 classi hanno ampiezze diverse e non vanno disegnate come intervalli equivalenti: usare le otto fasce di `/redditi` solo se si descrivono quelle fasce; altrimenti mantenere una rappresentazione che rispetta le ampiezze. Verificare le etichette esatte prima del rilascio.

Il Sankey va rimosso dalla home nel percorso A2 proposto: la diagnosi (`proposte/home/home-diagnosi.md`, «Da dove arrivano i soldi…») rileva che i dati non assegnano entrate a spese specifiche e che il nodo comune crea un flusso apparente. Il giudizio «OK» nella revisione grafici descrive il disegno, ma non documenta flussi nei record; nessun campo fornito li prova. La storia delle spese parte da 400 con tick etichettato: asse da zero è un suggerimento della revisione grafici, da valutare sulla leggibilità e misura, non un errore confermato.

Applicare anche la correzione del lavoro: «di persone al lavoro nel T2 2026» → «di persone fra 15 e 64 anni al lavoro nel 2° trimestre 2026» (`proposte/_altre/testi-e-contenuti.md`, Home).

### Riutilizzo, limiti e sequenza

Usare come proposta da revisionare il modello A2 approvato (`proposte/template-a2.md`): risposta disegnata, filo di domande, confronto a barre, storia e dettagli accessibili. Esaminare l’implementazione `claude/home-a2` prima di riusarla: i frammenti forniti non verificano markup finale, traduzioni o dati. Riutilizzare nomi e dettagli di missioni e imposte solo dopo controllo delle fonti e definizioni. Gli interessi 104,8, 105,7 e 99,2 mld € appartengono ad aggregati diversi: non uniformarli senza prova di perimetro e metodo. La missione 029 da 132,2 mld € non ha programmi nello snapshot; gli esempi sono indicativi, non ufficialmente verificati (`home-a2-piano.md`, «Dati verificati»). Importi, fonte puntuale della serie storica e corrispondenza dei nomi restano da verificare.

Ordine minimo: verificare snapshot, periodi, fonti e perimetri; integrare e revisionare componenti A2 condivisi; applicarli alla home con rimozione del Sankey e correzioni di testo; aggiornare documentazione e controlli. Branch A2, allineamento testi e lavori in corso sono dipendenze da revisionare, non integrazioni approvate. Nessun prodotto è modificato in questa review.

Prima di dichiarare finito: controllare valori e dettagli alla fonte, nomi ufficiali, tabelle, metodo, download, lingua inglese e italiana, accessibilità, assenza di JavaScript e movimento ridotto; verificare a 390/820/1280 px in temi chiaro e scuro. Il piano prescrive `npm run check`, e2e locali e verifica visiva; non sono stati rieseguiti e il loro esito è non verificato.
