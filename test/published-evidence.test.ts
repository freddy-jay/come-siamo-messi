import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  PENSION_PDF_URL,
  WAGES_PDF_URL,
  buildPublishedEvidenceSnapshot,
  isAllowedPublishedUrl,
  syncPublishedEvidence,
  validatePublishedEvidenceSnapshot
} from "../scripts/sync-published-evidence.ts";

void test("builds the reviewed transcription with sorted complete tables", () => {
  const snapshot = buildPublishedEvidenceSnapshot("2026-09-13T00:00:00.000Z");
  assert.equal(snapshot.pensions.spending.length, 10);
  assert.equal(snapshot.pensions.dependency.length, 6);
  assert.equal(snapshot.pensions.replacement.length, 5);
  assert.equal(snapshot.wages.realPayLossPercent, 8.6);
  assert.doesNotThrow(() => {
    validatePublishedEvidenceSnapshot(snapshot);
  });
});

void test("allows only the two exact official PDF hosts and HTTPS", () => {
  assert.equal(isAllowedPublishedUrl(PENSION_PDF_URL), true);
  assert.equal(isAllowedPublishedUrl(WAGES_PDF_URL), true);
  assert.equal(isAllowedPublishedUrl("http://www.rgs.mef.gov.it/file.pdf"), false);
  assert.equal(isAllowedPublishedUrl("https://evil.example/file.pdf"), false);
});

void test("does not overwrite an existing snapshot when PDF bytes change", async () => {
  const directory = await mkdtemp(join(tmpdir(), "published-evidence-"));
  const output = join(directory, "published-evidence.json");
  await writeFile(output, "existing snapshot\n", "utf8");
  const changed = new Uint8Array([1, 2, 3]);
  await assert.rejects(
    syncPublishedEvidence({
      output,
      fetchImpl: () => Promise.resolve(new Response(changed))
    }),
    /SHA-256|trascrizione|hash/i
  );
  assert.equal(await readFile(output, "utf8"), "existing snapshot\n");
});

void test("rejects a redirect to an unapproved host before reading its bytes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "published-evidence-"));
  await assert.rejects(
    syncPublishedEvidence({
      output: join(directory, "published-evidence.json"),
      fetchImpl: () => Promise.resolve(new Response(null, { status: 302, headers: { location: "https://evil.example/file.pdf" } }))
    }),
    /host|ufficial/i
  );
});

void test("rejects malformed reviewed rows", () => {
  const snapshot = buildPublishedEvidenceSnapshot("2026-09-13T00:00:00.000Z");
  const malformed = {
    ...snapshot,
    pensions: {
      ...snapshot.pensions,
      spending: snapshot.pensions.spending.map((row, index) => (index === 1 ? { ...row, year: snapshot.pensions.spending[0]?.year } : row))
    }
  };
  assert.throws(() => {
    validatePublishedEvidenceSnapshot(malformed);
  }, /forma|year|ordin|duplic/i);
});
