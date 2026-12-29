// Monthly report (Settings → PDF Report): a white page over the app, sent to the browser's
// print dialog, which can save it as a PDF. Not a window of its own: browsers block those,
// and in an iPhone home-screen app one can't be filled in from here. That app has no print
// dialog either (window.print() does nothing), so there a PDF file is made to be shared.
import { t, locale } from "../i18n.js?v=15"; // query must match app.js so both share one module instance
import { dateFromISO } from "../../utils.js?v=15";
import { isIosHomeScreenApp } from "../google-signin.js?v=1";
import { reportPdf } from "../report-pdf.js?v=1";
import { periodOf, recordsIn, sumUp } from "../totals.js?v=6";

export function createReport(ctx) {
  const { money, escapeHtml, categoryLabel, showFormError } = ctx;
  const sheet = document.getElementById("report");
  const monthField = document.getElementById("pdfReportMonth");
  let appTitle = "";
  let shown = null; // the report's texts

  function open() {
    const month = monthField.value; // "YYYY-MM"
    // Oldest first, as on a bank statement. (The records come newest first.)
    const records = month ? recordsIn(periodOf("month", dateFromISO(`${month}-01`)), ctx.transactions).reverse() : [];
    records.sort((a, b) => (a.dateISO < b.dateISO ? -1 : a.dateISO > b.dateISO ? 1 : 0));
    const loading = !ctx.arrived("transactions");
    showFormError(() => (!month ? t("Pick a month first.")
      : loading ? ctx.stillLoading()
      : !records.length ? t("No transactions found for {month}", { month })
      : ""), document.getElementById("reportError"));
    if (loading || !records.length) return;

    const { expense, revenue, net } = sumUp(records);
    shown = {
      title: t("Account Book — Monthly Report"),
      month,
      totals: [[t("Expense"), money(expense), "expense"], [t("Revenue"), money(revenue), "revenue"], [t("Net"), money(net), "text"]],
      head: [t("Date"), t("Category"), t("Type"), t("Amount"), t("Note")],
      rows: records.map((tx) => [tx.dateISO, categoryLabel(tx), tx.type === "expense" ? t("Expense") : t("Revenue"), money(tx.amount), tx.note || ""]),
      made: t("Generated on {date}", { date: new Date().toLocaleString(locale()) }),
    };
    const cells = (tag, texts) => `<tr>${texts.map((text) => `<${tag}>${escapeHtml(text)}</${tag}>`).join("")}</tr>`;
    document.getElementById("reportPage").innerHTML = `
      <h1>${escapeHtml(shown.title)}</h1>
      <p>${escapeHtml(month)}</p>
      <dl class="report-totals">
        ${shown.totals.map(([label, amount, colour]) => `<div><dt>${escapeHtml(label)}</dt><dd class="report-${colour}">${escapeHtml(amount)}</dd></div>`).join("")}
      </dl>
      <table>
        <thead>${cells("th", shown.head)}</thead>
        <tbody>${shown.rows.map((row) => cells("td", row)).join("")}</tbody>
      </table>
      <p class="report-date">${escapeHtml(shown.made)}</p>`;

    sheet.hidden = false;
    sheet.scrollTop = 0;
    document.documentElement.classList.add("report-open"); // prints the report instead of the app
    appTitle = document.title;
    document.title = t("Report {month}", { month }); // the PDF's file name
    print();
  }

  function print() {
    if (isIosHomeScreenApp()) ctx.saveFile(`${document.title}.pdf`, "application/pdf", reportPdf(shown));
    else window.print();
  }

  function close() {
    sheet.hidden = true;
    document.documentElement.classList.remove("report-open");
    document.title = appTitle;
  }

  function wire() {
    document.getElementById("exportPdfBtn").addEventListener("click", open);
    document.getElementById("reportPrintBtn").addEventListener("click", print);
    document.getElementById("reportCloseBtn").addEventListener("click", close);
  }

  return { wire, close };
}
