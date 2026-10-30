# Integrazione e verifiche, 28 ottobre 2026

> **Archivio del 28 ottobre 2026.** Stati, proposte e risultati qui sotto si riferiscono a quella fase, precedente ai 29 commenti del proprietario e alla PR 70. Per la direzione accettata leggere il [developer handoff](../developer-handoff/README.md), per ciò che è già integrato il suo [stato](../developer-handoff/stato.md). I rapporti delle singole pagine di questa cartella sono raccomandazioni storiche, non istruzioni correnti.

## Stato

Worktree: `codex/editorial-storylines`, creato da `origin/main` b98d1fe5 (#64). Integrati il ramo `claude/home-a2` ac9b6cad e il ramo `claude/copy-alignment-e0a298` ce7a441c. Il checkout principale e il suo lavoro non committato non sono stati modificati. La base #64 precede il lavoro locale su registro editoriale e spiegazioni: quel lavoro resta nel checkout principale e va conservato nella successiva integrazione. Nessun push, rilascio o merge su main.

La home adotta le quattro domande A2, con apertura disegnata, ripartizione delle spese e delle entrate e andamento storico a linea. I dettagli conservano nomi ufficiali e metodo. Le altre pagine ricevono le correzioni della revisione dei testi; i loro rifacimenti proposti dalle arene restano da realizzare, tenendo conto dei rami già in corso e delle nuove serie necessarie.

Correzioni durante l’integrazione: la tabella annuale e il selettore degli anni mancavano nel ramo home, perché il grafico non registrava i dettagli nel contesto. Il controllo aggiunto ha fallito con 0 righe anziché 23, poi è passato in italiano e inglese. Ripristinato anche l’affiancamento di risposta e grafico a 992 px come nel modello A2. Conservate le correzioni «a metà classifica», perimetri osservati, spese autorizzate e aggregato UE-27. I vecchi testi del carosello rimosso non sono stati reinseriti. Nella pagina inglese il nome ufficiale Ragioneria generale dello Stato resta italiano.

## Arena

Skill installata in `C:/Users/feder/.codex/skills/arena`, raggiungibile anche da `C:/Users/feder/.agents/skills/arena` tramite junction. Codex usa il riferimento nativo `$arena`; `/arena` è riconosciuto come richiesta testuale nelle istruzioni, non viene aggiunto come comando integrato al menu slash.

Verificatore ufficiale della skill: passato. Suite engine/runner: 35 test passati. Pilot della home: 7 chiamate riuscite. Lotto: 16 tornei completi in totale, 112 chiamate, nessun fallimento né retry, tutti i ruoli configurati su `gpt-6-luna`, ragionamento `low`. Sono aggiuntive le tre prove iniziali di scoperta della skill, conservate in `.arena/pilot/`.

Ogni concorrente ha ricevuto lo stesso fascicolo della propria pagina e una diversa strategia. I lavoratori hanno operato in sola lettura con fonti incluse nel prompt; attacchi, difese e giudizio indipendente sono conservati. Il runner non cambia modello in automatico e conserva consumo e stato per la ripresa. I conteggi di token non sono una fattura monetaria.

## Sito

- `npm run check`: passato, 486/486 test, inclusi build, typecheck, lint, formattazione e controllo degli escape.
- E2E HOME-46…50 più regressione della tabella IT/EN: 7/7 passati. I due file vanno eseguiti con `--test-concurrency=1` o con il global setup comune, altrimenti avviano server sulla stessa porta.
- Home aperta e immagini guardate a 390, 820 e 1280 px, IT/EN, chiaro/scuro: 12 combinazioni. Controllati anche i quattro grafici storici desktop.
- Verifica visiva automatica: 8 viste verdi e 4 segnalate per fasce vuote nella colonna della risposta a 1280 px. Nessuno scorrimento orizzontale, errore di console, richiesta fallita o problema di tap target segnalato. Il codice di uscita dello strumento resta 1: non è stato mascherato.
- Decisione sulla segnalazione: mantenere la disposizione A2, risposta a sinistra e grafico a destra; il confronto con il mockup e la review indipendente considerano quello spazio intenzionale. Il controllo era nato per le schede a colonna singola e continua a segnalare la diversa altezza delle due colonne. Non sono state indebolite le sue regole.
- Review indipendente dell’integrazione: nessun difetto azionabile trovato nei file esaminati.

Registri, manifesti e schermate completi si trovano in `.arena/`. La verifica visiva delle altre pagine dopo un loro futuro rifacimento resta da eseguire.
