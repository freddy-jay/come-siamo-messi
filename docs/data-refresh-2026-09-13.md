# Aggiornamento delle fonti del 13 settembre 2026

Eseguiti con successo `npm run sync`, `node scripts/sync-territorial-accounts.ts`
e `node scripts/sync-state-spending-regions.ts`. Gli ultimi due script non sono
ancora inclusi nel comando principale. Nessuna nuova fonte o dipendenza aggiunta.
La data di acquisizione indica quando abbiamo letto la fonte; non cambia il
periodo delle osservazioni.

| Snapshot | Esito rispetto ai dati precedenti |
| --- | --- |
| `catalog.json` | 3.659 → 3.667 pubblicazioni, sempre 207 famiglie. Otto nuove pubblicazioni sui pagamenti di luglio 2026; nessuna rimossa. Aggiornati anche metadati di pubblicazioni già presenti. |
| `analyses.json` | Pagamenti 2026 da sei a sette mesi pubblicati. Aggiornati gli aggregati delle opere pubbliche: 565.483 → 566.687 progetti. Gli altri blocchi numerici sono invariati. |
| `wealth.json` | Serie estese dal quarto trimestre 2025 al primo trimestre 2026, con revisioni storiche della fonte. Quote attuali: 60,4% al 10% più ricco e 7,3% alla metà meno ricca. Soglie disponibili per tutti i 17 anni, 2010–2026. |
| `come-va.json` | Lavoro aggiornato al secondo trimestre 2026, con revisioni di osservazioni precedenti. PIL e pressione fiscale invariati. |
| `pensions.json` | Revisioni Eurostat di osservazioni già pubblicate; copertura invariata, fino al 2024. |
| `europe.json` | Revisioni di valori Eurostat già pubblicati. |
| `state-account.json`, `debt.json`, `households.json`, `income.json` | Fonte riletta: dati invariati oltre alla data di acquisizione. |
| `territorial-accounts.json`, `state-spending-regions.json` | Fonte riletta: dati invariati, fino al 2023. |
| `inflation.json` | Serie annuale NIC ricostruita e invariata, fino al 2025. Il dato medio 2025 (+1,5%) è confermato dalla [pubblicazione definitiva ISTAT](https://www.istat.it/comunicato-stampa/prezzi-al-consumo-dicembre-2025/). Il 2026 non è ancora un anno completo. |

La copertura del confronto SIOPE resta di 5.802 comuni in 17 regioni. Lombardia,
Friuli-Venezia Giulia e Sardegna restano fuori dalla serie utilizzabile dal
confronto; i codici mancanti `03`, `06`, `20` sono dichiarati nello snapshot.
Non è una perdita di copertura introdotta da questo aggiornamento. Gli indicatori
sui ritardi delle opere sono elaborazioni del portale e dipendono anche dalla data
di esecuzione dello script, oltre che dalle pubblicazioni della fonte.

## Adattamento del file Banca d’Italia

Il [file ufficiale con ultimo trimestre 2026 Q1](https://www.bancaditalia.it/statistiche/tematiche/conti-patrimoniali/conti-distributivi/Conti-Distributivi-della-Ricchezza-2010q4-2026q1.xlsx)
usa nel foglio `6_threshold_decili` chiavi `N.LE.NWA.<gruppo>.EUR_T` al posto
delle precedenti `N.TH.NWA.<gruppo>.EUR`. Le soglie sono ancora in migliaia di
euro. `scripts/sync-wealth.ts` riconosce entrambe le forme solo in quel foglio e
converte in euro una volta. La validazione ora rifiuta uno snapshot senza soglie
prima di sostituire il file precedente.

Due test di regressione sono stati osservati fallire prima della correzione:
lettura delle nuove chiavi e rifiuto della perdita di tutte le soglie. Dopo la
correzione lo snapshot è stato riscaricato e validato. Il test delle pillole usa
ora un trimestre esplicito nella propria osservazione sintetica, senza dipendere
dal trimestre corrente della fonte.

La pagina della ricchezza dichiara il trimestre nell’apertura e nel valore del
grafico. Le note non descrivono più tutte le osservazioni come dati di fine anno.
Aggiornati anche il testo statico IT/EN e la fonte della home a Banca d’Italia.
Cache degli asset portata a `?v=200`.

## Verifica

- `npm run check`: tutti i passaggi superati, 188 test, nessun errore o test saltato.
- `npm run build`: 117 asset pubblicati nel pacchetto Vercel.
- Verificati in browser la home e la pillola della ricchezza con 60,4% e primo
  trimestre 2026; gli altri tre confronti della home mantengono i periodi comuni.
- Verificato il calcolatore patrimoniale: 178.262 € corrispondono alla mediana,
  766.481 € alla soglia del 10% più ricco, usando i valori della nuova fonte.
- Apertura della pagina della ricchezza verificata a 390, 820 e 1280 px, in IT/EN
  e nei due temi. Periodo del grafico leggibile anche sul telefono in inglese.
- La pillola sul lavoro mostra 23.436.000 occupati di 15–64 anni nel secondo
  trimestre 2026. Definizioni e destagionalizzazione restano dichiarate.

Il dettaglio della verifica della nuova home è in
[`2026-09-13-home-verification.md`](superpowers/plans/2026-09-13-home-verification.md).
