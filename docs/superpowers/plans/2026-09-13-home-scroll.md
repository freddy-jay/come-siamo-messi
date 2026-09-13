# Home a scorrimento verticale

La richiesta approvata è una home con quattro grandi sezioni consecutive,
ognuna con domanda, risposta, grafico modificabile, fonte e accesso alla pillola
o ai dati completi. Lo scorrimento resta nativo. Nessun avanzamento automatico.
Il catalogo completo resta raggiungibile dal selettore persistente della vista.

Ultima correzione dell’utente: i 100 cubetti della ricchezza rappresentano il
100% del patrimonio, non 100 famiglie. La quota posseduta dal gruppo selezionato
determina il riempimento, compresa la parte frazionaria dell’ultimo cubetto.
Il gruppo iniziale è la metà meno ricca; i mancanti non diventano zeri.

Astra 6 mantiene progettazione, didattica, logica e verifica. Luna può scrivere
CSS, markup e traduzioni seguendo il contratto stabilito. Si continua nel worktree e sul
branch della PR #25; dati già risincronizzati oggi, nessun nuovo sync necessario.

- [x] Modelli e regressioni: cubetti percentuali, confronto con dieci anni
  prima solo quando pubblicato, scale identiche passando fra periodi. File:
  `src/site/learning/home-insights.ts`, `test/home-insights.test.ts`.
- [x] Home IT/EN: sezioni ancorate, grafici ampi, controlli con focus stabile,
  barra Storie/Tutti i dati, navigazione indietro e collegamenti diretti.
  File: `home.ts`, `home-visuals.ts`, `public/index.html`, clone EN, `home.css`.
- [x] Traduzioni e contratti: chiavi italiane, traduzioni EN, `docs/learning.md`,
  cache uniforme. Nessuna dipendenza o modifica alle pillole esistenti.
- [x] Verifica locale: `npm run check`, `npm run build`, browser 390/820/1280 in IT/EN
  e nei due temi; quote 7,3/60,4, selettori temporali, mancanti, percorso dati,
  link delle pillole e history.
- Consegna: push e controlli CI/Vercel sulla PR #25. Lo stato del commit corrente resta consultabile nella PR.

## Risultati osservati

- `npm run check` passa con 191 test; `npm run build` pubblica 117 asset.
- Regressione dell'asse temporale osservata rossa prima della correzione:
  il confronto storico accorciava l'asse, cambiando la pendenza apparente.
  Ora conserva anni, scala verticale e spazi vuoti dopo il periodo scelto.
- Browser: home IT/EN a 390, 820 e 1280 px nei temi chiaro e scuro.
  Nessun overflow orizzontale; selettori con altezza di almeno 44 px.
  Verificati i grafici di debito, crescita e tasse, e il contrasto dei cubetti.
- 100 celle: 7 intere più il 30% dell'ottava per il 7,3%;
  60 intere più il 40% della successiva per il 60,4%.
- I pulsanti 2015, 2016-Q2 e 2014 aggiornano i rispettivi confronti
  conservando il focus. Gli assi rimangono fissi.
- `Tutti i dati` nasconde le storie e porta al catalogo. Testati ingresso
  diretto EN, link con `vista=dati` e ritorno indietro.
- In un proxy locale separato: errore HTTP 503 della sola ricchezza,
  poi quota nulla. I tre altri grafici restano disponibili; il mancante
  resta “Non pubblicato”. Nessuno snapshot del repository modificato.
- Durante la verifica corretti un uso di API non previsto dal target
  TypeScript, due callback non conformi al lint e la formattazione.
  L'ultima esecuzione completa è verde; nessun errore aperto.
- Asset aggiornati a `?v=202`. La ricerca editoriale è in
  `docs/research/2026-09-13-domande-e-paure.md`: circa 5.300 parole,
  17 riferimenti numerati e 12 discussioni registrate con limiti di accesso.
  I tre storyboard proposti non sono ancora lezioni implementate.