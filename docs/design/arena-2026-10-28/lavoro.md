# Arena: lavoro

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# /lavoro — proposta editoriale

## Domanda e apertura

**Quante persone lavorano in Italia?** La diagnosi riporta per T2 2026 un tasso di occupazione di **63,2 su 100** tra i 15 e i 64 anni, contro 71,2 nella UE-27: 8,0 punti in meno, calcolo del portale. Proposta: frase di risposta e barre nominate su scala 0–100; Eurostat è la fonte dei tassi. Sono valori riportati dalla diagnosi, non uno snapshot verificato per la pubblicazione. Se l’estrazione non conferma lo stesso trimestre per Italia e UE-27, non mostrare il confronto né le barre comparative: indicare quale dato e periodo mancano e sospendere la risposta comparativa finché esiste un trimestre comune. «Solo la Romania fa meno» va generato dall’ordinamento aggiornato e omesso se non è più vero; la diagnosi riporta 62,4 per la Romania.

## Filo delle domande

**2 — È sempre stato così?** Risposta proposta: nella serie descritta, il minimo italiano è 54,8 nel T2 2013 e il massimo 63,2 nel T2 2026. Linea trimestrale Italia e UE-27 dal T1 2009, Italia in evidenza, asse da 50 e periodo/unità espliciti. La diagnosi riporta un divario di 5,9 punti nel 2009, massimo 10,6 nel T1 2021 e 8,0 nel T2 2026: differenze calcolate dal portale. Transizione: «Dove si concentra oggi la distanza?». Fonte: Eurostat, `lfsi_emp_q`, occupazione 15–64, `PC_POP`, destagionalizzato. Minimo e massimo alimentano la scheda scura solo se calcolati dallo snapshot; nessuna causa attribuita.

**3 — Dove si concentra oggi la distanza dalla UE-27?** La diagnosi riporta donne 54,5 Italia e 67,0 UE-27; uomini 71,7 e 75,4. Proposta: quattro barre nominate, scala comune 0–100, confronto fissato al trimestre comune effettivamente verificato e dichiarato. La fonte indica `lfsi_emp_q`, ma i record non attestano qui periodo e copertura della serie per sesso: non aggiungere selettore trimestrale, storia o tabella storica per sesso senza verificarli. Se i valori o il periodo comune non sono confermati, rinviare questa scheda e segnalarlo. Non suggerire cause. Transizione: «E gli altri 37 su 100?».

**4 — E gli altri 37 su 100?** La diagnosi riporta 3,9 che cercano lavoro e 32,9 che non lavorano né cercano in Italia; UE-27 4,7 e 24,1. Barre distinte per categoria e territorio. Sono calcoli del portale (attività meno occupazione; 100 meno attività), da pubblicare solo dopo aver verificato stesso periodo, popolazione e trattamento stagionale, mostrando formula e arrotondamenti. La disoccupazione 5,8% Italia e 6,1% UE-27 viene da `une_rt_q`, `PC_ACT`, base 15–74 attivi: citarla solo spiegando la base diversa, senza sommarla ai gruppi 15–64. Transizione: definizioni, fonti, serie e classifica completa.

## Storia, confronto e distribuzione

La linea risponde all’evoluzione nel tempo; il confronto iniziale risponde a «quanto?» e «rispetto a chi?»; il confronto per sesso mostra dove si osserva una distanza, non perché. Qui «distribuzione» indica differenze tra gruppi, non una distribuzione statistica individuale. Non inventare una serie storica se copertura e snapshot non sono verificati. Mantenere accessibili tabelle, tutti i trimestri, confronto fra due periodi, fonte, metodo e download (template A2; `lavoro-diagnosi.md`).

## Testi, riuso e confini

Sostituire «Come cambia il lavoro in Italia?» con la domanda d’apertura; eliminare la frase sui cambiamenti «con il governo Meloni» e i tre conteggi in milioni, che mescolano basi e presentano attribuzioni calcolate dal portale. Sostituire «Quante persone lavorano, cercano lavoro o non lo cercano?» con le domande specifiche del filo. Applicare in tutte e tre le didascalie la correzione di `proposte/_altre/testi-e-contenuti.md`: «Scegli una fascia per il governo» → «Scegli un governo dal menu o sul grafico». La proposta rimuove il selettore dei governi dalla prima vista; eventuali confronti per governo restano nei dettagli solo se confermati ed etichettati come calcolo del portale.

Riutilizzare lo scheletro A2 approvato (`proposte/template-a2.md`): risposta e grafico affiancati da desktop, colonna su telefono, domande numerate fuori dalle schede, barre progressive con rispetto di `prefers-reduced-motion`; «Dove andare adesso» resta. La pagina attuale è una frase e una scheda a serie selezionabile (`public/lavoro.html`, `src/site/come-va.ts` nell’origine). Il chart review considera solo una suggestion l’asse dei conteggi 21–23 mln: le tacche sono etichettate; la nuova apertura a tassi evita quei conteggi, senza implicare modifiche agli assi delle pagine sorelle.

## Ordine minimo e validazione

1. Verificare snapshot Eurostat, definizioni, periodi comuni, sesso, classifica e compatibilità dei tassi prima di fissare testi e barre; dati non provati restano fuori.
2. Coordinarsi con `/crescita` e `/pressione-fiscale`: il piano propone di spostare il blocco `labour` da `come-va.json` a `labour.json` e di aggiornare `sync-come-va.ts` e i tipi. Sono modifiche non implementate. La linea trimestrale dipende dall’estensione `period?: { key, label }` di `renderEchartsTimeLine`, assegnata prima a `/crescita`; verificare che copra etichette, tooltip e confronto prima di dipenderne. Worktree e PR restano separati; dipendenze non significano approvazione.
3. Dopo l’eventuale implementazione, verificare italiano e inglese a 390/820/1280 px, chiaro e scuro, inclusi dati mancanti, tabelle, fonte/metodo, download e accessibilità.

Proposta soltanto: i record non attestano nuova estrazione, traduzioni, implementazione o test rieseguiti. Nessuna verifica è dichiarata completata.
