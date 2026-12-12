// /debito-pubblico sul modello A2 (CLAUDE.md, «Il modello A2»): «Quanto debito abbiamo e chi lo
// possiede?» risposto con lo stock di fine anno, poi quattro domande che si seguono, ognuna con la
// cifra della risposta prima. Frasi, cifre e larghezze delle barre escono da qui: le scrive nell'HTML
// scripts/build-leads.ts, le riscrive il browser all'arrivo dei dati (src/site/debt-page.ts) e
// test/leads.test.ts controlla che dicano quello che dicono gli snapshot. Foglia senza DOM.
//
// Tre fonti, tenute distinte nelle frasi: lo stock, i detentori e gli interessi di tutta la PA sono
// Eurostat (debt.json); il confronto con l'UE-27 è Eurostat (europe-debt.json, lo stesso dataset);
// la voce interessi del bilancio dello Stato è BDAP (state-account.json) ed è un'autorizzazione del
// solo Stato centrale, non un pagamento. Le due cifre degli interessi non si sottraggono.

import { hasUnavailableDeepDetails, SPENDING_GROUPS } from "./budget-items.ts";
import { barWidths, waterfallRows, widthStyle } from "./answer-bars.ts";
import { debtShareNote } from "./chart-notes.ts";
import { defaultEuropeChoice } from "./europe-lead.ts";
import { observation } from "./europe-model.ts";
import { decodeEuropeSnapshot } from "./europe-wire.ts";
import {
  compactMoney,
  DEBT_HOLDER_KEYS,
  debtHolderShort,
  debtLead,
  type DebtHolderKey,
  type LeadLanguage,
  type MoneyFormatters,
  type SearchHead
} from "./leads.ts";
import type { DebtSnapshot, EuropeDebtSnapshot, StateAccountSnapshot, Translate } from "./types.ts";

export interface DebtPageData {
  readonly debt: DebtSnapshot;
  readonly europe: EuropeDebtSnapshot;
  readonly account: StateAccountSnapshot;
}

export interface DebtBar {
  readonly key: string;
  readonly name: string;
  readonly value: string;
  readonly width: number;
  readonly offset: number;
  // La descrizione nella riga aperta (vuota per le barre del confronto).
  readonly about: string;
}

const percent = (formatters: MoneyFormatters, value: number): string => `${formatters.decimal.format(value)}%`;

// Domanda 1, «Quanto debito abbiamo?»: lo stock di fine anno in euro, poi la quota sul PIL
// dell'Italia accanto a quella dell'UE-27, sulla stessa scala e nello stesso anno.
export interface DebtStock {
  readonly label: string;
  readonly value: string;
  readonly note: string;
  readonly year: number;
  readonly scale: number;
  readonly bars: readonly DebtBar[];
}

export function debtStock(t: Translate, formatters: MoneyFormatters, data: DebtPageData): DebtStock | null {
  const row = data.debt.stock.at(-1);
  if (row === undefined) return null;
  const europe = decodeEuropeSnapshot(data.europe);
  const choice = defaultEuropeChoice(europe);
  if (choice === null) return null;
  const italy = observation(europe, "debt", "gdp", "IT", choice.year).value;
  const eu = observation(europe, "debt", "gdp", "EU27_2020", choice.year).value;
  if (italy === null || eu === null) return null;
  const [italyWidth = 0, euWidth = 0] = barWidths([italy, eu]);
  return {
    label: t`Debito pubblico a fine ${row.year}`,
    value: compactMoney(t, formatters, row.euro),
    note: t`di tutte le amministrazioni pubbliche: Stato, enti locali, previdenza`,
    year: choice.year,
    scale: Math.max(italy, eu),
    bars: [
      { key: "it", name: t`Italia`, value: percent(formatters, italy), width: italyWidth, offset: 0, about: "" },
      { key: "eu", name: t`UE-27`, value: percent(formatters, eu), width: euWidth, offset: 0, about: "" }
    ]
  };
}

// Domanda 2, «È sempre stato così?», la scheda scura: il primo e l'ultimo anno in euro e in quota sul
// PIL, poi il salto più grande della quota fra due anni consecutivi (anno e punti dalla serie, senza
// cause). Due misure, due grafici: la frase non le mescola.
export interface DebtHistory {
  readonly label: string;
  readonly answer: string;
}

