# Arena: regioni

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

## Raccomandazione editoriale per `/regioni`

### Domanda e risposta d’apertura

**Domanda:** «Quali regioni versano più di quanto ricevono?» È la domanda attuale e resta coerente con `NAV_LINKS`. L’apertura dovrebbe rispondere con la differenza per abitante: chi ha il saldo positivo o negativo maggiore e di quanto, con anno, unità e calcolo del portale espliciti. Gli esempi «Lombardia +5.300 €» e «Sardegna −4.600 €» vengono dallo schizzo e non sono verificati: non pubblicarli come snapshot. Prima servono popolazione regionale verificata, copertura di tutte le 21 voci (incluse Trento e Bolzano) e ricalcolo su un anno comune effettivamente disponibile. Se ciò non è verificabile, lasciare l’apertura pro capite come proposta, senza sostituirla con totali che la diagnosi mostra dominati dalla popolazione. (Fonte: `regioni-diagnosi.md`, «Il messaggio unico» e «Cifre dello schizzo».)

Sotto la risposta, dire che CPT pubblica entrate e spese e che residuo e valore per abitante sono calcoli del portale. Indicare la fonte e l’anno effettivamente verificato. Non usare «ultimo anno» finché la copertura non è controllata. Il requisito è rispondere prima dai dati reali dello snapshot; i record qui forniti non contengono quello snapshot verificato.

### Filo di domande

Seguire il template A2 approvato: risposta illustrata in apertura, domande numerate fuori dalle schede, colonna di risposta e grafico affiancati su desktop e impilati su telefono. Barre animate solo rispettando `prefers-reduced-motion`. Tabelle, metodo, fonte e accessi ai download che già esistono restano disponibili; l’esistenza di un download specifico per questa pagina è **non verificata**. (Fonte: `proposte/template-a2.md`, «Il skeleton».)

1. **Quanto versa o riceve ogni territorio, per abitante?** Classifica delle 21 voci su scala divergente centrata sullo zero, con segno e parole oltre al colore. Barre neutre e sola risposta evidenziata. Periodo: anno CPT comune verificato con la popolazione; CPT per entrate e spese, Eurostat NUTS 2 per popolazione, codice della tavola e copertura di Trento/Bolzano da verificare. Residuo e divisione pro capite sono calcoli del portale. Transizione: **«E nella regione che ti interessa?»**

2. **Nella regione scelta, quanto entra e quanto si spende per abitante?** Due barre sulla stessa scala, con una risposta che chiarisca quale dei due importi è maggiore e la differenza calcolata. CPT pubblica le componenti; la sottrazione è del portale. Periodo e denominatore devono essere indicati e verificati. Transizione: **«Come è cambiato il residuo dal 2000?»**

3. **Come è cambiato il residuo dal 2000?** Riutilizzare la linea storica CPT per la regione selezionata; risponde con la sequenza annuale in euro correnti, calcolata dal portale, se la copertura resta quella della serie esistente 2000–2023. Aprire la storia con il valore iniziale e finale disponibili e segnalare esplicitamente che la serie totale in euro correnti non è la misura per abitante della classifica. Non mostrare una serie pro capite finché popolazione e copertura per ogni anno non sono documentate. Nessuna causa dei cambiamenti va inferita. Fonte e nota inflazione: `src/site/regioni.ts`, `renderHistory` e testo CPT esistente; diagnosi, «Scheda 2».

Il percorso usa il confronto per rispondere a «chi e quanto», mostra la distribuzione dei territori e conserva una storia autentica, senza inventare una tendenza da un singolo anno. La scheda BDAP sulla spesa dello Stato va rimossa dal percorso di `/regioni` o ricollocata con contesto proprio: misura il solo bilancio statale regionalizzato, non la PA consolidata CPT, e oggi avverte che non va confrontata col residuo. La diagnosi segnala inoltre che nasconde dieci regioni. (Fonte: `regioni-diagnosi.md`, «Scheda 3»; codice `regioni.ts`, `renderStateSpending`.)

### Testi e riuso

Applicare dalla revisione testi: se la classifica resta in valori totali, titolo scheda **«Chi versa più di quanto riceve, territorio per territorio?»**; storia **«Com’è cambiato il residuo dal 2000?»**. Se si adotta la proposta pro capite, usare il titolo implementabile **«Quanto versa o riceve ogni territorio, per abitante?»**, traducendolo in inglese e mantenendo unità e periodo nel testo di supporto. (Fonte: `proposte/_altre/testi-e-contenuti.md`, `/regioni`; la variante pro capite è proposta.)

Riutilizzare dati e tabella CPT, serie storica, dettagli metodologici e nota sul Lazio. Conservare i nomi accessibili dei grafici già corretti. La correzione suggerita per la prima etichetta storica — spostarla sopra il punto se il dato seguente è inferiore — è una proposta distinta. (Fonti: `regioni-diagnosi.md`, «Che cosa c’è oggi»; revisione grafici, `/regioni`.)

### Questioni aperte, ordine e validazione

La somma dei residui riportata dalla diagnosi è +24,0 mld nel 2023, +83,9 nel 2019 e −22,9 nel 2020: non chiamarla saldo della PA né attribuirle cause. La guida CPT 2007, come riassunta in `regioni-diagnosi.md` («Onestà dei dati»), include rimborsi di prestiti e attribuisce interessi e rimborsi alla regione del detentore. Disponibilità di tavole scaricabili per un residuo corretto al netto: **non verificata**; non proporlo come fatto.

Ordine minimo: verificare snapshot, anno comune, popolazione e copertura delle 21 unità; poi approvare testo e traduzione inglese; infine implementare classifica e selezione/storia, lasciando BDAP fuori dal filo. Validare calcoli, unità, segni, valori mancanti (mai convertiti in zero), provenienza CPT/Eurostat, tabella, metodo, fonte e accessi ai download esistenti. Prima di chiamare finita una modifica UI, controllare 390/820/1280 px, temi chiaro/scuro e italiano/inglese. La diagnosi documenta soltanto alcuni controlli a 390 e 1280 px: il resto è ancora da verificare. Nessun test viene dichiarato eseguito.
