import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isStateAccountSnapshot } from "../../src/site/types.ts";
import { check, startE2E } from "./harness.ts";

const run = await startE2E();
const parsed: unknown = JSON.parse(await readFile(new URL("../../public/data/state-account.json", import.meta.url), "utf8"));
assert.ok(isStateAccountSnapshot(parsed));

for (const path of ["/", "/en"] as const) {
  check(run, "HOME-50", `${path}: la storia conserva tabella annuale e selettore degli anni nei dettagli`, async ({ open }) => {
    const page = await open(path, { width: 390, height: 844 });
    const chart = page.locator("#home-history-chart");
    await chart.locator("svg").first().waitFor({ state: "attached" });
    const card = page.locator(".analysis-card-dark");
    await card.locator(".card-details > summary").click();
    assert.equal(await card.locator(".card-table tbody tr").count(), parsed.series.length);
    assert.equal(await card.getByRole("button", { name: /Tutti gli anni|All years/ }).count(), 1);
  });
}
