# Arena: debito-pubblico

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# /debito-pubblico: proposta editoriale A2

## Domanda e apertura

**Quanto debito abbiamo?** Aprire con la risposta riportata dal piano sugli snapshot esaminati: «A fine 2025 il debito pubblico italiano vale 3.095,9 mld €, il 137,1% del PIL» (Eurostat, *debt.json*). Spiegare il PIL in parole semplici. Affiancare barre nominate sulla stessa scala: Grecia 146,1%, Italia 137,1%, Francia 115,6%, UE-27 81,7%, Germania 63,5%. Dire che l’Italia è seconda fra i 27, posizione calcolata dal portale. Sono cifre della proposta del 28 ottobre, non una verifica dello snapshot corrente: prima della pubblicazione controllare stock e confronto europeo aggiornati e coerenti. Indicare anno e fonte.

Rimuovere dall’apertura «Come pubblicato / Rivalutato a oggi»: non modifica il rapporto percentuale mostrato lì. Riposizionare l’opzione di rivalutazione accanto alle serie di importi in euro che effettivamente cambia, dopo aver verificato il comportamento corrente del controllo e precisato misura e perimetro. Non affermare che rivaluti tutte le cifre della pagina.

## Filo delle domande

1. **È sempre stato così?** Linea storica del debito in % del PIL, 1995–2025, ultimo valore come risposta e scelta dell’anno/confronto tra due anni. Il piano riporta minimo 103,5% nel 2007 e massimo 154,4% nel 2020: ricalcolare dalla serie sincronizzata; dark card solo se minimo, massimo e salto sono calcolati dal codice, senza attribuire cause. Fonte Eurostat, *debt.json*. **Passaggio:** «E in euro, il debito è sceso?»

2. **E in euro, il debito è sceso?** Risposta esplicita: «No: lo stock nominale è aumentato ogni anno nella serie; dal 2020 al 2025 è cresciuto di 518 mld €, anche mentre la quota sul PIL è scesa di 17,3 punti». Linea in euro 1995–2025, dati Eurostat a fine anno; verificare questi valori sullo snapshot sincronizzato prima di usarli. “Nominale” significa euro pubblicati dalla fonte, senza correzione per l’inflazione. Mostrare la serie completa: risponde alla domanda e non sostituisce il tempo con pochi anni scelti. **Passaggio:** «Quanto paghiamo di interessi ogni anno?»

3. **Quanto paghiamo di interessi?** Percorso condizionato ai dati disponibili. Se D41PAY Eurostat è stato aggiunto e validato nello snapshot, linea in mld € 1995–2025, con ultimo anno effettivamente disponibile e serie storica: stesso settore pubblico del debito. Il piano riporta 87,2 mld € e 3,8% del PIL nel 2025, ma il dato non è nello snapshot descritto; non pubblicarlo finché sync, validazione, fonte e periodo non lo sostengono. **Fallback implementabile:** mantenere la scheda BDAP esistente, con linea storica disponibile e risposta dell’anno selezionato, etichettandola chiaramente «spesa per interessi autorizzata nel bilancio dello Stato, previsione definitiva; non pagato; solo amministrazione centrale». Non presentarla come dato dell’intera PA né direttamente confrontabile con il debito Eurostat. Gli 85,5 mld € del 2024 e il confronto istruzione 89,2 mld € sono riportati dalla proposta, da verificare su fonti e perimetri comuni prima di usarli. **Passaggio:** «Chi detiene il debito accumulato?»

4. **Chi detiene il debito?** Sei barre in mld €, scala comune, investitori esteri evidenziati; selettore 2020–2025. Il piano riporta 1.063,2 mld € agli esteri nel 2025, provvisori, e componenti pari allo stock: verificare dopo sync. Quote solo come calcolo del portale, con anno e denominatore. Nei dettagli, confronto 2023–2025 senza cause: Banca d’Italia −121 mld €, esteri +282 mld €. Fonte Eurostat, *gov_10dd_ggd*.

## Storia, confronto e distribuzione

La serie temporale della metrica principale risponde presto a come è cambiato il debito; il confronto fra paesi dà contesto a una fotografia, mentre la distribuzione per detentore mostra chi ne detiene lo stock. Linee per le domande temporali, barre per confronti su scala comune; nessuna varietà forzata e nessuna storia inventata per un singolo anno. Conservare «Tutti gli anni», «Confronta due anni», tabelle, metodo, fonti e download accessibili. Rispettare dati mancanti come indisponibili, mai zero.

## Testi e riuso

- Cambiare l’h1 da «Quanto debito abbiamo e chi lo possiede?» a **«Quanto debito abbiamo?»**; i detentori sono domanda successiva. Cambiare «Quanto è grande il debito?» in **«È sempre stato così?»** e non aprire con «+18,0 punti», calcolo dipendente dagli estremi scelti.
- Nel modulo europeo condiviso, cambiare **«Dove si colloca l’Italia?»** in **«Dove si colloca l’Italia fra i 27 Stati UE?»** e **«Com’è cambiato dal 2000?»** in **«Come si sono mossi l’Italia e gli altri Stati dal 2000?»**. Specificare la misura in didascalia. Usare «UE-27» coerentemente e spiegare che la fonte chiama l’aggregato “European Union - 27 countries (from 2020)”.
- Nei dettagli europei, spiegare il debito come stock lordo consolidato di tutte le amministrazioni pubbliche a fine anno, senza contare due volte i debiti fra enti; definire il debito di Maastricht. Per la rivalutazione, usare il nome visibile «Rivalutato a oggi» solo presso le misure in euro pertinenti; chiarire che non cambia percentuali. Verificarne l’effetto prima della modifica.
- Riutilizzare grafici storici, selezione anni, confronti, tabelle, fonti e download di `src/site/app/debt.ts`; risposta iniziale in `src/site/leads.ts`; classifica e storia condivise in `src/site/europe.ts`. Sono lavoro esistente, non prova di verifica A2 o approvazione al merge. Mantenere le etichette BDAP di perimetro se la serie resta.

## Dipendenze, ordine e validazione

Lavorare in worktree isolato. Ordine minimo: controllare gli snapshot e discrepanze; implementare il filo con BDAP come fallback; integrare D41PAY in tipi, sync e validazione solo dopo verifica della fonte; aggiornare testi, NAV_LINKS e inglese; verificare metodo, tabelle, fonti, download e accessibilità; revisione del proprietario prima del merge. Componenti condivisi A2 e merge di #64 sono dipendenze, non approvazioni automatiche. Correggere separatamente il conflitto con `/in-un-grafico`, che usa interessi BDAP dello Stato: il confronto Eurostat con istruzione può dare una conclusione diversa per perimetro. Stato corrente degli snapshot, disponibilità D41PAY, controlli di rivalutazione e correzione del conflitto: **non verificati**.

Validazione proposta: `npm run check`, e2e locale sui file toccati, resa a 390/820/1280 px in chiaro/scuro e italiano/inglese; controllare che risposte essenziali non dipendano dall’interazione, dati mancanti, movimento ridotto e accessibilità dei grafici. Nessuna verifica è dichiarata già eseguita.
