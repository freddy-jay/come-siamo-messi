// «Come sta andando l'Italia?» e tre riquadri gemelli che litigano di colore: in ognuno l'Italia sta nello
// stesso punto, enorme, e l'UE sotto, nella stessa pastiglia scura. Stipendio, debito, PIL: ogni cifra è
// quella di /italia-in-numeri (italy-model, wages-model).
import { must } from "../../src/site/errors.ts";
import { type ItalyRow, type RowFigures, rowFigures } from "../../src/site/italy-model.ts";
import { wageYears } from "../../src/site/wages-model.ts";
import { italyData } from "../build-leads.ts";
import { SITE_DOMAIN } from "../site.ts";
import { type CardContext, figure, pick, type SocialCard } from "./card.ts";

interface Tile {
  readonly tone: "pay" | "debt" | "growth";
  readonly name: string;
  readonly years: string;
  readonly italy: string;
  readonly eu: string;
}

function signed(context: CardContext, value: number): string {
  return `${value > 0 ? "+" : ""}${figure(context, value, 1)}%`;
}

function share(context: CardContext, value: number): string {
  return `${figure(context, value, 1)}%`;
}

function tiles(context: CardContext): readonly Tile[] {
  const data = italyData();
  const years = wageYears(data.wages);
  const first = must(years[0], "il primo anno degli stipendi");
  const last = must(years.at(-1), "l'ultimo anno degli stipendi");
  const rows = rowFigures(context.t, context.locale, data);
  const row = (name: ItalyRow): RowFigures =>
    must(
      rows.find(item => item.row === name),
      `la riga ${name}`
    );
  const debt = row("debt");
  const growth = row("growth");
  const [from, to] = must(growth.period.match(/\d{4}/g), "gli anni della crescita");
  const debtYear = must(/\d{4}/.exec(debt.period)?.[0], "l'anno del debito");
  return [
    {
      tone: "pay",
      name: pick(context, "Stipendio reale<br>medio lordo", "Average real<br>gross pay"),
      years: `${String(first.year)}–${String(last.year)}`,
      italy: signed(context, last.italy),
      eu: signed(context, last.eu)
    },
    {
      tone: "debt",
      name: pick(context, "Debito pubblico<br>sul PIL", "Public debt<br>to GDP"),
      years: pick(context, `fine ${debtYear}`, `end of ${debtYear}`),
      italy: share(context, debt.italy),
      eu: share(context, debt.eu)
    },
    {
      tone: "growth",
      name: pick(context, "Crescita del<br>PIL reale", "Real GDP<br>growth"),
      years: `${must(from, "l'anno di partenza")}–${must(to, "l'anno di arrivo")}`,
      italy: growth.italyText,
      eu: growth.euText
    }
  ];
}

const css = `
body { background: #17110d; font-family: "Bricolage Grotesque", sans-serif; }
h1 { position: absolute; left: 46px; top: 14px; white-space: nowrap; font: 400 101px/1.36 "Anton"; color: #fff4dc; letter-spacing: 0.004em; }
h1 em { font-style: normal; color: #e9ff3d; }
.tile { position: absolute; top: 166px; width: 392px; height: 464px; overflow: hidden; }
.tile > * { position: absolute; white-space: nowrap; }
.name { left: 48px; top: 22px; font-size: 38px; font-weight: 800; line-height: 1.06; letter-spacing: -0.01em; }
.years { left: 48px; top: 110px; font-size: 30px; font-weight: 600; line-height: 1.2; }
.it { left: 48px; top: 166px; font: 700 30px/1.2 "Space Mono"; text-transform: uppercase; }
.num { left: 44px; top: 196px; height: 122px; display: flex; align-items: center; line-height: 1; transform-origin: left; }
.eu { left: 26px; right: 26px; top: 332px; height: 74px; border-radius: 37px; background: #17110d; color: #fff4dc; display: flex; align-items: center; justify-content: center; gap: 20px; font-weight: 800; font-size: 54px; letter-spacing: -0.01em; }
.eu b { font: 700 34px "Space Mono"; }

.pay { left: 0; background: #2b2fe0; color: #fff4dc; }
.pay::before { content: ""; position: absolute; inset: 0; background: radial-gradient(circle, #4a52ff 34%, transparent 36%) 0 0 / 22px 22px; -webkit-mask-image: linear-gradient(205deg, #000, transparent 60%); }
.pay .num { top: 199px; font-family: "Anton"; font-size: 118px; color: #e9ff3d; transform: scaleX(0.94); text-shadow: 7px 6px 0 #17110d; }
.debt { left: 404px; background: #ff77bd; color: #3a0620; }
.debt .num { font-family: "Fraunces"; font-weight: 900; font-style: italic; font-size: 98px; letter-spacing: -0.045em; font-variation-settings: "opsz" 144; }
.growth { left: 808px; background: #ffc51f; color: #06372a; }
.growth .num { font-family: "Dela Gothic One"; font-size: 66px; letter-spacing: -0.05em; }
.brand { position: absolute; left: 48px; top: 584px; font: 700 30px/1.2 "Space Mono"; color: #fff4dc; }
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const [pay, debt, growth] = tiles(context).map(tile => `${tile.italy} (${pick(context, "UE", "EU")} ${tile.eu}, ${tile.years})`);
    return pick(
      context,
      `Come sta andando l’Italia? Stipendio reale medio lordo ${String(pay)}; debito pubblico sul PIL ${String(debt)}; crescita del PIL reale ${String(growth)}.`,
      `How is Italy doing? Average real gross pay ${String(pay)}; public debt to GDP ${String(debt)}; real GDP growth ${String(growth)}.`
    );
  },
  css,
  body: context => `
<h1>${pick(context, "Come sta andando <em>l’Italia?</em>", "How is <em>Italy</em> doing?")}</h1>
${tiles(context)
  .map(
    tile => `<div class="tile ${tile.tone}">
  <div class="name">${tile.name}</div>
  <div class="years">${tile.years}</div>
  <div class="it">${pick(context, "Italia", "Italy")}</div>
  <div class="num">${tile.italy}</div>
  <div class="eu"><b>${pick(context, "UE", "EU")}</b>${tile.eu}</div>
</div>`
  )
  .join("\n")}
<div class="brand">${SITE_DOMAIN}</div>`
};
