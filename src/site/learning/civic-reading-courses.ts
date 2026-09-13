import type {
  AnalysesSnapshot,
  CatalogSnapshot,
  ComeVaSnapshot,
  IncomeSnapshot,
  StateAccountSnapshot,
  TerritorialAccountsSnapshot,
  WealthSnapshot
} from "../types.ts";
import type { CourseCopy, LearningCourse } from "./types.ts";
import { must } from "../errors.ts";
import { createAccountsCourse, createExecutionCourse } from "./state-courses.ts";
import { createIncomeCourse, createTaxesCourse, createWealthCourse } from "./household-courses.ts";
import { createLabourCourse, createTaxBurdenCourse } from "./indicator-courses.ts";
import { createRegionsCourse } from "./comparison-courses.ts";
import { createSourcesCourse } from "./source-courses.ts";
import { documentSource, mechanismSection, researchCourse, sourcedSections } from "./research-courses.ts";

export function createBudgetChoicesCourse(data: StateAccountSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const base = createAccountsCourse(data, copy);
  const [first, ...rest] = sourcedSections(base);
  return researchCourse(
    "conti",
    [
      {
        ...must(first, "budget opening"),
        question: t`Non ci sono soldi o sono già destinati ad altro?`,
        frames: must(first, "budget opening").frames.map(frame => ({
          ...frame,
          answer: t`«Non ci sono soldi» può indicare risorse già impegnate, un limite al nuovo deficit o una scelta sulle priorità. Il punto di partenza è questo: ${frame.answer}`
        })),
        explanation: [
          t`Il bilancio non è una cassa vuota o piena che risponde a ogni richiesta. Nuovi interventi possono richiedere nuove entrate, minori spese altrove o più debito. Il costo va indicato anche negli anni successivi.`,
          t`Questi numeri sono autorizzazioni del bilancio dello Stato: non tutte le amministrazioni pubbliche e non denaro già pagato. Un servizio locale può avere un vincolo diverso da quello nazionale.`
        ]
      },
      ...rest,
      mechanismSection(
        {
          id: "copertura",
          label: t`La scelta che manca nell’annuncio`,
          question: t`Che cosa dovrei chiedere a chi promette una nuova spesa?`,
          source: base.source,
          answer: t`Quanto costa, per quanto tempo, da dove arrivano le risorse e chi rinuncia a qualcosa. Una copertura una tantum e una spesa permanente non hanno lo stesso calendario.`,
          explanation: [
            t`Ridurre sprechi è un obiettivo; per usarlo come copertura bisogna indicare voci e somme recuperabili. Anche un investimento con benefici futuri richiede finanziamento nel frattempo. I benefici attesi vanno tenuti distinti dalle entrate già disponibili.`
          ],
          concepts: [
            { label: t`Importo e durata`, detail: t`Una spesa annuale va finanziata ogni anno, non solo quando viene annunciata.` },
            { label: t`Copertura`, detail: t`Entrate aggiuntive, risparmi individuati o nuovo debito: il costo cambia posto, non scompare.` },
            { label: t`Alternativa sacrificata`, detail: t`Che cosa si potrebbe fare con le stesse risorse e chi ne risentirebbe?` }
          ],
          takeaway: t`Un vincolo restringe le opzioni. Non stabilisce da solo quale priorità sia giusta.`
        },
        copy
      ),
      mechanismSection(
        {
          id: "tempo",
          label: t`Il tempo dei soldi`,
          question: t`Se un fondo esiste, perché il servizio non parte?`,
          source: base.source,
          answer: t`Autorizzare una spesa, assumere un impegno, pagare e ottenere un risultato sono passaggi diversi. Può mancare una condizione operativa anche quando esiste uno stanziamento.`,
          explanation: [
            t`Per verificare un caso servono l’atto, il soggetto che deve attuarlo, le scadenze e lo stato di avanzamento. Dal totale nazionale non si può dedurre che una specifica opera sia pronta o che la differenza sia denaro sparito.`
          ],
          concepts: [
            { label: t`Decisione`, detail: t`L’atto autorizza risorse per un obiettivo.` },
            { label: t`Attuazione`, detail: t`Servono procedure, competenze e soggetti responsabili.` },
            { label: t`Risultato`, detail: t`Il servizio deve essere effettivamente disponibile e utilizzabile.` }
          ],
          takeaway: t`Cerca in quale passaggio si è fermato il caso, prima di attribuire tutta la differenza a sprechi o tagli.`
        },
        copy
      )
    ],
    copy
  );
}