export function debtHistory(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): DebtHistory | null {
  const first = data.stock[0];
  const last = data.stock.at(-1);
  // Il salto è la nota del grafico della quota (src/site/chart-notes.ts): la stessa cifra, arrotondata
  // al decimo come le quote pubblicate, nella frase e sulla tela.
  const step = debtShareNote(t, formatters, data);
  if (first === undefined || last === undefined || step === null || first === last) return null;
  return {
    label: t`Dal ${first.year} al ${last.year}`,
    answer: t`In euro il debito è passato da ${compactMoney(t, formatters, first.euro)} a ${compactMoney(t, formatters, last.euro)}. In percentuale del PIL da ${percent(formatters, first.gdpShare)} a ${percent(formatters, last.gdpShare)}, con il salto più grande nel ${step.text}.`
  };
}

// Domanda 3, «Chi detiene il debito?»: i sei gruppi di detentori di Eurostat nell'ultimo anno, dal più
// grande, con la quota sul totale ufficiale della stessa pubblicazione e l'importo.
export interface DebtHolders {
  readonly total: number;
  readonly label: string;
  readonly value: string;
  readonly note: string;
  readonly caption: string;
  readonly bars: readonly DebtBar[];
}

function holderAbout(t: Translate, key: DebtHolderKey): string {
  switch (key) {
    case "centralBank":
      return t`Banca d’Italia, come parte dell’Eurosistema: titoli acquistati nell’ambito dei programmi di politica monetaria della BCE.`;
    case "otherBanks":
      return t`Banche italiane e altre istituzioni finanziarie monetarie.`;
    case "otherFinancial":
      return t`Assicurazioni, fondi pensione, fondi comuni e altri intermediari finanziari italiani.`;
    case "householdsOther":
      return t`Famiglie italiane e istituzioni senza scopo di lucro, compresi i risparmiatori che comprano BTP direttamente.`;
    case "nonFinancialCorp":
      return t`Società italiane non finanziarie.`;
    case "restOfWorld":
      return t`Governi, banche centrali, fondi e altri investitori fuori dall’Italia.`;
  }
}

function compositionReleaseNote(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot, year: number): string {
  const total = data.compositionTotals.find(row => row.year === year);
  const stock = data.stock.find(row => row.year === year);
  if (total === undefined || stock === undefined || Math.abs(total.euro - stock.euro) <= Math.max(2_000_000, Math.abs(total.euro) * 1e-6)) return "";
  return t` La serie storica riporta ${compactMoney(t, formatters, stock.euro)} per lo stesso anno: è una pubblicazione Eurostat distinta da questa composizione.`;
}

export function debtHolders(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): DebtHolders | null {
  const row = data.holders.at(-1);
  if (row === undefined) return null;
  const total = data.compositionTotals.find(item => item.year === row.year)?.euro;
  if (total === undefined || !(total > 0)) return null;
  const keys = [...DEBT_HOLDER_KEYS].sort((a, b) => row[b] - row[a]);
  const top = keys[0];
  if (top === undefined) return null;
  const geometry = waterfallRows(
    total,
    keys.map(key => row[key]),
    total
  );
  const share = (key: DebtHolderKey): string => percent(formatters, (row[key] / total) * 100);
  const provisional = Object.values(row.flags ?? {}).includes("p");
  return {
    total,
    label: t`Il gruppo più grande, fine ${row.year}`,
    value: compactMoney(t, formatters, row[top]),
    note: t`${debtHolderShort(t, top)}: ${share(top)} del debito`,
    caption:
      (provisional
        ? t`Quote sul totale ufficiale della composizione: calcolo del portale. Dati ${row.year} provvisori (Eurostat).`
        : t`Quote sul totale ufficiale della composizione: calcolo del portale.`) + compositionReleaseNote(t, formatters, data, row.year),
    bars: keys.map((key, index) => ({
      key,
      name: debtHolderShort(t, key),
      value: t`${share(key)} · ${compactMoney(t, formatters, row[key])}`,
      width: geometry[index + 1]?.width ?? 0,
      offset: geometry[index + 1]?.offset ?? 0,
      about: holderAbout(t, key)
    }))
  };
}

