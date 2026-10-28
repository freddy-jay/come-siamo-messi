# Arena: europa

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# /europa — proposta editoriale

## Domanda e apertura

**Domanda:** «Lo Stato spende più che nel resto d’Europa?»

**Risposta:** «Nel 2024 la spesa pubblica italiana è stata il 50,4% del PIL; la UE-27 nel complesso il 48,8%.» Sono valori pubblicati da Eurostat, non uno scarto calcolato dal portale. Eviterei «poco di più»: i valori rispondono senza aggiungere un giudizio. Alla prima occorrenza spiegare il PIL in parole semplici. Chiarire che la spesa comprende amministrazioni centrali, regionali e locali ed enti di previdenza, non il solo Stato.

Aprire con barre orizzontali sulla stessa scala da zero, Italia evidenziata e altri valori grigi: Francia 57,3, Italia 50,4, Germania 49,4, UE-27 48,8, Spagna 45,5 (% del PIL, 2024). Germania, Francia e Spagna sono provvisorie. Didascalia: «Spesa di tutte le amministrazioni pubbliche, % del PIL, 2024, Eurostat. Francia, Germania e Spagna: dati provvisori.» (europa-a-piano.md, Q1; europa-diagnosi.md, dati snapshot). La risposta è un confronto; non sostituisce la storia né la distribuzione completa.

## Filo di domande

**2 — «Il 50,4% di oggi: è sempre stato così?»** Linee: spesa totale italiana 2000–2024 e UE-27 dal 2010, primo anno disponibile. Il piano riporta massimo 56,8% nel 2020 e salto annuo maggiore di +8,4 punti dal 2019 al 2020; il richiamo scuro è opzionale e può riportare solo estremi calcolati dal codice, senza attribuire cause. Transizione: «Sopra la UE-27 dal 2012: in quali voci?» Fonte: Eurostat, gov_10a_exp TOTAL; serie e calcoli dello snapshot del 22 ottobre 2026 non verificati indipendentemente, quindi da ricontrollare prima di pubblicarli (europa-a-piano.md, Q2).

**3 — «In quali voci l’Italia spende più e meno della UE-27?»** Barre affiancate Italia/UE-27, scala comune da zero: protezione sociale 21,3/19,5; servizi pubblici generali 7,7/6,0; sanità 6,6/7,3; istruzione 4,0/4,7 (% PIL, 2024). Eurostat pubblica le percentuali. La soglia di 0,5 punti proposta per scegliere le voci è editoriale, da verificare sullo snapshot. Le altre sei voci indicate con differenze di 0,1–0,3 punti restano nella tabella; eventuali scarti sono calcoli del portale. Spiegare che protezione sociale comprende le pensioni e servizi generali gli interessi, senza mostrare gli interessi separatamente: non sono isolabili nello snapshot descritto. Stesso anno per il confronto; «n.d.» per dati assenti, mai zero. UE-27 è un aggregato che comprende l’Italia, non una media. Transizione: «E come si colloca l’Italia, voce per voce, fra tutti i 27 Stati?» (europa-diagnosi.md, dati snapshot e nota COFOG; europa-a-piano.md, Q3).

**Dettaglio — «Tutti i 27 Stati, voce per voce»** Mantenere classifica, selettori e tabella accessibili come esplorazione successiva, partendo dalla spesa totale su /europa; l’embed in /debito-pubblico resta sul debito. Conservare serie storica e controlli anno/confronto nei dettagli. La pagina offre così confronto sintetico, evoluzione nel tempo e distribuzione fra paesi senza comprimere tutto in un solo grafico (europa-a-piano.md, Dopo il filo; europa-diagnosi.md, alternative A).

## Testi e riuso

Applicare la review: «Dove si colloca l’Italia?» → «Dove si colloca l’Italia fra i 27 Stati UE?»; «Com’è cambiato dal 2000?» → «Come si sono mossi l’Italia e gli altri Stati dal 2000?»; «Dove spendiamo più e meno degli altri?» → «In quali voci l’Italia spende più e meno della UE-27?». Nel titolo inglese della classifica condivisa correggere «stand» in «rank». Nel metodo sul debito chiarire che è il debito di tutte le amministrazioni pubbliche a fine anno, senza contare due volte i debiti fra enti; «Rivalutato a oggi» non cambia queste percentuali perché sono rapporti. Spiegare che «European Union - 27 countries (from 2020)» è l’etichetta dell’aggregato Eurostat e uniformare chip e tabella a «UE-27» (testi-e-contenuti.md).

Tradurre in inglese tutti i nuovi testi. Conservare nomi ufficiali COFOG accanto alle etichette accessibili; distinguere dato fonte e calcolo del portale, flusso di spesa e debito, nominale e reale, per abitante e per famiglia. Tabelle, metodo, fonte e download restano accessibili.

Riusare `src/site/europe.ts`, tabella, controlli e snapshot `europe.json`; le componenti A2 della home sono una dipendenza da revisionare, non un’approvazione: i test non risultano rieseguiti. La diagnosi contrappone barre e storia nei dettagli alla proposta A2 che rende la storia parte del filo; la proposta la mantiene visibile. Pensioni 15,9% contro 12,6% provvisorio è un confronto ESSPROS distinto, da non inserire nel filo COFOG. Tutte le cifre progettuali restano da verificare sullo snapshot corrente.

## Ordine e validazione

1. Verificare valori, anni, segnalazioni e calcoli sulle fonti; rimuovere o correggere i richiami storici non confermati.
2. Finalizzare copy IT/EN, soglia delle voci e selezione iniziale della classifica.
3. Solo dopo implementare in worktree isolato. Controllare a 390/820/1280 px, temi chiaro/scuro e IT/EN. Verificare nomi accessibili distinti dei grafici, navigazione e lettura da tastiera, tabella alternativa con valori e stati mancanti, e accesso a metodo, fonte e download. Non dichiarare finita una modifica UI prima di questi controlli.
