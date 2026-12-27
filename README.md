# Fix My Data

Finds inconsistent names in an import file, explains why each one was flagged and how close
the match is, and downloads a corrected file. There is no AI: the same file, settings and
aliases always give the same result.

## Set up

1. Install Node.js 22.12 or later, then run `npm install`.
2. Start the app with `npm run dev`.

There is no login, and no database or keys are needed.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the app for development |
| `npm test` | Run the tests, including the expected scores from the spec |
| `npm run lint` | Check the code |
| `npm run build` | Build for production |

## Where things are

| Path | What is there |
|---|---|
| `lib/matching/` | Cleaning, scoring, reasons and grouping |
| `lib/files/` | Reading and saving Excel and CSV files |
| `lib/review.js` | Decisions, undo, filters and bulk accept |
| `lib/preferences.js` | Aliases, prefixes and cutoffs, saved in the browser |
| `components/` | The screens |

Files are read, checked and corrected in the browser. They are never sent to the server. Only
aliases, prefixes and cutoffs are saved, in that same browser.

A corrected file is the original with only the changed cells replaced, so formatting, filters,
dropdowns and formulas stay as they were.
