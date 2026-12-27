import assert from "node:assert/strict";
import test from "node:test";
import { findPrefixes, quickScan } from "../lib/matching/columns.js";
import { runCheck, valuesForChoice } from "../lib/matching/check.js";

const sheet = (names, ...data) => ({
  columns: names.map((name, index) => ({ name, index })),
  rows: data.map((cells, i) => ({ number: i + 2, cells })),
});
const names = (...values) => sheet(["name"], ...values.map((value) => [value]));
const byOriginal = (result, value) => result.items.find((item) => item.original === value);
const NAME = [{ index: 0, listIndex: 0 }];
const TSMB = [{ columnName: "name", prefix: "TSMB - " }];

test("groups suggest the most used spelling", () => {
  const file = names("Vanilla Syrup", "Vanilla Syrup", "Vanila Syrup");
  const item = byOriginal(runCheck({ file, mode: "within", columns: NAME }), "Vanila Syrup");
  assert.equal(item.suggested, "Vanilla Syrup");
  assert.equal(item.percent, 93);
  assert.deepEqual(item.reasons, ["typo"]);
});

test("a name that only repeats exactly is a match, not an unknown name", () => {
  const item = runCheck({ file: names("Oat Milk", "Oat Milk"), mode: "within", columns: NAME }).items[0];
  assert.deepEqual([item.level, item.percent, item.reasons], ["match", 100, ["duplicate"]]);
});

test("a tie leaves the choice to the user", () => {
  const file = names("Vanilla Syrup", "Vanila Syrup");
  const result = runCheck({ file, mode: "within", columns: NAME });
  assert.equal(result.groups.length, 1);
  for (const item of result.items) {
    assert.equal(item.suggested, null);
    assert.equal(item.tie, result.groups[0].id);
    assert.ok(item.actionable);
  }
  assert.deepEqual(
    valuesForChoice(result.groups[0], "Vanilla Syrup", [], result.cutoffs).sort(),
    ["Vanila Syrup", "Vanilla Syrup"],
  );
});

test("A~B and B~C does not join A and C", () => {
  const file = names("abcdefghij", "abcdefghij", "abcdefghij", "abcdefghix", "abcdefghix", "abcdefgyyx");
  const result = runCheck({ file, mode: "within", columns: NAME });
  for (const item of result.items) {
    if (item.original === "abcdefgyyx") assert.notEqual(item.suggested, "abcdefghij");
  }
});

test("every group suggestion matches its suggested name directly", () => {
  const file = names("Oat Milk", "Oat Milk", "Oatmilk", "Oatmilks", "Oat Milk Bar", "Goat Milk");
  const result = runCheck({ file, mode: "within", columns: NAME });
  for (const item of result.items) {
    if (item.suggested && item.suggested !== item.original) assert.ok(item.percent >= 60);
  }
});

test("close candidates are always Needs review", () => {
  const file = names("Cold Brew Concentrate");
  const list = names("Geisha Cold Brew Concentrate", "Cold Brew Concentrate 1");
  const item = runCheck({ file, list, mode: "list", columns: NAME }).items[0];
  assert.equal(item.level, "review");
  assert.ok(item.reasons.includes("multiple"));
  assert.deepEqual(item.candidates.map((one) => one.percent), [80, 79]);
});

test("the list wins over a group in Do both, and leftovers are grouped", () => {
  const file = names("Vanila Syrup", "Vanila Syrup", "Zesty Lemon Bar", "Zesty Lemon Bar", "Zesty Lemn Bar");
  const list = names("Vanilla Syrup");
  const result = runCheck({ file, list, mode: "both", columns: NAME });
  assert.equal(byOriginal(result, "Vanila Syrup").suggested, "Vanilla Syrup");
  const grouped = byOriginal(result, "Zesty Lemn Bar");
  assert.equal(grouped.suggested, "Zesty Lemon Bar");
  assert.ok(grouped.reasons.includes("notInList"));
});

