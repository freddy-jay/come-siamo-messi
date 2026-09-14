# Pillole: dalle preoccupazioni a un criterio di giudizio

La versione di settembre 2026 applica i due rapporti di ricerca al contenuto,
all’ordine del curriculum e alle fonti: [domande e paure](research/2026-09-13-domande-e-paure.md)
e [governo, fiducia e competenze](research/2026-09-13-paure-governo-competenze-scuola.md).
Le domande sono una sintesi editoriale, non una graduatoria misurata delle paure.
Sondaggi e discussioni qualitative restano distinti. Sfiducia e disaccordo non
vengono trattati come ignoranza. Astra ha progettato il ragionamento; worker
leggeri hanno eseguito scrittura meccanica, traduzioni e markup da specifiche.

## Contratto per il lettore

Ogni pillola ha una domanda personale, una risposta iniziale, un obiettivo
utilizzabile e sezioni liberamente scorribili. Dopo il primo passaggio c’è un caso
facoltativo; alla fine un caso diverso chiede di trasferire il ragionamento.
Ogni alternativa ha un feedback specifico. Seguono un criterio da riusare e una
domanda da richiamare più tardi, senza punti, premi o blocchi. L’efficacia didattica
non è ancora stata misurata su un campione di lettori.

Le osservazioni vengono dagli snapshot. I diagrammi di meccanismo contengono
concetti, non numeri inventati. Ogni sezione dichiara la propria fonte e ipotesi;
esempi illustrativi, elaborazioni e scenari sono etichettati. Le fonti legali
possono non avere uno snapshot numerico. Data di verifica, periodo dei dati e
versione dello scenario sono informazioni distinte.

Sono 14 pillole e 28 casi. Domande complete e obiettivi vivono in
`src/site/learning/curriculum.ts`, in tre gruppi:

| Bisogno | Percorsi | Criterio che deve restare |
| --- | --- | --- |
| Sicurezza economica | Pensioni, crescita, debito | Sistema e assegno personale; prezzi e potere d’acquisto; stock, interessi e rinnovi |
| Reciprocità e opportunità | Sanità, Europa, pressione fiscale, ricchezza, busta paga, redditi | Diritto e accesso; risultati distinti; base fiscale; reddito e patrimonio; confronti omogenei |
| Responsabilità pubblica | Conti, promesse, lavoro, istituzioni, fonti | Vincoli e scelte; atto, pagamento e risultato; causalità; chi decide e chi attua; limiti della prova |

## Due ingressi effettivi

- La pillola è il percorso predefinito. `?vista=dati` apre subito gli strumenti;
  `passo=<id>` identifica una sezione.
- Cambi di confronto e vista conservano DOM, focus e risposte durante la visita.
  Cambio pagina, lingua e ricaricamento avviano una nuova lettura. Nessuna
  risposta personale viene salvata permanentemente.
- La home ha cinque capitoli verticali: pensioni, potere d’acquisto, ricchezza,
  interessi del debito e occupazione nel confronto europeo. La barra offre
  Voglio capire, Tutti i dati e Tutte le domande.
- Il catalogo didattico segue i bisogni del lettore; quello dati conserva i
  gruppi del registro unico `NAV_LINKS`. Sanità ha entrambi i percorsi.
- I 100 cubetti rappresentano il patrimonio: si illumina la quota posseduta dal
  gruppo selezionato, anche frazionaria. Non rappresentano famiglie.
- `/#conti`, `/#movimenti` e `/#andamento` rimandano a `/conti`.
  Ancore e parametri storici `scene` e `analysis` continuano ad aprire i dati.

## Mappa del codice

| Responsabilità | File in `src/site/learning/` |
| --- | --- |
| Domande, obiettivi e ordine | `curriculum.ts` |
| Pagina, builder e snapshot | `loader.ts` |
| Pensioni future, debito, Europa, sanità, potere d’acquisto | `research-courses.ts` |
| Conti, promesse, responsabilità, busta paga, equità, redditi, fonti | `civic-reading-courses.ts` |
| Casi, feedback e richiamo | `guides.ts`, `research-guides.ts`, `practice.ts` |
| Definizioni Eurostat, unità, anni comuni | `civic-model.ts` |
| Home: fatti calcolati e DOM separati | `research-home-insights.ts`, `research-home.ts`, `home.ts` |
| Cubetti e confronti patrimoniali | `home-insights.ts`, `home-visuals.ts` |
| Tabelle dirette di indicatori e PDF | `civic-data.ts`, `published-data.ts` |
| Lettore e contratti | `reader.ts`, `model.ts`, `types.ts` |

