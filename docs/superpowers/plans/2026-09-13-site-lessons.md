# Site lessons implementation plan

**Goal:** trasformare tutto il sito nel sistema di pillole e lezioni approvato,
con un percorso separato per i dati immediati.

**Architecture:** modelli e calcoli puri in src/site/learning; un lettore comune
montato da app.ts; dati completi caricati alla richiesta. Home come catalogo
dei percorsi; /conti preserva tutti gli strumenti dell'attuale home.

**Tech stack:** HTML, CSS con token, TypeScript stretto, Node 24, ECharts esistente.
**Spec:** ../specs/2026-09-13-site-lessons-design.md.
**Execution:** inline, senza delegazione. Le autorizzazioni e i vincoli del
repository prevalgono sulle cerimonie delle skill.

## 1. Contratti e navigazione

- [x] Testare readLessonLocation e lessonHref: vista dati, passi validi, URL
  malformati, prefisso inglese, parametri dei dati preservati.
- [x] Implementare types.ts e model.ts in src/site/learning, senza DOM.
- [x] Testare grafici con valori null, negativi, basi zero e confronti coerenti.

## 2. Contenuti di tutti i temi

- [x] household-courses.ts: ricchezza, redditi e tasse, con dati Banca d'Italia,
  MEF e bilancio; verificare mediana/media, classi e natura delle stime.
- [x] state-courses.ts: conti, previsto/speso, debito e pensioni; verificare
  stanziamenti/pagamenti, consistenza/flusso e universi pensionistici.
- [x] comparison-courses.ts: Europa, regioni, lavoro, crescita e pressione
  fiscale; verificare unità, date comuni, segni e assenza di causalità politica.
- [x] source-courses.ts: catalogo, pubblicazioni/famiglie e limiti di copertura.
- [x] loader.ts seleziona guardie e builder per tema. Ogni builder riceve t e
  locale e restituisce LearningCourse; nessun import del DOM nei builder.
- [x] test/learning-courses.test.ts carica gli snapshot reali e controlla
  copertura, fonti, periodi e almeno tre passi distinti per tutti i temi.

## 3. Lettore e integrazione del sito

- [x] reader.ts rende fatto, confronto, spiegazione, fonte, indice e navigazione
  libera; gli URL rappresentano la vista e il passo, con popstate.
- [x] Integrare il lettore in app.ts con inizializzazione differita della vista
  dati e menu/tema subito disponibili, senza duplicare i listener.
- [x] Spostare i conti in public/conti.html e public/en/conti.html; convertire
  entrambe le home in cataloghi dei percorsi e preservare gli ancoraggi storici.
- [x] learning.css riusa token e segue il mockup a 390, 820, 1280 px.
- [x] Modificare tutte le pagine, nav e traduzioni, con accesso diretto ai dati.

## 4. Verifica e pubblicazione

- [x] Allineare manifest, .vercelignore, sitemap, llms, README e analyses.
- [x] Aggiornare le prove dei conti perché verifichino la nuova pagina /conti.
- [x] Eseguire npm run check e npm run build; risolvere tutti gli errori.
- [x] Matrice visiva completa e interazioni per ciascun tema; controllare URL,
  indietro del browser, lingua, tema, fallimenti dei dati e assenza di overflow.
- [x] Audit requisito per requisito della spec prima di dichiarare completo.
- [x] Aggiornare la PR con il risultato verificato e controllare CI e Vercel.

Implementazione pubblicata nel commit `76d2ea9`, PR 25 aggiornata. Entrambi i
check GitHub e il deploy Vercel sono passati. La preview richiede il login
Vercel del progetto. Dettagli in `2026-09-13-site-lessons-verification.md`.