export function createPromiseCheckingCourse(data: AnalysesSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const base = createExecutionCourse(data, copy);
  const steps = sourcedSections(base);
  const first = must(steps[0], "execution opening");
  return researchCourse(
    "previsto-e-speso",
    [
      {
        ...first,
        question: t`L’annuncio è già un pagamento?`,
        frames: first.frames.map(frame => ({
          ...frame,
          answer: t`Non basta un annuncio o uno stanziamento per dire che i soldi siano arrivati. ${frame.answer} Per verificare una promessa specifica occorre seguirne anche l’attuazione.`
        })),
        explanation: [
          t`Una promessa verificabile contiene un destinatario, un risultato e una scadenza. «Miliardi per la sanità» non dice ancora quale servizio riceverà una persona, quando o attraverso quale amministrazione.`
        ]
      },
      ...steps.slice(1),
      mechanismSection(
        {
          id: "verifica",
          label: t`Seguire una promessa concreta`,
          question: t`Come controllo senza leggere tutto il bilancio?`,
          source: base.source,
          answer: t`Riduci la promessa a una catena controllabile: atto, risorse, responsabile, pagamento e risultato. Ogni passaggio richiede una prova diversa.`,
          explanation: [
            t`Se viene annunciata l’apertura di un ambulatorio, il bilancio può confermare lo stanziamento; un atto di attuazione indica il soggetto incaricato; i pagamenti documentano un’uscita; orari e prestazioni effettivamente prenotabili documentano il servizio. Questi ultimi elementi non si trovano nel solo totale del bilancio.`
          ],
          concepts: [
            { label: t`La promessa precisa`, detail: t`Quale servizio, per quali persone, entro quale data?` },
            { label: t`L’atto e chi lo attua`, detail: t`Cerca il provvedimento ufficiale, le risorse assegnate e l’amministrazione responsabile.` },
            { label: t`Il risultato osservabile`, detail: t`Cerca ciò che è cambiato per i destinatari, oltre ai soldi trasferiti.` }
          ],
          takeaway: t`Puoi confermare che una somma è stata pagata e non sapere ancora se la promessa sul servizio sia stata mantenuta.`
        },
        copy
      ),
      mechanismSection(
        {
          id: "giudizio",
          label: t`Una conclusione proporzionata alla prova`,
          question: t`Quando posso dire che una promessa non è stata mantenuta?`,
          source: base.source,
          answer: t`Quando hai definito la promessa e confrontato il risultato con la sua scadenza. Se manca un dato, la conclusione corretta può essere «non verificabile con questa fonte».`,
          explanation: [
            t`Un ritardo documentato, un pagamento assente e un servizio diverso da quello promesso sono problemi distinti. Possono avere responsabilità diverse. Chiedere conto di un risultato non richiede fingere di conoscere la causa prima della verifica.`
          ],
          concepts: [
            { label: t`Fatto verificato`, detail: t`Il documento mostra una fase precisa, per un importo e un periodo.` },
            { label: t`Informazione mancante`, detail: t`Nomina l’atto o il dato che permetterebbe di sciogliere il dubbio.` },
            { label: t`Giudizio politico`, detail: t`Puoi valutare priorità e tempi, distinguendo il giudizio dai fatti accertati.` }
          ],
          takeaway: t`«Non ho trovato la prova» non equivale a «è sicuramente successo il contrario».`
        },
        copy
      )
    ],
    copy
  );
}

