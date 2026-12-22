import { comeVaWords, quarterPeriod } from "../../src/site/come-va-model.ts";
import { must } from "../../src/site/errors.ts";
import { countryRanking, EU, ITALY, pairGrowth } from "../../src/site/growth-model.ts";
import { isComeVaSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

// Il riquadro del grafico: il tempo va da sinistra a destra fino a RIGHT; la cifra più alta delle due linee
// sta a TOP e la più bassa a BOTTOM, così nessun calo esce dal quadro. Stessa scala per Italia e UE.
const LEFT = -4;
const RIGHT = 888;
const TOP = 122;
const BOTTOM = 596;

interface Point {
  readonly x: number;
  readonly y: number;
}

function figures() {
  const snapshot = readSnapshot("come-va.json", isComeVaSnapshot);
  const pair = must(pairGrowth(snapshot), "crescita Italia e UE");
  const ranking = must(countryRanking(snapshot), "classifica dei paesi");
  const { start, end } = pair.range;
  const growth = (geo: string): readonly number[] => {
    const series = must(snapshot.gdp.series[geo], `serie ${geo}`);
    const base = must(series[start], `base ${geo}`);
    return series.slice(start, end + 1).map(value => (must(value, `trimestre ${geo}`) / base - 1) * 100);
  };
  return {
    pair,
    rank: ranking.italyRank,
    count: ranking.rows.length,
    italy: growth(ITALY),
    eu: growth(EU),
    from: quarterPeriod(must(snapshot.gdp.quarters[start], "primo trimestre")).year,
    // L'ultimo mese coperto: l'anno in corso non è finito, e va detto.
    until: quarterPeriod(must(snapshot.gdp.quarters[end], "ultimo trimestre")).end - 1
  };
}

function points(values: readonly number[], yOf: (value: number) => number): readonly Point[] {
  const step = (RIGHT - LEFT) / (values.length - 1);
  return values.map((value, index) => ({ x: LEFT + index * step, y: yOf(value) }));
}

const path = (line: readonly Point[]): string => line.map(({ x, y }, index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

function words(context: CardContext) {
  const data = figures();
  const format = comeVaWords(context.t, context.locale);
  const last = data.rank === data.count;
  const place = String(data.rank);
  const count = String(data.count);
  const until = new Intl.DateTimeFormat(context.locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(data.until);
  const from = String(data.from);
  return {
    from,
    until,
    data,
    italy: format.percentDelta(data.pair.italy),
    eu: format.percentDelta(data.pair.eu),
    kicker: pick(context, `PIL senza inflazione, dal ${from} a ${until}`, `GDP after inflation, ${from} to ${until}`),
    first: last ? pick(context, "Italia ultima", "Italy is last") : pick(context, `Italia ${place}ª`, `Italy ranks ${place}`),
    second: pick(context, `su ${count}`, `of ${count}`)
  };
}

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { data, italy, eu, from, until } = words(context);
    const count = String(data.count);
    const place = String(data.rank);
    return pick(
      context,
      `Due linee su fondo verde dal ${from} a ${until}: il PIL dell’Italia, inflazione esclusa, cresce del ${italy}, quello dell’UE del ${eu}; l’Italia è al posto ${place} su ${count} paesi.`,
      `Two lines on a green field from ${from} to ${until}: Italy’s GDP without inflation grows ${italy}, the EU’s ${eu}; Italy ranks ${place} of ${count} countries.`
    );
  },
  css: `
body { background: #05261d; color: #f2f7ec; }
svg { position: absolute; inset: 0; }
.kicker { position: absolute; left: 52px; top: 32px; font: 700 38px/1 "Bricolage Grotesque"; color: #cfe3d6; }
h1 { position: absolute; left: 48px; top: 72px; font: 400 106px/1.1 "Anton"; text-transform: uppercase; }
h1 span { display: block; }
h1 .big { font-size: 140px; line-height: 1.04; color: #caff33; }
.end { position: absolute; left: 920px; width: 250px; font: 400 76px/1 "Anton"; white-space: nowrap; }
.end b { display: block; font: 800 38px/1.1 "Bricolage Grotesque"; text-transform: uppercase; }
.it { color: #caff33; }
.site { position: absolute; left: 52px; bottom: 24px; font: 600 30px/1 "Bricolage Grotesque"; color: #b9d3c4; }
`,
  body: context => {
    const { data, italy, eu, kicker, first, second } = words(context);
    const high = Math.max(...data.italy, ...data.eu);
    const low = Math.min(0, ...data.italy, ...data.eu);
    const yOf = (value: number): number => BOTTOM - ((value - low) / (high - low)) * (BOTTOM - TOP);
    const zero = yOf(0).toFixed(1);
    const italyLine = points(data.italy, yOf);
    const euLine = points(data.eu, yOf);
    const italyEnd = must(italyLine.at(-1), "fine Italia");
    const euEnd = must(euLine.at(-1), "fine UE");
    // Il distacco: l'area fra le due linee da quando l'Italia resta sempre sotto.
    const behind = data.italy.reduce((found, value, index) => (value >= must(data.eu[index], "trimestre UE") ? index + 1 : found), 0);
    const gap = `${path(euLine.slice(behind))}L${[...italyLine.slice(behind)]
      .reverse()
      .map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`)
      .join("L")}Z`;
    return `
<svg width="1200" height="630" viewBox="0 0 1200 630">
  <defs><pattern id="hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="14" fill="#caff33" fill-opacity=".07"/><rect width="4" height="14" fill="#caff33" fill-opacity=".2"/></pattern></defs>
  <path d="${gap}" fill="url(#hatch)"/>
  <line x1="0" y1="${zero}" x2="${String(RIGHT)}" y2="${zero}" stroke="#8fb5a2" stroke-opacity=".55" stroke-width="2" stroke-dasharray="3 9"/>
  <line x1="${String(RIGHT)}" y1="${(euEnd.y + 24).toFixed(1)}" x2="${String(RIGHT)}" y2="${(italyEnd.y - 30).toFixed(1)}" stroke="#f2f7ec" stroke-opacity=".6" stroke-width="3"/>
  <path d="${path(euLine)}" fill="none" stroke="#f2f7ec" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>
  <path d="${path(italyLine)}" fill="none" stroke="#caff33" stroke-width="22" stroke-opacity=".18" stroke-linejoin="round"/>
  <path d="${path(italyLine)}" fill="none" stroke="#caff33" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/>
  <circle cx="${String(euEnd.x)}" cy="${euEnd.y.toFixed(1)}" r="15" fill="#f2f7ec"/>
  <circle cx="${String(italyEnd.x)}" cy="${italyEnd.y.toFixed(1)}" r="21" fill="#caff33"/>
</svg>
<p class="kicker">${kicker}</p>
<h1><span>${first}</span><span class="big">${second}</span></h1>
<p class="end" style="top:${(euEnd.y - 62).toFixed(0)}px"><b>${pick(context, "UE", "EU")}</b>${eu}</p>
<p class="end it" style="top:${(italyEnd.y - 62).toFixed(0)}px"><b>${pick(context, "Italia", "Italy")}</b>${italy}</p>
<p class="site">${SITE_DOMAIN}</p>`;
  }
};
