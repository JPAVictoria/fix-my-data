"use client";

import { useEffect, useState } from "react";
import { runTask } from "@/lib/matching/client";
import { savePrefixes, usePreferences } from "@/lib/preferences";
import { emptyReview } from "@/lib/review";
import { ColumnDialog } from "./column-dialog";
import { ReviewStep } from "./review-step";
import { SettingsDialog } from "./settings-dialog";
import { ConfirmDialog } from "./ui";
import { UploadStep } from "./upload";

export function Workspace() {
  const preferences = usePreferences();
  const [mode, setMode] = useState("within");
  const [file, setFile] = useState(null);
  const [list, setList] = useState(null);
  const [scan, setScan] = useState(null);
  const [choices, setChoices] = useState(null);
  const [result, setResult] = useState(null);
  const [review, setReview] = useState(emptyReview);
  const [downloaded, setDownloaded] = useState(emptyReview.decisions);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);

  const hasDecisions = Object.keys(review.decisions).length > 0;
  const unsaved = hasDecisions && review.decisions !== downloaded;

  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const listData = mode === "within" ? null : list?.data;

  const work = async (task) => {
    setBusy(true);
    setProblem(null);
    try {
      await task();
    } catch {
      setProblem("The check stopped unexpectedly. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const scanColumns = () =>
    work(async () => {
      const input = { file: file.data, list: listData, prefixes: preferences.prefixes };
      setScan(await runTask("scan", input));
      setOpen("columns");
    });

  const startCheck = ({ columns, prefixes: added }) =>
    work(async () => {
      let { prefixes } = preferences;
      if (added.length) {
        const saved = savePrefixes(added);
        if (saved.error) {
          setProblem(saved.error);
          return;
        }
        ({ prefixes } = saved.preferences);
      }
      const checked = await runTask("check", {
        file: file.data,
        list: listData,
        mode,
        columns,
        aliases: preferences.aliases,
        prefixes,
        cutoffs: preferences.cutoffs,
      });
      setChoices(columns);
      setReview(emptyReview);
      setResult(checked);
      setOpen(null);
    });

  const startOver = () => {
    setResult(null);
    setScan(null);
    setChoices(null);
    setReview(emptyReview);
    setOpen(null);
  };

  // New files or a new mode make earlier column choices meaningless.
  const change = (setter) => (value) => {
    setter(value);
    setChoices(null);
    setProblem(null);
  };

  const headerButton = "text-xs text-mute hover:text-ink";
  return (
    <div className={`flex flex-col ${result ? "h-dvh" : "min-h-dvh"}`}>
      <header className="flex items-center gap-5 border-b border-line px-6 py-2.5">
        <span className="mr-auto truncate text-[13px] font-semibold">
          Fix My Data
          {result && <span className="ml-3 font-normal text-mute">{file.opened.name}</span>}
        </span>
        {result && (
          <>
            <button type="button" className={headerButton} onClick={() => (hasDecisions ? setOpen("confirmColumns") : scanColumns())}>
              Columns
            </button>
            <button type="button" className={headerButton} onClick={() => (hasDecisions ? setOpen("confirmStart") : startOver())}>
              Start over
            </button>
          </>
        )}
        <button type="button" className={headerButton} onClick={() => setOpen("settings")}>
          Settings
        </button>
      </header>

      {problem && open !== "columns" && (
        <p role="alert" className="border-b border-line bg-mist px-6 py-2 text-sm">
          {problem}
        </p>
      )}

      {result ? (
        <ReviewStep
          key={result.items[0]?.id + choices.map((one) => one.index).join()}
          file={file}
          result={result}
          review={review}
          onReview={setReview}
          onDownloaded={() => setDownloaded(review.decisions)}
        />
      ) : (
        <UploadStep
          mode={mode}
          onMode={change(setMode)}
          file={file}
          onFile={change(setFile)}
          list={list}
          onList={change(setList)}
          busy={busy}
          onContinue={scanColumns}
        />
      )}

      <footer lang="tl" className="border-t border-line px-6 py-2 text-center text-xs text-mute italic">
        bakit ba kasi ang gulo ng data niyo?
      </footer>

      {open === "columns" && (
        <ColumnDialog
          scan={scan}
          listColumns={listData?.columns ?? null}
          savedPrefixes={preferences.prefixes}
          previous={choices}
          busy={busy}
          problem={problem}
          onStart={startCheck}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "settings" && (
        <SettingsDialog
          preferences={preferences}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "confirmColumns" && (
        <ConfirmDialog
          title="Check again?"
          action="Choose columns"
          onClose={() => setOpen(null)}
          onConfirm={() => {
            setOpen(null);
            scanColumns();
          }}
        >
          Starting a new check clears your review decisions. They stay until you press Start check.
        </ConfirmDialog>
      )}
      {open === "confirmStart" && (
        <ConfirmDialog title="Start over?" action="Start over" onClose={() => setOpen(null)} onConfirm={startOver}>
          This clears your review decisions. Download the corrected file first if you want to keep them.
        </ConfirmDialog>
      )}
    </div>
  );
}
