// English translations of Italian app and catalogue strings.
// Tabella di sola lettura testo italiano → testo inglese: le chiavi sono i testi t`…`.
export const EN: Readonly<Record<string, string>> = {
  "Chi ha un reddito {0} rappresenta {1} di tutti i contribuenti e contribuisce al {2} dell’IRPEF totale dichiarata.":
    "People with income {0} make up {1} of all taxpayers and contribute {2} of total declared IRPEF.",
  "Contribuenti e IRPEF per fascia di reddito, {0}": "Taxpayers and IRPEF by income band, {0}",
  "Anno d’imposta {0} · Dichiarazioni {1}": "Tax year {0} · Returns filed in {1}",
  "Totali MEF: {0}\u00a0milioni di contribuenti · {1}\u00a0miliardi di euro di IRPEF netta dichiarata.":
    "MEF totals: {0}\u00a0million taxpayers · {1}\u00a0billion euros of declared net IRPEF.",
  "% di tutti i contribuenti": "% of all taxpayers",
  "% dell’IRPEF totale": "% of total IRPEF",
  "Calcolo del portale con i prezzi al consumo ISTAT.": "Portal calculation using ISTAT consumer prices.",
  "Per gli anni successivi manca ancora l’indice annuo.": "The annual index is not yet available for later years.",
  "Indice dei prezzi per confrontare il patrimonio al netto dell’inflazione: calcolo del portale":
    "Price index for an inflation-adjusted wealth comparison: portal calculation",
  "Totale dei contribuenti": "Total taxpayers",
  "Il confronto corretto per l’inflazione non è disponibile: manca un indice dei prezzi per gli anni del patrimonio.":
    "The inflation-adjusted comparison is unavailable: there is no price index for the wealth years.",
  "Corretto per l’inflazione, il confronto arriva al {0}: da {1}\u00a0euro nel {2} a {3}\u00a0euro nel {4}, tutti espressi in euro del {5}.":
    "The inflation-adjusted comparison runs to {0}: from {1}\u00a0euros in {2} to {3}\u00a0euros in {4}, all in {5}\u00a0euros.",
  "Calcolo del portale: patrimonio dell’anno × indice dei prezzi del {0} ÷ indice dell’anno. Usiamo l’indice medio annuo dei prezzi al consumo ISTAT. Serve a confrontare il potere d’acquisto; non misura l’andamento dei prezzi delle case. Il patrimonio è quello di fine anno.":
    "Portal calculation: wealth in the year × the {0} price index ÷ the index for that year. We use ISTAT’s annual average consumer price index to compare purchasing power; it does not measure house price changes. Wealth is measured at year end.",
  "Euro dell’anno": "Current euros",
  "Euro del {0}": "{0}\u00a0euros",
  "Indice annuo dei prezzi non disponibile per questo anno.": "Annual price index unavailable for this year.",

  "Differenza complessiva: {0}\u00a0miliardi di euro.": "Overall difference: {0}\u00a0billion euros.",
  "Entrate previste e riscosse, {0}": "Forecast and collected revenue, {0}",
  "Previsto definitivo": "Final forecast",
  "Ogni barra parte da zero: a sinistra gli incassi in meno rispetto al previsto, a destra quelli in più.":
    "Each bar starts at zero: revenue below the forecast goes left, revenue above it goes right.",

  "{0} contribuenti sono compresi nel totale, ma non possiamo distribuirli con precisione fra le fasce. È la differenza calcolata dal portale fra il totale ufficiale e i conteggi pubblicati, non una sesta fascia di reddito.":
    "The total includes {0} taxpayers whom we cannot allocate precisely to the bands. This is the difference calculated by the portal between the official total and the published counts, not a sixth income band.",
  "Le barre mostrano i conteggi pubblicati. Per una piccola parte dei contribuenti non conosciamo la fascia precisa: il totale li comprende. Apri una fascia per vedere i limiti possibili.":
    "The bars show the published counts. For a small number of taxpayers the exact band is unknown; the total includes them. Open a band to see its possible range.",

  "La soglia per la famiglia non è disponibile per questa indagine.": "The household threshold is unavailable for this survey.",
  "Per due adulti con due figli sotto i 14 anni: {0} l’anno per tutta la famiglia.":
    "For two adults with two children under 14: {0} a year for the whole household.",
  "Persone a rischio di povertà in Italia, {0}": "People at risk of poverty in Italy, {0}",
  "Hanno un reddito sotto la soglia del proprio paese. Il confronto con l’UE usa la stessa indagine.":
    "Their income is below their country’s threshold. The EU comparison uses the same survey.",
  "Quante persone sono sotto la soglia? {0}": "How many people are below the threshold? {0}",
  "Per una persona sola: {0} l’anno.": "For a person living alone: {0} a year.",
  "Soglie italiane sui redditi {0}, indagine {1}": "Italian thresholds for {0} incomes, {1} survey",

  "Rapporto non calcolabile su una previsione non positiva.": "The ratio cannot be calculated when the forecast is zero or negative.",
  "Previsione definitiva: {0}\u00a0miliardi.": "Final forecast: {0}\u00a0billion.",
  "Il rapporto della fascia non è calcolabile perché il reddito totale non è positivo.":
    "The ratio for this band cannot be calculated because total income is zero or negative.",
  "Rapporto non calcolabile": "Ratio cannot be calculated",
  "Il totale dei costi della sanità regionale, seguito dalle voci che lo compongono.":
    "Total regional healthcare costs, followed by the items that make them up.",

  "Variazione rispetto all’anno di confronto ({0})": "Change from the comparison year ({0})",
  "Posizione fra Comuni della stessa fascia di popolazione (percentile)": "Position among municipalities in the same population band (percentile)",

  " La serie storica riporta {0} per lo stesso anno: è una pubblicazione Eurostat distinta da questa composizione.":
    " The historical series reports {0} for the same year: it is a separate Eurostat publication from this breakdown.",
  "Caso Eurostat, {0}: una persona single senza figli con il 100% del salario medio, nel modello fiscale con cui la Commissione europea confronta i paesi. Il portale riporta questi importi a 100 euro per mostrare le quote.":
    "Eurostat case, {0}: a single person with no children earning 100% of the average wage, in the tax model used by the European Commission to compare countries. The site scales these amounts to 100 euros to show the shares.",
  "Dato provvisorio secondo Eurostat: {0}.": "Provisional data according to Eurostat: {0}.",
  "Il confronto non è disponibile: manca una variazione per questo periodo.": "The comparison is unavailable: one change is missing for this period.",
  "Reddito del quinto più ricco rispetto al più povero in Italia, {0}": "Income of the richest fifth relative to the poorest fifth in Italy, {0}",
  "Reddito del quinto più ricco rispetto al più povero, {0}": "Income of the richest fifth relative to the poorest fifth, {0}",
  "Dall’indagine {0} a quella {1} il rapporto fra i due quinti è sceso da {2} a {3}.":
    "From the {0} survey to the {1} survey, the ratio between the two fifths fell from {2} to {3}.",
  "Dall’indagine {0} a quella {1} il rapporto fra i due quinti è salito da {2} a {3}.":
    "From the {0} survey to the {1} survey, the ratio between the two fifths rose from {2} to {3}.",
  "Dall’indagine {0} a quella {1} il rapporto fra i due quinti è rimasto a {2}.":
    "From the {0} survey to the {1} survey, the ratio between the two fifths stayed at {2}.",
  "Le fasce senza un reddito totale positivo non hanno un rapporto calcolabile e non compaiono nel grafico. I valori pubblicati restano nella tabella.":
    "Bands without positive total income have no calculable ratio and are omitted from the chart. Published values remain in the table.",
  "{0}% delle famiglie": "{0}% of households",
  "Soglia del 10% più ricco, {0}": "Threshold for the richest 10%, {0}",
  "Da questa cifra in su c’è il 10% delle famiglie con il patrimonio netto più alto. La prima soglia separa il 20% con il patrimonio più basso.":
    "At and above this amount are the 10% of households with the highest net wealth. The first threshold separates the 20% with the lowest wealth.",
  "Sotto la soglia del 20% la Banca d’Italia non pubblica altre soglie: non si può dire di più. Un patrimonio negativo, con debiti più grandi dei beni, sta qui.":
    "Below the 20% threshold, Banca d’Italia publishes no further thresholds: we cannot be more precise. Negative wealth, with debts exceeding assets, belongs here.",
  "Sopra la soglia del 90% la Banca d’Italia non pubblica altre soglie: non si può dire di più.":
    "Above the 90% threshold, Banca d’Italia publishes no further thresholds: we cannot be more precise.",
  "Media non disponibile": "Mean unavailable",
  "Confronto precedente non disponibile": "Previous comparison unavailable",
  "Variazione non disponibile": "Change unavailable",
  "Quota non disponibile": "Share unavailable",
  "Data non disponibile": "Date unavailable",
  "Spesa per pensioni in Italia, {0}, milioni di euro (Eurostat, ESSPROS). (p): dato provvisorio. Le ultime due righe sono calcoli del portale.":
    "Pension spending in Italy, {0}, million euros (Eurostat, ESSPROS). (p): provisional. The last two rows are portal calculations.",
  "Non pubblicato": "Not published",
  "Importi pubblicati da Eurostat.": "Amounts published by Eurostat.",
  "definizione diversa da quella europea": "definition differs from the European one",
  "dato stimato": "estimated figure",
  "dato provvisorio": "provisional figure",
  "Anticipo per motivi di lavoro": "Early retirement for labour-market reasons",
  "Anticipo per capacità lavorativa ridotta": "Early retirement for reduced work capacity",
  "Dato non disponibile: {0}.": "Data unavailable: {0}.",
  "Note Eurostat: {0}.": "Eurostat notes: {0}.",
  "Le {0} categorie disponibili sommano il totale.": "The {0} available categories add up to the total.",
  "Contribuenti per fascia di reddito complessivo, {0}, persone nei conteggi pubblicati": "Taxpayers by total-income band, {0}, people in published counts",
  "{0} contribuenti": "{0} taxpayers",
  "Quota della fascia: {0}.": "Share of the band: {0}.",
  "Totale nella fascia: {0} contribuenti. Quota possibile: {1}.": "Total in the band: {0} taxpayers. Possible share: {1}.",
  "Conteggi pubblicati": "Published counts",
  "Totale possibile": "Possible total",
  "Contribuenti per fascia di reddito complessivo, anno d’imposta {0} (MEF). Fasce, quote e limiti possibili: calcoli del portale. I conteggi pubblicati escludono {1} contribuenti nelle celle nascoste; il totale ufficiale li comprende.":
    "Taxpayers by total-income band, tax year {0} (Ministry of Economy and Finance). Bands, shares and possible bounds: calculated by this site. Published counts exclude {1} taxpayers in suppressed cells; the official total includes them.",

  "Anno del reddito": "Income year",
  "Anno d’indagine": "Survey year",
  "Costo del paniere (€)": "Basket cost (€)",
  "Patrimonio netto per famiglia (€)": "Net wealth per household (€)",
  "Euro per 100 € accertati": "Euros per €100 assessed",
  "Reddito imponibile totale": "Total taxable income",
  "Parte tassata al {0}": "Part taxed at {0}",
  "Reddito imponibile (€)": "Taxable income (€)",
  "Pensioni anticipate": "Anticipated old-age pensions",
  "Pensioni parziali": "Partial pensions",

  "La differenza fra il totale e la somma degli importi pubblicati è {0}.": "The difference between the total and the sum of the published amounts is {0}.",
  "Spesa totale per pensioni, {0}": "Total pension spending, {0}",
  "Somma e differenza sono calcoli del portale.": "The sum and difference are portal calculations.",

  "100% · {0}": "100% · {0}",

  "Somma degli importi pubblicati (calcolo del portale)": "Sum of published amounts (portal calculation)",
  "Differenza dal totale (calcolo del portale)": "Difference from the total (portal calculation)",

  "Le imposte delle cinque fasce sommano il totale ufficiale MEF.": "Tax across the five bands adds up to the official MEF total.",
  "Le imposte delle cinque fasce sommano {0} euro {1} del totale ufficiale: gli importi MEF sono arrotondati alle migliaia. Le quote usano il totale ufficiale, senza correzioni.":
    "Tax across the five bands adds up to {0} euros {1} than the official total: MEF amounts are rounded to thousands. Shares use the official total, without adjustments.",

  "Altre missioni, differenza dal totale": "Other missions, difference from the total",
  "Il resto è la differenza dal totale autorizzato: calcolo del portale.":
    "The remainder is the difference from total authorised spending: a calculation by this site.",
  "Altre imposte, differenza dal totale tributario": "Other taxes, difference from the tax revenue total",
  "Altre entrate, escluse le imposte": "Other revenue, excluding taxes",
  "Entrate oltre le spese autorizzate": "Revenue exceeding authorised spending",
  "Da finanziare, calcolo del portale": "To be financed, calculated by this site",
  "Totale delle spese autorizzate": "Total authorised spending",
  "Totale delle entrate previste": "Total expected revenue",
  "Totale dei detentori": "Total held by all groups",
  "Totale per forma del debito": "Total by debt instrument",
  "Totale per durata all’emissione": "Total by original maturity",
  "Quote sul totale ufficiale della composizione: calcolo del portale. Dati {0} provvisori (Eurostat).":
    "Shares of the official composition total: calculated by this site. Provisional {0} data (Eurostat).",
  "Quote sul totale ufficiale della composizione: calcolo del portale.": "Shares of the official composition total: calculated by this site.",
  "Tutte le persone fra 15 e 64 anni": "All people aged 15 to 64",
  "100 persone": "100 people",
  "Il totale viene prima delle imposte che lo compongono. Tocca una voce per vedere quanto porta allo Stato e come sta cambiando.":
    "The total comes before the taxes that make it up. Tap an item to see how much it brings in and how it is changing.",
  "Totale entrate tributarie": "Total tax revenue",
  "Totale spese finali": "Total final expenditure",
  "Totale costi regionali": "Total regional costs",
  "Quota del totale (%)": "Share of the total (%)",
  "Importo (euro)": "Amount (euros)",
  "Quote e differenza dal totale sono calcoli del portale. Gli importi mostrati sono arrotondati. Tocca una voce per leggerne il dettaglio.":
    "Shares and the difference from the total are portal calculations. Displayed amounts are rounded. Tap an item to read its details.",
  "Le voci sono mostrate come confronto: non formano una composizione positiva del totale. Gli importi mostrati sono arrotondati.":
    "The items are shown as a comparison: they do not form a positive composition of the total. Displayed amounts are rounded.",
  "Totale e componenti": "Total and components",
  "Totale e confronto per voce": "Total and comparison by item",
  "Il solo Stato centrale autorizza {0} per interessi e altri oneri finanziari nel {1}: è una previsione definitiva, non un pagamento. Eurostat conta invece tutti gli enti pubblici, con regole diverse: le due cifre non si sottraggono.":
    "The central State alone authorises {0} for interest and other financial charges in {1}: a final appropriation, not a payment. Eurostat covers all public bodies, using different rules: the two figures cannot be subtracted.",
  "Il massimo è nel {0}: {1}.": "The peak was in {0}: {1}.",

  "I beneficiari ricevono almeno una pensione al 31 dicembre, anche all’estero: ogni persona conta una volta. Gli occupati hanno da 15 a 64 anni e sono la media dei quattro trimestri. Chi lavora e prende una pensione può comparire in entrambi; oltre i 64 anni può essere fra i beneficiari, ma non fra gli occupati. Il totale UE non è usato come riferimento: può contare due volte chi riceve pensioni da due paesi.":
    "Beneficiaries receive at least one pension on 31 December, including abroad: each person counts once. Employed people are aged 15 to 64, averaged across the four quarters. Someone who works and receives a pension can count in both groups; over-64s can count as beneficiaries, but not as employed here. We do not use the EU total: it can count people receiving pensions from two countries twice.",

  "Alcuni dettagli non sono disponibili perché il file MEF contiene importi mancanti. I totali pubblicati restano disponibili; le lacune sono indicate nel file del portale e non valgono zero.":
    "Some breakdowns are unavailable because the MEF file has missing amounts. Published totals remain available; gaps are marked in the portal’s file and are not zero.",
  "Dettaglio non disponibile: il file MEF contiene importi mancanti. Il totale della voce resta quello pubblicato.":
    "Breakdown unavailable: the MEF file has missing amounts. The published total for this item is unchanged.",
  "Scarica tutti i valori della tabella (CSV)": "Download all table values (CSV)",
  "Italia, indice T1 2008 = 100": "Italy, Q1 2008 = 100 index",
  "UE-27, indice T1 2008 = 100": "EU-27, Q1 2008 = 100 index",
  "Codice paese": "Country code",
  "Dal trimestre": "From quarter",
  "Al trimestre": "To quarter",
  "Variazione (%)": "Change (%)",
  "Durata (mesi)": "Duration (months)",
  "In carica (1 = sì, 0 = no)": "In office (1 = yes, 0 = no)",
  "Italia (%)": "Italy (%)",
  "UE-27 (%)": "EU-27 (%)",
  "Italia meno UE-27 (punti percentuali)": "Italy minus EU-27 (percentage points)",
  "Codice tipologia": "Tax type code",
  "Tipologia (nome ufficiale)": "Tax type (official name)",
  "Previsto definitivo (EUR)": "Final forecast (EUR)",
  "Riscosso (EUR)": "Collected (EUR)",
  "Riscosso meno previsto (EUR)": "Collected minus forecast (EUR)",

  "Nel {0} il solo bilancio dello Stato autorizza {1} per interessi e altri oneri finanziari e {2} per scuola e università: {3} per la missione «Istruzione scolastica» (022) e {4} per «Istruzione universitaria e formazione post-universitaria» (023).":
    "In {0} the State budget alone authorises {1} for interest and other financial charges and {2} for schools and universities: {3} for the spending area “Istruzione scolastica” (022) and {4} for “Istruzione universitaria e formazione post-universitaria” (023).",
  "Il confronto fra interessi e istruzione non è disponibile: mancano dati dello stesso anno nel rendiconto dello Stato.":
    "The comparison between interest and education is unavailable: the State final accounts lack figures for the same year.",
  "Dati {0} provvisori (Eurostat).": "Provisional {0} data (Eurostat).",
  "Dati {0} (Eurostat).": "{0} data (Eurostat).",
  "E da dove arrivano i {0} miliardi?": "And where does the €{0}bn come from?",
  "Le somme autorizzate per gli interessi a chi ha prestato soldi allo Stato comprando BTP, BOT e altri titoli.":
    "The amounts authorised for interest to those who have lent money to the State by buying BTP, BOT and other government bonds.",
  "Saldo netto da finanziare, previsioni definitive del rendiconto. Grafico e frase in cima in euro dell’anno, come pubblicati.":
    "Net balance to be financed, final forecasts of the final accounts. Chart and sentence above in euros of each year, as published.",
  "Saldo netto da finanziare, previsioni definitive del rendiconto. Grafico in euro del {0}, rivalutazione del portale con l’indice ISTAT dei prezzi. La frase in cima resta in euro dell’anno, come pubblicati.":
    "Net balance to be financed, final forecasts of the final accounts. Chart in euros at {0} prices, revalued by the portal with the ISTAT price index. The sentence above stays in euros of each year, as published.",
  "Il debito è quello di tutte le amministrazioni pubbliche a fine anno, senza contare due volte i debiti fra un ente e l’altro (in gergo, debito di Maastricht): la stessa misura di Eurostat usata in tutto il sito. La pagina Debito pubblico mostra gli interessi maturati in un anno da tutte le amministrazioni pubbliche (Eurostat) e, separatamente, quelli autorizzati dal bilancio dello Stato (BDAP).":
    "Debt is that of all general government at year-end, without counting debts between public bodies twice (in jargon, Maastricht debt): the same Eurostat measure used throughout the site. The Public debt page shows annual interest accrued by all general government (Eurostat) and, separately, interest authorised by the State budget (BDAP).",
  "I conti": "The accounts",
  "Previsto e speso": "Planned vs spent",
  "Le mie tasse": "My taxes",
  Pensioni: "Pensions",
  "Debito pubblico": "Public debt",
  Ricchezza: "Wealth",
  Europa: "Europe",
  "Come siamo messi, torna all’inizio": "Come siamo messi, back to the top",
  "Come siamo messi, torna alla home": "Come siamo messi, back to the home page",
  "Navigazione principale": "Main navigation",
  "Fonte:": "Source:",
  "Apri il menu": "Open the menu",
  "Banca dati Eurostat": "Eurostat database",
  "Conti distributivi Banca d’Italia": "Banca d’Italia distributional accounts",
  "API ufficiali BDAP": "Official BDAP APIs",
  "Fonti dei dati": "Data sources",
  pagina: "page",
  pagine: "pages",
  "Atlante dei sistemi": "Atlas of the systems",
  "Che cosa misurano i dati": "What the data measure",
  "Non dichiarata": "Not stated",
  "{0}{1}\u00a0mld\u00a0€": "{0}€{1}bn",
  "n.d.": "n/a",
  Dati: "Data",
  "serie non disponibile": "series not available",
  "euro rivalutati a oggi ({0}), corretti per l’inflazione": "euros revalued to today’s value ({0}), adjusted for inflation",
  "euro come pubblicati dal MEF, senza rivalutazione": "euros as published by the MEF, not revalued",
  "Entrate previste": "Expected revenue",
  "Spese autorizzate": "Authorised spending",
  "{0} rispetto al {1}": "{0} vs {1}",
  "Da finanziare": "To be financed",
  Avanzo: "Surplus",
  "Entrate tributarie": "Tax revenue",
  "Altre entrate": "Other revenue",
  "Spesa corrente": "Current spending",
  "Spesa in conto capitale": "Capital spending",
  "Conto dello Stato": "State account",
  "Rendiconto {0}": "Final accounts {0}",
  "← Torna alle categorie": "← Back to categories",
  "× Chiudi dettaglio": "× Close detail",
  "Importi rivalutati a euro {0}.": "Amounts revalued to {0}\u00a0euros.",
  "Nel {0}, {1} di entrate finali e {2} da finanziare coprono {3} di spese finali.":
    "In {0}, {1} of final revenue and {2} to be financed cover {3} of final spending.",
  "al netto dell’inflazione": "net of inflation",
  "Imposte e tasse che finanziano la parte più grande del conto dello Stato.": "Taxes and duties that fund the largest share of the State account.",
  "Entrate non tributarie, recuperi, rimborsi, contributi e proventi del patrimonio pubblico.":
    "Non-tax revenue, recoveries, refunds, contributions and income from public assets.",
  "È la distanza tra entrate finali e spese finali. Indica quanto del conto non è coperto dalle entrate dell’anno.":
    "It’s the gap between final revenue and final spending. It shows how much of the account isn’t covered by the year’s revenue.",
  "La gestione ordinaria dello Stato: stipendi e funzionamento della macchina pubblica, interventi economici e sociali, spese comuni a più amministrazioni e interessi sul debito.":
    "The State’s day-to-day running: salaries and running the public administration, economic and social measures, spending shared across several bodies, and interest on the debt.",
  "Risorse destinate a investimenti e ad altre operazioni che incidono sul patrimonio pubblico.":
    "Resources set aside for investments and other operations that affect public assets.",
  "Il totale delle spese finali: spesa corrente più spesa in conto capitale, senza i rimborsi dei prestiti.":
    "The total of final spending: current spending plus capital spending, excluding loan repayments.",
  "La parte delle entrate finali che supera le spese finali nell’anno selezionato.":
    "The part of final revenue that exceeds final spending in the selected year.",
  "Un’altra voce": "One other item",
  "Altre {0} voci": "{0} other items",
  "Questa missione fa parte di “{0}”. Il grafico mostra solo la sua evoluzione.": "This mission is part of “{0}”. The chart shows only its trend.",
  "Questa classificazione fa parte di “{0}”. Il grafico mostra solo la sua evoluzione.":
    "This classification is part of “{0}”. The chart shows only its trend.",
  "Dentro “{0}”, questa voce è distribuita tra le missioni dello Stato.": "Within “{0}”, this item is spread across the State’s budget missions.",
  "Dentro “{0}”, questa voce è distribuita nelle classificazioni di entrata più specifiche.":
    "Within “{0}”, this item is spread across more specific revenue classifications.",
  "Andamento di {0}": "Trend of {0}",
  "Entrate finali": "Final revenue",
  "Spese finali": "Final spending",
  "rivalutato a oggi": "in today’s euros",
  "{0} · rendiconto": "{0} · final accounts",
  "Dato non disponibile": "Data not available",
  "Nessun dato per il {0}": "No data for {0}",
  "Apri i dati MEF": "Open MEF data",
  "Questo è il costo di un anno solo. Quanto debito abbiamo in tutto?": "This is the cost of a single year. How much debt do we have in total?",
  "Torna al livello precedente": "Back to the previous level",
  "Chiudi approfondimento": "Close detail view",
  "{0} nel {1} e {2} nel {3}, una variazione di {4}.": "{0} in {1} and {2} in {3}, a change of {4}.",
  "serie disponibile dal {0}; dato non disponibile per il {1}.": "series available from {0}; no data for {1}.",
  "Dentro i {0}": "Inside {0}",
  "Il confronto": "The comparison",
  raccordo: "reconciliation",
  "Sono gli importi definitivi autorizzati per l’anno, non i pagamenti effettivamente usciti.":
    "These are the final amounts authorised for the year, not the payments actually made.",
  "La riga “raccordo” la aggiungiamo noi per far quadrare il totale: non è pubblicata così dal MEF.":
    "We add the “reconciliation” row ourselves to make the total add up: it isn’t published this way by the MEF.",
  "andamento dal {0} al {1}": "trend from {0} to {1}",
  "Serie in euro {0}, corretta per l’inflazione.": "Series in {0}\u00a0euros, adjusted for inflation.",
  "{0} nel {1} e {2} nel {3}.": "{0} in {1} and {2} in {3}.",
  "nessun confronto": "no comparison",
  "dato non disponibile": "data not available",
  "previsione definitiva meno legge di bilancio": "final forecast minus budget law",
  "{0}, rendiconto": "{0}, final accounts",
  "Rispetto al {0}": "Compared to {0}",
  "Rispetto alla legge": "Compared to the budget law",
  "Entrate extra-tributarie e patrimoniali": "Non-tax and property revenue",
  "Presidenza, Parlamento e organi dello Stato": "The Presidency, Parliament and State bodies",
  "Prefetture e uffici dello Stato sul territorio": "Prefectures and local State offices",
  "Soldi a Regioni e Comuni (dentro c’è la sanità)": "Money for Regions and Municipalities (health is included)",
  "Unione europea, ambasciate e cooperazione": "The European Union, embassies and cooperation",
  "Difesa e Forze armate": "Defence and the armed forces",
  "Giustizia: tribunali e carceri": "Justice: courts and prisons",
  "Polizia e Carabinieri": "Police and Carabinieri",
  "Vigili del fuoco e Protezione civile": "Fire brigades and civil protection",
  "Agricoltura e pesca": "Agriculture and fishing",
  Energia: "Energy",
  "Incentivi e sostegni alle imprese": "Incentives and support for businesses",
  "Regole e vigilanza sui mercati": "Market rules and oversight",
  "Treni, autobus e strade": "Trains, buses and roads",
  "Opere pubbliche e infrastrutture": "Public works and infrastructure",
  "Poste, editoria e banda larga": "Post, publishing and broadband",
  "Export e imprese italiane all’estero": "Exports and Italian businesses abroad",
  "Ricerca e innovazione": "Research and innovation",
  "Ambiente e difesa del territorio": "Environment and land protection",
  "Casa e riqualificazione delle città": "Housing and urban renewal",
  "Sanità gestita direttamente dallo Stato": "Health services run directly by the State",
  "Cultura, musei e spettacolo": "Culture, museums and the performing arts",
  Scuola: "Schools",
  "Università e diritto allo studio": "Universities and student support",
  "Assegno unico, povertà e disabilità": "Universal child benefit, poverty and disability",
  "Pensioni: i trasferimenti dello Stato all’INPS": "Pensions: State transfers to INPS",
  "Lavoro: cassa integrazione e disoccupazione": "Jobs: short-time work and unemployment benefits",
  "Immigrazione e accoglienza": "Immigration and reception",
  "Fondi per il Sud e le aree in ritardo": "Funds for the South and lagging areas",
  "Fisco, rimborsi d’imposta e macchina finanziaria": "Tax administration, tax refunds and public finance operations",
  "Giovani e sport": "Youth and sport",
  Turismo: "Tourism",
  "Funzionamento dei ministeri": "Running the ministries",
  "Fondi ancora da assegnare": "Funds not yet allocated",
  "Interessi sul debito pubblico": "Interest on the public debt",
  "Il funzionamento delle istituzioni: Parlamento, Presidenza della Repubblica, Corte costituzionale, Presidenza del Consiglio.":
    "The running of the institutions: Parliament, the Presidency of the Republic, the Constitutional Court, the Presidency of the Council of Ministers.",
  "La presenza dello Stato sul territorio: prefetture e uffici territoriali del Governo.":
    "The State’s presence across the country: prefectures and local government offices.",
  "I soldi che lo Stato gira a Regioni e Comuni. Qui dentro c’è soprattutto il finanziamento della sanità regionale (ospedali, medici di famiglia, farmaci), più i fondi per i servizi dei Comuni.":
    "The money the State passes on to Regions and Municipalities. This is mostly funding for regional health services (hospitals, family doctors, medicines), plus funds for Municipal services.",
  "Il contributo dell’Italia al bilancio dell’Unione europea, le ambasciate e i consolati, la cooperazione allo sviluppo.":
    "Italy’s contribution to the European Union budget, embassies and consulates, development cooperation.",
  "Gli stipendi dei militari, i mezzi e le missioni delle Forze armate.": "The pay of service members, and the equipment and operations of the armed forces.",
  "Tribunali e processi: stipendi di giudici e personale, funzionamento delle carceri.":
    "Courts and trials: the pay of judges and staff, and the running of prisons.",
  "Polizia e Carabinieri: stipendi, volanti, commissariati, sicurezza nelle città.":
    "Police and Carabinieri: pay, patrol cars, police stations, safety in the cities.",
  "Vigili del fuoco e Protezione civile: soccorsi, emergenze, terremoti e alluvioni.":
    "Firefighters and Civil Protection: rescue services, emergencies, earthquakes and floods.",
  "Sostegni all’agricoltura e alla pesca, controlli sulla qualità del cibo.": "Support for farming and fishing, and checks on food quality.",
  "Politiche per l’energia: sicurezza degli approvvigionamenti e transizione energetica.": "Energy policy: security of supply and the energy transition.",
  "Incentivi alle imprese: crediti d’imposta, fondi di garanzia per i prestiti, sostegni a settori in crisi o strategici.":
    "Incentives for businesses: tax credits, loan guarantee funds, support for sectors in crisis or considered strategic.",
  "La regolazione dei mercati: tutela dei consumatori e vigilanza sulla concorrenza.": "Market regulation: consumer protection and competition oversight.",
  "Treni, autobus e strade: i contratti con le ferrovie, il fondo per il trasporto pubblico locale, la sicurezza stradale.":
    "Trains, buses and roads: contracts with the railways, the fund for local public transport, road safety.",
  "Opere pubbliche: cantieri di strade, dighe, edilizia pubblica e caserme.": "Public works: road and dam construction, public buildings and barracks.",
  "Poste e comunicazioni: contributi all’editoria, banda larga, servizi postali.":
    "Postal services and communications: support for publishing, broadband, postal services.",
  "Il sostegno alle esportazioni e alle imprese italiane all’estero.": "Support for exports and for Italian businesses abroad.",
  "La ricerca: enti come il CNR, progetti scientifici e tecnologici.":
    "Research: bodies such as the CNR (National Research Council), scientific and technological projects.",
  "L’ambiente: parchi nazionali, difesa del suolo, lotta al dissesto idrogeologico.":
    "The environment: national parks, soil protection, the fight against hydrogeological instability.",
  "Le politiche per la casa e la riqualificazione delle città.": "Housing policy and urban regeneration.",
  "La quota di sanità gestita direttamente dallo Stato: è piccola perché quasi tutta la sanità passa dai trasferimenti alle Regioni (la voce “Soldi a Regioni e Comuni”).":
    "The share of health services run directly by the State: it is small because almost all health spending goes through the transfers to the Regions (the “Money for Regions and Municipalities” item).",
  "Musei, siti archeologici, biblioteche, cinema e spettacolo dal vivo.": "Museums, archaeological sites, libraries, cinema and live performance.",
  "La scuola: gli stipendi di maestri e professori, il funzionamento degli istituti, il sostegno agli alunni con disabilità.":
    "Schools: the pay of teachers, the running of schools, support for pupils with disabilities.",
  "L’università: il fondo di finanziamento degli atenei, le borse di studio, il diritto allo studio.":
    "Universities: the funding for higher education institutions, scholarships, support for the right to study.",
  "I sostegni alle persone: assegno unico per i figli, misure contro la povertà come l’assegno di inclusione, sostegni per la disabilità e la non autosufficienza.":
    "Support for people: the universal child benefit, anti-poverty measures such as the inclusion allowance, support for disability and long-term care needs.",
  "I trasferimenti dello Stato all’INPS: coprono la parte di pensioni e assegni sociali che i contributi dei lavoratori non bastano a pagare.":
    "State transfers to INPS: these cover the part of pensions and welfare payments that workers' contributions aren’t enough to pay for.",
  "Il lavoro: cassa integrazione e NASpI (la disoccupazione), incentivi alle assunzioni, formazione.":
    "Jobs: short-time work schemes and NASpI (unemployment benefit), hiring incentives, training.",
  "L’accoglienza dei migranti e la gestione delle domande di asilo.": "The reception of migrants and the handling of asylum applications.",
  "I fondi per ridurre il divario tra Nord e Sud: coesione territoriale e investimenti nelle aree in ritardo.":
    "Funds to reduce the gap between North and South: territorial cohesion and investment in lagging areas.",
  "La macchina fiscale e finanziaria dello Stato: Agenzia delle Entrate e riscossione, rimborsi d’imposta ai contribuenti, gestione delle partecipazioni pubbliche.":
    "The State’s tax and finance machinery: the Revenue Agency and tax collection, tax refunds to taxpayers, management of State shareholdings.",
  "Politiche per i giovani e per lo sport: impianti sportivi, servizio civile.": "Youth and sport policy: sports facilities, civilian service.",
  "La promozione del turismo.": "The promotion of tourism.",
  "Il funzionamento quotidiano dei ministeri: personale amministrativo, sedi, acquisti.":
    "The day-to-day running of the ministries: administrative staff, premises, purchases.",
  "Accantonamenti ancora da distribuire: per esempio i fondi messi da parte per i rinnovi dei contratti pubblici, in attesa di essere assegnati ai ministeri.":
    "Reserves not yet distributed: for example, funds set aside for public-sector contract renewals, waiting to be allocated to the ministries.",
  "Le voci più piccole del bilancio messe insieme. Dentro ci sono anche polizia e carabinieri, tribunali e università, che da sole non entrano nelle prime dodici righe. Le maggiori sono elencate sotto con il loro importo.":
    "The smallest budget items put together. They include police and carabinieri, courts and universities, which on their own do not make the top twelve lines. The largest ones are listed below with their amount.",
  "Nel rendiconto: “{0}”": "In the final accounts: “{0}”",
  "Dettagli, metodo e fonte": "Details, method and source",
  Quota: "Share",
  "Le {0} pubblicazioni stanno arrivando dal catalogo BDAP…": "The {0} publications are on their way from the BDAP catalogue…",
  "Le pubblicazioni della famiglia stanno arrivando dal catalogo BDAP…": "The family’s publications are on their way from the BDAP catalogue…",
  "Interessi sul debito": "Interest on the debt",
  "Analisi interattiva": "Interactive analysis",
  "Nell’intervallo scelto ci sono anni di previsione, non solo dati osservati.": "The selected range includes forecast years, not just observed data.",
  "{0}{1}\u00a0punti": "{0}{1}\u00a0points",
  "La quota passa da {0} a {1}. Essendo un rapporto, non cambia con la rivalutazione per l’inflazione.":
    "The share goes from {0} to {1}. Being a ratio, it doesn’t change when revalued for inflation.",
  "La percentuale misura quanto è cresciuto o calato il saldo negativo, non un guadagno.":
    "The percentage measures how much the negative balance grew or shrank, not a gain.",
  "Il valore cambia segno tra i due anni: una variazione percentuale qui non direbbe nulla.":
    "The value changes sign between the two years: a percentage change here wouldn’t mean anything.",
  "Valori già rivalutati a euro {0}: la differenza è al netto dell’inflazione.":
    "Values already revalued to {0}\u00a0euros: the difference is net of inflation.",
  "Rivalutato a oggi, il {0} vale {1}: al netto dell’inflazione la differenza è {2}{3}.":
    "In today’s euros, {0} is worth {1}: net of inflation, the difference is {2}{3}.",
  "L’indice ISTAT non copre uno dei due anni: qui il confronto resta in euro come pubblicati.":
    "The ISTAT index doesn’t cover one of the two years: here the comparison stays in euros as published.",
  "interruzione di serie": "series break",
  Previsione: "Forecast",
  "{0}: dato non disponibile": "{0}: figure not available",
  "previsione, non dato osservato": "forecast, not an observed figure",
  "Azzera il confronto": "Clear the comparison",
  "Scegli un anno · trascina da un anno all’altro per confrontarli": "Pick a year · drag from one year to another to compare them",
  "Tutte le altre voci": "All other items",
  aumentate: "increased",
  diminuite: "decreased",
  saliti: "rose",
  scesi: "fell",
  " Tra il {0} e il {1} i prezzi sono {2} del {3}% (indice ISTAT): i valori qui sotto sono già rivalutati a euro di oggi, per confrontare a parità di potere d’acquisto.":
    " Between {0} and {1} prices {2} by {3}% (ISTAT index): the values below are already in today’s euros, so the comparison is at equal purchasing power.",
  "{0} {1} di {2}. Le barre mostrano quali voci hanno spinto il cambiamento in alto o in basso.{3}":
    "{0} {1} by {2}. The bars show which items pushed the change up or down.{3}",
  "Impatto maggiore": "Biggest impact",
  "{0} sulla voce": "{0} on the item",
  "base precedente non confrontabile": "previous base not comparable",
  "Dal {0}": "Since {0}",
  "Anno precedente ({0})": "Previous year ({0})",
  'Fonte comune: Rendiconto generale dello Stato · <a href="{0}" target="_blank" rel="noreferrer">{1} ↗</a>. Valori in {2}.':
    'Common source: Rendiconto generale dello Stato · <a href="{0}" target="_blank" rel="noreferrer">{1} ↗</a>. Values in {2}.',
  "Fonte comune: Rendiconto generale dello Stato. Valori in {0}.": "Common source: Rendiconto generale dello Stato. Values in {0}.",
  "Previsto o incassato?": "Forecast or collected?",
  "Lo Stato ha speso quanto aveva previsto?": "Did the State spend what it had planned?",
  "Seguiamo i soldi dal piano di inizio anno fino ai pagamenti effettivi.":
    "We follow the money from the plan at the start of the year to the actual payments.",
  "Quali imposte?": "Which taxes?",
  "Quali imposte sostengono le entrate?": "Which taxes support revenue?",

  "Spese rigide": "Rigid spending",
  "Quali spese sono meno modificabili nel breve?": "Which spending is harder to change in the short term?",
  "Dividiamo la spesa tra ciò che è difficile toccare e ciò che si può cambiare, e proviamo uno scenario sulla carta.":
    "We split spending into what is hard to touch and what can be changed, and try a scenario on paper.",
  "Confronta periodi": "Compare periods",
  "Come si confrontano due periodi di governo?": "How do two periods of government compare?",
  "Confrontiamo i numeri di due periodi di governo, senza dare pagelle.":
    "We compare the numbers from two periods of government, without handing out report cards.",
  "Come stanno le famiglie?": "How are households doing?",
  "Come stanno famiglie, occupazione e redditi?": "How are households, employment and income doing?",
  "Reddito, occupazione e rischio di povertà arrivano da Eurostat, non da BDAP: stipendi individuali e patrimoni restano fuori.":
    "Income, employment and the risk of poverty come from Eurostat, not BDAP: individual salaries and wealth are not included.",
  "Opere pubbliche": "Public works",
  "Le opere finanziate vengono realizzate e pagate?": "Are funded public works actually built and paid for?",
  "Dal finanziamento al pagamento: seguiamo ogni opera attraverso il suo codice di progetto (CUP).":
    "From funding to payment: we follow each project through its unique project code (CUP).",
  "Il mio Comune": "My Municipality",
  "Il tuo Comune spende più o meno dei suoi pari?": "Does your Municipality spend more or less than similar ones?",
  "Confrontiamo il tuo Comune solo con Comuni di dimensioni simili.": "We compare your Municipality only with Municipalities of a similar size.",
  "Costi della sanità": "Healthcare costs",
  "Come sono composti i costi della sanità?": "What makes up healthcare costs?",

  "{0}{1}\u00a0mln\u00a0€": "{0}€{1}m",
  "{0}{1}\u00a0€": "{0}€{1}",
  "In % delle spese finali": "In % of final spending",
  "delle spese finali dello Stato": "of the State’s final spending",
  "La quota mette a rapporto due importi dello stesso anno: non cambia se scegli “Rivalutato a oggi”. E può scendere anche quando la spesa in euro sale, se il resto del bilancio cresce di più: è successo nel 2020.":
    "The share sets two amounts from the same year against each other: it doesn’t change if you choose “In today’s euros”. And it can fall even when spending in euros rises, if the rest of the budget grows more: that happened in 2020.",
  "In euro": "In euros",
  "Unità di misura del grafico: in euro o in quota {0}": "Chart unit: in euros or as a share {0}",
  "Fonte: BDAP · Ragioneria Generale dello Stato": "Source: BDAP · Ragioneria Generale dello Stato",
  "apri la pubblicazione ↗": "open the publication ↗",
  " Questa scheda resta come pubblicata, senza rivalutazione.": " This card stays as published, not revalued.",
  "passaggio successivo": "next step",
  "dato osservato": "observed data",

  "Stipendi dei dipendenti pubblici": "Public employees’ salaries",
  "Acquisti di beni e servizi": "Purchases of goods and services",
  "Imposte che lo Stato paga a sé stesso": "Taxes the State pays to itself",
  "Soldi girati a Regioni, Comuni e altri enti": "Money passed on to Regions, Municipalities and other public bodies",
  "Sussidi e trasferimenti alle famiglie": "Subsidies and transfers to households",
  "Trasferimenti alle imprese": "Transfers to businesses",
  "Trasferimenti all’estero": "Transfers abroad",
  "Contributo dell’Italia al bilancio europeo": "Italy’s contribution to the EU budget",
  "Rimborsi d’imposta ai contribuenti": "Tax refunds to taxpayers",
  "Altre spese correnti": "Other current spending",
  "Fondi non ancora assegnati (spesa corrente)": "Funds not yet allocated (current spending)",
  "Opere, immobili e terreni": "Public works, buildings and land",
  "Contributi agli investimenti di enti pubblici": "Investment grants to public bodies",
  "Contributi agli investimenti delle imprese": "Investment grants to businesses",
  "Contributi a investimenti di famiglie e no profit": "Investment grants to households and non-profits",
  "Contributi a investimenti all’estero": "Investment grants abroad",
  "Altri trasferimenti per investimenti": "Other transfers for investment",
  "Fondi non ancora assegnati (investimenti)": "Funds not yet allocated (investment)",
  "Acquisto di partecipazioni e crediti": "Purchase of equity stakes and loans",
  "Rimborso di prestiti in scadenza": "Repayment of maturing loans",
  "Imposte e tasse": "Taxes and duties",
  "Entrate non tributarie": "Non-tax revenue",
  "Vendita di beni pubblici e crediti riscossi": "Sale of public assets and collected receivables",
  "Nuovi prestiti accesi dallo Stato": "New borrowing by the State",
  "Legge di bilancio": "Budget law",
  "incassato davvero nell’anno": "actually collected during the year",
  Pagato: "Paid",
  Accertato: "Assessed",
  "il diritto a incassare maturato nell’anno": "the right to collect that accrued in the year",
  Riscosso: "Collected",
  Ambito: "Scope",
  Spesa: "Spending",
  Entrate: "Revenue",
  Anno: "Year",
  Voce: "Item",
  "Come si sono mossi l’Italia e gli altri Stati dal {0}?": "How have Italy and the other countries moved since {0}?",
  "Come si sono mossi l’Italia e gli altri Stati?": "How have Italy and the other countries moved?",
  "{0}, {1}, {2}: dal valore più alto al più basso, non dal migliore al peggiore.":
    "{0}, {1}, {2}: from the highest value to the lowest, not from best to worst.",
  "Per abitante: calcolo del portale.": "Per inhabitant: portal calculation.",
  "Nessun anno disponibile per questa selezione.": "No year available for this selection.",
  "… un altro paese …": "… one more country …",
  "… altri {0} paesi …": "… {0} more countries …",
  "Valori come li pubblica Eurostat oggi; l’UE-27 è tratteggiata.": "Values as Eurostat publishes them today; the EU-27 is dashed.",
  "I punti vuoti sono segnalati dalla fonte ({0}).": "Hollow points are flagged by the source ({0}).",
  Entrata: "Revenue item",
  "Tutte le spese finali": "All final spending",
  "Tutte le entrate finali": "All final revenue",
  "tutte le spese finali": "all final spending",
  "tutte le entrate finali": "all final revenue",
  " Scarti e totali sono fatti sulle cifre mostrate, così una sottrazione a mente torna; le percentuali sui valori pieni.":
    " Gaps and totals are worked out on the figures shown, so a mental subtraction adds up; percentages on the full values.",
  "Previsione iniziale": "Initial forecast",
  "votata dal Parlamento": "voted by Parliament",
  Variazioni: "Changes",
  "aggiunte durante l’anno": "added during the year",
  "riduzioni durante l’anno": "reduced during the year",
  "Previsione definitiva": "Final forecast",
  "Spendere meno del previsto non significa automaticamente risparmiare: può indicare efficienza, rinvio o mancata attuazione.":
    "Spending less than forecast doesn’t automatically mean savings: it can point to efficiency, delay, or the plan simply not being carried out.",
  " “Tutte le spese finali” lascia fuori il rimborso dei prestiti in scadenza, che trovi come voce a sé: sono le stesse spese finali del resto del sito.":
    " “All final spending” leaves out the repayment of maturing loans, which you find as an item of its own: it is the same final spending as in the rest of the site.",
  "Lo Stato ha incassato quanto aveva previsto?": "Did the State collect what it had forecast?",
  "Accertato, riscosso, versato: quanto resta sulla carta a ogni passaggio.": "Assessed, collected, transferred: how much stays on paper at every step.",
  "quanto il bilancio prevedeva a fine anno": "what the budget expected by year end",
  "arrivato in Tesoreria": "arrived at the Treasury",
  "Quota riscossa · {0}": "Share collected · {0}",
  "riscosso diviso accertato su {0}: calcolo del portale": "collected divided by assessed on {0}: a portal calculation",
  "Accertato ma non riscosso · {0}": "Assessed but not collected · {0}",
  "maturato nell’anno e non ancora entrato in cassa": "accrued during the year and not yet come in",
  "Riscosso ma non versato · {0}": "Collected but not transferred · {0}",
  "già incassato, non ancora in Tesoreria (il conto dello Stato in Banca d’Italia)":
    "already collected, not yet at the Treasury (the State’s account at the Bank of Italy)",
  "Di {0} accertati ne sono stati riscossi {1}: {2}\u00a0euro ogni 100 non sono stati riscossi nell’anno. ":
    "Of {0} assessed, {1} was collected: {2}\u00a0euros in every 100 were not collected during the year. ",
  "L’accertato supera di {0} la previsione definitiva: il diritto a incassare maturato nell’anno non è un tetto di bilancio, quindi il primo passaggio del percorso può salire. ":
    "The assessed amount is {0} above the final forecast: the right to collect that accrued during the year is not a budget ceiling, so the first step of the path can go up. ",
  "L’accertato resta {0} sotto la previsione definitiva. ": "The assessed amount stays {0} below the final forecast. ",
  "Fonte: BDAP · Ragioneria Generale dello Stato; il riscosso è la somma di versato e rimasto da versare, e la quota riscossa è un calcolo del portale":
    "Source: BDAP · Ragioneria Generale dello Stato; the collected figure is the sum of what was transferred and what is still to be transferred, and the share collected is a calculation made by the portal",
  Versato: "Transferred",
  "Le somme da riscuotere non coincidono con l’evasione: contano tempi, residui e regole di contabilizzazione.":
    "The amounts still to be collected are not the same as tax evasion: timing, carry-overs and accounting rules all play a part.",
  " “Tutte le entrate finali” lascia fuori i nuovi prestiti accesi dallo Stato, che trovi come voce a sé: sono le stesse entrate finali del resto del sito.":
    " “All final revenue” leaves out the new loans taken out by the State, which you find as an item of its own: it is the same final revenue as in the rest of the site.",
  "La principale imposta sul reddito delle persone: si paga a scaglioni su stipendi, pensioni e altri redditi individuali.":
    "The main tax on personal income: paid in brackets on salaries, pensions and other individual income.",
  "L’imposta sul reddito delle società: colpisce l’utile di imprese e altri enti, non i redditi delle persone fisiche.":
    "The tax on company income: it applies to the profits of businesses and other bodies, not the income of individuals.",
  "Imposte che sostituiscono l’IRPEF o l’IRES ordinarie per specifici redditi, come cedolari secche o regimi agevolati.":
    "Taxes that replace ordinary IRPEF or IRES for specific types of income, such as flat-rate tax on rental income or other preferential schemes.",
  "Altre imposte dirette minori su patrimonio e reddito, raggruppate perché singolarmente di peso ridotto.":
    "Other minor direct taxes on wealth and income, grouped together because individually they carry little weight.",
  "Gettito da sanatorie e condoni fiscali su imposte dirette: un’entrata straordinaria, non strutturale.":
    "Revenue from tax amnesties and settlements on direct taxes: a one-off item, not a structural source of revenue.",
  "L’imposta sul valore aggiunto: si paga sulla maggior parte degli acquisti di beni e servizi, non solo sui redditi.":
    "Value added tax: paid on most purchases of goods and services, not just on income.",
  "Imposte su atti, contratti e documenti: registrazione di compravendite, bolli su conti e documenti ufficiali.":
    "Taxes on deeds, contracts and documents: registration of property sales, stamp duty on accounts and official documents.",
  "Altre imposte indirette minori sugli scambi economici, raggruppate perché singolarmente di peso ridotto.":
    "Other minor indirect taxes on economic transactions, grouped together because individually they carry little weight.",
  "Gettito da sanatorie e condoni fiscali su imposte indirette: un’entrata straordinaria, non strutturale.":
    "Revenue from tax amnesties and settlements on indirect taxes: a one-off item, not a structural source of revenue.",
  "Accise su benzina, gasolio e altri prodotti energetici: incluse nel prezzo pagato alla pompa o in bolletta.":
    "Excise duties on petrol, diesel and other energy products: included in the price paid at the pump or on the bill.",
  "Altre accise su produzione e consumi (es. tabacchi, alcolici), raggruppate perché singolarmente di peso ridotto.":
    "Other excise duties on production and consumption (e.g. tobacco, alcohol), grouped together because individually they carry little weight.",
  "Gettito dai monopoli di Stato, storicamente legato a tabacchi e gestioni riservate.":
    "Revenue from State monopolies, historically linked to tobacco and other reserved activities.",
  "Prelievo su scommesse, lotterie e apparecchi da intrattenimento.": "Levy on betting, lotteries and entertainment machines.",
  "Altre imposte": "Other taxes",
  "Voce scelta": "Selected item",
  Peso: "Weight",
  "delle entrate tributarie": "of tax revenue",
  "non confrontabile": "not comparable",
  "La composizione del gettito non dice chi sostiene davvero il carico fiscale: per famiglie e imprese servirebbero dati più dettagliati, che qui non ci sono.":
    "The breakdown of tax revenue doesn’t say who really bears the tax burden: that would need more detailed data on households and businesses, which isn’t available here.",
  "Rendiconto generale dello Stato": "Rendiconto generale dello Stato",
  Funzionamento: "Running costs",
  Trasferimenti: "Transfers",
  Interessi: "Interest",
  Investimenti: "Investment",
  "Altre voci": "Other items",
  "Scenario: −{0}%": "Scenario: −{0}% cut",
  "Meno flessibili": "Less flexible",
  "già impegnati in funzionamento, interessi e trasferimenti, prima di ogni decisione":
    "already committed to running costs, interest and transfers, before any decision is made",
  "Blocco scelto": "Selected block",
  "Effetto dello scenario": "Effect of the scenario",
  "tagliando solo la spesa flessibile ({0}% del totale)": "cutting only flexible spending ({0}% of the total)",
  "È una lente contabile, non un elenco di spese buone o cattive. Lo scenario applica la stessa percentuale al blocco restante e non è una proposta di taglio. Quanto costeranno in futuro pensioni e interessi non è stimabile con questi soli dati: servirebbero demografia, occupazione e regole non presenti nel rendiconto.":
    "This is an accounting lens, not a list of good or bad spending. The scenario applies the same percentage to the rest of the block and isn’t a proposed cut. How much pensions and interest will cost in future can’t be estimated from this data alone: that would need demographics, employment trends and rules that aren’t in the final accounts.",
  "Elaborazione sul Rendiconto generale dello Stato": "Portal analysis of the Rendiconto generale dello Stato",
  "{0} medio annuo": "{0} average annual change",
  "un solo anno fiscale": "just one fiscal year",
  "Primo periodo": "First period",
  "Secondo periodo": "Second period",
  Misura: "Measure",
  "variazione media annua": "average annual change",
  "Differenza finale": "Final difference",
  " Valori corretti per l’inflazione: periodi lontani nel tempo restano confrontabili a parità di potere d’acquisto.":
    " Values adjusted for inflation: periods far apart in time remain comparable in terms of purchasing power.",
  " Sono euro come pubblicati: per periodi con inflazione molto diversa, prova “Rivalutato a oggi” qui sopra.":
    " These are euros as published: for periods with very different inflation, try “In today’s euros” above.",
  "Ogni anno è assegnato al governo in carica per più giorni. Il primo bilancio può essere ereditato; shock esterni e composizione del Parlamento non sono attribuiti automaticamente al governo.{0}":
    "Each year is assigned to whichever government was in office for the most days. The first budget may be inherited; external shocks and the make-up of Parliament aren’t automatically attributed to the government.{0}",
  'Rendiconto generale dello Stato · <a href="{0}" target="_blank" rel="noreferrer">cronologia ufficiale dei governi ↗</a>':
    'General final accounts of the State · <a href="{0}" target="_blank" rel="noreferrer">official chronology of governments ↗</a>',
  Territorio: "Territory",
  Opera: "Project",
  "Tutte le opere": "All projects",
  Finanziamenti: "Funding",
  "Costo pianificato": "Planned cost",
  Realizzato: "Completed",

  Avanzamento: "Progress",
  "quota già realizzata sul totale dell’opera (fatto più da fare)": "share already completed out of the project’s total (done, plus what’s left)",
  Fine: "End",
  "data effettiva": "actual date",
  "data prevista": "expected date",
  "Progetti collegati": "Related projects",
  "tramite CUP": "via CUP code",
  Conclusi: "Completed",
  "Oltre la data prevista": "Past the expected date",
  "senza fine effettiva registrata": "with no actual end date recorded",
  "Gli aggregati collegano programmazione, avanzamento e pagamenti. Una data superata non basta a dire che il ritardo sia colpa dell’amministrazione.":
    "These aggregates link planning, progress and payments. A date that has passed doesn’t by itself mean the delay is the administration’s fault.",
  "Monitoraggio opere pubbliche": "Public works monitoring",
  "Regione {0}": "Region {0}",
  Regione: "Region",
  Comune: "Municipality",
  "pagamenti per abitante nel {0}": "payments per inhabitant in {0}",
  "meno dei pari": "below peers",
  "più dei pari": "above peers",
  Pagamenti: "Payments",
  "{0} abitanti": "{0} inhabitants",
  Posizione: "Position",
  "{0} percentile": "{0} percentile",
  "; escluse per dati di dicembre o popolazione mancanti: {0}": "; excluded for missing December data or population figures: {0}",
  "Il confronto usa Comuni della stessa fascia di popolazione. Più spesa non significa automaticamente servizi migliori; qui osserviamo solo i pagamenti di cassa. Copertura {0}/{1} regioni{2}.":
    "The comparison uses Municipalities in the same population group. More spending doesn’t automatically mean better services; here we’re only looking at cash payments. Coverage: {0}/{1} regions{2}.",
  "SIOPE · pagamenti dei Comuni": "SIOPE · payments by Municipalities",
  Personale: "Staff",
  Servizi: "Services",
  Farmaci: "Medicines",
  Ammortamenti: "Depreciation",
  "Altri costi": "Other costs",
  "{0}% dei costi regionali": "{0}% of regional costs",
  "Totale regionale": "Regional total",
  "valore contabile, non pro capite": "accounting value, not per capita",
  "Italia {0}–{1}": "Italy {0}-{1}",
  "Sono costi contabili del Servizio sanitario: da soli, senza dati su popolazione, bisogni ed esiti clinici, non dicono nulla sull’efficienza o sulla qualità delle cure.":
    "These are accounting costs of the health service: on their own, without data on population, needs and clinical outcomes, they say nothing about the efficiency or quality of care.",
  "Conti economici degli enti sanitari": "Financial statements of health bodies",
  "punti indice": "index points",
  punti: "points",
  "{0}{1} {2}": "{0}{1} {2}",
  Indicatore: "Indicator",
  "{0} dal {1} al {2}": "{0} from {1} to {2}",
  "interruzione di serie segnalata da Eurostat": "series break flagged by Eurostat",
  "dato Eurostat": "Eurostat data",
  "Dal {0} al {1}": "From {0} to {1}",
  "attraversa una o più interruzioni di serie segnalate da Eurostat": "crosses one or more series breaks flagged by Eurostat",
  "{0} è il primo anno pubblicato per questo indicatore": "{0} is the first year published for this indicator",
  Copertura: "Coverage",
  anno: "year",
  anni: "years",
  "dato più recente con {0} {1} di ritardo rispetto al conto dello Stato": "latest figure, {0} {1} behind the State account",
  "aggiornato all’ultimo anno del conto": "up to date with the account’s latest year",
  "{0} Non misura salari individuali né patrimonio delle famiglie: servirebbero rispettivamente dati INPS e l’indagine sui bilanci delle famiglie di Banca d’Italia, fonti diverse da questa e non ancora integrate.":
    "{0} It doesn’t measure individual wages or household wealth: that would take INPS data and Banca d’Italia’s household wealth survey respectively, sources different from this one that aren’t yet integrated.",
  'Fonte: Eurostat, dati trasmessi dall’Italia tramite ISTAT · <a href="{0}" target="_blank" rel="noreferrer">apri la serie ↗</a>':
    'Source: Eurostat, data transmitted by Italy via ISTAT · <a href="{0}" target="_blank" rel="noreferrer">open the series ↗</a>',
  "Fonte: Eurostat, dati trasmessi dall’Italia tramite ISTAT.": "Source: Eurostat, data transmitted by Italy via ISTAT.",
  "{0} e {1}": "{0} and {1}",
  Altro: "Other",
  " · dato provvisorio, Eurostat può ancora rivederlo": " · provisional figure, Eurostat may still revise it",
  "Titoli di Stato": "Government bonds",
  "BTP, BOT, CCT e altri titoli negoziabili emessi sul mercato: la grande maggioranza del debito italiano.":
    "BTP, BOT, CCT and other tradeable bonds issued on the market: the large majority of Italy’s debt.",
  Prestiti: "Loans",
  "Prestiti ricevuti da banche, altri Stati o istituzioni internazionali (per esempio i fondi europei), non negoziati come titoli.":
    "Loans received from banks, other States or international institutions (for example EU funds), not traded as bonds.",
  "Valuta e depositi": "Currency and deposits",
  "Depositi e altre passività comprese nella voce ufficiale «Valuta e depositi».":
    "Deposits and other liabilities included in the official “Currency and deposits” category.",
  "Banca d’Italia": "Banca d’Italia",
  "Banca d’Italia, come parte dell’Eurosistema: titoli acquistati nell’ambito dei programmi di politica monetaria della BCE.":
    "Banca d’Italia, as part of the Eurosystem: bonds bought under the ECB’s monetary policy programmes.",
  "Banche italiane": "Italian banks",
  "Banche italiane e altre istituzioni finanziarie monetarie.": "Italian banks and other monetary financial institutions.",
  "Assicurazioni e fondi": "Insurers and funds",
  "Assicurazioni, fondi pensione, fondi comuni e altri intermediari finanziari italiani.":
    "Insurers, pension funds, mutual funds and other Italian financial intermediaries.",
  "Famiglie italiane": "Italian households",
  "Famiglie italiane e istituzioni senza scopo di lucro, compresi i risparmiatori che comprano BTP direttamente.":
    "Italian households and non-profit institutions, including savers who buy BTP directly.",
  "Imprese italiane": "Italian businesses",
  "Società italiane non finanziarie.": "Italian non-financial companies.",
  "Investitori esteri": "Foreign investors",
  "Governi, banche centrali, fondi e altri investitori fuori dall’Italia.": "Governments, central banks, funds and other investors outside Italy.",
  "Fino a 1 anno": "Up to 1 year",
  "Emesso con durata originaria non superiore a un anno: BOT e altri strumenti a breve. Nella classificazione europea è la definizione di “debito a breve termine”.":
    "Issued with an original maturity of no more than a year: BOT and other short-term instruments. In the European classification this is the definition of “short-term debt”.",
  "1-5 anni": "1-5 years",
  "Emesso con durata originaria tra 1 e 5 anni.": "Issued with an original maturity between 1 and 5 years.",
  "5-10 anni": "5-10 years",
  "Emesso con durata originaria tra 5 e 10 anni: la classe in cui rientra il BTP decennale, il titolo di riferimento del debito italiano.":
    "Issued with an original maturity between 5 and 10 years: the class that includes the ten-year BTP, the benchmark bond for Italian debt.",
  "10-30 anni": "10-30 years",
  "Emesso con durata originaria tra 10 e 30 anni.": "Issued with an original maturity between 10 and 30 years.",
  "Oltre 30 anni": "Over 30 years",
  "Emesso con durata originaria superiore a 30 anni: la parte più lontana nel tempo al momento dell’emissione.":
    "Issued with an original maturity of more than 30 years: the part furthest away in time at the moment of issue.",
  "Metà meno ricca": "Less wealthy half",
  "10% più ricco": "Richest 10%",
  "{0}° trimestre {1}": "Q{0} {1}",
  "l’{0}%": "{0}%",
  "il {0}%": "{0}%",
  "{0} volte": "{0} times",
  "{0}\u00a0milioni": "{0}\u00a0million",
  "100\u00a0€": "€100",
  "prezzo di riferimento": "reference price",
  "≈ {0}\u00a0€": "≈ €{0}",
  "stesso potere d’acquisto": "same purchasing power",
  "Esempio non disponibile: l’indice dei prezzi ISTAT non copre il {0}.": "Example not available: the ISTAT price index doesn’t cover {0}.",
  "Serie esterna dichiarata, non proviene da BDAP.": "Declared external series, not from BDAP.",
  Rendiconto: "Final accounts",
  "Dettaglio spese": "Spending detail",
  "Dettaglio entrate": "Revenue detail",
  "Spese per missione": "Spending by mission",
  "Entrate analitiche": "Itemised revenue",
  Fonte: "Source",
  pubblicazione: "publication",
  pubblicazioni: "publications",
  "Descrizione non disponibile nei metadati.": "Description not available in the metadata.",
  "{0} di {1}": "{0} of {1}",
  "Il catalogo non è disponibile in questo momento. Riprova ricaricando la pagina.": "The catalogue isn’t available right now. Try reloading the page.",
  "Periodo catalogo": "Catalogue period",
  Formato: "Format",
  "Capire questa famiglia": "Understand this family",
  Periodo: "Period",
  "Apri la scheda": "Open the record",
  famiglie: "families",
  famiglia: "family",
  "Mostra un’altra {0}": "Show one more {0}",
  "Mostra altre {0} {1}": "Show {0} more {1}",
  "Nessuna risorsa ufficiale collegata nei metadati.": "No official resource linked in the metadata.",
  "Apri {0}": "Open {0}",
  "Non esplicitato": "Not stated",
  "Descrizione non disponibile nei metadati MEF.": "Description not available in the MEF metadata.",
  Contenuto: "Content",
  inferenza: "inference",
  "Anni nei metadati": "Years in the metadata",
  Aggiornato: "Updated",
  "Risorse ufficiali": "Official resources",
  "Apri i metadati originali nell’API BDAP": "Open the original metadata in the BDAP API",
  "Non espresso nei titoli": "Not stated in the titles",
  "Famiglia di dati": "Data family",
  "Pubblicazioni collegate": "Linked publications",
  "Periodo nei titoli": "Period in the titles",
  "Formati dati": "Data formats",
  "Pubblicazioni più recenti": "Most recent publications",
  "Un’altra pubblicazione della stessa famiglia è ricercabile nel catalogo.": "One more publication from the same family can be found in the catalogue.",
  "Altre {0} pubblicazioni della stessa famiglia sono ricercabili nel catalogo.": "{0} more publications from the same family can be found in the catalogue.",
  "Apri un record rappresentativo nell’API BDAP": "Open a representative record in the BDAP API",
  "Livello di dettaglio": "Level of detail",
  "Misure osservate": "Observed measures",
  "Codici per incrociare i dati": "Codes for linking the data",
  "Ci permette di": "This lets us",
  Attenzione: "Caution",
  "Pubblicazioni di cui il portale ha letto le colonne:": "Publications whose columns the portal has read:",
  "Chiudi il menu": "Close the menu",
  "Il confronto europeo non è disponibile in questo momento. Riprova ricaricando la pagina.":
    "The European comparison is unavailable at the moment. Please reload the page.",
  "Spesa pubblica totale": "Total government expenditure",
  "Servizi pubblici generali": "General public services",
  Difesa: "Defence",
  "Ordine pubblico e sicurezza": "Public order and safety",
  "Affari economici": "Economic affairs",
  "Protezione dell’ambiente": "Environmental protection",
  "Abitazioni e servizi collettivi": "Housing and community amenities",
  Sanità: "Healthcare",
  "Cultura, ricreazione e religione": "Recreation, culture and religion",
  Istruzione: "Education",
  "Protezione sociale": "Social protection",
  "% del PIL": "% of GDP",
  "% della spesa": "% of spending",
  "% della spesa pubblica totale": "% of total government expenditure",
  "Euro per abitante": "Euros per person",
  "UE-{0}": "EU-{0}",
  "Area euro ({0} paesi, dal {1})": "Euro area ({0} countries, from {1})",
  provvisorio: "provisional",
  stimato: "estimated",
  riservato: "confidential",
  mancante: "missing",
  "definizione diversa": "different definition",
  "bassa affidabilità": "low reliability",
  "Segnalazione Eurostat": "Eurostat flag",
  "Non disponibile": "Not available",
  "Come è cambiato nel tempo?": "How has it changed over time?",
  "Fonte: Eurostat": "Source: Eurostat",
  "importo per abitante: calcolo del portale": "amount per person: calculated by this portal",
  "posizione non disponibile": "rank not available",
  "del PIL": "of GDP",
  "della spesa pubblica totale": "of total public spending",
  "per abitante": "per person",
  "{0}, Italia {1}: {2} {3}, {4}.": "{0}, Italy {1}: {2} {3}, {4}.",
  "{0} · {1} · UE-27 nel complesso: {2}": "{0} · {1} · EU-27 as a whole: {2}",
  "Valori per abitante: calcolo del portale su dati Eurostat.": "Per-person values: calculated by this portal from Eurostat data.",
  "Posizione calcolata dal portale sui valori mostrati.": "Rank calculated by this portal from the values shown.",
  "= due o più paesi con lo stesso valore arrotondato.": "= two or more countries with the same rounded value.",
  "Gli anni scendono dal più recente al più lontano; nel grafico qui sopra vanno da sinistra a destra.":
    "Years run from the most recent down to the earliest; in the chart above they run from left to right.",
  "n.d.: valore non pubblicato per quell’anno.": "n/a: no value published for that year.",
  "Nessun anno comune disponibile per questo confronto. Prova un’altra misura.": "No common year is available for this comparison. Try another measure.",
  "Anno aggiornato da {0} a {1}: è l’ultimo anno comune disponibile per questa selezione.":
    "Year changed from {0} to {1}: this is the latest common year available for this selection.",
  "Misura aggiornata a % del PIL: la quota sulla spesa totale non si applica a questo indicatore.":
    "Measure changed to % of GDP: the share of total expenditure does not apply to this indicator.",
  "Dove si colloca l’Italia fra i 27 Stati UE?": "Where does Italy rank among the 27 EU countries?",
  Italia: "Italy",
  "{0}ª su {1}": "Rank {0} of {1}",
  "a pari merito": "tied",
  "UE-27": "EU-27",
  "Dati non disponibili": "Data unavailable",
  "{0} paesi su 27 con dati nel {1}. Aggregati esclusi dalla classifica.": "{0} of 27 countries have data in {1}. Aggregates are excluded from the ranking.",
  Paese: "Country",
  "Tabella dei valori, scorre se non entra": "Table of values, scrolls if it does not fit",
  "Puoi confrontare fino a {0} paesi oltre all’Italia: per aggiungerne un altro togline uno.":
    "You can compare up to {0} countries besides Italy: to add another one, remove one first.",
  "Ogni voce è anche un pulsante qui sotto, con il suo importo.": "Each item is also a button below, with its amount.",
  "Quote sul totale, calcolo del portale: {0}.": "Shares of the total, portal calculation: {0}.",
  "Quote sul totale: calcolo del portale.": "Shares of the total: portal calculation.",
  "Quote come le pubblica la fonte: {0}.": "Shares as the source publishes them: {0}.",
  "Quote come le pubblica la fonte.": "Shares as the source publishes them.",
  "Area euro": "Euro area",
  "{0} in {1}. I valori sono disponibili nelle tabelle.": "{0} in {1}. Values are available in the tables.",
  "Pensioni ESSPROS: regimi collettivi pubblici e privati, inclusi vecchiaia, invalidità, superstiti e pensionamento anticipato. Il valore per abitante non è la pensione media dei pensionati.":
    "ESSPROS pensions: public and private collective schemes, including old-age, disability, survivors and early retirement. The amount per person is not the average pension received by pensioners.",
  "Stesso anno e stessa definizione per tutti: amministrazioni pubbliche, inclusi enti locali e previdenza. Le categorie europee COFOG non coincidono con le missioni del bilancio dello Stato.":
    "The same year and definition for every country: general government, including local government and social security. European COFOG categories differ from Italian State budget missions.",
  "Spesa annuale per pensioni pubblicata da Eurostat; il perimetro non coincide con la sola spesa delle amministrazioni pubbliche.":
    "Annual pension expenditure published by Eurostat; its coverage is not limited to general government.",
  "La spesa è un flusso annuale di contabilità nazionale. Protezione sociale comprende più delle sole pensioni; servizi pubblici generali comprende anche gli interessi.":
    "Expenditure is an annual flow recorded in the national accounts. Social protection covers more than pensions; the general public services category also includes interest payments.",
  "Gli aggregati comprendono l’Italia e usano totali europei, non la media aritmetica dei valori nazionali. Le serie storiche mantengono la composizione fissa indicata dalla fonte, che chiama questo aggregato «{0}».":
    "Aggregates include Italy and use European totals, not an arithmetic mean of country values. Historical series retain the fixed composition specified by the source, which calls this aggregate “{0}”.",
  "Elaborazione del portale: importo Eurostat in milioni di euro × 1.000.000 ÷ popolazione dello stesso territorio. Euro nominali, senza correzione per il costo della vita.":
    "Portal calculation: Eurostat amount in millions of euros × 1,000,000 ÷ population of the same territory. Nominal euros, without cost-of-living adjustment.",
  "Per il debito di fine anno si usa la popolazione al 1° gennaio dell’anno successivo. Non è un debito personale di ciascun abitante.":
    "Year-end debt uses population on 1 January of the following year. It is not each resident’s personal debt.",
  "Per la spesa si usa la popolazione media dello stesso anno.": "Expenditure uses the average population of the same year.",
  "Le percentuali sono pubblicate direttamente da Eurostat. Gli scarti sono in punti percentuali; «Rivalutato a oggi» non cambia queste percentuali, perché sono rapporti.":
    "Percentages are published directly by Eurostat. Differences are in percentage points; ‘In today’s euros’ does not change these percentages, because they are ratios.",
  "La posizione segue i valori visualizzati: un decimale per le percentuali, euro interi per abitante. I pari merito condividono la posizione; gli aggregati non sono paesi in classifica.":
    "Ranks follow displayed values: one decimal for percentages, whole euros per person. Ties share a rank; aggregates are excluded from the country ranking.",
  "I dati possono essere rivisti. Le segnalazioni della fonte sono conservate accanto ai valori; le interruzioni di serie e le differenze nazionali vanno considerate nei confronti storici.":
    "Data may be revised. Source flags are preserved alongside values; consider series breaks and national differences when comparing historical data.",
  "Fonte esclusiva: Eurostat, Commissione europea.": "Sole source: Eurostat, European Commission.",
  "Metodologia Eurostat": "Eurostat methodology",
  "Dati acquisiti il {0}.": "Data retrieved on {0}.",
  "aggiornato il {0}": "updated on {0}",
  "Gestione delle spese dello Stato": "State spending management",
  "Bilancio finanziario dello Stato": "State financial budget",
  "Gestione di cassa degli enti della PA": "Cash management of public bodies",
  "Bilanci degli enti della PA": "Budgets of public bodies",
  "Pubblico impiego": "Public workforce",
  "Debito degli enti della PA": "Debt of public bodies",
  "Italia e Unione europea": "Italy and the European Union",
  "Anagrafe enti della PA": "Registry of public bodies",
  Spese: "Spending",
  "Tesoreria e cassa": "Treasury and cash",
  Bilanci: "Budgets",
  Debito: "Debt",
  Saldi: "Balances",
  Anagrafiche: "Registries",
  Mensile: "Monthly",
  "Serie storica": "Time series",
  Annuale: "Annual",
  "Lo Stato": "The State",
  "Dove ti collochi?": "Where do you stand?",
  "E rispetto agli altri?": "Compared with others?",
  "Tutte le pagine": "All pages",
  "Entrate previste e spese autorizzate del bilancio dello Stato, voce per voce, con i dati del MEF.":
    "Expected revenue and authorised spending of the State budget, item by item, with MEF data.",
  "Quanto è stato pagato dell’autorizzato?": "How much of the authorised amount was paid?",
  "previsione iniziale più variazioni: il tetto di spesa di fine anno": "initial forecast plus changes: the year-end spending ceiling",
  "Previsione definitiva · {0}": "Final forecast · {0}",
  "variazioni in corso d’anno divise per la previsione iniziale su {0}: calcolo del portale":
    "in-year changes divided by the initial forecast for {0}: portal calculation",
  "Variazioni sulla legge di bilancio · {0}": "Changes to the budget law · {0}",
  "Legge di bilancio e variazioni in corso d’anno, dal rendiconto MEF; la percentuale è un calcolo del portale.":
    "Budget law and in-year changes, from the MEF final accounts; the percentage is a portal calculation.",
  "Bilancio iniziale, spese autorizzate e pagamenti, poi entrate previste e riscosse, imposta per imposta.":
    "Initial budget, authorised spending and payments, then forecast and collected revenue, tax by tax.",
  "Quanto debito abbiamo e chi lo possiede?": "How much debt do we have, and who holds it?",
  "Quanto è, in che forma, chi lo detiene e quanto costa in interessi, con i dati Eurostat.":
    "How much, in what form, who holds it and what it costs in interest, with Eurostat data.",
  Redditi: "Income",
  "Quanto possiede una famiglia italiana?": "How much does an Italian household own?",
  "Statistiche fiscali del Dipartimento delle Finanze": "Tax statistics from the Dipartimento delle Finanze",
  "65 anni e oltre": "Ages 65+",
  "meno di {0}": "under {0}",
  "oltre {0}": "over {0}",
  "da {0} a {1}": "{0} to {1}",
  Totale: "Total",
  Regioni: "Regions",
  "Catalogo open dei Conti Pubblici Territoriali": "Open catalogue of the Territorial Public Accounts",
  "mld €": "bn €",
  indice: "index",
  "%": "%",
  "mln €": "m €",
  "mila €": "thousand €",
  "€": "€",
  "{0} su {1}": "{0} of {1}",
  "€ per abitante": "€ per person",
  "Quali territori versano più di quanto ricevono?": "Which territories contribute more than they receive?",
  // /regioni sul modello A2 (src/site/regioni-model.ts, src/site/regioni-page.ts).
  "{0}{1}\u00a0euro": "{0}€{1}",
  "Nel {0}, in un territorio su {1} le entrate pubbliche attribuite superano le spese senza interessi.":
    "In {0}, in one territory out of {1} attributed public revenue exceeds spending excluding interest.",
  "Nel {0}, in {1} territori su {2} le entrate pubbliche attribuite superano le spese senza interessi.":
    "In {0}, in {1} territories out of {2} attributed public revenue exceeds spending excluding interest.",
  "In un territorio il residuo è negativo": "In one territory the residual is negative",
  "In {0} territori il residuo è negativo": "In {0} territories the residual is negative",
  ", in uno è zero": ", in one it is zero",
  ", in {0} è zero": ", in {0} it is zero",
  "{0} Il residuo per abitante, calcolo del portale, va da {1} ({2}) a {3} ({4}).":
    "{0} The residual per resident, a portal calculation, ranges from {1} ({2}) to {3} ({4}).",
  "Residuo per abitante più alto, {0}, {1}": "Highest residual per resident, {0}, {1}",
  "Il più basso: {0}, {1}. {2}{3}: lì le spese senza interessi superano le entrate attribuite.":
    "The lowest: {0}, {1}. {2}{3}: there, spending excluding interest exceeds attributed revenue.",
  "Residuo per abitante, tutti i {0} territori, {1}, euro": "Residual per resident, all {0} territories, {1}, euros",
  "Residuo per abitante, {0}, {1}": "Residual per resident, {0}, {1}",
  "{0}, {1}: i CPT attribuiscono {2} di entrate e {3} di spese senza interessi per abitante. Il residuo è la differenza, calcolata dal portale.":
    "{0}, {1}: the CPT attribute {2} of revenue and {3} of spending excluding interest per resident. The residual is the difference, calculated by the portal.",
  "{0}, {1}: i CPT attribuiscono {2} di entrate e {3} di spese senza interessi per abitante. Il residuo è la differenza, calcolata dal portale e arrotondata a parte: per questo si scosta di 1 euro dalla sottrazione delle due cifre.":
    "{0}, {1}: the CPT attribute {2} of revenue and {3} of spending excluding interest per resident. The residual is the difference, calculated by the portal and rounded separately: that is why it is €1 away from subtracting the two figures.",
  "Entrate e spese per abitante, {0}, {1}, euro": "Revenue and spending per resident, {0}, {1}, euros",
  "Nel {0} era {1}. Dal {2} al {3} il valore più alto è del {4} ({5}), il più basso del {6} ({7}). Euro correnti, non rivalutati per l’inflazione.":
    "In {0} it was {1}. From {2} to {3} the highest value is in {4} ({5}), the lowest in {6} ({7}). Current euros, not adjusted for inflation.",
  "Residuo per abitante, {0}, dal {1} al {2}, euro correnti": "Residual per resident, {0}, {1} to {2}, current euros",
  "I {0} territori nel {1}, dal residuo per abitante più alto: abitanti al 1° gennaio (Eurostat), entrate e spese senza interessi per abitante e residuo per abitante, in euro. Calcoli del portale sui CPT, arrotondati all’euro uno per uno.":
    "The {0} territories in {1}, from the highest residual per resident: population on 1 January (Eurostat), revenue and spending excluding interest per resident and residual per resident, in euros. Portal calculations on the CPT, each rounded to the euro.",
  "Abitanti al 1° gennaio": "Population on 1 January",
  "Entrate per abitante": "Revenue per resident",
  "Spese senza interessi per abitante": "Spending excl. interest per resident",
  "Residuo per abitante": "Residual per resident",
  "{0}, {1}: le cifre dei CPT in milioni di euro correnti e, divise per gli abitanti al 1° gennaio, in euro per abitante. Sottrazioni e divisioni sono calcoli del portale.":
    "{0}, {1}: the CPT figures in current million euros and, divided by the population on 1 January, in euros per resident. Subtractions and divisions are portal calculations.",
  "Milioni di euro": "Million euros",
  "Entrate (totale CPT)": "Revenue (CPT total)",
  "Spese (totale CPT)": "Spending (CPT total)",
  "di cui interessi sul debito": "of which interest on the debt",
  "Spese senza interessi": "Spending excluding interest",
  "Residuo (entrate meno spese senza interessi)": "Residual (revenue minus spending excluding interest)",
  "Abitanti al 1° gennaio (Eurostat)": "Population on 1 January (Eurostat)",
  "{0}, dal {1} al {2}, dal più recente: abitanti al 1° gennaio (Eurostat), entrate, spese senza interessi e residuo per abitante, in euro correnti. Calcoli del portale sui CPT.":
    "{0}, {1} to {2}, most recent first: population on 1 January (Eurostat), revenue, spending excluding interest and residual per resident, in current euros. Portal calculations on the CPT.",
  "codice CPT": "CPT code",
  territorio: "territory",
  "abitanti al 1° gennaio": "population on 1 January",
  "entrate (milioni di euro)": "revenue (million euros)",
  "spese (milioni di euro)": "spending (million euros)",
  "interessi (milioni di euro)": "interest (million euros)",
  "entrate per abitante (euro)": "revenue per resident (euros)",
  "spese senza interessi per abitante (euro)": "spending excluding interest per resident (euros)",
  "residuo per abitante (euro)": "residual per resident (euros)",
  "Residuo per abitante del territorio scelto, anno per anno": "Residual per resident of the selected territory, year by year",
  "abitanti non pubblicati da Eurostat per quell’anno": "population not published by Eurostat for that year",
  "Residuo fiscale per abitante nei 21 territori dal 2001, con i Conti Pubblici Territoriali della Presidenza del Consiglio e gli abitanti Eurostat.":
    "Fiscal residual per resident in the 21 territories since 2001, from the Territorial Public Accounts of the Prime Minister’s Office and Eurostat population.",
  // Pagine "Come va l'Italia?": lavoro, crescita, pressione fiscale.
  Lavoro: "Jobs",
  "Quante persone lavorano in Italia?": "How many people are employed in Italy?",
  "Il tasso di occupazione dal 2009, l’Italia accanto all’UE-27, donne e uomini, e chi non lavora su 100 persone. Dati Eurostat.":
    "The employment rate since 2009, Italy next to the EU-27, women and men, and who is not employed out of 100 people. Eurostat data.",
  Crescita: "Growth",
  "Cresciamo quanto gli altri?": "Are we growing as much as other countries?",
  "Pressione fiscale": "Tax burden",
  "Tasse e contributi in rapporto al PIL dal 1995, l’Italia accanto all’UE-27 e agli altri paesi, nei periodi dei governi, e le imposte sulle società. Dati Eurostat.":
    "Taxes and social contributions as a share of GDP since 1995, Italy next to the EU-27 and the other countries, during governments’ terms, and taxes on companies. Eurostat data.",
  "{0}\u00a0mila": "{0}\u00a0thousand",
  "T{0} {1}": "Q{0} {1}",
  Trimestre: "Quarter",
  Governo: "Government",
  "Aggiungi paesi": "Add countries",
  "Scegli un paese": "Choose a country",
  "Togli {0} dal grafico": "Remove {0} from the chart",
  "è cresciuto {0}{1}": "grew by {0}{1}",
  "è calato {0}{1}": "fell by {0}{1}",
  "è rimasto fermo": "was flat",
  "Quanto pesano tasse e contributi sul PIL?": "How much do taxes and contributions weigh on GDP?",
  invariata: "unchanged",
  "Altre domande": "Other questions",
  "passa da sopra zero a sotto zero": "moves from above zero to below zero",
  "passa da sotto zero a sopra zero": "moves from below zero to above zero",
  "resta sotto zero, ma più vicino al pareggio": "still below zero, but closer to break even",
  "resta sotto zero, e più lontano dal pareggio": "still below zero, and further from break even",
  "resta sotto zero, allo stesso livello": "still below zero, at the same level",
  "resta sopra zero, ma è calato": "still above zero, but lower",
  "resta sopra zero, ed è cresciuto": "still above zero, and higher",
  "resta sopra zero, allo stesso livello": "still above zero, at the same level",
  "Barre in proporzione al totale del conto: le due colonne si leggono sulla stessa scala.":
    "Bars in proportion to the account total: the two columns read on the same scale.",
  "importi rivalutati a euro {0}": "amounts revalued to {0}\u00a0euros",
  "{0}, spese autorizzate dal bilancio dello Stato": "{0}, spending authorised by the State budget",
  "una parte": "part",
  "da finanziare": "to be financed",
  "Le entrate previste coprono {0} delle spese autorizzate: restano {1} “{2}”.": "Expected revenue covers {0} of authorised spending: {1} remain “{2}”.",
  "Le entrate previste superano le spese autorizzate: l’avanzo è di {0}.": "Expected revenue exceeds authorised spending: the surplus is {0}.",
  "Scegli una voce di spesa per vedere che cosa c’è dentro.": "Pick a spending item to see what is inside.",
  "“{0}” è la differenza tra {1} ed entrate previste: non è un’entrata e non è automaticamente nuovo debito.":
    "“{0}” is the difference between {1} and expected revenue: it is not revenue and it does not automatically become new debt.",
  "Le entrate previste superano le spese autorizzate: la differenza è l’avanzo.":
    "Expected revenue exceeds authorised spending: the difference is the surplus.",
  "Quanto passa\ndal conto": "What flows\nthrough the account",
  "Flusso dalle entrate alle spese dello Stato nel {0}. Frecce per scorrere le voci, Invio per aprire il dettaglio.":
    "Flow from the State’s revenue to its spending in {0}. Arrow keys to move through the items, Enter to open the detail.",
  "Com’è divisa la spesa": "How the spending is split",
  "Spese autorizzate, entrate previste e differenza": "Authorised spending, expected revenue and the difference",
  "Le quote sono calcolate dal portale sul totale della voce aperta.": "The shares are calculated by this site on the total of the item you opened.",
  "riga minore accorpata": "smaller line merged",
  "righe minori accorpate": "smaller lines merged",
  "“{0}” è una somma che facciamo noi: {1}, non una categoria del rendiconto.": "“{0}” is a sum we build ourselves: {1}, not a category of the final accounts.",
  "Abbiamo tolto {0}: il MEF pubblica lo stesso importo in due file diversi. È un calcolo del portale, nel rendiconto quella riga c’è.":
    "We removed {0}: the MEF publishes the same amount in two different files. It is a calculation of this site; in the final accounts that line is there.",
  "Questa voce non è scomposta oltre nel rendiconto: l’unica riga pubblicata è “{0}” e vale l’intero importo.":
    "This item is not broken down any further in the final accounts: the only published line is “{0}” and it is worth the whole amount.",
  somma: "sum",
  "Scegli un anno sul grafico, oppure trascina da un anno all’altro per confrontarli.":
    "Pick a year on the chart, or drag from one year to another to compare them.",
  "nessuna differenza": "no difference",
  "scarto di {0}, sotto la soglia di 50\u00a0milioni che usiamo noi": "a gap of {0}, below the 50\u00a0million threshold we use",
  "rendiconto MEF · in euro {0}": "MEF final accounts · in {0}\u00a0euros",
  "rendiconto MEF, competenza": "MEF final accounts, accruals",
  "sotto zero": "below zero",
  "{0}, previsione definitiva": "{0}, final forecast",
  "I due confronti sono calcoli del portale sulle cifre del rendiconto: differenza con l’anno prima e con la legge di bilancio.":
    "The two comparisons are calculations by this site on the final accounts figures: the difference from the year before and from the budget law.",
  "Funzionamento dello Stato": "Running the State",
  "Interventi e trasferimenti": "Support measures and transfers",
  "Oneri comuni di parte corrente": "Common current charges",
  "Interessi e oneri sul debito": "Interest and charges on the debt",
  "Altre spese in conto capitale": "Other capital spending",
  "Oneri comuni in conto capitale": "Common capital charges",
  "Le fonti di questa scheda": "The sources for this card",
  "scheda del dataset in formato JSON": "dataset record in JSON format",
  "variazione della quota sul PIL, calcolo del portale": "change in the share of GDP, calculated by this site",
  "A fine {0} il debito pubblico italiano vale {1}, {2}{3}% del PIL.": "At the end of {0} Italy’s public debt is worth {1}, {2}{3}% of GDP.",

  // Interruttore del tema: un bottone solo, che dice dove porta.
  "Passa alla pagina chiara": "Switch to the light page",
  "Passa alla pagina scura": "Switch to the dark page",
  "Pagina chiara": "Light page",
  "Pagina scura": "Dark page",

  "{0}\u00a0€": "€{0}",
  // L'anatomia condivisa delle schede: fila degli anni, confronto, interruttore degli euro di oggi, piede.
  "Tutti gli anni": "All years",
  "Chiudi l’elenco degli anni": "Close the list of years",
  "Confronta due anni": "Compare two years",
  Da: "From",
  A: "To",
  "Esci dal confronto": "Leave the comparison",
  "Tutti gli anni, scelto il {0}": "All years, {0} selected",
  "L’indice ISTAT dei prezzi non copre questi anni: la differenza è fra euro come pubblicati.":
    "The ISTAT price index doesn’t cover these years: the difference is between euros as published.",
  "euro come pubblicati: l’indice ISTAT dei prezzi non copre quest’anno": "euros as published: the ISTAT price index doesn’t cover this year",
  "Una quota non cambia con l’inflazione: questa scheda resta uguale.": "A share doesn’t change with inflation: this card stays the same.",
  "Questa scheda conta persone, non euro: l’inflazione non la cambia.": "This card counts people, not euros: inflation doesn’t change it.",
  "Valori della scheda: come pubblicati o rivalutati a oggi": "Card values: as published or in today’s euros",
  "Come pubblicato": "As published",
  "Rivalutato a oggi": "In today’s euros",
  "Vale per tutte le schede in euro di questa pagina": "Applies to every card in euros on this page",
  "Gli anni senza indice ISTAT dei prezzi restano in euro come pubblicati: il tratteggio li distingue, e la linea si interrompe dove cambia la base.":
    "Years without the ISTAT price index stay in euros as published: the dashes set them apart, and the line breaks where the basis changes.",
  "euro come pubblicati: l’indice ISTAT dei prezzi non copre il {0}": "euros as published: the ISTAT price index doesn’t cover {0}",
  "euro come pubblicati dalla fonte, senza rivalutazione": "euros as published by the source, not revalued",
  "Valore come pubblicato non disponibile.": "Value as published not available.",
  "Calcolo del portale, senza rivalutazione: {0}.": "Calculated by this site, not revalued: {0}.",
  "Come pubblicato: {0}.": "As published: {0}.",
  "È anche la cifra come pubblicata: il {0} è l’anno base della rivalutazione, che non la cambia.":
    "It is also the figure as published: {0} is the base year of the revaluation, which leaves it unchanged.",
  "Rivalutazione del portale con l’indice ISTAT dei prezzi, in euro del {0}.": "Revalued by this site with the ISTAT price index, in {0}\u00a0euros.",
  "Link copiato": "Link copied",
  "Copia non riuscita": "Copy failed",
  "Non è stato possibile copiare il link. Copialo dalla barra degli indirizzi.": "Unable to copy the link. Copy it from the address bar.",
  " (sezione attuale)": " (current section)",
  "Metodo e limiti": "Method and limits",
  Condividi: "Share",
  "{0}, {1}": "{0}, {1}",
  Mediana: "Median",
  Media: "Average",
  // Il viaggio di un euro (/viaggio-di-un-euro)
  "Il viaggio di un euro": "The journey of a euro",
  "con vestiti e telefono": "with clothes and a phone",
  "al bar e al ristorante": "at bars and restaurants",
  "con pane e latte": "with bread and milk",
  "con la spesa media": "with average spending",
  "già nel {0}": "already in {0}",
  "Stipendio medio": "Average wage",
  "Spesa media": "Average spending",
  "Pane e latte": "Bread and milk",
  "Bar e ristorante": "Café and restaurant",
  "Vestiti e telefono": "Clothes and a phone",
  "{0}\u00a0euro": "{0}\u00a0euros",
  "Il grafico non è disponibile: i valori sono nella tabella qui sotto.": "The chart is not available: the values are in the table below.",
  "Euro l’anno": "Euros a year",
  "Su 100\u00a0€": "Per €100",
  Inflazione: "Inflation",
  Vocabolario: "Glossary",
  PIL: "GDP",
  "Il bilancio dello Stato": "The State budget",
  "Le tasse": "Taxes",
  "Debito, prezzi e lavoro": "Debt, prices and jobs",
  "Le famiglie": "Households",
  "{0} fino a {1}": "{0} up to {1}",
  "{0} oltre {1}": "{0} above {1}",
  "{0} da {1} a {2}": "{0} from {1} to {2}",
  "Il bilancio dello Stato come risulta a fine anno: la legge di bilancio più le modifiche decise durante l’anno. Per le spese è un tetto, per le entrate una stima: sul sito sono le «spese autorizzate» e le «entrate previste», non soldi già pagati o incassati.":
    "The State budget as it stands at year end: the budget law plus the changes decided during the year. For spending it is a ceiling, for revenue an estimate: on this site they are the “authorised spending” and the “expected revenue”, not money already paid or collected.",
  "Saldo netto da finanziare": "Net balance to be financed",
  "Entrate finali meno spese finali, cioè senza i prestiti che lo Stato accende o rimborsa. Quando è negativo il sito lo chiama «da finanziare»: la parte delle spese autorizzate non coperta dalle entrate previste, che non è automaticamente nuovo debito.":
    "Final revenue minus final spending, that is leaving out the loans the State takes out or repays. When it is negative this site calls it “to be financed”: the part of authorised spending not covered by expected revenue, which is not automatically new debt.",
  Missione: "Mission",
  "Una delle grandi voci in cui il bilancio dello Stato divide la spesa secondo lo scopo: istruzione, difesa, pensioni, debito. Sul sito i nomi delle missioni sono riscritti in italiano corrente; quello ufficiale compare quando apri la voce.":
    "One of the broad headings into which the State budget divides spending by purpose: education, defence, pensions, debt. On this site mission names are rewritten in plain language; the official one appears when you open the item.",
  Impegno: "Commitment",
  "Il primo passo di un’entrata: lo Stato stabilisce che una somma gli è dovuta, da chi e per quanto. È il diritto a incassare maturato nell’anno, non ancora l’incasso, e può superare la previsione.":
    "The first step of revenue: the State establishes that a sum is owed to it, by whom and how much. It is the right to collect accrued during the year, not yet the collection, and it can exceed the forecast.",
  "Il secondo passo: la somma accertata viene incassata davvero. Quello che resta da riscuotere non è per forza evasione: contano i tempi e le regole con cui si registrano le entrate.":
    "The second step: the assessed sum is actually collected. What remains to be collected is not necessarily evasion: timing and the rules for recording revenue matter.",
  "L’ultimo passo: i soldi riscossi arrivano in Tesoreria, il conto dello Stato presso la Banca d’Italia. Fra riscosso e versato c’è quello che è già stato incassato ma è ancora per strada.":
    "The last step: the collected money reaches the Treasury, the State’s account at the Banca d’Italia. Between collected and transferred lies what has already been cashed but is still on its way.",
  IRPEF: "IRPEF",
  "L’imposta sul reddito delle persone fisiche, la principale imposta sui redditi individuali. Si paga a scaglioni su stipendi, pensioni e altri redditi: l’aliquota più alta vale solo per la parte di reddito sopra ogni soglia.":
    "The personal income tax, the main tax on individual incomes. It is paid in brackets on wages, pensions and other income: the higher rate applies only to the part of income above each threshold.",
  Scaglione: "Tax bracket",
  "Contributi sociali": "Social contributions",
  "I soldi che lavoratori, datori di lavoro e autonomi versano per pensioni e altre tutele, come malattia e disoccupazione. Vanno agli enti di previdenza come l’INPS, non al bilancio dello Stato, ma contano nella pressione fiscale.":
    "The money employees, employers and the self-employed pay for pensions and other protection, such as sickness and unemployment. It goes to social security bodies such as INPS, not to the State budget, but it counts in the tax burden.",
  "Entrate da imposte e contributi sociali registrate in un anno dalle amministrazioni pubbliche, divise per il PIL. Dice quanta parte del reddito del paese passa dal fisco, non quanto paga una singola persona.":
    "Revenue from taxes and social contributions recorded in a year by general government, divided by GDP. It says how much of the country’s income passes through the tax system, not how much any one person pays.",
  "Residuo fiscale": "Fiscal residual",
  "Entrate pubbliche attribuite a un territorio meno spese dello stesso territorio e anno. In Regioni il portale usa i Conti Pubblici Territoriali, esclude gli interessi e divide per gli abitanti al 1° gennaio: non misura quanto pagano e ricevono i residenti.":
    "Public revenue attributed to a territory minus spending for the same territory and year. On Regions, the portal uses the Territorial Public Accounts, excludes interest and divides by the population on 1 January: it does not measure how much residents pay and receive.",
  "Quanto le amministrazioni pubbliche (Stato, enti locali, enti di previdenza) devono ancora restituire a chi ha prestato loro i soldi, senza contare i prestiti fra di loro. È il debito misurato con le regole europee, spesso in rapporto al PIL.":
    "What general government (the State, local authorities, social security bodies) still has to repay to those who lent it money, leaving out loans between them. It is debt measured under the European rules, often as a share of GDP.",
  "Il costo dei prestiti: quello che lo Stato paga ogni anno a chi possiede i suoi titoli, come BTP e BOT, oltre a restituire la somma alla scadenza. È una spesa che non paga né servizi né investimenti.":
    "The cost of borrowing: what the State pays every year to the holders of its bonds, such as BTPs and BOTs, on top of repaying the sum at maturity. It is spending that pays for neither services nor investment.",
  "Il prodotto interno lordo è il valore dei beni e servizi finali prodotti in un paese in un anno, senza contare due volte i prodotti usati per farne altri. Serve da metro per confrontare debito e tasse fra paesi e anni diversi.":
    "Gross domestic product is the value of final goods and services produced in a country in a year, without counting products used to make others twice. It is a yardstick for comparing debt and taxes across countries and years.",
  "La crescita dei prezzi nel tempo: con gli stessi euro si comprano meno cose. Il sito la misura con l’indice ISTAT dei prezzi al consumo (NIC), che segue il paniere medio delle famiglie italiane.":
    "The rise in prices over time: the same euros buy fewer things. This site measures it with the ISTAT consumer price index (NIC), which follows the average basket of Italian households.",
  "Occupati, disoccupati, inattivi": "Employed, unemployed, inactive",
  "Occupato è chi nella settimana dell’indagine ha lavorato almeno un’ora, o aveva un lavoro da cui era solo assente; disoccupato chi non lavora, cerca e potrebbe cominciare entro due settimane; inattivo chi non è né l’uno né l’altro.":
    "Employed means having worked at least one hour in the survey week, or having a job and being only temporarily away from it; unemployed means not working, looking for work and able to start within two weeks; inactive means being neither.",
  "Il totale diviso per il numero di famiglie, o di persone. Bastano pochi patrimoni molto grandi per tirarla su: per questo, con la ricchezza, la media sta molto sopra la mediana.":
    "The total divided by the number of households, or of people. A few very large fortunes are enough to pull it up: that is why, for wealth, the average sits well above the median.",
  "Il valore della famiglia a metà classifica: se metti in fila tutte le famiglie dalla meno ricca alla più ricca, metà arriva fino a quel valore, l’altra metà da lì in su. Più famiglie possono avere lo stesso valore.":
    "The value of the household in the middle of the ranking: line up all households from the least to the most wealthy, and half reach up to that value, the other half from there upwards. Several households may have the same value.",
  Decile: "Decile",
  "Un decimo delle famiglie, messe in fila dalla meno alla più ricca: il primo decile è il 10% meno ricco, il decimo il 10% più ricco. Le soglie dicono quanto possiede la famiglia al confine fra un decile e l’altro.":
    "A tenth of households, lined up from the least to the most wealthy: the first decile is the least wealthy 10%, the tenth the wealthiest 10%. The thresholds say how much the household on the border between two deciles owns.",
  "Ricchezza netta": "Net wealth",
  "Tutto quello che una famiglia possiede, cioè case al valore di mercato, conti, titoli e quote di imprese, meno mutui e altri debiti. Sul sito si chiama anche patrimonio netto.":
    "Everything a household owns, that is homes at market value, accounts, securities and stakes in businesses, minus mortgages and other debts. On this site it is also called net assets.",
  "Ragioneria Generale dello Stato (MEF), glossario": "State General Accounting Department (MEF), glossary",
  "Legge n. 196 del 2009 sulla contabilità pubblica, articolo 21 (Normattiva)": "Law no. 196 of 2009 on public accounting, article 21 (Normattiva)",
  "Agenzia delle Entrate, aliquote e calcolo dell’IRPEF": "Agenzia delle Entrate (the revenue agency), IRPEF rates and calculation",
  "Eurostat, glossario e note metodologiche": "Eurostat, glossary and methodological notes",
  "ISTAT, indici dei prezzi al consumo": "ISTAT, consumer price indices",
  "Banca d’Italia, Conti distributivi sulla ricchezza delle famiglie": "Banca d’Italia, Distributional Wealth Accounts of households",
  "Conti Pubblici Territoriali, Presidenza del Consiglio dei Ministri": "Conti Pubblici Territoriali, Presidenza del Consiglio dei Ministri",
  "Per una c’è anche un esempio da toccare, con i numeri delle fonti ufficiali.":
    "For one of them there is also an example you can try, with figures from the official sources.",
  "Indice delle parole": "Index of words",
  "Una fascia di reddito fissata dalla legge, con l’aliquota IRPEF che vale solo per la parte di reddito dentro la fascia: non è una classe delle statistiche MEF sulle dichiarazioni. Dal {0}: {1}.":
    "A band of income set by law, whose IRPEF rate applies only to the part of income inside the band: it is not a class of the MEF statistics on tax returns. Since {0}: {1}.",
  "Prima una parola in tre domande, poi la {0} parola del sito: definizione, pagine dove la usiamo e fonte ufficiale.":
    "First, one word in three questions, then the {0} public-accounts word: definition, pages where we use it and official source.",
  "Prima una parola in tre domande, poi tutte le {0} parole del sito: definizione, pagine dove le usiamo e fonte ufficiale.":
    "First, one word in three questions, then all {0} public-accounts words: definitions, pages where we use them and official sources.",
  "Per {0} c’è anche un esempio da toccare, con i numeri delle fonti ufficiali.":
    "For {0} of them there is also an example you can try, with figures from the official sources.",
  "Indice delle {0} parole": "Index of the {0} words",
  "Tutte le {0} parole, in quattro gruppi": "All {0} words, in four groups",
  "Le definizioni sono scritte dal portale, in parole semplici: non sono citazioni. Ognuna segue l’uso che della parola fa una fonte ufficiale, quella scritta sotto la voce, e il collegamento porta alla sua pagina.":
    "The definitions are written by this portal, in plain words: they are not quotations. Each follows the way an official source uses the word, the one given under the entry, and the link takes you to that source’s page.",
  "Stima del portale con gli scaglioni in vigore dal {0}, senza detrazioni, addizionali o bonus: è l’IRPEF lorda, non l’imposta che paghi davvero. «Le mie tasse» mostra un’altra cosa, l’IRPEF netta che risulta dalle dichiarazioni, per classi di reddito che non sono gli scaglioni.":
    "Portal estimate with the brackets in force since {0}, with no deductions, local surtaxes or bonuses: it is gross IRPEF, not the tax you actually pay. “My taxes” shows something else, the net IRPEF reported in tax returns, by income classes that are not the brackets.",
  "Periodo:": "Period:",
  "Media e mediana del patrimonio netto per famiglia sono della Banca d’Italia (Conti distributivi sulla ricchezza, statistiche sperimentali), l’ultimo trimestre pubblicato di ogni anno. Il rapporto fra le due e il confronto con le soglie dei decili sono calcoli del portale.":
    "The average and median net wealth per household come from the Banca d’Italia (Distributional Wealth Accounts, experimental statistics), the last published quarter of each year. The ratio between the two and the comparison with the decile thresholds are portal calculations.",
  "Guarda con un esempio": "See it with an example",
  "Sul sito:": "On this site:",
  "Da dove vengono le definizioni": "Where the definitions come from",
  "Gli esempi usano gli stessi dati delle altre pagine: l’indice ISTAT dei prezzi, i conti distributivi della Banca d’Italia, il rendiconto dello Stato su BDAP e gli scaglioni IRPEF pubblicati dall’Agenzia delle Entrate. Ogni calcolo del portale è indicato come tale accanto al numero.":
    "The examples use the same data as the other pages: the ISTAT price index, the Banca d’Italia distributional accounts, the State’s final accounts on BDAP and the IRPEF brackets published by the Agenzia delle Entrate. Every portal calculation is labelled as such next to the figure.",
  "Esempio non disponibile: i dati che servono non ci sono in questo snapshot.": "Example not available: the data it needs are not in this snapshot.",
  "Esempio non disponibile: i dati non si sono caricati. Riprova ricaricando la pagina.":
    "Example not available: the data did not load. Try reloading the page.",
  "Chiudi l’esempio": "Close the example",
  "Sto caricando i dati…": "Loading the data…",
  "Anno di partenza:": "Starting year:",
  "L’indice ISTAT non copre il {0}.": "The ISTAT index does not cover {0}.",
  "servono nel {0} per comprare quello che nel {1} costava {2}.": "are needed in {0} to buy what cost {2} in {1}.",
  "Fonte: ISTAT": "Source: ISTAT",
  "Reddito imponibile:": "Taxable income:",
  "di IRPEF lorda stimata su {0} di reddito imponibile.": "of estimated gross IRPEF on {0} of taxable income.",
  "Aliquota marginale {0}: è quella sull’ultimo euro guadagnato. Aliquota media {1}: è l’imposta divisa per tutto il reddito.":
    "Marginal rate {0}: the rate on the last euro earned. Average rate {1}: the tax divided by the whole income.",
  "Senza reddito imponibile non c’è IRPEF da pagare.": "With no taxable income there is no IRPEF to pay.",
  "Passare allo scaglione successivo non fa pagare di più su tutto il reddito: l’aliquota più alta vale solo per la parte sopra la soglia.":
    "Moving into the next bracket does not make you pay more on your whole income: the higher rate applies only to the part above the threshold.",
  "Fonte degli scaglioni: Agenzia delle Entrate": "Source of the brackets: Agenzia delle Entrate",
  "Anno:": "Year:",
  "La Banca d’Italia non pubblica media e mediana per il {0}.": "The Banca d’Italia does not publish the average and the median for {0}.",
  "Fra {0} e {1} delle famiglie possiede meno della media.": "Between {0} and {1} of households own less than the average.",
  "è la mediana del {0}: il patrimonio netto della famiglia a metà classifica.":
    "is the median for {0}: the net wealth of the household in the middle of the ranking.",
  "La media è {0}, {1} volte la mediana: i patrimoni più grandi la tirano su.": "The average is {0}, {1} times the median: the largest fortunes pull it up.",
  "Fonte: Banca d’Italia": "Source: Banca d’Italia",
  "{0}\u00a0mld\u00a0€": "€{0}bn",
  "Il rendiconto non riporta entrate accertate per il {0}.": "The final accounts report no assessed revenue for {0}.",
  "versati in Tesoreria nel {0} ogni {1} di entrate accertate.": "transferred to the Treasury in {0} for every {1} of assessed revenue.",
  "In miliardi: {0} accertati, {1} riscossi, {2} versati.": "In billions: {0} assessed, {1} collected, {2} transferred.",
  "Entrate finali del rendiconto dello Stato (BDAP, Ragioneria Generale dello Stato), senza i nuovi prestiti, come nel resto del sito. La divisione per 100\u00a0€ è un calcolo del portale. Quello che non è stato riscosso non coincide con l’evasione: contano i tempi e le regole di contabilità.":
    "Final revenue from the State’s final accounts (BDAP, State General Accounting Department), excluding new borrowing, as on the rest of the site. Dividing by €100 is a portal calculation. What was not collected is not the same as evasion: timing and accounting rules matter.",
  "Il percorso voce per voce è in «Previsto e speso»": "The item-by-item path is in “Planned vs spent”",
  "non raggiunto": "not reached",
  "spese autorizzate": "authorised spending",
  "Il primo passo di una spesa: lo Stato si obbliga a pagare una somma, per esempio con un contratto, entro il limite autorizzato. Se a fine anno non è ancora pagata, resta fra i residui (spese impegnate e non pagate: un debito dello Stato).":
    "The first step of spending: the State binds itself to pay a sum, for example with a contract, within the authorised limit. If it is still unpaid at year end, it stays among the residui (spending committed but not paid: a debt of the State).",
  "I soldi usciti davvero dalle casse dello Stato. Il «pagato nell’anno» del sito riguarda le spese di quell’anno; quanto si paga sui residui (impegni degli anni precedenti non ancora saldati) è indicato a parte.":
    "The money that actually left the State’s coffers. This site’s “paid during the year” covers that year’s spending; what is paid on the residui (commitments from previous years not yet settled) is shown separately.",
  "Nelle fonti:": "In the sources:",
  "Rispetto al {0}, il paniere medio del {1} costa {2} in più.": "Compared with {0}, the average basket in {1} costs {2} more.",
  "Rispetto al {0}, il paniere medio del {1} costa {2} in meno.": "Compared with {0}, the average basket in {1} costs {2} less.",
  "Calcolo del portale sull’indice ISTAT dei prezzi al consumo (NIC), con base {0}, l’ultimo anno dell’indice: è il paniere medio del paese, non la spesa della tua famiglia. È la stessa formula del pulsante «Rivalutato a oggi», che porta le cifre agli euro dell’ultimo anno del rendiconto.":
    "Portal calculation on the ISTAT consumer price index (NIC), with {0}, the index’s latest year, as the base: it is the country’s average basket, not your household’s spending. It is the same formula as the “In today’s euros” button, which brings figures to the euros of the latest year of the final accounts.",
  "Oltre {0} delle famiglie possiede meno della media.": "More than {0} of households own less than the average.",
  "Al massimo {0} delle famiglie possiede meno della media.": "At most {0} of households own less than the average.",
  "In Debito pubblico gli interessi del {0} sono {1}: è la riga «Spese per interessi» dei saldi del bilancio, mentre qui «Interessi e oneri sul debito» è la voce «Oneri del debito pubblico» della spesa corrente. Sono due tabelle dello stesso rendiconto che classificano le voci in modo diverso, tutte e due previsioni definitive: non sono dati Eurostat.":
    "On the Public debt page, interest for {0} is {1}: that is the “Spese per interessi” line of the budget balances, while here “Interest and charges on the debt” is the item “Oneri del debito pubblico” of current spending. They are two tables of the same final accounts that classify items differently, both final appropriations: they are not Eurostat data.",
  "Nella home «Interessi e oneri sul debito» del {0} vale {1}: è la voce «Oneri del debito pubblico» della spesa corrente, mentre qui c’è la riga «Spese per interessi» dei saldi del bilancio. Sono due tabelle dello stesso rendiconto che classificano le voci in modo diverso, tutte e due previsioni definitive: non sono dati Eurostat.":
    "On the home page, “Interest and charges on the debt” for {0} is {1}: that is the item “Oneri del debito pubblico” of current spending, while here it is the “Spese per interessi” line of the budget balances. They are two tables of the same final accounts that classify items differently, both final appropriations: they are not Eurostat data.",
  "La cifra è come pubblicata, senza rivalutazione.": "The figure is as published, not revalued.",
  "{0}, debito in % del PIL": "{0}, debt as a % of GDP",
  "{0}, spesa per interessi nel bilancio dello Stato": "{0}, interest spending in the State budget",
  "{0}, {1}: il gruppo più grande": "{0}, {1}: the largest group",
  primo: "first",
  secondo: "second",
  terzo: "third",
  "Uno dei due anni è in euro come pubblicati e l’altro è rivalutato: fra due basi diverse la differenza non si calcola. Scegli due anni coperti dall’indice ISTAT dei prezzi, oppure torna a «Come pubblicato».":
    "One of the two years is in euros as published and the other is revalued: we don’t calculate a difference between two different bases. Pick two years covered by the ISTAT price index, or go back to “As published”.",
  "Il pulsante «Rivalutato a oggi» riporta le cifre degli anni passati al valore dell’ultimo anno con l’indice ISTAT dei prezzi, per confrontare anni lontani. È un calcolo del portale: il dato della fonte resta quello «Come pubblicato».":
    "The “In today’s euros” button brings past years’ figures to the value of the latest year with the ISTAT price index, so that distant years can be compared. It is a portal calculation: the source figure remains the “As published” one.",
  "aliquota {0}": "{0} rate",
  "come pubblicato": "as published",
  previsione: "projection",
  "Tutti i valori, dal più recente": "All values, latest first",
  Valore: "Value",
  "Frecce per cambiare anno, Maiuscolo e frecce per confrontare due anni; i valori sono nella tabella in «Dettagli, metodo e fonte».":
    "Arrow keys change the year, Shift and arrows compare two years; the values are in the table under “Details, method and source”.",
  "Tasse di tutti (fiscalità generale)": "Everyone’s taxes (general taxation)",
  "Scegli un anno sul grafico.": "Pick a year on the chart.",
  "Grafico a linee dal {0} al {1}, valori fra {2} e {3}.": "Line chart from {0} to {1}, values between {2} and {3}.",
  "Frecce per cambiare anno, Maiuscolo e frecce per confrontare due anni.": "Arrow keys change the year, Shift and arrows compare two years.",
  "Metà dai contributi, metà dalle tasse di tutti": "Half from contributions, half from everyone’s taxes",
  "{0}% dai contributi, {1}% dalle tasse di tutti": "{0}% from contributions, {1}% from everyone’s taxes",
  "Il {0} non si può rivalutare: la cifra resta come pubblicata.": "{0} cannot be revalued: the figure stays as published.",
  "Il {0} non si può rivalutare: l’indice ISTAT dei prezzi va dal {1} al {2}, quindi la cifra resta come pubblicata.":
    "{0} cannot be revalued: the ISTAT price index runs from {1} to {2}, so the figure stays as published.",
  // Il bilancio in 4 domande (src/site/budget-path.ts): la striscia del percorso fra le pagine.
  "Quanto resta da finanziare?": "How much is left to be financed?",
  "Il bilancio in 4 domande": "The budget in 4 questions",
  "Capitolo {0} di {1}": "Chapter {0} of {1}",
  "Continua: {0}": "Continue: {0}",
  // /europa: la spesa per funzione contro l’UE-27 e l'Italia sopra tutti gli altri Stati.
  "Ogni punto è il valore che Eurostat pubblica oggi per quell’anno, e la fonte può rivedere anche gli anni passati. Le linee tratteggiate sono aggregati (UE-27, area euro), non paesi. Le linee sottili chiare sono tutti gli altri Stati UE, per vedere dove sta l’Italia nel gruppo: se ne nominano solo il più alto e il più basso nell’ultimo anno, gli altri valori sono nella fonte Eurostat. I paesi che aggiungi prendono una linea propria: Germania, Francia, Spagna e Paesi Bassi con la loro tinta, la stessa su ogni pagina del sito, gli altri in grigio con il nome in fondo alla linea.":
    "Each point is the value Eurostat publishes today for that year, and the source may also revise past years. Dashed lines are aggregates (EU-27, euro area), not countries. The thin light lines are all the other EU countries, to show where Italy sits in the group: only the highest and the lowest in the latest year are named, the other values are in the Eurostat source. Countries you add get a line of their own: Germany, France, Spain and the Netherlands in their own colour, the same on every page of the site, the others in grey with the name at the end of the line.",
  "Valori Eurostat di oggi. UE-27 tratteggiata; in chiaro gli altri Stati, nominati il più alto e il più basso nel {0}.":
    "Eurostat values as of today. EU-27 dashed; the other countries in light grey, with the highest and the lowest in {0} named.",
  // L'anatomia condivisa delle schede: fila degli anni, confronto, interruttore degli euro di oggi, piede.
  // Le note sui salti delle serie (src/site/chart-notes.ts) e la spesa per abitante della home.
  "Nota sul grafico: calcolo del portale.": "Note on the chart: a portal calculation.",
  "{0}: {1}{2}\u00a0punti in un anno": "{0}: {1}{2}\u00a0points in one year",
  "Nota sul grafico: dal {0} al {1} la quota sale di {2}\u00a0punti percentuali, la variazione più ampia fra due anni della serie (calcolo del portale).":
    "Note on the chart: from {0} to {1} the share rises by {2}\u00a0percentage points, the largest change between two years in the series (a portal calculation).",
  "Nota sul grafico: dal {0} al {1} la quota scende di {2}\u00a0punti percentuali, la variazione più ampia fra due anni della serie (calcolo del portale).":
    "Note on the chart: from {0} to {1} the share falls by {2}\u00a0percentage points, the largest change between two years in the series (a portal calculation).",
  "circa {0}\u00a0€ di spese autorizzate per abitante · calcolo del portale": "about €{0} of authorised spending per resident · a portal calculation",
  "Spesa per abitante, calcolo del portale: le spese autorizzate del {0} (la cifra in cima, previsione definitiva) divise per {1} residenti in Italia al 1° gennaio {2} (Eurostat, demo_pjan, versione del {3}, letta il {4}), arrotondate alle decine di euro. La cifra è come pubblicata.":
    "Spending per resident, a portal calculation: authorised spending for {0} (the figure at the top, final appropriations) divided by {1} residents of Italy on 1 January {2} (Eurostat, demo_pjan, version of {3}, read on {4}), rounded to the nearest ten euros. The figure is as published.",
  // L'anatomia condivisa delle schede: fila degli anni, confronto, interruttore degli euro di oggi, piede.
  // /disuguaglianza: indice di Gini, rischio di povertà e classifica dei 27 Stati (Eurostat, EU-SILC).
  "L’indice passa da {0} a {1}: la differenza è in punti dell’indice, calcolo del portale.":
    "The index goes from {0} to {1}: the difference is in index points, a portal calculation.",
  "Dove andare adesso": "Where to go next",
  "Dal {0} al {1}, debito in % del PIL": "{0} to {1}, debt as % of GDP",
  "Le pubblicazioni della famiglia non sono disponibili in questo momento. Riprova ricaricando la pagina.":
    "This family’s publications are not available right now. Reload the page to try again.",
  "Le pubblicazioni non sono disponibili in questo momento. Riprova ricaricando la pagina.":
    "The publications are not available right now. Reload the page to try again.",
  "Uno dei due anni vale zero: una variazione percentuale da zero o verso zero non direbbe nulla.":
    "One of the two years is zero: a percentage change from or to zero would say nothing.",
  Disuguaglianza: "Inequality",
  // L'anatomia condivisa delle schede: fila degli anni, confronto, interruttore degli euro di oggi, piede.
  // /in-un-grafico: i conti pubblici, un fatto alla volta (insights-model.ts, in-un-grafico.ts).
  " e ": " and ",
  // La home sul modello A2 (src/site/home-model.ts, src/site/budget-items.ts, src/site/home-page.ts).
  "IRPEF, l’imposta sul reddito delle persone": "IRPEF, the personal income tax",
  "IVA, l’imposta su quello che si compra": "VAT, the tax on what you buy",
  "IRES, l’imposta sugli utili delle società": "IRES, the tax on company profits",
  "Imposte sostitutive sui redditi": "Substitute taxes on income",
  "Accise su carburanti ed energia": "Excise duties on fuel and energy",
  "Nel {0} lo Stato ha autorizzato {1} di spese e prevede {2} di entrate: {3} restano da finanziare.":
    "In {0} the State authorised {1} of spending and expects {2} of revenue: {3} is left to finance.",
  "Nel {0} lo Stato ha autorizzato {1} di spese e prevede {2} di entrate: le entrate coprono le spese.":
    "In {0} the State authorised {1} of spending and expects {2} of revenue: revenue covers spending.",
  "Da finanziare nel {0}": "Left to finance in {0}",
  "le spese autorizzate che le entrate previste non coprono": "the authorised spending that expected revenue does not cover",
  "{0} da finanziare": "{0} left to finance",
  "L’altra missione: {0}.": "The other spending area: {0}.",
  "Le altre {0} missioni insieme: {1}.": "The other {0} spending areas together: {1}.",
  "E dove vanno i {0}\u00a0miliardi?": "And where does the €{0}bn go?",
  "Il capitolo più grande, {0}": "The largest item, {0}",
  "L’entrata più grande, {0}": "The largest source, {0}",
  "Le altre imposte insieme: {0}. Le altre entrate (multe, dividendi, rimborsi): {1}.":
    "Other taxes together: {0}. Other revenue (fines, dividends, refunds): {1}.",
  "Fino al {0} restavano da finanziare fra {1} e {2} mld € l’anno.": "Until {0} between €{1}bn and €{2}bn a year was left to finance.",
  "Nel {0} {1}.": "In {0}, €{1}bn.",
  "Nel {0} {1}, e da allora mai meno di {2}.": "In {0}, €{1}bn, and never below €{2}bn since.",
  "Da finanziare, dal {0} al {1}": "Left to finance, {0} to {1}",
  "No.": "No.",
  "Da finanziare, anno per anno": "Left to finance, year by year",
  "Le entrate bastano per le spese?": "Does revenue cover spending?",
  "Debito pubblico a fine {0}": "Public debt at the end of {0}",
  "di tutte le amministrazioni pubbliche: Stato, enti locali, previdenza": "of all general government: State, local authorities, social security",
  "Il gruppo più grande, fine {0}": "The largest group, end of {0}",
  "{0}: {1} del debito": "{0}: {1} of the debt",

  "{0} · {1}": "{0} · {1}",
  "Interessi passivi nel {0}": "Interest payable in {0}",
  "di tutta la pubblica amministrazione, registrati quando maturano (Eurostat)": "of all general government, recorded as it accrues (Eurostat)",
  "In che forma è il debito? Fine {0}": "What form does the debt take? End of {0}",
  "Con quale durata è emesso il debito? Fine {0}": "What maturity is the debt issued with? End of {0}",
  "Debito in percentuale del PIL, {0}": "Debt as a percentage of GDP, {0}",
  "Debito pubblico in euro, anno per anno": "Public debt in euros, year by year",
  "Debito pubblico in percentuale del PIL, anno per anno": "Public debt as a percentage of GDP, year by year",
  "Interessi passivi di tutta la pubblica amministrazione, anno per anno": "Interest payable by all general government, year by year",
  "Interessi della PA": "General government interest",
  "Interessi autorizzati dal bilancio dello Stato, anno per anno": "Interest authorised by the State budget, year by year",
  "Autorizzati dallo Stato": "Authorised by the State",
  "In euro il debito è passato da {0} a {1}. In percentuale del PIL da {2} a {3}, con il salto più grande nel {4}.":
    "In euros the debt went from {0} to {1}. As a percentage of GDP from {2} to {3}, with the largest step in {4}.",
  "primo trimestre {0}": "first quarter of {0}",
  "secondo trimestre {0}": "second quarter of {0}",
  "terzo trimestre {0}": "third quarter of {0}",
  "quarto trimestre {0}": "fourth quarter of {0}",
  "1\u00a0mese": "1\u00a0month",
  "{0}\u00a0mesi": "{0}\u00a0months",
  "Tra il {0} e il {1} il prodotto interno lordo (PIL) reale italiano è cresciuto {2}{3}; nell’UE-27 {4}{5}.":
    "Between the {0} and the {1}, Italian real gross domestic product (GDP) grew by {2}{3}; in the EU-27 it grew by {4}{5}.",
  "Tra il {0} e il {1} il prodotto interno lordo (PIL) reale italiano {2}; nell’UE-27 {3}.":
    "Between the {0} and the {1}, Italian real gross domestic product (GDP) {2}; in the EU-27 it {3}.",
  "Nel {0} il PIL reale italiano supera quel livello {1}{2}.": "In {0} Italian real GDP is {1}{2} above that level.",
  "Nel {0} il PIL reale italiano è sotto quel livello {1}{2}.": "In {0} Italian real GDP is {1}{2} below that level.",
  "L’UE-27 c’era tornata nel {0}.": "The EU-27 had got back there in {0}.",
  "L’UE-27 non ci è ancora tornata.": "The EU-27 has not got back there yet.",
  "L’UE-27 non è mai scesa sotto quel livello.": "The EU-27 never fell below that level.",
  "Il PIL reale italiano torna sopra il livello del {0} nel": "Italian real GDP got back above its {0} level in",
  "Il PIL reale italiano, rispetto al livello del {0}": "Italian real GDP compared with its {0} level",
  "Non ancora tornato": "Not back yet",
  "Mai sceso sotto": "Never fell below",
  "Posizione dell’Italia fra i {0} paesi UE, dal {1} al {2}": "Italy’s place among the {0} EU countries, {1} to {2}",
  "In ordine dalla crescita più alta, che non vuol dire migliore. In testa: {0}, {1}.":
    "Ordered from the highest growth, which does not mean the best. At the top: {0}, {1}.",
  "La parte bassa della classifica: {0} paesi su {1}": "The lower part of the ranking: {0} of {1} countries",
  "I {0} paesi cresciuti meno e l’Italia, su {1}": "The {0} countries that grew least, and Italy, out of {1}",
  "Mostra solo {0} paesi": "Show only {0} countries",
  "Mostra tutti i {0} paesi": "Show all {0} countries",
  "Tutti i {0} paesi UE, dalla crescita più bassa alla più alta": "All {0} EU countries, from the lowest growth to the highest",
  "Periodi in cui la variazione del PIL italiano è stata più bassa di quella dell’UE-27": "Terms in which Italian GDP changed less than EU-27 GDP",
  "In tutti i periodi la variazione italiana è stata più bassa.": "In every term the Italian change was lower.",
  "L’eccezione è il periodo del governo {0}.": "The exception is the {0} government’s term.",
  "Le eccezioni sono i periodi dei governi {0}.": "The exceptions are the terms of the {0} governments.",
  "{0} → in carica · {1} fino al {2}": "{0} → in office · {1} until {2}",
  "{0} → {1} · {2}": "{0} → {1} · {2}",
  "Periodo troppo breve per un confronto fra trimestri.": "Term too short for a comparison between quarters.",
  "Confronto fra il {0} e il {1} · periodo parziale": "Comparison between {0} and {1} · partial term",
  "Confronto fra il {0} e il {1}": "Comparison between {0} and {1}",

  "Italia meno UE-27: {0}": "Italy minus EU-27: {0}",
  "Italia, dal {0} al {1}": "Italy, {0} to {1}",
  "crescita totale del PIL reale nel periodo: calcolo del portale": "total real GDP growth over the period: portal calculation",
  "PIL reale, indice {0} = 100: calcolo del portale sull’indice Eurostat. Dal trimestre più recente.":
    "Real GDP, index {0} = 100: portal calculation on the Eurostat index. From the most recent quarter.",
  "Variazione del PIL reale, %: calcolo del portale.": "Change in real GDP, %: portal calculation.",
  "Variazione del PIL reale dal {0} al {1}, %: calcolo del portale. Dalla più alta.":
    "Change in real GDP from {0} to {1}, %: portal calculation. From the highest.",
  Variazione: "Change",
  "Variazione del PIL reale fra i trimestri confrontati, %, e divario in punti percentuali: calcolo del portale. In ordine di tempo.":
    "Change in real GDP between the quarters compared, %, and gap in percentage points: portal calculation. In chronological order.",
  Trimestri: "Quarters",
  Durata: "Length",
  Divario: "Gap",
  "{0} (in carica)": "{0} (in office)",
  "Il grafico non è disponibile in questo momento. Riprova ricaricando la pagina.": "The chart is not available right now. Reload the page to try again.",
  // /lavoro sul modello A2 (labour-model.ts, labour-page.ts).
  "{0}\u00a0punti": "{0}\u00a0points",
  "Italia sotto l’UE-27 di": "Italy below the EU-27 by",
  "Italia sopra l’UE-27 di": "Italy above the EU-27 by",
  "Italia alla pari con l’UE-27:": "Italy level with the EU-27:",
  "Nel {0} in Italia lavorava {1} delle persone fra 15 e 64 anni; nell’UE-27 {2}.":
    "In the {0}, {1} of people aged 15 to 64 were employed in Italy; in the EU-27, {2}.",
  "Nell’UE-27 {0}: {1}\u00a0punti percentuali in più.": "In the EU-27, {0}: {1}\u00a0percentage points higher.",
  "Nell’UE-27 {0}: {1}\u00a0punti percentuali in meno.": "In the EU-27, {0}: {1}\u00a0percentage points lower.",
  "Nell’UE-27 la stessa quota, {0}.": "The EU-27 had the same share, {0}.",
  "Dal {0} al {1} il tasso italiano è rimasto fermo {2}.": "From {0} to {1} the Italian rate stayed at {2}.",
  "Dal {0} al {1} il tasso italiano è passato {2} {3}.": "From {0} to {1} the Italian rate went from {2} to {3}.",
  "Persone fra 15 e 64 anni che lavorano in Italia, {0}": "People aged 15 to 64 in work in Italy, {0}",
  "Tasso di occupazione in Italia, dal {0} al {1}": "Employment rate in Italy, from {0} to {1}",
  invariato: "unchanged",
  "UE-27 meno Italia: {0} nel {1}, {2} nel {3}.": "EU-27 minus Italy: {0} in {1}, {2} in {3}.",
  "Tassi Eurostat corretti per gli effetti stagionali. Variazioni e differenze in punti percentuali: calcoli del portale. Nel {0} la serie italiana ha una rottura segnalata da Eurostat: la linea si interrompe lì e il valore resta.":
    "Eurostat rates adjusted for seasonal effects. Changes and gaps in percentage points: portal calculations. In {0} the Italian series has a break flagged by Eurostat: the line stops there and the value stays.",
  "Tassi Eurostat corretti per gli effetti stagionali. Variazioni e differenze in punti percentuali: calcoli del portale.":
    "Eurostat rates adjusted for seasonal effects. Changes and gaps in percentage points: portal calculations.",
  "Donne, {0}: {1}": "Women, {0}: {1}",
  "Uomini: {0} {1}. Ognuno è confrontato con il dato UE-27 dello stesso sesso.": "Men: {0} {1}. Each group is compared with the EU-27 figure for the same sex.",
  "Su 100 persone fra 15 e 64 anni in Italia, {0}, non lavorano": "Out of 100 people aged 15 to 64 in Italy, {0}, not in work",
  "{0} sono disoccupate e {1} sono fuori dalle forze di lavoro (inattive); le altre {2} lavorano.":
    "{0} are unemployed and {1} are outside the labour force (inactive); the other {2} are in work.",
  "(b): rottura di serie segnalata da Eurostat.": "(b): break in series flagged by Eurostat.",
  "Tasso di occupazione fra 15 e 64 anni, in % della popolazione della stessa età (Eurostat); la distanza, UE-27 meno Italia in punti, è un calcolo del portale. Dal trimestre più recente. {0}":
    "Employment rate of people aged 15 to 64, as a % of the population of the same age (Eurostat); the gap, EU-27 minus Italy in points, is a portal calculation. Most recent quarter first. {0}",
  Distanza: "Gap",
  "UE-27 meno Italia": "EU-27 minus Italy",
  "Tasso di occupazione di donne e uomini fra 15 e 64 anni, in % della popolazione della stessa età e dello stesso sesso (Eurostat). Dal trimestre più recente. {0}":
    "Employment rate of women and men aged 15 to 64, as a % of the population of the same age and sex (Eurostat). Most recent quarter first. {0}",
  "Donne, Italia": "Women, Italy",
  "Donne, UE-27": "Women, EU-27",
  "Uomini, Italia": "Men, Italy",
  "Uomini, UE-27": "Men, EU-27",
  "Su 100 persone fra 15 e 64 anni, {0}. Occupate: tasso di occupazione Eurostat; disoccupate e inattive: calcoli del portale sui tassi Eurostat.":
    "Out of 100 people aged 15 to 64, {0}. Employed: Eurostat employment rate; unemployed and inactive: portal calculations on the Eurostat rates.",
  Gruppo: "Group",
  Occupate: "Employed",
  Disoccupate: "Unemployed",
  Inattive: "Inactive",
  "Il grafico non è disponibile: i valori sono nella tabella dei dettagli.": "The chart is not available: the values are in the details table.",
  "rottura di serie": "break in series",
  "Lo stesso rapporto all’inizio e alla fine: {0} del PIL.": "The same ratio at the start and at the end: {0} of GDP.",
  "{0}{1} {2} del PIL.": "From {0}{1} to {2} of GDP.",
  "Nel {0} imposte e contributi sociali erano {1} del prodotto interno lordo (PIL) in Italia e {2} nell’UE-27. Il confronto riguarda il paese, non le tasse pagate da ciascuno.":
    "In {0}, taxes and social contributions were {1} of gross domestic product (GDP) in Italy and {2} in the EU-27. This comparison is about the country, not the taxes paid by each person.",
  "Tasse e contributi in rapporto al PIL in Italia, {0}": "Taxes and contributions as a share of GDP in Italy, {0}",
  "Nell’UE-27 {0}: l’Italia è {1}\u00a0punti percentuali sopra.": "In the EU-27, {0}: Italy is {1}\u00a0percentage points higher.",
  "Nell’UE-27 {0}: l’Italia è {1}\u00a0punti percentuali sotto.": "In the EU-27, {0}: Italy is {1}\u00a0percentage points lower.",
  "Nell’UE-27 lo stesso rapporto, {0}.": "In the EU-27, the same ratio, {0}.",
  "Nel {0} l’Italia era {1}\u00a0punti percentuali sopra.": "In {0} Italy was {1}\u00a0percentage points higher.",
  "Nel {0} l’Italia era {1}\u00a0punti percentuali sotto.": "In {0} Italy was {1}\u00a0percentage points lower.",
  "Nel {0} erano alla pari.": "In {0} they were level.",
  "{0}: Italia {1}": "{0}: Italy {1}",
  "L’UE-27 non ha ancora un dato dopo il {0} ({1}): sul grafico la sua linea si ferma, non scende a zero.":
    "The EU-27 has no value yet after {0} ({1}): on the chart its line stops, it does not drop to zero.",
  "Anni in cui la pressione fiscale italiana era sotto quella dell’UE-27, dal {0} al {1}":
    "Years in which the Italian tax burden was below the EU-27’s, from {0} to {1}",
  "Più alto: {0}, {1}. Più basso: {2}, {3}.": "Highest: {0}, {1}. Lowest: {2}, {3}.",
  "Alla pari con l’Italia: {0}.": "Level with Italy: {0}.",
  "Paesi UE con una pressione fiscale più alta di quella italiana, {0}": "EU countries with a higher tax burden than Italy, {0}",
  "Più alto non vuol dire migliore né peggiore: è un rapporto, non un giudizio sui servizi o sulle politiche.":
    "Higher does not mean better or worse: it is a ratio, not a judgement on services or policies.",
  "{0} paesi su {1}, quelli con il rapporto più alto, {2}": "{0} countries out of {1}, those with the highest ratio, {2}",
  "{0} paesi su {1}, quelli con il rapporto più alto, e l’Italia, {2}": "{0} countries out of {1}, those with the highest ratio, and Italy, {2}",
  "La linea tratteggiata in ogni riga è l’UE-27: {0}. Italia meno UE-27: {1} di PIL.":
    "The dashed line in every row is the EU-27: {0}. Italy minus EU-27: {1} of GDP.",
  "{0}, in carica": "{0}, in office",
  "{0}, in carica: dal {1} al {2}": "{0}, in office: from {1} to {2}",
  "Il periodo è troppo breve per un confronto fra due anni.": "The period is too short for a comparison between two years.",
  "Il periodo è parziale: l’ultimo dato annuale è del {0}.": "The period is partial: the latest annual value is for {0}.",
  "Periodo troppo breve per un confronto fra due anni.": "Period too short for a comparison between two years.",
  "Imposte sui redditi delle società in Italia, {0}": "Taxes on company income in Italy, {0}",
  "{0} del PIL": "{0} of GDP",
  "Nell’UE-27 {0}: in Italia questa voce vale {1}\u00a0punti di PIL in meno.": "In the EU-27, {0}: in Italy this item is {1}\u00a0GDP points lower.",
  "Nell’UE-27 {0}: in Italia questa voce vale {1}\u00a0punti di PIL in più.": "In the EU-27, {0}: in Italy this item is {1}\u00a0GDP points higher.",
  "Imposte sui redditi delle società, % del PIL, {0}": "Taxes on company income, % of GDP, {0}",

  "Nessuno dei {0} dati è segnato come provvisorio da Eurostat.": "None of the {0} values is marked as provisional by Eurostat.",
  "{0}% del PIL": "{0}% of GDP",
  "Pressione fiscale, % del PIL (Eurostat); la differenza, Italia meno UE-27 in punti, è un calcolo del portale. Dall’anno più recente; «n.d.»: dato non ancora pubblicato.":
    "Tax burden, % of GDP (Eurostat); the gap, Italy minus EU-27 in points, is a portal calculation. From the latest year; «n/a»: value not yet published.",
  Differenza: "Gap",
  "Pressione fiscale dei 27 paesi UE nel {0}, % del PIL (Eurostat), dal rapporto più alto: il primo è il valore più alto, non il migliore. L’UE-27 ({1}) è un aggregato e non entra nell’elenco.":
    "Tax burden of the 27 EU countries in {0}, % of GDP (Eurostat), from the highest ratio: first means the highest value, not the best. The EU-27 ({1}) is an aggregate and is not listed.",
  "Pressione fiscale italiana all’inizio e alla fine del periodo di ogni governo, % del PIL (Eurostat), e variazione in punti: calcolo del portale. In ordine di tempo.":
    "Italian tax burden at the start and at the end of each government’s period, % of GDP (Eurostat), and change in points: portal calculation. In order of time.",
  Anni: "Years",
  Inizio: "Start",
  "Imposte sui redditi o profitti delle società (D51B_C2), % del PIL, {0} (Eurostat). (p): dato provvisorio.":
    "Taxes on the income or profits of corporations (D51B_C2), % of GDP, {0} (Eurostat). (p): provisional value.",
  // /europa sul modello A2 (src/site/europe-page-model.ts).
  "La spesa pubblica italiana è più alta che negli altri paesi UE?": "Is Italian public spending higher than in other EU countries?",
  "La spesa pubblica in rapporto al PIL dal 2000, l’Italia accanto all’UE-27 e agli altri paesi, e le voci in cui si concentra la differenza. Dati Eurostat.":
    "Public spending as a share of GDP since 2000, Italy alongside the EU-27 and the other countries, and the functions that account for the difference. Eurostat data.",
  "Nel {0} la spesa delle amministrazioni pubbliche era {1} del prodotto interno lordo (PIL) in Italia e {2} nell’UE-27. Stesso anno e stessa definizione per tutti i paesi.":
    "In {0}, general government spending was {1} of gross domestic product (GDP) in Italy and {2} in the EU-27. Same year and same definition for every country.",
  "Nessuno degli altri {0} paesi ha una quota più alta.": "None of the other {0} countries has a higher share.",
  "Un solo paese su {0} ha una quota più alta.": "Only one country out of {0} has a higher share.",
  "{0} degli altri {1} paesi hanno una quota più alta.": "{0} of the other {1} countries have a higher share.",
  "Spesa pubblica in Italia in rapporto al PIL, {0}": "Public spending in Italy as a share of GDP, {0}",
  "Spesa pubblica, % del PIL, {0}: {1} paesi su {2} e l’UE-27": "Public spending, % of GDP, {0}: {1} of {2} countries and the EU-27",
  "Nel grafico: la quota più alta ({0}) e la più bassa ({1}), {2}, l’Italia": "In the chart: the highest share ({0}) and the lowest ({1}), {2}, Italy",
  " e i paesi più vicini all’Italia in classifica ({0})": " and the countries closest to Italy in the ranking ({0})",
  ", con l’UE-27 al suo posto. Tutti i {0} paesi sono nella tabella dei dettagli.":
    ", with the EU-27 in its place. All {0} countries are in the details table.",
  "Nessuno dei dati del grafico è segnato come provvisorio da Eurostat.": "None of the values in the chart is marked as provisional by Eurostat.",
  "L’UE-27 ha il dato dal {0}: prima c’è solo la linea dell’Italia, e quegli anni non entrano nel conto.":
    "The EU-27 has data from {0}: before that there is only Italy’s line, and those years are not counted.",
  "Anni in cui la spesa pubblica italiana era sopra quella dell’UE-27, dal {0} al {1}":
    "Years in which Italian public spending was above the EU-27’s, from {0} to {1}",
  "Il valore italiano più alto della serie è del {0}: {1} del PIL.": "The highest Italian value in the series is from {0}: {1} of GDP.",
  " ciascuna": " each",
  "Poi {0}, {1}.": "Then {0}, {1}.",
  "Nessuna voce sotto l’UE-27.": "No function below the EU-27.",
  "Nessuna voce sopra l’UE-27.": "No function above the EU-27.",
  "Sotto l’UE-27 soprattutto {0}, {1}{2}.": "Below the EU-27 above all {0}, {1}{2}.",
  "Sopra l’UE-27 soprattutto {0}, {1}{2}.": "Above the EU-27 above all {0}, {1}{2}.",
  "Differenze nella quota sul PIL, non nella qualità dei servizi.": "Differences in the share of GDP, not in the quality of services.",
  "{0}, Italia meno UE-27, in punti di PIL, {1}": "{0}, Italy minus EU-27, in points of GDP, {1}",
  "Italia meno UE-27, per voce, punti di PIL, {0}: le {1} differenze più grandi su {2}":
    "Italy minus EU-27, by function, points of GDP, {0}: the {1} largest differences of {2}",
  "Spesa delle amministrazioni pubbliche dei 27 paesi UE nel {0}, % del PIL (Eurostat), dalla quota più alta: la prima è la più alta, non la migliore. L’UE-27, in fondo, è un aggregato e non entra nell’ordine. (p): dato provvisorio.":
    "General government spending of the 27 EU countries in {0}, % of GDP (Eurostat), from the highest share: first means the highest, not the best. The EU-27, at the bottom, is an aggregate and is not ranked. (p): provisional value.",
  "{0}\u00a0punti in più": "{0}\u00a0points more",
  "{0}\u00a0punti in meno": "{0}\u00a0points less",
  "Spesa pubblica, % del PIL (Eurostat); la differenza, Italia meno UE-27 in punti, è un calcolo del portale. Dall’anno più recente; «n.d.»: dato non pubblicato.":
    "Public spending, % of GDP (Eurostat); the gap, Italy minus EU-27 in points, is a portal calculation. From the latest year; «n/a»: value not published.",
  "Spesa pubblica per voce (funzioni COFOG) nel {0}, % del PIL (Eurostat), e la differenza Italia meno UE-27 in punti: calcolo del portale. Dalla differenza più alta.":
    "Public spending by function (COFOG) in {0}, % of GDP (Eurostat), and the gap Italy minus EU-27 in points: portal calculation. From the largest gap.",
  "Quanto distano i redditi alti da quelli bassi?": "How far apart are high and low incomes?",
  "Il rapporto S80/S20 contro l’UE-27 e i 27 Stati, come si dividono 100 euro di reddito e quante persone sono a rischio di povertà. Dati Eurostat (EU-SILC).":
    "The S80/S20 ratio against the EU-27 and the 27 countries, how €100 of income is divided and how many people are at risk of poverty. Eurostat data (EU-SILC).",
  "indagine {0} (redditi {1})": "{0} survey ({1} incomes)",
  "Con i redditi del {0} (indagine {1}), il 20% più ricco delle persone in Italia ha ricevuto in tutto {2} volte il reddito del 20% più povero; nell’UE-27 il rapporto è {3}.":
    "On {0} incomes ({1} survey), the richest 20% of people in Italy received in total {2} times the income of the poorest 20%; the EU-27 ratio is {3}.",
  "L’Italia è {0} a pari merito su {1} paesi UE, dal rapporto più alto: posizione calcolata dal portale.":
    "Italy ranks joint {0} of {1} EU countries, from the highest ratio: a ranking calculated by the portal.",
  "L’Italia è {0} su {1} paesi UE, dal rapporto più alto: posizione calcolata dal portale.":
    "Italy ranks {0} of {1} EU countries, from the highest ratio: a ranking calculated by the portal.",

  "Nell’UE-27 il rapporto è {0}.": "In the EU-27 the ratio is {0}.",

  "non si può confrontare": "cannot be compared",
  "è salita del {0}%": "rose by {0}%",
  "è scesa del {0}%": "fell by {0}%",
  "è rimasta uguale": "stayed the same",
  "Media stimata del quinto più povero, euro correnti, redditi {0} e {1}": "Estimated mean of the poorest fifth, current euros, {0} and {1} incomes",
  "{0} → {1}": "€{0} → {1}",
  "Nello stesso periodo la media stimata del quinto più povero {0}; quella del più ricco {1}, da {2} a {3}.":
    "Over the same period the estimated mean of the poorest fifth {0}; that of the richest {1}, from €{2} to {3}.",
  "Nella prima indagine EU-SILC, nel {0}, il rapporto era {1}.": "In the first EU-SILC survey, in {0}, the ratio was {1}.",
  "Le medie sono stime del portale: usano le quote arrotondate di Eurostat, quindi sono approssimate. Sono euro correnti, non corretti per l’inflazione: un aumento non significa per forza poter comprare di più. Formula e dati nei dettagli.":
    "The means are portal estimates based on rounded Eurostat shares, so they are approximate. They are current euros, not adjusted for inflation: an increase does not always mean being able to buy more. Formula and data are in the details.",
  "Al quinto più ricco, ogni 100\u00a0€ di reddito, {0}": "To the richest fifth, out of every €100 of income, {0}",
  "Al quinto più povero {0}. Ogni quinto è un quinto delle persone, ordinate per reddito; le cinque quote pubblicate sommano {1}.":
    "To the poorest fifth {0}. Each fifth is a fifth of the people, sorted by income; the five published shares add up to {1}.",
  "Su 100\u00a0€ di reddito disponibile equivalente, {0}": "Out of €100 of equivalised disposable income, {0}",
  "Rapporto S80/S20 dei 27 paesi UE, {0} (Eurostat), dal più alto: il primo è il più alto, non il peggiore. Le posizioni sono un calcolo del portale; «=» vuol dire a pari merito. L’UE-27, in fondo, è un aggregato e non entra nell’ordine. Note di Eurostat: (p) provvisorio, (b) interruzione di serie, (e) stimato.":
    "S80/S20 ratio of the 27 EU countries, {0} (Eurostat), from the highest: first is the highest, not the worst. The ranks are a portal calculation; «=» means joint rank. The EU-27, at the bottom, is an aggregate and is not ranked. Eurostat flags: (p) provisional, (b) break in series, (e) estimated.",
  "S80/S20": "S80/S20",
  "Rapporto S80/S20 per anno d’indagine (Eurostat); i redditi sono quelli dell’anno prima. Dall’indagine più recente; «n.d.»: dato non pubblicato; (b) interruzione di serie, (e) stimato.":
    "S80/S20 ratio by survey year (Eurostat); incomes are those of the previous year. From the latest survey; «n/a»: value not published; (b) break in series, (e) estimated.",
  "Reddito disponibile equivalente medio e quote dei due quinti estremi (Eurostat), con le medie stimate dal portale: media × 5 × quota ÷ 100, euro correnti. Per anno del reddito, dal più recente.":
    "Mean equivalised disposable income and the shares of the two outer fifths (Eurostat), with the means estimated by the portal: mean × 5 × share ÷ 100, current euros. By income year, from the latest.",
  "Media nazionale, €": "National mean, €",
  "Quota del quinto più povero": "Poorest fifth’s share",
  "Media stimata, €": "Estimated mean, €",
  "Quota del quinto più ricco": "Richest fifth’s share",
  "Quota del reddito disponibile equivalente di ogni quinto in Italia, {0} (Eurostat), in euro su 100. La somma delle quote pubblicate, arrotondate a un decimale, è nell’ultima riga.":
    "Share of equivalised disposable income of each fifth in Italy, {0} (Eurostat), in euros out of 100. The sum of the published shares, rounded to one decimal, is in the last row.",
  Quinto: "Fifth",
  Somma: "Sum",
  "Persone a rischio di povertà, % della popolazione (Eurostat), per anno d’indagine; i redditi sono quelli dell’anno prima. Dall’indagine più recente; «n.d.»: dato non pubblicato; (b) interruzione di serie.":
    "People at risk of poverty, % of the population (Eurostat), by survey year; incomes are those of the previous year. From the latest survey; «n/a»: value not published; (b) break in series.",
  "Soglia di rischio di povertà in Italia, euro l’anno (Eurostat): il 60% del reddito mediano, per una persona sola e per due adulti con due figli sotto i 14 anni. Dall’indagine più recente.":
    "At-risk-of-poverty threshold in Italy, euros a year (Eurostat): 60% of median income, for a single adult and for two adults with two children under 14. From the latest survey.",
  "Persona sola, €": "Single adult, €",
  "Due adulti e due figli, €": "Two adults and two children, €",
  "Quinto più povero": "Poorest fifth",
  "2° quinto": "Second fifth",
  "3° quinto": "Third fifth",
  "4° quinto": "Fourth fifth",
  "Quinto più ricco": "Richest fifth",
  "indagine {0}": "{0} survey",
  rapporto: "ratio",
  "redditi {0}": "{0} incomes",
  "Persona sola": "Single adult",
  "Indagine (redditi)": "Survey (incomes)",
  "{0} (redditi {1})": "{0} ({1} incomes)",
  // /pensioni sul modello A2 (src/site/pensions-model.ts).
  "Quanto pesano le pensioni?": "How much do pensions weigh?",
  "La spesa pensionistica in % del PIL contro l’UE-27, le pensioni che formano il totale e i beneficiari per 100 occupati in quattro paesi. Dati Eurostat.":
    "Pension spending as % of GDP against the EU-27, the pensions that make up the total and beneficiaries per 100 employed people in four countries. Eurostat data.",
  Vecchiaia: "Old age",
  Superstiti: "Survivors",
  Invalidità: "Disability",
  " (dato provvisorio)": " (provisional)",
  "In Italia sono {0}.": "In Italy that is {0}.",
  "Nel {0} la spesa per pensioni vale {1} del PIL in Italia, contro {2} nell’UE-27{3}.":
    "In {0} pension spending is {1} of GDP in Italy, against {2} in the EU-27{3}.",
  ", dato provvisorio": ", provisional",
  ", dato stimato": ", estimated",
  "In euro, la spesa italiana è {0}.": "In euros, Italian spending is {0}.",
  "Spesa per pensioni in Italia, {0}, in % del PIL": "Pension spending in Italy, {0}, as % of GDP",
  "Nell’UE-27 {0}{1}.": "In the EU-27, {0}{1}.",
  "Spesa per pensioni in % del PIL, {0}": "Pension spending as % of GDP, {0}",
  "In Italia il peso è {0} del PIL sia nel {1} sia nel {2}.": "In Italy the share is {0} of GDP both in {1} and in {2}.",
  "In Italia il peso passa {0} del PIL nel {1} {2} nel {3}.": "In Italy the share goes from {0} of GDP in {1} to {2} in {3}.",
  "Il {0} è l’anno con la quota più alta.": "{0} is the year with the highest share.",
  "Dal {0}, il primo anno con il dato dell’UE-27, l’Italia è sopra l’UE-27 in tutti i {1} anni.":
    "Since {0}, the first year with EU-27 data, Italy is above the EU-27 in all {1} years.",
  "Dal {0}, il primo anno con il dato dell’UE-27, l’Italia è sopra l’UE-27 in {1} anni su {2}.":
    "Since {0}, the first year with EU-27 data, Italy is above the EU-27 in {1} years out of {2}.",
  "Spesa per pensioni in Italia, % del PIL, {0} e {1}": "Pension spending in Italy, % of GDP, {0} and {1}",

  "Spesa per pensioni in Italia, {0}, miliardi di euro": "Pension spending in Italy, {0}, billion euros",

  "nota di Eurostat «{0}»": "Eurostat note «{0}»",
  "occupati: {0}, {1}": "employment: {0}, {1}",
  "beneficiari: {0}, {1}": "beneficiaries: {0}, {1}",
  "Note di Eurostat per il {0}: {1}.": "Eurostat notes for {0}: {1}.",
  "Per il {0} Eurostat non mette note su questi dati.": "For {0} Eurostat adds no notes to these data.",
  "{0} in {1}": "{0} in {1}",
  "Beneficiari di pensione in Italia ogni 100 occupati da 15 a 64 anni, {0}": "Pension beneficiaries in Italy per 100 employed people aged 15 to 64, {0}",
  "Il rapporto è {0}. Rapporto calcolato dal portale fra due conteggi diversi: non dice chi finanzia le pensioni.":
    "The ratio is {0}. A ratio calculated by the portal between two different counts: it does not say who funds pensions.",
  "Beneficiari di pensione ogni 100 occupati da 15 a 64 anni, {0}": "Pension beneficiaries per 100 employed people aged 15 to 64, {0}",
  "Da dove arrivano i soldi della protezione sociale? {0}": "Where does the money for social protection come from? {0}",
  "{0}, entrate di tutta la protezione sociale": "{0}, receipts of all social protection",
  "In tutto {0}. Quote sul totale: calcolo del portale.": "{0} in all. Shares of the total: portal calculation.",
  "{0}% · {1}": "{0}% · {1}",
  "Spesa per pensioni in % del PIL (Eurostat, ESSPROS), dall’anno più recente. «n.d.»: dato non pubblicato; note di Eurostat: (p) provvisorio, (e) stimato, (b) interruzione di serie.":
    "Pension spending as % of GDP (Eurostat, ESSPROS), from the latest year. «n/a»: value not published; Eurostat notes: (p) provisional, (e) estimated, (b) break in series.",

  "Miliardi di euro": "Billion euros",
  "Totale pensioni": "Total pensions",

  "Beneficiari di pensione al 31 dicembre e occupati da 15 a 64 anni, media dei quattro trimestri, {0}, in milioni di persone (Eurostat); il rapporto per 100 occupati è un calcolo del portale. Note di Eurostat: (d) definizione diversa da quella europea, (e) stimato, (b) interruzione di serie.":
    "Pension beneficiaries on 31 December and employed people aged 15 to 64, average of the four quarters, {0}, in millions of people (Eurostat); the ratio per 100 employed is a portal calculation. Eurostat notes: (d) definition differs from the European one, (e) estimated, (b) break in series.",
  "Beneficiari, milioni": "Beneficiaries, millions",
  "Occupati, milioni": "Employed, millions",
  "Per 100 occupati": "Per 100 employed",
  "Entrate di tutta la protezione sociale in Italia, {0} (Eurostat, ESSPROS): miliardi di euro e quota sul totale, calcolo del portale.":
    "Receipts of all social protection in Italy, {0} (Eurostat, ESSPROS): billion euros and share of the total, portal calculation.",
  // /redditi sul modello A2 (src/site/income-model.ts, src/site/income-page.ts)
  "Come si distribuiscono i redditi dichiarati?": "How is reported income distributed?",
  "Cinque fasce del reddito complessivo dichiarato, le classi per età con la media dove si può calcolare e la classe ufficiale di un reddito. Dati MEF, Dipartimento delle Finanze.":
    "Five bands of reported total income, the classes by age with the mean where it can be calculated, and the official class of an income. MEF Dipartimento delle Finanze data.",
  "oltre i 64 anni": "over 64",
  "fra {0} e {1} anni": "aged {0} to {1}",
  "Fino a {0}": "Up to {0}",
  "Oltre {0}": "Over {0}",
  "Oltre {0}, fino a {1}": "Over {0}, up to {1}",
  "fra {0} e {1}": "between {0} and {1}",
  "qualsiasi importo": "any amount",
  "{0}–{1}\u00a0€": "€{0} to {1}",
  "{0}–{1} anni": "Ages {0} to {1}",
  "{0}–{1}%": "{0} to {1}%",
  "{0}–{1}": "{0} to {1}",
  "meno della metà": "less than half",
  "più della metà": "more than half",
  "Contribuenti con un reddito complessivo fino a {0}, anno d’imposta {1}": "Taxpayers with total income up to {0}, {1} tax year",
  "Su {0} contribuenti. Le dichiarazioni sono state presentate nel {1}.": "Out of {0} taxpayers. The returns were filed in {1}.",
  "Su {0} contribuenti: {1}. Le dichiarazioni sono state presentate nel {2}.": "Out of {0} taxpayers: {1}. The returns were filed in {2}.",

  "Classi MEF comprese: da «{0}» a «{1}» ({2} classi). Contribuenti: {3}.": "MEF classes included: from «{0}» to «{1}» ({2} classes). Taxpayers: {3}.",
  "Classi MEF comprese: da «{0}» a «{1}» ({2} classi). Contribuenti: {3}, perché il MEF non pubblica alcune celle con pochi contribuenti.":
    "MEF classes included: from «{0}» to «{1}» ({2} classes). Taxpayers: {3}, because the MEF does not publish some cells with few taxpayers.",
  "Nel {0} circa {1} contribuenti su 100 hanno dichiarato fino a {2} di reddito complessivo. Le dichiarazioni sono quelle presentate nel {3}.":
    "In {0}, about {1} in every 100 taxpayers reported total income of up to {2}. These are the tax returns filed in {3}.",
  "Nel {0} fra {1} e {2} contribuenti su 100 hanno dichiarato fino a {3} di reddito complessivo. Le dichiarazioni sono quelle presentate nel {4}.":
    "In {0}, between {1} and {2} in every 100 taxpayers reported total income of up to {3}. These are the tax returns filed in {4}.",
  "Media: {0}.": "Mean: {0}.",
  "La media si può calcolare solo dove il MEF pubblica tutti gli importi: {0}.": "The mean can be calculated only where the MEF publishes every amount: {0}.",
  "La media non si può calcolare per nessuna età: il MEF non pubblica tutti gli importi.":
    "The mean cannot be calculated for any age group: the MEF does not publish every amount.",
  "Classe della mediana {0}, anno d’imposta {1}": "Median class for taxpayers {0}, {1} tax year",
  "Classi del reddito complessivo per età, {0}, euro l’anno": "Total-income classes by age, {0}, euros a year",
  "mediana {0}": "median {0}",
  "Media non disponibile: il MEF non pubblica tutti gli importi di questa età.":
    "Mean not available: the MEF does not publish every amount for this age group.",
  "Media {0} (calcolo del portale).": "Mean {0} (portal calculation).",
  "Le classi ufficiali del reddito complessivo, anno d’imposta {0}": "The official total-income classes, {0} tax year",
  "{0} classi": "{0} classes",
  "Da «{0}» a «{1}» euro, di ampiezze diverse; l’ultima non ha un limite superiore.":
    "From «{0}» to «{1}» euros, of different widths; the last one has no upper limit.",

  Fascia: "Band",
  "Classi MEF": "MEF classes",
  Contribuenti: "Taxpayers",
  "Classi che possono contenere P10, quartili, mediana e P90 del reddito complessivo, per età, anno d’imposta {0}: calcolo del portale sui conteggi MEF, non importi esatti. Media: ammontare MEF diviso per i contribuenti, solo dove il MEF pubblica tutti gli importi.":
    "Classes that can contain P10, the quartiles, the median and P90 of total income, by age, {0} tax year: portal calculation on MEF counts, not exact amounts. Mean: MEF amount divided by taxpayers, only where the MEF publishes every amount.",
  Età: "Age",
  "Primo quartile": "First quartile",
  "Terzo quartile": "Third quartile",
  "Contribuenti per classe di reddito complessivo e per età, anno d’imposta {0}, come li pubblica il MEF. «n.d.»: cella non pubblicata, non uno zero.":
    "Taxpayers by total-income class and age, {0} tax year, as published by the MEF. «n/a»: cell not published, not a zero.",
  "Classe MEF": "MEF class",
  "Le {0} classi ufficiali MEF, anno d’imposta {1}: contribuenti di tutte le età e reddito medio della classe (ammontare MEF diviso per i contribuenti, calcolo del portale; «n.d.» dove il MEF non pubblica tutte le celle).":
    "The {0} official MEF classes, {1} tax year: taxpayers of all ages and the class’s mean income (MEF amount divided by taxpayers, portal calculation; «n/a» where the MEF does not publish every cell).",
  "Reddito medio": "Mean income",
  "Comprende solo i redditi pari a zero.": "It contains only incomes equal to zero.",
  "Comprende i redditi sotto {0}.": "It contains incomes below {0}.",
  "Comprende i redditi oltre {0}: la classe non ha un limite superiore.": "It contains incomes over {0}: the class has no upper limit.",
  "Comprende i redditi da {0} incluso fino a zero escluso.": "It contains incomes from {0} included up to zero excluded.",
  "Comprende i redditi oltre {0} e fino a {1} incluso.": "It contains incomes over {0} and up to {1} included.",
  "Nell’anno d’imposta {0} questa classe conta {1} contribuenti, di tutte le età.": "In the {0} tax year this class has {1} taxpayers, of all ages.",
  "Nell’anno d’imposta {0} questa classe conta fra {1} e {2} contribuenti, di tutte le età: il MEF non pubblica alcune celle con pochi contribuenti.":
    "In the {0} tax year this class has between {1} and {2} taxpayers, of all ages: the MEF does not publish some cells with few taxpayers.",
  "{0}: classe MEF «{1}»": "{0}: MEF class «{1}»",
  "Nella prima domanda sta nella fascia «{0}».": "In the first question it falls in the band «{0}».",
  "Il reddito medio della classe non si può calcolare: il MEF non pubblica tutti i suoi importi.":
    "The class’s mean income cannot be calculated: the MEF does not publish all its amounts.",
  "Reddito medio della classe: {0} (ammontare MEF diviso per i contribuenti, calcolo del portale).":
    "Mean income of the class: {0} (MEF amount divided by taxpayers, portal calculation).",
  "Scrivi un reddito complessivo annuo, anche zero o negativo, per vedere la classe MEF che lo contiene.":
    "Type an annual total income, even zero or negative, to see the MEF class that contains it.",
  "Questo non è un importo: scrivi solo cifre, per esempio 25.000 oppure −1.500.": "This is not an amount: type digits only, for example 25,000 or −1,500.",
  "Non è stato possibile caricare le classi MEF: la ricerca non è disponibile. Ricarica la pagina per riprovare, oppure apri i file originali nei dettagli.":
    "The MEF classes could not be loaded: the search is not available. Reload the page to try again, or open the original files in the details.",
  // /le-mie-tasse sul modello A2 (src/site/taxes-model.ts, src/site/taxes-page.ts)
  "L’IRPEF netta dichiarata ogni 100\u00a0euro di reddito, nelle cinque fasce e nella classe di un reddito. Dati MEF, Dipartimento delle Finanze.":
    "Net IRPEF reported per €100 of income, in five bands and in the class of a given income. MEF Dipartimento delle Finanze data.",
  "Quanto pesa l’IRPEF sui redditi dichiarati?": "How much IRPEF is reported relative to declared income?",
  "fino a {0}\u00a0euro": "up to {0}\u00a0euros",
  "oltre {0}\u00a0euro": "above {0}\u00a0euros",
  "oltre {0} e fino a {1}\u00a0euro": "over {0} and up to {1}\u00a0euros",
  "Per il {0} risultano circa {1}\u00a0euro di IRPEF netta dichiarata ogni 100\u00a0euro di reddito complessivo, esclusi gli affitti tassati a parte. Sono {2}\u00a0miliardi di imposta su {3}\u00a0miliardi di reddito: un rapporto fra totali, non la percentuale dovuta da ciascuno.":
    "For tax year {0}, declared net IRPEF is about €{1} per €100 of total income, excluding rents taxed separately. That is €{2}\u00a0billion of tax on €{3}\u00a0billion of income: a ratio of totals, not each person’s tax rate.",
  "IRPEF netta ogni 100\u00a0€ di reddito complessivo al netto della cedolare secca, anno d’imposta {0}":
    "Net IRPEF per €100 of total income excluding rents taxed separately, {0} tax year",
  "Rapporto fra due totali ufficiali MEF delle dichiarazioni presentate nel {0}: non è l’aliquota di ogni contribuente.":
    "Ratio of two official MEF totals from the returns filed in {0}: it is not every taxpayer’s tax rate.",
  "Due totali dalle stesse dichiarazioni, anno d’imposta {0}, miliardi di euro": "Two totals from the same tax returns, {0} tax year, billion euros",
  "La somma delle {0} classi dà lo stesso totale dell’imposta netta.": "The {0} classes add up to the same net tax total.",
  "in meno": "less",
  "in più": "more",
  "La somma delle imposte nette delle {0} classi dà {1}\u00a0migliaia di euro, {2}\u00a0migliaia {3} del totale ufficiale: il MEF arrotonda ogni importo alle migliaia. Il portale usa il totale ufficiale e non corregge nessuna classe.":
    "The net tax of the {0} classes adds up to {1}\u00a0thousand euros, {2}\u00a0thousand {3} than the official total: the MEF rounds every amount to the thousand. The portal uses the official total and does not adjust any class.",
  "Nelle tre fasce intermedie è {0}, {1} e {2}\u00a0euro.": "In the three middle bands it is {0}, {1} and {2}\u00a0euros.",
  "Il rapporto fra i totali dichiarati varia da {0}\u00a0euro di imposta netta ogni 100\u00a0euro di reddito complessivo al netto della cedolare secca nella fascia {1} a {2}\u00a0euro nella fascia {3}.":
    "The ratio of reported totals ranges from {0}\u00a0euros of net tax per €100 of total income excluding rents taxed separately in the band {1} to {2}\u00a0euros in the band {3}.",
  "Il rapporto fra i totali dichiarati è {0} di imposta netta ogni 100\u00a0euro di reddito complessivo al netto della cedolare secca nella fascia {1} e {2} nella fascia {3}.":
    "The ratio of reported totals is {0} of net tax per €100 of total income excluding rents taxed separately in the band {1} and {2} in the band {3}.",
  "IRPEF netta ogni 100\u00a0€ di reddito nella fascia {0}, anno d’imposta {1}": "Net IRPEF per €100 of income in the band {0}, {1} tax year",
  "IRPEF netta ogni 100\u00a0€ di reddito della fascia, {0}, euro": "Net IRPEF per €100 of income in each band, {0}, euros",
  "Classi MEF comprese: da «{0}» a «{1}» ({2} classi). IRPEF netta {3}\u00a0miliardi di euro su {4}\u00a0miliardi di reddito complessivo al netto della cedolare secca.":
    "MEF classes included: from «{0}» to «{1}» ({2} classes). Net IRPEF €{3}\u00a0billion on €{4}\u00a0billion of total income excluding rents taxed separately.",

  "Riga TOTALE del calcolo dell’IRPEF, anno d’imposta {0}, come la pubblica il MEF: frequenze in numero di contribuenti, ammontari in migliaia di euro.":
    "TOTALE row of the IRPEF calculation, {0} tax year, as published by the MEF: frequencies in number of taxpayers, amounts in thousands of euros.",
  "Voce MEF": "MEF item",
  "Ammontare (migliaia di €)": "Amount (thousand €)",
  "Numero contribuenti": "Number of taxpayers",
  "non è un ammontare": "not an amount",
  "Reddito complessivo": "Total income",
  "Reddito complessivo al netto della cedolare secca": "Total income excluding rents taxed separately",
  "Imposta netta": "Net tax",
  "IRPEF netta e reddito complessivo al netto della cedolare secca per fascia, anno d’imposta {0}: somme delle classi MEF in migliaia di euro; rapporto ogni 100\u00a0€ calcolato dal portale.":
    "Net IRPEF and total income excluding rents taxed separately by band, {0} tax year: sums of the MEF classes in thousands of euros; ratio per €100 calculated by the portal.",
  "Reddito al netto della cedolare secca (migliaia di €)": "Income excluding rents taxed separately (thousand €)",
  "IRPEF netta (migliaia di €)": "Net IRPEF (thousand €)",
  "IRPEF ogni 100\u00a0€ di reddito": "IRPEF per €100 of income",
  "Totale MEF": "MEF total",
  "Contribuenti e IRPEF netta dichiarata per fascia, anno d’imposta {0}: quote sui totali ufficiali MEF, calcolo del portale. Per l’arrotondamento le quote possono non sommare esattamente a 100.":
    "Taxpayers and reported net IRPEF by band, {0} tax year: shares of the official MEF totals, calculated by the portal. Because of rounding the shares may not add up exactly to 100.",
  "Quota dei contribuenti": "Share of taxpayers",
  "Quota dell’IRPEF netta": "Share of net IRPEF",
  "Le {0} classi ufficiali MEF del reddito complessivo, anno d’imposta {1}: contribuenti, quanti hanno un’imposta netta, imposta netta in migliaia di euro e media per contribuente (imposta netta divisa per tutti i contribuenti della classe, calcolo del portale).":
    "The {0} official MEF total-income classes, {1} tax year: taxpayers, how many have a net tax, net tax in thousands of euros and the average per taxpayer (net tax divided by all the taxpayers in the class, calculated by the portal).",
  "Con imposta netta": "With net tax",
  "Imposta netta (migliaia di €)": "Net tax (thousand €)",
  "Media per contribuente": "Average per taxpayer",
  "L’IRPEF netta media della classe non si può calcolare.": "The class’s average net IRPEF cannot be calculated.",
  "IRPEF netta media della classe: {0} per contribuente, anno d’imposta {1} (imposta netta MEF divisa per tutti i {2} contribuenti della classe, calcolo del portale).":
    "Average net IRPEF in the class: {0} per taxpayer, {1} tax year (MEF net tax divided by all {2} taxpayers in the class, calculated by the portal).",
  "Nella classe 1 contribuente su {0} ha un’imposta netta; la media comprende anche gli altri.":
    "In the class, 1 taxpayer out of {0} has a net tax; the average includes the others too.",
  "Nella classe {0} contribuenti su {1} hanno un’imposta netta; la media comprende anche gli altri.":
    "In the class, {0} taxpayers out of {1} have a net tax; the average includes the others too.",
  "Sta nella fascia «{0}».": "It falls in the band «{0}».",
  "Sta nella fascia «{0}», con {1} di IRPEF netta ogni 100\u00a0€ di reddito.": "It falls in the band «{0}», with {1} of net IRPEF per €100 of income.",
  "È la media della classe, non il calcolo della tua imposta: chi è nella stessa classe può dichiarare un’imposta molto diversa.":
    "This is the class average, not a calculation of your tax: people in the same class can report very different amounts.",
  "Scrivi un reddito complessivo annuo, anche zero o negativo, per vedere la classe MEF che lo contiene e la sua IRPEF netta media.":
    "Type an annual total income, even zero or negative, to see the MEF class that contains it and its average net IRPEF.",
  "Imposte di registro e di bollo": "Registration and stamp duties",
  "Imposte sui giochi": "Gaming taxes",
  "Altre imposte sugli affari": "Other taxes on transactions",
  "Vendita di generi di monopolio": "Sale of state-monopoly goods",
  "Spese finali, {0}, miliardi di euro": "Final spending, {0}, € billion",
  "Oltre al pagato in conto competenza, nel {0} lo Stato ha pagato {1} di impegni presi negli anni precedenti (i residui): stanno fuori da questo confronto, che riguarda le spese di quell’anno.":
    "Besides payments against current-year appropriations, in {0} the State paid {1} of commitments made in previous years (carry-overs): they are outside this comparison, which concerns that year’s spending.",
  "Dal {0} al {1} la quota più bassa è del {2}, {3}, la più alta del {4}, {5}.": "From {0} to {1} the lowest share is in {2}, {3}, the highest in {4}, {5}.",
  "È un calcolo del portale sulle somme del rendiconto: da solo non dice se una spesa è stata rinviata, risparmiata o non fatta.":
    "It is a portal calculation on the account totals: on its own it does not say whether spending was delayed, saved or not carried out.",
  "{0} categorie su {1} hanno pagato più del bilancio iniziale, {2} meno.": "{0} of {1} categories paid more than the initial budget, {2} less.",
  "Lo scarto più grande in meno è nella categoria «{0}»: {1}\u00a0miliardi sotto il bilancio iniziale.":
    "The largest shortfall is in the category “{0}”: €{1}\u00a0billion below the initial budget.",
  "Qui usiamo il bilancio iniziale; nelle altre domande quello definitivo, aggiornato durante l’anno. Pagare più dell’iniziale non significa superare il tetto finale:":
    "Here we use the initial budget; the other questions use the final budget, updated during the year. Paying more than the initial budget does not mean exceeding the final ceiling:",
  "nel {0} nessuna delle {1} categorie ha pagato più della sua autorizzazione definitiva.":
    "in {0} none of the {1} categories paid more than its final authorisation.",
  "nel {0} una sola categoria su {1} ha pagato più della sua autorizzazione definitiva.":
    "in {0} only one of {1} categories paid more than its final authorisation.",
  "nel {0} {1} categorie su {2} hanno pagato più della loro autorizzazione definitiva.":
    "in {0} {1} of {2} categories paid more than their final authorisation.",
  "Uno scarto, da solo, non dice se c’è stato spreco o risparmio.": "A difference, on its own, does not show waste or savings.",
  "Pagato meno bilancio iniziale, per categoria, {0}, miliardi di euro: le {1} differenze più grandi su {2}":
    "Paid minus the initial budget, by category, {0}, € billion: the {1} largest differences of {2}",
  "Entrate finali riscosse, {0}": "Final revenue collected, {0}",
  "Su {0}\u00a0miliardi previsti in via definitiva: {1} riscosso, calcolo del portale.":
    "Out of €{0}\u00a0billion in final forecasts: {1} collected, a portal calculation.",
  "Accertato nel {0}: {1}. È il diritto a incassare maturato nell’anno, né il previsto né il riscosso. Del riscosso, {2} sono già versati in Tesoreria (il conto dello Stato presso la Banca d’Italia) e {3} sono riscossi e non ancora versati.":
    "Assessed in {0}: {1}. It is the right to collect accrued in the year, neither the forecast nor the amount collected. Of the amount collected, {2} has already been paid into the Treasury (the State’s account at the Banca d’Italia) and {3} has been collected but not yet paid in.",
  "«{0}» {1}\u00a0miliardi": "“{0}” €{1}\u00a0billion",
  "Poi {0} sotto la previsione.": "Then {0} below the forecast.",
  "Poi {0} sopra la previsione.": "Then {0} above the forecast.",
  "In altre voci si è riscosso più del previsto: {0}.": "Other items collected more than forecast: {0}.",
  "In altre voci si è riscosso meno del previsto: {0}.": "Other items collected less than forecast: {0}.",
  "Sommando tutte le {0} tipologie, le entrate tributarie restano {1}\u00a0miliardi sotto la previsione definitiva.":
    "Adding up all {0} tax types, tax revenue remains €{1}\u00a0billion below the final forecast.",
  "Sommando tutte le {0} tipologie, le entrate tributarie superano la previsione definitiva di {1}\u00a0miliardi.":
    "Adding up all {0} tax types, tax revenue exceeds the final forecast by €{1}\u00a0billion.",
  "Sommando tutte le {0} tipologie, le entrate tributarie arrivano alla previsione definitiva.":
    "Adding up all {0} tax types, tax revenue matches the final forecast.",
  "{0}: riscosso meno previsione definitiva, {1}": "{0}: collected minus the final forecast, {1}",
  "Riscosso meno previsto in via definitiva, per tipologia di imposta, {0}, miliardi di euro: le {1} differenze più grandi su {2}":
    "Collected minus the final forecast, by tax type, {0}, € billion: the {1} largest differences of {2}",
  "Le {0} tipologie sommano {1} articoli del Titolo I e tornano ai suoi totali: {2}\u00a0euro previsti in via definitiva e {3}\u00a0euro riscossi.":
    "The {0} tax types add up to {1} Title I articles and reconcile to its totals: €{2} in final forecasts and €{3} collected.",
  "Spese finali per anno, in miliardi di euro, dal più recente: autorizzazione definitiva e pagato in conto competenza dal rendiconto; la quota pagata è un calcolo del portale.":
    "Final spending by year, in € billion, most recent first: final authorisation and payments against current-year appropriations from the final accounts; the share paid is a portal calculation.",
  Autorizzato: "Authorised",
  "Pagato in % dell’autorizzato": "Paid as % of authorised",
  "Le {0} categorie delle spese finali nel {1}, in miliardi di euro, dalla differenza più alta; senza il rimborso dei prestiti (categoria 61). Bilancio iniziale, autorizzazione definitiva e pagato dal rendiconto; la differenza, pagato meno iniziale, è un calcolo del portale sui valori pieni: rifatta sulle cifre arrotondate può scostarsi di 0,1.":
    "The {0} categories of final spending in {1}, in € billion, highest difference first; without loan repayments (category 61). Initial budget, final authorisation and payments from the final accounts; the difference, paid minus initial, is a portal calculation on the full values: redone on the rounded figures it can differ by 0.1.",
  "Categoria (codice e nome nel rendiconto)": "Category (code and name in the final accounts)",
  Iniziale: "Initial",
  Definitivo: "Final",
  "Pagato meno iniziale": "Paid minus initial",
  "Entrate finali per titolo nel {0}, in miliardi di euro; senza l’accensione di prestiti (Titolo IV). Previsione definitiva e riscosso dal rendiconto; quota e differenza sono calcoli del portale sui valori pieni.":
    "Final revenue by title in {0}, in € billion; without borrowing (Title IV). Final forecast and collected revenue from the final accounts; share and difference are portal calculations on the full values.",
  "Titolo nel rendiconto": "Title in the final accounts",
  Previsto: "Forecast",
  "Riscosso in % del previsto": "Collected as % of forecast",
  "Riscosso meno previsto": "Collected minus forecast",
  "Le {0} tipologie di imposta del Titolo I nel {1}, in miliardi di euro, dal minor riscosso più grande; codice e nome come nel rendiconto. La differenza, riscosso meno previsto, è un calcolo del portale sui valori pieni: rifatta sulle cifre arrotondate può scostarsi di 0,1.":
    "The {0} tax types of Title I in {1}, in € billion, largest shortfall first; code and name as in the final accounts. The difference, collected minus forecast, is a portal calculation on the full values: redone on the rounded figures it can differ by 0.1.",
  "Tipologia nel rendiconto": "Tax type in the final accounts",
  Articoli: "Articles",
  "Il patrimonio netto mediano e medio, la mediana dal 2010, la quota del 10% più ricco e fra quali soglie cade la tua famiglia. Dati Banca d’Italia.":
    "Median and mean net wealth, the median since 2010, the share of the richest 10% and between which thresholds your household falls. Banca d’Italia data.",

  "A fine {0}, metà delle famiglie italiane aveva un patrimonio netto fino a {1}, l’altra metà da lì in su.":
    "At the end of {0}, half of Italian households had net wealth of up to {1}, the other half from there up.",
  "Nel {0} trimestre {1}, metà delle famiglie italiane aveva un patrimonio netto fino a {2}, l’altra metà da lì in su.":
    "In the {0} quarter of {1}, half of Italian households had net wealth of up to {2}, the other half from there up.",
  "Patrimonio netto mediano per famiglia, {0}": "Median net wealth per household, {0}",
  "Mediana e media del patrimonio netto per famiglia, {0}, euro": "Median and mean net wealth per household, {0}, euros",
  "Il valore più basso della serie è del {0}: {1}.": "The lowest value in the series is from {0}: {1}.",
  "Euro correnti, non corretti per l’inflazione.": "Current euros, not adjusted for inflation.",
  "Patrimonio netto mediano, dal {0} al {1}": "Median net wealth, from {0} to {1}",
  "È il primo anno della serie. {0} {1}": "It is the first year of the series. {0} {1}",
  "Da {0} a {1}: la differenza è un calcolo del portale. {2} {3}": "From {0} to {1}: the difference is a portal calculation. {2} {3}",
  "Patrimonio netto mediano per famiglia, dal {0} al {1}": "Median net wealth per household, from {0} to {1}",
  "Nel {0} il 10% più ricco aveva {1}.": "In {0} the richest 10% held {1}.",
  "Quota del patrimonio netto di tutte le famiglie che ha il 10% più ricco, {0}": "Share of the net wealth of all households held by the richest 10%, {0}",
  "La metà meno ricca ne aveva {0}; il 40% in mezzo {1}, cioè 100 meno le due quote pubblicate: calcolo del portale.{2}":
    "The less wealthy half held {0}; the middle 40% {1}, that is 100 minus the two published shares: a portal calculation.{2}",
  "Quote del patrimonio netto di tutte le famiglie, {0}, per cento": "Shares of the net wealth of all households, {0}, percent",

  "Le sette soglie pubblicate, patrimonio netto per famiglia, {0}": "The seven published thresholds, net wealth per household, {0}",
  "{0} ({1})": "{0} ({1})",
  "Le soglie non dicono in che punto dell’intervallo: fra l’una e l’altra la Banca d’Italia non pubblica altro, e il portale non stima una posizione.":
    "The thresholds do not say where in the interval: Banca d’Italia publishes nothing else between them, and the portal does not estimate a position.",
  "Sotto la soglia {0}": "Below threshold {0}",
  "Nel 20% delle famiglie con il patrimonio netto più basso, {0}.": "Among the 20% of households with the lowest net wealth, {0}.",

  "Esattamente la soglia {0}": "Exactly threshold {0}",
  "Il {0}% delle famiglie ha un patrimonio netto fino a questa cifra, {1}.": "{0}% of households have net wealth up to this amount, {1}.",
  "Fra la soglia {0} e la soglia {1}": "Between threshold {0} and threshold {1}",
  "Fra il {0}% e il {1}% delle famiglie ha un patrimonio netto più basso, {2}.": "Between {0}% and {1}% of households have lower net wealth, {2}.",
  "Sopra la soglia {0}": "Above threshold {0}",
  "Nel 10% delle famiglie con il patrimonio netto più alto, {0}.": "Among the 10% of households with the highest net wealth, {0}.",

  "dal {0} al {1}": "from {0} to {1}",
  "Patrimonio netto mediano e medio per famiglia, {0}, dal più recente, in euro correnti come pubblicati dalla Banca d’Italia. Il rapporto fra media e mediana è un calcolo del portale.":
    "Median and mean net wealth per household, {0}, most recent first, in current euros as published by Banca d’Italia. The ratio between mean and median is a portal calculation.",
  "Media ÷ mediana": "Mean ÷ median",
  "Quote del patrimonio netto di tutte le famiglie, {0}, dal più recente, per cento. Le quote del 10% più ricco e della metà meno ricca sono pubblicate dalla Banca d’Italia; quella del 40% in mezzo è 100 meno le due, un calcolo del portale.":
    "Shares of the net wealth of all households, {0}, most recent first, percent. The shares of the richest 10% and of the less wealthy half are published by Banca d’Italia; the middle 40% is 100 minus the two, a portal calculation.",
  "40% in mezzo (calcolo del portale)": "Middle 40% (portal calculation)",
  "Soglie del patrimonio netto per famiglia pubblicate dalla Banca d’Italia, dal periodo più recente, in euro correnti. Fra p20 e p40 la fonte non pubblica una soglia.":
    "Household net wealth thresholds published by Banca d’Italia, most recent period first, in current euros. Between p20 and p40 the source publishes no threshold.",
  "Patrimonio netto mediano per famiglia, anno per anno": "Median net wealth per household, year by year",
  "mediana non pubblicata dalla Banca d’Italia per quell’anno": "median not published by Banca d’Italia for that year",
  "Scrivi il patrimonio netto della tua famiglia, anche zero o negativo, per vedere fra quali soglie pubblicate cade.":
    "Type your household’s net wealth, even zero or negative, to see between which published thresholds it falls.",
  "Questo non è un importo: scrivi solo cifre, per esempio 150.000 oppure −5.000.": "This is not an amount: type digits only, for example 150,000 or −5,000.",
  "Non è stato possibile caricare le soglie della Banca d’Italia: la ricerca non è disponibile. Ricarica la pagina per riprovare, oppure apri i file originali nei dettagli.":
    "Banca d’Italia’s thresholds could not be loaded: the search is not available. Reload the page to try again, or open the original files in the details.",
  "La media di questo periodo non è pubblicata.": "The mean for this period is not published.",
  "La media è {0}: circa {1} volte la mediana, calcolo del portale.": "The mean is {0}: about {1} times the median, a portal calculation.",
  "T{0}\u00a0{1}": "Q{0}\u00a0{1}",
  "Quanto resta nel carrello da 100 euro di costo del lavoro?": "How much of €100 in labour cost ends up in the basket?",
  "Da 100 euro di costo del lavoro ai beni nel carrello, nel caso Eurostat dello stipendio medio: contributi, imposta sul reddito, IVA e accise, e cinque panieri a confronto. Dati Eurostat e Commissione europea.":
    "From €100 of labour cost to the goods in the basket, in Eurostat’s average-wage case: contributions, income tax, VAT and excise, and five baskets compared. Eurostat and European Commission data.",
  "Solo benzina": "Petrol only",
  "con la sola benzina": "with petrol only",
  "Stipendio basso, 67% del medio": "Low wage, 67% of the average",
  "Stipendio alto, 167% del medio": "High wage, 167% of the average",
  "Coppia con due figli, un solo stipendio medio": "Couple with two children, one average wage",
  "Nel {0}, nel caso Eurostat di una persona single senza figli con lo stipendio medio, di ogni 100 euro di costo del lavoro restano circa {1}\u00a0euro di beni e servizi nel carrello, dopo contributi, imposta sul reddito, IVA e accise.":
    "In {0}, in Eurostat’s case of a single person without children on the average wage, every €100 of labour cost leaves about €{1} of goods and services in the basket, after contributions, income tax, VAT and excise.",
  "Beni e servizi nel carrello per 100 euro di costo del lavoro, stipendio medio, {0}":
    "Goods and services in the basket per €100 of labour cost, average wage, {0}",
  "Circa {0}": "About {0}",
  "Da 100 euro si passa a {0} dopo i contributi del datore, a {1} dopo i contributi del lavoratore, a {2} dopo l’imposta sul reddito e a {3} dopo IVA e accise.":
    "From €100 it falls to {0} after employer contributions, to {1} after employee contributions, to {2} after income tax and to {3} after VAT and excise.",
  "Da 100 euro di costo del lavoro ai beni nel carrello, stipendio medio, {0}, euro arrotondati dal portale":
    "From €100 of labour cost to the goods in the basket, average wage, {0}, euros rounded by the portal",
  "Restano {0}, lo stipendio lordo": "{0} left: gross pay",
  "Restano {0}": "{0} left",
  "Restano {0}, lo stipendio netto": "{0} left: net pay",
  "Salario lordo annuo del caso «stipendio medio», {0}": "Annual gross pay in the “average wage” case, {0}",
  "Il costo per il datore di lavoro è {0} l’anno: il salario lordo più i contributi a suo carico. Sono importi annui, non mensili.":
    "The cost to the employer is {0} a year: gross pay plus the employer’s own contributions. These are annual amounts, not monthly ones.",

  "Con la spesa media {0}: è il carrello della prima domanda senza l’arrotondamento a euro interi.":
    "With average spending, {0}: the basket of the first question without rounding to whole euros.",
  "Dato non disponibile per il {0}: {1}.": "No data for {0}: {1}.",
  "Beni e servizi per 100 euro di costo del lavoro, stipendio medio, {0}, cinque panieri":
    "Goods and services per €100 of labour cost, average wage, {0}, five baskets",
  "Da {0} a {1}": "From {0} to {1}",
  "Il valore più alto {0}, il più basso {1}.{2}{3}": "The highest value {0}, the lowest {1}.{2}{3}",
  "Beni e servizi rimasti per 100 euro di costo del lavoro, stipendio medio, {0}, dal valore più alto al più basso":
    "Goods and services left per €100 of labour cost, average wage, {0}, from the highest value to the lowest",
  "Costo del lavoro": "Labour cost",
  "Contributi del datore": "Employer contributions",
  "Salario lordo": "Gross pay",
  "Contributi del lavoratore": "Employee contributions",
  "Imposta sul reddito": "Income tax",
  "Trasferimenti compresi nel netto": "Transfers included in net pay",
  "nel residuo": "in the remainder",
  "Salario netto": "Net pay",
  "IVA e accise nel carrello, stima del portale": "VAT and excise in the basket, portal estimate",
  "Beni e servizi nel carrello": "Goods and services in the basket",
  "{0}, il residuo": "{0}, the remainder",
  "Il viaggio dello stipendio medio, {0}: euro l’anno, quote su 100 euro di costo del lavoro con un decimale e cifre del grafico":
    "The journey of the average wage, {0}: euros a year, shares per €100 of labour cost with one decimal and the chart’s figures",
  "La benzina paga l’IVA ordinaria": "Petrol pays the standard VAT rate",
  "L’IVA si calcola sul prezzo che comprende già l’accisa": "VAT is charged on a price that already includes excise",
  Passaggio: "Step",
  "Su 100": "Per 100",
  "Nel grafico": "In the chart",
  "I tre single del modello Eurostat, {0}: importi annui e beni e servizi per 100 euro di costo del lavoro con la spesa media":
    "The three single workers in Eurostat’s model, {0}: annual amounts and goods and services per €100 of labour cost with average spending",
  Caso: "Case",
  "Beni su 100": "Goods per 100",
  "I cinque panieri, stipendio medio, {0}: IVA e accise nel prezzo e quote su 100 euro di costo del lavoro":
    "The five baskets, average wage, {0}: VAT and excise in the price and shares per €100 of labour cost",
  Paniere: "Basket",
  "IVA e accise nel prezzo": "VAT and excise in the price",
  "IVA e accise su 100": "VAT and excise per 100",
  "Un litro di benzina nel {0} costava in media {1}, senza tasse {2}: accisa e IVA erano {3}, {4}{5} del prezzo, e {6} erano IVA pagata sull’accisa. Medie annue dei prezzi settimanali del Bollettino petrolifero; la divisione fra accisa e IVA è del portale.":
    "In {0} a litre of petrol cost {1} on average, {2} without taxes: excise and VAT came to {3}, {4}{5} of the price, and {6} of it was VAT paid on the excise. Annual averages of the Weekly Oil Bulletin’s prices; the split between excise and VAT is the portal’s.",
  "dal {0}": "from {0}",
  "IVA ordinaria al {0}% (vestiti e telefono), {1}": "Standard VAT at {0}% (clothes and a phone), {1}",
  "IVA ridotta al {0}% (bar e ristorante)": "Reduced VAT at {0}% (café and restaurant)",
  "IVA minima al {0}% (pane e latte)": "Super-reduced VAT at {0}% (bread and milk)",
  "Il Bollettino petrolifero non ha ancora la media di quest’anno: la sola benzina non ha il dato.":
    "The Oil Bulletin does not yet have this year’s average: petrol only has no figure.",
  "I dati non sono arrivati: la tabella non è disponibile. Ricarica la pagina per riprovare, oppure scarica il file dei dati qui sotto.":
    "The data did not arrive: the table is not available. Reload the page to try again, or download the data file below.",
  "Il catalogo non è arrivato. Chiudi e riapri questa sezione, o ricarica la pagina, per riprovare.":
    "The catalogue did not arrive. Close and reopen this section, or reload the page, to try again.",
  "MEF · Ragioneria Generale dello Stato (BDAP)": "MEF · Ragioneria Generale dello Stato (BDAP)",
  "Il bilancio dello Stato: previsioni definitive, pagamenti e riscossioni": "The State budget: final forecasts, payments and collections",
  Eurostat: "Eurostat",
  "Debito, crescita, lavoro, tasse, pensioni, disuguaglianza e spesa dei paesi UE; stipendi, consumi e abitanti":
    "Debt, growth, jobs, taxes, pensions, inequality and spending of EU countries; wages, consumption and residents",
  "La ricchezza delle famiglie": "Household wealth",
  "MEF · Dipartimento delle Finanze": "MEF · Dipartimento delle Finanze",
  "Redditi e IRPEF dichiarati": "Declared income and IRPEF",
  "Conti Pubblici Territoriali · Presidenza del Consiglio": "Conti Pubblici Territoriali · Presidenza del Consiglio",
  "Entrate e spese pubbliche attribuite alle regioni": "Public revenue and spending attributed to the regions",
  "Commissione europea · Bollettino petrolifero settimanale": "Commissione europea · Bollettino petrolifero settimanale",
  "Il prezzo della benzina, con e senza tasse": "The price of petrol, with and without taxes",
  ISTAT: "ISTAT",
  "I prezzi al consumo, per «Rivalutato a oggi»": "Consumer prices, for “In today’s euros”",
  "Presidenza del Consiglio · i governi": "Presidenza del Consiglio · the governments",
  "Inizio e fine dei governi": "Start and end of governments",
  "Normattiva ed EUR-Lex · le norme": "Normattiva and EUR-Lex · the laws",
  "Governi cessati e in carica": "Past and current governments",
  "Weekly Oil Bulletin, storico dei prezzi": "Weekly Oil Bulletin, price history",
  "Dichiarazioni {0}, anno d’imposta {1}": "{0} tax returns, tax year {1}",
  "Entrate previste e spese autorizzate del bilancio dello Stato (previsioni definitive), anno per anno":
    "Expected revenue and authorised spending in the State budget (final forecasts), year by year",
  "Spese autorizzate per missione": "Authorised spending by mission",
  "Entrate previste per imposta": "Expected revenue by tax",
  "Indice dei prezzi per «Rivalutato a oggi»: la rivalutazione è un calcolo del portale":
    "Price index for “In today’s euros”: the revaluation is a portal calculation",
  "Spese dello Stato capitolo per capitolo: autorizzato, impegnato e pagato": "State spending chapter by chapter: authorised, committed and paid",
  "Entrate dello Stato articolo per articolo: previsto, accertato, riscosso e versato, anche per tipo di imposta":
    "State revenue article by article: forecast, assessed, collected and paid in, also by type of tax",
  "Debito di tutte le amministrazioni pubbliche a fine anno, in euro e in % del PIL": "Debt of all general government at year end, in euros and as % of GDP",
  "Chi detiene il debito: Banca d’Italia, banche, altri intermediari, famiglie e imprese, estero":
    "Who holds the debt: Banca d’Italia, banks, other intermediaries, households and firms, abroad",
  "In che forma è il debito: titoli, prestiti, valuta e depositi": "What form the debt takes: securities, loans, currency and deposits",
  "Il debito per durata stabilita al momento dell’emissione": "Debt by the maturity set when it was issued",
  "Interessi passivi maturati in un anno da tutte le amministrazioni pubbliche (competenza economica)":
    "Interest accrued in a year by all general government (accrual accounting)",
  "Spesa per interessi del solo bilancio dello Stato (previsione definitiva), accanto a quella Eurostat":
    "Interest spending of the State budget alone (final forecast), next to the Eurostat figure",
  "Spese autorizzate dal bilancio dello Stato per le missioni «Istruzione scolastica» (022) e «Istruzione universitaria e formazione post-universitaria» (023), confrontate con gli interessi dello stesso anno":
    "State budget spending authorised for the missions “Istruzione scolastica” (022) and “Istruzione universitaria e formazione post-universitaria” (023), compared with interest for the same year",
  "Il debito dei 27 paesi UE, in % del PIL e in euro": "The debt of the 27 EU countries, as % of GDP and in euros",
  "Abitanti al 1° gennaio, per il debito per abitante calcolato dal portale": "Residents on 1 January, for the debt per resident calculated by the portal",
  "Spesa per pensioni in % del PIL, Italia e UE-27": "Pension spending as % of GDP, Italy and EU-27",
  "Spesa per pensioni in euro: vecchiaia, superstiti, invalidità": "Pension spending in euros: old age, survivors, disability",
  "Entrate di tutta la protezione sociale, non delle sole pensioni": "Receipts of all social protection, not of pensions alone",
  "Persone con almeno una pensione al 31 dicembre: Italia, Francia, Germania, Spagna":
    "People with at least one pension on 31 December: Italy, France, Germany, Spain",
  "Occupati da 15 a 64 anni, media dell’anno, negli stessi quattro paesi": "Employed people aged 15 to 64, annual average, in the same four countries",
  "Entrate di tutta la pubblica amministrazione attribuite a ogni regione": "Revenue of all general government attributed to each region",
  "Spese di tutta la pubblica amministrazione attribuite a ogni regione": "Spending of all general government attributed to each region",
  "Interessi sul debito, tolti dalla spesa nel residuo calcolato dal portale":
    "Interest on the debt, taken out of spending in the balance calculated by the portal",
  "Abitanti di ogni regione al 1° gennaio, per i valori per abitante calcolati dal portale":
    "Residents of each region on 1 January, for the per-resident values calculated by the portal",
  "Spesa delle amministrazioni pubbliche in % del PIL, in totale e per funzione, nei 27 paesi e nell’UE-27":
    "General government spending as % of GDP, in total and by function, in the 27 countries and the EU-27",
  "Tasso di occupazione da 15 a 64 anni, per trimestre, Italia e UE-27, donne e uomini":
    "Employment rate aged 15 to 64, by quarter, Italy and EU-27, women and men",
  "Tasso di attività da 15 a 64 anni (chi lavora, oppure cerca lavoro ed è disponibile), per distinguere disoccupati e inattivi":
    "Activity rate aged 15 to 64 (people working, or looking for work and available), to distinguish unemployed and inactive people",
  "PIL in volume, indice 2015 = 100, per trimestre, nei 27 paesi e nell’UE-27":
    "GDP in volume, index 2015 = 100, by quarter, in the 27 countries and the EU-27",
  "Inizio e fine di ogni governo, per i periodi dei governi": "Start and end of each government, for the government periods",
  "Tasse e contributi sociali in % del PIL, nei 27 paesi e nell’UE-27": "Taxes and social contributions as % of GDP, in the 27 countries and the EU-27",
  "Imposte sui redditi delle società in % del PIL: Italia, Germania, Francia, Spagna, UE-27":
    "Taxes on corporate income as % of GDP: Italy, Germany, France, Spain, EU-27",
  "IRPEF dichiarata per classe di reddito: contribuenti, reddito e imposta netta": "Declared IRPEF by income class: taxpayers, income and net tax",
  "Dal costo del lavoro allo stipendio netto del lavoratore single con lo stipendio medio: contributi e imposta sul reddito":
    "From labour cost to take-home pay for the single worker on the average wage: contributions and income tax",
  "Gettito annuo di IVA e accise nei conti nazionali, per la parte di tasse nel carrello stimata dal portale":
    "Annual VAT and excise revenue in the national accounts, for the share of taxes in the basket estimated by the portal",
  "Spesa per consumi delle famiglie, l’altra metà della stessa stima": "Household consumption spending, the other half of the same estimate",
  "Prezzo della benzina in Italia con e senza tasse, settimana per settimana": "Price of petrol in Italy with and without taxes, week by week",
  "Aliquote IVA ordinaria, ridotta e minima": "Standard, reduced and super-reduced VAT rates",
  "La benzina paga l’aliquota IVA ordinaria": "Petrol pays the standard VAT rate",
  "L’IVA si calcola su un prezzo che comprende l’accisa": "VAT is charged on a price that includes excise duty",
  "Contribuenti per classe di reddito complessivo dichiarato": "Taxpayers by class of declared total income",
  "Contribuenti e reddito complessivo per classe di età": "Taxpayers and total income by age group",
  "Patrimonio netto delle famiglie, distribuzione e soglie per trimestre; statistiche sperimentali":
    "Household net wealth, its distribution and thresholds by quarter; experimental statistics",
  "Rapporto S80/S20 del reddito disponibile, nei 27 paesi e nell’UE-27": "S80/S20 ratio of disposable income, in the 27 countries and the EU-27",
  "Parte del reddito di ogni quinto della popolazione, Italia": "Share of income of each fifth of the population, Italy",
  "Reddito disponibile medio, Italia, per le medie dei quinti stimate dal portale":
    "Mean disposable income, Italy, for the quintile means estimated by the portal",
  "Persone a rischio di povertà (sotto il 60% del reddito mediano), Italia e UE-27": "People at risk of poverty (below 60% of median income), Italy and EU-27",
  "Soglia di rischio di povertà in euro l’anno, per tipo di famiglia": "At-risk-of-poverty threshold in euros a year, by household type",
  "Le {0} pagine di dati del sito usano {1} fonti ufficiali: il bilancio dello Stato viene dal MEF (BDAP), il debito pubblico e i confronti europei da Eurostat, la ricchezza delle famiglie dalla Banca d’Italia.":
    "The site’s {0} data pages use {1} official sources: the State budget comes from the MEF (BDAP), public debt and European comparisons from Eurostat, household wealth from the Banca d’Italia.",
  file: "file",
  "Pagine:": "Pages:",
  "Serie curata a mano dal portale sui dati ISTAT, fino al {0}.": "Series kept by hand by the portal from ISTAT data, up to {0}.",
  "Letto il {0}; pubblicato dalla fonte il {1}.": "Read on {0}; published by the source on {1}.",
  "Letto il {0}.": "Read on {0}.",
  "{0} fonti → {1} pagine": "{0} sources → {1} pages",
  "Da dove arrivano le entrate dello Stato?": "Where does State revenue come from?",
  "Percorso sul bilancio. Continua: {0}": "Budget guide. Continue: {0}",
  "Il PIL italiano a confronto con il totale UE-27 e gli altri paesi dal 2000, nei periodi dei governi. Dati Eurostat.":
    "Italian GDP compared with the EU-27 aggregate and other countries since 2000, across government periods. Eurostat data.",
  "Nel {0}, su {1} miliardi di euro autorizzati in via definitiva per le spese di quell’anno, lo Stato ne ha pagati {2} nello stesso anno. Il confronto esclude {3} miliardi pagati per impegni degli anni precedenti.":
    "In {0}, the State paid €{2}\u00a0billion against €{1} billion of definitive spending authorisations for that year. This comparison excludes €{3} billion paid for commitments from previous years.",
  "Pagato per le spese del {0} (in conto competenza)": "Payments for {0} spending (against current-year appropriations)",
  "Su {0} miliardi autorizzati in via definitiva, {1} miliardi non risultano pagati in conto competenza. Il bilancio iniziale ne prevedeva {2}.":
    "Out of €{0} billion definitively authorised, €{1} billion is not recorded as paid against current-year appropriations. The initial budget provided for €{2}\u00a0billion.",
  "I pagamenti in conto competenza raggiungono l’autorizzazione definitiva di {0} miliardi. Il bilancio iniziale ne prevedeva {1}.":
    "Payments against current-year appropriations reach the definitive authorisation of €{0} billion. The initial budget provided for €{1}\u00a0billion.",
  "Pagato in conto competenza, in % dell’autorizzato definitivo, {0}": "Payments against current-year appropriations, as % of definitive authorisations, {0}",
  "Autorizzazioni definitive e pagamenti in conto competenza, dal {0} al {1}, miliardi di euro":
    "Definitive authorisations and payments against current-year appropriations, from {0} to {1}, € billion",
  "{0}: pagato in conto competenza meno bilancio iniziale, {1}": "{0}: payments against current-year appropriations minus the initial budget, {1}",
  "Spese finali: autorizzazioni definitive e pagamenti in conto competenza, anno per anno":
    "Final spending: definitive authorisations and payments against current-year appropriations, year by year",
  "Pagato in conto competenza": "Paid against current-year appropriations",
  "Autorizzato in via definitiva": "Definitively authorised",
  "Quota pagata in conto competenza · {0}": "Share paid against current-year appropriations · {0}",
  "pagato in conto competenza ({0}) diviso autorizzazioni definitive: calcolo del portale":
    "payments against current-year appropriations ({0}) divided by definitive authorisations: a portal calculation",
  "Autorizzato meno pagato in conto competenza · {0}": "Authorised minus paid against current-year appropriations · {0}",
  "autorizzazioni definitive meno pagamenti in conto competenza: calcolo del portale. La differenza non indica da sola risparmi o spese abbandonate.":
    "definitive authorisations minus payments against current-year appropriations: a portal calculation. The difference alone does not show savings or abandoned spending.",
  "Pagamenti per impegni degli anni precedenti · {0}": "Payments for prior-year commitments · {0}",
  "Pagamenti in conto residui: riguardano impegni degli anni precedenti, non necessariamente pagamenti in ritardo.":
    "Payments in conto residui concern commitments from previous years, not necessarily overdue payments.",
  "Di {0} autorizzati in via definitiva, {1} sono stati pagati in conto competenza. La differenza è {2}: calcolo del portale. ":
    "Of {0} definitively authorised, {1} was paid against current-year appropriations. The difference is {2}: a portal calculation. ",
  "La differenza è pari al {0}% delle autorizzazioni definitive. ": "The difference is {0}% of definitive authorisations. ",
  "Fonte: BDAP · Ragioneria Generale dello Stato; quota pagata in conto competenza e differenza rispetto alle autorizzazioni definitive sono calcoli del portale":
    "Source: BDAP · Ragioneria Generale dello Stato; the share paid against current-year appropriations and the difference from definitive authorisations are portal calculations",
  "IRPEF netta media nella classe MEF «{0}», anno d’imposta {1}": "Average net IRPEF in MEF class «{0}», tax year {1}",
  "{0} di reddito dichiarato: classe MEF «{1}».": "Declared income of {0}: MEF class «{1}».",
  "Imposta netta divisa per tutti i {0} contribuenti della classe: calcolo del portale.":
    "Net tax divided by all {0} taxpayers in the class: a portal calculation.",
  "La media della classe non è disponibile.": "The class average is unavailable.",
  "Esempio con {0} di reddito: IRPEF netta media della classe, anno d’imposta {1}": "Example with {0} of income: average net IRPEF for the class, tax year {1}",
  "Con il reddito che hai indicato la legge prevede {0} all’anno con un contratto a canone libero, {1} con il canone concordato, per un anno intero nella casa.":
    "With the income you entered, the law provides {0} a year with a free-market rent contract, {1} with an agreed-rent contract, for a full year in the home.",
  "Hai indicato che la casa in cui vivi è tua: per i lavori su questa casa l’aliquota è {0}%, su altri immobili {1}%.":
    "You said the home you live in is yours: for works on this home the rate is {0}%, on other properties {1}%.",
  "Su una casa che non è tua l’aliquota è {0}%.": "On a home that is not yours the rate is {0}%.",
  "Con il reddito che hai indicato, gli interessi dei mutui firmati dal 2025 entrano nel tetto agli oneri detraibili (regole comuni, qui sotto).":
    "With the income you entered, interest on mortgages signed from 2025 counts towards the cap on deductible expenses (common rules, below).",
  "Detrazioni per l’affitto (anche dei giovani)": "Rent deductions (young people’s included)",
  "Il Rapporto sulle spese fiscali {0} del MEF conta {1} agevolazioni fiscali, {2} in vigore nel {3}. Qui ne trovi {4} su casa, salute e lavoro autonomo: per ognuna chi può averla, secondo le norme, e come si chiede.":
    "The MEF {0} report on tax expenditures counts {1} tax breaks, {2} in force in {3}. Here you will find {4} on housing, health and self-employment: for each, who can get it according to the law, and how to claim it.",
  "Regole per le spese del {0}, rilette sui testi ufficiali il {1}.": "Rules for {0} expenses, reread against the official texts on {1}.",
  "Quanto costano allo Stato, stima del Rapporto per il {0}, miliardi di euro": "What they cost the State, report estimate for {0}, billion euros",
  "Gettito che lo Stato stima di non incassare nel {0} per ogni misura. Il Rapporto avverte che le stime delle singole misure non si sommano: insieme interagiscono.":
    "Revenue the State expects to forgo in {0} for each measure. The report warns that the estimates of single measures do not add up: together they interact.",
  "Agevolazioni fiscali in vigore nel {0}, secondo il Rapporto sulle spese fiscali {1}":
    "Tax breaks in force in {0}, according to the {1} report on tax expenditures",
  "Pagine del PDF: misure censite e somma delle stime a pagina {0}, misure in vigore a pagina {1}, avvertenza sulla somma a pagina {2}.":
    "PDF pages: measures listed and sum of the estimates on page {0}, measures in force on page {1}, warning on the sum on page {2}.",
  "Il Rapporto sulle spese fiscali non stima questa misura.": "The report on tax expenditures does not estimate this measure.",
  "Il Rapporto non ne pubblica la frequenza.": "The report does not publish its frequency.",
  "Frequenza pubblicata: {0}, cioè quante volte la misura compare nelle dichiarazioni (una persona può contare più volte; il Rapporto non dice di quale anno).":
    "Published frequency: {0}, that is how many times the measure appears in tax returns (one person may count more than once; the report does not say for which year).",
  "Ancora da confermare": "Still to be confirmed",
  "Chi può averla": "Who can get it",
  "Quanto vale": "What it is worth",
  "Come si chiede": "How to claim it",
  "Quanto costa allo Stato": "What it costs the State",
  "Norma:": "Law:",
  "Guida ufficiale:": "Official guide:",
  "Regole comuni a più detrazioni": "Rules common to several deductions",
  "Redditi alti e pagamenti tracciabili: valgono per diverse schede.": "High incomes and traceable payments: they apply to several cards.",
  "Compatibile con le tue risposte": "Compatible with your answers",
  "Non rientri": "You do not qualify",
  "Da verificare: 1 punto": "To check: 1 point",
  "Sì, secondo le tue risposte": "Yes, according to your answers",
  "No, secondo le tue risposte": "No, according to your answers",
  "Da verificare tu": "For you to check",
  "Rispondi anche solo ad alcune domande: per ogni agevolazione vedrai quali requisiti risultano dalle tue risposte e quali devi controllare tu.":
    "Answer even just a few questions: for each tax break you will see which requirements follow from your answers and which you have to check yourself.",
  "Queste regole valgono per le spese del {0} e non sono ancora state ricontrollate per l’anno in corso: gli esiti potrebbero non valere più.":
    "These rules apply to {0} expenses and have not yet been rechecked for the current year: the results may no longer hold.",
  "Requisiti, fonti e come si chiede": "Requirements, sources and how to claim",
  "Un campo non contiene un numero: scrivi solo cifre, per esempio 25.000. Finché non lo correggi, la verifica lo considera senza risposta.":
    "A field does not contain a number: write digits only, for example 25,000. Until you correct it, the check treats it as unanswered.",
  "Non è stato possibile caricare le regole: la verifica non è disponibile. Le schede qui sotto restano leggibili; ricarica la pagina per riprovare.":
    "The rules could not be loaded: the check is unavailable. The cards below remain readable; reload the page to try again.",
  Agevolazioni: "Tax breaks",
  "Quali agevolazioni fiscali puoi chiedere?": "Which tax breaks can you claim?",
  "Spese sanitarie, mutuo, affitto, ristrutturazioni e regime forfetario: i requisiti con la norma, come si chiedono e quanto costano allo Stato. Norme, Agenzia delle Entrate e Rapporto sulle spese fiscali del MEF.":
    "Health expenses, mortgage, rent, renovation and the flat-rate regime: the requirements with the law, how to claim them and what they cost the State. Laws, Agenzia delle Entrate and the MEF report on tax expenditures.",
  "Su {0} censite; per {1} di quelle in vigore il Rapporto stima il costo. La somma delle stime di tutte le misure è {2} miliardi di gettito perso nel {3}, ma il Rapporto avverte che non è il loro effetto insieme.":
    "Out of {0} listed; for {1} of those in force the report estimates the cost. The estimates of all measures add up to €{2} billion of forgone revenue in {3}, but the report warns that this is not their combined effect.",
  "{0} mld": "{0} bn",
  "Misura {0} del Rapporto {1}, pagina {2}: lo Stato stima di non incassare {3} milioni di euro nel {4}.":
    "Measure {0} of the {1} report, page {2}: the State expects to forgo €{3} million in {4}.",
  "Da verificare: {0} punti": "To check: {0} points",
  "MEF · Rapporto annuale sulle spese fiscali": "MEF · Annual report on tax expenditures",
  "Quante sono le agevolazioni fiscali e quanto costano allo Stato": "How many tax breaks there are and what they cost the State",
  "Le regole su IVA, accise e agevolazioni fiscali": "The rules on VAT, excise duties and tax breaks",
  "Agenzia delle Entrate · guide e istruzioni": "Agenzia delle Entrate · guides and instructions",
  "Come si chiedono le agevolazioni fiscali": "How to claim tax breaks",
  "Rapporto annuale sulle spese fiscali {0}": "Annual report on tax expenditures {0}",
  "Quante agevolazioni fiscali ci sono, quanto costano e quante volte si usano": "How many tax breaks there are, what they cost and how often they are used",
  "Requisiti e importi delle agevolazioni, riletti dal portale sui testi in vigore":
    "Requirements and amounts of the tax breaks, reread by this website against the texts in force",
  "Come si chiedono: canali, documenti e scadenze": "How to claim them: channels, documents and deadlines",
  "Regole curate a mano dal portale sui testi ufficiali, rilette il {0}; Rapporto sulle spese fiscali {1}.":
    "Rules curated by hand by this website on the official texts, reread on {0}; report on tax expenditures {1}."
};