export function createGovernmentAttributionCourse(data: ComeVaSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const base = createLabourCourse(data, copy);
  const steps = sourcedSections(base);
  const first = must(steps[0], "employment opening");
  return researchCourse(
    "lavoro",
    [
      {
        ...first,
        question: t`Che cosa è successo e che cosa lo ha causato?`,
        frames: first.frames.map(frame => ({
          ...frame,
          answer: t`La serie può verificare quante persone lavorano: ${frame.answer} Non basta a dimostrare quanto dipenda dal governo in carica.`
        })),
        explanation: [
          t`«Gli occupati sono aumentati» e «questa misura ha creato quell’aumento» sono affermazioni diverse. La prima richiede dati confrontabili; la seconda richiede una valutazione della misura. Lo stesso criterio vale per un peggioramento.`,
          t`Un andamento può essere iniziato prima del governo, dipendere da fattori internazionali o riguardare persone non interessate dalla misura. Le fasce dei governi nel grafico sono contesto cronologico, non una stima degli effetti.`
        ]
      },
      mechanismSection(
        {
          id: "causa",
          label: t`La prova che manca`,
          question: t`Che cosa dovrebbe esserci oltre a un grafico che sale?`,
          source: base.source,
          answer: t`Una spiegazione verificabile del collegamento: quando è entrata in vigore la misura, chi ne è stato interessato e che cosa sarebbe plausibilmente successo senza.`,
          explanation: [
            t`Confrontare prima e dopo è utile per descrivere. Per attribuire una causa bisogna affrontare anche altri cambiamenti avvenuti nello stesso periodo. Un paese di confronto aiuta a porre domande, ma non diventa automaticamente un gruppo di controllo equivalente.`
          ],
          concepts: [
            { label: t`Prima della misura`, detail: t`L’andamento era già in corso? Quando è iniziata davvero l’attuazione?` },
            { label: t`Persone coinvolte`, detail: t`Il cambiamento riguarda i destinatari o soprattutto gruppi che la misura non tocca?` },
            {
              label: t`Un confronto plausibile`,
              detail: t`Uno studio esplicita come stima ciò che sarebbe accaduto senza l’intervento e i limiti di quella stima.`
            }
          ],
          takeaway: t`Una correlazione temporale può suggerire una domanda. Non risponde da sola alla domanda causale.`
        },
        copy
      ),
      ...steps.slice(1),
      mechanismSection(
        {
          id: "responsabilita",
          label: t`Giudicare senza prendere in prestito una conclusione`,
          question: t`Se la causa è incerta, non possiamo giudicare nessuno?`,
          source: base.source,
          answer: t`Possiamo chiedere conto di scelte, attuazione e risultati promessi. Dobbiamo solo distinguere ciò che osserviamo dalla quota di effetto che riusciamo a dimostrare.`,
          explanation: [
            t`Puoi ritenere una priorità sbagliata anche senza stimarne un effetto numerico. Puoi anche riconoscere un miglioramento reale senza attribuirlo tutto a un esecutivo. L’incertezza è sulla spiegazione, non necessariamente sull’esistenza del risultato.`
          ],
          concepts: [
            { label: t`Il fatto`, detail: t`Il dato mostra un cambiamento con definizione e periodo chiari.` },
            { label: t`La spiegazione`, detail: t`Le prove possono sostenere una parte del collegamento o lasciare aperte alternative.` },
            { label: t`Il tuo criterio`, detail: t`Dichiara quale obiettivo o priorità usi per formulare il giudizio.` }
          ],
          takeaway: t`Non serve sospendere ogni giudizio. Serve sapere quale parte è un fatto, quale un’inferenza e quale una scelta di valore.`
        },
        copy
      )
    ],
    copy
  );
}

