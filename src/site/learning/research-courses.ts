import type {
  CivicEvidenceSnapshot,
  CivicMetric,
  ComeVaSnapshot,
  DebtSnapshot,
  EuropeSnapshot,
  InflationSnapshot,
  PublishedEvidenceSnapshot
} from "../types.ts";
import type { CourseCopy, CourseId, LearningCourse, LearningSource, LearningStep, LessonFrame } from "./types.ts";
import { must } from "../errors.ts";
import { curriculumEntries } from "./curriculum.ts";
import { learningNumber, qualityNote } from "./model.ts";
import { civicCommonYears, civicCountry, civicDisplayValue, civicMetricCopy, civicObservation, civicSeries, civicSource } from "./civic-model.ts";
import { createDebtCourse } from "./state-courses.ts";
import { createEuropeCourse } from "./comparison-courses.ts";
import { createGrowthCourse, createTaxBurdenCourse } from "./indicator-courses.ts";

interface MechanismSection {
  readonly id: string;
  readonly label: string;
  readonly question: string;
  readonly answer: string;
  readonly explanation: readonly string[];
  readonly concepts: readonly { readonly label: string; readonly detail: string }[];
  readonly takeaway: string;
  readonly source: LearningSource;
}

export function mechanismSection(section: MechanismSection, { t }: CourseCopy): LearningStep {
  return {
    ...section,
    prompt: t`Segui il meccanismo`,
    visual: "mechanism",
    unit: "count",
    frames: [
      { label: section.label, period: t`Meccanismo e condizioni`, answer: section.answer, rows: [], concepts: section.concepts, note: section.source.note }
    ]
  };
}

export function researchCourse(id: CourseId, steps: readonly LearningStep[], copy: CourseCopy, minutes = 3): LearningCourse {
  return {
    id,
    title: must(
      curriculumEntries(copy).find(entry => entry.id === id),
      "curriculum question"
    ).question,
    minutes,
    steps,
    source: must(must(steps[0], "first research section").source, "first research source")
  };
}

export function sourcedSections(course: LearningCourse): readonly LearningStep[] {
  return course.steps.map(step => ({ ...step, source: step.source ?? course.source }));
}

export function documentSource(label: string, url: string, note: string): LearningSource {
  return { label, url, note, snapshot: "", retrievedAt: "2026-09-13T00:00:00Z" };
}

export function pensionScenarioSource(data: PublishedEvidenceSnapshot, { t }: CourseCopy): LearningSource {
  return {
    label: data.pensions.source.label,
    url: data.pensions.source.url,
    snapshot: "/data/published-evidence.json",
    retrievedAt: data.retrievedAt,
    note: t`Scenario nazionale base RGS, Nota di aggiornamento 2025. Quadro DPFP 2025 e normativa allora vigente, inclusa la legge di bilancio 2025; esclusa la legge di bilancio 2026. Ipotesi demografiche ISTAT con base 2024. Sono punti pubblicati, trascritti e verificati sul PDF, non previsioni del portale o regole aggiornate al 2026.`
  };
}

function careerDuration(value: string, { t }: CourseCopy): string {
  const [years, months] = value.replace("m", "").split("+");
  return months ? t`${years} anni e ${months} mesi` : t`${years} anni`;
}

