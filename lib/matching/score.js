import { distance } from "fastest-levenshtein";
import { clean, cleanKeepCase, numberKey, stripAccents } from "./clean.js";
import { sortReasons } from "./reasons.js";

export const DEFAULT_CUTOFFS = { review: 60, likely: 90 };

const WORD_PAIR_MINIMUM = 0.75;
const PREFIX_DEDUCTION = 0.05;
const SHORT_NAME_LENGTH = 3;

/** Turn a fraction into a whole percent. The epsilon hides floating point noise. */
export function toPercent(fraction) {
  return Math.round(fraction * 100 + 1e-9);
}

export function levelFor(percent, cutoffs = DEFAULT_CUTOFFS) {
  if (percent >= 100) return "match";
  if (percent >= cutoffs.likely) return "likely";
  if (percent >= cutoffs.review) return "review";
  return "none";
}

function describe(value) {
  const cleaned = clean(value);
  const words = cleaned ? cleaned.split(" ") : [];
  return {
    value,
    cleaned,
    words,
    joined: words.join(""),
    sorted: [...words].sort().join(" "),
    numbers: numberKey(cleaned),
    letters: countLetters(cleaned),
  };
}

/**
 * Do the per-name work once, so comparing thousands of pairs stays fast.
 * `prefixes` are the known prefixes for the column being checked.
 */
export function prepare(value, prefixes = []) {
  const name = describe(value);
  let best = null;
  for (const prefix of prefixes) {
    const cleanedPrefix = clean(prefix);
    if (!cleanedPrefix || !name.cleaned.startsWith(`${cleanedPrefix} `)) continue;
    if (best && best.cleaned.length >= cleanedPrefix.length) continue;
    best = { prefix, cleaned: cleanedPrefix };
  }
  if (!best) return { ...name, prefix: null, withoutPrefix: null };
  return {
    ...name,
    prefix: best.prefix,
    withoutPrefix: describe(removePrefix(value, best)),
  };
}

function removePrefix(value, { prefix, cleaned }) {
  if (value.toLowerCase().startsWith(prefix.toLowerCase())) {
    return value.slice(prefix.length).trimStart();
  }
  // Written differently from the saved prefix, such as "TSMB-Cookie" for "TSMB - ".
  let end = 1;
  while (end < value.length && clean(value.slice(0, end)) !== cleaned) end += 1;
  return value.slice(end).replace(/^[^\p{L}\p{N}]+/u, "");
}

const BUCKETS = 32;

/** How many of each letter a name has, used to rule out hopeless pairs cheaply. */
function countLetters(text) {
  const counts = new Uint8Array(BUCKETS);
  for (let i = 0; i < text.length; i += 1) {
    const bucket = text.charCodeAt(i) % BUCKETS;
    if (counts[bucket] < 255) counts[bucket] += 1;
  }
  return counts;
}

/** The highest score two names could possibly get. Never lower than the real score. */
function highestPossible(a, b) {
  if (a.joined === b.joined) return 1;
  if (a.cleaned.length > 255 || b.cleaned.length > 255) return 1;
  let shared = 0;
  for (let i = 0; i < BUCKETS; i += 1) {
    shared += a.letters[i] < b.letters[i] ? a.letters[i] : b.letters[i];
  }
  const letters = shared / Math.max(a.cleaned.length, b.cleaned.length, 1);
  const words =
    (2 * Math.min(a.words.length, b.words.length)) / Math.max(a.words.length + b.words.length, 1);
  return (letters + words) / 2;
}

/** Same as `compare`, but returns null early when the pair cannot reach `minimum` (0 to 1). */
export function compareAtLeast(a, b, minimum) {
  const onePrefix = Boolean(a.prefix) !== Boolean(b.prefix);
  const left = onePrefix ? (a.withoutPrefix ?? a) : a;
  const right = onePrefix ? (b.withoutPrefix ?? b) : b;
  // The small margin keeps rounding from ever dropping a pair that would qualify.
  if (highestPossible(left, right) < minimum - 0.006) return null;
  return compare(a, b);
}

