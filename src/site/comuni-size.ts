// Le classi di grandezza dei comuni, per residenti, e le fonti dei loro incassi: le usano la pagina
// /comuni (src/site/comuni-model.ts), la sync che calcola mediane e somme (scripts/sync-comuni.ts) e la mappa
// delle fonti più alte (scripts/build-comuni-map.ts).

import type { TransferBand } from "./types.ts";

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

// Quanto degli incassi per funzionare (titoli 1, 2 e 3) viene da altri enti pubblici, in quarti: 3 e 4 sono oltre la
// metà. null se gli incassi da classificare, tutti da una parte o tutti dall'altra, bastano a passare la metà.
export function transferBand(others: number, current: number, unclassified: number): TransferBand | null {
  const over = 2 * others > current;
  if (over !== 2 * others > current + unclassified || over !== 2 * (others + unclassified) > current + unclassified) return null;
  if (over) return 4 * others > 3 * current ? 4 : 3;
  return 4 * others > current ? 2 : 1;
}

export const SIZE_LIMITS = [1000, 5000, 20000, 100000, 500000] as const;

// La posizione della classe di un comune, dalla più piccola (0) alla più grande.
export function sizeIndex(residents: number): number {
  const index = SIZE_LIMITS.findIndex(limit => residents < limit);
  return index < 0 ? SIZE_LIMITS.length : index;
}
