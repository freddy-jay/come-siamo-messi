// Le pagine che si condividono e il file che ne disegna l'anteprima. Ogni scheda si carica da sola, così
// una che non funziona non ferma le altre mentre la si disegna. /privacy e /note-legali tengono /og-image.png.
import type { SocialCard } from "./card.ts";

export const SOCIAL_CARDS: Readonly<Record<string, () => Promise<{ readonly card: SocialCard }>>> = {
  home: () => import("./home.ts"),
  catalogo: () => import("./catalogo.ts"),
  comuni: () => import("./comuni.ts"),
  crescita: () => import("./crescita.ts"),
  "debito-pubblico": () => import("./debito-pubblico.ts"),
  disuguaglianza: () => import("./disuguaglianza.ts"),
  europa: () => import("./europa.ts"),
  "italia-in-numeri": () => import("./italia-in-numeri.ts"),
  "italiani-nel-mondo": () => import("./italiani-nel-mondo.ts"),
  lavoro: () => import("./lavoro.ts"),
  "le-mie-tasse": () => import("./le-mie-tasse.ts"),
  "mappa-italia": () => import("./mappa-italia.ts"),
  pensioni: () => import("./pensioni.ts"),
  "pressione-fiscale": () => import("./pressione-fiscale.ts"),
  "previsto-e-speso": () => import("./previsto-e-speso.ts"),
  redditi: () => import("./redditi.ts"),
  regioni: () => import("./regioni.ts"),
  ricchezza: () => import("./ricchezza.ts"),
  risparmi: () => import("./risparmi.ts"),
  "risparmio-e-debito": () => import("./risparmio-e-debito.ts"),
  "tobin-tax": () => import("./tobin-tax.ts"),
  "viaggio-di-un-euro": () => import("./viaggio-di-un-euro.ts"),
  vocabolario: () => import("./vocabolario.ts")
};