function similarity(a, b) {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 1 : 1 - distance(a, b) / longest;
}

function wordSimilarity(a, b) {
  if (a === b) return 1;
  if (numberKey(a) !== numberKey(b)) return 0;
  return similarity(a, b);
}

/** Pair each word with its closest unused word in the other name, best pairs first. */
function pairWords(wordsA, wordsB) {
  const options = [];
  for (let i = 0; i < wordsA.length; i += 1) {
    for (let j = 0; j < wordsB.length; j += 1) {
      const score = wordSimilarity(wordsA[i], wordsB[j]);
      if (score >= WORD_PAIR_MINIMUM) options.push({ i, j, score });
    }
  }
  options.sort(
    (x, y) =>
      y.score - x.score ||
      Math.abs(x.i - x.j) - Math.abs(y.i - y.j) ||
      x.i - y.i ||
      x.j - y.j,
  );
  const usedA = new Set();
  const usedB = new Set();
  const pairs = [];
  for (const option of options) {
    if (usedA.has(option.i) || usedB.has(option.j)) continue;
    usedA.add(option.i);
    usedB.add(option.j);
    pairs.push(option);
  }
  pairs.sort((x, y) => x.i - y.i);
  return {
    pairs,
    extraA: wordsA.filter((_, i) => !usedA.has(i)),
    extraB: wordsB.filter((_, j) => !usedB.has(j)),
  };
}

/** Score two names whose prefixes, if any, have already been dealt with. */
function compareCore(a, b) {
  if (a.value === b.value) return { score: 1, kind: "exact" };

  if (a.cleaned && a.cleaned === b.cleaned) return { score: 0.99, kind: "cleaned" };

  const sameNumbers = a.numbers === b.numbers;
  if (a.joined && a.joined === b.joined) {
    // "1.5 L" and "15 L" are equal once spaces go, but they are not the same size.
    return sameNumbers
      ? { score: 0.97, kind: "joined" }
      : { score: 0.79, kind: "joined", limit: "numbers" };
  }

  if (a.joined.length <= SHORT_NAME_LENGTH || b.joined.length <= SHORT_NAME_LENGTH) {
    return { score: 0, kind: "short" };
  }

  const letters = Math.max(
    similarity(a.cleaned, b.cleaned),
    similarity(a.sorted, b.sorted),
  );
  const words = pairWords(a.words, b.words);
  const total = words.pairs.reduce((sum, pair) => sum + pair.score, 0);
  const wordScore = (2 * total) / (a.words.length + b.words.length);
  const raw = (letters + wordScore) / 2;

  let cap = 0.98;
  let limit = "notSimple";
  if (words.extraA.length || words.extraB.length) {
    cap = 0.89;
    limit = "extraWord";
  }
  if (words.extraA.length && words.extraB.length) {
    cap = 0.79;
    limit = "bothExtra";
  }
  if (!sameNumbers) {
    cap = 0.79;
    limit = "numbers";
  }

  return {
    score: Math.min(raw, cap),
    kind: "fuzzy",
    letters,
    words: wordScore,
    raw,
    limit: raw > cap ? limit : null,
    pairing: words,
  };
}

/** Compare two prepared names. Returns the score and how it was reached. */
export function compare(a, b) {
  const onePrefix = Boolean(a.prefix) !== Boolean(b.prefix);
  if (onePrefix && a.value !== b.value) {
    const result = compareCore(a.withoutPrefix ?? a, b.withoutPrefix ?? b);
    const score = Math.max(0, result.score - PREFIX_DEDUCTION);
    return {
      ...result,
      score,
      percent: toPercent(score),
      prefix: { side: a.prefix ? "original" : "suggested", value: a.prefix ?? b.prefix },
    };
  }
  const result = compareCore(a, b);
  return { ...result, percent: toPercent(result.score), prefix: null };
}

