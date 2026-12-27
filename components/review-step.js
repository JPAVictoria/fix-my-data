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
import { Button, inputStyle } from "./ui";

const COUNTS = [
  ["match", "Matches"],
  ["likely", "Likely matches"],
  ["review", "Needs review"],
  ["none", "No match"],
  ["duplicate", "Duplicates"],
];
const EXTRA_COUNTS = [
  ["missing", "Missing from file"],
  ["blank", "Blank"],
];

function Count({ label, value, active, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`border-b-2 px-1 pt-1 pb-2 text-left hover:border-mute ${active ? "border-ink" : "border-transparent"}`}
    >
      <span className="block text-lg leading-6 font-semibold tabular-nums">{value.toLocaleString("en-US")}</span>
      <span className="block text-xs text-mute">{label}</span>
    </button>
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

  return (
    <>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2 px-6 pt-4">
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
        <div className="ml-auto flex items-center gap-2 pb-2">
          <Button disabled={!review.past.length} onClick={() => onReview(undo)}>
            Undo
          </Button>
          <Button disabled={!review.future.length} onClick={() => onReview(redo)}>
            Redo
          </Button>
          <Button primary onClick={() => setOpen("download")}>
            Download
          </Button>
        </div>
      </div>
      {columns.size > 1 && (
        <p className="px-6 pt-1 text-xs text-mute">
          Counts after total rows add up all {columns.size} checked columns.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-y border-line px-6 py-3 text-sm">
        <input
          type="search"
          aria-label="Search names"
          placeholder="Search names"
          className={`${inputStyle} w-48`}
          value={filters.search}
          onChange={(event) => filter({ search: event.target.value })}
        />
        <select
          aria-label="Reason"
          className={inputStyle}
          value={filters.reason}
          onChange={(event) => filter({ reason: event.target.value, onlyReason: false })}
        >
          <option value="all">Any reason</option>
          {reasons.map((id) => (
            <option key={id} value={id}>
              {REASONS[id]}
            </option>
          ))}
        </select>
        {filters.reason !== "all" && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={filters.onlyReason}
              onChange={(event) => filter({ onlyReason: event.target.checked })}
            />
            Only this reason
          </label>
        )}
        <select
          aria-label="Status"
          className={inputStyle}
          value={filters.status}
          onChange={(event) => filter({ status: event.target.value })}
        >
          <option value="all">Any status</option>
          {Object.entries(STATUSES).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        {columns.size > 1 && (
          <select
            aria-label="Column"
            className={inputStyle}
            value={filters.column}
            onChange={(event) => filter({ column: event.target.value })}
          >
            <option value="all">All columns</option>
            {[...columns].map(([index, name]) => (
              <option key={index} value={index}>
                {name}
              </option>
            ))}
          </select>
        )}
        {isFiltered && (
          <Button onClick={() => setFilters({ ...noFilters, hideFine: filters.hideFine })}>Clear filters</Button>
        )}
        <label className="ml-2 flex items-center gap-2">
          <input
            type="checkbox"
            checked={filters.hideFine}
            onChange={(event) => filter({ hideFine: event.target.checked })}
          />
          Hide rows with nothing to fix
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={showOthers}
            onChange={(event) => setShowOthers(event.target.checked)}
          />
          Show other columns
        </label>
        <Button
          primary={acceptable.length > 0}
          className="ml-auto"
          disabled={!acceptable.length}
          onClick={() => setOpen("bulk")}
        >
          Accept all ({acceptable.length.toLocaleString("en-US")})
        </Button>
      </div>

      {duplicates.length > 0 && (
        <p role="status" className="border-b border-line bg-mist px-6 py-2 text-sm">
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
