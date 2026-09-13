# Verifica della lettura guidata

Verifica eseguita il 13 settembre 2026 nel worktree `preview-worktree`, branch
`codex/dual-path-mockup-preview`, prima dell’aggiornamento della PR #25.

## Controlli locali

- `npm run check`: verde, 194 test, nessun test saltato. Include build,
  typecheck, lint, formattazione, controllo delle scappatoie dai tipi e suite completa.
- `npm run build`: distribuzione con 119 asset; `guides.js` e `practice.js`
  inclusi nel manifest e nell’allowlist Vercel.
- Il nuovo test dei feedback è stato osservato fallire prima dell’implementazione
  e passare dopo. Copre scelta supportata, errore specifico, id sconosciuti e
  risposte appartenenti ad altri casi. I 26 casi hanno identificativi distinti
  e una sola alternativa supportata.
- La copertura i18n controlla chiavi, segnaposto e stringhe obsolete. Le nuove
  traduzioni sono state riscritte come frasi complete dopo aver scartato una
  prima esecuzione meccanica inadeguata.

## Browser locale

Matrice di 156 aperture: 13 pillole × italiano/inglese × chiaro/scuro ×
390/820/1280 px. In ogni apertura sono state controllate sezioni tutte visibili,
due casi presenti, assenza di overflow e di elementi di testo o controlli fuori
dalla pagina, target dei casi di almeno 44 px. Nessuna anomalia nella matrice.

Ispezionate immagini del primo schermo e dei casi nelle tre larghezze e nei due
temi, con esempi in entrambe le lingue: ricchezza, fonti, pensioni, debito, Europa,
conti, lavoro, redditi e crescita. Controllati spaziatura, testo, focus, feedback
e comportamento dell’indice laterale/richiudibile.

Verifiche funzionali:

- Tutte le 26 destinazioni dirette `?vista=dati` (13 temi × due lingue) arrivano
  allo stato `loaded` senza mostrare la lettura o richiedere esercizi.
- Risposta da riconsiderare e risposta supportata: spiegazioni differenti.
- Cambiare risposta elimina il feedback precedente, senza spostare il focus.
- «Leggi la spiegazione» funziona senza selezionare una risposta e produce
  l’esito interno `revealed`, non `supported`.
- Un cambio d’anno conserva le risposte e il confronto degli altri grafici.
- Apertura dati e indietro del browser conservano radio, feedback e anno scelto.
- `?passo=pil` scorre e porta il focus al titolo della sezione debito/PIL;
  il collegamento ai dati conserva il passo anche per una nuova scheda.
- Le griglie della ricchezza del 2025 sommano riempimenti di 60,6 / 32,1 / 7,3
  cubetti, coerenti con le percentuali mostrate, compresi i decimali.
- Nessun errore console osservato nella verifica finale delle 26 viste dati.

La verifica tecnica non dimostra apprendimento duraturo. Non sono stati aggiunti
punteggi, telemetria sulle risposte, promemoria automatici o previsioni sull’Italia.
