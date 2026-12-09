import React, { useMemo, useState } from "react";
import { formatCurrency, formatNumericInput, sanitizeNumericInput } from "../../lib/currency.js";
import { logError } from "../../lib/logger.js";

let nextIncomePhaseId = 1;

function addSimMonth(yyyymm, offset) {
  const [y, m] = yyyymm.split("-").map(Number);
  const date = new Date(y, m - 1 + offset, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthOffset(fromYYYYMM, toYYYYMM) {
  const [fromYear, fromMonth] = fromYYYYMM.split("-").map(Number);
  const [toYear, toMonth] = toYYYYMM.split("-").map(Number);
  return (toYear - fromYear) * 12 + (toMonth - fromMonth);
}

// create a new income phase in the simulation with default values and a unique ID
function createIncomePhase() {
  return {
    id: nextIncomePhaseId++,
    month: "",
    income: "",
    expense: ""
  };
}

export default function SavingsSimulationPanel({ annualRows, selectedCurrency, exchangeRates, locale, t }) {
  const safeAnnualRows = Array.isArray(annualRows) ? annualRows : [];
  const [currentSavings, setCurrentSavings] = useState("");
  const [monthlyIncome, setMonthlyIncome] = useState("");
  const [incomePhases, setIncomePhases] = useState([]);
  const [monthlyExpense, setMonthlyExpense] = useState("");
  const [simMonths, setSimMonths] = useState("24");

  const avgIncome = useMemo(() => {
    try {
      if (!safeAnnualRows.length) return 0;
      const total = safeAnnualRows.reduce((sum, r) => sum + Number(r.income || 0), 0);
      return Math.round(total / safeAnnualRows.length);
    } catch (err) {
      logError("SavingsSimulationPanel.avgIncome", err);
      return 0;
    }
  }, [safeAnnualRows]);

  const avgExpense = useMemo(() => {
    try {
      if (!safeAnnualRows.length) return 0;
      const total = safeAnnualRows.reduce((sum, r) => sum + Number(r.fee || 0), 0);
      return Math.round(total / safeAnnualRows.length);
    } catch (err) {
      logError("SavingsSimulationPanel.avgExpense", err);
      return 0;
    }
  }, [safeAnnualRows]);

  const hasMonthlyEstimate = monthlyIncome !== "" && monthlyExpense !== "";
  const monthlyEstimate = Number(monthlyIncome) - Number(monthlyExpense);

  function handleAutoFill() {
    setMonthlyIncome(String(avgIncome));
    setMonthlyExpense(String(avgExpense));
  }

  // Handlers for managing income phases: adding a new phase, updating an existing phase, and removing a phase.
  function handleAddIncomePhase() {
    setIncomePhases((current) => [...current, createIncomePhase()]);
  }

  function handleIncomePhaseChange(phaseId, key, value) {
    setIncomePhases((current) =>
      current.map((phase) =>
        phase.id === phaseId
          ? {
              ...phase,
              [key]: key === "income" || key === "expense" ? sanitizeNumericInput(value) : value
            }
          : phase
      )
    );
  }

  function handleRemoveIncomePhase(phaseId) {
    setIncomePhases((current) => current.filter((phase) => phase.id !== phaseId));
  }

  const simResult = useMemo(() => {
    const income = Number(monthlyIncome);
    const expense = Number(monthlyExpense);
    const months = Math.min(Math.max(1, Number(simMonths) || 0), 120);
    const initial = Number(currentSavings);

    try {
      if (!Number.isFinite(income) || !Number.isFinite(expense) || !Number.isFinite(initial) || months <= 0) {
        return [];
      }
      if (monthlyIncome === "" || monthlyExpense === "" || currentSavings === "") {
        return [];
      }

    const today = new Date();
    const startYYYYMM = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

    // Normalize changes and sort them by the month when they start.
      const normalizedPhases = Array.from(
        incomePhases.reduce((phaseMap, phase) => {
          if (
            phase.month === "" ||
            (phase.income === "" && phase.expense === "") ||
            !/^\d{4}-\d{2}$/.test(phase.month)
          ) {
            return phaseMap;
          }

          const requestedMonthOffset = monthOffset(startYYYYMM, phase.month);
          if (requestedMonthOffset > months) return phaseMap;
          const startMonthOffset = Math.max(1, requestedMonthOffset);
          const phaseIncome = phase.income === "" ? null : Number(phase.income);
          const phaseExpense = phase.expense === "" ? null : Number(phase.expense);

          if (
            (phaseIncome !== null && !Number.isFinite(phaseIncome)) ||
            (phaseExpense !== null && !Number.isFinite(phaseExpense))
          ) {
            return phaseMap;
          }

          phaseMap.set(startMonthOffset, { income: phaseIncome, expense: phaseExpense });
          return phaseMap;
        }, new Map())
      )
        .map(([startMonthOffset, values]) => ({ startMonthOffset, ...values }))
        .sort((left, right) => left.startMonthOffset - right.startMonthOffset);
    const rows = [];
    let currentIncome = income;
    let currentExpense = expense;

    // Apply each change from its selected month, then calculate the balance.
    for (let i = 1; i <= months; i++) {
      normalizedPhases
        .filter((phase) => phase.startMonthOffset === i)
        .forEach((phase) => {
          if (phase.income !== null) currentIncome = phase.income;
          if (phase.expense !== null) currentExpense = phase.expense;
        });
      const monthlyBalance = currentIncome - currentExpense;
      const prevSavings = i === 1 ? initial : rows[i - 2].savings;
      rows.push({
        month: addSimMonth(startYYYYMM, i),
        income: currentIncome,
        expense: currentExpense,
        monthlyBalance,
        savings: prevSavings + monthlyBalance
      });
    }
      return rows;
    } catch (err) {
      logError("SavingsSimulationPanel.simResult", err);
      return [];
    }
  }, [currentSavings, incomePhases, monthlyExpense, monthlyIncome, simMonths]);

  const resultsByYear = useMemo(() => {
    const groups = new Map();
    const monthFormatter = new Intl.DateTimeFormat(locale || undefined, {
      month: "short",
      timeZone: "UTC"
    });

    for (const row of simResult) {
      const year = row.month.slice(0, 4);
      if (!groups.has(year)) groups.set(year, []);
      groups.get(year).push({
        ...row,
        monthLabel: monthFormatter.format(new Date(`${row.month}-01T00:00:00Z`))
      });
    }

    return Array.from(groups, ([year, months]) => ({ year, months }));
  }, [locale, simResult]);

  try {
    return (
      <section className="card savings-sim-panel">
        <h2>{t.savingsSimTitle}</h2>
        <p className="subtext">{t.savingsSimSubtext}</p>

      <section className="savings-sim-baseline" aria-labelledby="savings-sim-baseline-title">
        <div className="savings-sim-baseline-header">
          <div>
            <h3 id="savings-sim-baseline-title">{t.savingsSimBaselineTitle}</h3>
            <p>{t.savingsSimBaselineHelp}</p>
          </div>
          {safeAnnualRows.length > 0 && (
            <button type="button" className="secondary-button savings-sim-autofill" onClick={handleAutoFill}>
              {t.savingsSimAutoFill}
            </button>
          )}
        </div>

        <div className="savings-sim-inputs">
          <label className="savings-sim-current-field">
            <span>{t.savingsSimCurrentLabel}</span>
            <input
              type="text"
              inputMode="decimal"
              value={formatNumericInput(currentSavings)}
              onChange={(e) => setCurrentSavings(sanitizeNumericInput(e.target.value))}
              placeholder="0"
            />
          </label>

          <label>
            <span>{t.savingsSimIncomeLabel}</span>
            <input
              type="text"
              inputMode="decimal"
              value={formatNumericInput(monthlyIncome)}
              onChange={(e) => setMonthlyIncome(sanitizeNumericInput(e.target.value))}
              placeholder="0"
            />
          </label>

          <label>
            <span>{t.savingsSimExpenseLabel}</span>
            <input
              type="text"
              inputMode="decimal"
              value={formatNumericInput(monthlyExpense)}
              onChange={(e) => setMonthlyExpense(sanitizeNumericInput(e.target.value))}
              placeholder="0"
            />
          </label>

          <label>
            <span>{t.savingsSimMonthsLabel}</span>
            <input
              type="number"
              min="1"
              max="120"
              value={simMonths}
              onChange={(e) => setSimMonths(e.target.value)}
            />
          </label>
        </div>

        {hasMonthlyEstimate && Number.isFinite(monthlyEstimate) && (
          <div className="savings-sim-net-preview" aria-live="polite">
            <div className="savings-sim-net-equation">
              <span>{formatCurrency(Number(monthlyIncome), selectedCurrency, exchangeRates)}</span>
              <b aria-hidden="true">−</b>
              <span>{formatCurrency(Number(monthlyExpense), selectedCurrency, exchangeRates)}</span>
              <b aria-hidden="true">=</b>
              <strong className={monthlyEstimate >= 0 ? "positive-value" : "negative-value"}>
                {formatCurrency(monthlyEstimate, selectedCurrency, exchangeRates)}
                <small>{t.savingsSimPerMonth}</small>
              </strong>
            </div>
            <span className="savings-sim-net-label">{t.savingsSimColMonthly}</span>
          </div>
        )}
      </section>

      <div className="savings-sim-phase-list">
        <div className="savings-sim-phase-toolbar">
          <div className="savings-sim-phase-copy">
            <h3 className="savings-sim-phase-title">{t.savingsSimIncomeChangesLabel}</h3>
            <p className="subtext savings-sim-phase-help">{t.savingsSimIncomeChangesHelp}</p>
          </div>
          <button
            type="button"
            className="secondary-button savings-sim-phase-add"
            onClick={handleAddIncomePhase}
          >
            {t.savingsSimAddIncomeChange}
          </button>
        </div>

        {incomePhases.length > 0 && (
          <div className="savings-sim-phase-head" aria-hidden="true">
            <span>{t.savingsSimChangeMonthLabel}</span>
            <span>{t.savingsSimIncomeChangeAmountLabel}</span>
            <span>{t.savingsSimExpenseChangeAmountLabel}</span>
            <span>{t.actionsLabel}</span>
          </div>
        )}
        
        {incomePhases.map((phase, index) => (
          <div key={phase.id} className="savings-sim-phase-row">
            <label className="savings-sim-phase-cell">
              <input
                type="month"
                value={phase.month}
                aria-label={t.savingsSimIncomeChangeAfterLabel.replace("{index}", String(index + 1))}
                onChange={(e) => handleIncomePhaseChange(phase.id, "month", e.target.value)}
              />
            </label>

            <label className="savings-sim-phase-cell">
              <input
                type="text"
                inputMode="decimal"
                value={formatNumericInput(phase.income)}
                aria-label={`${t.savingsSimIncomeChangeAmountLabel} ${index + 1}`}
                onChange={(e) => handleIncomePhaseChange(phase.id, "income", e.target.value)}
                placeholder="0"
              />
            </label>

            <label className="savings-sim-phase-cell">
              <input
                type="text"
                inputMode="decimal"
                value={formatNumericInput(phase.expense)}
                aria-label={`${t.savingsSimExpenseChangeAmountLabel} ${index + 1}`}
                onChange={(e) => handleIncomePhaseChange(phase.id, "expense", e.target.value)}
                placeholder="0"
              />
            </label>

            <button
              type="button"
              className="secondary-button savings-sim-phase-remove"
              onClick={() => handleRemoveIncomePhase(phase.id)}
            >
              {t.savingsSimRemoveIncomeChange}
            </button>
          </div>
        ))}
      </div>

      {simResult.length === 0 ? (
        <p className="subtext savings-sim-empty">{t.savingsSimNoData}</p>
      ) : (
        <div className="savings-sim-calendar">
          {resultsByYear.map(({ year, months }) => (
            <section className="savings-sim-year" key={year} aria-label={year}>
              <h3>{year}</h3>
              <div className="savings-sim-month-grid">
                {months.map((row) => (
                  <article className="savings-sim-month-card" key={row.month}>
                    <h4>{row.monthLabel}</h4>
                    <div className="savings-sim-month-metrics">
                      <div className="savings-sim-month-value">
                        <span>{t.savingsSimColIncome}</span>
                        <strong>{formatCurrency(row.income, selectedCurrency, exchangeRates)}</strong>
                      </div>
                      <div className="savings-sim-month-value">
                        <span>{t.savingsSimColExpense}</span>
                        <strong>{formatCurrency(row.expense, selectedCurrency, exchangeRates)}</strong>
                      </div>
                      <div className="savings-sim-month-value">
                        <span>{t.savingsSimColMonthly}</span>
                        <strong className={row.monthlyBalance >= 0 ? "positive-value" : "negative-value"}>
                          {formatCurrency(row.monthlyBalance, selectedCurrency, exchangeRates)}
                        </strong>
                      </div>
                      <div className="savings-sim-month-value">
                        <span>{t.savingsSimColSavings}</span>
                        <strong className={row.savings >= 0 ? "" : "negative-value"}>
                          {formatCurrency(row.savings, selectedCurrency, exchangeRates)}
                        </strong>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      </section>
    );
  } catch (err) {
    logError("SavingsSimulationPanel.render", err);
    return (
      <section className="card savings-sim-panel">
        <p className="error">{t?.errorUnexpectedMessage || "An unexpected error occurred while displaying the savings simulation panel."}</p>
      </section>
    );
  }
}
