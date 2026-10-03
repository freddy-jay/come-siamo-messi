// La regola A5 di reviewing-design sull'occhiello, come funzione pura: il PageOpener del design
// system apre ogni pagina con l'occhiello (il trattino di 22×2 px in primary, poi «fonte · ambito»
// in eyebrow-text, 14 px, 700, muted), poi l'h1 che fa la domanda, poi la frase con il numero vero.
// La home fa eccezione dichiarata (la apre il carosello), ma il suo h1 deve vedersi. Il browser
// misura (scripts/misura-pagina.ts), qui si decide; i test stanno in test/opener-checks.test.ts.

export interface EyebrowSample {
  // Un .eyebrow visibile fino a 200 px sopra l'h1.
  readonly present: boolean;
  // Il primo figlio dell'occhiello è un trattino di 22×2 px (±1) colorato.
  readonly dash: boolean;
  readonly fontSizePx: number | null;
  readonly fontWeight: number | null;
  // Nessun occhiello sopra l'h1, ma uno dentro una scheda.
  readonly onlyInsideCard: boolean;
}

export interface OpenerVerdict {
  readonly ok: boolean;
  readonly text: string;
}

export function eyebrowVerdict(sample: EyebrowSample, isHome: boolean): OpenerVerdict {
  if (isHome) return { ok: true, text: "eccezione dichiarata: la home la apre il carosello" };
  if (!sample.present) {
    return { ok: false, text: sample.onlyInsideCard ? "assente sopra l'h1, c'è solo dentro una scheda" : "assente" };
  }
  const problems: string[] = [];
  if (!sample.dash) problems.push("senza il trattino di 22×2 px");
  if (sample.fontSizePx !== 14 || sample.fontWeight !== 700)
    problems.push(`testo ${sample.fontSizePx ?? "?"} px ${sample.fontWeight ?? "?"} invece di 14 px 700`);
  return problems.length === 0 ? { ok: true, text: "presente, con il trattino, 14 px 700" } : { ok: false, text: `presente ma ${problems.join(" e ")}` };
}

// La home fa eccezione per l'occhiello, non per l'h1: deve esserci e vedersi.
export function h1Verdict(h1Present: boolean, h1Visible: boolean): OpenerVerdict {
  if (!h1Present) return { ok: false, text: "nessun h1" };
  return h1Visible ? { ok: true, text: "visibile" } : { ok: false, text: "c'è ma non si vede (nascosto per gli schermi)" };
}
