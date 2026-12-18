// La regola A5 di reviewing-design vale anche sulla home. L'h1 apre la pagina e nelle pagine
// di dati la fonte segue il primo grafico. Il browser misura (scripts/misura-pagina.ts),
// qui si decide. I test stanno in test/opener-checks.test.ts.

export interface HeadingSample {
  readonly h1: string | null;
  readonly h1Visible: boolean;
  readonly h1First: boolean;
}

export interface SourceSample {
  readonly text: string;
  readonly visible: boolean;
  readonly inFirstDisclosure: boolean;
  readonly fontSizePx: number;
  readonly fontWeight: number;
  readonly textTransform: string;
}

export interface OpenerVerdict {
  readonly ok: boolean;
  readonly text: string;
}

export function h1Verdict(sample: HeadingSample): OpenerVerdict {
  if (sample.h1 === null) return { ok: false, text: "nessun h1" };
  if (!sample.h1Visible) return { ok: false, text: "c'è ma non si vede" };
  if (!sample.h1First) return { ok: false, text: "visibile ma preceduto da un altro elemento" };
  return { ok: true, text: "visibile, primo elemento dell'apertura" };
}

export function sourceVerdict(sample: SourceSample | null, isDataPage: boolean): OpenerVerdict {
  if (!isDataPage) return { ok: true, text: "non richiesta su questa pagina" };
  if (sample === null || sample.text.trim() === "") return { ok: false, text: "assente" };
  const problems: string[] = [];
  if (!sample.visible) problems.push("nascosta");
  if (!sample.inFirstDisclosure) problems.push("fuori posto, va nel riepilogo dei dettagli del primo grafico");
  if (sample.textTransform !== "none" || sample.text === sample.text.toUpperCase()) problems.push("maiuscole forzate");
  if (sample.fontSizePx !== 14 || sample.fontWeight !== 400) problems.push(`testo ${sample.fontSizePx} px ${sample.fontWeight} invece di 14 px 400`);
  return { ok: problems.length === 0, text: problems.length === 0 ? `${sample.text} (14 px 400)` : problems.join(" e ") };
}