export function createPensionFutureCourse(data: PublishedEvidenceSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const source = pensionScenarioSource(data, copy);
  const first = must(data.pensions.spending[0], "pension scenario starting point");
  const peak = data.pensions.spending.reduce((a, b) => (a.gdpShare >= b.gdpShare ? a : b));
  const end = must(data.pensions.spending.at(-1), "pension scenario endpoint");
  const pensionRules = documentSource(
    "INPS · Montante contributivo",
    "https://www.inps.it/it/it/dettaglio-approfondimento.schede-informative.49951.montante-contributivo.html",
    t`Il montante registra i contributi utili al calcolo e la loro rivalutazione. La formula generale non determina qui l’età di accesso o l’importo di una persona.`
  );
  const funding = documentSource(
    "Ministero del Lavoro · Educazione previdenziale",
    "https://www.lavoro.gov.it/previdenza-complementare/educazione-previdenziale/cosa-e-la-previdenza-complementare",
    t`La previdenza pubblica è finanziata a ripartizione; la previdenza complementare a capitalizzazione. Questa distinzione spiega il sistema e non suggerisce prodotti finanziari.`
  );
  return researchCourse(
    "pensioni",
    [
      {
        id: "futuro",
        label: t`Che cosa prevede lo scenario`,
        question: t`Che cosa succede se continuiamo su questa strada?`,
        source,
        explanation: [
          t`La previsione non descrive la scomparsa delle pensioni: descrive una pressione maggiore nei prossimi decenni. Riuscire a finanziare il sistema e ricevere un assegno sufficiente sono però due problemi diversi.`,
          t`Il grafico tiene insieme le ipotesi del rapporto: popolazione, occupazione, salari e regole di uscita. Cambiandole può cambiare anche il risultato. La legge di bilancio 2026 non è inclusa in questa versione.`
        ],
        prompt: t`Spesa pensionistica in percentuale del PIL`,
        visual: "columns",
        unit: "percent",
        frames: [
          {
            label: t`Scenario nazionale base 2025`,
            period: t`Scenario pubblicato nel 2025 · ${first.year}–${end.year}`,
            answer: t`Nello scenario RGS 2025 la spesa passa dal ${learningNumber(first.gdpShare, "percent", copy)} del PIL nel ${first.year} al ${learningNumber(peak.gdpShare, "percent", copy)} nel ${peak.year}, poi al ${learningNumber(end.gdpShare, "percent", copy)} nel ${end.year}. Questo non garantisce che la tua pensione sarà sufficiente.`,
            rows: data.pensions.spending.map(row => ({ label: String(row.year), value: row.gdpShare })),
            note: source.note + " " + t`Tabella A1.N3.1, pagina 34. Massimo fra i punti quinquennali mostrati; nessuna interpolazione fra gli anni.`
          }
        ],
        takeaway: t`«Il sistema continua a pagare» e «potrò mantenere il mio tenore di vita» non sono la stessa promessa.`
      },
      mechanismSection(
        {
          id: "finanziamento",
          label: t`Dove vanno i contributi`,
          question: t`I contributi sono soldi messi da parte per me?`,
          source: funding,
          answer: t`Nel sistema a ripartizione i contributi correnti finanziano le prestazioni correnti. Il diritto che maturi viene registrato: non coincide con un deposito personale investito a tuo nome.`,
          explanation: [
            t`Il fatto che i tuoi versamenti paghino pensioni di oggi non significa che vadano persi. Finanziamento del sistema e calcolo del tuo diritto sono due piani diversi. La fiscalità generale partecipa al finanziamento della protezione sociale.`
          ],
          concepts: [
            { label: t`Chi lavora e versa oggi`, detail: t`Contributi di lavoratori e datori alimentano il finanziamento corrente.` },
            { label: t`Chi riceve una pensione oggi`, detail: t`Riceve la prestazione secondo i diritti e le regole applicabili.` },
            { label: t`Il tuo diritto futuro`, detail: t`Dipende dalla tua storia contributiva e dalle regole, non dal saldo di un conto bancario personale.` }
          ],
          takeaway: t`Meno contributi disponibili è un problema di finanziamento. Pochi contributi nella tua carriera è anche un problema per il tuo importo.`
        },
        copy
      ),
      {
        id: "demografia",
        label: t`Meno persone per sostenere il sistema`,
        question: t`Se invecchiamo, chi copre la differenza?`,
        source,
        explanation: [
          t`La popolazione anziana cresce rispetto a quella in età lavorativa nello scenario. Ma una persona di 15–64 anni non è necessariamente occupata, e una persona di almeno 65 anni non corrisponde a una pensione erogata.`,
          t`Per capire le entrate servono anche quanti lavorano, con quali redditi e con quali contributi. La demografia crea pressione; non determina da sola un giorno di collasso.`
        ],
        prompt: t`Persone di almeno 65 anni ogni 100 persone di 15–64 anni`,
        visual: "bars",
        unit: "count",
        frames: [
          {
            label: t`Popolazione, non pensionati e contribuenti`,
            period: t`Scenario RGS 2025 · base demografica ISTAT 2024`,
            answer: t`Il rapporto fra anziani e persone in età lavorativa aumenta nello scenario. Non è il rapporto fra pensionati e lavoratori effettivi.`,
            rows: data.pensions.dependency.map(row => ({ label: String(row.year), value: row.olderPer100WorkingAge })),
            note: source.note + " " + t`Tabella 1, pagina 4. Il 2023 è il riferimento storico della tabella; gli anni successivi mostrati sono proiezioni.`
          }
        ],
        takeaway: t`Aumentare il numero di persone in età lavorativa non aumenta automaticamente occupazione e contributi.`
      },
      {
        id: "assegno",
        label: t`E quanto prenderò?`,
        question: t`Se i conti reggono, regge anche la mia pensione?`,
        source: { ...source, url: source.url + "#page=24" },
        explanation: [
          t`Il tasso di sostituzione confronta la prima pensione con l’ultima retribuzione. Quello lordo confronta importi prima delle trattenute; quello netto dopo imposte e contributi previsti nel modello. Non è una percentuale del PIL.`,
          t`Qui confrontiamo due carriere teoriche di dipendenti privati. Una ha 38 anni di contributi; l’altra parte a 30 anni, non ha interruzioni e arriva alla vecchiaia. Nel profilo a 38 anni, il regime misto usa l’età minima di vecchiaia; il contributivo usa l’uscita anticipata, tre anni prima più la finestra prevista. Per questo l’età del 2040 può essere inferiore a quella del 2030. Cambiano insieme anzianità ed età di uscita: la differenza non isola l’effetto di una sola leva.`,
          t`Salari bassi possono produrre un assegno basso anche con un tasso elevato. Questi profili non descrivono chi ha lunghi periodi senza contributi e non calcolano la tua pensione.`
        ],
        prompt: t`Confronta anno e misura della carriera tipo`,
        visual: "bars",
        unit: "percent",
        frames: data.pensions.replacement.flatMap(row => [
          {
            label: t`${row.year} · lordo`,
            period: t`Scenario 2025 · pensionamento nel ${row.year} · lordo`,
            answer: t`Nel ${row.year}, per il profilo con 38 anni di contributi la prima pensione lorda vale il ${learningNumber(row.fixedCareerGross, "percent", copy)} dell’ultima retribuzione lorda. Per la carriera continua mostrata vale il ${learningNumber(row.continuousCareerGross, "percent", copy)}.`,
            rows: [
              { label: t`38 anni di contributi`, value: row.fixedCareerGross },
              { label: t`Ingresso a 30 anni, carriera continua`, value: row.continuousCareerGross }
            ],
            note: t`Tabella 3.1, pagina 18. Uscita nel primo profilo: ${careerDuration(row.fixedCareerAge, copy)}; nel secondo: ${careerDuration(row.continuousCareerAge, copy)}, con ${careerDuration(row.continuousCareerYears, copy)} di contributi. Retribuzioni legate alla produttività dal 2026 secondo lo scenario. ${source.note}`
          },
          {
            label: t`${row.year} · netto`,
            period: t`Scenario 2025 · pensionamento nel ${row.year} · netto`,
            answer: t`Nel ${row.year}, i rapporti netti dei due profili sono ${learningNumber(row.fixedCareerNet, "percent", copy)} e ${learningNumber(row.continuousCareerNet, "percent", copy)}. Non sono aliquote fiscali o importi garantiti.`,
            rows: [
              { label: t`38 anni di contributi`, value: row.fixedCareerNet },
              { label: t`Ingresso a 30 anni, carriera continua`, value: row.continuousCareerNet }
            ],
            note: t`Tabella 3.2, pagina 18. Uscita nel primo profilo: ${careerDuration(row.fixedCareerAge, copy)}; nel secondo: ${careerDuration(row.continuousCareerAge, copy)}, con ${careerDuration(row.continuousCareerYears, copy)} di contributi. Fiscalità del modello 2025. ${source.note}`
          }
        ]),
        takeaway: t`Prima di usare una percentuale pensionistica chiedi: quale carriera, quale età, lordo o netto e rispetto a quale stipendio?`
      },
      mechanismSection(
        {
          id: "scelte",
          label: t`Le leve e i loro costi`,
          question: t`L’unica soluzione è lavorare più a lungo?`,
          source: pensionRules,
          answer: t`No: contano anche occupazione, salari, produttività, contribuzione e risorse pubbliche. Nessuna leva elimina da sola il costo o distribuisce gli effetti allo stesso modo.`,
          explanation: [
            t`Più occupati e redditi più alti possono sostenere i contributi. Uscire più tardi può aumentare il montante e modificare il coefficiente, ma richiede di poter continuare a lavorare. Altre entrate pubbliche competono con altri usi del bilancio.`,
            t`Per il tuo caso concreto il punto di partenza è la storia contributiva registrata dall’INPS: periodi mancanti, retribuzioni e regole applicabili. Una media nazionale non può sostituirla.`
          ],
          concepts: [
            { label: t`Lavoro e salari`, detail: t`Più persone che versano e basi contributive più alte; gli effetti dipendono dal lavoro effettivo.` },
            {
              label: t`Età e carriera`,
              detail: t`Più anni di contribuzione possono cambiare l’assegno, con costi diversi per salute, lavoro e tempo di vita.`
            },
            { label: t`Altre risorse pubbliche`, detail: t`Si sposta il finanziamento: resta da decidere chi paga e a che cosa si rinuncia.` }
          ],
          takeaway: t`Un sistema sostenibile può produrre pensioni inadeguate per alcune carriere. Le due verifiche vanno fatte separatamente.`
        },
        copy
      )
    ],
    copy,
    4
  );
}

