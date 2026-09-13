import type { ComeVaSnapshot, DebtSnapshot, WealthSnapshot } from "../types.ts";
import type { CourseCopy, CourseId, LearningSource, LearningUnit } from "./types.ts";
import { difference, latestRow, learningNumber, qualityNote } from "./model.ts";
import { must, PortalError } from "../errors.ts";

export interface WealthGroup {
  readonly id: "top" | "middle" | "bottom";
  readonly label: string;
  readonly population: number;
  readonly share: number | null;
  readonly answer: string;
}
export interface WealthHeadline {
  readonly period: string;
  readonly groups: readonly WealthGroup[];
  readonly source: LearningSource;
}
export interface HomeLine {
  readonly label: string;
  readonly values: readonly (number | null)[];
}
export type HomeChart =
  | { readonly kind: "bars"; readonly rows: readonly { readonly label: string; readonly value: number | null }[]; readonly maximum: number }
  | { readonly kind: "lines"; readonly periods: readonly string[]; readonly series: readonly HomeLine[] };
export interface HomeStory {
  readonly id: CourseId;
  readonly step: string;
  readonly category: string;
  readonly question: string;
  readonly value: number | null;
  readonly unit: LearningUnit;
  readonly answer: string;
  readonly period: string;
  readonly chart: HomeChart;
  readonly chartLabel: string;
  readonly note: string;
  readonly source: LearningSource;
}

/** Headlines use the snapshot observation, never the clock or an editorial numeric constant. */
export function createWealthHeadline(data: WealthSnapshot, copy: CourseCopy): WealthHeadline {
  const { t } = copy;
  const latest = latestRow(data.series);
  const quarter = latest.quarter === null ? undefined : ["I", "II", "III", "IV"][latest.quarter - 1];
  return {
    period: quarter ? t`${quarter} trimestre ${latest.year}` : t`Anno ${latest.year}, trimestre non pubblicato`,
    groups: [
      {
        id: "top",
        label: t`10% più ricco`,
        population: 10,
        share: latest.top10Share,
        answer: t`del patrimonio netto è nelle mani del 10% più ricco delle famiglie.`
      },
      {
        id: "middle",
        label: t`40% centrale`,
        population: 40,
        share: difference(difference(100, latest.top10Share), latest.bottom50Share),
        answer: t`del patrimonio netto appartiene al 40% delle famiglie al centro della distribuzione.`
      },
      {
        id: "bottom",
        label: t`50% meno ricco`,
        population: 50,
        share: latest.bottom50Share,
        answer: t`del patrimonio netto appartiene alla metà meno ricca delle famiglie.`
      }
    ],
    source: {
      label: "Banca d’Italia · DWA",
      url: data.source.url,
      snapshot: "/data/wealth.json",
      retrievedAt: data.source.retrievedAt,
      note: t`Patrimonio netto: beni meno debiti. Statistiche sperimentali. La quota del gruppo centrale è calcolata dal portale per differenza.`
    }
  };
}

export function createDebtStory(data: DebtSnapshot, copy: CourseCopy): HomeStory {
  const { t } = copy;
  const row = latestRow(data.stock);
  const dataset = must(
    data.source.datasets.find(item => item.id === "stockEuro"),
    "home debt source"
  );
  return {
    id: "debito-pubblico",
    step: "pil",
    category: t`Il debito`,
    question: t`Quanto debito è troppo?`,
    value: row.euro / 1e9,
    unit: "billion",
    answer: t`di debito pubblico: il ${learningNumber(row.gdpShare, "percent", copy)} del PIL.`,
    period: String(row.year),
    chart: {
      kind: "bars",
      rows: [
        { label: t`Debito`, value: row.gdpShare },
        { label: t`Un anno di PIL`, value: 100 }
      ],
      maximum: Math.ceil(Math.max(100, row.gdpShare) / 20) * 20
    },
    chartLabel: t`Debito e PIL a confronto · % del PIL`,
    note:
      t`Il debito è accumulato nel tempo; il PIL misura un anno di produzione. Non è una somma da pagare a testa.` +
      " " +
      qualityNote(Object.values(row.flags ?? {}), copy),
    source: {
      label: "Eurostat · gov_10dd_edpt1",
      url: dataset.apiUrl,
      snapshot: "/data/debt.json",
      retrievedAt: data.source.retrievedAt,
      note: t`Amministrazioni pubbliche. Euro nominali.`
    }
  };
}

function indicatorSource(data: ComeVaSnapshot, id: string): LearningSource {
  const dataset = must(
    data.source.datasets.find(item => item.id === id),
    "home indicator source"
  );
  return { label: "Eurostat · " + dataset.code, url: dataset.apiUrl, snapshot: "/data/come-va.json", retrievedAt: data.source.retrievedAt, note: "" };
}

