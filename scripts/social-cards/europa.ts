// /europa: una frase e due torri, Italia e UE, in scala da zero (il bordo in basso).
// La parte piena è la spesa senza interessi, il blocco giallo sono gli interessi sul debito.
import { countryName } from "../../src/site/country-name.ts";
import { must } from "../../src/site/errors.ts";
import { ITALY, functionFigures, levelFigures } from "../../src/site/europe-page-model.ts";
import { isEuropeWireSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const BLUE = "#2b36d9";
const NAVY = "#14104a";
const RED = "#ff4b1f";
const CREAM = "#fbf0c9";
const YELLOW = "#ffd21f";

const BASE = 630;
const TALLEST = 504;
const WIDTH = 166;
const GAP = 200;
const FIRST = 620;

interface Tower {
  readonly x: number;
  readonly name: string;
  readonly color: string;
  readonly ink: string;
  readonly total: number;
  readonly without: number;
}

function numbers() {
  const snapshot = readSnapshot("europe.json", isEuropeWireSnapshot);
  const level = must(levelFigures(snapshot), "spesa dei 27 paesi");
  const functions = must(functionFigures(snapshot), "spesa per funzione");
  const interest = must(functions.interest, "interessi sul debito");
  // Totali e interessi devono parlare dello stesso anno.
  must(functions.year === level.year ? level.year : null, "stesso anno per spesa e interessi");
  // Il titolo dice «più» e poi «meno»: se i dati cambiano verso, la scheda va ripensata.
  const holds = level.italy.value > level.eu.value && interest.italyWithout < interest.euWithout;
  must(holds ? holds : null, "Italia sopra l'UE con gli interessi e sotto senza");
  return { level, interest };
}

function alt(context: CardContext): string {
  const { level, interest } = numbers();
  const n = (value: number): string => figure(context, value, 1);
  return pick(
    context,
    `Spesa pubblica in euro ogni 100 di PIL, ${level.year}: con gli interessi sul debito l’Italia è a ${n(level.italy.value)} e l’UE a ${n(level.eu.value)}; senza interessi l’Italia è a ${n(interest.italyWithout)} e l’UE a ${n(interest.euWithout)}.`,
    `Public spending in euros per 100 of GDP, ${level.year}: with debt interest Italy is at ${n(level.italy.value)} and the EU at ${n(level.eu.value)}; without interest Italy is at ${n(interest.italyWithout)} and the EU at ${n(interest.euWithout)}.`
  );
}

function body(context: CardContext): string {
  const { level, interest } = numbers();
  const n = (value: number): string => figure(context, value, 1);
  const scale = TALLEST / level.italy.value;
  const italy: Tower = {
    x: FIRST,
    name: countryName(context.locale, ITALY),
    color: RED,
    ink: "#fff",
    total: level.italy.value,
    without: interest.italyWithout
  };
  const eu: Tower = {
    x: FIRST + WIDTH + GAP,
    name: pick(context, "UE", "EU"),
    color: CREAM,
    ink: NAVY,
    total: level.eu.value,
    without: interest.euWithout
  };
  const y = (value: number): number => BASE - value * scale;
  const tower = (t: Tower): string => {
    const middle = t.x + WIDTH / 2;
    return `<rect x="${t.x}" y="${y(t.without)}" width="${WIDTH}" height="${t.without * scale}" fill="${t.color}"/>
<rect x="${t.x}" y="${y(t.total)}" width="${WIDTH}" height="${(t.total - t.without) * scale}" fill="${YELLOW}"/>
<text x="${middle}" y="${y(t.total) - 16}" class="total">${n(t.total)}</text>
<text x="${middle}" y="${y(t.without) + 92}" class="solid" fill="${t.ink}">${n(t.without)}</text>
<text x="${middle}" y="582" class="name" fill="${t.ink}">${t.name.toUpperCase()}</text>`;
  };
  // La parola sta fra i due blocchi gialli e li tocca entrambi.
  const middle = FIRST + WIDTH + GAP / 2;
  const tick = y(eu.total) + ((eu.total - eu.without) * scale) / 2;
  const word = `<path d="M${FIRST + WIDTH} ${tick}h12M${eu.x - 12} ${tick}h12" stroke="${YELLOW}" stroke-width="6"/>
<text x="${middle}" y="${tick + 17}" class="word">${pick(context, "INTERESSI", "INTEREST")}</text>
<text x="${FIRST + WIDTH + 12}" y="${tick + 82}" class="part">+${n(italy.total - italy.without)}</text>
<text x="${eu.x - 12}" y="${tick + 82}" class="part end">+${n(eu.total - eu.without)}</text>`;
  const lines = pick(context, "L’ITALIA SPENDE|PIÙ DELL’UE.|TOLTI GLI|INTERESSI,|MENO.", "ITALY SPENDS|MORE THAN THE EU.|WITHOUT|INTEREST,|LESS.").split("|");
  // In inglese la seconda riga è più lunga: corpo più piccolo per non toccare le torri.
  const first = context.lang === "en" ? 69 : 82;
  const rows = [122, 208, 310, 396, 482];
  const head = lines
    .map(
      (line, index) =>
        `<text x="48" y="${must(rows[index], "riga del titolo")}" class="${index < 2 ? "head" : "head turn"}" font-size="${index < 2 ? first : 82}">${line}</text>`
    )
    .join("");

  return `<svg width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${BLUE}"/>
${head}
${tower(italy)}${tower(eu)}${word}
<text x="48" y="540" class="small">${pick(context, `Spesa pubblica ogni 100 € di PIL, ${level.year}`, `Public spending per €100 of GDP, ${level.year}`)}</text>
<text x="48" y="592" class="sign">${SITE_DOMAIN}</text>
</svg>`;
}

export const card: Readonly<SocialCard> = {
  alt,
  css: `body{margin:0;background:${BLUE}}
svg{display:block;font-family:"Bricolage Grotesque";font-variant-numeric:tabular-nums}
text{text-anchor:middle}
.head{font-family:"Anton";fill:#fff;text-anchor:start}
.turn{fill:${YELLOW}}
.total{font-family:"Anton";font-size:74px;fill:#fff}
.solid{font-family:"Anton";font-size:74px}
.name{font-family:"Anton";font-size:52px;letter-spacing:2px}
.word{font-family:"Anton";font-size:46px;fill:${YELLOW}}
.part{font-family:"Anton";font-size:52px;fill:${YELLOW};text-anchor:start}
.end{text-anchor:end}
.small{font-weight:600;font-size:30px;fill:#fff;text-anchor:start}
.sign{font-weight:800;font-size:30px;fill:${YELLOW};text-anchor:start}`,
  body
};
