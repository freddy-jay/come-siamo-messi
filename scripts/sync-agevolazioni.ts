// Le agevolazioni fiscali di /agevolazioni: chi può averle, quanto valgono, come si chiedono, e che cosa
// costano secondo il Rapporto annuale sulle spese fiscali del MEF. Scrive public/data/agevolazioni.json.
//
// A differenza degli altri snapshot non scarica niente: requisiti e canali non sono pubblicati come dati,
// stanno nei testi di legge e nelle guide dell'Agenzia delle Entrate, e il Rapporto esce solo in PDF.
// Sono curati a mano qui, come l'indice ISTAT di sync-inflation.ts e le aliquote di sync-euro-journey.ts:
// ogni requisito porta la norma o la guida da cui viene, ogni indirizzo passa il controllo sugli host
// ufficiali, e CHECKED_ON dice il giorno in cui le regole sono state rilette sui testi.
//
// Come si aggiorna (ogni anno, dopo la legge di bilancio, e quando escono modello e istruzioni del 730):
// 1. rileggere ogni norma su Normattiva con !vig=<31 dicembre dell'anno nuovo> e le guide dell'Agenzia;
// 2. aggiornare RULES_YEAR, CHECKED_ON, testi, soglie e la lista «uncertain» di ogni misura;
// 3. aggiornare REPORT con la nuova edizione del Rapporto (pagine del PDF comprese);
// 4. npm run sync:agevolazioni, poi npm run check.
// test/agevolazioni.test.ts diventa rosso quando l'anno delle regole è passato: la pagina, intanto, dice
// al lettore che le regole sono da ricontrollare invece di dare esiti scaduti.
//
//   node scripts/sync-agevolazioni.ts
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { BenefitCheck, BenefitId, BenefitMeasure, BenefitReport, BenefitSource, BenefitsSnapshot, Bilingual } from "../src/site/types.ts";
import { OfficialHostError, ScriptError } from "./errors.ts";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/agevolazioni.json");

// L'anno delle spese a cui valgono le regole, e il giorno in cui sono state rilette.
export const RULES_YEAR = 2026;
export const CHECKED_ON = "2026-11-30";

// Gli unici siti da cui una scheda può citare: testi di legge, Gazzetta Ufficiale, Agenzia delle Entrate,
// MEF e Ragioneria. Host esatti, non suffissi: un sottodominio nuovo va aggiunto apposta.
export const BENEFIT_HOSTS: ReadonlySet<string> = new Set([
  "www.normattiva.it",
  "www.gazzettaufficiale.it",
  "www.agenziaentrate.gov.it",
  "www.mef.gov.it",
  "www.rgs.mef.gov.it"
]);

export function officialBenefitUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || !BENEFIT_HOSTS.has(url.hostname) || url.port || url.username || url.password)
    throw new OfficialHostError(url.href, `Fonte di un'agevolazione fuori dai siti ufficiali: ${url.origin}${url.pathname}`);
  return url;
}

// Fra una cifra e la sua unità lo spazio non va a capo («129,11 €», «250 mila»): lo mette qui, una volta,
// invece che a mano in ogni frase (test/numbers.test.ts lo controlla sulle pagine).
const UNIT_SPACE = /(\d) (?=(?:mila|milioni|mln|mld|miliardi|punti|€|thousand|million|billion|points)(?!\p{L}))/gu;
const glued = (value: string): string => value.replace(UNIT_SPACE, "$1\u00a0");
const text = (it: string, en: string): Bilingual => ({ it: glued(it), en: glued(en) });
const source = (it: string, en: string, url: string): BenefitSource => ({ label: text(it, en), url });

// ---------------------------------------------------------------------------
// Le fonti citate più volte
// ---------------------------------------------------------------------------

const VIG = `!vig=${RULES_YEAR}-12-31`;
const TUIR = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.presidente.repubblica:1986-12-22;917";

