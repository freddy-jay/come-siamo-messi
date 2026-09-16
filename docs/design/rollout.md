# Cambiamenti proposti e ordine di adozione

**Stato:** piano di proposta, non implementazione autorizzata del sito.
Specifica: [principi](../design-principles.md).
Base: `main@5f38135`; prima di implementare, rileggere le parti corrispondenti
delle PR #24/#25 eventualmente già integrate. Stack e pipeline restano quelli
di `CLAUDE.md`. Gli esempi sotto `docs/` non entrano nel manifest pubblico.

## 1. Approvare il contratto comune

**Questa PR:** manuale operativo con decisioni D01–D12, ricerca, esempi IT/EN,
rimandi da AGENTS e README, verifica della proposta.

La revisione decide tre cose: home con un fatto dominante e indice delle domande;
stessa grammatica per dati e letture facoltative; scala e ordine risposta/grafico.
Il merge rende il manuale un default per modifiche future, non autorizza una
migrazione automatica di tutte le pagine.

## 2. Applicare il modello a Debito

**Obiettivo:** chi arriva per sapere quanto debito c'è vede prima quel dato e
il suo andamento; il costo degli interessi diventa l'approfondimento successivo.

**File:** `public/debito-pubblico.html`, `public/en/debito-pubblico.html`,
`src/site/app/debt.ts`, `src/site/app/playground.ts`, `public/styles.css`,
`src/site/i18n/en.ts`; `charts.ts` solo se serve un comportamento condiviso.

**Input:** snapshot `debt.json`, renderer e stato esistenti; eventuale anatomia
condivisa di #24. **Output:** ordine e presentazione nuovi con stessi dati,
unità e link; nessuna duplicazione del modello numerico.

- [ ] Mettere H1 domanda, risposta stock e limite del perimetro all'inizio.
- [ ] Portare la visualizzazione dello stock prima degli interessi.
- [ ] Conservare composizione, detentori, scadenze e confronto europeo.
- [ ] Applicare D06 ai selettori; chiarire la portata della rivalutazione.
- [ ] Verificare che importo, % PIL, anno e fonte cambino insieme; non rivalutare
      quote e non sostituire l'ultimo anno comune con valori di anni diversi.
- [ ] Verificare URL diretti, tabelle e tastiera; 12 stati visuali.

**Accettazione:** la prima risposta e il primo grafico trattano lo stock;
interessi BDAP e stock Eurostat hanno perimetri visibili; nessuna funzione
esistente scompare per rendere più corta la pagina.
Check pertinenti: `node --test test/debt.test.ts test/i18n.test.ts test/theme.test.ts test/contrast.test.ts`
dopo build, poi `npm run check`.

## 3. Riordinare la home

**Obiettivo:** capire subito un fatto e scegliere la prossima domanda senza
dover scorrere un carosello o attraversare tutto il conto dello Stato.

**File nella base main:** `public/index.html`, `public/en/index.html`,
`src/site/app/questions.ts`, `src/site/app/nav.ts`, `public/styles.css`,
`src/site/i18n/en.ts`. Se #25 è già integrata, la home è invece nei moduli
`src/site/learning/research-home.ts` e `research-home-insights.ts`:
adattare quelli, non ripristinare la vecchia implementazione.

**Input:** risposte da snapshot e registro dei link. **Output:** un fatto in
evidenza, confronto breve, indice delle domande; nessun nuovo dataset.

- [ ] Scegliere un fatto editoriale iniziale verificabile; l'esempio usa lo stock
      del debito, già prima domanda del carosello attuale.
- [ ] Dare una sola CTA principale al fatto; altre destinazioni come righe/link.
- [ ] Rendere disponibili tutte le destinazioni del registro, anche senza swipe.
- [ ] Conservare accesso al conto e alle analisi; decidere la collocazione rispetto
      alla home di #25 prima di spostare sezioni.
- [ ] Se si sposta il conto in `/conti`, mantenere le tre ancore storiche e
      completare manifest, sitemap, gemella EN e test come prescrive AGENTS.
- [ ] Verificare caricamento parziale: una fonte fallita non svuota tutto l'indice.

**Accettazione:** primo fatto, periodo e limite a vista; una domanda personale e
una di confronto trovabili senza carosello; ancore storiche ancora utili.
Check: `test/static-nav.test.ts`, `test/indexing.test.ts`,
`test/site-assets.test.ts`, `test/i18n.test.ts`, poi `npm run check`.

## 4. Consolidare gli altri archetipi

**Obiettivo:** applicare il contratto dove riduce ambiguità reali, non ridisegnare
ogni pagina per simmetria.

| Gruppo | File iniziali | Cambiamento e prova specifica |
|---|---|---|
| Pensioni, ricchezza | `app/pensions.ts`, `app/wealth.ts`, rispettivi HTML IT/EN | Stessa anatomia; anno e media/mediana definiti; dati diversi non forzati nello stesso tipo di grafico |
| Europa, Regioni | `europe.ts`, `regioni.ts`, HTML IT/EN | Confronto predefinito già spiegato; filtri vicini; graduatoria numerica non morale |
| Lavoro, crescita, pressione fiscale | `come-va.ts`, `app/nav.ts`, HTML IT/EN | Titoli senza attribuzioni causali; base degli indici e anni comuni espliciti |
| Redditi, le mie tasse | `redditi.ts`, `app/tax-receipt.ts`, HTML IT/EN | Fatto generale prima del modulo; risultato intervallare/estimativo etichettato; nessun input personale nell'URL |
| Catalogo | `app/catalog.ts`, `public/catalogo.html`, clone EN | Copertura, ricerca e nessun risultato; non imporre il layout di un articolo |

Per ogni gruppo: screenshot prima/dopo, verifica dei calcoli già coperti dai
test di dominio, nuove regressioni solo per comportamento cambiato, controllo
visivo D12 e `npm run check`. Non aggiungere test che contino aggettivi o
congelino ogni pixel. Aggiornare `?v=` quando cambia runtime o CSS.

## 5. Verificare con lettori e mantenere una sola guida

Prova qualitativa suggerita con cinque non esperti, non ancora svolta:
un compito su cifra/anno, uno su limite del dato, uno sul recupero della fonte,
uno su cambio di misura, uno su navigazione alla prossima domanda.
Annotare gli errori prima/dopo; correggere quelli ricorrenti.

Le decisioni riusabili aggiornano D01–D12; le motivazioni della singola PR
restano nella PR. I vecchi report restano documentazione storica, non ulteriori
regolamenti attivi. Non introdurre un secondo file con token concorrenti.

## Cosa questa proposta non richiede

Nuovo framework, nuovo font, nuova palette, sincronizzazione di nuove fonti,
pubblicità/newsletter, autoplay, gamification, metriche di vanità o riscrittura
totale dei componenti. Dati e comportamento produttivo restano intatti in questa PR.
