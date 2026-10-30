# Arena: ricchezza

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# /ricchezza — raccomandazione editoriale

## Domanda e apertura

**Quanto possiede una famiglia italiana?** Rispondere subito con il dato Banca d’Italia DWA: **178.262 €** di patrimonio netto mediano nel primo trimestre 2026. Significa che metà delle famiglie possiede meno e metà di più. Include immobili al valore di mercato e sottrae mutui e altri debiti. Il valore è riportato dalla diagnosi, snapshot letto il 22 ottobre 2026; riconfermarlo prima della pubblicazione.

Applicare lo scheletro A2: figura hero 178.262 € e due barre nominate, sulla stessa scala da zero: mediana 2010, 200.104 €, e mediana 2026 T1, 178.262 €. Questo dà una risposta e un confronto temporale leggibile; usare i numeri solo dopo verifica del file dati corrente. Non mostrare −21.842 € come risposta: è una sottrazione del portale e può sembrare un debito. Conservare «Come pubblicato / Rivalutato a oggi» una sola volta nell’apertura, chiarendo che l’indice ISTAT non copre il 2026 (diagnosi, dati veri e apertura; template A2).

## Filo di domande

1. **Per stare nel 10% più ricco, quanto patrimonio serve?** Risposta pubblicata: **766.481 €** (soglia p90, DWA 2026 T1 secondo la diagnosi). Mostrare quattro barre nominate, soglie p20, p50, p80 e p90, rispettivamente 26.016, 178.262, 463.431 e 766.481 €. Il campo facoltativo restituisce la fascia delimitata dalle soglie, non un percentile interpolato. Transizione: «Superata la soglia di 766.481 €, quanta ricchezza possiede quel 10%?» (diagnosi, soglie 2026 T1; wealth.ts, renderWealthPlacement).

2. **Superata la soglia di 766.481 €, quanta ricchezza possiede il 10% più ricco?** Risposta pubblicata: **60,4 € ogni 100 €** di patrimonio netto; metà meno ricca: 7,3 €. Tre barre su 100 €: metà meno ricca, 40% centrale, 10% più ricco. Il 32,3 € centrale è residuo calcolato dal portale e va etichettato così. Transizione: «E la famiglia a metà classifica possiede più o meno che nel 2010?» (diagnosi, dati veri e alternativa A; riconfermare dati e quote nello snapshot).

3. **La famiglia a metà classifica possiede più o meno che nel 2010?** Confrontare le mediane pubblicate: 200.104 € nel 2010 e 178.262 € nel 2026 T1, poi offrire la linea annuale già disponibile dal 2010 all’ultimo periodo pubblicato. Le barre rispondono al confronto; la linea mostra l’evoluzione senza ridurla ai due estremi. Tenere distinti euro dell’anno e rivalutazione: 263.425 € per il 2010 rivalutato è un valore riportato dalla diagnosi, da verificare; il 2026 non è rivalutabile con l’indice citato. Transizione: «In quali attività è investito il patrimonio delle diverse fasce?» (diagnosi, alternativa A; wealth.ts, renderWealthTotalScene).

4. **Di che cosa è fatto il patrimonio delle famiglie?** Confrontare fasce con barre al 100% per case, attività finanziarie e imprese. Sono quote delle attività, non del patrimonio netto: i debiti sono esclusi. La diagnosi riporta 74% in case nella fascia 50–60 e 31% nel 10% più ricco, da riconfermare. Affiancare o rendere disponibile la serie storica solo per gli anni effettivamente presenti; nessuna tendenza va dedotta da un solo anno. Fonte DWA; periodo iniziale non indicato nei record, da verificare (diagnosi; wealth.ts, renderWealthBandMixScene).

## Testi, conflitti e stato delle proposte

Applicare le correzioni della review: «famiglia a metà classifica» nell’apertura e nei titoli; «Patrimonio netto della famiglia a metà classifica (mediana)»; «Dove si colloca la tua famiglia?»; «Quanta ricchezza ha il 10% più ricco?»; «Di che cosa è fatta la ricchezza delle famiglie?»; «Chi guadagnerebbe se le case valessero di più?»; «Chi spende per la casa più del 40% del reddito?». Correggere le etichette delle fasce con `wealthGroupShort`, anche in inglese; spiegare Gini alla prima comparsa; precisare che l’ultimo anno può fermarsi prima del quarto trimestre (testi-e-contenuti.md; codice evidence wealth.ts).

La diagnosi raccomanda di ritirare «Quanto è lontana la cima?» perché duplica la distribuzione; non inserirla nel filo né nei dettagli. Il titolo corretto, «Quanta distanza c’è fra il 10% più ricco e la metà meno ricca?», resta correzione da applicare soltanto se la scheda verrà riproposta. Ritirare anche la simulazione dalle risposte principali; la scheda Eurostat sulla spesa abitativa è una domanda e una fonte diverse, e il trasferimento a /disuguaglianza è solo proposto. La scheda per età IBF 2022 resta separata e condizionata all’integrazione #66: fonte e mediana diverse, approvazione non verificata. Il selettore «Guarda da» su tutta la pagina confligge con i richiami numerici A2; collocarlo nella domanda personale e non alterare il filo nazionale (piano e diagnosi).

## Riuso, ordine e validazione

Riutilizzare linea annuale e tabella, confronto tra anni, rivalutazione, barre di composizione e soglie esistenti. L’implementazione A2 home sul ramo `claude/home-a2` va revisionata prima di riusare i componenti. Il lavoro pagina resta isolato; la sequenza proposta è dopo l’unione di #64 e quando i componenti condivisi sono disponibili. Il piano ricchezza è proposta, non lavoro costruito; i rami indicati sono dipendenze, non approvazioni.

Ordine minimo: riconfermare snapshot, periodi e calcoli; risolvere selettore e approvazione #66; integrare componenti condivisi dopo revisione; poi filo, testi e traduzioni. Mantenere fonti, metodo, tabelle e download accessibili. Prima di considerare conclusa una modifica UI, verificare dati e calcoli, accessibilità e contenuti IT/EN, poi le viste 390/820/1280 px in temi chiaro e scuro e in entrambe le lingue. I test non risultano rieseguiti; nessun merge è approvato.
