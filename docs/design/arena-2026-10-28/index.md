# Storie delle pagine: confronto Arena del 28 ottobre 2026

> **Archivio del 28 ottobre 2026.** Stati, proposte e risultati qui sotto si riferiscono a quella fase, precedente ai 29 commenti del proprietario e alla PR 70. Per la direzione accettata leggere il [developer handoff](../developer-handoff/README.md), per ciò che è già integrato il suo [stato](../developer-handoff/stato.md). I rapporti delle singole pagine di questa cartella sono raccomandazioni storiche, non istruzioni correnti.

**[Domande, sequenze proposte e mockup](outcomes.md)**: il quadro leggibile degli esiti, con le correzioni editoriali rispetto ai vincitori e lo stato reale dei disegni. I mockup precedenti non sono nuovi elaborati prodotti dall’Arena.

Obiettivo: un fatto iniziale comprensibile, poi le domande che quel fatto suscita. Il grafico risponde alla domanda: confronti, composizione e distribuzione, andamento storico quando la serie esiste. Le barre non sono un obbligo del modello A2.

Esecuzione: `gpt-6-luna`, ragionamento `low`, due concorrenti per pagina, sette chiamate previste per torneo. Tutti i ruoli usano lo stesso modello; nessuna promozione automatica. Processi in sola lettura, al massimo tre attivi.

La home A2 e la revisione dei testi sono state integrate nel worktree `codex/editorial-storylines`. Le altre raccomandazioni delle arene restano indicazioni per le successive pagine. Queste sono raccomandazioni da controllare contro snapshot e fonti prima di applicarle. I numeri dei mockup non sono dati aggiornati verificati. I rami di lavoro esistenti restano dipendenze da revisionare.

| Pagina | Stato | Chiamate | Raccomandazione |
| --- | --- | ---: | --- |
| [home](home.md) | complete | 7 | a002 supera i punti deboli emersi aggiungendo l’apertura A2 completa, dati sincronizzati allo snapshot e decisioni operative per Sankey e distribuzione redditi. |
| [debito-pubblico](debito-pubblico.md) | complete | 7 | a002 fornisce un filo implementabile anche prima dell’integrazione D41PAY, chiarisce la diversa risposta della storia in euro e specifica il controllo di rivalutazione; a001 lascia questi punti irrisolti nella soluzione rivista. |
| [crescita](crescita.md) | complete | 7 | A001 offre un percorso di merge più operativo: mette esplicitamente #64 e i componenti condivisi prima del lavoro isolato, mentre A002 non chiarisce che la crescita resta bloccata fino a quelle dipendenze. |
| [previsto-e-speso](previsto-e-speso.md) | complete | 7 | a002 wins 92–78 by resolving the sequence and explicitly ordering review of the named dependencies; a001 leaves its merge dependencies unspecified. |
| [lavoro](lavoro.md) | complete | 7 | A002 is more actionable: it defines what to do when periods or sex-series evidence are missing and names the proposed data and chart dependencies. |
| [pressione-fiscale](pressione-fiscale.md) | complete | 7 | A002 rende esplicite le regole per rango e valori mancanti e offre un percorso verificabile per ogni risposta, mentre A001 lascia più dettagli del filo da confermare sullo snapshot. |
| [disuguaglianza](disuguaglianza.md) | complete | 7 | A002 copre meglio i vincoli editoriali e rende espliciti riuso e dipendenze, mantenendo concrete le quattro domande e marcando i dati non verificati. |
| [pensioni](pensioni.md) | complete | 7 | A001 resolves its opening’s source comparability conditionally and supplies the required merge sequence, while A002 still equates two unverified snapshot measures and omits a real merge order. |
| [ricchezza](ricchezza.md) | complete | 7 | a002 meglio precisa le domande che riprendono le risposte e risolve esplicitamente il destino della scheda sulla distanza; entrambe restano proposte da verificare, ma a001 lascia quel conflitto irrisolto. |
| [redditi](redditi.md) | complete | 7 | a002 integra le correzioni con una destinazione esplicita per dati e metodo e rende implementabili transizioni e conteggio 1–4, mantenendo i numeri come non verificati. |
| [europa](europa.md) | complete | 7 | a002 wins by fixing all three attacks with concrete accessibility checks, an explicit transition from the third question, and the English “stand” to “rank” correction. |
| [le-mie-tasse](le-mie-tasse.md) | complete | 7 | a001 esplicita meglio le etichette delle barre e l’accessibilità dei nomi ufficiali, correggendo i principali punti sollevati nell’attacco di a002. |
| [regioni](regioni.md) | complete | 7 | a001 prevale perché recepisce esplicitamente i cinque attacchi e distingue unità, coperture e dati verificati con più precisione, mentre a002 lascia irrisolti i principali collegamenti fra apertura, misure e storia. |
| [in-un-grafico](in-un-grafico.md) | complete | 7 | a002 better preserves the requested page-level storyline while gating unsupported comparisons and specifying copy edits, reuse, integration order, and validation. |
| [vocabolario](vocabolario.md) | complete | 7 | A002 fixes its major attacks with a grounded opening definition, a genuinely connected question thread, corrected median wording, and required link-target checks; A001 leaves the median’s absolute claim and English alignment unresolved. |
| [catalogo](catalogo.md) | complete | 7 | A parità di punteggio, a002 rende più espliciti fonte e periodo per le risposte, inclusa la data dello snapshot, mentre a001 lascia quei riferimenti meno definiti. |

Manifesto e registri completi: `.arena/page-manifest.json` e `.arena/pages/<pagina>/`. La home è stata il test pilota; il lotto successivo comprende le altre 15 pagine elencate in `proposte/index.html`.

[Verifiche e stato dell’integrazione](verification.md)
