# Stato delle correzioni della critica di design (2026-09-07)

Riferimenti: `docs/superpowers/reviews/2026-09-07-critica-design.md` (rapporto) e `.json` (470 rilievi confermati).
Branch di lavoro: `claude/critica-design`, PR #6 impilata su `claude/menu-redditi-italia-regioni` (PR #5).

## Fatto e spinto su `claude/critica-design`

| Commit | Contenuto |
| --- | --- |
| `3d37b64` | Componenti condivise: R1 micro-etichette leggibili, R2 slider con `aria-valuenow`/`min`/`max`, R3 barre categoriali governabili da tastiera, R4 `xAxis.max` sulle barre, R5 importi leggibili sotto 520 px, R6 comandi da 44 px, R7 select a una colonna sul telefono, R8 nomi dei governi in verticale, R9 pastiglie di legenda che spengono invece di cancellare, R11 `markLine` continui, R12 tabelle `.europe-table` con intestazione agganciata, R13 palette storica senza rosso bandiera e senza riciclo dei colori. `npm run check` verde, 125 test. |
| `e75b56a` | `public/favicon.png` rigenerata con angoli trasparenti (era senza canale alpha, angoli bianchi nella barra delle schede) e nuovo `public/apple-touch-icon.png` opaco 180x180, con `site-assets.json` e `.vercelignore` aggiornati. |

## Deciso e non ancora applicato: l'Italia è azzurra

Decisione del proprietario del 2026-09-07: nei grafici dove compaiono altri paesi l'Italia va in **`#0066cc`**, il blu primario "Blu Italia" del design system della PA (https://designers.italia.it/design-system/fondamenti/colori/). Il verde `#164f36` resta il colore del sito ovunque non ci siano altri paesi.

Da applicare in `public/europe.js`, `public/come-va.js`, `public/europe-model.js` e nella riga `.europe-table .is-italy` di `public/styles.css`:

1. Italia `#0066cc` su linee, barra della classifica, `markPoint`, pastiglie di legenda.
2. Linea dell'Italia nettamente più spessa delle altre e sopra le altre.
3. Colori fissi per paese, uguali su tutte le pagine (mappa condivisa in `europe-model.js`); nessun altro blu o azzurro nella palette; UE-27 e area euro in grigio `#5f6c65` con tratto diverso.
4. Palette verificata con il validatore della skill `dataviz`:
   `node validate_palette.js "#0066cc,<tinte>,#5f6c65" --mode light --pairs all --surface "#f7f5ef"`.
   La palette attuale (`#1f4fa8,#d35400,#a83f8c,#8a6d00,#6b4a2a`) **non passa**: `#8a6d00` contro `#d35400` ΔE 0,6 in protanopia, `#5f6c65` contro `#6b4a2a` ΔE 10,6 a vista normale.

Lavoro iniziato e salvato, non verificato, sul branch `worktree-agent-a96829e7f1e30a5a5` (commit `611e987`).

## Correzioni per pagina: lavoro interrotto a metà

Ogni pagina aveva un agente in un worktree separato, con i rilievi confermati estratti pagina per pagina. La sessione è finita prima della verifica e del merge. Nessuno di questi branch è stato unito a `claude/critica-design`.

| Pagina | Branch locale | Stato |
| --- | --- | --- |
| previsto-e-speso | `worktree-agent-aeed15d64261d65b7` | commit `6d552af` più salvataggio `87d7706` |
| pensioni | `worktree-agent-a09935b658ca5552d` | commit `c8302b8`, completo secondo l'agente |
| catalogo | `worktree-agent-aac7470e04916ab13` | commit `d1237ce`, completo secondo l'agente |
| redditi | `worktree-agent-af2b0e3dfcdbb8dd3` | commit `26a892d`, completo secondo l'agente |
| index | `worktree-agent-ab303f70b1ab091c3` | salvataggio `00e0f2d`, non verificato |
| le-mie-tasse | `worktree-agent-a70999ffe5bfd5db4` | salvataggio `eaad13f`, non verificato |
| ricchezza | `worktree-agent-a1cd51c4866cbc566` | salvataggio `508b460`, non verificato |
| regioni | `worktree-agent-a446a0afd4394cdd2` | salvataggio `8ccf19b`, non verificato |
| europa, debito-pubblico, lavoro, crescita, pressione-fiscale | nessuno | non iniziate: aspettavano il merge dell'azzurro, perché toccano gli stessi due file |

## Come riprendere

1. Applicare l'azzurro (`worktree-agent-a96829e7f1e30a5a5`), verificarlo a 390 e 1280 px, unirlo a `claude/critica-design`.
2. Unire un branch per volta con `npm run check` dopo ogni merge; conflitti attesi in coda a `public/styles.css` e `public/i18n/en.js` (attenzione: `en.js` ha fine riga CRLF).
3. Rifare le pagine mancanti (europa, debito-pubblico, lavoro, crescita, pressione-fiscale) con lo stesso schema: istruzioni in `wave1-prompt.md` dello scratchpad di sessione, rilievi in `findings/<pagina>.md`.
4. Alzare `?v=` da 132 a 133 in tutte le pagine una volta sola, rifare gli screenshot a 390 e 1280 px, poi aggiornare la descrizione di PR #6.

## Rimasto fuori per scelta

- Rilievi che richiedono dati nuovi (esempio: segnalare la rottura di serie 1994-1995 delle pensioni, che vorrebbe un campo in `pensions.json`).
- Ridisegni di struttura (mazzi di domande nuovi, grafici in più, serie aggiunte a una scena): vanno proposti al proprietario, non applicati di iniziativa.
- Governi con fascia più stretta di 15 px a 390 px (Letta, Gentiloni, Conte I e II): restano senza nome scritto, raggiungibili dal tooltip e dal menu di evidenziazione.
- Su `/crescita` e `/pressione-fiscale` le due tessere numeriche restano sull'Italia anche quando si spegne la linea dell'Italia: è una scelta editoriale, non un difetto della legenda.
