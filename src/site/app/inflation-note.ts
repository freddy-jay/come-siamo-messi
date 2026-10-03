// Il comando «Come pubblicato / Rivalutato a oggi» in cima alla pagina e il pannello
// d'esempio dell'ISTAT («100 € del 2003 valgono oggi…»). Stava in home.ts, ma lo chiamano
// anche le pagine che la home non la caricano (le schede di /analisi, /debito-pubblico,
// /ricchezza): qui vive da solo e dipende solo dal markup condiviso (flowMarkup), mai dal
// modulo di una pagina.
import type { AppContext } from "../context.ts";
import { must, mustBe } from "../errors.ts";
import { decimalFormatter, escapeHtml } from "./format.ts";
import { t } from "./i18n.ts";
import { flowMarkup } from "./playground.ts";

export function renderInflationNote(ctx: AppContext): void {
  const { elements, state } = ctx;
  const valueModeSwitch = elements.valueModeSwitch;
  if (valueModeSwitch) {
    valueModeSwitch.querySelectorAll("[data-value-mode]").forEach(node => {
      const button = mustBe(node, HTMLElement, "[data-value-mode]");
      const mode = button.dataset["valueMode"];
      button.classList.toggle("active", mode === state.valueMode);
      button.setAttribute("aria-pressed", String(mode === state.valueMode));
    });
  }
  const inflationExample = elements.inflationExample;
  const inflation = state.inflation;
  const inflationIndex = state.inflationIndex;
  if (!inflationExample || !inflation || !inflationIndex) return;
  // Lo snapshot del rendiconto e l’anno base non sono un dato che può mancare: ogni pagina che
  // disegna questa nota li carica prima di chiamarla (initializeHome e le sorelle in app.ts),
  // quindi qui ci si ferma solo se il portale è stato montato male.
  const exampleYear = must(state.accounts, "state-account.json").coverage.startYear;
  const baseYear = must(state.inflationBaseYear, "anno base dell’inflazione");
  // L’indice ISTAT è tenuto a mano (scripts/sync-inflation.ts) mentre il rendiconto arriva da
  // un’altra pipeline: appena il MEF pubblica un anno che l’indice non copre ancora, qui non
  // c’è niente da calcolare. Si dice che il dato manca, invece di stampare un «≈ NaN €» o di
  // far cadere l’intera home: diagramma, libro mastro, riquadri e storia restano in piedi.
  const baseIndex = inflationIndex[baseYear];
  const exampleIndex = inflationIndex[exampleYear];
  if (baseIndex === undefined || exampleIndex === undefined || exampleIndex === 0) {
    const missingYear = baseIndex === undefined ? baseYear : exampleYear;
    inflationExample.innerHTML = `<p class="playground-empty">${escapeHtml(t`Esempio non disponibile: l’indice dei prezzi ISTAT non copre il ${missingYear}.`)}</p>`;
  } else {
    const todayValue = 100 * (baseIndex / exampleIndex);
    inflationExample.innerHTML = flowMarkup([
      { label: `${exampleYear}`, value: t`100\u00a0€`, note: t`prezzo di riferimento` },
      { label: `${baseYear}`, value: t`≈ ${decimalFormatter.format(todayValue)}\u00a0€`, note: t`stesso potere d’acquisto`, accent: true }
    ]);
  }
  must(elements.inflationSource, "#inflation-source").innerHTML =
    `${t`Fonte:`} <a href="${escapeHtml(inflation.source.url)}" target="_blank" rel="noreferrer">${escapeHtml(inflation.source.label)} ↗</a>. ${t`Serie esterna dichiarata, non proviene da BDAP.`}`;
  const inflationPanel = elements.inflationPanel;
  if (inflationPanel) {
    inflationPanel.hidden = false;
    const open = state.valueMode === "real" && !state.inflationPanelDismissed;
    inflationPanel.classList.toggle("open", open);
  }
}
