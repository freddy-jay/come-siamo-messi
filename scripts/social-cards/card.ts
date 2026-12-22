// Il contratto di un'anteprima social: l'immagine che X, WhatsApp e LinkedIn mostrano quando qualcuno
// condivide una pagina. Ogni pagina ha un file con lo stesso nome in questa cartella e un disegno tutto suo
// (richiesta del proprietario, 22 dicembre 2026: niente modello uguale per tutte). Le cifre escono dagli
// snapshot, mai scritte a mano. I colori qui sono liberi: sono immagini, non pagine del sito.
import { readFileSync } from "node:fs";
import { numberFormat } from "../../src/site/text.ts";
import type { Translate } from "../../src/site/types.ts";
import type { PageLanguage } from "../build-preloads.ts";
import { SnapshotShapeError } from "../errors.ts";

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

// Lo stesso contesto di scripts/build-leads.ts: t traduce le frasi dei modelli del sito.
export interface CardContext {
  readonly t: Translate;
  readonly locale: string;
  readonly lang: PageLanguage;
}

export interface SocialCard {
  // Che cosa si vede nell'immagine, per chi non la vede: disegno e cifra, una frase.
  readonly alt: (context: CardContext) => string;
  // Il foglio di stile della scheda e il suo <body>, 1200×630 px.
  readonly css: string;
  readonly body: (context: CardContext) => string;
}

// L'italiano e l'inglese di una scritta, uno accanto all'altro: sono parole di un'immagine, non del sito.
export function pick(context: CardContext, it: string, en: string): string {
  return context.lang === "en" ? en : it;
}

export function readSnapshot<T>(file: string, guard: (value: unknown) => value is T): T {
  const path = new URL(`../../public/data/${file}`, import.meta.url);
  const payload: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!guard(payload)) throw new SnapshotShapeError(path.pathname, `snapshot ${file} fuori forma`);
  return payload;
}

// Un numero come lo scrive il sito, con decimals cifre dopo la virgola.
export function figure(context: CardContext, value: number, decimals = 0): string {
  return numberFormat(context.locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
}
