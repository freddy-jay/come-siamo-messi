// La nozione di "quota" condivisa da tutte le pagine: su quale totale si calcola
// (SHARE_BASES), quando una quota non ha senso (i saldi, che cambiano segno) e come si
// legge l'interruttore euro/quota di una scheda. Lo stato vero e proprio non vive più
// qui: sta in AppContext (src/site/context.ts) e arriva come primo parametro.

import type { AppContext } from "../context.ts";
import type { AccountMeasure, ShareBaseId, StateAccountRow, UnitKey, UnitMode } from "../types.ts";
import { billionsAxisLabel, decimalFormatter, formatBillions } from "./format.ts";
import { t } from "./i18n.ts";

const PAGE_SIZE = 12;

// Quante schede alla volta nel catalogo. Sul telefono la griglia è a una colonna e dodici
// schede sono già quattro schermate; su desktop sono tre colonne, quindi dodici riempiono
// quattro righe e il pulsante "Mostra altre" arriva subito. Il valore di partenza di
// state.visible è PAGE_SIZE: la finestra si misura solo quando la pagina è già aperta.
export function pageSize(): number {
  return window.innerWidth >= 1050 ? PAGE_SIZE * 2 : PAGE_SIZE;
}

// Su un saldo (entrate meno spese) la percentuale non significa niente: la base cambia
// segno da un anno all'altro e un disavanzo che raddoppia non è "+100%". Sono le tre
// misure del menu "Scegli il dato" che possono attraversare lo zero.
export const BALANCE_MEASURES = ["netBalance", "primaryBalance", "publicSaving"] as const;

export type BalanceMeasure = (typeof BALANCE_MEASURES)[number];

export function isBalanceMeasure(measure: AccountMeasure): measure is BalanceMeasure {
  return BALANCE_MEASURES.some(item => item === measure);
}

// La variazione di un saldo si scrive in euro e a parole, mai in percentuale.
export function balanceChangeNote(current: number, previous: number, previousYear: number): string {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return t`nessun confronto`;
  const currentGap = current < 0;
  const previousGap = previous < 0;
  if (currentGap !== previousGap) {
    return previousGap
      ? t`nel ${previousYear} c’erano ${formatBillions(-previous)} da finanziare`
      : t`nel ${previousYear} c’era un avanzo di ${formatBillions(previous)}`;
  }
  const difference = Math.abs(current) - Math.abs(previous);
  const amount = formatBillions(Math.abs(difference));
  if (currentGap) {
    return difference < 0 ? t`${amount} in meno da finanziare rispetto al ${previousYear}` : t`${amount} in più da finanziare rispetto al ${previousYear}`;
  }
  return difference < 0 ? t`${amount} di avanzo in meno rispetto al ${previousYear}` : t`${amount} di avanzo in più rispetto al ${previousYear}`;
}

// Solo la direzione, senza ripetere la cifra già stampata in grande accanto.
export function balanceDirectionNote(current: number, previous: number): string {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return t`nessun confronto`;
  const currentBelow = current < 0;
  const previousBelow = previous < 0;
  if (currentBelow !== previousBelow) {
    return currentBelow ? t`passa da sopra zero a sotto zero` : t`passa da sotto zero a sopra zero`;
  }
  const difference = Math.abs(current) - Math.abs(previous);
  if (currentBelow) {
    return difference < 0
      ? t`resta sotto zero, ma più vicino al pareggio`
      : difference > 0
        ? t`resta sotto zero, e più lontano dal pareggio`
        : t`resta sotto zero, allo stesso livello`;
  }
  return difference < 0 ? t`resta sopra zero, ma è calato` : difference > 0 ? t`resta sopra zero, ed è cresciuto` : t`resta sopra zero, allo stesso livello`;
}

// Il denominatore di una quota: il testo del pulsante, la riga da cui si prende il totale
// e le due frasi che spiegano che cosa si sta guardando.
export interface ShareBase {
  readonly button: string;
  readonly of: (row: StateAccountRow) => number;
  readonly long: string;
  readonly note: string;
}

