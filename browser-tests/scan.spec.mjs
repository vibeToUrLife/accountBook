// Scanning a receipt: what is filled in, what the dialog says meanwhile, and what
// happens when something doesn't work. The text recognition is a stand-in; how receipts
// are read is tested in tests/receipt-text.test.mjs.
import { appTests, settle, PNG, U, cat, ts } from "./lib.mjs";

const app = appTests();

const RECEIPT = "==========================\nKEDAI RUNCIT AH HOCK\n**************************\nMILO 1KG 23.90\nMAGGI KARI 4.70\nTOTAL RM 28.60\nCASH 50.00\nCHANGE 21.40";

// window.__ocr.load / .read are called like the real thing; `photos` keeps the size of
// every photo that was read.
const OCR = (text = RECEIPT) => `
  window.__ocr = { text: ${JSON.stringify(text)}, workers: 0, stopped: 0, photos: [], load: () => {}, read: () => {} };
  window.Tesseract = { createWorker: (lang, oem, options) => {
    __ocr.workers++;
    const worker = { terminate: () => { __ocr.stopped++; }, recognize: async (photo) => {
      const img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = photo; });
      __ocr.photos.push([img.naturalWidth, img.naturalHeight]);
      const text = __ocr.text;
      await __ocr.read();
      return { data: { text } };
    } };
    return (async () => { await __ocr.load(options); return worker; })();
  } };`;

const status = (page) => page.textContent("#receiptStatus");
const pick = (page, buffer = PNG, name = "r.png") => page.setInputFiles("#receiptFileInput", { name, mimeType: "image/png", buffer });
const ended = (page) => page.waitForFunction(() => !document.getElementById("receiptResult").hidden, null, { timeout: 5000 });
const says = (page, words) => page.waitForFunction((w) => document.getElementById("receiptStatus").textContent.includes(w), words, { timeout: 5000 }).then(() => true, () => false);

app("scan: the total goes into the form (not the cash), with a note that reads well", { init: OCR() }, async (page, check) => {
  await page.click("#scanReceiptBtn");
  // As big as a phone's photo.
  const photo = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 3000, height: 4000 });
    canvas.getContext("2d").fillRect(0, 0, 10, 10);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await pick(page, Buffer.from(photo, "base64"));
  await ended(page);
  check("the total is shown", /\b28\.60$/.test(await page.textContent("#receiptAmountResult")), await page.textContent("#receiptAmountResult"));
  check("the photo is shown", await page.isVisible("#receiptPreview"));
  check("a photo is made smaller before it is read", JSON.stringify(await page.evaluate(() => window.__ocr.photos)) === "[[1500,2000]]", JSON.stringify(await page.evaluate(() => window.__ocr.photos)));
  await page.click("#receiptApplyBtn");
  check("the dialog closes", !(await page.isVisible("#receiptModal")));
  check("amount", (await page.inputValue("#txAmount")).includes("28.60"), await page.inputValue("#txAmount"));
  const note = await page.inputValue("#txNote");
  check("no rows of = or * in the note", note === "KEDAI RUNCIT AH HOCK MILO 1KG 23.90 MAGGI KARI 4.70", note);
});

app("scan: a receipt that was recorded already is noticed at once", {
  init: OCR(),
  seed: [cat("c1", "Food"), [U + "transactions/t1", { categoryId: "c1", type: "expense", amount: 28.6, note: "", dateISO: "2026-10-31", createdAt: ts("2026-10-31T01:00:00Z") }]],
}, async (page, check) => {
  await page.click("#scanReceiptBtn"); await pick(page); await ended(page);
  await page.click("#receiptApplyBtn");
  check("a similar record exists", await page.isVisible("#duplicateWarning"));
});

app("scan: the dialog says what it is doing, in Chinese, also for the first photo", { lang: "zh", init: OCR() }, async (page, check) => {
  await page.evaluate(() => {
    window.__ocr.load = () => new Promise((ok) => { window.__loaded = ok; });
    window.__ocr.read = () => new Promise((ok) => { window.__done = ok; });
  });
  await page.click("#scanReceiptBtn");
  await pick(page);
  check("loading", await says(page, "正在加载识别引擎"), await status(page));
  await page.evaluate(() => window.__loaded());
  await page.waitForFunction(() => window.__done);
  await settle(page, 200);
  check("reading", (await status(page)).includes("正在识别收据"), await status(page));
  await page.evaluate(() => window.__done());
  await ended(page);
  check("done", (await status(page)).includes("完成"), await status(page));
  check("the pictures' descriptions are Chinese", (await page.getAttribute("#receiptPreview", "alt")) === "收据预览" && (await page.getAttribute("#receiptLightboxImg", "alt")) === "收据大图");
});

