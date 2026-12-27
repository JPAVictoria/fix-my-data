import assert from "node:assert/strict";
import test from "node:test";
import { compare, explainReasons, levelFor, prepare } from "../lib/matching/score.js";

const PREFIXES = ["TSMB - "];
const run = (a, b, prefixes = PREFIXES) => {
  const left = prepare(a, prefixes);
  const right = prepare(b, prefixes);
  const result = compare(left, right);
  return { ...result, reasons: explainReasons(left, right, result) };
};

// Section 5.6 of the spec, verbatim.
const EXPECTED = [
  ["Matcha Powder", "Matcha Powder", 100, "match"],
  ["jasmine  RICE", "Jasmine Rice", 99, "likely"],
  ["Rice Jasmine", "Jasmine Rice", 98, "likely"],
  ["Oat Milk", "Oatmilk", 97, "likely"],
  ["Biscoff Cookie", "TSMB - Biscoff Cookie", 95, "likely"],
  ["Vanila Syrup", "Vanilla Syrup", 93, "likely"],
  ["Smores Brownie", "TSMB - Smores Brownies", 89, "review"],
  ["Cold Brew Concentrate", "Geisha Cold Brew Concentrate", 80, "review"],
  ["Cold Brew Concentrate", "Cold Brew Concentrate 1", 79, "review"],
  ["Dark Chocolate Sauce", "White Chocolate Sauce", 71, "review"],
  ["Jar - Fudgy Bites", "TSMB - Fudgy Brownie Jar", 61, "review"],
  ["Oatmilk", "Banana Oatmilk", 58, "none"],
  ["Brazil Beans", "Geisha Beans", 50, "none"],
];

for (const [a, b, percent, level] of EXPECTED) {
  test(`${a} / ${b} = ${percent}%`, () => {
    assert.equal(run(a, b).percent, percent);
    assert.equal(run(b, a).percent, percent, "the score is the same in both directions");
    assert.equal(levelFor(percent), level);
  });
}

const REASON_CASES = [
  ["JASMINE RICE", "Jasmine Rice", ["capitalization"]],
  ["jasmine  RICE", "Jasmine Rice", ["capitalization", "spaces"]],
  ["Oat Milk", "Oatmilk", ["spaces"]],
  ["S'mores", "Smores", ["punctuation"]],
  ["Piña", "Pina", ["punctuation"]],
  ["Vanila Syrup", "Vanilla Syrup", ["typo"]],
  ["Brownie", "Brownies", ["plural"]],
  ["Rice Jasmine", "Jasmine Rice", ["order"]],
  ["Biscoff Cookie", "TSMB - Biscoff Cookie", ["prefixMissing"]],
  ["TSMB - Biscoff Cookie", "Biscoff Cookie", ["prefixExtra"]],
  ["Smores Brownie", "TSMB - Smores Brownies", ["prefixMissing", "plural"]],
  ["Oatmilk", "Banana Oatmilk", ["extraWord"]],
  ["Dark Chocolate Sauce", "White Chocolate Sauce", ["differentWord"]],
  ["Cold Brew Concentrate", "Cold Brew Concentrate 1", ["differentNumber"]],
];
for (const [a, b, reasons] of REASON_CASES) {
  test(`reasons for ${a} / ${b}`, () => assert.deepEqual(run(a, b).reasons, reasons));
}

test("different numbers never score above 79%", () => {
  assert.ok(run("Syrup 1.5 L", "Syrup 15 L").percent <= 79);
  assert.ok(run("Large Paper Cups 1000", "Large Paper Cups 1001").percent <= 79);
  assert.ok(run("Large Paper Cups 500ml", "Large Paper Cups 550ml").percent <= 79);
});

test("names of 3 characters or fewer only match in the simple cases", () => {
  assert.equal(run("pcs", "pc").percent, 0);
  assert.equal(run("PCS", "pcs").percent, 99);
  assert.equal(run("pcs", "pcs").percent, 100);
});

test("a prefix written slightly differently is still recognised", () => {
  assert.equal(run("Biscoff Cookie", "TSMB-Biscoff Cookie").percent, 95);
});

test("names made only of symbols do not match each other", () => {
  assert.equal(run("---", "???").percent, 0);
});
