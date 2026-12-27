"use client";

import { useSyncExternalStore } from "react";
import { clean } from "./matching/clean";
import { DEFAULT_CUTOFFS } from "./matching/score";

// Aliases, prefixes and cutoffs live in this browser only. Uploaded files are never stored.
const KEY = "fix-my-data:preferences";
const MAX_LENGTH = 1000;
const NOTHING_SAVED = { aliases: [], prefixes: [], cutoffs: DEFAULT_CUTOFFS };

let cachedText = null;
let cached = NOTHING_SAVED;
const listeners = new Set();

function read() {
  let text = null;
  try {
    text = localStorage.getItem(KEY);
    if (text !== cachedText) cached = text ? { ...NOTHING_SAVED, ...JSON.parse(text) } : NOTHING_SAVED;
  } catch {
    cached = NOTHING_SAVED;
  }
  cachedText = text;
  return cached;
}

function subscribe(listener) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const usePreferences = () => useSyncExternalStore(subscribe, read, () => NOTHING_SAVED);

class InvalidInput extends Error {}

function text(value, label) {
  if (!value.trim()) throw new InvalidInput(`${label} is empty.`);
  if (value.length > MAX_LENGTH) throw new InvalidInput(`${label} is too long.`);
  return value;
}

function comparable(value, label) {
  const cleaned = clean(text(value, label));
  if (!cleaned) throw new InvalidInput(`${label} needs at least one letter or number.`);
  return cleaned;
}

/** Save a change. Returns the new preferences, or a message if it could not be saved. */
function change(update) {
  try {
    const next = { ...read(), ...update(read()) };
    localStorage.setItem(KEY, JSON.stringify(next));
    for (const listener of listeners) listener();
    return { preferences: next };
  } catch (error) {
    return {
      error:
        error instanceof InvalidInput
          ? error.message
          : "This could not be saved. Your browser may be blocking storage for this site.",
    };
  }
}

const byColumn = (field) => (a, b) =>
  a.columnName.localeCompare(b.columnName, "en") || a[field].localeCompare(b[field], "en");
const sameAlias = (a, b) => a.columnName === b.columnName && a.fromValueCleaned === b.fromValueCleaned;
const samePrefix = (a, b) => a.columnName === b.columnName && a.prefix === b.prefix;

export function saveAlias({ columnName, fromValue, toValue }) {
  return change(({ aliases }) => {
    const alias = {
      id: crypto.randomUUID(),
      columnName,
      fromValue,
      fromValueCleaned: comparable(fromValue, "The original value"),
      toValue: text(toValue, "The new value"),
    };
    const others = aliases.filter((one) => !sameAlias(one, alias));
    return { aliases: [...others, alias].sort(byColumn("fromValue")) };
  });
}

export function updateAlias(id, { fromValue, toValue }) {
  return change(({ aliases }) => {
    const fromValueCleaned = comparable(fromValue, "The original value");
    text(toValue, "The new value");
    const next = aliases.map((one) =>
      one.id === id ? { ...one, fromValue, fromValueCleaned, toValue } : one,
    );
    const changed = next.find((one) => one.id === id);
    if (changed && next.some((one) => one.id !== id && sameAlias(one, changed))) {
      throw new InvalidInput("That is already saved for this column.");
    }
    return { aliases: next.sort(byColumn("fromValue")) };
  });
}

export const deleteAlias = (id) =>
  change(({ aliases }) => ({ aliases: aliases.filter((one) => one.id !== id) }));

export function savePrefixes(added) {
  return change(({ prefixes }) => {
    const next = [...prefixes];
    for (const { columnName, prefix } of added) {
      comparable(prefix, "The prefix");
      const one = { id: crypto.randomUUID(), columnName, prefix };
      if (!next.some((other) => samePrefix(other, one))) next.push(one);
    }
    return { prefixes: next.sort(byColumn("prefix")) };
  });
}

export function updatePrefix(id, { prefix }) {
  return change(({ prefixes }) => {
    comparable(prefix, "The prefix");
    const next = prefixes.map((one) => (one.id === id ? { ...one, prefix } : one));
    const changed = next.find((one) => one.id === id);
    if (changed && next.some((one) => one.id !== id && samePrefix(one, changed))) {
      throw new InvalidInput("That is already saved for this column.");
    }
    return { prefixes: next.sort(byColumn("prefix")) };
  });
}

export const deletePrefix = (id) =>
  change(({ prefixes }) => ({ prefixes: prefixes.filter((one) => one.id !== id) }));

export function saveCutoffs(input) {
  return change(() => {
    const review = Number(input.review);
    const likely = Number(input.likely);
    const whole = Number.isInteger(review) && Number.isInteger(likely);
    if (!whole || review < 1 || likely > 99 || review >= likely) {
      throw new InvalidInput(
        "Use whole numbers from 1 to 99, with Needs review lower than Likely match.",
      );
    }
    return { cutoffs: { review, likely } };
  });
}
