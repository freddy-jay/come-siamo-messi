// Quello che verifica-visiva.ts e misura-pagina.ts fanno allo stesso modo: leggere dalla riga di
// comando le pagine e l'indirizzo del sito, e aprire una pagina in Playwright come la apre un
// lettore, senza contare una visita finta. Non è un modulo del sito: nessun file sotto src/site
// lo importa.
import type { BrowserContext, Page } from "playwright";
import { ScriptError } from "./errors.ts";

// Il tempo lasciato alla pagina dopo la rete e i caratteri: i grafici sono senza animazione,
// ma alcune schede si ridisegnano una volta dopo il primo layout.
const SETTLE_MS = 800;

// "pensioni", "/pensioni" ed "en/pensioni" sono tutte pagine; "home" (o "/") è la home. La
// barra iniziale è facoltativa perché Git Bash su Windows riscrive ogni argomento che comincia
// con "/" in un percorso del disco ("C:/Program Files/Git/pensioni").
export function sitePages(value: string | undefined): string[] {
  const pages = (value ?? "")
    .split(",")
    .map(page => page.trim())
    .filter(page => page !== "");
  if (pages.length === 0) throw new ScriptError("indica le pagine con --pages pensioni,en/pensioni (home per la home)");
  return pages.map(page => {
    if (page.includes(":")) throw new ScriptError(`pagina non valida: ${page}. Scrivila senza la barra iniziale (pensioni, en/pensioni, home)`);
    return page === "home" ? "/" : `/${page.replace(/^\/+/, "")}`;
  });
}

export function siteOrigin(origin: string | undefined, port: string | undefined): string {
  const url = new URL(origin ?? `http://127.0.0.1:${port ?? "4173"}`);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new ScriptError(`origine non valida: ${url.href}`);
  return url.origin;
}

// Web Analytics di Vercel: in locale risponderebbe 404 (un errore in console che non è della
// pagina), in produzione conterebbe una visita finta.
export async function stubAnalytics(context: BrowserContext): Promise<void> {
  await context.route("**/_vercel/**", route => route.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
}

// Apre la pagina, aspetta la rete, i caratteri e un momento di assestamento, e restituisce il
// codice HTTP (null se non è arrivata una risposta).
export async function loadSitePage(tab: Page, url: string): Promise<number | null> {
  const response = await tab.goto(url, { waitUntil: "networkidle" });
  await tab.evaluate(async () => {
    await document.fonts.ready;
  });
  await tab.waitForTimeout(SETTLE_MS);
  return response?.status() ?? null;
}
