// Le classi di grandezza dei comuni, per residenti, e le fonti dei loro incassi: le usano la pagina
// /comuni (src/site/comuni-model.ts), la sync che calcola mediane e somme (scripts/sync-comuni.ts) e la mappa
// delle fonti più alte (scripts/build-comuni-map.ts).

// Da chi arrivano gli incassi, nell'ordine dei file (ComuniItems.income): tributi del comune, Stato,
// regioni e altri enti pubblici, servizi con beni e multe, tutto il resto, prestiti presi, incassi che il comune non ha ancora classificato.
export const INCOME_SOURCES = ["taxes", "state", "regions", "services", "rest", "loans", "unclassified"] as const;
export type IncomeSource = (typeof INCOME_SOURCES)[number];

// I colori della mappa delle fonti: le tre fonti pubbliche o fiscali, e insieme servizi, prestiti e tutto il resto.
export const TOP_SOURCES = ["taxes", "state", "regions", "other"] as const;
export type TopSource = (typeof TOP_SOURCES)[number];

// La fonte da cui un comune ha incassato di più. null se gli incassi ancora da classificare bastano a cambiare
// il primo posto: in quel caso non si può dire.
export function topSource(income: readonly number[]): TopSource | null {
  const unclassified = income[INCOME_SOURCES.indexOf("unclassified")] ?? 0;
  const [first, second] = INCOME_SOURCES.map((source, index) => ({ source, euros: income[index] ?? 0 }))
    .filter(row => row.source !== "unclassified")
    .sort((a, b) => b.euros - a.euros);
  if (first === undefined || second === undefined || first.euros - second.euros <= unclassified) return null;
  return TOP_SOURCES.find(source => source === first.source) ?? "other";
}

export const SIZE_LIMITS = [1000, 5000, 20000, 100000, 500000] as const;

// La posizione della classe di un comune, dalla più piccola (0) alla più grande.
export function sizeIndex(residents: number): number {
  const index = SIZE_LIMITS.findIndex(limit => residents < limit);
  return index < 0 ? SIZE_LIMITS.length : index;
}
