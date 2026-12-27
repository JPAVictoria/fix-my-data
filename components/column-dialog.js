"use client";

import { useState } from "react";
import { clean } from "@/lib/matching/clean";
import { Button, Dialog, inputStyle } from "./ui";

const TYPE_NOTES = { number: "Numbers only", date: "Dates only", empty: "Blank" };

export function ColumnDialog({ scan, listColumns, savedPrefixes, previous, busy, problem, onStart, onClose }) {
  const [ticked, setTicked] = useState(
    () =>
      new Set(
        previous
          ? previous.map((one) => one.index)
          : scan.columns.filter((one) => one.type === "text" && one.issues > 0).map((one) => one.index),
      ),
  );
  const [pairs, setPairs] = useState(() => {
    const automatic = scan.columns.map((one) => [one.index, one.listIndex]);
    const chosen = (previous ?? []).map((one) => [one.index, one.listIndex]);
    return Object.fromEntries([...automatic, ...chosen]);
  });
  const [confirmed, setConfirmed] = useState(() => new Set());
  const [typed, setTyped] = useState([]);
  const [draft, setDraft] = useState("");
  const [draftColumn, setDraftColumn] = useState("");

  const chosen = scan.columns.filter((column) => ticked.has(column.index));
  const allTicked = chosen.length === scan.columns.length;
  const unpaired = listColumns ? chosen.filter((column) => pairs[column.index] == null) : [];
  const prefixKey = (one) => `${one.column}:${one.prefix}`;
  const found = scan.found.filter((one) => ticked.has(one.column));
  const saved = savedPrefixes.filter((one) => chosen.some((column) => column.name === one.columnName));
  const target = chosen.find((column) => String(column.index) === draftColumn) ?? chosen[0];

  const toggle = (set, key) => {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    return next;
  };

  const start = () =>
    onStart({
      columns: chosen.map((column) => ({
        index: column.index,
        listIndex: listColumns ? pairs[column.index] : null,
      })),
      prefixes: [...found.filter((one) => confirmed.has(prefixKey(one))), ...typed]
        .filter((one) => chosen.some((column) => column.name === one.columnName))
        .map(({ columnName, prefix }) => ({ columnName, prefix })),
    });

  return (
    <Dialog
      wide
      title="Choose columns to check"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          {(problem || unpaired.length > 0) && (
            <p role={problem ? "alert" : undefined} className="mr-auto text-sm text-mute">
              {problem ?? `Pair ${unpaired.map((one) => one.name).join(", ")} with a column in the correct list.`}
            </p>
          )}
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button primary onClick={start} disabled={busy || !chosen.length || unpaired.length > 0}>
            {busy ? "Checking…" : "Start check"}
          </Button>
        </>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-xs text-mute">
            <tr className="border-b border-line">
              <th className="w-10 py-2">
                <input
                  type="checkbox"
                  aria-label="Select all"
                  checked={allTicked}
                  ref={(box) => {
                    if (box) box.indeterminate = chosen.length > 0 && !allTicked;
                  }}
                  onChange={() =>
                    setTicked(new Set(allTicked ? [] : scan.columns.map((column) => column.index)))
                  }
                />
              </th>
              <th className="py-2 pr-4 font-medium">Column</th>
              <th className="py-2 pr-4 font-medium">Sample values</th>
              <th className="py-2 pr-4 font-medium">Possible issues</th>
              {listColumns && <th className="py-2 font-medium">Column in correct list</th>}
            </tr>
          </thead>
          <tbody>
            {scan.columns.map((column) => (
              <tr key={column.index} className="border-b border-line">
                <td className="py-2.5">
                  <input
                    type="checkbox"
                    id={`column-${column.index}`}
                    checked={ticked.has(column.index)}
                    onChange={() => setTicked((now) => toggle(now, column.index))}
                  />
                </td>
                <td className="py-2.5 pr-4 font-medium">
                  <label htmlFor={`column-${column.index}`}>{column.name}</label>
                </td>
                <td className="max-w-72 truncate py-2.5 pr-4 text-mute">{column.samples.join(", ")}</td>
                <td className="py-2.5 pr-4 tabular-nums">{TYPE_NOTES[column.type] ?? column.issues}</td>
                {listColumns && (
                  <td className="py-1.5">
                    {ticked.has(column.index) && (
                      <select
                        aria-label={`Column in the correct list for ${column.name}`}
                        className={`${inputStyle} w-full`}
                        value={pairs[column.index] ?? ""}
                        onChange={(event) => {
                          const { value } = event.target;
                          setPairs((now) => ({ ...now, [column.index]: value === "" ? null : Number(value) }));
                        }}
                      >
                        <option value="">Choose a column</option>
                        {listColumns.map((one) => (
                          <option key={one.index} value={one.index}>
                            {one.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {chosen.length > 0 && (
        <section className="mt-6">
          <h3 className="font-medium">Known prefixes</h3>
          <p className="mt-1 text-mute">
            Text that some names start with, such as &quot;TSMB - &quot;. Names that differ only by a known
            prefix score 95%. New ones are saved in this browser.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {found.map((one) => (
              <li key={prefixKey(one)}>
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={confirmed.has(prefixKey(one))}
                    onChange={() => setConfirmed((now) => toggle(now, prefixKey(one)))}
                  />
                  <span>
                    <span className="font-medium">&quot;{one.prefix}&quot;</span> starts {one.count} names in{" "}
                    {one.columnName}. Treat it as a prefix.
                  </span>
                </label>
              </li>
            ))}
            {[...saved, ...typed].map((one, i) => (
              <li key={`${one.columnName}:${one.prefix}:${i}`} className="pl-[1.6rem] text-mute">
                &quot;{one.prefix}&quot; in {one.columnName} {i < saved.length ? "(saved)" : "(added)"}
              </li>
            ))}
          </ul>
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!clean(draft)) return;
              setTyped((now) => [...now, { columnName: target.name, prefix: draft }]);
              setDraft("");
            }}
          >
            <input
              aria-label="Add a prefix"
              placeholder="Add a prefix"
              className={inputStyle}
              value={draft}
              maxLength={100}
              onChange={(event) => setDraft(event.target.value)}
            />
            <select
              aria-label="Column for the new prefix"
              className={inputStyle}
              value={String(target.index)}
              onChange={(event) => setDraftColumn(event.target.value)}
            >
              {chosen.map((column) => (
                <option key={column.index} value={column.index}>
                  {column.name}
                </option>
              ))}
            </select>
            <Button type="submit" disabled={!clean(draft)}>
              Add
            </Button>
          </form>
        </section>
      )}
    </Dialog>
  );
}
