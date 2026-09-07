// Pagina delle pensioni: quanto spende lo Stato, chi la paga, quante persone la ricevono e
// l'onda dei pensionamenti. La scheda in cima usa il rendiconto (BDAP), le scene usano
// Eurostat (ESSPROS): la fonte e' scritta sotto ogni grafico, mai mescolata.
import { missionSeriesPoints, missionValue } from "./budget.js";
import { categoryBarStage, echartsStage, mountCategoryBars, mountStageTimeLine, renderEchartsTimeLine } from "./charts.js";
import { elements } from "./dom.js";
import { billionsAxisLabel, changePercent, decimalFormatter, escapeHtml, formatBillions, formatCompactMoney, formatPercent, formatPersonCount, formatPersonRound, personAxisLabel } from "./format.js";
import { t } from "./i18n.js";
import { inflationCoverageStartYear, inflationFactor, inflationTrimNote, realFactor, trimToInflationCoverage } from "./inflation.js";
import { controlSelect, metric, mountPlayground, mountUnitSwitch, unavailableScene } from "./playground.js";
import { shareOf, state, unitView } from "./state.js";
export function renderPensionMissionCard() {
    if (!elements.pensionValue)
        return;
    const series = state.displaySeries;
    if (!series.length)
        return;
    const selectedYear = state.pensionCardYear ?? series.at(-1).year;
    const row = series.find(item => item.year === selectedYear) ?? series.at(-1);
    renderPensionAnalysis(row);
}
function renderPensionAnalysis(row) {
    if (!elements.pensionValue)
        return;
    const series = state.displaySeries;
    const value = missionValue(row, "025");
    const firstRow = series.find(item => missionValue(item, "025") > 0);
    const firstValue = firstRow ? missionValue(firstRow, "025") : null;
    const longDelta = Number.isFinite(firstValue) ? value - firstValue : null;
    const share = shareOf(value, row.actual.finalSpending);
    const firstShare = firstRow ? shareOf(firstValue, firstRow.actual.finalSpending) : null;
    const shareDelta = Number.isFinite(share) && Number.isFinite(firstShare) ? share - firstShare : null;
    // In euro la spesa previdenziale sale sempre; in quota sulle spese finali si vede
    // un'altra cosa, cioè se sta prendendo più o meno posto nel bilancio.
    const view = unitView("pension", "finalSpending");
    mountUnitSwitch(elements.pensionUnits, { key: "pension", baseId: "finalSpending", onChange: renderPensionMissionCard });
    // "+78,7% dal 2008" in euro come pubblicati dice più del doppio della crescita reale
    // (+32,6%). Il pannello del confronto trascinato lo sa già dire, ma solo a chi scopre il
    // gesto: qui la riga piccola lo dice a tutti, con la stessa formula.
    const realChangeNote = (() => {
        if (state.valueMode === "real")
            return t `già in euro di oggi, corretti per l’inflazione`;
        if (!firstRow || !Number.isFinite(firstValue) || !Number.isFinite(value))
            return "";
        const factorNow = realFactor(row.year);
        const factorThen = realFactor(firstRow.year);
        if (!Number.isFinite(factorNow) || !Number.isFinite(factorThen))
            return "";
        const realDelta = value * factorNow - firstValue * factorThen;
        const realPercent = changePercent(value * factorNow, firstValue * factorThen);
        return t `euro come pubblicati: in euro di oggi sono ${escapeHtml(formatBillions(realDelta, { signed: true }))} (${escapeHtml(formatPercent(realPercent))})`;
    })();
    elements.pensionValue.innerHTML = view.isShare
        ? `
    <div><span>${t `${row.year}, stanziato nel bilancio dello Stato`}</span><b>${escapeHtml(view.formatValue(share))}</b><small>${t `delle spese finali autorizzate · ${escapeHtml(formatBillions(value))}`}</small></div>
    <div><span>${t `Dal ${firstRow?.year ?? t `n.d.`}`}</span><b>${Number.isFinite(shareDelta) ? escapeHtml(t `${shareDelta > 0 ? "+" : ""}${decimalFormatter.format(shareDelta)} punti`) : t `n.d.`}</b><small>${Number.isFinite(firstShare) ? t `dal ${escapeHtml(view.formatValue(firstShare))} di allora` : t `serie non disponibile`}</small></div>
  `
        : `
    <div><span>${t `${row.year}, stanziato nel bilancio dello Stato`}</span><b>${escapeHtml(formatBillions(value))}</b><small>${t `${escapeHtml(decimalFormatter.format(share))}% delle spese finali autorizzate`}</small></div>
    <div><span>${t `Dal ${firstRow?.year ?? t `n.d.`}`}</span><b>${Number.isFinite(longDelta) ? escapeHtml(formatBillions(longDelta, { signed: true })) : t `n.d.`}</b><small>${Number.isFinite(firstValue) ? escapeHtml(formatPercent(changePercent(value, firstValue))) : t `serie non disponibile`}${realChangeNote ? ` · ${realChangeNote}` : ""}</small></div>
  `;
    // La missione 025 vale zero fino al 2007: in quota deve sparire negli stessi anni in cui
    // sparisce in euro, o i due modi coprirebbero anni diversi e il confronto trascinato si
    // azzererebbe a ogni pressione dell'interruttore.
    const points = missionSeriesPoints(series, item => {
        const amount = missionValue(item, "025");
        return amount ? view.value(amount, item) : null;
    });
    renderEchartsTimeLine(elements.pensionChart, points, row.year, {
        formatValue: view.formatValue,
        shortFormat: view.shortFormat,
        zeroBased: view.zeroBased,
        money: view.money,
        share: view.share,
        ariaTitle: view.isShare
            ? t `Quota delle politiche previdenziali sulle spese finali dello Stato`
            : t `Politiche previdenziali nel bilancio dello Stato`,
        onSelectYear: year => {
            state.pensionCardYear = year;
            renderPensionMissionCard();
        }
    });
    elements.pensionSummary.textContent = view.isShare
        ? t `Politiche previdenziali: stanziamento pari al ${view.formatValue(share)} delle spese finali nel ${row.year}, cioè ${formatBillions(value)}${firstRow ? t `; era il ${view.formatValue(firstShare)} nel ${firstRow.year}` : ""}.`
        : t `Politiche previdenziali: stanziati ${formatBillions(value)} nel ${row.year}, pari al ${decimalFormatter.format(share)}% delle spese finali${firstRow ? t `; ${formatBillions(longDelta, { signed: true })} dal ${firstRow.year}` : ""}.`;
    // La parola "stanziati" viveva solo nel riassunto per lo screen reader: chi vede lo schermo
    // leggeva 122,2 mld senza sapere che è spesa autorizzata, e poche schermate sotto trovava
    // 331,9 mld di spesa davvero sostenuta. La stessa frase, in chiaro, come nella scheda interessi.
    if (elements.pensionStory) {
        const opening = t `Nel ${row.year} per la missione “Politiche previdenziali” erano stanziati ${formatBillions(value)}, il ${decimalFormatter.format(share)}% delle spese finali autorizzate: è spesa che il bilancio autorizza, non spesa già sostenuta.`;
        // Il titolo della scheda chiede quanto pesano le pensioni sul bilancio, ma la vista che si
        // apre per prima è in euro: la riga dice subito com'è andata la quota, senza obbligare a
        // premere l'interruttore.
        const bothViews = firstRow && Number.isFinite(firstShare) && Number.isFinite(share) && firstRow.year !== row.year
            ? ` ${t `In euro la voce sale; in quota sulle spese finali è passata dal ${decimalFormatter.format(firstShare)}% del ${firstRow.year} al ${decimalFormatter.format(share)}% del ${row.year}: le due letture stanno nell’interruttore qui sopra.`}`
            : "";
        elements.pensionStory.textContent = `${opening}${bothViews} ${t `Questo grafico misura solo la voce “Politiche previdenziali” del bilancio dello Stato, non il costo dell’intero sistema pensionistico: per quello, guarda le schede qui sotto.`}`;
    }
    // È l'unico grafico della pagina senza fonte accanto: sul telefono il piè di pagina è a
    // diverse schermate di distanza, quindi lì la fonte in pratica non è raggiungibile.
    if (elements.pensionSource) {
        const dataset = state.accounts?.source?.datasets?.find(item => item.role === "spending-deep");
        elements.pensionSource.innerHTML = dataset
            ? t `Fonte: BDAP, bilancio dello Stato, missione 025 “Politiche previdenziali” · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">apri il dataset ↗</a>`
            : t `Fonte: BDAP, bilancio dello Stato, missione 025 “Politiche previdenziali”.`;
    }
    elements.pensionValue.removeAttribute("aria-busy");
    elements.pensionChart?.removeAttribute("aria-busy");
    elements.pensionChart?.classList.remove("is-loading");
}
export const pensionScenes = [
    { id: "spend", short: t `Quanto spendiamo`, title: t `Quanto spende l’Italia in pensioni?`, lead: t `La spesa pensionistica complessiva rilevata da Eurostat, non solo la quota che compare nel bilancio dello Stato.` },
    { id: "funding", short: t `Come si finanzia`, title: t `Da dove arrivano i soldi delle pensioni?`, lead: t `Contributi di lavoratori e datori di lavoro, fiscalità generale e altre entrate: il finanziamento è comune a tutta la protezione sociale, non solo alle pensioni.` },
    // Il titolo chiedeva "quante persone" ma il dato conta prestazioni: chi prende due pensioni
    // conta due volte. La frase di lettura dice quello che il grafico disegna davvero (una sola
    // linea, la somma) e chiama il flusso dei 65 anni per quello che è.
    { id: "pensioners", short: t `Chi le riceve`, title: t `Quanti beneficiari, per tipo di pensione?`, lead: t `Quanti beneficiari, sommando vecchiaia, superstiti e invalidità: chi riceve due pensioni conta due volte. Accanto, quante persone compiono 65 anni ogni anno: è un flusso annuale, non la popolazione già in pensione.` },
    // "L'età della pensione" era un'inferenza del portale, smentita dalla nota di confine della
    // stessa scheda; il grafico mostra un decennio, non "i prossimi decenni".
    { id: "retirement", short: t `Chi si avvicina`, title: t `Quante persone si avvicinano alla pensione?`, lead: t `Quante persone compiono l’età scelta ogni anno, oggi e nel prossimo decennio, secondo le previsioni di popolazione di Eurostat. È un’indicazione di chi si avvicina alla pensione, non il numero di pensioni che verranno liquidate.` }
];
function pensionSelection(id, defaults) {
    state.pensionSelections[id] = { ...defaults, ...(state.pensionSelections[id] ?? {}) };
    return state.pensionSelections[id];
}
function pensionLagNote(latestYear) {
    const lag = state.accounts.coverage.latestActualYear - latestYear;
    return lag > 0
        ? t `Eurostat pubblica questi dati con un ritardo di ${lag} ${lag === 1 ? t `anno` : t `anni`} rispetto al conto dello Stato: il ${latestYear} è l’anno più recente disponibile.`
        : t `Il ${latestYear} è l’anno più recente pubblicato da Eurostat.`;
}
export function pensionValueModeNote() {
    return state.valueMode === "real" ? t `euro rivalutati a oggi (${state.inflationBaseYear}), corretti per l’inflazione` : t `euro come pubblicati da Eurostat, senza rivalutazione`;
}
function pensionDatasetSource(id, { via = "Eurostat" } = {}) {
    const dataset = state.pensions.source.datasets.find(item => item.id === id);
    return dataset
        ? t `Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">apri la serie ↗</a>`
        : t `Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
}
function renderPensionSpendScene() {
    const data = state.pensions;
    const selection = pensionSelection("spend", { focus: null });
    const available = data.expenditure.filter(row => row.total != null);
    // ESSPROS parte dal 1990, l'indice ISTAT dal 2003: senza taglio la modalità "rivalutato"
    // affiancherebbe anni nominali e anni corretti, inventando un salto che nei dati non c'è.
    const { rows: covered, trimmed } = trimToInflationCoverage(available);
    const points = covered.map(row => {
        const factor = inflationFactor(row.year);
        return {
            year: row.year,
            value: row.total * factor,
            oldAge: row.oldAge != null ? row.oldAge * factor : null,
            survivors: row.survivors != null ? row.survivors * factor : null,
            disability: row.disability != null ? row.disability * factor : null,
            flag: null
        };
    });
    if (!points.length)
        return unavailableScene(t `Nessun anno di questa serie è coperto dall’indice ISTAT: passa a “Come pubblicato” per vederla intera.`, pensionDatasetSource("expenditureTotal", { via: "Eurostat (ESSPROS)" }));
    const latest = points.at(-1);
    const first = points[0];
    const selectedYear = Number(selection.focus) || latest.year;
    const selected = points.find(item => item.year === selectedYear) ?? latest;
    const delta = selected.value - first.value;
    const oldAgeShare = selected.oldAge != null ? (selected.oldAge / selected.value) * 100 : null;
    const survivorsShare = selected.survivors != null ? (selected.survivors / selected.value) * 100 : null;
    const disabilityShare = selected.disability != null ? (selected.disability / selected.value) * 100 : null;
    // Vecchiaia, superstiti e invalidità non fanno il totale: nel 2023 restano fuori 12 punti
    // di altre prestazioni pensionistiche rilevate da ESSPROS. Dire "il resto è superstiti e
    // invalidità" faceva concludere che valessero il 30,7% invece del 18,7%.
    const otherShare = [oldAgeShare, survivorsShare, disabilityShare].every(Number.isFinite)
        ? 100 - oldAgeShare - survivorsShare - disabilityShare
        : null;
    return {
        controls: "",
        stage: echartsStage(t `Spesa pensionistica dal ${first.year} al ${latest.year}`),
        mount: stage => mountStageTimeLine(stage, points, selected.year, {
            formatValue: value => formatCompactMoney(value),
            // Stessa convenzione del grafico in cima alla pagina: con l'asse tagliato a 100 mld la
            // salita 1990-2023 sembrava molto più ripida di quella della scheda "Politiche
            // previdenziali", e le due pendenze non erano confrontabili.
            zeroBased: true,
            shortFormat: billionsAxisLabel,
            money: true,
            ariaTitle: t `Spesa pensionistica dal ${first.year} al ${latest.year}`,
            onSelectYear: year => {
                selection.focus = String(year);
                renderPensionsExplorer();
            }
        }),
        readout: metric(`${selected.year}`, formatCompactMoney(selected.value), t `spesa pensionistica totale (ESSPROS)`)
            + metric(t `Quota vecchiaia`, oldAgeShare != null ? `${decimalFormatter.format(oldAgeShare)}%` : t `n.d.`, Number.isFinite(otherShare)
                ? t `calcolo del portale sul totale ESSPROS: superstiti ${decimalFormatter.format(survivorsShare)}%, invalidità ${decimalFormatter.format(disabilityShare)}%, altre prestazioni pensionistiche ${decimalFormatter.format(otherShare)}%`
                : t `calcolo del portale sul totale ESSPROS`)
            + metric(t `Dal ${first.year} al ${selected.year}`, formatCompactMoney(delta, { signed: true }), pensionValueModeNote()),
        // Il lettore ha appena visto 122 mld nella scheda sopra e ora ne legge 331: il ponte
        // fra i due numeri deve stare qui, non in fondo, o il sito sembra contraddirsi.
        boundary: `${(() => {
            // Il numeratore stava fisso sull'ultimo anno del bilancio mentre il denominatore
            // seguiva l'anno toccato sul grafico: sul 1990 la frase diceva "se ne vede il 106,4%".
            // Ora i due termini sono dello stesso anno, e se per quell'anno il bilancio non c'è
            // la percentuale non si stampa.
            const budgetRow = state.displaySeries.find(item => item.year === selected.year);
            const budgetAmount = budgetRow ? missionValue(budgetRow, "025") : null;
            if (!budgetAmount || !(selected.value > 0))
                return "";
            return t `Calcolo del portale: nel bilancio dello Stato se ne vede il ${decimalFormatter.format(budgetAmount / selected.value * 100)}%, cioè ${formatBillions(budgetAmount)} stanziati nel ${budgetRow.year} sui ${formatBillions(selected.value)} spesi nel ${selected.year} secondo Eurostat. Al numeratore c’è una spesa autorizzata dal bilancio, al denominatore una spesa rilevata: il resto passa dall’INPS e dagli altri enti previdenziali. `;
        })()}${pensionLagNote(latest.year)} ${t `Include tutte le prestazioni pensionistiche italiane rilevate da Eurostat (INPS e altri enti), non solo la quota che compare nel bilancio dello Stato.`}${(() => {
            // +217,1 mld dal 1990 è in buona parte aumento dei prezzi, e il portale non può
            // correggerlo: l'indice ISTAT parte dal 2003. "Senza rivalutazione" non basta, non
            // dice la conseguenza.
            const indexStart = inflationCoverageStartYear();
            if (state.valueMode === "real" || indexStart === null || first.year >= indexStart)
                return "";
            return ` ${t `Una parte dell’aumento dal ${first.year} è aumento dei prezzi, non più pensioni pagate: l’indice ISTAT del portale parte dal ${indexStart}, quindi per gli anni precedenti non possiamo tradurre gli importi in euro di oggi.`}`;
        })()}${inflationTrimNote(trimmed, available[0].year, first.year)}`,
        source: pensionDatasetSource("expenditureTotal", { via: "Eurostat (ESSPROS)" })
    };
}
function renderPensionFundingScene() {
    const data = state.pensions;
    const available = data.receipts.filter(row => row.total != null);
    // Stessa ragione della scheda sulla spesa: in "rivalutato" il selettore non deve offrire
    // anni per cui un fattore di rivalutazione non esiste.
    const { rows, trimmed } = trimToInflationCoverage(available);
    if (!rows.length)
        return unavailableScene(t `Nessun anno di questa serie è coperto dall’indice ISTAT: passa a “Come pubblicato” per vederla intera.`, pensionDatasetSource("receiptsTotal", { via: "Eurostat (ESSPROS)" }));
    const latest = rows.at(-1);
    const selection = pensionSelection("funding", { year: String(latest.year), slice: "contributions" });
    const row = rows.find(item => item.year === Number(selection.year)) ?? latest;
    const factor = inflationFactor(row.year);
    const items = [
        {
            key: "contributions",
            short: t `Contributi`,
            label: t `Contributi obbligatori versati da lavoratori e datori di lavoro, calcolati sul reddito da lavoro: finanziano tutta la protezione sociale, non solo le pensioni`,
            value: row.contributions * factor
        },
        {
            key: "generalGovernment",
            short: t `Fiscalità generale`,
            label: t `Fondi trasferiti dalle amministrazioni pubbliche, finanziati dalle imposte generali (IRPEF, IVA e altre), non da un contributo specifico legato al lavoro`,
            value: row.generalGovernment * factor
        },
        {
            key: "other",
            short: t `Altro`,
            label: t `Rendimenti da investimenti e altre entrate minori dei sistemi di protezione sociale`,
            value: row.other * factor
        }
    ];
    const total = row.total * factor;
    const selected = items.find(item => item.key === selection.slice) ?? items[0];
    const accountRow = state.displaySeries.find(item => item.year === row.year);
    const missionAmount = accountRow ? missionValue(accountRow, "025") : null;
    return {
        controls: controlSelect("year", t `Anno`, [...rows].reverse().map(item => item.year), row.year),
        // Con una frase fissa il grafico era muto per chi usa uno screen reader: role="img"
        // nasconde l'SVG sotto, e due voci su tre non erano raggiungibili in nessun modo.
        stage: categoryBarStage(items, selected, t `Entrate della protezione sociale nel ${row.year}, ${formatCompactMoney(total)} in tutto: ${items.map(item => t `${item.short} ${formatCompactMoney(item.value)} (${decimalFormatter.format(item.value / total * 100)}%)`).join(", ")}`),
        mount: stage => mountCategoryBars(stage, items, selected.key, key => {
            selection.slice = key;
            renderPensionsExplorer();
        }),
        readout: metric(`${row.year}`, formatCompactMoney(total), t `entrate totali della protezione sociale, non solo pensioni`)
            + metric(`${selected.short}`, `${decimalFormatter.format(selected.value / total * 100)}%`, t `quota sul totale delle entrate, calcolo del portale`)
            + metric(t `Bilancio dello Stato`, missionAmount ? formatCompactMoney(missionAmount) : t `n.d.`, t `missione “Politiche previdenziali”: parte della fiscalità generale qui sopra, non un importo separato`),
        boundary: `${pensionLagNote(latest.year)} ${t `Le entrate mostrate coprono l’intera protezione sociale (pensioni, sanità, disoccupazione, famiglia…), non le sole pensioni: il finanziamento è comune, non tracciabile prestazione per prestazione. La fiscalità generale qui sopra comprende la missione “Politiche previdenziali” del bilancio dello Stato, ma è più ampia: la missione è una singola voce di spesa statale, la fiscalità generale è tutto quello che le amministrazioni pubbliche trasferiscono al sistema di protezione sociale.`}${inflationTrimNote(trimmed, available[0].year, rows[0].year)}`,
        source: pensionDatasetSource("receiptsTotal", { via: "Eurostat (ESSPROS)" })
    };
}
function renderPensionersScene() {
    const data = state.pensions;
    const selection = pensionSelection("pensioners", { focus: null });
    // Senza le tre componenti la somma non si può fare: con `?? 0` un anno a cui ne mancasse
    // una verrebbe disegnato come un crollo invece che come un buco.
    const points = data.beneficiaries
        .filter(row => row.oldAge != null && row.survivors != null && row.disability != null)
        .map(row => ({
        year: row.year,
        value: row.oldAge + row.survivors + row.disability,
        oldAge: row.oldAge,
        flag: null
    }));
    const latest = points.at(-1);
    const first = points[0];
    const selectedYear = Number(selection.focus) || latest.year;
    const selected = points.find(item => item.year === selectedYear) ?? latest;
    const population65 = data.cohorts.find(item => item.year === selected.year && !item.projected)?.age65 ?? null;
    return {
        controls: "",
        stage: echartsStage(t `Beneficiari di pensione dal ${first.year} al ${latest.year}`),
        mount: stage => mountStageTimeLine(stage, points, selected.year, {
            formatValue: value => formatPersonCount(value),
            // Un conteggio di persone è una quantità come un importo, non un tasso: con l'asse
            // adattivo un'escursione del 5,4% riempiva tutta l'altezza e la serie, che è quasi
            // ferma, sembrava un boom seguito da un crollo.
            zeroBased: true,
            shortFormat: personAxisLabel,
            ariaTitle: t `Beneficiari di pensione dal ${first.year} al ${latest.year}`,
            onSelectYear: year => {
                selection.focus = String(year);
                renderPensionsExplorer();
            }
        }),
        readout: metric(`${selected.year}`, formatPersonRound(selected.value), t `pensioni per vecchiaia, superstiti e invalidità: ${formatPersonCount(selected.value)} in tutto, somma calcolata dal portale`)
            + metric(t `Di cui vecchiaia`, formatPersonRound(selected.oldAge), t `la componente più numerosa: ${formatPersonCount(selected.oldAge)} prestazioni`)
            + metric(t `Persone di 65 anni`, population65 != null ? formatPersonRound(population65) : t `n.d.`, t `quante ne compiono in un anno: è un flusso annuale, non coincide con i beneficiari, si può andare in pensione prima o dopo`),
        boundary: t `I beneficiari sono conteggiati per tipo di prestazione, non per persona: chi riceve più pensioni (per esempio vecchiaia e superstiti insieme) può comparire in più conteggi. Il confronto con le persone che compiono 65 anni in un anno è solo illustrativo: l’età pensionabile effettiva varia in base alla storia contributiva. Questa scheda conta persone, non euro: l’interruttore “Rivalutato a oggi” non la cambia.`,
        // La linea non è una serie pubblicata da Eurostat: è la somma di tre serie distinte,
        // e il collegamento portava a una sola delle tre.
        source: `${pensionDatasetSource("beneficiariesOldAge")} ${t `La linea è la somma, calcolata dal portale, delle tre serie Eurostat vecchiaia, superstiti e invalidità: il collegamento apre la prima.`}`
    };
}
function renderRetirementWaveScene() {
    const data = state.pensions;
    const selection = pensionSelection("retirement", { age: "67", focus: null });
    const ageKey = `age${selection.age}`;
    const lastObserved = data.coverage.cohortLatestObservedYear;
    const windowStart = lastObserved - 14;
    const windowEnd = Math.min(data.coverage.cohortLatestProjectedYear, lastObserved + 10);
    const points = data.cohorts
        .filter(row => row.year >= windowStart && row.year <= windowEnd && row[ageKey] != null)
        .map(row => ({ year: row.year, value: row[ageKey], projected: Boolean(row.projected), flag: row.projected && row.year === lastObserved + 1 ? "b" : null }));
    const latest = points.at(-1);
    const first = points[0];
    const selectedYear = Number(selection.focus) || latest.year;
    const selected = points.find(item => item.year === selectedYear) ?? latest;
    const isProjected = selected.year > lastObserved;
    const peak = points.reduce((best, item) => (best === null || item.value > best.value ? item : best), null);
    return {
        controls: controlSelect("age", t `Età`, [{ value: "65", label: t `65 anni` }, { value: "66", label: t `66 anni` }, { value: "67", label: t `67 anni` }], selection.age),
        stage: echartsStage(t `Persone che compiono ${selection.age} anni dal ${first.year} al ${latest.year}`),
        mount: stage => mountStageTimeLine(stage, points, selected.year, {
            formatValue: value => formatPersonCount(value),
            // Con l'asse tagliato a 500.000 la distanza fra il minimo e il massimo era cinque volte
            // quella vera: la serie cresce del 61%, non del 400%. Un conteggio di persone è una
            // quantità, non un tasso, quindi lo zero resta il riferimento.
            zeroBased: true,
            shortFormat: personAxisLabel,
            breakLabel: t `da qui in poi previsione Eurostat`,
            ariaTitle: t `Persone che compiono ${selection.age} anni dal ${first.year} al ${latest.year}`,
            onSelectYear: year => {
                selection.focus = String(year);
                renderPensionsExplorer();
            }
        }),
        readout: metric(`${selected.year}`, formatPersonCount(selected.value), isProjected ? t `persone che compiono ${selection.age} anni · previsione Eurostat, scenario base` : t `persone che compiono ${selection.age} anni · dato osservato`)
            + metric(t `Ultimo anno osservato`, String(lastObserved), t `da qui in poi: previsione, non dato rilevato`)
            // La finestra si ferma dieci anni dopo l'ultimo osservato: il colmo dell'onda cade
            // dentro la finestra ma prima dell'ultimo anno, e il confronto fra i due estremi da
            // solo faceva leggere una salita continua dove il grafico mostra già la discesa.
            + metric(t `Dal ${first.year} al ${latest.year}`, `${formatPersonCount(first.value)} → ${formatPersonCount(latest.value)}`, peak && peak.year !== latest.year
                ? t `persone che compiono ${selection.age} anni: l’anno più alto della finestra è il ${peak.year}, con ${formatPersonCount(peak.value)}`
                : t `persone che compiono ${selection.age} anni, non spesa pensionistica`),
        boundary: t `L’età pensionabile effettiva non è un singolo numero: dipende dalla storia contributiva. Questa scheda mostra quante persone compiono ${escapeHtml(selection.age)} anni ogni anno, come indicazione approssimativa di chi si avvicina alla pensione, non una previsione di quante pensioni verranno effettivamente liquidate. Gli anni dopo il ${lastObserved} sono la previsione di popolazione di Eurostat (scenario base), non un dato osservato né una stima del portale.`,
        source: pensionDatasetSource(`projection${selection.age}`, { via: "Eurostat (EUROPOP)" })
    };
}
export const pensionsPlaygroundCtl = mountPlayground({
    deckAttr: "pension-scene-id",
    urlParam: "scene",
    deckScenes: pensionScenes,
    sceneField: "pensionSceneId",
    selectionsField: "pensionSelections",
    renderers: {
        spend: renderPensionSpendScene,
        funding: renderPensionFundingScene,
        pensioners: renderPensionersScene,
        retirement: renderRetirementWaveScene
    },
    elementsFor: () => ({
        deck: elements.pensionsDeck,
        number: elements.pensionsPlaygroundNumber, title: elements.pensionsPlaygroundTitle, lead: elements.pensionsPlaygroundLead,
        controls: elements.pensionsPlaygroundControls, stage: elements.pensionsPlaygroundStage, readout: elements.pensionsPlaygroundReadout,
        boundary: elements.pensionsPlaygroundBoundary, source: elements.pensionsPlaygroundSource, playground: elements.pensionsPlayground
    }),
    guard: () => !!state.pensions,
    onControlChange: (sceneId, key, selection) => {
        if (sceneId === "funding" && key === "year")
            delete selection.slice;
        if (sceneId === "retirement" && key === "age")
            delete selection.focus;
    }
});
export function renderPensionsExplorer() {
    pensionsPlaygroundCtl.render();
    // L'HTML spedisce mazzo e pannello con le sagome di attesa e aria-busy: su rete lenta la
    // pagina dice che sta caricando invece di restare vuota sotto la domanda.
    elements.pensionsDeck?.removeAttribute("aria-busy");
    elements.pensionsPlayground?.removeAttribute("aria-busy");
}