function civicComparison(data: CivicEvidenceSnapshot, id: CivicMetric, copy: CourseCopy): LearningStep {
  const { t } = copy;
  const series = civicSeries(data, id);
  const metric = civicMetricCopy(id, copy);
  const geos = ["IT", "EU27_2020", "DE", "FR", "ES"];
  const years = civicCommonYears(series, geos);
  const frames: readonly LessonFrame[] = (years.length ? years : [null]).map(year => ({
    label: year === null ? t`Anno comune non disponibile` : String(year),
    period: year === null ? t`Anno comune non disponibile` : String(year),
    answer:
      year === null
        ? t`Non c’è un anno pubblicato per tutti i paesi di questo confronto. I dati disponibili restano nella tabella completa.`
        : t`Italia: ${learningNumber(civicDisplayValue(series, civicObservation(series, "IT", year).value), metric.unit, copy)}. UE: ${learningNumber(civicDisplayValue(series, civicObservation(series, "EU27_2020", year).value), metric.unit, copy)}. Stesso indicatore e stesso anno.`,
    rows: geos.map(geo => {
      const point = year === null ? { value: null, flag: "" } : civicObservation(series, geo, year);
      return { label: civicCountry(geo, copy), value: civicDisplayValue(series, point.value), quality: qualityNote([point.flag], copy) };
    }),
    note: metric.note
  }));
  return {
    id,
    label: metric.label,
    question: metric.label,
    explanation: [metric.note],
    prompt: t`Scegli un anno comune ai paesi mostrati`,
    visual: "bars",
    unit: metric.unit,
    frames,
    takeaway: t`Periodo, popolazione e unità fanno parte del confronto.`,
    source: civicSource(data, id, copy)
  };
}

