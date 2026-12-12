import React from "react";
import { logError } from "../../lib/logger.js";
import { formatCurrency } from "../../lib/currency.js";
import { matchesEntryFilter } from "../../lib/entryFilters.js";

function parsePayload(payloadJson) {
  try {
    return JSON.parse(payloadJson || "{}");
  } catch (e) {
    logError("HistoryPage.parsePayload", e);
    return {};
  }
}

function splitLoggedAt(loggedAt) {
  const [date = "", time = ""] = String(loggedAt || "").replace("T", " ").split(/\s+/, 2);
  return { date, time };
}

function EntryLine({ data, selectedCurrency, exchangeRates, faded = false, showAmount = true }) {
  if (!data) return null;
  const cls = `history-entry-line${faded ? " history-entry-line--faded" : ""}`;
  return (
    <span className={cls}>
      {data.categoryIcon ? `${data.categoryIcon} ` : ""}
      <strong>{data.title}</strong>
      {showAmount && data.amount !== undefined && data.amount !== null && data.amount !== "" && (
        <> {"·"} {formatCurrency(data.amount, selectedCurrency, exchangeRates)}</>
      )}
      {data.entryDate && <> {"·"} {data.entryDate}</>}
      {data.note ? ` · 📝 ${data.note}` : ""}
    </span>
  );
}

function getHistoryAmount(row, before, after, selectedCurrency, exchangeRates) {
  if (row.action === "import" || row.action === "export") return "—";
  const beforeAmount = before?.amount;
  const afterAmount = after?.amount;
  if (
    row.action === "update" &&
    beforeAmount != null &&
    afterAmount != null &&
    Number(beforeAmount) !== Number(afterAmount)
  ) {
    return (
      <>
        {formatCurrency(beforeAmount, selectedCurrency, exchangeRates)}
        <span className="history-amount-change-arrow" aria-hidden="true">→</span>
        {formatCurrency(afterAmount, selectedCurrency, exchangeRates)}
      </>
    );
  }
  const amount = afterAmount ?? row.amount ?? beforeAmount;
  return amount == null || amount === "" ? "—" : formatCurrency(amount, selectedCurrency, exchangeRates);
}

function HistoryDetails({ row, before, after, t, selectedCurrency, exchangeRates }) {
  const current = after || before || row;
  const entryDate = current.entryDate || row.entryDate || row.targetDate;
  const category = current.categoryDisplay || current.categoryId || row.categoryDisplay || row.categoryId;
  const note = current.note || row.note;
  const frequency = current.frequency === "annual" || current.frequency === "yearly"
    ? t.frequencyAnnual
    : current.frequency
      ? t.frequencyMonthly
      : "";
  const typeLabel = current.type === "income"
    ? t.typeIncome
    : current.type === "investment"
      ? t.typeInvestment
      : current.type === "fee"
        ? t.typeFee
        : "";

  if (row.action === "import" || row.action === "export") {
    return <div className="history-details">{row.note || "—"}</div>;
  }

  return (
    <div className="history-details">
      {before && after && (
        <div className="history-detail-change">
          <EntryLine data={before} selectedCurrency={selectedCurrency} exchangeRates={exchangeRates} faded showAmount={false} />
          <span className="history-arrow">→</span>
          <EntryLine data={after} selectedCurrency={selectedCurrency} exchangeRates={exchangeRates} showAmount={false} />
        </div>
      )}
      <dl>
        {typeLabel && <div><dt>{t.typeLabel}</dt><dd>{typeLabel}</dd></div>}
        {category && <div><dt>{t.categoryLabel}</dt><dd>{current.categoryIcon || row.categoryIcon || ""} {category}</dd></div>}
        {entryDate && <div><dt>{t.dateLabel || "Date"}</dt><dd>{entryDate}</dd></div>}
        {current.startMonth && <div><dt>{t.recurringStartMonthLabel}</dt><dd>{current.startMonth}</dd></div>}
        {current.endMonth && <div><dt>{t.recurringEndMonthLabel}</dt><dd>{current.endMonth}</dd></div>}
        {frequency && <div><dt>{t.frequencyLabel}</dt><dd>{frequency}</dd></div>}
        {note && <div><dt>{t.noteLabel}</dt><dd>{note}</dd></div>}
      </dl>
    </div>
  );
}

function ActionBadge({ action, t }) {
  const label =
    action === "update" ? t.historyActionUpdate :
    action === "delete" ? t.historyActionDelete :
    action === "import" ? t.historyActionImport :
    action === "export" ? t.historyActionExport :
    t.historyActionAdd;
  const cls =
    action === "update" ? "history-badge history-badge--update" :
    action === "delete" ? "history-badge history-badge--delete" :
    action === "import" || action === "export" ? "history-badge history-badge--csv" :
    "history-badge history-badge--add";
  return <span className={cls}>{label}</span>;
}

