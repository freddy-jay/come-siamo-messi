// Controllo di sintassi sul codice Node del progetto: il server e gli script di
// sincronizzazione. I moduli del sito sono TypeScript sotto src/site/ e li controlla tsc
// (npm run typecheck). Prima l'elenco era scritto a mano dentro package.json e ogni file
// nuovo restava fuori dal controllo senza che nulla lo dicesse.
import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

const files = [
  "server.ts",
  ...readdirSync(fileURLToPath(new URL("../scripts/", import.meta.url)))
    .filter(file => file.endsWith(".ts"))
    .sort()
    .map(file => `scripts/${file}`)
] as const;

for (const file of files) execFileSync(process.execPath, ["--check", file], { cwd: root, stdio: "inherit" });
process.stdout.write(`sintassi verificata su ${files.length} file\n`);