export function createInstitutionalResponsibilityCourse(data: TerritorialAccountsSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const base = createRegionsCourse(data, copy);
  const constitution = documentSource(
    "Senato della Repubblica · Costituzione, art. 117",
    "https://www.senato.it/istituzione/la-costituzione/parte-ii/titolo-v/articolo-117",
    t`La Costituzione distingue competenze esclusive dello Stato e materie concorrenti, fra cui la tutela della salute. La ripartizione va applicata al concreto provvedimento.`
  );
  const health = documentSource(
    "Ministero della Salute · Livelli essenziali di assistenza",
    "https://www.salute.gov.it/new/it/ministero/la-globalita-della-copertura-assistenziale-i-livelli-essenziali-di-assistenza-e/",
    t`I LEA sono definiti a livello nazionale con il coinvolgimento delle Regioni. Il finanziamento e l’organizzazione del servizio non sono la stessa funzione.`
  );
  const confidence = documentSource(
    "Senato della Repubblica · Costituzione, art. 94",
    "https://www.senato.it/istituzione/la-costituzione/parte-ii/titolo-iii/sezione-i/articolo-94",
    t`Il Governo deve avere la fiducia delle due Camere. Un voto contrario su una sua proposta non comporta automaticamente l’obbligo di dimissioni.`
  );
  const europe = documentSource(
    "Unione europea · TFUE, art. 168",
    "https://eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:12012E168",
    t`L’azione dell’Unione integra le politiche nazionali. Il trattato rispetta la responsabilità degli Stati membri per organizzazione e fornitura dei servizi sanitari.`
  );
  const administrative = must(
    sourcedSections(base).find(step => step.id === "amministrazioni"),
    "territorial administrations"
  );
  return researchCourse(
    "regioni",
    [
      mechanismSection(
        {
          id: "responsabili",
          label: t`Una decisione, più ruoli`,
          question: t`A chi devo chiedere conto di un servizio?`,
          source: constitution,
          answer: t`Dipende dalla decisione: stabilire una garanzia, finanziare un servizio e organizzarlo sono responsabilità diverse. «Lo Stato» non identifica sempre chi può risolvere il problema concreto.`,
          explanation: [
            t`La domanda utile non è soltanto chi compare in televisione, ma chi propone, approva, attua e controlla quell’atto. Per la salute, per esempio, il livello nazionale definisce garanzie comuni e le Regioni organizzano i servizi nel proprio territorio.`
          ],
          concepts: [
            { label: t`Chi stabilisce le regole`, detail: t`Individua la norma e il livello istituzionale competente.` },
            { label: t`Chi attua`, detail: t`Cerca l’amministrazione incaricata e le risorse assegnate.` },
            { label: t`Chi deve rispondere`, detail: t`Collega il problema a una decisione precisa, con scadenze e responsabilità verificabili.` }
          ],
          takeaway: t`La responsabilità politica conta. Per esercitarla serve anche distinguere chi poteva decidere che cosa.`
        },
        copy
      ),
      mechanismSection(
        {
          id: "sanita",
          label: t`Un caso concreto: una visita`,
          question: t`Chi decide che cosa deve garantire la sanità?`,
          source: health,
          answer: t`Le garanzie comuni sono definite nei livelli essenziali di assistenza; l’organizzazione del servizio passa attraverso Regioni e strutture sanitarie. Una difficoltà di prenotazione non identifica da sola quale livello abbia sbagliato.`,
          explanation: [
            t`Per ricostruire il caso, separa la prestazione prevista, le risorse disponibili e il percorso con cui viene erogata. ASL, ospedale e sistema di prenotazione sono più vicini all’attuazione; ciò non elimina gli effetti delle decisioni nazionali e regionali.`
          ],
          concepts: [
            { label: t`Garanzia comune`, detail: t`Quali prestazioni e condizioni rientrano nel servizio?` },
            { label: t`Organizzazione regionale`, detail: t`Come vengono programmati rete, risorse e accesso?` },
            { label: t`Erogazione`, detail: t`Quale struttura o sistema di prenotazione deve rendere disponibile la prestazione?` }
          ],
          takeaway: t`«La mia ASL» e «il governo» non sono risposte intercambiabili alla domanda su chi attua una decisione.`
        },
        copy
      ),
      { ...administrative, question: t`Tutto quello che si spende qui lo decide la Regione?` },
      mechanismSection(
        {
          id: "unione",
          label: t`Il ruolo dell’Europa`,
          question: t`E l’Europa può organizzare al posto nostro quel servizio?`,
          source: europe,
          answer: t`L’UE può integrare le politiche nazionali e finanziare interventi, ma questo non la rende il gestore delle prenotazioni o dell’intero servizio sanitario italiano.`,
          explanation: [
            t`L’articolo 168 distingue l’azione europea dalle responsabilità nazionali per organizzazione e fornitura dei servizi sanitari. Un progetto finanziato con risorse europee deve quindi avere anche soggetti e atti di attuazione nel paese.`
          ],
          concepts: [
            { label: t`Regole e obiettivi comuni`, detail: t`Leggi l’atto europeo pertinente, senza estenderlo a ogni decisione locale.` },
            { label: t`Finanziamento`, detail: t`Il nome del finanziatore non identifica automaticamente chi esegue il progetto.` },
            { label: t`Attuazione in Italia`, detail: t`Cerca il soggetto responsabile nel provvedimento nazionale o territoriale.` }
          ],
          takeaway: t`Chi finanzia, chi stabilisce una regola e chi eroga il servizio possono essere soggetti diversi.`
        },
        copy
      ),
      mechanismSection(
        {
          id: "fiducia",
          label: t`E chi controlla il governo?`,
          question: t`Perdere un voto fa cadere automaticamente il governo?`,
          source: confidence,
          answer: t`No. Una sconfitta politica, le dimissioni e la perdita della fiducia parlamentare sono fatti diversi. Il Governo deve avere la fiducia di entrambe le Camere.`,
          explanation: [
            t`L’articolo 94 precisa che un voto contrario su una proposta del Governo non comporta di per sé l’obbligo di dimissioni. In una notizia devi cercare quale voto si sia tenuto e quali atti formali siano seguiti. Chiedere politicamente le dimissioni è un giudizio distinto dall’affermare che siano automatiche.`
          ],
          concepts: [
            { label: t`Sconfitta politica`, detail: t`Può generare pressione, ma non descrive da sola il rapporto fiduciario.` },
            { label: t`Scelta di dimettersi`, detail: t`Richiede un atto, non una deduzione dal titolo di un commento.` },
            { label: t`Fiducia parlamentare`, detail: t`È il rapporto costituzionale da verificare quando si parla di permanenza del Governo.` }
          ],
          takeaway: t`Quando leggi «deve andarsene», distingui la regola giuridica dal giudizio su ciò che sarebbe opportuno.`
        },
        copy
      )
    ],
    copy,
    4
  );
}

