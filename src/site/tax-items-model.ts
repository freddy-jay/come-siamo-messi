// «Di che cosa sono fatti i 42,9 €?» (/pressione-fiscale): il totale di tasse e contributi diviso in quattro
// voci pubblicate più il resto, per l'Italia e per l'UE nello stesso anno. La domanda è quella che sette
// lettori su sette facevano dopo la classifica dei paesi (lettura alla cieca del 22 dicembre 2026).
// Le voci sono di Eurostat (tax-items.json); «tutto il resto» e le distanze sono calcoli del portale, detti
// nei dettagli. Il disegno è .ref-bars.is-inline-ref: la barra è l'Italia, la linea tratteggiata è l'UE.
// Foglia senza DOM: la usano scripts/build-leads.ts e il browser.

import { roundedLimit, widthStyle } from "./answer-bars.ts";
import type { CardTable } from "./card-table.ts";
import { comeVaWords, type ComeVaWords } from "./come-va-model.ts";
import { assertNever } from "./errors.ts";
import type { TaxItemKey, TaxItemsSnapshot, Translate } from "./types.ts";

type TaxPartKey = Exclude<TaxItemKey, "total"> | "rest";

export interface TaxPart {
  readonly key: TaxPartKey;
  readonly italy: number;
  readonly eu: number;
}

export interface TaxComposition {
  readonly year: number;
  readonly italy: number;
  readonly eu: number;
  // Le quattro voci dalla più grande in Italia, poi il resto, sempre ultimo.
  readonly parts: readonly TaxPart[];
}

const PARTS = ["contributions", "personal", "vat", "corporate"] as const;
const round1 = (value: number): number => Math.round(value * 10) / 10;

// L'ultimo anno in cui il totale e le quattro voci ci sono per l'Italia e per l'UE.
export function taxComposition(snapshot: TaxItemsSnapshot): TaxComposition | null {
  const at = (key: TaxItemKey, geo: "italy" | "eu27", year: number): number | undefined => snapshot.items[key][geo].find(point => point.year === year)?.value;
  for (const { year, value: italy } of [...snapshot.items.total.italy].reverse()) {
    const eu = at("total", "eu27", year);
    const named = PARTS.flatMap((key): TaxPart[] => {
      const own = at(key, "italy", year);
      const other = at(key, "eu27", year);
      return own === undefined || other === undefined ? [] : [{ key, italy: own, eu: other }];
    });
    if (eu === undefined || named.length < PARTS.length) continue;
    named.sort((a, b) => b.italy - a.italy);
    const rest: TaxPart = {
      key: "rest",
      italy: round1(italy - named.reduce((sum, part) => sum + part.italy, 0)),
      eu: round1(eu - named.reduce((sum, part) => sum + part.eu, 0))
    };
    return { year, italy, eu, parts: [...named, rest] };
  }
  return null;
}

function partName(t: Translate, key: TaxPartKey): string {
  switch (key) {
    case "contributions":
      return t`Contributi sociali, come quelli per la pensione`;
    case "personal":
      return t`Tasse sul reddito delle persone, come l’IRPEF`;
    case "vat":
      return t`IVA sugli acquisti`;
    case "corporate":
      return t`Tasse sugli utili delle società`;
    case "rest":
      return t`Tutto il resto, come tasse su carburanti e immobili`;
    default:
      return assertNever(key, "voce di tasse e contributi");
  }
}

const eurosOf =
  (t: Translate, words: ComeVaWords) =>
  (value: number): string =>
    t`${words.one.format(value)}\u00a0€`;

function scaleLimit(composition: TaxComposition): number {
  return roundedLimit(composition.parts.flatMap(part => [part.italy, part.eu]));
}

export function taxItemTexts(t: Translate, locale: string, snapshot: TaxItemsSnapshot): Readonly<Record<string, string>> | null {
  const composition = taxComposition(snapshot);
  const [largest] = composition?.parts ?? [];
  if (composition === null || largest === undefined) return null;
  const words = comeVaWords(t, locale);
  const euros = eurosOf(t, words);
  const limit = scaleLimit(composition);
  return {
    "tax-items-question": t`Di che cosa sono fatti i ${euros(composition.italy)}?`,
    "tax-items-label": t`La voce più grande, Italia ${composition.year}: ${partName(t, largest.key)}`,
    "tax-items-value": euros(largest.italy),
    "tax-items-scale-mid": words.tick.format(limit / 2),
    "tax-items-scale-high": t`${words.tick.format(limit)}\u00a0€`,
    ...Object.fromEntries(
      composition.parts.flatMap((part, index) => {
        const key = `tax-item-${String(index + 1)}`;
        return [
          [`${key}-name`, partName(t, part.key)],
          [`${key}-it`, euros(part.italy)],
          [`${key}-eu`, t`UE ${euros(part.eu)}`]
        ];
      })
    )
  };
}

export function taxItemWidths(snapshot: TaxItemsSnapshot): Readonly<Record<string, string>> | null {
  const composition = taxComposition(snapshot);
  if (composition === null) return null;
  const limit = scaleLimit(composition);
  const width = (value: number): string => widthStyle(Math.round((value / limit) * 1000) / 10);
  return Object.fromEntries(
    composition.parts.flatMap((part, index) => [
      [`tax-item-${String(index + 1)}-it`, width(part.italy)],
      [`tax-item-${String(index + 1)}-eu`, width(part.eu)]
    ])
  );
}

// La tabella dei dettagli: le voci con la differenza in punti, il totale in fondo.
export function taxItemTable(t: Translate, locale: string, snapshot: TaxItemsSnapshot): CardTable | null {
  const composition = taxComposition(snapshot);
  if (composition === null) return null;
  const words = comeVaWords(t, locale);
  const row = (name: string, italy: number, eu: number): string[] => {
    const gap = round1(italy - eu);
    return [name, words.one.format(italy), words.one.format(eu), t`${words.sign(gap)}${words.one.format(Math.abs(gap))}\u00a0punti`];
  };
  return {
    caption: t`Tasse e contributi per voce nel ${composition.year}, % del PIL (Eurostat). «Tutto il resto» e le differenze in punti sono calcoli del portale.`,
    head: [t`Voce`, t`Italia`, t`UE-27`, t`Differenza`],
    rows: [...composition.parts.map(part => row(partName(t, part.key), part.italy, part.eu)), row(t`Totale`, composition.italy, composition.eu)]
  };
}
