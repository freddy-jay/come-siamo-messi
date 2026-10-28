# Arena: pressione-fiscale

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# /pressione-fiscale — raccomandazione editoriale

**Domanda e apertura.** «Quanto pesano tasse e contributi sul PIL?» Rispondere con due valori Eurostat dello stesso ultimo anno disponibile per Italia e UE-27; mostrare due barre sulla stessa scala da zero. Il piano propone 2025: Italia 42,9%, UE-27 40,5%, ma il dato e l’aggiornamento dello snapshot vanno verificati prima dell’uso. Se il 2025 comune non è confermato, usare l’ultimo anno comune effettivamente presente; se manca un valore, non sostituirlo con zero e non confrontare anni diversi. Eventuale differenza in punti: calcolo del portale, etichettato. Spiegare che la pressione fiscale è il totale di tasse e contributi diviso per il PIL.

## Filo delle domande

1. **Quanto pesano tasse e contributi sul PIL?** La risposta è il livello più recente comune verificato, con Italia e UE-27. Fonte: Eurostat, `gov_10a_taxag`, serie annuale dal 1995 secondo la diagnosi; data e copertura dello snapshot corrente da verificare. Barre nominate su scala comune; UE-27 è un aggregato, non la media aritmetica dei paesi. Il confronto apre la domanda sulla persistenza nel tempo.

2. **È sempre stata sopra l’UE-27?** Il piano propone «ogni anno dal 2006», con 39,9% contro 39,8% nel 2006; la diagnosi attesta la stessa sequenza sulla propria base dati. Ricalcolare intervallo e frase sui dati effettivi: se confermati, linea annuale Italia e UE-27 dal 1995 all’ultimo anno comune, altrimenti dichiarare l’intervallo realmente coperto e non affermare continuità oltre i dati. Evidenziare minimo/massimo solo se calcolati dal codice. Questa è la vista storica, non una spiegazione causale; conduce al confronto tra paesi.

3. **E negli altri paesi?** Rango calcolato dal portale solo per un anno in cui sono presenti i valori di tutti i 27 Stati; altrimenti niente «su 27»: indicare copertura effettiva e valori mancanti come «n.d.», mai zero, oppure scegliere un anno completo. Il piano propone Italia quinta nel 2025, da verificare sullo snapshot; se non confermato, usare l’ultimo anno completo e ricalcolare. Barre dei cinque valori più alti, Italia evidenziata, riferimento UE-27 e omissioni dichiarate; tabella accessibile con tutti i paesi. Spiegare che rango e ordine non misurano quale paese sia “migliore”. Dalla posizione si passa al selettore di governo.

4. **E con questo governo?** Mostrare livelli Eurostat all’inizio e alla fine del periodo selezionato, con anno e convenzione di attribuzione del portale espliciti. Per Meloni il piano propone 41,6% nel 2022 e 42,9% nel 2025: verificare entrambi sullo snapshot e applicare la convenzione documentata; se non confermati, usare gli estremi verificati del governo selezionato o indicare che il confronto non è disponibile. Due barre su scala comune zero–50; nessun giudizio causale o differenza in grande evidenza. La storia contestualizza, ma non dimostra effetti del governo.

## Forma, copy e riuso

La storia arriva al secondo quesito, prima della classifica; le barre iniziali confrontano due livelli omogenei, la classifica mostra la distribuzione tra paesi. Non forzare una distribuzione della composizione delle entrate: richiede campi e sincronizzazione non documentati. Non chiamare storico un dato singolo.

Applicare il copy esatto in `proposte/_altre/testi-e-contenuti.md`, sezione “/crescita e /pressione-fiscale”: «Nello stesso periodo la media UE-27 è cresciuta del 4,1%» → «Nello stesso periodo il PIL dell’UE-27 è cresciuto del 4,1%»; nelle descrizioni IT/EN, «contro la media UE-27» → «contro l’UE-27». Conservare «Di quanto è cambiata la pressione fiscale con questo governo?» accanto al selettore «Governo».

Riutilizzare lo scheletro A2 approvato (risposta disegnata, domande numerate, testo a sinistra e grafico a destra, dettagli/metodo/tabelle/download accessibili; `proposte/template-a2.md`). Scheda scura facoltativa, massimo una, con estremi o inizio della sequenza sopra UE calcolati dal codice e senza cause.

## Stato, merge e verifica

La diagnosi riporta UE-27 2024 al 40,0% e assenza del dato UE-27 2025; il piano successivo afferma 40,5% nel 2025 e copertura completa: aggiornamento e rango restano da verificare. La pagina renderizzata mostra ancora una sola scheda basata sul 2024 (`public/pressione-fiscale.html`). Piano e componenti condivisi sono dipendenze, non lavoro integrato; la raccomandazione è proposta editoriale.

Ordine minimo: verificare snapshot e disponibilità dei componenti A2; definire copy, apertura e regole dei mancanti; implementare storia, classifica e infine confronto per governo, mantenendo distinti i cambi dati e le dipendenze in corso. Prima di dichiarare finita la UI, verificare 390/820/1280, chiaro/scuro e IT/EN, coerenza di grafici, testi, tabella, fonte e calcoli. Nessuna verifica è dichiarata eseguita.
