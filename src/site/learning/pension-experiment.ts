import { learningNumber } from "./model.ts";
import type { CourseCopy, LearningSource, LearningStep, LessonFrame } from "./types.ts";

interface FundingChoice {
  readonly label: string;
  readonly workers: number;
  readonly contribution: number;
  readonly pensioners: number;
  readonly pension: number;
  readonly otherRevenue: number;
  readonly consequence: string;
}

// A static accounting example, deliberately independent of the RGS snapshot.
// No wages, GDP, behavioural responses or future pension rights are forecast.
export function createPensionFundingExperiment(source: LearningSource, copy: CourseCopy): LearningStep {
  const { t } = copy;
  const format = (value: number): string => learningNumber(value, "index", copy);
  const baseline = { workers: 8, contribution: 10, pensioners: 5, pension: 20, otherRevenue: 0 };
  const choices: readonly FundingChoice[] = [
    { ...baseline, label: t`Senza cambiamenti`, consequence: t`Il divario resta da finanziare. Non significa che le pensioni spariscano automaticamente.` },
    {
      ...baseline,
      workers: 10,
      label: t`Più occupati`,
      consequence: t`Qui due persone in più versano contributi. Nella realtà servono posti di lavoro e redditi effettivi.`
    },
    {
      ...baseline,
      contribution: 12.5,
      label: t`Contributi più alti`,
      consequence: t`Ogni contribuente versa di più. Nell’esempio il costo ricade su chi contribuisce.`
    },
    {
      ...baseline,
      pension: 16,
      label: t`Assegni più bassi`,
      consequence: t`I conti tornano, ma ogni pensionato riceve meno. Equilibrio e adeguatezza sono problemi diversi.`
    },
    {
      ...baseline,
      otherRevenue: 20,
      label: t`Altre entrate`,
      consequence: t`Il costo passa ad altre entrate: resta da decidere chi paga o quali altri usi finanziare meno.`
    },
    {
      ...baseline,
      workers: 9,
      pensioners: 4,
      label: t`Pensione più tardi`,
      consequence: t`Qui una persona lavora invece di ricevere la pensione. Deve poter continuare a lavorare; non stimiamo il suo assegno futuro.`
    }
  ];
  const frames: readonly LessonFrame[] = choices.map(choice => {
    const contributions = choice.workers * choice.contribution;
    const spending = choice.pensioners * choice.pension;
    const revenue = contributions + choice.otherRevenue;
    const balance = revenue - spending;
    const result =
      balance < 0
        ? t`Mancano ${format(-balance)} unità: ne entrano ${format(revenue)}, ne servono ${format(spending)}.`
        : balance > 0
          ? t`Avanzano ${format(balance)} unità: ne entrano ${format(revenue)}, ne servono ${format(spending)}.`
          : t`Il divario si chiude: entrate e pensioni valgono entrambe ${format(spending)} unità.`;
    return {
      label: choice.label,
      period: t`Esperimento didattico · unità monetarie fittizie`,
      answer: result,
      rows: [
        { label: t`Contributi`, value: contributions },
        { label: t`Altre entrate`, value: choice.otherRevenue },
        { label: t`Pensioni da pagare`, value: spending }
      ],
      caption: t`${choice.workers} contribuenti × ${format(choice.contribution)}; ${choice.pensioners} pensionati × ${format(choice.pension)}. ${choice.consequence}`,
      note: t`Ipotesi fittizie per un solo periodo. Contributi = numero di contribuenti × versamento individuale; spesa = numero di pensionati × assegno; saldo = contributi + altre entrate − spesa. Ogni scelta riparte da 8 contribuenti e 5 pensionati. Non include effetti su occupazione, salari, prezzi, diritti futuri o debito. La fonte descrive la ripartizione, non questi numeri.`
    };
  });
  return {
    id: "scelte",
    label: t`Le leve e i loro costi`,
    question: t`Come copriamo la differenza?`,
    source,
    caution: t`Numeri inventati per capire il meccanismo. Non è una previsione sull’Italia.`,
    prompt: t`Cambia una scelta e guarda chi copre il costo`,
    explanation: [
      t`L’esempio isola il conto di un periodo. Una politica reale cambia anche comportamenti, diritti e condizioni di lavoro: qui non ne stimiamo gli effetti.`,
      t`Le opzioni ripartono dalla stessa situazione e non si sommano. Il grafico mantiene la stessa scala, anche quando il divario si chiude.`
    ],
    visual: "equation",
    unit: "count",
    frames,
    takeaway: t`Far tornare i conti non basta: chiedi anche chi sostiene il costo e se la pensione resta sufficiente.`
  };
}
