// Section 4: every reason the tool can show, in display order.

export const REASONS = {
  alias: "Saved alias",
  prefixMissing: "Prefix missing",
  prefixExtra: "Extra prefix",
  capitalization: "Different capitalization",
  spaces: "Extra or missing spaces",
  punctuation: "Different punctuation or accents",
  typo: "Possible typo",
  plural: "Singular or plural",
  order: "Same words, different order",
  extraWord: "Extra or missing word",
  differentWord: "Different word",
  differentNumber: "Different number",
  multiple: "More than one possible match",
  duplicate: "Duplicate",
  related: "Related column differs",
  notInList: "Not in the correct list",
  missingFromFile: "Missing from the uploaded file",
};

const ORDER = Object.keys(REASONS);

export function sortReasons(ids) {
  return [...new Set(ids)].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
}
