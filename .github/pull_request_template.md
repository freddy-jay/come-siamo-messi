<!--
Titolo in Conventional Commits, per esempio: feat(pensioni): quanti occupati per ogni pensionato.
PR impilata: la prima riga dice su quale PR poggia.
La procedura completa, con i comandi e che cosa vuol dire "passa": .claude/skills/preparing-a-merge/SKILL.md
e le skill che richiama, una per controllo.
-->

## Cosa cambia

## Perché

## Verifica

- `npm run check`: `ℹ tests … · ℹ pass … · ℹ fail 0` (la base ne ha …)
- Revisione del codice:
- `npm run verifica:visiva`, ramo e produzione:
- Schermate, tutte aperte e lette scheda per scheda, a tutta altezza:

| Pagina | 390 chiaro | 390 scuro | 820 chiaro | 820 scuro | 1280 chiaro | 1280 scuro | 1440 chiaro | 1440 scuro | EN 390 |
|---|---|---|---|---|---|---|---|---|---|
| /… | | | | | | | | | |

- Revisione del design (rilievi e verdetto per pagina):
- Misure a 390 px, main e PR:
- Interazioni provate:
- Numeri nuovi e loro fonte:
- Conflitti risolti, file per file:

## Resta aperto

## Prima del merge

- [ ] Una funzione sola; se la PR è impilata, la base è nominata nella prima riga (`preparing-a-merge`, passo 1)
- [ ] `npm run check` verde, CI verde sull'ultimo commit (`check` e Vercel), test non meno della base, nessun test allentato; commit spinti a gruppi, non uno per uno (`preparing-a-merge`, passo 2 e «CI minutes»)
- [ ] Revisione del codice: `/code-review high`, rilievi smistati, confermati corretti, respinti elencati (`reviewing-a-pr`)
- [ ] Pagine toccate e loro link profondi a 390, 820, 1280 e 1440 px, chiaro e scuro, più EN a 390: ogni scheda letta a tutta altezza con i dettagli aperti, `npm run verifica:visiva` senza rilievi nuovi (spazio vuoto, cifre ripetute, richieste fallite, scorrimento laterale, console); anteprime e rami combinati sulla build del deploy (`verifying-visuals`)
- [ ] Revisione del design sulla build del deploy, con la griglia A-H: nessun bloccante, nessun rilievo maggiore aperto, CLS al massimo 0,05 (`reviewing-design`)
- [ ] Sul telefono il titolo è la domanda di `NAV_LINKS`, la frase con il numero vero viene prima di ogni comando, ogni cifra ha una casa sola nella scheda, si legge in una passata, niente trattino lungo, gergo spiegato, nessun modo nuovo di navigare (`checking-readability`)
- [ ] Solo se la PR aggiunge una pagina, o aggiunge, toglie o riordina le sue sezioni: lettura alla cieca sezione per sezione, con la tabella dei passaggi e i limiti (`blind-reading-a-page`)
- [ ] `npm run e2e` verde sul proprio computer e ogni comando delle pagine toccate provato a mano, confrontato con `docs/comportamento-atteso.md` (`testing-interactions`)
- [ ] Solo se la PR tocca pagine, grafici o moduli condivisi: suite e2e in CI verde sull'ultimo commit, avviata una volta sola a lavoro finito con l'etichetta `e2e` (o «Run workflow»), mai a ogni push (`preparing-a-merge`, passo 11)
- [ ] Fonte dichiarata, controllo `OFFICIAL_HOST` per un dominio nuovo, calcoli del portale etichettati, "n.d." e non 0, nessuna percentuale su base negativa o che cambia segno, "spese autorizzate" e mai "ha speso" (`checking-data-honesty`)
- [ ] `node scripts/i18n-keys.ts --missing` stampa `{}`, clone in `public/en/`, asset e sitemap per una pagina nuova, documenti aggiornati, `?v=` più alto di quello di `main` (`preparing-a-merge`, passo 9)
- [ ] Dopo un aggiornamento dalla base: check di nuovo, righe risolte rilette, pagine del conflitto riverificate, ogni risoluzione scritta qui sopra (`preparing-a-merge`, passo 10)
- [ ] Merge solo con l'OK del proprietario: squash con titolo in Conventional Commits, PR impilate spostate su `main`, ramo cancellato, pagine controllate in produzione a 390 px (`preparing-a-merge`, passo 11)
