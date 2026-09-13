import type { CourseCopy } from "./types.ts";
import type { LearningGuide } from "./guides.ts";
import type { PracticeExercise } from "./practice.ts";
import { curriculumEntries } from "./curriculum.ts";
import { must } from "../errors.ts";

export type ResearchGuideId = "pensioni" | "crescita" | "sanita" | "europa" | "regioni" | "le-mie-tasse" | "previsto-e-speso" | "ricchezza";

interface CaseSpec {
  readonly id: string;
  readonly scenario: string;
  readonly prompt: string;
  readonly options: readonly [readonly [string, string], readonly [string, string], readonly [string, string]];
  readonly supported: 0 | 1 | 2;
  readonly reasoning: string;
}

// Stable IDs and paired option/feedback text keep the teaching contract visible.
// These cases never borrow observed Italian figures for invented scenarios.
function reasoningCase(spec: CaseSpec, assumption: string): PracticeExercise {
  return {
    id: spec.id,
    scenario: spec.scenario,
    assumption,
    prompt: spec.prompt,
    choices: spec.options.map(([label, feedback], index) => ({ id: String(index), label, feedback })),
    supportedChoice: String(spec.supported),
    reasoning: spec.reasoning
  };
}

export function createResearchGuide(id: ResearchGuideId, copy: CourseCopy): LearningGuide {
  const { t } = copy;
  const objective = must(
    curriculumEntries(copy).find(entry => entry.id === id),
    "research guide objective"
  ).capability;
  const example = t`Esempio didattico con numeri inventati e ipotesi semplificate. Non descrive l’Italia né una previsione personale.`;
  const hypothetical = t`Situazione ipotetica. Usa soltanto le informazioni indicate; non è una notizia reale.`;
  switch (id) {
    case "pensioni":
      return {
        objective,
        context: t`La domanda non è soltanto se il sistema riesca a pagare. È se tu possa vivere con ciò che riceverai, e quali condizioni contino davvero.`,
        prediction: reasoningCase(
          {
            id: "pension-funding",
            scenario: t`In un sistema semplificato 10 lavoratori versano 10 ciascuno e 5 pensionati ricevono 20 ciascuno. Poi i lavoratori diventano 8.`,
            prompt: t`Se contributi individuali e pensioni restano uguali, che cosa cambia?`,
            options: [
              [
                t`Mancano 20: servono altre risorse o cambiamenti nelle condizioni.`,
                t`Le entrate scendono da 100 a 80, mentre le prestazioni restano 100. Hai identificato la differenza sotto le ipotesi date.`
              ],
              [t`Le pensioni spariscono automaticamente.`, t`Il caso mostra una differenza da finanziare, non una regola di cessazione delle prestazioni.`],
              [
                t`Non cambia niente: il numero di lavoratori non conta.`,
                t`Qui ogni lavoratore versa la stessa somma. Passare da 10 a 8 riduce i contributi complessivi.`
              ]
            ],
            supported: 0,
            reasoning: t`Il modello isola una leva: il numero di persone che versano. Nel mondo reale contano anche occupazione, salari, contributi e altre risorse. Da questa aritmetica non nasce una previsione di collasso.`
          },
          example
        ),
        application: reasoningCase(
          {
            id: "pension-adequacy",
            scenario: t`Uno scenario prevede una spesa pensionistica in calo dal 16% al 14% del PIL. Lea ha avuto una carriera con salari bassi e interruzioni. Non sono pubblicati importi individuali.`,
            prompt: t`Che cosa puoi dire sulla pensione di Lea?`,
            options: [
              [
                t`Sarà più alta, perché il sistema costa meno.`,
                t`Una quota di spesa inferiore non determina l’assegno di Lea. Mancano la sua storia contributiva e le regole del suo caso.`
              ],
              [t`Non avrà una pensione, perché la quota scende.`, t`Il calo della quota sul PIL non dimostra che le prestazioni individuali scompaiano.`],
              [
                t`Il dato di sistema non basta: va valutata l’adeguatezza della sua carriera.`,
                t`Hai separato la sostenibilità aggregata dalla situazione individuale e individuato l’informazione necessaria.`
              ]
            ],
            supported: 2,
            reasoning: t`Un rapporto sul PIL può diminuire per molte ragioni e non garantisce un tenore di vita. Per un importo personale servono carriera, retribuzioni, contributi, età e normativa pertinente.`
          },
          hypothetical
        ),
        rule: t`A una promessa sulle pensioni chiedi due prove distinte: quale scenario tiene in equilibrio il sistema e quale carriera sostiene l’importo individuale.`,
        recall: t`Come spiegheresti a un amico perché il sistema può continuare a pagare e lasciare comunque alcune persone in difficoltà?`
      };
    case "crescita":
      return {
        objective,
        context: t`Un miglioramento statistico può essere reale e non coincidere con la tua esperienza. Per capire il divario servono livelli, prezzi e distribuzione.`,
        prediction: reasoningCase(
          {
            id: "prices-slowdown",
            scenario: t`Un paniere costa 100 euro. Sale del 10%, arrivando a 110. L’anno dopo l’inflazione del paniere scende al 2%.`,
            prompt: t`Quanto costa ora lo stesso paniere?`,
            options: [
              [t`102 euro: conta soltanto il nuovo 2%.`, t`Il secondo aumento parte da 110, non dal vecchio prezzo di 100.`],
              [
                t`112,20 euro: cresce più lentamente, ma cresce ancora.`,
                t`Il 2% di 110 è 2,20. L’inflazione rallenta mentre il livello dei prezzi continua a salire.`
              ],
              [
                t`108 euro: un’inflazione più bassa fa scendere i prezzi.`,
                t`Un aumento del 2% resta positivo. Per ottenere prezzi inferiori servirebbe una diminuzione.`
              ]
            ],
            supported: 1,
            reasoning: t`Il tasso misura la variazione; il prezzo è il livello raggiunto. Non sono intercambiabili. L’aumento del secondo anno si applica al prezzo già aumentato.`
          },
          example
        ),
        application: reasoningCase(
          {
            id: "pay-prices",
            scenario: t`A parità di ore, il reddito netto annuo di Neri cresce del 3%. Nello stesso anno il costo del suo paniere cresce del 5%.`,
            prompt: t`Con quel reddito può comprare più o meno dello stesso paniere?`,
            options: [
              [t`Di più: il reddito in euro è aumentato.`, t`L’aumento nominale è inferiore a quello del costo del paniere.`],
              [
                t`La stessa quantità: entrambi i numeri sono cresciuti.`,
                t`Le due variazioni hanno dimensioni diverse. Il rapporto fra reddito e prezzi cambia.`
              ],
              [
                t`Di meno: il rapporto fra reddito e prezzi è diminuito.`,
                t`A parità di condizioni il rapporto è 1,03 diviso 1,05, inferiore a 1. La perdita è circa l’1,9%, non esattamente 2%.`
              ]
            ],
            supported: 2,
            reasoning: t`Per misurare il potere d’acquisto si confrontano reddito e prezzi sullo stesso periodo. Il calcolo esatto usa il loro rapporto; la semplice differenza dei tassi è un’approssimazione.`
          },
          example
        ),
        rule: t`Chiedi sempre: il livello è recuperato, l’aumento supera i prezzi e quali persone ne beneficiano?`,
        recall: t`Se l’inflazione passa dal 5% all’1%, perché il carrello può restare più caro dell’anno scorso?`
      };
    case "sanita":
      return {
        objective,
        context: t`La tua esperienza di accesso non si cancella con una media nazionale. Per capire quale soluzione serva dobbiamo distinguere l’ostacolo.`,
        prediction: reasoningCase(
          {
            id: "care-resources",
            scenario: t`Un’amministrazione aumenta il finanziamento sanitario del 5%. Non sono ancora disponibili dati su personale, appuntamenti o rinunce.`,
            prompt: t`Che cosa sai già?`,
            options: [
              [t`Le liste di attesa sono diminuite del 5%.`, t`La variazione di finanziamento non misura il tempo di attesa.`],
              [
                t`Sono aumentate le risorse; l’effetto sull’accesso va ancora verificato.`,
                t`Hai confermato ciò che è misurato senza inventare il risultato sul servizio.`
              ],
              [t`L’aumento è sicuramente inutile.`, t`L’assenza di un risultato misurato non dimostra che non ci sarà alcun effetto.`]
            ],
            supported: 1,
            reasoning: t`Risorse, organizzazione e accesso sono passaggi collegati, ma distinti. Per verificare la promessa sulle attese serve un indicatore di accesso pertinente e un periodo adeguato.`
          },
          hypothetical
        ),
        application: reasoningCase(
          {
            id: "care-two-outcomes",
            scenario: t`In un paese la mortalità trattabile è bassa, ma alcune persone dichiarano di non avere ottenuto cure per liste di attesa.`,
            prompt: t`Le due informazioni si contraddicono?`,
            options: [
              [
                t`No: descrivono risultati e ostacoli diversi, che possono coesistere.`,
                t`Un indicatore favorevole non elimina il problema di accesso per chi lo incontra.`
              ],
              [
                t`Sì: una buona mortalità prova che chi lamenta attese si sbaglia.`,
                t`Stai usando una media su un esito per negare un’esperienza su un altro aspetto del servizio.`
              ],
              [
                t`Sì: se esistono attese, tutti gli esiti devono essere peggiori.`,
                t`Non c’è questa necessità. Gli indicatori possono descrivere aspetti diversi e riferirsi ad anni diversi.`
              ]
            ],
            supported: 0,
            reasoning: t`La verifica utile conserva entrambe le informazioni, controllandone anno e definizione. Per capire le attese cerca dati sull’accesso; per gli esiti usa misure pertinenti di salute.`
          },
          hypothetical
        ),
        rule: t`Prima di valutare un intervento, scrivi quale ostacolo dovrebbe rimuovere e con quale indicatore lo controlleresti.`,
        recall: t`Quale prova cercheresti oltre a «abbiamo stanziato più soldi» per capire se una visita sia diventata più accessibile?`
      };
    case "europa":
      return {
        objective,
        context: t`Un confronto utile può confermare una difficoltà italiana e smentire un giudizio generale nello stesso momento.`,
        prediction: reasoningCase(
          {
            id: "europe-denominators",
            scenario: t`A spende per la sanità il 10% di un PIL di 20.000 euro per abitante. B spende l’8% di un PIL di 40.000 euro per abitante.`,
            prompt: t`Chi spende più euro per abitante?`,
            options: [
              [t`A, perché il 10% supera l’8%.`, t`Le percentuali hanno denominatori diversi. Devi applicarle al PIL per abitante di ciascun paese.`],
              [t`B: 3.200 euro contro 2.000.`, t`Hai ricostruito le basi: 8% di 40.000 e 10% di 20.000.`],
              [t`Spendono uguale perché entrambi sono paesi.`, t`Il numero di paesi non è il denominatore della spesa per abitante.`]
            ],
            supported: 1,
            reasoning: t`Una quota sul PIL e gli euro per abitante rispondono a domande diverse. Anche il secondo confronto andrebbe corretto per i diversi prezzi per confrontare il volume di risorse acquistabili.`
          },
          example
        ),
        application: reasoningCase(
          {
            id: "europe-choice",
            scenario: t`A ha più occupati di B, ma più persone riferiscono bisogni di cure non soddisfatti. I confronti hanno definizioni e periodi omogenei per ciascun indicatore.`,
            prompt: t`Quale conclusione rispetta i dati?`,
            options: [
              [
                t`A è migliore in tutto, perché il lavoro conta più di ogni altra cosa.`,
                t`Dare priorità al lavoro è un criterio di valore; non trasforma gli altri risultati in migliori.`
              ],
              [
                t`Non possiamo confrontare nulla se le classifiche differiscono.`,
                t`Possiamo confrontare ogni obiettivo separatamente. Le differenze sono proprio l’informazione utile.`
              ],
              [
                t`A ha un esito più favorevole sul lavoro e meno favorevole su quell’indicatore di accesso.`,
                t`Hai mantenuto distinti i due risultati, senza inventare una pagella unica.`
              ]
            ],
            supported: 2,
            reasoning: t`Per scegliere una politica servono anche prove sui suoi effetti. Una classifica per paese non dimostra quale misura abbia generato il risultato.`
          },
          hypothetical
        ),
        rule: t`Formula «meglio in che cosa?» prima di confrontare. Poi cerca periodo, base e prova del meccanismo.`,
        recall: t`Quale indicatore aggiungeresti alla spesa sanitaria per verificare una promessa di cure più accessibili?`
      };
    case "regioni":
      return {
        objective,
        context: t`Sentirsi poco ascoltati non implica avere capito male. Individuare chi può decidere rende più precisa la richiesta di una risposta.`,
        prediction: reasoningCase(
          {
            id: "responsibility-funding",
            scenario: t`Un ambulatorio riceve risorse da un programma europeo. L’atto incarica un’azienda sanitaria italiana di realizzare e gestire il servizio.`,
            prompt: t`Il finanziatore è automaticamente anche il gestore delle prenotazioni?`,
            options: [
              [
                t`Sì: tutti i problemi operativi dipendono direttamente dall’UE.`,
                t`La fonte del finanziamento non cancella la responsabilità operativa indicata nell’atto.`
              ],
              [
                t`No: bisogna seguire il ruolo assegnato nell’atto di attuazione.`,
                t`Hai distinto finanziamento e gestione e individuato dove cercare il responsabile operativo.`
              ],
              [
                t`Non c’è alcun responsabile perché partecipano più istituzioni.`,
                t`Più livelli non significano assenza di responsabilità: occorre ricostruire i rispettivi compiti.`
              ]
            ],
            supported: 1,
            reasoning: t`Un atto può assegnare funzioni diverse a soggetti diversi. La verifica parte dalla decisione concreta e dal ruolo, non solo dal logo del finanziatore.`
          },
          hypothetical
        ),
        application: reasoningCase(
          {
            id: "confidence-vote",
            scenario: t`Un commento dice che il Governo «deve dimettersi» dopo una sconfitta politica. La notizia non riferisce né dimissioni né revoca della fiducia.`,
            prompt: t`Quale informazione serve per verificare la conseguenza istituzionale?`,
            options: [
              [t`Quanti commenti chiedono le dimissioni.`, t`Il numero di commenti può descrivere pressione politica, non un atto istituzionale.`],
              [t`Solo se condividiamo la posizione dell’autore.`, t`L’accordo politico non verifica il rapporto di fiducia o l’esistenza di dimissioni.`],
              [
                t`Che tipo di voto si è tenuto e quali atti formali sono seguiti.`,
                t`Hai separato la richiesta politica dalla verifica di ciò che è giuridicamente accaduto.`
              ]
            ],
            supported: 2,
            reasoning: t`Una sconfitta politica non coincide automaticamente con la perdita della fiducia. Puoi ritenere opportune le dimissioni e distinguere quel giudizio dalla regola costituzionale.`
          },
          hypothetical
        ),
        rule: t`Cerca l’atto, il ruolo e il passaggio che si è fermato. Tieni distinta la responsabilità operativa da quella politica.`,
        recall: t`Chi finanzierebbe, chi organizzerebbe e chi erogherebbe il servizio in un caso che conosci? Quale documento lo dimostra?`
      };
    case "le-mie-tasse":
      return {
        objective,
        context: t`Non serve imparare a memoria tutte le regole fiscali. Serve riconoscere le voci e sapere dove cercare quelle valide per il documento che hai davanti.`,
        prediction: reasoningCase(
          {
            id: "payslip-net",
            scenario: t`Un prospetto semplificato mostra lordo 2.000 euro, contributi del lavoratore 180 euro e imposta 260 euro. Non ci sono altre voci.`,
            prompt: t`Quale lettura è coerente?`,
            options: [
              [t`Il netto è 1.560 euro; contributi e imposta sono voci distinte.`, t`Hai sottratto le due trattenute, senza chiamarle entrambe imposta.`],
              [t`L’imposta è 440 euro.`, t`440 è la somma delle trattenute indicate, ma 180 sono contributi: la loro natura è diversa.`],
              [
                t`Il netto è 2.000 euro perché il datore versa le trattenute.`,
                t`Il versamento materiale del datore non impedisce che le somme a carico del dipendente siano trattenute dal lordo.`
              ]
            ],
            supported: 0,
            reasoning: t`Il netto del caso è 2.000 − 180 − 260 = 1.560. Le cifre sono inventate e non applicano aliquote reali: in una busta paga possono comparire altre voci e conguagli.`
          },
          example
        ),
        application: reasoningCase(
          {
            id: "payslip-offers",
            scenario: t`Due offerte indicano lo stesso importo lordo mensile. Una prevede 12 mensilità e l’altra 14. Non conosci ancora le ore di lavoro né le altre condizioni.`,
            prompt: t`Puoi già dire che siano equivalenti?`,
            options: [
              [
                t`Sì, perché il numero scritto ogni mese è identico.`,
                t`La retribuzione annua cambia con le mensilità. Mancano inoltre ore e altre condizioni.`
              ],
              [
                t`No: devi confrontare importo annuo, orario e componenti del contratto.`,
                t`Hai individuato le basi necessarie a un confronto utile, senza scegliere solo dalla cifra mensile.`
              ],
              [
                t`È sicuramente migliore quella con meno mensilità.`,
                t`Il numero di mensilità da solo non dimostra questa conclusione. Bisogna ricostruire il compenso e le condizioni.`
              ]
            ],
            supported: 1,
            reasoning: t`Il mese non è sempre il periodo giusto per confrontare un’offerta. Allinea periodo, ore e componenti prima di valutare il netto o la convenienza.`
          },
          hypothetical
        ),
        rule: t`Sul documento cerca periodo, lordo, imponibili, contributi e imposta. Per un confronto controlla anche ore, contratto e anno delle regole.`,
        recall: t`Perché «trattenuto in busta» non significa necessariamente «pagato in imposte»?`
      };
    case "previsto-e-speso":
      return {
        objective,
        context: t`Per controllare una promessa non basta trovare lo stesso numero in due documenti. Serve capire quale fase ciascun documento certifichi.`,
        prediction: reasoningCase(
          {
            id: "promise-appropriation",
            scenario: t`Un atto autorizza 100 per aprire un servizio. I pagamenti rilevati sono 60. Non hai informazioni sui tempi di attuazione o sul servizio erogato.`,
            prompt: t`I 40 di differenza sono sicuramente denaro sparito?`,
            options: [
              [t`Sì: tutto ciò che non è pagato è stato sottratto.`, t`Una differenza fra autorizzato e pagato non identifica furto o spreco.`],
              [
                t`No: sono sicuramente un risparmio definitivo.`,
                t`Potrebbero esserci obblighi o pagamenti successivi. La sola differenza non prova un risparmio.`
              ],
              [
                t`No: prima devi verificare impegni, tempi e attuazione.`,
                t`Hai individuato le informazioni necessarie senza attribuire una causa non documentata.`
              ]
            ],
            supported: 2,
            reasoning: t`Un’autorizzazione consente la spesa; un pagamento ne misura una fase diversa. La differenza richiede una spiegazione, non ne contiene già una.`
          },
          example
        ),
        application: reasoningCase(
          {
            id: "promise-service",
            scenario: t`La promessa era aprire un ambulatorio entro giugno. Trovi la prova che i fondi sono stati trasferiti a maggio, ma nessuna informazione sull’apertura.`,
            prompt: t`Che cosa puoi confermare?`,
            options: [
              [t`Che l’ambulatorio è aperto e prenotabile.`, t`Il trasferimento di fondi non dimostra l’erogazione del servizio.`],
              [
                t`Che il trasferimento è avvenuto; l’apertura resta da verificare.`,
                t`Hai delimitato correttamente ciò che prova il documento e ciò che manca.`
              ],
              [t`Che il denaro è andato sprecato.`, t`La mancanza di informazioni sull’apertura non dimostra uno spreco.`]
            ],
            supported: 1,
            reasoning: t`Per verificare la promessa iniziale serve una prova del risultato entro la scadenza: ad esempio l’atto di apertura e il servizio effettivamente disponibile. Pagamento e risultato non sono sinonimi.`
          },
          hypothetical
        ),
        rule: t`Riscrivi la promessa con destinatario, risultato e scadenza; cerca una prova distinta per atto, risorse, attuazione e risultato.`,
        recall: t`Quale documento cercheresti dopo la prova di un pagamento per sapere se la promessa sia stata mantenuta?`
      };
    case "ricchezza":
      return {
        objective,
        context: t`Il patrimonio familiare può cambiare le opportunità senza comparire nello stipendio. La distribuzione misura quel divario, non il destino di una persona.`,
        prediction: reasoningCase(
          {
            id: "wealth-start",
            scenario: t`Due famiglie hanno lo stesso reddito annuo. Una possiede una casa senza mutuo; l’altra paga un affitto e non ha risparmi. Non conosci le altre spese.`,
            prompt: t`Il reddito uguale rende uguali anche le loro risorse?`,
            options: [
              [t`Sì, il reddito riassume tutto il benessere.`, t`Stai ignorando patrimonio, impegni e protezione da imprevisti.`],
              [
                t`No, il patrimonio e le condizioni abitative possono fare differenza.`,
                t`Hai distinto il flusso di reddito dalle risorse possedute, senza inventare il dettaglio delle loro spese.`
              ],
              [
                t`Sappiamo già che nessuno della seconda famiglia migliorerà mai.`,
                t`Il caso descrive condizioni di partenza, non una probabilità di mobilità futura.`
              ]
            ],
            supported: 1,
            reasoning: t`Reddito e patrimonio descrivono dimensioni diverse. Il patrimonio può ridurre alcune spese o fornire una riserva; la liquidità disponibile va verificata separatamente.`
          },
          hypothetical
        ),
        application: reasoningCase(
          {
            id: "wealth-inheritance",
            scenario: t`Un grafico mostra che il 10% delle famiglie possiede il 60% del patrimonio. Non contiene dati su eredità, carriere o passaggi fra gruppi.`,
            prompt: t`Quale conclusione sostiene?`,
            options: [
              [t`Il 60% delle famiglie è ricco.`, t`60% è una quota di patrimonio, non di famiglie.`],
              [t`Tutto quel patrimonio è stato ereditato.`, t`Il grafico non misura l’origine del patrimonio.`],
              [
                t`Il patrimonio è concentrato; per origine e mobilità servono altri dati.`,
                t`Hai letto correttamente la quota e individuato i limiti della conclusione.`
              ]
            ],
            supported: 2,
            reasoning: t`I cubetti rappresentano percentuali di ricchezza. La quota della popolazione è indicata separatamente. Una fotografia distributiva non racconta da sola come il patrimonio sia stato acquisito o come cambierà la posizione di ciascuno.`
          },
          example
        ),
        rule: t`Controlla se il numero riguarda persone, reddito o patrimonio. Per parlare di eredità e mobilità cerca prove specifiche, oltre alla concentrazione.`,
        recall: t`Due famiglie con lo stesso stipendio possono avere possibilità molto diverse: quali altre informazioni cercheresti?`
      };
  }
}
