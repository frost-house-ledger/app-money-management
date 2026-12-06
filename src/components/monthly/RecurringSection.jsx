import React from "react";
import { createPortal } from "react-dom";
import {
  formatBaseAmountForInput,
  formatCurrency,
  formatNumericInput,
  sanitizeNumericInput
} from "../../lib/currency.js";
import { thisMonth } from "../../lib/date.js";
import { logError } from "../../lib/logger.js";
import { matchesEntryFilter } from "../../lib/entryFilters.js";
import { isRecurringActiveInMonth } from "../../lib/recurring.js";
import { getAvatarHue, getInitials, getTypeLabel } from "../../lib/entryAvatar.js";

function formatFrequency(frequency, t) {
  const f = String(frequency || "monthly").trim().toLowerCase();
  if (f === "annual" || f === "yearly") return t.frequencyAnnual || "Annual";
  if (f === "monthly" || f === "month") return t.frequencyMonthly || "Monthly";
  return frequency;
}

function formatRecurringCategory(row) {
  const display = row.categoryDisplay || "-";
  // Avoid double icons when categoryDisplay already starts with an emoji.
  if (display !== "-" && display.match(/^[\p{Emoji}]/u)) return display;
  const fallbackIcon = row.type === "income" ? "💼" : row.type === "investment" ? "📊" : "🍽️";
  return `${row.categoryIcon || fallbackIcon} ${display}`;
}

