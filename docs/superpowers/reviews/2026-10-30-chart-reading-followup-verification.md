# Seguito: grafici più facili da leggere

PR 70, 30 ottobre 2026. Questo rapporto riguarda le quattro correzioni richieste dopo il batch `8a08e276`. La revisione precedente di tutte le pagine resta in `2026-10-30-chart-composition-verification.md`; non viene presentata come una nuova verifica integrale.

## Risultato

- **Previsto e speso, domanda 4:** previsto definitivo e riscosso hanno due barre da zero sulla stessa scala. Gli scarti delle tre categorie partono ciascuno dallo zero centrale: meno a sinistra, più a destra. Totali, importi delle categorie, rapporti e accertato restano verificabili nei dettagli. Rimossa la cascata con segni, che richiedeva di ricostruire mentalmente i passaggi.
- **Redditi:** eliminati dal grafico principale «celle nascoste», la falsa sesta fascia e gli intervalli ripetuti sotto le barre. Il totale ufficiale comprende ancora i 957 contribuenti non assegnabili con precisione. Nessuna normalizzazione o attribuzione inventata: spiegazione nei dettagli generali, limiti nelle singole fasce apribili.
- **Ricchezza:** al patrimonio in euro dell’anno si affianca una linea tratteggiata in euro del 2025, sulla stessa scala. Calcolo del portale con l’indice medio annuo ISTAT già importato. Il confronto corretto si ferma all’ultimo anno completo coperto da entrambi gli snapshot; il primo trimestre 2026 non viene rivalutato con un indice annuo mancante. Formula, base e limite sono dichiarati; indice non disponibile significa valore assente, mai zero o interpolazione. Catalogo delle fonti e precarichi aggiornati.
- **Povertà:** prima il confronto Italia 18,6% / UE-27 16,3% nella stessa indagine; poi esempi della soglia italiana per persona sola e famiglia. Le due storie temporali restano apribili separatamente dal confronto principale. La pagina spiega che una soglia in euro crescente non implica più persone a rischio.

La proposta sul confronto fra contribuenti e IRPEF dichiarata è oggetto di un’arena separata; questo batch non applica una proposta non ancora scelta.

## Verifiche

- `npm run check` finale: **568 test, 568 pass, 0 fail, 0 cancelled, 0 skipped, 0 todo**. Il batch precedente aveva 567 test; aggiunta una verifica della rivalutazione, degli indici mancanti e dell’esclusione dell’anno parziale.
- Suite browser completa: **1.388 casi, 1.386 pass, 2 fail**, 15 minuti e 34 secondi. I due errori erano nel codice dei test: DEB-17 considerava errata la posizione −0,34375 px causata dall’arrotondamento dello scroll del browser; TAS-29 verificava un dettaglio aperto senza averlo prima cliccato, per una modifica accidentale nel seguito. Ripristinato il clic e mantenuta l’asserzione sullo stato aperto. DEB-17 confronta ora la posizione arrotondata al pixel: è una correzione esplicita della precisione dell’asserzione, con gli stessi limiti attesi, non una modifica del comportamento della pagina. Cinque riproduzioni diagnostiche hanno mostrato la stessa posizione finale frazionaria.
- Dopo queste correzioni: **8/8 controlli browser mirati**, comprendenti entrambi i DEB-17, TAS-29 e le cinque interazioni modificate (PES-21, DIS-24, RED-24, RIC-28, RIC-33). Nessun fail, skip o TODO. La suite completa non è stata ripetuta dopo le sole correzioni ai test; il risultato originario resta riportato sopra.
- Build del deploy verificata su server locale. Controllo automatico di **64 viste**, quattro pagine × IT/EN × 390/820/1280/1440 px × chiaro/scuro, senza problemi bloccanti o richieste fallite. Le schede modificate sono state catturate nuovamente e lette in tutte le 64 combinazioni. Le parti non modificate conservano la verifica precedente.
- Test del cittadino: otto pagine/localizzazioni, domanda corretta, numero nella prima frase, risposta prima dei controlli, zero scorrimento laterale. CLS: **39/40 condizioni sotto 0,05**; apertura inglese di Previsto e speso a 1280 px con rete lenta **0,086**. Quattro riproduzioni diagnostiche (due con HTML/CSS correnti e due con quelli del commit precedente) non hanno riprodotto lo spostamento. Il caso resta aperto, non è un controllo interamente verde.
- Traduzioni mancanti `{}`, cache unica `?v=302`, `git diff --check` pulito. README e analisi spiegano fonte, formula e limiti. Nessun nuovo snapshot, dominio di sincronizzazione, dipendenza o modulo di produzione.
- `git fetch origin`: main già incluso, ramo remoto ancora sul batch precedente; nessun conflitto.

## Pertinenza dei test

Il controllo della cascata firmata eliminata è sostituito da due controlli dello zero comune e della scala degli scarti, anche quando i contributi si annullano. RED-24 verifica sei righe principali (totale e cinque fasce), ma conserva l’identità aritmetica dei 957 e apre i dettagli per controllare i limiti. Le asserzioni dei rapporti non calcolabili seguono la loro posizione nei dettagli, senza trasformare un denominatore non positivo in una percentuale. RIC-33 aggiunge una sola interazione per la nuova serie, senza moltiplicare la matrice generale.

Le modifiche alle aspettative sono motivate dal nuovo comportamento richiesto; nessun caso viene saltato. La correzione della precisione di DEB-17 è dichiarata sopra, come eccezione alla precedente asserzione subpixel.

## Limiti esterni

Il check GitHub del batch precedente non partiva per pagamenti/limite di spesa; l’anteprima Vercel richiede autenticazione. Il nuovo commit va verificato dopo il push. I controlli locali non equivalgono a CI verde. Nessun merge e nessun avvio e2e CI in questo seguito.
