// Opens the file of a statement for js/statement.js: a PDF, a CSV file, or a table that was made
// for Excel. Everything is read on this device; the file goes nowhere. PDFs are read by pdf.js
// (vendor/, by Mozilla), which is only loaded when there is one.
import { roundMoney } from "../utils.js?v=15";
import { readCsv } from "./statement-rows.js?v=2";

// Not in sw.js: together they are larger than the whole app, and most people never need them.
// Once loaded, they are there offline too.
const PDF_JS = new URL("../vendor/pdf.js?v=1", import.meta.url).href;
const PDF_WORKER = new URL("../vendor/pdf.worker.js?v=1", import.meta.url).href;
// What the characters of Chinese fonts are that aren't in the file itself.
const PDF_CHARACTERS = new URL("../vendor/cmaps/", import.meta.url).href;

const fail = (code, cause) => Object.assign(new Error(code, { cause }), { code });

/**
 * What is in the file: { sheets } with the rows of texts in each table, or { pages } with those of
 * a PDF, each piece as { text, x, y, width, size }. `askPassword(again)` resolves to the password of a locked
 * PDF (`again`: the last one wasn't right) or to null to give up; then this returns null.
 * `onPage(n, of)` is called before each page; an error from it stops the reading.
 *
 * Throws an error with a `code`: "old-excel" and "picture" can't be read here, "no-text" is a PDF
 * of pictures, "no-reader" means pdf.js couldn't be loaded, "broken" is anything else.
 */
export async function openStatement(file, { askPassword, onPage = () => {} }) {
  const bytes = new Uint8Array(await file.arrayBuffer().catch((err) => { throw fail("broken", err); }));
  const kind = kindOf(bytes);
  if (kind === "pdf") return readPdf(bytes, { askPassword, onPage });
  if (kind === "old-excel" || kind === "picture") throw fail(kind);
  try {
    if (kind === "excel") return { sheets: await sheetsOfWorkbook(bytes) };
    const text = textOf(bytes);
    return { sheets: kind === "excel-xml" ? sheetsOfXml(text) : [kind === "page" ? rowsOfPage(text) : readCsv(text)] };
  } catch (err) {
    throw fail("broken", err);
  }
}

/**
 * What a file is, told by how it starts: "pdf", "excel", "old-excel", "picture", or as some banks
 * make an .xls: "excel-xml" and "page" (HTML). Else "text".
 */
export function kindOf(bytes) {
  const start = String.fromCharCode(...bytes.subarray(0, 1024)).replaceAll("\0", "");
  if (start.includes("%PDF-")) return "pdf";
  if (start.startsWith("PK\x03\x04")) return "excel";
  if (start.startsWith("\xd0\xcf\x11\xe0")) return "old-excel";
  if (PICTURE.test(String.fromCharCode(...bytes.subarray(0, 16)))) return "picture";
  if (/<(\w+:)?Workbook\b/.test(start) && start.includes("office:spreadsheet")) return "excel-xml";
  return /<(!doctype|html|table|body|meta)\b/i.test(start) ? "page" : "text";
}
const PICTURE = /^(\xff\xd8\xff|\x89PNG|GIF8|RIFF....WEBP|....ftyp)/s;

/** The text of a file, however it was saved: as Unicode, in Chinese (GB 18030) or as Windows does. */
export function textOf(bytes) {
  const read = (name) => {
    try {
      return new TextDecoder(name, { fatal: true }).decode(bytes);
    } catch {
      return null;
    }
  };
  // UTF-16 starts with a mark. If that is missing, every other byte of Latin text is zero.
  const start = bytes.subarray(0, 200);
  const zeros = (odd) => start.filter((byte, i) => !byte && i % 2 === odd).length * 4 > start.length;
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || zeros(1)) return new TextDecoder("utf-16le").decode(bytes);
  if ((bytes[0] === 0xfe && bytes[1] === 0xff) || zeros(0)) return new TextDecoder("utf-16be").decode(bytes);
  const chinese = () => {
    const text = read("gb18030");
    return text && /[\u4e00-\u9fff]{2}/.test(text) ? text : null;
  };
  return read("utf-8") ?? chinese() ?? new TextDecoder("windows-1252").decode(bytes);
}

/** The rows of the tables in a web page. What goes over several rows (one date for a day's payments) is in each. */
function rowsOfPage(html) {
  const page = new DOMParser().parseFromString(html, "text/html");
  for (const end of page.querySelectorAll("br, p, div, li")) end.after(" ");
  let over = []; // for each column, what is still to come in it from the rows above: { text, rows }
  let table = null;
  return [...page.querySelectorAll("tr")].filter((row) => !row.querySelector("tr")).map((row) => {
    if (row.closest("table") !== table) [table, over] = [row.closest("table"), []];
    const cells = [];
    const above = () => { while (over[cells.length]?.rows > 0) cells.push((over[cells.length].rows--, over[cells.length].text)); };
    for (const cell of row.cells) {
      above();
      for (let n = 0; n < Math.min(cell.colSpan, 50); n++) {
        const text = n ? "" : cell.textContent;
        over[cells.length] = { text, rows: cell.rowSpan - 1 };
        cells.push(text);
      }
    }
    above();
    return cells;
  });
}

// ── Excel (.xlsx): a zip file of XML ────────────────────────────────────────

const xmlOf = (text) => new DOMParser().parseFromString(text, "text/xml");
const all = (node, name) => [...node.getElementsByTagNameNS("*", name)];

