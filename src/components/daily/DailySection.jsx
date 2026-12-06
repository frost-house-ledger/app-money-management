import React from "react";
import { createPortal } from "react-dom";
import {
  formatBaseAmountForInput,
  formatCurrency,
  formatNumericInput,
  sanitizeNumericInput
} from "../../lib/currency.js";
import { logError } from "../../lib/logger.js";
import { matchesEntryFilter } from "../../lib/entryFilters.js";
import { isRecurringActiveInMonth } from "../../lib/recurring.js";
import { getAvatarHue, getTypeLabel } from "../../lib/entryAvatar.js";

function formatDailyCategory(row) {
  if (!row.categoryDisplay) return "-";
  // Avoid double icons when categoryDisplay already starts with an emoji.
  if (row.categoryDisplay.match(/^[\p{Emoji}]/u)) return row.categoryDisplay;
  return `${row.categoryIcon || (row.type === "income" ? "💰" : "🍽️")} ${row.categoryDisplay}`;
}

function getDateParts(entryDate) {
  const date = new Date(`${entryDate}T00:00:00`);
  if (!entryDate || Number.isNaN(date.getTime())) return { day: "--", month: "" };
  return {
    day: String(date.getDate()),
    month: date.toLocaleString(undefined, { month: "short" }).toUpperCase()
  };
}