export function createDebtConsequencesCourse(debt: DebtSnapshot, civic: CivicEvidenceSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const base = createDebtCourse(debt, copy);
  const stockSteps = sourcedSections(base);
  const interest = civicSeries(civic, "interest");
  const balance = civicSeries(civic, "deficit");
  const interestSource = civicSource(civic, "interest", copy);
  const years = civicCommonYears(interest, ["IT"]);
  const risk = documentSource(
    "OCSE · Studi economici: Italia 2026, § 1.2",
    "https://www.oecd.org/it/publications/studi-economici-dell-ocse-italia-2026_fea691db-it/full-report/maintaining-the-reform-momentum-and-strengthening-the-public-finances_3b70b4c6.html",
    t`L’analisi OCSE descrive sensibilità a tassi e crescita e trasmissione al credito. Non è una previsione di insolvenza né una stima dell’effetto sul tuo mutuo.`
  );
  return researchCourse(
    "debito-pubblico",
    [
      {
        id: "interessi",
        label: t`Il costo prima della crisi`,
        question: t`Quanto costa già oggi?`,
        source: interestSource,
        explanation: [
          t`Gli interessi remunerano chi presta denaro. Assorbono risorse ogni anno anche senza una crisi e si aggiungono alla spesa per servizi e investimenti. Il capitale da rimborsare è un’altra voce: una parte viene rifinanziata con nuovi prestiti.`,
          t`Non tutto il debito scade oggi. Non serve immaginare una fattura uguale per ogni cittadino per capire che un costo pubblico limita le alternative disponibili.`
        ],
        prompt: t`Interessi annuali, stesso perimetro delle amministrazioni pubbliche`,
        visual: "bars",
        unit: "billion",
        frames: years.map(year => ({
          label: String(year),
          period: String(year),
          answer: t`Sì, anche senza una crisi: nel ${year} gli interessi delle amministrazioni pubbliche valgono ${learningNumber(civicDisplayValue(interest, civicObservation(interest, "IT", year).value), "billion", copy)}. Come finanziare quel costo è una scelta che può riguardare tasse e altre spese.`,
          rows: [
            {
              label: t`Interessi annui`,
              value: civicDisplayValue(interest, civicObservation(interest, "IT", year).value),
              quality: qualityNote([civicObservation(interest, "IT", year).flag], copy)
            }
          ],
          note: interestSource.note
        })),
        takeaway: t`Debito accumulato, interessi dell’anno e debito in scadenza sono tre grandezze diverse.`
      },
      must(
        stockSteps.find(step => step.id === "consistenza"),
        "debt stock"
      ),
      mechanismSection(
        {
          id: "rinnovi",
          label: t`Come passano i tassi`,
          question: t`Se i tassi salgono, paghiamo subito di più su tutto?`,
          source: risk,
          answer: t`No. Il costo cambia via via che si emette o rinnova debito e secondo i contratti dei titoli, inclusi quelli indicizzati. Anche la trasmissione a famiglie e imprese dipende dai tempi e dalle condizioni del credito.`,
          explanation: [
            t`Su un titolo a tasso fisso già emesso, il tasso di mercato non riscrive automaticamente la cedola. Per chi deve emettere nuovo debito o rinnovarne uno in scadenza, invece, nuove condizioni contano subito su quella parte.`,
            t`Le classi di durata originaria nei dati non sono un calendario delle prossime scadenze. Non le usiamo per inventare quanta parte sarà rifinanziata l’anno prossimo.`
          ],
          concepts: [
            { label: t`Nuovo prestito o rinnovo`, detail: t`Si negozia alle condizioni disponibili in quel momento.` },
            { label: t`Debito già emesso`, detail: t`Le condizioni dipendono da tasso fisso, variabile o indicizzazione e dalle scadenze.` },
            {
              label: t`Credito a famiglie e imprese`,
              detail: t`Costi di raccolta e rischio possono trasmettersi al credito. Un mutuo fisso non si trasforma automaticamente in variabile.`
            }
          ],
          takeaway: t`Un punto in più sui nuovi titoli non è un punto in più immediato su tutto il debito.`
        },
        copy
      ),
      {
        id: "saldi",
        label: t`Perché due notizie possono essere vere`,
        question: t`Il deficit può scendere mentre il debito sale?`,
        source: civicSource(civic, "deficit", copy),
        explanation: [
          t`Un deficit minore può restare un deficit: si aggiunge meno, ma si aggiunge ancora. Inoltre i conti economici e i flussi di cassa hanno tempi diversi. Aggiustamenti stock-flussi riconciliano il saldo annuale con la variazione del debito.`,
          t`Il saldo primario qui è calcolato aggiungendo gli interessi al saldo complessivo della stessa amministrazione, nello stesso anno. Non si mescolano i saldi del solo Stato con quelli di tutte le amministrazioni pubbliche.`
        ],
        prompt: t`Saldo prima e dopo gli interessi`,
        visual: "equation",
        unit: "billion",
        frames: years
          .filter(year => civicObservation(balance, "IT", year).value !== null)
          .map(year => {
            const net = must(civicObservation(balance, "IT", year).value, "public balance");
            const cost = must(civicObservation(interest, "IT", year).value, "public interest");
            return {
              label: String(year),
              period: String(year),
              answer: t`Nel ${year}, il saldo complessivo è ${learningNumber(net / 1000, "billion", copy)}; prima degli interessi è ${learningNumber((net + cost) / 1000, "billion", copy)}.`,
              rows: [
                {
                  label: t`Saldo primario (calcolo del portale)`,
                  value: (net + cost) / 1000,
                  quality: qualityNote([civicObservation(interest, "IT", year).flag, civicObservation(balance, "IT", year).flag], copy)
                },
                { label: t`Interessi`, value: cost / 1000, quality: qualityNote([civicObservation(interest, "IT", year).flag], copy) },
                { label: t`Saldo complessivo B9`, value: net / 1000, quality: qualityNote([civicObservation(balance, "IT", year).flag], copy) }
              ],
              note: t`Elaborazione: saldo primario = B9 + D41PAY, Eurostat gov_10a_main, S13. Il saldo complessivo negativo indica indebitamento netto; non coincide necessariamente con la variazione dello stock di debito.`
            };
          }),
        takeaway: t`«Il deficit è migliorato» non significa «il debito è diminuito».`
      },
      must(
        stockSteps.find(step => step.id === "pil"),
        "debt GDP"
      ),
      mechanismSection(
        {
          id: "alternative",
          label: t`Chi sostiene il costo`,
          question: t`Quindi dobbiamo tagliare tutto?`,
          source: risk,
          answer: t`Non segue dai numeri una sola scelta obbligata. Entrate, composizione della spesa, investimenti e crescita hanno effetti diversi su persone e tempi. Rinviare il costo può anche aumentarlo.`,
          explanation: [
            t`Un taglio che riduce un servizio e un intervento che riduce una spesa inefficace non hanno lo stesso effetto. Ma chiamare una spesa «spreco» non quantifica un risparmio recuperabile. Anche aumentare le entrate richiede di dire chi contribuisce e con quali conseguenze.`
          ],
          concepts: [
            { label: t`Più entrate`, detail: t`Serve indicare da chi, con quale base e in quanto tempo.` },
            { label: t`Spese diverse`, detail: t`Serve identificare ciò che si riduce e chi perde un beneficio o un servizio.` },
            { label: t`Crescita e investimenti`, detail: t`Possono sostenere redditi e gettito; i risultati non sono immediati né garantiti.` }
          ],
          takeaway: t`Una proposta credibile dice importi, tempi, beneficiari e chi sostiene il costo. La cifra del debito da sola non sceglie al posto tuo.`
        },
        copy
      )
    ],
    copy,
    4
  );
}

