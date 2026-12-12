import { logError } from "./logger.js";

export function readCategoryTargets(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (error) {
    logError("categoryTargets.readLocal", error);
    return {};
  }
}

export async function loadAnnualCategoryTargets(api, year) {
  const recurringTargets = readCategoryTargets("categoryTargets:recurring");
  const months = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`);
  const monthlyOverridesByMonth = {};

  await Promise.all(months.map(async (month) => {
    const localTargets = readCategoryTargets(`categoryTargets:${month}`);
    let databaseTargets = {};
    if (typeof api?.targets?.get === "function") {
      try {
        const rows = await api.targets.get(month);
        if (Array.isArray(rows)) {
          databaseTargets = Object.fromEntries(rows.map((row) => [row.categoryId, Number(row.amount || 0)]));
        }
      } catch (error) {
        logError("categoryTargets.loadDatabase", error);
      }
    }
    monthlyOverridesByMonth[month] = { ...localTargets, ...databaseTargets };
  }));

  const targetForecastByMonth = Object.fromEntries(
    months.map((month) => [
      month,
      { ...recurringTargets, ...(monthlyOverridesByMonth[month] || {}) }
    ])
  );

  return { recurringTargets, monthlyOverridesByMonth, targetForecastByMonth };
}