export default function RecurringSection({
  recurringForm,
  setRecurringForm,
  onSubmit,
  currentYYYYMM,
  editingRecurringId,
  onCancelEdit,
  dailyCategoryOptions,
  t  
  }) {
    try {
      const safeDailyCategoryOptions = Array.isArray(dailyCategoryOptions) ? dailyCategoryOptions : [];
      const rf = recurringForm || {};

      return (
        <form className="card" onSubmit={onSubmit}>
          <h2>{t.recurringFormTitle || "Fixed Costs / Salary"}</h2>
          <p className="subtext">{t.recurringFormSubtext}</p>

          <label>
            {t.typeLabel}
            <select
              value={rf.type}
              onChange={(e) => {
                const nextType = e.target.value;
                setRecurringForm((curr) => ({
                  ...curr,
                  type: nextType,
                  categoryId: nextType === "fee" ? curr.categoryId || safeDailyCategoryOptions[0]?.id || "food" : nextType === "investment" ? "investment" : nextType === "income" ? "salary" : ""
                }));
              }}
            >
              <option value="fee">{t.typeFee}</option>
              <option value="income">{t.typeIncome}</option>
              <option value="investment">{t.typeInvestment}</option>
            </select>
          </label>

          <label>
            {t.frequencyLabel || "Frequency"}
            <select
              value={rf.frequency || "monthly"}
              onChange={(e) => setRecurringForm((curr) => ({ ...curr, frequency: e.target.value }))}
            >
              <option value="monthly">{t.frequencyMonthly || "Monthly"}</option>
              <option value="annual">{t.frequencyAnnual || "Annual"}</option>
            </select>
          </label>

          <label>
            {t.categoryLabel}
            <select
              value={rf.categoryId || ""}
              onChange={(e) => setRecurringForm((curr) => ({ ...curr, categoryId: e.target.value }))}
              disabled={rf.type !== "fee"}
            >
              {rf.type === "investment" ? (
                <option value="investment">📊 {t.typeInvestment}</option>
              ) : rf.type === "income" ? (
                <option value="salary">💼 {t.typeIncome}</option>
              ) : (
                safeDailyCategoryOptions.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.icon || "🍽️"} {category.label}
                  </option>
                ))
              )}
            </select>
          </label>

          <label>
            {t.titleLabel}
            <input
              type="text"
              value={rf.title}
              onChange={(e) => setRecurringForm((curr) => ({ ...curr, title: e.target.value }))}
              placeholder={t.recurringTitlePlaceholder}
            />
          </label>

          <label>
            {t.amountLabel}
            <input
              type="text"
              inputMode="decimal"
              value={formatNumericInput(rf.amount)}
              onChange={(e) =>
                setRecurringForm((curr) => ({ ...curr, amount: sanitizeNumericInput(e.target.value) }))
              }
              placeholder={t.recurringAmountPlaceholder}
            />
          </label>

          <label>
            {t.recurringStartMonthLabel}
            <input
              type="month"
              value={rf.startMonth}
              onChange={(e) => setRecurringForm((curr) => ({ ...curr, startMonth: e.target.value }))}
              placeholder={currentYYYYMM}
            />
          </label>

          <label>
            {t.recurringEndMonthLabel}
            <input
              type="month"
              value={rf.endMonth || ""}
              onChange={(e) => setRecurringForm((curr) => ({ ...curr, endMonth: e.target.value }))}
              placeholder={currentYYYYMM}
            />
          </label>

          <label>
            {t.noteLabel}
            <input
              type="text"
              value={rf.note || ''}
              onChange={(e) => setRecurringForm((curr) => ({ ...curr, note: e.target.value }))}
              placeholder={t.dailyNotePlaceholder}
            />
          </label>

          <div className="form-actions">
            <button type="submit">
              {editingRecurringId ? t.updateRecurringButton : t.saveRecurringButton}
            </button>
            {editingRecurringId && (
              <button type="button" className="secondary-button" onClick={onCancelEdit}>
                {t.cancelEditButton}
              </button>
            )}
          </div>
        </form>
      );
    } catch (err) {
      logError("RecurringSection.render", err);
      return (
        <form className="card">
          <p className="error">{t?.errorUnexpectedMessage || "An unexpected error occurred while displaying"}</p>
        </form>
      );
    }
  }

  export function RecurringListSection({
    filteredRecurring,
    recurringTitle,
    dailyCategoryOptions,
    selectedCurrency,
    onEditRecurring,
    onUpdateRecurringInline,
    onDeleteRecurring,
    exchangeRates,
    t,
    selectedMonth,
    entryFilter
  }) {
    const [inlineEditId, setInlineEditId] = React.useState(null);
    const [inlineForm, setInlineForm] = React.useState({
      type: "fee",
      categoryId: "food",
      title: "",
      amount: "",
      startMonth: "",
      endMonth: "",
      frequency: "monthly",
      note: ""
    });
    const [inlineError, setInlineError] = React.useState("");
    const [isSaving, setIsSaving] = React.useState(false);
    const [pendingDeleteIds, setPendingDeleteIds] = React.useState([]);
    const [deleteProgress, setDeleteProgress] = React.useState({}); // { id: 0-100 }
    const [pendingDeletePopup, setPendingDeletePopup] = React.useState(null); // { id, title }
    const pendingDeleteTimersRef = React.useRef(new Map());
    const pendingDeleteStartTimesRef = React.useRef(new Map());
    const DELETE_DELAY_MS = 5000;
    const currentMonth = React.useMemo(() => thisMonth(), []);
    const safeFilteredRecurring = Array.isArray(filteredRecurring) ? filteredRecurring : [];
    const safeDailyCategoryOptions = Array.isArray(dailyCategoryOptions) ? dailyCategoryOptions : [];
    const visibleRecurring = safeFilteredRecurring.filter((row) => matchesEntryFilter(row, entryFilter));
    const activeRecurring = visibleRecurring.filter((row) =>
      isRecurringActiveInMonth(row, selectedMonth || currentMonth)
    );
    const recurringTotals = activeRecurring.reduce((totals, row) => {
      if (row.type === "fee" || row.type === "income" || row.type === "investment") {
        totals[row.type] += Number(row.amount || 0);
      }
      return totals;
    }, { fee: 0, income: 0, investment: 0 });

    // Update progress bar every 50ms
    React.useEffect(() => {
      if (Object.keys(deleteProgress).length === 0) return;

      const animationFrameId = setInterval(() => {
        setDeleteProgress((current) => {
          const updated = { ...current };
          pendingDeleteStartTimesRef.current.forEach((startTime, id) => {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(100, (elapsed / DELETE_DELAY_MS) * 100);
            updated[id] = progress;
          });
          return updated;
        });
      }, 50);

      return () => clearInterval(animationFrameId);
    }, [deleteProgress]);

    function isExpiredRecurring(row) {
      return Boolean(row.endMonth) && row.endMonth < currentMonth;
    }

    React.useEffect(() => {
      return () => {
        pendingDeleteTimersRef.current.forEach((timerId) => {
          window.clearTimeout(timerId);
        });
        pendingDeleteTimersRef.current.clear();
      };
    }, []);

      function openFullPageEditor(initial) {
        try {
          const draft = { id: inlineEditId, ...initial };
          try { sessionStorage.setItem('monthlyEditDraft', JSON.stringify(draft)); } catch (e) { /* ignore */ }
          const id = inlineEditId || '';
          // navigate in the same tab to keep the app DOM (and jeep-sqlite element) available
          window.location.hash = `/monthly/edit${id ? `?id=${encodeURIComponent(id)}` : ''}`;
        } catch (error) {
          logError('RecurringListSection.openFullPageEditor', error);
          setInlineError(t.errorRecurringOpenEditor || 'Failed to open editor');
        }
      }

    React.useEffect(() => {
      const rowIds = new Set(safeFilteredRecurring.map((row) => row.id));
      setPendingDeleteIds((current) => current.filter((id) => rowIds.has(id)));
    }, [filteredRecurring]);

    function cancelPendingDelete(id) {
      const timerId = pendingDeleteTimersRef.current.get(id);
      if (timerId) {
        window.clearTimeout(timerId);
        pendingDeleteTimersRef.current.delete(id);
      }
      pendingDeleteStartTimesRef.current.delete(id);
      setPendingDeleteIds((current) => current.filter((item) => item !== id));
      setDeleteProgress((current) => {
        const updated = { ...current };
        delete updated[id];
        return updated;
      });
setPendingDeletePopup((current) => (current?.id === id ? null : current));
    }

    function requestDelete(id) {
      if (pendingDeleteTimersRef.current.has(id)) {
        return;
      }

      const row = safeFilteredRecurring.find(r => r.id === id);
      const startTime = Date.now();
      pendingDeleteStartTimesRef.current.set(id, startTime);
      setDeleteProgress((current) => ({ ...current, [id]: 0 }));
      setPendingDeleteIds((current) => [...current, id]);
      setPendingDeletePopup({ id, title: row?.title || "Item" });

      const timerId = window.setTimeout(async () => {
        try {
          await onDeleteRecurring(id);
        } catch (error) {
          logError("RecurringListSection.requestDelete", error);
          setInlineError(error.message || t.errorRecurringDeleteFailed);
        } finally {
          pendingDeleteTimersRef.current.delete(id);
          pendingDeleteStartTimesRef.current.delete(id);
          setPendingDeleteIds((current) => current.filter((item) => item !== id));
          setDeleteProgress((current) => {
            const updated = { ...current };
            delete updated[id];
            return updated;
          });
          setPendingDeletePopup(null);
        }
      }, DELETE_DELAY_MS);

      pendingDeleteTimersRef.current.set(id, timerId);
    }

    try {
      return (
        <article className="card entry-card">
          <div className="entry-card-head">
            <h2>{recurringTitle}</h2>
          </div>
          {inlineError && <p className="error">{inlineError}</p>}

          {(recurringTotals.fee > 0 || recurringTotals.income > 0 || recurringTotals.investment > 0) && (
            <div className="daily-totals entry-summary monthly-recurring-summary">
              {recurringTotals.fee > 0 && (
                <span className="entry-summary-chip daily-total-fee">
                  <small>{t.monthlyExpenseTotal}</small>
                  <strong>{formatCurrency(recurringTotals.fee, selectedCurrency, exchangeRates)}</strong>
                </span>
              )}
              {recurringTotals.income > 0 && (
                <span className="entry-summary-chip daily-total-income">
                  <small>{t.monthlyIncomeTotal}</small>
                  <strong>{formatCurrency(recurringTotals.income, selectedCurrency, exchangeRates)}</strong>
                </span>
              )}
              {recurringTotals.investment > 0 && (
                <span className="entry-summary-chip daily-total-investment">
                  <small>{t.monthlyInvestmentTotal}</small>
                  <strong>{formatCurrency(recurringTotals.investment, selectedCurrency, exchangeRates)}</strong>
                </span>
              )}
            </div>
          )}

          {visibleRecurring.length === 0 ? (
            <p className="entry-empty">{t.noEntries || "No entries yet"}</p>
          ) : (
            <ul className="entry-list">
              {visibleRecurring.map((row) => {
                const isPendingDelete = pendingDeleteIds.includes(row.id);
                const isExpired = isExpiredRecurring(row);
                const progress = deleteProgress[row.id] || 0;
                const type = row.type || "fee";
                const period = `${row.startMonth || "-"} → ${row.endMonth || "∞"}`;

                return (
                  <li
                    key={`rec-${row.id}`}
                    className={`entry-item entry-item--${type} ${isPendingDelete ? "entry-item--pending-delete" : ""} ${isExpired ? "entry-item--expired" : ""}`}
                    style={{ "--avatar-hue": getAvatarHue(row.title || row.categoryDisplay) }}
                    title={isExpired ? t.recurringExpiredLabel : undefined}
                  >
                    {isPendingDelete && (
                      <span className="entry-delete-progress" style={{ width: `${progress}%` }} aria-hidden="true" />
                    )}
                    <span className="entry-avatar" aria-hidden="true">{getInitials(row.title)}</span>

                    <div className="entry-main">
                      <div className="entry-title-row">
                        <strong className="entry-title">{row.title}</strong>
                        {row.type === "income" && row.isSalary ? <span aria-hidden="true">💼</span> : null}
                      </div>
                      <div className="entry-meta">
                        <span className="entry-category">{formatRecurringCategory(row)}</span>
                        <span className="entry-period">📅 {period}</span>
                        {row.note && (
                          <span className="entry-note">{row.note.length > 40 ? `${row.note.slice(0, 40)}…` : row.note}</span>
                        )}
                      </div>
                    </div>

                    <div className="entry-side">
                      <strong className="entry-amount">
                        {row.amount == null ? "-" : formatCurrency(row.amount, selectedCurrency, exchangeRates)}
                      </strong>
                      <span className="entry-side-badges">
                        <span className="entry-frequency">{formatFrequency(row.frequency, t)}</span>
                        <span className={`entry-badge entry-badge--${isExpired ? "expired" : type}`}>{getTypeLabel(type, t)}</span>
                      </span>
                    </div>

                    <div className="entry-actions">
                      {isPendingDelete ? (
                        <>
                          <button type="button" className="inline-action" onClick={() => cancelPendingDelete(row.id)}>{t.restoreButton}</button>
                          <span className="entry-progress-text">{Math.round(progress)}%</span>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="inline-action icon-action"
                            onClick={() => openFullPageEditor(row)}
                            aria-label={t.editRecurringButton || "Edit"}
                            title={t.editRecurringButton || "Edit"}
                          >
                            ✏️
                          </button>
                          <button
                            type="button"
                            className="inline-action danger-action icon-action"
                            onClick={() => requestDelete(row.id)}
                            aria-label={t.deleteRecurringButton || "Delete"}
                            title={t.deleteRecurringButton || "Delete"}
                          >
                            🗑
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Delete pending popup */}
          {pendingDeletePopup && createPortal(
            <div style={{
              position: 'fixed',
              top: '20px',
              right: '20px',
              background: 'linear-gradient(135deg, #dc2626 0%, #ef4444 100%)',
              borderRadius: '8px',
              padding: '16px 20px',
              minWidth: '320px',
              maxWidth: '400px',
              zIndex: 10000,
              animation: 'notificationSlideIn 0.4s ease-out',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
              fontWeight: '500',
              color: 'white',
              fontSize: '0.95rem',
              lineHeight: '1.4'
            }}>
              ⏱ {t.deleteButton}: {pendingDeletePopup.title}
            </div>,
            document.body
          )}

          <style>{`
            @keyframes notificationSlideIn {
              from {
                transform: translateX(450px);
                opacity: 0;
              }
              to {
                transform: translateX(0);
                opacity: 1;
              }
            }
          `}</style>
        </article>
      );
    } catch (err) {
      logError("RecurringListSection.render", err);
      return (
        <article className="card">
          <p className="error">{t?.errorUnexpectedMessage || "An unexpected error occurred while displaying"}</p>
        </article>
      );
    }
  }
