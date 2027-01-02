// /autovelox, «Quanti autovelox sono in regola?»: tutte le frasi, le cifre, le larghezze e le classi della
// pagina, da speed-cameras.json. La pagina è HTML statico: le scrive scripts/build-leads.ts, le righe e le
// colonne scripts/build-italy.ts, e nessun modulo le riscrive nel browser. Foglia senza DOM.
//
// Della fonte sono gli autovelox omologati e spenti, le multe di ogni corpo di polizia e gli importi di legge;
// i totali, le quote su 100 e la multa ridotta del 30% sono calcoli del portale, e la pagina lo scrive.
import { roundedLimit } from "./answer-bars.ts";
import { columnChart } from "./column-chart.ts";
import { must } from "./errors.ts";
import type { SearchHead } from "./leads.ts";
import { rankBarClass, rankBars } from "./rank-bars.ts";
import { scaleBarWidth } from "./scale-bars.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { SpeedCamerasSnapshot, SpeedingBand, Translate } from "./types.ts";
import { unitRowWidths } from "./unit-grid.ts";

type YearRow = SpeedCamerasSnapshot["yearly"][number];

export function finesOf({ roadPolice, carabinieri, localPolice }: YearRow): number {
  return roadPolice + carabinieri + localPolice;
}

// Gli autovelox in regola ogni 100 contati.
export function approvedShare({ census }: SpeedCamerasSnapshot): number {
  return Math.round((census.approved / (census.approved + census.off)) * 100);
}

interface Words {
  readonly whole: (value: number) => string;
  readonly euros: (value: number) => string;
  readonly cents: (value: number) => string;
  readonly millions: (value: number) => string;
}

function words(t: Translate, locale: string): Words {
  const integer = numberFormat(locale, { maximumFractionDigits: 0, useGrouping: "always" });
  const two = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return {
    whole: value => integer.format(value),
    euros: value => t`${integer.format(value)}\u00a0€`,
    cents: value => t`${two.format(value)}\u00a0€`,
    millions: value => two.format(value / 1_000_000)
  };
}

function longDate(locale: string, date: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(date));
}

function bandName(t: Translate, { over, upTo }: SpeedingBand): string {
  if (upTo === null) return t`Oltre ${over}\u00a0km/h`;
  return over === 0 ? t`Fino a ${upTo}\u00a0km/h` : t`Oltre ${over} e fino a ${upTo}\u00a0km/h`;
}

function lead(t: Translate, locale: string, data: SpeedCamerasSnapshot): string {
  const w = words(t, locale);
  const { census } = data;
  return t`Il ${longDate(locale, census.date)} erano in regola ${w.whole(census.approved)} autovelox su ${w.whole(census.approved + census.off)}. Gli altri ${w.whole(census.off)} sono stati spenti.`;
}

