"use client";

import { useState } from "react";
import { FileProblem, MAX_LIST_ROWS, MAX_ROWS, openFile } from "@/lib/files/load";
import { Button, inputStyle } from "./ui";

const MODES = [
  { id: "within", name: "Check within one file", help: "Groups similar names inside the file." },
  { id: "list", name: "Compare with a correct list", help: "Matches each name against the correct list." },
  { id: "both", name: "Do both", help: "Uses the correct list first, then groups the names left over." },
];

function readSheet(opened, sheet, maximum) {
  try {
    return { opened, sheet, data: opened.read(sheet, maximum), problem: null };
  } catch (error) {
    if (!(error instanceof FileProblem)) throw error;
    return { opened, sheet, data: null, problem: error.message };
  }
}

async function readUpload(file, maximum) {
  try {
    const opened = openFile(file.name, new Uint8Array(await file.arrayBuffer()));
    const visible = opened.sheets.findIndex((sheet) => !sheet.hidden);
    return readSheet(opened, Math.max(visible, 0), maximum);
  } catch (error) {
    const known = error instanceof FileProblem;
    return { opened: null, data: null, problem: known ? error.message : `${file.name} could not be read.` };
  }
}

function FilePicker({ label, maximum, slot, onChange }) {
  const [over, setOver] = useState(false);
  const pick = async (file) => {
    if (file) onChange(await readUpload(file, maximum));
  };
  const { opened, data, problem, sheet } = slot ?? {};
  return (
    <div>
      <h3 className="text-sm font-medium">{label}</h3>
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          pick(event.dataTransfer.files[0]);
        }}
        className={`mt-2 flex min-h-24 flex-col justify-center rounded-lg border px-5 py-4 text-sm hover:border-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${over ? "border-ink bg-mist" : "border-line"}`}
      >
        <input
          type="file"
          accept=".xlsx,.csv"
          className="sr-only"
          onChange={(event) => {
            pick(event.target.files[0]);
            event.target.value = "";
          }}
        />
        {opened ? (
          <>
            <span className="font-medium break-all">{opened.name}</span>
            <span className="mt-0.5 text-mute">
              {data && `${data.rows.length.toLocaleString("en-US")} rows, ${data.columns.length} columns. `}
              Click to replace.
            </span>
          </>
        ) : (
          <>
            <span className="font-medium">Choose a file or drop it here</span>
            <span className="mt-0.5 text-mute">
              .xlsx or .csv, column names in row 1, up to {maximum.toLocaleString("en-US")} rows
            </span>
          </>
        )}
      </label>
      {opened?.sheets.length > 1 && (
        <label className="mt-3 flex items-center gap-3 text-sm">
          Sheet
          <select
            className={inputStyle}
            value={sheet}
            onChange={(event) => onChange(readSheet(opened, Number(event.target.value), maximum))}
          >
            {opened.sheets.map((one, i) => (
              <option key={one.name} value={i}>
                {one.name}
                {one.hidden ? " (hidden)" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {problem && (
        <p role="alert" className="mt-3 border-l-2 border-ink pl-3 text-sm">
          {problem}
        </p>
      )}
    </div>
  );
}

export function UploadStep({ mode, onMode, file, onFile, list, onList, busy, onContinue }) {
  const needsList = mode !== "within";
  const ready = file?.data && (!needsList || list?.data);
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">Find and fix inconsistent names</h1>
      <p className="mt-2 text-sm text-mute">
        Your files stay in this browser tab. They are not uploaded to a server or saved.
      </p>

      <fieldset className="mt-10">
        <legend className="text-sm font-medium">How to check</legend>
        <div className="mt-2 divide-y divide-line rounded-lg border border-line">
          {MODES.map((one) => (
            <label key={one.id} className="flex items-start gap-3 px-5 py-3.5 text-sm">
              <input
                type="radio"
                name="mode"
                className="mt-1"
                checked={mode === one.id}
                onChange={() => onMode(one.id)}
              />
              <span>
                <span className="font-medium">{one.name}</span>
                <span className="block text-mute">{one.help}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-8 flex flex-col gap-8">
        <FilePicker label="File to fix" maximum={MAX_ROWS} slot={file} onChange={onFile} />
        {needsList && (
          <FilePicker label="Correct list" maximum={MAX_LIST_ROWS} slot={list} onChange={onList} />
        )}
      </div>

      <Button primary className="mt-10" disabled={!ready || busy} onClick={onContinue}>
        {busy ? "Scanning columns…" : "Choose columns"}
      </Button>
    </main>
  );
}
