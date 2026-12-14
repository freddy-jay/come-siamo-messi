import test from "node:test";
import assert from "node:assert/strict";
import { fullRowsHeight, PEOPLE_PER_ROW, peopleShape, restWidth } from "../src/site/people-rows.ts";
import { must } from "../src/site/errors.ts";

void test("le figure di un gruppo: le persone su 100 arrotondate all'unità, venti per riga", () => {
  assert.equal(PEOPLE_PER_ROW, 20);
  const group = must(peopleShape(47.1), "gruppo");
  assert.deepEqual(group, { count: 47, fullRows: 2, rest: 7 });
  assert.equal(fullRowsHeight(group), "calc(2 * var(--person-row))");
  assert.equal(restWidth(group), "35%", "sette figure su venti, senza decimali sporchi");
  // Meno di una riga: nessuna riga piena. Una riga esatta: nessuna figura nell'ultima.
  assert.deepEqual(peopleShape(3.9), { count: 4, fullRows: 0, rest: 4 });
  assert.deepEqual(peopleShape(60), { count: 60, fullRows: 3, rest: 0 });
  assert.equal(restWidth(must(peopleShape(60), "sessanta")), "0%");
  // Sotto la mezza persona non c'è figura: lo dice la cifra del gruppo, non un'icona inventata.
  assert.deepEqual(peopleShape(0.4), { count: 0, fullRows: 0, rest: 0 });
  assert.deepEqual(peopleShape(100), { count: 100, fullRows: 5, rest: 0 });
});

void test("fuori da 0–100 il gruppo non ha disegno", () => {
  assert.equal(peopleShape(-1), null);
  assert.equal(peopleShape(100.6), null);
  assert.equal(peopleShape(Number.NaN), null);
  for (let count = 0; count <= 100; count += 1) {
    const shape = must(peopleShape(count), String(count));
    assert.equal(shape.fullRows * PEOPLE_PER_ROW + shape.rest, count);
    assert.ok(Number.isInteger(parseFloat(restWidth(shape))), `${String(count)}: ${restWidth(shape)}`);
  }
});
