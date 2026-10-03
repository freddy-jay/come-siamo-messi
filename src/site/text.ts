// Il testo che finisce dentro l'HTML: l'escape delle entità, l'accento rimesso alle
// etichette BDAP e il segno meno dei numeri. È una foglia senza dipendenze — niente t`…`,
// niente DOM, niente stato — perché la usano sia le pagine nel browser sia i test che le
// importano sotto Node.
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

// Il segno meno di un numero è il meno tipografico (U+2212), non il trattino. Intl.NumberFormat
// scrive "-1,1 mld €" in italiano e "-€5" in inglese, mentre /lavoro scriveva già "−804 mila" a
// mano: sulla stessa pagina c'erano due segni per la stessa cosa. Ogni numero del sito si formatta
// con numberFormat, che cambia solo il pezzo che Intl stesso chiama segno meno (formatToParts):
// il resto, cifre, separatori, valuta e segno più, resta quello della lingua.
//
// Il separatore delle migliaia c'è sempre (useGrouping: "always"). L'italiano di Intl lo mette
// solo da cinque cifre in su: scriveva "3095,9 mld €" e, due righe sotto, "12.000 €", cioè due
// modi di scrivere lo stesso genere di numero sulla stessa pagina. In inglese non cambia niente:
// l'inglese raggruppa già le quattro cifre ("3,095.9"). Chi ha una ragione per non raggruppare
// lo chiede con useGrouping: false.
//
// Fra la cifra e la sua unità ("324 mila", "3.095,9 mld €") lo spazio è indivisibile (U+00A0),
// scritto \u00a0 dentro il testo: con uno spazio normale la riga andava a capo fra il numero e la
// parola, e su /lavoro a 820 e 1280px si leggeva "324" su una riga e "mila" sotto.
// test/numbers.test.ts cerca nei moduli le unità staccate da uno spazio normale.
export const MINUS = "\u2212";

// Un numero e la sua unit\u00e0 non vanno a capo separati: "+55,4 / punti" o "30.000 / \u20ac" in fondo a
// una riga si leggono male. Fra i due c'\u00e8 lo spazio che non va a capo (U+00A0, quello che Intl
// scrive gi\u00e0 prima del simbolo dell'euro); il design system non ne chiede un altro.
// unbreakable lo mette al posto di ogni spazio di una cifra formattata con la sua unit\u00e0
// ("3,1 mld \u20ac", "23,4 milioni"): si usa solo su stringhe che sono un numero e la sua unit\u00e0.
export const NBSP = "\u00a0";

export function unbreakable(text: string): string {
  return text.replace(/ /g, NBSP);
}

export interface NumberFormat {
  readonly format: (value: number) => string;
}

export function numberFormat(locale: string, options: Intl.NumberFormatOptions = {}): NumberFormat {
  const formatter = new Intl.NumberFormat(locale, { useGrouping: "always", ...options });
  return Object.freeze({
    format: (value: number): string =>
      formatter
        .formatToParts(value)
        .map(part => (part.type === "minusSign" ? MINUS : unbreakable(part.value)))
        .join("")
  });
}
