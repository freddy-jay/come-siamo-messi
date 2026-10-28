# Arena: pensioni

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# Pensioni: raccomandazione editoriale

## Domanda e apertura

**Domanda della pagina:** «Quanto pesa la spesa per le pensioni in Italia?» È concreta e non promette di spiegare chi paga, cosa che le entrate ESSPROS della protezione sociale non consentono di stabilire per le sole pensioni.

**Apertura proposta, subordinata alla verifica di allineamento:** «Nel 2024 Eurostat registra 350,4 miliardi di euro di spesa pensionistica ESSPROS. Nello stesso anno la serie Eurostat pubblicata in `europe.json` riporta il 15,91% del PIL per l’Italia, la quota più alta nell’UE-27. Le due cifre provengono da snapshot distinti: prima di presentarle come misure della stessa spesa occorre documentare la corrispondenza di serie e base di calcolo. Se non si verifica, aprire solo con la cifra ESSPROS, senza equivalenza né classifica.» Fonte/periodo e valori: `pensioni-diagnosi.md`, «Dati veri degli snapshot»; sono dati riportati dalla diagnosi, non una verifica dello snapshot corrente. Glossare PIL come valore dei beni e servizi prodotti in un anno. Seguire A2: risposta disegnata, controllo di rivalutazione dopo il fatto, 3–4 domande numerate fuori dalle schede, testo a sinistra e grafico a destra su desktop, colonna singola su telefono.

## Filo di domande

1. **Quanto pesa rispetto agli altri paesi UE?** Se l’allineamento è verificato, confronto 2024: Italia 15,91%, Austria 15,56%, Francia 15,06%, Finlandia 14,46%, Grecia 14,09%, UE-27 12,62% (provvisorio), valori pubblicati da Eurostat secondo `pensioni-diagnosi.md`, «Dati veri degli snapshot». Barre orizzontali ordinate, asse da zero: il quesito è il confronto fra paesi. Dire «di poco davanti» ai paesi più vicini; nei dettagli tutti i 27, la serie italiana dal 2000 e rimando a `/europa`. Se l’allineamento non è documentato, rinviare questa scheda o mostrare il dato come serie separata, senza usarlo per contestualizzare i 350,4 mld. **Transizione:** stabilito il confronto, quali prestazioni compongono il totale ESSPROS?

2. **Quali prestazioni formano il totale?** Nel 2024: vecchiaia 246,1 mld €, superstiti 51,8, invalidità 13,5; valori Eurostat ESSPROS in `pensioni-diagnosi.md`, «Dati veri degli snapshot». Barre orizzontali per importo e scala propria; spiegare le categorie. Non mostrare i 39,0 mld residui come «anticipate e altre»: la voce non è confermata da Eurostat nel materiale fornito. Prima ottenere la categoria ufficiale; altrimenti dichiarare la copertura parziale, senza presentare residuo come dato pubblicato. **Transizione:** la composizione è un’istantanea; come si è evoluto il totale?

3. **Come è cambiata la spesa nel tempo?** Linea storica ESSPROS in euro nominali: 90,2 mld nel 1990, 171,3 nel 2000, 248,6 nel 2010, 331,9 nel 2023 e 350,4 nel 2024 (`pensioni-diagnosi.md`, «Dati veri degli snapshot»). La domanda temporale giustifica la linea, non altre barre. Mantenere tabella, anni e controllo «Rivalutato a oggi» nei dettagli; chiarire che l’aumento nominale non separa prezzi e quantità e che l’indice ISTAT del portale parte dal 2003. Nessuna causa attribuita. **Transizione:** la spesa riguarda prestazioni; quali sono le dimensioni dei gruppi di persone citati nel dibattito?

4. **Quanti pensionati e quanti occupati?** Nel 2024: 15.813.171 pensionati contati una volta e 23.150.000 occupati di 15–64 anni, dati Eurostat riportati in `pensioni-diagnosi.md`, «Dati veri degli snapshot». Due barre affiancate in milioni, con nota che popolazioni e rilevazioni differiscono e non sono un rapporto di finanziamento. Nei dettagli si può mantenere 1,46 occupati per pensionato come calcolo del portale dal 2009, con limiti e interruzione 2018 già documentati in `pensions-workers.ts`. Aggiungere l’onda dei 67enni: 735 mila nel 2024 e 942 mila nel 2032, previsione demografica Eurostat, non pensioni attese. **Transizione conclusiva:** la previsione conta chi compie 67 anni, non chi andrà in pensione.

## Testi, riuso e limiti

Applicare le correzioni esatte in `proposte/_altre/testi-e-contenuti.md`, sezione `/pensioni`: «Da dove arrivano i soldi?» → «Da dove arrivano i soldi della protezione sociale?»; «Quanto costano le pensioni nel bilancio dello Stato?» → «Quanto stanzia il bilancio dello Stato per le pensioni?»; completare il metodo: «dal 12,3% del 2008 al 13,0% del 2025». Per la nuova apertura sostituire l’h1 attuale «Quanto costano le pensioni e chi le paga?» con «Quanto pesa la spesa per le pensioni in Italia?» e la frase iniziale con il testo condizionato sopra; se le serie non si allineano, usare: «Nel 2024 Eurostat registra 350,4 miliardi di euro di spesa pensionistica ESSPROS in Italia.» Non dire che le sole pensioni sono finanziate per metà da contributi e metà da tasse: togliere quella scheda dal filo o conservarla col titolo corretto e contesto esplicito di tutta la protezione sociale. La missione BDAP 025 resta nei dettagli o rimanda a `/#conti`, sempre come stanziamento autorizzato, distinto dalla spesa rilevata ESSPROS.

Riutilizzare linea storica, tabelle, rivalutazione, composizione verificata, conteggi e serie dei 67enni già descritti in `pensions.ts` e `pensions-workers.ts`; il chart review approva linee storiche e barre per confronti. Il template A2, `proposte/template-a2.md`, ammette una card scura solo su massimo o salto calcolato automaticamente; non selezionare a mano un anno.

**Incertezze:** allineamento fra `pensions.json` e `europe.json`, aggiornamento degli snapshot, categoria dei 39,0 mld e relativa classificazione UE sono da verificare. Duplicazioni con `/europa`, `/in-un-grafico` e `/le-mie-tasse` suggeriscono rimandi, non cancellazioni automatiche. È una proposta editoriale, non implementata.

**Ordine minimo di merge:** attendere #64 su `origin/main`; integrare e verificare i componenti condivisi A2; poi integrare la pagina pensioni nel proprio worktree/PR, dopo conferma delle fonti e dei testi. Ogni dipendenza è proposta, non approvazione di merge. Validazione: verificare serie, periodo, unità, qualifiche fonte/calcolo/previsione e categoria; mantenere tabelle, metodo, fonti e download; controllare IT/EN a 390, 820 e 1280 px in chiaro e scuro prima di dichiarare finita qualsiasi UI. Non risultano test rieseguiti.
