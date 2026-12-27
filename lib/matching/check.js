import { clean } from "./clean.js";
import { columnType, countValues, isBlank, isNameColumn, pairedColumn } from "./columns.js";
import { sortReasons } from "./reasons.js";
import {
  DEFAULT_CUTOFFS,
  compare,
  compareAtLeast,
  explainReasons,
  levelFor,
  prepare,
} from "./score.js";

const CLOSE_POINTS = 5;
const KEPT_CANDIDATES = 4;

/** The best few matches for one name. Ties keep the order of `others`. */
function rank(name, others, skip = null) {
  const best = [];
  for (const other of others) {
    if (other === skip) continue;
    const minimum = best.length === KEPT_CANDIDATES ? best.at(-1).result.score : 0;
    const result = compareAtLeast(name, other, minimum);
    if (!result || result.percent === 0) continue;
    if (best.length === KEPT_CANDIDATES && result.score <= minimum) continue;
    let at = best.length;
    while (at > 0 && best[at - 1].result.score < result.score) at -= 1;
    best.splice(at, 0, { name: other, result });
    if (best.length > KEPT_CANDIDATES) best.pop();
  }
  return best;
}

const toCandidates = (ranked) =>
  ranked.map(({ name, result }) => ({ value: name.value, percent: result.percent }));

function toDetail(result) {
  const { kind, letters, words, raw, limit, prefix } = result;
  return { kind, letters, words, raw, limit: limit ?? null, prefix };
}

function hasCloseSecond(ranked, cutoffs) {
  return (
    ranked.length > 1 &&
    ranked[0].result.percent >= cutoffs.review &&
    ranked[0].result.percent - ranked[1].result.percent <= CLOSE_POINTS
  );
}

/** Describe the best candidate for a name, or report that none was good enough. */
function describeMatch(name, ranked, cutoffs, source) {
  const top = ranked[0];
  const percent = top?.result.percent ?? null;
  const candidates = toCandidates(ranked);
  if (!top || percent < cutoffs.review) {
    return { suggested: null, percent, level: "none", reasons: [], candidates, detail: null, source: null };
  }
  const reasons = explainReasons(name, top.name, top.result);
  let level = levelFor(percent, cutoffs);
  if (hasCloseSecond(ranked, cutoffs)) {
    reasons.push("multiple");
    level = "review";
  }
  return {
    suggested: top.name.value,
    percent,
    level,
    reasons,
    candidates,
    detail: toDetail(top.result),
    source,
  };
}

function matchWithList(names, listNames, cutoffs) {
  const results = new Map();
  for (const name of names) {
    results.set(name.value, describeMatch(name, rank(name, listNames), cutoffs, "list"));
  }
  return results;
}

/**
 * Group similar names. The most used spelling leads each group, and every other name is
 * compared with the leader itself, so A~B and B~C never joins A and C.
 */
function groupNames(names, counts, cutoffs, columnIndex) {
  const order = names
    .map((name, position) => ({ name, position, count: counts.get(name.value) }))
    .sort((a, b) => b.count - a.count || a.position - b.position);

  const leaders = [];
  const members = new Map();
  const results = new Map();
  const groups = [];

  for (const { name } of order) {
    const ranked = rank(name, leaders);
    if (ranked.length && ranked[0].result.percent >= cutoffs.likely) {
      members.get(ranked[0].name).push(name);
      results.set(name.value, describeMatch(name, ranked, cutoffs, "group"));
    } else {
      leaders.push(name);
      members.set(name, []);
    }
  }

  const addTie = (values, options) => {
    const group = { id: `${columnIndex}:g${groups.length}`, column: columnIndex, values, options };
    groups.push(group);
    return group.id;
  };

  leaders.forEach((leader, position) => {
    const own = members.get(leader);
    const count = counts.get(leader.value);
    const tied = own.filter((name) => counts.get(name.value) === count);

    // Leaders can still loosely resemble a more used name. That is a separate suggestion.
    const ranked = rank(leader, leaders.slice(0, position));
    const loose = describeMatch(leader, ranked, cutoffs, "group");

    if (tied.length) {
      const options = [leader, ...tied].map((name) => name.value);
      const id = addTie([leader, ...own].map((name) => name.value), options);
      for (const name of [leader, ...own]) {
        const others = [leader, ...tied].filter((other) => other !== name);
        const match = describeMatch(name, rank(name, others), cutoffs, "group");
        results.set(name.value, { ...match, suggested: null, tie: id });
      }
      return;
    }
    if (loose.suggested !== null) {
      if (counts.get(loose.suggested) === count) {
        const pair = [loose.suggested, leader.value];
        results.set(leader.value, { ...loose, suggested: null, tie: addTie(pair, pair) });
      } else {
        results.set(leader.value, loose);
      }
      return;
    }
    results.set(leader.value, { ...loose, leads: own.length });
  });

  return { results, groups };
}

