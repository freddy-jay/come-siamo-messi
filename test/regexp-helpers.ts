// Un testo dentro un'espressione regolare, con tutti i caratteri speciali protetti. Prima ogni test
// proteggeva solo quelli che il suo testo conteneva (il «?» di una domanda, il «.» di un file):
// funzionava, ma un carattere nuovo nel testo avrebbe cambiato il significato del pattern.
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