export function createPayslipCourse(data: StateAccountSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const base = createTaxesCourse(data, copy);
  const source = documentSource(
    "INPS · Il lavoratore dipendente",
    "https://www.inps.it/it/it/dettaglio-approfondimento.schede-informative.49901.il-lavoratore-dipendente.html",
    t`La busta paga distingue rapporti con il datore di lavoro, imposte e contributi. È una guida alle voci, non un calcolo fiscale personale: aliquote, detrazioni e regole vanno verificate per anno e situazione.`
  );
  return researchCourse(
    "le-mie-tasse",
    [
      mechanismSection(
        {
          id: "busta-paga",
          label: t`Leggere ciò che viene trattenuto`,
          question: t`È tutto denaro che se ne va in tasse?`,
          source,
          answer: t`Una parte del lordo finanzia la previdenza e una parte paga le imposte. Nel netto possono entrare anche detrazioni, crediti, conguagli e altre voci. Il costo per il datore è ancora un’altra grandezza.`,
          explanation: [
            t`Il datore opera normalmente come sostituto d’imposta: trattiene e versa somme dovute dal lavoratore. Il contributo del datore non coincide con quello trattenuto al dipendente. Per confrontare un’offerta devi prima identificare quale importo viene promesso.`
          ],
          concepts: [
            { label: t`Lordo del lavoratore`, detail: t`Il compenso prima delle trattenute a suo carico, secondo le voci del contratto.` },
            {
              label: t`Contributi e imposte`,
              detail: t`Hanno finalità e basi di calcolo diverse. Cerca imponibile previdenziale, imponibile fiscale e trattenute.`
            },
            { label: t`Netto da pagare`, detail: t`L’importo risultante dopo trattenute e altre voci applicabili; può cambiare anche per un conguaglio.` }
          ],
          takeaway: t`Due percentuali sono confrontabili solo se sai a quale importo si applicano e quali voci comprendono.`
        },
        copy
      ),
      mechanismSection(
        {
          id: "offerta",
          label: t`Confrontare due offerte`,
          question: t`Più netto in un mese significa un’offerta migliore?`,
          source,
          answer: t`Un solo mese non basta: confronta la retribuzione annua lorda, le ore, le mensilità e le condizioni. Un rimborso o un conguaglio può alterare il netto di quel mese.`,
          explanation: [
            t`Prima di firmare, individua contratto collettivo, livello, orario e componenti fisse o variabili. La stessa cifra mensile con un diverso numero di mensilità non descrive lo stesso compenso annuo. Per una verifica individuale usa documenti aggiornati e la tua situazione fiscale.`
          ],
          concepts: [
            { label: t`Periodo e ore`, detail: t`Mese, anno e paga oraria rispondono a domande diverse.` },
            { label: t`Componenti`, detail: t`Distingui fisso, variabile, rimborsi e somme occasionali.` },
            {
              label: t`Documento valido`,
              detail: t`Controlla contratto applicato e anno delle regole, senza trasferire automaticamente un esempio al tuo caso.`
            }
          ],
          takeaway: t`La capacità utile è riconoscere le voci e trovare le regole valide, non memorizzare un’aliquota che può cambiare.`
        },
        copy
      ),
      ...sourcedSections(base)
    ],
    copy
  );
}