export function createEuropeanOutcomesCourse(
  civic: CivicEvidenceSnapshot,
  europe: EuropeSnapshot,
  indicators: ComeVaSnapshot,
  copy: CourseCopy
): LearningCourse {
  const { t } = copy;
  const jobs = civicComparison(civic, "employment", copy);
  const access = civicComparison(civic, "unmetCare", copy);
  const outcomes = civicComparison(civic, "treatableMortality", copy);
  const spending = must(
    sourcedSections(createEuropeCourse(europe, copy)).find(step => step.id === "abitanti"),
    "health spending per person"
  );
  const taxes = must(sourcedSections(createTaxBurdenCourse(indicators, copy))[0], "national tax burden");
  return researchCourse(
    "europa",
    [
      {
        ...jobs,
        question: t`In che cosa restiamo indietro?`,
        frames: jobs.frames.map(frame => ({
          ...frame,
          answer: t`Dipende dal risultato. Sul lavoro, il confronto è questo: ${frame.answer} Per giudicare cure e servizi servono altre misure.`
        })),
        explanation: [
          t`«All’estero funziona meglio» diventa verificabile quando scegli un risultato. Cominciamo dalla quota di persone che lavorano. In seguito cambiamo domanda: accesso alle cure e mortalità trattabile. La classifica può cambiare.`,
          civicMetricCopy("employment", copy).note
        ],
        takeaway: t`Un risultato sfavorevole sull’occupazione non dimostra che tutti i servizi siano peggiori.`
      },
      {
        ...taxes,
        id: "prelievo",
        question: t`Paghiamo davvero la stessa cosa?`,
        explanation: [
          t`La pressione fiscale divide imposte e contributi per il PIL. Non descrive la busta paga di una persona. Per confrontare due lavoratori servono reddito, composizione familiare, contributi e servizi ricevuti, con ipotesi omogenee.`
        ]
      },
      {
        ...access,
        question: t`Chi riesce davvero a ottenere le cure?`,
        explanation: [
          t`Questo indicatore riguarda un bisogno non soddisfatto, non la somma spesa. Può affiancare la tua esperienza, ma non confermare il tempo di attesa della tua ASL.`,
          civicMetricCopy("unmetCare", copy).note
        ],
        takeaway: t`L’accesso è un risultato da misurare, non una conseguenza da dedurre dalla spesa.`
      },
      {
        ...outcomes,
        question: t`Possiamo curare bene e avere problemi di accesso?`,
        explanation: [
          t`Sì. Accesso e risultati sanitari possono muoversi diversamente. La mortalità trattabile è un indicatore distinto: un valore più basso è favorevole su questa misura. Confrontiamo i paesi nello stesso anno, che può essere diverso da quello delle rinunce alle cure.`,
          civicMetricCopy("treatableMortality", copy).note
        ],
        takeaway: t`Un buon risultato medio non cancella il problema di chi non riesce a farsi curare.`
      },
      {
        ...spending,
        question: t`La spesa spiega da sola questa differenza?`,
        takeaway: t`Euro per abitante, accesso ed esiti rispondono a domande diverse. Non dividere gli indicatori per inventare un indice di efficienza.`
      },
      mechanismSection(
        {
          id: "politiche",
          label: t`Che cosa possiamo imparare`,
          question: t`Perché non copiamo semplicemente chi fa meglio?`,
          source: must(jobs.source, "employment definition"),
          answer: t`Un confronto individua una differenza da spiegare. Non dimostra quale politica l’abbia prodotta o se avrebbe lo stesso effetto in Italia.`,
          explanation: [
            t`Un paese con più occupati può differire per età, partecipazione femminile, struttura produttiva e regole. Per valutare una misura servono obiettivo, destinatari, attuazione e uno studio dei suoi effetti. Il posto in classifica è il punto di partenza della domanda.`
          ],
          concepts: [
            { label: t`Scegli l’obiettivo`, detail: t`Più occupazione, meno rinunce o cure più efficaci sono obiettivi distinti.` },
            { label: t`Cerca la misura concreta`, detail: t`Chi ne beneficia, da quando e con quale costo?` },
            { label: t`Cerca una valutazione`, detail: t`Un confronto credibile con ciò che sarebbe accaduto senza la misura.` }
          ],
          takeaway: t`Il confronto può contraddire un’accusa generale senza togliere valore a un problema reale.`
        },
        copy
      )
    ],
    copy,
    4
  );
}

