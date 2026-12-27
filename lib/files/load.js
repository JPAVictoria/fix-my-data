import { decodeText, parseCsv } from "./csv.js";
import { columnLetters, openWorkbook, readSheet } from "./xlsx.js";

export const MAX_ROWS = 1000;
export const MAX_LIST_ROWS = 2000;

/** A problem with the file itself, with a message that can be shown to the user. */
export class FileProblem extends Error {}

const isBlankRow = (cells) => cells.every((value) => value.trim() === "");

/** Section 3: row 1 holds the column names, and the row limit is never applied silently. */
export function buildSheet(rows, maximum, label = "This file") {
  if (!rows.some((row) => !isBlankRow(row.cells))) {
    throw new FileProblem(`${label} is empty.`);
  }
  const header = rows.find((row) => row.number === 1)?.cells ?? [];
  if (isBlankRow(header)) {
    throw new FileProblem("Row 1 is empty. Put the column names in row 1 and upload again.");
  }
  const data = rows.filter((row) => row.number > 1 && !isBlankRow(row.cells));

  const width = Math.max(header.length, ...data.map((row) => row.cells.length));
  const columns = [];
  const seen = new Map();
  for (let index = 0; index < width; index += 1) {
    const name = (header[index] ?? "").trim();
    const letter = columnLetters(index);
    if (!name) {
      if (data.some((row) => (row.cells[index] ?? "").trim())) {
        throw new FileProblem(`Column ${letter} has no name in row 1. Add one and upload again.`);
      }
      continue;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      throw new FileProblem(
        `Columns ${seen.get(key)} and ${letter} are both named "${name}" in row 1. Give each column its own name and upload again.`,
      );
    }
    seen.set(key, letter);
    columns.push({ index, name });
  }
  if (!data.length) {
    throw new FileProblem(`${label} has column names but no data. Data starts at row 2.`);
  }
  if (data.length > maximum) {
    throw new FileProblem(
      `${label} has ${data.length.toLocaleString("en-US")} data rows. The maximum is ${maximum.toLocaleString("en-US")}. Split it into smaller files and upload again.`,
    );
  }
  return { columns, rows: data };
}

const startsWith = (bytes, ...signature) => signature.every((byte, i) => bytes[i] === byte);

/** An encrypted workbook is stored in the old Office container, not in a zip. */
function isEncrypted(bytes) {
  const marker = [..."EncryptedPackage"].flatMap((char) => [char.charCodeAt(0), 0]);
  for (let i = 0; i + marker.length <= bytes.length; i += 1) {
    if (marker.every((byte, k) => bytes[i + k] === byte)) return true;
  }
  return false;
}

/** Open an uploaded file. Returns its sheets, and `read(i, maximum)` to load one. */
export function openFile(name, bytes) {
  const extension = name.toLowerCase().match(/\.[^.]+$/)?.[0] ?? "";
  if (extension !== ".xlsx" && extension !== ".csv") {
    throw new FileProblem(`${name} is not supported. Upload an .xlsx or .csv file.`);
  }
  if (!bytes.length) throw new FileProblem(`${name} is empty.`);

  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) {
    throw new FileProblem(
      isEncrypted(bytes)
        ? `${name} is password-protected. Remove the password in Excel and upload again.`
        : `${name} is in the old Excel format. Save it as .xlsx and upload again.`,
    );
  }

  if (extension === ".csv") {
    if (startsWith(bytes, 0x50, 0x4b)) {
      throw new FileProblem(`${name} is an Excel file named .csv. Rename it to .xlsx and upload again.`);
    }
    const text = decodeText(bytes);
    if (text.includes("\0")) throw new FileProblem(`${name} is not a readable CSV file.`);
    let parsed;
    try {
      parsed = parseCsv(text);
    } catch {
      throw new FileProblem(`${name} is damaged: a quoted value is never closed.`);
    }
    return {
      name,
      type: "csv",
      sheets: [{ name, hidden: false }],
      source: { text, parsed },
      read(_, maximum) {
        const rows = parsed.lines.map((line, i) => ({
          number: i + 1,
          cells: line.map((field) => field.value),
          locked: [],
        }));
        return buildSheet(rows, maximum, name);
      },
    };
  }

  let book;
  try {
    book = openWorkbook(bytes);
  } catch {
    throw new FileProblem(`${name} is damaged or is not an Excel file. Open it in Excel, save it again, and retry.`);
  }
  if (!book.sheets.length) throw new FileProblem(`${name} has no sheets with data.`);
  return {
    name,
    type: "xlsx",
    sheets: book.sheets,
    source: { book },
    read(sheet, maximum) {
      let rows;
      try {
        rows = readSheet(book, book.sheets[sheet].path);
      } catch {
        throw new FileProblem(`${name} is damaged. Open it in Excel, save it again, and retry.`);
      }
      const label = book.sheets.length > 1 ? `Sheet "${book.sheets[sheet].name}"` : name;
      return buildSheet(rows, maximum, label);
    },
  };
}
