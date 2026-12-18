// La stessa risposta per l’esempio e per il testo scritto a mano. Nessun importo
// nell’indirizzo, né inviato al server. Si aspetta solo durante la digitazione,
// per non annunciare una risposta a ogni cifra a chi usa un lettore di schermo.
export function bindAmountInput(form: HTMLFormElement, input: HTMLInputElement, render: () => void): void {
  let pending: ReturnType<typeof setTimeout> | undefined;
  const now = (): void => {
    clearTimeout(pending);
    render();
  };
  form.addEventListener("submit", event => {
    event.preventDefault();
    now();
  });
  input.addEventListener("change", now);
  input.addEventListener("input", () => {
    clearTimeout(pending);
    pending = setTimeout(render, 400);
  });
  for (const button of form.querySelectorAll(".amount-examples button")) {
    if (!(button instanceof HTMLButtonElement)) continue;
    button.addEventListener("click", () => {
      input.value = button.value;
      now();
    });
    button.disabled = false;
  }
  input.disabled = false;
  form.removeAttribute("aria-busy");
}
