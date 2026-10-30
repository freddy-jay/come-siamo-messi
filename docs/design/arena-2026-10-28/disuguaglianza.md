# Arena: disuguaglianza

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# /disuguaglianza — raccomandazione editoriale

## Domanda e risposta d’apertura

**Domanda:** «Quanto è diseguale l’Italia?» (diagnosi, “Il messaggio unico”; titolo già in NAV_LINKS secondo la diagnosi).

Proposta: risposta grande **«5,1 volte»**, con la frase: «Nel 2025, il reddito complessivo del 20% più ricco della popolazione è 5,1 volte quello complessivo del 20% più povero. Nell’UE-27: 4,6 volte». Indicare accanto alla risposta «redditi del 2024». Nell’apertura, barre nominate «Italia» e «UE-27», stessa scala e periodo, come prescrive il template A2. I valori 5,13 e 4,62 citati per Eurostat `ilc_di11` sono esempi della diagnosi, non snapshot qui verificati: testo e barre restano proposte finché serie, periodo e metadati non sono controllati. Se non si confermano, non pubblicarli né sostituire il Gini attuale.

## Filo delle domande

1. **«È sempre stato così?»** Linea S80/S20 italiana dal 2004; UE-27 dal 2010, con tratto e legenda che rendano chiaro l’inizio diverso. Risponde mostrando l’evoluzione, con scelta dell’anno e «Confronta due anni». La diagnosi riporta massimo 6,27 nel 2016 e 5,13 nel 2025, ma punti e serie sono da verificare nello snapshot. Transizione: la linea dà il rapporto; la prossima domanda mostra come si distribuisce il reddito.

2. **«Su 100 euro di reddito, quanti vanno a ciascun quinto?»** Cinque barre, una per quinto, su scala 0–100: distribuzione, non conteggio di persone. `ilc_di01`; la diagnosi cita Italia 2025: 7,5 al quinto più povero e 38,7 al più ricco, entrambi da verificare. Se confermata, una nota metodologica spiega che S80/S20 usa quote non arrotondate: dividere 38,7 per 7,5 può dare un rapporto diverso dal valore pubblicato. Transizione: le quote rispondono a chi riceve il reddito; poi si passa a quante persone stanno sotto una soglia relativa.

3. **«Quante persone su 100 sono a rischio di povertà?»** Applicare il testo corretto in `proposte/_altre/testi-e-contenuti.md`, `/disuguaglianza`: il dato è una percentuale, non un numero di persone. Proporre linea storica per Italia dal 2004 e UE-27 dal 2013, con anni selezionabili e confronto; la serie e i periodi vanno confermati. La diagnosi cita 18,6% per indagine 2025, redditi 2024, da verificare su `ilc_li02`. Se confermata, didascalia: soglia annua netta di 13.237 € per una persona sola; soglia per coppia con due figli nei dettagli (`ilc_li01`). Spiegare la natura relativa dell’indicatore: reddito sotto il 60% della mediana nazionale, non misura diretta del tenore di vita. Transizione: «E rispetto agli altri paesi UE?»

4. **«Dove sta l’Italia fra i 27 Stati UE?»** Barre ordinate per S80/S20 dello stesso anno, con tabella completa accessibile e riga UE-27. La diagnosi riporta Italia sesta nel 2025, ma posizione e dataset `ilc_di11` sono da verificare; se confermati, scrivere «6ª su 27, calcolo del portale», esplicitando la regola per le parità e non chiamando “peggiore” il valore più alto. Le note Eurostat possono stare nei dettagli, restando accessibili. La classifica chiude il confronto iniziato nell’apertura.

## Ruolo dei grafici, testi e riuso

La linea serve alla domanda sul cambiamento nel tempo; il confronto Italia/UE-27 risponde alla domanda iniziale; le cinque barre mostrano una distribuzione. Non sostituire storia documentata con una singola fotografia né aggiungere linee solo per varietà. La diagnosi segnala anche problemi visivi da ricontrollare: tratteggio UE-27 poco leggibile nel tema scuro ed etichette sovrapposte a 1280. Il chart review giudica appropriate le linee temporali e le barre con etichette dirette; tabelle complete restano disponibili.

Riutilizzare come specifica il template A2 approvato (`proposte/template-a2.md`): risposta disegnata, domande numerate, affiancamento risposta-grafico su desktop e colonna singola su telefono, dettagli e strumenti esistenti. È una dipendenza progettuale, non prova di componenti implementati o verificati; l’A2 della home va revisionato prima del riuso. Conservare fonte, metodo, tabelle, anni e download. Non confondere Gini e S80/S20: misurano aspetti diversi. Decidere prima dell’implementazione se mantenere il Gini nei dettagli e quanti decimali mostrare; non mescolare precisioni senza motivazione.

## Ordine minimo e validazione

1. Verificare snapshot, periodi, definizioni e disponibilità delle serie `ilc_di11`, `ilc_di01`, `ilc_li02` e `ilc_li01`; confermare le cifre d’esempio e la regola di classifica. Evidenza non presente nei record: **non verificata**.
2. Confermare indicatore d’apertura, arrotondamenti e testo italiano/inglese; solo allora progettare sync, tipi, modello e contenuti, preservando fonte, metodo, tabella e dati scaricabili.
3. Integrare i componenti condivisi dopo revisione della home e delle dipendenze; non dichiarare test o integrazione già eseguiti.
4. Prima di chiamare finita qualsiasi modifica UI, validare a 390/820/1280, temi chiaro/scuro e lingue IT/EN; controllare contrasto, etichette, dati mancanti (che non equivalgono a zero), accessibilità e tabelle. In questa revisione non sono state eseguite verifiche.
