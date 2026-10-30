# Arena: crescita

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# Crescita: raccomandazione editoriale

## Domanda e apertura

**Domanda della pagina:** «Cresciamo quanto gli altri?» Per chi arriva da «In un grafico», mantenere subito la stessa misura e poi verificare se il divario riguarda i paesi e i periodi di governo. La progressione è simile a una diagnosi: quadro nel tempo, confronto, verifica per periodi. I dati descrivono andamenti, non ne spiegano le cause.

**Apertura proposta:** «No. Dal T1 2000 al T2 2026 il PIL italiano è cresciuto del 14,6%; quello della UE-27 del 44,7%.» Cifra principale +14,6%, confronto +44,7%. Entrambe sono variazioni calcolate dal portale su indici Eurostat, non percentuali pubblicate direttamente (crescita-diagnosi.md, «I numeri veri dello snapshot»). Nel pattern A2, aggiungere 2–6 barre nominate sulla stessa scala: Italia 14,6; Grecia 21,6; Germania 31,4; UE-27 44,7; Paesi Bassi 48,7; Spagna 56,2. Questi valori e l’affermazione «la crescita più bassa dei 27» sono riportati dalla diagnosi, ma non verificati indipendentemente in questa revisione. Prima di usarli come risposta accertare nello snapshot copertura, periodo e comparabilità dei 27; se non confermati, mostrare in apertura solo Italia e UE-27 e sospendere la conclusione «ultima».

## Filo di domande e grafici

1. **Quanto è cresciuto il PIL dal 2000?** Due linee, Italia e UE-27, entrambe a 100 nel T1 2000 e fino al T2 2026, con nomi a fine linea. Risponde con l’andamento storico e prosegue il grafico di «In un grafico». Didascalia: «Variazioni calcolate dal portale sui valori Eurostat». La serie trimestrale è in `come-va.json`, Eurostat `namq_10_gdp`; tabella annuale nei dettagli è una proposta da controllare per disponibilità e leggibilità, mantenendo tabella completa accessibile. **Passaggio:** se il divario è visibile nel tempo, quanto cambia tra paesi?

2. **E rispetto agli altri paesi?** Se i dati sono confermati, risposta: «Nel periodo, l’Italia ha registrato la crescita cumulata più bassa dei 27 Stati». Barre orizzontali ordinate, con Italia evidenziata e riferimenti nominati; gli altri valori restano in tabella, che rende consultabile l’intera distribuzione. Variazioni calcolate dal portale sullo snapshot `namq_10_gdp`; copertura e comparabilità restano da verificare. Non chiamare UE-27 «media». **Passaggio:** il divario osservato resta uguale nei diversi periodi?

3. **È cambiato da un governo all’altro?** La diagnosi riporta 11 governi su 12 con crescita italiana inferiore a quella UE-27. Presentare il dato come calcolo del portale basato sull’attribuzione temporale dei trimestri ai governi, non come responsabilità: i periodi hanno durate diverse e la tabella non controlla cause o fattori esterni. Tabella di 12 righe, con governo, intervallo e valori Italia/UE-27; non una classifica a barre. Fonte: `namq_10_gdp` e cronologia dei governi, con periodi e calcoli da verificare nello snapshot. **Passaggio:** la nota metodologica spiega punto zero, attribuzione e limiti.

La storia è necessaria per distinguere una variazione di periodo da una tendenza. La diagnosi riporta picco pre-crisi al T1 2008 (109,4) e ritorno sopra quel livello solo al T2 2022: usare il dato solo dopo controllo dello snapshot. È proponibile al massimo una scheda scura con minimo, massimo o salto maggiore calcolato dal codice sui dati, senza cause. Il confronto tra paesi risponde alla domanda; la tabella dei governi ripartisce l’andamento. Non forzare varietà di grafici né inventare storia da un solo anno.

## Testi e metodo

Sostituire la frase corrente, da «Dal T3 2022 …» fino a «… è cresciuta del 4,1%.», con l’apertura breve sopra, dopo verifica dei valori. Correggere anche «la media UE-27» in «il PIL della UE-27» nelle descrizioni italiane e inglesi, secondo `proposte/_altre/testi-e-contenuti.md`, sezione «/crescita e /pressione-fiscale». Spostare l’espansione «PIL: prodotto interno lordo, il valore di tutto ciò che il paese produce» nel metodo/glossario accessibile.

Nel metodo dire che la serie è PIL totale, a prezzi costanti e destagionalizzato, non PIL per abitante; non quantificare l’effetto della popolazione, assente dai dati citati. Specificare che 14,6% e 44,7% sono rapporti calcolati dal portale su indici Eurostat; dato mancante non equivale a zero. Conservare fonte, metodo, tabelle e download accessibili.

## Riutilizzo, conflitti e ordine

Riutilizzare lo scheletro A2 approvato: risposta illustrata, domande numerate, testo a sinistra e grafico a destra su desktop, colonna singola su telefono; movimento delle barre conforme al template e disattivabile con movimento ridotto. La diagnosi propone `renderEchartsTimeLine` per fila degli anni e confronto tra periodi, e riuso di `gdpChange` per non duplicare calcoli. Sono proposte, non modifiche già integrate. Revisionare l’implementazione home A2 sul branch `claude/home-a2` prima di riusare componenti. La dipendenza di progetto è #64 e i componenti condivisi: integrarli prima, poi lavorare su crescita in worktree isolato e draft PR separato. Non sovrascrivere il main locale sporco né includere le sessioni in corso.

La diagnosi raccomanda A senza nuovi dataset. L’alternativa del PIL reale per abitante richiede serie e codice Eurostat non verificati: non prometterne valori. La revisione grafica fornita non documenta un controllo nuovo su crescita. Mockup e rendering citati nella diagnosi non sono verifica indipendente; non si dichiara che i test siano stati rieseguiti. La traduzione inglese completa va redatta e controllata.

**Ordine minimo:** integrare #64 e revisionare il telaio A2; verificare snapshot, calcoli, copertura dei 27 e nomi ufficiali; fissare apertura e metodo; implementare serie storica e confronto con calcoli condivisi; aggiungere tabella governi e traduzioni. Prima di dichiarare finita la UI, verificare dati, accessibilità di tabelle e download, entrambe le lingue e temi a 390, 820 e 1280 px, dettagli aperti e movimento ridotto. Sono verifiche richieste, non eseguite in questa revisione.