export function createTaxFairnessCourse(data: ComeVaSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const base = createTaxBurdenCourse(data, copy);
  const steps = sourcedSections(base);
  const first = must(steps[0], "tax opening");
  const gap = documentSource(
    "Camera dei deputati · Relazione MEF sull’evasione 2025",
    "https://temi.camera.it/temi/19_tl18_accertamento_e_riscossione.html",
    t`Il tax gap è una stima del gettito teorico non incassato. La relazione distingue imposte, anni e metodo. Non misura la probabilità che un singolo contribuente evada.`
  );
  return researchCourse(
    "pressione-fiscale",
    [
      {
        ...first,
        question: t`La pressione fiscale dice chi paga?`,
        frames: first.frames.map(frame => ({
          ...frame,
          answer: t`Il carico non è uguale per tutti, ma una media nazionale non identifica chi evade o chi sostiene più costo. ${frame.answer}`
        })),
        explanation: [
          t`L’IRPEF è solo una parte del prelievo: ci sono anche altre imposte, come quelle sui consumi, e contributi. Il fatto che una persona non versi una specifica imposta non significa che non contribuisca in nessun modo.`,
          t`Per confrontare dipendenti e autonomi non basta affiancare aliquote: imponibili, costi deducibili, contributi, tutele e regimi possono essere diversi. Il giudizio di equità resta legittimo, ma il confronto deve dichiarare queste condizioni.`
        ]
      },
      mechanismSection(
        {
          id: "trattenuta",
          label: t`Perché alcune entrate sono più visibili`,
          question: t`Perché chi ha una busta paga sente di non poter evitare?`,
          source: documentSource(
            "INPS · Il lavoratore dipendente",
            "https://www.inps.it/it/it/dettaglio-approfondimento.schede-informative.49901.il-lavoratore-dipendente.html",
            t`Il datore di lavoro opera normalmente come sostituto d’imposta, trattenendo e versando imposte e contributi dovuti dal dipendente.`
          ),
          answer: t`Per il dipendente le trattenute avvengono normalmente prima dell’accredito. Questa modalità di versamento è diversa da un’imposta da dichiarare e versare direttamente. Non dimostra che tutti gli altri evadano.`,
          explanation: [
            t`La sensazione di asimmetria ha un meccanismo riconoscibile. Per quantificarla servono dati sul prelievo e sulle mancate entrate, senza trasformare il reddito dichiarato di una categoria in una misura della sua evasione.`
          ],
          concepts: [
            { label: t`Chi deve l’imposta`, detail: t`È il contribuente individuato dalla regola.` },
            { label: t`Chi la versa materialmente`, detail: t`Può essere un sostituto che trattiene per conto del contribuente.` },
            {
              label: t`Chi sostiene il costo economico`,
              detail: t`Non coincide necessariamente con chi esegue il versamento: prezzi e redditi possono risentirne.`
            }
          ],
          takeaway: t`Metodo di riscossione, carico effettivo ed evasione sono tre domande da tenere distinte.`
        },
        copy
      ),
      mechanismSection(
        {
          id: "evasione",
          label: t`La prova sull’evasione`,
          question: t`Come distinguo un’ingiustizia da un confronto sbagliato?`,
          source: gap,
          answer: t`Un trattamento può essere previsto dalla legge e restare discutibile sul piano dell’equità. L’evasione riguarda invece obblighi non rispettati; si studia anche stimando il gettito mancante rispetto a quello teorico.`,
          explanation: [
            t`La relazione MEF sul tax gap confronta stime di obblighi e gettito, con ritardi e limiti di misura. Un’aliquota agevolata non è automaticamente evasione; un reddito dichiarato basso non ne è una prova individuale. Questa pagina non ricava una graduatoria di evasori dalle dichiarazioni.`
          ],
          concepts: [
            { label: t`Regola`, detail: t`Qual è il prelievo legalmente previsto per quella base?` },
            { label: t`Rispetto della regola`, detail: t`Quale evidenza misura il gettito mancante e con quale incertezza?` },
            { label: t`Equità della regola`, detail: t`Chi beneficia del trattamento e quali ragioni lo giustificano, secondo il tuo criterio?` }
          ],
          takeaway: t`Conoscere bene la regola non obbliga a considerarla giusta. Permette di criticare la cosa giusta.`
        },
        copy
      ),
      ...steps.slice(1)
    ],
    copy
  );
}

