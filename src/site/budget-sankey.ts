// Il diagramma di flusso (B) della scomposizione facoltativa della home (src/site/budget-flow.ts): le
// stesse parti e le stesse parole delle due barre (A), per la prova con i lettori. Si carica con import()
// solo con ?prova=flusso, così la home non ne paga il peso. Foglia senza DOM.

import { budgetFlow, budgetFlowTexts, flowLabels, type BudgetFlow, type FlowKey, type FlowLabel, type FlowPart } from "./budget-flow.ts";
import type { MoneyFormatters } from "./leads.ts";
import { escapeHtml } from "./text.ts";
import type { StateAccountRow, Translate } from "./types.ts";

// Una scala sola per i due lati: la cornice vale `height` pixel, ogni nodo e
// ogni nastro è alto quanto il suo importo pieno, senza minimi; le etichette hanno posizioni loro,
// spostate quanto basta per non sovrapporsi, con una linea al nodo quando si spostano.

export interface SankeyLabel {
  // Le righe del nome e della nota, già spezzate sulla larghezza della colonna.
  readonly name: readonly string[];
  readonly note: readonly string[];
}

export interface SankeyNode {
  readonly key: FlowKey;
  readonly side: "source" | "use";
  readonly hatched: boolean;
  readonly x: number;
  readonly y: number;
  readonly height: number;
  // Dove entra o esce il nastro nel bilancio in mezzo.
  readonly poolY: number;
  readonly label: SankeyLabel;
  // Il bordo alto dell'etichetta, dopo averle separate.
  readonly labelTop: number;
}

export interface SankeyLayout {
  readonly width: number;
  readonly height: number;
  readonly nodeWidth: number;
  readonly pool: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly labelWidth: number;
  readonly nodes: readonly SankeyNode[];
}

// Sotto questa larghezza le etichette non stanno a 13 px accanto ai nastri: la pagina tiene le due barre
// (A). La scheda è larga circa 326 px su un telefono da 390 e 256 su uno da 320.
export const SANKEY_MIN_WIDTH = 300;

const TOP = 48; // spazio per il nome del bilancio e la sua cifra sopra il nodo in mezzo
const NODE_GAP = 10;
export const LINE_HEIGHT = 16; // una riga di etichetta, 13 px con il suo respiro
const LABEL_GAP = 8;
const BOTTOM = 8;
// Il nome del bilancio sta sotto il suo nodo e sotto i nastri che arrivano più in basso (quello da
// finanziare scende di due spazi fra nodi).
const POOL_LABEL_DROP = 2 * NODE_GAP + LINE_HEIGHT;
// La larghezza media di un carattere a 13 px in Titillium grassetto, per spezzare le righe senza misurare.
const CHAR_WIDTH = 6.4;

// Spezza un testo in righe di al più `chars` caratteri, a parole intere (una parola più lunga resta intera).
export function wrapWords(text: string, chars: number): readonly string[] {
  if (text === "") return [];
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= chars) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

function labelHeight(label: SankeyLabel): number {
  return (label.name.length + label.note.length + 1) * LINE_HEIGHT;
}

// Separa le etichette di un lato tenendole in ordine: ognuna vuole stare centrata sul suo nodo, nessuna
// si sovrappone alla successiva (almeno LABEL_GAP fra le due) e tutte stanno fra `min` e `max`. Prima in
// giù dall'alto, poi in su dal fondo. Restituisce i bordi alti.
export function spreadLabels(centers: readonly number[], heights: readonly number[], min: number, max: number): readonly number[] {
  const tops = centers.map((center, index) => center - (heights[index] ?? 0) / 2);
  for (let index = 0; index < tops.length; index += 1) {
    const previous = index === 0 ? min : (tops[index - 1] ?? min) + (heights[index - 1] ?? 0) + LABEL_GAP;
    tops[index] = Math.max(tops[index] ?? min, previous);
  }
  for (let index = tops.length - 1; index >= 0; index -= 1) {
    const next = index === tops.length - 1 ? max : (tops[index + 1] ?? max) - LABEL_GAP;
    tops[index] = Math.min(tops[index] ?? min, next - (heights[index] ?? 0));
  }
  return tops;
}

