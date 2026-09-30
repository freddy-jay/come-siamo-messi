// Il global setup di `npm run e2e` (node --test --test-global-setup=test/e2e/global-setup.ts).
// Gira una volta sola, nel processo che lancia i file di test, prima del primo e dopo l'ultimo:
// accende il server statico e Chromium, e passa ai file di test dove trovarli con le variabili
// d'ambiente E2E_*, che i processi dei file ereditano. Senza stato a livello di modulo: fra
// globalSetup e globalTeardown viaggiano solo i pid, dentro le stesse variabili.
import { mkdir, rm } from "node:fs/promises";
import { E2EError, REPORT_DIR, e2ePort, startBrowserDaemon, startStaticServer, stopProcess } from "./services.ts";

export async function globalSetup(): Promise<void> {
  // Schermate e rapporto del giro precedente spariscono: quello che resta in verifica/e2e/ è di questo giro.
  await rm(REPORT_DIR, { recursive: true, force: true });
  await mkdir(REPORT_DIR, { recursive: true });
  const server = await startStaticServer(e2ePort());
  try {
    const browser = await startBrowserDaemon();
    process.env["E2E_ORIGIN"] = server.origin;
    process.env["E2E_SERVER_PID"] = String(server.pid);
    process.env["E2E_WS_ENDPOINT"] = browser.wsEndpoint;
    process.env["E2E_BROWSER_PID"] = String(browser.pid);
  } catch (error) {
    await server.stop();
    throw error;
  }
}

function pidFromEnv(name: "E2E_SERVER_PID" | "E2E_BROWSER_PID"): number | null {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return null;
  const pid = Number.parseInt(raw, 10);
  if (!Number.isInteger(pid) || pid <= 0) throw new E2EError(`${name} non è un pid: «${raw}»`);
  return pid;
}

export function globalTeardown(): void {
  for (const name of ["E2E_BROWSER_PID", "E2E_SERVER_PID"] as const) {
    const pid = pidFromEnv(name);
    if (pid !== null) stopProcess(pid);
  }
}
