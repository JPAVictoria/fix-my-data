import assert from "node:assert/strict";
import test from "node:test";
import { diff } from "../lib/diff.js";
import { runCheck } from "../lib/matching/check.js";
import {
  accept,
  bulkAcceptable,
  decide,
  editsFrom,
  emptyReview,
  filterItems,
  newDuplicates,
  noFilters,
  redo,
  undo,
} from "../lib/review.js";

const sheet = (values) => ({
  columns: [{ name: "name", index: 0 }],
  rows: values.map((value, i) => ({ number: i + 2, cells: [value] })),
});
const flavours = ["Biscoff Cookie", "Lemon Tart", "Walnut Bread", "Matcha Roll", "Carrot Cake", "Smores Brownie"];
const result = runCheck({
  file: sheet([...flavours, "Cold Brew Concentrate"]),
  list: sheet([
    ...flavours.map((name) => `TSMB - ${name}`),
    "Geisha Cold Brew Concentrate",
    "Cold Brew Concentrate 1",
  ]),
  mode: "list",
  columns: [{ index: 0, listIndex: 0 }],
  prefixes: [{ columnName: "name", prefix: "TSMB - " }],
});

test("every missing prefix is accepted in one action and undone in one action", () => {
  const filters = { ...noFilters, reason: "prefixMissing", onlyReason: true };
  const rows = bulkAcceptable(filterItems(result.items, {}, filters), {}, filters);
  assert.equal(rows.length, 6);
  const accepted = decide(emptyReview, rows.map((item) => accept(item)));
  assert.equal(editsFrom(result.items, accepted.decisions).length, 6);
  const undone = undo(accepted);
  assert.deepEqual(undone.decisions, {});
  assert.deepEqual(redo(undone).decisions, accepted.decisions);
});

test("bulk accept skips Needs review unless filtered, and always skips close calls", () => {
  const coldBrew = result.items.find((item) => item.original === "Cold Brew Concentrate");
  assert.equal(coldBrew.level, "review");
  const items = [coldBrew, { ...coldBrew, id: "x", reasons: ["extraWord"] }];
  assert.equal(bulkAcceptable(items, {}, noFilters).length, 0);
  assert.deepEqual(
    bulkAcceptable(items, {}, { ...noFilters, level: "review" }).map((item) => item.id),
    ["x"],
  );
});

test("pending rows are never edited", () => {
  assert.deepEqual(editsFrom(result.items, {}), []);
});

test("different originals sharing a final value are reported", () => {
  const changes = [accept(result.items[0], "Same"), accept(result.items[1], "Same")];
  const { decisions } = decide(emptyReview, changes);
  assert.deepEqual(newDuplicates(result.items, decisions, [0]), ["Same"]);
  assert.deepEqual(newDuplicates(result.items, {}, [0]), []);
});

test("differences are marked by letter for typos and by word otherwise", () => {
  const marked = (parts) => parts.filter((part) => part.changed).map((part) => part.text);
  const typo = diff("Vanila Syrup", "Vanilla Syrup");
  assert.deepEqual(marked(typo.a), []);
  assert.deepEqual(marked(typo.b), ["l"]);
  assert.equal(marked(diff("jasmine rice", "Jasmine Rice").b).join(""), "JR");
  const word = diff("Dark Chocolate", "White Chocolate");
  assert.deepEqual([marked(word.a), marked(word.b)], [["Dark"], ["White"]]);
  assert.deepEqual(marked(diff("Biscoff Cookie", "TSMB - Biscoff Cookie").b), ["TSMB - "]);
  for (const [a, b] of [["Jar - Fudgy Bites", "TSMB - Fudgy Brownie Jar"], ["a  b", "A b"], ["", "x"]]) {
    const parts = diff(a, b);
    assert.equal(parts.a.map((part) => part.text).join(""), a);
    assert.equal(parts.b.map((part) => part.text).join(""), b);
  }
});
