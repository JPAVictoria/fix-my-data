"use client";

export default function ErrorPage() {
  return (
    <main className="mx-auto w-full max-w-md p-8">
      <h1 className="text-xl font-semibold">The page could not be loaded</h1>
      <p className="mt-2 text-sm text-mute">
        Reload to try again. Your saved aliases and settings are not affected.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-6 h-9 rounded-md border border-line px-4 text-sm font-medium hover:border-ink"
      >
        Try again
      </button>
    </main>
  );
}
