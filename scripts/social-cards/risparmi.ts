// /risparmi: due salvadanai identici sullo stesso pavimento, la media di tutte le famiglie e quella della
// metà meno ricca. L'area di ciascun maiale è proporzionale alla cifra (lato = radice del rapporto).
import { must } from "../../src/site/errors.ts";
import { wealthPeriodLabel } from "../../src/site/leads.ts";
import { savingsTexts } from "../../src/site/savings-model.ts";
import { isInflationSnapshot, isWealthSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

interface Figures {
  readonly mean: string;
  readonly lowerHalf: string;
  readonly period: string;
  // metà meno ricca / tutte le famiglie, dai valori non arrotondati
  readonly ratio: number;
}

function figures(context: CardContext): Figures {
  const wealth = readSnapshot("wealth.json", isWealthSnapshot);
  const inflation = readSnapshot("inflation.json", isInflationSnapshot);
  const texts = must(savingsTexts(context.t, context.locale, wealth, inflation), "scritte di /risparmi");
  const last = must(wealth.series.at(-1), "ultimo anno di wealth.json");
  const year = last.year;
  const all = must(last.perHousehold.deposits, "depositi per famiglia");
  const half = wealth.groups.find(group => group.key === "b50")?.years.find(item => item.year === year);
  const lower = must(half?.perHousehold.deposits, "depositi per famiglia della metà meno ricca");
  return {
    mean: must(texts["savings-deposits-value"], "media dei depositi"),
    lowerHalf: must(texts["savings-group-b50-deposits"], "depositi della metà meno ricca"),
    period: wealthPeriodLabel(context.t, wealth.coverage, year),
    ratio: lower / all
  };
}

// Pavimento e scala del salvadanaio grande: il piccolo usa scala × √rapporto.
const FLOOR = 538;
const BIG = 0.93;

// Salvadanaio di profilo, muso a sinistra, piedi su y = 0; i due disegni sono lo stesso, solo in scala.
const PIG = `
<g stroke="#4a2012" stroke-width="12" stroke-linejoin="round" stroke-linecap="round">
  <path d="M55 -360 Q95 -470 175 -440 Q190 -370 140 -310 Z" fill="#e8569a"/>
  <path d="M226 -235 q52 6 40 -34 q-10 -28 -28 -8 q-6 24 36 30" fill="none"/>
  <path d="M-150 -90 V-8 H-80 V-70 M75 -70 V-8 H145 V-90" fill="#e8569a"/>
  <ellipse cx="0" cy="-212" rx="232" ry="178" fill="#ff85bd"/>
  <path d="M-205 -262 L-240 -266 Q-280 -205 -240 -146 L-200 -150 Z" fill="#ff85bd"/>
  <ellipse cx="-240" cy="-206" rx="32" ry="60" fill="#ffaed3"/>
  <path d="M-160 -340 Q-192 -440 -150 -458 Q-80 -440 -58 -378 Z" fill="#ff85bd"/>
  <path d="M-145 -370 Q-160 -425 -142 -434 Q-105 -418 -90 -386 Z" fill="#e8569a" stroke="none"/>
</g>
<g fill="#4a2012">
  <ellipse cx="-250" cy="-224" rx="7" ry="14"/><ellipse cx="-249" cy="-187" rx="7" ry="14"/>
  <ellipse cx="-128" cy="-278" rx="15" ry="22"/>
  <rect x="-22" y="-399" width="120" height="22" rx="11"/>
</g>
<circle cx="-122" cy="-287" r="6" fill="#fff"/>
<ellipse cx="-126" cy="-222" rx="28" ry="17" fill="#e8569a" opacity=".65"/>
<path d="M-196 -142 q34 26 70 6" fill="none" stroke="#4a2012" stroke-width="10" stroke-linecap="round"/>
<path d="M60 -355 Q130 -340 172 -292" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" opacity=".7"/>
<path d="M-5 -390 A43 62 0 0 1 81 -390 Z" fill="#ffd23f" stroke="#4a2012" stroke-width="9" stroke-linejoin="round"/>
<text x="38" y="-399" text-anchor="middle" font-family="Dela Gothic One" font-size="34" fill="#4a2012">€</text>`;

function pig(left: number, scale: number): string {
  // il muso arriva a x = −276 nelle coordinate del disegno
  const x = left + 276 * scale;
  return `<ellipse cx="${x}" cy="${FLOOR}" rx="${230 * scale}" ry="${20 * scale}" fill="#4a2012" opacity=".22"/>
<g transform="translate(${x} ${FLOOR}) scale(${scale})">${PIG}</g>`;
}

function body(context: CardContext): string {
  const { mean, lowerHalf, period, ratio } = figures(context);
  return `<svg class="art" viewBox="0 0 1200 630" width="1200" height="630" aria-hidden="true">
<g fill="#fff" opacity=".75"><circle cx="566" cy="146" r="10"/><circle cx="1146" cy="318" r="7"/><circle cx="868" cy="362" r="8"/></g>
<path d="M48 ${FLOOR} H1152" stroke="#4a2012" stroke-width="7" stroke-linecap="round"/>
${pig(48, BIG)}
${pig(592, BIG * Math.sqrt(ratio))}
<g fill="none" stroke="#4a2012" stroke-width="6" stroke-linecap="round">
<path d="M622 222 C 570 270, 540 180, 458 238"/><path d="M896 440 C 870 462, 862 420, 828 426"/></g>
<g fill="#4a2012"><circle cx="458" cy="238" r="10"/><circle cx="828" cy="426" r="7"/></g>
</svg>
<h1>${pick(context, "Conti e depositi: media per famiglia", "Accounts and deposits: average per family")}</h1>
<div class="all"><span>${pick(context, "Tutte le famiglie", "All families")}</span><b>${mean}</b></div>
<div class="low"><span>${pick(context, "La metà<br>meno ricca", "The less<br>wealthy half")}</span><b>${lowerHalf}</b></div>
<p class="foot"><b>${SITE_DOMAIN}</b><span>${period}</span></p>`;
}

const CSS = `
body { background: #a8dcf7; color: #4a2012; }
.art { position: absolute; inset: 0; }
h1 { position: absolute; left: 52px; top: 48px; font: 400 44px/1.2 "Dela Gothic One"; white-space: nowrap; }
.all, .low { position: absolute; display: flex; flex-direction: column; white-space: nowrap; }
.all { left: 604px; top: 123px; width: 544px; height: 165px; padding-top: 6px; box-sizing: border-box; justify-content: center; align-items: center;
  background: #fff7e6; border: 7px solid #4a2012; border-radius: 24px; box-shadow: 12px 13px 0 #4a2012; transform: rotate(-2deg); }
.all span { font: 700 34px/1 "Bricolage Grotesque"; }
.all b { font: 400 112px/1.1 "Anton"; }
.low { right: 50px; bottom: 112px; align-items: center; width: 262px; padding: 14px 0 6px; background: #4a2012; color: #fff7e6;
  border-radius: 20px; transform: rotate(2deg); }
.low span { font: 700 32px/1.12 "Bricolage Grotesque"; text-align: center; }
.low b { font: 400 76px/1.18 "Anton"; color: #ff9cca; }
.all::before { content: ""; position: absolute; left: 12px; top: 68px; width: 14px; height: 14px; border-radius: 50%;
  background: #a8dcf7; border: 5px solid #4a2012; }
.foot { position: absolute; left: 52px; top: 572px; display: flex; gap: 28px; font: 500 30px/1 "Bricolage Grotesque"; }
.foot b { font-weight: 800; }
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { mean, lowerHalf, period } = figures(context);
    return pick(
      context,
      `Due salvadanai rosa in scala: su conti e depositi ${mean} in media per famiglia fra tutte le famiglie, ${lowerHalf} nella metà meno ricca (${period}).`,
      `Two pink piggy banks drawn to scale: in accounts and deposits, ${mean} per family on average across all families, ${lowerHalf} in the less wealthy half (${period}).`
    );
  },
  css: CSS,
  body
};