function commonIndex(periods: readonly string[], series: Readonly<Record<string, readonly (number | null)[]>>, geos: readonly string[]): number {
  const index = periods.reduce((latest, _, position) => (geos.every(geo => series[geo]?.[position] != null) ? position : latest), -1);
  if (index < 0) throw new PortalError("No common period for the home comparison");
  return index;
}

export function createGrowthStory(data: ComeVaSnapshot, copy: CourseCopy): HomeStory {
  const { t } = copy;
  const { gdp } = data;
  const end = commonIndex(gdp.quarters, gdp.series, ["IT", "EU27_2020"]);
  const indices = gdp.quarters.map((_, index) => index).filter(index => index <= end && must(gdp.quarters[index], "GDP quarter") >= "2015-Q1");
  return {
    id: "crescita",
    step: "confronto",
    category: t`La crescita`,
    question: t`L’Italia tiene il passo?`,
    value: difference(gdp.series["IT"]?.[end] ?? null, 100),
    unit: "percent",
    answer: t`la variazione del PIL reale rispetto alla media del 2015. E l’Europa?`,
    period: must(gdp.quarters[end], "GDP period"),
    chart: {
      kind: "lines",
      periods: indices.map(index => must(gdp.quarters[index], "GDP period")),
      series: [
        { label: t`Italia`, values: indices.map(index => gdp.series["IT"]?.[index] ?? null) },
        { label: t`UE (27 paesi)`, values: indices.map(index => gdp.series["EU27_2020"]?.[index] ?? null) }
      ]
    },
    chartLabel: t`PIL reale · media 2015 = 100`,
    note: t`Effetto dei prezzi rimosso; serie corrette per stagionalità e calendario. Variazione calcolata dal portale rispetto alla media 2015. Ultimo trimestre comune a Italia e UE.`,
    source: indicatorSource(data, "gdp")
  };
}

export function createTaxesStory(data: ComeVaSnapshot, copy: CourseCopy): HomeStory {
  const { t } = copy;
  const geos = ["IT", "EU27_2020", "FR", "DE", "ES"] as const;
  const { taxes } = data;
  const end = commonIndex(taxes.years, taxes.series, geos);
  const countries = new Intl.DisplayNames(copy.locale, { type: "region" });
  const rows = geos.map(geo => ({ label: geo === "EU27_2020" ? t`UE (27 paesi)` : (countries.of(geo) ?? geo), value: taxes.series[geo]?.[end] ?? null }));
  return {
    id: "pressione-fiscale",
    step: "paesi",
    category: t`Le tasse`,
    question: t`Paghiamo davvero più degli altri?`,
    value: taxes.series["IT"]?.[end] ?? null,
    unit: "percent",
    answer: t`del PIL italiano in imposte e contributi. Guarda dove siamo nel confronto.`,
    period: must(taxes.years[end], "tax period"),
    chart: { kind: "bars", rows, maximum: Math.ceil(Math.max(0, ...rows.map(row => row.value ?? 0)) / 10) * 10 || 10 },
    chartLabel: t`Pressione fiscale · % del PIL`,
    note: t`Ultimo anno disponibile per tutti i paesi mostrati. È un rapporto con il PIL, non la percentuale trattenuta dal tuo stipendio.`,
    source: indicatorSource(data, "taxes")
  };
}

/** A common SVG coordinate system; nulls start a new segment instead of joining a gap. */
export function lineGeometry(series: readonly HomeLine[]): {
  readonly minimum: number;
  readonly maximum: number;
  readonly paths: readonly string[];
  readonly referenceY: number;
} {
  const values = series.flatMap(line => line.values.filter((value): value is number => value !== null && Number.isFinite(value)));
  const minimum = Math.floor(Math.min(100, ...values) / 10) * 10;
  const maximum = Math.max(minimum + 10, Math.ceil(Math.max(100, ...values) / 10) * 10);
  const y = (value: number): number => 14 + ((maximum - value) / (maximum - minimum)) * 144;
  return {
    minimum,
    maximum,
    referenceY: y(100),
    paths: series.map(line => {
      let drawing = false;
      return line.values
        .map((value, index) => {
          if (value === null || !Number.isFinite(value)) {
            drawing = false;
            return "";
          }
          const command = drawing ? "L" : "M";
          drawing = true;
          return `${command}${40 + (index / Math.max(1, line.values.length - 1)) * 266},${y(value)}`;
        })
        .join(" ");
    })
  };
}
