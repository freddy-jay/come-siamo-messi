// Il contratto fra src/site/pages.ts, che avvia la pagina, e il modulo della pagina. Prima app.ts aveva una
// funzione initialize* per pagina, diciassette quasi uguali (scaricare i dati, importare il modulo,
// disegnare, rileggere l'indirizzo, scoprire i disegni, aspettare ECharts, dire che il grafico manca): ora
// il giro è scritto una volta in pages.ts e ogni modulo dice solo che cosa fa a dati arrivati
// (revisione di modularità del 14 dicembre 2026, docs/modularity-review/2026-12-14/).

import type { AppContext } from "./context.ts";
import { t } from "./app/i18n.ts";

export interface PageModule<D> {
  // A modulo arrivato, prima dei dati: quello che deve funzionare anche mentre lo snapshot viaggia
  // (i pulsanti del viaggio di un euro, i link della pagina di prima riscritti).
  readonly preparePage?: () => void;
  // A dati arrivati: crea il controllore, lo registra in context.playgrounds se va ridisegnato al
  // cambio di tema o di «Come pubblicato / Rivalutato a oggi», disegna, rilegge l'indirizzo, scopre i
  // disegni. L'ordine è della pagina: per esempio i disegni si scoprono dopo il salto a un'ancora.
  readonly startPage: (context: AppContext, data: D) => void;
  // Se i dati non arrivano: la pagina dice che cosa non può fare (la ricerca, una tabella) invece di
  // restare spenta. I riquadri dei grafici in attesa li spegne pages.ts per tutte.
  readonly showUnavailable?: () => void;
}

// Quando i dati di una pagina non arrivano, le frasi e le barre restano quelle scritte nell'HTML; i
// riquadri dei grafici ancora in attesa smettono di tenere il posto e dicono che il grafico non c'è.
export function showChartsUnavailable(selector = "main .chart-panel[aria-busy]"): void {
  for (const panel of document.querySelectorAll(selector)) {
    const chart = panel.querySelector(".chart-panel-chart");
    if (chart) chart.textContent = t`Il grafico non è disponibile in questo momento. Riprova ricaricando la pagina.`;
    panel.removeAttribute("aria-busy");
  }
}

// Il riquadro di un disegno fatto di HTML (le colonne della storia di /europa e /pressione-fiscale) che
// non arriverà: dice che manca invece di tenere il posto per sempre.
export function showDrawingUnavailable(id: string): void {
  const chart = document.getElementById(id);
  if (chart) chart.textContent = t`Il grafico non è disponibile in questo momento. Riprova ricaricando la pagina.`;
  chart?.closest(".chart-panel")?.removeAttribute("aria-busy");
}

// L'elemento nominato dall'ancora dell'indirizzo, o null. querySelector con l'ancora «2024» lancia (un id
// non può iniziare con una cifra, come selettore), e l'errore finiva nel riquadro d'errore a dati
// arrivati. getElementById accetta qualunque id; decodeURIComponent lancia su un % spaiato.
function hashTarget(): HTMLElement | null {
  try {
    return document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
  } catch {
    return null;
  }
}

// Dopo il primo disegno l'ancora dell'indirizzo può essere scesa: si torna a lei.
export function scrollToHash(): void {
  if (!window.location.hash) return;
  const anchor = hashTarget();
  if (anchor)
    requestAnimationFrame(() => {
      anchor.scrollIntoView({ block: "start" });
    });
}
