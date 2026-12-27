import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { unzipSync } from "fflate";
import { FileProblem, MAX_ROWS, openFile } from "../lib/files/load.js";
import { changeReport, correctedFile } from "../lib/files/save.js";

const encode = (text) => new TextEncoder().encode(text);
const decode = (bytes) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
const readCsv = (text) => openFile("a.csv", encode(text)).read(0, MAX_ROWS);
const problem = (run, pattern) =>
  assert.throws(run, (error) => error instanceof FileProblem && pattern.test(error.message));

const fixture = () => new Uint8Array(readFileSync(new URL("fixtures/products.xlsx", import.meta.url)));

test("row 1 must hold a unique name for every column with data", () => {
  problem(() => readCsv("\na,b\n1,2\n"), /Row 1 is empty/);
  problem(() => readCsv("a,b,\n1,2,3\n"), /Column C has no name in row 1/);
  problem(() => readCsv("name,Name\n1,2\n"), /Columns A and B are both named/);
  problem(() => readCsv("a,b\n"), /no data/);
  assert.deepEqual(readCsv("a,b,\n1,2,\n").columns.map((one) => one.name), ["a", "b"]);
});

test("1,000 data rows are accepted and 1,001 are rejected with the count", () => {
  const rows = (count) => `name\n${Array.from({ length: count }, (_, i) => `Item ${i}`).join("\n")}\n\n\n`;
  assert.equal(readCsv(rows(1000)).rows.length, 1000);
  problem(() => readCsv(rows(1001)), /1,001 data rows/);
});

test("unsupported, empty, damaged and protected files are explained", () => {
  problem(() => openFile("a.pdf", encode("x")), /not supported/);
  problem(() => openFile("a.csv", encode("")), /is empty/);
  problem(() => openFile("a.xlsx", encode("not a zip")), /damaged/);
  problem(() => openFile("a.csv", encode('name\n"open')), /never closed/);
  const locked = [0xd0, 0xcf, 0x11, 0xe0, ...[..."EncryptedPackage"].flatMap((c) => [c.charCodeAt(0), 0])];
  problem(() => openFile("a.xlsx", new Uint8Array(locked)), /password-protected/);
});

test("a corrected CSV changes only the approved field", () => {
  const text = 'name;code;note\r\n"Vanila Syrup";00123;"a;b ""c"""\r\n\r\nPiña;007;\r\n';
  const opened = openFile("products.csv", encode(text));
  assert.equal(opened.read(0, MAX_ROWS).rows[1].number, 4);
  const saved = correctedFile(opened, 0, [{ rowNumber: 2, column: 0, value: "Vanilla; Syrup" }], "csv");
  assert.equal(saved.name, "products_fixed.csv");
  assert.equal(decode(saved.bytes), "\uFEFF" + text.replace("Vanila Syrup", "Vanilla; Syrup"));
});

test("Excel cells are read the way Excel shows them", () => {
  const opened = openFile("products.xlsx", fixture());
  assert.deepEqual(opened.sheets.map((sheet) => sheet.name), ["Products", "Notes"]);
  const { rows } = opened.read(0, MAX_ROWS);
  assert.deepEqual(rows[0].cells.slice(0, 5), ["Biscoff Cookie", "00123", "pcs", "2026-01-02", "3"]);
  assert.equal(rows[2].cells[0], "Jalapeño & <Lime>");
  assert.deepEqual(rows[0].locked, [5]);
});

test("a corrected workbook changes one cell and keeps everything else", () => {
  const opened = openFile("products.xlsx", fixture());
  const edits = [{ rowNumber: 3, column: 0, value: "Vanilla <Syrup> & ñ" }];
  const saved = correctedFile(opened, 0, edits, "xlsx");
  const before = unzipSync(fixture());
  const after = unzipSync(saved.bytes);
  assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort());
  const changed = Object.keys(before).filter((path) => decode(before[path]) !== decode(after[path]));
  assert.deepEqual(
    changed.filter((path) => path !== "xl/workbook.xml"),
    ["xl/worksheets/sheet1.xml"],
  );
  const strip = (xml) => xml.replace(/<c r="A3"[\s\S]*?<\/c>/, "");
  const sheet = "xl/worksheets/sheet1.xml";
  assert.equal(strip(decode(after[sheet])), strip(decode(before[sheet])));

  const reread = openFile("x.xlsx", saved.bytes).read(0, MAX_ROWS);
  assert.equal(reread.rows[1].cells[0], "Vanilla <Syrup> & ñ");
});

test("files convert between Excel and CSV without losing zeros", () => {
  const csv = correctedFile(openFile("products.xlsx", fixture()), 0, [], "csv");
  assert.match(decode(csv.bytes), /Biscoff Cookie,00123,pcs,2026-01-02/);
  const opened = openFile("a.csv", encode("name,code\nPiña,00123\n"));
  const excel = correctedFile(opened, 0, [{ rowNumber: 2, column: 0, value: "Pina" }], "xlsx");
  assert.deepEqual(openFile("b.xlsx", excel.bytes).read(0, MAX_ROWS).rows[0].cells, ["Pina", "00123"]);
});

test("the change report lists each decision", () => {
  const item = {
    rowNumber: 2,
    columnName: "name",
    original: "Vanila Syrup",
    suggested: "Vanilla Syrup",
    percent: 93,
    reasons: ["typo"],
  };
  const report = changeReport({ name: "p.csv" }, [{ item, status: "Accepted", final: "Vanilla Syrup" }], "csv");
  assert.match(decode(report.bytes), /2,name,Vanila Syrup,Vanilla Syrup,Vanilla Syrup,93,Possible typo,Accepted/);
});
