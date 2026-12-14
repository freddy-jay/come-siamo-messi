// La nozione di "quota" condivisa da tutte le pagine: su quale totale si calcola
// (SHARE_BASES), quando una quota non ha senso (i saldi, che cambiano segno) e come si
// legge l'interruttore euro/quota di una scheda. Lo stato vero e proprio non vive più
// qui: sta in AppContext (src/site/context.ts) e arriva come primo parametro.

import type { AppContext } from "../context.ts";
import type { UnitKey, UnitMode } from "../types.ts";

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

// Quale modo ha scelto una scheda. Il valore di partenza è "absolute": finché nessuno
// tocca l'interruttore, il registro non ha una voce per quella scheda.
export function unitMode(ctx: AppContext, key: UnitKey): UnitMode {
  return ctx.units.modes.get(key) === "share" ? "share" : "absolute";
}
