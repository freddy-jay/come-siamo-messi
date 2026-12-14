// I disegni che si accendono un attimo quando arrivano in vista. Il disegno finito è nell'HTML e si
// vede intero dal primo pixel che entra nello schermo: qui si decide soltanto quando dare un accento
// breve al segno che porta la risposta (lo scarto, la riga scelta, il gruppo in primario). Un elemento
// con data-reveal che all'avvio sta tutto fuori dallo schermo passa a data-reveal="pending", che non
// nasconde niente, e la prima volta che si può leggere a data-reveal="in", dove il foglio di stile dà
// l'accento una volta sola. Fino al 14 dicembre 2026 "pending" nascondeva il disegno con un ritaglio, e
// chi si fermava a metà scorrimento vedeva i nomi senza le barre: non succede più.
//
// Niente da fare, e quindi nessun accento, per chi ha chiesto meno movimento, senza
// IntersectionObserver, senza JavaScript e in stampa.

// L'accento arriva quando il disegno si può leggere tutto: quando è tutto sullo schermo o, se è più alto,
// quando ne occupa almeno il 60%.
const READABLE_SHARE = 0.6;
// Quanto del tratto da vedere basta: un disegno dentro una scheda che taglia i bordi (overflow) non
// arriva mai a mostrarsi tutto.
const READABLE_SLACK = 0.9;

// Si misura la scatola: l'osservatore dice soltanto quali disegni toccano lo schermo.
function readable(node: HTMLElement): boolean {
  const box = node.getBoundingClientRect();
  const viewport = window.innerHeight;
  const visible = Math.min(box.bottom, viewport) - Math.max(box.top, 0);
  const needed = Math.min(box.height, READABLE_SHARE * viewport);
  return visible > 0 && visible >= READABLE_SLACK * needed;
}

function revealNodes(root: ParentNode): readonly HTMLElement[] {
  return [...root.querySelectorAll("[data-reveal]")].filter((node): node is HTMLElement => node instanceof HTMLElement);
}

export function bindReveals(root: ParentNode): void {
  if (typeof IntersectionObserver !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // L'osservatore dice quali disegni in attesa toccano lo schermo; per quelli, a ogni scorrimento, si
  // guarda se si possono leggere. Gli insiemi vivono qui dentro, uno per chiamata.
  const near = new Set<HTMLElement>();
  let scheduled = false;
  const reveal = (node: HTMLElement): void => {
    node.dataset["reveal"] = "in";
    near.delete(node);
    observer.unobserve(node);
  };
  const check = (): void => {
    scheduled = false;
    for (const node of [...near]) if (readable(node)) reveal(node);
  };
  const schedule = (): void => {
    if (scheduled || near.size === 0) return;
    scheduled = true;
    requestAnimationFrame(check);
  };
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!(entry.target instanceof HTMLElement)) continue;
      if (entry.isIntersecting) near.add(entry.target);
      else near.delete(entry.target);
    }
    schedule();
  });
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  const viewport = window.innerHeight;
  for (const node of revealNodes(root)) {
    if (node.dataset["reveal"] === "pending" || node.dataset["reveal"] === "in") continue;
    const box = node.getBoundingClientRect();
    // Già in vista, anche in parte: nessun accento, il lettore lo sta già guardando.
    if (box.top < viewport && box.bottom > 0) continue;
    node.dataset["reveal"] = "pending";
    observer.observe(node);
  }
}