/** Text columns that describe an item, such as its type or unit. */
function detailColumns(sheet, skipIndex) {
  return sheet.columns.filter((column) => {
    if (column.index === skipIndex) return false;
    const counts = countValues(sheet.rows, column.index);
    return columnType([...counts.keys()]) === "text" && !isNameColumn(counts);
  });
}

function firstRowByValue(rows, index) {
  const map = new Map();
  for (const row of rows) {
    const value = row.cells[index] ?? "";
    if (!map.has(value)) map.set(value, row);
  }
  return map;
}

function checkColumn({ file, list, mode, choice, aliases, prefixes, cutoffs }) {
  const column = file.columns.find((one) => one.index === choice.index);
  const listColumn = list?.columns.find((one) => one.index === choice.listIndex) ?? null;
  const counts = countValues(file.rows, column.index);
  const known = prefixes.filter((one) => one.columnName === column.name).map((one) => one.prefix);
  const prepareAll = (values) => values.map((value) => prepare(value, known));

  const results = new Map();
  const aliasFor = new Map(
    aliases
      .filter((alias) => alias.columnName === column.name)
      .map((alias) => [alias.fromValueCleaned, alias.toValue]),
  );
  const toMatch = [];
  for (const value of counts.keys()) {
    const target = aliasFor.get(clean(value));
    if (target === undefined || target === value) {
      toMatch.push(value);
      continue;
    }
    results.set(value, {
      suggested: target,
      percent: 100,
      level: "match",
      reasons: ["alias"],
      candidates: [{ value: target, percent: 100 }],
      detail: { kind: "alias", limit: null, prefix: null },
      source: "alias",
    });
  }

  const names = prepareAll(toMatch);
  const listCounts = listColumn ? countValues(list.rows, listColumn.index) : null;
  let unmatched = names;
  if (mode !== "within") {
    const listNames = prepareAll([...listCounts.keys()]);
    const matches = matchWithList(names, listNames, cutoffs);
    for (const [value, match] of matches) {
      if (match.suggested === null) match.reasons = ["notInList"];
      results.set(value, match);
    }
    unmatched = names.filter((name) => matches.get(name.value).suggested === null);
  }

  let groups = [];
  if (mode !== "list") {
    const grouped = groupNames(unmatched, counts, cutoffs, column.index);
    groups = grouped.groups;
    for (const [value, match] of grouped.results) {
      const fromList = results.get(value);
      if (match.suggested !== null || match.tie) {
        const reasons = fromList ? [...match.reasons, "notInList"] : match.reasons;
        results.set(value, { ...match, reasons });
      } else if (!fromList) {
        // Nothing to change: this spelling leads its group, or only repeats exactly.
        results.set(
          value,
          match.leads || counts.get(value) > 1
            ? { ...match, suggested: value, percent: 100, level: "match" }
            : match,
        );
      }
    }
  }

  // Duplicates and related columns only make sense where each row should be its own item.
  const flagsRepeats = isNameColumn(counts);
  const cleanedRows = new Map();
  if (flagsRepeats) {
    file.rows.forEach((row) => {
      const value = row.cells[column.index] ?? "";
      if (isBlank(value)) return;
      const key = clean(value) || value;
      if (!cleanedRows.has(key)) cleanedRows.set(key, []);
      cleanedRows.get(key).push(row);
    });
  }
  const details = flagsRepeats ? detailColumns(file, column.index) : [];
  const relatedPairs =
    listColumn && isNameColumn(listCounts)
      ? details
          .map((one) => ({ column: one, other: pairedColumn(one, list.columns) }))
          .filter((pair) => pair.other)
      : [];
  const listRows = relatedPairs.length ? firstRowByValue(list.rows, listColumn.index) : new Map();

  const items = file.rows.map((row, rowIndex) => {
    const original = row.cells[column.index] ?? "";
    const base = {
      id: `${column.index}:${rowIndex}`,
      rowIndex,
      rowNumber: row.number,
      column: column.index,
      columnName: column.name,
      original,
      locked: row.locked?.includes(column.index) ?? false,
      tie: null,
      related: [],
    };
    if (isBlank(original)) {
      return {
        ...base,
        suggested: null,
        percent: null,
        level: "blank",
        reasons: [],
        candidates: [],
        detail: null,
        source: null,
        actionable: false,
      };
    }
    const match = results.get(original);
    const reasons = [...match.reasons];
    const related = [];

    const twins = cleanedRows.get(clean(original) || original) ?? [];
    if (twins.length > 1) {
      reasons.push("duplicate");
      for (const one of details) {
        const own = row.cells[one.index] ?? "";
        const twin = twins.find((other) => clean(other.cells[one.index] ?? "") !== clean(own));
        if (twin) {
          related.push({
            column: one.name,
            value: own,
            other: twin.cells[one.index] ?? "",
            where: `row ${twin.number}`,
          });
        }
      }
      if (related.length) reasons.push("related");
    }

    const listRow = match.suggested === null ? null : listRows.get(match.suggested);
    if (listRow) {
      const differences = relatedPairs
        .map(({ column: one, other }) => ({
          column: one.name,
          value: row.cells[one.index] ?? "",
          other: listRow.cells[other.index] ?? "",
          where: "correct list",
        }))
        .filter((pair) => clean(pair.value) !== clean(pair.other));
      related.push(...differences);
      if (differences.length && match.percent >= 99) reasons.push("related");
    }

    const changes = match.suggested !== null && match.suggested !== original;
    return {
      ...base,
      suggested: match.suggested,
      percent: match.percent,
      level: match.level,
      reasons: sortReasons(reasons),
      candidates: match.candidates,
      detail: match.detail,
      source: match.source,
      tie: match.tie ?? null,
      related,
      actionable: !base.locked && (changes || Boolean(match.tie) || reasons.includes("multiple")),
    };
  });

  const missing = [];
  if (listColumn) {
    const used = new Set(counts.keys());
    for (const match of results.values()) if (match.suggested !== null) used.add(match.suggested);
    let position = 0;
    for (const value of listCounts.keys()) {
      if (used.has(value)) continue;
      missing.push({
        id: `${column.index}:m${position}`,
        rowIndex: null,
        rowNumber: null,
        column: column.index,
        columnName: column.name,
        original: "",
        suggested: value,
        percent: null,
        level: "missing",
        reasons: ["missingFromFile"],
        candidates: [],
        detail: null,
        source: null,
        tie: null,
        related: [],
        locked: false,
        actionable: false,
      });
      position += 1;
    }
  }

  return { items, missing, groups, nameColumn: flagsRepeats };
}

/**
 * Check the chosen columns.
 * mode: "within" (one file), "list" (compare with a correct list) or "both".
 */
export function runCheck({
  file,
  list = null,
  mode,
  columns,
  aliases = [],
  prefixes = [],
  cutoffs = DEFAULT_CUTOFFS,
}) {
  const parts = columns.map((choice) =>
    checkColumn({ file, list, mode, choice, aliases, prefixes, cutoffs }),
  );
  return {
    items: parts.flatMap((part) => [...part.items, ...part.missing]),
    groups: parts.flatMap((part) => part.groups),
    nameColumns: columns.filter((_, i) => parts[i].nameColumn).map((choice) => choice.index),
    prefixes,
    cutoffs,
  };
}

/** After the user picks a spelling for a tie: the group's names that match it directly. */
export function valuesForChoice(group, choice, prefixes, cutoffs) {
  const target = prepare(choice, prefixes);
  return group.values.filter(
    (value) => compare(prepare(value, prefixes), target).percent >= cutoffs.review,
  );
}
