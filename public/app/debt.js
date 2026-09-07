// Pagina del debito pubblico: lo stock, gli strumenti, chi lo detiene e le scadenze.
// Eurostat pubblica alcune scomposizioni a pezzi: qui si tengono solo gli anni completi,
// e gli anni ancora provvisori sono dichiarati tali invece di passare per definitivi.
import { missionSeriesPoints } from "./budget.js";
import { categoryBarStage, echartsStage, mountCategoryBars, mountStageTimeLine, renderEchartsTimeLine } from "./charts.js";
import { elements } from "./dom.js";
import { billionsAxisLabel, countLabel, decimalFormatter, escapeHtml, escapeLabel, formatBillions, formatCompactMoney, numberArticle } from "./format.js";
import { t } from "./i18n.js";
import { inflationFactor, inflationTrimNote, realFactor, trimToInflationCoverage } from "./inflation.js";
import { pensionValueModeNote } from "./pensions.js";
import { controlSelect, metric, mountPlayground, mountUnitSwitch, unavailableScene } from "./playground.js";
import { shareOf, state, unitView } from "./state.js";
export function renderInterestMissionCard() {
    if (!elements.interestValue)
        return;
    const series = state.displaySeries;
    if (!series.length)
        return;
    const selectedYear = state.interestCardYear ?? series.at(-1).year;
    const row = series.find(item => item.year === selectedYear) ?? series.at(-1);
    renderInterestAnalysis(row);
}
function renderInterestAnalysis(row) {
    if (!elements.interestValue)
        return;
    const series = state.displaySeries;
    const value = row.actual.interestSpending;
    const share = shareOf(value, row.actual.finalSpending);
    // Gli interessi in euro sono tornati sopra i livelli di vent'anni fa, ma la quota che si
    // prendono del bilancio no: senza l'interruttore le due letture non si vedono insieme.
    const view = unitView("interest", "finalSpending");
    mountUnitSwitch(elements.interestUnits, { key: "interest", baseId: "finalSpending", onChange: renderInterestMissionCard });
    // Il secondo riquadro resta in euro nei due modi: il saldo primario non è una variante
    // della voce ma un'altra grandezza, e su un saldo negativo una quota non vuol dire nulla.
    // Il verdetto sta dentro il valore: "-82,2 mld €" accanto a "104,8 mld €" si legge come
    // una sottrazione, e affidare a un segno meno la tesi della scheda non basta.
    const primary = row.actual.primaryBalance;
    const primaryText = primary < 0
        ? t `In rosso di ${formatBillions(Math.abs(primary))}`
        : t `In attivo di ${formatBillions(primary)}`;
    const primaryBox = `<div><span>${t `Il conto senza gli interessi`}</span><b class="wordy">${escapeHtml(primaryText)}</b><small>${t `in gergo: saldo primario`}</small></div>`;
    elements.interestValue.innerHTML = view.isShare
        ? `<div><span>${t `${row.year}, interessi`}</span><b>${escapeHtml(view.formatValue(share))}</b><small>${t `delle spese finali dello Stato · ${escapeHtml(formatBillions(value))}`}</small></div>${primaryBox}`
        : `<div><span>${t `${row.year}, interessi`}</span><b>${escapeHtml(formatBillions(value))}</b><small>${t `${escapeHtml(decimalFormatter.format(share))}% delle spese finali dello Stato`}</small></div>${primaryBox}`;
    // La fonte accanto al grafico: il resto della pagina parla del debito di tutto il settore
    // pubblico (Eurostat), questa scheda del solo conto dello Stato (BDAP). Sul telefono il
    // piè di pagina, dove la distinzione è scritta, sta cinquemila pixel più in basso.
    if (elements.interestSource) {
        const dataset = state.accounts?.source?.datasets?.find(item => item.role === "actual");
        const text = t `Fonte: BDAP, conto dello Stato (solo amministrazione centrale, non Regioni, Comuni ed enti di previdenza)`;
        const portalNote = t ` · la quota sulle spese finali è un calcolo del portale`;
        elements.interestSource.innerHTML = dataset
            ? `${escapeHtml(text)} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t `apri la pubblicazione ↗`}</a>${escapeHtml(portalNote)}`
            : `${escapeHtml(text)}${escapeHtml(portalNote)}`;
    }
    // La storia che i tre numeri raccontano insieme, invece di lasciarla alla sottrazione
    // del lettore: il conto sarebbe in rosso comunque, gli interessi lo raddoppiano.
    if (elements.interestStory) {
        const net = row.actual.netBalance;
        // "il 11,1%" si legge come una frase scritta da una macchina: l'articolo davanti a un
        // numero segue la pronuncia, quindi "l'11,1%".
        const shareArticle = numberArticle(share);
        elements.interestStory.textContent = primary < 0
            ? t `Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}, ${shareArticle}${decimalFormatter.format(share)}% delle spese finali autorizzate. Anche senza contare gli interessi il conto sarebbe già in rosso di ${formatBillions(Math.abs(primary))}: con gli interessi si arriva a ${formatBillions(Math.abs(net))} da finanziare. Per sapere quanto debito c’è in tutto, com’è fatto e chi lo possiede, guarda le schede qui sotto.`
            : t `Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}, ${shareArticle}${decimalFormatter.format(share)}% delle spese finali autorizzate. Senza contare gli interessi il conto sarebbe in attivo di ${formatBillions(primary)}: sono gli interessi a portarlo a ${formatBillions(net)}. Per sapere quanto debito c’è in tutto, com’è fatto e chi lo possiede, guarda le schede qui sotto.`;
    }
    const interestPoints = missionSeriesPoints(series, item => view.value(item.actual.interestSpending, item));
    renderEchartsTimeLine(elements.interestChart, interestPoints, row.year, {
        formatValue: view.formatValue,
        shortFormat: view.shortFormat,
        zeroBased: view.zeroBased,
        money: view.money,
        share: view.share,
        dark: true,
        ariaTitle: view.isShare
            ? t `Quota degli interessi sulle spese finali dello Stato`
            : t `Spesa per interessi del conto dello Stato`,
        onSelectYear: year => {
            state.interestCardYear = year;
            renderInterestMissionCard();
        }
    });
    elements.interestSummary.textContent = `${view.isShare
        ? t `Spesa per interessi: ${view.formatValue(share)} delle spese finali nel ${row.year}, pari a ${formatBillions(value)}.`
        : t `Spesa per interessi: ${formatBillions(value)} nel ${row.year}, pari al ${decimalFormatter.format(share)}% delle spese finali.`} ${t `Il MEF pubblica inoltre un saldo primario di ${formatBillions(row.actual.primaryBalance)} e un saldo netto di ${formatBillions(row.actual.netBalance)}.`}`;
}
export const debtScenes = [
    // Il selettore della scena si chiama "Valore assoluto" e "% del PIL": l'occhiello usa le
    // stesse parole, altrimenti sono due nomi per la stessa scelta a dieci centimetri l'uno
    // dall'altro. È la frase di riserva: appena i dati arrivano il lead lo riscrive con i numeri.
    { id: "stock", short: t `Quanto debito`, title: t `Quanto debito pubblico abbiamo?`, lead: t `Quanto debito ha in tutto il settore pubblico italiano, in valore assoluto o in % del PIL.` },
    { id: "instruments", short: t `In che forma`, title: t `In che forma è il debito?`, lead: t `Titoli di Stato, prestiti, valuta e depositi: la scomposizione per strumento finanziario.` },
    { id: "holders", short: t `Chi lo possiede`, title: t `Chi possiede il debito pubblico italiano?`, lead: t `Banca d’Italia, banche e assicurazioni italiane, famiglie, investitori esteri: chi detiene i titoli.` },
    { id: "maturity", short: t `Con che durata`, title: t `Con quale durata è emesso il debito?`, lead: t `La distribuzione per scadenza originaria: la durata con cui il debito è stato emesso, non quanto manca al rimborso.` }
];
function debtSelection(id, defaults) {
    state.debtSelections[id] = { ...defaults, ...(state.debtSelections[id] ?? {}) };
    return state.debtSelections[id];
}
// Eurostat può pubblicare un anno di scomposizione a pezzi (una controparte sospesa, le altre
// no). Filtrare su una sola chiave lascerebbe passare la riga incompleta e le quote sul totale
// diventerebbero "NaN%": si tengono solo gli anni in cui la scomposizione è completa, così
// quello che resta somma sempre allo stock.
// Eurostat marca con "p" i dati ancora provvisori: l'anno più recente lo è quasi sempre.
// Mostrarli come definitivi sarebbe la stessa scorciatoia che il portale evita altrove, e
// households.json li dichiara già: qui vale la stessa regola.
function debtProvisionalNote(row, keys) {
    return keys.some(key => row?.flags?.[key] === "p") ? t ` · dato provvisorio, Eurostat può ancora rivederlo` : "";
}
function debtCompositionRows(rows, keys) {
    return rows.filter(row => keys.every(key => Number.isFinite(row[key])));
}
function debtUnavailableScene(what) {
    const view = unavailableScene(t `Nessun anno con la scomposizione ${what} completa in questi dati.`, debtDatasetSource(null));
    view.boundary = t `La scomposizione viene mostrata solo per gli anni in cui Eurostat pubblica tutte le sue componenti: una riga incompleta darebbe quote che non sommano al totale.`;
    return view;
}
function debtDatasetSource(id, { via = "Eurostat" } = {}) {
    const dataset = state.debt.source.datasets.find(item => item.id === id);
    return dataset
        ? `${t `Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT`} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t `apri la serie`} ↗</a>`
        : t `Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
}
// Le scene di scomposizione disegnano più serie Eurostat insieme (una per barra): un solo
// collegamento ne rendeva verificabile una e apriva una serie diversa da quelle mostrate.
// Ogni voce del grafico porta qui il suo indirizzo, così il lettore apre la barra che guarda.
function debtDatasetSources(items, { via = "Eurostat" } = {}) {
    const links = items
        .map(item => ({ label: item.short, dataset: state.debt.source.datasets.find(entry => entry.id === item.sourceId) }))
        .filter(item => item.dataset)
        .map(item => `<a href="${escapeHtml(item.dataset.apiUrl)}" target="_blank" rel="noreferrer">${escapeLabel(item.label)} ↗</a>`);
    if (!links.length)
        return t `Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
    return `${t `Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT`} · ${t `apri le serie`}: ${links.join(" · ")}`;
}
function renderDebtStockScene() {
    const data = state.debt;
    const selection = debtSelection("stock", { unit: "gdpShare", focus: null });
    const isGdp = selection.unit === "gdpShare";
    // La quota sul PIL è già un rapporto: rivalutarla non ha senso e resta identica nei due modi.
    // Il valore assoluto invece sì, ma solo dagli anni coperti dall'indice ISTAT.
    const available = data.stock.filter(row => row[selection.unit] != null);
    const { rows: covered, trimmed: trimmedYears } = isGdp ? { rows: available, trimmed: 0 } : trimToInflationCoverage(available);
    const points = covered.map(row => {
        const factor = isGdp ? 1 : inflationFactor(row.year);
        return { year: row.year, value: row[selection.unit] * factor, flag: null };
    });
    if (!points.length)
        return unavailableScene(t `Nessun anno di questa serie è disponibile in questi dati.`, debtDatasetSource(isGdp ? "stockGdpShare" : "stockEuro"));
    const latest = points.at(-1);
    const first = points[0];
    const selectedYear = Number(selection.focus) || latest.year;
    const selected = points.find(item => item.year === selectedYear) ?? latest;
    const delta = selected.value - first.value;
    const formatValue = value => isGdp ? `${decimalFormatter.format(value)}%` : formatCompactMoney(value);
    // Sulle tacche dell'asse il decimale è rumore e ruba larghezza al disegno: "100,0%" e
    // "3.095,9 mld €" diventano "100%" e "3.100 mld". Stessa regola già usata da shareView.
    const shortFormat = value => isGdp ? `${Number.isInteger(value) ? value : decimalFormatter.format(value)}%` : billionsAxisLabel(value);
    const unitPhrase = isGdp ? t `quota sul PIL` : t `valore assoluto`;
    // L'altra misura dello stesso anno, per la terza tessera e per la frase d'apertura: la
    // quota sul PIL può scendere mentre il debito in euro sale, ed è l'equivoco più comune
    // su questo numero. In "Rivalutato a oggi" l'indice ISTAT parte dopo la serie del debito:
    // se l'anno scelto non è coperto la cifra in euro non si mostra, invece di spacciare per
    // rivalutato un euro nominale.
    const euroAt = year => {
        const source = data.stock.find(item => item.year === year);
        const factor = state.valueMode === "real" ? realFactor(year) : 1;
        return source && Number.isFinite(source.euro) && factor != null ? source.euro * factor : null;
    };
    const stockRow = data.stock.find(item => item.year === selected.year);
    const selectedEuro = euroAt(selected.year);
    const selectedGdp = Number.isFinite(stockRow?.gdpShare) ? stockRow.gdpShare : null;
    const peakRow = data.stock.reduce((best, item) => Number.isFinite(item.gdpShare) && (!best || item.gdpShare > best.gdpShare) ? item : best, null);
    const peakEuro = peakRow ? euroAt(peakRow.year) : null;
    // Con l'interruttore su "Rivalutato a oggi" le cifre in euro della frase sono corrette per
    // l'inflazione: dirlo qui, non solo nelle tessere, o sono numeri Eurostat solo all'aspetto.
    const euroModeNote = state.valueMode === "real" ? t ` Gli importi in euro sono rivalutati a oggi con l’indice ISTAT dei prezzi.` : "";
    const lead = selectedGdp != null && peakRow && selected.year > peakRow.year && peakRow.gdpShare > selectedGdp && selectedEuro != null && peakEuro != null && selectedEuro > peakEuro
        ? t `Nel ${selected.year} il debito pubblico vale ${numberArticle(selectedGdp)}${decimalFormatter.format(selectedGdp)}% del PIL: ${decimalFormatter.format(peakRow.gdpShare - selectedGdp)} punti percentuali sotto il massimo del ${peakRow.year}, mentre in euro nello stesso periodo è cresciuto di ${formatCompactMoney(selectedEuro - peakEuro)}. La quota scende quando il PIL cresce più del debito: le due differenze sono un calcolo del portale.${euroModeNote}`
        : selectedGdp != null && selectedEuro != null
            ? t `Nel ${selected.year} il debito pubblico vale ${numberArticle(selectedGdp)}${decimalFormatter.format(selectedGdp)}% del PIL, pari a ${formatCompactMoney(selectedEuro)}.${euroModeNote}`
            : undefined;
    // La terza tessera portava una definizione che il riquadro di confine, due righe sotto,
    // ripete quasi parola per parola: qui dice l'altra misura dello stesso anno, così le due
    // letture stanno sotto gli occhi senza cambiare il selettore.
    const otherMeasure = isGdp
        ? (selectedEuro != null ? metric(t `In euro`, formatCompactMoney(selectedEuro), t `stesso anno, ${pensionValueModeNote()}`) : null)
        : (selectedGdp != null ? metric(t `In % del PIL`, `${decimalFormatter.format(selectedGdp)}%`, t `stesso anno, quota del debito sul PIL`) : null);
    return {
        lead,
        controls: controlSelect("unit", t `Misura`, [{ value: "gdpShare", label: t `% del PIL` }, { value: "euro", label: t `Valore assoluto` }], selection.unit)
            // Sul telefono 31 anni stanno in 250px: 8px per anno, meno di un polpastrello. Il menu
            // sceglie l'anno come nelle altre tre scene, il tocco sul grafico resta com'è.
            + controlSelect("focus", t `Anno`, [...points].reverse().map(item => item.year), selected.year),
        stage: echartsStage(t `Debito pubblico dal ${first.year} al ${latest.year} (${unitPhrase})`),
        mount: stage => mountStageTimeLine(stage, points, selected.year, {
            formatValue,
            shortFormat,
            // L'asse parte da zero anche per la quota sul PIL: con l'asse adattivo lo stesso dato
            // sembrava un'impennata verticale qui e una salita graduale nel riquadro Europa, che
            // lo disegna da zero ottocento pixel più in basso. Sarebbe l'asse a decidere la
            // conclusione di chi legge.
            zeroBased: true,
            money: !isGdp,
            ariaTitle: t `Debito pubblico dal ${first.year} al ${latest.year}`,
            onSelectYear: year => {
                selection.focus = String(year);
                renderDebtExplorer();
            }
        }),
        readout: metric(`${selected.year}`, formatValue(selected.value), (isGdp ? t `quota del debito pubblico sul PIL` : t `stock del debito pubblico consolidato`) + debtProvisionalNote(available.find(item => item.year === selected.year), [selection.unit]))
            + metric(t `Dal ${first.year} al ${selected.year}`, isGdp ? t `${delta >= 0 ? "+" : ""}${decimalFormatter.format(delta)} punti percentuali` : formatCompactMoney(delta, { signed: true }), isGdp ? t `variazione della quota sul PIL, calcolo del portale` : t `variazione dello stock (calcolo del portale), ${pensionValueModeNote()}`)
            + (otherMeasure ?? metric(t `Che debito è`, t `Il debito di tutto il settore pubblico`, t `Stato, Regioni, Comuni ed enti di previdenza messi insieme`)),
        boundary: t `È il debito di tutto il settore pubblico italiano messo insieme (Stato, Regioni, Comuni, enti di previdenza), contando una sola volta i debiti che questi enti hanno tra loro. È la misura che l’Europa usa per confrontare i paesi: in gergo si chiama debito di Maastricht. Attenzione: è il totale accumulato in decenni, non quanto lo Stato prende in prestito quest’anno, e non coincide con i titoli emessi nell’anno.`
            + inflationTrimNote(trimmedYears, available[0].year, first.year),
        source: debtDatasetSource(isGdp ? "stockGdpShare" : "stockEuro")
    };
}
function renderDebtInstrumentScene() {
    const data = state.debt;
    const rows = debtCompositionRows(data.instruments, ["securities", "loans", "currencyDeposits"]);
    if (!rows.length)
        return debtUnavailableScene(t `per strumento`);
    const latest = rows.at(-1);
    const selection = debtSelection("instruments", { year: String(latest.year), slice: "securities" });
    const row = rows.find(item => item.year === Number(selection.year)) ?? latest;
    const factor = inflationFactor(row.year);
    const items = [
        {
            key: "securities",
            sourceId: "instrumentSecurities",
            short: t `Titoli di Stato`,
            label: t `BTP, BOT, CCT e altri titoli negoziabili emessi sul mercato: la grande maggioranza del debito italiano.`,
            value: row.securities * factor
        },
        {
            key: "loans",
            sourceId: "instrumentLoans",
            short: t `Prestiti`,
            label: t `Prestiti ricevuti da banche, altri Stati o istituzioni internazionali (per esempio i fondi europei), non negoziati come titoli.`,
            value: row.loans * factor
        },
        {
            key: "currencyDeposits",
            sourceId: "instrumentCurrencyDeposits",
            short: t `Valuta e depositi`,
            label: t `Banconote, monete e depositi che rientrano nella definizione statistica di debito pubblico.`,
            value: row.currencyDeposits * factor
        }
    ];
    const total = items.reduce((sum, item) => sum + item.value, 0);
    const selected = items.find(item => item.key === selection.slice) ?? items[0];
    // Quanto scende, al minimo, la quota dei titoli negli anni pubblicati: serve al riquadro
    // di confine per dire quello che i dati mostrano invece di un "da sempre" non verificabile.
    const minSecuritiesShare = Math.min(...rows.map(item => item.securities / (item.securities + item.loans + item.currencyDeposits) * 100));
    return {
        controls: controlSelect("year", t `Anno`, [...rows].reverse().map(item => item.year), row.year),
        stage: categoryBarStage(items, selected, t `Composizione del debito per strumento`),
        mount: stage => mountCategoryBars(stage, items, selected.key, key => {
            selection.slice = key;
            renderDebtExplorer();
        }),
        readout: metric(`${row.year}`, formatCompactMoney(total), t `stock totale nella scomposizione per strumento, ${pensionValueModeNote()}` + debtProvisionalNote(row, ["securities", "loans", "currencyDeposits"]))
            + metric(`${selected.short}`, `${decimalFormatter.format(selected.value / total * 100)}%`, t `quota sul totale`)
            + metric(t `Copertura`, t `dal ${data.coverage.compositionStartYear}`, t `lo stock totale copre dal ${data.coverage.startYear}, la scomposizione per strumento solo dal ${data.coverage.compositionStartYear}`),
        // "I titoli dominano da sempre" era un'affermazione storica che sei anni di dati non
        // possono sostenere: al suo posto quello che le righe pubblicate dicono davvero.
        boundary: t `La scomposizione per strumento è disponibile su un periodo più corto dello stock totale: Eurostat la pubblica dal ${data.coverage.compositionStartYear}. Nei ${countLabel(rows.length, t `anno pubblicato`, t `anni pubblicati`)} i titoli di Stato non scendono mai sotto ${numberArticle(minSecuritiesShare)}${Math.floor(minSecuritiesShare)}% del totale: è un conto del portale sulle quote Eurostat.`,
        source: debtDatasetSources(items)
    };
}
function renderDebtHolderScene() {
    const data = state.debt;
    const rows = debtCompositionRows(data.holders, ["centralBank", "otherBanks", "otherFinancial", "householdsOther", "nonFinancialCorp", "restOfWorld"]);
    if (!rows.length)
        return debtUnavailableScene(t `per detentore`);
    const latest = rows.at(-1);
    const selection = debtSelection("holders", { year: String(latest.year), slice: null });
    const row = rows.find(item => item.year === Number(selection.year)) ?? latest;
    const factor = inflationFactor(row.year);
    const items = [
        {
            key: "centralBank",
            sourceId: "holderCentralBank",
            short: t `Banca d’Italia`,
            label: t `Banca d’Italia, come parte dell’Eurosistema: titoli acquistati nell’ambito dei programmi di politica monetaria della BCE.`,
            value: row.centralBank * factor
        },
        {
            key: "otherBanks",
            sourceId: "holderOtherBanks",
            short: t `Banche italiane`,
            label: t `Banche italiane e altre istituzioni finanziarie monetarie.`,
            value: row.otherBanks * factor
        },
        {
            key: "otherFinancial",
            sourceId: "holderOtherFinancial",
            short: t `Assicurazioni e fondi`,
            label: t `Assicurazioni, fondi pensione, fondi comuni e altri intermediari finanziari italiani.`,
            value: row.otherFinancial * factor
        },
        {
            key: "householdsOther",
            sourceId: "holderHouseholdsOther",
            short: t `Famiglie italiane`,
            label: t `Famiglie italiane e istituzioni senza scopo di lucro, compresi i risparmiatori che comprano BTP direttamente.`,
            value: row.householdsOther * factor
        },
        {
            key: "nonFinancialCorp",
            sourceId: "holderNonFinancialCorp",
            short: t `Imprese italiane`,
            label: t `Società italiane non finanziarie.`,
            value: row.nonFinancialCorp * factor
        },
        {
            key: "restOfWorld",
            sourceId: "holderRestOfWorld",
            short: t `Investitori esteri`,
            label: t `Governi, banche centrali, fondi e altri investitori fuori dall’Italia.`,
            value: row.restOfWorld * factor
        }
    ]
        // L'ordine delle righe segue l'ultimo anno pubblicato e non cambia con il menu Anno:
        // riordinando a ogni anno le barre saltavano di posto (Banca d'Italia terza nel 2020,
        // seconda nel 2021, terza nel 2022) e spariva l'unico appiglio per confrontare due anni.
        .sort((left, right) => latest[right.key] - latest[left.key]);
    const total = items.reduce((sum, item) => sum + item.value, 0);
    const selected = items.find(item => item.key === selection.slice) ?? items[0];
    const domesticShare = (total - items.find(item => item.key === "restOfWorld").value) / total * 100;
    return {
        controls: controlSelect("year", t `Anno`, [...rows].reverse().map(item => item.year), row.year),
        stage: categoryBarStage(items, selected, t `Chi possiede il debito pubblico`),
        mount: stage => mountCategoryBars(stage, items, selected.key, key => {
            selection.slice = key;
            renderDebtExplorer();
        }),
        readout: metric(`${row.year}`, formatCompactMoney(total), t `stock totale nella scomposizione per detentore, ${pensionValueModeNote()}` + debtProvisionalNote(row, ["centralBank", "otherBanks", "otherFinancial", "householdsOther", "nonFinancialCorp", "restOfWorld"]))
            + metric(`${selected.short}`, `${decimalFormatter.format(selected.value / total * 100)}%`, t `quota sul totale`)
            // Eurostat pubblica le sei controparti, non un aggregato interno/estero: la somma delle
            // cinque italiane la fa il portale, ed è la cifra che il lettore riporterà per prima.
            + metric(t `Detenuto in Italia`, `${decimalFormatter.format(domesticShare)}%`, t `somma delle cinque componenti italiane, calcolo del portale; il resto è in mano a investitori esteri`),
        boundary: t `La scomposizione per detentore è disponibile solo dal ${data.coverage.compositionStartYear}: Eurostat non la pubblica per gli anni precedenti, mentre lo stock totale parte dal ${data.coverage.startYear}. La classificazione segue la residenza del proprietario finale dichiarata a Eurostat, non chi ha collocato il titolo sul mercato. Banca d’Italia è qui separata dalle altre banche perché i suoi acquisti rispondono alla politica monetaria comune, non a una scelta di investimento.`,
        source: debtDatasetSources(items)
    };
}
function renderDebtMaturityScene() {
    const data = state.debt;
    const rows = debtCompositionRows(data.maturity, ["upTo1", "y1to5", "y5to10", "y10to30", "over30"]);
    if (!rows.length)
        return debtUnavailableScene(t `per durata all’emissione`);
    const latest = rows.at(-1);
    const selection = debtSelection("maturity", { year: String(latest.year), slice: "upTo1" });
    const row = rows.find(item => item.year === Number(selection.year)) ?? latest;
    const factor = inflationFactor(row.year);
    const items = [
        { key: "upTo1", sourceId: "maturityUpTo1", short: t `Fino a 1 anno`, label: t `Emesso con durata originaria non superiore a un anno: BOT e altri strumenti a breve. Nella classificazione europea è la definizione di “debito a breve termine”.`, value: row.upTo1 * factor },
        { key: "y1to5", sourceId: "maturity1to5", short: t `1-5 anni`, label: t `Emesso con durata originaria tra 1 e 5 anni.`, value: row.y1to5 * factor },
        { key: "y5to10", sourceId: "maturity5to10", short: t `5-10 anni`, label: t `Emesso con durata originaria tra 5 e 10 anni: la classe in cui rientra il BTP decennale, il titolo di riferimento del debito italiano.`, value: row.y5to10 * factor },
        { key: "y10to30", sourceId: "maturity10to30", short: t `10-30 anni`, label: t `Emesso con durata originaria tra 10 e 30 anni.`, value: row.y10to30 * factor },
        { key: "over30", sourceId: "maturityOver30", short: t `Oltre 30 anni`, label: t `Emesso con durata originaria superiore a 30 anni: la parte più lontana nel tempo al momento dell’emissione.`, value: row.over30 * factor }
    ];
    const total = items.reduce((sum, item) => sum + item.value, 0);
    const selected = items.find(item => item.key === selection.slice) ?? items[0];
    const shortTermShare = items[0].value / total * 100;
    // La terza tessera ripeteva la seconda finché la voce scelta era "Fino a 1 anno", cioè
    // all'apertura: qui porta invece il confronto con il primo anno pubblicato, che è la sola
    // notizia contenuta in una serie di sei anni.
    const firstRow = rows[0];
    const shareIn = (source, key) => source[key] / ["upTo1", "y1to5", "y5to10", "y10to30", "over30"].reduce((sum, field) => sum + source[field], 0) * 100;
    const shortTermThen = firstRow.year === row.year ? null : shareIn(firstRow, "upTo1");
    return {
        controls: controlSelect("year", t `Anno`, [...rows].reverse().map(item => item.year), row.year),
        stage: categoryBarStage(items, selected, t `Durata all’emissione del debito`),
        mount: stage => mountCategoryBars(stage, items, selected.key, key => {
            selection.slice = key;
            renderDebtExplorer();
        }),
        readout: metric(`${row.year}`, formatCompactMoney(total), t `stock totale nella scomposizione per durata all’emissione, ${pensionValueModeNote()}` + debtProvisionalNote(row, ["upTo1", "y1to5", "y5to10", "y10to30", "over30"]))
            + metric(`${selected.short}`, `${decimalFormatter.format(selected.value / total * 100)}%`, t `quota sul totale`)
            + metric(t `Debito a breve termine`, `${decimalFormatter.format(shortTermShare)}%`, shortTermThen === null
                ? t `emesso con durata originaria entro l’anno; è il primo anno pubblicato`
                : t `emesso con durata originaria entro l’anno; era ${decimalFormatter.format(shortTermThen)}% nel ${firstRow.year} (calcolo del portale)`),
        // Due paragrafi invece di un muro di nove righe sul telefono, e senza la prima frase:
        // l'occhiello sopra il grafico dice già che è la durata all'emissione.
        boundary: t `Un BTP trentennale emesso anni fa resta in “oltre 30 anni” anche quando manca poco al rimborso. Questa scheda non dice quindi quanto debito va rifinanziato nei prossimi dodici mesi: quella è la vita media residua, una misura diversa che questa serie non contiene.`
            + "\n\n"
            + t `Una quota più alta a breve termine espone a rifinanziamenti più frequenti, non necessariamente a un costo maggiore: il tasso pagato dipende dalle condizioni di mercato al momento dell’emissione.`,
        source: debtDatasetSources(items)
    };
}
export const debtPlaygroundCtl = mountPlayground({
    deckAttr: "debt-scene-id",
    urlParam: "scene",
    deckScenes: debtScenes,
    sceneField: "debtSceneId",
    selectionsField: "debtSelections",
    renderers: {
        stock: renderDebtStockScene,
        instruments: renderDebtInstrumentScene,
        holders: renderDebtHolderScene,
        maturity: renderDebtMaturityScene
    },
    elementsFor: () => ({
        deck: elements.debtDeck,
        number: elements.debtPlaygroundNumber, title: elements.debtPlaygroundTitle, lead: elements.debtPlaygroundLead,
        controls: elements.debtPlaygroundControls, stage: elements.debtPlaygroundStage, readout: elements.debtPlaygroundReadout,
        boundary: elements.debtPlaygroundBoundary, source: elements.debtPlaygroundSource, playground: elements.debtPlayground
    }),
    guard: () => !!state.debt,
    onControlChange: (sceneId, key, selection) => {
        if (key === "year")
            delete selection.slice;
        if (sceneId === "stock" && key === "unit")
            delete selection.focus;
    }
});
// La domanda del titolo ("quanto debito?") ha la sua risposta nella prima frase della
// sezione: senza, il primo numero grande della pagina è quello degli interessi e un lettore
// che scorre legge 104,8 mld € come se fosse il debito. Lo scrive il codice dai dati, non
// l'HTML, così non resta indietro quando Eurostat pubblica un anno nuovo.
function renderDebtIntroAnswer() {
    if (!elements.debtIntroAnswer || !state.debt)
        return;
    const row = [...state.debt.stock].reverse().find(item => Number.isFinite(item.euro) && Number.isFinite(item.gdpShare));
    const factor = row ? (state.valueMode === "real" ? realFactor(row.year) : 1) : null;
    elements.debtIntroAnswer.textContent = row && factor != null
        ? t `A fine ${row.year} il debito pubblico italiano vale ${formatCompactMoney(row.euro * factor)}, ${numberArticle(row.gdpShare)}${decimalFormatter.format(row.gdpShare)}% del PIL.`
        : "";
}
export function renderDebtExplorer() {
    renderDebtIntroAnswer();
    debtPlaygroundCtl.render();
    // L'HTML spedisce mazzo e pannello già scritti, con la prima domanda e la riga di attesa:
    // finché debt.json non arriva al posto del cuore della pagina c'era un rettangolo bianco
    // alto 450px, e per chi non esegue JavaScript le quattro domande non esistevano.
    if (!state.debt)
        return;
    elements.debtDeck?.removeAttribute("aria-busy");
    elements.debtPlayground?.removeAttribute("aria-busy");
}
