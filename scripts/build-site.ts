import { lstat, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));

export async function buildSite(root = projectRoot) {
  root = await realpath(root);
  const files = JSON.parse(await readFile(resolve(root, "site-assets.json"), "utf8"));
  if (
    !Array.isArray(files) ||
    files.some(
      file =>
        typeof file !== "string" ||
        !/^[a-zA-Z0-9_./-]+\.[a-z0-9]+$/.test(file) ||
        isAbsolute(file) ||
        file.split("/").some(part => !part || part.startsWith("."))
    )
  ) {
    throw new Error("Invalid asset manifest: use paths within public/");
  }
  const source = resolve(root, "public");
  const output = resolve(root, "dist");
  // Only this project's generated directory can be cleaned; never follow a link.
  if (dirname(output) !== root) throw new Error("Invalid output directory");
  const previous = await lstat(output).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (previous?.isSymbolicLink()) throw new Error("Output directory must not be a symbolic link");
  await rm(output, { recursive: true, force: true });
  let originalBytes = 0;
  let deployedBytes = 0;
  for (const file of files) {
    const sourcePath = await realpath(resolve(source, file));
    const inside = relative(source, sourcePath);
    if (inside.startsWith(`..${sep}`) || isAbsolute(inside)) throw new Error(`Invalid asset: ${file}`);
    const content = await readFile(sourcePath);
    const deployed = file.endsWith(".json") ? Buffer.from(JSON.stringify(JSON.parse(content))) : content;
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
