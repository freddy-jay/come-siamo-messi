// Export derivati delle pagine: valori numerici senza formattazione locale o arrotondamento da grafico.
// Il data URL non apre risorse da revocare e resta valido anche dopo un cambio di tema.
import { escapeHtml } from "./text.ts";

export type CsvCell = string | number | null;

export interface CsvFile {
  readonly filename: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly CsvCell[])[];
}

function csvCell(value: CsvCell): string {
  const text = value === null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function serializeCsv(file: CsvFile): string {
  return [file.head, ...file.rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function csvDownloadMarkup(file: CsvFile, label: string): string {
  const href = `data:text/csv;charset=utf-8,${encodeURIComponent(`\ufeff${serializeCsv(file)}`)}`;
  return `<p><a download="${escapeHtml(file.filename)}" href="${href}">${escapeHtml(label)}</a></p>`;
}