// "In quota" significa una cosa sola in tutto il sito: quanto pesa una voce sul totale
// del suo stesso conto, nello stesso anno e nella stessa riga di dati. Il denominatore
// non si deduce, sta scritto qui ed è nominato sul pulsante: due schede o usano la stessa
// base o la dichiarano da sole, e nessuno somma quote costruite su basi diverse.
export const SHARE_BASES = {
  finalSpending: {
    button: t`In % delle spese finali`,
    of: (row: StateAccountRow): number => row.actual.finalSpending,
    long: t`delle spese finali dello Stato`,
    // Numeratore e denominatore escono dalla stessa riga, che scaleAccountRow scala con
    // lo stesso fattore: in quota "Come pubblicato" e "Rivalutato a oggi" danno la stessa
    // curva. Se non lo diciamo, il lettore prova l'altro interruttore e lo crede rotto.
    note: t`La quota mette a rapporto due importi dello stesso anno: non cambia se scegli “Rivalutato a oggi”. E può scendere anche quando la spesa in euro sale, se il resto del bilancio cresce di più: è successo nel 2020.`
  }
} as const satisfies Readonly<Record<ShareBaseId, ShareBase>>;

// Quale modo ha scelto una scheda. Il valore di partenza è "absolute": finché nessuno
// tocca l'interruttore, il registro non ha una voce per quella scheda.
export function unitMode(ctx: AppContext, key: UnitKey): UnitMode {
  return ctx.units.modes.get(key) === "share" ? "share" : "absolute";
}

// Quota in punti percentuali, oppure null quando il totale manca o non è positivo: su un
// saldo (netBalance, saldo primario, "da finanziare") una quota non significa niente, e
// la guardia sta qui una volta sola invece che in ogni scheda.
export function shareOf(amount: number, total: number): number | null {
  if (!Number.isFinite(amount) || !Number.isFinite(total) || total <= 0) return null;
  return (amount / total) * 100;
}

// Tutto quello che cambia fra i due modi in un oggetto solo, così una scheda non tiene
// due rami di opzioni copiati che col tempo divergono. isShare è il discriminante: chi
// legge view.isShare sa già se base c'è o è null, senza doverlo controllare a parte.
interface UnitViewShared {
  readonly value: (amount: number, row: StateAccountRow) => number | null;
  readonly formatValue: (value: number) => string;
  readonly shortFormat: (value: number) => string;
  readonly share: boolean;
  readonly money: boolean;
  readonly zeroBased: boolean;
}

export interface ShareUnitView extends UnitViewShared {
  readonly isShare: true;
  readonly base: ShareBase;
}

export interface EuroUnitView extends UnitViewShared {
  readonly isShare: false;
  readonly base: null;
}

export type UnitView = ShareUnitView | EuroUnitView;

// zeroBased anche in quota è una scelta di merito, non estetica: con l'asse adattivo la
// quota delle pensioni (12,3–17,0%) diventa una montagna russa, mentre la storia vera è
// che è quasi ferma. Qui l'asse deciderebbe la conclusione di chi legge.
function shareView(base: ShareBase): ShareUnitView {
  return {
    isShare: true,
    base,
    share: true,
    money: false,
    zeroBased: true,
    value: (amount, row) => shareOf(amount, base.of(row)),
    formatValue: value => `${decimalFormatter.format(value)}%`,
    shortFormat: value => `${Number.isInteger(value) ? value : decimalFormatter.format(value)}%`
  };
}

function euroView(): EuroUnitView {
  return {
    isShare: false,
    base: null,
    share: false,
    money: true,
    zeroBased: true,
    value: amount => amount,
    formatValue: formatBillions,
    // Stessa regola già usata da shareView: niente decimale sui valori interi. "150,0 mld"
    // ripete su ogni tacca un decimale sempre a zero, cioè precisione che non c'è.
    shortFormat: billionsAxisLabel
  };
}

export function unitView(ctx: AppContext, key: UnitKey, baseId: ShareBaseId): UnitView {
  return unitViewFor(unitMode(ctx, key), baseId);
}

// La stessa vista per una scheda che tiene la misura nella sua scelta (e quindi nell'URL), come
// gli interessi su /debito-pubblico, invece che nel registro delle unità.
export function unitViewFor(mode: UnitMode, baseId: ShareBaseId): UnitView {
  return mode === "share" ? shareView(SHARE_BASES[baseId]) : euroView();
}
