// La nozione di "quota" condivisa da tutte le pagine: su quale totale si calcola
// (SHARE_BASES), quando una quota non ha senso (i saldi, che cambiano segno) e come si
// legge l'interruttore euro/quota di una scheda. Lo stato vero e proprio non vive più
// qui: sta in AppContext (src/site/context.ts) e arriva come primo parametro.

import type { AppContext } from "../context.ts";
import type { AccountMeasure, UnitKey, UnitMode } from "../types.ts";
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