// Tutte le scritte della pagina, per nome di data-lead.
export function speedCamerasTexts(t: Translate, locale: string, data: SpeedCamerasSnapshot): Readonly<Record<string, string>> {
  const w = words(t, locale);
  const { census, regions, bands, yearly } = data;
  const share = approvedShare(data);
  const top = must(regions[0], "il primo territorio");
  const [lowest, highest] = [must(bands[0], "la prima fascia"), must(bands.at(-1), "l'ultima fascia")];
  const last = must(yearly.at(-1), "l'ultimo anno");
  const limit = bandLimit(data);
  return {
    "velox-lead": lead(t, locale, data),
    "velox-phone-value": t`${share} su 100`,
    "velox-phone-context": t`gli autovelox in regola il ${longDate(locale, census.date)}: ${w.whole(census.approved)} su ${w.whole(census.approved + census.off)}. Gli altri ${w.whole(census.off)} sono stati spenti.`,
    "velox-share-on": t`${share} in regola`,
    "velox-share-off": t`${100 - share} spenti`,

    "velox-where-label": t`Autovelox spenti in ${top.name}`,
    "velox-where-value": w.whole(top.off),

    "velox-cost-value": t`Da ${w.whole(lowest.minimum)} a ${w.whole(highest.minimum)}\u00a0€`,
    "velox-cost-mid": w.whole(limit / 2),
    "velox-cost-high": w.euros(limit),
    ...Object.fromEntries(
      bands.flatMap((band, index) => [
        [`velox-band-${String(index + 1)}-name`, bandName(t, band)],
        [`velox-band-${String(index + 1)}-value`, w.euros(band.minimum)],
        [`velox-band-${String(index + 1)}-range`, t`da ${w.whole(band.minimum)} a ${w.whole(band.maximum)}\u00a0€`]
      ])
    ),
    "velox-cost-discount": t`Chi paga entro cinque giorni ha il 30% di sconto: ${w.cents(lowest.minimum * 0.7)} invece di ${w.euros(lowest.minimum)}, un calcolo del portale.`,

    "velox-fines-label": t`Multe per velocità nel ${last.year}, da autovelox e pattuglie`,
    "velox-fines-value": t`${w.millions(finesOf(last))}\u00a0milioni`,
    "velox-fines-local": t`Nel ${last.year} ${Math.round((last.localPolice / finesOf(last)) * 100)} multe su 100 le hanno fatte le polizie locali dei capoluoghi.`
  };
}

function bandLimit({ bands }: SpeedCamerasSnapshot): number {
  return roundedLimit(bands.map(band => band.minimum));
}

export function speedCamerasWidths(data: SpeedCamerasSnapshot): Readonly<Record<string, string>> {
  const limit = bandLimit(data);
  return {
    ...must(unitRowWidths("velox-share", approvedShare(data)), "i quadratini"),
    ...Object.fromEntries(
      data.bands.map((band, index) => [`velox-band-${String(index + 1)}`, must(scaleBarWidth(band.minimum, limit), "una barra dentro la sua scala")])
    )
  };
}

// I disegni e le tabelle che hanno una riga per territorio o una colonna per anno.
export function speedCamerasBlocks(locale: string, { regions, yearly }: SpeedCamerasSnapshot): Readonly<Record<"spenti" | "multe" | "multe-tabella", string>> {
  const whole = numberFormat(locale, { maximumFractionDigits: 0, useGrouping: "always" });
  const millions = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const bars = must(rankBars(regions.map(region => region.off)), "le barre dei territori");
  const highest = Math.max(...yearly.map(finesOf));
  const lowest = Math.min(...yearly.map(finesOf));
  return {
    spenti: regions
      .map(
        ({ name, off }, index) =>
          `<li class="${rankBarClass(off, index === 0)}"><span class="rank-bar-name">${escapeHtml(name)}</span><span class="rank-bar-track" aria-hidden="true"><span style="width:0%"></span><span class="rank-bar-fill" style="width:${String(bars.rows[index]?.width ?? 0)}%"></span></span><span class="rank-bar-value">${whole.format(off)}</span></li>`
      )
      .join(""),
    multe: columnChart(
      yearly.map((row, index) => {
        const value = finesOf(row);
        const last = index === yearly.length - 1;
        const named = last || index === 0 || value === highest || value === lowest;
        return { tick: String(row.year), columns: [{ value, tone: last ? "answer" : "rest", figure: named ? millions.format(value / 1_000_000) : "" }] };
      })
    ),
    "multe-tabella": yearly
      .map(
        row =>
          `<tr><th scope="row">${String(row.year)}</th>${[row.localPolice, row.roadPolice + row.carabinieri, finesOf(row)].map(value => `<td>${whole.format(value)}</td>`).join("")}</tr>`
      )
      .join("")
  };
}

export function speedCamerasHead(t: Translate, locale: string, data: SpeedCamerasSnapshot): SearchHead {
  const w = words(t, locale);
  return {
    // Chi cerca scrive «autovelox omologati»: la parola della ricerca viene prima.
    title: t`Autovelox omologati: ${w.whole(data.census.approved)} in regola, ${w.whole(data.census.off)} spenti`,
    description: lead(t, locale, data)
  };
}
