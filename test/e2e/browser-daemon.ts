// Il processo che tiene acceso Chromium per tutta la durata di `npm run e2e`. Lo accende
// startBrowserDaemon() in test/e2e/services.ts: scrive su stdout una riga JSON con l'indirizzo
// WebSocket a cui i file di test si collegano (chromium.connect), poi aspetta.
//
// Si spegne in tre modi, tutti e tre chiudendo Chromium prima di uscire: SIGTERM o SIGINT (su
// Linux e macOS è quello che manda stopProcess), oppure la fine del suo stdin, che arriva quando
// il processo della suite esce. Su Windows process.kill() termina il processo senza segnale:
// Chromium esce comunque, perché la pipe con cui Playwright lo guida si chiude.
//
// Le mani di Playwright sui segnali sono spente (handleSIGTERM & co.): con i suoi gestori
// installati il processo chiuderebbe il browser ma potrebbe non uscire, e la suite resterebbe
// appesa alla fine. L'indirizzo è 127.0.0.1: senza host Playwright ascolta su tutte le interfacce,
// e chiunque sulla stessa rete potrebbe guidare il browser mentre la suite gira.
import { chromium } from "playwright";

const browserServer = await chromium.launchServer({ host: "127.0.0.1", handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });

function shutdown(): void {
  void browserServer.close().finally(() => {
    process.exit(0);
  });
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
process.stdin.once("end", shutdown);
process.stdin.resume();
process.stdout.write(`${JSON.stringify({ wsEndpoint: browserServer.wsEndpoint() })}\n`);
