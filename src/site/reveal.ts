// I disegni che si scoprono quando arrivano in vista: il movimento accompagna la lettura, una
// domanda alla volta. Il disegno finito è già nell'HTML: qui si decide soltanto quando farlo
// entrare. Un elemento con data-reveal che all'avvio sta tutto fuori dallo schermo passa a
// data-reveal="pending" (nascosto con un ritaglio, mai tolto dalla pagina: l'altezza resta e niente si
// sposta) e, la prima volta che entra in vista, a data-reveal="in", dove il foglio di stile lo scopre
// una volta sola. Quello che all'avvio è già in vista resta com'è: niente si nasconde sotto gli occhi
// di chi legge.
//
// Niente da fare, e quindi disegni fermi e finiti, per chi ha chiesto meno movimento, senza
// IntersectionObserver, senza JavaScript e in stampa: le regole di "pending" in public/styles.css
// valgono solo a schermo e senza «riduci movimento», quindi anche un valore rimasto appeso non nasconde
// niente a quei lettori.

// Un disegno entra quando si può leggere tutto: quando è tutto sullo schermo o, se è più alto, quando ne
// occupa almeno il 60%. Prima entrava appena il bordo alto superava il fondo dello schermo, e uno
// scontrino o una fila di pile finiva di entrare quando la sua base e le cifre più in basso erano ancora
// fuori (revisione del 14 dicembre 2026): il lettore vedeva crescere colonne di cui non vedeva il fondo.
const READABLE_SHARE = 0.6;
// Quanto del tratto da vedere basta: un disegno dentro una scheda che taglia i bordi (overflow) non
// arriva mai a mostrarsi tutto.
const READABLE_SLACK = 0.9;

// Si misura la scatola e non l'intersezione dell'IntersectionObserver: un disegno in attesa è ritagliato
// (clip-path) e per l'osservatore ha area zero finché non entra.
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
    // Già in vista, anche in parte: resta finito.
    if (box.top < viewport && box.bottom > 0) continue;
    node.dataset["reveal"] = "pending";
    observer.observe(node);
  }
}