export function createHealthAccessCourse(civic: CivicEvidenceSnapshot, europe: EuropeSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const unmet = civicComparison(civic, "unmetCare", copy);
  const waiting = civicSeries(civic, "waitingCare");
  const cost = civicSeries(civic, "costCare");
  const healthRules = documentSource(
    "Ministero della Salute · Livelli essenziali di assistenza",
    "https://www.salute.gov.it/new/it/ministero/la-globalita-della-copertura-assistenziale-i-livelli-essenziali-di-assistenza-e/",
    t`Il SSN garantisce i livelli essenziali di assistenza. Copertura e organizzazione dell’erogazione sono piani distinti; le condizioni delle singole prestazioni vanno verificate presso il servizio competente.`
  );
  const spending = must(
    sourcedSections(createEuropeCourse(europe, copy)).find(step => step.id === "pil"),
    "health public expenditure"
  );
  const outcome = civicComparison(civic, "treatableMortality", copy);
  return researchCourse(
    "sanita",
    [
      {
        ...unmet,
        question: t`Pagare per un sistema significa riuscire a usarlo?`,
        frames: unmet.frames.map(frame => ({
          ...frame,
          answer: t`Il finanziamento pubblico non garantisce da solo accesso tempestivo. ${frame.answer} Il dato riguarda cure non ricevute per costo, distanza o attesa; non conta tutte le visite private.`
        })),
        explanation: [
          t`Pagare una visita privata può essere una scelta o una risposta a un ostacolo. Le statistiche su chi rinuncia alle cure misurano un altro fenomeno: non possiamo usarle come conteggio di chi «paga due volte».`,
          civicMetricCopy("unmetCare", copy).note
        ],
        takeaway: t`Il problema di accesso è reale per chi lo incontra anche se la spesa complessiva aumenta.`
      },
      {
        id: "ostacoli",
        label: t`Quale ostacolo?`,
        question: t`Mancano soldi alle persone o posti per le visite?`,
        source: civicSource(civic, "waitingCare", copy),
        explanation: [
          t`I motivi richiedono risposte diverse. Ridurre il costo per il paziente non crea automaticamente appuntamenti; aumentare appuntamenti non elimina necessariamente gli ostacoli economici. Qui sono riportati motivi principali dichiarati, non una diagnosi della causa organizzativa.`
        ],
        prompt: t`Confronta due motivi dichiarati in Italia`,
        visual: "bars",
        unit: "percent",
        frames: civicCommonYears(waiting, ["IT"])
          .filter(year => civicObservation(cost, "IT", year).value !== null)
          .map(year => ({
            label: String(year),
            period: String(year),
            answer: t`Nel ${year}, le quote per liste di attesa e costo sono distinte. La base rimane tutta la popolazione di almeno 16 anni.`,
            rows: [
              {
                label: t`Liste di attesa`,
                value: civicObservation(waiting, "IT", year).value,
                quality: qualityNote([civicObservation(waiting, "IT", year).flag], copy)
              },
              {
                label: t`Costo troppo elevato`,
                value: civicObservation(cost, "IT", year).value,
                quality: qualityNote([civicObservation(cost, "IT", year).flag], copy)
              }
            ],
            note: t`Eurostat hlth_silc_08, motivi principali WLIST e TXP. Non sono tutte le ragioni possibili e non misurano giorni di attesa o visite private pagate.`
          })),
        takeaway: t`Prima di valutare una soluzione, identifica quale ostacolo dovrebbe rimuovere.`
      },
      {
        ...spending,
        question: t`Basta sapere quanto spendiamo?`,
        explanation: [
          t`Le risorse contano, ma diventano servizi attraverso personale, strutture, organizzazione e capacità di prenotazione. Il totale nazionale non localizza il collo di bottiglia che incontri tu.`
        ]
      },
      {
        ...outcome,
        question: t`Se un esito è buono, il problema non esiste?`,
        explanation: [
          t`Un indicatore favorevole di mortalità trattabile e difficoltà a ottenere una prestazione possono coesistere. Non è una contraddizione: misurano aspetti e anni diversi.`,
          civicMetricCopy("treatableMortality", copy).note
        ]
      },
      mechanismSection(
        {
          id: "servizio",
          label: t`Dalla lamentela a una verifica`,
          question: t`Quale informazione mi serve per chiedere conto?`,
          source: healthRules,
          answer: t`Servono la prestazione, la priorità prescritta, il percorso di accesso e l’amministrazione che lo organizza. «Spendiamo troppo poco» e «si organizza male» sono ipotesi da verificare separatamente.`,
          explanation: [
            t`Il livello nazionale definisce le garanzie del servizio; le Regioni organizzano i propri servizi sanitari e le strutture erogano le prestazioni. Per un caso concreto cerca le indicazioni ufficiali della tua Regione o ASL sulla prenotazione e sulla tutela dei tempi. Questa pagina non può determinare se una singola attesa violi una regola.`
          ],
          concepts: [
            { label: t`Che cosa è garantito`, detail: t`Prestazione e condizioni di accesso: controlla la definizione ufficiale.` },
            { label: t`Chi organizza il percorso`, detail: t`Regione, ASL e sistema di prenotazione: individua l’ente competente.` },
            { label: t`Che cosa è successo`, detail: t`Conserva prescrizione, priorità e risposte ricevute; confrontale con il percorso previsto.` }
          ],
          takeaway: t`Per giudicare il sistema guarda risorse, accesso ed esiti. Per chiedere conto di un servizio individua anche chi lo organizza.`
        },
        copy
      )
    ],
    copy,
    3
  );
}