const isPlural = (one, many) =>
  many === `${one}s` ||
  many === `${one}es` ||
  (one.endsWith("y") && many === `${one.slice(0, -1)}ies`);

const punctuationOf = (value) => value.replace(/[\p{L}\p{N}\p{M}\s]/gu, "");
const lowerNfc = (value) => value.normalize("NFC").toLowerCase();
const hasAccentDifference = (a, b) => {
  const marks = (value) => lowerNfc(value).normalize("NFD").replace(/[^\p{M}]/gu, "");
  return marks(a) !== marks(b);
};

/**
 * Compare letter case with spaces ignored. "Oat Milk" and "Oatmilk" only differ in case
 * because a word was joined, so letters that start a word in either name are skipped
 * when the two names are split into words differently.
 */
function hasCaseDifference(a, b) {
  const read = (value) => {
    const cased = cleanKeepCase(value);
    const letters = [];
    for (let i = 0; i < cased.length; i += 1) {
      if (cased[i] !== " ") letters.push({ letter: cased[i], start: i > 0 && cased[i - 1] === " " });
    }
    return letters;
  };
  const x = read(a);
  const y = read(b);
  return x.some((one, i) => {
    const other = y[i];
    return other && one.letter !== other.letter && one.start === other.start;
  });
}

/** Explain, in reason ids, why `original` and `suggested` are not written the same. */
export function explainReasons(original, suggested, result) {
  const reasons = [];
  if (result.prefix) {
    reasons.push(result.prefix.side === "suggested" ? "prefixMissing" : "prefixExtra");
  }
  const a = result.prefix?.side === "original" ? original.withoutPrefix : original;
  const b = result.prefix?.side === "suggested" ? suggested.withoutPrefix : suggested;
  if (result.kind === "exact") return sortReasons(reasons);

  const samePunctuation =
    punctuationOf(a.value) === punctuationOf(b.value) && !hasAccentDifference(a.value, b.value);
  if (!samePunctuation) reasons.push("punctuation");

  if (result.kind === "cleaned" || result.kind === "joined") {
    if (hasCaseDifference(a.value, b.value)) reasons.push("capitalization");
    const spacing = (value) => stripAccents(value).toLowerCase();
    if (result.kind === "joined" || (samePunctuation && spacing(a.value) !== spacing(b.value))) {
      reasons.push("spaces");
    }
    if (result.limit === "numbers") reasons.push("differentNumber");
    if (!reasons.length) reasons.push("punctuation");
    return sortReasons(reasons);
  }

  if (result.kind !== "fuzzy") return sortReasons(reasons);

  const { pairs, extraA, extraB } = result.pairing;
  const casedA = cleanKeepCase(a.value).split(" ");
  const casedB = cleanKeepCase(b.value).split(" ");
  for (const { i, j } of pairs) {
    const x = a.words[i];
    const y = b.words[j];
    if (x === y) {
      if (casedA[i] !== casedB[j]) reasons.push("capitalization");
    } else if (isPlural(x, y) || isPlural(y, x)) {
      reasons.push("plural");
    } else {
      reasons.push("typo");
    }
  }

  const hasNumber = (word) => /\p{N}/u.test(word);
  const plainA = extraA.filter((word) => !hasNumber(word));
  const plainB = extraB.filter((word) => !hasNumber(word));
  if (a.numbers !== b.numbers) reasons.push("differentNumber");
  if (plainA.length && plainB.length) reasons.push("differentWord");
  else if (plainA.length || plainB.length) reasons.push("extraWord");
  else if ((extraA.length || extraB.length) && a.numbers === b.numbers) reasons.push("differentWord");

  if (!extraA.length && !extraB.length) {
    const inOrder = pairs.every((pair, index) => index === 0 || pair.j > pairs[index - 1].j);
    if (!inOrder) reasons.push("order");
  }
  if (!reasons.length) reasons.push("differentWord");
  return sortReasons(reasons);
}
