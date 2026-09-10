import test from "node:test";
import assert from "node:assert/strict";
import { matchesSearch, searchKey } from "../src/site/text.ts";

// La ricerca nel menu del telefono: il lettore scrive come gli viene, senza accenti, in
// maiuscolo, con l'apostrofo della tastiera e le parole in un ordine qualunque, e la pagina
// giusta deve uscire lo stesso.

void test("la chiave di ricerca ignora accenti, maiuscole, spazi doppi e il tipo di apostrofo", () => {
  assert.equal(searchKey("Sanità"), "sanita");
  assert.equal(searchKey("PERCHÉ"), "perche");
  assert.equal(searchKey("  L’Italia   cresce "), "l'italia cresce");
});

void test("una pagina corrisponde quando ogni parola cercata compare nel suo testo, in qualunque ordine", () => {
  const debt = searchKey("Debito pubblico Quanto debito abbiamo e chi lo possiede? BTP interessi");
  assert.ok(matchesSearch(debt, "btp"));
  assert.ok(matchesSearch(debt, "Pubblico debito"));
  assert.ok(matchesSearch(debt, "possied"));
  assert.equal(matchesSearch(debt, "debito regioni"), false);
});

void test("chi scrive senza accento o con l'apostrofo dritto trova la domanda scritta per bene", () => {
  assert.ok(matchesSearch(searchKey("L’Italia cresce meno degli altri?"), "l'italia"));
  assert.ok(matchesSearch(searchKey("Quanto era previsto e quanto è uscito davvero?"), "e uscito"));
  assert.ok(matchesSearch("sanita", "Sanità"));
});

void test("una ricerca vuota o fatta solo di spazi non trova niente", () => {
  assert.equal(matchesSearch("debito", ""), false);
  assert.equal(matchesSearch("debito", "   "), false);
});