const ART_15 = source("TUIR, art. 15 (detrazioni per oneri)", "TUIR (income tax code), art. 15 (deductions for expenses)", `${TUIR}~art15${VIG}`);
const ART_16 = source("TUIR, art. 16 (detrazioni per canoni di locazione)", "TUIR, art. 16 (deductions for rent)", `${TUIR}~art16${VIG}`);
const ART_16_BIS = source("TUIR, art. 16-bis (recupero del patrimonio edilizio)", "TUIR, art. 16-bis (renovation of buildings)", `${TUIR}~art16bis${VIG}`);
const ART_16_TER = source("TUIR, art. 16-ter (riordino delle detrazioni)", "TUIR, art. 16-ter (cap on deductions)", `${TUIR}~art16ter${VIG}`);
const DL_63_2013 = source(
  "D.L. 63/2013, art. 16, comma 1 (aliquote 2025-2027)",
  "Decree-law 63/2013, art. 16, paragraph 1 (rates 2025-2027)",
  `https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2013-06-04;63~art16${VIG}`
);
const L_160_2019 = source(
  "L. 160/2019, art. 1, commi 679-680 (pagamenti tracciabili)",
  "Law 160/2019, art. 1, paragraphs 679-680 (traceable payments)",
  "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2019-12-27;160~art1-com679"
);
const L_190_2014 = source(
  "L. 190/2014, art. 1, commi 54-89 (regime forfetario)",
  "Law 190/2014, art. 1, paragraphs 54-89 (flat-rate regime)",
  `https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2014-12-23;190~art1${VIG}`
);
const L_207_2024 = source(
  "L. 207/2024 (legge di bilancio 2025), art. 1, comma 12",
  "Law 207/2024 (2025 budget law), art. 1, paragraph 12",
  `https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2024-12-30;207~art1${VIG}`
);
const L_199_2025 = source(
  "L. 199/2025 (legge di bilancio 2026), Gazzetta Ufficiale n. 301 del 30 dicembre 2025",
  "Law 199/2025 (2026 budget law), Official Journal no. 301 of 30 December 2025",
  "https://www.gazzettaufficiale.it/eli/id/2025/12/30/25G00212/sg"
);
const ISTRUZIONI_730 = source(
  "Agenzia delle Entrate, istruzioni del modello 730/2026",
  "Agenzia delle Entrate, instructions for the 730/2026 return",
  "https://www.agenziaentrate.gov.it/portale/documents/20143/9764684/730_2026_istruzioni_+agg+28+05+2026.pdf"
);
const AE_SANITARIE = source(
  "Agenzia delle Entrate, «Spese sanitarie» (agevolazioni della dichiarazione 2026)",
  "Agenzia delle Entrate, «Spese sanitarie» (health expenses, 2026 return)",
  "https://www.agenziaentrate.gov.it/portale/documents/20143/10186910/Spese_sanitarie.pdf"
);
const AE_ALTRE = source(
  "Agenzia delle Entrate, «Altre detrazioni e deduzioni» (agevolazioni della dichiarazione 2026)",
  "Agenzia delle Entrate, «Altre detrazioni e deduzioni» (other deductions, 2026 return)",
  "https://www.agenziaentrate.gov.it/portale/documents/20143/10186910/Altre_detrazioni_e_deduzioni.pdf"
);
const AE_RISTRUTTURAZIONI = source(
  "Agenzia delle Entrate, guida «Ristrutturazioni edilizie: le agevolazioni fiscali» (febbraio 2026)",
  "Agenzia delle Entrate, guide «Ristrutturazioni edilizie: le agevolazioni fiscali» (February 2026)",
  "https://www.agenziaentrate.gov.it/portale/documents/d/guest/ristrutturazioni_edilizie_le_agevolazioni_fiscali-1"
);
const AE_RECUPERO = source(
  "Agenzia delle Entrate, «Recupero del patrimonio edilizio» (agevolazioni della dichiarazione 2026)",
  "Agenzia delle Entrate, «Recupero del patrimonio edilizio» (renovation, 2026 return)",
  "https://www.agenziaentrate.gov.it/portale/documents/20143/10186910/Recupero_patrimonio_edilizio.pdf"
);
const AE_FORFETARIO = source(
  "Agenzia delle Entrate, «Regime forfetario: che cos'è»",
  "Agenzia delle Entrate, «Regime forfetario: che cos'è» (flat-rate regime)",
  "https://www.agenziaentrate.gov.it/portale/regime-forfetario-le-regole-2020-/infogen-regime-forfetario-le-regole-2020-"
);
const AE_FORFETARIO_ACCESSO = source(
  "Agenzia delle Entrate, «Regime forfetario: modalità di accesso»",
  "Agenzia delle Entrate, «Regime forfetario: modalità di accesso» (how to join)",
  "https://www.agenziaentrate.gov.it/portale/regime-forfetario-le-regole-2020-/modalita-di-accesso-al-regime"
);

// ---------------------------------------------------------------------------
// Il Rapporto annuale sulle spese fiscali 2026 (MEF, ottobre 2026), allegato allo stato di previsione
// dell'entrata del disegno di legge di bilancio 2027-2029. Pagine del PDF pubblicato dal MEF.
// ---------------------------------------------------------------------------

const REPORT_URL = "https://www.mef.gov.it/export/sites/MEF/documenti-allegati/2026/Rapporto-sulle-spese-fiscali-RSF-2026.pdf";

export const REPORT = {
  edition: 2026,
  published: "2026-10-30",
  source: source("MEF, Rapporto annuale sulle spese fiscali 2026 (PDF)", "MEF, Annual report on tax expenditures 2026 (PDF, Italian)", REPORT_URL),
  mirror: source(
    "Lo stesso Rapporto nello stato di previsione dell'entrata, disegno di legge di bilancio 2027-2029 (Ragioneria generale dello Stato)",
    "The same report in the revenue estimates of the 2027-2029 budget bill (State General Accounting Office)",
    "https://www.rgs.mef.gov.it/_Documenti/VERSIONE-I/attivita_istituzionali/formazione_e_gestione_del_bilancio/bilancio_di_previsione/bilancio_finanziario/2027-2029/DLB/DLB-04-AT-000-ENTRATA.pdf"
  ),
  costYear: 2027,
  measures: 571,
  measuresPage: 12,
  totalMillions: -111903.5,
  totalPage: 12,
  sumWarningPage: 16,
  inForceYear: 2026,
  inForce: 534,
  inForceQuantified: 399,
  inForcePage: 19
} as const satisfies BenefitReport;

// ---------------------------------------------------------------------------
// Le regole comuni
// ---------------------------------------------------------------------------

const COMMON_RULES = [
  {
    id: "reduction120",
    text: text(
      "Sopra 120.000 € di reddito complessivo le detrazioni al 19% si riducono, fino ad azzerarsi a 240.000 €. Non si riducono quelle per le spese sanitarie e per gli interessi dei mutui.",
      "Above €120,000 of total income the 19% deductions shrink, down to zero at €240,000. Those for health expenses and mortgage interest do not shrink."
    ),
    sources: [ART_15]
  },
  {
    id: "cap75",
    text: text(
      "Sopra 75.000 € di reddito c’è un tetto agli oneri detraibili: 14.000 € fino a 100.000 € di reddito, 8.000 € oltre, moltiplicati per 0,50 senza figli a carico, 0,70 con un figlio, 0,85 con due, 1 con più di due o con un figlio disabile. Restano fuori dal tetto le spese sanitarie, gli interessi dei mutui firmati fino al 2024 e le rate dei lavori pagati fino al 2024.",
      "Above €75,000 of income deductible expenses are capped: €14,000 up to €100,000 of income, €8,000 above, multiplied by 0.50 with no dependent children, 0.70 with one, 0.85 with two, 1 with more than two or with a disabled child. Health expenses, interest on mortgages signed up to 2024 and instalments of works paid up to 2024 stay outside the cap."
    ),
    sources: [ART_16_TER, ISTRUZIONI_730]
  },
  {
    id: "cut200",
    text: text(
      "Dal 2026, sopra 200.000 € di reddito, la detrazione per gli oneri al 19% si riduce di 440 €; le spese sanitarie sono escluse.",
      "From 2026, above €200,000 of income, the deduction for 19% expenses is cut by €440; health expenses are excluded."
    ),
    sources: [ART_16_TER, L_199_2025]
  },
  {
    id: "traceable",
    text: text(
      "Le detrazioni al 19% spettano solo se paghi con mezzi tracciabili (carta, bancomat, bonifico), tranne farmaci, dispositivi medici e prestazioni di strutture pubbliche o accreditate con il Servizio sanitario nazionale.",
      "19% deductions are only due if you pay by traceable means (card, bank transfer), except for medicines, medical devices and services of public facilities or those accredited with the National Health Service."
    ),
    sources: [L_160_2019, AE_SANITARIE]
  }
] as const;

