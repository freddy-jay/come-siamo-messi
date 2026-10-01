import { readFile } from "node:fs/promises";
import { isStateAccountSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";

// Le due metà della prova di test/tax-answer.test.ts e test/tax-answer-en.test.ts: la seconda frase
// della risposta di /le-mie-tasse come sta nell'HTML, e come la scrive lo scontrino. Non è un file di
// test (il nome non finisce in .test.ts): ogni lingua ha il suo processo, perché app/i18n.ts fissa la
// lingua al primo import.

export async function staticSecondSentence(page: string): Promise<string> {
  const html = await readFile(new URL(`../${page}`, import.meta.url), "utf8");
  const match = /<span id="tax-answer"><b data-lead="taxes">[^<]*<\/b> <span>([^<]*)<\/span><\/span>/.exec(html);
  return must(match?.[1], `${page}: la seconda frase della risposta`)
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

export async function receiptSecondSentence(lang: "it" | "en"): Promise<string> {
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang } }, configurable: true, writable: true });
  const path = "public/data/state-account.json";
  const parsed: unknown = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  if (!isStateAccountSnapshot(parsed)) throw new SnapshotShapeError(path, "snapshot state-account.json fuori forma");
  const { largestItemSentence } = await import("../src/site/app/tax-receipt.ts");
  const { stateMissions } = await import("../src/site/app/budget.ts");
  const { DEFAULT_TAX_INCOME } = await import("../src/site/leads.ts");
  const { estimateIrpef } = await import("../src/site/irpef.ts");
  const row = must(parsed.series.at(-1), "ultimo anno del rendiconto");
  return largestItemSentence(stateMissions(row), Math.round(estimateIrpef(DEFAULT_TAX_INCOME)));
}
