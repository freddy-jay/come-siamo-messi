// Cento persone divise in gruppi, come figure che si contano (.crowd-groups in public/styles.css): ogni
// gruppo ha la sua riga di testo, cifra e parole, e sotto tante figure quante sono le sue persone su 100,
// arrotondate all'unità, PEOPLE_PER_ROW per riga. Lo usano /redditi (le cinque fasce di reddito
// dichiarato) e /lavoro (chi lavora, chi cerca lavoro, chi no), al posto del riquadro a fasce: nelle
// letture alla cieca del 14 dicembre 2026 è la forma letta al primo colpo da più lettori su /redditi.
// Le figure sono un motivo che si ripete: un pezzo alto quante sono le righe piene, e un pezzo largo
// quante sono le figure dell'ultima riga. Foglia senza DOM.

export const PEOPLE_PER_ROW = 20;

export interface PeopleShape {
  // Le figure del gruppo: le persone su 100, arrotondate all'unità.
  readonly count: number;
  readonly fullRows: number;
  readonly rest: number;
}

// null sotto zero o oltre 100: il disegno non taglia e non inventa.
export function peopleShape(perHundred: number): PeopleShape | null {
  const count = Math.round(perHundred);
  if (!(count >= 0) || count > 100) return null;
  return { count, fullRows: Math.floor(count / PEOPLE_PER_ROW), rest: count % PEOPLE_PER_ROW };
}

// L'altezza delle righe piene, per data-lead-height: tante righe quante dice la forma, alte quanto
// decide il foglio di stile (--person-row).
export function fullRowsHeight(shape: PeopleShape): string {
  return `calc(${String(shape.fullRows)} * var(--person-row))`;
}

// La larghezza dell'ultima riga, per data-lead-width: una figura è larga un ventesimo della riga.
export function restWidth(shape: PeopleShape): string {
  return `${String((shape.rest * 100) / PEOPLE_PER_ROW)}%`;
}
