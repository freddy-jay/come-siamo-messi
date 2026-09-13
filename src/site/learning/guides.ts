import { curriculumEntries } from "./curriculum.ts";
import { must } from "../errors.ts";
import { createResearchGuide } from "./research-guides.ts";
import type { CourseCopy, CourseId } from "./types.ts";
import type { PracticeExercise } from "./practice.ts";

export interface LearningGuide {
  readonly objective: string;
  readonly context: string;
  readonly prediction: PracticeExercise;
  readonly application: PracticeExercise;
  readonly rule: string;
  readonly recall: string;
}

// Teaching cases are deliberately independent of Italian observations. Their
// assumptions are visible next to the case; course builders own official data.
export function createLearningGuide(id: CourseId, copy: CourseCopy): LearningGuide {
  const { t } = copy;
  const objective = must(
    curriculumEntries(copy).find(entry => entry.id === id),
    "guide objective"
  ).capability;
  const example = t`Esempio didattico con numeri inventati. Non descrive l’Italia.`;
  const scenario = t`Situazione ipotetica. La conclusione vale per le informazioni indicate.`;
  switch (id) {
    case "conti":
      return {
        objective,
        context: t`«Incassiamo più di quanto spendiamo: perché allora mancano soldi?» La risposta cambia se nel conto entrano anche gli interessi.`,
        prediction: {
          id: "accounts-interest",
          scenario: t`Un bilancio prevede entrate per 100, spese senza interessi per 95 e interessi per 10.`,
          assumption: example,
          prompt: t`Quale descrizione tiene insieme tutti e tre i numeri?`,
          choices: [
            {
              id: "a",
              label: t`Avanzano 5, anche dopo gli interessi.`,
              feedback: t`Hai sottratto 95 da 100. Quei 5 sono l’avanzo prima degli interessi: i 10 di interessi devono ancora entrare nel conto.`
            },
            {
              id: "b",
              label: t`Avanzano 5 prima degli interessi; dopo mancano 5.`,
              feedback: t`Stai distinguendo i due saldi: 100 meno 95 fa 5, ma la spesa completa è 105.`
            },
            {
              id: "c",
              label: t`Mancano 15, perché vanno sommati avanzo e interessi.`,
              feedback: t`L’avanzo di 5 copre una parte dei 10 di interessi. Non è una spesa aggiuntiva da sommare.`
            }
          ],
          supportedChoice: "b",
          reasoning: t`Il saldo primario esclude gli interessi. Qui vale +5. Includendo gli interessi, il saldo diventa −5. Due titoli apparentemente opposti possono descrivere lo stesso bilancio.`
        },
        application: {
          id: "accounts-change",
          scenario: t`L’anno dopo le entrate restano 100. Le spese senza interessi scendono da 95 a 93, ma gli interessi salgono da 10 a 13.`,
          assumption: example,
          prompt: t`Il saldo complessivo migliora?`,
          choices: [
            {
              id: "a",
              label: t`Sì: le altre spese sono scese di 2.`,
              feedback: t`Questo migliora il saldo primario. Gli interessi, però, aumentano di 3 e assorbono più del risparmio.`
            },
            {
              id: "b",
              label: t`Resta uguale: le due variazioni si compensano.`,
              feedback: t`Le variazioni hanno dimensioni diverse: risparmi 2 e spendi 3 in più per interessi.`
            },
            {
              id: "c",
              label: t`Peggiora di 1, anche se il saldo primario migliora.`,
              feedback: t`La nuova spesa completa è 106. Il saldo passa da −5 a −6, mentre quello primario passa da +5 a +7.`
            }
          ],
          supportedChoice: "c",
          reasoning: t`Per valutare un miglioramento chiedi quale saldo viene citato. Nei dati di questa pagina si tratta di previsioni e autorizzazioni del bilancio dello Stato, non di pagamenti né dell’intera pubblica amministrazione.`
        },
        rule: t`Quando leggi «avanzo», controlla se include gli interessi e quale bilancio riguarda.`,
        recall: t`Come spiegheresti a qualcuno un avanzo primario che convive con un disavanzo?`
      };
    case "previsto-e-speso":
      return createResearchGuide(id, copy);
    case "debito-pubblico":
      return {
        objective,
        context: t`«Il debito sale: quanto dobbiamo preoccuparci?» Un numero solo non descrive né il peso sull’economia né quando cambia il costo per finanziarlo.`,
        prediction: {
          id: "debt-ratio",
          scenario: t`Il debito passa da 100 a 105. Nello stesso periodo il PIL annuo, in euro correnti, passa da 100 a 110.`,
          assumption: example,
          prompt: t`Che cosa succede al rapporto debito/PIL?`,
          choices: [
            {
              id: "a",
              label: t`Sale, perché ci sono 5 di debito in più.`,
              feedback: t`Stai guardando solo il debito. Anche la base del rapporto è cambiata: il PIL è aumentato più rapidamente.`
            },
            {
              id: "b",
              label: t`Scende dal 100% a circa il 95,5%.`,
              feedback: t`105 diviso 110 vale circa 0,955. Il debito in euro sale e il suo rapporto con il PIL scende.`
            },
            {
              id: "c",
              label: t`Scende al 5%, perché sottraggo 105 da 110.`,
              feedback: t`La differenza tra i due importi non è il rapporto. Devi dividere il debito per il PIL e moltiplicare per 100.`
            }
          ],
          supportedChoice: "b",
          reasoning: t`Un rapporto dipende da entrambi i numeri. Il suo calo non dimostra che il debito sia stato rimborsato, né basta a stabilire che sia sostenibile.`
        },
        application: {
          id: "debt-renewal",
          scenario: t`Un debito di 100 paga il 2% annuo. All’inizio del nuovo anno se ne rinnova solo una quota di 10 al 4%; gli altri 90 mantengono il 2% per tutto l’anno.`,
          assumption: t`Esempio didattico: capitale invariato, tassi fissi, nessun altro costo e un anno intero di interessi. Non è una previsione sull’Italia.`,
          prompt: t`Quanto cresce la spesa annua per interessi?`,
          choices: [
            {
              id: "a",
              label: t`Di 2: il nuovo tasso vale subito su tutti i 100.`,
              feedback: t`Il nuovo tasso riguarda solo i 10 rinnovati. Per ipotesi, gli altri 90 mantengono il tasso precedente.`
            },
            {
              id: "b",
              label: t`Di zero: il capitale totale non cambia.`,
              feedback: t`Un capitale invariato può costare di più se una parte viene finanziata a un tasso maggiore.`
            },
            { id: "c", label: t`Di 0,2: gli interessi passano da 2 a 2,2.`, feedback: t`Sui 90 paghi 1,8; sui 10 rinnovati paghi 0,4. Insieme fanno 2,2.` }
          ],
          supportedChoice: "c",
          reasoning: t`Per ragionare sul rischio dei tassi servono anche scadenze e condizioni del debito. Lo stock pubblicato qui non basta a ricavare questo calendario: l’esempio spiega un meccanismo, non misura il rischio attuale.`
        },
        rule: t`Chiedi quanto debito c’è, rispetto a quale economia e a quali condizioni deve essere finanziato.`,
        recall: t`Perché «debito record» e «debito/PIL in calo» possono essere entrambi veri?`
      };
    case "pensioni":
      return createResearchGuide(id, copy);
    case "regioni":
      return createResearchGuide(id, copy);
    case "europa":
      return createResearchGuide(id, copy);
    case "lavoro":
      return {
        objective,
        context: t`«Dicono che il lavoro va bene, ma io non me ne accorgo.» Il numero di occupati, le ore e gli stipendi rispondono a domande diverse.`,
        prediction: {
          id: "labour-hours",
          scenario: t`Prima lavorano 100 persone per 40 ore ciascuna a settimana. Dopo lavorano 110 persone per 30 ore ciascuna.`,
          assumption: example,
          prompt: t`Quale descrizione è coerente con il caso?`,
          choices: [
            {
              id: "a",
              label: t`Gli occupati e le ore totali sono entrambi aumentati.`,
              feedback: t`Gli occupati aumentano, ma le ore totali passano da 4.000 a 3.300.`
            },
            {
              id: "b",
              label: t`Gli occupati aumentano, mentre le ore totali diminuiscono.`,
              feedback: t`Hai distinto le persone contate dal volume di lavoro. Sono due misure diverse.`
            },
            {
              id: "c",
              label: t`Sicuramente tutti guadagnano di meno.`,
              feedback: t`Non conosci le retribuzioni orarie né quelle individuali. Le ore da sole non bastano a calcolare i redditi.`
            }
          ],
          supportedChoice: "b",
          reasoning: t`Un aumento degli occupati descrive quante persone lavorano secondo la definizione statistica. Per valutarne le condizioni servono anche ore, retribuzioni e caratteristiche dei contratti.`
        },
        application: {
          id: "labour-causality",
          scenario: t`Dopo l’introduzione di una politica gli occupati aumentano. Nello stesso periodo cambiano domanda estera, popolazione e condizioni economiche.`,
          assumption: scenario,
          prompt: t`Che cosa manca per stimare il contributo della politica?`,
          choices: [
            {
              id: "a",
              label: t`Un confronto credibile con ciò che sarebbe successo senza quella politica.`,
              feedback: t`Stai cercando di distinguere l’effetto della politica dagli altri cambiamenti avvenuti nello stesso periodo.`
            },
            {
              id: "b",
              label: t`Niente: basta che l’aumento venga dopo.`,
              feedback: t`L’ordine nel tempo è necessario per molte spiegazioni, ma non esclude le altre cause possibili.`
            },
            {
              id: "c",
              label: t`Basta confrontare il governo con quello che preferisco.`,
              feedback: t`Una preferenza politica non costruisce un confronto tra condizioni simili e non isola l’effetto di una misura.`
            }
          ],
          supportedChoice: "a",
          reasoning: t`La serie mostra ciò che è accaduto. Attribuire una causa richiede un’analisi aggiuntiva e ipotesi controllabili. Lo stesso criterio vale quando un risultato peggiora.`
        },
        rule: t`Chiedi che cosa conta l’indicatore e quale prova collega il cambiamento alla causa dichiarata.`,
        recall: t`Quale dato aggiungeresti al numero degli occupati per capire se il lavoro è migliorato?`
      };
    case "crescita":
      return createResearchGuide(id, copy);
    case "pressione-fiscale":
      return {
        objective,
        context: t`«Lo Stato si prende quasi metà di quello che guadagno?» Il rapporto nazionale tra entrate e PIL non è il conto fiscale di una persona.`,
        prediction: {
          id: "tax-burden-denominator",
          scenario: t`Le entrate da tasse e contributi restano 40. Il PIL scende da 100 a 95. Non hai altre informazioni sulle leggi fiscali.`,
          assumption: example,
          prompt: t`Che cosa puoi dire della pressione fiscale?`,
          choices: [
            {
              id: "a",
              label: t`Sale dal 40% a circa il 42,1%, anche con entrate ferme.`,
              feedback: t`Hai visto cambiare il denominatore: 40 diviso 95 è circa 42,1%.`
            },
            { id: "b", label: t`Resta al 40%, perché non cambiano gli incassi.`, feedback: t`Il rapporto dipende anche dal PIL, che nell’esempio diminuisce.` },
            {
              id: "c",
              label: t`Dimostra che tutte le aliquote sono aumentate.`,
              feedback: t`Il rapporto sale anche senza un aumento delle entrate. Per conoscere le aliquote devi guardare le norme pertinenti.`
            }
          ],
          supportedChoice: "a",
          reasoning: t`Un rapporto aggregato può muoversi perché cambia il numeratore, il denominatore o entrambi. Da solo non identifica l’effetto di una legge né la tassa pagata da ciascuno.`
        },
        application: {
          id: "tax-burden-points",
          scenario: t`Un rapporto passa dal 40% al 42%. Un titolo parla di «aumento del 2%».`,
          assumption: example,
          prompt: t`Come riscriveresti il cambiamento senza ambiguità?`,
          choices: [
            {
              id: "a",
              label: t`Due punti percentuali, equivalenti al 2% del valore iniziale.`,
              feedback: t`Due punti è la differenza corretta, ma 2 diviso 40 vale 5%, non 2%.`
            },
            {
              id: "b",
              label: t`Ogni contribuente paga il 5% in più.`,
              feedback: t`Il 5% descrive la variazione relativa del rapporto nazionale, non quella di ogni imposta personale.`
            },
            {
              id: "c",
              label: t`Due punti percentuali, cioè il 5% in più rispetto al rapporto iniziale.`,
              feedback: t`Hai distinto la sottrazione 42 meno 40 dal confronto relativo 2 diviso 40.`
            }
          ],
          supportedChoice: "c",
          reasoning: t`I punti percentuali misurano la distanza tra due percentuali. La variazione relativa divide quella distanza per il valore iniziale. Nessuna delle due misure ricostruisce automaticamente il tuo carico fiscale.`
        },
        rule: t`Controlla denominatore, punti percentuali e perimetro prima di trasformare un dato nazionale in un conto personale.`,
        recall: t`Come può salire la pressione fiscale se tasse e contributi incassati restano uguali?`
      };
    case "le-mie-tasse":
      return createResearchGuide(id, copy);
    case "redditi":
      return {
        objective,
        context: t`«Guadagnano davvero tutti più di me?» Prima del confronto devi sapere quali redditi e quali persone compaiono nella tabella.`,
        prediction: {
          id: "income-band",
          scenario: t`Una tabella raggruppa 100 persone con redditi oltre 20.000 e fino a 25.000 euro. Il tuo reddito confrontabile è 23.000 euro. Non conosci i valori individuali.`,
          assumption: example,
          prompt: t`Quante delle 100 persone guadagnano meno di te?`,
          choices: [
            {
              id: "a",
              label: t`Esattamente 60, perché sono a tre quinti della fascia.`,
              feedback: t`Questo suppone che le persone siano distribuite uniformemente nella fascia. La tabella non lo dice.`
            },
            {
              id: "b",
              label: t`Esattamente 50, perché sono circa a metà.`,
              feedback: t`La posizione dentro l’intervallo degli importi non determina quanti contribuenti stanno prima o dopo.`
            },
            {
              id: "c",
              label: t`Da questa sola classe non posso saperlo.`,
              feedback: t`La classe dà confini e conteggio complessivo, ma non la distribuzione al suo interno.`
            }
          ],
          supportedChoice: "c",
          reasoning: t`Le classi inferiori e superiori danno informazioni utili. All’interno della tua classe serve mantenere l’incertezza, senza trasformare un’ipotesi di distribuzione in un dato osservato.`
        },
        application: {
          id: "income-missing",
          scenario: t`In una tabella per età una cella non è pubblicata. Un grafico la sostituisce con zero e conclude che nessuno di quell’età è nella fascia di reddito.`,
          assumption: scenario,
          prompt: t`Quale correzione rende il confronto affidabile?`,
          choices: [
            {
              id: "a",
              label: t`Usare la media delle età vicine senza segnalarlo.`,
              feedback: t`Otterresti un numero plausibile ma inventato. Le età vicine non determinano il valore mancante.`
            },
            {
              id: "b",
              label: t`Mostrare il dato come non pubblicato e mantenere l’incertezza nei confronti.`,
              feedback: t`Stai preservando ciò che la fonte permette di sapere, senza confondere assenza di dato e assenza di persone.`
            },
            {
              id: "c",
              label: t`Lasciare zero: se il numero fosse importante sarebbe pubblicato.`,
              feedback: t`La mancata pubblicazione non dimostra un valore nullo. Non puoi dedurre il conteggio da questa supposizione.`
            }
          ],
          supportedChoice: "b",
          reasoning: t`Un confronto onesto può avere un intervallo o un dato non disponibile. Prima di usarlo, controlla anche che reddito dichiarato, stipendio netto e popolazione osservata non vengano confusi.`
        },
        rule: t`Confronta la stessa definizione di reddito e conserva i limiti delle classi e dei dati non pubblicati.`,
        recall: t`Perché essere a metà di una fascia di reddito non significa superare metà delle persone in quella fascia?`
      };
    case "ricchezza":
      return createResearchGuide(id, copy);
    case "sanita":
      return createResearchGuide(id, copy);
    case "catalogo":
      return {
        objective,
        context: t`«Hanno citato il ministero: allora sarà vero?» L’autorevolezza della fonte non rende corretto ogni confronto o interpretazione.`,
        prediction: {
          id: "sources-period",
          scenario: t`Un post confronta una spesa autorizzata nel 2024 con pagamenti del 2025. Entrambi i numeri provengono dal ministero.`,
          assumption: scenario,
          prompt: t`La fonte comune rende valido il confronto diretto?`,
          choices: [
            {
              id: "a",
              label: t`Sì: due numeri ufficiali sono sempre confrontabili.`,
              feedback: t`L’origine è verificabile, ma i due numeri misurano fasi e anni diversi.`
            },
            {
              id: "b",
              label: t`No: prima devo allineare definizione, periodo e perimetro.`,
              feedback: t`Stai verificando il legame tra il dato e l’affermazione, oltre all’identità di chi pubblica.`
            },
            {
              id: "c",
              label: t`No: se differiscono, almeno uno dei numeri è falso.`,
              feedback: t`Possono essere entrambi corretti e rispondere a domande diverse. Una differenza non dimostra una falsificazione.`
            }
          ],
          supportedChoice: "b",
          reasoning: t`La fonte certifica da dove arriva il numero. Per usarlo devi leggere cosa misura, in quale unità, quando e per quali soggetti.`
        },
        application: {
          id: "sources-retrieval",
          scenario: t`Uno snapshot viene scaricato oggi, ma la tabella contiene osservazioni riferite al 2022. Un articolo presenta il valore come «dato di oggi».`,
          assumption: scenario,
          prompt: t`Quale data descrive il fenomeno misurato?`,
          choices: [
            {
              id: "a",
              label: t`Il 2022; la data di download descrive l’acquisizione del file.`,
              feedback: t`Hai distinto il periodo dell’osservazione dalla data in cui è stata recuperata.`
            },
            {
              id: "b",
              label: t`Oggi: scaricare il file aggiorna anche il periodo misurato.`,
              feedback: t`Un nuovo download non trasforma un’osservazione passata in una misura del presente.`
            },
            {
              id: "c",
              label: t`Non serve una data se la fonte è ufficiale.`,
              feedback: t`Senza periodo non sai a quale situazione il valore si riferisce né con quali altri numeri confrontarlo.`
            }
          ],
          supportedChoice: "a",
          reasoning: t`Periodo del dato, data di pubblicazione e acquisizione sono informazioni diverse. Anche una pubblicazione recente può riguardare anni precedenti o rivedere una stima passata.`
        },
        rule: t`Prima di condividere un numero, controlla fonte, definizione, unità, periodo e perimetro.`,
        recall: t`Quale domanda faresti a chi giustifica un confronto dicendo soltanto «sono dati ufficiali»?`
      };
  }
}
