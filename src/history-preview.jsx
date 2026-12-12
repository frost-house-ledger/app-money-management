import React, { useEffect } from "react";
import { createRoot } from "react-dom/client";
import HistoryPage from "./components/history/HistoryPage.jsx";
import { getCategoryName, getMessages } from "./i18n/translations.js";
import "./styles/app.css";

const locale = new URLSearchParams(window.location.search).get("locale") || "en";
const t = getMessages(locale);
const sample = locale === "jp"
  ? {
      coffee: "コーヒー豆",
      beforeNote: "コーヒー",
      afterNote: "大袋に変更",
      rent: "家賃",
      rentNote: "毎月の家賃",
      lunch: "昼食",
      subscription: "旧サブスク",
      cancelled: "解約済み"
    }
  : {
      coffee: "Coffee beans",
      beforeNote: "Coffee",
      afterNote: "Switched to a larger bag",
      rent: "Rent",
      rentNote: "Monthly rent",
      lunch: "Lunch",
      subscription: "Old subscription",
      cancelled: "Cancelled"
    };

const historyRows = [
  {
    id: 4, action: "update", source: "daily", type: "fee", title: sample.coffee,
    amount: 3200, entryDate: "2026-12-11", categoryId: "groceries",
    categoryDisplay: getCategoryName("groceries", locale), categoryIcon: "🛒",
    note: sample.afterNote, loggedAt: "2026-12-12T19:24:00",
    payloadJson: JSON.stringify({
      before: {
        type: "fee", title: sample.coffee, amount: 2800, entryDate: "2026-12-11",
        categoryId: "groceries", categoryDisplay: getCategoryName("groceries", locale),
        categoryIcon: "🛒", note: sample.beforeNote
      },
      after: {
        type: "fee", title: sample.coffee, amount: 3200, entryDate: "2026-12-11",
        categoryId: "groceries", categoryDisplay: getCategoryName("groceries", locale),
        categoryIcon: "🛒", note: sample.afterNote
      }
    })
  },
  {
    id: 3, action: "add", source: "monthly", type: "fee", title: sample.rent,
    amount: 98000, entryDate: "2026-12-01", categoryId: "housing",
    categoryDisplay: getCategoryName("housing", locale), categoryIcon: "🏠",
    note: sample.rentNote, loggedAt: "2026-12-01T09:10:00"
  },
  {
    id: 2, action: "add", source: "daily", type: "fee", title: sample.lunch,
    amount: 1250, entryDate: "2026-12-10", categoryId: "food",
    categoryDisplay: getCategoryName("food", locale), categoryIcon: "🍽️",
    note: "", loggedAt: "2026-12-10T12:15:00"
  },
  {
    id: 1, action: "delete", source: "monthly", type: "fee", title: sample.subscription,
    amount: 980, entryDate: "2026-12-01", categoryId: "subscription",
    categoryDisplay: getCategoryName("subscription", locale), categoryIcon: "🔁",
    note: sample.cancelled, loggedAt: "2026-12-08T16:42:00"
  }
];

function HistoryPreview() {
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("expand") === "1") {
      document.querySelector(".history-details-button")?.click();
    }
  }, []);

  return (
    <main className="page">
      <header className="hero">
        <h1><span className="brand-title-icon">❄</span> Frosty House Ledger</h1>
        <p>{t.appDescription}</p>
      </header>
      <nav className="page-tabs-nav" aria-label="Page view tabs">
        <button type="button" className="tab-button">{t.dailyPageTab}</button>
        <button type="button" className="tab-button">{t.monthlyPageTab}</button>
        <button type="button" className="tab-button">{t.analysisPageTab}</button>
        <button type="button" className="tab-button">{t.statisticsPageTab}</button>
        <button type="button" className="tab-button active">{t.historyPageTab}</button>
        <button type="button" className="tab-button">{t.settingsPageTab}</button>
      </nav>
      <HistoryPage
        historyRows={historyRows}
        selectedCurrency="JPY"
        exchangeRates={{}}
        entryFilter={{}}
        onDeleteHistory={async () => {}}
        onDeleteHistories={async () => {}}
        t={t}
      />
      <footer>© 2026 Frosty House Ledger. All rights reserved.</footer>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<HistoryPreview />);
