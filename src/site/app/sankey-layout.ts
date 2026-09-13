// Labels keep every word. Oversized words may wrap between characters, without ellipses.
export function wrapSankeyLabel(text: string, width: number, measure: (text: string) => number): readonly string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/u)) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate) <= width) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (line && measure(line + character) > width) {
        lines.push(line);
        line = character;
      } else line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export interface SankeyRowSize {
  readonly value: number;
  readonly labelHeight: number;
}

// ECharts scales all columns by a common factor. Reserve half the usable height for
// labels; the weight floor then guarantees their height even beside large flows.
// These weights are presentation-only. Labels/tooltips must retain the original value.
export function sizeSankeyColumns(
  columns: readonly (readonly SankeyRowSize[])[],
  minimumHeight: number,
  gap: number
): { readonly height: number; readonly minimumWeightPerPixel: number } {
  const count = Math.max(1, ...columns.map(column => column.length));
  const labels = Math.max(1, ...columns.map(column => column.reduce((sum, item) => sum + item.labelHeight, 0)));
  const padding = 30;
  const height = Math.max(minimumHeight, labels * 2 + gap * (count - 1) + padding);
  const usable = height - padding - gap * (count - 1);
  const total = Math.max(1, ...columns.map(column => column.reduce((sum, item) => sum + Math.max(0, item.value), 0)));
  return { height, minimumWeightPerPixel: total / (usable - labels) };
}
