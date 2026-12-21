# Quanto spende il mio comune?

[Prototipo italiano](mockup.html) per il gruppo «Dove ti collochi?». La risposta apre la pagina. Le prime monete spiegano come si dividono i pagamenti, la ricerca porta al singolo comune e le ultime due domande tornano all’Italia. Il percorso si chiude con [la domanda sulle regioni](https://www.comesiamomessi.it/regioni).

| Larghezza | Tema chiaro | Tema scuro |
| --- | --- | --- |
| 390 px | [Telefono](shots/390-light.png) | [Telefono](shots/390-dark.png) |
| 820 px | [Tablet](shots/820-light.png) | [Tablet](shots/820-dark.png) |
| 1280 px | [Computer](shots/1280-light.png) | [Computer](shots/1280-dark.png) |

## Come provarlo

Dalla radice del progetto, con Node 24 e le dipendenze installate, eseguire il blocco seguente e aprire [la pagina locale](http://127.0.0.1:43820/comuni). Il server intercetta solo `/comuni` e serve il resto da `public/`. Non occorre copiare il prototipo fra le pagine del sito.

```sh
npm run build:site
COME_SIAMO_MESSI_NO_LISTEN=1 node --input-type=module <<'JS'
import { server } from './server.ts'
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'

createServer((req, res) => {
  if (req.url.split('?')[0] !== '/comuni') return server.emit('request', req, res)
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  createReadStream('docs/design/comuni/mockup.html').pipe(res)
}).listen(43820, '127.0.0.1')
JS
```

L’HTML contiene le figure e le tabelle iniziali. Usa il menu e il piede di pagina resi da `src/site/app/nav.ts`, con la voce Comuni e la fonte SIOPE solo nella copia locale. Carica i caratteri, i colori, i controlli e i disegni da `/styles.css` e dai moduli del sito. Senza JavaScript restano leggibili anche lo scontrino di Roma, i dettagli e la linea statica. L’unico file di dati letto nel browser è l’indice dei prezzi già presente nel sito.

## Le cinque scelte

1. **Per che cosa pagano i comuni?** Le cinque pile di `.coin-stacks.is-five` hanno la stessa base e lo stesso spessore di moneta. La quota più alta, beni e servizi, ha il blu della risposta. Le altezze usano gli importi in euro. Le cifre stampate sono 41,6 + 24,5 + 15,9 + 9,3 + 8,7 = 100. Nei dettagli si vedono anche gli interi della consegna, che arrotondati separatamente fanno 101. Il residuo è calcolato prima degli arrotondamenti. I 2,8 miliardi di rimborsi di prestiti compaiono solo nella spiegazione del perimetro.
2. **E il tuo comune?** Due barre `.scale-bars.is-pair` sulla stessa scala da 0 a 2.500 € per residente. All’apertura il comune mediano, 1.452 €, si confronta con il totale nazionale diviso per la popolazione, 1.514 €. Così il confronto è informativo anche prima della scelta. Per questo piccolo scarto il tratteggio faceva apparire identiche le barre. Restano visibili le due lunghezze e i 62 € di distanza in parole. Dopo la scelta il comune prende la prima barra e la mediana diventa il riferimento. Il colore indica il soggetto, senza giudizi sui servizi.
3. **Dove vanno i soldi del tuo comune?** Lo scontrino `.receipt` lascia spazio ai nomi lunghi, allinea i centesimi e ordina le dodici singole voci più alte. La più alta occupa tutta la larghezza. Una riga separata somma le altre, fuori dalla graduatoria. Ogni `details.bar-row-more` si apre anche da tastiera e mostra codice, nome SIOPE e totale pagato. In assenza di scelta si vede Roma, esplicitamente come esempio. Alla mediana non corrisponde necessariamente un ente. Per i rifiuti Roma ha pagato 947.118.482,15 €, pari a 344,75 € per residente.
4. **Quando paga?** Dodici colonne di `.rank-strip.is-columns` mantengono l’ordine dei mesi e partono da zero. La variante locale `.is-monthly` serve a nominare tutti i mesi e a graduare l’asse in miliardi, senza la metà negativa delle colonne per gli scarti. A 390 px resta la cifra di dicembre, a 820 e 1280 si leggono tutte. La tabella offre sempre i dodici importi. Il selettore della prova confronta due perimetri sulla stessa scala da 0 a 20 miliardi. La serie fornita comprende tutti i pagamenti, inclusi i rimborsi, e raggiunge 16,84 miliardi a dicembre. Per i soli titoli 1 e 2 dicembre resta il massimo, con 12,15 miliardi.
5. **È sempre stato così?** Una linea da zero con `renderEchartsTimeLine` mostra nove anni completi. Il comando globale `mountEuroSwitch` sostituisce la serie, così si segue una sola linea anche sul telefono. Fra 2017 e 2025 la differenza passa da 468 € per residente a 245 € ai prezzi del 2025. Il portale applica il rapporto fra indice NIC 2025 e indice NIC dell’anno, prima di arrotondare. Le altre schede riguardano il 2025, anno base, e restano uguali.

## Ricerca e movimento

Il campo `.field-box` incorpora la lente di `.search-field`, l’etichetta e un campo di ricerca con suggerimenti nativi (`datalist`). Provare **Roma (RM)** e **Cilavegna (PV)**. Funziona anche il nome completo senza sigla, indipendentemente da maiuscole e accenti. Una corrispondenza aggiorna insieme confronto, scontrino e CSV. Una ricerca senza risultati lo segnala nel campo e conserva l’ultima scelta. Svuotare il campo o premere Esc ripristina la mediana e l’esempio di Roma. Il nome resta nella pagina, senza invii, salvataggi o parametri nell’indirizzo.

I disegni sono completi fin dal primo istante. `bindReveals` applica una sola volta l’accento di luminosità `mark-emphasis` di 0,8 s al segno di risposta quando il disegno entra in vista. Le pile già visibili all’apertura restano ferme. Cambi di comune, perimetro e prezzi sono immediati. ECharts ha le animazioni disattivate. Con `prefers-reduced-motion: reduce` non partono accenti, transizioni o scorrimento animato.

## Dati e verifiche

- [SIOPE](https://www.siope.it/), MEF-RGS e Banca d’Italia, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.it). File del 19 dicembre 2026. Per le voci dei due comuni si usano le [uscite 2025](https://www.siope.it/documenti/siope2/open/last/SIOPE_USCITE.2025.zip) e le [anagrafiche](https://www.siope.it/documenti/siope2/open/last/SIOPE_ANAGRAFICHE.zip). Gli indirizzi `last` possono cambiare contenuto. Per l’Italia, in «Aggregati», selezionare Comuni, Pagamenti, senza filtri territoriali, frequenza annuale o mensile. I dodici mesi dei titoli 1 e 2 tornano al centesimo con il totale di 89.299.232.113,93 €.
- Popolazione [ISTAT ricostruita](https://demo.istat.it/app/?i=RIC&l=it) per 2017 e 2018 e [residenti al 1° gennaio](https://demo.istat.it/app/?i=POS&l=it) dal 2019. Nel 2025 i divisori sono 58.943.464 per l’Italia, 2.747.290 per Roma e 5.391 per Cilavegna. Per i prezzi si usa l’[indice ISTAT NIC](https://www.istat.it/tavole-di-dati/prezzi-al-consumo-dati/) di `public/data/inflation.json`. Le tabelle e i CSV distinguono gli importi di fonte dai calcoli del portale.
- Due cicli di lettura alla cieca con sette agenti indipendenti per ciclo, solo schermate delle schede a 390 px. Nel primo il cambio di unità fra i 947 milioni e lo scontrino rallentava la lettura. La cifra in evidenza ora è per residente. Nel secondo ciclo tutte le risposte erano corrette (7/7 per ciascun disegno). Tutti hanno impiegato un momento per distinguere il comune mediano dal proprio. Le altre quattro risposte sono state immediate.
- Playwright in Chromium, temi chiaro e scuro, controlli con dettagli aperti e chiusi a 390, 820, 1280 e 1440 px. Provati i due comuni, l’assenza di risultati, il ripristino, le righe da tastiera, i due perimetri, la rivalutazione, i CSV, il cambio di tema, il movimento ridotto e la lettura senza JavaScript. Le sei immagini mostrano lo stato iniziale. Il controllo automatico segnala spazio libero tra le righe dello scontrino e accanto ai comandi su schermi larghi. Le figure occupano tutta la larghezza disponibile.
- `npm run check` con Node 24 ha superato 652 test in una copia temporanea del progetto collegata allo stesso riferimento Git. Nel worktree il compilatore cercava di scrivere `tsconfig.site.tsbuildinfo` nella cartella superiore, fuori dall’area scrivibile.

## Questioni aperte

- **Arrotondamento nazionale.** Il rapporto esatto è circa 1.514,998 €. Per rispettare la frase della consegna si mostra la parte intera in apertura, nel riferimento italiano e sulle etichette della linea. Arrotondando all’euro più vicino si avrebbero 1.515 € e 63 € di scarto dalla mediana. Prima di pubblicare va scelta una regola comune. La mediana di 1.452 € è quella della consegna, da verificare sull’insieme degli enti con popolazione disponibile.
- **Ricerca completa.** Il prototipo copre due comuni. Per l’elenco nazionale restano da verificare omonimie, nomi bilingui, fusioni e comuni senza popolazione. In assenza del divisore va indicata l’indisponibilità. Per valori oltre 2.500 € occorre alzare il limite di entrambe le barre, senza tagliare quella più lunga.
- **Perimetro e lingua.** Per la pagina pubblica è prevista solo la serie mensile dei titoli 1 e 2. Il titolo al singolare può far pensare al comune scelto, mentre la serie fornita riguarda l’Italia. Se resta nazionale, valutare «Quando pagano i comuni italiani?». La prova è solo in italiano. Il collegamento EN porta alla home inglese.
- **Indice Git locale.** Il sandbox impedisce a Git di creare `index.lock` e `HEAD.lock` in questo worktree. Il commit usa un indice temporaneo. Se `git status` mostra gli otto file del prototipo sia come eliminati dall’indice sia come nuovi, `git restore --staged -- docs/design/comuni` fuori dal sandbox riallinea solo queste voci al commit e lascia intatti i file. Il problema riguarda solo questo worktree.
