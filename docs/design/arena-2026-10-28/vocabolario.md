# Arena: vocabolario

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# Vocabolario: raccomandazione editoriale

## Domanda e risposta d’apertura

La domanda generale è «Che cosa vuol dire?», ma la risposta dipende dalla parola cercata: non esiste una cifra unica né una definizione universale da mettere in testa. Chi arriva da un link deve vedere subito la voce richiesta e la sua definizione; per esempio, «Accertato» significa che lo Stato ha stabilito una somma dovuta, da chi e per quanto: è un diritto a incassare maturato nell’anno, non l’incasso stesso (`src/site/vocabolario.ts`, voce Accertato). Evidenziare la parola bersaglio. Per chi esplora, mostrare poi un indice A–Z compatto. Nessuna barra: la pagina risponde con definizioni, non con una statistica.

La diagnosi riporta che oggi la prima definizione appare a circa 1.147 px su mobile; misura e riduzione dell’indice restano da verificare, non sono risultati di questa proposta (`proposte/vocabolario/vocabolario-diagnosi.md`, “Numeri della pagina com’è”).

## Filo di lettura: quattro domande e risposte

1. **Che cosa vuol dire «accertato»?** La definizione esistente: il primo passo di un’entrata, il diritto a incassare maturato nell’anno, non ancora l’incasso (`src/site/vocabolario.ts`, Accertato). Nessun grafico; periodo e fonte sono quelli della voce e del suo riferimento RGS. Da qui: «Che cosa succede dopo che la somma è accertata?»
2. **Che cosa succede dopo?** «Riscosso» è la somma incassata davvero; «versato» è il denaro riscosso arrivato in Tesoreria. Sono fasi distinte, e ciò che resta da riscuotere non è automaticamente evasione (`src/site/vocabolario.ts`, Riscosso e Versato). Presentarle come sequenza testuale, non grafico: i valori e il periodo di un esempio numerico non sono verificati. Da qui: «Come si distingue una fase della spesa?»
3. **Impegno e pagato sono la stessa cosa?** No: l’impegno è l’obbligo di pagare entro l’autorizzazione; pagato indica denaro uscito, con i pagamenti sui residui indicati a parte (`src/site/vocabolario.ts`, Impegno e Pagato). Sequenza testuale; non trasformare autorizzato in pagato. Da qui: «Chi stabilisce questi significati e quali numeri calcola il portale?»
4. **Da dove vengono definizioni ed esempi?** Le definizioni sono scritte dal portale in parole semplici, secondo l’uso delle fonti; la nota metodologica già elenca RGS, Eurostat, ISTAT, Banca d’Italia e altri editori e collega le singole voci (`public/vocabolario.html`, “Da dove vengono le definizioni”). Conservare nota, fonti e download accessibili. Nessun grafico.

La storia temporale qui non ha un ruolo autonomo: la pagina di riferimento non offre una serie da raccontare. Confronti e distribuzioni si spiegano nelle pagine tematiche; i numeri degli esempi citati dalla diagnosi non provano da soli una serie storica, né sono snapshot verificati. Non inventare una storia da un anno.

## Modifiche testuali precise

- In «Mediana», sostituire «famiglia di mezzo» con «famiglia a metà classifica», come richiesto dalla review (`proposte/_altre/testi-e-contenuti.md`, /vocabolario). Applicare la stessa scelta all’esempio.
- Correggere «Non cambia se i più ricchi diventano ancora più ricchi» in: «Se aumentano solo i patrimoni sopra il valore centrale, la mediana non cambia; può cambiare se cambia il valore centrale» (`src/site/vocabolario.ts`, Mediana). Allineare la traduzione inglese con lo stesso significato; la stringa inglese corrente non è fornita ed è da verificare.
- Nell’apertura eliminare la promessa degli esempi «da toccare»; spiegare in breve che le definizioni sono redatte dal portale seguendo fonti ufficiali. La testata «Fonte: MEF» è incompleta rispetto alle sette fonti: usare «Fonti ufficiali» e lasciare i riferimenti specifici accanto alla metodologia e alle voci.

## Riutilizzo, conflitti, ordine e verifica

Riutilizzare definizioni, nomi ufficiali, link contestuali, ancore e nota metodologica già presenti in `src/site/vocabolario.ts` e `public/vocabolario.html`. Gli accorpamenti di voci restano una proposta: prima di applicarli, censire tutti i rimandi in entrata documentati nella diagnosi (17 chiamate `glossaryLink` e link statici), poi verificare per ciascuno destinazione esatta, ancoraggio ed evidenziazione `is-target`; conservare i vecchi ID o alias. Se la prova fallisce, mantenere voci separate. Le due righe «Con i numeri» della diagnosi richiedono dati, periodo, unità e attribuzione verificati negli snapshot; attualmente sono non verificati.

Ordine minimo: correggere la definizione e l’esempio di mediana in IT/EN; definire l’apertura con precedenza alla voce bersaglio; compattare l’indice; soltanto dopo la verifica completa dei rimandi, valutare gli accorpamenti; controllare infine fonti ed eventuali esempi numerici.

Prima di dichiarare finita qualsiasi modifica UI, verificare italiano e inglese, temi chiaro e scuro, viewport 390/820/1280; controllare che i link diretti mostrino la definizione bersaglio, che ogni rimando atterri ed evidenzi la parola corretta e che fonti e download restino accessibili. Nessun test è stato rieseguito: è una raccomandazione, non una modifica approvata o un esito di validazione.
