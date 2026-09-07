// Lo stato condiviso da tutte le pagine: che cosa e' stato caricato, quale anno e quale
// scena sta guardando chi legge. Qui vive anche la nozione di "quota": su quale totale si
// calcola (SHARE_BASES) e quando una quota non ha senso (i saldi, che cambiano segno).
import { billionsAxisLabel, decimalFormatter, formatBillions } from "./format.js";
import { t } from "./i18n.js";
const PAGE_SIZE = 12;
// Quante schede alla volta nel catalogo. Sul telefono la griglia è a una colonna e dodici
// schede sono già quattro schermate; su desktop sono tre colonne, quindi dodici riempiono
// quattro righe e il pulsante "Mostra altre" arriva subito. La funzione è dichiarata (non
// una const) perché lo stato iniziale si costruisce prima che questa riga venga eseguita.
export function pageSize() {
    return window.innerWidth >= 1050 ? PAGE_SIZE * 2 : PAGE_SIZE;
}
export const state = {
    catalog: null,
    atlas: null,
    accounts: null,
    analyses: null,
    households: null,
    pensions: null,
    debt: null,
    inflation: null,
    inflationIndex: null,
    inflationBaseYear: null,
    displaySeries: [],
    valueMode: "nominal",
    accountYear: null,
    accountFlowOpen: false,
    analysisYear: null,
    driverCompareYear: null,
    inflationPanelDismissed: true,
    driverMeasure: "finalSpending",
    explorerId: "budget",
    explorerSelections: {},
    pensionSceneId: "spend",
    pensionSelections: {},
    pensionCardYear: null,
    interestCardYear: null,
    taxFocus: null,
    debtSceneId: "stock",
    debtSelections: {},
    wealth: null,
    wealthSceneId: "quanto",
    wealthSelections: {},
    wealthAmountTouched: false,
    // La scheda "Un dato, tanti anni" apre sulle spese finali: e' la grandezza di cui parla
    // il resto della home, si legge senza sapere che cos'e' un saldo e non cambia segno, quindi
    // la variazione in percentuale sotto al grafico ha una base sempre valida. Il saldo netto
    // resta la seconda voce del menu.
    historyMeasure: "finalSpending",
    accountDetail: null,
    accountChild: null,
    accountLeaf: null,
    mode: "families",
    visible: PAGE_SIZE,
    filters: { search: "", content: "", theme: "", cadence: "" }
};
// Su un saldo (entrate meno spese) la percentuale non significa niente: la base cambia
// segno da un anno all'altro e un disavanzo che raddoppia non è "+100%". Sono le tre
// misure del menu "Scegli il dato" che possono attraversare lo zero.
export const BALANCE_MEASURES = new Set(["netBalance", "primaryBalance", "publicSaving"]);
// La variazione di un saldo si scrive in euro e a parole, mai in percentuale.
export function balanceChangeNote(current, previous, previousYear) {
    if (!Number.isFinite(current) || !Number.isFinite(previous))
        return t `nessun confronto`;
    const currentGap = current < 0;
    const previousGap = previous < 0;
    if (currentGap !== previousGap) {
        return previousGap
            ? t `nel ${previousYear} c’erano ${formatBillions(-previous)} da finanziare`
            : t `nel ${previousYear} c’era un avanzo di ${formatBillions(previous)}`;
    }
    const difference = Math.abs(current) - Math.abs(previous);
    const amount = formatBillions(Math.abs(difference));
    if (currentGap) {
        return difference < 0
            ? t `${amount} in meno da finanziare rispetto al ${previousYear}`
            : t `${amount} in più da finanziare rispetto al ${previousYear}`;
    }
    return difference < 0
        ? t `${amount} di avanzo in meno rispetto al ${previousYear}`
        : t `${amount} di avanzo in più rispetto al ${previousYear}`;
}
// Solo la direzione, senza ripetere la cifra già stampata in grande accanto.
export function balanceDirectionNote(current, previous) {
    if (!Number.isFinite(current) || !Number.isFinite(previous))
        return t `nessun confronto`;
    const currentBelow = current < 0;
    const previousBelow = previous < 0;
    if (currentBelow !== previousBelow) {
        return currentBelow ? t `passa da sopra zero a sotto zero` : t `passa da sotto zero a sopra zero`;
    }
    const difference = Math.abs(current) - Math.abs(previous);
    if (currentBelow) {
        return difference < 0 ? t `resta sotto zero, ma più vicino al pareggio` : difference > 0 ? t `resta sotto zero, e più lontano dal pareggio` : t `resta sotto zero, allo stesso livello`;
    }
    return difference < 0 ? t `resta sopra zero, ma è calato` : difference > 0 ? t `resta sopra zero, ed è cresciuto` : t `resta sopra zero, allo stesso livello`;
}
// "In quota" significa una cosa sola in tutto il sito: quanto pesa una voce sul totale
// del suo stesso conto, nello stesso anno e nella stessa riga di dati. Il denominatore
// non si deduce, sta scritto qui ed è nominato sul pulsante: due schede o usano la stessa
// base o la dichiarano da sole, e nessuno somma quote costruite su basi diverse.
export const SHARE_BASES = {
    finalSpending: {
        button: t `In % delle spese finali`,
        of: row => row.actual.finalSpending,
        long: t `delle spese finali dello Stato`,
        // Numeratore e denominatore escono dalla stessa riga, che scaleAccountRow scala con
        // lo stesso fattore: in quota "Come pubblicato" e "Rivalutato a oggi" danno la stessa
        // curva. Se non lo diciamo, il lettore prova l'altro interruttore e lo crede rotto.
        note: t `La quota mette a rapporto due importi dello stesso anno: non cambia se scegli “Rivalutato a oggi”. E può scendere anche quando la spesa in euro sale, se il resto del bilancio cresce di più: è successo nel 2020.`
    }
};
export const unitModes = {};
export const unitRenderers = {};
export function unitMode(key) {
    return unitModes[key] === "share" ? "share" : "absolute";
}
// Quota in punti percentuali, oppure null quando il totale manca o non è positivo: su un
// saldo (netBalance, saldo primario, "da finanziare") una quota non significa niente, e
// la guardia sta qui una volta sola invece che in ogni scheda.
export function shareOf(amount, total) {
    if (!Number.isFinite(amount) || !Number.isFinite(total) || total <= 0)
        return null;
    return (amount / total) * 100;
}
// Tutto quello che cambia fra i due modi in un oggetto solo, così una scheda non tiene
// due rami di opzioni copiati che col tempo divergono.
// zeroBased anche in quota è una scelta di merito, non estetica: con l'asse adattivo la
// quota delle pensioni (12,3–17,0%) diventa una montagna russa, mentre la storia vera è
// che è quasi ferma. Qui l'asse deciderebbe la conclusione di chi legge.
function shareView(base) {
    return {
        isShare: true, base, share: true, money: false, zeroBased: true,
        value: (amount, row) => shareOf(amount, base.of(row)),
        formatValue: value => `${decimalFormatter.format(value)}%`,
        shortFormat: value => `${Number.isInteger(value) ? value : decimalFormatter.format(value)}%`
    };
}
function euroView() {
    return {
        isShare: false, base: null, share: false, money: true, zeroBased: true,
        value: amount => amount,
        formatValue: formatBillions,
        // Stessa regola già usata da shareView: niente decimale sui valori interi. "150,0 mld"
        // ripete su ogni tacca un decimale sempre a zero, cioè precisione che non c'è.
        shortFormat: billionsAxisLabel
    };
}
export function unitView(key, baseId) {
    return unitMode(key) === "share" ? shareView(SHARE_BASES[baseId]) : euroView();
}
