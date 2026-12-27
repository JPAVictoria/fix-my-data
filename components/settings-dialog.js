"use client";

import { useState } from "react";
import { deleteAlias, deletePrefix, saveCutoffs, updateAlias, updatePrefix } from "@/lib/preferences";
import { Button, Dialog, inputStyle } from "./ui";

function SavedRow({ columnName, fields, onSave, onDelete }) {
  const [draft, setDraft] = useState(null);
  const values = draft ?? fields.map((field) => field.value);
  return (
    <li className="flex flex-wrap items-center gap-2 border-b border-line py-2">
      <span className="w-28 truncate text-mute" title={columnName}>
        {columnName}
      </span>
      {fields.map((field, i) =>
        draft ? (
          <input
            key={field.label}
            aria-label={field.label}
            className={`${inputStyle} min-w-0 flex-1`}
            value={values[i]}
            onChange={(event) => setDraft(values.map((value, k) => (k === i ? event.target.value : value)))}
          />
        ) : (
          <span key={field.label} className="min-w-0 flex-1 break-words whitespace-pre-wrap">
            {i > 0 && <span className="text-mute">→ </span>}
            {field.value}
          </span>
        ),
      )}
      {draft ? (
        <>
          <Button
            small
            onClick={() => {
              if (onSave(values)) setDraft(null);
            }}
          >
            Save
          </Button>
          <Button small onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </>
      ) : (
        <>
          <Button small onClick={() => setDraft(fields.map((field) => field.value))}>
            Edit
          </Button>
          <Button small onClick={onDelete}>
            Delete
          </Button>
        </>
      )}
    </li>
  );
}

export function SettingsDialog({ preferences, onClose }) {
  const [message, setMessage] = useState(null);
  const [cutoffs, setCutoffs] = useState(preferences.cutoffs);

  const run = (save, done = "Saved. It applies from the next check.") => {
    const { error } = save();
    setMessage(error ?? done);
    return !error;
  };

  return (
    <Dialog
      wide
      title="Aliases, prefixes and cutoffs"
      onClose={onClose}
      footer={
        <>
          <p role="status" className="mr-auto text-sm text-mute">
            {message}
          </p>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      <p className="mb-6 text-mute">Saved in this browser only.</p>
      <h3 className="font-medium">Cutoffs</h3>
      <form
        className="mt-3 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => saveCutoffs(cutoffs));
        }}
      >
        {[
          ["review", "Needs review from (%)"],
          ["likely", "Likely match from (%)"],
        ].map(([key, label]) => (
          <label key={key} className="flex flex-col gap-1.5">
            {label}
            <input
              type="number"
              min={1}
              max={99}
              required
              className={`${inputStyle} w-40`}
              value={cutoffs[key]}
              onChange={(event) => setCutoffs({ ...cutoffs, [key]: event.target.value })}
            />
          </label>
        ))}
        <Button type="submit">
          Save cutoffs
        </Button>
      </form>

      <h3 className="mt-8 font-medium">Aliases</h3>
      {preferences.aliases.length ? (
        <ul className="mt-1">
          {preferences.aliases.map((alias) => (
            <SavedRow
              key={alias.id}
              columnName={alias.columnName}
              fields={[
                { label: "Original value", value: alias.fromValue },
                { label: "New value", value: alias.toValue },
              ]}
              onSave={([fromValue, toValue]) => run(() => updateAlias(alias.id, { fromValue, toValue }))}
              onDelete={() => run(() => deleteAlias(alias.id), "Deleted.")}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-mute">None yet. Save one from a row&apos;s details while reviewing.</p>
      )}

      <h3 className="mt-8 font-medium">Prefixes</h3>
      {preferences.prefixes.length ? (
        <ul className="mt-1">
          {preferences.prefixes.map((one) => (
            <SavedRow
              key={one.id}
              columnName={one.columnName}
              fields={[{ label: "Prefix", value: one.prefix }]}
              onSave={([prefix]) => run(() => updatePrefix(one.id, { prefix }))}
              onDelete={() => run(() => deletePrefix(one.id), "Deleted.")}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-mute">None yet. Add one when choosing columns.</p>
      )}
    </Dialog>
  );
}
