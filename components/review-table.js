"use client";

import { useState } from "react";
import { REASONS } from "@/lib/matching/reasons";
import { STATUSES, accept, finalValue, keep, statusOf } from "@/lib/review";
import { Button, Difference, LevelTag } from "./ui";

const ROW_HEIGHT = 36;
const EXTRA_ROWS = 10;
// Taller than any common screen, so there is no need to measure the container.
const ROWS_ON_SCREEN = Math.ceil(2200 / ROW_HEIGHT);

const COLUMNS = [
  { key: "row", label: "Row", width: "64px" },
  { key: "original", label: "Original value", width: "minmax(220px, 1.3fr)" },
  { key: "column", label: "Column", width: "120px" },
  { key: "suggested", label: "Suggested value", width: "minmax(220px, 1.3fr)" },
  { key: "percent", label: "Match %", width: "164px" },
  { key: "reason", label: "Reason", width: "minmax(200px, 1.2fr)" },
  { key: "status", label: "Status", width: "148px" },
  { key: "final", label: "Final value", width: "minmax(200px, 1.2fr)" },
];

function suggestionText(item) {
  if (item.tie) return <span className="text-mute">Choose a spelling</span>;
  if (item.level === "blank") return <span className="text-mute">Not checked</span>;
  if (item.suggested === null) return <span className="text-mute">No match found</span>;
  if (item.suggested === item.original) return <span className="text-mute">Same</span>;
  return <Difference value={item.suggested} other={item.original || null} side="b" />;
}

export function ReviewTable({ items, decisions, sort, onSort, selectedId, onSelect, onDecide, file, showOthers, showColumn }) {
  const main = COLUMNS.filter((column) => showColumn || column.key !== "column");
  const [scrolled, setScrolled] = useState(0);
  const checked = new Set(items.map((item) => item.column));
  const others = showOthers
    ? file.columns.filter((column) => checked.size !== 1 || !checked.has(column.index))
    : [];
  const template = [...main.map((column) => column.width), ...others.map(() => "160px")].join(" ");

  const start = Math.max(0, Math.min(scrolled, items.length - ROWS_ON_SCREEN) - EXTRA_ROWS);
  const shown = items.slice(start, start + ROWS_ON_SCREEN + 2 * EXTRA_ROWS);

  const cell = "flex min-w-0 items-center border-b border-line px-3";
  const stickyRow = "sticky left-0 z-10";
  const stickyOriginal = "sticky left-16 z-10 border-r";

  return (
    <div
      role="table"
      aria-label="Review"
      aria-rowcount={items.length + 1}
      className="min-w-0 flex-1 overflow-auto text-[13px]"
      onScroll={(event) => setScrolled(Math.floor(event.currentTarget.scrollTop / ROW_HEIGHT))}
    >
      <div style={{ minWidth: (showColumn ? 1300 : 1180) + others.length * 160 }}>
        <div role="row" className="sticky top-0 z-20 grid bg-white" style={{ gridTemplateColumns: template }}>
          {main.map((column) => {
            const active = sort.key === column.key;
            const pinned = { row: stickyRow, original: stickyOriginal }[column.key] ?? "";
            return (
              <div
                key={column.key}
                role="columnheader"
                aria-sort={active ? (sort.descending ? "descending" : "ascending") : "none"}
                className={`${cell} ${pinned} h-8 bg-white text-xs text-mute`}
              >
                <button
                  type="button"
                  className="hover:text-ink"
                  onClick={() => onSort({ key: column.key, descending: active && !sort.descending })}
                >
                  {column.label}
                  {active && (sort.descending ? " ↓" : " ↑")}
                </button>
              </div>
            );
          })}
          {others.map((column) => (
            <div
              key={column.index}
              role="columnheader"
              className={`${cell} h-8 bg-white text-xs text-mute`}
            >
              <span className="truncate">{column.name}</span>
            </div>
          ))}
        </div>

        {!items.length && <p className="px-6 py-10 text-mute">No rows match these filters.</p>}

        <div style={{ height: start * ROW_HEIGHT }} />
        {shown.map((item, i) => {
          const status = statusOf(item, decisions);
          const final = finalValue(item, decisions);
          const reasons = item.reasons.map((id) => REASONS[id]).join(", ");
          const background = item.id === selectedId ? "bg-mist" : "bg-white group-hover:bg-mist";
          const box = `${cell} ${background}`;
          const row = item.rowIndex === null ? null : file.rows[item.rowIndex];
          return (
            <div
              key={item.id}
              role="row"
              aria-rowindex={start + i + 2}
              className="group grid cursor-pointer"
              style={{ gridTemplateColumns: template, height: ROW_HEIGHT }}
              onClick={() => onSelect(item.id)}
            >
              <div role="cell" className={`${box} ${stickyRow} text-mute tabular-nums`}>
                {item.rowNumber ?? "–"}
              </div>
              <div role="cell" className={`${box} ${stickyOriginal}`}>
                <button type="button" className="truncate text-left" title={item.original}>
                  {item.level === "missing" && <span className="text-mute">Not in the file</span>}
                  {item.level === "blank" && <span className="text-mute">Blank</span>}
                  <Difference value={item.original} other={item.suggested} side="a" />
                </button>
              </div>
              {showColumn && (
                <div role="cell" className={`${box} text-mute`}>
                  <span className="truncate">{item.columnName}</span>
                </div>
              )}
              <div role="cell" className={box}>
                <span className="truncate" title={item.suggested ?? undefined}>
                  {suggestionText(item)}
                </span>
              </div>
              <div role="cell" className={`${box} gap-2 tabular-nums`}>
                <span className="w-10 text-right">{item.percent === null ? "" : `${item.percent}%`}</span>
                <LevelTag level={item.level} />
              </div>
              <div role="cell" className={box}>
                <span className="truncate" title={reasons}>
                  {reasons}
                </span>
              </div>
              <div role="cell" className={box}>
                {status === "pending" && !item.tie && item.suggested !== null ? (
                  <span className="-ml-2 flex" onClick={(event) => event.stopPropagation()}>
                    <Button small quiet aria-label={`Accept ${item.suggested}`} onClick={() => onDecide([accept(item)])}>
                      Accept
                    </Button>
                    <Button small quiet aria-label={`Keep ${item.original}`} onClick={() => onDecide([keep(item)])}>
                      Keep
                    </Button>
                  </span>
                ) : (
                  <span className={status === "none" ? "text-mute" : ""}>
                    {item.locked ? "Formula" : status === "none" ? "–" : STATUSES[status]}
                  </span>
                )}
              </div>
              <div role="cell" className={box}>
                <span
                  title={final}
                  className={`truncate ${final === item.original ? "text-mute" : "font-medium"}`}
                >
                  {final}
                </span>
              </div>
              {others.map((column) => (
                <div key={column.index} role="cell" className={`${box} text-mute`}>
                  <span className="truncate">{row?.cells[column.index] ?? ""}</span>
                </div>
              ))}
            </div>
          );
        })}
        <div style={{ height: Math.max(0, items.length - start - shown.length) * ROW_HEIGHT }} />
      </div>
    </div>
  );
}
