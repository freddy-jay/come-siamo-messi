import test from "node:test";
import assert from "node:assert/strict";
import { controlFindings, type ControlSample } from "../scripts/control-checks.ts";
import { summarizeShifts } from "../scripts/layout-shift.ts";

const control = (label: string, width: number, height: number, fieldFontPx: number | null = null, inlineLink = false): ControlSample => ({
  label,
  width,
  height,
  inlineLink,
  fieldFontPx
});

void test("un comando sotto i 44×44 px non passa, anche se è stretto in un solo lato", () => {
  assert.deepEqual(controlFindings([control("button.question-step", 44, 44), control("pill", 120, 48)]), []);
  const findings = controlFindings([control("button.question-dot", 20, 44), control("a.chip", 80, 32)]);
  assert.deepEqual(
    findings.map(finding => finding.label),
    ["button.question-dot", "a.chip"]
  );
  assert.match(findings[0]?.problem ?? "", /20×44/);
});

void test("un link dentro una frase è esente dalla misura del tocco", () => {
  assert.deepEqual(controlFindings([control("a «Fonte e metodo»", 90, 19, null, true)]), []);
});

void test("un campo che scrive sotto i 16 px fa ingrandire la pagina al telefono", () => {
  const findings = controlFindings([control("select#account-year", 96, 44, 14), control("input#income", 300, 48, 16)]);
  assert.equal(findings.length, 1);
  assert.match(findings[0]?.problem ?? "", /14 px/);
});

void test("il CLS conta tutti gli spostamenti in una misura automatica, anche quelli che Chromium segna dopo un input", () => {
  const entries = [
    { value: 0.03, hadRecentInput: false, sources: ["div.sankey-shell"] },
    { value: 0.04, hadRecentInput: false, sources: ["section#conti"] },
    { value: 0.5, hadRecentInput: true, sources: ["section.related-questions"] }
  ];
  const automatic = summarizeShifts(entries);
  assert.equal(Math.round(automatic.cls * 100) / 100, 0.57);
  assert.equal(automatic.ok, false);
  assert.deepEqual(
    automatic.worst.map(entry => entry.sources[0]),
    ["section.related-questions", "section#conti", "div.sankey-shell"]
  );
  const afterOwnInput = summarizeShifts(entries, { inputByScript: true });
  assert.equal(Math.round(afterOwnInput.cls * 100) / 100, 0.07);
  assert.equal(summarizeShifts([{ value: 0.05, hadRecentInput: false, sources: [] }]).ok, true);
});