export function sankeyLayout(flow: BudgetFlow, width: number, labels: Readonly<Record<FlowKey, FlowLabel>>): SankeyLayout | null {
  if (!(width >= SANKEY_MIN_WIDTH)) return null;
  const scale = Math.round(Math.min(260, Math.max(200, width * 0.5)));
  const labelWidth = Math.round(Math.min(160, width * 0.32));
  const chars = Math.floor((labelWidth - 10) / CHAR_WIDTH);
  const nodeWidth = 10;
  const poolWidth = Math.max(14, Math.round(width * 0.05));
  const poolX = Math.round((width - poolWidth) / 2);
  const px = (share: number): number => (share / 100) * scale;
  const side = (parts: readonly FlowPart[], kind: "source" | "use"): readonly SankeyNode[] => {
    const x = kind === "source" ? labelWidth : width - labelWidth - nodeWidth;
    let y = TOP;
    let poolY = TOP;
    const raw = parts.map(part => {
      const label = { name: wrapWords(labels[part.key].name, chars), note: wrapWords(labels[part.key].note, chars) };
      const node = { key: part.key, side: kind, hatched: part.hatched, x, y, height: px(part.share), poolY, label, labelTop: y };
      y += node.height + NODE_GAP;
      poolY += node.height;
      return node;
    });
    const heights = raw.map(node => labelHeight(node.label));
    const bottom = Math.max(y - NODE_GAP, TOP + heights.reduce((sum, height) => sum + height + LABEL_GAP, 0));
    const tops = spreadLabels(
      raw.map(node => node.y + node.height / 2),
      heights,
      TOP - LINE_HEIGHT / 2,
      bottom
    );
    return raw.map((node, index) => ({ ...node, labelTop: tops[index] ?? node.labelTop }));
  };
  const nodes = [...side(flow.sources, "source"), ...side(flow.uses, "use")];
  const lowest = Math.max(
    TOP + scale + POOL_LABEL_DROP + LINE_HEIGHT,
    ...nodes.map(node => Math.max(node.y + node.height, node.labelTop + labelHeight(node.label)))
  );
  return { width, height: Math.ceil(lowest + BOTTOM), nodeWidth, pool: { x: poolX, y: TOP, width: poolWidth, height: scale }, labelWidth, nodes };
}

function round(value: number): string {
  return String(Math.round(value * 10) / 10);
}

// Un nastro fra due segmenti verticali alti uguale, con due curve.
function ribbon(x0: number, y0: number, x1: number, y1: number, height: number): string {
  const mid = (x0 + x1) / 2;
  return `M${round(x0)} ${round(y0)}C${round(mid)} ${round(y0)} ${round(mid)} ${round(y1)} ${round(x1)} ${round(y1)}L${round(x1)} ${round(y1 + height)}C${round(mid)} ${round(y1 + height)} ${round(mid)} ${round(y0 + height)} ${round(x0)} ${round(y0 + height)}Z`;
}

function text(className: string, x: number, y: number, anchor: string, content: string): string {
  return `<text class="${className}" x="${round(x)}" y="${round(y)}" text-anchor="${anchor}">${escapeHtml(content)}</text>`;
}

// Le due cifre di un'etichetta, una per unità: l'interruttore ne mostra una sola.
function figureLines(x: number, y: number, anchor: string, hundredText: string, billionsText: string, extra = ""): string {
  return text(`flow-svg-figure flow-hundred${extra}`, x, y, anchor, hundredText) + text(`flow-svg-figure flow-billions${extra}`, x, y, anchor, billionsText);
}

