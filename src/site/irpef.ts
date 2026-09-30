// Gli scaglioni dell'IRPEF usati dal portale, scritti una volta sola: li leggono la ricevuta
// di /le-mie-tasse e l'esempio del vocabolario. È una foglia senza DOM, così vocabolario.ts
// resta importabile dai test in Node.
//
// Sono gli scaglioni in vigore dal 2026 (legge di bilancio 2026, legge n. 199/2025, che ha
// portato la seconda aliquota dal 35 al 33%), come li pubblica l'Agenzia delle Entrate nella
// scheda "Aliquote e calcolo dell'Irpef". La stima che ne esce è quella lorda: niente
// detrazioni, addizionali, bonus, né il meccanismo che sopra i 200.000 € di reddito toglie il
// beneficio del 33%. Chi la mostra lo deve dire accanto al numero.

export const IRPEF_BRACKETS_SINCE = 2026;

export const IRPEF_BRACKETS = [
  { upTo: 28_000, rate: 0.23 },
  { upTo: 50_000, rate: 0.33 },
  { upTo: Infinity, rate: 0.43 }
] as const;

// La parte di reddito che cade in uno scaglione e l'imposta su quella parte. to è null per
// l'ultimo scaglione, che non ha un tetto.
export interface IrpefSlice {
  readonly from: number;
  readonly to: number | null;
  readonly rate: number;
  readonly taxable: number;
  readonly tax: number;
}

// Il reddito diviso fra gli scaglioni: ogni aliquota si applica solo alla sua fetta.
export function irpefSlices(income: number): readonly IrpefSlice[] {
  let previousCap = 0;
  return IRPEF_BRACKETS.map(bracket => {
    const from = previousCap;
    const taxable = Math.max(0, Math.min(income, bracket.upTo) - from);
    previousCap = bracket.upTo;
    return { from, to: Number.isFinite(bracket.upTo) ? bracket.upTo : null, rate: bracket.rate, taxable, tax: taxable * bracket.rate };
  });
}

// L'IRPEF lorda stimata a scaglioni: la somma delle imposte delle fette.
export function estimateIrpef(income: number): number {
  return irpefSlices(Math.max(0, income)).reduce((sum, slice) => sum + slice.tax, 0);
}