// Domanda 4, «Quanto costano gli interessi?»: gli interessi passivi di tutta la PA (Eurostat, D.41,
// competenza economica, consolidati) e, separata, la voce interessi del bilancio dello Stato (BDAP),
// che è un'autorizzazione del solo Stato centrale. Nessuna differenza fra le due.
export interface DebtInterest {
  readonly label: string;
  readonly value: string;
  readonly note: string;
  readonly state: string;
}

export function debtInterest(t: Translate, formatters: MoneyFormatters, data: DebtPageData): DebtInterest | null {
  const row = data.debt.interest.at(-1);
  const state = data.account.series.filter(item => Number.isFinite(item.actual.interestSpending) && item.actual.interestSpending > 0).at(-1);
  if (row === undefined || state === undefined) return null;
  return {
    label: t`Interessi passivi nel ${row.year}`,
    value: compactMoney(t, formatters, row.euro),
    note: t`di tutta la pubblica amministrazione, registrati quando maturano (Eurostat)`,
    state: t`Il solo Stato centrale autorizza ${compactMoney(t, formatters, state.actual.interestSpending)} per interessi e altri oneri finanziari nel ${state.year}: è una previsione definitiva, non un pagamento. Eurostat conta invece tutti gli enti pubblici, con regole diverse: le due cifre non si sottraggono.`
  };
}

export interface DebtEducationComparison {
  readonly year: number;
  readonly interest: number;
  readonly school: number;
  readonly university: number;
  readonly education: number;
  readonly answer: string;
}

// Solo autorizzazioni definitive del bilancio dello Stato, nello stesso anno: i saldi e le
// missioni BDAP hanno lo stesso perimetro e criterio. Non usa gli interessi PA di Eurostat.
export function debtEducationComparison(t: Translate, formatters: MoneyFormatters, data: StateAccountSnapshot): DebtEducationComparison | null {
  for (const row of [...data.series].reverse()) {
    if (hasUnavailableDeepDetails(row, SPENDING_GROUPS)) continue;
    const missions = [...Object.values(row.deepDetails.currentSpending).flat(), ...Object.values(row.deepDetails.capitalSpending).flat()];
    const schoolItems = missions.filter(item => item.code === "022");
    const universityItems = missions.filter(item => item.code === "023");
    const interest = row.actual.interestSpending;
    if (schoolItems.length === 0 || universityItems.length === 0 || !Number.isFinite(interest) || interest < 0) continue;
    const school = schoolItems.reduce((sum, item) => sum + item.value, 0);
    const university = universityItems.reduce((sum, item) => sum + item.value, 0);
    const education = school + university;
    return {
      year: row.year,
      interest,
      school,
      university,
      education,
      answer: t`Nel ${row.year} il solo bilancio dello Stato autorizza ${compactMoney(t, formatters, interest)} per interessi e altri oneri finanziari e ${compactMoney(t, formatters, education)} per scuola e università: ${compactMoney(t, formatters, school)} per la missione «Istruzione scolastica» (022) e ${compactMoney(t, formatters, university)} per «Istruzione universitaria e formazione post-universitaria» (023).`
    };
  }
  return null;
}

// «Altre domande sul debito»: la forma (titoli, prestiti, depositi) e la durata all'emissione
// nell'ultimo anno. La forma va dalla più grande; le durate restano in ordine di durata.
export interface DebtSplit {
  readonly total: number;
  readonly title: string;
  readonly caption: string;
  readonly bars: readonly DebtBar[];
}

interface SplitItem {
  readonly key: string;
  readonly name: string;
  readonly about: string;
  readonly value: number;
}

function splitBars(t: Translate, formatters: MoneyFormatters, items: readonly SplitItem[], total: number): DebtBar[] {
  const geometry = waterfallRows(
    total,
    items.map(item => item.value),
    total
  );
  return items.map((item, index) => ({
    key: item.key,
    name: item.name,
    value: t`${percent(formatters, total > 0 ? (item.value / total) * 100 : 0)} · ${compactMoney(t, formatters, item.value)}`,
    width: geometry[index + 1]?.width ?? 0,
    offset: geometry[index + 1]?.offset ?? 0,
    about: item.about
  }));
}

