// /vocabolario: un muro di parole dei conti pubblici, tutte quelle della pagina. Una è cerchiata a pennarello
// e tradotta a mano in parole di tutti i giorni; in basso quante sono in tutto, contate dal codice.
import { readFileSync } from "node:fs";
import { must } from "../../src/site/errors.ts";
import { GLOSSARY_IDS, type GlossaryId } from "../../src/site/glossary.ts";
import { figure, pick, type CardContext, type SocialCard } from "./card.ts";

const BLUE = "#1d14a8";
const WHITE = "#ffffff";
const YELLOW = "#ffe13a";
const CIRCLED: GlossaryId = "saldo-netto-da-finanziare";

// Le parole come le scrive la pagina pubblicata, nella sua lingua: il titolo di ogni voce.
function terms(context: CardContext): ReadonlyMap<GlossaryId, string> {
  const path = context.lang === "en" ? "en/vocabolario.html" : "vocabolario.html";
  const html = readFileSync(new URL(`../../public/${path}`, import.meta.url), "utf8");
  return new Map(GLOSSARY_IDS.map(id => [id, must(new RegExp(`<h3 id="${id}-titolo">([^<]+)</h3>`).exec(html)?.[1], `voce ${id}`)]));
}

// Una riga del muro, larga quanto la scheda: il corpo si adatta al numero di lettere.
function row(words: readonly string[], top: number): string {
  const letters = words.join("").length;
  const size = Math.min(62, (1104 - 26 * (words.length - 1)) / (letters * 0.445));
  const spans = words.map(word => `<span>${word}</span>`).join("");
  return `<p class="row" style="top:${String(top)}px;font-size:${size.toFixed(1)}px">${spans}</p>`;
}

function body(context: CardContext): string {
  const words = terms(context);
  const circled = must(words.get(CIRCLED), "la parola cerchiata");
  const others = GLOSSARY_IDS.filter(id => id !== CIRCLED).map(id => must(words.get(id), id));
  // Quattro righe con un numero di lettere simile, nell'ordine della pagina: tre sopra e una sotto.
  const total = others.join("").length;
  const rows: string[][] = [[], [], [], []];
  let seen = 0;
  for (const word of others) {
    rows[Math.min(3, Math.floor(((seen + word.length / 2) / total) * 4))]?.push(word);
    seen += word.length;
  }
  const count = figure(context, GLOSSARY_IDS.length);
  const tops = [34, 102, 170, 470];
  return `${rows.map((list, index) => row(list, must(tops[index], "riga"))).join("")}
<h1 class="${context.lang}">${circled}</h1>
<svg width="1200" height="630" viewBox="0 0 1200 630">
  <path d="M 270 258 C 560 230, 990 232, 1110 270 C 1200 302, 1150 362, 900 376 C 620 390, 240 388, 105 355 C 8 326, 56 274, 270 250 C 420 236, 600 234, 730 242" fill="none" stroke="${YELLOW}" stroke-width="9" stroke-linecap="round"/>
</svg>
<p class="plain ${context.lang}">${pick(context, "= i soldi che mancano", "= the money that’s missing")}</p>
<p class="count">${pick(context, `<b>${count}</b> parole dei conti, tradotte`, `<b>${count}</b> public-money words, translated`)}</p>
<p class="site">comesiamomessi.it</p>`;
}

const css = `
body { background: ${BLUE}; color: ${WHITE}; }
p, h1 { margin: 0; position: absolute; white-space: nowrap; }
svg { position: absolute; left: 0; top: 0; display: block; }
.row { left: 48px; width: 1104px; display: flex; justify-content: space-between; font-family: "Anton", sans-serif; line-height: 62px; height: 62px; text-transform: uppercase; color: #8a83f5; }
.row span:nth-child(even) { color: #655dda; }
h1 { left: 0; width: 1200px; top: 254px; text-align: center; font: 400 94px/112px "Anton", sans-serif; text-transform: uppercase; }
h1.en { font-size: 88px; }
.plain { left: 0; width: 1200px; text-align: center; top: 366px; font: 400 112px/1 "Caveat Brush", cursive; color: ${YELLOW}; transform: rotate(-1.5deg); }
.plain.en { font-size: 104px; }
.count { left: 48px; top: 548px; font: 600 46px/1 "Bricolage Grotesque", sans-serif; }
.count b { font-weight: 800; font-size: 60px; color: ${YELLOW}; }
.site { right: 48px; top: 564px; font: 700 30px/1 "Space Mono", monospace; color: #c4c0ff; }
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const words = terms(context);
    const circled = must(words.get(CIRCLED), "la parola cerchiata");
    const count = figure(context, GLOSSARY_IDS.length);
    return pick(
      context,
      `Un muro di parole dei conti pubblici, con «${circled}» cerchiato e tradotto a mano: i soldi che mancano. In tutto ${count} parole così.`,
      `A wall of public-accounts words, with “${circled}” circled and translated by hand: the money that’s missing. ${count} words like this in all.`
    );
  },
  css,
  body
};
