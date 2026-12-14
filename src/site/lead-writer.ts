// Le scritte, le larghezze, le altezze e le classi di una pagina del modello A2 riscritte dallo
// snapshot arrivato, con le stesse funzioni di scripts/build-leads.ts: se l'HTML è indietro rispetto
// ai dati, a dati arrivati la pagina dice quello che dice lo snapshot (SITO-03). Di solito non cambia
// niente, e allora niente viene toccato.

export interface PageLeads {
  readonly texts: Readonly<Record<string, string>> | null;
  readonly widths?: Readonly<Record<string, string>> | null;
  readonly heights?: Readonly<Record<string, string>> | null;
  readonly classes?: Readonly<Record<string, string>> | null;
}

function leadNodes(attribute: string): readonly HTMLElement[] {
  return [...document.querySelectorAll(`main [${attribute}]`)].filter((node): node is HTMLElement => node instanceof HTMLElement);
}

export function writeLeads(leads: PageLeads): void {
  for (const node of leadNodes("data-lead")) {
    const text = leads.texts?.[node.dataset["lead"] ?? ""];
    if (text !== undefined && node.textContent !== text) node.textContent = text;
  }
  for (const node of leadNodes("data-lead-width")) {
    const width = leads.widths?.[node.dataset["leadWidth"] ?? ""];
    if (width !== undefined) node.style.width = width;
  }
  for (const node of leadNodes("data-lead-height")) {
    const height = leads.heights?.[node.dataset["leadHeight"] ?? ""];
    if (height !== undefined) node.style.height = height;
  }
  for (const node of leadNodes("data-lead-class")) {
    const name = leads.classes?.[node.dataset["leadClass"] ?? ""];
    if (name !== undefined && node.className !== name) node.className = name;
  }
}
