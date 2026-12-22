// Export derivati delle pagine: valori numerici senza formattazione locale o arrotondamento da grafico.
// Il data URL non apre risorse da revocare e resta valido anche dopo un cambio di tema.
import { escapeHtml } from "./text.ts";

export type CsvCell = string | number | null;

export interface CsvFile {
  readonly filename: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly CsvCell[])[];
}

// Un testo che comincia con =, +, -, @, tabulazione o a capo un foglio di calcolo lo legge come una
// formula: le etichette vengono dalle fonti, non da noi, e un apostrofo davanti le lascia testo
// (OWASP, «CSV injection»). I numeri restano numeri, anche negativi; una stringa che è solo un
// numero con il segno non si tocca.
export function inertCsvText(text: string): string {
  return /^[=+\-@\t\r]/.test(text) && !/^[-+]?[\d.,]+$/.test(text) ? `'${text}` : text;
}

function csvCell(value: CsvCell): string {
  const text = value === null ? "" : typeof value === "string" ? inertCsvText(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function serializeCsv(file: CsvFile): string {
  return [file.head, ...file.rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function csvDownloadMarkup(file: CsvFile, label: string): string {
  const href = `data:text/csv;charset=utf-8,${encodeURIComponent(`\ufeff${serializeCsv(file)}`)}`;
  return `<p><a download="${escapeHtml(file.filename)}" href="${href}">${escapeHtml(label)}</a></p>`;
}
