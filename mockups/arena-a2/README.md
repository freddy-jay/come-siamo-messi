# Mockup della sintesi editoriale proposta

[Galleria privata](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site) · [Domande applicate](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/decisioni.html) · [Indice locale](site/index.html)

Aggiornamento del 29 ottobre 2026 richiesto dal proprietario: applicare **Sintesi editoriale proposta**, la revisione editoriale dei primi risultati Arena. La fonte è `synthesis.json`, copia di `docs/design/arena-2026-10-28/storylines.json`: il campo `flow` determina esattamente le domande italiane e il loro ordine. Non è stato svolto un altro torneo e questa revisione non viene presentata come un nuovo vincitore Arena.

17 mockup navigabili, 61 passaggi, italiano e inglese, tema chiaro e scuro. I 16 profili della sintesi sono applicati integralmente. Viaggio di un euro è conservato come percorso aggiuntivo, fuori dalla sintesi. In un grafico mostra la proposta di trasferire i due confronti nelle rispettive pagine, senza rimuovere la pagina di produzione. Il vocabolario conserva 23 voci, indice e ancore.

## Cambiamenti sostanziali

- Crescita: ritorno al livello del primo trimestre 2008, confronto fra paesi e periodi dei governi con durata e variazioni Italia/UE. Pressione fiscale include il confronto storico nei periodi dei governi. Le associazioni temporali non vengono presentate come cause.
- Debito: confronto Italia/UE, due storie separate per euro e quota del PIL, detentori, interessi annuali dell’intera PA da Eurostat D41PAY. Il confronto con gli interessi del bilancio dello Stato usa un pannello distinto.
- Previsto e speso: autorizzato e pagato nel tempo; categorie ordinate per quota pagata; entrate previste confrontate con quelle riscosse.
- Lavoro: tassi 15–64 anni sullo stesso trimestre, distanza dall’UE per sesso e composizione di 100 persone sulla stessa popolazione. La discontinuità italiana del 2018 è segnata senza cancellare l’osservazione ufficiale.
- Disuguaglianza: S80/S20, quote dei quinti, rischio di povertà e soglia annua per un adulto solo. Pensioni: quota del PIL e storia prima delle categorie e dei conteggi di persone. Ricchezza: storia della mediana come secondo passaggio e confronto personale facoltativo alla fine.
- Redditi: apertura semplice, distribuzione in fasce disgiunte, fasce mediane per età, collocamento facoltativo. Le mie tasse usa classi e imposta netta dichiarata MEF osservate, con confronto di quote e ricerca della classe; nessuna simulazione dell’imposta personale.
- Regioni: euro per abitante, scomposizione e storia dello stesso territorio. Il selettore aggiorna risposte, grafici, tabelle e CSV per tutti i 21 territori.
- Europa: confronto fra paesi prima della storia e delle funzioni di spesa. Catalogo: mappa fonti/pagine, perimetri e file verificabili.

## Riproduzione e provenienza

`content/` contiene testi e dati bilingui, con percorsi e formule delle fonti. `evidence/` conserva nuovi dati ufficiali, metadati e script di derivazione come testo. I download verificano il dominio ufficiale prima delle richieste e dei reindirizzamenti. I dati già esistenti rimandano agli snapshot in `public/data/`. L’IRPEF MEF è un dato dichiarato, non una misura degli incassi; le medie dividono l’imposta della classe per tutti i suoi contribuenti. Gli importi MEF sono arrotondati alle migliaia di euro: la somma delle classi differisce di 3.000 euro dal totale pubblicato.

Da questa cartella, `python render_mockups.py` genera `site/`; `python validate_mockups.py` verifica sequenze, classi MEF, collegamenti e CSV. La galleria è HTML statico con font locali. Non aggiunge un passo di build alla produzione.

`arena/` conserva i tornei precedenti come cronologia, non determina più questi mockup. `manifest.json` registra le domande effettive e la provenienza editoriale. `publication.json` registra la pubblicazione della galleria, distinta dal commit del repository principale.

## Verifiche di questo aggiornamento

- `npm run check` verde: build, tipi, lint, formato, controlli dei tipi e 486 test superati.
- 16 sequenze confrontate parola per parola con `flow`; 17 pagine, 38 HTML e 122 CSV; nessun collegamento interno mancante.
- 34 classi MEF ricalcolate indipendentemente dal CSV ufficiale.
- 204 viste: 17 pagine × IT/EN × 390/820/1280 px × chiaro/scuro. Nessun errore JavaScript, HTTP, scorrimento orizzontale, testo tagliato o controllo sotto 44 px. Rapporti in `verification.json`.
- 42 selezioni di territorio, 26 ricerche IRPEF sui confini delle classi e 46 ancore del vocabolario, oltre ai 22 casi dei confronti di reddito e patrimonio. Rapporti in `controls-verification.json` e `data-verification.json`.
- Resa visiva controllata sui fogli di contatto e sulle schermate mobili complete. Eventuali limiti residui del confronto interessi/istruzione sono dichiarati nella proposta di trasferimento.

Questi file aggiornano i mockup. L’applicazione ai moduli delle pagine di produzione resta un lavoro distinto; nessun file della copia principale in lavorazione è stato modificato.

La cattura HTML MEF è conservata in gzip, senza cambiare i byte della risposta originale. I dati di calcolo vengono dal CSV ufficiale separato.
