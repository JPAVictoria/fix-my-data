"use client";

import { useEffect, useRef } from "react";
import { diff } from "@/lib/diff";
import { LEVELS } from "@/lib/review";

export const inputStyle =
  "h-9 rounded-md border border-line bg-white px-3 text-sm font-normal text-ink placeholder:text-mute hover:border-mute";

export function Button({ primary = false, quiet = false, small = false, className = "", ...props }) {
  const look = primary
    ? "bg-ink text-white hover:bg-black disabled:bg-mark disabled:text-mute"
    : quiet
      ? "text-mute hover:bg-mist hover:text-ink disabled:bg-transparent disabled:opacity-40"
      : "border border-line bg-white text-ink hover:border-ink disabled:border-line disabled:text-mute";
  const size = small ? "h-7 px-2 text-xs" : "h-9 px-4 text-sm";
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap ${size} ${look} ${className}`}
      {...props}
    />
  );
}

/** A modal dialog. Escape closes it unless `busy`. */
export function Dialog({ title, onClose, busy = false, wide = false, footer, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className={`m-auto max-h-[88dvh] w-[calc(100vw-2rem)] overflow-hidden rounded-lg bg-white text-ink ${wide ? "max-w-4xl" : "max-w-lg"}`}
    >
      <div className="flex max-h-[88dvh] flex-col">
        <h2 className="border-b border-line px-6 py-4 text-base font-semibold">{title}</h2>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 text-sm">{children}</div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-6 py-4">
          {footer}
        </div>
      </div>
    </dialog>
  );
}

export function ConfirmDialog({ title, action, onConfirm, onClose, children }) {
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Go back</Button>
          <Button primary onClick={onConfirm}>
            {action}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}

const LEVEL_LOOK = {
  likely: "bg-mist px-1.5",
  review: "border border-mute px-1.5",
  none: "border border-dashed border-mark px-1.5 text-mute",
};

export function LevelTag({ level }) {
  return (
    <span className={`inline-block rounded-sm text-xs leading-5 whitespace-nowrap ${LEVEL_LOOK[level] ?? ""}`}>
      {LEVELS[level]}
    </span>
  );
}

/** One value with the parts that differ from `other` highlighted. */
export function Difference({ value, other, side }) {
  if (other === null || other === value) return value;
  const parts = side === "a" ? diff(value, other).a : diff(other, value).b;
  return parts.map((part, i) =>
    part.changed ? (
      <mark key={i} className="rounded-xs bg-mark whitespace-pre-wrap text-ink">
        {part.text}
      </mark>
    ) : (
      <span key={i} className="whitespace-pre-wrap">
        {part.text}
      </span>
    ),
  );
}
