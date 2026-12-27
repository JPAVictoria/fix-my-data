/** Read bytes as text. Falls back to Windows-1252, which older Excel CSV exports use. */
export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function guessDelimiter(text) {
  const counts = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === "\n" || char === "\r")) break;
    else if (!quoted && char in counts) counts[char] += 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * Parse CSV text and remember where each field sits, so a corrected file can replace
 * only the changed fields and leave everything else untouched.
 */
export function parseCsv(text) {
  const delimiter = guessDelimiter(text);
  const lines = [];
  let line = [];
  let at = 0;
  let lineHasContent = false;

  const endLine = () => {
    lines.push(line);
    line = [];
    lineHasContent = false;
  };

  while (at < text.length) {
    const start = at;
    let value = "";
    if (text[at] === '"') {
      at += 1;
      for (;;) {
        const close = text.indexOf('"', at);
        if (close === -1) throw new Error("UNCLOSED_QUOTE");
        value += text.slice(at, close);
        at = close + 1;
        if (text[at] !== '"') break;
        value += '"';
        at += 1;
      }
    }
    const rest = at;
    while (at < text.length && text[at] !== delimiter && text[at] !== "\n" && text[at] !== "\r") at += 1;
    value += text.slice(rest, at);
    line.push({ value, start, end: at });
    lineHasContent = true;

    if (text[at] === delimiter) {
      at += 1;
      if (at === text.length || text[at] === "\n" || text[at] === "\r") {
        line.push({ value: "", start: at, end: at });
      } else {
        continue;
      }
    }
    if (text[at] === "\r" && text[at + 1] === "\n") at += 2;
    else if (at < text.length) at += 1;
    endLine();
  }
  if (lineHasContent) endLine();
  return { delimiter, lines };
}

export function quoteField(value, delimiter = ",") {
  const needsQuotes =
    value.includes(delimiter) || /["\r\n]/.test(value) || value !== value.trim();
  return needsQuotes ? `"${value.replaceAll('"', '""')}"` : value;
}

/** `edits` is a list of { line, field, value }, with positions counted from 0. */
export function patchCsv(text, parsed, edits) {
  const spans = edits
    .map(({ line, field, value }) => ({ ...parsed.lines[line][field], next: value }))
    .sort((a, b) => a.start - b.start);
  let result = "";
  let at = 0;
  for (const span of spans) {
    result += text.slice(at, span.start) + quoteField(span.next, parsed.delimiter);
    at = span.end;
  }
  return result + text.slice(at);
}

export function writeCsv(rows) {
  return rows.map((row) => row.map((value) => quoteField(String(value))).join(",")).join("\r\n") + "\r\n";
}

/** UTF-8 with a byte order mark, so Excel shows characters such as ñ correctly. */
export function encodeCsv(text) {
  return new TextEncoder().encode(`\uFEFF${text}`);
}
