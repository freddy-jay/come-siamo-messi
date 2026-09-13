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
il catalogo e carica separatamente tre snapshot per la home: un errore di fonte
non nasconde gli altri temi. `home-insights.ts` sceglie le osservazioni e calcola
le metriche; `home-visuals.ts` rende i grafici e la selezione dei gruppi di
ricchezza. `public/home.css` contiene il solo stile della home.

La home presenta quattro sezioni a scorrimento verticale: ricchezza, debito,
crescita e pressione fiscale. La barra Storie/Tutti i dati resta disponibile;
la vista dati nasconde le storie e apre subito il catalogo dei temi.
I 100 cubetti rappresentano il 100% del patrimonio, non 100 famiglie:
si illumina la quota del gruppo selezionato, anche frazionaria. La metà meno
ricca è il gruppo iniziale. Il gruppo centrale è un calcolo per differenza; le
quote mancanti non diventano zero. Debito e PIL condividono una scala da zero;
la crescita usa indici con riferimento 2015 e non un asse percentuale. Crescita
e tasse usano l'ultimo periodo comune ai paesi mostrati; i buchi interrompono
le linee. Il confronto storico è esattamente dieci anni prima, soltanto se
il periodo comune è disponibile. Entrambi gli assi restano fissi: nel grafico
storico della crescita i periodi successivi restano vuoti. I selettori non
vengono ricreati al clic, così conservano il focus della tastiera.
I titoli pongono domande e non attribuiscono cause ai governi.
Ogni grafico apre la lezione pertinente oppure i dati completi, con periodo,
fonte e metodo leggibili già nella home.

La ricerca editoriale in `docs/research/2026-09-13-domande-e-paure.md` distingue
sondaggi, discussioni qualitative e fatti ufficiali. Progetta tre nuovi percorsi
su pensioni future, conseguenze del debito e risultati nel confronto europeo.
Questi storyboard non sono ancora le lezioni pubblicate: il documento specifica
le nuove serie necessarie prima di promettere scenari o risultati dei servizi.

`app.ts` lega subito menu e tema, poi inizializza i vecchi moduli dati
solo quando il loro contenitore è visibile. `AppState.dataInitialized` protegge
il ridisegno dei grafici prima del caricamento. `public/learning.css` usa i token
del sito; tutte le copie sono in italiano con traduzione in `i18n/en.ts`.

## Verificare una modifica

Eseguire `npm run check` e `npm run build`. I test `learning-model` e
`learning-courses` e `home-insights` controllano URL, copertura del registro, snapshot reali,
riconciliazioni, classi MEF, mancanti e dati provvisori. Le verifiche comuni
controllano traduzioni, HTML, manifest, asset emessi, fonti e contrasto.

Nel browser provare lezioni e dati, indietro/avanti, cambio lingua, tema,
confronti e collegamenti storici a 390, 820 e 1280 px. I controlli automatici
non sostituiscono la verifica visiva delle etichette e dei grafici.
