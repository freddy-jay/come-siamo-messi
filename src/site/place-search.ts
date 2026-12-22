// Un campo di ricerca con i suoi suggerimenti (.place-search): /comuni e /mappa-italia. La lista è della
// pagina e non un <datalist>: su iPhone quello mostra al massimo tre nomi tagliati sopra la tastiera, o
// un menu di migliaia di voci. Righe da toccare di almeno 44 px, frecce e Invio dalla tastiera, il ruolo
// combobox per chi ascolta la pagina.

import { mustBe } from "./errors.ts";
import { escapeHtml } from "./text.ts";

// Quanti nomi si vedono: con la tastiera del telefono aperta di più non ne stanno.
export const SUGGESTIONS = 5;

export interface PlaceSearchOptions {
  // L'id del campo; la lista ha lo stesso id più «-list».
  readonly id: string;
  // I nomi che rispondono al testo scritto, dal più probabile; vuota se nessuno risponde.
  readonly suggest: (query: string) => readonly string[] | Promise<readonly string[]>;
  // Il nome scelto dalla lista: il campo lo ha già.
  readonly pick: (name: string) => void;
}

export function bindPlaceSearch({ id, suggest, pick }: PlaceSearchOptions): void {
  const field = mustBe(document.getElementById(id), HTMLInputElement, "il campo di ricerca");
  const list = mustBe(document.getElementById(`${id}-list`), HTMLElement, "la lista dei suggerimenti");
  const root = mustBe(field.closest(".place-search"), HTMLElement, "la ricerca");
  let names: readonly string[] = [];
  let active = -1;
  // Una risposta arrivata tardi per un testo cambiato si ignora.
  let asked = 0;

  const close = (): void => {
    asked += 1;
    names = [];
    active = -1;
    list.hidden = true;
    list.innerHTML = "";
    field.setAttribute("aria-expanded", "false");
    field.removeAttribute("aria-activedescendant");
  };

  // La tastiera del telefono copre metà schermo: se copre la lista, la pagina sale quanto basta, e mai
  // oltre il campo, che resta sotto la testata.
  const reveal = (): void => {
    if (list.hidden) return;
    const view = window.visualViewport;
    const bottom = view === null ? window.innerHeight : view.offsetTop + view.height;
    const hidden = list.getBoundingClientRect().bottom + 8 - bottom;
    const header = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
    const room = root.getBoundingClientRect().top - Math.max(0, header) - 8;
    if (hidden > 0 && room > 0) window.scrollBy({ top: Math.min(hidden, room), behavior: "auto" });
  };

  const mark = (index: number): void => {
    active = index;
    [...list.children].forEach((row, position) => {
      row.setAttribute("aria-selected", String(position === index));
    });
    if (index < 0) field.removeAttribute("aria-activedescendant");
    else field.setAttribute("aria-activedescendant", `${id}-option-${String(index)}`);
  };

  const open = async (): Promise<void> => {
    asked += 1;
    const mine = asked;
    const query = field.value.trim();
    const found = query === "" ? [] : (await suggest(query)).slice(0, SUGGESTIONS);
    if (mine !== asked) return;
    // Niente lista per un nome già scelto, che risponde solo a sé stesso.
    if (found.length === 0 || (found.length === 1 && found[0] === query) || document.activeElement !== field) {
      close();
      return;
    }
    names = found;
    list.innerHTML = found.map((name, index) => `<li role="option" id="${id}-option-${String(index)}" aria-selected="false">${escapeHtml(name)}</li>`).join("");
    list.hidden = false;
    field.setAttribute("aria-expanded", "true");
    mark(-1);
    reveal();
  };

  const choose = (index: number): void => {
    const name = names[index];
    if (name === undefined) return;
    field.value = name;
    close();
    // Via la tastiera del telefono: sotto c'è la risposta.
    field.blur();
    pick(name);
  };

  field.addEventListener("input", () => void open());
  field.addEventListener("focus", () => {
    field.select();
    // Chi torna sul campo (tastiera chiusa e riaperta, un'altra app) ritrova i nomi del testo che c'è.
    void open();
  });
  field.addEventListener("click", () => {
    if (list.hidden) void open();
  });
  field.addEventListener("blur", close);
  field.addEventListener("keydown", event => {
    if (event.isComposing || list.hidden) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      mark(active < 0 && step < 0 ? names.length - 1 : (active + step + names.length) % names.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(Math.max(0, active));
    } else if (event.key === "Escape") close();
  });
  // Toccare una riga non toglie il fuoco al campo prima della scelta.
  list.addEventListener("mousedown", event => {
    event.preventDefault();
  });
  list.addEventListener("click", event => {
    const row = event.target instanceof Element ? event.target.closest("[role=option]") : null;
    if (row !== null) choose([...list.children].indexOf(row));
  });
  window.visualViewport?.addEventListener("resize", reveal);
}
