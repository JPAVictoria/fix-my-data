"use client";

import { useState } from "react";
import { changeReport, correctedFile } from "@/lib/files/save";
import { STATUSES, editsFrom, filterItems, finalValue, noFilters, statusOf } from "@/lib/review";
import { Button, Dialog, Difference, inputStyle } from "./ui";

const PREVIEW_ROWS = 100;
const rowsText = (count) => `${count.toLocaleString("en-US")} ${count === 1 ? "row" : "rows"}`;

export function BulkDialog({ items, skipped, onConfirm, onClose }) {
  return (
    <Dialog
      wide
      title={`Accept suggestions for ${rowsText(items.length)}?`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Go back</Button>
          <Button primary onClick={onConfirm}>
            Accept all
          </Button>
        </>
      }
    >
      <p className="text-mute">
        You can undo this in one step.
        {skipped > 0 &&
          ` ${rowsText(skipped)} in this view will be skipped because they need a closer look.`}
      </p>
      <table className="mt-4 w-full table-fixed text-left">
        <thead className="text-xs text-mute">
          <tr className="border-b border-line">
            <th className="w-16 py-2 font-medium">Row</th>
            <th className="py-2 pr-4 font-medium">Original value</th>
            <th className="py-2 pr-4 font-medium">Suggested value</th>
            <th className="w-20 py-2 text-right font-medium">Match %</th>
          </tr>
        </thead>
        <tbody>
          {items.slice(0, PREVIEW_ROWS).map((item) => (
            <tr key={item.id} className="border-b border-line align-top">
              <td className="py-2 text-mute tabular-nums">{item.rowNumber}</td>
              <td className="py-2 pr-4 break-words">
                <Difference value={item.original} other={item.suggested} side="a" />
              </td>
              <td className="py-2 pr-4 break-words">
                <Difference value={item.suggested} other={item.original} side="b" />
              </td>
              <td className="py-2 text-right tabular-nums">{item.percent}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      {items.length > PREVIEW_ROWS && (
        <p className="mt-3 text-mute">And {rowsText(items.length - PREVIEW_ROWS)} more.</p>
      )}
    </Dialog>
  );
}

function save({ name, bytes, type }) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function DownloadRow({ title, help, format, onFormat, onDownload, primary }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line py-4">
      <div className="mr-auto">
        <p className="font-medium">{title}</p>
        <p className="text-mute">{help}</p>
      </div>
      <select
        aria-label={`Format for the ${title.toLowerCase()}`}
        className={inputStyle}
        value={format}
        onChange={(event) => onFormat(event.target.value)}
      >
        <option value="xlsx">Excel</option>
        <option value="csv">CSV</option>
      </select>
      <Button primary={primary} onClick={onDownload}>
        Download
      </Button>
    </div>
  );
}

export function DownloadDialog({ file, items, decisions, pending, duplicates, onDownloaded, onClose }) {
  const { opened, sheet } = file;
  const [format, setFormat] = useState(opened.type);
  const [reportFormat, setReportFormat] = useState(opened.type);
  const [problem, setProblem] = useState(null);
  const edits = editsFrom(items, decisions);

  const attempt = (build, done) => {
    try {
      save(build());
      setProblem(null);
      done?.();
    } catch {
      setProblem("The file could not be created. Nothing was lost, so you can try the other format.");
    }
  };

  return (
    <Dialog title="Download" onClose={onClose} footer={<Button onClick={onClose}>Back to review</Button>}>
      <div className="flex flex-col gap-2 pb-5">
        <p>{rowsText(edits.length).replace("row", "value")} will change in the corrected file.</p>
        {pending > 0 && (
          <p className="border-l-2 border-ink pl-3">
            {rowsText(pending)} still pending. Pending rows keep their original value.
          </p>
        )}
        {duplicates.length > 0 && (
          <p className="border-l-2 border-ink pl-3">
            Different names now share the same final value: {duplicates.slice(0, 5).join(", ")}
            {duplicates.length > 5 && ` and ${duplicates.length - 5} more`}.
          </p>
        )}
        {opened.type === "xlsx" && format === "csv" && opened.sheets.length > 1 && (
          <p className="text-mute">CSV holds one sheet, so only &quot;{opened.sheets[sheet].name}&quot; is included.</p>
        )}
        {problem && <p role="alert">{problem}</p>}
      </div>
      <DownloadRow
        primary
        title="Corrected file"
        help="Your file with approved fixes applied"
        format={format}
        onFormat={setFormat}
        onDownload={() => attempt(() => correctedFile(opened, sheet, edits, format), onDownloaded)}
      />
      <DownloadRow
        title="Change report"
        help="Every flagged row and what was decided"
        format={reportFormat}
        onFormat={setReportFormat}
        onDownload={() =>
          attempt(() =>
            changeReport(
              opened,
              filterItems(items, decisions, noFilters).map((item) => ({
                item,
                status: STATUSES[statusOf(item, decisions)],
                final: finalValue(item, decisions),
              })),
              reportFormat,
            ),
          )
        }
      />
    </Dialog>
  );
}
