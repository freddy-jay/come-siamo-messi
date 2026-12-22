// Le classi di grandezza dei comuni, per residenti: le usano la classifica fra pari e lo scontrino di
// /comuni (src/site/comuni-model.ts) e la sync che calcola le mediane (scripts/sync-comuni.ts).

export const SIZE_LIMITS = [1000, 5000, 20000, 100000, 500000] as const;

// La posizione della classe di un comune, dalla più piccola (0) alla più grande.
export function sizeIndex(residents: number): number {
  const index = SIZE_LIMITS.findIndex(limit => residents < limit);
  return index < 0 ? SIZE_LIMITS.length : index;
}