// This section includes both the form and the list, as they are closely related and likely to be used together. The form state is lifted up to avoid unnecessary re-renders of the list when the form state changes.
export default function DailySection({
  dailyForm,
  setDailyForm,
  onSubmit,
  editingDailyId,
  onCancelDailyEdit,
  dailyCategoryOptions,
  dailyTitleSuggestions,
  t
}) {
  const [showSuggestions, setShowSuggestions] = React.useState(false);
  const [highlightedIndex, setHighlightedIndex] = React.useState(-1);
  const sortedTitleSuggestions = React.useMemo(() => {
    try {
      return Array.from(new Set(dailyTitleSuggestions)).sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: "base" })
      );
    } catch (e) {
      logError("DailySection.sortedTitleSuggestions", e);
      return dailyTitleSuggestions.slice().sort();
    }
  }, [dailyTitleSuggestions]);

  const filteredTitleSuggestions = React.useMemo(() => {
    const q = (dailyForm.title || "").trim().toLowerCase();
    if (!q) return sortedTitleSuggestions;
    return sortedTitleSuggestions.filter((s) => s.toLowerCase().includes(q));
  }, [dailyForm.title, sortedTitleSuggestions]);
    // return the form part here, and the list part is moved to DailyListSection to avoid re-rendering the list when the form state changes
  return (
    <form className="card" onSubmit={onSubmit}>
      <h2>{t.dailyFormTitle}</h2>
      <p className="subtext">{t.dailyFormSubtext}</p>

      <label>
        {t.typeLabel}
        <select
          value={dailyForm.type}
          onChange={(e) => {
            const nextType = e.target.value;
            setDailyForm((curr) => ({
              ...curr,
              type: nextType,
              categoryId: nextType === "fee" ? curr.categoryId || dailyCategoryOptions[0]?.id || "food" : nextType === "investment" ? "investment" : nextType === "income" ? "salary" : ""
            }));
          }}
        >
          <option value="fee">{t.typeFee}</option>
          <option value="income">{t.typeIncome}</option>
          <option value="investment">{t.typeInvestment}</option>
        </select>
      </label>

      {/* category selection */}
      <label>
        {t.categoryLabel}
        <select
          value={dailyForm.categoryId || ""}
          onChange={(e) => setDailyForm((curr) => ({ ...curr, categoryId: e.target.value }))}
          disabled={dailyForm.type !== "fee"}
        >
          {dailyForm.type === "investment" ? (
            <option value="investment">📊 {t.typeInvestment}</option>
          ) : dailyForm.type === "income" ? (
            <option value="salary">💰 {t.typeIncome}</option>
          ) : (
            dailyCategoryOptions.map((category) => (
              <option key={category.id} value={category.id}>
                {category.icon || "🍽️"} {category.label}
              </option>
            ))
          )}
        </select>
      </label>
      
      {/* daily title input such as supermarket, restaurant, etc. */}
      <label style={{ position: "relative" }}>
        {t.titleLabel}
        <input
          type="text"
          autoComplete="on"
          value={dailyForm.title}
          onChange={(e) => {
            const v = e.target.value;
            setDailyForm((curr) => ({ ...curr, title: v }));
            setShowSuggestions(true);
            setHighlightedIndex(0);
          }}
          onFocus={() => {
            if (filteredTitleSuggestions.length > 0) setShowSuggestions(true);
          }}
          onBlur={() => {
            // delay hiding so click events on suggestions register
            setTimeout(() => setShowSuggestions(false), 150);
          }}
          onKeyDown={(e) => {
            if (!filteredTitleSuggestions || filteredTitleSuggestions.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setShowSuggestions(true);
              setHighlightedIndex((i) => Math.min(i + 1, filteredTitleSuggestions.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlightedIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
              if (showSuggestions && highlightedIndex >= 0) {
                e.preventDefault();
                const sel = filteredTitleSuggestions[highlightedIndex];
                if (sel) {
                  setDailyForm((curr) => ({ ...curr, title: sel }));
                }
                setShowSuggestions(false);
              }
            } else if (e.key === "Escape") {
              setShowSuggestions(false);
            }
          }}
          placeholder={t.dailyTitlePlaceholder}
        />

        {showSuggestions && filteredTitleSuggestions.length > 0 && (
          <div
            role="listbox"
            aria-label={t.titleLabel}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              zIndex: 100,
              border: "1px solid var(--line)",
              background: "var(--bg-1)",
              color: "var(--ink)",
              maxHeight: 160,
              overflow: "auto"
            }}
          >
            {filteredTitleSuggestions.map((s, idx) => (
              <div
                key={s}
                role="option"
                aria-selected={highlightedIndex === idx}
                onMouseDown={(ev) => {
                  // prevent blur before click
                  ev.preventDefault();
                }}
                onClick={() => {
                  setDailyForm((curr) => ({ ...curr, title: s }));
                  setShowSuggestions(false);
                }}
                onMouseEnter={() => setHighlightedIndex(idx)}
                style={{
                  padding: "6px 8px",
                  cursor: "pointer",
                  background: highlightedIndex === idx ? "var(--card)" : "transparent"
                }}
              >
                {s}
              </div>
            ))}
          </div>
        )}
      </label>

      <label>
        {t.amountLabel}
        <input
          type="text"
          inputMode="decimal"
          value={formatNumericInput(dailyForm.amount)}
          onChange={(e) =>
            setDailyForm((curr) => ({ ...curr, amount: sanitizeNumericInput(e.target.value) }))
          }
          placeholder={t.dailyAmountPlaceholder}
        />
      </label>

      <label>
        {t.dateLabel}
        <input
          type="date"
          value={dailyForm.entryDate}
          onChange={(e) => setDailyForm((curr) => ({ ...curr, entryDate: e.target.value }))}
        />
      </label>

      <label>
        {t.noteLabel}
        <input
          type="text"
          value={dailyForm.note}
          onChange={(e) => setDailyForm((curr) => ({ ...curr, note: e.target.value }))}
          placeholder={t.dailyNotePlaceholder}
        />
      </label>

      <br />

      <button type="submit">
        {editingDailyId ? t.updateDailyButton : t.saveDailyButton}
      </button>
      {editingDailyId && (
        <button type="button" className="secondary-button" onClick={onCancelDailyEdit}>
          {t.cancelEditButton}
        </button>
      )}
    </form>
  );
}