const NOT_YET_730_2027 = text(
  "Le spese del 2026 si dichiarano nel 2027, con il modello 730/2027 o Redditi PF 2027, che al giorno del controllo non sono ancora pubblicati: righi e codici citati sono quelli del 730/2026 e possono cambiare.",
  "Expenses of 2026 are declared in 2027, with the 730/2027 or Redditi PF 2027 return, not yet published on the day of the check: the lines and codes quoted are those of the 730/2026 return and may change."
);

// La versione breve di ogni requisito, per l'esito della verifica: si aggiunge in buildSnapshot, e la
// validazione si ferma se ne manca una.
type DraftRequirement = Omit<BenefitMeasure["requirements"][number], "short">;
const requirement = (id: string, it: string, en: string, check: BenefitCheck, sources: readonly BenefitSource[]): DraftRequirement => ({
  id,
  text: text(it, en),
  check,
  sources
});

const SHORT: Readonly<Record<string, Bilingual>> = {
  "health.spent": text("Nel 2026 hai pagato spese mediche, per te o un familiare a carico.", "In 2026 you paid medical expenses, for yourself or a dependant."),
  "health.notRefunded": text("Nessuno te le ha rimborsate.", "Nobody refunded them."),
  "health.traceable": text(
    "Hai pagato con carta o bonifico (contanti solo per farmaci e strutture pubbliche o convenzionate).",
    "You paid by card or transfer (cash only for medicines and public or accredited facilities)."
  ),
  "health.receipt": text("Per i farmaci hai lo scontrino con il codice fiscale.", "For medicines you have a receipt with the tax code."),
  "mortgage.mortgage": text("Hai un mutuo per comprare la casa dove vivi.", "You have a mortgage to buy the home you live in."),
  "mortgage.timing": text(
    "Hai comprato entro un anno dal mutuo e ne hai fatto la tua casa entro un anno.",
    "You bought within a year of the mortgage and moved in within a year of buying."
  ),
  "mortgage.bank": text("La banca è in Italia o nell’UE.", "The bank is in Italy or the EU."),
  "mortgage.share": text("Detrai solo la tua quota di interessi.", "You deduct only your share of the interest."),
  "rent.contract": text("Hai un contratto d’affitto a tuo nome per la casa dove vivi.", "You have a rental contract in your name for the home you live in."),
  "rent.income": text("Reddito fino a 30.987,41 €.", "Income up to €30,987.41."),
  "youngRent.age": text("Nel 2026 hai fra 20 e 30 anni.", "In 2026 you are between 20 and 30."),
  "youngRent.income": text("Reddito fino a 15.493,71 €.", "Income up to €15,493.71."),
  "youngRent.contract": text("Hai un contratto d’affitto, anche per una stanza.", "You rent a home, even just a room."),
  "youngRent.residence": text("È la tua residenza, non la casa dei tuoi genitori.", "It is your residence, not your parents’ home."),
  "youngRent.years": text("Sei nei primi 4 anni di contratto.", "You are in the first 4 years of the contract."),
  "renovation.works": text("Nel 2026 hai pagato lavori di ristrutturazione.", "In 2026 you paid for renovation works."),
  "renovation.title": text(
    "Sei proprietario, inquilino, comodatario o familiare convivente.",
    "You are the owner, a tenant, a borrower or a family member living there."
  ),
  "renovation.kind": text("I lavori sono fra quelli ammessi (niente caldaia a combustibili fossili).", "The works are eligible (no fossil-fuel boiler)."),
  "renovation.transfer": text("Paghi con il bonifico apposito per le ristrutturazioni.", "You pay with the dedicated renovation transfer."),
  "renovation.notices": text("Hai fatto le comunicazioni richieste (ASL, se serve).", "You sent the required notices (health authority, if needed)."),
  "flatRate.vat": text("Hai una partita IVA.", "You have a VAT number."),
  "flatRate.revenue": text("Ricavi 2025 fino a 85.000 €.", "2025 revenue up to €85,000."),
  "flatRate.employment": text(
    "Lavoro dipendente o pensione 2025 fino a 35.000 € (o rapporto finito).",
    "2025 employment or pension income up to €35,000 (or the job has ended)."
  ),
  "flatRate.staff": text("Spese per dipendenti e collaboratori 2025 fino a 20.000 €.", "2025 staff costs up to €20,000."),
  "flatRate.exclusions": text(
    "Nessuna causa di esclusione (per esempio quote in società, lavoro per l’ex datore).",
    "No ground for exclusion (for example partnership stakes, working for your former employer)."
  )
};

function withShort(measure: Omit<BenefitMeasure, "requirements"> & { readonly requirements: readonly DraftRequirement[] }): BenefitMeasure {
  return {
    ...measure,
    requirements: measure.requirements.map(item => {
      const short = SHORT[`${measure.id}.${item.id}`];
      if (short === undefined) throw new ScriptError(`Manca la versione breve del requisito ${measure.id}.${item.id}`);
      return { ...item, short };
    })
  };
}
const SELF = { kind: "self" } as const satisfies BenefitCheck;

// ---------------------------------------------------------------------------
// Le misure
// ---------------------------------------------------------------------------