// Il diagramma di flusso come SVG, da budgetFlowTexts per le parole e da sankeyLayout per le misure.
// Null quando la scomposizione manca o la larghezza non basta: la pagina tiene le due barre.
export function budgetSankeySvg(t: Translate, formatters: MoneyFormatters, row: StateAccountRow, width: number): string | null {
  const flow = budgetFlow(row);
  const layout = flow === null ? null : sankeyLayout(flow, width, flowLabels(t));
  if (flow === null || layout === null) return null;
  const texts = budgetFlowTexts(t, formatters, row);
  const { pool, nodes, nodeWidth } = layout;
  const parts = [
    `<defs><pattern id="flow-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="flow-hatch-line" width="2" height="6"></rect></pattern></defs>`
  ];
  // I nastri: dalle entrate al bilancio, dal bilancio alle spese. Un colore per lato, mai uno per imposta.
  for (const node of nodes) {
    const kind = node.side === "source" ? "is-source" : "is-use";
    const path =
      node.side === "source"
        ? ribbon(node.x + nodeWidth, node.y, pool.x, node.poolY, node.height)
        : ribbon(pool.x + pool.width, node.poolY, node.x, node.y, node.height);
    parts.push(`<path class="flow-ribbon ${kind}${node.hatched ? " is-hatched" : ""}" d="${path}"></path>`);
  }
  parts.push(`<rect class="flow-pool" x="${round(pool.x)}" y="${round(pool.y)}" width="${round(pool.width)}" height="${round(pool.height)}"></rect>`);
  // In cima i nomi dei due lati, come le due barre: a sinistra le entrate previste (il loro totale è nella
  // frase sotto il disegno), a destra le spese autorizzate con i loro 100 €; sotto il nodo in mezzo il suo nome.
  parts.push(text("flow-svg-name", 0, 16, "start", t`Entrate previste`));
  parts.push(text("flow-svg-name", layout.width, 16, "end", t`Spese autorizzate`));
  parts.push(figureLines(layout.width, 34, "end", texts["home-flow-spending-hundred"] ?? "", texts["home-flow-spending-billions"] ?? ""));
  const center = pool.x + pool.width / 2;
  const poolChars = Math.floor(
    (nodes.reduce((gap, node) => (node.side === "use" ? Math.min(gap, node.x) : gap), layout.width) - layout.labelWidth - nodeWidth - 8) / CHAR_WIDTH
  );
  wrapWords(t`Bilancio dello Stato`, poolChars).forEach((line, index) => {
    parts.push(text("flow-svg-note", center, pool.y + pool.height + POOL_LABEL_DROP + index * LINE_HEIGHT, "middle", line));
  });
  for (const node of nodes) {
    const kind = node.side === "source" ? "is-source" : "is-use";
    parts.push(
      `<rect class="flow-node ${kind}${node.hatched ? " is-hatched" : ""}" x="${round(node.x)}" y="${round(node.y)}" width="${String(nodeWidth)}" height="${round(Math.max(node.height, 0.5))}"></rect>`
    );
    const source = node.side === "source";
    const textX = source ? node.x - 8 : node.x + nodeWidth + 8;
    const anchor = source ? "end" : "start";
    const middle = node.y + node.height / 2;
    const first = node.labelTop + LINE_HEIGHT - 4;
    // Una linea dal nodo alla prima riga dell'etichetta, solo se l'etichetta si è spostata.
    if (Math.abs(first - 4 - middle) > LINE_HEIGHT) {
      const edge = source ? node.x - 2 : node.x + nodeWidth + 2;
      parts.push(`<path class="flow-leader" d="M${round(edge)} ${round(middle)}L${round(source ? textX + 5 : textX - 5)} ${round(first - 4)}"></path>`);
    }
    let line = first;
    for (const name of node.label.name) {
      parts.push(text("flow-svg-name", textX, line, anchor, name));
      line += LINE_HEIGHT;
    }
    for (const note of node.label.note) {
      parts.push(text("flow-svg-note", textX, line, anchor, note));
      line += LINE_HEIGHT;
    }
    parts.push(figureLines(textX, line, anchor, texts[`home-flow-${node.key}-hundred`] ?? "", texts[`home-flow-${node.key}-billions`] ?? ""));
  }
  const aria = t`Diagramma di flusso: imposte, altre entrate e, a parte, quello che resta da finanziare entrano nel bilancio dello Stato; dal bilancio escono le spese correnti e in conto capitale. Non dice quale entrata paga quale spesa.`;
  return `<svg class="flow-sankey" id="budget-flow-sankey" role="img" aria-label="${escapeHtml(aria)}" viewBox="0 0 ${String(layout.width)} ${String(layout.height)}" width="${String(layout.width)}" height="${String(layout.height)}">${parts.join("")}</svg>`;
}