export function createPurchasingPowerCourse(
  published: PublishedEvidenceSnapshot,
  inflation: InflationSnapshot,
  indicators: ComeVaSnapshot,
  copy: CourseCopy
): LearningCourse {
  const { t } = copy;
  const wages = published.wages;
  const source: LearningSource = {
    label: wages.source.label,
    url: wages.source.url + "#page=8",
    snapshot: "/data/published-evidence.json",
    retrievedAt: published.retrievedAt,
    note: t`ISTAT, Rapporto annuale 2026, Sintesi, pagina 6. Confronto delle retribuzioni contrattuali in termini reali alla fine del 2025 con il riferimento 2019 della fonte. Non è lo stipendio netto effettivo di ciascun lavoratore.`
  };
  const growth = sourcedSections(createGrowthCourse(indicators, copy));
  const priceSource: LearningSource = {
    label: inflation.source.label,
    url: inflation.source.url,
    snapshot: "/data/inflation.json",
    retrievedAt: published.retrievedAt,
    note: t`ISTAT NIC, variazioni medie annuali dei prezzi. Serie mantenuta nel portale: non è l’indice IPCA usato dal rapporto sulle retribuzioni. Le due fonti non sono combinate per calcolare un salario reale.`
  };
  const recentPrices = inflation.rates.filter(row => row.year >= 2019);
  return researchCourse(
    "crescita",
    [
      {
        id: "potere-acquisto",
        label: t`Il miglioramento che non senti`,
        question: t`Come possono crescere i numeri e restare indietro il mio stipendio?`,
        source,
        explanation: [
          t`Il PIL descrive la produzione complessiva. Non dice come si distribuisce, quanto cresce il tuo reddito o quanti beni riesci a comprare. Una ripresa può recuperare solo una parte di una perdita precedente.`,
          t`Le retribuzioni contrattuali misurano quanto prevedono i contratti per una composizione fissa di lavoratori. Non coincidono con ogni busta paga: straordinari, scatti, premi, imposte e cambi di lavoro possono modificare l’importo effettivo.`
        ],
        prompt: t`Quanto compra la retribuzione contrattuale rispetto al riferimento della fonte`,
        visual: "bars",
        unit: "index",
        frames: [
          {
            label: t`Confronto ISTAT 2019–fine 2025`,
            period: t`Fine 2025 rispetto al 2019 · pubblicazione 2026`,
            answer: t`Può succedere: secondo ISTAT, a fine 2025 le retribuzioni contrattuali avevano ancora perso l’${learningNumber(wages.realPayLossPercent, "percent", copy)} di potere d’acquisto rispetto al 2019. Più PIL o più occupati non garantiscono un recupero per ciascuno.`,
            rows: [
              { label: t`Riferimento ${wages.baselineYear} = 100`, value: 100 },
              { label: t`Fine 2025, stesso potere d’acquisto`, value: 100 - wages.realPayLossPercent }
            ],
            note:
              source.note +
              " " +
              t`Elaborazione grafica: base 100, meno la perdita percentuale pubblicata. Sono due punti di confronto, non una serie interpolata o euro di stipendio.`
          }
        ],
        takeaway: t`Un indicatore nazionale può migliorare mentre il tuo potere d’acquisto resta inferiore al passato.`
      },
      {
        id: "prezzi",
        label: t`Rallentare non vuol dire tornare indietro`,
        question: t`Se l’inflazione scende, perché la spesa costa ancora tanto?`,
        source: priceSource,
        explanation: [
          t`L’inflazione misura quanto cambiano i prezzi, non quanto sono alti. Se passa da un aumento elevato a uno più piccolo ma positivo, i prezzi continuano a salire. Per tornare al livello precedente servirebbe una diminuzione sufficiente.`,
          t`Il tuo paniere può differire dalla media: chi spende quote diverse per affitto, energia o alimentari può avere un’esperienza diversa.`
        ],
        prompt: t`Variazioni medie annue dei prezzi al consumo NIC`,
        visual: "bars",
        unit: "percent",
        frames: [
          {
            label: t`Variazioni annuali`,
            period: t`${recentPrices[0]?.year ?? ""}–${inflation.latestYear}`,
            answer: t`Un’inflazione più bassa può significare rincari più lenti, non prezzi più bassi. Le barre mostrano variazioni, non il prezzo del carrello.`,
            rows: recentPrices.map(row => ({ label: String(row.year), value: row.rate })),
            note: priceSource.note
          }
        ],
        takeaway: t`Prima di leggere «è scesa», chiedi se si parla del prezzo o della sua velocità di aumento.`
      },
      mechanismSection(
        {
          id: "stipendio",
          label: t`Mettere reddito e prezzi sullo stesso piano`,
          question: t`Un aumento in busta paga basta a stare meglio?`,
          source,
          answer: t`Conta quanto cresce rispetto ai prezzi e a quante ore lavori. Un importo nominale maggiore può comprare meno beni.`,
          explanation: [
            t`Il confronto richiede lo stesso intervallo e la stessa misura: lordo con lordo o netto con netto. Aggiungere più ore per ottenere più euro è diverso da ricevere una paga oraria maggiore. Anche reddito familiare e stipendio individuale sono cose diverse.`
          ],
          concepts: [
            { label: t`Importo`, detail: t`Quanti euro ricevi e su quale base: ora, mese o anno?` },
            { label: t`Prezzi`, detail: t`Quanto costa nello stesso periodo ciò che devi comprare?` },
            { label: t`Distribuzione`, detail: t`Chi riceve il miglioramento? La media non è la variazione di ciascuno.` }
          ],
          takeaway: t`Per sapere se recuperi, confronta il rapporto fra reddito e prezzi sullo stesso periodo, non due percentuali con basi diverse.`
        },
        copy
      ),
      ...growth
    ],
    copy,
    3
  );
}
