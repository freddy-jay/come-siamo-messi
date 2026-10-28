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

// Il patrimonio scritto nel campo di «Dove ti collochi?», come lo scrive una persona: con o senza i
// separatori delle migliaia (punto, virgola, apostrofo, spazio), con «€», con il meno tipografico
// (il patrimonio netto può essere negativo). Un separatore seguito da tre cifre è delle migliaia;
// una virgola o un punto finali seguiti da una o due cifre sono i decimali. Null se non è un numero:
// la scheda allora chiede di scriverlo, invece di collocare un patrimonio inventato.
export function parseWealthAmount(text: string): number | null {
  const cleaned = text.replace(/[\s\u00a0\u202f€]/g, "").replace(/[\u2212\u2013]/g, "-");
  if (!/^-?[\d.,']+$/.test(cleaned)) return null;
  const negative = cleaned.startsWith("-");
  const body = negative ? cleaned.slice(1) : cleaned;
  const decimals = /^(.*)[.,](\d{1,2})$/.exec(body);
  const integerPart = decimals ? (decimals[1] ?? "") : body;
  const fraction = decimals ? (decimals[2] ?? "") : "";
  if (!/^(?:\d{1,3}(?:[.,']\d{3})*|\d+)$/.test(integerPart)) return null;
  const value = Number(`${integerPart.replace(/[.,']/g, "")}${fraction === "" ? "" : `.${fraction}`}`);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

// «Come cambia la ricchezza con l'età?» (indagine sui bilanci delle famiglie): la classe d'età con la
// mediana più alta è la risposta della scheda. A parità di mediana vince la prima nell'ordine della
// fonte, così la risposta non dipende da come il motore ordina.
export function peakMedianGroup<Group extends { readonly medianNetWealth: number }>(groups: readonly Group[]): Group | undefined {
  return groups.reduce<Group | undefined>((best, group) => (best === undefined || group.medianNetWealth > best.medianNetWealth ? group : best), undefined);
}

// Il colore delle caselle: una rampa sola per tutta la tabella, fino alla quota più alta. Le colonne
// sommano tutte a 100 sugli stessi dieci decimi, quindi una casella si legge contro tutte le altre (su
// /redditi la rampa è per colonna perché le età hanno pesi molto diversi). Il pavimento evita di
// dividere per zero se una tabella arrivasse vuota.
export function heatPeak(groups: readonly { readonly decileShares: readonly number[] }[]): number {
  return Math.max(0.1, ...groups.flatMap(group => group.decileShares));
}