export default function HistoryPage({ historyRows, selectedCurrency, exchangeRates, entryFilter, onDeleteHistory, onDeleteHistories, t }) {
  const [fromDate, setFromDate] = React.useState("");
  const [toDate, setToDate] = React.useState("");
  const [deletingId, setDeletingId] = React.useState(null);
  const [isDeletingAll, setIsDeletingAll] = React.useState(false);
  const [expandedHistoryIds, setExpandedHistoryIds] = React.useState(() => new Set());
  const safeHistoryRows = Array.isArray(historyRows) ? historyRows : [];
  
  const visibleHistoryRows = safeHistoryRows.filter((row) => {
    const payload = parsePayload(row.payloadJson);
    const current = payload.after || payload.before || row;
    const entryDate = current.entryDate || row.entryDate || row.targetDate || "";
    if (fromDate && entryDate < fromDate) return false;
    if (toDate && entryDate > toDate) return false;
    return matchesEntryFilter({
      ...row,
      ...current,
      entryDate,
      categoryId: current.categoryId || row.categoryId,
      amount: current.amount ?? row.amount,
      title: current.title || row.title,
      note: current.note || row.note
    }, entryFilter);
  });

  try {
    return (
      <section className="lists-grid">
        <article className="card">
          <h2>{t.historyTitle}</h2>
          <p className="subtext">{t.historySubtext}</p>
          <div className="history-filters">
            <label>
              {t.fromDateLabel || "From"}
              <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </label>
            <label>
              {t.toDateLabel || "To"}
              <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </label>
            {(fromDate || toDate) && (
              <button type="button" className="secondary-button" onClick={() => { setFromDate(""); setToDate(""); }}>
                {t.clearFiltersLabel || "Clear"}
              </button>
            )}
            {visibleHistoryRows.length > 0 && (
              <button
                type="button"
                className="inline-action danger-action"
                disabled={isDeletingAll || deletingId !== null}
                onClick={async () => {
                  if (isDeletingAll || deletingId !== null) return;
                  const confirmed = window.confirm(
                    t.historyDeleteAllConfirm || `このフィルター結果 ${visibleHistoryRows.length} 件を削除しますか？`
                  );
                  if (!confirmed) return;
                  setIsDeletingAll(true);
                  try {
                    await onDeleteHistories(visibleHistoryRows.map((row) => row.id));
                  } finally {
                    setIsDeletingAll(false);
                  }
                }}
              >
                {isDeletingAll ? "..." : (t.historyDeleteAllButton || "表示中の履歴を全削除")}
              </button>
            )}
          </div>
          {visibleHistoryRows.length === 0 ? (
            <p>{t.historyEmpty}</p>
          ) : (
            <table className="app-table history-table">

              <thead>
                <tr>
                  <th>{t.historyDateColumn || "Date"}</th>
                  <th>{t.historyItemColumn || "Item"}</th>
                  <th>{t.historyAmountColumn || "Amount"}</th>
                  <th>{t.historyActionColumn || "Action"}</th>
                  <th>{t.historySourceColumn || "Source"}</th>
                  <th>{t.historyDetailsColumn || "Details"}</th>
                  <th>{t.historyManageColumn || "Manage"}</th>
                </tr>
              </thead>

              <tbody>
                {visibleHistoryRows.map((row) => {
                  const payload = parsePayload(row.payloadJson);
                  const before = payload.before;
                  const after = payload.after;
                  const { date, time } = splitLoggedAt(row.loggedAt);
                  const summaryItem = after || before || row;
                  const isExpanded = expandedHistoryIds.has(row.id);
                  const detailsId = `history-details-${row.id}`;

                  return (
                    <React.Fragment key={`history-${row.id}`}>
                      <tr>
                        <td>
                          <strong>{date}</strong>
                          {time && <small className="history-time-cell">{time.replace(/Z$/, "")} UTC</small>}
                        </td>
                        <td className="history-item-cell">
                          <span className="history-summary-item">
                            {summaryItem.categoryIcon && <span aria-hidden="true">{summaryItem.categoryIcon}</span>}
                            <strong>{summaryItem.title || row.title || "—"}</strong>
                          </span>
                        </td>

                        <td className="history-amount-cell">
                          {getHistoryAmount(row, before, after, selectedCurrency, exchangeRates)}
                        </td>
                        <td><ActionBadge action={row.action} t={t} /></td>
                        <td>{row.action === "import" || row.action === "export" ? (t.historySourceCsv || "CSV") : row.source === "monthly" ? t.historySourceMonthly : t.historySourceDaily}</td>

                        <td>
                          <button
                            type="button"
                            className="secondary-button history-details-button"
                            aria-expanded={isExpanded}
                            aria-controls={detailsId}
                            onClick={() => setExpandedHistoryIds((current) => {
                              const next = new Set(current);
                              if (next.has(row.id)) next.delete(row.id);
                              else next.add(row.id);
                              return next;
                            })}
                          >
                            {isExpanded ? (t.historyHideDetailsButton || "Hide") : (t.historyDetailsButton || "Details")}
                          </button>
                        </td>
                        <td className="history-table-actions">
                          <button
                            type="button"
                            className="inline-action danger-action"
                            disabled={deletingId === row.id || isDeletingAll}
                            onClick={async () => {
                              if (deletingId === row.id) return;
                              const confirmed = window.confirm(t.historyDeleteConfirm || "Delete this history log?");
                              if (!confirmed) return;
                              setDeletingId(row.id);
                              try {
                                await onDeleteHistory(row.id);
                              } finally {
                                setDeletingId(null);
                              }
                            }}
                          >
                            {deletingId === row.id ? "..." : (t.historyDeleteButton || "Delete")}
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="history-detail-row">
                          <td id={detailsId} className="history-detail-cell" colSpan={7}>
                            <HistoryDetails
                              row={row}
                              before={before}
                              after={after}
                              t={t}
                              selectedCurrency={selectedCurrency}
                              exchangeRates={exchangeRates}
                            />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </article>
      </section>
    );
  } catch (err) {
    logError("HistoryPage.render", err);
    return (
      <section className="lists-grid">
        <article className="card">
          <h2>{t.historyTitle}</h2>
          <p className="error">{t?.errorUnexpectedMessage || "An unexpected error occurred while displaying"}</p>
        </article>
      </section>
    );
  }
}
