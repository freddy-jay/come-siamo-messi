# Piani e revisioni: archivio delle verifiche

Questi documenti conservano decisioni, piani e risultati alla data riportata nel nome. Non sono una coda di istruzioni da rieseguire né certificano lo stato di un commit successivo. Per le regole correnti partire dall'[indice della documentazione](../README.md); per il ridisegno accettato dalla [consegna editoriale](../design/developer-handoff/README.md) e dal suo [stato di integrazione](../design/developer-handoff/stato.md).

| Documento | Stato e ambito |
| --- | --- |
| [Specifica strict typing](specs/2026-09-07-strict-typing-design.md) | Decisioni originarie di settembre; vincoli correnti in AGENTS/CLAUDE e lint, non nei percorsi o conteggi storici |
| [Piano TypeScript](plans/2026-09-07-strict-typescript.md) | Sequenza storica della migrazione; non riavviare la migrazione dalle sue caselle |
| [Piano tema scuro](plans/2026-09-08-tema-scuro.md) | Progetto storico dei temi; token attuali in `public/styles.css` e `src/site/theme.ts` |
| [Piano design system .italia](plans/2026-09-08-design-system-italia.md) | Decisioni, misure e inventari di settembre; non un censimento corrente dei componenti |
| [Critica di design](reviews/2026-09-07-critica-design.md) | Rilievi della versione esaminata il 7 settembre, da verificare sul codice prima di applicarli oggi |
| [Stato delle correzioni](reviews/2026-09-07-stato-correzioni.md) | Consuntivo relativo a quella critica; non prova delle pagine ridisegnate in ottobre |
| [Piano di completamento PR 70](plans/2026-10-29-finish-pr70.md) | Piano e caselle della lavorazione del 29–30 ottobre; stato di CI e autorizzazioni riferito a quel lavoro |
| [Arena su tutte le pagine](reviews/2026-10-30-arena-all-pages.md) | Rapporto originale conservato integralmente; giudica il campione congelato, non le correzioni successive |
| [Verifica tecnica PR 70](reviews/2026-10-30-pr70-verifica.md) | Riconcilia i rilievi confermati e le prove raccolte sui due batch; non attesta un nuovo test, un merge o una verifica online successiva |

I riferimenti a `/private/tmp/`, percorsi personali, schermate e registri locali indicano dove furono raccolte le prove. Non tutti questi file sono versionati o disponibili in un altro checkout. Un risultato locale, un'anteprima protetta da login e un controllo CI sono evidenze diverse; i rapporti non le sostituiscono l'una all'altra.

I prompt operativi nei piani descrivono l'incarico originale. Non autorizzano a cambiare codice, usare agenti, pubblicare o unire una PR in una nuova sessione. Le indicazioni del proprietario e le istruzioni correnti determinano il nuovo lavoro.