test("an alias applies only to its own column", () => {
  const file = sheet(["unit", "name"], ["pcs", "pcs"]);
  const aliases = [{ columnName: "unit", fromValueCleaned: "pcs", toValue: "piece" }];
  const result = runCheck({
    file,
    mode: "within",
    columns: [{ index: 0 }, { index: 1 }],
    aliases,
  });
  assert.equal(result.items[0].suggested, "piece");
  assert.equal(result.items[0].percent, 100);
  assert.deepEqual(result.items[0].reasons, ["alias"]);
  assert.equal(result.items[1].suggested, null);
});

test("duplicates, related columns, missing names and blanks are reported", () => {
  const file = sheet(
    ["name", "type"],
    ["Matcha Powder", "Tea"],
    ["Matcha Powder", "Beverage"],
    ["", "Tea"],
    ["Brown Sugar", "Tea"],
    ["Oat Bar", "Beverage"],
    ["Rye Loaf", "Tea"],
  );
  const list = sheet(["name", "type"], ["Matcha Powder", "Tea"], ["Espresso Beans", "Coffee"], ["Rye Loaf", "Coffee"]);
  const result = runCheck({ file, list, mode: "list", columns: NAME });
  assert.deepEqual(result.items[0].reasons, ["duplicate", "related"]);
  assert.equal(result.items[2].level, "blank");
  assert.deepEqual(byOriginal(result, "Brown Sugar").reasons, ["notInList"]);
  const missing = result.items.filter((item) => item.level === "missing");
  assert.deepEqual(missing.map((item) => item.suggested), ["Espresso Beans"]);
});

test("prefixes are found at 5 names, not 4", () => {
  const four = ["Cookie", "Brownie", "Bar", "Cake"].map((name) => `TSMB - ${name}`);
  assert.deepEqual(findPrefixes([four]), []);
  assert.deepEqual(findPrefixes([[...four, "TSMB - Tart"]]), [{ prefix: "TSMB - ", count: 5 }]);
  assert.deepEqual(findPrefixes([[...four, "TSMB - Tart"]], ["TSMB - "]), []);
});

test("quick scan counts text issues and leaves numbers alone", () => {
  const file = sheet(["name", "qty"], ["Vanila Syrup", "1"], ["Vanilla Syrup", "2"], ["Brownie", "00123"]);
  const [name, qty] = quickScan(file, null);
  assert.equal(name.issues, 2);
  assert.equal(qty.type, "number");
  assert.equal(qty.issues, 0);
});

test("1,000 names against a 2,000 row list is quick and repeatable", () => {
  const parts = [
    ["Dark", "White", "Milk", "Salted", "Roasted", "Iced", "Banana", "Geisha", "Brazil", "Vanilla"],
    ["Chocolate", "Caramel", "Matcha", "Coffee", "Almond", "Oat", "Lemon", "Biscoff", "Jasmine", "Cocoa"],
    ["Sauce", "Syrup", "Powder", "Cookie", "Brownie", "Beans", "Cake", "Tart", "Milk", "Bar"],
  ];
  const all = [];
  for (const a of parts[0]) for (const b of parts[1]) for (const c of parts[2]) all.push(`${a} ${b} ${c}`);
  const file = names(...all.map((name, i) => (i % 3 ? name : name.replace("e", ""))));
  const list = names(...all.map((name) => `TSMB - ${name}`), ...all.map((name) => `${name} Large`));
  const input = { file, list, mode: "both", columns: NAME, prefixes: TSMB };
  const start = performance.now();
  const first = runCheck(input);
  const elapsed = performance.now() - start;
  assert.deepEqual(runCheck(input), first);
  assert.ok(elapsed < 15000, `took ${Math.round(elapsed)} ms`);
  process.stdout.write(`# full-size check: ${Math.round(elapsed)} ms\n`);
});