I builder precedenti restano funzioni pure riutilizzate quando un confronto serve
alla nuova domanda: `state-courses.ts`, `household-courses.ts`,
`comparison-courses.ts`, `indicator-courses.ts`, `source-courses.ts`.
Non costituiscono più il curriculum predefinito.
Lo scenario di spesa pensionistica usa colonne verticali: tutti i punti
quinquennali pubblicati, asse da zero, massimo in evidenza e tabella facoltativa.
Il renderer `lessonColumns` in `reader.ts` accetta osservazioni non negative,
senza intervalli; conserva i mancanti e non aggiunge una linea interpolata.
`app.ts` monta i pannelli quando si apre la vista dati.
`public/learning.css`, `home.css` e `civic-data.css` usano i token dei due temi.
I testi del runtime usano `t` e sono tradotti in `src/site/i18n/en.ts`.

## Nuove prove ufficiali

`civic-evidence.json` contiene sette serie Eurostat dal 2015.
`CIVIC_METRIC_SPECS` in `src/site/types.ts` fissa dataset, unità e filtri,
condivisi da sync e guard. Il guard rifiuta cambi silenziosi di denominatore o unità.

- `lfsi_emp_a`: occupati sulla popolazione di 20–64 anni, non ore o qualità.
- `hlth_silc_08`: percentuale di **tutta** la popolazione 16+ in famiglie
  private, non dei soli pazienti che avevano bisogno di cure. Motivi
  TXP_TFAR_WLIST, WLIST e TXP.
  [Definizioni Eurostat](https://ec.europa.eu/eurostat/cache/metadata/EN/hlth_silc_01_esms.htm).
- `hlth_cd_apr`, TRT: decessi per cause trattabili prima dei 75 anni per
  100.000, standardizzati per età.
  [Metodo Eurostat](https://ec.europa.eu/eurostat/cache/metadata/EN/sdg_03_42_esmsip2.htm).
  Non misura attese né attribuisce ogni morte a un disservizio.
- `gov_10a_main`, S13, D41PAY e B9: intere amministrazioni pubbliche,
  conti nazionali per competenza economica. Milioni convertiti in miliardi.
  Saldo primario = B9 + D41PAY, stesso anno e perimetro; non variazione del debito.

I confronti scelgono un anno numerico comune ai territori mostrati.
Le tabelle complete conservano paesi senza valore e note di qualità.
Misure sanitarie diverse possono avere anni diversi, dichiarati separatamente.

`published-evidence.json` contiene trascrizioni controllate di due PDF:

1. [RGS, Rapporto n. 26, Nota di aggiornamento 2025](https://www.rgs.mef.gov.it/_Documenti/VERSIONE-I/Attivit--i/Spesa-soci/Attivita_di_previsione_RGS/2025/nda/Rapporto-2025-n26-NdA.pdf):
   tabella 1 p. 4 (PDF 10), tabella 3 p. 18 (PDF 24), A1.N3.1 p. 34 (PDF 40).
   Scenario nazionale base, demografia ISTAT base 2024, quadro DPFP 2025.
   Include la legge di bilancio 2025, **esclude quella del 2026**.
   Non è una previsione personale aggiornata al 2026. Punti pubblicati senza
   interpolazione né data di collasso. I rapporti pensione/ultima retribuzione
   riguardano due carriere teoriche di dipendenti privati, al lordo e al netto.
   Il profilo a 38 anni cambia regola di uscita fra misto e contributivo; l’altro
   entra a 30 anni senza interruzioni ed esce per vecchiaia. Età e durata cambiano insieme.
2. [ISTAT, Rapporto annuale 2026, Sintesi](https://www.istat.it/wp-content/uploads/2026/05/Sintesi-Rapporto-Annuale-2026-9giugno2026.pdf),
   p. 6 (PDF 8): perdita di potere d’acquisto delle retribuzioni contrattuali
   a fine 2025 rispetto al riferimento 2019. I due punti 100 e 91,4 sono un
   ribasamento del portale del calo ufficiale dell’8,6%, non una serie stimata.
   Non sono retribuzioni nette individuali. Il calcolo reale non usa l’indice
   NIC di `inflation.json`, mostrato separatamente.

`npm run sync:civic-evidence` scarica Eurostat controllando l’host ufficiale.
`npm run sync:published-evidence` riscarica i PDF e verifica gli SHA-256 prima
della scrittura atomica. Un PDF cambiato richiede una nuova lettura delle tabelle:
lo script **non cerca nuove edizioni e non estrae automaticamente le tabelle**.
Entrambi i comandi sono nella catena `npm run sync`.

## Verifiche

`npm run check` e `npm run build` controllano compilazione, tipi, lint,
traduzioni, schemi, pacchetto Vercel e test. `research-curriculum.test.ts`
verifica propagazione dei dati, scenari lordo/netto, anni comuni, mancanti,
conversioni e riconciliazione fiscale. I test di sync proteggono host, filtri,
duplicati e mancata sovrascrittura quando cambia un PDF.

Nel browser verificare lettura e dati, confronto, casi, ritorno alla lettura,
lingua e tema a 390, 820 e 1280 px. Devono restare leggibili grafici, tabelle,
fonti e ipotesi. Il resoconto della verifica concreta accompagna la modifica;
i test non provano da soli la resa visiva o l’apprendimento.
