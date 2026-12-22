// La sezione successiva di una lettura alla cieca, solo dopo che il lettore ha scritto che cosa
// ha capito e che cosa si aspetta. blind-sections.ts lo copia accanto alle immagini, fuori dal
// repository: per questo importa solo moduli di Node.
//
//   node next.ts LETTORE PAGINA
//   node next.ts LETTORE PAGINA "che cosa ho capito" "che cosa mi aspetto dopo" [yes|partly|no]
//
// L'ultimo argomento dice se la sezione appena letta era quella attesa: serve dalla seconda in
// poi. I messaggi sono in inglese come le istruzioni dei lettori.
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { extname, join } from "node:path";

interface Note {
  readonly section: number;
  readonly understood?: string;
  readonly expects?: string;
  readonly matched?: string;
}

const MIN_NOTE_LENGTH = 15;
const ROUND = join(import.meta.dirname, "..");

function isNote(value: unknown): value is Note {
  return typeof value === "object" && value !== null && "section" in value && typeof value.section === "number";
}

async function readNotes(path: string): Promise<Note[]> {
  try {
    const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
    return Array.isArray(parsed) ? parsed.filter(isNote) : [];
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
}

function refuse(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

async function nextSection(): Promise<void> {
  const [reader = "", page = "", understood = "", expects = "", matched = ""] = process.argv.slice(2);
  const pages = await readdir(join(ROUND, "kept"));
  if (!/^[\w-]+$/.test(reader) || !pages.includes(page)) {
    refuse(`Usage: node next.ts READER PAGE "what I got" "what I expect next" [yes|partly|no]. Pages: ${pages.join(", ")}`);
    return;
  }
  const files = await readdir(join(ROUND, "kept", page));
  const logPath = join(ROUND, "notes", `${reader}-${page}.json`);
  const notes = await readNotes(logPath);
  const last = notes.at(-1);
  if (last?.understood !== undefined) {
    console.log("That was the last section of this page.");
    return;
  }
  if (last !== undefined) {
    if (Math.min(understood.trim().length, expects.trim().length) < MIN_NOTE_LENGTH) {
      refuse("Write what you understood AND what you expect next, before you can see it.");
      return;
    }
    if (last.section > 1 && !["yes", "partly", "no"].includes(matched)) {
      refuse("Say also whether this section was the one you expected: yes, partly or no.");
      return;
    }
    notes[notes.length - 1] = { section: last.section, understood, expects, ...(last.section > 1 ? { matched } : {}) };
  }
  const section = notes.length + 1;
  const file = files.find(name => name.startsWith(`${section}.`));
  if (file !== undefined) notes.push({ section });
  await mkdir(join(ROUND, "notes"), { recursive: true });
  await writeFile(logPath, `${JSON.stringify(notes, null, 2)}\n`);
  if (file === undefined) {
    console.log("That was the last section of this page.");
    return;
  }
  // Un nome a caso: dal percorso non si indovina quante sezioni mancano. Il numero lo dice la riga.
  const shown = join(import.meta.dirname, "seen", `${randomBytes(6).toString("hex")}${extname(file)}`);
  await mkdir(join(import.meta.dirname, "seen"), { recursive: true });
  await copyFile(join(ROUND, "kept", page, file), shown);
  console.log(`Section ${section} of ${page}: ${shown.replaceAll("\\", "/")}`);
}

await nextSection();