export function createWealthOpportunityCourse(data: WealthSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const base = createWealthCourse(data, copy);
  const steps = sourcedSections(base);
  const first = must(steps[0], "wealth opening");
  return researchCourse(
    "ricchezza",
    [
      {
        ...first,
        question: t`Quanto conta ciò che una famiglia possiede già?`,
        frames: first.frames.map(frame => ({
          ...frame,
          answer: t`Partire senza patrimonio può significare meno risorse e protezione da imprevisti. ${frame.answer} Queste quote non dicono da sole quanto derivi da eredità o quale sarà il tuo percorso.`
        })),
        explanation: [
          t`Una casa, un risparmio e un debito cambiano le possibilità di una famiglia anche a parità di stipendio. I cubetti rappresentano la quota di patrimonio netto posseduta dal gruppo, non il numero di persone.`,
          t`La concentrazione fotografata dalla fonte non misura la probabilità di recuperare il divario. Non conosciamo da queste tabelle quanti patrimoni derivino da eredità, risparmio o variazioni dei prezzi delle attività.`
        ]
      },
      ...steps.slice(1),
      mechanismSection(
        {
          id: "opportunita",
          label: t`Stesso stipendio, possibilità diverse`,
          question: t`Perché lavorare e possedere non sono intercambiabili?`,
          source: base.source,
          answer: t`Il reddito arriva durante un periodo; il patrimonio è ciò che possiedi meno ciò che devi in una data. Un patrimonio può fornire rendite o coprire imprevisti, ma non è tutto denaro disponibile subito.`,
          explanation: [
            t`Una famiglia con una casa e poca liquidità non ha necessariamente molto denaro per le spese del mese. Una famiglia con buon reddito e molti debiti può avere patrimonio netto basso. Per valutare le possibilità servono flussi, attività, debiti e tempi.`
          ],
          concepts: [
            { label: t`Entrate del periodo`, detail: t`Lavoro, pensioni e altri redditi alimentano le disponibilità correnti.` },
            { label: t`Patrimonio netto`, detail: t`Attività meno passività: è una consistenza, non uno stipendio.` },
            { label: t`Liquidità e protezione`, detail: t`Conta quali risorse siano utilizzabili e quali impegni abbiano una scadenza.` }
          ],
          takeaway: t`Il divario di partenza conta. Questa distribuzione non è una sentenza sul futuro di una singola persona.`
        },
        copy
      )
    ],
    copy
  );
}

