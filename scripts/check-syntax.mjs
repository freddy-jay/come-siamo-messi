// Controllo di sintassi su tutto il codice del progetto: il server, gli script di
// sincronizzazione e i moduli del sito. Prima l'elenco era scritto a mano dentro
// package.json e ogni file nuovo restava fuori dal controllo senza che nulla lo dicesse.
import { readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { siteModules } from "./site-modules.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

const files = [
  "server.mjs",
  ...readdirSync(fileURLToPath(new URL("../scripts/", import.meta.url))).filter(file => file.endsWith(".mjs")).sort().map(file => `scripts/${file}`),
  ...siteModules().map(file => `public/${file}`)
];

for (const file of files) execFileSync(process.execPath, ["--check", file], { cwd: root, stdio: "inherit" });
process.stdout.write(`sintassi verificata su ${files.length} file\n`);
