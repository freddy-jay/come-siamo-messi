// Lettore indipendente usato dai test degli export, compresi nomi con virgole, virgolette e a capo.
export function csvRows(text: string): readonly (readonly string[])[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const csv = text.replace(/^\ufeff/, "");
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index] ?? "";
    if (char === '"') {
      if (quoted && csv[index + 1] === '"') {
        field += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (!quoted && char === ",") {
      row.push(field);
      field = "";
    } else if (!quoted && (char === "\n" || char === "\r")) {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      if (char === "\r" && csv[index + 1] === "\n") index += 1;
    } else field += char;
  }
  if (field !== "" || row.length) rows.push([...row, field]);
  return rows;
}
