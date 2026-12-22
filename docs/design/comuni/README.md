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
  const path = req.url.split('?')[0]
  if (path === '/comuni-2025.json') return createReadStream('docs/design/comuni/comuni-2025.json').pipe(res)
  if (path !== '/comuni') return server.emit('request', req, res)
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  createReadStream('docs/design/comuni/mockup.html').pipe(res)
}).listen(43820, '127.0.0.1')
JS
```

L’HTML contiene le figure e le tabelle iniziali. Usa il menu e il piede di pagina resi da `src/site/app/nav.ts`, con la voce Comuni e la fonte SIOPE solo nella copia locale. Carica i caratteri, i colori, i controlli e i disegni da `/styles.css` e dai moduli del sito. Senza JavaScript restano leggibili anche lo scontrino di Roma, i dettagli e la linea statica. L’unico file di dati letto nel browser è l’indice dei prezzi già presente nel sito.

## Le sei scelte

1. **Per che cosa pagano i comuni?** Le cinque pile di `.coin-stacks.is-five` hanno la stessa base e lo stesso spessore di moneta. La quota più alta, beni e servizi, ha il blu della risposta. Le altezze usano gli importi in euro. Le cifre stampate sono 41,6 + 24,5 + 15,9 + 9,3 + 8,7 = 100. Nei dettagli si vedono anche gli interi della consegna, che arrotondati separatamente fanno 101. Il residuo è calcolato prima degli arrotondamenti. I 2,8 miliardi di rimborsi di prestiti compaiono solo nella spiegazione del perimetro.
2. **E il tuo comune?** Due barre `.scale-bars.is-pair` sulla stessa scala da 0 a 2.500 € per residente. All’apertura il comune mediano, 1.449 €, si confronta con il totale nazionale diviso per la popolazione, 1.515 €. Così il confronto è informativo anche prima della scelta. Per questo piccolo scarto il tratteggio faceva apparire identiche le barre. Restano visibili le due lunghezze e i 66 € di distanza in parole. Dopo la scelta il comune prende la prima barra e la mediana diventa il riferimento. Il colore indica il soggetto, senza giudizi sui servizi.
3. **Dove vanno i soldi del tuo comune?** Lo scontrino `.receipt` lascia spazio ai nomi lunghi, allinea i centesimi e ordina le dodici singole voci più alte. La più alta occupa tutta la larghezza. Una riga separata somma le altre, fuori dalla graduatoria. Ogni `details.bar-row-more` si apre anche da tastiera e mostra codice, nome SIOPE e totale pagato. In assenza di scelta si vede Roma, esplicitamente come esempio. Alla mediana non corrisponde necessariamente un ente. Per i rifiuti Roma ha pagato 947.118.482,15 €, pari a 344,75 € per residente.
4. **Quando pagano i comuni italiani?** Dodici colonne di `.rank-strip.is-columns` mantengono l’ordine dei mesi e partono da zero. La variante locale `.is-monthly` serve a nominare tutti i mesi e a graduare l’asse in miliardi, senza la metà negativa delle colonne per gli scarti. A 390 px resta la cifra di dicembre, a 820 e 1280 si leggono tutte. La tabella offre sempre i dodici importi. All’apertura le colonne mostrano i soli titoli 1 e 2, come le monete della prima domanda: dicembre è il massimo, con 12,15 miliardi. Il selettore passa a tutti i pagamenti (16,84 miliardi a dicembre, inclusi rimborsi dei prestiti e partite di giro) sulla stessa scala da 0 a 20 miliardi.
5. **È sempre stato così?** Una linea da zero con `renderEchartsTimeLine` mostra nove anni completi. Il comando globale `mountEuroSwitch` sostituisce la serie, così si segue una sola linea anche sul telefono. Fra 2017 e 2025 la differenza passa da 468 € per residente a 245 € ai prezzi del 2025. Il portale applica il rapporto fra indice NIC 2025 e indice NIC dell’anno, prima di arrotondare. Le altre schede riguardano il 2025, anno base, e restano uguali.

6. **E rispetto a tutti gli altri comuni?** Aggiunta il 21 dicembre 2026 su richiesta del proprietario. Un selettore «Per residente / In totale» cambia la misura di tutta la scheda. La cifra in evidenza è il posto del comune scelto nella domanda 2 (Roma come esempio senza scelta), contato dal valore più alto: Roma è 1.989ª su 7.896 per residente e 1ª in totale. Sotto, la barra di `.class-place` (la stessa di /redditi e /le-mie-tasse) mette tutti i 7.896 comuni in ordine dal valore più alto al più basso, nello stesso verso del posto, e segna il comune con una freccia; la chiave dice quanti comuni su 100 hanno pagato di più e quanti meno, mai «0,0» o «100,0» quando non è vero. Poi `.rank-bars` con i 10 comuni più alti e il comune scelto in fondo se non è fra loro, ogni nome con la sigla e i residenti, su una scala da zero. La linea del comune mediano non c’è: accanto a barre 25-80 volte più lunghe i lettori non riuscivano a collocarla. Per residente i primi dieci hanno tutti meno di 340 residenti: le barre restano vere e la riga dei residenti lo fa vedere senza aggiungere testo. Nei dettagli una tabella filtrabile (50 righe alla volta) e il CSV di tutti i comuni con le due misure. I dati sono in `comuni-2025.json`: pagamenti SIOPE 2025, titoli 1 e 2, per codice ISTAT, con i residenti ISTAT al 1° gennaio 2025; gli enti SIOPE sono collegati ai codici ISTAT per codice e nome, con i codici sardi del 2026 ricondotti a quelli del 2025.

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

- **Arrotondamento nazionale.** Il rapporto esatto è 1.514,998 €. Le cifre per residente si arrotondano all’euro più vicino: 1.515 € in apertura, nel riferimento italiano e sulle etichette della linea, 63 € di scarto dalla mediana. La mediana, ricalcolata con i residenti ISTAT al 1° gennaio 2025 su tutti i 7.896 comuni, è 1.448,51 €, cioè 1.449 € (la consegna diceva 1.452 € con la popolazione dell’anagrafica SIOPE).
- **Ricerca completa.** Il prototipo copre due comuni. Per l’elenco nazionale restano da verificare omonimie, nomi bilingui, fusioni e comuni senza popolazione. In assenza del divisore va indicata l’indisponibilità. Per valori oltre 2.500 € occorre alzare il limite di entrambe le barre, senza tagliare quella più lunga.
- **Lingua.** La prova è solo in italiano. Il collegamento EN porta alla home inglese.
- **Indice Git locale.** Il sandbox impedisce a Git di creare `index.lock` e `HEAD.lock` in questo worktree. Il commit usa un indice temporaneo. Se `git status` mostra gli otto file del prototipo sia come eliminati dall’indice sia come nuovi, `git restore --staged -- docs/design/comuni` fuori dal sandbox riallinea solo queste voci al commit e lascia intatti i file. Il problema riguarda solo questo worktree.
