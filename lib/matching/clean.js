// Section 5.1: build a cleaned copy for comparison. The original is never modified.

const APOSTROPHES = /['’‘ʼ`´′]/g;

export function stripAccents(value) {
  return value.normalize("NFKD").replace(/\p{M}+/gu, "");
}

/** Cleaned like `clean`, but keeping the original letter case. */
export function cleanKeepCase(value) {
  return stripAccents(value.replace(APOSTROPHES, ""))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function clean(value) {
  return cleanKeepCase(value).toLowerCase();
}

/** Every run of digits, sorted, so two names can be compared by their numbers. */
export function numberKey(cleaned) {
  return (cleaned.match(/\p{N}+/gu) ?? []).sort().join("|");
}
