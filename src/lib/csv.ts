/**
 * Minimal RFC 4180 CSV reader: comma-separated, double-quoted fields may hold commas, quotes
 * (`""`) and newlines. Accepts CRLF / LF and a leading UTF-8 BOM (Excel's "CSV UTF-8" export).
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim()));
}

/** Line break between CSV records, as RFC 4180 and Excel expect. */
const CSV_RECORD_SEPARATOR = "\r\n";

/** A field quoted only when it holds a comma, quote or line break (quotes doubled). */
function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * RFC 4180 CSV text for `rows`, the counterpart of {@link parseCsv}. Starts with a UTF-8 BOM so Excel
 * reads Chinese text correctly instead of guessing the system code page.
 */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return (
    "﻿" +
    rows.map((row) => row.map(csvField).join(",")).join(CSV_RECORD_SEPARATOR) +
    CSV_RECORD_SEPARATOR
  );
}
