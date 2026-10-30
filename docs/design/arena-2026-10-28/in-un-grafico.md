# Arena: in-un-grafico

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# /in-un-grafico: proposta editoriale rivista

## Raccomandazione e risposta d’apertura

Raccomando di **proporre la rimozione della pagina**, trasferendo i due contenuti distintivi a /debito-pubblico e /crescita. La pagina attuale è un campionario senza una domanda concreta; sei fatti su sette duplicano contenuti già presenti altrove (diagnosi, «Pagina intera»). La rimozione resta subordinata alle verifiche editoriali, tecniche e all’approvazione: la raccomandazione non è autorizzazione a modificare.

La domanda più concreta che può salvare un contenuto autonomo è: **«Nel bilancio dello Stato, gli interessi sul debito superano la spesa per la scuola?»** Risposta provvisoria dai dati riportati nella diagnosi: nel rendiconto 2025 gli interessi sono 104,8 miliardi di euro e l’istruzione scolastica 58,2. La diagnosi attribuisce 104,8 ai saldi BDAP e 58,2 alla missione 022: sono tabelle diverse dello stesso rendiconto. La comparabilità metodologica è **non verificata**. Non presentare il confronto come risposta certa finché non siano controllati definizioni, perimetro e basi contabili; non sommare scuola e università in 69,9 come se fosse un dato di fonte (la somma 58,2 + 11,7 è calcolo del portale). La spesa è autorizzata, non pagata. (Diagnosi, scheda 1 e «Autocritica».)

## Filo editoriale se la pagina viene mantenuta

Quattro domande, con apertura e passaggi successivi. È una possibile ristrutturazione, non un ampliamento già sostenuto da dati verificati.

1. **Gli interessi superano la spesa per la scuola?** Fatto: 104,8 contro 58,2 mld €, 2025. Dopo aver verificato la comparabilità, usare barre orizzontali con nome e importo, una scala; indicare distintamente fonte e tabella per ciascun valore. Fonte: rendiconto dello Stato/BDAP secondo la diagnosi; periodo 2025. Transizione: «E rispetto a università e alle altre missioni?»
2. **Come si confrontano con le altre missioni dello Stato?** Fatti riportati: interessi 104,8; Autonomie territoriali 154,1; Politiche economico-finanziarie 132,2; Previdenza 122,2; Debito pubblico 99,2; Imprese 85,2; Politiche sociali 67,1; Istruzione scolastica 58,2, in mld €. Barre ordinate con etichette, solo dopo aver verificato la commensurabilità: la diagnosi segnala che 104,8 e 99,2 sono cifre diverse per interessi, da riconciliare. Fonte/periodo indicati dalla diagnosi: missioni e saldi del rendiconto 2025; verificare le tabelle primarie. Transizione: «Il confronto vale per lo Stato centrale: e nel tempo?»
3. **La spesa autorizzata per interessi è cambiata nel tempo?** La diagnosi non fornisce una serie storica comparabile né importi pagati. Tipo di grafico, fonte e periodo della serie: **non verificati**; non disegnare il grafico finché uno snapshot documentato non offre valori omogenei. Transizione, solo se la serie è verificata: «Quanto cambia la risposta se consideriamo tutta la pubblica amministrazione?»
4. **Il quadro è lo stesso per tutta la PA?** La diagnosi cita soltanto spesa per istruzione PA pari a 89,2 mld € nel 2024 (Eurostat COFOG GF09); non fornisce interessi PA corrispondenti. Con un solo valore non si può rispondere né tracciare un confronto. Dati, periodo comune e grafico: **non verificati**; prima occorre uno snapshot Eurostat coerente. Se non reperibile, chiudere il filo dopo le domande 1–2 invece di simulare una risposta.

Il PIL dal 2000 dà la dimensione storica, non una causa: la diagnosi riporta indice 100,0 nel T4 2014 e T4 2020, contro 109,3 nel 2007, ma questi numeri vanno verificati sullo snapshot corrente. Proporlo nei dettagli o dietro «Dal 2000» di /crescita, come serie storica indicizzata e con spiegazione dell’indice. È storia utile accanto al confronto puntuale delle missioni; non inventare una storia per gli interessi da un solo anno. Nessuna distribuzione pertinente è documentata: non aggiungerla per varietà.

## Trasferimenti, riuso e modifiche testuali

A /debito-pubblico proporre la scheda «Quanto ci costano gli interessi?» con interessi e scuola, ma pubblicare il confronto solo dopo la verifica contabile sopra descritta. In caso contrario, limitarsi ai valori della stessa tabella e non sostenere la comparazione 104,8/58,2. Documentare la riconciliazione 104,8 / 105,7 / 99,2 prima di accostare cifre degli interessi. A /crescita proporre il dato storico nei dettagli, verificandolo sullo snapshot attuale. (Diagnosi, «Autocritica».)

Se la pagina resta durante la migrazione, applicare questi cambi precisi dalla review testuale (testi e contenuti, «/redditi e /in-un-grafico»):

- «Chi ha solo redditi forfettari» → «Chi ha solo redditi forfetari».
- «Scegli una fascia» → «Scegli una fascia di reddito», anche nella didascalia della tabella.
- «Nel 2024 il 47% di chi ha dichiarato un reddito è rimasto entro i 20.000 €» → «Nel 2024 il 47% di chi ha dichiarato un reddito non ha superato i 20.000 €».

Non descrivere il residuo CPT come «il Nord paga per il Sud»: entrate e spese attribuite ai territori non equivalgono a quanto pagano i residenti; la diagnosi segnala anche la spesa dei ministeri nel Lazio. Il dato «9 su 21» è fragile e richiede verifica sullo snapshot. (Diagnosi, scheda 7.)

## Integrazione e controlli

Riusare, previa revisione delle implementazioni, fonti e contenuti già descritti nelle schede di /debito-pubblico e /crescita. Il branch `claude/home-a2` è una dipendenza da esaminare, non lavoro approvato; il template A2 è approvato, ma il suo «Fit: no» per questa pagina riguarda il campionario esistente. La proposta qui offre una domanda e un filo solo se i dati li sostengono. La review grafica giudica OK linee del PIL e barre etichettate; il colore dei residui CPT è solo un suggerimento di coerenza, non prova del significato cromatico. (Template A2, «Fit per page»; chart review.)

Ordine minimo: verificare comparabilità e snapshot; scegliere se mantenere il filo ridotto o trasferire i contenuti; controllare il carosello home e le destinazioni; soltanto dopo proporre rimozione, navigazione, redirect, copie statiche, traduzioni e aggiornamenti elencati nella diagnosi («Costo dell’eliminazione»), verificando quel perimetro sul branch corrente. Validazione significativa: cifre e calcoli contro snapshot e fonti primarie, etichette di perimetro/periodo, nomi ufficiali, metodo, tabelle e download accessibili; resa della soluzione a 390/820/1280, temi chiaro/scuro, IT/EN. La diagnosi documenta solo la pagina corrente a 390 e 1280; test e nuova soluzione non sono stati verificati. Nessuna implementazione o merge è approvato.
