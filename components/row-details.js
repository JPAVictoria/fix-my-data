"use client";

import { useState } from "react";
import { explain, explainScore } from "@/lib/explain";
import { REASONS } from "@/lib/matching/reasons";
import { saveAlias } from "@/lib/preferences";
import { STATUSES, accept, edit, finalValue, keep, statusOf } from "@/lib/review";
import { Button, Difference, LevelTag, inputStyle } from "./ui";

const percent = (fraction) => `${(fraction * 100).toFixed(1)}%`;

function Section({ title, children }) {
  return (
    <section className="border-t border-line px-5 py-4">
      <h3 className="mb-2 text-xs font-medium text-mute">{title}</h3>
      {children}
    </section>
  );
}

export function RowDetails({
  item,
  items,
  decisions,
  group,
  onDecide,
  onChooseSpelling,
  onClose,
  onPrevious,
  onNext,
}) {
  const [applyToAll, setApplyToAll] = useState(false);
  const [typed, setTyped] = useState(null);
  const [aliasMessage, setAliasMessage] = useState(null);

  const status = statusOf(item, decisions);
  const final = finalValue(item, decisions);
  const inFile = item.rowIndex !== null;
  const editable = inFile && !item.locked && item.level !== "blank";
  const same = editable
    ? items.filter(
        (other) => other.column === item.column && other.original === item.original && !other.locked,
      )
    : [];
  const targets = applyToAll ? same : [item];
  const use = (make) => onDecide(targets.map(make));

  const candidates = item.candidates
    .filter((candidate) => candidate.value !== item.suggested && candidate.value !== item.original)
    .slice(0, 3);
  const aliasTarget = final !== item.original ? final : item.suggested;
  const canSaveAlias =
    editable && aliasTarget !== null && aliasTarget !== item.original && item.source !== "alias";
  const steps = explainScore(item.detail);

  return (
    <aside
      aria-label="Row details"
      className="fixed inset-0 z-30 overflow-y-auto border-line bg-white text-[13px] sm:absolute sm:left-auto sm:w-96 sm:border-l xl:static xl:shrink-0"
    >
      <div className="sticky top-0 flex items-center gap-2 bg-white px-5 py-3">
        <h2 className="mr-auto font-semibold">
          {inFile ? `Row ${item.rowNumber}` : "Missing from the file"}
          <span className="ml-2 font-normal text-mute">{item.columnName}</span>
        </h2>
        <Button small quiet disabled={!onPrevious} onClick={onPrevious}>
          Previous
        </Button>
        <Button small quiet disabled={!onNext} onClick={onNext}>
          Next
        </Button>
        <Button small quiet onClick={onClose}>
          Close
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4 px-5 pt-1 pb-4">
        <div className="min-w-0">
          <p className="text-xs text-mute">Original</p>
          <p className="mt-1 break-words">
            {item.original ? <Difference value={item.original} other={item.suggested} side="a" /> : "–"}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-mute">Suggested</p>
          <p className="mt-1 break-words">
            {item.suggested === null ? (
              <span className="text-mute">{item.tie ? "Your choice" : "No match found"}</span>
            ) : (
              <Difference value={item.suggested} other={item.original || null} side="b" />
            )}
          </p>
        </div>
      </div>

      <div className="px-5 pb-4">
        <p className="flex items-center gap-2">
          {item.percent !== null && (
            <span className="text-lg font-semibold tabular-nums">{item.percent}%</span>
          )}
          <LevelTag level={item.level} />
        </p>
        <p className="mt-2 leading-relaxed">{explain(item)}</p>
        {item.reasons.length > 0 && (
          <p className="mt-2 text-xs text-mute">{item.reasons.map((id) => REASONS[id]).join(", ")}</p>
        )}
      </div>

      {editable && (
        <Section title={`Decision: ${STATUSES[status]}`}>
          {group && (
            <div className="mb-3">
              <p className="mb-2">Use this spelling for the whole group:</p>
              <div className="flex flex-col items-start gap-2">
                {group.options.map((option) => (
                  <Button
                    key={option}
                    className="max-w-full"
                    onClick={() => onChooseSpelling(group, option)}
                  >
                    <span className="truncate">{option}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {item.suggested !== null && item.suggested !== item.original && (
              <Button primary onClick={() => use((one) => accept(one, item.suggested))}>
                Accept
              </Button>
            )}
            {(item.actionable || decisions[item.id]) && <Button onClick={() => use(keep)}>Keep original</Button>}
            <Button onClick={() => setTyped(typed === null ? final : null)}>Type a value</Button>
          </div>
          {typed !== null && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!typed.trim()) return;
                use((one) => edit(one, typed));
                setTyped(null);
              }}
            >
              <input
                autoFocus
                aria-label="New value"
                className={`${inputStyle} min-w-0 flex-1`}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
              <Button type="submit" disabled={!typed.trim()}>
                Use
              </Button>
            </form>
          )}
          {same.length > 1 && (
            <label className="mt-3 flex items-center gap-2">
              <input
                type="checkbox"
                checked={applyToAll}
                onChange={(event) => setApplyToAll(event.target.checked)}
              />
              Apply to all {same.length} rows with this original value
            </label>
          )}
          {decisions[item.id] && (
            <p className="mt-3 break-words">
              Final value: <span className="font-medium">{final}</span>
            </p>
          )}
        </Section>
      )}

      {canSaveAlias && (
        <Section title="Alias">
          <p className="mb-2 break-words">
            Suggest &quot;{aliasTarget}&quot; whenever {item.columnName} is &quot;{item.original}&quot;.
          </p>
          <Button
            onClick={() => {
              const saved = saveAlias({
                columnName: item.columnName,
                fromValue: item.original,
                toValue: aliasTarget,
              });
              setAliasMessage(saved.error ?? "Saved. It applies from your next check.");
            }}
          >
            Save as alias
          </Button>
          <p role="status" className="mt-2 text-mute empty:hidden">
            {aliasMessage}
          </p>
        </Section>
      )}

      {candidates.length > 0 && (
        <Section title="Other candidates">
          <ul className="flex flex-col gap-2">
            {candidates.map((candidate) => (
              <li key={candidate.value} className="flex items-center gap-3">
                <span className="w-10 shrink-0 tabular-nums">{candidate.percent}%</span>
                <span className="min-w-0 flex-1 break-words">{candidate.value}</span>
                {editable && (
                  <Button
                    small
                    aria-label={`Use ${candidate.value}`}
                    onClick={() => use((one) => accept(one, candidate.value))}
                  >
                    Use
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {steps.length + (item.detail?.letters === undefined ? 0 : 1) > 0 && (
        <Section title="How the score was worked out">
          {item.detail.letters !== undefined && (
            <dl className="grid grid-cols-[1fr_auto] gap-y-1 tabular-nums">
              <dt>Letter similarity</dt>
              <dd>{percent(item.detail.letters)}</dd>
              <dt>Word similarity</dt>
              <dd>{percent(item.detail.words)}</dd>
              <dt>Average</dt>
              <dd>{percent(item.detail.raw)}</dd>
            </dl>
          )}
          {steps.map((step) => (
            <p key={step} className="mt-1">
              {step}
            </p>
          ))}
        </Section>
      )}

      {item.related.length > 0 && (
        <Section title="Differences in related columns">
          <ul className="flex flex-col gap-1.5">
            {item.related.map((one) => (
              <li key={`${one.column}:${one.where}`} className="break-words">
                {one.column}: <span className="font-medium">{one.value || "blank"}</span> here,{" "}
                <span className="font-medium">{one.other || "blank"}</span> in{" "}
                {one.where === "correct list" ? "the correct list" : one.where}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </aside>
  );
}
