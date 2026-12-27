// Review decisions. Nothing here touches the file: a decision is only a note about one
// cell, and cells without one keep their original value.

export const LEVELS = {
  match: "Match",
  likely: "Likely match",
  review: "Needs review",
  none: "No match",
  missing: "Missing",
  blank: "Blank",
};

export const STATUSES = {
  pending: "Pending",
  accepted: "Accepted",
  kept: "Kept original",
  edited: "Edited",
  none: "No change",
};

export const emptyReview = { decisions: {}, past: [], future: [] };

function patch(decisions, changes, side) {
  const next = { ...decisions };
  for (const change of changes) {
    if (change[side]) next[change.id] = change[side];
    else delete next[change.id];
  }
  return next;
}

/** `changes` is a list of { id, decision }. One call is one step for undo. */
export function decide(review, changes) {
  const step = changes.map(({ id, decision }) => ({
    id,
    before: review.decisions[id] ?? null,
    after: decision,
  }));
  if (!step.length) return review;
  return {
    decisions: patch(review.decisions, step, "after"),
    past: [...review.past, step],
    future: [],
  };
}

export function undo(review) {
  const step = review.past.at(-1);
  if (!step) return review;
  return {
    decisions: patch(review.decisions, step, "before"),
    past: review.past.slice(0, -1),
    future: [step, ...review.future],
  };
}

export function redo(review) {
  const [step, ...future] = review.future;
  if (!step) return review;
  return {
    decisions: patch(review.decisions, step, "after"),
    past: [...review.past, step],
    future,
  };
}

export const finalValue = (item, decisions) => decisions[item.id]?.value ?? item.original;

export function statusOf(item, decisions) {
  return decisions[item.id]?.status ?? (item.actionable ? "pending" : "none");
}

export const accept = (item, value = item.suggested) => ({
  id: item.id,
  decision: { status: "accepted", value },
});
export const keep = (item) => ({ id: item.id, decision: { status: "kept", value: item.original } });
export const edit = (item, value) => ({ id: item.id, decision: { status: "edited", value } });

export const noFilters = {
  level: "all",
  reason: "all",
  onlyReason: false,
  status: "all",
  column: "all",
  search: "",
  hideFine: true,
};

/** True for rows with nothing to look at: no reason, nothing to decide, never touched. */
const isFine = (item, decisions) =>
  !item.reasons.length && !item.actionable && !decisions[item.id];

export function filterItems(items, decisions, filters) {
  const search = filters.search.trim().toLowerCase();
  return items.filter((item) => {
    if (filters.level === "duplicate") {
      if (!item.reasons.includes("duplicate")) return false;
    } else if (filters.level !== "all") {
      if (item.level !== filters.level) return false;
    } else if (filters.hideFine && isFine(item, decisions)) {
      return false;
    }
    if (filters.reason !== "all") {
      if (!item.reasons.includes(filters.reason)) return false;
      if (filters.onlyReason && item.reasons.length > 1) return false;
    }
    if (filters.status !== "all" && statusOf(item, decisions) !== filters.status) return false;
    if (filters.column !== "all" && String(item.column) !== filters.column) return false;
    if (search) {
      const text = `${item.original}\n${item.suggested ?? ""}\n${finalValue(item, decisions)}`;
      if (!text.toLowerCase().includes(search)) return false;
    }
    return true;
  });
}

/**
 * Rows a bulk accept may change. Rows with several possible matches are always skipped,
 * and Needs review rows are skipped unless the user filtered to that level or a reason.
 */
export function bulkAcceptable(filtered, decisions, filters) {
  const includesReview = filters.level === "review" || filters.reason !== "all";
  return filtered.filter(
    (item) =>
      statusOf(item, decisions) === "pending" &&
      item.suggested !== null &&
      item.suggested !== item.original &&
      !item.tie &&
      !item.reasons.includes("multiple") &&
      (item.level !== "review" || includesReview),
  );
}

export function countItems(items, decisions) {
  const counts = { match: 0, likely: 0, review: 0, none: 0, missing: 0, blank: 0, duplicate: 0, pending: 0 };
  for (const item of items) {
    counts[item.level] += 1;
    if (item.reasons.includes("duplicate")) counts.duplicate += 1;
    if (statusOf(item, decisions) === "pending") counts.pending += 1;
  }
  return counts;
}

/** Final values that different originals now share, in columns where rows should be unique. */
export function newDuplicates(items, decisions, nameColumns) {
  const groups = new Map();
  for (const item of items) {
    if (item.rowIndex === null || item.level === "blank" || !nameColumns.includes(item.column)) continue;
    const final = finalValue(item, decisions);
    const key = `${item.column}:${final}`;
    if (!groups.has(key)) groups.set(key, { final, originals: new Set(), changed: false });
    const group = groups.get(key);
    group.originals.add(item.original);
    if (final !== item.original) group.changed = true;
  }
  return [...groups.values()]
    .filter((group) => group.changed && group.originals.size > 1)
    .map((group) => group.final);
}

/** The cells to change in the downloaded file. */
export function editsFrom(items, decisions) {
  return items
    .filter((item) => item.rowIndex !== null && !item.locked && finalValue(item, decisions) !== item.original)
    .map((item) => ({
      rowNumber: item.rowNumber,
      column: item.column,
      value: finalValue(item, decisions),
    }));
}

const SORTERS = {
  row: (item) => item.rowNumber ?? Infinity,
  column: (item) => item.columnName,
  original: (item) => item.original,
  suggested: (item) => item.suggested ?? "",
  percent: (item) => item.percent ?? -1,
  reason: (item) => item.reasons.length,
  status: (item, decisions) => STATUSES[statusOf(item, decisions)],
  final: (item, decisions) => finalValue(item, decisions),
};

export function sortItems(items, decisions, { key, descending }) {
  const read = SORTERS[key];
  const sign = descending ? -1 : 1;
  return items
    .map((item, position) => ({ item, position, value: read(item, decisions) }))
    .sort((a, b) => {
      const order =
        typeof a.value === "string"
          ? a.value.localeCompare(b.value, "en", { sensitivity: "base", numeric: true })
          : a.value === b.value
            ? 0
            : a.value - b.value;
      return order * sign || a.position - b.position;
    })
    .map(({ item }) => item);
}