/** The rows of the sheets in what Excel 2003 called an XML Spreadsheet, days as 2026-10-31. */
function sheetsOfXml(text) {
  const attribute = (node, name) => [...node.attributes].find((a) => a.localName === name)?.value;
  return all(xmlOf(text), "Worksheet").map((sheet) => all(sheet, "Row").map((row) => {
    const cells = [];
    for (const cell of all(row, "Cell")) {
      const at = Number(attribute(cell, "Index")) - 1;
      const data = all(cell, "Data")[0];
      const said = data?.textContent ?? "";
      const [place, across] = [at >= 0 ? at : cells.length, Number(attribute(cell, "MergeAcross")) || 0];
      if (place + across > 500) continue;
      cells[place] = data && attribute(data, "Type") === "DateTime" ? said.slice(0, 10) : said;
      for (let n = 1; n <= across; n++) cells[place + n] = "";
    }
    return Array.from(cells, (said) => said ?? "");
  }));
}

/** The rows of each sheet, days as 2026-10-31. */
async function sheetsOfWorkbook(bytes) {
  const files = filesOfZip(bytes);
  const xml = async (name) => xmlOf(files.has(name) ? await files.get(name)() : "<none/>");
  const textIn = (node) => all(node, "t").filter((t) => t.parentNode.localName !== "rPh").map((t) => t.textContent).join(""); // not how it is pronounced

  const texts = all(await xml("xl/sharedStrings.xml"), "si").map(textIn);
  const styles = await xml("xl/styles.xml");
  const formats = new Map(all(styles, "numFmt").map((f) => [f.getAttribute("numFmtId"), f.getAttribute("formatCode") ?? ""]));
  const isDay = (id) => (formats.has(id) ? /[dy]/i.test(formats.get(id).replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")) : (id >= 14 && id <= 17) || id == 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58));
  const days = all(styles, "cellXfs").flatMap((list) => all(list, "xf")).map((xf) => isDay(xf.getAttribute("numFmtId")));
  const from1904 = all(await xml("xl/workbook.xml"), "workbookPr").some((p) => /^(1|true)$/.test(p.getAttribute("date1904") ?? ""));

  const valueOf = (cell) => {
    const [type, value] = [cell.getAttribute("t"), all(cell, "v")[0]?.textContent ?? ""];
    if (type === "s") return texts[value] ?? "";
    if (type === "inlineStr") return textIn(cell);
    const number = Number(value);
    if (type && type !== "n" || value === "" || !Number.isFinite(number)) return value;
    if (days[cell.getAttribute("s")] && number >= 1) return new Date(Date.UTC(1899, 11, 30) + (Math.floor(number) + (from1904 ? 1462 : 0)) * 864e5).toISOString().slice(0, 10);
    return String(roundMoney(number)); // 12.300000000000001
  };
  const columnOf = (place) => [...(/^[A-Z]+/.exec(place ?? "") ?? [""])[0]].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;

  const sheets = [];
  const names = [...files.keys()].filter((name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name));
  for (const name of names.sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
    sheets.push(all(await xml(name), "row").map((row) => {
      const cells = [];
      for (const cell of all(row, "c")) {
        const at = columnOf(cell.getAttribute("r"));
        cells[at < 0 ? cells.length : at] = valueOf(cell);
      }
      return Array.from(cells, (text) => text ?? "");
    }));
  }
  return sheets;
}

/** The files in a zip file: their name → a function that reads their text. */
function filesOfZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (view.getUint32(end, true) !== 0x06054b50) end--; // throws when there is none
  const files = new Map();
  for (let i = view.getUint16(end + 10, true), at = view.getUint32(end + 16, true); i > 0; i--) {
    const [packed, size, name] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true)];
    const place = view.getUint32(at + 42, true);
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), () => {
      const start = place + 30 + view.getUint16(place + 26, true) + view.getUint16(place + 28, true);
      const data = new Blob([bytes.subarray(start, start + size)]).stream();
      return new Response(packed ? data.pipeThrough(new DecompressionStream("deflate-raw")) : data).text();
    });
    at += 46 + name + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}

// ── PDF ─────────────────────────────────────────────────────────────────────

async function readPdf(bytes, { askPassword, onPage }) {
  const pdfjs = await import(PDF_JS).catch((err) => { throw fail("no-reader", err); });
  pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER;
  const task = pdfjs.getDocument({ data: bytes, cMapUrl: PDF_CHARACTERS, cMapPacked: true, isEvalSupported: false, disableFontFace: true, verbosity: 0 });
  let gaveUp = false;
  task.onPassword = async (answer, reason) => {
    const password = await askPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
    gaveUp = password == null;
    answer(gaveUp ? new Error("no password") : password);
  };
  const pages = [];
  try {
    const file = await task.promise;
    for (let n = 1; n <= file.numPages; n++) {
      onPage(n, file.numPages);
      const page = await file.getPage(n);
      pages.push(itemsOf(await page.getTextContent(), page.getViewport({ scale: 1 })));
      page.cleanup();
    }
  } catch (err) {
    if (gaveUp) return null;
    throw fail("broken", err);
  } finally {
    task.destroy();
  }
  if (!pages.some((items) => items.length)) throw fail("no-text");
  return { pages };
}

/** A page's pieces of text, each with its place. Text that doesn't lie flat (a mark across the page) is left out. */
export function itemsOf({ items }, viewport) {
  const [a, b, c, d, e, f] = viewport.transform; // also turns a page that is stored on its side
  return items.filter((item) => item.str?.trim()).map(({ str, width, height, transform: t }) => ({
    text: str,
    x: a * t[4] + c * t[5] + e,
    y: b * t[4] + d * t[5] + f,
    width,
    size: height || Math.hypot(t[2], t[3]),
    flat: a * t[0] + c * t[1] > 10 * Math.abs(b * t[0] + d * t[1]),
  })).filter((item) => item.flat);
}