export const MEASURES = [
  {
    id: "health",
    name: text("Detrazione per le spese sanitarie", "Deduction for health expenses"),
    summary: text("Il 19% delle spese mediche sopra 129,11 € l’anno.", "19% of medical expenses above €129.11 a year."),
    law: source("TUIR, art. 15, comma 1, lettera c)", "TUIR, art. 15, paragraph 1, letter c)", `${TUIR}~art15${VIG}`),
    guide: AE_SANITARIE,
    requirements: [
      requirement(
        "spent",
        "Nel 2026 hai pagato spese sanitarie (visite, esami, farmaci, dispositivi medici con marchio CE, ticket) per te o per un familiare fiscalmente a tuo carico.",
        "In 2026 you paid health expenses (visits, tests, medicines, CE-marked medical devices, prescription charges) for yourself or a dependent family member.",
        { kind: "choice", question: "health", accepts: ["yes"] },
        [ART_15, ISTRUZIONI_730]
      ),
      requirement(
        "notRefunded",
        "La spesa è rimasta a tuo carico: nessuno te l’ha rimborsata (per esempio un’assicurazione o un fondo sanitario).",
        "You bore the expense yourself: nobody refunded it (an insurer or a health fund, for example).",
        SELF,
        [ART_15]
      ),
      requirement(
        "traceable",
        "Hai pagato con carta, bancomat o bonifico. Il contante va bene solo per farmaci, dispositivi medici e prestazioni di strutture pubbliche o accreditate con il Servizio sanitario nazionale.",
        "You paid by card or bank transfer. Cash is accepted only for medicines, medical devices and services of public facilities or those accredited with the National Health Service.",
        SELF,
        [L_160_2019, AE_SANITARIE]
      ),
      requirement(
        "receipt",
        "Per i farmaci hai la fattura o lo scontrino «parlante», con il codice fiscale di chi li usa.",
        "For medicines you have the invoice or an itemised receipt with the tax code of the person who uses them.",
        SELF,
        [ART_15, AE_SANITARIE]
      )
    ],
    value: [
      text(
        "Il 19% della parte delle spese che supera 129,11 € in un anno. Non c’è un tetto massimo.",
        "19% of the part of the expenses above €129.11 in a year. There is no upper limit."
      ),
      text(
        "Sopra 15.493,71 € di spese si può dividere la detrazione in 4 rate annuali.",
        "Above €15,493.71 of expenses the deduction can be split into 4 yearly instalments."
      ),
      text(
        "Non si riduce con i redditi alti: resta fuori dalla riduzione sopra 120.000 €, dal tetto sopra 75.000 € e dal taglio di 440 € sopra 200.000 €.",
        "It does not shrink with high incomes: it is outside the reduction above €120,000, the cap above €75,000 and the €440 cut above €200,000."
      )
    ],
    howTo: [
      text(
        "Nella dichiarazione dei redditi dell’anno dopo: modello 730 o Redditi PF. Nel 730/2026 era il rigo E1.",
        "In the following year’s income tax return: the 730 or Redditi PF return. In the 730/2026 return it was line E1."
      ),
      text(
        "Le spese arrivano quasi sempre già nella dichiarazione precompilata, dal Sistema Tessera Sanitaria: controllale e correggile se manca qualcosa.",
        "The expenses almost always arrive already in the pre-filled return, from the national health card system: check them and correct them if something is missing."
      ),
      text(
        "Conserva fatture, scontrini parlanti e la prova del pagamento tracciabile (ricevuta del POS, estratto conto). Se accetti la precompilata senza modifiche, non devi mostrarli al CAF.",
        "Keep invoices, itemised receipts and proof of traceable payment (card slip, bank statement). If you accept the pre-filled return unchanged you do not need to show them to a tax assistance centre."
      )
    ],
    uncertain: [
      text(
        "Il testo consolidato dell’art. 15 su Normattiva riporta ancora valori vecchi (22% e 250 mila lire): il 19% e la franchigia di 129,11 € vengono dalle istruzioni ufficiali dell’Agenzia delle Entrate.",
        "The consolidated text of art. 15 on Normattiva still shows old values (22% and 250,000 lire): 19% and the €129.11 threshold come from the official instructions of the Agenzia delle Entrate."
      ),
      NOT_YET_730_2027
    ],
    parameters: { threshold: 129.11, rate: 19, instalmentsAbove: 15493.71 },
    report: { number: 224, page: 48, millions: -5315.1, frequency: 23878484, perCapita: -222.6, note: null }
  },
  {
    id: "mortgage",
    name: text("Detrazione per gli interessi del mutuo sulla prima casa", "Deduction for mortgage interest on your main home"),
    summary: text("Il 19% degli interessi del mutuo prima casa, su massimo 4.000 €.", "19% of the interest on your main-home mortgage, on at most €4,000."),
    law: source("TUIR, art. 15, comma 1, lettera b)", "TUIR, art. 15, paragraph 1, letter b)", `${TUIR}~art15${VIG}`),
    guide: ISTRUZIONI_730,
    requirements: [
      requirement(
        "mortgage",
        "Hai un mutuo garantito da ipoteca per comprare la casa in cui vivi abitualmente (abitazione principale).",
        "You have a mortgage secured on the property, taken out to buy the home you normally live in (main home).",
        { kind: "choice", question: "home", accepts: ["mortgage"] },
        [ART_15]
      ),
      requirement(
        "timing",
        "Hai comprato la casa nell’anno prima o nell’anno dopo la firma del mutuo, e l’hai resa la tua abitazione principale entro un anno dall’acquisto (due anni se andava ristrutturata).",
        "You bought the home in the year before or after signing the mortgage, and made it your main home within one year of the purchase (two years if it needed renovation).",
        SELF,
        [ART_15, ISTRUZIONI_730]
      ),
      requirement(
        "bank",
        "La banca ha sede in Italia o in un altro paese dell’Unione europea, oppure una sede stabile in Italia.",
        "The bank is based in Italy or in another European Union country, or has a permanent establishment in Italy.",
        SELF,
        [ART_15]
      ),
      requirement(
        "share",
        "Detrai solo la tua quota: con un mutuo cointestato ognuno detrae la sua parte di interessi (salvo il coniuge fiscalmente a carico).",
        "You deduct only your share: with a joint mortgage each holder deducts their part of the interest (unless the spouse is a dependant).",
        SELF,
        [ART_15, ISTRUZIONI_730]
      )
    ],
    value: [
      text(
        "Il 19% di interessi, oneri accessori e rivalutazioni, su 4.000 € al massimo in tutto, anche con più intestatari: al massimo 760 € all’anno.",
        "19% of interest, ancillary charges and revaluations, on at most €4,000 in total, even with several holders: at most €760 a year."
      ),
      text(
        "Non si riduce sopra 120.000 € di reddito. Sopra 75.000 € gli interessi dei mutui firmati dal 2025 entrano nel tetto agli oneri detraibili; quelli dei mutui fino al 2024 no.",
        "It does not shrink above €120,000 of income. Above €75,000, interest on mortgages signed from 2025 counts towards the cap on deductible expenses; interest on mortgages up to 2024 does not."
      )
    ],
    howTo: [
      text(
        "Nella dichiarazione dei redditi dell’anno dopo: modello 730 o Redditi PF. Nel 730/2026 era il rigo E7, con il codice 7 (mutui fino al 2021), 48 (dal 2022 al 2024) o 57 (dal 2025).",
        "In the following year’s income tax return: the 730 or Redditi PF return. In the 730/2026 return it was line E7, with code 7 (mortgages up to 2021), 48 (2022 to 2024) or 57 (from 2025)."
      ),
      text(
        "Gli interessi arrivano già nella dichiarazione precompilata, dalle comunicazioni delle banche.",
        "The interest arrives already in the pre-filled return, from the banks’ reports."
      ),
      text(
        "Conserva le quietanze degli interessi pagati, il contratto di mutuo e l’atto di acquisto.",
        "Keep the receipts for the interest paid, the mortgage contract and the purchase deed."
      )
    ],
    uncertain: [
      text(
        "Non è ancora chiaro se il taglio di 440 € sopra 200.000 € di reddito (legge di bilancio 2026) valga anche per gli interessi dei mutui: il testo sembra dire di sì, ma l’Agenzia delle Entrate non l’ha ancora chiarito.",
        "It is not yet clear whether the €440 cut above €200,000 of income (2026 budget law) also applies to mortgage interest: the text seems to say so, but the Agenzia delle Entrate has not clarified it yet."
      ),
      text(
        "L’elenco dei documenti da conservare segue la prassi delle istruzioni del 730, non un elenco di legge.",
        "The list of documents to keep follows the practice of the 730 instructions, not a list set by law."
      ),
      NOT_YET_730_2027
    ],
    parameters: { maxInterest: 4000, rate: 19 },
    report: { number: 180, page: 44, millions: -1450.3, frequency: 4685145, perCapita: -309.6, note: null }
  },
  {
    id: "rent",
    name: text("Detrazione per chi paga l’affitto della casa in cui vive", "Deduction for tenants of their main home"),
    summary: text(
      "300 o 150 € l’anno (di più con il canone concordato). Reddito fino a 30.987,41 €.",
      "€300 or €150 a year (more with agreed rent). Income up to €30,987.41."
    ),
    law: source("TUIR, art. 16, commi 01 e 1", "TUIR, art. 16, paragraphs 01 and 1", `${TUIR}~art16${VIG}`),
    guide: AE_ALTRE,
    requirements: [
      requirement(
        "contract",
        "Sei intestatario di un contratto di affitto (legge 431/1998) per la casa in cui vivi abitualmente.",
        "You hold a rental contract (law 431/1998) for the home you normally live in.",
        { kind: "choice", question: "home", accepts: ["rented"] },
        [ART_16, AE_ALTRE]
      ),
      requirement(
        "income",
        "Il tuo reddito complessivo non supera 30.987,41 €.",
        "Your total income does not exceed €30,987.41.",
        { kind: "atMost", question: "income", limit: 30987.41, overLimit: "unmet" },
        [ART_16]
      )
    ],
    value: [
      text(
        "Contratto a canone libero: 300 € con reddito fino a 15.493,71 €, 150 € fino a 30.987,41 €.",
        "Free-market rent: €300 with income up to €15,493.71, €150 up to €30,987.41."
      ),
      text(
        "Contratto a canone concordato (accordi territoriali): 495,80 € e 247,90 € con le stesse soglie.",
        "Agreed-rent contract (local agreements): €495.80 and €247.90 with the same thresholds."
      ),
      text(
        "In proporzione ai giorni in cui la casa è stata la tua abitazione principale. Non si somma alla detrazione per i giovani: si sceglie la più conveniente. Se supera l’imposta, la parte in più ti viene riconosciuta lo stesso.",
        "In proportion to the days the home was your main home. It does not add up with the young people’s deduction: you choose the better one. If it exceeds your tax, the excess is still granted to you."
      )
    ],
    howTo: [
      text(
        "Nella dichiarazione dei redditi dell’anno dopo: modello 730 o Redditi PF. Nel 730/2026 era il rigo E71, con il tipo di contratto, i giorni e la tua percentuale se il contratto è cointestato.",
        "In the following year’s income tax return: the 730 or Redditi PF return. In the 730/2026 return it was line E71, with the contract type, the days and your share if the contract is joint."
      ),
      text(
        "Conserva il contratto registrato e una dichiarazione che la casa è la tua abitazione principale.",
        "Keep the registered contract and a statement that the home is your main home."
      )
    ],
    uncertain: [
      text(
        "Non abbiamo verificato se la detrazione arriva già nella dichiarazione precompilata.",
        "We have not verified whether the deduction arrives already in the pre-filled return."
      ),
      NOT_YET_730_2027
    ],
    parameters: { lowIncome: 15493.71, highIncome: 30987.41, freeLow: 300, freeHigh: 150, agreedLow: 495.8, agreedHigh: 247.9 },
    report: { number: 184, page: 45, millions: -335.7, frequency: 1714758, perCapita: -195.8, note: null }
  },
  {
    id: "youngRent",
    name: text("Detrazione per l’affitto dei giovani fra 20 e 30 anni", "Rent deduction for young people aged 20 to 30"),
    summary: text("Il 20% dell’affitto, da 991,60 a 2.000 € l’anno, per 4 anni.", "20% of the rent, €991.60 to €2,000 a year, for 4 years."),
    law: source("TUIR, art. 16, comma 1-ter", "TUIR, art. 16, paragraph 1-ter", `${TUIR}~art16${VIG}`),
    guide: AE_ALTRE,
    requirements: [
      requirement(
        "age",
        "Nel 2026 hai avuto fra 20 e 30 anni almeno per una parte dell’anno (al 1° gennaio 2026 avevi fra 19 e 30 anni).",
        "In 2026 you were between 20 and 30 for at least part of the year (on 1 January 2026 you were between 19 and 30).",
        { kind: "between", question: "age", min: 19, max: 30 },
        [ART_16, ISTRUZIONI_730]
      ),
      requirement(
        "income",
        "Il tuo reddito complessivo non supera 15.493,71 €.",
        "Your total income does not exceed €15,493.71.",
        { kind: "atMost", question: "income", limit: 15493.71, overLimit: "unmet" },
        [ART_16]
      ),
      requirement(
        "contract",
        "Hai un contratto di affitto (legge 431/1998) per una casa intera o per una sua parte, anche una stanza.",
        "You have a rental contract (law 431/1998) for a whole home or part of it, even a room.",
        { kind: "choice", question: "home", accepts: ["rented"] },
        [ART_16]
      ),
      requirement(
        "residence",
        "La casa è la tua residenza ed è diversa dall’abitazione principale dei tuoi genitori.",
        "The home is your residence and is not your parents’ main home.",
        SELF,
        [ART_16]
      ),
      requirement(
        "years",
        "Sei nei primi 4 anni del contratto, e l’hai firmato prima di compiere 31 anni.",
        "You are within the first 4 years of the contract, and you signed it before turning 31.",
        SELF,
        [ART_16, ISTRUZIONI_730]
      )
    ],
    value: [
      text(
        "Il 20% del canone annuo, con un minimo di 991,60 € e un massimo di 2.000 €.",
        "20% of the yearly rent, with a minimum of €991.60 and a maximum of €2,000."
      ),
      text(
        "In proporzione ai giorni di residenza. Non si somma alle altre detrazioni per l’affitto: si sceglie la più conveniente. Se supera l’imposta, la parte in più ti viene riconosciuta lo stesso.",
        "In proportion to the days of residence. It does not add up with the other rent deductions: you choose the better one. If it exceeds your tax, the excess is still granted to you."
      )
    ],
    howTo: [
      text(
        "Nella dichiarazione dei redditi dell’anno dopo: modello 730 o Redditi PF. Nel 730/2026 era il rigo E71 con il codice 4, e il canone pagato nella colonna 4.",
        "In the following year’s income tax return: the 730 or Redditi PF return. In the 730/2026 return it was line E71 with code 4, and the rent paid in column 4."
      ),
      text("Conserva il contratto registrato e le ricevute dell’affitto.", "Keep the registered contract and the rent receipts.")
    ],
    uncertain: [NOT_YET_730_2027],
    parameters: { rate: 20, minimum: 991.6, maximum: 2000 },
    report: {
      number: 184,
      page: 45,
      millions: -335.7,
      frequency: 1714758,
      perCapita: -195.8,
      note: text(
        "Il Rapporto non stima questa detrazione a parte: è compresa nella misura 184, con le altre detrazioni per l’affitto.",
        "The report does not estimate this deduction separately: it is included in measure 184, with the other rent deductions."
      )
    }
  },
  {
    id: "renovation",
    name: text("Detrazione per le ristrutturazioni edilizie", "Deduction for building renovation"),
    summary: text(
      "Nel 2026: 50% sulla casa tua dove vivi, 36% negli altri casi. In 10 anni.",
      "In 2026: 50% on the home you own and live in, 36% otherwise. Over 10 years."
    ),
    law: source("TUIR, art. 16-bis, e D.L. 63/2013, art. 16", "TUIR, art. 16-bis, and decree-law 63/2013, art. 16", `${TUIR}~art16bis${VIG}`),
    guide: AE_RISTRUTTURAZIONI,
    requirements: [
      requirement(
        "works",
        "Nel 2026 hai pagato lavori di manutenzione straordinaria, restauro o ristrutturazione su un’abitazione (la manutenzione ordinaria conta solo sulle parti comuni del condominio).",
        "In 2026 you paid for extraordinary maintenance, restoration or renovation works on a dwelling (ordinary maintenance counts only on the common parts of a building).",
        { kind: "choice", question: "works", accepts: ["yes"] },
        [ART_16_BIS, AE_RISTRUTTURAZIONI, AE_RECUPERO]
      ),
      requirement(
        "title",
        "Hai un titolo sull’immobile: proprietà o altro diritto reale, affitto o comodato registrato, oppure sei un familiare o un convivente di fatto che ci abita.",
        "You hold a title to the property: ownership or another right in rem, a registered lease or loan for use, or you are a family member or partner living there.",
        SELF,
        [ART_16_BIS, AE_RISTRUTTURAZIONI]
      ),
      requirement(
        "kind",
        "I lavori sono fra quelli dell’art. 16-bis, comma 1, e non sostituiscono l’impianto di riscaldamento con una caldaia a combustibili fossili.",
        "The works are among those of art. 16-bis, paragraph 1, and do not replace the heating system with a fossil-fuel boiler.",
        SELF,
        [ART_16_BIS, DL_63_2013]
      ),
      requirement(
        "transfer",
        "Paghi con il bonifico «parlante» per le ristrutturazioni: causale con la norma, tuo codice fiscale, partita IVA dell’impresa.",
        "You pay by the dedicated renovation bank transfer: reference to the law, your tax code, the firm’s VAT number.",
        SELF,
        [ART_16_BIS, AE_RISTRUTTURAZIONI]
      ),
      requirement(
        "notices",
        "Se le norme sui cantieri la chiedono, hai inviato la comunicazione all’ASL prima di iniziare; per lavori oltre 70.000 € il contratto indica il contratto collettivo dell’edilizia applicato.",
        "Where building-site rules require it, you notified the local health authority before starting; for works above €70,000 the contract states the construction collective agreement applied.",
        SELF,
        [AE_RISTRUTTURAZIONI]
      )
    ],
    value: [
      text(
        "Per le spese del 2026: 50% se sei proprietario o hai un diritto reale e l’immobile è la tua abitazione principale (o quella di un familiare), 36% in tutti gli altri casi.",
        "For 2026 expenses: 50% if you are the owner or hold a right in rem and the property is your main home (or a family member’s), 36% in all other cases."
      ),
      text(
        "Fino a 96.000 € di spesa per unità immobiliare, in 10 rate annuali uguali. Nel 2027 le aliquote scendono al 36% e al 30%.",
        "Up to €96,000 of expenses per dwelling, in 10 equal yearly instalments. In 2027 the rates fall to 36% and 30%."
      ),
      text(
        "Sopra 75.000 € di reddito le rate dei lavori pagati dal 2025 entrano nel tetto agli oneri detraibili.",
        "Above €75,000 of income, instalments of works paid from 2025 count towards the cap on deductible expenses."
      )
    ],
    howTo: [
      text(
        "Nella dichiarazione dei redditi, ogni anno per 10 anni: modello 730 o Redditi PF. Nel 730/2026 erano i righi da E41 a E43 (codice 3 nella colonna 7 per il 50% sull’abitazione principale) e da E51 a E53 per i dati dell’immobile.",
        "In the income tax return, every year for 10 years: the 730 or Redditi PF return. In the 730/2026 return they were lines E41 to E43 (code 3 in column 7 for 50% on the main home) and E51 to E53 for the property data."
      ),
      text(
        "Sconto in fattura e cessione del credito non sono più disponibili, salvo deroghe: resta la detrazione in dichiarazione. La banca trattiene l’11% sul bonifico all’impresa.",
        "Invoice discount and credit transfer are no longer available, save for exceptions: the deduction in the tax return remains. The bank withholds 11% on the transfer to the firm."
      ),
      text(
        "Conserva fatture, ricevute dei bonifici, il titolo edilizio (o una dichiarazione sostitutiva), la comunicazione all’ASL se dovuta, il consenso del proprietario se sei inquilino e la delibera per le parti comuni. Per i lavori con risparmio energetico, comunicazione all’ENEA entro 90 giorni dalla fine.",
        "Keep invoices, transfer receipts, the building permit (or a sworn statement), the health authority notice if due, the owner’s consent if you are a tenant and the resolution for common parts. For energy-saving works, notify ENEA within 90 days of completion."
      )
    ],
    uncertain: [NOT_YET_730_2027],
    parameters: { mainHomeRate: 50, otherRate: 36, maxExpense: 96000, instalments: 10 },
    report: {
      number: 205,
      page: 47,
      millions: -10979.4,
      frequency: null,
      perCapita: null,
      note: text(
        "Misura 205 del Rapporto, la detrazione maggiorata sui lavori dell’art. 16-bis. Il Rapporto non ne pubblica la frequenza.",
        "Measure 205 of the report, the increased deduction on art. 16-bis works. The report does not publish its frequency."
      )
    }
  },
  {
    id: "flatRate",
    name: text("Regime forfetario per lavoratori autonomi", "Flat-rate regime for the self-employed"),
    summary: text(
      "Imposta del 15% (5% i primi 5 anni) al posto di IRPEF. Ricavi fino a 85.000 €.",
      "A 15% tax (5% for the first 5 years) instead of IRPEF. Revenue up to €85,000."
    ),
    law: L_190_2014,
    guide: AE_FORFETARIO,
    requirements: [
      requirement(
        "vat",
        "Hai (o apri) una partita IVA come lavoratore autonomo, professionista o impresa individuale.",
        "You have (or open) a VAT number as a self-employed worker, professional or sole trader.",
        { kind: "choice", question: "work", accepts: ["selfEmployed"] },
        [L_190_2014]
      ),
      requirement(
        "revenue",
        "Nel 2025 i tuoi ricavi o compensi non hanno superato 85.000 €, sommando tutte le attività e rapportandoli all’anno.",
        "In 2025 your revenue or fees did not exceed €85,000, adding up all activities and scaled to a full year.",
        { kind: "atMost", question: "revenue", limit: 85000, overLimit: "unmet" },
        [L_190_2014, AE_FORFETARIO]
      ),
      requirement(
        "employment",
        "Nel 2025 i tuoi redditi da lavoro dipendente o da pensione non hanno superato 35.000 € (il limite non conta se quel rapporto di lavoro è finito).",
        "In 2025 your employment or pension income did not exceed €35,000 (the limit does not apply if that employment has ended).",
        { kind: "atMost", question: "employment", limit: 35000, overLimit: "self" },
        [L_190_2014, L_207_2024, L_199_2025, AE_FORFETARIO_ACCESSO]
      ),
      requirement(
        "staff",
        "Nel 2025 non hai speso più di 20.000 € lordi per dipendenti e collaboratori.",
        "In 2025 you spent no more than €20,000 gross on employees and collaborators.",
        SELF,
        [L_190_2014]
      ),
      requirement(
        "exclusions",
        "Non hai una causa di esclusione: regimi IVA speciali, residenza all’estero (salvo UE o SEE con almeno il 75% del reddito in Italia), quote in società di persone o controllo di una SRL con attività simile, lavoro soprattutto per il datore di lavoro attuale o dei due anni prima.",
        "You have no ground for exclusion: special VAT schemes, residence abroad (except EU or EEA with at least 75% of income in Italy), stakes in partnerships or control of a limited company in a similar line of business, working mainly for your current employer or one of the previous two years.",
        SELF,
        [L_190_2014, AE_FORFETARIO_ACCESSO]
      )
    ],
    value: [
      text(
        "Il reddito è una quota fissa dei ricavi, il coefficiente di redditività del tuo codice ATECO; da quel reddito si tolgono i contributi obbligatori.",
        "Income is a fixed share of revenue, the profitability coefficient of your ATECO activity code; compulsory contributions are deducted from that income."
      ),
      text(
        "Su quel reddito paghi un’imposta del 15% al posto di IRPEF, addizionali e IRAP; il 5% per l’anno di inizio e i 4 successivi, se nei 3 anni prima non avevi un’attività e la nuova non prosegue un lavoro precedente.",
        "On that income you pay a 15% tax instead of IRPEF, surcharges and IRAP; 5% for the starting year and the next 4, if you had no activity in the previous 3 years and the new one does not continue a previous job."
      ),
      text(
        "Esci dal regime l’anno dopo, se perdi un requisito; subito, nello stesso anno, se i ricavi superano 100.000 €.",
        "You leave the regime the following year if you lose a requirement; at once, in the same year, if revenue exceeds €100,000."
      )
    ],
    howTo: [
      text(
        "Non c’è una domanda: chi ha i requisiti lo applica da sé. Chi apre la partita IVA lo indica nel modello AA9/12 di inizio attività (se lo dimentica paga una sanzione, ma non perde il regime).",
        "There is no application: whoever meets the requirements simply applies it. Whoever opens a VAT number states it in the AA9/12 start-of-activity form (forgetting it costs a penalty, not the regime)."
      ),
      text(
        "Ogni anno i requisiti si dichiarano nel modello Redditi PF, quadro LM.",
        "Every year the requirements are declared in the Redditi PF return, section LM."
      ),
      text(
        "Per uscire si applica il regime ordinario e lo si comunica nella dichiarazione IVA: la scelta vale almeno 3 anni.",
        "To leave, you apply the ordinary regime and state it in the VAT return: the choice lasts at least 3 years."
      )
    ],
    uncertain: [
      text(
        "Il limite di 35.000 € sul lavoro dipendente vale per il 2025 e il 2026 (legge di bilancio 2026); per restare nel regime nel 2027, oggi, il limite sui redditi del 2026 torna a 30.000 € salvo proroga.",
        "The €35,000 limit on employment income applies for 2025 and 2026 (2026 budget law); to stay in the regime in 2027, as things stand, the limit on 2026 income goes back to €30,000 unless extended."
      ),
      text(
        "Il quadro del modello Redditi PF 2027 non è ancora pubblicato al giorno del controllo.",
        "The section of the Redditi PF 2027 return is not yet published on the day of the check."
      )
    ],
    parameters: { revenueLimit: 85000, employmentLimit: 35000, exitLimit: 100000, rate: 15, startRate: 5 },
    report: { number: 541, page: 72, millions: -3717.1, frequency: 2096180, perCapita: -1773.3, note: null }
  }
] as const;