export function debtInstruments(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): DebtSplit | null {
  const row = data.instruments.at(-1);
  if (row === undefined) return null;
  const total = data.compositionTotals.find(item => item.year === row.year)?.euro;
  if (total === undefined || !(total > 0)) return null;
  const items: SplitItem[] = [
    {
      key: "securities",
      name: t`Titoli di Stato`,
      about: t`BTP, BOT, CCT e altri titoli negoziabili emessi sul mercato: la grande maggioranza del debito italiano.`,
      value: row.securities
    },
    {
      key: "loans",
      name: t`Prestiti`,
      about: t`Prestiti ricevuti da banche, altri Stati o istituzioni internazionali (per esempio i fondi europei), non negoziati come titoli.`,
      value: row.loans
    },
    {
      key: "currencyDeposits",
      name: t`Valuta e depositi`,
      about: t`Depositi e altre passività comprese nella voce ufficiale «Valuta e depositi».`,
      value: row.currencyDeposits
    }
  ];
  return {
    total,
    title: t`In che forma è il debito? Fine ${row.year}`,
    caption:
      (Object.values(row.flags ?? {}).includes("p") ? t`Dati ${row.year} provvisori (Eurostat).` : t`Dati ${row.year} (Eurostat).`) +
      compositionReleaseNote(t, formatters, data, row.year),
    bars: splitBars(
      t,
      formatters,
      items.sort((a, b) => b.value - a.value),
      total
    )
  };
}

export function debtMaturity(t: Translate, formatters: MoneyFormatters, data: DebtSnapshot): DebtSplit | null {
  const row = data.maturity.at(-1);
  if (row === undefined) return null;
  const total = data.compositionTotals.find(item => item.year === row.year)?.euro;
  if (total === undefined || !(total > 0)) return null;
  const items: SplitItem[] = [
    {
      key: "upTo1",
      name: t`Fino a 1 anno`,
      about: t`Emesso con durata originaria non superiore a un anno: BOT e altri strumenti a breve. Nella classificazione europea è la definizione di “debito a breve termine”.`,
      value: row.upTo1
    },
    { key: "y1to5", name: t`1-5 anni`, about: t`Emesso con durata originaria tra 1 e 5 anni.`, value: row.y1to5 },
    {
      key: "y5to10",
      name: t`5-10 anni`,
      about: t`Emesso con durata originaria tra 5 e 10 anni: la classe in cui rientra il BTP decennale, il titolo di riferimento del debito italiano.`,
      value: row.y5to10
    },
    { key: "y10to30", name: t`10-30 anni`, about: t`Emesso con durata originaria tra 10 e 30 anni.`, value: row.y10to30 },
    {
      key: "over30",
      name: t`Oltre 30 anni`,
      about: t`Emesso con durata originaria superiore a 30 anni: la parte più lontana nel tempo al momento dell’emissione.`,
      value: row.over30
    }
  ];
  return {
    total,
    title: t`Con quale durata è emesso il debito? Fine ${row.year}`,
    caption:
      (Object.values(row.flags ?? {}).includes("p") ? t`Dati ${row.year} provvisori (Eurostat).` : t`Dati ${row.year} (Eurostat).`) +
      compositionReleaseNote(t, formatters, data, row.year),
    bars: splitBars(t, formatters, items, total)
  };
}

function writeBars(texts: Record<string, string>, prefix: string, bars: readonly DebtBar[]): void {
  bars.forEach((bar, index) => {
    const key = `${prefix}-${String(index + 1)}`;
    texts[`${key}-name`] = bar.name;
    texts[`${key}-value`] = bar.value;
    if (bar.about) texts[`${key}-about`] = bar.about;
  });
}

