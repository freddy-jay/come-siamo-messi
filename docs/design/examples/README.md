# Esempi visuali della proposta

![Home proposta, desktop e tema chiaro](screenshots/home-it-1280-light.png)

<img src="screenshots/debt-it-390-dark.png" width="300" alt="Debito proposto, telefono e tema scuro">

Aprire [home IT](index.html), [home EN](index-en.html),
[Debito IT](debt.html) o [Debito EN](debt-en.html) nel browser.
Funzionano come file locali: CSS, font e token hanno percorsi relativi al repository.
Se il browser limita le risorse locali, servirli con un server statico dalla
radice del repository e aprire `/docs/design/examples/index.html`.
`npm start` serve solo `public/`, quindi non espone questi esempi.

La fascia «Proposta visuale» è uno strumento di revisione, non parte del prodotto.
Permette di cambiare pagina, lingua e tema. Il tema non viene salvato:
una nuova pagina parte chiara. Menu, collegamenti e dettaglio della tabella sono
HTML nativo; non ci sono script o dipendenze nuove. I link esterni del catalogo
aprono il sito attuale. I selettori di anno, misura, confronto e rivalutazione
restano nel piano: non fingiamo che siano implementati in queste tavole.

## Che cosa valutare

- **Home:** un fatto principale con grafico; tre risposte secondarie; indice delle
  domande accessibile in verticale. Nessun carosello obbligatorio.
- **Debito:** stock prima degli interessi; risposta e grafico trattano la stessa
  misura; provenienza e limite visibili; dati esatti raggiungibili in tabella.
- **Entrambe:** stessi ruoli visivi, una colonna fino a 991 px e due da 992 px;
  gerarchia conservata nelle versioni inglesi e nel tema scuro.

La home include il catalogo completo; il tema propone tre prossime domande.
Le spiegazioni delle tavole illustrano la
struttura: non sostituiscono tutti gli strumenti delle pagine attuali.

## Dati congelati, non aggiornati durante la ricerca

Base `main@5f38135`, letta il 16 settembre 2026.
La ricerca sui siti di riferimento non è stata usata come fonte dei dati italiani.

| Elemento | Provenienza nel repository | Regola |
|---|---|---|
| Debito 3.095,9 miliardi € e 137,1% PIL, 2025 | `public/data/debt.json`, `stock[year=2025].euro/gdpShare` | Valori pubblicati; arrotondamento a un decimale |
| Linea 2017–2025 e tabella | Stesso file, `stock` | Nove osservazioni annuali; scala lineare 0–3.500 miliardi; nessun riempimento |
| +128,9 miliardi dal 2024 | `(3095887600000 - 2967004100000) / 1e9` | Elaborazione del portale dichiarata accanto al numero |
| Pensioni 331,9 miliardi, 2023 | `public/data/pensions.json`; stessa risposta della home in `app/questions.ts` | Vecchiaia, superstiti e invalidità |
| Spese autorizzate 941,6 miliardi, 2025 | `public/data/state-account.json`, `series[year=2025].actual.finalSpending` | Il campo si chiama `actual`, ma qui è previsione definitiva, non pagato |
| Classe mediana 20.000–26.000 €, anno d'imposta 2024 | `public/data/income.json`; risposta di `app/questions.ts` | Elaborazione del portale; classe, non stima puntuale della mediana |

Questi importi descrivono gli snapshot del commit, non garantiscono di essere
gli ultimi numeri pubblicati dagli enti. Nessuna fonte è stata risincronizzata.
Prima della produzione, usare i modelli/formatter già presenti: non copiare
le cifre statiche dagli HTML.

## Limiti intenzionali

Esempi di gerarchia, layout e leggibilità, non una migrazione funzionante.
Nessun cambiamento a `src/`, `public/`, manifest o dipendenze di produzione.
L'HTML bilingue è scritto nelle tavole; in produzione le stringhe dinamiche
passano da `t` e `src/site/i18n/en.ts`.

Font e colori vengono dai file già presenti. La foglia di stile dimostrativa
duplica soltanto i ruoli necessari; non è un secondo sistema da importare in
produzione. I risultati della verifica sono in [verification.md](../verification.md).
