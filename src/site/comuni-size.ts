// Le classi di grandezza dei comuni, per residenti, e le fonti dei loro incassi: le usano la pagina
// /comuni (src/site/comuni-model.ts) e la sync che calcola mediane e somme (scripts/sync-comuni.ts).

// Da chi arrivano gli incassi, nell'ordine dei file (ComuniItems.income): tributi del comune, Stato,
// regioni e altri enti pubblici, servizi con beni e multe, tutto il resto, prestiti presi, incassi che il comune non ha ancora classificato.
export const INCOME_SOURCES = ["taxes", "state", "regions", "services", "rest", "loans", "unclassified"] as const;
export type IncomeSource = (typeof INCOME_SOURCES)[number];

export const SIZE_LIMITS = [1000, 5000, 20000, 100000, 500000] as const;

// La posizione della classe di un comune, dalla più piccola (0) alla più grande.
export function sizeIndex(residents: number): number {
  const index = SIZE_LIMITS.findIndex(limit => residents < limit);
  return index < 0 ? SIZE_LIMITS.length : index;
}
