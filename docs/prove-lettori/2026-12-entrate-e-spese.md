# Prova con i lettori: le barre o il diagramma di flusso?

Revisione dell'anteprima del 14 dicembre 2026, punto 3: «Decide whether the budget Sankey teaches
anything extra». Questo file è il protocollo della prova. **Nessun lettore è stato ancora sentito:
la tabella dei risultati in fondo è vuota.** Finché non è piena, la home tiene le due barre (A) e il
diagramma (B) non è adottato.

Nel messaggio della revisione si parla di un test per i lettori «fornito»; nel ramo e nei file del
progetto non ce n'è uno, quindi le domande qui sotto sono scritte da questo lavoro sulle indicazioni
della revisione. Se il test fornito esiste, sostituisce la sezione «Le domande» e resta tutto il resto.

## Che cosa si confronta

La scomposizione facoltativa sotto la domanda 1 della home, «Quali entrate si sommano e come si divide
la spesa?» (`#entrate-e-spese`, `src/site/budget-flow.ts`), in due forme con le stesse cifre, le stesse
parole e la stessa frase sotto il disegno:

| Variante | Indirizzo | Che cosa si vede |
|---|---|---|
| A, barre | `/?prova=barre#entrate-e-spese` (`/en?prova=barre#entrate-e-spese`) | Due barre allineate sulla stessa scala, euro ogni 100 di spese autorizzate: «Entrate previste» (imposte, altre entrate, e tratteggiato «Da finanziare: nuovi prestiti, non entrate») e «Spese autorizzate» (correnti, in conto capitale). Nome e cifra sotto ogni parte. |
| B, flusso | `/?prova=flusso#entrate-e-spese` (`/en?prova=flusso#entrate-e-spese`) | Diagramma di flusso: imposte, altre entrate e, tratteggiato, il da finanziare entrano in un solo «Bilancio dello Stato» neutro; ne escono le spese correnti e in conto capitale. Un colore per lato, nessuna animazione, nessuna spiegazione solo al passaggio del mouse. |

Cifre del 2025, esempio di accettazione (le pagine le leggono dallo snapshot): imposte 69,2 €, altre
entrate 10,9 €, entrate previste 80,1 €, da finanziare 19,9 €; spese correnti 83,8 €, in conto
capitale 16,2 €; le entrate previste non bastano per le sole spese correnti di 3,7 € ogni 100 (34,4
miliardi). Sono previsioni definitive, non incassi né pagamenti.

## Come si fa

- **Lettori diversi per A e per B**: nessuno vede tutte e due le varianti. Almeno 7 per variante, come
  nelle altre letture del sito; meglio 10. Lettori alla prima visita del sito, senza competenze di
  bilancio pubblico.
- **Stesso schermo**: telefono 390 × 844 (o la finestra di un browser a quella misura), tema chiaro,
  italiano. La variante B a 390 px ha le etichette su due righe; sotto i 300 px di scheda la pagina
  torna da sola alle barre, quindi non si prova su un telefono da 320.
- **Stessa informazione**: si apre l'indirizzo della variante, si scorre fino alla scomposizione già
  aperta, si lasciano chiusi i dettagli («La tabella, il calcolo e che cosa non è») e l'unità su «Ogni
  100 €». Nessuna spiegazione a voce: chi conduce non commenta il disegno (se serve un narratore, è un
  risultato, vedi sotto).
- **Offline**: la prova si fa con la pagina servita in locale (`npm run build`, poi
  `SITE_ROOT=dist node server.ts`) o con schermate fisse delle due varianti alla stessa misura. Niente
  dati dei lettori nel repository: solo le risposte, anonime, nella tabella in fondo.
- **Tempo**: si misura dal momento in cui il disegno è sullo schermo alla risposta detta, per ogni
  domanda.
- Se i lettori sono agenti, non ricevono `CLAUDE.md`, `AGENTS.md` né questo file (vedi CLAUDE.md, «How
  much the reading counts are worth»): ricevono la schermata e le domande, nient'altro.

## Le domande

Si fanno in quest'ordine, a voce o per iscritto, senza mostrare le possibili risposte.

1. Ogni 100 euro che lo Stato è autorizzato a spendere, quanti arrivano dalle imposte? *(69,2)*
2. Il «da finanziare» è un'entrata dello Stato? Da dove arriva? *(No: sono nuovi prestiti, non entrate)*
3. Quanto prevede di incassare lo Stato in tutto, ogni 100 euro di spese? *(80,1)*
4. Le imposte servono a pagare le spese in conto capitale, quelle correnti, o non si sa? *(Non si sa:
   il disegno non lega un'entrata a una spesa)*
5. Le entrate previste bastano almeno per le spese correnti? Di quanto si discostano? *(No, mancano 3,7)*
6. Con parole tue: che cosa dice questo disegno?

## Come si valuta

- **Correttezza prima di tutto.** Per ogni lettore: giusto o sbagliato per le domande 1-5. Si contano a
  parte i due errori che la revisione chiede di cercare:
  - *finanziamento letto come entrata*: risposta 2 «sì», oppure risposta 3 «100»;
  - *imposta assegnata a una spesa*: risposta 4 che lega le imposte (o una parte) a una spesa precisa.
- **Poi il tempo**, solo fra le risposte giuste: mediana per domanda e per variante.
- **Regola di decisione** (dalla revisione): se B ha più errori di A, se pareggia, o se qualche lettore
  di B ha bisogno che qualcuno gli spieghi il disegno, si tiene A. B si adotta solo se ha meno errori
  di A *e* non è più lento sulle risposte giuste. Adottare B vuol dire anche cambiare HOME-53 e
  l'esclusione di `#account-sankey` in `test/state-account.test.ts`: oggi restano come sono.

## Risultati

Nessun risultato raccolto.

| Lettore | Variante | D1 | D2 | D3 | D4 | D5 | Finanziamento come entrata | Imposta a una spesa | Tempi (s, D1-D5) | Narratore | Note |
|---|---|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | | | |
