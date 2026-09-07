// Gli errori del sito hanno un tipo, non solo un messaggio: chi li cattura puo' dire che
// cosa e' andato storto (uno snapshot fuori forma, un nodo della pagina che manca) senza
// leggere il testo, e un grep su PortalError trova tutti i punti in cui il portale si
// ferma. Da qui passano anche le due funzioni che restringono un valore invece di fidarsi:
// must() per quello che non puo' essere nullo, mustBe() per i nodi del DOM.

// L'antenato comune: un catch che vuole distinguere i guasti del portale da quelli del
// browser guarda questo tipo.
export class PortalError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PortalError";
  }
}

// Uno snapshot non raggiungibile o con una forma inattesa. path e' il percorso richiesto,
// cosi' il messaggio dice quale file guardare.
export class SnapshotError extends PortalError {
  readonly path: string;

  constructor(path: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SnapshotError";
    this.path = path;
  }
}

// Un nodo della pagina che manca, o che non e' del tipo atteso: succede quando una pagina
// perde un id o quando i nodi si cercano prima che l'intestazione sia stata disegnata.
export class MissingElementError extends PortalError {
  readonly selector: string;

  constructor(selector: string) {
    super(`Nodo della pagina mancante o di tipo inatteso: ${selector}`);
    this.name = "MissingElementError";
    this.selector = selector;
  }
}

// Il ramo che non puo' esistere: in fondo a uno switch su un insieme chiuso, il compilatore
// controlla che nessun caso resti fuori e a tempo di esecuzione l'errore dice quale valore
// e' arrivato davvero.
export function assertNever(value: never, what: string): never {
  throw new PortalError(`Caso non gestito in ${what}: ${String(value)}`);
}

// Quello che il codice dava gia' per scontato, detto una volta sola: se manca ci si ferma
// qui con il nome del nodo, invece di proseguire con un undefined.
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new MissingElementError(what);
  return value;
}

// I nodi del DOM si restringono con instanceof, non con un'asserzione di tipo: se la
// pagina cambia tag sotto un id, il portale se ne accorge invece di fingere.
export function mustBe<T extends Element>(value: unknown, constructor: new () => T, what: string): T {
  if (!(value instanceof constructor)) throw new MissingElementError(what);
  return value;
}
