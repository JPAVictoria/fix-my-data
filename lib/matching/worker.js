import { runCheck } from "./check.js";
import { columnType, countValues, findPrefixes, quickScan } from "./columns.js";

/** Quick scan plus prefixes found in each text column. */
function scan({ file, list, prefixes }) {
  const columns = quickScan(file, list, prefixes);
  const found = columns.flatMap((column) => {
    if (column.type !== "text") return [];
    const sets = [[...countValues(file.rows, column.index).keys()]];
    if (column.listIndex !== null) sets.push([...countValues(list.rows, column.listIndex).keys()]);
    if (columnType(sets.flat()) !== "text") return [];
    const known = prefixes.filter((one) => one.columnName === column.name).map((one) => one.prefix);
    return findPrefixes(sets, known).map((one) => ({ ...one, columnName: column.name, column: column.index }));
  });
  return { columns, found };
}

self.onmessage = ({ data: { task, input } }) => {
  self.postMessage(task === "scan" ? scan(input) : runCheck(input));
};