app("scan: when it can't work, it says why, and the next try works", { lang: "zh", init: OCR() }, async (page, check) => {
  await page.evaluate(() => { window.__ocr.load = () => Promise.reject(new Error("Failed to load worker")); });
  await page.click("#scanReceiptBtn");
  await pick(page);
  check("offline: it needs the internet", await says(page, "需要联网"), await status(page));
  // The real one never answers when the language file can't be downloaded: it only calls errorHandler.
  await page.evaluate(() => { window.__ocr.load = (options) => { options.errorHandler("Network error"); return new Promise(() => {}); }; });
  await page.click("#closeReceiptModal");
  await page.click("#scanReceiptBtn");
  check("reopened: empty", (await status(page)) === "" && !(await page.isVisible("#receiptPreview")));
  await pick(page);
  check("the connection drops half-way", await says(page, "需要联网"), await status(page));

  await page.evaluate(() => { window.__ocr.load = () => {}; window.__ocr.read = () => Promise.reject(new Error("memory access out of bounds")); });
  await pick(page);
  check("the photo can't be read", await says(page, "这张照片无法识别"), await status(page));
  await page.evaluate(() => { window.__ocr.read = () => {}; });
  await pick(page);
  await ended(page);
  check("the next one is, by a new engine", (await page.evaluate(() => window.__ocr.stopped)) === 1 && (await page.evaluate(() => window.__ocr.workers)) === 4, JSON.stringify(await page.evaluate(() => window.__ocr)));

  await pick(page, Buffer.from("not a picture"), "x.png");
  check("not a picture", await says(page, "这张照片无法识别") && !(await page.isVisible("#receiptPreview")) && !(await page.isVisible("#receiptResult")), await status(page));
  await page.evaluate(() => { window.__ocr.text = "\n---\n"; });
  await pick(page);
  check("nothing found", await says(page, "这张照片无法识别") && !(await page.isVisible("#receiptResult")), await status(page));
});

app("scan: a photo still being read when its dialog closes writes nothing any more", { init: OCR() }, async (page, check) => {
  const waiting = () => page.waitForFunction(() => window.__done);
  const finish = () => page.evaluate(() => { const done = window.__done; window.__done = null; done(); });
  await page.evaluate(() => { window.__ocr.read = () => new Promise((ok) => { window.__done = ok; }); });
  await page.click("#scanReceiptBtn");
  await pick(page);
  await waiting();
  await page.click("#closeReceiptModal");
  await page.click("#scanReceiptBtn");
  await finish();
  await settle(page, 200);
  check("the reopened dialog stays empty", !(await page.isVisible("#receiptResult")) && !(await page.isVisible("#receiptPreview")) && (await status(page)) === "", await status(page));

  // Another photo while the first is still being read: only the last one counts.
  await pick(page);
  await waiting();
  await page.evaluate(() => { window.__first = window.__done; window.__done = null; window.__ocr.text = "OTHER SHOP\nTOTAL 9.90"; });
  await pick(page);
  await waiting();
  await finish();
  await ended(page);
  await page.evaluate(() => window.__first());
  await settle(page, 200);
  check("the last photo's total", /\b9\.90$/.test(await page.textContent("#receiptAmountResult")), await page.textContent("#receiptAmountResult"));
});

// A camera that gives the size it is asked for, or 640 × 480 like the real ones.
const CAMERA = `
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async ({ video }) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: video.width?.ideal || 640, height: video.height?.ideal || 480 });
    setInterval(() => canvas.getContext("2d").fillRect(Math.random() * 99, 0, 9, 9), 50);
    return (window.__camera = canvas.captureStream(10));
  } } });`;

app("scan: the camera's picture is big enough to read small print", { init: OCR() + CAMERA }, async (page, check) => {
  await page.click("#scanReceiptBtn");
  await page.click("#receiptCameraBtn");
  await page.waitForFunction(() => document.getElementById("receiptVideo").videoWidth > 0);
  await page.click("#receiptCaptureBtn");
  await ended(page);
  const [[width, height]] = await page.evaluate(() => window.__ocr.photos);
  check("size", width >= 1280 && height >= 720, `${width}x${height}`);
  check("the camera is off again", await page.evaluate(() => window.__camera.getTracks().every((track) => track.readyState === "ended")) && !(await page.isVisible("#receiptVideo")));
  await settle(page, 450); // sooner it would be a double tap
  await page.click("#receiptRetryBtn");
  check("Try Again: empty", !(await page.isVisible("#receiptResult")) && !(await page.isVisible("#receiptPreview")) && (await status(page)) === "");
});
