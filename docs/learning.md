# Pillole, ragionamenti e dati completi

La home offre due ingressi di pari rilievo. Ogni tema ha una pillola e una vista
con tutti i grafici, le tabelle, i filtri e le fonti già presenti nel portale.
Il lettore può cambiare vista o saltare a qualsiasi sezione. Tutta la pillola
è leggibile a scorrimento, senza account, punteggi o passaggi obbligatori.

Ogni pillola dichiara una capacità pratica. Dopo il primo fatto ufficiale e
la sua spiegazione, un caso facoltativo invita a formulare una previsione.
Le altre sezioni forniscono strumenti e confronti; un caso diverso permette
di applicarli. Ogni risposta riceve una spiegazione del proprio ragionamento.
Il pulsante «Leggi la spiegazione» non richiede una risposta e non registra
un successo. La chiusura offre una regola riutilizzabile e una domanda da
riprendere volontariamente più tardi, senza notifiche o tracciamento.

I casi sono inventati e dichiarano le ipotesi accanto al testo. Non sono
osservazioni sull’Italia né previsioni personali. La struttura e i 26 casi
sono progettati da Astra 6; stile e traduzioni sono lavori di esecuzione.
Una risposta corretta non viene presentata come prova di apprendimento duraturo.

## Indirizzi e compatibilità

- `/ricchezza` apre la lettura completa; `?passo=media-mediana` scorre alla sezione indicata.
- `?vista=dati` apre direttamente gli strumenti completi. `passo` conserva la
  lezione a cui tornare; i parametri propri dei dati non vengono rimossi.
- Indietro/avanti del browser ripristinano vista e passo. Il cambio lingua
  conserva la query. Il confronto scelto dentro una lezione resta in memoria
  durante la visita, insieme alle risposte ai casi. I cambi di vista e di
  confronto non ricreano il documento. Ricaricare la pagina o cambiarne la
  lingua avvia una nuova lettura; le risposte non sono salvate permanentemente.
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

Sono 13 pillole, 40 sezioni sui dati e 26 casi didattici. I numeri ufficiali provengono dagli snapshot correnti; gli
esempi aritmetici sono dichiarati. Nessun nuovo download o dominio di sync.
Ogni confronto conserva unità, periodo e fonte; i valori mancanti restano tali.
Le scale delle barre restano costanti tra i confronti della stessa lezione.

`guides.ts` associa in modo esaustivo ogni `CourseId` a obiettivo, contesto,
due casi, regola e domanda di richiamo. Non contiene osservazioni italiane
copiate a mano. `practice.ts` rende i casi e valuta una scelta valida: un id
vuoto o sconosciuto non produce un esito. Non esiste un contatore di progresso.

`reader.ts` costruisce il DOM una sola volta, gestisce confronti locali,
feedback e `popstate`. I selettori hanno id per sezione. L’indice è laterale
su desktop e richiudibile dopo la risposta iniziale su mobile. `home.ts` monta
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
La nuova ricerca in `docs/research/2026-09-13-paure-governo-competenze-scuola.md`
approfondisce fiducia, conoscenze e domande formative. I casi ora mostrano
meccanismi e limiti, ma non sostituiscono le nuove serie richieste dagli
storyboard per prevedere pensioni, misurare rischi o confrontare risultati dei servizi.

`app.ts` lega subito menu e tema, poi inizializza i vecchi moduli dati
solo quando il loro contenitore è visibile. `AppState.dataInitialized` protegge
il ridisegno dei grafici prima del caricamento. `public/learning.css` usa i token
del sito; tutte le copie sono in italiano con traduzione in `i18n/en.ts`.

## Verificare una modifica

Eseguire `npm run check` e `npm run build`. I test `learning-model` e
`learning-courses`, `learning-practice` e `home-insights` controllano URL, copertura del registro, snapshot reali,
riconciliazioni, classi MEF, mancanti e dati provvisori. Le verifiche comuni
controllano traduzioni, HTML, manifest, asset emessi, fonti e contrasto.

Nel browser provare lezioni e dati, indietro/avanti, cambio lingua, tema,
confronti e collegamenti storici a 390, 820 e 1280 px. I controlli automatici
non sostituiscono la verifica visiva delle etichette e dei grafici.
Provare anche una risposta da riconsiderare, una supportata e la spiegazione
senza risposta. Cambiare un confronto e aprire i dati: le risposte precedenti
devono restare leggibili al ritorno. Controllare che ogni sezione sia disponibile
senza interagire e che i cubetti rappresentino quote di patrimonio, inclusi i decimali.
