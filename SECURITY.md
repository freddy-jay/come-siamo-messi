# Sicurezza / Security

**Italiano.** Se trovi una vulnerabilità in questo repository o nel sito
[comesiamomessi.it](https://www.comesiamomessi.it), non aprire una issue pubblica:
segnalala in privato da [Report a vulnerability](https://github.com/freddy-jay/come-siamo-messi/security/advisories/new)
(scheda «Security» del repository). Rispondiamo appena possibile; il progetto è mantenuto da
una persona sola, nel tempo libero.

**English.** If you find a vulnerability in this repository or on the site, please do not
open a public issue: report it privately through
[Report a vulnerability](https://github.com/freddy-jay/come-siamo-messi/security/advisories/new)
(the repository's «Security» tab). The project is maintained by one person in their spare
time, so replies may take a few days.

## Che cosa c'è da proteggere / Scope

Il sito è statico: HTML, CSS, JavaScript e snapshot JSON di dati pubblici, serviti da Vercel.
Non ci sono account, moduli che inviano dati, cookie di profilazione né variabili segrete nel
deploy. Interessano soprattutto: script iniettati nelle pagine, dati falsati negli snapshot,
download da domini diversi da quelli ufficiali dichiarati negli script di sync.

The site is static and holds no user accounts or secrets. Most relevant: script injection
into the pages, tampered data snapshots, and sync scripts downloading from hosts other than
the official sources they declare.
