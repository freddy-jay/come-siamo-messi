# Tutto il sito in pillole e lezioni

Il modello approvato nel mockup diventa l'esperienza del sito intero: un ingresso
per capire e uno per vedere subito i dati, senza account, punteggi o passaggi
obbligatori. Questo lavoro estende la PR 25; il mockup resta un riferimento.

## Esperienza e copertura

La home presenta una risposta tratta dagli snapshot e il catalogo completo dei
temi, con due ingressi di pari rilievo. Ogni tema ha una pillola con almeno tre
lezioni: un fatto, il meccanismo che lo spiega e il limite da tenere presente.
Lezioni e visualizzazioni sono scritte per quel tema, non ricavate tagliando una
pagina lunga in tre pezzi. Ogni percorso contiene confronti che il lettore può
cambiare, indice libero, avanti/indietro, fonti e accesso immediato ai dati.

La copertura comprende conti dello Stato, previsto e speso, debito, pensioni,
regioni, Europa, lavoro, crescita, pressione fiscale, le mie tasse, redditi,
ricchezza e catalogo delle fonti. Il catalogo dei dati rimane consultabile e
scaricabile. Gli indirizzi esistenti restano validi; i conti oggi nella home
avranno anche l'indirizzo /conti. I vecchi ancoraggi della home porteranno alla
sezione corrispondente dei conti.

Per ogni tema l'indirizzo normale apre la pillola, ?vista=dati apre i grafici e
gli strumenti completi. Il passo della pillola è condivisibile nell'indirizzo.
Indietro/avanti del browser, lingua e tema mantengono una navigazione coerente.
I controlli dei dati continuano a funzionare; i grafici si inizializzano quando
la vista dati è visibile, evitando contenitori nascosti di larghezza zero.

## Dati e manutenzione

Le pillole leggono gli snapshot correnti attraverso le guardie TypeScript del
sito. Nessun numero ufficiale congelato nel codice. Ogni visualizzazione espone
unità, periodo, fonte e limiti; dati mancanti restano mancanti. Stime, esempi,
quote e confronti elaborati dal portale sono espliciti. Le serie con date
diverse non vengono presentate come contemporanee.

Un modello puro descrive corsi, passi e confronti. Moduli per famiglia di fonti
producono il contenuto; un solo lettore gestisce navigazione e visualizzazioni.
NAV_LINKS continua a essere il registro della navigazione. Lo stato mutabile
vive in un contesto passato alle funzioni, non a livello di modulo.

## Vincoli e prove di completamento

- HTML statico, TypeScript stretto, un solo build, nessun nuovo framework.
- Italiano sorgente con t e traduzioni inglesi; cloni HTML IT/EN.
- Colori dai token del sito, entrambi i temi, tap target almeno 44 px.
- Nessuna perdita di tabelle, filtri, grafici, esportazioni, metodi o fonti.
- Test di navigazione, calcoli, null, copertura dei corsi e snapshot correnti.
- Manifest, esclusioni Vercel, sitemap, llms, README e analyses allineati.
- npm run check e npm run build verdi.
- Tutte le pagine provate a 390, 820 e 1280 px, IT/EN e chiaro/scuro;
  prove specifiche di interazione su lezioni e vista dati di ogni tema.
- PR aggiornata e deploy verificato nei limiti dell'accesso Vercel disponibile.

Completamento significa tutta questa copertura, non la sola presenza del lettore
condiviso o di una pillola funzionante.
