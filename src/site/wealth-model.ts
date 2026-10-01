// La parte pura della pagina della ricchezza, senza DOM: la provano i test sotto Node
// (test/breakdown.test.ts), e la usa app/wealth.ts.

// Le fasce che la Banca d'Italia pubblica: la metà meno ricca e ognuno dei cinque decili sopra, che
// insieme fanno il totale.
export const WEALTH_GROUP_KEYS = ["b50", "d6", "d7", "d8", "d9", "d10"] as const;

// Se in un anno ne manca una, le altre non diventano un nuovo cento per cento (le quote sulle barre
// si gonfierebbero): la scena lo dice invece di ridistribuire. Una fascia contata due volte non fa
// una ripartizione completa.
export function hasCompleteWealthGroups(items: readonly { readonly key: string }[]): boolean {
  return items.length === WEALTH_GROUP_KEYS.length && WEALTH_GROUP_KEYS.every(key => items.some(item => item.key === key));
}
