import { clean } from "./clean.js";
import { compareAtLeast, prepare } from "./score.js";

const NUMBER = /^[-+]?[\d.,\s]*\d[\d.,\s]*%?$/;
const DATE =
  /^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})([ T]\d{1,2}:\d{2}(:\d{2})?)?$/;
const MINIMUM_NAMES_FOR_PREFIX = 5;

export const isBlank = (value) => value.trim() === "";

/** The different values in one column, in file order, with how often each appears. */
export function countValues(rows, index) {
  const counts = new Map();
  for (const row of rows) {
    const value = row.cells[index] ?? "";
    if (!isBlank(value)) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

export function columnType(values) {
  if (!values.length) return "empty";
  if (values.every((value) => DATE.test(value.trim()))) return "date";
  if (values.every((value) => NUMBER.test(value.trim()))) return "number";
  return "text";
}

/**
 * True when a column mostly holds a different value on each row, like a product name.
 * Repeats there are worth flagging. In a unit or type column they are normal.
 */
export function isNameColumn(counts) {
  let cells = 0;
  for (const count of counts.values()) cells += count;
  return cells > 0 && counts.size / cells >= 0.5;
}

/** Quick scan: how many different values look like another value in the same column. */
export function countSimilar(values, prefixes = []) {
  const names = values.map((value) => prepare(value, prefixes));
  const flagged = new Set();
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      if (flagged.has(i) && flagged.has(j)) continue;
      const result = compareAtLeast(names[i], names[j], 0.9);
      if (result && result.percent >= 90) {
        flagged.add(i);
        flagged.add(j);
      }
    }
  }
  return flagged;
}

export function pairedColumn(column, listColumns) {
  const wanted = column.name.trim().toLowerCase();
  return listColumns.find((other) => other.name.trim().toLowerCase() === wanted) ?? null;
}

/** Scan every column so the selection dialog can show samples and possible issues. */
export function quickScan(file, list, savedPrefixes = []) {
  return file.columns.map((column) => {
    const values = [...countValues(file.rows, column.index).keys()];
    const type = columnType(values);
    const pair = list ? pairedColumn(column, list.columns) : null;
    let issues = 0;
    if (type === "text") {
      const known = savedPrefixes
        .filter((saved) => saved.columnName === column.name)
        .map((saved) => saved.prefix);
      const flagged = countSimilar(values, known);
      if (pair) {
        const correct = countValues(list.rows, pair.index);
        values.forEach((value, i) => {
          if (!correct.has(value)) flagged.add(i);
        });
      }
      issues = flagged.size;
    }
    return {
      index: column.index,
      name: column.name,
      samples: values.slice(0, 3),
      type,
      issues,
      listIndex: pair?.index ?? null,
    };
  });
}

const DELIMITED = /^(\S.{0,18}?(?:\s+[-–—:|/]\s*|[-–—:|/]\s+))\S/u;

/**
 * Look for text that starts at least 5 names. Two kinds count: text ending in a divider
 * ("TSMB - "), and first words that leave another existing name once removed.
 * The user still has to confirm each one before it is used.
 */
export function findPrefixes(valueSets, known = []) {
  const knownCleaned = new Set(known.map(clean));
  const found = new Map();
  const all = new Set(valueSets.flat().map(clean));

  const note = (prefix, value) => {
    const cleaned = clean(prefix);
    if (!cleaned || knownCleaned.has(cleaned) || /^[\p{N} ]+$/u.test(cleaned)) return;
    if (!found.has(cleaned)) found.set(cleaned, { spellings: new Map(), names: new Set() });
    const entry = found.get(cleaned);
    entry.spellings.set(prefix, (entry.spellings.get(prefix) ?? 0) + 1);
    entry.names.add(value);
  };

  for (const value of new Set(valueSets.flat())) {
    const delimited = value.match(DELIMITED);
    if (delimited) {
      note(delimited[1], value);
      continue;
    }
    const words = [...value.matchAll(/\S+/g)];
    for (let k = 1; k <= 2 && k < words.length; k += 1) {
      const rest = value.slice(words[k].index);
      if (all.has(clean(rest))) note(value.slice(0, words[k].index), value);
    }
  }

  return [...found.values()]
    .filter((entry) => entry.names.size >= MINIMUM_NAMES_FOR_PREFIX)
    .map((entry) => ({
      prefix: [...entry.spellings].sort((a, b) => b[1] - a[1])[0][0],
      count: entry.names.size,
    }))
    .sort((a, b) => b.count - a.count || a.prefix.localeCompare(b.prefix));
}
