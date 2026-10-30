# Arena: redditi

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# /redditi — proposta editoriale

## Domanda e apertura

**Domanda 1 di 4 — Quanto dichiarano gli italiani?** Risposta proposta: **«Su 100 contribuenti, 47 dichiarano fino a 20.000 euro l’anno.»** Il piano attribuisce il dato alle dichiarazioni MEF 2025, anno d’imposta 2024, su 42.837.963 contribuenti: la quota è un calcolo del portale ottenuto sommando conteggi MEF, non una percentuale pubblicata direttamente. Cifre e snapshot non sono verificabili sui file originali qui forniti: ricontrollarli prima dell’adozione.

Disegnare 47 e il complemento 53 su una scala 0–100. Dire subito che si tratta di reddito complessivo dichiarato ai fini IRPEF, prima delle imposte; comprende pensionati e persone che hanno lavorato solo parte dell’anno. Il MEF esclude dal reddito complessivo i redditi del quadro LM dei regimi forfetario e di vantaggio: le fasce basse non rappresentano quindi ogni forma di reddito. Fonte, metodo e aggiornamento vanno esposti.

## Filo delle domande

**Domanda 2 di 4 — «E i 53 che dichiarano più di 20.000 euro?»** Risponde con le quote cumulative proposte dal piano: 81 su 100 fino a 35.000 euro, 92 fino a 50.000 e 98 fino a 100.000. Barre sulla stessa scala 0–100, inclusa la soglia iniziale di 20.000 come riferimento. Ogni etichetta dice «fino a»; una didascalia spiega che la barra conta chi resta sotto la soglia. Sono calcoli del portale su conteggi MEF, anno d’imposta 2024; valori da verificare. Transizione: «Queste soglie descrivono tutti i contribuenti: cambia la classe di mezzo con l’età?»

**Domanda 3 di 4 — «Cambia con l’età?»** Il piano riporta la classe MEF mediana: 15.000–20.000 euro per 25–44 anni; 20.000–26.000 per tutte le età, 45–64 e 65+. Usare barre-intervallo su asse comune in euro, con i nomi ufficiali MEF e senza trasformare la classe in media o importo puntuale. Spiegare che la fonte pubblica classi, non l’importo esatto di ciascuno. MEF, anno d’imposta 2024; dati e interpretazione non verificati qui. Transizione: «La classe di mezzo varia tra le età. E tu, con un reddito dichiarato, dove ti collochi?»

**Domanda 4 di 4 — «E tu, dove ti collochi?»** Campo per reddito complessivo annuo dichiarato e gruppo di confronto; chiarire accanto al campo che si inserisce il reddito prima dell’IRPEF, includendo la cedolare secca, non il netto, la RAL, il fatturato o il patrimonio. Per l’esempio di 30.000 euro e 25–44 anni, il piano calcola fra 76 e 88 su 100: mostrare i limiti non interpolati con barre sulla stessa scala e i valori sottostanti 76,8 e 87,8. È un intervallo calcolato dal portale dai confini delle classi MEF, non una posizione esatta; esempio e arrotondamenti da verificare sullo snapshot. Chiudere con «Dove andare adesso».

## Storia, grafici e contenuti

Il filo passa dalla quota generale alle soglie cumulative, poi al confronto per età e infine alla stima personale, mantenendo distinto il dato MEF dai calcoli del portale. La diagnosi contesta la tabella a calore per classi di ampiezza diversa, scale cromatiche normalizzate per età e leggibilità mobile; la revisione del grafico la giudica invece accettabile: scala sequenziale, valori nelle celle, colonne al 100%. Conservarla come alternativa non è obbligatorio: proposta A la rimuove dal percorso principale e mantiene le 34 classi ufficiali in una tabella accessibile nei dettagli della prima risposta. Non ricostruire un istogramma da classi diseguali.

La fonte presentata riguarda un solo anno: non si propone una serie storica né una scheda scura con estremi o cause. L’evoluzione storica resta da valutare quando siano disponibili anni comparabili; non inventare una storia da un singolo snapshot.

Applicare le correzioni in `proposte/_altre/testi-e-contenuti.md`: «fascia di reddito» per evitare confusione con la fascia d’età; «forfetari» in /redditi e /in-un-grafico; «non ha superato i 20.000 €» al posto di «è rimasto entro i 20.000 €». Verificare il copy inglese nel contesto. Riutilizzare le definizioni MEF, la spiegazione delle celle non pubblicate, la nota sui forfetari, le fonti e i download già presenti: la tabella delle 34 classi, metodo e link ai CSV/PDF/JSON restano raggiungibili nei dettagli della prima risposta, non eliminati con il grafico principale.

## Dipendenze e ordine minimo

Il piano A2 propone apertura leggibile senza JavaScript, domande numerate, risposta e grafico affiancati su schermi larghi e impilati su telefono. Dipende da componenti condivisi non ancora disponibili secondo i record; revisionare l’A2 della home prima di riusarne il codice. Non sono stati rieseguiti test né approvate modifiche di prodotto.

Ordine: verificare snapshot, denominatori e testi contro le fonti MEF; rivedere la home A2 e la disponibilità delle parti condivise; aggiornare copy e mockup con numerazione 1–4 e destinazione esplicita di tabella, metodo e download; solo dopo approvazione implementare in worktree isolato. Prima di considerare finita la UI, validare 390/820/1280 px, temi chiaro/scuro e italiano/inglese, leggibilità da tastiera e accesso a tabella, fonti, metodo e download; eseguire i controlli locali previsti sui file toccati. La resa responsive e inglese restano non verificate.
