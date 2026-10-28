# Tutte le pagine sul modello A2

[Galleria privata completa](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site) · [Scelte Arena](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/decisioni.html) · [Indice HTML locale](site/index.html)

17 pagine HTML complete, 57 domande, italiano e inglese, tema chiaro e scuro. La precedente galleria mostrava sette immagini dei progetti originali. Questa versione contiene i nuovi mockup navigabili: apertura con la risposta, filo «Domanda n di N», domande successive, grafici, tabelle, metodo e download. Le due pagine di riferimento usano definizioni ed esempi al posto di grafici ornamentali.

## Le scelte

- La sequenza delle domande viene dai tornei Arena. Ogni pagina ha due proposte, attacchi reciproci, revisione e giudizio indipendente. Tutti i ruoli usano `gpt-6-luna`, ragionamento `low`, al massimo due chiamate attive. 17 confronti iniziali e tre revisioni mirate: 20 tornei, 140 chiamate, nessun job di modello fallito. Sono aggiuntivi rispetto al primo lotto di raccomandazioni scritte.
- La home conserva le quattro domande già approvate. Crescita apre con la domanda sulla crescita cumulata scelta dal giudice: il confronto iniziale è disegnato con due barre e la linea completa degli indici resta nel seguito. La dizione «media UE» viene corretta in «UE-27», perché il dato è un aggregato. Gli output grezzi dei giudici non sono stati riscritti.
- Le 14 risposte storiche usano tutte le osservazioni disponibili, con i vuoti e le discontinuità dichiarati. Le altre forme sono confronti a barre e punti, intervalli, distribuzioni, una ripartizione del caso del viaggio di un euro e tabelle di riferimento. Redditi resta su un solo anno, senza una storia inventata.
- Redditi mostra cinque fasce disgiunte, con intervalli di conteggio per le celle soppresse. I confronti personali di Redditi e Ricchezza restituiscono solo la fascia o le soglie ufficiali, senza interpolare un percentile.
- Debito distingue lo stock della PA e i suoi detentori dai soli stanziamenti per interessi dello Stato. Le pensioni non vengono presentate come finanziate da un rapporto fra numero di occupati e pensionati. I confronti europei usano lo stesso anno, unità e perimetro.

## Dove sono le cose

- `content/`: dati e testi bilingui verificati, con percorsi degli snapshot usati.
- `arena/`: compiti, vincitori, ragioni del giudice e consumi; `summary.json` contiene il conteggio del nuovo lotto.
- `site/`: pagine complete e modificabili, stili e font auto-ospitati, dati e CSV. Si aprono servendo la cartella con un normale server statico. Non occorre un nuovo build della produzione.
- `manifest.json`: domande effettivamente applicate e tipi di grafico per pagina.
- `verification.json`: verifiche della galleria e casi dei confronti personali.

Sono mockup completi per la revisione. Le pagine di produzione non vengono sostituite da questa cartella: l’integrazione già eseguita nel worktree comprende la home A2 e la revisione dei testi, mentre l’applicazione dei nuovi mockup ai moduli delle altre pagine resta distinta.

## Verifiche

`npm run check`: verde, 486 test. Il primo tentativo locale si è fermato su script di verifica temporanei; spostati fuori dal repository, il successivo ha incontrato limiti del sandbox su HTTP locale e rinomina atomica. Il comando completo è passato con le autorizzazioni locali necessarie, senza cambiare le regole dei test.

204 combinazioni: 17 pagine × IT/EN × 390/820/1280 px × chiaro/scuro. Nessun errore JavaScript o di rete, scorrimento orizzontale, etichetta tagliata o tap target sotto 44 px. Dopo le ultime modifiche, 36 viste delle tre pagine cambiate sono state ricontrollate e sostituiscono le precedenti nel rapporto finale. 22 casi dei campi personali e cambio di tema verificati. Ispezionati 34 fogli di contatto, uno per pagina e lingua, con le sei viste di larghezza e tema.

Correzioni emerse durante i controlli: IRPEF lorda del caso da 30.000 euro pari a 7.100 euro; totale delle categorie pensionistiche coperte pari a 311,394 miliardi; confronto Italia/UE della pressione fiscale al 2024, differenza 2,2 punti; conteggi di occupati distinti dai tassi; arrotondamenti spiegati nei saldi; esempio del vocabolario distinto dalla definizione. I dati restano gli snapshot del progetto, non un nuovo aggiornamento delle fonti.

Verificati anche tutti i 114 CSV IT/EN: parsing corretto, nessuna riga vuota aggiunta dai terminatori Windows. Pubblicazione owner-only riuscita; identificativi e commit della sorgente ospitata in `publication.json`.
