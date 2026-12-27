// The monthly report as a PDF file, for where the browser can't print: an iPhone's
// home-screen app. Each page is a picture drawn here, so text in any language looks right
// without a font in the file.
const [WIDTH, HEIGHT, MARGIN] = [595, 842, 36]; // A4, in points
const SHARPNESS = 3; // dots per point: 216 an inch
const COLOURS = { text: "#1f2937", muted: "#6b7280", line: "#d1d5db", shade: "#f3f4f6", expense: "#be123c", revenue: "#15803d" };

/** `text` in lines that fit `width`: broken between words, or inside one that is too long. */
export function linesOf(text, width, widthOf) {
  const lines = [];
  let line = "";
  const put = (piece) => {
    if (line && widthOf(line + piece) > width) {
      lines.push(line.trimEnd());
      line = "";
    }
    line += piece;
  };
  // Chinese can be broken after any character.
  for (const piece of text.match(/[\u2e80-\ud7ff\uf900-\uffef]|[^\s\u2e80-\ud7ff\uf900-\uffef]+|\s+/g) ?? []) {
    if (!piece.trim()) line += line && " ";
    else if (widthOf(piece) <= width) put(piece);
    else for (const letter of piece) put(letter);
  }
  return [...lines, line.trimEnd()];
}

/** A PDF file with one picture (the bytes of a JPEG, as a string) on each page. */
function pdfFile(pictures, width, height) {
  let file = "%PDF-1.4\n";
  const starts = [];
  const add = (body) => {
    starts.push(file.length);
    file += `${starts.length} 0 obj\n${body}\nendobj\n`;
  };
  const stream = (about, data) => `<<${about}/Length ${data.length}>>\nstream\n${data}\nendstream`;
  add("<</Type/Catalog/Pages 2 0 R>>");
  add(`<</Type/Pages/Count ${pictures.length}/Kids[${pictures.map((_, i) => `${3 + 3 * i} 0 R`).join(" ")}]>>`);
  for (const picture of pictures) {
    const n = starts.length + 1;
    add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${WIDTH} ${HEIGHT}]/Contents ${n + 1} 0 R/Resources<</XObject<</P ${n + 2} 0 R>>>>>>`);
    add(stream("", `${WIDTH} 0 0 ${HEIGHT} 0 0 cm /P Do`));
    add(stream(`/Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, picture));
  }
  const table = starts.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("");
  file += `xref\n0 ${starts.length + 1}\n0000000000 65535 f \n${table}trailer\n<</Size ${starts.length + 1}/Root 1 0 R>>\nstartxref\n${file.length}\n%%EOF\n`;
  const bytes = new Uint8Array(file.length);
  for (let i = 0; i < file.length; i++) bytes[i] = file.charCodeAt(i);
  return bytes;
}

/**
 * The bytes of a PDF of the report `{ title, month, totals, head, rows, made }`: `totals`
 * are [label, amount, colour's name], `head` and `rows` the table's texts.
 */
export function reportPdf({ title, month, totals, head, rows, made }) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * SHARPNESS;
  canvas.height = HEIGHT * SHARPNESS;
  const g = canvas.getContext("2d");
  g.scale(SHARPNESS, SHARPNESS);
  g.lineWidth = 0.5;
  const family = getComputedStyle(document.body).fontFamily;
  const font = (size, weight = 400) => { g.font = `${weight} ${size}px ${family}`; };
  const widthOf = (text) => g.measureText(text).width;

  const pictures = [];
  let y;
  const write = (text, x, below, colour = "text", align = "left") => {
    g.fillStyle = COLOURS[colour];
    g.textAlign = align;
    g.fillText(text, x, y + below);
  };
  const startPage = () => {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, WIDTH, HEIGHT);
    y = MARGIN;
  };
  const endPage = () => {
    y = HEIGHT - MARGIN;
    font(8);
    write(String(pictures.length + 1), WIDTH / 2, 8, "muted", "center");
    pictures.push(atob(canvas.toDataURL("image/jpeg", 0.85).split(",")[1]));
  };
  const makeRoom = (height) => {
    if (y + height <= HEIGHT - MARGIN - 8) return false;
    endPage();
    startPage();
    return true;
  };

  // Dates, types and amounts stay on one line; the note gets the room that is left.
  font(9, 600);
  const widths = head.map((_, i) => 12 + rows.reduce((most, row) => Math.max(most, widthOf(row[i])), widthOf(head[i])));
  widths[1] = Math.min(widths[1], 130);
  widths[4] = WIDTH - 2 * MARGIN - widths[0] - widths[1] - widths[2] - widths[3];
  const drawRow = (cells, heading) => {
    font(9, heading ? 600 : 400);
    const texts = cells.map((cell, i) => linesOf(cell, widths[i] - 12, widthOf));
    const height = 12 * Math.max(...texts.map((lines) => lines.length)) + 9;
    if (makeRoom(height)) {
      drawRow(head, true);
      font(9);
    }
    let x = MARGIN;
    texts.forEach((lines, i) => {
      if (heading) {
        g.fillStyle = COLOURS.shade;
        g.fillRect(x, y, widths[i], height);
      }
      g.strokeStyle = COLOURS.line;
      g.strokeRect(x, y, widths[i], height);
      const amount = i === 3;
      lines.forEach((line, n) => write(line, amount ? x + widths[i] - 6 : x + 6, 13 + 12 * n, "text", amount ? "right" : "left"));
      x += widths[i];
    });
    y += height;
  };

  startPage();
  font(17, 700);
  write(title, MARGIN, 16);
  font(10);
  write(month, MARGIN, 32, "muted");
  let x = MARGIN;
  for (const [label, amount, colour] of totals) {
    font(9);
    write(label, x, 56, "muted");
    font(14, 700);
    write(amount, x, 72, colour);
    x += Math.max(110, widthOf(amount) + 24);
  }
  y += 88;
  drawRow(head, true);
  for (const row of rows) drawRow(row);
  makeRoom(24);
  font(8);
  write(made, MARGIN, 18, "muted");
  endPage();
  return pdfFile(pictures, canvas.width, canvas.height);
}
