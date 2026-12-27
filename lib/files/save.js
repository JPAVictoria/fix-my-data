import { REASONS } from "../matching/reasons.js";
import { encodeCsv, patchCsv, writeCsv } from "./csv.js";
import { patchWorkbook, readSheet, writeWorkbook } from "./xlsx.js";

const TYPES = {
  csv: "text/csv;charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const baseName = (name) => name.replace(/\.[^.]+$/, "");

/** Every row of the original as text, blank rows included, for changing file type. */
function allRows(opened, sheet) {
  if (opened.type === "csv") {
    return opened.source.parsed.lines.map((line) => line.map((field) => field.value));
  }
  const { book } = opened.source;
  const grid = [];
  for (const row of readSheet(book, book.sheets[sheet].path)) grid[row.number - 1] = row.cells;
  return Array.from(grid, (cells) => cells ?? []);
}

/** Section 8: the original file with the approved changes. `edits`: { rowNumber, column, value }. */
export function correctedFile(opened, sheet, edits, format) {
  const name = `${baseName(opened.name)}_fixed.${format}`;
  let bytes;
  if (format === opened.type && format === "xlsx") {
    const { book } = opened.source;
    bytes = patchWorkbook(book, book.sheets[sheet].path, edits);
  } else if (format === opened.type) {
    const { text, parsed } = opened.source;
    const positions = edits.map((edit) => ({
      line: edit.rowNumber - 1,
      field: edit.column,
      value: edit.value,
    }));
    bytes = encodeCsv(patchCsv(text, parsed, positions));
  } else {
    const rows = allRows(opened, sheet).map((row) => [...row]);
    for (const edit of edits) rows[edit.rowNumber - 1][edit.column] = edit.value;
    if (format === "csv") {
      const width = Math.max(...rows.map((row) => row.length));
      bytes = encodeCsv(writeCsv(rows.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ""))));
    } else {
      bytes = writeWorkbook(rows);
    }
  }
  return { name, bytes, type: TYPES[format] };
}

/** Section 8: what was found and decided. `entries`: { item, status, final }. */
export function changeReport(opened, entries, format) {
  const header = ["Row", "Column", "Original value", "Suggested value", "Final value", "Match %", "Reason", "Status"];
  const rows = entries.map(({ item, status, final }) => [
    item.rowNumber ?? "",
    item.columnName,
    item.original,
    item.suggested ?? "",
    final,
    item.percent ?? "",
    item.reasons.map((id) => REASONS[id]).join(", "),
    status,
  ]);
  const table = [header, ...rows];
  return {
    name: `${baseName(opened.name)}_changes.${format}`,
    bytes: format === "csv" ? encodeCsv(writeCsv(table)) : writeWorkbook(table, "Changes"),
    type: TYPES[format],
  };
}
