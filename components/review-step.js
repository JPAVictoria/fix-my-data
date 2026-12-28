"use client";

import { useMemo, useState } from "react";
import { valuesForChoice } from "@/lib/matching/check";
import { REASONS } from "@/lib/matching/reasons";
import {
  STATUSES,
  accept,
  bulkAcceptable,
  countItems,
  decide,
  filterItems,
  newDuplicates,
  noFilters,
  redo,
  sortItems,
  undo,
} from "@/lib/review";
import { BulkDialog, DownloadDialog } from "./review-dialogs";
import { ReviewTable } from "./review-table";
import { RowDetails } from "./row-details";
import { Button } from "./ui";

const smallInput =
  "h-7 rounded-md border border-line bg-white px-2 text-xs text-ink placeholder:text-mute hover:border-mute";

const COUNTS = [
  ["match", "Matches"],
  ["likely", "Likely"],
  ["review", "Needs review"],
  ["none", "No match"],
  ["duplicate", "Duplicates"],
];
const EXTRA_COUNTS = [
  ["missing", "Missing"],
  ["blank", "Blank"],
];

function Count({ label, value, active, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-md px-2 py-1 whitespace-nowrap hover:text-ink ${active ? "bg-mist font-medium text-ink" : "text-mute"}`}
    >
      {label} <span className="tabular-nums">{value.toLocaleString("en-US")}</span>
    </button>
  );
}

function Field({ label, value, onChange, children }) {
  return (
    <label className="flex items-center justify-between gap-3">
      {label}
      <select
        aria-label={label}
        className={`${smallInput} w-44`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}

function Tick({ checked, onChange, children }) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {children}
    </label>
  );
}

export function ReviewStep({ file, result, review, onReview, onDownloaded }) {
  const [filters, setFilters] = useState(noFilters);
  const [sort, setSort] = useState({ key: "row", descending: false });
  const [selectedId, setSelectedId] = useState(null);
  const [showOthers, setShowOthers] = useState(false);
  const [open, setOpen] = useState(null);

  const { items, groups, nameColumns, prefixes, cutoffs } = result;
  const { decisions } = review;

  const counts = useMemo(() => countItems(items, decisions), [items, decisions]);
  const visible = useMemo(
    () => sortItems(filterItems(items, decisions, filters), decisions, sort),
    [items, decisions, filters, sort],
  );
  const acceptable = useMemo(() => bulkAcceptable(visible, decisions, filters), [visible, decisions, filters]);
  const duplicates = useMemo(() => newDuplicates(items, decisions, nameColumns), [items, decisions, nameColumns]);
  const reasons = useMemo(() => {
    const used = new Set(items.flatMap((item) => item.reasons));
    return Object.keys(REASONS).filter((id) => used.has(id));
  }, [items]);
  const columns = useMemo(() => new Map(items.map((item) => [item.column, item.columnName])), [items]);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const position = visible.indexOf(selected);
  const filter = (next) => setFilters((now) => ({ ...now, ...next }));
  const apply = (changes) => onReview((now) => decide(now, changes));

  const chooseSpelling = (group, choice) => {
    const known = prefixes
      .filter((one) => one.columnName === columns.get(group.column))
      .map((one) => one.prefix);
    const values = new Set(valuesForChoice(group, choice, known, cutoffs));
    apply(
      items
        .filter((item) => item.column === group.column && !item.locked && values.has(item.original))
        .filter((item) => item.original !== choice || item.tie === group.id)
        .map((item) => accept(item, choice)),
    );
  };

  const isFiltered = JSON.stringify({ ...filters, hideFine: true }) !== JSON.stringify(noFilters);

  const activeFilters = [filters.reason, filters.status, filters.column].filter((one) => one !== "all").length;

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2 text-xs">
        <div
          className="mr-auto flex flex-wrap items-center"
          title={columns.size > 1 ? `Counts after total rows add up all ${columns.size} checked columns` : undefined}
        >
          <Count
            label="Total rows"
            value={file.data.rows.length}
            active={!isFiltered && !filters.hideFine}
            onClick={() => setFilters({ ...noFilters, hideFine: false })}
          />
          {[...COUNTS, ...EXTRA_COUNTS.filter(([key]) => counts[key] > 0)].map(([key, label]) => (
            <Count
              key={key}
              label={label}
              value={counts[key]}
              active={filters.level === key}
              onClick={() => filter({ level: filters.level === key ? "all" : key })}
            />
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="search"
            aria-label="Search names"
            placeholder="Search"
            className={`${smallInput} w-32`}
            value={filters.search}
            onChange={(event) => filter({ search: event.target.value })}
          />
          <div
            className="relative"
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(null);
            }}
          >
            <Button
              small
              quiet
              aria-expanded={open === "filters"}
              onClick={() => setOpen(open === "filters" ? null : "filters")}
            >
              Filters{activeFilters > 0 && ` (${activeFilters})`}
            </Button>
            {open === "filters" && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setOpen(null)} />
                <div className="absolute top-full right-0 z-50 mt-1 flex w-72 flex-col gap-3 rounded-lg border border-line bg-white p-4 shadow-lg">
                  <Field
                    label="Reason"
                    value={filters.reason}
                    onChange={(reason) => filter({ reason, onlyReason: false })}
                  >
                    <option value="all">Any</option>
                    {reasons.map((id) => (
                      <option key={id} value={id}>
                        {REASONS[id]}
                      </option>
                    ))}
                  </Field>
                  {filters.reason !== "all" && (
                    <Tick checked={filters.onlyReason} onChange={(onlyReason) => filter({ onlyReason })}>
                      Only this reason
                    </Tick>
                  )}
                  <Field label="Status" value={filters.status} onChange={(status) => filter({ status })}>
                    <option value="all">Any</option>
                    {Object.entries(STATUSES).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </Field>
                  {columns.size > 1 && (
                    <Field label="Column" value={filters.column} onChange={(column) => filter({ column })}>
                      <option value="all">All</option>
                      {[...columns].map(([index, name]) => (
                        <option key={index} value={index}>
                          {name}
                        </option>
                      ))}
                    </Field>
                  )}
                  <Tick checked={filters.hideFine} onChange={(hideFine) => filter({ hideFine })}>
                    Hide rows with nothing to fix
                  </Tick>
                  <Tick checked={showOthers} onChange={setShowOthers}>
                    Show other columns
                  </Tick>
                </div>
              </>
            )}
          </div>
          {isFiltered && (
            <Button small quiet onClick={() => setFilters({ ...noFilters, hideFine: filters.hideFine })}>
              Clear
            </Button>
          )}
          <Button small quiet disabled={!review.past.length} onClick={() => onReview(undo)}>
            Undo
          </Button>
          <Button small quiet disabled={!review.future.length} onClick={() => onReview(redo)}>
            Redo
          </Button>
          <Button small onClick={() => setOpen("download")}>
            Download
          </Button>
          <Button small primary disabled={!acceptable.length} onClick={() => setOpen("bulk")}>
            Accept all ({acceptable.length.toLocaleString("en-US")})
          </Button>
        </div>
      </div>

      {duplicates.length > 0 && (
        <p role="status" className="border-b border-line bg-mist px-6 py-1.5 text-xs">
          Different names now share the same final value: {duplicates.slice(0, 3).join(", ")}
          {duplicates.length > 3 && ` and ${duplicates.length - 3} more`}.{" "}
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => setFilters({ ...noFilters, hideFine: false, search: duplicates[0] })}
          >
            Show {duplicates.length > 1 ? "the first" : "rows"}
          </button>
        </p>
      )}

      <div className="relative flex min-h-0 flex-1">
        <ReviewTable
          items={visible}
          decisions={decisions}
          sort={sort}
          onSort={setSort}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onDecide={apply}
          file={file.data}
          showOthers={showOthers}
          showColumn={columns.size > 1}
        />
        {selected && (
          <RowDetails
            key={selected.id}
            item={selected}
            items={items}
            decisions={decisions}
            group={groups.find((group) => group.id === selected.tie) ?? null}
            onDecide={apply}
            onChooseSpelling={chooseSpelling}
            onClose={() => setSelectedId(null)}
            onPrevious={position > 0 ? () => setSelectedId(visible[position - 1].id) : null}
            onNext={
              position < visible.length - 1 ? () => setSelectedId(visible[position + 1].id) : null
            }
          />
        )}
      </div>

      {open === "bulk" && (
        <BulkDialog
          items={acceptable}
          skipped={visible.filter((item) => item.actionable && !decisions[item.id]).length - acceptable.length}
          onClose={() => setOpen(null)}
          onConfirm={() => {
            apply(acceptable.map((item) => accept(item)));
            setOpen(null);
          }}
        />
      )}
      {open === "download" && (
        <DownloadDialog
          file={file}
          items={items}
          decisions={decisions}
          pending={counts.pending}
          duplicates={duplicates}
          onDownloaded={onDownloaded}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
