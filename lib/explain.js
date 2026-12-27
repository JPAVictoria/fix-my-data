const SENTENCES = {
  capitalization: "Some letters differ only in capitalization.",
  spaces: "The spacing is different.",
  punctuation: "The punctuation or accents are different.",
  typo: "At least one word is spelled slightly differently.",
  plural: "One name is singular where the other is plural.",
  order: "Both names have the same words in a different order.",
  extraWord: "One name has a word that the other does not.",
  differentWord: "Each name has a word that the other does not.",
  differentNumber: "The numbers are different, so these may be different items.",
  multiple: "Another candidate scored almost the same, so check both.",
  duplicate: "This name appears on more than one row.",
  related: "The name matches, but another column is different.",
  notInList: "No good match was found in the correct list.",
  missingFromFile: "This name is in the correct list but not in the uploaded file.",
};

const LIMITS = {
  notSimple: "Limited to 98% because the names are not written the same.",
  extraWord: "Limited to 89% because only one name has an extra word.",
  bothExtra: "Limited to 79% because each name has a word the other lacks.",
  numbers: "Limited to 79% because the numbers differ.",
};

const SIMPLE = {
  exact: "Exactly the same: 100%.",
  cleaned: "The same once capitalization, punctuation and extra spaces are ignored: 99%.",
  joined: "The same once all spaces are removed: 97%.",
};

/** A plain explanation of why a row was flagged. */
export function explain(item) {
  if (item.level === "blank") return "This cell is blank, so it was not checked.";
  const sentences = [];
  if (item.source === "alias") {
    sentences.push(`You saved an alias that changes "${item.original}" to "${item.suggested}".`);
  }
  if (item.tie) {
    sentences.push("These spellings are used equally often, so choose the correct one.");
  }
  const prefix = item.detail?.prefix;
  if (prefix) {
    const side = prefix.side === "suggested" ? "suggested" : "original";
    const start = item.reasons.some((id) => ["typo", "plural", "order", "extraWord", "differentWord", "differentNumber"].includes(id))
      ? "Only"
      : "The words match, but only";
    sentences.push(`${start} the ${side} name starts with "${prefix.value.trim()}".`);
  }
  for (const id of item.reasons) if (SENTENCES[id]) sentences.push(SENTENCES[id]);
  if (item.level === "none" && !item.reasons.includes("notInList")) {
    sentences.push("No similar name was found.");
  }
  if (!sentences.length) sentences.push("Nothing to fix.");
  return sentences.join(" ");
}

/** The limits and deductions behind a score, in the order they were applied. */
export function explainScore(detail) {
  if (!detail) return [];
  const steps = [];
  if (detail.kind === "alias") steps.push("Saved alias: 100%.");
  if (SIMPLE[detail.kind] && !detail.limit) steps.push(SIMPLE[detail.kind]);
  if (detail.limit) steps.push(LIMITS[detail.limit]);
  if (detail.prefix) steps.push(`Scored without "${detail.prefix.value.trim()}", then 5 points taken off.`);
  return steps;
}
