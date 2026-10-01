// La regola E17 di reviewing-design, come funzioni pure: sotto i 768 px ogni comando si tocca con
// un dito (almeno 44×44 px) e ogni campo scrive almeno a 16 px, sennò Safari su iPhone ingrandisce
// la pagina al primo tocco. Il browser misura (scripts/verifica-visiva.ts), qui si decide; i test
// stanno in test/control-checks.test.ts.

export const TAP_TARGET_MIN_PX = 44;
export const FIELD_FONT_MIN_PX = 16;
export const PHONE_MAX_WIDTH = 767;

// Un comando visibile dentro <main>: a, button, select, input, textarea, summary, o un ruolo button,
// tab, switch, slider. Un link dentro una frase (inline in p, li, dd, td, figcaption) è esente:
// WCAG 2.5.8 lo esclude, e allargarlo romperebbe la riga.
export interface ControlSample {
  readonly label: string;
  readonly width: number;
  readonly height: number;
  readonly inlineLink: boolean;
  // La dimensione del carattere in px, solo per select, input e textarea; null per gli altri.
  readonly fieldFontPx: number | null;
}

export interface ControlFinding {
  readonly label: string;
  readonly problem: string;
}

export function controlFindings(controls: readonly ControlSample[]): ControlFinding[] {
  const findings: ControlFinding[] = [];
  for (const control of controls) {
    if (!control.inlineLink && (control.width < TAP_TARGET_MIN_PX || control.height < TAP_TARGET_MIN_PX)) {
      findings.push({ label: control.label, problem: `si tocca su ${Math.round(control.width)}×${Math.round(control.height)} px, meno di 44×44` });
    }
    if (control.fieldFontPx !== null && control.fieldFontPx < FIELD_FONT_MIN_PX) {
      findings.push({ label: control.label, problem: `scrive a ${control.fieldFontPx} px, meno di 16: il telefono ingrandisce la pagina` });
    }
  }
  return findings;
}
