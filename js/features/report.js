// Monthly report (Settings → PDF Report): a white page over the app, sent to the browser's
// print dialog, which can save it as a PDF. Not a window of its own: browsers block those,
// and in an iPhone home-screen app one can't be filled in from here.
import { t, locale } from "../i18n.js?v=9"; // query must match app.js so both share one module instance
import { dateFromISO } from "../../utils.js?v=11";
import { periodOf, recordsIn, sumUp } from "../totals.js?v=2";

export function createReport(ctx) {
  const { money, escapeHtml, categoryLabel, showFormError } = ctx;
  const sheet = document.getElementById("report");
  const monthField = document.getElementById("pdfReportMonth");
  let appTitle = "";

  function open() {
    const month = monthField.value; // "YYYY-MM"
    // Oldest first, as on a bank statement. (The records come newest first.)
    const records = month ? recordsIn(periodOf("month", dateFromISO(`${month}-01`)), ctx.transactions).reverse() : [];
    records.sort((a, b) => (a.dateISO < b.dateISO ? -1 : a.dateISO > b.dateISO ? 1 : 0));
    showFormError(() => (!month ? t("Pick a month first.") : records.length ? "" : t("No transactions found for {month}", { month })), document.getElementById("reportError"));
    if (!records.length) return;

    const { expense, revenue, net } = sumUp(records);
    const rows = records.map((tx) => `<tr>
        <td>${escapeHtml(tx.dateISO)}</td>
        <td>${escapeHtml(categoryLabel(tx))}</td>
        <td>${tx.type === "expense" ? t("Expense") : t("Revenue")}</td>
        <td>${money(tx.amount)}</td>
        <td>${escapeHtml(tx.note || "")}</td>
      </tr>`).join("");
    document.getElementById("reportPage").innerHTML = `
      <h1>${t("Account Book — Monthly Report")}</h1>
      <p>${escapeHtml(month)}</p>
      <dl class="report-totals">
        <div><dt>${t("Expense")}</dt><dd class="report-expense">${money(expense)}</dd></div>
        <div><dt>${t("Revenue")}</dt><dd class="report-revenue">${money(revenue)}</dd></div>
        <div><dt>${t("Net")}</dt><dd>${money(net)}</dd></div>
      </dl>
      <table>
        <thead><tr><th>${t("Date")}</th><th>${t("Category")}</th><th>${t("Type")}</th><th>${t("Amount")}</th><th>${t("Note")}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="report-date">${t("Generated on {date}", { date: escapeHtml(new Date().toLocaleString(locale())) })}</p>`;

    sheet.hidden = false;
    sheet.scrollTop = 0;
    document.documentElement.classList.add("report-open"); // prints the report instead of the app
    appTitle = document.title;
    document.title = t("Report {month}", { month }); // the PDF's file name
    window.print();
  }

  function close() {
    sheet.hidden = true;
    document.documentElement.classList.remove("report-open");
    document.title = appTitle;
  }

  function wire() {
    document.getElementById("exportPdfBtn").addEventListener("click", open);
    document.getElementById("reportPrintBtn").addEventListener("click", () => window.print());
    document.getElementById("reportCloseBtn").addEventListener("click", close);
  }

  return { wire, close };
}
