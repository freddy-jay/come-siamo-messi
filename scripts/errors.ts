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

// Un indirizzo fuori dagli host ufficiali. url e' l'indirizzo rifiutato, cosi' il messaggio
// dice quale risorsa il portale non ha voluto scaricare.
export class OfficialHostError extends ScriptError {
  readonly url: string;

  constructor(url: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "OfficialHostError";
    this.url = url;
  }
}

// Uno snapshot o un file di configurazione con una forma inattesa. path e' il percorso del
// file da guardare.
export class SnapshotShapeError extends ScriptError {
  readonly path: string;

  constructor(path: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SnapshotShapeError";
    this.path = path;
  }
}