// ---------------------------------------------------------------------------
// Validazione
// ---------------------------------------------------------------------------

const MEASURE_IDS = ["health", "mortgage", "rent", "youngRent", "renovation", "flatRate"] as const satisfies readonly BenefitId[];

function checkText(where: string, value: Bilingual): void {
  if (value.it.trim() === "" || value.en.trim() === "") throw new ScriptError(`${where}: testo vuoto in una delle due lingue`);
  if (/[—–]/.test(value.it)) throw new ScriptError(`${where}: niente trattini lunghi nel testo italiano`);
}

function checkSources(where: string, sources: readonly BenefitSource[]): void {
  if (sources.length === 0) throw new ScriptError(`${where}: un requisito senza fonte non si pubblica`);
  for (const item of sources) {
    officialBenefitUrl(item.url);
    checkText(`${where}, fonte`, item.label);
  }
}

export function validateBenefitsSnapshot(snapshot: BenefitsSnapshot): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.checkedOn)) throw new ScriptError(`checkedOn non è una data: ${snapshot.checkedOn}`);
  if (Number(snapshot.checkedOn.slice(0, 4)) !== snapshot.rulesYear) throw new ScriptError("Le regole vanno rilette nell'anno a cui valgono");
  const report = snapshot.report;
  officialBenefitUrl(report.source.url);
  officialBenefitUrl(report.mirror.url);
  if (report.measures <= 0 || report.inForce > report.measures || report.inForceQuantified > report.inForce)
    throw new ScriptError("Conteggi del Rapporto incoerenti");
  if (report.totalMillions >= 0) throw new ScriptError("L'effetto delle spese fiscali è gettito perso: deve essere negativo");
  for (const rule of snapshot.commonRules) {
    checkText(`regola ${rule.id}`, rule.text);
    checkSources(`regola ${rule.id}`, rule.sources);
  }
  const ids = snapshot.measures.map(measure => measure.id);
  if (ids.join() !== MEASURE_IDS.join()) throw new ScriptError(`Misure attese ${MEASURE_IDS.join()}, trovate ${ids.join()}`);
  for (const measure of snapshot.measures) {
    const where = `misura ${measure.id}`;
    checkText(where, measure.name);
    checkText(where, measure.summary);
    checkSources(where, [measure.law, measure.guide]);
    if (measure.requirements.length === 0 || measure.value.length === 0 || measure.howTo.length === 0)
      throw new ScriptError(`${where}: requisiti, valore e modo di chiederla sono obbligatori`);
    // Almeno un requisito deve poter dire «non rientri» da una risposta: altrimenti la verifica non
    // distingue nessuno e la scheda basta da sola.
    if (!measure.requirements.some(item => item.check.kind !== "self")) throw new ScriptError(`${where}: nessun requisito si verifica dalle risposte`);
    const seen = new Set<string>();
    for (const item of measure.requirements) {
      if (seen.has(item.id)) throw new ScriptError(`${where}: requisito ${item.id} ripetuto`);
      seen.add(item.id);
      checkText(`${where}, requisito ${item.id}`, item.text);
      checkText(`${where}, requisito ${item.id} (breve)`, item.short);
      checkSources(`${where}, requisito ${item.id}`, item.sources);
      if (item.check.kind === "between" && item.check.min > item.check.max) throw new ScriptError(`${where}: intervallo d'età rovesciato`);
    }
    for (const line of [...measure.value, ...measure.howTo, ...measure.uncertain]) checkText(where, line);
    const row = measure.report;
    if (row !== null) {
      if (row.millions > 0 || row.page < 1 || row.page > 246) throw new ScriptError(`${where}: riga del Rapporto fuori forma`);
      if (row.note !== null) checkText(`${where}, nota del Rapporto`, row.note);
    }
  }
}

