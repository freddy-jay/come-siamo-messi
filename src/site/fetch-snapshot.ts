// Il confine dei dati nel browser. Sta in un modulo suo, e non più in app.ts, perché lo usano anche i
// moduli delle pagine che chiedono uno snapshot dopo l'avvio (il catalogo, gli esempi del vocabolario).

import { SnapshotError } from "./errors.ts";
import { LANG } from "./app/i18n.ts";
import { type SnapshotSpec, startPath } from "./snapshots.ts";
import type { SnapshotGuard } from "./types.ts";

// Il confine dei dati: nessuno snapshot entra nel sito senza la sua guardia. La guardia
// controlla le chiavi di primo livello (la validazione profonda l'ha già fatta lo script
// di sync) e chi chiama riceve un valore già del tipo giusto, senza asserzioni.
//
// La richiesta è quella predefinita, senza opzioni di cache: è identica al <link rel="preload"
// as="fetch" crossorigin> che la testata di ogni pagina apre per lo stesso indirizzo, e il browser
// riusa la risposta già partita invece di scaricarla una seconda volta. Con cache: "no-store" il
// precarico andava sprecato e ogni visita riscaricava il JSON intero; ora il server lo manda con
// no-cache e il browser lo rivalida (un 304 di poche centinaia di byte se non è cambiato).
//
// Una richiesta che non risponde più lasciava le sagome accese per sempre, senza un messaggio: chi
// aspetta deve sapere che cosa succede (Apple HIG, Loading: «Clearly communicate that content is
// loading», https://developer.apple.com/design/human-interface-guidelines/loading). Dopo 15 secondi
// senza risposta la richiesta si interrompe e arriva agli stessi rami d'errore di un HTTP 500 (il
// toast con «Ricarica la pagina per riprovare»). Il limite vale fino all'arrivo della risposta, non
// per tutto il download: analyses.json pesa 7 MB e su una rete lenta il corpo può impiegarne di più
// senza essere appeso. Un segnale non cambia la richiesta agli occhi del precarico, che resta riusato.
const RESPONSE_TIMEOUT_MS = 15_000;

async function fetchJson<T>(path: string, guard: SnapshotGuard<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new SnapshotError(path, `Nessuna risposta da ${path} in ${RESPONSE_TIMEOUT_MS / 1000} secondi`));
  }, RESPONSE_TIMEOUT_MS);
  const response = await fetch(path, { signal: controller.signal }).finally(() => {
    clearTimeout(timer);
  });
  if (!response.ok) throw new SnapshotError(path, `HTTP ${response.status} da ${path}`);
  const payload: unknown = await response.json();
  if (!guard(payload)) throw new SnapshotError(path, `Struttura inattesa nello snapshot ${path}`);
  return payload;
}

// Uno snapshot per nome (src/site/snapshots.ts), nella lingua della pagina: è il get che src/site/pages.ts
// passa a page-start.ts.
export function fetchSnapshot<T>(spec: SnapshotSpec<T>): Promise<T> {
  return fetchJson(startPath(spec.path, LANG), spec.guard);
}
