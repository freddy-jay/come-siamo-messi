import { chromium } from "playwright";

const routes = [
  "",
  "previsto-e-speso",
  "le-mie-tasse",
  "pensioni",
  "debito-pubblico",
  "ricchezza",
  "regioni",
  "europa",
  "lavoro",
  "crescita",
  "pressione-fiscale",
  "redditi",
  "catalogo"
] as const;
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
const internalPath = /^\/(?:en(?:\/|$))?(?:[^/?#]+)?\/?$/;
const normalizePath = (pathname: string): string => pathname.replace(/\/$/, "") || "/";
const pageUrl = (language: string, route: string): string => `${origin}${language}${route ? `/${route}` : "/"}`;

interface LinkRecord {
  readonly source: string;
  readonly href: string;
}

async function main(): Promise<void> {
  const broken: string[] = [];
  const hashLinks = new Map<string, LinkRecord>();
  const browser = await chromium.launch({ headless: true });

  try {
    for (const language of ["", "/en"] as const) {
      const pageRoutes = language === "" ? [...routes, "analisi"] : routes;
      for (const route of pageRoutes) {
        const source = `${language || "/"}/${route}`.replace(/\/+/g, "/");
        const page = await browser.newPage();
        try {
          const response = await page.goto(pageUrl(language, route), { waitUntil: "networkidle" });
          if (!response?.ok()) broken.push(`${source}: HTTP ${response?.status() ?? "missing response"}`);
          const links = await page
            .locator("a[href]")
            .evaluateAll(nodes => nodes.filter((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement).map(node => ({ href: node.href })));
          const nextLocator = page.locator(".next-chapter a[href^='/']");
          const relatedLocator = page.locator(".related-questions a");
          const next = (await nextLocator.count()) > 0 ? await nextLocator.first().getAttribute("href") : null;
          const related = (await relatedLocator.count()) > 0 ? await relatedLocator.first().getAttribute("href") : null;
          if (next !== null && related === null) broken.push(`${source}: missing related questions for next chapter ${next}`);
          if (next !== null && related !== null) {
            const expected = new URL(next, page.url());
            const actual = new URL(related, page.url());
            if (normalizePath(actual.pathname) !== normalizePath(expected.pathname)) {
              broken.push(`${source}: related question ${related} does not match next chapter ${next}`);
            }
          }
          for (const link of links) {
            const target = new URL(link.href, page.url());
            if (target.origin !== origin || !internalPath.test(target.pathname)) continue;
            const pathname = normalizePath(target.pathname);
            if (pathname.endsWith(".html") || pathname.includes(".") || pathname.startsWith("/data/")) continue;
            if (target.hash) {
              const key = `${pathname}${target.hash}`;
              if (!hashLinks.has(key)) hashLinks.set(key, { source, href: target.href });
            }
          }
        } catch (error) {
          broken.push(`${source}: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
          await page.close();
        }
      }
    }

    for (const { source, href } of hashLinks.values()) {
      const page = await browser.newPage();
      try {
        const response = await page.goto(href, { waitUntil: "networkidle" });
        if (!response?.ok()) broken.push(`${source}: ${href}: HTTP ${response?.status() ?? "missing response"}`);
        const target = new URL(href).hash.slice(1);
        const exists = await page.evaluate(id => document.getElementById(decodeURIComponent(id)) !== null, target);
        if (!exists) broken.push(`${source}: missing hash target ${href}`);
      } catch (error) {
        broken.push(`${source}: ${href}: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }

  if (broken.length) {
    console.error(`Navigation failures (${broken.length}):`);
    for (const failure of broken) console.error(`- ${failure}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS navigation: ${routes.length * 2 + 1} page loads, ${hashLinks.size} hash destinations`);
  }
}
await main();
