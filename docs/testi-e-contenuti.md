# Testi e contenuti: revisione storica del 28 ottobre 2026

Documento storico, precedente alla migrazione A2 del 28–29 ottobre. Le tabelle «Prima/Dopo», i conteggi e i rilievi registrano quella revisione, non lo stato attuale né un elenco di modifiche da applicare. Per il comportamento corrente valgono [comportamento-atteso.md](comportamento-atteso.md) e [AGENTS.md](../AGENTS.md); per le decisioni A2, la [consegna](design/developer-handoff/README.md).

Revisione del 28 ottobre 2026 (branch `claude/copy-alignment-e0a298`). Domanda di partenza del
proprietario: su /ricchezza il titolo «Quanto possiede la famiglia di mezzo?» confonde, perché chi
legge non sa che «di mezzo» vuol dire la mediana, né di che cosa. Il controllo è stato fatto su ogni
pagina pubblicata, leggendo il testo **reso** dal browser (titoli, risposte, didascalie, dettagli,
nomi accessibili dei grafici, con ogni `<details>` aperto) accanto al grafico che commenta.

## Le regole usate, lette dalle pagine di Apple

Ogni modifica cita una o più di queste regole con la sua sigla.

| Sigla | Regola | Fonte |
|---|---|---|
| **HIG-chiaro** | Parole facili, nessuna parola in più; scrivere per tutti, senza gergo. | [HIG, Writing: «Be clear», «Write for everyone»](https://developer.apple.com/design/human-interface-guidelines/writing) |
| **HIG-lingua** | Tenere un elenco dei termini e usare sempre gli stessi (*language patterns*). | [HIG, Writing: «Determine your app's voice», «Build language patterns»](https://developer.apple.com/design/human-interface-guidelines/writing) |
| **HIG-scopo** | L'informazione più importante per prima; un'idea per volta. | [HIG, Writing: «Consider each screen's purpose»](https://developer.apple.com/design/human-interface-guidelines/writing) |
| **N26-attese** | Un nome deve far prevedere che cosa si trova (*set accurate expectations*). | [WWDC26, Craft clear names for features and labels, 1:18](https://developer.apple.com/videos/play/wwdc2026/290) |
| **N26-noti** | Parole note e neutre invece di nomi vaghi o ingegnosi; la prova «dillo ad alta voce». | [WWDC26, 290, 1:18](https://developer.apple.com/videos/play/wwdc2026/290) |
| **N26-gergo** | Nominare il risultato per chi legge, non la tecnica. | [WWDC26, 290, 10:34](https://developer.apple.com/videos/play/wwdc2026/290) |
| **N26-vocabolario** | Allinearsi alle parole già in uso nell'interfaccia: i nomi diventano un vocabolario comune. | [WWDC26, 290, 10:34](https://developer.apple.com/videos/play/wwdc2026/290) |
| **W25-ripetere** | Non ridire la stessa cosa con altre parole; ogni riga aggiunge un'informazione. | [WWDC25, Make a big impact with small writing changes, 6:12](https://developer.apple.com/videos/play/wwdc2025/404) |
| **W25-elenco** | Un elenco di parole approvate, con quelle da evitare e una definizione breve. | [WWDC25, 404, 9:23](https://developer.apple.com/videos/play/wwdc2025/404) |
| **C22-solo** | Il testo di un grafico dice che cosa mostra e si capisce anche senza il grafico. | [WWDC22, Design app experiences with charts](https://developer.apple.com/videos/play/wwdc2022/110342) |
| **C22-periodo** | Il testo nomina il periodo, la misura e il valore evidenziato, e cambia con il grafico. | [WWDC22, 110342](https://developer.apple.com/videos/play/wwdc2022/110342) |

Le regole del progetto restano sopra a tutto: fonte e inferenza separate (`AGENTS.md`, punto 2),
mai dire più dei dati (punto 3), italiano semplice (punto 4).

## Conteggi

- **41 testi cambiati** su 16 pagine, ognuno con la sua traduzione in `src/site/i18n/en.ts` e, dove
  il testo sta anche nell'HTML, nel clone di `public/en/`. Le frasi d'apertura sono riscritte da
  `npm run build:leads`, mai a mano.
- Di questi: **19 titoli di scheda** (la domanda non corrispondeva al grafico, rimandava a una
  scheda vicina o era un'immagine al posto della misura), **2 nomi di grafico** letti dallo screen
  reader, **7 frasi corrette nel merito** (dicevano più o altro di quello che dice il dato: «la
  media UE-27», «lo Stato paga», «salda i prestiti», «quarto trimestre», «è rimasto entro», una
  quota promessa e non scritta, «T2» senza glossa sulla home) e **13 testi resi più chiari o
  coerenti** (gergo, nomi doppi per la stessa cosa).
- **1 parola unificata in tutto il sito**: «l'UE-27» (123 sostituzioni in 19 file: moduli, pagine,
  test e `docs/comportamento-atteso.md`).
- Restavano **7 rilievi aperti al 28 ottobre** (in fondo), lasciati di proposito perché toccavano parti che un'altra
  sessione sta cambiando, una regola del sito o una decisione del proprietario.

## Pagina per pagina

### /ricchezza

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| «Quanto possiede la famiglia di mezzo?» | «Quanto possiede la famiglia a metà classifica?» | «Di mezzo» non dice di che cosa: «a metà classifica» è l'immagine che la didascalia usa già per la mediana («metà possiede meno, metà di più») ed è la stessa parola della home e di /redditi. | N26-noti, N26-vocabolario, HIG-chiaro |
| Frase d'apertura: «la famiglia italiana di mezzo possiede…» | «la famiglia italiana a metà classifica possiede…» | Stessa ragione; la frase è scritta da `wealthLead` in `src/site/leads.ts`, ricostruita da `npm run build:leads`. | N26-vocabolario |
| Nome del grafico: «Patrimonio della famiglia di mezzo (mediana)…» | «Patrimonio netto della famiglia a metà classifica (mediana)…» | Il grafico è il patrimonio *netto*: il nome lo diceva solo la nota. | C22-solo |
| Metodo: «La mediana dice com'è messa la famiglia “di mezzo”» | «…com'è messa la famiglia a metà classifica» | Stessa parola del titolo. | HIG-lingua |
| «Dove ti collochi?» (la scheda) | «Dove si colloca la tua famiglia?» | Le soglie della Banca d'Italia valgono per la famiglia, non per la persona (il metodo lo dice): il titolo lo dice prima di chiedere un numero. «Dove ti collochi?» resta il nome del gruppo nel menu. | N26-attese |
| «Quanto ne ha il 10% più ricco?» | «Quanta ricchezza ha il 10% più ricco?» | «Ne» rimanda a una parola che nella scheda non c'è. | C22-solo, HIG-chiaro |
| «Com'è fatta questa ricchezza?» | «Di che cosa è fatta la ricchezza delle famiglie?» | «Questa» rimandava alla scheda prima, che non è sempre aperta (sta in «Altre domande»). Aggiornati anche i due rimandi nei metodi. | C22-solo |
| «Quanto è lontana la cima?» | «Quanta distanza c'è fra il 10% più ricco e la metà meno ricca?» | Un'immagine ingegnosa al posto della misura: il grafico è la differenza fra due medie, e il titolo ora nomina le due fasce. | N26-noti, N26-attese |
| «E se le case valessero di più?» | «Chi guadagnerebbe se le case valessero di più?» | Le barre sono i guadagni in euro di ogni fascia: il titolo chiede quello che le barre rispondono. | N26-attese, C22-solo |
| «Chi fatica a pagare la casa?» | «Chi spende per la casa più del 40% del reddito?» | «Fatica» è un giudizio; la curva conta chi spende oltre il 40% del reddito per abitare (indicatore Eurostat). | N26-noti (tono), HIG-chiaro |
| Selettore «Chi guardiamo»: «Sesto decile … Nono decile» | «Fascia 50–60% … Fascia 80–90%» | Le barre della stessa pagina dicono «Fascia 50–60%»: due nomi per la stessa fascia. L'etichetta veniva dallo snapshot (`item.label`) e restava in italiano anche nella pagina inglese; ora passa da `wealthGroupShort`. Stessa correzione nel nome accessibile della composizione e nella nota «fino al nono decile». | HIG-lingua, W25-elenco |
| Risposta della distanza: «Indice di Gini · la misura ufficiale di concentrazione nello stesso anno» | «…: 0 se i patrimoni sono tutti uguali, 100 se una famiglia ha tutto» | Il Gini va spiegato la prima volta che compare in una scheda (`AGENTS.md`, punto 4). | HIG-chiaro |
| Metodo: «Ogni anno è fotografato al quarto trimestre» | «…all'ultimo trimestre pubblicato dalla Banca d'Italia: il quarto, tranne l'anno più recente se la serie si ferma prima» | Il 2026 del grafico è il 1° trimestre: la frase era falsa per l'ultimo punto. | C22-periodo, mai dire più dei dati |

### /pensioni

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| «Da dove arrivano i soldi?» | «Da dove arrivano i soldi della protezione sociale?» | Le barre sono le entrate di *tutta* la protezione sociale (sanità, famiglia…), non delle pensioni: la didascalia lo correggeva, il titolo lo prometteva. Era anche quasi uguale alla domanda della home («Da dove arrivano i soldi e dove finiscono?»). Aggiornato il rimando nella scheda dei pensionati. | N26-attese, C22-solo |
| «Quanto costano le pensioni nel bilancio dello Stato?» | «Quanto stanzia il bilancio dello Stato per le pensioni?» | La serie è uno stanziamento (previsione definitiva), e la tabella lo chiama «Stanziato»: «costano» faceva leggere una spesa. | Mai dire più dei dati, N26-vocabolario |
| Metodo: «si passa dal 12,3% del 2008 alla quota del 2025» | «…dal 12,3% del 2008 al 13,0% del 2025» | La frase prometteva un confronto e ne dava metà. | C22-periodo, W25-ripetere |

### /debito-pubblico e /europa (la classifica e la storia sono lo stesso modulo, `src/site/europe.ts`)

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| «Dove si colloca l'Italia?» | «Dove si colloca l'Italia fra i 27 Stati UE?» | Da solo il titolo non diceva rispetto a chi. Sistemato anche il titolo inglese dello scheletro, che diceva «stand» mentre il modulo scrive «rank». | C22-solo |
| «Com'è cambiato dal 2000?» | «Come si sono mossi l'Italia e gli altri Stati dal 2000?» | Il soggetto mancava, e la misura cambia col selettore (debito, sanità, pensioni…): il titolo ora dice che cosa disegna il grafico, le linee degli Stati; la misura resta nella didascalia. | C22-solo, N26-attese |
| Metodo: «Il debito è lo stock lordo consolidato di Maastricht… nella pagina Debito» | «Il debito è quello di tutte le amministrazioni pubbliche a fine anno, senza contare due volte i debiti fra un ente e l'altro (in gergo, debito di Maastricht)…» | Tre termini tecnici in fila e il nome di una pagina che non esiste («Debito»). | HIG-chiaro, N26-gergo |
| Metodo: «il controllo di rivalutazione monetaria non si applica a questi rapporti» | ««Rivalutato a oggi» non cambia queste percentuali, perché sono rapporti» | Il nome del comando che il lettore vede, non un nome interno. | N26-vocabolario, N26-gergo |
| Metodo: «…indicata dalla fonte. European Union - 27 countries (from 2020).» | «…indicata dalla fonte, che chiama questo aggregato «European Union - 27 countries (from 2020)».» | Un'etichetta inglese della fonte appesa senza spiegazione sembrava un errore. | Fonte leggibile (`AGENTS.md`, punto 2) |
| Chip e tabella: «UE (27 paesi)» | «UE-27» | Il grafico, la legenda e la classifica dicevano «UE-27». | HIG-lingua |

### /europa

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| «Dove spendiamo più e meno degli altri?» | «In quali voci l'Italia spende più e meno dell'UE-27?» | Il grafico confronta l'Italia con il totale UE-27 voce per voce; «gli altri» non diceva chi. | C22-solo, N26-attese |

### /disuguaglianza

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| «Quante persone sono a rischio di povertà?» | «Quante persone su 100 sono a rischio di povertà?» | La risposta e l'asse sono in percentuale, non un numero di persone. | C22-solo, C22-periodo |

### /crescita e /pressione-fiscale

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| Frase d'apertura: «Nello stesso periodo la media UE-27 è cresciuta del 4,1%» | «Nello stesso periodo il PIL dell'UE-27 è cresciuto del 4,1%» | L'UE-27 di Eurostat è un aggregato, non una media dei paesi (lo dice il metodo di /europa). Corrette anche le descrizioni della pagina («contro la media UE-27» → «contro l'UE-27»), su /crescita e /pressione-fiscale, in italiano e in inglese. | Mai dire più dei dati |

I titoli «Di quanto è cresciuto il PIL con questo governo?» e «Di quanto è cambiata la pressione
fiscale con questo governo?» restano: il selettore «Governo» sta accanto al titolo e «questo» indica
la sua scelta.

### /lavoro

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| «Scegli una fascia per il governo» (didascalia, tre viste) | «Scegli un governo dal menu o sul grafico» | «Fascia» qui era la banda colorata del grafico, ma sullo stesso sito «fascia» è una classe di reddito o di patrimonio; e il menu «Governo» non era nominato. | HIG-lingua, N26-attese |

### /le-mie-tasse

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| «Dove vanno le tue tasse?» (scheda) | «Come si divide la tua IRPEF fra le spese dello Stato?» | Ripeteva il titolo della pagina, e lo scontrino divide solo l'IRPEF (il testo sotto lo dice). | W25-ripetere, N26-attese |
| «Lo Stato paga 99,2 mld € l'anno di interessi sul debito» | «Il bilancio dello Stato autorizza 99,2 mld € l'anno…» | È la previsione definitiva della missione «Debito pubblico»: mai «paga» (`CLAUDE.md`). | Mai dire più dei dati |
| «…non paga strade, scuole o stipendi: salda i prestiti già fatti» | «…: paga il costo dei prestiti già fatti» | Gli interessi non rimborsano i prestiti: ne sono il costo. | Correttezza |
| «dati acquisiti il 03 ago 2026» | «dati acquisiti il 3 ago 2026» | Lo zero davanti al giorno solo in queste date brevi (`formatDate`); le date lunghe del sito non lo hanno. | HIG-lingua |

### /redditi e /in-un-grafico

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| «Ogni colonna somma 100. Scegli una fascia.» | «… Scegli una fascia di reddito.» | Nella stessa scheda «fascia» è anche la fascia d'età (titolo e colonne). Stessa correzione nella didascalia della tabella. | HIG-lingua |
| «Chi ha solo redditi forfettari» | «Chi ha solo redditi forfetari» | La pagina scrive «forfetario», come il MEF. Anche su /in-un-grafico. | HIG-lingua |
| «Nel 2024 il 47% di chi ha dichiarato un reddito è rimasto entro i 20.000 €» | «…non ha superato i 20.000 €» | «Rimasto» fa pensare a un movimento nel tempo che il dato non contiene. | Mai dire più dei dati |

### /regioni

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| Scheda: «Quali territori versano più di quanto ricevono?» sotto il titolo «Quali regioni versano più di quanto ricevono?» | «Chi versa più di quanto riceve, territorio per territorio?» | Ripeteva il titolo della pagina cambiando solo una parola; ora dice che il grafico è il residuo di ognuno dei 21 territori. | W25-ripetere |
| Storia: «Com'è cambiata dal 2000?» | «Com'è cambiato il residuo dal 2000?» | Il soggetto mancava. Il territorio resta nell'etichetta della risposta, come deciso in 7ae503b3 perché il titolo stia su una riga. | C22-solo |

### /viaggio-di-un-euro

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| «Dipende da che cosa compri» | «Quanto resta nel carrello, secondo che cosa compri?» | Il titolo non diceva che cosa dipende; la risposta («da 50,5 € con pane e latte a 21,3 € con la benzina») è quanto resta nel carrello. | C22-solo, N26-attese |
| «In un litro di benzina» | «Quante tasse ci sono in un litro di benzina?» | La risposta è «1,03 € di tasse su 1,73 €». «Il viaggio di 100 euro» resta: è il nome della storia della pagina. | C22-solo |

### /previsto-e-speso

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| «Le previsioni erano corrette?» | «Quanto sono cambiate le previsioni durante l'anno?» | La scheda mostra previsione iniziale più variazioni e la variazione in percentuale: non giudica le previsioni, e il dato non permette di farlo. | Mai dire più dei dati, N26-attese |

### Home

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| Scheda Lavoro: «di persone al lavoro nel T2 2026» | «di persone fra 15 e 64 anni al lavoro nel 2° trimestre 2026» | «T2» non è spiegato sulla home (lo è su /lavoro), e la serie conta solo chi ha da 15 a 64 anni. | HIG-chiaro, C22-periodo |
| Nome del grafico dei redditi: «Andamento degli ultimi anni: … Dal minore di -1.000 (…) al oltre 300.000 (…)» | «Contribuenti per classe di reddito: … Dalla classe «minore di -1.000» (…) alla classe «oltre 300.000» (…)» | Il grafico è una distribuzione per classi, non una serie di anni; e «al oltre» non è italiano. | C22-solo |

### /vocabolario

| Prima | Dopo | Perché | Regole |
|---|---|---|---|
| Mediana: «Il valore della famiglia di mezzo…» ed esempio «…della famiglia di mezzo» | «…della famiglia a metà classifica…» | La stessa parola del titolo di /ricchezza. | N26-vocabolario |

## Elenco delle parole usato nella revisione

Questo era il vocabolario adottato nella revisione (W25-elenco), non una seconda fonte di regole. Restano vincolanti i principi di `AGENTS.md`; nomi di comandi, titoli e perimetri delle pagine vanno verificati nel comportamento corrente. Per esempio «pagato» e «riscosso» descrivono la misura della fonte, non sono parole riservate a una singola pagina.

| Usare | Evitare | Che cosa vuol dire |
|---|---|---|
| **a metà classifica** (con «mediana» fra parentesi la prima volta) | di mezzo, medio (per la mediana) | Il valore che divide in due: metà sta sotto, metà sopra. |
| **media** | (non scambiarla con la mediana) | Il totale diviso per il numero; risente dei valori più grandi. |
| **fascia 50–60%**, **metà meno ricca**, **10% più ricco** | sesto decile, nono decile | Le fasce della classifica della Banca d'Italia. |
| **fascia d'età** / **fascia di reddito** | «fascia» da sola dove le due convivono | Le colonne e le righe di /redditi. |
| **classe di reddito** | — | Le 34 classi pubblicate dal MEF, coi loro nomi ufficiali. |
| **l'UE-27** (dell'UE-27, nell'UE-27, dall'UE-27) | la UE-27, della UE-27, «UE (27 paesi)», «la media UE-27» | L'aggregato Eurostat dei 27 Stati di oggi: un totale, non una media. |
| **Stati UE** (i 27 Stati) | — | Nei titoli e nelle classifiche; «paesi» resta nei testi correnti. |
| **spese autorizzate**, **stanzia**, **previsione definitiva** | ha speso, costa, paga (per le previsioni) | Il tetto di spesa del bilancio, non i pagamenti. |
| **pagato**, **riscosso** | — | Solo per i dati di esecuzione del rendiconto (/previsto-e-speso). |
| **residuo** (fiscale) | — | Entrate meno spese di un territorio, calcolo del portale sui CPT. |
| **territorio** (21: 19 regioni più Trento e Bolzano) | regione, quando si contano anche le due province | I territori dei Conti Pubblici Territoriali. |
| **2° trimestre 2026** sulla home; **T2 2026** con la glossa la prima volta | T2 senza glossa | Il trimestre. |
| **forfetario**, **forfetari** | forfettario, forfettari | Il regime fiscale, con la grafia del MEF. |
| **calcolo del portale**, **stima del portale** | — | Ogni numero che il portale ricava. |
| **Rivalutato a oggi** / **Come pubblicato** | rivalutazione monetaria (come nome del comando) | I due stati del comando sull'inflazione. |

## Rilievi lasciati aperti allora

Dopo A2 non vanno trattati come sette difetti ancora presenti: /in-un-grafico è ritirata; /europa ha una nuova domanda; Pensioni, Ricchezza e Le mie tasse hanno cambiato struttura e misure. Le questioni linguistiche trasversali, come gli articoli delle date e i nomi dei territori, richiedono una nuova verifica prima di aprire un intervento. I riferimenti al codice sotto sono quelli del 28 ottobre.

1. **La riga sotto la cifra della prima scheda di /ricchezza** dice ancora «1° trimestre 2026,
   patrimonio della famiglia di mezzo» (`wealthMedianCardAnswer` in `src/site/leads.ts`). Non l'ho
   toccata: la cifra e la sua riga della prima scheda di /pensioni, /debito-pubblico, /ricchezza e
   /disuguaglianza le sta cambiando la sessione principale. Quando la riscrive, la parola è «a metà
   classifica», come il titolo.
2. **Il titolo di /europa**, «E rispetto ai francesi? Ai tedeschi?», non si regge da solo e la
   pagina confronta l'Italia con l'UE-27 e i 27 Stati, non solo con Francia e Germania. È la domanda
   di `NAV_LINKS` (titolo, menu, piè di pagina, domande correlate): cambiarla tocca la navigazione,
   che non era nel compito.
3. **«aggiornato il 11 settembre 2026»** su /lavoro (e ovunque la data cada l'8 o l'11): in italiano
   è «l'11». Le frasi sono ventidue ``t`… il ${data}` ``; la correzione giusta è una funzione che
   scriva l'articolo con la data, e cambia ventidue chiavi di traduzione.
4. **Nomi delle regioni**: sulla stessa pagina /regioni il residuo (CPT) scrive «Emilia Romagna» e
   «Friuli Venezia Giulia», la spesa dello Stato (BDAP) «Emilia-Romagna» e «Friuli-Venezia Giulia».
   Va scelta una grafia per il testo del portale, lasciando quella della fonte nei dettagli.
5. **Tre cifre diverse per gli interessi del 2025**: 104,8 mld € (/debito-pubblico, /in-un-grafico:
   riga «Spese per interessi» dei saldi), 105,7 mld € (home: «Oneri del debito pubblico») e 99,2 mld €
   (/le-mie-tasse: missione 034). Le prime due si spiegano a vicenda in una nota; /le-mie-tasse non
   dice quale delle tre usa. Ora dice almeno che è un'autorizzazione; serve una frase che nomini la
   missione e rimandi alle altre due.
6. **Il grafico dei pensionati per occupato** (/pensioni) ha l'asse dal 2006 al 2025 ma la linea
   dal 2009 al 2024; il testo dice bene gli anni, l'asse no. È una questione del grafico, non del
   testo.
7. **Le barre di /in-un-grafico sui redditi** dicono «Fino alla soglia» e «Sopra la soglia» senza la
   cifra: scriverla («Fino a 20.000 €») la ripeterebbe tre volte nella scheda, e la regola delle cifre
   ripetute (SITO-73/74, `scripts/card-checks.ts`) lo vieta. Il titolo nomina la soglia; le barre
   restano come erano.
