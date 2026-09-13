# Pillole che insegnano a ragionare

## Decisione approvata

Le 13 pillole diventano letture complete, scorribili e consultabili in qualsiasi ordine. Il primo dato ufficiale resta visibile prima dei controlli. La lettura non richiede risposte e non assegna punti o completamenti. Il percorso dati e gli URL esistenti restano disponibili.

Ogni pillola insegna una capacità esplicita. Un primo caso facoltativo fa emergere un ragionamento; una seconda situazione, diversa, invita ad applicarlo. Ogni alternativa ha una spiegazione propria. Si può leggere il ragionamento senza rispondere. Numeri inventati, elaborazioni e osservazioni ufficiali restano distinti. Il progetto didattico e tutti i casi sono scritti dal modello principale Astra 6; gli agenti Luna possono eseguire soltanto incarichi circoscritti di stile e traduzione.

Riferimenti: `docs/research/2026-09-13-paure-governo-competenze-scuola.md`, `docs/learning.md`. La ricerca su recupero e trasferimento sostiene la scelta di richiamare e applicare una spiegazione, non garantisce l'efficacia di questo sito: Karpicke e Blunt (2011), DOI 10.1126/science.1199327; Butler (2010), DOI 10.1037/a0019902.

## Contratti e lavoro

1. Aggiungere `src/site/learning/guides.ts`: guida esaustiva per `CourseId`, obiettivo, contesto, due casi con alternative e feedback specifici, regola riutilizzabile e domanda da ricordare. Nessun dato italiano duplicato nelle guide.
2. Aggiungere `src/site/learning/practice.ts`: tipi e rendering dei casi, funzione pura per valutare una scelta valida. Risposte sconosciute non diventano corrette. Nessun punteggio, persistenza, evento analitico o promemoria automatico.
3. Aggiornare `reader.ts`: tutte le sezioni nel DOM e visibili; intestazioni e select con id univoci. Cambiare un confronto aggiorna solo il suo dato, grafico e nota. Rispondere aggiorna solo il feedback del caso. `passo` scorre alla sezione; `vista=dati`, lingua e cronologia mantengono il contratto precedente.
4. Aggiornare `public/learning.css` per lettura lunga, indice, casi e feedback, temi e 390/820/1280 px. Rendere i cubetti della ricchezza proporzionali alla quota di patrimonio, non al numero di famiglie.
5. Tradurre tutte le nuove stringhe in `src/site/i18n/en.ts`, aggiungere gli asset a manifest e allowlist Vercel, aggiornare `?v=`, documentazione e presentazione del catalogo dove necessario.
6. Verificare: test della selezione e dei casi incompleti prima dell'implementazione; test esistenti delle fonti e della navigazione; `npm run check`, build di distribuzione e browser. Controllare tutte le pillole, accesso dati senza esercizi, cambi di confronto senza perdita di risposte, link diretti e cronologia. Ispezionare IT/EN e due temi alle tre larghezze. Aggiornare il branch e la PR #25 già autorizzati, senza merge.

## Limiti intenzionali

Questa modifica usa gli snapshot esistenti. Non inventa previsioni pensionistiche, rischi di default o graduatorie di qualità dei servizi a partire dalla sola spesa. I casi didattici mostrano meccanismi sotto ipotesi esplicite. Una risposta corretta, da sola, non dimostra apprendimento duraturo. Nessuna metrica di completamento è presentata come prova di comprensione.
