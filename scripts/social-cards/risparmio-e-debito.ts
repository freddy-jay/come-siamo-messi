// /risparmio-e-debito: la domanda della pagina, poi Italia e Grecia in barre tutte sulla stessa scala
// (euro ogni 100 di PIL): debiti pubblici lunghi quasi uguali, risparmio di un anno molto diverso.
import { must } from "../../src/site/errors.ts";
import { countryName, countryPoints, type CountryPoint } from "../../src/site/savings-debt-model.ts";
import { isSavingsDebtSnapshot } from "../../src/site/types.ts";
import { SnapshotShapeError } from "../errors.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const PAPER = "#ff4a24";
const INK = "#1d0b06";
const CREAM = "#fff3dc";
const GOLD = "#ffd23f";

// Una sola scala per debito e risparmio: le barre partono tutte da BASE, UNIT px per ogni euro su 100.
const BASE = 232;
const UNIT = 5.1;

function numbers() {
  const snapshot = readSnapshot("savings-debt.json", isSavingsDebtSnapshot);
  const points = countryPoints(snapshot);
  const find = (geo: string): CountryPoint =>
    must(
      points.find(point => point.geo === geo),
      `paese ${geo}`
    );
  const italy = find("IT");
  const greece = find("EL");
  // «Tanto debito» regge solo finché sono i due debiti più alti del confronto.
  const floor = Math.min(italy.debt, greece.debt);
  if (points.filter(point => point.debt > floor).length > 1)
    throw new SnapshotShapeError("savings-debt.json", "Italia e Grecia non sono più i due debiti più alti");
  return { year: snapshot.countries.year, italy, greece };
}

function alt(context: CardContext): string {
  const { year, italy, greece } = numbers();
  const n = (value: number): string => figure(context, value, 1);
  return pick(
    context,
    `Barre sulla stessa scala, ogni 100 € di PIL nel ${year}: debito pubblico ${n(italy.debt)} € in Italia e ${n(greece.debt)} € in Grecia; risparmio di un anno di famiglie e imprese ${n(italy.saving)} € e ${n(greece.saving)} €.`,
    `Bars on one scale, per €100 of GDP in ${year}: public debt €${n(italy.debt)} in Italy and €${n(greece.debt)} in Greece; one year's saving of households and firms €${n(italy.saving)} and €${n(greece.saving)}.`
  );
}

function body(context: CardContext): string {
  const { year, italy, greece } = numbers();
  const amount = (value: number): string => pick(context, `${figure(context, value, 1)} €`, `€${figure(context, value, 1)}`);
  const row = (point: CountryPoint, value: number, y: number, height: number, kind: "debt" | "saving"): string => {
    const width = value * UNIT;
    const middle = y + height / 2;
    return `<text x="52" y="${middle + 15}" class="country">${countryName(context.locale, point.geo)}</text>
<rect x="${BASE}" y="${y}" width="${width}" height="${height}" fill="${kind === "debt" ? INK : GOLD}"/>
<text x="${BASE + width + 22}" y="${middle + (kind === "debt" ? 19 : 27)}" class="${kind}">${amount(value)}</text>`;
  };
  return `<svg width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${PAPER}"/>
<text x="50" y="100" class="head" textLength="1100" lengthAdjust="spacingAndGlyphs">${pick(context, "Nei paesi con più debito pubblico", "Do countries with more public debt")}</text>
<text x="50" y="188" class="head">${pick(context, "si risparmia di più?", "save more?")}</text>
<text x="52" y="251" class="label">${pick(context, "Debito pubblico", "Public debt")}</text>
${row(italy, italy.debt, 267, 48, "debt")}
${row(greece, greece.debt, 323, 48, "debt")}
<text x="52" y="426" class="label">${pick(context, "Risparmio di un anno, famiglie e imprese", "One year's saving, households and firms")}</text>
${row(italy, italy.saving, 445, 62, "saving")}
${row(greece, greece.saving, 522, 62, "saving")}
<path d="M${BASE} 267V371M${BASE} 445V584" stroke="${CREAM}" stroke-width="5"/>
<text x="1150" y="251" class="unit">${pick(context, `Ogni 100 € di PIL, ${year}`, `Per €100 of GDP, ${year}`)}</text>
<text x="1150" y="582" class="sign">comesiamomessi.it</text>
</svg>`;
}

export const card: Readonly<SocialCard> = {
  alt,
  css: `body{margin:0;background:${PAPER}}
svg{display:block;font-family:"Bricolage Grotesque";fill:${INK}}
.head{font-family:Anton;font-size:86px;fill:${CREAM}}
.label{font-size:40px;font-weight:800}
.country{font-size:44px;font-weight:700}
.debt{font-family:Anton;font-size:52px}
.saving{font-family:Anton;font-size:74px;fill:${CREAM}}
.unit{font-size:36px;font-weight:700;text-anchor:end}
.sign{font-size:31px;font-weight:600;text-anchor:end}`,
  body
};
