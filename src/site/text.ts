// Il testo che finisce dentro l'HTML: l'escape delle entità e l'accento rimesso alle
// etichette BDAP. È una foglia senza dipendenze — niente t`…`, niente DOM, niente stato —
// perché la usano sia le pagine nel browser sia i test che le importano sotto Node.
//
// Stava scritta cinque volte (format.ts e le quattro pagine) e le copie erano già diverse
// fra loro: una escapeva quattro caratteri invece di cinque, due avevano perso la
// conversione a stringa. Un escape dell'HTML che vale in un punto e non nell'altro è
// esattamente il tipo di differenza che nessuno nota finché non è un guaio, quindi da qui
// in poi ce n'è una sola.

// Le cinque sostituzioni dell'HTML. L'apostrofo c'è perché le etichette BDAP ne sono piene
// ("Competitivita'", "MONDOVI'") e finiscono anche dentro attributi scritti fra apici
// singoli. Il carattere arriva sempre dall'espressione regolare di escapeHtml, quindi
// l'ultimo ramo non si raggiunge: restituisce il carattere com'era, che è l'unica risposta
// possibile per una foglia che non conosce la gerarchia degli errori del portale.
function htmlEntity(character: string): string {
  switch (character) {
    case "&":
      return "&amp;";
    case "<":
      return "&lt;";
    case ">":
      return "&gt;";
    case '"':
      return "&quot;";
    case "'":
      return "&#39;";
    default:
      return character;
  }
}

// Il valore arriva anche come numero (un anno, una percentuale già formattata) o come null
// dove lo snapshot non pubblica il dato: si converte sempre, e null diventa stringa vuota,
// non la parola «null» stampata dentro la pagina.
export function escapeHtml(value: string | number | null | undefined = ""): string {
  return String(value ?? "").replace(/[&<>"']/g, htmlEntity);
}

// BDAP pubblica le etichette senza accenti: "Competitivita'", "mobilita'", "MONDOVI'".
// Qui rimettiamo l'accento giusto: è lo stesso testo della fonte, scritto in italiano
// corretto. Solo a, i, o, u: in italiano il loro accento non è ambiguo, mentre per la e
// servirebbe scegliere fra è ed é (perché, né) e non possiamo indovinarlo. Anche qui la
// vocale arriva dall'espressione regolare, quindi l'ultimo ramo non si raggiunge.
function accentedVowel(vowel: string): string {
  switch (vowel) {
    case "a":
      return "à";
    case "i":
      return "ì";
    case "o":
      return "ò";
    case "u":
      return "ù";
    case "A":
      return "À";
    case "I":
      return "Ì";
    case "O":
      return "Ò";
    case "U":
      return "Ù";
    default:
      return vowel;
  }
}

export function tidyLabel(value: string | number | null | undefined = ""): string {
  return String(value ?? "").replace(/([aiouAIOU])'(?=$|[\s,.;:)\]])/g, (_match: string, vowel: string) => accentedVowel(vowel));
}

export function escapeLabel(value: string | number | null | undefined = ""): string {
  return escapeHtml(tidyLabel(value));
}

// La ricerca nel menu del telefono confronta chiavi, non testi: minuscole, senza accenti,
// con l'apostrofo della tastiera al posto di quello tipografico e gli spazi ridotti a uno.
// Chi scrive "l'italia" sul telefono deve trovare "L’Italia cresce meno degli altri?", e chi
// scrive "sanita" deve trovare "Sanità". Sta qui, fra i testi, perché è una foglia senza DOM:
// i test la importano sotto Node.
export function searchKey(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
}

// Una pagina corrisponde quando ogni parola della ricerca compare nel suo testo, in
// qualunque ordine: "pubblico debito" trova "Debito pubblico". Una ricerca senza parole non
// trova niente, e la lunghezza minima la decide chi chiama.
export function matchesSearch(haystack: string, query: string): boolean {
  const words = searchKey(query)
    .split(" ")
    .filter(word => word !== "");
  const text = searchKey(haystack);
  return words.length > 0 && words.every(word => text.includes(word));
}
