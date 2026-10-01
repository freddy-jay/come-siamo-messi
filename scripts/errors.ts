// Gli errori degli script hanno un tipo, non solo un messaggio: chi li cattura distingue un
// host non ufficiale da uno snapshot fuori forma senza leggere il testo, e un grep su
// ScriptError trova tutti i punti in cui una sincronizzazione si ferma. Sono il gemello di
// src/site/errors.ts per il lato Node.

// L'antenato comune: un catch che vuole separare i guasti degli script da quelli di Node
// guarda questo tipo.
export class ScriptError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ScriptError";
  }
}

// Un indirizzo fuori dagli host ufficiali. url è l'indirizzo rifiutato, così il messaggio
// dice quale risorsa il portale non ha voluto scaricare.
export class OfficialHostError extends ScriptError {
  readonly url: string;

  constructor(url: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "OfficialHostError";
    this.url = url;
  }
}

// Uno stato HTTP che non è un successo. status decide se ritentare: una risorsa sparita (404)
// non torna con un secondo tentativo, un 503 sì. excerpt sono i primi caratteri del corpo della
// risposta d'errore, vuoto se non ne ha: dice che cosa ha risposto la fonte, come per i corpi
// sbagliati con stato 200.
export class SourceHttpError extends ScriptError {
  readonly url: string;
  readonly status: number;
  readonly excerpt: string;

  constructor(url: string, status: number, excerpt: string, options?: ErrorOptions) {
    super(`HTTP ${status} da ${url}${excerpt === "" ? "" : `. Inizio del corpo: ${excerpt}`}`, options);
    this.name = "SourceHttpError";
    this.url = url;
    this.status = status;
    this.excerpt = excerpt;
  }
}

// Una risposta che HTTP dà per riuscita (200) ma il cui corpo non è quello richiesto: il
// JSON d'errore di CKAN al posto del CSV, una pagina HTML, un corpo vuoto. excerpt sono i
// primi caratteri del corpo, così il messaggio dice che cosa ha risposto la fonte invece di
// lasciare che un parser se ne accorga tre funzioni dopo con "Colonna mancante".
export class SourceBodyError extends ScriptError {
  readonly url: string;
  readonly problem: string;
  readonly excerpt: string;

  constructor(url: string, problem: string, excerpt: string, options?: ErrorOptions) {
    super(`${problem}: ${url}. Inizio del corpo: ${excerpt === "" ? "(vuoto)" : excerpt}`, options);
    this.name = "SourceBodyError";
    this.url = url;
    this.problem = problem;
    this.excerpt = excerpt;
  }
}

// Il download si è fermato: tentativi finiti, o un errore che un altro tentativo non cambia.
// Il messaggio porta l'indirizzo e il motivo dell'ultimo errore, che resta anche come cause.
export class SourceUnavailableError extends ScriptError {
  readonly url: string;
  readonly attempts: number;

  constructor(url: string, attempts: number, reason: string, options?: ErrorOptions) {
    super(attempts === 1 ? `Scaricamento fallito da ${url}: ${reason}` : `Scaricamento fallito da ${url} dopo ${attempts} tentativi: ${reason}`, options);
    this.name = "SourceUnavailableError";
    this.url = url;
    this.attempts = attempts;
  }
}

// Uno snapshot o un file di configurazione con una forma inattesa. path è il percorso del
// file da guardare.
export class SnapshotShapeError extends ScriptError {
  readonly path: string;

  constructor(path: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SnapshotShapeError";
    this.path = path;
  }
}
