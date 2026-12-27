import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXml(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, body) => {
    if (body[0] !== "#") return ENTITIES[body] ?? whole;
    const code = body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : Number(body.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** Cell text. Excel stores control characters as _x000D_ and escapes a literal one as _x005F_. */
function decodeText(text) {
  return decodeXml(text)
    .replace(/\r\n?/g, "\n")
    .replace(/_x([\dA-Fa-f]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function encodeText(text) {
  return text
    .replace(/_(?=x[\dA-Fa-f]{4}_)/g, "_x005F_")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\r", "_x000D_");
}

const encodeAttribute = (text) => encodeText(text).replaceAll('"', "&quot;");

function attribute(attributes, name) {
  const match = attributes.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return match ? decodeXml(match[1] ?? match[2]) : null;
}

/** Every `<name ...>...</name>` or `<name .../>`, whatever namespace prefix the file uses. */
function* elements(xml, name) {
  const pattern = new RegExp(
    `<((?:[\\w.-]+:)?)${name}(?=[\\s/>])((?:[^>"']|"[^"]*"|'[^']*')*?)(?:/>|>([\\s\\S]*?)</\\1${name}\\s*>)`,
    "g",
  );
  for (const match of xml.matchAll(pattern)) {
    const [whole, ns, attributes, inner = ""] = match;
    yield {
      ns,
      attributes,
      inner,
      start: match.index,
      innerStart: match.index + `<${ns}${name}${attributes}>`.length,
      end: match.index + whole.length,
    };
  }
}

const first = (xml, name) => elements(xml, name).next().value ?? null;

function richText(xml) {
  const withoutPhonetics = xml.replace(/<((?:[\w.-]+:)?)rPh[\s>][\s\S]*?<\/\1rPh>/g, "");
  let text = "";
  for (const part of elements(withoutPhonetics, "t")) text += decodeText(part.inner);
  return text;
}

export function columnIndex(reference) {
  let index = 0;
  for (const letter of reference.match(/^[A-Z]+/i)[0].toUpperCase()) {
    index = index * 26 + letter.charCodeAt(0) - 64;
  }
  return index - 1;
}

export function columnLetters(index) {
  let letters = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}

const BUILT_IN_DATES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);

function readFormats(xml) {
  if (!xml) return [];
  const custom = new Map();
  for (const format of elements(xml, "numFmt")) {
    custom.set(Number(attribute(format.attributes, "numFmtId")), attribute(format.attributes, "formatCode") ?? "");
  }
  const styles = first(xml, "cellXfs");
  if (!styles) return [];
  return [...elements(styles.inner, "xf")].map((style) => {
    const id = Number(attribute(style.attributes, "numFmtId") ?? 0);
    const code = (custom.get(id) ?? "").replace(/"[^"]*"|\\.|\[(?!h|m|s)[^\]]*\]/gi, "");
    if (BUILT_IN_DATES.has(id) || (/[dmyhs]/i.test(code) && !/general/i.test(code))) return { type: "date" };
    // A format such as 00000 is how Excel shows 123 as 00123.
    if (/^0{2,}$/.test(code)) return { type: "padded", length: code.length };
    return { type: "general" };
  });
}

function formatDate(serial, uses1904) {
  const days = uses1904 ? serial + 1462 : serial;
  // Excel counts a 29 February 1900 that never happened.
  const shifted = days < 60 ? days + 1 : days;
  const date = new Date(Math.round((shifted - 25569) * 86400) * 1000);
  if (Number.isNaN(date.getTime())) return String(serial);
  const [day, time] = date.toISOString().slice(0, 19).split("T");
  if (days < 1) return time;
  return time === "00:00:00" ? day : `${day} ${time}`;
}

function formatNumber(raw, format, uses1904) {
  const number = Number(raw);
  if (raw.trim() === "" || Number.isNaN(number)) return raw;
  if (format?.type === "date") return formatDate(number, uses1904);
  if (format?.type === "padded" && Number.isInteger(number) && number >= 0) {
    return String(number).padStart(format.length, "0");
  }
  return /^-?\d+$/.test(raw) ? raw : String(Number(number.toPrecision(15)));
}

function resolvePath(base, target) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== ".") parts.push(part);
  }
  return parts.join("/");
}

function relationships(files, path) {
  const slash = path.lastIndexOf("/") + 1;
  const xml = files[`${path.slice(0, slash)}_rels/${path.slice(slash)}.rels`];
  if (!xml) return [];
  return [...elements(strFromU8(xml), "Relationship")].map(({ attributes }) => ({
    id: attribute(attributes, "Id"),
    type: attribute(attributes, "Type") ?? "",
    path: resolvePath(path, attribute(attributes, "Target") ?? ""),
  }));
}

/** Open a workbook and list its sheets. Sheets are only read when chosen. */
export function openWorkbook(bytes) {
  const files = unzipSync(bytes);
  const workbookPath =
    relationships(files, "").find((one) => one.type.endsWith("/officeDocument"))?.path ?? "xl/workbook.xml";
  if (!files[workbookPath]) throw new Error("NOT_A_WORKBOOK");
  const xml = strFromU8(files[workbookPath]);
  const related = relationships(files, workbookPath);
  const partPath = (type) => related.find((one) => one.type.endsWith(`/${type}`))?.path;

  const strings = files[partPath("sharedStrings")];
  const styles = files[partPath("styles")];
  const properties = first(xml, "workbookPr");
  const sheets = [...elements(xml, "sheet")]
    .map(({ attributes }) => {
      const id = attributes.match(/[\w.-]+:id\s*=\s*["']([^"']+)["']/)?.[1];
      const link = related.find((one) => one.id === id);
      return {
        name: attribute(attributes, "name") ?? "Sheet",
        hidden: (attribute(attributes, "state") ?? "visible") !== "visible",
        path: link?.type.endsWith("/worksheet") ? link.path : null,
      };
    })
    .filter((sheet) => sheet.path && files[sheet.path]);

  return {
    files,
    workbookPath,
    sheets,
    strings: strings ? [...elements(strFromU8(strings), "si")].map((one) => richText(one.inner)) : [],
    formats: readFormats(styles ? strFromU8(styles) : ""),
    uses1904: ["1", "true"].includes(properties ? attribute(properties.attributes, "date1904") : null),
  };
}

function* cellsOf(sheetXml) {
  const data = first(sheetXml, "sheetData");
  if (!data || !data.inner) return;
  let rowNumber = 0;
  for (const row of elements(data.inner, "row")) {
    rowNumber = Number(attribute(row.attributes, "r") ?? rowNumber + 1);
    if (!row.inner) continue;
    const rowStart = data.innerStart + row.innerStart;
    let column = -1;
    for (const cell of elements(row.inner, "c")) {
      const reference = attribute(cell.attributes, "r");
      column = reference ? columnIndex(reference) : column + 1;
      yield { ...cell, rowNumber, column, start: rowStart + cell.start, end: rowStart + cell.end };
    }
  }
}

function readCell(cell, book) {
  const type = attribute(cell.attributes, "t") ?? "n";
  if (type === "inlineStr") return richText(cell.inner);
  const raw = first(cell.inner, "v")?.inner ?? "";
  if (raw === "") return "";
  if (type === "s") return book.strings[Number(raw)] ?? "";
  if (type === "str" || type === "e") return decodeText(raw);
  if (type === "b") return raw === "1" ? "TRUE" : "FALSE";
  if (type === "d") return decodeText(raw);
  return formatNumber(raw, book.formats[Number(attribute(cell.attributes, "s") ?? 0)], book.uses1904);
}

/** Read one sheet as [{ number, cells: string[], locked: number[] }]. */
export function readSheet(book, path) {
  const rows = new Map();
  for (const cell of cellsOf(strFromU8(book.files[path]))) {
    if (!rows.has(cell.rowNumber)) rows.set(cell.rowNumber, { number: cell.rowNumber, cells: [], locked: [] });
    const row = rows.get(cell.rowNumber);
    row.cells[cell.column] = readCell(cell, book);
    // Formula cells are shown by their result and never edited.
    if (first(cell.inner, "f") || attribute(cell.attributes, "t") === "e") row.locked.push(cell.column);
  }
  return [...rows.values()]
    .map((row) => ({ ...row, cells: Array.from(row.cells, (value) => value ?? "") }))
    .sort((a, b) => a.number - b.number);
}

/** Replace only the edited cells. `edits` is a list of { rowNumber, column, value }. */
export function patchWorkbook(book, path, edits) {
  const files = { ...book.files };
  if (edits.length) {
    const wanted = new Map(edits.map((edit) => [`${edit.rowNumber}:${edit.column}`, edit.value]));
    const xml = strFromU8(files[path]);
    let result = "";
    let at = 0;
    for (const cell of cellsOf(xml)) {
      const key = `${cell.rowNumber}:${cell.column}`;
      if (!wanted.has(key)) continue;
      const kept = cell.attributes.replace(/\s+t\s*=\s*("[^"]*"|'[^']*')/, "").trimEnd();
      const { ns } = cell;
      result +=
        xml.slice(at, cell.start) +
        `<${ns}c${kept} t="inlineStr"><${ns}is><${ns}t xml:space="preserve">${encodeText(wanted.get(key))}</${ns}t></${ns}is></${ns}c>`;
      at = cell.end;
      wanted.delete(key);
    }
    if (wanted.size) throw new Error("A changed cell could not be found in the original file.");
    files[path] = strToU8(result + xml.slice(at));
    recalculateOnOpen(files, book.workbookPath);
  }
  return zipSync(files);
}

/** Formulas elsewhere may read an edited cell, so ask Excel to work them out again. */
function recalculateOnOpen(files, workbookPath) {
  const xml = strFromU8(files[workbookPath]);
  const settings = first(xml, "calcPr");
  if (!settings || attribute(settings.attributes, "fullCalcOnLoad") !== null) return;
  const opening = `<${settings.ns}calcPr`;
  files[workbookPath] = strToU8(
    xml.slice(0, settings.start) + `${opening} fullCalcOnLoad="1"` + xml.slice(settings.start + opening.length),
  );
}

/** Build a plain workbook. Every value is stored as text, so 00123 keeps its zeros. */
export function writeWorkbook(rows, sheetName = "Sheet1") {
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packages = "http://schemas.openxmlformats.org/package/2006";
  const types = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const body = rows
    .map((row, r) => {
      const cells = row
        .map((value, c) => {
          const reference = `r="${columnLetters(c)}${r + 1}"`;
          if (typeof value === "number") return `<c ${reference}><v>${value}</v></c>`;
          if (value === "") return "";
          return `<c ${reference} t="inlineStr"><is><t xml:space="preserve">${encodeText(value)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");
  const parts = {
    "[Content_Types].xml": `<Types xmlns="${packages}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${types}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${types}.worksheet+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${packages}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="${office}"><sheets><sheet name="${encodeAttribute(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${packages}/relationships"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${main}"><sheetData>${body}</sheetData></worksheet>`,
  };
  return zipSync(
    Object.fromEntries(Object.entries(parts).map(([path, xml]) => [path, strToU8(declaration + xml)])),
  );
}
