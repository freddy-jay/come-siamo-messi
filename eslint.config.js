// Le regole di casa come lint. Ogni regola scritta in CLAUDE.md ("tipi stretti, niente
// any, insiemi chiusi come unioni, niente stato mutabile a livello di modulo, export con
// nome, errori tipizzati") ha qui la riga che la fa rispettare: una regola senza lint
// e' una frase che decade, un lint rosso no.
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import importPlugin from "eslint-plugin-import";
import globals from "globals";

export default tseslint.config(
  // .claude/skills/**/*.js sono flussi di Claude Code: JavaScript con `return` in cima al file, che qui non si legge.
  { ignores: ["public/**", "dist/**", "node_modules/**", "docs/**", "marketing/**", ".arena/**", ".claude/skills/**/*.js"] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  importPlugin.flatConfigs.recommended,
  importPlugin.flatConfigs.typescript,
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.browser, ...globals.node }
    },
    settings: {
      "import/resolver": { node: { extensions: [".ts", ".js"] } },
      "import/extensions": [".ts"]
    },
    rules: {
      // Niente any: unknown e restringimento. (Il resto lo fa noImplicitAny di tsc.)
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unsafe-argument": "error",
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-unsafe-member-access": "error",
      "@typescript-eslint/no-unsafe-return": "error",
      // Niente asserzioni di tipo: i nodi DOM si restringono con instanceof o mustBe().
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/no-non-null-assertion": "error",
      // Insiemi chiusi: ogni switch su un'unione e' esaustivo, con assertNever nel default.
      "@typescript-eslint/switch-exhaustiveness-check": ["error", { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true }],
      "@typescript-eslint/consistent-type-definitions": ["error", "interface"],
      "@typescript-eslint/no-unnecessary-condition": "error",
      // I template t`…` interpolano numeri e booleani di continuo: sono copia, non bug.
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true, allowBoolean: true }],
      // Gli errori si usano o si rilanciano: mai catch (e) {}.
      "@typescript-eslint/no-unused-vars": ["error", { caughtErrors: "all", argsIgnorePattern: "^_" }],
      "no-empty": ["error", { allowEmptyCatch: false }],
      "@typescript-eslint/only-throw-error": "error",
      // Moduli ES con export con nome, niente barrel, niente cicli.
      "import/no-default-export": "error",
      // Un ciclo fatto solo di `import type` non esiste a runtime (verbatimModuleSyntax lo toglie)
      // e la regola lo ignora da sola: context.ts dichiara lo stato per nodo con i tipi di
      // charts.ts e home.ts, che a loro volta importano il contesto.
      "import/no-cycle": ["error", { maxDepth: Infinity }],
      "import/no-unresolved": ["error", { ignore: ["^/", "^node:"] }],
      "import/extensions": ["error", "always", { ignorePackages: true }],
      "import/no-mutable-exports": "error",
      "no-restricted-exports": ["error", { restrictDefaultExports: { direct: true, named: true, defaultFrom: true, namedFrom: true, namespaceFrom: true } }],
      // const per default, var mai.
      "prefer-const": "error",
      "no-var": "error",
      // Niente stato mutabile a livello di modulo: un let in cima al file, o un oggetto
      // condiviso che qualcuno modifica, è invisibile dal punto in cui lo si usa. Lo stato
      // viaggia dentro AppContext; gli oggetti a livello di modulo sono `as const`.
      //
      // I selettori partono da :matches(Program, ExportNamedDeclaration) perché una
      // dichiarazione esportata non è figlia diretta di Program: chiedendo solo Program la
      // regola guardava dalla parte sbagliata, segnalava `const cache = new Map()` e lasciava
      // passare lo stesso identico `export const cache = new Map()`, cioè quello condiviso
      // davvero. Per lo stesso motivo NewExpression non nomina più solo Map e Set: contano
      // anche WeakMap, EventTarget e chiunque altro nasca mutabile.
      //
      // Restano fuori due cose, e sono le uniche. Il valore avvolto in `as const` o annotato
      // `readonly` / `Readonly<…>`: la regola si fidava già del primo marchio di sola lettura,
      // il secondo dice la stessa cosa a tsc (è così che vivono MISSION_LABELS, SHARE_BASES,
      // le tabelle EN e gli elenchi delle fonti). E i pochi oggetti-valore che questo codice
      // costruisce solo come costanti: URL (un percorso), TextDecoder e i formattatori Intl.
      // L'elenco è corto apposta: se cresce, la regola non sta più dicendo nulla.
      "no-restricted-syntax": [
        "error",
        {
          selector: ":matches(Program, ExportNamedDeclaration) > VariableDeclaration[kind='let']",
          message: "Niente stato mutabile a livello di modulo: passa il valore dentro AppContext."
        },
        {
          selector:
            ":matches(Program, ExportNamedDeclaration) > VariableDeclaration[kind='const'] > VariableDeclarator:not([id.typeAnnotation.typeAnnotation.operator='readonly']):not([id.typeAnnotation.typeAnnotation.typeName.name=/^Readonly/]) > :matches(ObjectExpression, ArrayExpression, NewExpression:not([callee.name=/^(URL|TextDecoder)$/]):not([callee.object.name='Intl']))",
          message: "Un oggetto a livello di modulo è stato condiviso: rendilo `as const`, annotalo `readonly` / `Readonly<…>`, o spostalo in AppContext."
        },
        { selector: "TSEnumDeclaration", message: "Insiemi chiusi come unioni di stringhe, non enum (Node non li toglie dal codice)." }
      ]
    }
  },
  {
    // L'unica deroga alla regola qui sopra, e sta scritta nella configurazione invece che in un
    // commento eslint-disable dentro il file, cosi' si vede da fuori quanto e' larga: una riga in
    // un file solo.
    //
    // src/site/theme.ts tiene la tavolozza letta dal blocco :root in un `let`. Non puo' viaggiare
    // dentro AppContext: theme.ts e' una foglia che non importa nulla (un modulo che gira anche in Node
    // la caricherebbe con un import dinamico, perche' li' non esiste il DOM), e i colori si leggono in un centinaio di
    // punti dentro i grafici, che non hanno il contesto sotto mano. Non puo' nemmeno sparire:
    // rileggere le settantacinque variabili a ogni chiamata vorrebbe dire un ricalcolo di stile per
    // ogni movimento del mouse sopra un grafico, e le schede si ridisegnano a ogni movimento.
    //
    // La ragione per cui la deroga non tradisce la regola: lo stato in questione NON e' del
    // portale, e' del documento. Sono le custom property che il browser ha calcolato, e theme.ts le
    // rispecchia. Resta visibile dal punto d'uso perche' si legge chiamando siteTheme(), che e' una
    // chiamata di funzione e non una costante: nessuno puo' scambiarla per un valore fermo.
    files: ["src/site/theme.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            ":matches(Program, ExportNamedDeclaration) > VariableDeclaration[kind='const'] > VariableDeclarator:not([id.typeAnnotation.typeAnnotation.operator='readonly']):not([id.typeAnnotation.typeAnnotation.typeName.name=/^Readonly/]) > :matches(ObjectExpression, ArrayExpression, NewExpression:not([callee.name=/^(URL|TextDecoder)$/]):not([callee.object.name='Intl']))",
          message: "Un oggetto a livello di modulo è stato condiviso: rendilo `as const`, annotalo `readonly` / `Readonly<…>`, o spostalo in AppContext."
        },
        { selector: "TSEnumDeclaration", message: "Insiemi chiusi come unioni di stringhe, non enum (Node non li toglie dal codice)." }
      ]
    }
  },
  {
    // eslint.config.js stesso e' JavaScript senza progetto tsc: le regole che chiedono i
    // tipi vanno spente una per una. Il loro elenco sta dentro disableTypeChecked.rules e
    // va copiato qui dentro: scrivere `rules` dopo lo spread sostituirebbe l'intero
    // oggetto, lasciando accese proprio le regole che qui non possono funzionare.
    files: ["eslint.config.js"],
    ...tseslint.configs.disableTypeChecked,
    rules: {
      ...tseslint.configs.disableTypeChecked.rules,
      "import/no-default-export": "off",
      "no-restricted-exports": "off",
      // Il pacchetto typescript-eslint dichiara solo "exports", che il risolutore storico
      // di eslint-plugin-import non legge: e' installato, ma lui non lo trova.
      "import/no-unresolved": ["error", { ignore: ["^typescript-eslint$"] }]
    }
  }
);
