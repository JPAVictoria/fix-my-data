import { distance } from "fastest-levenshtein";

/** Longest common run of matching parts, as pairs of positions. */
function align(a, b) {
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] =
        a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const pairs = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (table[i + 1][j] >= table[i][j + 1]) i += 1;
    else j += 1;
  }
  return pairs;
}

function push(parts, text, changed) {
  if (!text) return;
  const last = parts.at(-1);
  if (last && last.changed === changed) last.text += text;
  else parts.push({ text, changed });
}

function pushAligned(parts, tokens, same) {
  tokens.forEach((token, i) => push(parts, token, !same.has(i)));
}

const alike = (a, b) => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return 1 - distance(x, y) / Math.max(x.length, y.length) >= 0.6;
};

/**
 * Mark what differs between two values. Similar words are compared letter by letter,
 * anything else word by word. Returns a list of { text, changed } for each side.
 */
export function diff(a, b) {
  const split = (value) => value.match(/[\p{L}\p{N}\p{M}]+|\s+|[^\p{L}\p{N}\p{M}\s]+/gu) ?? [];
  const left = split(a);
  const right = split(b);
  const pairs = [...align(left, right), [left.length, right.length]];
  const result = { a: [], b: [] };
  let i = 0;
  let j = 0;
  for (const [nextI, nextJ] of pairs) {
    const goneA = left.slice(i, nextI).join("");
    const goneB = right.slice(j, nextJ).join("");
    if (goneA && goneB && alike(goneA, goneB)) {
      const lettersA = [...goneA];
      const lettersB = [...goneB];
      const same = align(lettersA, lettersB);
      pushAligned(result.a, lettersA, new Set(same.map(([x]) => x)));
      pushAligned(result.b, lettersB, new Set(same.map(([, y]) => y)));
    } else {
      push(result.a, goneA, true);
      push(result.b, goneB, true);
    }
    push(result.a, left[nextI] ?? "", false);
    push(result.b, right[nextJ] ?? "", false);
    i = nextI + 1;
    j = nextJ + 1;
  }
  return result;
}