// Il risultato di ricerca della pagina (SearchHead in leads.ts): la cifra e l'anno del debito nel titolo,
// la frase d'apertura, il primo detentore e gli interessi nella descrizione. Sono le tre domande che le
// ricerche fanno di più: quanto è, chi lo detiene, quanto costa.
export function debtHead(t: Translate, formatters: MoneyFormatters, lang: LeadLanguage, data: DebtPageData): SearchHead | null {
  const lead = debtLead(t, formatters, lang, data.debt);
  const stock = debtStock(t, formatters, data);
  const holders = debtHolders(t, formatters, data.debt);
  const interest = debtInterest(t, formatters, data);
  const last = data.debt.stock.at(-1);
  const first = data.debt.stock[0];
  if (lead === null || stock === null || holders === null || interest === null || last === undefined || first === undefined) return null;
  return {
    title: t`Debito pubblico italiano: ${stock.value} a fine ${last.year}, chi lo detiene · Come siamo messi?`,
    description: `${lead} ${t`${holders.note}. ${interest.label}: ${interest.value}. La serie dal ${first.year} e il confronto con l’UE-27, dati Eurostat.`}`
  };
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e
// le riscrive il browser all'arrivo dei dati (src/site/debt-page.ts), con la stessa funzione.
export function debtTexts(t: Translate, formatters: MoneyFormatters, lang: LeadLanguage, data: DebtPageData): Readonly<Record<string, string>> | null {
  const lead = debtLead(t, formatters, lang, data.debt);
  const stock = debtStock(t, formatters, data);
  const history = debtHistory(t, formatters, data.debt);
  const holders = debtHolders(t, formatters, data.debt);
  const interest = debtInterest(t, formatters, data);
  const instruments = debtInstruments(t, formatters, data.debt);
  const maturity = debtMaturity(t, formatters, data.debt);
  const education = debtEducationComparison(t, formatters, data.account);
  if (lead === null || stock === null || history === null || holders === null) return null;
  if (interest === null || instruments === null || maturity === null) return null;
  const texts: Record<string, string> = {
    debt: lead,
    "debt-stock-label": stock.label,
    "debt-stock-value": stock.value,
    "debt-stock-note": stock.note,
    "debt-ratio-scale-high": percent(formatters, stock.scale),
    "debt-holder-scale-high": compactMoney(t, formatters, holders.total),
    "debt-instrument-scale-high": compactMoney(t, formatters, instruments.total),
    "debt-maturity-scale-high": compactMoney(t, formatters, maturity.total),
    "debt-ratio-title": t`Debito in percentuale del PIL, ${stock.year}`,
    "debt-history-label": history.label,
    "debt-history-answer": history.answer,
    "debt-holder-total-name": t`Totale dei detentori`,
    "debt-holder-total-value": compactMoney(t, formatters, holders.total),
    "debt-instrument-total-name": t`Totale per forma del debito`,
    "debt-instrument-total-value": compactMoney(t, formatters, instruments.total),
    "debt-maturity-total-name": t`Totale per durata all’emissione`,
    "debt-maturity-total-value": compactMoney(t, formatters, maturity.total),
    "debt-holders-label": holders.label,
    "debt-holders-value": holders.value,
    "debt-holders-note": holders.note,
    "debt-holders-caption": holders.caption,
    "debt-interest-label": interest.label,
    "debt-interest-value": interest.value,
    "debt-interest-note": interest.note,
    "debt-interest-state": interest.state,
    "debt-education-answer":
      education?.answer ?? t`Il confronto fra interessi e istruzione non è disponibile: mancano dati dello stesso anno nel rendiconto dello Stato.`,
    "debt-instruments-title": instruments.title,
    "debt-instruments-caption": instruments.caption,
    "debt-maturity-title": maturity.title,
    "debt-maturity-caption": maturity.caption
  };
  writeBars(texts, "debt-ratio", stock.bars);
  writeBars(texts, "debt-holder", holders.bars);
  writeBars(texts, "debt-instrument", instruments.bars);
  writeBars(texts, "debt-maturity", maturity.bars);
  return texts;
}

// Le larghezze di tutte le barre della pagina, per nome di data-lead-width (vedi debtTexts).
export function debtWidths(t: Translate, formatters: MoneyFormatters, data: DebtPageData): Readonly<Record<string, string>> | null {
  const stock = debtStock(t, formatters, data);
  const holders = debtHolders(t, formatters, data.debt);
  const instruments = debtInstruments(t, formatters, data.debt);
  const maturity = debtMaturity(t, formatters, data.debt);
  if (stock === null || holders === null || instruments === null || maturity === null) return null;
  const widths: Record<string, string> = {
    "debt-holder-total": "100%",
    "debt-instrument-total": "100%",
    "debt-maturity-total": "100%"
  };
  for (const [prefix, bars] of [
    ["debt-ratio", stock.bars],
    ["debt-holder", holders.bars],
    ["debt-instrument", instruments.bars],
    ["debt-maturity", maturity.bars]
  ] as const)
    bars.forEach((bar, index) => {
      widths[`${prefix}-${String(index + 1)}`] = widthStyle(bar.width);
      if (prefix !== "debt-ratio") widths[`${prefix}-${String(index + 1)}-gap`] = widthStyle(bar.offset);
    });
  return widths;
}
