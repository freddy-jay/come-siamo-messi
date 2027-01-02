// Due percorsi dopo la risposta. Il primo porta a un punto della pagina, il secondo
// a una domanda collegata. build-leads li scrive nell’HTML, anche per chi non usa JS.
import type { Translate } from "./types.ts";

interface ReadingLink {
  readonly href: string;
  readonly label: string;
}

interface ReadingPath {
  readonly source: string;
  readonly step: ReadingLink & { readonly tool?: true };
  readonly related: ReadingLink;
}

export function readingLinks(t: Translate): Readonly<Record<string, ReadingPath>> {
  return {
    index: {
      source: t`Dati MEF`,
      step: { href: "#dove-vanno", label: t`Dove vanno i soldi dello Stato?` },
      related: { href: "/previsto-e-speso", label: t`Quanto è stato pagato davvero?` }
    },
    "debito-pubblico": {
      source: t`Dati Eurostat`,
      step: { href: "#chi-lo-detiene", label: t`Chi detiene il resto del debito?` },
      related: { href: "/risparmio-e-debito", label: t`Con più debito si risparmia di più?` }
    },
    ricchezza: {
      source: t`Stime della Banca d’Italia`,
      step: { href: "#soglie", label: t`Confronta il tuo patrimonio`, tool: true },
      related: { href: "/risparmi", label: t`Quanti soldi hanno in banca le famiglie?` }
    },
    risparmi: {
      source: t`Stime della Banca d’Italia`,
      step: { href: "#senza-casa", label: t`Chi ha la ricchezza, senza la casa?` },
      related: { href: "/ricchezza#soglie", label: t`Dove si colloca il tuo patrimonio?` }
    },
    autovelox: {
      source: t`Dati del ministero dei Trasporti`,
      step: { href: "#dove", label: t`Dove ne sono stati spenti di più?` },
      related: { href: "/comuni", label: t`Quanto spende il mio comune?` }
    },
    comuni: {
      source: t`SIOPE e ISTAT`,
      step: { href: "#confronto", label: t`Cerca il tuo comune`, tool: true },
      related: { href: "/regioni", label: t`In quali territori le entrate pubbliche superano le spese?` }
    },
    lavoro: {
      source: t`Dati Eurostat`,
      step: { href: "#donne-uomini", label: t`Quanto cambia tra donne e uomini?` },
      related: { href: "/redditi", label: t`Quanto dichiarano gli italiani?` }
    },
    "le-mie-tasse": {
      source: t`Dati MEF`,
      step: { href: "#fascia", label: t`Confronta l’IRPEF per reddito`, tool: true },
      related: { href: "/viaggio-di-un-euro", label: t`Quanto resta di 100\u00a0€ di costo del lavoro?` }
    },
    "italia-in-numeri": {
      source: t`Dati Eurostat`,
      step: { href: "#crescita", label: t`E la crescita, quando siamo rimasti indietro?` },
      related: { href: "/crescita", label: t`Cresciamo quanto gli altri?` }
    },
    "mappa-italia": {
      source: t`Censimento 2021, ISTAT ed Eurostat; redditi 2024, MEF`,
      step: { href: "#citta", label: t`Qual è il chilometro quadrato più affollato?` },
      related: { href: "/italiani-nel-mondo", label: t`Quanti italiani vivono all’estero?` }
    },
    "italiani-nel-mondo": {
      source: t`ISTAT, dati 2025`,
      step: { href: "#nati", label: t`E sono tutti nati in Italia?` },
      related: { href: "/mappa-italia", label: t`E dove vivono gli italiani in Italia?` }
    },
    regioni: {
      source: t`Conti Pubblici Territoriali ed Eurostat`,
      step: { href: "#componenti", label: t`Scegli il tuo territorio`, tool: true },
      related: { href: "/europa", label: t`Quanto spende l’Italia rispetto all’UE?` }
    },
    "previsto-e-speso": {
      source: t`Dati MEF`,
      step: { href: "#categorie", label: t`Quanto non è stato pagato entro l’anno per categoria?` },
      related: { href: "/le-mie-tasse", label: t`Quanto pesa l’IRPEF sul reddito?` }
    },
    redditi: {
      source: t`Dati MEF`,
      step: { href: "#posizione", label: t`Confronta il tuo reddito`, tool: true },
      related: { href: "/le-mie-tasse", label: t`Quanto pesa l’IRPEF sul reddito?` }
    },
    disuguaglianza: {
      source: t`Dati Eurostat`,
      step: { href: "#poverta", label: t`Quante persone rischiano la povertà?` },
      related: { href: "/redditi#posizione", label: t`Dove si colloca il tuo reddito?` }
    },
    crescita: {
      source: t`Dati Eurostat`,
      step: { href: "#governi", label: t`Come cambia il PIL da un governo all’altro?` },
      related: { href: "/lavoro", label: t`Quante persone lavorano in Italia?` }
    },
    europa: {
      source: t`Dati Eurostat`,
      step: { href: "#funzioni", label: t`In quali settori l’Italia spende di più?` },
      related: { href: "/pressione-fiscale", label: t`Come si confrontano le tasse in Europa?` }
    },
    pensioni: {
      source: t`Dati Eurostat`,
      step: { href: "#persone", label: t`Quanti pensionati ogni 100 occupati?` },
      related: { href: "/lavoro", label: t`Quante persone lavorano in Italia?` }
    },
    "pressione-fiscale": {
      source: t`Dati Eurostat`,
      step: { href: "#paesi", label: t`Quanto pesano le tasse negli altri paesi?` },
      related: { href: "/le-mie-tasse", label: t`Quanto pesa l’IRPEF sul reddito?` }
    },
    "risparmio-e-debito": {
      source: t`Dati Eurostat`,
      step: { href: "#famiglie-europa", label: t`Quanto risparmiano le famiglie italiane?` },
      related: { href: "/debito-pubblico#chi-lo-detiene", label: t`Chi detiene il debito italiano?` }
    },
    "viaggio-di-un-euro": {
      source: t`Eurostat e Commissione europea`,
      step: { href: "#stipendi", label: t`Cosa cambia con uno stipendio diverso?` },
      related: { href: "/le-mie-tasse", label: t`Quanto pesa l’IRPEF sul reddito?` }
    }
  };
}
