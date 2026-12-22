// I conteggi di una lettura alla cieca (skill blind-reading-a-page), dalle note che i lettori
// hanno scritto durante la lettura: quanti si aspettavano ogni sezione, prima di vedere le altre.
//
//   node scripts/blind-counts.ts /tmp/lettura-xxxxxx
//
// Il giudizio sul passaggio 1 → 2 sta nella nota della sezione 2: è lì che il lettore dice se
// la sezione appena letta era quella attesa.
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { ScriptError } from "./errors.ts";
import { isRecord, isUnknownArray } from "./guards.ts";

const ANSWERS = ["yes", "partly", "no"] as const;

// Le risposte di un lettore, una per sezione; null dove non ha risposto (la prima, sempre).
async function readAnswers(path: string): Promise<(string | null)[]> {
  const notes: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isUnknownArray(notes)) throw new ScriptError(`${path}: non è un elenco di note`);
  return notes.map(note => (isRecord(note) && typeof note["matched"] === "string" ? note["matched"] : null));
}

async function countRound(): Promise<void> {
  const [round] = process.argv.slice(2);
  if (round === undefined) throw new ScriptError("indica la cartella del giro: node scripts/blind-counts.ts /tmp/lettura-xxxxxx");
  const files = await readdir(join(round, "notes"));
  // Chi apre le immagini con il Finder lascia un .DS_Store in ogni cartella: non è una pagina né una sezione.
  const pages = (await readdir(join(round, "kept"), { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name);
  for (const page of pages) {
    const sections = (await readdir(join(round, "kept", page))).filter(name => /^\d+\.(png|txt)$/.test(name)).length;
    const own = files.filter(name => name.replace(/^[^-]+-/, "") === `${page}.json`);
    const readers = await Promise.all(own.map(name => readAnswers(join(round, "notes", name))));
    console.log(`\n${page}: ${readers.length} lettori\n\n| Passaggio | Sezione attesa: sì | in parte | no | risposte |\n|---|---|---|---|---|`);
    for (let section = 2; section <= sections; section += 1) {
      const given = readers.map(answers => answers[section - 1] ?? null).filter(answer => answer !== null);
      const counts = ANSWERS.map(answer => given.filter(value => value === answer).length);
      console.log(`| ${section - 1} → ${section} | ${counts.join(" | ")} | ${given.length} |`);
    }
  }
}

await countRound();
