import { mustBe } from "../errors.ts";
import type { CompareRange } from "../context.ts";
import { t } from "./i18n.ts";

interface YearControlOptions {
  readonly years: readonly number[];
  readonly selected: number | null;
  readonly compare: CompareRange | null;
  readonly onSelect: ((year: number) => void) | null;
  readonly onCompare: ((range: CompareRange | null) => void) | null;
}

export function createYearControls(container: HTMLElement): HTMLElement {
  const host = document.createElement("div");
  host.className = "timeline-controls";
  container.after(host);
  return host;
}

// Keep nodes and focus stable during chart hover and comparison updates.
export function mountYearControls(host: HTMLElement, options: YearControlOptions): void {
  const { years, selected, compare, onSelect, onCompare } = options;
  host.hidden = years.length < 2;
  if (host.hidden) return;
  const signature = years.join(",");
  if (host.dataset["years"] !== signature) {
    const previous = host.querySelector("dialog");
    if (previous instanceof HTMLDialogElement && previous.open) previous.close();
    const previousPopover = host.querySelector("[popover]");
    if (previousPopover instanceof HTMLElement && previousPopover.matches(":popover-open")) previousPopover.hidePopover();
    host.dataset["years"] = signature;
    const choices = years.map(year => `<option value="${year}">${year}</option>`).join("");
    const yearButton = (year: number): string => `<button type="button" data-year="${year}" aria-pressed="false">${year}</button>`;
    const pickerContent = `<div class="year-picker-head"><b>${t`Tutti gli anni`}</b><button type="button" data-years-close>${t`Chiudi`}</button></div>
      <div class="year-grid" role="group" aria-label="${t`Anno`}">${[...years].reverse().map(yearButton).join("")}</div>`;
    host.innerHTML = `<div class="recent-years" role="group" aria-label="${t`Anno`}">
      ${years.slice(-3).map(yearButton).join("")}
      <button type="button" data-all-years aria-haspopup="dialog">${t`Tutti gli anni`} <span aria-hidden="true">⌄</span></button>
    </div>
    <button type="button" data-compare-start aria-expanded="false">${t`Confronta`} <span aria-hidden="true">↔</span></button>
    <div class="compare-fields" hidden>
      <label>${t`Da`}<select data-compare-from>${choices}</select></label>
      <label>${t`A`}<select data-compare-to>${choices}</select></label>
      <button type="button" data-compare-exit>${t`Esci dal confronto`}</button>
    </div>
    <dialog class="year-picker" data-year-picker aria-label="${t`Tutti gli anni`}">${pickerContent}</dialog>
    <div popover="manual" role="dialog" class="year-picker" data-year-picker aria-label="${t`Tutti gli anni`}">${pickerContent}</div>`;
  }
  const dialog = mustBe(host.querySelector("dialog"), HTMLDialogElement, "selettore degli anni");
  const popover = mustBe(host.querySelector("[popover]"), HTMLElement, "popover degli anni");
  const opener = mustBe(host.querySelector("[data-all-years]"), HTMLButtonElement, "Tutti gli anni");
  const start = mustBe(host.querySelector("[data-compare-start]"), HTMLButtonElement, "Confronta");
  const fields = mustBe(host.querySelector(".compare-fields"), HTMLElement, "controlli del confronto");
  const from = mustBe(host.querySelector("[data-compare-from]"), HTMLSelectElement, "anno iniziale");
  const to = mustBe(host.querySelector("[data-compare-to]"), HTMLSelectElement, "anno finale");
  fields.hidden = compare === null;
  start.hidden = onCompare === null || compare !== null;
  start.setAttribute("aria-expanded", String(compare !== null));
  if (compare) {
    const first = Math.min(compare.from, compare.to);
    const last = Math.max(compare.from, compare.to);
    from.value = String(years[first]);
    to.value = String(years[last]);
    [...from.options].forEach((option, index) => {
      option.disabled = index >= last;
    });
    [...to.options].forEach((option, index) => {
      option.disabled = index <= first;
    });
  }
  opener.disabled = !onSelect;
  host.querySelectorAll("[data-year]").forEach(node => {
    const button = mustBe(node, HTMLButtonElement, "pulsante dell'anno");
    button.setAttribute("aria-pressed", String(Number(button.dataset["year"]) === selected));
    button.disabled = !onSelect;
  });
  // Both surfaces use the browser's top layer, outside card clipping and transforms.
  const closePicker = (): void => {
    const wasOpen = dialog.open || popover.matches(":popover-open");
    if (dialog.open) dialog.close();
    if (popover.matches(":popover-open")) popover.hidePopover();
    if (wasOpen) opener.focus({ preventScroll: true });
  };
  const outside = (event: PointerEvent): void => {
    if (event.target instanceof Node && !popover.contains(event.target) && !opener.contains(event.target)) closePicker();
  };
  const resized = (): void => {
    closePicker();
  };
  const close = (): void => {
    document.removeEventListener("pointerdown", outside);
    window.removeEventListener("resize", resized);
    opener.focus({ preventScroll: true });
  };
  const open = (): void => {
    if (dialog.open || popover.matches(":popover-open")) return;
    dialog.onclose = close;
    popover.ontoggle = () => {
      if (!popover.matches(":popover-open")) close();
    };
    window.addEventListener("resize", resized);
    let active: HTMLElement;
    if (matchMedia("(max-width: 767px)").matches) {
      dialog.showModal();
      active = dialog;
    } else {
      const box = opener.getBoundingClientRect();
      popover.style.left = `${Math.max(8, Math.min(box.left, innerWidth - 352))}px`;
      popover.style.top = `${Math.max(8, Math.min(box.bottom + 8, innerHeight - 360))}px`;
      popover.showPopover();
      active = popover;
      document.addEventListener("pointerdown", outside);
    }
    const selectedButton = active.querySelector('[aria-pressed="true"]');
    if (selectedButton instanceof HTMLElement) selectedButton.focus();
  };
  const dismiss = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      closePicker();
    }
  };
  dialog.onkeydown = dismiss;
  popover.onkeydown = dismiss;
  host.onclick = event => {
    const button = event.target instanceof Element ? event.target.closest("button") : null;
    if (!(button instanceof HTMLButtonElement)) return;
    const year = button.dataset["year"];
    if (year !== undefined) {
      onSelect?.(Number(year));
      closePicker();
      document.dispatchEvent(new Event("capturepagestate"));
    } else if (button.hasAttribute("data-all-years")) open();
    else if (button.hasAttribute("data-years-close")) closePicker();
    else if (button.hasAttribute("data-compare-start")) {
      const end = Math.max(1, selected === null ? years.length - 1 : years.indexOf(selected));
      onCompare?.({ from: Math.max(0, end - 1), to: end });
      from.focus();
    } else if (button.hasAttribute("data-compare-exit")) {
      onCompare?.(null);
      start.focus();
    }
  };
  const change = (): void => {
    const first = years.indexOf(Number(from.value));
    const last = years.indexOf(Number(to.value));
    if (first >= 0 && last >= 0) onCompare?.({ from: first, to: last });
  };
  from.onchange = change;
  to.onchange = change;
  // Name the current historical selection even when it is outside the recent chips.
  opener.setAttribute("aria-label", selected === null ? t`Tutti gli anni` : t`Tutti gli anni, selezionato ${selected}`);
}
