// Quello che deborda dentro la pagina, come funzioni pure: overflowPx di verifica-visiva.ts misura
// solo il documento, ma una tabella in un riquadro che scorre (.…-table-scroll) può essere più larga
// del telefono senza che niente lo dica, e un'etichetta può essere tagliata a metà parola. Il browser
// misura (scripts/verifica-visiva.ts), qui si decide; i test stanno in test/overflow-checks.test.ts.

// Un elemento con overflow-x auto o scroll dentro <main>.
export interface ScrollSample {
  readonly label: string;
  readonly scrollWidth: number;
  readonly clientWidth: number;
  // Un segnale visibile che il contenuto continua: un'ombra o una sfumatura sul bordo
  // (::before/::after con uno sfondo, mask-image), o una parola o una freccia accanto («scorri», →).
  readonly hasHint: boolean;
}

// Un elemento con testo che taglia quello che non ci sta (overflow hidden o clip, o text-overflow).
export interface ClipSample {
  readonly label: string;
  readonly text: string;
  readonly scrollWidth: number;
  readonly clientWidth: number;
}

export interface OverflowFinding {
  readonly label: string;
  readonly problem: string;
}

export function scrollFindings(samples: readonly ScrollSample[]): OverflowFinding[] {
  return samples
    .filter(sample => sample.scrollWidth > sample.clientWidth + 1 && !sample.hasHint)
    .map(sample => ({
      label: sample.label,
      problem: `scorre di lato di ${Math.round(sample.scrollWidth - sample.clientWidth)} px dentro il suo riquadro, senza un segnale che lo dica`
    }));
}

export function clippedLabels(samples: readonly ClipSample[]): OverflowFinding[] {
  return samples
    .filter(sample => sample.scrollWidth > sample.clientWidth + 1)
    .map(sample => ({
      label: sample.label,
      problem: `«${sample.text}» è tagliato: ${Math.round(sample.scrollWidth)} px in ${Math.round(sample.clientWidth)}`
    }));
}
