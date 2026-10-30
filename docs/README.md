# Documentazione: quale fonte usare

Questa mappa distingue le regole adottate, la descrizione del sito e le prove storiche. La ricognizione del 30 ottobre 2026 riguarda il codice della PR 70 al commit `3093f16c`; non attesta il merge o il rilascio in produzione.

## Regole e descrizione corrente

| Documento | A cosa serve |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | Principi editoriali, dati, accessibilità e vincoli del repository per tutti gli agenti |
| [CLAUDE.md](../CLAUDE.md) | Mappa tecnica, comandi e architettura; [GEMINI.md](../GEMINI.md) rimanda alle stesse istruzioni |
| [Skill locali](../.claude/skills/) | Procedure per tipo di lavoro; [preparing-a-merge](../.claude/skills/preparing-a-merge/SKILL.md) prima di aprire, aggiornare o unire una PR |
| [README](../README.md) e [analyses.md](../analyses.md) | Fonti, metodo, limiti e analisi offerte dal sito |
| [Elenco delle parole](testi-e-contenuti.md#elenco-delle-parole) | Lessico corrente; il resto del documento è la revisione datata del 28 ottobre |
| [Comportamento atteso](comportamento-atteso.md) | Comportamenti e interazioni da preservare, con i rispettivi controlli |
| [Catalogo dati](catalogo-dati.md) | Provenienza e perimetro delle fonti |
| [Consegna editoriale accettata](design/developer-handoff/README.md) | Intento del ridisegno A2; [stato di integrazione](design/developer-handoff/stato.md) per le decisioni già attuate dalla PR 70 |

Le indicazioni più recenti del proprietario prevalgono. I documenti correnti spiegano il codice: se divergono, verificare sorgenti, snapshot e test e dichiarare la discrepanza. Non ricostruire il prodotto da un vecchio piano né considerare un'aspettativa obsoleta del test una nuova decisione editoriale. Numeri e periodi dipendono dagli snapshot; i valori citati nei documenti datati restano esempi di quella fotografia.

## Riferimenti e archivio

- [Storia e focus](storia-e-focus.md) e [revisione dei testi](testi-e-contenuti.md): ricognizioni datate; le descrizioni precedenti ad A2 non sono il comportamento corrente.
- [Programma originario](../program.md): intenzione iniziale, con stato storico dichiarato. [Domande aperte](../questions.md): ricerca futura distinta dalle risposte già offerte.

- [Design system .italia](design-system-italia.md): riferimento esterno e adozione documentata alla data indicata; non impone da solo nuove regole al portale.
- [Audit Apple HIG](apple-hig.md): decisioni e osservazioni del 22 ottobre, con il perimetro dell'audit; non un censimento aggiornato dei moduli.
- [Arena del 28 ottobre](design/arena-2026-10-28/index.md): raccomandazioni e verifica storica, precedenti ai commenti e alla consegna accettata.
- [Mockup A2](../mockups/arena-a2/README.md): prototipo rivisto il 29 ottobre, commenti, fonti e tornei conservati. Il codice della galleria e i suoi dati congelati non sono la produzione.
- [Piani, specifiche e revisioni](superpowers/README.md): documenti datati, con lo stato e l'ambito delle evidenze. Le prove di una revisione non attestano esecuzioni su commit successivi.

I rapporti originali, i prompt e le evidenze si conservano per capire le decisioni. Un imperativo in un task archiviato descrive quel lavoro passato, non autorizza nuove modifiche, pubblicazioni o merge. I percorsi temporanei o di un'altra macchina nei rapporti sono riferimenti di provenienza e possono non essere disponibili in un nuovo checkout.