// Separate section for the daily entries list, to avoid re-rendering the list when the form state changes
export function DailyListSection({
  dailyRows,
  filteredRecurring,
  dailyTitle,
  dailyCategoryOptions,
  selectedCurrency,
  exchangeRates,
  onUpdateDailyInline,
  onDeleteDaily,
  selectedMonth,
  entryFilter,
  t
}) {
  const [inlineEditId, setInlineEditId] = React.useState(null);
  const [inlineForm, setInlineForm] = React.useState({
    type: "fee",
    categoryId: dailyCategoryOptions[0]?.id || "food",
    title: "",
    amount: "",
    entryDate: "",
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

  React.useEffect(() => {
    return () => {
      pendingDeleteTimersRef.current.forEach((timerId) => {
        window.clearTimeout(timerId);
      });
      pendingDeleteTimersRef.current.clear();
    };
  }, []);

  React.useEffect(() => {
    const rowIds = new Set(dailyRows.map((row) => row.id));
    setPendingDeleteIds((current) => current.filter((id) => rowIds.has(id)));
  }, [dailyRows]);

  function startInlineEdit(row) {
    setInlineError("");
    setInlineEditId(row.id);
    setInlineForm({
      type: row.type,
      categoryId: (row.categoryId || dailyCategoryOptions[0]?.id || "food").toLowerCase(),
      title: row.title || "",
      amount: formatBaseAmountForInput(row.amount, selectedCurrency, exchangeRates),
      entryDate: row.entryDate || "",
      note: row.note || ""
    });
  }

  function cancelInlineEdit() {
    setInlineEditId(null);
    setInlineError("");
    setInlineForm({
      type: "fee",
      categoryId: dailyCategoryOptions[0]?.id || "food",
      title: "",
      amount: "",
      entryDate: "",
      note: ""
    });
  }

  async function submitInlineEdit() {
    setInlineError("");
    setIsSaving(true);
    try {
      await onUpdateDailyInline({
        id: inlineEditId,
        ...inlineForm,
        categoryId: inlineForm.type === "fee" ? inlineForm.categoryId || "food" : null
      });
      cancelInlineEdit();
    } catch (error) {
      logError("DailyListSection.submitInlineEdit", error);
      setInlineError(error.message || t.errorDailyFailed);
    } finally {
      setIsSaving(false);
    }
  }

  function openFullPageEditor(initial) {
    try {
      const draft = { id: inlineEditId, ...initial };
      try { sessionStorage.setItem('dailyEditDraft', JSON.stringify(draft)); } catch (e) { /* ignore */ }
      const id = inlineEditId || '';
      const url = `${window.location.pathname}#/daily/edit${id ? `?id=${encodeURIComponent(id)}` : ''}`;
      // navigate in the same tab to keep the app DOM (and jeep-sqlite element) available
      window.location.hash = `/daily/edit${id ? `?id=${encodeURIComponent(id)}` : ''}`;
    } catch (error) {
      logError('DailyListSection.openFullPageEditor', error);
      setInlineError(t.errorDailyOpenEditor || 'Failed to open editor');
    }
  }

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

    if (inlineEditId === id) {
      cancelInlineEdit();
    }

    const row = dailyRows.find(r => r.id === id);
    const startTime = Date.now();
    pendingDeleteStartTimesRef.current.set(id, startTime);
    setDeleteProgress((current) => ({ ...current, [id]: 0 }));
    setPendingDeleteIds((current) => [...current, id]);
    setPendingDeletePopup({ id, title: row?.title || "Item" });

    const timerId = window.setTimeout(async () => {
      try {
        await onDeleteDaily(id);
      } catch (error) {
        logError("DailyListSection.requestDelete", error);
        setInlineError(error.message || t.errorDailyDeleteFailed);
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


  // limit dailyRows to the selected month
  const monthPrefix = selectedMonth || (new Date().toISOString().slice(0, 7));
  const filteredDailyRows = dailyRows.filter(row =>
    row.entryDate && row.entryDate.startsWith(monthPrefix)
  ).filter((row) => matchesEntryFilter(row, entryFilter));
  const filteredRecurringRows = (filteredRecurring || []).filter(row =>
    isRecurringActiveInMonth(row, monthPrefix)
  ).filter((row) => matchesEntryFilter(row, entryFilter));

  const dailyFee = filteredDailyRows.filter(row => row.type === "fee").reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const dailyIncome = filteredDailyRows.filter(row => row.type === "income").reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const dailyInvestment = filteredDailyRows.filter(row => row.type === "investment").reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const recurringFee = filteredRecurringRows.filter(row => row.type === "fee").reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const recurringIncome = filteredRecurringRows.filter(row => row.type === "income").reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const recurringInvestment = filteredRecurringRows.filter(row => row.type === "investment").reduce((sum, row) => sum + Number(row.amount || 0), 0);

  const totalFee = dailyFee + recurringFee;
  const totalIncome = dailyIncome + recurringIncome;
  const totalInvestment = dailyInvestment + recurringInvestment;

  return (
    <article className="card entry-card">
      <div className="entry-card-head">
        <h2>{dailyTitle}</h2>
        <span className="entry-count">{filteredDailyRows.length}</span>
      </div>
      {inlineError && <p className="error">{inlineError}</p>}

      {(dailyRows.length > 0 || (filteredRecurring && filteredRecurring.length > 0)) && (
        <div className="daily-totals entry-summary">
          {totalFee > 0 && (
            <span className="entry-summary-chip daily-total-fee">
              <small>{t.monthlyExpenseTotal}</small>
              <strong>{formatCurrency(totalFee, selectedCurrency, exchangeRates)}</strong>
            </span>
          )}
          {totalIncome > 0 && (
            <span className="entry-summary-chip daily-total-income">
              <small>{t.monthlyIncomeTotal}</small>
              <strong>{formatCurrency(totalIncome, selectedCurrency, exchangeRates)}</strong>
            </span>
          )}
          {totalInvestment > 0 && (
            <>
              <span className="entry-summary-chip daily-total-wealth">
                <small>{t.totalWealth}</small>
                <strong>{formatCurrency(totalIncome - totalFee + totalInvestment, selectedCurrency, exchangeRates)}</strong>
              </span>
              <span className="entry-summary-chip daily-total-investment">
                <small>{t.monthlyInvestmentTotal}</small>
                <strong>{formatCurrency(totalInvestment, selectedCurrency, exchangeRates)}</strong>
              </span>
            </>
          )}
        </div>
      )}

      {filteredDailyRows.length === 0 ? (
        <p className="entry-empty">{t.noEntries || "No entries yet"}</p>
      ) : (
        <ul className="entry-list">
          {filteredDailyRows.map((row) => {
            const isPendingDelete = pendingDeleteIds.includes(row.id);
            const progress = deleteProgress[row.id] || 0;
            const { day, month } = getDateParts(row.entryDate);
            const type = row.type || "fee";

            return (
              <li
                key={`daily-${row.id}`}
                className={`entry-item entry-item--${type} ${isPendingDelete ? "entry-item--pending-delete" : ""}`}
                style={{ "--avatar-hue": getAvatarHue(row.categoryDisplay || row.title) }}
              >
                {isPendingDelete && (
                  <span className="entry-delete-progress" style={{ width: `${progress}%` }} aria-hidden="true" />
                )}
                <span className="entry-date-tile" title={row.entryDate}>
                  <strong>{day}</strong>
                  <small>{month}</small>
                </span>

                <div className="entry-main">
                  <strong className="entry-title">{row.title || "-"}</strong>
                  <div className="entry-meta">
                    <span className="entry-category">{formatDailyCategory(row)}</span>
                    {row.note && <span className="entry-note">{row.note}</span>}
                  </div>
                </div>

                <div className="entry-side">
                  <strong className="entry-amount">{formatCurrency(row.amount, selectedCurrency, exchangeRates)}</strong>
                  <span className={`entry-badge entry-badge--${type}`}>{getTypeLabel(type, t)}</span>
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
                        aria-label={t.editDailyButton || "Edit"}
                        title={t.editDailyButton || "Edit"}
                      >
                        ✏️
                      </button>
                      <button
                        type="button"
                        className="inline-action danger-action icon-action"
                        onClick={() => requestDelete(row.id)}
                        aria-label={t.deleteButton || "Delete"}
                        title={t.deleteButton || "Delete"}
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
        @keyframes notificationSlideOut {
          from {
            transform: translateX(0);
            opacity: 1;
          }
          to {
            transform: translateX(450px);
            opacity: 0;
          }
        }
      `}</style>
    </article>
  );
}
