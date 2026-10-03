// I due processi che la suite e2e tiene accesi: il server statico del sito (`node server.ts`,
// lo stesso di `npm start`) e Chromium. Con `npm run e2e` li accende una volta sola
// test/e2e/global-setup.ts e i file di test li ritrovano nelle variabili d'ambiente E2E_*;
// un file lanciato da solo (`node --test test/e2e/smoke.e2e.ts`) li accende per sé tramite
// startE2E() in harness.ts. Le due strade chiamano le stesse funzioni di questo file.
import { spawn } from "node:child_process";
import { Socket } from "node:net";
import { fileURLToPath } from "node:url";

// Una sola gerarchia di errori per la suite: chi legge un fallimento distingue un servizio che
// non parte da un controllo che non passa senza leggere il testo.
export class E2EError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "E2EError";
  }
}

// Il server o Chromium non si accendono, oppure la porta è già occupata.
export class ServiceError extends E2EError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ServiceError";
  }
}

// La cartella del progetto, ricavata dal file e non da process.cwd(): la suite si può lanciare
// da qualunque cartella.
export const PROJECT_ROOT = fileURLToPath(new URL("../../", import.meta.url));

// Schermate dei fallimenti e rapporto dei comportamenti da confermare (git-ignorata).
export const REPORT_DIR = fileURLToPath(new URL("../../verifica/e2e/", import.meta.url));

const DEFAULT_PORT = 4400;
const SERVER_READY_TIMEOUT_MS = 15_000;
const BROWSER_READY_TIMEOUT_MS = 60_000;

// La porta del server di prova: E2E_PORT, altrimenti 4400. Mai 4173, quella di `npm start`.
export function e2ePort(): number {
  const raw = process.env["E2E_PORT"];
  if (raw === undefined || raw === "") return DEFAULT_PORT;
  const port = Number.parseInt(raw, 10);
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) throw new ServiceError(`E2E_PORT non è una porta valida: «${raw}»`);
  return port;
}

export function originFor(port: number): string {
  return `http://127.0.0.1:${port}`;
}

async function answers(origin: string): Promise<boolean> {
  try {
    const response = await fetch(`${origin}/`, { signal: AbortSignal.timeout(1000) });
    await response.body?.cancel();
    return true;
  } catch {
    return false; // nessuno risponde: è la risposta che cerchiamo, non un guasto
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, milliseconds);
  });
}

export interface StaticServer {
  readonly origin: string;
  readonly pid: number;
  // Spegne il server e aspetta che il processo sia uscito.
  stop(): Promise<void>;
}

// Accende `node server.ts` sulla porta data e aspetta che risponda. Rifiuta di partire se la porta
// risponde già: un server rimasto acceso da un giro precedente servirebbe una build vecchia, e la
// suite proverebbe il sito sbagliato senza accorgersene.
export async function startStaticServer(port: number): Promise<StaticServer> {
  const origin = originFor(port);
  if (await answers(origin)) {
    throw new ServiceError(`La porta ${port} risponde già: spegni il server rimasto acceso (o scegli un'altra porta con E2E_PORT) e rilancia.`);
  }
  const child = spawn(process.execPath, ["server.ts"], {
    cwd: PROJECT_ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "ignore", "inherit"]
  });
  const exited = new Promise<void>(resolve => {
    child.once("exit", () => {
      resolve();
    });
  });
  const pid = child.pid;
  if (pid === undefined) throw new ServiceError("node server.ts non è partito (nessun pid)");
  const deadline = Date.now() + SERVER_READY_TIMEOUT_MS;
  while (!(await answers(origin))) {
    if (child.exitCode !== null) throw new ServiceError(`node server.ts è uscito con codice ${child.exitCode} prima di rispondere su ${origin}`);
    if (Date.now() > deadline) {
      child.kill();
      throw new ServiceError(`node server.ts non risponde su ${origin} dopo ${SERVER_READY_TIMEOUT_MS} ms`);
    }
    await delay(100);
  }
  return {
    origin,
    pid,
    stop: async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await exited;
    }
  };
}

export interface BrowserDaemon {
  readonly wsEndpoint: string;
  readonly pid: number;
}

function isEndpointLine(value: unknown): value is { readonly wsEndpoint: string } {
  return typeof value === "object" && value !== null && "wsEndpoint" in value && typeof value.wsEndpoint === "string";
}

// Accende test/e2e/browser-daemon.ts, che lancia Chromium con chromium.launchServer() e scrive
// su stdout l'indirizzo a cui collegarsi. Il processo resta staccato da chi lo accende (unref):
// si spegne con stopProcess(pid), oppure da solo quando il processo che l'ha acceso esce e il
// suo stdin si chiude.
export async function startBrowserDaemon(): Promise<BrowserDaemon> {
  const child = spawn(process.execPath, ["test/e2e/browser-daemon.ts"], { cwd: PROJECT_ROOT, stdio: ["pipe", "pipe", "inherit"] });
  const pid = child.pid;
  if (pid === undefined) throw new ServiceError("test/e2e/browser-daemon.ts non è partito (nessun pid)");
  const line = await new Promise<string>((resolve, reject) => {
    let buffered = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new ServiceError(`Chromium non ha dato il suo indirizzo entro ${BROWSER_READY_TIMEOUT_MS} ms`));
    }, BROWSER_READY_TIMEOUT_MS);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      buffered += chunk;
      const end = buffered.indexOf("\n");
      if (end === -1) return;
      clearTimeout(timer);
      resolve(buffered.slice(0, end));
    });
    child.once("exit", code => {
      clearTimeout(timer);
      reject(new ServiceError(`test/e2e/browser-daemon.ts è uscito (codice ${String(code)}) prima di dare l'indirizzo di Chromium`));
    });
  });
  const parsed: unknown = JSON.parse(line);
  if (!isEndpointLine(parsed)) throw new ServiceError(`Riga inattesa da test/e2e/browser-daemon.ts: ${line}`);
  child.removeAllListeners("exit");
  child.stdout.removeAllListeners("data");
  // Staccato: il processo della suite può uscire senza aspettarlo, e le pipe non lo tengono vivo.
  child.unref();
  for (const stream of [child.stdin, child.stdout]) if (stream instanceof Socket) stream.unref();
  return { wsEndpoint: parsed.wsEndpoint, pid };
}

// Spegne un processo acceso da global-setup.ts. Un processo già uscito non è un errore.
export function stopProcess(pid: number): void {
  try {
    process.kill(pid);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return;
    throw error;
  }
}

// I servizi condivisi da global-setup.ts, letti dalle variabili che ha scritto; null se il file
// gira da solo, senza global setup.
export interface SharedServices {
  readonly origin: string;
  readonly wsEndpoint: string;
}

export function sharedServices(): SharedServices | null {
  const origin = process.env["E2E_ORIGIN"];
  const wsEndpoint = process.env["E2E_WS_ENDPOINT"];
  if (origin === undefined || origin === "" || wsEndpoint === undefined || wsEndpoint === "") return null;
  return { origin, wsEndpoint };
}