export function createIncomeComparisonCourse(data: IncomeSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const base = createIncomeCourse(data, copy);
  const steps = sourcedSections(base);
  const first = must(steps[0], "income opening");
  return researchCourse(
    "redditi",
    [
      {
        ...first,
        question: t`Sto confrontando il mio netto con il reddito dichiarato degli altri?`,
        frames: first.frames.map(frame => ({
          ...frame,
          answer: t`Le impressioni non bastano, e questo dataset non è una classifica degli stipendi netti. ${frame.answer} Prima di collocarti devi usare la stessa definizione di reddito.`
        })),
        explanation: [
          t`Una cifra mensile netta e un reddito annuo dichiarato non sono confrontabili direttamente. Le dichiarazioni comprendono fonti di reddito diverse dal lavoro; i contribuenti non sono tutti i residenti.`,
          t`Il confronto del portale usa classi ufficiali: se sei dentro una fascia può collocarti in un intervallo, non assegnarti un percentile esatto inventando come siano distribuiti i redditi al suo interno.`
        ]
      },
      ...steps.slice(1),
      mechanismSection(
        {
          id: "confronto-giusto",
          label: t`Preparare un confronto utile`,
          question: t`Quali tre cose devo controllare prima di dire «guadagno poco»?`,
          source: base.source,
          answer: t`Che cosa viene misurato, quali persone sono confrontate e quale periodo si usa. Il reddito non descrive da solo patrimonio, ore lavorate e costo della vita.`,
          explanation: [
            t`Un confronto coerente può aiutarti a descrivere la posizione, ma non stabilisce automaticamente se una retribuzione sia adeguata al lavoro svolto. Per quella domanda servono anche mansione, ore e contratto.`
          ],
          concepts: [
            { label: t`Misura`, detail: t`Netto, lordo e reddito dichiarato includono voci diverse.` },
            { label: t`Popolazione`, detail: t`Lavoratori, contribuenti, famiglie e residenti non sono lo stesso gruppo.` },
            { label: t`Periodo`, detail: t`Allinea anno e durata; controlla anche quanto è cambiato il costo della vita.` }
          ],
          takeaway: t`Una posizione nel reddito dichiarato non è una misura completa del benessere e non sostituisce un confronto fra lavori.`
        },
        copy
      )
    ],
    copy
  );
}

export function createIndependentJudgementCourse(data: CatalogSnapshot, copy: CourseCopy): LearningCourse {
  const { t } = copy;
  const base = createSourcesCourse(data, copy);
  return researchCourse(
    "catalogo",
    [
      mechanismSection(
        {
          id: "affermazione",
          label: t`Separare ciò che puoi controllare`,
          question: t`Che cosa devo cercare dietro a una frase convincente?`,
          source: base.source,
          answer: t`La fonte può verificare un fatto preciso. Devi poi distinguere il dato dalla spiegazione proposta e dal giudizio su ciò che sarebbe giusto fare. Il tono sicuro non aggiunge una prova.`,
          explanation: [
            t`«La spesa è aumentata», «è aumentata per colpa di quella misura» e «si dovrebbe ridurla» richiedono verifiche diverse. Prima di cercare dati, riscrivi la frase in una forma controllabile: quale importo, rispetto a quando, per chi?`
          ],
          concepts: [
            { label: t`Dato`, detail: t`Che cosa misura esattamente la fonte?` },
            { label: t`Spiegazione`, detail: t`Quale prova collega quel risultato alla causa dichiarata?` },
            { label: t`Giudizio`, detail: t`Quale obiettivo o criterio di equità guida la proposta?` }
          ],
          takeaway: t`Puoi condividere il giudizio e trovare debole la prova, o riconoscere il dato e dissentire dalla proposta.`
        },
        copy
      ),
      ...sourcedSections(base),
      mechanismSection(
        {
          id: "rettifica",
          label: t`Sapere quando cambiare idea`,
          question: t`Se trovo una fonte ufficiale, la discussione è chiusa?`,
          source: base.source,
          answer: t`No. Una fonte ufficiale può essere usata con anno, definizione o confronto sbagliati. Anche un dato corretto può non rispondere alla domanda formulata.`,
          explanation: [
            t`Conserva il collegamento al documento, la data dei dati e la definizione della misura. Se manca il confronto pertinente, indica che cosa servirebbe invece di riempire il vuoto con uno zero o un’accusa.`
          ],
          concepts: [
            { label: t`Rintraccia`, detail: t`Apri la tabella o l’atto originale, non soltanto il titolo che lo riassume.` },
            { label: t`Allinea`, detail: t`Controlla anno, unità, popolazione e fase contabile.` },
            { label: t`Delimita`, detail: t`Scrivi che cosa puoi concludere e quale prova potrebbe cambiare la risposta.` }
          ],
          takeaway: t`L’autonomia non è sapere tutti i numeri: è saper ricostruire una verifica e riconoscere ciò che resta aperto.`
        },
        copy
      )
    ],
    copy
  );
}
