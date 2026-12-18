// Tre rimandi in copertina. Etichette e domande vengono dalla griglia statica del menu,
// già tradotta e verificata contro NAV_LINKS. Le vignette sono decorative, senza dati.
import { ScriptError } from "./errors.ts";

const HOUSE = `<path fill="currentColor" d="M10 86Q2 79 13 36Q25 78 16 86M22 88Q15 81 24 55Q34 82 26 88M109 83Q104 78 111 49Q119 80 113 83"/>
  <path d="M13 91V68m11 23V73m87 18V70M4 92h116M18 96h74m-65 4h13m11 0h51"/>
  <path class="etch-paper" d="M31 91V48l19-23 15 22 40-1v45z"/>
  <path class="etch-tint" d="M66 47h39v43H66z"/>
  <path fill="currentColor" d="m25 50 24-30 45 1 17 29H64L49 28 30 50z"/>
  <path class="etch-light" d="m55 24 15 22m-9-22 14 22m-8-22 14 22m-8-22 13 22m-7-22 13 22m-7-22 13 22m-6-22 12 22"/>
  <path class="etch-paper" d="M77 29V14h10v24l-6-9zM75 11h14v5H75z"/>
  <path fill="currentColor" d="M43 91V74a6 6 0 0 1 12 0v17zM39 53h6v9h-6zm14 0h6v9h-6zm20 3h7v10h-7zm16 0h7v10h-7zM73 74h7v10h-7zm16 0h7v10h-7z"/>
  <circle cx="49" cy="43" r="3"/><path d="M32 65h31m4 5h37m-4-17v35M36 90h26m-29-3h7m-7-4h4"/> `;

const BANK = `<path class="etch-tint" d="M16 40h94v42H16z"/>
  <path fill="currentColor" d="M12 35 62 9l51 26v4H12z"/>
  <path class="etch-paper" d="m24 33 38-19 39 19z"/>
  <circle cx="62" cy="26" r="4" fill="currentColor"/>
  <path d="M11 42h103M17 45h92M14 80h97M11 84h104M8 88h110M4 92h118M15 96h58m9 0h26M38 100h51"/>
  ${[18, 35, 52, 69, 86, 103].map(x => `<g transform="translate(${x} 0)"><path class="etch-paper" d="M-3 46h7l1 33H-4z"/><path d="M-5 48H5M-5 77H5M0 51v24m3-24v24"/></g>`).join("")}
  <path d="M19 23h8M4 28h18m80-6h8m-5 5h15M6 68v10m-3-6h6m108-22v10m-3-6h6"/>`;

const RECEIPT = `<path class="etch-tint" d="M19 37 39 9l56 13-1 66-61 8z"/>
  <path class="etch-paper" d="M26 16h65v75l-6-4-6 4-7-4-7 4-7-4-7 4-6-4-6 4-7-4-6 4z"/>
  <path d="M35 25h31m-31 4h22m-22 7h47M35 44h16m7 0h7m10 0h7M35 51h20m4 0h6m10 0h7M35 58h14m9 0h7m10 0h7M35 65h47m-47 5h16m-16 7h24"/>
  <path fill="currentColor" d="M73 24h9v7h-9zM37 72h12v3H37z"/>
  <circle class="etch-paper" cx="92" cy="71" r="24"/><circle class="etch-tint" cx="92" cy="71" r="20"/>
  <path stroke-width="3.5" d="M100 61a12 12 0 1 0 0 20M79 68h17m-17 6h15"/>
  <path d="M7 94h72m-56 4h43m4 0h34m-89-51v13m-5-7h10m85-30v12m-5-6h10"/>`;

const TOPICS = [
  ["ricchezza", HOUSE],
  ["debito-pubblico", BANK],
  ["le-mie-tasse", RECEIPT]
] as const;

export function withCoverStories(html: string): string {
  return html.replace(/(<nav class="cover-stories"[^>]*>)[\s\S]*?<\/nav>/, (_match, open: string) => {
    const cards = [...html.matchAll(/<a href="([^"]+)"><span>([^<]+)<\/span><h3>([^<]+)<\/h3><\/a>/g)];
    const links = TOPICS.map(([slug, drawing]) => {
      const card = cards.find(([, href]) => href === "/" + slug || href === "/en/" + slug);
      if (!card) throw new ScriptError(`In copertina manca la domanda del menu per ${slug}`);
      const [, href, label, question] = card;
      return `<a href="${href}"><svg aria-hidden="true" viewBox="0 0 126 108" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.65">${drawing}</svg><span><small>${label} <span aria-hidden="true">→</span></small><strong>${question}</strong></span></a>`;
    });
    return `${open}\n        ${links.join("\n        ")}\n      </nav>`;
  });
}
