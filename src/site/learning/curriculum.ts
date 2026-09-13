import type { CourseCopy, CourseId } from "./types.ts";

export type ReaderNeed = "security" | "reciprocity" | "responsibility";

export interface CurriculumEntry {
  readonly id: CourseId;
  readonly need: ReaderNeed;
  readonly question: string;
  readonly capability: string;
}

// Editorial order comes from the two research reports dated 2026-09-13.
// These are reader needs, not prevalence rankings or a second page registry.
// CourseId resolves to an existing NAV_LINKS route (catalogo is the source index).
export function curriculumEntries({ t }: CourseCopy): readonly CurriculumEntry[] {
  return [
    {
      id: "pensioni",
      need: "security",
      question: t`Sto pagando una pensione che non avrò?`,
      capability: t`Distinguere il futuro del sistema dall’importo della tua pensione.`
    },
    {
      id: "crescita",
      need: "security",
      question: t`Se l’Italia cresce, perché io faccio fatica?`,
      capability: t`Capire perché più lavoro e più PIL possono convivere con uno stipendio che compra meno.`
    },
    {
      id: "debito-pubblico",
      need: "security",
      question: t`Il debito può costarmi qualcosa anche senza una crisi?`,
      capability: t`Seguire interessi, rinnovi e conseguenze sulle scelte pubbliche.`
    },
    {
      id: "sanita",
      need: "reciprocity",
      question: t`Pago le tasse: perché devo pagarmi anche le cure?`,
      capability: t`Separare il diritto alle cure dalla possibilità concreta di riceverle.`
    },
    {
      id: "europa",
      need: "reciprocity",
      question: t`Negli altri paesi si vive meglio con le stesse tasse?`,
      capability: t`Confrontare lavoro, accesso alle cure e risultati senza un voto unico al paese.`
    },
    {
      id: "pressione-fiscale",
      need: "reciprocity",
      question: t`Le tasse le pagano sempre gli stessi?`,
      capability: t`Distinguere chi versa un’imposta, la sua base e chi ne sostiene il costo.`
    },
    {
      id: "ricchezza",
      need: "reciprocity",
      question: t`Se non eredito niente, parto già indietro?`,
      capability: t`Separare ciò che guadagni da ciò che possiedi e leggere il divario di partenza.`
    },
    {
      id: "le-mie-tasse",
      need: "reciprocity",
      question: t`Perché dal lordo al netto spariscono tanti soldi?`,
      capability: t`Riconoscere contributi, imposte e conguagli quando leggi una busta paga.`
    },
    {
      id: "redditi",
      need: "reciprocity",
      question: t`Il mio stipendio è basso o gli altri sembrano tutti ricchi?`,
      capability: t`Scegliere un confronto di reddito che abbia la stessa base del tuo.`
    },
    {
      id: "conti",
      need: "responsibility",
      question: t`Quando dicono «non ci sono soldi», che cosa manca?`,
      capability: t`Distinguere un vincolo di bilancio da una scelta sulle priorità.`
    },
    {
      id: "previsto-e-speso",
      need: "responsibility",
      question: t`I soldi annunciati sono arrivati davvero?`,
      capability: t`Controllare una promessa dall’atto al pagamento, fino al risultato.`
    },
    {
      id: "lavoro",
      need: "responsibility",
      question: t`È davvero merito del governo se il lavoro aumenta?`,
      capability: t`Verificare il risultato e capire che cosa manca per attribuirne la causa.`
    },
    {
      id: "regioni",
      need: "responsibility",
      question: t`Chi decide davvero: governo, Regione o Europa?`,
      capability: t`Ricostruire chi stabilisce le regole, chi organizza un servizio e chi lo controlla.`
    },
    {
      id: "catalogo",
      need: "responsibility",
      question: t`Come capisco chi ha ragione senza fidarmi di chi urla?`,
      capability: t`Risalire da un’affermazione alla fonte e al limite di ciò che dimostra.`
    }
  ];
}

export function curriculumGroups({ t }: CourseCopy): readonly { readonly id: ReaderNeed; readonly label: string; readonly description: string }[] {
  return [
    { id: "security", label: t`Il mio futuro regge?`, description: t`Pensione, stipendio e debito: che cosa può cambiare nella tua vita.` },
    {
      id: "reciprocity",
      label: t`Faccio la mia parte. Che cosa ricevo?`,
      description: t`Tasse, cure e opportunità: capire le differenze prima di giudicarle.`
    },
    { id: "responsibility", label: t`Chi decide e a chi chiedere conto?`, description: t`Promesse, responsabilità e risultati: costruire un giudizio tuo.` }
  ];
}
