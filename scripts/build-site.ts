// La pubblicazione copia in dist/ soltanto i file elencati in site-assets.json: quello che
// non e' nell'elenco non finisce online. L'elenco e' un file di testo, quindi ogni percorso
// viene ricontrollato qui (relativo, con estensione, dentro public/ anche seguendo i
// collegamenti) prima di essere copiato.
import { lstat, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));

// Quanto e' costata la pubblicazione: i file copiati, i byte letti da public/ e quelli
// scritti in dist/ (il JSON viene riscritto compatto, quindi i secondi sono di meno).
export interface BuildSiteResult {
  readonly files: number;
  readonly originalBytes: number;
  readonly deployedBytes: number;
}

// Un percorso dell'elenco e' relativo, ha un'estensione ed e' fatto di segmenti pieni e non
// nascosti: cosi' ne' ".." ne' ".git" possono entrare.
function isAssetPath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-zA-Z0-9_./-]+\.[a-z0-9]+$/.test(value) &&
    !isAbsolute(value) &&
    !value.split("/").some(part => !part || part.startsWith("."))
  );
}

// site-assets.json e' valido solo se e' un elenco di percorsi, tutti buoni.
function isAssetManifest(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(isAssetPath);
}

// Il codice di errore di Node (ENOENT e simili), letto senza dare per scontato che chi
// arriva nel catch sia davvero un Error.
function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : undefined;
}

export async function buildSite(root: string = projectRoot): Promise<BuildSiteResult> {
  const rootPath = await realpath(root);
  const manifestPath = resolve(rootPath, "site-assets.json");
  const files: unknown = JSON.parse(await readFile(manifestPath, "utf8"));
  if (!isAssetManifest(files)) {
    throw new SnapshotShapeError(manifestPath, "Invalid asset manifest: use paths within public/");
  }
  const source = resolve(rootPath, "public");
  const output = resolve(rootPath, "dist");
  // Si puo' cancellare solo la cartella generata dentro il progetto, e mai seguendo un
  // collegamento: dist/ deve stare nella radice, non altrove.
  if (dirname(output) !== rootPath) throw new ScriptError("Invalid output directory");
  const previous = await lstat(output).catch((error: unknown) => {
    if (errorCode(error) !== "ENOENT") throw error;
    return undefined;
  });
  if (previous?.isSymbolicLink()) throw new ScriptError("Output directory must not be a symbolic link");
  await rm(output, { recursive: true, force: true });
  let originalBytes = 0;
  let deployedBytes = 0;
  for (const file of files) {
    const sourcePath = await realpath(resolve(source, file));
    const inside = relative(source, sourcePath);
    if (inside.startsWith(`..${sep}`) || isAbsolute(inside)) throw new SnapshotShapeError(file, `Invalid asset: ${file}`);
    const content = await readFile(sourcePath);
    const deployed = file.endsWith(".json") ? Buffer.from(JSON.stringify(JSON.parse(content.toString("utf8")))) : content;
    const target = resolve(output, file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, deployed);
    originalBytes += content.length;
    deployedBytes += deployed.length;
  }
  return { files: files.length, originalBytes, deployedBytes };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await buildSite();
  console.log(
    `Published ${result.files} assets: ${result.originalBytes} → ${result.deployedBytes} bytes (${((1 - result.deployedBytes / result.originalBytes) * 100).toFixed(1)}% smaller).`
  );
}
