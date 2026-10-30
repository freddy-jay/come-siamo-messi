import assert from "node:assert/strict";
import type { Locator } from "playwright";

// Controllo indipendente dai modelli del sito: totale, pezzi e coordinate sono rifatti sui
// valori dello snapshot. Misura il rettangolo visibile, non lo spacer che ora precede la barra.
export async function assertComposition(
  list: Locator,
  total: number,
  parts: readonly (number | null)[],
  scale: number = total,
  start: number = total
): Promise<void> {
  const rows = await list.locator(".bar-row:visible").evaluateAll(elements =>
    elements.map(element => {
      const track = element.querySelector(".bar-row-track")?.getBoundingClientRect();
      const bar = element.querySelector(".bar-row-bar")?.getBoundingClientRect();
      return { track: track?.width ?? 0, width: bar?.width ?? -1, offset: track && bar ? bar.left - track.left : -1 };
    })
  );
  assert.equal(rows.length, parts.length + 1, "una riga del totale e una per ogni parte, senza sommare il totale alle parti");
  const at = (value: number): number => Math.round(Math.max(0, Math.min(100, (value / scale) * 100)) * 10) / 10;
  let remaining = start;
  const expected = [
    { width: at(total), offset: 0 },
    ...parts.map(value => {
      if (value === null) return { width: 0, offset: 0 };
      const before = at(remaining);
      remaining -= value;
      const after = at(remaining);
      return { width: Math.round((before - after) * 10) / 10, offset: after };
    })
  ];
  rows.forEach((row, index) => {
    const target = expected[index];
    assert.ok(target !== undefined);
    assert.ok(row.track > 0, `riga ${index}: binario visibile`);
    assert.ok(Math.abs(row.width - (row.track * target.width) / 100) <= 1, `riga ${index}: larghezza ${row.width}, attesa ${(row.track * target.width) / 100}`);
    assert.ok(
      Math.abs(row.offset - (row.track * target.offset) / 100) <= 1,
      `riga ${index}: posizione ${row.offset}, attesa ${(row.track * target.offset) / 100}`
    );
  });
}
