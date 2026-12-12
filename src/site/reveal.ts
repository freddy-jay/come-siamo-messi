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

// Un disegno entra quando il suo bordo alto supera di questo tratto il fondo dello schermo: abbastanza
// da vederne l'inizio. È un margine sullo schermo e non una parte dell'elemento, così entra anche un
// disegno più alto dello schermo.
const REVEAL_MARGIN = "0px 0px -15% 0px";

function revealNodes(root: ParentNode): readonly HTMLElement[] {
  return [...root.querySelectorAll("[data-reveal]")].filter((node): node is HTMLElement => node instanceof HTMLElement);
}

export function bindReveals(root: ParentNode): void {
  if (typeof IntersectionObserver !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const observer = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
        entry.target.dataset["reveal"] = "in";
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: REVEAL_MARGIN }
  );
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
