import React, { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import {
  Chart as ChartJS,
  ArcElement,
  CategoryScale,
  LinearScale,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  Legend,
} from "chart.js";
import { Doughnut, Line } from 'react-chartjs-2';

// register Chart.js components for react-chartjs-2
ChartJS.register(ArcElement, CategoryScale, LinearScale, BarElement, LineController, LineElement, PointElement, Tooltip, Legend);
import { formatCurrency } from "../../lib/currency.js";
import { addMonths } from "../../lib/date.js";
import { logError } from "../../lib/logger.js";
import { loadAnnualCategoryTargets } from "../../lib/categoryTargets.js";
import { resolveCategoryLabel } from "../../lib/categoryPresentation.js";
import { isRecurringActiveInMonth } from "../../lib/recurring.js";
import TargetAmountSetting from "./TargetAmountSetting.jsx";

const COLORS = ["#f97f69", "#2fbc9d", "#4f86c6", "#f4b942", "#b892ff", "#6bc1a7", "#f28c8c"];

function normalizeCategoryId(value) {
  return String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function normalizeCategoryLabel(value) {
  return String(value || "").normalize("NFKC").trim().toLocaleLowerCase();
}

export default function CategoryAnalysisPage({ selectedMonth, range, selectedCurrency, exchangeRates, locale, t }) {
  const [breakdownRows, setBreakdownRows] = useState([]);
  const [pieBreakdownRows, setPieBreakdownRows] = useState([]);
  const [pieLoadState, setPieLoadState] = useState("loading");
  const [itemDailyEntries, setItemDailyEntries] = useState([]);
  const [itemRecurringEntries, setItemRecurringEntries] = useState([]);
  const [itemBreakdownLoadState, setItemBreakdownLoadState] = useState("loading");
  const [trendRows, setTrendRows] = useState([]);
  const [categories, setCategories] = useState([]);
  const [targets, setTargets] = useState({});
  const [recurringTargets, setRecurringTargets] = useState({});
  const [monthlyOverridesByMonth, setMonthlyOverridesByMonth] = useState({});
  const [targetForecastByMonth, setTargetForecastByMonth] = useState({});
  const [selectedTrendCategory, setSelectedTrendCategory] = useState("");
  const [pieMonth, setPieMonth] = useState(selectedMonth);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [view, setView] = useState("main"); // 'main' or 'targetSetting'
  const [targetSettingMode, setTargetSettingMode] = useState("month");

  useEffect(() => {
    async function load() {
      try {
        const year = selectedMonth.slice(0, 4);
        const yearStartMonth = `${year}-01`;
        const yearEndMonth = `${year}-12`;
        const categoryListRequest = typeof api?.category?.list === "function"
          ? api.category.list().catch((error) => {
              logError("CategoryAnalysisPage.loadCategories", error);
              return [];
            })
          : Promise.resolve([]);
        const [breakdown, trend, categoryList] = await Promise.all([
          api.summary.categoryBreakdown({ month: selectedMonth, locale }),
          api.summary.categoryTrend({
            fromMonth: yearStartMonth,
            toMonth: yearEndMonth,
            locale
          }),
          categoryListRequest
        ]);
        setBreakdownRows(Array.isArray(breakdown) ? breakdown : []);
        setTrendRows(Array.isArray(trend) ? trend : []);
        setCategories(Array.isArray(categoryList) ? categoryList : []);
      } catch (err) {
        logError("CategoryAnalysisPage.load", err);
        setBreakdownRows([]);
        setTrendRows([]);
      }
    }

    load();
  }, [selectedMonth, locale]
  );

  useEffect(() => {
    setPieMonth(selectedMonth);
  }, [selectedMonth]);

  useEffect(() => {
    let active = true;
    async function loadPieBreakdown() {
      setPieLoadState("loading");
      try {
        const breakdown = await api.summary.categoryBreakdown({ month: pieMonth, locale });
        if (!active) return;
        setPieBreakdownRows(Array.isArray(breakdown) ? breakdown : []);
        setPieLoadState("ready");
      } catch (error) {
        if (!active) return;
        logError("CategoryAnalysisPage.loadPieBreakdown", error);
        setPieBreakdownRows([]);
        setPieLoadState("error");
      }
    }

    loadPieBreakdown();
    return () => {
      active = false;
    };
  }, [pieMonth, locale]);

  useEffect(() => {
    let active = true;
    async function loadItemBreakdown() {
      setItemBreakdownLoadState("loading");
      try {
        const [dailyEntries, recurringEntries] = await Promise.all([
          api.entry.list({ month: pieMonth }),
          api.recurring.list()
        ]);
        if (!active) return;
        setItemDailyEntries(Array.isArray(dailyEntries) ? dailyEntries : []);
        setItemRecurringEntries(Array.isArray(recurringEntries) ? recurringEntries : []);
        setItemBreakdownLoadState("ready");
      } catch (error) {
        if (!active) return;
        logError("CategoryAnalysisPage.loadItemBreakdown", error);
        setItemDailyEntries([]);
        setItemRecurringEntries([]);
        setItemBreakdownLoadState("error");
      }
    }

    loadItemBreakdown();
    return () => {
      active = false;
    };
  }, [pieMonth]);

  useEffect(() => {
    async function loadTargets() {
      try {
        const loaded = await loadAnnualCategoryTargets(api, selectedMonth.slice(0, 4));
        setRecurringTargets(loaded.recurringTargets);
        setMonthlyOverridesByMonth(loaded.monthlyOverridesByMonth);
        setTargetForecastByMonth(loaded.targetForecastByMonth);
        setTargets(loaded.targetForecastByMonth[selectedMonth] || {});
      } catch (e) {
        logError("CategoryAnalysisPage.loadTargets", e);
      }
    }
    loadTargets();
  }, [selectedMonth]);

  function handleTargetChange(categoryKey, value) {
    const num = value === "" ? "" : Number(value || 0);
    setTargets((prev) => {
      const next = { ...(prev || {}), [categoryKey]: num };
      try {
        if (targetSettingMode === "recurring") {
          localStorage.setItem("categoryTargets:recurring", JSON.stringify(next));
          setRecurringTargets(next);
          setTargetForecastByMonth((current) => Object.fromEntries(
            Object.entries(current).map(([month, values]) => [
              month,
              { ...next, ...(monthlyOverridesByMonth[month] || {}) }
            ])
          ));
        } else {
          localStorage.setItem(`categoryTargets:${selectedMonth}`, JSON.stringify(next));
          setMonthlyOverridesByMonth((current) => ({
            ...current,
            [selectedMonth]: { ...(current[selectedMonth] || {}), [categoryKey]: num }
          }));
          setTargetForecastByMonth((current) => ({
            ...current,
            [selectedMonth]: { ...(current[selectedMonth] || {}), [categoryKey]: num }
          }));
        }
      } catch (e) {
        logError("CategoryAnalysisPage.handleTargetChange.localStorage", e);
      }
      return next;
    });
  }

  async function handleSaveTargets() {
    setSaving(true);
    setSaveMessage("");
    try {
      if (targetSettingMode === "month" && typeof api.targets?.save === "function") {
        await api.targets.save({ month: selectedMonth, targets });
      } else {
        const key = targetSettingMode === "recurring"
          ? "categoryTargets:recurring"
          : `categoryTargets:${selectedMonth}`;
        localStorage.setItem(key, JSON.stringify(targets));
      }
      setSaveMessage("Saved");
      setTimeout(() => setSaveMessage(""), 2000);
    } catch (err) {
      logError("CategoryAnalysisPage.handleSaveTargets", err);
      setSaveMessage(err?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  }

  function openTargetSetting(mode) {
    setTargetSettingMode(mode);
    if (mode === "recurring") {
      setTargets(recurringTargets);
    } else {
      setTargets({
        ...recurringTargets,
        ...(monthlyOverridesByMonth[selectedMonth] || {})
      });
    }
    setView("targetSetting");
  }


  // summary: breakdownRows with categoryDisplay
  const safeBreakdownRows = Array.isArray(breakdownRows) ? breakdownRows : [];
  const safeTrendRows = Array.isArray(trendRows) ? trendRows : [];

  const mergedRows = useMemo(() => {
    try {
      // Merge rows by display name to avoid duplicate categoryDisplay entries
      const map = new Map();
      for (const row of safeBreakdownRows) {
        if (String(row.categoryId || "").toLowerCase() === "salary") continue;
        const display = String(row.categoryDisplay || "");
        const totalAmount = Number(row.total || 0);
        if (map.has(display)) {
          const existing = map.get(display);
          existing.total = Number(existing.total || 0) + totalAmount;
          existing.actualTotal = Number(existing.actualTotal || 0) + totalAmount;
          // prefer an explicit categoryId if we don't have one yet
          if (!existing.categoryId && row.categoryId) existing.categoryId = row.categoryId;
          if (!existing.categoryIcon && row.categoryIcon) existing.categoryIcon = row.categoryIcon;
        } else {
          map.set(display, { ...row, total: totalAmount, actualTotal: totalAmount, categoryId: row.categoryId });
        }
      }
      return Array.from(map.values());
    } catch (err) {
      logError("CategoryAnalysisPage.mergedRows", err);
      return [];
    }
  }, [safeBreakdownRows]);

  const categoryRows = useMemo(() => {
    const rowsByLabel = new Map();
    const labelById = new Map();
    for (const category of categories) {
      const id = normalizeCategoryId(category.id);
      if (!id || id === "salary") continue;
      const categoryDisplay = resolveCategoryLabel(category, category.id, locale);
      const labelKey = normalizeCategoryLabel(categoryDisplay);
      const existing = rowsByLabel.get(labelKey);
      if (existing) {
        existing.aliases.add(id);
        labelById.set(id, labelKey);
        if (!existing.categoryIcon && category.icon) existing.categoryIcon = category.icon;
      } else {
        rowsByLabel.set(labelKey, {
          categoryId: String(category.id),
          categoryDisplay,
          categoryIcon: category.icon || "🏷️",
          actualTotal: 0,
          total: 0,
          aliases: new Set([id])
        });
        labelById.set(id, labelKey);
      }
    }

    for (const row of mergedRows) {
      const id = normalizeCategoryId(row.categoryId || row.categoryDisplay);
      if (!id || id === "salary") continue;
      const categoryDisplay = row.categoryDisplay || resolveCategoryLabel(row, row.categoryId, locale);
      const labelKey = labelById.get(id) || normalizeCategoryLabel(categoryDisplay);
      const current = rowsByLabel.get(labelKey);
      if (current) {
        current.actualTotal += Number(row.actualTotal ?? row.total ?? 0);
        current.total += Number(row.total ?? row.actualTotal ?? 0);
        current.aliases.add(id);
        labelById.set(id, labelKey);
        if (row.categoryIcon) current.categoryIcon = row.categoryIcon;
      } else {
        rowsByLabel.set(labelKey, {
          ...row,
          categoryDisplay,
          actualTotal: Number(row.actualTotal ?? row.total ?? 0),
          total: Number(row.total ?? row.actualTotal ?? 0),
          aliases: new Set([id])
        });
        labelById.set(id, labelKey);
      }
    }

    return Array.from(rowsByLabel.values(), (row) => ({
      ...row,
      aliases: Array.from(row.aliases)
    }));
  }, [categories, locale, mergedRows]);

  const total = useMemo(() => {
    try {
      return mergedRows.reduce((sum, row) => sum + Number(row.actualTotal ?? row.total ?? 0), 0);
    } catch (err) {
      logError("CategoryAnalysisPage.total", err);
      return 0;
    }
  }, [mergedRows]);

  const pieData = useMemo(() => {
    try {
      const rowsByCategory = new Map();
      for (const row of pieBreakdownRows) {
        if (String(row.categoryId || "").toLowerCase() === "salary") continue;
        const display = String(row.categoryDisplay || "");
        const key = normalizeCategoryLabel(display);
        const current = rowsByCategory.get(key);
        if (current) {
          current.value += Number(row.total ?? row.actualTotal ?? 0);
          const categoryId = normalizeCategoryId(row.categoryId);
          if (categoryId) current.categoryIds.add(categoryId);
        } else {
          const categoryId = normalizeCategoryId(row.categoryId);
          rowsByCategory.set(key, {
            name: `${row.categoryIcon || ""} ${display}`.trim(),
            category: display,
            categoryIds: new Set(categoryId ? [categoryId] : []),
            value: Number(row.total ?? row.actualTotal ?? 0)
          });
        }
      }
      return Array.from(rowsByCategory.values())
        .map((item) => ({ ...item, categoryIds: Array.from(item.categoryIds) }))
        .filter((item) => item.value > 0);
    } catch (err) {
      logError("CategoryAnalysisPage.pieData", err);
      return [];
    }
  }, [pieBreakdownRows]);

  const pieTotal = useMemo(
    () => pieData.reduce((sum, item) => sum + item.value, 0),
    [pieData]
  );
  const pieTotalLabel = formatCurrency(pieTotal, selectedCurrency, exchangeRates);
  const pieSliceLabels = useMemo(() => {
    if (pieTotal <= 0) return [];
    let accumulatedShare = 0;
    const slices = pieData.map((item, index) => {
      const share = (item.value / pieTotal) * 100;
      const middleAngle = -Math.PI / 2 + ((accumulatedShare + share / 2) / 100) * Math.PI * 2;
      accumulatedShare += share;
      const label = `${item.category}: ${share.toFixed(1)}%`;
      const estimatedLabelWidth = [...label].reduce(
        (width, character) => width + (character.codePointAt(0) > 0xff ? 11 : 6),
        16
      );
      const arcLength = 2 * Math.PI * 105 * (share / 100);
      return {
        key: item.name,
        category: item.category,
        share: `${share.toFixed(1)}%`,
        color: COLORS[index % COLORS.length],
        middleAngle,
        label,
        inside: share >= 8 && arcLength >= estimatedLabelWidth + 12
      };
    });

    const externalSlices = slices
      .filter((slice) => !slice.inside)
      .sort((left, right) => Math.sin(left.middleAngle) - Math.sin(right.middleAngle));
    const externalPositions = new Map();
    externalSlices.forEach((slice, index) => {
      externalPositions.set(slice.key, 7 + ((index + 1) * 86) / (externalSlices.length + 1));
    });

    return slices.map((slice) => {
      if (slice.inside) {
        return {
          ...slice,
          placement: "inside",
          left: `${62 + Math.cos(slice.middleAngle) * 28}%`,
          top: `${50 + Math.sin(slice.middleAngle) * 36}%`
        };
      }

      const anchorX = 62 + Math.cos(slice.middleAngle) * 38;
      const anchorY = 50 + Math.sin(slice.middleAngle) * 45;
      const labelY = externalPositions.get(slice.key);
      return {
        ...slice,
        placement: "callout",
        left: "1%",
        top: `${labelY}%`,
        linePoints: `25,${labelY} 29,${labelY} ${anchorX},${anchorY}`
      };
    });
  }, [pieData, pieTotal]);
  const pieMonthLocale = locale === "jp" ? "ja-JP" : locale || undefined;
  const pieMonthLabel = new Intl.DateTimeFormat(pieMonthLocale, {
    year: "numeric",
    month: "long",
    timeZone: "UTC"
  }).format(new Date(`${pieMonth}-01T00:00:00Z`));

  const trendCategories = useMemo(() => {
    try {
      const categoriesByLabel = new Map();
      const categoriesById = new Map();
      for (const category of categoryRows) {
        const id = normalizeCategoryId(category.categoryId || category.categoryDisplay);
        const labelKey = normalizeCategoryLabel(category.categoryDisplay);
        const item = {
          id,
          label: category.categoryDisplay,
          icon: category.categoryIcon || "🏷️",
          aliases: new Set([...(category.aliases || []), id])
        };
        categoriesByLabel.set(labelKey, item);
        for (const alias of item.aliases) categoriesById.set(alias, item);
      }

      const actualByCategory = new Map();
      for (const row of safeTrendRows) {
        const id = normalizeCategoryId(row.categoryId || row.categoryDisplay);
        if (!id || id === "salary") continue;
        const label = row.categoryDisplay || String(row.categoryId || "");
        const labelKey = normalizeCategoryLabel(label);
        let category = categoriesById.get(id) || categoriesByLabel.get(labelKey);
        if (!category) {
          category = { id, label, icon: row.categoryIcon || "🏷️", aliases: new Set() };
          categoriesByLabel.set(labelKey, category);
        }
        category.aliases.add(id);
        categoriesById.set(id, category);
        actualByCategory.set(category.id, (actualByCategory.get(category.id) || 0) + Number(row.actualTotal ?? row.total ?? 0));
      }

      const expectedByCategory = new Set();
      for (const monthTargets of Object.values(targetForecastByMonth)) {
        for (const [key, value] of Object.entries(monthTargets || {})) {
          const id = normalizeCategoryId(key);
          if (!id || id === "salary" || value === "" || value == null || !Number.isFinite(Number(value))) continue;
          let category = categoriesById.get(id) || categoriesByLabel.get(normalizeCategoryLabel(key));
          if (!category) {
            category = { id, label: key, icon: "🏷️", aliases: new Set([id]) };
            categoriesByLabel.set(normalizeCategoryLabel(key), category);
          }
          category.aliases.add(id);
          categoriesById.set(id, category);
          expectedByCategory.add(category.id);
        }
      }

      return Array.from(categoriesByLabel.values())
        .filter((category) => (actualByCategory.get(category.id) || 0) > 0 || expectedByCategory.has(category.id))
        .map((category) => ({
          ...category,
          aliases: Array.from(category.aliases)
        }));
    } catch (err) {
      logError("CategoryAnalysisPage.trendCategories", err);
      return [];
    }
  }, [categoryRows, locale, safeTrendRows, targetForecastByMonth]);

  const selectedTrendCategoryData = trendCategories.find((category) => category.id === selectedTrendCategory)
    || trendCategories[0]
    || null;

  const findTrendCategoryForPieItem = (pieItem) => {
    const pieCategoryIds = new Set(pieItem.categoryIds || []);
    return trendCategories.find((trendCategory) =>
      normalizeCategoryLabel(trendCategory.label) === normalizeCategoryLabel(pieItem.category)
      || (trendCategory.aliases || []).some((alias) => pieCategoryIds.has(normalizeCategoryId(alias)))
      || pieCategoryIds.has(normalizeCategoryId(trendCategory.id))
    );
  };

  const selectTrendCategoryFromPie = (pieItem) => {
    const category = findTrendCategoryForPieItem(pieItem);
    if (category) setSelectedTrendCategory(category.id);
  };

  const itemBreakdown = useMemo(() => {
    if (!selectedTrendCategoryData) return [];
    const categoryIds = new Set([
      normalizeCategoryId(selectedTrendCategoryData.id),
      ...(selectedTrendCategoryData.aliases || []).map(normalizeCategoryId)
    ]);
    const totalsByTitle = new Map();
    const addItemAmount = (title, rawAmount) => {
      const name = String(title || "").trim();
      const amount = Number(rawAmount || 0);
      if (!name || !Number.isFinite(amount) || amount <= 0) return;
      const key = name.toLocaleLowerCase();
      const existing = totalsByTitle.get(key);
      if (existing) existing.amount += amount;
      else totalsByTitle.set(key, { name, amount });
    };

    for (const entry of itemDailyEntries) {
      if (entry.type !== "fee" || !categoryIds.has(normalizeCategoryId(entry.categoryId || "other"))) continue;
      addItemAmount(entry.title, entry.amount);
    }
    for (const entry of itemRecurringEntries) {
      if (
        entry.type !== "fee" ||
        !isRecurringActiveInMonth(entry, pieMonth) ||
        !categoryIds.has(normalizeCategoryId(entry.categoryId || "other"))
      ) continue;
      addItemAmount(entry.title, entry.amount);
    }

    return Array.from(totalsByTitle.values()).sort((left, right) => right.amount - left.amount);
  }, [itemDailyEntries, itemRecurringEntries, pieMonth, selectedTrendCategoryData]);

  const maxItemBreakdownAmount = itemBreakdown.reduce((max, item) => Math.max(max, item.amount), 0);

  const trendLabels = useMemo(
    () => Array.from({ length: 12 }, (_, index) => `${selectedMonth.slice(0, 4)}-${String(index + 1).padStart(2, "0")}`),
    [selectedMonth]
  );

  const trendDatasets = useMemo(() => {
    if (!selectedTrendCategoryData) return [];
    const category = selectedTrendCategoryData;
    const categoryAliases = new Set([category.id, ...(category.aliases || [])]);
    const colorIndex = trendCategories.findIndex((item) => item.id === category.id);
    const color = COLORS[colorIndex % COLORS.length];
      const actualByMonth = new Map();
      for (const row of safeTrendRows) {
        if (!categoryAliases.has(normalizeCategoryId(row.categoryId || row.categoryDisplay))) continue;
        actualByMonth.set(
          row.month,
          (actualByMonth.get(row.month) || 0) + Number(row.actualTotal ?? row.total ?? 0)
        );
      }

      const expectedValues = trendLabels.map((month) => {
        const monthTargets = targetForecastByMonth[month] || {};
        const value = Object.entries(monthTargets).find(([key]) =>
          categoryAliases.has(normalizeCategoryId(key))
        )?.[1];
        return value === "" || value == null || !Number.isFinite(Number(value)) ? null : Number(value);
      });

      const datasets = [{
        label: t.actualSeriesLabel || "Actual",
        data: trendLabels.map((month) => actualByMonth.get(month) || 0),
        borderColor: color,
        backgroundColor: color,
        pointRadius: 3,
        pointHoverRadius: 5,
        tension: 0.25,
        spanGaps: false
      }];

      if (expectedValues.some((value) => value !== null)) {
        datasets.push({
          label: t.targetAmountLabel || "Expected monthly amount",
          data: expectedValues,
          borderColor: color,
          backgroundColor: color,
          borderDash: [6, 4],
          pointStyle: "rectRot",
          pointRadius: 3,
          pointHoverRadius: 5,
          tension: 0.25,
          spanGaps: false
        });
      }
      return datasets;
  }, [safeTrendRows, selectedTrendCategoryData, targetForecastByMonth, trendCategories, trendLabels, t]);

  useEffect(() => {
    setSelectedTrendCategory((current) =>
      trendCategories.some((category) => category.id === current)
        ? current
        : trendCategories[0]?.id || ""
    );
  }, [trendCategories]);

  const formatTrendRange = (selectedMonth) => {
    if (!selectedMonth || selectedMonth.length < 6) return "";
    const year = selectedMonth.slice(0, 4);
    const startMonth = `${year}01`;
    const endMonth = `${year}12`;
    return `${startMonth}-${endMonth}`;
  };

  return (
    <section className="chart-dashboard-page">
      {/* When clicking the target amount setting button */}

      {/* Target Amount Setting Modal */}
      {view === "targetSetting" ? (
        <TargetAmountSetting
          mergedRows={categoryRows}
          targets={targets}
          handleTargetChange={handleTargetChange}
          handleSaveTargets={handleSaveTargets}
          saving={saving}
          saveMessage={saveMessage}
          title={targetSettingMode === "recurring"
            ? (t.targetAmountEveryMonthTitle || "Setting every month")
            : (t.targetAmountForMonthTitle || "Setting for this month")}
          selectedCurrency={selectedCurrency}
          exchangeRates={exchangeRates}
          formatCurrency={formatCurrency}
          onBack={() => setView("main")}
          t={t}
        />
      ) : (
        <>
          <section className="card">
        <h2>{t.categoryAnalysisTitle}({selectedMonth})</h2>
        <p className="subtext">{t.categoryAnalysisSubtext}</p>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

          {/* Top: Category table */}
          <div>
            <div className="target-note-toolbar">
              <p>{t.targetAmountNote}</p>
              <div className="target-amount-actions">
                <button className="secondary-button" type="button" onClick={() => openTargetSetting("month")}>
                  {t.targetAmountForMonthButton || "Set monthly target"}
                </button>
                <button className="secondary-button" type="button" onClick={() => openTargetSetting("recurring")}>
                  {t.targetAmountEveryMonthButton || "Set recurring monthly target"}
                </button>
              </div>
            </div>
            <table className="app-table" style={{ tableLayout: "fixed", width: "100%" }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", width: "140px"}}>{t.categoryLabel}</th>
                  <th style={{ textAlign: "left", width: "140px"}}>{t.actualAmountLabel || "Actual amount"}</th>
                  <th style={{ textAlign: "left", width: "140px"}}>{t.targetAmountLabel}</th>
                  <th style={{ textAlign: "left", width: "140px"}}>{t.householdShareLabel || t.percentageLabel}</th>
                </tr>
              </thead>

              <tbody>
                {categoryRows.map((row) => {
                  const key = row.categoryId || row.categoryDisplay;

                  const targetVal = targets[key] === "" || targets[key] === undefined ? null : Number(targets[key]);
                  const amountVal = Number(row.actualTotal ?? row.total ?? 0);
                  const exceeded = targetVal !== null && !Number.isNaN(targetVal) && amountVal > targetVal;
                  const percentage = total > 0 ? ((amountVal / total) * 100).toFixed(1) : 0;

                  return (
                    <tr key={key} className="daily-list-item">
                      <td style={{ textAlign: "left", width: "140px" }}>
                        <strong>{row.categoryIcon} {row.categoryDisplay}</strong>
                      </td>

                      <td style={{ textAlign: "left", width: "140px"}} className={`amount ${exceeded ? "exceeded" : ""}`}>
                        {formatCurrency(amountVal, selectedCurrency, exchangeRates)}
                      </td>
                      <td style={{ textAlign: "left", width: "140px"}}>
                        {targetVal !== null && !Number.isNaN(targetVal)
                          ? formatCurrency(targetVal, selectedCurrency, exchangeRates)
                          : "-"}
                      </td>
                      <td style={{ textAlign: "left", width: "140px"}}>{percentage}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* category trend graph for each month */}
      <section className="card chart-card">
        <div className="analysis-pie-header">
          <h2>{t.categoryRatioChartTitle} ({pieMonth})</h2>
          <div className="analysis-pie-month-nav" aria-label={t.monthLabel || "Month"}>
            <button
              type="button"
              className="secondary-button"
              aria-label={t.calendarPreviousMonth || "Previous month"}
              title={t.calendarPreviousMonth || "Previous month"}
              onClick={() => setPieMonth((month) => addMonths(month, -1))}
            >
              ‹
            </button>
            <strong aria-live="polite">{pieMonthLabel}</strong>
            <button
              type="button"
              className="secondary-button"
              aria-label={t.calendarNextMonth || "Next month"}
              title={t.calendarNextMonth || "Next month"}
              onClick={() => setPieMonth((month) => addMonths(month, 1))}
            >
              ›
            </button>
          </div>
        </div>
        <p className="subtext analysis-category-share-help">
          {t.categoryRatioChartHelp || "Includes daily expenses and active monthly recurring expenses."}
        </p>
        {pieLoadState === "loading" ? (
          <p className="subtext">{t.loadingLabel || "Loading..."}</p>
        ) : pieLoadState === "error" ? (
          <p className="error" role="alert">{t.errorLoadFailed || "Failed to load category payments."}</p>
        ) : pieData.some((item) => item.value > 0) ? (
          <div className="analysis-category-share">
            <div className="analysis-category-pie">
              <div className="analysis-category-pie-chart">
                <Doughnut
                  data={{
                    labels: pieData.map((item) => item.name),
                    datasets: [{
                      data: pieData.map((item) => item.value),
                      backgroundColor: pieData.map((_, index) => COLORS[index % COLORS.length]),
                      borderColor: "rgba(12, 31, 52, 0.9)",
                      borderWidth: 2,
                      borderRadius: 4,
                      hoverOffset: 6
                    }]
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: "66%",
                    layout: { padding: 8 },
                    onClick: (_event, activeElements) => {
                      const dataIndex = activeElements?.[0]?.index;
                      if (Number.isInteger(dataIndex) && pieData[dataIndex]) {
                        selectTrendCategoryFromPie(pieData[dataIndex]);
                      }
                    },
                    plugins: {
                      legend: { display: false },
                      tooltip: {
                        callbacks: {
                          label: (context) => {
                            const amount = Number(context.parsed || 0);
                            const share = pieTotal > 0 ? (amount / pieTotal) * 100 : 0;
                            return ` ${formatCurrency(amount, selectedCurrency, exchangeRates)} (${share.toFixed(1)}%)`;
                          }
                        }
                      }
                    }
                  }}
                />
                <div className="analysis-category-pie-center" aria-live="polite">
                  <small>{t.categoryPaymentsTotalLabel || "Total paid"}</small>
                  <strong data-testid="pie-total">{pieTotalLabel}</strong>
                </div>
              </div>
              <svg className="analysis-category-pie-connectors" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <marker id="analysis-pie-callout-arrow" markerWidth="4" markerHeight="4" refX="3.3" refY="2" orient="auto">
                    <path d="M0,0 L4,2 L0,4 z" />
                  </marker>
                </defs>
                {pieSliceLabels.filter((slice) => slice.placement !== "inside").map((slice) => (
                  <polyline
                    key={slice.key}
                    points={slice.linePoints}
                    style={{ "--slice-color": slice.color }}
                    markerEnd="url(#analysis-pie-callout-arrow)"
                  />
                ))}
              </svg>
              <div className="analysis-category-pie-labels" aria-hidden="true">
                {pieSliceLabels.map((slice) => (
                  <span
                    className={`analysis-category-pie-label analysis-category-pie-label--${slice.placement}`}
                    key={slice.key}
                    style={{
                      left: slice.left,
                      top: slice.top,
                      "--slice-color": slice.color
                    }}
                  >
                    {slice.label}
                  </span>
                ))}
              </div>
            </div>
            <div className="analysis-category-share-list">
              {pieData.map((item, index) => {
                const trendCategory = findTrendCategoryForPieItem(item);
                const isSelected = trendCategory?.id === selectedTrendCategoryData?.id;
                return (
                  <button
                    className={`analysis-category-share-item${isSelected ? " is-selected" : ""}`}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => selectTrendCategoryFromPie(item)}
                    key={item.name}
                  >
                    <i style={{ backgroundColor: COLORS[index % COLORS.length] }} aria-hidden="true" />
                    <span>{item.name}</span>
                    <strong className="analysis-category-share-amount">
                      {formatCurrency(item.value, selectedCurrency, exchangeRates)}
                      <small>({pieTotal > 0 ? `${((item.value / pieTotal) * 100).toFixed(1)}%` : "0%"})</small>
                    </strong>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="subtext">{t.noCategoryPaymentsLabel || "No payment data for this month."}</p>
        )}
      </section>

      <section className="card chart-card analysis-item-breakdown-card">
        <h2>{t.categoryItemBreakdownTitle || "Payments by item"}</h2>
        {itemBreakdownLoadState === "loading" ? (
          <p className="subtext">{t.loadingLabel || "Loading..."}</p>
        ) : itemBreakdownLoadState === "error" ? (
          <p className="error" role="alert">{t.errorLoadFailed || "Failed to load item payments."}</p>
        ) : itemBreakdown.length === 0 ? (
          <p className="subtext">{t.categoryItemBreakdownNoData || "No payment items for this month and category."}</p>
        ) : (
          <div className="analysis-item-bar-list" role="list">
            {itemBreakdown.map((item) => {
              const percentage = maxItemBreakdownAmount > 0
                ? (item.amount / maxItemBreakdownAmount) * 100
                : 0;
              return (
                <div className="analysis-item-bar-row" role="listitem" key={item.name}>
                  <strong>{item.name}</strong>
                  <div
                    className="analysis-item-bar-track"
                    role="img"
                    aria-label={`${item.name}: ${formatCurrency(item.amount, selectedCurrency, exchangeRates)}`}
                  >
                    <span style={{ width: `${percentage}%` }} />
                  </div>
                  <span className="analysis-item-bar-amount">
                    {formatCurrency(item.amount, selectedCurrency, exchangeRates)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* category trend graph for each month */}
      <section className="card chart-card">
        <div className="analysis-category-trend-layout">
          <div className="analysis-trend-panel">
            <h2>{t.actualExpectedTrendTitle || t.categoryTrendChartTitle}</h2>
            {!selectedTrendCategoryData ? (
              <p className="subtext">{t.analysisNoCategorySelectedLabel || "Select a category to show its trend."}</p>
            ) : (
              <div className="analysis-trend-chart">
                <Line
                  data={{
                    labels: trendLabels,
                    datasets: trendDatasets,
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: "index", intersect: false },
                    plugins: {
                      legend: { display: true, position: "top", labels: { color: "#9dbbd8" } },
                      tooltip: {
                        callbacks: {
                          label: (ctx) => ` ${ctx.dataset.label}: ${formatCurrency(ctx.parsed.y, selectedCurrency, exchangeRates)}`,
                        },
                      },
                    },
                    scales: {
                      x: { grid: { color: "rgba(255,255,255,0.07)" }, ticks: { color: "#9dbbd8" } },
                      y: {
                        grid: { color: "rgba(255,255,255,0.07)" },
                        ticks: {
                          color: "#9dbbd8",
                          callback: (value) => formatCurrency(value, selectedCurrency, exchangeRates)
                        }
                      },
                    },
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </section>
        </>
      )}
    </section>
  
  );
}
