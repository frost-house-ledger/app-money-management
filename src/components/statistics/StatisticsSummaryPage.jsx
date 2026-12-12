import React, { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import { convertBaseAmountToDisplay, formatCurrency } from "../../lib/currency.js";
import SavingsSimulationPanel from "./SavingsSimulationPanel.jsx";
import { logError } from "../../lib/logger.js";
import { isRecurringActiveInMonth } from "../../lib/recurring.js";
import { loadAnnualCategoryTargets } from "../../lib/categoryTargets.js";

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Tooltip,
  Legend,
  BarController,
} from "chart.js";

import { Bar } from "react-chartjs-2";
ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend, BarController);


function formatDelta(value, currency, rates, includePlus = true) {
  const amount = Number(value || 0);
  const sign = amount > 0 && includePlus ? "+" : amount < 0 ? "-" : "";
  return `${sign}${formatCurrency(Math.abs(amount), currency, rates)}`;
}

function getMonthlyNet(row) {
  return Number(row?.income || 0) - Number(row?.fee || 0);
}

function addDays(isoDate, amount) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function endOfMonth(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()).padStart(2, "0")}`;
}

function formatCompactAmount(value, currency, rates, locale) {
  const amount = convertBaseAmountToDisplay(value, currency, rates);
  return new Intl.NumberFormat(locale || undefined, {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(amount);
}

export default function StatisticsSummaryPage({ selectedMonth, setSelectedMonth = () => {}, selectedCurrency, exchangeRates, locale, t, currentBalance, currentBalanceDate, showSimulation = false, setShowSimulation = () => {} }) {
  const fallbackYear = String(new Date().getFullYear());
  const year = /^\d{4}-\d{2}$/.test(selectedMonth || "") ? selectedMonth.slice(0, 4) : fallbackYear;
  const [rows, setRows] = useState([]);
  const [loadState, setLoadState] = useState("loading");
  const [loadError, setLoadError] = useState("");
  const [dailyEntries, setDailyEntries] = useState([]);
  const [recurringItems, setRecurringItems] = useState([]);
  const [targetForecastByMonth, setTargetForecastByMonth] = useState({});
  const [dailyLoadState, setDailyLoadState] = useState("loading");
  const [monthlyTableOpen, setMonthlyTableOpen] = useState(true);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState("");
  const standaloneBalance = currentBalance === undefined;
  const [legacyBalance] = useState(() => localStorage.getItem("analysis:currentBalance") || "");
  const balanceValue = standaloneBalance ? legacyBalance : currentBalance;


  async function loadAnnualSummary() {
    const fromMonth = `${year}-01`;
    const toMonth = `${year}-12`;
    setLoadState("loading");
    setLoadError("");
    try {
      const result = await api.summary.range({ fromMonth, toMonth });
      setRows(Array.isArray(result) ? result : []);
      setLoadState("ready");
    } catch (err) {
      logError("StatisticsSummaryPage.load", err);
      setRows([]);
      setLoadError(t?.errorLoadFailed || "Failed to load statistics.");
      setLoadState("error");
    }
  }

  async function loadAnnualDailyEntries() {
    setDailyLoadState("loading");
    try {
      const months = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`);
      const [entryResults, recurringResult, targetsResult] = await Promise.all([
        api?.entry?.list
          ? Promise.all(months.map((month) => api.entry.list({ month })))
          : Promise.resolve([]),
        api?.recurring?.list ? api.recurring.list() : Promise.resolve([]),
        loadAnnualCategoryTargets(api, year)
      ]);
      setDailyEntries(entryResults.flatMap((result) => Array.isArray(result) ? result : []));
      setRecurringItems(Array.isArray(recurringResult) ? recurringResult : []);
      setTargetForecastByMonth(targetsResult.targetForecastByMonth);
      setDailyLoadState("ready");
    } catch (err) {
      logError("StatisticsSummaryPage.loadDailyEntries", err);
      setDailyEntries([]);
      setRecurringItems([]);
      setDailyLoadState("error");
    }
  }

  useEffect(() => {
    loadAnnualSummary();
    loadAnnualDailyEntries();
  }, [year]);
  const safeRows = Array.isArray(rows) ? rows : [];
  const actualDataReady = dailyLoadState === "ready";

  const actualMonthlyTotals = useMemo(() => {
    const totals = {};
    for (const row of dailyEntries) {
      const month = String(row.entryDate || "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(month)) continue;
      if (!totals[month]) totals[month] = { income: 0, fee: 0 };
      if (row.type === "income" || row.type === "fee") {
        totals[month][row.type] += Number(row.amount || 0);
      }
    }
    for (const item of recurringItems) {
      if (item.type !== "income") continue;
      for (let monthNumber = 1; monthNumber <= 12; monthNumber += 1) {
        const month = `${year}-${String(monthNumber).padStart(2, "0")}`;
        if (!isRecurringActiveInMonth(item, month)) continue;
        if (!totals[month]) totals[month] = { income: 0, fee: 0 };
        totals[month].income += Number(item.amount || 0);
      }
    }
    return totals;
  }, [dailyEntries, recurringItems, year]);

  const expectedExpensesByMonth = useMemo(() => {
    return Object.fromEntries(Object.entries(targetForecastByMonth).map(([month, targets]) => {
      const values = Object.values(targets || {})
        .filter((value) => value !== "" && value != null)
        .map(Number)
        .filter(Number.isFinite);
      return [month, values.length > 0 ? values.reduce((sum, value) => sum + value, 0) : null];
    }));
  }, [targetForecastByMonth]);

  const rowsWithDiff = useMemo(() => {
    try {
      return safeRows.map((row, index) => {
        if (index === 0) {
          return { ...row, diffFromPrevious: null };
        }
        const prev = safeRows[index - 1];
        return {
          ...row,
          diffFromPrevious: getMonthlyNet(row) - getMonthlyNet(prev)
        };
      });
    } catch (err) {
      logError("StatisticsSummaryPage.rowsWithDiff", err);
      return [];
    }
  }, [safeRows]);

  // Derived net-series for the monthly summary (labels, per-month net, cumulative net)
  const rowsNetSeries = useMemo(() => {
    try {
      const labels = (rowsWithDiff || []).map((r) => r.month || "");
      const net = (rowsWithDiff || []).map(getMonthlyNet);
      const cumulative = [];
      let running = 0;
      for (const n of net) {
        running += n;
        cumulative.push(running);
      }
      return { labels, net, cumulative };
    } catch (e) {
      logError('StatisticsSummaryPage.rowsNetSeries', e);
      return { labels: [], net: [], cumulative: [] };
    }
  }, [rowsWithDiff]);

  // Treat the entered balance as the value at the selected date's month.
  const cumulativeNetWithBaseline = useMemo(() => {
    try {
      const base = Number(balanceValue || 0);
      const labels = Array.isArray(rowsNetSeries.labels) ? rowsNetSeries.labels : [];
      if (labels.length === 0) return [];
      const baselineDate = String(currentBalanceDate || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(baselineDate)) return labels.map(() => base);

      const dailyNetByDate = new Map();
      for (const entry of dailyEntries) {
        const date = String(entry.entryDate || "");
        if (!date) continue;
        const net = entry.type === "income" ? Number(entry.amount || 0) : entry.type === "fee" ? -Number(entry.amount || 0) : 0;
        dailyNetByDate.set(date, (dailyNetByDate.get(date) || 0) + net);
      }

      function netBetween(fromDate, toDate) {
        if (fromDate > toDate) return 0;
        let total = 0;
        for (const [date, net] of dailyNetByDate) {
          if (date >= fromDate && date <= toDate) total += net;
        }
        for (const item of recurringItems) {
          const firstOfMonth = `${fromDate.slice(0, 4)}-${fromDate.slice(5, 7)}-01`;
          let cursor = firstOfMonth;
          while (cursor <= toDate) {
            const month = cursor.slice(0, 7);
            if (isRecurringActiveInMonth(item, month) && cursor >= fromDate && cursor <= toDate) {
              total += item.type === "income" ? Number(item.amount || 0) : item.type === "fee" ? -Number(item.amount || 0) : 0;
            }
            const nextMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1));
            cursor = nextMonth.toISOString().slice(0, 10);
          }
        }
        return total;
      }

      return labels.map((month) => {
        const monthEndDate = endOfMonth(month);
        if (monthEndDate < baselineDate) {
          return base - netBetween(addDays(monthEndDate, 1), baselineDate);
        }
        return base + netBetween(baselineDate, monthEndDate);
      });
    } catch (e) {
      logError("StatisticsSummaryPage.cumulativeNetWithBaseline", e);
      return [];
    }
  }, [balanceValue, currentBalanceDate, dailyEntries, recurringItems, rowsNetSeries.labels]);

  const calendarMonth = /^\d{4}-\d{2}$/.test(selectedMonth || "")
    ? selectedMonth
    : `${fallbackYear}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
  const calendarModel = useMemo(() => {
    const [calendarYear, monthNumber] = calendarMonth.split("-").map(Number);
    const daysInMonth = new Date(Date.UTC(calendarYear, monthNumber, 0)).getUTCDate();
    const firstWeekday = new Date(Date.UTC(calendarYear, monthNumber - 1, 1)).getUTCDay();
    const totalsByDate = {};
    const dailyNetByDate = new Map();
    const recurringNetByMonth = new Map();

    function getDateTotals(date) {
      if (!totalsByDate[date]) {
        totalsByDate[date] = { fee: 0, income: 0, investment: 0, hasRecurring: false };
      }
      return totalsByDate[date];
    }

    for (const entry of dailyEntries) {
      const date = String(entry.entryDate || "");
      if (!date.startsWith(`${calendarYear}-`)) continue;
      if (entry.type === "fee" || entry.type === "income" || entry.type === "investment") {
        if (date.startsWith(`${calendarMonth}-`)) {
          getDateTotals(date)[entry.type] += Number(entry.amount || 0);
        }
      }
      if (entry.type === "income" || entry.type === "fee") {
        const net = entry.type === "income" ? Number(entry.amount || 0) : -Number(entry.amount || 0);
        dailyNetByDate.set(date, (dailyNetByDate.get(date) || 0) + net);
      }
    }

    const firstOfMonth = `${calendarMonth}-01`;
    for (const item of recurringItems) {
      if (item.type !== "fee" && item.type !== "income" && item.type !== "investment") continue;
      for (let monthIndex = 1; monthIndex <= 12; monthIndex += 1) {
        const month = `${calendarYear}-${String(monthIndex).padStart(2, "0")}`;
        if (!isRecurringActiveInMonth(item, month)) continue;
        const amount = Number(item.amount || 0);
        if (month === calendarMonth) {
          const totals = getDateTotals(firstOfMonth);
          totals[item.type] += amount;
          totals.hasRecurring = true;
        }
        if (item.type === "income" || item.type === "fee") {
          const net = item.type === "income" ? amount : -amount;
          recurringNetByMonth.set(month, (recurringNetByMonth.get(month) || 0) + net);
        }
      }
    }

    const balanceByDate = {};
    const baselineDate = String(currentBalanceDate || "");
    const yearStart = `${calendarYear}-01-01`;
    const yearEnd = `${calendarYear}-12-31`;
    const hasBalanceBaseline =
      String(balanceValue ?? "").trim() !== "" &&
      /^\d{4}-\d{2}-\d{2}$/.test(baselineDate) &&
      baselineDate.startsWith(`${calendarYear}-`);
    if (hasBalanceBaseline) {
      const netOnDate = (date) => {
        const recurringNet = date.endsWith("-01")
          ? recurringNetByMonth.get(date.slice(0, 7)) || 0
          : 0;
        return recurringNet + (dailyNetByDate.get(date) || 0);
      };
      const baselineBalance = Number(balanceValue || 0);
      balanceByDate[baselineDate] = baselineBalance;

      let runningBalance = baselineBalance;
      for (let date = addDays(baselineDate, 1); date <= yearEnd; date = addDays(date, 1)) {
        runningBalance += netOnDate(date);
        balanceByDate[date] = runningBalance;
      }

      runningBalance = baselineBalance;
      for (let date = addDays(baselineDate, -1); date >= yearStart; date = addDays(date, -1)) {
        runningBalance -= netOnDate(addDays(date, 1));
        balanceByDate[date] = runningBalance;
      }
    }

    return { daysInMonth, firstWeekday, totalsByDate, balanceByDate, hasBalanceBaseline };
  }, [balanceValue, calendarMonth, currentBalanceDate, dailyEntries, recurringItems]);

  const weekdayLabels = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale || undefined, {
      weekday: "short",
      timeZone: "UTC"
    });
    return Array.from({ length: 7 }, (_, index) =>
      formatter.format(new Date(Date.UTC(2023, 0, index + 1)))
    );
  }, [locale]);

  useEffect(() => {
    setSelectedCalendarDate("");
  }, [calendarMonth]);

  const selectedDayTotals = selectedCalendarDate
    ? calendarModel.totalsByDate[selectedCalendarDate] || { fee: 0, income: 0, investment: 0, hasRecurring: false }
    : null;
  const selectedDayBalance = selectedCalendarDate
    ? calendarModel.balanceByDate[selectedCalendarDate]
    : undefined;
  const calendarMonthLabel = new Intl.DateTimeFormat(locale || undefined, {
    year: "numeric",
    month: "long",
    timeZone: "UTC"
  }).format(new Date(`${calendarMonth}-01T00:00:00Z`));

  function changeCalendarMonth(offset) {
    const [calendarYear, monthNumber] = calendarMonth.split("-").map(Number);
    const nextMonth = new Date(Date.UTC(calendarYear, monthNumber - 1 + offset, 1));
    setSelectedMonth(
      `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, "0")}`
    );
  }

  try {
    return (
    /* Renders the annual summary page, including a header with the year selector, total balance, and a button to toggle the savings simulation panel. Also displays a list of monthly summaries with income, fee, balance, and difference from the previous month. */
    <section className="chart-dashboard-page statistics-summary-page">

      {/* Statistics summary when simulation is not shown */}
      {!showSimulation && (
        <section className="chart-dashboard-page">

          {/* Statistics summary when simulation is not shown */}
            <button type="button" className="statistics-collapse-button" onClick={() => setMonthlyTableOpen((open) => !open)}>
              {monthlyTableOpen ? "-" : "+"} {t.monthlySummaryGraphTitle || "Monthly summary"}
            </button>
            {standaloneBalance && legacyBalance && (
              <div className="saved-balance-value">Saved value: {formatCurrency(Number(legacyBalance), selectedCurrency, exchangeRates)}</div>
            )}
            {monthlyTableOpen && <>

            <div style={{ height: 300, marginTop: 12 }}>
              {loadState === "loading" ? (
                <div className="subtext">{t.loadingLabel || "Loading..."}</div>
              ) : loadState === "error" ? (
                <div className="error" role="alert">
                  <p>{loadError}</p>
                  <button type="button" className="secondary-button" onClick={loadAnnualSummary}>
                    {t.actionRetry || "Retry"}
                  </button>
                </div>
              ) : rowsWithDiff && rowsWithDiff.length > 0 ? (
                <Bar
                  data={{
                    labels: rowsWithDiff.map((r) => r.month),
                    datasets: [
                      {
                        type: "bar",
                        label: t.actualIncomeLabel || "Actual income",
                        data: rowsWithDiff.map((r) => actualDataReady ? (actualMonthlyTotals[r.month]?.income || 0) : null),
                        backgroundColor: "rgba(34,197,94,0.6)",
                        yAxisID: "y",
                      },
                      {
                        type: "bar",
                        label: t.actualExpenseLabel || "Actual expenses",
                        data: rowsWithDiff.map((r) => actualDataReady ? (actualMonthlyTotals[r.month]?.fee || 0) : null),
                        backgroundColor: "rgba(239,68,68,0.6)",
                        yAxisID: "y",
                      },
                      {
                        type: "bar",
                        label: t.expectedExpenseLabel || "Expected expenses",
                        data: rowsWithDiff.map((r) => expectedExpensesByMonth[r.month] ?? null),
                        backgroundColor: "rgba(79,134,198,0.65)",
                        yAxisID: "y",
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: "index", intersect: false },
                    plugins: {
                      legend: { position: 'top', align: 'end', labels: { color: '#9dbbd8' } },
                      tooltip: {
                        callbacks: {
                          label: (ctx) => {
                            const v = ctx.parsed && (ctx.parsed.y ?? ctx.parsed);
                            return formatCurrency(Number(v || 0), selectedCurrency, exchangeRates);
                          }
                        }
                      }
                    },
                    scales: {
                      x: { grid: { color: 'rgba(255,255,255,0.07)' }, ticks: { color: '#9dbbd8' } },
                      y: { grid: { color: 'rgba(255,255,255,0.07)' }, ticks: { color: '#9dbbd8' } },
                    },
                  }}
                />
              ) : (
                <div className="subtext">No data available to display.</div>
              )}
            </div>

            <br />

            <br />

            <p className="subtext statistics-expected-expense-note">
              {t.expectedExpenseSourceHelp || "Expected expenses are based on category estimates set in the Analysis tab."}
            </p>

            <table className="app-table">
              <thead>
                <tr>
                  <th>{t.monthShortLabel || "Month"}</th>
                  <th>{t.actualIncomeTableLabel || "Act. income"}</th>
                  <th>{t.actualExpenseTableLabel || "Act. expense"}</th>
                  <th>{t.expectedExpenseTableLabel || "Est. expense"}</th>
                  {/* <th>{t.monthComparisonLabel}</th> */}
                  <th>{t.cumulativeTableLabel || "Cum."}</th>
                </tr>
              </thead>
              <tbody>
                {rowsWithDiff.map((row, index) => {
                  const cumulative = cumulativeNetWithBaseline[index] || 0;
                  return (
                    <tr key={row.month}>
                      <td><strong>{row.month}</strong></td>
                      <td>{actualDataReady ? formatCurrency(actualMonthlyTotals[row.month]?.income || 0, selectedCurrency, exchangeRates) : "—"}</td>
                      <td>{actualDataReady ? formatCurrency(actualMonthlyTotals[row.month]?.fee || 0, selectedCurrency, exchangeRates) : "—"}</td>
                      <td>{expectedExpensesByMonth[row.month] == null ? "—" : formatCurrency(expectedExpensesByMonth[row.month], selectedCurrency, exchangeRates)}</td>
                      {/* <td
                        className={
                          row.diffFromPrevious == null
                            ? "month-diff"
                            : row.diffFromPrevious >= 0
                              ? "month-diff positive"
                              : "month-diff negative"
                        }
                      >
                        {row.diffFromPrevious == null ? "-" : formatDelta(row.diffFromPrevious, selectedCurrency, exchangeRates)}
                      </td> */}
                      <td className={cumulative >= 0 ? "positive" : "negative"}>
                        {formatDelta(cumulative, selectedCurrency, exchangeRates, false)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            </>}

            <section className="monthly-cashflow-calendar" aria-labelledby="monthly-cashflow-title">
              <div className="monthly-cashflow-header">
                <div>
                  <h2 id="monthly-cashflow-title">{t.monthlyCashFlowCalendarTitle}</h2>
                  <p>{t.monthlyCashFlowCalendarHelp}</p>
                  {!calendarModel.hasBalanceBaseline && (
                    <p className="monthly-calendar-baseline-note">{t.calendarBalanceNeedsBaseline}</p>
                  )}
                </div>
                <div className="monthly-cashflow-header-tools">
                  <div className="monthly-calendar-month-nav">
                    <button
                      type="button"
                      className="secondary-button"
                      aria-label={t.calendarPreviousMonth}
                      title={t.calendarPreviousMonth}
                      onClick={() => changeCalendarMonth(-1)}
                    >
                      ‹
                    </button>
                    <strong>{calendarMonthLabel}</strong>
                    <button
                      type="button"
                      className="secondary-button"
                      aria-label={t.calendarNextMonth}
                      title={t.calendarNextMonth}
                      onClick={() => changeCalendarMonth(1)}
                    >
                      ›
                    </button>
                  </div>
                  <div className="monthly-calendar-legend" aria-label={t.calendarLegendTitle}>
                    <span><i className="calendar-legend-dot calendar-legend-dot--income" />{t.incomeSummaryLabel}</span>
                    <span><i className="calendar-legend-dot calendar-legend-dot--outflow" />{t.spendingAndInvestmentLabel}</span>
                    <span><i className="calendar-legend-dot calendar-legend-dot--balance" />{t.summaryBalance}</span>
                  </div>
                </div>
              </div>

              {dailyLoadState === "loading" ? (
                <div className="subtext">{t.loadingLabel || "Loading..."}</div>
              ) : dailyLoadState === "error" ? (
                <div className="error monthly-calendar-error" role="alert">
                  <span>{t.errorLoadFailed || "Failed to load daily statistics."}</span>
                  <button type="button" className="secondary-button" onClick={loadAnnualDailyEntries}>
                    {t.actionRetry || "Retry"}
                  </button>
                </div>
              ) : (
                <>
                  <div className="monthly-calendar-weekdays" aria-hidden="true">
                    {weekdayLabels.map((weekday, index) => (
                      <span key={`${weekday}-${index}`}>{weekday}</span>
                    ))}
                  </div>
                  <div className="monthly-calendar-grid">
                    {Array.from({ length: calendarModel.firstWeekday }, (_, index) => (
                      <span className="monthly-calendar-empty" key={`empty-${index}`} aria-hidden="true" />
                    ))}
                    {Array.from({ length: calendarModel.daysInMonth }, (_, index) => {
                      const day = index + 1;
                      const date = `${calendarMonth}-${String(day).padStart(2, "0")}`;
                      const totals = calendarModel.totalsByDate[date] || { fee: 0, income: 0, investment: 0, hasRecurring: false };
                      const outflow = totals.fee + totals.investment;
                      const hasActivity = outflow > 0 || totals.income > 0;
                      const balance = calendarModel.balanceByDate[date];
                      const ariaLabel = `${date}. ${t.spendingAndInvestmentLabel}: ${formatCurrency(outflow, selectedCurrency, exchangeRates)}. ${t.incomeSummaryLabel}: ${formatCurrency(totals.income, selectedCurrency, exchangeRates)}.${balance == null ? "" : ` ${t.summaryBalance}: ${formatCurrency(balance, selectedCurrency, exchangeRates)}.`}`;

                      return (
                        <button
                          type="button"
                          className={`monthly-calendar-day ${hasActivity ? "has-activity" : ""} ${balance == null ? "" : "has-balance"} ${selectedCalendarDate === date ? "is-selected" : ""}`}
                          key={date}
                          aria-label={ariaLabel}
                          aria-pressed={selectedCalendarDate === date}
                          onClick={() => setSelectedCalendarDate(date)}
                        >
                          <span className="monthly-calendar-day-number">{day}</span>
                          {(hasActivity || balance != null) && (
                            <span className="monthly-calendar-day-flows">
                              {outflow > 0 && (
                                <span className="monthly-calendar-flow monthly-calendar-flow--outflow">
                                  −{formatCompactAmount(outflow, selectedCurrency, exchangeRates, locale)}
                                </span>
                              )}
                              {totals.income > 0 && (
                                <span className="monthly-calendar-flow monthly-calendar-flow--income">
                                  +{formatCompactAmount(totals.income, selectedCurrency, exchangeRates, locale)}
                                </span>
                              )}
                              {balance != null && (
                                <span className="monthly-calendar-flow monthly-calendar-flow--balance">
                                  ={formatCompactAmount(balance, selectedCurrency, exchangeRates, locale)}
                                </span>
                              )}
                            </span>
                          )}
                          {totals.hasRecurring && (
                            <span className="monthly-calendar-recurring" title={t.calendarIncludesRecurring}>↻</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {selectedCalendarDate && selectedDayTotals && (
                    <div className="monthly-calendar-day-details" aria-live="polite">
                      <div className="monthly-calendar-day-details-head">
                        <h3>
                          {new Intl.DateTimeFormat(locale || undefined, {
                            dateStyle: "full",
                            timeZone: "UTC"
                          }).format(new Date(`${selectedCalendarDate}T00:00:00Z`))}
                        </h3>
                        {selectedDayTotals.hasRecurring && (
                          <span>{t.calendarIncludesRecurring}</span>
                        )}
                      </div>

                      {/* Day data for the calendar */}
                      <div className="monthly-calendar-day-breakdown">
                        <div>
                          <span>{t.summaryFee}</span>
                          <strong>{formatCurrency(selectedDayTotals.fee, selectedCurrency, exchangeRates)}</strong>
                        </div>
                        <div>
                          <span>{t.typeInvestment}</span>
                          <strong>{formatCurrency(selectedDayTotals.investment, selectedCurrency, exchangeRates)}</strong>
                        </div>
                        <div>
                          <span>{t.incomeSummaryLabel}</span>
                          <strong>{formatCurrency(selectedDayTotals.income, selectedCurrency, exchangeRates)}</strong>
                        </div>
                        <div>
                          <span>{t.summaryBalance}</span>
                          <strong>
                            {selectedDayBalance == null
                              ? "—"
                              : formatCurrency(selectedDayBalance, selectedCurrency, exchangeRates)}
                          </strong>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </section>
          )}

          {/* Simulation button / panel toggle */}
          {showSimulation ? (
            <>
              <SavingsSimulationPanel
                annualRows={rows}
                selectedCurrency={selectedCurrency}
                exchangeRates={exchangeRates}
                locale={locale}
                t={t}
              />

              <button
                type="button"
                className={`secondary-button savings-sim-toggle inactive`}
                onClick={() => setShowSimulation(false)}
              >
                Cancel Simulation
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={`secondary-button savings-sim-toggle ${showSimulation ? "active" : ""}`}
                onClick={() => setShowSimulation((v) => !v)}
              >
                {t.savingsSimButtonLabel}
              </button>
            </>
          )}
      </section>
    );
  } catch (err) {
    logError("StatisticsSummaryPage.render", err);
    return (
      <section className="chart-dashboard-page">
        <p className="error">{t?.errorUnexpectedMessage || "An unexpected error occurred while displaying the annual summary page."}</p>
      </section>
    );
  }
}