export function buildSnapshot(): BenefitsSnapshot {
  const snapshot: BenefitsSnapshot = {
    rulesYear: RULES_YEAR,
    checkedOn: CHECKED_ON,
    // Niente si scarica: la data di acquisizione è il giorno della rilettura, così lo snapshot non
    // cambia a ogni esecuzione.
    fetchedAt: `${CHECKED_ON}T00:00:00.000Z`,
    report: REPORT,
    commonRules: COMMON_RULES,
    measures: MEASURES.map(withShort)
  };
  validateBenefitsSnapshot(snapshot);
  return snapshot;
}

export interface SyncBenefitsOptions {
  readonly output?: string;
}

export async function syncBenefits({ output = DEFAULT_OUTPUT }: SyncBenefitsOptions = {}): Promise<BenefitsSnapshot> {
  const snapshot = buildSnapshot();
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(
    `Agevolazioni scritte in ${output}: ${snapshot.measures.length} misure, regole per le spese del ${snapshot.rulesYear}, rilette il ${snapshot.checkedOn}.`
  );
  return snapshot;
}

const entryPath = process.argv[1];
const isDirectRun = entryPath !== undefined && entryPath !== "" && import.meta.url === pathToFileURL(resolve(entryPath)).href;
if (isDirectRun) {
  syncBenefits().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
