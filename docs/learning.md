# Pillole, lezioni e dati completi

La home offre due ingressi di pari rilievo. Ogni tema ha una pillola e una vista
con tutti i grafici, le tabelle, i filtri e le fonti già presenti nel portale.
Il lettore può cambiare vista o saltare a qualsiasi lezione, senza account,
punteggi o passaggi obbligatori.

## Indirizzi e compatibilità

- `/ricchezza` apre la prima lezione; `?passo=media-mediana` apre quella indicata.
- `?vista=dati` apre direttamente gli strumenti completi. `passo` conserva la
  lezione a cui tornare; i parametri propri dei dati non vengono rimossi.
- Indietro/avanti del browser ripristinano vista e passo. Il cambio lingua
  conserva la query. Il confronto scelto dentro una lezione resta in memoria
  durante la visita; non rappresenta una preferenza permanente.
- `/conti` ospita gli strumenti che erano nella home. `/#conti`, `/#movimenti`
  e `/#andamento` portano alla sezione corrispondente in `/conti?vista=dati`.
- I vecchi link con ancore o parametri `scene`/`analysis` aprono i dati, salvo
  una scelta esplicita di vista o lezione nell'indirizzo.
- Il mockup `/mockups/percorsi` resta un riferimento separato, escluso dai motori.

## Mappa del codice

`NAV_LINKS` in `src/site/app/nav.ts` rimane il registro delle pagine. La home
legge quel registro e il catalogo delle fonti ha un ingresso dedicato.

`src/site/learning/types.ts` descrive corsi, lezioni e confronti. `model.ts`
contiene URL, unità, gestione dei mancanti e note Eurostat. `loader.ts` lega ogni
tema al suo snapshot e alla guardia esistente. I builder sono funzioni pure:

| Modulo | Pillole | Snapshot |
| --- | --- | --- |
| `household-courses.ts` | Ricchezza, redditi, le mie tasse | wealth, income, state-account |
| `state-courses.ts` | Conti, previsto/speso, debito, pensioni | state-account, analyses, debt, pensions |
| `comparison-courses.ts` | Europa, regioni | europe, territorial-accounts |
| `indicator-courses.ts` | Lavoro, crescita, pressione fiscale | come-va |
| `source-courses.ts` | Come leggere le fonti | catalog |

Sono 13 pillole e 40 lezioni. I numeri provengono dagli snapshot correnti; gli
esempi aritmetici sono dichiarati. Nessun nuovo download o dominio di sync.
Ogni confronto conserva unità, periodo e fonte; i valori mancanti restano tali.
Le scale delle barre restano costanti tra i confronti della stessa lezione.

`reader.ts` gestisce il DOM, lo stato della visita e `popstate`. `home.ts` monta
il catalogo. `app.ts` lega subito menu e tema, poi inizializza i vecchi moduli dati
solo quando il loro contenitore è visibile. `AppState.dataInitialized` protegge
il ridisegno dei grafici prima del caricamento. `public/learning.css` usa i token
del sito; tutte le copie sono in italiano con traduzione in `i18n/en.ts`.

## Verificare una modifica

Eseguire `npm run check` e `npm run build`. I test `learning-model` e
`learning-courses` controllano URL, copertura del registro, snapshot reali,
riconciliazioni, classi MEF, mancanti e dati provvisori. Le verifiche comuni
controllano traduzioni, HTML, manifest, asset emessi, fonti e contrasto.

Nel browser provare lezioni e dati, indietro/avanti, cambio lingua, tema,
confronti e collegamenti storici a 390, 820 e 1280 px. I controlli automatici
non sostituiscono la verifica visiva delle etichette e dei grafici.
