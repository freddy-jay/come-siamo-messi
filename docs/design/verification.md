# Verifica della proposta

16 settembre 2026. Base `main@5f38135`, ramo `work/design-principles`.
Questa verifica riguarda documentazione ed esempi, non una migrazione del sito.

## Repository

- `npm run check`: **172 test passati**, zero fallimenti, zero saltati.
  Build, typecheck, lint, format e controllo degli escape completati.
- Verificati direttamente gli importi delle tavole contro gli snapshot:
  stock e rapporto al PIL 2025, variazione dal 2024, pensioni 2023,
  spese autorizzate 2025, classe mediana e anno d'imposta 2024.
- Verificati i 18 valori numerici della tabella 2017–2025 in ciascuna lingua.
- Nessuna modifica a sorgenti, dati, stile, dipendenze o manifest di produzione.
  `?v=` invariato perché non cambia alcun asset del sito.

## Browser

Browser integrato Chromium; viewport verificata via DOM, non dedotta dalla
dimensione della finestra. I PNG registrano il **primo schermo** a 844 px di
altezza. Sono screenshot di HTML reale, non immagini generate.

| Pagina | 390 chiaro/scuro | 820 chiaro/scuro | 1280 chiaro/scuro |
|---|---|---|---|
| Home IT | Verificati | Verificati | Verificati |
| Home EN | Verificati | Verificati | Verificati |
| Debito IT | Verificati | Verificati | Verificati |
| Debito EN | Verificati | Verificati | Verificati |

24 stati: un H1 per pagina, nessuno scorrimento orizzontale della pagina,
risposta, periodo e limite leggibili, scala e serie conservate, nessun taglio
osservato nelle intestazioni. Screenshot in [examples/screenshots](examples/screenshots/);
misure raccolte in [checks.json](examples/screenshots/checks.json).

Ulteriori prove:

- Tutte e quattro le pagine a 320 CSS px: nessun overflow orizzontale.
- Dettaglio metodo/tabella aperto in IT a 390 px e in EN a 320 px, nei due
  temi per EN: intestazioni e valori leggibili.
- `summary` utilizzabile con Spazio; focus visibile, apertura/chiusura nativa.
- Tema chiaro/scuro con label cliccabile; link Home/Debito/IT/EN e menu nativi.
- Sezioni inferiori della home osservate a 390, 820 e 1280 px nei due temi.
- Testo e colori effettivamente renderizzati misurati:

| Coppia | Chiaro | Scuro |
|---|---:|---:|
| Testo principale / pagina | 12,58:1 | 16,67:1 |
| Nota / pagina | 6,73:1 | 7,64:1 |
| Link / pagina | 5,33:1 | 7,10:1 |
| Testo CTA / sfondo CTA | 5,57:1 | 5,35:1 |

Valori in [contrast.json](examples/screenshots/contrast.json).
Queste misure coprono i ruoli elencati, non ogni combinazione del sito.

## Limiti dichiarati

Nessun test con utenti o screen reader, nessuna certificazione WCAG.
Il reflow a 320 CSS px non equivale a un test completo dello zoom/testo al 200%.
Le tavole non simulano i fetch, gli errori di rete, i selettori di dati o la
condivisione di stato: quei comportamenti sono nel piano delle PR future.

I numeri sono congelati agli snapshot della base: non è stata verificata la
freschezza delle serie presso gli enti. I siti di ispirazione sono evidenza
di pattern e linee guida, non fonti dei dati italiani.

Il comando di controllo del repository non valida l'HTML/CSS dimostrativo in
`docs/`: per questi file valgono l'ispezione visuale, le misure DOM e il
controllo dei riferimenti locali. Non sono state aggiunte dipendenze di test.
