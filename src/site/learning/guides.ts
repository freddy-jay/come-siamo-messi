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
export function createLearningGuide(id: CourseId, { t }: CourseCopy): LearningGuide {
  const example = t`Esempio didattico con numeri inventati. Non descrive l’Italia.`;
  const scenario = t`Situazione ipotetica. La conclusione vale per le informazioni indicate.`;
  switch (id) {
    case "conti":
      return {
        objective: t`Capire come lo Stato possa avere un avanzo prima degli interessi e un disavanzo dopo.`,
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
      return {
        objective: t`Distinguere i soldi autorizzati da quelli pagati, senza chiamare spreco ogni differenza.`,
        context: t`«Avevano stanziato i soldi: dove sono finiti?» Per rispondere serve seguire il passaggio dall’autorizzazione al pagamento.`,
        prediction: {
          id: "execution-gap",
          scenario: t`Per un progetto sono autorizzati 100. Alla data osservata risultano pagamenti per 60, tutti riferiti a quel progetto.`,
          assumption: example,
          prompt: t`Che cosa puoi affermare sui 40 di differenza?`,
          choices: [
            {
              id: "a",
              label: t`Non risultano ancora pagati; il motivo va verificato.`,
              feedback: t`Il confronto misura una differenza tra autorizzazione e pagamento. Non ne identifica la causa.`
            },
            {
              id: "b",
              label: t`Sono stati certamente rubati o sprecati.`,
              feedback: t`Il divario da solo non prova né un furto né uno spreco. Servono informazioni su impegni, scadenze e stato del progetto.`
            },
            {
              id: "c",
              label: t`Sono sicuramente un risparmio definitivo.`,
              feedback: t`Un pagamento può avvenire più tardi. Per chiamarlo risparmio devi sapere che la spesa non sarà più necessaria.`
            }
          ],
          supportedChoice: "a",
          reasoning: t`Autorizzare permette una spesa; pagare registra l’uscita di denaro. La distanza fra i due importi è una domanda da indagare, non una spiegazione già pronta.`
        },
        application: {
          id: "execution-residuals",
          scenario: t`Un prospetto riporta 60 autorizzati nell’anno e 80 pagati: 50 per impegni dell’anno, 30 per impegni precedenti.`,
          assumption: example,
          prompt: t`Basta il confronto 80 contro 60 per dire che il limite dell’anno è stato superato?`,
          choices: [
            {
              id: "a",
              label: t`Sì, perché 80 è maggiore di 60.`,
              feedback: t`Il totale 80 include 30 riferiti a impegni precedenti. Lo stai confrontando con un’autorizzazione di un solo anno.`
            },
            {
              id: "b",
              label: t`No: prima devo separare i pagamenti per anno di impegno.`,
              feedback: t`Hai riconosciuto che il totale di cassa mescola periodi diversi. Questo confronto non dimostra da solo uno sforamento.`
            },
            {
              id: "c",
              label: t`No, perché i 30 precedenti non sono veri pagamenti.`,
              feedback: t`Anche i pagamenti su impegni precedenti fanno uscire denaro. Vanno distinti, non cancellati.`
            }
          ],
          supportedChoice: "b",
          reasoning: t`I pagamenti sui residui riguardano impegni di anni precedenti. Per leggere un divario controlla sempre competenza, cassa e periodo; per valutarne la regolarità occorrono i conti pertinenti.`
        },
        rule: t`Prima di sottrarre due importi, verifica che misurino la stessa fase della spesa e lo stesso periodo.`,
        recall: t`Quali informazioni chiederesti prima di commentare «stanziati 100, spesi solo 60»?`
      };
    case "debito-pubblico":
      return {
        objective: t`Leggere un titolo sul debito distinguendo importo, rapporto con il PIL e costo degli interessi.`,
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
      return {
        objective: t`Capire quali variabili cambiano l’equilibrio tra contributi e pensioni, senza scambiare un esempio per una previsione personale.`,
        context: t`«Quando toccherà a me, ci saranno ancora i soldi?» I dati di oggi descrivono spesa e beneficiari. Per parlare di domani bisogna rendere esplicite le ipotesi.`,
        prediction: {
          id: "pensions-contributors",
          scenario: t`In un sistema semplificato, 10 persone versano 10 ciascuna e 5 pensionati ricevono 20 ciascuno. Poi chi versa scende a 8; tutto il resto rimane uguale.`,
          assumption: t`Modello didattico inventato: i contributi dell’anno finanziano le prestazioni dell’anno, senza altre entrate. Non riproduce l’intero sistema italiano.`,
          prompt: t`Che cosa cambia nel conto annuale?`,
          choices: [
            {
              id: "a",
              label: t`Entrano 80, escono 100: occorre coprire una differenza di 20.`,
              feedback: t`Hai tenuto ferme le ipotesi: diminuiscono i contributi totali, mentre le prestazioni restano 100.`
            },
            {
              id: "b",
              label: t`È dimostrato che nessuno riceverà più una pensione.`,
              feedback: t`Hai trasformato uno squilibrio del modello in una previsione assoluta. Il conto non decide quali risposte verranno adottate.`
            },
            {
              id: "c",
              label: t`Non cambia nulla: ogni pensionato ha già versato in passato.`,
              feedback: t`In questo modello contano le entrate dell’anno. I versamenti passati non aggiungono automaticamente denaro al conto attuale.`
            }
          ],
          supportedChoice: "a",
          reasoning: t`Meno persone che versano possono creare pressione sul conto, a parità di contributo e prestazioni. Cambiare occupazione, contributi, prestazioni o altre entrate cambia il risultato: il modello non sceglie la soluzione politica.`
        },
        application: {
          id: "pensions-offset",
          scenario: t`Ora confronta due anni: prima 10 persone versavano 10 ciascuna e 5 pensionati ricevevano 20; dopo, le stesse 10 persone versano 12 ciascuna e i pensionati diventano 6, sempre con 20 ciascuno.`,
          assumption: t`Stesso modello didattico, senza altre entrate o uscite. Gli importi sono inventati e non rappresentano aliquote contributive.`,
          prompt: t`L’aumento dei pensionati produce necessariamente un disavanzo?`,
          choices: [
            {
              id: "a",
              label: t`Sì: se aumentano i pensionati, il conto peggiora sempre.`,
              feedback: t`Hai considerato solo chi riceve. Qui crescono anche i contributi versati da ogni persona.`
            },
            {
              id: "b",
              label: t`No: in questo caso entrate e uscite passano entrambe da 100 a 120.`,
              feedback: t`Hai confrontato i due lati del conto: 10 × 12 e 6 × 20 danno entrambi 120.`
            },
            {
              id: "c",
              label: t`No: questo dimostra che le pensioni italiane sono garantite per sempre.`,
              feedback: t`Il pareggio di un caso inventato non verifica le ipotesi sul futuro italiano né l’importo della tua pensione.`
            }
          ],
          supportedChoice: "b",
          reasoning: t`Il numero di pensionati da solo non determina il risultato. Per una previsione servono ipotesi su lavoro, contributi, demografia, regole e altre entrate. Inoltre, i dati sulle entrate dell’intera protezione sociale mostrati nella pillola non sono un bilancio delle sole pensioni.`
        },
        rule: t`Una previsione pensionistica deve mostrare le ipotesi su entrate e prestazioni, non soltanto il numero di anziani.`,
        recall: t`Quale informazione cercheresti accanto a «ci saranno meno lavoratori per pensionato»?`
      };
    case "regioni":
      return {
        objective: t`Interpretare un saldo territoriale senza trasformarlo in un giudizio automatico sugli abitanti o sul governo regionale.`,
        context: t`«La mia regione mantiene le altre?» Prima di attribuire meriti e colpe bisogna capire quali entrate e spese sono state localizzate.`,
        prediction: {
          id: "regions-balance",
          scenario: t`In un territorio sono attribuite entrate pubbliche per 120 e spese pubbliche per 100. Il saldo è definito come entrate meno spese.`,
          assumption: example,
          prompt: t`Che cosa dimostra il saldo +20?`,
          choices: [
            {
              id: "a",
              label: t`Che ogni abitante versa 20 più di quanto riceve.`,
              feedback: t`Stai distribuendo un totale allo stesso modo su tutti. Non conosci i versamenti e i servizi ricevuti da ogni persona.`
            },
            {
              id: "b",
              label: t`Che il governo regionale ha risparmiato 20.`,
              feedback: t`Il perimetro include amministrazioni diverse. Non coincide con il bilancio del governo regionale.`
            },
            {
              id: "c",
              label: t`Che, nel perimetro osservato, le entrate attribuite superano le spese di 20.`,
              feedback: t`Questa è la conclusione che segue dalla definizione del saldo, senza aggiungere giudizi che il conto non misura.`
            }
          ],
          supportedChoice: "c",
          reasoning: t`Il saldo descrive flussi attribuiti a un territorio. Non indica da solo chi beneficia dei servizi, perché nasce la differenza o se una spesa è efficiente.`
        },
        application: {
          id: "regions-population",
          scenario: t`Due territori hanno entrambi un saldo di +100 milioni. A ha un milione di abitanti; B ne ha due milioni.`,
          assumption: example,
          prompt: t`Qual è il confronto medio per abitante?`,
          choices: [
            {
              id: "a",
              label: t`A: 100 euro; B: 50 euro. Non sono conti personali.`,
              feedback: t`Hai diviso ogni saldo per la popolazione del suo territorio e mantenuto il significato di media.`
            },
            {
              id: "b",
              label: t`Sono uguali anche per abitante, perché il saldo totale è uguale.`,
              feedback: t`Stai ignorando che lo stesso totale viene diviso tra popolazioni di dimensioni diverse.`
            },
            {
              id: "c",
              label: t`Ogni abitante di A ha pagato personalmente 100 euro in più.`,
              feedback: t`Il valore medio per abitante non ricostruisce la posizione fiscale di ciascuno.`
            }
          ],
          supportedChoice: "a",
          reasoning: t`Il totale risponde a una domanda sulle dimensioni dei flussi; il valore per abitante a una domanda diversa. Nessuno dei due, da solo, misura il merito degli abitanti.`
        },
        rule: t`Controlla il perimetro delle amministrazioni, il segno del saldo e il numero di abitanti prima del confronto.`,
        recall: t`Perché la spesa in una regione non è tutta spesa decisa dalla Regione?`
      };
    case "europa":
      return {
        objective: t`Scegliere un confronto europeo adatto alla domanda e distinguere la spesa dai risultati dei servizi.`,
        context: t`«All’estero pagano meno e funziona tutto meglio?» Servono confronti su risorse, bisogni e risultati: una classifica della sola spesa non risponde a tutto.`,
        prediction: {
          id: "europe-denominator",
          scenario: t`Il paese A spende il 10% del PIL in sanità e ha un PIL per abitante di 20.000 euro. B spende l’8% e ha un PIL per abitante di 40.000 euro.`,
          assumption: t`Esempio inventato: stesso anno, perimetro e valuta. Gli euro non sono corretti per le differenze dei prezzi.`,
          prompt: t`Chi spende di più per abitante?`,
          choices: [
            {
              id: "a",
              label: t`A, perché 10% è maggiore di 8%.`,
              feedback: t`Le percentuali si applicano a basi diverse. Un rapporto più alto può corrispondere a meno euro per abitante.`
            },
            {
              id: "b",
              label: t`B: 3.200 euro contro 2.000 di A.`,
              feedback: t`Hai applicato ogni quota al rispettivo PIL per abitante: 0,08 × 40.000 e 0,10 × 20.000.`
            },
            {
              id: "c",
              label: t`Sono uguali: una percentuale corregge tutte le differenze.`,
              feedback: t`La quota sul PIL corregge per la dimensione dell’economia, non rende uguali gli importi per abitante.`
            }
          ],
          supportedChoice: "b",
          reasoning: t`La quota sul PIL misura il peso nell’economia. Gli euro per abitante misurano una spesa media. Per confrontare cosa si può acquistare occorre considerare anche i prezzi.`
        },
        application: {
          id: "europe-outcomes",
          scenario: t`Un terzo paese aumenta la spesa sanitaria per abitante del 5%. Un titolo conclude: «Gli ospedali ora funzionano meglio».`,
          assumption: scenario,
          prompt: t`Quale verifica risponde davvero a quel titolo?`,
          choices: [
            {
              id: "a",
              label: t`Basta verificare che siano aumentati gli euro.`,
              feedback: t`Gli euro misurano risorse spese. Da soli non mostrano se sono cambiati accesso, tempi o risultati delle cure.`
            },
            {
              id: "b",
              label: t`Il titolo è certamente falso: più spesa significa sprechi.`,
              feedback: t`Anche questa conclusione attribuisce un risultato senza misurarlo. Il solo aumento non dimostra né miglioramento né spreco.`
            },
            {
              id: "c",
              label: t`Confrontare anche attese, accesso ed esiti delle cure, tenendo conto di prezzi e bisogni.`,
              feedback: t`Stai cercando misure del funzionamento del servizio e le condizioni che rendono il confronto interpretabile.`
            }
          ],
          supportedChoice: "c",
          reasoning: t`Questa pagina confronta la spesa pubblica, non contiene una graduatoria della qualità dei servizi. La domanda «chi fa meglio?» richiede indicatori di risultato e contesti confrontabili.`
        },
        rule: t`Scegli prima la domanda: peso economico, risorse per abitante o risultati. Poi scegli l’indicatore.`,
        recall: t`Un paese può spendere meno in percentuale del PIL ma più euro per abitante? Spiega come.`
      };
    case "lavoro":
      return {
        objective: t`Capire perché un dato sul lavoro può migliorare senza dimostrare che tutti lavorino meglio o che il merito sia di una sola politica.`,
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
      return {
        objective: t`Distinguere quanto cresce un’economia dalla sua dimensione e dal benessere delle singole persone.`,
        context: t`«L’Italia cresce, ma io sono più povero: come è possibile?» Il PIL descrive la produzione complessiva; una media nazionale non racconta ogni esperienza.`,
        prediction: {
          id: "growth-base",
          scenario: t`Due economie partono da un indice 100. A arriva a 120 e B a 110. Non conosci il loro PIL in euro alla partenza.`,
          assumption: t`Indici didattici inventati, con lo stesso periodo di riferimento e la stessa definizione.`,
          prompt: t`Quale conclusione puoi trarre?`,
          choices: [
            {
              id: "a",
              label: t`A produce sicuramente più euro di B.`,
              feedback: t`L’indice ha azzerato la differenza di dimensione iniziale. Non conosci i livelli in euro.`
            },
            {
              id: "b",
              label: t`Ogni persona di A è più ricca di ogni persona di B.`,
              feedback: t`Stai passando da produzione aggregata e variazioni relative a patrimoni individuali, che questi indici non misurano.`
            },
            {
              id: "c",
              label: t`A è cresciuta del 20% rispetto alla base; B del 10%.`,
              feedback: t`Con la base 100, i livelli 120 e 110 descrivono queste variazioni rispetto al riferimento.`
            }
          ],
          supportedChoice: "c",
          reasoning: t`Un indice confronta percorsi rispetto a una base. Per confrontare le dimensioni servono i livelli; per le condizioni delle persone servono altri dati, inclusa la distribuzione.`
        },
        application: {
          id: "growth-recovery",
          scenario: t`Una produzione di 100 scende del 10%, fino a 90. L’anno seguente cresce del 10% rispetto a 90.`,
          assumption: example,
          prompt: t`È tornata al punto di partenza?`,
          choices: [
            { id: "a", label: t`Sì, perché −10% e +10% si annullano.`, feedback: t`Le due percentuali si applicano a basi diverse: prima 100, poi 90.` },
            { id: "b", label: t`No: arriva a 99.`, feedback: t`Il 10% di 90 è 9. Dopo la ripresa il livello è 99, ancora sotto 100.` },
            {
              id: "c",
              label: t`No: resta a 90 perché la perdita è definitiva.`,
              feedback: t`La crescita successiva aggiunge produzione: 90 più 9. Una perdita può essere recuperata, ma qui non interamente.`
            }
          ],
          supportedChoice: "b",
          reasoning: t`Ogni variazione percentuale ha una base. Sommare tassi di periodi successivi può nascondere che il livello non ha ancora recuperato la perdita.`
        },
        rule: t`Accanto a una percentuale cerca sempre «rispetto a quando» e controlla il livello raggiunto.`,
        recall: t`Perché una crescita del 10% non recupera esattamente una caduta del 10%?`
      };
    case "pressione-fiscale":
      return {
        objective: t`Distinguere la pressione fiscale nazionale dalla tua aliquota e da un aumento deciso per legge.`,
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
      return {
        objective: t`Usare la ricevuta delle tasse per capire le proporzioni del bilancio, senza scambiarla per la destinazione reale della tua IRPEF.`,
        context: t`«Con le mie tasse che cosa sto pagando?» Una ripartizione aiuta a capire le dimensioni della spesa, ma non segue il percorso del singolo euro.`,
        prediction: {
          id: "taxes-receipt",
          scenario: t`Una ricevuta illustrativa ripartisce 100 euro secondo un bilancio: 70 alle spese correnti senza interessi, 10 agli interessi e 20 al conto capitale.`,
          assumption: example,
          prompt: t`Che cosa significano i 10 euro degli interessi?`,
          choices: [
            {
              id: "a",
              label: t`Che il mio pagamento ha finanziato esattamente 10 euro di interessi.`,
              feedback: t`La ricevuta applica una proporzione. Non traccia il tuo pagamento nei flussi reali dello Stato.`
            },
            {
              id: "b",
              label: t`Che gli interessi sono il 10% del bilancio usato nell’esempio.`,
              feedback: t`Questa è la relazione che la ricevuta rende leggibile: 10 su 100, nel perimetro scelto.`
            },
            {
              id: "c",
              label: t`Che la mia aliquota IRPEF è il 10%.`,
              feedback: t`La quota di una spesa nel bilancio non è l’aliquota applicata al tuo reddito.`
            }
          ],
          supportedChoice: "b",
          reasoning: t`La ricevuta è una lente sulle proporzioni. Una stima dell’imposta personale richiede altre informazioni; il tracciamento del singolo pagamento non deriva da queste quote.`
        },
        application: {
          id: "taxes-scale",
          scenario: t`Con le stesse quote, cambi l’importo illustrativo da 100 a 1.000 euro.`,
          assumption: example,
          prompt: t`Che cosa cambia nella quota degli interessi?`,
          choices: [
            {
              id: "a",
              label: t`Diventa 100 euro, ma resta il 10% dell’importo.`,
              feedback: t`L’importo è moltiplicato per dieci, quindi anche gli euro attribuiti a ogni voce. La proporzione resta uguale.`
            },
            {
              id: "b",
              label: t`Diventa il 100%: dieci volte il 10%.`,
              feedback: t`Hai moltiplicato anche la quota, ma qui cambia solo l’importo di partenza. Gli interessi sono 100 su 1.000.`
            },
            {
              id: "c",
              label: t`Prova che lo Stato ha pagato 90 euro di interessi in più.`,
              feedback: t`Hai cambiato un input dell’esempio, non i pagamenti effettivi dello Stato.`
            }
          ],
          supportedChoice: "a",
          reasoning: t`Un simulatore può cambiare la rappresentazione senza cambiare il fenomeno osservato. Qui le proporzioni derivano dalle spese autorizzate del bilancio dello Stato, non dai pagamenti effettivi.`
        },
        rule: t`Distingui sempre l’importo che inserisci, la quota applicata e il dato pubblico da cui quella quota deriva.`,
        recall: t`Che cosa risponderesti a chi legge la ricevuta come prova della destinazione della propria IRPEF?`
      };
    case "redditi":
      return {
        objective: t`Confrontare il tuo reddito con una distribuzione senza inventare una posizione precisa che le classi non consentono di conoscere.`,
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
      return {
        objective: t`Capire come la ricchezza media possa salire senza che la famiglia al centro della distribuzione diventi più ricca.`,
        context: t`«Se gli italiani sono così ricchi, perché io non me ne accorgo?» Un totale elevato può essere distribuito in modi molto diversi.`,
        prediction: {
          id: "wealth-average",
          scenario: t`Cinque famiglie possiedono 10, 20, 30, 40 e 400. La più ricca passa da 400 a 900; le altre restano ferme.`,
          assumption: t`Patrimoni netti inventati, espressi nella stessa unità e senza debiti aggiuntivi.`,
          prompt: t`Che cosa succede alla media (totale diviso famiglie) e alla mediana (valore della famiglia a metà)?`,
          choices: [
            {
              id: "a",
              label: t`La media sale da 100 a 200; la mediana resta 30.`,
              feedback: t`Il totale passa da 500 a 1.000, diviso per cinque famiglie. La terza famiglia nell’ordine continua ad avere 30.`
            },
            {
              id: "b",
              label: t`Tutte le famiglie sono diventate due volte più ricche.`,
              feedback: t`È raddoppiata la media, ma quattro patrimoni su cinque sono rimasti uguali.`
            },
            {
              id: "c",
              label: t`Anche la mediana sale a 200.`,
              feedback: t`La mediana è il valore della famiglia al centro dell’ordinamento, non il totale diviso per il numero di famiglie.`
            }
          ],
          supportedChoice: "a",
          reasoning: t`La media divide il patrimonio totale per le famiglie. La mediana guarda il valore a metà. La crescita concentrata in alto può spostare molto la prima e lasciare ferma la seconda.`
        },
        application: {
          id: "wealth-net",
          scenario: t`Tre famiglie: Anna ha una casa da 300.000 euro e un mutuo residuo di 250.000; Bruno ha 100.000 euro senza debiti; Carla ha 600.000 euro senza debiti. Non ci sono altri beni o debiti.`,
          assumption: example,
          prompt: t`Qual è il patrimonio netto della famiglia al centro dell’ordinamento?`,
          choices: [
            {
              id: "a",
              label: t`300.000 euro: il valore intermedio dei beni.`,
              feedback: t`Hai ordinato i beni senza sottrarre il mutuo. Il patrimonio netto di Anna è 50.000 euro.`
            },
            {
              id: "b",
              label: t`250.000 euro: il totale netto diviso per tre.`,
              feedback: t`Questo calcolo dà la media. La famiglia al centro si trova ordinando i tre patrimoni netti.`
            },
            {
              id: "c",
              label: t`100.000 euro: il patrimonio di Bruno.`,
              feedback: t`I patrimoni netti ordinati sono 50.000, 100.000 e 600.000 euro. Bruno si trova al centro.`
            }
          ],
          supportedChoice: "c",
          reasoning: t`Prima sottrai i debiti, poi ordina le famiglie. La mediana è 100.000 euro; la media è 250.000. Il patrimonio non è reddito mensile né denaro tutto immediatamente spendibile.`
        },
        rule: t`Per capire «quanto siamo ricchi», cerca patrimonio netto, mediana e quote dei gruppi insieme alla media.`,
        recall: t`Come può raddoppiare la ricchezza media lasciando invariata quella di quasi tutte le famiglie?`
      };
    case "catalogo":
      return {
        objective: t`Verificare se un numero sostiene davvero un’affermazione, anche quando proviene da una fonte ufficiale.`,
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
