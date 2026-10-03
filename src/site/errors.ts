// Gli errori del sito hanno un tipo, non solo un messaggio: chi li cattura può dire che
// cosa è andato storto (uno snapshot fuori forma, un nodo della pagina che manca) senza
// leggere il testo, e un grep su PortalError trova tutti i punti in cui il portale si
// ferma. Da qui passano anche le due funzioni che restringono un valore invece di fidarsi:
// must() per quello che non può essere nullo, mustBe() per i nodi del DOM.

// L'antenato comune: un catch che vuole distinguere i guasti del portale da quelli del
// browser guarda questo tipo.
export class PortalError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PortalError";
  }
}

// Uno snapshot non raggiungibile o con una forma inattesa. path è il percorso richiesto,
// così il messaggio dice quale file guardare.
export class SnapshotError extends PortalError {
  readonly path: string;

  constructor(path: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SnapshotError";
    this.path = path;
  }
}

// Un nodo della pagina che manca, o che non è del tipo atteso: succede quando una pagina
// perde un id o quando i nodi si cercano prima che l'intestazione sia stata disegnata.
export class MissingElementError extends PortalError {
  readonly selector: string;

  constructor(selector: string) {
    super(`Nodo della pagina mancante o di tipo inatteso: ${selector}`);
    this.name = "MissingElementError";
    this.selector = selector;
  }
}

// Il ramo che non può esistere: in fondo a uno switch su un insieme chiuso, il compilatore
// controlla che nessun caso resti fuori e a tempo di esecuzione l'errore dice quale valore
// è arrivato davvero.
export function assertNever(value: never, what: string): never {
  throw new PortalError(`Caso non gestito in ${what}: ${String(value)}`);
}

// Quello che il codice dava già per scontato, detto una volta sola: se manca ci si ferma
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

// Una stringa presa dal DOM (il valore di un menu a tendina, un data-* scritto nel markup)
// ristretta all'insieme che il markup promette. Se il valore non è fra quelli previsti ci si
// ferma qui dicendo quale controllo lo ha prodotto: vuol dire che il markup e il codice non
// parlano più della stessa cosa. Sta qui e non in app.ts perché la usano anche i comandi della
// home (app/home.ts), che arrivano con import() solo lì.
export function mustBeOneOf<T extends string>(value: string | undefined, allowed: readonly T[], what: string): T {
  const match = allowed.find(item => item === value);
  if (match === undefined) throw new PortalError(`Valore inatteso per ${what}: ${String(value)}`);
  return match;
}
