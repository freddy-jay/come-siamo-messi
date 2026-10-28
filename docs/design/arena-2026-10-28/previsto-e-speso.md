# Arena: previsto-e-speso

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# Previsto e speso: proposta editoriale

## Domanda e apertura

**Domanda concreta:** «Lo Stato spende davvero quello che mette in bilancio?»

**Risposta in apertura:** «Nel 2025 lo Stato ha pagato 843,9 mld € dei 941,6 mld € autorizzati.» La diagnosi riporta entrambi come dati della fonte; somme, scarti e percentuali sono calcoli del portale (diagnosi, «I dati veri»; `execution.ts`, righe 70–90). Spiegare che “autorizzato” è la previsione definitiva, tetto di spesa a fine anno, e “pagato” è il pagato di competenza. Se si mostra lo scarto, chiamarlo «non pagato entro l’anno»: non prova né risparmio né mancato pagamento definitivo. I 40,3 mld € di arretrati saldati nel 2025 riguardano anni precedenti e non dicono quanto sarà saldato del 2025 (diagnosi, «I dati veri» e «Autocritica di A»). Usare un binario con base comune, fonte e calcolo distinti.

## Filo delle domande

1. **Come è cambiato nel tempo il rapporto tra autorizzato e pagato?** La diagnosi riporta la serie 2011–2025 e il calo della quota pagata nel 2020 (82%), senza che questo basti a spiegare cause. Grafico a linee per mostrare l’evoluzione di entrambe le serie; indicare che il pagato parte dal 2011 mentre l’autorizzato generale del sito parte dal 2003. Fonte: rendiconto BDAP; serie completa e valori da riconfermare sullo snapshot prima dell’implementazione. Importi nominali, salvo verifica delle viste rivalutate. **Transizione:** «Il totale racconta l’andamento: quali voci hanno quote pagate più basse?» (diagnosi, «Revisione del 28 ottobre»).

2. **Quali voci risultano meno pagate nell’anno?** Nel 2025, fra quelle con almeno 10 mld € autorizzati, contributi agli investimenti di enti pubblici: 26,7 su 47,0 mld € (57%); opere, immobili e terreni: 10,3 su 14,7 (70%) (diagnosi, «I dati veri»). Barre a binario, ordinate per quota pagata; gli importi sono della fonte, il rapporto è calcolo del portale. Esplicitare il filtro e mantenere il nome ufficiale accessibile, senza ribattezzare la voce “opere dei Comuni”. Verificare la leggibilità delle 11 voci citate nella revisione del 28 ottobre a 390 px; il numero non va scelto tagliando categorie senza motivazione. **Transizione:** «Per le entrate, quanto del previsto è stato riscosso?»

3. **Quanto delle entrate previste è stato riscosso?** Nel 2025: 728,4 mld € riscossi su 754,6 previsti; l’accertato è 783,2 e il versato in Tesoreria 694,2 (diagnosi, «I dati veri»). Binario previsto/riscosso; mostrare gli altri passaggi nei dettagli, con definizioni. Non chiamare la differenza evasione. Fonte: rendiconto BDAP; scarti e percentuali, se mostrati, sono calcoli del portale. Non inventare una storia: serie delle entrate da validare prima di aggiungere una linea. **Transizione:** «E quanto è cambiata la previsione iniziale durante l’anno?»

4. **Quanto sono cambiate le previsioni durante l’anno?** Tenere la scheda, ma rifarla perché il titolo attuale non corrisponde alla risposta e in modalità Entrate cambia argomento (diagnosi, «Scheda 3»; `testi-e-contenuti.md`, `/previsto-e-speso`). Mostrare previsione iniziale e variazioni verso quella definitiva, con scarto percentuale etichettato come calcolo del portale. Grafico a barre o binario solo dopo aver verificato quali valori annuali espone la scheda; qui non è disponibile uno snapshot completo per fissare una risposta numerica. Non chiamare le variazioni “errori” o prova di accuratezza: indicano modifiche intervenute nell’anno. Escludere da questa scheda la modalità Entrate, che oggi restituisce una quota riscossa non pertinente. **Chiusura:** «Questi dati mostrano le variazioni, non ne stabiliscono le ragioni.»

## Ruolo della storia e testi

La linea del totale risponde alla storia della metrica; il confronto fra voci descrive la distribuzione in un anno. Il confronto delle entrate è un’altra domanda, non sostituisce l’evoluzione. Non forzare varietà di grafici e non costruire una serie da un solo anno.

Sostituire in tutta la pagina «rimasti sulla carta» con «non pagati entro l’anno»; togliere spiegazioni che attribuiscono efficienza, rinvio o mancata attuazione senza dati. Per le entrate nominare ogni base: previsto, accertato, riscosso, versato. Correggere il titolo della terza scheda secondo `testi-e-contenuti.md`. Le variazioni e la loro percentuale vanno descritte come tali, non come giudizio sulle previsioni.

## Riuso, dipendenze e limiti

Seguire il template approvato `proposte/template-a2.md`: risposta disegnata, domande in sequenza, risposta a sinistra e grafico a destra su desktop, colonna singola su telefono; conservare metodo, fonte, tabelle, tutti gli anni, confronto e rivalutazione. Riutilizzare `.bar-row`/pattern condivisi solo dopo aver rivisto l’implementazione `claude/home-a2` (dipendenza basata su #64, non approvazione automatica); applicare la correzione `claude/copy-alignment-e0a298` solo dopo verifica. Rivedere poi il lavoro di pagina in corso `claude/previsto-e-speso-a`, senza sovrascrivere il checkout condiviso. Nessun branch è dichiarato integrato o testato qui.

La diagnosi cita `execution.json` ma lo snapshot attuale non è stato verificato: numeri, serie, etichette e grafico della quarta domanda vanno riconfermati. L’eventuale evidenza del 2020 deve rispettare la regola del template: punto calcolato dal codice e nessuna causa attribuita. Restano non verificati i dati completi delle entrate e delle variazioni annuali.

## Ordine minimo e validazione

1. Rivedere `claude/home-a2` e i componenti proposti; verificare snapshot, definizioni e anni BDAP.
2. Integrare con revisioni separate `claude/copy-alignment-e0a298` e `claude/previsto-e-speso-a`; implementare solo dopo la riconciliazione editoriale e dei dati.
3. Controllare fonti, calcoli, nomi ufficiali, transizioni, accesso a tabelle/download e assenza di cause inventate; validare a 390/820/1280 px, chiaro/scuro, italiano/inglese. Nessun test o controllo visivo è dichiarato già eseguito.
