// Makes the files that the import of bank statements is tested with: a PDF, also a locked one,
// and an Excel workbook. Just enough of both formats for the app to read them.
import { createHash } from "node:crypto";
import { crc32, deflateRawSync } from "node:zlib";

// ── PDF ─────────────────────────────────────────────────────────────────────

const md5 = (...parts) => createHash("md5").update(Buffer.concat(parts)).digest();
function rc4(key, data) {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  let [i, j] = [0, 0];
  return Buffer.from(data.map((byte) => { i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; return byte ^ s[(s[i] + s[j]) & 255]; }));
}
const PAD = Buffer.from("28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A", "hex");
const padded = (password) => Buffer.concat([Buffer.from(password, "latin1"), PAD]).subarray(0, 32);

/**
 * A PDF. Each page is a list of lines [y from the top, [x, text], …]; a text that starts with
 * ">" ends at x, as amounts do. With a `password` it opens only with that. Chinese is written
 * with a font that isn't in the file, as banks do that count on Adobe's.
 */
export function pdfOf(pages, password) {
  // Courier: every letter is 0.6 of the size wide.
  const content = (lines) => lines.flatMap(([y, ...texts]) => texts.map(([x, said]) => {
    const text = said.replace(/^>/, "");
    const at = `${said === text ? x : x - text.length * 4.8} ${842 - y} Td`;
    if (/[\u3400-\u9fff]/.test(text)) return `BT /F2 8 Tf ${at} <${[...text].map((c) => c.charCodeAt(0).toString(16).padStart(4, "0")).join("")}> Tj ET`;
    return `BT /F1 8 Tf ${at} (${text.replace(/[\\()]/g, "\\$&")}) Tj ET`;
  })).join("\n");

  const id = md5(Buffer.from("test"));
  const owner = rc4(md5(padded(password ?? "")).subarray(0, 5), padded(password ?? ""));
  const key = md5(padded(password ?? ""), owner, Buffer.from([0xfc, 0xff, 0xff, 0xff]), id).subarray(0, 5);
  const locked = (n, data) => (password == null ? data : rc4(md5(key, Buffer.from([n & 255, n >> 8, 0, 0, 0])).subarray(0, 10), data));

  const chinese = `<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /DW 1000 /FontDescriptor << /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [-25 -254 1000 880] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 880 /StemV 93 >> >>] >>`;
  const objects = [`<< /Type /Catalog /Pages 2 0 R >>`, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] >>`, `<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>`, chinese];
  pages.forEach((lines, i) => {
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    const stream = locked(6 + i * 2, Buffer.from(content(lines), "latin1"));
    objects.push(Buffer.concat([Buffer.from(`<< /Length ${stream.length} >>\nstream\n`), stream, Buffer.from("\nendstream")]));
  });
  const hex = (data) => `<${data.toString("hex")}>`;
  if (password != null) objects.push(`<< /Filter /Standard /V 1 /R 2 /P -4 /O ${hex(owner)} /U ${hex(rc4(key, PAD))} >>`);

  const parts = [Buffer.from("%PDF-1.4\n")];
  const places = [];
  let length = parts[0].length;
  const add = (data) => { parts.push(data); length += data.length; };
  objects.forEach((object, i) => {
    places.push(length);
    add(Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.from(object), Buffer.from("\nendobj\n")]));
  });
  const start = length;
  add(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((place) => `${String(place).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /ID [${hex(id)} ${hex(id)}]${password == null ? "" : ` /Encrypt ${objects.length} 0 R`} >>\nstartxref\n${start}\n%%EOF\n`));
  return Buffer.concat(parts);
}

// ── Excel ───────────────────────────────────────────────────────────────────

/** A zip file of { name: text }. */
function zipOf(files) {
  const [bodies, list] = [[], []];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const [data, called] = [Buffer.from(text), Buffer.from(name)];
    const packed = deflateRawSync(data);
    const about = Buffer.alloc(26); // from the version needed on, the same in both places
    [20, 0, 8, 0, 0].forEach((n, i) => about.writeUInt16LE(n, i * 2));
    [crc32(data), packed.length, data.length].forEach((n, i) => about.writeUInt32LE(n, 10 + i * 4));
    about.writeUInt16LE(called.length, 22);
    const place = Buffer.alloc(4);
    place.writeUInt32LE(at);
    bodies.push(Buffer.from("PK\x03\x04"), about, called, packed);
    list.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), about, Buffer.alloc(10), place, called);
    at += 30 + called.length + packed.length;
  }
  const index = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(list.length / 5, 8);
  end.writeUInt16LE(list.length / 5, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...bodies, index, end]);
}

/**
 * A workbook as Excel saves it: a sheet that says "Summary", and one for each list of `rows`. A
 * Date becomes a day, a number a number, and a text one of the shared ones.
 */
export function xlsxOf(...tables) {
  const texts = [];
  const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const cell = (value, r, c) => {
    const place = `r="${String.fromCharCode(65 + c)}${r + 1}"`;
    if (value === "" || value == null) return ""; // Excel leaves these out
    if (value instanceof Date) return `<c ${place} s="1"><v>${(value - Date.UTC(1899, 11, 30)) / 864e5}</v></c>`;
    if (typeof value === "number") return `<c ${place} s="2"><v>${value}</v></c>`;
    if (!texts.includes(value)) texts.push(value);
    return `<c ${place} t="s"><v>${texts.indexOf(value)}</v></c>`;
  };
  const sheet = (list) => `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${list.map((cells, r) => `<row r="${r + 1}">${cells.map((value, c) => cell(value, r, c)).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const sheets = [[["Summary"]], ...tables].map(sheet);
  return zipOf({
    "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    "xl/workbook.xml": `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><workbookPr/></workbook>`,
    "xl/styles.xml": `<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="&quot;RM &quot;#,##0.00;[Red]-#,##0.00"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="165"/></cellXfs></styleSheet>`,
    "xl/sharedStrings.xml": `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${texts.map((text) => `<si><t>${escape(text)}</t></si>`).join("")}</sst>`,
    ...Object.fromEntries(sheets.map((xml, n) => [`xl/worksheets/sheet${n + 1}.xml`, xml])),
  });
}
