// Le porte sul JSON che arriva dalla rete. CKAN (BDAP) ed Eurostat rispondono `unknown` e
// queste due funzioni sono l'unico modo con cui gli script di sincronizzazione ci guardano
// dentro: stanno qui, e non una copia per script, perché una stretta scritta in un file solo
// lascerebbe larghi gli altri — ed erano già tre copie su tre payload diversi.
//
// Non stanno in scripts/errors.ts di proposito: quello è la gerarchia delle eccezioni, e un
// grep su ScriptError deve trovare i punti in cui una sincronizzazione si ferma, non anche
// dei predicati che non fermano niente. Concerni diversi, file diversi.

// Un oggetto, non un array: typeof [] vale "object", quindi senza Array.isArray la guardia
// accetterebbe [] al posto di { results: … } e il guasto si vedrebbe molto più avanti.
// È la stessa forma della guardia di src/site/types.ts, così le due sponde del portale
// leggono un payload sconosciuto con lo stesso metro.
export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}
